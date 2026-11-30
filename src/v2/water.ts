import { CHUNK_SIZE } from './blocks';
import { hash2D, SeedStreams } from './rng';
import { createBaseTerrainCell, SEA_LEVEL } from './terrain';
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
    applyHydrology(grid, streams);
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

  // 1. Showcase Central Hydrology (River Gorge, Waterfall, Pond, Crystal Pool)
  for (let ly = 0; ly < GRID_W; ly++) {
    for (let lx = 0; lx < GRID_W; lx++) {
      const cell = grid[ly * GRID_W + lx];
      const x = cell.x;
      const y = cell.y;

      // A. Central River Gorge
      if (x >= -20 && x <= 50 && y >= -25 && y <= 45) {
        const riverCenter = 20 + Math.sin(y * 0.12) * 2.5;
        const distToRiver = Math.abs(x - riverCenter);

        if (distToRiver <= 1.8) {
          const isWaterfall = y >= 0 && y <= 1;
          cell.waterType = isWaterfall ? 'waterfall' : 'river';
          cell.waterLevel = y < 0 ? 5 : 3;
          cell.height = y < 0 ? 4 : 2;
          cell.surfaceMaterial = 'water_bed';
          cell.flowAccumulation = 100;
          cell.flowDir = [0, 1];
          continue;
        }

        // B. Meadow Pond with Fishing Pier
        const pondDx = x - 6;
        const pondDy = y - 11;
        const pondDist = Math.sqrt(pondDx * pondDx + pondDy * pondDy);
        if (pondDist <= 3.2) {
          cell.waterType = 'pond';
          cell.waterLevel = 3;
          cell.height = 2;
          cell.surfaceMaterial = 'water_bed';
          cell.hasPond = true;
          if (pondDx >= 1 && pondDx <= 2 && Math.abs(pondDy) <= 0.6) {
            cell.hasPier = true;
          }
          continue;
        }

        // C. Crystal Grove Enchanted Pool
        const crystalDx = x - 36;
        const crystalDy = y - 23;
        const crystalDist = Math.sqrt(crystalDx * crystalDx + crystalDy * crystalDy);
        if (crystalDist <= 3.2) {
          cell.waterType = 'magic_pool';
          cell.waterLevel = 3;
          cell.height = 2;
          cell.surfaceMaterial = 'water_bed';
          continue;
        }
      }
    }
  }

  // 2. Procedural Hydrology for surrounding world
  for (let ly = 0; ly < GRID_W; ly++) {
    for (let lx = 0; lx < GRID_W; lx++) {
      const cell = grid[ly * GRID_W + lx];
      if (cell.waterType !== 'none') continue;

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
