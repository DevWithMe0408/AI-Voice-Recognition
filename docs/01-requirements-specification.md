# 01. Đặc tả Yêu cầu Phần mềm (Software Requirements Specification - SRS)

**Tên dự án (tạm gọi):** LectureSync AI — Ứng dụng Ghi âm, Nhận diện Giọng nói 2 Lớp & Tổng hợp Bài giảng trên iPadOS  
**Phiên bản tài liệu:** 1.0  
**Định hướng chiến lược:** Tối ưu trải nghiệm cá nhân ở bản MVP (v1.0), nhưng thiết kế kiến trúc chuẩn Multi-tenant & Đa ngôn ngữ để sẵn sàng mở rộng thành sản phẩm thương mại (SaaS v2.0).

---

## 1. Bối cảnh, Mục tiêu & Ràng buộc Thực tế

### 1.1. Bài toán thực tế cần giải quyết
Sinh viên đại học — đặc biệt là sinh viên học chương trình quốc tế hoặc đi du học bằng ngoại ngữ thứ 2, thứ 3 — thường gặp 4 rào cản lớn trên giảng đường:
1. **Không bắt kịp tốc độ nói và ngữ điệu (accent) của giảng viên:** Khi vướng một từ chuyên ngành không nghe ra, sinh viên dễ bị "đứng hình" vài giây và bỏ lỡ luôn cả đoạn giải thích quan trọng ngay sau đó.
2. **Hiện tượng trộn ngôn ngữ (Code-switching) & Thuật ngữ chuyên ngành:** Giảng viên tại Việt Nam thường giảng bằng Tiếng Việt nhưng chêm liên tục thuật ngữ Tiếng Anh/Pháp (*ví dụ: "Hôm nay ta xét eigenvalue của ma trận này trong bài toán PCA..."*), khiến các công cụ chuyển giọng nói thông thường phiên âm sai hoàn toàn.
3. **Nhận diện trực tiếp (Real-time) luôn có sai số:** Trong môi trường phòng học rộng, tiếng vang (reverb) và khoảng cách xa micro của iPad khiến việc nhận diện tức thời khó đạt 100% chính xác nếu không có bước hậu kiểm (post-processing).
4. **Kiến thức nằm rời rạc ở nhiều nguồn:** Slide trên lớp thường chỉ gạch đầu dòng ngắn gọn, giáo trình (Textbook) thì quá dài (500–1.000 trang), trong khi những lời giải thích sâu sắc nhất hoặc gợi ý đề thi lại nằm ở lời nói miệng của giảng viên.

### 1.2. Các Ràng buộc Cứng của Dự án (Project Constraints)
Mọi thiết kế và lựa chọn công nghệ ở tài liệu tiếp theo bắt buộc phải thỏa mãn 4 ràng buộc thực tế sau:
- **Ràng buộc Môi trường Phát triển (`C-01`):** Lập trình viên phát triển trên **máy tính Windows** (không có máy Mac vật lý để chạy Xcode cục bộ).
- **Ràng buộc Thiết bị Đích (`C-02`):** Thiết bị sử dụng chính là **iPad trang bị chip Apple Silicon dòng M (M1/M2/M3/M4)** — có RAM lớn (8GB+) và nhân xử lý AI chuyên dụng (Apple Neural Engine - ANE) rất mạnh, thường được dùng ở chế độ màn hình ngang (Landscape) hoặc chia đôi màn hình (**Split View / Stage Manager**) cùng ứng dụng xem Slide/GoodNotes.
- **Ràng buộc Đa ngôn ngữ (`C-03`):**
  - *Giai đoạn đầu:* Hỗ trợ tốt **Tiếng Việt (`vi`)**, **Tiếng Anh (`en`)**, **Tiếng Pháp (`fr`)**, bao gồm cả trường hợp nói trộn ngôn ngữ (**Code-switching** Việt–Anh hoặc Việt–Pháp).
  - *Tương lai mở rộng:* Hỗ trợ **Tiếng Trung (`zh`)**, **Tiếng Nhật (`ja`)**, **Tiếng Hàn (`ko`)**. *(Hệ quả kiến trúc: Cấu trúc dữ liệu từ/câu tuyệt đối không được phụ thuộc vào việc cắt chuỗi theo dấu cách `space`, vì Tiếng Trung và Tiếng Nhật không có dấu cách giữa các từ).*
- **Ràng buộc Kinh tế & Mở rộng (`C-04`):** Chi phí vận hành cho nhu cầu cá nhân ở MVP phải cực thấp, đồng thời đơn giá trên mỗi người dùng (Unit Cost) phải đủ rẻ để khi mở rộng cho hàng nghìn sinh viên không bị lỗ vốn vì chi phí gọi API AI.

---

## 2. Hành trình Người dùng Chuẩn (Core User Journeys)

```mermaid
flowchart LR
    subgraph Pre["1. Trước giờ học"]
        A1["Tạo buổi học theo Môn"] --> A2["Chọn Ngôn ngữ (VD: Anh / Pháp / Việt+Anh)"]
        A2 --> A3["Đính kèm Slide buổi học (Tùy chọn nhưng khuyến khích)"]
    end

    subgraph During["2. Trong giờ học (Live)"]
        B1["Bấm Bắt đầu: Thu âm gốc + Chạy chữ kiểu Spotify"] --> B2["Nghe & theo dõi chữ chạy trực tiếp"]
        B2 --> B3["Chạm từ bị sai để sửa nhanh hoặc Bấm nút Đánh dấu mốc quan trọng"]
    end

    subgraph Post["3. Ngay sau giờ học (Pass 2)"]
        C1["Bấm Kết thúc buổi học"] --> C2["AI phân tích lại toàn bộ file ghi âm + đối chiếu từ vựng Slide"]
        C2 --> C3["Hợp nhất thông minh: Giữ nguyên từ sinh viên đã sửa + Nâng cấp đoạn sai"]
    end

    subgraph Study["4. Ôn tập & Tổng hợp (Synthesis)"]
        D1["Bổ sung Lecture Note / Chương Giáo trình (nếu cần)"] --> D2["AI tổng hợp bài giảng có trích dẫn Slide & Mốc thời gian"]
        D2 --> D3["Nghe lại đoạn ghi âm bất kỳ bằng cách chạm vào câu tương ứng"]
    end

    Pre --> During --> Post --> Study
```

---

## 3. Đặc tả Yêu cầu Chức năng (Functional Requirements)

Độ ưu tiên được phân loại theo chuẩn **MoSCoW**:
- **MUST (MVP v1.0):** Bắt buộc phải có để giải quyết trọn vẹn bài toán cốt lõi cho chính bạn sử dụng đi học hàng ngày.
- **SHOULD (v1.1):** Nâng cao đáng kể trải nghiệm học tập, bổ sung ngay sau khi luồng chính chạy mượt.
- **COULD (v2.0 - Multi-user/SaaS):** Phục vụ thương mại hóa cho cộng đồng sinh viên rộng rãi.

### Phân hệ 1: Quản lý Môn học & Ngữ cảnh Đầu vào (`FR-COURSE`)
| Mã YC | Mô tả yêu cầu chi tiết | Ưu tiên |
| :--- | :--- | :---: |
| **FR-COURSE-01** | Cho phép tổ chức dữ liệu theo cấu trúc phân cấp: **Học kỳ / Thư mục -> Môn học (Course) -> Buổi học (Lecture Session)**. | MUST |
| **FR-COURSE-02** | Ở cấp độ **Môn học**, cho phép cấu hình ngôn ngữ mặc định (ví dụ: *Tiếng Pháp*, *Tiếng Anh*, hoặc *Tiếng Việt + Thuật ngữ Tiếng Anh*) và tải lên tài liệu dùng chung cả kỳ (Syllabus, Giáo trình PDF). | MUST |
| **FR-COURSE-03** | Ở cấp độ **Buổi học**, cho phép đính kèm Slide bài giảng (`PDF`, `PPTX` chuyển sang PDF, hoặc ảnh chụp bảng) **trước, trong hoặc sau** khi ghi âm. | MUST |
| **FR-COURSE-04** | **Vocabulary Priming (Trích xuất thuật ngữ mồi):** Nếu người dùng tải Slide lên trước khi phân tích giọng nói, hệ thống tự động quét ra danh sách từ khóa chuyên ngành, tên riêng, định lý trong Slide để bơm làm ngữ cảnh ưu tiên cho mô hình nhận diện giọng nói. | SHOULD |

### Phân hệ 2: Ghi âm Nền An toàn & Đồng bộ Âm thanh (`FR-AUDIO`)
| Mã YC | Mô tả yêu cầu chi tiết | Ưu tiên |
| :--- | :--- | :---: |
| **FR-AUDIO-01** | Ghi âm liên tục toàn bộ buổi học kéo dài từ **1 đến 4 giờ** dưới định dạng nén tối ưu cho giọng nói (`AAC/.m4a` hoặc `Opus`, 16kHz–24kHz mono, 32–48 kbps, dung lượng chỉ ~15–25 MB/giờ). | MUST |
| **FR-AUDIO-02** | **Chạy nền bền bỉ trên iPadOS:** Tiếp tục ghi âm và nhận diện không bị ngắt quãng khi người dùng khóa màn hình iPad, chuyển sang app khác (GoodNotes, Safari, PDF Viewer), hoặc dùng chế độ chia đôi màn hình (**Split View / Slide Over / Stage Manager**). | MUST |
| **FR-AUDIO-03** | **Cơ chế chống mất dữ liệu (Crash-safe Recording):** Ghi dữ liệu âm thanh xuống bộ nhớ cục bộ theo từng phân đoạn định kỳ (ví dụ mỗi 10–30 giây flush xuống đĩa một lần). Nếu iPad sập nguồn đột ngột hoặc app bị văng ở phút thứ 89, toàn bộ 89 phút trước đó vẫn được bảo toàn nguyên vẹn. | MUST |
| **FR-AUDIO-04** | Tự động xử lý ngắt quãng âm thanh hệ thống (cuộc gọi đến, báo thức): tạm dừng an toàn và thông báo rõ ràng để tiếp tục ghi âm ngay khi kết thúc ngắt quãng. | MUST |
| **FR-AUDIO-05** | **Tap-to-Seek Audio Playback:** Sau hoặc trong buổi học, chạm đúp (hoặc bấm icon phát) vào bất kỳ câu/từ nào trên màn hình sẽ phát lại chính xác đoạn ghi âm tại mốc thời gian của từ đó. | MUST |

### Phân hệ 3: Nhận diện Giọng nói Trực tiếp & Giao diện "Spotify Lyrics" (`FR-LIVE`)
| Mã YC | Mô tả yêu cầu chi tiết | Ưu tiên |
| :--- | :--- | :---: |
| **FR-LIVE-01** | Chuyển giọng nói thành văn bản theo thời gian thực ngay khi giảng viên đang nói, gắn kèm mốc thời gian bắt đầu và kết thúc (`startMs`, `endMs`) cho từng đơn vị từ/cụm từ. | MUST |
| **FR-LIVE-02** | **Giao diện chạy chữ kiểu Spotify Lyrics:** Làm nổi bật (highlight) câu/cụm từ đang được nói ở thời điểm hiện tại và tự động cuộn mượt màn hình theo tiến độ giọng nói. | MUST |
| **FR-LIVE-03** | **Smart Auto-Scroll Lock:** Khi sinh viên dùng tay cuộn ngược lên trên để đọc lại hoặc sửa một từ ở các câu trước, hệ thống **lập tức tạm ngưng tự động cuộn** (để màn hình không bị giật nhảy xuống dưới khi đang gõ sửa), đồng thời hiển thị nút nổi *"Quay lại trực tiếp (Live)"* để bấm nhảy về câu hiện tại bất cứ lúc nào. | MUST |
| **FR-LIVE-04** | Phân biệt trực quan giữa **chữ tạm thời (Volatile/Partial text)** khi giảng viên chưa dứt câu (in mờ/nghiêng) và **chữ đã chốt ở Pass 1 (Committed Pass-1 text)** (in rõ, sẵn sàng cho phép chạm để sửa). | MUST |

### Phân hệ 4: Chỉnh sửa Trực tiếp (Inline Edit) & Đánh dấu Nhanh (`FR-EDIT`)
| Mã YC | Mô tả yêu cầu chi tiết | Ưu tiên |
| :--- | :--- | :---: |
| **FR-EDIT-01** | Cho phép chạm vào một từ hoặc kéo chọn một cụm từ đã hiển thị trước đó để sửa lại nội dung văn bản ngay trong lúc hệ thống vẫn đang tiếp tục nghe và ghi âm câu mới ở phía dưới. | MUST |
| **FR-EDIT-02** | **Khóa bảo vệ dữ liệu người dùng (`USER_LOCKED`):** Mọi từ/cụm từ đã được người dùng chủ động chỉnh sửa sẽ được đánh dấu trạng thái `USER_LOCKED` gắn liền với khoảng thời gian âm thanh `[startMs, endMs]` tương ứng. | MUST |
| **FR-EDIT-03** | **One-Tap Quick Bookmark (Đánh dấu 1 chạm):** Cung cấp nút bấm nhanh *"Chưa nghe rõ / Cần xem lại"* hoặc *"Ý quan trọng / Thi"* ngay trên thanh công cụ. Thực tế trên lớp nhiều lúc giảng viên nói quá nhanh không kịp gõ sửa ngay, chỉ cần 1 chạm để gắn cờ mốc thời gian đó và xem lại sau giờ học. | SHOULD |
| **FR-EDIT-04** | Tự động học từ sửa lỗi trong buổi học: Nếu sinh viên sửa `"dijkstra"` thành `"Dijkstra"` ở phút thứ 5, hệ thống ghi nhận từ này vào từ điển tạm của môn học để ưu tiên nhận diện đúng ở các phút tiếp theo và ở Pass 2. | SHOULD |

### Phân hệ 5: Phân tích Lại Sau Buổi học (Pass 2) & Đối chiếu Hợp nhất (`FR-PASS2`)
| Mã YC | Mô tả yêu cầu chi tiết | Ưu tiên |
| :--- | :--- | :---: |
| **FR-PASS2-01** | Khi kết thúc buổi học, tự động gửi file ghi âm gốc qua quy trình phân tích lần 2 (sử dụng mô hình nhận diện lớn có độ chính xác cao hơn Pass 1, kết hợp danh sách thuật ngữ chuyên ngành từ môn học/slide). | MUST |
| **FR-PASS2-02** | **Thuật toán Đối chiếu & Hợp nhất theo Thời gian (Time-Aligned Diff & Merge):** So khớp kết quả Pass 2 với bản nháp Pass 1 dựa trên trục thời gian âm thanh: <br>1. Các đoạn có cờ `USER_LOCKED`: **Giữ nguyên 100% văn bản người dùng đã sửa** (nhưng lưu ngầm gợi ý của Pass 2 nếu khác biệt để người dùng có thể tra cứu). <br>2. Các đoạn `AUTO` chưa sửa tay: Tự động thay thế bằng kết quả chính xác hơn của Pass 2. | MUST |
| **FR-PASS2-03** | **Chế độ Xem Thay đổi (Diff Review Mode):** Cho phép bật/tắt chế độ tô màu nhẹ những chỗ Pass 2 vừa tự động sửa so với Pass 1 để sinh viên lướt kiểm tra nhanh các thuật ngữ quan trọng nếu muốn. | SHOULD |
| **FR-PASS2-04** | Phân tách người nói (Speaker Diarization): Phân biệt giọng giảng viên chính với câu hỏi phát biểu của sinh viên khác trong lớp. | COULD |

### Phân hệ 6: Tổng hợp Kiến thức bằng AI kèm Ngữ cảnh Môn học (`FR-SYNTH`)
| Mã YC | Mô tả yêu cầu chi tiết | Ưu tiên |
| :--- | :--- | :---: |
| **FR-SYNTH-01** | Nhận đầu vào gồm: **Transcript hoàn chỉnh sau Pass 2** + **Slide buổi học** + **Lecture Notes cá nhân** + **Các phần liên quan trong Giáo trình** để tạo bản Tổng hợp Kiến thức (Study Guide) có cấu trúc rõ ràng. | MUST |
| **FR-SYNTH-02** | **Cấu trúc Bản tổng hợp Học thuật chuyên biệt cho Sinh viên:** <br>- Tóm tắt cốt lõi buổi học (Executive Summary). <br>- Nội dung chi tiết chia theo từng chủ đề/mục của Slide, bổ sung phần giải thích sâu bằng lời của giảng viên mà trên Slide không viết. <br>- Hộp thông tin **"Giảng viên nhấn mạnh / Lưu ý bài tập & thi cử"** (nếu trong bài giảng có nhắc). <br>- Bảng giải thích **Thuật ngữ chuyên ngành (Glossary)** (hỗ trợ giải thích song ngữ, ví dụ bài giảng Tiếng Pháp/Anh giải thích nghĩa chuyên ngành kèm Tiếng Việt cho du học sinh dễ hiểu sâu). | MUST |
| **FR-SYNTH-03** | **Trích dẫn Nguồn Chống Bịa đặt (Grounded Citations):** Mọi ý quan trọng trong bản tổng hợp phải gắn kèm trích dẫn bấm được về mốc thời gian bài giảng (ví dụ `[14:22]`) hoặc trang tài liệu (ví dụ `[Slide tr.8]`). Nếu một khái niệm có trong Slide nhưng giảng viên chưa kịp giảng trên lớp (hoặc ngược lại), AI phải ghi chú rõ ràng. | MUST |
| **FR-SYNTH-04** | **Chat Hỏi - Đáp trong phạm vi bài giảng/môn học:** Cho phép sinh viên đặt câu hỏi thêm (ví dụ: *"Giải thích lại ví dụ của thầy ở phút 40 bằng ngôn ngữ dễ hiểu hơn"*). | SHOULD |
| **FR-SYNTH-05** | Xuất bản ghi chép và bản tổng hợp ra định dạng `Markdown`, `PDF` (để mở tiếp trong GoodNotes/Notion/Obsidian), và tự tạo bộ Flashcards ôn thi (Anki/Quiz). | COULD |

### Phân hệ 7: Quản lý Tài khoản, Đồng bộ & Đa người dùng (`FR-PLATFORM`)
| Mã YC | Mô tả yêu cầu chi tiết | Ưu tiên |
| :--- | :--- | :---: |
| **FR-PLAT-01** | Thiết kế cơ sở dữ liệu ngay từ đầu có trường định danh `user_id` và phân tách dữ liệu độc lập cho từng tài khoản (Multi-tenant schema), dù ở bản MVP chỉ có 1 người dùng là bạn. | MUST |
| **FR-PLAT-02** | **Offline-First Sync:** Toàn bộ việc ghi âm, chạy chữ Pass 1 (nếu dùng mô hình trên máy) và sửa từ trực tiếp hoạt động 100% không cần Internet. Khi có Wi-Fi ổn định mới đồng bộ lên Backend để chạy Pass 2 và AI Tổng hợp. | MUST |
| **FR-PLAT-03** | Quản lý hạn mức sử dụng (Usage Quota: số phút âm thanh/tháng, số token AI/tháng) và tích hợp cổng thanh toán / gói đăng ký sinh viên khi mở rộng thương mại hóa. | COULD |

---

## 4. Đặc tả Yêu cầu Phi Chức năng (Non-Functional Requirements - NFR)

1. **Hiệu năng & Độ trễ (`NFR-PERF`):**
   - Độ trễ hiển thị chữ tạm thời (Live STT latency) từ lúc giảng viên phát âm đến lúc hiện chữ trên màn hình iPad: **$\le 2.0$ giây** (lý tưởng $0.8\text{s} - 1.5\text{s}$).
   - Thao tác chạm sửa từ trên giao diện không gây giật khung hình (duy trì 60fps/120fps ProMotion trên iPad kể cả khi danh sách transcript dài tới 15.000–20.000 từ sau 2 giờ học — bắt buộc dùng cơ chế **Virtualized List**).
   - Thời gian hoàn tất xử lý Pass 2 + Tổng hợp AI cho 1 buổi học 90 phút (sau khi upload xong): **$\le 2$ phút**.
2. **Tiêu thụ Pin & Nhiệt độ trên iPad M-series (`NFR-BATTERY`):**
   - Một ca học 90 phút bật ghi âm + Live STT liên tục không được tiêu tốn quá **15% – 20% pin** của iPad và không gây nóng máy bất thường (bắt buộc đẩy tác vụ AI cục bộ sang nhân Neural Engine thay vì đốt CPU).
3. **Khả năng Tương thích Đa ngôn ngữ & Chữ viết (`NFR-I18N`):**
   - Lưu trữ văn bản chuẩn Unicode `UTF-8` chuẩn hóa `NFC` (tránh lỗi tách dấu Tiếng Việt và Tiếng Pháp khi chuyển đổi giữa hệ điều hành Apple và Backend).
   - Đơn vị Token trong cơ sở dữ liệu lưu theo **mốc thời gian và mảng đối tượng độc lập**, hỗ trợ hiển thị liền mạch cả ngôn ngữ có dấu cách (`vi`, `en`, `fr`, `ko`) lẫn ngôn ngữ viết liền không dấu cách (`zh`, `ja`).
4. **Độ tin cậy & An toàn Dữ liệu (`NFR-RELIABILITY`):**
   - Tỷ lệ mất file ghi âm do lỗi phần mềm hoặc mất mạng: **0%**. File âm thanh gốc chỉ được phép xóa khỏi bộ nhớ tạm khi đã lưu bền vững và xác nhận checksum thành công.
   - Upload file lớn (20–60 MB) sử dụng cơ chế **Chunked / Resumable Upload** để tự động nối lại nếu mạng Wi-Fi trường đại học bị rớt giữa chừng.
5. **Bảo mật & Quyền riêng tư (`NFR-SECURITY`):**
   - Toàn bộ khóa bí mật của các dịch vụ AI / Cloud Storage nằm tuyệt đối trên Backend Server; ứng dụng iPad chỉ giao tiếp qua HTTPS/TLS 1.3 kèm JWT Token ngắn hạn.
   - File ghi âm và tài liệu môn học được lưu trữ ở chế độ riêng tư (Private Bucket), chỉ truy cập được qua Presigned URL có thời hạn ngắn.

---

## 5. Ma trận Xử lý Các Tình huống Khó Thực tế (Edge Cases)

| Tình huống thực tế trên giảng đường | Cách hệ thống phải xử lý |
| :--- | :--- |
| **1. Sinh viên đang gõ sửa 1 từ ở câu vừa nói cách đây 3 giây thì Pass 1 cập nhật lại câu đó** | Chỉ cho phép chạm sửa các đoạn đã chuyển sang trạng thái `Committed` (cách thời điểm nói hiện tại khoảng 2–3 giây), hoặc ngay khi người dùng chạm vào một từ thì lập tức tách đoạn đó ra khỏi vùng `Volatile` để không xảy ra xung đột con trỏ gõ phím. |
| **2. Phòng học giảng đường lớn, giảng viên đứng xa 5–10m khiến âm lượng nhỏ** | Trong luồng tiền xử lý âm thanh (Audio Pre-processing), áp dụng bộ lọc khuếch đại tự động (**AGC - Automatic Gain Control**) và lọc nhiễu tần số thấp (tiếng quạt, điều hòa) trước khi đưa vào mô hình nhận diện, đồng thời sử dụng **VAD (Voice Activity Detection)** để bỏ qua các khoảng lặng dài khi giảng viên viết bảng (tránh lỗi mô hình Whisper tự lặp chữ vô nghĩa khi gặp khoảng lặng!). |
| **3. Giảng viên giảng bài bằng Tiếng Việt nhưng dùng 20–30% từ chuyên ngành Tiếng Anh/Pháp** | Cấu hình chế độ nhận diện đa ngữ / Code-switching kết hợp nạp trước danh sách từ khóa chuyên ngành từ Slide buổi học để mô hình không cố ép phát âm từ ngoại ngữ thành từ Tiếng Việt vô nghĩa. |
| **4. Buổi học có nhiều công thức Toán / Hóa / Code trên Slide mà giảng viên chỉ nói "như công thức trên bảng"** | Khi xử lý file PDF Slide ở bước tổng hợp, sử dụng mô hình **Multimodal Vision-Language** (đọc trang Slide dưới dạng hình ảnh/cấu trúc trực quan thay vì chỉ rút trích chữ thuần túy bị vỡ công thức) để AI hiểu trọn vẹn công thức/sơ đồ mà giảng viên đang chỉ vào. |
