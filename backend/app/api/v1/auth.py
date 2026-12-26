import asyncio
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import delete, desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.schemas import (
    ChangePasswordRequest,
    DeleteAccountRequest,
    LoginRequest,
    RegisterRequest,
    SessionItem,
    StatusMessageResponse,
    UpdateProfileRequest,
    UserResponse,
)
from app.core.auth import (
    as_utc,
    generate_session_token,
    get_active_session_and_user,
    get_current_user,
    hash_password,
    verify_dummy_password,
    verify_password,
)
from app.core.config import get_settings
from app.core.database import get_db
from app.core.rate_limiter import check_rate_limit
from app.db.models import User, UserSession

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _set_no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store, private"


def _set_session_cookie(response: Response, raw_token: str, max_age: int) -> None:
    settings = get_settings()
    response.set_cookie(
        key=settings.SESSION_COOKIE_NAME,
        value=raw_token,
        max_age=max_age,
        httponly=True,
        samesite="lax",
        secure=settings.ENVIRONMENT.lower() == "production",
        path="/",
    )


def _clear_session_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        key=settings.SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        samesite="lax",
        secure=settings.ENVIRONMENT.lower() == "production",
    )


async def _create_session(
    db: AsyncSession,
    user: User,
    request: Request,
    remember_me: bool,
) -> tuple[str, int]:
    settings = get_settings()
    ttl_seconds = (
        settings.SESSION_REMEMBER_DAYS * 86400
        if remember_me
        else settings.SESSION_TTL_HOURS * 3600
    )
    raw_token, token_hash = generate_session_token()
    ua = (request.headers.get("user-agent") or "")[:512] or None

    session_obj = UserSession(
        id=uuid.uuid4(),
        user_id=user.id,
        token_hash=token_hash,
        user_agent=ua,
        expires_at=datetime.now(UTC) + timedelta(seconds=ttl_seconds),
    )
    db.add(session_obj)
    await db.commit()
    return raw_token, ttl_seconds


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(check_rate_limit(max_per_minute=10))],
)
async def register_user(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Create a new analyst account and establish an HttpOnly session cookie."""
    _set_no_store(response)
    settings = get_settings()
    if not settings.ALLOW_PUBLIC_REGISTRATION:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Public registration is currently disabled.",
        )

    existing = await db.execute(select(User).where(User.email == payload.email))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    pw_hash = await asyncio.to_thread(hash_password, payload.password)
    now = datetime.now(UTC)
    user = User(
        id=uuid.uuid4(),
        email=payload.email,
        full_name=payload.full_name,
        password_hash=pw_hash,
        role="analyst",
        is_active=True,
        created_at=now,
        last_login_at=now,
    )
    db.add(user)
    await db.flush()

    raw_token, ttl_seconds = await _create_session(db, user, request, payload.remember_me)
    _set_session_cookie(response, raw_token, ttl_seconds)
    return UserResponse.model_validate(user)


@router.post(
    "/login",
    response_model=UserResponse,
    dependencies=[Depends(check_rate_limit(max_per_minute=15))],
)
async def login_user(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Authenticate with email and password and issue a revocable HttpOnly session."""
    _set_no_store(response)
    res = await db.execute(select(User).where(User.email == payload.email))
    user = res.scalar_one_or_none()

    if user is None:
        await asyncio.to_thread(verify_dummy_password, payload.password)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    valid = await asyncio.to_thread(verify_password, payload.password, user.password_hash)
    if not valid or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    user.last_login_at = datetime.now(UTC)
    raw_token, ttl_seconds = await _create_session(db, user, request, payload.remember_me)
    _set_session_cookie(response, raw_token, ttl_seconds)
    return UserResponse.model_validate(user)


@router.post("/logout", response_model=StatusMessageResponse)
async def logout_user(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Revoke the current session on the server and clear the session cookie."""
    _set_no_store(response)
    pair = await get_active_session_and_user(request, db)
    if pair is not None:
        await db.delete(pair[0])
        await db.commit()
    _clear_session_cookie(response)
    return StatusMessageResponse(message="Signed out successfully.")


@router.get("/me", response_model=UserResponse)
async def get_me(
    response: Response,
    current_user: User = Depends(get_current_user),
):
    """Return the currently authenticated user's profile."""
    _set_no_store(response)
    return UserResponse.model_validate(current_user)


@router.patch("/me", response_model=UserResponse)
async def update_me(
    payload: UpdateProfileRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update the authenticated user's display name."""
    _set_no_store(response)
    current_user.full_name = payload.full_name
    await db.commit()
    await db.refresh(current_user)
    return UserResponse.model_validate(current_user)


@router.post("/change-password", response_model=StatusMessageResponse)
async def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Change the user's password and revoke all other active device sessions."""
    _set_no_store(response)
    pair = await get_active_session_and_user(request, db)
    if pair is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    current_session, current_user = pair
    valid = await asyncio.to_thread(
        verify_password, payload.current_password, current_user.password_hash
    )
    if not valid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from your current password.",
        )

    current_user.password_hash = await asyncio.to_thread(hash_password, payload.new_password)
    await db.execute(
        delete(UserSession).where(
            UserSession.user_id == current_user.id,
            UserSession.id != current_session.id,
        )
    )
    await db.commit()
    return StatusMessageResponse(
        message="Password updated and all other active sessions were signed out."
    )


@router.get("/sessions", response_model=list[SessionItem])
async def list_sessions(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """List active non-expired sessions for the signed-in user."""
    _set_no_store(response)
    pair = await get_active_session_and_user(request, db)
    if pair is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    current_session, current_user = pair
    now = datetime.now(UTC)
    res = await db.execute(
        select(UserSession)
        .where(UserSession.user_id == current_user.id)
        .order_by(desc(UserSession.created_at))
    )
    sessions = res.scalars().all()
    items: list[SessionItem] = []
    for s in sessions:
        if as_utc(s.expires_at) <= now:
            continue
        items.append(
            SessionItem(
                id=s.id,
                user_agent=s.user_agent,
                created_at=s.created_at,
                expires_at=s.expires_at,
                is_current=(s.id == current_session.id),
            )
        )
    return items


@router.delete("/sessions/{session_id}", response_model=StatusMessageResponse)
async def revoke_session(
    session_id: uuid.UUID,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Revoke a specific session owned by the signed-in user."""
    _set_no_store(response)
    pair = await get_active_session_and_user(request, db)
    if pair is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    current_session, current_user = pair
    res = await db.execute(
        select(UserSession).where(
            UserSession.id == session_id,
            UserSession.user_id == current_user.id,
        )
    )
    target = res.scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found.")

    await db.delete(target)
    await db.commit()

    if target.id == current_session.id:
        _clear_session_cookie(response)
    return StatusMessageResponse(message="Session revoked.")


@router.delete("/me", response_model=StatusMessageResponse)
async def delete_account(
    payload: DeleteAccountRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Permanently delete the signed-in account and cascade-remove all workspace data."""
    _set_no_store(response)
    valid = await asyncio.to_thread(verify_password, payload.password, current_user.password_hash)
    if not valid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Incorrect password. Account deletion cancelled.",
        )

    await db.delete(current_user)
    await db.commit()
    _clear_session_cookie(response)
    return StatusMessageResponse(message="Account deleted permanently.")
