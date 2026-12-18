import { create } from "zustand";
import { isCustomSpreadId, type Card, type Deck, type Reading, type Spread, type SpreadSnapshot } from "../lib/contracts";
import { readingIpc } from "../lib/ipc";
import { toastError } from "./toast";

/** Bộ bài + kiểu trải từ Rust (nguồn sự thật duy nhất), nạp 1 lần. */
interface CatalogStore {
  deck: Deck | null;
  spreads: Spread[];
  byId: Map<string, Card>;
  loading: boolean;
  load: () => Promise<void>;
}

export const useCatalog = create<CatalogStore>((set, get) => ({
  deck: null,
  spreads: [],
  byId: new Map(),
  loading: false,
  load: async () => {
    if (get().deck || get().loading) return;
    set({ loading: true });
    try {
      const [deck, spreads] = await Promise.all([readingIpc.getDeck(), readingIpc.listSpreads()]);
      set({ deck, spreads, byId: new Map(deck.cards.map((c) => [c.id, c])) });
    } catch (e) {
      toastError(e, "Không nạp được bộ bài");
    } finally {
      set({ loading: false });
    }
  },
}));

export const spreadOf = (spreads: Spread[], id: string | undefined) => spreads.find((s) => s.id === id);

/** Bản chụp → `Spread` để vẽ bàn / sơ đồ. `id` là `spread_id` của lượt đọc. */
export const snapshotToSpread = (id: string, snap: SpreadSnapshot): Spread => ({
  id,
  name_vi: snap.name_vi,
  description_vi: snap.description_vi,
  positions: snap.positions,
  custom: true,
});

/** Kiểu trải của 1 lượt đọc: trải riêng LUÔN lấy từ snapshot lưu cùng lượt, kiểu dựng sẵn lấy theo id. */
export function resolveSpread(spreads: Spread[], reading: Pick<Reading, "spread_id" | "spread_snapshot"> | null | undefined): Spread | undefined {
  if (!reading) return undefined;
  if (isCustomSpreadId(reading.spread_id)) return reading.spread_snapshot ? snapshotToSpread(reading.spread_id, reading.spread_snapshot) : undefined;
  return spreadOf(spreads, reading.spread_id);
}

/** Tên hiển thị của `spread_id` trong danh sách (Nhật ký, thống kê): trải riêng không có tên trong bản tóm tắt. */
export const spreadName = (spreads: Spread[], id: string): string => spreadOf(spreads, id)?.name_vi ?? (isCustomSpreadId(id) ? "Trải riêng" : id);
