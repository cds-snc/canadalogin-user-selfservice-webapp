import asyncio
import logging
import time
from fastapi import HTTPException, Request, status
from typing import Optional
from urllib.parse import urlencode
from httpx import HTTPStatusError, RequestError, TimeoutException
from authlib.jose import jwt
from authlib.jose.errors import JoseError
from authlib.jose.rfc7519.jwt import create_load_key
from app.auth.services.oidc_config import oauth
from app.auth.services.auth_user_session import get_user_info
from app.auth.services.auth import get_base_profile_management_url
from app.auth.services.auth import is_safe_return_to_page
from app.utils.schemas import ResponseModel
from app.auth.schemas import LogoutResponseModel
from app.utils.redis import get_redis_client
from app.constants.redis_keys import RedisKeys
from app.constants.session_keys import SessionKeys
from app.auth.services.auth_session_index import (
    get_associated_session_ids,
    get_logout_marker_key,
    remove_oidc_session_association,
)

logger = logging.getLogger(__name__)

JWK_SET_REFRESH_INTERVAL_SECONDS = 300
JWK_FETCH_FAILURE_COOLDOWN_SECONDS = 2
JWK_FETCH_UNAVAILABLE_DETAIL = "Unable to validate logout token at this time"

_jwk_fetch_lock = asyncio.Lock()
_jwk_set_last_refreshed_at: Optional[float] = None
_jwk_fetch_failure_until = 0.0
_jwk_fetch_failure_status_code: Optional[int] = None


async def _fetch_logout_jwk_set(client):
    # This cache and failure throttle are process-local by design; each container
    # refreshes independently, and correctness does not depend on shared state.
    global _jwk_set_last_refreshed_at  # nosemgrep: no-mutable-module-global
    global _jwk_fetch_failure_until  # nosemgrep: no-mutable-module-global
    global _jwk_fetch_failure_status_code  # nosemgrep: no-mutable-module-global

    async with _jwk_fetch_lock:
        now = time.monotonic()
        if now < _jwk_fetch_failure_until:
            raise HTTPException(
                status_code=_jwk_fetch_failure_status_code
                or status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=JWK_FETCH_UNAVAILABLE_DETAIL,
            )

        force_refresh = (
            _jwk_set_last_refreshed_at is not None
            and now - _jwk_set_last_refreshed_at >= JWK_SET_REFRESH_INTERVAL_SECONDS
        )
        try:
            jwk_set_data = await client.fetch_jwk_set(force=force_refresh)
        except TimeoutException as exc:
            _jwk_fetch_failure_until = (
                time.monotonic() + JWK_FETCH_FAILURE_COOLDOWN_SECONDS
            )
            _jwk_fetch_failure_status_code = status.HTTP_504_GATEWAY_TIMEOUT
            logger.warning("Timed out fetching logout-token signing keys")
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail=JWK_FETCH_UNAVAILABLE_DETAIL,
            ) from exc
        except (HTTPStatusError, RequestError) as exc:
            _jwk_fetch_failure_until = (
                time.monotonic() + JWK_FETCH_FAILURE_COOLDOWN_SECONDS
            )
            _jwk_fetch_failure_status_code = status.HTTP_503_SERVICE_UNAVAILABLE
            logger.warning(
                "Failed to fetch logout-token signing keys (%s)", type(exc).__name__
            )
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=JWK_FETCH_UNAVAILABLE_DETAIL,
            ) from exc

        _jwk_set_last_refreshed_at = time.monotonic()
        _jwk_fetch_failure_until = 0.0
        _jwk_fetch_failure_status_code = None
        return jwk_set_data


async def validate_logout_token(request: Request):
    """Validate logout token using your registered OAuth client"""
    form_data = await request.form()
    if form_data is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing logout_token parameter",
        )
    form_dict = dict(form_data)

    logout_token = form_dict.get("logout_token")
    if (
        logout_token is None
        or not isinstance(logout_token, str)
        or not logout_token.strip()
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid logout_token parameter",
        )

    # Get your registered client
    client = oauth.verify
    if client is None:
        raise RuntimeError("OAuth client 'verify' is not registered")

    jwk_set_data = await _fetch_logout_jwk_set(client)
    load_key = create_load_key(jwk_set_data)

    # Configure logout token specific claims
    claims_options = {
        "aud": {"essential": True, "value": client.client_id},
        "iat": {"essential": True},
        "jti": {"essential": True},
        "events": {"essential": True, "validate": _validate_logout_events},
        "sid": {"essential": False},  # Session ID (optional)
        "sub": {"essential": False},  # Subject (optional)
        "nonce": {"essential": False, "validate": _reject_nonce},  # Must be None
    }

    try:
        claims = jwt.decode(logout_token, key=load_key, claims_options=claims_options)
        claims.validate(leeway=120)
        return claims
    except JoseError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid logout token",
        ) from e


def _validate_logout_events(claims, events):
    """Validate the events claim contains logout event"""
    logout_event_uri = "http://schemas.openid.net/event/backchannel-logout"
    return isinstance(events, dict) and logout_event_uri in events


def _reject_nonce(claims, nonce):
    """Logout tokens MUST NOT contain nonce"""
    return nonce is None


async def is_logout_processed(request: Request, sid: str) -> bool:
    """
    Check if a logout token (identified by sid) has already been processed.

    Args:
        request: FastAPI request object
        sid: Session ID from the logout token

    Returns:
        bool: True if the token has already been processed, False otherwise
    """
    if not sid:
        return False

    # Try to get Redis client from the application state
    redis_client = get_redis_client(request)
    # Use Redis to check if token was processed
    result = await redis_client.get(get_logout_marker_key(sid))
    if result is not None:
        if isinstance(result, bytes):
            result = result.decode("utf-8")
        return result is not None

    legacy_cache_key = f"{RedisKeys.REDIS_LOGOUT_SESSION_KEY.value}{sid}"
    result = await redis_client.get(legacy_cache_key)
    if isinstance(result, bytes):
        result = result.decode("utf-8")
    return result is not None


async def mark_session_logout(
    request: Request, sid: str, source: str, expiration_seconds: int = 1800
):
    """
    Mark a logout token (identified by sid) as processed to prevent duplicate processing.

    Args:
        request: FastAPI request object
        sid: Session ID from the logout token
        expiration_seconds: How long to remember this token (default: 30 minutes)
    """
    if not sid:
        return

    # Try to get Redis client from the application state
    redis_client = get_redis_client(request)
    # Use Redis to store the processed token with expiration
    cache_key = get_logout_marker_key(sid)
    await redis_client.setex(cache_key, expiration_seconds, source)
    logger.debug("Marked logout session as processed in Redis")


async def logout_user(
    request: Request, id_token: str, returnToPage: Optional[str] = None
):
    """
    Logs out the user by clearing the session and redirecting to the logout endpoint.
    """
    config = request.app.state.config
    user_info = await get_user_info(request)

    end_session_endpoint = config.end_session_endpoint
    post_logout_redirect_uri = get_base_profile_management_url()
    locale = user_info.get("locale", "en")
    # Build the logout URL with query parameters
    params = {
        "id_token_hint": id_token,
        "post_logout_redirect_uri": post_logout_redirect_uri,
        "ui_locales": locale,
    }
    redirect_url = f"{end_session_endpoint}?{urlencode(params)}"

    # Create response with the redirect URL
    response_data = LogoutResponseModel(
        redirect_url=redirect_url, source="logout_button"
    )
    # Clear the session
    request.session.clear()

    # Preserve one-time post-login redirect target when intentionally provided.
    if is_safe_return_to_page(returnToPage):
        request.session[SessionKeys.RETURN_TO_PAGE.value] = returnToPage

    await mark_session_logout(request, sid=user_info.get("sid"), source="logout_button")

    return ResponseModel(
        success=True,
        data=response_data,
        message="Redirect url to logout",
    )


async def backchannel_logout(request: Request):
    claims = await validate_logout_token(request)
    sid = claims.get("sid")
    jti = claims.get("jti")  # JWT ID - unique identifier for the logout token

    # Ensure sid is present (it should be based on validation)
    if not sid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing sid claim in logout token",
        )
    # Ensure jti is present (it should be based on validation)
    if not jti:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing jti claim in logout token",
        )

    # Check if this logout token has already been processed
    if await is_logout_processed(request, sid):
        logger.info("Backchannel logout already processed; ignoring duplicate request")
        return ResponseModel(
            success=True, data=None, message="Backchannel logout already processed"
        )

    # Try to get Redis client from the application state
    redis_client = get_redis_client(request)
    app_session_ids = await get_associated_session_ids(request, sid)
    session_keys = {
        f"{RedisKeys.REDIS_SESSION_KEY.value}{session_id}"
        for session_id in app_session_ids
    }
    session_keys.add(f"{RedisKeys.REDIS_SESSION_KEY.value}{sid}")
    await redis_client.delete(*sorted(session_keys))
    await remove_oidc_session_association(request, sid)
    logger.info("Processing backchannel logout")

    # Mark this logout token as processed to prevent duplicate processing
    await mark_session_logout(request, sid, source="backchannel_logout")

    return ResponseModel(
        success=True, data=None, message="Backchannel logout successful"
    )
