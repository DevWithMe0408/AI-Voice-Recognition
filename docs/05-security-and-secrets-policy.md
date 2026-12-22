# 05. Chính sách Bảo mật, Quản lý Secret & Quyền riêng tư Dữ liệu

**Mục tiêu:** Đảm bảo tỷ lệ lộ API key / credential lên Git là **0%**, cô lập tuyệt đối dữ liệu người dùng (Multi-tenant RLS), và bảo vệ file ghi âm/tài liệu học tập riêng tư.

---

## 1. Ma trận Phân loại Biến Môi trường (Zero Client Secrets)

| Nhóm | Nơi lưu | Ví dụ biến | Quy tắc bắt buộc |
| :--- | :--- | :--- | :--- |
| **Server-Only Secrets** | `apps/api/.env` (untracked) & Production Secret Manager | `GEMINI_API_KEY`, `GROQ_API_KEY`, `SONIOX_API_KEY`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL` | **TUYỆT ĐỐI KHÔNG** đưa vào `apps/mobile`, không gắn tiền tố `EXPO_PUBLIC_`, không log ra stdout, không commit lên Git. |
| **Public Client Config** | `apps/mobile/.env` (untracked) & GitHub Actions `vars` | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_API_BASE_URL` | Chỉ chứa endpoint và Supabase `anon` key (an toàn vì bị khóa chặt bởi PostgreSQL RLS). |
| **Non-Secret Model Config** | `apps/api/.env` + `.env.example` | `LLM_MODEL_DEFAULT`, `LLM_MODEL_DEEP_STUDY`, `LLM_MODEL_LITE`, `GROQ_ASR_MODEL`, `SONIOX_ASR_MODEL` | Không hardcode trong mã nguồn; cho phép đổi model qua `.env` mà không sửa code. |

---

## 2. Cơ chế Bảo vệ 4 Lớp Chống Lộ Secret lên Git

1. **Lớp 1 — Root `.gitignore`:**
   - Chặn toàn bộ `.env`, `.env.*` ở mọi cấp thư mục (chỉ cho phép `.env.example`, `.env.sample`, `.env.template`).
   - Chặn toàn bộ file chứng chỉ/ký (`*.pem`, `*.key`, `*.p8`, `*.p12`, `*.cer`, `*.crt`, `*.jks`, `*.keystore`, `*.mobileprovision`), file credential (`*credentials*.json`, `*service-account*.json`, `google-services.json`, `GoogleService-Info.plist`), và dữ liệu riêng tư (`*.db`, `*.sqlite*`, `*.m4a`, `*.wav`, `*.mp3`, `*.opus`, `*.gguf`, `*.bin`, `*.mlmodelc/`).
2. **Lớp 2 — Local Git Pre-commit Hook ([.githooks/pre-commit](../.githooks/pre-commit)):**
   - Khi clone repo trên bất kỳ máy mới nào, chạy 1 lần:
     ```powershell
     git config core.hooksPath .githooks
     ```
   - Hook tự động từ chối commit nếu phát hiện file cấm, pattern API key/JWT/Private Key, hoặc biến `EXPO_PUBLIC_*` mang tên bí mật trong `apps/mobile`.
   - **Cấm tuyệt đối** dùng `git commit --no-verify`.
3. **Lớp 3 — CI Secret Scanning ([.github/workflows/secret-scan.yml](../.github/workflows/secret-scan.yml)):**
   - Tự động chạy **Gitleaks** (`.gitleaks.toml`) trên toàn bộ lịch sử commit ở mọi `push` và `pull_request` + kiểm tra không có file `.env` thật nào bị track.
4. **Lớp 4 — GitHub Native Push Protection (bật trên GitHub Web):**
   - Vào **Settings -> Code security -> Secret scanning** và bật **Push protection** để chặn ngay từ server GitHub.

---

## 3. Bảo mật Tầng Cơ sở Dữ liệu & Lưu trữ

- **Supabase Row-Level Security (RLS):**
  - Mọi bảng trong `public.*` phải bật `ENABLE ROW LEVEL SECURITY` và có policy `FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)`.
  - Backend ưu tiên xác thực JWT của user (`app/core/security.py`) và truyền `user_id` nhất quán; chỉ dùng `SUPABASE_SERVICE_ROLE_KEY` cho các background worker nội bộ sau khi đã xác minh quyền sở hữu `user_id`.
- **Cloudflare R2 Private Bucket:**
  - Bucket luôn ở chế độ **Private** (tắt Public Access / r2.dev domain).
  - Mọi key đều có tiền tố `{user_id}/{course_id}/...` và tên file đi qua `sanitize_filename()` để chống path traversal (`../`).
  - App iPad chỉ nhận **Presigned PUT/GET URL ngắn hạn** (mặc định 10 phút — `R2_PRESIGN_EXPIRES_SECONDS=600`).

---

## 4. Quy trình Ứng phó Khi Nghi ngờ Lộ Secret

Nếu một key thật vô tình xuất hiện trong commit, log hoặc chat:

1. **Thu hồi ngay lập tức (Revoke)** key đó trên dashboard nhà cung cấp (Google AI Studio / Groq / Soniox / Supabase / Cloudflare R2).
2. **Tạo key mới (Rotate)** và cập nhật vào `.env` cục bộ / Secret Manager (không commit).
3. **Xóa sạch lịch sử Git** bằng `git filter-repo` (nếu đã lỡ commit), sau đó force-push và yêu cầu GitHub dọn cache nếu cần.
4. **Kiểm tra hóa đơn / usage log** của nhà cung cấp trong 24 giờ để phát hiện truy cập trái phép.
