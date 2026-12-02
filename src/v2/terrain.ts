import { getDistanceToNearestRealmVillage } from './realm';
import { domainWarp2D, fbm2D, ridgedFbm2D, SeedStreams } from './rng';
import { BiomeType, BlockType, SlopeClass, TerrainCell } from './types';

export const SEA_LEVEL = 2;

/**
 * Multi-scale procedural elevation field designed to generate dramatic
 * 2.5D tiered plateaus, river gorges, mountain cliffs, and valleys
 * matching the rich reference RPG landscape.
 */
export function sampleElevation(
  x: number,
  y: number,
  streams: SeedStreams,
  flatMode: boolean
): { height: number; isRavine: boolean } {
  if (flatMode) return { height: 3, isRavine: false };

  // Infinite Procedural Terrain everywhere (100% seed-driven)
  const [wx, wy] = domainWarp2D(x, y, streams.warp, 16);

  const continent = fbm2D(wx * 0.007, wy * 0.007, streams.continent, 3);
  const continentBase = continent * 4.0 + 3.5;

  const broad = fbm2D(wx * 0.016, wy * 0.016, streams.terrain, 4);
  const rollingHills = broad * 3.0;

  const mountMaskRaw = fbm2D(wx * 0.012, wy * 0.012, streams.mountain, 3);
  const mountainMask = Math.max(0, Math.min(1, (mountMaskRaw - 0.05) / 0.45));

  const ridged = ridgedFbm2D(wx * 0.03, wy * 0.03, streams.mountain + 777, 4);
  const mountainElevation = Math.pow(ridged, 1.6) * 12.0 * mountainMask;

  const valleyNoise = fbm2D(wx * 0.016, wy * 0.016, streams.valley, 3);
  const valleyCut = Math.max(0, 1.0 - Math.abs(valleyNoise) * 2.2) * 3.5 * (1 - mountainMask * 0.5);

  const ravineNoise = Math.abs(fbm2D(wx * 0.045, wy * 0.045, streams.valley + 999, 3));
  const isRavineRegion = mountainMask > 0.3 && continentBase > 4;
  const isRavine = isRavineRegion && ravineNoise < 0.03;

  let totalElevation = continentBase + rollingHills + mountainElevation - valleyCut;
  if (isRavine) {
    totalElevation = Math.max(SEA_LEVEL + 1, totalElevation - 4.0);
  }

  if (continent < -0.25) {
    totalElevation = Math.min(totalElevation, SEA_LEVEL - 1);
  }

  const clamped = Math.max(1, Math.min(16, totalElevation));
  // Dramatic macro-terracing: wide flat plateaus separated by 2-3 level (56px-84px) 3D cliffs
  let finalHeight = 3;
  if (clamped <= SEA_LEVEL + 0.35) {
    finalHeight = SEA_LEVEL;
  } else if (clamped < 4.6) {
    finalHeight = 3;
  } else if (clamped < 6.8) {
    finalHeight = 5;
  } else if (clamped < 9.4) {
    finalHeight = 8;
  } else if (clamped < 12.2) {
    finalHeight = 11;
  } else {
    finalHeight = 14;
  }

  // Original-game Realm Village continental plateau & organic border blend
  const { village, organicDist } = getDistanceToNearestRealmVillage(x, y, streams.terrain);
  if (organicDist < 26) {
    finalHeight = village.padZ;
  } else if (organicDist < 42) {
    const t = (organicDist - 26) / 16;
    const smoothT = t * t * (3 - 2 * t);
    finalHeight = Math.round((1 - smoothT) * village.padZ + smoothT * Math.max(3, finalHeight));
  }

  return { height: finalHeight, isRavine };
}

export function sampleClimate(
  x: number,
  y: number,
  height: number,
  streams: SeedStreams
): { temperature: number; moisture: number } {
  const [wx, wy] = domainWarp2D(x, y, streams.warp + 50, 12);
  const tempNoise = fbm2D(wx * 0.009, wy * 0.009, streams.temperature, 3);
  const moistNoise = fbm2D(wx * 0.011, wy * 0.011, streams.moisture, 3);

  const elevationCooling = Math.max(0, (height - SEA_LEVEL - 1) * 0.06);
  const temperature = Math.max(0, Math.min(1, tempNoise * 0.5 + 0.5 - elevationCooling));
  const moisture = Math.max(0, Math.min(1, moistNoise * 0.5 + 0.5));
  return { temperature, moisture };
}

export function classifyBiome(
  height: number,
  temperature: number,
  moisture: number,
  isRavine: boolean,
  flatMode: boolean,
  x = 0,
  y = 0
): BiomeType {
  if (flatMode) return 'lush_meadow';
  if (height <= SEA_LEVEL) return 'ocean';

  if (height >= 12 || (height >= 9 && isRavine)) {
    return 'mountain_ridge';
  }

  // Infinite world generation via continuous climate fields everywhere
  if (temperature > 0.68 && moisture < 0.35) return 'desert_badlands';
  if (moisture > 0.65 && temperature > 0.58) return 'swamp_ruins';
  if (moisture > 0.55 && temperature < 0.40) return 'crystal_grove';
  if (temperature < 0.48) return 'autumn_forest';
  return 'lush_meadow';
}

export function surfaceMaterialForBiome(
  biome: BiomeType,
  height: number,
  slopeClass: SlopeClass
): BlockType {
  if (slopeClass === 'cliff') {
    return 'stone';
  }

  switch (biome) {
    case 'ocean':
    case 'beach':
    case 'desert_badlands':
      return 'sand';
    case 'swamp_ruins':
      return 'mud';
    case 'crystal_grove':
      return 'magic_grass';
    case 'farmland_plateau':
      return 'tilled_soil';
    case 'mountain_ridge':
      return 'stone';
    case 'autumn_forest':
    case 'lush_meadow':
    default:
      return 'grass';
  }
}

export function createBaseTerrainCell(
  x: number,
  y: number,
  streams: SeedStreams,
  flatMode: boolean
): TerrainCell {
  const { height, isRavine } = sampleElevation(x, y, streams, flatMode);
  const { temperature, moisture } = sampleClimate(x, y, height, streams);
  const biome = classifyBiome(height, temperature, moisture, isRavine, flatMode, x, y);
  const surfaceMaterial = surfaceMaterialForBiome(biome, height, 'flat');

  const isOcean = !flatMode && height <= SEA_LEVEL;

  return {
    x,
    y,
    height,
    baseHeight: height,
    temperature,
    moisture,
    biome,
    surfaceMaterial,
    slope: 0,
    slopeClass: 'flat',
    flowAccumulation: 0,
    flowDir: null,
    waterType: isOcean ? 'ocean' : 'none',
    waterLevel: isOcean ? SEA_LEVEL : 0,
    hasPond: false,
    hasPier: false,
  };
}

export function computeSlopeForCell(
  cell: TerrainCell,
  getHeight: (x: number, y: number) => number
): void {
  const h = cell.height;
  const n = getHeight(cell.x, cell.y - 1);
  const s = getHeight(cell.x, cell.y + 1);
  const w = getHeight(cell.x - 1, cell.y);
  const e = getHeight(cell.x + 1, cell.y);

  const maxDiff = Math.max(Math.abs(h - n), Math.abs(h - s), Math.abs(h - w), Math.abs(h - e));
  cell.slope = maxDiff;

  if (maxDiff >= 2) {
    cell.slopeClass = 'cliff';
  } else if (maxDiff === 1) {
    cell.slopeClass = 'gentle';
  } else {
    cell.slopeClass = 'flat';
  }
}
