import { create } from "zustand";
import type { Reading, ReadingEnvelope, RoleId } from "../lib/contracts";
import { isCommandError, readingIpc } from "../lib/ipc";
import { EMPTY, applyEvent, classify, fromReading, replay, type LiveState } from "../lib/readingSync";
import { toast, toastError } from "./toast";
import { useUi } from "./ui";

/** Xuất lượt đọc ra Markdown (chỉ lượt đã xong; Rust từ chối lượt support). */
export async function exportReading(id: string): Promise<void> {
  try {
    const path = await readingIpc.exportMarkdown(id);
    if (path) toast("success", "Đã xuất lượt đọc", path);
  } catch (e) {
    toastError(e, "Không xuất được lượt đọc");
  }
}

/** Thời lượng hiệu ứng tráo trước khi mở quạt bài. */
export const SHUFFLE_MS = 1100;

interface ReadingStore extends LiveState {
  /** Đang đồng bộ lại bằng snapshot → event mới được đệm. */
  buffering: boolean;
  buffer: ReadingEnvelope[];
  busy: boolean;
  /** Đang chờ lời đáp câu hỏi tiếp (tách khỏi `busy` để không khoá các nút khác). */
  askingFollowup: boolean;
  /** Hỏi đồng ý quyền riêng tư trước lần luận giải đầu tiên. */
  privacyPrompt: boolean;

  ask: () => void;
  reset: () => void;
  start: (question: string, spreadId: string, readerIds: RoleId[], animate: boolean) => Promise<void>;
  /** Lá của ngày: mở lượt đã có hôm nay, hoặc tạo (đã bốc sẵn) rồi luận giải ngay. */
  daily: () => Promise<void>;
  /** Hỏi tiếp sau khi lượt đọc xong. Trả `true` khi đã có lời đáp (UI xoá ô nhập). */
  followup: (question: string) => Promise<boolean>;
  draw: (fanIndex: number) => Promise<boolean>;
  autoDraw: () => Promise<void>;
  reshuffle: (animate?: boolean) => Promise<void>;
  interpret: () => Promise<void>;
  setPrivacyPrompt: (v: boolean) => void;
  cancel: () => Promise<void>;
  open: (id: string) => Promise<void>;
  ingest: (env: ReadingEnvelope) => void;
  resync: () => Promise<void>;
}

const base = { ...EMPTY, buffering: false, buffer: [] as ReadingEnvelope[], busy: false, askingFollowup: false, privacyPrompt: false };

export const useReading = create<ReadingStore>((set, get) => {
  // Opening history or returning home invalidates pending IPC responses (even for the same id).
  let generation = 0;
  const adopt = (r: Reading) => set((s) => ({ ...fromReading(r, s.lastSeq), buffering: false, buffer: [] }));

  const guard = async (title: string, f: (current: () => boolean) => Promise<void>) => {
    if (get().busy || get().buffering) return;
    const ticket = generation;
    const current = () => ticket === generation;
    set({ busy: true });
    try {
      await f(current);
    } catch (e) {
      if (current()) toastError(e, title);
    } finally {
      if (current()) set({ busy: false });
    }
  };

  return {
    ...base,

    ask: () => { generation++; set({ ...base, phase: "asking" }); },
    reset: () => { generation++; set({ ...base }); },

    start: (question, spreadId, readerIds, animate) =>
      guard("Không tạo được lượt đọc", async current => {
        const res = await readingIpc.create(question, spreadId, readerIds);
        if (!current()) return;
        if (res.blocked || !res.reading) {
          useUi.getState().openSupport("blocked");
          return;
        }
        const r = res.reading;
        set({ ...fromReading(r, 0), phase: "shuffling", buffering: false, buffer: [] });
        await new Promise((ok) => setTimeout(ok, animate ? SHUFFLE_MS : 0));
        if (current()) set({ phase: "drawing" });
      }),

    daily: async () => {
      if (get().busy || get().buffering) return;
      const ticket = generation;
      set({ busy: true });
      let created: Reading | null = null;
      try {
        const res = await readingIpc.daily();
        if (ticket !== generation) return;
        if (res.existing) {
          set({ busy: false });
          await get().open(res.reading.id);
          return;
        }
        created = res.reading;
        set({ ...fromReading(created, 0), buffering: false, buffer: [] });
      } catch (e) {
        toastError(e, "Không mở được lá của ngày");
      } finally {
        if (ticket === generation) set({ busy: false });
      }
      // Ngoài vùng busy: `interpret` tự giữ cờ busy của nó.
      if (created) await get().interpret();
    },

    followup: async (question) => {
      const r = get().reading;
      if (!r || get().askingFollowup) return false;
      const ticket = generation;
      set({ askingFollowup: true });
      try {
        const res = await readingIpc.askFollowup(r.id, question);
        if (ticket !== generation) return false;
        if (res.blocked) {
          useUi.getState().openSupport(res.blocked === "self_harm" ? "blocked" : "crisis");
          return false;
        }
        // Chỉ thay bản ghi nếu người dùng vẫn đang xem đúng lượt đó.
        if (res.reading && get().reading?.id === r.id) set({ reading: res.reading });
        return !!res.reading;
      } catch (e) {
        toastError(e, "Chưa hỏi tiếp được");
        return false;
      } finally {
        if (ticket === generation) set({ askingFollowup: false });
      }
    },

    draw: async (fanIndex) => {
      const r = get().reading;
      if (!r || get().busy || get().buffering) return false;
      const ticket = generation;
      set({ busy: true });
      try {
        const res = await readingIpc.draw(r.id, fanIndex);
        if (ticket !== generation) return false;
        adopt(res.reading);
        return true;
      } catch (e) {
        // `persist_failed` → không lật lá (plan §3).
        toastError(e, "Không bốc được lá");
        return false;
      } finally {
        if (ticket === generation) set({ busy: false });
      }
    },

    autoDraw: () =>
      guard("Không bốc tự động được", async current => {
        const r = get().reading;
        if (!r) return;
        const result = await readingIpc.autoDraw(r.id);
        if (current()) adopt(result);
      }),

    reshuffle: (animate = true) =>
      guard("Không tráo lại được", async current => {
        const r = get().reading;
        if (!r) return;
        const next = await readingIpc.reshuffle(r.id);
        if (!current()) return;
        set({ ...fromReading(next, get().lastSeq), phase: "shuffling" });
        await new Promise((ok) => setTimeout(ok, animate ? SHUFFLE_MS : 0));
        if (current()) set({ phase: "drawing" });
      }),

    interpret: () =>
      guard("Không bắt đầu luận giải được", async current => {
        const r = get().reading;
        if (!r) return;
        try {
          const attempt = await readingIpc.interpret(r.id);
          if (!current()) return;
          set((s) =>
            s.attemptId >= attempt
              ? {}
              : {
                  phase: "interpreting",
                  attemptId: Math.max(s.attemptId, attempt),
                  error: null,
                  synthesis: null,
                  synthesisRunning: false,
                  readers: Object.fromEntries(r.reader_ids.map((id) => [id, { status: "waiting", chars: 0, result: null, reason: null }])),
                },
          );
        } catch (e) {
          if (current() && isCommandError(e) && e.kind === "privacy_required") {
            set({ privacyPrompt: true });
            return;
          }
          throw e;
        }
      }),

    setPrivacyPrompt: (privacyPrompt) => set({ privacyPrompt }),

    cancel: async () => {
      const r = get().reading;
      if (!r) return;
      try {
        if (!(await readingIpc.cancel(r.id))) toast("info", "Lượt đọc không còn chạy");
      } catch (e) {
        toastError(e, "Không dừng được");
      }
    },

    open: async (id) => {
      const ticket = ++generation;
      set({ ...base, phase: "interpreting", buffering: true });
      try {
        const snap = await readingIpc.get(id);
        if (ticket !== generation) return;
        set((s) => ({ ...replay(snap, s.buffer), buffering: false, buffer: [] }));
      } catch (e) {
        if (ticket !== generation) return;
        set({ ...base });
        toastError(e, "Không mở được lượt đọc");
      }
    },

    ingest: (env) => {
      const s = get();
      if (s.buffering) {
        if (!s.reading || env.reading_id === s.reading.id) set({ buffer: [...s.buffer, env] });
        return;
      }
      const v = classify(s, env);
      if (v === "drop") return;
      if (v === "gap") {
        set({ buffering: true, buffer: [env] });
        void get().resync();
        return;
      }
      const next = applyEvent(s, env);
      set(next);
      if (env.payload.type === "support_required") useUi.getState().openSupport("crisis");
    },

    resync: async () => {
      const r = get().reading;
      if (!r) return;
      const ticket = generation;
      try {
        const snap = await readingIpc.get(r.id);
        if (ticket !== generation) return;
        set((s) => {
          const next = replay(snap, s.buffer);
          return { ...next, buffering: false, buffer: [] };
        });
      } catch (e) {
        if (ticket !== generation) return;
        set({ buffering: false, buffer: [] });
        toastError(e, "Không đồng bộ lại được lượt đọc");
      }
    },
  };
});
