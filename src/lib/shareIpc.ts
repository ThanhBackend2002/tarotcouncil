// Lưu ảnh PNG chia sẻ qua lệnh Rust `export_share_png` (src-tauri/src/share_png.rs).
// Body của request là byte PNG thô; Rust kiểm tra cấu trúc, bỏ chunk phụ, mở hộp thoại lưu và ghi file.

import { invoke } from "@tauri-apps/api/core";
import type { CommandError } from "./contracts";
import { inTauri, toCommandError } from "./ipc";

/** Trả đường dẫn đã ghi; `null` = người dùng đóng hộp thoại lưu. */
export async function saveSharePng(png: Uint8Array): Promise<string | null> {
  if (!inTauri()) {
    throw { kind: "internal", message: "Lưu ảnh chỉ chạy trong app — hãy mở bằng `npm run tauri dev`." } satisfies CommandError;
  }
  try {
    return await invoke<string | null>("export_share_png", png);
  } catch (e) {
    throw toCommandError(e);
  }
}
