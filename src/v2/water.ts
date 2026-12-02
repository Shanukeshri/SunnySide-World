import { CHUNK_SIZE } from './blocks';
import { getDistanceToNearestRealmVillage } from './realm';
import { hash2D, SeedStreams } from './rng';
import { computeSlopeForCell, createBaseTerrainCell, SEA_LEVEL } from './terrain';
import { TerrainCell } from './types';

const HALO = 10;
const GRID_W = CHUNK_SIZE + HALO * 2;

/**
 * Hydrology pipeline:
 * 1. Central river canyon & waterfall
 * 2. Meadow pond with fishing pier
 * 3. Crystal grove enchanted pool
 * 4. Infinite procedural hydrology (springs, accumulation, carving) beyond center
 */
export function generateChunkTerrainWithWater(
  cx: number,
  cy: number,
  streams: SeedStreams,
  flatMode: boolean
): TerrainCell[] {
  const x0 = cx * CHUNK_SIZE - HALO;
  const y0 = cy * CHUNK_SIZE - HALO;
  const grid: TerrainCell[] = new Array(GRID_W * GRID_W);

  for (let ly = 0; ly < GRID_W; ly++) {
    for (let lx = 0; lx < GRID_W; lx++) {
      grid[ly * GRID_W + lx] = createBaseTerrainCell(
        x0 + lx,
        y0 + ly,
        streams,
        flatMode
      );
    }
  }

  if (!flatMode) {
    smoothTerrainGrid(grid);
    applyHydrology(grid, streams);
    applyLakeCoherencePass(grid);
    applyCoastalBeaches(grid);
  }

  // Compute accurate slopes using the haloed grid (seamless across chunk borders)
  const getGridHeight = (wx: number, wy: number): number => {
    const lx = wx - x0;
    const ly = wy - y0;
    if (lx >= 0 && ly >= 0 && lx < GRID_W && ly < GRID_W) {
      return grid[ly * GRID_W + lx].height;
    }
    return SEA_LEVEL;
  };
  for (let ly = 1; ly < GRID_W - 1; ly++) {
    for (let lx = 1; lx < GRID_W - 1; lx++) {
      computeSlopeForCell(grid[ly * GRID_W + lx], getGridHeight);
    }
  }

  // Extract the inner 16x16 chunk
  const out: TerrainCell[] = new Array(CHUNK_SIZE * CHUNK_SIZE);
  for (let ly = 0; ly < CHUNK_SIZE; ly++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      out[ly * CHUNK_SIZE + lx] = grid[(ly + HALO) * GRID_W + (lx + HALO)];
    }
  }
  return out;
}

function applyHydrology(grid: TerrainCell[], streams: SeedStreams): void {
  const get = (lx: number, ly: number): TerrainCell | null => {
    if (lx < 0 || ly < 0 || lx >= GRID_W || ly >= GRID_W) return null;
    return grid[ly * GRID_W + lx];
  };

  // Procedural drainage & hydrology (100% seed-driven, no hardcoded center overrides)

  // 2. Procedural Hydrology for surrounding world
  for (let ly = 0; ly < GRID_W; ly++) {
    for (let lx = 0; lx < GRID_W; lx++) {
      const cell = grid[ly * GRID_W + lx];
      if (cell.waterType !== 'none') continue;
      if (getDistanceToNearestRealmVillage(cell.x, cell.y, streams.terrain).organicDist < 24) continue;

      cell.flowAccumulation = cell.height > SEA_LEVEL ? 1 : 0;
      if (cell.height >= 7 && cell.moisture > 0.45) {
        const h = hash2D(cell.x, cell.y, streams.water);
        if (h > 0.985) cell.flowAccumulation += 28;
      }
    }
  }

  const dirs: [number, number][] = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];

  for (let ly = 0; ly < GRID_W; ly++) {
    for (let lx = 0; lx < GRID_W; lx++) {
      const cell = grid[ly * GRID_W + lx];
      if (cell.waterType !== 'none') continue;
      if (getDistanceToNearestRealmVillage(cell.x, cell.y, streams.terrain).organicDist < 24) continue;

      let bestDir: [number, number] | null = null;
      let bestHeight = cell.height;

      for (const [dx, dy] of dirs) {
        const nb = get(lx + dx, ly + dy);
        if (!nb) continue;
        if (nb.height < bestHeight) {
          bestHeight = nb.height;
          bestDir = [dx, dy];
        }
      }

      cell.flowDir = bestDir;
    }
  }

  // Accumulate
  const indices = Array.from({ length: grid.length }, (_, i) => i);
  indices.sort((a, b) => grid[b].height - grid[a].height);

  for (const idx of indices) {
    const cell = grid[idx];
    if (!cell.flowDir || cell.waterType === 'ocean') continue;
    const lx = idx % GRID_W;
    const ly = Math.floor(idx / GRID_W);
    const nb = get(lx + cell.flowDir[0], ly + cell.flowDir[1]);
    if (nb) {
      nb.flowAccumulation += cell.flowAccumulation;
    }
  }

  // Carve procedural channels in distant regions
  for (let ly = 0; ly < GRID_W; ly++) {
    for (let lx = 0; lx < GRID_W; lx++) {
      const cell = grid[ly * GRID_W + lx];
      if (cell.waterType !== 'none') continue;
      if (getDistanceToNearestRealmVillage(cell.x, cell.y, streams.terrain).organicDist < 24) continue;

      if (cell.flowAccumulation >= 25) {
        const isRiver = cell.flowAccumulation >= 50;
        cell.waterType = isRiver ? 'river' : 'stream';
        cell.waterLevel = cell.baseHeight;
        cell.height = Math.max(1, cell.baseHeight - 1);
        cell.surfaceMaterial = 'water_bed';
      }
    }
  }
}

/**
 * Removes isolated 1-tile height spikes and pits so plateaus and cliffs
 * form clean, continuous, readable 2.5D terraces across chunk borders.
 */
function smoothTerrainGrid(grid: TerrainCell[]): void {
  const heights = grid.map((c) => c.height);
  for (let ly = 1; ly < GRID_W - 1; ly++) {
    for (let lx = 1; lx < GRID_W - 1; lx++) {
      const idx = ly * GRID_W + lx;
      const h = heights[idx];
      const nbs = [
        heights[(ly - 1) * GRID_W + lx],
        heights[(ly + 1) * GRID_W + lx],
        heights[ly * GRID_W + (lx - 1)],
        heights[ly * GRID_W + (lx + 1)],
      ];
      const sameCount = nbs.filter((nh) => nh === h).length;
      if (sameCount <= 1) {
        nbs.sort((a, b) => a - b);
        const median = nbs[1];
        grid[idx].height = median;
        grid[idx].baseHeight = median;
      }
    }
  }
}

/**
 * Original-game Lake Coherence Pass:
 * Removes isolated 1-tile water puddles (< 3 water neighbors) and fills
 * 1-tile dry land holes surrounded by water (>= 6 water neighbors).
 */
function applyLakeCoherencePass(grid: TerrainCell[]): void {
  const waterMask = grid.map((c) => c.waterLevel > 0);
  for (let ly = 1; ly < GRID_W - 1; ly++) {
    for (let lx = 1; lx < GRID_W - 1; lx++) {
      const idx = ly * GRID_W + lx;
      const cell = grid[idx];
      if (cell.waterType === 'ocean' || cell.waterType === 'waterfall') continue;

      let waterNeighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (waterMask[(ly + dy) * GRID_W + (lx + dx)]) waterNeighbors++;
        }
      }

      if (cell.waterLevel > 0 && waterNeighbors < 3) {
        cell.waterLevel = 0;
        cell.waterType = 'none';
      } else if (cell.waterLevel === 0 && waterNeighbors >= 6) {
        cell.waterLevel = Math.max(SEA_LEVEL, cell.height);
        cell.waterType = 'pond';
      }
    }
  }
}

/**
 * Adds organic sandy beaches along ocean/lake shorelines for smooth
 * land-to-water transitions matching Stardew Valley & Necesse.
 */
function applyCoastalBeaches(grid: TerrainCell[]): void {
  for (let ly = 2; ly < GRID_W - 2; ly++) {
    for (let lx = 2; lx < GRID_W - 2; lx++) {
      const cell = grid[ly * GRID_W + lx];
      if (cell.waterType !== 'none') continue;
      if (cell.height > SEA_LEVEL + 2) continue;

      let nearOceanOrLake = false;
      for (let dy = -2; dy <= 2 && !nearOceanOrLake; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (Math.abs(dx) + Math.abs(dy) > 2) continue;
          const nb = grid[(ly + dy) * GRID_W + (lx + dx)];
          if (nb && (nb.waterType === 'ocean' || nb.waterType === 'lake')) {
            nearOceanOrLake = true;
            break;
          }
        }
      }

      if (nearOceanOrLake && cell.height <= SEA_LEVEL + 1) {
        cell.biome = 'beach';
        cell.surfaceMaterial = 'sand';
      }
    }
  }
}
