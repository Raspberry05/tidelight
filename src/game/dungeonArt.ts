import { DOOR_CENTERS, FLOOR_RECT } from './data';
import type { DepthDef, RoomId, Side } from './types';
import { CREAM, GOLD, INK, drawShadow, drawText, fillC, fillE, fillRR, glowCircle, rrPath } from './art';
import { TAU, clamp, mulberry32, rgba } from './util';

export type ProjectileKind = 'bubble' | 'quill' | 'lance' | 'wave' | 'orb' | 'ink' | 'ember' | 'star';

const backdropCache = new Map<string, HTMLCanvasElement>();

export function renderDungeonBackdrop(
  depth: DepthDef,
  roomId: RoomId,
  conn: Partial<Record<Side, RoomId>>,
  isBoss: boolean,
): HTMLCanvasElement {
  const sides = (['north', 'east', 'south', 'west'] as Side[]).map((s) => (conn[s] ? '1' : '0')).join('');
  const key = `${depth.id}:${roomId}:${isBoss ? 'b' : 'n'}:${sides}`;
  const cached = backdropCache.get(key);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 1600;
  c.height = 900;
  const ctx = c.getContext('2d')!;
  paintBackdrop(ctx, depth, isBoss);
  backdropCache.set(key, c);
  return c;
}

function paintBackdrop(ctx: CanvasRenderingContext2D, depth: DepthDef, isBoss: boolean): void {
  const W = 1600;
  const H = 900;
  const rng = mulberry32(1000 + depth.id * 77);
  const f = FLOOR_RECT;

  // Base gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, depth.bgTop);
  bg.addColorStop(0.55, depth.bgBottom);
  bg.addColorStop(1, depth.dark);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // ── Theme-specific far background ──────────────────────────────────────────
  if (depth.id === 1) {
    // Sun shafts from above
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 5; i++) {
      const bx = 240 + i * 280 + rng() * 60;
      const g = ctx.createLinearGradient(bx, 0, bx - 160, 900);
      g.addColorStop(0, 'rgba(155,255,225,0.2)');
      g.addColorStop(0.6, 'rgba(110,240,210,0.06)');
      g.addColorStop(1, 'rgba(110,240,210,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bx - 40, -20);
      ctx.lineTo(bx + 100, -20);
      ctx.lineTo(bx - 90, 920);
      ctx.lineTo(bx - 290, 920);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // silhouetted kelp and coral columns beyond the arena
    for (let i = 0; i < 9; i++) {
      const kx = i < 5 ? 14 + i * 26 : 1390 + (i - 5) * 46;
      const base = 900;
      const h = 360 + rng() * 320;
      const col = i % 2 === 0 ? 'rgba(5,37,44,0.72)' : 'rgba(7,46,52,0.55)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 16;
      ctx.lineCap = 'round';
      const sway = 30 + rng() * 50;
      ctx.beginPath();
      ctx.moveTo(kx, base);
      ctx.bezierCurveTo(kx - sway, base - h * 0.4, kx + sway, base - h * 0.72, kx - sway * 0.3, base - h);
      ctx.stroke();
      for (let k = 1; k <= 5; k++) {
        const yy = base - (h * k) / 6.4;
        const dir = k % 2 === 0 ? 1 : -1;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(kx + dir * 42, yy, 50, 16, dir * 0.55, 0, TAU);
        ctx.fill();
      }
    }
    // distant carved stones / ruins
    for (const [rx, ry, rw, rh] of [
      [120, 90, 70, 180],
      [1430, 120, 90, 150],
      [60, 640, 80, 120],
      [1470, 650, 100, 130],
    ] as const) {
      fillRR(ctx, rx, ry, rw, rh, 18, 'rgba(5,36,46,0.6)', 'rgba(110,230,210,0.12)', 3);
    }
    // Jelly silhouettes in corners
    for (const [jx, jy, js] of [
      [96, 260, 1.1],
      [1495, 250, 0.85],
      [1390, 760, 0.7],
      [210, 730, 0.65],
    ] as const) {
      ctx.save();
      ctx.globalAlpha = 0.35;
      glowCircle(ctx, jx, jy, 60 * js, '#8cecff', 0.5);
      fillE(ctx, jx, jy, 24 * js, 20 * js, 0, 'rgba(120,238,225,0.6)');
      ctx.strokeStyle = 'rgba(140,236,255,0.6)';
      ctx.lineWidth = 4;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.moveTo(jx + k * 8 * js, jy + 16 * js);
        ctx.quadraticCurveTo(jx + k * 12 * js + 8, jy + 40 * js, jx + k * 9 * js, jy + 62 * js);
        ctx.stroke();
      }
      ctx.restore();
    }
  } else if (depth.id === 2) {
    // Furnace glow at the bottom
    const fg = ctx.createRadialGradient(800, 900, 40, 800, 900, 620);
    fg.addColorStop(0, 'rgba(255,130,70,0.45)');
    fg.addColorStop(0.5, 'rgba(255,90,70,0.14)');
    fg.addColorStop(1, 'rgba(255,90,70,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, W, H);
    // Giant background pipes along left/right/top edges
    const pipe = (pts: [number, number][], w: number, col: string, hi: string) => {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.strokeStyle = 'rgba(10,8,26,0.9)';
      ctx.lineWidth = w + 12;
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.stroke();
      ctx.strokeStyle = hi;
      ctx.lineWidth = Math.max(3, w * 0.2);
      ctx.stroke();
      ctx.restore();
    };
    pipe([[0, 90], [180, 110], [240, 190], [240, 260]], 34, '#6a3d4e', 'rgba(255,170,110,0.4)');
    pipe([[1600, 80], [1420, 100], [1370, 190], [1360, 260]], 30, '#6a3d4e', 'rgba(255,170,110,0.35)');
    pipe([[40, 840], [140, 790], [190, 720]], 30, '#583547', 'rgba(255,160,100,0.3)');
    pipe([[1560, 840], [1470, 790], [1420, 720]], 32, '#583547', 'rgba(255,160,100,0.3)');
    // Rivets and glowing valve wheels
    for (const [vx, vy] of [
      [240, 225],
      [1360, 225],
    ] as const) {
      ctx.strokeStyle = '#9c5c54';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(vx, vy, 30, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,190,120,0.45)';
      ctx.lineWidth = 3;
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(vx + Math.cos(a) * 30, vy + Math.sin(a) * 30);
        ctx.lineTo(vx - Math.cos(a) * 30, vy - Math.sin(a) * 30);
        ctx.stroke();
      }
    }
    // Lava cracks in corners
    for (let i = 0; i < 8; i++) {
      const edge = i % 4;
      let x = edge === 0 ? 40 + rng() * 200 : edge === 1 ? 1360 + rng() * 200 : rng() * 1600;
      let y = edge === 2 ? 20 + rng() * 100 : edge === 3 ? 800 + rng() * 80 : rng() * 900;
      ctx.strokeStyle = rgba('#ff9a4d', 0.35 + rng() * 0.3);
      ctx.lineWidth = 3 + rng() * 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += (rng() - 0.5) * 70;
        y += (rng() - 0.5) * 50;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Smoke / heat clouds
    for (let i = 0; i < 6; i++) {
      const cx = 80 + rng() * 1440;
      const cy = 40 + rng() * 80;
      glowCircle(ctx, cx, cy, 120 + rng() * 80, '#5e3a5e', 0.28);
    }
  } else if (depth.id === 3) {
    // Starry abyss + giant ribs
    for (let i = 0; i < 120; i++) {
      const x = rng() * W;
      const y = rng() * H;
      const r = 0.7 + rng() * 2;
      ctx.fillStyle = rgba(rng() > 0.6 ? '#c8a8ff' : '#7fe9ff', 0.16 + rng() * 0.45);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
    // huge rib bones framing top-left/right
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const bx = side < 0 ? 30 + i * 34 : 1570 - i * 34;
        const by = 900;
        const topX = side < 0 ? 200 - i * 30 : 1400 + i * 30;
        const topY = 190 - i * 30;
        ctx.strokeStyle = 'rgba(42,38,92,0.8)';
        ctx.lineWidth = 18 - i * 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.bezierCurveTo(bx + side * -20, 600, topX, topY + 330, topX, topY);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(126,112,206,0.22)';
        ctx.lineWidth = 4;
        ctx.stroke();
      }
    }
    // glowing pools / will-o-wisps
    for (let i = 0; i < 7; i++) {
      const x = 60 + rng() * 1480;
      const y = 70 + rng() * 90;
      const col = i % 2 === 0 ? '#b89cff' : '#62e5ff';
      glowCircle(ctx, x, y, 40 + rng() * 50, col, 0.35);
      ctx.fillStyle = rgba(col, 0.75);
      ctx.beginPath();
      ctx.arc(x, y, 4 + rng() * 3, 0, TAU);
      ctx.fill();
    }
    // dark fog gradient bottom
    const fog = ctx.createLinearGradient(0, 700, 0, 900);
    fog.addColorStop(0, 'rgba(6,5,26,0)');
    fog.addColorStop(1, 'rgba(5,4,22,0.6)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, 700, W, 200);
  } else {
    // D4 cosmic royal court
    // starfield
    for (let i = 0; i < 180; i++) {
      const x = rng() * W;
      const y = rng() * H;
      const r = 0.7 + rng() * 2.2;
      ctx.fillStyle = rgba(rng() > 0.55 ? '#ffe08a' : '#9fd8ff', 0.2 + rng() * 0.55);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
    // giant halo rings behind arena
    ctx.save();
    ctx.translate(800, 440);
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = rgba(i % 2 === 0 ? '#ffe08a' : '#7fb8ff', 0.13 - i * 0.02);
      ctx.lineWidth = 10 - i * 1.5;
      ctx.setLineDash([6, 22]);
      ctx.lineDashOffset = i * 11;
      ctx.beginPath();
      ctx.ellipse(0, 0, 620 + i * 70, 330 + i * 42, -0.1 + i * 0.08, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
    // celestial pillars at corners
    for (const [px, py, s] of [
      [58, 130, 1],
      [1542, 130, -1],
    ] as const) {
      fillRR(ctx, px - 26, 30, 52, 240, 22, 'rgba(24,40,110,0.85)', 'rgba(255,224,138,0.35)', 4);
      fillRR(ctx, px - 36, 18, 72, 28, 12, 'rgba(255,215,110,0.55)', 'rgba(10,20,60,0.8)', 3);
      glowCircle(ctx, px, 92, 64, '#ffe08a', 0.4);
      drawStar4(ctx, px, 92, 22, 8, '#ffe08a');
      void s;
    }
    // crescent rings
    ctx.strokeStyle = 'rgba(255,224,138,0.22)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(250, 70, 64, 0.4, 4.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(1360, 78, 48, 3.6, 7.8);
    ctx.stroke();
  }

  // ── Arena rim & floor ───────────────────────────────────────────────────────
  // outer drop shadow / ambient floor glow
  glowCircle(ctx, 800, 460, 780, depth.glow, 0.1);
  // rocky rim (rounded rectangle)
  fillRR(ctx, f.x - 42, f.y - 40, f.w + 84, f.h + 80, 70, 'rgba(2,8,18,0.55)');
  fillRR(ctx, f.x - 34, f.y - 34, f.w + 68, f.h + 68, 64, depth.wall, INK, 6);
  // rim top light
  ctx.save();
  rrPath(ctx, f.x - 34, f.y - 34, f.w + 68, f.h + 68, 64);
  ctx.clip();
  const rimLight = ctx.createLinearGradient(0, f.y - 34, 0, f.y + f.h + 34);
  rimLight.addColorStop(0, 'rgba(255,255,255,0.14)');
  rimLight.addColorStop(0.25, 'rgba(255,255,255,0)');
  rimLight.addColorStop(0.8, 'rgba(0,0,0,0.12)');
  rimLight.addColorStop(1, 'rgba(0,0,0,0.4)');
  ctx.fillStyle = rimLight;
  ctx.fillRect(f.x - 40, f.y - 40, f.w + 80, f.h + 80);
  ctx.restore();
  // rim stone/coral blocks
  ctx.save();
  const rimSegs = 26;
  for (let i = 0; i < rimSegs; i++) {
    const a = (i / rimSegs) * TAU + 0.08;
    const px = 800 + Math.cos(a) * 690;
    const py = 460 + Math.sin(a) * 355;
    if (Math.abs(py - 460) > 300 && Math.abs(px - 800) < 600) continue;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(a + Math.PI / 2);
    fillRR(ctx, -26, -12, 52, 24, 9, i % 2 === 0 ? rgba(depth.floor, 0.55) : rgba(depth.floor2, 0.75), rgba('#040c18', 0.65), 3);
    if (i % 3 === 0) {
      fillC(ctx, 0, 0, 5, rgba(depth.glow, 0.65), INK, 2);
    }
    ctx.restore();
  }
  ctx.restore();

  // Floor base
  fillRR(ctx, f.x, f.y, f.w, f.h, 48, depth.floor2, INK, 5);
  ctx.save();
  rrPath(ctx, f.x + 6, f.y + 6, f.w - 12, f.h - 12, 42);
  ctx.clip();
  const fg2 = ctx.createLinearGradient(0, f.y, 0, f.y + f.h);
  fg2.addColorStop(0, depth.floor);
  fg2.addColorStop(0.55, depth.floor2);
  fg2.addColorStop(1, depth.dark);
  ctx.fillStyle = fg2;
  ctx.fillRect(f.x, f.y, f.w, f.h);

  // Floor texture per depth
  const fx = f.x;
  const fy = f.y;
  const fw = f.w;
  const fh = f.h;
  const ccx = 800;
  const ccy = 460;
  if (depth.id === 1) {
    // mossy flagstones
    for (let i = 0; i < 46; i++) {
      const px = fx + 40 + rng() * (fw - 80);
      const py = fy + 40 + rng() * (fh - 80);
      const w = 60 + rng() * 90;
      const h = 34 + rng() * 44;
      fillRR(ctx, px, py, w, h, 16, rgba(i % 3 === 0 ? '#2a8a7a' : '#116058', 0.3), rgba('#062f3a', 0.28), 2.4);
    }
    // moss patches
    for (let i = 0; i < 12; i++) {
      const px = fx + 60 + rng() * (fw - 120);
      const py = fy + 60 + rng() * (fh - 120);
      glowCircle(ctx, px, py, 70 + rng() * 50, '#5fcf86', 0.12);
    }
    // tiny flowers around edge
    for (let i = 0; i < 26; i++) {
      const edge = i % 4;
      let px = fx + 50 + rng() * (fw - 100);
      let py = fy + 46 + rng() * 34;
      if (edge === 1) py = fy + fh - 46 - rng() * 34;
      else if (edge === 2) {
        px = fx + 50 + rng() * 38;
        py = fy + 60 + rng() * (fh - 120);
      } else if (edge === 3) {
        px = fx + fw - 50 - rng() * 38;
        py = fy + 60 + rng() * (fh - 120);
      }
      const col = i % 3 === 0 ? '#ffe08a' : i % 3 === 1 ? '#ffb4c4' : '#8cecff';
      ctx.strokeStyle = 'rgba(95,207,134,0.7)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(px, py + 14);
      ctx.quadraticCurveTo(px + 4, py + 4, px, py - 4);
      ctx.stroke();
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU + 0.4;
        fillC(ctx, px + Math.cos(a) * 5, py - 6 + Math.sin(a) * 5, 4.2, col, 'rgba(8,36,46,0.6)', 1.6);
      }
      fillC(ctx, px, py - 6, 3, '#fff3c4');
    }
  } else if (depth.id === 2) {
    // iron plates & ember seams
    for (let gx = fx + 20; gx < fx + fw; gx += 130) {
      for (let gy = fy + 20; gy < fy + fh; gy += 110) {
        fillRR(ctx, gx + 4 + ((Math.floor((gx - fx) / 130) + Math.floor((gy - fy) / 110)) % 2) * 22, gy + 4, 108, 88, 12, rgba(rng() > 0.5 ? '#4b3557' : '#3a2a4b', 0.28), rgba('#140d28', 0.35), 2.6);
      }
    }
    // glowing lava cracks
    const cracks: [number, number][][] = [
      [
        [fx + 240, fy + 60],
        [fx + 290, fy + 100],
        [fx + 270, fy + 150],
        [fx + 330, fy + 190],
      ],
      [
        [fx + fw - 250, fy + fh - 50],
        [fx + fw - 310, fy + fh - 100],
        [fx + fw - 280, fy + fh - 150],
        [fx + fw - 340, fy + fh - 200],
      ],
      [
        [fx + 60, fy + fh - 150],
        [fx + 100, fy + fh - 190],
        [fx + 160, fy + fh - 170],
      ],
      [
        [fx + fw - 90, fy + 80],
        [fx + fw - 140, fy + 110],
        [fx + fw - 180, fy + 96],
      ],
    ];
    for (const pts of cracks) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.strokeStyle = 'rgba(20,10,30,0.7)';
      ctx.lineWidth = 15;
      ctx.stroke();
      ctx.strokeStyle = '#ff8a4d';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = '#ffe08a';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();
    }
    // rivets grid corners
    for (let i = 0; i < 24; i++) {
      const px = fx + 44 + rng() * (fw - 88);
      const py = fy + 44 + rng() * (fh - 88);
      fillC(ctx, px, py, 4, 'rgba(255,180,110,0.28)', 'rgba(20,12,34,0.5)', 1.8);
    }
  } else if (depth.id === 3) {
    // obsidian tiles with constellations
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      ctx.strokeStyle = 'rgba(140,116,220,0.14)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(ccx + Math.cos(a) * 150, ccy + Math.sin(a) * 110);
      ctx.lineTo(ccx + Math.cos(a) * 600, ccy + Math.sin(a) * 300);
      ctx.stroke();
    }
    for (let i = 0; i < 28; i++) {
      const px = fx + 50 + rng() * (fw - 100);
      const py = fy + 50 + rng() * (fh - 100);
      const r = 2 + rng() * 3;
      fillC(ctx, px, py, r, rgba(i % 2 === 0 ? '#c8a8ff' : '#62e5ff', 0.5));
      if (i > 0 && i % 4 === 0) {
        ctx.strokeStyle = 'rgba(160,140,255,0.2)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + 60 + rng() * 40, py + (rng() - 0.5) * 70);
        ctx.stroke();
      }
    }
  } else {
    // royal mosaic: sunburst + rings + tiles
    for (let gx = fx + 16; gx < fx + fw; gx += 104) {
      ctx.strokeStyle = 'rgba(255,224,138,0.09)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(gx, fy + 12);
      ctx.lineTo(gx, fy + fh - 12);
      ctx.stroke();
    }
    for (let gy = fy + 16; gy < fy + fh; gy += 104) {
      ctx.strokeStyle = 'rgba(255,224,138,0.07)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(fx + 12, gy);
      ctx.lineTo(fx + fw - 12, gy);
      ctx.stroke();
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      ctx.strokeStyle = rgba('#ffe08a', 0.18);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(ccx + Math.cos(a) * 120, ccy + Math.sin(a) * 96);
      ctx.lineTo(ccx + Math.cos(a) * 290, ccy + Math.sin(a) * 210);
      ctx.stroke();
    }
  }

  // Arena centre emblem
  ctx.save();
  ctx.translate(ccx, ccy);
  ctx.strokeStyle = rgba(depth.glow, 0.24);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(0, 0, 190, 142, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = rgba(depth.glow, 0.14);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, 150, 110, 0, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([10, 14]);
  ctx.beginPath();
  ctx.ellipse(0, 0, 228, 170, 0, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  if (depth.id === 2) {
    // gear
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      fillRR(ctx, Math.cos(a) * 186 - 8, Math.sin(a) * 140 - 8, 16, 16, 4, rgba(depth.glow, 0.14), rgba(depth.glow, 0.26), 2.4);
    }
  } else if (depth.id === 3) {
    // constellation dots
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.3;
      const px = Math.cos(a) * 170;
      const py = Math.sin(a) * 128;
      fillC(ctx, px, py, 5, rgba(depth.glow, 0.5));
      ctx.strokeStyle = rgba(depth.glow, 0.2);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, py);
      const b = a + 1.05;
      ctx.lineTo(Math.cos(b) * 170, Math.sin(b) * 128);
      ctx.stroke();
    }
  } else if (depth.id === 4 && isBoss) {
    // crown motif
    ctx.strokeStyle = rgba(GOLD, 0.22);
    ctx.lineWidth = 8;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-84, 34);
    ctx.lineTo(-96, -38);
    ctx.lineTo(-42, -4);
    ctx.lineTo(0, -64);
    ctx.lineTo(42, -4);
    ctx.lineTo(96, -38);
    ctx.lineTo(84, 34);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();

  // floor inner edge shading
  const edge = ctx.createRadialGradient(800, 460, 320, 800, 460, 760);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(0.82, 'rgba(2,8,20,0.16)');
  edge.addColorStop(1, 'rgba(2,8,20,0.5)');
  ctx.fillStyle = edge;
  ctx.fillRect(fx, fy, fw, fh);
  ctx.restore(); // end clip

  // Clean edge stroke
  rrPath(ctx, f.x, f.y, f.w, f.h, 48);
  ctx.strokeStyle = rgba(depth.glow, 0.25);
  ctx.lineWidth = 4;
  ctx.stroke();

  // Corner flora / props just inside rim (non-obstructive, low)
  drawCornerProps(ctx, depth, rng);
}

function drawCornerProps(ctx: CanvasRenderingContext2D, depth: DepthDef, rng: () => number): void {
  const f = FLOOR_RECT;
  const corners: [number, number, number][] = [
    [f.x + 52, f.y + 50, 1],
    [f.x + f.w - 52, f.y + 50, -1],
    [f.x + 52, f.y + f.h - 46, 1],
    [f.x + f.w - 52, f.y + f.h - 46, -1],
  ];
  for (const [cx, cy, dir] of corners) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(dir, 1);
    if (depth.id === 1) {
      // kelp tuft & glowing mushroom
      ctx.strokeStyle = '#0d4e47';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 12, 14);
        ctx.quadraticCurveTo(i * 22 - 6, -12, i * 18 + 10, -42 + Math.abs(i) * 10);
        ctx.stroke();
      }
      ctx.strokeStyle = '#3aa886';
      ctx.lineWidth = 5;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 12, 14);
        ctx.quadraticCurveTo(i * 22 - 6, -12, i * 18 + 10, -42 + Math.abs(i) * 10);
        ctx.stroke();
      }
      fillE(ctx, 28, 12, 16, 9, 0, '#ffcf6e', INK, 3);
      fillC(ctx, 28, 10, 3.6, '#fff7d6');
    } else if (depth.id === 2) {
      // chains & glowing vent
      fillRR(ctx, 0, -12, 38, 24, 9, '#4b2f48', INK, 3.4);
      fillRR(ctx, 8, -4, 22, 8, 4, '#ff9a4d');
      glowCircle(ctx, 20, 0, 34, '#ff9a4d', 0.4);
      ctx.strokeStyle = '#6b4658';
      ctx.lineWidth = 5;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(28 + i * 13, 14, 5, 8, 0.2, 0, TAU);
        ctx.stroke();
      }
    } else if (depth.id === 3) {
      // crystal cluster
      for (const [dx, dh, col] of [
        [0, 42, '#7a63e8'],
        [18, 28, '#5e8ce8'],
        [34, 20, '#a478f2'],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(dx - 9, 16);
        ctx.lineTo(dx - 4, 16 - dh);
        ctx.lineTo(dx + 6, 16 - dh - 6);
        ctx.lineTo(dx + 11, 16);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      glowCircle(ctx, 20, 0, 44, '#a58cff', 0.32);
    } else {
      // star lilies
      glowCircle(ctx, 18, 4, 40, '#ffe08a', 0.3);
      ctx.strokeStyle = '#3a7a5a';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const px = i * 16;
        ctx.beginPath();
        ctx.moveTo(px, 16);
        ctx.quadraticCurveTo(px + Math.sin(i + 1) * 6, 2, px + 2, -14 - i * 4);
        ctx.stroke();
        drawStar4(ctx, px + 2, -18 - i * 4, 9, 4, i % 2 === 0 ? '#ffe08a' : '#bff6ff');
      }
    }
    ctx.restore();
    void rng;
  }
}

function drawStar4(ctx: CanvasRenderingContext2D, x: number, y: number, outer: number, inner: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// ─────────────────────────────────────────────────────────────────────────────
// Dynamic ambient motes & vignette
// ─────────────────────────────────────────────────────────────────────────────
export function drawDungeonMotes(ctx: CanvasRenderingContext2D, depth: DepthDef, t: number): void {
  ctx.save();
  if (depth.motes === 'bubble') {
    for (let i = 0; i < 18; i++) {
      const seed = i * 131.7;
      const x = (seed * 7.3 + Math.sin(t * 0.4 + i) * 26) % 1600;
      const y = 900 - ((t * (18 + (i % 4) * 7) + i * 87) % 960);
      const r = 2.5 + (i % 4) * 1.8;
      ctx.strokeStyle = rgba('#bff6ff', 0.32);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.28, 0, TAU);
      ctx.fill();
    }
  } else if (depth.motes === 'ember') {
    for (let i = 0; i < 26; i++) {
      const seed = i * 97.3;
      const x = (seed * 11.1 + Math.sin(t * 0.7 + i * 1.3) * 30) % 1600;
      const y = 900 - ((t * (24 + (i % 5) * 10) + i * 73) % 980);
      const r = 1.8 + (i % 3) * 1.4;
      const a = 0.45 + 0.4 * Math.sin(t * 3 + i);
      glowCircle(ctx, x, y, r * 4, '#ff9a4d', 0.35 * a);
      fillC(ctx, x, y, r, rgba(i % 3 === 0 ? '#ffe08a' : '#ff9a4d', a));
    }
  } else if (depth.motes === 'spore') {
    for (let i = 0; i < 24; i++) {
      const seed = i * 61.7;
      const x = (seed * 13.7 + Math.sin(t * 0.5 + i * 1.7) * 44) % 1600;
      const y = (seed * 3.1 + Math.cos(t * 0.35 + i) * 30 + 40) % 900;
      const r = 2 + (i % 4) * 1.4;
      const a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.7 + i * 2));
      glowCircle(ctx, x, y, r * 5, i % 3 === 0 ? '#62e5ff' : '#b89cff', a);
      fillC(ctx, x, y, r * 0.75, rgba(i % 3 === 0 ? '#c8f8ff' : '#e3d4ff', 0.8));
    }
  } else {
    for (let i = 0; i < 30; i++) {
      const seed = i * 71.3;
      const x = (seed * 9.7 + Math.sin(t * 0.3 + i) * 18) % 1600;
      const y = (seed * 4.3 + Math.cos(t * 0.4 + i * 1.2) * 16 + 30) % 900;
      const r = 1.6 + (i % 4) * 1.2;
      const a = 0.3 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.9));
      glowCircle(ctx, x, y, r * 5, i % 2 === 0 ? '#ffe08a' : '#9fd8ff', a * 0.8);
      fillC(ctx, x, y, r * 0.8, rgba(i % 2 === 0 ? '#fff3c4' : '#d8f4ff', a));
    }
    // faint rotating celestial arc at the top
    ctx.strokeStyle = rgba('#ffe08a', 0.14);
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 18]);
    ctx.lineDashOffset = -t * 10;
    ctx.beginPath();
    ctx.ellipse(800, 460, 700, 380, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawDungeonForeground(ctx: CanvasRenderingContext2D, depth: DepthDef, t: number): void {
  // Soft vignette; darker in D3
  const dark = depth.id === 3 ? 0.74 : 0.62;
  const v = ctx.createRadialGradient(800, 450, 360, 800, 450, 950);
  v.addColorStop(0, 'rgba(2,6,18,0)');
  v.addColorStop(0.72, `rgba(2,6,18,${dark * 0.25})`);
  v.addColorStop(1, `rgba(1,4,14,${dark})`);
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, 1600, 900);
  // bottom shade for HUD readability
  const bs = ctx.createLinearGradient(0, 760, 0, 900);
  bs.addColorStop(0, 'rgba(2,8,18,0)');
  bs.addColorStop(1, 'rgba(2,8,18,0.55)');
  ctx.fillStyle = bs;
  ctx.fillRect(0, 760, 1600, 140);
  // top shade
  const ts = ctx.createLinearGradient(0, 0, 0, 150);
  ts.addColorStop(0, 'rgba(2,8,18,0.5)');
  ts.addColorStop(1, 'rgba(2,8,18,0)');
  ctx.fillStyle = ts;
  ctx.fillRect(0, 0, 1600, 150);
  void t;
}

// ─────────────────────────────────────────────────────────────────────────────
// Doors
// ─────────────────────────────────────────────────────────────────────────────
const SIDE_ROT: Record<Side, number> = { east: 0, south: Math.PI / 2, west: Math.PI, north: -Math.PI / 2 };

export function drawDoorArt(
  ctx: CanvasRenderingContext2D,
  side: Side,
  open: boolean,
  t: number,
  depth: DepthDef,
  opts: { highlight?: boolean; bossGate?: boolean; finalGate?: boolean } = {},
): void {
  const c = DOOR_CENTERS[side];
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(SIDE_ROT[side]);
  // Shift the arch inward so it sits flush with the arena wall.
  ctx.translate(-26, 0);
  // local +x points outward from the room.

  if (open) {
    // portal glow spill
    glowCircle(ctx, -14, 0, 118, depth.glow, 0.3 + 0.07 * Math.sin(t * 3));
  }
  // dark recess / opening
  const g = ctx.createLinearGradient(-36, 0, 62, 0);
  if (open) {
    g.addColorStop(0, rgba(depth.glow, 0.18));
    g.addColorStop(0.45, rgba(depth.glow, 0.5));
    g.addColorStop(0.75, rgba(depth.accent, 0.85));
    g.addColorStop(1, rgba('#ffffff', 0.7));
  } else {
    g.addColorStop(0, '#081826');
    g.addColorStop(0.5, '#0c2434');
    g.addColorStop(1, '#07131f');
  }
  rrPath(ctx, -34, -62, 102, 124, 26);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5.5;
  ctx.stroke();

  if (open) {
    // flowing portal waves
    ctx.save();
    rrPath(ctx, -32, -60, 96, 120, 25);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const yy = -34 + i * 30 + Math.sin(t * 3 + i * 1.8) * 6;
      ctx.beginPath();
      ctx.moveTo(-26, yy);
      ctx.bezierCurveTo(4, yy - 9, 24, yy + 9, 56, yy + Math.sin(t * 2 + i) * 4);
      ctx.stroke();
    }
    // rising sparkles
    for (let i = 0; i < 4; i++) {
      const yy = ((t * 24 + i * 31) % 104) - 52;
      const xx = -14 + Math.cos(t * 2 + i * 2.1) * 22 + i * 3;
      drawStar4(ctx, xx, yy, 5, 2.2, i % 2 === 0 ? '#fff7d6' : '#bff6ff');
    }
    ctx.restore();
    // arrow pointing outward
    ctx.save();
    ctx.translate(40, 0);
    ctx.fillStyle = '#fffbe8';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-8, -13);
    ctx.lineTo(8, 0);
    ctx.lineTo(-8, 13);
    ctx.lineTo(-2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else {
    // sealed slab with glowing ward
    rrPath(ctx, -26, -54, 78, 108, 22);
    ctx.fillStyle = 'rgba(10,30,46,0.85)';
    ctx.fill();
    ctx.strokeStyle = rgba(depth.glow, 0.25);
    ctx.lineWidth = 3;
    ctx.stroke();
    // ward circle
    ctx.save();
    ctx.translate(14, 0);
    const pulse = 0.65 + 0.35 * Math.sin(t * 2.6);
    glowCircle(ctx, 0, 0, 40, '#ff9bb3', 0.22 * pulse);
    ctx.strokeStyle = rgba('#ffb4c0', 0.75);
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, TAU);
    ctx.stroke();
    // rune slash
    ctx.strokeStyle = '#ffd6dc';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, -6);
    ctx.lineTo(6, 6);
    ctx.moveTo(6, -6);
    ctx.lineTo(-6, 6);
    ctx.stroke();
    ctx.restore();
  }

  // Door frame: stone jambs + cap
  const frameCol = depth.id === 1 ? '#2f7d74' : depth.id === 2 ? '#5c3f58' : depth.id === 3 ? '#3c387c' : '#3e4a9c';
  const trimCol = depth.id === 1 ? '#ffcf6e' : depth.id === 2 ? '#ffae5c' : depth.id === 3 ? '#b89cff' : '#ffe08a';
  for (const sy of [-1, 1]) {
    fillRR(ctx, -24, sy * 64 - 16, 54, 32, 12, frameCol, INK, 4.6);
    fillRR(ctx, 12, sy * 64 - 8, 12, 16, 5, trimCol, INK, 2.6);
  }
  // outer arch connecting jambs (a curved beam sitting outside floor edge)
  ctx.beginPath();
  ctx.moveTo(18, -70);
  ctx.quadraticCurveTo(48, 0, 18, 70);
  ctx.lineTo(4, 70);
  ctx.quadraticCurveTo(34, 0, 4, -70);
  ctx.closePath();
  ctx.fillStyle = frameCol;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.4;
  ctx.stroke();
  // arch gem
  fillC(ctx, 23, 0, 8, open ? trimCol : '#73889a', INK, 3);
  if (open) glowCircle(ctx, 23, 0, 26, trimCol, 0.55);
  // top banner pennant for boss gates (in local coords at inward side)
  if (opts.bossGate) {
    ctx.save();
    ctx.rotate(-SIDE_ROT[side]);
    // local world-oriented offset inward already handled by caller labels; skip here
    ctx.restore();
  }
  if (opts.highlight) {
    ctx.save();
    ctx.strokeStyle = rgba('#fffbe8', 0.85);
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -t * 30;
    rrPath(ctx, -38, -72, 112, 144, 30);
    ctx.stroke();
    ctx.restore();
  }
  void opts.finalGate;
  ctx.restore();
}

// ─────────────────────────────────────────────────────────────────────────────
// Interactive props: lift pad & tide portal
// ─────────────────────────────────────────────────────────────────────────────
export function drawLiftPadArt(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, active = false): void {
  ctx.save();
  ctx.translate(x, y);
  const pulse = 0.7 + 0.3 * Math.sin(t * 2.4);
  glowCircle(ctx, 0, 0, 120, '#8cecff', active ? 0.32 : 0.16 + 0.05 * pulse);
  fillE(ctx, 0, 8, 86, 44, 0, 'rgba(2,10,20,0.4)');
  fillE(ctx, 0, 2, 84, 42, 0, '#1d586c', INK, 4.4);
  fillE(ctx, 0, -2, 68, 32, 0, '#2b7b8c', INK, 3.4);
  fillE(ctx, 0, -4, 52, 24, 0, '#3d99a2', undefined, 0);
  // rotating rune ring
  ctx.save();
  ctx.strokeStyle = rgba('#ffe08a', 0.8);
  ctx.lineWidth = 3.4;
  ctx.setLineDash([10, 9]);
  ctx.lineDashOffset = -t * 24;
  ctx.beginPath();
  ctx.ellipse(0, -2, 58, 26, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
  // up arrow glow inside
  glowCircle(ctx, 0, -8, 46, '#ffe08a', 0.35 + 0.15 * pulse);
  ctx.fillStyle = '#ffe08a';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.4;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -28);
  ctx.lineTo(15, -10);
  ctx.lineTo(6, -10);
  ctx.lineTo(6, 8);
  ctx.lineTo(-6, 8);
  ctx.lineTo(-6, -10);
  ctx.lineTo(-15, -10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // little corner lights
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    fillC(ctx, Math.cos(a) * 68, -2 + Math.sin(a) * 32, 5, '#8cecff', INK, 2.2);
  }
  ctx.restore();
}

export function drawTidePortalArt(ctx: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  ctx.save();
  ctx.translate(x, y);
  glowCircle(ctx, 0, -30, 150, '#8cecff', 0.38 + 0.08 * Math.sin(t * 3));
  // light column
  const beam = ctx.createLinearGradient(0, -280, 0, 10);
  beam.addColorStop(0, 'rgba(140,236,255,0)');
  beam.addColorStop(0.5, 'rgba(140,236,255,0.14)');
  beam.addColorStop(1, 'rgba(255,224,138,0.4)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(-24, -280);
  ctx.lineTo(24, -280);
  ctx.lineTo(66, 8);
  ctx.lineTo(-66, 8);
  ctx.closePath();
  ctx.fill();
  // whirlpool rings
  for (let i = 0; i < 4; i++) {
    const rr = 28 + i * 17;
    ctx.save();
    ctx.strokeStyle = rgba(i % 2 === 0 ? '#bff6ff' : '#ffe08a', 0.75 - i * 0.12);
    ctx.lineWidth = 5 - i * 0.5;
    ctx.setLineDash([16, 10]);
    ctx.lineDashOffset = (i % 2 === 0 ? 1 : -1) * t * 46;
    ctx.beginPath();
    ctx.ellipse(0, 6, rr, rr * 0.48, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  fillE(ctx, 0, 6, 42, 20, 0, 'rgba(140,236,255,0.4)', '#d8fbff', 3.4);
  // rising bubbles
  for (let i = 0; i < 9; i++) {
    const k = ((t * 0.55 + i * 0.17) % 1 + 1) % 1;
    const bx = Math.sin(i * 2.7 + t * 0.8) * (18 + k * 34);
    const by = 4 - k * 180;
    ctx.globalAlpha = (1 - k) * 0.9;
    ctx.strokeStyle = '#d8fbff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(bx, by, 4 + (i % 3) * 2.2, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.arc(bx - 1.5, by - 1.5, 1.6, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // up arrow
  ctx.fillStyle = '#fff7d6';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -102 + Math.sin(t * 3) * 6);
  ctx.lineTo(17, -78 + Math.sin(t * 3) * 6);
  ctx.lineTo(7, -78 + Math.sin(t * 3) * 6);
  ctx.lineTo(7, -54 + Math.sin(t * 3) * 6);
  ctx.lineTo(-7, -54 + Math.sin(t * 3) * 6);
  ctx.lineTo(-7, -78 + Math.sin(t * 3) * 6);
  ctx.lineTo(-17, -78 + Math.sin(t * 3) * 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// ─────────────────────────────────────────────────────────────────────────────
// Projectiles & hazard visuals
// ─────────────────────────────────────────────────────────────────────────────
export function drawProjectileArt(
  ctx: CanvasRenderingContext2D,
  kind: ProjectileKind,
  x: number,
  y: number,
  r: number,
  color: string,
  t: number,
  angle = 0,
  alpha = 1,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  switch (kind) {
    case 'bubble': {
      glowCircle(ctx, 0, 0, r * 3.2, color, 0.35);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.fillStyle = rgba(color, 0.32);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#e6fbff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, r - 2.2, 0.5, 2.4);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(-r * 0.32, -r * 0.36, r * 0.24, 0, TAU);
      ctx.fill();
      break;
    }
    case 'quill': {
      ctx.rotate(angle);
      const len = r * 3.2;
      ctx.fillStyle = rgba(color, 0.28);
      ctx.beginPath();
      ctx.moveTo(-len, 0);
      ctx.lineTo(-len * 1.8, -r * 0.7);
      ctx.lineTo(-len * 1.8, r * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(len, 0);
      ctx.lineTo(-len * 0.5, -r);
      ctx.lineTo(-len * 0.8, 0);
      ctx.lineTo(-len * 0.5, r);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#fff7e0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(len * 0.6, 0);
      ctx.lineTo(-len * 0.4, 0);
      ctx.stroke();
      break;
    }
    case 'lance': {
      ctx.rotate(angle);
      glowCircle(ctx, 0, 0, r * 3.4, color, 0.4);
      ctx.fillStyle = rgba(color, 0.45);
      ctx.beginPath();
      ctx.moveTo(r * 4.6, 0);
      ctx.lineTo(-r * 4.8, -r * 0.9);
      ctx.lineTo(-r * 2.6, 0);
      ctx.lineTo(-r * 4.8, r * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d8fbff';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(r * 3.2, 0);
      ctx.lineTo(-r * 1.8, -r * 0.7);
      ctx.lineTo(-r * 0.8, 0);
      ctx.lineTo(-r * 1.8, r * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'wave': {
      ctx.rotate(angle);
      ctx.strokeStyle = rgba(color, 0.38);
      ctx.lineWidth = r * 0.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-r * 1.2, 0, r * 2.7, -0.72, 0.72);
      ctx.stroke();
      ctx.strokeStyle = '#d8fbff';
      ctx.lineWidth = r * 0.42;
      ctx.beginPath();
      ctx.arc(-r * 0.9, 0, r * 2.7, -0.66, 0.66);
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = r * 0.22;
      ctx.beginPath();
      ctx.arc(-r * 0.5, 0, r * 2.7, -0.55, 0.55);
      ctx.stroke();
      break;
    }
    case 'ink': {
      const wob = Math.sin(t * 9 + x * 0.05) * 1.5;
      glowCircle(ctx, 0, 0, r * 2.8, color, 0.42);
      ctx.fillStyle = '#1b153f';
      ctx.strokeStyle = '#0a0820';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r + wob, 0, TAU);
      ctx.fill();
      ctx.stroke();
      fillC(ctx, -r * 0.28, -r * 0.3, r * 0.32, rgba(color, 0.9));
      fillC(ctx, r * 0.25, r * 0.25, r * 0.2, rgba(color, 0.6));
      break;
    }
    case 'ember': {
      glowCircle(ctx, 0, 0, r * 3.1, color, 0.5);
      fillC(ctx, 0, 0, r, color, INK, 2.8);
      fillC(ctx, 0, 0, r * 0.55, '#fff3c4');
      fillC(ctx, -r * 0.25, -r * 0.3, r * 0.24, '#ffffff');
      break;
    }
    case 'star': {
      ctx.rotate(t * 4 + x * 0.01);
      glowCircle(ctx, 0, 0, r * 3.2, color, 0.5);
      ctx.fillStyle = '#fff3c4';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const rr = i % 2 === 0 ? r * 1.65 : r * 0.72;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    default: {
      // glowing orb
      glowCircle(ctx, 0, 0, r * 3, color, 0.42);
      fillC(ctx, 0, 0, r, color, INK, 3.2);
      fillC(ctx, -r * 0.28, -r * 0.3, r * 0.36, 'rgba(255,255,255,0.88)');
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.58, 0.2, 1.8);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

export function drawBlastTelegraph(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, progress: number, color: string, t: number): void {
  const p = clamp(progress, 0, 1);
  ctx.save();
  ctx.translate(x, y);
  // danger fill grows
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, rgba(color, 0.12 + 0.16 * p));
  g.addColorStop(0.8, rgba(color, 0.2 + 0.14 * p));
  g.addColorStop(1, rgba(color, 0.36 + 0.16 * p));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  // outer ring
  ctx.strokeStyle = rgba(color, 0.85);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();
  // inner countdown ring
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2, r * p), 0, TAU);
  ctx.stroke();
  // warning rune marks
  ctx.save();
  ctx.rotate(t * 0.7);
  ctx.strokeStyle = rgba('#fff7e6', 0.5);
  ctx.lineWidth = 3;
  ctx.setLineDash([7, 12]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, TAU);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

export function drawRingHazard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  thickness: number,
  color: string,
  alpha = 1,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  glowCircle(ctx, x, y, radius + thickness * 2.4, color, 0.22);
  ctx.strokeStyle = rgba(color, 0.34);
  ctx.lineWidth = thickness * 1.9;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = '#fff7e6';
  ctx.lineWidth = thickness * 0.52;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = thickness * 0.42;
  ctx.beginPath();
  ctx.arc(x, y, radius + thickness * 0.3, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

export function drawPoolHazard(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number, t: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  glowCircle(ctx, x, y, r * 1.3, color, 0.38);
  ctx.fillStyle = rgba(color, 0.3);
  ctx.strokeStyle = rgba(color, 0.9);
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.62, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // bubbling
  for (let i = 0; i < 4; i++) {
    const k = (t * 0.8 + i * 0.27) % 1;
    const bx = x + Math.sin(i * 2.3 + t) * r * 0.5;
    const by = y + Math.cos(i * 1.7 + t * 0.7) * r * 0.3;
    ctx.strokeStyle = rgba('#fff7e6', (1 - k) * 0.75);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bx, by - k * 8, 3 + k * 4, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}
