// Captures the curated README / docs screenshots from a local dev server.
// Usage:
//   npm run dev                       (in another terminal)
//   node scripts/capture.mjs
// Optional: PW_CHROMIUM_EXECUTABLE=/path/to/chrome node scripts/capture.mjs
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join(process.cwd(), 'docs', 'screenshots');
mkdirSync(OUT, { recursive: true });
const URL = process.env.TIDELIGHT_URL || 'http://127.0.0.1:5173';

const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE } : {},
);
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

const shot = async (name) => {
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log('captured', name);
};

const waitTown = () =>
  page.waitForFunction(() => {
    const g = window.__tidelight;
    return g && g.scene === 'town' && !g.transitioning && !!g.town;
  });
const waitDungeon = () =>
  page.waitForFunction(() => {
    const g = window.__tidelight;
    return g && g.scene === 'dungeon' && !g.transitioning && !!g.dungeon;
  });

await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1800);
await shot('title');

await page.locator('#btn-continue').click();
await waitTown();
await page.waitForTimeout(500);

// ── Build a lively, mid-journey town for the showcase shots ──────────────────
await page.evaluate(() => {
  const g = window.__tidelight;
  const t = g.town;
  g.state.citizens = [
    { id: 'pip', name: 'Pip', species: 'otter', traitName: 'Green Thumb', traitDesc: '+25% farming speed.', job: 'farm', sourceDepth: 0 },
    { id: 'bramble', name: 'Bramble', species: 'crab', traitName: 'Timber Claw', traitDesc: '+25% lumber speed and +1 Shellwood from every tree.', job: 'lumber', sourceDepth: 1 },
    { id: 'cinder', name: 'Cinder', species: 'puffer', traitName: 'Busy Fins', traitDesc: '+25% construction speed.', job: 'build', sourceDepth: 2 },
    { id: 'lumen', name: 'Lumen', species: 'jelly', traitName: 'Kindled Light', traitDesc: 'Your powers recharge 15% faster.', job: 'guard', sourceDepth: 3 },
    { id: 'aurelia', name: 'Aurelia', species: 'bunny', traitName: "Dawn's Favor", traitDesc: 'All citizens work 15% faster.', job: 'farm', sourceDepth: 4 },
  ];
  g.state.clearedDepths = { 1: true, 2: true, 3: true };
  g.state.surfaceUnlocked = false;
  g.state.endingSeen = false;
  g.state.stats.buildsCompleted = 4;
  g.state.stats.crafts = 3;
  g.state.stats.hatched = 4;
  g.state.stats.bossesDefeated = 3;
  g.state.stats.dungeonRuns = 3;
  g.state.stats.playSeconds = 1362;
  Object.assign(g.state.resources, { wood: 52, stone: 38, berry: 12, moon: 2, pearl: 7 });
  const place = (type, tx, ty) => {
    let best = null;
    let bd = 1e18;
    for (let c = 0; c < 16; c++) {
      for (let r = 0; r < 10; r++) {
        if (!t.canPlaceAtCell(type, c, r)) continue;
        const x = 240 + c * 96;
        const y = 288 + r * 96;
        const d = (x - tx) * (x - tx) + (y - ty) * (y - ty);
        if (d < bd) {
          bd = d;
          best = { x, y };
        }
      }
    }
    if (!best) return;
    const b = { uid: 'shot-' + type + '-' + Math.round(best.x), type, x: best.x, y: best.y, built: false, progress: 100 };
    g.state.buildings.push(b);
    t.completeBuilding(b);
  };
  t.syncCitizens();
  place('lumberCamp', 720, 600);
  place('tideLantern', 1104, 624);
  place('trainingRing', 1224, 648);
  place('moonPlot', 816, 864);
  place('pearlFountain', 1248, 768);
  g.state.stats.buildsCompleted = Math.max(5, g.state.stats.buildsCompleted);
  g.save();
});
await page.waitForTimeout(4300);
await page.evaluate(() => {
  const g = window.__tidelight;
  g.town.player.x = 862;
  g.town.player.y = 676;
  g.ui.clearTransient();
  g.ui.hidePromptNow();
  g.save();
});
await page.waitForTimeout(900);
await page.evaluate(() => window.__tidelight.ui.clearTransient());
await page.mouse.move(980, 420);
await page.waitForTimeout(300);
await shot('town');

// Citizens panel with animated portraits.
await page.keyboard.press('Tab');
await page.waitForTimeout(600);
await shot('citizens');
await page.keyboard.press('Escape');
await page.waitForTimeout(250);

// Blueprint menu.
await page.keyboard.press('KeyB');
await page.waitForTimeout(500);
await shot('build');
await page.keyboard.press('Escape');
await page.waitForTimeout(250);

// Tide Altar with every recipe available.
await page.evaluate(() => {
  const g = window.__tidelight;
  g.state.clearedDepths = { 1: true, 2: true, 3: true, 4: true };
  g.state.surfaceUnlocked = true;
  g.state.endingSeen = false;
  Object.assign(g.state.resources, { pearl: 34, wood: 120, stone: 120, berry: 20, moon: 4 });
  for (const w of ['kelpReaver', 'coralCrusher', 'tidecallerTrident']) if (!g.state.unlockedWeapons.includes(w)) g.state.unlockedWeapons.push(w);
  g.state.equippedWeapon = 'kelpReaver';
  g.state.stats.crafts = 6;
  g.save();
  g.ui.openModal('altar');
});
await page.waitForTimeout(550);
await shot('altar');
await page.keyboard.press('Escape');
await page.waitForTimeout(250);

// Hatch reveal.
await page.evaluate(() => {
  const g = window.__tidelight;
  g.state.citizens = g.state.citizens.filter((c) => c.id !== 'cinder');
  g.state.eggs = [2];
  g.state.hatched = g.state.hatched.filter((d) => d !== 2);
  g.town.syncCitizens();
  g.hatchEgg();
});
await page.waitForTimeout(2050);
await shot('hatch');
await page.locator('[data-action="hatch-done"]').click();
await page.waitForTimeout(450);

// Depth 4 combat room (all six sea-beast archetypes on display in one run).
await page.evaluate(() => {
  const g = window.__tidelight;
  g.state.clearedDepths = { 1: true, 2: true, 3: true };
  g.state.surfaceUnlocked = false;
  g.save();
  g.enterDungeon(4);
});
await waitDungeon();
await page.waitForTimeout(300);
await page.evaluate(() => {
  const g = window.__tidelight;
  const d = g.dungeon;
  d.enterRoom('merge', 'west');
  d.player.x = 800;
  d.player.y = 552;
  g.ui.clearTransient();
  window.__god = setInterval(() => {
    const dd = window.__tidelight.dungeon;
    if (dd && dd.player) dd.player.hurtIframes = 999;
  }, 60);
});
await page.waitForTimeout(3550);
await page.evaluate(() => window.__tidelight.ui.clearTransient());
await page.mouse.move(1040, 470);
await page.waitForTimeout(350);
await shot('combat');
await page.keyboard.press('KeyM');
await page.waitForTimeout(500);
await shot('map');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await page.evaluate(() => clearInterval(window.__god));

// Depth 1 boss, phase 2, mid-telegraph.
await page.evaluate(() => {
  const g = window.__tidelight;
  g.leaveDungeonToTown('return');
});
await waitTown();
await page.evaluate(() => window.__tidelight.enterDungeon(1));
await waitDungeon();
await page.waitForTimeout(250);
await page.evaluate(() => {
  const g = window.__tidelight;
  const d = g.dungeon;
  d.enterRoom('boss', 'west');
  d.player.x = 560;
  d.player.y = 470;
  g.ui.clearTransient();
  window.__god = setInterval(() => {
    const dd = window.__tidelight.dungeon;
    if (dd && dd.player) dd.player.hurtIframes = 999;
  }, 60);
});
await page.waitForFunction(() => {
  const b = window.__tidelight.dungeon?.boss;
  return b && b.state === 'idle';
});
await page.evaluate(() => {
  const g = window.__tidelight;
  const d = g.dungeon;
  d.boss.hp = d.boss.maxHp * 0.52;
  d.damageBoss(d.boss.maxHp * 0.05, { strong: true });
  g.ui.clearTransient();
});
await page.waitForFunction(() => {
  const b = window.__tidelight.dungeon?.boss;
  return b && b.phase === 1 && b.state === 'windup' && b.charge > 0.5;
});
await page.evaluate(() => window.__tidelight.ui.clearTransient());
await page.mouse.move(1050, 470);
await shot('boss');
await page.waitForTimeout(150);
await page.evaluate(() => clearInterval(window.__god));

// Ending.
await page.evaluate(() => {
  const g = window.__tidelight;
  g.leaveDungeonToTown('boss');
  g.state.clearedDepths = { 1: true, 2: true, 3: true, 4: true };
  g.state.surfaceUnlocked = true;
  g.state.endingSeen = false;
  g.state.stats.playSeconds = 1487;
  g.state.stats.gathered = 64;
  g.state.stats.bossesDefeated = 4;
  g.state.stats.buildsCompleted = 6;
  g.state.citizens = [
    { id: 'pip', name: 'Pip', species: 'otter', traitName: 'Green Thumb', traitDesc: '+25% farming speed.', job: 'farm', sourceDepth: 0 },
    { id: 'bramble', name: 'Bramble', species: 'crab', traitName: 'Timber Claw', traitDesc: '+25% lumber speed.', job: 'lumber', sourceDepth: 1 },
    { id: 'cinder', name: 'Cinder', species: 'puffer', traitName: 'Busy Fins', traitDesc: '+25% construction speed.', job: 'build', sourceDepth: 2 },
    { id: 'lumen', name: 'Lumen', species: 'jelly', traitName: 'Kindled Light', traitDesc: 'Powers recharge 15% faster.', job: 'guard', sourceDepth: 3 },
    { id: 'aurelia', name: 'Aurelia', species: 'bunny', traitName: "Dawn's Favor", traitDesc: 'All citizens work 15% faster.', job: 'farm', sourceDepth: 4 },
  ];
  g.save();
  g.startEnding();
});
await page.waitForFunction(() => window.__tidelight.scene === 'ending' && !window.__tidelight.transitioning);
await page.waitForTimeout(2100);
await shot('ending');

console.log('errors:', errors);
await browser.close();
if (errors.length) process.exit(1);
