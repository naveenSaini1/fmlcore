"""Membership purchase snapshots and permanent chat credits."""
from alembic import op
import sqlalchemy as sa

revision = "20261125_0924"
down_revision = "20261117_0923"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("membership_plan", sa.String(20), nullable=False, server_default="free"))
    op.add_column("users", sa.Column("membership_expires_at", sa.DateTime(timezone=True)))
    op.add_column("users", sa.Column("chat_credits", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("users", sa.Column("chat_grants_total", sa.Integer(), nullable=False, server_default="1"))
    op.create_check_constraint("ck_user_chat_credits", "users", "chat_credits >= 0 AND chat_grants_total >= chat_credits")
    # Grandfather every existing chat, without giving those users a second free chat.
    op.execute("""UPDATE users u SET chat_credits = 0,
        chat_grants_total = (SELECT count(*) FROM chat_participants p WHERE p.user_id=u.id)
        WHERE EXISTS (SELECT 1 FROM chat_participants p WHERE p.user_id=u.id)""")
    op.create_table("membership_plans",
        sa.Column("code", sa.String(20), primary_key=True),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column("months", sa.Integer(), nullable=False),
        sa.Column("chat_grant", sa.Integer(), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("updated_by_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.CheckConstraint("amount_paise > 0 AND months > 0 AND chat_grant > 0"))
    op.execute("""INSERT INTO membership_plans(code, amount_paise, months, chat_grant, enabled)
        VALUES ('classic',10000,1,3,true),('medium',15000,1,2,true),('high',20000,1,4,true)""")
    op.create_table("membership_orders",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("plan", sa.String(20), nullable=False),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("months", sa.Integer(), nullable=False),
        sa.Column("chat_grant", sa.Integer(), nullable=False),
        sa.Column("provider_order_id", sa.String(100), unique=True),
        sa.Column("provider_payment_id", sa.String(100), unique=True),
        sa.Column("status", sa.String(30), nullable=False),
        sa.Column("review_reason", sa.String(200)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("paid_at", sa.DateTime(timezone=True)),
        sa.Column("starts_at", sa.DateTime(timezone=True)),
        sa.Column("expires_at", sa.DateTime(timezone=True)))
    op.create_index("ix_membership_orders_user_id", "membership_orders", ["user_id"])
    op.create_index("ix_membership_orders_created_at", "membership_orders", ["created_at"])


def downgrade():
    op.drop_table("membership_orders")
    op.drop_table("membership_plans")
    op.drop_constraint("ck_user_chat_credits", "users")
    for name in ("chat_grants_total", "chat_credits", "membership_expires_at", "membership_plan"):
        op.drop_column("users", name)
