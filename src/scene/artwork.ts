// Original, two-way engraving. The same paths drive pigment and the PBR foil mask.
function surface(w: number, h = w) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext('2d')!;
}

function engraving() {
  const c = surface(700, 1200);
  c.translate(350, 600);
  c.fillStyle = c.strokeStyle = '#fff';
  const tau = Math.PI * 2;
  function ring(r: number) {
    c.beginPath(); c.arc(0, 0, r, 0, tau); c.stroke();
  }
  function around(n: number, draw: (index: number) => void) {
    c.save();
    for (let i = 0; i < n; i++) { draw(i); c.rotate(tau / n); }
    c.restore();
  }
  function star(x: number, y: number, size: number) {
    c.save(); c.translate(x, y); c.beginPath();
    around(8, i => c.lineTo(0, i % 2 ? size * .2 : size));
    c.fill(); c.restore();
  }
  c.lineWidth = 3;
  for (const p of [16, 25, 44, 50]) {
    c.beginPath();
    if (typeof c.roundRect === 'function') c.roundRect(-350 + p, -600 + p, 700 - 2 * p, 1200 - 2 * p, Math.max(6, 38 - p));
    else c.rect(-350 + p, -600 + p, 700 - 2 * p, 1200 - 2 * p);
    c.stroke();
  }
  for (let i = -36; i <= 36; i++) {
    for (const sign of [-1, 1]) {
      if (Math.abs(i) <= 20) star(i * 15, sign * 565, 5);
      star(sign * 315, i * 15, 5);
    }
  }
  around(2, () => {
    for (const dir of [-1, 1]) {
      c.save(); c.scale(dir, 1);
      for (const d of [0, 12]) {
        c.beginPath(); c.moveTo(d, -517); c.quadraticCurveTo(270 + d, -353, 283, -20); c.stroke();
      }
      star(232, -481, 38); star(229, -396, 13); star(256, -353, 8);
      for (let i = 0; i < 32; i++) star(42 + (i * 139) % 230, -531 + (i * 73) % 230, 3 + i % 6);
      c.restore();
    }
    star(0, -515, 18); star(0, -298, 14);
    c.save(); c.translate(0, -404); ring(66); ring(58);
    c.beginPath(); c.arc(0, 0, 46, -.43, Math.PI + .43); c.quadraticCurveTo(0, 34, 42, -19); c.fill();
    star(0, -17, 23); c.restore();
  });
  for (const r of [274, 268, 239, 230, 181, 174, 72, 61]) ring(r);
  around(120, i => c.fillRect(-1, 244, 2, i % 5 ? 11 : 21));
  around(16, () => { star(0, 206, 13); c.rotate(Math.PI / 16); star(0, 206, 5); });
  around(8, i => {
    c.beginPath(); c.moveTo(-25, 70); c.lineTo(0, i % 2 ? 130 : 168); c.lineTo(25, 70); c.stroke();
    c.lineTo(0, 72); c.fill(); c.rotate(Math.PI / 8); c.fillRect(-1, 76, 2, 68); star(0, 154, 7);
  });
  star(0, 0, 55); c.rotate(Math.PI / 4); star(0, 0, 34);
  return c.canvas;
}

export const mask = engraving();
const ink = surface(mask.width, mask.height);
ink.drawImage(mask, 0, 0);
ink.globalCompositeOperation = 'source-in';
const gold = ink.createLinearGradient(0, 0, 700, 1200);
['#b98745', '#ffe9a9', '#be8844', '#ffe9a9', '#b98745'].forEach((v, i) => gold.addColorStop(i / 4, v));
ink.fillStyle = gold;
ink.fillRect(0, 0, 700, 1200);
ink.globalCompositeOperation = 'destination-over';
ink.fillStyle = '#103238';
ink.fillRect(0, 0, 700, 1200);
export const back = ink.canvas;

const grain = surface(384);
let seed = 831;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
grain.fillStyle = '#808080';
grain.fillRect(0, 0, 384, 384);
for (let i = 0; i < 84000; i++) {
  grain.fillStyle = random() > .5 ? '#fff5' : '#0005';
  grain.fillRect(random() * 384, random() * 384, 1, 2.4);
}
export const fibre = grain.canvas;
