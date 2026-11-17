"""Add optional built-in stickers and GIFs to comments."""
from alembic import op
import sqlalchemy as sa

revision = "20261117_0923"
down_revision = "20261114_0922"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("comments", sa.Column("media_id", sa.String(64), nullable=True))


def downgrade():
    op.drop_column("comments", "media_id")
