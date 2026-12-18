#!/bin/sh
# Cargo runner (macOS, xem src-tauri/.cargo/config.toml): ký binary dev bằng chứng chỉ tự ký
# cố định trước khi chạy. Binary ký ad-hoc bị Keychain nhận diện theo hash → mỗi lần build lại
# là "app khác" và hỏi mật khẩu. Ký bằng chứng chỉ cố định → designated requirement không đổi
# → bấm "Always Allow" một lần là đủ.
#
# Không có chứng chỉ (máy khác, CI) → chạy bình thường, không ký.
# Đổi tên chứng chỉ: TAROTCOUNCIL_SIGN_IDENTITY=...
IDENTITY="${TAROTCOUNCIL_SIGN_IDENTITY:-tarotcouncil-dev}"
BIN="$1"

# Chỉ ký binary app (bỏ qua binary test `tarotcouncil-<hash>`).
if [ "$(basename "$BIN")" = "tarotcouncil" ] && security find-certificate -c "$IDENTITY" >/dev/null 2>&1; then
  codesign -f -s "$IDENTITY" -i com.tarotcouncil.app "$BIN" >/dev/null 2>&1 \
    || echo "dev-sign-run: không ký được bằng '$IDENTITY' — chạy bản ký ad-hoc" >&2
fi

[ -n "$DEV_SIGN_ONLY" ] && exit 0
exec "$@"
