from unittest.mock import MagicMock, patch

import jwt
import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import Settings, get_settings
from app.main import create_app

TEST_JWT_SECRET = "test-supabase-jwt-secret-must-be-at-least-32-bytes"


def _make_token(user_id: str = "11111111-2222-3333-4444-555555555555") -> str:
    return jwt.encode(
        {"sub": user_id, "email": "student@university.edu", "role": "authenticated"},
        TEST_JWT_SECRET,
        algorithm="HS256",
    )


@pytest.fixture
def app_without_r2():
    application = create_app()
    application.dependency_overrides[get_settings] = lambda: Settings(
        APP_ENV="test",
        SUPABASE_JWT_SECRET=TEST_JWT_SECRET,
    )
    return application


@pytest.fixture
def app_with_r2():
    application = create_app()
    application.dependency_overrides[get_settings] = lambda: Settings(
        APP_ENV="test",
        SUPABASE_JWT_SECRET=TEST_JWT_SECRET,
        R2_ACCOUNT_ID="acct123",
        R2_ACCESS_KEY_ID="access123",
        R2_SECRET_ACCESS_KEY="secret123",
        R2_BUCKET_NAME="lecturesync-private",
        R2_PRESIGN_EXPIRES_SECONDS=600,
    )
    return application


async def test_presign_rejects_unauthenticated_request(app_with_r2):
    async with AsyncClient(
        transport=ASGITransport(app=app_with_r2), base_url="http://test"
    ) as client:
        response = await client.post(
            "/api/v1/uploads/presign",
            json={
                "courseId": "course-1",
                "sessionId": "session-1",
                "fileType": "audio",
                "filename": "lecture.m4a",
                "contentType": "audio/mp4",
                "sizeBytes": 2048,
            },
        )
    assert response.status_code == 401


async def test_presign_returns_503_when_r2_not_configured(app_without_r2):
    async with AsyncClient(
        transport=ASGITransport(app=app_without_r2), base_url="http://test"
    ) as client:
        response = await client.post(
            "/api/v1/uploads/presign",
            headers={"Authorization": f"Bearer {_make_token()}"},
            json={
                "courseId": "course-1",
                "sessionId": "session-1",
                "fileType": "slide",
                "filename": "week01.pdf",
                "contentType": "application/pdf",
                "sizeBytes": 4096,
            },
        )
    assert response.status_code == 503


async def test_presign_issues_tenant_scoped_put_url(app_with_r2):
    fake_s3 = MagicMock()
    fake_s3.generate_presigned_url.return_value = "https://r2.example/signed-put"

    with patch("app.services.storage_r2.boto3.client", return_value=fake_s3):
        async with AsyncClient(
            transport=ASGITransport(app=app_with_r2), base_url="http://test"
        ) as client:
            response = await client.post(
                "/api/v1/uploads/presign",
                headers={"Authorization": f"Bearer {_make_token('user-tenant-99')}"},
                json={
                    "courseId": "course-42",
                    "sessionId": "session-7",
                    "fileType": "slide",
                    "filename": "PCA Lecture.pdf",
                    "contentType": "application/pdf",
                    "sizeBytes": 12000,
                },
            )

    assert response.status_code == 200
    body = response.json()
    assert body["presignedPutUrl"] == "https://r2.example/signed-put"
    assert body["r2Key"].startswith("user-tenant-99/course-42/session-7/slide/")
    assert body["expiresInSeconds"] == 600
