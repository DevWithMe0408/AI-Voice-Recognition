from abc import ABC, abstractmethod
from typing import Literal

from app.schemas.domain import LanguageMode, TimedToken

ProviderKey = Literal["groq", "soniox"]

CODE_SWITCHING_MODES: frozenset[str] = frozenset({"vi_en", "vi_fr", "auto"})


def select_asr_provider_key(language_mode: LanguageMode) -> ProviderKey:
    """Route Pass 2 ASR requests per ADR-02.

    - Code-switching / mixed lectures (`vi_en`, `vi_fr`, `auto`) -> Soniox Async API
    - Monolingual lectures (`en`, `fr`, `vi`, `zh`, `ja`, `ko`) -> Groq Whisper Large v3 Turbo
    """
    if language_mode in CODE_SWITCHING_MODES:
        return "soniox"
    return "groq"


class ASRProvider(ABC):
    """Strategy interface for Pass 2 batch ASR adapters."""

    @property
    @abstractmethod
    def provider_name(self) -> ProviderKey:
        """Identifier of the concrete ASR provider."""

    @abstractmethod
    async def transcribe(
        self,
        audio_url: str,
        language_mode: LanguageMode,
        keyterms: list[str] | None = None,
    ) -> list[TimedToken]:
        """Transcribe audio and return NFC-normalized word/token-level TimedTokens."""
