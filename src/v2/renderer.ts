import { AssetManagerV2 } from './assets';
import { BLOCK_DEFS } from './blocks';
import { BlockType, DebugViewOptions, PropRecord, TerrainCell } from './types';
import { WorldV2 } from './world';

export const TILE_SIZE = 32;
export const HEIGHT_STEP = 20;

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface HoverState {
  tileX: number;
  tileY: number;
  targetZ: number;
  canPlace: boolean;
  reason?: string;
}

export class RendererV2 {
  private ctx: CanvasRenderingContext2D;
  private assets: AssetManagerV2;

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
    this.assets = AssetManagerV2.get();
    ctx.imageSmoothingEnabled = false;
  }

  screenToWorldTile(
    screenX: number,
    screenY: number,
    cam: CameraState,
    world: WorldV2
  ): { tileX: number; tileY: number } {
    const wx = (screenX - this.canvas.width / 2) / cam.zoom + cam.x;
    const wy = (screenY - this.canvas.height / 2) / cam.zoom + cam.y;
    const tx = Math.floor(wx / TILE_SIZE);
    const approxTy = Math.floor(wy / TILE_SIZE);

    // 2.5D Elevation Raycast: Check candidate rows from front (south) to back (north)
    // A tile at row cy with height Z appears visually at y*T - Z*S (shifted upward).
    // Test rows starting from approxTy + 8 down to approxTy - 1.
    for (let cy = approxTy + 8; cy >= approxTy - 1; cy--) {
      const cell = world.getTerrainCell(tx, cy);
      if (!cell) continue;

      const effZ = cell.waterLevel > 0 ? cell.waterLevel : cell.height;
      const topY = cy * TILE_SIZE - effZ * HEIGHT_STEP;
      const botTopFaceY = topY + TILE_SIZE;

      // Check exposed vertical south cliff
      const sCell = world.getTerrainCell(tx, cy + 1);
      const sZ = sCell ? (sCell.waterLevel > 0 ? sCell.waterLevel : sCell.height) : effZ;
      const diffS = Math.max(0, effZ - sZ);
      const cliffBotY = botTopFaceY + diffS * HEIGHT_STEP;

      if (wy >= topY && wy < cliffBotY) {
        return { tileX: tx, tileY: cy };
      }
    }

    return {
      tileX: tx,
      tileY: approxTy,
    };
  }

  render(
    world: WorldV2,
    cam: CameraState,
    hover: HoverState | null,
    selectedBlock: BlockType,
    debug: DebugViewOptions,
    timeMs: number
  ): void {
    const { ctx, canvas } = this;
    ctx.imageSmoothingEnabled = false;

    // Atmospheric deep background
    ctx.fillStyle = debug.showUnderground ? '#040608' : '#0b131e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    const halfW = canvas.width / 2 / cam.zoom;
    const halfH = canvas.height / 2 / cam.zoom;
    const minX = Math.floor((cam.x - halfW) / TILE_SIZE) - 2;
    const maxX = Math.ceil((cam.x + halfW) / TILE_SIZE) + 2;
    const minY = Math.floor((cam.y - halfH) / TILE_SIZE) - 4;
    const maxY = Math.ceil((cam.y + halfH) / TILE_SIZE) + 8; // Extra padding for high elevation tiles

    // Index props by anchor row Y for proper front-to-back depth sorting
    const propsByRow = new Map<number, PropRecord[]>();
    if (!debug.showUnderground) {
      for (const prop of world.props.values()) {
        if (
          prop.x >= minX - 2 &&
          prop.x <= maxX + 2 &&
          prop.y >= minY - 2 &&
          prop.y <= maxY + 2
        ) {
          let list = propsByRow.get(prop.y);
          if (!list) {
            list = [];
            propsByRow.set(prop.y, list);
          }
          list.push(prop);
        }
      }
      for (const list of propsByRow.values()) {
        list.sort((a, b) => a.x - b.x);
      }
    }

    // ==============================================================
    // PASS 1: 2.5D ROW-BY-ROW TERRAIN ELEVATION & EXPOSED SIDE FACES
    // ==============================================================
    ctx.save();
    if (debug.showUnderground) {
      ctx.globalAlpha = 0.22;
    }

    for (let y = minY; y <= maxY; y++) {
      // 1. Terrain Top Faces and Exposed Vertical Side Faces for Row y
      for (let x = minX; x <= maxX; x++) {
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;

        const curZ = cell.height;
        const effCurZ = cell.waterLevel > 0 ? cell.waterLevel : curZ;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE - effCurZ * HEIGHT_STEP;

        // A. Top Face (Water, Path, Bridge, Pier, Farmland, Sand, Stone, Grass)
        if (cell.waterLevel > 0) {
          this.drawWaterTile(px, py, x, y, cell, world, timeMs);
          const hasBridge =
            world.blockMap.getBlock(x, y, 2)?.type === 'bridge' ||
            world.blockMap.getBlock(x, y, cell.waterLevel)?.type === 'bridge' ||
            world.blockMap.getBlock(x, y, curZ)?.type === 'bridge';
          if (hasBridge) {
            this.drawBridgeTile(px, py, x, y, world);
          }
        } else {
          const topBlock = world.blockMap.getBlock(x, y, curZ - 1);
          const blockType = topBlock ? topBlock.type : cell.surfaceMaterial;

          if (blockType === 'dirt_path') {
            this.drawNaturalGround(px, py, x, y, cell, 'grass');
            this.drawAutotiledDirtPath(px, py, x, y, world);
          } else if (blockType === 'bridge') {
            this.drawBridgeTile(px, py, x, y, world);
          } else if (blockType === 'pier') {
            this.drawSpriteOrFallback('pier_wood', px, py, '#854d0e');
          } else if (blockType === 'tilled_soil') {
            this.drawFarmlandSoil(px, py);
          } else if (blockType === 'sand') {
            this.drawSpriteOrFallback('sand_tile_01', px, py, '#dfca8a');
          } else if (blockType === 'stone') {
            this.drawSpriteOrFallback('stone_rock_surface', px, py, '#64748b');
          } else {
            this.drawNaturalGround(px, py, x, y, cell, blockType);
          }
        }

        // Skip side faces in underground debug mode
        if (debug.showUnderground) continue;

        // B. Exposed Vertical East Side Face (if east neighbor is lower)
        const eCell = world.getTerrainCell(x + 1, y);
        const eZ = eCell ? (eCell.waterLevel > 0 ? eCell.waterLevel : eCell.height) : effCurZ;
        if (effCurZ > eZ) {
          this.drawEastSideFace(px, py, x, y, effCurZ, eZ, cell, eCell, world);
        }

        // C. Exposed Vertical West Side Face (sunlit left highlight edge)
        const wCell = world.getTerrainCell(x - 1, y);
        const wZ = wCell ? (wCell.waterLevel > 0 ? wCell.waterLevel : wCell.height) : effCurZ;
        if (effCurZ > wZ) {
          this.drawWestSideFace(px, py, x, y, effCurZ, wZ, cell, wCell, world);
        }

        // D. Exposed Vertical South Side Face (connecting down to south neighbor)
        const sCell = world.getTerrainCell(x, y + 1);
        const sZ = sCell ? (sCell.waterLevel > 0 ? sCell.waterLevel : sCell.height) : effCurZ;
        if (effCurZ > sZ) {
          const diffS = effCurZ - sZ;
          this.drawSouthSideFace(px, py, x, y, diffS, effCurZ, sZ, cell, sCell, world, timeMs);
        }
      }

      // 2. Props Anchored on Row y (Depth-Sorted with Terrain)
      if (!debug.showUnderground) {
        const rowProps = propsByRow.get(y);
        if (rowProps) {
          for (const prop of rowProps) {
            this.drawProp(prop);
          }
        }
      }
    }
    ctx.restore();

    // ==========================================
    // PASS 2: UNDERGROUND MODE (3D CAVES & ORES)
    // ==========================================
    if (debug.showUnderground) {
      this.drawUndergroundView(minX, maxX, minY, maxY, world);
    }

    // ==========================================
    // PASS 3: DEBUG OVERLAYS
    // ==========================================
    if (debug.showGrid) this.drawDebugGrid(minX, maxX, minY, maxY, world);
    if (debug.showChunkBorders) this.drawDebugChunkBorders(minX, maxX, minY, maxY);
    if (debug.showHeightmap) this.drawDebugHeightmap(minX, maxX, minY, maxY, world);
    if (debug.showBiomes) this.drawDebugBiomes(minX, maxX, minY, maxY, world);
    if (debug.showHydrology) this.drawDebugHydrology(minX, maxX, minY, maxY, world);
    if (debug.showCollision) this.drawDebugCollision(minX, maxX, minY, maxY, world);

    // ==========================================
    // PASS 4: HOVER / PLACEMENT PREVIEW
    // ==========================================
    if (hover) {
      this.drawPlacementPreview(hover, selectedBlock);
    }

    ctx.restore();
  }

  // ----------------------------------------------------
  // WATER & RIVER AUTOTILING
  // ----------------------------------------------------
  private drawWaterTile(
    px: number,
    py: number,
    x: number,
    y: number,
    cell: TerrainCell,
    world: WorldV2,
    timeMs: number
  ): void {
    const { ctx } = this;
    const wave = Math.sin(timeMs * 0.003 + x * 0.7 + y * 0.5) * 0.08;

    // A. Mystic Purple Pool in Crystal Grove
    if (cell.waterType === 'magic_pool') {
      const pGrad = ctx.createLinearGradient(px, py, px, py + TILE_SIZE);
      pGrad.addColorStop(0, '#2e1065');
      pGrad.addColorStop(1, '#3b0764');
      ctx.fillStyle = pGrad;
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      // Glowing surface shimmer
      const pShimmer = (timeMs * 0.03 + x * 7 + y * 11) % TILE_SIZE;
      ctx.fillStyle = `rgba(192, 132, 252, ${0.45 + wave})`;
      ctx.fillRect(px + 2, py + pShimmer * 0.8, TILE_SIZE - 4, 2.5);

      // Scalloped glowing magical shoreline
      const isLand = (c: TerrainCell | null) => !c || c.waterLevel === 0;
      const n = world.getTerrainCell(x, y - 1);
      const s = world.getTerrainCell(x, y + 1);
      const w = world.getTerrainCell(x - 1, y);
      const e = world.getTerrainCell(x + 1, y);

      if (isLand(n) || isLand(s) || isLand(w) || isLand(e)) {
        ctx.strokeStyle = '#e9d5ff';
        ctx.lineWidth = 1.5;
        if (isLand(n)) {
          ctx.beginPath();
          for (let bx = 0; bx < TILE_SIZE; bx += 8) ctx.arc(px + bx + 4, py, 4, 0, Math.PI);
          ctx.stroke();
        }
        if (isLand(s)) {
          ctx.beginPath();
          for (let bx = 0; bx < TILE_SIZE; bx += 8) ctx.arc(px + bx + 4, py + TILE_SIZE, 4, Math.PI, 0);
          ctx.stroke();
        }
        if (isLand(w)) {
          ctx.beginPath();
          for (let by = 0; by < TILE_SIZE; by += 8) ctx.arc(px, py + by + 4, 4, -Math.PI / 2, Math.PI / 2);
          ctx.stroke();
        }
        if (isLand(e)) {
          ctx.beginPath();
          for (let by = 0; by < TILE_SIZE; by += 8) ctx.arc(px + TILE_SIZE, py + by + 4, 4, Math.PI / 2, Math.PI * 1.5);
          ctx.stroke();
        }
      }
      return;
    }

    // B. Waterfall (Cascading Torrent pouring over Cliff)
    if (cell.waterType === 'waterfall') {
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      // Cascading vertical blue and white torrents
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(px + 4, py, 6, TILE_SIZE);
      ctx.fillRect(px + 14, py, 8, TILE_SIZE);
      ctx.fillRect(px + 24, py, 4, TILE_SIZE);

      // Rapidly animated white froth ribbons
      const froth1 = (timeMs * 0.12 + x * 11) % TILE_SIZE;
      const froth2 = (timeMs * 0.15 + x * 19) % TILE_SIZE;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px + 6, py + froth1, 4, 6);
      ctx.fillRect(px + 16, py + froth2, 5, 8);

      // Foaming plunge splash at bottom of waterfall
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fillRect(px + 2, py + TILE_SIZE - 6, TILE_SIZE - 4, 6);
      return;
    }

    // C. Natural Deep Blue River, Pond & Ocean
    const grad = ctx.createLinearGradient(px, py, px, py + TILE_SIZE);
    grad.addColorStop(0, '#1d4ed8');
    grad.addColorStop(0.5, '#2563eb');
    grad.addColorStop(1, '#3b82f6');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

    // Animated surface sinusoidal shimmer ribbons
    const shimmer = (timeMs * 0.04 + x * 9 + y * 13) % TILE_SIZE;
    ctx.fillStyle = `rgba(186, 230, 253, ${0.45 + wave})`;
    ctx.fillRect(px + 2, py + shimmer * 0.8, TILE_SIZE - 4, 2.5);

    // Riverbank Autotiling & Authentic Scalloped Shorelines matching Reference Image 2
    const n = world.getTerrainCell(x, y - 1);
    const s = world.getTerrainCell(x, y + 1);
    const w = world.getTerrainCell(x - 1, y);
    const e = world.getTerrainCell(x + 1, y);

    const isLand = (c: TerrainCell | null) => !c || c.waterLevel === 0;

    // Semicircular scalloped curved banks with crisp white foam crest & cyan shallow rim
    if (isLand(n)) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.75)';
      for (let bx = 0; bx < TILE_SIZE; bx += 8) {
        ctx.beginPath();
        ctx.arc(px + bx + 4, py, 5, 0, Math.PI);
        ctx.fill();
      }
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let bx = 0; bx < TILE_SIZE; bx += 8) {
        ctx.arc(px + bx + 4, py, 4, 0, Math.PI);
      }
      ctx.stroke();
    }
    if (isLand(s)) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.75)';
      for (let bx = 0; bx < TILE_SIZE; bx += 8) {
        ctx.beginPath();
        ctx.arc(px + bx + 4, py + TILE_SIZE, 5, Math.PI, 0);
        ctx.fill();
      }
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let bx = 0; bx < TILE_SIZE; bx += 8) {
        ctx.arc(px + bx + 4, py + TILE_SIZE, 4, Math.PI, 0);
      }
      ctx.stroke();
    }
    if (isLand(w)) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.75)';
      for (let by = 0; by < TILE_SIZE; by += 8) {
        ctx.beginPath();
        ctx.arc(px, py + by + 4, 5, -Math.PI / 2, Math.PI / 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let by = 0; by < TILE_SIZE; by += 8) {
        ctx.arc(px, py + by + 4, 4, -Math.PI / 2, Math.PI / 2);
      }
      ctx.stroke();
    }
    if (isLand(e)) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.75)';
      for (let by = 0; by < TILE_SIZE; by += 8) {
        ctx.beginPath();
        ctx.arc(px + TILE_SIZE, py + by + 4, 5, Math.PI / 2, Math.PI * 1.5);
        ctx.fill();
      }
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let by = 0; by < TILE_SIZE; by += 8) {
        ctx.arc(px + TILE_SIZE, py + by + 4, 4, Math.PI / 2, Math.PI * 1.5);
      }
      ctx.stroke();
    }
  }

  // ----------------------------------------------------
  // DIRT PATH AUTOTILING (ORGANIC SMOOTH DIRT)
  // ----------------------------------------------------
  private drawAutotiledDirtPath(
    px: number,
    py: number,
    x: number,
    y: number,
    world: WorldV2
  ): void {
    const { ctx } = this;
    const isPath = (tx: number, ty: number): boolean => {
      const c = world.getTerrainCell(tx, ty);
      if (!c) return false;
      const b = world.blockMap.getBlock(tx, ty, c.height - 1);
      return b ? b.type === 'dirt_path' || b.type === 'bridge' : false;
    };

    const n = isPath(x, y - 1);
    const s = isPath(x, y + 1);
    const w = isPath(x - 1, y);
    const e = isPath(x + 1, y);

    // Warm natural caramel-tan dirt base matching reference
    ctx.fillStyle = '#d4a373';
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

    // Soft organic edges towards non-path grass neighbors
    ctx.fillStyle = '#b08968';
    if (!n) ctx.fillRect(px, py, TILE_SIZE, 3);
    if (!s) ctx.fillRect(px, py + TILE_SIZE - 3, TILE_SIZE, 3);
    if (!w) ctx.fillRect(px, py, 3, TILE_SIZE);
    if (!e) ctx.fillRect(px + TILE_SIZE - 3, py, 3, TILE_SIZE);

    // Subtle natural sand grain highlights (no dark hole dots)
    const hash = Math.abs((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1);
    ctx.fillStyle = '#e6ccb2';
    ctx.fillRect(px + ((hash * 17) % 20) + 6, py + ((hash * 23) % 20) + 6, 2.5, 2);
    if (hash > 0.5) {
      ctx.fillStyle = '#ddb892';
      ctx.fillRect(px + ((hash * 29) % 20) + 6, py + ((hash * 31) % 20) + 6, 3, 2);
    }
  }

  // ----------------------------------------------------
  // NATURAL GROUND WITH TEXTURE & FLOWERS
  // ----------------------------------------------------
  private drawNaturalGround(
    px: number,
    py: number,
    x: number,
    y: number,
    cell: TerrainCell,
    blockType: BlockType
  ): void {
    const { ctx } = this;
    const hash = Math.abs((Math.sin(x * 17.13 + y * 31.41) * 43758.5453) % 1);
    // Smooth low-frequency shade factor (0.0 to 1.0) to avoid per-tile checkerboards
    const smoothShade = (Math.sin(x * 0.22 + y * 0.14) * Math.cos(y * 0.22 - x * 0.11) + 1) * 0.5;

    switch (cell.biome) {
      case 'autumn_forest': {
        // Unified warm golden-green grass with subtle organic shade gradient
        ctx.fillStyle = '#5b9610';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

        if (hash > 0.65) {
          ctx.fillStyle = hash > 0.85 ? '#ea580c' : hash > 0.75 ? '#dc2626' : '#eab308';
          ctx.fillRect(px + ((hash * 21) % 24) + 4, py + ((hash * 37) % 24) + 4, 3, 2);
        }
        break;
      }
      case 'swamp_ruins': {
        ctx.fillStyle = '#183626';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        if (hash > 0.7) {
          ctx.fillStyle = '#065f46';
          ctx.fillRect(px + ((hash * 19) % 24) + 4, py + ((hash * 29) % 24) + 4, 3, 3);
        }
        break;
      }
      case 'desert_badlands': {
        ctx.fillStyle = '#c86b0a';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        if (hash > 0.6) {
          ctx.fillStyle = '#78350f';
          ctx.fillRect(px + ((hash * 23) % 24) + 4, py + ((hash * 31) % 24) + 4, 2.5, 2);
        }
        break;
      }
      case 'crystal_grove': {
        // Unified magical purple turf with sparkling amethyst glints
        ctx.fillStyle = '#6424c7';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

        if (hash > 0.6) {
          ctx.fillStyle = hash > 0.85 ? '#f3e8ff' : '#c084fc';
          ctx.fillRect(px + ((hash * 19) % 24) + 4, py + ((hash * 29) % 24) + 4, 2.5, 2.5);
        }
        break;
      }
      case 'mountain_ridge': {
        const shadeIdx = Math.min(3, Math.floor(smoothShade * 4));
        this.drawSpriteOrFallback(`stone_rock_surface_shade_${shadeIdx}`, px, py, '#64748b');
        break;
      }
      case 'lush_meadow':
      default: {
        const grassVariants = [
          'grass_textured_01',
          'grass_textured_02',
          'grass_textured_03',
          'grass_textured_04',
          'grass_textured_05',
          'grass_textured_06',
        ];
        const vKey = grassVariants[Math.floor(hash * grassVariants.length)];
        this.drawCropOrColor(vKey, px, py, '#15803d');

        // Wildflower sparkles (pink, white, blue, yellow)
        if (hash > 0.78) {
          ctx.fillStyle =
            hash > 0.94 ? '#f472b6' : hash > 0.88 ? '#ffffff' : hash > 0.83 ? '#38bdf8' : '#facc15';
          ctx.fillRect(px + ((hash * 19) % 24) + 4, py + ((hash * 31) % 24) + 4, 2.5, 2.5);
        }
        break;
      }
    }

    // Apply subtle low-frequency darkness shade gradient overlay for organic variation
    if (smoothShade > 0.2) {
      ctx.fillStyle = `rgba(0, 0, 0, ${(smoothShade * 0.11).toFixed(3)})`;
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    }
  }

  // ----------------------------------------------------
  // FARMLAND SOIL & GOLDEN WHEAT CROPS
  // ----------------------------------------------------
  private drawFarmlandSoil(px: number, py: number): void {
    const { ctx } = this;
    // Tilled soil base
    ctx.fillStyle = '#78350f';
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    ctx.fillStyle = '#451a03';
    for (let y = 3; y < TILE_SIZE; y += 8) {
      ctx.fillRect(px, py + y, TILE_SIZE, 2.5);
    }

    // Dense golden wheat stalks matching reference image
    for (let wx = 3; wx < TILE_SIZE; wx += 6) {
      ctx.fillStyle = '#ca8a04';
      ctx.fillRect(px + wx, py + 4, 2.5, TILE_SIZE - 6);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(px + wx - 1, py + 2, 4.5, 5);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(px + wx, py + 1, 2.5, 2.5);
    }
  }

  // ----------------------------------------------------
  // 2.5D EXPOSED SIDE FACES & CLIFF WALLS
  // ----------------------------------------------------
  private drawSouthSideFace(
    px: number,
    py: number,
    x: number,
    y: number,
    diffS: number,
    effCurZ: number,
    sZ: number,
    cell: TerrainCell,
    sCell: TerrainCell | null,
    world: WorldV2,
    timeMs: number
  ): void {
    const { ctx } = this;
    const faceX = px;
    const faceY = py + TILE_SIZE;
    const faceW = TILE_SIZE;
    const faceH = diffS * HEIGHT_STEP;

    // 1. Waterfall Cascade over Cliff Drop
    const isWaterHere = cell.waterLevel > 0 || cell.waterType === 'waterfall';
    const isWaterSouth = sCell && (sCell.waterLevel > 0 || sCell.waterType === 'waterfall');
    if ((isWaterHere || cell.flowAccumulation >= 20) && (isWaterSouth || sCell?.waterType === 'river')) {
      this.drawWaterfallCascade(faceX, faceY, faceW, faceH, x, y, timeMs);
      return;
    }

    // 2. Cliff Ladder / Wooden Stairs
    const stairBlock =
      world.blockMap.getBlock(x, y, effCurZ) ||
      world.blockMap.getBlock(x, y + 1, sZ) ||
      world.blockMap.getBlock(x, y, effCurZ - 1);
    if (stairBlock && (stairBlock.type === 'cliff_ladder' || stairBlock.type === 'bridge')) {
      this.drawCliffStairs(faceX, faceY, faceW, faceH, diffS);
      return;
    }

    // 3. Cave Entrance Archway
    const caveBlock =
      world.blockMap.getBlock(x, y, effCurZ - 1) ||
      world.blockMap.getBlock(x, y + 1, sZ);
    if (caveBlock && caveBlock.type === 'cave_entrance') {
      const caveCanvas = this.assets.getVariantCanvas('cave_entrance_portal');
      if (caveCanvas) {
        ctx.drawImage(caveCanvas, faceX - 4, faceY - 4, faceW + 8, Math.max(faceH + 4, 32));
        return;
      }
    }

    // 4. Biome-themed Stratified Cliff Face
    let theme: 'autumn' | 'swamp' | 'desert' | 'crystal' | 'mountain' | 'standard' = 'standard';
    if (cell.biome === 'autumn_forest') theme = 'autumn';
    else if (cell.biome === 'swamp_ruins') theme = 'swamp';
    else if (cell.biome === 'desert_badlands') theme = 'desert';
    else if (cell.biome === 'crystal_grove') theme = 'crystal';
    else if (cell.biome === 'mountain_ridge') theme = 'mountain';

    let faceKey = 'cliff_face_center';
    if (theme === 'autumn') faceKey = 'cliff_face_autumn';
    else if (theme === 'swamp') faceKey = 'cliff_face_swamp';
    else if (theme === 'desert') faceKey = 'cliff_face_desert';
    else if (theme === 'crystal') faceKey = 'cliff_face_crystal';
    else if (theme === 'mountain') faceKey = 'cliff_face_mountain';

    const cliffCanvas = this.assets.getVariantCanvas(faceKey);

    // Render individual 12px vertical strata blocks for each exposed level
    for (let k = 0; k < diffS; k++) {
      const lvlY = faceY + k * HEIGHT_STEP;
      const lvlH = HEIGHT_STEP; // exactly 12px

      if (cliffCanvas) {
        if (k === 0) {
          // Top level: turf overhang (4px) + rock strata (8px)
          ctx.drawImage(cliffCanvas, 0, 0, 32, 4, faceX, lvlY, faceW, 4);
          ctx.drawImage(cliffCanvas, 0, 6, 32, 12, faceX, lvlY + 4, faceW, 8);
        } else if (k === diffS - 1) {
          // Bottom level: rock strata (8px) + scree base (4px)
          const srcY = 6 + ((k % 2) * 8);
          ctx.drawImage(cliffCanvas, 0, srcY, 32, 10, faceX, lvlY, faceW, 8);
          ctx.drawImage(cliffCanvas, 0, 26, 32, 6, faceX, lvlY + 8, faceW, 4);
        } else {
          // Intermediate stratum level: alternating stratified rock slices
          const srcY = 6 + ((k % 2) * 8);
          ctx.drawImage(cliffCanvas, 0, srcY, 32, 12, faceX, lvlY, faceW, lvlH);
        }
      } else {
        ctx.fillStyle = '#6e4324';
        ctx.fillRect(faceX, lvlY, faceW, lvlH);
      }

      // Rounded rock pillow shading within each 12px level (organic rock texture)
      const lobePhase = ((x * 5 + k * 7) % 3);
      const lobeX1 = faceX + (lobePhase === 0 ? 8 : lobePhase === 1 ? 14 : 20);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.20)';
      ctx.fillRect(lobeX1, lvlY + 2, 1.5, lvlH - 3);

      // Distinct horizontal strata demarcation fissure between consecutive levels
      if (k > 0) {
        // Dark horizontal rock fissure joint
        ctx.fillStyle = 'rgba(15, 8, 4, 0.75)';
        ctx.fillRect(faceX, lvlY, faceW, 1.5);
        // Subtle sunlit under-rim highlight beneath the strata joint
        ctx.fillStyle = 'rgba(255, 235, 210, 0.24)';
        ctx.fillRect(faceX, lvlY + 1.5, faceW, 1);
      }

      // Outer corner edge rounding
      const wCell = world.getTerrainCell(x - 1, y);
      const wZ = wCell ? (wCell.waterLevel > 0 ? wCell.waterLevel : wCell.height) : effCurZ;
      if (effCurZ > wZ) {
        // Sunlit left edge highlight on outer corner
        ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.fillRect(faceX, lvlY, 2, lvlH);
      }

      const eCell = world.getTerrainCell(x + 1, y);
      const eZ = eCell ? (eCell.waterLevel > 0 ? eCell.waterLevel : eCell.height) : effCurZ;
      if (effCurZ > eZ) {
        // Shadow groove on right edge outer corner
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.fillRect(faceX + faceW - 2, lvlY, 2, lvlH);
      }
    }

    // Directional South-face ambient shading (South receives less direct sunlight)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.fillRect(faceX, faceY, faceW, faceH);

    // Base contact drop shadow cast onto lower ground
    const shadowH = Math.min(8, HEIGHT_STEP * 0.65);
    const grad = ctx.createLinearGradient(faceX, faceY + faceH, faceX, faceY + faceH + shadowH);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
    grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.20)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(faceX, faceY + faceH, faceW, shadowH);
  }

  private drawWaterfallCascade(
    faceX: number,
    faceY: number,
    faceW: number,
    faceH: number,
    x: number,
    y: number,
    timeMs: number
  ): void {
    const { ctx } = this;
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(faceX, faceY, faceW, faceH);

    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(faceX + 4, faceY, 6, faceH);
    ctx.fillRect(faceX + 13, faceY, 8, faceH);
    ctx.fillRect(faceX + 24, faceY, 4, faceH);

    const froth1 = (timeMs * 0.15 + x * 11) % Math.max(1, faceH);
    const froth2 = (timeMs * 0.18 + x * 17) % Math.max(1, faceH);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(faceX + 6, faceY + froth1, 4, Math.min(8, faceH));
    ctx.fillRect(faceX + 15, faceY + froth2, 5, Math.min(10, faceH));

    ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
    ctx.fillRect(faceX + 1, faceY + faceH - 5, faceW - 2, 5);
    ctx.fillStyle = 'rgba(191, 219, 254, 0.70)';
    ctx.fillRect(faceX, faceY + faceH - 2, faceW, 4);
  }

  private drawCliffStairs(
    faceX: number,
    faceY: number,
    faceW: number,
    faceH: number,
    diffS: number
  ): void {
    const { ctx } = this;
    const steps = Math.max(2, diffS * 2);
    const stepH = faceH / steps;

    ctx.fillStyle = '#451a03';
    ctx.fillRect(faceX + 3, faceY, faceW - 6, faceH);

    for (let i = 0; i < steps; i++) {
      const sy = faceY + i * stepH;
      ctx.fillStyle = '#b45309';
      ctx.fillRect(faceX + 4, sy, faceW - 8, stepH * 0.7);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(faceX + 4, sy, faceW - 8, 1.5);
      ctx.fillStyle = '#292524';
      ctx.fillRect(faceX + 4, sy + stepH * 0.7, faceW - 8, stepH * 0.3);
    }

    ctx.fillStyle = '#78350f';
    ctx.fillRect(faceX + 2, faceY, 2, faceH);
    ctx.fillRect(faceX + faceW - 4, faceY, 2, faceH);
  }

  private drawEastSideFace(
    px: number,
    py: number,
    x: number,
    y: number,
    effCurZ: number,
    eZ: number,
    cell: TerrainCell,
    eCell: TerrainCell | null,
    world: WorldV2
  ): void {
    const { ctx } = this;
    const diffE = effCurZ - eZ;

    // Check if cliff ladder / stair is placed on this step
    const hasStair =
      world.blockMap.getBlock(x, y, effCurZ)?.type === 'cliff_ladder' ||
      world.blockMap.getBlock(x, y, effCurZ - 1)?.type === 'cliff_ladder' ||
      world.blockMap.getBlock(x + 1, y, eZ)?.type === 'cliff_ladder';
    if (hasStair) {
      this.drawCliffStairs(px + TILE_SIZE - 6, py, 10, TILE_SIZE, diffE);
      return;
    }

    // 1. Shaded edge rim on the high ground (East edge facing away from top-left sun)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fillRect(px + TILE_SIZE - 2, py, 2, TILE_SIZE);

    // Subtle strata notches along the East edge
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(px + TILE_SIZE - 3, py + 8, 3, 1.5);
    ctx.fillRect(px + TILE_SIZE - 3, py + 18, 3, 1.5);
    ctx.fillRect(px + TILE_SIZE - 3, py + 26, 3, 1.5);

    // 2. Drop shadow cast onto the lower East ground (since sun is from North-West)
    const shadowW = Math.min(14, Math.max(4, diffE * 3.5));
    const shadowGrad = ctx.createLinearGradient(
      px + TILE_SIZE,
      py + diffE * HEIGHT_STEP,
      px + TILE_SIZE + shadowW,
      py + diffE * HEIGHT_STEP
    );
    shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.40)');
    shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = shadowGrad;
    ctx.fillRect(px + TILE_SIZE, py + diffE * HEIGHT_STEP, shadowW, TILE_SIZE);
  }

  private drawWestSideFace(
    px: number,
    py: number,
    x: number,
    y: number,
    effCurZ: number,
    wZ: number,
    cell: TerrainCell,
    wCell: TerrainCell | null,
    world: WorldV2
  ): void {
    const { ctx } = this;
    const diffW = effCurZ - wZ;

    // Check if cliff ladder / stair is placed on this step
    const hasStair =
      world.blockMap.getBlock(x, y, effCurZ)?.type === 'cliff_ladder' ||
      world.blockMap.getBlock(x, y, effCurZ - 1)?.type === 'cliff_ladder' ||
      world.blockMap.getBlock(x - 1, y, wZ)?.type === 'cliff_ladder';
    if (hasStair) {
      this.drawCliffStairs(px - 4, py, 10, TILE_SIZE, diffW);
      return;
    }

    // 1. Crisp sunlit edge highlight on the high ground (West edge directly struck by top-left sun)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(px, py, 2, TILE_SIZE);

    // 2. Ambient occlusion along the base where lower ground meets West cliff
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(px - 2, py + diffW * HEIGHT_STEP, 2, TILE_SIZE);
  }

  // ----------------------------------------------------
  // PROPS & STRUCTURES (DEPTH-SORTED)
  // ----------------------------------------------------
  private drawProp(prop: PropRecord): void {
    const { ctx } = this;
    const px = prop.x * TILE_SIZE;
    const py = prop.y * TILE_SIZE - prop.z * HEIGHT_STEP;

    const scale = TILE_SIZE / 16;
    const drawW = (prop.w / 16) * TILE_SIZE;
    const drawH = (prop.h / 16) * TILE_SIZE;
    const drawX = px + TILE_SIZE * 0.5 - drawW * prop.anchorX;
    const drawY = py + TILE_SIZE * 0.5 - drawH * prop.anchorY;

    // Concentric circular wake ripples in water for river stepping stones
    if (prop.type === 'river_stone') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.70)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px + TILE_SIZE * 0.5, py + TILE_SIZE * 0.5, drawW * 0.65, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
      ctx.beginPath();
      ctx.arc(px + TILE_SIZE * 0.5, py + TILE_SIZE * 0.5, drawW * 0.95, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 1. Soft oval ground contact shadow
    if (prop.type !== 'river_stone' && prop.type !== 'lily_pad') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(
        px + TILE_SIZE * 0.5,
        py + TILE_SIZE * 0.5,
        drawW * 0.35,
        drawH * 0.12,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    // 2. Check procedural variant canvas first
    const variantCanvas = this.assets.getVariantCanvas(prop.spriteId);
    if (variantCanvas) {
      ctx.drawImage(variantCanvas, drawX, drawY, drawW, drawH);
      return;
    }

    // 3. Check authentic image crop
    const crop = this.assets.getCrop(prop.spriteId);
    if (crop) {
      const img = this.assets.getImage(crop.img);
      if (img) {
        ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, drawX, drawY, drawW, drawH);
        return;
      }
    }

    // Fallback block
    ctx.fillStyle = '#15803d';
    ctx.fillRect(drawX, drawY, drawW, drawH);
  }

  // ----------------------------------------------------
  // BRIDGE & FENCE RENDERING
  // ----------------------------------------------------
  private drawBridgeTile(px: number, py: number, x: number, y: number, world: WorldV2): void {
    const { ctx } = this;
    // Solid wooden deck base
    ctx.fillStyle = '#78350f';
    ctx.fillRect(px, py + 2, TILE_SIZE, TILE_SIZE - 4);

    // Horizontal bridge deck planks (vertical wood joints)
    ctx.fillStyle = '#92400e';
    for (let bx = 1; bx < TILE_SIZE; bx += 5) {
      ctx.fillRect(px + bx, py + 3, 3.5, TILE_SIZE - 6);
    }

    // Top Handrail beam and posts
    ctx.fillStyle = '#451a03';
    ctx.fillRect(px, py, TILE_SIZE, 3.5);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(px, py + 1, TILE_SIZE, 1.5);
    ctx.fillStyle = '#5c381e';
    ctx.fillRect(px + 2, py, 3, 5);
    ctx.fillRect(px + TILE_SIZE - 5, py, 3, 5);

    // Bottom Handrail beam and posts
    ctx.fillStyle = '#451a03';
    ctx.fillRect(px, py + TILE_SIZE - 3.5, TILE_SIZE, 3.5);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(px, py + TILE_SIZE - 2.5, TILE_SIZE, 1.5);
    ctx.fillStyle = '#5c381e';
    ctx.fillRect(px + 2, py + TILE_SIZE - 5, 3, 5);
    ctx.fillRect(px + TILE_SIZE - 5, py + TILE_SIZE - 5, 3, 5);
  }

  // ----------------------------------------------------
  // UNDERGROUND MODE VIEW (3D CAVES & ORE VEINS)
  // ----------------------------------------------------
  private drawUndergroundView(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    world: WorldV2
  ): void {
    const { ctx } = this;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;

        const maxZ = cell.height;
        for (let z = 0; z < maxZ - 1; z++) {
          const block = world.blockMap.getBlock(x, y, z);
          if (!block) {
            // Air cavity inside mountain (3D Cave System)
            ctx.fillStyle = '#050505';
            ctx.fillRect(px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8);
          } else if (block.type.startsWith('ore_')) {
            const oreCanvas = this.assets.getVariantCanvas(block.type);
            if (oreCanvas) {
              ctx.drawImage(oreCanvas, px, py, TILE_SIZE, TILE_SIZE);
            } else {
              ctx.fillStyle =
                block.type === 'ore_gold'
                  ? '#f59e0b'
                  : block.type === 'ore_iron'
                  ? '#d97706'
                  : '#374151';
              ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
            }
          }
        }
      }
    }
  }

  // ----------------------------------------------------
  // UTILITIES & DEBUG OVERLAYS
  // ----------------------------------------------------
  private drawSpriteOrFallback(
    spriteId: string,
    px: number,
    py: number,
    fallbackColor?: string
  ): void {
    const variantCanvas = this.assets.getVariantCanvas(spriteId);
    if (variantCanvas) {
      this.ctx.drawImage(variantCanvas, px, py, TILE_SIZE, TILE_SIZE);
      return;
    }

    const crop = this.assets.getCrop(spriteId);
    if (crop) {
      const img = this.assets.getImage(crop.img);
      if (img) {
        this.ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, px, py, TILE_SIZE, TILE_SIZE);
        return;
      }
    }

    if (fallbackColor) {
      this.ctx.fillStyle = fallbackColor;
      this.ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    }
  }

  private drawCropOrColor(cropKey: string, px: number, py: number, fallbackColor?: string): void {
    const crop = this.assets.getCrop(cropKey);
    const tileset = this.assets.getImage('tileset');
    if (crop && tileset) {
      this.ctx.drawImage(tileset, crop.x, crop.y, crop.w, crop.h, px, py, TILE_SIZE, TILE_SIZE);
    } else if (fallbackColor) {
      this.ctx.fillStyle = fallbackColor;
      this.ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    }
  }

  private drawPlacementPreview(hover: HoverState, blockType: BlockType): void {
    const { ctx } = this;
    const px = hover.tileX * TILE_SIZE;
    const py = hover.tileY * TILE_SIZE - hover.targetZ * HEIGHT_STEP;

    ctx.save();
    ctx.fillStyle = hover.canPlace ? 'rgba(74, 222, 128, 0.45)' : 'rgba(239, 68, 68, 0.45)';
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    ctx.strokeStyle = hover.canPlace ? '#22c55e' : '#ef4444';
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    ctx.restore();
  }

  private drawDebugGrid(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    world: WorldV2
  ): void {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
    ctx.lineWidth = 1;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;
        const effZ = cell.waterLevel > 0 ? cell.waterLevel : cell.height;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE - effZ * HEIGHT_STEP;

        // Top face square
        ctx.strokeRect(px, py, TILE_SIZE, TILE_SIZE);

        // Exposed south cliff vertical face
        const sCell = world.getTerrainCell(x, y + 1);
        const sZ = sCell ? (sCell.waterLevel > 0 ? sCell.waterLevel : sCell.height) : effZ;
        if (effZ > sZ) {
          ctx.strokeRect(px, py + TILE_SIZE, TILE_SIZE, (effZ - sZ) * HEIGHT_STEP);
        }
      }
    }
    ctx.restore();
  }

  private drawDebugChunkBorders(minX: number, maxX: number, minY: number, maxY: number): void {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
    ctx.lineWidth = 2;
    const minCx = Math.floor(minX / 16);
    const maxCx = Math.ceil(maxX / 16);
    const minCy = Math.floor(minY / 16);
    const maxCy = Math.ceil(maxY / 16);
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        ctx.strokeRect(cx * 16 * TILE_SIZE, cy * 16 * TILE_SIZE, 16 * TILE_SIZE, 16 * TILE_SIZE);
      }
    }
    ctx.restore();
  }

  private drawDebugHeightmap(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    world: WorldV2
  ): void {
    const { ctx } = this;
    ctx.save();
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;
        const h = cell.height;
        const effZ = cell.waterLevel > 0 ? cell.waterLevel : h;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE - effZ * HEIGHT_STEP;

        // Distinct elevation color tiers
        const col =
          h <= 1
            ? 'rgba(37, 99, 235, 0.65)'
            : h === 2
            ? 'rgba(16, 185, 129, 0.60)'
            : h === 3
            ? 'rgba(132, 204, 22, 0.65)'
            : h === 4
            ? 'rgba(234, 179, 8, 0.70)'
            : h === 5
            ? 'rgba(249, 115, 22, 0.75)'
            : 'rgba(239, 68, 68, 0.80)';

        ctx.fillStyle = col;
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 9px monospace';
        ctx.fillText(`Z:${h}`, px + 4, py + 18);

        // Label cliff face if south neighbor is lower
        const sCell = world.getTerrainCell(x, y + 1);
        const sZ = sCell ? (sCell.waterLevel > 0 ? sCell.waterLevel : sCell.height) : effZ;
        if (effZ > sZ) {
          const diffS = effZ - sZ;
          ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
          ctx.fillRect(px, py + TILE_SIZE, TILE_SIZE, diffS * HEIGHT_STEP);
          ctx.fillStyle = '#fde047';
          ctx.font = '8px monospace';
          ctx.fillText(`ΔZ:${diffS}`, px + 3, py + TILE_SIZE + 9);
        }
      }
    }
    ctx.restore();
  }

  private drawDebugBiomes(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    world: WorldV2
  ): void {
    const { ctx } = this;
    const colors: Record<string, string> = {
      lush_meadow: 'rgba(34, 197, 94, 0.65)',
      autumn_forest: 'rgba(249, 115, 22, 0.65)',
      swamp_ruins: 'rgba(20, 184, 166, 0.65)',
      desert_badlands: 'rgba(234, 179, 8, 0.65)',
      crystal_grove: 'rgba(168, 85, 247, 0.65)',
      mountain_ridge: 'rgba(148, 163, 184, 0.65)',
      farmland_plateau: 'rgba(250, 204, 21, 0.65)',
      ocean: 'rgba(59, 130, 246, 0.65)',
      beach: 'rgba(253, 224, 71, 0.65)',
    };
    ctx.save();
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;
        const effZ = cell.waterLevel > 0 ? cell.waterLevel : cell.height;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE - effZ * HEIGHT_STEP;
        ctx.fillStyle = colors[cell.biome] ?? 'rgba(255, 255, 255, 0.3)';
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      }
    }
    ctx.restore();
  }

  private drawDebugHydrology(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    world: WorldV2
  ): void {
    const { ctx } = this;
    ctx.save();
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;
        const effZ = cell.waterLevel > 0 ? cell.waterLevel : cell.height;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE - effZ * HEIGHT_STEP;

        if (cell.flowAccumulation > 10 && cell.flowDir) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = Math.min(4, Math.max(1, cell.flowAccumulation * 0.05));
          ctx.beginPath();
          ctx.moveTo(px + TILE_SIZE / 2, py + TILE_SIZE / 2);
          const targetCell = world.getTerrainCell(x + cell.flowDir[0], y + cell.flowDir[1]);
          const targetZ = targetCell ? (targetCell.waterLevel > 0 ? targetCell.waterLevel : targetCell.height) : effZ;
          const targetPx = (x + cell.flowDir[0]) * TILE_SIZE + TILE_SIZE / 2;
          const targetPy = (y + cell.flowDir[1]) * TILE_SIZE - targetZ * HEIGHT_STEP + TILE_SIZE / 2;
          ctx.lineTo(targetPx, targetPy);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  private drawDebugCollision(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    world: WorldV2
  ): void {
    const { ctx } = this;
    ctx.save();
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;
        const effZ = cell.waterLevel > 0 ? cell.waterLevel : cell.height;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE - effZ * HEIGHT_STEP;

        // 1. South traversal barrier / step check
        const sRes = world.canTraverse(x, y, x, y + 1);
        if (sRes.reason === 'ladder' || sRes.reason === 'stairs') {
          ctx.strokeStyle = '#06b6d4';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(px, py + TILE_SIZE);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
        } else if (!sRes.walkable) {
          // Impassable cliff wall (ΔZ >= 2 or deep water)
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(px, py + TILE_SIZE);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
        } else if (sRes.deltaZ !== 0) {
          // Walkable elevation step (ΔZ = ±1)
          ctx.strokeStyle = '#22c55e';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(px, py + TILE_SIZE);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // 2. East traversal barrier / step check
        const eRes = world.canTraverse(x, y, x + 1, y);
        if (eRes.reason === 'ladder' || eRes.reason === 'stairs') {
          ctx.strokeStyle = '#06b6d4';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(px + TILE_SIZE, py);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
        } else if (!eRes.walkable) {
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(px + TILE_SIZE, py);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
        } else if (eRes.deltaZ !== 0) {
          ctx.strokeStyle = '#22c55e';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(px + TILE_SIZE, py);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
    ctx.restore();
  }
}
