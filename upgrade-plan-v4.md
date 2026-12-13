# Kế hoạch v4: nâng cấp TarotCouncil sau M3

Tiếp nối [plancouncil-a1654060-v3.md](plancouncil-a1654060-v3.md). M0–M3 đã xong. v4 chia làm hai nửa:
**nền kỹ thuật** (M4–M5) rồi mới đến **tính năng** (M6–M7) và **phát hành** (M8). Mỗi milestone vẫn phải demo được
và `npm run verify` phải xanh trước khi sang milestone sau.

## 1. Hiện trạng (2026-12-13)

| Hạng mục | Tình trạng |
|---|---|
| Test | `npm run verify` xanh: 98 test Rust (1 ignored: `print_golden`), 12 test vitest trong 3 file, clippy `-D warnings` và `tsc` sạch |
| Code | ~15.5k dòng. Lớn nhất: `llm_client.rs` 1328, `secrets.rs` 1143, `lib.rs` 747, `fields.tsx` 709 |
| CI | Chỉ có `.github/workflows/build.yml` (chạy tay hoặc tag `v*`), vẫn ghi "PlanCouncil", Node 22. **Không có workflow chạy test cho PR** |
| Upstream | `UPSTREAM.md` ghi mốc `f37d977`, nhưng repo hiện chỉ có remote `origin`, chưa có `upstream` |
| Nội dung | `support.json` đang rỗng. 156 nghĩa trong `deck_vi.json` chưa có người review (README › Việc cần người làm) |
| Cảnh báo runtime | `base_url` dùng `http://` tới host không phải loopback mới chỉ được ghi `WARN` vào log, người dùng không thấy |

### Dependency có bản mới

| Gói | Hiện tại | Mới nhất | Loại |
|---|---|---|---|
| `@tauri-apps/api`, `@tauri-apps/cli` | 2.12.4 | 2.13.x | minor |
| `vite` / `vitest` / `@vitejs/plugin-react` | 8.3.8 / 5.1.0 / 6.3.0 | 8.4.2 / 5.1.2 / 6.3.1 | minor/patch |
| `lucide-react`, `@types/react` | 1.73.0, 19.3.0 | 1.91.0, 19.3.3 | minor/patch |
| `motion` | 14.14.0 | **15.0.2** | major |
| `typescript` | 5.9.3 | **7.0.2** | major (compiler mới) |
| `reqwest` | 0.12 | **0.13** | breaking (0.x) |
| `rusqlite` | 0.37 | **0.44** | breaking (0.x) |
| `rand_chacha` / `rand_core` / `getrandom` | 0.3 / 0.6 / 0.2 | **0.10 / 0.10 / 0.4** | breaking (0.x) |
| `keyring` | =3.6.3 (pin) | **4.2** | major |
| `dirs` | 6 | **7** | major |
| `tauri` | 2 | 3.0.0-alpha | **không nâng** (alpha) |

Breaking changes của các gói major chưa được đọc. Bước đầu tiên của mỗi mục dưới đây là đọc CHANGELOG.

## 2. M4: nâng dependency và CI

Nâng theo lô nhỏ, mỗi lô một commit, chạy `npm run verify` và `npm run tauri dev` (đọc thử một lượt 3 lá)
sau mỗi lô. Nếu một lô gặp vấn đề thì revert lô đó, không chặn các lô sau.

| Lô | Nội dung | Rủi ro chính | Chốt chặn |
|---|---|---|---|
| A1 | npm minor/patch: Tauri JS 2.13, Vite 8.4, vitest, plugin-react, lucide, types. `cargo update` trong semver | Tauri CLI và crate `tauri` lệch minor | `tauri dev` khởi động. Dùng cùng minor cho JS và Rust |
| A2 | `rand_chacha` 0.10 + `rand_core` 0.10 + `getrandom` 0.4 | Stream ChaCha20 hoặc API `from_seed`/`next_u32` đổi → **lượt đọc cũ resume sai** | `draw::tests::golden_v1` phải xanh **mà không sửa giá trị golden**. Nếu stream đổi: giữ crate cũ, hoặc tăng `shuffle_algo_version = 2` và giữ v1 cho dữ liệu cũ |
| A3 | `rusqlite` 0.44 | API FTS5 hoặc `bundled` thay đổi | Test `journal`. Index FTS rebuild được, nên trường hợp xấu nhất là chạy `sync()` lại |
| A4 | `reqwest` 0.13 | Tên feature TLS đổi (`rustls-tls`, `rustls-tls-native-roots`), API stream SSE | Test `llm_client` + `test_connection` với provider thật. Giữ nguyên chính sách "không OpenSSL" |
| A5 | `dirs` 7 | **Đường dẫn dữ liệu đổi** → người dùng mất Nhật ký | Thêm test so sánh `storage` root trước và sau trên cả 3 OS (CI matrix). Nếu khác: giữ `dirs` 6 |
| A6 | `keyring` 4 | Pin `=3.6.3` có lý do (feature backend từng OS). Bản 4 có thể đổi backend hoặc định dạng → **mất API key đã lưu** | Thử đọc key do 3.6.3 ghi. Không đọc được thì hoãn, giữ pin, ghi lý do vào `Cargo.toml` |
| A7 | `motion` 15 | Hiệu ứng tráo/lật, `CardFlights`, `DrawOverlay` (7 file import `motion/react`) | Kiểm tra thủ công từng hiệu ứng. Có thể hoãn sang M5 nếu đổi nhiều |
| A8 | TypeScript 7 | `baseUrl` trong `tsconfig.json` không còn được hỗ trợ ở TS mới. `tsc -b` của compiler mới | Bỏ `baseUrl`, đổi `paths` thành `"@/*": ["./src/*"]`. Xác nhận `vite` alias vẫn khớp |
| A9 | Rust: `edition` 2021 → 2024, nâng `rust-version` theo yêu cầu của deps mới | Lint mới của clippy | `cargo clippy -D warnings` |

**CI.**
- Thêm `.github/workflows/verify.yml`: chạy trên PR và push `main`, ma trận macOS/Windows/Ubuntu, gọi `npm run verify`.
- Sửa `build.yml`: đổi tên PlanCouncil thành TarotCouncil, Node 22 lên bản LTS đang dùng ở máy dev, bump `actions/*` lên major mới.
- Thêm `dependabot.yml` (npm + cargo, gom theo tuần) để không tích nợ dependency như lần này.

**Upstream.** Thêm lại remote `upstream` (push bị chặn như `UPSTREAM.md` mô tả). Duyệt các commit sau `f37d977`
cho các file theo dõi, cherry-pick bản sửa lỗi của `llm_client.rs`, `secrets.rs`, `budget.rs`, rồi cập nhật bảng mốc.

**Demo M4:** CI xanh trên 3 OS. App chạy với deps mới. Lượt đọc và API key tạo từ bản 0.1.0 vẫn mở và dùng được.

## 3. M5: chất lượng và an toàn

| Việc | Chi tiết |
|---|---|
| Cảnh báo HTTP plaintext lên UI | `config.rs` đã phát hiện `http://` tới host không phải loopback. Trả cờ này qua `get_config`/`test_connection`, hiện banner vàng trong `ProvidersTab`. Không chặn, vì provider trong mạng riêng (Tailscale, LAN) là trường hợp hợp lệ |
| `support.json` | **Việc của người.** Thêm đường dây hỗ trợ có `verified_at` cho ít nhất Việt Nam. Đây là điều kiện cần trước khi phát hành công khai (M8) |
| Review 156 nghĩa | **Việc của người**, theo checklist plan v3 §4. Ghi kết quả review vào `deck_version` |
| Test frontend | Hiện chỉ có 3 file test (`estimate`, `readingSync`, `snippet`). Thêm test cho `store/reading.ts`, điều khiển bàn phím của `DeckFan`, render `ReadingResult` với trạng thái `failed`/`support` |
| Truy cập | Rà lại theo bảng "Lỗi và các trường hợp biên" của v3: `aria-label` lá bài, quạt bài dùng hoàn toàn bằng bàn phím, đọc tuần tự `ReadingResult` |
| Tách file lớn | Chỉ khi chạm tới: `lib.rs` (tách đăng ký command theo module) và `fields.tsx`. Không tách `llm_client.rs`/`secrets.rs` vì cần giữ diff nhỏ với upstream |

**Demo M5:** cấu hình provider `http://` qua LAN thì thấy banner. `SupportScreen` hiện số đã xác minh. Test frontend nhiều hơn rõ rệt.

## 4. M6: tính năng nhẹ, dùng lại hạ tầng có sẵn

Ba tính năng này nằm trong "Out of scope" của v3. v4 đưa vào vì chúng chỉ đọc dữ liệu sẵn có hoặc dùng lại luồng đọc hiện tại, không thêm đường gọi AI mới.

**Lá của ngày.**
- Dùng spread `one` có sẵn, 1 thầy bói, không có Trưởng thầy, câu hỏi cố định ("Thông điệp cho hôm nay").
- Mỗi ngày (theo giờ máy) tối đa một lượt. Mở lại trong ngày thì hiện lượt đã có, không gọi AI lại.
- Lưu như một `Reading` thường, thêm trường `kind: "daily"` để Nhật ký lọc được. Cần tăng `schema_version`, đọc file cũ thiếu trường thì mặc định `kind = "normal"`.

**Thống kê Nhật ký.**
- Tính cục bộ từ `journal` (không telemetry): lá xuất hiện nhiều nhất, tỉ lệ ngược, số lượt theo kiểu trải và theo tháng.
- Một command mới `journal_stats`, tính khi mở màn hình. Cache chỉ khi đo thấy chậm.

**Xuất lượt đọc.**
- Xuất Markdown (câu hỏi, các lá, lời từng thầy, tổng hợp, disclaimer) ra file qua hộp thoại lưu của hệ điều hành.
- Disclaimer "chỉ mang tính giải trí" luôn có trong file xuất. Lượt có `status = support` không xuất được.

**Demo M6:** mở app thấy lá của ngày, Nhật ký có tab thống kê, xuất được một lượt ra `.md`.

## 5. M7: hỏi tiếp (follow-up)

Tính năng lớn nhất của v4 và có rủi ro an toàn, nên tách riêng milestone.

- **Phạm vi:** sau khi lượt đọc `done`, người dùng hỏi tiếp tối đa **3 câu**. Chỉ Trưởng thầy trả lời, dựa trên các lá đã bốc, lời các thầy và bản tổng hợp. Không bốc thêm lá, không mở chat tự do.
- **An toàn:** mỗi câu hỏi tiếp qua `safety.rs` giống câu hỏi gốc. Output vẫn giữ trong Rust và qua cổng `crisis` + hậu kiểm trước khi emit. Trúng thì `SupportScreen`, không lưu câu trả lời.
- **Dữ liệu:** `Reading.followups: Vec<FollowUp { question, answer, usage, created_at }>`, tăng `schema_version`. FTS index thêm nội dung follow-up.
- **Event:** dùng lại `reading-event` với `attempt_id` riêng cho mỗi follow-up, nên bộ lọc `seq` của `readingSync.ts` vẫn đúng.
- **Chi phí:** đi qua `budget.rs`. Hiện ước lượng token trước khi gửi (`estimate.ts`).
- **Vẫn không stream** (giữ trade-off của v3).

**Demo M7:** đọc 3 lá xong, hỏi tiếp 2 câu, đóng app rồi mở lại Nhật ký vẫn thấy đủ.

## 6. M8: phát hành 0.2.0

- Ký số và notarize trên macOS (Developer ID). Ký số Windows nếu có chứng chỉ. Chưa có chứng chỉ thì README ghi rõ cách mở app chưa ký.
- `tauri-plugin-updater`: kiểm tra bản mới từ GitHub Releases, có chữ ký updater riêng. Người dùng tự bấm cập nhật, không tự cài ngầm.
- Bump `0.2.0` ở `package.json`, `Cargo.toml`, `tauri.conf.json`. Thêm `CHANGELOG.md`.
- **Điều kiện chặn:** `support.json` có mục đã xác minh, và review 156 nghĩa xong (M5).

## 7. Vẫn ngoài phạm vi

Tauri 3 (đang alpha), đồng bộ đám mây, tài khoản, mobile, streaming từng token, classifier an toàn riêng,
shared crate `llm_core`, bộ bài khác (Thoth, Lenormand), chat nhiều lượt không giới hạn, telemetry.

Ứng viên cho v5 nếu cần: mã hoá dữ liệu cục bộ, âm thanh, kiểu trải tự tạo, giao diện tiếng Anh.

## 8. Thứ tự và độ lớn

| Milestone | Độ lớn | Phụ thuộc |
|---|---|---|
| M4 nền kỹ thuật | M (A2, A5, A6 có thể phải hoãn) | – |
| M5 chất lượng | S (code) + việc của người (support, review nghĩa) | M4 (CI) |
| M6 tính năng nhẹ | M | M4 |
| M7 hỏi tiếp | L | M6 (`schema_version` bump làm một lần) |
| M8 phát hành | S–M (phụ thuộc chứng chỉ) | M5 + M7 |

M5 và M6 có thể làm song song sau M4. Hai việc của người trong M5 nên bắt đầu ngay vì chúng chặn M8.

## 9. Tiến độ và chỗ lệch plan (cập nhật 2026-12-13)

| Milestone | Trạng thái |
|---|---|
| M4 | Xong. Cả 9 lô nâng được, không lô nào phải hoãn. `rust-version` lên 1.94 (yêu cầu của `tauri-plugin-dialog` ở M6). Chờ CI chạy lần đầu trên Windows/Linux |
| M5 | Phần code xong. Còn `support.json` và review 156 nghĩa (việc của người). Không tách file lớn (không chạm tới) |
| M6 | Xong |
| M7 | Xong |
| M8 | Version 0.2.0 + CHANGELOG + hướng dẫn trong README › Phát hành. Chưa tag: chờ M5 và chứng chỉ ký số. Chưa tích hợp updater (cần khoá của chủ dự án) |

**Lệch plan:**
- **Thống kê (M6):** tính ở frontend từ `list_readings` (≤1000 lượt gần nhất) thay vì command `journal_stats` riêng.
  Dữ liệu tóm tắt đã đủ (lá, chiều, kiểu trải, ngày), không cần đọc lại file từng lượt.
- **Lá của ngày (M6):** vẫn có `synthesis`, nhưng dựng từ lời của thầy bói duy nhất (không gọi Trưởng thầy) — để giữ
  disclaimer bắt buộc và tóm tắt Nhật ký mà không cần đổi UI/FTS.
- **Xuất Markdown (M6):** Rust mở hộp thoại lưu và tự ghi file; webview vẫn không có quyền dialog/fs.
- **Hỏi tiếp (M7):** `ask_followup` chạy đồng bộ trong command thay vì đi qua `reading-event` với `attempt_id` riêng.
  Chỉ có 1 lời gọi (cộng tối đa 1 lần sửa), không stream, không có tiến trình cần đồng bộ — đơn giản hơn mà vẫn giữ
  bất biến "chỉ công bố sau cổng an toàn". Người trả lời lá của ngày là thầy bói duy nhất (không có Trưởng thầy).
- **Schema:** nâng `schema_version` 1 → 2 một lần cho cả `kind` (M6) và `followups` (M7).
