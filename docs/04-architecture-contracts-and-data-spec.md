# 04. Đặc tả Hợp đồng Kiến trúc, Dữ liệu & State Machine

**Mục đích:** Làm chuẩn kỹ thuật chi tiết giữa `apps/mobile` (TypeScript / SQLite), `apps/api` (Python / FastAPI) và Supabase (PostgreSQL + `pgvector`), đảm bảo không lệch tên trường, kiểu dữ liệu hay luồng trạng thái qua các Phase 1–5.

**Nguồn sự thật về kiểu dữ liệu:**
- TypeScript & JSON Schema: [packages/shared-schemas/src/index.ts](../packages/shared-schemas/src/index.ts)
- Pydantic Backend: [apps/api/app/schemas/domain.py](../apps/api/app/schemas/domain.py)
- Cloud SQL Migration: [apps/api/supabase/migrations/0001_initial_schema.sql](../apps/api/supabase/migrations/0001_initial_schema.sql)
- Local SQLite Drizzle Schema: [apps/mobile/src/db/schema.ts](../apps/mobile/src/db/schema.ts)

---

## 1. Quy ước Đặt tên & Chuẩn hóa Dữ liệu

| Tầng | Quy ước khóa / trường | Thời gian | Văn bản |
| :--- | :--- | :--- | :--- |
| **JSON API & TypeScript** | `camelCase` (`startMs`, `lockState`, `audioR2Key`) | ISO-8601 UTC string (`createdAt`) & integer ms (`startMs >= 0`) | Bắt buộc Unicode **`NFC`** |
| **PostgreSQL & SQLite** | `snake_case` (`start_ms`, `lock_state`, `audio_r2_key`) | `TIMESTAMPTZ` (Postgres) / ISO-8601 UTC `TEXT` (SQLite) | UTF-8 chuẩn **`NFC`** |
| **Python (Pydantic v2)** | `snake_case` nội bộ + `alias="camelCase"` (`populate_by_name=True`) | `datetime` (UTC) / `int` ms | Tự chuẩn hóa `unicodedata.normalize("NFC", ...)` qua validator |

### Quy tắc bất biến cho `TimedToken`
- `0 <= startMs <= endMs`.
- Một `TranscriptSegment` chứa `tokens: TimedToken[]` đã sắp xếp tăng dần theo `(startMs, endMs)`.
- Tuyệt đối **không** dùng `.split(" ")` để tái tạo token; mọi thao tác render, chạm sửa, Tap-to-Seek và Diff Merge đều thao tác trực tiếp trên mảng `TimedToken`.
- Khi người dùng sửa một cụm nhiều token trong Pass 1:
  1. Gộp khoảng thời gian `[first.startMs, last.endMs]` thành một (hoặc các) token có `lockState = "USER_LOCKED"`.
  2. Nếu đoạn bị chạm đang là `isVolatile = true`, lập tức chốt tách đoạn đó thành `isVolatile = false` trước khi mở bàn phím để tránh nhảy con trỏ.

---

## 2. State Machine Vòng đời Buổi học (`lecture_sessions.status`)

```mermaid
stateDiagram-v2
    [*] --> recording: User bấm Bắt đầu ghi âm
    recording --> recording: Crash recovery (khôi phục file .m4a đoạn đã flush)
    recording --> pass1_done: User bấm Kết thúc buổi học (chốt Pass 1 Local)
    pass1_done --> uploading: Có Wi-Fi -> SyncQueue upload .m4a + Slide lên R2
    uploading --> pass1_done: Lỗi mạng / tạm hoãn (giữ nguyên local)
    uploading --> pass2_processing: Upload xong -> Gọi POST /api/v1/sessions/{id}/pass2
    pass2_processing --> ready: Pass 2 + Time-Anchored Reconciliation thành công
    pass2_processing --> failed: Hết lượt retry (giữ nguyên bản Pass 1 để user đọc)
    failed --> uploading: User bấm Thử lại (nếu chưa có audioR2Key)
    failed --> pass2_processing: User bấm Thử lại Pass 2 (đã có audioR2Key)
```

### Quy tắc chống mất dữ liệu (Crash-Safe Recovery)
1. Khi ở trạng thái `recording`, bộ thu âm flush dữ liệu xuống bộ nhớ cục bộ mỗi **15 giây** (`AUDIO_RECORDING_PROFILE.flushIntervalMs = 15000`).
2. Khi mở lại app sau crash/sập nguồn, app quét bảng `lecture_sessions` tìm bản ghi còn `status = 'recording'`:
   - Kiểm tra file audio tại `local_audio_path`, tính lại `duration_ms` thực tế.
   - Cho phép người dùng **Tiếp tục ghi âm** hoặc **Kết thúc & chuyển sang `pass1_done`**.
3. **Không bao giờ xóa `local_audio_path`** cho đến khi `audio_r2_key` đã được lưu bền vững trên Cloud **và** xác nhận upload thành công (HTTP `200` + khớp kích thước/ETag).

---

## 3. Cơ chế Đồng bộ Offline-First (`sync_queue`)

Mọi thao tác ghi ở iPad (tạo môn học, chốt buổi học, sửa token `USER_LOCKED`, thêm bookmark, đính kèm slide) được ghi vào **SQLite cục bộ trước**, sau đó đẩy 1 mục vào bảng `sync_queue`:

- **Trạng thái `sync_queue.status`:** `pending` -> `in_flight` -> `synced` (xóa hoặc lưu lịch sử) | `retry_wait` (backoff mũ: 5s, 15s, 60s, 300s) | `dead_letter` (sau 5 lần lỗi liên tiếp, hiển thị nút bấm thử lại cho user).
- **Idempotency:** Mọi bản ghi dùng UUID v4 sinh từ phía client (`id`) làm khóa chính chung cho cả SQLite và PostgreSQL -> gửi lại nhiều lần khi rớt mạng không tạo bản ghi trùng lặp (UPSERT theo `id`).
- **Thứ tự ưu tiên đồng bộ:**
  1. Metadata nhẹ (`courses` -> `lecture_sessions` -> `session_bookmarks` -> `transcript_segments` đã chốt).
  2. File lớn (`slide` PDF -> `audio` `.m4a`) thông qua Presigned PUT URL trực tiếp lên Cloudflare R2 (không đi qua RAM Backend).
  3. Kích hoạt tác vụ Backend (`POST /documents/{id}/process`, `POST /sessions/{id}/pass2`).

---

## 4. Hợp đồng API FastAPI (`/api/v1`)

Mọi endpoint (trừ `GET /api/v1/health`) yêu cầu header:
`Authorization: Bearer <Supabase_JWT>`

### Quy ước mã lỗi chuẩn
- `401 Unauthorized`: Thiếu hoặc JWT hết hạn/không hợp lệ.
- `403 Forbidden`: Không có quyền truy cập tài nguyên (chỉ truy cập dữ liệu của chính `user_id`).
- `404 Not Found`: Không tìm thấy bản ghi thuộc `user_id` hiện tại.
- `422 Unprocessable Entity`: Sai schema Pydantic (FastAPI mặc định).
- `503 Service Unavailable`: Biến môi trường dịch vụ ngoài (R2 / Supabase / AI Provider) chưa được cấu hình trên server.

### Danh mục Endpoint chi tiết

| Endpoint | Trạng thái | Request / Query | Response chính |
| :--- | :---: | :--- | :--- |
| `GET /api/v1/health` | Đã chạy (Phase 0) | Không | `{ status: "ok", service, version, environment }` (`200`) |
| `GET /api/v1/auth/me` | Đã chạy (Phase 0) | Bearer JWT | `{ userId, email, role }` (`200`) |
| `POST /api/v1/uploads/presign` | Đã chạy (Phase 0) | `{ courseId, sessionId?, fileType, filename, contentType, sizeBytes }` | `{ presignedPutUrl, r2Key, expiresInSeconds }` (`200`) |
| `POST /api/v1/sessions/{id}/pass2` | Contract xong / Worker ở Phase 3 | `{ audioR2Key, languageMode, pass1Segments, customGlossary }` | `{ jobId, status: "queued", progress: 0 }` (`202`) |
| `GET /api/v1/jobs/{jobId}` | Đã chạy (Phase 0) | Path `jobId` | `{ jobId, status, progress, error, result }` (`200`) |
| `POST /api/v1/documents/{id}/process` | Phase 3 (Slide) / Phase 4 (Textbook) | Path `documentId` | `{ jobId, status }` (`202`) hoặc extracted terms cho Slide nhỏ |
| `POST /api/v1/sessions/{id}/synthesize` | Phase 4 | `{ mode: "default" \| "deep_study", targetLanguage, includeTextbookRag }` | `StudyGuide` hoặc `jobId` (`202`) |
| `POST /api/v1/sessions/{id}/chat` | Phase 4 | `{ question }` | `{ answerMarkdown, citations, modelUsed, cachedTokens }` (`200`) |

---

## 5. Ánh xạ Đồng nhất Local SQLite <-> Cloud PostgreSQL

| Bảng | SQLite (iPad) | PostgreSQL (Supabase) | Ghi chú đặc biệt |
| :--- | :---: | :---: | :--- |
| `courses` | Có | Có + RLS | `custom_glossary_json` đồng bộ 2 chiều (union terms). |
| `lecture_sessions` | Có | Có + RLS | `local_audio_path` chỉ có ý nghĩa trên thiết bị ghi âm. |
| `transcript_segments` | Có + `transcript_fts` (FTS5) | Có + RLS | Sau Pass 2, bản `source = 'merged'` thay thế hiển thị mặc định; giữ `pass1` để bật/tắt Diff Review Mode. |
| `session_bookmarks` | Có | Có + RLS | Gắn cứng vào `timestamp_ms`. |
| `course_documents` | Có (`local_uri` + `r2_key`) | Có + RLS (`r2_key`) | Slide gắn `session_id`; Giáo trình để `session_id = NULL`. |
| `document_chunks` | Không lưu cục bộ | Có + RLS + `pgvector` + `tsvector` | Chỉ dùng ở Backend cho Hybrid RAG Tầng 2 (giảm dung lượng iPad). |
| `study_guides` | Có (cache offline để ôn thi) | Có + RLS | Hỗ trợ đọc lại Study Guide khi không có Wi-Fi. |
| `sync_queue` | Chỉ có ở SQLite | Không | Hàng đợi đồng bộ nội bộ của iPad. |
| `background_jobs` | Không | Chỉ có ở Cloud | Theo dõi trạng thái Pass 2 / Indexing / Synthesis. |
