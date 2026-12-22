# 02. Phân tích, So sánh & Quyết định Lựa chọn Công nghệ (Technology Evaluation & ADR)

Tài liệu này được viết dưới dạng **Architecture Decision Records (ADR)** kết hợp giải thích nền tảng AI dành cho sinh viên Công nghệ Phần mềm. Mục tiêu là giúp bạn hiểu thấu đáo **"Có những lựa chọn nào? Bản chất chúng hoạt động ra sao? Tại sao chọn cái này mà bỏ cái kia? Cái giá phải trả (trade-off) là gì?"** trước khi bắt tay vào thiết kế chi tiết và viết code.

---

## Phần 0. Nền tảng Kiến thức AI Cốt lõi cho Kỹ sư Phần mềm

Nếu bạn đã quen làm Web/App truyền thống (CRUD, REST API, SQL), việc tích hợp AI thực chất là bổ sung thêm **các bộ xử lý xác suất (probabilistic pipelines)**. Dưới đây là 5 khái niệm cốt lõi bạn cần nắm cho dự án này:

1. **Streaming ASR vs. Batch ASR (Nhận diện giọng nói Trực tiếp vs. Hậu kiểm):**
   - **Streaming ASR (Pass 1):** Cắt luồng âm thanh thành các lát rất nhỏ (0.5 – 2 giây) để đoán chữ ngay lập tức. Vì không biết người nói sắp nói gì ở cuối câu (thiếu ngữ cảnh tương lai), độ chính xác luôn thấp hơn.
   - **Batch ASR (Pass 2):** Đọc toàn bộ câu/đoạn dài hoàn chỉnh nên hiểu rõ ngữ cảnh trước–sau, nhờ đó sửa được các từ đồng âm hoặc từ chuyên ngành bị nghe nhầm ở Pass 1.
2. **VAD (Voice Activity Detection — Phát hiện tiếng người nói):**
   - Một mô hình siêu nhẹ đứng chắn trước mô hình nhận diện giọng nói để lọc bỏ các khoảng im lặng (lúc giảng viên viết bảng, nghỉ giải lao).
   - *Tại sao bắt buộc phải có VAD?* Các mô hình họ Whisper có một tật xấu nổi tiếng: nếu đưa một đoạn ghi âm chỉ toàn tiếng quạt trần hoặc sự im lặng vào, nó sẽ tự "ảo giác" (hallucinate) ra các câu vô nghĩa lặp đi lặp lại (như *"Hãy đăng ký kênh..."*, *"Thank you for watching"*). VAD chặn đứng lỗi này ngay từ cửa ngõ.
3. **Word-Level Timestamps (Mốc thời gian từng từ):**
   - Thay vì chỉ trả về cả đoạn chữ dài, mô hình phân tích ma trận chú ý chéo (Cross-Attention) giữa khung âm thanh và ký tự để trả về `{ text: "Eigenvalue", startMs: 12400, endMs: 13150 }`. Đây là nền tảng để làm hiệu ứng chữ chạy như Spotify và bấm vào chữ để nghe lại đúng giây đó.
4. **Apple Neural Engine (ANE) & CoreML trên iPad chip M-series:**
   - iPad chip M1/M2/M3/M4 không chỉ có CPU và GPU mà còn có **16 nhân Neural Engine** chuyên tính toán ma trận AI với hiệu suất cực cao nhưng tốn rất ít pin. Khi biên dịch mô hình AI sang định dạng **CoreML**, iPad có thể tự chạy nhận diện giọng nói hoàn toàn miễn phí ngay trên máy mà không làm nóng máy như chạy bằng CPU.
5. **Long-Context Multimodal LLM vs. RAG (Tổng hợp tài liệu):**
   - **Long-Context Multimodal:** Đưa nguyên cả file PDF Slide (dưới dạng hình ảnh trực quan để AI nhìn thấy cả biểu đồ, công thức Toán) + toàn bộ văn bản buổi học vào một lần gọi mô hình có bộ nhớ đệm lớn (1 triệu tokens). Phù hợp tuyệt đối cho **tài liệu của 1 buổi học**.
   - **RAG (Retrieval-Augmented Generation):** Băm nhỏ cuốn Giáo trình dày 800 trang thành hàng nghìn đoạn nhỏ, biến mỗi đoạn thành một mảng số thực (**Vector Embedding**) lưu vào Database. Khi cần tổng hợp buổi học về *"Quy hoạch động"*, hệ thống tìm đúng 5 trang sách nói về Quy hoạch động đưa cho AI đọc. Nhờ đó không phải nạp cả cuốn sách 800 trang gây tốn kém và nhiễu loạn.

---

## ADR-01: Công nghệ Frontend iPadOS khi Lập trình trên Máy Windows

### 1. Bối cảnh & Bài toán
Bạn cần xây dựng ứng dụng chạy mượt trên **iPad chip M-series** (hỗ trợ ghi âm chạy nền dài 3 giờ, giao diện Split View, nhúng mô hình AI chạy trên phần cứng iPad), nhưng máy tính lập trình duy nhất hiện tại của bạn là **Windows**.

### 2. Bảng So sánh Các Phương án Công nghệ

| Tiêu chí đánh giá | 1. Native (`Swift + SwiftUI`) | 2. `React Native + Expo` (TypeScript) | 3. `Flutter` (Dart) | 4. Web App (`Next.js PWA` trên Safari) |
| :--- | :--- | :--- | :--- | :--- |
| **Lập trình trên Windows** | **Không thể** (Bắt buộc phải có macOS + Xcode mới biên dịch và chạy Simulator được). | **Rất tốt** (Code 100% trên Windows, dùng Expo EAS Cloud Build trên mây để tạo file cài iPad). | **Rất tốt** (Code trên Windows, dùng Codemagic / GitHub Actions macOS trên mây để tạo file cài iPad). | **Tuyệt đối** (Không cần công cụ build của Apple, mở trình duyệt Safari là chạy). |
| **Ghi âm nền 3 giờ (Khóa màn hình / Đổi app)** | Xuất sắc (`AVAudioEngine` gốc). | **Rất tốt** (Cấu hình `UIBackgroundModes: audio` qua Expo Config Plugin). | **Rất tốt** (Qua plugin native iOS background audio). | **Kém / Rủi ro cao** (iPadOS Safari tự động ngắt luồng mic hoặc đóng tab ngầm để tiết kiệm RAM). |
| **Chạy AI trực tiếp trên chip M-series (CoreML)** | Xuất sắc (`WhisperKit` / `SpeechAnalyzer` gốc của Apple). | **Tốt** (Có sẵn thư viện `whisper.rn` đóng gói `whisper.cpp` kèm tăng tốc CoreML rất trưởng thành). | **Khá** (Dùng `sherpa_onnx`, mạnh nhưng cấu hình CoreML và word-timestamps phức tạp hơn `whisper.rn`). | **Không thể** (Trình duyệt chỉ chạy được WebAssembly/WebGPU giới hạn, không chạm tới Neural Engine và ngốn RAM). |
| **Tốc độ lặp code hàng ngày (DX trên Windows)** | Phải thuê máy Mac từ xa qua mạng (tốn \$30–\$60/tháng, độ trễ cao). | **Siêu nhanh:** Build vỏ Native (`Dev Client`) trên mây **1 lần**, sau đó sửa code trên Windows là cập nhật tức thì qua Wi-Fi lên iPad thật (< 1 giây). | Phải build lại qua Cloud mỗi khi test trên iPad thật (không đẩy bản build iOS trực tiếp qua cáp từ Windows được). | Nhanh nhất (F5 là thấy ngay). |
| **Độ phổ biến & Dễ học cho SV CNPM** | Ngôn ngữ Swift rất hay nhưng đóng khung hệ Apple. | **TypeScript + React** cực kỳ phổ biến, dùng chung tư duy cho cả Web/Mobile, cộng đồng lớn nhất. | Ngôn ngữ Dart riêng biệt, hệ thống Widget vẽ UI mượt (60/120fps) đồng nhất. | Phổ biến nhất. |

### 3. Quyết định Lựa chọn: **React Native (Expo SDK + Custom Dev Client) + TypeScript**

#### Lý do chọn (Why):
1. **Giải quyết triệt để nút thắt "Code trên Windows -> Chạy Native trên iPad":** Đây là lợi thế lớn nhất của **Expo Development Build (Dev Client)** so với Flutter khi làm việc trên Windows. Bạn chỉ cần nhờ máy chủ đám mây (Expo EAS Build miễn phí 30 lần/tháng hoặc GitHub Actions macOS miễn phí cho sinh viên) đóng gói phần lõi C++/CoreML thành 1 ứng dụng cài lên chiếc iPad M-series của bạn. Từ giây phút đó, máy Windows của bạn phát sóng qua Wi-Fi nội bộ tới iPad: bạn gõ sửa từng dòng giao diện Spotify Lyrics hay logic chỉnh sửa từ trên Windows là màn hình iPad cập nhật ngay lập tức như đang cắm vào máy Mac!
2. **Tận dụng được chip M-series qua `whisper.rn`:** Thư viện `whisper.rn` hỗ trợ sẵn biên dịch bộ mã hóa CoreML chạy trên Apple Neural Engine và trả về mốc thời gian từng từ (`tokenTimestamps`), đáp ứng trọn vẹn Pass 1 miễn phí.
3. **Chạy thử được cả bản Web trên Windows:** Nhờ kiến trúc đa nền tảng của Expo, bạn có thể mở giao diện ngay trên trình duyệt máy Windows để test luồng chỉnh sửa văn bản, đọc PDF, gọi API Backend cực nhanh mà chưa cần cầm iPad lên.

#### Đánh đổi cần chấp nhận (Trade-offs) & Cách khắc phục:
- **Trade-off 1 — Vấn đề chứng chỉ cài đặt ứng dụng lên iPad thật từ Windows:**
  - Apple kiểm soát rất chặt việc cài app ngoài App Store. Bạn sẽ có 2 lựa chọn thực tế khi bắt tay vào làm:
    - *Cách 1 (Miễn phí \$0 — Dùng cho giai đoạn phát triển ban đầu):* Dùng tài khoản Apple ID cá nhân miễn phí kết hợp công cụ **SideStore / AltStore** trên Windows để ký và cài file `.ipa` (xuất ra từ GitHub Actions macOS) vào iPad. *Nhược điểm:* Chứng chỉ miễn phí hết hạn sau mỗi 7 ngày (SideStore có thể tự gia hạn ngầm qua Wi-Fi/VPN trên iPad).
    - *Cách 2 (Chuyên nghiệp — \$99/năm khi sẵn sàng dùng lâu dài hoặc mời bạn bè test):* Đăng ký **Apple Developer Program**. Khi đó Cloud Build đẩy thẳng ứng dụng lên **TestFlight**, bạn mở app TestFlight trên iPad bấm "Cài đặt" trong 1 nốt nhạc, hạn dùng 90 ngày/bản, hoạt động 100% tính năng hệ thống và chia sẻ được cho tới 10.000 sinh viên dùng thử Beta!
- **Trade-off 2 — Hiệu năng danh sách dài:** React Native nếu dùng `ScrollView` thường để hiển thị 20.000 từ của bài giảng 2 tiếng sẽ bị giật. *Cách khắc phục:* Bắt buộc sử dụng **`FlashList` (của Shopify)** để chỉ render đúng những câu đang hiển thị trong khung nhìn màn hình iPad, đảm bảo cuộn mượt 120Hz.

---

## ADR-02: Công nghệ Nhận diện Giọng nói (ASR) — Đa Ngôn Ngữ & Code-Switching

### 1. Bối cảnh & Thách thức Ngôn ngữ
Ứng dụng cần xử lý **Tiếng Việt (`vi`), Tiếng Anh (`en`), Tiếng Pháp (`fr`)**, tương lai mở rộng sang **Tiếng Trung (`zh`), Tiếng Nhật (`ja`), Tiếng Hàn (`ko`)**, và đặc biệt phải xử lý được tình huống **Code-switching** (giảng viên nói Tiếng Việt xen lẫn thuật ngữ chuyên ngành Tiếng Anh/Pháp).

> [!IMPORTANT]
> **Phát hiện kỹ thuật cực kỳ quan trọng khi khảo sát các mô hình hiện nay:**
> Rất nhiều dịch vụ Cloud quảng cáo "Hỗ trợ Đa ngôn ngữ", nhưng thực chất chỉ hỗ trợ **Đơn ngữ có chọn trước** (bạn phải khai báo trước cả buổi nói 100% Tiếng Việt hay 100% Tiếng Anh). Ví dụ: **Deepgram Nova-3** hỗ trợ rất tốt từng ngôn ngữ `vi`, `en`, `fr`, `zh`, `ja`, `ko` khi nói riêng lẻ, nhưng chế độ tự động chuyển đổi đa ngữ (`language=multi`) của nó hiện **chưa hỗ trợ Tiếng Việt, Tiếng Trung và Tiếng Hàn**! Nếu ép dùng sai chế độ, nó sẽ phiên âm sai hoàn toàn.

### 2. Bảng So sánh Các Mô hình Nhận diện Giọng nói (Local & Cloud)

| Mô hình / Dịch vụ | Nơi chạy | Hỗ trợ `vi, en, fr, zh, ja, ko` | Xử lý Trộn ngôn ngữ (Việt + Anh/Pháp) | Word Timestamps (Cho UI Spotify) | Chi phí cho 1 giờ ghi âm | Đánh giá Phù hợp |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1. `whisper.rn` + CoreML (`small` / `large-v3-turbo`)** | **Local trên iPad M-series** | Đầy đủ cả 6 ngôn ngữ | Khá (Cần truyền thêm `prompt` từ khóa chuyên ngành để tránh dịch nhầm hoặc phiên âm hóa Việt). | **Có sẵn** | **\$0.00** (Miễn phí trọn đời, chạy Offline) | **Số 1 cho Pass 1 (Live trên lớp)** & Pass 2 tiết kiệm. |
| **2. Apple Native Speech (`SpeechAnalyzer` / `SFSpeech`)** | **Local trên iPad** | Đầy đủ cả 6 ngôn ngữ | **Kém** (Khóa cứng theo 1 `Locale` duy nhất, gặp từ ngoại ngữ rất dễ đoán bừa sang từ bản địa). | Có sẵn | **\$0.00** | Chỉ phù hợp làm phương án dự phòng đơn ngữ nhẹ máy. |
| **3. `sherpa-onnx` (`SenseVoice`)** | **Local trên iPad** | Cực mạnh `zh, ja, ko, en`, nhưng yếu hơn ở `vi, fr` | Trung bình (Tốt cho Trung–Anh, yếu cho Việt–Anh). | Phức tạp hơn | **\$0.00** | Cân nhắc bổ sung ở v2.0 riêng cho thị trường Trung/Nhật/Hàn. |
| **4. Groq Cloud (`whisper-large-v3-turbo` API)** | **Cloud (Chỉ Batch)** | Đầy đủ cả 6 ngôn ngữ | Khá tốt khi kèm danh sách từ khóa mồi từ Slide (`prompt`). | Có sẵn (`verbose_json`) | **~\$0.04 / giờ** (Siêu rẻ, nhanh gấp ~200x thực tế) | **Số 1 về Chi phí/Hiệu năng cho Pass 2** (các ca học đơn ngữ hoặc ít trộn từ). |
| **5. Soniox (v5/v6 Async & Real-time)** | **Cloud (Cả Live & Batch)** | Đầy đủ cả 6 ngôn ngữ | **Xuất sắc nhất** (Nhận diện ngôn ngữ độc lập trên từng từ, chuyển mượt giữa Tiếng Việt và thuật ngữ Anh/Pháp ngay trong 1 câu). | **Chuẩn xác từng mili-giây** mặc định trên mọi token | **~\$0.10 – \$0.12 / giờ** (Batch) | **Vũ khí tối thượng cho Pass 2** với các buổi giảng đại học Việt Nam chêm nhiều từ chuyên ngành ngoại ngữ! |
| **6. Deepgram Nova-3** | **Cloud (Cả Live & Batch)** | Đầy đủ ở chế độ **Đơn ngữ** | Tốt cho Anh–Pháp–Nhật, **Không hỗ trợ Việt/Trung/Hàn ở chế độ `multi`**. | Rất chuẩn + Có phân biệt người nói | ~\$0.26 / giờ (Batch) <br> ~\$0.46 / giờ (Live) | Tốt cho bài giảng thuần Tiếng Anh/Pháp ở nước ngoài cần Keyterm Boosting mạnh, nhưng đắt hơn Groq/Soniox. |
| **7. ElevenLabs Scribe (v3)** | **Cloud** | Xuất sắc cả 6 ngôn ngữ | **Rất xuất sắc** (Có tham số khai báo ngôn ngữ chính `vi` + ngôn ngữ phụ `en`, `fr`). | Chuẩn tới cấp ký tự & từ | ~\$0.22 – \$0.40 / giờ | Chất lượng đỉnh cao nhưng chi phí cao nhất nhóm Batch. |

### 3. Quyết định Kiến trúc: **Hybrid Two-Pass ASR qua Giao diện Đa nhà cung cấp (`ASRProvider` Adapter)**

Thay vì phụ thuộc cứng vào 1 công nghệ duy nhất, ta thiết kế theo mẫu **Strategy Pattern**:

1. **Ở Pass 1 (Nhận diện trực tiếp trong lớp học): Chọn `whisper.rn` (CoreML) chạy Local trên iPad M-series (kết hợp `Silero VAD`).**
   - *Lý do:* Chi phí bằng **\$0** dù bạn học 60 giờ hay 200 giờ mỗi tháng; hoàn toàn miễn nhiễm với tình trạng mất mạng Wi-Fi ở giảng đường; chip M-series trên iPad của bạn đủ sức chạy mô hình `whisper-small` (hoặc `large-v3-turbo` lượng tử hóa) mượt mà ở thời gian thực kèm mốc thời gian từng từ.
   - *Mẹo kỹ thuật giảm tải:* Không đóng gói file mô hình AI nặng hàng trăm MB vào bộ cài ứng dụng. Lần đầu mở app, người dùng tải file mô hình về lưu trong bộ nhớ trong của iPad.

2. **Ở Pass 2 (Phân tích hậu kiểm chất lượng cao sau buổi học): Linh hoạt định tuyến trên Backend theo tính chất môn học:**
   - **Chế độ Mặc định Siêu Tiết Kiệm (Đơn ngữ: Đi du học nghe giảng 100% Tiếng Anh / Tiếng Pháp / Tiếng Nhật...):** Gửi qua **Groq (`whisper-large-v3-turbo`)** kèm danh sách thuật ngữ trích từ Slide buổi học. Một ca học 90 phút chỉ tốn **\$0.06** và xử lý xong trong **25 giây**! *(Hoặc thậm chí cho phép người dùng chọn chạy Pass 2 Local ngay trên iPad M-series nếu đang không có mạng).*
   - **Chế độ Chuyên trị Trộn Ngôn Ngữ (Code-switching: Học tại Việt Nam, giảng viên nói Tiếng Việt chêm thuật ngữ Anh/Pháp liên tục):** Backend tự động định tuyến sang **Soniox Async API** (hoặc **ElevenLabs Scribe**). Cả buổi học 90 phút chỉ tốn khoảng **\$0.15 – \$0.18**, đổi lại bắt chuẩn từng thuật ngữ chuyên ngành xen kẽ mà không bị phiên âm méo mó!

---

## ADR-03: Thiết kế Dữ liệu Đa Ngôn Ngữ & Thuật toán Hợp nhất 2 Lớp (Diff & Merge)

### 1. Cạm bẫy Đa ngôn ngữ với Tiếng Trung & Tiếng Nhật trong tương lai
Nếu hôm nay bạn thiết kế giao diện Spotify Lyrics bằng cách lấy chuỗi văn bản cắt theo dấu cách (`text.split(" ")`), ngày mai khi hỗ trợ Tiếng Trung (`今天我们学习机器学习`) hoặc Tiếng Nhật (`今日は機械学習を学びます`), toàn bộ câu dài 40 chữ sẽ biến thành **1 cục duy nhất** vì không có dấu cách!

### 2. Quyết định Thiết kế: **Mô hình `TimedToken` Độc lập Ngôn ngữ + Hợp nhất theo Khung Thời gian**
- Dữ liệu hiển thị và chỉnh sửa được lưu dưới dạng danh sách các **`TranscriptSegment`** (tương ứng 1 câu/nhịp thở 3–8 giây), bên trong chứa mảng **`TimedToken`**:
  - Với Tiếng Việt / Anh / Pháp / Hàn: Mỗi `TimedToken` là 1 từ kèm khoảng trắng đi kèm.
  - Với Tiếng Trung / Nhật: Mỗi `TimedToken` là 1 từ vựng hoặc ký tự đã được bộ tách từ chuẩn (`Intl.Segmenter` / token của ASR) phân tách kèm `[startMs, endMs]`.
- **Thuật toán Hợp nhất Pass 1 và Pass 2 (`Time-Anchored Reconciliation`):**
  - Không so sánh chữ thuần túy từ đầu đến cuối file (dễ lệch dây chuyền nếu Pass 1 bỏ sót cả 1 câu).
  - Thay vào đó, ta **neo theo mốc thời gian âm thanh `[startMs, endMs]`**:
    1. Tách trục thời gian buổi học (ví dụ `00:00:00` -> `01:30:00`) thành các vùng **Đã khóa bởi người dùng (`USER_LOCKED`)** và các vùng **Tự động (`AUTO`)**.
    2. Tại mọi khoảng thời gian `[t1, t2]` có cờ `USER_LOCKED`: Giữ nguyên văn bản người dùng đã sửa làm chân lý (`Ground Truth`), còn chữ của Pass 2 tại đúng khoảng thời gian `[t1, t2]` đó chỉ lưu vào trường phụ `pass2Alternative` để tham khảo.
    3. Tại các khoảng thời gian `AUTO` còn lại: Thay thế hoàn toàn các token của Pass 1 bằng chuỗi token chính xác hơn của Pass 2!

> [!TIP]
> Cách thiết kế neo theo thời gian (`Time-Anchored`) này đơn giản hơn thuật toán văn bản phức tạp rất nhiều, chạy cực nhanh ($O(N)$ theo số lượng token), không bao giờ làm mất chữ người dùng đã sửa và hoạt động giống hệt nhau cho cả Tiếng Việt, Pháp, Anh lẫn Trung, Nhật, Hàn!

---

## ADR-04: Mô hình AI Tổng hợp Kiến thức & Xử lý Tài liệu Môn học (LLM + RAG)

### 1. Bảng So sánh Các Mô hình Ngôn ngữ Lớn (LLM) Phù hợp cho Học thuật *(Cập nhật 2026)*

| Mô hình | Cửa sổ Ngữ cảnh (Context Window) | Đọc trực tiếp PDF Slide (Hình vẽ + Công thức Toán) | Chất lượng Đa ngôn ngữ (`vi, en, fr, zh, ja, ko`) | Chi phí ước tính cho 1 buổi học (40k input + 4k output tokens) | Đánh giá |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Google Gemini 3.8 Flash / Gemini 4 Hydrogen** | **1.000.000 tokens** | **Xuất sắc (Native PDF Vision)** | Xuất sắc trên cả 6 ngôn ngữ | **~\$0.045 – \$0.09 / buổi** *(Giảm mạnh với Context Caching ~90% hoặc Batch API 50%; dùng được credit hàng tháng của Google AI Pro)* | **Lựa chọn Mặc định Tối ưu nhất** (Đọc công thức/sơ đồ PDF cực chuẩn, cân bằng tốt chất lượng và chi phí). |
| **2. Google Gemini 4 Neon / Carbon** | **1.000.000+ tokens** | **Đỉnh cao** (Suy luận Toán/Code/Khoa học phức tạp) | Xuất sắc | ~\$0.18 – \$0.24 / buổi | Dùng làm chế độ *"Deep Study"* cho các môn Toán cao cấp, Thuật toán, Y sinh khó. |
| **3. Google Gemini 3.5 Flash-Lite** | **1.000.000 tokens** | Tốt | Rất tốt | **~\$0.015 – \$0.02 / buổi** | Siêu tiết kiệm, phù hợp khi mở rộng gói miễn phí cho số đông sinh viên hoặc các tác vụ phụ (trích từ khóa, phân loại). |
| **4. OpenAI GPT (dòng Mini / Flagship mới)** | 128K – 1M tokens | Khá – Tốt | Rất tốt | Tùy phân khúc (Mini rẻ, Flagship cao) | Làm mô hình dự phòng (Fallback) qua biến cấu hình `.env` khi API chính quá tải. |

> [!TIP]
> **Nguyên tắc kỹ thuật:** Tuyệt đối **không hardcode tên model** trong mã nguồn. Mọi tên model (`LLM_MODEL_DEFAULT`, `LLM_MODEL_DEEP_STUDY`, `LLM_MODEL_LITE`) đều được cấu hình qua biến môi trường (`.env`) để dễ dàng nâng cấp sang phiên bản mới hơn mà không cần sửa code. Với nhu cầu cá nhân, bạn có thể kích hoạt **Google Cloud Prepay** và nhận **credit API hàng tháng từ gói Google AI Pro** trong Google AI Studio để dùng miễn phí trong hạn mức tặng kèm.

### 2. Quyết định Kiến trúc Xử lý Ngữ cảnh: **Kiến trúc Ngữ cảnh 2 Tầng (Two-Tier Context Pipeline)**

```mermaid
flowchart TD
    subgraph Tier1["Tầng 1: Ngữ cảnh Trực tiếp của Buổi học (Luôn nạp trọn vẹn)"]
        T1_Trans["Transcript hoàn chỉnh sau Pass 2 (~15k tokens)"]
        T1_Slide["File PDF Slide buổi học (~10k - 20k tokens Multimodal)"]
        T1_Note["Ghi chú cá nhân / Bookmark của sinh viên"]
    end

    subgraph Tier2["Tầng 2: Kho Tri thức Cả Học kỳ (Chỉ truy xuất phần liên quan bằng Hybrid RAG)"]
        Textbook["Giáo trình dày 500 - 1.000 trang"] --> Chunking["Tách theo Chương / Mục (Semantic Chunking)"]
        Chunking --> HybridDB["PostgreSQL: pgvector (Ngữ nghĩa) + BM25 (Từ khóa)"]
        T1_Slide -->|"Lấy tiêu đề & khái niệm chính làm câu truy vấn"| HybridDB
        HybridDB -->|"Trích ra Top 5-8 đoạn giáo trình sát nhất (~5k tokens)"| RelevantBook["Đoạn Giáo trình Liên quan"]
    end

    T1_Trans --> LLM["Gemini 3.8 Flash / 4 Hydrogen (Mặc định) hoặc 4 Neon (Deep Study)"]
    T1_Slide --> LLM
    T1_Note --> LLM
    RelevantBook --> LLM
    LLM --> Output["Bản Tổng hợp Kiến thức + Giải thích Thuật ngữ + Trích dẫn [Slide / Phút ghi âm]"]
```

#### Tại sao kiến trúc 2 tầng này tối ưu hơn việc dùng RAG cho tất cả?
- Nếu bạn cắt vụn cả **Slide buổi học** và **Transcript buổi học** vào Vector DB (RAG thuần), AI chỉ nhìn thấy từng mảnh rời rạc nên sẽ **mất khả năng tóm tắt toàn cảnh mạch bài giảng từ đầu giờ đến cuối giờ**.
- Ngược lại, đưa **nguyên vẹn Slide + Transcript buổi học** vào cửa sổ Long-Context (Tầng 1), đồng thời dùng **Hybrid RAG** chỉ để tra cứu thêm phần kiến thức nền tảng từ **cuốn Giáo trình dày 800 trang** (Tầng 2), AI vừa nắm trọn mạch giảng của thầy trên lớp, vừa đối chiếu chuẩn xác định nghĩa sách giáo khoa với chi phí chỉ khoảng **\$0.02 (~500 VNĐ) / buổi học**!

---

## ADR-05: Backend, Cơ sở Dữ liệu, Bảo mật & Hạ tầng Triển khai

### 1. Lựa chọn Backend Framework: **Python + FastAPI**
- **So sánh nhanh:** Node.js (NestJS/Express) dùng chung ngôn ngữ TypeScript với Frontend, nhưng khi cần xử lý âm thanh (`ffmpeg`, chuẩn hóa tần số lấy mẫu, VAD), xử lý tài liệu học thuật (`PyMuPDF`, phân tích cấu trúc trang sách) và tích hợp các thư viện AI/RAG thì hệ sinh thái **Python** vượt trội hoàn toàn.
- **Tại sao chọn `FastAPI`?** Hiệu năng bất đồng bộ (`async/await`) ngang ngửa NodeJS, tự động kiểm tra kiểu dữ liệu đầu vào/đầu ra bằng `Pydantic`, và tự động sinh trang tài liệu API chuẩn OpenAPI (Swagger) giúp việc ghép nối với App iPad cực kỳ nhàn nhã.

### 2. Cơ sở Dữ liệu & Lưu trữ (Local + Cloud)
| Thành phần | Công nghệ chọn | Lý do chọn & Đánh đổi |
| :--- | :--- | :--- |
| **Local DB trên iPad** | **`expo-sqlite` + Drizzle ORM** | Lưu trực tiếp trên ổ cứng iPad, đọc/ghi hàng chục nghìn từ cực nhanh, hỗ trợ tìm kiếm toàn văn (`FTS5`), đảm bảo **Offline-first** tuyệt đối khi đi học không có mạng. |
| **Cloud DB + Vector DB + Auth** | **Supabase (PostgreSQL + `pgvector`)** | Tích hợp "3 trong 1": Quản lý đăng nhập (Apple/Google/Email) + Cơ sở dữ liệu quan hệ chuẩn mực + Kho lưu Vector (`pgvector`) cho RAG Giáo trình mà **không phải thuê thêm một Vector DB riêng đắt đỏ** (như Pinecone). Có sẵn gói Free rất rộng rãi cho bản MVP cá nhân. |
| **Cloud File Storage (Audio & PDF)** | **Cloudflare R2** | Tương thích chuẩn S3 nhưng **miễn phí 100% băng thông tải xuống (Zero Egress Fee)** (miễn phí 10GB lưu trữ đầu tiên). Khi sinh viên mở nghe lại bài giảng hoặc tải Slide nhiều lần không bị đội hóa đơn băng thông ngầm như AWS S3. |
| **Xử lý Tác vụ Nền (Async Queue)** | **FastAPI BackgroundTasks (MVP) -> Redis + ARQ/Celery (Khi Scale)** | Ở bản MVP cho ít người dùng, chạy tác vụ bất đồng bộ ngay trong tiến trình để đơn giản hóa hạ tầng; nhưng viết tách lớp `JobRunner` ngay từ đầu để khi có hàng trăm sinh viên cùng tan học lúc 11h30 trưa (giờ cao điểm!), chỉ cần cắm Redis + Worker vào là tự động xếp hàng xử lý mượt mà, không sập Server! |

### 3. Kiến trúc Bảo mật (Security by Design)
1. **Zero Client Secrets:** App iPad tuyệt đối không giữ bất kỳ API Key nào của Groq, Soniox, Gemini hay Cloudflare R2.
2. **Direct-to-Storage Upload qua Presigned URL:** Khi upload file ghi âm 30MB lên mây, file **không đi xuyên qua RAM của Backend Server** (tránh nghẽn cổ chai Backend khi nhiều người upload cùng lúc). Thay vào đó: App xin Backend 1 đường dẫn `Presigned PUT URL` có hiệu lực trong 10 phút -> App đẩy thẳng file lên Cloudflare R2 -> Báo lại Backend bắt đầu chạy Pass 2.
3. **Row-Level Security (RLS) ở tầng Database:** Thiết lập chính sách ngay trong PostgreSQL (`auth.uid() = user_id`), đảm bảo ngay cả khi viết thiếu điều kiện `WHERE` ở tầng ứng dụng thì dữ liệu của người dùng nào vẫn bị khóa chặt trong phạm vi của người dùng đó.

### 4. Triển khai (Deployment) & Bài toán Chi phí Vận hành Thực tế (Unit Economics)

#### Bảng Dự toán Chi phí từ Cá nhân đến Quy mô Thương mại
*(Giả định trung bình 1 sinh viên học 40 buổi/tháng = 60 giờ ghi âm, mỗi buổi nén âm thanh 25MB = 1GB/tháng, 50% ca học dùng Pass 2 Groq, 50% ca học trộn ngôn ngữ dùng Pass 2 Soniox, tổng hợp AI bằng Gemini 2.5 Flash)*

| Quy mô vận hành | Hạ tầng Cố định (Server, DB, Storage) | Chi phí AI Biến đổi / 1 Sinh viên / Tháng | Tổng Chi phí Hệ thống / Tháng | Chiến lược Vận hành & Doanh thu |
| :--- | :--- | :--- | :--- | :--- |
| **Giai đoạn 1: Cá nhân bạn dùng (1 User)** | **\$0.00 / tháng** *(Dùng gói Free của Supabase, Cloudflare R2, Render/Railway Trial hoặc chạy Backend local khi về nhà)* | Pass 1 (Local iPad): **\$0.00** <br>Pass 2 (Cloud 60h): **~\$4.50** *(hoặc \$0 nếu chạy Local trên iPad M)* <br>LLM Synthesis (40 buổi): **~\$0.80** | **~\$0.80 – \$5.30 / tháng** *(Chỉ từ 20.000đ – 135.000đ/tháng!)* | Chi phí siêu rẻ cho công cụ phục vụ học tập cá nhân hàng ngày. |
| **Giai đoạn 2: Nhóm Beta / CLB Sinh viên (100 Users)** | ~\$30 / tháng *(Supabase Pro \$25 + VPS/Railway \$5)* + Cloudflare R2 (~\$1.50 cho 100GB) | ~\$3.50 – \$5.00 / user *(nhờ tối ưu nén Opus, VAD cắt khoảng lặng giảm ~20% thời lượng audio thực gửi lên Cloud)* | ~\$380 – \$530 / tháng | Áp dụng gói **Student Pro \$8.99 – \$9.99/tháng** (rẻ hơn thuê gia sư 1 giờ): Chỉ cần ~50 bạn đăng ký trả phí là hòa vốn toàn bộ 100 user! |
| **Giai đoạn 3: Mở rộng SaaS (1.000 Users)** | ~\$120 – \$180 / tháng *(Tách API Server + Auto-scaling Queue Workers + Redis + R2 1TB \$15)* | ~\$2.80 – \$4.20 / user *(nhờ chiết khấu theo sản lượng API & khuyến khích dòng máy iPad M chạy Pass 2 On-device cho gói Tiêu chuẩn)* | ~\$3.000 – \$4.400 / tháng | Mô hình **Freemium**: <br>- **Gói Free:** Ghi âm + Pass 1 & Pass 2 chạy 100% On-Device trên iPad + Tặng 5 lượt AI Tổng hợp/tháng (Chi phí bạn chịu gần như bằng \$0!). <br>- **Gói Pro (\$9.99/tháng):** Mở khóa Cloud Pass 2 chuyên trị trộn ngôn ngữ + Không giới hạn AI Tổng hợp Slide/Giáo trình (Biên lợi nhuận gộp đạt **~55% – 65%**!). |

> [!NOTE]
> **Nhìn vào bảng trên, bạn sẽ thấy sức mạnh của Kiến trúc Phần mềm tốt:** Nhờ tận dụng chip M-series trên iPad để gánh toàn bộ Pass 1 (và thậm chí cả Pass 2 cho người dùng gói Miễn phí), bạn có thể tung ra **Gói Miễn phí thật sự hữu ích** để thu hút hàng nghìn sinh viên tải app mà không sợ "cháy túi" vì tiền máy chủ như các startup phụ thuộc 100% vào Cloud AI!

---

## Tổng kết Bộ Công nghệ Đề xuất (Proposed Tech Stack Summary)

- **Frontend (iPadOS & Web Dev Companion):** `React Native (Expo SDK)` + `TypeScript` + `FlashList` + `expo-sqlite (Drizzle ORM)` + `Expo EAS Cloud Build / GitHub Actions macOS`.
- **On-Device Audio & AI (Pass 1):** `expo-audio` / Native Audio Tee (ghi nén `.m4a` AAC chạy nền) + `Silero VAD` + `whisper.rn` (CoreML trên Apple Neural Engine).
- **Backend & AI Pipeline:** `Python 3.12+` + `FastAPI` + `Pydantic` + `PyMuPDF` + `ffmpeg`.
- **Cloud ASR (Pass 2 Adapter):** `Groq API (whisper-large-v3-turbo)` cho đơn ngữ tiết kiệm + `Soniox API` cho bài giảng trộn ngôn ngữ (Code-switching Việt–Anh/Pháp).
- **Academic Synthesis AI (cấu hình qua `.env`):** `Gemini 3.8 Flash` / `Gemini 4 Hydrogen` (mặc định) + `Gemini 4 Neon` (chế độ *Deep Study*) + `Gemini Flash-Lite` (tác vụ phụ siêu tiết kiệm), kết hợp Native PDF Multimodal + Context Caching + Hybrid RAG.
- **Database, Auth & Storage:** `Supabase` (`PostgreSQL` + `pgvector` + `Auth` + `RLS`) + `Cloudflare R2` (Presigned URLs).
