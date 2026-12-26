import {
  BUILDINGS,
  BUILD_GRID,
  CROPS,
  FOUNTAIN_INTERVAL,
  LANDMARKS,
  PLAYER_BASE_STATS,
  RESOURCES,
  ROCK_REGROW,
  ROCK_STONE,
  TIDE_SNACK_HEAL,
  TOWN_CENTER,
  TOWN_RX,
  TOWN_RY,
  TOWN_SPAWN,
  TOWN_WORLD,
  TREE_REGROW,
  TREE_WOOD,
  WEAPONS,
  getDepth,
} from './data';
import type { BuildingId, BuildingInst, Citizen, CropKind, InteractPrompt, Job, MetaState, NodeInst, Objective, Plot, ResourceKey, Species, WeaponDef } from './types';
import {
  addResources,
  canAfford,
  countBuilt,
  getMaxHp,
  getMoveSpeedBonus,
  getTownObjective,
  hasCitizen,
  spendResources,
} from './state';
import { FxSystem } from './fx';
import {
  drawBuildingArt,
  drawBuildGrid,
  drawLiftArt,
  drawNestArt,
  drawAltarArt,
  drawNodeArt,
  drawPlacementGhost,
  drawPlotArt,
  drawTownForeground,
  drawTownMarker,
  drawTownSkyAmbient,
  isPlotRipe,
  plotRatio,
  renderTownBackdrop,
} from './townArt';
import { CREAM, GOLD, drawCreature, drawHeldWeapon, drawJobBadge, drawText } from './art';
import { drawSlashArc } from './combatArt';
import { TAU, angleTo, clamp, damp, dist, insideEllipse, rand, randInt, rgba, uid } from './util';
import type { ControlFrame } from './controls';
import type { Game } from './game';

interface Collider {
  x: number;
  y: number;
  r: number;
  uid?: string;
}

interface AttackState {
  t: number;
  dir: number;
  n: 1 | 2 | 3;
  swingTime: number;
  recover: number;
  weapon: WeaponDef;
}

interface GatherChannel {
  nodeId: string;
  t: number;
  dur: number;
  nextFx: number;
}

interface PlayerState {
  x: number;
  y: number;
  facing: number;
  hp: number;
  maxHp: number;
  attack: AttackState | null;
  attackBuffer: number;
  combo: number;
  comboExpire: number;
  dashT: number;
  dashCd: number;
  dashDirX: number;
  dashDirY: number;
  snackCd: number;
  channel: GatherChannel | null;
  moving: boolean;
  blinkAt: number;
  hammerT: number;
  aimX: number;
  aimY: number;
}

interface TownBuddy extends PlayerState {
  slot: number;
  name: string;
  color: string;
  species: Species;
}

type CtState = 'roamIdle' | 'roamMove' | 'goto' | 'work' | 'buildWork';

interface CitizenRt {
  x: number;
  y: number;
  tx: number;
  ty: number;
  state: CtState;
  targetKey: string | null;
  workT: number;
  workDur: number;
  action: string | null;
  lastJob: Job;
  facing: number;
  moving: boolean;
  roamT: number;
  hammerT: number;
  seed: number;
  standX: number;
  standY: number;
}

interface ActionTarget {
  key: string;
  sx: number;
  sy: number;
  dur: number;
  action: string;
  face: number;
  kind: 'plot' | 'node';
  plot?: Plot;
  node?: NodeInst;
}

type NearInfo =
  | { kind: 'landmark'; id: 'lift' | 'nest' | 'altar'; score: number }
  | { kind: 'plot'; plot: Plot; action: string; score: number }
  | { kind: 'node'; node: NodeInst; score: number }
  | { kind: 'scaffold'; building: BuildingInst; score: number };

export interface TownHud {
  hp: number;
  maxHp: number;
  snackCd: number;
  snackCdMax: number;
  weaponId: MetaState['equippedWeapon'];
  powerId: MetaState['equippedPower'];
}

export class TownScene {
  private game: Game;
  private fx = new FxSystem();
  player: PlayerState;
  coop: TownBuddy[] = [];
  private citizensRt = new Map<string, CitizenRt>();
  private cam = { x: 0, y: 0 };
  private placement: { type: BuildingId; col: number; row: number; x: number; y: number; valid: boolean } | null = null;
  private near: NearInfo | null = null;
  private nodeShake = new Map<string, number>();
  private fountainTimers = new Map<string, number>();
  private t = 0;
  private saveTimer = 0;
  private dirty = false;
  private backdrop: HTMLCanvasElement;
  private snapCritical = false;

  constructor(game: Game) {
    this.game = game;
    this.backdrop = renderTownBackdrop();
    const st = game.state;
    this.player = {
      x: TOWN_SPAWN.x,
      y: TOWN_SPAWN.y,
      facing: 1,
      hp: getMaxHp(st),
      maxHp: getMaxHp(st),
      attack: null,
      attackBuffer: 0,
      combo: 0,
      comboExpire: 0,
      dashT: 0,
      dashCd: 0,
      dashDirX: 0,
      dashDirY: 0,
      snackCd: 0,
      channel: null,
      moving: false,
      blinkAt: 1.4,
      hammerT: 0,
      aimX: TOWN_SPAWN.x + 80,
      aimY: TOWN_SPAWN.y,
    };
    this.syncCitizens(true);
    this.cam.x = clamp(this.player.x - 800, 0, 320);
    this.cam.y = clamp(this.player.y - 540, 0, 220);
  }

  // ── Public API used by UI / Game ───────────────────────────────────────────
  get stats(): MetaState {
    return this.game.state;
  }

  getHud(): TownHud {
    const st = this.game.state;
    return {
      hp: Math.max(0, this.player.hp),
      maxHp: this.player.maxHp,
      snackCd: this.player.snackCd,
      snackCdMax: PLAYER_BASE_STATS.snackCooldown,
      weaponId: st.equippedWeapon,
      powerId: st.equippedPower,
    };
  }

  getObjective(): Objective {
    return getTownObjective(this.game.state);
  }

  markDirty(): void {
    this.dirty = true;
  }

  saveNow(): void {
    this.game.save();
    this.dirty = false;
    this.saveTimer = 0;
  }

  syncPlayerStats(): void {
    const max = getMaxHp(this.game.state);
    const apply = (p: PlayerState) => {
      if (max === p.maxHp) return;
      const diff = max - p.maxHp;
      p.maxHp = max;
      p.hp = diff > 0 ? Math.min(max, p.hp + diff) : Math.min(max, p.hp);
    };
    apply(this.player);
    for (const b of this.coop) apply(b);
  }

  syncCitizens(initial = false): void {
    const st = this.game.state;
    const existing = new Set(st.citizens.map((c) => c.id));
    for (const id of [...this.citizensRt.keys()]) {
      if (!existing.has(id)) this.citizensRt.delete(id);
    }
    st.citizens.forEach((c, idx) => {
      if (this.citizensRt.has(c.id)) return;
      const zone = this.zoneForJob(c.job, idx);
      const ang = idx * 1.9 + (initial ? 0 : 0.6);
      const sx = clamp(zone.x + Math.cos(ang) * (initial ? 50 : 24), TOWN_CENTER.x - TOWN_RX + 80, TOWN_CENTER.x + TOWN_RX - 80);
      const sy = clamp(zone.y + Math.sin(ang) * (initial ? 34 : 18), TOWN_CENTER.y - TOWN_RY + 80, TOWN_CENTER.y + TOWN_RY - 80);
      this.citizensRt.set(c.id, {
        x: sx,
        y: sy,
        tx: sx,
        ty: sy,
        state: 'roamIdle',
        targetKey: null,
        workT: 0,
        workDur: 0,
        action: null,
        lastJob: c.job,
        facing: 1,
        moving: false,
        roamT: 0.3 + idx * 0.35,
        hammerT: 0,
        seed: idx * 1.7 + 0.4,
        standX: sx,
        standY: sy,
      });
    });
  }

  zoneForJob(job: Job, idx: number): { x: number; y: number } {
    switch (job) {
      case 'farm':
        return { x: 660, y: 790 };
      case 'lumber':
        return { x: 390, y: 700 };
      case 'mine':
        return { x: 1180, y: 860 };
      case 'build':
        return { x: 940, y: 700 };
      case 'guard':
        return { x: 960, y: 682 };
      default:
        return { x: 900 + ((idx * 37) % 130), y: 716 + ((idx * 23) % 40) };
    }
  }

  // ── Placement ──────────────────────────────────────────────────────────────
  startPlacement(type: BuildingId): boolean {
    const st = this.game.state;
    const def = BUILDINGS[type];
    if (!def) return false;
    if (def.unlockDepth > 0 && !st.clearedDepths[def.unlockDepth]) {
      this.game.ui.toast(`Clear Depth ${def.unlockDepth} to unlock ${def.name}.`, 'lock', 'warn');
      this.game.audio.sfx('deny');
      return false;
    }
    if (st.buildings.filter((b) => b.type === type).length >= def.max) {
      this.game.ui.toast(`${def.name} is at its limit.`, 'info', 'warn');
      this.game.audio.sfx('deny');
      return false;
    }
    if (!canAfford(st.resources, def.cost)) {
      this.game.audio.sfx('deny');
      return false;
    }
    const mw = this.mouseWorld();
    const cell = this.nearestCell(mw.x, mw.y);
    this.placement = { type, col: cell.col, row: cell.row, x: cell.x, y: cell.y, valid: this.canPlaceAtCell(type, cell.col, cell.row) };
    this.player.channel = null;
    this.game.audio.sfx('open');
    return true;
  }

  cancelPlacement(): void {
    if (!this.placement) return;
    this.placement = null;
    this.game.audio.sfx('close');
  }

  isPlacing(): boolean {
    return !!this.placement;
  }

  private mouseWorld(): { x: number; y: number } {
    return { x: this.game.input.mouse.x + this.cam.x, y: this.game.input.mouse.y + this.cam.y };
  }

  private nearestCell(wx: number, wy: number): { col: number; row: number; x: number; y: number } {
    const col = clamp(Math.round((wx - BUILD_GRID.x0) / BUILD_GRID.step), 0, BUILD_GRID.cols - 1);
    const row = clamp(Math.round((wy - BUILD_GRID.y0) / BUILD_GRID.step), 0, BUILD_GRID.rows - 1);
    return { col, row, x: BUILD_GRID.x0 + col * BUILD_GRID.step, y: BUILD_GRID.y0 + row * BUILD_GRID.step };
  }

  canPlaceAtCell(type: BuildingId, col: number, row: number): boolean {
    const x = BUILD_GRID.x0 + col * BUILD_GRID.step;
    const y = BUILD_GRID.y0 + row * BUILD_GRID.step;
    const st = this.game.state;
    // Within the soft terrace
    if (!insideEllipse(x, y, TOWN_CENTER.x, TOWN_CENTER.y, TOWN_RX - 76, TOWN_RY - 76)) return false;
    // Keep landmarks breathing
    if (dist(x, y, LANDMARKS.lift.x, LANDMARKS.lift.y + 22) < 152) return false;
    if (dist(x, y, LANDMARKS.nest.x, LANDMARKS.nest.y + 10) < 118) return false;
    if (dist(x, y, LANDMARKS.altar.x, LANDMARKS.altar.y + 10) < 118) return false;
    // Keep the central plaza open
    if (dist(x, y, TOWN_CENTER.x, TOWN_CENTER.y) < 116) return false;
    // Existing buildings (trays are wide, so keep a generous spacing)
    for (const b of st.buildings) {
      if (dist(x, y, b.x, b.y) < 126) return false;
    }
    // Resource nodes (active or regrowing)
    for (const n of st.nodes) {
      if (dist(x, y, n.x, n.y) < 78) return false;
    }
    void type;
    return true;
  }

  private validCells(type: BuildingId): { x: number; y: number; valid: boolean }[] {
    const out: { x: number; y: number; valid: boolean }[] = [];
    for (let c = 0; c < BUILD_GRID.cols; c++) {
      for (let r = 0; r < BUILD_GRID.rows; r++) {
        if (this.canPlaceAtCell(type, c, r)) out.push({ x: BUILD_GRID.x0 + c * BUILD_GRID.step, y: BUILD_GRID.y0 + r * BUILD_GRID.step, valid: true });
      }
    }
    return out;
  }

  private updatePlacement(): void {
    if (!this.placement) return;
    const input = this.game.input;
    const mw = this.mouseWorld();
    const cell = this.nearestCell(mw.x, mw.y);
    this.placement = { type: this.placement.type, col: cell.col, row: cell.row, x: cell.x, y: cell.y, valid: this.canPlaceAtCell(this.placement.type, cell.col, cell.row) };
    if (input.mouseRPressed || input.wasPressed('KeyB')) {
      input.mouseRPressed = false;
      this.cancelPlacement();
      return;
    }
    if (input.mousePressed) {
      input.mousePressed = false;
      if (this.placement.valid) this.confirmPlacement();
      else {
        this.game.audio.sfx('deny', { volume: 0.6 });
      }
    }
  }

  private confirmPlacement(): void {
    if (!this.placement) return;
    const st = this.game.state;
    const type = this.placement.type;
    const def = BUILDINGS[type];
    if (!canAfford(st.resources, def.cost)) {
      this.game.ui.toast(`Not enough materials for ${def.name}.`, 'info', 'warn');
      this.game.audio.sfx('deny');
      return;
    }
    if (!spendResources(st.resources, def.cost)) return;
    const b: BuildingInst = { uid: uid('b'), type, x: this.placement.x, y: this.placement.y, built: false, progress: 0 };
    st.buildings.push(b);
    this.placement = null;
    this.fx.ring(b.x, b.y, '#bff6ff', 20, 96, 0.5, 5);
    this.fx.stars(b.x, b.y - 20, 8, ['#ffe08a', '#bff6ff'], 140);
    this.game.audio.sfx('build_tick', { pitch: 0.8, volume: 0.7 });
    this.game.ui.updateResources();
    const hasBuilder = st.citizens.some((c) => c.job === 'build');
    if (hasBuilder) this.game.ui.toast(`Blueprint placed! A builder is on the way.`, 'build', 'good');
    else this.game.ui.toast(`Blueprint placed! Assign a Builder (Tab) or hold F beside it to help.`, 'build', 'info');
    this.saveNow();
  }

  // ── Buildings / work ───────────────────────────────────────────────────────
  private completeBuilding(b: BuildingInst): void {
    if (b.built) return;
    b.built = true;
    b.progress = 100;
    const def = BUILDINGS[b.type];
    const st = this.game.state;
    if (def.addsPlots) {
      for (let i = 0; i < def.addsPlots.count; i++) {
        st.plots.push({
          id: `plot-${b.uid}-${i}`,
          kind: def.addsPlots.kind,
          x: b.x + (i === 0 ? -36 : 36),
          y: b.y + 2,
          planted: false,
          growth: 0,
          watered: false,
          bonus: false,
        });
      }
    }
    st.stats.buildsCompleted += 1;
    this.fx.ring(b.x, b.y, def.tint, 24, 132, 0.6, 6);
    this.fx.stars(b.x, b.y - 32, 14, [def.tint, '#fff7d6', '#bff6ff'], 220);
    this.fx.burst(b.x, b.y - 20, { count: 10, colors: ['#fff3c4', def.tint], kind: 'spark', speed: [120, 260], size: [2, 4], life: [0.3, 0.6], gravity: 180 });
    this.fx.text(b.x, b.y - 102, `${def.name} complete!`, '#ffe08a', 23);
    this.game.audio.sfx('build_done', { volume: 0.85 });
    this.game.ui.toast(`${def.name} finished!`, def.icon, 'good');
    this.saveNow();
    this.game.ui.updateResources();
  }

  private addBuildProgress(b: BuildingInst, amount: number, source: 'player' | 'citizen', c?: Citizen, rt?: CitizenRt, dt = 0): void {
    if (b.built || amount <= 0) return;
    b.progress = clamp(b.progress + amount, 0, 100);
    if (source === 'citizen' && rt && c) {
      rt.hammerT -= dt;
      if (rt.hammerT <= 0) {
        rt.hammerT = 0.34;
        const dx = rand(-26, 26);
        this.fx.burst(b.x + dx, b.y - 22 + rand(-8, 8), { count: 4, colors: ['#ffe2a6', '#bff6ff', '#fff7d6'], kind: 'square', speed: [60, 140], size: [2, 4], life: [0.25, 0.45], gravity: 200 });
        this.game.audio.sfx('build_tick', { volume: 0.22, pitch: rand(0.9, 1.15) });
      }
    }
    if (b.progress >= 100) this.completeBuilding(b);
  }

  private finishNodeGather(node: NodeInst, actor: 'player' | 'citizen', c?: Citizen): number {
    const st = this.game.state;
    let amount = 0;
    let key: ResourceKey = 'wood';
    if (node.kind === 'tree') {
      node.regrow = TREE_REGROW;
      node.maxRegrow = TREE_REGROW;
      key = 'wood';
      amount = TREE_WOOD;
      const camp = countBuilt(st, 'lumberCamp') > 0;
      if (camp) amount += 1;
      if (actor === 'citizen' && c?.id === 'bramble') amount += 1;
      this.fx.leaves(node.x, node.y - 70, actor === 'player' ? 12 : 8);
      this.fx.burst(node.x, node.y - 42, { count: 7, colors: ['#f0b46a', '#ffe2a6', '#c9854d'], kind: 'square', speed: [70, 190], size: [3, 5], life: [0.3, 0.6], gravity: 420 });
    } else {
      node.regrow = ROCK_REGROW;
      node.maxRegrow = ROCK_REGROW;
      key = 'stone';
      amount = ROCK_STONE;
      const quarry = countBuilt(st, 'coralQuarry') > 0;
      if (quarry) amount += 1;
      this.fx.burst(node.x, node.y - 30, { count: 10, colors: ['#ff9184', '#ffc0ae', '#ffe08a'], kind: 'square', speed: [80, 210], size: [3, 6], life: [0.3, 0.6], gravity: 380 });
    }
    this.nodeShake.set(node.id, Math.max(this.nodeShake.get(node.id) ?? 0, 0.5));
    addResources(st.resources, { [key]: amount });
    const info = RESOURCES[key];
    this.fx.text(node.x, node.y - 62, `+${amount} ${info.name}`, info.color, actor === 'player' ? 23 : 19);
    this.fx.ring(node.x, node.y - 20, info.color, 12, 52, 0.35, 3.5);
    this.game.audio.sfx(node.kind === 'tree' ? 'chop' : 'mine', { volume: actor === 'player' ? 0.85 : 0.35, pitch: rand(0.92, 1.08) });
    this.game.audio.sfx('pickup', { volume: actor === 'player' ? 0.6 : 0.22, pitch: node.kind === 'tree' ? 1.1 : 0.95 });
    st.stats.gathered += 1;
    this.markDirty();
    this.game.ui.updateResources();
    return amount;
  }

  private plotActionFor(plot: Plot): 'plant' | 'water' | 'harvest' | 'grow' {
    if (!plot.planted) return 'plant';
    if (isPlotRipe(plot)) return 'harvest';
    if (!plot.watered) return 'water';
    return 'grow';
  }

  private applyPlotAction(plot: Plot, actor: 'player' | 'citizen', quiet = false): number {
    const st = this.game.state;
    const act = this.plotActionFor(plot);
    const crop = CROPS[plot.kind];
    const vol = actor === 'player' ? 0.8 : 0.28;
    if (act === 'plant') {
      plot.planted = true;
      plot.growth = 0;
      plot.watered = false;
      plot.bonus = false;
      this.fx.leaves(plot.x, plot.y - 8, 6, plot.kind === 'sun' ? ['#8be08a', '#d8f38a'] : ['#a9c9ff', '#e3f1ff']);
      this.fx.ring(plot.x, plot.y, crop.color, 8, 34, 0.3, 3);
      this.fx.text(plot.x, plot.y - 40, 'Planted', crop.color, 17);
      this.game.audio.sfx('plant', { volume: vol, pitch: rand(0.95, 1.1) });
      this.markDirty();
      return 0;
    }
    if (act === 'water') {
      plot.watered = true;
      plot.bonus = true;
      this.fx.drops(plot.x, plot.y - 16, 10, ['#8cecff', '#c8f8ff', '#d8fbff']);
      this.fx.ring(plot.x, plot.y + 2, '#8cecff', 8, 42, 0.4, 3.5);
      this.fx.glow(plot.x, plot.y - 6, '#8cecff', 44, 0.45);
      this.fx.text(plot.x, plot.y - 42, '+55% growth', '#bff6ff', 17);
      this.game.audio.sfx('water', { volume: vol, pitch: rand(0.95, 1.1) });
      this.markDirty();
      return 0;
    }
    if (act === 'harvest') {
      const yieldAmt = crop.yieldBase + (plot.bonus ? 1 : 0);
      plot.planted = false;
      plot.growth = 0;
      plot.watered = false;
      plot.bonus = false;
      addResources(st.resources, { [crop.resource]: yieldAmt });
      const res = RESOURCES[crop.resource];
      this.fx.stars(plot.x, plot.y - 28, 10, [crop.color, crop.color2, '#fff7d6'], 180);
      this.fx.ring(plot.x, plot.y, crop.color, 10, 54, 0.4, 4);
      this.fx.text(plot.x, plot.y - 50, `+${yieldAmt} ${res.name}`, res.color, actor === 'player' ? 23 : 19);
      this.game.audio.sfx('harvest', { volume: vol + 0.05, pitch: rand(0.95, 1.08) });
      this.game.audio.sfx('pickup', { volume: vol * 0.55, pitch: 1.15 });
      this.markDirty();
      this.game.ui.updateResources();
      return yieldAmt;
    }
    if (actor === 'player' && !quiet) {
      const left = Math.max(0, crop.growTime - plot.growth);
      this.fx.text(plot.x, plot.y - 42, `${Math.ceil(left)}s left`, '#d8f1e8', 16);
    }
    return 0;
  }

  // ── Player actions ─────────────────────────────────────────────────────────
  private startAttack(): void {
    const st = this.game.state;
    const w = this.game.state.unlockedWeapons.includes(st.equippedWeapon) ? this.game.state.equippedWeapon : 'tideblade';
    const def = this.weaponDef();
    const p = this.player;
    const n = (p.comboExpire > 0 && p.combo > 0 && p.combo < 3 ? p.combo + 1 : 1) as 1 | 2 | 3;
    p.combo = n;
    p.comboExpire = 0;
    const aim = this.aimPoint();
    const dir = angleTo(p.x, p.y - 24, aim.x, aim.y);
    p.attack = { t: 0, dir, n, swingTime: def.swingTime, recover: def.recover, weapon: def };
    p.facing = Math.cos(dir) >= 0 ? 1 : -1;
    p.attackBuffer = 0;
    const kind = def.id === 'coralCrusher' ? 'heavy' : def.id === 'tidecallerTrident' ? 'thrust' : n === 3 ? 'attack3' : n === 2 ? 'attack2' : 'attack1';
    this.game.audio.sfx(kind, { volume: n === 3 ? 0.75 : 0.55, pitch: rand(0.96, 1.06) });
    void w;
  }

  private weaponDef(): WeaponDef {
    const st = this.game.state;
    // imported lazily through data to avoid extra imports in the hot path
    return WEAPONS_CACHE[st.equippedWeapon] ?? WEAPONS_CACHE.tideblade;
  }

  private aimPoint(): { x: number; y: number } {
    const f = this.game.controls.frame(0);
    if (f.aimActive) return { x: this.player.x + f.aimX * 280, y: this.player.y - 20 + f.aimY * 220 };
    return { x: this.game.input.mouse.x + this.cam.x, y: this.game.input.mouse.y + this.cam.y };
  }

  private aimFor(body: PlayerState, frame: ControlFrame): { x: number; y: number } {
    if (frame.aimActive) return { x: body.x + frame.aimX * 280, y: body.y - 20 + frame.aimY * 220 };
    if (frame.moveX || frame.moveY) return { x: body.x + frame.moveX * 220, y: body.y - 20 + frame.moveY * 180 };
    return { x: body.aimX, y: body.aimY };
  }

  private tryDash(mv: { x: number; y: number }): void {
    const p = this.player;
    if (p.dashCd > 0) return;
    const aim = this.aimPoint();
    let dx = mv.x;
    let dy = mv.y;
    if (dx === 0 && dy === 0) {
      const a = angleTo(p.x, p.y - 20, aim.x, aim.y);
      dx = Math.cos(a);
      dy = Math.sin(a);
    }
    p.dashDirX = dx;
    p.dashDirY = dy;
    p.dashT = PLAYER_BASE_STATS.dashTime;
    p.dashCd = PLAYER_BASE_STATS.dashCooldown;
    p.channel = null;
    if (p.attack) {
      p.attack = null;
      p.comboExpire = 0.45;
    }
    this.fx.bubbles(p.x, p.y - 28, 6);
    this.fx.ring(p.x, p.y - 20, '#8cecff', 12, 44, 0.25, 3);
    this.game.audio.sfx('dash', { volume: 0.55, pitch: rand(0.96, 1.08) });
  }

  private trySnack(): void {
    const p = this.player;
    const st = this.game.state;
    if (p.snackCd > 0) return;
    if (p.hp >= p.maxHp) {
      this.fx.text(p.x, p.y - 86, 'Feeling great!', '#d9ffe0', 19);
      return;
    }
    if (st.resources.berry <= 0) {
      this.fx.text(p.x, p.y - 86, 'No Sunberries!', '#ffcfc8', 19);
      this.game.audio.sfx('deny', { volume: 0.5 });
      return;
    }
    st.resources.berry -= 1;
    const heal = Math.min(TIDE_SNACK_HEAL, p.maxHp - p.hp);
    p.hp += heal;
    p.snackCd = PLAYER_BASE_STATS.snackCooldown;
    this.fx.stars(p.x, p.y - 46, 8, ['#ffbe4d', '#fff3c4', '#8be08a'], 120);
    this.fx.text(p.x, p.y - 88, `+${Math.round(heal)} HP`, '#b6ffbf', 22);
    this.game.audio.sfx('heal', { volume: 0.6 });
    this.markDirty();
    this.game.ui.updateResources();
  }

  private startChannel(node: NodeInst): void {
    this.player.channel = { nodeId: node.id, t: 0, dur: 0.72, nextFx: 0.06 };
    this.player.facing = node.x >= this.player.x ? 1 : -1;
  }

  private updatePlayer(dt: number): void {
    const frame = this.game.controls.frame(0);
    const p = this.player;
    const st = this.game.state;
    const aim = this.aimPoint();
    p.aimX = aim.x;
    p.aimY = aim.y;

    p.dashCd = Math.max(0, p.dashCd - dt);
    p.snackCd = Math.max(0, p.snackCd - dt);
    p.blinkAt -= dt;
    if (p.blinkAt < -0.12) p.blinkAt = rand(2.2, 4.2);

    const mv = { x: frame.moveX, y: frame.moveY };
    const moving = mv.x !== 0 || mv.y !== 0;

    // Channeling blocks movement; moving or dashing/attacking cancels it.
    if (p.channel) {
      const wantsCancel = moving || frame.attackPressed || frame.dashPressed || p.dashT > 0;
      if (wantsCancel) {
        p.channel = null;
      } else {
        const node = st.nodes.find((n) => n.id === p.channel!.nodeId);
        if (!node || node.regrow > 0) {
          p.channel = null;
        } else {
          p.channel.t += dt;
          p.facing = node.x >= p.x ? 1 : -1;
          if (p.channel.t >= p.channel.nextFx) {
            p.channel.nextFx += 0.21;
            this.nodeShake.set(node.id, 0.55);
            const hitY = node.kind === 'tree' ? node.y - 42 : node.y - 26;
            this.fx.burst(node.x + rand(-6, 6), hitY, {
              count: 5,
              colors: node.kind === 'tree' ? ['#f0b46a', '#8be08a', '#ffe2a6'] : ['#ff9184', '#ffc0ae', '#ffe08a'],
              kind: node.kind === 'tree' ? 'leaf' : 'square',
              speed: [70, 180],
              size: [3, 6],
              life: [0.3, 0.55],
              gravity: 300,
            });
            this.game.audio.sfx(node.kind === 'tree' ? 'chop' : 'mine', { volume: 0.42, pitch: rand(0.92, 1.12) });
          }
          if (p.channel.t >= p.channel.dur) {
            p.channel = null;
            this.finishNodeGather(node, 'player');
          }
          p.moving = false;
          return;
        }
      }
    }

    // Dash input
    if (frame.dashPressed) {
      this.tryDash(mv);
    }

    // Movement
    if (p.dashT > 0) {
      p.dashT -= dt;
      const step = PLAYER_BASE_STATS.dashSpeed * dt;
      p.x += p.dashDirX * step;
      p.y += p.dashDirY * step;
      if (Math.random() < 0.6) this.fx.bubbles(p.x, p.y - 26, 1, ['#8cecff', '#c8f8ff']);
    } else if (moving) {
      const w = this.weaponDef();
      const slow = p.attack ? w.speedMult : 1;
      const speed = PLAYER_BASE_STATS.speed * (1 + getMoveSpeedBonus(st)) * slow;
      p.x += mv.x * speed * dt;
      p.y += mv.y * speed * dt;
      if (!p.attack) p.facing = mv.x !== 0 ? Math.sign(mv.x) : p.facing;
    }
    p.moving = moving || p.dashT > 0;

    // Collide with world
    this.resolvePlayerCollisions(p);

    // Attack buffer: mouse click, bound key, or a controller trigger
    if (!this.placement && frame.attackPressed) {
      p.attackBuffer = PLAYER_BASE_STATS.attackBuffer;
    }
    if (!this.placement && frame.attackHeld) {
      if (!p.attack || p.attack.t >= p.attack.swingTime) p.attackBuffer = Math.max(p.attackBuffer, 0.12);
    }
    if (p.attackBuffer > 0) {
      p.attackBuffer = Math.max(0, p.attackBuffer - dt);
      const a = p.attack;
      const canStart = !a || a.t >= a.swingTime + a.recover * 0.32;
      if (canStart) {
        p.attackBuffer = 0;
        this.startAttack();
      }
    }
    if (p.attack) {
      const a = p.attack;
      a.t += dt;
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
  }

  private makeBuddy(slot: number, look: { name: string; species: Species; color: string }): TownBuddy {
    const max = getMaxHp(this.game.state);
    return {
      slot,
      name: look.name,
      color: look.color,
      species: look.species,
      x: this.player.x + (slot - 2) * 46,
      y: this.player.y + 28,
      facing: 1,
      hp: max,
      maxHp: max,
      attack: null,
      attackBuffer: 0,
      combo: 0,
      comboExpire: 0,
      dashT: 0,
      dashCd: 0,
      dashDirX: 0,
      dashDirY: 0,
      snackCd: 0,
      channel: null,
      moving: false,
      blinkAt: 1.2 + slot * 0.3,
      hammerT: 0,
      aimX: this.player.x + 80,
      aimY: this.player.y,
    };
  }

  private syncBuddies(): void {
    const want = this.game.controls.joined().filter((s) => s.slot > 0);
    const keep = new Set(want.map((s) => s.slot));
    this.coop = this.coop.filter((b) => keep.has(b.slot));
    for (const s of want) {
      if (this.coop.some((b) => b.slot === s.slot)) continue;
      this.coop.push(this.makeBuddy(s.slot, s));
    }
  }

  private updateBuddies(dt: number): void {
    this.syncBuddies();
    for (const b of this.coop) this.updateBuddy(b, this.game.controls.frame(b.slot), dt);
  }

  private updateBuddy(p: TownBuddy, frame: ControlFrame, dt: number): void {
    const st = this.game.state;
    const aim = this.aimFor(p, frame);
    p.aimX = aim.x;
    p.aimY = aim.y;
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.snackCd = Math.max(0, p.snackCd - dt);
    p.blinkAt -= dt;
    if (p.blinkAt < -0.12) p.blinkAt = rand(2.2, 4.4);
    const mv = { x: frame.moveX, y: frame.moveY };
    const moving = mv.x !== 0 || mv.y !== 0;
    if (p.channel) {
      if (moving || frame.attackPressed || frame.dashPressed) p.channel = null;
      else {
        const node = st.nodes.find((n) => n.id === p.channel!.nodeId);
        if (!node || node.regrow > 0) p.channel = null;
        else {
          p.channel.t += dt;
          p.facing = node.x >= p.x ? 1 : -1;
          if (p.channel.t >= p.channel.dur) {
            p.channel = null;
            this.finishNodeGather(node, 'player');
          }
          p.moving = false;
          return;
        }
      }
    }
    if (frame.dashPressed && p.dashCd <= 0) {
      let dx = mv.x;
      let dy = mv.y;
      if (dx === 0 && dy === 0) {
        const a = angleTo(p.x, p.y - 20, aim.x, aim.y);
        dx = Math.cos(a);
        dy = Math.sin(a);
      }
      p.dashDirX = dx;
      p.dashDirY = dy;
      p.dashT = PLAYER_BASE_STATS.dashTime;
      p.dashCd = PLAYER_BASE_STATS.dashCooldown;
      this.fx.bubbles(p.x, p.y - 28, 5);
      this.game.audio.sfx('dash', { volume: 0.4, pitch: rand(1.02, 1.14) });
    }
    if (p.dashT > 0) {
      p.dashT -= dt;
      p.x += p.dashDirX * PLAYER_BASE_STATS.dashSpeed * dt;
      p.y += p.dashDirY * PLAYER_BASE_STATS.dashSpeed * dt;
    } else if (moving) {
      const speed = PLAYER_BASE_STATS.speed * (1 + getMoveSpeedBonus(st));
      p.x += mv.x * speed * dt;
      p.y += mv.y * speed * dt;
      if (mv.x !== 0) p.facing = Math.sign(mv.x);
    }
    p.moving = moving || p.dashT > 0;
    this.resolvePlayerCollisions(p);
    if (frame.attackPressed) p.attackBuffer = PLAYER_BASE_STATS.attackBuffer;
    if (frame.attackHeld && (!p.attack || p.attack.t >= p.attack.swingTime)) p.attackBuffer = Math.max(p.attackBuffer, 0.12);
    if (p.attackBuffer > 0) {
      p.attackBuffer = Math.max(0, p.attackBuffer - dt);
      if (!p.attack || p.attack.t >= p.attack.swingTime + p.attack.recover * 0.32) {
        p.attackBuffer = 0;
        const def = this.weaponDef();
        const n = (p.comboExpire > 0 && p.combo > 0 && p.combo < 3 ? p.combo + 1 : 1) as 1 | 2 | 3;
        p.combo = n;
        p.comboExpire = 0;
        const dir = angleTo(p.x, p.y - 24, aim.x, aim.y);
        p.attack = { t: 0, dir, n, swingTime: def.swingTime, recover: def.recover, weapon: def };
        p.facing = Math.cos(dir) >= 0 ? 1 : -1;
        this.game.audio.sfx(n === 3 ? 'attack3' : 'attack1', { volume: 0.35, pitch: rand(1.02, 1.12) });
      }
    }
    if (p.attack) {
      p.attack.t += dt;
      if (p.attack.t >= p.attack.swingTime + p.attack.recover) {
        p.attack = null;
        p.comboExpire = PLAYER_BASE_STATS.comboWindow;
      }
    } else if (p.comboExpire > 0) {
      p.comboExpire -= dt;
      if (p.comboExpire <= 0) p.combo = 0;
    }
    if (frame.snackPressed) this.snackBody(p);
    if (frame.interactPressed) this.interactBody(p);
    if (frame.interactHeld) {
      const near = this.nearFor(p.x, p.y);
      if (near?.kind === 'scaffold' && !near.building.built) {
        p.facing = near.building.x >= p.x ? 1 : -1;
        this.addBuildProgress(near.building, 11.5 * dt, 'player');
      }
    }
  }

  private snackBody(p: PlayerState): void {
    const st = this.game.state;
    if (p.snackCd > 0 || p.hp >= p.maxHp) return;
    if (st.resources.berry <= 0) {
      this.fx.text(p.x, p.y - 86, 'No Sunberries!', '#ffcfc8', 18);
      return;
    }
    st.resources.berry -= 1;
    const heal = Math.min(TIDE_SNACK_HEAL, p.maxHp - p.hp);
    p.hp += heal;
    p.snackCd = PLAYER_BASE_STATS.snackCooldown;
    this.fx.text(p.x, p.y - 88, `+${Math.round(heal)} HP`, '#b6ffbf', 20);
    this.game.audio.sfx('heal', { volume: 0.45 });
    this.markDirty();
    this.game.ui.updateResources();
  }

  private resolvePlayerCollisions(p: PlayerState): void {
    const cols = this.frameColliders;
    for (let iter = 0; iter < 2; iter++) {
      for (const c of cols) {
        const dx = p.x - c.x;
        const dy = p.y - c.y;
        const rr = c.r + 16;
        const d2 = dx * dx + dy * dy;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 0.001;
          p.x = c.x + (dx / d) * rr;
          p.y = c.y + (dy / d) * rr;
        }
      }
      // Terrace boundary
      const cx = TOWN_CENTER.x;
      const cy = TOWN_CENTER.y;
      const rx = TOWN_RX - 26;
      const ry = TOWN_RY - 26;
      const nx = (p.x - cx) / rx;
      const ny = (p.y - cy) / ry;
      const n2 = nx * nx + ny * ny;
      if (n2 > 1) {
        const k = 1 / Math.sqrt(n2);
        p.x = cx + (p.x - cx) * k;
        p.y = cy + (p.y - cy) * k;
      }
    }
  }

  private frameColliders: Collider[] = [];

  private buildColliders(excludeUid?: string): Collider[] {
    const st = this.game.state;
    const out: Collider[] = [];
    for (const lm of Object.values(LANDMARKS)) {
      out.push({ x: lm.x, y: lm.y, r: lm.colliderR, uid: `lm-${lm.id}` });
    }
    for (const b of st.buildings) {
      if (b.uid === excludeUid) continue;
      const r = b.built ? (b.type === 'kelpPlot' || b.type === 'moonPlot' ? 64 : 48) : 42;
      out.push({ x: b.x, y: b.y, r, uid: b.uid });
    }
    for (const n of st.nodes) {
      if (n.regrow > 0) continue;
      out.push({ x: n.x, y: n.y, r: n.kind === 'tree' ? 22 : 27, uid: n.id });
    }
    return out;
  }

  private pointBlocked(x: number, y: number, pad: number, excludeUid?: string): boolean {
    for (const c of this.buildColliders(excludeUid)) {
      if (dist(x, y, c.x, c.y) < c.r + pad) return true;
    }
    return false;
  }

  // ── Interaction discovery ──────────────────────────────────────────────────
  private nearFor(x: number, y: number): NearInfo | null {
    const st = this.game.state;
    const cands: NearInfo[] = [];
    for (const plot of st.plots) {
      const d = dist(x, y - 8, plot.x, plot.y);
      if (d < 92) cands.push({ kind: 'plot', plot, action: this.plotActionFor(plot), score: d / 92 });
    }
    for (const n of st.nodes) {
      if (n.regrow > 0) continue;
      const d = dist(x, y, n.x, n.y);
      if (d < 78) cands.push({ kind: 'node', node: n, score: d / 78 });
    }
    for (const b of st.buildings) {
      if (b.built) continue;
      const d = dist(x, y, b.x, b.y);
      if (d < 88) cands.push({ kind: 'scaffold', building: b, score: d / 88 });
    }
    for (const id of ['lift', 'nest', 'altar'] as const) {
      const lm = LANDMARKS[id];
      const d = dist(x, y, lm.x, lm.y);
      if (d < lm.radius) cands.push({ kind: 'landmark', id, score: d / lm.radius });
    }
    cands.sort((a, b) => a.score - b.score);
    return cands[0] ?? null;
  }

  private interactBody(p: TownBuddy): void {
    if (p.channel || this.placement) return;
    const near = this.nearFor(p.x, p.y);
    if (!near) return;
    if (near.kind === 'landmark') {
      if (near.id === 'lift') this.game.ui.openModal('lift');
      else if (near.id === 'nest') this.game.hatchEgg();
      else this.game.ui.openModal('altar');
      this.game.audio.sfx('click');
      return;
    }
    if (near.kind === 'plot') {
      this.applyPlotAction(near.plot, 'player');
      return;
    }
    if (near.kind === 'node') {
      p.channel = { nodeId: near.node.id, t: 0, dur: 0.72, nextFx: 0.06 };
      p.facing = near.node.x >= p.x ? 1 : -1;
    }
  }

  private computeNear(): void {
    const p = this.player;
    const st = this.game.state;
    const cands: NearInfo[] = [];
    // Plots
    for (const plot of st.plots) {
      const d = dist(p.x, p.y - 8, plot.x, plot.y);
      if (d < 92) {
        const act = this.plotActionFor(plot);
        const score = d / 92 + (act === 'harvest' ? -0.12 : act === 'water' ? -0.04 : act === 'grow' ? 0.22 : 0);
        cands.push({ kind: 'plot', plot, action: act, score });
      }
    }
    // Nodes
    for (const n of st.nodes) {
      if (n.regrow > 0) continue;
      const rr = n.kind === 'tree' ? 96 : 90;
      const d = dist(p.x, p.y - 8, n.x, n.y);
      if (d < rr) cands.push({ kind: 'node', node: n, score: d / rr + 0.02 });
    }
    // Scaffolds
    for (const b of st.buildings) {
      if (b.built) continue;
      const d = dist(p.x, p.y - 8, b.x, b.y);
      if (d < 108) cands.push({ kind: 'scaffold', building: b, score: d / 108 - 0.06 });
    }
    // Landmarks
    for (const lm of Object.values(LANDMARKS)) {
      const d = dist(p.x, p.y, lm.interactX, lm.interactY);
      if (d < lm.radius) cands.push({ kind: 'landmark', id: lm.id, score: d / lm.radius + 0.05 });
    }
    cands.sort((a, b) => a.score - b.score);
    this.near = cands[0] ?? null;
  }

  private nearPrompt(): InteractPrompt | null {
    const near = this.near;
    const st = this.game.state;
    if (!near) return null;
    if (near.kind === 'landmark') {
      if (near.id === 'lift') {
        return { key: 'F', text: 'Ride the Tide Lift', sub: st.surfaceUnlocked ? 'The Surface is calling' : 'Descend into the depths', tone: 'gold' };
      }
      if (near.id === 'nest') {
        if (st.eggs.length > 0) {
          return { key: 'F', text: 'Hatch the rescued egg', sub: 'A new friend is waiting to meet you', tone: 'gold' };
        }
        return { key: 'F', text: 'Visit the Brood Nest', sub: 'No eggs waiting — guardians hold the next one', tone: 'normal' };
      }
      return { key: 'F', text: 'Visit the Tide Altar', sub: 'Craft weapons, powers & pearl blessings', tone: 'gold' };
    }
    if (near.kind === 'plot') {
      const plot = near.plot;
      const crop = CROPS[plot.kind];
      if (near.action === 'plant') {
        return { key: 'F', text: `Plant ${crop.name}`, sub: `Free seeds · grows in ${crop.growTime}s`, tone: 'normal' };
      }
      if (near.action === 'water') {
        return { key: 'F', text: `Water ${crop.name}`, sub: '+55% growth speed and +1 harvest', tone: 'normal' };
      }
      if (near.action === 'harvest') {
        const y = crop.yieldBase + (plot.bonus ? 1 : 0);
        return { key: 'F', text: `Harvest ${crop.name}`, sub: `+${y} ${RESOURCES[crop.resource].name}${plot.bonus ? ' (watered bonus)' : ''}`, tone: 'gold' };
      }
      const left = Math.max(0, crop.growTime - plot.growth);
      return { key: null, text: `${crop.name} growing · ${Math.ceil(left)}s`, sub: 'Watered — growing faster', tone: 'muted' };
    }
    if (near.kind === 'node') {
      const tree = near.node.kind === 'tree';
      if (tree) {
        const bonus = countBuilt(st, 'lumberCamp') > 0 ? 1 : 0;
        return {
          key: 'F',
          text: 'Gather Kelpwood',
          sub: `Kelpwood Tree · +${TREE_WOOD + bonus} Shellwood${bonus ? ' (camp bonus)' : ''}`,
          tone: 'normal',
        };
      }
      const bonus = countBuilt(st, 'coralQuarry') > 0 ? 1 : 0;
      return {
        key: 'F',
        text: 'Mine Coralstone',
        sub: `Reef Outcrop · +${ROCK_STONE + bonus} Coralstone${bonus ? ' (quarry bonus)' : ''}`,
        tone: 'normal',
      };
    }
    const def = BUILDINGS[near.building.type];
    return { key: 'F', text: `Help build ${def.name}`, sub: 'Hold F to hammer alongside your builders', tone: 'normal' };
  }

  private interact(): void {
    if (this.player.channel || this.placement) return;
    const near = this.near;
    if (!near) return;
    const st = this.game.state;
    if (near.kind === 'landmark') {
      if (near.id === 'lift') {
        this.game.audio.sfx('click');
        this.game.ui.openModal('lift');
      } else if (near.id === 'nest') {
        if (st.eggs.length > 0) {
          this.game.hatchEgg();
        } else {
          this.game.audio.sfx('egg', { volume: 0.5 });
          this.fx.text(LANDMARKS.nest.x, LANDMARKS.nest.y - 112, 'The nest is quiet…', '#d8f1e8', 19);
          this.game.ui.toast('No eggs waiting. Defeat a Depth Guardian to rescue one!', 'egg', 'info');
        }
      } else if (near.id === 'altar') {
        this.game.audio.sfx('click');
        this.game.ui.openModal('altar');
      }
      return;
    }
    if (near.kind === 'plot') {
      this.applyPlotAction(near.plot, 'player');
      return;
    }
    if (near.kind === 'node') {
      this.startChannel(near.node);
    }
  }

  // ── Citizens simulation ────────────────────────────────────────────────────
  private workBonus(): number {
    const st = this.game.state;
    const lanterns = countBuilt(st, 'tideLantern');
    const aurelia = hasCitizen(st, 'aurelia') ? 1.15 : 1;
    return (1 + lanterns * 0.15) * aurelia;
  }

  private isClaimed(key: string, selfId: string): boolean {
    for (const [id, rt] of this.citizensRt) {
      if (id === selfId) continue;
      if (rt.targetKey === key && (rt.state === 'goto' || rt.state === 'work')) {
        const other = this.game.state.citizens.find((c) => c.id === id);
        if (other && other.job !== 'build') return true;
      }
    }
    return false;
  }

  private findActionTarget(c: Citizen, rt: CitizenRt, job: Job): ActionTarget | null {
    const st = this.game.state;
    let best: ActionTarget | null = null;
    let bestScore = Infinity;
    if (job === 'farm') {
      const mod = this.workBonus() * (c.id === 'pip' ? 1.25 : 1);
      for (const plot of st.plots) {
        const act = this.plotActionFor(plot);
        if (act === 'grow') continue;
        const key = plot.id;
        if (this.isClaimed(key, c.id) && rt.targetKey !== key) continue;
        const keepBonus = rt.targetKey === key ? -60 : 0;
        const d = dist(rt.x, rt.y, plot.x, plot.y + 74);
        const pri = act === 'harvest' ? -150 : act === 'water' ? -56 : 0;
        const score = d + pri + keepBonus;
        if (score < bestScore) {
          const base = act === 'water' ? 0.78 : act === 'harvest' ? 0.62 : 0.5;
          bestScore = score;
          best = { key, sx: plot.x, sy: plot.y + 74, dur: base / mod, action: act, face: 1, kind: 'plot', plot };
        }
      }
    } else if (job === 'lumber' || job === 'mine') {
      const wantKind = job === 'lumber' ? 'tree' : 'rock';
      const camp = job === 'lumber' && countBuilt(st, 'lumberCamp') > 0;
      const quarry = job === 'mine' && countBuilt(st, 'coralQuarry') > 0;
      const mod = this.workBonus() * (camp || quarry ? 1.4 : 1) * (job === 'lumber' && c.id === 'bramble' ? 1.25 : 1);
      for (const n of st.nodes) {
        if (n.kind !== wantKind || n.regrow > 0) continue;
        const key = n.id;
        if (this.isClaimed(key, c.id) && rt.targetKey !== key) continue;
        const keepBonus = rt.targetKey === key ? -60 : 0;
        const sx = n.x;
        const sy = n.y + (n.kind === 'tree' ? 54 : 48);
        const d = dist(rt.x, rt.y, sx, sy);
        const score = d + keepBonus;
        if (score < bestScore) {
          bestScore = score;
          best = { key, sx, sy, dur: (n.kind === 'tree' ? 1.55 : 1.7) / mod, action: wantKind === 'tree' ? 'chop' : 'mine', face: 1, kind: 'node', node: n };
        }
      }
    }
    return best;
  }

  private updateCitizen(c: Citizen, rt: CitizenRt, dt: number): void {
    const st = this.game.state;
    if (rt.lastJob !== c.job) {
      rt.lastJob = c.job;
      rt.targetKey = null;
      rt.state = 'roamIdle';
      rt.roamT = 0.15;
      rt.moving = false;
    }
    const job = c.job;

    // Claimed working states
    if (rt.state === 'work') {
      this.updateCitizenWork(c, rt, dt);
      return;
    }
    if (rt.state === 'buildWork') {
      this.updateCitizenBuild(c, rt, dt);
      return;
    }

    if (job === 'build') {
      this.updateCitizenBuildApproach(c, rt, dt);
      return;
    }

    if (job === 'farm' || job === 'lumber' || job === 'mine') {
      const target = this.findActionTarget(c, rt, job);
      if (target) {
        rt.targetKey = target.key;
        rt.tx = target.sx;
        rt.ty = target.sy;
        rt.action = target.action;
        rt.workDur = target.dur;
        rt.facing = target.sx >= rt.x ? 1 : -1;
        const arrived = this.moveCitizen(rt, target.sx, target.sy, 150, dt, 7);
        if (arrived) {
          rt.moving = false;
          rt.state = 'work';
          rt.workT = 0;
        } else {
          rt.moving = true;
          rt.state = 'goto';
        }
        return;
      }
      rt.targetKey = null;
    }

    // Roam / patrol
    if (rt.state !== 'roamMove' && rt.state !== 'roamIdle') {
      rt.state = 'roamIdle';
      rt.roamT = 0.3;
    }
    if (rt.state === 'roamIdle') {
      rt.moving = false;
      rt.roamT -= dt;
      if (rt.roamT <= 0) {
        this.chooseRoamTarget(c, rt, job);
        rt.state = 'roamMove';
      }
      return;
    }
    const arrived = this.moveCitizen(rt, rt.tx, rt.ty, job === 'guard' ? 76 : 70, dt, 6);
    rt.moving = !arrived;
    if (arrived) {
      rt.state = 'roamIdle';
      rt.roamT = rand(1.0, 2.6);
    }
  }

  private updateCitizenWork(c: Citizen, rt: CitizenRt, dt: number): void {
    const st = this.game.state;
    const key = rt.targetKey;
    if (!key) {
      this.resetCitizenTask(rt);
      return;
    }
    if (c.job === 'farm') {
      const plot = st.plots.find((p) => p.id === key);
      const valid =
        plot &&
        ((rt.action === 'harvest' && this.plotActionFor(plot) === 'harvest') ||
          (rt.action === 'water' && plot.planted && !isPlotRipe(plot) && !plot.watered) ||
          (rt.action === 'plant' && !plot.planted));
      if (!plot || !valid) {
        this.resetCitizenTask(rt);
        return;
      }
      rt.moving = false;
      rt.facing = plot.x >= rt.x ? 1 : -1;
      rt.workT += dt;
      if (rt.workT >= rt.workDur) {
        this.applyPlotAction(plot, 'citizen', true);
        this.resetCitizenTask(rt);
        rt.roamT = 0.1;
      }
      return;
    }
    // lumber / mine
    const node = st.nodes.find((n) => n.id === key);
    if (!node || node.regrow > 0 || (c.job === 'lumber' && node.kind !== 'tree') || (c.job === 'mine' && node.kind !== 'rock')) {
      this.resetCitizenTask(rt);
      return;
    }
    rt.moving = false;
    rt.facing = node.x >= rt.x ? 1 : -1;
    rt.workT += dt;
    if (rt.workT >= rt.workDur) {
      this.finishNodeGather(node, 'citizen', c);
      this.resetCitizenTask(rt);
      rt.roamT = 0.1;
    }
  }

  private resetCitizenTask(rt: CitizenRt): void {
    rt.state = 'roamIdle';
    rt.targetKey = null;
    rt.action = null;
    rt.workT = 0;
    rt.moving = false;
  }

  private findBuildStand(b: BuildingInst): { x: number; y: number } {
    // Prefer standing in front (south) of the blueprint, then try around it.
    const angles = [90, 70, 110, 45, 135, 20, 160, 0, 180, 290, 250, 90];
    for (const deg of angles) {
      const a = (deg * Math.PI) / 180;
      const x = b.x + Math.cos(a) * 70;
      const y = b.y + Math.sin(a) * 62;
      if (!insideEllipse(x, y, TOWN_CENTER.x, TOWN_CENTER.y, TOWN_RX - 54, TOWN_RY - 54)) continue;
      if (!this.pointBlocked(x, y, 14, b.uid)) return { x, y };
    }
    return { x: b.x, y: b.y + 70 };
  }

  private updateCitizenBuildApproach(c: Citizen, rt: CitizenRt, dt: number): void {
    const st = this.game.state;
    let b = rt.targetKey ? st.buildings.find((x) => x.uid === rt.targetKey && !x.built) : undefined;
    if (!b) {
      let bestD = Infinity;
      for (const cand of st.buildings) {
        if (cand.built) continue;
        const d = dist(rt.x, rt.y, cand.x, cand.y);
        if (d < bestD) {
          bestD = d;
          b = cand;
        }
      }
      if (b) {
        rt.targetKey = b.uid;
        const sp = this.findBuildStand(b);
        rt.standX = sp.x;
        rt.standY = sp.y;
      }
    }
    if (b) {
      if (rt.standX === 0 && rt.standY === 0) {
        const sp = this.findBuildStand(b);
        rt.standX = sp.x;
        rt.standY = sp.y;
      }
      const dBuild = dist(rt.x, rt.y, b.x, b.y);
      if (dBuild > 98) {
        const arrived = this.moveCitizen(rt, rt.standX, rt.standY, 190, dt, 8);
        rt.facing = b.x >= rt.x ? 1 : -1;
        rt.moving = !arrived;
        rt.state = 'goto';
        if (arrived) {
          rt.moving = false;
          rt.state = 'buildWork';
          rt.hammerT = 0;
        }
      } else {
        rt.moving = false;
        rt.facing = b.x >= rt.x ? 1 : -1;
        rt.state = 'buildWork';
        rt.hammerT = 0;
      }
      return;
    }
    rt.targetKey = null;
    // No scaffolds: hang around town center
    if (rt.state !== 'roamMove' && rt.state !== 'roamIdle') {
      rt.state = 'roamIdle';
      rt.roamT = 0.2;
    }
    if (rt.state === 'roamIdle') {
      rt.moving = false;
      rt.roamT -= dt;
      if (rt.roamT <= 0) {
        this.chooseRoamTarget(c, rt, 'guard');
        rt.state = 'roamMove';
      }
    } else {
      const arrived = this.moveCitizen(rt, rt.tx, rt.ty, 75, dt, 6);
      rt.moving = !arrived;
      if (arrived) {
        rt.state = 'roamIdle';
        rt.roamT = rand(1.0, 2.4);
      }
    }
  }

  private updateCitizenBuild(c: Citizen, rt: CitizenRt, dt: number): void {
    const st = this.game.state;
    const b = rt.targetKey ? st.buildings.find((x) => x.uid === rt.targetKey) : undefined;
    if (!b || b.built) {
      rt.state = 'roamIdle';
      rt.targetKey = null;
      rt.roamT = 0.1;
      return;
    }
    rt.moving = false;
    rt.facing = b.x >= rt.x ? 1 : -1;
    if (dist(rt.x, rt.y, b.x, b.y) > 104) {
      rt.state = 'goto';
      return;
    }
    const mod = this.workBonus() * (c.id === 'cinder' ? 1.25 : 1);
    this.addBuildProgress(b, 12.5 * mod * dt, 'citizen', c, rt, dt);
    if (b.built) {
      rt.state = 'roamIdle';
      rt.targetKey = null;
      rt.roamT = 0.6;
    }
  }

  private chooseRoamTarget(c: Citizen, rt: CitizenRt, job: Job): void {
    const st = this.game.state;
    let ax = 960;
    let ay = 720;
    let radius = 150;
    if (job === 'farm') {
      ax = 650;
      ay = 790;
      radius = 150;
    } else if (job === 'guard' || job === 'build') {
      ax = 960;
      ay = 688;
      radius = 165;
    } else if (job === 'lumber' || job === 'mine') {
      const kind = job === 'lumber' ? 'tree' : 'rock';
      let best: NodeInst | null = null;
      let bestD = Infinity;
      for (const n of st.nodes) {
        if (n.kind !== kind) continue;
        const d = dist(rt.x, rt.y, n.x, n.y);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
      if (best) {
        ax = best.x;
        ay = best.y + 34;
        radius = 90;
      } else {
        ax = job === 'lumber' ? 380 : 1260;
        ay = job === 'lumber' ? 730 : 900;
        radius = 110;
      }
    } else {
      const zone = this.zoneForJob('idle', rt.seed * 10);
      ax = zone.x;
      ay = zone.y;
      radius = 130;
    }
    for (let i = 0; i < 10; i++) {
      const a = rand(0, TAU);
      const rr = Math.sqrt(Math.random()) * radius;
      const x = ax + Math.cos(a) * rr;
      const y = ay + Math.sin(a) * rr;
      if (!insideEllipse(x, y, TOWN_CENTER.x, TOWN_CENTER.y, TOWN_RX - 50, TOWN_RY - 50)) continue;
      if (this.pointBlocked(x, y, 14)) continue;
      rt.tx = x;
      rt.ty = y;
      return;
    }
    rt.tx = ax;
    rt.ty = ay;
  }

  /** Move citizen toward target; returns true on arrival. Resolves collisions & boundaries. */
  private moveCitizen(rt: CitizenRt, tx: number, ty: number, speed: number, dt: number, arriveDist: number): boolean {
    const dx = tx - rt.x;
    const dy = ty - rt.y;
    const d = Math.hypot(dx, dy);
    if (d <= arriveDist) return true;
    const step = Math.min(d, speed * dt);
    rt.x += (dx / d) * step;
    rt.y += (dy / d) * step;
    if (Math.abs(dx) > 2) rt.facing = dx >= 0 ? 1 : -1;
    // collide
    for (let iter = 0; iter < 2; iter++) {
      for (const c of this.frameColliders) {
        const cx = rt.x - c.x;
        const cy = rt.y - c.y;
        const rr = c.r + 11;
        const d2 = cx * cx + cy * cy;
        if (d2 < rr * rr) {
          const dd = Math.sqrt(d2) || 0.001;
          rt.x = c.x + (cx / dd) * rr;
          rt.y = c.y + (cy / dd) * rr;
        }
      }
      const nx = (rt.x - TOWN_CENTER.x) / (TOWN_RX - 32);
      const ny = (rt.y - TOWN_CENTER.y) / (TOWN_RY - 32);
      const n2 = nx * nx + ny * ny;
      if (n2 > 1) {
        const k = 1 / Math.sqrt(n2);
        rt.x = TOWN_CENTER.x + (rt.x - TOWN_CENTER.x) * k;
        rt.y = TOWN_CENTER.y + (rt.y - TOWN_CENTER.y) * k;
      }
    }
    return false;
  }

  // ── World simulation ───────────────────────────────────────────────────────
  private updateWorld(dt: number): void {
    const st = this.game.state;
    const lanterns = countBuilt(st, 'tideLantern');
    const aurelia = hasCitizen(st, 'aurelia') ? 1.15 : 1;

    // Crops
    for (const plot of st.plots) {
      if (!plot.planted) continue;
      const crop = CROPS[plot.kind];
      if (plot.growth >= crop.growTime) continue;
      const mult = (1 + lanterns * 0.15) * aurelia * (plot.watered ? 1.55 : 1);
      const prev = plot.growth;
      plot.growth = Math.min(crop.growTime, plot.growth + dt * mult);
      if (prev < crop.growTime && plot.growth >= crop.growTime) {
        this.fx.stars(plot.x, plot.y - 26, 7, [crop.color, crop.color2, '#fff7d6'], 110);
        this.fx.text(plot.x, plot.y - 52, 'Ripe!', crop.color, 18);
        this.game.audio.sfx('pickup', { volume: 0.22, pitch: 1.35 });
        this.markDirty();
      }
    }

    // Node regrowth + shake decay
    for (const n of st.nodes) {
      if (n.regrow > 0) {
        const prev = n.regrow;
        n.regrow = Math.max(0, n.regrow - dt);
        if (prev > 0 && n.regrow === 0) {
          this.fx.bubbles(n.x, n.y - 24, 5, ['#bff6ff', '#8be08a']);
          this.fx.ring(n.x, n.y - 22, '#bff6ff', 8, 48, 0.45, 3.5);
          this.game.audio.sfx('pickup', { volume: 0.16, pitch: 1.25 });
        }
      }
      const sh = this.nodeShake.get(n.id);
      if (sh !== undefined) {
        const nv = sh - dt * 2.8;
        if (nv <= 0) this.nodeShake.delete(n.id);
        else this.nodeShake.set(n.id, nv);
      }
    }

    // Pearl fountains
    for (const b of st.buildings) {
      if (!b.built || b.type !== 'pearlFountain') continue;
      let tm = this.fountainTimers.get(b.uid) ?? 0;
      tm += dt;
      if (tm >= FOUNTAIN_INTERVAL) {
        tm -= FOUNTAIN_INTERVAL;
        st.resources.pearl += 1;
        this.fx.bubbles(b.x, b.y - 70, 7, ['#ffe38a', '#bff6ff', '#fff7d6']);
        this.fx.stars(b.x, b.y - 82, 5, ['#ffe08a', '#fff7d6'], 90);
        this.fx.text(b.x, b.y - 112, '+1 Glowpearl', '#ffe38a', 20);
        this.game.audio.sfx('pearl', { volume: 0.45 });
        this.markDirty();
        this.game.ui.updateResources();
      }
      this.fountainTimers.set(b.uid, tm);
    }

    // Citizens
    this.frameColliders = this.buildColliders();
    for (const c of st.citizens) {
      let rt = this.citizensRt.get(c.id);
      if (!rt) {
        this.syncCitizens();
        rt = this.citizensRt.get(c.id);
      }
      if (rt) this.updateCitizen(c, rt, dt);
    }
  }

  // ── Main update ────────────────────────────────────────────────────────────
  update(dt: number): void {
    const input = this.game.input;
    const st = this.game.state;
    this.t += dt;
    st.stats.playSeconds += dt;
    this.frameColliders = this.buildColliders();
    this.syncPlayerStats();

    // Camera follows the whole couch, not just Lumi.
    this.syncBuddies();
    let gx = this.player.x;
    let gy = this.player.y;
    for (const b of this.coop) {
      gx += b.x;
      gy += b.y;
    }
    const nBodies = 1 + this.coop.length;
    const tx = clamp(gx / nBodies - 800, 0, TOWN_WORLD.w - 1600);
    const ty = clamp(gy / nBodies - 540, 0, 220);
    this.cam.x = damp(this.cam.x, tx, 5.5, dt);
    this.cam.y = damp(this.cam.y, ty, 4.5, dt);

    // Placement mode handles its own clicks
    this.updatePlacement();

    // Player update
    this.updatePlayer(dt);
    this.updateBuddies(dt);

    // Interactions & F / E press (bindings + controller A)
    this.computeNear();
    const fPressed = this.game.controls.frame(0).interactPressed;
    if (fPressed && !this.placement) {
      this.interact();
      // Recompute after interaction (e.g., harvest changed state)
      this.computeNear();
    }
    // Hold F to help build nearby scaffolds
    if (!this.placement && this.near?.kind === 'scaffold' && this.game.controls.frame(0).interactHeld && !this.player.channel) {
      const b = this.near.building;
      if (!b.built) {
        this.player.facing = b.x >= this.player.x ? 1 : -1;
        this.addBuildProgress(b, 11.5 * dt, 'player');
        this.player.hammerT = (this.player.hammerT ?? 0) - dt;
        if (this.player.hammerT <= 0) {
          this.player.hammerT = 0.22;
          this.fx.burst(b.x + rand(-24, 24), b.y - 20 + rand(-6, 6), { count: 4, colors: ['#ffe2a6', '#bff6ff', '#fff7d6'], kind: 'square', speed: [70, 150], size: [2, 4], life: [0.25, 0.45], gravity: 200 });
          this.game.audio.sfx('build_tick', { volume: 0.36, pitch: rand(0.9, 1.15) });
        }
        if (b.built) this.computeNear();
      }
    }

    this.updateWorld(dt);
    this.fx.update(dt);

    // Prompt UI (hidden while a modal is opening from the same frame's interaction)
    const prompt = this.nearPrompt();
    if (!this.game.ui.isModalOpen()) {
      this.game.ui.setInteractPrompt(this.placement ? { key: null, text: 'Click a glowing spot to build · Right-click or Esc to cancel', tone: 'muted' } : prompt);
    }

    // Autosave (debounced)
    this.saveTimer += dt;
    if (this.dirty && this.saveTimer > 2.2) {
      this.saveNow();
    } else if (this.saveTimer > 12) {
      this.saveTimer = 0;
      this.game.save();
    }
  }

  // Extra runtime field for hammer timing on player (kept loosely typed out of PlayerState literal above)
  // ── Rendering ──────────────────────────────────────────────────────────────
  render(ctx: CanvasRenderingContext2D): void {
    const st = this.game.state;
    const t = this.t;
    const camX = this.cam.x;
    const camY = this.cam.y;
    const objective: Objective = getTownObjective(st);

    ctx.drawImage(this.backdrop, -camX, -camY);
    drawTownSkyAmbient(ctx, t);

    ctx.save();
    ctx.translate(-camX, -camY);

    // Valid placement cells
    if (this.placement) {
      drawBuildGrid(ctx, this.validCells(this.placement.type), t);
    }

    const items: { y: number; draw: () => void }[] = [];
    // Landmarks
    items.push({ y: LANDMARKS.lift.y - 2, draw: () => drawLiftArt(ctx, t, { pulse: objective.target === 'lift' ? 1 : 0 }) });
    items.push({ y: LANDMARKS.nest.y, draw: () => drawNestArt(ctx, t, st.eggs) });
    items.push({ y: LANDMARKS.altar.y, draw: () => drawAltarArt(ctx, t, { glow: objective.target === 'altar' ? 1 : 0 }) });

    // Buildings
    for (const b of st.buildings) {
      const isPlot = b.type === 'kelpPlot' || b.type === 'moonPlot';
      items.push({ y: b.built ? (isPlot ? b.y - 8 : b.y + 10) : b.y + 26, draw: () => drawBuildingArt(ctx, b, t) });
    }
    // Plots (drawn above their tray)
    for (const plot of st.plots) {
      const highlight = this.near?.kind === 'plot' && this.near.plot.id === plot.id;
      items.push({ y: plot.y + 22, draw: () => drawPlotArt(ctx, plot, t, { highlight }) });
    }
    // Nodes
    for (const n of st.nodes) {
      const shake = this.nodeShake.get(n.id) ?? 0;
      items.push({ y: n.y + 4, draw: () => drawNodeArt(ctx, n, t, { shake }) });
    }
    // Citizens
    for (const c of st.citizens) {
      const rt = this.citizensRt.get(c.id);
      if (!rt) continue;
      items.push({
        y: rt.y,
        draw: () => this.drawCitizen(ctx, c, rt, t),
      });
    }
    // Players
    items.push({ y: this.player.y, draw: () => this.drawPlayer(ctx, t) });
    for (const b of this.coop) items.push({ y: b.y, draw: () => this.drawBuddy(ctx, b, t) });

    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();

    // Placement ghost
    if (this.placement) {
      drawPlacementGhost(ctx, this.placement.type, this.placement.x, this.placement.y, this.placement.valid, t);
    }

    // FX
    this.fx.draw(ctx);

    // Objective marker
    if (objective.target === 'lift') drawTownMarker(ctx, 960, 122, t, '#ffe08a');
    else if (objective.target === 'nest') drawTownMarker(ctx, 590, 322, t, '#ffe08a');
    else if (objective.target === 'altar') drawTownMarker(ctx, 1330, 316, t, '#ffe08a');

    ctx.restore();

    drawTownForeground(ctx, t);
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, t: number): void {
    const p = this.player;
    const aim = this.aimPoint();
    const dx = aim.x - p.x;
    const dy = aim.y - (p.y - 34);
    const len = Math.hypot(dx, dy) || 1;
    const lookX = clamp(dx / len, -1, 1);
    const lookY = clamp(dy / len, -1, 1);
    const walking = p.moving || p.dashT > 0;
    const blink = p.blinkAt < 0;
    const w = this.weaponDef();

    // Channel swing/shake
    let face = p.facing;
    if (p.channel) face = p.facing;
    if (p.attack) face = Math.cos(p.attack.dir) >= 0 ? 1 : -1;

    // Player rendering; turbo-dash ghost trails
    if (p.dashT > 0) {
      ctx.save();
      ctx.globalAlpha = 0.24;
      drawCreature(ctx, 'otter', p.x - p.dashDirX * 26, p.y - p.dashDirY * 26, { t, isPlayer: true, walking: true, facing: face, scale: 1.02, shadow: false });
      ctx.restore();
    }
    if (this.coop.length) this.drawSeatRing(ctx, p.x, p.y + 2, '#ffd27a');
    drawCreature(ctx, 'otter', p.x, p.y, {
      t,
      isPlayer: true,
      walking,
      facing: face,
      lookX,
      lookY,
      blink,
      shadow: true,
    });

    // Weapon & slash
    if (p.attack) {
      const a = p.attack;
      const prog = clamp(a.t / a.swingTime, 0, 1);
      const fade = a.t <= a.swingTime ? 1 : clamp(1 - (a.t - a.swingTime) / Math.max(0.12, a.recover + 0.06), 0, 1);
      drawSlashArc(ctx, p.x, p.y - 28, a.dir, w.range, w.arc, prog, fade, w.color, a.n === 3, w.special === 'lance', w.id === 'dawnbreaker' || w.id === 'coralCrusher');
      const swingAngle = a.dir + (-0.9 + prog * 1.8) * ((w.arc * Math.PI) / 180) * 0.55;
      drawHeldWeapon(ctx, w.id, p.x + Math.cos(swingAngle) * 18, p.y - 30 + Math.sin(swingAngle) * 8, swingAngle, 0.74, fade);
    } else {
      const chNode = p.channel ? st_nodeFind(this.game.state, p.channel.nodeId) : null;
      const wa = chNode
        ? angleTo(p.x, p.y - 30, chNode.x, chNode.y - 30) + Math.sin(t * 22) * 0.35
        : angleTo(p.x, p.y - 30, aim.x, aim.y);
      // rest weapon slightly lowered; still points toward cursor
      drawHeldWeapon(ctx, w.id, p.x + Math.cos(wa) * 19, p.y - 29 + Math.sin(wa) * 8, wa, 0.72);
      if (p.channel) {
        const node = st_nodeFind(this.game.state, p.channel.nodeId);
        if (node) {
          ctx.save();
          ctx.globalAlpha = 0.85;
          drawChannelRing(ctx, p.x, p.y + 2, p.channel.t / p.channel.dur, node.kind === 'tree' ? '#f0b46a' : '#ff9184', t);
          ctx.restore();
        }
      }
    }
  }

  private drawSeatRing(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(x, y + 6, 20, 8, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  private drawBuddy(ctx: CanvasRenderingContext2D, p: TownBuddy, t: number): void {
    const aim = { x: p.aimX, y: p.aimY };
    const dx = aim.x - p.x;
    const dy = aim.y - (p.y - 34);
    const len = Math.hypot(dx, dy) || 1;
    const face = p.attack ? (Math.cos(p.attack.dir) >= 0 ? 1 : -1) : p.facing;
    this.drawSeatRing(ctx, p.x, p.y + 2, p.color);
    drawCreature(ctx, p.species, p.x, p.y, {
      t,
      walking: p.moving || p.dashT > 0,
      facing: face,
      lookX: clamp(dx / len, -1, 1),
      lookY: clamp(dy / len, -1, 1),
      blink: p.blinkAt < 0,
      shadow: true,
    });
    if (p.attack) {
      const a = p.attack;
      const prog = clamp(a.t / a.swingTime, 0, 1);
      const fade = a.t <= a.swingTime ? 1 : clamp(1 - (a.t - a.swingTime) / Math.max(0.12, a.recover + 0.06), 0, 1);
      drawSlashArc(ctx, p.x, p.y - 28, a.dir, a.weapon.range, a.weapon.arc, prog, fade, p.color, a.n === 3, false, false);
    }
    drawText(ctx, p.name, p.x, p.y - 78, { size: 14, color: p.color, strokeW: 4, font: '700' });
  }

  private drawCitizen(ctx: CanvasRenderingContext2D, c: Citizen, rt: CitizenRt, t: number): void {
    const working = rt.state === 'work' || rt.state === 'buildWork';
    const walking = rt.moving;
    const blink = (t * 0.55 + rt.seed * 1.3) % 3.8 > 3.64;
    // small bounce when working
    let x = rt.x;
    let y = rt.y;
    if (working) {
      const pulse = Math.abs(Math.sin(t * 9 + rt.seed));
      y -= pulse * 1.6;
    }
    // workers with tools: turn toward target
    drawCreature(ctx, c.species, x, y, {
      t,
      walking,
      facing: working ? rt.facing : rt.moving ? rt.facing : 1,
      lookX: rt.facing * 0.45,
      lookY: working ? 0.35 : 0,
      blink,
      hammer: c.job === 'build' && working,
      shadow: true,
    });
    // name tag & job badge
    const badgeY = rt.y - 98 + Math.sin(t * 2.4 + rt.seed) * 2.5;
    if (c.job !== 'idle' || working) drawJobBadge(ctx, c.job, rt.x, badgeY, t, working);
    drawText(ctx, c.name, rt.x, rt.y - 76, { size: 15, color: CREAM, strokeW: 4, font: '700' });
  }
}

// Helper lookups kept at module scope
const WEAPONS_CACHE = WEAPONS;

function st_nodeFind(st: MetaState, id: string): NodeInst | null {
  return st.nodes.find((n) => n.id === id) ?? null;
}

function drawChannelRing(ctx: CanvasRenderingContext2D, x: number, y: number, progress: number, color: string, _t: number): void {
  const p = clamp(progress, 0, 1);
  ctx.strokeStyle = 'rgba(5,22,34,0.65)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(x, y, 30, -Math.PI / 2, -Math.PI / 2 + TAU);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x, y, 30, -Math.PI / 2, -Math.PI / 2 + TAU * p);
  ctx.stroke();
}
