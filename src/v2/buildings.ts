import { BlockMap, CHUNK_SIZE } from './blocks';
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

  // Explicit Showcase Landmarks in central chunks matching Reference Image 1:
  if (cx === 0 && cy === 0) {
    // 1. Cave mouth on north cliff face (x=8, y=2)
    props.push({
      id: 'showcase_cave_mouth',
      type: 'cave',
      x: 8,
      y: 2,
      z: 3,
      spriteId: 'cave_entrance_portal',
      w: 36,
      h: 36,
      anchorX: 0.5,
      anchorY: 0.9,
      solid: true,
    });

    // 2. Wooden stairs cut into cliff next to cave (x=13, y=1..2)
    blockMap.batchPlaceBlock('cliff_ladder', 13, 2, 3, 'settlement');
    blockMap.batchPlaceBlock('cliff_ladder', 13, 1, 3, 'settlement');

    // 3. Bridges across central river at y=6 (spanning full channel x=18..23)
    for (let bx = 18; bx <= 23; bx++) {
      blockMap.removeBlock(bx, 6, 2, 'system');
      blockMap.batchPlaceBlock('bridge', bx, 6, 2, 'settlement');
    }

    // 4. Fishing Pier extending into pond from east bank
    props.push({
      id: 'showcase_pond_pier',
      type: 'pier',
      x: 8.5,
      y: 11,
      z: 3,
      spriteId: 'prop_fishing_pier',
      w: 36,
      h: 24,
      anchorX: 0.85,
      anchorY: 0.5,
      solid: true,
    });

    // 5. Wooden fence yard in meadow enclosing conifer tree
    for (let fdx = 0; fdx < 4; fdx++) {
      for (let fdy = 0; fdy < 4; fdy++) {
        const isBorder = fdx === 0 || fdy === 0 || fdx === 3 || fdy === 3;
        const isGate = fdx === 2 && fdy === 3;
        if (isBorder && !isGate) {
          props.push({
            id: `showcase_fence_${11 + fdx}_${10 + fdy}`,
            type: 'fence',
            x: 11 + fdx,
            y: 10 + fdy,
            z: 3,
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
    props.push({
      id: 'showcase_fence_tree',
      type: 'conifer',
      x: 12.5,
      y: 11.5,
      z: 3,
      spriteId: 'conifer_01',
      w: 32,
      h: 38,
      anchorX: 0.5,
      anchorY: 0.9,
      solid: true,
    });

    // 6. Stepping stones in river with circular wake ripples
    const stones = [
      [19.5, 3.5],
      [21, 4.5],
      [19, 8],
      [20, 11],
      [21, 13],
      [19, 15],
    ];
    for (const [sx, sy] of stones) {
      props.push({
        id: `stone_${sx}_${sy}`,
        type: 'river_stone',
        x: sx,
        y: sy,
        z: 2,
        spriteId: 'prop_river_stone',
        w: 22,
        h: 16,
        anchorX: 0.5,
        anchorY: 0.6,
        solid: false,
      });
    }

    // 7. Lily pads in pond and river
    const lilies = [
      [5, 10],
      [6, 12],
      [7, 9],
      [19, 10],
      [20, 14],
    ];
    for (const [lx, ly] of lilies) {
      props.push({
        id: `lily_${lx}_${ly}`,
        type: 'lily_pad',
        x: lx,
        y: ly,
        z: 2,
        spriteId: 'prop_lily_pad',
        w: 18,
        h: 16,
        anchorX: 0.5,
        anchorY: 0.5,
        solid: false,
      });
    }

    // 8. Autumn forest props near cave
    props.push({
      id: 'autumn_log_1',
      type: 'log',
      x: 10,
      y: 1,
      z: 4,
      spriteId: 'prop_log',
      w: 36,
      h: 18,
      anchorX: 0.5,
      anchorY: 0.85,
      solid: true,
    });
    props.push({
      id: 'autumn_mushrooms_1',
      type: 'mushroom',
      x: 11.5,
      y: 2,
      z: 3,
      spriteId: 'prop_mushrooms',
      w: 16,
      h: 16,
      anchorX: 0.5,
      anchorY: 0.85,
      solid: false,
    });
    props.push({
      id: 'autumn_stump_1',
      type: 'stump',
      x: 15,
      y: 1,
      z: 4,
      spriteId: 'prop_stump',
      w: 24,
      h: 20,
      anchorX: 0.5,
      anchorY: 0.85,
      solid: true,
    });

    // 9. Showcase smooth dirt trails connecting features
    const pathPts: Array<[number, number]> = [
      // Cave mouth apron & threshold
      [7, 2], [8, 2],
      [7, 3], [8, 3],
      [7, 4], [8, 4],
      [8, 5], [9, 5],
      // Stairs connection
      [13, 2], [12, 2],
      [12, 3], [11, 3],
      [11, 4], [10, 4],
      [10, 5], [9, 5],
      // Main cross-road to upper river bridge (y=5 and y=6)
      [10, 5], [10, 6],
      [11, 5], [11, 6],
      [12, 5], [12, 6],
      [13, 5], [13, 6],
      [14, 5], [14, 6],
      [15, 5], [15, 6],
      [16, 5], [16, 6],
      [17, 5], [17, 6],
      // Branch down to pond (west bank of yard)
      [8, 6], [9, 6],
      [7, 7], [8, 7],
      [7, 8], [8, 8],
      // Path winding around south of meadow
      [8, 9], [9, 9],
      [9, 10], [10, 10],
      [9, 11], [10, 11],
      [9, 12], [10, 12],
      [9, 13], [10, 13],
      [9, 14], [10, 14],
      [10, 15], [11, 15],
      [12, 15], [13, 15],
      [14, 15], [15, 15],
      [16, 16], [17, 16],
      [18, 17], [18, 18],
      [18, 19], [18, 20],
      // Lead right into the lower bridge at (19, 21)
      [18, 21],
    ];
    for (const [px, py] of pathPts) {
      blockMap.removeBlock(px, py, 2, 'system');
      blockMap.batchPlaceBlock('dirt_path', px, py, 2, 'settlement');
    }
  }

  if (cx === 0 && cy === -1) {
    // Autumn forest trees on high plateau
    props.push({
      id: 'autumn_tree_1',
      type: 'autumn_tree',
      x: 5,
      y: -1,
      z: 5,
      spriteId: 'tree_autumn_orange',
      w: 50,
      h: 57,
      anchorX: 0.5,
      anchorY: 0.92,
      solid: true,
    });
    props.push({
      id: 'autumn_tree_2',
      type: 'autumn_tree',
      x: 9,
      y: -2,
      z: 5,
      spriteId: 'tree_autumn_red',
      w: 50,
      h: 57,
      anchorX: 0.5,
      anchorY: 0.92,
      solid: true,
    });
    props.push({
      id: 'autumn_tree_3',
      type: 'autumn_tree',
      x: 16,
      y: -1,
      z: 5,
      spriteId: 'tree_autumn_yellow',
      w: 50,
      h: 57,
      anchorX: 0.5,
      anchorY: 0.92,
      solid: true,
    });
  }

  if (cx === 0 && cy === 1) {
    // Swamp ruins: ancient stone pillars and stone steps
    props.push({
      id: 'swamp_tree_1',
      type: 'swamp_tree',
      x: 3,
      y: 23,
      z: 3,
      spriteId: 'tree_swamp',
      w: 50,
      h: 57,
      anchorX: 0.5,
      anchorY: 0.92,
      solid: true,
    });
    props.push({
      id: 'swamp_pillar_1',
      type: 'ruin_pillar',
      x: 5,
      y: 24,
      z: 3,
      spriteId: 'prop_ruin_pillar',
      w: 18,
      h: 36,
      anchorX: 0.5,
      anchorY: 0.9,
      solid: true,
    });
    props.push({
      id: 'swamp_pillar_2',
      type: 'ruin_pillar',
      x: 8,
      y: 24,
      z: 3,
      spriteId: 'prop_ruin_pillar',
      w: 18,
      h: 36,
      anchorX: 0.5,
      anchorY: 0.9,
      solid: true,
    });
    props.push({
      id: 'swamp_steps_1',
      type: 'ruin_steps',
      x: 6.5,
      y: 25,
      z: 3,
      spriteId: 'prop_ruin_steps',
      w: 24,
      h: 24,
      anchorX: 0.5,
      anchorY: 0.85,
      solid: false,
    });
  }

  if (cx === 1 && cy === 0) {
    // Upper wooden footbridge across river gorge at y=6 (x=18..23)
    for (let bx = 18; bx <= 23; bx++) {
      blockMap.removeBlock(bx, 6, 2, 'system');
      blockMap.batchPlaceBlock('bridge', bx, 6, 2, 'settlement');
    }

    // Dense golden wheat field across farmland plateau
    for (let wx = 25; wx <= 31; wx++) {
      for (let wy = 1; wy <= 10; wy++) {
        blockMap.batchPlaceBlock('tilled_soil', wx, wy, 5, 'settlement');
      }
    }

    // Carved totem pole on edge of farmland plateau
    props.push({
      id: 'showcase_totem',
      type: 'totem',
      x: 25.5,
      y: 4,
      z: 6,
      spriteId: 'prop_totem',
      w: 16,
      h: 36,
      anchorX: 0.5,
      anchorY: 0.9,
      solid: true,
    });

    // Wooden stairs connecting farmland plateau to river bridge
    blockMap.batchPlaceBlock('cliff_ladder', 24, 6, 4, 'settlement');
    blockMap.batchPlaceBlock('cliff_ladder', 24, 5, 5, 'settlement');

    // Path connecting bridge to farmland stairs
    for (let px = 21; px <= 24; px++) {
      blockMap.batchPlaceBlock('dirt_path', px, 6, 2, 'settlement');
    }
  }

  if (cx === 1 && cy === 1) {
    // South river bridge spanning gorge at y=21
    for (let bx = 19; bx <= 24; bx++) {
      blockMap.removeBlock(bx, 21, 2, 'system');
      blockMap.batchPlaceBlock('bridge', bx, 21, 2, 'settlement');
    }

    // Wooden stairs connecting desert terrace to crystal grove
    blockMap.batchPlaceBlock('cliff_ladder', 28, 20, 3, 'settlement');

    // Desert Badlands props: Saguaro Cacti, Skulls, Stumps
    props.push({
      id: 'desert_cactus_1',
      type: 'cactus',
      x: 23,
      y: 16,
      z: 3,
      spriteId: 'prop_cactus',
      w: 24,
      h: 36,
      anchorX: 0.5,
      anchorY: 0.9,
      solid: true,
    });
    props.push({
      id: 'desert_cactus_2',
      type: 'cactus',
      x: 26,
      y: 15,
      z: 3,
      spriteId: 'prop_cactus',
      w: 24,
      h: 36,
      anchorX: 0.5,
      anchorY: 0.9,
      solid: true,
    });
    props.push({
      id: 'desert_cactus_3',
      type: 'cactus',
      x: 25,
      y: 19,
      z: 3,
      spriteId: 'prop_cactus',
      w: 24,
      h: 36,
      anchorX: 0.5,
      anchorY: 0.9,
      solid: true,
    });
    props.push({
      id: 'desert_skull_1',
      type: 'skull',
      x: 24,
      y: 17.5,
      z: 3,
      spriteId: 'prop_skull',
      w: 20,
      h: 16,
      anchorX: 0.5,
      anchorY: 0.85,
      solid: false,
    });
    props.push({
      id: 'desert_stump_1',
      type: 'stump',
      x: 27,
      y: 18,
      z: 3,
      spriteId: 'prop_stump',
      w: 24,
      h: 20,
      anchorX: 0.5,
      anchorY: 0.85,
      solid: true,
    });

    // Crystal Grove Amethyst Clusters & Purple Crystal Trees
    props.push({
      id: 'crystal_spires_1',
      type: 'amethyst_crystal',
      x: 29.5,
      y: 22,
      z: 4,
      spriteId: 'prop_amethyst_cluster',
      w: 22,
      h: 26,
      anchorX: 0.5,
      anchorY: 0.85,
      solid: false,
    });
    props.push({
      id: 'crystal_spires_2',
      type: 'amethyst_crystal',
      x: 31,
      y: 25,
      z: 4,
      spriteId: 'prop_amethyst_cluster',
      w: 22,
      h: 26,
      anchorX: 0.5,
      anchorY: 0.85,
      solid: false,
    });
    props.push({
      id: 'crystal_tree_1',
      type: 'crystal_tree',
      x: 30,
      y: 19,
      z: 4,
      spriteId: 'tree_purple',
      w: 50,
      h: 57,
      anchorX: 0.5,
      anchorY: 0.92,
      solid: true,
    });
  }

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

      // Keep river gorge channel, waterfall, bridges, cave mouth, and fenced yard clear of random blocking trees
      if (Math.abs(wx - 20) <= 2.5) continue;
      if (wx >= 16 && wx <= 23 && wy <= 3) continue; // Waterfall gorge
      if (wx >= 6 && wx <= 10 && wy <= 3) continue; // Cave mouth threshold
      if (wx >= 11 && wx <= 15 && wy >= 9 && wy <= 14) continue; // Fenced yard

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
