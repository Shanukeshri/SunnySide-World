import type { BlockType } from './types';

export type ItemCategory = 'tool' | 'weapon' | 'material' | 'food' | 'seed' | 'crop' | 'block' | 'misc';
export type ToolTier = 'wood' | 'stone' | 'iron' | 'gold' | 'crystal';

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  maxStack: number;
  icon: string;
  description?: string;
  blockType?: BlockType;
  heal?: number;
  hunger?: number;
  stamina?: number;
  speedBuffSec?: number;
  hasteBuffSec?: number;
  cropId?: string;
  sellPrice?: number;
}

export interface InventorySlot {
  itemId: string;
  count: number;
  durability?: number;
  maxDurability?: number;
}

export interface ToolDef {
  id: 'axe' | 'pickaxe' | 'sword' | 'shovel' | 'water' | 'rod' | 'hammer' | 'carry';
  name: string;
  cooldown: number;
  windupTime: number;
  staminaCost: number;
  range: number;
  damage: number;
  canHoldRepeat: boolean;
  animName: 'AXE' | 'MINING' | 'ATTACK' | 'DIG' | 'WATERING' | 'CASTING' | 'HAMMERING' | 'DOING';
  sfx: 'chop' | 'mine' | 'swing' | 'dig' | 'water' | 'cast' | 'build' | 'none';
}

export const TOOL_DEFS: Record<ToolDef['id'], ToolDef> = {
  axe: {
    id: 'axe',
    name: 'Axe',
    cooldown: 0.46,
    windupTime: 0.16,
    staminaCost: 4,
    range: 2.3,
    damage: 14,
    canHoldRepeat: true,
    animName: 'AXE',
    sfx: 'chop',
  },
  pickaxe: {
    id: 'pickaxe',
    name: 'Pickaxe',
    cooldown: 0.42,
    windupTime: 0.15,
    staminaCost: 4,
    range: 2.6,
    damage: 12,
    canHoldRepeat: true,
    animName: 'MINING',
    sfx: 'mine',
  },
  sword: {
    id: 'sword',
    name: 'Sword',
    cooldown: 0.34,
    windupTime: 0.10,
    staminaCost: 5,
    range: 2.2,
    damage: 22,
    canHoldRepeat: true,
    animName: 'ATTACK',
    sfx: 'swing',
  },
  shovel: {
    id: 'shovel',
    name: 'Shovel',
    cooldown: 0.40,
    windupTime: 0.14,
    staminaCost: 3,
    range: 2.5,
    damage: 8,
    canHoldRepeat: true,
    animName: 'DIG',
    sfx: 'dig',
  },
  water: {
    id: 'water',
    name: 'Watering Can',
    cooldown: 0.45,
    windupTime: 0.14,
    staminaCost: 2,
    range: 2.8,
    damage: 0,
    canHoldRepeat: true,
    animName: 'WATERING',
    sfx: 'water',
  },
  rod: {
    id: 'rod',
    name: 'Fishing Rod',
    cooldown: 0.55,
    windupTime: 0.18,
    staminaCost: 3,
    range: 5.5,
    damage: 0,
    canHoldRepeat: false,
    animName: 'CASTING',
    sfx: 'cast',
  },
  hammer: {
    id: 'hammer',
    name: 'Build',
    cooldown: 0.18,
    windupTime: 0.04,
    staminaCost: 0,
    range: 6.5,
    damage: 0,
    canHoldRepeat: true,
    animName: 'HAMMERING',
    sfx: 'build',
  },
  carry: {
    id: 'carry',
    name: 'Basket',
    cooldown: 0.30,
    windupTime: 0.08,
    staminaCost: 0,
    range: 2.5,
    damage: 0,
    canHoldRepeat: false,
    animName: 'DOING',
    sfx: 'none',
  },
};

export const TOOL_TIER_MULTIPLIER: Record<ToolTier, number> = {
  wood: 1.0,
  stone: 1.45,
  iron: 2.0,
  gold: 2.6,
  crystal: 3.2,
};

export const TOOL_HIT_BASE_DAMAGE: Record<ToolDef['id'], number> = {
  sword: 22,
  axe: 14,
  pickaxe: 12,
  shovel: 8,
  hammer: 6,
  water: 4,
  carry: 4,
  rod: 0,
};

export const HIT_CONE_RADIUS = 1.5; // blocks from character foot
export const HIT_CONE_HALF_ARC_RAD = (15 * Math.PI) / 180; // ±15° (30° total)

/**
 * Quantize a movement vector to the nearest of the 8 cardinal/diagonal directions.
 */
export function compute8DirAngle(dx: number, dy: number, fallbackAngle = 0): number {
  if (Math.hypot(dx, dy) < 0.05) return fallbackAngle;
  const raw = Math.atan2(dy, dx);
  const step = Math.PI / 4; // 45°
  return Math.round(raw / step) * step;
}

/**
 * Wrap any radian angle delta to [-π, π].
 */
export function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Check whether target (tx, ty) falls inside the cone anchored at attacker foot (ax, ay).
 */
export function isTargetInHitCone(
  ax: number,
  ay: number,
  tx: number,
  ty: number,
  facingAngle: number,
  radius = HIT_CONE_RADIUS,
  halfArcRad = HIT_CONE_HALF_ARC_RAD,
): boolean {
  const dx = tx - ax;
  const dy = ty - ay;
  const dist = Math.hypot(dx, dy);
  if (dist > radius) return false;
  if (dist < 0.15) return true;
  const targetAngle = Math.atan2(dy, dx);
  return Math.abs(wrapAngleRad(targetAngle - facingAngle)) <= halfArcRad;
}

/**
 * Determine the best owned material tier for a given tool.
 */
export function getEquippedToolTier(
  toolId: ToolDef['id'],
  countItem: (itemId: string) => number,
): ToolTier {
  if (toolId === 'pickaxe') {
    if (countItem('gold_pickaxe') > 0) return 'gold';
    if (countItem('stone_pickaxe') > 0) return 'stone';
  } else if (toolId === 'axe') {
    if (countItem('iron_axe') > 0) return 'iron';
  } else if (toolId === 'sword') {
    if (countItem('iron_sword') > 0) return 'iron';
  }
  return 'wood';
}

/**
 * Compute melee hit damage for any tool based on its type and material tier.
 */
export function getToolHitDamage(toolId: ToolDef['id'], tier: ToolTier): number {
  const base = TOOL_HIT_BASE_DAMAGE[toolId] ?? 4;
  if (base <= 0) return 0;
  return Math.round(base * TOOL_TIER_MULTIPLIER[tier]);
}

type BlockDigCategory = 'soft' | 'wood' | 'stone' | 'ore';

const SOFT_BLOCKS = new Set<BlockType>([
  'grass', 'dirt', 'sand', 'mud', 'snow', 'tilled_soil', 'dirt_path',
  'magic_grass', 'wheat_crop', 'carpet', 'water_bed',
]);

const WOOD_BLOCKS = new Set<BlockType>([
  'wood_floor', 'wood_wall', 'door_closed', 'door_open', 'fence',
  'fence_gate_closed', 'fence_gate_open', 'bridge', 'pier', 'cliff_ladder',
  'bed', 'table', 'chair', 'bookshelf', 'chest', 'workbench', 'signpost',
  'potted_plant', 'torch', 'lantern', 'campfire',
]);

const ORE_BLOCKS = new Set<BlockType>([
  'ore_coal', 'ore_iron', 'ore_gold', 'anvil',
]);

function getBlockDigCategory(blockType: BlockType): BlockDigCategory {
  if (SOFT_BLOCKS.has(blockType)) return 'soft';
  if (WOOD_BLOCKS.has(blockType)) return 'wood';
  if (ORE_BLOCKS.has(blockType)) return 'ore';
  return 'stone';
}

/**
 * Compute hold-to-dig/destroy duration (in seconds) based on block hardness,
 * tool appropriateness, and tool material tier.
 */
export function getBlockDigDuration(
  blockType: BlockType,
  toolId: ToolDef['id'],
  tier: ToolTier,
): number {
  const category = getBlockDigCategory(blockType);
  const baseHardness: Record<BlockDigCategory, number> = {
    soft: 0.55,
    wood: 0.95,
    stone: 1.35,
    ore: 1.9,
  };

  let appropriateness = 0.55; // wrong tool penalty (slower)
  if (category === 'soft') {
    if (toolId === 'shovel') appropriateness = 1.6;
    else if (toolId === 'pickaxe') appropriateness = 0.9;
    else if (toolId === 'axe') appropriateness = 0.7;
  } else if (category === 'wood') {
    if (toolId === 'axe') appropriateness = 1.6;
    else if (toolId === 'pickaxe') appropriateness = 0.75;
    else if (toolId === 'shovel') appropriateness = 0.65;
  } else if (category === 'stone') {
    if (toolId === 'pickaxe') appropriateness = 1.6;
    else if (toolId === 'hammer') appropriateness = 1.1;
  } else if (category === 'ore') {
    if (toolId === 'pickaxe') appropriateness = 1.5;
    else appropriateness = 0.35;
  }

  const tierSpeed = TOOL_TIER_MULTIPLIER[tier];
  const raw = baseHardness[category] / (appropriateness * tierSpeed);
  return Math.max(0.18, Math.min(4.5, raw));
}

export const CROP_TYPES = [
  'wheat',
  'carrot',
  'potato',
  'pumpkin',
  'cabbage',
  'cauliflower',
  'kale',
  'parsnip',
  'radish',
  'beetroot',
  'sunflower',
] as const;

export type CropType = (typeof CROP_TYPES)[number];

function pxIcon(svgBody: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">${svgBody}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const ICON_COAL = pxIcon(
  '<rect x="4" y="4" width="8" height="8" fill="#27272a"/><rect x="3" y="6" width="10" height="5" fill="#18181b"/><rect x="5" y="3" width="6" height="2" fill="#3f3f46"/><rect x="4" y="5" width="3" height="2" fill="#52525b"/><rect x="8" y="8" width="3" height="2" fill="#09090b"/>'
);
const ICON_COIN = pxIcon(
  '<rect x="4" y="3" width="8" height="10" fill="#ca8a04"/><rect x="3" y="4" width="10" height="8" fill="#eab308"/><rect x="5" y="4" width="6" height="8" fill="#facc15"/><rect x="6" y="5" width="4" height="6" fill="#fef08a"/><rect x="7" y="6" width="2" height="4" fill="#eab308"/>'
);
const ICON_TORCH = pxIcon(
  '<rect x="7" y="7" width="2" height="7" fill="#78350f"/><rect x="6" y="6" width="4" height="2" fill="#451a03"/><rect x="6" y="2" width="4" height="4" fill="#f97316"/><rect x="7" y="1" width="2" height="2" fill="#ef4444"/><rect x="7" y="3" width="2" height="3" fill="#fde047"/>'
);
const ICON_LANTERN = pxIcon(
  '<rect x="6" y="2" width="4" height="1" fill="#44403c"/><rect x="5" y="4" width="6" height="1" fill="#292524"/><rect x="5" y="11" width="6" height="2" fill="#292524"/><rect x="5" y="5" width="1" height="6" fill="#44403c"/><rect x="10" y="5" width="1" height="6" fill="#44403c"/><rect x="6" y="5" width="4" height="6" fill="#fbbf24"/><rect x="7" y="6" width="2" height="4" fill="#fef08a"/>'
);
const ICON_CRYSTAL = pxIcon(
  '<rect x="7" y="2" width="2" height="12" fill="#06b6d4"/><rect x="5" y="5" width="6" height="6" fill="#22d3ee"/><rect x="6" y="4" width="2" height="6" fill="#a5f3fc"/><rect x="4" y="8" width="2" height="3" fill="#0891b2"/><rect x="10" y="7" width="2" height="4" fill="#0891b2"/>'
);
const ICON_BREAD = pxIcon(
  '<rect x="3" y="6" width="10" height="6" fill="#b45309"/><rect x="4" y="5" width="8" height="2" fill="#d97706"/><rect x="4" y="7" width="8" height="4" fill="#f59e0b"/><rect x="5" y="6" width="2" height="2" fill="#fde68a"/><rect x="9" y="6" width="2" height="2" fill="#fde68a"/><rect x="3" y="11" width="10" height="1" fill="#78350f"/>'
);
const ICON_IRON_ORE = pxIcon(
  '<rect x="4" y="4" width="8" height="8" fill="#57534e"/><rect x="3" y="6" width="10" height="5" fill="#44403c"/><rect x="5" y="5" width="2" height="2" fill="#d6d3d1"/><rect x="9" y="7" width="2" height="2" fill="#e7e5e4"/><rect x="6" y="9" width="2" height="1" fill="#a8a29e"/>'
);
const ICON_GOLD_ORE = pxIcon(
  '<rect x="4" y="4" width="8" height="8" fill="#57534e"/><rect x="3" y="6" width="10" height="5" fill="#44403c"/><rect x="5" y="5" width="2" height="2" fill="#facc15"/><rect x="9" y="7" width="2" height="2" fill="#fde047"/><rect x="6" y="9" width="2" height="1" fill="#eab308"/>'
);
const ICON_IRON_INGOT = pxIcon(
  '<rect x="3" y="6" width="10" height="5" fill="#64748b"/><rect x="4" y="5" width="8" height="2" fill="#cbd5e1"/><rect x="4" y="7" width="8" height="3" fill="#94a3b8"/><rect x="5" y="5" width="3" height="1" fill="#f8fafc"/>'
);
const ICON_GOLD_INGOT = pxIcon(
  '<rect x="3" y="6" width="10" height="5" fill="#b45309"/><rect x="4" y="5" width="8" height="2" fill="#fde047"/><rect x="4" y="7" width="8" height="3" fill="#eab308"/><rect x="5" y="5" width="3" height="1" fill="#fef9c3"/>'
);
const ICON_BONE = pxIcon(
  '<rect x="5" y="7" width="6" height="2" fill="#e7e5e4"/><rect x="3" y="6" width="2" height="2" fill="#f5f5f4"/><rect x="4" y="8" width="2" height="2" fill="#d6d3d1"/><rect x="11" y="6" width="2" height="2" fill="#f5f5f4"/><rect x="10" y="8" width="2" height="2" fill="#d6d3d1"/>'
);
const ICON_LADDER = pxIcon(
  '<rect x="4" y="2" width="2" height="12" fill="#92400e"/><rect x="10" y="2" width="2" height="12" fill="#92400e"/><rect x="6" y="4" width="4" height="1" fill="#d97706"/><rect x="6" y="7" width="4" height="1" fill="#d97706"/><rect x="6" y="10" width="4" height="1" fill="#d97706"/>'
);
const ICON_RAW_MEAT = pxIcon(
  '<rect x="4" y="5" width="8" height="6" fill="#dc2626"/><rect x="3" y="6" width="10" height="4" fill="#ef4444"/><rect x="6" y="6" width="3" height="3" fill="#fecaca"/><rect x="7" y="7" width="1" height="1" fill="#ffffff"/>'
);
const ICON_COOKED_MEAT = pxIcon(
  '<rect x="4" y="5" width="8" height="6" fill="#7c2d12"/><rect x="3" y="6" width="10" height="4" fill="#9a3412"/><rect x="5" y="6" width="6" height="2" fill="#c2410c"/><rect x="6" y="7" width="2" height="1" fill="#fdba74"/>'
);
const ICON_POTION = pxIcon(
  '<rect x="6" y="2" width="4" height="2" fill="#a8a29e"/><rect x="7" y="4" width="2" height="2" fill="#e7e5e4"/><rect x="4" y="6" width="8" height="6" fill="#db2777"/><rect x="5" y="5" width="6" height="8" fill="#ec4899"/><rect x="5" y="7" width="2" height="3" fill="#fbcfe8"/>'
);
const ICON_FURNACE = pxIcon(
  '<rect x="3" y="3" width="10" height="10" fill="#57534e"/><rect x="4" y="4" width="8" height="8" fill="#78716c"/><rect x="5" y="8" width="6" height="4" fill="#1c1917"/><rect x="6" y="9" width="4" height="3" fill="#f97316"/><rect x="7" y="10" width="2" height="2" fill="#fde047"/>'
);
const ICON_ANVIL = pxIcon(
  '<rect x="2" y="4" width="12" height="3" fill="#3f3f46"/><rect x="5" y="7" width="6" height="3" fill="#27272a"/><rect x="3" y="10" width="10" height="3" fill="#18181b"/><rect x="3" y="4" width="10" height="1" fill="#71717a"/>'
);

export const ITEM_DEFS: Record<string, ItemDef> = {
  // Core resources
  wood: { id: 'wood', name: 'Wood', category: 'material', maxStack: 64, icon: '/assets/crops/wood.png', sellPrice: 2 },
  dirt: { id: 'dirt', name: 'Dirt', category: 'block', maxStack: 64, icon: '/assets/crops/soil_00.png', blockType: 'dirt', sellPrice: 1 },
  sand: { id: 'sand', name: 'Sand', category: 'block', maxStack: 64, icon: '/assets/crops/soil_00.png', blockType: 'sand', sellPrice: 1 },
  stone: { id: 'stone', name: 'Stone', category: 'material', maxStack: 64, icon: '/assets/crops/rock.png', sellPrice: 2 },
  coal: { id: 'coal', name: 'Coal', category: 'material', maxStack: 64, icon: ICON_COAL, sellPrice: 4 },
  iron_ore: { id: 'iron_ore', name: 'Iron Ore', category: 'material', maxStack: 64, icon: ICON_IRON_ORE, sellPrice: 6 },
  gold_ore: { id: 'gold_ore', name: 'Gold Ore', category: 'material', maxStack: 64, icon: ICON_GOLD_ORE, sellPrice: 12 },
  iron_ingot: { id: 'iron_ingot', name: 'Iron Ingot', category: 'material', maxStack: 64, icon: ICON_IRON_INGOT, sellPrice: 10 },
  gold_ingot: { id: 'gold_ingot', name: 'Gold Ingot', category: 'material', maxStack: 64, icon: ICON_GOLD_INGOT, sellPrice: 20 },
  crystal_shard: { id: 'crystal_shard', name: 'Crystal Shard', category: 'material', maxStack: 64, icon: ICON_CRYSTAL, sellPrice: 25 },
  sapling: { id: 'sapling', name: 'Tree Sapling', category: 'seed', maxStack: 32, icon: '/assets/ui/plant.png', sellPrice: 3 },
  wool: { id: 'wool', name: 'Wool', category: 'material', maxStack: 64, icon: '/assets/ui/basket.png', sellPrice: 5 },
  leather: { id: 'leather', name: 'Leather', category: 'material', maxStack: 64, icon: '/assets/ui/basket.png', sellPrice: 5 },
  feather: { id: 'feather', name: 'Feather', category: 'material', maxStack: 64, icon: '/assets/ui/basket.png', sellPrice: 3 },
  bone: { id: 'bone', name: 'Bone', category: 'material', maxStack: 64, icon: ICON_BONE, sellPrice: 4 },
  coin: { id: 'coin', name: 'Gold Coin', category: 'misc', maxStack: 999, icon: ICON_COIN, sellPrice: 1 },

  // Food & animal products
  egg: { id: 'egg', name: 'Egg', category: 'food', maxStack: 16, icon: '/assets/crops/egg.png', hunger: 12, heal: 4, sellPrice: 4 },
  milk: { id: 'milk', name: 'Milk', category: 'food', maxStack: 16, icon: '/assets/crops/milk.png', hunger: 18, heal: 10, stamina: 25, sellPrice: 6 },
  fish: { id: 'fish', name: 'Fresh Fish', category: 'food', maxStack: 16, icon: '/assets/crops/fish.png', hunger: 20, heal: 8, sellPrice: 8 },
  raw_meat: { id: 'raw_meat', name: 'Raw Meat', category: 'food', maxStack: 16, icon: ICON_RAW_MEAT, hunger: 14, heal: 5, sellPrice: 5 },
  cooked_meat: { id: 'cooked_meat', name: 'Cooked Meat', category: 'food', maxStack: 16, icon: ICON_COOKED_MEAT, hunger: 40, heal: 22, stamina: 20, sellPrice: 12 },
  grilled_fish: { id: 'grilled_fish', name: 'Grilled Fish', category: 'food', maxStack: 16, icon: '/assets/crops/fish.png', hunger: 36, heal: 18, speedBuffSec: 20, sellPrice: 15 },
  bread: { id: 'bread', name: 'Fresh Bread', category: 'food', maxStack: 16, icon: ICON_BREAD, hunger: 32, heal: 14, stamina: 30, sellPrice: 10 },
  pumpkin_soup: { id: 'pumpkin_soup', name: 'Pumpkin Soup', category: 'food', maxStack: 16, icon: '/assets/crops/pumpkin_05.png', hunger: 50, heal: 35, hasteBuffSec: 35, sellPrice: 22 },
  carrot_stew: { id: 'carrot_stew', name: 'Carrot Stew', category: 'food', maxStack: 16, icon: '/assets/crops/carrot_05.png', hunger: 42, heal: 25, speedBuffSec: 35, sellPrice: 18 },
  healing_potion: { id: 'healing_potion', name: 'Crystal Tonic', category: 'food', maxStack: 8, icon: ICON_POTION, heal: 65, stamina: 50, sellPrice: 35 },

  // Seeds
  seeds_wheat: { id: 'seeds_wheat', name: 'Wheat Seeds', category: 'seed', maxStack: 64, icon: '/assets/crops/seeds_generic.png', cropId: 'wheat', sellPrice: 2 },
  seeds_carrot: { id: 'seeds_carrot', name: 'Carrot Seeds', category: 'seed', maxStack: 64, icon: '/assets/crops/seeds_generic.png', cropId: 'carrot', sellPrice: 3 },
  seeds_potato: { id: 'seeds_potato', name: 'Potato Seeds', category: 'seed', maxStack: 64, icon: '/assets/crops/seeds_generic.png', cropId: 'potato', sellPrice: 3 },
  seeds_pumpkin: { id: 'seeds_pumpkin', name: 'Pumpkin Seeds', category: 'seed', maxStack: 64, icon: '/assets/crops/seeds_generic.png', cropId: 'pumpkin', sellPrice: 5 },
  seeds_sunflower: { id: 'seeds_sunflower', name: 'Sunflower Seeds', category: 'seed', maxStack: 64, icon: '/assets/crops/seeds_generic.png', cropId: 'sunflower', sellPrice: 4 },

  // Harvested crops (all 11)
  wheat: { id: 'wheat', name: 'Wheat', category: 'crop', maxStack: 64, icon: '/assets/crops/wheat_05.png', hunger: 8, sellPrice: 4 },
  carrot: { id: 'carrot', name: 'Carrot', category: 'crop', maxStack: 64, icon: '/assets/crops/carrot_05.png', hunger: 14, heal: 5, sellPrice: 5 },
  potato: { id: 'potato', name: 'Potato', category: 'crop', maxStack: 64, icon: '/assets/crops/potato_05.png', hunger: 15, heal: 4, sellPrice: 5 },
  pumpkin: { id: 'pumpkin', name: 'Pumpkin', category: 'crop', maxStack: 64, icon: '/assets/crops/pumpkin_05.png', hunger: 22, heal: 8, sellPrice: 9 },
  cabbage: { id: 'cabbage', name: 'Cabbage', category: 'crop', maxStack: 64, icon: '/assets/crops/cabbage_05.png', hunger: 16, heal: 6, sellPrice: 6 },
  cauliflower: { id: 'cauliflower', name: 'Cauliflower', category: 'crop', maxStack: 64, icon: '/assets/crops/cauliflower_05.png', hunger: 18, heal: 7, sellPrice: 7 },
  kale: { id: 'kale', name: 'Kale', category: 'crop', maxStack: 64, icon: '/assets/crops/kale_05.png', hunger: 12, heal: 6, sellPrice: 5 },
  parsnip: { id: 'parsnip', name: 'Parsnip', category: 'crop', maxStack: 64, icon: '/assets/crops/parsnip_05.png', hunger: 14, heal: 5, sellPrice: 5 },
  radish: { id: 'radish', name: 'Radish', category: 'crop', maxStack: 64, icon: '/assets/crops/radish_05.png', hunger: 12, heal: 4, sellPrice: 5 },
  beetroot: { id: 'beetroot', name: 'Beetroot', category: 'crop', maxStack: 64, icon: '/assets/crops/beetroot_05.png', hunger: 14, heal: 5, sellPrice: 6 },
  sunflower: { id: 'sunflower', name: 'Sunflower', category: 'crop', maxStack: 64, icon: '/assets/crops/sunflower_05.png', hunger: 10, heal: 10, sellPrice: 8 },

  // Placeable key stations/blocks
  workbench: { id: 'workbench', name: 'Workbench', category: 'block', maxStack: 16, icon: '/assets/ui/hammer.png', blockType: 'workbench' },
  furnace: { id: 'furnace', name: 'Furnace', category: 'block', maxStack: 16, icon: ICON_FURNACE, blockType: 'furnace' },
  chest: { id: 'chest', name: 'Chest', category: 'block', maxStack: 16, icon: '/assets/crops/crate_base.png', blockType: 'chest' },
  bed: { id: 'bed', name: 'Bed', category: 'block', maxStack: 8, icon: '/assets/ui/expression_love.png', blockType: 'bed' },
  campfire: { id: 'campfire', name: 'Campfire', category: 'block', maxStack: 16, icon: ICON_TORCH, blockType: 'campfire' },
  torch: { id: 'torch', name: 'Torch', category: 'block', maxStack: 64, icon: ICON_TORCH, blockType: 'torch' },
  fence: { id: 'fence', name: 'Fence', category: 'block', maxStack: 64, icon: '/assets/crops/wood.png', blockType: 'fence' },
  fence_gate_closed: { id: 'fence_gate_closed', name: 'Fence Gate', category: 'block', maxStack: 32, icon: '/assets/crops/wood.png', blockType: 'fence_gate_closed' },
  bridge: { id: 'bridge', name: 'Wood Bridge', category: 'block', maxStack: 64, icon: '/assets/crops/wood.png', blockType: 'bridge' },
  cliff_ladder: { id: 'cliff_ladder', name: 'Mine Ladder / Rope', category: 'block', maxStack: 64, icon: ICON_LADDER, blockType: 'cliff_ladder', description: 'Place in dug shafts or cliffs to climb straight up & down.' },
  coracle: { id: 'coracle', name: 'Coracle Boat', category: 'misc', maxStack: 4, icon: '/assets/other/spr_deco_coracle_land.png', description: 'Press E near water to launch & sail between Realm Villages. Fish straight from the boat!', sellPrice: 15 },
  door_closed: { id: 'door_closed', name: 'Door', category: 'block', maxStack: 32, icon: '/assets/crops/wood.png', blockType: 'door_closed' },
  wood_wall: { id: 'wood_wall', name: 'Wood Wall', category: 'block', maxStack: 64, icon: '/assets/crops/wood.png', blockType: 'wood_wall' },
  stone_wall: { id: 'stone_wall', name: 'Stone Wall', category: 'block', maxStack: 64, icon: '/assets/crops/rock.png', blockType: 'stone_wall' },
  lantern: { id: 'lantern', name: 'Lantern', category: 'block', maxStack: 32, icon: ICON_LANTERN, blockType: 'lantern' },
  anvil: { id: 'anvil', name: 'Anvil', category: 'block', maxStack: 8, icon: ICON_ANVIL, blockType: 'anvil' },
  signpost: { id: 'signpost', name: 'Signpost', category: 'block', maxStack: 16, icon: '/assets/crops/wood.png', blockType: 'signpost' },

  // Upgraded tools (tier bonuses tracked by highest owned / equipped)
  stone_pickaxe: { id: 'stone_pickaxe', name: 'Stone Pickaxe', category: 'tool', maxStack: 1, icon: '/assets/ui/pickaxe.png', sellPrice: 12 },
  iron_sword: { id: 'iron_sword', name: 'Iron Sword', category: 'weapon', maxStack: 1, icon: '/assets/ui/sword.png', sellPrice: 28 },
  iron_axe: { id: 'iron_axe', name: 'Iron Axe', category: 'tool', maxStack: 1, icon: '/assets/ui/axe.png', sellPrice: 24 },
  gold_pickaxe: { id: 'gold_pickaxe', name: 'Gold Pickaxe', category: 'tool', maxStack: 1, icon: '/assets/ui/pickaxe.png', sellPrice: 45 },
};

export interface CraftRecipe {
  id: string;
  category: 'tools' | 'survival' | 'building';
  outputId: string;
  outputCount: number;
  ingredients: Array<{ itemId: string; count: number }>;
  station?: 'workbench' | 'furnace' | 'campfire' | 'anvil';
  label?: string;
}

export const CRAFT_RECIPES: CraftRecipe[] = [
  // Tools & Gear
  { id: 'r_stone_pick', category: 'tools', outputId: 'stone_pickaxe', outputCount: 1, ingredients: [{ itemId: 'wood', count: 3 }, { itemId: 'stone', count: 4 }], station: 'workbench' },
  { id: 'r_iron_ingot', category: 'tools', outputId: 'iron_ingot', outputCount: 1, ingredients: [{ itemId: 'iron_ore', count: 1 }, { itemId: 'coal', count: 1 }], station: 'furnace' },
  { id: 'r_gold_ingot', category: 'tools', outputId: 'gold_ingot', outputCount: 1, ingredients: [{ itemId: 'gold_ore', count: 1 }, { itemId: 'coal', count: 1 }], station: 'furnace' },
  { id: 'r_iron_sword', category: 'tools', outputId: 'iron_sword', outputCount: 1, ingredients: [{ itemId: 'wood', count: 2 }, { itemId: 'iron_ingot', count: 3 }], station: 'workbench' },
  { id: 'r_iron_axe', category: 'tools', outputId: 'iron_axe', outputCount: 1, ingredients: [{ itemId: 'wood', count: 2 }, { itemId: 'iron_ingot', count: 3 }], station: 'workbench' },
  { id: 'r_gold_pick', category: 'tools', outputId: 'gold_pickaxe', outputCount: 1, ingredients: [{ itemId: 'wood', count: 2 }, { itemId: 'gold_ingot', count: 3 }], station: 'workbench' },

  // Survival & Food
  { id: 'r_campfire', category: 'survival', outputId: 'campfire', outputCount: 1, ingredients: [{ itemId: 'wood', count: 4 }, { itemId: 'stone', count: 2 }] },
  { id: 'r_torch', category: 'survival', outputId: 'torch', outputCount: 4, ingredients: [{ itemId: 'wood', count: 1 }, { itemId: 'coal', count: 1 }] },
  { id: 'r_bread', category: 'survival', outputId: 'bread', outputCount: 1, ingredients: [{ itemId: 'wheat', count: 3 }] },
  { id: 'r_cooked_meat', category: 'survival', outputId: 'cooked_meat', outputCount: 1, ingredients: [{ itemId: 'raw_meat', count: 1 }], station: 'campfire' },
  { id: 'r_grilled_fish', category: 'survival', outputId: 'grilled_fish', outputCount: 1, ingredients: [{ itemId: 'fish', count: 1 }], station: 'campfire' },
  { id: 'r_pumpkin_soup', category: 'survival', outputId: 'pumpkin_soup', outputCount: 1, ingredients: [{ itemId: 'pumpkin', count: 1 }, { itemId: 'milk', count: 1 }] },
  { id: 'r_carrot_stew', category: 'survival', outputId: 'carrot_stew', outputCount: 1, ingredients: [{ itemId: 'carrot', count: 2 }, { itemId: 'potato', count: 1 }] },
  { id: 'r_tonic', category: 'survival', outputId: 'healing_potion', outputCount: 1, ingredients: [{ itemId: 'crystal_shard', count: 1 }, { itemId: 'sunflower', count: 1 }] },

  // Shelter & Base
  { id: 'r_workbench', category: 'building', outputId: 'workbench', outputCount: 1, ingredients: [{ itemId: 'wood', count: 4 }] },
  { id: 'r_furnace', category: 'building', outputId: 'furnace', outputCount: 1, ingredients: [{ itemId: 'stone', count: 8 }] },
  { id: 'r_chest', category: 'building', outputId: 'chest', outputCount: 1, ingredients: [{ itemId: 'wood', count: 6 }] },
  { id: 'r_bed', category: 'building', outputId: 'bed', outputCount: 1, ingredients: [{ itemId: 'wood', count: 4 }, { itemId: 'wool', count: 3 }] },
  { id: 'r_fence', category: 'building', outputId: 'fence', outputCount: 4, ingredients: [{ itemId: 'wood', count: 4 }] },
  { id: 'r_fence_gate', category: 'building', outputId: 'fence_gate_closed', outputCount: 1, ingredients: [{ itemId: 'wood', count: 3 }] },
  { id: 'r_door', category: 'building', outputId: 'door_closed', outputCount: 1, ingredients: [{ itemId: 'wood', count: 4 }] },
  { id: 'r_bridge', category: 'building', outputId: 'bridge', outputCount: 4, ingredients: [{ itemId: 'wood', count: 4 }] },
  { id: 'r_mine_ladder', category: 'building', outputId: 'cliff_ladder', outputCount: 4, ingredients: [{ itemId: 'wood', count: 4 }] },
  { id: 'r_coracle', category: 'survival', outputId: 'coracle', outputCount: 1, ingredients: [{ itemId: 'wood', count: 6 }] },
  { id: 'r_wood_wall', category: 'building', outputId: 'wood_wall', outputCount: 4, ingredients: [{ itemId: 'wood', count: 4 }] },
  { id: 'r_stone_wall', category: 'building', outputId: 'stone_wall', outputCount: 4, ingredients: [{ itemId: 'stone', count: 4 }] },
  { id: 'r_lantern', category: 'building', outputId: 'lantern', outputCount: 1, ingredients: [{ itemId: 'wood', count: 2 }, { itemId: 'iron_ingot', count: 1 }] },
  { id: 'r_anvil', category: 'building', outputId: 'anvil', outputCount: 1, ingredients: [{ itemId: 'iron_ingot', count: 4 }] },
  { id: 'r_signpost', category: 'building', outputId: 'signpost', outputCount: 1, ingredients: [{ itemId: 'wood', count: 2 }] },
];

export interface BarterTrade {
  id: string;
  giveItem: string;
  giveCount: number;
  getItem: string;
  getCount: number;
}

export const NPC_TRADES: Record<string, BarterTrade[]> = {
  merchant: [
    { id: 't_wood_coin', giveItem: 'wood', giveCount: 8, getItem: 'coin', getCount: 10 },
    { id: 't_wheat_coin', giveItem: 'wheat', giveCount: 4, getItem: 'coin', getCount: 12 },
    { id: 't_coin_seeds', giveItem: 'coin', giveCount: 6, getItem: 'seeds_pumpkin', getCount: 3 },
    { id: 't_coin_tonic', giveItem: 'coin', giveCount: 20, getItem: 'healing_potion', getCount: 1 },
  ],
  farmer: [
    { id: 't_carrot_coin', giveItem: 'carrot', giveCount: 3, getItem: 'coin', getCount: 9 },
    { id: 't_coin_wheat_s', giveItem: 'coin', giveCount: 4, getItem: 'seeds_wheat', getCount: 4 },
    { id: 't_coin_carrot_s', giveItem: 'coin', giveCount: 5, getItem: 'seeds_carrot', getCount: 3 },
    { id: 't_coin_sunflower_s', giveItem: 'coin', giveCount: 8, getItem: 'seeds_sunflower', getCount: 2 },
  ],
  blacksmith: [
    { id: 't_iron_coin', giveItem: 'iron_ore', giveCount: 3, getItem: 'coin', getCount: 12 },
    { id: 't_coin_iron_ingot', giveItem: 'coin', giveCount: 10, getItem: 'iron_ingot', getCount: 2 },
    { id: 't_coin_iron_sword', giveItem: 'coin', giveCount: 25, getItem: 'iron_sword', getCount: 1 },
    { id: 't_coin_lantern', giveItem: 'coin', giveCount: 12, getItem: 'lantern', getCount: 1 },
  ],
  fisher: [
    { id: 't_fish_coin', giveItem: 'fish', giveCount: 2, getItem: 'coin', getCount: 12 },
    { id: 't_coin_grilled', giveItem: 'coin', giveCount: 10, getItem: 'grilled_fish', getCount: 2 },
  ],
  default: [
    { id: 't_stone_coin', giveItem: 'stone', giveCount: 6, getItem: 'coin', getCount: 8 },
    { id: 't_coin_bread', giveItem: 'coin', giveCount: 8, getItem: 'bread', getCount: 2 },
  ],
};

export interface QuestDef {
  id: string;
  title: string;
  goal: number;
  rewardItem: string;
  rewardCount: number;
}

export const STARTER_QUESTS: QuestDef[] = [
  { id: 'q_chop_tree', title: 'Chop a Tree', goal: 1, rewardItem: 'coin', rewardCount: 10 },
  { id: 'q_mine_block', title: 'Mine 3 Stone/Blocks', goal: 3, rewardItem: 'coal', rewardCount: 4 },
  { id: 'q_craft_item', title: 'Craft an Item', goal: 1, rewardItem: 'bread', rewardCount: 2 },
  { id: 'q_plant_crop', title: 'Plant & Harvest a Crop', goal: 1, rewardItem: 'seeds_pumpkin', rewardCount: 3 },
  { id: 'q_catch_fish', title: 'Catch a Fish', goal: 1, rewardItem: 'coin', rewardCount: 15 },
  { id: 'q_build_block', title: 'Place 5 Building Blocks', goal: 5, rewardItem: 'torch', rewardCount: 4 },
  { id: 'q_talk_npc', title: 'Talk to a Villager', goal: 1, rewardItem: 'seeds_carrot', rewardCount: 3 },
];
