import re
import uuid
from pathlib import PurePosixPath

import boto3
from botocore.config import Config
from fastapi import HTTPException, status

from app.core.config import Settings
from app.schemas.domain import PresignUploadRequest, PresignUploadResponse

_SAFE_NAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def sanitize_filename(filename: str) -> str:
    base = PurePosixPath(filename.replace("\\", "/")).name
    cleaned = _SAFE_NAME_RE.sub("_", base).strip("._")
    return cleaned[:120] or "upload.bin"


def build_tenant_r2_key(user_id: str, request: PresignUploadRequest) -> str:
    safe_name = sanitize_filename(request.filename)
    unique_prefix = uuid.uuid4().hex[:12]
    scope = request.session_id or "course-level"
    return f"{user_id}/{request.course_id}/{scope}/{request.file_type}/{unique_prefix}_{safe_name}"


class R2StorageService:
    """Generates short-lived S3-compatible Presigned PUT/GET URLs for Cloudflare R2."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def _build_client(self):
        endpoint = self._settings.effective_r2_endpoint
        if not (
            endpoint
            and self._settings.r2_access_key_id
            and self._settings.r2_secret_access_key
            and self._settings.r2_bucket_name
        ):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Cloudflare R2 credentials are not configured on the server.",
            )
        return boto3.client(
            "s3",
            endpoint_url=endpoint,
            aws_access_key_id=self._settings.r2_access_key_id,
            aws_secret_access_key=self._settings.r2_secret_access_key,
            region_name="auto",
            config=Config(signature_version="s3v4"),
        )

    def create_presigned_put(
        self,
        user_id: str,
        request: PresignUploadRequest,
    ) -> PresignUploadResponse:
        r2_key = build_tenant_r2_key(user_id, request)
        client = self._build_client()
        expires = self._settings.r2_presign_expires_seconds
        url = client.generate_presigned_url(
            ClientMethod="put_object",
            Params={
                "Bucket": self._settings.r2_bucket_name,
                "Key": r2_key,
                "ContentType": request.content_type,
            },
            ExpiresIn=expires,
        )
        return PresignUploadResponse(
            presignedPutUrl=url,
            r2Key=r2_key,
            expiresInSeconds=expires,
        )
