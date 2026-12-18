import { useEffect, useState } from "react";
import { Lock, Plus, Save, X } from "lucide-react";
import { checkTags, emptyMeta, metaIpc, META_LIMITS, notesLength, type ReadingMeta } from "../../lib/readingMeta";
import { toast, toastError } from "../../store/toast";
import { Badge, Button, cx } from "../ui";

/** Ghi chú riêng + thẻ của 1 lượt đọc. Thẻ lưu ngay khi thêm/bỏ; ghi chú lưu bằng nút "Lưu ghi chú". */
export function JournalMetaEditor({
  readingId,
  meta,
  onSaved,
  suggestions,
}: {
  readingId: string;
  meta: ReadingMeta | null;
  onSaved: (m: ReadingMeta) => void;
  /** Thẻ đang dùng ở các lượt khác (gợi ý). */
  suggestions: string[];
}) {
  const current = meta ?? emptyMeta();
  const [notes, setNotes] = useState(current.notes);
  const [tagInput, setTagInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Đồng bộ khi dữ liệu nguồn đổi (tải lại) và không có bản nháp đang sửa.
  const savedNotes = current.notes;
  useEffect(() => setNotes(savedNotes), [savedNotes, readingId]);

  const dirty = notes.replace(/\r\n?/g, "\n").trimEnd() !== savedNotes;
  const len = notesLength(notes);
  const over = len > META_LIMITS.notes;

  const save = async (patch: Parameters<typeof metaIpc.set>[1], okMsg?: string): Promise<boolean> => {
    setBusy(true);
    try {
      onSaved(await metaIpc.set(readingId, patch));
      if (okMsg) toast("success", okMsg);
      setError(null);
      return true;
    } catch (e) {
      toastError(e, "Không lưu được");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addTag = async (raw: string) => {
    const r = checkTags([...current.tags, ...raw.split(",")]);
    if (!r.ok) return setError(r.error);
    if (r.tags.length === current.tags.length) return setTagInput("");
    if (await save({ tags: r.tags })) setTagInput("");
  };

  const unusedSuggestions = suggestions.filter((s) => !current.tags.some((t) => t.toLowerCase() === s.toLowerCase())).slice(0, 8);

  return (
    <div className="space-y-3 rounded-control border border-line bg-surface/60 p-3">
      <div>
        <p className="mb-1.5 text-xs font-medium text-fg-muted">
          Thẻ <span className="font-normal text-fg-subtle">({current.tags.length}/{META_LIMITS.tags})</span>
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          {current.tags.map((t) => (
            <Badge key={t} tone="info" className="pr-1">
              {t}
              <button
                type="button"
                disabled={busy}
                aria-label={`Bỏ thẻ ${t}`}
                onClick={() => void save({ tags: current.tags.filter((x) => x !== t) })}
                className="rounded-full p-0.5 hover:bg-info-line focus-visible:outline-2 focus-visible:outline-accent"
              >
                <X className="size-3" aria-hidden />
              </button>
            </Badge>
          ))}
          {current.tags.length < META_LIMITS.tags && (
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                void addTag(tagInput);
              }}
            >
              <input
                value={tagInput}
                onChange={(e) => {
                  setTagInput(e.target.value);
                  setError(null);
                }}
                maxLength={META_LIMITS.tagChars * 2}
                placeholder="Thêm thẻ…"
                aria-label="Thêm thẻ"
                disabled={busy}
                className="h-7 w-32 rounded-control border border-line-strong bg-surface px-2 text-xs focus:border-accent focus:outline-none"
              />
              <Button size="sm" variant="ghost" type="submit" icon={<Plus className="size-3.5" />} title="Thêm thẻ" disabled={!tagInput.trim() || busy} />
            </form>
          )}
        </div>
        {unusedSuggestions.length > 0 && current.tags.length < META_LIMITS.tags && (
          <p className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px] text-fg-subtle">
            Đã dùng:
            {unusedSuggestions.map((s) => (
              <button
                key={s}
                type="button"
                disabled={busy}
                onClick={() => void addTag(s)}
                className="rounded-full px-1.5 py-0.5 text-fg-muted ring-1 ring-line-strong ring-inset hover:bg-surface-2 hover:text-fg"
              >
                {s}
              </button>
            ))}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-1.5 text-xs text-danger">
            {error}
          </p>
        )}
      </div>

      <div>
        <label htmlFor={`note-${readingId}`} className="mb-1.5 block text-xs font-medium text-fg-muted">
          Ghi chú riêng
        </label>
        <textarea
          id={`note-${readingId}`}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={4}
          disabled={busy}
          placeholder="Điều bạn muốn nhớ về lượt đọc này…"
          className={cx(
            "w-full resize-y rounded-control border bg-surface px-2.5 py-2 text-sm leading-relaxed focus:outline-none",
            over ? "border-danger-solid" : "border-line-strong focus:border-accent",
          )}
        />
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <span className={cx("text-[11px] tabular-nums", over ? "text-danger" : "text-fg-subtle")}>
            {len}/{META_LIMITS.notes}
          </span>
          <div className="ml-auto flex gap-1.5">
            {dirty && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setNotes(savedNotes)}>
                Hoàn tác
              </Button>
            )}
            <Button
              size="sm"
              variant="primary"
              icon={<Save className="size-3.5" />}
              loading={busy}
              disabled={!dirty || over}
              onClick={() => void save({ notes }, notes.trim() ? "Đã lưu ghi chú" : "Đã xoá ghi chú")}
            >
              Lưu ghi chú
            </Button>
          </div>
        </div>
      </div>

      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-fg-subtle">
        <Lock className="mt-0.5 size-3 shrink-0" aria-hidden />
        Chỉ lưu trên máy này (không mã hoá), không gửi cho AI, không nằm trong chỉ mục FTS, bản xuất Markdown hay ảnh. Bị xoá cùng lượt đọc. Ai dùng được tài khoản máy này đều đọc được file.
      </p>
    </div>
  );
}
