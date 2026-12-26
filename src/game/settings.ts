// Display, audio, and binding preferences. Kept out of the journey save so a
// new haven never wipes your couch setup, and old saves keep loading.

export const PREFS_KEY = 'tidelight_prefs_v1';

export type GraphicsQuality = 'performance' | 'balanced' | 'beautiful';
export type ResolutionMode = 'auto' | '1280x720' | '1600x900' | '1920x1080' | '2560x1440';
export type FpsCap = 0 | 30 | 60 | 120;
export type ActionId =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'attack'
  | 'power'
  | 'dash'
  | 'interact'
  | 'snack'
  | 'pause'
  | 'build'
  | 'citizens'
  | 'map'
  | 'help';

export type BindMap = Record<ActionId, string[]>;
export type PadBindMap = Record<ActionId, number[]>;

export interface GamePrefs {
  version: 1;
  graphics: GraphicsQuality;
  resolution: ResolutionMode;
  fpsCap: FpsCap;
  fullscreen: boolean;
  screenShake: boolean;
  showFps: boolean;
  rumble: boolean;
  musicVolume: number;
  sfxVolume: number;
  keyboardBuddy: boolean;
  keys: BindMap;
  buddyKeys: BindMap;
  pad: PadBindMap;
}

export const ACTION_ORDER: ActionId[] = [
  'moveUp',
  'moveDown',
  'moveLeft',
  'moveRight',
  'attack',
  'power',
  'dash',
  'interact',
  'snack',
  'pause',
  'build',
  'citizens',
  'map',
  'help',
];

export const ACTION_LABEL: Record<ActionId, string> = {
  moveUp: 'Move up',
  moveDown: 'Move down',
  moveLeft: 'Move left',
  moveRight: 'Move right',
  attack: 'Attack',
  power: 'Power',
  dash: 'Dash',
  interact: 'Interact',
  snack: 'Snack',
  pause: 'Pause',
  build: 'Blueprints',
  citizens: 'Citizens',
  map: 'Tide Chart',
  help: 'How to play',
};

export const PAD_LABEL: Record<number, string> = {
  0: 'A',
  1: 'B',
  2: 'X',
  3: 'Y',
  4: 'LB',
  5: 'RB',
  6: 'LT',
  7: 'RT',
  8: 'View',
  9: 'Menu',
  10: 'LS',
  11: 'RS',
  12: 'D-Up',
  13: 'D-Down',
  14: 'D-Left',
  15: 'D-Right',
};

export const PARTY_LOOK = [
  { name: 'Lumi', title: 'Tidekeeper', species: 'otter' as const, color: '#ffd27a' },
  { name: 'Nami', title: 'Ripple', species: 'jelly' as const, color: '#7fe9ff' },
  { name: 'Cori', title: 'Reefmate', species: 'crab' as const, color: '#ff9a7a' },
  { name: 'Sol', title: 'Sunfin', species: 'bunny' as const, color: '#ffe08a' },
];

export function defaultKeys(): BindMap {
  return {
    moveUp: ['KeyW'],
    moveDown: ['KeyS'],
    moveLeft: ['KeyA'],
    moveRight: ['KeyD'],
    attack: ['KeyJ'],
    power: ['KeyK'],
    dash: ['Space', 'ShiftLeft', 'ShiftRight'],
    interact: ['KeyF', 'KeyE'],
    snack: ['KeyQ'],
    pause: ['Escape'],
    build: ['KeyB'],
    citizens: ['Tab'],
    map: ['KeyM'],
    help: ['KeyH'],
  };
}

export function defaultBuddyKeys(): BindMap {
  return {
    moveUp: ['ArrowUp'],
    moveDown: ['ArrowDown'],
    moveLeft: ['ArrowLeft'],
    moveRight: ['ArrowRight'],
    attack: ['Numpad1', 'KeyU'],
    power: ['Numpad2', 'KeyO'],
    dash: ['Numpad0'],
    interact: ['Numpad3', 'KeyP'],
    snack: ['Numpad5'],
    pause: [],
    build: [],
    citizens: [],
    map: [],
    help: [],
  };
}

/** Xbox-style defaults. Any standard-mapped controller uses these indices. */
export function defaultPad(): PadBindMap {
  return {
    moveUp: [12],
    moveDown: [13],
    moveLeft: [14],
    moveRight: [15],
    attack: [2, 7],
    power: [3, 5],
    dash: [1, 6],
    interact: [0],
    snack: [4],
    pause: [9],
    build: [],
    citizens: [],
    map: [8],
    help: [],
  };
}

export function defaultPrefs(): GamePrefs {
  return {
    version: 1,
    graphics: 'balanced',
    resolution: 'auto',
    fpsCap: 0,
    fullscreen: false,
    screenShake: true,
    showFps: false,
    rumble: true,
    musicVolume: 0.85,
    sfxVolume: 1,
    keyboardBuddy: false,
    keys: defaultKeys(),
    buddyKeys: defaultBuddyKeys(),
    pad: defaultPad(),
  };
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function sanitizeBinds(raw: unknown, fallback: BindMap, pad = false): BindMap | PadBindMap {
  const out = { ...fallback } as BindMap;
  if (!isObj(raw)) return out;
  for (const action of ACTION_ORDER) {
    const v = raw[action];
    if (!Array.isArray(v)) continue;
    const list = v.filter((x) => (pad ? typeof x === 'number' && x >= 0 && x <= 15 : typeof x === 'string' && x.length > 0 && x.length < 32));
    out[action] = (pad ? list.slice(0, 3) : list.slice(0, 4)) as never;
  }
  return out;
}

export function sanitizePrefs(raw: unknown): GamePrefs {
  const base = defaultPrefs();
  if (!isObj(raw)) return base;
  const graphics = raw.graphics;
  if (graphics === 'performance' || graphics === 'balanced' || graphics === 'beautiful') base.graphics = graphics;
  const resolution = raw.resolution;
  if (resolution === 'auto' || resolution === '1280x720' || resolution === '1600x900' || resolution === '1920x1080' || resolution === '2560x1440') {
    base.resolution = resolution;
  }
  const fps = raw.fpsCap;
  if (fps === 0 || fps === 30 || fps === 60 || fps === 120) base.fpsCap = fps;
  if (typeof raw.fullscreen === 'boolean') base.fullscreen = raw.fullscreen;
  if (typeof raw.screenShake === 'boolean') base.screenShake = raw.screenShake;
  if (typeof raw.showFps === 'boolean') base.showFps = raw.showFps;
  if (typeof raw.rumble === 'boolean') base.rumble = raw.rumble;
  if (typeof raw.musicVolume === 'number' && Number.isFinite(raw.musicVolume)) base.musicVolume = clamp01(raw.musicVolume);
  if (typeof raw.sfxVolume === 'number' && Number.isFinite(raw.sfxVolume)) base.sfxVolume = clamp01(raw.sfxVolume);
  if (typeof raw.keyboardBuddy === 'boolean') base.keyboardBuddy = raw.keyboardBuddy;
  base.keys = sanitizeBinds(raw.keys, defaultKeys()) as BindMap;
  base.buddyKeys = sanitizeBinds(raw.buddyKeys, defaultBuddyKeys()) as BindMap;
  base.pad = sanitizeBinds(raw.pad, defaultPad() as unknown as BindMap, true) as PadBindMap;
  return base;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

export function loadPrefs(): GamePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return defaultPrefs();
    return sanitizePrefs(JSON.parse(raw));
  } catch {
    return defaultPrefs();
  }
}

export function savePrefs(prefs: GamePrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore quota */
  }
}

/** Live render knobs the FX / shake paths can read without threading prefs everywhere. */
export const renderTune = {
  density: 0.78,
  shake: true,
  rumble: true,
};

export function applyRenderTune(prefs: GamePrefs): void {
  renderTune.density = prefs.graphics === 'performance' ? 0.42 : prefs.graphics === 'beautiful' ? 1 : 0.78;
  renderTune.shake = prefs.screenShake;
  renderTune.rumble = prefs.rumble;
}

export function labelKey(code: string): string {
  const map: Record<string, string> = {
    Space: 'Space',
    Escape: 'Esc',
    Tab: 'Tab',
    Enter: 'Enter',
    ShiftLeft: 'Shift',
    ShiftRight: 'R-Shift',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Numpad0: 'Num 0',
    Numpad1: 'Num 1',
    Numpad2: 'Num 2',
    Numpad3: 'Num 3',
    Numpad5: 'Num 5',
  };
  if (map[code]) return map[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

export function labelKeys(codes: string[]): string {
  if (!codes.length) return '—';
  return codes.map(labelKey).join(' / ');
}

export function labelPad(buttons: number[]): string {
  if (!buttons.length) return '—';
  return buttons.map((b) => PAD_LABEL[b] ?? `Btn ${b}`).join(' / ');
}
