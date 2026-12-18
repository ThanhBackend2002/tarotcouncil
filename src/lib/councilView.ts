// Dữ liệu hiển thị của hội đồng và kết quả theo lá (plan v5 §2 — "Hội đồng và kết quả").
// Hàm thuần: chỉ dùng dữ liệu đã qua hậu kiểm của Rust (`ReaderOutput`, `Synthesis`), không suy diễn thêm.

import type { AppConfig, Draw, ReaderOutput, Reading, RoleId, Tone } from "./contracts";
import type { Phase, ReaderView } from "./readingSync";

export type MemberState =
  | "idle"
  | "waiting"
  | "thinking"
  | "done"
  | "failed"
  | "stopped"
  | "synthesizing"
  | "synthesized"
  | "unsynthesized"
  | "paused";

/** Nhãn chữ của từng trạng thái — luôn đi kèm ký hiệu, không chỉ dựa vào màu. */
export const MEMBER_LABEL: Record<MemberState, string> = {
  idle: "Sẵn sàng",
  waiting: "Chờ tới lượt",
  thinking: "Đang luận",
  done: "Đã nhận",
  failed: "Lỗi",
  stopped: "Đã dừng",
  synthesizing: "Đang tổng hợp",
  synthesized: "Đã tổng hợp",
  unsynthesized: "Không có tổng hợp",
  paused: "Tạm dừng",
};

export interface CouncilMember {
  key: string;
  id: RoleId;
  chief: boolean;
  state: MemberState;
  label: string;
}

const RUNNING_ENDED: ReadonlySet<Phase> = new Set(["cancelled", "error", "done"]);

function readerState(phase: Phase, v: ReaderView | undefined): MemberState {
  if (phase === "support") return "paused";
  if (v?.status === "done") return "done";
  if (v?.status === "failed") return "failed";
  if (phase === "interpreting") return v?.status === "thinking" ? "thinking" : "waiting";
  return RUNNING_ENDED.has(phase) ? "stopped" : "idle";
}

function chiefState(phase: Phase, synthesisRunning: boolean, hasSynthesis: boolean): MemberState {
  if (phase === "support") return "paused";
  if (synthesisRunning) return "synthesizing";
  if (hasSynthesis) return "synthesized";
  if (phase === "interpreting") return "waiting";
  if (phase === "done") return "unsynthesized";
  return RUNNING_ENDED.has(phase) ? "stopped" : "idle";
}

/**
 * Trưởng thầy đứng cuối danh sách. Lượt `daily` chỉ có một thầy bói nên không có hàng Trưởng thầy
 * (không dựng cảnh tranh luận giả). Id trùng giữa thầy bói và trưởng thầy chỉ hiện một lần.
 */
export function councilMembers(
  reading: Reading,
  phase: Phase,
  readers: Record<RoleId, ReaderView>,
  synthesisRunning: boolean,
  hasSynthesis: boolean,
): CouncilMember[] {
  const out: CouncilMember[] = reading.reader_ids.map((id) => {
    const state = readerState(phase, readers[id]);
    return { key: `r-${id}`, id, chief: false, state, label: MEMBER_LABEL[state] };
  });
  if (reading.kind !== "daily" && !reading.reader_ids.includes(reading.chief_reader_id)) {
    const state = chiefState(phase, synthesisRunning, hasSynthesis);
    out.push({ key: `c-${reading.chief_reader_id}`, id: reading.chief_reader_id, chief: true, state, label: MEMBER_LABEL[state] });
  }
  return out;
}

/** Một câu cho vùng `aria-live`: không phần trăm, không bộ đếm ký tự. */
export function councilSummary(members: CouncilMember[], phase: Phase, full: boolean): string {
  const readers = members.filter((m) => !m.chief);
  const count = (s: MemberState) => readers.filter((m) => m.state === s).length;
  const failed = count("failed");
  const failedNote = failed > 0 ? ` · ${failed} thầy gặp lỗi` : "";
  switch (phase) {
    case "support":
      return "Hội đồng tạm dừng và không hiển thị lời giải.";
    case "interpreting": {
      const chief = members.find((m) => m.chief);
      const tail = chief?.state === "synthesizing" ? " · Trưởng Thầy đang tổng hợp" : "";
      return `Hội đồng đang luận: ${count("done")}/${readers.length} thầy đã nhận${failedNote}${tail}`;
    }
    case "done":
      return `Hội đồng đã luận xong${failedNote}`;
    case "cancelled":
      return "Đã dừng luận giải — các lá đã bốc vẫn được giữ.";
    case "error":
      return "Luận giải gặp lỗi — các lá đã bốc vẫn được giữ, bạn có thể thử lại.";
    default:
      return full ? "Hội đồng sẵn sàng khi bạn mời luận giải." : "Hội đồng chờ bạn bốc đủ lá.";
  }
}

// ───────────────────────────── Kết quả theo lá ─────────────────────────────

export type EntryStatus = "ok" | "pending" | "failed" | "missing";

export interface PositionEntry {
  readerId: RoleId;
  status: EntryStatus;
  interpretation?: string;
  tone?: Tone;
  /** Lý do lỗi (status = failed). */
  reason?: string | null;
}

/**
 * Lời của từng thầy cho đúng 1 lá: chỉ nhận mục khớp CẢ vị trí lẫn mã lá của lượt đọc
 * (cặp vị trí + mã lá), không ghép theo thứ tự hay đoán.
 */
export function positionEntries(reading: Reading, draw: Draw, readers: Record<RoleId, ReaderView>, phase: Phase): PositionEntry[] {
  return reading.reader_ids.map((readerId): PositionEntry => {
    const v = readers[readerId];
    const out: ReaderOutput | null = v?.result?.output ?? null;
    if (v?.status === "failed") return { readerId, status: "failed", reason: v.reason };
    if (!v || v.status === "waiting" || v.status === "thinking") {
      return { readerId, status: phase === "interpreting" ? "pending" : "missing" };
    }
    const hit = out?.positions.find((p) => p.position === draw.position && p.card_id === draw.card_id);
    return hit && hit.interpretation.trim() ? { readerId, status: "ok", interpretation: hit.interpretation.trim(), tone: out!.tone } : { readerId, status: "missing" };
  });
}

/** Số thầy đã có kết quả hợp lệ. */
export function successfulReaders(readers: Record<RoleId, ReaderView>, ids: readonly RoleId[]): number {
  return ids.filter((id) => !!readers[id]?.result?.output).length;
}

/**
 * Chỉ trình bày "đồng thuận / khác biệt" khi có ít nhất 2 thầy đã luận và không phải lá của ngày.
 * Một người đọc thì không dựng tranh luận.
 */
export function showDebate(reading: Reading, readers: Record<RoleId, ReaderView>): boolean {
  return reading.kind !== "daily" && successfulReaders(readers, reading.reader_ids) >= 2;
}

/** Vị trí hợp lệ để chọn: ưu tiên `preferred` nếu lá đã lộ, nếu không lấy lá đầu tiên đã lộ. */
export function pickPosition(preferred: number | null | undefined, landed: readonly Draw[]): number | null {
  if (preferred != null && landed.some((d) => d.position === preferred)) return preferred;
  const first = [...landed].sort((a, b) => a.position - b.position)[0];
  return first ? first.position : null;
}

// ───────────────────────────── Chi phí, giới hạn, khóa ─────────────────────────────

export interface CostLine {
  /** `null` = chưa có giá để tính; không bao giờ hiện 0 giả. */
  costText: string;
  tokenText: string;
}

export const formatUsd = (v: number): string => `$${v.toFixed(v >= 1 ? 2 : 4)}`;

export function costLine(tokens: number, costUsd: number | null | undefined, formatTokens: (n: number) => string): CostLine {
  return { tokenText: `${formatTokens(tokens)} token`, costText: costUsd == null ? "Chưa có giá" : formatUsd(costUsd) };
}

export type LimitState = "none" | "ok" | "over";

/** So ước lượng với giới hạn mềm `tarot.max_total_tokens` (Rust chỉ chặn ở bước xin giữ chỗ). */
export function limitState(limit: number | null | undefined, estimateTokens: number): LimitState {
  if (limit == null) return "none";
  return estimateTokens > limit ? "over" : "ok";
}

/** Thầy bói/Trưởng thầy của lượt chưa có model hoặc key (provider nội bộ thì không cần key). */
export function missingCredentials(config: AppConfig, reading: Reading, isLocal: (url: string) => boolean): string[] {
  const ids = [...reading.reader_ids, ...(reading.kind === "daily" ? [] : [reading.chief_reader_id])];
  const bad: string[] = [];
  for (const id of new Set(ids)) {
    const role = config.roles.find((r) => r.id === id);
    const provider = role ? config.providers.find((p) => p.id === role.provider_id) : undefined;
    const ok = !!role && !!role.model.trim() && !!provider && (!!provider.api_key?.trim() || isLocal(provider.base_url));
    if (!ok) bad.push(role?.name ?? id);
  }
  return bad;
}

/** Tên provider (host) sẽ nhận câu hỏi + các lá, theo đúng những thầy tham gia lượt này. */
export function recipients(config: AppConfig | null, reading: Reading): string[] {
  if (!config) return [];
  const ids = [...reading.reader_ids, ...(reading.kind === "daily" ? [] : [reading.chief_reader_id])];
  const names = ids
    .map((id) => config.roles.find((r) => r.id === id))
    .map((r) => config.providers.find((p) => p.id === r?.provider_id))
    .filter((p): p is NonNullable<typeof p> => !!p)
    .map((p) => `${p.name} (${hostOf(p.base_url)})`);
  return [...new Set(names)];
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Ngày địa phương (yyyy-mm-dd) của một mốc ISO. */
export function localDay(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Lượt đã lưu từ ngày trước (mở lại từ Nhật ký): lời giải là bản đã ghi. */
export function isHistorical(reading: Reading, now: Date = new Date()): boolean {
  return localDay(reading.created_at) !== localDay(now.toISOString());
}
