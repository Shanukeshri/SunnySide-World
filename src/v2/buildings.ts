import { BlockMap, CHUNK_SIZE } from './blocks';
import { generateProceduralHouse } from './houses';
import { fbm2D, hash2D, SeedStreams } from './rng';
import { SEA_LEVEL } from './terrain';
import { BlockType, PropRecord, StructureRecord, TerrainCell } from './types';

export interface HouseBlueprint {
  name: string;
  width: number;
  depth: number;
  wallHeight: number;
  foundation: BlockType;
  floor: BlockType;
  wall: BlockType;
  roof: BlockType;
}

const BLUEPRINTS: HouseBlueprint[] = [
  {
    name: 'Timber Cabin',
    width: 5,
    depth: 4,
    wallHeight: 2,
    foundation: 'stone',
    floor: 'wood_floor',
    wall: 'wood_wall',
    roof: 'roof_tile',
  },
  {
    name: 'Stone Manor',
    width: 6,
    depth: 5,
    wallHeight: 2,
    foundation: 'stone',
    floor: 'stone_floor',
    wall: 'stone_wall',
    roof: 'roof_tile',
  },
  {
    name: 'Cozy Cottage',
    width: 4,
    depth: 4,
    wallHeight: 2,
    foundation: 'stone',
    floor: 'wood_floor',
    wall: 'plaster_wall',
    roof: 'roof_tile',
  },
];

/**
 * Generates landmarks, roads, bridges, piers, cave entrances, cliff ladders,
 * and biome-specific features matching the reference pictures.
 */
export function populateChunkFeatures(
  cx: number,
  cy: number,
  cells: TerrainCell[],
  blockMap: BlockMap,
  streams: SeedStreams,
  flatMode: boolean
): { structures: StructureRecord[]; props: PropRecord[] } {
  const structures: StructureRecord[] = [];
  const props: PropRecord[] = [];

  const getCell = (lx: number, ly: number): TerrainCell | null => {
    if (lx < 0 || ly < 0 || lx >= CHUNK_SIZE || ly >= CHUNK_SIZE) return null;
    return cells[ly * CHUNK_SIZE + lx];
  };

  if (flatMode) return { structures, props };

  // 1. Organic Winding Dirt Paths & Bridges
  for (let ly = 0; ly < CHUNK_SIZE; ly++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const cell = cells[ly * CHUNK_SIZE + lx];
      if (!cell) continue;

      const wx = cell.x;
      const wy = cell.y;

      // Natural path line
      const pathNoise = Math.abs(fbm2D(wx * 0.03, wy * 0.03, streams.settlement, 3));
      const isPath = pathNoise < 0.045 && cell.height > SEA_LEVEL;

      if (isPath) {
        if (cell.waterType === 'river' || cell.waterType === 'stream') {
          // Wooden bridge across river
          blockMap.batchPlaceBlock('bridge', wx, wy, cell.waterLevel, 'settlement');
        } else if (cell.waterType === 'none' && cell.slope <= 1) {
          blockMap.removeBlock(wx, wy, cell.height - 1, 'system');
          blockMap.batchPlaceBlock('dirt_path', wx, wy, cell.height - 1, 'settlement');
        }
      }

      // 2. Pier on pond edge
      if (cell.hasPier) {
        blockMap.batchPlaceBlock('pier', wx, wy, cell.waterLevel, 'settlement');
        blockMap.batchPlaceBlock('pier', wx + 1, wy, cell.waterLevel, 'settlement');
      }

      // 3. Cliff Ladder / Steps where terrain steps up
      if (cell.slopeClass === 'cliff' && cell.height >= 5) {
        const ladderChance = hash2D(wx, wy, streams.settlement + 101);
        if (ladderChance > 0.965) {
          blockMap.batchPlaceBlock('cliff_ladder', wx, wy, cell.height - 1, 'settlement');
        }
      }

      // 4. Cave Entrance carved into mountain cliff face
      if (
        cell.biome === 'mountain_ridge' &&
        cell.slopeClass === 'cliff' &&
        cell.height >= 8 &&
        ly < CHUNK_SIZE - 2
      ) {
        const caveChance = hash2D(wx, wy, streams.caves + 202);
        if (caveChance > 0.985) {
          // Place cave mouth
          blockMap.batchPlaceBlock('cave_entrance', wx, wy, cell.height, 'settlement');
          // Trail outside cave
          blockMap.batchPlaceBlock('dirt_path', wx, wy + 1, cell.height - 1, 'settlement');
          blockMap.batchPlaceBlock('dirt_path', wx, wy + 2, cell.height - 1, 'settlement');
        }
      }

      // 5. Stepping stones and lily pads in water
      if (cell.waterType === 'river' || cell.waterType === 'stream' || cell.waterType === 'pond') {
        const waterPropChance = hash2D(wx, wy, streams.variant + 303);
        if (waterPropChance > 0.94) {
          props.push({
            id: `stone_${wx}_${wy}`,
            type: 'river_stone',
            x: wx,
            y: wy,
            z: cell.waterLevel,
            spriteId: 'prop_river_stone',
            w: 18,
            h: 14,
            anchorX: 0.5,
            anchorY: 0.6,
            solid: false,
          });
        } else if (waterPropChance > 0.88) {
          props.push({
            id: `lily_${wx}_${wy}`,
            type: 'lily_pad',
            x: wx,
            y: wy,
            z: cell.waterLevel,
            spriteId: 'prop_lily_pad',
            w: 16,
            h: 14,
            anchorX: 0.5,
            anchorY: 0.5,
            solid: false,
          });
        }
      }
    }
  }

  // 6. Charming wooden post fence yard (matching Reference Image 1)
  const fenceYardChance = hash2D(cx, cy, streams.settlement + 555);
  if (fenceYardChance > 0.85 && (cx !== 0 || cy !== 0)) {
    const originCell = getCell(6, 6);
    if (originCell && originCell.biome === 'lush_meadow' && originCell.waterType === 'none' && originCell.slopeClass === 'flat') {
      const z = originCell.height;
      // 4x4 fence yard
      for (let fdx = 0; fdx < 4; fdx++) {
        for (let fdy = 0; fdy < 4; fdy++) {
          const isBorder = fdx === 0 || fdy === 0 || fdx === 3 || fdy === 3;
          const isGate = fdx === 2 && fdy === 3; // opening at bottom
          if (isBorder && !isGate) {
            props.push({
              id: `fence_${originCell.x + fdx}_${originCell.y + fdy}`,
              type: 'fence',
              x: originCell.x + fdx,
              y: originCell.y + fdy,
              z,
              spriteId: fdy === 0 || fdy === 3 ? 'fence_wood_h' : 'fence_wood_v',
              w: 16,
              h: 16,
              anchorX: 0.5,
              anchorY: 0.5,
              solid: true,
            });
          }
        }
      }
      // Pine tree inside the fence yard
      props.push({
        id: `yard_conifer_${originCell.x + 1}_${originCell.y + 1}`,
        type: 'conifer',
        x: originCell.x + 1,
        y: originCell.y + 1,
        z,
        spriteId: 'conifer_01',
        w: 32,
        h: 38,
        anchorX: 0.5,
        anchorY: 0.9,
        solid: true,
      });
    }
  }

  // 7. Cozy Procedural Village Houses on flat meadow/forest clearings
  const houseChance = hash2D(cx, cy, streams.settlement + 888);
  if (houseChance > 0.72) {
    const anchor = getCell(2, 2);
    if (
      anchor &&
      (anchor.biome === 'lush_meadow' || anchor.biome === 'autumn_forest') &&
      anchor.waterType === 'none' &&
      anchor.height > SEA_LEVEL
    ) {
      const h = anchor.height;
      let isFlatClearing = true;
      for (let dy = 1; dy <= 12 && isFlatClearing; dy++) {
        for (let dx = 1; dx <= 13; dx++) {
          const c = getCell(dx, dy);
          if (!c || c.waterType !== 'none' || c.height !== h) {
            isFlatClearing = false;
            break;
          }
        }
      }
      if (isFlatClearing) {
        const houseSeed = Math.floor(houseChance * 1000000) + cx * 73856093 + cy * 19349663;
        generateProceduralHouse(blockMap, anchor.x, anchor.y, h - 1, houseSeed, {
          setHeight: (wx, wy, newH) => {
            const lx = wx - cx * CHUNK_SIZE;
            const ly = wy - cy * CHUNK_SIZE;
            const c = getCell(lx, ly);
            if (c) c.height = newH;
          },
        });
      }
    }
  }

  // Procedural landmarks only (no hardcoded showcase coordinates)
  return { structures, props };
}

/**
 * Generates clustered flora, autumn trees, swamp ruins, cacti, and crystal clusters
 * matching the reference pictures.
 */
export function populateChunkFlora(
  cx: number,
  cy: number,
  cells: TerrainCell[],
  blockMap: BlockMap,
  streams: SeedStreams,
  flatMode: boolean
): PropRecord[] {
  if (flatMode) return [];

  const props: PropRecord[] = [];
  const greenTrees = ['tree_01', 'tree_02', 'tree_03', 'tree_04'];
  const autumnTrees = ['tree_autumn_orange', 'tree_autumn_red', 'tree_autumn_yellow'];
  const bushes = ['bush_01', 'bush_02', 'bush_03', 'bush_04'];

  for (let ly = 1; ly < CHUNK_SIZE - 1; ly++) {
    for (let lx = 1; lx < CHUNK_SIZE - 1; lx++) {
      const cell = cells[ly * CHUNK_SIZE + lx];
      if (!cell || cell.waterType !== 'none' || cell.height <= SEA_LEVEL) continue;
      if (cell.slope > 1) continue;

      const wx = cell.x;
      const wy = cell.y;

      const topBlock = blockMap.getBlock(wx, wy, cell.height - 1);
      if (!topBlock || (topBlock.type !== 'grass' && topBlock.type !== 'magic_grass' && topBlock.type !== 'sand' && topBlock.type !== 'mud')) continue;
      if (blockMap.getBlock(wx, wy, cell.height)) continue;

      const patchNoise = fbm2D(wx * 0.04, wy * 0.04, streams.forest, 3);
      const clearingNoise = fbm2D(wx * 0.08, wy * 0.08, streams.forest + 777, 2);
      const r = hash2D(wx, wy, streams.variant);

      // --- AUTUMN FOREST BIOME ---
      if (cell.biome === 'autumn_forest') {
        const treeChance = patchNoise > -0.15 && clearingNoise < 0.4 ? 0.12 : 0.015;
        if (r < treeChance) {
          const aIdx = Math.floor(hash2D(wx, wy, streams.variant + 10) * autumnTrees.length);
          props.push({
            id: `tree_${wx}_${wy}`,
            type: 'autumn_tree',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: autumnTrees[aIdx],
            w: 50,
            h: 57,
            anchorX: 0.5,
            anchorY: 0.92,
            solid: true,
          });
        } else if (r < treeChance + 0.035) {
          // Tree stump
          props.push({
            id: `stump_${wx}_${wy}`,
            type: 'stump',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: 'prop_stump',
            w: 24,
            h: 20,
            anchorX: 0.5,
            anchorY: 0.85,
            solid: true,
          });
        } else if (r < treeChance + 0.06) {
          // Fallen log
          props.push({
            id: `log_${wx}_${wy}`,
            type: 'log',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: 'prop_log',
            w: 36,
            h: 18,
            anchorX: 0.5,
            anchorY: 0.85,
            solid: true,
          });
        } else if (r < treeChance + 0.09) {
          // Red mushroom
          props.push({
            id: `mush_${wx}_${wy}`,
            type: 'mushroom',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: 'prop_lily_pad', // small flower or mushroom
            w: 14,
            h: 14,
            anchorX: 0.5,
            anchorY: 0.85,
            solid: false,
          });
        }
      }

      // --- LUSH MEADOW BIOME ---
      else if (cell.biome === 'lush_meadow') {
        const treeChance = patchNoise > 0.4 && clearingNoise < 0.25 ? 0.035 : 0.003;
        if (r < treeChance) {
          const gIdx = Math.floor(hash2D(wx, wy, streams.variant + 10) * greenTrees.length);
          props.push({
            id: `tree_${wx}_${wy}`,
            type: 'tree',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: greenTrees[gIdx],
            w: 50,
            h: 57,
            anchorX: 0.5,
            anchorY: 0.92,
            solid: true,
          });
        } else if (r < treeChance + 0.045) {
          const bIdx = Math.floor(hash2D(wx, wy, streams.variant + 20) * bushes.length);
          props.push({
            id: `bush_${wx}_${wy}`,
            type: 'bush',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: bushes[bIdx],
            w: 46,
            h: 42,
            anchorX: 0.5,
            anchorY: 0.88,
            solid: false,
          });
        }
      }

      // --- SWAMP & ANCIENT RUINS BIOME ---
      else if (cell.biome === 'swamp_ruins') {
        if (r < 0.045) {
          props.push({
            id: `swamp_tree_${wx}_${wy}`,
            type: 'swamp_tree',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: 'tree_swamp',
            w: 50,
            h: 57,
            anchorX: 0.5,
            anchorY: 0.92,
            solid: true,
          });
        } else if (r < 0.08) {
          // Ancient stone ruin pillar
          props.push({
            id: `pillar_${wx}_${wy}`,
            type: 'ruin_pillar',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: 'prop_ruin_pillar',
            w: 18,
            h: 36,
            anchorX: 0.5,
            anchorY: 0.9,
            solid: true,
          });
        } else if (r < 0.11) {
          // Ancient stone ruin steps
          props.push({
            id: `steps_${wx}_${wy}`,
            type: 'ruin_steps',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: 'prop_ruin_steps',
            w: 24,
            h: 24,
            anchorX: 0.5,
            anchorY: 0.85,
            solid: false,
          });
        }
      }

      // --- DESERT BADLANDS BIOME ---
      else if (cell.biome === 'desert_badlands') {
        if (r < 0.04) {
          props.push({
            id: `cactus_${wx}_${wy}`,
            type: 'cactus',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: 'prop_cactus',
            w: 20,
            h: 32,
            anchorX: 0.5,
            anchorY: 0.9,
            solid: true,
          });
        } else if (r < 0.065) {
          props.push({
            id: `skull_${wx}_${wy}`,
            type: 'animal_skull',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: 'prop_skull',
            w: 18,
            h: 14,
            anchorX: 0.5,
            anchorY: 0.85,
            solid: false,
          });
        }
      }

      // --- CRYSTAL GROVE BIOME ---
      else if (cell.biome === 'crystal_grove') {
        if (r < 0.045) {
          props.push({
            id: `tree_purple_${wx}_${wy}`,
            type: 'crystal_tree',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: 'tree_purple',
            w: 50,
            h: 57,
            anchorX: 0.5,
            anchorY: 0.92,
            solid: true,
          });
        } else if (r < 0.09) {
          props.push({
            id: `crystal_${wx}_${wy}`,
            type: 'amethyst_crystal',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: 'prop_amethyst_cluster',
            w: 20,
            h: 24,
            anchorX: 0.5,
            anchorY: 0.85,
            solid: false,
          });
        }
      }

      // --- FARMLAND PLATEAU BIOME ---
      else if (cell.biome === 'farmland_plateau') {
        if (r < 0.55) {
          props.push({
            id: `wheat_${wx}_${wy}`,
            type: 'wheat',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: 'wheat_crop_tile',
            w: 16,
            h: 16,
            anchorX: 0.5,
            anchorY: 0.5,
            solid: false,
          });
        } else if (r < 0.60) {
          props.push({
            id: `totem_${wx}_${wy}`,
            type: 'totem',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: 'prop_totem',
            w: 16,
            h: 36,
            anchorX: 0.5,
            anchorY: 0.9,
            solid: true,
          });
        }
      }

      // --- MOUNTAIN RIDGE BIOME ---
      else if (cell.biome === 'mountain_ridge') {
        if (r < 0.04) {
          const cSprite = r < 0.02 ? 'conifer_01' : 'conifer_02';
          props.push({
            id: `conifer_${wx}_${wy}`,
            type: 'conifer',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: cSprite,
            w: 32,
            h: 38,
            anchorX: 0.5,
            anchorY: 0.92,
            solid: true,
          });
        }
      }
    }
  }

  return props;
}
