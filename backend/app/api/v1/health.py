import asyncio
import time

import redis.asyncio as aioredis
from fastapi import APIRouter, Depends
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.schemas import HealthResponse
from app.core.config import get_settings
from app.core.database import get_db
from app.db.models import Entity, Record

router = APIRouter(tags=["Health"])
settings = get_settings()

START_TIME = time.monotonic()

_HEALTH_COUNT_TTL_SECONDS = 30.0
_DB_CHECK_TIMEOUT_SECONDS = 2.5
_REDIS_CHECK_TIMEOUT_SECONDS = 0.4
_cached_counts: tuple[int, int, float] | None = None


@router.get("/health", response_model=HealthResponse)
async def get_health(db: AsyncSession = Depends(get_db)):
    """System health check verifying database and cache connectivity and basic statistics."""
    global _cached_counts
    db_status = "healthy"
    total_records = 0
    total_entities = 0

    now = time.monotonic()
    use_cached_counts = (
        settings.ENVIRONMENT != "test"
        and _cached_counts is not None
        and _cached_counts[0] > 0
        and (now - _cached_counts[2]) < _HEALTH_COUNT_TTL_SECONDS
    )

    try:
        if use_cached_counts and _cached_counts is not None:
            await asyncio.wait_for(db.execute(text("SELECT 1")), timeout=_DB_CHECK_TIMEOUT_SECONDS)
            total_records, total_entities, _ = _cached_counts
        else:
            counts_stmt = select(
                select(func.count(Record.id)).scalar_subquery(),
                select(func.count(Entity.id)).scalar_subquery(),
            )
            counts_res = await asyncio.wait_for(
                db.execute(counts_stmt),
                timeout=_DB_CHECK_TIMEOUT_SECONDS,
            )
            row = counts_res.one()
            total_records = int(row[0] or 0)
            total_entities = int(row[1] or 0)
            if settings.ENVIRONMENT != "test" and total_records > 0:
                _cached_counts = (total_records, total_entities, now)
    except TimeoutError:
        db_status = f"unhealthy: database health check timed out after {_DB_CHECK_TIMEOUT_SECONDS}s"
        if _cached_counts is not None:
            total_records, total_entities, _ = _cached_counts
        try:
            await asyncio.wait_for(db.rollback(), timeout=0.2)
        except Exception:
            pass
    except Exception as e:
        db_status = f"unhealthy: {e}"
        try:
            await asyncio.wait_for(db.rollback(), timeout=0.2)
        except Exception:
            pass

    redis_status = "disabled"
    redis_client = None
    try:
        redis_client = aioredis.from_url(
            settings.REDIS_URL,
            socket_connect_timeout=0.2,
            socket_timeout=0.2,
        )
        await asyncio.wait_for(redis_client.ping(), timeout=_REDIS_CHECK_TIMEOUT_SECONDS)
        redis_status = "healthy"
    except Exception:
        redis_status = "unavailable"
    finally:
        if redis_client is not None:
            try:
                await asyncio.wait_for(redis_client.aclose(), timeout=0.2)
            except Exception:
                pass

    uptime = round(time.monotonic() - START_TIME, 2)

    overall_status = "healthy" if db_status == "healthy" else "degraded"

    return HealthResponse(
        status=overall_status,
        version=settings.VERSION,
        database=db_status,
        redis=redis_status,
        total_records=total_records,
        total_entities=total_entities,
        uptime_seconds=uptime,
    )
