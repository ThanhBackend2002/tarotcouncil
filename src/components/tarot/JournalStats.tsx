import { useEffect, useMemo, useState } from "react";
import type { ReadingSummary } from "../../lib/contracts";
import { inTauri, readingIpc } from "../../lib/ipc";
import { journalStats, type Bucket } from "../../lib/journalStats";
import { spreadOf, useCatalog } from "../../store/catalog";
import { toastError } from "../../store/toast";
import { Panel } from "../ui";

/** Giới hạn của `list_readings` (Rust clamp). */
const LIMIT = 1000;
const pct = (x: number) => `${Math.round(x * 100)}%`;

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <Panel className="flex-1 p-3">
      <p className="text-[11px] tracking-wide text-fg-subtle uppercase">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
    </Panel>
  );
}

/** Thanh ngang xếp hạng: 1 chuỗi → 1 màu, giá trị ghi bằng chữ cạnh thanh (không dựa vào màu). */
function RankBars({ title, rows }: { title: string; rows: { label: string; count: number; note?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Panel className="p-3">
      <h3 className="mb-2 text-xs font-medium text-fg-muted">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-fg-subtle">Chưa có dữ liệu.</p>
      ) : (
        <ul className="space-y-1">
          {rows.map((r) => (
            <li key={r.label} className="grid grid-cols-[9rem_1fr_auto] items-center gap-2 text-sm" title={`${r.label}: ${r.count}${r.note ? ` · ${r.note}` : ""}`}>
              <span className="truncate text-fg-soft">{r.label}</span>
              <span className="h-2.5 rounded-r-[4px] bg-amber-400/80" style={{ width: `${(r.count / max) * 100}%` }} aria-hidden />
              <span className="text-xs text-fg-muted tabular-nums">
                {r.count}
                {r.note && <span className="text-fg-subtle"> · {r.note}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Cột theo tháng: neo ở đáy, nhãn tháng bên dưới, số trên đỉnh cột khác 0. */
function MonthColumns({ buckets }: { buckets: Bucket[] }) {
  const max = Math.max(1, ...buckets.map((b) => b.count));
  return (
    <Panel className="p-3">
      <h3 className="mb-2 text-xs font-medium text-fg-muted">Số lượt theo tháng (12 tháng gần nhất)</h3>
      <ol className="flex h-32 items-end gap-[2px]" aria-label="Số lượt theo tháng">
        {buckets.map((b) => (
          <li key={b.key} className="group flex h-full flex-1 flex-col items-center justify-end" title={`${b.key}: ${b.count} lượt`}>
            <span className="text-[10px] text-fg-muted tabular-nums">{b.count > 0 ? b.count : ""}</span>
            <span
              className="w-full max-w-6 rounded-t-[4px] bg-amber-400/80 group-hover:bg-amber-300"
              style={{ height: `${(b.count / max) * 80}%`, minHeight: b.count ? 2 : 0 }}
              aria-hidden
            />
            <span className="mt-1 text-[10px] text-fg-subtle">{b.key.slice(5)}</span>
            <span className="sr-only">
              {b.key}: {b.count} lượt
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export function JournalStats() {
  const spreads = useCatalog((s) => s.spreads);
  const [items, setItems] = useState<ReadingSummary[] | null>(null);

  useEffect(() => {
    if (!inTauri()) return;
    readingIpc.list(LIMIT).then(setItems, (e) => toastError(e, "Không tải được thống kê"));
  }, []);

  const st = useMemo(() => (items ? journalStats(items) : null), [items]);
  if (!st) return <p className="py-6 text-center text-sm text-fg-subtle">Đang tính thống kê…</p>;

  return (
    <section aria-label="Thống kê Nhật ký" className="space-y-3">
      <div className="flex gap-3">
        <Tile label="Lượt đọc" value={String(st.readings)} />
        <Tile label="Lá đã bốc" value={String(st.cards)} />
        <Tile label="Tỉ lệ lá ngược" value={st.reversedShare === null ? "—" : pct(st.reversedShare)} />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <RankBars
          title="Lá xuất hiện nhiều nhất"
          rows={st.topCards.map((c) => ({ label: c.name, count: c.count, note: c.reversed ? `${c.reversed} ngược` : undefined }))}
        />
        <RankBars title="Theo kiểu trải" rows={st.bySpread.map((b) => ({ label: spreadOf(spreads, b.key)?.name_vi ?? b.key, count: b.count }))} />
      </div>
      <MonthColumns buckets={st.byMonth} />
      <p className="text-[11px] text-fg-subtle">
        Tính trên máy này{items && items.length >= LIMIT ? `, ${LIMIT} lượt gần nhất` : ""}. Không tính các lượt đã tạm dừng vì lý do an toàn.
      </p>
    </section>
  );
}
