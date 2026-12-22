from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status

from app.core.security import AuthenticatedUser, get_current_user
from app.schemas.domain import JobStatusResponse, Pass2Request
from app.services.asr.base import select_asr_provider_key
from app.workers.job_runner import job_runner

router = APIRouter(tags=["sessions-and-jobs"])


@router.post(
    "/sessions/{session_id}/pass2",
    response_model=JobStatusResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def start_pass2_asr(
    session_id: str,
    payload: Pass2Request,
    background_tasks: BackgroundTasks,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> JobStatusResponse:
    """Queue Pass 2 Cloud ASR + Time-Anchored Reconciliation (implemented fully in Phase 3)."""
    provider_key = select_asr_provider_key(payload.language_mode)

    async def _phase3_placeholder_task(job_id: str) -> None:
        job_runner.update(
            job_id,
            status="failed",
            progress=0,
            error=(
                f"Pass 2 provider '{provider_key}' execution will be activated in Phase 3 "
                f"(session={session_id})."
            ),
        )

    record = job_runner.enqueue(current_user.user_id, background_tasks, _phase3_placeholder_task)
    return job_runner.to_response(record)


@router.get("/jobs/{job_id}", response_model=JobStatusResponse)
async def get_job_status(
    job_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> JobStatusResponse:
    """Retrieve status of an asynchronous Pass 2 / Document / Synthesis job."""
    record = job_runner.get_job(job_id=job_id, user_id=current_user.user_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    return job_runner.to_response(record)
