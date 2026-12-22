# LectureSync AI (`AI-Voice-Recognition`)

Ứng dụng Ghi âm, Nhận diện Giọng nói 2 Lớp (Two-Pass ASR) & Tổng hợp Bài giảng Học thuật trên **iPadOS (Apple Silicon M-series)**, phát triển từ máy **Windows**.

## Tài liệu Dự án (`docs/`)
- [01-requirements-specification.md](./docs/01-requirements-specification.md) — Đặc tả Yêu cầu Phần mềm (SRS)
- [02-technology-evaluation-and-adr.md](./docs/02-technology-evaluation-and-adr.md) — Phân tích Công nghệ & Architecture Decision Records (ADR)
- [03-detailed-implementation-plan.md](./docs/03-detailed-implementation-plan.md) — Kế hoạch Thực hiện Chi tiết (Phase 0 – Phase 5)
- [04-architecture-contracts-and-data-spec.md](./docs/04-architecture-contracts-and-data-spec.md) — Hợp đồng API, State Machine & Đồng bộ Offline-First
- [05-security-and-secrets-policy.md](./docs/05-security-and-secrets-policy.md) — Chính sách Bảo mật, Secret & Quyền riêng tư
- [PROGRESS.md](./docs/PROGRESS.md) — Bảng theo dõi tiến độ sống (Living Tracker)
- [AGENTS.md](./AGENTS.md) — Quy tắc thống nhất cho AI Coding Agents

## Cấu trúc Monorepo

```text
AI-Voice-Recognition/
├── .github/workflows/
│   ├── backend-ci.yml                  # Ruff lint + Pytest (Python 3.12)
│   └── ios-dev-client-build.yml        # Build unsigned iOS Dev Client (.ipa) trên macOS runner cho SideStore
├── apps/
│   ├── api/                            # FastAPI Backend (Python 3.12 + uv) + Supabase SQL migration
│   └── mobile/                         # React Native + Expo SDK (Custom Dev Client) + TypeScript + Drizzle SQLite
└── packages/
    └── shared-schemas/                 # Shared TypeScript contracts & JSON Schemas (TimedToken, StudyGuide)
```

## Hướng dẫn Khởi chạy Nhanh (Phase 0)

### 0. Bật Git Pre-commit Secret Guard (bắt buộc sau khi clone)
```powershell
git config core.hooksPath .githooks
```

### 1. Thiết lập Supabase & Cloudflare R2
1. Tạo project trên [Supabase](https://supabase.com), bật extension `vector` (`pgvector`), sau đó chạy file SQL migration tại [`apps/api/supabase/migrations/0001_initial_schema.sql`](./apps/api/supabase/migrations/0001_initial_schema.sql) trong **SQL Editor** (đã tích hợp sẵn Multi-tenant `user_id` + **Row-Level Security**).
2. Tạo Private Bucket trên **Cloudflare R2** và tạo Access Key/Secret Key.
3. Sao chép `apps/api/.env.example` -> `apps/api/.env` và `apps/mobile/.env.example` -> `apps/mobile/.env`, sau đó điền thông tin kết nối.

### 2. Chạy Backend FastAPI (`apps/api`)

```powershell
cd apps/api
uv sync --extra dev
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Kiểm tra Swagger UI tại `http://localhost:8000/docs` và health check tại `GET http://localhost:8000/api/v1/health`.

Chạy kiểm thử & lint:
```powershell
uv run --directory apps/api ruff check .
uv run --directory apps/api pytest -v
```

### 3. Chạy Mobile App (`apps/mobile`) từ Windows lên iPad M-series

1. **Build Dev Client `.ipa` trên GitHub Actions (chỉ cần làm 1 lần khi thay đổi native plugin):**
   - Mở tab **Actions** trên GitHub -> chọn workflow **Build iOS Dev Client (.ipa for SideStore)** -> bấm **Run workflow**.
   - Tải artifact `LectureSyncAI-DevClient-Debug-ipa` về, ký và cài lên iPad bằng **SideStore / AltStore** (\$0).
2. **Phát triển hàng ngày với Fast Refresh qua Wi-Fi (< 1 giây):**
   ```powershell
   cd apps/mobile
   npm install
   npx expo start --dev-client
   ```
   - Quét mã QR hoặc nhập URL Metro trên app **LectureSync AI** trên iPad (cùng mạng Wi-Fi với máy Windows).
   - Có thể chạy nhanh bản Web để test UI ngay trên Windows: `npx expo start --web`.
