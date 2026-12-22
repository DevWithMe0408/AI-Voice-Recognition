from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.security import AuthenticatedUser, get_current_user
from app.schemas.domain import ChatRequest, SynthesizeRequest

router = APIRouter(tags=["documents-and-synthesis"])


@router.post("/documents/{document_id}/process", status_code=status.HTTP_501_NOT_IMPLEMENTED)
async def process_document(
    document_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict[str, str]:
    """Slide Vocabulary Priming (Phase 3) & Textbook Hybrid RAG Indexing (Phase 4)."""
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail=f"Document processing pipeline for '{document_id}' is scheduled for Phase 3/4.",
    )


@router.post("/sessions/{session_id}/synthesize", status_code=status.HTTP_501_NOT_IMPLEMENTED)
async def synthesize_session(
    session_id: str,
    payload: SynthesizeRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict[str, str]:
    """Two-Tier Multimodal Study Guide Synthesis with Gemini (scheduled for Phase 4)."""
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail=(
            f"Study Guide synthesis ({payload.mode}) for '{session_id}' "
            "is scheduled for Phase 4."
        ),
    )


@router.post("/sessions/{session_id}/chat", status_code=status.HTTP_501_NOT_IMPLEMENTED)
async def chat_session(
    session_id: str,
    payload: ChatRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict[str, str]:
    """Context-cached Lecture Q&A Chat (scheduled for Phase 4)."""
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail=f"Lecture Q&A chat for '{session_id}' is scheduled for Phase 4.",
    )
