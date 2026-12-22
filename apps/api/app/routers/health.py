from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.core.security import AuthenticatedUser, get_current_user
from app.schemas.domain import AuthMeResponse, HealthResponse

router = APIRouter(tags=["health-and-auth"])


@router.get("/health", response_model=HealthResponse)
async def health_check(settings: Annotated[Settings, Depends(get_settings)]) -> HealthResponse:
    """Public health check endpoint (Phase 0 DoD)."""
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
    )


@router.get("/auth/me", response_model=AuthMeResponse)
async def auth_me(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AuthMeResponse:
    """Verify Supabase JWT authentication from the iPad client."""
    return AuthMeResponse(
        userId=current_user.user_id,
        email=current_user.email,
        role=current_user.role,
    )
