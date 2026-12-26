import {
  BUILDINGS,
  CROPS,
  LANDMARKS,
  TOWN_CENTER,
  TOWN_RX,
  TOWN_RY,
  TOWN_WORLD,
  TREE_REGROW,
  ROCK_REGROW,
} from './data';
import type { BuildingInst, CropKind, NodeInst, Plot } from './types';
import { CREAM, CYAN, GOLD, INK, LEAF, drawShadow, fillC, fillE, fillRR, glowCircle, rrPath, drawText } from './art';
import { TAU, clamp, lerp, mulberry32, rgba } from './util';

// ─────────────────────────────────────────────────────────────────────────────
// Pre-rendered town backdrop (1920×1200 world)
// ─────────────────────────────────────────────────────────────────────────────
let townBackdrop: HTMLCanvasElement | null = null;

function onGround(x: number, y: number, m = 0): boolean {
  const dx = (x - TOWN_CENTER.x) / (TOWN_RX - m);
  const dy = (y - TOWN_CENTER.y) / (TOWN_RY - m);
  return dx * dx + dy * dy <= 1;
}

export function renderTownBackdrop(): HTMLCanvasElement {
  if (townBackdrop) return townBackdrop;
  const c = document.createElement('canvas');
  c.width = TOWN_WORLD.w;
  c.height = TOWN_WORLD.h;
  const ctx = c.getContext('2d')!;
  const W = TOWN_WORLD.w;
  const H = TOWN_WORLD.h;
  const cx = TOWN_CENTER.x;
  const cy = TOWN_CENTER.y;
  const rng = mulberry32(77123);

  // Deep-sea gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0c3c4d');
  bg.addColorStop(0.35, '#092d40');
  bg.addColorStop(0.72, '#061f31');
  bg.addColorStop(1, '#03121f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Faint planetary halo in the upper deep (cosmic / planetary theme)
  ctx.save();
  const planetGrad = ctx.createRadialGradient(260, 120, 20, 260, 120, 250);
  planetGrad.addColorStop(0, 'rgba(127,233,255,0.16)');
  planetGrad.addColorStop(0.55, 'rgba(127,160,255,0.08)');
  planetGrad.addColorStop(1, 'rgba(127,160,255,0)');
  ctx.fillStyle = planetGrad;
  ctx.beginPath();
  ctx.arc(260, 120, 250, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,224,138,0.16)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(260, 120, 210, 56, -0.32, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = 'rgba(140,236,255,0.08)';
  ctx.beginPath();
  ctx.arc(260, 120, 114, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Distant spires / ruins in the abyss
  ctx.save();
  for (const [sx, sy, sw, sh, col] of [
    [70, 1080, 150, 260, 'rgba(7,34,49,0.85)'],
    [1800, 980, 170, 300, 'rgba(6,30,45,0.85)'],
    [1520, 1120, 120, 190, 'rgba(5,26,40,0.85)'],
    [420, 1150, 130, 180, 'rgba(5,25,38,0.8)'],
    [1030, 1160, 100, 130, 'rgba(5,24,36,0.7)'],
  ] as const) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(sx - sw / 2, H);
    ctx.quadraticCurveTo(sx - sw * 0.35, sy + sh * 0.3, sx - sw * 0.12, sy);
    ctx.quadraticCurveTo(sx, sy - sh * 0.12, sx + sw * 0.16, sy + sh * 0.2);
    ctx.quadraticCurveTo(sx + sw * 0.45, sy + sh * 0.55, sx + sw / 2, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Giant drifting kelp silhouettes at the edges
  const drawKelpSil = (kx: number, baseY: number, height: number, sway: number, col: string) => {
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(kx, baseY);
    ctx.bezierCurveTo(kx - sway, baseY - height * 0.35, kx + sway, baseY - height * 0.7, kx - sway * 0.4, baseY - height);
    ctx.stroke();
    for (let i = 1; i <= 5; i++) {
      const yy = baseY - (height * i) / 6;
      const dir = i % 2 === 0 ? 1 : -1;
      ctx.beginPath();
      ctx.ellipse(kx + dir * 34, yy, 38, 13, dir * 0.55, 0, TAU);
      ctx.fillStyle = col;
      ctx.fill();
    }
    ctx.restore();
  };
  drawKelpSil(90, 1100, 430, 28, 'rgba(12,64,74,0.75)');
  drawKelpSil(1835, 1010, 470, 30, 'rgba(11,58,72,0.75)');
  drawKelpSil(1740, 1170, 290, 20, 'rgba(10,52,68,0.7)');
  drawKelpSil(150, 1180, 250, 18, 'rgba(9,49,64,0.7)');

  // Tiny plankton stars scattered through the water
  for (let i = 0; i < 110; i++) {
    const x = rng() * W;
    const y = rng() * H;
    if (onGround(x, y, -80)) continue;
    const r = 0.8 + rng() * 2;
    ctx.fillStyle = rgba(rng() > 0.65 ? '#ffe08a' : '#8cecff', 0.14 + rng() * 0.32);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // ── Island terrace ──────────────────────────────────────────────────────────
  // Soft halo under island
  const halo = ctx.createRadialGradient(cx, cy, 200, cx, cy, 880);
  halo.addColorStop(0, 'rgba(80,220,200,0.10)');
  halo.addColorStop(0.55, 'rgba(40,150,170,0.16)');
  halo.addColorStop(1, 'rgba(10,40,70,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  // drop shadow / deep rim
  fillE(ctx, cx, cy + 26, 880, 536, 0, 'rgba(1,10,18,0.55)');
  // cliff rim (outer rock)
  fillE(ctx, cx, cy + 8, 850, 514, 0, '#082633', '#051923', 8);
  fillE(ctx, cx, cy, 830, 500, 0, '#0f3a47');
  // coral lip
  const lipG = ctx.createLinearGradient(0, cy - 500, 0, cy + 500);
  lipG.addColorStop(0, '#2d8a80');
  lipG.addColorStop(0.5, '#1c6f6f');
  lipG.addColorStop(1, '#124a59');
  fillE(ctx, cx, cy - 4, 812, 484, 0, lipG, '#0a2c3a', 6);
  // main ground
  const groundG = ctx.createLinearGradient(0, cy - 470, 0, cy + 470);
  groundG.addColorStop(0, '#33988b');
  groundG.addColorStop(0.42, '#247b78');
  groundG.addColorStop(0.78, '#1a626d');
  groundG.addColorStop(1, '#154f61');
  fillE(ctx, cx, cy - 8, 792, 464, 0, groundG);
  // soft top highlight
  const topHi = ctx.createRadialGradient(cx - 140, cy - 240, 30, cx - 140, cy - 240, 620);
  topHi.addColorStop(0, 'rgba(190,255,225,0.18)');
  topHi.addColorStop(0.5, 'rgba(120,230,205,0.06)');
  topHi.addColorStop(1, 'rgba(120,230,205,0)');
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy - 8, 790, 462, 0, 0, TAU);
  ctx.clip();
  ctx.fillStyle = topHi;
  ctx.fillRect(0, 0, W, H);

  // Subtle ground swirls / contour patches
  for (let i = 0; i < 26; i++) {
    const a = rng() * TAU;
    const rr = Math.sqrt(rng());
    const px = cx + Math.cos(a) * rr * 720;
    const py = cy + Math.sin(a) * rr * 410;
    ctx.strokeStyle = rgba(i % 3 === 0 ? '#a8f5d9' : '#0c3d50', 0.07 + rng() * 0.05);
    ctx.lineWidth = 6 + rng() * 10;
    ctx.beginPath();
    ctx.arc(px, py, 24 + rng() * 50, rng() * 3, rng() * 2 + 3.6);
    ctx.stroke();
  }

  // Ripple rings / tide pools near edges
  for (const [px, py, rx, ry] of [
    [360, 520, 46, 18],
    [1590, 820, 54, 20],
    [990, 1048, 40, 14],
    [1490, 470, 34, 13],
  ] as const) {
    fillE(ctx, px, py, rx, ry, 0, 'rgba(100,225,220,0.14)', 'rgba(160,240,230,0.25)', 2.5);
    ctx.strokeStyle = 'rgba(190,250,240,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(px - rx * 0.15, py, rx * 0.5, ry * 0.45, 0, 0, TAU);
    ctx.stroke();
  }

  // Paths (sandy trails connecting landmarks)
  const path = (pts: [number, number][], w: number, col: string) => {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const pass of [0, 1]) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i += 2) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      const last = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      ctx.quadraticCurveTo(prev[0], prev[1], last[0], last[1]);
      if (pass === 0) {
        ctx.strokeStyle = 'rgba(8,38,48,0.28)';
        ctx.lineWidth = w + 10;
      } else {
        ctx.strokeStyle = col;
        ctx.lineWidth = w;
      }
      ctx.stroke();
    }
    ctx.restore();
  };
  path([[960, 420], [948, 530], [968, 600], [960, 650]], 52, 'rgba(223,203,154,0.55)');
  path([[900, 665], [800, 600], [690, 548], [610, 505]], 42, 'rgba(223,203,154,0.5)');
  path([[1020, 665], [1140, 605], [1240, 555], [1310, 505]], 42, 'rgba(223,203,154,0.5)');
  path([[930, 710], [860, 770], [770, 826], [700, 872]], 44, 'rgba(223,203,154,0.5)');
  path([[960, 740], [890, 826], [820, 870]], 40, 'rgba(223,203,154,0.46)');

  // Central plaza mosaic
  ctx.save();
  fillC(ctx, 960, 665, 94, 'rgba(10,44,56,0.42)', 'rgba(235,215,160,0.38)', 4);
  fillC(ctx, 960, 665, 80, 'rgba(223,203,154,0.5)', 'rgba(10,44,56,0.35)', 3);
  fillC(ctx, 960, 665, 62, 'rgba(18,76,84,0.45)', 'rgba(235,215,160,0.42)', 3);
  // star compass
  ctx.strokeStyle = 'rgba(255,238,185,0.6)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const r0 = i % 2 === 0 ? 20 : 14;
    const r1 = i % 2 === 0 ? 68 : 46;
    ctx.beginPath();
    ctx.moveTo(960 + Math.cos(a) * r0, 665 + Math.sin(a) * r0);
    ctx.lineTo(960 + Math.cos(a) * r1, 665 + Math.sin(a) * r1);
    ctx.stroke();
  }
  fillC(ctx, 960, 665, 20, 'rgba(127,233,255,0.3)', 'rgba(210,250,255,0.7)', 2.5);
  ctx.restore();

  // Landmark pads
  for (const lm of Object.values(LANDMARKS)) {
    const isLift = lm.id === 'lift';
    const px = lm.x;
    const py = isLift ? lm.y + 38 : lm.y + 16;
    const rx = isLift ? 132 : 84;
    const ry = isLift ? 54 : 38;
    fillE(ctx, px, py + 8, rx + 10, ry + 7, 0, 'rgba(2,16,26,0.35)');
    fillE(ctx, px, py, rx, ry, 0, isLift ? '#1e6170' : '#1a5663', '#0a2b3a', 4.5);
    fillE(ctx, px, py - 3, rx * 0.86, ry * 0.82, 0, isLift ? '#2a7c86' : '#24707a', 'rgba(160,235,220,0.35)', 2.5);
    if (isLift) {
      ctx.strokeStyle = 'rgba(255,215,110,0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(px, py - 3, rx * 0.66, ry * 0.62, 0, 0, TAU);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        fillC(ctx, px + Math.cos(a) * rx * 0.66, py - 3 + Math.sin(a) * ry * 0.62, 4, '#ffe08a', '#7a5a1c', 1.6);
      }
    }
  }
  // Starter farm pad (soft soil + pebbles)
  fillE(ctx, 612, 858, 130, 76, 0, 'rgba(36,28,34,0.28)');
  fillE(ctx, 612, 856, 118, 64, 0, 'rgba(120,92,64,0.28)', 'rgba(230,205,150,0.22)', 2.5);

  // Decorative grass tufts, sea flowers, shells (scattered in safe zones)
  const nearFixed = (x: number, y: number) => {
    if (Math.hypot(x - 960, y - 665) < 118) return true;
    if (x > 505 && x < 720 && y > 760 && y < 930) return true;
    for (const lm of Object.values(LANDMARKS)) if (Math.hypot(x - lm.x, y - lm.y) < 105) return true;
    return false;
  };
  for (let i = 0; i < 95; i++) {
    const a = rng() * TAU;
    const rr = Math.sqrt(rng()) * 0.94;
    const x = cx + Math.cos(a) * rr * 745;
    const y = cy + Math.sin(a) * rr * 425;
    if (!onGround(x, y, 26) || nearFixed(x, y)) continue;
    const kind = rng();
    if (kind < 0.55) {
      // grass tuft
      ctx.strokeStyle = rgba(rng() > 0.5 ? '#74d6a8' : '#4db896', 0.55);
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.moveTo(x + k * 4, y);
        ctx.quadraticCurveTo(x + k * 7 + (rng() - 0.5) * 6, y - 10, x + k * 10 + (rng() - 0.5) * 8, y - 16 - rng() * 5);
        ctx.stroke();
      }
    } else if (kind < 0.82) {
      // little sea flower
      const col = ['#ffb4c4', '#ffe08a', '#b9a4ff', '#8cecff'][Math.floor(rng() * 4)];
      for (let k = 0; k < 5; k++) {
        const aa = (k / 5) * TAU + rng();
        fillC(ctx, x + Math.cos(aa) * 5, y + Math.sin(aa) * 5, 4, rgba(col, 0.85));
      }
      fillC(ctx, x, y, 3.4, '#fff3c4');
    } else {
      // pebble
      fillE(ctx, x, y, 9 + rng() * 6, 5 + rng() * 3, rng(), 'rgba(100,150,155,0.45)', 'rgba(20,60,75,0.35)', 1.6);
    }
  }
  // Larger shells near edges
  for (let i = 0; i < 12; i++) {
    const a = rng() * TAU;
    const x = cx + Math.cos(a) * (640 + rng() * 80);
    const y = cy + Math.sin(a) * (360 + rng() * 50);
    if (!onGround(x, y, 34) || nearFixed(x, y)) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng() * TAU);
    fillE(ctx, 0, 0, 14, 10, 0, '#ffe1c6', 'rgba(90,52,44,0.65)', 2.4);
    ctx.strokeStyle = 'rgba(150,90,70,0.55)';
    ctx.lineWidth = 1.6;
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.moveTo(0, 7);
      ctx.lineTo(k * 8, -7);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Clip done; draw outer rim decorations (coral rocks / fans on the lip)
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy - 4, 830, 502, 0, 0, TAU);
  ctx.ellipse(cx, cy - 8, 792, 464, 0, 0, TAU);
  ctx.clip('evenodd');
  // Note: evenodd clip is not straightforward with two subpaths + clip('evenodd'); draw rim items without clip instead.
  ctx.restore();
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU + 0.12;
    if (Math.sin(a) < -0.78) continue; // leave the top-center open for the Lift
    const px = cx + Math.cos(a) * 804;
    const py = cy - 6 + Math.sin(a) * 476;
    const type = i % 3;
    if (type === 0) {
      // coral fan
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate((rng() - 0.5) * 0.5);
      const col = ['#ff8f9d', '#ffb07a', '#9b8cff'][i % 3];
      ctx.strokeStyle = 'rgba(9,34,46,0.85)';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.moveTo(0, 8);
        ctx.quadraticCurveTo(k * 9, -10, k * 15, -30 - Math.abs(k) * -3);
        ctx.stroke();
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = 5;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.moveTo(0, 8);
        ctx.quadraticCurveTo(k * 9, -10, k * 15, -30 - Math.abs(k) * -3);
        ctx.stroke();
      }
      ctx.restore();
    } else if (type === 1) {
      // round coral boulder
      fillE(ctx, px, py, 22, 16, 0, '#174e5c', '#0a2a39', 4);
      fillE(ctx, px - 5, py - 6, 14, 8, -0.2, 'rgba(90,190,190,0.35)');
    } else {
      // little anemone
      const col = ['#ffd27a', '#ff9bb3', '#8cecff'][i % 3];
      for (let k = 0; k < 5; k++) {
        const aa = -Math.PI / 2 + (k - 2) * 0.35 + Math.sin(i + k) * 0.1;
        fillE(ctx, px + Math.cos(aa) * 14, py + Math.sin(aa) * 14, 5, 11, aa + Math.PI / 2, rgba(col, 0.85), 'rgba(9,34,46,0.8)', 2.2);
      }
      fillC(ctx, px, py, 10, '#1c6670', '#0a2a39', 3);
    }
  }

  townBackdrop = c;
  return c;
}

// ─────────────────────────────────────────────────────────────────────────────
// Dynamic ambient layers (screen-space, drawn around the town)
// ─────────────────────────────────────────────────────────────────────────────
export function drawTownSkyAmbient(ctx: CanvasRenderingContext2D, t: number): void {
  // Light shafts
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 3; i++) {
    const baseX = 1080 + i * 120;
    const sway = Math.sin(t * 0.22 + i * 1.7) * 34;
    const alpha = 0.035 + 0.02 * Math.sin(t * 0.55 + i * 1.3);
    const g = ctx.createLinearGradient(baseX, 0, baseX - 260, 900);
    g.addColorStop(0, rgba('#bff8ff', alpha * 2.2));
    g.addColorStop(0.55, rgba('#9ff4ff', alpha));
    g.addColorStop(1, rgba('#9ff4ff', 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(baseX - 40, -20);
    ctx.lineTo(baseX + 100, -20);
    ctx.lineTo(baseX - 100 + sway, 920);
    ctx.lineTo(baseX - 360 + sway, 920);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Distant jellyfish drifting in the abyss corners
  drawBgJelly(ctx, 70 + Math.sin(t * 0.3) * 18, 300 + Math.sin(t * 0.5) * 20, 1, t, '#a58cff');
  drawBgJelly(ctx, 1528 + Math.sin(t * 0.24 + 2) * 16, 216 + Math.cos(t * 0.44) * 16, 0.72, t, '#7fe9ff');
  drawBgJelly(ctx, 1470 + Math.sin(t * 0.22 + 4) * 22, 712 + Math.sin(t * 0.42) * 14, 0.56, t, '#ffb4e6');

  // Tiny school of fish silhouettes
  ctx.save();
  ctx.fillStyle = 'rgba(5, 28, 42, 0.55)';
  for (let i = 0; i < 7; i++) {
    const fx = 96 + i * 30 + Math.sin(t * 0.5 + i * 0.8) * 22;
    const fy = 158 + Math.sin(i * 1.3) * 24 + Math.sin(t * 1.2 + i) * 6;
    const dir = 1;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(dir, 1);
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 4.2, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-7, 0);
    ctx.lineTo(-14, -4.5);
    ctx.lineTo(-14, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawBgJelly(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, t: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha = 0.35;
  glowCircle(ctx, 0, 0, 80, color, 0.4);
  ctx.fillStyle = rgba(color, 0.6);
  ctx.beginPath();
  ctx.moveTo(-26, 10);
  ctx.bezierCurveTo(-28, -22, -14, -34, 0, -34);
  ctx.bezierCurveTo(14, -34, 28, -22, 26, 10);
  ctx.quadraticCurveTo(13, 17, 0, 10);
  ctx.quadraticCurveTo(-13, 17, -26, 10);
  ctx.fill();
  ctx.strokeStyle = rgba(color, 0.8);
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 9, 12);
    ctx.bezierCurveTo(i * 9 + Math.sin(t * 1.5 + i) * 7, 30, i * 9 - Math.sin(t * 1.2 + i) * 7, 46, i * 9 + Math.sin(t * 1.4 + i) * 5, 62);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawTownForeground(ctx: CanvasRenderingContext2D, t: number): void {
  // Rising foreground bubbles
  ctx.save();
  for (let i = 0; i < 22; i++) {
    const seed = i * 137.51;
    const x = (seed * 3.7) % 1600;
    const speed = 14 + (i % 5) * 6;
    const y = 900 - ((t * speed + i * 97) % 980);
    const r = 2.5 + (i % 4) * 2;
    const a = 0.1 + (i % 3) * 0.07;
    ctx.strokeStyle = rgba('#bff6ff', a * 2.4);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x + Math.sin(t * 0.8 + i) * 14, y, r, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = rgba('#ffffff', a);
    ctx.beginPath();
    ctx.arc(x + Math.sin(t * 0.8 + i) * 14 - r * 0.3, y - r * 0.3, r * 0.28, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Vignette + gentle depth tint
  const v = ctx.createRadialGradient(800, 450, 320, 800, 450, 920);
  v.addColorStop(0, 'rgba(3,16,28,0)');
  v.addColorStop(0.7, 'rgba(3,14,26,0.22)');
  v.addColorStop(1, 'rgba(2,9,18,0.62)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, 1600, 900);
}

// ─────────────────────────────────────────────────────────────────────────────
// Plots & crops
// ─────────────────────────────────────────────────────────────────────────────
export function plotRatio(plot: Plot): number {
  return clamp(plot.growth / CROPS[plot.kind].growTime, 0, 1.25);
}

export function isPlotRipe(plot: Plot): boolean {
  return plot.planted && plot.growth >= CROPS[plot.kind].growTime;
}

export function drawPlotArt(ctx: CanvasRenderingContext2D, plot: Plot, t: number, opts: { highlight?: boolean } = {}): void {
  const crop = CROPS[plot.kind];
  const p = plotRatio(plot);
  const ripe = isPlotRipe(plot);
  const sun = plot.kind === 'sun';
  ctx.save();
  ctx.translate(plot.x, plot.y);

  // Highlight ring when near/interactable
  if (opts.highlight) {
    ctx.save();
    ctx.strokeStyle = rgba(ripe ? '#ffe08a' : '#bff6ff', 0.9);
    ctx.lineWidth = 3.4;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -t * 22;
    ctx.beginPath();
    ctx.ellipse(0, 6, 38, 28, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // Soil bed
  fillE(ctx, 0, 9, 32, 22, 0, 'rgba(2,12,20,0.3)');
  fillE(ctx, 0, 5, 31, 21, 0, sun ? '#6d4636' : '#4c4266', INK, 3.4);
  fillE(ctx, 0, 3.5, 26, 16, 0, plot.watered ? (sun ? '#4a2a25' : '#322a54') : (sun ? '#7c5340' : '#5d5480'));
  // furrows
  ctx.strokeStyle = sun ? 'rgba(50,24,22,0.5)' : 'rgba(24,18,52,0.55)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(-18, 2 + i * 5.5);
    ctx.quadraticCurveTo(0, 5 + i * 5.5, 18, 2 + i * 5.5);
    ctx.stroke();
  }
  // corner pebbles / wood pegs
  for (const [px, py] of [
    [-27, 6],
    [27, 6],
    [-12, -12],
    [12, -12],
  ] as const) {
    fillC(ctx, px, py, 3.8, sun ? '#e6b27c' : '#9fb6e8', INK, 2);
  }
  // watered shimmer
  if (plot.watered && plot.planted) {
    for (let i = 0; i < 3; i++) {
      const gx = -16 + i * 15 + Math.sin(t * 2 + i) * 3;
      fillC(ctx, gx, -2 + (i % 2) * 8, 1.7, rgba('#bff6ff', 0.55 + 0.3 * Math.sin(t * 3 + i)));
    }
  }

  // Crop drawing
  if (plot.planted) {
    const sway = Math.sin(t * 2.2 + plot.x * 0.03) * 2.2;
    const bounce = ripe ? Math.abs(Math.sin(t * 4 + plot.x * 0.02)) * 2.4 : 0;
    ctx.save();
    ctx.translate(0, -bounce);
    if (p < 0.42) {
      // sprouts
      for (const [sx, sc] of [
        [-10, 0.85],
        [8, 1],
      ] as const) {
        ctx.save();
        ctx.translate(sx, 2);
        ctx.scale(sc, sc);
        ctx.strokeStyle = sun ? '#5fcf86' : '#8fb8f2';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(sway * 0.4, -7, sway * 0.6, -14);
        ctx.stroke();
        fillE(ctx, -5 + sway * 0.5, -12, 6, 3.4, -0.5, sun ? '#8be08a' : '#b9d7ff', INK, 2);
        fillE(ctx, 5 + sway * 0.5, -14, 6, 3.4, 0.5, sun ? '#9bea7c' : '#cfe4ff', INK, 2);
        ctx.restore();
      }
    } else if (p < 0.86) {
      // leafy plant with bud
      ctx.save();
      ctx.translate(0, 2);
      // stem
      ctx.strokeStyle = sun ? '#3f9a61' : '#6c8fd8';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(sway, -14, sway * 0.6, -28);
      ctx.stroke();
      const leafCol = sun ? '#8be08a' : '#a9c9ff';
      const leafCol2 = sun ? '#63cb7f' : '#8faef2';
      fillE(ctx, -11 + sway * 0.3, -14, 11, 5.5, -0.55, leafCol, INK, 2.4);
      fillE(ctx, 11 + sway * 0.3, -19, 11, 5.5, 0.55, leafCol2, INK, 2.4);
      fillE(ctx, -8 + sway * 0.5, -25, 8.5, 4.5, -0.7, leafCol2, INK, 2.4);
      // bud
      fillC(ctx, sway * 0.6 + 1, -32, 7, sun ? '#ffd47e' : '#dfeaff', INK, 2.6);
      fillC(ctx, sway * 0.6 - 1, -34, 2.4, '#ffffff');
      ctx.restore();
    } else {
      // ripe crop
      ctx.save();
      ctx.translate(0, 2);
      if (sun) {
        glowCircle(ctx, 0, -28, 44, '#ffb84d', 0.32);
        ctx.strokeStyle = '#3f9a61';
        ctx.lineWidth = 4.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(sway, -12, sway * 0.5, -24);
        ctx.stroke();
        fillE(ctx, -12 + sway * 0.2, -10, 12, 6, -0.5, '#8be08a', INK, 2.4);
        fillE(ctx, 12 + sway * 0.2, -14, 12, 6, 0.5, '#63cb7f', INK, 2.4);
        fillE(ctx, -3 + sway * 0.5, -28, 11, 5.5, -0.5, '#8be08a', INK, 2.4);
        // three glowing berries
        const berries: [number, number, number][] = [
          [-10 + sway * 0.4, -24, 9],
          [10 + sway * 0.4, -26, 8.5],
          [sway * 0.5, -37, 9.5],
        ];
        for (const [bx, by, br] of berries) {
          glowCircle(ctx, bx, by, br * 2.3, '#ffcf6e', 0.38);
          fillC(ctx, bx, by, br, '#ffb84d', INK, 3);
          fillC(ctx, bx - br * 0.3, by - br * 0.32, br * 0.3, '#fff4c8');
          // tiny leaf cap
          fillE(ctx, bx + br * 0.25, by - br * 0.85, br * 0.46, br * 0.24, -0.5, '#63cb7f', INK, 1.8);
        }
      } else {
        glowCircle(ctx, 0, -30, 48, '#9fc9ff', 0.38);
        ctx.strokeStyle = '#7fa8e8';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(sway, -12, sway * 0.5, -26);
        ctx.stroke();
        fillE(ctx, -12 + sway * 0.2, -11, 11, 5.5, -0.5, '#8faef2', INK, 2.4);
        fillE(ctx, 12 + sway * 0.2, -14, 11, 5.5, 0.5, '#a9c9ff', INK, 2.4);
        // moonblooms: star-shaped blossoms
        for (const [bx, by, br, rot] of [
          [-10 + sway * 0.4, -27, 8.5, t * 0.4],
          [9 + sway * 0.4, -32, 9.5, -t * 0.35],
          [sway * 0.5, -42, 9, t * 0.25 + 1],
        ] as const) {
          ctx.save();
          ctx.translate(bx, by);
          ctx.rotate(rot);
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * TAU;
            fillE(ctx, Math.cos(a) * br * 0.72, Math.sin(a) * br * 0.72, br * 0.62, br * 0.36, a, '#bfe0ff', INK, 2.2);
          }
          fillC(ctx, 0, 0, br * 0.42, '#fff3c4', INK, 2);
          ctx.restore();
        }
      }
      ctx.restore();
      // ripe sparkle
      const sp = 0.6 + 0.4 * Math.sin(t * 4 + plot.x);
      ctx.save();
      ctx.globalAlpha = sp;
      drawSparkle(ctx, 24 + Math.sin(t * 2 + plot.x) * 3, -44 + Math.cos(t * 2.6) * 3, 5.5, '#fff3c4');
      ctx.restore();
    }
    ctx.restore();

    // Progress bar above (only while growing)
    if (!ripe) {
      const bw = 42;
      fillRR(ctx, -bw / 2, -58, bw, 8, 4, 'rgba(5,22,34,0.75)', 'rgba(255,244,214,0.35)', 1.5);
      fillRR(ctx, -bw / 2 + 2, -56, Math.max(3, (bw - 4) * clamp(p, 0, 1)), 4, 2, crop.color);
      if (plot.watered) {
        fillC(ctx, bw / 2 + 2, -54, 6.5, '#7fe9ff', INK, 1.8);
        ctx.fillStyle = '#e9fdff';
        ctx.beginPath();
        ctx.arc(bw / 2 + 2, -54, 2.3, 0, TAU);
        ctx.fill();
      }
    }
  } else {
    // empty plot: little mound + seeds
    fillE(ctx, 0, -2, 12, 6, 0, sun ? '#8a6049' : '#6a6092');
    fillC(ctx, -5, -5, 1.8, CREAM, INK, 1.2);
    fillC(ctx, 2, -6, 1.8, CREAM, INK, 1.2);
    fillC(ctx, 6, -3, 1.8, CREAM, INK, 1.2);
  }

  ctx.restore();
}

export function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(8,30,42,0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rr = i % 2 === 0 ? r : r * 0.4;
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// ─────────────────────────────────────────────────────────────────────────────
// Trees & coral rocks
// ─────────────────────────────────────────────────────────────────────────────
const TREE_CANOPIES: { leaf: string; leaf2: string; leaf3: string; trunk: string; pod: string }[] = [
  { leaf: '#4fbf7d', leaf2: '#7fe08f', leaf3: '#2f9a70', trunk: '#8a5d43', pod: '#ffe08a' },
  { leaf: '#3aa9a8', leaf2: '#74e2d1', leaf3: '#237d8b', trunk: '#7e5d4e', pod: '#ffcf6e' },
  { leaf: '#7ac86f', leaf2: '#c4ea7a', leaf3: '#4b9c6e', trunk: '#966143', pod: '#ffb4c4' },
];

const ROCK_COLS: { main: string; light: string; dark: string; glow: string }[] = [
  { main: '#ff8f84', light: '#ffc0ae', dark: '#cf6265', glow: '#ffe08a' },
  { main: '#ff9d7e', light: '#ffd0b5', dark: '#d96f6c', glow: '#8cecff' },
  { main: '#f27f9b', light: '#ffb9c9', dark: '#bf5677', glow: '#ffe08a' },
];

export function drawNodeArt(ctx: CanvasRenderingContext2D, node: NodeInst, t: number, opts: { shake?: number } = {}): void {
  const active = node.regrow <= 0;
  ctx.save();
  ctx.translate(node.x, node.y);
  if (node.kind === 'tree') {
    if (active) {
      drawTreeActive(ctx, node.variant, t, opts.shake ?? 0);
    } else {
      drawTreeStump(ctx, node.variant, t, 1 - node.regrow / (node.maxRegrow || TREE_REGROW));
    }
  } else if (active) {
    drawRockActive(ctx, node.variant, t, opts.shake ?? 0);
  } else {
    drawRockDepleted(ctx, node.variant, t, 1 - node.regrow / (node.maxRegrow || ROCK_REGROW));
  }
  ctx.restore();
}

function drawTreeActive(ctx: CanvasRenderingContext2D, variant: number, t: number, shake: number): void {
  const pal = TREE_CANOPIES[variant % TREE_CANOPIES.length];
  drawShadow(ctx, 0, 6, 34, 11, 0.3);
  ctx.save();
  const sh = shake > 0 ? Math.sin(t * 42) * 5 * shake : 0;
  ctx.rotate(sh * 0.018);
  // trunk
  ctx.beginPath();
  ctx.moveTo(-12, 2);
  ctx.bezierCurveTo(-9, -22, -15, -40, -6, -62);
  ctx.lineTo(10, -62);
  ctx.bezierCurveTo(15, -42, 8, -20, 14, 2);
  ctx.quadraticCurveTo(0, 8, -12, 2);
  ctx.closePath();
  ctx.fillStyle = pal.trunk;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.6;
  ctx.stroke();
  // bark swirl
  ctx.strokeStyle = 'rgba(58,33,24,0.6)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, -22, 7, 0.2, 4.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(1, -42, 4.5, 0.4, 4.2);
  ctx.stroke();
  // roots
  fillE(ctx, -15, 4, 12, 6, -0.25, pal.trunk, INK, 3);
  fillE(ctx, 16, 4, 12, 6, 0.25, pal.trunk, INK, 3);
  // fronds
  const topY = -60;
  const sway = Math.sin(t * 1.5 + variant * 2 + nodeSwaySeed(variant)) * 4 + sh * 0.6;
  const fronds: [number, number, number, string][] = [
    [-1.95, 60, 0.72, pal.leaf3],
    [1.95, 60, 0.72, pal.leaf3],
    [-1.35, 78, 0.62, pal.leaf],
    [1.35, 78, 0.62, pal.leaf],
    [-0.55, 86, 0.56, pal.leaf2],
    [0.55, 86, 0.56, pal.leaf2],
    [0, 94, 0.5, pal.leaf],
  ];
  for (const [ang, len, width, col] of fronds) {
    const a = -Math.PI / 2 + ang * 0.62 + sway * 0.012;
    ctx.save();
    ctx.translate(0, topY);
    ctx.rotate(a + Math.PI / 2);
    // leaf blade points upward in local coords
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-width * 26, -len * 0.35, -width * 24, -len * 0.78, sway, -len);
    ctx.bezierCurveTo(width * 24, -len * 0.78, width * 26, -len * 0.35, 0, 0);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.4;
    ctx.stroke();
    // midrib
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.quadraticCurveTo(sway * 0.4, -len * 0.5, sway, -len + 7);
    ctx.strokeStyle = 'rgba(230,255,220,0.45)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
  }
  // hanging glowing pods
  for (const [dx, dy, r] of [
    [-22, -58, 6],
    [20, -68, 5.2],
    [2, -46, 5],
  ] as const) {
    const px = dx + sway * 0.6;
    const py = dy + Math.sin(t * 2 + dx) * 1.6;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(dx * 0.5, -74);
    ctx.lineTo(px, py - r);
    ctx.stroke();
    glowCircle(ctx, px, py, r * 2.6, pal.pod, 0.4);
    fillC(ctx, px, py, r, pal.pod, INK, 2.2);
    fillC(ctx, px - 1.6, py - 1.8, r * 0.32, '#fffbe8');
  }
  // tiny decorative flowers at base
  fillC(ctx, -19, -4, 3, '#ffb4c4', INK, 1.5);
  fillC(ctx, 21, -2, 2.6, '#8cecff', INK, 1.5);
  ctx.restore();
}

function nodeSwaySeed(variant: number): number {
  return variant * 1.7;
}

function drawTreeStump(ctx: CanvasRenderingContext2D, variant: number, t: number, progress: number): void {
  const pal = TREE_CANOPIES[variant % TREE_CANOPIES.length];
  drawShadow(ctx, 0, 5, 26, 9, 0.25);
  // stump
  fillRR(ctx, -17, -22, 34, 28, 9, pal.trunk, INK, 3.4);
  fillE(ctx, 0, -21, 17, 8.5, 0, '#f4cf9a', INK, 3.2);
  ctx.strokeStyle = '#b98555';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, -21, 9, 4.2, 0, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -21, 3, 0, TAU);
  ctx.stroke();
  // little sprout that grows as regrow progresses
  const grow = clamp(progress, 0.1, 1);
  ctx.strokeStyle = '#5fcf86';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.quadraticCurveTo(3, -24 - 10 * grow, 5, -24 - 18 * grow);
  ctx.stroke();
  fillE(ctx, -3, -25 - 10 * grow, 6.5 * grow, 3.4 * grow, -0.5, '#8be08a', INK, 2);
  fillE(ctx, 8, -24 - 15 * grow, 6.5 * grow, 3.4 * grow, 0.5, '#9bea7c', INK, 2);
  drawRegrowBar(ctx, 0, -52, progress, pal.leaf2);
  // gentle sparkle
  const tw = 0.5 + 0.5 * Math.sin(t * 3 + variant);
  ctx.globalAlpha = 0.5 + tw * 0.5;
  drawSparkle(ctx, 22, -40 + Math.sin(t * 2) * 3, 4.5, '#bff6ff');
  ctx.globalAlpha = 1;
}

function drawRegrowBar(ctx: CanvasRenderingContext2D, x: number, y: number, progress: number, color: string): void {
  const w = 44;
  fillRR(ctx, x - w / 2, y, w, 9, 4.5, 'rgba(5,22,34,0.78)', 'rgba(255,244,214,0.3)', 1.6);
  fillRR(ctx, x - w / 2 + 2, y + 2, Math.max(2, (w - 4) * clamp(progress, 0, 1)), 5, 2.5, color);
}

function drawRockActive(ctx: CanvasRenderingContext2D, variant: number, t: number, shake: number): void {
  const pal = ROCK_COLS[variant % ROCK_COLS.length];
  drawShadow(ctx, 0, 7, 34, 11, 0.28);
  const sh = shake > 0 ? Math.sin(t * 44) * 3.4 * shake : 0;
  ctx.save();
  ctx.translate(sh, 0);
  const crystals: [number, number, number, number, number][] = [
    [-19, 2, 19, 46, -0.22],
    [15, 2, 21, 58, 0.2],
    [-1, 4, 22, 38, 0.02],
    [-31, 6, 12, 24, -0.45],
    [31, 6, 12, 27, 0.42],
  ];
  for (const [cx, cy, cw, ch, rot] of crystals) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(-cw / 2, 0);
    ctx.quadraticCurveTo(-cw * 0.62, -ch * 0.45, -cw * 0.22, -ch);
    ctx.quadraticCurveTo(0, -ch * 1.1, cw * 0.22, -ch);
    ctx.quadraticCurveTo(cw * 0.62, -ch * 0.45, cw / 2, 0);
    ctx.closePath();
    ctx.fillStyle = pal.main;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.4;
    ctx.stroke();
    // facet highlight
    ctx.beginPath();
    ctx.moveTo(-cw * 0.12, -ch * 0.9);
    ctx.quadraticCurveTo(-cw * 0.36, -ch * 0.46, -cw * 0.28, -ch * 0.12);
    ctx.lineTo(cw * 0.02, -ch * 0.18);
    ctx.lineTo(cw * 0.14, -ch * 0.88);
    ctx.closePath();
    ctx.fillStyle = pal.light;
    ctx.globalAlpha = 0.75;
    ctx.fill();
    ctx.globalAlpha = 1;
    // glowing vein
    ctx.beginPath();
    ctx.moveTo(cw * 0.12, -ch * 0.55);
    ctx.lineTo(cw * 0.02, -ch * 0.35);
    ctx.lineTo(cw * 0.16, -ch * 0.16);
    ctx.strokeStyle = pal.glow;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }
  // base pebbles + sparkle
  fillE(ctx, 0, 5, 38, 10, 0, pal.dark, INK, 3.2);
  const tw = 0.5 + 0.5 * Math.sin(t * 3.4 + variant * 2);
  ctx.globalAlpha = 0.55 + 0.45 * tw;
  drawSparkle(ctx, 24, -50 + Math.sin(t * 2.2) * 3, 5.5, '#fff3c4');
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawRockDepleted(ctx: CanvasRenderingContext2D, variant: number, t: number, progress: number): void {
  const pal = ROCK_COLS[variant % ROCK_COLS.length];
  drawShadow(ctx, 0, 5, 24, 8, 0.24);
  fillE(ctx, -14, 2, 13, 9, -0.3, pal.dark, INK, 3);
  fillE(ctx, 13, 4, 15, 8, 0.25, pal.main, INK, 3);
  fillE(ctx, 2, -2, 10, 7, 0, pal.light, INK, 2.8);
  // glowing re-forming nub
  glowCircle(ctx, 2, -18, 18 + Math.sin(t * 3) * 4, pal.glow, 0.35 + progress * 0.25);
  fillC(ctx, 2, -17, 5 + progress * 3, pal.light, INK, 2.4);
  drawRegrowBar(ctx, 0, -42, progress, pal.light);
  ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 3 + variant);
  drawSparkle(ctx, 20, -30 + Math.sin(t * 2) * 3, 4.2, '#fff3c4');
  ctx.globalAlpha = 1;
}

// ─────────────────────────────────────────────────────────────────────────────
// Landmarks
// ─────────────────────────────────────────────────────────────────────────────
export function drawLiftArt(ctx: CanvasRenderingContext2D, t: number, opts: { pulse?: number } = {}): void {
  const x = LANDMARKS.lift.x;
  const y = LANDMARKS.lift.y;
  const pulse = opts.pulse ?? 0;
  ctx.save();
  ctx.translate(x, y);

  // ambient glow behind
  glowCircle(ctx, 0, -92, 190, '#8cecff', 0.2 + pulse * 0.08);

  // central chain to the world above
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(0, -128);
  ctx.lineTo(0, -380);
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const ly = -142 - i * 21;
    const even = i % 2 === 0;
    fillE(ctx, 0, ly, even ? 6.5 : 3.6, 10, 0, even ? '#ffd76e' : '#c8954e', INK, 2.8);
  }
  ctx.restore();
  // top finial (visible when camera near top)
  glowCircle(ctx, 0, -348, 80, '#ffe08a', 0.3);
  fillC(ctx, 0, -348, 20, '#ffe08a', INK, 4);
  fillC(ctx, -5, -354, 6, '#fffbe8');
  ctx.beginPath();
  ctx.moveTo(-16, -366);
  ctx.lineTo(-22, -386);
  ctx.lineTo(-6, -374);
  ctx.lineTo(0, -392);
  ctx.lineTo(6, -374);
  ctx.lineTo(22, -386);
  ctx.lineTo(16, -366);
  ctx.closePath();
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.4;
  ctx.stroke();

  // Base plinth
  fillE(ctx, 0, 36, 106, 38, 0, 'rgba(2,12,20,0.35)');
  ctx.beginPath();
  ctx.moveTo(-102, 14);
  ctx.lineTo(-86, 46);
  ctx.quadraticCurveTo(0, 68, 86, 46);
  ctx.lineTo(102, 14);
  ctx.closePath();
  ctx.fillStyle = '#194f62';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.5;
  ctx.stroke();
  fillE(ctx, 0, 14, 102, 36, 0, '#2a7886', INK, 4.5);
  ctx.strokeStyle = 'rgba(255,215,110,0.7)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(0, 14, 82, 27, 0, 0, TAU);
  ctx.stroke();
  // rune lights on plinth
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3;
    const lx = Math.cos(a) * 70;
    const ly = 14 + Math.sin(a) * 21;
    fillC(ctx, lx, ly, 4, rgba('#8cecff', 0.65 + 0.35 * Math.sin(t * 3 + i)), '#0c3342', 1.8);
  }

  // Side pillars
  for (const side of [-1, 1]) {
    const px = side * 70;
    // pillar body
    fillRR(ctx, px - 15, -152, 30, 166, 12, '#2b7787', INK, 4.5);
    fillRR(ctx, px - 9, -142, 9, 142, 4.5, 'rgba(170,245,235,0.28)');
    // gold bands
    fillRR(ctx, px - 18, -116, 36, 12, 5, GOLD, INK, 3);
    fillRR(ctx, px - 18, -36, 36, 12, 5, GOLD, INK, 3);
    // pillar lamp
    const lc = side < 0 ? '#ffcf6e' : '#8cecff';
    glowCircle(ctx, px, -78, 30 + Math.sin(t * 2.6 + side) * 4, lc, 0.45);
    fillC(ctx, px, -78, 8.5, lc, INK, 3);
    fillC(ctx, px - 2.5, -80.5, 2.6, '#ffffff');
    // cap
    fillRR(ctx, px - 20, -164, 40, 18, 7, '#ffd76e', INK, 4);
  }

  // Top arch beam with shell crest
  ctx.beginPath();
  ctx.moveTo(-94, -168);
  ctx.quadraticCurveTo(0, -208, 94, -168);
  ctx.lineTo(94, -146);
  ctx.quadraticCurveTo(0, -184, -94, -146);
  ctx.closePath();
  ctx.fillStyle = '#2f8491';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.5;
  ctx.stroke();
  // hanging lamps
  for (const side of [-1, 1]) {
    const lx = side * 50;
    const ly = -156 + Math.sin(t * 2.2 + side) * 2;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(lx, -170);
    ctx.lineTo(lx, ly - 8);
    ctx.stroke();
    glowCircle(ctx, lx, ly + 2, 22, '#ffe08a', 0.42);
    fillC(ctx, lx, ly + 2, 7.5, '#ffe08a', INK, 2.8);
  }
  // central crest shell + pearl
  glowCircle(ctx, 0, -190, 38 + pulse * 10, '#ffe08a', 0.42);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI + (i + 0.5) * (Math.PI / 5);
    fillE(ctx, Math.cos(a) * 16, -190 + Math.sin(a) * 12, 12, 7, a + Math.PI / 2, '#ffbf8e', INK, 2.8);
  }
  fillC(ctx, 0, -188, 10, '#ffe08a', INK, 3);
  fillC(ctx, -3, -191, 3, '#fffbe8');

  // Glass capsule (bobs gently)
  const bob = Math.sin(t * 1.5) * 4 + pulse * Math.sin(t * 6) * 2;
  ctx.save();
  ctx.translate(0, bob);
  // rails
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-39, -140);
  ctx.lineTo(-39, 8);
  ctx.moveTo(39, -140);
  ctx.lineTo(39, 8);
  ctx.stroke();
  // capsule frame
  fillRR(ctx, -38, -142, 76, 150, 26, '#d9a55a', INK, 4.8);
  // glass
  const gg = ctx.createLinearGradient(0, -132, 0, 0);
  gg.addColorStop(0, '#bff6f9');
  gg.addColorStop(0.5, '#65cdd4');
  gg.addColorStop(1, '#2b7b94');
  fillRR(ctx, -30, -134, 60, 134, 21, gg, INK, 3.4);
  // inner warm glow & little bench
  glowCircle(ctx, 0, -40, 40, '#ffe08a', 0.38 + 0.08 * Math.sin(t * 2.5));
  fillRR(ctx, -20, -22, 40, 10, 4, '#1f5d6c', INK, 2.6);
  fillRR(ctx, -24, -72, 48, 8, 4, '#2e7e8b', INK, 2.4);
  // hanging lantern inside
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, -128);
  ctx.lineTo(0, -98);
  ctx.stroke();
  glowCircle(ctx, 0, -88, 20, '#ffe08a', 0.6);
  fillC(ctx, 0, -88, 8, '#ffe08a', INK, 2.6);
  // glass highlight streaks
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-20, -118);
  ctx.lineTo(-20, -72);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.24)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-20, -42);
  ctx.lineTo(-20, -24);
  ctx.stroke();
  // gold roof cap on capsule
  fillRR(ctx, -42, -148, 84, 18, 8, '#f0be6a', INK, 4);
  fillC(ctx, 0, -155, 8, '#ffe08a', INK, 3);
  // down/up indicator
  fillE(ctx, 0, -112, 5, 4.5, 0, rgba('#ffe08a', 0.65 + 0.3 * Math.sin(t * 4)));
  ctx.restore();

  // Floating sparkles around the lift
  for (let i = 0; i < 5; i++) {
    const a = t * 0.6 + i * 1.26;
    const sx = Math.cos(a) * (92 + Math.sin(t + i) * 8);
    const sy = -84 + Math.sin(a * 1.4) * 56;
    ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 3 + i);
    drawSparkle(ctx, sx, sy, 5, i % 2 === 0 ? '#ffe08a' : '#bff6ff');
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

export function drawNestArt(ctx: CanvasRenderingContext2D, t: number, eggs: number[]): void {
  const x = LANDMARKS.nest.x;
  const y = LANDMARKS.nest.y;
  const hasEgg = eggs.length > 0;
  ctx.save();
  ctx.translate(x, y);
  if (hasEgg) glowCircle(ctx, 0, -44, 116, '#ffe08a', 0.34 + 0.1 * Math.sin(t * 3));

  // back shell arch / cozy dome
  ctx.beginPath();
  ctx.moveTo(-78, 6);
  ctx.bezierCurveTo(-86, -72, -42, -112, 0, -112);
  ctx.bezierCurveTo(42, -112, 86, -72, 78, 6);
  ctx.closePath();
  const sg = ctx.createLinearGradient(0, -112, 0, 6);
  sg.addColorStop(0, '#5cc2c8');
  sg.addColorStop(0.6, '#2f8fa3');
  sg.addColorStop(1, '#1f657c');
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.6;
  ctx.stroke();
  // shell ribs
  ctx.strokeStyle = 'rgba(191,246,249,0.35)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    if (i === 0) continue;
    ctx.beginPath();
    ctx.moveTo(i * 12, -108 + Math.abs(i) * 12);
    ctx.quadraticCurveTo(i * 36, -62, i * 42, 0);
    ctx.stroke();
  }
  // arch opening
  ctx.beginPath();
  ctx.moveTo(-50, 4);
  ctx.bezierCurveTo(-52, -54, -28, -82, 0, -82);
  ctx.bezierCurveTo(28, -82, 52, -54, 50, 4);
  ctx.closePath();
  ctx.fillStyle = hasEgg ? '#4a385c' : '#1b4a60';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.8;
  ctx.stroke();
  if (hasEgg) glowCircle(ctx, 0, -36, 64, '#ffcf6e', 0.4);

  // hanging star mobile
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(0, -110);
  ctx.lineTo(0, -92);
  ctx.stroke();
  ctx.save();
  ctx.translate(0, -84 + Math.sin(t * 2) * 2);
  drawSparkle(ctx, 0, 0, 9, '#ffe08a');
  ctx.restore();

  // nest bowl (woven)
  ctx.beginPath();
  ctx.moveTo(-74, 4);
  ctx.quadraticCurveTo(-62, 44, 0, 46);
  ctx.quadraticCurveTo(62, 44, 74, 4);
  ctx.quadraticCurveTo(42, 16, 0, 14);
  ctx.quadraticCurveTo(-42, 16, -74, 4);
  ctx.closePath();
  ctx.fillStyle = '#c68d58';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.4;
  ctx.stroke();
  // weave strokes
  ctx.strokeStyle = 'rgba(88,50,32,0.55)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 16, 16 + Math.abs(i) * 2);
    ctx.quadraticCurveTo(i * 20, 32, i * 13 + 6, 42);
    ctx.stroke();
  }
  // cushion
  fillE(ctx, 0, 10, 56, 14, 0, '#f4b7a4', INK, 3.4);
  fillE(ctx, -12, 6, 30, 6, -0.08, 'rgba(255,240,220,0.3)');

  // eggs
  if (hasEgg) {
    const eggPositions: [number, number, number][] = [
      [-20, -16, 1],
      [18, -12, 0.86],
      [0, -26, 0.92],
    ];
    const count = Math.min(eggs.length, 3);
    for (let i = 0; i < count; i++) {
      const [ex, ey, es] = eggPositions[i];
      const wob = Math.sin(t * 7 + i * 1.8) * 0.09 * (0.6 + 0.4 * Math.sin(t * 2 + i));
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(wob);
      ctx.scale(es, es);
      glowCircle(ctx, 0, 0, 38, i === 0 ? '#ffe08a' : '#b9a4ff', 0.4);
      ctx.beginPath();
      ctx.moveTo(0, -28);
      ctx.bezierCurveTo(17, -28, 24, -6, 22, 8);
      ctx.bezierCurveTo(20, 22, 9, 27, 0, 27);
      ctx.bezierCurveTo(-9, 27, -20, 22, -22, 8);
      ctx.bezierCurveTo(-24, -6, -17, -28, 0, -28);
      ctx.closePath();
      ctx.fillStyle = '#fff1d0';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.6;
      ctx.stroke();
      // spots
      fillE(ctx, -9, -4, 6, 4.2, -0.5, '#ffcf6e');
      fillE(ctx, 10, 8, 5.4, 3.6, 0.4, '#ff9bb3');
      fillE(ctx, -4, 15, 4, 2.8, 0.2, '#8cecff');
      // highlight
      fillE(ctx, -9, -15, 3.6, 6.5, -0.5, 'rgba(255,255,255,0.85)');
      ctx.restore();
    }
  } else {
    // empty nest: tiny sleeping shell & starfish
    fillE(ctx, -12, 2, 15, 8, -0.2, '#ffe3c4', INK, 2.8);
    drawSparkle(ctx, 22, 0, 7, '#ffb4c4');
  }

  // side trinkets
  fillC(ctx, -68, 22, 7, '#ffd76e', INK, 2.6);
  fillC(ctx, 67, 25, 6, '#8cecff', INK, 2.4);
  // little sign post
  ctx.save();
  ctx.translate(74, 4);
  ctx.rotate(0.08);
  fillRR(ctx, -3, -44, 6, 48, 3, '#a96538', INK, 2.6);
  fillRR(ctx, -15, -52, 36, 22, 6, '#f0c987', INK, 2.8);
  fillE(ctx, 3, -41, 6, 8, 0, '#fff1d0', INK, 2);
  ctx.restore();
  ctx.restore();
}

export function drawAltarArt(ctx: CanvasRenderingContext2D, t: number, opts: { glow?: number } = {}): void {
  const x = LANDMARKS.altar.x;
  const y = LANDMARKS.altar.y;
  const glow = opts.glow ?? 0;
  ctx.save();
  ctx.translate(x, y);

  glowCircle(ctx, 0, -58, 120 + glow * 8, '#ffcf6e', 0.24 + glow * 0.08 + 0.04 * Math.sin(t * 2));

  // stepped pedestal
  fillE(ctx, 0, 26, 76, 24, 0, 'rgba(2,12,20,0.35)');
  ctx.beginPath();
  ctx.moveTo(-70, 4);
  ctx.lineTo(-58, 30);
  ctx.quadraticCurveTo(0, 46, 58, 30);
  ctx.lineTo(70, 4);
  ctx.closePath();
  ctx.fillStyle = '#1b5265';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.4;
  ctx.stroke();
  fillE(ctx, 0, 4, 70, 25, 0, '#2d7e8b', INK, 4.2);
  fillE(ctx, 0, 0, 48, 17, 0, '#3b96a0', INK, 3.2);

  // back coral arch
  ctx.beginPath();
  ctx.moveTo(-52, 0);
  ctx.bezierCurveTo(-62, -66, -38, -108, 0, -108);
  ctx.bezierCurveTo(38, -108, 62, -66, 52, 0);
  ctx.lineTo(32, 0);
  ctx.bezierCurveTo(36, -46, 24, -72, 0, -72);
  ctx.bezierCurveTo(-24, -72, -36, -46, -32, 0);
  ctx.closePath();
  const ag = ctx.createLinearGradient(0, -108, 0, 0);
  ag.addColorStop(0, '#ffbf9c');
  ag.addColorStop(0.5, '#ef8f8a');
  ag.addColorStop(1, '#b35d76');
  ctx.fillStyle = ag;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.4;
  ctx.stroke();
  // coral nubs on arch
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI * 0.86 + i * 0.36;
    const px = Math.cos(a) * 52;
    const py = -48 + Math.sin(a) * 56;
    fillC(ctx, px, py, 7, i % 2 === 0 ? '#ffd76e' : '#8cecff', INK, 2.4);
  }

  // altar block
  fillRR(ctx, -34, -26, 68, 42, 12, '#3a8d99', INK, 4.2);
  fillRR(ctx, -27, -32, 54, 16, 7, '#55b2b4', INK, 3.4);
  // runes emblem: sword + pearl
  ctx.strokeStyle = '#ffe08a';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.lineTo(0, 6);
  ctx.moveTo(-8, -4);
  ctx.lineTo(8, -4);
  ctx.stroke();
  fillC(ctx, 0, -20, 4.5, '#ffe08a', INK, 2);
  // little offertory bowls
  fillE(ctx, -48, 4, 12, 6, 0, '#ffd76e', INK, 2.6);
  fillE(ctx, 48, 4, 12, 6, 0, '#8cecff', INK, 2.6);

  // floating pearl
  const hover = Math.sin(t * 1.8) * 5;
  const py = -78 + hover;
  glowCircle(ctx, 0, py, 44 + glow * 10, '#ffe08a', 0.5 + 0.12 * Math.sin(t * 3));
  fillC(ctx, 0, py, 18, '#fff1b8', INK, 4.2);
  fillC(ctx, 0, py, 13, '#ffe08a');
  fillC(ctx, -5, py - 6, 5, '#ffffff');
  fillC(ctx, 6, py + 6, 2.6, '#fff7dd');
  // orbiting motes
  for (let i = 0; i < 3; i++) {
    const a = t * 1.4 + i * 2.09;
    const ox = Math.cos(a) * 34;
    const oy = py + Math.sin(a) * 12;
    ctx.globalAlpha = 0.75;
    drawSparkle(ctx, ox, oy, 5, i === 1 ? '#8cecff' : '#ffe08a');
  }
  ctx.globalAlpha = 1;
  // light beam
  const beam = ctx.createLinearGradient(0, py - 12, 0, -150);
  beam.addColorStop(0, 'rgba(255,224,138,0.28)');
  beam.addColorStop(1, 'rgba(255,224,138,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(-14, py - 12);
  ctx.lineTo(-34, -160);
  ctx.lineTo(34, -160);
  ctx.lineTo(14, py - 12);
  ctx.closePath();
  ctx.fill();
  // small sign
  ctx.save();
  ctx.translate(-74, 6);
  ctx.rotate(-0.08);
  fillRR(ctx, -3, -42, 6, 46, 3, '#a96538', INK, 2.6);
  fillRR(ctx, -17, -52, 34, 22, 6, '#f0c987', INK, 2.8);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(0, -47);
  ctx.lineTo(0, -35);
  ctx.moveTo(-6, -41);
  ctx.lineTo(6, -41);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

// ─────────────────────────────────────────────────────────────────────────────
// Player-built structures
// ─────────────────────────────────────────────────────────────────────────────
export function drawBuildingArt(ctx: CanvasRenderingContext2D, b: BuildingInst, t: number): void {
  ctx.save();
  ctx.translate(b.x, b.y);
  if (!b.built) {
    drawScaffold(ctx, b.type, t, b.progress);
    ctx.restore();
    return;
  }
  switch (b.type) {
    case 'kelpPlot':
    case 'moonPlot':
      drawPlotTray(ctx, b.type === 'kelpPlot' ? 'sun' : 'moon', t);
      break;
    case 'lumberCamp':
      drawLumberCamp(ctx, t);
      break;
    case 'coralQuarry':
      drawCoralQuarry(ctx, t);
      break;
    case 'tideLantern':
      drawTideLantern(ctx, t);
      break;
    case 'pearlFountain':
      drawPearlFountain(ctx, t);
      break;
    case 'trainingRing':
      drawTrainingRing(ctx, t);
      break;
  }
  ctx.restore();
}

function drawPlotTray(ctx: CanvasRenderingContext2D, kind: CropKind, t: number): void {
  const sun = kind === 'sun';
  drawShadow(ctx, 0, 26, 82, 22, 0.28);
  // wooden/coral raised bed tray
  fillRR(ctx, -80, -22, 160, 62, 20, sun ? '#9d6a45' : '#5f5a8f', INK, 4.2);
  fillRR(ctx, -72, -16, 144, 48, 16, sun ? '#b98052' : '#7a76b0', INK, 3);
  // planks
  ctx.strokeStyle = sun ? 'rgba(82,48,28,0.45)' : 'rgba(36,32,82,0.45)';
  ctx.lineWidth = 2.6;
  for (const px of [-36, 0, 36]) {
    ctx.beginPath();
    ctx.moveTo(px, -12);
    ctx.lineTo(px, 28);
    ctx.stroke();
  }
  // top trim
  fillRR(ctx, -80, -26, 160, 13, 6.5, sun ? '#c58c5b' : '#8f8ac8', INK, 3.4);
  // corner posts
  for (const side of [-1, 1]) {
    fillRR(ctx, side * 76 - 6, -32, 12, 26, 5, sun ? '#7f5539' : '#55508a', INK, 3);
    fillC(ctx, side * 76, -34, 5.5, sun ? '#ffd76e' : '#bfe0ff', INK, 2.2);
  }
  // little sign stake
  fillRR(ctx, 66, -64, 5, 42, 2.5, '#7b4f32', INK, 2.4);
  fillRR(ctx, 48, -76, 42, 26, 8, sun ? '#ffe0a3' : '#d7e4ff', INK, 3);
  if (sun) {
    fillC(ctx, 69, -63, 6.5, '#ffb84d', INK, 2.2);
    fillC(ctx, 67, -65, 2, '#fff4c8');
  } else {
    ctx.save();
    ctx.translate(69, -63);
    drawSparkle(ctx, 0, 0, 8, '#8fb8f2');
    ctx.restore();
  }
  // watering can
  ctx.save();
  ctx.translate(-64, -42);
  fillRR(ctx, -10, -9, 20, 17, 5, '#7fd8e8', INK, 2.6);
  ctx.beginPath();
  ctx.moveTo(9, -2);
  ctx.lineTo(19, -9);
  ctx.lineTo(22, -5);
  ctx.lineTo(12, 3);
  ctx.closePath();
  ctx.fillStyle = '#7fd8e8';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-11, -3, 7, 2, 4.6);
  ctx.stroke();
  // spout droplet
  ctx.fillStyle = '#8cecff';
  ctx.beginPath();
  ctx.arc(24, 1 + (Math.sin(t * 5) + 1) * 2, 2, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawLumberCamp(ctx: CanvasRenderingContext2D, t: number): void {
  drawShadow(ctx, 0, 26, 68, 20, 0.3);
  // log pile (left)
  for (let i = 0; i < 3; i++) {
    const lx = -46 + (i % 2) * 24 + (i === 2 ? 12 : 0);
    const ly = 12 - Math.floor(i / 2) * 16;
    fillE(ctx, lx, ly, 15, 11, 0, '#b97a46', INK, 3.2);
    fillE(ctx, lx + 8, ly, 8.5, 10, 0, '#f2cb92', INK, 2.8);
    ctx.strokeStyle = '#b97a46';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(lx + 8, ly, 4, 0, TAU);
    ctx.stroke();
  }
  // back posts
  for (const px of [-38, 38]) {
    fillRR(ctx, px - 5, -68, 10, 88, 4, '#8c5a3c', INK, 3.4);
  }
  // leaf roof
  ctx.beginPath();
  ctx.moveTo(-64, -48);
  ctx.bezierCurveTo(-44, -92, 20, -102, 58, -78);
  ctx.quadraticCurveTo(74, -66, 66, -42);
  ctx.quadraticCurveTo(44, -54, 24, -46);
  ctx.quadraticCurveTo(4, -58, -18, -44);
  ctx.quadraticCurveTo(-40, -54, -64, -48);
  ctx.closePath();
  ctx.fillStyle = '#63b47a';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-46, -64);
  ctx.quadraticCurveTo(0, -84, 52, -68);
  ctx.strokeStyle = '#a2e393';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.stroke();
  // workbench
  fillRR(ctx, -30, -26, 62, 10, 4, '#c58c5b', INK, 3.2);
  fillRR(ctx, -24, -16, 8, 30, 3, '#8c5a3c', INK, 2.8);
  fillRR(ctx, 20, -16, 8, 30, 3, '#8c5a3c', INK, 2.8);
  // axe in stump
  fillE(ctx, 10, 14, 17, 9, 0, '#8c5a3c', INK, 3.2);
  fillE(ctx, 10, 11, 13, 6, 0, '#f2cb92', INK, 2.4);
  ctx.save();
  ctx.translate(10, 8);
  ctx.rotate(0.35 + Math.sin(t * 2) * 0.03);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(10, -34);
  ctx.stroke();
  ctx.strokeStyle = '#b97a46';
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(4, -34);
  ctx.quadraticCurveTo(22, -44, 28, -26);
  ctx.lineTo(8, -22);
  ctx.closePath();
  ctx.fillStyle = '#cfe4ee';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
  // hanging lantern
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(44, -56);
  ctx.lineTo(44, -42 + Math.sin(t * 2) * 1.5);
  ctx.stroke();
  glowCircle(ctx, 44, -34, 24, '#ffe08a', 0.42);
  fillRR(ctx, 38, -42, 12, 16, 5, '#ffe08a', INK, 2.6);
  // banner with leaf
  fillRR(ctx, -60, -42, 22, 30, 5, '#ffcf6e', INK, 2.6);
  fillE(ctx, -49, -27, 7, 4, -0.5, '#3f8f5f');
}

function drawCoralQuarry(ctx: CanvasRenderingContext2D, t: number): void {
  drawShadow(ctx, 0, 26, 68, 20, 0.3);
  // canopy
  for (const px of [-46, 46]) {
    fillRR(ctx, px - 4, -64, 8, 86, 3.5, '#a96538', INK, 3.2);
  }
  ctx.beginPath();
  ctx.moveTo(-66, -58);
  ctx.quadraticCurveTo(0, -98, 66, -58);
  ctx.quadraticCurveTo(36, -44, 0, -50);
  ctx.quadraticCurveTo(-36, -44, -66, -58);
  ctx.closePath();
  ctx.fillStyle = '#ff9c8a';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.2;
  ctx.stroke();
  ctx.strokeStyle = '#ffd0ba';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-48, -62);
  ctx.quadraticCurveTo(0, -82, 48, -62);
  ctx.stroke();
  // striped awning edge
  for (let i = -2; i <= 2; i++) {
    fillE(ctx, i * 22, -50 - (2 - Math.abs(i)) * 2, 10, 8, 0, i % 2 === 0 ? '#ffe0a3' : '#ff8678', INK, 2.6);
  }
  // stacked coral slabs (back-right)
  for (let i = 0; i < 3; i++) {
    fillRR(ctx, 14 + i * 3, 8 - i * 15, 42 - i * 6, 15, 6, i % 2 === 0 ? '#ff8f84' : '#ffb39f', INK, 3.2);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(20 + i * 3, 12 - i * 15);
    ctx.lineTo(44 - i * 5, 12 - i * 15);
    ctx.stroke();
  }
  // block being cut (left)
  ctx.save();
  ctx.translate(-28, 4);
  fillRR(ctx, -20, -20, 40, 32, 9, '#ff9d8d', INK, 3.6);
  fillRR(ctx, -14, -15, 16, 9, 4, '#ffd0be');
  // pickaxe leaning
  ctx.save();
  ctx.translate(18, 0);
  ctx.rotate(0.35 + Math.sin(t * 2.2) * 0.04);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(6, -38);
  ctx.stroke();
  ctx.strokeStyle = '#b8794b';
  ctx.lineWidth = 3.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-12, -40);
  ctx.quadraticCurveTo(8, -54, 26, -38);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7.5;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#ff9184';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  // little sign
  fillRR(ctx, 56, -22, 22, 28, 6, '#ffe0a3', INK, 2.8);
  ctx.save();
  ctx.translate(67, -8);
  ctx.rotate(0.6);
  ctx.strokeStyle = '#a14e4e';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-6, 6);
  ctx.lineTo(6, -6);
  ctx.stroke();
  ctx.restore();
}

function drawTideLantern(ctx: CanvasRenderingContext2D, t: number): void {
  drawShadow(ctx, 0, 14, 34, 12, 0.3);
  const flick = 0.8 + 0.2 * Math.sin(t * 5.2) * Math.sin(t * 2.1);
  glowCircle(ctx, 0, -56, 100 + flick * 14, '#ffe08a', 0.26 + flick * 0.08);
  // light pool on ground
  const pool = ctx.createRadialGradient(0, 12, 4, 0, 12, 72);
  pool.addColorStop(0, 'rgba(255,224,138,0.26)');
  pool.addColorStop(1, 'rgba(255,224,138,0)');
  ctx.fillStyle = pool;
  ctx.fillRect(-80, -10, 160, 60);
  // base
  fillE(ctx, 0, 12, 26, 11, 0, '#2a6f7f', INK, 3.6);
  fillRR(ctx, -10, -68, 20, 80, 8, '#357f8e', INK, 3.8);
  fillRR(ctx, -4, -62, 7, 66, 3.5, 'rgba(180,250,240,0.35)');
  // curved top bracket
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -68);
  ctx.quadraticCurveTo(0, -104, 32, -96);
  ctx.stroke();
  ctx.strokeStyle = '#357f8e';
  ctx.lineWidth = 4.4;
  ctx.stroke();
  // lantern
  const sway = Math.sin(t * 1.7) * 2.5;
  ctx.save();
  ctx.translate(32 + sway * 0.4, -94);
  ctx.rotate(Math.sin(t * 1.7) * 0.06);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 8);
  ctx.stroke();
  // cap
  ctx.beginPath();
  ctx.moveTo(-15, 18);
  ctx.lineTo(0, 8);
  ctx.lineTo(15, 18);
  ctx.closePath();
  ctx.fillStyle = '#d9a55a';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.stroke();
  // chamber
  fillRR(ctx, -13, 18, 26, 36, 11, rgba('#ffe08a', 0.78 + 0.2 * flick), INK, 3.4);
  glowCircle(ctx, 0, 36, 36, '#ffe08a', 0.45 * flick);
  // inner flame pearl
  fillC(ctx, 0, 37, 8.5, '#fff6cf', INK, 2.4);
  fillC(ctx, -2.5, 34.5, 2.6, '#ffffff');
  // bars
  ctx.strokeStyle = 'rgba(70,44,26,0.65)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, 19);
  ctx.lineTo(0, 52);
  ctx.stroke();
  // bottom cap
  fillRR(ctx, -15, 52, 30, 9, 4.5, '#d9a55a', INK, 3);
  // tassel
  ctx.strokeStyle = '#ff9bb3';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(0, 61);
  ctx.lineTo(0, 72 + Math.sin(t * 3) * 2);
  ctx.stroke();
  ctx.restore();
  // floating motes
  for (let i = 0; i < 4; i++) {
    const a = t * 0.7 + i * 1.57;
    ctx.globalAlpha = 0.35 + 0.35 * Math.sin(t * 2.4 + i);
    fillC(ctx, Math.cos(a) * 28 + 16, -42 + Math.sin(a * 1.3) * 24, 2.8, '#fff3c4');
  }
  ctx.globalAlpha = 1;
}

function drawPearlFountain(ctx: CanvasRenderingContext2D, t: number): void {
  drawShadow(ctx, 0, 24, 58, 18, 0.3);
  glowCircle(ctx, 0, -58, 92, '#8cecff', 0.25 + 0.05 * Math.sin(t * 2));
  // lower shell basin
  ctx.beginPath();
  ctx.moveTo(-56, 0);
  ctx.quadraticCurveTo(-50, 32, 0, 34);
  ctx.quadraticCurveTo(50, 32, 56, 0);
  ctx.quadraticCurveTo(0, 14, -56, 0);
  ctx.closePath();
  ctx.fillStyle = '#3a93a5';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.2;
  ctx.stroke();
  fillE(ctx, 0, 0, 56, 17, 0, '#7fe2e6', INK, 3.8);
  fillE(ctx, 0, 2, 44, 11, 0, '#bff7f6');
  // water shimmer
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(0, 2, 22 + Math.sin(t * 3) * 5, 5, 0, 0.2, 2.4);
  ctx.stroke();
  // central column
  fillRR(ctx, -11, -44, 22, 48, 9, '#27788e', INK, 3.8);
  fillRR(ctx, -5, -38, 7, 38, 3.5, 'rgba(180,250,250,0.35)');
  fillE(ctx, 0, -44, 30, 11, 0, '#4fb6c1', INK, 3.4);
  // upper bowl
  ctx.beginPath();
  ctx.moveTo(-28, -52);
  ctx.quadraticCurveTo(-22, -34, 0, -34);
  ctx.quadraticCurveTo(22, -34, 28, -52);
  ctx.closePath();
  ctx.fillStyle = '#3a93a5';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.6;
  ctx.stroke();
  fillE(ctx, 0, -52, 28, 8, 0, '#a9f3ef', INK, 3.2);
  // water arcs
  ctx.strokeStyle = '#bff7ff';
  ctx.lineWidth = 3.4;
  for (const side of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const phase = (t * 0.9 + k * 0.5) % 1;
      const sx = side * (8 + phase * 26);
      const sy = -58 - Math.sin(phase * Math.PI) * 18 + phase * 6;
      fillC(ctx, sx, sy, 4.2 - phase * 1.6, 'rgba(191,247,255,0.8)', 'rgba(20,80,100,0.55)', 1.6);
    }
  }
  // floating pearl
  const bob = Math.sin(t * 22) * 1.4;
  glowCircle(ctx, 0, -78 + bob, 34, '#ffe08a', 0.5);
  fillC(ctx, 0, -78 + bob, 14, '#fff3c4', INK, 3.8);
  fillC(ctx, -4, -83 + bob, 4, '#ffffff');
  // shell ornament fins
  for (const side of [-1, 1]) {
    fillE(ctx, side * 46, -30, 9, 19, side * 0.6, '#ffb4c4', INK, 2.8);
  }
}

function drawTrainingRing(ctx: CanvasRenderingContext2D, t: number): void {
  drawShadow(ctx, 0, 22, 64, 20, 0.28);
  // ring mat
  fillE(ctx, 0, 16, 62, 24, 0, '#c88c5e', INK, 4);
  fillE(ctx, 0, 13, 53, 18, 0, '#e7c188', INK, 3);
  ctx.strokeStyle = 'rgba(150,90,55,0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([6, 7]);
  ctx.beginPath();
  ctx.ellipse(0, 13, 42, 13, 0, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  // dummy post
  fillRR(ctx, -5, -32, 10, 48, 4, '#8c5a3c', INK, 3.2);
  // dummy body (kelp sack)
  fillE(ctx, 0, -38, 24, 21, 0, '#f0cb7b', INK, 3.6);
  fillRR(ctx, -25, -44, 50, 8, 4, '#ff9184', INK, 2.8);
  // target painted
  fillC(ctx, 0, -38, 11, '#ff8f84', INK, 2.4);
  fillC(ctx, 0, -38, 6.5, '#fff3c4', INK, 2);
  fillC(ctx, 0, -38, 2.6, '#ff8f84');
  // dummy head with X eyes
  fillC(ctx, 0, -68, 17, '#f4d99a', INK, 3.6);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    const ex = side * 6.5;
    ctx.beginPath();
    ctx.moveTo(ex - 3, -72);
    ctx.lineTo(ex + 3, -66);
    ctx.moveTo(ex + 3, -72);
    ctx.lineTo(ex - 3, -66);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, -62, 5, 1.1 * Math.PI, 1.9 * Math.PI);
  ctx.stroke();
  // straw tuft
  ctx.strokeStyle = '#e6b05a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-8, -82);
  ctx.lineTo(-13, -92);
  ctx.moveTo(0, -85);
  ctx.lineTo(1, -97);
  ctx.moveTo(8, -82);
  ctx.lineTo(13, -92);
  ctx.stroke();
  // training swords crossed behind
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 40, -20);
    ctx.rotate(side * 0.45 + Math.sin(t * 2 + side) * 0.03);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, 22);
    ctx.lineTo(0, -26);
    ctx.stroke();
    ctx.strokeStyle = '#bfe8ee';
    ctx.lineWidth = 3.6;
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-9, 8);
    ctx.lineTo(9, 8);
    ctx.stroke();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3.8;
    ctx.stroke();
    ctx.restore();
  }
  // pennant
  fillRR(ctx, 48, -88, 5, 84, 2.5, '#8c5a3c', INK, 2.6);
  ctx.beginPath();
  ctx.moveTo(53, -86);
  ctx.lineTo(86, -76 + Math.sin(t * 3) * 3);
  ctx.lineTo(53, -62);
  ctx.closePath();
  ctx.fillStyle = '#7fe9ff';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.stroke();
}

function drawScaffold(ctx: CanvasRenderingContext2D, type: BuildingInst['type'], t: number, progress: number): void {
  const p = clamp(progress / 100, 0, 1);
  const def = BUILDINGS[type];
  const w = type === 'kelpPlot' || type === 'moonPlot' ? 82 : 54;
  // blueprint aura
  glowCircle(ctx, 0, -10, 78, def.tint, 0.22 + 0.06 * Math.sin(t * 2.4));
  // ground blueprint pad
  ctx.save();
  ctx.strokeStyle = rgba(def.tint, 0.85);
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 7]);
  ctx.lineDashOffset = -t * 26;
  fillRR(ctx, -w, -24, w * 2, 58, 16, rgba(def.tint, 0.12), undefined, 0);
  rrPath(ctx, -w, -24, w * 2, 58, 16);
  ctx.stroke();
  ctx.restore();
  // blueprint hologram silhouette
  ctx.save();
  ctx.globalAlpha = 0.25 + 0.08 * Math.sin(t * 3);
  if (type === 'kelpPlot' || type === 'moonPlot') {
    fillRR(ctx, -w + 8, -18, w * 2 - 16, 44, 14, def.tint);
  } else if (type === 'tideLantern' || type === 'pearlFountain') {
    fillRR(ctx, -14, -78, 28, 84, 12, def.tint);
  } else {
    fillRR(ctx, -44, -66, 88, 72, 16, def.tint);
  }
  ctx.restore();
  // wooden frame posts
  for (const [fx, fy, fh] of [
    [-w + 8, -6, 72],
    [w - 8, -6, 72],
    [-w + 8, 20, 24],
    [w - 8, 20, 24],
  ] as const) {
    fillRR(ctx, fx - 5, fy - fh, 10, fh, 4, '#a96f43', INK, 3.2);
  }
  // crossbeam / planks
  fillRR(ctx, -w + 2, -66, w * 2 - 4, 10, 4.5, '#c58c5b', INK, 3.2);
  fillRR(ctx, -w + 6, -42, w * 2 - 12, 8, 4, '#b07a4e', INK, 3);
  // progress fill rising from bottom
  const fillH = 84 * p;
  ctx.save();
  rrPath(ctx, -w + 14, -72, w * 2 - 28, 86, 12);
  ctx.clip();
  ctx.fillStyle = rgba(def.tint, 0.24 + 0.08 * Math.sin(t * 4));
  ctx.fillRect(-w + 14, -72 + (86 - fillH), w * 2 - 28, fillH);
  ctx.restore();
  // sparkles along build line
  for (let i = 0; i < 4; i++) {
    const a = t * 1.8 + i * 1.57;
    ctx.globalAlpha = 0.55 + 0.45 * Math.sin(t * 3 + i);
    drawSparkle(ctx, Math.cos(a) * (w - 10), -30 + Math.sin(a) * 26, 5.5, def.tint);
  }
  ctx.globalAlpha = 1;
  // progress bar + label
  fillRR(ctx, -46, -112, 92, 15, 7.5, 'rgba(5,22,34,0.88)', 'rgba(255,244,214,0.45)', 2.2);
  if (p > 0.02) fillRR(ctx, -43, -109, 86 * p, 9, 4.5, def.tint);
  drawText(ctx, `${Math.round(progress)}%`, 0, -104, { size: 12.5, color: '#fff7df', strokeW: 3.4, font: '700' });
  drawText(ctx, 'Hold F to help', 0, -126, { size: 14, color: CREAM, strokeW: 3.5, alpha: 0.92 });
}

// ─────────────────────────────────────────────────────────────────────────────
// Placement ghost
// ─────────────────────────────────────────────────────────────────────────────
export function drawPlacementGhost(ctx: CanvasRenderingContext2D, type: BuildingInst['type'], x: number, y: number, valid: boolean, t: number): void {
  const def = BUILDINGS[type];
  const col = valid ? '#8be08a' : '#ff8f84';
  ctx.save();
  ctx.translate(x, y);
  // range footprint
  ctx.save();
  ctx.strokeStyle = rgba(col, 0.9);
  ctx.fillStyle = rgba(col, 0.14);
  ctx.lineWidth = 3.5;
  ctx.setLineDash([10, 8]);
  ctx.lineDashOffset = -t * 28;
  rrPath(ctx, -58, -30, 116, 74, 18);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  // ghost art
  ctx.globalAlpha = 0.62;
  if (type === 'kelpPlot' || type === 'moonPlot') {
    drawPlotTray(ctx, type === 'kelpPlot' ? 'sun' : 'moon', t);
  } else {
    const fake: BuildingInst = { uid: 'ghost', type, x: 0, y: 0, built: true, progress: 100 };
    ctx.save();
    // inline draw without recursive translate
    switch (type) {
      case 'lumberCamp':
        drawLumberCamp(ctx, t);
        break;
      case 'coralQuarry':
        drawCoralQuarry(ctx, t);
        break;
      case 'tideLantern':
        drawTideLantern(ctx, t);
        break;
      case 'pearlFountain':
        drawPearlFountain(ctx, t);
        break;
      case 'trainingRing':
        drawTrainingRing(ctx, t);
        break;
    }
    ctx.restore();
    void fake;
  }
  ctx.globalAlpha = 1;
  // green/red tint overlay
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.restore();
  // status badge
  fillC(ctx, 0, -106, 17, valid ? '#3fa66c' : '#b84e54', INK, 3.4);
  if (valid) {
    ctx.strokeStyle = '#fffbe8';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-7, -105);
    ctx.lineTo(-1.5, -99);
    ctx.lineTo(8, -112);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#fffbe8';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, -112);
    ctx.lineTo(6, -100);
    ctx.moveTo(6, -112);
    ctx.lineTo(-6, -100);
    ctx.stroke();
  }
  // name tag
  const label = valid ? def.name : 'Blocked — find open ground';
  ctx.font = '700 17px "Fredoka", "Nunito", sans-serif';
  const tw = ctx.measureText(label).width;
  fillRR(ctx, -tw / 2 - 14, -154, tw + 28, 30, 15, 'rgba(5,22,34,0.9)', rgba(col, 0.85), 2.4);
  drawText(ctx, label, 0, -139, { size: 17, color: valid ? '#d9ffe0' : '#ffd8d3', strokeW: 0 });
  ctx.restore();
}

// ─────────────────────────────────────────────────────────────────────────────
// Town objective marker
// ─────────────────────────────────────────────────────────────────────────────
export function drawTownMarker(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, color = '#ffe08a'): void {
  const bob = Math.sin(t * 3.2) * 7;
  const py = y + bob;
  ctx.save();
  glowCircle(ctx, x, py, 30, color, 0.35 + 0.12 * Math.sin(t * 3.2));
  // diamond
  ctx.save();
  ctx.translate(x, py);
  ctx.rotate(Math.PI / 4);
  fillRR(ctx, -11, -11, 22, 22, 6, color, INK, 3.2);
  ctx.restore();
  drawSparkle(ctx, x, py, 8, '#fffbe8');
  // little pointer
  ctx.beginPath();
  ctx.moveTo(x - 8, py + 20);
  ctx.lineTo(x + 8, py + 20);
  ctx.lineTo(x, py + 31);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

// Build placement grid overlay (drawn in world space when placing)
export function drawBuildGrid(ctx: CanvasRenderingContext2D, cells: { x: number; y: number; valid: boolean }[], t: number): void {
  ctx.save();
  for (const c of cells) {
    if (!c.valid) continue;
    const a = 0.18 + 0.08 * Math.sin(t * 2.4 + c.x * 0.01);
    ctx.fillStyle = rgba('#bff6ff', a);
    ctx.beginPath();
    ctx.arc(c.x, c.y, 8, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgba('#bff6ff', 0.32);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 14, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}
