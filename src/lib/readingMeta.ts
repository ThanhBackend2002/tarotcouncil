// Ghim / thẻ / ghi chú riêng theo `reading_id` (M14). Lưu cục bộ trong Rust (`reading_meta.rs`),
// tách khỏi JSON lượt đọc: không vào FTS, prompt, log, xuất Markdown/PNG. Mirror kiểu Rust.
// Module này tự gọi `invoke` (không chạm `ipc.ts`) và chứa phần lọc thuần để test được.

import { invoke } from "@tauri-apps/api/core";
import type { ReadingKind, ReadingStatus, ReadingSummary } from "./contracts";
import { inTauri, toCommandError } from "./ipc";

export const META_LIMITS = { notes: 4000, tags: 8, tagChars: 24 } as const;

export interface ReadingMeta {
  pinned: boolean;
  tags: string[];
  notes: string;
  updated_at: string | null;
}
export interface MetaPatch {
  pinned?: boolean;
  tags?: string[];
  notes?: string;
}
export interface JournalEntry {
  summary: ReadingSummary;
  meta: ReadingMeta | null;
}
export interface JournalOverview {
  entries: JournalEntry[];
  /** Số lượt trong toàn Nhật ký (không áp dụng tìm kiếm), tối đa `max`. */
  total: number;
  /** Nhật ký có hơn `max` lượt: các lượt cũ nhất không nằm trong danh sách. */
  truncated: boolean;
  /** Chỉ mục FTS không dùng được: tìm hẹp hơn (không có nội dung lời giải). */
  search_degraded: boolean;
  max: number;
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!inTauri()) throw { kind: "internal", message: "Không chạy trong Tauri — hãy mở app bằng `npm run tauri dev`." };
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    throw toCommandError(e);
  }
}

export const metaIpc = {
  /** Toàn bộ lượt (không cắt ở 1.000) + ghim/thẻ/ghi chú; `query` rỗng = tất cả. */
  overview: (query?: string) => call<JournalOverview>("journal_overview", { query: query?.trim() || undefined }),
  get: (readingId: string) => call<ReadingMeta>("get_reading_meta", { reading_id: readingId }),
  /** Chỉ trường có mặt mới đổi. Lỗi `invalid` (quá dài/quá nhiều) không đổi gì. */
  set: (readingId: string, patch: MetaPatch) => call<ReadingMeta>("set_reading_meta", { reading_id: readingId, patch }),
};

// ───────────────────────────── Thuần (test được) ─────────────────────────────

/** Bỏ dấu + hạ chữ thường (khớp `normalize::fold` của Rust cho tiếng Việt). */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d");
}

export const emptyMeta = (): ReadingMeta => ({ pinned: false, tags: [], notes: "", updated_at: null });

/** Chuẩn hoá thẻ giống Rust: gộp khoảng trắng, bỏ `#` đầu, bỏ rỗng, bỏ trùng (không phân biệt dấu/hoa). */
export function normalizeTag(raw: string): string {
  return raw.replace(/[\p{Cc}\s]+/gu, " ").trim().replace(/^#+/, "").trim();
}

export type TagCheck = { ok: true; tags: string[] } | { ok: false; error: string };

export function checkTags(raw: string[]): TagCheck {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const r of raw) {
    const t = normalizeTag(r);
    if (!t) continue;
    const n = [...t].length;
    if (n > META_LIMITS.tagChars) return { ok: false, error: `Thẻ “${t}” dài ${n} ký tự — tối đa ${META_LIMITS.tagChars}.` };
    if (seen.has(fold(t))) continue;
    seen.add(fold(t));
    tags.push(t);
  }
  if (tags.length > META_LIMITS.tags) return { ok: false, error: `Tối đa ${META_LIMITS.tags} thẻ cho mỗi lượt đọc.` };
  return { ok: true, tags };
}

export function notesLength(s: string): number {
  return [...s.replace(/\r\n?/g, "\n")].length;
}

export interface JournalFilter {
  pinnedOnly: boolean;
  withNotes: boolean;
  /** Thẻ (so khớp không dấu); null = mọi thẻ. */
  tag: string | null;
  status: ReadingStatus | "all";
  spreadId: string | "all";
  kind: ReadingKind | "all";
  /** `name_vi` của lá; "" = không lọc theo lá. */
  card: string;
  orientation: "any" | "upright" | "reversed";
}

export const NO_FILTER: JournalFilter = {
  pinnedOnly: false,
  withNotes: false,
  tag: null,
  status: "all",
  spreadId: "all",
  kind: "all",
  card: "",
  orientation: "any",
};

export function activeFilterCount(f: JournalFilter): number {
  return [f.pinnedOnly, f.withNotes, f.tag !== null, f.status !== "all", f.spreadId !== "all", f.kind !== "all", f.card !== "", f.orientation !== "any"].filter(
    Boolean,
  ).length;
}

/** Hướng áp lên lá đã chọn; nếu chưa chọn lá thì áp lên bất kỳ lá nào trong lượt. */
export function matchesFilter(e: JournalEntry, f: JournalFilter): boolean {
  const { summary: s, meta: m } = e;
  if (f.pinnedOnly && !m?.pinned) return false;
  if (f.withNotes && !m?.notes) return false;
  if (f.tag !== null && !(m?.tags ?? []).some((t) => fold(t) === fold(f.tag!))) return false;
  if (f.status !== "all" && s.status !== f.status) return false;
  if (f.spreadId !== "all" && s.spread_id !== f.spreadId) return false;
  if (f.kind !== "all" && s.kind !== f.kind) return false;
  if (f.card || f.orientation !== "any") {
    const wantRev = f.orientation === "reversed";
    const ok = s.cards.some(([name, rev]) => (!f.card || name === f.card) && (f.orientation === "any" || rev === wantRev));
    if (!ok) return false;
  }
  return true;
}

/** Lượt đã ghim lên đầu; trong mỗi nhóm giữ thứ tự mới → cũ của Rust (sort ổn định). */
export function arrange(entries: JournalEntry[], f: JournalFilter): JournalEntry[] {
  const kept = entries.filter((e) => matchesFilter(e, f));
  return [...kept.filter((e) => e.meta?.pinned), ...kept.filter((e) => !e.meta?.pinned)];
}

export interface TagCount {
  tag: string;
  count: number;
}

/** Mọi thẻ đang dùng (gộp theo dạng không dấu, giữ cách viết gặp đầu tiên), nhiều nhất trước. */
export function tagCounts(entries: JournalEntry[]): TagCount[] {
  const m = new Map<string, TagCount>();
  for (const e of entries)
    for (const t of e.meta?.tags ?? []) {
      const k = fold(t);
      const cur = m.get(k);
      if (cur) cur.count++;
      else m.set(k, { tag: t, count: 1 });
    }
  return [...m.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "vi"));
}

/** Gộp meta mới vào entries cục bộ (sau khi lưu) mà không phải tải lại toàn Nhật ký. */
export function withMeta(entries: JournalEntry[], id: string, meta: ReadingMeta): JournalEntry[] {
  const stored = meta.pinned || meta.tags.length > 0 || meta.notes !== "" ? meta : null;
  return entries.map((e) => (e.summary.id === id ? { ...e, meta: stored } : e));
}
