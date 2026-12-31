# 0901. Recurring transfers between accounts

- Status: Accepted (Syndri fork)
- Date: 2026-12-09
- Origin: upstream #500
- Extends: [0018](0018-transfers-and-card-accounting.md)

## Context

A recurring rule moves money on one account. A fixed monthly credit card payment from checking could only be a debit on checking, which never lowered the card's projected balance, or two unrelated rules, which every report read as an expense and an income. The Cash Flow report also leaves out every rule in a transfer category, even when it is filtered to checking alone, where the payment is money that really leaves.

## Decision

- **One rule, two accounts.** `recurring_transactions.transfer_account_id` (migration 163, nullable, `ON DELETE SET NULL`) names the account each occurrence is paid into. Such a rule is a debit on `account_id`, in the destination's currency, never split across categories (`recurring_transaction_service._verify_transfer_account`). Clearing the column turns it back into a plain debit.
- **Projections** (`dashboard_service._get_recurring_projections`, `_transfer_projection_legs`): each occurrence is a debit on the source and a credit on the destination, dated on the occurrence itself (no card cycle: a payment lowers the card's balance the day it is paid).
  - Balance callers (`include_transfer_like=True`) get every leg on an account in view, so the card's projected balance owed drops and an unfiltered total does not move.
  - P&L callers get no leg: moving money is neither income nor expense, whatever the rule's category.
  - `crossing_transfers=True` keeps a leg whose account is in `account_ids` and whose other account is not. The Cash Flow report (`report_service.get_cash_flow_report`) and the balance history (`get_balance_history`) ask for it: with only checking in view the payment is cash out; with both accounts, or none named, the legs cancel and nothing is added, so card purchases are never counted twice.
  - `get_projected_transactions` lists both legs (or the viewed account's) flagged `category_treat_as_transfer`.
- **Generation** (`recurring_transaction_service._add_transfer_leg`): a generated occurrence writes the receiving credit too, paired by `transfer_pair_id` with `source="transfer"` and no bill link, only when the destination is a manual account. A bank-synced destination reports the payment itself.
- **Forecast runway** (`cashflow_forecast_service`): a transfer into another liquid account moves nothing; a card payment stays an outflow.

## Consequences

- To see the card payment as cash out, view Cash Flow through a collection that holds the cash accounts and not the card.
- Posted card payments in the chart's past window are still transfers and stay out of its flows, as before.
- Upstream may number its own migration 163; merging upstream then means renumbering this one to follow theirs.

## Enforced by

`backend/tests/test_recurring_transfer.py`, `frontend/src/pages/recurring-transfer-form.test.tsx`, `backend/tests/test_schema_matches_migrations_postgres.py` (migration 163).

## Numbering in the fork

The fork's records start at 0901 and are never renumbered, so they cannot
collide with a number upstream takes later. The migration is the last one in
the chain and moves when upstream adds migrations. It was first released as
163; a database at that revision is stamped back to 162 before upgrading, and
the migration skips the column it already has.
