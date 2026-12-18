//! Lưu ảnh PNG chia sẻ (plan v5 §2 — "Xuất ảnh"). Webview dựng ảnh bằng Canvas rồi gửi NGUYÊN byte PNG
//! sang đây; Rust kiểm tra cấu trúc, bỏ mọi chunk phụ không cần thiết (văn bản, EXIF, thời gian…),
//! mở hộp thoại lưu và tự ghi file. Webview không có quyền dialog/fs.
//!
//! Module này không biết gì về lượt đọc: nội dung ảnh (chỉ lá + tên vị trí, câu hỏi tùy chọn, không có lời AI,
//! ghi chú riêng hay khóa) do phía giao diện quyết định và hiển thị trước cho người dùng xem.

use std::path::PathBuf;

use serde::Serialize;

/// Trần kích thước file nhận từ webview.
pub const MAX_BYTES: usize = 12 * 1024 * 1024;
/// Cạnh tối thiểu / tối đa (px) của ảnh xuất.
pub const MIN_SIDE: u32 = 256;
pub const MAX_SIDE: u32 = 4096;

const SIGNATURE: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];

/// Chunk được giữ lại: bắt buộc + màu sắc/độ phân giải. Mọi chunk khác (tEXt, iTXt, zTXt, eXIf, tIME, …) bị bỏ.
const KEEP: [&[u8; 4]; 10] = [b"IHDR", b"PLTE", b"tRNS", b"IDAT", b"IEND", b"gAMA", b"cHRM", b"sRGB", b"iCCP", b"pHYs"];

#[derive(Debug, PartialEq, Eq, thiserror::Error)]
pub enum PngError {
    #[error("Dữ liệu không phải ảnh PNG")]
    NotPng,
    #[error("Ảnh lớn hơn giới hạn cho phép")]
    TooLarge,
    #[error("Kích thước ảnh nằm ngoài khoảng cho phép")]
    BadSize,
    #[error("Ảnh PNG bị hỏng")]
    Corrupt,
}

#[derive(Debug, Serialize, thiserror::Error)]
#[error("{message}")]
pub struct ShareError {
    kind: &'static str,
    message: String,
}

impl ShareError {
    fn invalid(message: impl Into<String>) -> Self {
        Self { kind: "invalid", message: message.into() }
    }
    fn internal(message: impl Into<String>) -> Self {
        Self { kind: "internal", message: message.into() }
    }
}

impl From<PngError> for ShareError {
    fn from(e: PngError) -> Self {
        Self::invalid(e.to_string())
    }
}

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = 0xFFFF_FFFFu32;
    for &b in bytes {
        crc ^= u32::from(b);
        for _ in 0..8 {
            crc = if crc & 1 == 1 { (crc >> 1) ^ 0xEDB8_8320 } else { crc >> 1 };
        }
    }
    !crc
}

fn be32(b: &[u8]) -> u32 {
    u32::from_be_bytes([b[0], b[1], b[2], b[3]])
}

/// Kiểm tra cấu trúc PNG (chữ ký, IHDR đầu tiên, CRC từng chunk, có IDAT, kết thúc ở IEND) và dựng lại file chỉ với
/// chunk trong `KEEP`. Dữ liệu thừa sau IEND bị bỏ. Trả `(png sạch, rộng, cao)`.
pub fn sanitize(bytes: &[u8]) -> Result<(Vec<u8>, u32, u32), PngError> {
    if bytes.len() > MAX_BYTES {
        return Err(PngError::TooLarge);
    }
    if bytes.len() < SIGNATURE.len() || bytes[..8] != SIGNATURE {
        return Err(PngError::NotPng);
    }
    let mut out = SIGNATURE.to_vec();
    let (mut pos, mut size, mut idat, mut first) = (8usize, (0u32, 0u32), false, true);
    loop {
        let head = bytes.get(pos..pos + 8).ok_or(PngError::Corrupt)?;
        let len = be32(head) as usize;
        let kind: [u8; 4] = [head[4], head[5], head[6], head[7]];
        let end = pos.checked_add(12).and_then(|v| v.checked_add(len)).ok_or(PngError::Corrupt)?;
        let chunk = bytes.get(pos..end).ok_or(PngError::Corrupt)?;
        if crc32(&chunk[4..8 + len]) != be32(&chunk[8 + len..]) {
            return Err(PngError::Corrupt);
        }
        if first {
            if &kind != b"IHDR" || len != 13 {
                return Err(PngError::Corrupt);
            }
            size = (be32(&chunk[8..]), be32(&chunk[12..]));
            if !(MIN_SIDE..=MAX_SIDE).contains(&size.0) || !(MIN_SIDE..=MAX_SIDE).contains(&size.1) {
                return Err(PngError::BadSize);
            }
            first = false;
        } else if &kind == b"IHDR" {
            return Err(PngError::Corrupt);
        }
        if &kind == b"IDAT" {
            idat = true;
        }
        if KEEP.iter().any(|k| **k == kind) {
            out.extend_from_slice(chunk);
        }
        pos = end;
        if &kind == b"IEND" {
            break;
        }
    }
    if !idat {
        return Err(PngError::Corrupt);
    }
    Ok((out, size.0, size.1))
}

/// `tarot-trai-bai-YYYY-MM-DD.png` — không chứa câu hỏi hay thông tin lượt đọc.
pub fn file_name(now: chrono::DateTime<chrono::Local>) -> String {
    format!("tarot-trai-bai-{}.png", now.format("%Y-%m-%d"))
}

fn with_png_extension(mut path: PathBuf) -> PathBuf {
    if !path.extension().is_some_and(|e| e.eq_ignore_ascii_case("png")) {
        path.set_extension("png");
    }
    path
}

/// Lưu ảnh PNG chia sẻ. Body của request là byte PNG thô (JS: `invoke("export_share_png", uint8array)`).
/// Trả đường dẫn đã ghi, `None` nếu người dùng huỷ hộp thoại.
#[tauri::command]
pub async fn export_share_png(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Result<Option<String>, ShareError> {
    use tauri_plugin_dialog::DialogExt;
    let tauri::ipc::InvokeBody::Raw(raw) = request.body() else {
        return Err(ShareError::invalid("Thiếu dữ liệu ảnh PNG"));
    };
    let (png, _, _) = sanitize(raw)?;
    let name = file_name(chrono::Local::now());
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Lưu ảnh trải bài").set_file_name(name).add_filter("Ảnh PNG", &["png"]).blocking_save_file()
    })
    .await
    .map_err(|e| ShareError::internal(e.to_string()))?;
    let Some(fp) = picked else { return Ok(None) };
    let selected = fp.into_path().map_err(|e| ShareError::internal(e.to_string()))?;
    let path = with_png_extension(selected.clone());
    let shown = path.display().to_string();
    tauri::async_runtime::spawn_blocking(move || {
        use std::io::Write;
        // The dialog only confirmed replacement for the exact path the user selected.
        if path != selected {
            let mut file = std::fs::File::create_new(path)?;
            file.write_all(&png)
        } else {
            crate::storage::write_atomic(&path, &png, false)
        }
    })
        .await
        .map_err(|e| ShareError::internal(e.to_string()))?
        .map_err(|e| ShareError::internal(format!("Không ghi được file: {e}")))?;
    log::info!("export_share_png");
    Ok(Some(shown))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut v = (data.len() as u32).to_be_bytes().to_vec();
        let mut body = kind.to_vec();
        body.extend_from_slice(data);
        v.extend_from_slice(&body);
        v.extend_from_slice(&crc32(&body).to_be_bytes());
        v
    }

    fn ihdr(w: u32, h: u32) -> Vec<u8> {
        let mut d = w.to_be_bytes().to_vec();
        d.extend_from_slice(&h.to_be_bytes());
        d.extend_from_slice(&[8, 6, 0, 0, 0]);
        chunk(b"IHDR", &d)
    }

    fn png(parts: &[Vec<u8>]) -> Vec<u8> {
        let mut v = SIGNATURE.to_vec();
        for p in parts {
            v.extend_from_slice(p);
        }
        v
    }

    fn basic() -> Vec<Vec<u8>> {
        vec![ihdr(1600, 1000), chunk(b"IDAT", &[1, 2, 3]), chunk(b"IEND", &[])]
    }

    #[test]
    fn crc_matches_known_vector() {
        assert_eq!(crc32(b"IEND"), 0xAE42_6082);
    }

    #[test]
    fn keeps_a_clean_png_byte_for_byte() {
        let src = png(&basic());
        let (out, w, h) = sanitize(&src).unwrap();
        assert_eq!((w, h), (1600, 1000));
        assert_eq!(out, src);
    }

    #[test]
    fn strips_text_exif_and_trailing_bytes() {
        let mut parts = basic();
        parts.insert(1, chunk(b"tEXt", b"Comment\0cau hoi rieng tu"));
        parts.insert(1, chunk(b"eXIf", b"MM\0*"));
        parts.insert(1, chunk(b"sRGB", &[0]));
        let mut src = png(&parts);
        src.extend_from_slice(b"trailing secret");
        let (out, _, _) = sanitize(&src).unwrap();
        assert_eq!(out, png(&[ihdr(1600, 1000), chunk(b"sRGB", &[0]), chunk(b"IDAT", &[1, 2, 3]), chunk(b"IEND", &[])]));
        assert!(!out.windows(4).any(|w| w == b"tEXt" || w == b"eXIf"));
    }

    #[test]
    fn rejects_non_png_and_corrupt_data() {
        assert_eq!(sanitize(b"GIF89a....").unwrap_err(), PngError::NotPng);
        assert_eq!(sanitize(&[]).unwrap_err(), PngError::NotPng);
        let mut bad_crc = png(&basic());
        let n = bad_crc.len();
        bad_crc[n - 1] ^= 0xFF;
        assert_eq!(sanitize(&bad_crc).unwrap_err(), PngError::Corrupt);
        // Thiếu IEND.
        assert_eq!(sanitize(&png(&basic()[..2])).unwrap_err(), PngError::Corrupt);
        // Không có IDAT.
        assert_eq!(sanitize(&png(&[ihdr(800, 600), chunk(b"IEND", &[])])).unwrap_err(), PngError::Corrupt);
        // Chunk đầu không phải IHDR.
        assert_eq!(sanitize(&png(&[chunk(b"IDAT", &[1]), chunk(b"IEND", &[])])).unwrap_err(), PngError::Corrupt);
        // Độ dài chunk khai báo vượt dữ liệu.
        let mut long = png(&basic());
        long[8..12].copy_from_slice(&u32::MAX.to_be_bytes());
        assert_eq!(sanitize(&long).unwrap_err(), PngError::Corrupt);
    }

    #[test]
    fn enforces_size_limits() {
        for (w, h) in [(100, 1000), (1600, 20_000), (0, 0)] {
            let src = png(&[ihdr(w, h), chunk(b"IDAT", &[1]), chunk(b"IEND", &[])]);
            assert_eq!(sanitize(&src).unwrap_err(), PngError::BadSize, "{w}x{h}");
        }
        let mut huge = png(&basic());
        huge.resize(MAX_BYTES + 1, 0);
        assert_eq!(sanitize(&huge).unwrap_err(), PngError::TooLarge);
    }

    #[test]
    fn file_name_carries_only_the_date() {
        let t = chrono::TimeZone::with_ymd_and_hms(&chrono::Local, 2026, 12, 19, 8, 30, 0).unwrap();
        assert_eq!(file_name(t), "tarot-trai-bai-2026-12-19.png");
    }

    #[test]
    fn forces_png_extension() {
        assert_eq!(with_png_extension(PathBuf::from("/tmp/a")), PathBuf::from("/tmp/a.png"));
        assert_eq!(with_png_extension(PathBuf::from("/tmp/a.PNG")), PathBuf::from("/tmp/a.PNG"));
        assert_eq!(with_png_extension(PathBuf::from("/tmp/a.md")), PathBuf::from("/tmp/a.png"));
    }
}
