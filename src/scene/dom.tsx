import { createRoot } from 'react-dom/client';
import { SpreadBoard } from '../components/tarot/ReadingResult';
import { useReading } from '../store/reading';
import type { Spread } from '../lib/contracts';
import { names, art, type View } from './model';
import { back } from './artwork';

// Production board, synthetic record in the lab's own in-memory store only.
export function baseline(host: HTMLElement, spread: Spread): View {
  const layer = document.createElement('div');
  layer.className = 'baseline';
  host.prepend(layer);
  const root = createRoot(layer);
  useReading.setState({ phase: 'done', reading: {
    id: 'fixture', schema_version: 2, created_at: '', updated_at: '', app_version: '0.2.0', deck_version: 1,
    kind: 'normal', question: '', spread_id: spread.id, reader_ids: [], chief_reader_id: '', cast: [], safety_flags: [],
    shuffle_algo_version: 1, reversed_enabled: false, picks: spread.positions.map(p => p.index), attempt_id: 0,
    draws: spread.positions.map(({ index: i, label_vi }) => ({
      position: i, position_label_vi: label_vi, fan_index: i, card_id: `major-${art[spread.id === 'one' ? 1 : i]!.slice(1)}`, art_key: art[spread.id === 'one' ? 1 : i]!,
      name_vi: names[spread.id === 'one' ? 1 : i]!, name_en: '', reversed: false,
    })),
    usage: { prompt_tokens: 0, completion_tokens: 0, cached_tokens: 0, calls: 0, estimated_calls: 0 },
    status: 'done', error: null, outputs: [], synthesis: null, followups: [],
  }});
  root.render(<SpreadBoard spread={spread} animate={false} />);
  return { paint() {}, dispose() { root.unmount(); layer.remove(); } };
}

const backUrl = back.toDataURL();
export function createDom(host: HTMLElement, images: HTMLImageElement[]): View {
  const layer = document.createElement('div');
  layer.className = 'paper';
  host.prepend(layer);
  let nodes: HTMLDivElement[] = [];
  return {
    paint({ poses, selected, tilt, pitch, turns }) {
      if (poses.length !== nodes.length) {
        layer.replaceChildren();
        nodes = poses.map((_, i) => {
          const card = document.createElement('div');
          const reverse = document.createElement('div');
          reverse.style.backgroundImage = `url(${backUrl})`;
          card.append(reverse);
          if (poses.length !== 78) card.append(images[i]!.cloneNode());
          layer.append(card);
          return card;
        });
      }
      poses.forEach(({ x, y, w, roll }, i) => {
        const el = nodes[i]!;
        const active = selected === i;
        el.style.width = `${w}px`;
        el.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${roll}deg) rotateX(${active ? -pitch : 0}deg) rotateY(${turns[i]! * 180 + (active ? tilt : 0)}deg)`;
        el.style.zIndex = roll === 90 ? '2' : '1';
      });
    },
    dispose() { layer.remove(); },
  };
}
