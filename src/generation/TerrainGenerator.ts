/**
 * TerrainGenerator.ts - Converts heightmap & biome data into vertical columns of Placed3DBlock.
 * Provides unified terrain block generation so terrain, structures, and player blocks share
 * the same coordinate system and block definitions.
 */

import { BlockMaterial, Placed3DBlock } from "../game/GameTypes";
import { BiomeType } from "./BiomeGenerator";

export interface TerrainColumnOptions {
  x: number;
  y: number;
  elevation: number;
  biome: BiomeType;
  isRoad?: boolean;
  isFarm?: boolean;
}

const MATERIAL_MAX_HEALTH: Record<BlockMaterial, number> = {
  block_grass: 30,
  block_dirt: 25,
  block_farmland: 25,
  block_sand: 20,
  block_stone: 60,
  block_stone_slab: 50,
  block_path: 35,
  block_wood: 40,
  block_log: 45,
  block_brick: 70,
  block_plaster: 35,
  block_glass: 15,
  block_iron: 100,
  block_gold: 90,
  block_mossy_stone: 60,
  block_sandstone: 50,
  block_test: 30,
};

export function createBlock(
  x: number,
  y: number,
  z: number,
  material: BlockMaterial,
  isNatural = true,
  idPrefix = "nat"
): Placed3DBlock {
  const maxHealth = MATERIAL_MAX_HEALTH[material] ?? 40;
  return {
    id: `${idPrefix}_${x}_${y}_${z}`,
    material,
    x,
    y,
    z,
    health: maxHealth,
    maxHealth,
    isNatural,
  };
}

export class TerrainGenerator {
  /**
   * Generates a vertical column of blocks from z=0 up to `elevation - 1` (or z=0..elevation).
   * For example, elevation 4 produces:
   *   z=3: grass (or sand/stone)
   *   z=2: dirt
   *   z=1: dirt
   *   z=0: stone
   * Elevation 0 (ocean/water bed) produces a stone/sand bed at z=0.
   */
  public generateColumn(opts: TerrainColumnOptions): Placed3DBlock[] {
    const { x, y, elevation, biome, isRoad, isFarm } = opts;
    const blocks: Placed3DBlock[] = [];

    if (elevation <= 0) {
      const bedMat: BlockMaterial = biome === "ocean" ? "block_sand" : "block_stone";
      blocks.push(createBlock(x, y, 0, bedMat, true, "terrain"));
      return blocks;
    }

    const topZ = Math.max(0, elevation - 1);
    for (let z = 0; z <= topZ; z++) {
      let material: BlockMaterial = "block_stone";
      if (z === topZ) {
        if (isRoad) {
          material = "block_path";
        } else if (isFarm) {
          material = "block_farmland";
        } else if (biome === "desert" || biome === "beach") {
          material = "block_sand";
        } else if (biome === "mountain" && elevation >= 4) {
          material = "block_stone";
        } else {
          material = "block_grass";
        }
      } else if (z >= topZ - 2) {
        material = biome === "desert" || biome === "beach" ? "block_sandstone" : "block_dirt";
      } else {
        material = "block_stone";
      }

      blocks.push(createBlock(x, y, z, material, true, "terrain"));
    }

    return blocks;
  }
}
