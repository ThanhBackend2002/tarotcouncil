import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useExperience } from '../store/experience';
import { cardImage } from '../lib/cardArt';
import type { Frame, View } from './model';
import { back, fibre } from './artwork';

const backUrl = back.toDataURL();
export const velvet = { backgroundImage: `url(${fibre.toDataURL()})` };
export const backImage = backUrl;

// Same projection for both paths. No independent draw state is held by a renderer.
function lightView(host: HTMLElement): View {
  const faces: HTMLImageElement[] = [];
  const nodes: HTMLDivElement[] = [];
  return {
    addFace(image) { faces.push(image); },
    paint({ poses, turns, selected, tilt, pitch }) {
      while (nodes.length > poses.length) nodes.pop()?.remove();
      poses.forEach(({ x, y, w, roll, layer }, i) => {
        if (!nodes[i]) {
          const node = document.createElement('div');
          node.className = 'tc-paper';
          node.style.backgroundImage = `url(${backUrl})`;
          host.append(node);
          nodes.push(node);
        }
        const el = nodes[i]!;
        const yaw = turns[i]! * 180 + (selected === i ? tilt : 0);
        const up = Math.cos(yaw * Math.PI / 180) < 0;
        if (el.dataset.face !== String(up)) {
          el.dataset.face = String(up);
          el.style.backgroundImage = `url(${up ? faces[i]!.src : backUrl})`;
        }
        el.style.width = `${w}px`;
        el.style.zIndex = String(Math.round(1000 * (layer ?? 0)));
        el.style.transform = `translate(-50%,-50%) translate(${x}px,${y}px) rotate(${roll}deg) rotateX(${selected === i ? -pitch : 0}deg) rotateY(${yaw - (up ? 180 : 0)}deg)`;
      });
    },
    dispose() { host.replaceChildren(); },
  };
}

export interface SceneMotion { frame: Frame; moving: boolean }
interface Props {
  faces: string[];
  project: (now: number) => SceneMotion;
  active: boolean;
}

/** A surface lives for one immutable reading. Only append confirmed fronts. */
export function Surface({ faces, project, active }: Props) {
  const quality = useExperience(s => s.quality);
  const host = useRef<HTMLDivElement>(null);
  const schedule = useRef<() => void>(() => {});
  const latest = useRef({ faces, project });
  const [fallback, setFallback] = useState(false);
  const [badImage, setBadImage] = useState(false);
  useLayoutEffect(() => { latest.current = { faces, project }; schedule.current(); });
  useEffect(() => {
    const element = host.current;
    if (!active || !element) return;
    let cancelled = false;
    let raf = 0;
    let view = lightView(element);
    let gpu = false;
    const images: HTMLImageElement[] = [];
    let loading = false;
    function request() {
      if (!cancelled && !raf && !document.hidden) raf = requestAnimationFrame(paint);
    }
    function fail() {
      if (cancelled) return;
      gpu = false;
      setFallback(true);
      view.dispose();
      view = lightView(element!);
      images.forEach(image => view.addFace!(image));
      request();
    }
    function nextImage() {
      const key = latest.current.faces[images.length];
      if (!key || loading) return;
      loading = true;
      const image = new Image();
      image.src = cardImage(key) ?? '';
      void image.decode().then(() => {
        if (cancelled) return;
        loading = false;
        images.push(image);
        view.addFace!(image);
        request();
      }, () => { if (!cancelled) setBadImage(true); });
    }
    function paint(now: number) {
      raf = 0;
      if (cancelled || document.hidden || !element?.clientWidth || !element.clientHeight) return;
      nextImage();
      const { frame, moving } = latest.current.project(now);
      // Keep backs in place while the corresponding confirmed JPG decodes.
      const turns = frame.turns.map((t, i) => images[i] ? t : 0);
      try { view.paint({ ...frame, turns }); }
      catch (error) { if (gpu) fail(); else throw error; }
      if (moving) request();
    }
    schedule.current = request;
    setFallback(false);
    request();
    const observer = new ResizeObserver(request);
    observer.observe(element);
    document.addEventListener('visibilitychange', request);
    const auto = quality === 'auto';
    const compatible = /Macintosh/.test(navigator.userAgent) && (navigator.hardwareConcurrency || 0) >= 4;
    if (quality !== 'light' && (!auto || compatible)) {
      void import('./webgl').then(({ createView }) => {
        if (cancelled) return;
        view.dispose();
        view = createView(element, images, fail, quality !== 'high');
        gpu = true;
        request();
      }).catch(fail);
    }
    return () => {
      cancelled = true;
      schedule.current = () => {};
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener('visibilitychange', request);
      view.dispose();
    };
  }, [active, quality]);
  return <>
    <div ref={host} className="tc-layer" aria-hidden />
    {(fallback || badImage) && <span role="status" className="absolute top-1 left-2 text-xs text-amber-100">
      {badImage ? 'Không tải được ảnh · Xem tên lá bên dưới' : 'Đã chuyển sang chế độ Nhẹ'}
    </span>}
  </>;
}
