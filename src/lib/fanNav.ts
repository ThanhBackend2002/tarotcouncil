/** Điều hướng bàn phím trong quạt bài (DeckFan) — logic thuần, không phụ thuộc React. */

/** Bước nhảy của PageUp/PageDown. */
export const PAGE = 10;

export type FanKeyAction = { kind: "move"; to: number } | { kind: "pick"; index: number } | null;

/**
 * Hành động cho một phím trong quạt.
 * `remaining` = các chỉ số lá còn úp (tăng dần); `cursor` = lá đang chọn (có thể đã bị bốc).
 * Trả `null` với phím không xử lý — để trình duyệt giữ hành vi mặc định (Tab…).
 */
export function fanKeyAction(key: string, remaining: readonly number[], cursor: number): FanKeyAction {
  const step = STEPS[key];
  if (step !== undefined) {
    const pos = remaining.indexOf(cursor);
    const to = remaining[Math.min(remaining.length - 1, Math.max(0, pos + step))];
    return to === undefined ? null : { kind: "move", to };
  }
  if (key === "Enter" || key === " ") return { kind: "pick", index: cursor };
  return null;
}

const STEPS: Record<string, number> = {
  ArrowRight: 1,
  ArrowLeft: -1,
  PageDown: PAGE,
  PageUp: -PAGE,
  Home: -Infinity,
  End: Infinity,
};

/** Con trỏ luôn nằm trên một lá còn lại: lá vừa bị bốc → nhảy sang lá kế tiếp bên phải, hết thì lá cuối. */
export function snapCursor(remaining: readonly number[], cursor: number): number {
  if (!remaining.length || remaining.includes(cursor)) return cursor;
  return remaining.find((i) => i > cursor) ?? remaining[remaining.length - 1]!;
}
