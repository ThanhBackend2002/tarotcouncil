import { useState } from "react";
import { LoaderCircle, MessageCircleQuestion, Send, TriangleAlert } from "lucide-react";
import type { Reading } from "../../lib/contracts";
import { useReading } from "../../store/reading";
import { Button } from "../ui";

/** Khớp Rust: `reading::MAX_FOLLOWUPS`, `table::QUESTION_CHARS`. */
export const MAX_FOLLOWUPS = 3;
const Q_MIN = 3;
const Q_MAX = 500;

/** Số câu hỏi tiếp còn lại (không âm), tính từ bản ghi đã lưu. */
export const followupsLeft = (reading: Pick<Reading, "followups">): number => Math.max(0, MAX_FOLLOWUPS - reading.followups.length);

/**
 * Hỏi tiếp (plan v4 §5): sau khi lượt đọc xong, tối đa 3 câu, trả lời dựa trên các lá đã bốc.
 * Không có câu gợi ý tự gửi; mỗi câu hỏi là một lần gọi AI nữa nên có thể phát sinh chi phí.
 */
export function FollowUpPanel({ reading }: { reading: Reading }) {
  const followup = useReading((s) => s.followup);
  const asking = useReading((s) => s.askingFollowup);
  const [q, setQ] = useState("");
  const left = followupsLeft(reading);
  const n = q.trim().length;
  const valid = n >= Q_MIN && n <= Q_MAX;
  const who = reading.kind === "daily" ? "Thầy bói" : "Trưởng Thầy";

  const submit = async () => {
    if (!valid || asking) return;
    if (await followup(q.trim())) setQ("");
  };

  return (
    <section className="space-y-4 border-t border-line pt-6" aria-label="Hỏi tiếp">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-2 font-serif text-lg font-semibold">
          <MessageCircleQuestion className="size-5 text-accent-fg" aria-hidden /> Hỏi tiếp
        </h2>
        <span className="text-xs text-fg-muted tabular-nums" aria-live="polite">
          {left > 0 ? `Còn ${left}/${MAX_FOLLOWUPS} câu` : `Đã dùng hết ${MAX_FOLLOWUPS} câu`}
        </span>
      </div>

      {reading.followups.length > 0 && (
        <ol className="space-y-4">
          {reading.followups.map((f, i) => (
            <li key={i} className="space-y-1.5 rounded-control border border-line bg-surface/40 px-4 py-3">
              <p className="text-sm font-medium break-words text-fg-soft">
                <span className="sr-only">Câu hỏi {i + 1}: </span>“{f.question}”
              </p>
              <p className="text-[15px] leading-relaxed whitespace-pre-line text-fg-soft">
                <span className="text-xs text-fg-subtle">{who}: </span>
                {f.answer}
              </p>
              {f.warnings.map((w) => (
                <p key={w} className="flex items-start gap-1 text-[11px] text-warn">
                  <TriangleAlert className="mt-0.5 size-3 shrink-0" aria-hidden /> {w}
                </p>
              ))}
              <p className="text-[11px] text-fg-subtle italic">{f.disclaimer}</p>
            </li>
          ))}
        </ol>
      )}

      {asking && (
        <p className="flex items-center gap-1.5 text-sm text-fg-muted" role="status">
          <LoaderCircle className="size-4 animate-spin" aria-hidden /> {who} đang trả lời…
        </p>
      )}

      {left > 0 ? (
        <form
          className="space-y-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <textarea
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void submit();
              }
            }}
            rows={2}
            maxLength={Q_MAX}
            disabled={asking}
            placeholder="Muốn hỏi thêm về các lá này? VD: Còn chuyện gia đình thì sao?"
            aria-label="Câu hỏi tiếp"
            aria-describedby="followup-hint"
            className="w-full resize-y rounded-control border border-line-strong bg-surface p-2.5 text-[15px] leading-relaxed focus:border-accent focus:outline-none disabled:opacity-60"
          />
          <div className="flex flex-wrap items-center gap-2">
            <p id="followup-hint" className="min-w-0 flex-1 text-[11px] leading-snug text-fg-subtle">
              {who} trả lời dựa trên các lá đã bốc. Câu hỏi được gửi tới provider của {who.toLowerCase()} như lượt đọc, mỗi câu là một lần gọi AI nữa và có thể tốn thêm chi phí. Ctrl/⌘+Enter để gửi.
            </p>
            <Button type="submit" size="sm" variant="primary" icon={<Send className="size-3.5" />} loading={asking} disabled={!valid}>
              Hỏi · còn {left}
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-xs text-fg-subtle">Mỗi lượt đọc chỉ hỏi tiếp tối đa {MAX_FOLLOWUPS} câu. Muốn hỏi chuyện khác, hãy mở một lượt mới.</p>
      )}
    </section>
  );
}
