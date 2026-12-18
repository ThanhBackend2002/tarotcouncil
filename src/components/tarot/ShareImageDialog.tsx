import { useEffect, useMemo, useState } from "react";
import { Check, ImageDown, LoaderCircle, ShieldCheck, TriangleAlert, X } from "lucide-react";
import type { Reading, Spread } from "../../lib/contracts";
import { shareAlt, shareContents, shareGate, buildShareImage } from "../../lib/shareImage";
import { saveSharePng } from "../../lib/shareIpc";
import { useFlight } from "../../store/flight";
import { useReading } from "../../store/reading";
import { toast, toastError } from "../../store/toast";
import { Dialog } from "../Dialog";
import { Button } from "../ui";

type Built =
  | { status: "building" }
  | { status: "ready"; url: string; bytes: Uint8Array; alt: string }
  | { status: "error"; message: string };

/**
 * Xuất ảnh PNG ra ngoài app: xem trước CHÍNH XÁC những byte sẽ được lưu. Mặc định chỉ có lá và tên vị trí;
 * tùy chọn thêm câu hỏi (tắt sẵn). Không có lời AI, ghi chú riêng hay khóa trong ảnh.
 */
export function ShareImageDialog({ open, onClose, reading, spread }: { open: boolean; onClose: () => void; reading: Reading; spread: Spread }) {
  const inFlight = useFlight((s) => s.flights.length > 0);
  const phase = useReading((s) => s.phase);
  const gate = shareGate(reading, spread, inFlight, phase === "support");
  const [includeQuestion, setIncludeQuestion] = useState(false);
  const [built, setBuilt] = useState<Built>({ status: "building" });
  const [saving, setSaving] = useState(false);
  const drawsKey = useMemo(() => reading.draws.map((d) => `${d.position}:${d.card_id}:${d.reversed ? 1 : 0}`).join("|"), [reading.draws]);

  // Mỗi lần mở lại: tắt tùy chọn câu hỏi.
  useEffect(() => {
    if (open) setIncludeQuestion(false);
  }, [open, reading.id]);

  useEffect(() => {
    if (!open || !gate.ok) return;
    let live = true;
    let url: string | null = null;
    setBuilt({ status: "building" });
    buildShareImage({ spread, draws: reading.draws, question: includeQuestion ? reading.question : null })
      .then(async ({ blob, plan }) => {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (!live) return;
        url = URL.createObjectURL(blob);
        setBuilt({ status: "ready", url, bytes, alt: shareAlt(plan) });
      })
      .catch((e: unknown) => live && setBuilt({ status: "error", message: e instanceof Error ? e.message : "Không dựng được ảnh" }));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
    // `drawsKey` thay cho `reading.draws`: câu hỏi tiếp làm đổi tham chiếu mảng nhưng không đổi các lá.
  }, [open, gate.ok, includeQuestion, reading.id, reading.question, drawsKey, spread]);

  const save = async () => {
    if (built.status !== "ready" || saving) return;
    setSaving(true);
    try {
      const path = await saveSharePng(built.bytes);
      if (path) {
        toast("success", "Đã lưu ảnh", path);
        onClose();
      }
    } catch (e) {
      toastError(e, "Không lưu được ảnh");
    } finally {
      setSaving(false);
    }
  };

  const contents = shareContents(includeQuestion);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      className="max-w-3xl!"
      title={
        <span className="flex items-center gap-2">
          <ImageDown className="size-4 text-accent-fg" aria-hidden /> Xuất ảnh trải bài
        </span>
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Đóng
          </Button>
          <Button variant="primary" icon={<ImageDown className="size-4" />} loading={saving} disabled={built.status !== "ready" || !gate.ok} onClick={() => void save()}>
            Lưu PNG…
          </Button>
        </>
      }
    >
      {!gate.ok ? (
        <p role="alert" className="flex gap-2 rounded-control border border-warn-line bg-warn-subtle p-3 text-sm text-warn">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {gate.reason}
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex aspect-[16/10] items-center justify-center overflow-hidden rounded-control border border-line bg-canvas">
            {built.status === "ready" ? (
              <img src={built.url} alt={built.alt} className="size-full object-contain" />
            ) : built.status === "error" ? (
              <p className="flex items-center gap-1.5 px-4 text-sm text-warn" role="alert">
                <TriangleAlert className="size-4 shrink-0" aria-hidden /> {built.message}
              </p>
            ) : (
              <p className="flex items-center gap-1.5 text-sm text-fg-muted" role="status">
                <LoaderCircle className="size-4 animate-spin" aria-hidden /> Đang dựng bản xem trước…
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-start gap-2 rounded-control border border-line p-2.5 text-sm hover:bg-surface-2">
            <input type="checkbox" checked={includeQuestion} onChange={(e) => setIncludeQuestion(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
            <span>
              <span className="font-medium">Thêm câu hỏi vào ảnh</span>
              <span className="block text-xs text-fg-muted">Tắt sẵn. Ảnh có thể được chia sẻ ra ngoài, câu hỏi có thể mang chuyện riêng tư.</span>
            </span>
          </label>

          <div className="grid gap-3 text-xs sm:grid-cols-2" aria-label="Nội dung ảnh">
            <section>
              <h3 className="mb-1 flex items-center gap-1 font-semibold text-success">
                <Check className="size-3.5" aria-hidden /> Có trong ảnh
              </h3>
              <ul className="space-y-0.5 text-fg-soft">
                {contents.included.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </section>
            <section>
              <h3 className="mb-1 flex items-center gap-1 font-semibold text-fg-muted">
                <X className="size-3.5" aria-hidden /> Không có trong ảnh
              </h3>
              <ul className="space-y-0.5 text-fg-muted">
                {contents.excluded.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </section>
          </div>
          <p className="flex items-start gap-1.5 text-[11px] text-fg-subtle">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Ảnh được dựng ngay trên máy; không gửi tới dịch vụ nào. Phần lõi của app kiểm tra tệp PNG và bỏ mọi siêu dữ liệu trước khi ghi.
          </p>
        </div>
      )}
    </Dialog>
  );
}
