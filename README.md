# LectureSync AI

**LectureSync AI** là ứng dụng ghi âm bài giảng, nhận diện giọng nói trực tiếp theo phong cách *Spotify Lyrics* và tổng hợp kiến thức học thuật dành cho **iPadOS (Apple Silicon M-series)**, hỗ trợ đa ngôn ngữ (Tiếng Việt, Tiếng Anh, Tiếng Pháp và trộn ngôn ngữ Việt–Anh/Pháp).

## Tính năng cốt lõi
- **Ghi âm nền bền bỉ & Offline-first:** Ghi âm bài giảng dài 1–4 giờ dưới định dạng `.m4a` nhẹ, chạy nền khi khóa màn hình hoặc mở Split View cùng GoodNotes/PDF Viewer, lưu cục bộ trên `expo-sqlite`.
- **Nhận diện giọng nói 2 lớp (Two-Pass ASR):**
  - *Pass 1 (Local trên iPad):* Chạy trực tiếp trên Apple Neural Engine (`whisper.rn` + CoreML) miễn phí, hiển thị chữ chạy trực tiếp kèm mốc thời gian từng từ và Tap-to-Seek.
  - *Pass 2 (Cloud hậu kiểm):* Định tuyến linh hoạt giữa Groq (đơn ngữ) và Soniox (trộn ngôn ngữ Việt–Anh/Pháp), hợp nhất theo trục thời gian mà vẫn giữ nguyên 100% các từ người dùng đã chỉnh sửa (`USER_LOCKED`).
- **Tổng hợp bài giảng học thuật:** Kết hợp transcript, slide PDF và giáo trình để tạo Study Guide kèm trích dẫn mốc thời gian và trang tài liệu.

## Cấu trúc dự án
- `apps/mobile`: Ứng dụng iPadOS & bản Web thử nghiệm (React Native + Expo SDK + TypeScript).
- `apps/api`: Backend API xử lý Presigned Upload (Cloudflare R2), Pass 2 ASR và AI Synthesis (Python 3.12+ + FastAPI).
- `packages/shared-schemas`: Kiểu dữ liệu và JSON Schema dùng chung giữa Mobile và Backend.

---

## Hướng dẫn cài đặt & chạy

### Yêu cầu môi trường
- **Node.js** 20+ và `npm`
- **Python** 3.12+ và **`uv`**
- **Git** (bật hook kiểm tra secret trước khi commit):
  ```powershell
  git config core.hooksPath .githooks
  ```

### 1. Thiết lập biến môi trường
Sao chép file mẫu và điền thông tin kết nối cục bộ (không commit file `.env`):
```powershell
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/mobile/.env.example apps/mobile/.env
```

Nếu dùng Supabase, chạy file migration [0001_initial_schema.sql](./apps/api/supabase/migrations/0001_initial_schema.sql) trong **Supabase SQL Editor**.

### 2. Chạy Backend (`apps/api`)
```powershell
uv sync --directory apps/api --extra dev
uv run --directory apps/api uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
- Swagger API Docs: `http://localhost:8000/docs`
- Health check: `GET http://localhost:8000/api/v1/health`
- Chạy kiểm thử & lint:
  ```powershell
  uv run --directory apps/api ruff check .
  uv run --directory apps/api pytest -v
  ```

### 3. Chạy ứng dụng Mobile / Web (`apps/mobile`)
```powershell
Set-Location apps/mobile
npm install
```
- **Chạy thử nhanh trên trình duyệt (Web companion):**
  ```powershell
  npm run web
  ```
- **Chạy trên iPad thật với Fast Refresh qua Wi-Fi:**
  1. Vào tab **Actions** trên GitHub → chạy workflow **Build iOS Dev Client (.ipa for SideStore)** → tải file `.ipa` về cài lên iPad qua **SideStore**.
  2. Khởi chạy Metro Dev Server trên máy tính (cùng mạng Wi-Fi với iPad):
     ```powershell
     npm run start:dev
     ```
  3. Mở ứng dụng **LectureSync AI** trên iPad và kết nối tới Metro server.
