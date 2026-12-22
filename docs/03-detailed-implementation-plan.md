# 03. Kế hoạch Thực hiện Chi tiết (Detailed Implementation Plan)

**Tên dự án:** LectureSync AI — Ứng dụng Ghi âm, Nhận diện Giọng nói 2 Lớp & Tổng hợp Bài giảng trên iPadOS  
**Phiên bản tài liệu:** 1.0  
**Cơ sở tham chiếu:** [01-requirements-specification.md](./01-requirements-specification.md) & [02-technology-evaluation-and-adr.md](./02-technology-evaluation-and-adr.md)  
**Bộ công nghệ đã chốt:**
- **Frontend (iPadOS & Web Dev Companion):** React Native (Expo SDK + Custom Dev Client) + TypeScript + `FlashList` + `expo-sqlite` (Drizzle ORM), cài thử nghiệm từ Windows qua GitHub Actions macOS + SideStore (\$0).
- **Pass 1 ASR (Local trên iPad M-series):** `Silero VAD` + `whisper.rn` (CoreML trên Apple Neural Engine).
- **Backend & AI Pipeline:** Python 3.12+ + FastAPI + `Pydantic` + `PyMuPDF` + `ffmpeg`.
- **Pass 2 ASR (Cloud Batch Adapter):** Groq (`whisper-large-v3-turbo`) cho đơn ngữ + Soniox Async cho trộn ngôn ngữ (Code-switching).
- **Academic Synthesis AI (cấu hình qua `.env`):** `Gemini 3.8 Flash` / `Gemini 4 Hydrogen` (Mặc định) + `Gemini 4 Neon` (Deep Study) + `Gemini Flash-Lite` (tác vụ phụ), tận dụng credit API từ Google AI Pro.
- **Database, Auth & Storage:** Supabase (`PostgreSQL` + `pgvector` + `Auth` + `RLS`) + Cloudflare R2 (Presigned URLs).

---

## 1. Tổng quan Kiến trúc Hệ thống & Cấu trúc Monorepo

### 1.1. Sơ đồ Kiến trúc Tổng thể (System Architecture)

```mermaid
flowchart TB
    subgraph iPad["iPadOS App (React Native + Expo Custom Dev Client)"]
        UI["Spotify Lyrics UI (FlashList) + Inline Edit + Study Guide"]
        Audio["Audio Tee (Background .m4a 15-30s Flush + AGC)"]
        LocalASR["Pass 1 Local: Silero VAD + whisper.rn (CoreML / ANE)"]
        LocalDB["Offline-First DB (expo-sqlite + Drizzle ORM + FTS5)"]
        Sync["Sync & Resumable Uploader"]

        Audio --> LocalASR
        Audio --> LocalDB
        LocalASR --> UI
        UI <--> LocalDB
        LocalDB <--> Sync
    end

    subgraph Cloud["Cloud Infrastructure"]
        R2["Cloudflare R2 (Private Bucket: Audio .m4a & PDF Slides/Books)"]
        API["FastAPI Backend (Python 3.12+ / Strategy Pattern Adapters)"]
        Supa["Supabase (PostgreSQL + pgvector + BM25 + Auth + RLS)"]
    end

    subgraph AI["External AI Providers (Zero Client Secrets)"]
        Groq["Groq API (Pass 2: Đơn ngữ siêu rẻ)"]
        Soniox["Soniox Async API (Pass 2: Code-switching Việt-Anh/Pháp)"]
        Gemini["Google Gemini API (Hydrogen/Flash mặc định + Neon Deep Study)"]
    end

    Sync -->|"1. Xin Presigned PUT URL (JWT Auth)"| API
    Sync -->|"2. Upload trực tiếp file lớn (.m4a / .pdf)"| R2
    API <-->|"Đọc/Ghi Metadata, Transcript, Vector Chunks"| Supa
    API -->|"Đọc Audio/PDF qua Signed URL"| R2
    API -->|"Pass 2 Batch + Keyterms"| Groq
    API -->|"Pass 2 Batch + Code-switching"| Soniox
    API -->|"Long-Context PDF + Transcript + RAG Chunks"| Gemini
```

### 1.2. Cấu trúc Thư mục Dự án (Monorepo)

```text
AI-Voice-Recognition/
├── .github/
│   └── workflows/
│       ├── ios-dev-client-build.yml     # Build file .ipa (Expo Dev Client) trên macOS runner miễn phí
│       └── backend-ci.yml               # Pytest + Ruff lint cho FastAPI
├── docs/
│   ├── 01-requirements-specification.md
│   ├── 02-technology-evaluation-and-adr.md
│   └── 03-detailed-implementation-plan.md
├── apps/
│   ├── mobile/                          # React Native + Expo SDK (TypeScript)
│   │   ├── app/                         # Expo Router (Courses, Session Live, Review, Study Guide)
│   │   ├── src/
│   │   │   ├── audio/                   # Audio Tee, Background mode, Interruption handler, Playback seek
│   │   │   ├── asr/                     # Silero VAD + whisper.rn CoreML wrapper & Model Downloader
│   │   │   ├── db/                      # expo-sqlite + Drizzle schema + Sync queue
│   │   │   ├── merge/                   # Client-side Time-Anchored preview & Diff highlight
│   │   │   ├── components/              # SpotifyLyricsList (FlashList), InlineTokenEditor, BookmarkBar
│   │   │   └── services/                # API client, Presigned R2 uploader, Auth
│   │   ├── app.config.ts                # Config UIBackgroundModes: audio, microphone permission
│   │   └── package.json
│   └── api/                             # Python 3.12+ + FastAPI
│       ├── app/
│       │   ├── core/                    # config.py (.env), security.py (Supabase JWT verify)
│       │   ├── db/                      # SQLAlchemy/AsyncPG models, pgvector queries
│       │   ├── routers/                 # courses.py, sessions.py, uploads.py, asr.py, synthesis.py
│       │   ├── services/
│       │   │   ├── storage_r2.py        # Cloudflare R2 Presigned PUT/GET URLs
│       │   │   ├── pdf_processor.py     # PyMuPDF: trích Vocabulary Priming + Semantic Chunking giáo trình
│       │   │   ├── asr/                 # Strategy Pattern: base.py, groq_adapter.py, soniox_adapter.py
│       │   │   ├── reconciliation.py    # Thuật toán Time-Anchored Diff & Merge O(N)
│       │   │   ├── rag_retriever.py     # Hybrid Search (pgvector cosine + PostgreSQL BM25/tsvector)
│       │   │   └── synthesis.py         # Gemini Multimodal + Context Caching + Grounded Citations
│       │   └── workers/                 # JobRunner abstraction (BackgroundTasks MVP -> Redis+ARQ v2.0)
│       ├── tests/                       # Unit & Integration tests (pytest)
│       ├── .env.example                 # Khai báo LLM_MODEL_DEFAULT, LLM_MODEL_DEEP_STUDY, API keys
│       └── pyproject.toml
└── packages/
    └── shared-schemas/                  # JSON Schema / TypeScript & Pydantic types dùng chung (TimedToken, StudyGuide)
```

---

## 2. Thiết kế Cơ sở Dữ liệu Cốt lõi (Local SQLite + Cloud PostgreSQL)

Mọi bảng Cloud đều bắt buộc có cột `user_id UUID NOT NULL` kèm chính sách **Row-Level Security (`auth.uid() = user_id`)** để đảm bảo kiến trúc Multi-tenant ngay từ ngày đầu (`FR-PLAT-01`).

### 2.1. Các Bảng Nghiệp vụ Chính

| Bảng | Mục đích & Các trường quan trọng | Ghi chú Kỹ thuật |
| :--- | :--- | :--- |
| **`courses`** | `id`, `user_id`, `term_name`, `name`, `default_language_mode` (`en`, `fr`, `vi`, `vi_en`, `vi_fr`, ...), `custom_glossary_json`, `created_at` | Lưu cấu hình ngôn ngữ mặc định và từ điển chuyên ngành tự học của môn (`FR-COURSE-02`, `FR-EDIT-04`). |
| **`lecture_sessions`** | `id`, `course_id`, `user_id`, `title`, `language_mode`, `status` (`recording`, `pass1_done`, `uploading`, `pass2_processing`, `ready`), `audio_r2_key`, `duration_ms`, `local_audio_path`, `recorded_at` | Theo dõi vòng đời buổi học & hỗ trợ đồng bộ Offline-first (`FR-PLAT-02`). |
| **`transcript_segments`** | `id`, `session_id`, `user_id`, `seq_index`, `start_ms`, `end_ms`, `source` (`pass1`, `pass2`, `merged`), `tokens_json` (mảng `TimedToken`) | Mỗi `TimedToken` gồm: `{ id, text, startMs, endMs, lockState: "AUTO" \| "USER_LOCKED", pass2Alternative?: string, confidence?: number }`. Văn bản chuẩn hóa Unicode `NFC`. |
| **`session_bookmarks`** | `id`, `session_id`, `user_id`, `timestamp_ms`, `tag` (`unclear`, `important`, `exam`), `note` | Phục vụ nút đánh dấu 1 chạm trên lớp (`FR-EDIT-03`). |
| **`course_documents`** | `id`, `course_id`, `session_id` *(nullable nếu là giáo trình cả kỳ)*, `user_id`, `doc_type` (`slide`, `textbook`, `note`), `filename`, `r2_key`, `page_count`, `extracted_terms_json`, `indexed_status` | Lưu Slide buổi học (`session_id != null`) và Giáo trình 500–1000 trang (`session_id = null`). |
| **`document_chunks`** | `id`, `document_id`, `user_id`, `chapter_title`, `page_start`, `page_end`, `content`, `embedding vector(768/1536)`, `fts_vector tsvector` | Chỉ dùng cho **Tầng 2 (Giáo trình dày)** để chạy Hybrid RAG (`pgvector` + `tsvector` BM25). |
| **`study_guides`** | `id`, `session_id`, `user_id`, `model_used`, `mode` (`default`, `deep_study`), `content_markdown`, `citations_json`, `glossary_json`, `created_at` | Lưu bản tổng hợp kiến thức có trích dẫn `[14:22]` và `[Slide tr.8]` bấm được (`FR-SYNTH-02`, `FR-SYNTH-03`). |

---

## 3. Hợp đồng API Chính (Backend FastAPI Contracts)

Tất cả endpoint (trừ `/health`) yêu cầu header `Authorization: Bearer <Supabase_JWT>`.

| Nhóm | Endpoint | Luồng xử lý chính |
| :--- | :--- | :--- |
| **Upload R2** | `POST /api/v1/uploads/presign` | Nhận `{ sessionId, fileType: "audio" \| "slide" \| "textbook", filename, contentType, sizeBytes }` -> Trả về `presignedPutUrl` (hết hạn 10 phút) & `r2Key`. File đi thẳng từ iPad lên Cloudflare R2, không qua RAM Backend. |
| **Document** | `POST /api/v1/documents/{id}/process` | - Nếu là **Slide**: Dùng `PyMuPDF` rút trích danh sách thuật ngữ chuyên ngành (`Vocabulary Priming`) trả về để mồi cho Pass 1/Pass 2.<br>- Nếu là **Giáo trình**: Chạy background job cắt Semantic Chunking -> tạo Embedding -> lưu vào `document_chunks`. |
| **Pass 2 ASR** | `POST /api/v1/sessions/{id}/pass2` | Nhận `{ audioR2Key, languageMode, pass1Segments, customGlossary }` -> Định tuyến qua `ASRProvider` (`Groq` nếu đơn ngữ, `Soniox` nếu Code-switching) -> Chạy `Time-Anchored Reconciliation` giữ nguyên `USER_LOCKED` -> Lưu & trả về `jobId`. |
| **Job Status** | `GET /api/v1/jobs/{jobId}` | Trả về trạng thái (`queued`, `transcribing`, `merging`, `completed`, `failed`) và dữ liệu kết quả sau khi hoàn tất. |
| **Synthesis** | `POST /api/v1/sessions/{id}/synthesize` | Nhận `{ mode: "default" \| "deep_study", targetLanguage: "vi" \| "en" \| "fr", includeTextbookRag: true }` -> Nạp Slide PDF + Transcript Pass 2 + Notes (Tầng 1, có Context Caching) + Top 5–8 đoạn giáo trình (Tầng 2 Hybrid RAG) -> Gọi Gemini (`LLM_MODEL_DEFAULT` hoặc `LLM_MODEL_DEEP_STUDY`) -> Trả về Study Guide có trích dẫn chuẩn. |
| **Q&A Chat** | `POST /api/v1/sessions/{id}/chat` | Hỏi đáp sâu trong ngữ cảnh buổi học (tận dụng lại Context Cache của buổi học để giảm ~90% tiền input). |

---

## 4. Lộ trình Thực hiện Chi tiết theo Giai đoạn (8 Tuần tới MVP v1.0)

Lộ trình chia làm **6 giai đoạn (Phase 0 – Phase 5)**, thiết kế theo nguyên tắc **Vertical Slice** (mỗi giai đoạn đều có sản phẩm chạy thật trên iPad để kiểm chứng sớm, không để dồn rủi ro vào cuối kỳ).

### Phase 0 (Tuần 1): Nền tảng, Môi trường Windows -> iPadOS & CI/CD
**Mục tiêu:** Giải quyết dứt điểm rủi ro lớn nhất — lập trình trên Windows nhưng chạy và hot-reload mượt ứng dụng Native trên iPad M-series.
- **Công việc cụ thể:**
  1. Khởi tạo Monorepo (`apps/mobile` với Expo SDK + TypeScript; `apps/api` với Python 3.12 + FastAPI + `uv`/`poetry`).
  2. Cấu hình `app.config.ts` cho quyền micro và ghi âm nền (`UIBackgroundModes: ["audio"]`).
  3. Viết workflow `.github/workflows/ios-dev-client-build.yml` build file `.ipa` Development Client trên macOS runner (hoặc dùng Expo EAS Build free tier).
  4. Cài đặt **SideStore** trên Windows + iPad M-series để ký và cài Dev Client `.ipa`; kiểm chứng tính năng **Fast Refresh qua Wi-Fi** từ máy Windows lên iPad thật (< 1 giây).
  5. Thiết lập project **Supabase** (Auth + bật extension `pgvector`), bucket private trên **Cloudflare R2**, và cấu hình file `.env` trên FastAPI (bao gồm Gemini API key đã gắn credit từ gói Google AI Pro).
- **Tiêu chí hoàn thành (DoD):**
  - [ ] Sửa 1 dòng chữ trong VS Code trên Windows -> màn hình iPad thật tự cập nhật trong < 2 giây.
  - [ ] App iPad đăng nhập được qua Supabase Auth và gọi thành công endpoint `GET /api/v1/health` của FastAPI.

---

### Phase 1 (Tuần 2 – Tuần 3): Ghi âm Nền An toàn & Pass 1 Live Local ("Spotify Lyrics")
**Mục tiêu:** Hoàn thành trải nghiệm cốt lõi trên lớp học hoàn toàn **Offline (\$0)**.
- **Công việc cụ thể:**
  1. **Local DB & Quản lý Môn học (`FR-COURSE-01, 02`):** Thiết lập `expo-sqlite` + Drizzle ORM, xây dựng màn hình Học kỳ -> Môn học -> Danh sách buổi học.
  2. **Crash-safe Background Audio (`FR-AUDIO-01, 02, 03, 04`):**
     - Xây dựng bộ thu âm ghi file nén `.m4a` (AAC 16kHz–24kHz mono), định kỳ flush dữ liệu xuống đĩa mỗi 15–30 giây.
     - Xử lý sự kiện khóa màn hình, chuyển app (Split View với GoodNotes/PDF Viewer) và ngắt quãng hệ thống (cuộc gọi/báo thức).
  3. **Pass 1 Local ASR (`FR-LIVE-01`, `ADR-02`):**
     - Tích hợp cơ chế tải file model Whisper (`small` / `large-v3-turbo` lượng tử hóa + CoreML encoder) theo nhu cầu lần đầu mở app (không nhồi vào bộ cài `.ipa`).
     - Gắn bộ tiền xử lý **AGC** + **Silero VAD** chặn khoảng lặng để triệt tiêu lỗi Whisper ảo giác lặp chữ.
     - Trả về luồng `TimedToken` với `[startMs, endMs]` chuẩn hóa Unicode `NFC`.
  4. **Giao diện Spotify Lyrics (`FR-LIVE-02, 03, 04`, `FR-AUDIO-05`):**
     - Dùng **`FlashList`** render danh sách `TranscriptSegment` mượt 60/120fps.
     - Phân biệt trực quan chữ tạm (`Volatile` in mờ/nghiêng) và chữ đã chốt (`Committed` in rõ).
     - Cài đặt **Smart Auto-Scroll Lock**: cuộn tay lên trên -> lập tức khóa tự cuộn + hiện nút nổi *"Quay lại Live"*.
     - Cài đặt **Tap-to-Seek**: chạm vào bất kỳ câu/từ nào để phát lại đúng mốc thời gian đó.
- **Tiêu chí hoàn thành (DoD):**
  - [ ] Khóa màn hình hoặc mở Split View cùng app PDF trong 30 phút vẫn ghi âm và nhận diện liên tục không mất dữ liệu.
  - [ ] Độ trễ hiển thị chữ Live $\le 2.0$ giây; chạm vào một từ ở phút thứ 10 phát lại đúng giây đó.

---

### Phase 2 (Tuần 4): Chỉnh sửa Trực tiếp (`USER_LOCKED`), Bookmark & Đồng bộ Offline-First
**Mục tiêu:** Cho phép sinh viên can thiệp sửa từ ngay trong lúc giảng viên đang nói và đồng bộ dữ liệu an toàn lên Cloud.
- **Công việc cụ thể:**
  1. **Inline Edit & `USER_LOCKED` (`FR-EDIT-01, 02`):**
     - Chạm vào từ/cụm từ ở trạng thái `Committed` để mở thanh sửa nhanh tại chỗ mà không làm gián đoạn luồng ghi âm phía dưới.
     - Gắn cờ `lockState = "USER_LOCKED"` neo chặt vào `[startMs, endMs]`.
     - Xử lý edge case: nếu chạm vào đoạn sát ranh giới `Volatile`, lập tức chốt tách đoạn đó để tránh nhảy con trỏ.
  2. **One-Tap Quick Bookmark & Từ điển Môn học (`FR-EDIT-03, 04`):**
     - Thêm thanh nút bấm 1 chạm (*"Chưa rõ"*, *"Quan trọng / Thi"*) gắn mốc thời gian hiện tại.
     - Khi sinh viên sửa một thuật ngữ (vd `"dijkstra"` -> `"Dijkstra"`), tự động thêm vào từ điển tạm của môn để mồi cho các phút tiếp theo và Pass 2.
  3. **Upload Slide & Đồng bộ Offline-First (`FR-COURSE-03`, `FR-PLAT-02`):**
     - Xây dựng hàng đợi đồng bộ (`SyncQueue`): ghi âm/sửa chữ hoàn toàn Offline; khi có Wi-Fi thì xin Presigned URL từ FastAPI và thực hiện **Resumable Upload** file `.m4a` + Slide PDF lên Cloudflare R2.
- **Tiêu chí hoàn thành (DoD):**
  - [ ] Bật chế độ Máy bay (Airplane Mode), ghi âm + sửa 5 từ + tạo 3 bookmark -> tắt chế độ Máy bay -> dữ liệu và file `.m4a` tự đồng bộ lên Supabase & Cloudflare R2 thành công.

---

### Phase 3 (Tuần 5): Pass 2 Cloud ASR (Groq & Soniox) & Hợp nhất Neo Thời gian
**Mục tiêu:** Nâng cấp độ chính xác bản ghi chép lên mức gần như hoàn hảo (đặc biệt khi giảng trộn ngôn ngữ Việt–Anh/Pháp) mà không bao giờ ghi đè chữ sinh viên đã sửa tay.
- **Công việc cụ thể:**
  1. **Vocabulary Priming (`FR-COURSE-04`):** Dùng `PyMuPDF` trên FastAPI quét Slide PDF buổi học để rút trích các thuật ngữ chuyên ngành, tên riêng, công thức làm prompt/keyterms mồi.
  2. **`ASRProvider` Strategy Pattern (`FR-PASS2-01`, `ADR-02`):**
     - Cài đặt `GroqWhisperAdapter` (`whisper-large-v3-turbo`, `verbose_json` lấy word timestamps) cho các ca học đơn ngữ.
     - Cài đặt `SonioxAsyncAdapter` cho các ca học trộn ngôn ngữ (Code-switching Việt–Anh/Pháp).
     - Dùng `ffmpeg` chuẩn hóa audio đầu vào và cắt khoảng lặng dài trước khi gửi để giảm ~15–20% chi phí API.
  3. **Thuật toán `Time-Anchored Reconciliation` (`FR-PASS2-02`, `ADR-03`):**
     - Tách trục thời gian thành vùng `USER_LOCKED` và vùng `AUTO`.
     - Giữ nguyên 100% chữ ở vùng `USER_LOCKED`, lưu văn bản Pass 2 tương ứng vào `pass2Alternative`.
     - Thay thế vùng `AUTO` bằng chuỗi `TimedToken` chuẩn xác của Pass 2 (độ phức tạp $O(N)$).
  4. **Diff Review Mode (`FR-PASS2-03`):** Trên iPad, thêm công tắc bật/tắt chế độ tô màu nhẹ những cụm từ Pass 2 vừa cải thiện so với Pass 1 để sinh viên lướt kiểm tra nhanh.
- **Tiêu chí hoàn thành (DoD):**
  - [ ] Test bằng file ghi âm bài giảng Tiếng Việt chêm 15 thuật ngữ Tiếng Anh/Pháp: Soniox nhận đúng $\ge 90\%$ thuật ngữ, các từ đã gắn `USER_LOCKED` được bảo toàn 100%, tổng thời gian xử lý Pass 2 cho file 90 phút < 60 giây.

---

### Phase 4 (Tuần 6 – Tuần 7): AI Tổng hợp Kiến thức 2 Tầng (Gemini Multimodal + Hybrid RAG)
**Mục tiêu:** Biến transcript + Slide + Giáo trình thành bản Study Guide học thuật có trích dẫn chống bịa đặt.
- **Công việc cụ thể:**
  1. **Pipeline Xử lý Giáo trình Tầng 2 (`Hybrid RAG`):**
     - Dùng `PyMuPDF` tách giáo trình 500–1000 trang theo cấu trúc Chương/Mục (Semantic Chunking), giữ nguyên số trang (`page_start`, `page_end`).
     - Tạo vector embedding lưu vào `pgvector` kết hợp chỉ mục toàn văn `tsvector` (BM25) trên Supabase.
     - Viết bộ truy xuất `HybridRetriever` kết hợp điểm ngữ nghĩa + từ khóa (Reciprocal Rank Fusion - RRF) lấy Top 5–8 đoạn giáo trình sát nhất với tiêu đề Slide buổi học.
  2. **Pipeline Tổng hợp Tầng 1 (`Long-Context Multimodal` + `Context Caching`):**
     - Đọc cấu hình model từ `.env`: `LLM_MODEL_DEFAULT` (`Gemini 3.8 Flash` / `Gemini 4 Hydrogen`) và `LLM_MODEL_DEEP_STUDY` (`Gemini 4 Neon`).
     - Nạp trọn **PDF Slide** (Native PDF Vision để đọc hiểu sơ đồ & công thức toán) + **Transcript Pass 2** (kèm mốc phút) + **Bookmarks/Notes** + **Top đoạn Giáo trình từ Tầng 2**.
     - Thiết kế Prompt cấu trúc chuẩn (`FR-SYNTH-02, 03`): Executive Summary, Nội dung theo từng Slide + phần giải thích mở rộng của giảng viên, Hộp lưu ý thi cử/bài tập, Glossary song ngữ, và **Grounded Citations** (`[14:22]`, `[Slide tr.8]`).
  3. **Giao diện Study Guide & Chat Q&A (`FR-SYNTH-04`):**
     - Hiển thị Markdown + công thức Toán (LaTeX/KaTeX) đẹp mắt trên iPad.
     - Chạm vào trích dẫn `[14:22]` -> mở trình phát nhảy thẳng tới đúng giây 14:22 của file ghi âm; chạm `[Slide tr.8]` -> nhảy tới đúng trang 8 của Slide PDF.
     - Khung **Chat Hỏi-Đáp** trong phạm vi bài giảng (tái sử dụng Context Cache để tiết kiệm chi phí).
- **Tiêu chí hoàn thành (DoD):**
  - [ ] Nạp 1 buổi học gồm Slide PDF có công thức Toán + Transcript 90 phút + 1 cuốn giáo trình PDF 500 trang -> AI xuất bản Study Guide trong < 60 giây, các link trích dẫn thời gian và số trang hoạt động chính xác.

---

### Phase 5 (Tuần 8): Kiểm thử Thực chiến Giảng đường, Tối ưu & Đóng gói MVP v1.0
**Mục tiêu:** Đảm bảo ứng dụng đủ bền bỉ để bạn mang đi học thật hàng ngày trên lớp.
- **Công việc cụ thể:**
  1. **Kiểm thử Sức chịu tải trên iPad M-series (Field & Stress Test):**
     - Chạy ghi âm + Live STT liên tục **3 tiếng** (đo mức tiêu thụ pin $\le 15\%–20\%$ cho mỗi 90 phút, kiểm tra RAM không rò rỉ, tốc độ cuộn `FlashList` với 20.000 từ vẫn giữ 60/120fps).
     - Test mô phỏng sập nguồn/kill app đột ngột ở phút thứ 45 -> mở lại app khôi phục đủ file audio đến phút 45.
  2. **Kiểm thử Thực tế Giảng đường:** Mang iPad đi học thật ở 2–3 môn (1 môn đơn ngữ Anh/Pháp, 1 môn Việt chêm thuật ngữ Anh), tinh chỉnh ngưỡng `Silero VAD` và `AGC` cho âm thanh phòng học vang.
  3. **Hoàn thiện UX & Chuẩn bị Lộ trình v1.1 / v2.0:**
     - Rà soát bảo mật (Zero Client Secrets, kiểm tra lại RLS trên Supabase).
     - Bổ sung tính năng Export Markdown/PDF (v1.1) và ghi chú sẵn điểm mở rộng sang **Apple Developer TestFlight (\$99/năm)** + **Redis/ARQ Queue** khi chia sẻ cho nhóm Beta 100 bạn sinh viên (v2.0).
- **Tiêu chí hoàn thành (DoD):**
  - [ ] Đạt 100% tiêu chí `MUST` trong tài liệu [01-requirements-specification.md](./01-requirements-specification.md) và vượt qua bài test ghi âm 3 tiếng trên iPad thật với 0% mất dữ liệu.

---

## 5. Chiến lược Kiểm thử (Testing & Verification Strategy)

| Cấp độ | Phạm vi kiểm thử | Công cụ / Cách thực hiện |
| :--- | :--- | :--- |
| **Unit Test (Backend)** | Thuật toán `Time-Anchored Reconciliation` (các ca giao nhau phức tạp của `USER_LOCKED`), chuẩn hóa Unicode `NFC`, Semantic Chunking PDF, RRF Hybrid Search. | `pytest` chạy tự động qua GitHub Actions mỗi khi push code. |
| **Integration Test** | Presigned URL Cloudflare R2, luồng gọi `GroqAdapter` / `SonioxAdapter` (dùng mock fixture và test thật với file audio mẫu 30 giây), xác thực JWT & RLS của Supabase. | `pytest` + `httpx.AsyncClient` + Supabase test user. |
| **Device & Field Test (iPad)** | Hiệu năng `whisper.rn` trên CoreML/ANE, mức hao pin 90 phút, ghi âm nền khi khóa máy/Split View, độ trễ Live STT, và khả năng nối lại upload khi rớt Wi-Fi. | Chạy trực tiếp trên iPad chip M-series thật (cài qua SideStore). |

---

## 6. Quản trị Rủi ro Kỹ thuật & Kế hoạch Dự phòng (Risk Mitigation)

| Rủi ro tiềm ẩn | Mức độ | Cách phòng tránh & Phương án dự phòng |
| :--- | :---: | :--- |
| **1. Chứng chỉ miễn phí SideStore hết hạn sau 7 ngày** | Trung bình | Cấu hình **SideStore auto-refresh** qua Wi-Fi/VPN ngay trên iPad. Khi đã dùng ổn định hằng ngày hoặc muốn mời bạn bè test, nâng cấp lên Apple Developer Program (\$99/năm) để phát hành qua TestFlight (hạn 90 ngày). |
| **2. Build `whisper.rn` + CoreML gặp lỗi biên dịch trên GitHub Actions** | Cao | Tách riêng Phase 0 để giải quyết dứt điểm pipeline build `.ipa` trước khi viết bất kỳ tính năng UI nào; ghim cứng phiên bản Expo SDK và `whisper.rn` ổn định đã được cộng đồng xác nhận. |
| **3. Whisper Local bị "ảo giác" lặp chữ khi giảng viên im lặng** | Cao | Bắt buộc đặt **Silero VAD** đứng chắn trước `whisper.rn` và cấu hình tham số chống lặp (`no_speech_threshold`, `compression_ratio_threshold`). |
| **4. Vượt ngân sách API Cloud (Pass 2 / Gemini)** | Thấp | Đặt Hard Cap / Budget Alert trên Google Cloud Prepay (ưu tiên dùng hết credit tháng từ Google AI Pro), Groq và Soniox; cho phép người dùng bật tùy chọn chạy Pass 2 hoàn toàn Local trên iPad M-series khi không cần gửi Cloud. |
| **5. Wi-Fi giảng đường yếu/rớt giữa chừng khi upload file 40MB** | Trung bình | Áp dụng thiết kế **Offline-First** (lưu bền vững trong `expo-sqlite` + bộ nhớ máy trước), upload trực tiếp lên R2 theo cơ chế Resumable/Retry tự động khi về nhà có Wi-Fi mạnh. |

---

## 7. Bước Tiếp theo Ngay Lúc Này (Immediate Next Actions)

Để bắt đầu triển khai **Phase 0**, bạn có thể chọn một trong hai hướng sau:
1. **Khởi tạo bộ khung Monorepo ngay lập tức** (`apps/mobile`, `apps/api`, `packages/shared-schemas`, `.env.example`, và file workflow GitHub Actions build iOS Dev Client).
2. **Thiết kế chi tiết Schema Database (SQL + Drizzle) & Wireframe màn hình iPad** trước khi sinh mã nguồn.
