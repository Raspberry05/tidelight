<div align="center">
  <img src="docs/screenshots/title.jpg" alt="Tidelight title screen — a cozy deep-sea haven and dungeon crawler" width="100%" />

  # TIDELIGHT

  **A cozy underwater town-builder × snappy room-based dungeon crawler.**

  Grow a haven at the bottom of the sea. Rescue your neighbors from the eggs of fallen guardians. Ride the Tide Lift toward the light.

  [**▶ Play in your browser**](https://raspberry05.github.io/tidelight/) · [How to play](#how-to-play) · [Features](#whats-inside) · [Development](#development)

  `TypeScript` · `Canvas 2D` · `Vite` · `Procedural WebAudio` · `Playwright`

  <sub>No fail states. No gacha. Just critters.</sub>
</div>

---

## The pitch

You are **Lumi**, the last Tidekeeper of **Lumen Hollow** — a little lantern-lit town at the bottom of the sea, built around a sleeping elevator called the **Tide Lift**. Legend says the Lift once reached the sun.

Four Depth Guardians block the way up. Each one curls around a dreaming egg. Best a guardian, carry its egg home, hatch a new neighbor, put them to work, and climb one floor closer to the surface.

TIDELIGHT blends the cozy haven loop of **Cult of the Lamb** with the crisp, spell-slinging dash combat of **Wizard of Legend**, wrapped in the luminous, slightly melancholic deep-sea mood of **Hollow Knight** — and a sprinkle of classic fantasy adventure heart.

- **Cozy by default, punchy when it counts.** Pet hermit crabs by day; dash through a bubble barrage by night.
- **Everything is useful.** Every citizen can do every job, every building changes how you play, and every Glowpearl has somewhere good to go.
- **No fail, no gacha.** Dying simply washes you home with every piece of loot. Recipes are deterministic and permanent.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/town.jpg" alt="Lumen Hollow town with citizens, farms and buildings" /><br/><sub><b>Lumen Hollow</b> — five neighbors, six buildings, two crops and a very busy kelp farm.</sub></td>
    <td width="50%"><img src="docs/screenshots/combat.jpg" alt="Dungeon combat in the Crown of Tides" /><br/><sub><b>Crown of Tides</b> — every sea-beast family has a readable tell and its own rhythm.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/boss.jpg" alt="The Shellback Matriarch boss fight" /><br/><sub><b>Guardians</b> — four two-phase bosses, each with four telegraphed attack patterns.</sub></td>
    <td width="50%"><img src="docs/screenshots/altar.jpg" alt="The Tide Altar crafting screen" /><br/><sub><b>Tide Altar</b> — craft five weapons and four powers, then pour Glowpearls into permanent blessings.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/build.jpg" alt="Blueprint menu" /><br/><sub><b>Blueprints</b> — place a ghost, and your Builders walk over and raise it for you.</sub></td>
    <td width="50%"><img src="docs/screenshots/hatch.jpg" alt="Hatching a rescued egg" /><br/><sub><b>Eggs become neighbors</b> — every guardian protects a new friend with a unique trait.</sub></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/ending.jpg" alt="Reaching the Surface" width="100%" /><br/><sub><b>The Surface</b> — after Depth IV, the Lift finally opens onto the sky.</sub></p>

## The loop

1. **Delve** — Ride the Tide Lift into a Depth. Pick a branch, clear rooms, dodge glowing tells, topple the guardian.
2. **Rescue** — Return home with a Mystery Egg, Glowpearls and new recipes.
3. **Hatch** — Welcome a new citizen at the Brood Nest. Everyone has a trait and a favorite way to help.
4. **Grow** — Assign jobs, place blueprints, water crops, build pearl fountains and lanterns.
5. **Craft** — Turn Glowpearls, Shellwood, Coralstone and Moonblooms into stronger weapons, powers and blessings.
6. **Climb** — Unlock the next level of the Lift, revisit old depths for echo rematches, and finally ascend to the Surface.

A focused run to the ending takes roughly **20–35 minutes**; free play continues afterward.

## What's inside

### A living haven

- **5 citizens to rescue and befriend**
  - **Pip** the Sea Otter *(founder)* — *Green Thumb:* +25% farming speed.
  - **Bramble** the Hermit Crab *(Depth I)* — *Timber Claw:* +25% lumber speed and +1 Shellwood per tree.
  - **Cinder** the Pufferfish *(Depth II)* — *Busy Fins:* +25% construction speed.
  - **Lumen** the Moon Jelly *(Depth III)* — *Kindled Light:* your powers recharge 15% faster.
  - **Aurelia** the Sea Bunny *(Depth IV)* — *Dawn's Favor:* all citizens work 15% faster.
- **6 jobs, assignable in one click** from the Citizens panel (`Tab`): **Farmer** (plants, waters and harvests), **Lumberjack** (auto-chops Kelpwood), **Miner** (auto-mines coral), **Builder** (walks to your blueprints and hammers them down), **Guardian** (up to two join you in dungeons), and **Resting**.
- **7 placeable structures**, each with a real job:
  - **Kelp Plot** — adds 2 Sunberry beds. • **Moonwell Plot** *(after Depth II)* — adds 2 Moonbloom beds.
  - **Kelpwood Camp** — +40% Lumberjack speed and +1 Shellwood from every tree.
  - **Coral Quarry** — +40% Miner speed and +1 Coralstone from every rock.
  - **Tide Lantern** — +15% work and crop growth speed (stacks twice).
  - **Pearl Fountain** *(after Depth I)* — condenses 1 Glowpearl every 24 seconds while you're in town.
  - **Training Ring** *(after Depth I)* — Guardians gain +30 max HP and +25% damage.
- **Farming with feel** — tap `F` to plant, water and harvest; watering speeds growth by 55% and adds +1 to the harvest. Ripe crops, freshly watered soil and returning Kelpwood trees all glow and chime.
- **Players can build too** — hold `F` beside any blueprint to hammer alongside your Builders.
- **Cozy critique of the grind** — placement is grid-snapped with a live valid/invalid ghost, costs are only spent on placement, limits are shown, and nothing is random.

### Combat that respects your time

- **Move & aim:** `WASD` + mouse. **Hold `LMB`** (or `J`) for seamless three-hit combos.
- **Bubble-dash:** `Space` / `Shift` gives a short burst with invincibility frames, an afterimage trail and a generous cooldown. Dash straight through attacks.
- **Every third hit is special.** Each of the **5 weapons** changes how you approach a fight:

| Weapon | Feel | Third-hit special & passive | Unlocked by |
| --- | --- | --- | --- |
| **Tideblade** | Fast coral shortsword | Launches a piercing water crescent; the most forgiving arcs in the game | Starter |
| **Kelp Reaver** | Long sweeping glaive | Third hit roots foes; every hit restores 1 HP | Clearing Depth I |
| **Coral Crusher** | Slow, huge anvil maul | Every swing shatters enemy projectiles; third hit quakes and stuns an area | Clearing Depth II |
| **Tidecaller Trident** | Pinpoint spear with +12% move speed | Third hit fires a piercing Tide Lance | Clearing Depth III |
| **Dawnbreaker** | Mythic greatsword of first light | Every hit heals 2 HP; third hit bursts with sunlight and a golden wave | Clearing Depth IV |

- **4 powers** on `RMB` / `K`, each with a cooldown shown on the HUD:
  - **Bubble Burst** *(starter)* — three piercing bubbles in a fan.
  - **Urchin Volley** *(Depth II recipe)* — six seeking coral quills.
  - **Gloam Bloom** *(Depth III recipe)* — a hungry starlit flower at your cursor that drags enemies in, then bursts.
  - **Solar Flare** *(Depth IV recipe)* — a radiant nova that damages, knocks back, erases nearby projectiles and heals 8 HP.
- **3 blessing tracks** at the Tide Altar (three tiers each): **Pearl of Vitality** (+20 max HP), **Pearl of Wrath** (+12% damage) and **Pearl of Spirit** (−10% power cooldown).
- **Sunberry snacks:** press `Q` to eat a Sunberry for +30 HP (6-second cooldown, shared with healing pickups).
- **Game-feel checklist:** hitstop, directional screen shake, knockback, damage numbers, hit flashes, invulnerability blink, dash i-frames, pooled telegraphs, a low-health pulse, and a fully procedural WebAudio soundtrack with dedicated boss music and depth moods.

### Sea beasts & guardians

Six enemy families, each with a distinct silhouette, sound, and readable telegraph:

| Beast | Behavior |
| --- | --- |
| **Snipclaw** | Cute crab, angry eyebrows. Clacks, tracks, then lunges. |
| **Puffling** | Puffs up and fires a fan of bubbles. |
| **Gloam Jelly** | Charges, then expands an electric ring you can dash through. |
| **Spiny Urchin** | Locks a lane, then rolls across the room at speed. |
| **Gloam Eel** | Coils and slashes across the arena in a long lunge. |
| **Deep Angler** | Fires slow, seeking lure-orbs from a distance. |

Later depths add elite variants with gold crowns, extra health and extra projectiles. Every depth has **four rooms + a boss arena** with a real branch:

```
             Fernwhisker Hollow  ──►  Heart of the Grotto  ──►  Guardian's Court
             (or Slagwalk Run…)       (two waves, good loot)      (two-phase boss)
                    ▲                          ▲
                    │                          │
 The Tide Lift ─────┴──── Bubblewick Nook ────┘
 (entry, exit)            (second path)
```

Each depth has its own palette, floor motif, ambient particles, music mood and boss:

| Depth | Guardian | The egg becomes… | New recipes |
| --- | --- | --- | --- |
| **I · Kelpwild Grotto** | **Shellback Matriarch**, the Bloom-Shelled Guardian — claw sweeps, bubble fans, telegraphed slams; phase two adds a rolling charge and double sweeps | **Bramble** the Hermit Crab | **Kelp Reaver** |
| **II · Coral Forge** | **Cinderpuff**, the Forge-Bellied — ember fans, furnace vents, coal rolls; phase two adds lingering scorch pools and an overheat nova ring | **Cinder** the Pufferfish | **Coral Crusher**, **Urchin Volley** + Moonwell Plots |
| **III · Gloam Trench** | **Lanternjaw**, the Gloam That Waits — lure volleys with homing orbs, jaw-snap dashes, glow mines; phase two adds rotating Abyss Sweep beams | **Lumen** the Moon Jelly | **Tidecaller Trident**, **Gloam Bloom** |
| **IV · Crown of Tides** | **Astraea**, the Tidebound Crown — star fans, constellations, dive lines; phase two adds a Crown Nova ring-and-bullet storm | **Aurelia** the Sea Bunny | **Dawnbreaker**, **Solar Flare** |

- **Boss fights are two-phase with a harmless roar transition.** At 50% health the guardian clears bullets, becomes briefly invulnerable and awakens a new pattern set. The boss bar tracks the phase.
- **No-fail rule:** at 0 HP the tide carries you home. You keep every material, Glowpearl and hatched friend; guardians simply reform for a rematch (as a shorter **Guardian's Echo** if you already cleared them, for echo Glowpearls).
- **Tide Chart (`M`)** shows visited rooms, the current room and the boss room. You can leave for home at any time and keep all loot.

### The Lift & the Surface

- The **Tide Lift** opens Depth I from the start. Clearing a depth's guardian unlocks the next depth, its recipes and (after Depth I) its town buildings.
- Cleared depths stay available for **echo rematches**, material runs and Moonbloom farming.
- Clearing Depth IV wakes the Lift's path to the sky. Hatch the final egg and gather everyone, then ride it to the Surface for a sunrise ending, a group portrait of your whole found family, journey stats, and **free play** afterward. The Lift won't leave without every rescued friend.
- **Everything persists:** resources, citizens and jobs, plots and growth, buildings, seeds/eggs, recipes, equipped gear, blessings and story flags autosave locally between sessions.

## How to play

### Controls

| Input | Action |
| --- | --- |
| `W A S D` / Arrow keys | Move |
| Mouse | Aim your weapon and cursor |
| `LMB` / `J` | Attack — click or hold for the three-hit combo |
| `RMB` / `K` | Cast your equipped power (dungeons) |
| `Space` / `Shift` | Bubble-dash (invincible through attacks) |
| `Q` | Eat a Sunberry: +30 HP (6s cooldown) |
| `F` / `E` | Interact, harvest, gather, hatch, use the Lift/portal |
| Hold `F` | Help build the blueprint you're standing beside |
| `B` | Blueprints (town) |
| `Tab` | Citizens & jobs (town or dungeon) |
| `M` | Tide Chart: rooms, party, return to Haven (dungeon) |
| `Esc` | Cancel placement / Pause menu / close a panel |
| `H` | How to Play |
| `Enter` | Start/Continue from the title, or finish the ending screen |
| Controller | Any standard gamepad. Xbox labels: left stick move, right stick aim, **A** interact, **B** dash, **X** attack, **Y** power, **LB** snack, **Menu** pause, **View** map |
| Second controller | Press **Menu** to join as your own tidekeeper (up to 4 on one screen) |

Open **Settings** from the title or pause menu to change graphics, resolution, FPS cap, fullscreen, screen shake, volumes, rumble, and every keyboard or controller binding.

> Couch co-op is local: up to four tidekeepers share one haven and one loot pile, each with their own heart. A fallen friend catches a current and comes back; only a full wipe sends everyone home, and nothing is lost. Online play needs a relay server, so it is not in this Pages build. Arrow keys can stand in for a second player from Settings → Players.

### First 15 minutes

1. You start beside Pip and a little kelp plot. Press **`B`**, pick **Kelp Plot**, and click a glowing dot on the terrace.
2. Press **`Tab`** and make Pip a **Builder** (or stand by the blueprint and hold **`F`**). She'll finish it in a few seconds and the journal will point you to the **Tide Lift**.
3. Gather a tree or coral rock with **`F`** on the way north, then press `F` at the Lift and **Descend to Kelpwild Grotto**.
4. In the entry room, choose either open door. Clear the beasts, follow the glowing archways to **Heart of the Grotto**, then east to **Shellback Matriarch**. Watch the amber/red tells and dash through them.
5. Return to Haven with the egg. Hatch it at the **Brood Nest**, then spend Glowpearls at the **Tide Altar** — craft **Kelp Reaver**, or pick up a Pearl blessing.
6. Open **Citizens** (`Tab`) or the Lift's party list to make up to two friends **Guardians**. They follow you through every room, attack beasts on their own and take a breather if overwhelmed.
7. Repeat for Coral Forge, Gloam Trench and Crown of Tides. Build a **Moonwell Plot** after Depth II so you have Moonblooms for the later legendary recipes. When every guardian is at peace, hatch the last rescued egg, then take the Lift up to the Surface with everyone at your side.

### Good to know

- **Water is worth it:** watered plots grow 55% faster and yield +1 at harvest. Farmers automatically water before harvesting.
- **Farmer priorities:** Farmers harvest ripe crops first, then water thirsty ones, then plant empty plots. You never have to micromanage them.
- **Fountains fund craftsmanship:** each Pearl Fountain makes 1 Glowpearl every 24 seconds while you're in town.
- **Projectile hygiene:** Coral Crusher swings and Solar Flare both erase enemy bullets. The knight in you will approve.
- **Elite beasts** wear gold crowns in later depths and are worth an extra Glowpearl.
- **The game auto-saves.** Reloading the page or returning to the title never loses progress. Use Pause (`Esc`) → *Save & Title Screen* to get back to the main menu.

## Development

### Run it locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production bundle in dist/
npm run preview    # serve the production build on :4173
```

The production build uses relative asset paths, so `dist/` can be hosted from any subpath (including the included GitHub Pages workflow).

### Tests

```bash
npm run typecheck
npx playwright install chromium   # once, if you don't have a Playwright Chromium
npm run test:e2e
```

If you already have a Chromium/Chrome binary and cannot download one, point Playwright at it:

```bash
PW_CHROMIUM_EXECUTABLE="/path/to/chrome" npm run test:e2e
```

The Playwright suite (`tests/e2e.spec.ts`) drives the real UI and game loop at 1600×900 and covers:

1. Title, How to Play overlay, fresh journey.
2. Blueprint placement, resource deduction, Builder automation, hold-`F` assistance, autosave + reload + Continue.
3. Hand-gathering Kelpwood and Coralstone, autonomous Lumberjack and Farmer jobs.
4. Real-key dungeon entry through a door, Sunberry snack, mouse-aimed attacks, power cast, dash, room clear, Tide Chart and loot-safe retreat.
5. Guardian phase transition, rewards modal, egg hatch cinematic, Tide Altar crafting + blessing, next-objective update.
6. Guardian party cap, Lift party toggling, no-fail death with loot preserved.
7. Late-game Lift gating, final boss, Surface ending, credits, post-game free play.
8. Pause freeze, sound toggle, reset & cancel confirm flows, corrupted-save recovery.
9. Window scaling at 1280×720 with accurate pointer-to-stage mapping.

### Project structure

```
src/
  main.ts                  entry point + debug handle for tests
  styles.css               complete visual system for HUD, menus, modals & screens
  ui/ui.ts                 DOM HUD, toasts/banners/prompt, modal rendering & actions
  game/
    game.ts                scene flow, fades, time loop, save/continue, reward/hatch/craft logic
    state.ts               save schema + sanitization, economy helpers, derived stats, quests
    data.ts                content tables: resources, jobs, citizens, buildings, crops,
                           weapons, powers, blessings, depths, room layouts
    types.ts               shared types
    input.ts               edge-triggered keyboard + mouse with stage-space mapping
    audio.ts               fully procedural WebAudio engine: 44 SFX + 6 generative music modes
    town.ts                town simulation: player, farming, building, citizen AI/jobs,
                           fountains, prompts, camera, rendering
    dungeon.ts             combat, room graph, enemies & AI, four two-phase bosses,
                           projectiles, hazards, pickups, allies, powers, Tide Chart data
    art.ts                 shared vector art: chunky-outline creatures, enemies, bosses,
                           weapons, helpers
    townArt.ts             Lumen Hollow backdrop, landmarks, buildings, crops, trees,
                           corals, ghost placement, effects
    dungeonArt.ts          themed dungeon backdrops, portals, hazards, projectiles, beams
    combatArt.ts           slash arcs, lane/fan telegraphs, aim lines
    sceneArt.ts            live title-screen vista & interactive sunrise ending scene
    icons.ts               hand-built inline SVG icon set
    fx.ts                  particles, rings, bubbles, floating text
    util.ts                math, RNG, colour helpers
tests/e2e.spec.ts          Playwright end-to-end suite
scripts/capture.mjs        reproducible docs screenshot capture
.github/workflows/         automatic GitHub Pages deployment
```

### How it's built

- **No game engine and no sprite sheets.** Every background, character, boss, building, projectile, icon and effect is original procedural Canvas 2D vector art, drawn in code with a consistent chunky-outline style. The only third-party assets are the bundled OFL fonts [Fredoka](https://fonts.google.com/specimen/Fredoka) and [Nunito](https://fonts.google.com/specimen/Nunito) via `@fontsource`.
- **No audio files.** `src/game/audio.ts` synthesizes 44 sound effects and six generative music beds (title, town, per-depth dungeon moods, boss and ending) in real time using oscillators, filtered noise, delays and scheduled patterns. It unlocks on the first gesture and degrades silently if audio is unavailable.
- **Type-safe state.** TypeScript strict mode across the codebase; save data is versioned, defensively sanitized and merged onto defaults so corrupted or partial saves can't wedge the game.
- **DOM for UI, Canvas for play.** The fixed 1600×900 stage is scaled as one unit; the HUD, toasts, banners and modals are real DOM for crisp typography and accessibility, while the simulation and art live on a HiDPI-aware canvas.

### Design notes

- **No fail, no gacha** came straight from the sketchbook notes: every citizen is deterministic, every recipe is earned by playing, and death is a gentle reset rather than a punishment.
- **Elevator / layers / eggs → citizens → allies** follow the original notebook doodles: a town at the bottom, an elevator shaft climbing through stacked dungeon layers, bosses guarding eggs, and citizens who can be brought along to fight.
- **Boss fairness rules:** every boss attack has a telegraph of at least ~0.5 seconds; hitboxes match the drawn red/amber hazard; bosses are hit-stunned only visually, never chain-stunned; doors seal until a room is cleared; phase changes clear bullets; the arena has no pits or off-screen hazards.
- **Combat readability:** the player's silhouette, warm gold/cyan palette and big readable arcs stay consistent, while enemies use brighter danger oranges, reds and violets with glowing yellow eyes.

### Known limitations & roadmap

This is a deliberately scoped prototype:

- **Local co-op, not online.** Up to four players on one screen (keyboard + any standard controllers, Xbox button names). Online would need a relay this static site does not have.
- **No touch controls.** Desktop mouse, keyboard, and gamepad. Bindings, resolution, FPS, and graphics live in Settings.
- **One save slot** in `localStorage` (no cloud saves or multiple profiles).
- **Content scope:** four depths, four bosses, sixteen boss patterns, six enemy families, five weapons, four powers, five citizens, seven buildings and two crops — tuned for a complete 20–35 minute arc plus free play.
- **Balance is prototyped, not live-ops tuned**; echo rematches reuse the same patterns, and procedural art/music favor cohesion over bespoke animation frames.
- Possible future additions: online co-op (needs a small relay), more crops and recipes, extra depth modifiers, touch input, more languages, and a deeper town-decoration system.

## Credits & inspiration

- Designed and built as a hand-crafted MVP prototype with TypeScript, Vite, Canvas 2D, WebAudio and Playwright.
- **Inspirations:** *Cult of the Lamb* (cozy haven loop, followers, eggs/hatching), *Wizard of Legend* (dash-centric spell combat and arcane powers), *Hollow Knight* (atmosphere, telegraphs, brave little bug-knight energy), and classic fantasy adventures (the "Final Fantasy" spark in the sketchbook).
- Fonts: **Fredoka** and **Nunito** (SIL Open Font License) bundled locally via `@fontsource`.
- Created for a game-prototype brief from notebook sketches — underwater, fantasy, fairy-tale, planetary, cute characters, no gacha. All names, characters, art, code and music are original to this project.
