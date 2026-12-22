import uuid
from abc import ABC, abstractmethod
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from fastapi import BackgroundTasks

from app.schemas.domain import JobState, JobStatusResponse


@dataclass
class JobRecord:
    job_id: str
    user_id: str
    status: JobState = "queued"
    progress: int = 0
    error: str | None = None
    result: dict[str, object] | None = None
    metadata: dict[str, object] = field(default_factory=dict)


class JobRunner(ABC):
    """Abstraction allowing seamless swap from FastAPI BackgroundTasks (MVP) to Redis+ARQ (v2)."""

    @abstractmethod
    def enqueue(
        self,
        user_id: str,
        background_tasks: BackgroundTasks,
        fn: Callable[[str], Awaitable[None]],
    ) -> JobRecord:
        """Create and schedule a background job."""

    @abstractmethod
    def get_job(self, job_id: str, user_id: str) -> JobRecord | None:
        """Retrieve a job owned by `user_id`."""


class InProcessJobRunner(JobRunner):
    """MVP in-process job runner backed by FastAPI BackgroundTasks."""

    def __init__(self) -> None:
        self._jobs: dict[str, JobRecord] = {}

    def enqueue(
        self,
        user_id: str,
        background_tasks: BackgroundTasks,
        fn: Callable[[str], Awaitable[None]],
    ) -> JobRecord:
        job_id = str(uuid.uuid4())
        record = JobRecord(job_id=job_id, user_id=user_id, status="queued", progress=0)
        self._jobs[job_id] = record
        background_tasks.add_task(fn, job_id)
        return record

    def update(
        self,
        job_id: str,
        *,
        status: JobState | None = None,
        progress: int | None = None,
        error: str | None = None,
        result: dict[str, object] | None = None,
    ) -> None:
        record = self._jobs.get(job_id)
        if not record:
            return
        if status is not None:
            record.status = status
        if progress is not None:
            record.progress = progress
        if error is not None:
            record.error = error
        if result is not None:
            record.result = result

    def get_job(self, job_id: str, user_id: str) -> JobRecord | None:
        record = self._jobs.get(job_id)
        if record is None or record.user_id != user_id:
            return None
        return record

    def to_response(self, record: JobRecord) -> JobStatusResponse:
        return JobStatusResponse(
            jobId=record.job_id,
            status=record.status,
            progress=record.progress,
            error=record.error,
            result=record.result,
        )


job_runner = InProcessJobRunner()
