"""Recurring transfers between accounts (ADR 0901).

A fixed monthly credit card payment from checking is one rule with a
``transfer_account_id``. It lowers checking and the card's balance owed on
each occurrence; it is cash out in the Cash Flow report when only checking is
in view, and nothing when both accounts are, because the card's purchases
already count there.
"""

import uuid
from datetime import date, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.models.account import Account
from app.models.recurring_transaction import RecurringTransaction
from app.models.transaction import Transaction
from app.services import recurring_transaction_service
from app.services.dashboard_service import (
    _get_recurring_projections,
    get_projected_transactions,
)
from app.services.loan_schedule import add_months
from app.services.report_service import get_cash_flow_report


async def _accounts(session, user, workspace):
    checking = Account(
        id=uuid.uuid4(), user_id=user.id, workspace_id=workspace.id,
        name="Checking", type="checking", balance=Decimal("5000"), currency="BRL",
    )
    card = Account(
        id=uuid.uuid4(), user_id=user.id, workspace_id=workspace.id,
        name="Visa", type="credit_card", balance=Decimal("0"), currency="BRL",
    )
    session.add_all([checking, card])
    await session.commit()
    return checking, card


async def _payment_rule(session, user, workspace, checking, card, **overrides):
    start = overrides.pop("start", add_months(date.today().replace(day=15), 1))
    rule = RecurringTransaction(
        id=uuid.uuid4(), user_id=user.id, workspace_id=workspace.id,
        account_id=checking.id, transfer_account_id=card.id,
        description="Pay Visa", amount=Decimal("500.00"), currency="BRL",
        type="debit", frequency="monthly", start_date=start, next_occurrence=start,
        **overrides,
    )
    session.add(rule)
    await session.commit()
    return rule


def _month_of(day: date) -> tuple[date, date]:
    start = day.replace(day=1)
    return start, add_months(start, 1)


@pytest.mark.asyncio
async def test_balance_projection_moves_both_accounts(session, test_user, test_workspace):
    checking, card = await _accounts(session, test_user, test_workspace)
    rule = await _payment_rule(session, test_user, test_workspace, checking, card)
    start, end = _month_of(rule.start_date)

    rows = await _get_recurring_projections(
        session, test_workspace.id, start, end, include_transfer_like=True,
    )

    legs = {(r["account_id"], r["type"]): r["amount"] for r in rows}
    assert legs == {(checking.id, "debit"): 500.0, (card.id, "credit"): 500.0}


@pytest.mark.asyncio
async def test_card_view_sees_only_its_credit(session, test_user, test_workspace):
    checking, card = await _accounts(session, test_user, test_workspace)
    rule = await _payment_rule(session, test_user, test_workspace, checking, card)
    start, end = _month_of(rule.start_date)

    rows = await _get_recurring_projections(
        session, test_workspace.id, start, end, [card.id], include_transfer_like=True,
    )

    assert [(r["account_id"], r["type"]) for r in rows] == [(card.id, "credit")]


@pytest.mark.asyncio
async def test_pnl_callers_never_see_a_transfer(session, test_user, test_workspace):
    checking, card = await _accounts(session, test_user, test_workspace)
    rule = await _payment_rule(session, test_user, test_workspace, checking, card)
    start, end = _month_of(rule.start_date)

    assert await _get_recurring_projections(session, test_workspace.id, start, end) == []
    assert await _get_recurring_projections(
        session, test_workspace.id, start, end, [checking.id],
    ) == []


@pytest.mark.asyncio
async def test_crossing_keeps_only_the_leg_that_leaves_the_view(
    session, test_user, test_workspace
):
    checking, card = await _accounts(session, test_user, test_workspace)
    rule = await _payment_rule(session, test_user, test_workspace, checking, card)
    start, end = _month_of(rule.start_date)

    cash_only = await _get_recurring_projections(
        session, test_workspace.id, start, end, [checking.id], crossing_transfers=True,
    )
    both = await _get_recurring_projections(
        session, test_workspace.id, start, end, [checking.id, card.id],
        crossing_transfers=True,
    )
    unfiltered = await _get_recurring_projections(
        session, test_workspace.id, start, end, crossing_transfers=True,
    )

    assert [(r["account_id"], r["type"], r["amount"]) for r in cash_only] == [
        (checking.id, "debit", 500.0)
    ]
    assert both == []
    assert unfiltered == []


@pytest.mark.asyncio
async def test_cash_flow_counts_the_payment_from_checking_only(
    session, test_user, test_workspace
):
    checking, card = await _accounts(session, test_user, test_workspace)
    await _payment_rule(
        session, test_user, test_workspace, checking, card,
        start=add_months(date.today().replace(day=1), 1),
    )

    def expenses(report):
        return {b.key: b.value for b in report.summary.breakdowns}["projectedExpenses"]

    cash_view = await get_cash_flow_report(
        session, test_workspace.id, test_user.id, 1, "monthly", "BRL",
        account_ids=[checking.id],
    )
    everything = await get_cash_flow_report(
        session, test_workspace.id, test_user.id, 1, "monthly", "BRL",
    )

    # The chart runs to the end of next month: one payment, on its 1st.
    assert expenses(cash_view) == pytest.approx(500.0)
    assert expenses(everything) == pytest.approx(0.0)


@pytest.mark.asyncio
async def test_account_detail_lists_the_card_credit(session, test_user, test_workspace):
    checking, card = await _accounts(session, test_user, test_workspace)
    rule = await _payment_rule(session, test_user, test_workspace, checking, card)

    rows = await get_projected_transactions(
        session, test_workspace.id, test_user.id,
        account_id=card.id, from_date=rule.start_date, to_date=rule.start_date,
    )

    assert len(rows) == 1
    assert rows[0].account_id == str(card.id)
    assert rows[0].type == "credit"
    assert rows[0].category_treat_as_transfer is True


@pytest.mark.asyncio
async def test_generation_writes_a_linked_transfer_pair(session, test_user, test_workspace):
    checking, card = await _accounts(session, test_user, test_workspace)
    rule = await _payment_rule(
        session, test_user, test_workspace, checking, card,
        start=date.today() - timedelta(days=1),
    )

    count = await recurring_transaction_service.generate_pending(
        session, test_user.id, up_to=date.today(), workspace_id=test_workspace.id,
    )

    rows = (await session.execute(
        select(Transaction).where(Transaction.workspace_id == test_workspace.id)
    )).scalars().all()
    by_account = {row.account_id: row for row in rows}
    assert count == 1
    assert set(by_account) == {checking.id, card.id}
    source, receiving = by_account[checking.id], by_account[card.id]
    assert (source.type, receiving.type) == ("debit", "credit")
    assert source.transfer_pair_id is not None
    assert source.transfer_pair_id == receiving.transfer_pair_id
    assert source.recurring_transaction_id == rule.id
    assert receiving.recurring_transaction_id is None
    assert receiving.amount == Decimal("500.00")


@pytest.mark.asyncio
async def test_generating_the_next_occurrence_by_hand_writes_both_legs(
    session, test_user, test_workspace
):
    checking, card = await _accounts(session, test_user, test_workspace)
    rule = await _payment_rule(session, test_user, test_workspace, checking, card)

    result = await recurring_transaction_service.generate_next(
        session, rule.id, test_workspace.id, rule.next_occurrence,
    )

    rows = (await session.execute(
        select(Transaction).where(Transaction.workspace_id == test_workspace.id)
    )).scalars().all()
    assert result is not None and result.generated == 1
    assert {(row.account_id, row.type) for row in rows} == {
        (checking.id, "debit"), (card.id, "credit"),
    }
    assert len({row.transfer_pair_id for row in rows}) == 1
    assert rows[0].transfer_pair_id is not None


@pytest.mark.asyncio
async def test_generation_leaves_a_synced_card_to_its_bank(
    session, test_user, test_workspace, test_connection
):
    checking, card = await _accounts(session, test_user, test_workspace)
    card.connection_id = test_connection.id
    await session.commit()
    await _payment_rule(
        session, test_user, test_workspace, checking, card,
        start=date.today() - timedelta(days=1),
    )

    await recurring_transaction_service.generate_pending(
        session, test_user.id, up_to=date.today(), workspace_id=test_workspace.id,
    )

    rows = (await session.execute(
        select(Transaction).where(Transaction.workspace_id == test_workspace.id)
    )).scalars().all()
    assert [row.account_id for row in rows] == [checking.id]
    assert rows[0].transfer_pair_id is None


@pytest.mark.asyncio
async def test_api_creates_and_validates_a_transfer(
    client, auth_headers, session, test_user, test_workspace
):
    checking, card = await _accounts(session, test_user, test_workspace)
    body = {
        "description": "Pay Visa", "amount": 500, "currency": "BRL", "type": "debit",
        "frequency": "monthly", "start_date": "2026-03-15",
        "account_id": str(checking.id), "transfer_account_id": str(card.id),
    }

    created = await client.post("/api/recurring-transactions", json=body, headers=auth_headers)
    same = await client.post(
        "/api/recurring-transactions",
        json={**body, "description": "Self", "transfer_account_id": str(checking.id)},
        headers=auth_headers,
    )
    credit = await client.post(
        "/api/recurring-transactions",
        json={**body, "description": "Credit", "type": "credit"},
        headers=auth_headers,
    )

    assert created.status_code == 201
    assert created.json()["transfer_account_id"] == str(card.id)
    assert same.status_code == 400
    assert credit.status_code == 400

    cleared = await client.patch(
        f"/api/recurring-transactions/{created.json()['id']}",
        json={"transfer_account_id": None},
        headers=auth_headers,
    )
    assert cleared.status_code == 200
    assert cleared.json()["transfer_account_id"] is None


@pytest.mark.asyncio
async def test_deleting_the_card_keeps_the_rule_as_a_plain_debit(
    session, test_user, test_workspace
):
    from app.services import account_service

    checking, card = await _accounts(session, test_user, test_workspace)
    rule = await _payment_rule(session, test_user, test_workspace, checking, card)

    await account_service.delete_account(session, card.id, test_workspace.id)

    await session.refresh(rule)
    assert rule.transfer_account_id is None
    assert rule.account_id == checking.id
