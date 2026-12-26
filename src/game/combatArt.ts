import { TAU, clamp, rgba } from './util';
import { INK } from './art';

/**
 * Draws the player's weapon slash arc.
 * (x,y) is the swing origin; dir is aim angle; arcDeg is the total swing arc; progress 0..1.
 */
export function drawSlashArc(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: number,
  range: number,
  arcDeg: number,
  progress: number,
  alpha: number,
  color: string,
  strong = false,
  thrust = false,
  heavy = false,
): void {
  const a = clamp(alpha, 0, 1);
  if (a <= 0.01) return;
  const p = clamp(progress, 0, 1);
  const half = (arcDeg * Math.PI) / 360;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(dir);
  ctx.globalAlpha = a;
  ctx.lineCap = 'round';

  if (thrust) {
    // Spear jab: bright piercing line with a fan of afterimages
    const reach = range * (0.45 + p * 0.6);
    const g = ctx.createLinearGradient(0, 0, reach, 0);
    g.addColorStop(0, rgba(color, 0.05));
    g.addColorStop(0.45, rgba(color, 0.65));
    g.addColorStop(1, 'rgba(255,255,255,0.95)');
    ctx.strokeStyle = rgba(INK, 0.45);
    ctx.lineWidth = half * range * 1.7;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(reach, 0);
    ctx.stroke();
    ctx.strokeStyle = g;
    ctx.lineWidth = half * range * 1.25;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(reach, 0);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = Math.max(3, half * range * 0.28);
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(reach, 0);
    ctx.stroke();
    // tip sparkle
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(reach, 0, 4 + (strong ? 3 : 0), 0, TAU);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Wedge fill (faint trailing zone)
  const r0 = range * 0.36;
  const r1 = range * (heavy ? 1.04 : 1.0);
  const wedge = ctx.createRadialGradient(0, 0, r0, 0, 0, r1);
  wedge.addColorStop(0, rgba(color, 0));
  wedge.addColorStop(0.55, rgba(color, heavy ? 0.2 : 0.14));
  wedge.addColorStop(1, rgba(color, 0.05));
  ctx.fillStyle = wedge;
  ctx.beginPath();
  ctx.moveTo(Math.cos(-half) * r0, Math.sin(-half) * r0);
  ctx.arc(0, 0, r1, -half, half);
  ctx.lineTo(Math.cos(half) * r0, Math.sin(half) * r0);
  ctx.arc(0, 0, r0, half, -half, true);
  ctx.closePath();
  ctx.fill();

  // Sweep streak from -half to +half
  const head = -half + 2 * half * clamp(p * 1.12, 0, 1);
  const tailLen = half * (strong ? 1.25 : 1.05);
  const tail = Math.max(-half, head - tailLen);
  const steps = 9;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < steps; i++) {
      const u0 = i / steps;
      const u1 = (i + 1) / steps;
      const a0 = tail + (head - tail) * u0;
      const a1 = tail + (head - tail) * u1;
      const k = u1 * u1;
      const width = (heavy ? range * 0.3 : range * 0.22) * (0.35 + 0.65 * k) * (pass === 0 ? 1.18 : pass === 1 ? 0.92 : 0.36) * (strong ? 1.12 : 1);
      ctx.beginPath();
      ctx.arc(0, 0, range * (heavy ? 0.78 : 0.82), a0, a1);
      ctx.lineWidth = width;
      if (pass === 0) ctx.strokeStyle = rgba(INK, 0.42 * k);
      else if (pass === 1) ctx.strokeStyle = rgba(color, 0.88 * k + 0.08);
      else ctx.strokeStyle = `rgba(255,255,255,${(strong ? 0.95 : 0.85) * k + 0.05})`;
      ctx.stroke();
    }
  }

  // Tip highlight spark
  const hx = Math.cos(head - 0.06) * range * 0.9;
  const hy = Math.sin(head - 0.06) * range * 0.9;
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(hx, hy, strong ? 6 : 4.2, 0, TAU);
  ctx.fill();

  // Heavy/3rd-hit extra ring slash
  if (strong || heavy) {
    ctx.strokeStyle = rgba(color, 0.6);
    ctx.lineWidth = heavy ? 7 : 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, range * (heavy ? 0.96 : 0.92), tail * 0.85, head * 0.98);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,247,214,0.85)';
    ctx.lineWidth = heavy ? 3 : 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, range * (heavy ? 0.99 : 0.95), tail * 0.85, head * 0.98);
    ctx.stroke();
  }
  ctx.restore();
}

/** A soft warning lane used by enemy charge/lunge telegraphs. */
export function drawLaneTelegraph(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: number,
  length: number,
  width: number,
  progress: number,
  color = '#ff9b8f',
  t = 0,
): void {
  const p = clamp(progress, 0, 1);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(dir);
  const alpha = 0.14 + 0.24 * p;
  ctx.fillStyle = rgba(color, alpha);
  ctx.strokeStyle = rgba(color, 0.72);
  ctx.lineWidth = 3;
  const w = width;
  // rounded lane
  ctx.beginPath();
  const x0 = 10;
  const x1 = 10 + length;
  ctx.moveTo(x0, -w / 2);
  ctx.lineTo(x1 - w / 2, -w / 2);
  ctx.arc(x1 - w / 2, 0, w / 2, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(x0, w / 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // progress fill up to current charge
  ctx.save();
  ctx.clip();
  ctx.fillStyle = rgba(color, 0.26 + 0.16 * p);
  ctx.fillRect(x0, -w / 2, (x1 - x0) * p, w);
  // moving chevrons
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < Math.ceil(length / 64); i++) {
    const cx = 40 + ((i * 64 + t * 90) % Math.max(1, length - 30));
    ctx.beginPath();
    ctx.moveTo(cx - 8, -w * 0.24);
    ctx.lineTo(cx + 6, 0);
    ctx.lineTo(cx - 8, w * 0.24);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

/** Aiming line from enemy to target at the start of a lock-on. */
export function drawAimLine(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tx: number,
  ty: number,
  progress: number,
  color = '#ffcf8a',
  t = 0,
): void {
  const p = clamp(progress, 0, 1);
  const dx = tx - x;
  const dy = ty - y;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  const len = Math.min(d, 420);
  ctx.save();
  ctx.strokeStyle = rgba(color, 0.22 + 0.28 * p);
  ctx.lineWidth = 2.6;
  ctx.setLineDash([8, 10]);
  ctx.lineDashOffset = -t * 60;
  ctx.beginPath();
  ctx.moveTo(x + ux * 24, y + uy * 24);
  ctx.lineTo(x + ux * len, y + uy * len);
  ctx.stroke();
  ctx.setLineDash([]);
  // reticle dot
  ctx.fillStyle = rgba(color, 0.7);
  ctx.beginPath();
  ctx.arc(x + ux * len, y + uy * len, 6 + p * 5, 0, TAU);
  ctx.fill();
  ctx.restore();
}
