from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.core.security import AuthenticatedUser, get_current_user
from app.schemas.domain import PresignUploadRequest, PresignUploadResponse
from app.services.storage_r2 import R2StorageService

router = APIRouter(prefix="/uploads", tags=["uploads"])


@router.post("/presign", response_model=PresignUploadResponse)
async def presign_upload(
    payload: PresignUploadRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> PresignUploadResponse:
    """Issue a short-lived direct-to-R2 Presigned PUT URL (Zero Backend RAM buffering)."""
    service = R2StorageService(settings)
    return service.create_presigned_put(user_id=current_user.user_id, request=payload)
