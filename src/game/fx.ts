import { renderTune } from './settings';
import { TAU, clamp, rand, rgba } from './util';

export type ParticleKind = 'dot' | 'spark' | 'bubble' | 'ring' | 'star' | 'leaf' | 'drop' | 'slash' | 'glow' | 'square';

export interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  endSize: number;
  color: string;
  rot: number;
  vr: number;
  gravity: number;
  drag: number;
  alpha: number;
  width: number;
}

export interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  size: number;
  vy: number;
  stroke: string;
}

export interface BurstOpts {
  count?: number;
  color?: string;
  colors?: string[];
  speed?: [number, number];
  size?: [number, number];
  life?: [number, number];
  kind?: ParticleKind;
  gravity?: number;
  drag?: number;
  angle?: number;
  spread?: number;
  endSize?: number;
  alpha?: number;
  width?: number;
}

const MAX_PARTICLES = 800;

export class FxSystem {
  particles: Particle[] = [];
  texts: FloatText[] = [];

  clear(): void {
    this.particles.length = 0;
    this.texts.length = 0;
  }

  private push(p: Particle): void {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push(p);
  }

  burst(x: number, y: number, opts: BurstOpts = {}): void {
    const count = Math.max(1, Math.round((opts.count ?? 10) * renderTune.density));
    const colors = opts.colors ?? [opts.color ?? '#9ff4ff'];
    const [s0, s1] = opts.speed ?? [40, 180];
    const [z0, z1] = opts.size ?? [2, 5];
    const [l0, l1] = opts.life ?? [0.3, 0.7];
    const baseAngle = opts.angle ?? 0;
    const spread = opts.spread ?? TAU;
    const kind = opts.kind ?? 'dot';
    for (let i = 0; i < count; i++) {
      const a = baseAngle + rand(-spread / 2, spread / 2);
      const sp = rand(s0, s1);
      const life = rand(l0, l1);
      const size = rand(z0, z1);
      this.push({
        kind,
        x: x + rand(-4, 4),
        y: y + rand(-4, 4),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life,
        maxLife: life,
        size,
        endSize: opts.endSize ?? (kind === 'ring' ? size * 2.4 : 0),
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: rand(0, TAU),
        vr: rand(-6, 6),
        gravity: opts.gravity ?? 0,
        drag: opts.drag ?? 2.4,
        alpha: opts.alpha ?? 1,
        width: opts.width ?? 3,
      });
    }
  }

  bubbles(x: number, y: number, count: number, colors: string[] = ['#8cecff', '#c8f8ff', '#7fe9ff']): void {
    for (let i = 0; i < count; i++) {
      const life = rand(0.5, 1.2);
      const size = rand(2.5, 7);
      this.push({
        kind: 'bubble',
        x: x + rand(-12, 12),
        y: y + rand(-8, 8),
        vx: rand(-24, 24),
        vy: rand(-70, -26),
        life,
        maxLife: life,
        size,
        endSize: size * 1.1,
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: 0,
        vr: 0,
        gravity: -8,
        drag: 0.6,
        alpha: 0.9,
        width: 1.5,
      });
    }
  }

  sparks(x: number, y: number, count: number, colors: string[] = ['#ffe08a', '#fff7d6'], angle = 0, spread = TAU, speed = 320): void {
    for (let i = 0; i < count; i++) {
      const a = angle + rand(-spread / 2, spread / 2);
      const sp = rand(speed * 0.45, speed);
      const life = rand(0.18, 0.42);
      this.push({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life,
        maxLife: life,
        size: rand(1.5, 3.2),
        endSize: 0.5,
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: a,
        vr: 0,
        gravity: 120,
        drag: 3.2,
        alpha: 1,
        width: 3,
      });
    }
  }

  ring(x: number, y: number, color: string, startR: number, endR: number, life = 0.4, width = 4): void {
    this.push({
      kind: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      life,
      maxLife: life,
      size: startR,
      endSize: endR,
      color,
      rot: 0,
      vr: 0,
      gravity: 0,
      drag: 0,
      alpha: 1,
      width,
    });
  }

  glow(x: number, y: number, color: string, size = 30, life = 0.4): void {
    this.push({
      kind: 'glow',
      x,
      y,
      vx: 0,
      vy: 0,
      life,
      maxLife: life,
      size,
      endSize: size * 0.6,
      color,
      rot: 0,
      vr: 0,
      gravity: 0,
      drag: 0,
      alpha: 0.75,
      width: 0,
    });
  }

  leaves(x: number, y: number, count: number, colors: string[] = ['#8be08a', '#d8f38a', '#5fcf86']): void {
    for (let i = 0; i < count; i++) {
      const life = rand(0.45, 0.9);
      const a = rand(-Math.PI, 0);
      const sp = rand(60, 190);
      this.push({
        kind: 'leaf',
        x: x + rand(-8, 8),
        y: y + rand(-12, 4),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 30,
        life,
        maxLife: life,
        size: rand(4, 8),
        endSize: 2,
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: rand(0, TAU),
        vr: rand(-7, 7),
        gravity: 240,
        drag: 1.4,
        alpha: 1,
        width: 1.2,
      });
    }
  }

  stars(x: number, y: number, count: number, colors: string[] = ['#ffe08a', '#fff7d6', '#9ff4ff'], power = 160): void {
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const sp = rand(power * 0.3, power);
      const life = rand(0.45, 0.95);
      this.push({
        kind: 'star',
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 20,
        life,
        maxLife: life,
        size: rand(4, 8),
        endSize: 1,
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: rand(0, TAU),
        vr: rand(-4, 4),
        gravity: 70,
        drag: 1.6,
        alpha: 1,
        width: 1.2,
      });
    }
  }

  drops(x: number, y: number, count: number, colors: string[] = ['#8cecff', '#c8f8ff']): void {
    for (let i = 0; i < count; i++) {
      const a = rand(-Math.PI, 0);
      const sp = rand(40, 130);
      const life = rand(0.35, 0.65);
      this.push({
        kind: 'drop',
        x: x + rand(-8, 8),
        y: y + rand(-6, 4),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life,
        maxLife: life,
        size: rand(3, 5.5),
        endSize: 1.5,
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: 0,
        vr: 0,
        gravity: 320,
        drag: 0.8,
        alpha: 0.95,
        width: 1.5,
      });
    }
  }

  text(x: number, y: number, text: string, color = '#fff7d6', size = 22, stroke = 'rgba(5,20,30,0.9)'): void {
    this.texts.push({ x: x + rand(-6, 6), y, text, color, life: 1.05, maxLife: 1.05, size, vy: -52, stroke });
    if (this.texts.length > 40) this.texts.shift();
  }

  update(dt: number): void {
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) {
        ps[i] = ps[ps.length - 1];
        ps.pop();
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy *= d;
      p.rot += p.vr * dt;
    }
    const ts = this.texts;
    for (let i = ts.length - 1; i >= 0; i--) {
      const t = ts[i];
      t.life -= dt;
      if (t.life <= 0) {
        ts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= Math.exp(-1.8 * dt);
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      const k = clamp(p.life / p.maxLife, 0, 1);
      const t = 1 - k;
      const alpha = clamp(p.alpha * (p.kind === 'ring' ? k * 1.4 : k < 0.7 ? 1 : k / 0.7), 0, 1);
      const size = p.size + (p.endSize - p.size) * t;
      ctx.save();
      ctx.globalAlpha = alpha;
      switch (p.kind) {
        case 'ring':
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.width * (0.4 + k * 0.6);
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, size), 0, TAU);
          ctx.stroke();
          break;
        case 'spark':
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.width * k + 0.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
          ctx.stroke();
          break;
        case 'bubble':
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.width;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, size), 0, TAU);
          ctx.stroke();
          ctx.fillStyle = rgba('#ffffff', 0.5 * k);
          ctx.beginPath();
          ctx.arc(p.x - size * 0.32, p.y - size * 0.32, Math.max(0.4, size * 0.24), 0, TAU);
          ctx.fill();
          break;
        case 'star':
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          drawStar4(ctx, 0, 0, size, size * 0.42);
          ctx.fill();
          break;
        case 'leaf':
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, size, size * 0.46, 0, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = 'rgba(15,50,40,0.45)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(-size, 0);
          ctx.lineTo(size, 0);
          ctx.stroke();
          break;
        case 'drop':
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - size * 1.5);
          ctx.bezierCurveTo(p.x + size, p.y, p.x + size * 0.8, p.y + size, p.x, p.y + size);
          ctx.bezierCurveTo(p.x - size * 0.8, p.y + size, p.x - size, p.y, p.x, p.y - size * 1.5);
          ctx.fill();
          break;
        case 'glow': {
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, Math.max(1, size));
          g.addColorStop(0, rgba(p.color, 0.85));
          g.addColorStop(0.5, rgba(p.color, 0.35));
          g.addColorStop(1, rgba(p.color, 0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1, size), 0, TAU);
          ctx.fill();
          break;
        }
        case 'square':
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-size / 2, -size / 2, size, size);
          break;
        default:
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.4, size), 0, TAU);
          ctx.fill();
      }
      ctx.restore();
    }

    for (const t of this.texts) {
      const k = clamp(t.life / t.maxLife, 0, 1);
      const pop = k > 0.82 ? 1 + (k - 0.82) * 2.6 : 1;
      ctx.save();
      ctx.globalAlpha = clamp(k < 0.35 ? k / 0.35 : 1, 0, 1);
      ctx.font = `700 ${Math.round(t.size * pop)}px "Fredoka", "Nunito", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = t.stroke;
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }
}

export function drawStar4(ctx: CanvasRenderingContext2D, x: number, y: number, outer: number, inner: number): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function drawStar5(ctx: CanvasRenderingContext2D, x: number, y: number, outer: number, inner: number, rot = -Math.PI / 2): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outer : inner;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}
