import {
  BLESSINGS,
  BLESSING_ORDER,
  BUILDINGS,
  BUILDING_ORDER,
  CITIZEN_TEMPLATES,
  DEPTH_IDS,
  DEPTHS,
  JOBS,
  JOB_ORDER,
  POWERS,
  POWER_ORDER,
  RESOURCES,
  RESOURCE_ORDER,
  WEAPONS,
  WEAPON_ORDER,
  allDepthsCleared,
  getDepth,
  isDepthUnlocked,
  nextDepthToClear,
  recipeUnlockNames,
} from '../game/data';
import type {
  BlessingKey,
  BossRewardInfo,
  BuildingId,
  Citizen,
  InteractPrompt,
  Job,
  MetaState,
  ModalName,
  Objective,
  PowerId,
  ResourceKey,
  Species,
  WeaponId,
} from '../game/types';
import { canAfford, getTitleMeta, isRecipeUnlocked } from '../game/state';
import { ACTION_LABEL, ACTION_ORDER, labelKeys, labelPad, type ActionId } from '../game/settings';
import { icon } from '../game/icons';
import { drawCreature, drawHeldWeapon, GOLD } from '../game/art';
import { clamp, escapeHtml, formatTime, rgba } from '../game/util';
import type { Game } from '../game/game';
import { ROOM_POS } from '../game/dungeon';

const ROMAN = ['', 'I', 'II', 'III', 'IV'];
const SPECIES_NAME: Record<Species, string> = {
  otter: 'Sea Otter',
  crab: 'Hermit Crab',
  puffer: 'Pufferfish',
  jelly: 'Moon Jelly',
  bunny: 'Sea Bunny',
};

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

interface PortraitSpec {
  canvas: HTMLCanvasElement;
  species: Species;
  isPlayer: boolean;
  scale: number;
  footY: number;
  weapon?: WeaponId;
}

interface HintRow {
  keys: string[];
  text: string;
}

function keysHTML(keys: string[]): string {
  return keys.map((k) => `<kbd>${escapeHtml(k)}</kbd>`).join(' ');
}

export class UI {
  private game: Game;
  modal: ModalName | null = null;
  modalData: Record<string, any> | null = null;
  private settingsTab: 'display' | 'audio' | 'controls' | 'players' = 'display';
  private settingsReturn: ModalName | null = null;
  private focusIdx = 0;
  private modalClosable = true;
  private timers = new Set<number>();
  private portraitSpecs: PortraitSpec[] = [];
  private portraitRaf = 0;
  private hubMode: 'town' | 'dungeon' | null = null;

  // Cached text to avoid DOM churn
  private cache: Record<string, string> = {};
  private resEls = new Map<ResourceKey, { pill: HTMLElement; count: HTMLElement; last: number }>();
  private toastCount = 0;
  private bannerTimer = 0;
  private confirmCb: (() => void) | null = null;
  private confirmReopen: ModalName | null = null;
  private liftSelected: number | 'surface' | null = null;
  private altarTab: 'weapons' | 'powers' | 'blessings' = 'weapons';
  private lastPrompt = '';
  private lastDockMode = '';

  // Elements
  private stage = byId<HTMLDivElement>('stage');
  private hud = byId<HTMLDivElement>('hud');
  private titleEl = byId<HTMLDivElement>('title-screen');
  private endingEl = byId<HTMLDivElement>('ending-screen');
  private modalRoot = byId<HTMLDivElement>('modal-root');
  private toastsEl = byId<HTMLDivElement>('toasts');
  private bannerEl = byId<HTMLDivElement>('banner');
  private promptEl = byId<HTMLDivElement>('interact-prompt');
  private fadeEl = byId<HTMLDivElement>('fade');
  private dockEl = byId<HTMLDivElement>('dock');
  private questCard = byId<HTMLDivElement>('quest-card');
  private questKicker = byId<HTMLSpanElement>('quest-kicker');
  private questTag = byId<HTMLSpanElement>('quest-tag');
  private questTitle = byId<HTMLDivElement>('quest-title');
  private questSub = byId<HTMLDivElement>('quest-sub');
  private resourcesEl = byId<HTMLDivElement>('resources');
  private hpFill = byId<HTMLDivElement>('hp-fill');
  private hpText = byId<HTMLSpanElement>('hp-text');
  private snackChip = byId<HTMLDivElement>('snack-chip');
  private snackCount = byId<HTMLSpanElement>('snack-count');
  private abWeaponIcon = byId<HTMLDivElement>('ab-weapon-icon');
  private abWeaponName = byId<HTMLDivElement>('ab-weapon-name');
  private abPowerIcon = byId<HTMLDivElement>('ab-power-icon');
  private abPowerName = byId<HTMLDivElement>('ab-power-name');
  private abPowerCd = byId<HTMLDivElement>('ab-power-cd');
  private abPowerSub = byId<HTMLSpanElement>('ab-power-sub');
  private abilityBar = byId<HTMLDivElement>('ability-bar');
  private bossHud = byId<HTMLDivElement>('boss-hud');
  private bossName = byId<HTMLDivElement>('boss-name');
  private bossPhase = byId<HTMLSpanElement>('boss-phase');
  private bossChip = byId<HTMLDivElement>('boss-chip');
  private roomTag = byId<HTMLDivElement>('room-tag');
  private roomTagName = byId<HTMLDivElement>('room-tag-name');
  private roomTagSub = byId<HTMLDivElement>('room-tag-sub');
  private dashChip = byId<HTMLDivElement>('dash-chip');

  constructor(game: Game) {
    this.game = game;
    this.buildResources();
    this.bindStatic();
    this.drawHudPortrait();

    this.modalRoot.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest('[data-action]') as HTMLElement | null;
      if (!target) return;
      const action = target.dataset.action ?? '';
      if (action === 'backdrop') {
        if (e.target === target && this.modalClosable) this.closeModal();
        return;
      }
      this.handleAction(action, target);
    });
    this.dockEl.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest('[data-action]') as HTMLElement | null;
      if (!target) return;
      this.handleAction(target.dataset.action ?? '', target);
    });
    // After clicking a button, drop focus so Space/Enter gameplay keys never re-trigger it.
    this.stage.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button');
      if (btn) btn.blur();
    });
  }

  // ── Static bindings ────────────────────────────────────────────────────────
  private bindStatic(): void {
    byId<HTMLButtonElement>('btn-continue').addEventListener('click', () => {
      this.game.continueOrBegin();
    });
    byId<HTMLButtonElement>('btn-new').addEventListener('click', () => {
      this.game.requestNewJourney();
    });
    byId<HTMLButtonElement>('btn-how').addEventListener('click', () => {
      this.openHelp();
    });
    byId<HTMLButtonElement>('btn-settings').addEventListener('click', () => {
      this.game.audio.sfx('click');
      this.openModal('settings');
    });
    byId<HTMLButtonElement>('btn-help').addEventListener('click', () => this.openHelp());
    byId<HTMLButtonElement>('btn-sound').addEventListener('click', () => this.game.toggleSound());
    byId<HTMLButtonElement>('btn-pause').addEventListener('click', () => {
      this.game.audio.sfx('click');
      this.openModal('pause');
    });
    byId<HTMLButtonElement>('btn-ending-return').addEventListener('click', () => this.game.endEnding());
    byId<HTMLButtonElement>('btn-help').innerHTML = icon('help', 24);
    byId<HTMLButtonElement>('btn-pause').innerHTML = icon('pause', 22);
    byId<HTMLButtonElement>('btn-ending-credits').addEventListener('click', () => this.openModal('credits'));
  }

  private buildResources(): void {
    this.resourcesEl.innerHTML = '';
    for (const key of RESOURCE_ORDER) {
      const info = RESOURCES[key];
      const pill = document.createElement('div');
      pill.className = 'res-pill';
      pill.dataset.res = key;
      pill.title = `${info.name} — ${info.desc}`;
      pill.innerHTML = `${icon(info.icon, 24)}<span class="res-count">0</span>`;
      this.resourcesEl.appendChild(pill);
      const count = pill.querySelector('.res-count') as HTMLElement;
      this.resEls.set(key, { pill, count, last: -1 });
      if (key === 'moon') pill.classList.add('res-hidden');
    }
  }

  updateSoundIcon(): void {
    const btn = byId<HTMLButtonElement>('btn-sound');
    const on = !this.game.audio.muted;
    btn.innerHTML = icon(on ? 'soundOn' : 'soundOff', 24);
    btn.classList.toggle('muted', !on);
    btn.title = on ? 'Sound on — click to mute' : 'Sound off — click to unmute';
    const pauseSound = document.querySelector('[data-action="pause-sound"]') as HTMLElement | null;
    if (pauseSound) pauseSound.innerHTML = `${icon(on ? 'soundOn' : 'soundOff', 20)} Sound: ${on ? 'On' : 'Off'}`;
  }

  clearTransient(): void {
    window.clearTimeout(this.bannerTimer);
    this.bannerEl.className = '';
    this.bannerEl.innerHTML = '';
    this.toastsEl.innerHTML = '';
  }

  private clearOverlays(): void {
    this.clearTransient();
    this.hidePromptNow();
  }

  // ── Title / ending ─────────────────────────────────────────────────────────
  showTitle(state: MetaState | null): void {
    this.clearOverlays();
    this.titleEl.classList.remove('hidden');
    this.endingEl.classList.add('hidden');
    this.hud.classList.add('hidden');
    this.hubMode = null;
    this.hidePromptNow();
    this.closeModalSilent();
    const hasSave = !!state;
    const cont = byId<HTMLButtonElement>('btn-continue');
    const contLabel = byId<HTMLSpanElement>('btn-continue-label');
    const newBtn = byId<HTMLButtonElement>('btn-new');
    const meta = byId<HTMLDivElement>('title-save-meta');
    contLabel.textContent = hasSave ? 'Continue Journey' : 'Begin Journey';
    cont.dataset.hasSave = hasSave ? '1' : '0';
    newBtn.classList.toggle('hidden', !hasSave);
    if (state) {
      const cleared = DEPTHS.filter((d) => state.clearedDepths[d.id]).length;
      meta.innerHTML = `<span class="meta-dot"></span>${escapeHtml(getTitleMeta(state))}${cleared > 0 ? ' · Lumen Hollow is blooming' : ''}`;
    } else {
      meta.innerHTML = '<span class="meta-dot"></span>Four depths · One Lift to the sky · A haven you grow yourself';
    }
  }

  hideTitle(): void {
    this.titleEl.classList.add('hidden');
  }

  showEnding(stats: { time: number; bosses: number; citizens: number; buildings: number; hatched: number; gathered: number; deaths: number }, firstTime: boolean): void {
    this.clearOverlays();
    this.endingEl.classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.hubMode = null;
    this.hidePromptNow();
    const copy = byId<HTMLParagraphElement>('ending-copy');
    copy.innerHTML = firstTime
      ? 'The lift doors open onto wind, gold light, and a horizon that goes on forever. Behind you, everyone you rescued crowds the rail — Bramble complaining about the altitude, Lumen glowing twice as bright, little Aurelia already naming the clouds. Below, Lumen Hollow keeps its lamps burning. You did not just climb out of the deep. You brought a whole town with you.'
      : 'The sun is exactly where you left it. The rail is warm under your paws, your neighbors crowd in around you, and for a moment the whole sea below seems to hum. Some views never stop being worth the climb.';
    const statEl = byId<HTMLDivElement>('ending-stats');
    statEl.innerHTML = `
      <div class="ending-stat"><span class="es-num">${formatTime(stats.time)}</span><span class="es-label">Journey time</span></div>
      <div class="ending-stat"><span class="es-num">${stats.citizens}</span><span class="es-label">Citizens</span></div>
      <div class="ending-stat"><span class="es-num">${stats.buildings}</span><span class="es-label">Buildings</span></div>
      <div class="ending-stat"><span class="es-num">${stats.bosses}</span><span class="es-label">Guardians</span></div>
      <div class="ending-stat"><span class="es-num">${stats.gathered}</span><span class="es-label">Harvests</span></div>
    `;
  }

  hideEnding(): void {
    this.endingEl.classList.add('hidden');
  }

  // ── HUD mode / dock / prompt ───────────────────────────────────────────────
  setHudMode(mode: 'town' | 'dungeon' | null): void {
    if (this.hubMode === mode) return;
    this.hubMode = mode;
    this.hud.classList.toggle('hidden', !mode);
    if (!mode) return;
    this.hud.dataset.mode = mode;
    this.abilityBar.classList.toggle('town-mode', mode === 'town');
    this.abPowerSub.textContent = mode === 'town' ? 'Delve to use' : 'Power';
    this.buildDock(mode);
    this.cache = {};
    this.hidePromptNow();
  }

  private buildDock(mode: 'town' | 'dungeon'): void {
    if (this.lastDockMode === mode) return;
    this.lastDockMode = mode;
    if (mode === 'town') {
      this.dockEl.innerHTML = `
        <button class="dock-btn" data-action="open-build" title="Open blueprints (B)">${icon('hammer', 22)}<span>Build</span><kbd>B</kbd></button>
        <button class="dock-btn" data-action="open-citizens" title="Manage citizens & jobs (Tab)">${icon('idle', 22)}<span>Citizens</span><kbd>Tab</kbd></button>
      `;
    } else {
      this.dockEl.innerHTML = `
        <button class="dock-btn" data-action="open-map" title="Open the Tide Chart (M)">${icon('map', 22)}<span>Tide Chart</span><kbd>M</kbd></button>
        <button class="dock-btn" data-action="open-citizens" title="Manage citizens & jobs (Tab)">${icon('idle', 22)}<span>Citizens</span><kbd>Tab</kbd></button>
      `;
    }
  }

  setFps(n: number): void {
    const el = document.getElementById('fps-readout');
    if (!el) return;
    if (!n) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    el.textContent = `${n} FPS`;
  }

  refreshSettings(): void {
    if (this.modal === 'settings') this.renderModal();
  }

  promptGlyph(key: string | null): string | null {
    if (!key) return null;
    if (this.game.controls.lastDevice !== 'pad') return key;
    if (key === 'F' || key === 'E') return 'A';
    if (key === 'Space') return 'B';
    return key;
  }

  pumpController(): void {
    const menu = this.game.controls.menuFrame();
    if (!this.modal && this.game.scene === 'title' && (menu.confirmPressed || menu.pausePressed)) {
      this.game.continueOrBegin();
      return;
    }
    if (!this.modal && this.game.scene === 'ending' && (menu.confirmPressed || menu.pausePressed)) {
      this.game.endEnding();
      return;
    }
    if (!this.modal) return;
    if (menu.pausePressed && this.modal === 'pause') {
      this.closeModal();
      return;
    }
    if (menu.cancelPressed && this.modalClosable) {
      this.handleModalKey('Escape');
      return;
    }
    const buttons = [...this.modalRoot.querySelectorAll('button')].filter((b) => !b.classList.contains('modal-x') && !b.disabled);
    if (!buttons.length) return;
    if (menu.menuY || menu.menuX) {
      const dir = (menu.menuY || menu.menuX) > 0 ? 1 : -1;
      this.focusIdx = (this.focusIdx + dir + buttons.length) % buttons.length;
      this.paintPadFocus(buttons);
    }
    if (menu.confirmPressed) buttons[Math.min(this.focusIdx, buttons.length - 1)]?.click();
  }

  private paintPadFocus(buttons: HTMLButtonElement[]): void {
    buttons.forEach((b, i) => b.classList.toggle('pad-focus', i === this.focusIdx));
    buttons[this.focusIdx]?.scrollIntoView({ block: 'nearest' });
  }

  private updateParty(): void {
    const el = document.getElementById('party-row');
    if (!el) return;
    const slots = this.game.controls.joined();
    if (slots.length < 2) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    const hearts = slots.map((s) => {
      const body = this.partyBody(s.slot);
      const hp = body ? Math.max(0, body.hp) : 0;
      const max = body ? body.maxHp : 1;
      const pct = Math.round((hp / Math.max(1, max)) * 100);
      const down = body && 'down' in body && body.down ? ' down' : '';
      return `<div class="party-pip${down}" style="--c:${s.color}" title="${escapeHtml(s.name)}">
        <span>${escapeHtml(s.name)}</span>
        <i><b style="width:${pct}%"></b></i>
      </div>`;
    });
    const hint = this.game.controls.pads.length ? '' : `<div class="party-hint">Plug in controllers · Menu joins</div>`;
    el.classList.remove('hidden');
    el.innerHTML = hearts.join('') + hint;
  }

  private partyBody(slot: number): { hp: number; maxHp: number; down?: boolean } | null {
    if (this.game.scene === 'dungeon' && this.game.dungeon) {
      return slot === 0 ? this.game.dungeon.player : this.game.dungeon.coop.find((c) => c.slot === slot) ?? null;
    }
    if (this.game.town) {
      return slot === 0 ? this.game.town.player : this.game.town.coop.find((c) => c.slot === slot) ?? null;
    }
    return null;
  }

  hidePromptNow(): void {
    this.lastPrompt = '∅';
    this.promptEl.className = 'hidden';
    this.promptEl.innerHTML = '';
  }

  setInteractPrompt(prompt: InteractPrompt | null): void {
    const key = prompt ? JSON.stringify(prompt) : '∅';
    if (key === this.lastPrompt) return;
    this.lastPrompt = key;
    if (!prompt) {
      this.promptEl.classList.add('hidden');
      this.promptEl.innerHTML = '';
      return;
    }
    this.promptEl.className = `prompt-card tone-${prompt.tone ?? 'normal'}`;
    const glyph = this.promptGlyph(prompt.key);
    this.promptEl.innerHTML = `
      ${glyph ? `<kbd class="prompt-key">${escapeHtml(glyph)}</kbd>` : `<span class="prompt-dot">${icon('sparkle', 20)}</span>`}
      <div class="prompt-copy">
        <div class="prompt-text">${escapeHtml(prompt.text)}</div>
        ${prompt.sub ? `<div class="prompt-sub">${escapeHtml(prompt.sub)}</div>` : ''}
      </div>
    `;
  }

  // ── Toasts & banners ───────────────────────────────────────────────────────
  toast(text: string, iconName = 'sparkle', tone: 'info' | 'good' | 'warn' = 'info'): void {
    const el = document.createElement('div');
    el.className = `toast toast-${tone}`;
    el.innerHTML = `<span class="toast-icon">${icon(iconName, 20)}</span><span class="toast-text">${escapeHtml(text)}</span>`;
    this.toastsEl.appendChild(el);
    while (this.toastsEl.children.length > 3) {
      this.toastsEl.firstElementChild?.remove();
    }
    window.setTimeout(() => {
      el.classList.add('toast-out');
      window.setTimeout(() => el.remove(), 320);
    }, 3400);
  }

  banner(title: string, sub = '', duration = 2000, tone: 'room' | 'depth' | 'boss' = 'room'): void {
    window.clearTimeout(this.bannerTimer);
    this.bannerEl.className = `banner show banner-${tone}`;
    this.bannerEl.innerHTML = `
      <div class="banner-orn"><span></span>${icon(tone === 'boss' ? 'crown' : tone === 'depth' ? 'sparkle' : 'star', 22)}<span></span></div>
      <div class="banner-title">${escapeHtml(title)}</div>
      ${sub ? `<div class="banner-sub">${escapeHtml(sub)}</div>` : ''}
    `;
    // restart CSS animation
    this.bannerEl.style.animation = 'none';
    void this.bannerEl.offsetWidth;
    this.bannerEl.style.animation = '';
    this.bannerTimer = window.setTimeout(() => {
      this.bannerEl.classList.remove('show');
    }, duration);
  }

  // ── Fade overlay ───────────────────────────────────────────────────────────
  setFade(on: boolean): void {
    this.fadeEl.classList.toggle('on', on);
  }

  // ── HUD updating ───────────────────────────────────────────────────────────
  updateResources(): void {
    const st = this.game.state;
    if (!st) return;
    const showMoon = st.resources.moon > 0 || !!st.clearedDepths[2] || st.buildings.some((b) => b.type === 'moonPlot') || st.citizens.some((c) => c.id === 'aurelia');
    for (const key of RESOURCE_ORDER) {
      const rec = this.resEls.get(key);
      if (!rec) continue;
      const val = Math.floor(st.resources[key]);
      if (rec.last !== val) {
        if (rec.last >= 0 && val > rec.last) {
          rec.pill.classList.remove('bump');
          void rec.pill.offsetWidth;
          rec.pill.classList.add('bump');
        }
        rec.last = val;
        rec.count.textContent = String(val);
      }
      if (key === 'moon') rec.pill.classList.toggle('res-hidden', !showMoon);
    }
  }

  private drawHudPortrait(): void {
    const cv = byId<HTMLCanvasElement>('portrait-canvas');
    this.portraitSpecs = [{ canvas: cv, species: 'otter', isPlayer: true, scale: 1.3, footY: 100 }];
    this.drawPortraits(performance.now() / 1000, true);
    this.portraitSpecs = [];
  }

  private drawPortraits(t: number, once = false): void {
    for (const sp of this.portraitSpecs) {
      const cv = sp.canvas;
      const ctx = cv.getContext('2d');
      if (!ctx) continue;
      ctx.clearRect(0, 0, cv.width, cv.height);
      // soft glow blob behind
      const g = ctx.createRadialGradient(cv.width / 2, cv.height * 0.58, 4, cv.width / 2, cv.height * 0.58, cv.width * 0.5);
      if (sp.isPlayer) {
        g.addColorStop(0, 'rgba(140,236,255,0.34)');
        g.addColorStop(1, 'rgba(140,236,255,0)');
      } else {
        g.addColorStop(0, 'rgba(255,224,138,0.26)');
        g.addColorStop(1, 'rgba(255,224,138,0)');
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.save();
      const blink = (t * 0.65 + (sp.isPlayer ? 0.3 : 1.1)) % 3.8 > 3.62;
      drawCreature(ctx, sp.species, cv.width / 2, sp.footY, {
        t,
        scale: sp.scale,
        isPlayer: sp.isPlayer,
        shadow: false,
        blink,
        lookX: 0.15,
        lookY: 0.02,
        facing: 1,
      });
      if (sp.weapon) {
        drawHeldWeapon(ctx, sp.weapon, cv.width / 2 + 30 * sp.scale * 0.5, sp.footY - 32 * sp.scale, -0.7, sp.scale * 0.55);
      }
      ctx.restore();
    }
    void once;
  }

  private startPortraitLoop(): void {
    this.stopPortraitLoop();
    const loop = (): void => {
      if (!this.modal || this.portraitSpecs.length === 0) {
        this.portraitRaf = 0;
        return;
      }
      this.drawPortraits(performance.now() / 1000);
      this.portraitRaf = requestAnimationFrame(loop);
    };
    this.portraitRaf = requestAnimationFrame(loop);
  }

  private stopPortraitLoop(): void {
    if (this.portraitRaf) cancelAnimationFrame(this.portraitRaf);
    this.portraitRaf = 0;
  }

  updateHud(game: Game): void {
    if (!this.hubMode || !game.state) return;
    const st = game.state;
    this.updateResources();
    let hp = 0;
    let maxHp = 1;
    let snackCd = 0;
    let powerCd = 0;
    let powerCdMax = 1;
    let objective: Objective;
    let weaponId: WeaponId = st.equippedWeapon;
    let powerId: PowerId = st.equippedPower;

    if (this.hubMode === 'town' && game.town) {
      this.bossHud.classList.add('hidden');
      this.roomTag.classList.add('hidden');
      const h = game.town.getHud();
      hp = h.hp;
      maxHp = h.maxHp;
      snackCd = h.snackCd;
      weaponId = h.weaponId;
      powerId = h.powerId;
      objective = game.town.getObjective();
      this.updateParty();
    } else if (this.hubMode === 'dungeon' && game.dungeon) {
      const h = game.dungeon.getHud();
      hp = h.hp;
      maxHp = h.maxHp;
      snackCd = h.snackCd;
      powerCd = h.powerCd;
      powerCdMax = h.powerCdMax;
      weaponId = h.weaponId;
      powerId = h.powerId;
      objective = game.dungeon.objective;
      this.updateParty();
      // Boss bar
      if (h.hasBoss) {
        this.bossHud.classList.remove('hidden');
        this.roomTag.classList.add('hidden');
        this.setCached('bossName', h.bossName, (v) => (this.bossName.textContent = v));
        const pct = clamp((h.bossHp / Math.max(1, h.bossMaxHp)) * 100, 0, 100);
        this.bossChip.style.width = `${pct}%`;
        this.bossHud.classList.toggle('phase2', h.bossPhase >= 1);
        this.setCached('bossPhase', h.bossPhase >= 1 ? 'PHASE 2 · ENRAGED' : 'PHASE 1', (v) => (this.bossPhase.textContent = v));
      } else {
        this.bossHud.classList.add('hidden');
        this.roomTag.classList.remove('hidden');
        const d = game.dungeon.depth;
        this.setCached('roomName', game.dungeon.roomDef.name, (v) => (this.roomTagName.textContent = v));
        this.setCached('roomSub', `Depth ${ROMAN[d.id]} · ${d.name}`, (v) => (this.roomTagSub.textContent = v));
      }
    } else {
      return;
    }

    // Objective
    const okey = `${objective.kicker}|${objective.title}|${objective.sub}|${objective.tag ?? ''}|${objective.target ?? ''}`;
    if (this.cache.objective !== okey) {
      this.cache.objective = okey;
      this.questKicker.textContent = objective.kicker;
      this.questTag.textContent = objective.tag ?? '';
      this.questTag.style.display = objective.tag ? '' : 'none';
      this.questTitle.textContent = objective.title;
      this.questSub.textContent = objective.sub;
      this.questCard.classList.toggle('has-target', !!objective.target);
      this.questCard.dataset.target = objective.target ?? '';
    }

    // HP + snack
    const hpPct = clamp((hp / Math.max(1, maxHp)) * 100, 0, 100);
    this.hpFill.style.width = `${hpPct}%`;
    this.hpFill.classList.toggle('low', hpPct < 32);
    this.setCached('hpText', `${Math.ceil(hp)} / ${Math.round(maxHp)}`, (v) => (this.hpText.textContent = v));
    this.setCached('snack', String(st.resources.berry), (v) => (this.snackCount.textContent = v));
    this.snackChip.classList.toggle('cooling', snackCd > 0);
    if (snackCd > 0) this.snackChip.title = `Sunberry snack recharging… ${snackCd.toFixed(1)}s`;
    else this.snackChip.title = 'Eat a Sunberry to restore health (Q)';

    // Equipped cards
    const wDef = WEAPONS[weaponId] ?? WEAPONS.tideblade;
    if (this.cache.weaponId !== weaponId) {
      this.cache.weaponId = weaponId;
      this.abWeaponIcon.innerHTML = icon(wDef.icon, 36);
      this.abWeaponName.textContent = wDef.name;
    }
    const pDef = POWERS[powerId] ?? POWERS.bubbleBurst;
    if (this.cache.powerId !== powerId) {
      this.cache.powerId = powerId;
      this.abPowerIcon.innerHTML = icon(pDef.icon, 36);
      this.abPowerName.textContent = pDef.name;
    }
    if (this.hubMode === 'dungeon') {
      if (powerCd > 0.02) {
        this.abPowerCd.style.display = 'flex';
        this.abPowerCd.textContent = powerCd >= 1 ? `${Math.ceil(powerCd)}s` : powerCd.toFixed(1);
        this.abPowerCd.classList.add('cooling');
      } else {
        this.abPowerCd.style.display = 'none';
        this.abPowerCd.classList.remove('cooling');
      }
    } else {
      this.abPowerCd.style.display = 'none';
    }
  }

  private setCached(key: string, value: string, apply: (v: string) => void): void {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    apply(value);
  }

  // ── Modal routing ──────────────────────────────────────────────────────────
  isModalOpen(): boolean {
    return this.modal !== null;
  }

  openModal(name: ModalName, data: Record<string, any> | null = null, opts: { closable?: boolean; silent?: boolean } = {}): void {
    this.stopPortraitLoop();
    this.portraitSpecs = [];
    this.modal = name;
    this.modalData = data;
    this.modalClosable = opts.closable ?? true;
    if (name === 'lift') {
      this.liftSelected = this.recommendedLiftSelection();
    }
    if (name === 'confirm') {
      this.modalClosable = true;
    }
    this.game.input.clear();
    this.game.onModalOpened(name);
    if (!opts.silent) {
      this.game.audio.sfx('open', { volume: 0.5 });
    }
    this.hidePromptNow();
    this.renderModal();
  }

  private recommendedLiftSelection(): number | 'surface' {
    const st = this.game.state;
    if (st.surfaceUnlocked && !st.endingSeen) return 'surface';
    const next = nextDepthToClear(st.clearedDepths);
    if (next > 0 && isDepthUnlocked(st.clearedDepths, next)) return next;
    if (st.surfaceUnlocked) return 'surface';
    return 1;
  }

  closeModal(silent = false): void {
    if (!this.modal) return;
    this.closeModalInternal(silent);
  }

  private closeModalInternal(silent = false): void {
    const prev = this.modal;
    const data = this.modalData;
    this.clearTimers();
    this.stopPortraitLoop();
    this.portraitSpecs = [];
    this.modal = null;
    this.modalData = null;
    this.confirmCb = null;
    this.confirmReopen = null;
    this.modalRoot.innerHTML = '';
    this.game.input.clear();
    this.lastPrompt = '';
    this.hidePromptNow();
    if (!silent) this.game.audio.sfx('close', { volume: 0.4 });
    if (prev === 'hatch' && data?.citizen) {
      this.game.afterHatch(data.citizen as Citizen);
    }
    this.game.onModalClosed(prev);
  }

  private closeModalSilent(): void {
    this.clearTimers();
    this.stopPortraitLoop();
    this.modal = null;
    this.modalData = null;
    this.modalRoot.innerHTML = '';
  }

  handleModalKey(code: string): void {
    if (!this.modal) return;
    if (code === 'Escape') {
      if (!this.modalClosable) return;
      if (this.modal === 'confirm' && this.confirmReopen) {
        const reopen = this.confirmReopen;
        this.closeModalInternal(true);
        this.openModal(reopen, null, { silent: true });
        return;
      }
      this.closeModal();
      return;
    }
    if (this.modal === 'citizens' && code === 'Tab') this.closeModal();
    else if (this.modal === 'map' && code === 'KeyM') this.closeModal();
    else if (this.modal === 'help' && code === 'KeyH') this.closeModal();
    else if (this.modal === 'build' && code === 'KeyB') this.closeModal();
  }

  openHelp(): void {
    this.openModal('help');
  }

  openConfirm(opts: { title: string; body: string; confirmLabel: string; cancelLabel?: string; danger?: boolean; onConfirm: () => void; reopen?: ModalName | null }): void {
    this.confirmCb = opts.onConfirm;
    this.confirmReopen = opts.reopen ?? null;
    this.openModal('confirm', {
      title: opts.title,
      body: opts.body,
      confirmLabel: opts.confirmLabel,
      cancelLabel: opts.cancelLabel ?? 'Never mind',
      danger: !!opts.danger,
    });
  }

  openBossReward(info: BossRewardInfo): void {
    this.openModal('reward', info as unknown as Record<string, any>, { silent: true });
    this.game.audio.sfx('unlock', { volume: 0.7 });
  }

  openHatch(citizen: Citizen): void {
    this.openModal('hatch', { citizen, phase: 'egg' }, { closable: false, silent: true });
    this.game.audio.sfx('egg', { volume: 0.65 });
    // Re-render at 650ms to show cracks, then reveal at 1550ms
    this.setTimeoutTracked(() => {
      if (this.modal !== 'hatch' || !this.modalData || this.modalData.phase !== 'egg') return;
      this.modalData.cracks = true;
      this.renderModal();
    }, 650);
    this.setTimeoutTracked(() => {
      if (this.modal !== 'hatch' || !this.modalData) return;
      this.modalData.phase = 'reveal';
      this.modalClosable = true;
      this.renderModal();
      this.game.audio.sfx('hatch', { volume: 0.85 });
    }, 1550);
  }

  private setTimeoutTracked(fn: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  private clearTimers(): void {
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
  }

  // ── Action handler ─────────────────────────────────────────────────────────
  private handleAction(action: string, el: HTMLElement): void {
    const st = this.game.state;
    switch (action) {
      case 'open-build':
        if (this.game.town) {
          this.game.audio.sfx('click');
          this.openModal('build');
        }
        break;
      case 'open-citizens':
        this.game.audio.sfx('click');
        this.openModal('citizens');
        break;
      case 'open-map':
        if (this.game.dungeon) {
          this.game.audio.sfx('click');
          this.openModal('map');
        }
        break;
      case 'close':
        this.closeModal();
        break;
      case 'pick-build': {
        const type = (el.dataset.type ?? '') as BuildingId;
        if (this.game.town && this.game.town.startPlacement(type)) {
          this.closeModal(true);
          this.game.audio.sfx('click');
        }
        break;
      }
      case 'set-job': {
        const id = el.dataset.id ?? '';
        const job = (el.dataset.job ?? 'idle') as Job;
        if (this.game.setCitizenJob(id, job)) {
          this.renderModal();
        }
        break;
      }
      case 'altar-tab':
        this.altarTab = (el.dataset.tab ?? 'weapons') as 'weapons' | 'powers' | 'blessings';
        this.game.audio.sfx('click', { volume: 0.4 });
        this.renderModal();
        break;
      case 'craft-weapon': {
        const id = (el.dataset.id ?? '') as WeaponId;
        if (this.game.craftWeapon(id)) this.renderModal();
        break;
      }
      case 'equip-weapon': {
        const id = (el.dataset.id ?? '') as WeaponId;
        if (this.game.equipWeapon(id)) this.renderModal();
        break;
      }
      case 'craft-power': {
        const id = (el.dataset.id ?? '') as PowerId;
        if (this.game.craftPower(id)) this.renderModal();
        break;
      }
      case 'equip-power': {
        const id = (el.dataset.id ?? '') as PowerId;
        if (this.game.equipPower(id)) this.renderModal();
        break;
      }
      case 'bless': {
        const key = (el.dataset.key ?? 'vitality') as BlessingKey;
        if (this.game.buyBlessing(key)) this.renderModal();
        break;
      }
      case 'lift-select': {
        const raw = el.dataset.id ?? '';
        const next = raw === 'surface' ? 'surface' : Number(raw);
        if (next === 'surface') {
          if (st.surfaceUnlocked) {
            this.liftSelected = 'surface';
            this.game.audio.sfx('click', { volume: 0.4 });
          } else {
            this.game.audio.sfx('deny', { volume: 0.5 });
          }
        } else if (isDepthUnlocked(st.clearedDepths, next)) {
          this.liftSelected = next;
          this.game.audio.sfx('click', { volume: 0.4 });
        } else {
          this.game.audio.sfx('deny', { volume: 0.5 });
        }
        this.renderModal();
        break;
      }
      case 'party-toggle': {
        const id = el.dataset.id ?? '';
        const c = st.citizens.find((x) => x.id === id);
        if (!c) break;
        const nextJob: Job = c.job === 'guard' ? 'idle' : 'guard';
        if (this.game.setCitizenJob(id, nextJob)) this.renderModal();
        break;
      }
      case 'lift-go': {
        const sel = this.liftSelected;
        if (sel === 'surface') {
          if (!st.surfaceUnlocked) break;
          if (st.eggs.length > 0) {
            this.game.audio.sfx('deny', { volume: 0.5 });
            break;
          }
          this.closeModal(true);
          this.game.startEnding();
        } else if (typeof sel === 'number' && isDepthUnlocked(st.clearedDepths, sel)) {
          this.closeModal(true);
          this.game.enterDungeon(sel);
        }
        break;
      }
      case 'reward-home':
        this.closeModal(true);
        this.game.returnToTownFromBoss();
        break;
      case 'reward-stay':
        this.closeModal(true);
        break;
      case 'hatch-done':
        this.closeModal();
        break;
      case 'map-retreat':
        this.closeModal(true);
        this.game.retreatToTown();
        break;
      case 'open-settings':
        this.settingsReturn = this.modal;
        this.game.audio.sfx('click');
        this.openModal('settings');
        break;
      case 'settings-back':
        if (this.settingsReturn === 'pause') this.openModal('pause', null, { silent: true });
        else this.closeModal();
        break;
      case 'settings-tab':
        this.settingsTab = (el.dataset.tab as 'display' | 'audio' | 'controls' | 'players') || 'display';
        this.game.audio.sfx('click', { volume: 0.35 });
        this.renderModal();
        break;
      case 'set-graphics':
        this.game.updatePrefs({ graphics: el.dataset.value as 'performance' | 'balanced' | 'beautiful' });
        this.renderModal();
        break;
      case 'set-res':
        this.game.updatePrefs({ resolution: el.dataset.value as 'auto' | '1280x720' | '1600x900' | '1920x1080' | '2560x1440' });
        this.renderModal();
        break;
      case 'set-fps':
        this.game.updatePrefs({ fpsCap: Number(el.dataset.value) as 0 | 30 | 60 | 120 });
        this.renderModal();
        break;
      case 'toggle-shake':
        this.game.updatePrefs({ screenShake: !this.game.prefs.screenShake });
        this.renderModal();
        break;
      case 'toggle-showfps':
        this.game.updatePrefs({ showFps: !this.game.prefs.showFps });
        this.renderModal();
        break;
      case 'toggle-fullscreen':
        this.game.updatePrefs({ fullscreen: !this.game.prefs.fullscreen });
        this.renderModal();
        break;
      case 'toggle-rumble':
        this.game.updatePrefs({ rumble: !this.game.prefs.rumble });
        this.renderModal();
        break;
      case 'toggle-buddy':
        this.game.controls.setKeyboardBuddy(!this.game.prefs.keyboardBuddy);
        this.game.updatePrefs({ keyboardBuddy: this.game.prefs.keyboardBuddy });
        this.renderModal();
        break;
      case 'settings-sound':
        this.game.toggleSound();
        this.renderModal();
        break;
      case 'bind-key':
        this.game.controls.beginCapture('key', (el.dataset.id ?? 'attack') as ActionId, 'lumi');
        this.renderModal();
        break;
      case 'bind-buddy':
        this.game.controls.beginCapture('key', (el.dataset.id ?? 'attack') as ActionId, 'buddy');
        this.renderModal();
        break;
      case 'bind-pad':
        this.game.controls.beginCapture('pad', (el.dataset.id ?? 'attack') as ActionId);
        this.renderModal();
        break;
      case 'reset-binds':
        this.game.controls.resetBindings();
        this.game.updatePrefs({});
        this.renderModal();
        break;
      case 'pad-lumi':
        this.game.controls.assignPadToLumi(Number(el.dataset.index));
        this.renderModal();
        break;
      case 'pad-split':
        this.game.controls.splitPad(Number(el.dataset.index));
        this.renderModal();
        break;
      case 'leave-slot':
        this.game.controls.leave(Number(el.dataset.slot));
        this.renderModal();
        break;
      case 'pause-resume':
        this.closeModal();
        break;
      case 'pause-help':
        this.openHelp();
        break;
      case 'pause-sound':
        this.game.toggleSound();
        this.updateSoundIcon();
        break;
      case 'pause-title':
        this.closeModal(true);
        this.game.saveAndTitle();
        break;
      case 'pause-reset':
        this.openConfirm({
          title: 'Start a brand new journey?',
          body: 'This erases Lumen Hollow, every rescued citizen, and all dungeon progress. There is no undo — the deep keeps what it is given.',
          confirmLabel: 'Erase & Begin Anew',
          cancelLabel: 'Keep My Haven',
          danger: true,
          reopen: 'pause',
          onConfirm: () => this.game.startNewJourney(),
        });
        break;
      case 'confirm-yes': {
        const cb = this.confirmCb;
        this.closeModalInternal(true);
        if (cb) cb();
        break;
      }
      case 'confirm-no': {
        const reopen = this.confirmReopen;
        this.closeModalInternal(true);
        if (reopen) this.openModal(reopen, null, { silent: true });
        else if (this.game.scene === 'title') this.showTitle(this.game.hasSave() ? this.game.state : null);
        break;
      }
      case 'credits-close':
        this.closeModal();
        break;
      default:
        break;
    }
  }

  // ── Modal rendering ────────────────────────────────────────────────────────
  private renderModal(): void {
    if (!this.modal) return;
    this.stopPortraitLoop();
    this.portraitSpecs = [];
    let body = '';
    let sizeClass = '';
    switch (this.modal) {
      case 'build':
        body = this.buildModalHTML();
        sizeClass = 'modal-wide';
        break;
      case 'citizens':
        body = this.citizensModalHTML();
        sizeClass = 'modal-wide';
        break;
      case 'lift':
        body = this.liftModalHTML();
        sizeClass = 'modal-lift';
        break;
      case 'altar':
        body = this.altarModalHTML();
        sizeClass = 'modal-xwide';
        break;
      case 'hatch':
        body = this.hatchModalHTML();
        sizeClass = 'modal-hatch';
        break;
      case 'reward':
        body = this.rewardModalHTML();
        sizeClass = 'modal-reward';
        break;
      case 'map':
        body = this.mapModalHTML();
        sizeClass = 'modal-map';
        break;
      case 'help':
        body = this.helpModalHTML();
        sizeClass = 'modal-help';
        break;
      case 'pause':
        body = this.pauseModalHTML();
        sizeClass = 'modal-pause';
        break;
      case 'settings':
        body = this.settingsModalHTML();
        sizeClass = 'modal-xwide';
        break;
      case 'confirm':
        body = this.confirmModalHTML();
        sizeClass = 'modal-confirm';
        break;
      case 'credits':
        body = this.creditsModalHTML();
        sizeClass = 'modal-confirm';
        break;
    }
    const closeBtn = this.modalClosable
      ? `<button class="modal-x" data-action="close" aria-label="Close">${icon('close', 20)}</button>`
      : '';
    this.modalRoot.innerHTML = `<div class="modal-backdrop" data-action="backdrop"><div class="modal modal-${this.modal} ${sizeClass}" role="dialog" aria-modal="true">${closeBtn}${body}</div></div>`;
    this.afterRenderModal();
  }

  private afterRenderModal(): void {
    if (this.modal === 'citizens') {
      for (const cv of Array.from(this.modalRoot.querySelectorAll<HTMLCanvasElement>('canvas[data-portrait]'))) {
        const id = cv.dataset.portrait ?? '';
        const c = this.game.state.citizens.find((x) => x.id === id);
        if (!c) continue;
        this.portraitSpecs.push({ canvas: cv, species: c.species, isPlayer: id === 'pip', scale: 1.55, footY: 122 });
      }
      this.startPortraitLoop();
    } else if (this.modal === 'hatch' && this.modalData?.phase === 'reveal') {
      const cv = document.getElementById('hatch-portrait') as HTMLCanvasElement | null;
      if (cv && this.modalData.citizen) {
        this.portraitSpecs.push({ canvas: cv, species: this.modalData.citizen.species as Species, isPlayer: this.modalData.citizen.id === 'pip', scale: 3.0, footY: 335 });
        this.startPortraitLoop();
      }
      this.updateSoundIcon();
    }
    if (this.modal === 'pause') {
      this.updateSoundIcon();
    }
    if (this.modal === 'settings') {
      this.focusIdx = 0;
      for (const input of this.modalRoot.querySelectorAll<HTMLInputElement>('input[data-mix]')) {
        input.addEventListener('input', () => {
          const which = input.dataset.mix;
          const v = Number(input.value) / 100;
          if (which === 'music') this.game.updatePrefs({ musicVolume: v });
          else this.game.updatePrefs({ sfxVolume: v });
        });
      }
    }
  }

  private modalHeader(kicker: string, title: string, sub = '', extra = ''): string {
    return `<div class="modal-head">
      <div class="modal-head-copy">
        <div class="eyebrow">${kicker}</div>
        <h2 class="modal-title">${title}</h2>
        ${sub ? `<p class="modal-sub">${sub}</p>` : ''}
      </div>
      ${extra}
    </div>`;
  }

  private costChips(cost: Partial<Record<ResourceKey, number>>, resources: MetaState['resources'], showHave = false): string {
    return (Object.keys(cost) as ResourceKey[])
      .filter((k) => (cost[k] ?? 0) > 0)
      .map((k) => {
        const need = cost[k] ?? 0;
        const have = resources[k];
        const ok = have >= need;
        return `<span class="cost-chip ${ok ? 'ok' : 'bad'}" title="${RESOURCES[k].name}: you have ${have}, need ${need}">${icon(RESOURCES[k].icon, 18)}<span>${need}</span>${showHave ? `<em>/${have}</em>` : ''}</span>`;
      })
      .join('');
  }

  // ── Build modal ────────────────────────────────────────────────────────────
  private buildModalHTML(): string {
    const st = this.game.state;
    const builtCount = st.stats.buildsCompleted;
    const cards = BUILDING_ORDER.map((id) => {
      const def = BUILDINGS[id];
      const count = st.buildings.filter((b) => b.type === id).length;
      const locked = def.unlockDepth > 0 && !st.clearedDepths[def.unlockDepth];
      const maxed = count >= def.max;
      const afford = canAfford(st.resources, def.cost);
      const disabled = locked || maxed || !afford;
      const statusChip = locked
        ? `<span class="status-chip locked">${icon('lock', 14)} Clear Depth ${def.unlockDepth}</span>`
        : maxed
          ? `<span class="status-chip maxed">At limit · ${count}/${def.max}</span>`
          : `<span class="status-chip count">${count}/${def.max} built</span>`;
      return `<button class="build-card ${disabled ? 'disabled' : ''} ${locked ? 'locked' : ''}" style="--tint:${def.tint}" data-action="pick-build" data-type="${id}" ${disabled ? 'disabled' : ''} title="${escapeHtml(locked ? `Unlocks after clearing Depth ${def.unlockDepth}: ${getDepth(def.unlockDepth).name}` : def.desc)}">
        <div class="build-top">
          <span class="build-icon">${icon(def.icon, 42)}</span>
          <div class="build-name-wrap">
            <span class="build-name">${def.name}</span>
            <span class="build-blurb">${def.blurb}</span>
          </div>
          ${statusChip}
        </div>
        <div class="build-desc">${def.desc}</div>
        <div class="build-foot">
          <div class="cost-row">${this.costChips(def.cost, st.resources, true)}</div>
          <span class="build-go">${locked ? icon('lock', 16) : maxed ? 'Full' : afford ? `Place ${icon('arrowRight', 16)}` : 'Need more'}</span>
        </div>
        ${locked ? `<div class="card-ribbon">${icon('lock', 14)} Clear ${getDepth(def.unlockDepth).name} first</div>` : ''}
      </button>`;
    }).join('');
    return `${this.modalHeader('BLUEPRINTS', 'Grow your haven', 'Pick a blueprint, then click a glowing spot on the terrace. Materials are only spent when you place it.', `<div class="header-chip">${icon('hammer', 18)} ${builtCount} raised</div>`)}
      <div class="build-grid">${cards}</div>
      <div class="modal-note">${icon('info', 18)} <span><b>Citizens build for you:</b> assign someone to <b>Builder</b> in the Citizens panel (<kbd>Tab</kbd>) and they will walk over and hammer automatically. You can also hold <kbd>F</kbd> beside a blueprint to help.</span></div>
      <div class="modal-foot"><button class="btn btn-ghost" data-action="close">Back to town <kbd>Esc</kbd></button></div>`;
  }

  // ── Citizens modal ─────────────────────────────────────────────────────────
  private citizensModalHTML(): string {
    const st = this.game.state;
    const guards = st.citizens.filter((c) => c.job === 'guard');
    const inDungeon = this.game.scene === 'dungeon';
    const cards = st.citizens
      .map((c) => {
        const cur = JOBS[c.job];
        const buttons = JOB_ORDER.map((j) => {
          const info = JOBS[j];
          return `<button class="job-btn ${c.job === j ? 'active' : ''}" style="--job:${info.color}" data-action="set-job" data-id="${c.id}" data-job="${j}" title="${info.desc}">
            ${icon(info.icon, 20)}<span>${info.name}</span>
          </button>`;
        }).join('');
        return `<div class="citizen-card" style="--job:${cur.color}">
          <div class="citizen-portrait"><canvas width="136" height="136" data-portrait="${c.id}"></canvas></div>
          <div class="citizen-main">
            <div class="citizen-head">
              <div>
                <div class="citizen-name">${escapeHtml(c.name)} <span class="citizen-species">${SPECIES_NAME[c.species]}</span></div>
                <div class="citizen-trait">${icon('sparkle', 15)} <b>${escapeHtml(c.traitName)}</b> — ${escapeHtml(c.traitDesc)}</div>
              </div>
              <div class="citizen-current" style="--job:${cur.color}">${icon(cur.icon, 18)} ${cur.name}</div>
            </div>
            <div class="citizen-blurb">${escapeHtml(this.citizenBlurb(c))}</div>
            <div class="job-grid">${buttons}</div>
          </div>
        </div>`;
      })
      .join('');
    const guardNames = guards.length > 0 ? guards.map((g) => g.name).join(', ') : 'nobody yet';
    return `${this.modalHeader('YOUR NEIGHBORS', 'Citizens of Lumen Hollow', 'Click a job to reassign instantly — everyone can do everything, and traits give each friend a special edge.', `<div class="header-chip">${icon('idle', 18)} ${st.citizens.length} ${st.citizens.length === 1 ? 'citizen' : 'citizens'}</div>`)}
      ${inDungeon ? `<div class="modal-note warn">${icon('info', 18)} <span>You are in a dungeon right now. Job changes apply to the town immediately; new <b>Guardians</b> will join you on your next descent.</span></div>` : ''}
      <div class="citizens-list">${cards}</div>
      <div class="modal-note">${icon('guard', 18)} <span><b>Guardians joining your next descent:</b> ${escapeHtml(guardNames)}. Up to two Guardians fight beside you in dungeons.</span></div>
      <div class="modal-foot"><button class="btn btn-ghost" data-action="close">Done <kbd>Esc</kbd></button></div>`;
  }

  private citizenBlurb(c: Citizen): string {
    const tpl = Object.values(CITIZEN_TEMPLATES).find((t) => t.id === c.id);
    return tpl?.blurb ?? 'A treasured neighbor of Lumen Hollow.';
  }

  // ── Lift modal ─────────────────────────────────────────────────────────────
  private liftModalHTML(): string {
    const st = this.game.state;
    const sel = this.liftSelected ?? this.recommendedLiftSelection();
    this.liftSelected = sel;
    const surfaceOn = st.surfaceUnlocked;
    const nextId = nextDepthToClear(st.clearedDepths);

    const row = (id: number | 'surface', label: string, sub: string, createdAt: string, unlocked: boolean, cleared: boolean, accent: string, accent2: string) => {
      const active = sel === id;
      const iconHtml = id === 'surface' ? icon('sun', 26) : icon('sparkle', 22);
      const status = !unlocked ? icon('lock', 18) : cleared ? icon('check', 18) : icon('play', 16);
      return `<button class="lift-row ${active ? 'active' : ''} ${!unlocked ? 'locked' : ''}" style="--a:${accent};--b:${accent2}" data-action="lift-select" data-id="${id}" ${!unlocked ? 'disabled' : ''}>
        <span class="lift-row-art">${iconHtml}</span>
        <span class="lift-row-copy"><span class="lift-row-name">${label}</span><span class="lift-row-sub">${sub}</span></span>
        <span class="lift-row-status">${status}</span>
      </button>`;
    };

    const rows: string[] = [];
    rows.push(row('surface', 'The Surface', surfaceOn ? (st.endingSeen ? 'Visit the sunrise again' : 'The sky is calling') : 'Sealed above the clouds', 'linear-gradient(160deg,#ffbd7a,#5b4d9c 55%,#141a4c)', surfaceOn, st.endingSeen, '#ffbd7a', '#5b4d9c'));
    for (const id of [...DEPTH_IDS].reverse()) {
      const d = getDepth(id);
      const unlocked = isDepthUnlocked(st.clearedDepths, id);
      const cleared = !!st.clearedDepths[id];
      rows.push(row(id, d.name, unlocked ? (cleared ? 'Guardian at rest · revisit for echoes' : d.tagline) : `Sealed · clear Depth ${id - 1}`, `linear-gradient(160deg,${d.bgTop},${d.bgBottom})`, unlocked, cleared, d.accent, d.accent2));
    }

    let detail = '';
    let goLabel = '';
    let goDisabled = true;
    let art = '';
    if (sel === 'surface') {
      const allClear = allDepthsCleared(st.clearedDepths);
      const eggsPending = st.eggs.length;
      const canAscend = surfaceOn && eggsPending === 0;
      art = `<div class="lift-preview" style="--pa:#ffbd7a;--pb:#5b4d9c"><div class="lp-sun"></div><div class="lp-hill lp-hill-a"></div><div class="lp-hill lp-hill-b"></div><div class="lp-bigicon">${canAscend || st.endingSeen ? icon('sun', 66) : icon('lock', 56)}</div><span class="lp-roman">SKY</span></div>`;
      detail = `
        <div class="eyebrow">THE WORLD ABOVE</div>
        <h3 class="lift-title">The Surface</h3>
        <p class="lift-tag">“Wind. Warmth. A horizon that does not end.”</p>
        <p class="lift-lore">${surfaceOn ? 'Every guardian is at peace. The Lift of Tides has remembered its way up, and the doors will open onto the sunrise you have been climbing toward all along.' : 'The oldest stories say the Lift was built to touch the open air. Four guardians keep its path sealed — each one holds a piece of the way up.'}</p>
        <div class="reward-list">
          ${[1, 2, 3, 4].map((id) => {
            const d = getDepth(id);
            const done = !!st.clearedDepths[id];
            return `<span class="reward-chip ${done ? 'done' : ''}">${icon(done ? 'check' : 'lock', 16)} ${d.name}</span>`;
          }).join('')}
        </div>
        ${surfaceOn && eggsPending > 0 ? `<div class="modal-note warn">${icon('egg', 18)} <span><b>${eggsPending} rescued ${eggsPending === 1 ? 'friend is' : 'friends are'} still waiting in ${eggsPending === 1 ? 'an egg' : 'eggs'} at the Brood Nest.</b> Hatch everyone first — nobody gets left behind when you ride to the Surface.</span></div>` : ''}
        ${surfaceOn && eggsPending === 0 ? `<div class="surface-ready">${icon('sun', 22)} <span>${st.endingSeen ? 'You have stood in the sunrise. You can always go back.' : 'The way to the sky is open. Everyone is waiting at the lift.'}</span></div>` : ''}
        ${!surfaceOn ? `<div class="modal-note">${icon('info', 18)} <span>Defeat all four Depth Guardians to wake the Surface lift. You can revisit any cleared depth for Glowpearls and materials.</span></div>` : ''}
      `;
      goLabel = eggsPending > 0 && surfaceOn ? 'Hatch your rescued friends first' : st.endingSeen ? 'Ascend to the Sunrise' : 'Ascend to the Surface';
      goDisabled = !canAscend;
      void allClear;
    } else {
      const d = getDepth(sel as number);
      const unlocked = isDepthUnlocked(st.clearedDepths, sel as number);
      const cleared = !!st.clearedDepths[sel as number];
      const tpl = CITIZEN_TEMPLATES[d.id];
      const unlocks = recipeUnlockNames(d.id);
      art = `<div class="lift-preview" style="--pa:${d.accent};--pb:${d.accent2};background:radial-gradient(circle at 50% 28%, ${d.accent}33, transparent 55%), linear-gradient(165deg, ${d.bgTop}, ${d.bgBottom})">
        <div class="lp-bigicon">${unlocked ? (cleared ? icon('crown', 58) : icon('sparkle', 58)) : icon('lock', 52)}</div>
        <span class="lp-roman">${ROMAN[d.id]}</span>
        <div class="lp-layer lp-layer-a"></div><div class="lp-layer lp-layer-b"></div>
      </div>`;
      detail = `
        <div class="eyebrow" style="color:${d.accent}">${d.subtitle.toUpperCase()}</div>
        <div class="lift-title-row"><h3 class="lift-title">${d.name}</h3><span class="status-chip ${cleared ? 'done' : unlocked ? 'open' : 'locked'}">${cleared ? `${icon('check', 14)} Cleared` : unlocked ? 'Open' : `${icon('lock', 14)} Locked`}</span></div>
        <p class="lift-tag">“${d.tagline}”</p>
        <p class="lift-lore">${d.lore}</p>
        <div class="lift-facts">
          <div class="fact"><span class="fact-label">${icon('crown', 16)} Guardian</span><span class="fact-value">${d.bossName} <em>· ${d.bossTitle}</em></span></div>
          <div class="fact"><span class="fact-label">${icon('egg', 16)} Rescued friend</span><span class="fact-value">${cleared ? 'Egg already found' : `${tpl.name} the ${SPECIES_NAME[tpl.species]} <em>· ${tpl.traitName}</em>`}</span></div>
          <div class="fact"><span class="fact-label">${icon('pearl', 16)} Guardian's gift</span><span class="fact-value">${cleared ? `${Math.max(3, Math.round(d.bossPearls * 0.35))} Glowpearls on revisit` : `${d.bossPearls} Glowpearls`} ${unlocks.length ? `· Unlocks ${unlocks.join(' & ')}` : ''}</span></div>
        </div>
        ${!unlocked ? `<div class="modal-note warn">${icon('lock', 18)} <span>Sealed by the guardian of <b>${getDepth(d.id - 1).name}</b>. Clear Depth ${d.id - 1} to open this level of the Lift.</span></div>` : ''}
        ${unlocked && cleared ? `<div class="modal-note">${icon('refresh', 18)} <span>The guardian will rise again as an <b>echo</b> — a shorter rematch for extra Glowpearls. Your rescued egg stays safe.</span></div>` : ''}
      `;
      goLabel = cleared ? `Revisit ${d.name}` : `Descend to ${d.name}`;
      goDisabled = !unlocked;
    }

    // Party & helpers
    const guards = st.citizens.filter((c) => c.job === 'guard');
    const partyChips = st.citizens
      .map((c) => {
        const isGuard = c.job === 'guard';
        const blocked = !isGuard && guards.length >= 2;
        return `<button class="party-chip ${isGuard ? 'active' : ''}" data-action="party-toggle" data-id="${c.id}" title="${isGuard ? 'Click to bench' : blocked ? 'Two guardians already chosen — bench one first' : `Ask ${c.name} to join your party`}">
          ${icon('guard', 16)} ${escapeHtml(c.name)} ${isGuard ? icon('check', 14) : ''}
        </button>`;
      })
      .join('');
    const builderCount = st.citizens.filter((c) => c.job === 'build').length;
    const partyBlock = `
      <div class="party-block">
        <div class="party-head"><span>${icon('guard', 18)} Guardians joining you</span><span class="party-count">${guards.length}/2</span></div>
        <div class="party-chips">${partyChips}</div>
        <div class="party-hint">${guards.length === 0 ? (builderCount === 0 ? 'No Guardians yet — take a friend along! You can also assign a Builder in the Citizens panel.' : 'No Guardians yet — take a friend along!') : `${guards.map((g) => g.name).join(' & ')} will fight beside you.`}${guards.length < 2 && st.citizens.length === 1 ? ' Rescue more citizens from guardians to grow your party.' : ''}</div>
      </div>`;

    return `${this.modalHeader('THE TIDE LIFT', 'Where shall the tide take you?', 'Each level of the Lift must be unlocked by besting the guardian below it. Revisit cleared depths any time for Glowpearls and materials.', `<div class="header-chip">${icon('pearl', 18)} ${st.resources.pearl} Glowpearls</div>`)}
      <div class="lift-layout">
        <div class="lift-list">${rows.join('')}</div>
        <div class="lift-detail">
          <div class="lift-detail-top">${art}<div class="lift-detail-copy">${detail}</div></div>
        </div>
      </div>
      ${partyBlock}
      <div class="modal-foot modal-foot-split">
        <button class="btn btn-ghost" data-action="close">Stay in town <kbd>Esc</kbd></button>
        <button class="btn btn-primary btn-go" data-action="lift-go" ${goDisabled ? 'disabled' : ''}>${icon(sel === 'surface' ? 'sun' : 'sparkle', 20)} ${goLabel}</button>
      </div>`;
  }

  // ── Altar modal ────────────────────────────────────────────────────────────
  private altarModalHTML(): string {
    const st = this.game.state;
    const tab = this.altarTab;
    const tabs: [typeof tab, string, string][] = [
      ['weapons', 'Weapons', 'guard'],
      ['powers', 'Powers', 'bubbleBurst'],
      ['blessings', 'Blessings', 'pearl'],
    ];
    const tabsHtml = tabs
      .map(([id, label, ic]) => `<button class="tab-btn ${tab === id ? 'active' : ''}" data-action="altar-tab" data-tab="${id}">${icon(ic, 19)} ${label}</button>`)
      .join('');
    let content = '';

    if (tab === 'weapons') {
      content = WEAPON_ORDER.map((id) => {
        const def = WEAPONS[id];
        const owned = st.unlockedWeapons.includes(id);
        const equipped = st.equippedWeapon === id;
        const recipe = isRecipeUnlocked(st, 'weapon', id);
        const afford = canAfford(st.resources, def.cost);
        let action = '';
        if (equipped) action = `<button class="btn btn-small btn-equipped" disabled>${icon('check', 16)} Equipped</button>`;
        else if (owned) action = `<button class="btn btn-small btn-primary" data-action="equip-weapon" data-id="${id}">Equip</button>`;
        else if (!recipe) action = `<span class="lock-note">${icon('lock', 16)} Defeat ${getDepth(def.unlockDepth).bossName} in Depth ${def.unlockDepth}</span>`;
        else action = `<button class="btn btn-small btn-primary" data-action="craft-weapon" data-id="${id}" ${afford ? '' : 'disabled'}>Craft & Equip</button>`;
        const speed = def.swingTime <= 0.24 ? 'Fast' : def.swingTime <= 0.35 ? 'Balanced' : 'Heavy';
        const dmg = def.dmg.join(' / ');
        return `<div class="altar-card ${equipped ? 'equipped' : ''} ${!owned && !recipe ? 'locked' : ''}" style="--c:${def.color}">
          <div class="altar-card-head">
            <span class="altar-icon">${icon(def.icon, 40)}</span>
            <div class="altar-title-wrap">
              <div class="altar-name">${def.name}</div>
              <div class="altar-sub">${def.subtitle} <span class="rarity-dot">·</span> ${def.rarity}</div>
            </div>
            ${equipped ? `<span class="equipped-tag">${icon('check', 14)} Equipped</span>` : owned ? `<span class="owned-tag">Owned</span>` : ''}
          </div>
          <p class="altar-desc">${def.desc}</p>
          <div class="altar-stats">
            <span class="stat-chip">${icon('guard', 15)} Combo <b>${dmg}</b></span>
            <span class="stat-chip">${icon('dash', 15)} Speed <b>${speed}</b></span>
            <span class="stat-chip">Reach <b>${def.range}</b></span>
          </div>
          <div class="altar-passive"><b>${def.passiveName}:</b> ${def.passiveDesc}</div>
          <div class="altar-foot">
            <div class="cost-row">${!owned && recipe ? this.costChips(def.cost, st.resources, false) : ''}</div>
            <div class="altar-action">${action}</div>
          </div>
        </div>`;
      }).join('');
    } else if (tab === 'powers') {
      content = POWER_ORDER.map((id) => {
        const def = POWERS[id];
        const owned = st.unlockedPowers.includes(id);
        const equipped = st.equippedPower === id;
        const recipe = isRecipeUnlocked(st, 'power', id);
        const afford = canAfford(st.resources, def.cost);
        let action = '';
        if (equipped) action = `<button class="btn btn-small btn-equipped" disabled>${icon('check', 16)} Equipped</button>`;
        else if (owned) action = `<button class="btn btn-small btn-primary" data-action="equip-power" data-id="${id}">Equip</button>`;
        else if (!recipe) action = `<span class="lock-note">${icon('lock', 16)} Defeat ${getDepth(def.unlockDepth).bossName} in Depth ${def.unlockDepth}</span>`;
        else action = `<button class="btn btn-small btn-primary" data-action="craft-power" data-id="${id}" ${afford ? '' : 'disabled'}>Craft & Equip</button>`;
        return `<div class="altar-card ${equipped ? 'equipped' : ''} ${!owned && !recipe ? 'locked' : ''}" style="--c:${def.color}">
          <div class="altar-card-head">
            <span class="altar-icon">${icon(def.icon, 40)}</span>
            <div class="altar-title-wrap">
              <div class="altar-name">${def.name}</div>
              <div class="altar-sub">${def.subtitle} <span class="rarity-dot">·</span> ${def.rarity}</div>
            </div>
            ${equipped ? `<span class="equipped-tag">${icon('check', 14)} Equipped</span>` : owned ? `<span class="owned-tag">Owned</span>` : ''}
          </div>
          <p class="altar-desc">${def.desc}</p>
          <div class="altar-stats">
            <span class="stat-chip">${icon('clock', 15)} Cooldown <b>${def.cooldown.toFixed(1)}s</b></span>
            <span class="stat-chip">${icon('sparkle', 15)} Bound to <b>RMB / K</b></span>
          </div>
          <div class="altar-foot">
            <div class="cost-row">${!owned && recipe ? this.costChips(def.cost, st.resources, false) : ''}</div>
            <div class="altar-action">${action}</div>
          </div>
        </div>`;
      }).join('');
    } else {
      content = BLESSING_ORDER.map((key) => {
        const def = BLESSINGS[key];
        const lvl = st.blessings[key];
        const max = def.costs.length;
        const maxed = lvl >= max;
        const cost = maxed ? 0 : def.costs[lvl];
        const afford = !maxed && st.resources.pearl >= cost;
        const pips = Array.from({ length: max }, (_, i) => `<span class="pip ${i < lvl ? 'on' : ''}"></span>`).join('');
        return `<div class="blessing-card ${maxed ? 'maxed' : ''}" style="--c:${def.color}">
          <div class="blessing-icon">${icon(def.icon, 46)}</div>
          <div class="blessing-name">${def.name}</div>
          <div class="blessing-tier">Tier ${lvl} / ${max}</div>
          <div class="pips">${pips}</div>
          <p class="altar-desc">${def.desc} <b>${def.perTier}</b> each tier.</p>
          <div class="altar-action">${maxed ? `<button class="btn btn-small btn-equipped" disabled>${icon('check', 16)} Mastered</button>` : `<button class="btn btn-small btn-primary" data-action="bless" data-key="${key}" ${afford ? '' : 'disabled'}>${icon('pearl', 16)} Bless · ${cost}</button>`}</div>
        </div>`;
      }).join('');
    }

    return `${this.modalHeader('TIDE ALTAR', 'Pearls, steel & starlight', 'Craft new weapons and powers, or pour Glowpearls into lasting blessings. Everything here is permanent.', `<div class="header-chip pearl-chip">${icon('pearl', 20)} <b>${st.resources.pearl}</b> Glowpearls</div>`)}
      <div class="altar-tabs">${tabsHtml}
        <div class="altar-bonus">${icon('sparkle', 16)} ${st.blessings.vitality > 0 ? `+${st.blessings.vitality * 20} HP` : 'Vitality: +20 HP per tier'} · ${st.blessings.strength > 0 ? `+${st.blessings.strength * 12}% dmg` : 'Wrath: +12% dmg per tier'} · ${st.blessings.spirit > 0 ? `-${st.blessings.spirit * 10}% cooldown` : 'Spirit: -10% cooldown per tier'}</div>
      </div>
      <div class="altar-grid ${tab === 'blessings' ? 'altar-grid-bless' : ''}">${content}</div>
      <div class="modal-note">${icon('info', 18)} <span><b>Where pearls come from:</b> every Depth Guardian, treasure rooms, elite sea beasts, and Pearl Fountains in town. Revisiting a cleared depth is a fine way to top up.</span></div>
      <div class="modal-foot"><button class="btn btn-ghost" data-action="close">Leave the altar <kbd>Esc</kbd></button></div>`;
  }

  // ── Hatch modal ────────────────────────────────────────────────────────────
  private hatchModalHTML(): string {
    const data = this.modalData;
    const citizen = data?.citizen as Citizen | undefined;
    const phase = data?.phase ?? 'egg';
    if (!citizen || phase === 'egg') {
      const cracks = data?.cracks ? ' cracks' : '';
      return `<div class="hatch-stage">
        <div class="hatch-rays"></div>
        <div class="eyebrow">A DREAM TAKES SHAPE</div>
        <h2 class="modal-title hatch-title">The rescued egg is hatching…</h2>
        <div class="hatch-egg-wrap${cracks}">
          <svg class="hatch-egg" viewBox="0 0 240 300" width="240" height="300" aria-hidden="true">
            <defs>
              <radialGradient id="eggGrad" cx="38%" cy="30%" r="80%">
                <stop offset="0%" stop-color="#fffdf2"/>
                <stop offset="55%" stop-color="#fff0c9"/>
                <stop offset="100%" stop-color="#f3c98c"/>
              </radialGradient>
            </defs>
            <ellipse cx="120" cy="278" rx="88" ry="16" fill="rgba(2,12,22,0.4)"/>
            <path d="M120 22C176 22 208 112 208 178c0 62-40 100-88 100S32 240 32 178C32 112 64 22 120 22Z" fill="url(#eggGrad)" stroke="#102532" stroke-width="7"/>
            <ellipse cx="82" cy="96" rx="17" ry="32" transform="rotate(-24 82 96)" fill="rgba(255,255,255,0.65)"/>
            <path d="M78 148c16-12 36-12 50-2" fill="none" stroke="#ffb84d" stroke-width="12" stroke-linecap="round" opacity=".75"/>
            <path d="M132 206c14-12 30-10 42 4" fill="none" stroke="#ff9bb3" stroke-width="10" stroke-linecap="round" opacity=".7"/>
            <path d="M82 216c10 8 22 10 36 6" fill="none" stroke="#7fe9ff" stroke-width="9" stroke-linecap="round" opacity=".75"/>
            <g class="egg-cracks" fill="none" stroke="#102532" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
              <path d="M108 66l18 26-22 24 20 26-14 22"/>
              <path d="M126 92l28-14M124 116l-26-8M122 138l30 10"/>
            </g>
          </svg>
          <span class="hatch-spark hs1">✦</span><span class="hatch-spark hs2">✦</span><span class="hatch-spark hs3">✦</span>
        </div>
        <p class="modal-sub hatch-sub">The whole town seems to be holding its breath…</p>
      </div>`;
    }
    const name = escapeHtml(citizen.name);
    const species = SPECIES_NAME[citizen.species];
    const tpl = Object.values(CITIZEN_TEMPLATES).find((t) => t.id === citizen.id);
    return `<div class="hatch-stage hatch-reveal">
      <div class="hatch-rays"></div>
      <div class="eyebrow">WELCOME HOME</div>
      <div class="hatch-portrait-wrap">
        <div class="hatch-portrait-halo"></div>
        <canvas id="hatch-portrait" width="430" height="430"></canvas>
      </div>
      <h2 class="modal-title hatch-title">${name} <span class="hatch-species">the ${species}</span></h2>
      <div class="hatch-trait">${icon('sparkle', 18)} <b>${escapeHtml(citizen.traitName)}</b> — ${escapeHtml(citizen.traitDesc)}</div>
      <p class="hatch-quote">“${escapeHtml(tpl?.hatchLine ?? 'I am so glad to meet you!')}”</p>
      <p class="modal-sub hatch-blurb">${escapeHtml(tpl?.blurb ?? '')}</p>
      <div class="hatch-default">${icon(JOBS[citizen.job].icon, 18)} Starts out as a <b>${JOBS[citizen.job].name}</b> — you can change jobs any time from the Citizens panel (<kbd>Tab</kbd>).</div>
      <div class="modal-foot"><button class="btn btn-primary btn-big" data-action="hatch-done">Welcome, ${name}! ${icon('heart', 20)}</button></div>
    </div>`;
  }

  // ── Boss reward modal ──────────────────────────────────────────────────────
  private rewardModalHTML(): string {
    const info = this.modalData as unknown as BossRewardInfo;
    if (!info) return '';
    const tiles: string[] = [];
    tiles.push(`<div class="reward-tile"><span class="reward-tile-icon">${icon('pearl', 36)}</span><div><div class="reward-tile-title">+${info.pearls} Glowpearls</div><div class="reward-tile-sub">${info.echo ? 'A guardian’s echo leaves a little light behind.' : 'Spend them at the Tide Altar on weapons, powers & blessings.'}</div></div></div>`);
    if (info.eggName) {
      tiles.push(`<div class="reward-tile golden"><span class="reward-tile-icon">${icon('egg', 36)}</span><div><div class="reward-tile-title">Mystery Egg</div><div class="reward-tile-sub">A new friend dreams inside. Hatch it at the <b>Brood Nest</b> in Lumen Hollow.</div></div></div>`);
    }
    if (info.unlockNames.length > 0) {
      tiles.push(`<div class="reward-tile"><span class="reward-tile-icon">${icon('sparkle', 36)}</span><div><div class="reward-tile-title">New recipes at the Tide Altar</div><div class="reward-tile-sub"><div class="reward-chips">${info.unlockNames.map((n) => `<span class="reward-chip done">${escapeHtml(n)}</span>`).join('')}</div></div></div></div>`);
    }
    if (info.surfaceUnlocked) {
      tiles.push(`<div class="reward-tile sunrise"><span class="reward-tile-icon">${icon('sun', 36)}</span><div><div class="reward-tile-title">The Lift to the Surface is awake!</div><div class="reward-tile-sub">Every guardian is at peace. Ride the Tide Lift up to the sky whenever you are ready — after you have had a chance to catch your breath.</div></div></div>`);
    } else if (info.nextUnlockText) {
      tiles.push(`<div class="reward-tile"><span class="reward-tile-icon">${icon('map', 36)}</span><div><div class="reward-tile-title">${escapeHtml(info.nextUnlockText)}</div><div class="reward-tile-sub">Head back to the Tide Lift in Lumen Hollow when you are ready for the next descent.</div></div></div>`);
    }
    return `<div class="reward-head">
        <div class="reward-crown">${icon(info.echo ? 'crown' : 'star', 34)}</div>
        <div class="eyebrow">${info.echo ? "GUARDIAN'S ECHO" : 'GUARDIAN BESTOWED'}</div>
        <h2 class="modal-title">${info.echo ? `${escapeHtml(info.depthName)} calmed again` : `${escapeHtml(info.depthName)} cleared!`}</h2>
        <p class="modal-sub">${info.echo ? 'The echo dissolves into warm light and scatters a little treasure.' : 'The guardian dissolves into warm light, leaving a dream behind.'}</p>
      </div>
      <div class="reward-tiles">${tiles.join('')}</div>
      <div class="modal-foot modal-foot-split">
        <button class="btn btn-ghost" data-action="reward-stay">Stay a little longer</button>
        <button class="btn btn-primary btn-big" data-action="reward-home">${icon('home', 20)} Return to Haven</button>
      </div>`;
  }

  // ── Map modal ──────────────────────────────────────────────────────────────
  private mapModalHTML(): string {
    const d = this.game.dungeon;
    if (!d) return '';
    const floor = d.floor;
    const depth = d.depth;
    const cell = (col: number, row: number) => ({ cx: col === 0 ? 95 : col === 1 ? 290 : 485, cy: row === 0 ? 74 : 196 });
    const lines: string[] = [];
    const seen = new Set<string>();
    (Object.keys(floor.connections) as (keyof typeof floor.connections)[]).forEach((from) => {
      const conns = floor.connections[from];
      for (const side of Object.keys(conns) as (keyof typeof conns)[]) {
        const to = conns[side];
        if (!to) continue;
        const key = [from, to].sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        const a = cell(ROOM_POS[from].col, ROOM_POS[from].row);
        const b = cell(ROOM_POS[to].col, ROOM_POS[to].row);
        const known = floor.visited[from] && floor.visited[to];
        const traversed = floor.cleared[from] || floor.cleared[to];
        lines.push(`<line x1="${a.cx}" y1="${a.cy}" x2="${b.cx}" y2="${b.cy}" stroke="${known ? rgba(GOLD, 0.75) : 'rgba(180,220,230,0.28)'}" stroke-width="${known ? 6 : 4}" stroke-dasharray="${known ? '0' : '9 9'}" stroke-linecap="round"/>`);
      }
    });
    const nodes = (Object.keys(ROOM_POS) as (keyof typeof ROOM_POS)[])
      .map((id) => {
        const p = ROOM_POS[id];
        const { cx, cy } = cell(p.col, p.row);
        const def = depth.rooms[id];
        const visited = floor.visited[id];
        const cleared = floor.cleared[id];
        const current = d.roomId === id;
        const isBoss = def.kind === 'boss';
        const isEntry = def.kind === 'entry';
        const iconName = isEntry ? 'home' : isBoss ? (cleared ? 'crown' : 'star') : cleared ? 'check' : visited ? 'sparkle' : 'lock';
        const stateClass = current ? 'current' : cleared ? 'cleared' : visited ? 'visited' : 'unknown';
        return `<div class="map-node ${stateClass} ${isBoss ? 'boss' : ''} ${isEntry ? 'entry' : ''}" style="left:${(cx / 580) * 100}%;top:${(cy / 270) * 100}%;--a:${depth.accent};--b:${depth.accent2}">
          <span class="map-node-ic">${icon(iconName, 24)}</span>
          <span class="map-node-name">${visited ? def.name : '? ? ?'}</span>
          <span class="map-node-tag">${current ? 'You are here' : cleared ? (isBoss ? 'Guardian at peace' : isEntry ? 'Tide Lift' : 'Cleared') : visited ? (isBoss ? 'Guardian awaits' : 'Beasts stirring') : 'Uncharted'}</span>
        </div>`;
      })
      .join('');
    const party = d.allies
      .map((a) => `<span class="party-chip active">${icon('guard', 15)} ${escapeHtml(a.name)}${a.down ? ' · resting' : ''}</span>`)
      .join('');
    return `${this.modalHeader('TIDE CHART', `${depth.name}`, depth.subtitle, `<div class="header-chip">${icon('map', 18)} Room ${Object.values(floor.visited).filter(Boolean).length}/5 explored</div>`)}
      <div class="map-wrap" style="--a:${depth.accent};--b:${depth.accent2}">
        <div class="map-lines"><svg viewBox="0 0 580 270" width="100%" height="100%" preserveAspectRatio="none">${lines.join('')}</svg></div>
        ${nodes}
      </div>
      <div class="map-legend"><span class="legend-dot current"></span> Current room <span class="legend-dot cleared"></span> Cleared <span class="legend-dot visited"></span> Uncharted beasts <span class="legend-dot unknown"></span> Unknown</div>
      <div class="map-info-row">
        <div class="map-info-card"><div class="mini-label">${icon('info', 15)} How to read this</div><div>Clear a room's beasts to unseal its doors. Both upper paths loop around to the same chamber — pick whichever calls to you. The guardian waits through the far east door.</div></div>
        <div class="map-info-card"><div class="mini-label">${icon('guard', 15)} At your side</div><div class="party-chips">${party || '<span class="party-empty">Travelling solo — assign Guardians at the Tide Lift to bring friends.</span>'}</div></div>
      </div>
      <div class="modal-foot modal-foot-split">
        <button class="btn btn-ghost" data-action="close">Keep exploring <kbd>Esc</kbd></button>
        <button class="btn btn-danger-soft" data-action="map-retreat">${icon('home', 18)} Return to Haven — Keep all loot</button>
      </div>`;
  }

  // ── Help modal ─────────────────────────────────────────────────────────────
  private helpModalHTML(): string {
    const townRows: HintRow[] = [
      { keys: ['W', 'A', 'S', 'D'], text: 'Walk around town (or arrow keys)' },
      { keys: ['Mouse'], text: 'Aim your weapon & cursor for placement' },
      { keys: ['LMB', 'J'], text: 'Swing your weapon — click or hold for combos' },
      { keys: ['Space', 'Shift'], text: 'Bubble-dash (invincible through attacks!)' },
      { keys: ['F', 'E'], text: 'Interact, harvest, gather; hold F beside a blueprint to help build' },
      { keys: ['Q'], text: 'Eat a Sunberry to heal 30 HP' },
    ];
    const townUI: HintRow[] = [
      { keys: ['B'], text: 'Blueprints & buildings' },
      { keys: ['Tab'], text: 'Citizens & jobs' },
      { keys: ['Esc'], text: 'Pause, help & settings' },
    ];
    const dungeonRows: HintRow[] = [
      { keys: ['Mouse'], text: 'Aim at sea beasts' },
      { keys: ['LMB', 'J'], text: 'Weapon combo — the 3rd hit unleashes your weapon’s special' },
      { keys: ['RMB', 'K'], text: 'Cast your equipped power' },
      { keys: ['Space', 'Shift'], text: 'Dash through danger with invincibility frames' },
      { keys: ['Q'], text: 'Snack on a Sunberry to heal' },
      { keys: ['M'], text: 'Tide Chart — check rooms and return home' },
      { keys: ['F'], text: 'Use the Lift pad or tide portal' },
    ];
    const rows = (list: HintRow[]) => list.map((r) => `<div class="hint-row"><span class="hint-keys">${keysHTML(r.keys)}</span><span>${r.text}</span></div>`).join('');
    return `${this.modalHeader('HOW TO PLAY', 'Welcome to the deep', 'A cozy haven to grow, four guardians to best, and a long bright climb to the sky.')}
      <div class="help-scroll">
        <div class="help-story">${icon('sparkle', 22)}<p>Far below the waves, the <b>Tide Lift</b> sleeps in your little town of <b>Lumen Hollow</b>. Legends say it once reached the sun. Four Depth Guardians guard its path — and each one curls around an egg holding a dreaming neighbor. Best them, hatch the eggs, grow your haven, and ride the Lift all the way to the Surface.</p></div>
        <div class="help-loop">
          <div class="loop-step"><span class="loop-num">1</span><b>Delve</b><span>Clear rooms, dodge glowing tells, topple the guardian.</span></div>
          <div class="loop-arrow">${icon('arrowRight', 20)}</div>
          <div class="loop-step"><span class="loop-num">2</span><b>Hatch</b><span>Bring the rescued egg to the Brood Nest to meet a new citizen.</span></div>
          <div class="loop-arrow">${icon('arrowRight', 20)}</div>
          <div class="loop-step"><span class="loop-num">3</span><b>Grow</b><span>Assign jobs, build, farm, and craft stronger gear at the Tide Altar.</span></div>
          <div class="loop-arrow">${icon('arrowRight', 20)}</div>
          <div class="loop-step"><span class="loop-num">4</span><b>Climb</b><span>Unlock the next depth, and at last the Surface.</span></div>
        </div>
        <div class="help-cols">
          <div class="help-col">
            <h3>${icon('home', 20)} In town & everywhere</h3>
            ${rows(townRows)}
            ${rows(townUI)}
          </div>
          <div class="help-col">
            <h3>${icon('guard', 20)} In the depths</h3>
            ${rows(dungeonRows)}
            <div class="help-side-note">${icon('sparkle', 16)} <span>Every guardian glows before it strikes. Read the amber and red tells, then dash straight through!</span></div>
          </div>
          <div class="help-col help-tips-col">
            <h3>${icon('info', 20)} Small things that help</h3>
            <ul>
              <li><b>No fail, ever.</b> If your health runs out, the tide carries you home — you keep every material and Glowpearl. Guardians simply reform for a rematch.</li>
              <li><b>Your neighbors are heroes.</b> <em>Farmers</em> tend crops, <em>Lumberjacks</em> and <em>Miners</em> gather, <em>Builders</em> raise blueprints, and up to two <em>Guardians</em> fight beside you.</li>
              <li><b>Water works wonders.</b> A watered crop grows 55% faster and yields +1 at harvest.</li>
              <li><b>Third hits matter.</b> Every weapon's third combo strike is special — a wave, a root, a shockwave, a lance or a sunburst.</li>
              <li><b>Revisit for echoes.</b> Cleared depths can be replayed through the Tide Lift for more Glowpearls and materials.</li>
              <li><b>Nobody gets left behind.</b> Hatch every rescued egg before riding the Lift to the Surface.</li>
              <li><b>Couch co-op, up to 4.</b> A controller plays as Lumi. Press Menu on another pad to join as Nami, Cori, or Sol. Hold View to sit out. Arrow keys can be a second player from Settings.</li>
            </ul>
          </div>
        </div>
      </div>
      <div class="modal-foot"><button class="btn btn-primary" data-action="close">Got it — let’s dive <kbd>Esc</kbd></button></div>`;
  }

  // ── Pause / confirm / credits ──────────────────────────────────────────────
  private pauseModalHTML(): string {
    const st = this.game.state;
    const cleared = DEPTHS.filter((d) => st.clearedDepths[d.id]).length;
    return `${this.modalHeader('PAUSED', 'A quiet moment', this.game.scene === 'dungeon' ? 'The sea holds its breath while you think.' : 'Lumen Hollow glows softly around you.')}
      <div class="pause-stats">
        <div class="pause-stat"><span class="ps-num">${st.citizens.length}</span><span>Citizens</span></div>
        <div class="pause-stat"><span class="ps-num">${st.buildings.filter((b) => b.built).length}</span><span>Buildings</span></div>
        <div class="pause-stat"><span class="ps-num">${cleared}/4</span><span>Depths cleared</span></div>
        <div class="pause-stat"><span class="ps-num">${formatTime(st.stats.playSeconds)}</span><span>Journey time</span></div>
      </div>
      <div class="pause-actions">
        <button class="btn btn-primary btn-big" data-action="pause-resume">${icon('play', 20)} Back to the Haven</button>
        <div class="pause-grid">
          <button class="btn btn-ghost" data-action="open-settings">${icon('gear', 20)} Settings</button>
          <button class="btn btn-ghost" data-action="pause-help">${icon('help', 20)} How to Play</button>
          <button class="btn btn-ghost" data-action="pause-sound">${icon('soundOn', 20)} Sound: On</button>
          <button class="btn btn-ghost" data-action="pause-title">${icon('map', 20)} Save & Title Screen</button>
          <button class="btn btn-ghost danger-ghost" data-action="pause-reset">${icon('refresh', 20)} Reset Journey</button>
        </div>
      </div>
      <div class="modal-note">${icon('info', 18)} <span>Your progress saves automatically. Closing the game or returning to the title never costs you anything.</span></div>`;
  }

  private settingsModalHTML(): string {
    const p = this.game.prefs;
    const tab = this.settingsTab;
    const tabs = (['display', 'audio', 'controls', 'players'] as const)
      .map((id) => `<button class="stab ${tab === id ? 'on' : ''}" data-action="settings-tab" data-tab="${id}">${id === 'display' ? 'Display' : id === 'audio' ? 'Audio' : id === 'controls' ? 'Controls' : 'Players'}</button>`)
      .join('');
    const chip = (action: string, value: string, label: string, on: boolean) =>
      `<button class="set-chip ${on ? 'on' : ''}" data-action="${action}" data-value="${value}">${label}</button>`;
    let body = '';
    if (tab === 'display') {
      body = `
        <div class="set-block">
          <h3>Graphics</h3>
          <div class="set-chips">
            ${chip('set-graphics', 'performance', 'Performance', p.graphics === 'performance')}
            ${chip('set-graphics', 'balanced', 'Balanced', p.graphics === 'balanced')}
            ${chip('set-graphics', 'beautiful', 'Beautiful', p.graphics === 'beautiful')}
          </div>
          <p class="set-note">Performance thins particles and lowers the canvas scale. Beautiful keeps the lamps crisp.</p>
        </div>
        <div class="set-block">
          <h3>Resolution</h3>
          <div class="set-chips">
            ${chip('set-res', 'auto', 'Fit window', p.resolution === 'auto')}
            ${chip('set-res', '1280x720', '1280×720', p.resolution === '1280x720')}
            ${chip('set-res', '1600x900', '1600×900', p.resolution === '1600x900')}
            ${chip('set-res', '1920x1080', '1920×1080', p.resolution === '1920x1080')}
            ${chip('set-res', '2560x1440', '2560×1440', p.resolution === '2560x1440')}
          </div>
        </div>
        <div class="set-block">
          <h3>Frame rate</h3>
          <div class="set-chips">
            ${chip('set-fps', '30', '30', p.fpsCap === 30)}
            ${chip('set-fps', '60', '60', p.fpsCap === 60)}
            ${chip('set-fps', '120', '120', p.fpsCap === 120)}
            ${chip('set-fps', '0', 'Uncapped', p.fpsCap === 0)}
          </div>
        </div>
        <div class="set-row">
          <button class="btn btn-ghost" data-action="toggle-shake">Screen shake: ${p.screenShake ? 'On' : 'Off'}</button>
          <button class="btn btn-ghost" data-action="toggle-showfps">FPS counter: ${p.showFps ? 'On' : 'Off'}</button>
          <button class="btn btn-ghost" data-action="toggle-fullscreen">Fullscreen: ${p.fullscreen ? 'On' : 'Off'}</button>
        </div>`;
    } else if (tab === 'audio') {
      body = `
        <div class="set-block">
          <button class="btn btn-ghost" data-action="settings-sound">${icon(this.game.state.settings.sound ? 'soundOn' : 'soundOff', 18)} Sound: ${this.game.state.settings.sound ? 'On' : 'Off'}</button>
          <label class="set-slider">Music <input type="range" min="0" max="100" value="${Math.round(p.musicVolume * 100)}" data-mix="music" /></label>
          <label class="set-slider">Effects <input type="range" min="0" max="100" value="${Math.round(p.sfxVolume * 100)}" data-mix="sfx" /></label>
          <p class="set-note">Everything you hear is synthesized. No downloads, no samples.</p>
        </div>`;
    } else if (tab === 'controls') {
      const cap = this.game.controls.capture;
      const row = (id: ActionId) => {
        const listening = cap?.device === 'key' && cap.who === 'lumi' && cap.action === id;
        const padListen = cap?.device === 'pad' && cap.action === id;
        return `<div class="bind-row">
          <span>${ACTION_LABEL[id]}</span>
          <button data-action="bind-key" data-id="${id}">${listening ? 'Press a key…' : labelKeys(p.keys[id])}</button>
          <button data-action="bind-pad" data-id="${id}">${padListen ? 'Press a button…' : labelPad(p.pad[id])}</button>
        </div>`;
      };
      body = `
        <p class="set-note">Keyboard on the left, controller on the right. Xbox labels — any standard pad works. Mouse left still attacks, mouse right still casts. Esc cancels a rebind.</p>
        <div class="bind-head"><span>Action</span><span>Keyboard</span><span>Controller</span></div>
        <div class="bind-list">${ACTION_ORDER.map(row).join('')}</div>
        <div class="set-row">
          <button class="btn btn-ghost" data-action="toggle-rumble">Controller rumble: ${p.rumble ? 'On' : 'Off'}</button>
          <button class="btn btn-ghost" data-action="reset-binds">Reset bindings</button>
        </div>
        <div class="pad-legend">
          <b>Default pad</b> — Left stick move · Right stick aim · X / RT attack · Y / RB power · B / LT dash · A interact · LB snack · Menu pause · View map
        </div>`;
    } else {
      const pads = this.game.controls.pads;
      const slots = this.game.controls.slots;
      const padRows = pads.length
        ? pads.map((gp) => {
            const owner = slots.find((s) => s.joined && s.padIndex === gp.index);
            const asLumi = this.game.controls.lumiPad === gp.index;
            return `<div class="pad-card">
              <div><b>Controller ${gp.index + 1}</b><span>${escapeHtml(gp.id.slice(0, 42))}</span></div>
              <em>${asLumi ? 'Playing as Lumi' : owner ? `Playing as ${owner.name}` : 'Waiting'}</em>
              <div class="set-row">
                <button class="btn btn-ghost" data-action="pad-lumi" data-index="${gp.index}">Play as Lumi</button>
                <button class="btn btn-ghost" data-action="pad-split" data-index="${gp.index}">Own tidekeeper</button>
              </div>
            </div>`;
          }).join('')
        : `<p class="set-note">No controller detected yet. Plug one in and press any button — the browser only wakes pads after a press.</p>`;
      const members = slots
        .filter((s) => s.joined)
        .map((s) => `<div class="member-row" style="--c:${s.color}"><b>${s.name}</b> <span>${s.title}</span> ${s.slot > 0 ? `<button data-action="leave-slot" data-slot="${s.slot}">Sit out</button>` : '<em>Always here</em>'}</div>`)
        .join('');
      body = `
        <div class="set-block">
          <h3>On the couch</h3>
          ${members}
          <button class="btn btn-ghost" data-action="toggle-buddy">Arrow-key buddy: ${p.keyboardBuddy ? 'On (Nami)' : 'Off'}</button>
          <p class="set-note">Up to four tidekeepers share one haven, one loot pile, and the same weapons. Each keeps their own heart. If one falls, they catch a current and return. Only a full wipe sends everyone home — and nothing is lost.</p>
          <p class="set-note">Online play needs a relay this Pages build doesn’t have, so friends play on one screen for now.</p>
        </div>
        <div class="set-block"><h3>Controllers</h3>${padRows}</div>`;
    }
    return `${this.modalHeader('SETTINGS', 'Make it comfortable', 'Graphics, frame rate, sound, and every binding — keyboard or controller.')}
      <div class="set-tabs">${tabs}</div>
      <div class="set-scroll">${body}</div>
      <div class="modal-foot"><button class="btn btn-primary" data-action="settings-back">Done</button></div>`;
  }

  private confirmModalHTML(): string {
    const d = this.modalData;
    if (!d) return '';
    return `<div class="confirm-body">
      <div class="confirm-icon ${d.danger ? 'danger' : ''}">${icon(d.danger ? 'refresh' : 'info', 34)}</div>
      <h2 class="modal-title">${escapeHtml(d.title)}</h2>
      <p class="modal-sub">${escapeHtml(d.body)}</p>
      <div class="modal-foot modal-foot-split">
        <button class="btn btn-ghost" data-action="confirm-no">${escapeHtml(d.cancelLabel ?? 'Never mind')}</button>
        <button class="btn ${d.danger ? 'btn-danger' : 'btn-primary'}" data-action="confirm-yes">${escapeHtml(d.confirmLabel ?? 'Confirm')}</button>
      </div>
    </div>`;
  }

  private creditsModalHTML(): string {
    return `${this.modalHeader('CREDITS', 'Tidelight', 'A hand-crafted deep-sea prototype, built with love and quite a lot of bubbles.')}
      <div class="credits-body">
        <p><b>Design, art & code</b> — an original MVP built with TypeScript, Canvas 2D, procedural WebAudio, and a great deal of kelp.</p>
        <p><b>Inspirations</b> — the cozy cult-building loop of <em>Cult of the Lamb</em>; the crisp arcane dashes and spells of <em>Wizard of Legend</em>; the moody, luminous atmosphere of <em>Hollow Knight</em>; and the fantasy heart of classic adventures.</p>
        <p><b>No gacha. No fail states. Just critters.</b> Every citizen, building, and sunrise is earned by playing.</p>
        <p class="credits-small">Thank you for visiting Lumen Hollow. The lamps will be lit when you return.</p>
      </div>
      <div class="modal-foot"><button class="btn btn-primary" data-action="credits-close">Back</button></div>`;
  }
}
