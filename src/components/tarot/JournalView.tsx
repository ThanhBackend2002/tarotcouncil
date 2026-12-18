import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  BadgeCheck,
  ChartColumn,
  ChevronDown,
  FileDown,
  FolderOpen,
  Info,
  NotebookPen,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  Trash,
  X,
} from "lucide-react";
import type { ReadingStatus, Verification } from "../../lib/contracts";
import { formatDate, STATUS_META } from "../../lib/agents";
import { cardImage } from "../../lib/cardArt";
import { inTauri, isCommandError, readingIpc } from "../../lib/ipc";
import {
  activeFilterCount,
  arrange,
  metaIpc,
  NO_FILTER,
  tagCounts,
  withMeta,
  type JournalEntry,
  type JournalFilter,
  type JournalOverview,
  type ReadingMeta,
} from "../../lib/readingMeta";
import { spreadName, useCatalog } from "../../store/catalog";
import { exportReading, useReading } from "../../store/reading";
import { toast, toastError } from "../../store/toast";
import { useUi } from "../../store/ui";
import { Dialog } from "../Dialog";
import { Badge, Button, cx, Panel, StatusBadge } from "../ui";
import { JournalMetaEditor } from "./JournalMetaEditor";
import { JournalStats } from "./JournalStats";

const SELECT =
  "h-8 min-w-0 rounded-control border border-line-strong bg-surface px-2 text-xs text-fg-soft focus:border-accent focus:outline-none";

/** Nhật ký lượt đọc: toàn bộ lượt (không cắt 1.000), tìm không dấu, lọc, ghim / thẻ / ghi chú riêng. */
export function JournalView({ active }: { active: boolean }) {
  const spreads = useCatalog((s) => s.spreads);
  const deck = useCatalog((s) => s.deck);
  const loadCatalog = useCatalog((s) => s.load);
  const open = useReading((s) => s.open);
  const current = useReading((s) => s.reading?.id);
  const setTab = useUi((s) => s.setTab);
  const [query, setQuery] = useState("");
  const [data, setData] = useState<JournalOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<JournalFilter>(NO_FILTER);
  const [showFilters, setShowFilters] = useState(false);
  const [verified, setVerified] = useState<Record<string, Verification>>({});
  const [confirm, setConfirm] = useState<JournalEntry | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [stats, setStats] = useState(false);
  // Danh sách thẻ gợi ý lấy từ lần tải KHÔNG kèm từ khoá (không bị thu hẹp theo kết quả tìm).
  const [allEntries, setAllEntries] = useState<JournalEntry[]>([]);

  const refresh = useCallback(async (q: string) => {
    if (!inTauri()) return;
    setLoading(true);
    try {
      const o = await metaIpc.overview(q);
      setData(o);
      if (!q.trim()) setAllEntries(o.entries);
    } catch (e) {
      if (isCommandError(e) && e.kind === "not_implemented") toast("warning", "Nhật ký chưa sẵn sàng", e.message);
      else toastError(e, "Không tải được Nhật ký");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void loadCatalog();
    const t = setTimeout(() => void refresh(query), query ? 250 : 0);
    return () => clearTimeout(t);
  }, [active, query, refresh, loadCatalog]);

  const artByName = useMemo(() => new Map((deck?.cards ?? []).map((c) => [c.name_vi, c.art_key])), [deck]);
  const entries = data?.entries ?? [];
  const shown = useMemo(() => arrange(entries, filter), [entries, filter]);
  const tags = useMemo(() => tagCounts(allEntries.length ? allEntries : entries), [allEntries, entries]);
  const spreadIds = useMemo(() => [...new Set(entries.map((e) => e.summary.spread_id))], [entries]);
  const nFilters = activeFilterCount(filter);
  const cardNames = useMemo(() => [...new Set(entries.flatMap((e) => e.summary.cards.map(([n]) => n)))].sort((a, b) => a.localeCompare(b, "vi")), [entries]);
  const patch = (p: Partial<JournalFilter>) => setFilter((f) => ({ ...f, ...p }));

  const verify = async (id: string) => {
    try {
      const v = await readingIpc.verify(id);
      setVerified((m) => ({ ...m, [id]: v }));
    } catch (e) {
      toastError(e, "Không kiểm chứng được");
    }
  };

  const applyMeta = useCallback((id: string, m: ReadingMeta) => {
    setData((d) => d && { ...d, entries: withMeta(d.entries, id, m) });
    setAllEntries((xs) => withMeta(xs, id, m));
  }, []);

  const togglePin = async (e: JournalEntry) => {
    try {
      applyMeta(e.summary.id, await metaIpc.set(e.summary.id, { pinned: !e.meta?.pinned }));
    } catch (err) {
      toastError(err, "Không ghim được");
    }
  };

  const remove = async (e: JournalEntry) => {
    const id = e.summary.id;
    try {
      await readingIpc.remove(id);
      setData((d) => d && { ...d, total: Math.max(0, d.total - 1), entries: d.entries.filter((x) => x.summary.id !== id) });
      setAllEntries((xs) => xs.filter((x) => x.summary.id !== id));
      setEditing((x) => (x === id ? null : x));
      if (current === id) useReading.getState().reset();
      toast("success", "Đã xoá lượt đọc", e.meta ? "Ghim, thẻ và ghi chú của lượt này cũng đã bị xoá." : undefined);
    } catch (err) {
      toastError(err, "Không xoá được");
    } finally {
      setConfirm(null);
    }
  };

  const total = data?.total ?? 0;
  const searching = query.trim().length > 0;

  return (
    <div className="mx-auto h-full max-w-4xl space-y-4 overflow-y-auto px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-2xl font-semibold tracking-tight">Nhật ký</h1>
          <p className="text-xs text-fg-subtle">
            {data ? `${total.toLocaleString("vi-VN")} lượt đọc trên máy này` : "Mọi lượt đọc lưu cục bộ, mở được khi không có mạng."}
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm câu hỏi, lá bài, ghi chú, thẻ…"
            aria-label="Tìm trong Nhật ký"
            className="h-8 w-full rounded-control border border-line-strong bg-surface pr-2 pl-8 text-sm focus:border-accent focus:outline-none"
          />
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" variant={showFilters || nFilters ? "primary" : "ghost"} icon={<SlidersHorizontal className="size-3.5" />} aria-expanded={showFilters} onClick={() => setShowFilters((v) => !v)}>
            Lọc{nFilters > 0 && ` (${nFilters})`}
          </Button>
          <Button size="sm" variant="ghost" icon={<RefreshCw className="size-3.5" />} loading={loading} onClick={() => void refresh(query)} title="Tải lại" />
          <Button size="sm" variant={stats ? "primary" : "ghost"} icon={<ChartColumn className="size-3.5" />} aria-pressed={stats} onClick={() => setStats((v) => !v)}>
            Thống kê
          </Button>
        </div>
      </header>

      {showFilters && (
        <Panel className="space-y-3 p-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            <label className="space-y-1 text-[11px] text-fg-subtle">
              Trạng thái
              <select className={cx(SELECT, "w-full")} value={filter.status} onChange={(e) => patch({ status: e.target.value as ReadingStatus | "all" })}>
                <option value="all">Tất cả</option>
                {(Object.keys(STATUS_META) as (ReadingStatus | "idle")[])
                  .filter((s): s is ReadingStatus => s !== "idle")
                  .map((s) => (
                    <option key={s} value={s}>
                      {STATUS_META[s].label}
                    </option>
                  ))}
              </select>
            </label>
            <label className="space-y-1 text-[11px] text-fg-subtle">
              Kiểu trải
              <select className={cx(SELECT, "w-full")} value={filter.spreadId} onChange={(e) => patch({ spreadId: e.target.value })}>
                <option value="all">Tất cả</option>
                {spreadIds.map((id) => (
                  <option key={id} value={id}>
                    {spreadName(spreads, id)}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-[11px] text-fg-subtle">
              Loại lượt
              <select className={cx(SELECT, "w-full")} value={filter.kind} onChange={(e) => patch({ kind: e.target.value as JournalFilter["kind"] })}>
                <option value="all">Tất cả</option>
                <option value="normal">Trải bài</option>
                <option value="daily">Lá của ngày</option>
              </select>
            </label>
            <label className="space-y-1 text-[11px] text-fg-subtle">
              Lá bài
              <select className={cx(SELECT, "w-full")} value={filter.card} onChange={(e) => patch({ card: e.target.value })}>
                <option value="">Bất kỳ</option>
                {cardNames.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-[11px] text-fg-subtle">
              Chiều {filter.card ? "của lá đã chọn" : "của bất kỳ lá nào"}
              <select className={cx(SELECT, "w-full")} value={filter.orientation} onChange={(e) => patch({ orientation: e.target.value as JournalFilter["orientation"] })}>
                <option value="any">Cả hai</option>
                <option value="upright">Xuôi</option>
                <option value="reversed">Ngược</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Chip on={filter.pinnedOnly} onClick={() => patch({ pinnedOnly: !filter.pinnedOnly })} icon={<Pin className="size-3" />}>
              Đã ghim
            </Chip>
            <Chip on={filter.withNotes} onClick={() => patch({ withNotes: !filter.withNotes })} icon={<NotebookPen className="size-3" />}>
              Có ghi chú
            </Chip>
            {tags.map((t) => (
              <Chip key={t.tag} on={filter.tag?.toLowerCase() === t.tag.toLowerCase()} onClick={() => patch({ tag: filter.tag?.toLowerCase() === t.tag.toLowerCase() ? null : t.tag })}>
                #{t.tag} <span className="text-fg-subtle">{t.count}</span>
              </Chip>
            ))}
            {nFilters > 0 && (
              <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={() => setFilter(NO_FILTER)} className="ml-auto">
                Bỏ lọc
              </Button>
            )}
          </div>
        </Panel>
      )}

      {stats && active && <JournalStats />}

      {data?.truncated && (
        <Notice tone="warn">
          Nhật ký có hơn {data.max.toLocaleString("vi-VN")} lượt — chỉ hiển thị {data.max.toLocaleString("vi-VN")} lượt gần nhất; các lượt cũ hơn vẫn còn trên đĩa nhưng chưa tìm hoặc lọc được ở đây.
        </Notice>
      )}
      {data?.search_degraded && searching && (
        <Notice tone="warn">Chỉ mục tìm kiếm đang được dựng lại: kết quả hiện chỉ khớp câu hỏi, tổng hợp, tên lá, ghi chú và thẻ.</Notice>
      )}
      {(searching || nFilters > 0) && data && (
        <p className="text-xs text-fg-subtle" aria-live="polite">
          {shown.length.toLocaleString("vi-VN")} / {total.toLocaleString("vi-VN")} lượt{searching && " khớp từ khoá"}
          {nFilters > 0 && " · đang lọc"}. Bộ lọc áp lên {searching ? "kết quả tìm" : "toàn bộ Nhật ký"}; ghi chú và thẻ khớp theo chuỗi con không dấu.
        </p>
      )}

      {shown.length === 0 && !loading && (
        <p className="py-16 text-center text-sm text-fg-subtle">
          {!inTauri()
            ? "Nhật ký chỉ có trong ứng dụng Tauri."
            : searching || nFilters > 0
              ? "Không có lượt đọc nào khớp."
              : "Chưa có lượt đọc nào. Rút một lá ở Bàn bài, nó sẽ nằm ở đây."}
        </p>
      )}

      <ul className="space-y-2.5">
        {shown.map((e) => {
          const r = e.summary;
          const v = verified[r.id];
          const meta = e.meta;
          const isOpen = editing === r.id;
          return (
            <li key={r.id}>
              <Panel className={cx("space-y-2 p-3.5", meta?.pinned && "border-accent/50 bg-accent-subtle/30")}>
                <div className="flex items-start gap-3">
                  <div className="flex shrink-0 gap-1" aria-hidden>
                    {r.cards.slice(0, 4).map(([name, rev], i) => {
                      const src = cardImage(artByName.get(name) ?? "");
                      return src ? (
                        <img key={i} src={src} alt="" loading="lazy" className={cx("h-14 w-8 rounded-[3px] object-cover shadow-md shadow-black/40", rev && "rotate-180")} />
                      ) : null;
                    })}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-fg-subtle">
                      {r.kind === "daily" && <Sun className="size-3" aria-label="Lá của ngày" />}
                      {formatDate(r.created_at)} · {r.kind === "daily" ? "Lá của ngày" : spreadName(spreads, r.spread_id)}
                    </p>
                    <p className="font-serif text-base leading-snug font-medium break-words">“{r.question}”</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <StatusBadge status={r.status} />
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-pressed={!!meta?.pinned}
                      icon={meta?.pinned ? <PinOff className="size-3.5 text-accent-fg" /> : <Pin className="size-3.5" />}
                      title={meta?.pinned ? "Bỏ ghim" : "Ghim lên đầu"}
                      onClick={() => void togglePin(e)}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {r.cards.map(([name, rev], i) => (
                    <Badge key={i} tone={rev ? "warning" : "neutral"}>
                      {name}
                      {rev ? " (ngược)" : ""}
                    </Badge>
                  ))}
                  {meta?.tags.map((t) => (
                    <Badge key={t} tone="info">
                      #{t}
                    </Badge>
                  ))}
                </div>
                {r.summary && <p className="line-clamp-2 text-sm text-fg-muted">{r.summary}</p>}
                {meta?.notes && !isOpen && (
                  <p className="line-clamp-2 border-l-2 border-line-strong pl-2.5 text-sm whitespace-pre-line text-fg-soft italic">{meta.notes}</p>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <Button
                    size="sm"
                    icon={<FolderOpen className="size-3.5" />}
                    onClick={() => {
                      void open(r.id);
                      setTab("reading");
                    }}
                  >
                    Mở
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<NotebookPen className="size-3.5" />}
                    aria-expanded={isOpen}
                    onClick={() => setEditing(isOpen ? null : r.id)}
                  >
                    Ghi chú &amp; thẻ
                    <ChevronDown className={cx("size-3 transition-transform", isOpen && "rotate-180")} aria-hidden />
                  </Button>
                  <Button size="sm" variant="ghost" icon={<BadgeCheck className="size-3.5" />} onClick={() => void verify(r.id)}>
                    Kiểm chứng
                  </Button>
                  {r.status === "done" && (
                    <Button size="sm" variant="ghost" icon={<FileDown className="size-3.5" />} onClick={() => void exportReading(r.id)}>
                      Xuất
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" icon={<Trash className="size-3.5" />} onClick={() => setConfirm(e)}>
                    Xoá
                  </Button>
                  {v && (
                    <span className={v.verified ? "text-xs text-success" : "flex items-center gap-1 text-xs text-warn"} title={v.problems.join("\n")}>
                      {!v.verified && <ShieldAlert className="size-3.5" aria-hidden />}
                      {v.label}
                    </span>
                  )}
                </div>
                {isOpen && (
                  <JournalMetaEditor
                    readingId={r.id}
                    meta={meta}
                    onSaved={(m) => applyMeta(r.id, m)}
                    suggestions={tags.map((t) => t.tag)}
                  />
                )}
              </Panel>
            </li>
          );
        })}
      </ul>

      <Dialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        tone="danger"
        title="Xoá lượt đọc?"
        description="Lượt đọc, dòng chỉ mục tìm kiếm và ghim / thẻ / ghi chú riêng của lượt này sẽ bị xoá vĩnh viễn khỏi máy này."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Huỷ
            </Button>
            <Button variant="danger" onClick={() => confirm && void remove(confirm)}>
              Xoá
            </Button>
          </>
        }
      >
        {confirm && <p className="text-sm break-words text-fg-soft">“{confirm.summary.question}”</p>}
      </Dialog>
    </div>
  );
}

function Chip({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon?: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs ring-1 ring-inset transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        on ? "bg-accent text-on-accent ring-accent" : "text-fg-soft ring-line-strong hover:bg-surface-2",
      )}
    >
      {icon}
      {children}
    </button>
  );
}

function Notice({ tone, children }: { tone: "warn" | "info"; children: ReactNode }) {
  return (
    <p role="status" className={cx("flex items-start gap-2 rounded-control border px-3 py-2 text-xs", tone === "warn" ? "border-warn-line bg-warn-subtle text-warn" : "border-info-line bg-info-subtle text-info")}>
      <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
