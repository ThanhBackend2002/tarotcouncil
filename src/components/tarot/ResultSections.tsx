import { useRef } from "react";
import { BookOpen, Check, Crown, Handshake, HeartPulse, ListChecks, LoaderCircle, Scale, Sun, TriangleAlert } from "lucide-react";
import type { RoleResolver } from "../../lib/agents";
import type { PositionEntry } from "../../lib/councilView";
import type { Card, Draw, Reading, Spread, Synthesis, Tone } from "../../lib/contracts";
import type { Phase } from "../../lib/readingSync";
import { useUi } from "../../store/ui";
import { Badge, Button, cx } from "../ui";

const BASE_DISCLAIMER = "Lượt đọc chỉ mang tính giải trí và gợi ý suy ngẫm, không phải lời tiên đoán.";

const TONE_LABEL: Record<Tone, [string, "success" | "warning" | "neutral"]> = {
  hopeful: ["Lạc quan", "success"],
  cautionary: ["Thận trọng", "warning"],
  neutral: ["Trung tính", "neutral"],
};

function Eyebrow({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.18em] text-accent-fg uppercase">
      <span aria-hidden>{icon}</span>
      {children}
    </p>
  );
}

function BulletBlock({ title, icon, items }: { title: string; icon: React.ReactNode; items: string[] }) {
  if (!items.length) return null;
  return (
    <section className="space-y-1.5">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-fg">
        <span className="text-accent-fg" aria-hidden>
          {icon}
        </span>
        {title}
      </h3>
      <ul className="space-y-1.5 border-l border-line-strong pl-4 text-[15px] leading-relaxed text-fg-soft">
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </section>
  );
}

/** Lượt cần hỗ trợ: không hiện lời giải, không hiện nghĩa lá; chỉ đường tới màn hỗ trợ. */
export function SupportNotice() {
  const openSupport = useUi((s) => s.openSupport);
  return (
    <section role="alert" className="space-y-3 rounded-panel border border-warn-line bg-warn-subtle p-5">
      <h2 className="flex items-center gap-2 font-serif text-lg font-semibold text-warn">
        <HeartPulse className="size-5" aria-hidden /> Hội đồng tạm dừng
      </h2>
      <p className="text-[15px] leading-relaxed text-fg-soft">
        Câu hỏi này cần được quan tâm trước hết. Phần luận giải không được hiển thị. Nếu bạn đang cần người trò chuyện hoặc đang gặp nguy hiểm, hãy mở màn hình hỗ trợ.
      </p>
      <Button variant="primary" onClick={() => openSupport("manual")}>
        Mở hỗ trợ
      </Button>
    </section>
  );
}

/** Tổng kết → Điểm đồng thuận / Khác biệt → Việc có thể thử, lấy nguyên văn từ `Synthesis` đã hậu kiểm. */
export function SummarySection({
  reading,
  phase,
  synthesis,
  synthesisRunning,
  debate,
  chiefName,
}: {
  reading: Reading;
  phase: Phase;
  synthesis: Synthesis | null;
  synthesisRunning: boolean;
  debate: boolean;
  chiefName: string;
}) {
  const daily = reading.kind === "daily";
  const eyebrow = daily ? (
    <Eyebrow icon={<Sun className="size-3.5" />}>Thông điệp hôm nay</Eyebrow>
  ) : (
    <Eyebrow icon={<Crown className="size-3.5" />}>Lời Trưởng Thầy{chiefName ? ` · ${chiefName}` : ""}</Eyebrow>
  );

  if (!synthesis) {
    const text =
      phase === "interpreting"
        ? synthesisRunning
          ? "Trưởng Thầy đang gom lời của cả hội đồng. Tổng kết sẽ hiện khi đã qua bước kiểm tra."
          : daily
            ? "Thầy bói đang luận lá của bạn. Thông điệp sẽ hiện khi đã qua bước kiểm tra."
            : "Hội đồng đang luận giải. Tổng kết sẽ hiện khi các thầy bói đã nhận xong và Trưởng Thầy tổng hợp."
        : phase === "drawing"
          ? "Bốc đủ lá rồi mời hội đồng luận giải. Trong lúc chờ, bạn có thể đọc nghĩa gốc của từng lá bên dưới."
          : phase === "done"
            ? "Lượt này chưa có phần tổng kết. Nghĩa gốc của các lá vẫn có bên dưới."
            : "Chưa có lời giải. Nghĩa gốc của các lá vẫn có bên dưới.";
    return (
      <section className="space-y-2" aria-label="Tổng kết">
        {eyebrow}
        <p className="flex items-start gap-2 text-[15px] leading-relaxed text-fg-muted">
          {phase === "interpreting" && <LoaderCircle className="mt-1 size-4 shrink-0 animate-spin" aria-hidden />}
          {text}
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-5" aria-label="Tổng kết">
      <div className="space-y-2.5">
        {eyebrow}
        <p className="font-serif text-xl leading-[1.6] text-fg">{synthesis.summary}</p>
      </div>
      {debate && (
        <div className="grid gap-5 sm:grid-cols-2">
          <BulletBlock title="Điểm đồng thuận" icon={<Handshake className="size-4" />} items={synthesis.agreements} />
          <BulletBlock title="Điểm khác biệt" icon={<Scale className="size-4" />} items={synthesis.divergences} />
        </div>
      )}
      <BulletBlock title="Việc có thể thử" icon={<ListChecks className="size-4" />} items={synthesis.advice} />
      <p className="border-t border-line pt-3 text-xs leading-relaxed text-fg-subtle italic">{synthesis.disclaimer.trim() || BASE_DISCLAIMER}</p>
    </section>
  );
}

export interface PickerItem {
  index: number;
  label: string;
  /** `null` = lá chưa lộ mặt (chưa bốc hoặc đang bay). */
  draw: Draw | null;
}

/** Danh sách vị trí (kể cả lá bị che trong Celtic Cross): chọn một lá để đọc các góc nhìn. */
export function PositionPicker({ items, selected, onSelect }: { items: PickerItem[]; selected: number | null; onSelect: (index: number) => void }) {
  const group = useRef<HTMLDivElement>(null);
  const move = (e: React.KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    const step = keys[e.key];
    if (!step) return;
    const buttons = Array.from(group.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? []);
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0 || !buttons.length) return;
    e.preventDefault();
    buttons[(i + step + buttons.length) % buttons.length]?.focus();
  };
  return (
    <div ref={group} role="group" aria-label="Chọn lá để đọc" onKeyDown={move} className="flex flex-wrap gap-1.5">
      {items.map((it) => {
        const on = it.index === selected;
        return (
          <button
            key={it.index}
            type="button"
            disabled={!it.draw}
            aria-pressed={on}
            onClick={() => onSelect(it.index)}
            className={cx(
              "flex max-w-full min-w-0 items-center gap-2 rounded-control border px-2.5 py-1.5 text-left text-xs transition-colors",
              "disabled:cursor-not-allowed disabled:opacity-50",
              on ? "border-accent bg-accent-subtle text-fg" : "border-line text-fg-soft hover:border-line-strong hover:bg-surface-2",
            )}
          >
            <span className={cx("flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold", on ? "bg-accent text-on-accent" : "bg-surface-3 text-fg")}>
              {it.index + 1}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[11px] text-fg-muted">{it.label}</span>
              <span className="block truncate font-medium">{it.draw ? `${it.draw.name_vi}${it.draw.reversed ? " · ngược" : ""}` : "Chưa mở"}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function EntryCard({ e, resolve }: { e: PositionEntry; resolve: RoleResolver }) {
  const meta = resolve(e.readerId);
  const tone = e.tone ? TONE_LABEL[e.tone] : null;
  return (
    <article className={cx("space-y-1.5 rounded-control border px-3.5 py-3", e.status === "failed" ? "border-warn-line bg-warn-subtle" : "border-line bg-surface/50")}>
      <header className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold" style={{ color: meta.color }}>
          {meta.name}
        </span>
        {meta.title && <span className="text-fg-subtle">{meta.title}</span>}
        {tone && <Badge tone={tone[1]}>{tone[0]}</Badge>}
      </header>
      {e.status === "ok" && <p className="text-[15px] leading-relaxed text-fg-soft">{e.interpretation}</p>}
      {e.status === "pending" && (
        <p className="flex items-center gap-1.5 text-sm text-fg-muted">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> Đang luận…
        </p>
      )}
      {e.status === "failed" && (
        <p className="flex gap-1.5 text-sm text-warn">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Không luận được{e.reason ? ` — ${e.reason}` : ""}.
        </p>
      )}
      {e.status === "missing" && <p className="text-sm text-fg-subtle">Chưa có lời luận cho lá này.</p>}
    </article>
  );
}

/** Một lá: nghĩa gốc (từ bộ bài) tách khỏi lời AI của từng thầy, đặt cạnh nhau để so sánh. */
export function PositionDetail({
  draw,
  card,
  spread,
  entries,
  resolve,
}: {
  draw: Draw;
  card: Card | undefined;
  spread: Spread;
  entries: PositionEntry[];
  resolve: RoleResolver;
}) {
  const hint = spread.positions[draw.position]?.meaning_hint;
  const kw = card ? (draw.reversed ? card.keywords_reversed : card.keywords_upright) : [];
  const answered = entries.filter((e) => e.status === "ok").length;
  return (
    <article className="space-y-5" aria-label={`${draw.position_label_vi}: ${draw.name_vi}`}>
      <header className="space-y-1">
        <p className="text-[11px] font-medium tracking-[0.18em] text-fg-muted uppercase">
          {draw.position + 1}. {draw.position_label_vi}
        </p>
        <h3 className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-serif text-2xl leading-tight font-semibold">
          {draw.name_vi}
          <span className="text-sm font-normal text-fg-muted">({draw.name_en})</span>
          <Badge tone={draw.reversed ? "warning" : "success"}>{draw.reversed ? "Ngược" : "Xuôi"}</Badge>
        </h3>
        {hint && <p className="text-sm text-fg-muted">Vị trí này trả lời: {hint}</p>}
      </header>

      <section className="space-y-1.5" aria-label="Nghĩa gốc của lá">
        <h4 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-fg-muted uppercase">
          <BookOpen className="size-3.5" aria-hidden /> Nghĩa gốc · từ bộ bài, không phải lời AI
        </h4>
        {kw.length > 0 && <p className="text-sm text-fg-subtle">{kw.join(" · ")}</p>}
        {card ? (
          <p className="max-w-[68ch] text-[15px] leading-relaxed text-fg-soft">{draw.reversed ? card.meaning_reversed : card.meaning_upright}</p>
        ) : (
          <p className="text-sm text-fg-subtle">Đang nạp bộ bài…</p>
        )}
      </section>

      <section className="space-y-2" aria-label="Góc nhìn của hội đồng">
        <h4 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-fg-muted uppercase">
          <Check className="size-3.5" aria-hidden /> Góc nhìn hội đồng · lời AI đã qua kiểm tra
          <span className="font-normal normal-case">
            ({answered}/{entries.length})
          </span>
        </h4>
        {entries.length === 0 ? (
          <p className="text-sm text-fg-subtle">Chưa có thầy bói nào cho lượt này.</p>
        ) : (
          <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))]">
            {entries.map((e) => (
              <EntryCard key={e.readerId} e={e} resolve={resolve} />
            ))}
          </div>
        )}
      </section>
    </article>
  );
}
