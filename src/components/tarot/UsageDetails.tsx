import { useState } from "react";
import { Coins, LoaderCircle } from "lucide-react";
import { formatTokens } from "../../lib/agents";
import type { CastMember, UsageBreakdown } from "../../lib/contracts";
import { costLine } from "../../lib/councilView";
import { readingIpc } from "../../lib/ipc";
import { toastError } from "../../store/toast";
import { useResolver } from "../../store/config";
import { Button } from "../ui";

/** Chi phí thật của lượt đọc đã lưu — đọc cục bộ từ nhật ký, không gọi provider. */
export function UsageDetails({ readingId, cast }: { readingId: string; cast: CastMember[] }) {
  const resolve = useResolver(cast);
  const [data, setData] = useState<UsageBreakdown | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setBusy(true);
    try {
      setData(await readingIpc.usage(readingId));
    } catch (e) {
      toastError(e, "Không đọc được chi phí");
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <Button size="sm" variant="ghost" icon={busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Coins className="size-3.5" />} disabled={busy} onClick={() => void load()}>
        Chi tiết chi phí
      </Button>
    );
  }
  const t = data.totals;
  const total = costLine(t.prompt + t.completion, t.cost_usd, formatTokens);
  return (
    <div className="w-full space-y-1.5 rounded-control border border-line bg-surface/40 p-2.5 text-xs">
      <p className="text-fg-soft tabular-nums">
        Tổng: {total.tokenText} · {total.costText}
        {t.estimated && <span className="text-fg-subtle"> · có phần ước lượng (provider không trả usage)</span>}
      </p>
      <ul className="space-y-0.5 text-fg-muted tabular-nums">
        {data.by_reader.map((r) => {
          const l = costLine(r.prompt + r.completion, r.cost_usd, formatTokens);
          return (
            <li key={r.agent}>
              {resolve(r.agent).name}: {l.tokenText} · {l.costText} · {r.calls} lần gọi
            </li>
          );
        })}
      </ul>
      {data.unpriced_models.length > 0 && <p className="text-fg-subtle">Chưa có giá cho: {data.unpriced_models.join(", ")}. Thêm giá ở Cài đặt để tính chi phí.</p>}
    </div>
  );
}
