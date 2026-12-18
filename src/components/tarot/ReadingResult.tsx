import { useEffect, useMemo, useRef, useState } from "react";
import type { Draw, Spread } from "../../lib/contracts";
import { pickPosition, positionEntries, showDebate } from "../../lib/councilView";
import { useCatalog } from "../../store/catalog";
import { useResolver } from "../../store/config";
import { unconfirmed, useFlight, useLanded } from "../../store/flight";
import { useReading } from "../../store/reading";
import { cx } from "../ui";
import { FollowUpPanel } from "./FollowUpPanel";
import { PositionDetail, PositionPicker, SummarySection, SupportNotice, type PickerItem } from "./ResultSections";
import { TarotCard } from "./TarotCard";

/** Bàn trải: chiều cao chuẩn hoá của mặt bàn so với chiều rộng (khung 16:10). */
const BOARD_ASPECT = 10 / 16;
/** Vùng đặt lá chiếm 88% bề rộng, 84% chiều cao bàn (phần còn lại là lề). */
const SPAN_X = 0.88;
const SPAN_Y = 0.84;

/** Bề rộng lá (% bề rộng bàn) để lá cao nhất lọt giữa 2 vị trí gần nhau nhất. */
function cardWidth(spread: Spread): number {
  const ps = spread.positions;
  let minDy = 1;
  let minDx = 1;
  for (const a of ps) {
    for (const b of ps) {
      if (a === b || a.rotation || b.rotation) continue;
      if (Math.abs(a.x - b.x) < 0.05) minDy = Math.min(minDy, Math.abs(a.y - b.y));
      if (Math.abs(a.y - b.y) < 0.05) minDx = Math.min(minDx, Math.abs(a.x - b.x));
    }
  }
  // Chừa khoảng giữa 2 lá; trải ≤ 5 lá có nhãn vị trí dưới mỗi lá → chừa thêm.
  const gap = ps.length <= 5 ? 0.68 : 0.85;
  const byHeight = ((minDy * SPAN_Y * BOARD_ASPECT * gap) / (60 / 35)) * 100;
  const byWidth = minDx * SPAN_X * 0.8 * 100;
  return Math.min(18, byHeight, byWidth, ((BOARD_ASPECT * 0.8) / (60 / 35)) * 100);
}

function Placeholder({ rotation, glow }: { rotation: number; glow?: boolean }) {
  return (
    <div
      className={cx(
        "w-full rounded-[6%] border border-dashed",
        glow ? "animate-pulse border-amber-300 bg-amber-300/15 shadow-[0_0_16px_rgba(252,211,77,0.45)]" : "border-amber-200/40 bg-black/10",
      )}
      style={{ aspectRatio: "35 / 60", rotate: `${rotation}deg` }}
    />
  );
}

/**
 * Lá trên bàn trải. Lá vừa bốc (đang bay từ quạt) → giữ chỗ trống tới khi đáp → hiện mặt lưng → lật ngửa.
 * Lá có sẵn (mở lượt cũ) → hiện ngửa ngay, không hiệu ứng.
 */
function BoardCard({ draw, rotation, animate }: { draw: Draw; rotation: number; animate: boolean }) {
  const inFlight = useFlight((s) => s.flights.some((f) => f.fanIndex === draw.fan_index));
  const arriving = useRef(inFlight);
  const [revealed, setRevealed] = useState(!inFlight);
  useEffect(() => {
    if (!arriving.current || inFlight) return;
    arriving.current = false;
    const t = setTimeout(() => setRevealed(true), animate ? 90 : 0);
    return () => clearTimeout(t);
  }, [inFlight, animate]);
  if (inFlight) return <Placeholder rotation={rotation} glow />;
  return <TarotCard draw={draw} revealed={revealed} width="100%" animate={animate} rotation={rotation} />;
}

/** Lá RWS cỡ lớn đặt theo `x, y, rotation` của từng vị trí. */
export function SpreadBoard({
  spread,
  animate,
  slotAttr = "data-slot",
  className,
}: {
  spread: Spread;
  animate: boolean;
  slotAttr?: "data-slot" | "data-popup-slot";
  className?: string;
}) {
  const reading = useReading((s) => s.reading)!;
  const phase = useReading((s) => s.phase);
  const inAir = useFlight((s) => unconfirmed(s.flights, reading.picks));
  const cw = cardWidth(spread);
  const nextPos = phase === "drawing" ? reading.draws.length + inAir : -1;
  return (
    <section
      aria-label={`Bàn trải ${spread.name_vi}`}
      className={cx(
        "relative w-full overflow-hidden rounded-panel border border-amber-500/20 bg-[radial-gradient(ellipse_at_center,#4c1d95_0%,#2e1065_60%,#1e1036_100%)]",
        className,
      )}
      style={{ aspectRatio: `${1 / BOARD_ASPECT}` }}
    >
      <div className="pointer-events-none absolute inset-3 rounded-md border border-amber-300/20" />
      {spread.positions.map((p) => {
        const d = reading.draws.find((x) => x.position === p.index) ?? null;
        return (
          <div
            key={p.index}
            className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
            style={{ left: `${((1 - SPAN_X) / 2 + p.x * SPAN_X) * 100}%`, top: `${((1 - SPAN_Y) / 2 + p.y * SPAN_Y) * 100}%`, width: `${cw}%`, zIndex: p.rotation ? 3 : 2 }}
          >
            {/* data-slot / data-popup-slot: đích của lá bay (CardFlights). */}
            <div {...{ [slotAttr]: p.index }} data-rot={p.rotation} className="w-full">
              {d ? <BoardCard draw={d} rotation={p.rotation} animate={animate} /> : <Placeholder rotation={p.rotation} glow={p.index === nextPos} />}
            </div>
            {!p.rotation && spread.positions.length <= 5 && (
              <span className="mt-1 max-w-[140%] truncate rounded-sm bg-black/50 px-1 text-[10px] text-amber-100">
                {p.index + 1}. {p.label_vi}
              </span>
            )}
          </div>
        );
      })}
    </section>
  );
}

/**
 * Trang chữ của kết quả (plan v5 §2 — "Hội đồng và kết quả"). KHÔNG dựng lại bàn trải: bàn tương tác nằm ở nơi khác.
 * Tổng kết → đồng thuận/khác biệt → việc có thể thử, rồi chọn một lá để so các góc nhìn cạnh nhau.
 *
 * `selected` = chỉ số VỊ TRÍ (không phải `fan_index`). Có `onSelect` thì cha quản lý lựa chọn (đồng bộ với bàn);
 * không có thì tự giữ trạng thái cục bộ.
 */
export function ReadingResult({
  spread,
  animate,
  selected,
  onSelect,
}: {
  spread: Spread;
  animate: boolean;
  selected?: number;
  onSelect?: (index: number) => void;
}) {
  const reading = useReading((s) => s.reading);
  const synthesis = useReading((s) => s.synthesis);
  const synthesisRunning = useReading((s) => s.synthesisRunning);
  const phase = useReading((s) => s.phase);
  const readers = useReading((s) => s.readers);
  const byId = useCatalog((c) => c.byId);
  const landed = useLanded(reading?.draws ?? []);
  const resolve = useResolver(reading?.cast);
  const [local, setLocal] = useState<number | null>(null);

  const items: PickerItem[] = useMemo(
    () => spread.positions.map((p) => ({ index: p.index, label: p.label_vi, draw: landed.find((d) => d.position === p.index) ?? null })),
    [spread, landed],
  );
  const current = pickPosition(selected ?? local, landed);
  const draw = current == null ? null : (landed.find((d) => d.position === current) ?? null);
  const entries = useMemo(() => (reading && draw ? positionEntries(reading, draw, readers, phase) : []), [reading, draw, readers, phase]);

  if (!reading) return null;
  if (phase === "support" || reading.status === "support") return <SupportNotice />;

  const choose = (i: number) => {
    setLocal(i);
    onSelect?.(i);
  };
  const debate = showDebate(reading, readers);
  const chiefName = reading.kind === "daily" ? "" : resolve(reading.chief_reader_id).name;
  const showFollowUp = phase === "done" && reading.status === "done";

  return (
    <div className="mx-auto max-w-[68ch] min-w-0 space-y-8 pb-6 [text-wrap:pretty]" data-animate={animate ? "on" : "off"}>
      <SummarySection reading={reading} phase={phase} synthesis={synthesis} synthesisRunning={synthesisRunning} debate={debate} chiefName={chiefName} />

      <section className="space-y-4" aria-label="Từng lá">
        <div className="space-y-2">
          <h2 className="font-serif text-lg font-semibold">Đọc theo từng lá</h2>
          <PositionPicker items={items} selected={current} onSelect={choose} />
        </div>
        {draw ? (
          <PositionDetail draw={draw} card={byId.get(draw.card_id)} spread={spread} entries={entries} resolve={resolve} />
        ) : (
          <p className="text-sm text-fg-subtle">Bốc lá từ quạt bài để đặt lên bàn trải; lá nào mở mặt sẽ đọc được ở đây.</p>
        )}
      </section>

      {showFollowUp && <FollowUpPanel reading={reading} />}
    </div>
  );
}
