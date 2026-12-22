# AGENTS.md — LectureSync AI Repository Rules

This file is the **Single Source of Truth** for all AI coding agents working in `AI-Voice-Recognition` (LectureSync AI). Follow these rules strictly before editing code, running commands, or committing changes.

---

## 1. Project Context & Environment Constraints

- **Product:** LectureSync AI — Offline-first Two-Pass ASR, Spotify-style live lyrics transcript editor, and Two-Tier Academic Synthesis app for **iPadOS (Apple Silicon M-series)**.
- **Development OS:** **Windows** (PowerShell 5.1). There is **no local macOS / Xcode**.
  - In PowerShell 5.1, do not use `&&` / `||` chaining; use `;` and check `$LASTEXITCODE`.
  - Use `npm.cmd` / `npx.cmd` on Windows when PowerShell execution policy blocks `.ps1` shims.
- **Toolchains (Locked):**
  - **Backend (`apps/api`):** Python `3.12+` managed exclusively by **`uv`** (`uv sync`, `uv run`). Do not use `pip` directly or `poetry`.
  - **Mobile (`apps/mobile`):** Expo SDK `~58.1.4` + React Native + TypeScript managed exclusively by **`npm`** and **`npx expo install`**. Do not use `bun`, `yarn`, or `pnpm`.
  - **iOS Native Build:** GitHub Actions `macos-15` workflow ([ios-dev-client-build.yml](./.github/workflows/ios-dev-client-build.yml)) producing unsigned `.ipa` for **SideStore** (\$0). Never assume local Xcode builds.

---

## 2. Non-Negotiable Architectural Invariants

Violating any rule below is considered a critical defect:

1. **Zero Client Secrets (`NFR-SECURITY`):**
   - `apps/mobile` may ONLY use `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_API_BASE_URL`.
   - NEVER put `GEMINI_API_KEY`, `GROQ_API_KEY`, `SONIOX_API_KEY`, `R2_*`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, or `DATABASE_URL` in `apps/mobile` or any `EXPO_PUBLIC_*` variable.
   - NEVER read, print, log, or commit real values from `.env` files. Only commit `.env.example` with placeholders.
   - NEVER bypass `.githooks/pre-commit` (`--no-verify` is strictly forbidden).
2. **Multi-Tenant Isolation by Default (`FR-PLAT-01`):**
   - Every Cloud PostgreSQL table MUST include `user_id UUID NOT NULL` and enforce Supabase Row-Level Security (`auth.uid() = user_id`).
   - Every Cloudflare R2 object key MUST start with `{user_id}/...`.
3. **No Hardcoded AI Model Names (`ADR-04`):**
   - Always read LLM and ASR model identifiers from `Settings` (`apps/api/app/core/config.py`) backed by `.env` (`LLM_MODEL_DEFAULT`, `LLM_MODEL_DEEP_STUDY`, `LLM_MODEL_LITE`, `GROQ_ASR_MODEL`, `SONIOX_ASR_MODEL`, `EMBEDDING_MODEL`).
4. **Language-Agnostic Transcript Model (`ADR-03`, `NFR-I18N`):**
   - NEVER tokenize or render transcripts via `text.split(" ")` (breaks Chinese/Japanese support).
   - Store and manipulate transcripts as arrays of `TimedToken` anchored to `[startMs, endMs]`.
   - Normalize ALL user-facing and stored transcript text to Unicode **`NFC`**.
5. **100% `USER_LOCKED` Preservation (`FR-EDIT-02`, `FR-PASS2-02`):**
   - Pass 2 Cloud ASR and Reconciliation MUST NEVER overwrite any token with `lockState === "USER_LOCKED"`.
   - Overlapping Pass 2 text for a locked span goes strictly into `pass2Alternative`.
6. **Offline-First & Crash-Safe Audio (`FR-AUDIO-03`, `FR-PLAT-02`):**
   - Live recording, Pass 1 local ASR, inline editing, and bookmarking MUST work 100% offline using local `expo-sqlite` + Drizzle ORM.
   - Never delete local audio recordings until durable storage and upload verification succeed.
7. **Wire vs. Storage Naming Convention:**
   - JSON API payloads & TypeScript types: `camelCase` (source of truth: `packages/shared-schemas/src/index.ts`).
   - PostgreSQL columns, SQLite columns & Python internal attributes: `snake_case` (bridged via Pydantic `alias` / `populate_by_name=True`).

---

## 3. Document Routing (Read Only What You Need)

Keep context lean by loading only the documents relevant to your current task:

| When working on... | Read first |
| :--- | :--- |
| Requirements, MoSCoW scope, edge cases | [docs/01-requirements-specification.md](./docs/01-requirements-specification.md) |
| Tech stack rationale, ASR/LLM routing trade-offs | [docs/02-technology-evaluation-and-adr.md](./docs/02-technology-evaluation-and-adr.md) |
| Phase roadmap & DoD checklist | [docs/03-detailed-implementation-plan.md](./docs/03-detailed-implementation-plan.md) |
| Exact API payloads, State Machines, DB/Sync contracts | [docs/04-architecture-contracts-and-data-spec.md](./docs/04-architecture-contracts-and-data-spec.md) |
| Secrets, `.env` boundaries, RLS, pre-commit & CI security | [docs/05-security-and-secrets-policy.md](./docs/05-security-and-secrets-policy.md) |
| Current implementation status & handoff notes | [docs/PROGRESS.md](./docs/PROGRESS.md) |
| Mobile-specific Expo / iPadOS rules | [apps/mobile/AGENTS.md](./apps/mobile/AGENTS.md) |

---

## 4. Mandatory Verification Before Reporting Done or Committing

Run all checks applicable to files you modified. Do not mark a task complete if any check fails:

- **Backend (`apps/api`):**
  ```powershell
  uv run --directory apps/api ruff check .
  uv run --directory apps/api pytest -v
  ```
- **Mobile & Shared Schemas (`apps/mobile`, `packages/shared-schemas`):**
  ```powershell
  Set-Location apps/mobile; .\node_modules\.bin\tsc.cmd --noEmit
  ```
- **Lockfile Parity:** If `apps/mobile/package.json` metadata or dependencies change, ensure `apps/mobile/package-lock.json` is updated cleanly so `npm ci` in GitHub Actions never fails.
- **Security Check:** Confirm `git status --short` contains no `.env`, certificates, audio recordings, local `.db`/`.sqlite`, or model binaries.

---

## 5. Git & Progress Hygiene

- Ensure local hooks are active: `git config core.hooksPath .githooks`.
- Use **Conventional Commits** (`feat(phase-1): ...`, `fix(api): ...`, `docs: ...`, `chore(security): ...`).
- Keep commits cohesive by logical milestone and update [docs/PROGRESS.md](./docs/PROGRESS.md) whenever a Phase task or DoD checkbox changes state.
