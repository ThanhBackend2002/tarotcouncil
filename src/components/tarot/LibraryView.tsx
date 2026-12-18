import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ChevronLeft, ChevronRight, FolderOpen, Info, RotateCw, Search, X, ZoomIn, ZoomOut } from "lucide-react";
import type { Arcana, Card, Element } from "../../lib/contracts";
import { CARD_ASPECT, cardImage } from "../../lib/cardArt";
import { formatDate } from "../../lib/agents";
import { inTauri } from "../../lib/ipc";
import {
  ARCANA_LABEL,
  drawCounts,
  drawHistory,
  ELEMENT_LABEL,
  filterCards,
  NO_LIBRARY_FILTER,
  SUIT_LABEL,
  type LibraryFilter,
  type SuitKey,
} from "../../lib/library";
import { metaIpc, type JournalEntry } from "../../lib/readingMeta";
import { useCatalog } from "../../store/catalog";
import { useReading } from "../../store/reading";
import { useUi } from "../../store/ui";
import { Dialog } from "../Dialog";
import { Badge, Button, cx, Panel } from "../ui";

const SELECT = "h-8 min-w-0 rounded-control border border-line-strong bg-surface px-2 text-xs text-fg-soft focus:border-accent focus:outline-none";

/** Thư viện 78 lá: tra cứu offline (bộ bài và ảnh đóng gói cùng app, không cần mạng hay API key). */
export function LibraryView({ active }: { active: boolean }) {
  const deck = useCatalog((s) => s.deck);
  const loadCatalog = useCatalog((s) => s.load);
  const catalogLoading = useCatalog((s) => s.loading);
  const [filter, setFilter] = useState<LibraryFilter>(NO_LIBRARY_FILTER);
  const [selected, setSelected] = useState<string | null>(null);
  const [entries, setEntries] = useState<JournalEntry[] | null>(null);
  const [historyError, setHistoryError] = useState(false);

  useEffect(() => {
    if (active) void loadCatalog();
  }, [active, loadCatalog]);

  // Lịch sử rút lấy từ Nhật ký cục bộ (Rust, không gọi mạng); nạp lại mỗi lần mở tab.
  useEffect(() => {
    if (!active || !inTauri()) return;
    let cancelled = false;
    metaIpc
      .overview("")
      .then((o) => {
        if (!cancelled) {
          setEntries(o.entries);
          setHistoryError(false);
        }
      })
      .catch(() => !cancelled && setHistoryError(true));
    return () => {
      cancelled = true;
    };
  }, [active]);

  const cards = deck?.cards ?? [];
  const shown = useMemo(() => filterCards(cards, filter), [cards, filter]);
  const counts = useMemo(() => drawCounts(entries ?? []), [entries]);
  const patch = (p: Partial<LibraryFilter>) => setFilter((f) => ({ ...f, ...p }));
  const idx = selected ? shown.findIndex((c) => c.id === selected) : -1;
  const card = idx >= 0 ? shown[idx]! : null;
  const step = useCallback(
    (d: number) => {
      if (!shown.length) return;
      const i = idx < 0 ? 0 : (idx + d + shown.length) % shown.length;
      setSelected(shown[i]!.id);
    },
    [shown, idx],
  );
  const dirty = filter.query !== "" || filter.arcana !== "all" || filter.suit !== "all" || filter.element !== "all";

  return (
    <div className="mx-auto h-full max-w-5xl space-y-4 overflow-y-auto px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-2xl font-semibold tracking-tight">Thư viện</h1>
          <p className="text-xs text-fg-subtle">
            {cards.length || 78} lá Rider–Waite–Smith (1909, phạm vi công cộng) · tra cứu hoàn toàn offline, không cần khoá API.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <input
            value={filter.query}
            onChange={(e) => patch({ query: e.target.value })}
            placeholder="Tìm tên Việt / Anh, từ khoá…"
            aria-label="Tìm trong Thư viện"
            className="h-8 w-full rounded-control border border-line-strong bg-surface pr-2 pl-8 text-sm focus:border-accent focus:outline-none"
          />
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Nhóm bài" className={SELECT} value={filter.arcana} onChange={(e) => patch({ arcana: e.target.value as Arcana | "all", suit: e.target.value === "major" ? "all" : filter.suit })}>
          <option value="all">Cả bộ bài</option>
          {(Object.keys(ARCANA_LABEL) as Arcana[]).map((a) => (
            <option key={a} value={a}>
              {ARCANA_LABEL[a]}
            </option>
          ))}
        </select>
        <select aria-label="Chất" className={SELECT} value={filter.suit} disabled={filter.arcana === "major"} onChange={(e) => patch({ suit: e.target.value as SuitKey | "all" })}>
          <option value="all">Mọi chất</option>
          {(Object.keys(SUIT_LABEL) as SuitKey[]).map((s) => (
            <option key={s} value={s}>
              {SUIT_LABEL[s]}
            </option>
          ))}
        </select>
        <select aria-label="Nguyên tố" className={SELECT} value={filter.element} onChange={(e) => patch({ element: e.target.value as Element | "all" })}>
          <option value="all">Mọi nguyên tố</option>
          {(Object.keys(ELEMENT_LABEL) as Element[]).map((el) => (
            <option key={el} value={el}>
              {ELEMENT_LABEL[el]}
            </option>
          ))}
        </select>
        {dirty && (
          <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={() => setFilter(NO_LIBRARY_FILTER)}>
            Bỏ lọc
          </Button>
        )}
        <span className="ml-auto text-xs text-fg-subtle" aria-live="polite">
          {shown.length}/{cards.length} lá
        </span>
      </div>

      {historyError && (
        <p role="status" className="flex items-start gap-2 text-xs text-fg-subtle">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Chưa đọc được lịch sử rút từ Nhật ký; phần tra cứu lá bài vẫn dùng bình thường.
        </p>
      )}
      {!inTauri() && (
        <p role="status" className="flex items-start gap-2 text-xs text-fg-subtle">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Lịch sử rút chỉ có khi chạy trong ứng dụng.
        </p>
      )}

      {cards.length === 0 && (
        <p className="py-16 text-center text-sm text-fg-subtle">{catalogLoading ? "Đang nạp bộ bài…" : "Chưa nạp được bộ bài. Chuyển tab rồi quay lại để thử lại."}</p>
      )}
      {cards.length > 0 && shown.length === 0 && <p className="py-16 text-center text-sm text-fg-subtle">Không có lá nào khớp.</p>}

      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7">
        {shown.map((c) => {
          const n = counts.get(c.name_vi) ?? 0;
          const src = cardImage(c.art_key);
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setSelected(c.id)}
                aria-label={`${c.name_vi} (${c.name_en})${n ? `, đã rút ${n} lần` : ""}`}
                className="group block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                <span
                  className="relative block overflow-hidden rounded-[6%] bg-surface-2 shadow-lg shadow-black/50 ring-1 ring-black/40 transition-transform duration-200 group-hover:-translate-y-1 group-hover:shadow-xl motion-reduce:transition-none motion-reduce:group-hover:translate-y-0"
                  style={{ aspectRatio: `${CARD_ASPECT}` }}
                >
                  {src && <img src={src} alt="" loading="lazy" draggable={false} className="size-full object-cover" />}
                  <span aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-white/0 via-white/10 to-white/0 opacity-0 transition-opacity group-hover:opacity-100" />
                  {n > 0 && (
                    <span className="absolute top-1 right-1 rounded-full bg-black/70 px-1.5 text-[10px] font-medium text-amber-200 tabular-nums">×{n}</span>
                  )}
                </span>
                <span className="mt-1.5 block truncate font-serif text-xs text-fg-soft group-hover:text-fg">{c.name_vi}</span>
                <span className="block truncate text-[10px] text-fg-subtle">{c.name_en}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {card && <CardDialog card={card} entries={entries} onClose={() => setSelected(null)} onStep={step} />}
    </div>
  );
}

function CardDialog({ card, entries, onClose, onStep }: { card: Card; entries: JournalEntry[] | null; onClose: () => void; onStep: (d: number) => void }) {
  const [reversed, setReversed] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const reduced = useUi((s) => s.reducedMotion);
  const open = useReading((s) => s.open);
  const setTab = useUi((s) => s.setTab);
  const history = useMemo(() => (entries ? drawHistory(entries, card) : null), [entries, card]);
  const cardKey = card.id;
  const stepRef = useRef(onStep);
  useEffect(() => {
    stepRef.current = onStep;
  }, [onStep]);

  // Đổi lá thì về chiều xuôi + thu nhỏ.
  useEffect(() => {
    setReversed(false);
    setZoom(false);
  }, [cardKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      if (e.key === "ArrowLeft") stepRef.current(-1);
      else if (e.key === "ArrowRight") stepRef.current(1);
      else if (e.key.toLowerCase() === "r") setReversed((v) => !v);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const noMotion = reduced === "on" || (reduced !== "off" && typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (noMotion || e.pointerType === "touch") return;
    const r = e.currentTarget.getBoundingClientRect();
    setTilt({ x: ((e.clientX - r.left) / r.width - 0.5) * 2, y: ((e.clientY - r.top) / r.height - 0.5) * 2 });
  };

  const src = cardImage(card.art_key);
  const keywords = reversed ? card.keywords_reversed : card.keywords_upright;
  const meaning = reversed ? card.meaning_reversed : card.meaning_upright;
  const label = card.arcana === "major" ? `Ẩn Chính ${card.rank}` : `${SUIT_LABEL[card.suit as SuitKey] ?? ""} · ${card.rank}`;

  return (
    <Dialog
      open
      onClose={onClose}
      title={
        <span className="font-serif text-base">
          {card.name_vi} <span className="text-xs font-normal text-fg-subtle">{card.name_en}</span>
        </span>
      }
      className="max-h-[92vh] max-w-3xl! overflow-y-auto"
      footer={
        <>
          <Button size="sm" variant="ghost" icon={<ChevronLeft className="size-3.5" />} onClick={() => onStep(-1)}>
            Lá trước
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onStep(1)}>
            Lá sau
            <ChevronRight className="size-3.5" aria-hidden />
          </Button>
        </>
      }
    >
      <div className={cx("grid gap-4", zoom ? "grid-cols-1" : "sm:grid-cols-[14rem_1fr]")}>
        <div className="space-y-2">
          <div
            onPointerMove={onMove}
            onPointerLeave={() => setTilt({ x: 0, y: 0 })}
            style={{ perspective: 900 }}
            className={cx("mx-auto", zoom ? "w-full max-w-md" : "w-48 sm:w-full")}
          >
            <div
              className="overflow-hidden rounded-[6%] bg-[#f4ecd8] shadow-2xl shadow-black/60 ring-1 ring-black/40 transition-transform duration-200 ease-out motion-reduce:transition-none"
              style={{
                aspectRatio: `${CARD_ASPECT}`,
                transform: `rotateY(${tilt.x * 8}deg) rotateX(${-tilt.y * 8}deg)`,
              }}
            >
              {src ? (
                <img src={src} alt={`${card.name_vi}, ${reversed ? "chiều ngược" : "chiều xuôi"}`} draggable={false} className={cx("size-full object-cover transition-transform duration-500 motion-reduce:transition-none", reversed && "rotate-180")} />
              ) : (
                <div className="grid size-full place-items-center text-xs text-fg-subtle">Không có ảnh</div>
              )}
            </div>
          </div>
          <div className="flex justify-center gap-1.5">
            <Button size="sm" variant={reversed ? "primary" : "outline"} aria-pressed={reversed} icon={<RotateCw className="size-3.5" />} onClick={() => setReversed((v) => !v)} title="Đổi xuôi/ngược (phím R)">
              {reversed ? "Ngược" : "Xuôi"}
            </Button>
            <Button size="sm" variant="ghost" aria-pressed={zoom} icon={zoom ? <ZoomOut className="size-3.5" /> : <ZoomIn className="size-3.5" />} onClick={() => setZoom((v) => !v)}>
              {zoom ? "Thu nhỏ" : "Phóng to"}
            </Button>
          </div>
        </div>

        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            <Badge>{label}</Badge>
            <Badge tone="info">{ELEMENT_LABEL[card.element]}</Badge>
            <Badge tone={reversed ? "warning" : "success"}>{reversed ? "Chiều ngược" : "Chiều xuôi"}</Badge>
          </div>
          <div>
            <p className="mb-1 text-[11px] tracking-wide text-fg-subtle uppercase">Từ khoá</p>
            <p className="flex flex-wrap gap-1.5">
              {keywords.length ? keywords.map((k) => <Badge key={k}>{k}</Badge>) : <span className="text-sm text-fg-subtle">—</span>}
            </p>
          </div>
          <div>
            <p className="mb-1 text-[11px] tracking-wide text-fg-subtle uppercase">Ý nghĩa gốc (có sẵn trong app)</p>
            <p className="font-serif text-[15px] leading-relaxed text-fg-soft">{meaning || "—"}</p>
          </div>

          <Panel className="space-y-2 p-3">
            <p className="text-[11px] tracking-wide text-fg-subtle uppercase">Đã rút trong Nhật ký</p>
            {!history ? (
              <p className="text-sm text-fg-subtle">{inTauri() ? "Đang tải…" : "Chỉ có trong ứng dụng."}</p>
            ) : history.recent.length === 0 ? (
              <p className="text-sm text-fg-subtle">Bạn chưa rút lá này.</p>
            ) : (
              <>
                <p className="text-sm">
                  {history.upright + history.reversed} lần · {history.upright} xuôi · {history.reversed} ngược
                </p>
                <ul className="space-y-1">
                  {history.recent.slice(0, 5).map((h, i) => (
                    <li key={`${h.id}-${i}`} className="flex items-center gap-2 text-xs">
                      <span className="min-w-0 flex-1 truncate text-fg-muted">
                        {formatDate(h.created_at)} · {h.reversed ? "ngược" : "xuôi"} · “{h.question}”
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<FolderOpen className="size-3.5" />}
                        title="Mở lượt đọc"
                        onClick={() => {
                          void open(h.id);
                          setTab("reading");
                          onClose();
                        }}
                      />
                    </li>
                  ))}
                </ul>
                {history.recent.length > 5 && <p className="text-[11px] text-fg-subtle">Hiện 5 lần gần nhất / {history.recent.length}. Khớp theo tên lá tiếng Việt.</p>}
              </>
            )}
          </Panel>
        </div>
      </div>
    </Dialog>
  );
}
