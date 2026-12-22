# LectureSync AI — Backend API (`apps/api`)

Python 3.12+ FastAPI backend for LectureSync AI.

## Quickstart

```bash
cd apps/api
cp .env.example .env
uv sync --extra dev
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

## Verification

```bash
uv run ruff check .
uv run pytest
```
