"""Add auth users, sessions, and compliance workspace tables

Revision ID: 002_auth_and_workspace
Revises: 001_initial_schema
Create Date: 2026-12-25 12:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "002_auth_and_workspace"
down_revision: str | None = "001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _json_type(dialect_name: str):
    return JSONB() if dialect_name == "postgresql" else sa.Text()


def upgrade() -> None:
    conn = op.get_bind()
    json_col = _json_type(conn.dialect.name)

    # 1. Users
    op.create_table(
        "users",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("email", sa.String(320), nullable=False, unique=True),
        sa.Column("full_name", sa.String(160), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("role", sa.String(32), nullable=False, server_default="analyst"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)
    op.create_index("ix_users_role", "users", ["role"])

    # 2. User sessions (SHA-256 hashed opaque tokens)
    op.create_table(
        "user_sessions",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("user_agent", sa.String(512), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_user_sessions_user_id", "user_sessions", ["user_id"])
    op.create_index("ix_user_sessions_token_hash", "user_sessions", ["token_hash"], unique=True)
    op.create_index("ix_user_sessions_expires_at", "user_sessions", ["expires_at"])

    # 3. Saved records (bookmarks + matter tags + private analyst notes)
    op.create_table(
        "saved_records",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "record_id",
            sa.String(36),
            sa.ForeignKey("records.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("matter_tag", sa.String(80), nullable=False, server_default="Saved"),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("user_id", "record_id", name="uq_saved_record_user_record"),
    )
    op.create_index("ix_saved_records_user_id", "saved_records", ["user_id"])
    op.create_index("ix_saved_records_record_id", "saved_records", ["record_id"])
    op.create_index("ix_saved_records_matter_tag", "saved_records", ["matter_tag"])

    # 4. Watched entities (in-app new-order match feed)
    op.create_table(
        "watched_entities",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "entity_id",
            sa.String(36),
            sa.ForeignKey("entities.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("user_id", "entity_id", name="uq_watched_entity_user_entity"),
    )
    op.create_index("ix_watched_entities_user_id", "watched_entities", ["user_id"])
    op.create_index("ix_watched_entities_entity_id", "watched_entities", ["entity_id"])

    # 5. Saved explorer filter views
    op.create_table(
        "saved_views",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("filters", json_col, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_saved_views_user_id", "saved_views", ["user_id"])

    # 6. Saved AI synthesis briefs
    op.create_table(
        "saved_briefs",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.String(240), nullable=False),
        sa.Column("query", sa.String(500), nullable=False, server_default=""),
        sa.Column("mode", sa.String(50), nullable=False, server_default="risk_brief"),
        sa.Column("snapshot", json_col, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_saved_briefs_user_id", "saved_briefs", ["user_id"])


def downgrade() -> None:
    op.drop_table("saved_briefs")
    op.drop_table("saved_views")
    op.drop_table("watched_entities")
    op.drop_table("saved_records")
    op.drop_table("user_sessions")
    op.drop_table("users")
