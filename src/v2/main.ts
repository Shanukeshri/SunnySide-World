import { AssetManagerV2 } from './assets';
import { BLOCK_DEFS, PLAYER_HOTBAR_BLOCKS } from './blocks';
import { CameraState, HoverState, RendererV2, TILE_SIZE } from './renderer';
import { BlockType, DebugViewOptions } from './types';
import { WorldV2 } from './world';
import { generateProceduralHouse } from './houses';

async function bootstrapV2(): Promise<void> {
  // Replace document body with clean fullscreen canvas
  document.body.innerHTML = '';
  document.body.style.margin = '0';
  document.body.style.overflow = 'hidden';
  document.body.style.background = '#0d131a';
  document.body.style.fontFamily =
    'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  document.body.style.color = '#e6edf3';
  document.body.style.userSelect = 'none';

  const canvas = document.createElement('canvas');
  canvas.style.display = 'block';
  canvas.style.width = '100vw';
  canvas.style.height = '100vh';
  document.body.appendChild(canvas);

  const resize = () => {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  };
  resize();
  window.addEventListener('resize', resize);

  // Load assets from master tilesheet
  await AssetManagerV2.get().load();

  const world = new WorldV2('minecraft-ridge-valley', false);
  const renderer = new RendererV2(canvas);

  const cam: CameraState = {
    x: 18 * TILE_SIZE,
    y: 12 * TILE_SIZE,
    zoom: 0.88,
  };
  (window as any).__v2 = { world, renderer, cam, generateProceduralHouse };

  let selectedBlock: BlockType = 'grass';
  let hover: HoverState | null = null;
  let mouseX = canvas.width / 2;
  let mouseY = canvas.height / 2;

  // Debug options (All OFF by default in NORMAL GAME MODE as requested)
  const debug: DebugViewOptions = {
    showGrid: false,
    showChunkBorders: false,
    showHeightmap: false,
    showBiomes: false,
    showHydrology: false,
    showUnderground: false,
    showCollision: false,
  };

  // Keyboard and Mouse input
  const keys = new Set<string>();
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let camStartX = 0;
  let camStartY = 0;
  let toggleHeightsTest = () => {};

  window.addEventListener('keydown', (e) => {
    if (document.activeElement?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    keys.add(k);

    // Number keys for hotbar selection
    if (e.key >= '1' && e.key <= '9') {
      const idx = Number(e.key) - 1;
      if (idx < PLAYER_HOTBAR_BLOCKS.length) {
        selectedBlock = PLAYER_HOTBAR_BLOCKS[idx];
        renderHotbar();
      }
    }

    // Hotkeys for debug toggles
    if (k === 'g') toggleDebug('showGrid');
    if (k === 'c') toggleDebug('showChunkBorders');
    if (k === 'h') toggleDebug('showHeightmap');
    if (k === 'b') toggleDebug('showBiomes');
    if (k === 'w') toggleDebug('showHydrology');
    if (k === 'u') toggleDebug('showUnderground');
    if (k === 'f') toggleDebug('showCollision');
    if (k === 't') toggleHeightsTest();
  });

  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 1 || e.button === 2 || e.altKey) {
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      camStartX = cam.x;
      camStartY = cam.y;
      return;
    }

    if (e.button === 0 && hover) {
      if (e.shiftKey) {
        world.removeTopBlock(hover.tileX, hover.tileY, 'player');
      } else {
        world.placeBlock(selectedBlock, hover.tileX, hover.tileY, hover.targetZ, 'player');
      }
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
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      cam.zoom = Math.max(0.35, Math.min(2.8, cam.zoom * factor));
    },
    { passive: false }
  );

  // --- UI HUD (Top-Right, Collapsible so it never obscures the map) ---
  let isCollapsed = false;
  const hud = document.createElement('div');
  hud.style.cssText = `
    position: fixed; top: 14px; right: 14px; z-index: 20;
    background: rgba(13, 20, 28, 0.88); border: 1px solid rgba(255,255,255,0.14);
    border-radius: 12px; padding: 10px 14px; font-size: 11px; line-height: 1.4;
    box-shadow: 0 8px 32px rgba(0,0,0,0.45); backdrop-filter: blur(10px); max-width: 310px;
    transition: all 0.2s ease;
  `;
  document.body.appendChild(hud);

  const titleRow = document.createElement('div');
  titleRow.style.cssText = `
    font-weight: 700; font-size: 13px; color: #58a6ff;
    display: flex; justify-content: space-between; align-items: center; gap: 8px;
  `;
  titleRow.innerHTML = `
    <span>🗺️ V2 World Explorer</span>
    <div style="display:flex; align-items:center; gap:8px;">
      <span style="font-size:10px; font-weight:normal; color:#8b949e;" id="hud-fps">60 FPS</span>
      <button id="hud-toggle-btn" style="background:#212b36; color:#c9d1d9; border:1px solid rgba(255,255,255,0.2); border-radius:4px; padding:2px 6px; font-size:10px; cursor:pointer;">[ — ]</button>
    </div>
  `;
  hud.appendChild(titleRow);

  const hudBody = document.createElement('div');
  hudBody.style.cssText = 'margin-top: 8px;';
  hud.appendChild(hudBody);

  const toggleBtn = titleRow.querySelector('#hud-toggle-btn') as HTMLButtonElement;
  toggleBtn.onclick = () => {
    isCollapsed = !isCollapsed;
    hudBody.style.display = isCollapsed ? 'none' : 'block';
    toggleBtn.textContent = isCollapsed ? '[ + Menu ]' : '[ — ]';
  };

  // Controls Row: Seed + Preset + Regen
  const controlsRow = document.createElement('div');
  controlsRow.style.cssText = 'display:flex; gap:6px; margin-bottom:8px; flex-wrap:wrap;';

  const seedInput = document.createElement('input');
  seedInput.type = 'text';
  seedInput.value = world.seed;
  seedInput.style.cssText = `
    flex:1; min-width:100px; background:#080c10; color:#e6edf3;
    border:1px solid rgba(255,255,255,0.2); border-radius:6px; padding:3px 6px; font-size:11px;
  `;

  const regenBtn = document.createElement('button');
  regenBtn.textContent = 'Regenerate';
  regenBtn.style.cssText = `
    background:#238636; color:#fff; border:none; border-radius:6px;
    padding:3px 8px; font-size:11px; font-weight:600; cursor:pointer;
  `;
  regenBtn.onclick = () => world.regenerate(seedInput.value || 'seed', world.flatMode);

  const flatBtn = document.createElement('button');
  flatBtn.textContent = 'Flat: OFF';
  flatBtn.style.cssText = `
    background:#212b36; color:#e6edf3; border:1px solid rgba(255,255,255,0.2);
    border-radius:6px; padding:3px 6px; font-size:11px; cursor:pointer;
  `;
  flatBtn.onclick = () => {
    world.regenerate(seedInput.value || 'seed', !world.flatMode);
    flatBtn.textContent = `Flat: ${world.flatMode ? 'ON' : 'OFF'}`;
  };

  const testBtn = document.createElement('button');
  testBtn.textContent = 'Stage 1 Test: OFF';
  testBtn.style.cssText = `
    background:#212b36; color:#e6edf3; border:1px solid rgba(255,255,255,0.2);
    border-radius:6px; padding:3px 6px; font-size:11px; cursor:pointer;
  `;
  toggleHeightsTest = () => {
    world.regenerate(seedInput.value || 'seed', world.flatMode, !world.testHeightsMode);
    testBtn.textContent = `Stage 1 Test: ${world.testHeightsMode ? 'ON' : 'OFF'}`;
    testBtn.style.background = world.testHeightsMode ? '#8957e5' : '#212b36';
    if (world.testHeightsMode) {
      cam.x = 16 * TILE_SIZE;
      cam.y = 11 * TILE_SIZE;
      cam.zoom = 1.0;
    }
  };
  testBtn.onclick = toggleHeightsTest;

  controlsRow.append(seedInput, regenBtn, flatBtn, testBtn);
  hudBody.appendChild(controlsRow);

  // Debug Toggles Row
  const debugTitle = document.createElement('div');
  debugTitle.style.cssText = 'font-size:10px; font-weight:600; color:#8b949e; margin-bottom:4px;';
  debugTitle.textContent = 'DEBUG OVERLAYS (Toggles):';
  hudBody.appendChild(debugTitle);

  const debugRow = document.createElement('div');
  debugRow.style.cssText = 'display:flex; gap:3px; flex-wrap:wrap; margin-bottom:8px;';

  const debugBtns: Record<keyof DebugViewOptions, HTMLButtonElement> = {} as any;

  const debugKeys: Array<{ key: keyof DebugViewOptions; label: string; keyHint: string }> = [
    { key: 'showGrid', label: 'Grid', keyHint: 'G' },
    { key: 'showChunkBorders', label: 'Chunks', keyHint: 'C' },
    { key: 'showHeightmap', label: 'Heights', keyHint: 'H' },
    { key: 'showBiomes', label: 'Biomes', keyHint: 'B' },
    { key: 'showHydrology', label: 'Flow', keyHint: 'W' },
    { key: 'showUnderground', label: 'Caves', keyHint: 'U' },
    { key: 'showCollision', label: 'Collision', keyHint: 'F' },
  ];

  function toggleDebug(key: keyof DebugViewOptions): void {
    debug[key] = !debug[key];
    const btn = debugBtns[key];
    if (btn) {
      btn.style.background = debug[key] ? '#1f6feb' : '#161b22';
      btn.style.borderColor = debug[key] ? '#58a6ff' : 'rgba(255,255,255,0.15)';
    }
  }

  debugKeys.forEach(({ key, label, keyHint }) => {
    const btn = document.createElement('button');
    btn.innerHTML = `<b>${label}</b> [${keyHint}]`;
    btn.style.cssText = `
      background:#161b22; color:#c9d1d9; border:1px solid rgba(255,255,255,0.15);
      border-radius:4px; padding:2px 5px; font-size:9.5px; cursor:pointer;
    `;
    btn.onclick = () => toggleDebug(key);
    debugBtns[key] = btn;
    debugRow.appendChild(btn);
  });
  hudBody.appendChild(debugRow);

  // Inspector Div
  const infoDiv = document.createElement('div');
  infoDiv.style.cssText = 'border-top: 1px solid rgba(255,255,255,0.1); padding-top: 6px;';
  hudBody.appendChild(infoDiv);

  // Bottom Hotbar
  const hotbar = document.createElement('div');
  hotbar.style.cssText = `
    position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%);
    display: flex; gap: 6px; padding: 8px 12px; border-radius: 14px;
    background: rgba(13, 20, 28, 0.92); border: 1px solid rgba(255,255,255,0.16);
    backdrop-filter: blur(10px); box-shadow: 0 10px 30px rgba(0,0,0,0.5); z-index: 20;
  `;
  document.body.appendChild(hotbar);

  function renderHotbar(): void {
    hotbar.innerHTML = '';
    PLAYER_HOTBAR_BLOCKS.forEach((type, idx) => {
      const def = BLOCK_DEFS[type];
      const btn = document.createElement('button');
      const active = type === selectedBlock;
      btn.style.cssText = `
        display:flex; flex-direction:column; align-items:center; gap:4px;
        padding:6px 8px; border-radius:8px; cursor:pointer; min-width:54px;
        background:${active ? 'rgba(56, 139, 253, 0.35)' : 'rgba(255,255,255,0.05)'};
        border:1px solid ${active ? '#58a6ff' : 'rgba(255,255,255,0.12)'};
        color:#e6edf3; font-size:10px;
      `;
      const swatch = document.createElement('div');
      swatch.style.cssText = `
        width:20px; height:20px; border-radius:4px;
        background:${def.topColorFallback}; border:1px solid rgba(0,0,0,0.5);
      `;
      const label = document.createElement('span');
      label.textContent = idx < 9 ? `${idx + 1}. ${def.name}` : def.name;
      btn.append(swatch, label);
      btn.onclick = () => {
        selectedBlock = type;
        renderHotbar();
      };
      hotbar.appendChild(btn);
    });
  }
  renderHotbar();

  let lastTime = performance.now();
  let fps = 60;

  function frame(now: number): void {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    fps = fps * 0.9 + (1 / Math.max(0.001, dt)) * 0.1;

    // Smooth camera panning with WASD / Arrow keys
    const panSpeed = (520 / cam.zoom) * dt;
    if (keys.has('w') || keys.has('arrowup')) cam.y -= panSpeed;
    if (keys.has('s') || keys.has('arrowdown')) cam.y += panSpeed;
    if (keys.has('a') || keys.has('arrowleft')) cam.x -= panSpeed;
    if (keys.has('d') || keys.has('arrowright')) cam.x += panSpeed;

    // Stream chunks around camera
    const centerTileX = Math.floor(cam.x / TILE_SIZE);
    const centerTileY = Math.floor(cam.y / TILE_SIZE);
    world.ensureChunksAround(centerTileX, centerTileY, 3);

    // Update hover & placement preview
    const { tileX, tileY } = renderer.screenToWorldTile(mouseX, mouseY, cam, world);
    const topZ = world.blockMap.getColumnTopZ(tileX, tileY);
    const targetZ = Math.max(0, topZ + 1);
    const cell = world.getTerrainCell(tileX, tileY);
    const check = world.blockMap.canPlaceBlock(selectedBlock, tileX, tileY, targetZ, {
      waterLevel: cell?.waterLevel ?? 0,
    });
    hover = { tileX, tileY, targetZ, canPlace: check.ok, reason: check.reason };

    // Render world
    renderer.render(world, cam, hover, selectedBlock, debug, now);

    // Update HUD
    const hudFps = document.getElementById('hud-fps');
    if (hudFps) hudFps.textContent = `${Math.round(fps)} FPS`;

    const surf = world.getSurfaceAt(tileX, tileY);
    const curZ = surf.surfaceZ;
    const nCell = world.getTerrainCell(tileX, tileY - 1);
    const sCell = world.getTerrainCell(tileX, tileY + 1);
    const eCell = world.getTerrainCell(tileX + 1, tileY);
    const wCell = world.getTerrainCell(tileX - 1, tileY);

    const nZ = nCell ? (nCell.waterLevel > 0 ? nCell.waterLevel : nCell.height) : curZ;
    const sZ = sCell ? (sCell.waterLevel > 0 ? sCell.waterLevel : sCell.height) : curZ;
    const eZ = eCell ? (eCell.waterLevel > 0 ? eCell.waterLevel : eCell.height) : curZ;
    const wZ = wCell ? (wCell.waterLevel > 0 ? wCell.waterLevel : wCell.height) : curZ;
    const diffS = curZ - sZ;

    const sTraverse = world.canTraverse(tileX, tileY, tileX, tileY + 1);
    const traverseHtml = sTraverse.walkable
      ? `<span style="color:#4ade80; font-weight:600">Walkable (${sTraverse.reason} ΔZ=${sTraverse.deltaZ})</span>`
      : `<span style="color:#f87171; font-weight:600">Blocked (${sTraverse.reason} ΔZ=${sTraverse.deltaZ})</span>`;

    const testBanner = world.testHeightsMode
      ? `<div style="background:rgba(137,87,229,0.25); border:1px solid #8957e5; border-radius:4px; padding:2px 6px; margin-bottom:5px; font-weight:600; color:#d2a8ff; font-size:10px;">
           STAGE 1 TEST: Valley(0), Flat(1), Hill(2,4), Plateau(6), Cliff(8-to-2 drop), Peak(10)
         </div>`
      : '';

    infoDiv.innerHTML = `
      ${testBanner}
      <div>Chunks: <b>${world.chunks.size}</b> &nbsp;|&nbsp; Blocks: <b>${world.blockMap.getBlockCount()}</b> &nbsp;|&nbsp; Props: <b>${world.props.size}</b></div>
      <div>Cursor: (${tileX}, ${tileY}) &nbsp; Surface Z: <b>${curZ}</b> &nbsp;|&nbsp; Slope: <b>${cell?.slopeClass ?? '-'}</b></div>
      <div>Neighbors: <b>[N:${nZ}, S:${sZ}, E:${eZ}, W:${wZ}]</b> &nbsp; South Exposed: <b>${diffS > 0 ? `${diffS} levels (${diffS * 24}px)` : 'None'}</b></div>
      <div>South Traversal: ${traverseHtml}</div>
      <div>Biome: <b style="color:#58a6ff">${cell?.biome ?? '-'}</b> &nbsp;|&nbsp; Water: <b>${cell?.waterType ?? 'none'}</b></div>
      <div style="opacity:0.65; margin-top:4px; font-size:11px;">
        WASD/Right-Drag: Pan &nbsp;|&nbsp; Wheel: Zoom &nbsp;|&nbsp; Click: Place &nbsp;|&nbsp; Shift+Click: Remove
      </div>
    `;

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

bootstrapV2();
