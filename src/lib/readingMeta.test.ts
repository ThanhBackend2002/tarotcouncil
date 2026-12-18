import { describe, expect, it } from "vitest";
import type { Card, ReadingSummary } from "./contracts";
import { drawCounts, drawHistory, filterCards, NO_LIBRARY_FILTER } from "./library";
import {
  activeFilterCount,
  arrange,
  checkTags,
  emptyMeta,
  fold,
  META_LIMITS,
  NO_FILTER,
  notesLength,
  tagCounts,
  withMeta,
  type JournalEntry,
  type ReadingMeta,
} from "./readingMeta";

const summary = (p: Partial<ReadingSummary>): ReadingSummary => ({
  id: Math.random().toString(36).slice(2),
  kind: "normal",
  created_at: "2026-12-01T10:00:00Z",
  question: "q",
  spread_id: "three",
  status: "done",
  cards: [],
  summary: "",
  ...p,
});
const meta = (p: Partial<ReadingMeta>): ReadingMeta => ({ ...emptyMeta(), ...p });
const entry = (s: Partial<ReadingSummary>, m: Partial<ReadingMeta> | null = null): JournalEntry => ({ summary: summary(s), meta: m && meta(m) });

describe("fold / thẻ / ghi chú", () => {
  it("bỏ dấu tiếng Việt kể cả đ", () => {
    expect(fold("Đường Đi Ở Đâu")).toBe("duong di o dau");
    expect(fold("Ngôi Sao")).toBe("ngoi sao");
  });

  it("chuẩn hoá thẻ như Rust: #, khoảng trắng, trùng không dấu", () => {
    const r = checkTags(["  #Tình  yêu ", "tinh yeu", "", "#", "Công\nviệc"]);
    expect(r).toEqual({ ok: true, tags: ["Tình yêu", "Công việc"] });
  });

  it("từ chối thẻ quá dài / quá nhiều thay vì cắt âm thầm; đếm theo ký tự", () => {
    expect(checkTags(["x".repeat(META_LIMITS.tagChars + 1)]).ok).toBe(false);
    expect(checkTags(["ê".repeat(META_LIMITS.tagChars)]).ok).toBe(true);
    expect(checkTags(Array.from({ length: META_LIMITS.tags + 1 }, (_, i) => `t${i}`)).ok).toBe(false);
    expect(checkTags(Array.from({ length: META_LIMITS.tags }, (_, i) => `t${i}`)).ok).toBe(true);
  });

  it("đếm ghi chú theo ký tự Unicode và CRLF = 1", () => {
    expect(notesLength("ố".repeat(3))).toBe(3);
    expect(notesLength("a\r\nb")).toBe(3);
    expect(notesLength("😀")).toBe(1);
  });
});

describe("lọc Nhật ký", () => {
  const a = entry({ cards: [["Ngôi Sao", true]], spread_id: "one" }, { pinned: true, tags: ["Tình yêu"], notes: "x" });
  const b = entry({ cards: [["Ngôi Sao", false], ["Mặt Trăng", true]], status: "failed" }, { tags: ["tinh yeu", "Việc"] });
  const c = entry({ kind: "daily", cards: [["Mặt Trời", false]] });
  const all = [c, b, a];

  it("không lọc → ghim lên đầu, giữ thứ tự còn lại", () => {
    expect(arrange(all, NO_FILTER)).toEqual([a, c, b]);
    expect(activeFilterCount(NO_FILTER)).toBe(0);
  });

  it("lọc ghim / ghi chú / thẻ (không dấu) / trạng thái / kiểu trải / kiểu lượt", () => {
    expect(arrange(all, { ...NO_FILTER, pinnedOnly: true })).toEqual([a]);
    expect(arrange(all, { ...NO_FILTER, withNotes: true })).toEqual([a]);
    expect(arrange(all, { ...NO_FILTER, tag: "TÌNH YÊU" })).toEqual([a, b]);
    expect(arrange(all, { ...NO_FILTER, status: "failed" })).toEqual([b]);
    expect(arrange(all, { ...NO_FILTER, spreadId: "one" })).toEqual([a]);
    expect(arrange(all, { ...NO_FILTER, kind: "daily" })).toEqual([c]);
  });

  it("lá + chiều: chiều áp lên đúng lá đã chọn", () => {
    expect(arrange(all, { ...NO_FILTER, card: "Ngôi Sao" })).toEqual([a, b]);
    expect(arrange(all, { ...NO_FILTER, card: "Ngôi Sao", orientation: "reversed" })).toEqual([a]);
    expect(arrange(all, { ...NO_FILTER, card: "Ngôi Sao", orientation: "upright" })).toEqual([b]);
    // Chỉ chiều: lá ngược bất kỳ.
    expect(arrange(all, { ...NO_FILTER, orientation: "reversed" })).toEqual([a, b]);
  });

  it("tổ hợp lọc + đếm bộ lọc đang bật", () => {
    const f = { ...NO_FILTER, tag: "Việc", status: "failed" as const };
    expect(arrange(all, f)).toEqual([b]);
    expect(activeFilterCount(f)).toBe(2);
  });

  it("tagCounts gộp theo không dấu, nhiều nhất trước", () => {
    expect(tagCounts(all)).toEqual([
      { tag: "tinh yeu", count: 2 }, // giữ cách viết gặp đầu tiên
      { tag: "Việc", count: 1 },
    ]);
  });

  it("withMeta cập nhật cục bộ; meta rỗng → null (khớp Rust xoá file)", () => {
    const next = withMeta(all, a.summary.id, meta({ pinned: false }));
    expect(next.find((e) => e.summary.id === a.summary.id)?.meta).toBeNull();
    expect(withMeta(all, c.summary.id, meta({ pinned: true }))[0]!.meta?.pinned).toBe(true);
  });
});

const card = (p: Partial<Card>): Card => ({
  id: "x",
  arcana: "major",
  suit: null,
  rank: 0,
  name_vi: "Kẻ Khờ",
  name_en: "The Fool",
  keywords_upright: ["khởi đầu"],
  keywords_reversed: ["liều lĩnh"],
  meaning_upright: "",
  meaning_reversed: "",
  element: "air",
  art_key: "m00",
  ...p,
});

describe("thư viện", () => {
  const deck = [
    card({}),
    card({ id: "w1", arcana: "minor", suit: "wands", name_vi: "Át Gậy", name_en: "Ace of Wands", element: "fire", keywords_upright: ["Sáng tạo"], keywords_reversed: [] }),
    card({ id: "c1", arcana: "minor", suit: "cups", name_vi: "Át Cốc", name_en: "Ace of Cups", element: "water", keywords_upright: ["Cảm xúc"], keywords_reversed: [] }),
  ];

  it("tìm không dấu theo tên Việt/Anh/từ khoá, mọi từ phải khớp", () => {
    const f = (query: string) => filterCards(deck, { ...NO_LIBRARY_FILTER, query }).map((c) => c.id);
    expect(f("ke kho")).toEqual(["x"]);
    expect(f("ace")).toEqual(["w1", "c1"]);
    expect(f("ace cam xuc")).toEqual(["c1"]);
    expect(f("lieu linh")).toEqual(["x"]);
    expect(f("không có")).toEqual([]);
  });

  it("lọc Ẩn chính/phụ, chất, nguyên tố", () => {
    expect(filterCards(deck, { ...NO_LIBRARY_FILTER, arcana: "major" }).map((c) => c.id)).toEqual(["x"]);
    expect(filterCards(deck, { ...NO_LIBRARY_FILTER, suit: "cups" }).map((c) => c.id)).toEqual(["c1"]);
    expect(filterCards(deck, { ...NO_LIBRARY_FILTER, element: "fire" }).map((c) => c.id)).toEqual(["w1"]);
  });

  it("lịch sử rút đếm xuôi/ngược và liệt kê lần gần nhất", () => {
    const es = [
      entry({ id: "1", cards: [["Kẻ Khờ", false]] }),
      entry({ id: "2", cards: [["Kẻ Khờ", true], ["Át Gậy", false]] }),
    ];
    const h = drawHistory(es, deck[0]!);
    expect([h.upright, h.reversed, h.recent.map((r) => r.id)]).toEqual([1, 1, ["1", "2"]]);
    expect(drawCounts(es).get("Át Gậy")).toBe(1);
    expect(drawHistory([], deck[0]!).recent).toEqual([]);
  });
});
