import { drawCreature, drawHeldWeapon, drawShadow, fillC, fillE, fillRR, glowCircle, rrPath, drawText, INK, GOLD, CREAM } from './art';
import { drawStar4 } from './fx';
import { TAU, clamp, mulberry32, rgba } from './util';

let titleBase: HTMLCanvasElement | null = null;
let endingBase: HTMLCanvasElement | null = null;

function makeCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = 1600;
  c.height = 900;
  return [c, c.getContext('2d')!];
}

// ─────────────────────────────────────────────────────────────────────────────
// TITLE SCENE
// ─────────────────────────────────────────────────────────────────────────────
function buildTitleBase(): HTMLCanvasElement {
  if (titleBase) return titleBase;
  const [c, ctx] = makeCanvas();
  const W = 1600;
  const H = 900;
  const rng = mulberry32(4242);

  // Deep sea gradient
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#22727a');
  g.addColorStop(0.14, '#145264');
  g.addColorStop(0.45, '#0b3249');
  g.addColorStop(0.78, '#061d32');
  g.addColorStop(1, '#030f1d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Surface shimmer at the very top (we are deep, but the light above calls)
  const surf = ctx.createLinearGradient(0, 0, 0, 150);
  surf.addColorStop(0, 'rgba(190,255,240,0.55)');
  surf.addColorStop(0.35, 'rgba(120,235,225,0.18)');
  surf.addColorStop(1, 'rgba(120,235,225,0)');
  ctx.fillStyle = surf;
  ctx.fillRect(0, 0, W, 150);
  // caustic wave lines at top
  ctx.strokeStyle = 'rgba(220,255,248,0.35)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    for (let x = -20; x <= W + 20; x += 40) {
      const y = 14 + i * 12 + Math.sin(x * 0.012 + i * 1.7) * 8;
      if (x === -20) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // shimmering sun patch at top
  const topGlow = ctx.createRadialGradient(1090, -40, 20, 1090, -40, 480);
  topGlow.addColorStop(0, 'rgba(255,244,196,0.85)');
  topGlow.addColorStop(0.3, 'rgba(175,245,230,0.35)');
  topGlow.addColorStop(1, 'rgba(120,235,225,0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, W, 560);

  // Faint cosmic halo (planetary motif)
  ctx.save();
  ctx.strokeStyle = 'rgba(255,224,138,0.13)';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.ellipse(360, 250, 270, 74, -0.38, 0.2, 4.2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(150,225,255,0.06)';
  ctx.beginPath();
  ctx.arc(360, 250, 150, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Volumetric light shafts
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 7; i++) {
    const bx = 780 + i * 92 + rng() * 40;
    const sw = 50 + rng() * 80;
    const lg = ctx.createLinearGradient(bx, 0, bx - 340, 900);
    lg.addColorStop(0, 'rgba(220,255,244,0.2)');
    lg.addColorStop(0.45, 'rgba(140,240,230,0.07)');
    lg.addColorStop(1, 'rgba(140,240,230,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(bx - sw * 0.4, -20);
    ctx.lineTo(bx + sw * 0.6, -20);
    ctx.lineTo(bx - 200 + sw * 1.4, 920);
    ctx.lineTo(bx - 520 - sw * 0.4, 920);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Distant planet / moon jelly silhouette behind tower
  ctx.save();
  glowCircle(ctx, 1230, 250, 250, '#8cecff', 0.16);
  ctx.fillStyle = 'rgba(20,80,105,0.6)';
  ctx.beginPath();
  ctx.arc(1230, 250, 108, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(180,250,245,0.16)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(1230, 250, 170, 36, -0.35, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // Distant reef cliffs (left & right)
  const cliff = (flip: boolean, col: string, baseH: number) => {
    ctx.save();
    if (flip) {
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
    }
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(-20, 920);
    ctx.lineTo(-20, 560);
    ctx.quadraticCurveTo(80, 500, 140, 560);
    ctx.quadraticCurveTo(200, 470, 270, 530);
    ctx.quadraticCurveTo(320, 560, 340, 640);
    ctx.quadraticCurveTo(440, 690, 470, 920);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    void baseH;
  };
  cliff(false, 'rgba(5,34,52,0.72)', 1);
  cliff(true, 'rgba(5,32,50,0.8)', 1);

  // Tower glow cone
  const towerGlow = ctx.createLinearGradient(0, 880, 0, 120);
  towerGlow.addColorStop(0, 'rgba(140,236,255,0.28)');
  towerGlow.addColorStop(0.5, 'rgba(255,224,138,0.15)');
  towerGlow.addColorStop(1, 'rgba(255,224,138,0)');
  ctx.fillStyle = towerGlow;
  ctx.beginPath();
  ctx.moveTo(1100, 860);
  ctx.lineTo(1150, 40);
  ctx.lineTo(1310, 40);
  ctx.lineTo(1350, 860);
  ctx.closePath();
  ctx.fill();

  // —— Deep sea town at bottom right (Lumen Hollow diorama) ——
  // town mound
  ctx.fillStyle = 'rgba(10,48,64,0.95)';
  ctx.beginPath();
  ctx.moveTo(980, 920);
  ctx.bezierCurveTo(1080, 790, 1280, 770, 1600, 800);
  ctx.lineTo(1600, 920);
  ctx.closePath();
  ctx.fill();
  const moundG = ctx.createLinearGradient(0, 790, 0, 900);
  moundG.addColorStop(0, 'rgba(38,120,120,0.95)');
  moundG.addColorStop(1, 'rgba(8,42,58,0.95)');
  ctx.fillStyle = moundG;
  ctx.beginPath();
  ctx.ellipse(1330, 878, 330, 88, -0.05, 0, TAU);
  ctx.fill();
  // little glowing houses
  const house = (x: number, y: number, s: number, col: string, roof: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    glowCircle(ctx, 0, -22, 60, '#ffe08a', 0.18);
    fillRR(ctx, -26, -40, 52, 46, 10, col, INK, 4);
    ctx.beginPath();
    ctx.moveTo(-38, -38);
    ctx.quadraticCurveTo(0, -86, 38, -38);
    ctx.quadraticCurveTo(0, -48, -38, -38);
    ctx.closePath();
    ctx.fillStyle = roof;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.stroke();
    fillRR(ctx, -8, -24, 16, 18, 6, '#ffe08a', INK, 3);
    fillC(ctx, 16, -28, 4, '#8cecff', INK, 2);
    ctx.restore();
  };
  house(1392, 842, 1.15, '#3b8e96', '#f0a67c');
  house(1498, 870, 0.95, '#c98376', '#63b8a1');
  house(1300, 868, 0.82, '#5e80b8', '#ffcf6e');
  house(1554, 824, 0.8, '#7d79c4', '#ff9d8a');
  // tiny lit windows & paths
  for (let i = 0; i < 8; i++) {
    const px = 1240 + rng() * 340;
    const py = 846 + rng() * 46;
    fillC(ctx, px, py, 2.6 + rng() * 2, rgba(rng() > 0.5 ? '#ffe08a' : '#8cecff', 0.7));
  }

  // —— Ledge where the little family watches the tower ——
  ctx.fillStyle = 'rgba(4,24,38,0.9)';
  ctx.beginPath();
  ctx.moveTo(560, 920);
  ctx.bezierCurveTo(600, 868, 700, 846, 820, 852);
  ctx.bezierCurveTo(930, 854, 1070, 856, 1190, 880);
  ctx.bezierCurveTo(1250, 894, 1280, 910, 1300, 920);
  ctx.closePath();
  ctx.fill();
  const ledgeG = ctx.createLinearGradient(0, 842, 0, 920);
  ledgeG.addColorStop(0, '#2a8580');
  ledgeG.addColorStop(0.3, '#1b666d');
  ledgeG.addColorStop(1, '#0a3247');
  ctx.fillStyle = ledgeG;
  ctx.beginPath();
  ctx.moveTo(560, 900);
  ctx.bezierCurveTo(620, 850, 720, 836, 820, 842);
  ctx.bezierCurveTo(940, 846, 1060, 848, 1180, 870);
  ctx.bezierCurveTo(1240, 882, 1280, 894, 1300, 904);
  ctx.bezierCurveTo(1150, 886, 980, 884, 840, 878);
  ctx.bezierCurveTo(740, 872, 630, 880, 560, 900);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,250,235,0.25)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // coral & plants along the ledge
  const fan = (x: number, y: number, s: number, col: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.quadraticCurveTo(i * 10, -12, i * 18, -36);
      ctx.stroke();
    }
    for (let i = -2; i <= 2; i++) {
      ctx.strokeStyle = col;
      ctx.lineWidth = 5.4;
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.quadraticCurveTo(i * 10, -12, i * 18, -36);
      ctx.stroke();
    }
    ctx.restore();
  };
  fan(606, 884, 1.1, '#ff9bb3');
  fan(1244, 890, 1.2, '#ffcf6e');
  fan(756, 850, 0.7, '#8cecff');
  fan(1430, 872, 0.9, '#ff9184');

  // Foreground kelp on edges
  const drawKelp = (kx: number, baseY: number, h: number, col: string, col2: string, sway: number) => {
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.moveTo(kx + i * 26, baseY);
      ctx.bezierCurveTo(kx - sway + i * 26, baseY - h * 0.4, kx + sway + i * 26, baseY - h * 0.7, kx - sway * 0.5 + i * 26, baseY - h + i * 40);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 24 - i * 4;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = i === 0 ? col : col2;
      ctx.lineWidth = 14 - i * 3;
      ctx.stroke();
    }
    for (let k = 0; k < 4; k++) {
      const yy = baseY - 90 - k * (h / 5.5);
      const dir = k % 2 === 0 ? 1 : -1;
      fillE(ctx, kx + dir * 42, yy, 52, 17, dir * 0.5, k % 2 === 0 ? col : col2, INK, 4);
    }
  };
  drawKelp(70, 920, 420, '#1c7169', '#2a8f7c', 42);
  drawKelp(1560, 920, 380, '#1b6c66', '#278674', 38);
  drawKelp(500, 920, 230, '#155c5d', '#1d756c', 26);

  // Pre-scattered stars/plankton
  for (let i = 0; i < 90; i++) {
    const x = rng() * W;
    const y = rng() * H;
    if (x < 720 && y > 170 && y < 680) continue; // keep title text area calm
    fillC(ctx, x, y, 1 + rng() * 2.2, rgba(rng() > 0.6 ? '#ffe08a' : '#9ff4ff', 0.15 + rng() * 0.35));
  }

  // Foreground caustic rock bottom
  ctx.fillStyle = 'rgba(2,13,24,0.92)';
  ctx.beginPath();
  ctx.moveTo(0, 900);
  ctx.lineTo(0, 842);
  ctx.bezierCurveTo(120, 818, 230, 862, 350, 858);
  ctx.bezierCurveTo(470, 854, 560, 882, 640, 900);
  ctx.closePath();
  ctx.fill();

  titleBase = c;
  return c;
}

export function drawTitleScene(ctx: CanvasRenderingContext2D, t: number): void {
  const base = buildTitleBase();
  ctx.drawImage(base, 0, 0);

  // Left readability shade
  const shade = ctx.createLinearGradient(0, 0, 820, 0);
  shade.addColorStop(0, 'rgba(3,15,28,0.74)');
  shade.addColorStop(0.62, 'rgba(3,15,28,0.36)');
  shade.addColorStop(1, 'rgba(3,15,28,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 850, 900);

  // Animated light shafts pulse
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 3; i++) {
    const bx = 980 + i * 130;
    const sway = Math.sin(t * 0.25 + i * 1.9) * 42;
    const lg = ctx.createLinearGradient(bx, 0, bx - 280, 900);
    lg.addColorStop(0, `rgba(220,255,244,${0.12 + 0.05 * Math.sin(t * 0.5 + i)})`);
    lg.addColorStop(0.6, 'rgba(140,240,230,0.03)');
    lg.addColorStop(1, 'rgba(140,240,230,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(bx - 30, -20);
    ctx.lineTo(bx + 60, -20);
    ctx.lineTo(bx - 200 + sway, 920);
    ctx.lineTo(bx - 460 + sway, 920);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  drawTitleTower(ctx, 1220, 792, t);

  // Blinking helper
  const blinkAt = (offset: number) => {
    const v = (t * 0.9 + offset) % 3.4;
    return v > 3.26;
  };

  // Party on the ledge
  const look = { lookX: 0.62, lookY: -0.5 };
  // shadows
  drawShadow(ctx, 804, 832, 44, 14, 0.32);
  drawShadow(ctx, 884, 846, 48, 15, 0.34);
  drawShadow(ctx, 966, 852, 38, 12, 0.32);
  drawShadow(ctx, 1044, 844, 38, 12, 0.32);
  drawShadow(ctx, 1120, 834, 36, 11, 0.3);

  drawCreature(ctx, 'otter', 804, 834, { t, scale: 1.8, ...look, blink: blinkAt(0.6), isPlayer: true, facing: 1, shadow: false });
  drawCreature(ctx, 'otter', 884, 848, { t, scale: 1.98, ...look, blink: blinkAt(1.8), facing: 1, shadow: false });
  drawCreature(ctx, 'crab', 966, 854, { t, scale: 1.62, ...look, blink: blinkAt(2.5), facing: 1, shadow: false });
  drawCreature(ctx, 'puffer', 1044, 846, { t, scale: 1.78, ...look, blink: blinkAt(0.2), facing: 1, shadow: false });
  drawCreature(ctx, 'jelly', 1120, 834, { t, scale: 1.78, ...look, blink: blinkAt(1.1), facing: 1, shadow: false });

  // Player sword resting at the ready
  drawHeldWeapon(ctx, 'tideblade', 808, 782, -0.85 + Math.sin(t * 1.6) * 0.04, 0.9);

  // Bubbles & drifting jellies
  for (let i = 0; i < 26; i++) {
    const seed = i * 139.37;
    const x = (seed * 5.1 + Math.sin(t * 0.5 + i) * 24) % 1600;
    const speed = 16 + (i % 5) * 8;
    const y = 900 - ((t * speed + i * 83) % 960);
    const r = 2.5 + (i % 4) * 2;
    ctx.strokeStyle = rgba('#c8fbff', 0.14 + (i % 3) * 0.09);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.28, 0, TAU);
    ctx.fill();
  }
  drawDriftingJelly(ctx, 690 + Math.sin(t * 0.22) * 24, 470 + Math.sin(t * 0.4) * 18, 0.72, t, '#a58cff');
  drawDriftingJelly(ctx, 1420 + Math.sin(t * 0.26 + 2) * 20, 310 + Math.sin(t * 0.36) * 16, 0.95, t, '#7fe9ff');
  drawDriftingJelly(ctx, 1510 + Math.sin(t * 0.2 + 4) * 18, 560 + Math.sin(t * 0.33) * 14, 0.55, t, '#ffb4e6');

  // Tiny fish school
  ctx.save();
  for (let i = 0; i < 7; i++) {
    const fx = 470 + i * 28 + Math.sin(t * 0.4 + i) * 20 + ((t * 14) % 200);
    const fy = 640 + Math.sin(i * 1.4) * 22 + Math.sin(t * 1.1 + i) * 5;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.fillStyle = 'rgba(9,40,56,0.72)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 5, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(-17, -5.5);
    ctx.lineTo(-17, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Floating gulps of light around winding path
  for (let i = 0; i < 7; i++) {
    const k = (t * 22 + i * 70) % 300;
    const px = 900 + i * 52 + Math.sin(i * 2) * 16;
    const py = 800 - k + Math.sin(t * 1.4 + i) * 8;
    ctx.globalAlpha = clamp((300 - k) / 120, 0, 1) * 0.7;
    drawStar4(ctx, px, py, 6, 2.4);
    ctx.fillStyle = i % 2 === 0 ? '#ffe08a' : '#bff6ff';
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Vignette
  const v = ctx.createRadialGradient(800, 450, 340, 800, 450, 980);
  v.addColorStop(0, 'rgba(2,10,20,0)');
  v.addColorStop(0.72, 'rgba(2,10,20,0.22)');
  v.addColorStop(1, 'rgba(1,6,14,0.62)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, 1600, 900);
}

function drawTitleTower(ctx: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  ctx.save();
  ctx.translate(x, y);
  // warm glow behind tower mid
  glowCircle(ctx, 0, -250, 250, '#ffe08a', 0.26);
  glowCircle(ctx, 0, -420, 160, '#fff3c4', 0.28 + 0.06 * Math.sin(t * 1.8));
  // light column rising to surface
  const lg = ctx.createLinearGradient(0, -210, 0, -860);
  lg.addColorStop(0, 'rgba(255,232,158,0.42)');
  lg.addColorStop(0.5, 'rgba(180,245,240,0.16)');
  lg.addColorStop(1, 'rgba(180,245,240,0)');
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.moveTo(-44, -270);
  ctx.lineTo(-84, -840);
  ctx.lineTo(84, -840);
  ctx.lineTo(44, -270);
  ctx.closePath();
  ctx.fill();
  // central energy beam chain
  ctx.strokeStyle = rgba('#fff3c4', 0.55);
  ctx.lineWidth = 7;
  ctx.setLineDash([14, 22]);
  ctx.lineDashOffset = -t * 40;
  ctx.beginPath();
  ctx.moveTo(0, -410);
  ctx.lineTo(0, -860);
  ctx.stroke();
  ctx.setLineDash([]);

  // base plinth
  fillE(ctx, 0, 42, 166, 52, 0, 'rgba(2,10,20,0.4)');
  ctx.beginPath();
  ctx.moveTo(-154, 16);
  ctx.lineTo(-134, 62);
  ctx.quadraticCurveTo(0, 98, 134, 62);
  ctx.lineTo(154, 16);
  ctx.closePath();
  ctx.fillStyle = '#1a4f63';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.stroke();
  fillE(ctx, 0, 14, 154, 46, 0, '#2d7a8b', INK, 6);
  ctx.strokeStyle = 'rgba(255,215,110,0.65)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(0, 14, 126, 35, 0, 0, TAU);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    fillC(ctx, Math.cos(a) * 108, 14 + Math.sin(a) * 29, 5.5, rgba('#8cecff', 0.65 + 0.35 * Math.sin(t * 3 + i)), INK, 2.4);
  }

  // side pillars
  for (const side of [-1, 1]) {
    const px = side * 104;
    fillRR(ctx, px - 22, -250, 44, 262, 16, '#2c7a8c', INK, 6);
    fillRR(ctx, px - 13, -236, 12, 230, 5, 'rgba(180,250,245,0.28)');
    fillRR(ctx, px - 27, -188, 54, 18, 7, GOLD, INK, 4.5);
    fillRR(ctx, px - 27, -64, 54, 18, 7, GOLD, INK, 4.5);
    glowCircle(ctx, px, -124, 46 + Math.sin(t * 2.2 + side), side < 0 ? '#ffcf6e' : '#8cecff', 0.5);
    fillC(ctx, px, -124, 12, side < 0 ? '#ffcf6e' : '#8cecff', INK, 4);
    fillC(ctx, px - 3.5, -127.5, 3.6, '#ffffff');
    fillRR(ctx, px - 30, -268, 60, 26, 10, '#ffd76e', INK, 5.5);
  }

  // top arch
  ctx.beginPath();
  ctx.moveTo(-136, -274);
  ctx.quadraticCurveTo(0, -336, 136, -274);
  ctx.lineTo(136, -242);
  ctx.quadraticCurveTo(0, -302, -136, -242);
  ctx.closePath();
  ctx.fillStyle = '#31909c';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.stroke();
  // crest
  glowCircle(ctx, 0, -308, 58 + 8 * Math.sin(t * 2.4), '#ffe08a', 0.55);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI + (i + 0.5) * (Math.PI / 5);
    fillE(ctx, Math.cos(a) * 25, -308 + Math.sin(a) * 19, 19, 11, a + Math.PI / 2, '#ffbf8e', INK, 4);
  }
  fillC(ctx, 0, -305, 15, '#ffe08a', INK, 4.5);
  fillC(ctx, -4, -310, 4.5, '#fffbe8');

  // capsule bobbing
  const bob = Math.sin(t * 1.25) * 6;
  ctx.save();
  ctx.translate(0, bob);
  // rails
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(-58, -236);
  ctx.lineTo(-58, 12);
  ctx.moveTo(58, -236);
  ctx.lineTo(58, 12);
  ctx.stroke();
  // capsule frame
  fillRR(ctx, -58, -240, 116, 252, 40, '#dba85e', INK, 7);
  const cg = ctx.createLinearGradient(0, -226, 0, 0);
  cg.addColorStop(0, '#d3fbfa');
  cg.addColorStop(0.45, '#7ad9df');
  cg.addColorStop(1, '#2f7e9b');
  fillRR(ctx, -46, -228, 92, 228, 34, cg, INK, 5);
  // warm core inside
  glowCircle(ctx, 0, -92, 74, '#ffe08a', 0.55 + 0.08 * Math.sin(t * 2.2));
  // tiny bench + lantern + little passenger? a little star charm
  fillRR(ctx, -32, -44, 64, 16, 7, '#1f5c71', INK, 4);
  fillRR(ctx, -38, -138, 76, 13, 6, '#2f7d8f', INK, 4);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, -218);
  ctx.lineTo(0, -172);
  ctx.stroke();
  glowCircle(ctx, 0, -156, 36, '#ffe08a', 0.6);
  fillC(ctx, 0, -156, 14, '#ffe08a', INK, 4);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-30, -198);
  ctx.lineTo(-30, -128);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.24)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-30, -84);
  ctx.lineTo(-30, -54);
  ctx.stroke();
  // cap
  fillRR(ctx, -64, -252, 128, 28, 12, '#f4c472', INK, 7);
  fillC(ctx, 0, -264, 12, '#ffe08a', INK, 4.5);
  // little side lamps on capsule
  for (const side of [-1, 1]) {
    fillC(ctx, side * 58, -128, 8, '#ffe08a', INK, 3);
  }
  ctx.restore();

  // sparkles rising along the tower
  for (let i = 0; i < 8; i++) {
    const k = (t * 0.35 + i * 0.125) % 1;
    const px = Math.sin(i * 2.4 + t * 0.6) * (108 + k * 52);
    const py = -40 - k * 440;
    ctx.globalAlpha = Math.sin(k * Math.PI) * 0.85;
    drawStar4(ctx, px, py, 7, 3);
    ctx.fillStyle = i % 2 === 0 ? '#ffe08a' : '#bff6ff';
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawDriftingJelly(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const bob = Math.sin(t * 1.2 + x) * 8;
  ctx.translate(0, bob);
  glowCircle(ctx, 0, 0, 120, color, 0.28);
  ctx.fillStyle = rgba(color, 0.72);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-36, 14);
  ctx.bezierCurveTo(-40, -32, -20, -52, 0, -52);
  ctx.bezierCurveTo(20, -52, 40, -32, 36, 14);
  ctx.quadraticCurveTo(18, 24, 0, 14);
  ctx.quadraticCurveTo(-18, 24, -36, 14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  fillE(ctx, -16, -25, 8, 13, -0.45, 'rgba(255,255,255,0.38)');
  ctx.strokeStyle = rgba(color, 0.85);
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 12, 16);
    ctx.bezierCurveTo(i * 12 + Math.sin(t * 1.6 + i) * 10, 40, i * 12 - Math.sin(t * 1.3 + i) * 10, 62, i * 12 + Math.sin(t * 1.5 + i) * 7, 84);
    ctx.stroke();
  }
  ctx.restore();
}

// ─────────────────────────────────────────────────────────────────────────────
// ENDING SCENE
// ─────────────────────────────────────────────────────────────────────────────
const HORIZON = 548;
let endingStars: { x: number; y: number; r: number; a: number }[] = [];
let endingClouds: { x: number; y: number; s: number; v: number; col: string }[] = [];

function buildEndingBase(): HTMLCanvasElement {
  if (endingBase) return endingBase;
  const [c, ctx] = makeCanvas();
  const W = 1600;
  const H = 900;
  const rng = mulberry32(9911);

  // Dawn sky
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON + 20);
  sky.addColorStop(0, '#2a3478');
  sky.addColorStop(0.3, '#5b4d9c');
  sky.addColorStop(0.58, '#d07691');
  sky.addColorStop(0.8, '#ffae82');
  sky.addColorStop(1, '#ffe2a6');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, HORIZON + 30);

  // stars fading near horizon
  endingStars = [];
  for (let i = 0; i < 90; i++) {
    const x = rng() * W;
    const y = rng() * 360;
    const r = 0.8 + rng() * 2.2;
    const a = (1 - y / 380) * (0.4 + rng() * 0.6);
    endingStars.push({ x, y, r, a });
    fillC(ctx, x, y, r, rgba(rng() > 0.7 ? '#fff3c4' : '#d8e8ff', a));
  }

  // Sun glow
  glowCircle(ctx, 1090, 500, 420, '#ffd48a', 0.55);
  glowCircle(ctx, 1090, 500, 230, '#fff0b8', 0.6);

  // Distant cloud banks (static base layers)
  endingClouds = [
    { x: 160, y: 250, s: 1.5, v: 5, col: 'rgba(150,128,190,0.35)' },
    { x: 620, y: 330, s: 1.1, v: 7, col: 'rgba(255,170,160,0.42)' },
    { x: 1290, y: 210, s: 1.5, v: 4, col: 'rgba(120,120,190,0.3)' },
    { x: 1020, y: 390, s: 1.0, v: 9, col: 'rgba(255,200,170,0.55)' },
    { x: 760, y: 470, s: 0.8, v: 11, col: 'rgba(255,226,190,0.6)' },
  ];
  for (const cl of endingClouds) {
    drawCloud(ctx, cl.x, cl.y, cl.s, cl.col);
  }

  // Sea
  const sea = ctx.createLinearGradient(0, HORIZON, 0, H);
  sea.addColorStop(0, '#ffc795');
  sea.addColorStop(0.12, '#e79a8a');
  sea.addColorStop(0.35, '#487b9c');
  sea.addColorStop(0.7, '#164b6e');
  sea.addColorStop(1, '#082c4a');
  ctx.fillStyle = sea;
  ctx.fillRect(0, HORIZON, W, H - HORIZON);

  // sun reflection column
  const reflect = ctx.createLinearGradient(0, HORIZON, 0, H);
  reflect.addColorStop(0, 'rgba(255,236,178,0.7)');
  reflect.addColorStop(0.5, 'rgba(255,200,140,0.22)');
  reflect.addColorStop(1, 'rgba(255,200,140,0)');
  ctx.fillStyle = reflect;
  ctx.beginPath();
  ctx.moveTo(1010, HORIZON);
  ctx.lineTo(1170, HORIZON);
  ctx.lineTo(1310, H);
  ctx.lineTo(880, H);
  ctx.closePath();
  ctx.fill();

  // Distant islands silhouette on horizon
  ctx.fillStyle = 'rgba(34,46,98,0.72)';
  ctx.beginPath();
  ctx.moveTo(0, HORIZON);
  ctx.quadraticCurveTo(90, HORIZON - 44, 190, HORIZON - 18);
  ctx.quadraticCurveTo(250, HORIZON - 58, 330, HORIZON - 6);
  ctx.quadraticCurveTo(400, HORIZON - 22, 460, HORIZON);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(1320, HORIZON);
  ctx.quadraticCurveTo(1400, HORIZON - 36, 1480, HORIZON - 20);
  ctx.quadraticCurveTo(1540, HORIZON - 52, 1600, HORIZON - 12);
  ctx.lineTo(1600, HORIZON);
  ctx.closePath();
  ctx.fill();

  // Static sea shading waves
  ctx.strokeStyle = 'rgba(255,236,200,0.22)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const y = HORIZON + 18 + i * 22 + rng() * 10;
    const x = 760 + rng() * 520;
    const w = 30 + rng() * 80;
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.quadraticCurveTo(x, y - 5, x + w, y);
    ctx.stroke();
  }
  // left gradient for DOM content readability
  const shade = ctx.createLinearGradient(0, 0, 780, 0);
  shade.addColorStop(0, 'rgba(12,16,44,0.8)');
  shade.addColorStop(0.64, 'rgba(12,16,44,0.45)');
  shade.addColorStop(1, 'rgba(12,16,44,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 800, 900);

  endingBase = c;
  return c;
}

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, col: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.ellipse(-100, 10, 110, 32, 0, 0, TAU);
  ctx.ellipse(-20, -10, 90, 48, 0, 0, TAU);
  ctx.ellipse(70, 0, 110, 40, 0, 0, TAU);
  ctx.ellipse(130, 14, 70, 24, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function drawEndingScene(ctx: CanvasRenderingContext2D, t: number): void {
  const base = buildEndingBase();
  ctx.drawImage(base, 0, 0);
  const W = 1600;

  // Twinkling stars
  for (const s of endingStars) {
    ctx.globalAlpha = s.a * (0.55 + 0.45 * Math.sin(t * 2.2 + s.x));
    fillC(ctx, s.x, s.y, s.r, '#fff7dd');
  }
  ctx.globalAlpha = 1;

  // Sun disc + slow rays
  const sunX = 1090;
  const sunY = 500 - Math.min(t * 0.35, 14);
  glowCircle(ctx, sunX, sunY, 260, '#ffe6a8', 0.55);
  ctx.save();
  ctx.translate(sunX, sunY);
  ctx.rotate(t * 0.03);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    const len = i % 2 === 0 ? 380 : 300;
    const g = ctx.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
    g.addColorStop(0, 'rgba(255,238,180,0.17)');
    g.addColorStop(1, 'rgba(255,238,180,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - 0.05) * 95, Math.sin(a - 0.05) * 95);
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.lineTo(Math.cos(a + 0.05) * 95, Math.sin(a + 0.05) * 95);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  fillC(ctx, sunX, sunY, 96, '#fff0bd');
  fillC(ctx, sunX, sunY, 84, '#fffbe4');
  fillC(ctx, sunX - 24, sunY - 26, 26, 'rgba(255,255,255,0.75)');

  // Drifting clouds
  for (const cl of endingClouds) {
    const x = ((cl.x + t * cl.v) % (W + 400)) - 200;
    drawCloud(ctx, x, cl.y + Math.sin(t * 0.3 + cl.x) * 4, cl.s, cl.col);
  }

  // Horizon glow line
  const hg = ctx.createLinearGradient(0, HORIZON - 4, 0, HORIZON + 26);
  hg.addColorStop(0, 'rgba(255,236,180,0)');
  hg.addColorStop(0.5, 'rgba(255,240,200,0.55)');
  hg.addColorStop(1, 'rgba(255,236,180,0)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, HORIZON - 4, W, 30);

  // Animated waves
  ctx.save();
  for (let row = 0; row < 7; row++) {
    const y = HORIZON + 22 + row * 32;
    const amp = 4 + row * 1.2;
    ctx.strokeStyle = rgba('#ffe9c4', 0.26 - row * 0.025);
    ctx.lineWidth = 3.4 + row * 0.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let x = 700 - ((t * (14 + row * 5)) % 160); x < 1500; x += 18) {
      const yy = y + Math.sin(x * 0.024 + t * (1.3 + row * 0.2) + row * 1.1) * amp;
      if (x === 700 - ((t * (14 + row * 5)) % 160)) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  // sun glitter dashes
  for (let i = 0; i < 22; i++) {
    const k = (i * 0.173 + t * 0.22) % 1;
    const y = HORIZON + 12 + k * 300;
    const spread = 30 + k * 150;
    const x = sunX + Math.sin(i * 2.4 + t * 1.1) * spread;
    const len = 8 + (1 - k) * 24 + Math.sin(t * 3 + i) * 5;
    ctx.strokeStyle = rgba('#fff4ce', (1 - k) * 0.75);
    ctx.lineWidth = 4.5 - k * 2;
    ctx.beginPath();
    ctx.moveTo(x - len, y);
    ctx.lineTo(x + len, y);
    ctx.stroke();
  }
  ctx.restore();

  // Distant soaring manta / whale silhouette crossing the sun
  const mx = 1230 + Math.sin(t * 0.25) * 60;
  const my = 360 + Math.sin(t * 0.6) * 12;
  ctx.save();
  ctx.translate(mx, my);
  ctx.fillStyle = 'rgba(42,40,98,0.62)';
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.quadraticCurveTo(40, -34, 86, -14 + Math.sin(t * 2.2) * 12);
  ctx.quadraticCurveTo(42, -6, 30, 16);
  ctx.quadraticCurveTo(0, 2, -30, 16);
  ctx.quadraticCurveTo(-42, -6, -86, -14 + Math.sin(t * 2.2) * 12);
  ctx.quadraticCurveTo(-40, -34, 0, -8);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-6, 8);
  ctx.quadraticCurveTo(0, 42, 6, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Birds
  for (let i = 0; i < 5; i++) {
    const bx = 880 + i * 44 + Math.sin(t * 0.4 + i) * 28;
    const by = 250 - i * 9 + Math.sin(t * 0.9 + i) * 8;
    const flap = Math.sin(t * 5 + i) * 7;
    ctx.strokeStyle = 'rgba(40,36,88,0.7)';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx - 12, by - 3 + flap);
    ctx.quadraticCurveTo(bx - 5, by - 8, bx, by);
    ctx.quadraticCurveTo(bx + 5, by - 8, bx + 12, by - 3 + flap);
    ctx.stroke();
  }

  // ── Elevator platform with the whole found family ─────────────────────────
  const px = 1080;
  const py = 768;
  // hanging chains to the top right corners (the lift came all the way up)
  ctx.save();
  ctx.strokeStyle = 'rgba(10,26,44,0.8)';
  ctx.lineWidth = 9;
  ctx.setLineDash([15, 12]);
  ctx.beginPath();
  ctx.moveTo(px - 236, py + 46);
  ctx.quadraticCurveTo(px - 330, 600, 1600, 250);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px + 236, py + 46);
  ctx.quadraticCurveTo(px + 320, 600, 1600, 190);
  ctx.stroke();
  ctx.restore();

  // platform shadow / underside
  fillE(ctx, px, py + 58, 252, 58, 0, 'rgba(4,20,38,0.4)');
  ctx.beginPath();
  ctx.moveTo(px - 258, py + 18);
  ctx.quadraticCurveTo(px - 220, py + 96, px, py + 104);
  ctx.quadraticCurveTo(px + 220, py + 96, px + 258, py + 18);
  ctx.quadraticCurveTo(px, py + 64, px - 258, py + 18);
  ctx.closePath();
  ctx.fillStyle = '#2b6a84';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.stroke();
  // top disc
  fillE(ctx, px, py + 16, 252, 58, 0, '#3f90a0', INK, 6);
  fillE(ctx, px, py + 12, 226, 46, 0, '#62b3b7', INK, 4.5);
  fillE(ctx, px, py + 10, 184, 34, 0, '#ffd76e', INK, 4.5);
  fillE(ctx, px, py + 10, 168, 28, 0, '#ffe8a8', undefined, 0);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 12]);
  ctx.lineDashOffset = -t * 16;
  ctx.beginPath();
  ctx.ellipse(px, py + 12, 206, 40, 0, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  // corner bollards
  for (const side of [-1, 1]) {
    fillRR(ctx, px + side * 214 - 16, py - 26, 32, 52, 12, '#d9a55a', INK, 5);
    glowCircle(ctx, px + side * 214, py - 26, 32 + Math.sin(t * 2.5 + side) * 4, '#ffe08a', 0.5);
    fillC(ctx, px + side * 214, py - 26, 11, '#ffe08a', INK, 4);
  }
  // little flag poles
  for (const side of [-1, 1]) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(px + side * 214, py - 28);
    ctx.lineTo(px + side * 214, py - 156);
    ctx.stroke();
    ctx.strokeStyle = '#d9a55a';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px + side * 214, py - 152);
    ctx.lineTo(px + side * 214 - side * 58, py - 134 + Math.sin(t * 3 + side) * 6);
    ctx.lineTo(px + side * 214, py - 112);
    ctx.closePath();
    ctx.fillStyle = side < 0 ? '#ff9bb3' : '#8cecff';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  // Characters on the platform, looking at the sun
  const members: { sp: 'otter' | 'crab' | 'puffer' | 'jelly' | 'bunny'; x: number; y: number; s: number; isPlayer?: boolean }[] = [
    { sp: 'otter', x: 902, y: py + 12, s: 2.15, isPlayer: true },
    { sp: 'otter', x: 966, y: py + 20, s: 1.95 },
    { sp: 'crab', x: 1024, y: py + 26, s: 1.7 },
    { sp: 'puffer', x: 1080, y: py + 24, s: 1.9 },
    { sp: 'jelly', x: 1136, y: py + 12, s: 1.85 },
    { sp: 'bunny', x: 1192, y: py + 18, s: 1.85 },
  ];
  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    drawShadow(ctx, m.x, m.y + 4, 34 * (m.s / 2), 11 * (m.s / 2), 0.25);
  }
  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    const cheer = Math.sin(t * 2.2 + i * 1.3) > 0.78;
    drawCreature(ctx, m.sp, m.x, m.y, {
      t,
      scale: m.s,
      isPlayer: m.isPlayer,
      lookX: 0.75,
      lookY: -0.55,
      facing: 1,
      shadow: false,
      cheer,
      blink: (t * 0.8 + i * 0.7) % 3.6 > 3.45,
    });
  }
  drawHeldWeapon(ctx, 'dawnbreaker', 904, py - 28, -0.95 + Math.sin(t * 1.5) * 0.04, 0.86);

  // Sparkles & petals drifting in the dawn
  for (let i = 0; i < 26; i++) {
    const seed = i * 97.7;
    const sx = 720 + ((seed * 9.3 + Math.sin(t * 0.5 + i) * 40 + t * (8 + (i % 4) * 4)) % 860);
    const sy = 130 + ((seed * 3.7 + Math.cos(t * 0.4 + i) * 30 + t * (10 + (i % 3) * 5)) % 640);
    const r = 3 + (i % 3) * 2;
    ctx.globalAlpha = 0.35 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2.4 + i));
    drawStar4(ctx, sx, sy, r, r * 0.42);
    ctx.fillStyle = i % 3 === 0 ? '#ffe08a' : i % 3 === 1 ? '#ffb4c4' : '#bff6ff';
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // soft vignette
  const v = ctx.createRadialGradient(980, 480, 380, 980, 480, 1000);
  v.addColorStop(0, 'rgba(10,14,40,0)');
  v.addColorStop(0.75, 'rgba(10,14,40,0.16)');
  v.addColorStop(1, 'rgba(6,10,32,0.5)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, 1600, 900);
}
