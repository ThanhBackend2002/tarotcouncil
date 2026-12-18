# TarotCouncil v5 — Nocturne

Kế hoạch nâng cấp từ 0.2.0 · Đề xuất ngày 18/12/2026 · Tiếp nối [v4](upgrade-plan-v4.md). **v5 là số thứ tự kế hoạch**, không phải phiên bản phát hành.

![Giao diện Nocturne trong ứng dụng](docs/nocturne/home.jpg)

Concept HTML ban đầu đã được thay bằng tính năng **Thử bàn bài** trong app. Lab M9 vẫn được giữ để so sánh renderer và đo hiệu năng độc lập.

## Tiến độ 19/12/2026 · 0.4.0 nội bộ

Ảnh giao diện ứng dụng (Chrome với dữ liệu mẫu): [Trang đầu](docs/nocturne/home.jpg) · [Quạt bài](docs/nocturne/draw.jpg) · [Bàn và nghĩa gốc](docs/nocturne/result.jpg) · [Nhật ký](docs/nocturne/journal.jpg) · [Thư viện](docs/nocturne/library.jpg) · [Trình dựng](docs/nocturne/editor.jpg).

| Mốc | Đã làm | Giới hạn |
|---|---|---|
| M10 | Trang đầu, mẫu không key, font Việt, theme, điều hướng, tùy chọn hình và âm | Giữ cấu trúc tab cấu hình hiện có |
| M11 | Quạt và bàn WebGL/DOM hoạt động với Rust, 5 sơ đồ, bản thử, xem gần, chọn theo số và phím, chuyển lớp khi mất GPU | Dùng vùng chọn DOM thay raycast. Ánh sáng và bóng động, khăn giả lập bằng CSS. Tự động dùng WebGL Cân bằng trên Mac có ≥4 luồng; nơi khác mặc định Nhẹ. Chưa có tranh HD mới |
| M12 | Hội đồng, chi phí, kết quả theo vị trí, hỏi tiếp theo event hoàn tất | Dùng kiểm thử mô phỏng AI, không gửi câu hỏi thật |
| M13 | Build macOS Apple Silicon, kiểm thử tự động và luồng thử native tách dữ liệu | Chưa đủ điều kiện phát hành: còn QA Windows, Linux, Retina, hỗ trợ tiếp cận và thử với người dùng |
| M14 | Thư viện, ghim, thẻ, ghi chú, lọc, PNG xem trước | Ảnh có nhãn và tên mẫu; người dùng kiểm tra trước khi lưu. Ghi chú không mã hóa |
| M15 | Dựng 1–10 vị trí, bản sao mẫu, snapshot v3 cho lượt riêng và xác minh trước khi dùng | Mẫu lưu trong WebView cục bộ, không đồng bộ. Không chuyển đổi hàng loạt lượt cũ |

Thử Tauri với HOME tạm, không có provider: nhân bản trải 3 lá → kiểm tra mẫu bằng Rust → tạo lượt → chọn chỉ số 21 → bốc tự động → xem trước PNG → ghi chú → mở lại → Thư viện. Kiểm tra file: 3 lá, schema 3, ghi chú nằm ngoài JSON lượt. Không bấm lưu qua hộp thoại chọn tệp hệ điều hành. Số đo M9 bên dưới chỉ áp dụng cho lab, không thay cho benchmark của bản đầy đủ.

## 1. Quyết định sản phẩm

**Một bàn bài xuyên suốt, từ câu hỏi đến khi ghi lại điều muốn thử.** Người dùng nhìn thấy chính lá mình vừa chọn di chuyển đến đúng vị trí. Sau khi lật, chọn lá đó để đọc góc nhìn của từng thành viên. Khi đọc dài, bàn tự thu nhỏ, chữ trở thành trọng tâm.

- **0.3 — Trải bài:** thay trải nghiệm chính bằng bàn 3D, chuyển động, âm thanh tùy chọn, hội đồng và chế độ đọc mới. Cùng một luồng phải dùng tốt cả khi tắt GPU. Không thay thuật toán rút bài hay tăng số cuộc gọi AI mặc định.
- **0.4 — Suy ngẫm:** thư viện 78 lá, Nhật ký có ghi chú và bộ lọc, bộ trải riêng, xuất ảnh an toàn. Làm sau khi đường đi từ đặt câu hỏi đến đọc xong đã ổn định.
- **Chưa làm:** phòng 3D tự do, người 3D nói chuyện, mô phỏng vật lý 78 lá va chạm, tài khoản/cloud, mobile, chat vô hạn, streak ép quay lại. Chúng không giúp đọc một lá rõ hơn. Dồn chi phí mỹ thuật vào vật liệu ở cự ly gần.

### Điểm xuất phát đã đối chiếu trong repo

| Hiện tại | Thay đổi | Phải giữ |
|---|---|---|
| [ReadingView](src/components/tarot/ReadingView.tsx) chia đôi, có popup bốc, hình bàn mini ở [ReadingRoom](src/components/tarot/ReadingRoom.tsx) 240×150 và bàn lớn ở kết quả | Một bàn, chuyển bố cục theo giai đoạn, không cho cùng một lá hiện ở hai nơi | Xem lại, hủy, thử lại, khôi phục, chế độ sáng/tối |
| [DeckFan](src/components/tarot/DeckFan.tsx) 2×39, Motion + [flight](src/store/flight.ts) | Cùng điều khiển cho WebGL và DOM; vị trí chọn có khoảng trống sau khi rút | `fan_index` bất biến, phím tắt, bốc tự động, chỉ tráo lại trước lần rút đầu |
| [78 ảnh JPG](src/assets/cards/) 350×600, khoảng 7,5 MB | Dùng làm ảnh nhỏ; tìm nguồn đủ nét cho cận cảnh | `art_key`, tên, chiều, crop không cắt tiêu đề; không sửa nội dung tranh |
| [Rust](src-tauri/src/table.rs) quyết định lá, [Zustand](src/store/reading.ts) đồng bộ trạng thái | Thay cách trình bày, không viết lại engine | Ghi thành công mới lộ mặt, kiểm chứng lượt đọc, an toàn, dữ liệu cũ |
| [Tauri](src-tauri/tauri.conf.json) 1440×900, tối thiểu 1100×700; CSP cục bộ | Đóng gói font, texture, âm thanh cùng app | Không CDN, không thêm quyền đọc file tùy ý, không gửi dữ liệu tới dịch vụ đồ họa |

## 2. Trải nghiệm cụ thể

### Lần đầu và trang bắt đầu

1. Khởi động vào câu hỏi **“Bạn muốn nhìn rõ điều gì?”**, bên cạnh là bộ bài úp dưới ánh nến. Không buộc xem intro. Chưa có API key: cho **Thử bàn bài** bằng kịch bản minh họa không lưu hoặc **Thiết lập AI** với kiểm tra kết nối qua Rust. Gắn nhãn bản thử từ đầu đến cuối.
2. Lần sau có ba đường vào: **Trải bài mới**, **Lá của ngày**, **Tiếp tục** nếu có lượt dở. Mặc định không in cả câu hỏi riêng tư trên trang đầu. Mở lại lá của ngày dùng bản đã lưu theo ngày địa phương, không rút lần hai. Lượt `daily` đã được Rust rút sẵn: chỉ diễn hoạt lật, không mở quạt.
3. Nhập 3–500 ký tự, mẫu gợi ý có thể sửa. Chọn kiểu bằng hình vị trí dựng từ [spreads.rs](src-tauri/src/spreads.rs): 1, 3, 5 Tình cảm, 5 Công việc, 10 Celtic Cross. Ghi rõ từng vị trí trả lời điều gì. Mặc định nhớ lựa chọn hợp lệ gần nhất; chỉnh 1–4 người đọc ở ngăn phụ. Nêu trước dữ liệu gửi và chi phí ước tính khi có giá; thiếu giá ghi “Chưa có giá”, không hiện 0 giả.

### Rút và xem lá

- **Bốc:** câu hỏi rút gọn bên trên; ô đích và nhãn “Lá 2/3 · Hiện tại” ở giữa; quạt 78 lá phía dưới. Rê qua một lá làm lá nhấc nhẹ và sáng cạnh. Dùng click hoặc Enter để xác nhận; kéo thả là tùy chọn sau, không bắt buộc. Với quạt dày, thêm dải phóng đại theo con trỏ hoặc lưới chọn theo số; không đổi thứ tự hay đánh lại số.
- **Lật:** lá úp đi từ vị trí chọn đến ô. Khi đã ghi thành công, lật quanh cạnh dài, bóng bám mặt bàn. Có thể bỏ qua hoạt cảnh. Nếu ghi lỗi, lá trở về đúng khe, báo lỗi ngay tại bàn, không lộ mặt. Nếu chưa rõ lệnh có được ghi hay không, đọc lại snapshot trước khi cho chọn tiếp.
- **Xem gần:** chọn lá ngửa để đưa ra trước, xem tên Việt/Anh, vị trí, xuôi/ngược, từ khóa và nghĩa gốc. Giữ chiều rút; nút “Xem tranh thẳng” chỉ tác động bản phóng to. Esc trả focus về lá vừa xem. Celtic Cross có danh sách vị trí 1–10 để chọn được cả lá bị che.
- **Đủ lá:** hiện “Mời hội đồng luận giải” và “Chỉ xem nghĩa gốc”. Không tự gửi câu hỏi đi vì animation vừa xong. Kiểm tra lại luồng không key trước khi cam kết đọc không AI; ngoài demo, không tự giả lập người đọc hoặc đánh dấu đã luận.

### Hội đồng và kết quả

- Trên bàn là 1–4 huy hiệu khắc riêng, tên và trạng thái thật; Trưởng thầy có dấu riêng. Di chuột hoặc focus cho biết vai trò. Giữ tên, màu, mô hình, cấu hình nhân vật cũ và `cast` lịch sử. Không làm mất khả năng tùy chỉnh khi thay pixel art.
- Đang chờ: phân biệt đang luận, đã nhận, lỗi và đang tổng hợp bằng chữ lẫn ký hiệu. Không hiện phần trăm giả, đoạn trả lời chưa hậu kiểm hay hiệu ứng đánh máy kéo dài. Cho dừng và thử lại theo quyền hiện có.
- Đã xong: đọc **Tổng kết → Điểm đồng thuận / Khác biệt → Việc có thể thử** từ `Synthesis`. Chọn lá để lọc `ReaderOutput.positions` bằng cặp vị trí + mã lá, so các góc nhìn cạnh nhau, tách rõ nghĩa gốc với lời AI. Không suy diễn thêm nếu thiếu dữ liệu. Lượt ngày một người đọc không dựng tranh luận giả.
- Nút **Hỏi tiếp** hiển thị số câu còn lại trong giới hạn 3. Không tự gửi câu gợi ý. Disclaimer nằm cùng nội dung liên quan. Trạng thái cần hỗ trợ luôn ưu tiên: bỏ khung luận giải, tắt âm thanh và hiệu ứng, dùng [SupportScreen](src/components/tarot/SupportScreen.tsx) dễ đọc.
- 1440×900: lúc bốc, bàn chiếm gần toàn bộ chiều ngang; lúc đọc, bàn co về trái khoảng 42%, bên phải là trang chữ rộng tối đa 68 ký tự mỗi dòng. 1100×700 hoặc zoom lớn: chuyển thành bàn thu gọn + một vùng cuộn, có nút mở toàn bàn; không dùng hai cột cuộn độc lập. Câu hỏi dài mở rộng theo yêu cầu.

### Phần còn lại của ứng dụng

| Khu vực | Thay đổi nhìn thấy được | Phạm vi |
|---|---|---|
| Điều hướng | Bàn bài · Nhật ký · Thư viện (khi sẵn sàng) · Cài đặt. Mỗi màn có trạng thái trống, chờ, mất kết nối và thử lại | 0.3–0.4 |
| Cài đặt | Tách Trải nghiệm / Hội đồng / Kết nối / Dữ liệu. Xem thử ánh sáng và chuyển động; giữ chỉnh giá, kiểm tra model, cảnh báo HTTP, trạng thái kho khóa và tùy chỉnh cũ | 0.3 |
| Nhật ký | Danh sách theo ngày, ảnh lá nhỏ, đánh dấu lượt dở và lá ngày, tìm kiếm FTS, xác minh, xóa có xác nhận, xuất Markdown. Sau đó thêm ghim, thẻ, ghi chú riêng và lọc theo lá/chiều/kiểu trải. Thống kê ghi rõ phạm vi mẫu | 0.3 làm mới UI; 0.4 dữ liệu mới |
| Thư viện | Tìm tên Việt/Anh, lọc Ẩn chính/phụ, chất, từ khóa; đổi xuôi/ngược, phóng to và xem lần từng rút. Mở được offline không key | 0.4 |
| Trải riêng | Nhân bản mẫu, kéo hoặc dùng phím để đặt 1–10 vị trí, nhập nhãn và gợi ý, xem trước, lưu bản mới. Không sửa ngược lượt đọc cũ | 0.4 sau kiểm tra dữ liệu và an toàn |
| Xuất ảnh | PNG chỉ có lá và tên vị trí theo mặc định. Xem trước chính xác trước khi lưu; tùy chọn thêm câu hỏi, không xuất ghi chú riêng hoặc khóa. Giữ xuất Markdown hiện có | 0.4 |

## 3. Chất lượng hình ảnh và âm thanh

**Đích thị giác:** nhìn gần thấy sợi giấy mờ; khi nghiêng, chỉ phần ép kim bắt sáng; khi đặt xuống, bóng thu hẹp và cạnh khuất dần. Nếu tắt toàn bộ hạt sáng, cảnh vẫn phải đẹp.

- Bàn nhung xanh mực `#0B2523`, nền sâu `#071513`, chữ ngà `#F7EFDB`, đồng xước `#D9B679`. Khắc vòng thiên văn mảnh ở biên bàn; không chạy qua chữ. Mặt lưng đối xứng 180° để không lộ chiều. Giao diện sáng dùng nền giấy ngà, mực xanh đậm. Dùng token ở [index.css](src/index.css), không hardcode màu trong từng màn.
- Thử **Noto Serif** cho tiêu đề và **Be Vietnam Pro** cho nội dung, đóng gói subset có dấu Việt và license. Nội dung 16–18 px, line-height 1.6; kiểm tra cả chữ hoa và dấu kép. Tương phản chữ thường ≥4.5:1, focus ≥3:1. Họa tiết không thay thế nhãn.
- Mô hình tham chiếu 70×120 mm, dày khoảng 0,35 mm, bo góc 3 mm. Lớp mực giấy nhám, đường ép kim có mặt nạ kim loại riêng, pháp tuyến vi mô cho sợi giấy; không phủ bóng nhựa toàn mặt. Cạnh lá và gáy chồng bài có vân. Chỉ lá gần camera có lưới chi tiết và độ cong rất nhẹ khi nhấc.
- Camera nhìn xiên nhẹ khi tráo, gần vuông góc khi đọc. Một nguồn sáng ấm từ trái, ánh bù lạnh yếu, bóng tiếp xúc mềm; cảnh tĩnh dùng ánh sáng dựng sẵn. Không nhòe chữ, không bloom trên tranh, không rung camera. Vật trang trí chỉ ở mép ngoài vùng thao tác.
- Mốc thử: tráo 0,9–1,3 s, nhấc 120 ms, chuyển 320–450 ms, lật 450–600 ms, ổn định 100 ms; chỉnh sau test. Không khóa UI bằng timeout chờ GPU. Giảm chuyển động: chuyển trạng thái ngay, không nghiêng/parallax/tự lia. Âm thanh giấy, vải, nến ở hai kênh hiệu ứng/nền, mặc định tắt, dừng khi ẩn. Không lặp tiếng rê qua 78 lá.
- **Tài sản:** dựng 1 lưng bài, 1 khăn, 1 gáy chồng, bộ mặt nạ foil và 3 lá thử trước. Đối chiếu bản quét có quyền sử dụng (mục tiêu ≥1050×1800, đúng 7:12), lưu nguồn và giấy phép từng nhóm, kiểm tra màu/crop/tên đủ 78. Nếu chưa có bản nét, giới hạn zoom và dùng ảnh hiện tại; không phóng bằng AI làm sai biểu tượng. Kiểm tra quyền nhúng font, audio, texture và xuất ảnh trước khi đóng gói.

## 4. Kiến trúc và ngân sách

1. **Giữ Tauri + Rust + React 19.** Thử Three.js trực tiếp qua một adapter nhỏ tải động trong `src/scene/`; chỉ thêm phụ thuộc sau khi kiểm tra tương thích và kích thước build. React quản lý UI, nội dung và a11y. Motion cho panel, Three cho vật thể; không chạy hai bộ animation trên cùng lá. WebGL2 là đường nâng cao, không bắt buộc WebGPU hay engine game.
2. **Một nguồn trạng thái.** Tách xử lý chọn, khóa, auto, hủy và phím từ `DeckFan` thành controller dùng chung. Bàn chỉ nhận danh sách ô, lá đã xác nhận và tiến trình; không nhận seed/thứ tự bí mật hoặc tự tính kết quả. Raycast trả `fan_index` như bàn phím. Lệnh đang chờ gắn `reading_id` và mã thao tác; bỏ phản hồi cũ sau đổi lượt. `attempt_id`/`seq` của [readingSync](src/lib/readingSync.ts) vẫn quản lý event luận giải.
3. **Layout chung.** Dùng `x/y/rotation` từ Rust, quy đổi sang tọa độ màn hình hoặc 3D; tách xoay vị trí với xoay 180° của lá ngược. Lưu lớp trên/dưới cho cặp chéo Celtic. Có DOM tương đương cho điều hướng và screen reader; canvas không phải nơi duy nhất có nút chọn. DOM nhẹ cũng dùng được nếu mất GPU giữa lượt, không rút lại.
4. **Tối ưu:** 78 lưng cùng mesh/material qua instancing; tách lá được chọn thành mesh riêng; chỉ giải mã mặt đã rút và ảnh đang zoom. 78 texture 1050×1800 RGBA tốn khoảng 562 MiB trước mipmap, không tải đồng loạt. Giới hạn cache theo byte, hủy texture khi đổi cảnh. Dừng khung hình khi đứng yên, khi ẩn tab trong [App.tsx](src/App.tsx) và khi thu nhỏ cửa sổ. Không dùng `setState` mỗi frame.
5. **Chất lượng:** Tự động / Cao / Cân bằng / Nhẹ. Cao: DPR tối đa 2 và bóng động cục bộ. Cân bằng: DPR 1–1,5, bóng giả, bỏ hiệu ứng phụ. Nhẹ: DOM/CSS, không tạo WebGL. Nếu tạo context thất bại hoặc bị mất, mở DOM từ trạng thái hiện tại; không thử lại liên tục. Lựa chọn giảm chuyển động độc lập với chất lượng. Không nới CSP để tải shader/decoder từ mạng.
6. **Dữ liệu 0.4:** ghi chú, tag, ghim lưu cục bộ qua Rust theo `reading_id`, tách khỏi prompt, log và export; xóa cùng lượt, test phục hồi khi ghi gián đoạn. Không lọc âm thầm trên 1.000 bản tóm tắt gần nhất nếu UI hứa tìm toàn bộ. Trải tùy chỉnh cần snapshot đã kiểm tra gồm nhãn, tọa độ, góc và phiên bản; ưu tiên snapshot khi mở lại, xác minh và luận. Dữ liệu nhãn là đầu vào người dùng, giới hạn độ dài, qua kiểm tra an toàn, không coi là chỉ thị cho AI. Thử đọc v1/v2, backup trước migration, không ghi schema mới khi chỉ xem. Nếu chưa an toàn thì hoãn riêng trình dựng.

**Mục tiêu đo, chưa phải kết quả:** đo build release, ghi rõ máy/GPU, OS, WebView và DPR. Lấy baseline 0.2.0 rồi so cùng kịch bản, 3 lượt chạy mỗi cấu hình.

| Kịch bản | Chuẩn đề xuất | Khi không đạt |
|---|---|---|
| Rê quạt, tráo, chia 10 lá ở 1440×900 | Máy tham chiếu 60 Hz: gần 60 fps, p95 thời gian khung ≤20 ms trong 30 s; máy yếu p95 ≤33 ms ở Cân bằng | Hạ DPR, bỏ bóng động, chuyển Nhẹ nếu vẫn giật |
| Click khi IPC chậm | p95 phản hồi nhấc lá <100 ms; không lộ mặt trước xác nhận | Tách phản hồi hình khỏi phần chờ ghi |
| Mở app lạnh | Nhập được câu hỏi trước khi nạp xong 3D; chậm thêm không quá 300 ms so với baseline | Lazy-load và hiển thị nền tĩnh |
| 20 lượt mở/đóng + đổi tab | Không tăng liên tục số texture, geometry, context hoặc listener; không render liên tục khi ẩn | Kiểm tra dispose, cache và vòng vẽ |
| Retina và 1100×700 | Không cắt nút, hình đúng tỉ lệ, đọc được lá chéo, đủ 78 chỉ số chọn được bằng phím | Chuyển layout gọn, ưu tiên DOM |

## 5. Lộ trình triển khai

Đơn vị **ngày công**, ước lượng cho một lập trình viên quen dự án, chưa tính chờ quyền tài sản, thiết kế thuê ngoài, xác minh thủ công hay chứng chỉ. Ước lượng lại sau M9; không cam kết lịch trước khi có máy đo.

| Mốc | Công | Đầu ra và điều kiện qua mốc |
|---|---:|---|
| M9 · Kiểm chứng 3D | 3–5 | Chụp baseline, thử trong Tauri bằng dữ liệu giả: 1 lá cận, 3 lá trên khăn, quạt 78 lưng, stress 10 lá. So DOM/WebGL, ghi p95 và mất context. Chốt chất liệu, quyền ảnh và danh sách máy. Chưa đạt thì sửa mẫu trước, chưa thay UI thật. |
| M10 · Khung và hình ảnh | 4–6 | Token sáng/tối, font, nút, dialog, focus, điều hướng, trang đầu, cấu hình và demo không key. Làm song song việc chuẩn hóa tài sản sau khi duyệt mẫu. |
| M11 · Bàn bài thật | 7–10 | Controller chung, WebGL và Nhẹ, 5 sơ đồ, daily, bốc tay/tự động, lỗi ghi, xem gần, audio. Đi trọn một lượt 3 lá với Rust trước khi mở rộng. Test chuyển renderer không đổi kết quả. |
| M12 · Hội đồng và đọc | 4–6 | Huy hiệu, trạng thái, kết quả theo lá, hỏi tiếp, nhật ký và cài đặt cùng phong cách. Kiểm đủ 1–4 người, daily, dừng/thử lại, support và giới hạn chi phí. |
| M13 · Beta 0.3 | 3–5 | Kiểm thử người dùng, sửa lỗi, benchmark 3 OS, kiểm tra cài đặt nâng cấp từ dữ liệu cũ, chốt danh sách tài sản và kênh quay lui. |
| M14 · Thư viện và Nhật ký | 5–8 | Thư viện offline, ghi chú, tag, ghim, tìm và lọc, xuất PNG có rà soát riêng tư. Test xóa và mở lại lịch sử. |
| M15 · Trải riêng và 0.4 | 6–10 | Trình dựng, snapshot, migration, xác minh, kiểm tra an toàn, test hồi quy và đóng gói lại. Nếu bị chặn, phát hành M14 riêng khi đạt QA. |

**Tổng:** 21–32 ngày công đến beta 0.3, thêm 11–18 ngày công cho 0.4. Nếu phải rút ngắn, cắt đạo cụ, âm thanh và trình dựng trước; không cắt fallback, an toàn, bàn phím hoặc kiểm thử dữ liệu. Giữ giao diện cũ sau cờ cấu hình nội bộ trong beta; chỉ bỏ sau khi bản Nhẹ đạt đủ chức năng. Không hạ phiên bản ghi dữ liệu sau migration nếu chưa thử khôi phục.

### M9 · Kết quả thử nghiệm 19/12/2026

**Đã có lab chạy riêng, chưa thay bàn thật.** Chạy `npm run lab:m9` (Tauri debug, cổng 1429) hoặc `npm run lab:m9 -- --bench-m9` để đo tự động. Không chạy cả hai lệnh cùng lúc. Có thể thử web tại `/lab.html` qua `npm run dev`. Lab native chỉ lấy sơ đồ tĩnh từ Rust và in kết quả ra terminal; không nạp keyring, không mở Nhật ký. Bản web dùng tọa độ mẫu. Chọn trên quạt chỉ mở cận cảnh Ngôi Sao cố định, chưa có rút bài thật.

- **Đối chiếu hình:** [3 lá cũ](docs/m9/before.jpg) → [3 lá WebGL](docs/m9/three.jpg) · [Celtic cũ](docs/m9/before10.jpg) → [Celtic WebGL](docs/m9/ten.jpg) · [Quạt 78](docs/m9/fan.jpg). Ảnh từ Chrome 1440×900, chế độ cũ dùng `SpreadBoard` thật với dữ liệu mẫu trong khung lab. Không phải ảnh chụp WKWebView.
- **Đo native:** macOS 27.2.1, Apple M4, Tauri debug/WKWebView, cửa sổ 1440×900 (vùng web 1440×868), DPR 1. Một lượt 30 giây mỗi tổ hợp; trình tự 3 lá, quạt, Celtic. WebGL ghi 2007 / 2006 / 2006 nhịp; DOM nhẹ 2006 / 2007 / 2006. Cả sáu p95 **16,0 ms**, trung bình 66,9 nhịp/s. Đây là khoảng cách `requestAnimationFrame` (nearest rank), không phải thời gian GPU hoặc FPS thực xuất màn hình. Không đủ bằng chứng rằng WebGL nhanh hơn DOM. Bài đo lật đồng thời hoặc nhấc từng vị trí quạt, chưa mô phỏng IPC, tráo và chia bài thật. DOM đo là renderer nhẹ mới, không phải bản 0.2.
- **Kiểm tra:** Chrome 1440×900 và 1100×700, chọn bằng phím, lật, đổi ánh sáng, gây mất context bằng `WEBGL_lose_context` và giữ trạng thái úp khi sang DOM. Build web thường khoảng 8,1 MiB, không đóng gói lab/Three.js. RSS riêng tiến trình Rust khoảng 115–118 MiB trong lượt đo, không gồm WebContent/GPU nên chưa thể kết luận về bộ nhớ toàn app.
- **Quyết định:** tiếp tục Three.js + bóng động, mặt nạ kim loại và họa tiết tự vẽ trong nhánh thử. Chưa bật mặc định ở app chính. M10 có thể làm khung UI; trước M11 cần thử DPR 2, WebView2/Windows và WebKitGTK/Linux, mất context trên native, đo bản tối ưu 3 lần, đối chiếu thời gian mở, bộ nhớ và CI. Giữ DOM trên máy chưa kiểm chứng. Ảnh 350×600 chỉ dùng làm mẫu; chưa chọn nguồn bản quét độ phân giải cao, chưa chốt quyền hoặc chi phí. Chưa phát sinh mua tài sản.

### Checklist M9

- [ ] Ghi baseline lượt 3 lá và Celtic Cross trên máy phát triển; kiểm kê thời gian mở, kích thước bundle, bộ nhớ và tình trạng CI. Chụp ảnh chỉ dùng dữ liệu mẫu.
- [x] Dựng cùng một lá ở ba góc: đặt phẳng, nghiêng 15°, lật ngang sát cạnh. So dưới ánh ấm/lạnh với concept ban đầu. Chọn bản vẫn giữ màu tranh và không lộ chiều lá úp.
- [ ] Dùng cảnh thử bật riêng trong dev, gắn quạt 78 và 10 đích. Đo WebGL2 trong WKWebView, WebView2, WebKitGTK thực; nếu thiếu máy, ghi rõ nền tảng chưa xác nhận và giữ Nhẹ làm mặc định ở đó.
- [ ] Bàn giao ảnh trước/sau, số đo và kết luận có nên bật 3D mặc định theo nền tảng. Chốt lại chi phí ảnh, lịch và phạm vi trước M10.

## 6. Điều kiện phát hành

- **Tự động:** `npm run verify` và `npm run build`, CI 3 OS. Bổ sung test ánh xạ 78 ô, hướng ngược + xoay chéo, click đôi, auto khi đổi lượt, IPC lỗi/chậm, event trễ hoặc trùng, mất context, resize khi bay, hủy và khôi phục. Dùng golden test hiện có cho kết quả rút. Test hồi quy bằng ảnh ở trạng thái tĩnh với dữ liệu mẫu cố định.
- **Trên app đóng gói:** thử chuột, trackpad, chỉ bàn phím, VoiceOver/Narrator, reduced motion, zoom 150%, màn Retina và GPU tắt. Test mất mạng không làm mất lượt. Dùng provider giả cho ca lỗi và support; không dùng khóa hoặc câu hỏi thật trong báo cáo.
- **Với người dùng:** mời 5 người thử không hướng dẫn: bắt đầu trải 3 lá, tìm nghĩa lá thứ hai, mở lại Nhật ký, phân biệt nghĩa gốc và AI. Mục tiêu ≥4/5 hoàn thành từng tác vụ, không ai bị buộc rút lại khi có lỗi. Nếu quạt khó chọn, ưu tiên điều chỉnh vùng chọn trước hiệu ứng mới.
- **Riêng tư và an toàn:** thử luồng bị chặn đầu vào, đầu ra và hỏi tiếp. Không hiện nội dung bị chặn kể cả một frame. Kiểm tra export, ghi chú, log và quyền file. Không thêm telemetry. Kiểm tra nâng cấp trên bản sao dữ liệu v1/v2, không thử migration trên nhật ký thật.
- **Các việc còn từ [M5/M8](README.md#việc-cần-người-làm):** người phụ trách xác minh đường dây trong `support.json`, duyệt 156 nghĩa, thử quạt bằng người thật, chuẩn bị ký số/notarize theo kênh phân phối. Không coi beta nội bộ là bản công khai đã đủ điều kiện. Không thay version, tag hoặc phát hành trong bước lập kế hoạch.
