# SunnySide World — Way Forward (Master Roadmap to Polished & Playable)

> **Generated:** 2026-12-27  
> **Repo baseline:** `main` @ `b4c6d19` (TypeScript / Vite / Canvas 2D / Trystero WebRTC)  
> **Typecheck baseline:** `npx tsc --noEmit` passes with **0 errors**.

This document combines the 4 immediate audit priorities with everything needed to turn **SunnySide World** into a polished, deeply playable, bug-free 2.5D survival sandbox inspired by *Minecraft*, *Stardew Valley*, *Terraria*, *Necesse*, and *Core Keeper*.

## Priority Tiers

| Tag | Description |
| :--- | :--- |
| **`[P0]`** | **Critical blockers** — crashes, getting stuck, broken layering, unfair bugs |
| **`[P1]`** | **Core playability** — survival loop, crafting, audio, UI, tool throttling |
| **`[P2]`** | **Living world polish** — buildings, fences, NPCs, trees, animals, combat |
| **`[P3]`** | **Multiplayer & social** — player-to-player interaction, co-op, sync hardening |
| **`[P4]`** | **Content depth & endgame** — progression, farming, fishing, caves, boats, QoL |

---

## Part 1 — Immediate 4 Priorities (From Current State Audit)

### 1. Wire or Trim Dead UI (`index.html` vs `src/v2/main.ts`)

Currently several visible DOM elements exist in `index.html` with 0 wiring:

- [ ] `btn-open-inventory` / `modal-inventory` (20-slot bag + crafting list)
- [ ] `btn-toggle-objectives` / `compact-objectives-panel` (quest tracker)
- [ ] `btn-toggle-mobile-controls` (touch joystick + action buttons)
- [ ] `modal-dialogue` (NPC dialogue + barter trade panel)
- [ ] `modal-chest` (16-slot chest ↔ 20-slot player inventory transfer)
- [ ] `btn-save-game` / `btn-load-game` (persist seed, `playerEdits`, player stats/inventory, time, weather, beds/spawn, chests, crops to `localStorage` + optional export/import JSON save file)
- [ ] `modal-gameover` / `btn-respawn` (currently player auto-respawns after 2.0s in `src/v2/entities.ts` without showing the screen or letting the player choose bed vs world spawn)
- [ ] **Rule:** Every visible button in the HUD/menu must work, or be hidden behind a feature flag until wired.

### 2. Hook Up `GameAudio` SFX (`src/game/GameAudio.ts` → `src/v2/` & `src/client/`)

`GameAudio.ts` already implements procedural Web Audio SFX + `bgm.wav`, but `src/v2/` only calls `audio.toggleMute()`:

- [ ] Footsteps synced to walk/run/swim animation frames, surface-aware (grass, dirt, stone, sand, wood/bridge, snow, water splash)
- [ ] Tool swings & impacts: axe chop + tree fall thud, pickaxe clink + block break, shovel dig, sword slash + hit, hammer place/remove, watering pour
- [ ] Fishing SFX: cast whoosh, bobber splash, bite ding, reel ticks, catch fanfare
- [ ] Combat & lifeforms: player hurt, shield block clang, enemy growl/death, animal ambient sounds (cow moo, sheep baa, chicken cluck, duck quack, pig oink), and pet heart chime
- [ ] World ambience: rain loop, distant thunder roll on `stormFlash`, campfire crackle near fire, soft night crickets, morning rooster/chime
- [ ] Separate volume sliders (Master, Music, SFX, Ambience) + mute state persisted in `localStorage`
- [ ] Unlock/resume `AudioContext` cleanly on first click/key and handle autoplay

### 3. Complete the Survival Loop

Currently `player.wood` (12), `player.stone` (8), and `player.food` (5) are hardcoded starter numbers that are never consumed or properly displayed:

- [ ] Enforce real resource economy & **Creative vs Survival** mode toggle (Survival: building costs materials, tools have durability, hunger matters; Creative: free blocks, flight/no damage, instant break)
- [ ] Link chopping/mining/farming/fishing/hunting to real item drops (world pickups with magnetic pull + pop arc + stack merge, like *Minecraft*)
- [ ] Hunger & stamina coupling: sprinting, mining, attacking, jumping drain stamina/hunger; high hunger slowly regenerates HP; 0 hunger deals slow starvation damage (warning pulse before hurt)
- [ ] Complete crop lifecycle (watered soil → growth ticks → harvest drops → seeds) and cooking/eating food items with distinct buffs
- [ ] Give `carry`/Basket tool real function (pick up crates, pots, animals, harvest baskets, or place held items — not just a `DOING` animation)
- [ ] Wire `modal-gameover` + respawn at last slept bed (fallback: safe spawn) with optional keep-inventory vs drop-loot-pile setting

### 4. Clean Up Enemy, Bug & Mock Code

- [ ] **FIX CRASH BUG** in `src/v2/entities.ts:1464`: `damageNearbyEnemies()` passes `undefined as any` as `world` into `this.getEntityZ(...)`, which calls `getGroundZ(x, y, world)` before checking cache → crashes when hitting an NPC whose Z isn't cached yet! Pass `world` explicitly and never use `undefined as any`.
- [ ] Implement real sprites/AI/animations for `slime` and `wolf` (currently in `V2Enemy['type']` union but falling back to `GOBLIN_ANIMS`), or remove unused types until assets exist
- [ ] Clean up mock friends/invite simulation in `src/client/MainMenuUI.ts` (`addMockFriend`, `simulateIncomingInvite`, orphaned `btn-menu-friends`) — either remove dead code or wire real room-code bookmarks/recent players
- [ ] Guard `player.facing` / `remotePlayer` mismatches and eliminate stale `as any` casts on `anim.fallOffsetPx` and `isInWater`
- [ ] Add automated check/lint script covering spawn safety, fence standability, NPC hit (no crash), and tool cooldowns

---

## Part 2 — Critical Bugs, Spawn Safety & Collision Polish `[P0]`

### 5. Pre-Spawn & Pre-Open Stuck-Check (Guarantee Player Is Never Immovable)

> **Current gap:** `findSafeSpawn()` (`src/v2/entities.ts:386`) ONLY checks `cell.waterLevel === 0 && cell.slope <= 1`. It does NOT check houses, trees, windmills, walls, fences, solid props, or whether the player can move out! `main.ts` also never verifies the player isn't trapped right before opening the world or after multiplayer `worldSync` / `placeBlock` updates.

Build a single reusable `validateAndResolveSpawn(world, targetX, targetY)`:

- [ ] **Tile checks:**
  - Column top block exists (`topZ >= 0`) and `BLOCK_DEFS[top].walkableTop === true`
  - Not in deep water / ocean / waterfall (and not on hazardous tiles)
  - Not inside any solid prop footprint (house, windmill, tree trunk, well, smithy, grave, statue, boulder, crystal, crate, barrel, anvil)
  - Matches `detector.isWalkable(tx + 0.5, ty + 0.5)` cleanly
- [ ] **Escape / Flood-Fill (BFS) Reachability Check:**
  - Verify the candidate tile can reach at least `MIN_CONNECTED_TILES` (e.g., 16–25) walkable tiles via `world.canTraverse` (accounting for 1-step jumps, ladders, bridges) so the player can NEVER spawn inside a fenced yard, 1-tile cliff pillar, closed courtyard, or deep pit
  - Verify at least 2 adjacent cardinal exits exist (no 1-tile dead pinch)
- [ ] **Pre-Open World Gate (`enterGameView()` in `src/v2/main.ts`):**
  - Before hiding the loading/menu overlay and setting `gameStarted = true`:
    1. Ensure chunks around spawn are fully generated (terrain + structures + props + `playerEdits`)
    2. Run `validateAndResolveSpawn` on current player coordinates
    3. If invalid or stuck, relocate to nearest valid escapable tile (spiral search radius up to 48 tiles, preferring village plaza/road)
    4. Last-resort fallback (e.g., corrupted/all-water seed): build a safe 3×3 wooden platform/dock at sea level + log warning so game never softlocks
    5. Re-sync camera position, `visualZ`, and `verticalVel = 0` immediately
- [ ] **Run the same safety check on ALL transitions:**
  - Initial single-player boot (new world + loaded save)
  - Multiplayer `onJoined` after regenerating from Host seed
  - Multiplayer `worldSync` AFTER applying Host `playerEdits` (another player may have built a wall right on `(18, 12)`!)
  - Authoritative `placeBlock` rollback / block placed on player tile
  - Respawn after death (bed may be walled off or destroyed!)
  - Teleport / unstuck button in Pause Menu ("Unstuck to Village Plaza")
  - Returning from caves/interiors
- [ ] **Runtime Self-Stuck Watchdog (passive safety net):**
  - If player holds movement input for > 1.0s while position delta < 0.05 and current tile fails `isWalkable` (e.g., trapped inside newly spawned prop or block), smoothly nudge to nearest valid adjacent tile
- [ ] **Spawn Safety for NPCs, Animals & Enemies:**
  - Apply walkability + non-prop-overlap + enclosure checks when spawning NPCs, wildlife herds, and night monsters (no cows inside house walls, no goblins trapped in rock columns, no villagers stuck on 1-tile islets)
  - Note: keep farm animals intentionally spawned inside farm pens if the pen has ≥ 4 walkable tiles, while still rejecting solid prop overlaps

### 6. Correct 2.5D Layering, Depth Sorting & Occlusion (`src/v2/renderer.ts`)

> **Current bugs in `render()`:**
> - `PASS 1` draws ALL terrain (including tall cliffs on row `y+1`) BEFORE `PASS 1b` draws any props/entities — so a tall cliff in front of the player (like `marker_occluded_behind_cliff` in `testHeightsMode`) NEVER occludes them!
> - Within the same integer row `y`, `PASS 1b` renders in fixed type order (`props → animals → npcs → enemies → remotePlayers → localPlayer`) instead of sorting by exact sub-tile foot Y (`y`) and elevation (`z`).
> - Tree canopies fade with `globalAlpha = 0.45` only for local player (not remote players/NPCs), and fade the whole trunk too.
> - Ground VFX/dust/shadows behind walls/cliffs can bleed over foreground objects.

Fix with a unified **Painter's Queue / Interleaved Row Renderer**:

- [ ] **Interleave terrain rows and entities/props by row `y` (back to front):**
  - For each row `y` from `minY` to `maxY`:
    1. Draw row `y` terrain top faces + exposed south/east/west faces (skip/clip only where higher columns in `y+1` properly cover them!)
    2. Collect all drawables anchored on row `y` (props, furniture, dropped items, players, remote players, NPCs, animals, enemies, ground VFX, projectile arcs) into one array
    3. Sort by exact continuous `(baselineY, z, x, tieBreakId)` — e.g., tree foot Y = `prop.y + 0.5` (or trunk contact point), entity foot Y = `entity.position.y`, multi-tile house foot Y = front wall base
    4. Draw them in exact sorted order
- [ ] **Proper Z-level Cliff & Wall Occlusion:**
  - Standing behind a Z=8 cliff at Z=1 properly hides the lower body/whole character behind the cliff face (with optional subtle silhouette outline when local player is fully occluded, like *Diablo*/*Hades*/*Terraria*!)
  - Verify against `testHeightsMode` (`marker_occluded_behind_cliff`)
- [ ] **Separate Multi-Layer Props (Canopy vs Trunk, Roof vs Interior):**
  - Split trees into trunk (collides + always opaque) and canopy (sways + fades smoothly ONLY when a player/important entity walks behind it)
  - Split buildings into floor/interior props/back walls/front walls/roof so entering or walking right behind a building never looks broken
- [ ] **Shadow, Water & Floating Layer Accuracy:**
  - Ground shadows render right below entities on the ground surface (`groundZ`) before entities above them; shrink/fade shadow with air height
  - Water surface vs submerged entities: draw lower half translucent with animated water ripple ring around wading legs/feet
  - Flying birds, clouds, floating damage numbers, speech bubbles, emotes, and nametags render cleanly in an above-world overlay pass (or behind very tall cliff rims when appropriate)
  - Check `remotePlayers` row bucketing uses `rp.entity.position.y` consistently with its draw position (currently checks `rp.y`)
- [ ] **Sub-pixel & Seam Fixes:**
  - Snap final canvas sprite coordinates consistently to avoid pixel shimmer
  - Fix edge clipping between adjacent blocks at different zoom levels (`0.45` to `2.6`)

### 7. Make the Top of Fences Standable (+ Audit All `walkableTop` Blocks)

> **Current state:** `fence` in `src/v2/blocks.ts:299` has `walkableTop: false`, `supportsAbove: false`, `solid: true`, and `WorldV2.canTraverse` blocks stepping onto any non-`walkableTop` block.

Design for ***Minecraft*-style Standable Fences**:

- [ ] Add explicit surface height offset property to `BlockDef` (e.g., `walkableTop: boolean`, `topHeightOffset?: number`, `requireJumpToEnter?: boolean`) OR support fence as a walkable elevated surface (`topHeightOffset: 0.75` or `1.0`)
- [ ] **Walking vs Jumping Behavior:**
  - Ground-level walking CANNOT walk blindly *through* a fence (so fences still contain livestock, keep goblins/skeletons out, and act as real barriers!)
  - Pressing **Jump (`Space`)** near a fence lets the player vault/land **right on top of the fence post/rail** and stand stably there
  - While standing on a fence: player can walk along connected fence runs, shoot/swing/build from the perch, and step/jump down cleanly onto adjacent ground (never snagging or oscillating between Z levels!)
  - Animals & basic enemies treat fences as impassable walls (unless a special jumper enemy is added later)
- [ ] **Fence Visual & Layering Alignment:**
  - Player shadow renders on the fence rail/post directly beneath feet (not awkwardly on the grass beside it)
  - Verify player standing on south-facing fence isn't drawn behind the rail they're standing on
  - Auto-connect corners, T-junctions, end posts, and add a **Fence Gate** block (`fence_gate_closed` / `fence_gate_open`) that players can toggle with `E` / right-click while animals stay inside!
- [ ] **Audit ALL Other Block Types for Standability Consistency:**
  - `fence`: jump-to-stand top, blocks ground mobs
  - `stone_wall` / `wood_wall` / `plaster_wall` / `brick_wall` / `window_wall`: decide whether top is standable via jumping/ladders (great for castles and battlements!) — currently `walkableTop: false`
  - `roof_tile`: consider making roofs standable when climbing/jumping (gives awesome vertical exploration + rooftop defense!)
  - `table`, `chair`, `bed`, `chest`, `workbench`: allow standing on top of `table`/`chest`/`workbench` via jump, sitting on `chair`, sleeping on `bed` (`E` to rest/skip night/set spawn)
  - `cliff_ladder` / stairs: smooth continuous climbing up/down 2+ Z cliffs without snapping or getting ejected mid-climb
  - `bridge` & `pier`: verify smooth transition from bank to deck at any Z
  - Add diagonal corner-clipping prevention so players cannot squeeze diagonally between two touching fences or walls

### 8. Throttling & Polish on Tool Use Animations

> **Current gaps:**
> - `toolCooldown` in `src/v2/main.ts` only gates left-click on canvas (`0.38s` / `0.55s` rod). Keyboard actions (`R` roll, `E` doing, `Space` jump) have NO cooldown or network rate limit!
> - Hit/block-break executes immediately on frame 0 instead of syncing with the tool swing's visual impact frame (feels disconnected).
> - Holding left mouse button does NOT continuously chop/mine/swing cleanly.
> - Host does NOT rate-limit incoming `playerAction` / `attackAt` / `playerAnim` messages from Guests (allows animation spam & rapid-fire attack exploits!).

Complete Tool Animation & Throttling System:

- [ ] **Per-Tool Data Table (`TOOL_DEFS`):**
  - Define `cooldown`, `windupTime` (when impact triggers), `recoveryTime`, `staminaCost`, `range`, `damage`, `canHoldRepeat`, `animName`, `sfx`
  - Example feel tuning:
    - **Sword:** snappy `~0.34s` swing, 3-hit combo rhythm, lunge step
    - **Axe:** weighty `~0.48s` chop, hit-stop on tree impact
    - **Pickaxe:** `~0.42s` swing, faster with upgraded tier (`wood → stone → iron → gold`)
    - **Shovel:** `~0.40s` dig, dirt particle burst on impact frame
    - **Watering Can:** `~0.45s` pour, splash arc on watered tiles
    - **Fishing Rod:** cast → wait → bite window → reel (prevent spam reset)
    - **Hammer/Build:** `~0.18s` snappy place with click-and-drag line building!
- [ ] **Input Buffering & Hold-to-Use:**
  - Pressing click during the last `~100ms` of cooldown buffers the next swing
  - Holding left-click smoothly repeats mining/chopping/building at exact cooldown cadence with zero double-triggers or clipped animations
- [ ] **Unified Action Lockout:**
  - Single action state machine so Roll (`R`), Jump (`Space`), Guard, Interact (`E`), and Tool Swing don't spam-override each other or break animation frames
  - Dedicated cooldowns for Roll (`~0.7s` + stamina + brief i-frames!), Jump landing recovery, and Interact (`E`, `~0.25s`)
- [ ] **Impact-Frame Sync & Game Feel:**
  - Trigger block damage, tree shake/cut, melee hit, and SFX at the exact active frame of the swing (`windupTime`), NOT before the arm moves
  - Add brief hit-stop (`30–50ms`), directional knockback, micro screen shake on heavy hits/tree fall, and mining crack overlay on multi-hit blocks!
- [ ] **Network & Host-Side Rate Limiting:**
  - Client only sends `playerAnim` when an action actually starts (not every frame or ignored click)
  - Host validates cooldown per `peerId` for `attackAt`, `placeBlock`, `removeBlock`, `playerAnim` (prevents griefing/spam/rapid-fire cheats)
  - Remote player animations lock to full clip duration with clean fade back to `IDLE`/`WALK`

---

## Part 3 — Buildings, NPCs, Trees & Animals `[P1–P2]`

### 9. Buildings & Architecture (`src/v2/buildings.ts`, `src/v2/houses.ts`)

- [ ] **Enterable Procedural Houses & Interior Cutaway:**
  - Let players actually walk inside village cottages, smithies, and custom-built houses instead of treating them as solid exterior sprites!
  - Smooth roof/front-wall cutaway (fade out or hide roof layer) when the local player steps through a door or stands inside a walled room
  - Place real interior props inside village buildings: beds, tables, chairs, bookshelves, chests, rugs, lanterns, fireplaces
- [ ] **Functional Interactive Doors & Windows:**
  - Press `E` or right-click to toggle `door_closed` ↔ `door_open` (with creak SFX and multiplayer sync)
  - Add **auto-close** toggle or NPC door handling (villagers open doors to enter/exit cottages at dusk/dawn and close them behind!)
  - Fence gates toggle open/closed the same way
  - Window walls transmit warm interior lantern light outside at night!
- [ ] **Better Building Ergonomics (*Minecraft* / *Terraria* Inspired):**
  - Show **ghost preview** of actual sprite/auto-connected wall/fence/roof plus red/green validity tint & distance range indicator
  - **Reach limit** check (can't place/mine blocks 30 tiles away across map)
  - **Rotation / variant cycling** (`Q` or `R` in build mode) for stairs, chairs, beds, doors, roofs, and directional blocks
  - **Copy-block / Eyedropper** (middle-click in build mode, like *Minecraft*)
  - **Click-and-drag** placement for floors, walls, roads, fences, and bridges
  - **Multi-block Blueprints / Templates** (starter hut, pen, bridge span, watchtower) you can stamp if you have materials
  - **Repair & structural polish:** smooth roof overhangs, corner pillars, chimneys with animated smoke, and **valid room detection** (enclosed walls + roof + door + light source = safe house that blocks monster spawns and counts for villager housing / player respawn!)
- [ ] **Functional Placed Stations:**
  - `bed`: press `E` to set spawn point; sleep at night (in multiplayer, sleep when all players are in bed, *Minecraft*-style, with sleeping vote HUD!)
  - `chest`: opens `modal-chest`, stores 16 stacks, syncs in multiplayer
  - `workbench`: unlocks tier-2+ crafting recipes when nearby
  - `furnace` / `campfire`: smelt ore → ingots, cook raw meat/fish/potatoes
  - `lantern` / `torch`: placeable light sources that emit warm pools at night
  - `bookshelf`: decor + minor enchant/blueprint unlock near workbench
  - `signpost`: player-writable labels for villages, bases, and directions

### 10. NPCs & Living Villages (`src/v2/entities.ts`, `src/lifeforms/NPC.ts`)

- [ ] **Richer Animations & Visual Clarity:**
  - Distinct role outfits/hats/tools (farmer straw hat & watering can, blacksmith hammer & apron, guard shield & helmet/sword, merchant bag, fisher rod, builder axe/hammer, child smaller scale & faster skip)
  - Working animations synced to actual nearby stations (forge hammering sparks, farmer watering crops with water glint, fisher casting into water with bobber, builder hammering fences/houses)
  - Smooth sleep animation inside cottage beds with floating `Zzz`, plus mood/speech icons using existing `/assets/ui/expression_*.png` (`alerted`, `attack`, `chat`, `confused`, `love`, `stress`, `working`)
  - Show subtle nameplate + role tag on hover/proximity + HP bar when hurt
- [ ] **Real Dialogue, Trading & Economy (`modal-dialogue`):**
  - Clicking / pressing `E` near NPC opens dialogue tailored to role, time of day, weather, and relationship level
  - **Merchant / Blacksmith / Farmer Barter:** sell surplus crops/fish/ore for coins/emeralds; buy seeds, rare blueprints, lanterns, tool upgrades, food, and furniture (*Minecraft* villager trading vibe!)
  - **Guide NPC:** interactive onboarding hints, controls recap, biome compass pointers, and pointers to nearby villages/ruins/dungeons
- [ ] **Dynamic 24-Hour Schedules & Weather Reactions:**
  - Villagers take cover under roofs/in houses during `rain` / `storm` (with umbrella or hurried sprint + `stress` emote!)
  - Gather around village campfire in the evening before bedtime to chat and socialize (display `chat` / `love` bubbles between pairs)
  - Guards patrol perimeter gates, carry warm torches at night, blow an alert on spotting monsters, and escort/defend villagers
  - Forgiveness/reputation system: hitting a villager once gives warning; repeated attacks lower village reputation (guards turn hostile & merchants raise prices — decays over time or via gifts/quests!)
- [ ] **Pathfinding & Stuck Recovery:**
  - Lightweight A* pathfinding around walls, fences, houses, rivers, and cliffs (using bridges & doors!) instead of naive straight-line steering
  - Detect stuck NPCs (> 2s blocked) → recompute path or step aside
  - Villager respawning/hiring: allow building a valid house to attract a new villager (like *Terraria*!)

### 11. Trees, Flora & Environmental Animations (`src/v2/renderer.ts`, `src/v2/buildings.ts`)

- [ ] **Separate Canopy Sway from Trunk Base:**
  - Current bug: `windSway` shifts the **entire tree sprite including its trunk** horizontally (`drawX + windSway`), making trees slide on dirt!
  - Fix: pin trunk firmly to ground; sway only the upper canopy slice or skew top via horizontal shear (`ctx.transform`) anchored at base
  - Scale sway speed & intensity by weather (`clear` gentle breeze → `overcast` brisk → `rain`/`storm` dramatic gusts!)
- [ ] **Chop, Shake, Fall & Regrowth Animation:**
  - Each axe hit shakes the canopy, plays wood thud SFX, drops flying leaf chips, and shows subtle trunk damage progress (3–4 chops to fell!)
  - On final chop: **timber fall animation** (tilt & drop sideways with dust cloud + wood logs & **sapling/acorn** pickups popping out!)
  - Leave a **chopped stump** (`stump` prop) that can be dug up with shovel for extra wood/sapling or slowly regrows
  - Players can **plant saplings** that grow over game-days: `seed → sapling → young tree → mature tree` (renewable forestry!)
- [ ] **Rich Flora Life & Biome Details:**
  - Falling ambient leaves in `autumn_forest`, drifting pollen/dandelion fluffs in `lush_meadow`, fireflies at dusk/night in meadows/swamps, glittering spores/crystals in `crystal_grove`, blowing sand wisps in `desert_badlands`, subtle snow flurries on high `mountain_ridge`
  - Grass tufts & wildflowers gently bend when players/animals brush past
  - Re-use existing animated red/blue glowing mushrooms (`mush_*_strip`) to emit soft pulsing light in swamps, forests, and underground caves!
  - Fix `playerBehindTree` so canopy turns translucent smoothly for ALL players (local + remote) and optionally shows trunk firmly behind/front

### 12. Animals, Wildlife & Ecosystem (`src/v2/entities.ts`, `src/lifeforms/Animal.ts`)

- [ ] **Richer Animations & Behaviors:**
  - Smooth facing flip, squash-and-stretch hop, grazing head-dip, idle blinking (`spr_deco_blinking_strip12.png` already on disk!), sleeping curled up at night, fleeing burst when startled, swimming ripples for ducks
  - Herding & follow behavior: animals follow the player when holding their favorite food (wheat → cow/sheep, carrot → pig/rabbit, seeds → chicken), just like ***Minecraft***!
- [ ] **Petting, Feeding, Taming & Products (Use existing `egg.png`, `milk.png`!):**
  - Daily pet (`E`) raises happiness → spawns hearts → boosts product rate
  - Feed favorite food to heal, breed two happy adults → spawns cute smaller **baby animal** that grows into an adult over time!
  - Periodic renewable drops: chickens lay `egg`, cows yield `milk` with bucket, sheep grow wool and can be **sheared** (woolen rugs/beds!)
  - Tameable **pet companion** (wolf/dog or duck/rabbit) that follows you, warns of nearby monsters, and helps defend you
- [ ] **Biome Ecology & Wildlife Variety:**
  - Ensure every biome feels alive: ducks on ponds/rivers, frogs/fireflies in swamps, rabbits & deer darting in meadows/forests, goats/wolves on mountain ridges, fish silhouettes swimming visibly under water surface (dart away if you run onto the bank, swarm near bobber!)
  - Proper animal loot drops when hunted (raw meat, leather, feathers, bones from skeletons) instead of auto-healing instantly on kill
- [ ] **Animal Containment & Shelter:**
  - Animals stay cleanly inside player-built fenced pens (never glitching through fence corners when chunks load/unload!)
  - Animals seek cover or huddle together during storms and sleep at night

---

## Part 4 — Things to Do, Crafting & Progression `[P1–P4]`

### 13. Inventory & Crafting System (`modal-inventory` + new `src/v2/inventory.ts`)

- [ ] **Data Model & UI:**
  - 20-slot bag + 8-slot hotbar + optional armor/accessory slots (helmet, tunic, boots, shield/trinket)
  - Stackable items (e.g., max 64 for blocks/mats, 16 for food, 1 for tools)
  - Drag-and-drop, shift-click quick-transfer, right-click split stack, drop item onto ground (`Q` or drag outside), sort button, item tooltip
  - Hotbar binds directly to tools, weapons, food, torches, seeds, blocks
- [ ] ***Minecraft*-Style Progression Tiers:**
  - **Tier 0 (Hand/Wood):** craft Workbench, Wood Axe/Pick/Sword/Shovel, Campfire
  - **Tier 1 (Stone):** mine Stone & Coal → Stone tools, Furnace, Chest, Torches
  - **Tier 2 (Iron):** smelt Iron Ore → Iron tools, Shield, Armor, Lantern, Bucket, Shears, Anvil, Better Doors/Bridges
  - **Tier 3 (Gold / Crystal):** smelt Gold Ore + Crystal Grove shards → Enchanted/fast tools, high-tier armor, healing potions, Magic Staff/Lantern
- [ ] **Station-Gated Recipes & Crafting UX:**
  - Hand-craft basics anywhere; advanced recipes unlock near `workbench`, smelting/cooking via `furnace`/`campfire`, textiles via loom/workbench
  - Filter tabs (All / Tools / Build / Farm / Food / Decor / Gear) + search
  - Craft ×1 / ×5 / Max buttons + highlight craftable vs missing ingredients
  - **Tool Durability** (subtle bar on icon) + repair at Anvil (or toggle off in Cozy/Relaxed mode)

### 14. Farming, Fishing & Cooking (Make Existing 11 Crop Sets Shine!)

> Already in `public/assets/crops/`: **11 complete 6-stage crop sets** (`wheat`, `carrot`, `potato`, `pumpkin`, `cabbage`, `cauliflower`, `kale`, `parsnip`, `radish`, `beetroot`, `sunflower` `00`–`05`) + `soil_00/01/03/04`, `seeds_generic`, `egg`, `milk`, `fish`, `crate_base/top`!

- [ ] **Real Farming Loop:**
  - Shovel/Hoe → `tilled_soil` (`soil_00`/`soil_01`)
  - Plant seed bag → stage `00`
  - Watering can (or natural **rain/storm**!) → darkened wet soil (`soil_03`/`soil_04`), enables daily growth ticks `00 → 05`
  - Harvest mature stage `05` → crop + 1–2 seeds (regrows or replant)
  - Scarecrow prop prevents occasional wild rabbits/birds nibbling crops
  - Optional **composter / sprinkler** craftable later for cozy automation
- [ ] **Fishing Minigame & Loot Table:**
  - Upgrade `rod` state machine in `entities.ts`: visible cast line & floating bobber on water, splash ripple + `!` alert + ding on bite
  - Timing reel-in (or simple *Stardew*-inspired tension bar) catches common fish, biome-specific rare fish (river trout, swamp catfish, ocean tuna, crystal koi), junk boots, or **sunken treasure chests**!
  - Rain increases bite rate!
- [ ] **Cooking & Food Buffs:**
  - Campfire/Kitchen recipes combining crops + eggs + milk + fish + meat: e.g., Bread, Roasted Potato, Pumpkin Soup, Carrot Stew, Fish Fry, Berry Pie, Sunflower Tea
  - Distinct buffs: HP heal, Hunger fill, Stamina regen boost, Speed boost, Mining haste, Warmth/Night-vision glow

### 15. Exploration, Underground Caves, Combat & Quests

- [ ] **Enterable Underground Cave Layer (Real Mining Depth!):**
  - Currently caves exist in 3D noise + `showUnderground` debug view, and `cave_entrance` block exists, but players can't descend into caves!
  - Let players enter `cave_entrance` / ladders down into dark underground caverns rich with coal, iron, gold, crystal veins, underground lakes, glowing mushrooms, dungeon chests, and subterranean monsters
  - Place **torches/lanterns** to light caves (dynamic lighting already works via `lightCanvas`!)
- [ ] **Landmarks & World Events:**
  - Procedural ruins, abandoned watchtowers, treasure shrines, bandit camps, ancient monoliths in `crystal_grove`, swamp witch huts, desert oases with buried chests
  - Discoverable map pins & fog-of-war on an expandable world map (`M` / `Tab`)
  - **Rideable Coracle Boat!** (`spr_deco_coracle_strip4.png` already on disk!) Craft/board a coracle at docks/beaches to row across rivers & oceans, fish from the boat, and explore distant realm islands
- [ ] **Combat Depth & Boss / Wave Events:**
  - Fix & animate `slime` (bouncing gelatin, splits on kill?) and `wolf` (fast night pack hunter), plus biome variants (swamp zombie/slime, skeleton archer with dodgeable bone arrow, desert scorpion/mummy)
  - Shield **perfect parry** window (right-click right before hit stuns attacker + sparks!)
  - **Optional Blood Moon / Storm Raid** event warning before dusk where enemies try to breach the village — defend villagers with guards for rare loot drops & celebration hearts!
  - First mini-boss / boss monument (e.g., Goblin King or Crystal Golem summoned at an ancient shrine) to give players an exciting milestone goal
- [ ] **Quests, Journal & Achievements (`compact-objectives-panel`):**
  - Starter onboarding chain (`Chop a tree → Craft workbench → Build a shelter with bed → Plant & harvest a crop → Catch a fish → Survive Night 1 → Visit another Realm Village!`)
  - Daily village bulletin board quests (deliver crops, clear monsters, fix bridge, bring iron ore) for coins, rare seeds, and blueprints
  - World stats/diary screen (using existing `public/assets/diary/` art!)

---

## Part 5 — Player-to-Player Interaction & Multiplayer `[P2–P3]`

### 16. Player-to-Player Interaction (`src/client/NetworkClient.ts`, `src/v2/main.ts`)

> Currently remote players only mirror position/facing/anim and block edits. Add real social and cooperative interactions:

- [ ] **In-Game Text Chat & Floating Speech Bubbles:**
  - Press `Enter` or `/` to type; messages appear in a compact fade-out chat log AND briefly as pixel speech bubbles above the speaker's head
  - Support `/help`, `/time`, `/unstuck`, `/tp <name>` (host-only), `/pvp`
- [ ] **Emote Wheel & Reactions (`T` or radial menu):**
  - Wave, Heart, Thumbs Up, Alert, Laugh, Confused, Sit/Sleep — using existing `/assets/ui/expression_*.png` icons synced over WebRTC!
- [ ] **Player Nameplates, Health Bars & Direction Pointers:**
  - Crisp floating nameplate above remote players (customize name & hair/outfit color in lobby or mirror!)
  - Off-screen edge indicator arrows showing distance & direction to teammates so friends don't get lost in the huge realm
  - World map pins for all connected players + ping marker (`Alt+Click` or middle-click pings a tile with chime + pulsing beacon!)
- [ ] **Trading, Gifting & Dropped Item Sharing:**
  - Walk up to another player + `E` → radial/context menu: **Trade**, **Give Held Item**, **Wave**, **Inspect**, **Revive** (if downed)
  - Dropping items (`Q`) spawns a real synced ground pickup any player can pick up; direct two-panel Trade modal confirms both sides before swap
- [ ] **PvP Toggle & Friendly-Fire Rules:**
  - Room setting: **Co-op (No PvP, default)** vs **Friendly Spar** vs **Full PvP**
  - Currently `damageNearbyEnemies` never checks remote players — wire proper Host-validated player-vs-player hits, knockback, shield blocks, and death/kill-feed messages when PvP is enabled
- [ ] **Downed / Revive Mechanic (Co-op Feel):**
  - In multiplayer, reaching 0 HP puts a player in a **Downed** state for 15–20s; teammates can run up and hold `E` to **Revive** them with a radial progress ring (prevents frustrating full-respawn trips!)
- [ ] **Shared Containers, Beds & Co-op Permissions:**
  - Synced chests with lock/owner check so two players opening the same chest can't dupe or overwrite items (Host-authoritative chest slots!)
  - Multiplayer bed voting: *"1/2 players sleeping — click/press E to sleep"* smoothly advances to dawn
  - Optional simple **Land Claim / Build Protection** sign/flag so hosts can control who can edit builds in public rooms (plus Host kick/ban)

### 17. Multiplayer Reliability & Edge-Case Hardening

- [ ] **Spawn Safety on Join & Reconnect:** run `validateAndResolveSpawn()` after `worldSync` finishes applying `playerEdits`
- [ ] **Host Migration Verification:** when a Host drops and a new Host is elected, preserve `playerEdits`, active chests, crops, NPC HP/positions, time, weather, and downed/enemy states without snapping or duplication
- [ ] **Delta Compression / Interest Management:** send only entities within active radius / dirty diffs instead of full arrays at 15Hz as worlds grow
- [ ] **Sync Missing World State:** sync chopped/regrown trees & stumps (currently `removeProp` only removes from loaded chunk in memory — late joiners see already-chopped trees again! Persist prop removals in a `removedProps` delta set like `playerEdits`!)
- [ ] **Sync Missing Gameplay States:** sync door open/close, fence gates, crop stages/moisture, dropped items, campfires/torches, fishing bobber, NPC dialogue/trade locks, and player equipped tool/armor visuals
- [ ] **Connection UX:** clear connecting/NAT relay status, retry button, host-left banner, real copy-invite-link URL (`?join=ABCDE`) that jumps straight into the friend's room!
- [ ] **Character Customization:** let players pick name, hairstyle, shirt/hair tint before spawning (stored in `localStorage` + synced in `PlayerProfile`)

---

## Part 6 — Polish, UX, Performance & QA `[P2–P4]`

### 18. Visual Polish, Lighting & UI/UX

- [ ] **Cozy Pixel-Art UI Refresh:** leverage unused `public/assets/cozy_ui/` and `public/assets/diary/` frames for consistent wooden/parchment theme across HUD, inventory, build menu, dialogue, pause, and main menu
- [ ] **Diegetic Feedback:** floating damage numbers (white normal, yellow crit, green heal), XP/item pickup toasts (`+3 Wood`), subtle tool hover highlight, fishing `!` bubble, low-HP vignette, cold/night shiver tint
- [ ] **Mobile / Touch Support (`btn-toggle-mobile-controls`):** virtual D-pad/joystick, jump/action/interact buttons, tap-to-use on canvas
- [ ] **Accessibility & Settings Menu:** keybind remapping, UI scale, camera shake toggle, screen flash toggle (for lightning!), pixel-snap toggle, difficulty preset (Cozy / Survival / Hardcore), FPS/ping display
- [ ] **Main Menu Polish:** real world list ("Continue", "New World with Seed", "Join Room"), delete/export saves, credits, and smooth zoom-in transition from the live background village right into player control!

### 19. Performance & Stability

- [ ] **Spatial Prop Indexing:** currently `renderer.ts` iterates ALL `world.props.values()` every frame (`for (const prop of world.props.values())`) — index props by chunk key `(cx, cy)` so exploring far doesn't degrade FPS!
- [ ] **Chunk Unloading / Memory Cap:** evict distant unmodified chunks from RAM while keeping `playerEdits` and `removedProps` deltas intact
- [ ] **Offscreen Terrain Chunk Caching:** bake static flat ground tiles per chunk onto offscreen canvases and only re-bake dirty chunks (massive FPS boost on laptops and mobile browsers!)
- [ ] **Fixed-Timestep Simulation:** decouple physics/AI ticks from variable frame rates so jumping/collisions behave identically at 30Hz, 60Hz, 144Hz
- [ ] **Error Handling & Graceful Fallbacks:** WebRTC offline fallback, save corruption recovery, asset preload progress/retry, zero unhandled rejections

### 20. Automated Testing & Verification Checklist

Expand `scripts/` Puppeteer tests and add fast headless unit tests for `src/v2/`:

- [ ] **Spawn Safety Test:** test 50+ random seeds; assert player always spawns walkable, prop-free, with ≥ 20 BFS-reachable tiles; also test spawning when `(18, 12)` is intentionally walled off, flooded, or covered by a house
- [ ] **Fence Standability Test:** assert ground walk is blocked by fence, jumping lands on fence top, walking along connected fences succeeds, and animals stay penned in
- [ ] **Layering / Occlusion Test:** capture `testHeightsMode` screenshots verifying `marker_occluded_behind_cliff` is hidden behind the Z=8 cliff and same-row sub-tile Y sorting puts front entities over rear props
- [ ] **Tool Throttle & Crash Test:** spam clicks + keys + hit NPCs (verifies `entities.ts:1464` fix), verify cooldowns & no duplicate animations
- [ ] **Two-Tab Multiplayer Test:** verify `?join=` link, late-join sync of `playerEdits` + `removedProps` + doors + crops + time/weather, chat, emotes, trade/drop, simultaneous block conflict resolution, PvP toggle, and host migration
- [ ] **End-to-End Playtest:** survive 1 full in-game day (`spawn → chop → craft workbench → mine → plant/water/harvest → fish → enter house → survive night against goblins/skeletons → sleep in bed → save → reload`)

---

## Suggested Execution Order (Phased Milestones)

### Milestone A — Rock-Solid Foundation (Playable & Bug-Free)
1. Fix `entities.ts:1464` NPC hit crash & remove dead mocks / `undefined as any`
2. Implement `validateAndResolveSpawn()` + pre-open gate + unstuck button
3. Fix interleaved 2.5D layering, exact sub-tile Y-sort, & cliff occlusion
4. Make top of fences standable (jump-to-perch) + fence gate + block audit
5. Unify tool animation cooldowns, impact-frame sync, hold-to-use, host limits

### Milestone B — Feel, Sound & Core Loop (Fun in Single Player)
6. Hook up `GameAudio` SFX + ambience + volume sliders
7. Build real Inventory + Stackable Items + World Drops + Survival Economy
8. Wire Crafting (`workbench`, `furnace`, tool tiers `wood → stone → iron → gold`)
9. Wire Save/Load (`localStorage` + JSON) + `removedProps` delta + Death/Bed Respawn
10. Wire `modal-dialogue` (NPC trading), `modal-chest`, & `compact-objectives-panel`

### Milestone C — Living World & Things to Do
11. Full 11-crop Farming loop (watered soil, rain growth, harvest, seeds)
12. Upgraded Fishing minigame + Cooking recipes & buffs
13. Enterable houses (roof cutaway, interiors, functional doors/beds/lights)
14. Tree canopy-only sway, chop shake/fall animation, stumps & sapling regrowth
15. Animal grazing/blinking/following/breeding + egg/milk/wool drops + pets
16. NPC role outfits, pathfinding, rain reactions, campfire socializing, quests

### Milestone D — Social Multiplayer & World Depth
17. Chat + speech bubbles, emotes, nameplates, teammate pointers, map pings
18. Trading/gifting, shared chests, multiplayer bed sleep vote, downed/revive
19. PvP toggle, `?join=` invite URLs, host migration hardening, char creator
20. Enterable Underground Caves, rideable Coracle boats, ruins/landmarks, boss raid event, spatial prop indexing, chunk caching & full automated test suite
