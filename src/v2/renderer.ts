import { AssetManagerV2 } from "./assets";
import { BLOCK_DEFS, CHUNK_SIZE } from "./blocks";
import { ChunkManager } from "./chunkManager";
import { EntityManagerV2, getEnemyAnimSpec } from "./entities";
import type { FloatingText, WorldDrop } from "./inventory";
import { ITEM_DEFS } from "./items";
import type { WorldSystemsV2 } from "./systems";
import { BlockRecord, BlockType, DebugViewOptions, PropRecord, TerrainCell } from "./types";
import { WorldV2 } from "./world";

export const TILE_SIZE = 32;
export const HEIGHT_STEP = 28;

/**
 * Explicit mapping of every block type's top and side textures so placed blocks
 * and previews render with matching top and side materials.
 */
export const BLOCK_TEXTURE_MAP: Partial<Record<BlockType, { top: string; side: string }>> = {
  grass: { top: "grass_textured_01", side: "cliff_face_center" },
  dirt: { top: "dirt_block_tile", side: "dirt_block_tile" },
  stone: { top: "stone_tile_01", side: "stone_tile_01" },
  sand: { top: "sand_tile_01", side: "sand_tile_01" },
  snow: { top: "snow_grass", side: "snow_grass" },
  cobble_road: { top: "cobble_road_tile", side: "cobble_road_tile" },
  bridge: { top: "wood_floor_tile", side: "wood_floor_tile" },
  pier: { top: "pier_wood", side: "pier_wood" },
  wood_floor: { top: "wood_floor_tile", side: "wood_floor_tile" },
  stone_floor: { top: "stone_floor_tile", side: "stone_floor_tile" },
  wood_wall: { top: "wood_wall_texture", side: "wood_wall_texture" },
  stone_wall: { top: "stone_wall_tile", side: "stone_wall_tile" },
  plaster_wall: { top: "plaster_wall_tile", side: "plaster_wall_tile" },
  brick_wall: { top: "brick_wall_tile", side: "brick_wall_tile" },
  window_wall: { top: "window_wall_tile", side: "window_wall_tile" },
  door_closed: { top: "door_closed_tile", side: "door_closed_tile" },
  door_open: { top: "door_open_tile", side: "door_open_tile" },
  roof_tile: { top: "roof_terracotta", side: "roof_terracotta" },
  ore_coal: { top: "ore_coal", side: "ore_coal" },
  ore_iron: { top: "ore_iron", side: "ore_iron" },
  ore_gold: { top: "ore_gold", side: "ore_gold" },
};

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
  isWaterDeck?: boolean;
}

export type WeatherType = 'clear' | 'overcast' | 'rain' | 'storm';

export interface EnvironmentRenderState {
  gameMinutes: number;
  weather: WeatherType;
  stormFlash?: number;
  systems?: WorldSystemsV2;
  drops?: WorldDrop[];
  floatingTexts?: FloatingText[];
  digProgress?: { tileX: number; tileY: number; topZ: number; progress: number } | null;
}

export class RendererV2 {
  private ctx: CanvasRenderingContext2D;
  private lightCanvas: HTMLCanvasElement;
  private lightCtx: CanvasRenderingContext2D;
  private assets: AssetManagerV2;
  public chunkManager = new ChunkManager();
  private lastWorldSeed = "";
  private currentVisibleChunkKeys = new Set<string>();
  private currentPlayerPos: { x: number; y: number } | null = null;
  private playerPositions: Array<{ x: number; y: number }> = [];
  private currentWeather: WeatherType = 'clear';
  private currentSystems: WorldSystemsV2 | null = null;
  private silhouetteCache = new Map<string, HTMLCanvasElement>();
  private cleanTreeFrameCache = new Map<string, HTMLCanvasElement>();
  private sunState: {
    sunDX: number; // shadow direction X (away from sun)
    sunDY: number; // shadow direction Y (away from sun)
    sunSlope: number; // height drop per tile along shadow (tan elevation)
    shearX: number; // affine horizontal skew for sprite silhouette shadows
    scaleY: number; // affine vertical projection factor for sprite silhouette shadows
    alpha: number; // overall shadow opacity scaled by time & weather
    isNight: boolean;
  } = { sunDX: 0.7, sunDY: 0.7, sunSlope: 0.9, shearX: 0.4, scaleY: 0.36, alpha: 0.28, isNight: false };

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    this.ctx = ctx;
    this.lightCanvas = document.createElement("canvas");
    const lctx = this.lightCanvas.getContext("2d");
    if (!lctx) throw new Error("Light 2D context unavailable");
    this.lightCtx = lctx;
    this.assets = AssetManagerV2.get();
    ctx.imageSmoothingEnabled = false;
  }

  private getColumnRenderInfo(
    x: number,
    y: number,
    cell: TerrainCell,
    world: WorldV2,
  ): {
    effCurZ: number;
    topZ: number;
    topBlock: BlockRecord | undefined;
    isWaterSurface: boolean;
    isWaterDeck: boolean;
  } {
    const topZ = world.blockMap.getColumnTopZ(x, y);
    const topBlock =
      topZ >= 0 ? world.blockMap.getBlock(x, y, topZ) : undefined;

    if (cell.waterLevel > 0) {
      if (topZ < cell.waterLevel) {
        return {
          effCurZ: cell.waterLevel,
          topZ,
          topBlock,
          isWaterSurface: true,
          isWaterDeck: false,
        };
      }
      if (
        topZ === cell.waterLevel &&
        (topBlock?.type === "bridge" || topBlock?.type === "pier")
      ) {
        return {
          effCurZ: cell.waterLevel,
          topZ,
          topBlock,
          isWaterSurface: true,
          isWaterDeck: true,
        };
      }
      return {
        effCurZ: topZ + 1,
        topZ,
        topBlock,
        isWaterSurface: true,
        isWaterDeck: false,
      };
    }

    return {
      effCurZ: Math.max(0, topZ + 1),
      topZ,
      topBlock,
      isWaterSurface: false,
      isWaterDeck: false,
    };
  }

  private getVisualZAt(
    x: number,
    y: number,
    world: WorldV2,
    fallbackZ: number,
  ): number {
    const cell = world.peekTerrainCell(x, y);
    if (!cell) return fallbackZ;
    return this.getColumnRenderInfo(x, y, cell, world).effCurZ;
  }

  screenToWorldTile(
    screenX: number,
    screenY: number,
    cam: CameraState,
    world: WorldV2,
  ): { tileX: number; tileY: number } {
    const wx = (screenX - this.canvas.width / 2) / cam.zoom + cam.x;
    const wy = (screenY - this.canvas.height / 2) / cam.zoom + cam.y;
    const tx = Math.floor(wx / TILE_SIZE);
    const approxTy = Math.floor(wy / TILE_SIZE);

    // 2.5D Elevation Raycast: First prefer exact UPPER FACES from front (south) to back (north)
    // so clicking on a tile always identifies that tile's upper face cleanly.
    for (let cy = approxTy + 14; cy >= approxTy - 1; cy--) {
      const cell = world.getTerrainCell(tx, cy);
      if (!cell) continue;

      const effZ = this.getColumnRenderInfo(tx, cy, cell, world).effCurZ;
      const topY = cy * TILE_SIZE - effZ * HEIGHT_STEP;
      const botTopFaceY = topY + TILE_SIZE;

      if (wy >= topY && wy < botTopFaceY) {
        return { tileX: tx, tileY: cy };
      }
    }

    // Fallback: check exposed vertical south cliff faces
    for (let cy = approxTy + 14; cy >= approxTy - 1; cy--) {
      const cell = world.getTerrainCell(tx, cy);
      if (!cell) continue;

      const effZ = this.getColumnRenderInfo(tx, cy, cell, world).effCurZ;
      const topY = cy * TILE_SIZE - effZ * HEIGHT_STEP;
      const botTopFaceY = topY + TILE_SIZE;
      const sZ = this.getVisualZAt(tx, cy + 1, world, effZ);
      const diffS = Math.max(0, effZ - sZ);
      const cliffBotY = botTopFaceY + diffS * HEIGHT_STEP;

      if (wy >= botTopFaceY && wy < cliffBotY) {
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
    timeMs: number,
    entities?: EntityManagerV2,
    isBuildMode = false,
    env?: EnvironmentRenderState,
  ): void {
    this.currentPlayerPos = entities
      ? { x: entities.playerEntity.position.x, y: entities.playerEntity.position.y }
      : null;
    this.playerPositions = [];
    if (entities) {
      this.playerPositions.push({ x: entities.playerEntity.position.x, y: entities.playerEntity.position.y });
      for (const rp of entities.remotePlayers.values()) {
        this.playerPositions.push({ x: rp.entity.position.x, y: rp.entity.position.y });
      }
    }
    this.currentWeather = env?.weather ?? 'clear';
    this.currentSystems = env?.systems ?? null;
    this.sunState = this.computeSunState(env?.gameMinutes ?? (8 * 60 + 30), this.currentWeather);
    const { ctx, canvas } = this;
    ctx.imageSmoothingEnabled = false;

    // Atmospheric deep background
    ctx.fillStyle = debug.showUnderground ? "#040608" : "#0b131e";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // Sync voxel chunk meshes incrementally without blocking the render loop
    if (world.seed !== this.lastWorldSeed) {
      this.lastWorldSeed = world.seed;
      this.chunkManager.clear();
    }
    const dirtyBlocks = world.blockMap.consumeDirtyBlockChanges();
    for (const db of dirtyBlocks) {
      this.chunkManager.onBlockChanged(world.blockMap, db.x, db.y, db.z);
    }
    const dirtyChunkKeys = world.blockMap.consumeDirtyChunks();
    for (const dk of dirtyChunkKeys) {
      this.chunkManager.markDirtyByKey(dk, -50);
    }
    const loadedChunkCoords = world.blockMap.getLoadedChunkCoords();
    const camCenterCx = Math.floor(cam.x / (CHUNK_SIZE * TILE_SIZE));
    const camCenterCy = Math.floor(cam.y / (CHUNK_SIZE * TILE_SIZE));
    this.chunkManager.processAsyncMeshing(
      world.blockMap,
      loadedChunkCoords,
      camCenterCx,
      camCenterCy,
      3.0,
    );

    // Frustum + distance culling across all loaded chunks
    const culling = this.chunkManager.cullChunks(
      loadedChunkCoords,
      cam,
      canvas.width,
      canvas.height,
      TILE_SIZE,
      HEIGHT_STEP,
    );
    this.currentVisibleChunkKeys = culling.visibleKeys;

    const halfW = canvas.width / 2 / cam.zoom;
    const halfH = canvas.height / 2 / cam.zoom;
    const minX = Math.floor((cam.x - halfW) / TILE_SIZE) - 2;
    const maxX = Math.ceil((cam.x + halfW) / TILE_SIZE) + 2;
    const minY = Math.floor((cam.y - halfH) / TILE_SIZE) - 4;
    const maxY = Math.ceil((cam.y + halfH) / TILE_SIZE) + 8; // Extra padding for high elevation tiles

    // Spatial chunk-based prop lookup (no full-world scan!)
    const propsByRow = new Map<number, PropRecord[]>();
    if (!debug.showUnderground) {
      const visibleProps = world.getPropsInBounds(minX - 2, maxX + 2, minY - 2, maxY + 2);
      for (const prop of visibleProps) {
        const row = Math.floor(prop.y);
        let list = propsByRow.get(row);
        if (!list) {
          list = [];
          propsByRow.set(row, list);
        }
        list.push(prop);
      }
      for (const list of propsByRow.values()) {
        list.sort((a, b) => a.x - b.x);
      }
    }

    // Detect if the player is occluded behind taller terrain south of them.
    // We no longer fade boxy rectangular tiles around dug blocks — instead we draw a
    // soft circular peek silhouette directly around the player after the terrain pass.
    let playerOccluded = false;
    if (entities && !debug.showUnderground) {
      const pX = entities.player.x;
      const pY = entities.player.y;
      const pTx = Math.floor(pX);
      const pTy = Math.floor(pY);
      const pVisZ = entities.getVisualZ(entities.playerEntity.id, pX, pY, world);
      const pScreenBot = pY * TILE_SIZE - pVisZ * HEIGHT_STEP;
      const pScreenTop = pScreenBot - 40;

      for (let cy = pTy + 1; cy <= pTy + 7; cy++) {
        const c = world.peekTerrainCell(pTx, cy);
        if (!c) continue;
        const colZ = this.getColumnRenderInfo(pTx, cy, c, world).effCurZ;
        if (colZ <= pVisZ + 0.25) continue;
        const tileTopY = cy * TILE_SIZE - colZ * HEIGHT_STEP;
        const tileBotY = tileTopY + TILE_SIZE;
        if (tileTopY < pScreenBot && tileBotY > pScreenTop) {
          playerOccluded = true;
          break;
        }
      }
    }

    // Collect excavated shaft mouths to render natural edge block variants above occluding rows
    const shaftMouths: Array<{ x: number; y: number; surfaceZ: number; depth: number; topZ: number }> = [];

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
        // Skip tiles belonging to frustum- or distance-culled chunks
        const tileChunkKey = `${Math.floor(x / CHUNK_SIZE)},${Math.floor(y / CHUNK_SIZE)}`;
        if (!this.currentVisibleChunkKeys.has(tileChunkKey)) continue;

        const cell = world.peekTerrainCell(x, y);
        if (!cell) continue;

        const colInfo = this.getColumnRenderInfo(x, y, cell, world);
        const effCurZ = colInfo.effCurZ;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE - effCurZ * HEIGHT_STEP;

        // A. Top Face (Water, Decks, Paths, Floors, Walls, Furniture, Natural Terrain)
        if (colInfo.isWaterSurface && colInfo.topZ < cell.waterLevel) {
          this.drawWaterTile(px, py, x, y, cell, world, timeMs);
          const hasBridge =
            world.blockMap.getBlock(x, y, 2)?.type === "bridge" ||
            world.blockMap.getBlock(x, y, cell.height)?.type === "bridge";
          if (hasBridge) {
            this.drawBridgeTile(px, py, x, y, world);
          }
        } else if (colInfo.isWaterDeck && colInfo.topBlock) {
          this.drawWaterTile(px, py, x, y, cell, world, timeMs);
          if (colInfo.topBlock.type === "pier") {
            this.drawSpriteOrFallback("pier_wood", px, py, "#854d0e");
          } else {
            this.drawBridgeTile(px, py, x, y, world);
          }
        } else {
          if (colInfo.isWaterSurface) {
            const waterPy = y * TILE_SIZE - cell.waterLevel * HEIGHT_STEP;
            this.drawWaterTile(px, waterPy, x, y, cell, world, timeMs);
          }
          if (colInfo.topZ < 0) {
            this.ctx.fillStyle = "#1c1917";
            this.ctx.fillRect(px, py, TILE_SIZE + 0.75, TILE_SIZE + 0.75);
          } else {
            const blockType = colInfo.topBlock
              ? colInfo.topBlock.type
              : cell.surfaceMaterial;
            this.drawColumnTopFace(
              px,
              py,
              x,
              y,
              effCurZ,
              colInfo.topZ,
              blockType,
              colInfo.topBlock,
              cell,
              world,
            );
          }
        }

        // A2. Universal height-aware sub-tile sun shadow (2x2 quadrants per tile):
        // Works accurately for ANY height delta including 1-block-high platforms at all sun angles!
        if (!debug.showUnderground && this.sunState.alpha > 0.02) {
          const halfT = TILE_SIZE * 0.5;
          for (let qy = 0; qy < 2; qy++) {
            for (let qx = 0; qx < 2; qx++) {
              const sampleX = x + (qx === 0 ? 0.25 : 0.75);
              const sampleY = y + (qy === 0 ? 0.25 : 0.75);
              const s = this.computePointSunShadow(x, y, sampleX, sampleY, effCurZ, world);
              if (s > 0.01) {
                ctx.fillStyle = `rgba(15, 25, 58, ${(s * this.sunState.alpha).toFixed(3)})`;
                ctx.fillRect(px + qx * halfT - 0.25, py + qy * halfT - 0.25, halfT + 0.5, halfT + 0.5);
              }
            }
          }
        }

        // Skip side faces in underground debug mode
        if (debug.showUnderground) continue;

        // B. Exposed Vertical East Side Face (if east neighbor is lower)
        const eCell = world.peekTerrainCell(x + 1, y);
        const eZ = this.getVisualZAt(x + 1, y, world, effCurZ);
        if (effCurZ > eZ) {
          this.drawEastSideFace(px, py, x, y, effCurZ, eZ, cell, eCell, world);
        }

        // C. Exposed Vertical West Side Face (sunlit left highlight edge)
        const wCell = world.peekTerrainCell(x - 1, y);
        const wZ = this.getVisualZAt(x - 1, y, world, effCurZ);
        if (effCurZ > wZ) {
          this.drawWestSideFace(px, py, x, y, effCurZ, wZ, cell, wCell, world);
        }

        // D. Exposed Vertical South Side Face (connecting down to south neighbor)
        const sCell = world.peekTerrainCell(x, y + 1);
        const sZ = this.getVisualZAt(x, y + 1, world, effCurZ);
        if (effCurZ > sZ) {
          const diffS = effCurZ - sZ;
          this.drawSouthSideFace(
            px,
            py,
            x,
            y,
            diffS,
            effCurZ,
            sZ,
            cell,
            sCell,
            world,
            timeMs,
          );
        }
      }

      // 1b. Row-clipped ground shadow band: casts full unclipped tree/house/bush shadows
      // onto row y from props on rows [y-3 .. y] on the same/lower elevation plane!
      if (!debug.showUnderground && this.sunState.alpha > 0.02) {
        const bandProps: PropRecord[] = [];
        for (let pyRow = y - 3; pyRow <= y; pyRow++) {
          const list = propsByRow.get(pyRow);
          if (list) bandProps.push(...list);
        }
        if (bandProps.length > 0) {
          for (const pr of bandProps) {
            const bandY = y * TILE_SIZE - pr.z * HEIGHT_STEP;
            ctx.save();
            ctx.beginPath();
            ctx.rect((minX - 2) * TILE_SIZE, bandY - 0.5, (maxX - minX + 5) * TILE_SIZE, TILE_SIZE + 1);
            ctx.clip();
            this.drawPropShadowOnly(pr);
            ctx.restore();
          }
        }
      }

      // 2. Interleaved Row Drawables: sorted by exact continuous (baselineY, z, x, id)
      // Rendered inside row y so tall cliffs on row y+1 properly occlude objects behind them!
      if (!debug.showUnderground) {
        type RowDrawable = { baselineY: number; z: number; x: number; id: string; draw: () => void };
        const drawables: RowDrawable[] = [];

        const rowProps = propsByRow.get(y);
        if (rowProps) {
          for (const prop of rowProps) {
            drawables.push({
              baselineY: prop.y + 0.5,
              z: prop.z,
              x: prop.x,
              id: `p_${prop.id}`,
              draw: () => this.drawProp(prop),
            });
          }
        }

        // World dropped items on row y
        if (env?.drops) {
          for (const d of env.drops) {
            if (Math.floor(d.y) === y && d.x >= minX - 2 && d.x <= maxX + 2) {
              drawables.push({
                baselineY: d.y,
                z: d.z,
                x: d.x,
                id: `d_${d.id}`,
                draw: () => this.drawWorldDrop(d, timeMs),
              });
            }
          }
        }

        // Standing village farm crops on row y (depth-sorted against animals, NPCs, & players!)
        for (let cx = minX; cx <= maxX; cx++) {
          const topZ = world.blockMap.getColumnTopZ(cx, y);
          if (topZ < 0) continue;
          const b = world.blockMap.getBlock(cx, y, topZ);
          const cell = world.getTerrainCell(cx, y);
          // Record excavated columns so natural edge block variants frame the opening
          if (cell && cell.waterLevel === 0 && topZ < cell.height - 1) {
            const depth = cell.height - 1 - topZ;
            shaftMouths.push({
              x: cx,
              y,
              surfaceZ: cell.height,
              depth,
              topZ,
            });
          }
          if (b?.type === 'cliff_ladder') {
            const lx = cx * TILE_SIZE;
            const ly = y * TILE_SIZE - (topZ + 1) * HEIGHT_STEP;
            ctx.save();
            // Wooden mine ladder / rope rails & rungs visible from above
            ctx.fillStyle = '#78350f';
            ctx.fillRect(lx + 7, ly + 2, 3, TILE_SIZE - 4);
            ctx.fillRect(lx + TILE_SIZE - 10, ly + 2, 3, TILE_SIZE - 4);
            ctx.fillStyle = '#d97706';
            for (let ry = 5; ry < TILE_SIZE - 4; ry += 7) {
              ctx.fillRect(lx + 8, ly + ry, TILE_SIZE - 16, 3);
            }
            ctx.restore();
          }
          if (b?.type === 'wheat_crop') {
            const cropZ = topZ + 1;
            drawables.push({
              baselineY: y + 0.62,
              z: cropZ,
              x: cx,
              id: `wc_${cx}_${y}`,
              draw: () => this.drawStandingCrop(cx, y, cropZ, timeMs),
            });
          }
        }

        // Growing crop plots on row y
        if (env?.systems) {
          for (const plot of env.systems.crops.values()) {
            if (plot.y === y && plot.x >= minX - 1 && plot.x <= maxX + 1) {
              drawables.push({
                baselineY: plot.y + 0.65,
                z: plot.z,
                x: plot.x,
                id: `c_${plot.x}_${plot.y}`,
                draw: () => this.drawCropPlot(plot),
              });
            }
          }
        }

        if (entities) {
          const zScale = 0.72;
          for (const a of entities.animals) {
            if (Math.floor(a.position.y) === y && a.position.x >= minX - 2 && a.position.x <= maxX + 2) {
              const az = entities.getVisualZ(a.id, a.position.x, a.position.y, world);
              const gz = entities.getGroundZ(a.position.x, a.position.y, world);
              const baseZ = Math.min(az, gz);
              drawables.push({
                baselineY: a.position.y,
                z: az,
                x: a.position.x,
                id: `a_${a.id}`,
                draw: () => {
                  const sx = Math.round(a.position.x * TILE_SIZE);
                  const groundSy = Math.round(a.position.y * TILE_SIZE - baseZ * HEIGHT_STEP);
                  a.anim.fallOffsetPx = Math.max(0, (az - gz) * HEIGHT_STEP);
                  entities.lifeformRenderer.renderEntity(ctx, a, TILE_SIZE, false, sx, groundSy, zScale);
                },
              });
            }
          }
          for (const npc of entities.npcs) {
            if (Math.floor(npc.position.y) === y && npc.position.x >= minX - 2 && npc.position.x <= maxX + 2) {
              const nz = entities.getVisualZ(npc.id, npc.position.x, npc.position.y, world);
              const gz = entities.getGroundZ(npc.position.x, npc.position.y, world);
              const baseZ = Math.min(nz, gz);
              drawables.push({
                baselineY: npc.position.y,
                z: nz,
                x: npc.position.x,
                id: `n_${npc.id}`,
                draw: () => {
                  const sx = Math.round(npc.position.x * TILE_SIZE);
                  const groundSy = Math.round(npc.position.y * TILE_SIZE - baseZ * HEIGHT_STEP);
                  npc.anim.fallOffsetPx = Math.max(0, (nz - gz) * HEIGHT_STEP);
                  entities.lifeformRenderer.renderEntity(ctx, npc, TILE_SIZE, false, sx, groundSy, zScale);
                },
              });
            }
          }
          for (const en of entities.enemies) {
            if (Math.floor(en.y) === y && en.x >= minX - 2 && en.x <= maxX + 2) {
              const ez = entities.getVisualZ(en.id, en.x, en.y, world);
              const gz = entities.getGroundZ(en.x, en.y, world);
              const baseZ = Math.min(ez, gz);
              drawables.push({
                baselineY: en.y,
                z: ez,
                x: en.x,
                id: `e_${en.id}`,
                draw: () => {
                  const esx = Math.round(en.x * TILE_SIZE);
                  const groundSy = Math.round(en.y * TILE_SIZE - baseZ * HEIGHT_STEP);
                  const esy = Math.round(en.y * TILE_SIZE - ez * HEIGHT_STEP);
                  const airDiff = Math.max(0, ez - gz);
                  const eShadowScale = Math.max(0.65, 1.0 - airDiff * 0.25);
                  entities.lifeformRenderer.renderShadow(ctx, esx, groundSy, 8 * zScale * eShadowScale, 3.2 * zScale * eShadowScale);
                  const { spec } = getEnemyAnimSpec(en);
                  const eImg = this.assets.getStrip(spec.stripKey);
                  if (eImg && eImg.width > 0) {
                    const fw = Math.floor(eImg.width / spec.totalFrames);
                    const fh = eImg.height;
                    const fIdx = en.frame % spec.totalFrames;
                    ctx.save();
                    if (en.state === 'DEAD') ctx.globalAlpha = Math.max(0.15, en.deathTimer / 1.2);
                    if (en.hurtTimer > 0) ctx.filter = 'brightness(2.0)';
                    ctx.translate(esx, esy);
                    if (en.facing === 'LEFT') ctx.scale(-1, 1);
                    const eScale = 1.65;
                    ctx.drawImage(eImg, fIdx * fw, 0, fw, fh, (-fw * eScale) / 2, -fh * eScale * 0.625, fw * eScale, fh * eScale);
                    ctx.restore();
                  }
                },
              });
            }
          }
          for (const rp of entities.remotePlayers.values()) {
            if (Math.floor(rp.entity.position.y) === y) {
              const gz = entities.getGroundZ(rp.entity.position.x, rp.entity.position.y, world);
              const baseZ = Math.min(rp.z, gz);
              drawables.push({
                baselineY: rp.entity.position.y,
                z: rp.z,
                x: rp.entity.position.x,
                id: `r_${rp.sessionId}`,
                draw: () => {
                  const rpx = Math.round(rp.entity.position.x * TILE_SIZE);
                  const groundSy = Math.round(rp.entity.position.y * TILE_SIZE - baseZ * HEIGHT_STEP);
                  rp.entity.anim.fallOffsetPx = Math.max(0, (rp.z - gz) * HEIGHT_STEP);
                  entities.lifeformRenderer.renderEntity(ctx, rp.entity, TILE_SIZE, false, rpx, groundSy, zScale);
                  this.drawNameplate(rpx, Math.round(rp.entity.position.y * TILE_SIZE - rp.z * HEIGHT_STEP) - 38, rp.name, '#38bdf8');
                },
              });
            }
          }
          // Moored unoccupied coracle boats on row y
          for (const boat of entities.coracles) {
            if (boat.occupiedBy) continue;
            if (Math.floor(boat.y) === y && boat.x >= minX - 2 && boat.x <= maxX + 2) {
              drawables.push({
                baselineY: boat.y,
                z: boat.z,
                x: boat.x,
                id: boat.id,
                draw: () => {
                  const sx = Math.round(boat.x * TILE_SIZE);
                  const sy = Math.round(boat.y * TILE_SIZE - boat.z * HEIGHT_STEP);
                  this.drawCoracleSprite(sx, sy, boat.facing, timeMs, false);
                },
              });
            }
          }
          const pe = entities.playerEntity;
          if (Math.floor(pe.position.y) === y) {
            const pz = entities.getVisualZ(pe.id, pe.position.x, pe.position.y, world);
            const gz = entities.getGroundZ(pe.position.x, pe.position.y, world);
            const baseZ = Math.min(pz, gz);
            drawables.push({
              baselineY: pe.position.y,
              z: pz,
              x: pe.position.x,
              id: `local_${pe.id}`,
              draw: () => {
                const sx = Math.round(pe.position.x * TILE_SIZE);
                const groundSy = Math.round(pe.position.y * TILE_SIZE - baseZ * HEIGHT_STEP);
                if (entities.player.inBoat) {
                  const bob = Math.sin(timeMs * 0.004) * 1.5;
                  this.drawCoracleSprite(sx, groundSy + bob, entities.player.facing, timeMs, pe.movement.isMoving);
                  pe.anim.fallOffsetPx = 6 - bob;
                } else {
                  pe.anim.fallOffsetPx = Math.max(0, (pz - gz) * HEIGHT_STEP);
                }
                entities.lifeformRenderer.renderEntity(ctx, pe, TILE_SIZE, false, sx, groundSy, zScale);
              },
            });
          }
        }

        drawables.sort((a, b) => {
          if (Math.abs(a.baselineY - b.baselineY) > 0.001) return a.baselineY - b.baselineY;
          if (Math.abs(a.z - b.z) > 0.001) return a.z - b.z;
          if (Math.abs(a.x - b.x) > 0.001) return a.x - b.x;
          return a.id.localeCompare(b.id);
        });
        for (const item of drawables) {
          item.draw();
        }
      }
    }

    // Floating heart particles, VFX dust/glints, & ambient birds
    if (entities && !debug.showUnderground) {
      for (const v of entities.vfx) {
        const vImg = this.assets.getStrip(v.stripId);
        if (vImg && vImg.width > 0) {
          const fw = Math.floor(vImg.width / v.totalFrames);
          const fh = vImg.height;
          const vx = v.x * TILE_SIZE;
          const vy = v.y * TILE_SIZE - v.z * HEIGHT_STEP;
          ctx.drawImage(vImg, v.frame * fw, 0, fw, fh, vx - (fw * v.scale) / 2, vy - (fh * v.scale) / 2, fw * v.scale, fh * v.scale);
        }
      }
      for (const b of entities.birds) {
        const bImg = this.assets.getStrip('animal_bird');
        if (bImg && bImg.width > 0) {
          const fw = Math.floor(bImg.width / 4);
          const fh = bImg.height;
          const bz = entities.getGroundZ(b.x, b.y, world);
          const bx = Math.round(b.x * TILE_SIZE);
          const groundY = Math.round(b.y * TILE_SIZE - bz * HEIGHT_STEP);
          const drawW = Math.round(fw * 1.15);
          const drawH = Math.round(fh * 1.15);
          const by = groundY - drawH + 4;
          const viewTop = cam.y - this.canvas.height / (2 * cam.zoom);
          if (by + drawH >= viewTop) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
            ctx.beginPath();
            ctx.ellipse(bx, groundY - 1, 5.5, 2.4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.save();
            ctx.translate(bx, by);
            if (b.vx > 0) {
              ctx.scale(-1, 1);
            }
            ctx.drawImage(bImg, b.frame * fw, 0, fw, fh, -drawW / 2, 0, drawW, drawH);
            ctx.restore();
          }
        }
      }
      const elevatedParticles = entities.particles.map((pt) => {
        const pz = entities.getGroundZ(pt.x, pt.y, world);
        return { ...pt, y: pt.y - (pz * HEIGHT_STEP) / TILE_SIZE };
      });
      entities.lifeformRenderer.renderParticles(ctx, elevatedParticles, TILE_SIZE);

      // Fishing bobber & cast line
      if (entities.fishingBobber && entities.fishingState !== 'NONE') {
        const pe = entities.playerEntity;
        const fx = pe.position.x * TILE_SIZE;
        const fy = pe.position.y * TILE_SIZE - entities.player.z * HEIGHT_STEP - 14;
        const bob = Math.sin(timeMs * 0.008) * (entities.fishingState === 'REELING' ? 3.5 : 1.5);
        const bx = entities.fishingBobber.x * TILE_SIZE;
        const by = entities.fishingBobber.y * TILE_SIZE - entities.fishingBobber.z * HEIGHT_STEP + bob;
        ctx.save();
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.quadraticCurveTo((fx + bx) / 2, Math.min(fy, by) - 10, bx, by);
        ctx.stroke();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(bx, by, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(bx, by - 1, 2, 0, Math.PI);
        ctx.fill();
        if (entities.fishingState === 'REELING') {
          ctx.font = 'bold 14px sans-serif';
          ctx.fillStyle = '#facc15';
          ctx.textAlign = 'center';
          ctx.fillText('!', bx, by - 10);
        }
        ctx.restore();
      }

      // Speech & emote bubbles
      if (env?.systems) {
        for (const b of env.systems.bubbles) {
          let bx = 0;
          let by = 0;
          let found = false;
          if (b.entityKey === 'local') {
            bx = entities.playerEntity.position.x * TILE_SIZE;
            by = entities.playerEntity.position.y * TILE_SIZE - entities.player.z * HEIGHT_STEP - 44;
            found = true;
          } else {
            const rp = entities.remotePlayers.get(b.entityKey);
            if (rp) {
              bx = rp.entity.position.x * TILE_SIZE;
              by = rp.entity.position.y * TILE_SIZE - rp.z * HEIGHT_STEP - 50;
              found = true;
            }
          }
          if (found && b.text) {
            ctx.save();
            ctx.font = 'bold 10px Outfit, sans-serif';
            const tw = Math.min(180, ctx.measureText(b.text).width + 14);
            ctx.globalAlpha = Math.min(1, b.timer * 2);
            ctx.fillStyle = 'rgba(255, 251, 235, 0.96)';
            ctx.strokeStyle = '#78350f';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(bx - tw / 2, by - 16, tw, 18, 6);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#451a03';
            ctx.textAlign = 'center';
            ctx.fillText(b.text, bx, by - 4, 168);
            ctx.restore();
          }
        }

        // Map pings
        for (const ping of env.systems.pings) {
          const px = ping.x * TILE_SIZE;
          const py = ping.y * TILE_SIZE - ping.z * HEIGHT_STEP;
          const pulse = (timeMs * 0.004) % 1;
          ctx.save();
          ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - pulse) * Math.min(1, ping.timer)})`;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(px, py, 8 + pulse * 26, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#38bdf8';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(ping.author, px, py - 10);
          ctx.restore();
        }
      }

      // Floating damage / pickup texts
      if (env?.floatingTexts) {
        ctx.save();
        ctx.font = 'bold 11px Outfit, sans-serif';
        ctx.textAlign = 'center';
        for (const ft of env.floatingTexts) {
          const fx = ft.x * TILE_SIZE;
          const fy = ft.y * TILE_SIZE - ft.z * HEIGHT_STEP - 24;
          ctx.globalAlpha = Math.min(1, ft.life / ft.maxLife * 1.6);
          ctx.fillStyle = 'rgba(0,0,0,0.65)';
          ctx.fillText(ft.text, fx + 1, fy + 1);
          ctx.fillStyle = ft.color;
          ctx.fillText(ft.text, fx, fy);
        }
        ctx.restore();
      }
    }
    ctx.restore();

    // Post-terrain excavated shaft edges using natural edge block variants (no black box outline!)
    if (!debug.showUnderground && shaftMouths.length > 0) {
      const overhangS = this.assets.getVariantCanvas('cliff_overhang_s');
      const overhangSW = this.assets.getVariantCanvas('cliff_overhang_sw');
      const overhangSE = this.assets.getVariantCanvas('cliff_overhang_se');
      const faceW = this.assets.getVariantCanvas('cliff_face_west');
      const faceE = this.assets.getVariantCanvas('cliff_face_east');
      const grassW = this.assets.getVariantCanvas('cliff_grass_w');
      const grassE = this.assets.getVariantCanvas('cliff_grass_e');

      for (const sm of shaftMouths) {
        const mx = sm.x * TILE_SIZE;
        const my = sm.y * TILE_SIZE - sm.surfaceZ * HEIGHT_STEP;
        const d = sm.depth;
        const colZ = sm.topZ + 1;

        const isHigher = (nx: number, ny: number): boolean => {
          const nc = world.peekTerrainCell(nx, ny);
          if (!nc) return false;
          const nz = this.getColumnRenderInfo(nx, ny, nc, world).effCurZ;
          return nz > colZ;
        };

        const highN = isHigher(sm.x, sm.y - 1);
        const highW = isHigher(sm.x - 1, sm.y);
        const highE = isHigher(sm.x + 1, sm.y);
        const highS = isHigher(sm.x, sm.y + 1);

        ctx.save();

        // Gentle depth shade inside the opening (keeps rock texture visible, no black square)
        const depthTint = Math.min(0.42, 0.08 + (d - 1) * 0.10);
        if (depthTint > 0.01) {
          const vGrad = ctx.createLinearGradient(mx, my, mx, my + TILE_SIZE);
          vGrad.addColorStop(0, `rgba(18, 22, 34, ${(depthTint + 0.06).toFixed(2)})`);
          vGrad.addColorStop(1, `rgba(18, 22, 34, ${(depthTint * 0.45).toFixed(2)})`);
          ctx.fillStyle = vGrad;
          ctx.fillRect(mx, my, TILE_SIZE, TILE_SIZE);
        }

        // West inner edge block variant (only when west neighbor is higher)
        if (highW) {
          if (faceW) {
            ctx.drawImage(faceW, 0, 0, 8, 32, mx, my, 6, TILE_SIZE);
          }
          if (grassW) {
            ctx.drawImage(grassW, 0, 0, 6, 32, mx - 1, my, 4, TILE_SIZE);
          }
        }

        // East inner edge block variant (only when east neighbor is higher)
        if (highE) {
          if (faceE) {
            ctx.drawImage(faceE, 24, 0, 8, 32, mx + TILE_SIZE - 6, my, 6, TILE_SIZE);
          }
          if (grassE) {
            ctx.drawImage(grassE, 26, 0, 6, 32, mx + TILE_SIZE - 3, my, 4, TILE_SIZE);
          }
        }

        // North turf overhang edge block variant (only when north neighbor is higher)
        if (highN) {
          const northSpr =
            highW && !highE && overhangSW
              ? overhangSW
              : highE && !highW && overhangSE
                ? overhangSE
                : overhangS;
          if (northSpr) {
            ctx.drawImage(northSpr, 0, 0, 32, 12, mx, my, TILE_SIZE, 9);
          }
        }

        // Subtle south lip edge (shows grass turf meeting the drop without a harsh black border)
        if (highS) {
          ctx.fillStyle = 'rgba(20, 28, 16, 0.35)';
          ctx.fillRect(mx, my + TILE_SIZE - 2, TILE_SIZE, 2);
        }

        ctx.restore();
      }
    }

    // Soft circular silhouette peek-hole around the player when occluded behind terrain
    // (NOT completely transparent, and no rectangular blur around dug blocks)
    if (!debug.showUnderground && entities && playerOccluded) {
      const pVisZ = entities.getVisualZ(entities.playerEntity.id, entities.player.x, entities.player.y, world);
      const pGroundZ = entities.getGroundZ(entities.player.x, entities.player.y, world);
      const pBaseZ = Math.min(pVisZ, pGroundZ);
      const sx = Math.round(entities.playerEntity.position.x * TILE_SIZE);
      const groundSy = Math.round(entities.playerEntity.position.y * TILE_SIZE - pBaseZ * HEIGHT_STEP);
      const centerY = groundSy - 10;
      const radius = 24;
      entities.playerEntity.anim.fallOffsetPx = Math.max(0, (pVisZ - pGroundZ) * HEIGHT_STEP);

      // 1. Soft circular translucent veil right around the player (shows immediate nearby floor/path)
      ctx.save();
      const holeGrad = ctx.createRadialGradient(sx, centerY, radius * 0.25, sx, centerY, radius);
      holeGrad.addColorStop(0, 'rgba(22, 30, 26, 0.56)');
      holeGrad.addColorStop(0.65, 'rgba(22, 30, 26, 0.30)');
      holeGrad.addColorStop(1, 'rgba(22, 30, 26, 0)');
      ctx.fillStyle = holeGrad;
      ctx.beginPath();
      ctx.arc(sx, centerY, radius, 0, Math.PI * 2);
      ctx.fill();

      // 2. Crisp semi-transparent circular ring highlighting the player's position
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.32)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(sx, centerY, radius * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      // 3. Player silhouette drawn inside the circular peek-hole (semi-transparent, readable)
      ctx.globalAlpha = 0.78;
      entities.lifeformRenderer.renderEntity(ctx, entities.playerEntity, TILE_SIZE, false, sx, groundSy, 0.78);
      ctx.restore();
    }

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
    if (debug.showChunkBorders)
      this.drawDebugChunkBorders(minX, maxX, minY, maxY);
    if (debug.showHeightmap)
      this.drawDebugHeightmap(minX, maxX, minY, maxY, world);
    if (debug.showBiomes) this.drawDebugBiomes(minX, maxX, minY, maxY, world);
    if (debug.showHydrology)
      this.drawDebugHydrology(minX, maxX, minY, maxY, world);
    if (debug.showCollision)
      this.drawDebugCollision(minX, maxX, minY, maxY, world);

    // ==========================================
    // PASS 4: DIG PROGRESS & SUBTLE TARGET OUTLINE (no floating block overlay)
    // ==========================================
    if (env?.digProgress && env.digProgress.progress > 0) {
      this.drawDigProgress(env.digProgress);
    }
    if (hover && isBuildMode) {
      this.drawPlacementPreview(hover, selectedBlock, isBuildMode);
    }

    ctx.restore();

    if (env && !debug.showUnderground) {
      this.drawEnvironmentAtmosphere(world, cam, timeMs, entities, env, minX, maxX, minY, maxY);
    }
  }

  private computeSunState(gameMinutes: number, weather: WeatherType) {
    const hour = ((gameMinutes / 60) % 24 + 24) % 24;
    const isNight = hour >= 20 || hour < 5;
    let weatherMul = 1.0;
    if (weather === 'overcast') weatherMul = 0.55;
    else if (weather === 'rain') weatherMul = 0.35;
    else if (weather === 'storm') weatherMul = 0.25;

    if (isNight) {
      const sunDX = 0.62;
      const sunDY = 0.78;
      return {
        sunDX,
        sunDY,
        sunSlope: 0.78,
        shearX: sunDX * 0.55,
        scaleY: sunDY * 0.55,
        alpha: 0.16 * weatherMul,
        isNight: true,
      };
    }

    // Daylight arc: 5:00 (sunrise East, t=0) -> 12:30 (noon, t=0.5) -> 20:00 (sunset West, t=1)
    const t = Math.max(0, Math.min(1, (hour - 5) / 15));
    const elev = Math.sin(t * Math.PI); // 0 at horizon, 1 at high noon
    // Shadow points WEST-SOUTH in morning (sunDX < 0, sunDY > 0)
    //        -> SOUTH at noon (sunDX = 0, sunDY > 0)
    //        -> EAST-SOUTH at sunset (sunDX > 0, sunDY > 0)
    const rawX = (t - 0.5) * 2.2; // -1.1 .. +1.1
    const rawY = 0.58 + elev * 0.35;
    const len = Math.hypot(rawX, rawY) || 1;
    const sunDX = rawX / len;
    const sunDY = rawY / len;

    // Slope (Z-drop per tile): calibrated so even a 1-block-high platform (dZ = 1)
    // casts a visible proportional shadow all day:
    //   sunrise/sunset (elev=0): 0.34 -> 1-block shadow ~2.9 tiles
    //   mid-morning (elev=0.6):  0.80 -> 1-block shadow ~1.25 tiles
    //   high noon (elev=1.0):    1.12 -> 1-block shadow ~0.89 tiles
    const sunSlope = 0.34 + elev * 0.78;
    // Projection length factor for sprite silhouettes (longer at low sun, shorter at noon)
    const projLen = 0.34 + (1 - elev) * 0.36;
    const shearX = sunDX * projLen;
    const scaleY = sunDY * projLen;
    const dayFade = Math.min(1, elev * 2.2);

    return {
      sunDX,
      sunDY,
      sunSlope,
      shearX,
      scaleY,
      alpha: 0.34 * dayFade * weatherMul,
      isNight: false,
    };
  }

  private computePointSunShadow(
    originTx: number,
    originTy: number,
    sampleX: number,
    sampleY: number,
    curZ: number,
    world: WorldV2,
  ): number {
    const { sunDX, sunDY, sunSlope } = this.sunState;
    const maxDist = 5.5;
    const stepSize = 0.5;
    let bestStrength = 0;

    // March from the sub-tile quadrant point toward the sun (-sunDX, -sunDY).
    // With quadrant offsets (0.25 / 0.75), a 0.5-tile step immediately exits the
    // tile edge (no skipped 1.0-tile dead zone!), catching 1-block platforms at all hours.
    for (let dist = stepSize; dist <= maxDist; dist += stepSize) {
      const wx = sampleX - sunDX * dist;
      const wy = sampleY - sunDY * dist;
      const nx = Math.floor(wx);
      const ny = Math.floor(wy);
      if (nx === originTx && ny === originTy) continue;
      const nCell = world.peekTerrainCell(nx, ny);
      if (!nCell) continue;
      const nInfo = this.getColumnRenderInfo(nx, ny, nCell, world);
      const extraH = nInfo.topBlock && !BLOCK_DEFS[nInfo.topBlock.type].walkableTop ? 0.35 : 0;
      const h = nInfo.effCurZ + extraH;
      const heightDiff = h - curZ;
      if (heightDiff <= 0.05) continue;

      const shadowThreshold = dist * sunSlope;
      if (heightDiff > shadowThreshold) {
        const coverage = Math.min(1, (heightDiff - shadowThreshold) * 1.4 + 0.45);
        const distFade = Math.max(0.32, 1 - dist / (maxDist + 2.5));
        const s = coverage * distFade;
        if (s > bestStrength) bestStrength = s;
        if (bestStrength > 0.9) return bestStrength;
      }
    }
    return bestStrength;
  }

  private getCleanTreeFrame(
    cacheKey: string,
    src: HTMLImageElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
  ): HTMLCanvasElement {
    const cached = this.cleanTreeFrameCache.get(cacheKey);
    if (cached) return cached;
    const c = document.createElement('canvas');
    c.width = sw;
    c.height = sh;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
    const imgData = ctx.getImageData(0, 0, sw, sh);
    const d = imgData.data;
    // Strip old baked semi-transparent drop shadows (alpha 49, 127, 135) while keeping crisp pixels (alpha 255)
    for (let i = 3; i < d.length; i += 4) {
      if (d[i] < 250) d[i] = 0;
    }
    ctx.putImageData(imgData, 0, 0);
    this.cleanTreeFrameCache.set(cacheKey, c);
    return c;
  }

  private getSilhouetteCanvas(
    cacheKey: string,
    src: HTMLCanvasElement | HTMLImageElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
  ): HTMLCanvasElement | null {
    const cached = this.silhouetteCache.get(cacheKey);
    if (cached) return cached;
    if (sw <= 0 || sh <= 0) return null;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw));
    c.height = Math.max(1, Math.round(sh));
    const sctx = c.getContext('2d');
    if (!sctx) return null;
    sctx.imageSmoothingEnabled = false;
    sctx.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
    sctx.globalCompositeOperation = 'source-in';
    sctx.fillStyle = '#0f193a';
    sctx.fillRect(0, 0, c.width, c.height);
    this.silhouetteCache.set(cacheKey, c);
    return c;
  }

  private drawPropShadowOnly(prop: PropRecord): void {
    const noShadowTypes = new Set(["river_stone", "lily_pad", "wheat", "ruin_steps", "fence", "bush"]);
    if (noShadowTypes.has(prop.type) || this.sunState.alpha <= 0.02) return;

    const px = prop.x * TILE_SIZE;
    const py = prop.y * TILE_SIZE - prop.z * HEIGHT_STEP;
    const drawW = (prop.w / 16) * TILE_SIZE;
    const drawH = (prop.h / 16) * TILE_SIZE;
    const drawX = px + TILE_SIZE * 0.5 - drawW * prop.anchorX;
    const isTree = prop.type.includes("tree") || prop.type === "conifer";

    const weatherGust = this.currentWeather === 'storm' ? 2.8 : this.currentWeather === 'rain' ? 1.8 : this.currentWeather === 'overcast' ? 1.3 : 0.85;
    const treeState = isTree && this.currentSystems ? this.currentSystems.trees.get(prop.id) : undefined;
    const shakeX = treeState && treeState.shakeTimer > 0 ? Math.sin(treeState.shakeTimer * 55) * 3.5 : 0;
    const fallAngle = treeState && treeState.fallTimer > 0 ? (1 - treeState.fallTimer / 0.55) * (Math.PI * 0.46) * treeState.fallDir : 0;
    const swayShear = isTree
      ? Math.sin(performance.now() * 0.0018 * weatherGust + prop.x * 0.7 + prop.y * 0.3) * 0.028 * weatherGust
      : 0;

    const variantCanvas = this.assets.getVariantCanvas(prop.spriteId);
    if (variantCanvas) {
      const vh = isTree ? drawW * (variantCanvas.height / variantCanvas.width) : drawH;
      const vy = py + TILE_SIZE * 0.5 - vh * prop.anchorY;
      this.drawSkewedSilhouetteShadow(
        `var_${prop.spriteId}`,
        variantCanvas,
        0,
        0,
        variantCanvas.width,
        variantCanvas.height,
        drawX + drawW * 0.5 + shakeX,
        vy + vh * 0.9,
        drawW,
        vh,
        swayShear,
        fallAngle,
      );
      return;
    }

    const crop = this.assets.getCrop(prop.spriteId);
    if (crop) {
      const img = this.assets.getImage(crop.img);
      if (img) {
        let sx = crop.x;
        if (crop.img === "conifer1" || crop.img === "conifer2") {
          const phase = Math.abs(Math.floor(prop.x * 3 + prop.y * 7));
          const animFrame = (Math.floor(performance.now() / 250) + phase) % 4;
          sx = animFrame * crop.w;
        }
        const ch = isTree ? drawW * (crop.h / crop.w) : drawH;
        const cy = py + TILE_SIZE * 0.5 - ch * prop.anchorY;
        const isStrippedTree = crop.img === "conifer1" || crop.img === "conifer2";
        const srcFrame = isStrippedTree
          ? this.getCleanTreeFrame(`clean_${crop.img}_${sx}`, img, sx, crop.y, crop.w, crop.h)
          : img;
        // Offset round-canopy tree (conifer1) shadow half a block UP to sit right beneath its trunk base
        const shadowOffsetY = crop.img === "conifer1" ? -TILE_SIZE * 0.5 : 0;
        this.drawSkewedSilhouetteShadow(
          `crop_${prop.spriteId}_${sx}`,
          srcFrame,
          isStrippedTree ? 0 : sx,
          isStrippedTree ? 0 : crop.y,
          crop.w,
          crop.h,
          drawX + drawW * 0.5 + shakeX,
          cy + ch * 0.9 + shadowOffsetY,
          drawW,
          ch,
          swayShear,
          fallAngle,
        );
      }
    }
  }

  private drawSkewedSilhouetteShadow(
    cacheKey: string,
    src: HTMLCanvasElement | HTMLImageElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    pivotX: number,
    pivotY: number,
    drawW: number,
    drawH: number,
    swayShear = 0,
    fallAngle = 0,
  ): void {
    if (this.sunState.alpha <= 0.02) return;
    const sil = this.getSilhouetteCanvas(cacheKey, src, sx, sy, sw, sh);
    if (!sil) return;
    const { ctx } = this;
    const { shearX, scaleY, alpha } = this.sunState;
    ctx.save();
    ctx.globalAlpha = Math.min(0.42, alpha * 0.95);
    // Project sprite silhouette onto ground plane anchored firmly at trunk/base pivot.
    // Because sprite pixels sit at y <= 0, negating (c, d) projects the top (y = -H)
    // to (+shearX * H, +scaleY * H), matching (sunDX, sunDY) of terrain shadows 1:1!
    ctx.translate(pivotX, pivotY);
    ctx.transform(1, 0, -(shearX + swayShear), -scaleY, 0, 0);
    if (fallAngle !== 0) ctx.rotate(fallAngle);
    ctx.drawImage(sil, -drawW * 0.5, -drawH * 0.9, drawW, drawH);
    ctx.restore();
  }

  private drawWorldDrop(d: WorldDrop, timeMs: number): void {
    const { ctx } = this;
    const bob = Math.sin(timeMs * 0.005 + d.id) * 2.5;
    const sx = Math.round(d.x * TILE_SIZE);
    const sy = Math.round(d.y * TILE_SIZE - d.z * HEIGHT_STEP);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(sx, sy + 2, 5, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    const def = ITEM_DEFS[d.itemId];
    const color = def?.category === 'food' ? '#f59e0b' : def?.category === 'seed' ? '#22c55e' : def?.category === 'material' ? '#94a3b8' : '#38bdf8';
    ctx.fillStyle = color;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(sx - 5, sy - 9 + bob, 10, 10, 2);
    ctx.fill();
    ctx.stroke();
    if (d.count > 1) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(d.count), sx, sy - 1 + bob);
    }
  }

  private drawStandingCrop(x: number, y: number, z: number, timeMs: number): void {
    const { ctx } = this;
    const cropTypes = [
      'crop_carrot',
      'crop_wheat',
      'crop_potato',
      'crop_pumpkin',
      'crop_cabbage',
      'crop_cauliflower',
      'crop_kale',
      'crop_parsnip',
      'crop_radish',
      'crop_beetroot',
      'crop_sunflower',
    ];
    const plotHash = Math.abs(Math.floor(x / 5) * 73856093 ^ Math.floor(y / 5) * 19349663);
    const cropKey = cropTypes[plotHash % cropTypes.length];
    const cropImg = this.assets.getStrip(cropKey) || this.assets.getVariantCanvas('wheat_crop_sprite');
    if (!cropImg || cropImg.width <= 0) return;

    const px = x * TILE_SIZE;
    const py = y * TILE_SIZE - z * HEIGHT_STEP;
    const cScale = (TILE_SIZE / 16) * 1.15;
    const cw = Math.round(cropImg.width * cScale);
    const ch = Math.round(cropImg.height * cScale);
    const baseX = Math.round(px + TILE_SIZE * 0.5);
    const baseY = Math.round(py + TILE_SIZE * 0.88);
    const gust = this.currentWeather === 'storm' ? 2.6 : this.currentWeather === 'rain' ? 1.7 : 0.8;
    const sway = Math.sin(timeMs * 0.0024 * gust + x * 0.9 + y * 0.5) * 0.045 * gust;

    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.transform(1, 0, sway, 1, 0, 0);
    ctx.drawImage(cropImg, -cw / 2, -ch, cw, ch);
    ctx.restore();
  }

  private drawCropPlot(plot: { x: number; y: number; z: number; crop: string; stage: number; watered: boolean }): void {
    const { ctx } = this;
    const px = plot.x * TILE_SIZE;
    const py = plot.y * TILE_SIZE - plot.z * HEIGHT_STEP;
    if (plot.watered) {
      ctx.fillStyle = "rgba(30, 15, 5, 0.36)";
      ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
    }
    const colors = ['#713f12', '#65a30d', '#4d7c0f', '#16a34a', '#ca8a04', '#facc15'];
    const h = 4 + plot.stage * 3;
    ctx.fillStyle = colors[Math.min(5, Math.max(0, plot.stage))];
    ctx.fillRect(px + 10, py + 24 - h, 4, h);
    ctx.fillRect(px + 18, py + 24 - h, 4, h);
    if (plot.stage >= 5) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(px + 16, py + 22 - h, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawNameplate(x: number, y: number, name: string, color = '#ffffff'): void {
    const { ctx } = this;
    ctx.save();
    ctx.font = 'bold 9.5px Outfit, sans-serif';
    const w = ctx.measureText(name).width + 10;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 11, w, 13, 4);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(name, x, y - 1);
    ctx.restore();
  }

  private drawEnvironmentAtmosphere(
    world: WorldV2,
    cam: CameraState,
    timeMs: number,
    entities: EntityManagerV2 | undefined,
    env: EnvironmentRenderState,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
  ): void {
    const { ctx, canvas } = this;
    const hour = (env.gameMinutes / 60) % 24;

    // 1. Day/Night ambient darkness & sunset/dawn tint
    let darkness = 0;
    let tintR = 8;
    let tintG = 14;
    let tintB = 38;

    if (hour >= 20 || hour < 5) {
      darkness = 0.54;
    } else if (hour >= 5 && hour < 7.5) {
      const t = (hour - 5) / 2.5;
      darkness = 0.54 * (1 - t);
      tintR = Math.round(8 + 180 * Math.sin(t * Math.PI));
      tintG = Math.round(14 + 85 * Math.sin(t * Math.PI));
      tintB = Math.round(38 + 30 * (1 - t));
    } else if (hour >= 17.5 && hour < 20) {
      const t = (hour - 17.5) / 2.5;
      darkness = 0.54 * t;
      tintR = Math.round(8 + 200 * Math.sin(t * Math.PI));
      tintG = Math.round(14 + 75 * Math.sin(t * Math.PI));
      tintB = Math.round(38 + 25 * t);
    }

    if (env.weather === 'overcast') {
      darkness = Math.max(darkness, 0.14);
    } else if (env.weather === 'rain') {
      darkness = Math.max(darkness, 0.22);
    } else if (env.weather === 'storm') {
      darkness = Math.max(darkness, 0.34);
    }

    if (darkness > 0.02) {
      if (this.lightCanvas.width !== canvas.width || this.lightCanvas.height !== canvas.height) {
        this.lightCanvas.width = canvas.width;
        this.lightCanvas.height = canvas.height;
      }
      const lctx = this.lightCtx;
      lctx.globalCompositeOperation = 'source-over';
      lctx.clearRect(0, 0, canvas.width, canvas.height);
      lctx.fillStyle = `rgba(${tintR}, ${tintG}, ${tintB}, ${darkness.toFixed(3)})`;
      lctx.fillRect(0, 0, canvas.width, canvas.height);

      // Punch out warm light pools around players, campfires, lanterns, and torches
      lctx.globalCompositeOperation = 'destination-out';
      const worldToScreen = (wx: number, wy: number, wz: number) => ({
        sx: (wx * TILE_SIZE - cam.x) * cam.zoom + canvas.width / 2,
        sy: (wy * TILE_SIZE - wz * HEIGHT_STEP - cam.y) * cam.zoom + canvas.height / 2,
      });

      const punchLight = (sx: number, sy: number, radiusPx: number) => {
        if (sx < -radiusPx || sy < -radiusPx || sx > canvas.width + radiusPx || sy > canvas.height + radiusPx) return;
        const g = lctx.createRadialGradient(sx, sy, radiusPx * 0.12, sx, sy, radiusPx);
        g.addColorStop(0, 'rgba(0,0,0,0.92)');
        g.addColorStop(0.55, 'rgba(0,0,0,0.45)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = g;
        lctx.beginPath();
        lctx.arc(sx, sy, radiusPx, 0, Math.PI * 2);
        lctx.fill();
      };

      if (entities) {
        const pe = entities.playerEntity;
        const pPos = worldToScreen(pe.position.x, pe.position.y, entities.player.z);
        punchLight(pPos.sx, pPos.sy - 16 * cam.zoom, 135 * cam.zoom);

        for (const rp of entities.remotePlayers.values()) {
          const rPos = worldToScreen(rp.entity.position.x, rp.entity.position.y, rp.z);
          punchLight(rPos.sx, rPos.sy - 16 * cam.zoom, 125 * cam.zoom);
        }
      }

      const cMinX = Math.floor(minX / 16);
      const cMaxX = Math.floor(maxX / 16);
      const cMinY = Math.floor(minY / 16);
      const cMaxY = Math.floor(maxY / 16);
      const flicker = 1 + Math.sin(timeMs * 0.009) * 0.06;
      for (let cy = cMinY; cy <= cMaxY; cy++) {
        for (let cx = cMinX; cx <= cMaxX; cx++) {
          const chunk = world.chunks.get(`${cx},${cy}`);
          if (!chunk) continue;
          for (const pr of chunk.props) {
            if (pr.type.includes('campfire') || pr.type.includes('torch') || pr.type.includes('lantern') || pr.type.includes('fire')) {
              const pt = worldToScreen(pr.x + 0.5, pr.y + 0.5, pr.z);
              punchLight(pt.sx, pt.sy - 8 * cam.zoom, 145 * cam.zoom * flicker);
            }
          }
        }
      }
      // Also emit warm light pools from player-placed lanterns, torches, campfires, furnaces, and windows!
      for (let ty = minY; ty <= maxY; ty++) {
        for (let tx = minX; tx <= maxX; tx++) {
          const tz = world.blockMap.getColumnTopZ(tx, ty);
          if (tz < 0) continue;
          const b = world.blockMap.getBlock(tx, ty, tz);
          if (b && (b.type === 'torch' || b.type === 'lantern' || b.type === 'campfire' || b.type === 'furnace' || b.type === 'window_wall')) {
            const pt = worldToScreen(tx + 0.5, ty + 0.5, tz + 1);
            const r = b.type === 'campfire' ? 165 : b.type === 'window_wall' ? 95 : 135;
            punchLight(pt.sx, pt.sy - 6 * cam.zoom, r * cam.zoom * flicker);
          }
        }
      }

      ctx.save();
      ctx.drawImage(this.lightCanvas, 0, 0);
      ctx.restore();
    }

    // 2. Weather effects (rain & storm streaks + lightning flash)
    if (env.weather === 'rain' || env.weather === 'storm') {
      const isStorm = env.weather === 'storm';
      const count = isStorm ? 150 : 90;
      const speedY = isStorm ? 0.95 : 0.7;
      const slantX = isStorm ? -0.32 : -0.18;

      ctx.save();
      ctx.strokeStyle = isStorm ? 'rgba(186, 214, 255, 0.42)' : 'rgba(165, 205, 255, 0.34)';
      ctx.lineWidth = isStorm ? 1.5 : 1.1;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const seedX = ((i * 7919) % 1000) / 1000;
        const seedY = ((i * 104729) % 1000) / 1000;
        const rx = ((seedX * canvas.width + timeMs * slantX * 0.6) % canvas.width + canvas.width) % canvas.width;
        const ry = (seedY * canvas.height + timeMs * speedY) % canvas.height;
        const len = isStorm ? 18 : 13;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx + len * slantX, ry + len);
      }
      ctx.stroke();

      if (isStorm && env.stormFlash && env.stormFlash > 0) {
        ctx.fillStyle = `rgba(240, 248, 255, ${Math.min(0.45, env.stormFlash * 0.45).toFixed(3)})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.restore();
    }

    // 3. Off-screen teammate direction indicators
    if (entities && entities.remotePlayers.size > 0) {
      const margin = 36;
      for (const rp of entities.remotePlayers.values()) {
        const sx = (rp.entity.position.x * TILE_SIZE - cam.x) * cam.zoom + canvas.width / 2;
        const sy = (rp.entity.position.y * TILE_SIZE - rp.z * HEIGHT_STEP - cam.y) * cam.zoom + canvas.height / 2;
        if (sx < 0 || sx > canvas.width || sy < 0 || sy > canvas.height) {
          const ang = Math.atan2(sy - canvas.height / 2, sx - canvas.width / 2);
          const ax = Math.max(margin, Math.min(canvas.width - margin, canvas.width / 2 + Math.cos(ang) * (canvas.width * 0.42)));
          const ay = Math.max(margin, Math.min(canvas.height - margin, canvas.height / 2 + Math.sin(ang) * (canvas.height * 0.42)));
          const dist = Math.round(Math.hypot(rp.entity.position.x - entities.player.x, rp.entity.position.y - entities.player.y));
          ctx.save();
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(ax - 28, ay - 12, 56, 24, 12);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#38bdf8';
          ctx.font = 'bold 9.5px Outfit, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`${rp.name.slice(0, 6)} ${dist}m`, ax, ay + 3);
          ctx.restore();
        }
      }
    }
  }

  private drawColumnTopFace(
    px: number,
    py: number,
    x: number,
    y: number,
    effCurZ: number,
    topZ: number,
    blockType: BlockType,
    topBlock: BlockRecord | undefined,
    cell: TerrainCell,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const isPlayerBlock = topBlock?.source === "player";

    if (blockType === "dirt_path") {
      this.drawNaturalGround(px, py, x, y, cell, "grass");
      this.drawAutotiledDirtPath(px, py, x, y, world);
    } else if (blockType === "bridge") {
      this.drawBridgeTile(px, py, x, y, world);
    } else if (blockType === "pier") {
      this.drawSpriteOrFallback("pier_wood", px, py, "#854d0e");
    } else if (blockType === "tilled_soil" || blockType === "wheat_crop") {
      this.drawFarmlandSoil(px, py, x, y, blockType === "wheat_crop");
    } else if (blockType === "sand") {
      this.drawNaturalGround(px, py, x, y, cell, blockType);
      if (!isPlayerBlock) {
        this.drawBiomeTransitionEdges(px, py, x, y, cell, world);
      }
    } else if (blockType === "stone") {
      if (isPlayerBlock) {
        this.drawSpriteOrFallback("stone_tile_01", px, py, "#8d959d");
      } else {
        this.drawNaturalGround(px, py, x, y, cell, blockType);
        this.drawBiomeTransitionEdges(px, py, x, y, cell, world);
      }
    } else if (blockType === "dirt") {
      this.drawSpriteOrFallback("dirt_block_tile", px, py, "#784826");
    } else if (blockType === "mud") {
      this.drawNaturalGround(px, py, x, y, cell, blockType);
      this.drawBiomeTransitionEdges(px, py, x, y, cell, world);
    } else if (blockType === "snow") {
      this.drawSeamlessSlice("top_snow", x, y, px, py, "#e2e8f0");
    } else if (blockType === "water_bed") {
      this.drawSpriteOrFallback("water_tile_01", px, py, "#1e40af");
    } else if (blockType === "cobble_road") {
      this.drawSpriteOrFallback(BLOCK_TEXTURE_MAP.cobble_road!.top, px, py, "#94a3b8");
    } else if (blockType === "wood_floor") {
      this.drawSpriteOrFallback(BLOCK_TEXTURE_MAP.wood_floor!.top, px, py, "#b4783e");
    } else if (blockType === "stone_floor") {
      this.drawSpriteOrFallback(BLOCK_TEXTURE_MAP.stone_floor!.top, px, py, "#cbd5e1");
    } else if (
      blockType === "wood_wall" ||
      blockType === "stone_wall" ||
      blockType === "plaster_wall" ||
      blockType === "brick_wall" ||
      blockType === "window_wall" ||
      blockType === "door_closed" ||
      blockType === "door_open"
    ) {
      this.drawConnectedWall(px, py, x, y, topZ, blockType, world);
    } else if (blockType === "roof_tile") {
      this.drawSpriteOrFallback("roof_terracotta", px, py, "#b91c1c");
    } else if (blockType === "fence_gate_closed" || blockType === "fence_gate_open") {
      this.drawNaturalGround(px, py, x, y, cell, "grass");
      ctx.fillStyle = "#4a270c";
      ctx.fillRect(px + 2, py + 7, 5, 18);
      ctx.fillRect(px + 25, py + 7, 5, 18);
      if (blockType === "fence_gate_closed") {
        ctx.fillStyle = "#b37a46";
        ctx.fillRect(px + 7, py + 10, 18, 4);
        ctx.fillRect(px + 7, py + 18, 18, 4);
        ctx.fillStyle = "#eab308";
        ctx.fillRect(px + 20, py + 14, 3, 3);
      } else {
        ctx.fillStyle = "#b37a46";
        ctx.fillRect(px + 4, py + 2, 4, 14);
      }
    } else if (blockType === "furnace") {
      this.drawNaturalGround(px, py, x, y, cell, "stone");
      ctx.fillStyle = "#44403c";
      ctx.fillRect(px + 4, py + 4, 24, 24);
      ctx.fillStyle = "#292524";
      ctx.fillRect(px + 9, py + 13, 14, 12);
      ctx.fillStyle = "#f97316";
      ctx.fillRect(px + 12, py + 17, 8, 6);
    } else if (blockType === "campfire") {
      this.drawNaturalGround(px, py, x, y, cell, "dirt");
      ctx.fillStyle = "#7c2d12";
      ctx.fillRect(px + 8, py + 18, 16, 4);
      ctx.fillRect(px + 12, py + 14, 8, 12);
      ctx.fillStyle = "#f97316";
      ctx.fillRect(px + 11, py + 10, 10, 9);
      ctx.fillStyle = "#fde047";
      ctx.fillRect(px + 14, py + 12, 4, 5);
    } else if (blockType === "torch") {
      this.drawNaturalGround(px, py, x, y, cell, "grass");
      ctx.fillStyle = "#78350f";
      ctx.fillRect(px + 14, py + 12, 4, 14);
      ctx.fillStyle = "#fde047";
      ctx.fillRect(px + 13, py + 7, 6, 6);
    } else if (blockType === "anvil") {
      this.drawNaturalGround(px, py, x, y, cell, "stone");
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(px + 7, py + 18, 18, 7);
      ctx.fillStyle = "#475569";
      ctx.fillRect(px + 5, py + 10, 22, 8);
    } else if (blockType === "signpost") {
      this.drawNaturalGround(px, py, x, y, cell, "grass");
      ctx.fillStyle = "#78350f";
      ctx.fillRect(px + 14, py + 14, 4, 13);
      ctx.fillStyle = "#c08457";
      ctx.fillRect(px + 6, py + 6, 20, 11);
      ctx.fillStyle = "#5e3c23";
      ctx.fillRect(px + 8, py + 10, 16, 1.5);
    } else if (blockType === "fence") {
      const under = world.blockMap.getBlock(x, y, topZ - 1);
      if (under?.type === "stone_floor" || under?.type === "stone") {
        this.drawSpriteOrFallback("stone_floor_tile", px, py, "#cbd5e1");
      } else if (under?.type === "wood_floor" || under?.type === "bridge" || under?.type === "pier") {
        this.drawSpriteOrFallback("wood_floor_tile", px, py, "#b4783e");
      } else {
        this.drawNaturalGround(px, py, x, y, cell, "grass");
      }
      this.drawConnectedFence(px, py, x, y, topZ, world);
    } else if (blockType === "carpet") {
      this.drawConnectedCarpet(px, py, x, y, topZ, world);
    } else if (
      blockType === "bed" ||
      blockType === "table" ||
      blockType === "chair" ||
      blockType === "bookshelf" ||
      blockType === "chest" ||
      blockType === "workbench" ||
      blockType === "potted_plant" ||
      blockType === "lantern"
    ) {
      const under = world.blockMap.getBlock(x, y, topZ - 1);
      if (under?.type === "stone_floor" || under?.type === "stone") {
        this.drawSpriteOrFallback("stone_floor_tile", px, py, "#cbd5e1");
      } else if (under?.type === "wood_floor") {
        this.drawSpriteOrFallback("wood_floor_tile", px, py, "#b4783e");
      } else {
        this.drawNaturalGround(px, py, x, y, cell, "grass");
      }
      const spriteMap: Record<string, string> = {
        bed: "interior_bed",
        table: "interior_table",
        chair: "interior_chair",
        bookshelf: "interior_bookshelf",
        chest: "interior_chest",
        workbench: "interior_workbench",
        potted_plant: "interior_plant",
        lantern: "interior_lantern",
      };
      this.drawSpriteOrFallback(spriteMap[blockType], px, py, "#854d0e");
    } else if (blockType === "magic_grass") {
      this.drawNaturalGround(px, py, x, y, cell, blockType);
      this.drawBiomeTransitionEdges(px, py, x, y, cell, world);
    } else if (
      blockType === "ore_coal" ||
      blockType === "ore_iron" ||
      blockType === "ore_gold"
    ) {
      this.drawSpriteOrFallback(blockType, px, py, "#475569");
    } else {
      this.drawNaturalGround(px, py, x, y, cell, blockType);
      if (!isPlayerBlock && effCurZ === cell.height) {
        this.drawBiomeTransitionEdges(px, py, x, y, cell, world);
      }
    }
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
    timeMs: number,
  ): void {
    const { ctx } = this;
    const wave = Math.sin(timeMs * 0.003 + x * 0.7 + y * 0.5) * 0.08;

    // A. Mystic Purple Pool in Crystal Grove
    if (cell.waterType === "magic_pool") {
      const pGrad = ctx.createLinearGradient(px, py, px, py + TILE_SIZE);
      pGrad.addColorStop(0, "#2e1065");
      pGrad.addColorStop(1, "#3b0764");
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
        ctx.strokeStyle = "#e9d5ff";
        ctx.lineWidth = 1.5;
        if (isLand(n)) {
          ctx.beginPath();
          for (let bx = 0; bx < TILE_SIZE; bx += 8)
            ctx.arc(px + bx + 4, py, 4, 0, Math.PI);
          ctx.stroke();
        }
        if (isLand(s)) {
          ctx.beginPath();
          for (let bx = 0; bx < TILE_SIZE; bx += 8)
            ctx.arc(px + bx + 4, py + TILE_SIZE, 4, Math.PI, 0);
          ctx.stroke();
        }
        if (isLand(w)) {
          ctx.beginPath();
          for (let by = 0; by < TILE_SIZE; by += 8)
            ctx.arc(px, py + by + 4, 4, -Math.PI / 2, Math.PI / 2);
          ctx.stroke();
        }
        if (isLand(e)) {
          ctx.beginPath();
          for (let by = 0; by < TILE_SIZE; by += 8)
            ctx.arc(px + TILE_SIZE, py + by + 4, 4, Math.PI / 2, Math.PI * 1.5);
          ctx.stroke();
        }
      }
      return;
    }

    // B. Waterfall (Cascading Torrent pouring over Cliff)
    if (cell.waterType === "waterfall") {
      ctx.fillStyle = "#1d4ed8";
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      // Cascading vertical blue and white torrents
      ctx.fillStyle = "#60a5fa";
      ctx.fillRect(px + 4, py, 6, TILE_SIZE);
      ctx.fillRect(px + 14, py, 8, TILE_SIZE);
      ctx.fillRect(px + 24, py, 4, TILE_SIZE);

      // Rapidly animated white froth ribbons
      const froth1 = (timeMs * 0.12 + x * 11) % TILE_SIZE;
      const froth2 = (timeMs * 0.15 + x * 19) % TILE_SIZE;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(px + 6, py + froth1, 4, 6);
      ctx.fillRect(px + 16, py + froth2, 5, 8);

      // Foaming plunge splash at bottom of waterfall
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      ctx.fillRect(px + 2, py + TILE_SIZE - 6, TILE_SIZE - 4, 6);
      return;
    }

    // C. Natural River, Pond & Ocean with Seamless Shallow-to-Deep Depth
    const n = world.getTerrainCell(x, y - 1);
    const s = world.getTerrainCell(x, y + 1);
    const w = world.getTerrainCell(x - 1, y);
    const e = world.getTerrainCell(x + 1, y);
    const nw = world.getTerrainCell(x - 1, y - 1);
    const ne = world.getTerrainCell(x + 1, y - 1);
    const sw = world.getTerrainCell(x - 1, y + 1);
    const se = world.getTerrainCell(x + 1, y + 1);

    const isLand = (c: TerrainCell | null) => !c || c.waterLevel === 0;
    const nearLand1 =
      isLand(n) ||
      isLand(s) ||
      isLand(w) ||
      isLand(e) ||
      isLand(nw) ||
      isLand(ne) ||
      isLand(sw) ||
      isLand(se);

    // Check 2-tile ring for smooth shallow -> mid -> deep water transition
    let nearLand2 = nearLand1;
    if (!nearLand2) {
      const n2 = world.getTerrainCell(x, y - 2);
      const s2 = world.getTerrainCell(x, y + 2);
      const w2 = world.getTerrainCell(x - 2, y);
      const e2 = world.getTerrainCell(x + 2, y);
      nearLand2 = isLand(n2) || isLand(s2) || isLand(w2) || isLand(e2);
    }

    // Flat seamless water color per depth tier (NO per-tile vertical gradient banding)
    if (nearLand1 || cell.waterType === "pond" || cell.waterType === "stream") {
      ctx.fillStyle = "#2d93e8";
    } else if (nearLand2) {
      ctx.fillStyle = "#2074cf";
    } else {
      ctx.fillStyle = "#1758b8";
    }
    ctx.fillRect(px - 0.5, py - 0.5, TILE_SIZE + 1, TILE_SIZE + 1);

    // World-continuous subtle water shimmer (never aligns to tile grid)
    const shimmerPhase = Math.sin(x * 0.45 + y * 0.25 + timeMs * 0.0025);
    if (shimmerPhase > 0.35) {
      const sx = px + ((Math.abs(Math.sin(x * 12.9 + y * 7.1)) * 18) | 0);
      const sy = py + ((Math.abs(Math.cos(x * 5.3 + y * 19.7)) * 20) | 0);
      ctx.fillStyle = `rgba(186, 230, 253, ${(0.22 + wave * 0.4).toFixed(2)})`;
      ctx.fillRect(sx, sy, 10, 2);
    }

    // Smooth shallow turquoise glow + subtle pixel foam shoreline along land edges
    const drawShore = (side: "n" | "s" | "w" | "e") => {
      ctx.fillStyle = "rgba(125, 211, 252, 0.36)";
      if (side === "n") {
        ctx.fillRect(px, py, TILE_SIZE, 3);
        ctx.fillStyle = "rgba(240, 249, 255, 0.45)";
        for (let bx = 2; bx < TILE_SIZE - 2; bx += 8) ctx.fillRect(px + bx, py, 4, 1);
      } else if (side === "s") {
        ctx.fillRect(px, py + TILE_SIZE - 3, TILE_SIZE, 3);
        ctx.fillStyle = "rgba(240, 249, 255, 0.45)";
        for (let bx = 2; bx < TILE_SIZE - 2; bx += 8) ctx.fillRect(px + bx, py + TILE_SIZE - 1, 4, 1);
      } else if (side === "w") {
        ctx.fillRect(px, py, 3, TILE_SIZE);
        ctx.fillStyle = "rgba(240, 249, 255, 0.45)";
        for (let by = 2; by < TILE_SIZE - 2; by += 8) ctx.fillRect(px, py + by, 1, 4);
      } else {
        ctx.fillRect(px + TILE_SIZE - 3, py, 3, TILE_SIZE);
        ctx.fillStyle = "rgba(240, 249, 255, 0.45)";
        for (let by = 2; by < TILE_SIZE - 2; by += 8) ctx.fillRect(px + TILE_SIZE - 1, py + by, 1, 4);
      }
    };

    if (isLand(n)) drawShore("n");
    if (isLand(s)) drawShore("s");
    if (isLand(w)) drawShore("w");
    if (isLand(e)) drawShore("e");
  }

  // ----------------------------------------------------
  // DIRT PATH AUTOTILING (SEAMLESS ORGANIC ROUNDED PATHS)
  // ----------------------------------------------------
  private drawAutotiledDirtPath(
    px: number,
    py: number,
    x: number,
    y: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const isPath = (tx: number, ty: number): boolean => {
      const c = world.getTerrainCell(tx, ty);
      if (!c) return false;
      const b = world.blockMap.getBlock(tx, ty, c.height - 1);
      return b ? b.type === "dirt_path" || b.type === "bridge" : false;
    };

    const n = isPath(x, y - 1);
    const s = isPath(x, y + 1);
    const w = isPath(x - 1, y);
    const e = isPath(x + 1, y);

    const padN = n ? 0 : 3;
    const padS = s ? 0 : 3;
    const padW = w ? 0 : 3;
    const padE = e ? 0 : 3;

    const rx = px + padW - (w ? 0.5 : 0);
    const ry = py + padN - (n ? 0.5 : 0);
    const rw = TILE_SIZE - padW - padE + (w ? 0.5 : 0) + (e ? 0.5 : 0);
    const rh = TILE_SIZE - padN - padS + (n ? 0.5 : 0) + (s ? 0.5 : 0);

    const rTL = !n && !w ? 9 : 0;
    const rTR = !n && !e ? 9 : 0;
    const rBL = !s && !w ? 9 : 0;
    const rBR = !s && !e ? 9 : 0;

    // Soft earthy outer border ONLY on exposed (non-connected) edges
    const bL = w ? 0 : 1.5;
    const bR = e ? 0 : 1.5;
    const bT = n ? 0 : 1.5;
    const bB = s ? 0 : 1.5;
    ctx.fillStyle = "#a47549";
    ctx.beginPath();
    ctx.roundRect(rx - bL, ry - bT, rw + bL + bR, rh + bT + bB, [
      rTL,
      rTR,
      rBR,
      rBL,
    ]);
    ctx.fill();

    // Warm textured dirt core clipped to rounded path (completely seamless across tiles)
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, [rTL, rTR, rBR, rBL]);
    ctx.clip();
    this.drawSeamlessSlice("top_dirt_path", x, y, px, py, "#cfa06b");
    ctx.restore();
  }

  // ----------------------------------------------------
  // NATURAL GROUND (RICH SEAMLESS TOP TEXTURES + ALTITUDE DEPTH)
  // ----------------------------------------------------
  private drawNaturalGround(
    px: number,
    py: number,
    x: number,
    y: number,
    cell: TerrainCell,
    blockType: BlockType,
  ): void {
    const { ctx } = this;
    const hash2 = Math.abs((Math.sin(x * 43.71 + y * 19.83) * 19283.4123) % 1);

    let topTexKey = "top_grass_lush";
    let fallbackColor = "#4fa633";

    if (blockType === "stone" || cell.biome === "mountain_ridge") {
      topTexKey = "top_stone_mountain";
      fallbackColor = "#6c7582";
    } else if (cell.biome === "beach") {
      topTexKey = "top_sand_beach";
      fallbackColor = "#e6d08f";
    } else if (cell.biome === "desert_badlands" || blockType === "sand") {
      topTexKey = "top_sand_desert";
      fallbackColor = "#d69745";
    } else if (cell.biome === "autumn_forest") {
      topTexKey = "top_grass_autumn";
      fallbackColor = "#749622";
    } else if (cell.biome === "swamp_ruins" || blockType === "mud") {
      topTexKey = "top_turf_swamp";
      fallbackColor = "#284a33";
    } else if (cell.biome === "crystal_grove" || blockType === "magic_grass") {
      topTexKey = "top_turf_crystal";
      fallbackColor = "#6b28c9";
    }

    this.drawSeamlessSlice(topTexKey, x, y, px, py, fallbackColor);

    // Crisp pixel-art nature details (flowers, clovers, shells, crystals)
    if (cell.biome === "beach" && hash2 > 0.86) {
      const detailKey =
        hash2 > 0.95
          ? "detail_shells_1"
          : hash2 > 0.91
            ? "detail_shells_2"
            : "detail_pebbles_1";
      const dc = this.assets.getVariantCanvas(detailKey);
      if (dc) ctx.drawImage(dc, px + 6, py + 6, 20, 20);
    } else if (
      (cell.biome === "desert_badlands" || blockType === "sand") &&
      hash2 > 0.88
    ) {
      const dc = this.assets.getVariantCanvas(
        hash2 > 0.94 ? "detail_pebbles_2" : "detail_pebbles_1",
      );
      if (dc) ctx.drawImage(dc, px + 6, py + 8, 18, 18);
    } else if (cell.biome === "autumn_forest" && hash2 > 0.84) {
      const detailKey =
        hash2 > 0.93
          ? "detail_flower_orange"
          : hash2 > 0.88
            ? "detail_tuft_2"
            : "detail_clover_2";
      const dc = this.assets.getVariantCanvas(detailKey);
      if (dc) ctx.drawImage(dc, px + 6, py + 6, 18, 18);
    } else if (
      (cell.biome === "swamp_ruins" || blockType === "mud") &&
      hash2 > 0.84
    ) {
      const detailKey = hash2 > 0.92 ? "detail_moss_rock_1" : "detail_tuft_1";
      const dc = this.assets.getVariantCanvas(detailKey);
      if (dc) ctx.drawImage(dc, px + 6, py + 6, 18, 18);
    } else if (
      (cell.biome === "crystal_grove" || blockType === "magic_grass") &&
      hash2 > 0.85
    ) {
      const detailKey =
        hash2 > 0.93 ? "detail_crystal_purple_1" : "detail_crystal_blue_2";
      const dc = this.assets.getVariantCanvas(detailKey);
      if (dc) ctx.drawImage(dc, px + 7, py + 5, 18, 18);
    } else if (cell.biome === "lush_meadow" && hash2 > 0.83) {
      const detailKey =
        hash2 > 0.96
          ? "detail_flower_pink"
          : hash2 > 0.92
            ? "detail_flower_yellow"
            : hash2 > 0.88
              ? "detail_flower_blue"
              : "detail_clover_1";
      const dc = this.assets.getVariantCanvas(detailKey);
      if (dc) ctx.drawImage(dc, px + 6, py + 6, 18, 18);
    }

    // Clear elevation-based atmospheric depth so upper plateaus stand out from lower ground
    if (cell.height <= 3) {
      ctx.fillStyle = "rgba(8, 18, 32, 0.14)";
      ctx.fillRect(px - 0.5, py - 0.5, TILE_SIZE + 1, TILE_SIZE + 1);
    } else if (cell.height >= 8) {
      ctx.fillStyle = "rgba(255, 252, 235, 0.09)";
      ctx.fillRect(px - 0.5, py - 0.5, TILE_SIZE + 1, TILE_SIZE + 1);
    } else if (cell.height >= 5) {
      ctx.fillStyle = "rgba(255, 252, 235, 0.04)";
      ctx.fillRect(px - 0.5, py - 0.5, TILE_SIZE + 1, TILE_SIZE + 1);
    }
  }

  private drawSeamlessSlice(
    textureId: string,
    x: number,
    y: number,
    px: number,
    py: number,
    fallbackColor: string,
  ): void {
    const tex = this.assets.getVariantCanvas(textureId);
    if (tex && tex.width >= 128) {
      const sx = (((x % 4) + 4) % 4) * 32;
      const sy = (((y % 4) + 4) % 4) * 32;
      this.ctx.drawImage(
        tex,
        sx,
        sy,
        32,
        32,
        px - 0.4,
        py - 0.4,
        TILE_SIZE + 0.8,
        TILE_SIZE + 0.8,
      );
    } else {
      this.ctx.fillStyle = fallbackColor;
      this.ctx.fillRect(px - 0.4, py - 0.4, TILE_SIZE + 0.8, TILE_SIZE + 0.8);
    }
  }

  // ----------------------------------------------------
  // ORGANIC BIOME / MATERIAL TRANSITION OVERLAPS
  // ----------------------------------------------------
  private drawBiomeTransitionEdges(
    px: number,
    py: number,
    x: number,
    y: number,
    cell: TerrainCell,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const priority = (c: TerrainCell | null): number => {
      if (!c || c.waterLevel > 0) return -1;
      switch (c.biome) {
        case "beach":
          return 1;
        case "desert_badlands":
          return 2;
        case "swamp_ruins":
          return 3;
        case "mountain_ridge":
          return 4;
        case "autumn_forest":
          return 5;
        case "lush_meadow":
        case "farmland_plateau":
          return 6;
        case "crystal_grove":
          return 7;
        default:
          return 0;
      }
    };

    const edgeColor = (c: TerrainCell): string => {
      switch (c.biome) {
        case "lush_meadow":
        case "farmland_plateau":
          return "#5bb33e";
        case "autumn_forest":
          return "#7d9e24";
        case "crystal_grove":
          return "#7e3bd6";
        case "swamp_ruins":
          return "#2b4f38";
        case "desert_badlands":
          return "#d69745";
        case "mountain_ridge":
          return "#6b7280";
        default:
          return "#5bb33e";
      }
    };

    const myPrio = priority(cell);
    const n = world.getTerrainCell(x, y - 1);
    const s = world.getTerrainCell(x, y + 1);
    const w = world.getTerrainCell(x - 1, y);
    const e = world.getTerrainCell(x + 1, y);

    const effH = cell.height;
    const checkNeighbor = (nb: TerrainCell | null): TerrainCell | null => {
      if (!nb || nb.waterLevel > 0 || nb.height !== effH) return null;
      return priority(nb) > myPrio ? nb : null;
    };

    const topNb = checkNeighbor(n);
    const botNb = checkNeighbor(s);
    const leftNb = checkNeighbor(w);
    const rightNb = checkNeighbor(e);

    if (!topNb && !botNb && !leftNb && !rightNb) return;

    const drawScallopEdge = (nb: TerrainCell, side: "n" | "s" | "w" | "e") => {
      ctx.fillStyle = edgeColor(nb);
      ctx.beginPath();
      if (side === "n") {
        for (let bx = 0; bx < TILE_SIZE; bx += 8) {
          ctx.moveTo(px + bx + 4, py);
          ctx.arc(px + bx + 4, py, 4.5, 0, Math.PI);
        }
      } else if (side === "s") {
        for (let bx = 0; bx < TILE_SIZE; bx += 8) {
          ctx.moveTo(px + bx + 4, py + TILE_SIZE);
          ctx.arc(px + bx + 4, py + TILE_SIZE, 4.5, Math.PI, 0);
        }
      } else if (side === "w") {
        for (let by = 0; by < TILE_SIZE; by += 8) {
          ctx.moveTo(px, py + by + 4);
          ctx.arc(px, py + by + 4, 4.5, -Math.PI / 2, Math.PI / 2);
        }
      } else {
        for (let by = 0; by < TILE_SIZE; by += 8) {
          ctx.moveTo(px + TILE_SIZE, py + by + 4);
          ctx.arc(px + TILE_SIZE, py + by + 4, 4.5, Math.PI / 2, Math.PI * 1.5);
        }
      }
      ctx.fill();
    };

    if (topNb) drawScallopEdge(topNb, "n");
    if (botNb) drawScallopEdge(botNb, "s");
    if (leftNb) drawScallopEdge(leftNb, "w");
    if (rightNb) drawScallopEdge(rightNb, "e");
  }

  // ----------------------------------------------------
  // FARMLAND SOIL & GOLDEN WHEAT CROPS
  // ----------------------------------------------------
  private drawFarmlandSoil(
    px: number,
    py: number,
    x: number,
    y: number,
    hasCrop: boolean
  ): void {
    const { ctx } = this;
    // 1. Seamless warm earthen dirt base
    this.drawSeamlessSlice('top_dirt_path', x, y, px, py, '#cfa06b');

    // 2. Tilled soil mound: plain mound (soil_00, no hole) when empty, hole mound (soil_04) when planted
    const soilMound = this.assets.getVariantCanvas(hasCrop ? 'tilled_soil_mound' : 'tilled_soil_plain');
    if (soilMound) {
      const soilW = TILE_SIZE;
      const soilH = Math.round(TILE_SIZE * (12 / 16));
      const soilY = py + Math.round(TILE_SIZE * (3 / 16));
      ctx.drawImage(soilMound, px, soilY, soilW, soilH);
    } else {
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.ellipse(px + TILE_SIZE * 0.5, py + TILE_SIZE * 0.55, 11, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3b1a08';
      ctx.beginPath();
      ctx.ellipse(px + TILE_SIZE * 0.5, py + TILE_SIZE * 0.5, 5, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crop plant sprite is rendered in the depth-sorted drawables pass so entities walk behind/in front naturally!
    void hasCrop;
  }

  // ----------------------------------------------------
  // CONNECTED FENCES & WALLS (N/S/E/W AUTOTILING)
  // ----------------------------------------------------
  private drawConnectedFence(
    px: number,
    py: number,
    x: number,
    y: number,
    z: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const hasFence = (nx: number, ny: number): boolean => {
      const topZ = world.blockMap.getColumnTopZ(nx, ny);
      if (topZ < 0) return false;
      const b = world.blockMap.getBlock(nx, ny, topZ);
      return b?.type === "fence";
    };

    const n = hasFence(x, y - 1);
    const s = hasFence(x, y + 1);
    const e = hasFence(x + 1, y);
    const w = hasFence(x - 1, y);

    // Contact shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.fillRect(px + 10, py + 22, 12, 5);

    // Horizontal rails (West / East)
    const drawHRail = (rx: number, rw: number) => {
      for (const ry of [py + 10, py + 19]) {
        ctx.fillStyle = "#4a270c";
        ctx.fillRect(rx, ry - 1, rw, 6);
        ctx.fillStyle = "#9a5b25";
        ctx.fillRect(rx, ry, rw, 4);
        ctx.fillStyle = "#c48042";
        ctx.fillRect(rx, ry, rw, 1.5);
      }
    };
    if (w) drawHRail(px, 16);
    if (e) drawHRail(px + 16, 16);

    // Vertical rails (North / South)
    const drawVRail = (ry: number, rh: number) => {
      ctx.fillStyle = "#4a270c";
      ctx.fillRect(px + 12, ry, 8, rh);
      ctx.fillStyle = "#854d0e";
      ctx.fillRect(px + 13, ry, 6, rh);
      ctx.fillStyle = "#b4783e";
      ctx.fillRect(px + 13.5, ry, 2, rh);
    };
    if (n) drawVRail(py, 16);
    if (s) drawVRail(py + 16, 16);

    // Central fence post (on top of rail joints)
    ctx.fillStyle = "#3b1d07";
    ctx.fillRect(px + 11, py + 5, 10, 21);
    ctx.fillStyle = "#9a5b25";
    ctx.fillRect(px + 12, py + 6, 8, 19);
    // Sunlit top cap
    ctx.fillStyle = "#d99b56";
    ctx.fillRect(px + 12, py + 6, 8, 4);
    ctx.fillStyle = "#f3c182";
    ctx.fillRect(px + 13, py + 7, 4, 2);
  }

  private drawConnectedWall(
    px: number,
    py: number,
    x: number,
    y: number,
    z: number,
    blockType: BlockType,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const isWallType = (t?: BlockType): boolean =>
      t === "wood_wall" ||
      t === "stone_wall" ||
      t === "plaster_wall" ||
      t === "brick_wall" ||
      t === "window_wall" ||
      t === "door_closed" ||
      t === "door_open";

    const hasWall = (nx: number, ny: number): boolean => {
      const topZ = world.blockMap.getColumnTopZ(nx, ny);
      if (topZ < 0) return false;
      const b = world.blockMap.getBlock(nx, ny, topZ);
      return isWallType(b?.type);
    };

    const n = hasWall(x, y - 1);
    const s = hasWall(x, y + 1);
    const e = hasWall(x + 1, y);
    const w = hasWall(x - 1, y);

    const spriteMap: Record<string, [string, string]> = {
      wood_wall: ["wood_wall_texture", "#854d0e"],
      stone_wall: ["stone_wall_tile", "#475569"],
      plaster_wall: ["plaster_wall_tile", "#f3ead8"],
      brick_wall: ["brick_wall_tile", "#b44c38"],
      window_wall: ["window_wall_tile", "#7dd3fc"],
      door_closed: ["door_closed_tile", "#6b3e1b"],
      door_open: ["door_open_tile", "#9a6b3b"],
    };
    const [spriteId, fallback] = spriteMap[blockType] ?? [
      "stone_wall_tile",
      "#475569",
    ];
    this.drawSpriteOrFallback(spriteId, px, py, fallback);

    // Connected perimeter trim: outer borders ONLY where no adjacent wall connects
    ctx.fillStyle = "rgba(20, 12, 6, 0.72)";
    if (!n) ctx.fillRect(px, py, TILE_SIZE, 2);
    if (!s) ctx.fillRect(px, py + TILE_SIZE - 2, TILE_SIZE, 2);
    if (!w) ctx.fillRect(px, py, 2, TILE_SIZE);
    if (!e) ctx.fillRect(px + TILE_SIZE - 2, py, 2, TILE_SIZE);

    // Sunlit inner bevel on exposed North & West edges
    ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
    if (!n)
      ctx.fillRect(
        px + (w ? 0 : 2),
        py + 2,
        TILE_SIZE - (w ? 0 : 2) - (e ? 0 : 2),
        2,
      );
    if (!w)
      ctx.fillRect(
        px + 2,
        py + (n ? 0 : 2),
        2,
        TILE_SIZE - (n ? 0 : 2) - (s ? 0 : 2),
      );
  }

  private drawConnectedCarpet(
    px: number,
    py: number,
    x: number,
    y: number,
    z: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const hasCarpet = (nx: number, ny: number): boolean => {
      const topZ = world.blockMap.getColumnTopZ(nx, ny);
      if (topZ < 0) return false;
      return world.blockMap.getBlock(nx, ny, topZ)?.type === "carpet";
    };

    const n = hasCarpet(x, y - 1);
    const s = hasCarpet(x, y + 1);
    const e = hasCarpet(x + 1, y);
    const w = hasCarpet(x - 1, y);

    // Rich crimson woven base
    ctx.fillStyle = "#991b1b";
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    ctx.fillStyle = "#b91c1c";
    ctx.fillRect(
      px + (w ? 0 : 2),
      py + (n ? 0 : 2),
      TILE_SIZE - (w ? 0 : 2) - (e ? 0 : 2),
      TILE_SIZE - (n ? 0 : 2) - (s ? 0 : 2),
    );

    // Gold trim ONLY on exposed outer edges of the carpet patch
    ctx.fillStyle = "#eab308";
    if (!n)
      ctx.fillRect(
        px + (w ? 0 : 3),
        py + 3,
        TILE_SIZE - (w ? 0 : 3) - (e ? 0 : 3),
        2,
      );
    if (!s)
      ctx.fillRect(
        px + (w ? 0 : 3),
        py + TILE_SIZE - 5,
        TILE_SIZE - (w ? 0 : 3) - (e ? 0 : 3),
        2,
      );
    if (!w)
      ctx.fillRect(
        px + 3,
        py + (n ? 0 : 3),
        2,
        TILE_SIZE - (n ? 0 : 3) - (s ? 0 : 3),
      );
    if (!e)
      ctx.fillRect(
        px + TILE_SIZE - 5,
        py + (n ? 0 : 3),
        2,
        TILE_SIZE - (n ? 0 : 3) - (s ? 0 : 3),
      );

    // Subtle central diamond motif
    ctx.fillStyle = "rgba(250, 204, 21, 0.28)";
    ctx.fillRect(px + 14, py + 14, 4, 4);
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
    timeMs: number,
  ): void {
    const { ctx } = this;
    const faceX = px;
    const faceY = py + TILE_SIZE;
    const faceW = TILE_SIZE;
    const faceH = diffS * HEIGHT_STEP;

    // 0. Architectural Wall South Face
    const topWall = world.blockMap.getBlock(x, y, effCurZ - 1);
    if (
      topWall &&
      (topWall.type === "wood_wall" ||
        topWall.type === "stone_wall" ||
        topWall.type === "plaster_wall" ||
        topWall.type === "brick_wall" ||
        topWall.type === "window_wall" ||
        topWall.type === "door_closed" ||
        topWall.type === "door_open")
    ) {
      const wallSpriteMap: Record<string, string> = {
        wood_wall: "wood_wall_texture",
        stone_wall: "stone_wall_tile",
        plaster_wall: "plaster_wall_tile",
        brick_wall: "brick_wall_tile",
        window_wall: "window_wall_tile",
        door_closed: "door_closed_tile",
        door_open: "door_open_tile",
      };
      const wCanvas = this.assets.getVariantCanvas(
        wallSpriteMap[topWall.type] ?? "stone_wall_tile",
      );
      for (let k = 0; k < diffS; k++) {
        const lvlY = faceY + k * HEIGHT_STEP;
        if (wCanvas) {
          ctx.drawImage(wCanvas, 0, 0, 32, 32, faceX, lvlY, faceW, HEIGHT_STEP);
        } else {
          ctx.fillStyle = "#6b3e1b";
          ctx.fillRect(faceX, lvlY, faceW, HEIGHT_STEP);
        }
      }
      ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
      ctx.fillRect(faceX, faceY, faceW, faceH);
      return;
    }

    // 0b. Interior Furniture South Face (draw underlying floor edge instead of dirt cliff)
    if (
      topWall &&
      (topWall.type === "bed" ||
        topWall.type === "table" ||
        topWall.type === "chair" ||
        topWall.type === "bookshelf" ||
        topWall.type === "chest" ||
        topWall.type === "workbench" ||
        topWall.type === "potted_plant" ||
        topWall.type === "lantern")
    ) {
      const under = world.blockMap.getBlock(x, y, effCurZ - 2);
      const uCanvas = this.assets.getVariantCanvas(
        under?.type === "stone_floor" ? "stone_floor_tile" : "wood_floor_tile",
      );
      if (uCanvas) {
        ctx.drawImage(uCanvas, 0, 0, 32, 32, faceX, faceY, faceW, faceH);
      } else {
        ctx.fillStyle = "#854d0e";
        ctx.fillRect(faceX, faceY, faceW, faceH);
      }
      ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
      ctx.fillRect(faceX, faceY, faceW, faceH);
      return;
    }

    // 1. Waterfall Cascade over Cliff Drop
    const isWaterHere = cell.waterLevel > 0 || cell.waterType === "waterfall";
    const isWaterSouth =
      sCell && (sCell.waterLevel > 0 || sCell.waterType === "waterfall");
    if (
      (isWaterHere || cell.flowAccumulation >= 20) &&
      (isWaterSouth || sCell?.waterType === "river")
    ) {
      this.drawWaterfallCascade(faceX, faceY, faceW, faceH, x, y, timeMs);
      return;
    }

    // 2. Cliff Ladder / Mine Ladder / Wooden Stairs (checks entire shaft column too!)
    const hasLadderSouth =
      world.hasLadderInColumn(x, y, Math.max(0, Math.min(effCurZ, sZ) - 1), Math.max(effCurZ, sZ) + 1) ||
      world.hasLadderInColumn(x, y + 1, Math.max(0, Math.min(effCurZ, sZ) - 1), Math.max(effCurZ, sZ) + 1);
    const stairBlock =
      world.blockMap.getBlock(x, y, effCurZ) ||
      world.blockMap.getBlock(x, y + 1, sZ) ||
      world.blockMap.getBlock(x, y, effCurZ - 1);
    if (
      hasLadderSouth ||
      (stairBlock && (stairBlock.type === "cliff_ladder" || stairBlock.type === "bridge"))
    ) {
      this.drawCliffStairs(faceX, faceY, faceW, faceH, diffS);
      return;
    }

    // 3. Cave Entrance Archway
    const caveBlock =
      world.blockMap.getBlock(x, y, effCurZ - 1) ||
      world.blockMap.getBlock(x, y + 1, sZ);
    if (caveBlock && caveBlock.type === "cave_entrance") {
      const caveCanvas = this.assets.getVariantCanvas("cave_entrance_portal");
      if (caveCanvas) {
        ctx.drawImage(
          caveCanvas,
          faceX - 4,
          faceY - 4,
          faceW + 8,
          Math.max(faceH + 4, 32),
        );
        return;
      }
    }

    // 4. Biome-themed Stratified 3D Cliff Face with Overhang Lip & Deep Shadow
    let theme:
      | "autumn"
      | "swamp"
      | "desert"
      | "crystal"
      | "mountain"
      | "standard" = "standard";
    if (cell.biome === "autumn_forest") theme = "autumn";
    else if (cell.biome === "swamp_ruins") theme = "swamp";
    else if (cell.biome === "desert_badlands") theme = "desert";
    else if (cell.biome === "crystal_grove") theme = "crystal";
    else if (cell.biome === "mountain_ridge") theme = "mountain";

    const wZ = this.getVisualZAt(x - 1, y, world, effCurZ);
    const eZ = this.getVisualZAt(x + 1, y, world, effCurZ);

    // Fallback Sunnyside cliff crop if rock_cliff isn't loaded
    const fallbackKey =
      theme === "autumn"
        ? "cliff_face_autumn"
        : theme === "swamp"
          ? "cliff_face_swamp"
          : theme === "desert"
            ? "cliff_face_desert"
            : theme === "crystal"
              ? "cliff_face_crystal"
              : theme === "mountain"
                ? "cliff_face_mountain"
                : "cliff_face_center";

    const sideBlockSpriteMap: Partial<Record<BlockType, string>> = {
      wood_wall: "wood_wall_texture",
      stone_wall: "stone_wall_tile",
      plaster_wall: "plaster_wall_tile",
      brick_wall: "brick_wall_tile",
      window_wall: "window_wall_tile",
      door_closed: "door_closed_tile",
      door_open: "door_open_tile",
      wood_floor: "wood_floor_tile",
      stone_floor: "stone_floor_tile",
      cobble_road: "cobble_road_tile",
      roof_tile: "roof_terracotta",
      stone: "stone_tile_01",
      dirt: "dirt_block_tile",
      sand: "sand_tile_01",
      snow: "snow_cliff",
      pier: "pier_wood",
      bridge: "wood_floor_tile",
    };

    for (let k = 0; k < diffS; k++) {
      const lvlY = faceY + k * HEIGHT_STEP;
      const lvlH = HEIGHT_STEP;
      const bz = effCurZ - 1 - k;
      const lvlBlock = bz >= 0 ? world.blockMap.getBlock(x, y, bz) : undefined;
      const useBlockFace = Boolean(
        lvlBlock &&
        (lvlBlock.source === "player" ||
          lvlBlock.type === "wood_wall" ||
          lvlBlock.type === "stone_wall" ||
          lvlBlock.type === "plaster_wall" ||
          lvlBlock.type === "brick_wall" ||
          lvlBlock.type === "window_wall" ||
          lvlBlock.type === "door_closed" ||
          lvlBlock.type === "door_open" ||
          lvlBlock.type === "wood_floor" ||
          lvlBlock.type === "stone_floor" ||
          lvlBlock.type === "roof_tile"),
      );

      if (useBlockFace && lvlBlock) {
        const spriteKey = BLOCK_TEXTURE_MAP[lvlBlock.type]?.side;
        const sideCanvas = spriteKey
          ? this.assets.getVariantCanvas(spriteKey)
          : undefined;
        if (sideCanvas) {
          ctx.drawImage(sideCanvas, 0, 0, 32, 32, faceX, lvlY, faceW, lvlH);
        } else {
          const def = BLOCK_DEFS[lvlBlock.type];
          ctx.fillStyle = def?.sideColorFallback ?? "#6e4324";
          ctx.fillRect(faceX, lvlY, faceW, lvlH);
        }
        ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
        ctx.fillRect(faceX, lvlY, faceW, lvlH);
      } else {
        const strataRow = k === 0 ? 0 : k === diffS - 1 && diffS > 1 ? 2 : 1;
        const strataCol = Math.abs((x * 7 + k * 3) % 4);
        const rockCanvas =
          this.assets.getVariantCanvas(
            `rock_cliff_${theme}_r${strataRow}_c${strataCol}`,
          ) || this.assets.getVariantCanvas(fallbackKey);

        if (rockCanvas) {
          ctx.drawImage(rockCanvas, 0, 0, 32, 32, faceX, lvlY, faceW, lvlH);
        } else {
          ctx.fillStyle = "#6e4324";
          ctx.fillRect(faceX, lvlY, faceW, lvlH);
        }

        // Continuous vertical depth darkening down the cliff wall, PLUS immediate
        // shaft-depth bias when the south neighbor is excavated below its original surface.
        const sTopZ = sCell ? world.blockMap.getColumnTopZ(x, y + 1) : -1;
        const isExcavatedSouth = Boolean(
          sCell && sCell.waterLevel === 0 && sTopZ < sCell.height - 1,
        );
        const sDepth = isExcavatedSouth && sCell ? sCell.height - 1 - sTopZ : 0;
        const pitBias = isExcavatedSouth ? Math.min(0.42, sDepth * 0.11) : 0;
        const depthDark = Math.min(0.62, pitBias + (k / Math.max(1, diffS)) * 0.25);
        if (depthDark > 0) {
          ctx.fillStyle = `rgba(8, 6, 12, ${depthDark.toFixed(2)})`;
          ctx.fillRect(faceX, lvlY, faceW, lvlH);
        }
      }

      // Soft outer corner highlights (west) / shadows (east)
      if (effCurZ > wZ) {
        ctx.fillStyle = "rgba(255, 245, 220, 0.16)";
        ctx.fillRect(faceX, lvlY, 2, lvlH);
      }
      if (effCurZ > eZ) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
        ctx.fillRect(faceX + faceW - 3, lvlY, 3, lvlH);
      }
    }

    // Clean natural under-edge ambient shadow where top surface meets rock cliff
    ctx.fillStyle = "rgba(12, 8, 6, 0.34)";
    ctx.fillRect(faceX, faceY, faceW, 2);

    // Base contact drop shadow cast onto lower ground
    const shadowH = Math.min(14, Math.max(6, diffS * 4 + 3));
    const grad = ctx.createLinearGradient(
      faceX,
      faceY + faceH,
      faceX,
      faceY + faceH + shadowH,
    );
    grad.addColorStop(0, "rgba(0, 0, 0, 0.50)");
    grad.addColorStop(0.55, "rgba(0, 0, 0, 0.22)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0.0)");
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
    timeMs: number,
  ): void {
    const { ctx } = this;
    // Deep water core
    const wfGrad = ctx.createLinearGradient(faceX, faceY, faceX, faceY + faceH);
    wfGrad.addColorStop(0, "#38bdf8");
    wfGrad.addColorStop(0.35, "#2563eb");
    wfGrad.addColorStop(1, "#1d4ed8");
    ctx.fillStyle = wfGrad;
    ctx.fillRect(faceX, faceY, faceW, faceH);

    // Vertical cascading ribbons
    ctx.fillStyle = "rgba(147, 197, 253, 0.85)";
    ctx.fillRect(faceX + 3, faceY, 5, faceH);
    ctx.fillRect(faceX + 12, faceY, 8, faceH);
    ctx.fillRect(faceX + 24, faceY, 5, faceH);

    // Animated falling white froth streaks
    const froth1 = (timeMs * 0.16 + x * 11) % Math.max(1, faceH);
    const froth2 = (timeMs * 0.2 + x * 17) % Math.max(1, faceH);
    const froth3 = (timeMs * 0.14 + x * 23) % Math.max(1, faceH);
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.fillRect(faceX + 4, faceY + froth1, 3, Math.min(8, faceH));
    ctx.fillRect(faceX + 14, faceY + froth2, 4, Math.min(10, faceH));
    ctx.fillRect(faceX + 25, faceY + froth3, 3, Math.min(7, faceH));

    // Top crest foam lip
    ctx.fillStyle = "rgba(240, 249, 255, 0.90)";
    ctx.fillRect(faceX + 1, faceY - 1, faceW - 2, 4);

    // Subtle rainbow mist shimmer on tall waterfalls (Stardew inspiration)
    if (faceH >= HEIGHT_STEP * 2) {
      const rbGrad = ctx.createLinearGradient(
        faceX,
        faceY + faceH * 0.55,
        faceX + faceW,
        faceY + faceH * 0.85,
      );
      rbGrad.addColorStop(0, "rgba(248, 113, 113, 0.16)");
      rbGrad.addColorStop(0.33, "rgba(250, 204, 21, 0.16)");
      rbGrad.addColorStop(0.66, "rgba(74, 222, 128, 0.16)");
      rbGrad.addColorStop(1, "rgba(96, 165, 250, 0.16)");
      ctx.fillStyle = rbGrad;
      ctx.fillRect(faceX, faceY + faceH * 0.55, faceW, faceH * 0.35);
    }

    // Plunge pool mist & pixel foam splash at bottom
    ctx.fillStyle = "rgba(186, 230, 253, 0.55)";
    ctx.fillRect(faceX - 1, faceY + faceH - 3, faceW + 2, 5);
    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    for (let bx = 2; bx < TILE_SIZE - 4; bx += 6) {
      ctx.fillRect(faceX + bx, faceY + faceH - 3, 4, 3);
      ctx.fillRect(faceX + bx + 1, faceY + faceH - 5, 2, 2);
    }
  }

  private drawCliffStairs(
    faceX: number,
    faceY: number,
    faceW: number,
    faceH: number,
    diffS: number,
  ): void {
    const { ctx } = this;
    const steps = Math.max(2, diffS * 2);
    const stepH = faceH / steps;

    ctx.fillStyle = "#451a03";
    ctx.fillRect(faceX + 3, faceY, faceW - 6, faceH);

    for (let i = 0; i < steps; i++) {
      const sy = faceY + i * stepH;
      ctx.fillStyle = "#b45309";
      ctx.fillRect(faceX + 4, sy, faceW - 8, stepH * 0.7);
      ctx.fillStyle = "#d97706";
      ctx.fillRect(faceX + 4, sy, faceW - 8, 1.5);
      ctx.fillStyle = "#292524";
      ctx.fillRect(faceX + 4, sy + stepH * 0.7, faceW - 8, stepH * 0.3);
    }

    ctx.fillStyle = "#78350f";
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
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const diffE = effCurZ - eZ;

    // Check if cliff ladder / stair is placed on this step
    const hasStair =
      world.blockMap.getBlock(x, y, effCurZ)?.type === "cliff_ladder" ||
      world.blockMap.getBlock(x, y, effCurZ - 1)?.type === "cliff_ladder" ||
      world.blockMap.getBlock(x + 1, y, eZ)?.type === "cliff_ladder";
    if (hasStair) {
      this.drawCliffStairs(px + TILE_SIZE - 6, py, 10, TILE_SIZE, diffE);
      return;
    }

    // 1. Crisp 3D East Cliff Rim (separates upper plateau from lower East ground)
    ctx.fillStyle = "rgba(38, 24, 14, 0.72)";
    ctx.fillRect(px + TILE_SIZE - 3, py, 3, TILE_SIZE + 0.5);

    // 2. Deep directional drop shadow cast onto the lower East ground (sun from North-West)
    const shadowW = Math.min(26, Math.max(10, diffE * 8));
    const shadowGrad = ctx.createLinearGradient(
      px + TILE_SIZE,
      py + diffE * HEIGHT_STEP,
      px + TILE_SIZE + shadowW,
      py + diffE * HEIGHT_STEP,
    );
    shadowGrad.addColorStop(0, "rgba(0, 0, 0, 0.48)");
    shadowGrad.addColorStop(0.5, "rgba(0, 0, 0, 0.20)");
    shadowGrad.addColorStop(1, "rgba(0, 0, 0, 0.0)");
    ctx.fillStyle = shadowGrad;
    ctx.fillRect(
      px + TILE_SIZE,
      py + diffE * HEIGHT_STEP,
      shadowW,
      TILE_SIZE + 0.5,
    );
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
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const diffW = effCurZ - wZ;

    // Check if cliff ladder / stair is placed on this step
    const hasStair =
      world.blockMap.getBlock(x, y, effCurZ)?.type === "cliff_ladder" ||
      world.blockMap.getBlock(x, y, effCurZ - 1)?.type === "cliff_ladder" ||
      world.blockMap.getBlock(x - 1, y, wZ)?.type === "cliff_ladder";
    if (hasStair) {
      this.drawCliffStairs(px - 4, py, 10, TILE_SIZE, diffW);
      return;
    }

    // 1. Crisp sunlit West Cliff Rim (separates upper plateau from lower West ground)
    ctx.fillStyle = "rgba(92, 66, 44, 0.65)";
    ctx.fillRect(px, py, 3, TILE_SIZE + 0.5);
    ctx.fillStyle = "rgba(255, 250, 225, 0.35)";
    ctx.fillRect(px, py, 1.5, TILE_SIZE + 0.5);

    // 2. Ambient occlusion along the base where lower ground meets West cliff
    const aoW = Math.min(10, Math.max(4, diffW * 3));
    const aoGrad = ctx.createLinearGradient(
      px - aoW,
      py + diffW * HEIGHT_STEP,
      px,
      py + diffW * HEIGHT_STEP,
    );
    aoGrad.addColorStop(0, "rgba(0, 0, 0, 0.0)");
    aoGrad.addColorStop(1, "rgba(0, 0, 0, 0.30)");
    ctx.fillStyle = aoGrad;
    ctx.fillRect(px - aoW, py + diffW * HEIGHT_STEP, aoW, TILE_SIZE + 0.5);
  }

  // ----------------------------------------------------
  // PROPS & STRUCTURES (DEPTH-SORTED)
  // ----------------------------------------------------
  private drawCoracleSprite(
    sx: number,
    sy: number,
    facing: 'LEFT' | 'RIGHT',
    timeMs: number,
    hasWake: boolean,
  ): void {
    const { ctx } = this;
    const bob = Math.sin(timeMs * 0.004 + sx * 0.05) * 1.4;
    // Water ripple / wake ring underneath the coracle
    ctx.save();
    const ripplePulse = 1 + Math.sin(timeMs * 0.006) * 0.08;
    ctx.strokeStyle = hasWake ? 'rgba(224, 242, 254, 0.72)' : 'rgba(186, 230, 253, 0.45)';
    ctx.lineWidth = hasWake ? 2 : 1.3;
    ctx.beginPath();
    ctx.ellipse(sx, sy + 2, 18 * ripplePulse, 9 * ripplePulse, 0, 0, Math.PI * 2);
    ctx.stroke();

    const strip = this.assets.getStrip('deco_coracle_water');
    if (strip && strip.width > 0) {
      const frame = Math.floor(timeMs / 240) % 4;
      const fw = Math.floor(strip.width / 4);
      const fh = strip.height;
      const drawW = Math.round(fw * 1.45);
      const drawH = Math.round(fh * 1.45);
      ctx.translate(sx, sy + bob);
      if (facing === 'LEFT') ctx.scale(-1, 1);
      ctx.drawImage(strip, frame * fw, 0, fw, fh, -drawW / 2, -drawH * 0.62, drawW, drawH);
    } else {
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.ellipse(sx, sy + bob, 14, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawProp(prop: PropRecord): void {
    const { ctx } = this;
    const px = prop.x * TILE_SIZE;
    const py = prop.y * TILE_SIZE - prop.z * HEIGHT_STEP;

    const drawW = (prop.w / 16) * TILE_SIZE;
    const drawH = (prop.h / 16) * TILE_SIZE;
    const drawX = px + TILE_SIZE * 0.5 - drawW * prop.anchorX;
    const drawY = py + TILE_SIZE * 0.5 - drawH * prop.anchorY;

    const variantCanvas = this.assets.getVariantCanvas(prop.spriteId);
    const crop = this.assets.getCrop(prop.spriteId);
    const isTree = prop.type.includes("tree") || prop.type === "conifer";
    const renderedH = isTree
      ? variantCanvas
        ? drawW * (variantCanvas.height / variantCanvas.width)
        : crop
        ? drawW * (crop.h / crop.w)
        : drawH
      : drawH;
    const spriteBottomY = py + TILE_SIZE * 0.5 + renderedH * (1 - prop.anchorY);
    const shadowCenterX = drawX + drawW * 0.5;

    // Subtle pixel-art water ripples around river stepping stones
    if (prop.type === "river_stone") {
      ctx.fillStyle = "rgba(224, 242, 254, 0.55)";
      ctx.fillRect(Math.round(px + TILE_SIZE * 0.5 - drawW * 0.5), Math.round(py + TILE_SIZE * 0.5 + 3), drawW, 1);
      ctx.fillStyle = "rgba(186, 230, 253, 0.40)";
      ctx.fillRect(Math.round(px + TILE_SIZE * 0.5 - drawW * 0.35), Math.round(py + TILE_SIZE * 0.5 + 6), Math.round(drawW * 0.7), 1);
    }

    // 1. Ground contact shadow aligned precisely to each prop's actual sprite base.
    // Skip Sunnyside sprites that already have pixel-art ground shadows baked in!
    const noShadowTypes = new Set(["river_stone", "lily_pad", "wheat", "ruin_steps", "fence", "bush"]);
    const bakedShadowSprites = new Set([
      "conifer_01",
      "conifer_02",
      "tree_01",
      "tree_02",
      "tree_03",
      "tree_04",
      "tree_05",
      "bush_01",
      "bush_02",
      "bush_03",
      "bush_04",
      "sunnyside_bush_plain",
      "sunnyside_bush_berry",
      "sunnyside_crate_stack",
      "sunnyside_crate_double",
      "sunnyside_crate_single",
      "sunnyside_barrel_1",
      "sunnyside_barrel_2",
      "sunnyside_barrel_tools",
      "sunnyside_well_roofed",
      "sunnyside_well_stone",
      "sunnyside_forge",
      "sunnyside_anvil",
      "sunnyside_trough",
      "sunnyside_grave_1",
      "sunnyside_grave_2",
      "sunnyside_grave_3",
      "sunnyside_dock",
      "deco_windmill",
      "prop_log",
      "prop_marker_post",
    ]);
    if (!noShadowTypes.has(prop.type) && !bakedShadowSprites.has(prop.spriteId) && !isTree) {
      if (prop.type === "house" || prop.spriteId === "sunnyside_statue") {
        // Rectangular foundation drop shadow hugging wall base (no protruding oval corners)
        const baseW = drawW * (prop.type === "house" ? 0.86 : 0.72);
        const baseH = prop.type === "house" ? 6 : 4;
        ctx.fillStyle = "rgba(10, 18, 13, 0.24)";
        ctx.fillRect(Math.round(shadowCenterX - baseW * 0.5), Math.round(spriteBottomY - baseH * 0.75), Math.round(baseW), baseH);
      } else {
        // Account for 4px transparent bottom padding in 16x16 tileset crops like stumps
        const bottomPadFactor = prop.type === "stump" ? 0.24 : 0.08;
        const shadowY = spriteBottomY - renderedH * bottomPadFactor;
        const sRx = drawW * 0.30;
        const sRy = Math.max(3, Math.min(7, renderedH * 0.10));
        ctx.fillStyle = "rgba(10, 18, 13, 0.24)";
        ctx.beginPath();
        ctx.ellipse(shadowCenterX, shadowY, sRx, sRy, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const weatherGust = this.currentWeather === 'storm' ? 2.8 : this.currentWeather === 'rain' ? 1.8 : this.currentWeather === 'overcast' ? 1.3 : 0.85;
    const treeState = isTree && this.currentSystems ? this.currentSystems.trees.get(prop.id) : undefined;
    const shakeX = treeState && treeState.shakeTimer > 0 ? Math.sin(treeState.shakeTimer * 55) * 3.5 : 0;
    const fallAngle = treeState && treeState.fallTimer > 0 ? (1 - treeState.fallTimer / 0.55) * (Math.PI * 0.46) * treeState.fallDir : 0;
    const shear = isTree
      ? Math.sin(performance.now() * 0.0018 * weatherGust + prop.x * 0.7 + prop.y * 0.3) * 0.028 * weatherGust
      : 0;
    const playerBehindTree =
      isTree &&
      this.playerPositions.some(
        (pp) => pp.y < prop.y + 0.3 && pp.y > prop.y - 3.6 && Math.abs(pp.x - (prop.x + 0.5)) < 1.8
      );

    // 2. Check procedural variant canvas first (canopy-only shear pinned to trunk base!)
    if (variantCanvas) {
      const vh = isTree ? drawW * (variantCanvas.height / variantCanvas.width) : drawH;
      const vy = py + TILE_SIZE * 0.5 - vh * prop.anchorY;
      const basePivotX = drawX + drawW * 0.5;
      const basePivotY = vy + vh * 0.9;

      ctx.save();
      if (playerBehindTree) ctx.globalAlpha = 0.45;
      if (isTree) {
        ctx.translate(basePivotX + shakeX, basePivotY);
        if (fallAngle !== 0) ctx.rotate(fallAngle);
        ctx.transform(1, 0, shear, 1, 0, 0);
        ctx.drawImage(variantCanvas, -drawW * 0.5, -vh * 0.9, drawW, vh);
      } else {
        ctx.drawImage(variantCanvas, drawX, vy, drawW, vh);
      }
      ctx.restore();
      return;
    }

    // 3. Check animated strip overrides for mushrooms, campfire flames, & coracles
    if (prop.spriteId === "sunnyside_mush_red" || prop.spriteId === "sunnyside_mush_blue") {
      const mStrip = this.assets.getStrip(prop.spriteId === "sunnyside_mush_red" ? "mush_red_strip" : "mush_blue_strip");
      if (mStrip && mStrip.width > 0) {
        const fw = Math.floor(mStrip.width / 4);
        const f = Math.floor(performance.now() / 250 + prop.x) % 4;
        ctx.drawImage(mStrip, f * fw, 0, fw, mStrip.height, drawX, drawY, drawW, drawH);
        return;
      }
    }

    // 4. Check authentic image crop (with 4-frame strip animation for trees)
    if (crop) {
      const img = this.assets.getImage(crop.img);
      if (img) {
        let sx = crop.x;
        if (crop.img === "conifer1" || crop.img === "conifer2") {
          const phase = Math.abs(Math.floor(prop.x * 3 + prop.y * 7));
          const animFrame = (Math.floor(performance.now() / 250) + phase) % 4;
          sx = animFrame * crop.w;
        }
        const ch = isTree ? drawW * (crop.h / crop.w) : drawH;
        const cy = py + TILE_SIZE * 0.5 - ch * prop.anchorY;

        ctx.save();
        if (playerBehindTree) ctx.globalAlpha = 0.45;
        if (isTree) {
          const basePivotX = drawX + drawW * 0.5;
          const basePivotY = cy + ch * 0.9;
          ctx.translate(basePivotX + shakeX, basePivotY);
          if (fallAngle !== 0) ctx.rotate(fallAngle);
          ctx.transform(1, 0, shear, 1, 0, 0);
          const isStrippedTree = crop.img === "conifer1" || crop.img === "conifer2";
          if (isStrippedTree) {
            const clean = this.getCleanTreeFrame(`clean_${crop.img}_${sx}`, img, sx, crop.y, crop.w, crop.h);
            ctx.drawImage(clean, -drawW * 0.5, -ch * 0.9, drawW, ch);
          } else {
            ctx.drawImage(img, sx, crop.y, crop.w, crop.h, -drawW * 0.5, -ch * 0.9, drawW, ch);
          }
        } else {
          ctx.drawImage(img, sx, crop.y, crop.w, crop.h, drawX, cy, drawW, ch);
        }
        ctx.restore();

        // Chimney smoke rising above houses & smithy forges (30-frame strip)
        if (prop.type === "house" || prop.spriteId === "sunnyside_forge") {
          const smoke = this.assets.getStrip(prop.type === "house" ? "vfx_smoke_1" : "vfx_smoke_2");
          if (smoke && smoke.width > 0) {
            const fw = Math.floor(smoke.width / 30);
            const f = Math.floor(performance.now() / 75 + prop.x * 3) % 30;
            const smX = prop.type === "house" ? px + TILE_SIZE * 1.1 : px + TILE_SIZE * 0.5;
            const smY = cy + 6;
            ctx.drawImage(smoke, f * fw, 0, fw, smoke.height, smX - fw, smY - smoke.height * 1.6, fw * 2, smoke.height * 2);
          }
        }
        // Animated Fire over campfires & smithy forges (4-frame strip)
        if (prop.type === "campfire" || prop.spriteId === "sunnyside_forge") {
          const fire = this.assets.getStrip(prop.type === "campfire" ? "vfx_fire_1" : "vfx_fire_2");
          if (fire && fire.width > 0) {
            const fw = Math.floor(fire.width / 4);
            const f = Math.floor(performance.now() / 100) % 4;
            ctx.drawImage(fire, f * fw, 0, fw, fire.height, px + TILE_SIZE * 0.5 - fw, py + TILE_SIZE * 0.1 - fire.height, fw * 2, fire.height * 2);
          }
        }
        // Animated Glint sparkles over crystals (6-frame strip)
        if (prop.type === "crystal") {
          const gl = this.assets.getStrip("vfx_glint_1");
          if (gl && gl.width > 0) {
            const fw = Math.floor(gl.width / 6);
            const f = Math.floor(performance.now() / 130 + prop.x * 5 + prop.y) % 6;
            ctx.drawImage(gl, f * fw, 0, fw, gl.height, px + TILE_SIZE * 0.5 - fw, py - gl.height, fw * 2, gl.height * 2);
          }
        }
        // Animated Coracle boat near wooden docks
        if (prop.spriteId === "sunnyside_dock") {
          const boat = this.assets.getStrip("deco_coracle_water");
          if (boat && boat.width > 0) {
            const fw = Math.floor(boat.width / 4);
            const f = Math.floor(performance.now() / 250) % 4;
            const bob = Math.sin(performance.now() / 350 + prop.x) * 2;
            ctx.drawImage(boat, f * fw, 0, fw, boat.height, px + TILE_SIZE * 1.3, py + TILE_SIZE * 0.6 + bob, fw * 1.6, boat.height * 1.6);
          }
        }
        return;
      }
    }
    if (playerBehindTree) ctx.restore();

    // 4. Check animated / standalone Sunnyside strip assets (e.g. windmill, coracle)
    if (prop.spriteId === "deco_windmill") {
      const towerCrop = this.assets.getCrop("house_03");
      const housesImg = this.assets.getImage("houses");
      const towerW = drawW * 0.78;
      const towerH = towerCrop ? towerW * (towerCrop.h / towerCrop.w) : drawH * 0.9;
      const towerX = drawX + (drawW - towerW) * 0.5;
      const towerY = spriteBottomY - towerH;

      // Ground contact shadow under the windmill tower base
      const baseW = towerW * 0.86;
      ctx.fillStyle = "rgba(10, 18, 13, 0.24)";
      ctx.fillRect(Math.round(shadowCenterX - baseW * 0.5), Math.round(spriteBottomY - 4), Math.round(baseW), 6);

      // 1. Render the Windmill Tower Base
      if (housesImg && towerCrop) {
        ctx.drawImage(
          housesImg,
          towerCrop.x,
          towerCrop.y,
          towerCrop.w,
          towerCrop.h,
          towerX,
          towerY,
          towerW,
          towerH,
        );
      }

      // 2. Render Rotating Blade Shadow + Blades mounted on top of the tower hub
      const bladesImg = this.assets.getStrip("deco_windmill_blades") || this.assets.getStrip("deco_windmill");
      const bladeShadowImg = this.assets.getStrip("deco_windmill_shadow");
      const frameCount = 9;
      const frame = Math.floor(performance.now() / 110) % frameCount;
      const fanSize = drawW * 0.94;
      const fanX = towerX + towerW * 0.5 - fanSize * 0.5;
      const fanY = towerY + towerH * 0.34 - fanSize * 0.5;

      if (bladeShadowImg && bladeShadowImg.width > 0) {
        const sfw = Math.floor(bladeShadowImg.width / frameCount);
        ctx.drawImage(bladeShadowImg, frame * sfw, 0, sfw, bladeShadowImg.height, fanX + 6, fanY + 6, fanSize, fanSize);
      }
      if (bladesImg && bladesImg.width > 0) {
        const fw = Math.floor(bladesImg.width / frameCount);
        ctx.drawImage(bladesImg, frame * fw, 0, fw, bladesImg.height, fanX, fanY, fanSize, fanSize);
      }
      return;
    }

    const stripImg = this.assets.getStrip(prop.spriteId);
    if (stripImg && stripImg.width > 0) {
      ctx.drawImage(stripImg, 0, 0, stripImg.width, stripImg.height, drawX, drawY, drawW, drawH);
      return;
    }

    // Fallback block
    ctx.fillStyle = "#15803d";
    ctx.fillRect(drawX, drawY, drawW, drawH);
  }

  private drawHumanEntity(
    x: number,
    y: number,
    z: number,
    facing: 'LEFT' | 'RIGHT',
    animState: string,
    animTime: number,
    hairstyle: string,
    name: string,
    inWater = false
  ): void {
    const { ctx } = this;
    const sx = x * TILE_SIZE;
    const sy = y * TILE_SIZE - z * HEIGHT_STEP;

    if (inWater) {
      ctx.save();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(sx, sy + 3, 12, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(10, 20, 15, 0.32)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, 10, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const animKey =
      animState === 'RUN' ? 'run'
      : animState === 'WALK' ? 'walk'
      : animState === 'AXE' ? 'axe'
      : animState === 'MINING' ? 'mining'
      : animState === 'DIG' ? 'dig'
      : animState === 'ATTACK' ? 'attack'
      : 'idle';

    const frameCounts: Record<string, number> = {
      idle: 9,
      walk: 8,
      run: 8,
      axe: 10,
      mining: 10,
      dig: 13,
      attack: 10,
    };
    const totalFrames = frameCounts[animKey] ?? 9;
    const fps = animKey === 'idle' ? 7 : animKey === 'walk' ? 10 : animKey === 'run' ? 13 : 18;
    const frameIdx = Math.floor(animTime * fps) % totalFrames;

    const baseStrip = this.assets.getStrip(`human_base_${animKey}`) || this.assets.getStrip('human_base_idle');
    const hairStrip =
      this.assets.getStrip(`human_${hairstyle}_${animKey}`) ||
      this.assets.getStrip(`human_${hairstyle}_idle`);

    if (baseStrip && baseStrip.width > 0) {
      const frameW = Math.floor(baseStrip.width / totalFrames);
      const frameH = baseStrip.height;
      const humanScale = 0.85;
      const destW = frameW * humanScale;
      const destH = frameH * humanScale;
      const destX = -(frameW * 0.5) * humanScale;
      const destY = -(frameH * 0.625) * humanScale;

      ctx.save();
      ctx.translate(sx, sy);
      if (facing === 'LEFT') ctx.scale(-1, 1);
      ctx.drawImage(
        baseStrip,
        frameIdx * frameW,
        0,
        frameW,
        frameH,
        destX,
        destY,
        destW,
        destH
      );
      if (hairStrip && hairStrip.width > 0) {
        const hFrameW = Math.floor(hairStrip.width / totalFrames);
        ctx.drawImage(
          hairStrip,
          frameIdx * hFrameW,
          0,
          hFrameW,
          hairStrip.height,
          destX,
          destY,
          destW,
          destH
        );
      }
      const toolStrip = this.assets.getStrip(`human_tools_${animKey}`);
      if (toolStrip && toolStrip.width > 0) {
        const tFrameW = Math.floor(toolStrip.width / totalFrames);
        ctx.drawImage(
          toolStrip,
          frameIdx * tFrameW,
          0,
          tFrameW,
          toolStrip.height,
          destX,
          destY,
          destW,
          destH
        );
      }
      ctx.restore();
    } else {
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(sx, sy - 8, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle floating name tag
    if (name) {
      ctx.save();
      ctx.font = '600 10px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillText(name, sx + 1, sy - 25);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(name, sx, sy - 26);
      ctx.restore();
    }
  }

  // ----------------------------------------------------
  // BRIDGE & FENCE RENDERING
  // ----------------------------------------------------
  private drawBridgeTile(
    px: number,
    py: number,
    x: number,
    y: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    // Soft water drop shadow underneath the bridge deck
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.fillRect(px, py + TILE_SIZE - 2, TILE_SIZE, 6);

    // Solid wooden deck base
    ctx.fillStyle = "#78350f";
    ctx.fillRect(px, py + 2, TILE_SIZE, TILE_SIZE - 4);

    // Horizontal bridge deck planks with sunlit highlight & grain
    for (let bx = 1; bx < TILE_SIZE; bx += 5) {
      ctx.fillStyle = "#9a5b25";
      ctx.fillRect(px + bx, py + 3, 3.5, TILE_SIZE - 6);
      ctx.fillStyle = "#b4783e";
      ctx.fillRect(px + bx, py + 3, 1.5, TILE_SIZE - 6);
    }

    // Top Handrail beam and posts
    ctx.fillStyle = "#451a03";
    ctx.fillRect(px, py, TILE_SIZE, 3.5);
    ctx.fillStyle = "#d97706";
    ctx.fillRect(px, py + 1, TILE_SIZE, 1.5);
    ctx.fillStyle = "#5c381e";
    ctx.fillRect(px + 2, py, 3, 5);
    ctx.fillRect(px + TILE_SIZE - 5, py, 3, 5);

    // Bottom Handrail beam and posts
    ctx.fillStyle = "#451a03";
    ctx.fillRect(px, py + TILE_SIZE - 3.5, TILE_SIZE, 3.5);
    ctx.fillStyle = "#92400e";
    ctx.fillRect(px, py + TILE_SIZE - 2.5, TILE_SIZE, 1.5);
    ctx.fillStyle = "#5c381e";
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
    world: WorldV2,
  ): void {
    const { ctx } = this;
    // Render exposed, greedy-meshed faces directly from culled visible chunks.
    // Completely enclosed blocks are skipped during mesh generation and never drawn here;
    // they remain stored in WorldV2 and appear automatically when neighbors are removed.
    const minCx = Math.floor(minX / CHUNK_SIZE);
    const maxCx = Math.floor(maxX / CHUNK_SIZE);
    const minCy = Math.floor(minY / CHUNK_SIZE);
    const maxCy = Math.floor(maxY / CHUNK_SIZE);

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = `${cx},${cy}`;
        if (!this.currentVisibleChunkKeys.has(key)) continue;

        let mesh = this.chunkManager.getMeshByKey(key);
        if (!mesh && world.blockMap.getVoxelChunk(cx, cy)) {
          mesh = this.chunkManager.buildChunkMeshNow(cx, cy, world.blockMap);
        }
        if (!mesh) continue;

        // Draw greedy-merged top quads for exposed underground ores and surfaces
        for (const quad of mesh.quadsByFace.top) {
          if (quad.blockType.startsWith("ore_")) {
            const qx = quad.x * TILE_SIZE;
            const qy = quad.y * TILE_SIZE;
            const qw = quad.w * TILE_SIZE;
            const qh = quad.h * TILE_SIZE;
            const oreCanvas = this.assets.getVariantCanvas(quad.blockType);
            if (oreCanvas) {
              for (let dy = 0; dy < quad.h; dy++) {
                for (let dx = 0; dx < quad.w; dx++) {
                  ctx.drawImage(
                    oreCanvas,
                    (quad.x + dx) * TILE_SIZE,
                    (quad.y + dy) * TILE_SIZE,
                    TILE_SIZE,
                    TILE_SIZE,
                  );
                }
              }
            } else {
              ctx.fillStyle =
                quad.blockType === "ore_gold"
                  ? "#f59e0b"
                  : quad.blockType === "ore_iron"
                    ? "#d97706"
                    : "#374151";
              ctx.fillRect(qx + 2, qy + 2, qw - 4, qh - 4);
            }
          }
        }

        // Highlight exposed 3D cave cavities (faces exposed on bottom/side inside chunk)
        for (const quad of mesh.quadsByFace.front) {
          const cell = world.peekTerrainCell(quad.x, quad.y);
          if (!cell || quad.z >= cell.height - 1) continue;
          ctx.fillStyle = "rgba(5, 5, 5, 0.72)";
          ctx.fillRect(
            quad.x * TILE_SIZE + 4,
            quad.y * TILE_SIZE + 4,
            quad.w * TILE_SIZE - 8,
            TILE_SIZE - 8,
          );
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
    fallbackColor?: string,
  ): void {
    const variantCanvas = this.assets.getVariantCanvas(spriteId);
    if (variantCanvas) {
      this.ctx.drawImage(
        variantCanvas,
        px,
        py,
        TILE_SIZE + 0.75,
        TILE_SIZE + 0.75,
      );
      return;
    }

    const crop = this.assets.getCrop(spriteId);
    if (crop) {
      const img = this.assets.getImage(crop.img);
      if (img) {
        this.ctx.drawImage(
          img,
          crop.x,
          crop.y,
          crop.w,
          crop.h,
          px,
          py,
          TILE_SIZE + 0.75,
          TILE_SIZE + 0.75,
        );
        return;
      }
    }

    if (fallbackColor) {
      this.ctx.fillStyle = fallbackColor;
      this.ctx.fillRect(px, py, TILE_SIZE + 0.75, TILE_SIZE + 0.75);
    }
  }

  private drawCropOrColor(
    cropKey: string,
    px: number,
    py: number,
    fallbackColor?: string,
  ): void {
    const crop = this.assets.getCrop(cropKey);
    const tileset = this.assets.getImage("tileset");
    if (crop && tileset) {
      this.ctx.drawImage(
        tileset,
        crop.x,
        crop.y,
        crop.w,
        crop.h,
        px,
        py,
        TILE_SIZE + 0.75,
        TILE_SIZE + 0.75,
      );
    } else if (fallbackColor) {
      this.ctx.fillStyle = fallbackColor;
      this.ctx.fillRect(px, py, TILE_SIZE + 0.75, TILE_SIZE + 0.75);
    }
  }

  private drawDigProgress(dig: { tileX: number; tileY: number; topZ: number; progress: number }): void {
    const { ctx } = this;
    const p = Math.max(0, Math.min(1, dig.progress));
    const px = dig.tileX * TILE_SIZE;
    const py = dig.tileY * TILE_SIZE - (dig.topZ + 1) * HEIGHT_STEP;

    ctx.save();
    // Subtle dark overlay + progressive crack lines on the block's upper face
    ctx.fillStyle = `rgba(15, 23, 42, ${(0.12 + p * 0.28).toFixed(2)})`;
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (p > 0.12) {
      ctx.moveTo(px + 16, py + 16);
      ctx.lineTo(px + 10, py + 8);
      ctx.moveTo(px + 16, py + 16);
      ctx.lineTo(px + 24, py + 11);
    }
    if (p > 0.35) {
      ctx.moveTo(px + 16, py + 16);
      ctx.lineTo(px + 12, py + 26);
      ctx.moveTo(px + 10, py + 8);
      ctx.lineTo(px + 4, py + 12);
    }
    if (p > 0.6) {
      ctx.moveTo(px + 24, py + 11);
      ctx.lineTo(px + 29, py + 20);
      ctx.moveTo(px + 12, py + 26);
      ctx.lineTo(px + 22, py + 28);
    }
    if (p > 0.82) {
      ctx.moveTo(px + 16, py + 16);
      ctx.lineTo(px + 27, py + 4);
      ctx.moveTo(px + 16, py + 16);
      ctx.lineTo(px + 4, py + 24);
    }
    ctx.stroke();

    // Crisp slim progress bar along the bottom edge of the upper face
    ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.fillRect(px + 3, py + TILE_SIZE - 6, TILE_SIZE - 6, 4);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(px + 4, py + TILE_SIZE - 5, Math.max(1, (TILE_SIZE - 8) * p), 2);
    ctx.restore();
  }

  private drawPlacementPreview(
    hover: HoverState,
    _blockType: BlockType,
    isBuildMode = false,
  ): void {
    if (!isBuildMode) return;
    const { ctx } = this;
    // Flat upper-face outline only (no floating translucent block overlay)
    const px = hover.tileX * TILE_SIZE;
    const surfaceZ = hover.isWaterDeck ? hover.targetZ : hover.targetZ;
    const py = hover.tileY * TILE_SIZE - surfaceZ * HEIGHT_STEP;

    ctx.save();
    ctx.strokeStyle = hover.canPlace ? 'rgba(74, 222, 128, 0.72)' : 'rgba(239, 68, 68, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    ctx.restore();
  }

  private drawDebugGrid(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.20)";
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
        const sZ = sCell
          ? sCell.waterLevel > 0
            ? sCell.waterLevel
            : sCell.height
          : effZ;
        if (effZ > sZ) {
          ctx.strokeRect(
            px,
            py + TILE_SIZE,
            TILE_SIZE,
            (effZ - sZ) * HEIGHT_STEP,
          );
        }
      }
    }
    ctx.restore();
  }

  private drawDebugChunkBorders(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
  ): void {
    const { ctx } = this;
    ctx.save();
    ctx.lineWidth = 2;
    const minCx = Math.floor(minX / CHUNK_SIZE);
    const maxCx = Math.ceil(maxX / CHUNK_SIZE);
    const minCy = Math.floor(minY / CHUNK_SIZE);
    const maxCy = Math.ceil(maxY / CHUNK_SIZE);
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = `${cx},${cy}`;
        const isVisible = this.currentVisibleChunkKeys.has(key);
        ctx.strokeStyle = isVisible ? "rgba(34, 197, 94, 0.85)" : "rgba(239, 68, 68, 0.45)";
        ctx.strokeRect(
          cx * CHUNK_SIZE * TILE_SIZE,
          cy * CHUNK_SIZE * TILE_SIZE,
          CHUNK_SIZE * TILE_SIZE,
          CHUNK_SIZE * TILE_SIZE,
        );
        const mesh = this.chunkManager.getMeshByKey(key);
        if (mesh && isVisible) {
          ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
          ctx.fillRect(cx * CHUNK_SIZE * TILE_SIZE + 4, cy * CHUNK_SIZE * TILE_SIZE + 4, 210, 32);
          ctx.fillStyle = "#86efac";
          ctx.font = "bold 10px monospace";
          ctx.fillText(
            `Chunk (${cx},${cy}) blk:${mesh.stats.exposedBlocks}/${mesh.stats.totalSolidBlocks}`,
            cx * CHUNK_SIZE * TILE_SIZE + 8,
            cy * CHUNK_SIZE * TILE_SIZE + 17,
          );
          ctx.fillStyle = "#fde68a";
          ctx.fillText(
            `quads:${mesh.stats.mergedQuads} (raw:${mesh.stats.rawExposedFaces}, -${Math.round(mesh.stats.mergeRatio * 100)}%)`,
            cx * CHUNK_SIZE * TILE_SIZE + 8,
            cy * CHUNK_SIZE * TILE_SIZE + 30,
          );
        }
      }
    }
    ctx.restore();
  }

  private drawDebugHeightmap(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    world: WorldV2,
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
            ? "rgba(37, 99, 235, 0.65)"
            : h === 2
              ? "rgba(16, 185, 129, 0.60)"
              : h === 3
                ? "rgba(132, 204, 22, 0.65)"
                : h === 4
                  ? "rgba(234, 179, 8, 0.70)"
                  : h === 5
                    ? "rgba(249, 115, 22, 0.75)"
                    : "rgba(239, 68, 68, 0.80)";

        ctx.fillStyle = col;
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 9px monospace";
        ctx.fillText(`Z:${h}`, px + 4, py + 18);

        // Label cliff face if south neighbor is lower
        const sCell = world.getTerrainCell(x, y + 1);
        const sZ = sCell
          ? sCell.waterLevel > 0
            ? sCell.waterLevel
            : sCell.height
          : effZ;
        if (effZ > sZ) {
          const diffS = effZ - sZ;
          ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
          ctx.fillRect(px, py + TILE_SIZE, TILE_SIZE, diffS * HEIGHT_STEP);
          ctx.fillStyle = "#fde047";
          ctx.font = "8px monospace";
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
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const colors: Record<string, string> = {
      lush_meadow: "rgba(34, 197, 94, 0.65)",
      autumn_forest: "rgba(249, 115, 22, 0.65)",
      swamp_ruins: "rgba(20, 184, 166, 0.65)",
      desert_badlands: "rgba(234, 179, 8, 0.65)",
      crystal_grove: "rgba(168, 85, 247, 0.65)",
      mountain_ridge: "rgba(148, 163, 184, 0.65)",
      farmland_plateau: "rgba(250, 204, 21, 0.65)",
      ocean: "rgba(59, 130, 246, 0.65)",
      beach: "rgba(253, 224, 71, 0.65)",
    };
    ctx.save();
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;
        const effZ = cell.waterLevel > 0 ? cell.waterLevel : cell.height;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE - effZ * HEIGHT_STEP;
        ctx.fillStyle = colors[cell.biome] ?? "rgba(255, 255, 255, 0.3)";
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
    world: WorldV2,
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
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = Math.min(
            4,
            Math.max(1, cell.flowAccumulation * 0.05),
          );
          ctx.beginPath();
          ctx.moveTo(px + TILE_SIZE / 2, py + TILE_SIZE / 2);
          const targetCell = world.getTerrainCell(
            x + cell.flowDir[0],
            y + cell.flowDir[1],
          );
          const targetZ = targetCell
            ? targetCell.waterLevel > 0
              ? targetCell.waterLevel
              : targetCell.height
            : effZ;
          const targetPx = (x + cell.flowDir[0]) * TILE_SIZE + TILE_SIZE / 2;
          const targetPy =
            (y + cell.flowDir[1]) * TILE_SIZE -
            targetZ * HEIGHT_STEP +
            TILE_SIZE / 2;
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
    world: WorldV2,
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
        if (sRes.reason === "ladder" || sRes.reason === "stairs") {
          ctx.strokeStyle = "#06b6d4";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(px, py + TILE_SIZE);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
        } else if (!sRes.walkable) {
          // Impassable cliff wall (ΔZ >= 2 or deep water)
          ctx.strokeStyle = "#ef4444";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(px, py + TILE_SIZE);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
        } else if (sRes.deltaZ !== 0) {
          // Walkable elevation step (ΔZ = ±1)
          ctx.strokeStyle = "#22c55e";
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
        if (eRes.reason === "ladder" || eRes.reason === "stairs") {
          ctx.strokeStyle = "#06b6d4";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(px + TILE_SIZE, py);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
        } else if (!eRes.walkable) {
          ctx.strokeStyle = "#ef4444";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(px + TILE_SIZE, py);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
        } else if (eRes.deltaZ !== 0) {
          ctx.strokeStyle = "#22c55e";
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
