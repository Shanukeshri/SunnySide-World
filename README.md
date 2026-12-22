# 🌻 SunnySide World

Welcome to **SunnySide World** — a cozy, pixel-art 2.5D survival sandbox where you can build a homestead, hang out with surprisingly busy villagers, survive the night, and invite your friends over with zero servers to set up.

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

## ⚙️ How It Works Under the Hood

SunnySide World is built to feel like a full multiplayer sandbox right inside a browser tab, without needing a traditional game server:

- **Deterministic Seeded World Generation:** Instead of streaming massive map files over the network, every player generates the exact same terrain, biomes, elevation layers, villages, and props on the fly from a shared world seed, chunk by chunk as you explore.
- **2.5D Depth-Sorted Canvas & Lighting:** The renderer draws terrain columns, vertical cliff faces, swaying trees, buildings, and characters in strict back-to-front depth order so you can walk behind roofs and jump across height levels naturally. At night or during storms, an offscreen lighting layer tints the scene and punches out soft radial light pools around players and fire sources.
- **Serverless Peer-to-Peer Multiplayer:** Players discover each other through decentralized Nostr signaling relays and connect directly browser-to-browser over encrypted WebRTC DataChannels, backed by STUN and TURN servers so friends on different networks can still connect reliably.
- **Smooth Movement with Snapshot Interpolation:** Player and creature positions are broadcast at a steady tick rate and smoothed out on receiving screens using snapshot buffering and interpolation, keeping fast-moving birds, animals, enemies, and remote players gliding smoothly instead of jittering.
- **Host-Authoritative Conflict Resolution:** While players get instant local feedback when moving or placing blocks, the Host acts as the source of truth for world edits, entity AI, combat, time of day, and weather. If two players place different blocks in the exact same spot at the exact same millisecond, the Host resolves the tie and broadcasts the winning block so everyone's world stays 100% in sync. Late-joining friends also receive a catch-up sync of all player-made changes as soon as they enter.
