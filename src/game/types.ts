// ─────────────────────────────────────────────────────────────────────────────
// TIDELIGHT — shared types
// ─────────────────────────────────────────────────────────────────────────────

export type ResourceKey = 'wood' | 'stone' | 'berry' | 'moon' | 'pearl';
export type Resources = Record<ResourceKey, number>;

export type Job = 'idle' | 'farm' | 'lumber' | 'mine' | 'build' | 'guard';
export type Species = 'otter' | 'crab' | 'puffer' | 'jelly' | 'bunny';

export interface Citizen {
  id: string;
  name: string;
  species: Species;
  traitName: string;
  traitDesc: string;
  job: Job;
  sourceDepth: number; // 0 = founder
}

export type BuildingId =
  | 'kelpPlot'
  | 'moonPlot'
  | 'lumberCamp'
  | 'coralQuarry'
  | 'tideLantern'
  | 'pearlFountain'
  | 'trainingRing';

export interface BuildingDef {
  id: BuildingId;
  name: string;
  blurb: string;
  desc: string;
  cost: Partial<Resources>;
  max: number;
  unlockDepth: number; // 0 = available from the start; N = clear Depth N first
  icon: string;
  tint: string;
  addsPlots?: { kind: CropKind; count: number };
}

export interface BuildingInst {
  uid: string;
  type: BuildingId;
  x: number;
  y: number;
  built: boolean;
  progress: number; // 0..100
}

export type CropKind = 'sun' | 'moon';

export interface CropDef {
  kind: CropKind;
  name: string;
  resource: ResourceKey;
  growTime: number;
  yieldBase: number;
  color: string;
  color2: string;
  blurb: string;
}

export interface Plot {
  id: string;
  kind: CropKind;
  x: number;
  y: number;
  planted: boolean;
  growth: number; // seconds of growth
  watered: boolean;
  bonus: boolean; // watered at least once => +1 yield
}

export interface NodeInst {
  id: string;
  kind: 'tree' | 'rock';
  x: number;
  y: number;
  variant: number;
  regrow: number; // seconds remaining while depleted; 0 = active
  maxRegrow: number;
}

export type WeaponId = 'tideblade' | 'kelpReaver' | 'coralCrusher' | 'tidecallerTrident' | 'dawnbreaker';
export type PowerId = 'bubbleBurst' | 'urchinVolley' | 'gloamBloom' | 'solarFlare';
export type BlessingKey = 'vitality' | 'strength' | 'spirit';
export type WeaponSpecial = 'wave' | 'root' | 'quake' | 'lance' | 'radiance';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  subtitle: string;
  desc: string;
  passiveName: string;
  passiveDesc: string;
  icon: string;
  color: string;
  rarity: string;
  unlockDepth: number;
  cost: Partial<Resources>;
  dmg: [number, number, number];
  range: number;
  arc: number; // degrees
  swingTime: number;
  recover: number;
  speedMult: number;
  knockback: number;
  moveBonus: number; // additive move-speed bonus
  hitHeal: number; // heal per enemy struck
  special: WeaponSpecial;
}

export interface PowerDef {
  id: PowerId;
  name: string;
  subtitle: string;
  desc: string;
  icon: string;
  color: string;
  rarity: string;
  unlockDepth: number;
  cost: Partial<Resources>;
  cooldown: number;
}

export interface BlessingDef {
  key: BlessingKey;
  name: string;
  desc: string;
  icon: string;
  color: string;
  costs: number[];
  perTier: string;
}

export interface Stats {
  playSeconds: number;
  buildsCompleted: number;
  dungeonRuns: number;
  roomsCleared: number;
  enemiesDefeated: number;
  bossesDefeated: number;
  crafts: number;
  hatched: number;
  gathered: number;
  deaths: number;
}

export interface MetaState {
  version: number;
  resources: Resources;
  citizens: Citizen[];
  eggs: number[];
  hatched: number[];
  buildings: BuildingInst[];
  plots: Plot[];
  nodes: NodeInst[];
  clearedDepths: Record<number, boolean>;
  surfaceUnlocked: boolean;
  endingSeen: boolean;
  unlockedWeapons: WeaponId[];
  equippedWeapon: WeaponId;
  unlockedPowers: PowerId[];
  equippedPower: PowerId;
  blessings: Record<BlessingKey, number>;
  stats: Stats;
  settings: { sound: boolean };
  savedAt: number;
}

export interface Objective {
  kicker: string;
  title: string;
  sub: string;
  target?: 'lift' | 'nest' | 'altar' | 'build' | null;
  tag?: string;
}

export type EnemyKind = 'crab' | 'puffer' | 'jelly' | 'urchin' | 'eel' | 'angler';
export type BossKind = 'shellback' | 'cinderpuff' | 'lanternjaw' | 'astraea';
export type RoomId = 'entry' | 'branchA' | 'branchB' | 'merge' | 'boss';
export type Side = 'north' | 'east' | 'south' | 'west';

export interface RoomDef {
  name: string;
  kind: 'entry' | 'combat' | 'boss';
  waves: EnemyKind[][];
}

export interface DepthDef {
  id: number;
  name: string;
  short: string;
  subtitle: string;
  tagline: string;
  lore: string;
  accent: string;
  accent2: string;
  bgTop: string;
  bgBottom: string;
  floor: string;
  floor2: string;
  wall: string;
  glow: string;
  dark: string;
  motes: 'bubble' | 'ember' | 'spore' | 'star';
  bossName: string;
  bossTitle: string;
  bossKind: BossKind;
  bossHp: number;
  bossDmg: number;
  bossPearls: number;
  enemyHpMult: number;
  enemyDmgMult: number;
  rooms: Record<RoomId, RoomDef>;
}

export interface BossRewardInfo {
  depth: number;
  depthName: string;
  firstClear: boolean;
  pearls: number;
  eggName: string | null;
  eggSpecies: Species | null;
  unlockNames: string[];
  nextUnlockText: string | null;
  surfaceUnlocked: boolean;
  echo: boolean;
}

export interface InteractPrompt {
  key: string | null;
  text: string;
  sub?: string;
  tone?: 'normal' | 'gold' | 'muted';
}

export type ModalName =
  | 'build'
  | 'citizens'
  | 'lift'
  | 'altar'
  | 'hatch'
  | 'reward'
  | 'map'
  | 'help'
  | 'pause'
  | 'settings'
  | 'confirm'
  | 'credits';
