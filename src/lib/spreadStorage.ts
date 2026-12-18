import type { Spread, SpreadPosition } from './contracts';

const key = 'tarotcouncil.spreads.v1';
export type Template = Pick<Spread, 'name_vi' | 'description_vi' | 'positions'>;

export function definition(template: Template): Spread {
  const { name_vi, description_vi, positions } = template;
  const bytes = new TextEncoder().encode(JSON.stringify({
    name: name_vi.trim(), description: description_vi.trim(),
    positions: positions.map(p => ({ label: p.label_vi.trim(), hint: p.meaning_hint.trim(), x: p.x, y: p.y, rotation: p.rotation })),
  }));
  const id = 'custom.v1.' + btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return { id, custom: true, name_vi, description_vi, positions: positions.map((p, index) => ({ ...p, index })) };
}

function validPoint(p: SpreadPosition) {
  return p && typeof p.label_vi === 'string' && p.label_vi.length <= 60 && typeof p.meaning_hint === 'string' && p.meaning_hint.length <= 240 &&
    [p.x, p.y].every(n => Number.isFinite(n) && n >= .05 && n <= .95) && Number.isFinite(p.rotation) && Math.abs(p.rotation) <= 180;
}
export function readTemplates(): Template[] {
  const templates: Template[] = JSON.parse(localStorage.getItem(key) ?? '[]');
  if (!Array.isArray(templates) || !templates.every(t => t && typeof t.name_vi === 'string' && t.name_vi.length <= 80 &&
    typeof t.description_vi === 'string' && t.description_vi.length <= 320 && Array.isArray(t.positions) &&
    t.positions.length > 0 && t.positions.length <= 10 && t.positions.every(validPoint))) throw new Error('Mẫu không hợp lệ');
  return templates;
}
export function writeTemplates(templates: Template[]) {
  localStorage.setItem(key, JSON.stringify(templates));
}
export function clampCoord(v: number) { return Math.max(.05, Math.min(.95, Math.round(v * 1000) / 1000)); }
