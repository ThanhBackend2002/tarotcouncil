import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Plus, RotateCw, Trash2 } from 'lucide-react';
import type { Spread, SpreadPosition } from '../../lib/contracts';
import { clampCoord, definition, readTemplates, writeTemplates, type Template } from '../../lib/spreadStorage';
import { useCatalog } from '../../store/catalog';
import { useUi } from '../../store/ui';
import { Dialog } from '../Dialog';
import { Button } from '../ui';

export function SpreadEditor({ onClose, onSelect }: { onClose: () => void; onSelect: (v: Spread) => void }) {
  const spreads = useCatalog(s => s.spreads);
  const [saved, setSaved] = useState(() => { try { return readTemplates(); } catch { return null; } });
  const [base, setBase] = useState(1);
  const [draft, setDraft] = useState<Template>({ name_vi: 'Trải bài của tôi', description_vi: '', positions: spreads[1]?.positions ?? [] });
  const [index, setIndex] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const templates = [...spreads, ...saved ?? []];
  const p = draft.positions[index];
  const patch = (change: Partial<SpreadPosition>, i = index) => setDraft(old => ({ ...old, positions: old.positions.map((pt, j) => j === i ? { ...pt, ...change } : pt) }));
  function load(i: number) {
    const template = templates[i];
    if (!template) return;
    setBase(i); setDraft({ name_vi: i < spreads.length ? `Mẫu ${i + 1} của tôi` : template.name_vi, description_vi: template.description_vi, positions: template.positions });
    setIndex(0); setConfirm(false); setError('');
  }
  function save(list: Template[]) {
    try { writeTemplates(list); setSaved(list); return true; }
    catch { setError('Không ghi được mẫu trên máy. Bạn vẫn có thể dùng một lần.'); return false; }
  }
  async function apply(persist: boolean) {
    setBusy(true); setError('');
    try {
      const result = await invoke<Spread | null>('validate_spread', { definition: definition(draft).id });
      if (!result) { onClose(); useUi.getState().openSupport('blocked'); return; }
      const { name_vi, description_vi, positions } = result;
      const t = { name_vi, description_vi, positions };
      if (persist && (!saved || !save([...saved, t]))) return;
      onSelect(definition(t));
    } catch (e) { setError((e as {message?: string})?.message || 'Không kiểm tra được mẫu. Hãy mở trong ứng dụng desktop.'); }
    finally { setBusy(false); }
  }
  return <Dialog open title="Thiết kế trải bài riêng" className="tc-editor" onClose={() => { if (!busy) onClose(); }} footer={<>
    <Button disabled={busy || !p} onClick={() => void apply(false)}>Dùng một lần</Button>
    <Button variant="primary" loading={busy} disabled={!saved || !p} onClick={() => void apply(true)}>Lưu bản mới và dùng</Button>
  </>}>
    <fieldset disabled={busy} className="space-y-4">
      <div className="flex gap-3">
        <select className="min-w-0 flex-1" aria-label="Nhân bản mẫu" value={base} onChange={e => load(Number(e.target.value))}>
          {templates.map((t, i) => <option key={i} value={i}>{i < spreads.length ? 'Mẫu có sẵn' : 'Đã lưu'} · {t.name_vi}</option>)}
        </select>
        {base >= spreads.length && saved && <Button variant="danger" onClick={() => {
          if (!confirm) return setConfirm(true);
          if (save(saved.filter((_, i) => base !== i + spreads.length))) load(0);
        }}>{confirm ? 'Xác nhận xóa mẫu' : 'Xóa mẫu'}</Button>}
      </div>
      <div className="grid gap-4 sm:grid-cols-[1.3fr_1fr]">
        <div className="space-y-3">
          <label>Tên trải bài<input value={draft.name_vi} maxLength={40} onChange={e => setDraft({ ...draft, name_vi: e.target.value })}/></label>
          <div className="tc-editor-board">
            {draft.positions.map((pt, i) => <button key={i} aria-pressed={index === i} aria-label={`Vị trí ${i + 1}`} type="button"
              style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%`, transform: `translate(-50%, -50%) rotate(${pt.rotation}deg)` }}
              onClick={() => setIndex(i)} onPointerDown={e => { setIndex(i); e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerMove={e => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const r = e.currentTarget.parentElement!.getBoundingClientRect();
                patch({ x: clampCoord((e.clientX - r.left) / r.width), y: clampCoord((e.clientY - r.top) / r.height) }, i);
              }} onKeyDown={e => {
                const { key } = e;
                if (!key.startsWith('Arrow')) return;
                e.preventDefault();
                patch({ x: clampCoord(pt.x + (key === 'ArrowRight' ? .025 : key === 'ArrowLeft' ? -.025 : 0)), y: clampCoord(pt.y + (key === 'ArrowDown' ? .025 : key === 'ArrowUp' ? -.025 : 0)) }, i);
              }}>{i + 1}</button>)}
          </div>
          <p className="text-xs text-fg-muted">Kéo lá hoặc dùng phím mũi tên. Số trên lá là thứ tự bốc.</p>
          <label>Mô tả<input value={draft.description_vi} maxLength={160} onChange={e => setDraft({ ...draft, description_vi: e.target.value })}/></label>
        </div>
        <div className="space-y-3">
          <label>Vị trí đang sửa<select value={index} onChange={e => setIndex(Number(e.target.value))}>{draft.positions.map((pt,i) => <option key={i} value={i}>{i+1}. {pt.label_vi}</option>)}</select></label>
          {p && <>
            <label>Nhãn vị trí<input value={p.label_vi} maxLength={30} onChange={e => patch({ label_vi: e.target.value })}/></label>
            <label>Gợi ý ý nghĩa<input value={p.meaning_hint} maxLength={120} onChange={e => patch({ meaning_hint: e.target.value })}/></label>
            <div className="flex gap-2">
              <Button size="sm" icon={<RotateCw className="size-4"/>} onClick={() => patch({ rotation: p.rotation ? 0 : 90 })}>Xoay {p.rotation ? '0' : '90'}°</Button>
              <Button size="sm" disabled={draft.positions.length <= 1} icon={<Trash2 className="size-4"/>} onClick={() => { setDraft({ ...draft, positions: draft.positions.filter((_,i) => i !== index) }); setIndex(0); }}>Bỏ lá</Button>
            </div>
          </>}
          <Button disabled={draft.positions.length >= 10} icon={<Plus className="size-4"/>} onClick={() => {
            const n = draft.positions.length;
            const free = Array.from({ length: 15 }, (_, i) => ({ x: .1 + .2 * (i % 5), y: .2 + .3 * Math.floor(i / 5) })).find(a => !draft.positions.some(b => Math.abs(b.x-a.x)<.08 && Math.abs(b.y-a.y)<.16));
            setDraft({ ...draft, positions: [...draft.positions, { index: n, x: .5, y: .5, ...free, rotation: 0, label_vi: `Vị trí ${n+1}`, meaning_hint: '' }] }); setIndex(n);
          }}>Thêm lá · {draft.positions.length}/10</Button>
        </div>
      </div>
      <p className="text-xs text-fg-muted">Mẫu lưu trên máy này. Mỗi lượt giữ bản riêng trong Nhật ký. Tên và nội dung vị trí có thể gửi cho AI nếu bạn mời luận giải.</p>
      {!saved && <p className="text-warn">Không đọc được kho mẫu. Chỉ dùng một lần để tránh ghi đè.</p>}
      {error && <p role="alert" className="text-danger">{error}</p>}
    </fieldset>
  </Dialog>;
}
