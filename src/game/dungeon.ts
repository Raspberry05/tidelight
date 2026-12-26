import {
  BLESSINGS,
  CROPS,
  DOOR_CENTERS,
  FLOOR_RECT,
  PLAYER_BASE_STATS,
  POWERS,
  RESOURCE_ORDER,
  RESOURCES,
  TIDE_SNACK_HEAL,
  WEAPONS,
  getDepth,
  recipeUnlocksAt,
} from './data';
import type {
  BossKind,
  BossRewardInfo,
  DepthDef,
  EnemyKind,
  InteractPrompt,
  Objective,
  PowerId,
  ResourceKey,
  RoomDef,
  RoomId,
  Side,
  Species,
  WeaponDef,
  WeaponId,
} from './types';
import {
  addResources,
  countBuilt,
  getDamageMult,
  getGuardians,
  getMaxHp,
  getPowerCooldownMult,
} from './state';
import { rumblePad, type ControlFrame } from './controls';
import { renderTune } from './settings';
import { FxSystem } from './fx';
import {
  CREAM,
  CYAN,
  GOLD,
  INK,
  drawBoss,
  drawCreature,
  drawEnemy,
  drawHeldWeapon,
  drawJobBadge,
  drawShadow,
  drawText,
  fillC,
  fillE,
  fillRR,
  glowCircle,
  rrPath,
} from './art';
import {
  drawBlastTelegraph,
  drawDoorArt,
  drawDungeonForeground,
  drawDungeonMotes,
  drawLiftPadArt,
  drawPoolHazard,
  drawProjectileArt,
  drawRingHazard,
  drawTidePortalArt,
  renderDungeonBackdrop,
  type ProjectileKind,
} from './dungeonArt';
import { drawAimLine, drawLaneTelegraph, drawSlashArc } from './combatArt';
import {
  TAU,
  angleDiff,
  angleTo,
  clamp,
  damp,
  dist,
  lerp,
  normAngle,
  pointInCone,
  rand,
  randInt,
  rgba,
  rotateToward,
  shuffle,
} from './util';
import type { Game } from './game';

// ── Layout constants ─────────────────────────────────────────────────────────
const OP: Record<Side, Side> = { north: 'south', south: 'north', east: 'west', west: 'east' };
const SIDES: Side[] = ['north', 'east', 'south', 'west'];
const F = FLOOR_RECT;
const FLOOR_INNER = { left: F.x + 32, right: F.x + F.w - 32, top: F.y + 32, bottom: F.y + F.h - 32 };
const LIFT_PAD = { x: 800, y: 650 };
const PORTAL = { x: 800, y: 498 };
const BOSS_BOUNDS = { left: F.x + 84, right: F.x + F.w - 84, top: F.y + 72, bottom: F.y + F.h - 72 };
const ARENA_CENTER = { x: 800, y: 460 };

function deg(d: number): number {
  return (d * Math.PI) / 180;
}

function pathDistToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

// ── Runtime types ────────────────────────────────────────────────────────────
export type BossPattern =
  | 'clawSweep'
  | 'bubbleFan'
  | 'shellSlam'
  | 'shellRoll'
  | 'pufferFan'
  | 'furnaceVents'
  | 'coalRoll'
  | 'overheatNova'
  | 'lureVolley'
  | 'jawSnap'
  | 'glowMines'
  | 'abyssSweep'
  | 'starFan'
  | 'constellation'
  | 'diveLine'
  | 'crownNova';

export interface DungeonFloor {
  depth: DepthDef;
  connections: Record<RoomId, Partial<Record<Side, RoomId>>>;
  visited: Record<RoomId, boolean>;
  cleared: Record<RoomId, boolean>;
  bossDefeated: boolean;
}

export const ROOM_POS: Record<RoomId, { col: number; row: number }> = {
  entry: { col: 0, row: 1 },
  branchA: { col: 0, row: 0 },
  branchB: { col: 1, row: 1 },
  merge: { col: 1, row: 0 },
  boss: { col: 2, row: 0 },
};

export function makeFloorGraph(depthId: number): DungeonFloor {
  const depth = getDepth(depthId);
  return {
    depth,
    connections: {
      entry: { north: 'branchA', east: 'branchB' },
      branchA: { south: 'entry', east: 'merge' },
      branchB: { west: 'entry', north: 'merge' },
      merge: { west: 'branchA', south: 'branchB', east: 'boss' },
      boss: { west: 'merge' },
    },
    visited: { entry: false, branchA: false, branchB: false, merge: false, boss: false },
    cleared: { entry: true, branchA: false, branchB: false, merge: false, boss: false },
    bossDefeated: false,
  };
}

interface PlayerState {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  facing: number;
  attack: AttackState | null;
  attackBuffer: number;
  combo: number;
  comboExpire: number;
  dashT: number;
  dashCd: number;
  dashDirX: number;
  dashDirY: number;
  dashInvT: number;
  hurtIframes: number;
  hurtFlash: number;
  snackCd: number;
  powerCd: number;
  powerCdMax: number;
  castFlash: number;
  moving: boolean;
  blinkAt: number;
  knockVx: number;
  knockVy: number;
  dead: boolean;
  slot: number;
  name: string;
  color: string;
  species: Species;
  down: boolean;
  downT: number;
  aimX: number;
  aimY: number;
  padIndex: number | null;
}

interface AttackState {
  t: number;
  n: 1 | 2 | 3;
  dir: number;
  hitSet: Set<string>;
  specialDone: boolean;
  swingTime: number;
  recover: number;
}

type EnemyState = 'spawn' | 'active' | 'windup' | 'lunge' | 'recover';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  dmg: number;
  speed: number;
  elite: boolean;
  state: EnemyState;
  t: number;
  dur: number;
  cd: number;
  recoverCd: number;
  lockAngle: number;
  angle: number;
  flash: number;
  kx: number;
  ky: number;
  charge: number;
  inflate: number;
  roll: number;
  mouth: number;
  lungeDx: number;
  lungeDy: number;
  lungeSpeed: number;
  lungeHit: boolean;
  stunT: number;
  dead: boolean;
  dieT: number;
  seed: number;
}

interface BossState {
  kind: BossKind;
  name: string;
  title: string;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  dmg: number;
  speed: number;
  phase: 0 | 1;
  state: 'intro' | 'idle' | 'windup' | 'attack' | 'recover' | 'roar' | 'dying';
  t: number;
  dur: number;
  pattern: BossPattern;
  lastPattern: BossPattern | null;
  usedP2New: boolean;
  lockAngle: number;
  lockX: number;
  lockY: number;
  facing: number;
  flash: number;
  charge: number;
  jaw: number;
  invuln: boolean;
  dyingT: number;
  bobSeed: number;
  payload: BossPayload;
  lane: { dir: number; length: number; width: number; progress: number; color: string } | null;
  resolved: boolean;
}

interface BossPayload {
  dx?: number;
  dy?: number;
  speed?: number;
  dashHit?: boolean;
  stage?: number;
  stageT?: number;
  dashDur?: number;
  dashDur2?: number;
  pauseDur?: number;
  dashDmg?: number;
  sub?: boolean;
  sweepBase?: number;
  sweepRate?: number;
  elapsed?: number;
  trailT?: number;
}

interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dmg: number;
  owner: 'player' | 'enemy';
  kind: ProjectileKind;
  color: string;
  life: number;
  maxLife: number;
  pierce: number;
  hit: Set<string>;
  homing: number;
  angle: number;
  scale?: number;
}

interface Hazard {
  kind: 'blast' | 'ring' | 'pool';
  x: number;
  y: number;
  r: number;
  r0?: number;
  thickness?: number;
  delay: number;
  expandTime?: number;
  duration?: number;
  dmg: number;
  color: string;
  t: number;
  tickT: number;
  tickEvery: number;
  hit: boolean;
  hitSlots?: number;
  poolDur?: number;
  poolDmg?: number;
  poolR?: number;
  fired?: boolean;
}

interface Pickup {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'pearl' | 'berry' | 'heal';
  value: number;
  age: number;
  taken: boolean;
}

interface Ally {
  id: string;
  name: string;
  species: 'otter' | 'crab' | 'puffer' | 'jelly' | 'bunny';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  dmg: number;
  melee: boolean;
  range: number;
  cd: number;
  cdMax: number;
  swingT: number;
  swingTarget: Enemy | 'boss' | null;
  hitDone: boolean;
  facing: number;
  flash: number;
  down: boolean;
  downT: number;
  seed: number;
  moving: boolean;
}

interface Bloom {
  x: number;
  y: number;
  t: number;
  damage: number;
  burst: boolean;
}

interface BossSlash {
  x: number;
  y: number;
  dir: number;
  range: number;
  arc: number;
  age: number;
  life: number;
  color: string;
}

export interface DungeonHud {
  hp: number;
  maxHp: number;
  snackCd: number;
  snackCdMax: number;
  powerCd: number;
  powerCdMax: number;
  powerId: PowerId;
  weaponId: WeaponId;
  hasBoss: boolean;
  bossName: string;
  bossTitle: string;
  bossHp: number;
  bossMaxHp: number;
  bossPhase: number;
  aliveEnemies: number;
  pendingWave: boolean;
}

const BOSS_BASE: Record<BossKind, { r: number; speed: number; p1: BossPattern[]; p2new: BossPattern; color: string }> = {
  shellback: { r: 68, speed: 96, p1: ['clawSweep', 'bubbleFan', 'shellSlam'], p2new: 'shellRoll', color: '#ffb07a' },
  cinderpuff: { r: 64, speed: 106, p1: ['pufferFan', 'furnaceVents', 'coalRoll'], p2new: 'overheatNova', color: '#ff8a4d' },
  lanternjaw: { r: 70, speed: 112, p1: ['lureVolley', 'jawSnap', 'glowMines'], p2new: 'abyssSweep', color: '#c59bff' },
  astraea: { r: 76, speed: 100, p1: ['starFan', 'constellation', 'diveLine'], p2new: 'crownNova', color: '#ffe08a' },
};

const ENEMY_BASE: Record<EnemyKind, { hp: number; r: number; dmg: number; speed: number; recoverCd: number }> = {
  crab: { hp: 48, r: 24, dmg: 11, speed: 92, recoverCd: 0.55 },
  puffer: { hp: 42, r: 25, dmg: 9, speed: 60, recoverCd: 1.1 },
  jelly: { hp: 44, r: 23, dmg: 12, speed: 64, recoverCd: 1.05 },
  urchin: { hp: 64, r: 23, dmg: 13, speed: 78, recoverCd: 0.7 },
  eel: { hp: 62, r: 22, dmg: 15, speed: 118, recoverCd: 0.6 },
  angler: { hp: 78, r: 26, dmg: 12, speed: 52, recoverCd: 1.3 },
};

const RECOVER_TIMES: Record<EnemyKind, number> = {
  crab: 0.54,
  puffer: 0.62,
  jelly: 0.92,
  urchin: 0.82,
  eel: 0.7,
  angler: 0.76,
};

const BOSS_RECOVER: Record<BossPattern, number> = {
  clawSweep: 0.65,
  bubbleFan: 0.68,
  shellSlam: 0.8,
  shellRoll: 0.9,
  pufferFan: 0.68,
  furnaceVents: 0.78,
  coalRoll: 0.86,
  overheatNova: 0.9,
  lureVolley: 0.74,
  jawSnap: 0.8,
  glowMines: 0.8,
  abyssSweep: 0.95,
  starFan: 0.7,
  constellation: 0.82,
  diveLine: 0.86,
  crownNova: 0.9,
};

export class DungeonScene {
  public floor: DungeonFloor;
  public depth: DepthDef;
  public roomId: RoomId = 'entry';
  public roomDef: RoomDef;
  public enemies: Enemy[] = [];
  public boss: BossState | null = null;
  public player: PlayerState;
  public coop: PlayerState[] = [];
  public allies: Ally[] = [];
  public projectiles: Projectile[] = [];
  public hazards: Hazard[] = [];
  public pickups: Pickup[] = [];
  public blooms: Bloom[] = [];
  public bossSlashes: BossSlash[] = [];
  public pendingWave = false;
  public waveIndex = 0;
  public waveTimer = 0;
  private game: Game;
  private fx = new FxSystem();
  private backdrop!: HTMLCanvasElement;
  private t = 0;
  private uidCounter = 1;
  private hitstop = 0;
  private shake = 0;
  private saveTimer = 0;
  private dirty = false;
  private roomTime = 0;
  private lastPromptKey = '';
  private bossIntroSfx = false;
  private randomSeed = 1;
  private wiping = false;

  constructor(game: Game, depthId: number) {
    this.game = game;
    this.floor = makeFloorGraph(depthId);
    this.depth = this.floor.depth;
    this.roomDef = this.depth.rooms.entry;
    const maxHp = getMaxHp(game.state);
    this.player = {
      x: 800,
      y: 540,
      hp: maxHp,
      maxHp,
      facing: 1,
      attack: null,
      attackBuffer: 0,
      combo: 0,
      comboExpire: 0,
      dashT: 0,
      dashCd: 0,
      dashDirX: 0,
      dashDirY: 0,
      dashInvT: 0,
      hurtIframes: 0,
      hurtFlash: 0,
      snackCd: 0,
      powerCd: 0,
      powerCdMax: 1,
      castFlash: 0,
      moving: false,
      blinkAt: 1.2,
      knockVx: 0,
      knockVy: 0,
      dead: false,
      slot: 0,
      name: 'Lumi',
      color: '#ffd27a',
      species: 'otter',
      down: false,
      downT: 0,
      aimX: 900,
      aimY: 540,
      padIndex: null,
    };
    this.setupAllies();
    this.enterRoom('entry', null, true);
  }

  // ── Public info for HUD / map ──────────────────────────────────────────────
  get objective(): Objective {
    const d = this.depth;
    const def = this.roomDef;
    if (this.roomId === 'entry') {
      const choices: string[] = [];
      const conns = this.floor.connections.entry;
      for (const side of SIDES) {
        const n = conns[side];
        if (n && !this.floor.cleared[n as RoomId]) choices.push(this.depth.rooms[n as RoomId].name);
      }
      return {
        kicker: `DEPTH ${d.id}`,
        title: `${d.name} · The Tide Lift`,
        sub: choices.length ? `Choose a path: ${choices.join(' or ')}.` : 'The way onward is quiet.',
        tag: d.short.toUpperCase(),
      };
    }
    if (def.kind === 'boss') {
      if (this.floor.bossDefeated) {
        return { kicker: `DEPTH ${d.id}`, title: 'Guardian at peace', sub: 'Step into the tide portal to ride home.', tag: 'CLEARED' };
      }
      if (this.boss) {
        return { kicker: `DEPTH ${d.id}`, title: `Face ${d.bossName}`, sub: `${d.bossTitle} · Watch the glowing tells, then dash through.`, tag: 'GUARDIAN' };
      }
      return { kicker: `DEPTH ${d.id}`, title: 'The guardian stirs…', sub: 'Get ready.', tag: 'GUARDIAN' };
    }
    const cleared = this.floor.cleared[this.roomId];
    if (!cleared) {
      const alive = this.enemies.filter((e) => !e.dead).length;
      return {
        kicker: `DEPTH ${d.id}`,
        title: this.pendingWave && alive === 0 ? `Clear ${def.name}` : `Clear ${def.name}`,
        sub: this.pendingWave && alive === 0 ? 'Something is surfacing…' : `Sea beasts remaining: ${alive}`,
        tag: d.short.toUpperCase(),
      };
    }
    return {
      kicker: `DEPTH ${d.id}`,
      title: `${def.name} is quiet`,
      sub: 'The doors glow ahead. Press M for the Tide Chart.',
      tag: 'CLEARED',
    };
  }

  getHud(): DungeonHud {
    const st = this.game.state;
    const b = this.boss;
    return {
      hp: Math.max(0, this.player.hp),
      maxHp: this.player.maxHp,
      snackCd: this.player.snackCd,
      snackCdMax: PLAYER_BASE_STATS.snackCooldown,
      powerCd: this.player.powerCd,
      powerCdMax: this.player.powerCdMax,
      powerId: st.equippedPower,
      weaponId: st.equippedWeapon,
      hasBoss: !!b && b.state !== 'dying',
      bossName: b?.name ?? this.depth.bossName,
      bossTitle: b?.title ?? this.depth.bossTitle,
      bossHp: b ? Math.max(0, b.hp) : 0,
      bossMaxHp: b?.maxHp ?? this.depth.bossHp,
      bossPhase: b ? b.phase : 0,
      aliveEnemies: this.enemies.filter((e) => !e.dead).length,
      pendingWave: this.pendingWave,
    };
  }

  // ── Setup helpers ──────────────────────────────────────────────────────────
  private setupAllies(): void {
    const st = this.game.state;
    const guards = getGuardians(st);
    const training = countBuilt(st, 'trainingRing') > 0;
    const depthScale = 1 + 0.18 * (this.depth.id - 1);
    const strengthScale = 1 + 0.12 * st.blessings.strength;
    this.allies = guards.map((c, i) => {
      const base = {
        otter: { hp: 68, dmg: 16, melee: true, range: 72, cd: 0.9 },
        crab: { hp: 86, dmg: 20, melee: true, range: 80, cd: 0.95 },
        puffer: { hp: 66, dmg: 12, melee: false, range: 300, cd: 1.1 },
        jelly: { hp: 60, dmg: 15, melee: false, range: 330, cd: 1.22 },
        bunny: { hp: 78, dmg: 23, melee: true, range: 88, cd: 1.0 },
      }[c.species];
      const maxHp = Math.round((base.hp + (training ? 30 : 0) + (this.depth.id - 1) * 10) * (training ? 1.0 : 1.0));
      const dmg = Math.round(base.dmg * depthScale * strengthScale * (training ? 1.25 : 1));
      return {
        id: c.id,
        name: c.name,
        species: c.species,
        x: 700 - i * 44,
        y: 560 + i * 22,
        hp: maxHp,
        maxHp,
        dmg,
        melee: base.melee,
        range: base.range,
        cd: 0.4 + i * 0.4,
        cdMax: base.cd,
        swingT: 0,
        swingTarget: null,
        hitDone: false,
        facing: 1,
        flash: 0,
        down: false,
        downT: 0,
        seed: i * 1.9 + 0.7,
        moving: false,
      };
    });
  }

  private spawnPosForSide(side: Side): { x: number; y: number } {
    switch (side) {
      case 'north':
        return { x: DOOR_CENTERS.north.x, y: F.y + 86 };
      case 'south':
        return { x: DOOR_CENTERS.south.x, y: F.y + F.h - 86 };
      case 'east':
        return { x: F.x + F.w - 86, y: DOOR_CENTERS.east.y };
      case 'west':
        return { x: F.x + 86, y: DOOR_CENTERS.west.y };
    }
  }

  enterRoom(roomId: RoomId, entrySide: Side | null, initial = false): void {
    this.roomId = roomId;
    this.roomDef = this.depth.rooms[roomId];
    this.floor.visited[roomId] = true;
    this.backdrop = renderDungeonBackdrop(this.depth, roomId, this.floor.connections[roomId], this.roomDef.kind === 'boss');
    this.enemies = [];
    this.projectiles = [];
    this.hazards = [];
    this.pickups = [];
    this.blooms = [];
    this.bossSlashes = [];
    this.boss = null;
    this.pendingWave = false;
    this.waveIndex = 0;
    this.roomTime = 0;
    this.hitstop = 0;
    this.shake = 0;
    this.bossIntroSfx = false;
    this.fx.clear();

    const p = this.player;
    if (entrySide) {
      const sp = this.spawnPosForSide(entrySide);
      p.x = sp.x;
      p.y = sp.y;
    } else if (roomId === 'entry') {
      p.x = 800;
      p.y = 540;
    } else {
      p.x = 800;
      p.y = 520;
    }
    p.attack = null;
    p.attackBuffer = 0;
    p.combo = 0;
    p.comboExpire = 0;
    p.dashT = 0;
    p.knockVx = 0;
    p.knockVy = 0;
    p.hurtIframes = Math.max(p.hurtIframes, 0.6);
    p.facing = 1;
    this.placeCoopNear(p.x, p.y);

    // Allies: place near player; revive those who were resting.
    this.allies.forEach((a, i) => {
      a.x = clamp(p.x - 40 - i * 38, FLOOR_INNER.left + 10, FLOOR_INNER.right - 10);
      a.y = clamp(p.y + 30 + i * 26, FLOOR_INNER.top + 10, FLOOR_INNER.bottom - 10);
      a.moving = false;
      a.swingT = 0;
      a.swingTarget = null;
      if (a.down) {
        a.down = false;
        a.downT = 0;
        a.hp = Math.max(a.hp, Math.round(a.maxHp * 0.4));
      }
    });

    // Room state
    if (roomId === 'entry') {
      this.floor.cleared.entry = true;
    } else if (this.roomDef.kind === 'combat') {
      if (!this.floor.cleared[roomId]) {
        this.pendingWave = true;
        this.waveIndex = 0;
        this.waveTimer = initial ? 0.8 : 0.55;
      }
    } else if (this.roomDef.kind === 'boss') {
      if (!this.floor.bossDefeated) {
        this.spawnBoss();
      }
    }

    const sub = roomId === 'entry' ? `Depth ${this.depth.id} · ${this.depth.name}` : this.depth.name;
    this.game.ui.banner(this.roomDef.name, sub, 2100, roomId === 'boss' ? 'boss' : roomId === 'entry' ? 'depth' : 'room');
    if (roomId === 'entry') this.game.audio.sfx('descend', { volume: 0.6 });
    else if (roomId !== 'boss') this.game.audio.sfx('door', { volume: 0.4 });
  }

  // ── Spawning helpers ───────────────────────────────────────────────────────
  private markDirty(): void {
    this.dirty = true;
  }

  private pickArenaSpawn(minFromPlayer = 250): { x: number; y: number } {
    const p = this.player;
    let best = { x: 800, y: 460 };
    let bestScore = -Infinity;
    for (let i = 0; i < 42; i++) {
      const x = rand(F.x + 130, F.x + F.w - 130);
      const y = rand(F.y + 115, F.y + F.h - 115);
      const dPlayer = dist(x, y, p.x, p.y);
      if (dPlayer < minFromPlayer) continue;
      let dOther = Infinity;
      for (const e of this.enemies) dOther = Math.min(dOther, dist(x, y, e.x, e.y));
      if (dOther < 74) continue;
      const score = Math.min(dPlayer, 520) + Math.random() * 80;
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
    return best;
  }

  private startWave(index: number): void {
    const comp = this.roomDef.waves[index] ?? [];
    const isFinalWave = index === this.roomDef.waves.length - 1;
    const eliteIndex = this.depth.id >= 3 && this.roomId === 'merge' && isFinalWave ? 0 : -1;
    comp.forEach((kind, i) => this.spawnEnemy(kind, i === eliteIndex));
  }

  private spawnEnemy(kind: EnemyKind, elite: boolean): void {
    const base = ENEMY_BASE[kind];
    const pos = this.pickArenaSpawn(250);
    const hpMult = this.depth.enemyHpMult * (elite ? 1.6 : 1);
    const dmgMult = this.depth.enemyDmgMult * (elite ? 1.2 : 1);
    const hp = Math.round(base.hp * hpMult);
    const e: Enemy = {
      id: this.uidCounter++,
      kind,
      x: pos.x,
      y: pos.y,
      r: base.r * (elite ? 1.12 : 1),
      hp,
      maxHp: hp,
      dmg: Math.max(1, Math.round(base.dmg * dmgMult)),
      speed: base.speed * (elite ? 1.05 : 1),
      elite,
      state: 'spawn',
      t: 0.62,
      dur: 0.62,
      cd: rand(0.55, 1.25),
      recoverCd: base.recoverCd,
      lockAngle: angleTo(pos.x, pos.y, this.player.x, this.player.y),
      angle: angleTo(pos.x, pos.y, this.player.x, this.player.y),
      flash: 0,
      kx: 0,
      ky: 0,
      charge: 0,
      inflate: 0,
      roll: 0,
      mouth: 0.2,
      lungeDx: 0,
      lungeDy: 0,
      lungeSpeed: 0,
      lungeHit: false,
      stunT: 0,
      dead: false,
      dieT: 0,
      seed: rand(0, 6),
    };
    this.enemies.push(e);
    this.fx.ring(pos.x, pos.y, elite ? '#ffe08a' : '#bff6ff', 16, 60, 0.5, 4);
    this.fx.bubbles(pos.x, pos.y + 10, 6);
  }

  private spawnBoss(): void {
    const info = BOSS_BASE[this.depth.bossKind];
    const hp = this.depth.bossHp;
    this.boss = {
      kind: this.depth.bossKind,
      name: this.depth.bossName,
      title: this.depth.bossTitle,
      x: 1070,
      y: 460,
      r: info.r,
      hp,
      maxHp: hp,
      dmg: this.depth.bossDmg,
      speed: info.speed,
      phase: 0,
      state: 'intro',
      t: 1.35,
      dur: 1.35,
      pattern: info.p1[0],
      lastPattern: null,
      usedP2New: false,
      lockAngle: Math.PI,
      lockX: this.player.x,
      lockY: this.player.y,
      facing: -1,
      flash: 0,
      charge: 0,
      jaw: 0.3,
      invuln: true,
      dyingT: 0,
      bobSeed: 0,
      payload: {},
      lane: null,
      resolved: false,
    };
    this.game.audio.sfx('boss_roar', { volume: 0.7 });
    this.fx.ring(1070, 460, info.color, 40, 220, 0.7, 7);
  }

  private spawnPickup(kind: Pickup['kind'], x: number, y: number, value = 1): void {
    const a = rand(0, TAU);
    const sp = rand(70, 190);
    this.pickups.push({ id: this.uidCounter++, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, kind, value, age: 0, taken: false });
  }

  private spawnProjectile(opts: {
    x: number;
    y: number;
    angle: number;
    speed: number;
    r: number;
    dmg: number;
    owner: 'player' | 'enemy';
    kind: ProjectileKind;
    color: string;
    life: number;
    pierce?: number;
    homing?: number;
  }): Projectile | null {
    if (this.projectiles.length > 140) return null;
    const p: Projectile = {
      x: opts.x,
      y: opts.y,
      vx: Math.cos(opts.angle) * opts.speed,
      vy: Math.sin(opts.angle) * opts.speed,
      r: opts.r,
      dmg: opts.dmg,
      owner: opts.owner,
      kind: opts.kind,
      color: opts.color,
      life: opts.life,
      maxLife: opts.life,
      pierce: opts.pierce ?? 0,
      hit: new Set(),
      homing: opts.homing ?? 0,
      angle: opts.angle,
    };
    this.projectiles.push(p);
    return p;
  }

  private fireFan(
    x: number,
    y: number,
    centerAngle: number,
    count: number,
    spreadRad: number,
    speed: number,
    r: number,
    dmg: number,
    kind: ProjectileKind,
    color: string,
    opts: { forward?: number; pierce?: number; homing?: number; life?: number; owner?: 'player' | 'enemy' } = {},
  ): void {
    const fwd = opts.forward ?? 26;
    const ox = x + Math.cos(centerAngle) * fwd;
    const oy = y + Math.sin(centerAngle) * fwd;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const a = centerAngle - spreadRad / 2 + spreadRad * t;
      this.spawnProjectile({
        x: ox,
        y: oy,
        angle: a,
        speed,
        r,
        dmg,
        owner: opts.owner ?? 'enemy',
        kind,
        color,
        life: opts.life ?? 2.6,
        pierce: opts.pierce ?? 0,
        homing: opts.homing ?? 0,
      });
    }
    this.fx.ring(ox, oy, color, 8, 36, 0.25, 3);
  }

  private fireRadial(x: number, y: number, count: number, offset: number, speed: number, r: number, dmg: number, kind: ProjectileKind, color: string, life = 3): void {
    for (let i = 0; i < count; i++) {
      const a = offset + (i / count) * TAU;
      this.spawnProjectile({ x, y, angle: a, speed, r, dmg, owner: 'enemy', kind, color, life });
    }
  }

  private addBlast(x: number, y: number, r: number, delay: number, dmg: number, color: string, poolDur = 0, poolDmg = 0, poolR?: number): void {
    this.hazards.push({
      kind: 'blast',
      x: clamp(x, F.x + 50, F.x + F.w - 50),
      y: clamp(y, F.y + 50, F.y + F.h - 50),
      r,
      delay,
      dmg,
      color,
      t: 0,
      tickT: 0,
      tickEvery: 0.5,
      hit: false,
      poolDur,
      poolDmg,
      poolR,
    });
  }

  private addRing(x: number, y: number, r0: number, r1: number, thickness: number, delay: number, expandTime: number, dmg: number, color: string): void {
    this.hazards.push({
      kind: 'ring',
      x,
      y,
      r: r1,
      r0,
      thickness,
      delay,
      expandTime,
      dmg,
      color,
      t: 0,
      tickT: 0,
      tickEvery: 0.5,
      hit: false,
    });
  }

  private addPool(x: number, y: number, r: number, delay: number, duration: number, dmg: number, color: string): void {
    this.hazards.push({
      kind: 'pool',
      x: clamp(x, F.x + 50, F.x + F.w - 50),
      y: clamp(y, F.y + 50, F.y + F.h - 50),
      r,
      delay,
      duration,
      dmg,
      color,
      t: 0,
      tickT: 0.28,
      tickEvery: 0.5,
      hit: false,
    });
  }

  // ── Combat: damage helpers ─────────────────────────────────────────────────
  private addShake(px: number): void {
    this.shake = Math.min(16, Math.max(this.shake, px));
  }

  private bodies(): PlayerState[] {
    return [this.player, ...this.coop];
  }

  private living(): PlayerState[] {
    return this.bodies().filter((b) => !b.dead && !b.down && b.hp > 0);
  }

  private nearestLiving(x: number, y: number): PlayerState {
    let best = this.player;
    let bestD = Infinity;
    for (const b of this.living()) {
      const d = dist(x, y, b.x, b.y);
      if (d < bestD) {
        best = b;
        bestD = d;
      }
    }
    return this.living().length ? best : this.player;
  }

  private hurtCircle(x: number, y: number, r: number, dmg: number, knock = 180): void {
    for (const b of this.living()) {
      if (dist(b.x, b.y, x, y) <= r) this.damageBody(b, dmg, x, y, { knock });
    }
  }

  private healPlayer(amount: number, show = true): void {
    this.healBody(this.player, amount, show);
  }

  private healBody(p: PlayerState, amount: number, show = true): void {
    if (p.dead || p.down) return;
    const heal = Math.min(amount, p.maxHp - p.hp);
    if (heal <= 0) return;
    p.hp += heal;
    if (show) {
      this.fx.text(p.x, p.y - 62, `+${Math.round(heal)} HP`, '#b6ffbf', 20);
      this.fx.stars(p.x, p.y - 14, 5, ['#8be08a', '#fff3c4'], 90);
    }
  }

  private damagePlayer(amount: number, srcX: number, srcY: number, opts: { knock?: number; ignoreIframes?: boolean } = {}): boolean {
    return this.damageBody(this.player, amount, srcX, srcY, opts);
  }

  private damageBody(p: PlayerState, amount: number, srcX: number, srcY: number, opts: { knock?: number; ignoreIframes?: boolean } = {}): boolean {
    if (p.dead || p.down) return false;
    if (!opts.ignoreIframes && (p.dashInvT > 0 || p.hurtIframes > 0)) return false;
    const dmg = Math.max(1, Math.round(amount));
    p.hp = Math.max(0, p.hp - dmg);
    p.hurtIframes = PLAYER_BASE_STATS.hurtInvuln;
    p.hurtFlash = 0.26;
    const a = angleTo(srcX, srcY, p.x, p.y);
    const kb = opts.knock ?? 250;
    p.knockVx = Math.cos(a) * kb;
    p.knockVy = Math.sin(a) * kb;
    this.addShake(8);
    this.hitstop = Math.max(this.hitstop, 0.045);
    this.fx.burst(p.x, p.y - 10, { count: 8, colors: ['#ff8f84', '#ffd0c8', '#fff3c4'], kind: 'spark', speed: [120, 260], size: [2, 4], life: [0.25, 0.45], gravity: 180 });
    this.fx.text(p.x, p.y - 66, `-${dmg}`, '#ffb0a6', 24);
    this.game.audio.sfx('hurt', { volume: 0.8, pitch: rand(0.94, 1.04) });
    if (renderTune.rumble) rumblePad(p.padIndex ?? (p.slot === 0 ? this.game.controls.lumiPad : null), 100, 0.4, 0.65);
    if (p.hp <= 0) {
      p.attack = null;
      const alone = !this.bodies().some((b) => b !== p && !b.dead && !b.down && b.hp > 0);
      if (alone) {
        p.dead = true;
        this.player.dead = true;
        this.onPlayerDeath();
      } else {
        p.down = true;
        p.downT = 4.2;
        p.hp = 0;
        this.fx.text(p.x, p.y - 78, 'Catching a current…', p.color, 18);
        this.game.audio.sfx('deny', { volume: 0.4, pitch: 0.8 });
      }
    }
    return true;
  }

  private onPlayerDeath(): void {
    if (this.wiping) return;
    this.wiping = true;
    const p = this.player;
    this.addShake(14);
    this.fx.ring(p.x, p.y, '#ff9bb3', 20, 140, 0.6, 6);
    this.fx.bubbles(p.x, p.y - 20, 14);
    this.game.audio.sfx('death', { volume: 0.75 });
    this.game.state.stats.deaths += 1;
    this.game.fadeTransition(() => {
      this.game.leaveDungeonToTown('death');
    }, 430);
  }

  private damageEnemy(e: Enemy, amount: number, opts: { dir?: number; knockback?: number; stun?: number; strong?: boolean; source?: string } = {}): void {
    if (e.dead || e.state === 'spawn') return;
    const dmg = Math.max(1, Math.round(amount));
    e.hp -= dmg;
    e.flash = 0.14;
    if (opts.stun && !e.elite) e.stunT = Math.max(e.stunT, opts.stun);
    if (opts.stun && e.elite) e.stunT = Math.max(e.stunT, opts.stun * 0.4);
    const kb = (opts.knockback ?? 160) * (e.elite ? 0.5 : 1);
    if (kb > 0 && opts.dir !== undefined) {
      e.kx += Math.cos(opts.dir) * kb;
      e.ky += Math.sin(opts.dir) * kb;
    }
    if (e.hp <= 0) {
      e.hp = 0;
      this.killEnemy(e);
    } else {
      this.fx.text(e.x + rand(-8, 8), e.y - e.r - 18, `${dmg}`, opts.strong ? '#ffe08a' : '#fff7d6', opts.strong ? 27 : 22);
      this.fx.burst(e.x, e.y, {
        count: opts.strong ? 8 : 5,
        colors: ['#fff7d6', opts.strong ? '#ffe08a' : '#bff6ff', '#ffb4a8'],
        kind: 'spark',
        speed: [100, opts.strong ? 280 : 200],
        size: [2, 4],
        life: [0.2, 0.4],
        gravity: 140,
      });
      this.game.audio.sfx(opts.strong ? 'crit' : 'hit', { volume: opts.strong ? 0.65 : 0.45, pitch: rand(0.94, 1.1) });
    }
  }

  private killEnemy(e: Enemy): void {
    if (e.dead) return;
    e.dead = true;
    e.dieT = 0.34;
    e.stunT = 0;
    e.kx = 0;
    e.ky = 0;
    this.game.state.stats.enemiesDefeated += 1;
    this.fx.ring(e.x, e.y, e.elite ? '#ffe08a' : '#bff6ff', e.r, e.r + 50, 0.4, 5);
    this.fx.bubbles(e.x, e.y, e.elite ? 14 : 8);
    this.fx.stars(e.x, e.y, e.elite ? 7 : 4, ['#fff7d6', '#bff6ff', '#ffe08a'], 170);
    this.game.audio.sfx('kill', { volume: 0.6, pitch: rand(0.95, 1.1) });
    this.addShake(e.elite ? 5 : 2.5);
    this.hitstop = Math.max(this.hitstop, e.elite ? 0.055 : 0.028);
    // Loot drops
    const pearlChance = e.elite ? 1 : 0.24;
    if (Math.random() < pearlChance) this.spawnPickup('pearl', e.x, e.y, e.elite ? 2 : 1);
    if (Math.random() < 0.2) this.spawnPickup('berry', e.x, e.y, 1);
    if (Math.random() < 0.1) this.spawnPickup('heal', e.x, e.y, 8);
    this.markDirty();
  }

  private damageBoss(amount: number, opts: { dir?: number; strong?: boolean } = {}): void {
    const b = this.boss;
    if (!b || b.invuln || b.state === 'dying' || b.resolved) return;
    const dmg = Math.max(1, Math.round(amount));
    b.hp -= dmg;
    b.flash = 0.13;
    this.fx.text(b.x + rand(-16, 16), b.y - b.r - 8, `${dmg}`, opts.strong ? '#ffe08a' : '#fff7d6', opts.strong ? 29 : 23);
    this.fx.burst(b.x + rand(-30, 30), b.y + rand(-26, 26), {
      count: opts.strong ? 10 : 6,
      colors: ['#fff7d6', '#ffe08a', '#ffb4a8'],
      kind: 'spark',
      speed: [110, opts.strong ? 300 : 210],
      size: [2, 5],
      life: [0.22, 0.45],
      gravity: 150,
    });
    this.game.audio.sfx(opts.strong ? 'boss_hit' : 'hit', { volume: opts.strong ? 0.7 : 0.42, pitch: rand(0.86, 1.02) });
    if (b.hp <= 0) {
      b.hp = 0;
      this.startBossDeath(b);
    } else if (b.phase === 0 && b.hp <= b.maxHp * 0.5) {
      this.startBossRoar(b);
    }
  }

  private startBossRoar(b: BossState): void {
    b.phase = 1;
    b.state = 'roar';
    b.t = 1.25;
    b.dur = 1.25;
    b.invuln = true;
    b.charge = 0;
    b.jaw = 0;
    b.lane = null;
    b.payload = {};
    this.projectiles = [];
    this.hazards = [];
    this.addShake(11);
    const info = BOSS_BASE[b.kind];
    this.fx.ring(b.x, b.y, info.color, 30, 280, 0.8, 9);
    this.fx.ring(b.x, b.y, '#fff7d6', 20, 190, 0.55, 5);
    this.fx.stars(b.x, b.y, 18, [info.color, '#fff7d6', '#ffb4a8'], 300);
    this.game.audio.sfx('boss_roar', { volume: 0.8, pitch: 0.95 });
    this.game.ui.banner(`${b.name.toUpperCase()} RAGES`, 'Phase two — new patterns awaken', 1900, 'boss');
  }

  private startBossDeath(b: BossState): void {
    b.state = 'dying';
    b.dyingT = 1.5;
    b.invuln = true;
    b.charge = 0;
    b.lane = null;
    b.payload = {};
    this.projectiles = [];
    this.hazards = [];
    this.addShake(14);
    this.game.audio.sfx('boss_die', { volume: 0.85 });
    this.game.ui.banner(`${b.name.toUpperCase()} FADES`, 'The tide grows calm…', 1800, 'boss');
  }

  private finishBoss(b: BossState): void {
    if (b.resolved) return;
    b.resolved = true;
    this.boss = null;
    this.floor.bossDefeated = true;
    this.floor.cleared.boss = true;
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.projectiles = [];
    this.hazards = [];
    const info = this.game.grantBossRewards(this.depth.id);
    this.fx.ring(PORTAL.x, PORTAL.y, '#ffe08a', 30, 260, 0.8, 8);
    this.fx.stars(PORTAL.x, PORTAL.y, 24, ['#ffe08a', '#bff6ff', '#fff7d6'], 300);
    this.game.save();
    this.dirty = false;
    this.game.ui.openBossReward(info);
  }

  // ── Player combat ──────────────────────────────────────────────────────────
  private weaponDef(): WeaponDef {
    return WEAPONS[this.game.state.equippedWeapon] ?? WEAPONS.tideblade;
  }

  private castPower(hero: PlayerState = this.player, aim = this.aimPoint()): void {
    const st = this.game.state;
    const p = hero;
    if (p.dead || p.powerCd > 0) return;
    const def = POWERS[st.equippedPower];
    if (!def) return;
    const cd = def.cooldown * getPowerCooldownMult(st);
    p.powerCd = cd;
    p.powerCdMax = cd;
    p.castFlash = 0.28;
    const dmgMult = getDamageMult(st);
    const dir = angleTo(p.x, p.y - 4, aim.x, aim.y);
    const ox = p.x + Math.cos(dir) * 16;
    const oy = p.y - 4 + Math.sin(dir) * 16;

    switch (def.id) {
      case 'bubbleBurst': {
        this.fireFan(p.x, p.y - 4, dir, 3, deg(26), 660, 12, 16 * dmgMult, 'bubble', '#7fe9ff', { owner: 'player', pierce: 2, life: 1.05, forward: 22 });
        this.fx.bubbles(ox, oy, 7);
        this.fx.ring(ox, oy, '#7fe9ff', 10, 46, 0.3, 4);
        this.game.audio.sfx('power_bubble', { volume: 0.65 });
        break;
      }
      case 'urchinVolley': {
        const count = 6;
        for (let i = 0; i < count; i++) {
          const a = dir + (i / count) * TAU + rand(-0.08, 0.08);
          const proj = this.spawnProjectile({
            x: p.x + Math.cos(a) * 20,
            y: p.y - 4 + Math.sin(a) * 20,
            angle: a,
            speed: 430,
            r: 8,
            dmg: 15 * dmgMult,
            owner: 'player',
            kind: 'quill',
            color: '#ffb27d',
            life: 1.7,
            pierce: 1,
            homing: 7.5,
          });
          void proj;
        }
        this.fx.ring(p.x, p.y - 4, '#ffb27d', 12, 60, 0.3, 4);
        this.game.audio.sfx('power_urchin', { volume: 0.65 });
        break;
      }
      case 'gloamBloom': {
        const tx = clamp(aim.x, p.x - 270, p.x + 270);
        const ty = clamp(aim.y, p.y - 270, p.y + 270);
        const bx = clamp(tx, F.x + 60, F.x + F.w - 60);
        const by = clamp(ty, F.y + 60, F.y + F.h - 60);
        this.blooms.push({ x: bx, y: by, t: 0, damage: 58 * dmgMult, burst: false });
        this.fx.ring(bx, by, '#c0a4ff', 14, 190, 0.55, 5);
        this.game.audio.sfx('power_bloom', { volume: 0.65 });
        break;
      }
      case 'solarFlare': {
        this.solarNova(p.x, p.y - 4, 240, 46 * dmgMult, p);
        break;
      }
    }
    this.markDirty();
    void ox;
  }

  private solarNova(x: number, y: number, radius: number, dmg: number, heal: PlayerState | false): void {
    this.fx.ring(x, y, '#ffe08a', 26, radius + 30, 0.55, 10);
    this.fx.ring(x, y, '#fffbe8', 14, radius, 0.4, 5);
    this.fx.stars(x, y, 18, ['#ffe08a', '#fff7d6', '#ffb4c4'], 300);
    this.fx.bubbles(x, y, 8);
    this.addShake(10);
    this.hitstop = Math.max(this.hitstop, 0.07);
    this.game.audio.sfx('power_flare', { volume: 0.7 });
    // Clear enemy projectiles (and pulse them away)
    this.projectiles = this.projectiles.filter((pr) => {
      if (pr.owner !== 'enemy') return true;
      if (dist(pr.x, pr.y, x, y) <= radius + 26) {
        this.fx.bubbles(pr.x, pr.y, 3, [pr.color, '#fff7d6']);
        return false;
      }
      return true;
    });
    for (const e of this.enemies) {
      if (e.dead || e.state === 'spawn') continue;
      const d = dist(e.x, e.y, x, y);
      if (d <= radius + e.r) {
        const dir = angleTo(x, y, e.x, e.y);
        this.damageEnemy(e, dmg, { dir, knockback: 380, strong: true, stun: 0.35 });
      }
    }
    const b = this.boss;
    if (b && !b.invuln && b.state !== 'dying' && dist(b.x, b.y, x, y) <= radius + b.r) {
      this.damageBoss(dmg, { strong: true });
    }
    if (heal) this.healBody(heal, 8);
  }

  private triggerWeaponSpecial(a: AttackState, w: WeaponDef, hero: PlayerState = this.player): void {
    const p = hero;
    const dmgMult = getDamageMult(this.game.state);
    const ox = p.x;
    const oy = p.y - 4;
    if (w.special === 'wave') {
      this.spawnProjectile({ x: ox + Math.cos(a.dir) * 34, y: oy + Math.sin(a.dir) * 34, angle: a.dir, speed: 590, r: 20, dmg: 18 * dmgMult, owner: 'player', kind: 'wave', color: '#7fe9ff', life: 0.95, pierce: 99 });
      this.game.audio.sfx('power_bubble', { volume: 0.35, pitch: 1.25 });
    } else if (w.special === 'root') {
      // Root is applied on-hit for third strike; visual radial leaf burst.
      this.fx.ring(ox, oy, '#8be08a', 16, 110, 0.35, 5);
    } else if (w.special === 'quake') {
      this.fx.ring(ox, oy, '#ffb27d', 20, 160, 0.45, 8);
      this.fx.ring(ox, oy, '#fff7d6', 12, 118, 0.32, 4);
      this.addShake(8);
      this.hitstop = Math.max(this.hitstop, 0.055);
      this.game.audio.sfx('heavy', { volume: 0.7, pitch: 0.85 });
      for (const e of this.enemies) {
        if (e.dead || e.state === 'spawn') continue;
        if (dist(e.x, e.y, ox, oy) <= 162 + e.r) {
          this.damageEnemy(e, 40 * dmgMult, { dir: angleTo(ox, oy, e.x, e.y), knockback: 320, stun: 0.9, strong: true });
        }
      }
      const b = this.boss;
      if (b && !b.invuln && b.state !== 'dying' && dist(b.x, b.y, ox, oy) <= 162 + b.r) this.damageBoss(40 * dmgMult, { strong: true });
      this.projectiles = this.projectiles.filter((pr) => !(pr.owner === 'enemy' && dist(pr.x, pr.y, ox, oy) <= 160));
    } else if (w.special === 'lance') {
      this.spawnProjectile({ x: ox + Math.cos(a.dir) * 40, y: oy + Math.sin(a.dir) * 40, angle: a.dir, speed: 900, r: 14, dmg: 32 * dmgMult, owner: 'player', kind: 'lance', color: '#7fe9ff', life: 0.6, pierce: 99 });
      this.fx.ring(ox + Math.cos(a.dir) * 30, oy + Math.sin(a.dir) * 30, '#7fe9ff', 8, 44, 0.25, 4);
      this.game.audio.sfx('thrust', { volume: 0.5, pitch: 1.2 });
    } else if (w.special === 'radiance') {
      this.fx.ring(ox, oy, '#ffe08a', 20, 138, 0.4, 7);
      this.fx.stars(ox, oy, 12, ['#ffe08a', '#fff7d6', '#ffb4c4'], 220);
      this.addShake(6);
      for (const e of this.enemies) {
        if (e.dead || e.state === 'spawn') continue;
        if (dist(e.x, e.y, ox, oy) <= 132 + e.r) {
          this.damageEnemy(e, 36 * dmgMult, { dir: angleTo(ox, oy, e.x, e.y), knockback: 260, strong: true });
        }
      }
      const b = this.boss;
      if (b && !b.invuln && b.state !== 'dying' && dist(b.x, b.y, ox, oy) <= 132 + b.r) this.damageBoss(36 * dmgMult, { strong: true });
      // Plus a golden wave projectile
      this.spawnProjectile({ x: ox + Math.cos(a.dir) * 34, y: oy + Math.sin(a.dir) * 34, angle: a.dir, speed: 650, r: 21, dmg: 24 * dmgMult, owner: 'player', kind: 'wave', color: '#ffe08a', life: 0.9, pierce: 99 });
    }
  }

  private resolveMeleeHits(a: AttackState, w: WeaponDef, hero: PlayerState = this.player): void {
    const p = hero;
    const ox = p.x;
    const oy = p.y - 4;
    const halfArc = deg(w.arc) / 2;
    const dmgMult = getDamageMult(this.game.state);
    const third = a.n === 3;

    for (const e of this.enemies) {
      if (e.dead || e.state === 'spawn') continue;
      const key = `e${e.id}`;
      if (a.hitSet.has(key)) continue;
      if (!pointInCone(e.x, e.y, ox, oy, a.dir, w.range, halfArc, e.r)) continue;
      a.hitSet.add(key);
      this.damageEnemy(e, w.dmg[a.n - 1] * dmgMult, {
        dir: a.dir,
        knockback: w.knockback * (third ? 1.25 : 1),
        stun: w.special === 'root' && third ? 0.95 : 0,
        strong: third || w.special === 'quake',
      });
      if (w.hitHeal > 0) this.healBody(p, w.hitHeal, false);
      if (w.special === 'root' && third) {
        this.fx.ring(e.x, e.y, '#8be08a', e.r, e.r + 36, 0.35, 4);
        this.fx.leaves(e.x, e.y + 10, 5);
      }
      if (w.special === 'radiance' && w.hitHeal > 0) {
        this.fx.glow(e.x, e.y, '#ffe08a', 28, 0.25);
      }
    }
    const b = this.boss;
    if (b && !a.hitSet.has('boss') && !b.invuln && b.state !== 'dying' && b.state !== 'roar') {
      if (pointInCone(b.x, b.y, ox, oy, a.dir, w.range, halfArc, b.r)) {
        a.hitSet.add('boss');
        this.damageBoss(w.dmg[a.n - 1] * dmgMult, { dir: a.dir, strong: third || w.special === 'quake' });
        if (w.hitHeal > 0) this.healBody(p, w.hitHeal, false);
        if (w.special === 'root' && third) this.fx.leaves(b.x, b.y + 20, 6);
      }
    }
    // Coral Crusher smashes bullets in its arc
    if (w.special === 'quake') {
      this.projectiles = this.projectiles.filter((pr) => {
        if (pr.owner !== 'enemy') return true;
        if (dist(pr.x, pr.y, ox, oy) <= w.range + 14 && Math.abs(angleDiff(a.dir, angleTo(ox, oy, pr.x, pr.y))) <= halfArc + 0.15) {
          this.fx.bubbles(pr.x, pr.y, 3, [pr.color, '#fff7d6']);
          return false;
        }
        return true;
      });
    }
    // Third-hit specials trigger once at the start of the active window
    if (third && !a.specialDone && a.t >= a.swingTime * 0.3) {
      a.specialDone = true;
      this.triggerWeaponSpecial(a, w, p);
    }
  }

  private startPlayerAttack(hero: PlayerState = this.player, aim = this.aimPoint()): void {
    const p = hero;
    const w = this.weaponDef();
    const n = (p.comboExpire > 0 && p.combo > 0 && p.combo < 3 ? p.combo + 1 : 1) as 1 | 2 | 3;
    p.combo = n;
    p.comboExpire = 0;
    const dir = angleTo(p.x, p.y - 4, aim.x, aim.y);
    p.attack = { t: 0, n, dir, hitSet: new Set(), specialDone: false, swingTime: w.swingTime, recover: w.recover };
    p.attackBuffer = 0;
    p.castFlash = 0;
    const kind = w.id === 'coralCrusher' ? 'heavy' : w.id === 'tidecallerTrident' ? 'thrust' : n === 3 ? 'attack3' : n === 2 ? 'attack2' : 'attack1';
    this.game.audio.sfx(kind, { volume: n === 3 ? 0.68 : 0.5, pitch: rand(0.96, 1.06) });
  }

  private tryPlayerDash(mv: { x: number; y: number }, hero: PlayerState = this.player, aim = this.aimPoint()): void {
    const p = hero;
    if (p.dashCd > 0 || p.dead) return;
    let dx = mv.x;
    let dy = mv.y;
    if (dx === 0 && dy === 0) {
      const a = angleTo(p.x, p.y - 4, aim.x, aim.y);
      dx = Math.cos(a);
      dy = Math.sin(a);
    }
    p.dashDirX = dx;
    p.dashDirY = dy;
    p.dashT = PLAYER_BASE_STATS.dashTime;
    p.dashCd = PLAYER_BASE_STATS.dashCooldown;
    p.dashInvT = PLAYER_BASE_STATS.dashInvuln;
    if (p.attack) {
      p.attack = null;
      p.comboExpire = 0.5;
    }
    this.fx.bubbles(p.x, p.y, 6);
    this.fx.ring(p.x, p.y, '#8cecff', 12, 48, 0.25, 3.5);
    this.game.audio.sfx('dash', { volume: 0.55, pitch: rand(0.96, 1.08) });
  }

  private trySnack(hero: PlayerState = this.player): void {
    const p = hero;
    const st = this.game.state;
    if (p.dead || p.snackCd > 0) return;
    if (p.hp >= p.maxHp) {
      this.fx.text(p.x, p.y - 62, 'Already full!', '#d9ffe0', 19);
      return;
    }
    if (st.resources.berry <= 0) {
      this.fx.text(p.x, p.y - 62, 'No Sunberries!', '#ffcfc8', 19);
      this.game.audio.sfx('deny', { volume: 0.45 });
      return;
    }
    st.resources.berry -= 1;
    const heal = Math.min(TIDE_SNACK_HEAL, p.maxHp - p.hp);
    p.hp += heal;
    p.snackCd = PLAYER_BASE_STATS.snackCooldown;
    this.fx.stars(p.x, p.y - 14, 9, ['#ffbe4d', '#fff3c4', '#8be08a'], 130);
    this.fx.text(p.x, p.y - 66, `+${Math.round(heal)} HP`, '#b6ffbf', 23);
    this.game.audio.sfx('heal', { volume: 0.62 });
    this.markDirty();
    this.game.ui.updateResources();
  }

  private aimPoint(): { x: number; y: number } {
    const f = this.game.controls.frame(0);
    if (f.aimActive) return { x: this.player.x + f.aimX * 320, y: this.player.y + f.aimY * 240 };
    return { x: this.game.input.mouse.x, y: this.game.input.mouse.y };
  }

  private aimFor(p: PlayerState, frame: ControlFrame): { x: number; y: number } {
    if (frame.aimActive) return { x: p.x + frame.aimX * 320, y: p.y + frame.aimY * 240 };
    if (frame.moveX || frame.moveY) return { x: p.x + frame.moveX * 260, y: p.y + frame.moveY * 200 };
    return { x: p.aimX || p.x + p.facing * 80, y: p.aimY || p.y };
  }

  private clampPlayer(p: PlayerState): void {
    p.x = clamp(p.x, FLOOR_INNER.left, FLOOR_INNER.right);
    p.y = clamp(p.y, FLOOR_INNER.top, FLOOR_INNER.bottom);
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    const frame = this.game.controls.frame(0);
    const st = this.game.state;
    if (p.dead || p.down) return;
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.dashInvT = Math.max(0, p.dashInvT - dt);
    p.hurtIframes = Math.max(0, p.hurtIframes - dt);
    p.hurtFlash = Math.max(0, p.hurtFlash - dt);
    p.snackCd = Math.max(0, p.snackCd - dt);
    p.powerCd = Math.max(0, p.powerCd - dt);
    p.castFlash = Math.max(0, p.castFlash - dt);
    p.blinkAt -= dt;
    if (p.blinkAt < -0.12) p.blinkAt = rand(2.2, 4.2);

    const aim = this.aimPoint();
    p.aimX = aim.x;
    p.aimY = aim.y;
    const mv = { x: frame.moveX, y: frame.moveY };
    const moving = mv.x !== 0 || mv.y !== 0;

    // Dash
    if (frame.dashPressed) {
      this.tryPlayerDash(mv);
    }

    // Power input (RMB / bound key / controller)
    if (frame.powerPressed) {
      if (p.powerCd <= 0 && p.dashT <= 0) this.castPower();
    }

    // Movement
    if (p.dashT > 0) {
      p.dashT -= dt;
      const step = PLAYER_BASE_STATS.dashSpeed * dt;
      p.x += p.dashDirX * step;
      p.y += p.dashDirY * step;
      if (Math.random() < 0.75) this.fx.bubbles(p.x, p.y + rand(-8, 8), 1, ['#8cecff', '#c8f8ff']);
    } else if (moving) {
      const w = this.weaponDef();
      const slow = p.attack ? w.speedMult : 1;
      const speed = PLAYER_BASE_STATS.speed * (1 + w.moveBonus) * slow;
      p.x += mv.x * speed * dt;
      p.y += mv.y * speed * dt;
      if (!p.attack) p.facing = mv.x !== 0 ? Math.sign(mv.x) : p.facing;
    }
    // Knockback from hits
    if (Math.abs(p.knockVx) + Math.abs(p.knockVy) > 4) {
      p.x += p.knockVx * dt;
      p.y += p.knockVy * dt;
      const decay = Math.exp(-8 * dt);
      p.knockVx *= decay;
      p.knockVy *= decay;
    }
    this.clampPlayer(p);
    p.moving = moving || p.dashT > 0;

    // Attack inputs
    if (frame.attackPressed) {
      p.attackBuffer = PLAYER_BASE_STATS.attackBuffer;
    }
    if (frame.attackHeld) {
      if (!p.attack || p.attack.t >= p.attack.swingTime) p.attackBuffer = Math.max(p.attackBuffer, 0.12);
    }
    if (p.attackBuffer > 0) {
      p.attackBuffer = Math.max(0, p.attackBuffer - dt);
      const a = p.attack;
      const canStart = p.dashT <= 0 && (!a || a.t >= a.swingTime + a.recover * 0.32);
      if (canStart) this.startPlayerAttack();
    }
    if (p.attack) {
      const a = p.attack;
      a.t += dt;
      const w = this.weaponDef();
      // Active hit window
      if (a.t <= a.swingTime * 0.78 + 0.02) {
        this.resolveMeleeHits(a, w, p);
      }
      if (a.t >= a.swingTime + a.recover) {
        p.attack = null;
        p.comboExpire = PLAYER_BASE_STATS.comboWindow;
      }
    }
    if (p.comboExpire > 0 && !p.attack) {
      p.comboExpire -= dt;
      if (p.comboExpire <= 0) {
        p.comboExpire = 0;
        p.combo = 0;
      }
    }

    // Snack
    if (frame.snackPressed) this.trySnack();

    // Interact (lift / portal)
    if (frame.interactPressed) {
      if (this.roomId === 'entry' && dist(p.x, p.y, LIFT_PAD.x, LIFT_PAD.y) < 96) {
        this.game.audio.sfx('click');
        this.game.fadeTransition(() => this.game.leaveDungeonToTown('return'), 220);
        return;
      }
      if (this.roomId === 'boss' && this.floor.bossDefeated && dist(p.x, p.y, PORTAL.x, PORTAL.y) < 98) {
        this.game.audio.sfx('descend', { volume: 0.5, pitch: 1.2 });
        this.game.fadeTransition(() => this.game.leaveDungeonToTown('return'), 220);
        return;
      }
    }

    // Door transitions
    this.checkDoorExit();
    void st;
  }

  private inDoor(p: PlayerState, side?: Side): boolean {
    const sides = side ? [side] : SIDES;
    for (const s of sides) {
      const c = DOOR_CENTERS[s];
      if (s === 'east' && p.x >= F.x + F.w - 44 && Math.abs(p.y - c.y) < 58) return true;
      if (s === 'west' && p.x <= F.x + 44 && Math.abs(p.y - c.y) < 58) return true;
      if (s === 'north' && p.y <= F.y + 44 && Math.abs(p.x - c.x) < 58) return true;
      if (s === 'south' && p.y >= F.y + F.h - 44 && Math.abs(p.x - c.x) < 58) return true;
    }
    return false;
  }

  private checkDoorExit(): void {
    const bodies = this.living();
    const p = bodies.find((b) => this.inDoor(b)) ?? this.player;
    if (!this.inDoor(p)) return;
    const conns = this.floor.connections[this.roomId];
    if (!conns || !this.floor.cleared[this.roomId]) return;
    for (const side of SIDES) {
      const neighbor = conns[side];
      if (!neighbor) continue;
      if (!this.inDoor(p, side)) continue;
      {
        const next = neighbor;
        const entry = OP[side];
        this.game.audio.sfx('door', { volume: 0.45 });
        this.game.fadeTransition(() => {
          this.enterRoom(next, entry);
        }, 170);
        return;
      }
    }
  }

  // ── Enemy updates ──────────────────────────────────────────────────────────
  private clampEnemy(e: Enemy): void {
    e.x = clamp(e.x, F.x + 48, F.x + F.w - 48);
    e.y = clamp(e.y, F.y + 46, F.y + F.h - 46);
  }

  private moveEnemyToward(e: Enemy, tx: number, ty: number, speed: number, dt: number, stopDist = 0): void {
    const dx = tx - e.x;
    const dy = ty - e.y;
    const d = Math.hypot(dx, dy);
    if (d <= stopDist || d < 0.001) return;
    const step = Math.min(d - stopDist * 0.95, speed * dt);
    e.x += (dx / d) * step;
    e.y += (dy / d) * step;
  }

  private beginEnemyWindup(e: Enemy): void {
    e.state = 'windup';
    e.charge = 0;
    const tgt = this.nearestLiving(e.x, e.y);
    e.lockAngle = angleTo(e.x, e.y, tgt.x, tgt.y);
    e.angle = e.lockAngle;
    let dur = 0.6;
    switch (e.kind) {
      case 'crab':
        dur = 0.52;
        break;
      case 'puffer':
        dur = 0.62;
        break;
      case 'jelly':
        dur = 0.84;
        break;
      case 'urchin':
        dur = 0.66;
        break;
      case 'eel':
        dur = 0.6;
        break;
      case 'angler':
        dur = 0.78;
        break;
    }
    e.dur = dur;
    e.t = dur;
    if (e.kind === 'jelly') {
      this.addRing(e.x, e.y, 32, 158, 24, dur + 0.03, 0.36, e.dmg, '#d18cff');
    }
    if (e.kind === 'angler') this.fx.ring(e.x, e.y - 6, '#ffe08a', 8, 34, 0.35, 3);
  }

  private executeEnemyAttack(e: Enemy): void {
    const p = this.player;
    switch (e.kind) {
      case 'crab': {
        e.state = 'lunge';
        e.t = 0.24;
        e.dur = 0.24;
        e.lungeDx = Math.cos(e.lockAngle);
        e.lungeDy = Math.sin(e.lockAngle);
        e.lungeSpeed = 480;
        e.lungeHit = false;
        this.game.audio.sfx('attack1', { volume: 0.28, pitch: 0.8 });
        break;
      }
      case 'urchin': {
        e.state = 'lunge';
        e.t = 0.72;
        e.dur = 0.72;
        e.lungeDx = Math.cos(e.lockAngle);
        e.lungeDy = Math.sin(e.lockAngle);
        e.lungeSpeed = 470;
        e.lungeHit = false;
        this.game.audio.sfx('dash', { volume: 0.26, pitch: 0.7 });
        break;
      }
      case 'eel': {
        e.state = 'lunge';
        e.t = 0.42;
        e.dur = 0.42;
        e.lungeDx = Math.cos(e.lockAngle);
        e.lungeDy = Math.sin(e.lockAngle);
        e.lungeSpeed = 680;
        e.lungeHit = false;
        e.angle = e.lockAngle;
        this.game.audio.sfx('dash', { volume: 0.3, pitch: 0.8 });
        break;
      }
      case 'puffer': {
        const count = this.depth.id >= 3 ? 5 : 3;
        const spread = deg(count === 5 ? 34 : 24);
        const speed = 235 + this.depth.id * 12;
        this.fireFan(e.x, e.y, e.lockAngle, count, spread, speed, 9, e.dmg, 'orb', '#ffb07a', { life: 2.8 });
        this.game.audio.sfx('power_bubble', { volume: 0.28, pitch: 1.4 });
        e.state = 'recover';
        e.t = RECOVER_TIMES.puffer;
        e.dur = RECOVER_TIMES.puffer;
        e.inflate = 0.25;
        e.recoverCd = ENEMY_BASE.puffer.recoverCd;
        break;
      }
      case 'angler': {
        const count = this.depth.id >= 4 ? 3 : 2;
        for (let i = 0; i < count; i++) {
          const a = e.lockAngle + (i - (count - 1) / 2) * 0.42;
          this.spawnProjectile({ x: e.x + Math.cos(e.lockAngle) * 28, y: e.y + Math.sin(e.lockAngle) * 28, angle: a, speed: 150, r: 11, dmg: e.dmg, owner: 'enemy', kind: 'ink', color: '#d6a8ff', life: 4.3, homing: 1.1 });
        }
        this.fx.ring(e.x, e.y, '#ffe08a', 12, 46, 0.35, 4);
        this.game.audio.sfx('power_bloom', { volume: 0.28, pitch: 1.35 });
        e.state = 'recover';
        e.t = RECOVER_TIMES.angler;
        e.dur = RECOVER_TIMES.angler;
        e.recoverCd = ENEMY_BASE.angler.recoverCd;
        e.mouth = 0.9;
        break;
      }
      case 'jelly': {
        e.state = 'recover';
        e.t = RECOVER_TIMES.jelly;
        e.dur = RECOVER_TIMES.jelly;
        e.recoverCd = ENEMY_BASE.jelly.recoverCd;
        this.game.audio.sfx('power_urchin', { volume: 0.22, pitch: 0.75 });
        break;
      }
    }
    void p;
  }

  private updateEnemy(e: Enemy, dt: number): void {
    const p = this.nearestLiving(e.x, e.y);
    e.flash = Math.max(0, e.flash - dt);
    // Knockback impulse
    if (Math.abs(e.kx) + Math.abs(e.ky) > 3) {
      e.x += e.kx * dt;
      e.y += e.ky * dt;
      const decay = Math.exp(-9 * dt);
      e.kx *= decay;
      e.ky *= decay;
    }
    if (e.dead) {
      e.dieT -= dt;
      return;
    }
    if (e.state === 'spawn') {
      e.t -= dt;
      if (e.t <= 0) {
        e.state = 'active';
        e.cd = rand(0.45, 1.05);
      }
      return;
    }
    if (e.stunT > 0) {
      e.stunT -= dt;
      this.clampEnemy(e);
      return;
    }
    const toPlayer = angleTo(e.x, e.y, p.x, p.y);
    const dPlayer = dist(e.x, e.y, p.x, p.y);

    if (e.state === 'recover') {
      e.t -= dt;
      e.charge = Math.max(0, e.charge - dt * 2.2);
      e.inflate = Math.max(0, e.inflate - dt * 2);
      e.mouth = Math.max(0.2, e.mouth - dt * 1.4);
      if (e.kind === 'urchin') e.roll *= Math.exp(-3 * dt);
      if (e.t <= 0) {
        e.state = 'active';
        e.cd = e.recoverCd;
        e.charge = 0;
        e.inflate = 0;
      }
      this.clampEnemy(e);
      return;
    }

    if (e.state === 'windup') {
      e.t -= dt;
      e.charge = clamp(1 - e.t / Math.max(0.01, e.dur), 0, 1);
      if (e.t > e.dur * 0.34) {
        e.lockAngle = toPlayer;
        if (e.kind === 'eel') e.angle = toPlayer;
      }
      if (e.kind === 'puffer') e.inflate = e.charge;
      if (e.kind === 'angler') e.mouth = 0.3 + e.charge * 0.6;
      if (e.kind === 'urchin') e.roll += dt * (4 + e.charge * 8);
      if (e.t <= 0) this.executeEnemyAttack(e);
      this.clampEnemy(e);
      return;
    }

    if (e.state === 'lunge') {
      e.t -= dt;
      const step = e.lungeSpeed * dt;
      const nx = e.x + e.lungeDx * step;
      const ny = e.y + e.lungeDy * step;
      const bx = clamp(nx, F.x + 44, F.x + F.w - 44);
      const by = clamp(ny, F.y + 44, F.y + F.h - 44);
      const hitWall = Math.abs(bx - nx) > 0.5 || Math.abs(by - ny) > 0.5;
      e.x = bx;
      e.y = by;
      if (e.kind === 'urchin') e.roll += dt * 16;
      if (e.kind === 'eel') e.angle = e.lockAngle;
      if (!e.lungeHit) {
        let any = false;
        for (const b of this.living()) {
          if (dist(e.x, e.y, b.x, b.y) < e.r + 18) {
            any = true;
            this.damageBody(b, e.dmg, e.x - e.lungeDx * 24, e.y - e.lungeDy * 24);
          }
        }
        if (any) e.lungeHit = true;
      }
      if (hitWall) {
        if (e.kind === 'urchin') {
          this.addShake(3);
          this.fx.burst(e.x - e.lungeDx * e.r, e.y - e.lungeDy * e.r, { count: 8, colors: ['#c8a8ff', '#ffd0f0', '#fff7d6'], kind: 'spark', speed: [80, 220], size: [2, 4], life: [0.25, 0.5], gravity: 160 });
          e.t = 0;
        } else {
          e.t = 0;
        }
      }
      if (e.t <= 0) {
        e.state = 'recover';
        e.t = RECOVER_TIMES[e.kind];
        e.dur = e.t;
        e.recoverCd = ENEMY_BASE[e.kind].recoverCd;
        e.charge = 0;
      }
      return;
    }

    // active
    e.cd -= dt;
    e.charge = Math.max(0, e.charge - dt * 2);
    if (e.kind === 'crab') {
      if (dPlayer > 118) this.moveEnemyToward(e, p.x, p.y, e.speed, dt, 108);
      if (e.cd <= 0 && dPlayer < 210) this.beginEnemyWindup(e);
    } else if (e.kind === 'puffer') {
      if (dPlayer < 190) this.moveEnemyToward(e, p.x, p.y, -e.speed, dt, 150);
      else if (dPlayer > 370) this.moveEnemyToward(e, p.x, p.y, e.speed, dt, 340);
      if (e.cd <= 0 && dPlayer < 580) this.beginEnemyWindup(e);
    } else if (e.kind === 'jelly') {
      if (dPlayer > 170) this.moveEnemyToward(e, p.x, p.y, e.speed, dt, 150);
      else if (dPlayer < 110) this.moveEnemyToward(e, p.x, p.y, -e.speed * 0.5, dt, 100);
      if (e.cd <= 0 && dPlayer < 560) this.beginEnemyWindup(e);
    } else if (e.kind === 'urchin') {
      if (dPlayer > 210) this.moveEnemyToward(e, p.x, p.y, 68, dt, 200);
      else e.roll += dt * 1.2;
      if (e.cd <= 0) this.beginEnemyWindup(e);
    } else if (e.kind === 'eel') {
      if (dPlayer > 290) this.moveEnemyToward(e, p.x, p.y, e.speed, dt, 270);
      else if (dPlayer < 170) this.moveEnemyToward(e, p.x, p.y, -e.speed * 0.6, dt, 150);
      e.angle = rotateToward(e.angle, angleTo(e.x, e.y, p.x, p.y), 5 * dt);
      if (e.cd <= 0 && dPlayer < 560) this.beginEnemyWindup(e);
    } else if (e.kind === 'angler') {
      if (dPlayer < 260) this.moveEnemyToward(e, p.x, p.y, -e.speed, dt, 230);
      else if (dPlayer > 450) this.moveEnemyToward(e, p.x, p.y, e.speed, dt, 430);
      if (e.cd <= 0 && dPlayer < 640) this.beginEnemyWindup(e);
    }
    this.clampEnemy(e);
  }

  private removeDeadEnemies(_dt: number): void {
    this.enemies = this.enemies.filter((e) => !e.dead || e.dieT > 0);
  }

  // ── Boss AI ────────────────────────────────────────────────────────────────
  private pickBossPattern(b: BossState): BossPattern {
    const info = BOSS_BASE[b.kind];
    if (b.phase === 1 && !b.usedP2New) {
      b.usedP2New = true;
      return info.p2new;
    }
    const pool: BossPattern[] = b.phase === 1 ? [...info.p1, info.p2new] : [...info.p1];
    const filtered = pool.filter((pt) => pt !== b.lastPattern);
    const arr = filtered.length > 0 ? filtered : pool;
    return arr[randInt(0, arr.length - 1)];
  }

  private get bossPlayerDir(): number {
    const b = this.boss!;
    const p = this.nearestLiving(b.x, b.y);
    return angleTo(b.x, b.y, p.x, p.y);
  }

  private beginBossPattern(b: BossState): void {
    const p = this.nearestLiving(b.x, b.y);
    const pattern = this.pickBossPattern(b);
    b.pattern = pattern;
    b.payload = {};
    b.state = 'windup';
    b.charge = 0;
    b.jaw = pattern === 'lureVolley' || pattern === 'jawSnap' ? 0.4 : b.jaw;
    b.lockX = p.x;
    b.lockY = p.y;
    b.lockAngle = angleTo(b.x, b.y, p.x, p.y);
    b.facing = p.x >= b.x ? 1 : -1;
    b.lane = null;
    const p2 = b.phase >= 1;
    const color = BOSS_BASE[b.kind].color;
    const dirToPlayer = angleTo(b.x, b.y, p.x, p.y);
    const ux = Math.cos(dirToPlayer);
    const uy = Math.sin(dirToPlayer);
    // perpendicular
    const px = -uy;
    const py = ux;
    let T = 0.6;

    switch (pattern) {
      case 'clawSweep':
        T = 0.62;
        break;
      case 'bubbleFan':
        T = 0.5;
        break;
      case 'shellSlam': {
        T = 0.72;
        this.addBlast(b.lockX, b.lockY, 122, T + 0.06, Math.round(b.dmg * 1.8), color);
        break;
      }
      case 'shellRoll':
        T = 0.55;
        break;
      case 'pufferFan':
        T = 0.55;
        break;
      case 'furnaceVents': {
        T = 0.8;
        const pts: [number, number][] = [
          [b.lockX, b.lockY],
          [b.lockX + px * 160, b.lockY + py * 160],
          [b.lockX - px * 160, b.lockY - py * 160],
        ];
        if (p2) pts.push([b.lockX - ux * 170, b.lockY - uy * 170]);
        for (const [x, y] of pts) {
          this.addBlast(x, y, 86, T + 0.06, Math.round(b.dmg * 1.45), color, p2 ? 2.0 : 0, p2 ? Math.round(b.dmg * 0.7) : 0, 64);
        }
        break;
      }
      case 'coalRoll':
        T = 0.6;
        break;
      case 'overheatNova': {
        T = 0.9;
        this.addRing(b.x, b.y, 48, 242, 26, T + 0.04, 0.55, Math.round(b.dmg * 1.85), '#ffb04d');
        break;
      }
      case 'lureVolley':
        T = 0.72;
        break;
      case 'jawSnap':
        T = 0.55;
        break;
      case 'glowMines': {
        T = 0.72;
        const pts: [number, number][] = [
          [b.lockX, b.lockY],
          [b.lockX + px * 142, b.lockY + py * 142],
          [b.lockX - px * 142, b.lockY - py * 142],
        ];
        if (p2) pts.push([b.lockX - ux * 165, b.lockY - uy * 165]);
        for (const [x, y] of pts) {
          this.addBlast(x, y, 62, T + 0.06, Math.round(b.dmg * 1.3), color, p2 ? 1.8 : 0, p2 ? Math.round(b.dmg * 0.5) : 0, 52);
        }
        break;
      }
      case 'abyssSweep': {
        T = 0.9;
        b.payload.sweepBase = b.lockAngle;
        b.payload.sweepRate = (Math.random() < 0.5 ? 1 : -1) * 2.55;
        break;
      }
      case 'starFan':
        T = 0.65;
        break;
      case 'constellation': {
        T = 0.78;
        const pts: [number, number][] = [
          [b.lockX, b.lockY],
          [b.lockX + px * 156, b.lockY + py * 156],
          [b.lockX - px * 156, b.lockY - py * 156],
        ];
        if (p2) pts.push([b.lockX - ux * 168, b.lockY - uy * 168]);
        for (const [x, y] of pts) {
          this.addBlast(x, y, 80, T + 0.06, Math.round(b.dmg * 1.35), color, p2 ? 1.5 : 0, p2 ? Math.round(b.dmg * 0.5) : 0, 58);
        }
        break;
      }
      case 'diveLine':
        T = 0.55;
        break;
      case 'crownNova':
        T = 1.0;
        break;
    }
    b.dur = T;
    b.t = T;
    void p2;
  }

  private bossDashMove(b: BossState, dx: number, dy: number, speed: number, dt: number, dmg: number, pl: BossPayload): void {
    b.x += dx * speed * dt;
    b.y += dy * speed * dt;
    // clamp with stop at walls
    const nx = clamp(b.x, BOSS_BOUNDS.left, BOSS_BOUNDS.right);
    const ny = clamp(b.y, BOSS_BOUNDS.top, BOSS_BOUNDS.bottom);
    const hitWall = Math.abs(nx - b.x) > 0.5 || Math.abs(ny - b.y) > 0.5;
    b.x = nx;
    b.y = ny;
    if (hitWall) {
      // End the dash stage abruptly (player-safe wall bump)
      if (pl.stage !== undefined) pl.stageT = 999;
      else b.t = Math.min(b.t, 0.05);
      this.addShake(4);
    }
    if (!pl.dashHit) {
      let any = false;
      for (const hero of this.living()) {
        if (dist(b.x, b.y, hero.x, hero.y) < b.r + 18) {
          any = true;
          this.damageBody(hero, dmg, b.x - dx * 30, b.y - dy * 30);
        }
      }
      if (any) pl.dashHit = true;
    }
  }

  private bossClawHit(b: BossState, color: string, dmgMult: number, strong: boolean): void {
    const p = this.player;
    const range = 172;
    const arc = deg(166);
    this.bossSlashes.push({ x: b.x, y: b.y, dir: b.lockAngle, range: 166, arc: 160, age: 0, life: 0.36, color });
    for (const hero of this.living()) {
      const a = angleTo(b.x, b.y, hero.x, hero.y);
      if (dist(b.x, b.y, hero.x, hero.y) < range + 14 && Math.abs(angleDiff(b.lockAngle, a)) <= arc / 2 + 0.06) {
        this.damageBody(hero, Math.round(b.dmg * dmgMult), b.x, b.y, { knock: 360 });
      }
    }
    this.addShake(6);
    this.hitstop = Math.max(this.hitstop, strong ? 0.05 : 0.03);
    this.game.audio.sfx('heavy', { volume: 0.6, pitch: 0.8 });
  }

  private executeBossPattern(b: BossState): void {
    const p = this.player;
    const p2 = b.phase >= 1;
    const info = BOSS_BASE[b.kind];
    const color = info.color;
    b.state = 'attack';
    b.charge = 1;
    b.lane = null;
    const prevSweepRate = b.payload.sweepRate;
    const pl: BossPayload = {};
    b.payload = pl;
    pl.elapsed = 0;
    let A = 0.24;
    const pat = b.pattern;

    switch (pat) {
      case 'clawSweep': {
        A = p2 ? 0.74 : 0.26;
        b.lockAngle = angleTo(b.x, b.y, p.x, p.y);
        b.facing = p.x >= b.x ? 1 : -1;
        this.bossClawHit(b, color, 1.65, false);
        break;
      }
      case 'bubbleFan': {
        A = 0.24;
        const count = p2 ? 5 : 3;
        const spread = deg(p2 ? 44 : 26);
        this.fireFan(b.x, b.y, b.lockAngle, count, spread, p2 ? 330 : 300, 11, Math.round(b.dmg * 1.05), 'orb', color, { forward: 36, life: 3.0 });
        this.game.audio.sfx('power_bubble', { volume: 0.4, pitch: 0.7 });
        break;
      }
      case 'shellSlam': {
        A = 0.26;
        this.fx.ring(b.lockX, b.lockY, color, 24, 136, 0.45, 8);
        this.fx.stars(b.lockX, b.lockY, 12, [color, '#fff7d6', '#ffb4a8'], 230);
        this.addShake(9);
        this.game.audio.sfx('heavy', { volume: 0.6, pitch: 0.62 });
        if (p2) {
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * TAU + 0.25;
            this.spawnProjectile({ x: b.lockX + Math.cos(a) * 26, y: b.lockY + Math.sin(a) * 26, angle: a, speed: 215, r: 9, dmg: Math.round(b.dmg * 0.85), owner: 'enemy', kind: 'orb', color, life: 2.0 });
          }
        }
        break;
      }
      case 'shellRoll': {
        A = 0.62;
        pl.dx = Math.cos(b.lockAngle);
        pl.dy = Math.sin(b.lockAngle);
        pl.speed = 560;
        pl.dashHit = false;
        pl.dashDmg = Math.round(b.dmg * 1.8);
        this.game.audio.sfx('dash', { volume: 0.45, pitch: 0.65 });
        break;
      }
      case 'pufferFan': {
        A = p2 ? 0.5 : 0.24;
        if (p2) {
          this.fireFan(b.x, b.y, b.lockAngle, 7, deg(48), 330, 10, Math.round(b.dmg * 1.0), 'ember', color, { forward: 38, life: 2.3 });
          pl.sub = false;
        } else {
          this.fireFan(b.x, b.y, b.lockAngle, 5, deg(38), 300, 10, Math.round(b.dmg * 1.0), 'ember', color, { forward: 38, life: 2.3 });
        }
        this.game.audio.sfx('power_urchin', { volume: 0.4, pitch: 0.72 });
        break;
      }
      case 'furnaceVents': {
        A = 0.28;
        this.addShake(5);
        break;
      }
      case 'coalRoll': {
        A = 0.6;
        pl.dx = Math.cos(b.lockAngle);
        pl.dy = Math.sin(b.lockAngle);
        pl.speed = 560;
        pl.dashHit = false;
        pl.dashDmg = Math.round(b.dmg * 1.8);
        pl.trailT = 0;
        this.game.audio.sfx('dash', { volume: 0.45, pitch: 0.72 });
        break;
      }
      case 'overheatNova': {
        A = 0.6;
        this.addShake(8);
        this.game.audio.sfx('power_flare', { volume: 0.45, pitch: 0.7 });
        break;
      }
      case 'lureVolley': {
        A = p2 ? 0.6 : 0.28;
        const count = p2 ? 7 : 5;
        const spread = deg(p2 ? 48 : 40);
        this.fireFan(b.x, b.y, b.lockAngle, count, spread, p2 ? 232 : 220, 11, Math.round(b.dmg * 1.0), 'orb', color, { forward: 36, life: 2.7 });
        pl.sub = false;
        this.game.audio.sfx('power_urchin', { volume: 0.38, pitch: 0.86 });
        break;
      }
      case 'jawSnap': {
        const dashDur = p2 ? 0.36 : 0.4;
        const dashDur2 = 0.34;
        A = p2 ? dashDur + 0.36 + dashDur2 + 0.03 : dashDur + 0.03;
        pl.stage = 0;
        pl.stageT = 0;
        pl.dashDur = dashDur;
        pl.dashDur2 = dashDur2;
        pl.pauseDur = 0.36;
        pl.dx = Math.cos(b.lockAngle);
        pl.dy = Math.sin(b.lockAngle);
        pl.speed = 660;
        pl.dashHit = false;
        pl.dashDmg = Math.round(b.dmg * 1.45);
        this.game.audio.sfx('dash', { volume: 0.5, pitch: 0.8 });
        break;
      }
      case 'glowMines': {
        A = 0.26;
        this.addShake(4);
        break;
      }
      case 'abyssSweep': {
        A = 2.2;
        pl.sweepBase = b.lockAngle;
        pl.sweepRate = prevSweepRate ?? 2.55;
        // preserve the direction chosen during windup
        break;
      }
      case 'starFan': {
        A = p2 ? 0.55 : 0.24;
        this.fireFan(b.x, b.y, b.lockAngle, p2 ? 7 : 5, deg(p2 ? 48 : 36), 320, 10, Math.round(b.dmg * 1.0), 'star', color, { forward: 36, life: 2.6 });
        pl.sub = false;
        this.game.audio.sfx('power_urchin', { volume: 0.4, pitch: 1.2 });
        break;
      }
      case 'constellation': {
        A = 0.26;
        this.addShake(4);
        break;
      }
      case 'diveLine': {
        const dashDur = p2 ? 0.58 : 0.62;
        const dashDur2 = 0.42;
        A = p2 ? dashDur + 0.36 + dashDur2 + 0.04 : dashDur + 0.04;
        pl.stage = 0;
        pl.stageT = 0;
        pl.dashDur = dashDur;
        pl.dashDur2 = dashDur2;
        pl.pauseDur = 0.36;
        pl.dx = Math.cos(b.lockAngle);
        pl.dy = Math.sin(b.lockAngle);
        pl.speed = 760;
        pl.dashHit = false;
        pl.dashDmg = Math.round(b.dmg * 1.4);
        this.game.audio.sfx('dash', { volume: 0.5, pitch: 0.9 });
        break;
      }
      case 'crownNova': {
        A = 0.78;
        this.fireRadial(b.x, b.y, 12, -Math.PI / 2 + rand(0, 0.4), 200, 11, Math.round(b.dmg * 1.0), 'orb', color, 3.0);
        this.addRing(b.x, b.y, 82, 332, 28, 0.22, 0.5, Math.round(b.dmg * 1.25), color);
        this.addShake(9);
        this.fx.ring(b.x, b.y, color, 30, 190, 0.5, 8);
        this.game.audio.sfx('power_flare', { volume: 0.55, pitch: 0.82 });
        break;
      }
    }
    b.dur = A;
    b.t = A;
    void p;
  }

  private endBossAttack(b: BossState): void {
    const rec = BOSS_RECOVER[b.pattern] * (b.phase >= 1 ? 0.84 : 1);
    b.lastPattern = b.pattern;
    b.state = 'recover';
    b.t = rec;
    b.dur = rec;
    b.charge = 0;
    b.lane = null;
    b.payload = {};
    b.jaw = Math.max(0.3, b.jaw * 0.6);
  }

  private updateBoss(b: BossState, dt: number): void {
    const p = this.player;
    b.flash = Math.max(0, b.flash - dt);
    // soft decay of charge during non-windup states
    if (b.state !== 'windup' && b.state !== 'attack' && b.state !== 'roar') {
      b.charge = Math.max(0, b.charge - dt * 2.4);
    }
    if (b.state === 'dying') {
      b.dyingT -= dt;
      this.fx.bubbles(b.x + rand(-50, 50), b.y + rand(-40, 40), 1, [BOSS_BASE[b.kind].color, '#fff7d6']);
      if (b.dyingT <= 0) this.finishBoss(b);
      return;
    }
    if (b.state === 'intro') {
      b.t -= dt;
      b.facing = p.x >= b.x ? 1 : -1;
      b.invuln = true;
      if (b.t <= 0) {
        b.invuln = false;
        b.state = 'idle';
        b.t = 0.35;
      }
      return;
    }
    if (b.state === 'roar') {
      b.t -= dt;
      b.invuln = true;
      if (Math.random() < 0.4) this.fx.bubbles(b.x + rand(-70, 70), b.y + rand(-50, 50), 1, [BOSS_BASE[b.kind].color, '#fff7d6']);
      if (b.t <= 0) {
        b.invuln = false;
        b.phase = 1;
        b.state = 'idle';
        b.t = 0.35;
        b.charge = 0;
      }
      return;
    }
    if (b.state === 'idle') {
      b.t -= dt;
      b.facing = p.x >= b.x ? 1 : -1;
      // Drift gently toward home
      const dx = ARENA_CENTER.x - b.x;
      const dy = ARENA_CENTER.y - b.y;
      const d = Math.hypot(dx, dy);
      if (d > 30) {
        const step = Math.min(d, b.speed * 0.5 * dt);
        b.x += (dx / d) * step;
        b.y += (dy / d) * step;
      }
      b.x = clamp(b.x, BOSS_BOUNDS.left, BOSS_BOUNDS.right);
      b.y = clamp(b.y, BOSS_BOUNDS.top, BOSS_BOUNDS.bottom);
      if (b.t <= 0) this.beginBossPattern(b);
      return;
    }
    if (b.state === 'windup') {
      b.t -= dt;
      b.charge = clamp(1 - b.t / Math.max(0.01, b.dur), 0, 1);
      b.jaw = 0.3 + b.charge * 0.6;
      if (b.t > b.dur * 0.36) {
        const a = angleTo(b.x, b.y, p.x, p.y);
        b.lockAngle = a;
        b.lockX = p.x;
        b.lockY = p.y;
        b.facing = p.x >= b.x ? 1 : -1;
      }
      if (b.pattern === 'abyssSweep') {
        b.payload.sweepBase = b.lockAngle;
        if (b.payload.sweepRate === undefined) b.payload.sweepRate = (Math.random() < 0.5 ? 1 : -1) * 2.55;
      }
      if (b.t <= 0) this.executeBossPattern(b);
      return;
    }
    if (b.state === 'recover') {
      b.t -= dt;
      if (b.t <= 0) {
        b.state = 'idle';
        b.t = b.phase >= 1 ? 0.26 : 0.38;
        b.charge = 0;
        b.lane = null;
      }
      return;
    }

    // ── state === 'attack' ────────────────────────────────────────────────
    const pat = b.pattern;
    const pl = b.payload;
    pl.elapsed = (pl.elapsed ?? 0) + dt;
    const elapsed = pl.elapsed;
    const p2 = b.phase >= 1;

    switch (pat) {
      case 'clawSweep': {
        if (p2 && !pl.sub && elapsed >= 0.44) {
          pl.sub = true;
          b.lockAngle = angleTo(b.x, b.y, p.x, p.y);
          b.facing = p.x >= b.x ? 1 : -1;
          this.bossClawHit(b, BOSS_BASE[b.kind].color, 1.5, true);
        }
        break;
      }
      case 'shellRoll':
      case 'coalRoll': {
        const dx = pl.dx ?? 0;
        const dy = pl.dy ?? 0;
        this.bossDashMove(b, dx, dy, pl.speed ?? 560, dt, pl.dashDmg ?? Math.round(b.dmg * 1.8), pl);
        if (pat === 'coalRoll' && p2) {
          pl.trailT = (pl.trailT ?? 0) + dt;
          if (pl.trailT >= 0.11) {
            pl.trailT = 0;
            this.addPool(b.x - dx * 20, b.y - dy * 20, 30, 0.02, 1.35, Math.round(b.dmg * 0.6), '#ff8a4d');
          }
        }
        break;
      }
      case 'pufferFan': {
        if (p2 && !pl.sub && elapsed >= 0.3) {
          pl.sub = true;
          this.fireFan(b.x, b.y, b.lockAngle + 0.14, 7, deg(48), 330, 10, Math.round(b.dmg * 1.0), 'ember', BOSS_BASE[b.kind].color, { forward: 38, life: 2.3 });
          this.game.audio.sfx('power_urchin', { volume: 0.35, pitch: 0.82 });
        }
        break;
      }
      case 'lureVolley': {
        if (!pl.sub && elapsed >= 0.3) {
          pl.sub = true;
          const lures = p2 ? 3 : 2;
          for (let i = 0; i < lures; i++) {
            const a = b.lockAngle + (i - (lures - 1) / 2) * 0.52;
            this.spawnProjectile({ x: b.x + Math.cos(b.lockAngle) * 34, y: b.y + Math.sin(b.lockAngle) * 34, angle: a, speed: 150, r: 12, dmg: Math.round(b.dmg * 1.0), owner: 'enemy', kind: 'ink', color: '#ffd76e', life: 3.2, homing: 0.95 });
          }
          this.fx.ring(b.x + Math.cos(b.lockAngle) * 34, b.y + Math.sin(b.lockAngle) * 34, '#ffd76e', 10, 48, 0.3, 4);
        }
        break;
      }
      case 'jawSnap':
      case 'diveLine': {
        const isDive = pat === 'diveLine';
        const stage = pl.stage ?? 0;
        pl.stageT = (pl.stageT ?? 0) + dt;
        if (stage === 0) {
          this.bossDashMove(b, pl.dx ?? 0, pl.dy ?? 0, pl.speed ?? 660, dt, pl.dashDmg ?? 20, pl);
          if ((pl.stageT ?? 0) >= (pl.dashDur ?? 0.4)) {
            if (p2) {
              pl.stage = 1;
              pl.stageT = 0;
              pl.dashHit = false;
              pl.dx = 0;
              pl.dy = 0;
              b.lane = {
                dir: b.lockAngle,
                length: (pl.dashDur2 ?? 0.34) * (pl.speed ?? 660),
                width: isDive ? 148 : 132,
                progress: 0,
                color: BOSS_BASE[b.kind].color,
              };
            } else {
              b.t = 0;
            }
          }
        } else if (stage === 1) {
          const pause = pl.pauseDur ?? 0.36;
          // Track for the first 60% of the pause, then lock
          if ((pl.stageT ?? 0) < pause * 0.62) {
            b.lockAngle = angleTo(b.x, b.y, p.x, p.y);
            b.facing = p.x >= b.x ? 1 : -1;
          }
          if (b.lane) {
            b.lane.dir = b.lockAngle;
            b.lane.progress = clamp((pl.stageT ?? 0) / pause, 0, 1);
          }
          if ((pl.stageT ?? 0) >= pause) {
            pl.stage = 2;
            pl.stageT = 0;
            pl.dx = Math.cos(b.lockAngle);
            pl.dy = Math.sin(b.lockAngle);
            pl.dashHit = false;
            b.lane = null;
            this.game.audio.sfx('dash', { volume: 0.45, pitch: isDive ? 0.95 : 0.82 });
          }
        } else {
          this.bossDashMove(b, pl.dx ?? 0, pl.dy ?? 0, pl.speed ?? 660, dt, pl.dashDmg ?? 20, pl);
          if ((pl.stageT ?? 0) >= (pl.dashDur2 ?? 0.34)) b.t = 0;
        }
        break;
      }
      case 'abyssSweep': {
        // damage handled in updateBossBeams (continuous collision check)
        break;
      }
      case 'starFan': {
        if (p2 && !pl.sub && elapsed >= 0.3) {
          pl.sub = true;
          this.fireFan(b.x, b.y, b.lockAngle + 0.14, 7, deg(48), 330, 10, Math.round(b.dmg * 1.0), 'star', BOSS_BASE[b.kind].color, { forward: 36, life: 2.6 });
          this.game.audio.sfx('power_urchin', { volume: 0.35, pitch: 1.25 });
        }
        break;
      }
      default:
        break;
    }

    // Abyss Sweep continuous beam collision
    if (pat === 'abyssSweep') {
      const rate = pl.sweepRate ?? 2.55;
      const base = pl.sweepBase ?? b.lockAngle;
      const ang = base + rate * elapsed;
      const beamLen = 660;
      for (const off of [0, Math.PI]) {
        const a = ang + off;
        const bx = b.x + Math.cos(a) * beamLen;
        const by = b.y + Math.sin(a) * beamLen;
        for (const hero of this.living()) {
          const d = pathDistToSegment(hero.x, hero.y, b.x, b.y, bx, by);
          if (d < 35 + 12) this.damageBody(hero, Math.round(b.dmg * 1.1), hero.x - Math.cos(a) * 80, hero.y - Math.sin(a) * 80, { knock: 180 });
        }
      }
    }

    b.t -= dt;
    if (b.t <= 0) this.endBossAttack(b);
  }

  // ── Hazard / projectile / pickup / bloom updates ──────────────────────────
  private updateHazards(dt: number): void {
    const p = this.player;
    const remaining: Hazard[] = [];
    for (const h of this.hazards) {
      h.t += dt;
      if (h.kind === 'blast') {
        if (h.t < h.delay) {
          remaining.push(h);
        } else {
          // Detonate
          this.fx.ring(h.x, h.y, h.color, h.r * 0.25, h.r + 10, 0.4, 7);
          this.fx.ring(h.x, h.y, '#fff7e0', h.r * 0.12, h.r * 0.75, 0.3, 4);
          this.fx.stars(h.x, h.y, 10, [h.color, '#fff7d6', '#ffb4a8'], 200);
          this.addShake(6);
          this.game.audio.sfx('heavy', { volume: 0.38, pitch: 0.7 });
          this.hurtCircle(h.x, h.y, h.r + 4, h.dmg, 230);
          if (h.poolDur && h.poolDur > 0 && h.poolDmg) {
            this.addPool(h.x, h.y, h.poolR ?? h.r * 0.72, 0.08, h.poolDur, h.poolDmg, h.color);
          }
        }
      } else if (h.kind === 'pool') {
        if (h.t < h.delay) {
          remaining.push(h);
        } else if (h.t < h.delay + (h.duration ?? 1.5)) {
          remaining.push(h);
          h.tickT += dt;
          if (h.tickT >= h.tickEvery) {
            h.tickT -= h.tickEvery;
            this.hurtCircle(h.x, h.y, h.r * 0.86, h.dmg, 90);
          }
        }
      } else if (h.kind === 'ring') {
        const expand = h.expandTime ?? 0.36;
        if (h.t < h.delay) {
          remaining.push(h);
        } else if (h.t < h.delay + expand) {
          const prog = (h.t - h.delay) / expand;
          const ease = 1 - (1 - prog) * (1 - prog);
          const curR = lerp(h.r0 ?? 30, h.r, ease);
          {
            const thickness = (h.thickness ?? 22) / 2 + 12;
            let mask = h.hitSlots ?? 0;
            for (const hero of this.living()) {
              const bit = 1 << hero.slot;
              if (mask & bit) continue;
              const d = dist(hero.x, hero.y, h.x, h.y);
              if (Math.abs(d - curR) <= thickness && this.damageBody(hero, h.dmg, h.x, h.y, { knock: 180 })) mask |= bit;
            }
            h.hitSlots = mask;
            h.hit = mask !== 0;
          }
          remaining.push(h);
        }
      }
    }
    this.hazards = remaining;
  }

  private updateProjectiles(dt: number): void {
    const p = this.player;
    const remaining: Projectile[] = [];
    for (const pr of this.projectiles) {
      pr.life -= dt;
      if (pr.life <= 0) continue;
      if (pr.homing && pr.homing > 0) {
        let hasTarget = false;
        let tx = p.x;
        let ty = p.y;
        if (pr.owner === 'enemy') {
          hasTarget = true;
        } else {
          // Player-owned homing (Urchin Volley, Lumen's sparks) seeks the nearest un-hit foe.
          let bestD = 520;
          for (const e of this.enemies) {
            if (e.dead || e.state === 'spawn' || pr.hit.has(`e${e.id}`)) continue;
            const d = dist(pr.x, pr.y, e.x, e.y);
            if (d < bestD) {
              bestD = d;
              tx = e.x;
              ty = e.y;
              hasTarget = true;
            }
          }
          const b = this.boss;
          if (b && !b.invuln && b.state !== 'dying' && b.state !== 'roar' && !pr.hit.has('boss')) {
            const d = dist(pr.x, pr.y, b.x, b.y);
            if (d < bestD) {
              bestD = d;
              tx = b.x;
              ty = b.y;
              hasTarget = true;
            }
          }
        }
        if (hasTarget) {
          const cur = Math.atan2(pr.vy, pr.vx);
          const want = Math.atan2(ty - pr.y, tx - pr.x);
          const na = rotateToward(cur, want, pr.homing * dt);
          const sp = Math.hypot(pr.vx, pr.vy);
          pr.vx = Math.cos(na) * sp;
          pr.vy = Math.sin(na) * sp;
          pr.angle = na;
        }
      } else {
        pr.angle = Math.atan2(pr.vy, pr.vx);
      }
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      // Bounds
      if (pr.x < F.x - 18 || pr.x > F.x + F.w + 18 || pr.y < F.y - 18 || pr.y > F.y + F.h + 18) continue;
      if (pr.life <= 0) continue;

      if (pr.owner === 'player') {
        // Player projectiles hit enemies & boss
        for (const e of this.enemies) {
          if (e.dead || e.state === 'spawn') continue;
          const key = `e${e.id}`;
          if (pr.hit.has(key)) continue;
          if (dist(pr.x, pr.y, e.x, e.y) < pr.r + e.r) {
            pr.hit.add(key);
            const dir = pr.angle;
            const isThirdWave = pr.kind === 'wave' || pr.kind === 'lance';
            this.damageEnemy(e, pr.dmg, { dir, knockback: 190, strong: pr.kind !== 'bubble', stun: pr.kind === 'lance' ? 0.25 : 0 });
            void isThirdWave;
            if (pr.pierce > 0) pr.pierce -= 1;
            else pr.life = -1;
            if (pr.life < 0) break;
          }
        }
        if (pr.life > 0) {
          const b = this.boss;
          if (b && !b.invuln && b.state !== 'dying' && b.state !== 'roar' && !pr.hit.has('boss')) {
            if (dist(pr.x, pr.y, b.x, b.y) < pr.r + b.r) {
              pr.hit.add('boss');
              this.damageBoss(pr.dmg, { strong: pr.kind === 'wave' || pr.kind === 'lance' });
              if (pr.pierce > 0) pr.pierce -= 1;
              else pr.life = -1;
            }
          }
        }
        if (pr.life > 0) remaining.push(pr);
      } else {
        // Enemy projectiles hit player and allies
        let removed = false;
        for (const hero of this.living()) {
          if (dist(pr.x, pr.y, hero.x, hero.y) < pr.r + 14) {
            this.damageBody(hero, pr.dmg, pr.x - pr.vx * 0.05, pr.y - pr.vy * 0.05);
            removed = true;
            break;
          }
        }
        if (!removed) {
          for (const a of this.allies) {
            if (a.down) continue;
            if (dist(pr.x, pr.y, a.x, a.y) < pr.r + 17) {
              a.hp -= Math.max(1, Math.round(pr.dmg * 0.85));
              a.flash = 0.2;
              this.fx.burst(a.x, a.y - 12, { count: 4, colors: ['#ffcfc8', '#fff3c4'], kind: 'spark', speed: [70, 160], size: [2, 3], life: [0.2, 0.4], gravity: 160 });
              if (a.hp <= 0) {
                a.hp = 0;
                a.down = true;
                a.downT = 12;
                a.swingT = 0;
                a.swingTarget = null;
                this.fx.text(a.x, a.y - 48, 'Taking a breather…', '#ffe08a', 17);
              }
              removed = true;
              break;
            }
          }
        }
        if (!removed) remaining.push(pr);
      }
    }
    this.projectiles = remaining;
  }

  private updatePickups(dt: number): void {
    for (const pk of this.pickups) {
      if (pk.taken) continue;
      const p = this.nearestLiving(pk.x, pk.y);
      pk.age += dt;
      pk.x += pk.vx * dt;
      pk.y += pk.vy * dt;
      pk.vx *= Math.exp(-5.5 * dt);
      pk.vy *= Math.exp(-5.5 * dt);
      pk.x = clamp(pk.x, F.x + 30, F.x + F.w - 30);
      pk.y = clamp(pk.y, F.y + 30, F.y + F.h - 30);
      const d = dist(pk.x, pk.y, p.x, p.y);
      if (pk.age > 0.3 && d < 170) {
        const pull = (1 - d / 170) * 560 + 120;
        pk.x += ((p.x - pk.x) / Math.max(1, d)) * pull * dt;
        pk.y += ((p.y - pk.y) / Math.max(1, d)) * pull * dt;
      }
      if (pk.age > 0.25 && d < 30) {
        pk.taken = true;
        this.collectPickup(pk, p);
      }
    }
    this.pickups = this.pickups.filter((pk) => !pk.taken);
  }

  private collectPickup(pk: Pickup, who: PlayerState = this.player): void {
    const st = this.game.state;
    if (pk.kind === 'pearl') {
      st.resources.pearl += pk.value;
      this.fx.text(pk.x, pk.y - 26, `+${pk.value} Glowpearl`, '#ffe38a', 21);
      this.fx.stars(pk.x, pk.y, 5, ['#ffe08a', '#fff7d6'], 100);
      this.game.audio.sfx('pearl', { volume: 0.42, pitch: rand(0.98, 1.12) });
    } else if (pk.kind === 'berry') {
      st.resources.berry += pk.value;
      this.fx.text(pk.x, pk.y - 26, `+${pk.value} Sunberry`, '#ffcf6e', 21);
      this.fx.stars(pk.x, pk.y, 5, ['#ffbe4d', '#fff3c4'], 100);
      this.game.audio.sfx('pickup', { volume: 0.42, pitch: 1.08 });
    } else {
      this.healBody(who, pk.value);
      this.game.audio.sfx('heal', { volume: 0.4, pitch: 1.12 });
    }
    this.markDirty();
    this.game.ui.updateResources();
  }

  private updateBlooms(dt: number): void {
    const bList = this.blooms;
    for (const bl of bList) {
      bl.t += dt;
      // Pull enemies during the inhale window
      if (bl.t > 0.28 && bl.t < 1.02) {
        const pullR = 200;
        const pullSp = 175 * dt;
        for (const e of this.enemies) {
          if (e.dead || e.state === 'spawn') continue;
          const dx = bl.x - e.x;
          const dy = bl.y - e.y;
          const d = Math.hypot(dx, dy);
          if (d > 14 && d < pullR) {
            const k = (1 - d / pullR) * 0.7 + 0.3;
            e.x += (dx / d) * pullSp * k;
            e.y += (dy / d) * pullSp * k;
            this.clampEnemy(e);
          }
        }
        const b = this.boss;
        if (b && b.state !== 'dying' && b.state !== 'roar') {
          const dx = bl.x - b.x;
          const dy = bl.y - b.y;
          const d = Math.hypot(dx, dy);
          if (d > 30) {
            const k = Math.min(1, (34 * dt) / d);
            b.x = clamp(b.x + dx * k, BOSS_BOUNDS.left, BOSS_BOUNDS.right);
            b.y = clamp(b.y + dy * k, BOSS_BOUNDS.top, BOSS_BOUNDS.bottom);
          }
        }
      }
      if (!bl.burst && bl.t >= 1.1) {
        bl.burst = true;
        const radius = 205;
        this.fx.ring(bl.x, bl.y, '#c0a4ff', 24, radius + 16, 0.5, 9);
        this.fx.ring(bl.x, bl.y, '#fff3d6', 14, radius * 0.7, 0.35, 5);
        this.fx.stars(bl.x, bl.y, 16, ['#c0a4ff', '#ffd76e', '#fff7d6', '#7fe9ff'], 280);
        this.fx.bubbles(bl.x, bl.y, 10, ['#c0a4ff', '#7fe9ff']);
        this.addShake(9);
        this.hitstop = Math.max(this.hitstop, 0.055);
        this.game.audio.sfx('bloom_burst', { volume: 0.65 });
        for (const e of this.enemies) {
          if (e.dead || e.state === 'spawn') continue;
          if (dist(e.x, e.y, bl.x, bl.y) <= radius + e.r) {
            this.damageEnemy(e, bl.damage, { dir: angleTo(bl.x, bl.y, e.x, e.y), knockback: 220, strong: true });
          }
        }
        const b = this.boss;
        if (b && !b.invuln && b.state !== 'dying' && b.state !== 'roar' && dist(b.x, b.y, bl.x, bl.y) <= radius + b.r) {
          this.damageBoss(bl.damage, { strong: true });
        }
      }
    }
    this.blooms = bList.filter((bl) => bl.t < 1.7);
  }

  // ── Allies ─────────────────────────────────────────────────────────────────
  private aliveTargets(): (Enemy | BossState)[] {
    const list: (Enemy | BossState)[] = [];
    for (const e of this.enemies) if (!e.dead && e.state !== 'spawn') list.push(e);
    if (this.boss && this.boss.state !== 'dying' && !this.boss.invuln) list.push(this.boss);
    return list;
  }

  private updateAllies(dt: number): void {
    const p = this.player;
    for (let idx = 0; idx < this.allies.length; idx++) {
      const a = this.allies[idx];
      a.flash = Math.max(0, a.flash - dt);
      a.cd = Math.max(0, a.cd - dt);
      if (a.down) {
        a.downT -= dt;
        a.moving = false;
        if (a.downT <= 0) {
          a.down = false;
          a.hp = Math.max(1, Math.round(a.maxHp * 0.45));
          this.fx.stars(a.x, a.y - 12, 8, ['#8be08a', '#fff3c4'], 130);
          this.fx.text(a.x, a.y - 46, `${a.name} is back!`, '#b6ffbf', 18);
          this.game.audio.sfx('heal', { volume: 0.35, pitch: 1.2 });
        }
        continue;
      }
      // Targets
      let target: Enemy | BossState | null = null;
      let bestD = 470;
      for (const t of this.aliveTargets()) {
        const isBoss = t === this.boss;
        if (isBoss && (t as BossState).state === 'roar') continue;
        const d = dist(a.x, a.y, t.x, t.y);
        const dToPlayer = dist(t.x, t.y, p.x, p.y);
        if (d < bestD && dToPlayer < 620) {
          bestD = d;
          target = t;
        }
      }
      // Melee swing progress
      if (a.swingT > 0) {
        a.swingT -= dt;
        const t = a.swingTarget;
        if (!a.hitDone && a.swingT <= 0.12) {
          a.hitDone = true;
          if (t === 'boss' && this.boss && !this.boss.invuln && this.boss.state !== 'dying') {
            if (dist(a.x, a.y, this.boss.x, this.boss.y) < this.boss.r + 96) this.damageBoss(a.dmg, { strong: a.species === 'bunny' });
          } else if (t && t !== 'boss') {
            if (!t.dead && dist(a.x, a.y, t.x, t.y) < t.r + 96) this.damageEnemy(t, a.dmg, { dir: atan2Safe(a.x, a.y, t.x, t.y), knockback: 130 });
          }
        }
      }
      const moveClamp = (): void => {
        a.x = clamp(a.x, FLOOR_INNER.left, FLOOR_INNER.right);
        a.y = clamp(a.y, FLOOR_INNER.top, FLOOR_INNER.bottom);
      };
      if (target) {
        const t = target;
        const d = dist(a.x, a.y, t.x, t.y);
        const pad = (t as Enemy).r ?? 60;
        if (a.melee) {
          const desired = pad + 58;
          if (d > desired + 6) {
            const sp = 275 * dt;
            a.x += ((t.x - a.x) / d) * sp;
            a.y += ((t.y - a.y) / d) * sp;
            a.moving = true;
          } else {
            a.moving = false;
          }
          a.facing = t.x >= a.x ? 1 : -1;
          if (a.swingT <= 0 && a.cd <= 0 && d <= desired + 26) {
            a.cd = a.cdMax;
            a.swingT = 0.28;
            a.hitDone = false;
            a.swingTarget = t === this.boss ? 'boss' : (t as Enemy);
            this.fx.ring(a.x + (t.x >= a.x ? 26 : -26), a.y - 4, a.species === 'bunny' ? '#ffe08a' : '#8cecff', 8, 44, 0.22, 3);
            this.game.audio.sfx(a.species === 'bunny' ? 'attack1' : 'attack2', { volume: 0.22, pitch: 1.25 });
          }
        } else {
          const lo = 160;
          const hi = Math.min(a.range, 300);
          if (d < lo) {
            const sp = 190 * dt;
            a.x -= ((t.x - a.x) / Math.max(1, d)) * sp;
            a.y -= ((t.y - a.y) / Math.max(1, d)) * sp;
            a.moving = true;
          } else if (d > hi) {
            const sp = 235 * dt;
            a.x += ((t.x - a.x) / Math.max(1, d)) * sp;
            a.y += ((t.y - a.y) / Math.max(1, d)) * sp;
            a.moving = true;
          } else {
            a.moving = false;
          }
          a.facing = t.x >= a.x ? 1 : -1;
          if (a.cd <= 0 && d <= hi + 30) {
            a.cd = a.cdMax;
            const aim = Math.atan2(t.y - 8 - (a.y - 10), t.x - a.x);
            if (a.species === 'puffer') {
              this.spawnProjectile({ x: a.x + Math.cos(aim) * 18, y: a.y - 12 + Math.sin(aim) * 18, angle: aim, speed: 470, r: 7, dmg: a.dmg, owner: 'player', kind: 'ember', color: '#ffb65c', life: 1.1, pierce: 0 });
            } else {
              this.spawnProjectile({ x: a.x + Math.cos(aim) * 18, y: a.y - 12 + Math.sin(aim) * 18, angle: aim, speed: 380, r: 9, dmg: a.dmg, owner: 'player', kind: 'star', color: '#c0a4ff', life: 1.5, pierce: 0, homing: 2.2 });
            }
            this.game.audio.sfx(a.species === 'puffer' ? 'power_bubble' : 'power_urchin', { volume: 0.2, pitch: 1.45 });
          }
        }
      } else {
        // Follow in formation behind the player
        const offX = -46 - idx * 42;
        const offY = 34 + idx * 26;
        const tx = clamp(p.x + offX, FLOOR_INNER.left + 8, FLOOR_INNER.right - 8);
        const ty = clamp(p.y + offY, FLOOR_INNER.top + 8, FLOOR_INNER.bottom - 8);
        const d = dist(a.x, a.y, tx, ty);
        if (d > 46) {
          const sp = 290 * dt;
          a.x += ((tx - a.x) / d) * Math.min(d, sp);
          a.y += ((ty - a.y) / d) * Math.min(d, sp);
          a.moving = true;
          a.facing = tx >= a.x ? 1 : -1;
        } else {
          a.moving = false;
          if (p.attack) a.facing = p.facing;
        }
      }
      moveClamp();
    }
  }

  // ── Room logic ─────────────────────────────────────────────────────────────
  private clearRoom(): void {
    if (this.floor.cleared[this.roomId]) return;
    this.floor.cleared[this.roomId] = true;
    const st = this.game.state;
    st.stats.roomsCleared += 1;
    this.healPlayer(10);
    // Revive downed allies
    for (const a of this.allies) {
      if (a.down) {
        a.down = false;
        a.downT = 0;
        a.hp = Math.max(a.hp, Math.round(a.maxHp * 0.5));
      } else if (a.hp > 0) {
        a.hp = Math.min(a.maxHp, a.hp + Math.round(a.maxHp * 0.25));
      }
    }
    this.fx.ring(800, 460, '#ffe08a', 30, 240, 0.7, 7);
    this.fx.ring(800, 460, '#bff6ff', 20, 170, 0.5, 4);
    this.fx.stars(800, 460, 16, ['#ffe08a', '#bff6ff', '#fff7d6'], 240);
    this.game.audio.sfx('room_clear', { volume: 0.7 });
    // Loot shower
    if (this.roomId === 'merge') {
      this.spawnPickup('pearl', 760, 460, 1);
      this.spawnPickup('pearl', 840, 460, 1);
      this.spawnPickup('berry', 800, 430, 1);
      this.spawnPickup('heal', 800, 500, 12);
    } else {
      this.spawnPickup('pearl', 800, 460, 1);
      if (Math.random() < 0.65) this.spawnPickup('berry', 840, 480, 1);
    }
    this.game.ui.toast('Room cleared — the doors are unsealed!', 'check', 'good');
    this.pendingWave = false;
    this.dirty = false;
    this.game.save();
  }

  private updateRoomLogic(dt: number): void {
    if (this.roomDef.kind === 'combat' && !this.floor.cleared[this.roomId]) {
      const alive = this.enemies.filter((e) => !e.dead).length;
      if (this.pendingWave) {
        this.waveTimer -= dt;
        if (this.waveTimer <= 0) {
          this.pendingWave = false;
          this.startWave(this.waveIndex);
        }
      } else if (alive === 0) {
        const waves = this.roomDef.waves;
        if (this.waveIndex + 1 < waves.length) {
          this.waveIndex += 1;
          this.pendingWave = true;
          this.waveTimer = 0.85;
          this.fx.ring(800, 460, '#ffb07a', 20, 120, 0.5, 5);
        } else {
          this.clearRoom();
        }
      }
    }
  }

  // ── Main update ────────────────────────────────────────────────────────────
  update(dt: number): void {
    if (this.player.dead) {
      this.fx.update(dt);
      this.shake = Math.max(0, this.shake - dt * 60);
      return;
    }
    this.t += dt;
    this.roomTime += dt;
    this.shake = Math.max(0, this.shake - dt * 60);
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      this.fx.update(dt);
      return;
    }
    const st = this.game.state;
    st.stats.playSeconds += dt;

    this.syncCoop();
    this.reviveDowned(dt);
    // Player
    this.updatePlayer(dt);
    this.updateCoop(dt);
    if (this.player.dead) return;

    // Allies & enemies
    this.updateAllies(dt);
    for (const e of this.enemies) this.updateEnemy(e, dt);
    this.removeDeadEnemies(dt);
    if (this.boss) this.updateBoss(this.boss, dt);

    // World objects
    this.updateHazards(dt);
    this.updateProjectiles(dt);
    this.updateBlooms(dt);
    this.updatePickups(dt);
    for (const sl of this.bossSlashes) sl.age += dt;
    this.bossSlashes = this.bossSlashes.filter((s) => s.age < s.life);
    this.updateRoomLogic(dt);

    this.fx.update(dt);

    // Prompt UI (the UI layer caches by value, so this is cheap and stays correct after modals)
    this.game.ui.setInteractPrompt(this.nearPrompt());

    // Debounced save
    this.saveTimer += dt;
    if (this.dirty && this.saveTimer > 2) {
      this.dirty = false;
      this.saveTimer = 0;
      this.game.save();
    }
  }

  nearPrompt(): InteractPrompt | null {
    if (this.player.dead) return null;
    const p = this.player;
    if (this.roomId === 'entry' && dist(p.x, p.y, LIFT_PAD.x, LIFT_PAD.y) < 96) {
      return { key: 'F', text: 'Return to Haven', sub: 'Ride the Tide Lift back to Lumen Hollow', tone: 'gold' };
    }
    if (this.roomId === 'boss' && this.floor.bossDefeated && dist(p.x, p.y, PORTAL.x, PORTAL.y) < 98) {
      return { key: 'F', text: 'Ride the tide home', sub: 'Return to Lumen Hollow', tone: 'gold' };
    }
    return null;
  }

  // ── Rendering ──────────────────────────────────────────────────────────────
  render(ctx: CanvasRenderingContext2D): void {
    const t = this.t;
    const depth = this.depth;
    ctx.drawImage(this.backdrop, 0, 0);

    const sx = this.shake > 0.2 ? rand(-this.shake, this.shake) * 0.65 : 0;
    const sy = this.shake > 0.2 ? rand(-this.shake, this.shake) * 0.65 : 0;
    ctx.save();
    ctx.translate(sx, sy);

    drawDungeonMotes(ctx, depth, t);

    // Lift pad / portal
    if (this.roomId === 'entry') {
      const nearLift = dist(this.player.x, this.player.y, LIFT_PAD.x, LIFT_PAD.y) < 112;
      drawLiftPadArt(ctx, LIFT_PAD.x, LIFT_PAD.y, t, nearLift);
      drawText(ctx, depth.name.toUpperCase(), 800, 612, { size: 15, color: rgba(CREAM, 0.85), strokeW: 3.5, font: '700' });
    }
    if (this.roomId === 'boss' && this.floor.bossDefeated) {
      drawTidePortalArt(ctx, PORTAL.x, PORTAL.y, t);
    }

    // Doors
    const conns = this.floor.connections[this.roomId] ?? {};
    const cleared = !!this.floor.cleared[this.roomId];
    for (const side of SIDES) {
      const neighbor = conns[side];
      if (!neighbor) continue;
      const open = cleared;
      const c = DOOR_CENTERS[side];
      const near = open && dist(this.player.x, this.player.y, c.x, c.y) < 140;
      drawDoorArt(ctx, side, open, t, depth, { highlight: near, bossGate: neighbor === 'boss' });
    }

    // Under-actor layers
    this.drawHazards(ctx, t);
    this.drawBlooms(ctx, t);
    this.drawPickups(ctx, t);
    this.drawBossTelegraphs(ctx, t);
    this.drawBossBeams(ctx, t);

    // Door labels
    // (drawn after telegraphs so they sit above floor decoration but below actors/FX)

    // Actor render list sorted by ground y
    const items: { y: number; draw: () => void }[] = [];
    for (const e of this.enemies) items.push({ y: e.y + e.r * 0.5, draw: () => this.drawEnemyArt(ctx, e, t) });
    for (const a of this.allies) items.push({ y: a.y, draw: () => this.drawAllyArt(ctx, a, t) });
    items.push({ y: this.player.y + 8, draw: () => this.drawPlayerArt(ctx, t) });
    for (const hero of this.coop) items.push({ y: hero.y + 8, draw: () => this.drawHeroArt(ctx, hero, t) });
    if (this.boss) items.push({ y: this.boss.y + this.boss.r * 0.55, draw: () => this.drawBossArt(ctx, this.boss!, t) });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();

    // Boss slash arcs over actors
    for (const sl of this.bossSlashes) {
      const prog = clamp(sl.age / (sl.life * 0.72), 0, 1);
      const alpha = clamp(1 - sl.age / sl.life, 0, 1) * 0.95;
      drawSlashArc(ctx, sl.x, sl.y, sl.dir, sl.range, sl.arc, prog, alpha, sl.color, true, false, true);
    }

    // Projectiles
    this.drawProjectiles(ctx, t);

    // FX
    this.fx.draw(ctx);
    ctx.restore();

    // Floating door labels (unshaken screen space for readability)
    this.drawDoorLabels(ctx, conns, cleared);
    // Foreground vignette
    drawDungeonForeground(ctx, depth, t);

    // Low-health pulsing vignette
    const hpPct = this.player.hp / Math.max(1, this.player.maxHp);
    if (hpPct < 0.32 && !this.player.dead) {
      const pulse = 0.18 + 0.14 * Math.sin(t * 6.5);
      const g = ctx.createRadialGradient(800, 450, 300, 800, 450, 900);
      g.addColorStop(0, 'rgba(255,80,90,0)');
      g.addColorStop(1, `rgba(255,70,90,${pulse})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 1600, 900);
    }
    if (this.player.hurtFlash > 0) {
      ctx.fillStyle = `rgba(255,90,96,${Math.min(0.28, this.player.hurtFlash * 1.1)})`;
      ctx.fillRect(0, 0, 1600, 900);
    }
  }

  private drawDoorLabels(ctx: CanvasRenderingContext2D, conns: Partial<Record<Side, RoomId>>, cleared: boolean): void {
    if (!cleared) return;
    for (const side of SIDES) {
      const n = conns[side];
      if (!n) continue;
      const c = DOOR_CENTERS[side];
      if (dist(this.player.x, this.player.y, c.x, c.y) < 104) continue;
      const def = this.depth.rooms[n];
      const isBoss = n === 'boss';
      let x = 800;
      let y = 460;
      if (side === 'north') {
        x = 800;
        y = F.y + 66;
      } else if (side === 'south') {
        x = 800;
        y = F.y + F.h - 64;
      } else if (side === 'east') {
        x = F.x + F.w - 78;
        y = 460;
      } else {
        x = F.x + 78;
        y = 460;
      }
      const text = `To ${def.name}`;
      ctx.save();
      ctx.font = '700 15px "Fredoka", "Nunito", sans-serif';
      const w = ctx.measureText(text).width + 30;
      fillRR(ctx, x - w / 2, y - 14, w, 28, 14, 'rgba(5,22,34,0.78)', isBoss ? rgba(GOLD, 0.75) : 'rgba(191,246,255,0.35)', 2);
      drawText(ctx, text, x, y + 1, { size: 15, color: isBoss ? '#ffe6a0' : '#dcf8f4', strokeW: 0, font: '700' });
      ctx.restore();
    }
  }

  private drawEnemyArt(ctx: CanvasRenderingContext2D, e: Enemy, t: number): void {
    // Spawn marker ring
    if (e.state === 'spawn') {
      const prog = 1 - clamp(e.t / e.dur, 0, 1);
      ctx.save();
      ctx.strokeStyle = rgba(e.elite ? '#ffe08a' : '#ffb07a', 0.78);
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 8]);
      ctx.lineDashOffset = -t * 40;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 22 - prog * 10, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    // Lane telegraphs for lunge windups
    if (e.state === 'windup') {
      const prog = e.charge;
      if (e.kind === 'crab') drawLaneTelegraph(ctx, e.x, e.y, e.lockAngle, 108, 60, prog, '#ffab8a', t);
      else if (e.kind === 'urchin') drawLaneTelegraph(ctx, e.x, e.y, e.lockAngle, 338, 62, prog, '#ffab8a', t);
      else if (e.kind === 'eel') drawLaneTelegraph(ctx, e.x, e.y, e.lockAngle, 286, 56, prog, '#ffab8a', t);
      else if (e.kind === 'puffer') {
        const count = this.depth.id >= 3 ? 5 : 3;
        const spread = deg(count === 5 ? 34 : 24);
        this.drawFanTelegraph(ctx, e.x, e.y, e.lockAngle, count, spread, 300, prog, '#ffb07a', t);
      } else if (e.kind === 'angler') {
        const len = 150;
        drawAimLine(ctx, e.x, e.y, e.x + Math.cos(e.lockAngle) * len, e.y + Math.sin(e.lockAngle) * len, prog, '#ffcf8a', t);
        glowCircle(ctx, e.x, e.y - 28, 34 + prog * 16, '#ffe08a', 0.22 + 0.28 * prog);
      }
    }
    const spawn = e.state === 'spawn' ? 1 - clamp(e.t / Math.max(0.01, e.dur), 0, 1) : 1;
    // shadow (for grounders) handled in drawEnemy for most; draw additional soft danger glow for windup
    if (e.state === 'windup') {
      glowCircle(ctx, e.x, e.y, e.r + 34, '#ff9b8a', 0.16 + 0.22 * e.charge);
    }
    let charge = 0;
    if (e.kind === 'jelly') charge = e.state === 'windup' ? e.charge : e.state === 'recover' ? Math.max(0, e.t / 0.9) : 0;
    if (e.kind === 'angler') charge = e.state === 'windup' ? e.charge : 0;
    if (e.kind === 'puffer') charge = 0;
    drawEnemy(ctx, e.kind, e.x, e.y, {
      t,
      angle: e.angle,
      inflate: e.inflate,
      roll: e.roll,
      flash: e.flash,
      charge,
      mouth: e.mouth,
      spawn,
      elite: e.elite,
      alpha: e.dead ? clamp(e.dieT / 0.34, 0, 1) : 1,
    });
    // Stun indicator (little stars)
    if (e.stunT > 0.05) {
      for (let i = 0; i < 3; i++) {
        const a = t * 5 + i * 2.1;
        this.drawStar(ctx, e.x + Math.cos(a) * 22, e.y - e.r - 20 + Math.sin(a * 1.4) * 4, 5, '#ffe08a');
      }
    }
    // HP bar
    if (!e.dead && e.hp < e.maxHp) {
      const w = Math.max(42, e.r * 2.1);
      const yy = e.y - e.r - (e.kind === 'angler' ? 52 : 42);
      fillRR(ctx, e.x - w / 2, yy, w, 8, 4, 'rgba(5,18,28,0.8)', 'rgba(255,244,214,0.35)', 1.5);
      fillRR(ctx, e.x - w / 2 + 2, yy + 2, Math.max(2, (w - 4) * clamp(e.hp / e.maxHp, 0, 1)), 4, 2, e.elite ? '#ffe08a' : '#ff8f84');
    }
  }

  private drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(10,34,48,0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rr = i % 2 === 0 ? r : r * 0.42;
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private placeCoopNear(x: number, y: number): void {
    this.coop.forEach((hero, i) => {
      hero.x = clamp(x + 36 + i * 28, FLOOR_INNER.left, FLOOR_INNER.right);
      hero.y = clamp(y + 18, FLOOR_INNER.top, FLOOR_INNER.bottom);
      hero.attack = null;
      hero.dashT = 0;
      hero.knockVx = 0;
      hero.knockVy = 0;
      if (hero.down) {
        hero.down = false;
        hero.dead = false;
        hero.hp = Math.max(hero.hp, Math.round(hero.maxHp * 0.5));
      }
    });
  }

  private syncCoop(): void {
    const want = this.game.controls.joined().filter((s) => s.slot > 0);
    const keep = new Set(want.map((s) => s.slot));
    this.coop = this.coop.filter((h) => keep.has(h.slot));
    for (const s of want) {
      const existing = this.coop.find((h) => h.slot === s.slot);
      if (existing) {
        existing.padIndex = s.padIndex;
        existing.name = s.name;
        existing.color = s.color;
        existing.species = s.species;
        continue;
      }
      const maxHp = getMaxHp(this.game.state);
      this.coop.push({
        x: clamp(this.player.x + 40 + s.slot * 18, FLOOR_INNER.left, FLOOR_INNER.right),
        y: clamp(this.player.y + 16, FLOOR_INNER.top, FLOOR_INNER.bottom),
        hp: maxHp,
        maxHp,
        facing: 1,
        attack: null,
        attackBuffer: 0,
        combo: 0,
        comboExpire: 0,
        dashT: 0,
        dashCd: 0,
        dashDirX: 0,
        dashDirY: 0,
        dashInvT: 0,
        hurtIframes: 0.4,
        hurtFlash: 0,
        snackCd: 0,
        powerCd: 0,
        powerCdMax: 1,
        castFlash: 0,
        moving: false,
        blinkAt: 1 + s.slot * 0.2,
        knockVx: 0,
        knockVy: 0,
        dead: false,
        slot: s.slot,
        name: s.name,
        color: s.color,
        species: s.species,
        down: false,
        downT: 0,
        aimX: this.player.x + 80,
        aimY: this.player.y,
        padIndex: s.padIndex,
      });
    }
  }

  private reviveDowned(dt: number): void {
    if (this.wiping) return;
    for (const b of this.bodies()) {
      if (!b.down) continue;
      b.downT -= dt;
      if (b.downT <= 0) {
        b.down = false;
        b.dead = false;
        b.hp = Math.max(1, Math.round(b.maxHp * 0.55));
        b.hurtIframes = 0.8;
        this.fx.text(b.x, b.y - 66, 'Back on your fins!', b.color, 18);
        this.game.audio.sfx('heal', { volume: 0.4, pitch: 1.15 });
      }
    }
  }

  private updateCoop(dt: number): void {
    for (const p of this.coop) {
      const frame = this.game.controls.frame(p.slot);
      p.dashCd = Math.max(0, p.dashCd - dt);
      p.dashInvT = Math.max(0, p.dashInvT - dt);
      p.hurtIframes = Math.max(0, p.hurtIframes - dt);
      p.hurtFlash = Math.max(0, p.hurtFlash - dt);
      p.snackCd = Math.max(0, p.snackCd - dt);
      p.powerCd = Math.max(0, p.powerCd - dt);
      p.castFlash = Math.max(0, p.castFlash - dt);
      if (p.dead || p.down) continue;
      const aim = this.aimFor(p, frame);
      p.aimX = aim.x;
      p.aimY = aim.y;
      const mv = { x: frame.moveX, y: frame.moveY };
      if (frame.dashPressed) this.tryPlayerDash(mv, p, aim);
      if (frame.powerPressed && p.powerCd <= 0 && p.dashT <= 0) this.castPower(p, aim);
      if (p.dashT > 0) {
        p.dashT -= dt;
        p.x += p.dashDirX * PLAYER_BASE_STATS.dashSpeed * dt;
        p.y += p.dashDirY * PLAYER_BASE_STATS.dashSpeed * dt;
      } else if (mv.x || mv.y) {
        const w = this.weaponDef();
        const slow = p.attack ? w.speedMult : 1;
        const speed = PLAYER_BASE_STATS.speed * (1 + w.moveBonus) * slow;
        p.x += mv.x * speed * dt;
        p.y += mv.y * speed * dt;
        if (!p.attack && mv.x) p.facing = Math.sign(mv.x);
      }
      if (Math.abs(p.knockVx) + Math.abs(p.knockVy) > 4) {
        p.x += p.knockVx * dt;
        p.y += p.knockVy * dt;
        const decay = Math.exp(-8 * dt);
        p.knockVx *= decay;
        p.knockVy *= decay;
      }
      this.clampPlayer(p);
      p.moving = mv.x !== 0 || mv.y !== 0 || p.dashT > 0;
      if (frame.attackPressed) p.attackBuffer = PLAYER_BASE_STATS.attackBuffer;
      if (frame.attackHeld && (!p.attack || p.attack.t >= p.attack.swingTime)) p.attackBuffer = Math.max(p.attackBuffer, 0.12);
      if (p.attackBuffer > 0) {
        p.attackBuffer = Math.max(0, p.attackBuffer - dt);
        if (p.dashT <= 0 && (!p.attack || p.attack.t >= p.attack.swingTime + p.attack.recover * 0.32)) this.startPlayerAttack(p, aim);
      }
      if (p.attack) {
        p.attack.t += dt;
        if (p.attack.t <= p.attack.swingTime * 0.78 + 0.02) this.resolveMeleeHits(p.attack, this.weaponDef(), p);
        if (p.attack.t >= p.attack.swingTime + p.attack.recover) {
          p.attack = null;
          p.comboExpire = PLAYER_BASE_STATS.comboWindow;
        }
      } else if (p.comboExpire > 0) {
        p.comboExpire -= dt;
        if (p.comboExpire <= 0) p.combo = 0;
      }
      if (frame.snackPressed) this.trySnack(p);
      if (frame.interactPressed) {
        if (this.roomId === 'entry' && dist(p.x, p.y, LIFT_PAD.x, LIFT_PAD.y) < 96) {
          this.game.fadeTransition(() => this.game.leaveDungeonToTown('return'), 220);
        } else if (this.roomId === 'boss' && this.floor.bossDefeated && dist(p.x, p.y, PORTAL.x, PORTAL.y) < 98) {
          this.game.fadeTransition(() => this.game.leaveDungeonToTown('return'), 220);
        }
      }
    }
  }

  private drawHeroArt(ctx: CanvasRenderingContext2D, p: PlayerState, t: number): void {
    if (p.down) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      drawCreature(ctx, p.species, p.x, p.y + 20, { t, walking: false, facing: p.facing, scale: 0.86, shadow: true, sleep: true });
      ctx.restore();
      drawText(ctx, p.name, p.x, p.y - 54, { size: 13, color: p.color, strokeW: 4, font: '700' });
      return;
    }
    const aim = { x: p.aimX, y: p.aimY };
    const face = p.attack ? (Math.cos(p.attack.dir) >= 0 ? 1 : -1) : p.facing;
    ctx.save();
    ctx.strokeStyle = p.color;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 24, 18, 7, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
    if (p.hurtIframes > 0 && p.dashInvT <= 0) ctx.globalAlpha = Math.floor(p.hurtIframes * 22) % 2 === 0 ? 0.55 : 1;
    drawCreature(ctx, p.species, p.x, p.y + 20, {
      t,
      walking: p.moving || p.dashT > 0,
      facing: face,
      lookX: clamp(aim.x - p.x, -1, 1),
      lookY: clamp(aim.y - p.y, -1, 1),
      blink: p.blinkAt < 0,
      scale: 0.9,
      shadow: true,
    });
    ctx.globalAlpha = 1;
    if (p.attack) {
      const a = p.attack;
      const w = this.weaponDef();
      const prog = clamp(a.t / a.swingTime, 0, 1);
      const fade = a.t <= a.swingTime ? 1 : 0.4;
      drawSlashArc(ctx, p.x, p.y, a.dir, w.range * 0.9, w.arc, prog, fade, p.color, a.n === 3, false, false);
    }
    drawText(ctx, p.name, p.x, p.y - 58, { size: 13, color: p.color, strokeW: 4, font: '700' });
  }

  private drawPlayerArt(ctx: CanvasRenderingContext2D, t: number): void {
    const p = this.player;
    const aim = this.aimPoint();
    const dx = aim.x - p.x;
    const dy = aim.y - (p.y - 4);
    const len = Math.hypot(dx, dy) || 1;
    const lookX = clamp(dx / len, -1, 1);
    const lookY = clamp(dy / len, -1, 1);
    const w = this.weaponDef();
    const blink = p.blinkAt < 0;
    const face = p.attack ? (Math.cos(p.attack.dir) >= 0 ? 1 : -1) : p.facing;
    const feetY = p.y + 20;

    // Cast glow under player
    if (p.castFlash > 0) {
      glowCircle(ctx, p.x, p.y, 70, '#8cecff', 0.35 + p.castFlash * 0.8);
      ctx.save();
      ctx.strokeStyle = 'rgba(191,246,255,0.8)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 46 - p.castFlash * 50, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    // Dash afterimage
    if (p.dashT > 0) {
      ctx.save();
      ctx.globalAlpha = 0.28;
      drawCreature(ctx, 'otter', p.x - p.dashDirX * 28, feetY - p.dashDirY * 28, { t, isPlayer: true, walking: true, facing: face, scale: 0.92, shadow: false });
      ctx.restore();
    }

    ctx.save();
    // Blink while invulnerable after a hit (not while dash i-frames, to keep dash feeling powerful)
    if (p.hurtIframes > 0 && p.dashInvT <= 0) {
      ctx.globalAlpha = Math.floor(p.hurtIframes * 22) % 2 === 0 ? 0.5 : 1;
    }
    drawCreature(ctx, 'otter', p.x, feetY, {
      t,
      isPlayer: true,
      walking: p.moving || p.dashT > 0,
      facing: face,
      lookX,
      lookY,
      blink,
      scale: 0.92,
      shadow: true,
    });
    ctx.restore();

    // Weapon & slash
    const aimAngle = angleTo(p.x, p.y - 4, aim.x, aim.y);
    if (p.attack) {
      const a = p.attack;
      const prog = clamp(a.t / a.swingTime, 0, 1);
      const fade = a.t <= a.swingTime ? 1 : clamp(1 - (a.t - a.swingTime) / Math.max(0.1, a.recover + 0.05), 0, 1);
      drawSlashArc(ctx, p.x, p.y - 4, a.dir, w.range, w.arc, prog, fade, w.color, a.n === 3, w.special === 'lance', w.id === 'dawnbreaker' || w.id === 'coralCrusher');
      const swingAngle = a.dir + (-0.9 + prog * 1.8) * deg(w.arc) * 0.52;
      drawHeldWeapon(ctx, w.id, p.x + Math.cos(swingAngle) * 18, p.y - 8 + Math.sin(swingAngle) * 8, swingAngle, 0.72, fade);
    } else {
      // Rest weapon pointing toward aim, slightly lowered
      drawHeldWeapon(ctx, w.id, p.x + Math.cos(aimAngle) * 18, p.y - 6 + Math.sin(aimAngle) * 7, aimAngle, 0.7);
    }
  }

  private drawAllyArt(ctx: CanvasRenderingContext2D, a: Ally, t: number): void {
    const feetY = a.y + 18;
    if (a.down) {
      ctx.save();
      ctx.globalAlpha = 0.7;
      drawCreature(ctx, a.species, a.x, feetY, { t, scale: 0.86, facing: a.facing, sleep: true, shadow: true });
      ctx.restore();
      drawText(ctx, `${a.name} · resting ${Math.ceil(a.downT)}s`, a.x, a.y - 52, { size: 14, color: '#ffe08a', strokeW: 3.5 });
      return;
    }
    ctx.save();
    if (a.flash > 0) ctx.globalAlpha = 0.85;
    drawCreature(ctx, a.species, a.x, feetY, {
      t,
      scale: 0.86,
      walking: a.moving,
      facing: a.facing,
      lookX: a.facing * 0.4,
      lookY: 0.1,
      shadow: true,
      blink: (t * 0.6 + a.seed) % 3.9 > 3.72,
    });
    ctx.restore();
    // Swing flash
    if (a.swingT > 0 && a.melee) {
      ctx.save();
      ctx.globalAlpha = clamp(a.swingT / 0.28, 0, 1) * 0.7;
      ctx.strokeStyle = a.species === 'bunny' ? '#ffe08a' : '#8cecff';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      const dir = a.facing;
      ctx.beginPath();
      ctx.arc(a.x, a.y - 4, 44, dir > 0 ? -0.8 : Math.PI - 0.8, dir > 0 ? 0.8 : Math.PI + 0.8, dir < 0);
      ctx.stroke();
      ctx.restore();
    }
    // HP bar + name
    const pct = clamp(a.hp / a.maxHp, 0, 1);
    if (pct < 0.999) {
      fillRR(ctx, a.x - 24, a.y - 52, 48, 7, 3.5, 'rgba(5,18,28,0.8)', 'rgba(255,244,214,0.3)', 1.4);
      fillRR(ctx, a.x - 22, a.y - 50, 44 * pct, 3.5, 1.8, a.species === 'jelly' ? '#c0a4ff' : a.species === 'puffer' ? '#ffb65c' : a.species === 'bunny' ? '#ffe08a' : '#8be08a');
    }
    drawText(ctx, a.name, a.x, a.y - 65, { size: 13, color: '#d9fff2', strokeW: 3.5, alpha: 0.92 });
  }

  private drawBossArt(ctx: CanvasRenderingContext2D, b: BossState, t: number): void {
    drawBoss(ctx, b.kind, b.x, b.y, {
      t,
      phase: b.phase,
      flash: b.flash,
      charge: b.charge,
      jaw: b.jaw,
      facing: b.facing,
      dying: b.state === 'dying' ? clamp(1 - b.dyingT / 1.5, 0, 1) : 0,
    });
    // Roar aura
    if (b.state === 'roar') {
      const k = clamp(b.t / b.dur, 0, 1);
      ctx.save();
      ctx.globalAlpha = 0.6 * (0.4 + 0.6 * k);
      ctx.strokeStyle = BOSS_BASE[b.kind].color;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r + 34 + (1 - k) * 70, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawHazards(ctx: CanvasRenderingContext2D, t: number): void {
    for (const h of this.hazards) {
      if (h.kind === 'blast') {
        if (h.t < h.delay) drawBlastTelegraph(ctx, h.x, h.y, h.r, h.t / h.delay, h.color, t);
      } else if (h.kind === 'pool') {
        if (h.t < h.delay) {
          drawBlastTelegraph(ctx, h.x, h.y, h.r, h.t / h.delay, h.color, t);
        } else if (h.t < h.delay + (h.duration ?? 1.5)) {
          const dur = h.duration ?? 1.5;
          const local = h.t - h.delay;
          const alpha = Math.min(1, local / 0.16) * Math.min(1, (dur - local) / 0.3 + 0.15);
          drawPoolHazard(ctx, h.x, h.y, h.r, h.color, clamp(alpha, 0, 1), t);
        }
      } else if (h.kind === 'ring') {
        const expand = h.expandTime ?? 0.36;
        if (h.t < h.delay) {
          const p = clamp(h.t / h.delay, 0, 1);
          const r0 = h.r0 ?? 30;
          const r1 = h.r;
          ctx.save();
          ctx.strokeStyle = rgba(h.color, 0.35 + 0.35 * p);
          ctx.lineWidth = 3.4;
          ctx.setLineDash([12, 10]);
          ctx.lineDashOffset = -t * 26;
          ctx.beginPath();
          ctx.arc(h.x, h.y, r1, 0, TAU);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = rgba(h.color, 0.25);
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(h.x, h.y, r0, 0, TAU);
          ctx.stroke();
          glowCircle(ctx, h.x, h.y, r1 * 0.6, h.color, 0.12 + 0.14 * p);
          // charge arc at r1
          ctx.strokeStyle = '#fff7e0';
          ctx.lineWidth = 4.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(h.x, h.y, r1, -Math.PI / 2, -Math.PI / 2 + TAU * p);
          ctx.stroke();
          ctx.restore();
        } else if (h.t < h.delay + expand) {
          const prog = (h.t - h.delay) / expand;
          const ease = 1 - (1 - prog) * (1 - prog);
          const curR = lerp(h.r0 ?? 30, h.r, ease);
          drawRingHazard(ctx, h.x, h.y, curR, h.thickness ?? 24, h.color, 1);
        }
      }
    }
  }

  private drawPickups(ctx: CanvasRenderingContext2D, t: number): void {
    for (const pk of this.pickups) {
      if (pk.taken) continue;
      const bob = Math.sin(t * 4 + pk.id) * 4;
      const y = pk.y - 14 + bob;
      glowCircle(ctx, pk.x, y, 26, pk.kind === 'pearl' ? '#ffe08a' : pk.kind === 'berry' ? '#ffb64d' : '#8be08a', 0.45);
      if (pk.kind === 'pearl') {
        fillC(ctx, pk.x, y, 10, '#fff1b8', INK, 3);
        fillC(ctx, pk.x - 3, y - 3, 3.2, '#ffffff');
      } else if (pk.kind === 'berry') {
        fillC(ctx, pk.x, y, 9.5, '#ffb64d', INK, 3);
        fillC(ctx, pk.x - 3, y - 3, 3, '#fff3c4');
        fillE(ctx, pk.x + 4, y - 10, 5, 2.6, -0.5, '#8be08a', INK, 1.8);
      } else {
        fillC(ctx, pk.x, y, 11, '#b9f7c4', INK, 3);
        ctx.strokeStyle = '#2f8f5c';
        ctx.lineWidth = 3.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pk.x - 4.5, y);
        ctx.lineTo(pk.x + 4.5, y);
        ctx.moveTo(pk.x, y - 4.5);
        ctx.lineTo(pk.x, y + 4.5);
        ctx.stroke();
      }
    }
  }

  private drawBlooms(ctx: CanvasRenderingContext2D, t: number): void {
    for (const bl of this.blooms) {
      const grow = clamp(bl.t / 0.35, 0, 1);
      const fade = bl.burst ? clamp(1 - (bl.t - 1.1) / 0.6, 0, 1) : 1;
      const afterBurst = bl.t >= 1.1;
      const scale = (afterBurst ? 1.25 - clamp((bl.t - 1.1) / 0.6, 0, 1) * 0.45 : 0.4 + grow * 0.6) * clamp(fade * 1.4, 0, 1);
      ctx.save();
      ctx.translate(bl.x, bl.y);
      ctx.globalAlpha = clamp(fade * 1.4, 0, 1);
      // ground swirl
      glowCircle(ctx, 0, 0, 170 * clamp(grow, 0.3, 1), '#7a5cff', 0.28);
      ctx.strokeStyle = rgba('#c0a4ff', 0.7);
      ctx.lineWidth = 4;
      for (let i = 0; i < 3; i++) {
        const rr = (40 + i * 34) * clamp(grow, 0.2, 1);
        const a0 = i * 1.8 + t * (bl.t < 1.1 ? -1.6 : 0.8);
        ctx.beginPath();
        ctx.ellipse(0, 0, rr, rr * 0.62, 0, a0, a0 + 2.2);
        ctx.stroke();
      }
      // pulling streaks
      if (bl.t > 0.28 && bl.t < 1.1 && bl.t > 0.3) {
        ctx.strokeStyle = rgba('#d9c8ff', 0.55);
        ctx.lineWidth = 2.6;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + t * 1.4;
          const rO = 170;
          const rI = 52;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * rO, Math.sin(a) * rO * 0.65);
          ctx.lineTo(Math.cos(a) * rI, Math.sin(a) * rI * 0.65);
          ctx.stroke();
        }
      }
      // flower
      ctx.scale(scale, scale);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU - Math.PI / 2 + Math.sin(t * 2 + i) * 0.12;
        const px = Math.cos(a) * 40;
        const py = Math.sin(a) * 28;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(a);
        fillE(ctx, 0, 0, 34, 17, 0, i % 2 === 0 ? '#8f70ff' : '#6f57e0', INK, 4);
        ctx.strokeStyle = 'rgba(240,226,255,0.45)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-20, 0);
        ctx.lineTo(22, 0);
        ctx.stroke();
        ctx.restore();
      }
      glowCircle(ctx, 0, 0, 38, '#ffe08a', 0.75);
      fillC(ctx, 0, 0, 18, '#1b1444', INK, 4);
      fillC(ctx, 0, 0, 10, bl.t < 1.1 ? '#ffe08a' : '#fffbe8');
      fillC(ctx, -4, -4, 3.4, '#ffffff');
      if (afterBurst) {
        glowCircle(ctx, 0, 0, 180 * clamp((bl.t - 1.1) / 0.6, 0, 1), '#fff3c4', 0.45 * fade);
      }
      ctx.restore();
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, t: number): void {
    for (const pr of this.projectiles) {
      // motion trail
      if (pr.kind === 'orb' || pr.kind === 'ember' || pr.kind === 'ink' || pr.kind === 'star' || pr.kind === 'quill') {
        const tvx = pr.vx;
        const tvy = pr.vy;
        const sp = Math.hypot(tvx, tvy) || 1;
        for (let i = 1; i <= 3; i++) {
          const k = i * 0.035;
          ctx.save();
          ctx.globalAlpha = 0.22 - i * 0.05;
          fillC(ctx, pr.x - (tvx / sp) * pr.r * 2.4 * i * k * 14, pr.y - (tvy / sp) * pr.r * 2.4 * i * k * 14, pr.r * (1 - i * 0.18), pr.color);
          ctx.restore();
        }
      }
      const alpha = pr.life < 0.15 ? clamp(pr.life / 0.15, 0, 1) : 1;
      drawProjectileArt(ctx, pr.kind, pr.x, pr.y, pr.r, pr.color, t, pr.angle, alpha);
    }
  }

  // ── Boss telegraphs & beams ────────────────────────────────────────────────
  private drawBossTelegraphs(ctx: CanvasRenderingContext2D, t: number): void {
    const b = this.boss;
    if (!b) return;
    const p = this.player;
    const color = BOSS_BASE[b.kind].color;
    if (b.lane) {
      drawLaneTelegraph(ctx, b.x, b.y, b.lane.dir, b.lane.length, b.lane.width, b.lane.progress, b.lane.color, t);
    }
    if (b.state !== 'windup') return;
    const pat = b.pattern;
    const prog = b.charge;
    const p2 = b.phase >= 1;
    switch (pat) {
      case 'clawSweep': {
        this.drawArcTelegraph(ctx, b.x, b.y, b.lockAngle, 168, deg(162), prog, color);
        break;
      }
      case 'bubbleFan':
      case 'pufferFan':
      case 'lureVolley':
      case 'starFan': {
        let count = 3;
        let spread = deg(40);
        if (pat === 'bubbleFan') {
          count = p2 ? 5 : 3;
          spread = deg(p2 ? 44 : 26);
        } else if (pat === 'pufferFan') {
          count = p2 ? 7 : 5;
          spread = deg(p2 ? 48 : 38);
        } else if (pat === 'lureVolley') {
          count = p2 ? 7 : 5;
          spread = deg(p2 ? 48 : 40);
        } else if (pat === 'starFan') {
          count = p2 ? 7 : 5;
          spread = deg(p2 ? 48 : 36);
        }
        this.drawFanTelegraph(ctx, b.x, b.y, b.lockAngle, count, spread, 300, prog, color, t);
        break;
      }
      case 'shellRoll':
      case 'coalRoll': {
        const len = 560 * (pat === 'shellRoll' ? 0.62 : 0.6);
        drawLaneTelegraph(ctx, b.x, b.y, b.lockAngle, len, 128, prog, color, t);
        break;
      }
      case 'jawSnap': {
        const dur = p2 ? 0.36 : 0.4;
        drawLaneTelegraph(ctx, b.x, b.y, b.lockAngle, 660 * dur, 134, prog, color, t);
        break;
      }
      case 'diveLine': {
        const dur = p2 ? 0.58 : 0.62;
        drawLaneTelegraph(ctx, b.x, b.y, b.lockAngle, 760 * dur, 148, prog, color, t);
        break;
      }
      case 'abyssSweep': {
        this.drawBeamPreview(ctx, b.x, b.y, b.lockAngle, 660, 70, prog, color, t);
        this.drawBeamPreview(ctx, b.x, b.y, b.lockAngle + Math.PI, 660, 70, prog, color, t);
        break;
      }
      case 'crownNova': {
        // Preview the coming nova ring during the full windup so it is as readable as Overheat Nova.
        const r0 = 82;
        const r1 = 332;
        ctx.save();
        ctx.strokeStyle = rgba(color, 0.36 + 0.34 * prog);
        ctx.lineWidth = 3.8;
        ctx.setLineDash([12, 10]);
        ctx.lineDashOffset = -t * 26;
        ctx.beginPath();
        ctx.arc(b.x, b.y, r1, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = rgba(color, 0.26);
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(b.x, b.y, r0, 0, TAU);
        ctx.stroke();
        glowCircle(ctx, b.x, b.y, r1 * 0.5, color, 0.08 + 0.14 * prog);
        ctx.strokeStyle = '#fff7e0';
        ctx.lineWidth = 4.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(b.x, b.y, r1, -Math.PI / 2, -Math.PI / 2 + TAU * prog);
        ctx.stroke();
        ctx.restore();
        break;
      }
      default:
        break;
    }
    // Charge ring around the boss for every pattern
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + 26, -Math.PI / 2, -Math.PI / 2 + TAU * prog);
    ctx.stroke();
    ctx.restore();
    void p;
  }

  private drawArcTelegraph(ctx: CanvasRenderingContext2D, x: number, y: number, dir: number, range: number, arc: number, progress: number, color: string): void {
    const p = clamp(progress, 0, 1);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(dir);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, range, -arc / 2, arc / 2);
    ctx.closePath();
    const g = ctx.createRadialGradient(0, 0, range * 0.2, 0, 0, range);
    g.addColorStop(0, rgba(color, 0.04));
    g.addColorStop(0.7, rgba(color, 0.12 + 0.12 * p));
    g.addColorStop(1, rgba(color, 0.3 + 0.18 * p));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rgba(color, 0.85);
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, range, -arc / 2, arc / 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, range * (0.3 + 0.68 * p), -arc / 2, arc / 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawFanTelegraph(ctx: CanvasRenderingContext2D, x: number, y: number, dir: number, count: number, spread: number, length: number, progress: number, color: string, t: number): void {
    const p = clamp(progress, 0, 1);
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = rgba(color, 0.22 + 0.34 * p);
    ctx.lineWidth = 3.2;
    ctx.setLineDash([9, 10]);
    ctx.lineDashOffset = -t * 50;
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const u = count === 1 ? 0.5 : i / (count - 1);
      const a = dir - spread / 2 + spread * u;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 42, Math.sin(a) * 42);
      ctx.lineTo(Math.cos(a) * length, Math.sin(a) * length);
      ctx.stroke();
      ctx.fillStyle = rgba(color, 0.3 + 0.4 * p);
      ctx.beginPath();
      ctx.arc(Math.cos(a) * length, Math.sin(a) * length, 6 + p * 3, 0, TAU);
      ctx.fill();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  private drawBossBeams(ctx: CanvasRenderingContext2D, t: number): void {
    const b = this.boss;
    if (!b || b.state !== 'attack' || b.pattern !== 'abyssSweep') return;
    const pl = b.payload;
    const color = BOSS_BASE[b.kind].color;
    const base = pl.sweepBase ?? b.lockAngle;
    const rate = pl.sweepRate ?? 2.55;
    const ang = base + rate * (pl.elapsed ?? 0);
    this.drawLiveBeam(ctx, b.x, b.y, ang, 660, 70, color, t);
    this.drawLiveBeam(ctx, b.x, b.y, ang + Math.PI, 660, 70, '#8cecff', t);
    // core at boss
    glowCircle(ctx, b.x, b.y, 110, color, 0.38);
  }

  private drawBeamPreview(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, len: number, width: number, progress: number, color: string, t: number): void {
    const p = clamp(progress, 0, 1);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = rgba(color, 0.1 + 0.1 * p);
    fillRR(ctx, 20, -width / 2, len, width, width / 2, rgba(color, 0.1 + 0.1 * p), rgba(color, 0.7), 3);
    ctx.setLineDash([14, 12]);
    ctx.lineDashOffset = -t * 60;
    ctx.strokeStyle = rgba('#fff7e0', 0.5 + 0.3 * p);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(30, 0);
    ctx.lineTo(len - 20, 0);
    ctx.stroke();
    ctx.setLineDash([]);
    // arcs hinting rotation direction
    ctx.strokeStyle = rgba('#fff7e0', 0.6);
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, len - 40, -0.16, 0.16);
    ctx.stroke();
    ctx.restore();
  }

  private drawLiveBeam(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, len: number, width: number, color: string, t: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    // outer glow
    glowCircle(ctx, 30, 0, 70, color, 0.35);
    // dark border
    fillRR(ctx, 20, -width / 2 - 5, len, width + 10, (width + 10) / 2, rgba('#1a1238', 0.75), rgba(INK, 0.85), 4);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, rgba(color, 0.92));
    g.addColorStop(0.55, rgba(color, 0.72));
    g.addColorStop(1, rgba(color, 0.15));
    fillRR(ctx, 24, -width / 2, len - 12, width, width / 2, g);
    // inner white-hot core
    const core = ctx.createLinearGradient(0, 0, len, 0);
    core.addColorStop(0, 'rgba(255,255,255,0.95)');
    core.addColorStop(0.7, 'rgba(255,255,255,0.55)');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    fillRR(ctx, 34, -width * 0.17, len - 44, width * 0.34, width * 0.17, core);
    // flowing streaks
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const px = 60 + ((i * 120 + t * 520) % (len - 80));
      ctx.beginPath();
      ctx.moveTo(px, -width * 0.3);
      ctx.lineTo(px + 34, -width * 0.3);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function atan2Safe(ax: number, ay: number, bx: number, by: number): number {
  return Math.atan2(by - ay, bx - ax);
}
