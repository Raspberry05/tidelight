import {
  BLESSINGS,
  CITIZEN_TEMPLATES,
  DEPTHS,
  JOBS,
  POWERS,
  WEAPONS,
  allDepthsCleared,
  citizenFromTemplate,
  getDepth,
  isDepthUnlocked,
  recipeUnlockNames,
} from './data';
import type { BlessingKey, BossRewardInfo, Citizen, Job, MetaState, ModalName, PowerId, WeaponId } from './types';
import {
  addResources,
  clearSave,
  createInitialState,
  isRecipeUnlocked,
  loadMeta,
  saveMeta,
  spendResources,
} from './state';
import { Input } from './input';
import { AudioEngine, type MusicMode } from './audio';
import { Controls } from './controls';
import { applyRenderTune, loadPrefs, savePrefs, type GamePrefs } from './settings';
import { UI } from '../ui/ui';
import { TownScene } from './town';
import { DungeonScene } from './dungeon';
import { drawTitleScene, drawEndingScene } from './sceneArt';
import { clamp } from './util';

const ROMAN = ['', 'I', 'II', 'III', 'IV'];

type SceneName = 'title' | 'town' | 'dungeon' | 'ending';

export class Game {
  state: MetaState;
  scene: SceneName = 'title';
  town: TownScene | null = null;
  dungeon: DungeonScene | null = null;
  input: Input;
  audio: AudioEngine;
  ui: UI;
  controls: Controls;
  prefs: GamePrefs;
  transitioning = false;
  time = 0;
  titleT = 0;
  endingT = 0;

  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private stage: HTMLElement;
  private saveExists = false;
  private musicMode: MusicMode = 'none';
  private lastTs = 0;
  private quality = 1;
  private hatchBusy = false;
  private fadeToken = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private fpsReadout = 0;
  private fpsClock = 0;

  constructor() {
    this.canvas = document.getElementById('game') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.stage = document.getElementById('stage') as HTMLElement;
    const loaded = loadMeta();
    this.saveExists = !!loaded;
    this.state = loaded ?? createInitialState();
    this.input = new Input();
    this.prefs = loadPrefs();
    applyRenderTune(this.prefs);
    this.controls = new Controls(this.prefs);
    this.audio = new AudioEngine();
    this.audio.setMuted(!this.state.settings.sound);
    this.audio.setMix(this.prefs.musicVolume, this.prefs.sfxVolume);
    this.ui = new UI(this);
    this.ui.updateSoundIcon();

    this.input.attach(this.stage, this.canvas, (code, e) => this.onKeyDown(code, e));
    window.addEventListener('resize', () => this.onResize());
    document.addEventListener('fullscreenchange', () => {
      this.prefs.fullscreen = !!document.fullscreenElement;
      savePrefs(this.prefs);
      this.onResize();
    });
    // Unlock audio on any first gesture (idempotent inside the engine).
    window.addEventListener('pointerdown', () => this.audio.unlock(), { capture: true });
    window.addEventListener('keydown', () => this.audio.unlock(), { capture: true });
    this.onResize();

    this.showTitle();
    this.lastTs = performance.now();
    requestAnimationFrame((ts) => this.frame(ts));
  }

  // ── Stage scaling ──────────────────────────────────────────────────────────
  private displayBox(): { w: number; h: number } {
    const mode = this.prefs?.resolution ?? 'auto';
    if (mode === 'auto') return { w: window.innerWidth, h: window.innerHeight };
    const [rw, rh] = mode.split('x').map((n) => Number(n));
    return { w: Math.min(window.innerWidth, rw), h: Math.min(window.innerHeight, rh) };
  }

  private onResize(): void {
    const box = this.displayBox();
    const vw = box.w;
    const vh = box.h;
    const s = Math.min(vw / 1600, vh / 900);
    const left = (window.innerWidth - 1600 * s) / 2;
    const top = (window.innerHeight - 900 * s) / 2;
    this.stage.style.transform = `translate(${left}px, ${top}px) scale(${s})`;
    const dprCap = this.prefs?.graphics === 'performance' ? 1 : this.prefs?.graphics === 'beautiful' ? 2 : 1.5;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    const q = clamp(s * dpr, 0.7, dprCap);
    this.quality = q;
    const w = Math.round(1600 * q);
    const h = Math.round(900 * q);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  // ── Save helpers ───────────────────────────────────────────────────────────
  hasSave(): boolean {
    return this.saveExists;
  }

  save(): void {
    saveMeta(this.state);
    this.saveExists = true;
  }

  // ── Scene transitions / flow ────────────────────────────────────────────────
  showTitle(): void {
    this.fadeToken++;
    this.transitioning = false;
    this.ui.setFade(false);
    this.scene = 'title';
    this.town = null;
    this.dungeon = null;
    this.hatchBusy = false;
    this.ui.setHudMode(null);
    this.ui.showTitle(this.saveExists ? this.state : null);
    this.musicMode = 'title';
    this.audio.setMusic('title');
    this.titleT = 0;
    this.input.clear();
  }

  continueOrBegin(): void {
    this.audio.unlock();
    this.audio.sfx('click');
    if (this.scene !== 'title' || this.transitioning) return;
    if (this.saveExists && loadMeta()) {
      this.continueJourney();
    } else {
      this.beginNewJourney();
    }
  }

  private beginNewJourney(): void {
    clearSave();
    this.state = createInitialState();
    this.saveExists = false;
    this.audio.setMuted(!this.state.settings.sound);
    this.ui.updateSoundIcon();
    this.fadeTransition(() => {
      this.enterTown({ fresh: true });
      this.save();
    }, 200);
  }

  continueJourney(): void {
    const loaded = loadMeta();
    if (loaded) this.state = loaded;
    this.audio.setMuted(!this.state.settings.sound);
    this.ui.updateSoundIcon();
    this.fadeTransition(() => {
      this.enterTown();
    }, 180);
  }

  requestNewJourney(): void {
    this.audio.unlock();
    this.ui.openConfirm({
      title: 'Begin a brand new journey?',
      body: 'This will overwrite your current haven — every rescued citizen, building, and cleared depth.',
      confirmLabel: 'Start Fresh',
      cancelLabel: 'Keep My Haven',
      danger: true,
      onConfirm: () => this.startNewJourney(),
    });
  }

  startNewJourney(): void {
    this.audio.unlock();
    clearSave();
    this.state = createInitialState();
    this.saveExists = false;
    this.audio.setMuted(!this.state.settings.sound);
    this.ui.updateSoundIcon();
    this.enterTown({ fresh: true });
    this.save();
  }

  enterTown(opts: { fresh?: boolean } = {}): void {
    this.scene = 'town';
    this.dungeon = null;
    this.town = new TownScene(this);
    this.hatchBusy = false;
    this.ui.hideTitle();
    this.ui.hideEnding();
    this.ui.setHudMode('town');
    this.ui.updateResources();
    this.ui.updateSoundIcon();
    this.musicMode = 'town';
    this.audio.setMusic('town');
    this.audio.setDepthMood(1);
    this.save();
    if (opts.fresh) {
      this.ui.clearTransient();
      this.ui.banner('LUMEN HOLLOW', 'Haven at the bottom of the sea', 2800, 'depth');
      this.ui.toast('Pip is tending the kelp. Press B for blueprints, Tab to meet your neighbors, and follow the gold marker north to the Tide Lift.', 'idle', 'info');
    }
  }

  enterDungeon(depthId: number): void {
    if (!isDepthUnlocked(this.state.clearedDepths, depthId)) return;
    this.audio.unlock();
    this.fadeTransition(() => {
      this.save();
      this.ui.clearTransient();
      this.scene = 'dungeon';
      this.town = null;
      this.dungeon = new DungeonScene(this, depthId);
      this.state.stats.dungeonRuns += 1;
      this.ui.setHudMode('dungeon');
      this.ui.updateResources();
      this.musicMode = 'dungeon';
      this.audio.setMusic('dungeon');
      this.audio.setDepthMood(depthId);
      this.audio.sfx('descend', { volume: 0.55 });
      this.input.clear();
    }, 260);
  }

  leaveDungeonToTown(reason: 'return' | 'death' | 'boss'): void {
    this.ui.clearTransient();
    this.ui.hidePromptNow();
    this.scene = 'town';
    this.dungeon = null;
    this.town = new TownScene(this);
    this.hatchBusy = false;
    this.ui.hideEnding();
    this.ui.setHudMode('town');
    this.ui.updateResources();
    this.musicMode = 'town';
    this.audio.setMusic('town');
    this.audio.setDepthMood(1);
    this.save();
    this.input.clear();
    if (reason === 'death') {
      this.ui.banner('THE TIDE CARRIES YOU HOME', 'Nothing is lost — every material and Glowpearl is safe.', 2800, 'depth');
      this.ui.toast('Pip fished you back to the Lift. Take a breath and dive again whenever you like.', 'heart', 'info');
    } else if (reason === 'boss') {
      this.ui.banner('LUMEN HOLLOW', 'The haven glows a little brighter tonight.', 2500, 'depth');
    } else {
      this.ui.toast('Welcome home to Lumen Hollow.', 'home', 'info');
    }
  }

  returnToTownFromBoss(): void {
    if (this.transitioning) return;
    this.fadeTransition(() => this.leaveDungeonToTown('boss'), 240);
  }

  retreatToTown(): void {
    if (this.transitioning) return;
    this.fadeTransition(() => this.leaveDungeonToTown('return'), 190);
  }

  saveAndTitle(): void {
    this.save();
    this.fadeToken++;
    this.transitioning = false;
    this.ui.setFade(false);
    this.ui.hideEnding();
    this.showTitle();
  }

  startEnding(): void {
    if (!this.state.surfaceUnlocked || this.transitioning) return;
    if (this.state.eggs.length > 0) {
      this.ui.toast('Hatch your rescued friends at the Brood Nest first — everyone should see the sunrise!', 'egg', 'info');
      this.audio.sfx('deny', { volume: 0.5 });
      return;
    }
    const first = !this.state.endingSeen;
    this.state.endingSeen = true;
    this.save();
    this.fadeTransition(() => {
      const st = this.state;
      this.scene = 'ending';
      this.town = null;
      this.dungeon = null;
      this.ui.setHudMode(null);
      this.ui.hideTitle();
      this.ui.showEnding(
        {
          time: st.stats.playSeconds,
          bosses: Math.max(st.stats.bossesDefeated, DEPTHS.filter((d) => st.clearedDepths[d.id]).length),
          citizens: st.citizens.length,
          buildings: st.buildings.filter((b) => b.built).length,
          hatched: st.stats.hatched,
          gathered: st.stats.gathered,
          deaths: st.stats.deaths,
        },
        first,
      );
      this.musicMode = 'ending';
      this.audio.setMusic('ending');
      this.audio.sfx('victory', { volume: 0.75 });
      this.endingT = 0;
    }, 360);
  }

  endEnding(): void {
    if (this.transitioning) return;
    this.audio.sfx('click');
    this.fadeTransition(() => {
      this.ui.hideEnding();
      this.enterTown();
      this.ui.banner('LUMEN HOLLOW', 'Your haven, exactly as you left it.', 2300, 'depth');
    }, 240);
  }

  // ── Boss rewards / hatch / jobs / crafting ──────────────────────────────────
  grantBossRewards(depthId: number): BossRewardInfo {
    const st = this.state;
    const def = getDepth(depthId);
    const first = !st.clearedDepths[depthId];
    const pearls = first ? def.bossPearls : Math.max(3, Math.round(def.bossPearls * 0.35));
    addResources(st.resources, { pearl: pearls });
    let eggName: string | null = null;
    let eggSpecies: BossRewardInfo['eggSpecies'] = null;
    if (first) {
      st.clearedDepths[depthId] = true;
      if (!st.hatched.includes(depthId) && !st.eggs.includes(depthId)) {
        st.eggs.push(depthId);
        const tpl = CITIZEN_TEMPLATES[depthId];
        eggName = tpl.name;
        eggSpecies = tpl.species;
      }
      st.stats.bossesDefeated += 1;
    }
    st.surfaceUnlocked = allDepthsCleared(st.clearedDepths);
    let nextUnlockText: string | null = null;
    if (first && depthId < 4) {
      const next = getDepth(depthId + 1);
      nextUnlockText = `Depth ${ROMAN[depthId + 1]}: ${next.name} is now open`;
    }
    const info: BossRewardInfo = {
      depth: depthId,
      depthName: def.name,
      firstClear: first,
      pearls,
      eggName,
      eggSpecies,
      unlockNames: first ? recipeUnlockNames(depthId) : [],
      nextUnlockText,
      surfaceUnlocked: first && st.surfaceUnlocked,
      echo: !first,
    };
    this.save();
    this.ui.updateResources();
    return info;
  }

  hatchEgg(): void {
    if (this.hatchBusy) return;
    const st = this.state;
    if (st.eggs.length === 0) return;
    this.hatchBusy = true;
    const depth = st.eggs.shift()!;
    const citizen = citizenFromTemplate(depth);
    st.citizens.push(citizen);
    if (!st.hatched.includes(depth)) st.hatched.push(depth);
    st.stats.hatched += 1;
    this.town?.syncCitizens();
    this.save();
    this.ui.updateResources();
    this.ui.openHatch(citizen);
  }

  afterHatch(citizen: Citizen): void {
    this.hatchBusy = false;
    this.town?.syncCitizens();
    this.town?.syncPlayerStats();
    this.save();
    this.ui.updateResources();
    this.ui.toast(`${citizen.name} joined Lumen Hollow as a ${JOBS[citizen.job].name}!`, 'heart', 'good');
  }

  setCitizenJob(id: string, job: Job): boolean {
    const c = this.state.citizens.find((x) => x.id === id);
    if (!c) return false;
    if (c.job === job) return true;
    if (job === 'guard') {
      const others = this.state.citizens.filter((x) => x.id !== id && x.job === 'guard');
      if (others.length >= 2) {
        this.ui.toast('Up to two Guardians can fight beside you. Reassign another first.', 'guard', 'warn');
        this.audio.sfx('deny', { volume: 0.55 });
        return false;
      }
    }
    c.job = job;
    this.town?.syncCitizens();
    this.town?.markDirty();
    this.save();
    const label = job === 'idle' ? 'taking a well-earned rest' : `now working as a ${JOBS[job].name}`;
    this.ui.toast(`${c.name} is ${label}.`, JOBS[job].icon, 'info');
    this.audio.sfx('click', { volume: 0.55 });
    return true;
  }

  craftWeapon(id: WeaponId): boolean {
    const st = this.state;
    const def = WEAPONS[id];
    if (!def) return false;
    if (st.unlockedWeapons.includes(id)) return this.equipWeapon(id);
    if (!isRecipeUnlocked(st, 'weapon', id)) {
      this.ui.toast('That recipe is still hidden in the depths.', 'lock', 'warn');
      this.audio.sfx('deny');
      return false;
    }
    if (!spendResources(st.resources, def.cost)) {
      this.ui.toast(`Not enough materials for ${def.name}.`, 'info', 'warn');
      this.audio.sfx('deny');
      return false;
    }
    st.unlockedWeapons.push(id);
    st.equippedWeapon = id;
    st.stats.crafts += 1;
    this.save();
    this.town?.syncPlayerStats();
    this.town?.markDirty();
    this.ui.updateResources();
    this.audio.sfx('craft', { volume: 0.8 });
    this.ui.toast(`${def.name} crafted & equipped!`, def.icon, 'good');
    return true;
  }

  equipWeapon(id: WeaponId): boolean {
    const st = this.state;
    if (!st.unlockedWeapons.includes(id)) return false;
    st.equippedWeapon = id;
    this.save();
    this.audio.sfx('equip', { volume: 0.65 });
    this.ui.toast(`${WEAPONS[id].name} equipped.`, WEAPONS[id].icon, 'info');
    return true;
  }

  craftPower(id: PowerId): boolean {
    const st = this.state;
    const def = POWERS[id];
    if (!def) return false;
    if (st.unlockedPowers.includes(id)) return this.equipPower(id);
    if (!isRecipeUnlocked(st, 'power', id)) {
      this.ui.toast('That power is still hidden in the depths.', 'lock', 'warn');
      this.audio.sfx('deny');
      return false;
    }
    if (!spendResources(st.resources, def.cost)) {
      this.ui.toast(`Not enough materials for ${def.name}.`, 'info', 'warn');
      this.audio.sfx('deny');
      return false;
    }
    st.unlockedPowers.push(id);
    st.equippedPower = id;
    st.stats.crafts += 1;
    this.save();
    this.ui.updateResources();
    this.audio.sfx('craft', { volume: 0.8 });
    this.ui.toast(`${def.name} learned & equipped!`, def.icon, 'good');
    return true;
  }

  equipPower(id: PowerId): boolean {
    const st = this.state;
    if (!st.unlockedPowers.includes(id)) return false;
    st.equippedPower = id;
    this.save();
    this.audio.sfx('equip', { volume: 0.65 });
    this.ui.toast(`${POWERS[id].name} equipped.`, POWERS[id].icon, 'info');
    return true;
  }

  buyBlessing(key: BlessingKey): boolean {
    const st = this.state;
    const def = BLESSINGS[key];
    if (!def) return false;
    const lvl = st.blessings[key];
    if (lvl >= def.costs.length) return false;
    const cost = def.costs[lvl];
    if (st.resources.pearl < cost) {
      this.ui.toast(`Not enough Glowpearls — blessings cost ${cost}.`, 'pearl', 'warn');
      this.audio.sfx('deny');
      return false;
    }
    st.resources.pearl -= cost;
    st.blessings[key] = lvl + 1;
    st.stats.crafts += 1;
    this.town?.syncPlayerStats();
    this.town?.markDirty();
    this.save();
    this.ui.updateResources();
    this.audio.sfx('craft', { volume: 0.8, pitch: 1.08 });
    this.ui.toast(`${def.name} — Tier ${lvl + 1}! ${def.perTier}.`, def.icon, 'good');
    return true;
  }

  updatePrefs(patch: Partial<GamePrefs>, opts: { rebind?: boolean } = {}): void {
    Object.assign(this.prefs, patch);
    if (opts.rebind) this.controls.setPrefs(this.prefs);
    applyRenderTune(this.prefs);
    this.audio.setMix(this.prefs.musicVolume, this.prefs.sfxVolume);
    savePrefs(this.prefs);
    this.onResize();
    if (this.prefs.fullscreen && !document.fullscreenElement) {
      document.getElementById('viewport')?.requestFullscreen?.().catch(() => undefined);
    } else if (!this.prefs.fullscreen && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => undefined);
    }
  }

  toggleSound(): void {
    const next = !this.state.settings.sound;
    this.state.settings.sound = next;
    this.audio.unlock();
    this.audio.setMuted(!next);
    this.ui.updateSoundIcon();
    this.save();
    if (next) this.audio.sfx('click', { volume: 0.5 });
  }

  // ── Modal lifecycle hooks from UI ──────────────────────────────────────────
  onModalOpened(_name: ModalName): void {
    this.input.clear();
    if (this.town?.isPlacing()) this.town.cancelPlacement();
  }

  onModalClosed(_prev: ModalName | null): void {
    this.input.clear();
    if (this.scene === 'town' && this.town) {
      this.town.syncPlayerStats();
    }
  }

  // ── Fade transition helper ─────────────────────────────────────────────────
  fadeTransition(midFn: () => void, duration = 220): void {
    if (this.transitioning) return;
    this.transitioning = true;
    const token = ++this.fadeToken;
    this.ui.setFade(true);
    window.setTimeout(() => {
      if (token !== this.fadeToken) return;
      try {
        midFn();
      } finally {
        window.setTimeout(() => {
          if (token !== this.fadeToken) return;
          this.ui.setFade(false);
          // For ending, transitioning only guards fade; clear it after fade-in.
          this.transitioning = false;
          this.input.clear();
        }, Math.max(120, Math.round(duration * 0.85)));
      }
    }, duration);
  }

  // ── Keyboard routing ────────────────────────────────────────────────────────
  private onKeyDown(code: string, e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (this.controls.consumeCaptureKey(code)) {
      this.ui.refreshSettings();
      return;
    }
    if (this.ui.isModalOpen()) {
      this.ui.handleModalKey(code);
      return;
    }
    if (this.scene === 'title') {
      if (code === 'Enter' && !e.repeat) this.continueOrBegin();
      return;
    }
    if (this.scene === 'ending') {
      if ((code === 'Enter' || code === 'Space') && !e.repeat) this.endEnding();
      return;
    }
    if (this.transitioning) return;
    if (this.controls.matches('pause', code)) {
      if (this.town?.isPlacing()) {
        this.town.cancelPlacement();
      } else {
        this.audio.sfx('click');
        this.ui.openModal('pause');
      }
      return;
    }
    if (this.controls.matches('build', code) && this.scene === 'town' && this.town) {
      if (this.town.isPlacing()) this.town.cancelPlacement();
      else {
        this.audio.sfx('click');
        this.ui.openModal('build');
      }
      return;
    }
    if (this.controls.matches('citizens', code)) {
      this.audio.sfx('click');
      this.ui.openModal('citizens');
      return;
    }
    if (this.controls.matches('map', code) && this.scene === 'dungeon' && this.dungeon) {
      this.audio.sfx('click');
      this.ui.openModal('map');
      return;
    }
    if (this.controls.matches('help', code)) {
      this.ui.openHelp();
    }
  }

  // ── Music state sync ───────────────────────────────────────────────────────
  private syncMusic(): void {
    let want: MusicMode = 'none';
    if (this.scene === 'title') want = 'title';
    else if (this.scene === 'ending') want = 'ending';
    else if (this.scene === 'town') want = 'town';
    else if (this.scene === 'dungeon') {
      const b = this.dungeon?.boss;
      want = b && b.state !== 'dying' && !b.resolved ? 'boss' : 'dungeon';
    }
    if (want !== this.musicMode) {
      this.musicMode = want;
      this.audio.setMusic(want);
      if (want === 'dungeon' && this.dungeon) this.audio.setDepthMood(this.dungeon.depth.id);
    }
  }

  private applyControlEvents(): void {
    for (const ev of this.controls.takeEvents()) {
      if (this.scene === 'town' || this.scene === 'dungeon') {
        this.ui.toast(ev.text, ev.type === 'leave' ? 'idle' : 'heart', ev.type === 'leave' ? 'info' : 'good');
      }
    }
    if (this.ui.isModalOpen() || this.transitioning) return;
    if (this.scene !== 'town' && this.scene !== 'dungeon') return;
    if (this.controls.pauseEdge()) {
      this.audio.sfx('click');
      this.ui.openModal('pause');
      return;
    }
    const utility = this.controls.frames.some((f) => f.utilityPressed);
    if (utility && this.scene === 'dungeon' && this.dungeon) {
      this.audio.sfx('click');
      this.ui.openModal('map');
    } else if (utility && this.scene === 'town') {
      this.audio.sfx('click');
      this.ui.openModal('citizens');
    }
  }

  // ── Main loop ──────────────────────────────────────────────────────────────
  private frame(ts: number): void {
    const raw = clamp((ts - this.lastTs) / 1000, 0, 0.05);
    this.lastTs = ts;
    const cap = this.prefs.fpsCap;
    if (cap > 0) {
      this.fpsAccum += raw;
      const step = 1 / cap;
      if (this.fpsAccum < step * 0.9) {
        requestAnimationFrame((t) => this.frame(t));
        return;
      }
      const dt = Math.min(this.fpsAccum, 0.05);
      this.fpsAccum = 0;
      this.stepFrame(dt);
    } else {
      this.stepFrame(raw);
    }
    requestAnimationFrame((t) => this.frame(t));
  }

  private stepFrame(dt: number): void {
    this.fpsFrames += 1;
    this.fpsClock += dt;
    if (this.fpsClock >= 0.4) {
      this.fpsReadout = Math.round(this.fpsFrames / this.fpsClock);
      this.fpsFrames = 0;
      this.fpsClock = 0;
      this.ui.setFps(this.prefs.showFps ? this.fpsReadout : 0);
    }
    try {
      this.tick(dt);
      this.render();
    } catch (err) {
      console.error('[Tidelight] frame error', err);
    }
  }

  private tick(dt: number): void {
    this.time += dt;
    this.audio.update(dt);
    this.controls.poll(this.input, dt);
    this.applyControlEvents();
    this.ui.pumpController();
    if (this.scene === 'title') {
      this.titleT += dt;
      this.input.endFrame();
      return;
    }
    if (this.scene === 'ending') {
      this.endingT += dt;
      this.input.endFrame();
      return;
    }
    if (this.ui.isModalOpen() || this.transitioning) {
      this.input.endFrame();
      this.ui.updateHud(this);
      return;
    }
    if (this.scene === 'town' && this.town) {
      this.town.update(dt);
    } else if (this.scene === 'dungeon' && this.dungeon) {
      this.dungeon.update(dt);
    }
    this.syncMusic();
    this.ui.updateHud(this);
    this.input.endFrame();
  }

  private render(): void {
    const ctx = this.ctx;
    const q = this.quality;
    ctx.setTransform(q, 0, 0, q, 0, 0);
    ctx.clearRect(0, 0, 1600, 900);
    if (this.scene === 'title') {
      drawTitleScene(ctx, this.titleT);
    } else if (this.scene === 'ending') {
      drawEndingScene(ctx, this.endingT);
    } else if (this.scene === 'town' && this.town) {
      this.town.render(ctx);
    } else if (this.scene === 'dungeon' && this.dungeon) {
      this.dungeon.render(ctx);
    } else {
      ctx.fillStyle = '#04121f';
      ctx.fillRect(0, 0, 1600, 900);
    }
  }
}
