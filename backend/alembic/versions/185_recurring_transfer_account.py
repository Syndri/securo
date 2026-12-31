"""recurring transfer account: a recurring payment from one account to another

Revision ID: 185
Revises: 184

A recurring rule can name a second account it pays into, so a fixed monthly
credit card payment lowers the checking account and the card's balance owed
on every occurrence (ADR 0901). Existing rules keep a null column and behave
as before.
"""
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "185"
down_revision = "184"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # A database that ran this migration under its first number, 163, before
    # upstream took that number already has the column: it is stamped back to
    # 162 to run upstream's migrations, and this one then finds its work done.
    columns = {
        c["name"] for c in sa.inspect(op.get_bind()).get_columns("recurring_transactions")
    }
    if "transfer_account_id" in columns:
        return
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
