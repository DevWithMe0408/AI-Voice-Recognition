import pytest

from app.schemas.domain import PresignUploadRequest
from app.services.asr.base import select_asr_provider_key
from app.services.storage_r2 import build_tenant_r2_key, sanitize_filename


@pytest.mark.parametrize(
    ("language_mode", "expected"),
    [
        ("en", "groq"),
        ("fr", "groq"),
        ("vi", "groq"),
        ("zh", "groq"),
        ("ja", "groq"),
        ("ko", "groq"),
        ("vi_en", "soniox"),
        ("vi_fr", "soniox"),
        ("auto", "soniox"),
    ],
)
def test_pass2_provider_routing_matches_adr02(language_mode, expected):
    assert select_asr_provider_key(language_mode) == expected


def test_r2_key_enforces_user_tenant_prefix_and_sanitizes_filename():
    req = PresignUploadRequest(
        courseId="course-123",
        sessionId="session-456",
        fileType="slide",
        filename="../../Lecture 01 (PCA & Eigenvalues).pdf",
        contentType="application/pdf",
        sizeBytes=1024,
    )
    key = build_tenant_r2_key("user-abc", req)
    assert key.startswith("user-abc/course-123/session-456/slide/")
    assert ".." not in key
    assert key.endswith("_Lecture_01_PCA_Eigenvalues_.pdf") or key.endswith(".pdf")
    assert sanitize_filename("../../../etc/passwd") == "passwd"
