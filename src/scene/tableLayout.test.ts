import { describe, expect, it } from 'vitest';
import { samples } from './model';
import { placeCard, tableLayout } from './tableLayout';
import { clampCoord, definition } from '../lib/spreadStorage';
import type { Draw } from '../lib/contracts';

const spread = samples()[1]!;
const first: Draw = { position: 0, position_label_vi: 'Trước', name_vi: 'Ẩn Sĩ', name_en: 'The Hermit', card_id: 'major-09', art_key: 'm09', reversed: true, fan_index: 22 };

describe('Nocturne table', () => {
  it('leaves a stable gap in the fan after the first confirmed draw', () => {
    const before = tableLayout(spread, [], 1024, 480, true);
    const after = tableLayout(spread, [first], 1024, 480, true);
    expect(before.fan).toEqual(after.fan);
    expect(after.remaining).toHaveLength(77);
    expect(after.remaining).not.toContain(22);
    expect(after.remaining[22]).toBe(23);
  });
  it('arrives back-up, and adds reversal to the crossed slot, not to the fan', () => {
    const { slots, fan } = tableLayout(samples()[2]!, [], 970, 510, true);
    const from = fan[22]!, to = slots[1]!;
    expect(placeCard(to, from, true, 0).pose.roll).toBeCloseTo(from.roll);
    expect(placeCard(to, from, true, .5).turn).toBe(0);
    expect(placeCard(to, from, true, 1).pose.roll).toBe(270);
    expect(placeCard(to, from, false, 1).pose.roll).toBe(90);
  });
  it('projects a user-defined layout separately from the built-in layout', () => {
    const {slots,remaining} = tableLayout({ ...spread, id:'custom-1', positions:[{...spread.positions[0]!, x:.5, y:.5, rotation:90}] }, [], 720, 530, false);
    expect(slots[0]).toMatchObject({ x:0, y:0, roll:90 });
    expect(remaining).toEqual([]);
  });
});

describe('custom wire format', () => {
  it('round-trips Vietnamese text through an unpadded URL-safe UTF-8 payload', () => {
    const saved = definition({ name_vi:'Nhìn lại', description_vi:'Trải bài', positions:[{...spread.positions[0]!, label_vi:'Khởi đầu', meaning_hint:'Gợi ý'}] });
    expect(saved.id).toMatch(/^custom\.v1\.[a-z0-9_-]+$/i);
    const wire = atob(saved.id.split('.')[2]!.replaceAll('-', '+').replaceAll('_', '/'));
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(wire, c => c.charCodeAt(0))));
    expect(data).toEqual({name:'Nhìn lại', description:'Trải bài', positions:[{label:'Khởi đầu', hint:'Gợi ý', x:.22, y:.5, rotation:0}]});
  });
  it('respects the Rust coordinate range', () => {
    expect([-1, .5004, 1].map(clampCoord)).toEqual([.05, .5, .95]);
  });
});
