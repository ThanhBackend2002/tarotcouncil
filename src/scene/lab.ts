import { invoke, isTauri } from '@tauri-apps/api/core';
import { cardImage } from '../lib/cardArt';
import type { Spread } from '../lib/contracts';
import { fanKeyAction } from '../lib/fanNav';
import { art, layout, metrics, names, samples, type Frame, type Scene, type View } from './model';
import { fibre } from './artwork';
import '../index.css';
import './lab.css';

const $ = (id: string) => document.getElementById(id)!;
const stage = $('stage');
const engine = $('engine') as HTMLSelectElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const labels = { one: 'Ngôi Sao', three: 'Điều gì sẽ giúp mình bắt đầu lại?', fan: 'Chọn một lá trên quạt', celtic: 'Celtic Cross' };
const scenes = Array.from(document.querySelectorAll<HTMLButtonElement>('#scenes button'));
let scene: Scene = 'three';
let spreads: Spread[];
let view: View | undefined;
let generation = 0;
// Explicit opt-in for unattended native timing; manual controls otherwise.
const suite = new URLSearchParams(location.search).has('bench')
  ? ['gpu', 'dom'].flatMap(mode => (['three', 'fan', 'celtic'] as const).map(sample => ({ mode, sample })))
  : [];
let automated = suite.length > 0;
function nextSample() {
  if (!automated) return;
  const next = suite.shift();
  if (!next) {
    automated = false;
    report('Đo xong · xem kết quả trong terminal');
    return;
  }
  engine.value = next.mode;
  changeScene(next.sample);
}
const frame: Frame = { poses: [], turns: [], selected: 1, tilt: 0, pitch: 0, warm: true };
let targets: number[] = [];
let raf = 0;
let previous = 0;
let run: { start: number; times: number[] } | undefined;
const images = art.map(key => {
  const image = new Image();
  image.src = cardImage(key)!;
  return image;
});
const hits = document.createElement('div');
hits.className = 'hitboxes';
stage.append(hits);

function report(text: string) {
  $('status').textContent = text;
  if (isTauri()) void invoke('lab_report', { message: text });
}
function schedule() {
  if (!raf && !document.hidden && view) raf = requestAnimationFrame(paint);
}
function stop() {
  run = undefined;
  $('bench').textContent = 'Đo 30 giây';
  $('lab').classList.remove('running');
  frame.tilt = frame.pitch = 0;
}
function cancelSuite() {
  automated = false;
  stop();
  frame.turns = targets.slice();
}
function paint(now: number) {
  raf = 0;
  if (!view || document.hidden) return;
  const dt = now - previous;
  previous = now;
  let moving = false;
  if (run) {
    if (!run.start) run.start = now;
    else run.times.push(dt);
    const elapsed = now - run.start;
    if (elapsed >= 30000) {
      const result = metrics(run.times)!;
      const message = `${scene} · ${engine.value} · ${result.frames} khung · ${result.fps.toFixed(1)} fps · p95 ${result.p95.toFixed(1)} ms`;
      stop();
      frame.turns = targets.slice();
      report(message);
      if (automated) requestAnimationFrame(nextSample);
    } else {
      // Same deterministic movement on DOM and WebGL. Don't include idle gaps or load time.
      const wave = elapsed / 600;
      frame.tilt = 15 * Math.sin(wave);
      frame.pitch = 6 * Math.cos(wave);
      frame.turns = targets.map((_, i) => scene === 'fan' ? 0 : .5 + .5 * Math.cos(wave - i * .44));
      const remaining = `Dừng · ${Math.ceil((30000 - elapsed) / 1000)} s`;
      if ($('bench').textContent !== remaining) $('bench').textContent = remaining;
      moving = true;
    }
  } else {
    frame.turns = targets.map((target, i) => {
      const current = frame.turns[i]!;
      const step = Math.min(dt, 40) / 525;
      if (reduced.matches || Math.abs(target - current) <= step) return target;
      moving = true;
      return current + Math.sign(target - current) * step;
    });
  }
  const poses = frame.poses;
  if (scene === 'fan') {
    // Lift the selected slot without re-indexing the others. Sweep all 78 during measurement.
    const cursor = run ? Math.floor((now - run.start) / 115) % 78 : frame.selected;
    frame.poses = poses.map((p, i) => {
      const lift = run ? Math.max(0, 1 - Math.abs(cursor - i) / 5) : Number(cursor === i);
      return { ...p, y: p.y - p.w * lift * .24 };
    });
  }
  view.paint(frame);
  frame.poses = poses;
  if (moving) schedule();
}
function hint() {
  const i = frame.selected;
  $('hint').textContent = engine.value === 'old' ? 'Bàn SpreadBoard 0.2 · dữ liệu mẫu, chỉ xem' : scene === 'fan'
    ? `Lá úp ${i + 1}/78 · ← → để chọn · Enter để xem gần`
    : `${targets[i] ? names[scene === 'one' ? 1 : i] : 'Lá úp'} · Chọn để lật, rê chuột để bắt sáng`;
  $('flip').textContent = scene === 'fan' ? 'Xem gần' : targets[i] ? 'Úp lá' : 'Lật lá';
  for (const id of ['angle', 'edge']) $(id).hidden = scene === 'fan';
  $('flip').parentElement!.hidden = engine.value === 'old';
  $('bench').hidden = engine.value === 'old';
  $('loss').hidden = !view?.lose;
  [...hits.children].forEach((el, index) => {
    const b = el as HTMLButtonElement;
    b.tabIndex = index === i ? 0 : -1;
    b.setAttribute('aria-label', `${index + 1} · ${targets[index] ? names[scene === 'one' ? 1 : index] : 'Lá úp'}`);
  });
}
function select(i: number) {
  if (run) return;
  frame.selected = i;
  frame.tilt = frame.pitch = 0;
  hint();
  schedule();
}
function flip() {
  if (run) return;
  if (scene === 'fan') return changeScene('one');
  const i = frame.selected;
  targets[i] = 1 - targets[i]!;
  select(i);
}
function resize() {
  frame.poses = layout(scene, spreads, stage.clientWidth, stage.clientHeight);
  frame.poses.forEach(({ x, y, w, roll }, i) => {
    const button = hits.children[i] as HTMLButtonElement | undefined;
    if (!button) return;
    button.style.width = `${w}px`;
    button.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${roll}deg)`;
  });
  schedule();
}
function changeScene(next: Scene) {
  stop();
  scene = next;
  if (engine.value === 'old' && scene === 'fan') engine.value = 'dom';
  for (const b of scenes) b.setAttribute('aria-pressed', String(b.value === scene));
  $('title').textContent = labels[scene];
  $('kicker').textContent = { one: 'XVII · The Star', three: 'Quá khứ  ✦  Hiện tại  ✦  Tương lai', fan: 'Hai hàng · 39 lá mỗi hàng', celtic: 'Mười vị trí · Lá chéo 90°' }[scene];
  frame.selected = scene === 'three' ? 1 : 0;
  hits.replaceChildren();
  frame.poses = layout(scene, spreads, stage.clientWidth, stage.clientHeight);
  targets = frame.poses.map((_, i) => Number(scene !== 'fan' && (scene !== 'three' || i === 1)));
  frame.turns = targets.slice();
  frame.poses.forEach((_, i) => {
    const b = document.createElement('button');
    b.onfocus = () => select(i);
    b.onpointerenter = () => select(i);
    b.onclick = () => { select(i); flip(); };
    b.onpointermove = e => {
      if (run || reduced.matches || scene === 'fan') return;
      const box = b.getBoundingClientRect();
      frame.tilt = ((e.clientX - box.left) / box.width - .5) * 28;
      frame.pitch = (.5 - (e.clientY - box.top) / box.height) * 16;
      schedule();
    };
    b.onpointerleave = () => { if (!run) { frame.pitch = frame.tilt = 0; schedule(); } };
    b.onkeydown = e => {
      const act = fanKeyAction(e.key, frame.poses.map((_, j) => j), i);
      if (act?.kind === 'move') {
        e.preventDefault();
        (hits.children[act.to] as HTMLButtonElement).focus();
      }
    };
    hits.append(b);
  });
  resize();
  void mount();
}

async function mount(reason = '') {
  const id = ++generation;
  cancelAnimationFrame(raf);
  raf = 0;
  stop();
  frame.turns = targets.slice();
  view?.dispose();
  view = undefined;
  hits.hidden = engine.value === 'old';
  hint();
  const failed = () => {
    if (id !== generation) return;
    cancelSuite();
    engine.value = 'dom';
    void mount('WebGL gián đoạn · Đã giữ nguyên bài ở chế độ Nhẹ');
  };
  try {
    if (engine.value === 'gpu') {
      const { createView } = await import('./webgl');
      if (id !== generation) return;
      view = createView(stage, scene === 'one' ? [images[1]!] : images, failed);
    } else {
      const { createDom, baseline } = await import('./dom');
      if (id !== generation) return;
      view = engine.value === 'old' ? baseline(stage, spreads.find(s => s.id === scene)!) : createDom(stage, scene === 'one' ? [images[1]!] : images);
    }
    paint(performance.now());
    hint();
    report(reason || `${isTauri() ? 'Tauri' : 'Trình duyệt'} · ${view.stats?.() ?? 'DOM'} · Dữ liệu mẫu`);
    if (automated) requestAnimationFrame(() => { if (id === generation && automated) $('bench').click(); });
  } catch (err) {
    console.error(err);
    if (engine.value === 'gpu') failed();
    else report('Không thể dựng bàn mẫu. Hãy tải lại.');
  }
}

async function start() {
  spreads = isTauri() ? await invoke<Spread[]>('list_spreads') : samples();
  await Promise.all(images.map(image => image.decode()));
  $('table').style.setProperty('--fibre', `url(${fibre.toDataURL()})`);
  for (const b of scenes) b.onclick = () => { cancelSuite(); changeScene(b.value as Scene); };
  $('flip').onclick = flip;
  $('reset').onclick = () => changeScene(scene);
  $('light').onclick = () => {
    frame.warm = !frame.warm;
    $('light').textContent = frame.warm ? '☼ Ánh nến' : '☾ Ánh trăng';
    $('light').setAttribute('aria-pressed', String(frame.warm));
    $('table').classList.toggle('cool', !frame.warm);
    schedule();
  };
  for (const [id, angle] of [['angle', 15], ['edge', 88]] as const) {
    $(id).onclick = () => { frame.tilt = frame.tilt === angle ? 0 : angle; frame.pitch = 0; schedule(); };
  }
  $('loss').onclick = () => view?.lose?.();
  engine.onchange = () => {
    cancelSuite();
    if (engine.value === 'old' && scene === 'fan') changeScene('three');
    else void mount();
  };
  $('bench').onclick = () => {
    if (!view) return;
    if (run) { cancelSuite(); report('Đã dừng đo'); }
    else {
      run = { start: 0, times: [] };
      $('lab').classList.add('running');
      report(`Đang đo ${scene} · ${engine.value} · ${innerWidth}×${innerHeight}`);
    }
    schedule();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && run) { cancelSuite(); report('Đã hủy phép đo khi ẩn cửa sổ'); }
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
    else schedule();
  });
  window.addEventListener('pagehide', () => { cancelAnimationFrame(raf); generation++; view?.dispose(); });
  new ResizeObserver(resize).observe(stage);
  if (automated) nextSample();
  else changeScene('three');
}
void start().catch(e => { report('Không tải được dữ liệu mẫu'); console.error(e); });
