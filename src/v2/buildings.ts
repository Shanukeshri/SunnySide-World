import { BlockMap, CHUNK_SIZE } from './blocks';
import { getDistanceToNearestRealmVillage, isPointOnRealmHighway, PLANNED_REALM_VILLAGES } from './realm';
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

      // 5. Stepping stones and lily pads in water (skip 1x1 puddles & waterfall crests)
      if (cell.waterType === 'river' || cell.waterType === 'stream' || cell.waterType === 'pond') {
        const sCell = getCell(wx, wy + 1);
        const nCell = getCell(wx, wy - 1);
        const wCell = getCell(wx - 1, wy);
        const eCell = getCell(wx + 1, wy);
        const waterNeighbors =
          (sCell && sCell.waterLevel > 0 ? 1 : 0) +
          (nCell && nCell.waterLevel > 0 ? 1 : 0) +
          (wCell && wCell.waterLevel > 0 ? 1 : 0) +
          (eCell && eCell.waterLevel > 0 ? 1 : 0);
        const isWaterfallCrest = sCell && sCell.waterType === 'waterfall';
        const waterPropChance = hash2D(wx, wy, streams.variant + 303);
        if (waterNeighbors >= 2 && !isWaterfallCrest && waterPropChance > 0.94) {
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

  // 6. Charming wooden post fence yard (only in open meadow chunks without villages)
  const fenceYardChance = hash2D(cx, cy, streams.settlement + 555);
  const fyAnchor = getCell(7, 7);
  const fyDistRealm = fyAnchor
    ? getDistanceToNearestRealmVillage(fyAnchor.x, fyAnchor.y, streams.terrain).organicDist
    : 999;
  const fyHouseChance = hash2D(cx, cy, streams.settlement + 888);
  if (fenceYardChance > 0.85 && (cx !== 0 || cy !== 0) && fyDistRealm > 48 && fyHouseChance <= 0.54) {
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
      // Asset-pack tree inside the fence yard
      props.push({
        id: `yard_conifer_${originCell.x + 1}_${originCell.y + 1}`,
        type: 'conifer',
        x: originCell.x + 1,
        y: originCell.y + 1,
        z,
        spriteId: 'conifer_01',
        w: 62,
        h: 66,
        anchorX: 0.5,
        anchorY: 0.90,
        solid: true,
      });
    }
  }

  // 6b. Original-Game Inter-Village Highways & Wooden Bridges over Water
  for (let ly = 0; ly < CHUNK_SIZE; ly++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const cell = getCell(lx, ly);
      if (!cell) continue;
      if (isPointOnRealmHighway(cell.x, cell.y, streams.terrain)) {
        if (cell.waterLevel > 0) {
          blockMap.batchPlaceBlock('bridge', cell.x, cell.y, cell.waterLevel, 'settlement');
        } else {
          blockMap.removeBlock(cell.x, cell.y, cell.height - 1, 'system');
          blockMap.batchPlaceBlock('dirt_path', cell.x, cell.y, cell.height - 1, 'settlement');
        }
      }
    }
  }

  // 6c. 4 Planned Realm Villages (Oakvale, Riverwood, Sunhaven, Pinecrest) — Exact Original-Game Architecture in 3D
  const chunkMinX = cx * CHUNK_SIZE;
  const chunkMaxX = chunkMinX + CHUNK_SIZE - 1;
  const chunkMinY = cy * CHUNK_SIZE;
  const chunkMaxY = chunkMinY + CHUNK_SIZE - 1;

  for (const rv of PLANNED_REALM_VILLAGES) {
    if (
      chunkMaxX < rv.centerX - rv.halfW ||
      chunkMinX > rv.centerX + rv.halfW ||
      chunkMaxY < rv.centerY - rv.halfH ||
      chunkMinY > rv.centerY + rv.halfH
    ) {
      continue;
    }

    const inChunk = (wx: number, wy: number): TerrainCell | null => {
      if (wx < chunkMinX || wx > chunkMaxX || wy < chunkMinY || wy > chunkMaxY) return null;
      return getCell(wx - chunkMinX, wy - chunkMinY);
    };
    const stampRoadTile = (wx: number, wy: number, mat: 'dirt_path' | 'cobble_road') => {
      const c = inChunk(wx, wy);
      if (!c || c.waterLevel > 0) return;
      blockMap.removeBlock(wx, wy, c.height - 1, 'system');
      blockMap.batchPlaceBlock(mat, wx, wy, c.height - 1, 'settlement');
    };
    const stampProp = (p: Omit<PropRecord, 'z'>) => {
      const c = inChunk(Math.round(p.x), Math.round(p.y));
      if (!c || c.waterLevel > 0) return;
      props.push({ ...p, z: c.height });
    };

    // Sub-Phase 1: Main East-West (3-wide) & North-South (2-wide) Village Roads + 6x5 Cobble Plaza
    for (let dx = -16; dx <= 16; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        stampRoadTile(rv.centerX + dx, rv.centerY + dy, 'dirt_path');
      }
    }
    for (let dy = -12; dy <= 12; dy++) {
      stampRoadTile(rv.centerX, rv.centerY + dy, 'dirt_path');
      stampRoadTile(rv.centerX + 1, rv.centerY + dy, 'dirt_path');
    }
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 3; dx++) {
        stampRoadTile(rv.centerX + dx, rv.centerY + dy, 'cobble_road');
      }
    }

    // Sub-Phase 2: 5 Realm Houses (North of Main Road & South-East Quarter)
    const realmHouses = [
      { dx: -12, dy: -6, sprite: `house_${String(((rv.id * 3 + 1) % 16) + 1).padStart(2, '0')}` },
      { dx: -4, dy: -6, sprite: `house_${String(((rv.id * 3 + 5) % 16) + 1).padStart(2, '0')}` },
      { dx: 6, dy: -6, sprite: `house_${String(((rv.id * 3 + 9) % 16) + 1).padStart(2, '0')}` },
      { dx: 13, dy: -6, sprite: `house_${String(((rv.id * 3 + 13) % 16) + 1).padStart(2, '0')}` },
      { dx: 11, dy: 6, sprite: `house_${String(((rv.id * 3 + 2) % 16) + 1).padStart(2, '0')}` },
    ];
    for (const rh of realmHouses) {
      const hx = rv.centerX + rh.dx;
      const hy = rv.centerY + rh.dy;
      stampProp({
        id: `rv_house_${rv.id}_${hx}_${hy}`,
        type: 'house',
        x: hx,
        y: hy,
        spriteId: rh.sprite,
        w: 100,
        h: 76,
        anchorX: 0.5,
        anchorY: 0.85,
        solid: true,
      });
      stampRoadTile(hx, hy + 1, 'cobble_road');
      stampRoadTile(hx, hy + 2, 'dirt_path');
      stampRoadTile(hx, hy + 3, 'dirt_path');
      stampRoadTile(hx, hy + 4, 'dirt_path');
    }

    // Sub-Phase 3: Village Infrastructure (Knight Statue Plaza, Wells, Smithy, Windmill, Campfire)
    stampProp({
      id: `rv_statue_${rv.id}`,
      type: 'statue',
      x: rv.centerX + 0.5,
      y: rv.centerY - 0.5,
      spriteId: 'sunnyside_statue',
      w: 38,
      h: 55,
      anchorX: 0.5,
      anchorY: 0.85,
      solid: true,
    });
    stampProp({
      id: `rv_well_${rv.id}`,
      type: 'well',
      x: rv.centerX - 8,
      y: rv.centerY - 3,
      spriteId: 'sunnyside_well_roofed',
      w: 35,
      h: 50,
      anchorX: 0.5,
      anchorY: 0.85,
      solid: true,
    });
    stampProp({
      id: `rv_campfire_${rv.id}`,
      type: 'campfire',
      x: rv.centerX + 3,
      y: rv.centerY + 2,
      spriteId: 'sunnyside_campfire',
      w: 23,
      h: 20,
      anchorX: 0.5,
      anchorY: 0.85,
      solid: true,
    });
    // Smithy corner
    stampProp({
      id: `rv_forge_${rv.id}`,
      type: 'smithy',
      x: rv.centerX + 9,
      y: rv.centerY - 3,
      spriteId: 'sunnyside_forge',
      w: 19,
      h: 32,
      anchorX: 0.5,
      anchorY: 0.85,
      solid: true,
    });
    stampProp({
      id: `rv_anvil_${rv.id}`,
      type: 'smithy',
      x: rv.centerX + 10,
      y: rv.centerY - 2,
      spriteId: 'sunnyside_anvil',
      w: 22,
      h: 14,
      anchorX: 0.5,
      anchorY: 0.85,
      solid: true,
    });
    stampProp({
      id: `rv_trough_${rv.id}`,
      type: 'smithy',
      x: rv.centerX + 8,
      y: rv.centerY - 2,
      spriteId: 'sunnyside_trough',
      w: 32,
      h: 16,
      anchorX: 0.5,
      anchorY: 0.85,
      solid: true,
    });
    stampProp({
      id: `rv_windmill_${rv.id}`,
      type: 'windmill',
      x: rv.centerX - 15,
      y: rv.centerY - 10,
      spriteId: 'deco_windmill',
      w: 76,
      h: 76,
      anchorX: 0.5,
      anchorY: 0.82,
      solid: true,
    });

    // Sub-Phase 4 & 5: Two Large Randomly Shaped Fenced Farmland Plots + Crops + Harvest Crates
    const isNearRealmStructure = (tx: number, ty: number): boolean => {
      for (const rh of realmHouses) {
        const hx = rv.centerX + rh.dx;
        const hy = rv.centerY + rh.dy;
        if (Math.abs(tx - hx) <= 3.6 && ty >= hy - 3.6 && ty <= hy + 1.5) return true;
      }
      // Keep clear of central N-S & E-W main roads and plaza
      if (Math.abs(tx - rv.centerX) <= 1 || Math.abs(ty - rv.centerY) <= 1) return true;
      if (Math.abs(tx - (rv.centerX + 0.5)) <= 3 && Math.abs(ty - rv.centerY) <= 2.5) return true;
      // Keep clear of smithy, well, campfire, windmill
      if (Math.hypot(tx - (rv.centerX - 8), ty - (rv.centerY - 3)) < 2.2) return true;
      if (Math.hypot(tx - (rv.centerX + 3), ty - (rv.centerY + 2)) < 2.0) return true;
      if (Math.hypot(tx - (rv.centerX + 9), ty - (rv.centerY - 2.5)) < 2.5) return true;
      if (Math.hypot(tx - (rv.centerX - 15), ty - (rv.centerY - 10)) < 3.0) return true;
      return false;
    };

    const farmCenters = [
      { ox: -10, oy: 7 },
      { ox: 10, oy: 13 },
    ];
    farmCenters.forEach((fcPos, fpIdx) => {
      const baseSeed = streams.variant + rv.id * 97 + fpIdx * 53;
      const lobes = Array.from({ length: 4 }, (_, li) => ({
        dx: Math.round((hash2D(li, 1, baseSeed) - 0.5) * 7),
        dy: Math.round((hash2D(li, 2, baseSeed) - 0.5) * 5),
        rx: 2.5 + hash2D(li, 3, baseSeed) * 3.0,
        ry: 2.0 + hash2D(li, 4, baseSeed) * 2.5,
      }));
      const farmTiles = new Set<string>();
      const minX = rv.centerX + fcPos.ox - 7;
      const maxX = rv.centerX + fcPos.ox + 7;
      const minY = rv.centerY + fcPos.oy - 5;
      const maxY = rv.centerY + fcPos.oy + 5;

      for (let fy = minY; fy <= maxY; fy++) {
        for (let fx = minX; fx <= maxX; fx++) {
          if (isNearRealmStructure(fx, fy)) continue;
          const lx = fx - (rv.centerX + fcPos.ox);
          const ly = fy - (rv.centerY + fcPos.oy);
          const inLobe = lobes.some((lb) => Math.abs(lx - lb.dx) <= lb.rx && Math.abs(ly - lb.dy) <= lb.ry);
          if (!inLobe) continue;
          const cellAt = inChunk(fx, fy);
          if (!cellAt || cellAt.waterLevel > 0) continue;
          farmTiles.add(`${fx},${fy}`);
          blockMap.removeBlock(fx, fy, cellAt.height - 1, 'system');
          const rCrop = hash2D(fx, fy, baseSeed + 999);
          blockMap.batchPlaceBlock(rCrop < 0.14 ? 'tilled_soil' : 'wheat_crop', fx, fy, cellAt.height - 1, 'settlement');
        }
      }

      // Organic perimeter fence on adjacent border tiles (with gate openings on north edge)
      const fencePlaced = new Set<string>();
      for (const key of farmTiles) {
        const [fx, fy] = key.split(',').map(Number);
        const dirs: Array<[number, number, 'fence_wood_h' | 'fence_wood_v']> = [
          [0, -1, 'fence_wood_h'],
          [0, 1, 'fence_wood_h'],
          [-1, 0, 'fence_wood_v'],
          [1, 0, 'fence_wood_v'],
        ];
        for (const [ddx, ddy, fSprite] of dirs) {
          const bx = fx + ddx;
          const by = fy + ddy;
          const bKey = `${bx},${by}`;
          if (farmTiles.has(bKey) || fencePlaced.has(bKey) || isNearRealmStructure(bx, by)) continue;
          // Leave a 2-tile gate near center-north
          if (ddy === -1 && Math.abs(bx - (rv.centerX + fcPos.ox)) <= 1) continue;
          const bc = inChunk(bx, by);
          if (!bc || bc.waterLevel > 0) continue;
          fencePlaced.add(bKey);
          stampProp({
            id: `rv_f_${rv.id}_${fpIdx}_${bx}_${by}`,
            type: 'fence',
            x: bx,
            y: by,
            spriteId: fSprite,
            w: 16,
            h: 16,
            anchorX: 0.5,
            anchorY: 0.5,
            solid: true,
          });
        }
      }
      // Harvest crates beside farm gate (only if clear of buildings)
      const cxCrate = rv.centerX + fcPos.ox + 2;
      const cyCrate = rv.centerY + fcPos.oy - 4;
      if (!isNearRealmStructure(cxCrate, cyCrate) && !farmTiles.has(`${cxCrate},${cyCrate}`)) {
        stampProp({
          id: `rv_crate_${rv.id}_${fpIdx}`,
          type: 'crate',
          x: cxCrate,
          y: cyCrate,
          spriteId: 'sunnyside_crate_stack',
          w: 22,
          h: 34,
          anchorX: 0.5,
          anchorY: 0.85,
          solid: true,
        });
      }
    });
  }

  // 7. Wilderness Biome Outpost Villages (outside the 4 planned Realm Villages)
  const anchorCheck = getCell(7, 7);
  const distFromRealm = anchorCheck
    ? getDistanceToNearestRealmVillage(anchorCheck.x, anchorCheck.y, streams.terrain).organicDist
    : 999;
  const houseChance = hash2D(cx, cy, streams.settlement + 888);
  if (distFromRealm > 48 && houseChance > 0.54) {
    const anchor = getCell(7, 7);
    if (anchor && anchor.waterType === 'none' && anchor.height > SEA_LEVEL) {
      const h = anchor.height;
      let isBuildable = true;
      for (let dy = -4; dy <= 5 && isBuildable; dy++) {
        for (let dx = -5; dx <= 5; dx++) {
          const c = getCell(7 + dx, 7 + dy);
          if (!c || c.waterType !== 'none' || Math.abs(c.height - h) > 1) {
            isBuildable = false;
            break;
          }
        }
      }
      if (isBuildable) {
        const placeRoad = (rx: number, ry: number, mat: 'dirt_path' | 'cobble_road') => {
          const c = getCell(rx - cx * CHUNK_SIZE, ry - cy * CHUNK_SIZE);
          if (!c || c.waterType !== 'none' || Math.abs(c.height - h) > 1) return;
          blockMap.removeBlock(rx, ry, c.height - 1, 'system');
          blockMap.batchPlaceBlock(mat, rx, ry, c.height - 1, 'settlement');
        };

        // A. 2-tile-wide connecting East-West & North-South roads reaching chunk borders
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          placeRoad(cx * CHUNK_SIZE + lx, anchor.y, 'dirt_path');
          placeRoad(cx * CHUNK_SIZE + lx, anchor.y + 1, 'dirt_path');
        }
        for (let ly = 0; ly < CHUNK_SIZE; ly++) {
          placeRoad(anchor.x, cy * CHUNK_SIZE + ly, 'dirt_path');
          placeRoad(anchor.x + 1, cy * CHUNK_SIZE + ly, 'dirt_path');
        }

        // B. Central Cobble Town Plaza
        for (let dy = -1; dy <= 2; dy++) {
          for (let dx = -1; dx <= 2; dx++) {
            placeRoad(anchor.x + dx, anchor.y + dy, 'cobble_road');
          }
        }

        // Plaza Centerpiece: Knight Statue or Roofed Well + Campfire & Barrels
        const useStatue = hash2D(cx, cy, streams.variant + 404) > 0.45;
        props.push({
          id: `plaza_center_${anchor.x}_${anchor.y}`,
          type: useStatue ? 'statue' : 'well',
          x: anchor.x + 0.5,
          y: anchor.y + 0.5,
          z: h,
          spriteId: useStatue ? 'sunnyside_statue' : 'sunnyside_well_roofed',
          w: 36,
          h: 52,
          anchorX: 0.5,
          anchorY: 0.85,
          solid: true,
        });
        props.push({
          id: `plaza_barrel_${anchor.x + 2}_${anchor.y}`,
          type: 'barrel',
          x: anchor.x + 2,
          y: anchor.y - 1,
          z: getCell(9, 6)?.height ?? h,
          spriteId: 'sunnyside_barrel_1',
          w: 16,
          h: 14,
          anchorX: 0.5,
          anchorY: 0.85,
          solid: true,
        });

        // C. Biome-suited houses (3 houses per settlement)
        const pickBiomeHouse = (idx: number): string => {
          const r = Math.floor(houseChance * 100) + idx * 3;
          let num = (r % 16) + 1;
          if (anchor.biome === 'crystal_grove') num = 13 + (r % 4);
          else if (anchor.biome === 'mountain_ridge' || anchor.biome === 'farmland_plateau') num = 5 + (r % 4);
          else if (anchor.biome === 'lush_meadow' || anchor.biome === 'autumn_forest') {
            num = (r % 2 === 0 ? 1 : 9) + (r % 4);
          }
          return `house_${String(num).padStart(2, '0')}`;
        };

        const houseSpots = [
          { dx: -4, dy: -3 },
          { dx: 4, dy: -3 },
          { dx: 4, dy: 5 },
        ];
        houseSpots.forEach((spot, idx) => {
          const hx = anchor.x + spot.dx;
          const hy = anchor.y + spot.dy;
          const hc = getCell(7 + spot.dx, 7 + spot.dy);
          const hz = hc ? hc.height : h;
          props.push({
            id: `cottage_${hx}_${hy}`,
            type: 'house',
            x: hx,
            y: hy,
            z: hz,
            spriteId: pickBiomeHouse(idx),
            w: 100,
            h: 76,
            anchorX: 0.5,
            anchorY: 0.85,
            solid: true,
          });
          placeRoad(hx, hy + 1, 'cobble_road');
          placeRoad(hx, hy + 2, 'dirt_path');
        });

        // D. Blacksmith / Smithy Yard (beside NE house)
        const smithX = anchor.x + 2;
        const smithY = anchor.y - 2;
        const smithZ = getCell(9, 5)?.height ?? h;
        props.push(
          {
            id: `forge_${smithX}_${smithY}`,
            type: 'smithy',
            x: smithX,
            y: smithY - 1,
            z: smithZ,
            spriteId: 'sunnyside_forge',
            w: 19,
            h: 32,
            anchorX: 0.5,
            anchorY: 0.85,
            solid: true,
          },
          {
            id: `anvil_${smithX}_${smithY}`,
            type: 'smithy',
            x: smithX + 1,
            y: smithY,
            z: smithZ,
            spriteId: 'sunnyside_anvil',
            w: 20,
            h: 14,
            anchorX: 0.5,
            anchorY: 0.85,
            solid: true,
          },
          {
            id: `trough_${smithX}_${smithY}`,
            type: 'smithy',
            x: smithX - 1,
            y: smithY,
            z: smithZ,
            spriteId: 'sunnyside_trough',
            w: 30,
            h: 15,
            anchorX: 0.5,
            anchorY: 0.85,
            solid: true,
          },
        );

        // E. Larger Randomly Shaped Fenced Farmland Plot + Harvest Crates + Windmill
        const isNearOutpostBuilding = (tx: number, ty: number): boolean => {
          for (const spot of houseSpots) {
            const hx = anchor.x + spot.dx;
            const hy = anchor.y + spot.dy;
            if (Math.abs(tx - hx) <= 3.6 && ty >= hy - 3.6 && ty <= hy + 1.5) return true;
          }
          // Keep clear of central road & plaza & smithy
          if (Math.abs(tx - anchor.x) <= 1 && Math.abs(ty - anchor.y) <= 5) return true;
          if (Math.abs(ty - anchor.y) <= 1 && Math.abs(tx - anchor.x) <= 5) return true;
          if (Math.hypot(tx - smithX, ty - smithY) < 2.5) return true;
          return false;
        };

        const farmCenterX = anchor.x - 5;
        const farmCenterY = anchor.y + 5;
        const fSeed = streams.variant + cx * 37 + cy * 71;
        const lobes = Array.from({ length: 4 }, (_, li) => ({
          dx: Math.round((hash2D(li, 11, fSeed) - 0.5) * 6),
          dy: Math.round((hash2D(li, 12, fSeed) - 0.5) * 4),
          rx: 2.2 + hash2D(li, 13, fSeed) * 2.5,
          ry: 1.8 + hash2D(li, 14, fSeed) * 2.2,
        }));
        const farmTiles = new Set<string>();
        for (let fdy = -4; fdy <= 4; fdy++) {
          for (let fdx = -6; fdx <= 5; fdx++) {
            const inLobe = lobes.some((lb) => Math.abs(fdx - lb.dx) <= lb.rx && Math.abs(fdy - lb.dy) <= lb.ry);
            if (!inLobe) continue;
            const fx = farmCenterX + fdx;
            const fy = farmCenterY + fdy;
            if (isNearOutpostBuilding(fx, fy)) continue;
            const fc = getCell(fx - cx * CHUNK_SIZE, fy - cy * CHUNK_SIZE);
            if (!fc || fc.waterType !== 'none') continue;
            farmTiles.add(`${fx},${fy}`);
            blockMap.removeBlock(fx, fy, fc.height - 1, 'system');
            const rCrop = hash2D(fx, fy, fSeed + 999);
            blockMap.batchPlaceBlock(rCrop < 0.14 ? 'tilled_soil' : 'wheat_crop', fx, fy, fc.height - 1, 'settlement');
          }
        }
        const fencePlaced = new Set<string>();
        for (const key of farmTiles) {
          const [fx, fy] = key.split(',').map(Number);
          const dirs: Array<[number, number, 'fence_wood_h' | 'fence_wood_v']> = [
            [0, -1, 'fence_wood_h'],
            [0, 1, 'fence_wood_h'],
            [-1, 0, 'fence_wood_v'],
            [1, 0, 'fence_wood_v'],
          ];
          for (const [ddx, ddy, fSprite] of dirs) {
            const bx = fx + ddx;
            const by = fy + ddy;
            const bKey = `${bx},${by}`;
            if (farmTiles.has(bKey) || fencePlaced.has(bKey) || isNearOutpostBuilding(bx, by)) continue;
            if (ddy === -1 && Math.abs(bx - farmCenterX) <= 1) continue;
            const bc = getCell(bx - cx * CHUNK_SIZE, by - cy * CHUNK_SIZE);
            if (!bc || bc.waterType !== 'none') continue;
            fencePlaced.add(bKey);
            props.push({
              id: `ffence_${bx}_${by}`,
              type: 'fence',
              x: bx,
              y: by,
              z: bc.height,
              spriteId: fSprite,
              w: 16,
              h: 16,
              anchorX: 0.5,
              anchorY: 0.5,
              solid: true,
            });
          }
        }
        // Harvest crates beside farm gate (only if clear of buildings/crops)
        if (!isNearOutpostBuilding(farmCenterX + 2, farmCenterY - 3) && !farmTiles.has(`${farmCenterX + 2},${farmCenterY - 3}`)) {
          props.push(
            {
              id: `crates_${farmCenterX + 2}_${farmCenterY - 3}`,
              type: 'crate',
              x: farmCenterX + 2,
              y: farmCenterY - 3,
              z: h,
              spriteId: 'sunnyside_crate_stack',
              w: 22,
              h: 34,
              anchorX: 0.5,
              anchorY: 0.85,
              solid: true,
            },
          );
        }

        // F. Animated Windmill or Berry Bushes + Graveyard nook
        if (hash2D(cx, cy, streams.variant + 505) > 0.35) {
          props.push({
            id: `windmill_${anchor.x - 5}_${anchor.y - 3}`,
            type: 'windmill',
            x: anchor.x - 1,
            y: anchor.y - 4,
            z: getCell(6, 3)?.height ?? h,
            spriteId: 'deco_windmill',
            w: 76,
            h: 76,
            anchorX: 0.5,
            anchorY: 0.82,
            solid: true,
          });
        }
        props.push(
          {
            id: `vbush1_${anchor.x - 2}_${anchor.y + 2}`,
            type: 'bush',
            x: anchor.x - 2,
            y: anchor.y + 1,
            z: h,
            spriteId: 'sunnyside_bush_berry',
            w: 24,
            h: 21,
            anchorX: 0.5,
            anchorY: 0.85,
            solid: false,
          },
          {
            id: `vbush2_${anchor.x + 2}_${anchor.y + 3}`,
            type: 'bush',
            x: anchor.x + 2,
            y: anchor.y + 3,
            z: h,
            spriteId: 'sunnyside_bush_orange',
            w: 24,
            h: 21,
            anchorX: 0.5,
            anchorY: 0.85,
            solid: false,
          },
        );
        if (anchor.biome === 'autumn_forest' || anchor.biome === 'swamp_ruins' || anchor.biome === 'crystal_grove') {
          props.push(
            {
              id: `grave1_${anchor.x + 2}_${anchor.y + 5}`,
              type: 'grave',
              x: anchor.x + 2,
              y: anchor.y + 5,
              z: h,
              spriteId: 'sunnyside_grave_1',
              w: 15,
              h: 12,
              anchorX: 0.5,
              anchorY: 0.85,
              solid: true,
            },
            {
              id: `grave2_${anchor.x + 3}_${anchor.y + 5}`,
              type: 'grave',
              x: anchor.x + 3,
              y: anchor.y + 5,
              z: h,
              spriteId: 'sunnyside_grave_2',
              w: 13,
              h: 12,
              anchorX: 0.5,
              anchorY: 0.85,
              solid: true,
            },
          );
        }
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
  const bushes = ['bush_01', 'bush_02', 'bush_03'];

  const pushAssetTree = (wx: number, wy: number, z: number, preferConifer = false) => {
    const pick = hash2D(wx, wy, streams.variant + 10);
    const usePine = preferConifer ? pick < 0.72 : pick < 0.35;
    const sizeScale = 1.9 + hash2D(wx, wy, streams.variant + 77) * 0.35; // 1.9x - 2.25x taller lush trees
    props.push({
      id: `tree_${wx}_${wy}`,
      type: usePine ? 'conifer' : 'tree',
      x: wx,
      y: wy,
      z,
      spriteId: usePine ? 'conifer_02' : 'conifer_01',
      w: Math.round((usePine ? 28 : 32) * sizeScale),
      h: Math.round((usePine ? 43 : 34) * sizeScale),
      anchorX: 0.5,
      anchorY: 0.90,
      solid: true,
    });
  };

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
          pushAssetTree(wx, wy, cell.height, false);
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
            spriteId: 'sunnyside_mush_red',
            w: 12,
            h: 12,
            anchorX: 0.5,
            anchorY: 0.85,
            solid: false,
          });
        }
      }

      // --- LUSH MEADOW BIOME ---
      else if (cell.biome === 'lush_meadow') {
        const treeChance = patchNoise > 0.35 && clearingNoise < 0.25 ? 0.045 : 0.008;
        if (r < treeChance) {
          pushAssetTree(wx, wy, cell.height, false);
        } else if (r < treeChance + 0.022) {
          const bIdx = Math.floor(hash2D(wx, wy, streams.variant + 20) * bushes.length);
          props.push({
            id: `bush_${wx}_${wy}`,
            type: 'bush',
            x: wx,
            y: wy,
            z: cell.height,
            spriteId: bushes[bIdx],
            w: 26,
            h: 24,
            anchorX: 0.5,
            anchorY: 0.88,
            solid: false,
          });
        }
      }

      // --- SWAMP & ANCIENT RUINS BIOME ---
      else if (cell.biome === 'swamp_ruins') {
        if (r < 0.045) {
          pushAssetTree(wx, wy, cell.height, true);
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
          pushAssetTree(wx, wy, cell.height, false);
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
          pushAssetTree(wx, wy, cell.height, true);
        }
      }
    }
  }

  // Final guard: never place fences, crates, trees, or bushes on top of any house footprint (same-chunk or cross-chunk)
  const knownHouses: Array<{ x: number; y: number }> = props
    .filter((p) => p.type === 'house')
    .map((p) => ({ x: p.x, y: p.y }));
  const realmHouseOffsets = [
    { dx: -12, dy: -6 },
    { dx: -4, dy: -6 },
    { dx: 6, dy: -6 },
    { dx: 13, dy: -6 },
    { dx: 11, dy: 6 },
  ];
  for (const rv of PLANNED_REALM_VILLAGES) {
    for (const off of realmHouseOffsets) {
      knownHouses.push({ x: rv.centerX + off.dx, y: rv.centerY + off.dy });
    }
  }
  const cleanProps = props.filter((p) => {
    if (p.type === 'house' || p.type === 'statue' || p.type === 'well' || p.type === 'smithy' || p.type === 'windmill' || p.type === 'campfire') {
      return true;
    }
    for (const h of knownHouses) {
      if (Math.abs(p.x - h.x) <= 3.6 && p.y >= h.y - 3.6 && p.y <= h.y + 1.5) {
        return false;
      }
    }
    return true;
  });

  return cleanProps;
}
