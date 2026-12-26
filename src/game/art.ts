import type { BossKind, EnemyKind, Job, Species, WeaponId } from './types';
import { TAU, clamp, rgba } from './util';
import { drawStar4, drawStar5 } from './fx';

export const INK = '#0a2230';
export const INK_SOFT = '#12384a';
export const CREAM = '#fff4d6';
export const GOLD = '#ffd76e';
export const CYAN = '#7fe9ff';
export const CORAL = '#ff8f84';
export const PINK = '#ff9bb3';
export const LEAF = '#8be08a';

// ── Small canvas helpers ─────────────────────────────────────────────────────
export function rrPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export function fillRR(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient | CanvasPattern,
  stroke?: string,
  lw = 3,
): void {
  rrPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

export function fillC(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill: string | CanvasGradient | CanvasPattern,
  stroke?: string,
  lw = 3,
): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

export function fillE(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rot: number,
  fill: string | CanvasGradient | CanvasPattern,
  stroke?: string,
  lw = 3,
): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

export function strokeLine(ctx: CanvasRenderingContext2D, pts: [number, number][], color: string, lw: number): void {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
    else ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.stroke();
}

export function drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, alpha = 0.28): void {
  ctx.save();
  ctx.fillStyle = `rgba(2, 12, 22, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function glowCircle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha = 0.5): void {
  if (r <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.55, rgba(color, alpha * 0.35));
  g.addColorStop(1, rgba(color, 0));
  ctx.save();
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: { size?: number; color?: string; stroke?: string; strokeW?: number; align?: CanvasTextAlign; font?: string; alpha?: number; baseline?: CanvasTextBaseline } = {},
): void {
  ctx.save();
  ctx.font = `${opts.font ?? '700'} ${opts.size ?? 18}px "Fredoka", "Nunito", sans-serif`;
  ctx.textAlign = opts.align ?? 'center';
  ctx.textBaseline = opts.baseline ?? 'middle';
  ctx.lineJoin = 'round';
  if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
  const sw = opts.strokeW ?? 4;
  if (sw > 0) {
    ctx.lineWidth = sw;
    ctx.strokeStyle = opts.stroke ?? 'rgba(5,20,30,0.85)';
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = opts.color ?? CREAM;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Friendly rounded eye with highlight. */
export function drawCuteEye(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  lookX = 0,
  lookY = 0,
  opts: { closed?: boolean; angry?: boolean; enemy?: boolean; blink?: boolean } = {},
): void {
  if (opts.closed || opts.blink) {
    ctx.beginPath();
    ctx.arc(x, y - r * 0.1, r, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(2, r * 0.45);
    ctx.lineCap = 'round';
    ctx.stroke();
    return;
  }
  if (opts.enemy) {
    // Glowing golden eye with slit pupil
    fillC(ctx, x, y, r * 1.08, '#ffe38a', INK, Math.max(2, r * 0.38));
    fillE(ctx, x + lookX * r * 0.35, y + lookY * r * 0.35, r * 0.34, r * 0.7, 0, '#3a1b22');
    fillC(ctx, x - r * 0.32, y - r * 0.32, r * 0.24, '#fffdf0');
    if (opts.angry) {
      ctx.beginPath();
      ctx.moveTo(x - r * 1.15, y - r * 1.25);
      ctx.lineTo(x + r * 0.9, y - r * 0.55);
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(2.4, r * 0.5);
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    return;
  }
  fillE(ctx, x, y, r, r * 1.14, 0, '#102532');
  const hx = x - r * 0.32 + lookX * r * 0.2;
  const hy = y - r * 0.38 + lookY * r * 0.2;
  fillC(ctx, hx, hy, r * 0.36, '#fffdf5');
  fillC(ctx, x + r * 0.32 + lookX * r * 0.25, y + r * 0.38 + lookY * r * 0.25, r * 0.18, '#fffdf5');
}

export function drawBlush(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(255, 125, 140, 0.5)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// ── Friendly citizens & player ───────────────────────────────────────────────
export interface CreatureOpts {
  t: number;
  scale?: number;
  lookX?: number;
  lookY?: number;
  walking?: boolean;
  work?: boolean;
  sleep?: boolean;
  isPlayer?: boolean;
  facing?: number; // -1 left, 1 right
  bob?: number;
  hammer?: boolean;
  carry?: boolean;
  blink?: boolean;
  cheer?: boolean;
  shadow?: boolean;
  alpha?: number;
}

export function drawCreature(ctx: CanvasRenderingContext2D, species: Species, x: number, y: number, opts: CreatureOpts): void {
  const s = opts.scale ?? 1;
  const t = opts.t;
  const facing = opts.facing ?? 1;
  const speed = opts.walking ? 11 : 3;
  const bob = Math.sin(t * speed + x * 0.03) * (opts.walking ? 3.2 : 1.4) + (opts.cheer ? -Math.abs(Math.sin(t * 9)) * 6 : 0);
  const squash = opts.walking ? 1 : 1 + Math.sin(t * 2.6 + x * 0.02) * 0.018;
  const lookX = clamp(opts.lookX ?? 0, -1, 1);
  const lookY = clamp(opts.lookY ?? 0, -1, 1);

  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  if (opts.shadow !== false) drawShadow(ctx, x, y + 2 * s, 23 * s, 8.5 * s, 0.3);
  ctx.translate(x, y + bob);
  if (opts.sleep) ctx.rotate(Math.sin(t * 1.4 + x) * 0.03);
  ctx.scale(s * facing, s * squash);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const lw = 3.2;

  switch (species) {
    case 'otter':
      drawOtter(ctx, t, lookX, lookY, !!opts.isPlayer, opts, lw);
      break;
    case 'crab':
      drawCrabFriend(ctx, t, lookX, lookY, opts, lw);
      break;
    case 'puffer':
      drawPufferFriend(ctx, t, lookX, lookY, lw);
      break;
    case 'jelly':
      drawJellyFriend(ctx, t, lookX, lookY, !!opts.isPlayer, lw);
      break;
    case 'bunny':
      drawBunnyFriend(ctx, t, lookX, lookY, lw);
      break;
  }

  if (opts.sleep) {
    drawText(ctx, 'z', 26, -68, { size: 20, color: CREAM, strokeW: 3 });
    drawText(ctx, 'z', 38, -84, { size: 14, color: CREAM, strokeW: 3, alpha: 0.8 });
  }
  ctx.restore();
}

function drawOtter(ctx: CanvasRenderingContext2D, t: number, lookX: number, lookY: number, isPlayer: boolean, opts: CreatureOpts, lw: number): void {
  const fur = isPlayer ? '#c88a5d' : '#d39a6b';
  const furDark = isPlayer ? '#a56b46' : '#b37c54';
  const belly = '#ffe4c2';
  // tail
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-14, -14);
  ctx.bezierCurveTo(-30, -12, -40, -20 + Math.sin(t * 4) * 3, -42, -32 + Math.sin(t * 3.4) * 3);
  ctx.bezierCurveTo(-34, -34, -22, -28, -12, -24);
  ctx.closePath();
  ctx.fillStyle = furDark;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  ctx.restore();

  // feet
  fillE(ctx, -11, -2, 9, 6, 0, furDark, INK, lw);
  fillE(ctx, 11, -2, 9, 6, 0, furDark, INK, lw);

  // cape / cloak for the Tidekeeper
  if (isPlayer) {
    ctx.beginPath();
    ctx.moveTo(-20, -44);
    ctx.bezierCurveTo(-32, -34, -30, -12, -22, -5);
    ctx.quadraticCurveTo(0, 4, 22, -5);
    ctx.bezierCurveTo(30, -12, 32, -34, 20, -44);
    ctx.closePath();
    ctx.fillStyle = '#1e8c95';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-21, -12);
    ctx.quadraticCurveTo(0, -2, 21, -12);
    ctx.strokeStyle = '#7fe9d4';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-12, -40);
    ctx.quadraticCurveTo(0, -30, 12, -40);
    ctx.strokeStyle = '#ffd76e';
    ctx.lineWidth = 3.4;
    ctx.stroke();
    fillC(ctx, 0, -34, 4.2, '#ffd76e', INK, 2.2);
  }

  // body
  fillE(ctx, 0, -22, 17, 22, 0, fur, INK, lw);
  fillE(ctx, 0, -18, 10.5, 14, 0, belly);

  if (!isPlayer) {
    // gardener apron + leaf pin
    ctx.beginPath();
    ctx.moveTo(-12, -24);
    ctx.lineTo(12, -24);
    ctx.lineTo(15, -6);
    ctx.quadraticCurveTo(0, -1, -15, -6);
    ctx.closePath();
    ctx.fillStyle = '#58b98a';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-8, -24);
    ctx.lineTo(-10, -37);
    ctx.moveTo(8, -24);
    ctx.lineTo(10, -37);
    ctx.strokeStyle = '#3f8f6b';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    fillE(ctx, 0, -11, 4, 5, 0, '#ffd76e', INK, 1.8);
  }

  // arms
  fillE(ctx, -18, -28, 6.5, 9, 0.25, fur, INK, lw);
  fillE(ctx, 18, -28, 6.5, 9, -0.25, fur, INK, lw);

  // ears
  fillC(ctx, -16.5, -65, 8.5, fur, INK, lw);
  fillC(ctx, 16.5, -65, 8.5, fur, INK, lw);
  fillC(ctx, -16, -65, 4.2, '#ffb2a8');
  fillC(ctx, 16, -65, 4.2, '#ffb2a8');

  // head
  fillC(ctx, 0, -48, 22.5, fur, INK, lw);
  // muzzle
  fillE(ctx, 0, -41.5, 13.5, 9.8, 0, belly);
  fillE(ctx, 0, -47.5, 4.2, 3.1, 0, '#3b2a32');
  // mouth
  ctx.beginPath();
  ctx.arc(-3.6, -43.2, 3.7, 0.08 * Math.PI, 0.8 * Math.PI);
  ctx.moveTo(6.4, -41.8);
  ctx.arc(3.2, -43.2, 3.5, 0.2 * Math.PI, 0.92 * Math.PI);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.1;
  ctx.stroke();
  if (opts.cheer) {
    fillE(ctx, 0, -39, 4.2, 3.4, 0, '#ff8f9b', INK, 1.8);
  }
  // whiskers
  ctx.strokeStyle = 'rgba(10,34,48,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-13, -42);
  ctx.lineTo(-21, -44);
  ctx.moveTo(-13, -39.5);
  ctx.lineTo(-20, -38);
  ctx.moveTo(13, -42);
  ctx.lineTo(21, -44);
  ctx.moveTo(13, -39.5);
  ctx.lineTo(20, -38);
  ctx.stroke();

  // blush
  drawBlush(ctx, -14.5, -41, 4.4, 2.8);
  drawBlush(ctx, 14.5, -41, 4.4, 2.8);

  // eyes
  drawCuteEye(ctx, -8.5, -51, 4.4, lookX, lookY, { blink: opts.blink });
  drawCuteEye(ctx, 8.5, -51, 4.4, lookX, lookY, { blink: opts.blink });

  // Tidekeeper circlet + pearl
  if (isPlayer) {
    ctx.beginPath();
    ctx.moveTo(-14, -65.5);
    ctx.quadraticCurveTo(0, -72.5, 14, -65.5);
    ctx.strokeStyle = '#ffd76e';
    ctx.lineWidth = 3.6;
    ctx.stroke();
    fillC(ctx, 0, -69.2, 4.6, '#8cecff', INK, 2.2);
    fillC(ctx, -1.3, -70.6, 1.6, '#ffffff');
    // tiny kelp sprig
    ctx.beginPath();
    ctx.moveTo(13, -68);
    ctx.quadraticCurveTo(25, -78, 27, -89);
    ctx.strokeStyle = '#3f9a61';
    ctx.lineWidth = 3;
    ctx.stroke();
    fillE(ctx, 25, -82, 5, 3, -0.7, LEAF, INK, 2);
  } else {
    // little leaf tuck on ear
    fillE(ctx, 19, -71, 6, 3.3, -0.65, LEAF, INK, 2.2);
  }
}

function drawCrabFriend(ctx: CanvasRenderingContext2D, t: number, lookX: number, lookY: number, opts: CreatureOpts, lw: number): void {
  const red = '#ff8a6e';
  const redDark = '#dd6255';
  const wave = Math.sin(t * 4 + 0.5) * 1.5;
  // legs
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const lx = side * (14 + i * 5);
      const ly = -18 + i * 2;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.quadraticCurveTo(side * (27 + i * 4), ly + 2, side * (29 + i * 4), -3 + i * 2);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = redDark;
  ctx.lineWidth = 3.2;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const lx = side * (14 + i * 5);
      const ly = -18 + i * 2;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.quadraticCurveTo(side * (27 + i * 4), ly + 2, side * (29 + i * 4), -3 + i * 2);
      ctx.stroke();
    }
  }
  // claw arms + pincers
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 31, -32 + wave * side * 0.4);
    ctx.rotate(side * (0.25 + Math.sin(t * 3 + side) * 0.08 + (opts.hammer ? Math.sin(t * 12) * 0.5 : 0)));
    // arm
    fillE(ctx, -side * 6, 6, 8, 6, side * 0.5, redDark, INK, lw);
    // pincer: big rounded claw with notch
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0.35 * Math.PI, 2.35 * Math.PI);
    ctx.lineTo(side * 15, 2);
    ctx.lineTo(side * 6, 0);
    ctx.lineTo(side * 15, -4);
    ctx.closePath();
    ctx.fillStyle = red;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    fillE(ctx, -side * 3, -4, 4.5, 2.6, 0, '#ffd0c2', undefined, 0);
    ctx.restore();
  }
  // body shell
  fillE(ctx, 0, -34, 24, 21, 0, red, INK, lw);
  fillE(ctx, 0, -29, 14, 10, 0, '#ffe1c6');
  // shell markings
  ctx.beginPath();
  ctx.arc(0, -43, 10, 1.15 * Math.PI, 1.85 * Math.PI);
  ctx.strokeStyle = '#ffb39c';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  // eye stalks
  for (const side of [-1, 1]) {
    const ex = side * 10;
    const ey = -62 + Math.sin(t * 2.2 + side) * 1.3;
    ctx.beginPath();
    ctx.moveTo(side * 8, -48);
    ctx.quadraticCurveTo(side * 12, -56, ex, ey + 4);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6.5;
    ctx.stroke();
    ctx.strokeStyle = redDark;
    ctx.lineWidth = 3.4;
    ctx.stroke();
    fillC(ctx, ex, ey, 7.6, '#fff4e3', INK, lw);
    drawCuteEye(ctx, ex, ey, 4, lookX, lookY, { blink: opts.blink });
  }
  // blush + smile
  drawBlush(ctx, -14, -34, 4.2, 2.6);
  drawBlush(ctx, 14, -34, 4.2, 2.6);
  ctx.beginPath();
  ctx.arc(0, -35, 4.2, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // leaf hat / apron if worker? small leaf hat
  fillE(ctx, -3, -51, 9, 4.3, -0.25, LEAF, INK, 2.2);
  fillE(ctx, -2, -53, 3, 2, -0.25, '#c8f39b');
  if (opts.hammer) {
    // tiny hammer in right claw
    ctx.save();
    ctx.translate(33, -40);
    ctx.rotate(Math.sin(t * 12) * 0.6 - 0.4);
    fillRR(ctx, -2, -15, 4.4, 24, 2, '#a96538', INK, 2);
    fillRR(ctx, -10, -21, 20, 10, 3.5, GOLD, INK, 2.2);
    ctx.restore();
  }
}

function drawPufferFriend(ctx: CanvasRenderingContext2D, t: number, lookX: number, lookY: number, lw: number): void {
  const body = '#ffc15e';
  const fin = '#ff8c6f';
  const bob = Math.sin(t * 2.4) * 1.6;
  ctx.save();
  ctx.translate(0, -8 + bob);
  // tail
  ctx.beginPath();
  ctx.moveTo(-22, -2);
  ctx.lineTo(-37, -11);
  ctx.quadraticCurveTo(-33, 0, -38, 11);
  ctx.closePath();
  ctx.fillStyle = fin;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // spikes around rim
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.15;
    const r0 = 23;
    const r1 = 31 + Math.sin(t * 2 + i) * 1.2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - 0.11) * r0, Math.sin(a - 0.11) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.lineTo(Math.cos(a + 0.11) * r0, Math.sin(a + 0.11) * r0);
    ctx.closePath();
    ctx.fillStyle = '#ff9f52';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }
  // side fins
  fillE(ctx, -25, 6, 9, 6, 0.4, fin, INK, lw);
  fillE(ctx, 25, 6, 9, 6, -0.4, fin, INK, lw);
  // body
  fillC(ctx, 0, 0, 25, body, INK, lw);
  fillE(ctx, 0, 8, 14, 12, 0, '#fff0c4');
  // back spots
  fillC(ctx, -9, -15, 3.3, '#ff9f52');
  fillC(ctx, 2, -18, 2.5, '#ff9f52');
  fillC(ctx, 11, -13, 2.2, '#ff9f52');
  // forge apron
  ctx.beginPath();
  ctx.moveTo(-11, 6);
  ctx.lineTo(11, 6);
  ctx.lineTo(9, 22);
  ctx.quadraticCurveTo(0, 25, -9, 22);
  ctx.closePath();
  ctx.fillStyle = '#7c5a4b';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  fillRR(ctx, -4, 11, 8, 7, 2, '#ffd76e', INK, 1.8);
  // eyes + blush + mouth
  drawBlush(ctx, -14, 4, 4.2, 2.6);
  drawBlush(ctx, 14, 4, 4.2, 2.6);
  drawCuteEye(ctx, -8, -4, 4.5, lookX, lookY);
  drawCuteEye(ctx, 8, -4, 4.5, lookX, lookY);
  fillE(ctx, 0, 6.5, 3.8, 2.6, 0, '#8c4a34', INK, 2);
  ctx.beginPath();
  ctx.arc(0, 8.5, 4, 0.12 * Math.PI, 0.88 * Math.PI);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawJellyFriend(ctx: CanvasRenderingContext2D, t: number, lookX: number, lookY: number, isHero?: boolean, lw = 3): void {
  const bob = Math.sin(t * 2) * 2.5;
  ctx.save();
  ctx.translate(0, bob);
  // glow
  glowCircle(ctx, 0, -34, 52, '#b49cff', 0.35);
  // tentacles
  const cols = ['#b59cff', '#8ad9ff', '#d7b5ff', '#8ad9ff'];
  for (let i = 0; i < 4; i++) {
    const bx = -14 + i * 9.3;
    ctx.beginPath();
    ctx.moveTo(bx, -22);
    ctx.bezierCurveTo(bx + Math.sin(t * 2.6 + i) * 6, -12, bx - Math.sin(t * 2.2 + i * 1.3) * 7, -4, bx + Math.sin(t * 2 + i) * 4, 2);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.stroke();
  }
  for (let i = 0; i < 4; i++) {
    const bx = -14 + i * 9.3;
    ctx.beginPath();
    ctx.moveTo(bx, -22);
    ctx.bezierCurveTo(bx + Math.sin(t * 2.6 + i) * 6, -12, bx - Math.sin(t * 2.2 + i * 1.3) * 7, -4, bx + Math.sin(t * 2 + i) * 4, 2);
    ctx.strokeStyle = cols[i];
    ctx.lineWidth = 3.6;
    ctx.stroke();
  }
  // bell / dome
  ctx.beginPath();
  ctx.moveTo(-25, -24);
  ctx.bezierCurveTo(-27, -55, -15, -67, 0, -67);
  ctx.bezierCurveTo(15, -67, 27, -55, 25, -24);
  ctx.quadraticCurveTo(19, -17, 12.5, -23);
  ctx.quadraticCurveTo(6.3, -16, 0, -23);
  ctx.quadraticCurveTo(-6.3, -16, -12.5, -23);
  ctx.quadraticCurveTo(-19, -17, -25, -24);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -68, 0, -18);
  g.addColorStop(0, '#d9c8ff');
  g.addColorStop(0.6, '#a58cff');
  g.addColorStop(1, '#7c9bff');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // inner glow core
  glowCircle(ctx, 0, -46, 24, '#ffe9a8', 0.45);
  fillE(ctx, -13, -53, 6, 9, -0.5, 'rgba(255,255,255,0.32)');
  // eyes
  drawBlush(ctx, -15, -36, 4.2, 2.6);
  drawBlush(ctx, 15, -36, 4.2, 2.6);
  drawCuteEye(ctx, -8.5, -44, 4.4, lookX, lookY);
  drawCuteEye(ctx, 8.5, -44, 4.4, lookX, lookY);
  ctx.beginPath();
  ctx.arc(0, -38.5, 3.6, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.1;
  ctx.stroke();
  // little star charm
  ctx.save();
  ctx.translate(17, -68 + Math.sin(t * 3) * 2);
  drawStar4(ctx, 0, 0, 7.5, 3.2);
  ctx.fillStyle = '#ffe08a';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  if (isHero) {
    fillC(ctx, 0, -68, 4, '#ffe08a', INK, 2);
  }
  ctx.restore();
}

function drawBunnyFriend(ctx: CanvasRenderingContext2D, t: number, lookX: number, lookY: number, lw: number): void {
  const body = '#fff2e4';
  const pink = '#ffb4c4';
  const bob = Math.sin(t * 2.6) * 2;
  ctx.save();
  ctx.translate(0, bob);
  glowCircle(ctx, 0, -34, 50, '#ffe08a', 0.28);
  // celestial cape
  ctx.beginPath();
  ctx.moveTo(-16, -32);
  ctx.quadraticCurveTo(-34, -22, -29, -4);
  ctx.quadraticCurveTo(-12, 3, 0, -3);
  ctx.quadraticCurveTo(12, 3, 29, -4);
  ctx.quadraticCurveTo(34, -22, 16, -32);
  ctx.closePath();
  ctx.fillStyle = '#33439a';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // cape stars
  for (const [sx, sy, sr] of [
    [-20, -18, 3.2],
    [20, -16, 3.2],
    [-12, -8, 2.4],
    [13, -7, 2.4],
  ] as const) {
    drawStar4(ctx, sx, sy, sr, sr * 0.42);
    ctx.fillStyle = '#ffe08a';
    ctx.fill();
  }
  // body
  fillE(ctx, 0, -20, 17, 19, 0, body, INK, lw);
  fillE(ctx, 0, -15, 10, 11, 0, '#ffe1e2');
  // fluffy tail
  fillC(ctx, -19, -15, 8, '#fff8ef', INK, lw);
  // ears / rhinophores
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 10, -60);
    ctx.rotate(side * 0.24 + Math.sin(t * 3 + side) * 0.06);
    ctx.beginPath();
    ctx.moveTo(-5.5, 4);
    ctx.bezierCurveTo(-8, -16, -3, -34, 3, -34);
    ctx.bezierCurveTo(9, -34, 9, -14, 5.5, 4);
    ctx.closePath();
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    fillE(ctx, 1, -13, 2.3, 9, 0, pink);
    fillC(ctx, 3.2, -32.5, 4.2, '#ffe08a', INK, 2);
    ctx.restore();
  }
  // head
  fillC(ctx, 0, -46, 20.5, body, INK, lw);
  // fluffy bangs
  ctx.beginPath();
  ctx.arc(0, -58, 12, 0.2 * Math.PI, 0.8 * Math.PI);
  ctx.strokeStyle = '#ffd2cb';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  drawBlush(ctx, -13.5, -40, 4.4, 2.8);
  drawBlush(ctx, 13.5, -40, 4.4, 2.8);
  drawCuteEye(ctx, -8, -48, 4.4, lookX, lookY);
  drawCuteEye(ctx, 8, -48, 4.4, lookX, lookY);
  ctx.beginPath();
  ctx.arc(0, -42.5, 3.8, 0.12 * Math.PI, 0.88 * Math.PI);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.1;
  ctx.stroke();
  // floating star halo
  ctx.save();
  ctx.translate(0, -82 + Math.sin(t * 4) * 2.5);
  drawStar5(ctx, 0, 0, 8.5, 4);
  ctx.fillStyle = '#ffe08a';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

// ── Jobs badge drawn over citizens ────────────────────────────────────────────
export function drawJobBadge(ctx: CanvasRenderingContext2D, job: Job, x: number, y: number, t: number, working = false): void {
  if (job === 'idle' && !working) return;
  const colors: Record<Job, string> = {
    idle: '#c8bfe8',
    farm: '#8be08a',
    lumber: '#f0b46a',
    mine: '#ff9184',
    build: '#ffd76e',
    guard: '#7fe9ff',
  };
  const bob = Math.sin(t * 3 + x * 0.02) * 1.6;
  ctx.save();
  ctx.translate(x, y + bob);
  fillC(ctx, 0, 0, 14, 'rgba(7,28,40,0.9)', 'rgba(255,244,214,0.5)', 2);
  fillC(ctx, 0, 0, 11, colors[job]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (job) {
    case 'farm':
      ctx.beginPath();
      ctx.moveTo(0, 5);
      ctx.lineTo(0, -2);
      ctx.stroke();
      fillE(ctx, -3.6, -3, 4, 2.4, -0.6, '#2f7f4f');
      fillE(ctx, 3.6, -4.5, 4, 2.4, 0.6, '#2f7f4f');
      break;
    case 'lumber':
      ctx.beginPath();
      ctx.moveTo(-4, 5);
      ctx.lineTo(3, -4);
      ctx.stroke();
      fillE(ctx, 3.5, -4.5, 4.2, 2.8, 0.7, '#6b4530');
      break;
    case 'mine':
      ctx.beginPath();
      ctx.moveTo(-4, 5);
      ctx.lineTo(2.5, -3.5);
      ctx.moveTo(-1, -3.4);
      ctx.quadraticCurveTo(3, -6.5, 6, -4);
      ctx.stroke();
      break;
    case 'build':
      ctx.beginPath();
      ctx.moveTo(-4, 5);
      ctx.lineTo(2, -2);
      ctx.stroke();
      fillRR(ctx, -1.5, -6, 8, 4.4, 1.6, '#a96538', INK, 1.6);
      break;
    case 'guard':
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 6);
      ctx.moveTo(-4, 2.5);
      ctx.lineTo(4, 2.5);
      ctx.stroke();
      break;
    default:
      break;
  }
  ctx.restore();
}

// ── Held weapon (drawn near the player's hand, rotated by aim) ───────────────
export function drawHeldWeapon(ctx: CanvasRenderingContext2D, id: WeaponId, x: number, y: number, angle: number, scale = 1, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.4;
  switch (id) {
    case 'tideblade': {
      // hilt
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(6, 0);
      ctx.stroke();
      fillRR(ctx, 5, -5, 6, 10, 2.4, GOLD, INK, 2.4);
      // blade
      ctx.beginPath();
      ctx.moveTo(10, -6);
      ctx.quadraticCurveTo(34, -12, 52, -2);
      ctx.quadraticCurveTo(34, 5, 10, 6);
      ctx.closePath();
      ctx.fillStyle = '#9ceeff';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(16, -2.5);
      ctx.quadraticCurveTo(32, -5, 44, -2.5);
      ctx.strokeStyle = '#f2fdff';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      break;
    }
    case 'kelpReaver': {
      // long handle
      ctx.beginPath();
      ctx.moveTo(-18, 0);
      ctx.lineTo(46, 0);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = '#b67645';
      ctx.lineWidth = 3.4;
      ctx.stroke();
      // curved leaf blade
      ctx.beginPath();
      ctx.moveTo(34, -2);
      ctx.quadraticCurveTo(54, -28, 78, -24);
      ctx.quadraticCurveTo(64, -4, 54, 8);
      ctx.quadraticCurveTo(44, 8, 34, 2);
      ctx.closePath();
      ctx.fillStyle = '#8be08a';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(48, -6);
      ctx.quadraticCurveTo(60, -17, 70, -20);
      ctx.strokeStyle = '#d9ffbe';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      fillC(ctx, 38, 0, 4.4, GOLD, INK, 2.2);
      break;
    }
    case 'coralCrusher': {
      // handle
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(42, 0);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.strokeStyle = '#b67645';
      ctx.lineWidth = 4.8;
      ctx.stroke();
      // huge coral stone head
      fillRR(ctx, 30, -22, 38, 44, 11, '#ff9184', INK, 3.4);
      fillRR(ctx, 34, -18, 12, 36, 5, '#ffc0ae', undefined, 0);
      fillRR(ctx, 42, -10, 6, 20, 3, '#d96b65', undefined, 0);
      ctx.beginPath();
      ctx.moveTo(48, 0);
      ctx.lineTo(56, 0);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 4;
      ctx.stroke();
      fillC(ctx, 26, 0, 5.4, GOLD, INK, 2.4);
      break;
    }
    case 'tidecallerTrident': {
      // shaft
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.lineTo(46, 0);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = '#b67645';
      ctx.lineWidth = 3.4;
      ctx.stroke();
      // trident head
      ctx.beginPath();
      ctx.moveTo(46, 0);
      ctx.lineTo(74, 0);
      ctx.moveTo(50, -13);
      ctx.quadraticCurveTo(55, -10, 58, -3);
      ctx.lineTo(58, -16);
      ctx.moveTo(50, 13);
      ctx.quadraticCurveTo(55, 10, 58, 3);
      ctx.lineTo(58, 16);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = '#8cecff';
      ctx.lineWidth = 3.6;
      ctx.stroke();
      fillC(ctx, 48, 0, 4.8, GOLD, INK, 2.2);
      ctx.beginPath();
      ctx.moveTo(25, -4);
      ctx.lineTo(33, 0);
      ctx.lineTo(25, 4);
      ctx.strokeStyle = CYAN;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      break;
    }
    case 'dawnbreaker': {
      // handle
      ctx.beginPath();
      ctx.moveTo(-16, 0);
      ctx.lineTo(12, 0);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = '#b67645';
      ctx.lineWidth = 4;
      ctx.stroke();
      // sun guard
      fillC(ctx, 14, 0, 8, GOLD, INK, 3);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        ctx.moveTo(14 + Math.cos(a) * 8, Math.sin(a) * 8);
        ctx.lineTo(14 + Math.cos(a) * 14, Math.sin(a) * 14);
      }
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 3.4;
      ctx.stroke();
      // broad glowing blade
      ctx.beginPath();
      ctx.moveTo(20, -9);
      ctx.lineTo(62, -11);
      ctx.lineTo(76, 0);
      ctx.lineTo(62, 11);
      ctx.lineTo(20, 9);
      ctx.closePath();
      ctx.fillStyle = '#ffe08a';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.4;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(26, -2.5);
      ctx.lineTo(64, -2.5);
      ctx.strokeStyle = '#fffbe8';
      ctx.lineWidth = 3;
      ctx.stroke();
      fillC(ctx, 14, 0, 3.4, '#7fe9ff', INK, 1.8);
      break;
    }
  }
  ctx.restore();
}

// ── Enemy art ────────────────────────────────────────────────────────────────
export interface EnemyDrawOpts {
  t: number;
  angle?: number;
  inflate?: number; // 0..1
  roll?: number;
  flash?: number; // 0..1
  charge?: number; // 0..1
  mouth?: number; // 0..1
  spawn?: number; // 0..1
  elite?: boolean;
  alpha?: number;
}

export function drawEnemy(ctx: CanvasRenderingContext2D, kind: EnemyKind, x: number, y: number, opts: EnemyDrawOpts): void {
  const t = opts.t;
  const spawn = opts.spawn ?? 1;
  ctx.save();
  ctx.globalAlpha = (opts.alpha ?? 1) * clamp(spawn, 0, 1);
  if (spawn < 1) {
    // bubbly arrival portal
    glowCircle(ctx, x, y, 46, '#9ff4ff', 0.45 * (1 - spawn) + 0.2);
    ctx.strokeStyle = rgba('#bff6ff', 0.7);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 26 + (1 - spawn) * 20, 0, TAU);
    ctx.stroke();
  }
  ctx.translate(x, y);
  if (spawn < 1) ctx.scale(0.8 + spawn * 0.2, 0.8 + spawn * 0.2);
  switch (kind) {
    case 'crab':
      drawEnemyCrab(ctx, t, opts);
      break;
    case 'puffer':
      drawEnemyPuffer(ctx, t, opts);
      break;
    case 'jelly':
      drawEnemyJelly(ctx, t, opts);
      break;
    case 'urchin':
      drawEnemyUrchin(ctx, t, opts);
      break;
    case 'eel':
      drawEnemyEel(ctx, t, opts);
      break;
    case 'angler':
      drawEnemyAngler(ctx, t, opts);
      break;
  }
  if (opts.elite) {
    // little crown of thorns
    ctx.save();
    ctx.translate(0, -58);
    ctx.fillStyle = GOLD;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-15, 8);
    ctx.lineTo(-17, -8);
    ctx.lineTo(-7, 0);
    ctx.lineTo(0, -12);
    ctx.lineTo(7, 0);
    ctx.lineTo(17, -8);
    ctx.lineTo(15, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  if (opts.flash && opts.flash > 0) {
    ctx.globalAlpha = clamp(opts.flash * 1.2, 0, 0.75) * (opts.alpha ?? 1);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, 0, 30, 28, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawEnemyCrab(ctx: CanvasRenderingContext2D, t: number, opts: EnemyDrawOpts): void {
  const charge = opts.charge ?? 0;
  const lw = 3.4;
  drawShadow(ctx, 0, 28, 27, 8, 0.3);
  if (charge > 0.05) glowCircle(ctx, 0, 0, 54, '#ffb36b', 0.36 * charge);
  ctx.save();
  ctx.scale(1 + charge * 0.1, 1 - charge * 0.06);
  // legs
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const lx = side * (16 + i * 4.5);
      const ly = 12 + i * 2;
      const off = charge * 7 * side;
      ctx.beginPath();
      ctx.moveTo(lx, ly - 4);
      ctx.quadraticCurveTo(side * (30 + i * 4) + off, ly, side * (34 + i * 3) + off, ly + 13);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = '#d95e55';
      ctx.lineWidth = 3.6;
      ctx.stroke();
    }
  }
  // claws
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * (35 + charge * 8), 2 - charge * 12);
    ctx.rotate(side * (-0.25 - charge * 0.55));
    fillE(ctx, -side * 5, 4, 9, 7, side * 0.4, '#d95e55', INK, lw);
    // pincer open
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0.35 * Math.PI, 2.35 * Math.PI);
    ctx.lineTo(side * 18, 3);
    ctx.lineTo(side * 6, 1);
    ctx.lineTo(side * 18, -5);
    ctx.closePath();
    ctx.fillStyle = '#ff806b';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 5, -5);
    ctx.lineTo(side * 13, -8);
    ctx.strokeStyle = '#ffd0c2';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }
  // shell body
  fillE(ctx, 0, 6, 28, 24, 0, '#ff7a63', INK, lw);
  fillE(ctx, 0, 12, 16, 10, 0, '#ffd5bd');
  // shell spikes
  for (let i = 0; i < 5; i++) {
    const a = Math.PI + 0.35 + i * 0.6;
    const px = Math.cos(a) * 27;
    const py = 6 + Math.sin(a) * 22;
    ctx.beginPath();
    ctx.moveTo(px - 5, py + 3);
    ctx.lineTo(px + Math.cos(a) * 10, py + Math.sin(a) * 10);
    ctx.lineTo(px + 5, py - 1);
    ctx.closePath();
    ctx.fillStyle = '#ffb46b';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  // eye stalks
  for (const side of [-1, 1]) {
    const ex = side * 12;
    const ey = -25 - charge * 5;
    ctx.beginPath();
    ctx.moveTo(side * 9, -10);
    ctx.quadraticCurveTo(side * 14, -18, ex, ey + 5);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7.4;
    ctx.stroke();
    ctx.strokeStyle = '#d95e55';
    ctx.lineWidth = 3.8;
    ctx.stroke();
    fillC(ctx, ex, ey, 8.8, '#fff1d6', INK, lw);
    drawCuteEye(ctx, ex, ey, 4.6, (opts.angle ? Math.cos(opts.angle) : 0) * 0.6, 0.25, { enemy: true, angry: true });
  }
  // angry little mouth
  ctx.beginPath();
  ctx.arc(0, 17, 6, 1.1 * Math.PI, 1.9 * Math.PI);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  // tiny tusks
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(-7, 17);
  ctx.lineTo(-4, 24);
  ctx.lineTo(-2, 17.5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(7, 17);
  ctx.lineTo(4, 24);
  ctx.lineTo(2, 17.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawEnemyPuffer(ctx: CanvasRenderingContext2D, t: number, opts: EnemyDrawOpts): void {
  const inflate = opts.inflate ?? 0;
  const charge = opts.charge ?? 0;
  const lw = 3.4;
  drawShadow(ctx, 0, 34, 26 + inflate * 5, 8, 0.3);
  ctx.translate(0, Math.sin(t * 2.8) * 2.5);
  const sc = 1 + inflate * 0.24;
  ctx.scale(sc, sc);
  if (charge > 0.05) glowCircle(ctx, 0, 0, 56, '#ffb04d', 0.35 * charge);
  // tail
  ctx.beginPath();
  ctx.moveTo(-23, 2);
  ctx.lineTo(-42, -10);
  ctx.quadraticCurveTo(-37, 2, -43, 14);
  ctx.closePath();
  ctx.fillStyle = '#ff866d';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // spikes
  const count = 14;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + 0.1;
    const r0 = 25;
    const r1 = 34 + inflate * 8;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - 0.1) * r0, Math.sin(a - 0.1) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.lineTo(Math.cos(a + 0.1) * r0, Math.sin(a + 0.1) * r0);
    ctx.closePath();
    ctx.fillStyle = '#ff9b52';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.stroke();
  }
  // fins
  fillE(ctx, -27, 8, 10, 7, 0.4, '#ff866d', INK, lw);
  fillE(ctx, 27, 8, 10, 7, -0.4, '#ff866d', INK, lw);
  // body
  const g = ctx.createRadialGradient(-8, -10, 4, 0, 0, 30);
  g.addColorStop(0, '#ffe19a');
  g.addColorStop(0.55, '#ffb65c');
  g.addColorStop(1, '#ff8a57');
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, TAU);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // belly highlight
  fillE(ctx, 0, 10, 15, 11, 0, 'rgba(255,243,204,0.75)');
  // angry eyes
  drawCuteEye(ctx, -9, -4, 5.2, 0.1, 0.2, { enemy: true, angry: true });
  drawCuteEye(ctx, 9, -4, 5.2, -0.1, 0.2, { enemy: true, angry: true });
  // mouth: pouty with fangs
  ctx.beginPath();
  ctx.moveTo(-7, 9);
  ctx.quadraticCurveTo(0, 4.5 + inflate * 2, 7, 9);
  ctx.quadraticCurveTo(0, 15, -7, 9);
  ctx.closePath();
  ctx.fillStyle = '#702f38';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(-4.5, 7.4);
  ctx.lineTo(-2.6, 11);
  ctx.lineTo(-1, 7.8);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4.5, 7.4);
  ctx.lineTo(2.6, 11);
  ctx.lineTo(1, 7.8);
  ctx.closePath();
  ctx.fill();
}

function drawEnemyJelly(ctx: CanvasRenderingContext2D, t: number, opts: EnemyDrawOpts): void {
  const charge = opts.charge ?? 0;
  const lw = 3.4;
  drawShadow(ctx, 0, 34, 24, 7.5, 0.25);
  const bob = Math.sin(t * 2.2 + 1) * 3;
  ctx.translate(0, bob);
  glowCircle(ctx, 0, -2, 50 + charge * 22, '#ff7fd0', 0.25 + charge * 0.35);
  // tentacles
  for (let i = 0; i < 5; i++) {
    const bx = -17 + i * 8.5;
    const amp = 6 + charge * 4;
    ctx.beginPath();
    ctx.moveTo(bx, 12);
    ctx.bezierCurveTo(bx + Math.sin(t * 3 + i) * amp, 22, bx - Math.sin(t * 2.6 + i * 1.2) * amp, 29, bx + Math.sin(t * 2.4 + i) * amp * 0.7, 38);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const bx = -17 + i * 8.5;
    const amp = 6 + charge * 4;
    ctx.beginPath();
    ctx.moveTo(bx, 12);
    ctx.bezierCurveTo(bx + Math.sin(t * 3 + i) * amp, 22, bx - Math.sin(t * 2.6 + i * 1.2) * amp, 29, bx + Math.sin(t * 2.4 + i) * amp * 0.7, 38);
    ctx.strokeStyle = i % 2 === 0 ? '#ff8bd8' : '#b37fff';
    ctx.lineWidth = 3.8;
    ctx.stroke();
  }
  // bell
  ctx.beginPath();
  ctx.moveTo(-27, 8);
  ctx.bezierCurveTo(-29, -26, -16, -38, 0, -38);
  ctx.bezierCurveTo(16, -38, 29, -26, 27, 8);
  ctx.quadraticCurveTo(20, 15, 13.5, 9);
  ctx.quadraticCurveTo(6.8, 16, 0, 9);
  ctx.quadraticCurveTo(-6.8, 16, -13.5, 9);
  ctx.quadraticCurveTo(-20, 15, -27, 8);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -40, 0, 12);
  g.addColorStop(0, '#f3c2ff');
  g.addColorStop(0.55, '#d279f2');
  g.addColorStop(1, '#8e5cff');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  fillE(ctx, -14, -22, 6, 9, -0.45, 'rgba(255,255,255,0.35)');
  // eyes
  drawCuteEye(ctx, -9, -8, 5, 0.1, 0.25, { enemy: true, angry: true });
  drawCuteEye(ctx, 9, -8, 5, -0.1, 0.25, { enemy: true, angry: true });
  // mouth
  ctx.beginPath();
  ctx.moveTo(-5.5, 4);
  ctx.quadraticCurveTo(0, 0.5, 5.5, 4);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // charge sparks
  if (charge > 0.3) {
    ctx.strokeStyle = rgba('#fff3c4', 0.8);
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const a = t * 8 + i * 2.1;
      const r = 32 + i * 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.lineTo(Math.cos(a + 0.3) * (r + 6), Math.sin(a + 0.3) * (r + 6));
      ctx.stroke();
    }
  }
}

function drawEnemyUrchin(ctx: CanvasRenderingContext2D, t: number, opts: EnemyDrawOpts): void {
  const charge = opts.charge ?? 0;
  const roll = opts.roll ?? 0;
  const lw = 3.4;
  drawShadow(ctx, 0, 26, 24, 8, 0.3);
  if (charge > 0.05) glowCircle(ctx, 0, 0, 52, '#b78bff', 0.35 * charge);
  ctx.save();
  ctx.translate(0, Math.sin(t * 3) * 1.5);
  // rotating spikes
  ctx.save();
  ctx.rotate(roll);
  const spikes = 16;
  for (let i = 0; i < spikes; i++) {
    const a = (i / spikes) * TAU;
    const long = i % 2 === 0;
    const r0 = 19;
    const r1 = long ? 34 : 28;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - 0.13) * r0, Math.sin(a - 0.13) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.lineTo(Math.cos(a + 0.13) * r0, Math.sin(a + 0.13) * r0);
    ctx.closePath();
    ctx.fillStyle = long ? '#a375ea' : '#7d55c4';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.stroke();
  }
  ctx.restore();
  // body
  const g = ctx.createRadialGradient(-7, -7, 3, 0, 0, 25);
  g.addColorStop(0, '#7d5cc0');
  g.addColorStop(0.65, '#583b9a');
  g.addColorStop(1, '#3a2473');
  ctx.beginPath();
  ctx.arc(0, 0, 21, 0, TAU);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  fillE(ctx, -9, -9, 6, 3.5, -0.5, 'rgba(255,255,255,0.26)');
  // eyes
  drawCuteEye(ctx, -7.5, -2, 5, 0.2, 0.3, { enemy: true, angry: true });
  drawCuteEye(ctx, 7.5, -2, 5, -0.2, 0.3, { enemy: true, angry: true });
  // grumpy mouth
  ctx.beginPath();
  ctx.moveTo(-5, 10);
  ctx.quadraticCurveTo(0, 6.5, 5, 10);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawEnemyEel(ctx: CanvasRenderingContext2D, t: number, opts: EnemyDrawOpts): void {
  const angle = opts.angle ?? 0;
  const charge = opts.charge ?? 0;
  const lw = 3.4;
  const sc = 1 + charge * 0.1;
  // shadow around head
  drawShadow(ctx, Math.cos(angle) * 14, Math.sin(angle) * 10 + 26, 34, 9, 0.25);
  if (charge > 0.05) glowCircle(ctx, 0, 0, 56, '#6ff2e6', 0.33 * charge);
  ctx.save();
  ctx.rotate(angle);
  ctx.scale(sc, sc);
  // sinuous body trailing behind (negative x)
  const segs = 8;
  const pts: [number, number][] = [];
  for (let i = 0; i <= segs; i++) {
    const px = -i * 13;
    const amp = 13 * Math.sin(i * 0.72 - t * 6) * (i / segs) + Math.sin(charge * Math.PI) * 0;
    pts.push([px, amp]);
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // ink outline
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
    else ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 32;
  ctx.stroke();
  // body teal
  ctx.strokeStyle = '#2fb9a5';
  ctx.lineWidth = 25;
  ctx.stroke();
  // inner glow stripe
  ctx.strokeStyle = '#a9f7df';
  ctx.lineWidth = 6;
  ctx.stroke();
  // fins along tail
  for (let i = 2; i < segs; i += 2) {
    const [fx, fy] = pts[i];
    ctx.beginPath();
    ctx.moveTo(fx + 4, fy - 12);
    ctx.quadraticCurveTo(fx - 6, fy - 24, fx - 10, fy - 10);
    ctx.closePath();
    ctx.fillStyle = '#8e6ee0';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.stroke();
  }
  // head
  const g = ctx.createLinearGradient(-10, -22, 10, 22);
  g.addColorStop(0, '#6fe7d2');
  g.addColorStop(1, '#2fa3a4');
  ctx.beginPath();
  ctx.ellipse(14, 0, 30, 23, 0, 0, TAU);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // jaw / mouth
  const mouth = opts.mouth ?? 0.2 + charge * 0.5;
  if (mouth > 0.05) {
    ctx.beginPath();
    ctx.moveTo(18, 4);
    ctx.lineTo(43, 4 + 4 * mouth);
    ctx.lineTo(36, 12 + 5 * mouth);
    ctx.lineTo(20, 12 + 3 * mouth);
    ctx.closePath();
    ctx.fillStyle = '#5b213b';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    // fangs
    ctx.fillStyle = CREAM;
    for (let i = 0; i < 3; i++) {
      const tx = 22 + i * 6;
      ctx.beginPath();
      ctx.moveTo(tx, 4.2);
      ctx.lineTo(tx + 2.2, 8.2 + mouth * 2);
      ctx.lineTo(tx + 4.4, 4.2);
      ctx.closePath();
      ctx.fill();
    }
  }
  // eyes
  drawCuteEye(ctx, 8, -9, 5.6, 0.3, 0.1, { enemy: true, angry: true });
  drawCuteEye(ctx, 24, -8, 4.6, 0.3, 0.1, { enemy: true, angry: true });
  // head fin
  ctx.beginPath();
  ctx.moveTo(-4, -19);
  ctx.quadraticCurveTo(0, -34, 14, -36);
  ctx.quadraticCurveTo(8, -26, 8, -20);
  ctx.closePath();
  ctx.fillStyle = '#8e6ee0';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.8;
  ctx.stroke();
  ctx.restore();
}

function drawEnemyAngler(ctx: CanvasRenderingContext2D, t: number, opts: EnemyDrawOpts): void {
  const charge = opts.charge ?? 0;
  const mouth = opts.mouth ?? 0.3 + charge * 0.5;
  const lw = 3.4;
  const bob = Math.sin(t * 2.2) * 3;
  drawShadow(ctx, 0, 34, 28, 8, 0.3);
  ctx.translate(0, -6 + bob);
  if (charge > 0.05) glowCircle(ctx, 0, -30, 60, '#ffe08a', 0.25 + charge * 0.3);
  // tail fin
  ctx.beginPath();
  ctx.moveTo(-21, 2);
  ctx.quadraticCurveTo(-40, -14, -46, -2);
  ctx.quadraticCurveTo(-34, 6, -46, 18);
  ctx.quadraticCurveTo(-34, 12, -22, 10);
  ctx.closePath();
  ctx.fillStyle = '#5a4cc0';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // body
  const g = ctx.createRadialGradient(-6, -8, 3, 0, 0, 32);
  g.addColorStop(0, '#5f58c4');
  g.addColorStop(0.6, '#343178');
  g.addColorStop(1, '#1d1c50');
  ctx.beginPath();
  ctx.ellipse(0, 0, 28, 25, 0, 0, TAU);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // glow spots
  fillC(ctx, -10, 10, 3, '#7fe9ff');
  fillC(ctx, 2, 16, 2.2, '#9fc9ff');
  fillC(ctx, -18, 2, 2.2, '#b89cff');
  // side fin
  fillE(ctx, -14, 14, 10, 5.5, 0.5, '#6a5cd0', INK, lw);
  // big mouth with teeth
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(2, 4);
  ctx.quadraticCurveTo(20, 2, 30, 8 + mouth * 4);
  ctx.quadraticCurveTo(18, 16 + mouth * 8, 2, 16);
  ctx.closePath();
  ctx.fillStyle = '#521e3c';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.8;
  ctx.stroke();
  ctx.fillStyle = CREAM;
  for (let i = 0; i < 4; i++) {
    const tx = 6 + i * 5.6;
    ctx.beginPath();
    ctx.moveTo(tx, 4.8);
    ctx.lineTo(tx + 2.4, 9.2 + mouth * 2);
    ctx.lineTo(tx + 4.8, 5.4);
    ctx.closePath();
    ctx.fill();
  }
  for (let i = 0; i < 3; i++) {
    const tx = 9 + i * 5.6;
    ctx.beginPath();
    ctx.moveTo(tx, 15.4 + mouth * 3);
    ctx.lineTo(tx + 2.2, 11.8 + mouth * 2);
    ctx.lineTo(tx + 4.4, 15 + mouth * 2.4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // eyes
  drawCuteEye(ctx, 4, -8, 6, 0.3, 0.2, { enemy: true, angry: true });
  drawCuteEye(ctx, 20, -6, 4.8, 0.3, 0.2, { enemy: true, angry: true });
  // lure stalk
  ctx.beginPath();
  ctx.moveTo(-4, -23);
  ctx.bezierCurveTo(-14, -50, 16, -56, 26, -40);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#8a7cf0';
  ctx.lineWidth = 3;
  ctx.stroke();
  // lure orb
  const glow = 1 + charge * 0.5 + Math.sin(t * 4) * 0.06;
  glowCircle(ctx, 26, -36, 26 * glow, '#ffe08a', 0.55 + charge * 0.3);
  fillC(ctx, 26, -36, 8.5 * glow, '#fff3b8', INK, 2.6);
  fillC(ctx, 23.6, -38.6, 2.4, '#ffffff');
}

// ── Boss art ─────────────────────────────────────────────────────────────────
export interface BossDrawOpts {
  t: number;
  phase: number; // 0 = phase 1, 1 = enraged, 2 = final
  flash?: number;
  charge?: number;
  jaw?: number;
  facing?: number;
  dying?: number; // 0..1 when defeated
  invuln?: boolean;
}

export function drawBoss(ctx: CanvasRenderingContext2D, kind: BossKind, x: number, y: number, opts: BossDrawOpts): void {
  const t = opts.t;
  const dying = opts.dying ?? 0;
  ctx.save();
  ctx.globalAlpha = clamp(1 - dying * 0.85, 0, 1);
  ctx.translate(x, y);
  switch (kind) {
    case 'shellback':
      drawBossShellback(ctx, t, opts);
      break;
    case 'cinderpuff':
      drawBossCinderpuff(ctx, t, opts);
      break;
    case 'lanternjaw':
      drawBossLanternjaw(ctx, t, opts);
      break;
    case 'astraea':
      drawBossAstraea(ctx, t, opts);
      break;
  }
  if (opts.flash && opts.flash > 0) {
    ctx.globalAlpha = clamp(opts.flash * 1.1, 0, 0.65) * (1 - dying);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, -4, 84, 72, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawBossShellback(ctx: CanvasRenderingContext2D, t: number, opts: BossDrawOpts): void {
  const p2 = opts.phase >= 1;
  const charge = opts.charge ?? 0;
  const lw = 4.6;
  ctx.save();
  ctx.scale(1 + charge * 0.07, 1 - charge * 0.05);
  drawShadow(ctx, 0, 66, 84, 20, 0.32);
  if (p2) glowCircle(ctx, 8, -6, 120, '#8cecff', 0.22);
  if (charge > 0.05) glowCircle(ctx, 0, 10, 130, '#ffcf6e', 0.28 * charge);
  // legs
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const lx = side * (42 + i * 7);
      const ly = 30 + i * 8;
      const off = charge * 12 * side;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.quadraticCurveTo(side * (70 + i * 5) + off, ly + 6, side * (76 + i * 4) + off, ly + 26);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 13;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = '#d9584e';
      ctx.lineWidth = 7;
      ctx.stroke();
    }
  }
  // giant spiral shell
  ctx.save();
  ctx.translate(14, -22);
  ctx.beginPath();
  ctx.ellipse(0, 0, 66, 62, -0.15, 0, TAU);
  const sg = ctx.createLinearGradient(-50, -50, 50, 50);
  sg.addColorStop(0, '#ffe0a6');
  sg.addColorStop(0.45, '#f4a67a');
  sg.addColorStop(1, '#c06a6a');
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // spiral bands
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, 64, 60, -0.15, 0, TAU);
  ctx.clip();
  const bandCols = ['#ffd08a', '#ff9d8a', '#f4b183', '#ffd08a', '#ff9d8a'];
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.ellipse(10 - i * 2, -14 + i * 3, 58 - i * 11, 50 - i * 10, -0.2, 0, TAU);
    ctx.fillStyle = bandCols[i];
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(94,42,44,0.5)';
    ctx.lineWidth = 3.2;
    ctx.stroke();
  }
  // glowing runes when phase 2
  if (p2) {
    ctx.strokeStyle = rgba('#8cecff', 0.85);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(12, -10, 34, 0.2, 1.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(12, -10, 46, 3.2, 4.4);
    ctx.stroke();
  }
  ctx.restore();
  // shell decor: little flowers & pearls
  const decor = [
    [-34, -26, '#8be08a'],
    [-10, -52, '#ffb4c4'],
    [34, -38, '#8cecff'],
    [42, 8, '#ffe08a'],
    [-30, 16, '#ff9bb3'],
  ] as const;
  for (const [dx, dy, col] of decor) {
    const px = dx;
    const py = dy;
    // flower petals
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      fillC(ctx, px + Math.cos(a) * 6, py + Math.sin(a) * 6, 4.6, col, INK, 2.2);
    }
    fillC(ctx, px, py, 4.2, '#fff3c4', INK, 2.2);
  }
  // foreground body: crab torso peeking under shell
  fillE(ctx, 0, 28, 62, 36, 0, '#ff806b', INK, lw);
  fillE(ctx, 0, 38, 36, 20, 0, '#ffd5bd');
  // shell rim overlapping body
  ctx.beginPath();
  ctx.ellipse(14, 6, 62, 24, -0.12, 0.15, Math.PI - 0.15);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.strokeStyle = '#ffbf8e';
  ctx.lineWidth = 4.5;
  ctx.stroke();
  // claws
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * (74 + charge * 12), 22 - charge * 22);
    ctx.rotate(side * (-0.18 - charge * 0.5 + Math.sin(t * 2.4 + side) * 0.05));
    fillE(ctx, -side * 10, 12, 19, 14, side * 0.45, '#d9584e', INK, lw);
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0.35 * Math.PI, 2.35 * Math.PI);
    ctx.lineTo(side * 38, 6);
    ctx.lineTo(side * 12, 2);
    ctx.lineTo(side * 38, -9);
    ctx.closePath();
    const cg = ctx.createLinearGradient(-20, -20, 20, 20);
    cg.addColorStop(0, '#ffad8f');
    cg.addColorStop(1, '#f06b5f');
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 9, -10);
    ctx.lineTo(side * 25, -15);
    ctx.strokeStyle = '#ffd6c8';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }
  // eye stalks
  for (const side of [-1, 1]) {
    const ex = side * 26;
    const ey = -26 - charge * 10 + Math.sin(t * 2.2 + side) * 2;
    ctx.beginPath();
    ctx.moveTo(side * 18, 4);
    ctx.quadraticCurveTo(side * 26, -12, ex, ey + 10);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = '#d9584e';
    ctx.lineWidth = 6.4;
    ctx.stroke();
    fillC(ctx, ex, ey, 17, '#fff3da', INK, lw);
    drawCuteEye(ctx, ex, ey, 9, side * 0.25, 0.35, { enemy: true, angry: true });
  }
  // coral crown between stalks
  ctx.save();
  ctx.translate(0, -22);
  ctx.beginPath();
  ctx.moveTo(-19, 12);
  ctx.lineTo(-22, -12);
  ctx.lineTo(-9, -2);
  ctx.lineTo(0, -18);
  ctx.lineTo(9, -2);
  ctx.lineTo(22, -12);
  ctx.lineTo(19, 12);
  ctx.closePath();
  ctx.fillStyle = '#ffd76e';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.6;
  ctx.stroke();
  fillC(ctx, 0, 2, 4.6, '#ff7f96', INK, 2.2);
  ctx.restore();
  // grumpy mouth
  ctx.beginPath();
  ctx.arc(0, 46, 12, 1.15 * Math.PI, 1.85 * Math.PI);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.fillStyle = CREAM;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 13, 46);
    ctx.lineTo(side * 10, 58);
    ctx.lineTo(side * 6, 47);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  ctx.restore();
}

function drawBossCinderpuff(ctx: CanvasRenderingContext2D, t: number, opts: BossDrawOpts): void {
  const p2 = opts.phase >= 1;
  const charge = opts.charge ?? 0;
  const lw = 4.8;
  const sc = 1 + charge * 0.13;
  drawShadow(ctx, 0, 74, 82, 19, 0.33);
  if (p2) glowCircle(ctx, 0, 18, 128, '#ff7f4d', 0.32);
  if (charge > 0.05) glowCircle(ctx, 0, 0, 120, '#ffcf6e', 0.28 * charge);
  ctx.save();
  ctx.scale(sc, sc);
  // tail
  ctx.beginPath();
  ctx.moveTo(-58, 6);
  ctx.lineTo(-96, -24);
  ctx.quadraticCurveTo(-86, 6, -98, 36);
  ctx.closePath();
  ctx.fillStyle = '#ff7f5b';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // pipes behind
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(-38, -50);
  ctx.quadraticCurveTo(-62, -86, -28, -102);
  ctx.moveTo(-44, -50);
  ctx.quadraticCurveTo(-72, -68, -82, -54);
  ctx.stroke();
  ctx.strokeStyle = '#c98a5e';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(-38, -50);
  ctx.quadraticCurveTo(-62, -86, -28, -102);
  ctx.moveTo(-44, -50);
  ctx.quadraticCurveTo(-72, -68, -82, -54);
  ctx.stroke();
  ctx.strokeStyle = '#ffd76e';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-54, -68);
  ctx.lineTo(-48, -70);
  ctx.restore();
  // steam puffs
  for (let i = 0; i < 3; i++) {
    const k = (t * 0.6 + i * 0.33) % 1;
    ctx.save();
    ctx.globalAlpha = (1 - k) * 0.55;
    fillC(ctx, -28 + Math.sin(i * 3 + t) * 8, -104 - k * 34, 8 + k * 14, '#f7ebe1');
    ctx.restore();
  }
  // spikes around rim
  const spikes = 18;
  const spikesCol = p2 ? '#ff6d55' : '#ff9c52';
  for (let i = 0; i < spikes; i++) {
    const a = (i / spikes) * TAU + 0.08;
    const r0 = 66;
    const r1 = 86 + charge * 8 + (i % 2 === 0 ? 5 : 0);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - 0.075) * r0, Math.sin(a - 0.075) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.lineTo(Math.cos(a + 0.075) * r0, Math.sin(a + 0.075) * r0);
    ctx.closePath();
    ctx.fillStyle = spikesCol;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.6;
    ctx.stroke();
  }
  // side fins
  ctx.save();
  ctx.translate(-70, 28);
  ctx.rotate(0.35 + Math.sin(t * 4) * 0.12);
  fillE(ctx, 0, 0, 24, 15, 0, '#ff8b62', INK, lw);
  ctx.restore();
  ctx.save();
  ctx.translate(70, 28);
  ctx.rotate(-0.35 - Math.sin(t * 4) * 0.12);
  fillE(ctx, 0, 0, 24, 15, 0, '#ff8b62', INK, lw);
  ctx.restore();
  // body
  const g = ctx.createRadialGradient(-18, -22, 8, 0, 0, 78);
  g.addColorStop(0, p2 ? '#ffe38a' : '#fff0b4');
  g.addColorStop(0.45, p2 ? '#ffa45c' : '#ffc266');
  g.addColorStop(1, p2 ? '#ff644f' : '#ff8b55');
  ctx.beginPath();
  ctx.arc(0, 0, 67, 0, TAU);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // scales/spots
  fillC(ctx, -34, -38, 6.5, rgba('#ff8b55', 0.65));
  fillC(ctx, -15, -51, 4.6, rgba('#ff8b55', 0.6));
  fillC(ctx, 30, -40, 5.6, rgba('#ff8b55', 0.65));
  fillE(ctx, -38, -28, 16, 24, -0.5, 'rgba(255,255,255,0.26)');
  // furnace belly
  ctx.save();
  ctx.translate(0, 26);
  fillRR(ctx, -35, -24, 70, 48, 16, '#5a3540', INK, 4.4);
  fillRR(ctx, -25, -16, 50, 32, 10, '#2a1826', INK, 3);
  // furnace glow
  const flick = 0.82 + Math.sin(t * 12) * 0.1 + Math.sin(t * 7.3) * 0.08;
  glowCircle(ctx, 0, 0, 42, p2 ? '#ffb347' : '#ff9a4d', 0.55 * flick + charge * 0.25);
  for (let i = 0; i < 3; i++) {
    const bx = -13 + i * 13;
    ctx.beginPath();
    ctx.moveTo(bx, -14);
    ctx.lineTo(bx, 14);
    ctx.strokeStyle = `rgba(255, ${Math.round(180 + flick * 50)}, 96, ${0.7 + 0.25 * Math.sin(t * 9 + i)})`;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  // brass rivets
  for (const [rx, ry] of [
    [-28, -20],
    [28, -20],
    [-28, 20],
    [28, 20],
  ] as const) {
    fillC(ctx, rx, ry, 3.4, '#ffd76e', INK, 1.8);
  }
  ctx.restore();
  // eyes
  drawCuteEye(ctx, -25, -18, 10, 0.2, 0.45, { enemy: true, angry: true });
  drawCuteEye(ctx, 25, -18, 10, -0.2, 0.45, { enemy: true, angry: true });
  // pouty mouth & tusks
  ctx.beginPath();
  ctx.moveTo(-17, -2);
  ctx.quadraticCurveTo(0, -12 - charge * 4, 17, -2);
  ctx.quadraticCurveTo(0, 6, -17, -2);
  ctx.closePath();
  ctx.fillStyle = '#69283a';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.4;
  ctx.stroke();
  ctx.fillStyle = CREAM;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 13, -3);
    ctx.lineTo(side * 10, 10);
    ctx.lineTo(side * 5, -2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }
  ctx.restore();
}

function drawBossLanternjaw(ctx: CanvasRenderingContext2D, t: number, opts: BossDrawOpts): void {
  const p2 = opts.phase >= 1;
  const charge = opts.charge ?? 0;
  const jaw = opts.jaw ?? 0.3 + charge * 0.6;
  const lw = 4.8;
  const facing = opts.facing ?? 1;
  const bob = Math.sin(t * 1.8) * 6;
  drawShadow(ctx, 0, 70, 88, 20, 0.33);
  ctx.translate(0, bob);
  ctx.scale(facing, 1);
  // dark aura
  glowCircle(ctx, -8, 0, p2 ? 132 : 112, p2 ? '#c26bff' : '#6f5cff', p2 ? 0.28 : 0.2);
  // tail fan behind (left)
  ctx.save();
  ctx.translate(-72, 12);
  ctx.rotate(Math.sin(t * 2) * 0.06);
  ctx.beginPath();
  ctx.moveTo(12, -12);
  ctx.quadraticCurveTo(-36, -50, -66, -30);
  ctx.quadraticCurveTo(-42, -6, -64, 14);
  ctx.quadraticCurveTo(-38, 28, -58, 52);
  ctx.quadraticCurveTo(-20, 42, 12, 18);
  ctx.closePath();
  const tg = ctx.createLinearGradient(-60, 0, 10, 0);
  tg.addColorStop(0, '#8c66ff');
  tg.addColorStop(1, '#3a2f96');
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // tail fin rays
  ctx.strokeStyle = 'rgba(201,182,255,0.5)';
  ctx.lineWidth = 3;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.quadraticCurveTo(-28, i * 22, -52, i * 28 + 4);
    ctx.stroke();
  }
  ctx.restore();
  // dorsal spines
  for (let i = 0; i < 4; i++) {
    const sx = -42 + i * 21;
    ctx.beginPath();
    ctx.moveTo(sx - 8, -44 + i * 3);
    ctx.quadraticCurveTo(sx - 18, -78 - i * 2, sx + 4, -60 + i * 3);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? '#8c66ff' : '#6e54db';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.4;
    ctx.stroke();
  }
  // body
  const g = ctx.createRadialGradient(-14, -20, 8, 0, 0, 86);
  if (p2) {
    g.addColorStop(0, '#6658c9');
    g.addColorStop(0.55, '#3b2f8a');
    g.addColorStop(1, '#211a5a');
  } else {
    g.addColorStop(0, '#4d55b3');
    g.addColorStop(0.55, '#2b3179');
    g.addColorStop(1, '#181a4a');
  }
  ctx.beginPath();
  ctx.ellipse(0, 0, 76, 64, -0.08, 0, TAU);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // belly glow marks
  const spots = [
    [-42, 12, 6, '#62e5ff'],
    [-22, 30, 4.6, '#b89cff'],
    [4, 40, 5, '#62e5ff'],
    [-52, -12, 4, '#ffe08a'],
    [34, -36, 4.2, '#ffe08a'],
    [-8, -42, 3.4, '#62e5ff'],
  ] as const;
  for (const [sx, sy, sr, col] of spots) {
    const tw = 0.65 + 0.35 * Math.sin(t * 3 + sx * 0.2);
    fillC(ctx, sx, sy, sr, rgba(col, tw));
  }
  // big jaw: upper snout + lower jaw hinge
  const open = jaw * 36;
  // mouth interior
  ctx.beginPath();
  ctx.moveTo(18, 8);
  ctx.quadraticCurveTo(56, 10, 84, 20);
  ctx.quadraticCurveTo(52, 32 + open, 14, 26 + open * 0.6);
  ctx.closePath();
  ctx.fillStyle = '#431637';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.8;
  ctx.stroke();
  // lower jaw shape
  ctx.save();
  ctx.translate(10, 22);
  ctx.rotate(jaw * 0.42);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(40, 4, 76, 6);
  ctx.quadraticCurveTo(42, 30, 4, 24);
  ctx.closePath();
  ctx.fillStyle = '#3d348f';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // lower teeth
  ctx.fillStyle = CREAM;
  for (let i = 0; i < 5; i++) {
    const tx = 12 + i * 12;
    ctx.beginPath();
    ctx.moveTo(tx, 2);
    ctx.lineTo(tx + 5, -12 - (i % 2) * 3);
    ctx.lineTo(tx + 10, 3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  ctx.restore();
  // upper teeth
  ctx.fillStyle = CREAM;
  for (let i = 0; i < 5; i++) {
    const tx = 24 + i * 11;
    ctx.beginPath();
    ctx.moveTo(tx, 12 + i * 1.2);
    ctx.lineTo(tx + 5, 26 + i * 1.4 + open * 0.15);
    ctx.lineTo(tx + 10, 13 + i * 1.2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  // pectoral fins
  ctx.save();
  ctx.translate(-18, 34);
  ctx.rotate(0.5 + Math.sin(t * 2.5) * 0.1);
  fillE(ctx, 0, 0, 26, 14, 0, '#6c58d8', INK, lw);
  ctx.restore();
  // eyes
  drawCuteEye(ctx, 8, -12, 12, 0.35, 0.15, { enemy: true, angry: true });
  drawCuteEye(ctx, 42, -6, 9, 0.35, 0.15, { enemy: true, angry: true });
  // brow ridge
  ctx.beginPath();
  ctx.moveTo(-10, -30);
  ctx.quadraticCurveTo(14, -34, 50, -18);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.stroke();
  // lure stalk (curves up and forward)
  ctx.beginPath();
  ctx.moveTo(-14, -54);
  ctx.bezierCurveTo(-28, -104, 40, -112, 56, -76);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#8d7af5';
  ctx.lineWidth = 6.5;
  ctx.stroke();
  // lure orb
  const pulse = 1 + Math.sin(t * 4) * 0.07 + charge * 0.38;
  const lureCol = p2 ? '#ff9be0' : '#ffe08a';
  glowCircle(ctx, 56, -72, 48 * pulse, lureCol, 0.55 + charge * 0.25);
  fillC(ctx, 56, -72, 18 * pulse, p2 ? '#ffe0fa' : '#fff5c8', INK, 4);
  fillC(ctx, 50.5, -78, 5.5, '#ffffff');
  // electric arcs if charging
  if (charge > 0.35) {
    ctx.strokeStyle = rgba('#fff7d6', 0.85);
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const a = t * 6 + i * 2.1;
      const rr = (28 + i * 9) * pulse;
      ctx.beginPath();
      ctx.moveTo(56 + Math.cos(a) * rr, -72 + Math.sin(a) * rr);
      ctx.lineTo(56 + Math.cos(a + 0.4) * (rr + 9), -72 + Math.sin(a + 0.4) * (rr + 9));
      ctx.stroke();
    }
  }
}

function drawBossAstraea(ctx: CanvasRenderingContext2D, t: number, opts: BossDrawOpts): void {
  const phase = opts.phase;
  const charge = opts.charge ?? 0;
  const lw = 4.8;
  const bob = Math.sin(t * 1.6) * 7;
  const flap = Math.sin(t * 2.1) * 0.1;
  drawShadow(ctx, 0, 84, 90, 18, 0.3);
  ctx.translate(0, bob);
  // cosmic aura
  glowCircle(ctx, 0, -10, phase >= 1 ? 148 : 128, phase >= 1 ? '#ffd76e' : '#7fb8ff', phase >= 1 ? 0.36 : 0.28);
  // halo rings behind
  ctx.save();
  ctx.translate(0, -14);
  const haloCount = 1 + phase;
  for (let h = 0; h < haloCount; h++) {
    const rr = 94 + h * 18;
    ctx.save();
    ctx.rotate(t * (h % 2 === 0 ? 0.16 : -0.12) + h * 0.8);
    ctx.strokeStyle = rgba(h % 2 === 0 ? '#ffe08a' : '#9fd8ff', 0.42);
    ctx.lineWidth = 3.4;
    ctx.setLineDash([4, 15]);
    ctx.beginPath();
    ctx.arc(0, 0, rr, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  // flowing tendrils
  for (let i = 0; i < 4; i++) {
    const side = i < 2 ? -1 : 1;
    const baseX = side * (12 + (i % 2) * 14);
    ctx.beginPath();
    ctx.moveTo(baseX, 36);
    ctx.bezierCurveTo(
      baseX + Math.sin(t * 2 + i) * 16 + side * 14,
      62,
      baseX - Math.sin(t * 2.4 + i * 1.3) * 18 + side * 5,
      86,
      baseX + Math.sin(t * 2.2 + i) * 12 + side * 10,
      108,
    );
    ctx.strokeStyle = INK;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = i % 2 === 0 ? '#8fd8ff' : '#c8a8ff';
    ctx.lineWidth = 4.4;
    ctx.stroke();
  }
  // manta wings
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.rotate(flap * 0.6);
    ctx.beginPath();
    ctx.moveTo(20, -34);
    ctx.bezierCurveTo(62, -62, 108, -66, 142, -42 + flap * 60);
    ctx.bezierCurveTo(118, -8, 92, 22, 52, 35);
    ctx.quadraticCurveTo(33, 22, 25, 10);
    ctx.closePath();
    const wg = ctx.createLinearGradient(20, -50, 130, 20);
    wg.addColorStop(0, '#4d5fe0');
    wg.addColorStop(0.55, '#2a3aa8');
    wg.addColorStop(1, '#151f6c');
    ctx.fillStyle = wg;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    // golden membrane edge
    ctx.beginPath();
    ctx.moveTo(130, -40 + flap * 50);
    ctx.quadraticCurveTo(102, -10, 76, 8);
    ctx.strokeStyle = rgba('#ffe08a', 0.75);
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.stroke();
    // stars on wings
    const wingStars: [number, number, number, string][] = [
      [62, -26, 7, '#ffe08a'],
      [92, -28, 5.5, '#bff6ff'],
      [74, 2, 5, '#ffe08a'],
      [108, -2, 4.2, '#ffb4e6'],
      [48, 12, 4, '#bff6ff'],
    ];
    for (const [wx, wy, wr, col] of wingStars) {
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(t * 0.5 + wx);
      drawStar4(ctx, 0, 0, wr, wr * 0.42);
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.75 + 0.25 * Math.sin(t * 3 + wx);
      ctx.fill();
      ctx.restore();
    }
    // wing rays
    ctx.strokeStyle = 'rgba(160,196,255,0.32)';
    ctx.lineWidth = 2.6;
    for (let r = 0; r < 3; r++) {
      ctx.beginPath();
      ctx.moveTo(38, -16 + r * 10);
      ctx.quadraticCurveTo(76, -34 + r * 16, 112, -24 + r * 14);
      ctx.stroke();
    }
    ctx.restore();
  }
  // central body (manta / cosmic jelly)
  const bg = ctx.createLinearGradient(0, -82, 0, 66);
  bg.addColorStop(0, '#9cc6ff');
  bg.addColorStop(0.4, '#5d7bf0');
  bg.addColorStop(1, '#2d3fa8');
  ctx.beginPath();
  ctx.moveTo(0, -84);
  ctx.bezierCurveTo(36, -76, 48, -36, 42, 4);
  ctx.bezierCurveTo(36, 38, 18, 58, 0, 74);
  ctx.bezierCurveTo(-18, 58, -36, 38, -42, 4);
  ctx.bezierCurveTo(-48, -36, -36, -76, 0, -84);
  ctx.closePath();
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // belly shield radiant
  ctx.beginPath();
  ctx.moveTo(0, -46);
  ctx.bezierCurveTo(24, -36, 26, 4, 0, 34);
  ctx.bezierCurveTo(-26, 4, -24, -36, 0, -46);
  ctx.closePath();
  ctx.fillStyle = rgba('#e6f3ff', 0.42);
  ctx.fill();
  // core pearl
  const coreGlow = 1 + Math.sin(t * 3.4) * 0.08 + charge * 0.25;
  glowCircle(ctx, 0, -8, 48 * coreGlow, '#ffe08a', 0.6);
  fillC(ctx, 0, -8, 16 * coreGlow, '#fff3c4', INK, 3.6);
  fillC(ctx, -5, -13, 4.6, '#ffffff');
  // eyes
  drawCuteEye(ctx, -19, -26, 10, 0, 0.3, { enemy: true, angry: false });
  drawCuteEye(ctx, 19, -26, 10, 0, 0.3, { enemy: true, angry: false });
  // forehead crown
  ctx.save();
  ctx.translate(0, -62);
  ctx.beginPath();
  ctx.moveTo(-30, 12);
  ctx.lineTo(-34, -17);
  ctx.lineTo(-15, -4);
  ctx.lineTo(0, -26);
  ctx.lineTo(15, -4);
  ctx.lineTo(34, -17);
  ctx.lineTo(30, 12);
  ctx.quadraticCurveTo(0, 22, -30, 12);
  ctx.closePath();
  const cg = ctx.createLinearGradient(0, -26, 0, 18);
  cg.addColorStop(0, '#fff3b8');
  cg.addColorStop(1, '#ffb84d');
  ctx.fillStyle = cg;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();
  fillC(ctx, 0, 0, 5.4, '#7fe9ff', INK, 2.6);
  fillC(ctx, -18, 2, 3.4, '#ff9bb3', INK, 1.8);
  fillC(ctx, 18, 2, 3.4, '#ff9bb3', INK, 1.8);
  ctx.restore();
  // orbit motes
  for (let i = 0; i < 5; i++) {
    const a = t * (phase >= 1 ? 1.2 : 0.8) + i * 1.26;
    const rr = 86 + Math.sin(t * 2 + i) * 8;
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr * 0.6 - 6;
    glowCircle(ctx, px, py, 15, i % 2 === 0 ? '#ffe08a' : '#8cecff', 0.5);
    fillC(ctx, px, py, 4.6, i % 2 === 0 ? '#fff3c4' : '#c8f8ff', INK, 2);
  }
}
