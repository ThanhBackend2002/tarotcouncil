import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronDown, PencilRuler, RotateCcw, Sun, Sparkles } from 'lucide-react';
import type { RoleId, Spread } from '../../lib/contracts';
import { estimateReading } from '../../lib/estimate';
import { readingIpc } from '../../lib/ipc';
import { useCatalog } from '../../store/catalog';
import { hasUsableKeys, useConfig } from '../../store/config';
import { useReading } from '../../store/reading';
import { useUi } from '../../store/ui';
import { Button } from '../ui';
import { useExperience } from '../../store/experience';
import { backImage, velvet } from '../../scene/Surface';
import { paperSound } from '../../scene/sound';
import { TableOptions } from './Ritual';
import { SpreadEditor } from './SpreadEditor';

const titles: Record<string, string> = { one: 'Thông điệp', three: 'Dòng thời gian', love5: 'Tình cảm', career5: 'Công việc', celtic: 'Celtic Cross' };
const samples = ['Lúc này, điều gì đáng để mình dành thời gian?', 'Mình cần nhìn lại điều gì trong mối quan hệ này?', 'Mình nên chuẩn bị gì cho bước tiếp theo trong công việc?'];

function Diagram({ spread }: { spread: Spread }) {
  return <span className="tc-diagram" aria-hidden>{spread.positions.map(p => <i key={p.index} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, rotate: `${p.rotation}deg` }} />)}</span>;
}

export function AskPanel({ animate, demo, onDemo }: { animate: boolean; demo?: boolean; onDemo?: () => void }) {
  const config = useConfig(s => s.config);
  const { spreads, deck, load, loading } = useCatalog();
  const { start, daily, busy, open } = useReading();
  const { openSettings, tab } = useUi();
  const warm = useExperience(s => s.warm);
  const [question, setQuestion] = useState('');
  const [choice, choose] = useState<Spread>();
  const [readers, setReaders] = useState<RoleId[]>();
  const [editing, edit] = useState(false);
  const [resume, setResume] = useState<string>();
  const [sample, setSample] = useState(0);
  const q = question.trim();
  const count = [...q].length;
  const activeReaders = readers ?? config?.tarot.default_readers ?? [];
  const selected = choice ?? spreads.find(s => s.id === config?.tarot.default_spread) ?? spreads.find(s => s.id === 'three');
  const ready = !!config && config.providers.length > 0 && hasUsableKeys(config, activeReaders);
  const canStart = !!config && !!selected && count >= 3 && count <= 500 && !!activeReaders.length && !busy;
  const estimate = config && selected ? estimateReading(config, selected.positions.length, activeReaders, config.tarot.chief_reader_id) : null;
  const candidates = useMemo(() => config?.roles.filter(r => r.id !== config.tarot.chief_reader_id) ?? [], [config]);
  useEffect(() => {
    if (tab !== 'reading' || demo) return;
    let ended = false;
    void readingIpc.list(50).then(list => {
      if (!ended) setResume(list.find(item => item.status === 'drawing' || item.status === 'drawn')?.id);
    }, () => {});
    return () => { ended = true; };
  }, [tab, demo]);
  const begin = () => {
    if (!selected || !canStart) return;
    paperSound(true);
    void start(q, selected.id, activeReaders, animate);
  };
  return <div className="tc-home">
    <section className={`tc-intro tc-velvet ${warm ? '' : 'tc-moon'}`}>
      <div className="tc-grain" style={velvet} />
      <div className="relative flex items-center justify-between"><span className="tc-kicker">Nocturne</span><TableOptions /></div>
      <button type="button" className="tc-emblem" disabled={!deck || !onDemo || busy} onClick={onDemo} aria-label="Thử bàn bài" onPointerMove={e => {
        if (!animate) return;
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--yaw', `${(e.clientX - r.left) / r.width * 20 - 10}deg`);
        e.currentTarget.style.setProperty('--pitch', `${10 - (e.clientY - r.top) / r.height * 20}deg`);
      }} onPointerLeave={e => e.currentTarget.removeAttribute('style')}>
        {[-1, 1, 0].map(i => <img src={backImage} draggable={false} key={i} alt="" style={{ transform: `translate(-50%,-50%) rotateX(var(--pitch,0deg)) rotateY(var(--yaw,0deg)) translate(${i * 50}%,${i ? 7 : -4}%) rotate(${i * 17}deg)` }} />)}
      </button>
      <div className="relative space-y-3 text-center">
        <button className="tc-action" disabled={busy || !deck || !onDemo} onClick={onDemo}>Thử bàn bài <ArrowRight /></button>
        <p className="text-xs text-[#d1d9ca]">Không cần API key · Không lưu bản thử</p>
      </div>
    </section>
    <section className="tc-ask">
      <div className="tc-row"><span className="tc-kicker">Lượt đọc mới</span>{resume && <Button size="sm" onClick={() => void open(resume)} disabled={busy} icon={<RotateCcw className="size-3.5" />}>Tiếp tục lượt dở</Button>}</div>
      <h1>Bạn muốn nhìn rõ điều gì?</h1>
      <div className="tc-notepaper">
        <textarea id="question" rows={3} value={question} aria-label="Câu hỏi" aria-describedby="question-hint" placeholder="Viết điều bạn đang băn khoăn…" onChange={e => setQuestion([...e.target.value].slice(0, 500).join(''))} onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) begin(); }} />
        <div className="tc-row text-xs text-fg-subtle">
          <button type="button" className="flex items-center gap-2 text-accent-fg" disabled={!!q && !samples.includes(q)} onClick={() => { setQuestion(samples[sample]!); setSample((sample + 1) % samples.length); }}><Sparkles className="size-3.5"/>Gợi ý câu hỏi</button>
          <span id="question-hint">{count > 0 && count < 3 && 'Cần ít nhất 3 ký tự · '}{count}/500</span>
        </div>
      </div>
      <div className="space-y-3">
        <div className="tc-row"><h2 className="font-medium">Kiểu trải</h2><button className="flex items-center gap-2 text-sm text-accent-fg" onClick={() => edit(true)}><PencilRuler className="size-4"/>Trải riêng</button></div>
        {!loading && !spreads.length && <Button size="sm" onClick={() => void load()}>Thử tải lại bộ bài</Button>}
        <div className="tc-spreads">
          {spreads.map(s => <button key={s.id} type="button" aria-pressed={s.id === selected?.id} title={s.description_vi} onClick={() => choose(s)}><Diagram spread={s}/>{titles[s.id] ?? s.name_vi}<small>{s.positions.length} lá</small></button>)}
        </div>
        {selected && <p className="text-sm leading-6 text-fg-muted">{!titles[selected.id] && <b className="text-accent-fg">{selected.name_vi} · </b>}{selected.positions.map(p => p.label_vi).join('  ·  ')}</p>}
      </div>
      <details className="tc-members">
        <summary className="tc-row cursor-pointer"><span>Hội đồng <span className="text-fg-muted">· {activeReaders.length} người đọc</span></span><span className="flex items-center gap-2 text-sm text-fg-muted">{estimate?.costUsd == null ? 'Chưa có giá' : `≈ $${estimate.costUsd.toFixed(4)}`}<ChevronDown className="size-4"/></span></summary>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {candidates.map(r => {
            const on = activeReaders.includes(r.id);
            return <button key={r.id} title={r.description} className="flex items-center gap-2 rounded-control border border-line px-3 py-2 text-left text-sm aria-pressed:border-accent aria-pressed:text-accent-fg" aria-pressed={on} disabled={!on && activeReaders.length >= 4} onClick={() => setReaders(on ? activeReaders.filter(id => id !== r.id) : [...activeReaders, r.id])}>{on && <Check className="size-4"/>}{r.name}</button>;
          })}
        </div>
        <p className="mt-2 text-xs text-fg-muted">Chọn 1–4 người. Trưởng thầy tổng hợp riêng. Ước tính {estimate?.tokens.toLocaleString('vi-VN')} token nếu mời luận giải.</p>
      </details>
      <div className="space-y-3">
        <div className="flex gap-3">
          <Button variant="primary" className="tc-begin flex-1" disabled={!canStart} loading={busy} onClick={begin}>Tráo bài <ArrowRight className="size-4"/></Button>
          <Button className="tc-begin" disabled={busy || !config} onClick={() => void daily()} title="Một lá, một người đọc. Có thể gọi AI nếu bạn đã đồng ý."><Sun className="size-4"/>Lá của ngày</Button>
        </div>
        <p className="text-xs leading-5 text-fg-muted">{!ready && <>Bốc bài và xem nghĩa gốc không cần key. <button onClick={() => openSettings('providers')} className="font-medium text-accent-fg underline underline-offset-2">Thiết lập AI</button> để luận giải. </>}Chỉ mang tính giải trí.</p>
      </div>
    </section>
    {editing && <SpreadEditor onClose={() => edit(false)} onSelect={s => { choose(s); edit(false); }} />}
  </div>;
}
