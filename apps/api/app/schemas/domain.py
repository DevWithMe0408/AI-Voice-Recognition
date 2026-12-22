import unicodedata
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

LanguageMode = Literal["vi", "en", "fr", "zh", "ja", "ko", "vi_en", "vi_fr", "auto"]
TokenLockState = Literal["AUTO", "USER_LOCKED"]
SegmentSource = Literal["pass1", "pass2", "merged"]
UploadFileType = Literal["audio", "slide", "textbook"]
SynthesisMode = Literal["default", "deep_study"]
JobState = Literal["queued", "transcribing", "merging", "synthesizing", "completed", "failed"]


def normalize_nfc(text: str) -> str:
    """Normalize text to Unicode NFC per NFR-I18N (Vietnamese/French accent safety)."""
    return unicodedata.normalize("NFC", text)


class TimedToken(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str = Field(..., min_length=1)
    text: str
    start_ms: int = Field(..., alias="startMs", ge=0)
    end_ms: int = Field(..., alias="endMs", ge=0)
    lock_state: TokenLockState = Field(default="AUTO", alias="lockState")
    pass2_alternative: str | None = Field(default=None, alias="pass2Alternative")
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)

    @field_validator("text")
    @classmethod
    def _normalize_text(cls, value: str) -> str:
        return normalize_nfc(value)

    @field_validator("pass2_alternative")
    @classmethod
    def _normalize_alt(cls, value: str | None) -> str | None:
        return normalize_nfc(value) if value is not None else None

    @model_validator(mode="after")
    def _validate_interval(self) -> "TimedToken":
        if self.end_ms < self.start_ms:
            raise ValueError("endMs must be greater than or equal to startMs")
        return self


class TranscriptSegment(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str = Field(..., min_length=1)
    session_id: str = Field(..., alias="sessionId", min_length=1)
    seq_index: int = Field(..., alias="seqIndex", ge=0)
    start_ms: int = Field(..., alias="startMs", ge=0)
    end_ms: int = Field(..., alias="endMs", ge=0)
    source: SegmentSource = "pass1"
    is_volatile: bool = Field(default=False, alias="isVolatile")
    tokens: list[TimedToken] = Field(default_factory=list)


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service: str
    version: str
    environment: str


class AuthMeResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    user_id: str = Field(..., alias="userId")
    email: str | None = None
    role: str | None = None


class PresignUploadRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    course_id: str = Field(..., alias="courseId", min_length=1)
    session_id: str | None = Field(default=None, alias="sessionId")
    file_type: UploadFileType = Field(..., alias="fileType")
    filename: str = Field(..., min_length=1, max_length=255)
    content_type: str = Field(..., alias="contentType", min_length=1, max_length=128)
    size_bytes: int = Field(..., alias="sizeBytes", gt=0, le=500 * 1024 * 1024)


class PresignUploadResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    presigned_put_url: str = Field(..., alias="presignedPutUrl")
    r2_key: str = Field(..., alias="r2Key")
    expires_in_seconds: int = Field(..., alias="expiresInSeconds")


class Pass2Request(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    audio_r2_key: str = Field(..., alias="audioR2Key", min_length=1)
    language_mode: LanguageMode = Field(..., alias="languageMode")
    pass1_segments: list[TranscriptSegment] = Field(default_factory=list, alias="pass1Segments")
    custom_glossary: list[str] = Field(default_factory=list, alias="customGlossary")


class SynthesizeRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    mode: SynthesisMode = "default"
    target_language: Literal["vi", "en", "fr"] = Field(default="vi", alias="targetLanguage")
    include_textbook_rag: bool = Field(default=True, alias="includeTextbookRag")


class ChatRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=4000)


class JobStatusResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    job_id: str = Field(..., alias="jobId")
    status: JobState
    progress: int = Field(default=0, ge=0, le=100)
    error: str | None = None
    result: dict[str, object] | None = None
