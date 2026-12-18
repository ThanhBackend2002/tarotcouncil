# TarotCouncil

Ứng dụng desktop bốc bài và luận giải tarot: bạn nhập câu hỏi, chọn kiểu trải, tự bốc lá từ bộ bài đã tráo,
rồi một "hội đồng thầy bói" AI luận giải và Trưởng thầy tổng hợp. Chỉ mang tính giải trí.

Kế hoạch: [plancouncil-a1654060-v3.md](plancouncil-a1654060-v3.md) · [upgrade-plan-v4.md](upgrade-plan-v4.md) · [v5 — Nocturne (đề xuất bàn bài 3D)](upgrade-plan-v5.md) · Đồng bộ upstream: [UPSTREAM.md](UPSTREAM.md)

## Nocturne · 0.4.0 nội bộ

[Trang đầu](docs/nocturne/home.jpg) · [Bốc bài](docs/nocturne/draw.jpg) · [Xem nghĩa](docs/nocturne/result.jpg) · [Thư viện](docs/nocturne/library.jpg)

- **Thử bàn bài**: ba lá cố định, không ghi Nhật ký hay gọi AI. Lượt thật có thể bốc mà không cần key. Bấm **Mời hội đồng luận giải** để gọi AI. **Lá của ngày** vẫn có thể tự luận giải nếu đã đồng ý trước đó.
- **Cài đặt → Giao diện**: chọn WebGL Cao/Cân bằng, Nhẹ (DOM), hoặc Tự động. Tự động ưu tiên Cân bằng trên Mac có ít nhất 4 luồng và Nhẹ ở nơi khác. Dùng nút mặt trời/trăng trên bàn; âm thanh mặc định tắt. Bàn pixel chỉ áp dụng cho mẫu dựng sẵn.
- **Trải riêng**: nhân bản mẫu, kéo hoặc dùng phím mũi tên để đặt 1–10 lá. Mẫu lưu trong localStorage của WebView; mỗi lượt riêng giữ bản chụp trong JSON. Đổi hoặc xóa mẫu không làm đổi lịch sử.
- **Nhật ký**: ghim, thẻ, ghi chú cục bộ trong `reading_meta/` (không mã hóa). Không gửi ghi chú cho AI hay đưa vào ảnh và Markdown. Xóa lượt cũng xóa ghi chú của lượt. Danh sách mới lấy tối đa 5.000 lượt gần nhất; thống kê lấy 1.000 lượt. Khi sao lưu, giữ cả thư mục `readings/` và `reading_meta/`.
- **Xuất ảnh**: kiểm tra bản xem trước và nhãn vị trí trước khi lưu. Câu hỏi tắt sẵn. **Thư viện** tra cứu 78 lá không cần kết nối mạng.

## Trạng thái

| Mốc | Nội dung | Trạng thái |
|---|---|---|
| M0 | Fork surgery từ PlanCouncil, cách ly dữ liệu + keyring, cấu hình provider/thầy bói | ✅ |
| M1 | `deck.rs` (78 lá, nghĩa vi 60–100 từ), `draw.rs` ChaCha20 + golden test, `safety.rs` + corpus, `SupportScreen`, hậu kiểm, `PrivacyNotice` | ✅ |
| M2 | Trải 3/5 lá, 1–4 thầy bói + Trưởng thầy, `DeckFan`, `ReadingRoom`, Nhật ký + FTS5, khôi phục sau crash, `verify_reading` | ✅ |
| M3 | Celtic Cross, hiệu ứng tráo / lật | ✅ |
| M4 | Nâng dependency (TS 7, motion 15, reqwest 0.13, keyring 4, rand 0.10, edition 2024…), CI `verify` 3 OS, Dependabot — [plan v4](upgrade-plan-v4.md) | ✅ (chờ CI chạy lần đầu) |
| M5 | Cảnh báo `http://` trên UI, test frontend, rà a11y quạt bài / hội thoại | 🟡 phần code xong — còn `support.json` và review 156 nghĩa (việc của người) |
| M6 | Lá của ngày, thống kê Nhật ký, xuất Markdown | ✅ |
| M7 | Hỏi tiếp tối đa 3 câu (qua cổng an toàn + hậu kiểm) | ✅ |
| M8 | Bản 0.2.0: version, [CHANGELOG](CHANGELOG.md), hướng dẫn ký số / cập nhật tự động | 🟡 chưa phát hành — chờ M5 (việc của người) và chứng chỉ ký số |

**Khác plan (đã thống nhất):** dùng ảnh Rider–Waite–Smith 1909 (public domain) thay cho lá pixel-art tự sinh —
nên không có bước "22 sprite Major"; thêm 2 kiểu trải 5 lá (Tình cảm, Công việc).

## Luồng một lượt đọc

1. `create_reading` — kiểm tra câu hỏi (3–500 ký tự), lọc an toàn (trúng nhóm tự hại → `SupportScreen`,
   không đọc), seed 32 byte → Fisher–Yates trên ChaCha20 → `deck_order` + `reversed_flags`.
2. `draw_card(fan_index)` — chỉ số cố định trong quạt; ghi atomic rồi mới trả lá (lỗi ghi → không lật).
3. `interpret_reading` — pha 1 các thầy bói song song, output giữ trong Rust tới khi xong cả; cổng an toàn
   (`crisis` / từ khoá) → bỏ mọi output; hậu kiểm (schema + cặp vị trí/lá) có retry 1 lần; ghi rồi mới emit.
   Pha 2 Trưởng thầy tổng hợp, disclaimer bắt buộc theo nhóm y tế / tài chính / pháp lý.
4. Event `reading-event` `{reading_id, attempt_id, seq, ts, payload}` — client lọc attempt/seq, hở seq thì đệm
   và đồng bộ lại bằng snapshot `get_reading`.

## Kiến trúc

- **Rust (`src-tauri/src`)** — mọi lời gọi AI chạy ở đây; UI không bao giờ chạm API key.
  `deck` · `spreads` · `draw` · `table` (bàn bốc bài) · `safety` · `validate` · `prompts` · `reading_orchestrator` ·
  `events` (`ReadingEmitter`) · `journal` (JSON + FTS5) · `support` · `config` / `roster` / `secrets` / `storage` ·
  `llm_client` / `budget` / `cost` / `health` (từ PlanCouncil).
- **Dữ liệu:** `src-tauri/assets/deck_vi.json` (78 lá, nghĩa tiếng Việt tự viết), `assets/support.json`
  (đường dây hỗ trợ — chỉ hiển thị mục có `verified_at` trong 12 tháng; hiện để trống, cần người xác minh).
  Corpus test: `src-tauri/tests/safety_vi.jsonl`, `src-tauri/tests/validate_fp.jsonl`.
- **React (`src`)** — React 19, zustand, motion, Tailwind v4. `components/tarot/*` (AskPanel, DeckFan, TarotCard,
  ReadingRoom, ReadingResult, JournalView, PrivacyNotice, SupportScreen), `lib/readingSync.ts` (đồng bộ event).

Dữ liệu lưu tại `%APPDATA%\tarotcouncil\` (Windows), `~/Library/Application Support/tarotcouncil/` (macOS),
`~/.config/tarotcouncil/` (Linux). Keyring service: `com.tarotcouncil.app`. Hoàn toàn tách khỏi PlanCouncil.

## Phát triển

```sh
npm ci
npm run tauri dev      # chạy app
npm run lab:m9         # bàn thử WebGL/DOM độc lập, chỉ dùng dữ liệu mẫu
npm run lab:m9 -- --bench-m9  # thay lệnh trên để đo tự động 6 cảnh × 30 giây
npm run verify         # cargo test + clippy -D warnings + vitest + tsc
npm run build:win      # hoặc build:mac / build:linux
```

> Windows: nếu `vitest` báo `Cannot read properties of undefined (reading 'config')`, terminal đang ở đường dẫn
> ổ đĩa chữ thường (`c:\…`). Mở lại terminal ở `C:\…` rồi chạy lại.

## Phát hành

Bản 0.4.0 **chưa được phát hành**: cần `support.json` có mục đã xác minh, review 156 nghĩa, thử nghiệm trên 3 hệ điều hành và chuẩn bị chứng chỉ (xem dưới).
Khi đủ điều kiện: push tag `v0.4.0` → workflow `Build apps` dựng bộ cài cho 3 OS (mục Artifacts).

Các bước cần chứng chỉ / khoá của chủ dự án (không commit vào repo, đặt trong GitHub Secrets):

- **macOS — ký số + notarize** (theo [tài liệu Tauri v2](https://v2.tauri.app/distribute/sign/macos/)): cần tài khoản
  Apple Developer. Đặt `APPLE_CERTIFICATE` (file `.p12` dạng base64), `APPLE_CERTIFICATE_PASSWORD`,
  `APPLE_SIGNING_IDENTITY`, cùng `APPLE_ID` + `APPLE_PASSWORD` (app-specific password) + `APPLE_TEAM_ID`, rồi truyền
  vào bước build của job macOS trong `build.yml`. Chưa có thì bản `.dmg` chưa ký: người dùng mở bằng chuột phải › Open.
- **Windows — ký số**: cần chứng chỉ code signing; cấu hình `bundle.windows` trong `tauri.conf.json`
  ([tài liệu](https://v2.tauri.app/distribute/sign/windows/)). Chưa có thì SmartScreen sẽ cảnh báo khi cài.
- **Cập nhật tự động** ([plugin updater](https://v2.tauri.app/plugin/updater/)): tạo cặp khoá bằng
  `npm run tauri signer generate -- -w ~/.tauri/tarotcouncil.key` (giữ khoá riêng ngoài repo), đặt
  `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` trong Secrets, thêm `tauri-plugin-updater`, khoá
  công khai + endpoint GitHub Releases vào `tauri.conf.json`, `bundle.createUpdaterArtifacts: true`. Theo plan v4: người
  dùng tự bấm cập nhật, không cài ngầm. Chưa tích hợp vì cần khoá của chủ dự án.

## Việc cần người làm

- Review nội dung 156 nghĩa trong `deck_vi.json` theo checklist (nhất quán, không chép sách có bản quyền) — plan §4.
- Điền `assets/support.json` bằng các đường dây hỗ trợ đã gọi kiểm tra trực tiếp (kèm `verified_at`).
- Thử nghiệm quạt 78 lá với người dùng thật (chuột + bàn phím) — plan §2 DeckFan.
