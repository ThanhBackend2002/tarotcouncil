import type { Draw, Spread } from '../lib/contracts';
import { layout, ratio, type Pose } from './model';

export interface TableLayout {
  slots: Pose[];
  fan: Pose[];
  remaining: number[];
}

/** A shared, aspect-preserving projection for CSS hit areas, DOM and Three. */
export function tableLayout(spread: Spread, draws: Draw[], width: number, height: number, picking: boolean): TableLayout {
  const { positions, id } = spread;
  const fanHeight = picking ? Math.min(height * .43, width * .31) : 0;
  const top = height - fanHeight;
  const slots = (id === 'three' || id === 'one' || id === 'celtic')
    ? layout(id, [spread], width, top)
    : positions.map(p => {
      // For custom layouts, honour explicit overlaps, but shrink crowded neighbours.
      const side = Math.min(width, top * 1.65);
      const dx = side * .79, dy = top * .64;
      let w = Math.min(side * .17, top / (ratio * 2.25));
      for (const a of positions) for (const b of positions) {
        const space = Math.max(Math.abs(a.x - b.x) * dx, Math.abs(a.y - b.y) * dy / ratio);
        if (space > 0) w = Math.min(w, Math.max(top * .072, space * .88));
      }
      return { x: (p.x - .5) * dx, y: (p.y - .5) * dy, w, roll: p.rotation };
    });
  const used = new Set(draws.map(d => d.fan_index));
  const fan = layout('fan', [], width, picking ? fanHeight : Math.min(height * .43, width * .31));
  return {
    slots: slots.map((p, i) => ({ ...p, y: p.y - fanHeight / 2, layer: i * .007 })),
    fan: fan.map((p, i) => ({ ...p, y: p.y + (height - p.w * 4.5) / 2, layer: i * .0052 })),
    remaining: picking ? fan.map((_, i) => i).filter(i => !used.has(i)) : [],
  };
}

export function placeCard(to: Pose, from: Pose, reversed: boolean, progress: number) {
  const move = Math.min(1, progress * 2);
  const ease = move * move * (3 - 2 * move);
  const lerp = (a: number, b: number) => a + (b - a) * ease;
  const turn = Math.max(0, progress * 2 - 1);
  return {
    pose: {
      x: lerp(from.x, to.x), y: lerp(from.y, to.y) - Math.sin(move * Math.PI) * to.w * .42,
      w: lerp(from.w, to.w), roll: lerp(from.roll, to.roll) + (reversed && turn >= .5 ? 180 : 0),
      layer: (to.layer ?? 0) + (move < 1 ? .48 : 0),
    },
    turn: turn * turn * (3 - 2 * turn),
  };
}
