// Ảnh PNG chia sẻ trải bài (plan v5 §2 — "Xuất ảnh"). Mặc định CHỈ có lá + tên vị trí + tên lá.
// Tùy chọn thêm câu hỏi. Không bao giờ có lời AI, ghi chú riêng, khóa hay thông tin provider: hàm dựng
// ảnh chỉ nhận `Spread`, `Draw[]` và (tùy chọn) câu hỏi, nên dữ liệu khác không có đường vào ảnh.
//
// `layoutShare` là hàm thuần (đo chữ qua `measure`) để test; `renderShare` vẽ lên Canvas 2D.

import type { Draw, Reading, Spread } from "./contracts";
import { CARD_ASPECT, cardImage } from "./cardArt";

export const SHARE_WIDTH = 1600;
const MARGIN = 64;
const BOARD_W = 960;
const GAP = 48;
const LEGEND_W = SHARE_WIDTH - MARGIN * 2 - BOARD_W - GAP;
const FOOTER_H = 96;
const HEAD_BASE = 120;
const Q_LINE_H = 46;
export const QUESTION_MAX_LINES = 3;
const SPAN_X = 0.9;
const SPAN_Y = 0.9;
const MAX_CARD_W = 300;

/** Bảng màu cố định của ảnh xuất (Nocturne, plan v5 §3) — ảnh chia sẻ không đổi theo giao diện sáng/tối. */
export const SHARE_COLORS = {
  bg: "#071513",
  table: "#0B2523",
  ivory: "#F7EFDB",
  muted: "#B9B29C",
  brass: "#D9B679",
  badgeText: "#071513",
} as const;

export interface ShareCard {
  position: number;
  label: string;
  name: string;
  nameEn: string;
  reversed: boolean;
  artKey: string;
  /** Tâm lá, toạ độ ảnh (px). */
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** Góc xoay của vị trí (độ), chưa gồm chiều ngược. */
  rotation: number;
}

export interface SharePlan {
  width: number;
  height: number;
  board: { x: number; y: number; w: number; h: number };
  legend: { x: number; y: number; w: number; rowH: number };
  questionLines: string[];
  cards: ShareCard[];
  title: string;
  footer: string;
}

export interface ShareInput {
  spread: Spread;
  draws: readonly Draw[];
  /** `null` = KHÔNG đưa câu hỏi vào ảnh (mặc định). */
  question: string | null;
}

export type Measure = (text: string) => number;

/** Gộp khoảng trắng, bỏ ký tự điều khiển. */
export function cleanText(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

/** Cắt cho vừa `maxWidth`, thêm "…" nếu bị cắt. */
export function fitText(text: string, maxWidth: number, measure: Measure): string {
  if (measure(text) <= maxWidth) return text;
  const chars = [...text];
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(`${chars.slice(0, mid).join("").trimEnd()}…`) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return `${chars.slice(0, lo).join("").trimEnd()}…`;
}

/** Ngắt dòng theo từ; từ dài hơn một dòng được ngắt theo ký tự; dòng cuối có "…" khi vượt `maxLines`. */
export function wrapLines(text: string, maxWidth: number, measure: Measure, maxLines: number): string[] {
  const words = cleanText(text).split(" ").filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  const push = (s: string) => lines.push(s);
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (measure(next) <= maxWidth) {
      cur = next;
      continue;
    }
    if (cur) push(cur);
    cur = word;
    while (measure(cur) > maxWidth && [...cur].length > 1) {
      const chars = [...cur];
      let n = chars.length - 1;
      while (n > 1 && measure(chars.slice(0, n).join("")) > maxWidth) n--;
      push(chars.slice(0, n).join(""));
      cur = chars.slice(n).join("");
    }
  }
  if (cur) push(cur);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = fitText(`${kept[maxLines - 1]} ${lines.slice(maxLines).join(" ")}`, maxWidth, measure);
  return kept;
}

/** Chiều cao bàn: bố cục dọc nhiều lá (Celtic Cross) cần bàn cao hơn. */
export function boardHeight(spread: Spread): number {
  return spread.positions.length > 5 ? 840 : 600;
}

/** Bề rộng lá (px) để các lá không xoay không chạm nhau và lá nằm gọn trong bàn. */
export function shareCardWidth(spread: Spread, boardW: number, boardH: number): number {
  const ps = spread.positions;
  let minDy = 1;
  let minDx = 1;
  for (const a of ps) {
    for (const b of ps) {
      if (a === b || a.rotation || b.rotation) continue;
      if (Math.abs(a.x - b.x) < 0.05) minDy = Math.min(minDy, Math.abs(a.y - b.y));
      if (Math.abs(a.y - b.y) < 0.05) minDx = Math.min(minDx, Math.abs(a.x - b.x));
    }
  }
  const byHeight = minDy * SPAN_Y * boardH * 0.92 * CARD_ASPECT;
  const byWidth = minDx * SPAN_X * boardW * 0.8;
  const byBoard = boardH * 0.8 * CARD_ASPECT;
  return Math.floor(Math.min(MAX_CARD_W, byHeight, byWidth, byBoard));
}

export function layoutShare(input: ShareInput, measure: Measure): SharePlan {
  const { spread, draws } = input;
  const boardH = boardHeight(spread);
  const question = input.question == null ? "" : cleanText(input.question);
  const questionLines = question ? wrapLines(`“${question}”`, SHARE_WIDTH - MARGIN * 2, measure, QUESTION_MAX_LINES) : [];
  const headH = HEAD_BASE + questionLines.length * Q_LINE_H;
  const board = { x: MARGIN, y: headH, w: BOARD_W, h: boardH };
  const w = shareCardWidth(spread, board.w, board.h);
  const h = Math.round(w / CARD_ASPECT);
  const cards: ShareCard[] = [];
  for (const p of spread.positions) {
    const d = draws.find((x) => x.position === p.index);
    if (!d) continue;
    cards.push({
      position: p.index,
      label: p.label_vi,
      name: d.name_vi,
      nameEn: d.name_en,
      reversed: d.reversed,
      artKey: d.art_key,
      cx: Math.round(board.x + ((1 - SPAN_X) / 2 + p.x * SPAN_X) * board.w),
      cy: Math.round(board.y + ((1 - SPAN_Y) / 2 + p.y * SPAN_Y) * board.h),
      w,
      h,
      rotation: p.rotation,
    });
  }
  return {
    width: SHARE_WIDTH,
    height: headH + boardH + FOOTER_H,
    board,
    legend: { x: board.x + board.w + GAP, y: board.y, w: LEGEND_W, rowH: Math.min(84, Math.floor(boardH / Math.max(spread.positions.length, 1))) },
    questionLines,
    cards,
    title: spread.name_vi,
    footer: "TarotCouncil · Chỉ mang tính giải trí và gợi ý suy ngẫm",
  };
}

/** Hộp bao (theo ảnh) của lá sau khi xoay `rotation` độ quanh tâm. */
export function cardBounds(c: Pick<ShareCard, "cx" | "cy" | "w" | "h" | "rotation">): { l: number; t: number; r: number; b: number } {
  const a = (c.rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(a));
  const sin = Math.abs(Math.sin(a));
  const hw = (c.w * cos + c.h * sin) / 2;
  const hh = (c.w * sin + c.h * cos) / 2;
  return { l: c.cx - hw, t: c.cy - hh, r: c.cx + hw, b: c.cy + hh };
}

// ───────────────────────────── Điều kiện và nội dung hiển thị cho người dùng ─────────────────────────────

export interface ShareGate {
  ok: boolean;
  reason?: string;
}

/**
 * Chỉ xuất khi đủ lá đã lộ mặt và lượt không ở trạng thái hỗ trợ. Không đọc gì từ `outputs`/`synthesis`.
 * `inFlight` = còn lá đang bay (chưa lộ).
 */
export function shareGate(reading: Pick<Reading, "status" | "draws">, spread: Spread, inFlight: boolean, supportPhase: boolean): ShareGate {
  if (supportPhase || reading.status === "support") return { ok: false, reason: "Lượt này đang ở chế độ hỗ trợ nên không xuất ảnh." };
  if (reading.draws.length < spread.positions.length) return { ok: false, reason: "Cần bốc đủ lá trước khi xuất ảnh." };
  if (inFlight) return { ok: false, reason: "Đợi lá đáp xuống bàn rồi hãy xuất ảnh." };
  return { ok: true };
}

export interface ShareContents {
  included: string[];
  excluded: string[];
}

/** Danh sách "ảnh có gì / không có gì" hiện ngay cạnh bản xem trước. */
export function shareContents(includeQuestion: boolean): ShareContents {
  return {
    included: ["Các lá và chiều xuôi/ngược", "Tên vị trí và tên lá", ...(includeQuestion ? ["Câu hỏi của bạn"] : [])],
    excluded: [...(includeQuestion ? [] : ["Câu hỏi"]), "Lời hội đồng và tổng kết", "Ghi chú riêng", "API key và cấu hình"],
  };
}

export function shareAlt(plan: SharePlan): string {
  const lines = plan.cards.map((c) => `${c.position + 1}. ${c.label}: ${c.name}${c.reversed ? " (ngược)" : ""}`);
  return `Xem trước ảnh ${plan.title}. ${lines.join("; ")}.`;
}

// ───────────────────────────── Vẽ Canvas ─────────────────────────────

const SERIF = '"Noto Serif", "Iowan Old Style", Georgia, "Times New Roman", serif';
const SANS = '"Be Vietnam Pro", "Inter", "Segoe UI", system-ui, -apple-system, sans-serif';

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error("Không nạp được ảnh lá bài"));
    img.src = url;
  });
}

export function textMeasure(ctx: CanvasRenderingContext2D, font: string): Measure {
  return (text) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  };
}

export const QUESTION_FONT = `italic 34px ${SERIF}`;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Vẽ ảnh đầy đủ lên `canvas` (đã đặt width/height theo `plan`). `images`: art_key → ảnh đã nạp. */
export function renderShare(canvas: HTMLCanvasElement, plan: SharePlan, images: ReadonlyMap<string, CanvasImageSource>): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt không hỗ trợ Canvas 2D");
  const C = SHARE_COLORS;
  canvas.width = plan.width;
  canvas.height = plan.height;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, plan.width, plan.height);

  // Tiêu đề
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = C.brass;
  ctx.font = `600 22px ${SANS}`;
  ctx.fillText("TAROTCOUNCIL", MARGIN, 64);
  ctx.fillStyle = C.ivory;
  ctx.font = `600 40px ${SERIF}`;
  ctx.fillText(fitText(plan.title, plan.width - MARGIN * 2, textMeasure(ctx, ctx.font)), MARGIN, 112);
  if (plan.questionLines.length) {
    ctx.font = QUESTION_FONT;
    ctx.fillStyle = C.muted;
    plan.questionLines.forEach((line, i) => ctx.fillText(line, MARGIN, 112 + 22 + (i + 1) * Q_LINE_H - 14));
  }

  // Mặt bàn
  const b = plan.board;
  roundRect(ctx, b.x, b.y, b.w, b.h, 28);
  const g = ctx.createRadialGradient(b.x + b.w / 2, b.y + b.h / 2, 40, b.x + b.w / 2, b.y + b.h / 2, b.w * 0.62);
  g.addColorStop(0, "#10403B");
  g.addColorStop(1, C.table);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = "rgba(217,182,121,0.45)";
  ctx.lineWidth = 2;
  ctx.stroke();
  roundRect(ctx, b.x + 14, b.y + 14, b.w - 28, b.h - 28, 18);
  ctx.strokeStyle = "rgba(217,182,121,0.18)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Lá bài: lá xoay vẽ sau để nằm trên lá nền (Celtic Cross).
  const ordered = [...plan.cards].sort((a, c) => Number(!!a.rotation) - Number(!!c.rotation));
  for (const card of ordered) {
    const img = images.get(card.artKey);
    ctx.save();
    ctx.translate(card.cx, card.cy);
    ctx.rotate((card.rotation * Math.PI) / 180);
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    roundRect(ctx, -card.w / 2, -card.h / 2, card.w, card.h, card.w * 0.05);
    ctx.fillStyle = "#F4ECD8";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.clip();
    if (img) {
      if (card.reversed) ctx.rotate(Math.PI);
      ctx.drawImage(img, -card.w / 2, -card.h / 2, card.w, card.h);
    }
    ctx.restore();
    ctx.save();
    ctx.translate(card.cx, card.cy);
    ctx.rotate((card.rotation * Math.PI) / 180);
    roundRect(ctx, -card.w / 2, -card.h / 2, card.w, card.h, card.w * 0.05);
    ctx.strokeStyle = "rgba(217,182,121,0.8)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
  // Số vị trí ở góc trên-trái hộp bao của từng lá.
  for (const card of ordered) {
    const bb = cardBounds(card);
    const x = bb.l + 6 + 15;
    const y = bb.t + 6 + 15;
    ctx.beginPath();
    ctx.arc(x, y, 15, 0, Math.PI * 2);
    ctx.fillStyle = C.brass;
    ctx.fill();
    ctx.fillStyle = C.badgeText;
    ctx.font = `700 18px ${SANS}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(card.position + 1), x, y + 1);
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  // Chú giải
  const L = plan.legend;
  const labelFont = `600 22px ${SANS}`;
  const nameFont = `500 26px ${SERIF}`;
  plan.cards.forEach((card, i) => {
    const y = L.y + i * L.rowH;
    ctx.fillStyle = C.brass;
    ctx.font = labelFont;
    ctx.fillText(fitText(`${card.position + 1}. ${card.label}`.toUpperCase(), L.w, textMeasure(ctx, labelFont)), L.x, y + 28);
    ctx.fillStyle = C.ivory;
    ctx.font = nameFont;
    const name = card.reversed ? `${card.name} · ngược` : card.name;
    ctx.fillText(fitText(name, L.w, textMeasure(ctx, nameFont)), L.x, y + 28 + 34);
  });

  // Chân trang
  ctx.fillStyle = C.muted;
  ctx.font = `400 22px ${SANS}`;
  ctx.fillText(plan.footer, MARGIN, plan.height - 40);
}

/** Dựng ảnh PNG (Blob) từ lượt đọc. Chờ font hệ thống sẵn sàng; ảnh lá lấy từ tài sản đã đóng gói (cùng nguồn). */
export async function buildShareImage(input: ShareInput): Promise<{ blob: Blob; plan: SharePlan }> {
  try {
    await document.fonts?.ready;
  } catch {
    // Không có font API: dùng font dự phòng.
  }
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) throw new Error("Trình duyệt không hỗ trợ Canvas 2D");
  const plan = layoutShare(input, textMeasure(probe, QUESTION_FONT));
  const images = new Map<string, CanvasImageSource>();
  await Promise.all(
    [...new Set(plan.cards.map((c) => c.artKey))].map(async (key) => {
      const url = cardImage(key);
      if (!url) throw new Error("Thiếu ảnh lá bài");
      images.set(key, await loadImage(url));
    }),
  );
  const canvas = document.createElement("canvas");
  renderShare(canvas, plan, images);
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Không tạo được ảnh PNG"))), "image/png"));
  return { blob, plan };
}
