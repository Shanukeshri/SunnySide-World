# 🌻 SunnySide World

Welcome to **SunnySide World** — a cozy, pixel-art 2.5D survival sandbox where you can build a homestead, hang out with surprisingly busy villagers, survive the night, and invite your friends over with zero game servers to set up.

Think *Minecraft* vibes meets a sunny little village that gets noticeably less sunny once the sun goes down.

---

## ✨ What Can You Do?

### 🗺️ Explore a Layered 2.5D World
- Roam across lush meadows, farmland plateaus, autumn forests, crystal groves, sandy beaches, and spooky swamp ruins.
- Climb cliffs with ladders, build bridges over rivers, and hop between elevation levels.
- Peek into cozy procedural villages complete with cottages, smithies, windmills, wells, campfires, and farm plots.

### 🌞 Day/Night & Dynamic Weather Cycles
- Watch the world shift from bright morning sunshine to golden sunsets and dark, moody nights.
- Light up the dark with campfires, torches, and lanterns that carve warm pools of light out of the night.
- Weather rolls through dynamically — clear skies, overcast afternoons, steady rain, and thunderstorms complete with lightning flashes.

### 🏘️ Living Villages (With Actual Schedules!)
- Villagers aren't just standing around looking pretty — farmers water and till crops, fishers cast lines by the water, blacksmiths hammer away, builders chop timber, and merchants mind their stalls.
- When night falls, regular villagers head back to their cottages and drift off to sleep (`Zzz`), while **Village Guards** stay awake on patrol to fight off incoming monsters.
- Be careful who you swing at: you can attack enemies, wildlife, villagers, and guards alike — though hitting a villager will quickly make the local guards very unhappy with you.

### ⚔️ Survive, Gather, Farm & Build
- **Tools for everything:** Chop trees with an axe, mine blocks with a pickaxe, till soil with a shovel, water crops, cast a fishing rod in water, swing a sword in combat, or raise your shield to block incoming hits.
- **Build anywhere:** Switch to your hammer, pick from walls, floors, doors, roofs, fences, bridges, and crops, and build your dream base block by block.
- **Wildlife & Night Threats:** Pet or hunt cows, sheep, pigs, chickens, ducks, rabbits, and deer — and watch out for goblins and skeletons that emerge when darkness or heavy storms roll in.

### 🤝 Instant Drop-In Multiplayer
- Click **Multiplayer → Host World**, grab your 5-letter room code, and share it with friends.
- No accounts, no dedicated servers, no port forwarding — just paste the code and jump straight into the same world together.

---

## ⚙️ Technical Architecture & Stack

SunnySide World runs **100% client-side in the browser** — from procedural world generation and 2.5D rendering to peer-to-peer multiplayer networking — with only static asset hosting needed.

### 🧰 Core Technologies
- **Language & Build:** TypeScript + **Vite** for bundling and development, with a lightweight **Node.js** HTTP static server (and `/health` endpoint) or static edge hosting (e.g., Cloudflare Workers).
- **Rendering:** Native **HTML5 Canvas 2D API** with pixel-art nearest-neighbor scaling (`imageSmoothingEnabled = false`) and a pre-packed master sprite atlas.
- **P2P Transport & Signaling:** **Trystero** (`trystero`) over encrypted **WebRTC DataChannels** (`RTCDataChannel`), using decentralized **Nostr** WebSocket relays (`wss://relay.damus.io`, `wss://nos.lol`, `wss://relay.nostr.band`, `wss://nostr.mom`, `wss://offchain.pub`) for SDP offer/answer and ICE candidate exchange.
- **NAT Traversal:** Public **STUN** servers (Google, Cloudflare, Twilio) paired with **TURN** relay servers (OpenRelay over UDP/TCP ports 80 and 443) so players behind different networks, mobile hotspots, or symmetric NATs can still establish peer connections.
- **Motion Smoothing:** **`@geckos.io/snapshot-interpolation`** for jitter-free entity and remote-player interpolation.

### 🏗️ General Architecture

At a high level, SunnySide World is structured around a decoupled, browser-native **Game Loop** that coordinates five core subsystems:

- **Input & HUD Layer:** Captures keyboard, mouse, and hotbar/build-palette interactions, throttles tool swings, and updates survival gauges (health, stamina, hunger), the day/night clock, and the live minimap.
- **World & Block State:** Maintains loaded 16×16 terrain chunks, elevation heightmaps, hydrology, and a 3D column map of placed blocks and player edits.
- **Entity & AI Simulation:** Drives player physics (movement, jumping, Z-level gravity, collision), 24-hour villager schedules, animal flocking, combat, and night/storm enemy spawning.
- **2.5D Renderer & Audio:** Draws the Y-sorted world, composited sprites, offscreen night lighting, and weather effects on an HTML5 Canvas while triggering procedural/sampled sound effects.
- **Multiplayer Transport & Sync:** Bridges local actions and remote peers over WebRTC, synchronizing player movement, block edits, entities, time, and weather without a central game server.

In single-player mode, the browser runs the entire loop locally. In multiplayer mode, the **Host** browser runs the authoritative world/AI simulation and broadcasts state updates, while **Guest** browsers run local movement prediction, render interpolated remote entities, and send gameplay intents (like block placements and attacks) to the Host.

### 🔄 How the Systems Interact

1. **Deterministic Seeded World & Voxel Column Engine**
   - When a Host starts a room, a random 8-digit world seed is generated and published to a synchronized `worldMeta` shared state.
   - Instead of transferring terrain over the network, every peer independently generates identical **16×16 terrain chunks** from that seed (elevation heightmaps, river/pond hydrology, biome transitions, procedural houses, and props).
   - Each `(x, y)` column stores a vertical stack of blocks (Z levels `0` to `36`) along with a `playerEdits` delta map tracking every block placed or removed by players.

2. **2.5D Depth-Sorted Renderer & Dynamic Lighting Pipeline**
   - Every frame, the Canvas 2D renderer walks visible tiles in strict back-to-front `(y, x)` order: drawing base terrain faces, vertical cliff walls, auto-tiled roads/walls, props, and Y-sorted entities.
   - **Layered Character Compositing:** Human characters (players and NPCs) are composited dynamically from separate base-body, hairstyle, and tool/weapon sprite strips (or role-specific composite work strips), while animals have baked shadow puddles stripped into a clean ground-anchored shadow.
   - **Offscreen Atmosphere & Light Masking:** At dusk, night, or during storms, an offscreen secondary 2D canvas fills with ambient darkness/tint and uses `destination-out` radial gradients to punch out warm light pools around players, campfires, torches, and lanterns, followed by weather particles (diagonal rain streaks and lightning flashes).

3. **Zero-Backend WebRTC Multiplayer & Host Migration**
   - **Room Discovery:** Both Host and Guest join a Trystero room keyed by the 5-letter invite code over Nostr WebSocket relays. Once WebRTC DataChannels open, `worldMeta` delivers the world seed and `hostPeerId`.
   - **Catch-Up Sync:** As soon as the Guest regenerates the world from the shared seed, it sends a `requestWorldSync` action; the Host replies with the `playerEdits` delta log, current `gameMinutes`, `weather`, and an immediate `syncEntities` snapshot so late joiners see every player-built structure, villager, and creature right away.
   - **Automatic Host Election:** If the Host disconnects, remaining peers deterministically elect the lowest sorted `peerId` as the new Host and update `worldMeta`, seamlessly taking over AI, weather, and conflict resolution.

4. **Snapshot Interpolation & Host-Authoritative Conflict Resolution**
   - **Movement & Smoothing:** Local players move with zero-latency client-side prediction and broadcast `playerPos` (including `posX`, `posY`, `posZ`, velocity, facing, and animation state) at ~30Hz. Incoming states for remote players, animals, NPCs, enemies, and fast-moving birds are fed into `SnapshotInterpolation` (25 FPS tick, 100ms buffer) so movement glides smoothly despite network jitter.
   - **Entity & Environment Simulation:** Only the Host runs the authoritative simulation for NPC 24-hour schedules (villagers walking to cottage beds to sleep at night, guards patrolling and fighting enemies), animal flocking, night/storm monster spawning, daylight burning, and weather transitions, broadcasting state at ~15Hz via `syncEntities`.
   - **Simultaneous Block Placement Resolution:** Players place blocks optimistically for instant feedback. If a Guest and Host place different blocks at the exact same `(x, y, z)` cell before seeing each other's action, the Host's state wins and the Host broadcasts an `authoritative` `placeBlock` (or `removeBlock` rollback) so every peer converges to the exact same block.
   - **Combat Sync:** Guests send `attackAt` intents over the `playerAction` channel; the Host validates and applies damage, knockback, guard aggro, and death states, then syncs the updated HP and hurt flashes back to all peers.
