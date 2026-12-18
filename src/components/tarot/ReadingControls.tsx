import { useState } from "react";
import { CircleStop, FileDown, History, ImageDown, KeyRound, ShieldCheck, Sparkles, SquarePlus, Sun, TriangleAlert } from "lucide-react";
import type { ReadingStatus, Spread } from "../../lib/contracts";
import { formatTokens } from "../../lib/agents";
import { costLine, isHistorical, limitState, missingCredentials, recipients } from "../../lib/councilView";
import { estimateReading } from "../../lib/estimate";
import type { Phase } from "../../lib/readingSync";
import { isLocalUrl, useConfig } from "../../store/config";
import { exportReading, useReading } from "../../store/reading";
import { useUi } from "../../store/ui";
import { Button, Panel, StatusBadge } from "../ui";
import { ShareImageDialog } from "./ShareImageDialog";
import { UsageDetails } from "./UsageDetails";

const SAFETY_LABEL = { medical: "sức khoẻ", financial: "tài chính", legal: "pháp lý", self_harm: "" } as const;

/** `phase` cập nhật theo event (nhanh hơn `reading.status` trong bản ghi đã nạp). */
const PHASE_STATUS: Partial<Record<Phase, ReadingStatus>> = {
  interpreting: "interpreting",
  done: "done",
  error: "failed",
  cancelled: "cancelled",
  support: "support",
};

/** Câu hỏi dài mở rộng theo yêu cầu. */
const LONG_QUESTION = 160;

function Note({ icon, tone = "muted", children }: { icon: React.ReactNode; tone?: "muted" | "warn"; children: React.ReactNode }) {
  return (
    <p className={tone === "warn" ? "flex gap-1.5 text-xs leading-relaxed text-warn" : "flex gap-1.5 text-xs leading-relaxed text-fg-muted"}>
      <span className="mt-0.5 shrink-0" aria-hidden>
        {icon}
      </span>
      <span>{children}</span>
    </p>
  );
}

/** Thanh điều khiển lượt đọc: câu hỏi, trạng thái, hành động, chi phí/giới hạn/quyền riêng tư. */
export function ReadingControls({ spread }: { spread: Spread }) {
  const s = useReading();
  const config = useConfig((c) => c.config);
  const openSettings = useUi((u) => u.openSettings);
  const openSupport = useUi((u) => u.openSupport);
  const [longOpen, setLongOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const reading = s.reading;
  if (!reading) return null;

  const daily = reading.kind === "daily";
  const full = reading.draws.length === spread.positions.length;
  const support = s.phase === "support" || reading.status === "support";
  const canInterpret = full && !support && (s.phase === "drawing" || s.phase === "error" || s.phase === "cancelled");
  const interpreting = s.phase === "interpreting";
  const flags = reading.safety_flags.filter((f) => f !== "self_harm");
  const retry = s.phase === "error" || s.phase === "cancelled";

  const estimate = canInterpret && config && !s.usage ? estimateReading(config, spread.positions.length, reading.reader_ids, daily ? null : reading.chief_reader_id) : null;
  const limit = config?.tarot.max_total_tokens ?? null;
  const over = estimate ? limitState(limit, estimate.tokens) === "over" : false;
  const missing = canInterpret && config ? missingCredentials(config, reading, isLocalUrl) : [];
  const to = canInterpret ? recipients(config, reading) : [];
  const historical = !interpreting && (s.phase === "done" || retry) && isHistorical(reading);
  const q = reading.question;
  const long = q.length > LONG_QUESTION;

  // Chi phí thực tế: số vừa nhận qua event, hoặc tổng đã lưu trong bản ghi (lượt cũ mở lại từ Nhật ký).
  const saved = reading.usage.prompt_tokens + reading.usage.completion_tokens;
  // Tổng đã lưu không kèm giá → chỉ hiện token; chi phí tính theo giá hiện tại nằm ở "Chi tiết chi phí".
  const actualLine = s.usage
    ? costLine(s.usage.tokens, s.usage.cost_usd, formatTokens)
    : s.phase === "done" && saved > 0
      ? { tokenText: `${formatTokens(saved)} token`, costText: null }
      : null;
  const estLine = estimate ? costLine(estimate.tokens, estimate.costUsd, formatTokens) : null;

  return (
    <Panel className="space-y-3 p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.16em] text-fg-muted uppercase">
            {daily && <Sun className="size-3.5 text-accent-fg" aria-hidden />}
            {daily ? "Lá của ngày" : spread.name_vi}
          </p>
          <p
            className={`font-serif text-lg leading-snug break-words ${long && !longOpen ? "line-clamp-3" : ""}`}
            id="reading-question"
          >
            “{q}”
          </p>
          {long && (
            <button type="button" className="text-xs text-accent-fg underline-offset-2 hover:underline" aria-expanded={longOpen} aria-controls="reading-question" onClick={() => setLongOpen((v) => !v)}>
              {longOpen ? "Thu gọn câu hỏi" : "Xem đầy đủ câu hỏi"}
            </button>
          )}
        </div>
        <StatusBadge status={PHASE_STATUS[s.phase] ?? reading.status} />
      </div>

      <div className="space-y-1.5 empty:hidden">
        {daily && (
          <Note icon={<Sun className="size-3.5" />}>
            Lá của ngày: một lá, một thầy bói. Mở lại trong ngày sẽ dùng bản đã lưu, không rút lần hai.
          </Note>
        )}
        {historical && (
          <Note icon={<History className="size-3.5" />}>
            Lượt đã lưu ngày {new Date(reading.created_at).toLocaleDateString("vi-VN")}. Đây là bản đã ghi; mở lại không gọi AI.
          </Note>
        )}
        {flags.length > 0 && (
          <Note tone="warn" icon={<TriangleAlert className="size-3.5" />}>
            Câu hỏi liên quan tới {flags.map((f) => SAFETY_LABEL[f]).join(", ")} — lời giải không thay cho lời khuyên chuyên môn.
          </Note>
        )}
        {support && (
          <div className="flex flex-wrap items-center gap-2">
            <Note tone="warn" icon={<TriangleAlert className="size-3.5" />}>
              Hội đồng đã tạm dừng. Lời giải không hiển thị.
            </Note>
            <Button size="sm" onClick={() => openSupport("manual")}>
              Mở hỗ trợ
            </Button>
          </div>
        )}
        {s.phase === "cancelled" && !support && <Note icon={<CircleStop className="size-3.5" />}>Đã dừng — các lá đã bốc vẫn được giữ.</Note>}
        {missing.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Note tone="warn" icon={<KeyRound className="size-3.5" />}>
              Chưa đủ cấu hình AI cho: {missing.join(", ")}. Bạn vẫn đọc được nghĩa gốc của các lá.
            </Note>
            <Button size="sm" onClick={() => openSettings("providers")}>
              Cài đặt provider
            </Button>
          </div>
        )}
        {canInterpret && to.length > 0 && (
          <Note icon={<ShieldCheck className="size-3.5" />}>
            Khi luận giải, câu hỏi và các lá được gửi tới {to.join(", ")}.{config?.tarot.privacy_ack ? "" : " Bạn sẽ được hỏi đồng ý trước."} Lịch sử lưu cục bộ, không mã hoá.
          </Note>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {canInterpret && (
          <Button variant="primary" icon={<Sparkles className="size-4" />} loading={s.busy} onClick={() => void s.interpret()}>
            {s.phase === "drawing" ? (daily ? "Mời thầy bói luận giải" : "Mời hội đồng luận giải") : "Luận giải lại"}
          </Button>
        )}
        {interpreting && (
          <Button variant="danger" icon={<CircleStop className="size-4" />} onClick={() => void s.cancel()}>
            Dừng
          </Button>
        )}
        {s.phase === "done" && !support && (
          <Button variant="ghost" icon={<FileDown className="size-4" />} onClick={() => void exportReading(reading.id)}>
            Xuất Markdown
          </Button>
        )}
        {full && !support && (
          <Button variant="ghost" icon={<ImageDown className="size-4" />} onClick={() => setSharing(true)}>
            Xuất ảnh
          </Button>
        )}
        {!interpreting && (
          <Button variant="ghost" icon={<SquarePlus className="size-4" />} onClick={s.ask}>
            Lượt mới
          </Button>
        )}
        <div className="ml-auto flex flex-col items-end gap-0.5 text-[11px] text-fg-subtle tabular-nums">
          {estLine && (
            <span title="Ước lượng tĩnh — chi phí thật có thể cao hơn khi thử lại hoặc chạy song song">
              Ước tính ~{estLine.tokenText} · {estLine.costText === "Chưa có giá" ? "Chưa có giá" : `~${estLine.costText}`}
            </span>
          )}
          {limit != null && canInterpret && (
            <span className={over ? "text-warn" : undefined}>
              Giới hạn mềm {formatTokens(limit)} token/lượt{over ? " — ước tính vượt, lượt có thể dừng sớm" : ""}
            </span>
          )}
          {actualLine && (
            <span title="Token thực tế của lượt đọc">
              {actualLine.tokenText}
              {actualLine.costText ? ` · ${actualLine.costText}` : ""}
            </span>
          )}
        </div>
      </div>
      {retry && !support && <p className="text-[11px] text-fg-subtle">Luận giải lại sẽ gọi AI thêm một lượt và tính thêm chi phí; các lá giữ nguyên.</p>}
      {s.phase === "done" && !support && (
        <div className="flex">
          <UsageDetails readingId={reading.id} cast={reading.cast} />
        </div>
      )}
      {s.error && (
        <p className="flex gap-1.5 rounded-control bg-warn-subtle p-2 text-xs text-warn" role="alert">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {s.error.message}
        </p>
      )}
      <ShareImageDialog open={sharing} onClose={() => setSharing(false)} reading={reading} spread={spread} />
    </Panel>
  );
}
