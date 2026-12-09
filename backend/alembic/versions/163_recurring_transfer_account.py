"""recurring transfer account: a recurring payment from one account to another

Revision ID: 163
Revises: 162

A recurring rule can name a second account it pays into, so a fixed monthly
credit card payment lowers the checking account and the card's balance owed
on every occurrence (ADR 0079). Existing rules keep a null column and behave
as before.
"""
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "163"
down_revision = "162"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "recurring_transactions",
        sa.Column("transfer_account_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "recurring_transactions_transfer_account_id_fkey",
        "recurring_transactions",
        "accounts",
        ["transfer_account_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(
        "recurring_transactions_transfer_account_id_fkey",
        "recurring_transactions",
        type_="foreignkey",
    )
    op.drop_column("recurring_transactions", "transfer_account_id")
