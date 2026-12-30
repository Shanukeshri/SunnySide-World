import { hash3D } from './rng';
import {
  BlockDef,
  BlockRecord,
  BlockSource,
  BlockType,
  SurfaceQueryResult,
} from './types';
import {
  blockTypeToId,
  sourceToFlag,
  VOXEL_AIR_ID,
  VOXEL_MAX_HEIGHT,
  VoxelChunkData,
} from './voxelChunk';

export const CHUNK_SIZE = 16;

export const BLOCK_DEFS: Record<BlockType, BlockDef> = {
  grass: {
    type: 'grass',
    name: 'Grass',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'grass_textured_01',
    sideSpriteId: 'cliff_face_center',
    topColorFallback: '#5da64a',
    sideColorFallback: '#6f4e37',
    sideDarkColorFallback: '#543927',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  dirt: {
    type: 'dirt',
    name: 'Dirt',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'dirt_tile_01',
    sideSpriteId: 'dirt_tile_01',
    topColorFallback: '#7b583d',
    sideColorFallback: '#6b4b33',
    sideDarkColorFallback: '#513725',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  stone: {
    type: 'stone',
    name: 'Stone',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'stone_tile_01',
    sideSpriteId: 'stone_tile_01',
    topColorFallback: '#8d959d',
    sideColorFallback: '#6c737b',
    sideDarkColorFallback: '#4f555c',
    placeableByPlayer: true,
    canPlaceInWater: true,
  },
  sand: {
    type: 'sand',
    name: 'Sand',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'sand_tile_01',
    sideSpriteId: 'sand_tile_01',
    topColorFallback: '#dfca8a',
    sideColorFallback: '#c7b06d',
    sideDarkColorFallback: '#a89151',
    placeableByPlayer: true,
    canPlaceInWater: true,
  },
  snow: {
    type: 'snow',
    name: 'Snow',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'snow_grass',
    sideSpriteId: 'snow_cliff',
    topColorFallback: '#eef5fb',
    sideColorFallback: '#c7d8e8',
    sideDarkColorFallback: '#9fb6cc',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  mud: {
    type: 'mud',
    name: 'Mud',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'dirt_tile_01',
    sideSpriteId: 'dirt_tile_01',
    topColorFallback: '#584b3c',
    sideColorFallback: '#463a2e',
    sideDarkColorFallback: '#342b21',
    placeableByPlayer: false,
    canPlaceInWater: true,
  },
  water_bed: {
    type: 'water_bed',
    name: 'Riverbed',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'dirt_tile_01',
    sideSpriteId: 'dirt_tile_01',
    topColorFallback: '#6f6c5a',
    sideColorFallback: '#575445',
    sideDarkColorFallback: '#403e32',
    placeableByPlayer: false,
    canPlaceInWater: true,
  },
  cobble_road: {
    type: 'cobble_road',
    name: 'Cobble Road',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'cobble_c',
    sideSpriteId: 'cobble_c',
    topColorFallback: '#9aa0a6',
    sideColorFallback: '#767c82',
    sideDarkColorFallback: '#595e63',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  bridge: {
    type: 'bridge',
    name: 'Wood Bridge',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'bridge_wood_h',
    sideSpriteId: 'bridge_wood_h',
    topColorFallback: '#a67449',
    sideColorFallback: '#7d5431',
    sideDarkColorFallback: '#5c3c21',
    placeableByPlayer: true,
    canPlaceInWater: true,
  },
  wood_floor: {
    type: 'wood_floor',
    name: 'Wood Floor',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'wood_wall_texture',
    sideSpriteId: 'wood_wall_texture',
    topColorFallback: '#b58352',
    sideColorFallback: '#8c6138',
    sideDarkColorFallback: '#694626',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  stone_floor: {
    type: 'stone_floor',
    name: 'Stone Floor',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'stone_tile_01',
    sideSpriteId: 'stone_tile_01',
    topColorFallback: '#8d959d',
    sideColorFallback: '#6c737b',
    sideDarkColorFallback: '#4f555c',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  wood_wall: {
    type: 'wood_wall',
    name: 'Wood Wall',
    solid: true,
    supportsAbove: true,
    walkableTop: false,
    transparent: false,
    topSpriteId: 'wood_wall_texture',
    sideSpriteId: 'wood_wall_texture',
    topColorFallback: '#9e6d40',
    sideColorFallback: '#825731',
    sideDarkColorFallback: '#613e20',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  stone_wall: {
    type: 'stone_wall',
    name: 'Stone Wall',
    solid: true,
    supportsAbove: true,
    walkableTop: false,
    transparent: false,
    topSpriteId: 'stone_tile_01',
    sideSpriteId: 'stone_tile_01',
    topColorFallback: '#8d959d',
    sideColorFallback: '#6c737b',
    sideDarkColorFallback: '#4f555c',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  plaster_wall: {
    type: 'plaster_wall',
    name: 'Plaster Wall',
    solid: true,
    supportsAbove: true,
    walkableTop: false,
    transparent: false,
    topSpriteId: 'wood_wall_texture',
    sideSpriteId: 'wood_wall_texture',
    topColorFallback: '#e8e0cf',
    sideColorFallback: '#d9ceb8',
    sideDarkColorFallback: '#b8ac95',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  brick_wall: {
    type: 'brick_wall',
    name: 'Brick Wall',
    solid: true,
    supportsAbove: true,
    walkableTop: false,
    transparent: false,
    topSpriteId: 'stone_tile_01',
    sideSpriteId: 'stone_tile_01',
    topColorFallback: '#a85143',
    sideColorFallback: '#8f4135',
    sideDarkColorFallback: '#6b2e25',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  window_wall: {
    type: 'window_wall',
    name: 'Window',
    solid: true,
    supportsAbove: true,
    walkableTop: false,
    transparent: false,
    topSpriteId: 'wood_wall_texture',
    sideSpriteId: 'wood_wall_texture',
    topColorFallback: '#d9ceb8',
    sideColorFallback: '#72a8c9',
    sideDarkColorFallback: '#52829e',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  door_closed: {
    type: 'door_closed',
    name: 'Door',
    solid: true,
    supportsAbove: true,
    walkableTop: false,
    transparent: false,
    topSpriteId: 'wood_wall_texture',
    sideSpriteId: 'wood_wall_texture',
    topColorFallback: '#7a4d28',
    sideColorFallback: '#693f1e',
    sideDarkColorFallback: '#4a2b13',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  door_open: {
    type: 'door_open',
    name: 'Open Door',
    solid: false,
    supportsAbove: true,
    walkableTop: true,
    transparent: true,
    topSpriteId: 'wood_wall_texture',
    sideSpriteId: 'wood_wall_texture',
    topColorFallback: '#7a4d28',
    sideColorFallback: '#693f1e',
    sideDarkColorFallback: '#4a2b13',
    placeableByPlayer: false,
    canPlaceInWater: false,
  },
  roof_tile: {
    type: 'roof_tile',
    name: 'Roof Tile',
    solid: true,
    supportsAbove: false,
    walkableTop: true,
    requireJumpToEnter: true,
    transparent: false,
    topSpriteId: 'roof_terracotta',
    sideSpriteId: 'roof_terracotta',
    topColorFallback: '#b55442',
    sideColorFallback: '#913e30',
    sideDarkColorFallback: '#6e2c21',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  fence: {
    type: 'fence',
    name: 'Fence',
    solid: true,
    supportsAbove: false,
    walkableTop: true,
    topHeightOffset: 0.72,
    requireJumpToEnter: true,
    transparent: true,
    topSpriteId: 'fence_wood_h',
    sideSpriteId: 'fence_wood_h',
    topColorFallback: '#9c6e44',
    sideColorFallback: '#7d5431',
    sideDarkColorFallback: '#5c3c21',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  fence_gate_closed: {
    type: 'fence_gate_closed',
    name: 'Fence Gate',
    solid: true,
    supportsAbove: false,
    walkableTop: true,
    topHeightOffset: 0.72,
    requireJumpToEnter: true,
    transparent: true,
    topSpriteId: 'fence_wood_h',
    sideSpriteId: 'fence_wood_h',
    topColorFallback: '#b37a46',
    sideColorFallback: '#8a592d',
    sideDarkColorFallback: '#613c1c',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  fence_gate_open: {
    type: 'fence_gate_open',
    name: 'Open Gate',
    solid: false,
    supportsAbove: false,
    walkableTop: true,
    transparent: true,
    topSpriteId: 'fence_wood_h',
    sideSpriteId: 'fence_wood_h',
    topColorFallback: '#b37a46',
    sideColorFallback: '#8a592d',
    sideDarkColorFallback: '#613c1c',
    placeableByPlayer: false,
    canPlaceInWater: false,
  },
  dirt_path: {
    type: 'dirt_path',
    name: 'Dirt Path',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'dirt_path_center',
    sideSpriteId: 'dirt_tile_01',
    topColorFallback: '#9e734a',
    sideColorFallback: '#755132',
    sideDarkColorFallback: '#593d25',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  pier: {
    type: 'pier',
    name: 'Wooden Pier',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'pier_wood',
    sideSpriteId: 'pier_wood',
    topColorFallback: '#854d0e',
    sideColorFallback: '#633807',
    sideDarkColorFallback: '#422403',
    placeableByPlayer: true,
    canPlaceInWater: true,
  },
  cliff_ladder: {
    type: 'cliff_ladder',
    name: 'Mine Ladder',
    solid: false,
    supportsAbove: true,
    walkableTop: true,
    transparent: true,
    topSpriteId: 'cliff_ladder',
    sideSpriteId: 'cliff_ladder',
    topColorFallback: '#a16207',
    sideColorFallback: '#78350f',
    sideDarkColorFallback: '#451a03',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  cave_entrance: {
    type: 'cave_entrance',
    name: 'Cave Entrance',
    solid: false,
    supportsAbove: true,
    walkableTop: true,
    transparent: true,
    topSpriteId: 'cave_entrance_portal',
    sideSpriteId: 'cave_entrance_portal',
    topColorFallback: '#1c1917',
    sideColorFallback: '#0c0a09',
    sideDarkColorFallback: '#000000',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  tilled_soil: {
    type: 'tilled_soil',
    name: 'Tilled Soil',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'dirt_tile_01',
    sideSpriteId: 'dirt_tile_01',
    topColorFallback: '#5b3a1e',
    sideColorFallback: '#442b16',
    sideDarkColorFallback: '#2e1c0d',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  wheat_crop: {
    type: 'wheat_crop',
    name: 'Golden Wheat',
    solid: false,
    supportsAbove: false,
    walkableTop: true,
    transparent: true,
    topSpriteId: 'wheat_crop_tile',
    sideSpriteId: 'wheat_crop_tile',
    topColorFallback: '#eab308',
    sideColorFallback: '#ca8a04',
    sideDarkColorFallback: '#a16207',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  magic_grass: {
    type: 'magic_grass',
    name: 'Crystal Grass',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'magic_grass',
    sideSpriteId: 'cliff_face_center',
    topColorFallback: '#7e22ce',
    sideColorFallback: '#581c87',
    sideDarkColorFallback: '#3b0764',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  ore_coal: {
    type: 'ore_coal',
    name: 'Coal Ore',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'ore_coal',
    sideSpriteId: 'ore_coal',
    topColorFallback: '#33373b',
    sideColorFallback: '#25292c',
    sideDarkColorFallback: '#1c1e20',
    placeableByPlayer: true,
    canPlaceInWater: true,
  },
  ore_iron: {
    type: 'ore_iron',
    name: 'Iron Ore',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'ore_iron',
    sideSpriteId: 'ore_iron',
    topColorFallback: '#9e8979',
    sideColorFallback: '#826f61',
    sideDarkColorFallback: '#665549',
    placeableByPlayer: true,
    canPlaceInWater: true,
  },
  ore_gold: {
    type: 'ore_gold',
    name: 'Gold Ore',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'ore_gold',
    sideSpriteId: 'ore_gold',
    topColorFallback: '#b59e50',
    sideColorFallback: '#96813d',
    sideDarkColorFallback: '#7a682e',
    placeableByPlayer: true,
    canPlaceInWater: true,
  },
  bed: {
    type: 'bed',
    name: 'Bed',
    solid: true,
    supportsAbove: false,
    walkableTop: false,
    transparent: true,
    topSpriteId: 'interior_bed',
    sideSpriteId: 'interior_bed',
    topColorFallback: '#dc2626',
    sideColorFallback: '#991b1b',
    sideDarkColorFallback: '#7f1d1d',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  carpet: {
    type: 'carpet',
    name: 'Carpet',
    solid: false,
    supportsAbove: true,
    walkableTop: true,
    transparent: false,
    topSpriteId: 'interior_carpet',
    sideSpriteId: 'interior_carpet',
    topColorFallback: '#991b1b',
    sideColorFallback: '#7f1d1d',
    sideDarkColorFallback: '#450a0a',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  table: {
    type: 'table',
    name: 'Table',
    solid: true,
    supportsAbove: true,
    walkableTop: true,
    topHeightOffset: 0.55,
    requireJumpToEnter: true,
    transparent: true,
    topSpriteId: 'interior_table',
    sideSpriteId: 'interior_table',
    topColorFallback: '#b4783e',
    sideColorFallback: '#854d0e',
    sideDarkColorFallback: '#451a03',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  chair: {
    type: 'chair',
    name: 'Chair',
    solid: true,
    supportsAbove: false,
    walkableTop: false,
    transparent: true,
    topSpriteId: 'interior_chair',
    sideSpriteId: 'interior_chair',
    topColorFallback: '#9a5b25',
    sideColorFallback: '#78350f',
    sideDarkColorFallback: '#451a03',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  bookshelf: {
    type: 'bookshelf',
    name: 'Bookshelf',
    solid: true,
    supportsAbove: false,
    walkableTop: false,
    transparent: true,
    topSpriteId: 'interior_bookshelf',
    sideSpriteId: 'interior_bookshelf',
    topColorFallback: '#78350f',
    sideColorFallback: '#5c280b',
    sideDarkColorFallback: '#3b1806',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  chest: {
    type: 'chest',
    name: 'Chest',
    solid: true,
    supportsAbove: false,
    walkableTop: true,
    topHeightOffset: 0.55,
    requireJumpToEnter: true,
    transparent: true,
    topSpriteId: 'interior_chest',
    sideSpriteId: 'interior_chest',
    topColorFallback: '#d97706',
    sideColorFallback: '#92400e',
    sideDarkColorFallback: '#451a03',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  workbench: {
    type: 'workbench',
    name: 'Workbench',
    solid: true,
    supportsAbove: false,
    walkableTop: true,
    topHeightOffset: 0.55,
    requireJumpToEnter: true,
    transparent: true,
    topSpriteId: 'interior_workbench',
    sideSpriteId: 'interior_workbench',
    topColorFallback: '#a16207',
    sideColorFallback: '#713f12',
    sideDarkColorFallback: '#422006',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  furnace: {
    type: 'furnace',
    name: 'Furnace',
    solid: true,
    supportsAbove: false,
    walkableTop: false,
    transparent: true,
    topSpriteId: 'stone_wall_tile',
    sideSpriteId: 'stone_wall_tile',
    topColorFallback: '#57534e',
    sideColorFallback: '#44403c',
    sideDarkColorFallback: '#292524',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  campfire: {
    type: 'campfire',
    name: 'Campfire',
    solid: false,
    supportsAbove: false,
    walkableTop: true,
    transparent: true,
    topSpriteId: 'wood_floor_tile',
    sideSpriteId: 'wood_floor_tile',
    topColorFallback: '#f97316',
    sideColorFallback: '#c2410c',
    sideDarkColorFallback: '#7c2d12',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  torch: {
    type: 'torch',
    name: 'Torch',
    solid: false,
    supportsAbove: false,
    walkableTop: true,
    transparent: true,
    topSpriteId: 'interior_lantern',
    sideSpriteId: 'interior_lantern',
    topColorFallback: '#fde047',
    sideColorFallback: '#a16207',
    sideDarkColorFallback: '#713f12',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  anvil: {
    type: 'anvil',
    name: 'Anvil',
    solid: true,
    supportsAbove: false,
    walkableTop: true,
    topHeightOffset: 0.45,
    requireJumpToEnter: true,
    transparent: true,
    topSpriteId: 'stone_tile_01',
    sideSpriteId: 'stone_tile_01',
    topColorFallback: '#334155',
    sideColorFallback: '#1e293b',
    sideDarkColorFallback: '#0f172a',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  signpost: {
    type: 'signpost',
    name: 'Signpost',
    solid: false,
    supportsAbove: false,
    walkableTop: true,
    transparent: true,
    topSpriteId: 'wood_floor_tile',
    sideSpriteId: 'wood_floor_tile',
    topColorFallback: '#c08457',
    sideColorFallback: '#8a5a36',
    sideDarkColorFallback: '#5e3c23',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  potted_plant: {
    type: 'potted_plant',
    name: 'Plant',
    solid: true,
    supportsAbove: false,
    walkableTop: false,
    transparent: true,
    topSpriteId: 'interior_plant',
    sideSpriteId: 'interior_plant',
    topColorFallback: '#16a34a',
    sideColorFallback: '#15803d',
    sideDarkColorFallback: '#b45309',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
  lantern: {
    type: 'lantern',
    name: 'Lantern',
    solid: true,
    supportsAbove: false,
    walkableTop: false,
    transparent: true,
    topSpriteId: 'interior_lantern',
    sideSpriteId: 'interior_lantern',
    topColorFallback: '#facc15',
    sideColorFallback: '#ca8a04',
    sideDarkColorFallback: '#475569',
    placeableByPlayer: true,
    canPlaceInWater: false,
  },
};

export const PLAYER_HOTBAR_BLOCKS: BlockType[] = [
  'grass',
  'dirt',
  'stone',
  'sand',
  'snow',
  'cobble_road',
  'bridge',
  'cliff_ladder',
  'wood_floor',
  'wood_wall',
  'stone_wall',
  'plaster_wall',
  'brick_wall',
  'window_wall',
  'door_closed',
  'roof_tile',
  'fence',
  'fence_gate_closed',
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

export function blockKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

export function colKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function chunkKey(cx: number, cy: number): string {
  return `${cx},${cy}`;
}

export interface PlaceBlockOptions {
  structureId?: string;
  variantSeed?: number;
  waterLevel?: number;
  skipSupportCheck?: boolean;
  recordPlayerEdit?: boolean;
  allowOverwrite?: boolean;
}

export interface PlaceResult {
  ok: boolean;
  reason?: string;
}

export class BlockMap {
  private blocks = new Map<string, BlockRecord>();
  private columns = new Map<string, number[]>(); // sorted ascending Zs per (x,y)
  private voxelChunks = new Map<string, VoxelChunkData>();
  private voxelChunkCoords: Array<[number, number]> = [];
  private dirtyChunks = new Set<string>();
  private dirtyBlockChanges: Array<{ x: number; y: number; z: number }> = [];
  // Persistence for player edits: key -> BlockRecord | null (null = removed)
  private playerEdits = new Map<string, BlockRecord | null>();

  clear(): void {
    this.blocks.clear();
    this.columns.clear();
    this.voxelChunks.clear();
    this.voxelChunkCoords.length = 0;
    this.dirtyChunks.clear();
    this.dirtyBlockChanges.length = 0;
    this.playerEdits.clear();
  }

  private getOrCreateVoxelChunk(cx: number, cy: number): VoxelChunkData {
    const key = chunkKey(cx, cy);
    let vc = this.voxelChunks.get(key);
    if (!vc) {
      vc = new VoxelChunkData(cx, cy);
      this.voxelChunks.set(key, vc);
      this.voxelChunkCoords.push([cx, cy]);
    }
    return vc;
  }

  getVoxelChunk(cx: number, cy: number): VoxelChunkData | undefined {
    return this.voxelChunks.get(chunkKey(cx, cy));
  }

  getLoadedChunkCoords(): ReadonlyArray<readonly [number, number]> {
    return this.voxelChunkCoords;
  }

  /** Fast zero-allocation lookup of numeric block type ID (0 = air). */
  getTypeId(x: number, y: number, z: number): number {
    if (z < 0 || z >= VOXEL_MAX_HEIGHT) return VOXEL_AIR_ID;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cy = Math.floor(y / CHUNK_SIZE);
    const vc = this.voxelChunks.get(chunkKey(cx, cy));
    if (!vc) return VOXEL_AIR_ID;
    return vc.getTypeId(x - cx * CHUNK_SIZE, y - cy * CHUNK_SIZE, z);
  }

  /** Fast zero-allocation check whether a block is solid and opaque (occludes neighbor faces). */
  isOpaque(x: number, y: number, z: number): boolean {
    if (z < 0 || z >= VOXEL_MAX_HEIGHT) return false;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cy = Math.floor(y / CHUNK_SIZE);
    const vc = this.voxelChunks.get(chunkKey(cx, cy));
    if (!vc) return false;
    return vc.isOpaque(x - cx * CHUNK_SIZE, y - cy * CHUNK_SIZE, z);
  }

  getBlock(x: number, y: number, z: number): BlockRecord | undefined {
    return this.blocks.get(blockKey(x, y, z));
  }

  getColumnZs(x: number, y: number): number[] {
    return this.columns.get(colKey(x, y)) ?? [];
  }

  getColumnTopZ(x: number, y: number): number {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cy = Math.floor(y / CHUNK_SIZE);
    const vc = this.voxelChunks.get(chunkKey(cx, cy));
    if (!vc) return -1;
    return vc.getTopZ(x - cx * CHUNK_SIZE, y - cy * CHUNK_SIZE);
  }

  getSurfaceAt(x: number, y: number, waterLevel = 0): SurfaceQueryResult {
    const zs = this.getColumnZs(x, y);
    let walkableZ = -1;
    let surfaceType: BlockType | 'water' | 'void' = 'void';
    let walkable = false;

    for (let i = zs.length - 1; i >= 0; i--) {
      const b = this.blocks.get(blockKey(x, y, zs[i]));
      if (!b) continue;
      const def = BLOCK_DEFS[b.type];
      if (def.walkableTop) {
        const offset = def.topHeightOffset ?? 1;
        walkableZ = b.z + offset;
        surfaceType = b.type;
        walkable = true;
        break;
      }
    }

    const hasWater = waterLevel > 0 && waterLevel > walkableZ;
    return {
      surfaceZ: hasWater ? waterLevel : walkableZ,
      surfaceType: hasWater ? 'water' : surfaceType,
      walkable: walkable && !hasWater,
      hasWater,
      waterLevel,
    };
  }

  canPlaceBlock(
    type: BlockType,
    x: number,
    y: number,
    z: number,
    options: PlaceBlockOptions = {}
  ): PlaceResult {
    if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) {
      return { ok: false, reason: 'Coordinates must be integers' };
    }
    if (z < 0 || z > 36) {
      return { ok: false, reason: 'Z out of bounds (0..36)' };
    }
    const def = BLOCK_DEFS[type];
    if (!def) {
      return { ok: false, reason: 'Unknown block type' };
    }
    if (!options.allowOverwrite && this.blocks.has(blockKey(x, y, z))) {
      return { ok: false, reason: 'Cell already occupied' };
    }
    if (options.waterLevel && options.waterLevel > z && !def.canPlaceInWater) {
      return { ok: false, reason: 'Cannot place this block underwater' };
    }
    const isWaterDeck = Boolean(
      options.waterLevel &&
      options.waterLevel > 0 &&
      z === options.waterLevel &&
      (type === 'bridge' || type === 'pier')
    );
    if (!options.skipSupportCheck && z > 0 && !isWaterDeck) {
      const below = this.blocks.get(blockKey(x, y, z - 1));
      if (!below || !BLOCK_DEFS[below.type].supportsAbove) {
        return { ok: false, reason: 'Requires supporting block below' };
      }
    }
    return { ok: true };
  }

  placeBlock(
    type: BlockType,
    x: number,
    y: number,
    z: number,
    source: BlockSource,
    options: PlaceBlockOptions = {}
  ): PlaceResult {
    const check = this.canPlaceBlock(type, x, y, z, options);
    if (!check.ok) return check;

    const record: BlockRecord = {
      type,
      x,
      y,
      z,
      source,
      structureId: options.structureId,
      variantSeed: options.variantSeed ?? hash3D(x, y, z, 1337),
    };

    this.insertRecord(record);

    if (source === 'player' && options.recordPlayerEdit !== false) {
      this.playerEdits.set(blockKey(x, y, z), record);
    }

    this.dirtyBlockChanges.push({ x, y, z });
    this.markBlockAreaDirty(x, y);
    return { ok: true };
  }

  batchPlaceBlock(
    type: BlockType,
    x: number,
    y: number,
    z: number,
    source: BlockSource,
    options: PlaceBlockOptions = {}
  ): void {
    const k = blockKey(x, y, z);
    if (this.blocks.has(k)) return;
    const record: BlockRecord = {
      type,
      x,
      y,
      z,
      source,
      structureId: options.structureId,
      variantSeed: options.variantSeed ?? hash3D(x, y, z, 1337),
    };
    this.insertRecord(record);
  }

  removeBlock(x: number, y: number, z: number, source: BlockSource): boolean {
    const k = blockKey(x, y, z);
    const existing = this.blocks.get(k);
    if (!existing) return false;

    this.blocks.delete(k);
    const ck = colKey(x, y);
    const zs = this.columns.get(ck);
    if (zs) {
      const idx = zs.indexOf(z);
      if (idx !== -1) zs.splice(idx, 1);
      if (zs.length === 0) this.columns.delete(ck);
    }

    const cx = Math.floor(x / CHUNK_SIZE);
    const cy = Math.floor(y / CHUNK_SIZE);
    const vc = this.voxelChunks.get(chunkKey(cx, cy));
    if (vc) {
      vc.set(x - cx * CHUNK_SIZE, y - cy * CHUNK_SIZE, z, VOXEL_AIR_ID, false, 0);
    }

    if (source === 'player') {
      this.playerEdits.set(k, null);
    }

    this.dirtyBlockChanges.push({ x, y, z });
    this.markBlockAreaDirty(x, y);
    return true;
  }

  applyPlayerEditsForChunk(cx: number, cy: number): void {
    const x0 = cx * CHUNK_SIZE;
    const y0 = cy * CHUNK_SIZE;
    const x1 = x0 + CHUNK_SIZE;
    const y1 = y0 + CHUNK_SIZE;

    for (const [k, edit] of this.playerEdits.entries()) {
      const [xs, ys, zs] = k.split(',');
      const x = Number(xs);
      const y = Number(ys);
      const z = Number(zs);
      if (x >= x0 && x < x1 && y >= y0 && y < y1) {
        if (edit === null) {
          this.removeBlock(x, y, z, 'system');
        } else {
          this.insertRecord(edit);
        }
      }
    }
  }

  private insertRecord(record: BlockRecord): void {
    const k = blockKey(record.x, record.y, record.z);
    this.blocks.set(k, record);

    const cx = Math.floor(record.x / CHUNK_SIZE);
    const cy = Math.floor(record.y / CHUNK_SIZE);
    const vc = this.getOrCreateVoxelChunk(cx, cy);
    const def = BLOCK_DEFS[record.type];
    vc.set(
      record.x - cx * CHUNK_SIZE,
      record.y - cy * CHUNK_SIZE,
      record.z,
      blockTypeToId(record.type),
      Boolean(def && def.solid && !def.transparent),
      sourceToFlag(record.source),
    );

    const ck = colKey(record.x, record.y);
    let zs = this.columns.get(ck);
    if (!zs) {
      zs = [record.z];
      this.columns.set(ck, zs);
    } else if (!zs.includes(record.z)) {
      zs.push(record.z);
      zs.sort((a, b) => a - b);
    }
  }

  markChunkDirty(cx: number, cy: number): void {
    this.dirtyChunks.add(chunkKey(cx, cy));
  }

  /**
   * Marks the chunk containing (x, y) dirty, plus any adjacent chunk whose
   * face visibility could be affected when (x, y) lies on a chunk boundary.
   */
  markBlockAreaDirty(x: number, y: number): void {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cy = Math.floor(y / CHUNK_SIZE);
    this.markChunkDirty(cx, cy);

    const lx = x - cx * CHUNK_SIZE;
    const ly = y - cy * CHUNK_SIZE;
    if (lx === 0) this.markChunkDirty(cx - 1, cy);
    if (lx === CHUNK_SIZE - 1) this.markChunkDirty(cx + 1, cy);
    if (ly === 0) this.markChunkDirty(cx, cy - 1);
    if (ly === CHUNK_SIZE - 1) this.markChunkDirty(cx, cy + 1);
  }

  consumeDirtyChunks(): string[] {
    const out = Array.from(this.dirtyChunks);
    this.dirtyChunks.clear();
    return out;
  }

  consumeDirtyBlockChanges(): Array<{ x: number; y: number; z: number }> {
    if (this.dirtyBlockChanges.length === 0) return [];
    const out = this.dirtyBlockChanges.slice();
    this.dirtyBlockChanges.length = 0;
    return out;
  }

  getBlockCount(): number {
    return this.blocks.size;
  }

  getPlayerEdits(): Array<{ tx: number; ty: number; tz: number; blockType: BlockType | null }> {
    const edits: Array<{ tx: number; ty: number; tz: number; blockType: BlockType | null }> = [];
    for (const [k, record] of this.playerEdits.entries()) {
      const [xs, ys, zs] = k.split(',');
      edits.push({
        tx: Number(xs),
        ty: Number(ys),
        tz: Number(zs),
        blockType: record ? record.type : null,
      });
    }
    return edits;
  }
}
