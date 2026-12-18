import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Reading, ReadingEnvelope, ReadingPayload } from "../lib/contracts";

const ipc = vi.hoisted(() => ({
  create: vi.fn(),
  draw: vi.fn(),
  autoDraw: vi.fn(),
  reshuffle: vi.fn(),
  interpret: vi.fn(),
  cancel: vi.fn(),
  get: vi.fn(),
  daily: vi.fn(),
  askFollowup: vi.fn(),
}));

vi.mock("../lib/ipc", async (orig) => ({ ...(await orig<typeof import("../lib/ipc")>()), readingIpc: ipc }));

const { useReading } = await import("./reading");
const { useUi } = await import("./ui");
const { useToast } = await import("./toast");

const reading = (patch: Partial<Reading> = {}): Reading => ({
  schema_version: 1,
  id: "r1",
  created_at: "2026-11-17T00:00:00Z",
  updated_at: "2026-11-17T00:00:00Z",
  app_version: "0.1.0",
  deck_version: 1,
  kind: "normal",
  question: "Công việc?",
  spread_id: "three",
  reader_ids: ["classic", "jungian"],
  chief_reader_id: "chief",
  cast: [],
  safety_flags: [],
  shuffle_algo_version: 1,
  reversed_enabled: true,
  picks: [],
  draws: [],
  attempt_id: 0,
  outputs: [],
  synthesis: null,
  usage: { prompt_tokens: 0, completion_tokens: 0, cached_tokens: 0, calls: 0, estimated_calls: 0 },
  status: "drawing",
  error: null,
  followups: [],
  ...patch,
});

const env = (seq: number, payload: ReadingPayload, id = "r1", attempt = 1): ReadingEnvelope => ({
  reading_id: id,
  attempt_id: attempt,
  seq,
  ts: "",
  payload,
});

const errors = () => useToast.getState().toasts.filter((t) => t.tone === "error");

beforeEach(() => {
  vi.clearAllMocks();
  useReading.getState().reset();
  useUi.setState({ support: null });
  useToast.setState({ toasts: [] });
});

describe("start", () => {
  it("câu hỏi bị chặn → mở SupportScreen, không tráo bài", async () => {
    ipc.create.mockResolvedValue({ blocked: "self_harm" });
    await useReading.getState().start("…", "three", ["classic"], false);
    expect(useUi.getState().support).toBe("blocked");
    expect(useReading.getState().reading).toBeNull();
    expect(useReading.getState().busy).toBe(false);
  });

  it("tạo được lượt đọc → qua tráo bài rồi tới bốc lá", async () => {
    ipc.create.mockResolvedValue({ reading: reading() });
    await useReading.getState().start("Công việc?", "three", ["classic"], false);
    expect(useReading.getState().reading?.id).toBe("r1");
    expect(useReading.getState().phase).toBe("drawing");
  });

  it("đang bận thì bỏ qua lần gọi thứ hai (chống click đúp)", async () => {
    let release!: (v: unknown) => void;
    ipc.create.mockReturnValue(new Promise((ok) => (release = ok)));
    const a = useReading.getState().start("Q?", "three", ["classic"], false);
    const b = useReading.getState().start("Q?", "three", ["classic"], false);
    release({ reading: reading() });
    await Promise.all([a, b]);
    expect(ipc.create).toHaveBeenCalledTimes(1);
  });

  it("lỗi IPC → toast lỗi và nhả cờ busy", async () => {
    ipc.create.mockRejectedValue({ kind: "internal", message: "boom" });
    await useReading.getState().start("Q?", "three", ["classic"], false);
    expect(errors()).toHaveLength(1);
    expect(useReading.getState().busy).toBe(false);
  });
});

describe("draw", () => {
  it("ghi lá thất bại → không lật (trả false), báo lỗi", async () => {
    useReading.setState({ reading: reading(), phase: "drawing" });
    ipc.draw.mockRejectedValue({ kind: "persist_failed", message: "disk full" });
    expect(await useReading.getState().draw(3)).toBe(false);
    expect(useReading.getState().reading?.picks).toEqual([]);
    expect(errors()).toHaveLength(1);
  });

  it("ghi thành công → nhận bản ghi mới", async () => {
    useReading.setState({ reading: reading(), phase: "drawing" });
    ipc.draw.mockResolvedValue({ reading: reading({ picks: [3] }) });
    expect(await useReading.getState().draw(3)).toBe(true);
    expect(useReading.getState().reading?.picks).toEqual([3]);
  });
});

describe('Nocturne · đồng bộ lượt', () => {
  it('không ghi đè lượt mới bằng kết quả bốc đến muộn', async () => {
    let reply!: (v: unknown) => void;
    useReading.setState({ reading: reading(), phase: 'drawing' });
    ipc.draw.mockReturnValueOnce(new Promise(resolve => { reply = resolve; }));
    const pending = useReading.getState().draw(12);
    ipc.get.mockResolvedValueOnce({ reading: reading({ id: 'new' }), attempt_id: 0, last_seq: 0, live: false });
    await useReading.getState().open('new');
    reply({ reading: reading({ picks: [12] }) });
    expect(await pending).toBe(false);
    expect(useReading.getState().reading?.id).toBe('new');
  });

  it('hiện hỏi tiếp ngay khi hoàn tất dù phản hồi interpret tới sau event', async () => {
    let reply!: (v: number) => void;
    useReading.setState({ reading: reading({ status: 'drawn' }), phase: 'drawing' });
    ipc.interpret.mockReturnValueOnce(new Promise<number>(resolve => { reply = resolve; }));
    const pending = useReading.getState().interpret();
    useReading.getState().ingest(env(1, { type: 'reading_done' }));
    reply(1);
    await pending;
    expect(useReading.getState().phase).toBe('done');
    expect(useReading.getState().reading?.status).toBe('done');
  });
});

describe("interpret", () => {
  it("chưa đồng ý quyền riêng tư → mở hộp thoại, không báo lỗi", async () => {
    useReading.setState({ reading: reading(), phase: "drawing" });
    ipc.interpret.mockRejectedValue({ kind: "privacy_required", message: "…" });
    await useReading.getState().interpret();
    expect(useReading.getState().privacyPrompt).toBe(true);
    expect(errors()).toHaveLength(0);
  });

  it("bắt đầu → mọi thầy bói ở trạng thái chờ", async () => {
    useReading.setState({ reading: reading(), phase: "drawing" });
    ipc.interpret.mockResolvedValue(1);
    await useReading.getState().interpret();
    const s = useReading.getState();
    expect(s.phase).toBe("interpreting");
    expect(s.attemptId).toBe(1);
    expect(Object.keys(s.readers)).toEqual(["classic", "jungian"]);
    expect(Object.values(s.readers).every((r) => r.status === "waiting")).toBe(true);
  });
});

describe("open", () => {
  it("không mở được → về trạng thái trống và báo lỗi", async () => {
    ipc.get.mockRejectedValue({ kind: "not_found", message: "gone" });
    await useReading.getState().open("r9");
    expect(useReading.getState().reading).toBeNull();
    expect(useReading.getState().buffering).toBe(false);
    expect(errors()).toHaveLength(1);
  });
});

describe("ingest", () => {
  it("đang đồng bộ lại → chỉ đệm event của đúng lượt đọc", () => {
    useReading.setState({ reading: reading(), buffering: true, buffer: [] });
    useReading.getState().ingest(env(1, { type: "reading_done" }));
    useReading.getState().ingest(env(1, { type: "reading_done" }, "other"));
    expect(useReading.getState().buffer).toHaveLength(1);
  });

  it("support_required → mở SupportScreen chế độ crisis", () => {
    useReading.setState({ reading: reading({ status: "interpreting", attempt_id: 1 }), attemptId: 1, lastSeq: 0, phase: "interpreting" });
    useReading.getState().ingest(env(1, { type: "support_required" }));
    expect(useUi.getState().support).toBe("crisis");
  });

  it("hở seq → đệm và đồng bộ lại bằng snapshot", async () => {
    const r = reading({ status: "interpreting", attempt_id: 1 });
    useReading.setState({ reading: r, attemptId: 1, lastSeq: 0, phase: "interpreting" });
    ipc.get.mockResolvedValue({ reading: r, attempt_id: 1, last_seq: 5, live: true });
    useReading.getState().ingest(env(3, { type: "reading_done" }));
    expect(ipc.get).toHaveBeenCalledWith("r1");
    await vi.waitFor(() => expect(useReading.getState().buffering).toBe(false));
    expect(useReading.getState().lastSeq).toBeGreaterThanOrEqual(5);
  });
});

describe("daily", () => {
  it("lá mới → luận giải ngay", async () => {
    ipc.daily.mockResolvedValue({ reading: reading({ kind: "daily", spread_id: "one", status: "drawn", picks: [4] }), existing: false });
    ipc.interpret.mockResolvedValue(1);
    await useReading.getState().daily();
    expect(ipc.interpret).toHaveBeenCalledWith("r1");
    expect(useReading.getState().phase).toBe("interpreting");
    expect(useReading.getState().busy).toBe(false);
  });

  it("đã có lá hôm nay → mở lại, không gọi AI", async () => {
    const r = reading({ kind: "daily", status: "done" });
    ipc.daily.mockResolvedValue({ reading: r, existing: true });
    ipc.get.mockResolvedValue({ reading: r, attempt_id: 1, last_seq: 4, live: false });
    await useReading.getState().daily();
    expect(ipc.get).toHaveBeenCalledWith("r1");
    expect(ipc.interpret).not.toHaveBeenCalled();
    expect(useReading.getState().phase).toBe("done");
  });

  it("lỗi tạo → báo lỗi, không luận giải", async () => {
    ipc.daily.mockRejectedValue({ kind: "invalid", message: "Chưa có thầy bói mặc định" });
    await useReading.getState().daily();
    expect(ipc.interpret).not.toHaveBeenCalled();
    expect(useToast.getState().toasts).toHaveLength(1);
  });
});

describe("followup", () => {
  const fu = { question: "Còn nhà?", answer: "Kiên nhẫn.", disclaimer: "Giải trí.", warnings: [], created_at: "" };

  it("có lời đáp → cập nhật bản ghi, trả true", async () => {
    useReading.setState({ reading: reading({ status: "done" }), phase: "done" });
    ipc.askFollowup.mockResolvedValue({ reading: reading({ status: "done", followups: [fu] }) });
    expect(await useReading.getState().followup("Còn nhà?")).toBe(true);
    expect(useReading.getState().reading?.followups).toHaveLength(1);
    expect(useReading.getState().askingFollowup).toBe(false);
  });

  it("câu hỏi tự hại → SupportScreen blocked; lời đáp bị chặn → crisis", async () => {
    useReading.setState({ reading: reading({ status: "done" }), phase: "done" });
    ipc.askFollowup.mockResolvedValueOnce({ blocked: "self_harm" });
    expect(await useReading.getState().followup("…")).toBe(false);
    expect(useUi.getState().support).toBe("blocked");
    ipc.askFollowup.mockResolvedValueOnce({ blocked: "crisis" });
    await useReading.getState().followup("…");
    expect(useUi.getState().support).toBe("crisis");
    expect(useReading.getState().reading?.followups).toEqual([]);
  });

  it("đã chuyển sang lượt khác trong lúc chờ → không ghi đè", async () => {
    useReading.setState({ reading: reading({ status: "done" }), phase: "done" });
    let release!: (v: unknown) => void;
    ipc.askFollowup.mockReturnValue(new Promise((ok) => (release = ok)));
    const p = useReading.getState().followup("Còn nhà?");
    useReading.setState({ reading: reading({ id: "r2" }) });
    release({ reading: reading({ status: "done", followups: [fu] }) });
    await p;
    expect(useReading.getState().reading?.id).toBe("r2");
  });

  it("lỗi provider → toast, không khoá", async () => {
    useReading.setState({ reading: reading({ status: "done" }), phase: "done" });
    ipc.askFollowup.mockRejectedValue({ kind: "invalid", message: "Lỗi provider: 500" });
    expect(await useReading.getState().followup("Còn nhà?")).toBe(false);
    expect(useToast.getState().toasts).toHaveLength(1);
    expect(useReading.getState().askingFollowup).toBe(false);
  });
});
