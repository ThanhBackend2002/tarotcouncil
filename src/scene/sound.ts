import { useExperience } from '../store/experience';
import { useUi } from '../store/ui';

let context: AudioContext | undefined;
let room: AudioBufferSourceNode | undefined;

// Create audio only in response to a gesture, never on app launch.
export function paperSound(shuffle = false) {
  const { sound, ambient } = useExperience.getState();
  if ((!sound && !ambient) || document.hidden || useUi.getState().support || !window.AudioContext) return;
  try {
    const ctx = context ??= new AudioContext();
    void ctx.resume().catch(() => {});
    function noise(duration: number, loop: boolean) {
      const source = ctx.createBufferSource();
      source.buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
      const data = source.buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      source.loop = loop;
      const filter = ctx.createBiquadFilter();
      filter.type = loop ? 'lowpass' : 'bandpass';
      filter.frequency.value = loop ? 240 : 1650;
      const gain = ctx.createGain();
      gain.gain.value = loop ? .053 : 0;
      if (!loop) {
        for (let i = 0; i < (shuffle ? 8 : 1); i++) {
          const t = ctx.currentTime + i * .085;
          gain.gain.setValueAtTime(.001, t);
          gain.gain.linearRampToValueAtTime(.075, t + .02);
          gain.gain.exponentialRampToValueAtTime(.001, t + (shuffle ? .078 : .16));
        }
      }
      source.connect(filter).connect(gain).connect(ctx.destination);
      source.start();
      return source;
    }
    if (ambient && !room && useUi.getState().tab === 'reading') room = noise(4, true);
    if (sound) noise(shuffle ? .8 : .18, false);
  } catch { /* Audio is optional. */ }
}
function quiet() {
  room?.stop(); room = undefined;
  if (context) void context.close().catch(() => {});
  context = undefined;
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.hidden) quiet(); });
  useUi.subscribe(s => { if (s.support || s.tab !== 'reading') quiet(); });
  useExperience.subscribe((s, old) => { if (old.sound !== s.sound || old.ambient !== s.ambient) quiet(); });
}
