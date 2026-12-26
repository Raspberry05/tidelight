import { test, expect, type Page } from '@playwright/test';

// TIDELIGHT end-to-end tests. They drive the real UI and game loop and use a few
// deliberate debug hooks (window.__tidelight) to reach late-game states quickly.

type AnyGame = any;

async function bootFresh(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(150);
  // If a dev-server hot reload briefly navigated us, wait for the app to settle before clearing.
  await page.waitForFunction(() => !!(window as any).__tidelight, null, { timeout: 8000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!(window as any).__tidelight, null, { timeout: 8000 });
  await page.waitForTimeout(350);
}

async function startNewTown(page: Page): Promise<void> {
  await page.locator('#btn-continue').click();
  await page.waitForFunction(() => {
    const g = (window as any).__tidelight;
    return g && g.scene === 'town' && !g.transitioning;
  });
  await page.waitForTimeout(250);
}

async function waitTown(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const g = (window as any).__tidelight;
    return g.scene === 'town' && !g.transitioning && !!g.town;
  });
}

async function waitDungeon(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const g = (window as any).__tidelight;
    return g.scene === 'dungeon' && !g.transitioning && !!g.dungeon;
  });
}

async function teleportTown(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(
    ({ x, y }) => {
      const g = (window as any).__tidelight;
      g.town.player.x = x;
      g.town.player.y = y;
      g.town.cam.x = Math.max(0, Math.min(320, x - 800));
      g.town.cam.y = Math.max(0, Math.min(220, y - 560));
    },
    { x, y },
  );
  await page.waitForTimeout(260);
}

test.describe('TIDELIGHT', () => {
  let errors: string[] = [];

  test.beforeEach(async ({ page }) => {
    errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
  });

  test.afterEach(() => {
    expect(errors, 'no console or page errors').toEqual([]);
  });

  test('title screen, help overlay and a brand-new journey', async ({ page }) => {
    await bootFresh(page);
    await expect(page.locator('#btn-continue-label')).toHaveText('Begin Journey');
    await expect(page.locator('#btn-new')).toHaveClass(/hidden/);
    await expect(page.locator('.logo')).toContainText('TIDELIGHT');

    // How to Play from the title opens & closes cleanly.
    await page.locator('#btn-how').click();
    await expect(page.locator('.modal-help')).toBeVisible();
    await expect(page.locator('.modal-title')).toHaveText('Welcome to the deep');
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal')).toHaveCount(0);

    await page.locator('#btn-continue').click();
    await waitTown(page);
    await expect(page.locator('#hud')).not.toHaveClass(/hidden/);
    await expect(page.locator('#title-screen')).toHaveClass(/hidden/);
    await expect(page.locator('#quest-title')).toContainText('Build something');

    const state = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return {
        scene: g.scene,
        wood: g.state.resources.wood,
        citizens: g.state.citizens.map((c: any) => [c.id, c.job]),
        saved: !!localStorage.getItem('tidelight_save_v1'),
      };
    });
    expect(state.scene).toBe('town');
    expect(state.wood).toBe(36);
    expect(state.citizens).toEqual([['pip', 'farm']]);
    expect(state.saved).toBe(true);
  });

  test('town loop: place blueprint, let a citizen build, assist by hand, save & continue', async ({ page }) => {
    await bootFresh(page);
    await startNewTown(page);
    await page.waitForTimeout(900);

    // Open blueprints and place a Kelp Plot on a valid glowing cell.
    await page.keyboard.press('KeyB');
    await expect(page.locator('.modal-build')).toBeVisible();
    const cell = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      const t = g.town;
      const cam = t.cam;
      let best: any = null;
      let bd = 1e9;
      for (let c = 0; c < 16; c++) {
        for (let r = 0; r < 10; r++) {
          if (!t.canPlaceAtCell('kelpPlot', c, r)) continue;
          const x = 240 + c * 96;
          const y = 288 + r * 96;
          const sx = x - cam.x;
          const sy = y - cam.y;
          if (sx < 250 || sx > 1350 || sy < 190 || sy > 600) continue;
          const d = Math.hypot(sx - 700, sy - 400);
          if (d < bd) {
            bd = d;
            best = { x, y, sx, sy, c, r };
          }
        }
      }
      return best;
    });
    expect(cell).not.toBeNull();
    await page.locator('.build-card[data-type="kelpPlot"]').click();
    await expect(page.locator('.modal')).toHaveCount(0);
    await page.mouse.move(cell.sx, cell.sy);
    await page.waitForTimeout(180);
    await expect(page.locator('#interact-prompt')).toContainText('Click a glowing spot to build');
    await page.mouse.click(cell.sx, cell.sy);
    await page.waitForTimeout(250);

    let afterPlace = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return {
        buildings: g.state.buildings.map((b: any) => ({ type: b.type, built: b.built, progress: b.progress })),
        wood: g.state.resources.wood,
        stone: g.state.resources.stone,
        placing: g.town.isPlacing(),
      };
    });
    expect(afterPlace.placing).toBe(false);
    expect(afterPlace.wood).toBe(24);
    expect(afterPlace.stone).toBe(22);
    expect(afterPlace.buildings[1]).toMatchObject({ type: 'kelpPlot', built: false, progress: 0 });

    // Assign Pip to Builder through the real Citizens panel.
    await page.keyboard.press('Tab');
    await expect(page.locator('.modal-wide')).toBeVisible();
    await page.locator('.job-btn[data-id="pip"][data-job="build"]').click();
    await expect(page.locator('.job-btn[data-id="pip"][data-job="build"]')).toHaveClass(/active/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal')).toHaveCount(0);

    // A citizen walks over and finishes construction on her own.
    await page.waitForFunction(
      () => {
        const g = (window as any).__tidelight;
        return g.town && g.state.buildings.length === 2 && g.state.buildings.every((b: any) => b.built);
      },
      null,
      { timeout: 20_000 },
    );
    await page.waitForFunction(() => {
      const g = (window as any).__tidelight;
      return g.town.citizensRt.get('pip')?.state !== 'buildWork';
    });
    const afterBuild = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return {
        plots: g.state.plots.length,
        builds: g.state.stats.buildsCompleted,
        objective: g.town.getObjective(),
      };
    });
    expect(afterBuild.plots).toBe(4);
    expect(afterBuild.builds).toBe(1);
    expect(afterBuild.objective.title).toBe('Ride the Tide Lift down');

    // A scaffold can also be hammered by the player: hold F beside it.
    await page.evaluate(() => {
      const g = (window as any).__tidelight;
      g.setCitizenJob('pip', 'farm');
      g.state.buildings.push({ uid: 'test-scaffold', type: 'lumberCamp', x: 720, y: 640, built: false, progress: 0 });
    });
    await teleportTown(page, 720, 700);
    await page.waitForFunction(() => (window as any).__tidelight.town.near?.building?.uid === 'test-scaffold');
    await page.keyboard.down('KeyF');
    await page.waitForTimeout(1600);
    await page.keyboard.up('KeyF');
    const assistP = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return g.state.buildings.find((b: any) => b.uid === 'test-scaffold').progress;
    });
    expect(assistP).toBeGreaterThan(5);
    await page.evaluate(() => {
      const g = (window as any).__tidelight;
      g.state.buildings = g.state.buildings.filter((b: any) => b.uid !== 'test-scaffold');
      g.town.saveNow();
    });

    // Reload the page and Continue: progress survives.
    await page.waitForTimeout(400);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(350);
    await expect(page.locator('#btn-continue-label')).toHaveText('Continue Journey');
    await expect(page.locator('#title-save-meta')).toContainText('2 buildings');
    await page.locator('#btn-continue').click();
    await waitTown(page);
    const persisted = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return {
        buildings: g.state.buildings.filter((b: any) => b.built).length,
        plots: g.state.plots.length,
        objective: g.town.getObjective().title,
      };
    });
    expect(persisted.buildings).toBeGreaterThanOrEqual(2);
    expect(persisted.plots).toBe(4);
    expect(persisted.objective).toBe('Ride the Tide Lift down');
  });

  test('gathering and autonomous farm / lumber / mine jobs', async ({ page }) => {
    await bootFresh(page);
    await startNewTown(page);
    await page.waitForTimeout(700);

    // Gather a Kelpwood tree by hand.
    const before = await page.evaluate(() => ({ ...(window as any).__tidelight.state.resources }));
    await teleportTown(page, 300, 696);
    await page.keyboard.press('KeyF');
    await page.waitForTimeout(950);
    const afterTree = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      const n = g.state.nodes.find((x: any) => x.id === 'node-0');
      return { wood: g.state.resources.wood, regrow: n.regrow, gathered: g.state.stats.gathered };
    });
    expect(afterTree.wood).toBe(before.wood + 5);
    expect(afterTree.regrow).toBeGreaterThan(15);
    expect(afterTree.gathered).toBe(1);

    // Mine a coral rock by hand.
    await teleportTown(page, 370, 742);
    await page.waitForTimeout(200);
    await page.keyboard.press('KeyF');
    await page.waitForTimeout(950);
    const afterRock = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      const n = g.state.nodes.find((x: any) => x.id === 'node-9');
      return { stone: g.state.resources.stone, regrow: n.regrow };
    });
    expect(afterRock.stone).toBe(before.stone + 4);
    expect(afterRock.regrow).toBeGreaterThan(15);

    // Citizen automation: Lumberjack chops on her own.
    await page.evaluate(() => (window as any).__tidelight.setCitizenJob('pip', 'lumber'));
    const woodBefore = await page.evaluate(() => (window as any).__tidelight.state.resources.wood);
    await page.waitForFunction((w0) => (window as any).__tidelight.state.resources.wood > w0 + 4, woodBefore, { timeout: 12_000 });
    await page.evaluate(() => (window as any).__tidelight.setCitizenJob('pip', 'farm'));
    // Farmer harvests the ripe starter crop.
    const berriesBefore = await page.evaluate(() => (window as any).__tidelight.state.resources.berry);
    await page.waitForFunction((b0) => (window as any).__tidelight.state.resources.berry > b0, berriesBefore, { timeout: 8_000 });
    const farmState = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return { berries: g.state.resources.berry, plots: g.state.plots.map((p: any) => ({ planted: p.planted, watered: p.watered })) };
    });
    expect(farmState.berries).toBeGreaterThanOrEqual(berriesBefore + 2);
    expect(farmState.plots.length).toBe(2);
  });

  test('dungeon combat: attacks, power, snack, dash, doors, map and retreat', async ({ page }) => {
    await bootFresh(page);
    await startNewTown(page);
    await page.evaluate(() => {
      const g = (window as any).__tidelight;
      g.enterDungeon(1);
    });
    await waitDungeon(page);
    await page.waitForTimeout(300);

    // Entry room: interior lift pad returns home when pressed away from spawn.
    const promptAtSpawn = await page.locator('#interact-prompt').innerText();
    expect(promptAtSpawn.trim()).toBe('');

    // Walk through the east door using real keys (aim slightly north to align with the door).
    await page.keyboard.down('KeyD');
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(330);
    await page.keyboard.up('KeyW');
    await page.waitForFunction(() => (window as any).__tidelight.dungeon?.player.x > 1380, null, { timeout: 6000 });
    await page.waitForFunction(() => (window as any).__tidelight.dungeon?.roomId === 'branchB' || (window as any).__tidelight.transitioning, null, { timeout: 8000 });
    await page.keyboard.up('KeyD');
    await page.waitForFunction(() => (window as any).__tidelight.dungeon?.roomId === 'branchB' && !(window as any).__tidelight.transitioning, null, { timeout: 8000 });
    await page.waitForFunction(() => ((window as any).__tidelight.dungeon?.enemies.filter((e: any) => !e.dead).length ?? 0) >= 2, null, { timeout: 6000 });

    // Keep the player alive for this input-mechanics test, but leave damage logic active.
    await page.evaluate(() => {
      (window as any).__god = setInterval(() => {
        const d = (window as any).__tidelight.dungeon;
        if (d && d.player) d.player.hurtIframes = 999;
      }, 80);
    });

    // Snack: lose some HP, then Q restores 30 and consumes a Sunberry.
    const snackBefore = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      g.dungeon.player.hurtIframes = 0;
      g.dungeon.player.hp = 50;
      return { berry: g.state.resources.berry, hp: g.dungeon.player.hp };
    });
    await page.keyboard.press('KeyQ');
    await page.waitForTimeout(200);
    const snackAfter = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return { berry: g.state.resources.berry, hp: g.dungeon.player.hp, cd: g.dungeon.player.snackCd };
    });
    expect(snackAfter.hp).toBe(snackBefore.hp + 30);
    expect(snackAfter.berry).toBe(snackBefore.berry - 1);
    expect(snackAfter.cd).toBeGreaterThan(0);

    // Dash works and grants invincibility frames.
    await page.keyboard.press('Space');
    await page.waitForTimeout(80);
    const dashState = await page.evaluate(() => {
      const p = (window as any).__tidelight.dungeon.player;
      return { cd: p.dashCd, t: p.dashT, inv: p.dashInvT };
    });
    expect(dashState.cd).toBeGreaterThan(0.2);
    expect(dashState.inv).toBeGreaterThan(0.05);

    // Fight both enemies with real mouse attacks and a power cast.
    await page.evaluate(() => {
      const d = (window as any).__tidelight.dungeon;
      d.player.powerCd = 0;
    });
    let usedPower = false;
    for (let i = 0; i < 70; i++) {
      const pos = await page.evaluate(() => {
        const d = (window as any).__tidelight.dungeon;
        const e = d.enemies.find((x: any) => !x.dead);
        if (!e) return null;
        d.player.x = Math.max(200, Math.min(1400, e.x - 92));
        d.player.y = Math.max(205, Math.min(715, e.y));
        return { x: e.x, y: e.y, pcd: d.player.powerCd, dashCd: d.player.dashCd };
      });
      if (!pos) break;
      await page.mouse.move(pos.x, pos.y);
      if (i === 0) await page.mouse.down();
      if (!usedPower && pos.pcd <= 0.02) {
        usedPower = true;
        await page.mouse.click(pos.x, pos.y, { button: 'right' });
      }
      await page.waitForTimeout(105);
    }
    await page.mouse.up();
    await page.waitForFunction(() => (window as any).__tidelight.dungeon?.floor.cleared.branchB === true, null, { timeout: 6000 });
    expect(usedPower).toBe(true);
    const cleared = await page.evaluate(() => {
      const d = (window as any).__tidelight.dungeon;
      return { cleared: d.floor.cleared.branchB, enemies: d.enemies.filter((e: any) => !e.dead).length, enemiesStat: (window as any).__tidelight.state.stats.enemiesDefeated };
    });
    expect(cleared.cleared).toBe(true);
    expect(cleared.enemies).toBe(0);
    expect(cleared.enemiesStat).toBeGreaterThanOrEqual(2);

    // Tide Chart overlay lists rooms and can retreat with loot kept.
    await page.keyboard.press('KeyM');
    await expect(page.locator('.modal-map')).toBeVisible();
    await expect(page.locator('.map-node.current')).toContainText('You are here');
    await expect(page.locator('.modal-map')).toContainText('Keep all loot');
    await page.locator('.modal-map .modal-x').click();
    await expect(page.locator('.modal')).toHaveCount(0);

    // Collect any dropped pickups then retreat.
    const pearlBefore = await page.evaluate(() => (window as any).__tidelight.state.resources.pearl);
    await page.evaluate(() => {
      const d = (window as any).__tidelight.dungeon;
      d.pickups.forEach((pk: any) => {
        pk.x = d.player.x;
        pk.y = d.player.y;
        pk.age = 1;
      });
    });
    await page.waitForTimeout(300);
    const pearlAfter = await page.evaluate(() => (window as any).__tidelight.state.resources.pearl);
    expect(pearlAfter).toBeGreaterThanOrEqual(pearlBefore);

    await page.keyboard.press('KeyM');
    await expect(page.locator('.modal-map')).toBeVisible();
    await page.locator('[data-action="map-retreat"]').click();
    await waitTown(page);
    await page.evaluate(() => clearInterval((window as any).__god));
    const afterRetreat = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return { scene: g.scene, pearl: g.state.resources.pearl, saves: g.state.stats.dungeonRuns };
    });
    expect(afterRetreat.scene).toBe('town');
    expect(afterRetreat.pearl).toBeGreaterThanOrEqual(pearlAfter);
    expect(afterRetreat.saves).toBe(1);
  });

  test('core progression: boss, reward, hatch, craft and next objective', async ({ page }) => {
    await bootFresh(page);
    await startNewTown(page);
    await page.evaluate(() => {
      const g = (window as any).__tidelight;
      g.enterDungeon(1);
    });
    await waitDungeon(page);
    await page.evaluate(() => {
      const d = (window as any).__tidelight.dungeon;
      d.enterRoom('boss', 'west');
    });
    await page.waitForFunction(() => {
      const b = (window as any).__tidelight.dungeon?.boss;
      return b && b.state !== 'intro';
    });
    await page.evaluate(() => {
      const d = (window as any).__tidelight.dungeon;
      const b = d.boss;
      b.hp = b.maxHp * 0.52;
      d.damageBoss(b.maxHp * 0.05, { strong: true });
    });
    await page.waitForFunction(() => {
      const g = (window as any).__tidelight;
      const b = g.dungeon?.boss;
      return b && b.phase === 1 && (b.state === 'roar' || b.state === 'idle' || b.state === 'windup' || b.state === 'attack');
    });
    await expect(page.locator('#boss-hud')).toHaveClass(/phase2/);
    await expect(page.locator('#boss-phase')).toContainText('PHASE 2');
    // Let the roar finish, then defeat the guardian.
    await page.waitForFunction(() => {
      const b = (window as any).__tidelight.dungeon?.boss;
      return b && !b.invuln;
    });
    await page.evaluate(() => {
      const d = (window as any).__tidelight.dungeon;
      d.boss.hp = 10;
      d.damageBoss(999, { strong: true });
    });
    await expect(page.locator('.modal-reward')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('.modal-reward')).toContainText('Kelpwild Grotto cleared!');
    await expect(page.locator('.modal-reward')).toContainText('Mystery Egg');
    await expect(page.locator('.modal-reward')).toContainText('Kelp Reaver');
    await expect(page.locator('.modal-reward')).toContainText('Coral Forge is now open');

    await page.locator('[data-action="reward-home"]').click();
    await waitTown(page);
    await page.waitForTimeout(500);
    const afterBoss = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return {
        cleared: g.state.clearedDepths,
        eggs: g.state.eggs,
        pearls: g.state.resources.pearl,
        objective: g.town.getObjective(),
      };
    });
    expect(afterBoss.cleared['1']).toBe(true);
    expect(afterBoss.eggs).toEqual([1]);
    expect(afterBoss.pearls).toBe(8);
    expect(afterBoss.objective.title).toBe('Hatch the rescued egg');
    expect(afterBoss.objective.target).toBe('nest');

    // Hatch the egg through the real Brood Nest interaction.
    await teleportTown(page, 590, 546);
    await page.keyboard.press('KeyF');
    await expect(page.locator('.modal-hatch')).toBeVisible();
    await expect(page.locator('.modal-hatch')).toContainText('The rescued egg is hatching');
    await expect(page.locator('.modal-hatch')).toContainText('WELCOME HOME', { timeout: 5000 });
    await expect(page.locator('.modal-hatch')).toContainText('Bramble');
    await expect(page.locator('.modal-hatch')).toContainText('Hermit Crab');
    await page.locator('[data-action="hatch-done"]').click();
    await expect(page.locator('.modal')).toHaveCount(0);
    const afterHatch = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return {
        citizens: g.state.citizens.map((c: any) => [c.id, c.job]),
        eggs: g.state.eggs,
        objective: g.town.getObjective(),
      };
    });
    expect(afterHatch.citizens).toEqual([
      ['pip', 'farm'],
      ['bramble', 'lumber'],
    ]);
    expect(afterHatch.eggs).toEqual([]);
    expect(afterHatch.objective.target).toBe('altar');

    // Craft Kelp Reaver at the Tide Altar. Boss + room loot from a real run gives 11+ pearls;
    // here we add 3 to represent the treasure picked up on the way to the guardian.
    await page.evaluate(() => ((window as any).__tidelight.state.resources.pearl = 11));
    await teleportTown(page, 1330, 546);
    await page.keyboard.press('KeyF');
    await expect(page.locator('.modal-altar')).toBeVisible();
    await expect(page.locator('.altar-card')).toHaveCount(5);
    await page.locator('[data-action="craft-weapon"][data-id="kelpReaver"]').click();
    await expect(page.locator('.altar-card.equipped')).toContainText('Kelp Reaver');
    // Blessings tab: buy one Vitality pearl.
    await page.locator('[data-action="altar-tab"][data-tab="blessings"]').click();
    await page.locator('[data-action="bless"][data-key="vitality"]').click();
    const afterCraft = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return {
        weapons: g.state.unlockedWeapons,
        equipped: g.state.equippedWeapon,
        blessings: g.state.blessings,
        crafts: g.state.stats.crafts,
        res: g.state.resources,
        hud: g.town.getHud(),
        objective: g.town.getObjective(),
      };
    });
    expect(afterCraft.weapons).toContain('kelpReaver');
    expect(afterCraft.equipped).toBe('kelpReaver');
    expect(afterCraft.crafts).toBe(2);
    expect(afterCraft.res.pearl).toBe(11 - 6 - 3);
    expect(afterCraft.res.wood).toBe(36 - 30);
    expect(afterCraft.hud.maxHp).toBe(120);
    expect(afterCraft.objective.title).toContain('Clear Depth 2');
    expect(afterCraft.objective.target).toBe('lift');
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal')).toHaveCount(0);
  });

  test('no-fail death keeps loot; guard cap and lift party selection work', async ({ page }) => {
    await bootFresh(page);
    await startNewTown(page);
    // Seed a few citizens to test guard cap.
    const guardSetup = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      g.state.citizens.push({ id: 'bramble', name: 'Bramble', species: 'crab', traitName: 'Timber Claw', traitDesc: '+25% lumber speed.', job: 'guard', sourceDepth: 1 });
      g.state.citizens.push({ id: 'lumen', name: 'Lumen', species: 'jelly', traitName: 'Kindled Light', traitDesc: 'Powers recharge 15% faster.', job: 'guard', sourceDepth: 3 });
      g.state.citizens.push({ id: 'cinder', name: 'Cinder', species: 'puffer', traitName: 'Busy Fins', traitDesc: '+25% construction speed.', job: 'idle', sourceDepth: 2 });
      g.state.citizens.push({ id: 'aurelia', name: 'Aurelia', species: 'bunny', traitName: "Dawn's Favor", traitDesc: 'All citizens work 15% faster.', job: 'farm', sourceDepth: 4 });
      g.town.syncCitizens();
      g.save();
      const third = g.setCitizenJob('cinder', 'guard');
      return { third, jobs: g.state.citizens.map((c: any) => [c.id, c.job]) };
    });
    expect(guardSetup.third).toBe(false);
    expect(guardSetup.jobs.filter((j: any) => j[1] === 'guard').length).toBe(2);

    // Open the Lift modal through the real lift pad.
    await teleportTown(page, 960, 500);
    await page.keyboard.press('KeyF');
    await expect(page.locator('.modal-lift')).toBeVisible();
    await expect(page.locator('.modal-lift')).toContainText('Guardians joining you');
    await expect(page.locator('.party-count')).toHaveText('2/2');
    await expect(page.locator('.lift-row.locked')).toHaveCount(4); // Surface + depths II–IV are still sealed
    // Bench Bramble via the party chip, then re-add her.
    await page.locator('.party-chip[data-id="bramble"]').click();
    await expect(page.locator('.party-count')).toHaveText('1/2');
    await page.locator('.party-chip[data-id="bramble"]').click();
    await expect(page.locator('.party-count')).toHaveText('2/2');
    // Descend to Depth I.
    await page.locator('[data-action="lift-go"]').click();
    await waitDungeon(page);
    await page.waitForTimeout(350);
    const party = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return {
        depth: g.dungeon.depth.id,
        allies: g.dungeon.allies.map((a: any) => a.id),
        runs: g.state.stats.dungeonRuns,
      };
    });
    expect(party.depth).toBe(1);
    expect(party.allies).toEqual(['bramble', 'lumen']);
    expect(party.runs).toBe(1);

    // Collect some loot then fall in battle; everything is kept and town is restored.
    await page.evaluate(() => {
      const g = (window as any).__tidelight;
      g.state.resources.pearl += 3;
      g.state.resources.wood += 7;
      g.save();
      const d = g.dungeon;
      d.enterRoom('branchA', 'west');
    });
    await page.waitForTimeout(700);
    const beforeDeath = await page.evaluate(() => ({ ...(window as any).__tidelight.state.resources }));
    await page.evaluate(() => {
      const g = (window as any).__tidelight;
      const d = g.dungeon;
      d.player.hurtIframes = 0;
      d.player.hp = 4;
      d.damagePlayer(999, 800, 400, { ignoreIframes: true });
    });
    await waitTown(page);
    await page.waitForTimeout(350);
    const afterDeath = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return {
        scene: g.scene,
        res: g.state.resources,
        deaths: g.state.stats.deaths,
        hudHp: g.town.getHud().hp,
        banner: document.getElementById('banner')?.innerText ?? '',
        hasEgg: g.state.eggs.length,
      };
    });
    expect(afterDeath.scene).toBe('town');
    expect(afterDeath.res).toEqual(beforeDeath);
    expect(afterDeath.deaths).toBe(1);
    expect(afterDeath.hudHp).toBe(afterDeath.res ? 100 : 100);
    expect(afterDeath.banner).toContain('TIDE CARRIES YOU HOME');
    expect(afterDeath.banner).toContain('Nothing is lost');
  });

  test('late-game unlock chain, surface ending, credits and post-game free play', async ({ page }) => {
    await bootFresh(page);
    await startNewTown(page);
    // Seed three cleared depths and a healthy stockpile; everything else is played through the UI.
    await page.evaluate(() => {
      const g = (window as any).__tidelight;
      g.state.clearedDepths = { 1: true, 2: true, 3: true };
      g.state.eggs = [];
      Object.assign(g.state.resources, { pearl: 12, wood: 60, stone: 60 });
      g.save();
    });
    await teleportTown(page, 960, 500);
    await page.keyboard.press('KeyF');
    await expect(page.locator('.modal-lift')).toBeVisible();
    // Locked depths refuse selection; Depth IV is open; Surface is still locked.
    const lockedCount = await page.locator('.lift-row.locked').count();
    expect(lockedCount).toBe(1); // only the Surface is still sealed
    await page.locator('.lift-row[data-id="4"]').click();
    await expect(page.locator('.lift-detail')).toContainText('Crown of Tides');
    await expect(page.locator('.lift-detail')).toContainText('Astraea');
    await expect(page.locator('[data-action="lift-go"]')).toContainText('Descend to Crown of Tides');
    await page.locator('[data-action="lift-go"]').click();
    await waitDungeon(page);
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => (window as any).__tidelight.dungeon.depth.id)).toBe(4);

    // Enter the final boss room and defeat Astraea.
    await page.evaluate(() => (window as any).__tidelight.dungeon.enterRoom('boss', 'west'));
    await page.waitForFunction(() => {
      const b = (window as any).__tidelight.dungeon?.boss;
      return b && b.state !== 'intro';
    });
    await page.evaluate(() => {
      const d = (window as any).__tidelight.dungeon;
      d.boss.hp = 5;
      d.damageBoss(999, { strong: true });
    });
    await expect(page.locator('.modal-reward')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('.modal-reward')).toContainText('Crown of Tides cleared!');
    await expect(page.locator('.modal-reward')).toContainText('Dawnbreaker');
    await expect(page.locator('.modal-reward')).toContainText('The Lift to the Surface is awake!');
    await page.locator('[data-action="reward-home"]').click();
    await waitTown(page);
    await page.waitForTimeout(400);
    const afterFinal = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return { cleared: g.state.clearedDepths, eggs: g.state.eggs, surface: g.state.surfaceUnlocked, endingSeen: g.state.endingSeen };
    });
    expect(afterFinal.cleared['4']).toBe(true);
    expect(afterFinal.eggs).toContain(4);
    expect(afterFinal.surface).toBe(true);
    expect(afterFinal.endingSeen).toBe(false);

    // The Surface is awake — but the final egg must hatch first ("nobody gets left behind").
    await teleportTown(page, 960, 500);
    await page.keyboard.press('KeyF');
    await expect(page.locator('.modal-lift')).toBeVisible();
    await expect(page.locator('.lift-row.active')).toContainText('The Surface');
    await expect(page.locator('.lift-detail')).toContainText('nobody gets left behind');
    await expect(page.locator('[data-action="lift-go"]')).toBeDisabled();
    await expect(page.locator('[data-action="lift-go"]')).toContainText('Hatch your rescued friends first');
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal')).toHaveCount(0);

    // Hatch Aurelia at the Brood Nest.
    await teleportTown(page, 590, 546);
    await page.keyboard.press('KeyF');
    await expect(page.locator('.modal-hatch')).toContainText('WELCOME HOME', { timeout: 5000 });
    await expect(page.locator('.modal-hatch')).toContainText('Aurelia');
    await page.locator('[data-action="hatch-done"]').click();
    await expect(page.locator('.modal')).toHaveCount(0);
    const afterHatchFinal = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return { eggs: g.state.eggs, hasAurelia: g.state.citizens.some((c: any) => c.id === 'aurelia') };
    });
    expect(afterHatchFinal.eggs).toEqual([]);
    expect(afterHatchFinal.hasAurelia).toBe(true);

    // The Lift now defaults to the Surface; ascend through the UI.
    await teleportTown(page, 960, 500);
    await page.keyboard.press('KeyF');
    await expect(page.locator('.modal-lift')).toBeVisible();
    await expect(page.locator('.lift-row.active')).toContainText('The Surface');
    await expect(page.locator('[data-action="lift-go"]')).toContainText('Ascend to the Surface');
    await expect(page.locator('[data-action="lift-go"]')).toBeEnabled();
    await page.locator('[data-action="lift-go"]').click();
    await page.waitForFunction(() => (window as any).__tidelight.scene === 'ending' && !(window as any).__tidelight.transitioning, null, { timeout: 8000 });
    await expect(page.locator('#ending-screen')).not.toHaveClass(/hidden/);
    await expect(page.locator('.ending-title')).toHaveText('You reached the light.');
    await expect(page.locator('#hud')).toHaveClass(/hidden/);
    await expect(page.locator('#banner')).not.toHaveClass(/show/);
    await expect(page.locator('#toasts')).toBeEmpty();
    await expect(page.locator('#ending-stats .ending-stat')).toHaveCount(5);
    await page.waitForTimeout(500);
    // Credits open & close without leaving the ending.
    await page.locator('#btn-ending-credits').click();
    await expect(page.locator('.modal-confirm')).toBeVisible();
    await expect(page.locator('.modal-confirm')).toContainText('No gacha');
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal')).toHaveCount(0);
    // Return to the haven and keep playing.
    await page.locator('#btn-ending-return').click();
    await waitTown(page);
    await page.waitForTimeout(400);
    const post = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return { scene: g.scene, endingSeen: g.state.endingSeen, saved: JSON.parse(localStorage.getItem('tidelight_save_v1')!).endingSeen, objective: g.town.getObjective().title };
    });
    expect(post.scene).toBe('town');
    expect(post.endingSeen).toBe(true);
    expect(post.saved).toBe(true);
    expect(post.objective).toBe('Your haven is thriving');
  });

  test('pause, sound toggle, confirm dialogs, reset and corrupted saves', async ({ page }) => {
    await bootFresh(page);
    await startNewTown(page);
    await page.waitForTimeout(400);

    // Open pause with Esc and confirm the simulation is frozen.
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal-pause')).toBeVisible();
    const frozenA = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return { t: g.town.t, modal: g.ui.modal };
    });
    await page.waitForTimeout(600);
    const frozenB = await page.evaluate(() => (window as any).__tidelight.town.t);
    expect(frozenB).toBe(frozenA.t);
    // Sound toggle works from pause and persists.
    const soundBefore = await page.evaluate(() => (window as any).__tidelight.state.settings.sound);
    await page.locator('[data-action="pause-sound"]').click();
    expect(await page.evaluate(() => (window as any).__tidelight.state.settings.sound)).toBe(!soundBefore);
    await expect(page.locator('[data-action="pause-sound"]')).toContainText(`Sound: ${!soundBefore ? 'On' : 'Off'}`);
    await page.locator('[data-action="pause-sound"]').click();

    // Reset confirm can be cancelled back to pause.
    await page.locator('[data-action="pause-reset"]').click();
    await expect(page.locator('.confirm-body')).toContainText('Start a brand new journey?');
    await page.locator('[data-action="confirm-no"]').click();
    await expect(page.locator('.modal-pause')).toBeVisible();
    await page.locator('[data-action="pause-reset"]').click();
    await page.locator('[data-action="confirm-yes"]').click();
    await page.waitForTimeout(500);
    await waitTown(page);
    const resetState = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      return { scene: g.scene, modal: g.ui.modal, jobs: g.state.citizens.map((c: any) => c.job), wood: g.state.resources.wood };
    });
    expect(resetState.scene).toBe('town');
    expect(resetState.modal).toBe(null);
    expect(resetState.jobs).toEqual(['farm']);
    expect(resetState.wood).toBe(36);

    // Save & Title then title-screen New Journey confirm flow.
    await page.keyboard.press('Escape');
    await page.locator('[data-action="pause-title"]').click();
    await page.waitForTimeout(350);
    await expect(page.locator('#title-screen')).not.toHaveClass(/hidden/);
    await expect(page.locator('#btn-continue-label')).toHaveText('Continue Journey');
    await expect(page.locator('#btn-new')).not.toHaveClass(/hidden/);
    await page.locator('#btn-new').click();
    await expect(page.locator('.confirm-body')).toContainText('Begin a brand new journey?');
    await page.locator('[data-action="confirm-no"]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('#title-screen')).not.toHaveClass(/hidden/);
    await expect(page.locator('.modal')).toHaveCount(0);
    await page.locator('#btn-new').click();
    await page.locator('[data-action="confirm-yes"]').click();
    await waitTown(page);

    // Losing the save data mid-game must start clean without errors.
    await page.evaluate(() => {
      (window as any).__tidelight.saveAndTitle();
      localStorage.setItem('tidelight_save_v1', '{broken json');
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    await expect(page.locator('#btn-continue-label')).toHaveText('Begin Journey');
    await expect(page.locator('#btn-new')).toHaveClass(/hidden/);
    await page.locator('#btn-continue').click();
    await waitTown(page);
    await expect(page.locator('#quest-title')).toContainText('Build something');
  });

  test('settings, bindings prefs, and a second tidekeeper can join the couch', async ({ page }) => {
    await bootFresh(page);
    await page.locator('#btn-settings').click();
    await expect(page.locator('.modal-settings')).toBeVisible();
    await page.locator('[data-action="set-fps"][data-value="60"]').click();
    await page.locator('[data-action="settings-tab"][data-tab="players"]').click();
    await expect(page.locator('.set-scroll')).toContainText('one screen');
    await page.locator('[data-action="toggle-buddy"]').click();
    await page.locator('[data-action="settings-back"]').click();
    await expect(page.locator('.modal')).toHaveCount(0);
    const prefs = await page.evaluate(() => JSON.parse(localStorage.getItem('tidelight_prefs_v1') || '{}'));
    expect(prefs.fpsCap).toBe(60);
    expect(prefs.keyboardBuddy).toBe(true);

    await page.locator('#btn-continue').click();
    await waitTown(page);
    await page.evaluate(() => (window as any).__tidelight.controls.debugJoin(2));
    await page.waitForFunction(() => {
      const coop = (window as any).__tidelight.town?.coop ?? [];
      return coop.length >= 2;
    });
    const names = await page.evaluate(() => (window as any).__tidelight.town.coop.map((c: any) => c.name));
    expect(names).toEqual(expect.arrayContaining(['Nami', 'Cori']));
    await expect(page.locator('#party-row')).toBeVisible();
    await expect(page.locator('#party-row')).toContainText('Nami');
  });

  test('stage scales cleanly to a smaller window and keeps pointer mapping accurate', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await bootFresh(page);
    await startNewTown(page);
    await page.waitForTimeout(600);
    const scale = await page.evaluate(() => {
      const el = document.getElementById('stage')!;
      return { w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height };
    });
    expect(scale.w).toBeCloseTo(1280, 0);
    expect(scale.h).toBeCloseTo(720, 0);

    await page.keyboard.press('KeyB');
    await expect(page.locator('.modal-build')).toBeVisible();
    const target = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      const t = g.town;
      const cam = t.cam;
      const stage = document.getElementById('stage')!.getBoundingClientRect();
      const sxScale = stage.width / 1600;
      const syScale = stage.height / 900;
      for (let c = 0; c < 16; c++) {
        for (let r = 0; r < 10; r++) {
          if (!t.canPlaceAtCell('kelpPlot', c, r)) continue;
          const x = 240 + c * 96;
          const y = 288 + r * 96;
          const lx = x - cam.x;
          const ly = y - cam.y;
          if (lx < 250 || lx > 1350 || ly < 190 || ly > 600) continue;
          return { clientX: stage.left + lx * sxScale, clientY: stage.top + ly * syScale, wx: x, wy: y };
        }
      }
      return null;
    });
    expect(target).not.toBeNull();
    await page.locator('.build-card[data-type="kelpPlot"]').click();
    await page.mouse.move(target!.clientX, target!.clientY);
    await page.waitForTimeout(200);
    await page.mouse.click(target!.clientX, target!.clientY);
    await page.waitForTimeout(300);
    const placed = await page.evaluate(() => {
      const g = (window as any).__tidelight;
      const b = g.state.buildings[g.state.buildings.length - 1];
      return { count: g.state.buildings.length, pos: [b.x, b.y], building: b.built };
    });
    expect(placed.count).toBe(2);
    expect(placed.pos).toEqual([target!.wx, target!.wy]);
    expect(placed.building).toBe(false);
  });
});
