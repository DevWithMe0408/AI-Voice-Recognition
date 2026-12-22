from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables (.env).

    AI model identifiers are strictly configurable via environment variables
    per ADR-04 (never hardcoded inside service logic).
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "LectureSync AI API"
    app_version: str = "0.1.0"
    app_env: str = Field(default="development", alias="APP_ENV")
    api_host: str = Field(default="0.0.0.0", alias="API_HOST")
    api_port: int = Field(default=8000, alias="API_PORT")
    cors_origins: str = Field(
        default="http://localhost:8081,http://localhost:19006",
        alias="CORS_ORIGINS",
    )

    # Supabase
    supabase_url: str = Field(default="", alias="SUPABASE_URL")
    supabase_anon_key: str = Field(default="", alias="SUPABASE_ANON_KEY")
    supabase_service_role_key: str = Field(default="", alias="SUPABASE_SERVICE_ROLE_KEY")
    supabase_jwt_secret: str = Field(default="", alias="SUPABASE_JWT_SECRET")
    database_url: str = Field(default="", alias="DATABASE_URL")

    # Cloudflare R2
    r2_account_id: str = Field(default="", alias="R2_ACCOUNT_ID")
    r2_access_key_id: str = Field(default="", alias="R2_ACCESS_KEY_ID")
    r2_secret_access_key: str = Field(default="", alias="R2_SECRET_ACCESS_KEY")
    r2_bucket_name: str = Field(default="lecturesync-private", alias="R2_BUCKET_NAME")
    r2_endpoint_url: str = Field(default="", alias="R2_ENDPOINT_URL")
    r2_presign_expires_seconds: int = Field(default=600, alias="R2_PRESIGN_EXPIRES_SECONDS")

    # Pass 2 Cloud ASR Providers
    groq_api_key: str = Field(default="", alias="GROQ_API_KEY")
    groq_asr_model: str = Field(default="whisper-large-v3-turbo", alias="GROQ_ASR_MODEL")
    soniox_api_key: str = Field(default="", alias="SONIOX_API_KEY")
    soniox_asr_model: str = Field(default="stt-async-preview", alias="SONIOX_ASR_MODEL")

    # Academic Synthesis LLM (ADR-04)
    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    llm_model_default: str = Field(default="gemini-3.8-flash", alias="LLM_MODEL_DEFAULT")
    llm_model_deep_study: str = Field(default="gemini-4-neon", alias="LLM_MODEL_DEEP_STUDY")
    llm_model_lite: str = Field(default="gemini-3.5-flash-lite", alias="LLM_MODEL_LITE")
    embedding_model: str = Field(default="text-embedding-004", alias="EMBEDDING_MODEL")
    embedding_dimensions: int = Field(default=768, alias="EMBEDDING_DIMENSIONS")

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def effective_r2_endpoint(self) -> str:
        if self.r2_endpoint_url:
            return self.r2_endpoint_url
        if self.r2_account_id:
            return f"https://{self.r2_account_id}.r2.cloudflarestorage.com"
        return ""


@lru_cache
def get_settings() -> Settings:
    return Settings()
