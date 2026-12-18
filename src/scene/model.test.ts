import { describe, expect, it } from 'vitest';
import { layout, metrics, ratio, samples, type Scene } from './model';

const spreads = samples();

describe('M9 layout', () => {
  it.each([['one', 1], ['three', 3], ['fan', 78], ['celtic', 10]] as const)('%s stays inside the stage at rest', (scene: Scene, count) => {
    for (const [width, height] of [[1012, 359], [1325, 550], [1766, 735]] as const) {
      const poses = layout(scene, spreads, width, height);
      expect(poses).toHaveLength(count);
      for (const p of poses) {
        const a = p.roll * Math.PI / 180;
        const cos = Math.abs(Math.cos(a));
        const sin = Math.abs(Math.sin(a));
        expect(Math.abs(p.x) + p.w * (cos + ratio * sin) / 2).toBeLessThan(width / 2);
        expect(Math.abs(p.y) + p.w * (sin + ratio * cos) / 2).toBeLessThan(height / 2);
      }
    }
  });
  it('keeps fan indices in two ordered rows, even after a resize', () => {
    for (const width of [1012, 1325]) {
      const poses = layout('fan', spreads, width, 462);
      for (let i = 0; i < 39; i++) {
        expect(poses[i]!.x).toBe(poses[i + 39]!.x);
        expect(poses[i]!.y).toBeLessThan(poses[i + 39]!.y);
        if (i > 0) expect(poses[i]!.x).toBeGreaterThan(poses[i - 1]!.x);
      }
    }
  });
  it('keeps both crossing positions at one centre with only the second rotated', () => {
    const [base, cross] = layout('celtic', spreads, 1100, 430);
    expect(base!.roll).toBe(0);
    expect(cross).toEqual({ ...base, roll: 90 });
  });
});

describe('frame timing', () => {
  it('uses nearest rank for p95 and includes slow frames in throughput', () => {
    const intervals = [100, 20, ...Array<number>(18).fill(10)];
    expect(metrics(intervals)).toEqual({ frames: 20, fps: 20000 / 300, p95: 20 });
    expect(intervals[0]).toBe(100);
  });
  it('has no result without samples', () => expect(metrics([])).toBeNull());
});
