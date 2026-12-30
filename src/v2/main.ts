import { MainMenuUI } from '../client/MainMenuUI';
import { NetworkClient } from '../client/NetworkClient';
import { GameAudio } from '../game/GameAudio';
import { AssetManagerV2 } from './assets';
import { BLOCK_DEFS, PLAYER_HOTBAR_BLOCKS } from './blocks';
import { EntityManagerV2 } from './entities';
import { generateProceduralHouse } from './houses';
import { InventoryManager, SaveStateV2 } from './inventory';
import {
  CRAFT_RECIPES,
  CropType,
  getBlockDigDuration,
  getEquippedToolTier,
  getToolHitDamage,
  HIT_CONE_HALF_ARC_RAD,
  HIT_CONE_RADIUS,
  isTargetInHitCone,
  ITEM_DEFS,
  NPC_TRADES,
  STARTER_QUESTS,
  TOOL_DEFS,
} from './items';
import { CameraState, HEIGHT_STEP, HoverState, RendererV2, TILE_SIZE, WeatherType } from './renderer';
import { WorldSystemsV2 } from './systems';
import { BlockType, DebugViewOptions } from './types';
import { WorldV2 } from './world';

async function bootstrapV2(): Promise<void> {
  const loadingScreen = document.getElementById('loading-screen');
  const loadingBar = document.getElementById('loading-bar-fill');
  const loadingText = document.getElementById('loading-text');
  if (loadingBar) loadingBar.style.width = '25%';
  if (loadingText) loadingText.textContent = 'Generating World...';

  const canvas = document.getElementById('survival-game-canvas') as HTMLCanvasElement;
  const gameView = document.getElementById('game-view');
  const radarCanvas = document.getElementById('radar-canvas') as HTMLCanvasElement | null;
  const radarCtx = radarCanvas?.getContext('2d') ?? null;

  const resize = () => {
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  };
  resize();
  window.addEventListener('resize', resize);

  const world = new WorldV2('minecraft-ridge-valley', false);
  world.ensureChunksAround(18, 12, 3);
  const entities = new EntityManagerV2(world);
  const inventory = new InventoryManager();
  const systems = new WorldSystemsV2();
  const mainMenu = new MainMenuUI();

  mainMenu.showMenu({ world, entities });

  if (loadingBar) loadingBar.style.width = '55%';
  if (loadingText) loadingText.textContent = 'Loading Sunnyside World Assets...';
  await AssetManagerV2.get().load();

  if (loadingBar) loadingBar.style.width = '90%';
  if (loadingText) loadingText.textContent = 'Ready!';

  const renderer = new RendererV2(canvas);
  const audio = GameAudio;

  // Hook GameAudio & real drops into EntityManagerV2
  entities.onFootstep = (surf) => audio.playFootstep(surf);
  entities.onPlayerHurt = () => {
    audio.playHurt();
    inventory.spawnText('HURT!', entities.player.x, entities.player.y - 0.5, entities.player.z, '#f87171');
  };
  entities.onShieldBlock = () => {
    audio.playShieldBlock();
    inventory.spawnText('BLOCKED', entities.player.x, entities.player.y - 0.5, entities.player.z, '#93c5fd');
  };
  entities.onFishBite = () => {
    audio.playBite();
    inventory.spawnText('BITE!', entities.player.x, entities.player.y - 0.7, entities.player.z, '#facc15');
  };
  entities.onFishCaught = (x, y, z) => {
    audio.playCatch();
    inventory.spawnDrop('fish', 1, x, y, z);
    const q = inventory.advanceQuest('q_catch_fish', 1);
    if (q.completed && q.reward) showToast(`Quest Complete: ${q.reward.title}!`);
  };
  entities.onEnemyKilled = (en, z) => {
    audio.playEnemyDeath();
    inventory.spawnDrop('coin', 3 + Math.floor(Math.random() * 4), en.x, en.y, z);
    if (en.type === 'skeleton') inventory.spawnDrop('bone', 1 + Math.floor(Math.random() * 2), en.x, en.y, z);
  };
  entities.onAnimalHunted = (species, x, y, z) => {
    inventory.spawnDrop('raw_meat', 1 + (species === 'cow' || species === 'pig' ? 1 : 0), x, y, z);
    if (species === 'sheep') inventory.spawnDrop('wool', 2, x, y, z);
    if (species === 'cow') inventory.spawnDrop('leather', 1, x, y, z);
    if (species === 'chicken' || species === 'duck') {
      inventory.spawnDrop('feather', 2, x, y, z);
      inventory.spawnDrop('egg', 1, x, y, z);
    }
  };
  entities.onPlayerDied = () => {
    audio.playHurt();
    document.getElementById('modal-gameover')?.classList.remove('hidden');
  };
  entities.onInteractNpc = (npc) => {
    openDialogueModal(npc.customTitle || 'Villager', npc.role || 'villager');
    const q = inventory.advanceQuest('q_talk_npc', 1);
    if (q.completed && q.reward) showToast(`Quest Complete: ${q.reward.title}!`);
  };

  const cam: CameraState = {
    x: entities.player.x * TILE_SIZE,
    y: entities.player.y * TILE_SIZE - entities.player.z * HEIGHT_STEP,
    zoom: 1.0,
  };
  let followPlayer = true;
  let gameStarted = false;
  let isPaused = false;
  let selectedBlock: BlockType = 'grass';
  let buildCategory: 'all' | 'houses' | 'farms' | 'stations' | 'blocks' = 'all';
  let craftCategory: 'tools' | 'survival' | 'building' = 'tools';
  let activeChestKey = '0,0,0';
  let hover: HoverState | null = null;
  let mouseX = window.innerWidth / 2;
  let mouseY = window.innerHeight / 2;
  let isMouseDown = false;
  let lastWeather: WeatherType = 'clear';
  let emoteIdx = 0;
  let interactCooldown = 0;

  // Host-side per-peer rate limiting
  const peerRateLimits = new Map<string, number>();

  // Multiplayer NetworkClient
  let netClient: NetworkClient | null = null;
  let inputSeq = 0;
  let entitySyncTimer = 0;
  let roomCodeText = '';
  let playerCount = 1;
  let toolCooldown = 0;

  const debug: DebugViewOptions = {
    showGrid: false,
    showChunkBorders: false,
    showHeightmap: false,
    showBiomes: false,
    showHydrology: false,
    showUnderground: false,
    showCollision: false,
  };

  // --- Toast Helper ---
  let toastContainer = document.getElementById('v2-toast-container');
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'v2-toast-container';
    toastContainer.style.cssText = 'position:fixed;bottom:92px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;gap:6px;z-index:9999;pointer-events:none;align-items:center;';
    document.body.appendChild(toastContainer);
  }
  function showToast(msg: string, ms = 2600): void {
    const el = document.createElement('div');
    el.textContent = msg;
    el.style.cssText = 'background:rgba(15,23,42,0.9);color:#fde68a;border:1.5px solid #b45309;padding:5px 14px;border-radius:16px;font:600 12px Outfit,sans-serif;box-shadow:0 4px 12px rgba(0,0,0,0.35);transition:opacity 0.25s;';
    toastContainer!.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 260);
    }, ms);
  }

  function syncPlayerResourceMirror(): void {
    entities.player.wood = inventory.countItem('wood');
    entities.player.stone = inventory.countItem('stone');
    entities.player.food =
      inventory.countItem('bread') +
      inventory.countItem('fish') +
      inventory.countItem('cooked_meat') +
      inventory.countItem('grilled_fish') +
      inventory.countItem('carrot') +
      inventory.countItem('potato');
  }

  // --- Dynamic Chat Bar (Enter / /) ---
  const chatWrap = document.createElement('div');
  chatWrap.id = 'v2-chat-wrap';
  chatWrap.style.cssText = 'position:fixed;bottom:98px;left:14px;width:280px;display:flex;flex-direction:column;gap:4px;z-index:50;pointer-events:none;';
  const chatLog = document.createElement('div');
  chatLog.style.cssText = 'display:flex;flex-direction:column;gap:3px;max-height:130px;overflow:hidden;';
  const chatInput = document.createElement('input');
  chatInput.type = 'text';
  chatInput.placeholder = 'Press Enter to chat (/help)...';
  chatInput.className = 'hidden';
  chatInput.style.cssText = 'pointer-events:auto;background:rgba(15,23,42,0.88);color:#fff;border:1px solid #38bdf8;border-radius:8px;padding:6px 10px;font:500 12px Outfit,sans-serif;outline:none;';
  chatWrap.appendChild(chatLog);
  chatWrap.appendChild(chatInput);
  document.body.appendChild(chatWrap);

  function addChatLine(author: string, text: string, color = '#e2e8f0'): void {
    const line = document.createElement('div');
    line.style.cssText = `background:rgba(15,23,42,0.72);color:${color};padding:3px 8px;border-radius:6px;font:500 11.5px Outfit,sans-serif;`;
    line.textContent = `${author}: ${text}`;
    chatLog.appendChild(line);
    while (chatLog.children.length > 6) chatLog.firstChild?.remove();
    setTimeout(() => line.remove(), 12000);
  }

  chatInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      chatInput.classList.add('hidden');
      chatInput.value = '';
      chatInput.blur();
      return;
    }
    if (e.key === 'Enter') {
      const text = chatInput.value.trim();
      chatInput.value = '';
      chatInput.classList.add('hidden');
      chatInput.blur();
      if (!text) return;
      if (text.startsWith('/')) {
        handleSlashCommand(text);
        return;
      }
      addChatLine(entities.player.name, text, '#fde68a');
      systems.addBubble('local', 'chat', text, 4.0);
      netClient?.sendAction({ type: 'chat', author: entities.player.name, text });
    }
  });

  function handleSlashCommand(raw: string): void {
    const [cmd, arg] = raw.slice(1).split(' ');
    if (cmd === 'help') {
      addChatLine('System', 'Commands: /help, /unstuck, /time [hour], /mode', '#93c5fd');
    } else if (cmd === 'unstuck') {
      const moved = entities.ensurePlayerNotStuck(world);
      showToast(moved ? 'Relocated to a safe walkable tile!' : 'You are already on a safe tile.');
    } else if (cmd === 'time' && arg) {
      const hr = Math.max(0, Math.min(23, Number(arg) || 8));
      gameMinutes = hr * 60;
      showToast(`Time set to ${String(hr).padStart(2, '0')}:00`);
    } else if (cmd === 'mode') {
      inventory.creativeMode = !inventory.creativeMode;
      showToast(`Mode: ${inventory.creativeMode ? 'Creative (Free Build)' : 'Survival'}`);
    } else {
      addChatLine('System', `Unknown command: /${cmd}`, '#fca5a5');
    }
  }

  // --- Mobile Phone Touch Controls (auto-shown ONLY on mobile phones; toggleable via btn-toggle-mobile-controls) ---
  function isMobilePhone(): boolean {
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const smallSide = Math.min(window.screen.width || window.innerWidth, window.screen.height || window.innerHeight);
    const mobileUA = /Android|iPhone|iPod|IEMobile|Opera Mini/i.test(navigator.userAgent || '');
    return (coarse && smallSide <= 900) || mobileUA;
  }

  let joyX = 0;
  let joyY = 0;
  let joyPointerId: number | null = null;
  let mobileShift = false;
  let isTouchActionDown = false;
  let touchAimPointerId: number | null = null;
  const activeCanvasTouches = new Map<number, { x: number; y: number }>();
  let pinchStartDist: number | null = null;
  let pinchStartZoom = 1;

  function resetMobileInputState(): void {
    joyX = 0;
    joyY = 0;
    joyPointerId = null;
    isTouchActionDown = false;
    touchAimPointerId = null;
    activeCanvasTouches.clear();
    pinchStartDist = null;
    entities.playerEntity.isGuarding = false;
    const knob = document.getElementById('mob-joystick-knob');
    if (knob) {
      knob.classList.remove('dragging');
      knob.style.transform = 'translate3d(0, 0, 0)';
    }
  }

  const mobileWrap = document.createElement('div');
  mobileWrap.id = 'v2-mobile-controls';
  mobileWrap.className = 'hidden';
  mobileWrap.innerHTML = `
    <div id="mob-joystick-base" class="mob-joystick-base" aria-label="Movement Joystick">
      <div class="mob-joystick-ring-ticks">
        <span class="mob-tick-n">▲</span>
        <span class="mob-tick-s">▼</span>
        <span class="mob-tick-w">◀</span>
        <span class="mob-tick-e">▶</span>
      </div>
      <div id="mob-joystick-knob" class="mob-joystick-knob"></div>
    </div>
    <div class="mob-actions-cluster">
      <div class="mob-actions-row">
        <button id="mob-btn-shift" class="mob-btn mob-btn-sm" type="button" title="Toggle Shift (Dig/Remove)">SHIFT</button>
        <button id="mob-btn-roll" class="mob-btn mob-btn-sm" type="button" title="Dodge Roll">ROLL</button>
        <button id="mob-btn-guard" class="mob-btn mob-btn-sm" type="button" title="Hold to Guard">GRD</button>
      </div>
      <div class="mob-actions-row">
        <button id="mob-btn-e" class="mob-btn mob-btn-interact" type="button" title="Interact">E</button>
        <button id="mob-btn-jump" class="mob-btn mob-btn-jump" type="button" title="Jump">JMP</button>
        <button id="mob-btn-act" class="mob-btn mob-btn-primary" type="button" title="Use Active Tool">ACT</button>
      </div>
    </div>
  `;
  document.body.appendChild(mobileWrap);

  const joyBase = document.getElementById('mob-joystick-base');
  const joyKnob = document.getElementById('mob-joystick-knob');
  if (joyBase && joyKnob) {
    const updateJoy = (clientX: number, clientY: number) => {
      const rect = joyBase.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = rect.width * 0.36;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxR);
      const nx = dist > 0.001 ? (dx / dist) * (clamped / maxR) : 0;
      const ny = dist > 0.001 ? (dy / dist) * (clamped / maxR) : 0;
      const deadzone = 0.14;
      joyX = Math.abs(nx) < deadzone ? 0 : nx;
      joyY = Math.abs(ny) < deadzone ? 0 : ny;
      joyKnob.style.transform = `translate3d(${(nx * maxR).toFixed(1)}px, ${(ny * maxR).toFixed(1)}px, 0)`;
    };
    const releaseJoy = (ev?: PointerEvent) => {
      if (ev && joyPointerId !== null && ev.pointerId !== joyPointerId) return;
      joyPointerId = null;
      joyX = 0;
      joyY = 0;
      joyKnob.classList.remove('dragging');
      joyKnob.style.transform = 'translate3d(0, 0, 0)';
    };
    joyBase.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      joyPointerId = ev.pointerId;
      joyBase.setPointerCapture?.(ev.pointerId);
      joyKnob.classList.add('dragging');
      updateJoy(ev.clientX, ev.clientY);
    });
    joyBase.addEventListener('pointermove', (ev) => {
      if (joyPointerId !== ev.pointerId) return;
      ev.preventDefault();
      updateJoy(ev.clientX, ev.clientY);
    });
    joyBase.addEventListener('pointerup', releaseJoy);
    joyBase.addEventListener('pointercancel', releaseJoy);
  }

  const mobShiftBtn = document.getElementById('mob-btn-shift');
  mobShiftBtn?.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    mobileShift = !mobileShift;
    mobShiftBtn.classList.toggle('active', mobileShift);
    showToast(mobileShift ? 'Shift mode ON (Dig/Remove)' : 'Shift mode OFF');
  });
  document.getElementById('mob-btn-roll')?.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    if (entities.triggerRoll()) {
      netClient?.sendAction({ type: 'playerAnim', anim: 'ROLL', x: entities.player.x, y: entities.player.y });
    }
  });
  const mobGuardBtn = document.getElementById('mob-btn-guard');
  if (mobGuardBtn) {
    const startGuard = (ev: Event) => { ev.preventDefault(); entities.playerEntity.isGuarding = true; mobGuardBtn.classList.add('active'); };
    const endGuard = (ev: Event) => { ev.preventDefault(); entities.playerEntity.isGuarding = false; mobGuardBtn.classList.remove('active'); };
    mobGuardBtn.addEventListener('pointerdown', startGuard);
    mobGuardBtn.addEventListener('pointerup', endGuard);
    mobGuardBtn.addEventListener('pointercancel', endGuard);
    mobGuardBtn.addEventListener('pointerleave', endGuard);
  }
  document.getElementById('mob-btn-e')?.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    handleInteract();
  });
  document.getElementById('mob-btn-jump')?.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    if (entities.playerEntity.jump()) {
      audio.playJump();
      netClient?.sendAction({ type: 'playerAnim', anim: 'JUMP', x: entities.player.x, y: entities.player.y });
    }
  });
  const mobActBtn = document.getElementById('mob-btn-act');
  if (mobActBtn) {
    const actDown = (ev: Event) => {
      ev.preventDefault();
      // If user hasn't tapped a tile recently, target the tile slightly ahead of the player
      if (!hover) {
        updateHoverFromScreen(window.innerWidth / 2, window.innerHeight / 2);
      }
      isTouchActionDown = true;
      executeActiveTool(mobileShift || keys.has('shift'));
    };
    const actUp = (ev: Event) => {
      ev.preventDefault();
      isTouchActionDown = false;
    };
    mobActBtn.addEventListener('pointerdown', actDown);
    mobActBtn.addEventListener('pointerup', actUp);
    mobActBtn.addEventListener('pointercancel', actUp);
    mobActBtn.addEventListener('pointerleave', actUp);
  }

  // --- Inject Extra Pause Controls (Unstuck, Creative/Survival Mode, Volume Sliders) ---
  const pauseBody = document.querySelector('.pause-body');
  if (pauseBody && !document.getElementById('v2-pause-extras')) {
    const vols = audio.getVolumes();
    const extras = document.createElement('div');
    extras.id = 'v2-pause-extras';
    extras.style.cssText = 'margin-top:12px;padding-top:10px;border-top:1px solid rgba(120,53,15,0.25);display:flex;flex-direction:column;gap:8px;';
    extras.innerHTML = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="btn-unstuck-player" class="btn-secondary-action" type="button">Unstuck to Safe Tile</button>
        <button id="btn-toggle-mode" class="btn-secondary-action" type="button">Mode: Survival</button>
        <button id="btn-export-save" class="btn-secondary-action" type="button">Export JSON</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px 14px;font-size:12px;font-weight:600;color:#451a03;">
        <label>Master <input id="vol-master" type="range" min="0" max="1" step="0.05" value="${vols.master}" style="width:100%;" /></label>
        <label>Music <input id="vol-music" type="range" min="0" max="1" step="0.05" value="${vols.music}" style="width:100%;" /></label>
        <label>SFX <input id="vol-sfx" type="range" min="0" max="1" step="0.05" value="${vols.sfx}" style="width:100%;" /></label>
        <label>Ambience <input id="vol-ambience" type="range" min="0" max="1" step="0.05" value="${vols.ambience}" style="width:100%;" /></label>
      </div>
    `;
    pauseBody.appendChild(extras);
    document.getElementById('btn-unstuck-player')?.addEventListener('click', () => {
      entities.respawnPlayer(world, { x: 18, y: 12, z: 3 });
      cam.x = entities.player.x * TILE_SIZE;
      cam.y = entities.player.y * TILE_SIZE - entities.player.z * HEIGHT_STEP;
      togglePause(false);
      showToast('Returned to safe ground!');
    });
    const modeBtn = document.getElementById('btn-toggle-mode');
    modeBtn?.addEventListener('click', () => {
      inventory.creativeMode = !inventory.creativeMode;
      modeBtn.textContent = `Mode: ${inventory.creativeMode ? 'Creative' : 'Survival'}`;
      showToast(`Switched to ${inventory.creativeMode ? 'Creative' : 'Survival'} mode`);
    });
    document.getElementById('btn-export-save')?.addEventListener('click', () => {
      const data = JSON.stringify(buildSaveState(), null, 2);
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sunnyside-save-${world.seed}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Exported world save JSON!');
    });
    (['master', 'music', 'sfx', 'ambience'] as const).forEach((ch) => {
      document.getElementById(`vol-${ch}`)?.addEventListener('input', (ev) => {
        const val = Number((ev.target as HTMLInputElement).value);
        audio.setVolumes({ [ch]: val });
      });
    });
  }

  // --- Save / Load ---
  function buildSaveState(): SaveStateV2 {
    const chestsObj: Record<string, any> = {};
    for (const [k, slots] of inventory.chests.entries()) chestsObj[k] = slots;
    const signsObj: Record<string, string> = {};
    for (const [k, v] of inventory.signs.entries()) signsObj[k] = v;
    return {
      version: 2,
      savedAt: Date.now(),
      seed: world.seed,
      gameMinutes,
      weather,
      creativeMode: inventory.creativeMode,
      player: {
        name: entities.player.name,
        hairstyle: entities.player.hairstyle,
        x: entities.player.x,
        y: entities.player.y,
        z: entities.player.z,
        health: entities.player.health,
        hunger: entities.player.hunger,
        stamina: entities.player.stamina,
        bedSpawn: inventory.bedSpawn,
      },
      bag: inventory.bag,
      chests: chestsObj,
      edits: world.blockMap.getPlayerEdits(),
      removedProps: Array.from(world.removedProps),
      quests: { ...inventory.quests },
      crops: systems.exportCrops(),
      signs: signsObj,
    };
  }

  function applySaveState(save: SaveStateV2): void {
    world.regenerate(save.seed, false);
    for (const pid of save.removedProps || []) world.removedProps.add(pid);
    world.ensureChunksAround(Math.floor(save.player.x), Math.floor(save.player.y), 3);
    for (const edit of save.edits || []) {
      world.ensureChunksAround(edit.tx, edit.ty, 1);
      if (edit.blockType === null) {
        world.blockMap.removeBlock(edit.tx, edit.ty, edit.tz, 'player');
      } else {
        world.placeBlock(edit.blockType as BlockType, edit.tx, edit.ty, edit.tz, 'player', {
          allowOverwrite: true,
          skipSupportCheck: true,
        });
      }
    }
    entities.resetForWorld(world);
    entities.playerEntity.position.x = save.player.x;
    entities.playerEntity.position.y = save.player.y;
    entities.playerEntity.health = save.player.health ?? 100;
    entities.player.health = entities.playerEntity.health;
    entities.player.hunger = save.player.hunger ?? 100;
    entities.player.stamina = save.player.stamina ?? 100;
    inventory.bag = Array.isArray(save.bag) ? save.bag.slice(0, 20) : inventory.bag;
    while (inventory.bag.length < 20) inventory.bag.push(null);
    inventory.chests.clear();
    if (save.chests) {
      for (const [k, slots] of Object.entries(save.chests)) inventory.chests.set(k, slots);
    }
    inventory.bedSpawn = save.player.bedSpawn ?? null;
    inventory.creativeMode = Boolean(save.creativeMode);
    if (save.quests) inventory.quests = { ...save.quests };
    if (Array.isArray(save.crops)) systems.importCrops(save.crops);
    inventory.signs.clear();
    if (save.signs) {
      for (const [k, v] of Object.entries(save.signs)) inventory.signs.set(k, v);
    }
    gameMinutes = save.gameMinutes ?? gameMinutes;
    weather = (save.weather as WeatherType) || 'clear';
    entities.ensurePlayerNotStuck(world);
    cam.x = entities.player.x * TILE_SIZE;
    cam.y = entities.player.y * TILE_SIZE - entities.player.z * HEIGHT_STEP;
    syncPlayerResourceMirror();
    renderInventoryModal();
    renderObjectives();
    showToast('World loaded!');
  }

  // --- Network Client ---
  async function startMultiplayer(inviteCode?: string, options?: { skipLobby?: boolean }): Promise<void> {
    if (netClient) return;
    const roomTag = document.getElementById('hud-room-code-tag');
    const roomVal = document.getElementById('hud-room-code-val');
    if (roomTag && roomVal) {
      roomTag.classList.remove('hidden');
      roomVal.textContent = 'CONNECTING...';
    }

    const allowPeerAction = (peerId: string, minMs: number): boolean => {
      const now = performance.now();
      const prev = peerRateLimits.get(peerId) ?? 0;
      if (now - prev < minMs) return false;
      peerRateLimits.set(peerId, now);
      return true;
    };

    try {
      netClient = new NetworkClient({
        onSnapshot: (snap) => {
          const seen = new Set<string>();
          for (const sp of snap.players) {
            if (sp.sessionId === netClient?.clientId) continue;
            seen.add(sp.sessionId);
            const prev = entities.remotePlayers.get(sp.sessionId);
            const interp = netClient!.interpolator.getInterpolatedEntity(
              sp.sessionId,
              prev ? prev.x : sp.x,
              prev ? prev.y : sp.y,
              0.033
            );
            entities.upsertRemotePlayer(
              sp.sessionId,
              sp.name,
              sp.hairstyle || 'longhair',
              interp.x,
              interp.y,
              interp.vx,
              interp.vy,
              sp.facing,
              sp.isSprinting,
              world,
              0.033,
              sp.behaviorState,
              sp.posZ
            );
          }
          for (const id of Array.from(entities.remotePlayers.keys())) {
            if (!seen.has(id)) entities.remotePlayers.delete(id);
          }
        },
        onJoined: (snap) => {
          if (snap.seed) {
            world.regenerate(String(snap.seed), false);
            world.ensureChunksAround(18, 12, 3);
            entities.resetForWorld(world);
            entities.ensurePlayerNotStuck(world);
            if (netClient?.isHost) {
              entities.spawnAnimalsInVisibleChunks(world, entities.player.x, entities.player.y);
            } else {
              netClient?.sendAction({ type: 'requestWorldSync' }, snap.hostSessionId);
            }
            cam.x = entities.player.x * TILE_SIZE;
            cam.y = entities.player.y * TILE_SIZE - entities.player.z * HEIGHT_STEP;
          }
          roomCodeText = snap.roomCode || 'LIVE';
          updateRoomTag();
        },
        onStatus: (_text, count) => {
          playerCount = count || 1;
          updateRoomTag();
        },
        onAction: (action) => {
          if (action.sessionId === netClient?.clientId) return;
          if (action.type === 'placeBlock' && action.blockType) {
            world.ensureChunksAround(action.tx, action.ty, 1);
            if (action.authoritative) {
              world.placeBlock(action.blockType, action.tx, action.ty, action.tz, 'player', {
                allowOverwrite: true,
                skipSupportCheck: true,
              });
            } else if (netClient?.isHost) {
              if (!allowPeerAction(`blk_${action.sessionId}`, 80)) return;
              const existing = world.blockMap.getBlock(action.tx, action.ty, action.tz);
              if (existing) {
                netClient.sendAction({
                  type: 'placeBlock',
                  blockType: existing.type,
                  tx: action.tx,
                  ty: action.ty,
                  tz: action.tz,
                  authoritative: true,
                });
              } else {
                const res = world.placeBlock(action.blockType, action.tx, action.ty, action.tz, 'player');
                if (res.ok) {
                  netClient.sendAction({
                    type: 'placeBlock',
                    blockType: action.blockType,
                    tx: action.tx,
                    ty: action.ty,
                    tz: action.tz,
                    authoritative: true,
                  });
                }
              }
            } else {
              world.placeBlock(action.blockType, action.tx, action.ty, action.tz, 'player');
            }
          } else if (action.type === 'removeBlock') {
            world.ensureChunksAround(action.tx, action.ty, 1);
            if (typeof action.tz === 'number') {
              world.blockMap.removeBlock(action.tx, action.ty, action.tz, 'player');
            } else {
              world.removeTopBlock(action.tx, action.ty, 'player');
            }
            if (netClient?.isHost && !action.authoritative) {
              netClient.sendAction({
                type: 'removeBlock',
                tx: action.tx,
                ty: action.ty,
                tz: action.tz,
                authoritative: true,
              });
            }
          } else if (action.type === 'removeProp') {
            if (action.propId) {
              world.removeProp(action.propId, true);
            } else {
              const found = world.getPropsInBounds(action.tx, action.tx, action.ty, action.ty)[0];
              if (found) world.removeProp(found.id, true);
            }
          } else if (action.type === 'worldSync' && Array.isArray(action.edits)) {
            if (typeof action.gameMinutes === 'number') gameMinutes = action.gameMinutes;
            if (action.weather) weather = action.weather as WeatherType;
            if (Array.isArray(action.removedProps)) {
              for (const pid of action.removedProps) world.removeProp(pid, true);
            }
            for (const edit of action.edits) {
              world.ensureChunksAround(edit.tx, edit.ty, 1);
              if (edit.blockType === null) {
                world.blockMap.removeBlock(edit.tx, edit.ty, edit.tz, 'player');
              } else {
                world.placeBlock(edit.blockType, edit.tx, edit.ty, edit.tz, 'player', {
                  allowOverwrite: true,
                  skipSupportCheck: true,
                });
              }
            }
            // Re-run spawn safety after Host edits finish applying!
            entities.ensurePlayerNotStuck(world);
          } else if (action.type === 'requestWorldSync' && netClient?.isHost) {
            netClient.sendAction(
              {
                type: 'worldSync',
                edits: world.blockMap.getPlayerEdits(),
                removedProps: Array.from(world.removedProps),
                gameMinutes,
                weather,
              },
              action.sessionId
            );
            netClient.sendEntitiesSync({ ...entities.exportEntitiesSync(), gameMinutes, weather });
          } else if (action.type === 'attackAt' && netClient?.isHost) {
            if (!allowPeerAction(`atk_${action.sessionId}`, 200)) return;
            entities.damageNearbyEnemies(action.wx, action.wy, action.dmg ?? 18, action.ax, action.ay, action.sessionId, true, world);
          } else if (action.type === 'playerAnim' && action.anim) {
            entities.triggerRemoteAction(action.sessionId, action.anim, action.x, action.y);
          } else if (action.type === 'chat' && action.text) {
            addChatLine(action.author || 'Player', action.text, '#38bdf8');
            systems.addBubble(action.sessionId, 'chat', action.text, 4.0);
          } else if (action.type === 'emote' && action.text) {
            systems.addBubble(action.sessionId, 'chat', action.text, 2.8);
          } else if (action.type === 'ping') {
            systems.addPing(action.x, action.y, action.z ?? 1, action.author || 'Ping');
            audio.playUiClick();
          }
        },
        onPeerJoin: (peerId) => {
          if (!netClient?.isHost) return;
          netClient.sendAction(
            {
              type: 'worldSync',
              edits: world.blockMap.getPlayerEdits(),
              removedProps: Array.from(world.removedProps),
              gameMinutes,
              weather,
            },
            peerId
          );
          netClient.sendEntitiesSync({ ...entities.exportEntitiesSync(), gameMinutes, weather });
        },
        onSyncEntities: (data) => {
          if (netClient?.isHost) return;
          if (typeof data?.gameMinutes === 'number') gameMinutes = data.gameMinutes;
          if (data?.weather) weather = data.weather as WeatherType;
          entities.applyEntitiesSync(data, world, netClient?.interpolator);
        },
      });

      if (inviteCode) {
        await netClient.joinWorld(inviteCode, entities.player.name, entities.player.hairstyle, options);
      } else {
        await netClient.hostWorld(entities.player.name, entities.player.hairstyle, options);
      }
      if (netClient.connectionState !== 'CONNECTED') {
        netClient = null;
        if (roomVal) roomVal.textContent = 'OFFLINE';
        return;
      }
      roomCodeText = netClient.roomCode || roomCodeText;
      updateRoomTag();
    } catch (err) {
      console.warn('Multiplayer connect failed:', err);
      netClient = null;
      if (roomVal) roomVal.textContent = 'OFFLINE';
    }
  }

  function updateRoomTag(): void {
    const roomTag = document.getElementById('hud-room-code-tag');
    const roomVal = document.getElementById('hud-room-code-val');
    if (!roomTag || !roomVal) return;
    if (netClient && roomCodeText) {
      roomTag.classList.remove('hidden');
      roomVal.textContent = `${roomCodeText} · ${playerCount}P`;
      roomTag.title = 'Click to copy Invite Link';
    } else {
      roomTag.classList.add('hidden');
    }
  }

  document.getElementById('hud-room-code-tag')?.addEventListener('click', () => {
    if (roomCodeText) {
      const url = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(roomCodeText)}`;
      navigator.clipboard?.writeText(url).catch(() => {});
      showToast(`Copied invite link for room ${roomCodeText}!`);
    }
  });

  // --- HUD Elements ---
  const hpFill = document.getElementById('hud-hp-fill');
  const hpVal = document.getElementById('hud-hp-val');
  const hungerFill = document.getElementById('hud-hunger-fill');
  const hungerVal = document.getElementById('hud-hunger-val');
  const staminaFill = document.getElementById('hud-stamina-fill');
  const staminaVal = document.getElementById('hud-stamina-val');
  const clockEl = document.getElementById('hud-clock-time');
  const actionPrompt = document.getElementById('game-action-prompt');
  const hotbarContainer = document.getElementById('hotbar-slots-container');
  const buildPanel = document.getElementById('compact-build-panel');
  const buildGrid = document.getElementById('build-items-grid');
  const objectivesPanel = document.getElementById('compact-objectives-panel');
  const questListEl = document.getElementById('quest-list-items');
  const pauseModal = document.getElementById('modal-pause');
  const invModal = document.getElementById('modal-inventory');
  const dialogueModal = document.getElementById('modal-dialogue');
  const chestModal = document.getElementById('modal-chest');
  const gameoverModal = document.getElementById('modal-gameover');

  function updateSurvivalHud(): void {
    const p = entities.player;
    if (hpFill) hpFill.style.width = `${Math.round((p.health / p.maxHealth) * 100)}%`;
    if (hpVal) hpVal.textContent = `${Math.round(p.health)}/${p.maxHealth}`;
    if (hungerFill) hungerFill.style.width = `${Math.round((p.hunger / p.maxHunger) * 100)}%`;
    if (hungerVal) hungerVal.textContent = `${Math.round(p.hunger)}/${p.maxHunger}`;
    if (staminaFill) staminaFill.style.width = `${Math.round((p.stamina / p.maxStamina) * 100)}%`;
    if (staminaVal) staminaVal.textContent = `${Math.round(p.stamina)}/${p.maxStamina}`;
  }

  function renderObjectives(): void {
    if (!questListEl) return;
    questListEl.innerHTML = '';
    for (const q of STARTER_QUESTS) {
      const prog = inventory.quests[q.id] ?? 0;
      const done = prog >= q.goal;
      const row = document.createElement('div');
      row.style.cssText = `display:flex;justify-content:space-between;align-items:center;padding:5px 8px;border-radius:6px;background:${done ? 'rgba(22,163,74,0.18)' : 'rgba(255,255,255,0.45)'};font-size:11px;font-weight:600;color:${done ? '#166534' : '#451a03'};margin-bottom:4px;`;
      row.innerHTML = `<span>${done ? '✅' : '⬜'} ${q.title}</span><span>${prog}/${q.goal}</span>`;
      questListEl.appendChild(row);
    }
  }

  function renderInventoryModal(): void {
    const bagGrid = document.getElementById('modal-inventory-grid');
    const hotGrid = document.getElementById('modal-hotbar-grid');
    const craftList = document.getElementById('craft-recipes-list');

    if (bagGrid) {
      bagGrid.innerHTML = '';
      const SEED_COLORS: Record<string, string> = {
        wheat: '#facc15',
        carrot: '#f97316',
        potato: '#d6a46c',
        pumpkin: '#ea580c',
        sunflower: '#fde047',
      };
      const renderSlotIcon = (def: typeof ITEM_DEFS[string] | undefined, count: number, size: number): string => {
        const dot = def?.cropId && SEED_COLORS[def.cropId]
          ? `<span style="position:absolute;top:4px;left:4px;width:7px;height:7px;border-radius:50%;background:${SEED_COLORS[def.cropId]};border:1px solid #451a03;"></span>`
          : '';
        return `${dot}<img src="${def?.icon ?? '/assets/ui/basket.png'}" alt="${def?.name ?? ''}" style="width:${size}px;height:${size}px;object-fit:contain;image-rendering:pixelated;display:block;pointer-events:none;" /><span style="position:absolute;bottom:2px;right:2px;padding:0 4px;border-radius:4px;background:rgba(28,25,23,0.85);font:700 10px/14px Outfit,sans-serif;color:#fef3c7;pointer-events:none;">${count}</span>`;
      };
      inventory.bag.forEach((slot, idx) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.style.cssText = 'position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;width:52px;height:52px;padding:4px;border-radius:6px;border:2px solid #a16207;background:rgba(255,251,235,0.9);cursor:pointer;';
        if (slot) {
          const def = ITEM_DEFS[slot.itemId];
          el.title = `${def?.name ?? slot.itemId} ×${slot.count} (Click to use/eat)`;
          el.innerHTML = renderSlotIcon(def, slot.count, 32);
          el.onclick = () => {
            if (def?.category === 'food' && (def.hunger || def.heal)) {
              inventory.removeItem(slot.itemId, 1);
              entities.player.hunger = Math.min(100, entities.player.hunger + (def.hunger ?? 0));
              entities.player.health = Math.min(100, entities.player.health + (def.heal ?? 0));
              entities.playerEntity.health = entities.player.health;
              entities.player.stamina = Math.min(100, entities.player.stamina + (def.stamina ?? 0));
              audio.playEat();
              showToast(`Ate ${def.name}`);
              renderInventoryModal();
            } else if (def?.blockType) {
              selectedBlock = def.blockType;
              entities.activeTool = 'hammer';
              invModal?.classList.add('hidden');
              renderHotbar();
              showToast(`Selected ${def.name} to build`);
            } else {
              // Drop 1 on click? No, just log tip
              showToast(`${def?.name ?? slot.itemId} (${slot.count})`);
            }
            syncPlayerResourceMirror();
            void idx;
          };
        }
        bagGrid.appendChild(el);
      });
    }

    if (hotGrid) {
      hotGrid.innerHTML = '';
      hotbarTools.forEach((t) => {
        const el = document.createElement('div');
        el.style.cssText = 'display:flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:6px;border:1px solid #a16207;background:rgba(255,255,255,0.65);';
        el.innerHTML = `<img src="${t.icon}" title="${t.name}" style="width:24px;height:24px;object-fit:contain;image-rendering:pixelated;" />`;
        hotGrid.appendChild(el);
      });
    }

    if (craftList) {
      craftList.innerHTML = '';
      CRAFT_RECIPES.filter((r) => r.category === craftCategory).forEach((r) => {
        const out = ITEM_DEFS[r.outputId];
        const canCraft =
          inventory.creativeMode ||
          r.ingredients.every((ing) => inventory.countItem(ing.itemId) >= ing.count);
        const card = document.createElement('div');
        card.style.cssText = `display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 9px;border-radius:8px;border:1.5px solid ${canCraft ? '#15803d' : '#a8a29e'};background:${canCraft ? 'rgba(240,253,244,0.85)' : 'rgba(245,245,244,0.6)'};margin-bottom:6px;`;
        const ingText = r.ingredients.map((i) => `${i.count} ${ITEM_DEFS[i.itemId]?.name ?? i.itemId}`).join(', ');
        card.innerHTML = `
          <div style="display:flex;align-items:center;gap:8px;">
            <img src="${out?.icon ?? '/assets/ui/hammer.png'}" style="width:26px;height:26px;object-fit:contain;image-rendering:pixelated;" />
            <div>
              <div style="font:700 12px Outfit,sans-serif;color:#1c1917;">${out?.name ?? r.outputId} ×${r.outputCount}</div>
              <div style="font:500 10.5px Outfit,sans-serif;color:#57534e;">${ingText}${r.station ? ` · (${r.station})` : ''}</div>
            </div>
          </div>
          <button type="button" ${canCraft ? '' : 'disabled'} style="padding:5px 10px;border-radius:6px;border:none;background:${canCraft ? '#16a34a' : '#a8a29e'};color:#fff;font:700 11px Outfit,sans-serif;cursor:${canCraft ? 'pointer' : 'not-allowed'};">Craft</button>
        `;
        card.querySelector('button')?.addEventListener('click', () => {
          if (!canCraft) return;
          for (const ing of r.ingredients) inventory.removeItem(ing.itemId, ing.count);
          inventory.addItem(r.outputId, r.outputCount);
          audio.playCraft();
          const q = inventory.advanceQuest('q_craft_item', 1);
          if (q.completed && q.reward) showToast(`Quest Complete: ${q.reward.title}!`);
          else showToast(`Crafted ${out?.name ?? r.outputId}!`);
          syncPlayerResourceMirror();
          renderInventoryModal();
          renderObjectives();
        });
        craftList.appendChild(card);
      });
    }
  }

  function openDialogueModal(npcName: string, role: string): void {
    if (!dialogueModal) return;
    const titleEl = document.getElementById('dialogue-npc-name');
    const textEl = document.getElementById('dialogue-npc-text');
    const listEl = document.getElementById('barter-trade-list');
    if (titleEl) titleEl.textContent = `${npcName} (${role})`;
    if (textEl) {
      textEl.textContent =
        weather === 'storm'
          ? '"Wild storm out there! Stay dry and watch for monsters after dusk."'
          : `"Greetings, traveler! Need supplies for your adventures?"`;
    }
    if (listEl) {
      listEl.innerHTML = '';
      const trades = NPC_TRADES[role] ?? NPC_TRADES.default;
      for (const tr of trades) {
        const can = inventory.creativeMode || inventory.countItem(tr.giveItem) >= tr.giveCount;
        const giveDef = ITEM_DEFS[tr.giveItem];
        const getDef = ITEM_DEFS[tr.getItem];
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:6px 10px;border-radius:8px;background:rgba(255,251,235,0.85);border:1px solid #b45309;margin-bottom:6px;';
        row.innerHTML = `
          <span style="font:600 12px Outfit,sans-serif;color:#451a03;">Give ${tr.giveCount} ${giveDef?.name ?? tr.giveItem} → Get ${tr.getCount} ${getDef?.name ?? tr.getItem}</span>
          <button type="button" ${can ? '' : 'disabled'} style="padding:4px 10px;border-radius:6px;border:none;background:${can ? '#d97706' : '#a8a29e'};color:#fff;font:700 11px Outfit,sans-serif;cursor:${can ? 'pointer' : 'not-allowed'};">Trade</button>
        `;
        row.querySelector('button')?.addEventListener('click', () => {
          if (!inventory.removeItem(tr.giveItem, tr.giveCount)) return;
          inventory.addItem(tr.getItem, tr.getCount);
          audio.playPickup();
          showToast(`Traded for ${tr.getCount} ${getDef?.name ?? tr.getItem}!`);
          syncPlayerResourceMirror();
          openDialogueModal(npcName, role);
        });
        listEl.appendChild(row);
      }
    }
    dialogueModal.classList.remove('hidden');
  }

  function openChestModal(chestKey: string): void {
    activeChestKey = chestKey;
    if (!chestModal) return;
    renderChestModal();
    chestModal.classList.remove('hidden');
  }

  function renderChestModal(): void {
    const cg = document.getElementById('modal-chest-grid');
    const pg = document.getElementById('modal-chest-player-grid');
    const chestSlots = inventory.getOrCreateChest(activeChestKey);
    if (cg) {
      cg.innerHTML = '';
      chestSlots.forEach((slot, idx) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.style.cssText = 'position:relative;display:flex;align-items:center;justify-content:center;width:46px;height:46px;border-radius:6px;border:2px solid #92400e;background:rgba(255,251,235,0.85);cursor:pointer;';
        if (slot) {
          const def = ITEM_DEFS[slot.itemId];
          el.title = `${def?.name ?? slot.itemId} ×${slot.count}`;
          el.innerHTML = `<img src="${def?.icon ?? '/assets/ui/basket.png'}" alt="${def?.name ?? ''}" style="width:28px;height:28px;object-fit:contain;image-rendering:pixelated;pointer-events:none;" /><span style="position:absolute;bottom:2px;right:2px;padding:0 4px;border-radius:4px;background:rgba(28,25,23,0.85);font:700 10px/14px Outfit,sans-serif;color:#fef3c7;pointer-events:none;">${slot.count}</span>`;
          el.onclick = () => {
            inventory.transferChestToBag(activeChestKey, idx);
            audio.playUiClick();
            renderChestModal();
            syncPlayerResourceMirror();
          };
        }
        cg.appendChild(el);
      });
    }
    if (pg) {
      pg.innerHTML = '';
      inventory.bag.forEach((slot, idx) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.style.cssText = 'position:relative;display:flex;align-items:center;justify-content:center;width:46px;height:46px;border-radius:6px;border:2px solid #a16207;background:rgba(255,251,235,0.85);cursor:pointer;';
        if (slot) {
          const def = ITEM_DEFS[slot.itemId];
          el.title = `${def?.name ?? slot.itemId} ×${slot.count}`;
          el.innerHTML = `<img src="${def?.icon ?? '/assets/ui/basket.png'}" alt="${def?.name ?? ''}" style="width:28px;height:28px;object-fit:contain;image-rendering:pixelated;pointer-events:none;" /><span style="position:absolute;bottom:2px;right:2px;padding:0 4px;border-radius:4px;background:rgba(28,25,23,0.85);font:700 10px/14px Outfit,sans-serif;color:#fef3c7;pointer-events:none;">${slot.count}</span>`;
          el.onclick = () => {
            inventory.transferBagToChest(idx, activeChestKey);
            audio.playUiClick();
            renderChestModal();
            syncPlayerResourceMirror();
          };
        }
        pg.appendChild(el);
      });
    }
  }

  // Hotbar
  const hotbarTools: Array<{ id: typeof entities.activeTool; name: string; icon: string }> = [
    { id: 'axe', name: 'Axe', icon: '/assets/ui/axe.png' },
    { id: 'pickaxe', name: 'Pickaxe', icon: '/assets/ui/pickaxe.png' },
    { id: 'sword', name: 'Sword', icon: '/assets/ui/sword.png' },
    { id: 'shovel', name: 'Shovel', icon: '/assets/ui/shovel.png' },
    { id: 'water', name: 'Water', icon: '/assets/ui/water.png' },
    { id: 'rod', name: 'Rod', icon: '/assets/ui/rod.png' },
    { id: 'hammer', name: 'Build', icon: '/assets/ui/hammer.png' },
    { id: 'carry', name: 'Basket', icon: '/assets/ui/basket.png' },
  ];

  function renderHotbar(): void {
    if (!hotbarContainer) return;
    hotbarContainer.innerHTML = '';
    hotbarTools.forEach((tool, idx) => {
      const slot = document.createElement('button');
      const isActive = entities.activeTool === tool.id;
      const label = tool.id === 'hammer' ? BLOCK_DEFS[selectedBlock].name : tool.name;
      slot.className = `hotbar-slot${isActive ? ' active' : ''}`;
      slot.title = `${label} [${idx + 1}] — Left Click to use`;
      slot.style.cssText = 'display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; padding:3px; min-width:52px; height:52px;';
      slot.innerHTML = `
        <span class="slot-key">${idx + 1}</span>
        <img src="${tool.icon}" alt="${label}" style="width:22px; height:22px; image-rendering:pixelated;" />
        <span style="font-size:8.5px; font-weight:700; color:#451a03; max-width:48px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; line-height:1;">${label}</span>
      `;
      slot.onclick = () => {
        entities.activeTool = tool.id;
        renderHotbar();
        renderBuildPalette();
      };
      hotbarContainer.appendChild(slot);
    });
  }

  const BUILD_CATEGORIES: Record<'houses' | 'farms' | 'stations' | 'blocks', BlockType[]> = {
    houses: ['wood_floor', 'stone_wall', 'wood_wall', 'plaster_wall', 'brick_wall', 'window_wall', 'door_closed', 'roof_tile', 'carpet'],
    farms: ['grass', 'dirt', 'sand', 'bridge', 'fence', 'fence_gate_closed'],
    stations: ['bed', 'table', 'chair', 'bookshelf', 'chest', 'workbench', 'furnace', 'campfire', 'torch', 'anvil', 'signpost', 'potted_plant', 'lantern'],
    blocks: ['grass', 'dirt', 'stone', 'sand', 'snow', 'cobble_road', 'bridge', 'cliff_ladder'],
  };

  const buildTabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#build-category-tabs .build-tab-btn'));
  buildTabButtons.forEach((t) => {
    t.classList.remove('active');
    t.addEventListener('click', () => {
      const cat = t.dataset.cat as 'houses' | 'farms' | 'stations' | 'blocks' | undefined;
      if (!cat) return;
      buildCategory = buildCategory === cat ? 'all' : cat;
      buildTabButtons.forEach((b) => b.classList.toggle('active', b.dataset.cat === buildCategory));
      renderBuildPalette();
    });
  });

  function renderBuildPalette(): void {
    if (!buildGrid) return;
    buildGrid.innerHTML = '';
    const list = buildCategory === 'all' ? PLAYER_HOTBAR_BLOCKS : BUILD_CATEGORIES[buildCategory];
    list.forEach((type) => {
      const def = BLOCK_DEFS[type];
      const btn = document.createElement('button');
      const active = type === selectedBlock && entities.activeTool === 'hammer';
      btn.className = `build-item-btn${active ? ' active' : ''}`;
      btn.style.cssText = `
        display:flex; flex-direction:column; align-items:center; gap:4px; padding:6px;
        border-radius:6px; cursor:pointer; background:${active ? '#fde68a' : 'rgba(255,255,255,0.55)'};
        border:2px solid ${active ? '#b45309' : '#c4a47c'}; color:#451a03; font-size:10px; font-weight:700;
      `;
      btn.innerHTML = `
        <span style="width:20px; height:20px; border-radius:4px; background:${def.topColorFallback}; border:1px solid rgba(0,0,0,0.45);"></span>
        <span>${def.name}</span>
      `;
      btn.onclick = () => {
        selectedBlock = type;
        entities.activeTool = 'hammer';
        renderHotbar();
        renderBuildPalette();
      };
      buildGrid.appendChild(btn);
    });
  }

  function renderMinimap(): void {
    if (!radarCtx || !radarCanvas) return;
    const w = radarCanvas.width;
    const h = radarCanvas.height;
    radarCtx.fillStyle = '#1b2b34';
    radarCtx.fillRect(0, 0, w, h);

    const px = Math.floor(entities.player.x);
    const py = Math.floor(entities.player.y);
    const scale = 3;
    const halfW = Math.floor(w / (2 * scale));
    const halfH = Math.floor(h / (2 * scale));

    for (let dy = -halfH; dy <= halfH; dy++) {
      for (let dx = -halfW; dx <= halfW; dx++) {
        const cell = world.getTerrainCell(px + dx, py + dy);
        if (!cell) continue;
        let color = '#5ea84b';
        if (cell.waterLevel > 0) color = '#3b82f6';
        else if (cell.biome === 'autumn_forest') color = '#d97706';
        else if (cell.biome === 'beach' || cell.biome === 'desert_badlands') color = '#e5c983';
        else if (cell.biome === 'mountain_ridge') color = '#cbd5e1';
        else if (cell.biome === 'swamp_ruins') color = '#3f624d';
        else if (cell.biome === 'crystal_grove') color = '#9333ea';

        radarCtx.fillStyle = color;
        radarCtx.fillRect((dx + halfW) * scale, (dy + halfH) * scale, scale, scale);
      }
    }

    radarCtx.fillStyle = '#facc15';
    for (const n of entities.npcs) {
      const nx = Math.round((n.position.x - px + halfW) * scale);
      const ny = Math.round((n.position.y - py + halfH) * scale);
      if (nx >= 0 && nx < w && ny >= 0 && ny < h) radarCtx.fillRect(nx - 1, ny - 1, 2, 2);
    }
    radarCtx.fillStyle = '#38bdf8';
    for (const rp of entities.remotePlayers.values()) {
      const rx = Math.round((rp.x - px + halfW) * scale);
      const ry = Math.round((rp.y - py + halfH) * scale);
      if (rx >= 0 && rx < w && ry >= 0 && ry < h) radarCtx.fillRect(rx - 2, ry - 2, 4, 4);
    }

    radarCtx.fillStyle = '#ffffff';
    radarCtx.fillRect(halfW * scale - 2, halfH * scale - 2, 4, 4);
    radarCtx.strokeStyle = '#16a34a';
    radarCtx.lineWidth = 1;
    radarCtx.strokeRect(halfW * scale - 2, halfH * scale - 2, 4, 4);
  }

  // --- Wire ALL Toolbar & Modal Listeners ---
  function togglePause(force?: boolean): void {
    isPaused = force !== undefined ? force : !isPaused;
    if (isPaused) resetMobileInputState();
    pauseModal?.classList.toggle('hidden', !isPaused);
  }
  window.addEventListener('blur', resetMobileInputState);

  document.getElementById('btn-open-inventory')?.addEventListener('click', () => {
    invModal?.classList.toggle('hidden');
    if (invModal && !invModal.classList.contains('hidden')) renderInventoryModal();
  });
  document.getElementById('btn-close-inventory')?.addEventListener('click', () => invModal?.classList.add('hidden'));
  document.querySelectorAll<HTMLButtonElement>('.craft-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      craftCategory = (btn.dataset.category as any) || 'tools';
      document.querySelectorAll('.craft-tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderInventoryModal();
    });
  });

  document.getElementById('btn-toggle-objectives')?.addEventListener('click', () => {
    objectivesPanel?.classList.toggle('hidden');
    if (objectivesPanel && !objectivesPanel.classList.contains('hidden')) renderObjectives();
  });
  document.getElementById('btn-close-objectives')?.addEventListener('click', () => objectivesPanel?.classList.add('hidden'));

  document.getElementById('btn-toggle-mobile-controls')?.addEventListener('click', () => {
    mobileWrap.classList.toggle('hidden');
  });

  document.getElementById('btn-close-dialogue')?.addEventListener('click', () => dialogueModal?.classList.add('hidden'));
  document.getElementById('btn-close-chest')?.addEventListener('click', () => chestModal?.classList.add('hidden'));

  document.getElementById('btn-toggle-build')?.addEventListener('click', () => {
    buildPanel?.classList.toggle('hidden');
    if (buildPanel && !buildPanel.classList.contains('hidden')) {
      entities.activeTool = 'hammer';
      renderHotbar();
    }
    renderBuildPalette();
  });
  document.getElementById('btn-close-build')?.addEventListener('click', () => buildPanel?.classList.add('hidden'));

  document.getElementById('btn-toggle-audio')?.addEventListener('click', () => {
    const muted = audio.toggleMute();
    showToast(muted ? 'Audio muted' : 'Audio unmuted');
  });
  // --- Cross-Browser Automatic Fullscreen (Desktop Chrome + Android Chrome + WebKit fallback) ---
  let userExitedFullscreen = false;
  let autoFullscreenBound = false;

  function getFullscreenElement(): Element | null {
    return document.fullscreenElement || (document as any).webkitFullscreenElement || null;
  }

  function requestAppFullscreen(): Promise<void> {
    if (getFullscreenElement()) return Promise.resolve();
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: fullscreen)').matches ||
      Boolean((window.navigator as any).standalone);
    if (isStandalone) return Promise.resolve();

    try {
      if (typeof el.requestFullscreen === 'function') {
        return el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions)
          .then(() => tryLockLandscape())
          .catch(() => {
            return el.requestFullscreen()
              .then(() => tryLockLandscape())
              .catch(() => {});
          });
      }
      if (typeof el.webkitRequestFullscreen === 'function') {
        return Promise.resolve(el.webkitRequestFullscreen())
          .then(() => tryLockLandscape())
          .catch(() => {});
      }
    } catch {
      // Blocked until user gesture or unsupported (e.g., iOS Safari non-standalone)
    }
    return Promise.resolve();
  }

  function exitAppFullscreen(): Promise<void> {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    try {
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        return document.exitFullscreen().catch(() => {});
      }
      if (doc.webkitFullscreenElement && typeof doc.webkitExitFullscreen === 'function') {
        return Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
      }
    } catch {
      // Ignore
    }
    return Promise.resolve();
  }

  function bindAutoFullscreenFallback(): void {
    if (autoFullscreenBound) return;
    autoFullscreenBound = true;
    const onFirstGesture = (ev: Event) => {
      if (userExitedFullscreen || getFullscreenElement()) return;
      const target = ev.target as HTMLElement | null;
      if (target?.closest?.('#btn-toggle-fullscreen, #mob-rotate-dismiss-btn')) return;
      void requestAppFullscreen().then(() => {
        if (getFullscreenElement()) {
          window.removeEventListener('pointerdown', onFirstGesture, true);
          window.removeEventListener('keydown', onFirstGesture, true);
          window.removeEventListener('touchend', onFirstGesture, true);
        }
      });
    };
    window.addEventListener('pointerdown', onFirstGesture, true);
    window.addEventListener('keydown', onFirstGesture, true);
    window.addEventListener('touchend', onFirstGesture, true);
  }

  function tryLockLandscape(): void {
    if (!isMobilePhone()) return;
    try {
      const ori = (screen as Screen & { orientation?: { lock?: (mode: string) => Promise<void> } }).orientation;
      if (ori && typeof ori.lock === 'function') {
        ori.lock('landscape').catch(() => {
          // Requires fullscreen or unsupported (e.g. iOS Safari)
        });
      }
    } catch {
      // Ignore
    }
  }

  // Phone-only rotate-to-landscape overlay (shown only while a phone is held in portrait)
  let rotateOverlayDismissed = false;
  const rotateOverlay = document.createElement('div');
  rotateOverlay.id = 'v2-rotate-overlay';
  rotateOverlay.className = 'hidden';
  rotateOverlay.innerHTML = `
    <div class="mob-rotate-icon" aria-hidden="true"></div>
    <h2 class="mob-rotate-title">Play in Landscape Fullscreen</h2>
    <p class="mob-rotate-sub">Tap below or rotate your phone sideways for the full game view and controls.</p>
    <button id="mob-rotate-enter-btn" class="mob-rotate-btn" type="button">Enter Fullscreen Landscape</button>
    <button id="mob-rotate-dismiss-btn" class="mob-rotate-dismiss" type="button">Continue anyway</button>
  `;
  document.body.appendChild(rotateOverlay);

  function updateRotateOverlay(): void {
    const isPortrait = window.innerHeight > window.innerWidth;
    const shouldShow = isMobilePhone() && isPortrait && !rotateOverlayDismissed;
    rotateOverlay.classList.toggle('hidden', !shouldShow);
  }

  document.getElementById('mob-rotate-enter-btn')?.addEventListener('click', () => {
    userExitedFullscreen = false;
    void requestAppFullscreen().then(() => {
      tryLockLandscape();
      updateRotateOverlay();
    });
  });
  document.getElementById('mob-rotate-dismiss-btn')?.addEventListener('click', () => {
    rotateOverlayDismissed = true;
    rotateOverlay.classList.add('hidden');
  });

  window.addEventListener('resize', updateRotateOverlay);
  window.addEventListener('orientationchange', () => {
    updateRotateOverlay();
    setTimeout(() => {
      resize();
      updateRotateOverlay();
    }, 180);
  });
  updateRotateOverlay();

  const onFullscreenChange = () => {
    if (getFullscreenElement()) tryLockLandscape();
    resize();
    updateRotateOverlay();
    setTimeout(() => {
      resize();
      updateRotateOverlay();
    }, 140);
  };
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);

  document.getElementById('btn-toggle-fullscreen')?.addEventListener('click', () => {
    if (!getFullscreenElement()) {
      userExitedFullscreen = false;
      void requestAppFullscreen();
    } else {
      userExitedFullscreen = true;
      void exitAppFullscreen();
    }
  });
  document.getElementById('btn-open-pause')?.addEventListener('click', () => togglePause(true));
  document.getElementById('btn-close-pause')?.addEventListener('click', () => togglePause(false));
  document.getElementById('btn-resume-game')?.addEventListener('click', () => togglePause(false));

  document.getElementById('btn-save-game')?.addEventListener('click', () => {
    const ok = inventory.saveToLocalStorage(buildSaveState());
    showToast(ok ? 'World saved!' : 'Save failed (storage full)');
  });
  document.getElementById('btn-load-game')?.addEventListener('click', () => {
    const save = inventory.loadFromLocalStorage();
    if (!save) {
      showToast('No saved world found.');
      return;
    }
    applySaveState(save);
    togglePause(false);
  });

  document.getElementById('btn-reset-game')?.addEventListener('click', () => {
    const newSeed = `sunnyside-${Math.floor(Math.random() * 100000)}`;
    world.regenerate(newSeed, false);
    world.ensureChunksAround(18, 12, 3);
    entities.resetForWorld(world);
    inventory.seedStarterItems();
    systems.crops.clear();
    cam.x = entities.player.x * TILE_SIZE;
    cam.y = entities.player.y * TILE_SIZE - entities.player.z * HEIGHT_STEP;
    togglePause(false);
    showToast(`Generated new world: ${newSeed}`);
  });

  document.getElementById('btn-respawn')?.addEventListener('click', () => {
    gameoverModal?.classList.add('hidden');
    entities.respawnPlayer(world, inventory.bedSpawn);
    cam.x = entities.player.x * TILE_SIZE;
    cam.y = entities.player.y * TILE_SIZE - entities.player.z * HEIGHT_STEP;
    showToast(inventory.bedSpawn ? 'Respawned at your bed!' : 'Respawned at the village!');
  });

  document.getElementById('btn-menu-settings')?.addEventListener('click', () => togglePause(true));

  // --- Interact Handler ([E] key) ---
  let shownShaftTip = false;
  let digState: { tileX: number; tileY: number; topZ: number; elapsed: number; duration: number } | null = null;
  let digSwingTimer = 0;

  function resolveDigDropId(blockType: BlockType): string {
    if (blockType === 'ore_coal') return 'coal';
    if (blockType === 'ore_iron') return 'iron_ore';
    if (blockType === 'ore_gold') return 'gold_ore';
    if (
      blockType === 'dirt' ||
      blockType === 'grass' ||
      blockType === 'tilled_soil' ||
      blockType === 'dirt_path' ||
      blockType === 'mud' ||
      blockType === 'magic_grass'
    ) return 'dirt';
    if (blockType === 'sand') return 'sand';
    if (
      blockType === 'wood_floor' ||
      blockType === 'wood_wall' ||
      blockType === 'fence' ||
      blockType === 'door_closed' ||
      blockType === 'door_open' ||
      blockType === 'bridge' ||
      blockType === 'pier'
    ) return 'wood';
    return 'stone';
  }

  function completeDigBlock(tx: number, ty: number, topZ: number): void {
    const topBlock = world.blockMap.getBlock(tx, ty, topZ);
    if (!topBlock) return;
    if (topZ <= 0) {
      showToast('Hit bedrock!');
      return;
    }
    if (!world.removeTopBlock(tx, ty, 'player')) return;
    audio.playBlockBreak();
    const dropId = resolveDigDropId(topBlock.type);
    const wx = tx + 0.5;
    const wy = ty + 0.5;
    inventory.spawnDrop(dropId, 1, wx, wy, Math.max(0, topZ - 1));
    if (dropId === 'stone' && topZ <= 4 && Math.random() < 0.12) {
      inventory.spawnDrop('coal', 1, wx, wy, Math.max(0, topZ - 1));
    }
    const cell = world.getTerrainCell(tx, ty);
    if (!shownShaftTip && cell && topZ - 1 < cell.height - 1) {
      shownShaftTip = true;
      showToast('Excavating shaft! Place Mine Ladder / Rope (Build → Blocks) to climb out.');
    }
    const q = inventory.advanceQuest('q_mine_block', 1);
    if (q.completed && q.reward) showToast(`Quest Complete: ${q.reward.title}!`);
    entities.spawnVfx('vfx_dust_general', wx, wy, Math.max(0, topZ - 1), 8, 0.06, 1.4);
    netClient?.sendAction({ type: 'removeBlock', tx, ty, tz: topZ, authoritative: Boolean(netClient.isHost) });
  }

  function getDigTargetTile(): { tileX: number; tileY: number; topZ: number } | null {
    // Prefer hovered tile if within reach; otherwise target 1 tile ahead along 8-dir movement angle
    if (hover) {
      const dist = Math.hypot(hover.tileX + 0.5 - entities.player.x, hover.tileY + 0.5 - entities.player.y);
      if (dist <= 3.0) {
        const tz = world.blockMap.getColumnTopZ(hover.tileX, hover.tileY);
        if (tz >= 0) return { tileX: hover.tileX, tileY: hover.tileY, topZ: tz };
      }
    }
    const fx = Math.floor(entities.player.x + Math.cos(entities.facingAngle) * 1.0);
    const fy = Math.floor(entities.player.y + Math.sin(entities.facingAngle) * 1.0);
    const tz = world.blockMap.getColumnTopZ(fx, fy);
    if (tz >= 0) return { tileX: fx, tileY: fy, topZ: tz };
    return null;
  }

  function performDirectionalToolHit(tool: typeof entities.activeTool): boolean {
    const tier = getEquippedToolTier(tool, (id) => inventory.countItem(id));
    const dmg = getToolHitDamage(tool, tier);
    if (dmg <= 0) return false;
    const angle = entities.facingAngle;
    const ax = entities.player.x;
    const ay = entities.player.y;
    const aimX = ax + Math.cos(angle) * HIT_CONE_RADIUS * 0.7;
    const aimY = ay + Math.sin(angle) * HIT_CONE_RADIUS * 0.7;
    const cone = { angle, radius: HIT_CONE_RADIUS, halfArcRad: HIT_CONE_HALF_ARC_RAD };

    const hit = entities.damageNearbyEnemies(
      aimX,
      aimY,
      dmg,
      ax,
      ay,
      'local',
      !netClient || netClient.isHost,
      world,
      cone,
    );
    if (hit && netClient && !netClient.isHost) {
      netClient.sendAction({ type: 'attackAt', wx: aimX, wy: aimY, dmg, ax, ay });
    }

    // Any tool can also strike trees inside the 30° / 1.5-block cone (axe hits hardest)
    const treeDmg = tool === 'axe' ? Math.max(3, Math.round(dmg / 4)) : Math.max(1, Math.round(dmg / 8));
    const nearProps = world.getPropsInBounds(
      Math.floor(ax) - 2,
      Math.floor(ax) + 2,
      Math.floor(ay) - 2,
      Math.floor(ay) + 2,
    );
    const tree = nearProps.find(
      (pr) =>
        (pr.type.includes('tree') || pr.type === 'conifer') &&
        isTargetInHitCone(ax, ay, pr.x + 0.5, pr.y + 0.5, angle, HIT_CONE_RADIUS, HIT_CONE_HALF_ARC_RAD),
    );
    if (tree) {
      const res = systems.hitTree(tree.id, treeDmg);
      entities.spawnVfx('vfx_dust_general', tree.x + 0.5, tree.y + 0.5, tree.z, 8, 0.06, 1.4);
      if (res.felled) {
        inventory.spawnDrop('wood', 3 + Math.floor(Math.random() * 2), tree.x + 0.5, tree.y + 0.5, tree.z);
        inventory.spawnDrop('sapling', 1, tree.x + 0.5, tree.y + 0.5, tree.z);
        const q = inventory.advanceQuest('q_chop_tree', 1);
        if (q.completed && q.reward) showToast(`Quest Complete: ${q.reward.title}!`);
        netClient?.sendAction({ type: 'removeProp', propId: tree.id, tx: tree.x, ty: tree.y });
      }
      return true;
    }
    return hit;
  }
  function handleInteract(): void {
    if (interactCooldown > 0 || entities.isDead) return;
    interactCooldown = 0.25;

    // 0. Coracle boat disembark / board / pickup
    if (entities.player.inBoat) {
      if (entities.disembarkCoracle(world)) {
        audio.playSplash();
        showToast('Disembarked! Coracle moored in water.');
      } else {
        showToast('Sail closer to shore to disembark!');
      }
      return;
    }

    const nearBoat = entities.findNearestCoracle(entities.player.x, entities.player.y, 2.8);
    if (nearBoat && !nearBoat.occupiedBy) {
      if (keys.has('ShiftLeft') || keys.has('ShiftRight') || mobileShift) {
        entities.removeCoracle(nearBoat.id);
        inventory.addItem('coracle', 1);
        audio.playPickup();
        showToast('Picked up Coracle Boat.');
      } else {
        entities.boardCoracle(nearBoat, world);
        audio.playSplash();
        showToast('Sailing! WASD to sail, Fishing Rod to fish, E near shore to exit.');
      }
      return;
    }

    // 1. Check nearby hovered/facing interactive block (doors, gates, chests, beds, signs, stations)
    const tx = hover?.tileX ?? Math.floor(entities.player.x);
    const ty = hover?.tileY ?? Math.floor(entities.player.y);
    const distToHover = Math.hypot(tx + 0.5 - entities.player.x, ty + 0.5 - entities.player.y);
    if (distToHover <= 3.0) {
      const topZ = world.blockMap.getColumnTopZ(tx, ty);
      const topBlock = topZ >= 0 ? world.blockMap.getBlock(tx, ty, topZ) : undefined;

      // Harvest mature crop
      const harvested = systems.harvestCrop(tx, ty);
      if (harvested) {
        inventory.spawnDrop(harvested.crop, 1 + Math.floor(Math.random() * 2), tx + 0.5, ty + 0.5, harvested.z);
        const seedId = `seeds_${harvested.crop}`;
        if (ITEM_DEFS[seedId]) inventory.spawnDrop(seedId, 1, tx + 0.5, ty + 0.5, harvested.z);
        audio.playPickup();
        const q = inventory.advanceQuest('q_plant_crop', 1);
        if (q.completed && q.reward) showToast(`Quest Complete: ${q.reward.title}!`);
        return;
      }

      if (topBlock) {
        if (topBlock.type === 'door_closed' || topBlock.type === 'door_open') {
          const nextType: BlockType = topBlock.type === 'door_closed' ? 'door_open' : 'door_closed';
          world.placeBlock(nextType, tx, ty, topZ, 'player', { allowOverwrite: true, skipSupportCheck: true });
          audio.playDoorCreak();
          netClient?.sendAction({ type: 'placeBlock', blockType: nextType, tx, ty, tz: topZ, authoritative: Boolean(netClient.isHost) });
          return;
        }
        if (topBlock.type === 'fence_gate_closed' || topBlock.type === 'fence_gate_open') {
          const nextType: BlockType = topBlock.type === 'fence_gate_closed' ? 'fence_gate_open' : 'fence_gate_closed';
          world.placeBlock(nextType, tx, ty, topZ, 'player', { allowOverwrite: true, skipSupportCheck: true });
          audio.playDoorCreak();
          netClient?.sendAction({ type: 'placeBlock', blockType: nextType, tx, ty, tz: topZ, authoritative: Boolean(netClient.isHost) });
          return;
        }
        if (topBlock.type === 'chest') {
          openChestModal(`${tx},${ty},${topZ}`);
          audio.playUiClick();
          return;
        }
        if (topBlock.type === 'bed') {
          inventory.bedSpawn = { x: tx + 0.5, y: ty + 0.5, z: topZ + 1 };
          const h = (gameMinutes / 60) % 24;
          if (h >= 19 || h < 5) {
            gameMinutes = 6 * 60 + 30;
            entities.player.health = entities.player.maxHealth;
            entities.playerEntity.health = entities.player.maxHealth;
            showToast('Slept through the night! Spawn point set.');
          } else {
            showToast('Bed spawn point updated!');
          }
          audio.playHeartChime();
          return;
        }
        if (topBlock.type === 'workbench' || topBlock.type === 'furnace' || topBlock.type === 'anvil') {
          invModal?.classList.remove('hidden');
          renderInventoryModal();
          return;
        }
        if (topBlock.type === 'signpost') {
          const sk = `${tx},${ty},${topZ}`;
          const prev = inventory.signs.get(sk) ?? '';
          const next = window.prompt('Signpost message:', prev);
          if (next !== null) inventory.signs.set(sk, next.slice(0, 60));
          return;
        }
      }
    }

    // Launch a new Coracle Boat if near water and carrying one
    if (inventory.countItem('coracle') > 0) {
      const waterTarget = entities.findNearestWaterTile(entities.player.x, entities.player.y, world, 2);
      if (waterTarget) {
        inventory.removeItem('coracle', 1);
        const boat = entities.spawnCoracle(waterTarget.tx + 0.5, waterTarget.ty + 0.5, waterTarget.waterLevel);
        entities.boardCoracle(boat, world);
        audio.playSplash();
        showToast('Launched Coracle Boat! Sail rivers & oceans, fish, or press E at shore.');
        return;
      }
    }

    // 2. Otherwise pet animal / talk to NPC
    entities.triggerAction('DOING');
    audio.playHeartChime();
    netClient?.sendAction({ type: 'playerAnim', anim: 'DOING', x: entities.player.x, y: entities.player.y });
  }

  // --- Execute Active Tool Action ---
  // • Block placement (hammer): uses clicked tile's UPPER face (no floating preview)
  // • Fishing rod: uses clicked water tile
  // • All other tools: directional 8-dir 30° (±15°) cone, 1.5-block radius from foot (ignores click pos)
  // • Digging/mining: handled continuously by hold-to-dig in the frame loop
  function executeActiveTool(isShift: boolean): void {
    if (toolCooldown > 0 || entities.isDead) return;
    const tool = entities.activeTool;
    const def = TOOL_DEFS[tool];

    // 1. Fishing rod keeps click-based water casting
    if (tool === 'rod') {
      if (!hover) return;
      const worldX = hover.tileX + 0.5;
      const worldY = hover.tileY + 0.5;
      const dist = Math.hypot(worldX - entities.player.x, worldY - entities.player.y);
      if (dist > def.range + 1.5) return;
      const waterCell = world.getTerrainCell(hover.tileX, hover.tileY);
      if (waterCell && waterCell.waterLevel > 0) {
        toolCooldown = def.cooldown;
        if (def.staminaCost > 0 && !inventory.creativeMode) {
          entities.player.stamina = Math.max(0, entities.player.stamina - def.staminaCost);
        }
        entities.playerEntity.anim.flipX = worldX < entities.playerEntity.position.x;
        if (entities.fishingState === 'NONE') {
          audio.playCast();
          setTimeout(() => audio.playSplash(), 180);
          entities.fishingState = 'CASTING';
          entities.fishingTimer = 0.7;
          entities.fishingBobber = { x: worldX, y: worldY, z: waterCell.waterLevel };
          entities.playerEntity.anim.currentFrame = 0;
          entities.playerEntity.anim.frameTimer = 0;
          entities.spawnVfx('vfx_glint_2', worldX, worldY, hover.targetZ, 4, 0.08, 1.5);
        }
        netClient?.sendAction({ type: 'playerAnim', anim: 'CASTING', x: entities.player.x, y: entities.player.y });
      }
      return;
    }

    // 2. Active block equipped (hammer): click places on clicked tile's UPPER face
    if (tool === 'hammer') {
      if (!hover) return;
      if (isShift) {
        // Shift+hold with hammer digs using hold-to-dig timer in frame loop
        return;
      }
      if (hover.canPlace) {
        toolCooldown = def.cooldown;
        const worldX = hover.tileX + 0.5;
        const worldY = hover.tileY + 0.5;
        const placed = world.placeBlock(selectedBlock, hover.tileX, hover.tileY, hover.targetZ, 'player');
        if (placed.ok) {
          audio.playBuild();
          const q = inventory.advanceQuest('q_build_block', 1);
          if (q.completed && q.reward) showToast(`Quest Complete: ${q.reward.title}!`);
          entities.spawnVfx('vfx_glint_2', worldX, worldY, hover.targetZ + 1, 4, 0.06, 1.4);
          entities.triggerAction('HAMMERING');
          netClient?.sendAction({ type: 'placeBlock', blockType: selectedBlock, tx: hover.tileX, ty: hover.tileY, tz: hover.targetZ, authoritative: Boolean(netClient.isHost) });
        }
      }
      return;
    }

    // 3. All other tools: ignore click position — hit in 8-direction 30° (±15°) cone, 1.5-block radius
    toolCooldown = def.cooldown;
    if (def.staminaCost > 0 && !inventory.creativeMode) {
      entities.player.stamina = Math.max(0, entities.player.stamina - def.staminaCost);
    }
    const facingCos = Math.cos(entities.facingAngle);
    if (Math.abs(facingCos) > 0.01) {
      entities.playerEntity.anim.flipX = facingCos < 0;
    }

    const anim: 'AXE' | 'MINING' | 'DIG' | 'ATTACK' | 'WATERING' | 'HAMMERING' | 'CASTING' | 'DOING' = def.animName;
    if (tool === 'axe') {
      audio.playChop();
    } else if (tool === 'pickaxe') {
      audio.playMine();
    } else if (tool === 'sword') {
      audio.playSwing();
    } else if (tool === 'shovel') {
      audio.playDig();
      // Quick tap tills / plants at the tile ahead along movement direction (holding digs block!)
      const fx = Math.floor(entities.player.x + Math.cos(entities.facingAngle) * 1.0);
      const fy = Math.floor(entities.player.y + Math.sin(entities.facingAngle) * 1.0);
      const c = world.getTerrainCell(fx, fy);
      if (c && c.waterLevel === 0 && !isShift) {
        const topZ = world.blockMap.getColumnTopZ(fx, fy);
        const topBlock = topZ >= 0 ? world.blockMap.getBlock(fx, fy, topZ) : undefined;
        if (topBlock?.type === 'tilled_soil' && !systems.crops.has(systems.cropKey(fx, fy))) {
          const seedSlot = inventory.bag.find((s) => s && ITEM_DEFS[s.itemId]?.category === 'seed' && ITEM_DEFS[s.itemId]?.cropId);
          if (seedSlot) {
            const cropId = ITEM_DEFS[seedSlot.itemId].cropId as CropType;
            inventory.removeItem(seedSlot.itemId, 1);
            systems.plantCrop(fx, fy, topZ + 1, cropId);
            showToast(`Planted ${cropId}!`);
          }
        } else if (topBlock && (topBlock.type === 'grass' || topBlock.type === 'dirt')) {
          const placed = world.placeBlock('tilled_soil', fx, fy, Math.max(0, topZ), 'player', { allowOverwrite: true });
          if (placed.ok) {
            entities.spawnVfx('vfx_dust_general', fx + 0.5, fy + 0.5, Math.max(1, topZ + 1), 6, 0.06, 1.1);
            netClient?.sendAction({ type: 'placeBlock', blockType: 'tilled_soil', tx: fx, ty: fy, tz: Math.max(0, topZ), authoritative: Boolean(netClient.isHost) });
          }
        }
      }
    } else if (tool === 'water') {
      audio.playWater();
      const fx = Math.floor(entities.player.x + Math.cos(entities.facingAngle) * 1.0);
      const fy = Math.floor(entities.player.y + Math.sin(entities.facingAngle) * 1.0);
      if (systems.waterCrop(fx, fy)) {
        showToast('Crop watered!');
      }
      entities.spawnVfx('vfx_glint_1', fx + 0.5, fy + 0.5, entities.player.z, 6, 0.08, 1.5);
    } else if (tool === 'carry') {
      handleInteract();
      performDirectionalToolHit(tool);
      return;
    }

    // Any tool can hit entities/trees in the 30° (±15°) cone within 1.5 blocks
    performDirectionalToolHit(tool);

    entities.triggerAction(anim);
    netClient?.sendAction({ type: 'playerAnim', anim, x: entities.player.x, y: entities.player.y });
  }

  // --- Keyboard & Mouse Input ---
  const keys = new Set<string>();
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let camStartX = 0;
  let camStartY = 0;

  window.addEventListener('keydown', (e) => {
    if (!gameStarted || document.activeElement?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      // Close open overlays before opening pause
      if (invModal && !invModal.classList.contains('hidden')) { invModal.classList.add('hidden'); return; }
      if (dialogueModal && !dialogueModal.classList.contains('hidden')) { dialogueModal.classList.add('hidden'); return; }
      if (chestModal && !chestModal.classList.contains('hidden')) { chestModal.classList.add('hidden'); return; }
      togglePause();
      return;
    }
    if (isPaused) return;

    if (k === 'enter' || k === '/') {
      e.preventDefault();
      chatInput.classList.remove('hidden');
      chatInput.value = k === '/' ? '/' : '';
      chatInput.focus();
      return;
    }
    keys.add(k);

    if (e.key >= '1' && e.key <= '8') {
      const idx = Number(e.key) - 1;
      if (idx < hotbarTools.length) {
        entities.activeTool = hotbarTools[idx].id;
        renderHotbar();
        renderBuildPalette();
      }
    }
    if (k === 'i' || k === 'c') {
      invModal?.classList.toggle('hidden');
      if (invModal && !invModal.classList.contains('hidden')) renderInventoryModal();
    }
    if (k === 'o') {
      objectivesPanel?.classList.toggle('hidden');
      if (objectivesPanel && !objectivesPanel.classList.contains('hidden')) renderObjectives();
    }
    if (k === 'b') {
      buildPanel?.classList.toggle('hidden');
      if (buildPanel && !buildPanel.classList.contains('hidden')) {
        entities.activeTool = 'hammer';
        renderHotbar();
      }
      renderBuildPalette();
    }
    if (k === 't') {
      const emotes = ['👋', '❤️', '👍', '😄', '❗', '❓'];
      const em = emotes[emoteIdx++ % emotes.length];
      systems.addBubble('local', 'chat', em, 2.5);
      netClient?.sendAction({ type: 'emote', text: em });
    }
    if (k === 'm') audio.toggleMute();
    if (k === 'p') followPlayer = !followPlayer;
    if (k === 'r') {
      if (entities.triggerRoll()) {
        netClient?.sendAction({ type: 'playerAnim', anim: 'ROLL', x: entities.player.x, y: entities.player.y });
      }
    }
    if (k === 'f') entities.feedOrEat();
    if (k === 'q' || k === 'g') entities.playerEntity.isGuarding = true;
    if (k === 'e') handleInteract();
    if (k === ' ') {
      e.preventDefault();
      if (entities.playerEntity.jump()) {
        audio.playJump();
        netClient?.sendAction({ type: 'playerAnim', anim: 'JUMP', x: entities.player.x, y: entities.player.y });
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    keys.delete(k);
    if (k === 'q' || k === 'g') entities.playerEntity.isGuarding = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('mousedown', (e) => {
    if (!gameStarted || isPaused) return;
    // Alt+Click drops a pulsing map ping!
    if (e.altKey && hover) {
      systems.addPing(hover.tileX + 0.5, hover.tileY + 0.5, hover.targetZ, entities.player.name);
      audio.playUiClick();
      netClient?.sendAction({ type: 'ping', x: hover.tileX + 0.5, y: hover.tileY + 0.5, z: hover.targetZ, author: entities.player.name });
      return;
    }
    // Middle-click: Eyedropper in build mode, or camera pan
    if (e.button === 1) {
      if (entities.activeTool === 'hammer' && hover) {
        const tz = world.blockMap.getColumnTopZ(hover.tileX, hover.tileY);
        const tb = tz >= 0 ? world.blockMap.getBlock(hover.tileX, hover.tileY, tz) : undefined;
        if (tb && BLOCK_DEFS[tb.type].placeableByPlayer) {
          selectedBlock = tb.type;
          renderHotbar();
          renderBuildPalette();
          showToast(`Picked ${BLOCK_DEFS[tb.type].name}`);
          return;
        }
      }
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      camStartX = cam.x;
      camStartY = cam.y;
      return;
    }
    if (e.button === 2) {
      entities.playerEntity.isGuarding = true;
      return;
    }
    if (e.button === 0) {
      isMouseDown = true;
      executeActiveTool(e.shiftKey);
    }
  });

  window.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
    if (isDragging) {
      cam.x = camStartX - (e.clientX - dragStartX) / cam.zoom;
      cam.y = camStartY - (e.clientY - dragStartY) / cam.zoom;
    }
  });

  window.addEventListener('mouseup', () => {
    isDragging = false;
    isMouseDown = false;
    entities.playerEntity.isGuarding = false;
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      cam.zoom = Math.max(0.45, Math.min(2.6, cam.zoom * factor));
    },
    { passive: false }
  );

  // --- Screen Touch as Mouse (1-finger aim + tap/hold action, 2-finger pinch zoom) ---
  function updateHoverFromScreen(screenX: number, screenY: number): void {
    mouseX = screenX;
    mouseY = screenY;
    const { tileX, tileY } = renderer.screenToWorldTile(screenX, screenY, cam, world);
    const topZ = world.blockMap.getColumnTopZ(tileX, tileY);
    const cell = world.getTerrainCell(tileX, tileY);
    const waterLevel = cell?.waterLevel ?? 0;
    const isWaterDeck =
      waterLevel > 0 &&
      topZ < waterLevel &&
      (selectedBlock === 'bridge' || selectedBlock === 'pier');
    const targetZ = isWaterDeck ? waterLevel : Math.max(0, topZ + 1);
    const check = world.blockMap.canPlaceBlock(selectedBlock, tileX, tileY, targetZ, { waterLevel });
    const standingHere =
      Math.floor(entities.player.x) === tileX &&
      Math.floor(entities.player.y) === tileY;
    const blocksSelf = standingHere && !BLOCK_DEFS[selectedBlock].walkableTop;
    hover = {
      tileX,
      tileY,
      targetZ,
      canPlace: check.ok && !blocksSelf,
      reason: blocksSelf ? 'Move off tile to build wall' : check.reason,
      isWaterDeck,
    };
  }

  canvas.addEventListener(
    'touchstart',
    (e) => {
      if (!gameStarted || isPaused) return;
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        activeCanvasTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
      }
      if (activeCanvasTouches.size === 1) {
        const t = e.changedTouches[0];
        touchAimPointerId = t.identifier;
        updateHoverFromScreen(t.clientX, t.clientY);
        isTouchActionDown = true;
        executeActiveTool(mobileShift || keys.has('shift'));
      } else if (activeCanvasTouches.size >= 2) {
        // Two-finger pinch cancels active tool hold
        isTouchActionDown = false;
        const pts = Array.from(activeCanvasTouches.values());
        pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        pinchStartZoom = cam.zoom;
      }
    },
    { passive: false }
  );

  canvas.addEventListener(
    'touchmove',
    (e) => {
      if (!gameStarted || isPaused) return;
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        activeCanvasTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
      }
      if (activeCanvasTouches.size === 1 && touchAimPointerId !== null) {
        const pt = activeCanvasTouches.get(touchAimPointerId);
        if (pt) updateHoverFromScreen(pt.x, pt.y);
      } else if (activeCanvasTouches.size >= 2 && pinchStartDist && pinchStartDist > 10) {
        const pts = Array.from(activeCanvasTouches.values());
        const d = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        cam.zoom = Math.max(0.45, Math.min(2.6, pinchStartZoom * (d / pinchStartDist)));
      }
    },
    { passive: false }
  );

  const onCanvasTouchEnd = (e: TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      activeCanvasTouches.delete(t.identifier);
      if (t.identifier === touchAimPointerId) {
        touchAimPointerId = null;
        isTouchActionDown = false;
      }
    }
    if (activeCanvasTouches.size < 2) {
      pinchStartDist = null;
    }
  };
  canvas.addEventListener('touchend', onCanvasTouchEnd, { passive: true });
  canvas.addEventListener('touchcancel', onCanvasTouchEnd, { passive: true });

  // --- Main Menu Integration ---
  function enterGameView(): void {
    document.querySelectorAll('.view-panel').forEach((el) => el.classList.remove('active'));
    gameView?.classList.add('active');
    resize();
    // Pre-open spawn safety gate: ensure chunks loaded and player is never trapped!
    world.ensureChunksAround(Math.floor(entities.player.x), Math.floor(entities.player.y), 3);
    entities.ensurePlayerNotStuck(world);
    cam.x = entities.player.x * TILE_SIZE;
    cam.y = entities.player.y * TILE_SIZE - entities.player.z * HEIGHT_STEP;
    gameStarted = true;
    // Automatically show mobile controls ONLY on mobile phones
    if (isMobilePhone()) {
      mobileWrap.classList.remove('hidden');
    } else {
      mobileWrap.classList.add('hidden');
    }
    // Automatically enter fullscreen on Chrome & mobile (uses the Start click user gesture, plus first-tap fallback)
    if (!userExitedFullscreen) {
      void requestAppFullscreen();
      bindAutoFullscreenFallback();
    }
    renderHotbar();
    renderBuildPalette();
    renderObjectives();
    updateSurvivalHud();
  }

  mainMenu.setOnStartGame(async (mode, inviteCode) => {
    enterGameView();
    if (mode === 'multi' || mode === 'stream') {
      await startMultiplayer(inviteCode);
    }
  });

  if (loadingBar) loadingBar.style.width = '100%';
  if (loadingText) loadingText.textContent = 'Ready!';
  loadingScreen?.classList.add('hidden');

  // Expose V2 state for automated testing / inspection
  (window as any).__v2 = {
    world,
    renderer,
    cam,
    entities,
    inventory,
    systems,
    generateProceduralHouse,
    startMultiplayer,
    enterGameView,
    getNetClient: () => netClient,
    setTimeAndWeather: (mins?: number, nextWeather?: WeatherType) => {
      if (typeof mins === 'number') gameMinutes = ((mins % (24 * 60)) + 24 * 60) % (24 * 60);
      if (nextWeather) weather = nextWeather;
    },
    getEnvironment: () => ({ gameMinutes, weather }),
    getOptimizationStats: () => ({
      ...renderer.chunkManager.getStats(),
      pendingAsyncChunkGen: world.getPendingChunkCount(),
      totalWorldBlocks: world.blockMap.getBlockCount(),
    }),
  };

  const params = new URLSearchParams(window.location.search);
  if (params.get('autostart') === '1') {
    mainMenu.hideMenu();
    enterGameView();
  }

  // --- Main Game Loop ---
  let lastTime = performance.now();
  let hudTick = 0;
  let minimapTick = 0;
  let gameMinutes = 8 * 60 + 30;
  let weather: WeatherType = 'clear';
  let weatherTimer = 50;
  let stormFlash = 0;

  function frame(now: number): void {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (gameStarted && !isPaused) {
      if (toolCooldown > 0) toolCooldown = Math.max(0, toolCooldown - dt);
      if (interactCooldown > 0) interactCooldown = Math.max(0, interactCooldown - dt);

      // Hold-to-dig / mine progress + smooth hold-to-use repeat (mouse or touch)
      const isHoldingAction = isMouseDown || isTouchActionDown;
      const activeTool = entities.activeTool;
      const isShiftHeld = mobileShift || keys.has('shift');
      const canDigWithTool =
        activeTool !== 'rod' &&
        activeTool !== 'water' &&
        (activeTool !== 'hammer' || isShiftHeld);

      if (isHoldingAction && canDigWithTool && !entities.isDead) {
        const target = getDigTargetTile();
        if (target && target.topZ > 0) {
          const topBlock = world.blockMap.getBlock(target.tileX, target.tileY, target.topZ);
          if (topBlock) {
            const tier = getEquippedToolTier(activeTool, (id) => inventory.countItem(id));
            const duration = getBlockDigDuration(topBlock.type, activeTool, tier);
            if (
              !digState ||
              digState.tileX !== target.tileX ||
              digState.tileY !== target.tileY ||
              digState.topZ !== target.topZ
            ) {
              digState = {
                tileX: target.tileX,
                tileY: target.tileY,
                topZ: target.topZ,
                elapsed: 0,
                duration,
              };
            } else {
              digState.duration = duration;
              digState.elapsed += dt;
            }

            digSwingTimer -= dt;
            if (digSwingTimer <= 0) {
              digSwingTimer = TOOL_DEFS[activeTool].cooldown;
              entities.triggerAction(TOOL_DEFS[activeTool].animName);
              entities.spawnVfx('vfx_dust_general', target.tileX + 0.5, target.tileY + 0.5, Math.max(0, target.topZ - 1), 3, 0.04, 0.9);
            }

            if (digState.elapsed >= digState.duration) {
              completeDigBlock(digState.tileX, digState.tileY, digState.topZ);
              digState = null;
            }
          } else {
            digState = null;
          }
        } else {
          digState = null;
        }
      } else {
        digState = null;
        digSwingTimer = 0;
      }

      if (isHoldingAction && TOOL_DEFS[activeTool].canHoldRepeat && toolCooldown <= 0 && !digState) {
        executeActiveTool(isShiftHeld);
      }

      gameMinutes = (gameMinutes + dt * 3) % (24 * 60);

      if (!netClient || netClient.isHost) {
        weatherTimer -= dt;
        if (weatherTimer <= 0) {
          weatherTimer = 45 + Math.random() * 45;
          const r = Math.random();
          weather = r < 0.48 ? 'clear' : r < 0.72 ? 'overcast' : r < 0.90 ? 'rain' : 'storm';
        }
      }
      if (weather !== lastWeather) {
        lastWeather = weather;
        audio.setWeatherAmbience(weather);
      }
      if (weather === 'storm') {
        if (stormFlash > 0) stormFlash = Math.max(0, stormFlash - dt * 2.8);
        else if (Math.random() < dt * 0.18) {
          stormFlash = 1.0;
          audio.playThunder();
        }
      } else {
        stormFlash = 0;
      }

      // Update crops, tree shake/fall, bubbles, pings, and magnetic world drops
      systems.updateCrops(dt, weather === 'rain' || weather === 'storm');
      systems.updateTreesAndEffects(dt, (propId) => {
        world.removeProp(propId, true);
      });
      inventory.updateDrops(
        dt,
        entities.player.x,
        entities.player.y,
        (dx, dy) => entities.getGroundZ(dx, dy, world),
        () => {
          audio.playPickup();
          syncPlayerResourceMirror();
        }
      );

      hudTick += dt;
      minimapTick += dt;

      if (hudTick > 0.2) {
        hudTick = 0;
        updateSurvivalHud();

        if (clockEl) {
          const totalM = Math.floor(gameMinutes);
          const h24 = Math.floor(totalM / 60);
          const m = totalM % 60;
          const ampm = h24 >= 12 ? 'PM' : 'AM';
          const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
          const phaseIcon = h24 >= 20 || h24 < 5 ? '🌙' : h24 >= 17 && h24 < 20 ? '🌇' : '☀️';
          const weatherIcon = weather === 'storm' ? '⛈️' : weather === 'rain' ? '🌧️' : weather === 'overcast' ? '☁️' : '';
          clockEl.textContent = `${phaseIcon} ${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}${weatherIcon ? ' · ' + weatherIcon : ''}`;
        }

        const nearest = entities.getNearestInteractable();
        if (actionPrompt) {
          if (nearest) {
            const descEl = actionPrompt.querySelector('.prompt-desc');
            if (descEl) descEl.textContent = nearest.label.replace('[E] ', '');
            actionPrompt.classList.remove('hidden');
          } else {
            actionPrompt.classList.add('hidden');
          }
        }
      }

      if (minimapTick > 0.35) {
        minimapTick = 0;
        renderMinimap();
      }

      // Player movement (keyboard + analog mobile joystick)
      let inX = joyX;
      let inY = joyY;
      if (keys.has('w') || keys.has('arrowup')) inY -= 1;
      if (keys.has('s') || keys.has('arrowdown')) inY += 1;
      if (keys.has('a') || keys.has('arrowleft')) inX -= 1;
      if (keys.has('d') || keys.has('arrowright')) inX += 1;

      if (followPlayer && !isDragging) {
        entities.updatePlayer(dt, inX, inY, mobileShift || keys.has('shift'), world);
        const targetCamX = entities.player.x * TILE_SIZE;
        const targetCamY = entities.player.y * TILE_SIZE - entities.player.z * HEIGHT_STEP;
        cam.x += (targetCamX - cam.x) * Math.min(1, dt * 10);
        cam.y += (targetCamY - cam.y) * Math.min(1, dt * 10);
      } else {
        const panSpeed = (520 / cam.zoom) * dt;
        cam.x += inX * panSpeed;
        cam.y += inY * panSpeed;
      }

      const centerTileX = Math.floor(cam.x / TILE_SIZE);
      const centerTileY = Math.floor(cam.y / TILE_SIZE);
      // Async time-sliced chunk generation prevents frame drops during exploration
      world.requestChunksAround(centerTileX, centerTileY, 3);
      world.processAsyncGeneration(4.0);

      if (!netClient || netClient.isHost) {
        entities.spawnAnimalsInVisibleChunks(world, entities.player.x, entities.player.y);
        entities.updateAnimals(dt, world, gameMinutes, weather);
        if (netClient?.isHost) {
          entitySyncTimer += dt;
          if (entitySyncTimer >= 0.066) {
            entitySyncTimer = 0;
            netClient.sendEntitiesSync({
              ...entities.exportEntitiesSync(),
              gameMinutes,
              weather,
            });
          }
        }
      } else {
        entities.updateGuestEntities(dt, world, netClient.interpolator);
      }

      if (netClient) {
        netClient.sendInput(entities.player.vx, entities.player.vy, entities.player.isSprinting, ++inputSeq, dt, {
          posX: entities.playerEntity.position.x,
          posY: entities.playerEntity.position.y,
          posZ: entities.player.z,
          facing: entities.player.facing,
          behaviorState: entities.playerEntity.anim.action || entities.playerEntity.behaviorState,
          animFrame: entities.playerEntity.anim.currentFrame,
        });
      }

      updateHoverFromScreen(mouseX, mouseY);

      renderer.render(
        world,
        cam,
        hover,
        selectedBlock,
        debug,
        now,
        entities,
        entities.activeTool === 'hammer',
        {
          gameMinutes,
          weather,
          stormFlash,
          systems,
          drops: inventory.drops,
          floatingTexts: inventory.floatingTexts,
          digProgress: digState
            ? {
                tileX: digState.tileX,
                tileY: digState.tileY,
                topZ: digState.topZ,
                progress: Math.min(1, digState.elapsed / Math.max(0.05, digState.duration)),
              }
            : null,
        },
      );
    }

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

bootstrapV2();
