import { memo, useMemo } from "react";
import { ChevronDown, TriangleAlert } from "lucide-react";
import type { RoleResolver } from "../../lib/agents";
import { councilMembers, councilSummary, type CouncilMember } from "../../lib/councilView";
import type { Draw, Reading, RoleId, Spread, Synthesis, Tone } from "../../lib/contracts";
import type { ReaderView } from "../../lib/readingSync";
import { useResolver } from "../../store/config";
import { useLanded } from "../../store/flight";
import { useReading } from "../../store/reading";
import { Badge, Panel } from "../ui";
import { CouncilBadge } from "./CouncilBadge";

const TONE_LABEL: Record<Tone, [string, "success" | "warning" | "neutral"]> = {
  hopeful: ["Lạc quan", "success"],
  cautionary: ["Thận trọng", "warning"],
  neutral: ["Trung tính", "neutral"],
};

/** Một dòng tóm tắt cho đầu mục thu gọn của thành viên. */
function drawText(d: Draw | undefined, position: number): string {
  return d ? `${d.position_label_vi} · ${d.name_vi}${d.reversed ? " (ngược)" : ""}` : `Vị trí ${position + 1}`;
}

function ReaderBody({ view, draws }: { view: ReaderView; draws: readonly Draw[] }) {
  const out = view.result?.output;
  if (!out) return null;
  return (
    <div className="space-y-2">
      <ul className="space-y-1.5">
        {out.positions.map((p) => {
          // Chỉ hiện dòng khớp đúng lá đã bốc ở vị trí đó.
          const d = draws.find((x) => x.position === p.position && x.card_id === p.card_id);
          return d ? (
            <li key={p.position} className="text-sm leading-relaxed">
              <span className="font-medium text-fg-soft">{drawText(d, p.position)}:</span> {p.interpretation}
            </li>
          ) : null;
        })}
      </ul>
      <p className="border-t border-line pt-2 text-sm leading-relaxed text-fg-soft">{out.overall}</p>
      {view.result?.warnings.map((w) => (
        <p key={w} className="text-[11px] text-fg-subtle">
          ⚑ {w}
        </p>
      ))}
    </div>
  );
}

function ChiefBody({ synthesis }: { synthesis: Synthesis }) {
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      <p>{synthesis.summary}</p>
      {synthesis.advice.length > 0 && (
        <ul className="list-disc pl-5 text-fg-soft">
          {synthesis.advice.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-fg-subtle italic">{synthesis.disclaimer}</p>
    </div>
  );
}

function Entry({ m, reading, draws, readers, synthesis, resolve }: { m: CouncilMember; reading: Reading; draws: readonly Draw[]; readers: Record<RoleId, ReaderView>; synthesis: Synthesis | null; resolve: RoleResolver }) {
  const meta = resolve(m.id);
  const view = m.chief ? undefined : readers[m.id];
  const out = view?.result?.output;

  if (view?.status === "failed") {
    return (
      <li className="flex gap-2 rounded-control border border-warn-line bg-warn-subtle px-3 py-2 text-sm text-warn">
        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>
          <b>{meta.name}</b> không luận được{view.reason ? ` — ${view.reason}` : ""}. Nghĩa gốc của các lá vẫn có ở phần kết quả.
        </span>
      </li>
    );
  }
  const body = m.chief ? (synthesis ? <ChiefBody synthesis={synthesis} /> : null) : out ? <ReaderBody view={view!} draws={draws} /> : null;
  if (!body) return null;
  const tone = out ? TONE_LABEL[out.tone] : null;
  return (
    <li>
      <details className="group rounded-control border border-line bg-surface/40">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-control px-3 py-2 text-sm hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
          <ChevronDown className="size-4 shrink-0 text-fg-subtle transition-transform group-open:rotate-180" aria-hidden />
          <span className="font-medium" style={{ color: meta.color }}>
            {m.chief ? `${meta.name} · Trưởng Thầy` : meta.name}
          </span>
          {tone && <Badge tone={tone[1]}>{tone[0]}</Badge>}
          <span className="ml-auto text-[11px] text-fg-subtle">{m.chief ? "Lời tổng hợp" : `${reading.draws.length} lá`}</span>
        </summary>
        <div className="border-t border-line px-3 py-2.5">{body}</div>
      </details>
    </li>
  );
}

/** Hội đồng trực tiếp: huy hiệu + trạng thái thật; lời đầy đủ của từng thành viên nằm trong phần thu gọn. */
export const ReadingChat = memo(function ReadingChat({ spread }: { spread: Spread }) {
  const reading = useReading((s) => s.reading);
  const phase = useReading((s) => s.phase);
  const readers = useReading((s) => s.readers);
  const synthesisRunning = useReading((s) => s.synthesisRunning);
  const synthesis = useReading((s) => s.synthesis);
  const resolve = useResolver(reading?.cast);
  const landed = useLanded(reading?.draws ?? []);

  const members = useMemo(() => (reading ? councilMembers(reading, phase, readers, synthesisRunning, !!synthesis) : []), [reading, phase, readers, synthesisRunning, synthesis]);
  if (!reading) return null;

  const full = reading.draws.length === spread.positions.length;
  const summary = councilSummary(members, phase, full);
  // Lượt cần hỗ trợ: bỏ hẳn khung luận giải.
  const hideContent = phase === "support";
  const entries = hideContent ? [] : members.map((m) => <Entry key={m.key} m={m} reading={reading} draws={landed} readers={readers} synthesis={synthesis} resolve={resolve} />);

  return (
    <Panel className="space-y-3 p-3">
      <div className="flex items-baseline gap-2">
        <h2 className="text-sm font-semibold">Hội đồng</h2>
        <span className="text-[11px] text-fg-subtle">
          {reading.reader_ids.length} thầy bói
          {reading.kind === "daily" ? " · lá của ngày" : " · có Trưởng Thầy"}
        </span>
      </div>
      <ul className="flex flex-wrap gap-2" aria-label="Thành viên hội đồng">
        {members.map((m) => (
          <CouncilBadge key={m.key} meta={resolve(m.id)} chief={m.chief} state={m.state} />
        ))}
      </ul>
      <p role="status" aria-live="polite" className="text-xs text-fg-muted">
        {summary}
      </p>
      {entries.length > 0 && <ul className="space-y-1.5 empty:hidden">{entries}</ul>}
    </Panel>
  );
});
