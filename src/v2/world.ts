import { BLOCK_DEFS, BlockMap, CHUNK_SIZE, chunkKey, PlaceResult } from './blocks';
import { populateChunkFeatures, populateChunkFlora } from './buildings';
import { createSeedStreams, fbm3D, hash3D, SeedStreams } from './rng';
import { computeSlopeForCell, SEA_LEVEL } from './terrain';
import {
  BiomeType,
  BlockSource,
  BlockType,
  ChunkData,
  PropRecord,
  StructureRecord,
  SurfaceQueryResult,
  TerrainCell,
  WaterType,
} from './types';
import { generateChunkTerrainWithWater } from './water';

export interface TraversalResult {
  walkable: boolean;
  reason: 'flat' | 'step_up' | 'step_down' | 'cliff_wall' | 'stairs' | 'ladder' | 'deep_water';
  fromZ: number;
  toZ: number;
  deltaZ: number;
}

export function getTestElevationData(x: number, y: number): {
  height: number;
  biome: BiomeType;
  surfaceMaterial: BlockType;
} {
  // 1. Deep Valley (Z = 0): x: 4..7, y: 14..17
  if (x >= 4 && x <= 7 && y >= 14 && y <= 17) {
    return { height: 0, biome: 'mountain_ridge', surfaceMaterial: 'stone' };
  }
  // 2. Small Hill (Z = 2): x: 11..14, y: 14..17
  if (x >= 11 && x <= 14 && y >= 14 && y <= 17) {
    return { height: 2, biome: 'lush_meadow', surfaceMaterial: 'grass' };
  }
  // 3. Medium Hill (Z = 4): x: 18..21, y: 14..17
  if (x >= 18 && x <= 21 && y >= 14 && y <= 17) {
    return { height: 4, biome: 'autumn_forest', surfaceMaterial: 'grass' };
  }
  // 4. High Plateau (Z = 6): x: 25..28, y: 14..17
  if (x >= 25 && x <= 28 && y >= 14 && y <= 17) {
    return { height: 6, biome: 'mountain_ridge', surfaceMaterial: 'stone' };
  }
  // 5. Dramatic Cliff: Height 8 immediately adjacent to Height 2
  // Top: x: 18..22, y: 5..8 -> Height 8
  // Bottom: x: 18..22, y: 9..11 -> Height 2
  // Drop at boundary y=8 -> y=9 is exactly diffS = 8 - 2 = 6!
  if (x >= 18 && x <= 22 && y >= 5 && y <= 8) {
    return { height: 8, biome: 'mountain_ridge', surfaceMaterial: 'stone' };
  }
  if (x >= 18 && x <= 22 && y >= 9 && y <= 11) {
    return { height: 2, biome: 'lush_meadow', surfaceMaterial: 'grass' };
  }
  // 6. Mountain (Z = 10): x: 26..30, y: 5..8
  if (x >= 26 && x <= 30 && y >= 5 && y <= 8) {
    return { height: 10, biome: 'mountain_ridge', surfaceMaterial: 'stone' };
  }
  // 7. Stepped Terraces (Consecutive 1-level steps Z = 6 -> 5 -> 4 -> 3 -> 2 -> 1)
  if (x >= 4 && x <= 8 && y >= 5 && y <= 10) {
    const h = 11 - y; // y=5 -> 6, y=6 -> 5, y=7 -> 4, y=8 -> 3, y=9 -> 2, y=10 -> 1
    return {
      height: h,
      biome: h >= 5 ? 'mountain_ridge' : 'lush_meadow',
      surfaceMaterial: h >= 5 ? 'stone' : 'grass',
    };
  }
  // Default: Flat ground (Z = 1)
  return { height: 1, biome: 'lush_meadow', surfaceMaterial: 'grass' };
}

export class WorldV2 {
  public seed: string;
  public flatMode: boolean;
  public testHeightsMode = false;
  public streams: SeedStreams;
  public blockMap = new BlockMap();
  public chunks = new Map<string, ChunkData>();
  public structures = new Map<string, StructureRecord>();
  public props = new Map<string, PropRecord>();
  public removedProps = new Set<string>();
  // Asynchronous chunk generation queue (sorted by distance to camera center)
  private pendingGenQueue: Array<{ cx: number; cy: number; key: string; distSq: number }> = [];
  private pendingGenSet = new Set<string>();

  constructor(seed = 'minecraft-rpg-world', flatMode = false, testHeightsMode = false) {
    this.seed = seed;
    this.flatMode = flatMode;
    this.testHeightsMode = testHeightsMode;
    this.streams = createSeedStreams(seed);
  }

  regenerate(seed: string, flatMode: boolean, testHeightsMode?: boolean): void {
    this.seed = seed;
    this.flatMode = flatMode;
    if (testHeightsMode !== undefined) {
      this.testHeightsMode = testHeightsMode;
    }
    this.streams = createSeedStreams(seed);
    this.blockMap.clear();
    this.chunks.clear();
    this.structures.clear();
    this.props.clear();
    this.removedProps.clear();
    this.pendingGenQueue.length = 0;
    this.pendingGenSet.clear();
  }

  public removeProp(propId: string, recordRemoved = true): PropRecord | null {
    const prop = this.props.get(propId);
    if (!prop) return null;
    this.props.delete(propId);
    const cx = Math.floor(prop.x / CHUNK_SIZE);
    const cy = Math.floor(prop.y / CHUNK_SIZE);
    const chunk = this.chunks.get(chunkKey(cx, cy));
    if (chunk) {
      const idx = chunk.props.findIndex((p) => p.id === propId);
      if (idx >= 0) chunk.props.splice(idx, 1);
    }
    if (recordRemoved) {
      this.removedProps.add(propId);
    }
    return prop;
  }

  public getPropsInBounds(minX: number, maxX: number, minY: number, maxY: number): PropRecord[] {
    const result: PropRecord[] = [];
    const cMinX = Math.floor(minX / CHUNK_SIZE);
    const cMaxX = Math.floor(maxX / CHUNK_SIZE);
    const cMinY = Math.floor(minY / CHUNK_SIZE);
    const cMaxY = Math.floor(maxY / CHUNK_SIZE);
    for (let cy = cMinY; cy <= cMaxY; cy++) {
      for (let cx = cMinX; cx <= cMaxX; cx++) {
        const chunk = this.chunks.get(chunkKey(cx, cy));
        if (!chunk) continue;
        for (const prop of chunk.props) {
          if (prop.x >= minX && prop.x <= maxX && prop.y >= minY && prop.y <= maxY) {
            result.push(prop);
          }
        }
      }
    }
    return result;
  }

  ensureChunksAround(centerTileX: number, centerTileY: number, radiusChunks = 2): void {
    const ccx = Math.floor(centerTileX / CHUNK_SIZE);
    const ccy = Math.floor(centerTileY / CHUNK_SIZE);

    for (let dy = -radiusChunks; dy <= radiusChunks; dy++) {
      for (let dx = -radiusChunks; dx <= radiusChunks; dx++) {
        this.getOrCreateChunk(ccx + dx, ccy + dy);
      }
    }
  }

  /**
   * Queues missing chunks around (centerTileX, centerTileY) for asynchronous
   * time-sliced generation so exploration never stalls the render loop.
   */
  requestChunksAround(centerTileX: number, centerTileY: number, radiusChunks = 3): void {
    const ccx = Math.floor(centerTileX / CHUNK_SIZE);
    const ccy = Math.floor(centerTileY / CHUNK_SIZE);

    for (let dy = -radiusChunks; dy <= radiusChunks; dy++) {
      for (let dx = -radiusChunks; dx <= radiusChunks; dx++) {
        const cx = ccx + dx;
        const cy = ccy + dy;
        const key = chunkKey(cx, cy);
        if (this.chunks.has(key) || this.pendingGenSet.has(key)) continue;
        this.pendingGenSet.add(key);
        this.pendingGenQueue.push({ cx, cy, key, distSq: dx * dx + dy * dy });
      }
    }
  }

  /**
   * Generates queued chunks within the given millisecond budget (nearest first).
   * Returns the number of chunks generated during this slice.
   */
  processAsyncGeneration(timeBudgetMs = 4.0): number {
    if (this.pendingGenQueue.length === 0) return 0;
    this.pendingGenQueue.sort((a, b) => a.distSq - b.distSq);

    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let generated = 0;

    while (this.pendingGenQueue.length > 0) {
      const task = this.pendingGenQueue.shift()!;
      this.pendingGenSet.delete(task.key);
      if (this.chunks.has(task.key)) continue;

      this.getOrCreateChunk(task.cx, task.cy);
      // Mark newly generated chunk and its neighbors dirty so cross-chunk faces update
      this.blockMap.markChunkDirty(task.cx, task.cy);
      this.blockMap.markChunkDirty(task.cx - 1, task.cy);
      this.blockMap.markChunkDirty(task.cx + 1, task.cy);
      this.blockMap.markChunkDirty(task.cx, task.cy - 1);
      this.blockMap.markChunkDirty(task.cx, task.cy + 1);
      generated++;

      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
      if (elapsed >= timeBudgetMs) break;
    }

    return generated;
  }

  getPendingChunkCount(): number {
    return this.pendingGenQueue.length;
  }

  peekChunk(cx: number, cy: number): ChunkData | undefined {
    return this.chunks.get(chunkKey(cx, cy));
  }

  /** Non-generating terrain cell lookup for hot render paths. */
  peekTerrainCell(x: number, y: number): TerrainCell | null {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cy = Math.floor(y / CHUNK_SIZE);
    const chunk = this.chunks.get(chunkKey(cx, cy));
    if (!chunk) return null;
    const lx = x - cx * CHUNK_SIZE;
    const ly = y - cy * CHUNK_SIZE;
    return chunk.cells[ly * CHUNK_SIZE + lx] ?? null;
  }

  getOrCreateChunk(cx: number, cy: number): ChunkData {
    const key = chunkKey(cx, cy);
    const existing = this.chunks.get(key);
    if (existing) return existing;

    if (this.testHeightsMode) {
      return this.generateHeightsTestChunk(cx, cy);
    }

    // 1. Terrain + Water hydrology + beaches + seamless slopes with halo
    const cells = generateChunkTerrainWithWater(cx, cy, this.streams, this.flatMode);

    // 3. Volumetric block construction with 3D caves and ore veins
    for (const cell of cells) {
      const h = cell.height;
      for (let z = 0; z < h; z++) {
        // Sample 3D cave noise below surface
        const isCaveLevel = !this.flatMode && z < h - 2 && z >= 2;
        if (isCaveLevel) {
          const caveNoise = fbm3D(
            cell.x * 0.055,
            cell.y * 0.055,
            z * 0.075,
            this.streams.caves,
            3
          );
          if (caveNoise > 0.44) {
            // Air pocket carved by cave system
            continue;
          }
        }

        // Determine geological material layer
        let mat: BlockType = 'stone';
        if (z === h - 1) {
          mat = cell.surfaceMaterial;
        } else if (z >= h - 3) {
          mat =
            cell.biome === 'desert_badlands' || cell.biome === 'beach'
              ? 'sand'
              : cell.biome === 'crystal_grove'
              ? 'stone'
              : 'dirt';
        } else {
          // Deep stone layer: check for clustered ore deposits
          const oreHash = hash3D(cell.x, cell.y, z, this.streams.ores);
          if (z <= 5 && oreHash > 0.965) {
            mat = 'ore_gold';
          } else if (z <= 11 && oreHash > 0.93) {
            mat = 'ore_iron';
          } else if (z <= 16 && oreHash > 0.88) {
            mat = 'ore_coal';
          }
        }

        this.blockMap.batchPlaceBlock(mat, cell.x, cell.y, z, 'terrain');
      }
    }

    // 4. Landmarks, winding paths, bridges, piers, cave mouths, cliff ladders
    const { structures, props: featureProps } = populateChunkFeatures(
      cx,
      cy,
      cells,
      this.blockMap,
      this.streams,
      this.flatMode
    );
    for (const s of structures) {
      this.structures.set(s.id, s);
    }

    // 5. Clustered flora (autumn trees, weeping willows, cacti, amethyst crystals, stumps, logs)
    const floraProps = populateChunkFlora(
      cx,
      cy,
      cells,
      this.blockMap,
      this.streams,
      this.flatMode
    );

    const chunkProps = [...featureProps, ...floraProps].filter((p) => !this.removedProps.has(p.id));
    for (const p of chunkProps) {
      this.props.set(p.id, p);
    }

    // 6. Apply saved player modifications
    this.blockMap.applyPlayerEditsForChunk(cx, cy);

    const chunk: ChunkData = { cx, cy, key, cells, props: chunkProps, dirty: false };
    this.chunks.set(key, chunk);
    return chunk;
  }

  getTerrainCell(x: number, y: number): TerrainCell | null {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cy = Math.floor(y / CHUNK_SIZE);
    let chunk = this.chunks.get(chunkKey(cx, cy));
    if (!chunk) {
      chunk = this.getOrCreateChunk(cx, cy);
    }
    const lx = x - cx * CHUNK_SIZE;
    const ly = y - cy * CHUNK_SIZE;
    return chunk.cells[ly * CHUNK_SIZE + lx] ?? null;
  }

  canTraverse(fromX: number, fromY: number, toX: number, toY: number): TraversalResult {
    const fromCell = this.getTerrainCell(fromX, fromY);
    const toCell = this.getTerrainCell(toX, toY);
    const fromSurf = this.getSurfaceAt(fromX, fromY);
    const toSurf = this.getSurfaceAt(toX, toY);
    const fromZ =
      fromSurf.surfaceZ >= 0
        ? fromSurf.surfaceZ
        : fromCell
          ? fromCell.waterLevel > 0
            ? fromCell.waterLevel
            : fromCell.height
          : 1;
    const toZ =
      toSurf.surfaceZ >= 0
        ? toSurf.surfaceZ
        : toCell
          ? toCell.waterLevel > 0
            ? toCell.waterLevel
            : toCell.height
          : 1;
    const deltaZ = toZ - fromZ;

    // Solid non-walkable obstacle on destination top (walls, closed doors)
    const toTopZ = this.blockMap.getColumnTopZ(toX, toY);
    const toTopBlock = toTopZ >= 0 ? this.blockMap.getBlock(toX, toY, toTopZ) : undefined;
    const toDef = toTopBlock ? BLOCK_DEFS[toTopBlock.type] : undefined;
    if (toDef && !toDef.walkableTop) {
      return { walkable: false, reason: 'cliff_wall', fromZ, toZ, deltaZ };
    }

    // Prevent diagonal corner clipping between two touching fences/walls
    if (fromX !== toX && fromY !== toY) {
      const side1Z = this.blockMap.getColumnTopZ(toX, fromY);
      const side2Z = this.blockMap.getColumnTopZ(fromX, toY);
      const s1b = side1Z >= 0 ? this.blockMap.getBlock(toX, fromY, side1Z) : undefined;
      const s2b = side2Z >= 0 ? this.blockMap.getBlock(fromX, toY, side2Z) : undefined;
      const s1Blocks = s1b && (!BLOCK_DEFS[s1b.type].walkableTop || BLOCK_DEFS[s1b.type].requireJumpToEnter);
      const s2Blocks = s2b && (!BLOCK_DEFS[s2b.type].walkableTop || BLOCK_DEFS[s2b.type].requireJumpToEnter);
      if (s1Blocks && s2Blocks) {
        return { walkable: false, reason: 'cliff_wall', fromZ, toZ, deltaZ };
      }
    }

    // Standable elevated block (fence, gate, table, chest, workbench, roof):
    // Walking from ground requires Jump (Space) to vault on top; walking along connected tops is flat!
    if (toDef && toDef.requireJumpToEnter) {
      const fromTopZ = this.blockMap.getColumnTopZ(fromX, fromY);
      const fromTopBlock = fromTopZ >= 0 ? this.blockMap.getBlock(fromX, fromY, fromTopZ) : undefined;
      const alreadyElevated = Boolean(fromTopBlock && BLOCK_DEFS[fromTopBlock.type].requireJumpToEnter);
      if (alreadyElevated && Math.abs(deltaZ) <= 1.0) {
        return { walkable: true, reason: 'flat', fromZ, toZ, deltaZ };
      }
      if (deltaZ > 0.05) {
        return { walkable: true, reason: 'step_up', fromZ, toZ, deltaZ };
      }
    }

    // Check if cliff ladder / mine ladder / rope or bridge exists to connect levels/water
    const minCheckZ = Math.max(0, Math.floor(Math.min(fromZ, toZ)) - 1);
    const maxCheckZ = Math.ceil(Math.max(fromZ, toZ)) + 1;
    const hasLadder =
      this.hasLadderInColumn(fromX, fromY, minCheckZ, maxCheckZ) ||
      this.hasLadderInColumn(toX, toY, minCheckZ, maxCheckZ);

    if (
      hasLadder ||
      fromSurf.surfaceType === 'bridge' ||
      toSurf.surfaceType === 'bridge' ||
      toSurf.surfaceType === 'pier'
    ) {
      return { walkable: true, reason: 'ladder', fromZ, toZ, deltaZ };
    }

    // Check deep water (cleared once player places bridge/pier/fill above waterLevel)
    if (
      toSurf.hasWater &&
      toCell &&
      toCell.waterType !== 'pond' &&
      toCell.waterType !== 'none'
    ) {
      return { walkable: false, reason: 'deep_water', fromZ, toZ, deltaZ };
    }

    // Check height difference (supports fractional fence/table heights cleanly)
    if (Math.abs(deltaZ) <= 0.15) {
      return { walkable: true, reason: 'flat', fromZ, toZ, deltaZ };
    }
    if (deltaZ > 0.15 && deltaZ <= 1.05) {
      return { walkable: true, reason: 'step_up', fromZ, toZ, deltaZ };
    }
    if (deltaZ < -0.15 && deltaZ >= -1.05) {
      return { walkable: true, reason: 'step_down', fromZ, toZ, deltaZ };
    }

    // Height difference >= 2 or <= -2: Impassable cliff wall
    return { walkable: false, reason: 'cliff_wall', fromZ, toZ, deltaZ };
  }

  hasLadderInColumn(x: number, y: number, minZ: number, maxZ: number): boolean {
    const zs = this.blockMap.getColumnZs(x, y);
    for (const z of zs) {
      if (z < minZ || z > maxZ) continue;
      const b = this.blockMap.getBlock(x, y, z);
      if (b && b.type === 'cliff_ladder') return true;
    }
    return false;
  }

  getSurfaceAt(x: number, y: number): SurfaceQueryResult {
    const cell = this.getTerrainCell(x, y);
    return this.blockMap.getSurfaceAt(x, y, cell?.waterLevel ?? 0);
  }

  placeBlock(
    type: BlockType,
    x: number,
    y: number,
    z: number,
    source: BlockSource = 'player',
    extraOptions?: { allowOverwrite?: boolean; skipSupportCheck?: boolean }
  ): PlaceResult {
    const cell = this.getTerrainCell(x, y);
    return this.blockMap.placeBlock(type, x, y, z, source, {
      waterLevel: cell?.waterLevel ?? 0,
      ...extraOptions,
    });
  }

  removeTopBlock(x: number, y: number, source: BlockSource = 'player'): boolean {
    const topZ = this.blockMap.getColumnTopZ(x, y);
    if (topZ < 0) return false;
    return this.blockMap.removeBlock(x, y, topZ, source);
  }

  private generateHeightsTestChunk(cx: number, cy: number): ChunkData {
    const key = chunkKey(cx, cy);
    const cells: TerrainCell[] = [];

    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const x = cx * CHUNK_SIZE + lx;
        const y = cy * CHUNK_SIZE + ly;

        const data = getTestElevationData(x, y);

        cells.push({
          x,
          y,
          height: data.height,
          baseHeight: data.height,
          temperature: 0.5,
          moisture: 0.5,
          biome: data.biome,
          surfaceMaterial: data.surfaceMaterial,
          slope: 0,
          slopeClass: 'flat',
          flowAccumulation: 0,
          flowDir: null,
          waterType: 'none',
          waterLevel: 0,
          hasPond: false,
          hasPier: false,
        });
      }
    }

    // Compute slope classes using consistent pure function across chunk boundaries
    for (const cell of cells) {
      computeSlopeForCell(cell, (wx, wy) => getTestElevationData(wx, wy).height);
    }

    // Volumetric block columns
    for (const cell of cells) {
      const h = cell.height;
      for (let z = 0; z < h; z++) {
        let mat: BlockType = 'stone';
        if (z === h - 1) {
          mat = cell.surfaceMaterial;
        } else if (z >= h - 3) {
          mat = 'dirt';
        } else {
          mat = 'stone';
        }
        this.blockMap.batchPlaceBlock(mat, cell.x, cell.y, z, 'terrain');
      }
    }

    // Surveyor marker props to verify elevation positioning & depth sorting
    const testProps: PropRecord[] = [];
    const addMarker = (id: string, mx: number, my: number, mz: number) => {
      const mcx = Math.floor(mx / CHUNK_SIZE);
      const mcy = Math.floor(my / CHUNK_SIZE);
      if (mcx === cx && mcy === cy) {
        testProps.push({
          id,
          type: 'marker_post',
          x: mx,
          y: my,
          z: mz,
          spriteId: 'prop_marker_post',
          w: 16,
          h: 24,
          anchorX: 0.5,
          anchorY: 0.9,
          solid: false,
        });
      }
    };

    // Place Stage 1 verification markers across each elevation feature
    addMarker('marker_flat_1', 2, 15, 1);
    addMarker('marker_valley_0', 5, 15, 0);
    addMarker('marker_hill_2', 12, 15, 2);
    addMarker('marker_hill_4', 19, 15, 4);
    addMarker('marker_plateau_6', 26, 15, 6);
    addMarker('marker_cliff_top_8', 20, 6, 8);
    addMarker('marker_cliff_base_2', 20, 10, 2);
    addMarker('marker_mountain_10', 28, 6, 10);
    addMarker('marker_occluded_behind_cliff', 20, 3, 1); // Behind Z=8 cliff to verify occlusion

    // Place wooden stairs on stepped terrace at x: 6, y: 6..9
    if (cx === 0 && cy === 0) {
      this.blockMap.placeBlock('cliff_ladder', 6, 9, 2, 'system');
      this.blockMap.placeBlock('cliff_ladder', 6, 8, 3, 'system');
      this.blockMap.placeBlock('cliff_ladder', 6, 7, 4, 'system');
      this.blockMap.placeBlock('cliff_ladder', 6, 6, 5, 'system');
    }

    for (const p of testProps) {
      this.props.set(p.id, p);
    }

    const chunk: ChunkData = { cx, cy, key, cells, props: testProps, dirty: false };
    this.chunks.set(key, chunk);
    return chunk;
  }
}
