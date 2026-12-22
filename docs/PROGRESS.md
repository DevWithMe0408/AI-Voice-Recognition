# Tiến độ Phát triển Dự án (Living Progress Tracker)

**Cập nhật gần nhất:** 2026-12-22  
**Nhánh chính:** `main` ([DevWithMe0408/AI-Voice-Recognition](https://github.com/DevWithMe0408/AI-Voice-Recognition))

---

## Tổng quan các Giai đoạn

| Phase | Mục tiêu | Trạng thái Code | Trạng thái DoD Thực tế |
| :--- | :--- | :---: | :---: |
| **Phase 0** | Monorepo, FastAPI, Expo Dev Client, SQL/Drizzle Schema, CI/CD, Security Guardrails | **Hoàn tất** | Chờ verify thủ công trên iPad thật + Supabase/R2 `.env` |
| **Phase 1** | Quản lý Môn học SQLite + Ghi âm nền `.m4a` + Pass 1 Local (`Silero VAD` + `whisper.rn`) + Spotify Lyrics UI | Chưa bắt đầu | — |
| **Phase 2** | Inline Edit (`USER_LOCKED`), Quick Bookmark 1 chạm, Từ điển môn học & Offline-First SyncQueue | Chưa bắt đầu | — |
| **Phase 3** | Vocabulary Priming (PyMuPDF), Pass 2 Cloud ASR (Groq/Soniox), Diff Review Mode | Chưa bắt đầu *(thuật toán `reconciliation.py` + routing đã có sẵn ở Phase 0)* | — |
| **Phase 4** | AI Tổng hợp 2 Tầng (Gemini Multimodal + Context Caching + Hybrid RAG Giáo trình) & Chat Q&A | Chưa bắt đầu | — |
| **Phase 5** | Field & Stress Test 3 giờ trên iPad M-series, tối ưu pin/VAD & đóng gói MVP v1.0 | Chưa bắt đầu | — |

---

## Chi tiết Phase 0

### Đã hoàn thành & Kiểm chứng tự động
- [x] Kết nối repo GitHub `DevWithMe0408/AI-Voice-Recognition` & đồng bộ tài liệu `docs/01` – `03`.
- [x] Khởi tạo Monorepo: `packages/shared-schemas`, `apps/api` (Python 3.12 + `uv` + FastAPI), `apps/mobile` (Expo SDK `~58.1.4` + Expo Router + Drizzle + `expo-sqlite` + `whisper.rn`).
- [x] Cấu hình iPadOS trong `apps/mobile/app.config.ts`: `UIBackgroundModes: ["audio"]`, `NSMicrophoneUsageDescription`, `supportsTablet: true`, `UIRequiresFullScreen: false`.
- [x] Hoàn thiện SQL Migration Supabase ([0001_initial_schema.sql](../apps/api/supabase/migrations/0001_initial_schema.sql)) với `pgvector` HNSW, `tsvector` GIN và **RLS** trên toàn bộ bảng.
- [x] Hoàn thiện Local SQLite schema ([apps/mobile/src/db/schema.ts](../apps/mobile/src/db/schema.ts)) + `FTS5` + `sync_queue`.
- [x] Thiết lập GitHub Actions CI: `backend-ci.yml`, `ios-dev-client-build.yml` (`macos-15` -> unsigned `.ipa` cho SideStore), `secret-scan.yml` (Gitleaks).
- [x] Thiết lập phòng thủ 4 lớp chống lộ secret (`.gitignore`, `.githooks/pre-commit`, `.gitleaks.toml`, `docs/05-security-and-secrets-policy.md`).
- [x] Thống nhất bộ tài liệu quản trị Agent: `AGENTS.md`, `apps/mobile/AGENTS.md`, `docs/04-architecture-contracts-and-data-spec.md`, `docs/05-security-and-secrets-policy.md`, `docs/PROGRESS.md`.
- [x] Kiểm thử xanh 100%: `ruff check` (0 lỗi), `pytest` (15/15 passed), `tsc --noEmit` (0 lỗi).

### Việc thủ công còn lại của Phase 0 (User thực hiện trên máy/iPad & tài khoản Cloud)
- [ ] Tạo project Supabase, bật `pgvector`, chạy `0001_initial_schema.sql` trong SQL Editor.
- [ ] Tạo Private Bucket Cloudflare R2 và lấy key; điền `apps/api/.env` và `apps/mobile/.env`.
- [ ] Bật **Secret scanning + Push protection** trên GitHub Repo Settings.
- [ ] Chạy workflow **Build iOS Dev Client (.ipa for SideStore)** trên GitHub Actions, tải `.ipa` và cài lên iPad M-series bằng SideStore.
- [ ] Xác minh DoD Phase 0 trên iPad thật: sửa 1 dòng UI trên Windows -> Fast Refresh < 2 giây; đăng nhập Supabase & gọi thành công `GET /api/v1/health` và `GET /api/v1/auth/me`.

---

## Nhật ký Quyết định Phát sinh (Decision Log)
- **2026-12-22:** Ghim Expo SDK **`~58.1.4`** (React Native `0.88.2`, React `19.3.0`), `whisper.rn` `^0.7.4`, `drizzle-orm` `^0.45.4`, `@shopify/flash-list` `~2.3.2` — đã kiểm chứng tương thích `tsc --noEmit`.
- **2026-12-22:** Đặt route Expo Router cố định tại `apps/mobile/app/` (không dùng `src/app/`), giữ toàn bộ domain code trong `apps/mobile/src/`.
- **2026-12-22:** Đưa thuật toán lõi `Time-Anchored Reconciliation` (`reconciliation.py`) và bộ định tuyến `select_asr_provider_key` (Groq vs Soniox) vào sớm từ Phase 0 kèm unit test để khóa chặt data contract ngay từ đầu.
