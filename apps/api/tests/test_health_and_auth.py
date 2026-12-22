import jwt
import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import Settings, get_settings
from app.main import create_app

TEST_JWT_SECRET = "test-supabase-jwt-secret-must-be-at-least-32-bytes"


def _make_test_settings() -> Settings:
    return Settings(
        APP_ENV="test",
        SUPABASE_JWT_SECRET=TEST_JWT_SECRET,
    )


@pytest.fixture
def app():
    application = create_app()
    application.dependency_overrides[get_settings] = _make_test_settings
    return application


async def test_health_endpoint_is_public(app):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/api/v1/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["environment"] == "test"


async def test_auth_me_rejects_missing_token(app):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/api/v1/auth/me")

    assert response.status_code == 401


async def test_auth_me_accepts_valid_supabase_hs256_jwt(app):
    token = jwt.encode(
        {
            "sub": "11111111-2222-3333-4444-555555555555",
            "email": "student@university.edu",
            "role": "authenticated",
        },
        TEST_JWT_SECRET,
        algorithm="HS256",
    )

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {token}"},
        )

    assert response.status_code == 200
    assert response.json() == {
        "userId": "11111111-2222-3333-4444-555555555555",
        "email": "student@university.edu",
        "role": "authenticated",
    }
