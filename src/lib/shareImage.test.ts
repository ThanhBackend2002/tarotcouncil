import { describe, expect, it } from "vitest";
import type { Draw, Spread, SpreadPosition } from "./contracts";
import { boardHeight, cardBounds, cleanText, fitText, layoutShare, shareAlt, shareContents, shareGate, wrapLines } from "./shareImage";

/** Đo giả: mỗi ký tự rộng 10 px. */
const measure = (s: string) => [...s].length * 10;

const pos = (coords: [number, number, number?][]): SpreadPosition[] =>
  coords.map(([x, y, rotation], index) => ({ index, x, y, rotation: rotation ?? 0, label_vi: `Vị trí ${index + 1}`, meaning_hint: "" }));

// Toạ độ khớp src-tauri/src/spreads.rs.
const spread = (id: string, coords: [number, number, number?][]): Spread => ({ id, name_vi: id, description_vi: "", positions: pos(coords) });
const SPREADS = {
  one: spread("one", [[0.5, 0.5]]),
  three: spread("three", [[0.22, 0.5], [0.5, 0.5], [0.78, 0.5]]),
  love5: spread("love5", [[0.2, 0.5], [0.8, 0.5], [0.5, 0.5], [0.5, 0.85], [0.5, 0.15]]),
  celtic: spread("celtic", [[0.36, 0.5], [0.36, 0.5, 90], [0.36, 0.86], [0.12, 0.5], [0.36, 0.14], [0.6, 0.5], [0.86, 0.88], [0.86, 0.627], [0.86, 0.373], [0.86, 0.12]]),
};

const draws = (s: Spread): Draw[] =>
  s.positions.map((p) => ({
    position: p.index,
    position_label_vi: p.label_vi,
    fan_index: p.index * 3,
    card_id: `c${p.index}`,
    name_vi: `Lá ${p.index}`,
    name_en: `Card ${p.index}`,
    reversed: p.index % 2 === 1,
    art_key: `m${p.index}`,
  }));

describe("text helpers", () => {
  it("cleans control characters and whitespace", () => {
    expect(cleanText("  a\n\tb \u0000 c  ")).toBe("a b c");
  });

  it("fits text with an ellipsis", () => {
    expect(fitText("abc", 100, measure)).toBe("abc");
    const out = fitText("abcdefghij", 55, measure);
    expect(out.endsWith("…")).toBe(true);
    expect(measure(out)).toBeLessThanOrEqual(55);
  });

  it("wraps by words and truncates the last allowed line", () => {
    expect(wrapLines("một hai ba bốn năm", 60, measure, 5)).toEqual(["một", "hai ba", "bốn", "năm"]);
    const lines = wrapLines("aaaa bbbb cccc dddd eeee ffff gggg", 50, measure, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1]!.endsWith("…")).toBe(true);
    for (const l of lines) expect(measure(l)).toBeLessThanOrEqual(50);
  });

  it("splits a word longer than a line", () => {
    const lines = wrapLines("x".repeat(25), 100, measure, 5);
    expect(lines.join("")).toBe("x".repeat(25));
    for (const l of lines) expect(measure(l)).toBeLessThanOrEqual(100);
  });
});

describe("layoutShare", () => {
  for (const [id, s] of Object.entries(SPREADS)) {
    it(`${id}: every card is inside the board and cards do not collide`, () => {
      const plan = layoutShare({ spread: s, draws: draws(s), question: null }, measure);
      expect(plan.cards).toHaveLength(s.positions.length);
      const b = plan.board;
      const boxes = plan.cards.map((c) => ({ c, bb: cardBounds(c) }));
      for (const { bb } of boxes) {
        expect(bb.l).toBeGreaterThanOrEqual(b.x);
        expect(bb.r).toBeLessThanOrEqual(b.x + b.w);
        expect(bb.t).toBeGreaterThanOrEqual(b.y);
        expect(bb.b).toBeLessThanOrEqual(b.y + b.h);
      }
      // Cặp chồng nhau theo thiết kế (Celtic: lá 1 nằm đè lá 0) được bỏ qua.
      for (const a of boxes) {
        for (const o of boxes) {
          if (a.c.position >= o.c.position) continue;
          const stacked = a.c.cx === o.c.cx && a.c.cy === o.c.cy;
          if (stacked) continue;
          const overlap = a.bb.l < o.bb.r && o.bb.l < a.bb.r && a.bb.t < o.bb.b && o.bb.t < a.bb.b;
          expect(overlap, `${a.c.position} vs ${o.c.position}`).toBe(false);
        }
      }
      expect(plan.height).toBeGreaterThan(plan.board.y + boardHeight(s));
    });
  }

  it("keeps a single card large and the legend beside the board", () => {
    const plan = layoutShare({ spread: SPREADS.one, draws: draws(SPREADS.one), question: null }, measure);
    expect(plan.cards[0]!.w).toBeGreaterThanOrEqual(240);
    expect(plan.legend.x).toBeGreaterThanOrEqual(plan.board.x + plan.board.w);
    expect(plan.legend.x + plan.legend.w).toBeLessThanOrEqual(plan.width);
  });

  it("only carries card names, labels and art keys — nothing from outputs", () => {
    const plan = layoutShare({ spread: SPREADS.three, draws: draws(SPREADS.three), question: null }, measure);
    expect(Object.keys(plan.cards[0]!).sort()).toEqual(["artKey", "cx", "cy", "h", "label", "name", "nameEn", "position", "reversed", "rotation", "w"]);
    expect(plan.questionLines).toEqual([]);
  });

  it("omits the question by default and wraps it (max 3 lines) when asked", () => {
    const base = layoutShare({ spread: SPREADS.three, draws: draws(SPREADS.three), question: null }, measure);
    const long = "Câu hỏi riêng tư rất dài ".repeat(30);
    const plan = layoutShare({ spread: SPREADS.three, draws: draws(SPREADS.three), question: long }, measure);
    expect(plan.questionLines.length).toBe(3);
    expect(plan.questionLines.at(-1)!.endsWith("…")).toBe(true);
    expect(plan.height).toBeGreaterThan(base.height);
    expect(plan.board.y).toBeGreaterThan(base.board.y);
  });

  it("skips positions without a revealed draw", () => {
    const partial = draws(SPREADS.three).slice(0, 2);
    expect(layoutShare({ spread: SPREADS.three, draws: partial, question: null }, measure).cards).toHaveLength(2);
  });

  it("describes the image for assistive tech", () => {
    const plan = layoutShare({ spread: SPREADS.three, draws: draws(SPREADS.three), question: "bí mật" }, measure);
    const alt = shareAlt(plan);
    expect(alt).toContain("2. Vị trí 2: Lá 1 (ngược)");
    expect(alt).not.toContain("bí mật");
  });
});

describe("shareGate", () => {
  const full = { status: "done" as const, draws: draws(SPREADS.three) };
  it("allows a full, revealed reading", () => {
    expect(shareGate(full, SPREADS.three, false, false).ok).toBe(true);
    expect(shareGate({ ...full, status: "interpreting" }, SPREADS.three, false, false).ok).toBe(true);
  });
  it("blocks support, incomplete and in-flight readings", () => {
    expect(shareGate({ ...full, status: "support" }, SPREADS.three, false, false).ok).toBe(false);
    expect(shareGate(full, SPREADS.three, false, true).ok).toBe(false);
    expect(shareGate({ ...full, draws: full.draws.slice(0, 2) }, SPREADS.three, false, false).ok).toBe(false);
    const flying = shareGate(full, SPREADS.three, true, false);
    expect(flying.ok).toBe(false);
    expect(flying.reason).toBeTruthy();
  });
});

describe("shareContents", () => {
  it("never includes AI text, private notes or keys; the question is opt-in", () => {
    const off = shareContents(false);
    expect(off.included.join("|")).not.toMatch(/câu hỏi/i);
    expect(off.excluded).toEqual(expect.arrayContaining(["Câu hỏi", "Lời hội đồng và tổng kết", "Ghi chú riêng", "API key và cấu hình"]));
    const on = shareContents(true);
    expect(on.included).toContain("Câu hỏi của bạn");
    expect(on.excluded).not.toContain("Câu hỏi");
    expect(on.excluded).toEqual(expect.arrayContaining(["Ghi chú riêng", "API key và cấu hình"]));
  });
});
