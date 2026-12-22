import { MainMenuUI } from '../client/MainMenuUI';
import { NetworkClient } from '../client/NetworkClient';
import { GameAudio } from '../game/GameAudio';
import { AssetManagerV2 } from './assets';
import { BLOCK_DEFS, PLAYER_HOTBAR_BLOCKS } from './blocks';
import { EntityManagerV2 } from './entities';
import { generateProceduralHouse } from './houses';
import { CameraState, HEIGHT_STEP, HoverState, RendererV2, TILE_SIZE, WeatherType } from './renderer';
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
  const mainMenu = new MainMenuUI();

  // Show the live V2 single-player world right behind the loading screen & main menu
  mainMenu.showMenu({ world, entities });

  if (loadingBar) loadingBar.style.width = '55%';
  if (loadingText) loadingText.textContent = 'Loading Sunnyside World Assets...';
  await AssetManagerV2.get().load();

  if (loadingBar) loadingBar.style.width = '90%';
  if (loadingText) loadingText.textContent = 'Ready!';

  const renderer = new RendererV2(canvas);
  const audio = GameAudio;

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
  let hover: HoverState | null = null;
  let mouseX = window.innerWidth / 2;
  let mouseY = window.innerHeight / 2;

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

  async function startMultiplayer(inviteCode?: string, options?: { skipLobby?: boolean }): Promise<void> {
    if (netClient) return;
    const roomTag = document.getElementById('hud-room-code-tag');
    const roomVal = document.getElementById('hud-room-code-val');
    if (roomTag && roomVal) {
      roomTag.classList.remove('hidden');
      roomVal.textContent = 'CONNECTING...';
    }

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
              const existing = world.blockMap.getBlock(action.tx, action.ty, action.tz);
              if (existing) {
                // Conflict: Host's existing block wins; broadcast authoritative state to converge all peers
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
                } else {
                  netClient.sendAction({
                    type: 'removeBlock',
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
            const cx = Math.floor(action.tx / 16);
            const cy = Math.floor(action.ty / 16);
            const chunk = world.chunks.get(`${cx},${cy}`);
            if (chunk) {
              const ti = chunk.props.findIndex((pr) => pr.x === action.tx && pr.y === action.ty);
              if (ti >= 0) chunk.props.splice(ti, 1);
            }
          } else if (action.type === 'worldSync' && Array.isArray(action.edits)) {
            if (typeof action.gameMinutes === 'number') {
              gameMinutes = action.gameMinutes;
            }
            if (action.weather) {
              weather = action.weather as WeatherType;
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
          } else if (action.type === 'requestWorldSync' && netClient?.isHost) {
            const edits = world.blockMap.getPlayerEdits();
            netClient.sendAction(
              {
                type: 'worldSync',
                edits,
                gameMinutes,
                weather,
              },
              action.sessionId
            );
            netClient.sendEntitiesSync({
              ...entities.exportEntitiesSync(),
              gameMinutes,
              weather,
            });
          } else if (action.type === 'attackAt' && netClient?.isHost) {
            entities.damageNearbyEnemies(action.wx, action.wy, action.dmg ?? 18, action.ax, action.ay, action.sessionId, true);
          } else if (action.type === 'playerAnim' && action.anim) {
            entities.triggerRemoteAction(action.sessionId, action.anim, action.x, action.y);
          }
        },
        onPeerJoin: (peerId) => {
          if (!netClient?.isHost) return;
          const edits = world.blockMap.getPlayerEdits();
          netClient.sendAction(
            {
              type: 'worldSync',
              edits,
              gameMinutes,
              weather,
            },
            peerId
          );
          netClient.sendEntitiesSync({
            ...entities.exportEntitiesSync(),
            gameMinutes,
            weather,
          });
        },
        onSyncEntities: (data) => {
          if (netClient?.isHost) return;
          if (typeof data?.gameMinutes === 'number') {
            gameMinutes = data.gameMinutes;
          }
          if (data?.weather) {
            weather = data.weather as WeatherType;
          }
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
      roomTag.title = 'Click to copy Room Code';
    } else {
      roomTag.classList.add('hidden');
    }
  }

  document.getElementById('hud-room-code-tag')?.addEventListener('click', () => {
    if (roomCodeText) {
      navigator.clipboard?.writeText(roomCodeText).catch(() => {});
    }
  });

  // --- Original Game HUD Elements ---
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
  const pauseModal = document.getElementById('modal-pause');

  function updateSurvivalHud(): void {
    const p = entities.player;
    if (hpFill) hpFill.style.width = `${Math.round((p.health / p.maxHealth) * 100)}%`;
    if (hpVal) hpVal.textContent = `${Math.round(p.health)}/${p.maxHealth}`;
    if (hungerFill) hungerFill.style.width = `${Math.round((p.hunger / p.maxHunger) * 100)}%`;
    if (hungerVal) hungerVal.textContent = `${Math.round(p.hunger)}/${p.maxHunger}`;
    if (staminaFill) staminaFill.style.width = `${Math.round((p.stamina / p.maxStamina) * 100)}%`;
    if (staminaVal) staminaVal.textContent = `${Math.round(p.stamina)}/${p.maxStamina}`;
  }

  // Hotbar (8 clean tool/build slots matching original game UI)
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
    farms: ['grass', 'dirt', 'sand', 'bridge', 'fence'],
    stations: ['bed', 'table', 'chair', 'bookshelf', 'chest', 'workbench', 'potted_plant', 'lantern'],
    blocks: ['grass', 'dirt', 'stone', 'sand', 'snow', 'cobble_road', 'bridge'],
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

    // Draw nearby NPCs (gold) and remote players (cyan)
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

    // Local player dot at center
    radarCtx.fillStyle = '#ffffff';
    radarCtx.fillRect(halfW * scale - 2, halfH * scale - 2, 4, 4);
    radarCtx.strokeStyle = '#16a34a';
    radarCtx.lineWidth = 1;
    radarCtx.strokeRect(halfW * scale - 2, halfH * scale - 2, 4, 4);
  }

  // --- Toolbar & Modal Listeners ---
  function togglePause(force?: boolean): void {
    isPaused = force !== undefined ? force : !isPaused;
    pauseModal?.classList.toggle('hidden', !isPaused);
  }

  document.getElementById('btn-toggle-build')?.addEventListener('click', () => {
    buildPanel?.classList.toggle('hidden');
    if (buildPanel && !buildPanel.classList.contains('hidden')) {
      entities.activeTool = 'hammer';
      renderHotbar();
    }
    renderBuildPalette();
  });
  document.getElementById('btn-close-build')?.addEventListener('click', () => {
    buildPanel?.classList.add('hidden');
  });
  document.getElementById('btn-toggle-audio')?.addEventListener('click', () => {
    audio.toggleMute();
  });
  document.getElementById('btn-toggle-fullscreen')?.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });
  document.getElementById('btn-open-pause')?.addEventListener('click', () => togglePause(true));
  document.getElementById('btn-close-pause')?.addEventListener('click', () => togglePause(false));
  document.getElementById('btn-resume-game')?.addEventListener('click', () => togglePause(false));
  document.getElementById('btn-reset-game')?.addEventListener('click', () => {
    const newSeed = `sunnyside-${Math.floor(Math.random() * 100000)}`;
    world.regenerate(newSeed, false);
    world.ensureChunksAround(18, 12, 3);
    entities.resetForWorld(world);
    cam.x = entities.player.x * TILE_SIZE;
    cam.y = entities.player.y * TILE_SIZE - entities.player.z * HEIGHT_STEP;
    togglePause(false);
  });
  document.getElementById('btn-menu-settings')?.addEventListener('click', () => {
    togglePause(true);
  });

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
      togglePause();
      return;
    }
    if (isPaused) return;
    keys.add(k);

    if (e.key >= '1' && e.key <= '8') {
      const idx = Number(e.key) - 1;
      if (idx < hotbarTools.length) {
        entities.activeTool = hotbarTools[idx].id;
        renderHotbar();
        renderBuildPalette();
      }
    }
    if (k === 'b') {
      buildPanel?.classList.toggle('hidden');
      if (buildPanel && !buildPanel.classList.contains('hidden')) {
        entities.activeTool = 'hammer';
        renderHotbar();
      }
      renderBuildPalette();
    }
    if (k === 'm') audio.toggleMute();
    if (k === 'p') followPlayer = !followPlayer;
    if (k === 'r') {
      entities.triggerRoll();
      netClient?.sendAction({
        type: 'playerAnim',
        anim: 'ROLL',
        x: entities.player.x,
        y: entities.player.y,
      });
    }
    if (k === 'f') entities.feedOrEat();
    if (k === 'q' || k === 'g') entities.playerEntity.isGuarding = true;
    if (k === 'e') {
      entities.triggerAction('DOING');
      netClient?.sendAction({
        type: 'playerAnim',
        anim: 'DOING',
        x: entities.player.x,
        y: entities.player.y,
      });
    }
    if (k === ' ') {
      e.preventDefault();
      entities.playerEntity.jump();
      netClient?.sendAction({
        type: 'playerAnim',
        anim: 'JUMP',
        x: entities.player.x,
        y: entities.player.y,
      });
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
    if (e.button === 1 || e.altKey) {
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      camStartX = cam.x;
      camStartY = cam.y;
      return;
    }

    // Right-click: Guard / Block stance
    if (e.button === 2) {
      entities.playerEntity.isGuarding = true;
      return;
    }

    // Left-click: Execute active tool's mouse action (throttled to prevent animation spam)
    if (e.button === 0 && hover) {
      if (toolCooldown > 0) return;
      toolCooldown = entities.activeTool === 'rod' ? 0.55 : 0.38;
      const worldX = hover.tileX + 0.5;
      const worldY = hover.tileY + 0.5;
      entities.playerEntity.anim.flipX = worldX < entities.playerEntity.position.x;

      const tool = entities.activeTool;
      let anim: 'AXE' | 'MINING' | 'DIG' | 'ATTACK' | 'WATERING' | 'HAMMERING' | 'CASTING' | 'DOING' = 'ATTACK';
      if (tool === 'axe') {
        anim = 'AXE';
        const hit = entities.damageNearbyEnemies(worldX, worldY, 14, entities.player.x, entities.player.y, 'local', !netClient || netClient.isHost);
        if (hit && netClient && !netClient.isHost) {
          netClient.sendAction({ type: 'attackAt', wx: worldX, wy: worldY, dmg: 14, ax: entities.player.x, ay: entities.player.y });
        }
        const cx = Math.floor(hover.tileX / 16);
        const cy = Math.floor(hover.tileY / 16);
        const chunk = world.chunks.get(`${cx},${cy}`);
        if (chunk) {
          const ti = chunk.props.findIndex(
            (pr) => (pr.type.includes('tree') || pr.type === 'conifer') && Math.hypot(pr.x + 0.5 - worldX, pr.y + 0.5 - worldY) < 1.8
          );
          if (ti >= 0) {
            const tr = chunk.props[ti];
            entities.spawnVfx('vfx_dust_general', tr.x + 0.5, tr.y + 0.5, tr.z, 8, 0.06, 1.8);
            chunk.props.splice(ti, 1);
            entities.player.wood += 3;
            netClient?.sendAction({ type: 'removeProp', tx: tr.x, ty: tr.y });
          }
        }
      } else if (tool === 'pickaxe') {
        anim = 'MINING';
        const hit = entities.damageNearbyEnemies(worldX, worldY, 12, entities.player.x, entities.player.y, 'local', !netClient || netClient.isHost);
        if (hit && netClient && !netClient.isHost) {
          netClient.sendAction({ type: 'attackAt', wx: worldX, wy: worldY, dmg: 12, ax: entities.player.x, ay: entities.player.y });
        }
        const topZ = world.blockMap.getColumnTopZ(hover.tileX, hover.tileY);
        if (world.removeTopBlock(hover.tileX, hover.tileY, 'player')) {
          entities.player.stone += 1;
          entities.spawnVfx('vfx_dust_general', worldX, worldY, hover.targetZ, 8, 0.06, 1.4);
          netClient?.sendAction({
            type: 'removeBlock',
            tx: hover.tileX,
            ty: hover.tileY,
            tz: topZ,
            authoritative: Boolean(netClient.isHost),
          });
        }
      } else if (tool === 'sword') {
        anim = 'ATTACK';
        const hit = entities.damageNearbyEnemies(worldX, worldY, 22, entities.player.x, entities.player.y, 'local', !netClient || netClient.isHost);
        if (hit && netClient && !netClient.isHost) {
          netClient.sendAction({ type: 'attackAt', wx: worldX, wy: worldY, dmg: 22, ax: entities.player.x, ay: entities.player.y });
        }
      } else if (tool === 'shovel') {
        anim = 'DIG';
        const c = world.getTerrainCell(hover.tileX, hover.tileY);
        if (c && c.waterLevel === 0) {
          const placed = world.placeBlock('tilled_soil', hover.tileX, hover.tileY, c.height - 1, 'player');
          if (placed.ok) {
            entities.spawnVfx('vfx_dust_general', worldX, worldY, c.height, 8, 0.06, 1.2);
            netClient?.sendAction({
              type: 'placeBlock',
              blockType: 'tilled_soil',
              tx: hover.tileX,
              ty: hover.tileY,
              tz: c.height - 1,
              authoritative: Boolean(netClient.isHost),
            });
          }
        }
      } else if (tool === 'water') {
        anim = 'WATERING';
        entities.spawnVfx('vfx_glint_1', worldX, worldY, hover.targetZ, 6, 0.08, 1.5);
      } else if (tool === 'rod') {
        anim = 'CASTING';
        const waterCell = world.getTerrainCell(hover.tileX, hover.tileY);
        if (waterCell && waterCell.waterLevel > 0) {
          if (entities.fishingState === 'NONE') {
            entities.fishingState = 'CASTING';
            entities.fishingTimer = 0.7;
            entities.playerEntity.anim.currentFrame = 0;
            entities.playerEntity.anim.frameTimer = 0;
            entities.spawnVfx('vfx_glint_2', worldX, worldY, hover.targetZ, 4, 0.08, 1.5);
          }
          netClient?.sendAction({
            type: 'playerAnim',
            anim: 'CASTING',
            x: entities.player.x,
            y: entities.player.y,
          });
          return;
        }
      } else if (tool === 'hammer') {
        anim = 'HAMMERING';
        if (e.shiftKey) {
          const topZ = world.blockMap.getColumnTopZ(hover.tileX, hover.tileY);
          if (world.removeTopBlock(hover.tileX, hover.tileY, 'player')) {
            entities.spawnVfx('vfx_dust_general', worldX, worldY, hover.targetZ, 8, 0.06, 1.3);
            netClient?.sendAction({
              type: 'removeBlock',
              tx: hover.tileX,
              ty: hover.tileY,
              tz: topZ,
              authoritative: Boolean(netClient.isHost),
            });
          }
        } else if (hover.canPlace) {
          const placed = world.placeBlock(selectedBlock, hover.tileX, hover.tileY, hover.targetZ, 'player');
          if (placed.ok) {
            entities.spawnVfx('vfx_glint_2', worldX, worldY, hover.targetZ + 1, 4, 0.06, 1.4);
            netClient?.sendAction({
              type: 'placeBlock',
              blockType: selectedBlock,
              tx: hover.tileX,
              ty: hover.tileY,
              tz: hover.targetZ,
              authoritative: Boolean(netClient.isHost),
            });
          }
        }
      } else {
        anim = 'DOING';
      }

      entities.triggerAction(anim);
      netClient?.sendAction({
        type: 'playerAnim',
        anim,
        x: entities.player.x,
        y: entities.player.y,
      });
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

  // --- Main Menu Integration ---
  function enterGameView(): void {
    document.querySelectorAll('.view-panel').forEach((el) => el.classList.remove('active'));
    gameView?.classList.add('active');
    resize();
    gameStarted = true;
    renderHotbar();
    renderBuildPalette();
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
    generateProceduralHouse,
    startMultiplayer,
    enterGameView,
    getNetClient: () => netClient,
    setTimeAndWeather: (mins?: number, nextWeather?: WeatherType) => {
      if (typeof mins === 'number') gameMinutes = ((mins % (24 * 60)) + 24 * 60) % (24 * 60);
      if (nextWeather) weather = nextWeather;
    },
    getEnvironment: () => ({ gameMinutes, weather }),
  };

  // Optional autostart query param for quick dev/test
  const params = new URLSearchParams(window.location.search);
  if (params.get('autostart') === '1') {
    mainMenu.hideMenu();
    enterGameView();
  }

  // --- Main Game Loop ---
  let lastTime = performance.now();
  let hudTick = 0;
  let minimapTick = 0;
  let gameMinutes = 8 * 60 + 30; // Start at 08:30 AM
  let weather: WeatherType = 'clear';
  let weatherTimer = 50;
  let stormFlash = 0;

  function frame(now: number): void {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (gameStarted && !isPaused) {
      if (toolCooldown > 0) toolCooldown = Math.max(0, toolCooldown - dt);
      gameMinutes = (gameMinutes + dt * 3) % (24 * 60);

      if (!netClient || netClient.isHost) {
        weatherTimer -= dt;
        if (weatherTimer <= 0) {
          weatherTimer = 45 + Math.random() * 45;
          const r = Math.random();
          weather = r < 0.48 ? 'clear' : r < 0.72 ? 'overcast' : r < 0.90 ? 'rain' : 'storm';
        }
      }
      if (weather === 'storm') {
        if (stormFlash > 0) stormFlash = Math.max(0, stormFlash - dt * 2.8);
        else if (Math.random() < dt * 0.18) stormFlash = 1.0;
      } else {
        stormFlash = 0;
      }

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

      // Player movement
      let inX = 0;
      let inY = 0;
      if (keys.has('w') || keys.has('arrowup')) inY -= 1;
      if (keys.has('s') || keys.has('arrowdown')) inY += 1;
      if (keys.has('a') || keys.has('arrowleft')) inX -= 1;
      if (keys.has('d') || keys.has('arrowright')) inX += 1;

      if (followPlayer && !isDragging) {
        entities.updatePlayer(dt, inX, inY, keys.has('shift'), world);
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
      world.ensureChunksAround(centerTileX, centerTileY, 3);

      // Animals & NPCs: Host simulates & broadcasts; Guest interpolates Host state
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

      // Send local player position, facing, and animation state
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

      const { tileX, tileY } = renderer.screenToWorldTile(mouseX, mouseY, cam, world);
      const topZ = world.blockMap.getColumnTopZ(tileX, tileY);
      const cell = world.getTerrainCell(tileX, tileY);
      const waterLevel = cell?.waterLevel ?? 0;
      const isWaterDeck =
        waterLevel > 0 &&
        topZ < waterLevel &&
        (selectedBlock === 'bridge' || selectedBlock === 'pier');
      const targetZ = isWaterDeck ? waterLevel : Math.max(0, topZ + 1);
      const check = world.blockMap.canPlaceBlock(selectedBlock, tileX, tileY, targetZ, {
        waterLevel,
      });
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

      renderer.render(
        world,
        cam,
        hover,
        selectedBlock,
        debug,
        now,
        entities,
        entities.activeTool === 'hammer',
        { gameMinutes, weather, stormFlash },
      );
    }

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

bootstrapV2();
