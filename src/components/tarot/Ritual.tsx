import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Moon, Shuffle, Sun, Volume2, VolumeX, WandSparkles } from 'lucide-react';
import type { Draw, Spread } from '../../lib/contracts';
import { fanKeyAction, snapCursor } from '../../lib/fanNav';
import { cardImage } from '../../lib/cardArt';
import { useExperience } from '../../store/experience';
import { useUi } from '../../store/ui';
import { useCatalog } from '../../store/catalog';
import { useAnimationsOn } from '../../lib/useAnimations';
import { Surface, velvet } from '../../scene/Surface';
import { paperSound } from '../../scene/sound';
import { placeCard, tableLayout } from '../../scene/tableLayout';
import type { Pose } from '../../scene/model';
import { Dialog } from '../Dialog';
import { Button } from '../ui';

interface Props {
  spread: Spread;
  draws: Draw[];
  shuffling?: boolean;
  busy?: boolean;
  selected: number;
  onSelect: (index: number) => void;
  onDraw?: (index: number) => void;
  onAuto?: () => void;
  onShuffle?: () => void;
  onExit?: () => void;
  demo?: boolean;
  daily?: boolean;
}

const position = (p: Pose) => ({ width: p.w, transform: `translate(-50%, -50%) translate(${p.x}px,${p.y}px) rotate(${p.roll}deg)` });

function CardDetail({ draw, onClose }: { draw: Draw; onClose: () => void }) {
  const card = useCatalog(s => s.byId.get(draw.card_id));
  const [straight, setStraight] = useState(false);
  return <Dialog open onClose={onClose} title={`${draw.position_label_vi} · ${draw.name_vi}`} className="max-w-3xl">
    <div className="grid gap-6 sm:grid-cols-[40%_1fr]">
      <div className="space-y-3 text-center">
        <img alt={draw.name_vi} src={cardImage(draw.art_key)} className="mx-auto max-h-[56vh] rounded-lg shadow-xl" style={{ rotate: draw.reversed && !straight ? '180deg' : undefined }} />
        {draw.reversed && <Button size="sm" onClick={() => setStraight(!straight)}>{straight ? 'Xem chiều rút' : 'Xem tranh thẳng'}</Button>}
      </div>
      <div className="space-y-3 self-center"><p className="tc-kicker">{draw.reversed ? 'Chiều ngược' : 'Chiều xuôi'}</p>
        <h3 className="font-serif text-3xl">{draw.name_vi}</h3><p className="text-fg-muted">{draw.name_en}</p>
        {card && <><p className="font-medium text-accent-fg">{(draw.reversed ? card.keywords_reversed : card.keywords_upright).join(' · ')}</p>
          <p className="text-base leading-relaxed">{draw.reversed ? card.meaning_reversed : card.meaning_upright}</p></>}
      </div>
    </div>
  </Dialog>;
}

export function TableOptions() {
  const { warm, sound, patch } = useExperience();
  return <div className="flex items-center gap-1">
    <button className="tc-tool" onClick={() => patch({ warm: !warm })} title={warm ? 'Đổi sang ánh trăng' : 'Đổi sang ánh nến'}>{warm ? <Sun /> : <Moon />}</button>
    <button className="tc-tool" onClick={() => { patch({ sound: !sound }); if (!sound) paperSound(); }} title={sound ? 'Tắt tiếng bài' : 'Bật tiếng bài'}>{sound ? <Volume2 /> : <VolumeX />}</button>
  </div>;
}

export function Ritual({ spread, draws, selected, onSelect, onDraw, onAuto, onShuffle, onExit, shuffling, busy, demo, daily }: Props) {
  const { warm } = useExperience();
  const active = useUi(s => s.tab === 'reading' && !s.support);
  const animate = useAnimationsOn();
  const picking = !!onDraw && draws.length < spread.positions.length;
  const locked = busy || shuffling || !picking;
  const host = useRef<HTMLDivElement>(null);
  const [[width, height], size] = useState([0, 0] as [number, number]);
  const [hover, setHover] = useState<number | null>(null);
  const [cursor, setCursor] = useState(0);
  const [detail, setDetail] = useState<Draw>();
  const [tilt, setTilt] = useState([0, 0] as [number, number]);
  const [grid, setGrid] = useState(false);
  const arrival = useRef(new Map<number, number>());
  const previous = useRef(daily ? 0 : draws.length);
  const shuffleStart = useRef(0);
  useLayoutEffect(() => {
    const el = host.current!;
    const ro = new ResizeObserver(() => { if (el.clientWidth && el.clientHeight) size([el.clientWidth, el.clientHeight]); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (shuffling) shuffleStart.current = performance.now();
  }, [shuffling]);
  useLayoutEffect(() => {
    if (draws.length < previous.current) arrival.current.clear();
    if (animate) for (let i = previous.current; i < draws.length; i++) arrival.current.set(i, performance.now() + (i - previous.current) * 155);
    previous.current = draws.length;
  }, [draws.length, animate]);
  const { slots, remaining, fan } = useMemo(() => tableLayout(spread, draws, width, height, picking), [spread, draws, width, height, picking]);
  const current = snapCursor(remaining, cursor);
  const next = spread.positions[draws.length];
  const show = (d: Draw) => { onSelect(d.position); setDetail(d); };
  function pick(i: number) {
    if (locked || !remaining.includes(i)) return;
    setCursor(i); setHover(null); setGrid(false); paperSound(); onDraw?.(i);
  }
  function project(now: number) {
    let moving = false;
    const turns: number[] = [];
    const poses: Pose[] = draws.map((d, i) => {
      const to = slots[d.position]!;
      const start = arrival.current.get(i);
      const progress = !animate || start === undefined ? 1 : Math.max(0, Math.min(1, (now - start) / 840));
      if (progress < 1) moving = true;
      const { pose, turn } = placeCard(to, daily ? to : fan[d.fan_index]!, d.reversed, progress);
      turns.push(turn);
      return pose;
    });
    for (const i of remaining) {
      const p = fan[i]!;
      let pose = p;
      if (animate && shuffling) {
        const t = Math.min(1, Math.max(0, (now - shuffleStart.current) / 1030));
        const spreadOut = Math.max(0, (t - .5) * 2);
        const side = (i % 2 ? -1 : 1) * Math.sin(t * Math.PI * 2);
        pose = { ...p, x: p.x * spreadOut + side * p.w * .58, y: p.y * spreadOut + (1 - spreadOut) * height * .22, roll: p.roll * spreadOut + side * 7 };
        moving = t < 1;
      } else if (!locked && (hover ?? current) === i) {
        pose = { ...p, layer: .46, y: p.y - p.w * .27 };
      }
      poses.push(pose);
      turns.push(0);
    }
    return { frame: { poses, turns, selected: draws.findIndex(d => d.position === selected), tilt: tilt[0], pitch: tilt[1], warm }, moving };
  }
  return <section className={`tc-ritual tc-velvet ${warm ? '' : 'tc-moon'} ${picking ? 'is-picking' : ''}`} aria-label="Bàn trải bài">
    <div className="tc-grain" style={velvet} />
    <div className="relative flex items-center justify-between gap-3 px-5 pt-3">
      {onExit && <button className="tc-tool" onClick={onExit} disabled={busy} title={demo ? 'Đóng bản thử' : 'Về trang đầu · lượt đọc đã lưu'}><ArrowLeft /></button>}
      <div className="min-w-0 flex-1 text-center" aria-live="polite">
        <p className="truncate text-xs tracking-wide text-[#ead3a9]">{demo ? 'BẢN THỬ · KHÔNG LƯU · KHÔNG GỌI AI' : spread.name_vi}</p>
        <p className="truncate font-serif text-xl">{shuffling ? 'Đang tráo bài…' : picking ? `Lá ${draws.length + 1}/${slots.length} · ${next?.label_vi}` : 'Chọn một lá để xem gần'}</p>
      </div>
      <TableOptions />
    </div>
    <div className="tc-stage" ref={host}>
      {width > 0 && <>
        {slots.slice(draws.length).map((p, i) => <div key={i} className={`tc-slot ${!i ? 'next' : ''}`} style={position(p)} aria-hidden>{draws.length + i + 1}</div>)}
        <Surface faces={draws.map(d => d.art_key)} active={active} project={project} />
        {draws.map(d => <button key={d.position} className="tc-hit" style={position(slots[d.position]!)} aria-label={`${d.position_label_vi} · ${d.name_vi} · ${d.reversed ? 'ngược' : 'xuôi'}`}
          onClick={() => show(d)} onPointerMove={e => {
            if (!animate || d.position !== selected) return;
            const r = e.currentTarget.getBoundingClientRect();
            setTilt([((e.clientX - r.left) / r.width - .5) * 22, (.5 - (e.clientY - r.top) / r.height) * 14]);
          }} onPointerLeave={() => setTilt([0, 0])} />)}
        {picking && <div role="listbox" aria-label="Quạt 78 lá. Dùng phím trái phải, Home, End và Enter để bốc." aria-disabled={locked} aria-activedescendant={`slot-${current}`} tabIndex={0} className="tc-fan"
          onKeyDown={e => {
            const act = fanKeyAction(e.key, remaining, current);
            if (!act || locked) return;
            e.preventDefault(); setHover(null);
            if (act.kind === 'pick') pick(act.index); else setCursor(act.to);
          }}>
          {remaining.map(i => <div key={i} id={`slot-${i}`} role="option" aria-selected={current === i} aria-label={`Lá úp số ${i + 1}`} className="tc-hit" style={position(fan[i]!)}
            onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onClick={() => pick(i)} />)}
        </div>}
      </>}
    </div>
    {picking ? <div className="relative flex flex-wrap items-center justify-center gap-2 px-3 pb-4">
      <button className="tc-action" disabled={locked} onClick={() => setGrid(true)}>Chọn theo số</button>
      {onShuffle && <button className="tc-action" disabled={locked || draws.length > 0} onClick={() => { paperSound(true); onShuffle(); }}><Shuffle />Tráo lại</button>}
      <button className="tc-action gold" disabled={locked} onClick={() => pick(hover ?? current)}>Bốc lá {(hover ?? current) + 1}</button>
      {onAuto && <button className="tc-action" disabled={locked} onClick={() => { paperSound(true); onAuto(); }}><WandSparkles />Bốc tự động</button>}
    </div> : <div className="relative flex flex-wrap justify-center gap-1 px-3 pb-4">
      {draws.map(d => <button key={d.position} className="tc-action" aria-pressed={selected === d.position} onClick={() => show(d)}>{d.position + 1}. {d.name_vi}{d.reversed ? ' ↓' : ''}</button>)}
    </div>}
    {detail && active && <CardDetail draw={detail} onClose={() => setDetail(undefined)} />}
    <Dialog open={grid && picking && active} title="Chọn một lá úp" onClose={() => setGrid(false)}>
      <div className="grid grid-cols-10 gap-1">{fan.map((_, i) => <Button key={i} disabled={locked || !remaining.includes(i)} size="sm" onClick={() => pick(i)}>{i + 1}</Button>)}</div>
    </Dialog>
  </section>;
}
