import { BlockMap } from './blocks';
import { BlockType } from './types';

export type HouseShapeType = 'rectangle' | 'L_shape' | 'T_shape' | 'stepped';
export type RoomRole = 'living_room' | 'bedroom' | 'kitchen_study' | 'storage_room';

export interface HousePalette {
  name: string;
  floor: BlockType;
  wall: BlockType;
  cornerWall: BlockType;
  roof: BlockType;
}

export const HOUSE_PALETTES: HousePalette[] = [
  { name: 'Timber Cottage', floor: 'wood_floor', wall: 'wood_wall', cornerWall: 'wood_wall', roof: 'roof_tile' },
  { name: 'Stone Manor', floor: 'stone_floor', wall: 'stone_wall', cornerWall: 'stone_wall', roof: 'roof_tile' },
  { name: 'Plaster & Brick Villa', floor: 'wood_floor', wall: 'plaster_wall', cornerWall: 'brick_wall', roof: 'roof_tile' },
  { name: 'Brick & Stone Townhouse', floor: 'stone_floor', wall: 'brick_wall', cornerWall: 'stone_wall', roof: 'roof_tile' },
];

interface RoomRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  role: RoomRole;
}

function seededRand(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a procedural house of random composite shape, random number of rooms (2..5),
 * cohesive architectural material palette, neat edge-hugging furniture placement,
 * and central carpet patches filling the open interior spaces.
 */
export function generateProceduralHouse(
  blockMap: BlockMap,
  originX: number,
  originY: number,
  groundZ: number,
  seed: number,
  options?: {
    shape?: HouseShapeType;
    paletteIndex?: number;
    targetRooms?: number;
    setHeight?: (x: number, y: number, h: number) => void;
  }
): { shape: HouseShapeType; palette: HousePalette; roomCount: number } {
  const rand = seededRand(seed);
  const shapes: HouseShapeType[] = ['rectangle', 'L_shape', 'T_shape', 'stepped'];
  const shape = options?.shape ?? shapes[Math.floor(rand() * shapes.length)];
  const palette =
    options?.paletteIndex !== undefined
      ? HOUSE_PALETTES[options.paletteIndex % HOUSE_PALETTES.length]
      : HOUSE_PALETTES[Math.floor(rand() * HOUSE_PALETTES.length)];

  // 1. Build composite footprint set of (x, y) cells
  const footprint = new Set<string>();
  const addRect = (rx0: number, ry0: number, rw: number, rh: number) => {
    for (let y = ry0; y < ry0 + rh; y++) {
      for (let x = rx0; x < rx0 + rw; x++) {
        footprint.add(`${x},${y}`);
      }
    }
  };

  const wMain = 10 + Math.floor(rand() * 4); // 10..13
  const hMain = 8 + Math.floor(rand() * 4); // 8..11

  if (shape === 'rectangle') {
    addRect(originX, originY, wMain, hMain);
  } else if (shape === 'L_shape') {
    addRect(originX, originY, wMain, hMain);
    addRect(originX + wMain - 1, originY + Math.floor(hMain * 0.35), 5 + Math.floor(rand() * 2), Math.ceil(hMain * 0.65));
  } else if (shape === 'T_shape') {
    addRect(originX, originY, wMain, Math.max(6, Math.floor(hMain * 0.65)));
    const stemW = 6 + Math.floor(rand() * 2);
    const stemX = originX + Math.floor((wMain - stemW) / 2);
    addRect(stemX, originY + Math.floor(hMain * 0.65) - 1, stemW, 5);
  } else {
    // stepped
    addRect(originX, originY, Math.floor(wMain * 0.65), hMain);
    addRect(originX + Math.floor(wMain * 0.5), originY + 2, Math.floor(wMain * 0.6), hMain - 2);
  }

  // Compute bounding box of footprint
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const cells: Array<[number, number]> = [];
  for (const key of footprint) {
    const [x, y] = key.split(',').map(Number);
    cells.push([x, y]);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  const isInside = (x: number, y: number) => footprint.has(`${x},${y}`);
  const isExteriorWall = (x: number, y: number) =>
    isInside(x, y) && (!isInside(x - 1, y) || !isInside(x + 1, y) || !isInside(x, y - 1) || !isInside(x, y + 1));

  // 2. Partition interior into random number of rooms (2..5) via BSP
  const targetRooms = options?.targetRooms ?? (2 + Math.floor(rand() * 4));
  let rects: Array<{ x0: number; y0: number; x1: number; y1: number }> = [
    { x0: minX + 1, y0: minY + 1, x1: maxX - 1, y1: maxY - 1 },
  ];

  const wallGrid = new Set<string>();
  for (const [x, y] of cells) {
    if (isExteriorWall(x, y)) wallGrid.add(`${x},${y}`);
  }

  const doorGrid = new Set<string>();

  for (let iter = 0; iter < 12 && rects.length < targetRooms; iter++) {
    // Pick largest splittable room
    rects.sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0));
    const r = rects[0];
    const rw = r.x1 - r.x0 + 1;
    const rh = r.y1 - r.y0 + 1;
    const canSplitV = rw >= 9;
    const canSplitH = rh >= 9;
    if (!canSplitV && !canSplitH) break;

    const splitV = canSplitV && (!canSplitH || rw >= rh);
    rects.shift();

    if (splitV) {
      const splitX = r.x0 + 4 + Math.floor(rand() * (rw - 8));
      rects.push({ x0: r.x0, y0: r.y0, x1: splitX - 1, y1: r.y1 });
      rects.push({ x0: splitX + 1, y0: r.y0, x1: r.x1, y1: r.y1 });
      // Build vertical partition wall inside footprint & place doorway
      const validYs: number[] = [];
      for (let y = r.y0; y <= r.y1; y++) {
        if (isInside(splitX, y) && !isExteriorWall(splitX, y)) {
          wallGrid.add(`${splitX},${y}`);
          validYs.push(y);
        }
      }
      if (validYs.length > 0) {
        const dy = validYs[Math.floor(validYs.length / 2)];
        wallGrid.delete(`${splitX},${dy}`);
        doorGrid.add(`${splitX},${dy}`);
      }
    } else {
      const splitY = r.y0 + 4 + Math.floor(rand() * (rh - 8));
      rects.push({ x0: r.x0, y0: r.y0, x1: r.x1, y1: splitY - 1 });
      rects.push({ x0: r.x0, y0: splitY + 1, x1: r.x1, y1: r.y1 });
      const validXs: number[] = [];
      for (let x = r.x0; x <= r.x1; x++) {
        if (isInside(x, splitY) && !isExteriorWall(x, splitY)) {
          wallGrid.add(`${x},${splitY}`);
          validXs.push(x);
        }
      }
      if (validXs.length > 0) {
        const dx = validXs[Math.floor(validXs.length / 2)];
        wallGrid.delete(`${dx},${splitY}`);
        doorGrid.add(`${dx},${splitY}`);
      }
    }
  }

  // Assign roles to rooms
  const roles: RoomRole[] = ['living_room', 'bedroom', 'kitchen_study', 'storage_room'];
  const rooms: RoomRect[] = rects.map((r, idx) => ({
    ...r,
    role: roles[idx % roles.length],
  }));

  // Carve main front entrance door on South-most exterior wall
  const southCandidates = cells
    .filter(([x, y]) => isExteriorWall(x, y) && !isInside(x, y + 1) && isInside(x, y - 1) && !wallGrid.has(`${x},${y - 1}`))
    .sort((a, b) => b[1] - a[1]);
  const frontDoor = southCandidates[Math.floor(southCandidates.length / 2)] ?? southCandidates[0];
  if (frontDoor) {
    wallGrid.delete(`${frontDoor[0]},${frontDoor[1]}`);
    doorGrid.add(`${frontDoor[0]},${frontDoor[1]}`);
    // Stone doorstep outside the front entrance
    blockMap.removeBlock(frontDoor[0], frontDoor[1] + 1, groundZ, 'settlement');
    blockMap.placeBlock('cobble_road', frontDoor[0], frontDoor[1] + 1, groundZ, 'settlement');
    options?.setHeight?.(frontDoor[0], frontDoor[1] + 1, groundZ + 1);
  }

  // 3. Place floor & walls on BlockMap
  const windowGrid = new Set<string>();
  for (const [x, y] of cells) {
    const key = `${x},${y}`;
    // Lay floor at groundZ (replacing any existing terrain surface block)
    blockMap.removeBlock(x, y, groundZ, 'settlement');
    blockMap.placeBlock(palette.floor, x, y, groundZ, 'settlement');
    options?.setHeight?.(x, y, groundZ + 1);

    if (doorGrid.has(key)) {
      const isFront = frontDoor && frontDoor[0] === x && frontDoor[1] === y;
      blockMap.placeBlock(isFront ? 'door_closed' : 'door_open', x, y, groundZ + 1, 'settlement');
      options?.setHeight?.(x, y, groundZ + 2);
    } else if (wallGrid.has(key)) {
      const isCorner =
        (!isInside(x - 1, y) && !isInside(x, y - 1)) ||
        (!isInside(x + 1, y) && !isInside(x, y - 1)) ||
        (!isInside(x - 1, y) && !isInside(x, y + 1)) ||
        (!isInside(x + 1, y) && !isInside(x, y + 1));

      // Place well-spaced windows ONLY on straight South-facing exterior walls
      const isSouthExt = isExteriorWall(x, y) && !isInside(x, y + 1) && isInside(x, y - 1) && isInside(x - 1, y) && isInside(x + 1, y);
      const isStraightExt =
        !isCorner &&
        isSouthExt &&
        Math.abs(x - originX) % 4 === 2 &&
        (!frontDoor || Math.abs(x - frontDoor[0]) + Math.abs(y - frontDoor[1]) > 1);

      let wType = isCorner ? palette.cornerWall : palette.wall;
      if (isStraightExt) {
        wType = 'window_wall';
        windowGrid.add(key);
      }
      blockMap.placeBlock(wType, x, y, groundZ + 1, 'settlement');
      options?.setHeight?.(x, y, groundZ + 2);
    }
  }

  // 4. Neat Edge-Hugging Interior Item Placement + Central Carpet Fill
  const occupied = new Set<string>([...wallGrid, ...doorGrid]);
  const reservedClearance = new Set<string>();
  for (const dKey of doorGrid) {
    const [dx, dy] = dKey.split(',').map(Number);
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        reservedClearance.add(`${dx + ox},${dy + oy}`);
      }
    }
  }

  const isWallAt = (x: number, y: number) => wallGrid.has(`${x},${y}`);
  const isFloorFree = (x: number, y: number) =>
    isInside(x, y) && !occupied.has(`${x},${y}`) && !reservedClearance.has(`${x},${y}`);

  const placeItem = (item: BlockType, x: number, y: number) => {
    blockMap.placeBlock(item, x, y, groundZ + 1, 'settlement');
    options?.setHeight?.(x, y, groundZ + 2);
    occupied.add(`${x},${y}`);
  };

  for (const room of rooms) {
    // Collect valid floor tiles inside this room
    const roomFloor: Array<[number, number]> = [];
    for (let y = room.y0; y <= room.y1; y++) {
      for (let x = room.x0; x <= room.x1; x++) {
        if (isInside(x, y) && !wallGrid.has(`${x},${y}`) && !doorGrid.has(`${x},${y}`)) {
          roomFloor.push([x, y]);
        }
      }
    }
    if (roomFloor.length === 0) continue;

    // Wall-adjacent cells (hugging N, W, E, S walls neatly)
    const northEdge = roomFloor.filter(([x, y]) => isFloorFree(x, y) && isWallAt(x, y - 1));
    const sideEdges = roomFloor.filter(
      ([x, y]) => isFloorFree(x, y) && (isWallAt(x - 1, y) || isWallAt(x + 1, y) || isWallAt(x, y + 1))
    );
    const corners = roomFloor.filter(
      ([x, y]) =>
        isFloorFree(x, y) &&
        ((isWallAt(x - 1, y) && isWallAt(x, y - 1)) ||
          (isWallAt(x + 1, y) && isWallAt(x, y - 1)) ||
          (isWallAt(x - 1, y) && isWallAt(x, y + 1)) ||
          (isWallAt(x + 1, y) && isWallAt(x, y + 1)))
    );

    // Place room-specific items along walls/edges
    if (room.role === 'bedroom') {
      if (northEdge.length > 0) {
        const [bx, by] = northEdge[0];
        placeItem('bed', bx, by);
      }
      if (corners.length > 0) {
        const [lx, ly] = corners[corners.length - 1];
        if (isFloorFree(lx, ly)) placeItem('lantern', lx, ly);
      }
      for (const [cx, cy] of sideEdges) {
        if (isFloorFree(cx, cy)) {
          placeItem('chest', cx, cy);
          break;
        }
      }
      for (const [px, py] of northEdge) {
        if (isFloorFree(px, py)) {
          placeItem('bookshelf', px, py);
          break;
        }
      }
    } else if (room.role === 'living_room') {
      if (northEdge.length > 0) {
        const [bx, by] = northEdge[Math.floor(northEdge.length / 2)];
        placeItem('bookshelf', bx, by);
      }
      if (corners.length > 0) {
        const [px, py] = corners[0];
        if (isFloorFree(px, py)) placeItem('potted_plant', px, py);
      }
      for (const [tx, ty] of sideEdges) {
        if (isFloorFree(tx, ty)) {
          placeItem('table', tx, ty);
          if (isFloorFree(tx, ty + 1)) placeItem('chair', tx, ty + 1);
          else if (isFloorFree(tx + 1, ty)) placeItem('chair', tx + 1, ty);
          break;
        }
      }
    } else if (room.role === 'kitchen_study') {
      if (northEdge.length > 0) {
        const [wx, wy] = northEdge[0];
        placeItem('workbench', wx, wy);
      }
      for (const [tx, ty] of northEdge) {
        if (isFloorFree(tx, ty)) {
          placeItem('table', tx, ty);
          break;
        }
      }
      for (const [cx, cy] of sideEdges) {
        if (isFloorFree(cx, cy)) {
          placeItem('chair', cx, cy);
          break;
        }
      }
    } else {
      // storage_room
      let chests = 0;
      for (const [cx, cy] of [...northEdge, ...sideEdges]) {
        if (isFloorFree(cx, cy) && chests < 2) {
          placeItem('chest', cx, cy);
          chests++;
        }
      }
      if (corners.length > 0) {
        const [lx, ly] = corners[0];
        if (isFloorFree(lx, ly)) placeItem('lantern', lx, ly);
      }
    }

    // 5. Fill open interior center space between edge furniture with connected Carpet!
    const centerCandidates = roomFloor.filter(
      ([x, y]) =>
        isFloorFree(x, y) &&
        !isWallAt(x - 1, y) &&
        !isWallAt(x + 1, y) &&
        !isWallAt(x, y - 1) &&
        !isWallAt(x, y + 1)
    );
    for (const [rx, ry] of centerCandidates) {
      // Replace floor tile with carpet flush on the floor tier
      blockMap.removeBlock(rx, ry, groundZ, 'settlement');
      blockMap.placeBlock('carpet', rx, ry, groundZ, 'settlement');
    }
  }

  return { shape, palette, roomCount: rooms.length };
}
