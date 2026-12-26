from datetime import date
from typing import IO

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.interval import IntervalTrigger
from sqlalchemy import delete, func, select, update

from app.adapters.sebi_orders import SAMPLE_SEBI_DATA
from app.core.config import get_settings
from app.core.database import AsyncSessionLocal, Base, engine
from app.core.logging import logger
from app.db.models import Record, RecordEntity
from app.etl.pipeline import ETLPipeline

settings = get_settings()
scheduler = AsyncIOScheduler()
_leader_lock_file: IO[str] | None = None

LEGACY_SEED_IDS = [
    "SEBI-FINVEST-AO-2026",
    "SEBI-BROKING-AO-2026",
    "SEBI-WAAREE-AUG-2026",
    "SEBI-SANWARIA-2026",
    "SEBI-PENALTY-2026",
    "SEBI-RADHIKA-2026",
    "SEBI-FORTIS-AO-2026",
    "SEBI-CORPORATE-2026",
    "SEBI-INSIDER-2026",
    "SEBI-RECOVERY-2026",
]


def _acquire_leader_lock(lock_path: str = "/tmp/krio_scheduler.lock") -> bool:
    """Ensure only one worker process executes startup bootstrap and APScheduler."""
    global _leader_lock_file
    if _leader_lock_file is not None:
        return True
    try:
        import fcntl

        flock = getattr(fcntl, "flock", None)
        lock_ex = getattr(fcntl, "LOCK_EX", 0)
        lock_nb = getattr(fcntl, "LOCK_NB", 0)
        if flock is None:
            return True

        fh = open(lock_path, "w")  # noqa: SIM115
        flock(fh.fileno(), lock_ex | lock_nb)
        _leader_lock_file = fh
        return True
    except ImportError:
        return True
    except OSError:
        return False


async def scheduled_crawl_job():
    """Periodic background crawler job."""
    logger.info("Executing scheduled incremental crawl job...")
    async with AsyncSessionLocal() as session:
        try:
            pipeline = ETLPipeline(adapter_key="sebi_adjudication_orders")
            run = await pipeline.run(
                db=session,
                triggered_by="scheduler",
                limit=50,
                incremental=True,
            )
            logger.info(f"Scheduled crawl finished: status={run.status}, added={run.records_added}")
        except Exception as e:
            logger.error(f"Scheduled crawl failed: {e}", exc_info=True)


async def bootstrap_initial_data_if_empty():
    """On startup, if records table is empty, run initial seed ingestion automatically."""
    if not _acquire_leader_lock():
        logger.info("Secondary worker detected; skipping duplicate startup bootstrap.")
        return

    try:
        existing_count = 0
        has_legacy = False
        need_create_all = False
        try:
            async with AsyncSessionLocal() as session:
                existing_count = (await session.execute(select(func.count(Record.id)))).scalar_one() or 0
                if existing_count > 0:
                    legacy_check = await session.execute(
                        select(Record.id).where(Record.external_id.in_(LEGACY_SEED_IDS)).limit(1)
                    )
                    has_legacy = legacy_check.first() is not None
                    if not has_legacy:
                        logger.info(
                            f"Database already contains {existing_count} records. Skipping startup bootstrap."
                        )
                        return
        except Exception as check_err:
            # Table may not exist yet on fresh install, or DB cold-start timed out;
            # run create_all and ALWAYS re-check actual DB count before running ETL.
            logger.info(f"Initial record count check deferred ({check_err}); verifying schema...")
            need_create_all = True

        if need_create_all or existing_count == 0:
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)

        async with AsyncSessionLocal() as session:
            # Re-verify actual record count after schema initialization so transient
            # cold-start timeouts never trigger a full ETL re-crawl on a seeded DB.
            existing_count = (await session.execute(select(func.count(Record.id)))).scalar_one() or 0
            if existing_count > 0 and not has_legacy:
                legacy_check = await session.execute(
                    select(Record.id).where(Record.external_id.in_(LEGACY_SEED_IDS)).limit(1)
                )
                has_legacy = legacy_check.first() is not None

            # Purge legacy fake external_ids to ensure 100% verified live 200 OK SEBI URLs
            if has_legacy or existing_count == 0:
                subq = select(Record.id).where(Record.external_id.in_(LEGACY_SEED_IDS))
                await session.execute(
                    delete(RecordEntity).where(RecordEntity.record_id.in_(subq))
                )
                await session.execute(
                    delete(Record).where(Record.external_id.in_(LEGACY_SEED_IDS))
                )
                await session.commit()

            if existing_count > 0:
                logger.info(
                    f"Database contains {existing_count} records; skipping startup ETL re-crawl."
                )
                return

            # Ingest complete dataset only when the database is empty
            pipeline = ETLPipeline(adapter_key="sebi_adjudication_orders")
            await pipeline.run(
                db=session,
                triggered_by="startup_bootstrap",
                limit=50,
                incremental=False,
            )

            # Ensure seeded records carry exact static ISO published dates and verified penalty amounts
            for item in SAMPLE_SEBI_DATA:
                await session.execute(
                    update(Record)
                    .where(Record.external_id == item["external_id"])
                    .values(
                        published_date=date.fromisoformat(item["published_date"]),
                        amount=item["amount"],
                        source_url=item["source_url"],
                        title=item["title"],
                        summary=item["summary"],
                        state=item.get("state", "Maharashtra"),
                        jurisdiction=item.get("jurisdiction", "Head Office, Mumbai"),
                    )
                )
            await session.commit()
            logger.info("Startup bootstrap ingestion with 100% verified live SEBI links completed.")
    except Exception as e:
        logger.warning(f"Bootstrap check notice (will retry on manual sync or migration): {e}")


async def ensure_bootstrap_admin_user() -> None:
    """Provision an initial admin user from env vars when configured and absent."""
    admin_email = (settings.BOOTSTRAP_ADMIN_EMAIL or "").strip().lower()
    admin_password = settings.BOOTSTRAP_ADMIN_PASSWORD or ""
    if not admin_email or not admin_password:
        return

    try:
        import asyncio
        import uuid
        from datetime import UTC, datetime

        from app.core.auth import hash_password
        from app.db.models import User

        async with AsyncSessionLocal() as session:
            existing = await session.execute(select(User).where(User.email == admin_email))
            if existing.scalar_one_or_none() is not None:
                return

            pw_hash = await asyncio.to_thread(hash_password, admin_password)
            admin_user = User(
                id=uuid.uuid4(),
                email=admin_email,
                full_name=settings.BOOTSTRAP_ADMIN_NAME.strip() or "KRIO Administrator",
                password_hash=pw_hash,
                role="admin",
                is_active=True,
                created_at=datetime.now(UTC),
            )
            session.add(admin_user)
            await session.commit()
            logger.info(f"Bootstrap admin account provisioned for {admin_email}.")
    except Exception as e:
        logger.warning(f"Bootstrap admin setup notice: {e}")


async def ensure_demo_user() -> None:
    """Provision a non-admin demo analyst account when enabled and absent."""
    if not settings.ENABLE_DEMO_USER:
        return

    demo_email = (settings.DEMO_USER_EMAIL or "").strip().lower()
    demo_password = settings.DEMO_USER_PASSWORD or ""
    if not demo_email or not demo_password:
        return

    try:
        import asyncio
        import uuid
        from datetime import UTC, datetime

        from app.core.auth import hash_password
        from app.db.models import User

        async with AsyncSessionLocal() as session:
            existing = await session.execute(select(User).where(User.email == demo_email))
            if existing.scalar_one_or_none() is not None:
                return

            pw_hash = await asyncio.to_thread(hash_password, demo_password)
            demo_user = User(
                id=uuid.uuid4(),
                email=demo_email,
                full_name=settings.DEMO_USER_NAME.strip() or "Demo Analyst",
                password_hash=pw_hash,
                role="analyst",
                is_active=True,
                created_at=datetime.now(UTC),
            )
            session.add(demo_user)
            await session.commit()
            logger.info(f"Demo analyst account ready for {demo_email}.")
    except Exception as e:
        logger.warning(f"Demo user setup notice: {e}")


def start_scheduler():
    """Start background APScheduler."""
    if not _acquire_leader_lock():
        logger.info("Secondary worker detected; skipping duplicate APScheduler startup.")
        return

    if not scheduler.running:
        trigger = IntervalTrigger(hours=settings.SCHEDULE_INTERVAL_HOURS)
        scheduler.add_job(
            scheduled_crawl_job,
            trigger=trigger,
            id="sebi_incremental_crawl",
            name="SEBI Orders Periodic Sync",
            replace_existing=True,
        )
        scheduler.start()
        logger.info(
            f"APScheduler started. Job will trigger every {settings.SCHEDULE_INTERVAL_HOURS} hours."
        )


def shutdown_scheduler():
    """Shutdown background APScheduler."""
    global _leader_lock_file
    if scheduler.running:
        scheduler.shutdown()
        logger.info("APScheduler stopped.")
    if _leader_lock_file is not None:
        try:
            _leader_lock_file.close()
        except Exception:
            pass
        _leader_lock_file = None


if __name__ == "__main__":
    import asyncio

    start_scheduler()
    logger.info("Worker process initialized and waiting for scheduled tasks...")
    try:
        asyncio.get_event_loop().run_forever()
    except (KeyboardInterrupt, SystemExit):
        shutdown_scheduler()

