import math
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import asc, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.schemas import (
    EntityDetailItem,
    EntitySimple,
    EnvelopeResponse,
    PaginationMeta,
    RecordListItem,
)
from app.core.database import get_db
from app.core.security import escape_like
from app.db.models import Entity, RecordEntity

router = APIRouter(prefix="/entities", tags=["Entities"])


@router.get("", response_model=EnvelopeResponse[list[EntitySimple]])
async def list_entities(
    q: str | None = Query(None, description="Search entity by name or normalized name"),
    entity_type: str | None = Query(
        None, description="Filter by type (company, individual, intermediary)"
    ),
    sort_by: str = Query(
        "record_count", description="Sort by (record_count, total_penalty_amount, name)"
    ),
    sort_order: str = Query("desc", description="Sort order (asc, desc)"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    """List and search tracked entities (companies, noticees, intermediaries) across regulatory orders."""
    stmt = select(Entity)
    count_stmt = select(func.count(Entity.id))

    if isinstance(q, str) and q.strip():
        raw_term = q.strip().lower()[:500]
        term = escape_like(raw_term)
        search_filter = or_(
            Entity.normalized_name.ilike(f"%{term}%", escape="\\"),
            Entity.name.ilike(f"%{term}%", escape="\\"),
        )
        stmt = stmt.where(search_filter)
        count_stmt = count_stmt.where(search_filter)

    if isinstance(entity_type, str) and entity_type.strip():
        stmt = stmt.where(Entity.entity_type == entity_type.strip().lower())
        count_stmt = count_stmt.where(Entity.entity_type == entity_type.strip().lower())

    total_res = await db.execute(count_stmt)
    total_count = total_res.scalar_one() or 0

    s_order = sort_order if isinstance(sort_order, str) else "desc"
    s_by = sort_by if isinstance(sort_by, str) else "record_count"
    p_num = page if isinstance(page, int) else 1
    p_size = page_size if isinstance(page_size, int) else 20

    order_func = desc if s_order.lower() == "desc" else asc
    sort_columns: dict[str, Any] = {
        "record_count": Entity.record_count,
        "total_penalty_amount": Entity.total_penalty_amount,
        "name": Entity.name,
    }
    sort_column: Any = sort_columns.get(s_by, Entity.record_count)

    stmt = stmt.order_by(order_func(sort_column))

    offset = (p_num - 1) * p_size
    stmt = stmt.offset(offset).limit(p_size)

    result = await db.execute(stmt)
    entities = result.scalars().all()

    total_pages = math.ceil(total_count / page_size) if page_size > 0 else 1

    return EnvelopeResponse(
        data=[
            EntitySimple(
                id=e.id,
                name=e.name,
                normalized_name=e.normalized_name,
                entity_type=e.entity_type,
                record_count=e.record_count,
                total_penalty_amount=float(e.total_penalty_amount or 0.0),
            )
            for e in entities
        ],
        meta=PaginationMeta(
            total=total_count,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        ),
    )


@router.get("/summary")
async def get_entities_summary(
    db: AsyncSession = Depends(get_db),
):
    """
    Get high-level summary KPIs for entities across the entire registry.
    """
    total_stmt = select(func.count(Entity.id))
    corps_stmt = select(func.count(Entity.id)).where(Entity.entity_type == "company")
    indiv_stmt = select(func.count(Entity.id)).where(Entity.entity_type == "individual")
    interm_stmt = select(func.count(Entity.id)).where(Entity.entity_type == "intermediary")
    penalty_stmt = select(func.coalesce(func.sum(Entity.total_penalty_amount), 0.0))
    top_stmt = select(Entity).order_by(Entity.total_penalty_amount.desc()).limit(1)

    total_count = (await db.execute(total_stmt)).scalar_one() or 0
    corps_count = (await db.execute(corps_stmt)).scalar_one() or 0
    indiv_count = (await db.execute(indiv_stmt)).scalar_one() or 0
    interm_count = (await db.execute(interm_stmt)).scalar_one() or 0
    total_penalty = float((await db.execute(penalty_stmt)).scalar_one() or 0.0)
    top_res = await db.execute(top_stmt)
    top_entity = top_res.scalars().first()

    return {
        "total_entities": total_count,
        "total_companies": corps_count,
        "total_individuals": indiv_count,
        "total_intermediaries": interm_count,
        "total_penalty_exposure": total_penalty,
        "top_entity": {
            "id": str(top_entity.id),
            "name": top_entity.name,
            "normalized_name": top_entity.normalized_name,
            "entity_type": top_entity.entity_type,
            "total_penalty_amount": float(top_entity.total_penalty_amount or 0.0),
            "record_count": top_entity.record_count,
        } if top_entity else None,
    }


@router.get("/{entity_id}", response_model=EntityDetailItem)
async def get_entity_detail(
    entity_id: str,
    db: AsyncSession = Depends(get_db),
):
    """
    Retrieve comprehensive entity dossier with linked historical orders and penalty sums.
    Supports lookup by UUID or entity name.
    """
    clean_id = entity_id.strip()
    id_filter = None
    try:
        val = uuid.UUID(clean_id)
        id_filter = or_(
            Entity.id == val,
            Entity.name.ilike(clean_id),
            Entity.normalized_name.ilike(clean_id.lower()),
        )
    except (ValueError, AttributeError):
        id_filter = or_(Entity.name.ilike(clean_id), Entity.normalized_name.ilike(clean_id.lower()))

    stmt = (
        select(Entity)
        .where(id_filter)
        .options(selectinload(Entity.record_links).selectinload(RecordEntity.record))
    )
    result = await db.execute(stmt)
    entity = result.scalar_one_or_none()

    if not entity:
        raise HTTPException(status_code=404, detail="Entity not found")

    recent_records = []
    if entity.record_links:
        for rl in entity.record_links:
            if rl.record:
                recent_records.append(RecordListItem.model_validate(rl.record))

    return EntityDetailItem(
        id=entity.id,
        name=entity.name,
        normalized_name=entity.normalized_name,
        entity_type=entity.entity_type,
        first_seen=entity.first_seen,
        last_seen=entity.last_seen,
        record_count=entity.record_count,
        total_penalty_amount=float(entity.total_penalty_amount or 0.0),
        recent_records=recent_records,
    )
