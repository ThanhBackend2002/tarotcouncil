import { memo, useId } from "react";
import { Check, CircleDashed, Crown, LoaderCircle, Pause, Square, TriangleAlert } from "lucide-react";
import type { RoleMeta } from "../../lib/agents";
import { MEMBER_LABEL, type MemberState } from "../../lib/councilView";
import { cx } from "../ui";

const STATE_TONE: Record<MemberState, string> = {
  idle: "text-fg-subtle",
  waiting: "text-fg-subtle",
  thinking: "text-info",
  done: "text-success",
  failed: "text-warn",
  stopped: "text-fg-muted",
  synthesizing: "text-info",
  synthesized: "text-success",
  unsynthesized: "text-fg-muted",
  paused: "text-warn",
};

/** Ký hiệu đi kèm nhãn chữ — trạng thái không chỉ phân biệt bằng màu. */
function StateIcon({ state }: { state: MemberState }) {
  const cls = "size-3.5 shrink-0";
  switch (state) {
    case "thinking":
    case "synthesizing":
      return <LoaderCircle className={cx(cls, "animate-spin")} aria-hidden />;
    case "done":
    case "synthesized":
      return <Check className={cls} aria-hidden />;
    case "failed":
      return <TriangleAlert className={cls} aria-hidden />;
    case "stopped":
    case "unsynthesized":
      return <Square className={cls} aria-hidden />;
    case "paused":
      return <Pause className={cls} aria-hidden />;
    default:
      return <CircleDashed className={cls} aria-hidden />;
  }
}

/** Huy hiệu khắc của một thành viên hội đồng: vòng đồng + biểu tượng vai trò (không phải nhân vật pixel). */
function Medal({ meta, chief }: { meta: RoleMeta; chief: boolean }) {
  const Icon = meta.icon;
  return (
    <span className="relative inline-flex size-10 shrink-0 items-center justify-center" aria-hidden>
      <svg viewBox="0 0 40 40" className="absolute inset-0 size-full">
        <circle cx="20" cy="20" r="18.5" fill="var(--surface-2)" stroke={meta.color} strokeWidth="1.6" />
        <circle cx="20" cy="20" r="14.5" fill="none" stroke={meta.color} strokeOpacity="0.5" strokeWidth="0.8" strokeDasharray="1 2.2" />
        {chief && <circle cx="20" cy="20" r="16.5" fill="none" stroke={meta.color} strokeOpacity="0.8" strokeWidth="0.6" />}
      </svg>
      <Icon className="relative size-[18px]" style={{ color: meta.color }} />
      {chief && (
        <span className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full border border-line-strong bg-surface text-warn">
          <Crown className="size-2.5" />
        </span>
      )}
    </span>
  );
}

/**
 * Một thành viên: huy hiệu + tên + trạng thái thật bằng chữ và ký hiệu. Rê chuột hoặc focus để xem vai trò và mô hình.
 */
export const CouncilBadge = memo(function CouncilBadge({ meta, chief, state }: { meta: RoleMeta; chief: boolean; state: MemberState }) {
  const tipId = useId();
  const role = chief ? "Trưởng Thầy — tổng hợp lời cả hội đồng" : meta.title || "Thầy bói";
  const label = MEMBER_LABEL[state];
  return (
    <li className="group relative">
      <div
        tabIndex={0}
        aria-describedby={tipId}
        className="flex items-center gap-2 rounded-full border border-line bg-surface/60 py-1 pr-3.5 pl-1 outline-offset-2"
      >
        <Medal meta={meta} chief={chief} />
        <span className="min-w-0">
          <span className="block max-w-[10rem] truncate text-xs leading-tight font-semibold">
            {meta.name}
            {chief && <span className="sr-only"> (Trưởng Thầy)</span>}
          </span>
          <span className={cx("flex items-center gap-1 text-[11px] leading-tight", STATE_TONE[state])}>
            <StateIcon state={state} />
            {label}
          </span>
        </span>
      </div>
      <span
        id={tipId}
        role="tooltip"
        className="pointer-events-none absolute top-full left-0 z-20 mt-1 hidden w-max max-w-[16rem] rounded-control border border-line-strong bg-surface px-2.5 py-1.5 text-[11px] leading-snug text-fg-soft shadow-lg group-focus-within:block group-hover:block"
      >
        <span className="block font-medium text-fg">{meta.name}</span>
        {role}
        {meta.model && <span className="block text-fg-subtle">Mô hình: {meta.model}</span>}
      </span>
    </li>
  );
});
