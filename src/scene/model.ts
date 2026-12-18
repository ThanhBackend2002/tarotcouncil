import type { Spread, SpreadPosition } from '../lib/contracts';

export type Scene = 'one' | 'three' | 'fan' | 'celtic';
export type Pose = { x: number; y: number; w: number; roll: number; layer?: number };
export type Frame = { poses: Pose[]; turns: number[]; selected: number; tilt: number; pitch: number; warm: boolean };
export interface View {
  paint(frame: Frame): void;
  addFace?: (image: HTMLImageElement) => void;
  dispose(): void;
  lose?: () => void;
  stats?: () => string;
}

export const names = ['Ẩn Sĩ', 'Ngôi Sao', 'Mặt Trời', 'Hoàng Hậu', 'Cỗ Xe', 'Tiết Độ', 'Mặt Trăng', 'Thế Giới', 'Sức Mạnh', 'Nữ Tư Tế'];
export const art = ['m09', 'm17', 'm19', 'm03', 'm07', 'm14', 'm18', 'm21', 'm08', 'm02'];
export const ratio = 120 / 70;

// Browser fixture only. The native lab uses list_spreads, never a reading command.
export function samples(): Spread[] {
  const positions = (coords: number[][]): SpreadPosition[] => coords.map(([x, y, rotation], index) => ({
    index, x: x!, y: y!, rotation: rotation ?? 0, label_vi: String(index + 1), meaning_hint: '',
  }));
  return [
    { id: 'one', positions: positions([[.5, .5]]) },
    { id: 'three', positions: positions([[.22, .5], [.5, .5], [.78, .5]]) },
    { id: 'celtic', positions: positions([[.36,.5],[.36,.5,90],[.36,.86],[.12,.5],[.36,.14],[.6,.5],[.86,.88],[.86,.627],[.86,.373],[.86,.12]]) },
  ].map(s => ({ ...s, name_vi: s.id, description_vi: '' }));
}

// CSS pixels around the centre of the stage, y down. Index = stable fan slot.
export function layout(scene: Scene, spreads: Spread[], width: number, height: number): Pose[] {
  if (scene === 'fan') {
    const w = Math.min(width / 11, height / 4.5);
    return Array.from({ length: 78 }, (_, i) => {
      const t = (i % 39 - 19) / 19;
      return { x: t * (width / 2 - w * 1.16), y: w * ((i < 39 ? -.99 : .32) + .68 * t * t), w, roll: t * 24 };
    });
  }
  const spread = spreads.find(s => s.id === scene)!;
  const cross = scene === 'celtic';
  const w = Math.min(width / (cross ? 8 : scene === 'one' ? 1.5 : 4.25), height / (cross ? 7.5 : scene === 'one' ? 1.94 : 2.18));
  return spread.positions.map(p => ({
    x: (p.x - .5) * w * (cross ? 8 : 4.75),
    y: cross ? (p.y - .5) * w * 7.2 : scene === 'one' ? 0 : (p.index === 1 ? -.07 : .06) * w,
    w, roll: p.rotation || (scene === 'three' ? (p.index - 1) * 6 : 0),
  }));
}

export function metrics(intervals: readonly number[]) {
  if (!intervals.length) return null;
  const sorted = [...intervals].sort((a, b) => a - b);
  const duration = intervals.reduce((a, b) => a + b, 0);
  return { frames: sorted.length, fps: 1000 * sorted.length / duration, p95: sorted[Math.ceil(.95 * sorted.length) - 1]! };
}
