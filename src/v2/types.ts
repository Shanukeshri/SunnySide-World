export interface SpriteCrop {
  img: 'tileset' | 'trees' | 'houses' | 'conifer1' | 'conifer2';
  x: number;
  y: number;
  w: number;
  h: number;
}

export type BlockType =
  | 'grass'
  | 'dirt'
  | 'stone'
  | 'sand'
  | 'snow'
  | 'mud'
  | 'water_bed'
  | 'cobble_road'
  | 'dirt_path'
  | 'bridge'
  | 'pier'
  | 'wood_floor'
  | 'stone_floor'
  | 'wood_wall'
  | 'stone_wall'
  | 'plaster_wall'
  | 'brick_wall'
  | 'window_wall'
  | 'door_closed'
  | 'door_open'
  | 'roof_tile'
  | 'fence'
  | 'fence_gate_closed'
  | 'fence_gate_open'
  | 'cliff_ladder'
  | 'cave_entrance'
  | 'tilled_soil'
  | 'wheat_crop'
  | 'magic_grass'
  | 'ore_coal'
  | 'ore_iron'
  | 'ore_gold'
  | 'bed'
  | 'carpet'
  | 'table'
  | 'chair'
  | 'bookshelf'
  | 'chest'
  | 'workbench'
  | 'furnace'
  | 'campfire'
  | 'torch'
  | 'anvil'
  | 'signpost'
  | 'potted_plant'
  | 'lantern';

export type BlockSource = 'terrain' | 'settlement' | 'player' | 'system';

export type BiomeType =
  | 'lush_meadow'
  | 'autumn_forest'
  | 'swamp_ruins'
  | 'desert_badlands'
  | 'crystal_grove'
  | 'mountain_ridge'
  | 'farmland_plateau'
  | 'ocean'
  | 'beach';

export type WaterType =
  | 'none'
  | 'ocean'
  | 'lake'
  | 'river'
  | 'stream'
  | 'waterfall'
  | 'pond'
  | 'magic_pool';

export type SlopeClass = 'flat' | 'gentle' | 'cliff';

export interface BlockDef {
  type: BlockType;
  name: string;
  solid: boolean;
  supportsAbove: boolean;
  walkableTop: boolean;
  topHeightOffset?: number;
  requireJumpToEnter?: boolean;
  transparent: boolean;
  topSpriteId: string;
  sideSpriteId?: string;
  topColorFallback: string;
  sideColorFallback: string;
  sideDarkColorFallback: string;
  placeableByPlayer: boolean;
  canPlaceInWater: boolean;
}

export interface BlockRecord {
  type: BlockType;
  x: number;
  y: number;
  z: number;
  source: BlockSource;
  structureId?: string;
  variantSeed: number;
}

export interface PropRecord {
  id: string;
  type: string;
  x: number;
  y: number;
  z: number;
  spriteId: string;
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
  solid: boolean;
}

export interface TerrainCell {
  x: number;
  y: number;
  height: number;
  baseHeight: number;
  biome: BiomeType;
  surfaceMaterial: BlockType;
  moisture: number;
  temperature: number;
  slope: number;
  slopeClass: SlopeClass;
  waterLevel: number; // 0 means no water
  waterType: WaterType;
  flowDir: [number, number] | null;
  flowAccumulation: number;
  isRavine?: boolean;
  hasPond?: boolean;
  hasCave?: boolean;
  hasPier?: boolean;
  hasLadder?: boolean;
  hasRuins?: boolean;
}

export interface StructureRecord {
  id: string;
  type: string;
  originX: number;
  originY: number;
  width: number;
  depth: number;
  foundationZ: number;
  entranceX: number;
  entranceY: number;
  facing: 'N' | 'S' | 'E' | 'W';
}

export interface ChunkData {
  cx: number;
  cy: number;
  key: string;
  cells: TerrainCell[]; // 16x16 row-major (ly * 16 + lx)
  props: PropRecord[];
  dirty: boolean;
}

export interface SurfaceQueryResult {
  surfaceZ: number;
  surfaceType: BlockType | 'water' | 'void';
  walkable: boolean;
  hasWater: boolean;
  waterLevel: number;
}

export interface DebugViewOptions {
  showGrid: boolean;
  showChunkBorders: boolean;
  showHeightmap: boolean;
  showBiomes: boolean;
  showHydrology: boolean;
  showUnderground: boolean;
  showCollision: boolean;
}
