import { BlockType } from './types';

export const VOXEL_CHUNK_SIZE = 16;
export const VOXEL_MAX_HEIGHT = 38; // covers Z = 0..37 (player placement uses 0..36)
export const VOXEL_AIR_ID = 0;

/**
 * Deterministic numeric ID table for compact typed-array storage.
 * ID 0 is reserved for Air (empty).
 * Keeps world storage completely independent from rendering.
 */
export const BLOCK_TYPE_LIST: readonly BlockType[] = [
  'grass',
  'dirt',
  'stone',
  'sand',
  'snow',
  'mud',
  'water_bed',
  'cobble_road',
  'dirt_path',
  'bridge',
  'pier',
  'wood_floor',
  'stone_floor',
  'wood_wall',
  'stone_wall',
  'plaster_wall',
  'brick_wall',
  'window_wall',
  'door_closed',
  'door_open',
  'roof_tile',
  'fence',
  'fence_gate_closed',
  'fence_gate_open',
  'cliff_ladder',
  'cave_entrance',
  'tilled_soil',
  'wheat_crop',
  'magic_grass',
  'ore_coal',
  'ore_iron',
  'ore_gold',
  'bed',
  'carpet',
  'table',
  'chair',
  'bookshelf',
  'chest',
  'workbench',
  'furnace',
  'campfire',
  'torch',
  'anvil',
  'signpost',
  'potted_plant',
  'lantern',
];

const TYPE_TO_ID = new Map<BlockType, number>();
for (let i = 0; i < BLOCK_TYPE_LIST.length; i++) {
  TYPE_TO_ID.set(BLOCK_TYPE_LIST[i], i + 1);
}

export function blockTypeToId(type: BlockType): number {
  return TYPE_TO_ID.get(type) ?? VOXEL_AIR_ID;
}

export function idToBlockType(id: number): BlockType | null {
  if (id <= 0 || id > BLOCK_TYPE_LIST.length) return null;
  return BLOCK_TYPE_LIST[id - 1];
}

export function localVoxelIndex(lx: number, ly: number, z: number): number {
  return (z * VOXEL_CHUNK_SIZE + ly) * VOXEL_CHUNK_SIZE + lx;
}

export function localColumnIndex(lx: number, ly: number): number {
  return ly * VOXEL_CHUNK_SIZE + lx;
}

/**
 * Compact 3D chunk storage backed by TypedArrays.
 * 16 x 16 x 38 = 9,728 bytes for block type IDs + 9,728 bytes for opaque flags.
 * Completely independent from rendering geometry or mesh objects.
 */
export class VoxelChunkData {
  public readonly cx: number;
  public readonly cy: number;
  public readonly typeIds: Uint8Array;
  public readonly opaqueFlags: Uint8Array;
  public readonly sourceFlags: Uint8Array; // 0=terrain, 1=settlement, 2=player, 3=system
  public readonly topZCache: Int8Array;    // -1 means empty column
  public solidCount = 0;
  public minZ = VOXEL_MAX_HEIGHT;
  public maxZ = -1;

  constructor(cx: number, cy: number) {
    this.cx = cx;
    this.cy = cy;
    const total = VOXEL_CHUNK_SIZE * VOXEL_CHUNK_SIZE * VOXEL_MAX_HEIGHT;
    this.typeIds = new Uint8Array(total);
    this.opaqueFlags = new Uint8Array(total);
    this.sourceFlags = new Uint8Array(total);
    this.topZCache = new Int8Array(VOXEL_CHUNK_SIZE * VOXEL_CHUNK_SIZE);
    this.topZCache.fill(-1);
  }

  getTypeId(lx: number, ly: number, z: number): number {
    if (z < 0 || z >= VOXEL_MAX_HEIGHT) return VOXEL_AIR_ID;
    return this.typeIds[localVoxelIndex(lx, ly, z)];
  }

  isOpaque(lx: number, ly: number, z: number): boolean {
    if (z < 0 || z >= VOXEL_MAX_HEIGHT) return false;
    return this.opaqueFlags[localVoxelIndex(lx, ly, z)] === 1;
  }

  getSourceFlag(lx: number, ly: number, z: number): number {
    if (z < 0 || z >= VOXEL_MAX_HEIGHT) return 0;
    return this.sourceFlags[localVoxelIndex(lx, ly, z)];
  }

  getTopZ(lx: number, ly: number): number {
    return this.topZCache[localColumnIndex(lx, ly)];
  }

  set(
    lx: number,
    ly: number,
    z: number,
    typeId: number,
    opaque: boolean,
    sourceFlag: number,
  ): void {
    if (z < 0 || z >= VOXEL_MAX_HEIGHT) return;
    const idx = localVoxelIndex(lx, ly, z);
    const prev = this.typeIds[idx];
    this.typeIds[idx] = typeId;
    this.opaqueFlags[idx] = opaque ? 1 : 0;
    this.sourceFlags[idx] = sourceFlag;

    const colIdx = localColumnIndex(lx, ly);
    if (prev === VOXEL_AIR_ID && typeId !== VOXEL_AIR_ID) {
      this.solidCount++;
      if (z > this.topZCache[colIdx]) this.topZCache[colIdx] = z;
      if (z < this.minZ) this.minZ = z;
      if (z > this.maxZ) this.maxZ = z;
    } else if (prev !== VOXEL_AIR_ID && typeId === VOXEL_AIR_ID) {
      this.solidCount--;
      if (z === this.topZCache[colIdx]) {
        let nz = z - 1;
        while (nz >= 0 && this.typeIds[localVoxelIndex(lx, ly, nz)] === VOXEL_AIR_ID) {
          nz--;
        }
        this.topZCache[colIdx] = nz;
      }
      if (this.solidCount === 0) {
        this.minZ = VOXEL_MAX_HEIGHT;
        this.maxZ = -1;
      }
    }
  }

  clear(): void {
    this.typeIds.fill(0);
    this.opaqueFlags.fill(0);
    this.sourceFlags.fill(0);
    this.topZCache.fill(-1);
    this.solidCount = 0;
    this.minZ = VOXEL_MAX_HEIGHT;
    this.maxZ = -1;
  }
}

export function sourceToFlag(source: 'terrain' | 'settlement' | 'player' | 'system'): number {
  switch (source) {
    case 'terrain': return 0;
    case 'settlement': return 1;
    case 'player': return 2;
    case 'system': return 3;
  }
}
