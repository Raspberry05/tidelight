import type {
  BlessingDef,
  BlessingKey,
  BuildingDef,
  BuildingId,
  Citizen,
  CropDef,
  CropKind,
  DepthDef,
  Job,
  PowerDef,
  PowerId,
  ResourceKey,
  Resources,
  Species,
  WeaponDef,
  WeaponId,
} from './types';

export const SAVE_KEY = 'tidelight_save_v1';
export const SAVE_VERSION = 1;

export const GAME_TITLE = 'TIDELIGHT';
export const TOWN_NAME = 'Lumen Hollow';

// ── Resources ────────────────────────────────────────────────────────────────
export interface ResourceInfo {
  key: ResourceKey;
  name: string;
  one: string;
  icon: string;
  color: string;
  desc: string;
}

export const RESOURCE_ORDER: ResourceKey[] = ['wood', 'stone', 'berry', 'moon', 'pearl'];
export const RESOURCES: Record<ResourceKey, ResourceInfo> = {
  wood: { key: 'wood', name: 'Shellwood', one: 'Shellwood', icon: 'wood', color: '#f0b46a', desc: 'Warm, sturdy timber from Kelpwood trees.' },
  stone: { key: 'stone', name: 'Coralstone', one: 'Coralstone', icon: 'stone', color: '#ff9184', desc: 'Bright coral rock chipped from reef outcrops.' },
  berry: { key: 'berry', name: 'Sunberries', one: 'Sunberry', icon: 'berry', color: '#ffbe4d', desc: 'Sweet glowing fruit. Eat one to heal, or use them in town.' },
  moon: { key: 'moon', name: 'Moonblooms', one: 'Moonbloom', icon: 'moon', color: '#9fc9ff', desc: 'Rare night-blooming flowers used in legendary recipes.' },
  pearl: { key: 'pearl', name: 'Glowpearls', one: 'Glowpearl', icon: 'pearl', color: '#ffe38a', desc: 'Condensed light from the deep. Crafting and blessing currency.' },
};

// ── Jobs ─────────────────────────────────────────────────────────────────────
export interface JobInfo {
  key: Job;
  name: string;
  icon: string;
  color: string;
  desc: string;
}

export const JOB_ORDER: Job[] = ['farm', 'lumber', 'mine', 'build', 'guard', 'idle'];
export const JOBS: Record<Job, JobInfo> = {
  farm: { key: 'farm', name: 'Farmer', icon: 'farm', color: '#8be08a', desc: 'Plants, waters and harvests crops.' },
  lumber: { key: 'lumber', name: 'Lumberjack', icon: 'lumber', color: '#f0b46a', desc: 'Chops Kelpwood trees for Shellwood.' },
  mine: { key: 'mine', name: 'Miner', icon: 'mine', color: '#ff9184', desc: 'Chips coral rocks for Coralstone.' },
  build: { key: 'build', name: 'Builder', icon: 'build', color: '#ffd76e', desc: 'Walks to blueprints and builds them.' },
  guard: { key: 'guard', name: 'Guardian', icon: 'guard', color: '#7fe9ff', desc: 'Joins you in dungeons (up to 2).' },
  idle: { key: 'idle', name: 'Resting', icon: 'idle', color: '#c8bfe8', desc: 'Wanders the plaza, cheering up the town.' },
};

// ── Citizens ─────────────────────────────────────────────────────────────────
export interface CitizenTemplate {
  id: string;
  name: string;
  species: Species;
  traitName: string;
  traitDesc: string;
  blurb: string;
  hatchLine: string;
  defaultJob: Job;
  sourceDepth: number;
}

export const CITIZEN_TEMPLATES: Record<number, CitizenTemplate> = {
  0: {
    id: 'pip',
    name: 'Pip',
    species: 'otter',
    traitName: 'Green Thumb',
    traitDesc: '+25% farming speed.',
    blurb: 'Your first friend in Lumen Hollow and the best kelp-tender in the deep.',
    hatchLine: 'Someone has to keep the home fires glowing. Might as well be me!',
    defaultJob: 'farm',
    sourceDepth: 0,
  },
  1: {
    id: 'bramble',
    name: 'Bramble',
    species: 'crab',
    traitName: 'Timber Claw',
    traitDesc: '+25% lumber speed and +1 Shellwood from every tree.',
    blurb: 'Shell like a seaside cottage, claws like tiny axes. Bramble smells of sun-warmed driftwood and gets things done.',
    hatchLine: "Finally! I dreamt of a thousand trees and not one of them was chopped. Let's fix that.",
    defaultJob: 'lumber',
    sourceDepth: 1,
  },
  2: {
    id: 'cinder',
    name: 'Cinder',
    species: 'puffer',
    traitName: 'Busy Fins',
    traitDesc: '+25% construction speed.',
    blurb: 'A forge-hearted puff who treats every blueprint like a love letter.',
    hatchLine: "Oh, I like it here already. Point me at a blueprint — I'll puff it into shape!",
    defaultJob: 'build',
    sourceDepth: 2,
  },
  3: {
    id: 'lumen',
    name: 'Lumen',
    species: 'jelly',
    traitName: 'Kindled Light',
    traitDesc: 'Your powers recharge 15% faster.',
    blurb: 'A floating nightlight with a brave little glow and a laugh like wind chimes.',
    hatchLine: "You came all the way through the dark for me? Then I'll glow twice as bright beside you.",
    defaultJob: 'guard',
    sourceDepth: 3,
  },
  4: {
    id: 'aurelia',
    name: 'Aurelia',
    species: 'bunny',
    traitName: "Dawn's Favor",
    traitDesc: 'All citizens work 15% faster.',
    blurb: 'Born from the Crown’s egg, carrying a piece of the sunrise in her ears.',
    hatchLine: "The sky is real, you know. I saw it in a dream. I think I can help us find it.",
    defaultJob: 'guard',
    sourceDepth: 4,
  },
};

export function citizenFromTemplate(depth: number): Citizen {
  const t = CITIZEN_TEMPLATES[depth];
  return {
    id: t.id,
    name: t.name,
    species: t.species,
    traitName: t.traitName,
    traitDesc: t.traitDesc,
    job: t.defaultJob,
    sourceDepth: t.sourceDepth,
  };
}

// ── Buildings ────────────────────────────────────────────────────────────────
export const BUILDING_ORDER: BuildingId[] = [
  'kelpPlot',
  'moonPlot',
  'lumberCamp',
  'coralQuarry',
  'tideLantern',
  'pearlFountain',
  'trainingRing',
];

export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  kelpPlot: {
    id: 'kelpPlot',
    name: 'Kelp Plot',
    blurb: 'Two sunny beds',
    desc: 'Tills two cozy plots for Sunberries. Farmers plant, water and harvest them for you.',
    cost: { wood: 12, stone: 4 },
    max: 4,
    unlockDepth: 0,
    icon: 'kelpPlot',
    tint: '#ffcf6e',
    addsPlots: { kind: 'sun', count: 2 },
  },
  moonPlot: {
    id: 'moonPlot',
    name: 'Moonwell Plot',
    blurb: 'Two starlit beds',
    desc: 'Adds two plots for slow-growing Moonblooms — rare blooms used in legendary recipes.',
    cost: { wood: 18, stone: 14, berry: 2 },
    max: 2,
    unlockDepth: 2,
    icon: 'moonPlot',
    tint: '#a9c9ff',
    addsPlots: { kind: 'moon', count: 2 },
  },
  lumberCamp: {
    id: 'lumberCamp',
    name: 'Kelpwood Camp',
    blurb: 'Lumberjack haven',
    desc: '+40% Lumberjack speed. Every tree chopped in town also yields +1 bonus Shellwood.',
    cost: { wood: 20, stone: 10 },
    max: 1,
    unlockDepth: 0,
    icon: 'lumberCamp',
    tint: '#8be08a',
  },
  coralQuarry: {
    id: 'coralQuarry',
    name: 'Coral Quarry',
    blurb: 'Miner’s workshop',
    desc: '+40% Miner speed. Every coral rock mined in town also yields +1 bonus Coralstone.',
    cost: { wood: 20, stone: 16 },
    max: 1,
    unlockDepth: 0,
    icon: 'coralQuarry',
    tint: '#ff9184',
  },
  tideLantern: {
    id: 'tideLantern',
    name: 'Tide Lantern',
    blurb: 'A cozy glow',
    desc: '+15% work speed for every citizen and +15% crop growth speed. Stacks twice.',
    cost: { wood: 16, stone: 12, berry: 1 },
    max: 2,
    unlockDepth: 0,
    icon: 'tideLantern',
    tint: '#ffe08a',
  },
  pearlFountain: {
    id: 'pearlFountain',
    name: 'Pearl Fountain',
    blurb: 'Slow, steady light',
    desc: 'Condenses 1 Glowpearl every 24 seconds while you are in town. Stacks twice.',
    cost: { wood: 24, stone: 24, berry: 3 },
    max: 2,
    unlockDepth: 1,
    icon: 'pearlFountain',
    tint: '#9ff4ff',
  },
  trainingRing: {
    id: 'trainingRing',
    name: 'Training Ring',
    blurb: 'For brave hearts',
    desc: 'Guardian citizens gain +30 max health and +25% damage when fighting beside you.',
    cost: { wood: 22, stone: 16, berry: 4 },
    max: 1,
    unlockDepth: 1,
    icon: 'trainingRing',
    tint: '#ffb27d',
  },
};

// ── Crops ────────────────────────────────────────────────────────────────────
export const CROPS: Record<CropKind, CropDef> = {
  sun: {
    kind: 'sun',
    name: 'Sunberry',
    resource: 'berry',
    growTime: 18,
    yieldBase: 2,
    color: '#ffbe4d',
    color2: '#ff8a5c',
    blurb: 'Grows in 18s. Yields 2 Sunberries (+1 if watered).',
  },
  moon: {
    kind: 'moon',
    name: 'Moonbloom',
    resource: 'moon',
    growTime: 30,
    yieldBase: 1,
    color: '#a9c9ff',
    color2: '#e3f1ff',
    blurb: 'Grows in 30s. Yields 1 Moonbloom (+1 if watered).',
  },
};

// ── Weapons ──────────────────────────────────────────────────────────────────
export const WEAPON_ORDER: WeaponId[] = ['tideblade', 'kelpReaver', 'coralCrusher', 'tidecallerTrident', 'dawnbreaker'];

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  tideblade: {
    id: 'tideblade',
    name: 'Tideblade',
    subtitle: 'Coral shortsword',
    desc: 'A quick, forgiving blade that dances through three-hit combos. Fast enough for anyone to pick up, sharp enough to rely on.',
    passiveName: 'Tidecall',
    passiveDesc: 'Every third strike releases a piercing water crescent (18 damage).',
    icon: 'tideblade',
    color: '#7fe9ff',
    rarity: 'Starter',
    unlockDepth: 0,
    cost: {},
    dmg: [15, 15, 23],
    range: 98,
    arc: 108,
    swingTime: 0.22,
    recover: 0.13,
    speedMult: 0.78,
    knockback: 150,
    moveBonus: 0,
    hitHeal: 0,
    special: 'wave',
  },
  kelpReaver: {
    id: 'kelpReaver',
    name: 'Kelp Reaver',
    subtitle: 'Verdant glaive',
    desc: 'A long, sweeping reed-blade grown around a guardian’s lost claw. Wide arcs and generous reach keep packs of sea beasts at bay.',
    passiveName: 'Verdant',
    passiveDesc: 'Each enemy struck restores 1 HP. Third strike roots foes for a moment.',
    icon: 'kelpReaver',
    color: '#9bea7c',
    rarity: 'Tideforged',
    unlockDepth: 1,
    cost: { pearl: 6, wood: 30, stone: 10 },
    dmg: [22, 22, 34],
    range: 128,
    arc: 132,
    swingTime: 0.27,
    recover: 0.16,
    speedMult: 0.68,
    knockback: 210,
    moveBonus: 0,
    hitHeal: 1,
    special: 'root',
  },
  coralCrusher: {
    id: 'coralCrusher',
    name: 'Coral Crusher',
    subtitle: 'Anvil-headed maul',
    desc: 'Slow, heavy and deeply satisfying. Each swing can swat enemy projectiles out of the water and leave whole rooms wobbling.',
    passiveName: 'Tidebreaker',
    passiveDesc: 'Swings shatter enemy projectiles. Third strike erupts in a stunning shockwave.',
    icon: 'coralCrusher',
    color: '#ff9a7a',
    rarity: 'Tideforged',
    unlockDepth: 2,
    cost: { pearl: 9, wood: 20, stone: 32 },
    dmg: [40, 40, 66],
    range: 112,
    arc: 156,
    swingTime: 0.42,
    recover: 0.24,
    speedMult: 0.48,
    knockback: 330,
    moveBonus: 0,
    hitHeal: 0,
    special: 'quake',
  },
  tidecallerTrident: {
    id: 'tidecallerTrident',
    name: 'Tidecaller Trident',
    subtitle: 'Current-carving spear',
    desc: 'A sleek trident that turns every step into a current. Pinpoint thrusts reward good aim, and the third hit fires a piercing lance.',
    passiveName: 'Swift Current',
    passiveDesc: '+12% movement speed. Third strike looses a Tide Lance (32 damage, pierces).',
    icon: 'tidecallerTrident',
    color: '#6fe0ff',
    rarity: 'Abyssal',
    unlockDepth: 3,
    cost: { pearl: 12, wood: 34, stone: 24, moon: 1 },
    dmg: [26, 26, 38],
    range: 152,
    arc: 52,
    swingTime: 0.22,
    recover: 0.14,
    speedMult: 0.86,
    knockback: 160,
    moveBonus: 0.12,
    hitHeal: 0,
    special: 'lance',
  },
  dawnbreaker: {
    id: 'dawnbreaker',
    name: 'Dawnbreaker',
    subtitle: 'Greatsword of first light',
    desc: 'Forged from a sliver of the world above. Warm to hold, brilliant to swing, and it leaves every shadow a little smaller.',
    passiveName: 'Daybreak',
    passiveDesc: 'Hits restore 2 HP. Third strike bursts with sunlight, scorching nearby foes (36 damage).',
    icon: 'dawnbreaker',
    color: '#ffd76e',
    rarity: 'Mythic',
    unlockDepth: 4,
    cost: { pearl: 16, wood: 40, stone: 36, moon: 2 },
    dmg: [31, 31, 50],
    range: 120,
    arc: 138,
    swingTime: 0.25,
    recover: 0.16,
    speedMult: 0.76,
    knockback: 240,
    moveBonus: 0,
    hitHeal: 2,
    special: 'radiance',
  },
};

// ── Powers ───────────────────────────────────────────────────────────────────
export const POWER_ORDER: PowerId[] = ['bubbleBurst', 'urchinVolley', 'gloamBloom', 'solarFlare'];

export const POWERS: Record<PowerId, PowerDef> = {
  bubbleBurst: {
    id: 'bubbleBurst',
    name: 'Bubble Burst',
    subtitle: 'Piercing spray',
    desc: 'Loose three big piercing bubbles in a fanned burst. 16 damage each. A trusty ranged answer to any spiky problem.',
    icon: 'bubbleBurst',
    color: '#7fe9ff',
    rarity: 'Starter',
    unlockDepth: 0,
    cost: {},
    cooldown: 2.4,
  },
  urchinVolley: {
    id: 'urchinVolley',
    name: 'Urchin Volley',
    subtitle: 'Seeking quills',
    desc: 'Release six coral quills that curve toward nearby foes. 15 damage each. Wonderful for clearing crowds while you keep moving.',
    icon: 'urchinVolley',
    color: '#ffb27d',
    rarity: 'Tideforged',
    unlockDepth: 2,
    cost: { pearl: 7, stone: 16 },
    cooldown: 5.2,
  },
  gloamBloom: {
    id: 'gloamBloom',
    name: 'Gloam Bloom',
    subtitle: 'Hungry flower',
    desc: 'Plant a starlit bloom at your cursor. It drags enemies inward, then bursts for 58 damage in a wide circle.',
    icon: 'gloamBloom',
    color: '#c0a4ff',
    rarity: 'Abyssal',
    unlockDepth: 3,
    cost: { pearl: 10, wood: 20, moon: 1 },
    cooldown: 7.2,
  },
  solarFlare: {
    id: 'solarFlare',
    name: 'Solar Flare',
    subtitle: 'A little piece of morning',
    desc: 'A radiant nova bursts around you: 46 damage, heavy knockback, erases nearby projectiles and restores 8 health.',
    icon: 'solarFlare',
    color: '#ffe08a',
    rarity: 'Mythic',
    unlockDepth: 4,
    cost: { pearl: 15, stone: 24, moon: 2 },
    cooldown: 8.0,
  },
};

// ── Blessings ────────────────────────────────────────────────────────────────
export const BLESSING_ORDER: BlessingKey[] = ['vitality', 'strength', 'spirit'];

export const BLESSINGS: Record<BlessingKey, BlessingDef> = {
  vitality: {
    key: 'vitality',
    name: 'Pearl of Vitality',
    desc: 'Warmth that settles in your bones.',
    icon: 'vitality',
    color: '#ff9bb3',
    costs: [3, 5, 8],
    perTier: '+20 Max Health',
  },
  strength: {
    key: 'strength',
    name: 'Pearl of Wrath',
    desc: 'A steady pulse behind every swing.',
    icon: 'strength',
    color: '#ffb86b',
    costs: [3, 5, 8],
    perTier: '+12% Damage',
  },
  spirit: {
    key: 'spirit',
    name: 'Pearl of Spirit',
    desc: 'The tide listens a little closer.',
    icon: 'spirit',
    color: '#9fc9ff',
    costs: [3, 5, 8],
    perTier: '-10% Power Cooldown',
  },
};

// ── Depths ───────────────────────────────────────────────────────────────────
export const DEPTHS: DepthDef[] = [
  {
    id: 1,
    name: 'Kelpwild Grotto',
    short: 'Kelpwild',
    subtitle: 'Depth I · Sunlit Shallows',
    tagline: 'Where lost lanterns take root.',
    lore: 'A tangle of singing kelp and tide-worn ruins. The Matriarch tends her garden here, curling around an egg that hums with a dream.',
    accent: '#63f5c5',
    accent2: '#ffd27a',
    bgTop: '#0d5453',
    bgBottom: '#041a29',
    floor: '#176761',
    floor2: '#0e474d',
    wall: '#0b343e',
    glow: '#9affdf',
    dark: '#03131f',
    motes: 'bubble',
    bossName: 'Shellback Matriarch',
    bossTitle: 'Bloom-Shelled Guardian',
    bossKind: 'shellback',
    bossHp: 760,
    bossDmg: 10,
    bossPearls: 8,
    enemyHpMult: 1,
    enemyDmgMult: 1,
    rooms: {
      entry: { name: 'The Tide Lift', kind: 'entry', waves: [] },
      branchA: { name: 'Fernwhisker Hollow', kind: 'combat', waves: [['crab', 'crab']] },
      branchB: { name: 'Bubblewick Nook', kind: 'combat', waves: [['crab', 'puffer']] },
      merge: { name: 'Heart of the Grotto', kind: 'combat', waves: [['crab', 'puffer'], ['jelly', 'crab']] },
      boss: { name: 'Matriarch’s Court', kind: 'boss', waves: [] },
    },
  },
  {
    id: 2,
    name: 'Coral Forge',
    short: 'Coral Forge',
    subtitle: 'Depth II · The Ember Reef',
    tagline: 'Old forges still glow beneath the coral.',
    lore: 'Brass pipes breathe warm smoke into cold water. Something round and furnace-bellied keeps the old forge lit — and it does not care for visitors.',
    accent: '#ffae5c',
    accent2: '#ff6f7d',
    bgTop: '#3a2040',
    bgBottom: '#120d29',
    floor: '#3d2b48',
    floor2: '#271c3c',
    wall: '#1d1731',
    glow: '#ffb36b',
    dark: '#100a1e',
    motes: 'ember',
    bossName: 'Cinderpuff',
    bossTitle: 'The Forge-Bellied',
    bossKind: 'cinderpuff',
    bossHp: 1320,
    bossDmg: 12,
    bossPearls: 12,
    enemyHpMult: 1.55,
    enemyDmgMult: 1.25,
    rooms: {
      entry: { name: 'The Tide Lift', kind: 'entry', waves: [] },
      branchA: { name: 'Slagwalk Run', kind: 'combat', waves: [['crab', 'urchin']] },
      branchB: { name: 'Bellows Nook', kind: 'combat', waves: [['puffer', 'puffer']] },
      merge: { name: 'The Molten Heart', kind: 'combat', waves: [['urchin', 'jelly'], ['crab', 'puffer']] },
      boss: { name: 'Forge-Bellied Hollow', kind: 'boss', waves: [] },
    },
  },
  {
    id: 3,
    name: 'Gloam Trench',
    short: 'Gloam Trench',
    subtitle: 'Depth III · The Starless Deep',
    tagline: 'Something is fishing in the dark.',
    lore: 'The lanterns of the trench have gone dark. Only one light remains: a patient lure, hanging in the black, waiting for the curious.',
    accent: '#b89cff',
    accent2: '#62e5ff',
    bgTop: '#281c5c',
    bgBottom: '#080923',
    floor: '#2d2a6c',
    floor2: '#1b1847',
    wall: '#16143b',
    glow: '#bca8ff',
    dark: '#07061a',
    motes: 'spore',
    bossName: 'Lanternjaw',
    bossTitle: 'The Gloam That Waits',
    bossKind: 'lanternjaw',
    bossHp: 2000,
    bossDmg: 14,
    bossPearls: 16,
    enemyHpMult: 2.15,
    enemyDmgMult: 1.5,
    rooms: {
      entry: { name: 'The Tide Lift', kind: 'entry', waves: [] },
      branchA: { name: 'Whisper Kelp', kind: 'combat', waves: [['eel', 'puffer']] },
      branchB: { name: 'Starless Hollow', kind: 'combat', waves: [['angler', 'jelly']] },
      merge: { name: 'The Gloam Gate', kind: 'combat', waves: [['eel', 'jelly'], ['angler', 'urchin']] },
      boss: { name: 'Lanternjaw’s Vigil', kind: 'boss', waves: [] },
    },
  },
  {
    id: 4,
    name: 'Crown of Tides',
    short: 'Crown of Tides',
    subtitle: 'Depth IV · The Last Door',
    tagline: 'The sea keeps its crown where the sky begins.',
    lore: 'Beyond this drowned court, the Lift of Tides was built to touch the open air. Its last guardian is a creature of starlight and sea foam — and it has waited a very long time for someone worthy.',
    accent: '#ffd76e',
    accent2: '#7fe9ff',
    bgTop: '#1e3080',
    bgBottom: '#080c30',
    floor: '#263991',
    floor2: '#17235f',
    wall: '#10194a',
    glow: '#ffe08a',
    dark: '#050824',
    motes: 'star',
    bossName: 'Astraea',
    bossTitle: 'The Tidebound Crown',
    bossKind: 'astraea',
    bossHp: 2900,
    bossDmg: 16,
    bossPearls: 20,
    enemyHpMult: 2.8,
    enemyDmgMult: 1.75,
    rooms: {
      entry: { name: 'The Last Lift', kind: 'entry', waves: [] },
      branchA: { name: 'Constellation Walk', kind: 'combat', waves: [['urchin', 'angler']] },
      branchB: { name: 'Moonpetal Gallery', kind: 'combat', waves: [['eel', 'puffer']] },
      merge: { name: 'Antechamber of Tides', kind: 'combat', waves: [['angler', 'jelly', 'urchin'], ['eel', 'puffer', 'urchin']] },
      boss: { name: 'Court of the Crown', kind: 'boss', waves: [] },
    },
  },
];

export function getDepth(id: number): DepthDef {
  return DEPTHS.find((d) => d.id === id) ?? DEPTHS[0];
}

export const DEPTH_IDS = [1, 2, 3, 4] as const;

// Items unlocked by clearing a given depth (their recipes become available at the Tide Altar).
export function recipeUnlocksAt(depth: number): { weapons: WeaponId[]; powers: PowerId[] } {
  return {
    weapons: WEAPON_ORDER.filter((w) => WEAPONS[w].unlockDepth === depth),
    powers: POWER_ORDER.filter((p) => POWERS[p].unlockDepth === depth),
  };
}

export function recipeUnlockNames(depth: number): string[] {
  const u = recipeUnlocksAt(depth);
  return [...u.weapons.map((w) => WEAPONS[w].name), ...u.powers.map((p) => POWERS[p].name)];
}

// ── Starter town data ────────────────────────────────────────────────────────
export const STARTER_RESOURCES: Resources = { wood: 36, stone: 26, berry: 6, moon: 0, pearl: 0 };

export const STARTER_BUILDINGS = [
  // A humble kelp plot already hums in the corner of the hollow.
  { uid: 'starter-kelp-plot', type: 'kelpPlot' as BuildingId, x: 612, y: 844, built: true, progress: 100 },
];

export const STARTER_PLOTS = [
  { id: 'starter-plot-1', kind: 'sun' as CropKind, x: 576, y: 846, planted: true, growth: 16.6, watered: true, bonus: true },
  { id: 'starter-plot-2', kind: 'sun' as CropKind, x: 648, y: 846, planted: true, growth: 6.2, watered: true, bonus: true },
];

export const NODE_ANCHORS: { kind: 'tree' | 'rock'; x: number; y: number; variant: number }[] = [
  { kind: 'tree', x: 300, y: 640, variant: 0 },
  { kind: 'tree', x: 380, y: 810, variant: 1 },
  { kind: 'tree', x: 1560, y: 610, variant: 2 },
  { kind: 'tree', x: 1530, y: 790, variant: 0 },
  { kind: 'tree', x: 1320, y: 990, variant: 1 },
  { kind: 'tree', x: 1150, y: 1000, variant: 2 },
  { kind: 'tree', x: 1000, y: 990, variant: 0 },
  { kind: 'tree', x: 370, y: 500, variant: 1 },
  { kind: 'rock', x: 1645, y: 515, variant: 0 },
  { kind: 'rock', x: 370, y: 690, variant: 1 },
  { kind: 'rock', x: 1380, y: 885, variant: 2 },
  { kind: 'rock', x: 1440, y: 720, variant: 0 },
  { kind: 'rock', x: 720, y: 980, variant: 1 },
  { kind: 'rock', x: 1190, y: 880, variant: 2 },
  { kind: 'rock', x: 1600, y: 640, variant: 1 },
];

export const TREE_REGROW = 26;
export const ROCK_REGROW = 24;
export const TREE_WOOD = 5;
export const ROCK_STONE = 4;
export const FOUNTAIN_INTERVAL = 24;

export const TOWN_WORLD = { w: 1920, h: 1200 };
export const TOWN_CENTER = { x: 960, y: 665 };
export const TOWN_RX = 760;
export const TOWN_RY = 440;
export const BUILD_GRID = { x0: 240, y0: 288, step: 96, cols: 16, rows: 10 };
export const BUILDING_SPACING = 124;

// Fixed landmarks in town.
export interface Landmark {
  id: 'lift' | 'nest' | 'altar';
  x: number;
  y: number;
  interactX: number;
  interactY: number;
  radius: number;
  colliderR: number;
  label: string;
}

export const LANDMARKS: Record<'lift' | 'nest' | 'altar', Landmark> = {
  lift: { id: 'lift', x: 960, y: 372, interactX: 960, interactY: 452, radius: 108, colliderR: 86, label: 'Tide Lift' },
  nest: { id: 'nest', x: 590, y: 472, interactX: 590, interactY: 522, radius: 94, colliderR: 54, label: 'Brood Nest' },
  altar: { id: 'altar', x: 1330, y: 472, interactX: 1330, interactY: 524, radius: 94, colliderR: 54, label: 'Tide Altar' },
};

export const TOWN_SPAWN = { x: 790, y: 868 };

// ── Dungeon constants ────────────────────────────────────────────────────────
export const FLOOR_RECT = { x: 150, y: 155, w: 1300, h: 610 };
export const DOOR_CENTERS: Record<'north' | 'east' | 'south' | 'west', { x: number; y: number }> = {
  north: { x: 800, y: FLOOR_RECT.y },
  east: { x: FLOOR_RECT.x + FLOOR_RECT.w, y: 460 },
  south: { x: 800, y: FLOOR_RECT.y + FLOOR_RECT.h },
  west: { x: FLOOR_RECT.x, y: 460 },
};
export const TIDE_SNACK_HEAL = 30;

export const PLAYER_BASE_STATS = {
  maxHp: 100,
  speed: 300,
  radius: 16,
  dashSpeed: 640,
  dashTime: 0.2,
  dashCooldown: 0.55,
  dashInvuln: 0.26,
  hurtInvuln: 0.7,
  snackCooldown: 6,
  attackBuffer: 0.28,
  comboWindow: 0.6,
};

export function isDepthUnlocked(cleared: Record<number, boolean>, depth: number): boolean {
  return depth === 1 || !!cleared[depth - 1];
}

export function nextDepthToClear(cleared: Record<number, boolean>): number {
  for (const id of DEPTH_IDS) {
    if (!cleared[id]) return id;
  }
  return 0;
}

export function allDepthsCleared(cleared: Record<number, boolean>): boolean {
  return DEPTH_IDS.every((id) => !!cleared[id]);
}

export function formatCost(cost: Partial<Resources>, RES = RESOURCES): string[] {
  return (Object.keys(cost) as ResourceKey[])
    .filter((k) => (cost[k] ?? 0) > 0)
    .map((k) => `${cost[k]} ${RES[k].name}`);
}
