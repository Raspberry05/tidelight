/**
 * TIDELIGHT procedural audio engine.
 *
 * Everything you hear is synthesized at runtime with the Web Audio API:
 * oscillators, noise buffers, biquad filters, envelopes, a master limiter
 * and a convolver-free ping-pong delay. No samples, no libraries, no network.
 *
 * Design notes
 * ------------
 * - The AudioContext is created lazily inside `unlock()` (a user gesture).
 *   Every public method is a safe no-op before that (or if Web Audio is absent).
 * - SFX are built from tiny, self-cleaning node graphs ("bags"). Every source
 *   gets a scheduled stop time, and `onended` disconnects the graph once the
 *   last source finishes. A hard cap on concurrently active SFX calls keeps
 *   CPU usage bounded, and a per-effect minimum gap prevents phase-stacking.
 * - Music is fully generative and scheduled from `update(dt)` using the
 *   AudioContext clock with a ~200 ms lookahead. Each mode runs inside its own
 *   "channel" (dry bus + stereo feedback delay + fader). Switching modes
 *   fades the old channel out and the new one in, then disposes old nodes.
 * - All musical material lives in compact data tables below (scales, chords,
 *   patterns) so the sequencers stay small and readable.
 */

export type SfxName =
  | 'click' | 'hover' | 'open' | 'close' | 'deny'
  | 'attack1' | 'attack2' | 'attack3' | 'thrust' | 'heavy'
  | 'hit' | 'crit' | 'kill' | 'hurt' | 'dash'
  | 'power_bubble' | 'power_urchin' | 'power_bloom' | 'power_flare' | 'bloom_burst'
  | 'heal' | 'pickup' | 'pearl'
  | 'chop' | 'mine' | 'plant' | 'water' | 'harvest'
  | 'build_tick' | 'build_done' | 'hatch' | 'craft' | 'equip'
  | 'room_clear' | 'door'
  | 'boss_roar' | 'boss_hit' | 'boss_die'
  | 'unlock' | 'descend' | 'victory' | 'death' | 'egg' | 'toast';

export type MusicMode = 'none' | 'title' | 'town' | 'dungeon' | 'boss' | 'ending';

// ─────────────────────────────────────────────────────────────────────────────
// Tunables
// ─────────────────────────────────────────────────────────────────────────────

const MASTER_LEVEL = 0.85;
const MUSIC_LEVEL = 0.6;
const SFX_LEVEL = 0.95;

/** How far ahead of the AudioContext clock music steps are scheduled (seconds). */
const LOOKAHEAD = 0.2;
/** Maximum sequencer steps scheduled in a single pump (runaway guard). */
const MAX_STEPS_PER_PUMP = 12;
/** Maximum simultaneous SFX calls (each call may contain several oscillators). */
const MAX_SFX_VOICES = 28;
/** Fade times for mute, mode switches and "none". */
const MUTE_FADE = 0.14;
const CROSSFADE_IN = 1.2;
const CROSSFADE_OUT = 1.4;
const STOP_FADE = 0.7;

type ActiveMode = Exclude<MusicMode, 'none'>;

const MUSIC_MODES: ReadonlySet<string> = new Set<string>(['none', 'title', 'town', 'dungeon', 'boss', 'ending']);

// ─────────────────────────────────────────────────────────────────────────────
// Small utilities
// ─────────────────────────────────────────────────────────────────────────────

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Finite-number clamp with fallback (protects audio params from NaN). */
function num(v: number | undefined, fallback: number, lo: number, hi: number): number {
  if (v === undefined || !Number.isFinite(v)) return clamp(fallback, lo, hi);
  return clamp(v, lo, hi);
}

/** MIDI note number → Hz (A4 = 69 = 440 Hz). */
function hz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Clamp a frequency into a safe, audible range for the given context. */
function cf(ctx: AudioContext, f: number, lo = 16): number {
  const sr = ctx.sampleRate > 0 ? ctx.sampleRate : 48000;
  const hi = Math.max(lo + 1, sr * 0.45);
  return clamp(Number.isFinite(f) ? f : lo, lo, hi);
}

/** Deterministic PRNG used for noise textures and small generative choices. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type AudioCtor = new () => AudioContext;

/** Resolve the browser's AudioContext constructor (with legacy webkit fallback). */
function getAudioContextCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/** Linear fade helper that holds the current value before ramping (never abrupt). */
function rampParam(param: AudioParam, value: number, now: number, dur: number): void {
  const t = Math.max(0, now);
  const end = t + Math.max(0.02, dur);
  try {
    const holdable = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => void };
    if (typeof holdable.cancelAndHoldAtTime === 'function') {
      holdable.cancelAndHoldAtTime(t);
    } else {
      param.cancelScheduledValues(t);
      param.setValueAtTime(param.value, t);
    }
    param.linearRampToValueAtTime(value, end);
  } catch {
    try {
      param.cancelScheduledValues(t);
      param.setValueAtTime(param.value, t);
      param.linearRampToValueAtTime(value, end);
    } catch {
      /* ignore */
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Node bags — every scheduled note / SFX owns a bag that cleans itself up.
// ─────────────────────────────────────────────────────────────────────────────

interface Bag {
  nodes: AudioNode[];
  sources: AudioScheduledSourceNode[];
  /** Latest scheduled stop time (context seconds). */
  end: number;
  /** Sources that have been started and have not yet fired `ended`. */
  pending: number;
  cleaned: boolean;
}

function makeBag(): Bag {
  return { nodes: [], sources: [], end: 0, pending: 0, cleaned: false };
}

/** Register a node for automatic disconnection. */
function track<T extends AudioNode>(bag: Bag, node: T): T {
  bag.nodes.push(node);
  return node;
}

/** Disconnect everything in the bag and drop references (idempotent). */
function cleanupBag(bag: Bag): void {
  if (bag.cleaned) return;
  bag.cleaned = true;
  for (const s of bag.sources) {
    try {
      s.onended = null;
    } catch {
      /* ignore */
    }
  }
  for (const n of bag.nodes) {
    try {
      n.disconnect();
    } catch {
      /* ignore */
    }
  }
  bag.nodes.length = 0;
  bag.sources.length = 0;
  bag.pending = 0;
}

/** Force-stop any remaining sources, then disconnect (used when stealing/disposing). */
function abortBag(bag: Bag): void {
  if (bag.cleaned) return;
  for (const s of bag.sources) {
    try {
      s.stop();
    } catch {
      /* ignore */
    }
  }
  cleanupBag(bag);
}

/**
 * Attach lifecycle handling to a source and start it.
 * When the final source in a bag ends, the bag disconnects itself.
 */
function startSource(bag: Bag, src: AudioScheduledSourceNode, when: number, stopAt: number, offset = 0): void {
  if (bag.cleaned) return;
  const stop = Math.max(stopAt, when + 0.01);
  bag.sources.push(src);
  bag.pending++;
  bag.end = Math.max(bag.end, stop);
  src.onended = () => {
    bag.pending--;
    if (bag.pending <= 0) cleanupBag(bag);
  };
  try {
    if (offset > 0 && 'buffer' in src) {
      (src as AudioBufferSourceNode).start(when, offset);
    } else {
      src.start(when);
    }
    src.stop(stop);
  } catch {
    src.onended = null;
    bag.pending--;
    if (bag.pending <= 0) cleanupBag(bag);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Envelopes
// ─────────────────────────────────────────────────────────────────────────────

interface EnvSpec {
  /** Attack time in seconds. */
  a?: number;
  /** Decay time (percussive), or decay-to-sustain time when `s` is set. */
  d?: number;
  /** Sustain level 0..1 (fraction of peak). When set, envelope holds then releases. */
  s?: number;
  /** Hold time at sustain level (seconds). */
  hold?: number;
  /** Release time (seconds). */
  r?: number;
}

function envLength(e: EnvSpec): number {
  const a = Math.max(0.002, e.a ?? 0.004);
  if (e.s !== undefined) {
    const d = Math.max(0.005, e.d ?? 0.05);
    const hold = Math.max(0, e.hold ?? 0);
    const r = Math.max(0.01, e.r ?? 0.2);
    return a + d + hold + r + 0.012;
  }
  return a + Math.max(0.01, e.d ?? 0.15) + 0.012;
}

/**
 * Apply an envelope to an AudioParam starting at time `t`.
 * - Percussive (no `s`): 0 → peak → exponential decay to silence.
 * - Sustained (`s` given): attack → decay to sustain → hold → exponential release.
 * Returns the time at which the envelope reaches zero.
 */
function applyEnv(param: AudioParam, t: number, peak: number, e: EnvSpec): number {
  const a = Math.max(0.002, e.a ?? 0.004);
  const pk = Math.max(0.0002, peak);
  param.setValueAtTime(0, t);
  param.linearRampToValueAtTime(pk, t + a);
  if (e.s !== undefined) {
    const d = Math.max(0.005, e.d ?? 0.05);
    const sus = Math.max(0.0002, pk * clamp(e.s, 0, 1));
    param.linearRampToValueAtTime(sus, t + a + d);
    const hold = Math.max(0, e.hold ?? 0);
    const holdEnd = t + a + d + hold;
    if (hold > 0) param.setValueAtTime(sus, holdEnd);
    const r = Math.max(0.01, e.r ?? 0.2);
    param.exponentialRampToValueAtTime(0.0001, holdEnd + r);
    param.linearRampToValueAtTime(0, holdEnd + r + 0.012);
    return holdEnd + r + 0.012;
  }
  const d = Math.max(0.01, e.d ?? 0.15);
  param.exponentialRampToValueAtTime(0.0001, t + a + d);
  param.linearRampToValueAtTime(0, t + a + d + 0.012);
  return t + a + d + 0.012;
}

// ─────────────────────────────────────────────────────────────────────────────
// Low-level synthesis primitives
// ─────────────────────────────────────────────────────────────────────────────

interface NoiseBuffers {
  white: AudioBuffer;
  pink: AudioBuffer;
}

interface FilterSpec {
  type?: BiquadFilterType;
  f: number;
  f1?: number;
  q?: number;
  glide?: number;
}

interface FmSpec {
  /** Modulator frequency = carrier × ratio. */
  ratio?: number;
  /** Peak frequency deviation as a multiple of the carrier frequency. */
  index: number;
  /** Modulator index decay time (seconds). */
  od?: number;
  type?: OscillatorType;
}

interface OscSpec extends EnvSpec {
  type?: OscillatorType;
  /** Frequency in Hz. */
  f: number;
  /** Optional glide target frequency. */
  f1?: number;
  /** Glide time in seconds (defaults to the envelope length). */
  glide?: number;
  detune?: number;
  /** Envelope peak gain. */
  gain: number;
  filter?: FilterSpec;
  fm?: FmSpec;
  vibrato?: { rate: number; depth: number };
}

interface NoiseSpec extends EnvSpec {
  color?: 'white' | 'pink';
  type?: BiquadFilterType;
  f: number;
  f1?: number;
  q?: number;
  glide?: number;
  rate?: number;
  gain: number;
}

/**
 * Create an oscillator voice: osc → [filter] → gain(envelope) → dest.
 * Supports pitch glides, optional FM, optional vibrato and filter sweeps.
 * Returns the time at which the voice goes silent.
 */
function playOsc(ctx: AudioContext, bag: Bag, dest: AudioNode, t: number, spec: OscSpec): number {
  const osc = track(bag, ctx.createOscillator());
  osc.type = spec.type ?? 'sine';

  const f0 = cf(ctx, spec.f);
  const f1 = spec.f1 !== undefined ? cf(ctx, spec.f1) : undefined;
  const envT = envLength(spec);
  const envEnd = t + envT;
  const glideT = Math.max(0.005, spec.glide ?? envT);

  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== undefined && f1 !== f0) {
    osc.frequency.exponentialRampToValueAtTime(f1, t + glideT);
  }
  if (spec.detune !== undefined) osc.detune.setValueAtTime(clamp(spec.detune, -2400, 2400), t);

  let output: AudioNode = osc;
  if (spec.filter) {
    const flt = track(bag, ctx.createBiquadFilter());
    flt.type = spec.filter.type ?? 'lowpass';
    flt.Q.setValueAtTime(clamp(spec.filter.q ?? 0.7, 0.0001, 30), t);
    const ff0 = cf(ctx, spec.filter.f, 20);
    const ff1 = spec.filter.f1 !== undefined ? cf(ctx, spec.filter.f1, 20) : undefined;
    flt.frequency.setValueAtTime(ff0, t);
    if (ff1 !== undefined && ff1 !== ff0) {
      flt.frequency.exponentialRampToValueAtTime(ff1, t + Math.max(0.005, spec.filter.glide ?? glideT));
    }
    osc.connect(flt);
    output = flt;
  }

  const g = track(bag, ctx.createGain());
  applyEnv(g.gain, t, Math.max(0.0002, spec.gain), spec);
  output.connect(g);
  g.connect(dest);

  let stopAt = envEnd + 0.01;

  if (spec.fm) {
    const mod = track(bag, ctx.createOscillator());
    mod.type = spec.fm.type ?? 'sine';
    const ratio = Math.max(0.01, spec.fm.ratio ?? 2);
    mod.frequency.setValueAtTime(cf(ctx, f0 * ratio), t);
    if (f1 !== undefined && f1 !== f0) {
      mod.frequency.exponentialRampToValueAtTime(cf(ctx, f1 * ratio), t + glideT);
    }
    const mg = track(bag, ctx.createGain());
    const modEnv: EnvSpec = {
      a: spec.a ?? 0.004,
      d: spec.fm.od ?? Math.max(0.04, (spec.d ?? 0.15) * 0.45),
    };
    applyEnv(mg.gain, t, Math.max(0.01, f0 * Math.max(0, spec.fm.index)), modEnv);
    mod.connect(mg);
    mg.connect(osc.frequency);
    stopAt = Math.max(stopAt, t + envLength(modEnv) + 0.02);
    startSource(bag, mod, t, stopAt);
  }

  if (spec.vibrato) {
    const lfo = track(bag, ctx.createOscillator());
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(clamp(spec.vibrato.rate, 0.1, 30), t);
    const lg = track(bag, ctx.createGain());
    lg.gain.setValueAtTime(clamp(spec.vibrato.depth, 0, 120), t);
    lfo.connect(lg);
    lg.connect(osc.detune);
    startSource(bag, lfo, t, stopAt);
  }

  startSource(bag, osc, t, stopAt);
  return stopAt;
}

/** Create a filtered noise voice: buffer → filter → gain(envelope) → dest. */
function playNoise(ctx: AudioContext, bag: Bag, dest: AudioNode, t: number, buffers: NoiseBuffers, spec: NoiseSpec): number {
  const src = track(bag, ctx.createBufferSource());
  const buffer = spec.color === 'pink' ? buffers.pink : buffers.white;
  src.buffer = buffer;
  src.loop = true;
  const rate = clamp(spec.rate ?? 1, 0.1, 4);
  if (rate !== 1) src.playbackRate.setValueAtTime(rate, t);

  const flt = track(bag, ctx.createBiquadFilter());
  flt.type = spec.type ?? 'bandpass';
  flt.Q.setValueAtTime(clamp(spec.q ?? 0.9, 0.0001, 30), t);
  const f0 = cf(ctx, spec.f, 20);
  const f1 = spec.f1 !== undefined ? cf(ctx, spec.f1, 20) : undefined;
  const envT = envLength(spec);
  flt.frequency.setValueAtTime(f0, t);
  if (f1 !== undefined && f1 !== f0) {
    flt.frequency.exponentialRampToValueAtTime(f1, t + Math.max(0.005, spec.glide ?? envT));
  }

  const g = track(bag, ctx.createGain());
  applyEnv(g.gain, t, Math.max(0.0002, spec.gain), spec);
  src.connect(flt);
  flt.connect(g);
  g.connect(dest);

  // Start at a random offset so repeated effects never sound identical.
  const dur = buffer.duration > 0 ? buffer.duration : 1;
  const offset = Math.random() * Math.max(0.001, dur - 0.05);
  const stopAt = t + envT + 0.02;
  startSource(bag, src, t, stopAt, offset);
  return stopAt;
}

/** Create (or skip) a per-voice stereo panner feeding `dest`. */
function panTo(ctx: AudioContext, bag: Bag, dest: AudioNode, pan: number | undefined): AudioNode {
  if (pan === undefined || Math.abs(pan) < 0.02 || typeof ctx.createStereoPanner !== 'function') return dest;
  const p = track(bag, ctx.createStereoPanner());
  p.pan.setValueAtTime(clamp(pan, -1, 1), 0);
  p.connect(dest);
  return p;
}

interface FmOpts {
  ratio?: number;
  index?: number;
  od?: number;
  attack?: number;
  cutoff?: number;
  q?: number;
}

/** Bell-like FM voice: sine carrier with inharmonic FM and a gentle lowpass. */
function fmBell(ctx: AudioContext, bag: Bag, dest: AudioNode, t: number, freq: number, gain: number, decay: number, o: FmOpts = {}): void {
  const f = cf(ctx, freq, 20);
  const d = Math.max(0.03, decay);
  const cutoff = o.cutoff !== undefined ? cf(ctx, o.cutoff, 200) : cf(ctx, f * 7, 1600);
  playOsc(ctx, bag, dest, t, {
    type: 'sine',
    f,
    gain,
    a: o.attack ?? 0.004,
    d,
    fm: { ratio: o.ratio ?? 3.5, index: o.index ?? 1.25, od: o.od ?? d * 0.45 },
    filter: { type: 'lowpass', f: cutoff, q: o.q ?? 0.4 },
  });
}

/** Warm mallet / kalimba voice: softer FM with a quicker index decay. */
function fmMallet(ctx: AudioContext, bag: Bag, dest: AudioNode, t: number, freq: number, gain: number, decay: number, o: FmOpts = {}): void {
  const f = cf(ctx, freq, 20);
  const d = Math.max(0.03, decay);
  const cutoff = o.cutoff !== undefined ? cf(ctx, o.cutoff, 200) : cf(ctx, f * 6, 1400);
  playOsc(ctx, bag, dest, t, {
    type: 'sine',
    f,
    gain,
    a: o.attack ?? 0.003,
    d,
    fm: { ratio: o.ratio ?? 3.01, index: o.index ?? 0.75, od: o.od ?? d * 0.28 },
    filter: { type: 'lowpass', f: cutoff, q: o.q ?? 0.5 },
  });
}

interface PluckOpts {
  type?: OscillatorType;
  attack?: number;
  cutoff?: number;
  cutoffEnd?: number;
  q?: number;
}

/** Plucked string / pizzicato voice: oscillator through a decaying lowpass. */
function pluck(ctx: AudioContext, bag: Bag, dest: AudioNode, t: number, freq: number, gain: number, decay: number, o: PluckOpts = {}): void {
  const f = cf(ctx, freq, 20);
  const d = Math.max(0.04, decay);
  playOsc(ctx, bag, dest, t, {
    type: o.type ?? 'triangle',
    f,
    gain,
    a: o.attack ?? 0.003,
    d,
    filter: {
      type: 'lowpass',
      f: cf(ctx, o.cutoff ?? f * 7, 120),
      f1: cf(ctx, o.cutoffEnd ?? f * 2, 100),
      q: o.q ?? 1.2,
      glide: Math.max(0.03, d * 0.55),
    },
  });
}

interface PadOpts {
  gain: number;
  attack: number;
  hold: number;
  release: number;
  decay?: number;
  sustain?: number;
  type?: OscillatorType;
  type2?: OscillatorType;
  /** Detune spread in cents between the two oscillator layers. */
  detune?: number;
  cutoff?: number;
  q?: number;
  pan?: number;
}

/**
 * Lush pad voice: two detuned oscillators → lowpass → slow envelope → panner.
 * Used for the ambient backing beds in every music mode.
 */
function padVoice(ctx: AudioContext, bag: Bag, dest: AudioNode, t: number, midi: number, o: PadOpts): number {
  const f = cf(ctx, hz(midi), 20);
  const env: EnvSpec = {
    a: o.attack,
    d: o.decay ?? 0.25,
    s: o.sustain ?? 0.82,
    hold: o.hold,
    r: o.release,
  };
  const end = t + envLength(env) + 0.03;

  const oscA = track(bag, ctx.createOscillator());
  oscA.type = o.type ?? 'triangle';
  oscA.frequency.setValueAtTime(f, t);
  const det = o.detune ?? 7;
  oscA.detune.setValueAtTime(-det, t);

  const oscB = track(bag, ctx.createOscillator());
  oscB.type = o.type2 ?? 'sine';
  oscB.frequency.setValueAtTime(f, t);
  oscB.detune.setValueAtTime(det + 1.5, t);

  const flt = track(bag, ctx.createBiquadFilter());
  flt.type = 'lowpass';
  flt.Q.setValueAtTime(clamp(o.q ?? 0.6, 0.0001, 20), t);
  const c1 = cf(ctx, o.cutoff ?? 1200, 60);
  const c0 = cf(ctx, c1 * 0.7, 60);
  flt.frequency.setValueAtTime(c0, t);
  flt.frequency.linearRampToValueAtTime(c1, t + Math.max(0.05, o.attack));

  const g = track(bag, ctx.createGain());
  applyEnv(g.gain, t, Math.max(0.0002, o.gain), env);

  oscA.connect(flt);
  oscB.connect(flt);
  flt.connect(g);

  let tail: AudioNode = g;
  if (o.pan !== undefined && Math.abs(o.pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
    const p = track(bag, ctx.createStereoPanner());
    p.pan.setValueAtTime(clamp(o.pan, -1, 1), t);
    g.connect(p);
    tail = p;
  }
  tail.connect(dest);

  startSource(bag, oscA, t, end);
  startSource(bag, oscB, t, end);
  return end;
}

// ─────────────────────────────────────────────────────────────────────────────
// Noise buffer generation (deterministic, generated once per AudioContext)
// ─────────────────────────────────────────────────────────────────────────────

function makeNoiseBuffer(ctx: AudioContext, kind: 'white' | 'pink'): AudioBuffer {
  const sr = ctx.sampleRate > 0 ? ctx.sampleRate : 48000;
  const len = Math.max(64, Math.floor(sr * 2.0));
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);
  const rng = mulberry32(kind === 'white' ? 0x51f15e : 0x9e3779b9);

  if (kind === 'white') {
    for (let i = 0; i < len; i++) data[i] = rng() * 2 - 1;
  } else {
    // Paul Kellet's refined pink noise filter, normalized to a known peak.
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    let peak = 0.0001;
    for (let i = 0; i < len; i++) {
      const w = rng() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
      data[i] = pink;
      const a = Math.abs(pink);
      if (a > peak) peak = a;
    }
    const norm = 0.92 / peak;
    for (let i = 0; i < len; i++) data[i] *= norm;
  }
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// SFX bookkeeping tables
// ─────────────────────────────────────────────────────────────────────────────

/** Minimum spacing (seconds) between two identical effects — avoids stacking/clutter. */
const SFX_MIN_GAP: Partial<Record<SfxName, number>> = {
  hover: 0.045,
  click: 0.022,
  open: 0.03,
  close: 0.03,
  deny: 0.07,
  toast: 0.09,
  attack1: 0.02,
  attack2: 0.02,
  attack3: 0.02,
  thrust: 0.02,
  heavy: 0.03,
  hit: 0.022,
  crit: 0.03,
  kill: 0.028,
  hurt: 0.06,
  dash: 0.05,
  heal: 0.08,
  pickup: 0.03,
  pearl: 0.035,
  chop: 0.035,
  mine: 0.035,
  plant: 0.05,
  water: 0.05,
  harvest: 0.045,
  build_tick: 0.026,
  build_done: 0.08,
  equip: 0.05,
  egg: 0.06,
};

/** Effects that are dropped (rather than evicting an older voice) when saturated. */
const LOW_PRIORITY_SFX: ReadonlySet<SfxName> = new Set<SfxName>([
  'hover', 'click', 'open', 'close', 'toast', 'build_tick',
]);

// ─────────────────────────────────────────────────────────────────────────────
// Music data
// ─────────────────────────────────────────────────────────────────────────────

interface ModeConfig {
  bpm: number;
  stepsPerBar: number;
  /** Delay time in seconds (dotted-8th feel per mode). */
  delayTime: number;
  /** How much of the dry signal is sent into the ping-pong delay. */
  delaySend: number;
  delayFeedback: number;
  /** Lowpass inside the feedback loop; keeps echoes warm. */
  delayCutoff: number;
}

const MODE_CONFIG: Record<ActiveMode, ModeConfig> = {
  // Slow, wistful, luminous — ~60 bpm, 8th-note steps.
  title: { bpm: 60, stepsPerBar: 8, delayTime: 0.75, delaySend: 0.48, delayFeedback: 0.4, delayCutoff: 1900 },
  // Warm cozy lullaby — 76 bpm, 8th-note steps.
  town: { bpm: 76, stepsPerBar: 8, delayTime: (60 / 76) * 0.75, delaySend: 0.22, delayFeedback: 0.28, delayCutoff: 1700 },
  // Mysterious sparse dungeon — 60 bpm, 8th-note steps.
  dungeon: { bpm: 60, stepsPerBar: 8, delayTime: 0.75, delaySend: 0.4, delayFeedback: 0.42, delayCutoff: 1600 },
  // Driving boss fight — 126 bpm, 16th-note steps.
  boss: { bpm: 126, stepsPerBar: 16, delayTime: (60 / 126) * 0.75, delaySend: 0.16, delayFeedback: 0.26, delayCutoff: 2000 },
  // Warm sunrise fanfare — 72 bpm, 8th-note steps.
  ending: { bpm: 72, stepsPerBar: 8, delayTime: (60 / 72) * 0.75, delaySend: 0.3, delayFeedback: 0.36, delayCutoff: 1900 },
};

// ── Title: B minor / D major, 4-bar wistful luminous loop ────────────────────
// Bar 0: Bm7 · Bar 1: Gmaj7 · Bar 2: Dadd9 · Bar 3: Aadd9
const TITLE_CHORDS: ReadonlyArray<{ bass: number; pad: number[]; pool: number[] }> = [
  { bass: 35, pad: [54, 57, 62, 66], pool: [78, 81, 83, 85, 86, 90] }, // B1 | F#3 A3 D4 F#4 | D major colors
  { bass: 31, pad: [55, 59, 62, 66], pool: [79, 81, 83, 86, 90, 93] }, // G1 | G3 B3 D4 F#4
  { bass: 38, pad: [57, 62, 64, 66], pool: [81, 83, 86, 88, 90, 93] }, // D2 | A3 D4 E4 F#4
  { bass: 33, pad: [52, 57, 59, 61], pool: [76, 81, 83, 85, 88, 93] }, // A1 | E3 A3 B3 C#4
];

/** Sparse bell patterns per bar (index into pool, -1 = rest), 8th-note grid. */
const TITLE_BELLS: ReadonlyArray<ReadonlyArray<number>> = [
  [1, -1, 3, -1, 4, -1, 2, -1],
  [0, -1, 2, -1, -1, 4, -1, 3],
  [-1, 1, -1, 3, 4, -1, 2, -1],
  [1, -1, -1, 3, -1, 4, -1, 2],
];

// ── Town: F major I–V–vi–IV lullaby, kalimba arpeggio, gentle pulse ──────────
// Bar 0: Fmaj7 · Bar 1: Cadd9 · Bar 2: Dm7 · Bar 3: Bbadd9
const TOWN_CHORDS: ReadonlyArray<{ bass: number; pad: number[]; pool: number[] }> = [
  { bass: 41, pad: [53, 57, 60, 64], pool: [65, 69, 72, 77, 81] }, // F2 | F3 A3 C4 E4 | F4 A4 C5 F5 A5
  { bass: 36, pad: [52, 55, 60, 62], pool: [67, 72, 76, 79, 84] }, // C2 | E3 G3 C4 D4 | G4 C5 E5 G5 C6
  { bass: 38, pad: [50, 57, 60, 65], pool: [69, 74, 77, 81, 86] }, // D2 | D3 A3 C4 F4 | A4 D5 F5 A5 D6
  { bass: 34, pad: [50, 53, 58, 60], pool: [65, 69, 74, 77, 81] }, // Bb1 | D3 F3 Bb3 C4 | F4 A4 D5 F5 A5
];

const TOWN_ARP: ReadonlyArray<ReadonlyArray<number>> = [
  [0, 1, 2, 3, 2, -1, 1, 2],
  [0, 1, 2, 3, -1, 2, 1, -1],
  [0, 2, 3, 2, 1, -1, 2, 3],
  [0, 1, 2, 4, 3, 2, -1, 1],
];

// ── Dungeon: four depth moods, each a 4-bar minor/modal progression ──────────

interface DungeonBarDef {
  bass: number;
  pad: number[];
  pool: number[];
  /** 8-step pizzicato pattern: index into pool, -1 = rest. */
  pat: ReadonlyArray<number>;
}

interface DungeonMoodDef {
  padType: OscillatorType;
  padType2: OscillatorType;
  padCutoff: number;
  padGain: number;
  padQ: number;
  padAttack: number;
  padHold: number;
  padRelease: number;
  padDetune: number;
  bassGain: number;
  bassCutoff: number;
  pluckType: OscillatorType;
  pluckDecay: number;
  pluckGain: number;
  pluckQ: number;
  /** Lowpass multiplier at pluck onset. */
  pluckCut: number;
  /** Lowpass multiplier at the end of the pluck. */
  pluckCutEnd: number;
  /** Optional rounded sub layer under the pluck. */
  pluckSubType?: OscillatorType;
  pluckSubGain?: number;
  /** Optional soft FM bell an octave above each pluck (shimmer). */
  bellAccent?: number;
  /** Adds an eerie low bell on bars 0 and 2. */
  lowBell?: boolean;
  bars: DungeonBarDef[];
}

const DUNGEON_MOODS: DungeonMoodDef[] = [
  // Depth 1 — D Dorian: airy, youthful, bright plucks and bell shimmer.
  {
    padType: 'triangle', padType2: 'sine', padCutoff: 1500, padGain: 0.04, padQ: 0.5,
    padAttack: 1.1, padHold: 1.9, padRelease: 2.4, padDetune: 8,
    bassGain: 0.085, bassCutoff: 270,
    pluckType: 'triangle', pluckDecay: 0.24, pluckGain: 0.1, pluckQ: 1.0, pluckCut: 6, pluckCutEnd: 2.2,
    bellAccent: 0.018,
    bars: [
      { bass: 38, pad: [50, 57, 60, 65], pool: [62, 65, 69, 72, 74, 77, 81, 84], pat: [0, -1, 2, 3, -1, 5, -1, 4] },  // Dm7
      { bass: 43, pad: [55, 59, 62, 64], pool: [67, 71, 74, 76, 79, 83, 86, 88], pat: [-1, 1, -1, 3, 4, -1, 5, -1] }, // G6/9
      { bass: 38, pad: [50, 57, 60, 64], pool: [62, 65, 69, 72, 76, 77, 81, 84], pat: [0, -1, 2, 4, -1, 5, 4, -1] },   // Dm9
      { bass: 36, pad: [48, 55, 59, 64], pool: [60, 64, 67, 71, 72, 76, 79, 83], pat: [-1, 0, -1, 2, 3, -1, 4, -1] },  // Cmaj7
    ],
  },
  // Depth 2 — E Phrygian: warmer, filtered saw pads and saw/sine pizzicato.
  {
    padType: 'sawtooth', padType2: 'triangle', padCutoff: 880, padGain: 0.032, padQ: 1.1,
    padAttack: 1.2, padHold: 1.9, padRelease: 2.4, padDetune: 6,
    bassGain: 0.092, bassCutoff: 300,
    pluckType: 'sawtooth', pluckDecay: 0.3, pluckGain: 0.07, pluckQ: 2.0, pluckCut: 5, pluckCutEnd: 1.8,
    pluckSubType: 'sine', pluckSubGain: 0.045,
    bars: [
      { bass: 40, pad: [52, 55, 59, 62], pool: [64, 67, 71, 74, 76, 79, 83, 86], pat: [0, -1, 2, 3, -1, 4, -1, 2] },  // Em7
      { bass: 41, pad: [53, 57, 60, 64], pool: [65, 69, 72, 76, 77, 81, 84, 88], pat: [-1, 1, -1, 2, 3, -1, 4, -1] }, // Fmaj7 (bII)
      { bass: 40, pad: [52, 55, 59, 62], pool: [64, 67, 71, 74, 76, 79, 83, 86], pat: [0, 2, -1, 3, -1, 4, 3, -1] },   // Em7
      { bass: 38, pad: [50, 57, 60, 65], pool: [62, 65, 69, 72, 74, 77, 81, 84], pat: [-1, 0, -1, 2, -1, 3, 4, -1] },  // Dm7 (bVII)
    ],
  },
  // Depth 3 — B Locrian: darker, lower register, sparse plucks and low bell.
  {
    padType: 'triangle', padType2: 'sine', padCutoff: 600, padGain: 0.048, padQ: 1.0,
    padAttack: 1.5, padHold: 2.1, padRelease: 2.6, padDetune: 4.5,
    bassGain: 0.1, bassCutoff: 230,
    pluckType: 'triangle', pluckDecay: 0.4, pluckGain: 0.1, pluckQ: 1.5, pluckCut: 3.6, pluckCutEnd: 1.4,
    lowBell: true,
    bars: [
      { bass: 35, pad: [47, 53, 57, 62], pool: [59, 62, 65, 69, 71, 74, 77, 81], pat: [0, -1, 2, -1, 3, -1, 4, -1] },  // Bm7b5
      { bass: 36, pad: [48, 55, 59, 64], pool: [60, 64, 67, 71, 72, 76, 79, 83], pat: [-1, 1, -1, 3, -1, 4, 3, -1] }, // Cmaj7
      { bass: 35, pad: [47, 53, 57, 62], pool: [59, 62, 65, 69, 71, 74, 77, 81], pat: [0, -1, 2, 4, -1, 3, -1, 2] },   // Bm7b5
      { bass: 31, pad: [43, 50, 53, 59], pool: [55, 59, 62, 65, 67, 71, 74, 77], pat: [-1, 0, -1, 2, -1, 3, -1, 4] },  // G7
    ],
  },
  // Depth 4 — C Lydian: majestic, open saw pads and bell-kissed plucks.
  {
    padType: 'sawtooth', padType2: 'triangle', padCutoff: 1450, padGain: 0.03, padQ: 0.9,
    padAttack: 1.0, padHold: 2.0, padRelease: 2.5, padDetune: 9,
    bassGain: 0.095, bassCutoff: 310,
    pluckType: 'sawtooth', pluckDecay: 0.26, pluckGain: 0.06, pluckQ: 1.7, pluckCut: 8, pluckCutEnd: 2.4,
    pluckSubType: 'triangle', pluckSubGain: 0.028,
    bellAccent: 0.03,
    bars: [
      { bass: 36, pad: [48, 55, 59, 62, 64], pool: [60, 64, 67, 71, 74, 76, 79, 83], pat: [0, -1, 2, 3, 4, -1, 5, -1] },  // Cmaj9
      { bass: 38, pad: [50, 57, 64, 66, 69], pool: [62, 66, 69, 71, 74, 78, 81, 86], pat: [-1, 1, 2, -1, 4, 3, -1, 5] }, // Dadd9 (II)
      { bass: 36, pad: [48, 55, 59, 62, 64], pool: [60, 64, 67, 71, 74, 76, 79, 83], pat: [0, 2, 3, -1, 4, -1, 5, 4] },  // Cmaj9
      { bass: 35, pad: [47, 54, 57, 62, 66], pool: [59, 62, 66, 69, 71, 74, 78, 81], pat: [-1, 0, 1, 2, -1, 4, 3, -1] }, // Bm7
    ],
  },
];

// ── Boss: D minor heroic loop, 16th-note energy, 126 bpm ─────────────────────
// Bar 0: Dm7 · Bar 1: Bbmaj7 · Bar 2: F · Bar 3: C
const BOSS_BARS: ReadonlyArray<{ bass: number; pad: number[]; pool: number[] }> = [
  { bass: 38, pad: [50, 57, 60, 65], pool: [62, 65, 69, 72, 74, 77] }, // D2 | D3 A3 C4 F4 | D4 F4 A4 C5 D5 F5
  { bass: 34, pad: [46, 53, 57, 62], pool: [62, 65, 69, 70, 74, 77] }, // Bb1 | Bb2 F3 A3 D4 | D4 F4 A4 Bb4 D5 F5
  { bass: 41, pad: [53, 57, 60, 65], pool: [65, 69, 72, 77, 81, 84] }, // F2 | F3 A3 C4 F4 | F4 A4 C5 F5 A5 C6
  { bass: 36, pad: [48, 55, 60, 64], pool: [64, 67, 72, 76, 79, 84] }, // C2 | C3 G3 C4 E4 | E4 G4 C5 E5 G5 C6
];

const BOSS_ARP: ReadonlyArray<ReadonlyArray<number>> = [
  [0, -1, 1, 2, -1, 3, 2, 1, 0, -1, 1, 2, 3, -1, 4, 3],
  [0, 1, 2, -1, 3, 2, -1, 1, 0, 1, 2, 3, -1, 4, 3, 2],
  [2, -1, 1, 0, 2, -1, 3, 2, 4, -1, 3, 2, 1, -1, 0, 1],
  [0, 2, 3, 1, 2, 4, 3, 2, 0, 2, 3, 1, 4, 3, 2, -1],
];

/** Bass motion per 8th note (semitones from the chord root; all 8 steps pulse). */
const BOSS_BASS_PAT: ReadonlyArray<number> = [0, 0, 12, 0, 0, 0, 12, 7];

// ── Ending: D major sunrise loop, hopeful melody over lush pads ──────────────
// Bar 0: Dadd9 · Bar 1: Gmaj7 · Bar 2: Bm7 · Bar 3: Aadd9
const ENDING_CHORDS: ReadonlyArray<{ bass: number; pad: number[]; pool: number[] }> = [
  { bass: 38, pad: [50, 57, 62, 64, 66], pool: [69, 74, 76, 78, 81] }, // D2 | D3 A3 D4 E4 F#4 | A4 D5 E5 F#5 A5
  { bass: 43, pad: [55, 59, 62, 66], pool: [71, 74, 78, 79, 83] },     // G2 | G3 B3 D4 F#4 | B4 D5 F#5 G5 B5
  { bass: 35, pad: [47, 54, 57, 62, 66], pool: [69, 71, 74, 78, 81] }, // B1 | B2 F#3 A3 D4 F#4 | A4 B4 D5 F#5 A5
  { bass: 33, pad: [52, 57, 61, 64, 71], pool: [69, 71, 73, 76, 81] }, // A1 | E3 A3 C#4 E4 B4 | A4 B4 C#5 E5 A5
];

const ENDING_ARP: ReadonlyArray<ReadonlyArray<number>> = [
  [0, -1, 2, -1, 1, -1, 3, -1],
  [0, -1, 1, 2, -1, 3, -1, 2],
  [-1, 0, -1, 2, 1, -1, 3, -1],
  [0, -1, 1, -1, 2, 3, -1, -1],
];

/** Lead melody: [8th-step within bar, MIDI note, length in 8th steps]. */
const ENDING_MELODY: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  [[0, 78, 1], [1, 81, 1], [2, 86, 2], [4, 81, 1], [5, 83, 1], [6, 81, 1]],
  [[0, 83, 1], [1, 81, 1], [2, 79, 1], [3, 81, 1], [4, 86, 2.4], [7, 83, 1]],
  [[0, 85, 1], [1, 83, 1], [2, 81, 1], [3, 83, 1], [4, 78, 2], [6, 76, 1], [7, 78, 1]],
  [[0, 81, 1.5], [2, 85, 1.5], [4, 83, 1], [5, 81, 1], [6, 76, 1], [7, 78, 1]],
];

// ─────────────────────────────────────────────────────────────────────────────
// Internal runtime structures
// ─────────────────────────────────────────────────────────────────────────────

/** One active SFX call: a bag plus the voice-level gain feeding the SFX bus. */
interface Voice extends Bag {
  ctx: AudioContext;
  out: GainNode;
  /** Start time (context seconds). */
  t0: number;
  /** Pitch multiplier from `sfx` options. */
  pitch: number;
}

/** One playing music mode: note bus + ping-pong delay + fader + sequencer state. */
interface MusicChannel {
  mode: ActiveMode;
  nodes: AudioNode[];
  out: GainNode;
  noteIn: GainNode;
  bags: Bag[];
  step: number;
  nextStepTime: number;
  stepDur: number;
  stepsPerBar: number;
  /** Latched dungeon depth mood (1..4). */
  mood: number;
  stopped: boolean;
  disposeAt: number;
  disposed: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// AudioEngine
// ─────────────────────────────────────────────────────────────────────────────

export class AudioEngine {
  // ── Public-ish state (private fields) ──
  private ctx: AudioContext | null = null;
  private ready = false;

  private master: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private musicSum: GainNode | null = null;
  private sfxSum: GainNode | null = null;
  private noiseBufs: NoiseBuffers | null = null;

  private isMuted = false;
  private musicVol = 1;
  private sfxVol = 1;
  /** Desired / pending music mode. Stored even before unlock. */
  private mode: MusicMode = 'none';
  /** Current active channel (null when mode is 'none' or before unlock). */
  private channel: MusicChannel | null = null;
  /** Channels that are fading out after a mode switch. */
  private fading: MusicChannel[] = [];

  private depthMood = 1;

  private sfxVoices: Voice[] = [];
  private lastSfxAt = new Map<SfxName, number>();

  constructor() {
    // Intentionally does NOT create an AudioContext: browsers require a gesture.
    // Every setting (mode, mute, depth) is remembered and applied on unlock().
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  get muted(): boolean {
    return this.isMuted;
  }

  /**
   * Create/resume the AudioContext and start any pending music.
   * Safe to call many times; call from within a user-gesture handler.
   */
  unlock(): void {
    try {
      let ctx = this.ctx;
      if (!ctx) {
        const Ctor = getAudioContextCtor();
        if (!Ctor) return;
        ctx = new Ctor();
        this.ctx = ctx;
        this.buildGraph(ctx);
      }

      const state: string = ctx.state;
      if (state === 'suspended' || state === 'interrupted') {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => undefined);
      }

      const firstUnlock = !this.ready;
      this.ready = true;

      // Start (or restart, if a previous attempt failed) the desired mode.
      if (this.mode !== 'none' && !this.channel) {
        this.openChannel(this.mode, ctx.currentTime, firstUnlock ? 0.9 : 0.5);
      }
    } catch {
      // Audio is never allowed to break the game.
    }
  }

  /** Music and SFX bus levels, 0..1, independent of the mute switch. */
  setMix(music: number, sfx: number): void {
    this.musicVol = clamp(music, 0, 1);
    this.sfxVol = clamp(sfx, 0, 1);
    try {
      if (!this.ctx || !this.ready) return;
      const now = this.ctx.currentTime;
      if (this.musicSum) rampParam(this.musicSum.gain, MUSIC_LEVEL * this.musicVol, now, 0.08);
      if (this.sfxSum) rampParam(this.sfxSum.gain, SFX_LEVEL * this.sfxVol, now, 0.08);
    } catch {
      /* ignore */
    }
  }

  /** Mute/unmute via smooth master fades; music keeps running underneath. */
  setMuted(muted: boolean): void {
    try {
      const next = !!muted;
      if (next === this.isMuted) return;
      this.isMuted = next;
      if (this.ctx && this.master && this.ready) {
        rampParam(this.master.gain, next ? 0 : MASTER_LEVEL, this.ctx.currentTime, MUTE_FADE);
      }
    } catch {
      /* ignore */
    }
  }

  /**
   * Switch the generative music mode. Before unlock the request is stored and
   * applied on the first unlock(); afterwards channels crossfade smoothly.
   */
  setMusic(mode: MusicMode): void {
    try {
      const next: MusicMode = MUSIC_MODES.has(mode) ? mode : 'none';
      if (next === this.mode) {
        // Defensive recovery: start a missing channel, or stop a stray one.
        if (this.ready && this.ctx) {
          if (next !== 'none' && !this.channel) {
            this.openChannel(next, this.ctx.currentTime, 0.5);
          } else if (next === 'none' && this.channel) {
            this.fadeOutChannel(this.channel, this.ctx.currentTime, STOP_FADE);
            this.channel = null;
          }
        }
        return;
      }
      this.mode = next;

      const ctx = this.ctx;
      if (!ctx || !this.ready) return;

      const now = ctx.currentTime;
      if (this.channel) {
        this.fadeOutChannel(this.channel, now, next === 'none' ? STOP_FADE : CROSSFADE_OUT);
        this.channel = null;
      }
      if (next !== 'none') this.openChannel(next, now, CROSSFADE_IN);
    } catch {
      /* ignore */
    }
  }

  /**
   * Select the dungeon mood for depth 1..4:
   * 1 Dorian (airy/youthful), 2 Phrygian (warmer), 3 Locrian-ish (darker),
   * 4 Lydian (majestic). Latched at the next bar while dungeon music plays.
   */
  setDepthMood(depth: number): void {
    const d = Number.isFinite(depth) ? Math.round(depth) : 1;
    this.depthMood = clamp(d, 1, 4);
  }

  /**
   * Advance the audio engine. Call once per game frame. Music step scheduling
   * is driven from the AudioContext clock with a short lookahead, so `dt` is
   * intentionally not used for timing.
   */
  update(dt: number): void {
    void dt;
    try {
      const ctx = this.ctx;
      if (!ctx || !this.ready) return;
      const now = ctx.currentTime;

      this.pruneSfx(now);

      // Dispose channels whose crossfade has finished.
      if (this.fading.length > 0) {
        const stillFading: MusicChannel[] = [];
        for (const ch of this.fading) {
          if (now >= ch.disposeAt) this.disposeChannel(ch);
          else stillFading.push(ch);
        }
        this.fading = stillFading;
      }

      const ch = this.channel;
      if (!ch) return;

      const state: string = ctx.state;
      if (state === 'running') {
        this.pumpChannel(ch, now);
      } else if (ch.bags.length > 32) {
        // While suspended, just tidy finished note bags.
        ch.bags = ch.bags.filter((b) => !b.cleaned);
      }
    } catch {
      /* never throw from the game loop */
    }
  }

  /**
   * Play a procedural sound effect. Options:
   * - pitch: frequency multiplier (default 1, clamped 0.25..4)
   * - volume: linear gain multiplier (default 1, clamped 0..2)
   * - pan: stereo position -1..1 (default 0)
   */
  sfx(name: SfxName, opts?: { pitch?: number; volume?: number; pan?: number }): void {
    try {
      const ctx = this.ctx;
      if (!ctx || !this.ready || this.isMuted) return;
      const state: string = ctx.state;
      if (state !== 'running') return;

      const now = ctx.currentTime;
      const gap = SFX_MIN_GAP[name] ?? 0.012;
      const last = this.lastSfxAt.get(name);
      if (last !== undefined && now - last < gap) return;

      this.pruneSfx(now);
      if (this.sfxVoices.length >= MAX_SFX_VOICES) {
        if (LOW_PRIORITY_SFX.has(name)) return;
        const oldest = this.sfxVoices.shift();
        if (oldest) abortBag(oldest);
      }

      const volume = num(opts?.volume, 1, 0, 2);
      if (volume <= 0.001) return;
      const pitch = num(opts?.pitch, 1, 0.25, 4);
      const pan = num(opts?.pan, 0, -1, 1);

      this.lastSfxAt.set(name, now);
      const voice = this.createVoice(ctx, now, volume, pan, pitch);
      this.sfxVoices.push(voice);
      try {
        this.renderSfx(name, voice);
      } catch {
        /* discard a partially built voice */
      }
      if (voice.pending === 0) cleanupBag(voice);
    } catch {
      /* SFX must never throw into gameplay code */
    }
  }

  // ── Graph setup & master controls ─────────────────────────────────────────

  private buildGraph(ctx: AudioContext): void {
    // Master limiter: transparent at normal levels, firm on stacked peaks.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 10;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.18;

    const master = ctx.createGain();
    master.gain.value = this.isMuted ? 0 : MASTER_LEVEL;

    const musicSum = ctx.createGain();
    musicSum.gain.value = MUSIC_LEVEL * this.musicVol;

    const sfxSum = ctx.createGain();
    sfxSum.gain.value = SFX_LEVEL * this.sfxVol;

    musicSum.connect(master);
    sfxSum.connect(master);
    master.connect(limiter);
    limiter.connect(ctx.destination);

    this.limiter = limiter;
    this.master = master;
    this.musicSum = musicSum;
    this.sfxSum = sfxSum;
    this.noiseBufs = {
      white: makeNoiseBuffer(ctx, 'white'),
      pink: makeNoiseBuffer(ctx, 'pink'),
    };
  }

  // ── SFX voice lifecycle ───────────────────────────────────────────────────

  private createVoice(ctx: AudioContext, now: number, volume: number, pan: number, pitch: number): Voice {
    const base = makeBag();
    const out = ctx.createGain();
    out.gain.setValueAtTime(volume, now);
    base.nodes.push(out);

    if (Math.abs(pan) > 0.02 && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(clamp(pan, -1, 1), now);
      base.nodes.push(p);
      out.connect(p);
      p.connect(this.sfxSum as GainNode);
    } else {
      out.connect(this.sfxSum as GainNode);
    }

    return { ...base, ctx, out, t0: now + 0.006, pitch };
  }

  private pruneSfx(now: number): void {
    if (this.sfxVoices.length === 0) return;
    const keep: Voice[] = [];
    for (const v of this.sfxVoices) {
      if (!v.cleaned && now > v.end + 0.5) cleanupBag(v);
      if (!v.cleaned) keep.push(v);
    }
    this.sfxVoices = keep;
  }

  /** Oscillator wrapper: start time relative to the SFX voice, pitch applied. */
  private tone(v: Voice, at: number, spec: OscSpec): number {
    return playOsc(v.ctx, v, v.out, v.t0 + Math.max(0, at), scaleOsc(spec, v.pitch));
  }

  /** Noise wrapper: start time relative to the SFX voice, pitch applied. */
  private noise(v: Voice, at: number, spec: NoiseSpec): number {
    const nb = this.noiseBufs;
    if (!nb) return 0;
    return playNoise(v.ctx, v, v.out, v.t0 + Math.max(0, at), nb, scaleNoise(spec, v.pitch));
  }

  /** FM bell at a MIDI pitch (or fractional MIDI for glides). */
  private bell(v: Voice, at: number, midi: number, gain: number, decay: number, o: FmOpts = {}): void {
    fmBell(v.ctx, v, v.out, v.t0 + Math.max(0, at), hz(midi) * v.pitch, gain, decay, o);
  }

  /** Warm mallet at a MIDI pitch. */
  private mallet(v: Voice, at: number, midi: number, gain: number, decay: number, o: FmOpts = {}): void {
    fmMallet(v.ctx, v, v.out, v.t0 + Math.max(0, at), hz(midi) * v.pitch, gain, decay, o);
  }

  /** Classic water-droplet "bloop": a quick upward sine chirp. */
  private bubble(v: Voice, at: number, freq: number, gain: number, dur = 0.09, rise = 1.8): void {
    const f = freq * v.pitch;
    this.tone(v, at, {
      type: 'sine',
      f,
      f1: f * rise,
      glide: dur * 0.9,
      gain,
      a: 0.004,
      d: dur,
    });
  }

  // ── SFX synthesis ─────────────────────────────────────────────────────────

  private renderSfx(name: SfxName, v: Voice): void {
    switch (name) {
      // ── UI ──────────────────────────────────────────────────────────────
      case 'click': {
        // Soft rounded tick: a warm blip with a tiny airy harmonic.
        this.tone(v, 0, { type: 'sine', f: 760, f1: 560, glide: 0.045, gain: 0.17, a: 0.002, d: 0.055 });
        this.tone(v, 0.004, { type: 'sine', f: 1520, gain: 0.04, a: 0.002, d: 0.03 });
        break;
      }
      case 'hover': {
        // Feather-light upward blip.
        this.tone(v, 0, { type: 'sine', f: 1080, f1: 1280, glide: 0.035, gain: 0.075, a: 0.004, d: 0.045 });
        this.tone(v, 0, { type: 'triangle', f: 2160, gain: 0.016, a: 0.004, d: 0.03 });
        break;
      }
      case 'open': {
        // Quick rising fifth with two soft bells.
        this.tone(v, 0, { type: 'sine', f: 620, f1: 930, glide: 0.11, gain: 0.13, a: 0.01, d: 0.16 });
        this.bell(v, 0.03, 81, 0.06, 0.22, { index: 0.8 });
        this.bell(v, 0.075, 88, 0.055, 0.24, { index: 0.8 });
        break;
      }
      case 'close': {
        // Soft falling response.
        this.tone(v, 0, { type: 'sine', f: 880, f1: 560, glide: 0.11, gain: 0.11, a: 0.008, d: 0.15 });
        this.bell(v, 0.02, 81, 0.042, 0.16, { index: 0.6 });
        break;
      }
      case 'deny': {
        // Two muted, descending thuds ("nope") — warm, never buzzy.
        this.tone(v, 0, { type: 'triangle', f: 252, f1: 205, glide: 0.08, gain: 0.17, a: 0.006, d: 0.1, filter: { type: 'lowpass', f: 700, q: 0.7 } });
        this.tone(v, 0.11, { type: 'triangle', f: 212, f1: 165, glide: 0.09, gain: 0.17, a: 0.006, d: 0.13, filter: { type: 'lowpass', f: 620, q: 0.7 } });
        this.tone(v, 0.11, { type: 'sine', f: 106, f1: 82, glide: 0.09, gain: 0.1, a: 0.006, d: 0.12 });
        break;
      }

      // ── Attacks ─────────────────────────────────────────────────────────
      case 'attack1': {
        // Light rising swish + tiny upward chirp.
        this.noise(v, 0, { type: 'bandpass', f: 620, f1: 2500, glide: 0.07, q: 1.1, gain: 0.3, a: 0.03, d: 0.13 });
        this.tone(v, 0.01, { type: 'triangle', f: 520, f1: 880, glide: 0.08, gain: 0.085, a: 0.01, d: 0.08 });
        break;
      }
      case 'attack2': {
        // Falling airy slash with a hint of sparkle.
        this.noise(v, 0, { type: 'bandpass', f: 3200, f1: 900, glide: 0.11, q: 1.5, gain: 0.25, a: 0.018, d: 0.13 });
        this.noise(v, 0, { color: 'pink', type: 'bandpass', f: 900, f1: 480, glide: 0.1, q: 0.8, gain: 0.17, a: 0.02, d: 0.12 });
        this.tone(v, 0.005, { type: 'triangle', f: 760, f1: 500, glide: 0.075, gain: 0.075, a: 0.008, d: 0.08 });
        this.bell(v, 0.03, 95, 0.035, 0.09, { index: 0.7, ratio: 2.0 });
        break;
      }
      case 'attack3': {
        // Bigger two-layer whoosh: low swell + falling air slash + chirp + shimmer.
        this.noise(v, 0, { type: 'bandpass', f: 270, f1: 1450, glide: 0.11, q: 0.9, gain: 0.27, a: 0.05, d: 0.23 });
        this.noise(v, 0.03, { type: 'bandpass', f: 3600, f1: 1400, glide: 0.16, q: 1.3, gain: 0.21, a: 0.035, d: 0.21 });
        this.tone(v, 0.01, { type: 'triangle', f: 400, f1: 760, glide: 0.12, gain: 0.09, a: 0.015, d: 0.14 });
        this.tone(v, 0.045, { type: 'sine', f: 900, f1: 1500, glide: 0.1, gain: 0.05, a: 0.02, d: 0.12 });
        this.bell(v, 0.2, 88, 0.045, 0.26, { index: 0.7, ratio: 2.76 });
        break;
      }
      case 'thrust': {
        // Quick airy jab.
        this.noise(v, 0, { type: 'bandpass', f: 1500, f1: 3800, glide: 0.07, q: 1.4, gain: 0.26, a: 0.008, d: 0.085 });
        this.tone(v, 0, { type: 'sine', f: 900, f1: 1400, glide: 0.055, gain: 0.075, a: 0.005, d: 0.06 });
        this.tone(v, 0, { type: 'triangle', f: 430, f1: 760, glide: 0.06, gain: 0.07, a: 0.006, d: 0.07 });
        break;
      }
      case 'heavy': {
        // Low whoosh + weighty soft thump.
        this.noise(v, 0, { color: 'pink', type: 'bandpass', f: 170, f1: 720, glide: 0.1, q: 0.7, gain: 0.3, a: 0.05, d: 0.27 });
        this.noise(v, 0.04, { type: 'bandpass', f: 1800, f1: 500, glide: 0.16, q: 0.8, gain: 0.09, a: 0.04, d: 0.2 });
        this.tone(v, 0.02, { type: 'sine', f: 128, f1: 46, glide: 0.2, gain: 0.45, a: 0.006, d: 0.26 });
        this.tone(v, 0.02, { type: 'triangle', f: 220, f1: 90, glide: 0.12, gain: 0.12, a: 0.006, d: 0.15, filter: { type: 'lowpass', f: 800, q: 0.6 } });
        break;
      }

      // ── Combat feedback ─────────────────────────────────────────────────
      case 'hit': {
        // Warm punchy thump + tiny click transient.
        this.tone(v, 0, { type: 'sine', f: 196, f1: 62, glide: 0.07, gain: 0.46, a: 0.003, d: 0.15 });
        this.tone(v, 0, { type: 'triangle', f: 392, f1: 150, glide: 0.035, gain: 0.14, a: 0.003, d: 0.06 });
        this.noise(v, 0, { type: 'bandpass', f: 1900, f1: 900, glide: 0.03, q: 1.0, gain: 0.11, a: 0.002, d: 0.035 });
        break;
      }
      case 'crit': {
        // Brighter, bigger hit with glassy sparkle.
        this.tone(v, 0, { type: 'sine', f: 236, f1: 78, glide: 0.08, gain: 0.42, a: 0.003, d: 0.18 });
        this.tone(v, 0, { type: 'triangle', f: 520, f1: 210, glide: 0.04, gain: 0.14, a: 0.003, d: 0.07 });
        this.noise(v, 0, { type: 'bandpass', f: 3000, f1: 1400, glide: 0.04, q: 0.9, gain: 0.13, a: 0.002, d: 0.05 });
        this.noise(v, 0.01, { color: 'pink', type: 'highpass', f: 5200, q: 0.6, gain: 0.09, a: 0.006, d: 0.16 });
        this.bell(v, 0.005, 93, 0.075, 0.32, { index: 1.25 });
        this.bell(v, 0.04, 98, 0.055, 0.28, { index: 1.05 });
        this.bell(v, 0.075, 100, 0.04, 0.26, { index: 0.9 });
        break;
      }
      case 'kill': {
        // Bubbly pop: low pop + three rising bubbles + soft sparkle.
        this.tone(v, 0, { type: 'sine', f: 340, f1: 95, glide: 0.07, gain: 0.34, a: 0.003, d: 0.11 });
        this.bubble(v, 0.02, 480, 0.14, 0.085, 1.75);
        this.bubble(v, 0.075, 620, 0.12, 0.08, 1.8);
        this.bubble(v, 0.13, 800, 0.1, 0.08, 1.85);
        this.bell(v, 0.13, 93, 0.035, 0.22, { index: 0.8 });
        break;
      }
      case 'hurt': {
        // Low, soft thunk + muffled sigh (never grating).
        this.tone(v, 0, { type: 'sine', f: 158, f1: 72, glide: 0.12, gain: 0.4, a: 0.005, d: 0.2 });
        this.tone(v, 0, { type: 'triangle', f: 116, f1: 84, glide: 0.14, gain: 0.14, a: 0.006, d: 0.18, filter: { type: 'lowpass', f: 420, q: 0.6 } });
        this.noise(v, 0, { color: 'pink', type: 'lowpass', f: 340, f1: 200, glide: 0.12, q: 0.7, gain: 0.16, a: 0.006, d: 0.14 });
        this.tone(v, 0.02, { type: 'triangle', f: 300, f1: 214, glide: 0.16, gain: 0.05, a: 0.02, d: 0.18, filter: { type: 'lowpass', f: 700, q: 0.6 } });
        break;
      }
      case 'dash': {
        // Bubbling whoosh: sweeping water rush + quick bubble stream.
        this.noise(v, 0, { type: 'bandpass', f: 420, f1: 2200, glide: 0.1, q: 0.9, gain: 0.26, a: 0.035, d: 0.2 });
        this.noise(v, 0.06, { color: 'pink', type: 'bandpass', f: 1200, f1: 500, glide: 0.14, q: 0.8, gain: 0.22, a: 0.04, d: 0.18 });
        const notes = [520, 640, 760, 900, 1040, 1220];
        notes.forEach((f, i) => this.bubble(v, 0.02 + i * 0.035, f, 0.1 - i * 0.008, 0.07, 1.55));
        break;
      }

      // ── Power-ups ───────────────────────────────────────────────────────
      case 'power_bubble': {
        // Bubbling arpeggio in C major pentatonic, ending on a glint.
        const notes = [72, 76, 79, 81, 84, 88, 91];
        notes.forEach((m, i) => {
          const at = i * 0.045;
          this.bubble(v, at, hz(m), 0.13 - i * 0.008, 0.12, 1.65);
          this.tone(v, at, { type: 'sine', f: hz(m), gain: 0.035, a: 0.01, d: 0.2, filter: { type: 'lowpass', f: 2600, q: 0.5 } });
        });
        this.bell(v, 0.3, 96, 0.045, 0.35, { index: 0.8 });
        break;
      }
      case 'power_urchin': {
        // Quick bright plucks + tiny spike ticks.
        const notes = [76, 79, 83, 88, 91];
        notes.forEach((m, i) => {
          const at = i * 0.042;
          this.mallet(v, at, m, 0.13 - i * 0.012, 0.16, { ratio: 2.0, index: 1.1, od: 0.05 });
          this.noise(v, at, { type: 'bandpass', f: 3400 + i * 250, q: 2.0, gain: 0.045, a: 0.002, d: 0.025 });
        });
        break;
      }
      case 'power_bloom': {
        // Dark blooming swell with a soft bell reveal at the crest.
        this.tone(v, 0, {
          type: 'sawtooth', f: 73.42, gain: 0.1, a: 0.28, d: 0.1, s: 0.9, hold: 0.18, r: 0.32,
          filter: { type: 'lowpass', f: 160, f1: 760, glide: 0.55, q: 1.6 },
        });
        this.tone(v, 0.04, {
          type: 'triangle', f: 110, gain: 0.11, a: 0.3, d: 0.1, s: 0.9, hold: 0.15, r: 0.34,
          filter: { type: 'lowpass', f: 200, f1: 900, glide: 0.55, q: 1.2 },
        });
        this.tone(v, 0.08, {
          type: 'sine', f: 146.83, gain: 0.09, a: 0.3, d: 0.1, s: 0.9, hold: 0.12, r: 0.36,
          filter: { type: 'lowpass', f: 260, f1: 1100, glide: 0.5, q: 0.9 },
        });
        this.noise(v, 0.05, {
          color: 'pink', type: 'bandpass', f: 240, f1: 900, glide: 0.5, q: 0.8, gain: 0.22,
          a: 0.34, d: 0.08, s: 0.9, hold: 0.1, r: 0.3,
        });
        this.bell(v, 0.52, 74, 0.05, 0.45, { index: 0.9 });
        break;
      }
      case 'power_flare': {
        // Bright rising chime run with airy shimmer and a soft pitch sweep.
        const notes = [84, 88, 91, 96, 100];
        notes.forEach((m, i) => this.bell(v, i * 0.045, m, 0.1 - i * 0.012, 0.42, { index: 1.25, od: 0.2 }));
        this.noise(v, 0.02, { color: 'pink', type: 'highpass', f: 4200, q: 0.6, gain: 0.09, a: 0.2, d: 0.08, s: 0.8, hold: 0.05, r: 0.25 });
        this.tone(v, 0, { type: 'sine', f: 523, f1: 2093, glide: 0.3, gain: 0.045, a: 0.05, d: 0.32 });
        break;
      }
      case 'bloom_burst': {
        // Deep pop followed by a cascade of sparkles.
        this.tone(v, 0, { type: 'sine', f: 165, f1: 42, glide: 0.16, gain: 0.5, a: 0.004, d: 0.3 });
        this.noise(v, 0, { color: 'pink', type: 'lowpass', f: 900, f1: 240, glide: 0.2, q: 0.7, gain: 0.2, a: 0.004, d: 0.22 });
        const notes = [84, 86, 88, 91, 93, 98];
        notes.forEach((m, i) => this.bell(v, 0.06 + i * 0.045, m, 0.07 - i * 0.005, 0.55, { index: 1.2, od: 0.25 }));
        break;
      }
      case 'heal': {
        // Warm rising chime over a soft C major pad.
        this.tone(v, 0, { type: 'triangle', f: hz(60), gain: 0.065, a: 0.12, d: 0.1, s: 0.8, hold: 0.3, r: 0.45, filter: { type: 'lowpass', f: 900, q: 0.5 } });
        this.tone(v, 0, { type: 'triangle', f: hz(67), gain: 0.055, a: 0.15, d: 0.1, s: 0.8, hold: 0.3, r: 0.45, filter: { type: 'lowpass', f: 1100, q: 0.5 } });
        const notes = [72, 74, 76, 79, 84];
        notes.forEach((m, i) => {
          const at = 0.03 + i * 0.085;
          this.bell(v, at, m, 0.085 - i * 0.006, 0.55, { index: 0.85, ratio: 3.0, od: 0.22, cutoff: 3600 + i * 350 });
          this.tone(v, at, { type: 'sine', f: hz(m), gain: 0.045, a: 0.02, d: 0.42 });
        });
        break;
      }
      case 'pickup': {
        // Clean bright ping with a fifth above.
        this.bell(v, 0, 88, 0.16, 0.3, { index: 1.0, ratio: 3.5, od: 0.12 });
        this.bell(v, 0.045, 95, 0.07, 0.28, { index: 0.8 });
        this.tone(v, 0, { type: 'sine', f: hz(88), gain: 0.06, a: 0.004, d: 0.22 });
        break;
      }
      case 'pearl': {
        // Sparkly dual bell with airy sheen.
        this.bell(v, 0, 91, 0.13, 0.6, { index: 1.3, ratio: 3.5, od: 0.28 });
        this.bell(v, 0.07, 96, 0.09, 0.55, { index: 1.2, ratio: 3.5, od: 0.25 });
        this.bell(v, 0.07, 100, 0.04, 0.4, { index: 0.9 });
        this.noise(v, 0.01, { color: 'pink', type: 'highpass', f: 6000, q: 0.6, gain: 0.07, a: 0.01, d: 0.18 });
        break;
      }

      // ── World interaction ───────────────────────────────────────────────
      case 'chop': {
        // Woody knock.
        this.tone(v, 0, { type: 'triangle', f: 330, f1: 170, glide: 0.045, gain: 0.26, a: 0.003, d: 0.085 });
        this.tone(v, 0, { type: 'sine', f: 650, f1: 430, glide: 0.03, gain: 0.1, a: 0.003, d: 0.045 });
        this.noise(v, 0, { type: 'bandpass', f: 950, f1: 600, glide: 0.03, q: 2.6, gain: 0.14, a: 0.002, d: 0.045 });
        this.tone(v, 0, { type: 'sine', f: 118, f1: 80, glide: 0.05, gain: 0.15, a: 0.004, d: 0.09 });
        break;
      }
      case 'mine': {
        // Glassy tick.
        this.mallet(v, 0, 98, 0.085, 0.1, { ratio: 2.76, index: 1.4, od: 0.03 });
        this.bell(v, 0.015, 103, 0.045, 0.18, { index: 1.1, ratio: 2.0 });
        this.noise(v, 0, { type: 'bandpass', f: 5200, q: 1.4, gain: 0.07, a: 0.001, d: 0.022 });
        break;
      }
      case 'plant': {
        // Soft earthy pat with a hopeful little lift.
        this.noise(v, 0, { color: 'pink', type: 'lowpass', f: 520, f1: 240, glide: 0.08, q: 0.8, gain: 0.32, a: 0.008, d: 0.13 });
        this.tone(v, 0.01, { type: 'sine', f: 172, f1: 128, glide: 0.08, gain: 0.22, a: 0.006, d: 0.12 });
        this.tone(v, 0.06, { type: 'sine', f: 330, f1: 440, glide: 0.09, gain: 0.06, a: 0.02, d: 0.12 });
        this.bell(v, 0.1, 81, 0.04, 0.25, { index: 0.6 });
        break;
      }
      case 'water': {
        // Pouring water: soft hiss + three rising bloops.
        this.noise(v, 0, { color: 'pink', type: 'bandpass', f: 900, f1: 1500, glide: 0.2, q: 0.6, gain: 0.2, a: 0.04, d: 0.22 });
        this.bubble(v, 0.01, 390, 0.2, 0.11, 1.9);
        this.bubble(v, 0.09, 520, 0.16, 0.1, 1.8);
        this.bubble(v, 0.17, 690, 0.12, 0.085, 1.75);
        break;
      }
      case 'harvest': {
        // Light four-note chime with a soft earthy pluck underneath.
        const notes = [81, 84, 88, 91];
        notes.forEach((m, i) => this.bell(v, i * 0.055, m, 0.1 - i * 0.012, 0.4, { index: 1.0, ratio: 3.0, od: 0.16 }));
        this.tone(v, 0, { type: 'triangle', f: 220, f1: 330, glide: 0.06, gain: 0.07, a: 0.008, d: 0.1, filter: { type: 'lowpass', f: 900, q: 0.6 } });
        break;
      }
      case 'build_tick': {
        // Tiny wooden hammer tap.
        this.noise(v, 0, { type: 'bandpass', f: 1300, f1: 1000, glide: 0.02, q: 2.2, gain: 0.1, a: 0.002, d: 0.028 });
        this.tone(v, 0, { type: 'triangle', f: 540, f1: 360, glide: 0.025, gain: 0.16, a: 0.002, d: 0.045 });
        this.tone(v, 0, { type: 'sine', f: 150, f1: 110, glide: 0.03, gain: 0.12, a: 0.003, d: 0.05 });
        break;
      }
      case 'build_done': {
        // Happy three-note chime: E5 → G5 → C6 with a warm C major tail.
        this.mallet(v, 0, 76, 0.12, 0.3);
        this.mallet(v, 0.12, 79, 0.12, 0.3);
        this.mallet(v, 0.24, 84, 0.14, 0.55);
        this.bell(v, 0.24, 88, 0.07, 0.65, { index: 0.9 });
        this.bell(v, 0.24, 91, 0.05, 0.65, { index: 0.8 });
        this.tone(v, 0.24, { type: 'triangle', f: hz(60), gain: 0.05, a: 0.03, d: 0.3, filter: { type: 'lowpass', f: 900, q: 0.5 } });
        break;
      }
      case 'hatch': {
        // Magical crack + rising arpeggio + glint.
        this.noise(v, 0, { type: 'bandpass', f: 2600, f1: 1800, glide: 0.03, q: 2.0, gain: 0.12, a: 0.002, d: 0.045 });
        this.noise(v, 0.045, { type: 'bandpass', f: 3200, f1: 2200, glide: 0.03, q: 2.2, gain: 0.08, a: 0.002, d: 0.04 });
        this.tone(v, 0, { type: 'sine', f: 300, f1: 190, glide: 0.05, gain: 0.16, a: 0.003, d: 0.08 });
        const notes = [72, 76, 79, 83, 86, 91, 96];
        notes.forEach((m, i) => this.bell(v, 0.08 + i * 0.055, m, 0.085 - i * 0.006, 0.42 + i * 0.03, { index: 1.1, ratio: 3.0, od: 0.2 }));
        this.mallet(v, 0.08 + 6 * 0.055, 100, 0.05, 0.5);
        break;
      }
      case 'craft': {
        // Anvil-ish bell double-strike + sparkling shimmer.
        this.bell(v, 0, 81, 0.12, 0.55, { ratio: 2.76, index: 1.9, od: 0.22, cutoff: 4200 });
        this.bell(v, 0, 88, 0.075, 0.45, { ratio: 1.41, index: 1.5, od: 0.2, cutoff: 4200 });
        this.noise(v, 0, { type: 'bandpass', f: 2400, q: 1.6, gain: 0.09, a: 0.002, d: 0.045 });
        this.bell(v, 0.085, 84, 0.085, 0.62, { ratio: 2.76, index: 1.6, od: 0.25, cutoff: 4800 });
        this.noise(v, 0.085, { type: 'bandpass', f: 3000, q: 1.8, gain: 0.06, a: 0.002, d: 0.04 });
        this.noise(v, 0.1, { color: 'pink', type: 'highpass', f: 5000, q: 0.6, gain: 0.075, a: 0.1, d: 0.08, s: 0.8, hold: 0.05, r: 0.3 });
        this.bell(v, 0.2, 96, 0.035, 0.35, { index: 0.8 });
        break;
      }
      case 'equip': {
        // Slick tiny D major chord with a cloth swish.
        this.noise(v, 0, { type: 'bandpass', f: 1400, f1: 2800, glide: 0.05, q: 1.2, gain: 0.09, a: 0.012, d: 0.06 });
        [74, 81, 86].forEach((m, i) => {
          const at = 0.02 + i * 0.03;
          this.mallet(v, at, m, 0.085 - i * 0.012, 0.22, { index: 0.95 });
          this.tone(v, at, { type: 'sine', f: hz(m), gain: 0.04, a: 0.006, d: 0.18 });
        });
        this.bell(v, 0.075, 93, 0.035, 0.25, { index: 0.8 });
        break;
      }
      case 'room_clear': {
        // Resolving 4-note motif G4 C5 E5 G5, landing on a soft C major chord.
        const seq: Array<[number, number, number]> = [
          [0.0, 67, 0.09],
          [0.11, 72, 0.09],
          [0.22, 76, 0.1],
          [0.34, 79, 0.13],
        ];
        for (const [at, m, g] of seq) {
          this.mallet(v, at, m, g, 0.32, { index: 0.9 });
          this.bell(v, at, m + 12, g * 0.6, 0.45, { index: 1.0, od: 0.18 });
        }
        this.bell(v, 0.34, 84, 0.08, 0.8, { index: 0.9 });
        this.bell(v, 0.34, 88, 0.05, 0.75, { index: 0.8 });
        this.tone(v, 0.34, { type: 'triangle', f: hz(60), gain: 0.06, a: 0.05, d: 0.2, s: 0.8, hold: 0.1, r: 0.45, filter: { type: 'lowpass', f: 900, q: 0.5 } });
        break;
      }
      case 'door': {
        // Stone slide + soft settle thud + rising bubbles.
        this.noise(v, 0, { color: 'pink', type: 'lowpass', f: 150, f1: 420, glide: 0.22, q: 1.4, gain: 0.42, a: 0.06, d: 0.3 });
        this.noise(v, 0.02, { type: 'bandpass', f: 700, f1: 380, glide: 0.28, q: 1.2, gain: 0.07, a: 0.08, d: 0.28 });
        this.tone(v, 0.3, { type: 'sine', f: 112, f1: 58, glide: 0.09, gain: 0.34, a: 0.005, d: 0.18 });
        this.bubble(v, 0.42, 420, 0.1, 0.1, 1.8);
        this.bubble(v, 0.5, 560, 0.075, 0.09, 1.8);
        break;
      }

      // ── Boss ────────────────────────────────────────────────────────────
      case 'boss_roar': {
        // Deep growl swell: detuned low saws opening through a resonant lowpass,
        // a sub sine, and low growl noise. Swells in, holds, releases.
        const roar: EnvSpec = { a: 0.22, d: 0.18, s: 0.85, hold: 0.34, r: 0.42 };
        this.tone(v, 0, {
          type: 'sawtooth', f: 62, f1: 50, glide: 0.9, gain: 0.17, ...roar,
          filter: { type: 'lowpass', f: 180, f1: 520, glide: 0.4, q: 3.2 },
        });
        this.tone(v, 0, {
          type: 'sawtooth', f: 64.5, f1: 52.5, glide: 0.9, gain: 0.14, ...roar,
          filter: { type: 'lowpass', f: 200, f1: 460, glide: 0.45, q: 2.8 },
        });
        this.tone(v, 0, { type: 'sine', f: 46, f1: 38, glide: 0.9, gain: 0.26, ...roar });
        this.noise(v, 0, { color: 'pink', type: 'bandpass', f: 240, f1: 150, glide: 0.8, q: 2.2, gain: 0.34, ...roar });
        break;
      }
      case 'boss_hit': {
        // Heavy meaty thump.
        this.tone(v, 0, { type: 'sine', f: 142, f1: 44, glide: 0.1, gain: 0.52, a: 0.004, d: 0.26 });
        this.tone(v, 0, { type: 'triangle', f: 260, f1: 96, glide: 0.06, gain: 0.18, a: 0.004, d: 0.11, filter: { type: 'lowpass', f: 1000, q: 0.8 } });
        this.noise(v, 0, { color: 'pink', type: 'lowpass', f: 420, f1: 190, glide: 0.09, q: 0.9, gain: 0.32, a: 0.004, d: 0.16 });
        this.noise(v, 0, { type: 'bandpass', f: 1500, f1: 700, glide: 0.04, q: 0.9, gain: 0.075, a: 0.002, d: 0.05 });
        break;
      }
      case 'boss_die': {
        // Big low boom, descending bell/bubble cascade, bubbly wash, final chime.
        this.tone(v, 0, { type: 'sine', f: 105, f1: 32, glide: 0.5, gain: 0.48, a: 0.006, d: 0.75 });
        this.noise(v, 0, { color: 'pink', type: 'lowpass', f: 700, f1: 130, glide: 0.6, q: 0.8, gain: 0.32, a: 0.02, d: 0.7 });
        this.noise(v, 0.05, { type: 'bandpass', f: 2800, f1: 600, glide: 0.9, q: 0.7, gain: 0.09, a: 0.08, d: 0.9 });
        const cascade = [96, 93, 91, 88, 86, 84, 81, 79, 76, 74, 72, 69, 67, 64, 62, 60];
        cascade.forEach((m, i) => {
          const at = 0.08 + i * 0.075;
          this.bell(v, at, m, 0.08 - i * 0.003, 0.45, { index: 1.2, ratio: 3.0, od: 0.18 });
          if (i % 2 === 0) this.bubble(v, at + 0.02, hz(m), 0.06, 0.09, 1.6);
        });
        this.bubble(v, 1.0, 500, 0.06, 0.1, 1.7);
        this.bubble(v, 1.14, 650, 0.05, 0.09, 1.75);
        this.bell(v, 1.25, 72, 0.06, 0.6, { index: 0.7 });
        break;
      }

      // ── Progression & big moments ───────────────────────────────────────
      case 'unlock': {
        // Bright two-note chime: E6 → B6 with airy sheen.
        this.bell(v, 0, 88, 0.12, 0.5, { index: 1.15, ratio: 3.5, od: 0.22 });
        this.bell(v, 0.11, 95, 0.13, 0.65, { index: 1.15, ratio: 3.5, od: 0.28 });
        this.mallet(v, 0, 88, 0.07, 0.3);
        this.mallet(v, 0.11, 95, 0.08, 0.4);
        this.noise(v, 0.02, { color: 'pink', type: 'highpass', f: 5600, q: 0.6, gain: 0.07, a: 0.06, d: 0.22 });
        break;
      }
      case 'descend': {
        // Deep descending whoosh + mechanical hum + soft ratchet clunks.
        this.noise(v, 0, { color: 'pink', type: 'bandpass', f: 1500, f1: 160, glide: 0.55, q: 0.8, gain: 0.34, a: 0.08, d: 0.55 });
        this.tone(v, 0, {
          type: 'triangle', f: 110, f1: 55, glide: 0.7, gain: 0.16, a: 0.06, d: 0.1, s: 0.85, hold: 0.25, r: 0.4,
          filter: { type: 'lowpass', f: 420, f1: 200, glide: 0.7, q: 1.8 },
        });
        this.tone(v, 0, {
          type: 'sawtooth', f: 55, f1: 41, glide: 0.7, gain: 0.055, a: 0.1, d: 0.1, s: 0.8, hold: 0.2, r: 0.4,
          filter: { type: 'lowpass', f: 260, f1: 120, glide: 0.7, q: 2.2 },
        });
        [0.08, 0.22, 0.36, 0.5].forEach((at, i) => {
          this.tone(v, at, { type: 'triangle', f: 190 - i * 14, f1: 120 - i * 10, glide: 0.04, gain: 0.075, a: 0.004, d: 0.06, filter: { type: 'lowpass', f: 700, q: 1.2 } });
          this.noise(v, at, { type: 'bandpass', f: 800, q: 2.5, gain: 0.035, a: 0.002, d: 0.03 });
        });
        this.bubble(v, 0.62, 300, 0.08, 0.12, 1.6);
        break;
      }
      case 'victory': {
        // ~2.5 s cozy fanfare in C major (I – IV – V – I):
        // C5 E5 G5 C6 | A5 C6 | G5 B5 D6 | C6.
        const melody: Array<[number, number, number, number]> = [
          [0.0, 72, 0.1, 0.34],
          [0.15, 76, 0.1, 0.34],
          [0.3, 79, 0.11, 0.34],
          [0.45, 84, 0.16, 0.62],
          [0.98, 81, 0.09, 0.26],
          [1.12, 84, 0.1, 0.26],
          [1.32, 79, 0.095, 0.26],
          [1.44, 83, 0.1, 0.26],
          [1.56, 86, 0.115, 0.3],
          [1.8, 84, 0.17, 0.72],
        ];
        for (const [at, m, g, d] of melody) {
          this.bell(v, at, m, g, d, { index: 1.0, od: d * 0.4, cutoff: 5600 });
          this.tone(v, at, { type: 'triangle', f: hz(m), gain: g * 0.7, a: 0.014, d: d + 0.22, filter: { type: 'lowpass', f: 3000, q: 0.4 } });
        }
        // Warm pad chords: C, F, G, final held C.
        const chords: Array<[number, number[], number, number]> = [
          [0.0, [48, 55, 60, 64, 67], 0.26, 0.22],
          [0.96, [53, 57, 60, 65], 0.22, 0.18],
          [1.3, [55, 59, 62, 67], 0.22, 0.18],
          [1.74, [48, 55, 60, 64, 67, 72], 0.5, 0.34],
        ];
        for (const [at, notes, hold, rel] of chords) {
          for (const m of notes) {
            this.tone(v, at, {
              type: 'triangle', f: hz(m), gain: 0.055, a: 0.05, d: 0.07, s: 0.78, hold, r: rel,
              filter: { type: 'lowpass', f: 1150, q: 0.5 },
            });
          }
        }
        // Bass roots.
        const basses: Array<[number, number, number, number]> = [
          [0.0, 36, 0.26, 0.22],
          [0.96, 41, 0.22, 0.18],
          [1.3, 43, 0.22, 0.18],
          [1.74, 36, 0.5, 0.34],
        ];
        for (const [at, m, hold, rel] of basses) {
          this.tone(v, at, { type: 'sine', f: hz(m), gain: 0.2, a: 0.03, d: 0.07, s: 0.8, hold, r: rel });
          this.tone(v, at, { type: 'triangle', f: hz(m + 12), gain: 0.055, a: 0.03, d: 0.07, s: 0.75, hold, r: rel, filter: { type: 'lowpass', f: 480, q: 0.5 } });
        }
        // Soft timpani-like thumps on the big downbeats.
        this.tone(v, 0.0, { type: 'sine', f: 122, f1: 62, glide: 0.11, gain: 0.22, a: 0.005, d: 0.22 });
        this.tone(v, 0.45, { type: 'sine', f: 112, f1: 56, glide: 0.12, gain: 0.24, a: 0.005, d: 0.26 });
        this.tone(v, 1.74, { type: 'sine', f: 120, f1: 54, glide: 0.14, gain: 0.27, a: 0.005, d: 0.3 });
        // Final sparkle + airy rise + happy bubbles.
        [84, 88, 91, 96].forEach((m, i) => this.bell(v, 1.84 + i * 0.055, m, 0.05 - i * 0.006, 0.55, { index: 0.95, od: 0.22, cutoff: 5600 }));
        this.noise(v, 0.0, { color: 'pink', type: 'highpass', f: 3800, q: 0.6, gain: 0.08, a: 0.3, d: 0.08, s: 0.8, hold: 0.35, r: 0.6 });
        this.bubble(v, 1.92, 520, 0.045, 0.1, 1.6);
        this.bubble(v, 2.03, 660, 0.04, 0.1, 1.65);
        this.bubble(v, 2.14, 780, 0.035, 0.1, 1.7);
        break;
      }
      case 'death': {
        // Gentle descending sigh with soft trailing bubbles.
        this.noise(v, 0, { color: 'pink', type: 'bandpass', f: 950, f1: 260, glide: 0.7, q: 0.7, gain: 0.24, a: 0.08, d: 0.8 });
        const notes = [79, 76, 72, 69, 64]; // G5 E5 C5 A4 E4
        notes.forEach((m, i) => {
          const at = 0.02 + i * 0.14;
          this.tone(v, at, {
            type: 'triangle', f: hz(m), f1: hz(m) * 0.985, glide: 0.5, gain: 0.12 - i * 0.01, a: 0.035, d: 0.42,
            filter: { type: 'lowpass', f: 1500, q: 0.5 },
          });
          this.tone(v, at, { type: 'sine', f: hz(m), gain: 0.06, a: 0.04, d: 0.46 });
        });
        this.bubble(v, 0.5, 480, 0.05, 0.12, 1.5);
        this.bubble(v, 0.75, 390, 0.045, 0.13, 1.5);
        this.bubble(v, 0.98, 320, 0.04, 0.14, 1.45);
        break;
      }
      case 'egg': {
        // Curious "boi-oi-oing" wobble.
        this.tone(v, 0, {
          type: 'sine', f: 420, f1: 600, glide: 0.12, gain: 0.16, a: 0.01, d: 0.1, s: 0.7, hold: 0.1, r: 0.14,
          vibrato: { rate: 11, depth: 55 },
        });
        this.tone(v, 0, {
          type: 'triangle', f: 840, f1: 1200, glide: 0.12, gain: 0.045, a: 0.012, d: 0.1, s: 0.6, hold: 0.08, r: 0.14,
          vibrato: { rate: 11, depth: 55 },
          filter: { type: 'lowpass', f: 2400, q: 0.7 },
        });
        this.noise(v, 0, {
          type: 'bandpass', f: 2200, f1: 3200, glide: 0.1, q: 2.0, gain: 0.04,
          a: 0.01, d: 0.08, s: 0.6, hold: 0.05, r: 0.1,
        });
        break;
      }
      case 'toast': {
        // Subtle notification: soft rising fourth E6 → A6.
        this.bell(v, 0, 88, 0.055, 0.32, { index: 0.75, ratio: 3.0, od: 0.15 });
        this.bell(v, 0.085, 93, 0.06, 0.42, { index: 0.75, ratio: 3.0, od: 0.18 });
        this.mallet(v, 0, 88, 0.035, 0.2);
        break;
      }
      default:
        break;
    }
  }

  // ── Music channel lifecycle ───────────────────────────────────────────────

  private openChannel(mode: ActiveMode, now: number, fadeIn: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicSum) return;
    const cfg = MODE_CONFIG[mode];
    const stepDur = (60 / cfg.bpm) * (4 / cfg.stepsPerBar);

    const nodes: AudioNode[] = [];
    const mk = <T extends AudioNode>(n: T): T => {
      nodes.push(n);
      return n;
    };

    // Fader: fades the whole channel (dry + delay tails) in/out.
    const out = mk(ctx.createGain());
    out.gain.setValueAtTime(0.0001, now);
    out.gain.linearRampToValueAtTime(1, now + Math.max(0.05, fadeIn));

    // Note bus: everything lands here, then splits into dry + delay send.
    const noteIn = mk(ctx.createGain());
    const dry = mk(ctx.createGain());
    dry.gain.value = 1;
    const send = mk(ctx.createGain());
    send.gain.value = clamp(cfg.delaySend, 0, 1);

    // Ping-pong delay: send → delayL → (panL) → out
    //                              └→ delayR → (panR) → out
    //                                 delayR → fbFilter → fbGain → delayL
    const delayL = mk(ctx.createDelay(2));
    const delayR = mk(ctx.createDelay(2));
    const dTime = clamp(cfg.delayTime, 0.02, 1.9);
    delayL.delayTime.value = dTime;
    delayR.delayTime.value = dTime;

    const fbFilter = mk(ctx.createBiquadFilter());
    fbFilter.type = 'lowpass';
    fbFilter.frequency.value = clamp(cfg.delayCutoff, 200, 12000);
    fbFilter.Q.value = 0.3;

    const fb = mk(ctx.createGain());
    fb.gain.value = clamp(cfg.delayFeedback, 0, 0.75);

    noteIn.connect(dry);
    dry.connect(out);
    noteIn.connect(send);
    send.connect(delayL);

    if (typeof ctx.createStereoPanner === 'function') {
      const panL = mk(ctx.createStereoPanner());
      panL.pan.value = -0.55;
      const panR = mk(ctx.createStereoPanner());
      panR.pan.value = 0.55;
      delayL.connect(panL);
      panL.connect(out);
      delayL.connect(delayR);
      delayR.connect(panR);
      panR.connect(out);
    } else {
      delayL.connect(out);
      delayL.connect(delayR);
      delayR.connect(out);
    }
    delayR.connect(fbFilter);
    fbFilter.connect(fb);
    fb.connect(delayL);

    out.connect(this.musicSum);

    const ch: MusicChannel = {
      mode,
      nodes,
      out,
      noteIn,
      bags: [],
      step: 0,
      nextStepTime: now + 0.08,
      stepDur,
      stepsPerBar: cfg.stepsPerBar,
      mood: clamp(Math.round(this.depthMood), 1, 4),
      stopped: false,
      disposeAt: Infinity,
      disposed: false,
    };

    this.channel = ch;
    // If the context is still suspended (async resume inside unlock), the first
    // update() after it starts running will begin scheduling from the top.
    const state: string = ctx.state;
    if (state === 'running') this.pumpChannel(ch, now);
  }

  /** Fade a channel out, stop scheduling, and queue it for disposal. */
  private fadeOutChannel(ch: MusicChannel, now: number, dur: number): void {
    ch.stopped = true;
    try {
      const g = ch.out.gain;
      const holdable = g as AudioParam & { cancelAndHoldAtTime?: (t: number) => void };
      if (typeof holdable.cancelAndHoldAtTime === 'function') {
        holdable.cancelAndHoldAtTime(now);
      } else {
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
      }
      g.linearRampToValueAtTime(0, now + dur);
    } catch {
      /* ignore */
    }
    ch.disposeAt = now + dur + 0.25;
    this.fading.push(ch);
    while (this.fading.length > 2) {
      const old = this.fading.shift();
      if (old) this.disposeChannel(old);
    }
  }

  /** Immediately stop and disconnect a channel and all of its scheduled notes. */
  private disposeChannel(ch: MusicChannel): void {
    if (ch.disposed) return;
    ch.disposed = true;
    ch.stopped = true;
    for (const bag of ch.bags) {
      for (const s of bag.sources) {
        try {
          s.stop();
        } catch {
          /* ignore */
        }
      }
      cleanupBag(bag);
    }
    ch.bags.length = 0;
    for (const n of ch.nodes) {
      try {
        n.disconnect();
      } catch {
        /* ignore */
      }
    }
    ch.nodes.length = 0;
  }

  /** Get a fresh note bag attached to the channel (prunes finished ones). */
  private bagFor(ch: MusicChannel): Bag {
    if (ch.bags.length > 48) ch.bags = ch.bags.filter((b) => !b.cleaned);
    const bag = makeBag();
    ch.bags.push(bag);
    return bag;
  }

  /**
   * Schedule every music step that falls inside the lookahead window.
   * Driven exclusively from `update(dt)`; never uses timers.
   */
  private pumpChannel(ch: MusicChannel, now: number): void {
    if (ch.stopped || ch.disposed) return;
    const ctx = this.ctx;
    if (!ctx) return;

    // Prune finished note bags (onended normally cleans them; this is a safety net).
    if (ch.bags.length > 0) {
      let dirty = false;
      for (const b of ch.bags) {
        if (b.cleaned) {
          dirty = true;
        } else if (now > b.end + 0.6) {
          cleanupBag(b);
          dirty = true;
        }
      }
      if (dirty) ch.bags = ch.bags.filter((b) => !b.cleaned);
    }

    // Never schedule a step in the past. This only happens after a stall or
    // suspend/resume: skip the missed steps instead of firing overdue notes.
    if (ch.nextStepTime < now - 0.005) ch.nextStepTime = now + 0.05;

    const horizon = now + LOOKAHEAD;
    let guard = 0;
    while (ch.nextStepTime < horizon && guard < MAX_STEPS_PER_PUMP) {
      const t = ch.nextStepTime;
      const bag = this.bagFor(ch);
      try {
        switch (ch.mode) {
          case 'title':
            this.stepTitle(ch, t, bag);
            break;
          case 'town':
            this.stepTown(ch, t, bag);
            break;
          case 'dungeon':
            this.stepDungeon(ch, t, bag);
            break;
          case 'boss':
            this.stepBoss(ch, t, bag);
            break;
          case 'ending':
            this.stepEnding(ch, t, bag);
            break;
        }
      } catch {
        /* skip a failed step, never break the scheduler */
      }
      if (bag.pending === 0) cleanupBag(bag);
      ch.step++;
      ch.nextStepTime += ch.stepDur;
      guard++;
    }
  }

  // ── Music step sequencers ─────────────────────────────────────────────────

  /**
   * TITLE — slow, wistful, luminous.
   * 60 bpm, 8th-note grid (0.5 s/step, 4 s/bar), 4-bar loop in B minor / D major.
   * Slow detuned pad chords + soft sub bass, a breath of "ocean air" noise once
   * per bar, and a sparse bell arpeggio with dotted-quarter ping-pong echoes.
   */
  private stepTitle(ch: MusicChannel, t: number, bag: Bag): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const s = ch.step % 8;
    const bar = Math.floor(ch.step / 8) % 4;
    const chord = TITLE_CHORDS[bar];

    if (s === 0) {
      // Luminous pad chord, slowly swelling and overlapping into the next bar.
      const pans = [-0.32, 0.22, -0.12, 0.3];
      chord.pad.forEach((m, i) => {
        padVoice(ctx, bag, ch.noteIn, t, m, {
          gain: 0.05, attack: 1.4, decay: 0.4, sustain: 0.82, hold: 2.0, release: 2.6,
          type: 'triangle', type2: 'sine', detune: 7.5, cutoff: 1450, q: 0.5,
          pan: pans[i % pans.length],
        });
      });
      padVoice(ctx, bag, ch.noteIn, t, chord.bass, {
        gain: 0.1, attack: 0.9, decay: 0.3, sustain: 0.8, hold: 1.8, release: 2.0,
        type: 'sine', type2: 'triangle', detune: 2.5, cutoff: 300, q: 0.5,
      });
      if (this.noiseBufs) {
        playNoise(ctx, bag, panTo(ctx, bag, ch.noteIn, 0.15), t, this.noiseBufs, {
          color: 'pink', type: 'bandpass', f: 880, q: 0.6, gain: 0.034,
          a: 1.8, d: 0.5, s: 0.7, hold: 0.4, r: 1.6,
        });
      }
    }

    const idx = TITLE_BELLS[bar][s];
    if (idx >= 0) {
      const midi = chord.pool[idx % chord.pool.length];
      const accent = s === 0 ? 1 : 0.82;
      const pan = s % 2 === 0 ? -0.28 : 0.28;
      fmBell(ctx, bag, panTo(ctx, bag, ch.noteIn, pan), t, hz(midi), 0.082 * accent, 1.7, {
        ratio: 3.5, index: 1.05, od: 0.75, cutoff: 6200,
      });
    }
  }

  /**
   * TOWN — warm, cozy lullaby.
   * 76 bpm, 8th-note grid (~0.395 s/step, 3.16 s/bar), 4-bar loop in F major.
   * Soft triangle pads + continuous bass pad, a gentle root/fifth heartbeat on
   * beats 1 and 3, and a kalimba-style mallet arpeggio (F major pentatonic color).
   */
  private stepTown(ch: MusicChannel, t: number, bag: Bag): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const s = ch.step % 8;
    const bar = Math.floor(ch.step / 8) % 4;
    const chord = TOWN_CHORDS[bar];

    if (s === 0) {
      const pans = [-0.28, 0.2, -0.12, 0.28];
      chord.pad.forEach((m, i) => {
        padVoice(ctx, bag, ch.noteIn, t, m, {
          gain: 0.043, attack: 0.85, decay: 0.35, sustain: 0.8, hold: 1.45, release: 1.9,
          type: 'triangle', type2: 'sine', detune: 7, cutoff: 1180, q: 0.5,
          pan: pans[i % pans.length],
        });
      });
      // Continuous warm bass pad.
      padVoice(ctx, bag, ch.noteIn, t, chord.bass, {
        gain: 0.095, attack: 0.4, decay: 0.3, sustain: 0.8, hold: 1.5, release: 1.5,
        type: 'sine', type2: 'triangle', detune: 2.5, cutoff: 290, q: 0.5,
      });
    }

    // Gentle pulse: root on beat 1, softer fifth on beat 3.
    if (s === 0 || s === 4) {
      const strong = s === 0;
      const f = hz(chord.bass + (strong ? 0 : 7));
      playOsc(ctx, bag, ch.noteIn, t, {
        type: 'sine', f, gain: strong ? 0.14 : 0.075, a: 0.012, d: strong ? 0.95 : 0.65,
      });
      playOsc(ctx, bag, ch.noteIn, t, {
        type: 'triangle', f, gain: strong ? 0.045 : 0.025, a: 0.012, d: strong ? 0.55 : 0.4,
        filter: { type: 'lowpass', f: 340, q: 0.5 },
      });
    }

    // Kalimba arpeggio.
    const idx = TOWN_ARP[bar][s];
    if (idx >= 0) {
      const midi = chord.pool[idx % chord.pool.length];
      const accent = s === 0 ? 1.05 : 0.86;
      const pan = s % 2 === 0 ? -0.2 : 0.2;
      fmMallet(ctx, bag, panTo(ctx, bag, ch.noteIn, pan), t, hz(midi), 0.072 * accent, 0.6, {
        ratio: 3.01, index: 0.8, od: 0.17, cutoff: 3600,
      });
    }

    // Occasional high bell glint at the end of every other 4-bar cycle.
    if (s === 6 && bar === 3 && Math.floor(ch.step / 32) % 2 === 1) {
      fmBell(ctx, bag, panTo(ctx, bag, ch.noteIn, 0.3), t, hz(91), 0.028, 1.1, {
        ratio: 3.5, index: 0.8, od: 0.45, cutoff: 5200,
      });
    }
  }

  /**
   * DUNGEON — mysterious, sparse pads + pizzicato plucks.
   * 60 bpm, 8th-note grid (0.5 s/step, 4 s/bar). The depth mood (1..4) is
   * latched at each bar boundary and selects scale, register, harmony and
   * timbre: D Dorian → E Phrygian → B Locrian → C Lydian.
   */
  private stepDungeon(ch: MusicChannel, t: number, bag: Bag): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const s = ch.step % 8;
    const bar = Math.floor(ch.step / 8) % 4;

    // Latch depth mood at bar starts so changes never garble a bar mid-way.
    if (s === 0) ch.mood = clamp(Math.round(this.depthMood), 1, 4);
    const mood = DUNGEON_MOODS[clamp(ch.mood, 1, 4) - 1];
    const def = mood.bars[bar];

    if (s === 0) {
      // Pad chord spread across the stereo field.
      const n = def.pad.length;
      def.pad.forEach((m, i) => {
        const pan = n > 1 ? -0.32 + (0.64 * i) / (n - 1) : 0;
        padVoice(ctx, bag, ch.noteIn, t, m, {
          gain: mood.padGain, attack: mood.padAttack, decay: 0.4, sustain: 0.82,
          hold: mood.padHold, release: mood.padRelease,
          type: mood.padType, type2: mood.padType2, detune: mood.padDetune,
          cutoff: mood.padCutoff, q: mood.padQ, pan,
        });
      });
      // Deep bass pad.
      padVoice(ctx, bag, ch.noteIn, t, def.bass, {
        gain: mood.bassGain, attack: 0.9, decay: 0.3, sustain: 0.82, hold: 1.8, release: 2.0,
        type: 'sine', type2: 'triangle', detune: 2.5, cutoff: mood.bassCutoff, q: 0.5,
      });
      if (this.noiseBufs) {
        // Cool cave air.
        playNoise(ctx, bag, ch.noteIn, t, this.noiseBufs, {
          color: 'pink', type: 'bandpass', f: 560, q: 0.8, gain: 0.028,
          a: 2.0, d: 0.4, s: 0.7, hold: 0.5, r: 2.0,
        });
      }
    }

    // Pizzicato pluck.
    const idx = def.pat[s];
    if (idx !== undefined && idx >= 0) {
      const midi = def.pool[idx % def.pool.length];
      const f = hz(midi);
      const accent = s === 0 || s === 4 ? 1 : 0.84;
      const pan = s % 2 === 0 ? -0.24 : 0.24;
      const out = panTo(ctx, bag, ch.noteIn, pan);
      pluck(ctx, bag, out, t, f, mood.pluckGain * accent, mood.pluckDecay, {
        type: mood.pluckType,
        cutoff: f * mood.pluckCut,
        cutoffEnd: f * mood.pluckCutEnd,
        q: mood.pluckQ,
      });
      if (mood.pluckSubType && mood.pluckSubGain) {
        // Rounded sub layer that warms the pluck without harsh upper partials.
        playOsc(ctx, bag, out, t, {
          type: mood.pluckSubType, f, gain: mood.pluckSubGain * accent, a: 0.006, d: mood.pluckDecay * 1.05,
          filter: { type: 'lowpass', f: f * 2.4, f1: f * 1.3, q: 0.7, glide: mood.pluckDecay * 0.5 },
        });
      }
      if (mood.bellAccent) {
        // Soft octave bell on the opposite side for airy/majestic shimmer.
        fmBell(ctx, bag, panTo(ctx, bag, ch.noteIn, -pan), t + 0.012, f * 2, mood.bellAccent * accent, 0.7, {
          ratio: 2.0, index: 0.7, od: 0.3, cutoff: 4600,
        });
      }
    }

    // Eerie low bell for the darkest mood, on bars 0 and 2 only.
    if (mood.lowBell && s === 5 && (bar === 0 || bar === 2)) {
      const midi = def.pool[2];
      fmBell(ctx, bag, panTo(ctx, bag, ch.noteIn, bar === 0 ? 0.32 : -0.32), t, hz(midi), 0.04, 1.4, {
        ratio: 2.76, index: 0.9, od: 0.55, cutoff: 2400,
      });
    }
  }

  /**
   * BOSS — driving, energetic, still tasteful.
   * 126 bpm, 16th-note grid (0.119 s/step, 1.9 s/bar), 4-bar loop in D minor.
   * Driving 8th-note saw/sine bass pulse, soft four-on-the-floor kick, offbeat
   * ticks and 16th shaker, a warm pad per bar, a soft brush on beats 2 & 4 and
   * a syncopated triangle/saw pluck arpeggio.
   */
  private stepBoss(ch: MusicChannel, t: number, bag: Bag): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const s = ch.step % 16;
    const bar = Math.floor(ch.step / 16) % 4;
    const def = BOSS_BARS[bar];

    // 1) Per-bar warm pad + occasional high bell accent.
    if (s === 0) {
      const pans = [-0.25, 0.2, 0.3];
      def.pad.slice(1).forEach((m, i) => {
        padVoice(ctx, bag, ch.noteIn, t, m, {
          gain: 0.034, attack: 0.32, decay: 0.25, sustain: 0.72, hold: 1.0, release: 0.85,
          type: 'triangle', type2: 'sawtooth', detune: 6, cutoff: 1000, q: 0.8,
          pan: pans[i % pans.length],
        });
      });
      if (bar === 0 || bar === 2) {
        fmBell(ctx, bag, panTo(ctx, bag, ch.noteIn, bar === 0 ? 0.3 : -0.3), t, hz(def.pool[4] + 12), 0.034, 0.75, {
          ratio: 3.0, index: 0.95, od: 0.3, cutoff: 5200,
        });
      }
    }

    // 2) Driving bass pulse on 8th notes (root / octave / fifth motion).
    if (s % 2 === 0) {
      const bi = s / 2;
      const off = BOSS_BASS_PAT[bi % BOSS_BASS_PAT.length];
      const f = hz(def.bass + off);
      const accent = bi === 0 ? 1 : bi === 2 || bi === 4 || bi === 6 ? 0.86 : 0.72;
      // Sub sine body.
      playOsc(ctx, bag, ch.noteIn, t, {
        type: 'sine', f, gain: 0.125 * accent, a: 0.006, d: 0.17,
      });
      // Filtered saw bite.
      playOsc(ctx, bag, ch.noteIn, t, {
        type: 'sawtooth', f, gain: 0.09 * accent, a: 0.006, d: 0.16,
        filter: { type: 'lowpass', f: 540, f1: 175, q: 1.5, glide: 0.12 },
      });
    }

    // 3) Soft kick on the four beats.
    if (s % 4 === 0) {
      const acc = s === 0 ? 1 : 0.74;
      playOsc(ctx, bag, ch.noteIn, t, {
        type: 'sine', f: 122, f1: 46, glide: 0.09, gain: 0.19 * acc, a: 0.004, d: 0.17,
      });
      if (this.noiseBufs) {
        playNoise(ctx, bag, ch.noteIn, t, this.noiseBufs, {
          color: 'pink', type: 'lowpass', f: 900, f1: 220, glide: 0.03, q: 0.7, gain: 0.09 * acc, a: 0.002, d: 0.03,
        });
      }
    }

    // 4) Soft percussion: offbeat ticks, 16th shaker and a light brush on 2 & 4.
    if (this.noiseBufs) {
      if (s === 2 || s === 6 || s === 10 || s === 14) {
        playNoise(ctx, bag, panTo(ctx, bag, ch.noteIn, 0.18), t, this.noiseBufs, {
          type: 'bandpass', f: 5200, q: 1.3, gain: 0.036, a: 0.002, d: 0.04,
        });
      } else if (s % 2 === 1) {
        playNoise(ctx, bag, panTo(ctx, bag, ch.noteIn, -0.22), t, this.noiseBufs, {
          type: 'bandpass', f: 6800, q: 1.6, gain: 0.014, a: 0.002, d: 0.025,
        });
      }
      if (s === 4 || s === 12) {
        playNoise(ctx, bag, panTo(ctx, bag, ch.noteIn, -0.08), t, this.noiseBufs, {
          type: 'bandpass', f: 1800, q: 0.9, gain: 0.045, a: 0.006, d: 0.12,
        });
      }
    }

    // 5) Energetic syncopated 16th-note pluck arpeggio (triangle + soft saw).
    const idx = BOSS_ARP[bar][s];
    if (idx >= 0) {
      const midi = def.pool[idx % def.pool.length];
      const f = hz(midi);
      const accent = s % 4 === 0 ? 1.05 : s % 2 === 0 ? 0.9 : 0.78;
      const pan = s % 2 === 0 ? -0.22 : 0.22;
      const out = panTo(ctx, bag, ch.noteIn, pan);
      pluck(ctx, bag, out, t, f, 0.068 * accent, 0.15, {
        type: 'triangle', cutoff: f * 5.5, cutoffEnd: f * 1.9, q: 1.5,
      });
      pluck(ctx, bag, out, t, f, 0.025 * accent, 0.11, {
        type: 'sawtooth', cutoff: f * 4.5, cutoffEnd: f * 1.6, q: 1.4,
      });
    }
  }

  /**
   * ENDING — warm sunrise fanfare/pad with a hopeful melody.
   * 72 bpm, 8th-note grid (~0.417 s/step, 3.33 s/bar), 4-bar loop in D major:
   * Dadd9 – Gmaj7 – Bm7 – Aadd9. Lush wide pad, soft bass, kalimba arpeggio,
   * ocean air, bell glints and a singing flute-like lead with vibrato.
   */
  private stepEnding(ch: MusicChannel, t: number, bag: Bag): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const s = ch.step % 8;
    const bar = Math.floor(ch.step / 8) % 4;
    const chord = ENDING_CHORDS[bar];

    if (s === 0) {
      const n = chord.pad.length;
      chord.pad.forEach((m, i) => {
        const pan = -0.34 + (0.68 * i) / Math.max(1, n - 1);
        padVoice(ctx, bag, ch.noteIn, t, m, {
          gain: 0.037, attack: 1.15, decay: 0.4, sustain: 0.82, hold: 1.45, release: 2.2,
          type: 'triangle', type2: 'sine', detune: 8, cutoff: 1400, q: 0.5, pan,
        });
      });
      padVoice(ctx, bag, ch.noteIn, t, chord.bass, {
        gain: 0.098, attack: 0.45, decay: 0.3, sustain: 0.82, hold: 1.55, release: 1.8,
        type: 'sine', type2: 'triangle', detune: 2.5, cutoff: 300, q: 0.5,
      });
      if (this.noiseBufs) {
        playNoise(ctx, bag, panTo(ctx, bag, ch.noteIn, -0.12), t, this.noiseBufs, {
          color: 'pink', type: 'bandpass', f: 820, q: 0.6, gain: 0.032,
          a: 2.0, d: 0.4, s: 0.7, hold: 0.4, r: 1.8,
        });
      }
      // Soft sunrise bell glint between beats.
      if (bar === 0 || bar === 2) {
        fmBell(ctx, bag, panTo(ctx, bag, ch.noteIn, bar === 0 ? 0.32 : -0.3), t + ch.stepDur * 2, hz(bar === 0 ? 93 : 88), 0.028, 1.4, {
          ratio: 3.5, index: 0.85, od: 0.5, cutoff: 5600,
        });
      }
    }

    // Gentle kalimba arpeggio.
    const ai = ENDING_ARP[bar][s];
    if (ai >= 0) {
      const midi = chord.pool[ai % chord.pool.length];
      fmMallet(ctx, bag, panTo(ctx, bag, ch.noteIn, s % 2 === 0 ? -0.22 : 0.22), t, hz(midi), s === 0 ? 0.056 : 0.046, 0.62, {
        ratio: 3.01, index: 0.78, od: 0.18, cutoff: 3400,
      });
    }

    // Hopeful lead melody.
    for (const [step, midi, len] of ENDING_MELODY[bar]) {
      if (step !== s) continue;
      const dur = len * ch.stepDur;
      const f = hz(midi);
      const out = panTo(ctx, bag, ch.noteIn, 0.06);
      // Warm flute-like body with gentle vibrato.
      playOsc(ctx, bag, out, t, {
        type: 'triangle', f, gain: 0.085, a: 0.03, d: dur + 0.38,
        filter: { type: 'lowpass', f: 2800, q: 0.4 },
        vibrato: { rate: 4.8, depth: 6 },
      });
      // Bell-like attack sparkle on top.
      fmBell(ctx, bag, out, t, f, 0.04, Math.min(1.2, dur + 0.35), {
        ratio: 3.0, index: 0.7, od: 0.25, cutoff: 5200,
      });
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Pitch scaling helpers for SFX
// ─────────────────────────────────────────────────────────────────────────────

function scaleOsc(spec: OscSpec, p: number): OscSpec {
  if (p === 1) return spec;
  const out: OscSpec = { ...spec, f: spec.f * p };
  if (spec.f1 !== undefined) out.f1 = spec.f1 * p;
  if (spec.filter) {
    out.filter = {
      ...spec.filter,
      f: spec.filter.f * p,
      ...(spec.filter.f1 !== undefined ? { f1: spec.filter.f1 * p } : {}),
    };
  }
  return out;
}

function scaleNoise(spec: NoiseSpec, p: number): NoiseSpec {
  if (p === 1) return spec;
  const out: NoiseSpec = { ...spec, f: spec.f * p, rate: (spec.rate ?? 1) * clamp(p, 0.5, 2) };
  if (spec.f1 !== undefined) out.f1 = spec.f1 * p;
  return out;
}
