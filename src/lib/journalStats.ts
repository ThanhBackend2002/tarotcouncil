/** Thống kê Nhật ký (plan v4 §4) — tính cục bộ từ danh sách tóm tắt, không telemetry. */
import type { ReadingSummary } from "./contracts";

export interface CardCount { name: string; count: number; reversed: number }
export interface Bucket { key: string; count: number }

export interface JournalStats {
  /** Số lượt có ít nhất 1 lá (bỏ lượt `support`). */
  readings: number;
  cards: number;
  /** Tỉ lệ lá ngược trên tổng số lá (null khi chưa có lá nào). */
  reversedShare: number | null;
  topCards: CardCount[];
  bySpread: Bucket[];
  /** `months` tháng gần nhất (cũ → mới), tháng trống = 0. Key `YYYY-MM` theo giờ máy. */
  byMonth: Bucket[];
}

export const monthKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export function journalStats(items: readonly ReadingSummary[], { top = 10, months = 12, now = new Date() } = {}): JournalStats {
  const counted = items.filter((r) => r.status !== "support" && r.cards.length > 0);
  const cards = new Map<string, CardCount>();
  const spreads = new Map<string, number>();
  const monthsMap = new Map<string, number>();
  let total = 0;
  let reversed = 0;

  for (const r of counted) {
    spreads.set(r.spread_id, (spreads.get(r.spread_id) ?? 0) + 1);
    const mk = monthKey(new Date(r.created_at));
    monthsMap.set(mk, (monthsMap.get(mk) ?? 0) + 1);
    for (const [name, rev] of r.cards) {
      const c = cards.get(name) ?? { name, count: 0, reversed: 0 };
      c.count += 1;
      if (rev) c.reversed += 1;
      cards.set(name, c);
      total += 1;
      if (rev) reversed += 1;
    }
  }

  const byMonth: Bucket[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const key = monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1));
    byMonth.push({ key, count: monthsMap.get(key) ?? 0 });
  }

  return {
    readings: counted.length,
    cards: total,
    reversedShare: total ? reversed / total : null,
    // Hoà thì theo tên để thứ tự ổn định giữa các lần mở.
    topCards: [...cards.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "vi")).slice(0, top),
    bySpread: [...spreads].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key)),
    byMonth,
  };
}
