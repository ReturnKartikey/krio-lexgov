import csv
import io
import json
import uuid
from datetime import UTC, date, datetime
from typing import Any, Optional

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import TypeDecorator

from app.core.database import Base
from app.core.logging import logger


class SafeUUID(TypeDecorator):
    """Platform-independent GUID/UUID type."""

    impl = String(36)
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        return str(value)

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        if isinstance(value, uuid.UUID):
            return value
        try:
            return uuid.UUID(str(value))
        except (ValueError, AttributeError):
            return value


class SafeJSON(TypeDecorator):
    """Platform-independent JSON type."""

    impl = Text
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(JSONB())
        else:
            return dialect.type_descriptor(Text())

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if dialect.name == "postgresql":
            return value
        return json.dumps(value)

    def process_result_value(self, value, dialect):
        if value is None:
            return {}
        if isinstance(value, str):
            try:
                return json.loads(value)
            except (json.JSONDecodeError, TypeError) as e:
                logger.warning(f"Failed to decode JSON from database value: {e}")
                return {}
        if isinstance(value, dict):
            return value
        return value


class SafeArray(TypeDecorator):
    """Platform-independent String Array type."""

    impl = Text
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(ARRAY(String))
        else:
            return dialect.type_descriptor(Text())

    def process_bind_param(self, value, dialect):
        if value is None:
            return [] if dialect.name == "postgresql" else "[]"
        if isinstance(value, str):
            value = [value]
        if dialect.name == "postgresql":
            return list(value)
        return json.dumps(list(value))

    def process_result_value(self, value, dialect):
        if value is None:
            return []
        if isinstance(value, list):
            if len(value) > 1 and all(isinstance(x, str) and len(x) == 1 for x in value):
                joined = "".join(value)
                if joined.startswith("{") and joined.endswith("}"):
                    try:
                        reader = csv.reader(io.StringIO(joined[1:-1]))
                        for row in reader:
                            return [r.strip('"') for r in row if r.strip('"')]
                    except csv.Error as e:
                        logger.warning(f"Failed to parse CSV array from joined list: {e}")
                try:
                    parsed = json.loads(joined)
                    if isinstance(parsed, list):
                        return parsed
                except (json.JSONDecodeError, TypeError):
                    pass
            return value
        if isinstance(value, str):
            if value.startswith("{") and value.endswith("}"):
                try:
                    reader = csv.reader(io.StringIO(value[1:-1]))
                    for row in reader:
                        return [r.strip('"') for r in row if r.strip('"')]
                except csv.Error as e:
                    logger.warning(f"Failed to parse CSV array from string: {e}")
            try:
                parsed = json.loads(value)
                if isinstance(parsed, list):
                    return parsed
            except (json.JSONDecodeError, TypeError):
                return [value]
        return value


class Source(Base):
    __tablename__ = "sources"

    id: Mapped[uuid.UUID] = mapped_column(SafeUUID, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    base_url: Mapped[str] = mapped_column(String(1024), nullable=False)
    adapter_key: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )

    # Relationships
    raw_documents: Mapped[list["RawDocument"]] = relationship(
        "RawDocument", back_populates="source", cascade="all, delete-orphan"
    )
    records: Mapped[list["Record"]] = relationship(
        "Record", back_populates="source", cascade="all, delete-orphan"
    )
    ingestion_runs: Mapped[list["IngestionRun"]] = relationship(
        "IngestionRun", back_populates="source", cascade="all, delete-orphan"
    )
    crawl_state: Mapped[Optional["CrawlState"]] = relationship(
        "CrawlState", back_populates="source", uselist=False, cascade="all, delete-orphan"
    )


class RawDocument(Base):
    __tablename__ = "raw_documents"

    id: Mapped[uuid.UUID] = mapped_column(SafeUUID, primary_key=True, default=uuid.uuid4)
    source_id: Mapped[uuid.UUID] = mapped_column(
        SafeUUID, ForeignKey("sources.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source_ref: Mapped[str] = mapped_column(String(1024), nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    fetched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    storage_path: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    http_status: Mapped[int] = mapped_column(Integer, default=200, nullable=False)
    mime_type: Mapped[str] = mapped_column(String(100), default="text/html", nullable=False)
    raw_content: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Relationships
    source: Mapped["Source"] = relationship("Source", back_populates="raw_documents")
    record: Mapped[Optional["Record"]] = relationship(
        "Record", back_populates="raw_document", uselist=False
    )

    __table_args__ = (Index("ix_raw_documents_hash_source", "source_id", "content_hash"),)


class Record(Base):
    __tablename__ = "records"

    id: Mapped[uuid.UUID] = mapped_column(SafeUUID, primary_key=True, default=uuid.uuid4)
    source_id: Mapped[uuid.UUID] = mapped_column(
        SafeUUID, ForeignKey("sources.id", ondelete="CASCADE"), nullable=False, index=True
    )
    raw_document_id: Mapped[uuid.UUID | None] = mapped_column(
        SafeUUID, ForeignKey("raw_documents.id", ondelete="SET NULL"), nullable=True, index=True
    )
    external_id: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    record_type: Mapped[str] = mapped_column(
        String(100), default="order", nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    entity_names: Mapped[list[str]] = mapped_column(SafeArray, default=list, nullable=False)
    jurisdiction: Mapped[str | None] = mapped_column(String(255), nullable=True)
    state: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    amount: Mapped[float | None] = mapped_column(Numeric(18, 2), nullable=True)
    status: Mapped[str] = mapped_column(String(100), default="active", nullable=False, index=True)
    published_date: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    source_url: Mapped[str] = mapped_column(String(2048), nullable=False)
    ingested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
        nullable=False,
    )
    raw_metadata: Mapped[dict[str, Any]] = mapped_column(SafeJSON, default=dict, nullable=False)

    # Relationships
    source: Mapped["Source"] = relationship("Source", back_populates="records")
    raw_document: Mapped[Optional["RawDocument"]] = relationship(
        "RawDocument", back_populates="record"
    )
    record_entities: Mapped[list["RecordEntity"]] = relationship(
        "RecordEntity", back_populates="record", cascade="all, delete-orphan"
    )

    __table_args__ = (
        Index("ix_records_source_ext_id", "source_id", "external_id", unique=True),
        Index("ix_records_pub_date_state", "published_date", "state"),
    )


class Entity(Base):
    __tablename__ = "entities"

    id: Mapped[uuid.UUID] = mapped_column(SafeUUID, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(512), nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(512), nullable=False, index=True)
    entity_type: Mapped[str] = mapped_column(
        String(100), default="company", nullable=False, index=True
    )  # company, individual, intermediary
    first_seen: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    last_seen: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    record_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    total_penalty_amount: Mapped[float] = mapped_column(Numeric(18, 2), default=0.0, nullable=False)

    # Relationships
    record_links: Mapped[list["RecordEntity"]] = relationship(
        "RecordEntity", back_populates="entity", cascade="all, delete-orphan"
    )


class RecordEntity(Base):
    __tablename__ = "record_entities"

    id: Mapped[uuid.UUID] = mapped_column(SafeUUID, primary_key=True, default=uuid.uuid4)
    record_id: Mapped[uuid.UUID] = mapped_column(
        SafeUUID, ForeignKey("records.id", ondelete="CASCADE"), nullable=False, index=True
    )
    entity_id: Mapped[uuid.UUID] = mapped_column(
        SafeUUID, ForeignKey("entities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    role: Mapped[str] = mapped_column(
        String(100), default="noticee", nullable=False
    )  # noticee, respondent, intermediary, regulator

    # Relationships
    record: Mapped["Record"] = relationship("Record", back_populates="record_entities")
    entity: Mapped["Entity"] = relationship("Entity", back_populates="record_links")

    __table_args__ = (
        Index("ix_record_entity_unique", "record_id", "entity_id", "role", unique=True),
    )


class IngestionRun(Base):
    __tablename__ = "ingestion_runs"

    id: Mapped[uuid.UUID] = mapped_column(SafeUUID, primary_key=True, default=uuid.uuid4)
    source_id: Mapped[uuid.UUID] = mapped_column(
        SafeUUID, ForeignKey("sources.id", ondelete="CASCADE"), nullable=False, index=True
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(
        String(50), default="running", nullable=False, index=True
    )  # queued, running, success, partial, failed
    records_seen: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    records_added: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    records_updated: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    records_failed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    duration_seconds: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)
    error_log: Mapped[str | None] = mapped_column(Text, nullable=True)
    triggered_by: Mapped[str] = mapped_column(String(100), default="scheduler", nullable=False)

    # Relationships
    source: Mapped["Source"] = relationship("Source", back_populates="ingestion_runs")


class CrawlState(Base):
    __tablename__ = "crawl_state"

    id: Mapped[uuid.UUID] = mapped_column(SafeUUID, primary_key=True, default=uuid.uuid4)
    source_id: Mapped[uuid.UUID] = mapped_column(
        SafeUUID, ForeignKey("sources.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    last_cursor: Mapped[str | None] = mapped_column(String(255), nullable=True)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    total_runs: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # Relationships
    source: Mapped["Source"] = relationship("Source", back_populates="crawl_state")


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(SafeUUID, primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(320), nullable=False, unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(
        String(32), default="analyst", nullable=False, index=True
    )  # analyst | admin
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Relationships
    sessions: Mapped[list["UserSession"]] = relationship(
        "UserSession", back_populates="user", cascade="all, delete-orphan"
    )
    saved_records: Mapped[list["SavedRecord"]] = relationship(
        "SavedRecord", back_populates="user", cascade="all, delete-orphan"
    )
    watched_entities: Mapped[list["WatchedEntity"]] = relationship(
        "WatchedEntity", back_populates="user", cascade="all, delete-orphan"
    )
    saved_views: Mapped[list["SavedView"]] = relationship(
        "SavedView", back_populates="user", cascade="all, delete-orphan"
    )
    saved_briefs: Mapped[list["SavedBrief"]] = relationship(
        "SavedBrief", back_populates="user", cascade="all, delete-orphan"
    )


class UserSession(Base):
    __tablename__ = "user_sessions"

    id: Mapped[uuid.UUID] = mapped_column(SafeUUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        SafeUUID, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    user_agent: Mapped[str | None] = mapped_column(String(512), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )

    user: Mapped["User"] = relationship("User", back_populates="sessions")


class SavedRecord(Base):
    __tablename__ = "saved_records"

    id: Mapped[uuid.UUID] = mapped_column(SafeUUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        SafeUUID, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    record_id: Mapped[uuid.UUID] = mapped_column(
        SafeUUID, ForeignKey("records.id", ondelete="CASCADE"), nullable=False, index=True
    )
    matter_tag: Mapped[str] = mapped_column(String(80), default="Saved", nullable=False, index=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
        nullable=False,
    )

    user: Mapped["User"] = relationship("User", back_populates="saved_records")
    record: Mapped["Record"] = relationship("Record")

    __table_args__ = (
        UniqueConstraint("user_id", "record_id", name="uq_saved_record_user_record"),
    )


class WatchedEntity(Base):
    __tablename__ = "watched_entities"

    id: Mapped[uuid.UUID] = mapped_column(SafeUUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        SafeUUID, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    entity_id: Mapped[uuid.UUID] = mapped_column(
        SafeUUID, ForeignKey("entities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )

    user: Mapped["User"] = relationship("User", back_populates="watched_entities")
    entity: Mapped["Entity"] = relationship("Entity")

    __table_args__ = (
        UniqueConstraint("user_id", "entity_id", name="uq_watched_entity_user_entity"),
    )


class SavedView(Base):
    __tablename__ = "saved_views"

    id: Mapped[uuid.UUID] = mapped_column(SafeUUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        SafeUUID, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    filters: Mapped[dict[str, Any]] = mapped_column(SafeJSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )

    user: Mapped["User"] = relationship("User", back_populates="saved_views")


class SavedBrief(Base):
    __tablename__ = "saved_briefs"

    id: Mapped[uuid.UUID] = mapped_column(SafeUUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        SafeUUID, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    query: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    mode: Mapped[str] = mapped_column(String(50), default="risk_brief", nullable=False)
    snapshot: Mapped[dict[str, Any]] = mapped_column(SafeJSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )

    user: Mapped["User"] = relationship("User", back_populates="saved_briefs")
