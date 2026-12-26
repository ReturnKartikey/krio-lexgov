import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from app.core.auth import hash_password, hash_session_token, verify_password
from app.core.config import get_settings
from app.core.database import get_db
from app.db.models import Entity, Record, RecordEntity, User, UserSession
from app.main import app


def test_scrypt_password_hashing_and_verification():
    h1 = hash_password("StrongPass123!")
    h2 = hash_password("StrongPass123!")
    assert h1.startswith("scrypt$")
    assert h1 != h2  # unique random salt
    assert verify_password("StrongPass123!", h1) is True
    assert verify_password("WrongPass123!", h1) is False
    assert verify_password("StrongPass123!", "invalid-format") is False


@pytest.mark.asyncio
async def test_auth_lifecycle_and_session_management(client, db_session, monkeypatch):
    settings = get_settings()

    # Unauthenticated /me returns 401
    r_me_unauth = await client.get("/api/auth/me")
    assert r_me_unauth.status_code == 401

    # Weak password rejected
    r_weak = await client.post(
        "/api/auth/register",
        json={"email": "a@example.com", "full_name": "Aarav Mehta", "password": "short"},
    )
    assert r_weak.status_code == 422

    # Register succeeds and sets HttpOnly cookie
    r_reg = await client.post(
        "/api/auth/register",
        json={
            "email": "Aarav@Example.com",
            "full_name": "Aarav Mehta",
            "password": "SecurePassword1!",
            "remember_me": True,
        },
        headers={"User-Agent": "Mozilla/5.0 Chrome/120.0 Windows NT"},
    )
    assert r_reg.status_code == 201
    assert r_reg.json()["email"] == "aarav@example.com"
    assert r_reg.json()["role"] == "analyst"
    assert "no-store" in r_reg.headers.get("cache-control", "")
    assert settings.SESSION_COOKIE_NAME in r_reg.cookies
    set_cookie_hdr = r_reg.headers.get("set-cookie", "").lower()
    assert "httponly" in set_cookie_hdr

    # Duplicate email returns 409
    r_dup = await client.post(
        "/api/auth/register",
        json={"email": "aarav@example.com", "full_name": "Other", "password": "SecurePassword1!"},
    )
    assert r_dup.status_code == 409

    # Authenticated /me works
    r_me = await client.get("/api/auth/me")
    assert r_me.status_code == 200
    assert r_me.json()["full_name"] == "Aarav Mehta"

    # Update profile
    r_patch = await client.patch("/api/auth/me", json={"full_name": "Aarav K. Mehta"})
    assert r_patch.status_code == 200
    assert r_patch.json()["full_name"] == "Aarav K. Mehta"

    # Second login creates a second active session
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client2:
        r_bad = await client2.post(
            "/api/auth/login",
            json={"email": "aarav@example.com", "password": "wrong"},
        )
        assert r_bad.status_code == 401

        r_login2 = await client2.post(
            "/api/auth/login",
            json={
                "email": "aarav@example.com",
                "password": "SecurePassword1!",
                "remember_me": False,
            },
            headers={"User-Agent": "Mozilla/5.0 Firefox/120.0 Linux"},
        )
        assert r_login2.status_code == 200

        r_sessions = await client.get("/api/auth/sessions")
        assert r_sessions.status_code == 200
        assert len(r_sessions.json()) == 2

        # Change password on client1 revokes client2's session
        r_cp = await client.post(
            "/api/auth/change-password",
            json={
                "current_password": "SecurePassword1!",
                "new_password": "BrandNewPassword2!",
            },
        )
        assert r_cp.status_code == 200

        r_me2_revoked = await client2.get("/api/auth/me")
        assert r_me2_revoked.status_code == 401

        # client1 remains signed in
        assert (await client.get("/api/auth/me")).status_code == 200

    # Logout revokes current session
    r_out = await client.post("/api/auth/logout")
    assert r_out.status_code == 200
    assert (await client.get("/api/auth/me")).status_code == 401

    # Registration disabled flag returns 403
    monkeypatch.setattr(settings, "ALLOW_PUBLIC_REGISTRATION", False)
    r_disabled = await client.post(
        "/api/auth/register",
        json={"email": "new@example.com", "full_name": "New User", "password": "SecurePassword1!"},
    )
    assert r_disabled.status_code == 403
    monkeypatch.setattr(settings, "ALLOW_PUBLIC_REGISTRATION", True)

    # Expired session is rejected
    user_res = await db_session.execute(select(User).where(User.email == "aarav@example.com"))
    user = user_res.scalar_one()
    raw_expired = "expired_test_token_123456"
    db_session.add(
        UserSession(
            id=uuid.uuid4(),
            user_id=user.id,
            token_hash=hash_session_token(raw_expired),
            expires_at=datetime.now(UTC) - timedelta(minutes=5),
        )
    )
    await db_session.commit()
    client.cookies.clear()
    client.cookies.set(settings.SESSION_COOKIE_NAME, raw_expired)
    assert (await client.get("/api/auth/me")).status_code == 401
    client.cookies.clear()

    # Delete account cascades cleanly
    r_login_del = await client.post(
        "/api/auth/login",
        json={"email": "aarav@example.com", "password": "BrandNewPassword2!"},
    )
    assert r_login_del.status_code == 200
    r_del_wrong = await client.request(
        "DELETE", "/api/auth/me", json={"password": "wrongpassword"}
    )
    assert r_del_wrong.status_code == 400
    r_del = await client.request(
        "DELETE", "/api/auth/me", json={"password": "BrandNewPassword2!"}
    )
    assert r_del.status_code == 200
    assert (await client.get("/api/auth/me")).status_code == 401


@pytest.mark.asyncio
async def test_workspace_crud_and_tenant_isolation(client, db_session):
    rec = (await db_session.execute(select(Record).limit(1))).scalar_one()
    ent = (await db_session.execute(select(Entity).limit(1))).scalar_one()

    # Register User A on client
    r_a = await client.post(
        "/api/auth/register",
        json={"email": "alice@example.com", "full_name": "Alice Analyst", "password": "Password123!"},
    )
    assert r_a.status_code == 201

    # 1. Saved Records + Matter Tag + Analyst Note
    r_save = await client.put(
        f"/api/workspace/saved-records/{rec.id}",
        json={"matter_tag": "Insider Trading DD", "note": "Check penalty ratio against 2025 precedent."},
    )
    assert r_save.status_code == 200
    assert r_save.json()["matter_tag"] == "Insider Trading DD"
    assert "penalty ratio" in r_save.json()["note"]

    r_list_saved = await client.get("/api/workspace/saved-records?matter_tag=Insider%20Trading%20DD")
    assert r_list_saved.status_code == 200
    assert len(r_list_saved.json()) == 1

    # 2. Watchlist + new_orders_count + mark-read
    r_watch = await client.put(f"/api/workspace/watchlist/{ent.id}")
    assert r_watch.status_code == 200
    assert r_watch.json()["new_orders_count"] == 0

    # Simulate an order ingested slightly after last_seen_at by backing up watched.last_seen_at
    watched_row = (
        await db_session.execute(
            select(RecordEntity).where(RecordEntity.entity_id == ent.id).limit(1)
        )
    ).scalar_one()
    existing_rec = (
        await db_session.execute(select(Record).where(Record.id == watched_row.record_id))
    ).scalar_one()
    existing_rec.ingested_at = datetime.now(UTC) + timedelta(minutes=5)
    await db_session.commit()

    r_summary = await client.get("/api/workspace/summary")
    assert r_summary.status_code == 200
    assert r_summary.json()["unread_watchlist_count"] >= 1
    assert r_summary.json()["saved_records_count"] == 1

    r_mark = await client.post(f"/api/workspace/watchlist/{ent.id}/mark-read")
    assert r_mark.status_code == 200
    # After bringing existing_rec timestamp before now, mark-read clears the unread badge
    existing_rec.ingested_at = datetime.now(UTC) - timedelta(seconds=5)
    await db_session.commit()
    r_wl = await client.get("/api/workspace/watchlist")
    assert r_wl.status_code == 200
    assert r_wl.json()[0]["new_orders_count"] == 0

    # 3. Saved Views
    r_empty_view = await client.post("/api/workspace/saved-views", json={"name": "Empty", "filters": {}})
    assert r_empty_view.status_code == 400

    r_view = await client.post(
        "/api/workspace/saved-views",
        json={
            "name": "MH High Penalty",
            "filters": {"state": "Maharashtra", "penalty_slab": "crores"},
        },
    )
    assert r_view.status_code == 201
    view_id = r_view.json()["id"]

    # 4. Saved AI Briefs
    r_brief = await client.post(
        "/api/workspace/saved-briefs",
        json={
            "title": "PFUTP Exposure Brief",
            "query": "PFUTP",
            "mode": "risk_brief",
            "snapshot": {
                "headline": "PFUTP Exposure Brief",
                "mode": "risk_brief",
                "executive_summary": "Summary text",
                "risk_level": "HIGH",
                "compliance_takeaways": ["Review surveillance rules"],
            },
        },
    )
    assert r_brief.status_code == 201
    brief_id = r_brief.json()["id"]

    # Strict Tenant Isolation: User B cannot view or delete User A's workspace data
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client_b:
        r_b = await client_b.post(
            "/api/auth/register",
            json={"email": "bob@example.com", "full_name": "Bob Analyst", "password": "Password123!"},
        )
        assert r_b.status_code == 201

        assert len((await client_b.get("/api/workspace/saved-records")).json()) == 0
        assert len((await client_b.get("/api/workspace/watchlist")).json()) == 0
        assert len((await client_b.get("/api/workspace/saved-views")).json()) == 0
        assert len((await client_b.get("/api/workspace/saved-briefs")).json()) == 0
        assert (await client_b.delete(f"/api/workspace/saved-views/{view_id}")).status_code == 404
        assert (await client_b.delete(f"/api/workspace/saved-briefs/{brief_id}")).status_code == 404

    # Clean up on User A
    assert (await client.delete(f"/api/workspace/saved-records/{rec.id}")).status_code == 200
    assert (await client.delete(f"/api/workspace/watchlist/{ent.id}")).status_code == 200
    assert (await client.delete(f"/api/workspace/saved-views/{view_id}")).status_code == 200
    assert (await client.delete(f"/api/workspace/saved-briefs/{brief_id}")).status_code == 200


@pytest.mark.asyncio
async def test_jobs_sync_authorizes_admin_session_and_denies_analyst(client, db_session, monkeypatch):
    from app.api.v1 import jobs as jobs_mod

    async def noop_sync(*args, **kwargs):
        return None

    monkeypatch.setattr(jobs_mod, "execute_background_sync", noop_sync)
    settings = get_settings()
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")

    # Unauthenticated -> 401
    r_unauth = await client.post("/api/jobs/sync", json={"limit": 1})
    assert r_unauth.status_code == 401

    # Analyst session -> 403
    analyst = User(
        id=uuid.uuid4(),
        email="analyst@krio.test",
        full_name="Analyst User",
        password_hash=hash_password("AnalystPass1!"),
        role="analyst",
        is_active=True,
    )
    admin = User(
        id=uuid.uuid4(),
        email="admin@krio.test",
        full_name="Admin User",
        password_hash=hash_password("AdminPass1!"),
        role="admin",
        is_active=True,
    )
    db_session.add_all([analyst, admin])
    await db_session.commit()

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="https://testserver") as https_client:
        await https_client.post(
            "/api/auth/login",
            json={"email": "analyst@krio.test", "password": "AnalystPass1!"},
        )
        r_analyst = await https_client.post("/api/jobs/sync", json={"limit": 1})
        assert r_analyst.status_code == 403

        # Admin session -> 200
        await https_client.post("/api/auth/logout")
        await https_client.post(
            "/api/auth/login",
            json={"email": "admin@krio.test", "password": "AdminPass1!"},
        )
        r_admin = await https_client.post("/api/jobs/sync", json={"limit": 1})
        assert r_admin.status_code == 200
        assert r_admin.json()["status"] == "queued"

        # Explicit invalid API key -> 401 even when signed in
        r_bad_key = await https_client.post(
            "/api/jobs/sync",
            json={"limit": 1},
            headers={"X-Admin-Key": "definitely-wrong-key"},
        )
        assert r_bad_key.status_code == 401

    monkeypatch.setattr(settings, "ENVIRONMENT", "test")
