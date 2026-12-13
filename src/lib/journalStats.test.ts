import { describe, expect, it } from "vitest";
import type { ReadingSummary } from "./contracts";
import { journalStats, monthKey } from "./journalStats";

const s = (patch: Partial<ReadingSummary>): ReadingSummary => ({
  id: Math.random().toString(36),
  kind: "normal",
  created_at: "2026-12-01T10:00:00",
  question: "q",
  spread_id: "three",
  status: "done",
  cards: [],
  summary: "",
  ...patch,
});

const now = new Date(2026, 11, 13); // 13/12/2026, giờ máy

describe("journalStats", () => {
  it("rỗng → 0, tỉ lệ ngược null, đủ 12 tháng trống", () => {
    const st = journalStats([], { now });
    expect(st.readings).toBe(0);
    expect(st.reversedShare).toBeNull();
    expect(st.byMonth).toHaveLength(12);
    expect(st.byMonth.every((b) => b.count === 0)).toBe(true);
    expect(st.byMonth.at(-1)!.key).toBe("2026-12");
    expect(st.byMonth[0]!.key).toBe("2026-01");
  });

  it("đếm lá, lá ngược, kiểu trải; bỏ lượt support và lượt chưa có lá", () => {
    const st = journalStats(
      [
        s({ cards: [["Ngôi Sao", false], ["Mặt Trăng", true]], spread_id: "three" }),
        s({ cards: [["Ngôi Sao", true]], spread_id: "one", kind: "daily" }),
        s({ cards: [["Tòa Tháp", false]], status: "support" }),
        s({ cards: [], status: "drawing" }),
      ],
      { now },
    );
    expect(st.readings).toBe(2);
    expect(st.cards).toBe(3);
    expect(st.reversedShare).toBeCloseTo(2 / 3);
    expect(st.topCards[0]).toEqual({ name: "Ngôi Sao", count: 2, reversed: 1 });
    expect(st.topCards.map((c) => c.name)).not.toContain("Tòa Tháp");
    expect(st.bySpread).toEqual([
      { key: "one", count: 1 },
      { key: "three", count: 1 },
    ]);
  });

  it("theo tháng: chỉ giữ cửa sổ gần nhất", () => {
    const st = journalStats(
      [s({ created_at: "2026-12-05T08:00:00", cards: [["A", false]] }), s({ created_at: "2025-06-01T08:00:00", cards: [["A", false]] })],
      { now },
    );
    expect(st.byMonth.find((b) => b.key === "2026-12")!.count).toBe(1);
    expect(st.byMonth.reduce((n, b) => n + b.count, 0)).toBe(1);
  });

  it("top N cắt và hoà xếp theo tên", () => {
    const st = journalStats(
      [s({ cards: [["B", false], ["A", false], ["C", false]] })],
      { now, top: 2 },
    );
    expect(st.topCards.map((c) => c.name)).toEqual(["A", "B"]);
  });

  it("monthKey đệm số 0", () => {
    expect(monthKey(new Date(2026, 0, 5))).toBe("2026-01");
  });
});
