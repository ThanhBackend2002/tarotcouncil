import { useState } from "react";
import { MessageCircleQuestion, Send, TriangleAlert } from "lucide-react";
import type { Reading } from "../../lib/contracts";
import { useReading } from "../../store/reading";
import { Button, Panel } from "../ui";

/** Khớp Rust: `reading::MAX_FOLLOWUPS`, `table::QUESTION_CHARS`. */
export const MAX_FOLLOWUPS = 3;
const Q_MIN = 3;
const Q_MAX = 500;

/** Hỏi tiếp (plan v4 §5): sau khi lượt đọc xong, tối đa 3 câu, trả lời dựa trên các lá đã bốc. */
export function FollowUpPanel({ reading }: { reading: Reading }) {
  const followup = useReading((s) => s.followup);
  const asking = useReading((s) => s.askingFollowup);
  const [q, setQ] = useState("");
  const left = MAX_FOLLOWUPS - reading.followups.length;
  const n = q.trim().length;
  const valid = n >= Q_MIN && n <= Q_MAX;
  const who = reading.kind === "daily" ? "Thầy bói" : "Trưởng Thầy";

  const submit = async () => {
    if (!valid || asking) return;
    if (await followup(q.trim())) setQ("");
  };

  return (
    <Panel className="space-y-3 p-4">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold">
        <MessageCircleQuestion className="size-4 text-accent-fg" aria-hidden /> Hỏi tiếp
      </h2>

      {reading.followups.length > 0 && (
        <ol className="space-y-3">
          {reading.followups.map((f, i) => (
            <li key={i} className="space-y-1">
              <p className="text-sm font-medium break-words">“{f.question}”</p>
              <p className="text-sm leading-relaxed text-fg-soft">
                <span className="text-xs text-fg-subtle">{who}: </span>
                {f.answer}
              </p>
              {f.warnings.length > 0 && (
                <p className="flex items-center gap-1 text-[11px] text-warn" title={f.warnings.join("\n")}>
                  <TriangleAlert className="size-3" aria-hidden /> {f.warnings[0]}
                </p>
              )}
              <p className="text-[11px] text-fg-subtle italic">{f.disclaimer}</p>
            </li>
          ))}
        </ol>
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
            className="w-full resize-y rounded-control border border-line-strong bg-surface p-2 text-sm focus:border-accent focus:outline-none disabled:opacity-60"
          />
          <div className="flex items-center gap-2">
            <p id="followup-hint" className="text-[11px] text-fg-subtle">
              Còn {left}/{MAX_FOLLOWUPS} câu · {who} trả lời dựa trên các lá đã bốc · câu hỏi được gửi tới provider như lượt đọc.
            </p>
            <Button type="submit" size="sm" variant="primary" className="ml-auto" icon={<Send className="size-3.5" />} loading={asking} disabled={!valid}>
              Hỏi
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-[11px] text-fg-subtle">Đã hỏi đủ {MAX_FOLLOWUPS} câu cho lượt đọc này.</p>
      )}
    </Panel>
  );
}
