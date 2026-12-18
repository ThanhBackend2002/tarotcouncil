import { describe, expect, it } from "vitest";
import type { AppConfig, Draw, ReaderResult, Reading, RoleDef } from "./contracts";
import {
  councilMembers,
  councilSummary,
  costLine,
  isHistorical,
  limitState,
  missingCredentials,
  pickPosition,
  positionEntries,
  recipients,
  showDebate,
} from "./councilView";
import type { ReaderView } from "./readingSync";

const draw = (position: number, card_id: string): Draw => ({
  position,
  position_label_vi: `Vị trí ${position + 1}`,
  fan_index: position,
  card_id,
  name_vi: card_id,
  name_en: card_id,
  reversed: false,
  art_key: card_id,
});

const reading = (patch: Partial<Reading> = {}): Reading => ({
  schema_version: 2,
  id: "r1",
  created_at: "2026-12-19T03:00:00Z",
  updated_at: "2026-12-19T03:00:00Z",
  app_version: "0.2.0",
  deck_version: 1,
  kind: "normal",
  question: "Công việc?",
  spread_id: "three",
  reader_ids: ["a", "b"],
  chief_reader_id: "chief",
  cast: [],
  safety_flags: [],
  shuffle_algo_version: 1,
  reversed_enabled: true,
  picks: [],
  draws: [draw(0, "m00"), draw(1, "m01"), draw(2, "m02")],
  attempt_id: 1,
  outputs: [],
  synthesis: null,
  usage: { prompt_tokens: 0, completion_tokens: 0, cached_tokens: 0, calls: 0, estimated_calls: 0 },
  status: "interpreting",
  error: null,
  followups: [],
  ...patch,
});

const done = (id: string, positions: { position: number; card_id: string; interpretation: string }[]): ReaderView => {
  const result: ReaderResult = { reader_id: id, output: { positions, overall: "tổng", tone: "hopeful", crisis: false }, failed: null, warnings: [] };
  return { status: "done", chars: 0, result, reason: null };
};
const thinking: ReaderView = { status: "thinking", chars: 12, result: null, reason: null };
const waiting: ReaderView = { status: "waiting", chars: 0, result: null, reason: null };
const failed: ReaderView = { status: "failed", chars: 0, result: null, reason: "hết hạn mức" };

describe("councilMembers", () => {
  it("lists readers then the chief with distinct, textual states while interpreting", () => {
    const m = councilMembers(reading(), "interpreting", { a: done("a", []), b: thinking }, false, false);
    expect(m.map((x) => [x.id, x.chief, x.state, x.label])).toEqual([
      ["a", false, "done", "Đã nhận"],
      ["b", false, "thinking", "Đang luận"],
      ["chief", true, "waiting", "Chờ tới lượt"],
    ]);
  });

  it("marks failures and the synthesis step", () => {
    const m = councilMembers(reading(), "interpreting", { a: failed, b: done("b", []) }, true, false);
    expect(m.map((x) => x.state)).toEqual(["failed", "done", "synthesizing"]);
    expect(councilMembers(reading(), "done", { a: done("a", []), b: done("b", []) }, false, true)[2]?.state).toBe("synthesized");
  });

  it("has no chief row for the daily single reader", () => {
    const m = councilMembers(reading({ kind: "daily", reader_ids: ["a"], chief_reader_id: "a" }), "interpreting", { a: thinking }, false, false);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ id: "a", chief: false, state: "thinking" });
  });

  it("does not list the chief twice when it is also a reader", () => {
    expect(councilMembers(reading({ reader_ids: ["a", "chief"] }), "drawing", {}, false, false)).toHaveLength(2);
  });

  it("reports stopped, idle and paused states honestly", () => {
    expect(councilMembers(reading(), "cancelled", { a: waiting, b: thinking }, false, false).map((x) => x.state)).toEqual(["stopped", "stopped", "stopped"]);
    expect(councilMembers(reading(), "drawing", {}, false, false).map((x) => x.state)).toEqual(["idle", "idle", "idle"]);
    expect(councilMembers(reading(), "support", {}, false, false).every((x) => x.state === "paused")).toBe(true);
    // Xong mà không có tổng hợp → nói thẳng, không giả vờ đã tổng hợp.
    expect(councilMembers(reading(), "done", { a: failed, b: failed }, false, false)[2]?.state).toBe("unsynthesized");
  });
});

describe("councilSummary", () => {
  const members = (phase: Parameters<typeof councilMembers>[1], readers: Record<string, ReaderView>, running = false) =>
    councilMembers(reading(), phase, readers, running, false);

  it("counts received readers without any percentage", () => {
    const text = councilSummary(members("interpreting", { a: done("a", []), b: thinking }), "interpreting", true);
    expect(text).toBe("Hội đồng đang luận: 1/2 thầy đã nhận");
    expect(text).not.toMatch(/%/);
  });

  it("mentions errors and synthesis", () => {
    expect(councilSummary(members("interpreting", { a: failed, b: done("b", []) }, true), "interpreting", true)).toBe(
      "Hội đồng đang luận: 1/2 thầy đã nhận · 1 thầy gặp lỗi · Trưởng Thầy đang tổng hợp",
    );
  });

  it("covers the terminal and idle phases", () => {
    expect(councilSummary(members("support", {}), "support", true)).toContain("không hiển thị");
    expect(councilSummary(members("cancelled", {}), "cancelled", true)).toContain("Đã dừng");
    expect(councilSummary(members("error", {}), "error", true)).toContain("thử lại");
    expect(councilSummary(members("drawing", {}), "drawing", false)).toContain("bốc đủ lá");
    expect(councilSummary(members("drawing", {}), "drawing", true)).toContain("sẵn sàng");
    expect(councilSummary(members("done", { a: done("a", []), b: failed }), "done", true)).toBe("Hội đồng đã luận xong · 1 thầy gặp lỗi");
  });
});

describe("positionEntries grounding", () => {
  const r = reading();
  const d1 = r.draws[1]!;

  it("only accepts an entry that matches both position and card id", () => {
    const readers = {
      a: done("a", [{ position: 1, card_id: "m01", interpretation: "  Đúng lá  " }]),
      b: done("b", [{ position: 1, card_id: "m77", interpretation: "Sai mã lá" }]),
    };
    const e = positionEntries(r, d1, readers, "done");
    expect(e[0]).toMatchObject({ readerId: "a", status: "ok", interpretation: "Đúng lá", tone: "hopeful" });
    expect(e[1]).toMatchObject({ readerId: "b", status: "missing" });
    expect(JSON.stringify(e)).not.toContain("Sai mã lá");
  });

  it("does not borrow another position's text", () => {
    const readers = { a: done("a", [{ position: 0, card_id: "m00", interpretation: "Lá khác" }]), b: waiting };
    expect(positionEntries(r, d1, readers, "done").map((x) => x.status)).toEqual(["missing", "missing"]);
  });

  it("shows pending only while interpreting, failures with the reason", () => {
    const readers = { a: thinking, b: failed };
    const e = positionEntries(r, d1, readers, "interpreting");
    expect(e).toEqual([
      { readerId: "a", status: "pending" },
      { readerId: "b", status: "failed", reason: "hết hạn mức" },
    ]);
    expect(positionEntries(r, d1, { a: thinking }, "cancelled")[0]?.status).toBe("missing");
  });

  it("treats blank interpretations as missing", () => {
    const readers = { a: done("a", [{ position: 1, card_id: "m01", interpretation: "   " }]), b: waiting };
    expect(positionEntries(r, d1, readers, "done")[0]?.status).toBe("missing");
  });
});

describe("showDebate", () => {
  const two = { a: done("a", []), b: done("b", []) };
  it("needs two successful readers on a normal reading", () => {
    expect(showDebate(reading(), two)).toBe(true);
    expect(showDebate(reading(), { a: done("a", []), b: failed })).toBe(false);
    expect(showDebate(reading({ reader_ids: ["a"] }), { a: done("a", []) })).toBe(false);
  });
  it("never for the daily reading", () => {
    expect(showDebate(reading({ kind: "daily" }), two)).toBe(false);
  });
});

describe("pickPosition", () => {
  const landed = [draw(2, "x"), draw(0, "y")];
  it("keeps a valid preference, else the first revealed position", () => {
    expect(pickPosition(2, landed)).toBe(2);
    expect(pickPosition(1, landed)).toBe(0);
    expect(pickPosition(null, landed)).toBe(0);
    expect(pickPosition(undefined, [])).toBeNull();
  });
});

describe("cost and limits", () => {
  const fmt = (n: number) => `${n}`;
  it("never shows a fake zero price", () => {
    expect(costLine(1200, null, fmt).costText).toBe("Chưa có giá");
    expect(costLine(1200, undefined, fmt).costText).toBe("Chưa có giá");
    expect(costLine(1200, 0.0123, fmt)).toEqual({ tokenText: "1200 token", costText: "$0.0123" });
    expect(costLine(10, 2.5, fmt).costText).toBe("$2.50");
  });
  it("compares the estimate with the soft limit", () => {
    expect(limitState(null, 5000)).toBe("none");
    expect(limitState(8000, 5000)).toBe("ok");
    expect(limitState(8000, 8000)).toBe("ok");
    expect(limitState(4000, 5000)).toBe("over");
  });
});

describe("config derived notices", () => {
  const role = (id: string, provider_id: string, model = "m"): RoleDef =>
    ({ id, name: id.toUpperCase(), provider_id, model }) as RoleDef;
  const config = {
    roles: [role("a", "p1"), role("b", "p2", " "), role("chief", "p1")],
    providers: [
      { id: "p1", name: "Cloud", base_url: "https://api.example.com/v1", api_key: "••••1234" },
      { id: "p2", name: "Local", base_url: "http://localhost:11434/v1", api_key: null },
    ],
  } as unknown as AppConfig;
  const isLocal = (u: string) => u.includes("localhost");

  it("flags readers lacking a model or key, ignoring the chief on a daily reading", () => {
    expect(missingCredentials(config, reading(), isLocal)).toEqual(["B"]);
    const noKey = { ...config, providers: [{ ...config.providers[0]!, api_key: "" }, config.providers[1]!] } as AppConfig;
    expect(missingCredentials(noKey, reading({ kind: "daily", reader_ids: ["a"], chief_reader_id: "chief" }), isLocal)).toEqual(["A"]);
  });

  it("lists each receiving host once", () => {
    expect(recipients(config, reading({ reader_ids: ["a", "chief"] }))).toEqual(["Cloud (api.example.com)"]);
    expect(recipients(null, reading())).toEqual([]);
  });
});

describe("isHistorical", () => {
  it("compares local calendar days", () => {
    const now = new Date(2026, 11, 19, 12, 0, 0);
    const same = new Date(2026, 11, 19, 1, 0, 0).toISOString();
    const earlier = new Date(2026, 11, 18, 23, 0, 0).toISOString();
    expect(isHistorical(reading({ created_at: same }), now)).toBe(false);
    expect(isHistorical(reading({ created_at: earlier }), now)).toBe(true);
  });
});
