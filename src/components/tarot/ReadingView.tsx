import { lazy, Suspense, useEffect, useState } from 'react';
import type { Draw, Spread } from '../../lib/contracts';
import { useAnimationsOn } from '../../lib/useAnimations';
import { resolveSpread, useCatalog } from '../../store/catalog';
import { useExperience } from '../../store/experience';
import { useReading } from '../../store/reading';
import { useUi } from '../../store/ui';
import { Button } from '../ui';
import { AskPanel } from './AskPanel';
import { PrivacyNotice } from './PrivacyNotice';
import { ReadingChat } from './ReadingChat';
import { ReadingControls } from './ReadingControls';
import { ReadingResult } from './ReadingResult';
import { Ritual } from './Ritual';

const Classic = lazy(() => import('./ClassicView').then(c => ({ default: c.ReadingView })));

function Demo({ spread, exit }: { spread: Spread; exit: () => void }) {
  const deck = useCatalog(s => s.deck);
  const [draws, setDraws] = useState<Draw[]>([]);
  const [selected, select] = useState(0);
  const draw = (fan_index: number) => setDraws(old => {
    const position = old.length;
    const card = deck?.cards.find(c => c.art_key === ['m09', 'm17', 'm19'][position]);
    if (!card || old.some(d => d.fan_index === fan_index)) return old;
    return [...old, { position, fan_index, card_id: card.id, name_vi: card.name_vi, name_en: card.name_en, art_key: card.art_key,
      position_label_vi: spread.positions[position]!.label_vi, reversed: false }];
  });
  return <div className="flex h-full flex-col">
    <Ritual demo spread={spread} draws={draws} selected={selected} onSelect={select} onDraw={draw} onExit={exit} />
    <div className="flex flex-wrap items-center justify-center gap-4 p-4 text-sm text-fg-muted">
      {draws.length === 3 ? 'Ẩn Sĩ, Ngôi Sao, Mặt Trời · Chọn từng lá để đọc nghĩa gốc.' : 'Ba lá cố định để bạn thử bàn bài. Câu hỏi của bạn không được dùng ở đây.'}
      <Button onClick={exit}>Về trang đầu</Button>
    </div>
  </div>;
}

function Session({ spread }: { spread: Spread }) {
  const s = useReading();
  const r = s.reading!;
  const [selected, select] = useState(0);
  const [expanded, expand] = useState(false);
  const picking = r.draws.length < spread.positions.length && (s.phase === 'drawing' || s.phase === 'shuffling');
  const animate = useAnimationsOn();
  const [fullscreen, setFullscreen] = useState(false);
  return <div className={`tc-session ${picking || fullscreen ? 'tc-wide' : ''}`}>
    <div className="tc-board">
      <Ritual spread={spread} draws={r.draws} daily={r.kind === 'daily'} busy={s.busy || s.buffering} shuffling={s.phase === 'shuffling'}
        selected={selected} onSelect={select} onExit={picking ? s.ask : undefined}
        onDraw={picking ? i => void s.draw(i) : undefined} onShuffle={() => void s.reshuffle(animate)} onAuto={() => void s.autoDraw()} />
      {!picking && <button className="relative w-full bg-surface p-2 text-sm text-accent-fg hover:bg-surface-2" onClick={() => setFullscreen(!fullscreen)}>
        {fullscreen ? 'Quay lại lời giải' : 'Mở rộng bàn bài'}
      </button>}
    </div>
    {picking ? <div className="flex items-center justify-center gap-3 border-t border-line px-4 py-3 text-sm text-fg-muted">
      <button className={expanded ? 'max-h-28 overflow-auto break-words' : 'max-w-[75%] truncate'} onClick={() => expand(!expanded)} aria-expanded={expanded}>{r.question}</button>
      <span>· {r.draws.length}/{spread.positions.length} lá</span>
    </div> : !fullscreen && <div className="tc-reader space-y-5 p-5 lg:p-7">
      <ReadingControls spread={spread} />
      <ReadingChat spread={spread} />
      <ReadingResult spread={spread} animate={animate} selected={selected} onSelect={select} />
    </div>}
    <PrivacyNotice />
  </div>;
}

export function ReadingView() {
  const { load, spreads } = useCatalog();
  const { phase, reading, buffering, ask } = useReading();
  const support = useUi(s => s.support);
  const classic = useExperience(s => s.classic);
  const animate = useAnimationsOn();
  const [demo, setDemo] = useState(false);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (reading) setDemo(false); }, [reading]);
  const sample = spreads.find(s => s.id === 'three');
  if (phase === 'support' || reading?.status === 'support' || support === 'crisis') {
    return <div className="grid h-full place-items-center"><Button onClick={ask}>Về trang đầu</Button></div>;
  }
  if (!reading && buffering) return <p role="status" className="p-8">Đang mở lượt đọc…</p>;
  if (!reading) return <>
    <div className={demo ? 'hidden' : 'h-full overflow-auto'}><AskPanel animate={animate} demo={demo} onDemo={() => setDemo(true)} /></div>
    {demo && sample && <Demo spread={sample} exit={() => setDemo(false)} />}
  </>;
  const spread = resolveSpread(spreads, reading);
  if (!spread) return <div className="space-x-4 p-6">Chưa nạp được kiểu trải. <Button onClick={() => void load()}>Thử lại</Button><Button onClick={ask}>Về trang đầu</Button></div>;
  if (classic && spreads.some(s => s.id === spread.id)) return <Suspense fallback={null}><Classic /></Suspense>;
  return <Session key={reading.id} spread={spread} />;
}
