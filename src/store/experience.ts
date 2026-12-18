import { create } from 'zustand';

export type Quality = 'auto' | 'high' | 'balanced' | 'light';
interface Options { quality: Quality; warm: boolean; sound: boolean; ambient: boolean; classic: boolean }
const key = 'tarotcouncil.nocturne';
const defaults: Options = { quality: 'auto', warm: true, sound: false, ambient: false, classic: false };
function load(): Options {
  try {
    const p = JSON.parse(localStorage.getItem(key) || '{}');
    return { quality: ['auto','high','balanced','light'].includes(p.quality) ? p.quality : 'auto',
      warm: p.warm !== false, sound: p.sound === true, ambient: p.ambient === true, classic: p.classic === true };
  } catch { return defaults; }
}
export const useExperience = create<Options & { patch: (v: Partial<Options>) => void }>((set, get) => ({
  ...load(), patch: v => {
    set(v);
    try { localStorage.setItem(key, JSON.stringify(get())); } catch { /* Session only. */ }
  },
}));
