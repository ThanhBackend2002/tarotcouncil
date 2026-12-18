// Thư viện 78 lá (offline): lọc/tìm và lịch sử rút từ Nhật ký. Hàm thuần để test được.

import type { Arcana, Card, Element } from "./contracts";
import type { JournalEntry } from "./readingMeta";
import { fold } from "./readingMeta";

export type SuitKey = NonNullable<Card["suit"]>;

export const SUIT_LABEL: Record<SuitKey, string> = { wands: "Gậy", cups: "Cốc", swords: "Kiếm", pentacles: "Tiền" };
export const ELEMENT_LABEL: Record<Element, string> = { fire: "Lửa", water: "Nước", air: "Khí", earth: "Đất" };
export const ARCANA_LABEL: Record<Arcana, string> = { major: "Ẩn Chính", minor: "Ẩn Phụ" };

export interface LibraryFilter {
  query: string;
  arcana: Arcana | "all";
  suit: SuitKey | "all";
  element: Element | "all";
}

export const NO_LIBRARY_FILTER: LibraryFilter = { query: "", arcana: "all", suit: "all", element: "all" };

/** Mọi từ của `query` phải khớp (không dấu) tên Việt/Anh hoặc từ khoá xuôi/ngược. */
export function filterCards(cards: Card[], f: LibraryFilter): Card[] {
  const tokens = fold(f.query).split(/\s+/).filter(Boolean);
  return cards.filter((c) => {
    if (f.arcana !== "all" && c.arcana !== f.arcana) return false;
    if (f.suit !== "all" && c.suit !== f.suit) return false;
    if (f.element !== "all" && c.element !== f.element) return false;
    if (!tokens.length) return true;
    const hay = fold([c.name_vi, c.name_en, ...c.keywords_upright, ...c.keywords_reversed].join(" "));
    return tokens.every((t) => hay.includes(t));
  });
}

export interface DrawHistory {
  upright: number;
  reversed: number;
  /** Mới → cũ (theo thứ tự `entries`). */
  recent: { id: string; created_at: string; question: string; reversed: boolean }[];
}

/** Lịch sử rút của 1 lá trong Nhật ký (khớp theo `name_vi` — thứ duy nhất bản tóm tắt lưu). */
export function drawHistory(entries: JournalEntry[], card: Card): DrawHistory {
  const h: DrawHistory = { upright: 0, reversed: 0, recent: [] };
  for (const { summary: s } of entries) {
    for (const [name, rev] of s.cards) {
      if (name !== card.name_vi) continue;
      if (rev) h.reversed++;
      else h.upright++;
      h.recent.push({ id: s.id, created_at: s.created_at, question: s.question, reversed: rev });
    }
  }
  return h;
}

/** Số lần mỗi lá được rút (theo `name_vi`), để hiện chấm "đã rút" trên lưới. */
export function drawCounts(entries: JournalEntry[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const { summary: s } of entries) for (const [name] of s.cards) m.set(name, (m.get(name) ?? 0) + 1);
  return m;
}
