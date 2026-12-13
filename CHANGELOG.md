# Changelog

## 0.2.0 — chưa phát hành

Theo [plan v4](upgrade-plan-v4.md) (M4–M8).

### Mới
- **Lá của ngày:** một lá, một thầy bói (thầy bói mặc định đầu tiên), mỗi ngày một lượt theo giờ máy. Mở lại
  trong ngày thì hiện lượt đã có, không gọi AI lần nữa. Không có pha Trưởng thầy nên rẻ hơn lượt thường.
- **Hỏi tiếp:** sau khi lượt đọc xong, hỏi thêm tối đa 3 câu. Trưởng thầy (với lá của ngày là thầy bói)
  trả lời chỉ dựa trên các lá đã bốc. Câu hỏi tiếp đi qua cùng bộ lọc an toàn như câu hỏi gốc, và nằm
  trong tìm kiếm Nhật ký.
- **Thống kê Nhật ký:** số lượt, số lá, tỉ lệ ngược, 10 lá xuất hiện nhiều nhất, theo kiểu trải, 12 tháng
  gần nhất. Tính trên máy, không gửi đi đâu.
- **Xuất Markdown:** xuất một lượt đã xong ra file `.md` (thanh điều khiển hoặc Nhật ký). File luôn có
  disclaimer; lượt đã tạm dừng vì lý do an toàn không xuất được.
- **Cảnh báo `http://`:** Cài đặt › Provider báo ngay dưới Base URL khi dùng `http://` tới máy khác
  (API key và câu hỏi đi qua mạng không mã hoá). Không chặn — LAN/VPN là trường hợp hợp lệ.

### Sửa
- Trình đọc màn hình không còn đọc lại "đang suy ngẫm…" mỗi lần bộ đếm ký tự tăng.
- Nhãn lá trong phần kết quả có chiều xuôi/ngược như trên lá bài.
- Thông báo quyền riêng tư của lá của ngày không liệt kê provider của Trưởng thầy (không gửi gì tới đó).

### Kỹ thuật
- Dependency: Tauri 2.13, TypeScript 7, motion 15, Vite 8.4, reqwest 0.13, rusqlite 0.44, keyring 4,
  rand_chacha 0.10, dirs 7; Rust edition 2024, `rust-version` 1.94.
- Dữ liệu: `schema_version` 2 (`kind`, `followups`). File của 0.1.0 vẫn đọc được; API key, thư mục dữ liệu
  và kết quả tráo bài của các lượt cũ không đổi (có test chốt).
- CI: workflow `verify` cho mỗi PR trên macOS/Windows/Ubuntu, Dependabot.
- Test: Rust 98 → 115, frontend 12 → 50.

### Trước khi phát hành
- `src-tauri/assets/support.json` cần ít nhất một đường dây hỗ trợ đã được người xác minh.
- Review 156 nghĩa trong `deck_vi.json` (plan v3 §4).
- Ký số / notarize và cập nhật tự động: xem README › Phát hành.
