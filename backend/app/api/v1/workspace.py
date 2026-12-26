import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.schemas import (
    RecordListItem,
    SaveBriefRequest,
    SavedBriefItem,
    SavedRecordItem,
    SavedViewItem,
    SaveRecordRequest,
    SaveViewRequest,
    StatusMessageResponse,
    WatchedEntityItem,
    WorkspaceSummaryResponse,
)
from app.core.auth import as_utc, get_current_user
from app.core.database import get_db
from app.db.models import (
    Entity,
    Record,
    RecordEntity,
    SavedBrief,
    SavedRecord,
    SavedView,
    User,
    WatchedEntity,
)

router = APIRouter(prefix="/workspace", tags=["Workspace"])

_ALLOWED_FILTER_KEYS = {
    "q",
    "state",
    "entity",
    "record_type",
    "penalty_slab",
    "date_from",
    "date_to",
    "sort_by",
    "sort_order",
}


def _set_no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store, private"


def _sanitize_filters(raw_filters: dict[str, Any]) -> dict[str, str]:
    cleaned: dict[str, str] = {}
    for k, v in raw_filters.items():
        if k in _ALLOWED_FILTER_KEYS and v is not None:
            s = str(v).strip()[:300]
            if s:
                cleaned[k] = s
    return cleaned


async def _compute_watchlist_matches(
    db: AsyncSession,
    watched_rows: list[WatchedEntity],
    include_records: bool = False,
) -> tuple[dict[uuid.UUID, int], dict[uuid.UUID, list[RecordListItem]]]:
    if not watched_rows:
        return {}, {}

    entity_ids = [w.entity_id for w in watched_rows]
    seen_map = {w.entity_id: as_utc(w.last_seen_at) for w in watched_rows}

    stmt = (
        select(RecordEntity.entity_id, Record)
        .join(Record, RecordEntity.record_id == Record.id)
        .where(RecordEntity.entity_id.in_(entity_ids))
        .order_by(desc(Record.ingested_at))
    )
    res = await db.execute(stmt)
    counts: dict[uuid.UUID, int] = {eid: 0 for eid in entity_ids}
    recent_map: dict[uuid.UUID, list[RecordListItem]] = {eid: [] for eid in entity_ids}
    seen_record_ids: dict[uuid.UUID, set[uuid.UUID]] = {eid: set() for eid in entity_ids}

    for eid, record in res.all():
        if record.id in seen_record_ids[eid]:
            continue
        seen_record_ids[eid].add(record.id)
        if as_utc(record.ingested_at) > seen_map[eid]:
            counts[eid] = counts.get(eid, 0) + 1
        if include_records and len(recent_map[eid]) < 5:
            recent_map[eid].append(RecordListItem.model_validate(record))

    return counts, recent_map


@router.get("/summary", response_model=WorkspaceSummaryResponse)
async def get_workspace_summary(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Lightweight workspace bootstrap returning counts, saved IDs, unread alerts, and saved views."""
    _set_no_store(response)

    sr_res = await db.execute(
        select(SavedRecord.record_id).where(SavedRecord.user_id == current_user.id)
    )
    saved_record_ids = [str(row[0]) for row in sr_res.all()]

    we_res = await db.execute(
        select(WatchedEntity).where(WatchedEntity.user_id == current_user.id)
    )
    watched_rows = list(we_res.scalars().all())
    watched_entity_ids = [str(w.entity_id) for w in watched_rows]
    match_counts, _ = await _compute_watchlist_matches(db, watched_rows, include_records=False)
    unread_watchlist_count = sum(match_counts.values())

    sv_res = await db.execute(
        select(SavedView)
        .where(SavedView.user_id == current_user.id)
        .order_by(desc(SavedView.created_at))
    )
    saved_views = [SavedViewItem.model_validate(v) for v in sv_res.scalars().all()]

    briefs_count_res = await db.execute(
        select(func.count(SavedBrief.id)).where(SavedBrief.user_id == current_user.id)
    )
    saved_briefs_count = int(briefs_count_res.scalar_one() or 0)

    return WorkspaceSummaryResponse(
        saved_records_count=len(saved_record_ids),
        watched_entities_count=len(watched_entity_ids),
        saved_views_count=len(saved_views),
        saved_briefs_count=saved_briefs_count,
        unread_watchlist_count=unread_watchlist_count,
        saved_record_ids=saved_record_ids,
        watched_entity_ids=watched_entity_ids,
        saved_views=saved_views,
    )


# ---------------------------------------------------------------------------
# Saved Records (Bookmarks + Matter Tags + Analyst Notes)
# ---------------------------------------------------------------------------


@router.get("/saved-records", response_model=list[SavedRecordItem])
async def list_saved_records(
    response: Response,
    matter_tag: str | None = Query(None, max_length=80),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _set_no_store(response)
    stmt = (
        select(SavedRecord)
        .where(SavedRecord.user_id == current_user.id)
        .options(selectinload(SavedRecord.record))
        .order_by(desc(SavedRecord.updated_at))
    )
    if matter_tag and matter_tag.strip():
        stmt = stmt.where(SavedRecord.matter_tag == matter_tag.strip())

    res = await db.execute(stmt)
    rows = res.scalars().all()
    items: list[SavedRecordItem] = []
    for row in rows:
        if row.record is None:
            continue
        items.append(
            SavedRecordItem(
                id=row.id,
                record_id=row.record_id,
                matter_tag=row.matter_tag,
                note=row.note,
                created_at=row.created_at,
                updated_at=row.updated_at,
                record=RecordListItem.model_validate(row.record),
            )
        )
    return items


@router.put("/saved-records/{record_id}", response_model=SavedRecordItem)
async def upsert_saved_record(
    record_id: uuid.UUID,
    payload: SaveRecordRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _set_no_store(response)
    rec_res = await db.execute(select(Record).where(Record.id == record_id))
    record = rec_res.scalar_one_or_none()
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Record not found.")

    existing_res = await db.execute(
        select(SavedRecord).where(
            SavedRecord.user_id == current_user.id,
            SavedRecord.record_id == record_id,
        )
    )
    saved = existing_res.scalar_one_or_none()
    now = datetime.now(UTC)

    if saved is not None:
        saved.matter_tag = payload.matter_tag
        if payload.note is not None:
            saved.note = payload.note.strip() or None
        saved.updated_at = now
    else:
        saved = SavedRecord(
            id=uuid.uuid4(),
            user_id=current_user.id,
            record_id=record_id,
            matter_tag=payload.matter_tag,
            note=payload.note.strip() if payload.note else None,
            created_at=now,
            updated_at=now,
        )
        db.add(saved)

    await db.commit()
    await db.refresh(saved)

    return SavedRecordItem(
        id=saved.id,
        record_id=saved.record_id,
        matter_tag=saved.matter_tag,
        note=saved.note,
        created_at=saved.created_at,
        updated_at=saved.updated_at,
        record=RecordListItem.model_validate(record),
    )


@router.delete("/saved-records/{record_id}", response_model=StatusMessageResponse)
async def delete_saved_record(
    record_id: uuid.UUID,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _set_no_store(response)
    res = await db.execute(
        select(SavedRecord).where(
            SavedRecord.user_id == current_user.id,
            SavedRecord.record_id == record_id,
        )
    )
    saved = res.scalar_one_or_none()
    if saved is not None:
        await db.delete(saved)
        await db.commit()
    return StatusMessageResponse(message="Order removed from saved workspace.")


# ---------------------------------------------------------------------------
# Watched Entities (In-App Watchlist Feed & New Match Badges)
# ---------------------------------------------------------------------------


@router.get("/watchlist", response_model=list[WatchedEntityItem])
async def list_watchlist(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _set_no_store(response)
    stmt = (
        select(WatchedEntity)
        .where(WatchedEntity.user_id == current_user.id)
        .options(selectinload(WatchedEntity.entity))
        .order_by(desc(WatchedEntity.created_at))
    )
    res = await db.execute(stmt)
    watched_rows = list(res.scalars().all())
    counts, recent_map = await _compute_watchlist_matches(db, watched_rows, include_records=True)

    items: list[WatchedEntityItem] = []
    for w in watched_rows:
        if w.entity is None:
            continue
        items.append(
            WatchedEntityItem(
                id=w.id,
                entity_id=w.entity_id,
                name=w.entity.name,
                normalized_name=w.entity.normalized_name,
                entity_type=w.entity.entity_type,
                record_count=w.entity.record_count,
                total_penalty_amount=float(w.entity.total_penalty_amount or 0.0),
                last_seen_at=w.last_seen_at,
                created_at=w.created_at,
                new_orders_count=counts.get(w.entity_id, 0),
                recent_matches=recent_map.get(w.entity_id, []),
            )
        )
    return items


@router.put("/watchlist/{entity_id}", response_model=WatchedEntityItem)
async def watch_entity(
    entity_id: uuid.UUID,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _set_no_store(response)
    ent_res = await db.execute(select(Entity).where(Entity.id == entity_id))
    entity = ent_res.scalar_one_or_none()
    if entity is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entity not found.")

    existing_res = await db.execute(
        select(WatchedEntity).where(
            WatchedEntity.user_id == current_user.id,
            WatchedEntity.entity_id == entity_id,
        )
    )
    watched = existing_res.scalar_one_or_none()
    if watched is None:
        now = datetime.now(UTC)
        watched = WatchedEntity(
            id=uuid.uuid4(),
            user_id=current_user.id,
            entity_id=entity_id,
            last_seen_at=now,
            created_at=now,
        )
        db.add(watched)
        await db.commit()
        await db.refresh(watched)

    counts, recent_map = await _compute_watchlist_matches(db, [watched], include_records=True)
    return WatchedEntityItem(
        id=watched.id,
        entity_id=watched.entity_id,
        name=entity.name,
        normalized_name=entity.normalized_name,
        entity_type=entity.entity_type,
        record_count=entity.record_count,
        total_penalty_amount=float(entity.total_penalty_amount or 0.0),
        last_seen_at=watched.last_seen_at,
        created_at=watched.created_at,
        new_orders_count=counts.get(entity.id, 0),
        recent_matches=recent_map.get(entity.id, []),
    )


@router.post("/watchlist/{entity_id}/mark-read", response_model=StatusMessageResponse)
async def mark_watchlist_read(
    entity_id: uuid.UUID,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _set_no_store(response)
    res = await db.execute(
        select(WatchedEntity).where(
            WatchedEntity.user_id == current_user.id,
            WatchedEntity.entity_id == entity_id,
        )
    )
    watched = res.scalar_one_or_none()
    if watched is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Entity is not on your watchlist."
        )
    watched.last_seen_at = datetime.now(UTC)
    await db.commit()
    return StatusMessageResponse(message="Watchlist alerts marked as read.")


@router.delete("/watchlist/{entity_id}", response_model=StatusMessageResponse)
async def unwatch_entity(
    entity_id: uuid.UUID,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _set_no_store(response)
    res = await db.execute(
        select(WatchedEntity).where(
            WatchedEntity.user_id == current_user.id,
            WatchedEntity.entity_id == entity_id,
        )
    )
    watched = res.scalar_one_or_none()
    if watched is not None:
        await db.delete(watched)
        await db.commit()
    return StatusMessageResponse(message="Entity removed from watchlist.")


# ---------------------------------------------------------------------------
# Saved Explorer Filter Views (Synced to Ctrl+K Command Palette)
# ---------------------------------------------------------------------------


@router.get("/saved-views", response_model=list[SavedViewItem])
async def list_saved_views(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _set_no_store(response)
    res = await db.execute(
        select(SavedView)
        .where(SavedView.user_id == current_user.id)
        .order_by(desc(SavedView.created_at))
    )
    return [SavedViewItem.model_validate(v) for v in res.scalars().all()]


@router.post("/saved-views", response_model=SavedViewItem, status_code=status.HTTP_201_CREATED)
async def create_saved_view(
    payload: SaveViewRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _set_no_store(response)
    clean_filters = _sanitize_filters(payload.filters)
    if not clean_filters:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Apply at least one filter before saving a view.",
        )

    view = SavedView(
        id=uuid.uuid4(),
        user_id=current_user.id,
        name=payload.name,
        filters=clean_filters,
        created_at=datetime.now(UTC),
    )
    db.add(view)
    await db.commit()
    await db.refresh(view)
    return SavedViewItem.model_validate(view)


@router.delete("/saved-views/{view_id}", response_model=StatusMessageResponse)
async def delete_saved_view(
    view_id: uuid.UUID,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _set_no_store(response)
    res = await db.execute(
        select(SavedView).where(
            SavedView.id == view_id,
            SavedView.user_id == current_user.id,
        )
    )
    view = res.scalar_one_or_none()
    if view is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Saved view not found.")
    await db.delete(view)
    await db.commit()
    return StatusMessageResponse(message="Saved view deleted.")


# ---------------------------------------------------------------------------
# Saved AI Legal Risk Briefs
# ---------------------------------------------------------------------------


@router.get("/saved-briefs", response_model=list[SavedBriefItem])
async def list_saved_briefs(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _set_no_store(response)
    res = await db.execute(
        select(SavedBrief)
        .where(SavedBrief.user_id == current_user.id)
        .order_by(desc(SavedBrief.created_at))
    )
    return [SavedBriefItem.model_validate(b) for b in res.scalars().all()]


@router.post("/saved-briefs", response_model=SavedBriefItem, status_code=status.HTTP_201_CREATED)
async def create_saved_brief(
    payload: SaveBriefRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _set_no_store(response)
    brief = SavedBrief(
        id=uuid.uuid4(),
        user_id=current_user.id,
        title=payload.title.strip(),
        query=payload.query.strip(),
        mode=payload.mode.strip() or "risk_brief",
        snapshot=payload.snapshot,
        created_at=datetime.now(UTC),
    )
    db.add(brief)
    await db.commit()
    await db.refresh(brief)
    return SavedBriefItem.model_validate(brief)


@router.delete("/saved-briefs/{brief_id}", response_model=StatusMessageResponse)
async def delete_saved_brief(
    brief_id: uuid.UUID,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _set_no_store(response)
    res = await db.execute(
        select(SavedBrief).where(
            SavedBrief.id == brief_id,
            SavedBrief.user_id == current_user.id,
        )
    )
    brief = res.scalar_one_or_none()
    if brief is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Saved brief not found.")
    await db.delete(brief)
    await db.commit()
    return StatusMessageResponse(message="Saved AI brief deleted.")
