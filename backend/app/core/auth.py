import hashlib
import hmac
import secrets
from datetime import UTC, datetime

from fastapi import Depends, HTTPException, Query, Request, Security, status
from fastapi.security import APIKeyHeader
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.db.models import User, UserSession

admin_key_header = APIKeyHeader(name="X-Admin-Key", auto_error=False)

_SCRYPT_N = 2**14
_SCRYPT_R = 8
_SCRYPT_P = 1
_SCRYPT_DKLEN = 32


def as_utc(dt: datetime) -> datetime:
    """Normalize naive datetimes (e.g. from SQLite) to UTC-aware datetimes."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def hash_password(password: str) -> str:
    """Hash a plaintext password using stdlib scrypt with a unique random salt."""
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        dklen=_SCRYPT_DKLEN,
    )
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored scrypt hash in constant time."""
    try:
        scheme, n_str, r_str, p_str, salt_hex, expected_hex = stored_hash.split("$", 5)
        if scheme != "scrypt":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(expected_hex)
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=int(n_str),
            r=int(r_str),
            p=int(p_str),
            dklen=len(expected),
        )
        return hmac.compare_digest(derived, expected)
    except Exception:
        return False


_DUMMY_PASSWORD_HASH = hash_password("krio_timing_guard_dummy_password")


def verify_dummy_password(password: str) -> None:
    """Run a scrypt verification when an email is absent to reduce timing side-channels."""
    verify_password(password, _DUMMY_PASSWORD_HASH)


def hash_session_token(raw_token: str) -> str:
    """Return SHA-256 hex digest of an opaque session token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_session_token() -> tuple[str, str]:
    """Generate a cryptographically random session token and its SHA-256 digest."""
    raw_token = secrets.token_urlsafe(32)
    return raw_token, hash_session_token(raw_token)


async def get_active_session_and_user(
    request: Request,
    db: AsyncSession,
) -> tuple[UserSession, User] | None:
    """Resolve the active non-expired session and user from the HttpOnly cookie."""
    settings = get_settings()
    raw_token = request.cookies.get(settings.SESSION_COOKIE_NAME)
    if not raw_token:
        return None

    token_hash = hash_session_token(raw_token)
    stmt = (
        select(UserSession, User)
        .join(User, UserSession.user_id == User.id)
        .where(UserSession.token_hash == token_hash)
    )
    res = await db.execute(stmt)
    row = res.first()
    if not row:
        return None

    session_obj: UserSession = row[0]
    user: User = row[1]

    if not user.is_active or as_utc(session_obj.expires_at) <= datetime.now(UTC):
        await db.delete(session_obj)
        await db.commit()
        return None

    return session_obj, user


async def get_current_user_optional(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> User | None:
    """Return the signed-in user if a valid session cookie is present, else None."""
    pair = await get_active_session_and_user(request, db)
    return pair[1] if pair else None


async def get_current_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> User:
    """Require an authenticated user via HttpOnly session cookie."""
    pair = await get_active_session_and_user(request, db)
    if not pair:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in to continue.",
        )
    return pair[1]


async def verify_admin_key(
    header_key: str | None = Security(admin_key_header),
    admin_key: str | None = Query(None, description="Admin secret key fallback"),
) -> bool:
    """
    Verify administrative access key for critical mutation / sync endpoints.
    Allows testing bypass when ENVIRONMENT == 'test' if no key is provided,
    but enforces 401 if an invalid key is explicitly supplied.
    """
    settings = get_settings()
    provided = header_key or admin_key

    if settings.ENVIRONMENT == "test":
        if provided is not None and not hmac.compare_digest(provided, settings.ADMIN_API_KEY):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid administrative API key",
            )
        return True

    if not provided or not hmac.compare_digest(provided, settings.ADMIN_API_KEY):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing administrative API key",
        )
    return True


async def verify_admin_or_session(
    request: Request,
    header_key: str | None = Security(admin_key_header),
    admin_key: str | None = Query(None, description="Admin secret key fallback"),
    db: AsyncSession = Depends(get_db),
) -> bool:
    """
    Authorize admin mutation endpoints via either:
    - a valid X-Admin-Key header / query parameter, OR
    - an authenticated HttpOnly session belonging to a user with role == 'admin'.
    """
    settings = get_settings()
    provided = header_key or admin_key

    if provided is not None:
        if hmac.compare_digest(provided, settings.ADMIN_API_KEY):
            return True
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid administrative API key",
        )

    pair = await get_active_session_and_user(request, db)
    if pair is not None:
        user = pair[1]
        if user.role == "admin":
            return True
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator role required for this action.",
        )

    if settings.ENVIRONMENT == "test":
        return True

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Administrator sign-in or valid X-Admin-Key required.",
    )
