import {
  BLESSINGS,
  CITIZEN_TEMPLATES,
  DEPTHS,
  NODE_ANCHORS,
  PLAYER_BASE_STATS,
  POWERS,
  RESOURCES,
  SAVE_KEY,
  SAVE_VERSION,
  STARTER_BUILDINGS,
  STARTER_PLOTS,
  STARTER_RESOURCES,
  WEAPONS,
  allDepthsCleared,
  citizenFromTemplate,
  getDepth,
  nextDepthToClear,
} from './data';
import type {
  BlessingKey,
  Citizen,
  CropKind,
  Job,
  MetaState,
  Objective,
  PowerId,
  ResourceKey,
  Resources,
  WeaponId,
} from './types';

export function emptyStats() {
  return {
    playSeconds: 0,
    buildsCompleted: 0,
    dungeonRuns: 0,
    roomsCleared: 0,
    enemiesDefeated: 0,
    bossesDefeated: 0,
    crafts: 0,
    hatched: 0,
    gathered: 0,
    deaths: 0,
  };
}

export function createInitialState(): MetaState {
  return {
    version: SAVE_VERSION,
    resources: { ...STARTER_RESOURCES },
    citizens: [citizenFromTemplate(0)],
    eggs: [],
    hatched: [],
    buildings: STARTER_BUILDINGS.map((b) => ({ ...b })),
    plots: STARTER_PLOTS.map((p) => ({ ...p })),
    nodes: NODE_ANCHORS.map((n, i) => ({
      id: `node-${i}`,
      kind: n.kind,
      x: n.x,
      y: n.y,
      variant: n.variant,
      regrow: 0,
      maxRegrow: n.kind === 'tree' ? 26 : 24,
    })),
    clearedDepths: {},
    surfaceUnlocked: false,
    endingSeen: false,
    unlockedWeapons: ['tideblade'],
    equippedWeapon: 'tideblade',
    unlockedPowers: ['bubbleBurst'],
    equippedPower: 'bubbleBurst',
    blessings: { vitality: 0, strength: 0, spirit: 0 },
    stats: emptyStats(),
    settings: { sound: true },
    savedAt: 0,
  };
}

// ── Save / load ──────────────────────────────────────────────────────────────
function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Merge raw save data onto a fresh state, rejecting anything malformed. */
export function sanitizeMeta(raw: unknown): MetaState | null {
  if (!isObj(raw)) return null;
  if (raw.version !== SAVE_VERSION) return null;
  const base = createInitialState();

  // Resources
  if (isObj(raw.resources)) {
    for (const k of Object.keys(base.resources) as ResourceKey[]) {
      const v = raw.resources[k];
      if (typeof v === 'number' && Number.isFinite(v)) base.resources[k] = Math.max(0, Math.floor(v));
    }
  }

  // Citizens
  if (Array.isArray(raw.citizens)) {
    const validSpecies = new Set(['otter', 'crab', 'puffer', 'jelly', 'bunny']);
    const validJobs = new Set(['idle', 'farm', 'lumber', 'mine', 'build', 'guard']);
    const seen = new Set<string>();
    const list: Citizen[] = [];
    for (const c of raw.citizens) {
      if (!isObj(c)) continue;
      if (typeof c.id !== 'string' || typeof c.name !== 'string') continue;
      if (seen.has(c.id)) continue;
      if (!validSpecies.has(String(c.species))) continue;
      seen.add(c.id);
      const tpl = Object.values(CITIZEN_TEMPLATES).find((t) => t.id === c.id);
      list.push({
        id: c.id,
        name: c.name,
        species: c.species as Citizen['species'],
        traitName: typeof c.traitName === 'string' ? c.traitName : tpl?.traitName ?? 'Kind Heart',
        traitDesc: typeof c.traitDesc === 'string' ? c.traitDesc : tpl?.traitDesc ?? 'A welcome face in town.',
        job: validJobs.has(String(c.job)) ? (c.job as Job) : 'idle',
        sourceDepth: typeof c.sourceDepth === 'number' ? c.sourceDepth : 0,
      });
    }
    if (list.length > 0) base.citizens = list;
  }

  // Eggs / hatched
  if (Array.isArray(raw.eggs)) {
    base.eggs = [...new Set(raw.eggs.filter((n): n is number => typeof n === 'number' && n >= 1 && n <= 4))];
  }
  if (Array.isArray(raw.hatched)) {
    base.hatched = [...new Set(raw.hatched.filter((n): n is number => typeof n === 'number' && n >= 1 && n <= 4))];
  }

  // Buildings
  if (Array.isArray(raw.buildings)) {
    const validTypes = new Set(Object.keys(buildingsMap()));
    const list = [];
    const seen = new Set<string>();
    for (const b of raw.buildings) {
      if (!isObj(b)) continue;
      if (typeof b.uid !== 'string' || seen.has(b.uid)) continue;
      if (typeof b.type !== 'string' || !validTypes.has(b.type)) continue;
      if (typeof b.x !== 'number' || typeof b.y !== 'number') continue;
      if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
      seen.add(b.uid);
      list.push({
        uid: b.uid,
        type: b.type as MetaState['buildings'][number]['type'],
        x: b.x,
        y: b.y,
        built: !!b.built,
        progress: typeof b.progress === 'number' ? Math.max(0, Math.min(100, b.progress)) : b.built ? 100 : 0,
      });
    }
    if (list.length > 0) base.buildings = list;
  }

  // Plots
  if (Array.isArray(raw.plots)) {
    const list = [];
    const seen = new Set<string>();
    for (const p of raw.plots) {
      if (!isObj(p)) continue;
      if (typeof p.id !== 'string' || seen.has(p.id)) continue;
      if (typeof p.x !== 'number' || typeof p.y !== 'number') continue;
      if (p.kind !== 'sun' && p.kind !== 'moon') continue;
      seen.add(p.id);
      const kind: CropKind = p.kind === 'moon' ? 'moon' : 'sun';
      list.push({
        id: p.id,
        kind,
        x: p.x,
        y: p.y,
        planted: !!p.planted,
        growth: typeof p.growth === 'number' ? Math.max(0, p.growth) : 0,
        watered: !!p.watered,
        bonus: !!p.bonus,
      });
    }
    base.plots = list;
  }

  // Nodes: match saved state by index/position if possible, otherwise fresh anchors.
  if (Array.isArray(raw.nodes) && raw.nodes.length === NODE_ANCHORS.length) {
    const list = [];
    let ok = true;
    for (let i = 0; i < NODE_ANCHORS.length; i++) {
      const n = raw.nodes[i];
      const a = NODE_ANCHORS[i];
      if (!isObj(n)) {
        ok = false;
        break;
      }
      const regrow = typeof n.regrow === 'number' && Number.isFinite(n.regrow) ? Math.max(0, n.regrow) : 0;
      list.push({
        id: `node-${i}`,
        kind: a.kind,
        x: a.x,
        y: a.y,
        variant: a.variant,
        regrow,
        maxRegrow: a.kind === 'tree' ? 26 : 24,
      });
    }
    if (ok) base.nodes = list;
  }

  // Depths
  if (isObj(raw.clearedDepths)) {
    for (const d of DEPTHS) {
      if (raw.clearedDepths[d.id] === true) base.clearedDepths[d.id] = true;
    }
  }

  base.surfaceUnlocked = allDepthsCleared(base.clearedDepths);
  base.endingSeen = !!raw.endingSeen;

  // Equipment
  if (Array.isArray(raw.unlockedWeapons)) {
    const valid = new Set(Object.keys(WEAPONS));
    const list = raw.unlockedWeapons.filter((w): w is WeaponId => typeof w === 'string' && valid.has(w));
    if (!list.includes('tideblade')) list.unshift('tideblade');
    base.unlockedWeapons = [...new Set(list)];
  }
  if (typeof raw.equippedWeapon === 'string' && base.unlockedWeapons.includes(raw.equippedWeapon as WeaponId)) {
    base.equippedWeapon = raw.equippedWeapon as WeaponId;
  }
  if (Array.isArray(raw.unlockedPowers)) {
    const valid = new Set(Object.keys(POWERS));
    const list = raw.unlockedPowers.filter((p): p is PowerId => typeof p === 'string' && valid.has(p));
    if (!list.includes('bubbleBurst')) list.unshift('bubbleBurst');
    base.unlockedPowers = [...new Set(list)];
  }
  if (typeof raw.equippedPower === 'string' && base.unlockedPowers.includes(raw.equippedPower as PowerId)) {
    base.equippedPower = raw.equippedPower as PowerId;
  }

  // Blessings
  if (isObj(raw.blessings)) {
    for (const k of Object.keys(base.blessings) as BlessingKey[]) {
      const v = raw.blessings[k];
      if (typeof v === 'number') base.blessings[k] = Math.max(0, Math.min(BLESSINGS[k].costs.length, Math.floor(v)));
    }
  }

  // Stats
  if (isObj(raw.stats)) {
    for (const k of Object.keys(base.stats) as (keyof MetaState['stats'])[]) {
      const v = raw.stats[k];
      if (typeof v === 'number' && Number.isFinite(v)) base.stats[k] = Math.max(0, v);
    }
  }

  if (isObj(raw.settings) && typeof raw.settings.sound === 'boolean') {
    base.settings.sound = raw.settings.sound;
  }
  base.savedAt = typeof raw.savedAt === 'number' ? raw.savedAt : 0;

  // Sanity: if all depths are cleared, surface must be open.
  base.surfaceUnlocked = allDepthsCleared(base.clearedDepths);
  // Never allow a queued egg for someone who has already hatched (or already lives in town).
  const residentIds = new Set(base.citizens.map((c) => c.id));
  const residentDepths = new Set(base.citizens.map((c) => c.sourceDepth).filter((d) => d > 0));
  base.eggs = base.eggs.filter((d) => {
    const tpl = CITIZEN_TEMPLATES[d];
    if (!tpl) return false;
    if (base.hatched.includes(d) || residentDepths.has(d) || residentIds.has(tpl.id)) return false;
    return true;
  });
  return base;
}

// Local helper to avoid a circular import name clash down below.
function buildingsMap() {
  return {
    kelpPlot: 1,
    moonPlot: 1,
    lumberCamp: 1,
    coralQuarry: 1,
    tideLantern: 1,
    pearlFountain: 1,
    trainingRing: 1,
  };
}

export function loadMeta(): MetaState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return sanitizeMeta(parsed);
  } catch {
    return null;
  }
}

export function saveMeta(state: MetaState): boolean {
  state.savedAt = Date.now();
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}

// ── Economy helpers ──────────────────────────────────────────────────────────
export function canAfford(resources: Resources, cost: Partial<Resources>): boolean {
  for (const k of Object.keys(cost) as ResourceKey[]) {
    if (resources[k] < (cost[k] ?? 0)) return false;
  }
  return true;
}

/** Atomically spend a cost. Returns false and changes nothing if unaffordable. */
export function spendResources(resources: Resources, cost: Partial<Resources>): boolean {
  if (!canAfford(resources, cost)) return false;
  for (const k of Object.keys(cost) as ResourceKey[]) {
    resources[k] -= cost[k] ?? 0;
  }
  return true;
}

export function addResources(resources: Resources, delta: Partial<Resources>): void {
  for (const k of Object.keys(delta) as ResourceKey[]) {
    resources[k] = Math.max(0, resources[k] + (delta[k] ?? 0));
  }
}

export function missingResources(resources: Resources, cost: Partial<Resources>): string[] {
  const out: string[] = [];
  for (const k of Object.keys(cost) as ResourceKey[]) {
    const need = cost[k] ?? 0;
    if (resources[k] < need) out.push(`${need - resources[k]} ${RESOURCES[k].name}`);
  }
  return out;
}

export function costString(cost: Partial<Resources>): string {
  return (Object.keys(cost) as ResourceKey[])
    .filter((k) => (cost[k] ?? 0) > 0)
    .map((k) => `${cost[k]} ${RESOURCES[k].name}`)
    .join(' · ');
}

// ── Derived player stats ─────────────────────────────────────────────────────
export function hasCitizen(state: MetaState, id: string): boolean {
  return state.citizens.some((c) => c.id === id);
}

export function getMaxHp(state: MetaState): number {
  return PLAYER_BASE_STATS.maxHp + state.blessings.vitality * 20;
}

export function getDamageMult(state: MetaState): number {
  return 1 + state.blessings.strength * 0.12;
}

export function getPowerCooldownMult(state: MetaState): number {
  const spirit = 1 - state.blessings.spirit * 0.1;
  const lumen = hasCitizen(state, 'lumen') ? 0.85 : 1;
  return Math.max(0.4, spirit * lumen);
}

export function getMoveSpeedBonus(state: MetaState): number {
  const w = WEAPONS[state.equippedWeapon];
  return w?.moveBonus ?? 0;
}

export function getGuardians(state: MetaState): Citizen[] {
  return state.citizens.filter((c) => c.job === 'guard').slice(0, 2);
}

export function countBuildings(state: MetaState, type: MetaState['buildings'][number]['type']): number {
  return state.buildings.filter((b) => b.type === type).length;
}

export function countBuilt(state: MetaState, type: MetaState['buildings'][number]['type']): number {
  return state.buildings.filter((b) => b.type === type && b.built).length;
}

export function isRecipeUnlocked(state: MetaState, kind: 'weapon' | 'power', id: WeaponId | PowerId): boolean {
  const def = kind === 'weapon' ? WEAPONS[id as WeaponId] : POWERS[id as PowerId];
  return def.unlockDepth === 0 || !!state.clearedDepths[def.unlockDepth];
}

// ── Objectives ───────────────────────────────────────────────────────────────
export function getTownObjective(state: MetaState): Objective {
  if (state.stats.dungeonRuns === 0) {
    if (state.stats.buildsCompleted === 0) {
      return {
        kicker: 'FIRST STEPS',
        title: 'Build something in Lumen Hollow',
        sub: 'Press B to browse blueprints, choose one, and click a clear patch of ground.',
        target: 'build',
        tag: 'SETTLING IN',
      };
    }
    return {
      kicker: 'FIRST STEPS',
      title: 'Ride the Tide Lift down',
      sub: 'The great lift waits in the north plaza. Walk up and press F.',
      target: 'lift',
      tag: 'SETTLING IN',
    };
  }

  if (state.eggs.length > 0) {
    const d = state.eggs[0];
    const t = CITIZEN_TEMPLATES[d];
    return {
      kicker: 'NEW FRIEND',
      title: 'Hatch the rescued egg',
      sub: `A warm egg from ${getDepth(d).name} is rocking at the Brood Nest.`,
      target: 'nest',
      tag: t ? 'EGG READY' : 'EGG READY',
    };
  }

  const next = nextDepthToClear(state.clearedDepths);
  if (next > 0) {
    const depth = getDepth(next);
    if (next === 1) {
      return {
        kicker: 'THE LONG CLIMB',
        title: `Clear Depth ${next} · ${depth.name}`,
        sub: `Take the Tide Lift and best ${depth.bossName}.`,
        target: 'lift',
        tag: 'DEPTH 1',
      };
    }
    if (state.stats.crafts === 0) {
      return {
        kicker: 'TIDE ALTAR',
        title: 'Craft something at the Tide Altar',
        sub: 'Spend your Glowpearls on a new weapon, power, or pearl blessing.',
        target: 'altar',
        tag: 'TIDE ALTAR',
      };
    }
    return {
      kicker: 'THE LONG CLIMB',
      title: `Clear Depth ${next} · ${depth.name}`,
      sub: next === 4 ? `Face ${depth.bossName} and open the way to the sky.` : `Take the Tide Lift and best ${depth.bossName}.`,
      target: 'lift',
      tag: `DEPTH ${next}`,
    };
  }

  if (!state.endingSeen) {
    return {
      kicker: 'THE SURFACE',
      title: 'Ride the Lift to the Surface',
      sub: 'Every guardian is at peace. The sky is waiting.',
      target: 'lift',
      tag: 'THE SURFACE',
    };
  }

  return {
    kicker: 'FREE PLAY',
    title: 'Your haven is thriving',
    sub: 'Revisit any depth, finish crafting, or simply watch your town grow.',
    target: null,
    tag: 'HAVEN',
  };
}

export function getTitleMeta(state: MetaState): string {
  const built = state.buildings.filter((b) => b.built).length;
  const cleared = DEPTHS.filter((d) => state.clearedDepths[d.id]).length;
  return `${state.citizens.length} ${state.citizens.length === 1 ? 'citizen' : 'citizens'} · ${built} ${built === 1 ? 'building' : 'buildings'} · Depth ${cleared}/4 cleared`;
}
