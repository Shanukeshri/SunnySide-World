/**
 * SurvivalRenderer.ts - High-Performance Canvas 2D World Renderer
 *
 * Fixes:
 * - Proper real sprite rendering for all 16 house types from houses.png.
 * - Complete tileset crops including rotated shore corners, sand, paths, and fences (no weird blocks).
 * - Real rock sprite from Elements/Crops/rock.png and aspect-scaled trees/bushes.
 * - Complete village rendering: fences, troughs, crates, wild flowers, mushrooms, tilled soil, and crops.
 * - Zero sub-pixel gaps: mathematically contiguous tile rendering with lush grass base.
 * - Character (Player) & Village NPCs sized equally to wildlife animals (cows/sheep) with animated walking & hairstyles.
 * - Dynamic night radial lighting and smooth pixel-art camera.
 */

import { SurvivalEngine, ITEM_CATALOG } from "./SurvivalEngine";
import {
  LifeformRenderer,
  HUMAN_ANIMATIONS,
} from "../lifeforms/LifeformRenderer";
import { CHUNK_SIZE } from "./WorldManager";
import { ResourceNode, PlacedStructure, Placed3DBlock, EnemyEntity, DroppedItem } from "./GameTypes";
import { DetailedHouseRenderer } from "../generation/DetailedHouseRenderer";

const TILESET_PATH =
  "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Tileset/spr_tileset_sunnysideworld_16px.png";
const HOUSES_PATH = "/houses.png";
const SOIL_PATH = "/assets/crops/soil_04.png";
const TREES_AND_BUSHES_PATH = "/trees_and_bushes.png";
const ROCK_PATH =
  "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Elements/Crops/rock.png";
const WHEAT_PATH =
  "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Elements/Crops/wheat_02.png";

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const TILE_CROPS: Record<string, CropRect> = {
  // Grass variants (row 2, y=32)
  grass_textured_01: { x: 16, y: 32, w: 16, h: 16 },
  grass_textured_02: { x: 32, y: 32, w: 16, h: 16 },
  grass_textured_03: { x: 48, y: 32, w: 16, h: 16 },
  grass_textured_04: { x: 64, y: 32, w: 16, h: 16 },
  grass_textured_05: { x: 80, y: 32, w: 16, h: 16 },
  grass_textured_06: { x: 96, y: 32, w: 16, h: 16 },

  // Authentic Water River, Pond & Lake Autotiling (columns 22..32, rows 7..8)
  water_tile_01: { x: 352, y: 112, w: 16, h: 16 }, // Calm cyan water (tid 470)
  water_pond_center_01: { x: 352, y: 112, w: 16, h: 16 },
  water_depth_01: { x: 480, y: 128, w: 16, h: 16 }, // Water ripple variant (tid 542)
  water_depth_02: { x: 512, y: 128, w: 16, h: 16 }, // Water bubble variant (tid 544)

  // Diagonal water corner transitions (when water turns around a land corner):
  water_diag_nw: { x: 368, y: 112, w: 16, h: 16 }, // tid 471: Land NW, Water SE
  water_diag_ne: { x: 384, y: 112, w: 16, h: 16 }, // tid 472: Land NE, Water SW
  water_diag_sw: { x: 416, y: 112, w: 16, h: 16 }, // tid 474: Land SW, Water NE
  water_diag_se: { x: 352, y: 128, w: 16, h: 16 }, // tid 534: Land SE, Water NW

  // River & Pond Banks (placed on LAND bordering water):
  water_bank_n: { x: 400, y: 112, w: 16, h: 16 }, // tid 473: Land N, scallops face S into water
  water_bank_s: { x: 416, y: 128, w: 16, h: 16 }, // tid 538: Land S, scallops face N into water
  water_bank_w: { x: 432, y: 112, w: 16, h: 16 }, // tid 475: Land W, scallops face E into water
  water_bank_e: { x: 384, y: 128, w: 16, h: 16 }, // tid 536: Land E, scallops face W into water

  // Outer corners on LAND bordering water:
  water_corner_nw: { x: 464, y: 112, w: 16, h: 16 }, // tid 477: Land NW, water SE
  water_corner_ne: { x: 400, y: 128, w: 16, h: 16 }, // tid 537: Land NE, water SW
  water_corner_sw: { x: 432, y: 128, w: 16, h: 16 }, // tid 539: Land SW, water NE
  water_corner_se: { x: 448, y: 128, w: 16, h: 16 }, // tid 540: Land SE, water NW
  water_inner_nw: { x: 384, y: 112, w: 16, h: 16 },
  water_inner_ne: { x: 416, y: 112, w: 16, h: 16 },
  water_inner_sw: { x: 464, y: 128, w: 16, h: 16 },
  water_inner_se: { x: 368, y: 128, w: 16, h: 16 },

  // Water Wave Foam animation frames (y=304)
  water_foam_01: { x: 896, y: 304, w: 16, h: 16 },
  water_foam_02: { x: 912, y: 304, w: 16, h: 16 },
  water_foam_03: { x: 928, y: 304, w: 16, h: 16 },
  water_foam_04: { x: 944, y: 304, w: 16, h: 16 },
  water_foam_05: { x: 960, y: 304, w: 16, h: 16 },
  water_foam_06: { x: 976, y: 304, w: 16, h: 16 },

  // Authentic Dirt Path Autotiling (columns 1..11, rows 7..8)
  path_center: { x: 16, y: 112, w: 16, h: 16 },
  path_tile_01: { x: 16, y: 112, w: 16, h: 16 },
  dirt_tile_01: { x: 16, y: 112, w: 16, h: 16 },
  soil_04: { x: 3087, y: 3220, w: 16, h: 12 },
  carrot_04: { x: 2841, y: 3220, w: 10, h: 13 },
  sand_tile_01: { x: 80, y: 16, w: 16, h: 16 }, // tid 69: Pure sand
  sand_foam_h: { x: 320, y: 80, w: 16, h: 16 }, // tid 340: Sand shoreline wave foam
  sand_foam_c1: { x: 304, y: 80, w: 16, h: 16 }, // tid 339: Sand corner foam 1
  sand_foam_c2: { x: 304, y: 96, w: 16, h: 16 }, // tid 403: Sand corner foam 2
  stone_tile_01: { x: 720, y: 32, w: 16, h: 16 },

  // Authentic Native Dual-Grid Water <-> Sand Coastlines (zero rotation distortion)
  coast_sand_n: { x: 96, y: 512, w: 16, h: 16 }, // Sand North, Water South
  coast_sand_s: { x: 96, y: 448, w: 16, h: 16 }, // Sand South, Water North
  coast_sand_w: { x: 128, y: 480, w: 16, h: 16 }, // Sand West, Water East
  coast_sand_e: { x: 64, y: 480, w: 16, h: 16 }, // Sand East, Water West
  coast_corner_nw: { x: 112, y: 496, w: 16, h: 16 }, // Sand N & W, Water S & E
  coast_corner_ne: { x: 80, y: 496, w: 16, h: 16 }, // Sand N & E, Water S & W
  coast_corner_sw: { x: 112, y: 464, w: 16, h: 16 }, // Sand S & W, Water N & E
  coast_corner_se: { x: 80, y: 464, w: 16, h: 16 }, // Sand S & E, Water N & W
  coast_inner_nw: { x: 112, y: 512, w: 16, h: 16 }, // Land at NW diagonal
  coast_inner_ne: { x: 80, y: 512, w: 16, h: 16 }, // Land at NE diagonal
  coast_inner_sw: { x: 112, y: 448, w: 16, h: 16 }, // Land at SW diagonal
  coast_inner_se: { x: 80, y: 448, w: 16, h: 16 }, // Land at SE diagonal

  // Outer turn corners (where dirt road curves smoothly):
  path_corner_tl: { x: 32, y: 112, w: 16, h: 16 }, // tid 450: outer NW curve (Dirt goes S & E)
  path_corner_tr: { x: 48, y: 112, w: 16, h: 16 }, // tid 451: outer NE curve (Dirt goes S & W)
  path_corner_bl: { x: 80, y: 112, w: 16, h: 16 }, // tid 453: outer SW curve (Dirt goes N & E)
  path_corner_br: { x: 16, y: 128, w: 16, h: 16 }, // tid 513: outer SE curve (Dirt goes N & W)

  // Border fringes and dead-end caps:
  path_top: { x: 80, y: 128, w: 16, h: 16 }, // tid 517: North border (green at y=0..2)
  path_bottom: { x: 64, y: 112, w: 16, h: 16 }, // tid 452: South border (green at y=13..15)
  path_left: { x: 48, y: 128, w: 16, h: 16 }, // tid 515: West border (green at x=0..2)
  path_right: { x: 96, y: 112, w: 16, h: 16 }, // tid 454: East border (green at x=13..15)

  // Inner corner notches (when dirt is on multiple sides):
  path_notch_nw: { x: 112, y: 128, w: 16, h: 16 }, // tid 519: NW notch (green at x=0..2, y=0..1)
  path_notch_ne: { x: 96, y: 128, w: 16, h: 16 }, // tid 518: NE notch (green at x=13..15, y=0..1)
  path_notch_sw: { x: 64, y: 128, w: 16, h: 16 }, // tid 516: SW notch (green at x=0..2, y=14..15)
  path_notch_se: { x: 128, y: 112, w: 16, h: 16 }, // tid 456: SE notch (green at x=13..15, y=14..15)
  path_straight_h: { x: 48, y: 112, w: 16, h: 16 },
  path_straight_v: { x: 32, y: 128, w: 16, h: 16 },

  // Path pebble scatter variations (columns 9..11, rows 7..8)
  path_pebble_01: { x: 144, y: 112, w: 16, h: 16 },
  path_pebble_02: { x: 160, y: 112, w: 16, h: 16 },
  path_pebble_03: { x: 176, y: 112, w: 16, h: 16 },
  path_pebble_04: { x: 144, y: 128, w: 16, h: 16 },
  path_pebble_05: { x: 160, y: 128, w: 16, h: 16 },

  // Cobblestone 3x3 autotile (x: 704..736, y: 16..48)
  cobble_tl: { x: 704, y: 16, w: 16, h: 16 },
  cobble_t: { x: 720, y: 16, w: 16, h: 16 },
  cobble_tr: { x: 736, y: 16, w: 16, h: 16 },
  cobble_l: { x: 704, y: 32, w: 16, h: 16 },
  cobble_c: { x: 720, y: 32, w: 16, h: 16 },
  cobble_r: { x: 736, y: 32, w: 16, h: 16 },
  cobble_bl: { x: 704, y: 48, w: 16, h: 16 },
  cobble_b: { x: 720, y: 48, w: 16, h: 16 },
  cobble_br: { x: 736, y: 48, w: 16, h: 16 },

  // Authentic Wooden Bridges (over water)
  bridge_wood_h: { x: 608, y: 80, w: 16, h: 16 },
  bridge_wood_v: { x: 640, y: 80, w: 16, h: 16 },
  bridge_deck_h: { x: 608, y: 80, w: 16, h: 16 },
  bridge_deck_v: { x: 640, y: 80, w: 16, h: 16 },
  bridge_wood_h_ramp_l: { x: 592, y: 80, w: 16, h: 16 },
  bridge_wood_h_ramp_r: { x: 624, y: 80, w: 16, h: 16 },
  bridge_wood_v_ramp_n: { x: 640, y: 64, w: 16, h: 16 },
  bridge_wood_v_ramp_s: { x: 640, y: 96, w: 16, h: 16 },

  // Wooden Fences & Bridges
  fence_wood_h: { x: 624, y: 32, w: 16, h: 16 },
  fence_wood_v: { x: 640, y: 48, w: 16, h: 16 },
  fence_wood_corner: { x: 640, y: 32, w: 16, h: 16 },
  fence_wood_corner_tl: { x: 640, y: 32, w: 16, h: 16 },
  fence_wood_corner_tr: { x: 640, y: 32, w: 16, h: 16 },
  fence_wood_corner_bl: { x: 640, y: 32, w: 16, h: 16 },
  fence_wood_corner_br: { x: 640, y: 32, w: 16, h: 16 },
  fence_wood_post: { x: 640, y: 32, w: 16, h: 16 },
  fence_wood_gate: { x: 624, y: 0, w: 16, h: 16 },

  bridge_rail_top: { x: 336, y: 160, w: 16, h: 16 },
  bridge_rail_bottom: { x: 336, y: 192, w: 16, h: 16 },

  // Cliff Elevation Faces
  cliff_top: { x: 32, y: 64, w: 16, h: 16 },
  cliff_face: { x: 48, y: 64, w: 16, h: 16 },
  cliff_corner_l: { x: 16, y: 64, w: 16, h: 16 },
  cliff_corner_r: { x: 64, y: 64, w: 16, h: 16 },

  // Authentic Sunnyside 3D Cliff & Elevation Autotiling
  cliff_overhang_s: { x: 80, y: 64, w: 16, h: 16 }, // TID 261: South straight overhang
  cliff_overhang_sw: { x: 96, y: 64, w: 16, h: 16 }, // TID 262: SW corner overhang
  cliff_overhang_se: { x: 112, y: 64, w: 16, h: 16 }, // TID 263: SE corner overhang
  cliff_face_center: { x: 176, y: 64, w: 16, h: 16 }, // TID 267: South cliff face wall
  cliff_face_variant: { x: 176, y: 48, w: 16, h: 16 }, // TID 203: South cliff face texture variant
  cliff_face_west: { x: 160, y: 64, w: 16, h: 16 }, // TID 266: West cliff face bevel edge
  cliff_face_east: { x: 192, y: 64, w: 16, h: 16 }, // TID 268: East cliff face shadow edge
  cliff_base_sw: { x: 160, y: 80, w: 16, h: 16 }, // TID 330: SW cliff base
  cliff_base_se: { x: 192, y: 80, w: 16, h: 16 }, // TID 332: SE cliff base
  cliff_inner_nw: { x: 160, y: 96, w: 16, h: 16 }, // TID 394: Inner NW notch
  cliff_inner_ne: { x: 192, y: 96, w: 16, h: 16 }, // TID 396: Inner NE notch
  cliff_grass_n: { x: 64, y: 48, w: 16, h: 16 }, // TID 196: North grass border
  cliff_grass_nw: { x: 128, y: 48, w: 16, h: 16 }, // TID 200: NW grass corner
  cliff_grass_ne: { x: 64, y: 64, w: 16, h: 16 }, // TID 260: NE grass corner
  cliff_grass_w: { x: 80, y: 48, w: 16, h: 16 }, // TID 197: West grass rim
  cliff_grass_e: { x: 48, y: 64, w: 16, h: 16 }, // TID 259: East grass rim
  cliff_ladder: { x: 592, y: 32, w: 16, h: 16 }, // TID 165: Wooden cliff ladder
};

const TREE_BUSH_CROPS: Record<string, CropRect> = {
  tree_01: { x: 10, y: 10, w: 50, h: 57 }, // Lush green oak tree
  tree_02: { x: 73, y: 10, w: 48, h: 57 }, // Tall slender birch/cypress tree
  tree_03: { x: 131, y: 11, w: 51, h: 56 }, // Broad dense canopy chestnut tree
  tree_04: { x: 10, y: 75, w: 49, h: 52 }, // Orchard apple tree with bright red apples
  tree_05: { x: 73, y: 75, w: 49, h: 52 }, // Golden autumn willow tree
  bush_01: { x: 133, y: 84, w: 46, h: 42 }, // Wild flowering bush with pink blossoms
  bush_02: { x: 12, y: 139, w: 47, h: 44 }, // Ripe red berry bush
  bush_03: { x: 72, y: 138, w: 48, h: 44 }, // Dense green foliage shrub
  bush_04: { x: 133, y: 135, w: 48, h: 47 }, // Bramble red berry hedge
};

// Standalone house crops from houses.png
const HOUSE_CROPS: Record<string, [number, number, number, number]> = {
  house_cottage_01: [89, 50, 215, 204],
  house_farmhouse_01: [435, 72, 292, 181],
  house_barn_01: [873, 38, 179, 212],
  house_workshop_01: [1186, 60, 274, 197],
  house_tavern_01: [74, 270, 228, 210],
  house_shop_01: [444, 307, 280, 174],
  house_windmill_01: [1198, 545, 258, 158],
  house_mansion_01: [67, 734, 240, 227],
  house_cabin_01: [457, 769, 262, 198],
  house_castle_01: [841, 734, 231, 232],
  house_chapel_01: [854, 273, 227, 206],
  house_stable_01: [1198, 303, 254, 180],
  house_warehouse_01: [80, 490, 208, 212],
  house_merchant_01: [445, 524, 283, 181],
  house_blacksmith_01: [877, 486, 182, 218],
  house_lighthouse_01: [1212, 787, 261, 181],
};

const SPRITE_DEFS: Record<string, { path: string; w: number; h: number }> = {
  farm_well: {
    path: "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_well/c3d011a3-e1d2-4f14-83d7-d21b9f689713.png",
    w: 20,
    h: 25,
  },
  farm_well_covered: {
    path: "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_well_covered/28ee3935-0d63-4141-b01a-2338fa50e040.png",
    w: 20,
    h: 40,
  },
  farm_trough: {
    path: "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_trough/e83dc18e-a89c-4aae-999e-4531c1c9bb02.png",
    w: 29,
    h: 16,
  },
  farm_waterbowl: {
    path: "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_waterbowl/fb5f5698-0641-4a29-aad1-d97504abe0d6.png",
    w: 8,
    h: 11,
  },
  farm_crate_01: {
    path: "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_crate_01/658157b4-7ff5-452e-9e1d-c4cad561928b.png",
    w: 16,
    h: 21,
  },
  farm_crate_02: {
    path: "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_crate_02/d9ac3d57-03c4-4730-98eb-600ee4457ee2.png",
    w: 16,
    h: 21,
  },
  farm_chest_closed: {
    path: "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_chest_01_closed/496b079e-4729-46a2-8b47-cff42b294c71.png",
    w: 16,
    h: 21,
  },
  small_rock_01: {
    path: "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Elements/Crops/rock.png",
    w: 10,
    h: 10,
  },
  flowers_wild_01: {
    path: "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_flowers_house_01/36388643-e82c-4037-97b4-3d1fa4cb65fb.png",
    w: 8,
    h: 18,
  },
  flowers_wild_02: {
    path: "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_flowers_house_02/93175c94-bed5-4a79-9562-232e8f9f075e.png",
    w: 12,
    h: 19,
  },
  mushrooms_deco_blue: {
    path: "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_mushroom_blue_01/28f072d2-4413-4dab-a4b7-7473337cd625.png",
    w: 16,
    h: 16,
  },
  mushrooms_deco_red: {
    path: "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_mushroom_red_01/32c3ffa9-6757-47f4-9800-5b7024450659.png",
    w: 16,
    h: 16,
  },
  acorn_deco_01: {
    path: "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_acron/ada48c07-f133-4861-ac13-16e671ac36cd.png",
    w: 10,
    h: 9,
  },
  truffle_deco_01: {
    path: "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_truffle/e6dbb225-174c-41bd-ab66-36e9fff04f0a.png",
    w: 10,
    h: 10,
  },
  ui_expression_love: {
    path: "/assets/ui/expression_love.png",
    w: 16,
    h: 16,
  },
  ui_expression_chat: {
    path: "/assets/ui/expression_chat.png",
    w: 16,
    h: 16,
  },
  ui_expression_alerted: {
    path: "/assets/ui/expression_alerted.png",
    w: 16,
    h: 16,
  },
  ui_expression_working: {
    path: "/assets/ui/expression_working.png",
    w: 16,
    h: 16,
  },
  ui_expression_stress: {
    path: "/assets/ui/expression_stress.png",
    w: 16,
    h: 16,
  },
  ui_happiness_01: {
    path: "/assets/ui/happiness_01.png",
    w: 16,
    h: 16,
  },
  ui_happiness_02: {
    path: "/assets/ui/happiness_02.png",
    w: 16,
    h: 16,
  },
  ui_happiness_03: {
    path: "/assets/ui/happiness_03.png",
    w: 16,
    h: 16,
  },
  ui_happiness_04: {
    path: "/assets/ui/happiness_04.png",
    w: 16,
    h: 16,
  },
  windmill: {
    path: "/assets/other/spr_deco_windmill_strip9.png",
    w: 112,
    h: 112,
  },
  windmill_shadow: {
    path: "/assets/other/spr_deco_windmillshadow_strip9.png",
    w: 112,
    h: 112,
  },
  coracle: {
    path: "/assets/other/spr_deco_coracle_strip4.png",
    w: 48,
    h: 37,
  },
  coracle_land: {
    path: "/assets/other/spr_deco_coracle_land.png",
    w: 48,
    h: 37,
  },
  fire_vfx: {
    path: "/assets/vfx/spr_deco_fire_01_strip4.png",
    w: 5,
    h: 10,
  },
  chimney_smoke: {
    path: "/assets/vfx/chimneysmoke_01_strip30.png",
    w: 15,
    h: 37,
  },
  mushroom_blue_strip: {
    path: "/assets/plants/spr_deco_mushroom_blue_01_strip4.png",
    w: 16,
    h: 16,
  },
  mushroom_red_strip: {
    path: "/assets/plants/spr_deco_mushroom_red_01_strip4.png",
    w: 16,
    h: 16,
  },
  goblin_idle: {
    path: "/assets/characters/goblin/spr_idle_strip9.png",
    w: 96,
    h: 64,
  },
  goblin_walk: {
    path: "/assets/characters/goblin/spr_walk_strip8.png",
    w: 96,
    h: 64,
  },
  goblin_axe: {
    path: "/assets/characters/goblin/spr_axe_strip10.png",
    w: 96,
    h: 64,
  },
  goblin_attack: {
    path: "/assets/characters/goblin/spr_attack_strip10.png",
    w: 96,
    h: 64,
  },
  skeleton_idle: {
    path: "/assets/characters/skeleton/skeleton_idle_strip6.png",
    w: 96,
    h: 64,
  },
  skeleton_walk: {
    path: "/assets/characters/skeleton/skeleton_walk_strip8.png",
    w: 96,
    h: 64,
  },
  skeleton_attack: {
    path: "/assets/characters/skeleton/skeleton_attack_strip7.png",
    w: 96,
    h: 64,
  },
  ui_journal_detail: {
    path: "/assets/diary/UI_Panel_DetailView.png",
    w: 300,
    h: 400,
  },
  ui_journal_item: {
    path: "/assets/diary/UI_Panel_ItemArea.png",
    w: 300,
    h: 400,
  },
};

function getCropPath(cropId: string): string | null {
  if (!cropId) return null;
  if (cropId.includes("_stage_")) {
    const parts = cropId.replace("crop_", "").split("_stage_");
    const name = parts[0];
    const stage = parts[1].padStart(2, "0");
    return `/assets/crops/${name}_${stage}.png`;
  }
  if (cropId.match(/_[0-9]{2}$/)) {
    return `/assets/crops/${cropId.replace("crop_", "")}.png`;
  }
  return `/assets/crops/${cropId}_04.png`;
}

export class SurvivalRenderer {
  private tilesetImg: HTMLImageElement | null = null;
  private housesImg: HTMLImageElement | null = null;
  private treeBushImg: HTMLImageElement | null = null;
  private decoTree1Img: HTMLImageElement | null = null;
  private decoTree2Img: HTMLImageElement | null = null;
  private rockImg: HTMLImageElement | null = null;
  private wheatImg: HTMLImageElement | null = null;
  private soilImg: HTMLImageElement | null = null;
  private itemDiscImg: HTMLImageElement | null = null;
  private spriteImages: Map<string, HTMLImageElement> = new Map();
  private nightCanvas: HTMLCanvasElement | null = null;

  private detailedHouseRenderer = new DetailedHouseRenderer(16);

  public lifeformRenderer: LifeformRenderer;
  public zoom = 2.2;
  public readonly baseTileSize = 16;
  public isWorldGenMode = false;
  public isMenuMode = false;

  // Smooth fluid inertial camera tracking
  public cameraX = 22;
  public cameraY = 18;
  public camVx = 0;
  public camVy = 0;

  // Offscreen terrain chunk cache for locked 60 FPS performance
  private terrainChunkCache = new Map<string, { canvas: HTMLCanvasElement; lastUsed: number }>();

  public clearTerrainCache() {
    this.terrainChunkCache.clear();
  }

  public invalidateTerrainAt(tx: number, ty: number) {
    const CHUNK_SIZE = 16;
    const cx = Math.floor(tx / CHUNK_SIZE);
    const cy = Math.floor(ty / CHUNK_SIZE);
    this.terrainChunkCache.delete(`${cx},${cy}`);
    if (tx % CHUNK_SIZE === 0) this.terrainChunkCache.delete(`${cx - 1},${cy}`);
    if (tx % CHUNK_SIZE === CHUNK_SIZE - 1) this.terrainChunkCache.delete(`${cx + 1},${cy}`);
    if (ty % CHUNK_SIZE === 0) this.terrainChunkCache.delete(`${cx},${cy - 1}`);
    if (ty % CHUNK_SIZE === CHUNK_SIZE - 1) this.terrainChunkCache.delete(`${cx},${cy + 1}`);
  }

  public snapCameraTo(x: number, y: number) {
    this.cameraX = x;
    this.cameraY = y;
    this.camVx = 0;
    this.camVy = 0;
  }

  constructor() {
    this.lifeformRenderer = new LifeformRenderer();
    this.loadImages();
  }

  private loadImages() {
    this.tilesetImg = this.loadImage(TILESET_PATH);
    if (this.tilesetImg) {
      this.tilesetImg.addEventListener("load", () => {
        this.clearTerrainCache();
      });
    }
    this.housesImg = this.loadImage(HOUSES_PATH);
    this.treeBushImg = this.loadImage(TREES_AND_BUSHES_PATH);
    this.decoTree1Img = this.loadImage("/assets/plants/spr_deco_tree_01_strip4.png");
    this.decoTree2Img = this.loadImage("/assets/plants/spr_deco_tree_02_strip4.png");
    this.rockImg = this.loadImage(ROCK_PATH);
    this.wheatImg = this.loadImage(WHEAT_PATH);
    this.soilImg = this.loadImage(SOIL_PATH);
    this.itemDiscImg = this.loadImage("/assets/ui/itemdisc_01.png");

    this.detailedHouseRenderer.preloadAssets();

    // Preload prop sprites
    for (const [key, def] of Object.entries(SPRITE_DEFS)) {
      this.spriteImages.set(key, this.loadImage(def.path));
    }

    // Preload item sprites for hotbar & held items
    for (const [id, def] of Object.entries(ITEM_CATALOG)) {
      if ((def as any).spritePath) {
        this.getItemSprite(id);
      }
    }
  }

  private loadImage(src: string): HTMLImageElement {
    const img = new Image();
    img.src = src;
    return img;
  }

  private getSpriteImage(key: string): HTMLImageElement | null {
    const img = this.spriteImages.get(key);
    if (img && img.complete && img.naturalWidth > 0) return img;
    return null;
  }

  private getCropImage(cropId: string): HTMLImageElement | null {
    const path = getCropPath(cropId);
    if (!path) return null;
    let img = this.spriteImages.get(path);
    if (!img) {
      img = this.loadImage(path);
      this.spriteImages.set(path, img);
    }
    if (img.complete && img.naturalWidth > 0) return img;
    return null;
  }

  private itemSprites: Map<string, HTMLImageElement> = new Map();

  public getItemSprite(itemId: string): HTMLImageElement | null {
    if (this.itemSprites.has(itemId)) {
      return this.itemSprites.get(itemId)!;
    }
    const def = (ITEM_CATALOG as any)[itemId];
    const path = def?.spritePath;
    if (!path) return null;
    const img = this.loadImage(path);
    this.itemSprites.set(itemId, img);
    return img;
  }

  private renderTerrainChunk(
    ctx: CanvasRenderingContext2D,
    engine: SurvivalEngine,
    chunkX: number,
    chunkY: number,
    chunkSize: number,
  ) {
    if (!this.tilesetImg || !this.tilesetImg.complete) return;
    const startX = chunkX * chunkSize;
    const startY = chunkY * chunkSize;
    const tileSize = this.baseTileSize; // 16

    for (let ty = startY; ty < startY + chunkSize; ty++) {
      for (let tx = startX; tx < startX + chunkSize; tx++) {
        const destX = (tx - startX) * tileSize;
        const destY = (ty - startY) * tileSize;
        const tileW = tileSize;
        const tileH = tileSize;

        const tile = engine.worldManager.getTile(tx, ty);

        // 1. Organic Procedural Base Grass Scatter (eliminates grid monotony)
        const grassVariantKey = engine.worldManager.getGrassScatterVariant(tx, ty);
        const grassCrop = TILE_CROPS[grassVariantKey] || TILE_CROPS["grass_textured_01"];
        ctx.drawImage(
          this.tilesetImg,
          grassCrop.x,
          grassCrop.y,
          grassCrop.w,
          grassCrop.h,
          destX,
          destY,
          tileW,
          tileH,
        );

        // 2. Pure Calm Cyan Water & River/Pond Autotiling with Wave Foam Overlay
        if (tile.isWater && !tile.isBridge && !tile.terrain.startsWith("bridge_")) {
          const shore = engine.worldManager.getWaterShoreBitmask(tx, ty);
          const n = shore.hasWaterN;
          const e = shore.hasWaterE;
          const s = shore.hasWaterS;
          const w = shore.hasWaterW;

          // Base calm cyan water tile
          let waterCrop = TILE_CROPS["water_tile_01"];
          const rippleHash = Math.abs(Math.sin(tx * 31.17 + ty * 97.53) * 43758.5453);
          if (rippleHash > 0.88) {
            waterCrop = TILE_CROPS["water_depth_01"];
          } else if (rippleHash > 0.76) {
            waterCrop = TILE_CROPS["water_depth_02"];
          }

          ctx.drawImage(
            this.tilesetImg,
            waterCrop.x,
            waterCrop.y,
            waterCrop.w,
            waterCrop.h,
            destX,
            destY,
            tileW,
            tileH,
          );

          // Shoreline autotiling overlay directly on the water tile (Pixel-perfect Sunnyside autotiling)
          if (shore.isShore) {
            const nwTile = engine.worldManager.getTile(tx - 1, ty - 1);
            const neTile = engine.worldManager.getTile(tx + 1, ty - 1);
            const swTile = engine.worldManager.getTile(tx - 1, ty + 1);
            const seTile = engine.worldManager.getTile(tx + 1, ty + 1);

            // 1. Outer corners (where two adjacent cardinal directions are land)
            const isCornerNW = !n && !w && (s || e);
            const isCornerNE = !n && !e && (s || w);
            const isCornerSW = !s && !w && (n || e);
            const isCornerSE = !s && !e && (n || w);

            if (isCornerNW) {
              const c = TILE_CROPS["coast_corner_nw"];
              ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
            } else if (isCornerNE) {
              const c = TILE_CROPS["coast_corner_ne"];
              ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
            } else if (isCornerSW) {
              const c = TILE_CROPS["coast_corner_sw"];
              ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
            } else if (isCornerSE) {
              const c = TILE_CROPS["coast_corner_se"];
              ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
            } else {
              // Straight edges:
              if (!n) {
                const c = TILE_CROPS["coast_sand_n"];
                ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
              }
              if (!s) {
                const c = TILE_CROPS["coast_sand_s"];
                ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
              }
              if (!w) {
                const c = TILE_CROPS["coast_sand_w"];
                ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
              }
              if (!e) {
                const c = TILE_CROPS["coast_sand_e"];
                ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
              }
            }

            // 2. Inner diagonal corner wave foam (cardinal sides are water, but diagonal neighbor is land):
            const isLand = (t: any) => !t || (!t.isWater && !t.isBridge && !t.terrain?.startsWith("bridge_"));
            if (n && w && isLand(nwTile)) {
              const c = TILE_CROPS["coast_inner_nw"];
              ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
            }
            if (n && e && isLand(neTile)) {
              const c = TILE_CROPS["coast_inner_ne"];
              ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
            }
            if (s && w && isLand(swTile)) {
              const c = TILE_CROPS["coast_inner_sw"];
              ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
            }
            if (s && e && isLand(seTile)) {
              const c = TILE_CROPS["coast_inner_se"];
              ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
            }
          }
        }
        // 2.5 Multi-Layer 3D Wooden Bridges & Platforms directly over water
        else if (tile.isBridge || tile.terrain.startsWith("bridge_")) {
          // 1. Water underneath
          let waterCrop = TILE_CROPS["water_tile_01"];
          const rippleHash = Math.abs(Math.sin(tx * 31.17 + ty * 97.53) * 43758.5453);
          if (rippleHash > 0.88) {
            waterCrop = TILE_CROPS["water_depth_01"];
          } else if (rippleHash > 0.76) {
            waterCrop = TILE_CROPS["water_depth_02"];
          }
          ctx.drawImage(
            this.tilesetImg,
            waterCrop.x,
            waterCrop.y,
            waterCrop.w,
            waterCrop.h,
            destX,
            destY,
            tileW,
            tileH,
          );

          const isB = (t: any) => t && (t.isBridge || t.terrain?.startsWith("bridge_"));
          const northTile = engine.worldManager.getTile(tx, ty - 1);
          const southTile = engine.worldManager.getTile(tx, ty + 1);
          const westTile = engine.worldManager.getTile(tx - 1, ty);
          const eastTile = engine.worldManager.getTile(tx + 1, ty);

          const hasBN = isB(northTile);
          const hasBS = isB(southTile);
          const hasBW = isB(westTile);
          const hasBE = isB(eastTile);

          // 2. Soft Drop Shadows on water directly under and extending onto adjacent water
          ctx.fillStyle = "rgba(3, 14, 26, 0.42)";
          ctx.fillRect(destX, destY, tileW, tileH);
          if (!hasBE) {
            ctx.fillRect(destX + tileW, destY + 1, 2, tileH + 1);
          }
          if (!hasBS) {
            ctx.fillRect(destX + 1, destY + tileH - 1, tileW + 1, 2);
          }
          if (!hasBE && !hasBS) {
            ctx.fillRect(destX + tileW, destY + tileH, 2, 2);
          }

          // 3. Elevated Wooden Plank Deck
          const deckOffsetY = -1;
          const isHorizontalSpan = (hasBW || hasBE) && !hasBN && !hasBS;
          const bridgeCrop = isHorizontalSpan
            ? TILE_CROPS["bridge_wood_v"]
            : TILE_CROPS["bridge_wood_h"];

          if (bridgeCrop) {
            ctx.drawImage(
              this.tilesetImg,
              bridgeCrop.x,
              bridgeCrop.y,
              bridgeCrop.w,
              bridgeCrop.h,
              destX,
              destY + deckOffsetY,
              tileW,
              tileH,
            );
          }

          // 4. 3D Front Timber Fascia Rim along south edge
          if (!hasBS) {
            const fy = destY + tileH + deckOffsetY;
            ctx.fillStyle = "#451a03";
            ctx.fillRect(destX, fy, tileW, 2);
            ctx.fillStyle = "#b45309";
            ctx.fillRect(destX, fy, tileW, 1);
          }

          // 5. Timber curb rails along exposed edges
          if (!hasBW) {
            ctx.fillStyle = "#78350f";
            ctx.fillRect(destX, destY + deckOffsetY, 1, tileH);
          }
          if (!hasBE) {
            ctx.fillStyle = "#78350f";
            ctx.fillRect(destX + tileW - 1, destY + deckOffsetY, 1, tileH);
          }
          if (!hasBN) {
            ctx.fillStyle = "#78350f";
            ctx.fillRect(destX, destY + deckOffsetY, tileW, 1);
          }

          // 6. Wooden Stilts / Pilings dipping into water
          const stiltW = Math.max(2, Math.round(tileW * 0.18));
          const stiltH = Math.max(5, Math.round(tileH * 0.42));

          const drawStilt = (px: number, py: number) => {
            ctx.fillStyle = "rgba(2, 10, 20, 0.55)";
            ctx.fillRect(px + 1, py + 1, stiltW + 1, stiltH + 1);
            ctx.fillStyle = "#2d1204";
            ctx.fillRect(px, py, stiltW, stiltH);
            ctx.fillStyle = "#78350f";
            ctx.fillRect(px + 1, py, Math.max(1, stiltW - 1), stiltH);
          };

          if (!hasBS) {
            if (!hasBW) drawStilt(destX + 1, destY + tileH - 1);
            if (!hasBE) drawStilt(destX + tileW - stiltW - 1, destY + tileH - 1);
            if (hasBW && hasBE) drawStilt(destX + Math.round(tileW * 0.5 - stiltW / 2), destY + tileH - 1);
          }
        }
        // 3. Connected Dirt Pathways & Cobblestone Highways
        else if (
          tile.isRoad ||
          tile.terrain.startsWith("path_") ||
          tile.terrain.startsWith("dirt_") ||
          tile.terrain.startsWith("stone_cobble")
        ) {
          const roadInfo = engine.worldManager.getRoadNeighbors(tx, ty);
          const roadMask = roadInfo.bitmask;

          if (tile.terrain.startsWith("stone_cobble")) {
            let cobbleCrop = TILE_CROPS["cobble_c"];
            if (roadMask === 3) cobbleCrop = TILE_CROPS["cobble_tr"];
            else if (roadMask === 6) cobbleCrop = TILE_CROPS["cobble_br"];
            else if (roadMask === 12) cobbleCrop = TILE_CROPS["cobble_bl"];
            else if (roadMask === 9) cobbleCrop = TILE_CROPS["cobble_tl"];
            else cobbleCrop = TILE_CROPS["cobble_c"];

            ctx.drawImage(
              this.tilesetImg,
              cobbleCrop.x,
              cobbleCrop.y,
              cobbleCrop.w,
              cobbleCrop.h,
              destX,
              destY,
              tileW,
              tileH,
            );
          } else {
            const hash = Math.abs(Math.sin(tx * 31.17 + ty * 97.53) * 43758.5453);
            let dirtCrop = TILE_CROPS["path_center"];
            const v = Math.floor(hash * 10);
            if (v === 1) dirtCrop = TILE_CROPS["path_pebble_01"];
            else if (v === 2) dirtCrop = TILE_CROPS["path_pebble_02"];
            else if (v === 3) dirtCrop = TILE_CROPS["path_pebble_03"];
            else if (v === 4) dirtCrop = TILE_CROPS["path_pebble_04"];
            else if (v === 5) dirtCrop = TILE_CROPS["path_pebble_05"];

            const n = roadInfo.n;
            const s = roadInfo.s;
            const w = roadInfo.w;
            const e = roadInfo.e;
            const ne = roadInfo.ne;
            const nw = roadInfo.nw;
            const se = roadInfo.se;
            const sw = roadInfo.sw;

            const is_corner_tl = !n && !w && (s || sw) && (e || ne);
            const is_corner_tr = !n && !e && (s || se) && (w || nw);
            const is_corner_bl = !s && !w && (n || nw) && (e || se);
            const is_corner_br = !s && !e && (n || ne) && (w || sw);

            if (is_corner_tl) {
              const c = TILE_CROPS["path_corner_tl"];
              ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
            } else if (is_corner_tr) {
              const c = TILE_CROPS["path_corner_tr"];
              ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
            } else if (is_corner_bl) {
              const c = TILE_CROPS["path_corner_bl"];
              ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
            } else if (is_corner_br) {
              const c = TILE_CROPS["path_corner_br"];
              ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
            } else {
              ctx.drawImage(
                this.tilesetImg,
                dirtCrop.x,
                dirtCrop.y,
                dirtCrop.w,
                dirtCrop.h,
                destX,
                destY,
                tileW,
                tileH,
              );

              if (!n) {
                const c = TILE_CROPS["path_top"];
                ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
              }
              if (!s) {
                const c = TILE_CROPS["path_bottom"];
                ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
              }
              if (!w) {
                const c = TILE_CROPS["path_left"];
                ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
              }
              if (!e) {
                const c = TILE_CROPS["path_right"];
                ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
              }

              if (n && e && !roadInfo.ne) {
                const c = TILE_CROPS["path_notch_ne"];
                ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
              }
              if (n && w && !roadInfo.nw) {
                const c = TILE_CROPS["path_notch_nw"];
                ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
              }
              if (s && e && !roadInfo.se) {
                const c = TILE_CROPS["path_notch_se"];
                ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
              }
              if (s && w && !roadInfo.sw) {
                const c = TILE_CROPS["path_notch_sw"];
                ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
              }
            }
          }
        }
        // 4. Sand Shorelines & Beaches with Seamless Grass Fringe Autotiling
        else if (tile.terrain === "sand_tile_01") {
          const crop = TILE_CROPS["sand_tile_01"];
          ctx.drawImage(
            this.tilesetImg,
            crop.x,
            crop.y,
            crop.w,
            crop.h,
            destX,
            destY,
            tileW,
            tileH,
          );

          const nTile = engine.worldManager.getTile(tx, ty - 1);
          const sTile = engine.worldManager.getTile(tx, ty + 1);
          const wTile = engine.worldManager.getTile(tx - 1, ty);
          const eTile = engine.worldManager.getTile(tx + 1, ty);

          const isGrass = (t: any) => t && !t.isWater && t.terrain !== "sand_tile_01";

          if (isGrass(nTile)) {
            const c = TILE_CROPS["path_top"];
            ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
          }
          if (isGrass(sTile)) {
            const c = TILE_CROPS["path_bottom"];
            ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
          }
          if (isGrass(wTile)) {
            const c = TILE_CROPS["path_left"];
            ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
          }
          if (isGrass(eTile)) {
            const c = TILE_CROPS["path_right"];
            ctx.drawImage(this.tilesetImg, c.x, c.y, c.w, c.h, destX, destY, tileW, tileH);
          }
        }
        // 5. Land Grassland bordering Water (Seamless River & Pond Banks)
        else {
          const shore = engine.worldManager.getWaterShoreBitmask(tx, ty);
          if (shore.isShore) {
            if (shore.hasWaterS && shore.hasWaterE) {
              const bc = TILE_CROPS["water_corner_nw"];
              ctx.drawImage(this.tilesetImg, bc.x, bc.y, bc.w, bc.h, destX, destY, tileW, tileH);
            } else if (shore.hasWaterS && shore.hasWaterW) {
              const bc = TILE_CROPS["water_corner_ne"];
              ctx.drawImage(this.tilesetImg, bc.x, bc.y, bc.w, bc.h, destX, destY, tileW, tileH);
            } else if (shore.hasWaterN && shore.hasWaterE) {
              const bc = TILE_CROPS["water_corner_sw"];
              ctx.drawImage(this.tilesetImg, bc.x, bc.y, bc.w, bc.h, destX, destY, tileW, tileH);
            } else if (shore.hasWaterN && shore.hasWaterW) {
              const bc = TILE_CROPS["water_corner_se"];
              ctx.drawImage(this.tilesetImg, bc.x, bc.y, bc.w, bc.h, destX, destY, tileW, tileH);
            } else if (shore.hasWaterS) {
              const bc = TILE_CROPS["water_bank_n"];
              ctx.drawImage(this.tilesetImg, bc.x, bc.y, bc.w, bc.h, destX, destY, tileW, tileH);
            } else if (shore.hasWaterN) {
              const bc = TILE_CROPS["water_bank_s"];
              ctx.drawImage(this.tilesetImg, bc.x, bc.y, bc.w, bc.h, destX, destY, tileW, tileH);
            } else if (shore.hasWaterE) {
              const bc = TILE_CROPS["water_bank_w"];
              ctx.drawImage(this.tilesetImg, bc.x, bc.y, bc.w, bc.h, destX, destY, tileW, tileH);
            } else if (shore.hasWaterW) {
              const bc = TILE_CROPS["water_bank_e"];
              ctx.drawImage(this.tilesetImg, bc.x, bc.y, bc.w, bc.h, destX, destY, tileW, tileH);
            }
          }
        }
      }
    }

    // 6. 3D Elevation Cliffs, Overhangs, Side Bevels & Depth Shading
    for (let ty = startY; ty < startY + chunkSize; ty++) {
      for (let tx = startX; tx < startX + chunkSize; tx++) {
        const destX = (tx - startX) * tileSize;
        const destY = (ty - startY) * tileSize;
        const tileW = tileSize;
        const tileH = tileSize;

        const tile = engine.worldManager.getTile(tx, ty);
        const curElev = tile.elevation || 1;

        const nTile = engine.worldManager.getTile(tx, ty - 1);
        const sTile = engine.worldManager.getTile(tx, ty + 1);
        const wTile = engine.worldManager.getTile(tx - 1, ty);
        const eTile = engine.worldManager.getTile(tx + 1, ty);

        const nElev = nTile.elevation || 1;
        const sElev = sTile.elevation || 1;
        const wElev = wTile.elevation || 1;
        const eElev = eTile.elevation || 1;

        // A. Vertical 3D Cliff Face (Lower tile facing North toward high tile receives vertical cliff wall face)
        if (nElev > curElev) {
          const nwTile = engine.worldManager.getTile(tx - 1, ty - 1);
          const neTile = engine.worldManager.getTile(tx + 1, ty - 1);
          const nwElev = nwTile.elevation || 1;
          const neElev = neTile.elevation || 1;

          let faceCrop = ((tx + ty) % 2 === 0) ? TILE_CROPS["cliff_face_center"] : TILE_CROPS["cliff_face_variant"];
          if (nwElev <= curElev && wElev <= curElev) {
            faceCrop = TILE_CROPS["cliff_face_west"];
          } else if (neElev <= curElev && eElev <= curElev) {
            faceCrop = TILE_CROPS["cliff_face_east"];
          }
          ctx.drawImage(this.tilesetImg, faceCrop.x, faceCrop.y, faceCrop.w, faceCrop.h, destX, destY, tileW, tileH);

          // Subtle ground contact shadow along base of cliff
          ctx.fillStyle = "rgba(10, 18, 12, 0.32)";
          ctx.fillRect(destX, destY + tileH - 2, tileW, 2);
        }

        // B. Southern Overhang Rim on elevated tile
        if (curElev > sElev) {
          const swTile = engine.worldManager.getTile(tx - 1, ty + 1);
          const seTile = engine.worldManager.getTile(tx + 1, ty + 1);
          const swElev = swTile.elevation || 1;
          const seElev = seTile.elevation || 1;

          let overhangCrop = TILE_CROPS["cliff_overhang_s"];
          if (curElev > wElev && sElev === swElev) {
            overhangCrop = TILE_CROPS["cliff_overhang_sw"];
          } else if (curElev > eElev && sElev === seElev) {
            overhangCrop = TILE_CROPS["cliff_overhang_se"];
          }
          ctx.drawImage(this.tilesetImg, overhangCrop.x, overhangCrop.y, overhangCrop.w, overhangCrop.h, destX, destY, tileW, tileH);
        }

        // C. Shadow Boundary toward the side away from the camera angle (North / away from screen)
        // When higher terrain drops to lower terrain towards the North, the wall is hidden from camera view:
        // Lower tile receives only the shadow boundary cast by the elevated tier to its South.
        if (sElev > curElev) {
          const elevDiff = sElev - curElev;
          const shadowH = Math.max(3, Math.min(tileH * 0.45, 3 + elevDiff * 2));
          const grad = ctx.createLinearGradient(destX, destY + tileH - shadowH, destX, destY + tileH);
          grad.addColorStop(0, "rgba(8, 18, 12, 0.0)");
          grad.addColorStop(0.5, "rgba(8, 18, 12, 0.18)");
          grad.addColorStop(1, "rgba(8, 18, 12, 0.42)");
          ctx.fillStyle = grad;
          ctx.fillRect(destX, destY + tileH - shadowH, tileW, shadowH);

          // Crisp contact boundary line where elevation drops
          ctx.fillStyle = "rgba(6, 14, 10, 0.50)";
          ctx.fillRect(destX, destY + tileH - 1, tileW, 1);
        }

        // Ambient contact shadow along West / East elevation transitions
        if (wElev > curElev) {
          const shadowW = 3;
          const gradW = ctx.createLinearGradient(destX, destY, destX + shadowW, destY);
          gradW.addColorStop(0, "rgba(8, 18, 12, 0.32)");
          gradW.addColorStop(1, "rgba(8, 18, 12, 0.0)");
          ctx.fillStyle = gradW;
          ctx.fillRect(destX, destY, shadowW, tileH);
        }
        if (eElev > curElev) {
          const shadowW = 3;
          const gradE = ctx.createLinearGradient(destX + tileW - shadowW, destY, destX + tileW, destY);
          gradE.addColorStop(0, "rgba(8, 18, 12, 0.0)");
          gradE.addColorStop(1, "rgba(8, 18, 12, 0.28)");
          ctx.fillStyle = gradE;
          ctx.fillRect(destX + tileW - shadowW, destY, shadowW, tileH);
        }

        // D. Elevation ambient sunlight tint for higher tiers
        if (curElev === 2) {
          ctx.fillStyle = "rgba(255, 245, 220, 0.05)";
          ctx.fillRect(destX, destY, tileW, tileH);
        } else if (curElev >= 3) {
          ctx.fillStyle = "rgba(255, 245, 220, 0.10)";
          ctx.fillRect(destX, destY, tileW, tileH);
        }
      }
    }
  }

  public invalidateChunk(wx: number, wy: number) {
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cy = Math.floor(wy / CHUNK_SIZE);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        this.terrainChunkCache.delete(`${cx + dx},${cy + dy}`);
      }
    }
  }

  /**
   * Main render call invoked every animation frame (60 FPS).
   *
   * Fix 1: Accepts dt so camera smoothing is frame-rate independent (uses Math.exp).
   * Fix 2: Camera follows predictedX/predictedY (stable), not visual position,
   *         preventing server reconciliation from causing camera shudder.
   */
  public render(
    canvas: HTMLCanvasElement,
    engine: SurvivalEngine,
    dt: number = 0.016,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.imageSmoothingEnabled = false;

    // Fix 1 & 2: Camera follows the authoritative predicted position, NOT the visual
    // (error-offset) position, so server corrections never cause camera shudder.
    // Smoothing uses exponential decay so it's identical at all frame rates.
    if (!this.isMenuMode) {
      const pred = (engine as any).networkPrediction;
      const targetCamX = pred ? pred.predictedX : engine.player.x;
      const targetCamY = pred ? pred.predictedY : engine.player.y;
      const dx = targetCamX - this.cameraX;
      const dy = targetCamY - this.cameraY;
      const dist = Math.hypot(dx, dy);

      if (dist > 30) {
        // Hard snap only on map change / extreme teleports
        this.cameraX = targetCamX;
        this.cameraY = targetCamY;
        this.camVx = 0;
        this.camVy = 0;
      } else if (dist > 0.0001) {
        // Fluid inertial cohesion:
        // Attraction force increases non-linearly with distance (speeding up when farther away)
        const pullFactor = 5.0 + Math.pow(dist, 1.4) * 6.5;
        const ax = dx * pullFactor;
        const ay = dy * pullFactor;

        // Damped integration for buttery smooth glide without oscillation
        const damping = Math.exp(-8.5 * dt);
        this.camVx = (this.camVx + ax * dt) * damping;
        this.camVy = (this.camVy + ay * dt) * damping;

        this.cameraX += this.camVx * dt;
        this.cameraY += this.camVy * dt;

        // Prevent micro-drift when settled
        if (dist < 0.005 && Math.hypot(this.camVx, this.camVy) < 0.01) {
          this.cameraX = targetCamX;
          this.cameraY = targetCamY;
          this.camVx = 0;
          this.camVy = 0;
        }
      }
    }

    const cellSize = this.baseTileSize * this.zoom;
    const halfWidth = canvas.width / 2;
    const halfHeight = canvas.height / 2;

    // Fix 8: Camera micro-shake impulse on impact + sub-pixel rounding
    const shakeX = engine.screenShakeX || 0;
    const shakeY = engine.screenShakeY || 0;
    const worldToScreen = (wx: number, wy: number) => ({
      sx: Math.round(halfWidth + (wx - this.cameraX) * cellSize + shakeX),
      sy: Math.round(halfHeight + (wy - this.cameraY) * cellSize + shakeY),
    });

    // Clear canvas with rich sunnyside grass green (prevents dark background leakage)
    ctx.fillStyle = "#568735";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Visible bounding box in world tiles
    const visibleTilesX = Math.ceil(canvas.width / cellSize) + 3;
    const visibleTilesY = Math.ceil(canvas.height / cellSize) + 3;
    const minTileX = Math.floor(this.cameraX - visibleTilesX / 2);
    const maxTileX = Math.ceil(this.cameraX + visibleTilesX / 2);
    const minTileY = Math.floor(this.cameraY - visibleTilesY / 2);
    const maxTileY = Math.ceil(this.cameraY + visibleTilesY / 2);

    // ── LAYER 1: GROUND TERRAIN TILES (Chunk-Cached Autotiling & Organic Scatter) ──
    if (this.tilesetImg && this.tilesetImg.complete) {
      const CHUNK_SIZE = 16;
      const minChunkX = Math.floor(minTileX / CHUNK_SIZE);
      const maxChunkX = Math.floor(maxTileX / CHUNK_SIZE);
      const minChunkY = Math.floor(minTileY / CHUNK_SIZE);
      const maxChunkY = Math.floor(maxTileY / CHUNK_SIZE);
      const now = performance.now();

      for (let cy = minChunkY; cy <= maxChunkY; cy++) {
        for (let cx = minChunkX; cx <= maxChunkX; cx++) {
          const chunkKey = `${cx},${cy}`;
          let chunk = this.terrainChunkCache.get(chunkKey);
          if (!chunk) {
            const canvas = document.createElement("canvas");
            canvas.width = CHUNK_SIZE * this.baseTileSize;
            canvas.height = CHUNK_SIZE * this.baseTileSize;
            const cCtx = canvas.getContext("2d");
            if (cCtx) {
              cCtx.imageSmoothingEnabled = false;
              this.renderTerrainChunk(cCtx, engine, cx, cy, CHUNK_SIZE);
            }
            chunk = { canvas, lastUsed: now };
            this.terrainChunkCache.set(chunkKey, chunk);
          } else {
            chunk.lastUsed = now;
          }

          const worldX = cx * CHUNK_SIZE;
          const worldY = cy * CHUNK_SIZE;
          const screen = worldToScreen(worldX, worldY);
          const screenNext = worldToScreen(worldX + CHUNK_SIZE, worldY + CHUNK_SIZE);
          const chunkW = screenNext.sx - screen.sx + 1;
          const chunkH = screenNext.sy - screen.sy + 1;

          ctx.drawImage(chunk.canvas, screen.sx, screen.sy, chunkW, chunkH);
        }
      }

      if (this.terrainChunkCache.size > 64) {
        for (const [key, c] of this.terrainChunkCache.entries()) {
          if (now - c.lastUsed > 30000) {
            this.terrainChunkCache.delete(key);
          }
        }
      }
    }

    // ── LAYER 2: VILLAGE FARMLAND SOIL & FURROW FRAMING ─────────
    for (const village of engine.worldManager.villages) {
      for (const farm of village.data.farms) {
        for (const cell of farm.cells) {
          const wx = village.gridX + cell.x;
          const wy = village.gridY + cell.y;
          if (
            wx < minTileX - 1 ||
            wx > maxTileX + 1 ||
            wy < minTileY - 1 ||
            wy > maxTileY + 1
          )
            continue;

          const screen = worldToScreen(wx, wy);
          const screenNext = worldToScreen(wx + 1, wy + 1);
          const tileW = screenNext.sx - screen.sx + 1;
          const tileH = screenNext.sy - screen.sy + 1;

          // 1. Draw warm dirt ground underneath (matching reference image dirt field)
          if (this.tilesetImg && this.tilesetImg.complete) {
            const dirtCrop = TILE_CROPS["dirt_tile_01"];
            ctx.drawImage(
              this.tilesetImg,
              dirtCrop.x,
              dirtCrop.y,
              dirtCrop.w,
              dirtCrop.h,
              screen.sx,
              screen.sy,
              tileW,
              tileH,
            );
          }

          // 2. Draw circular tilled soil mound (soil_04.png) centered in the cell
          if (
            this.soilImg &&
            this.soilImg.complete &&
            this.soilImg.naturalWidth > 0
          ) {
            const soilW = tileW;
            const soilH = Math.round(tileH * (12 / 16));
            const soilY = screen.sy + Math.round(tileH * (3 / 16));
            ctx.drawImage(
              this.soilImg,
              0,
              0,
              this.soilImg.naturalWidth,
              this.soilImg.naturalHeight,
              screen.sx,
              soilY,
              soilW,
              soilH,
            );
          }
        }
      }
    }

    // ── LAYER 3: VILLAGE GROUND SCATTER & DECORATIONS ───────────
    for (const village of engine.worldManager.villages) {
      if (!village.data.decorations) continue;
      for (const deco of village.data.decorations) {
        const wx = village.gridX + deco.x;
        const wy = village.gridY + deco.y;
        if (
          wx < minTileX - 1 ||
          wx > maxTileX + 1 ||
          wy < minTileY - 1 ||
          wy > maxTileY + 1
        )
          continue;

        const screen = worldToScreen(wx, wy);
        if (
          deco.id in TILE_CROPS &&
          this.tilesetImg &&
          this.tilesetImg.complete
        ) {
          const crop = TILE_CROPS[deco.id];
          ctx.drawImage(
            this.tilesetImg,
            crop.x,
            crop.y,
            crop.w,
            crop.h,
            screen.sx,
            screen.sy,
            cellSize,
            cellSize,
          );
        } else if (deco.id in SPRITE_DEFS) {
          const def = SPRITE_DEFS[deco.id];
          const img = this.getSpriteImage(deco.id);
          if (img) {
            const isSmall =
              deco.id === "acorn_deco_01" || deco.id === "truffle_deco_01";
            const targetDim = isSmall ? cellSize * 0.45 : cellSize * 0.85;
            const scale = targetDim / Math.max(def.w, def.h);
            const dw = def.w * scale;
            const dh = def.h * scale;
            ctx.drawImage(
              img,
              screen.sx + (cellSize - dw) / 2,
              screen.sy + (cellSize - dh) / 2,
              dw,
              dh,
            );
          }
        }
      }
    }

    // ── LAYER 4: PLACED FLOORS & CARPETS ────────────────────────
    for (const struct of engine.placedStructures) {
      if (struct.type === "wood_floor") {
        const screen = worldToScreen(struct.x, struct.y);
        ctx.fillStyle = "#a16207";
        ctx.fillRect(screen.sx, screen.sy, cellSize, cellSize);
        ctx.strokeStyle = "#78350f";
        ctx.lineWidth = 1;
        ctx.strokeRect(
          screen.sx + 1,
          screen.sy + 1,
          cellSize - 2,
          cellSize - 2,
        );
      }
    }

    // ── LAYER 5: FOOTSTEP GROUND VFX & EXPANDING WATER RIPPLES ─
    for (const p of engine.footstepParticles) {
      const s = worldToScreen(p.x, p.y);
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      if (p.type === "ripple") {
        ctx.strokeStyle = p.color || "rgba(186, 230, 253, 0.75)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(
          s.sx,
          s.sy,
          p.radius * (this.zoom / 2),
          p.radius * 0.45 * (this.zoom / 2),
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color || "#4ade80";
        ctx.beginPath();
        ctx.arc(s.sx, s.sy, p.radius * (this.zoom / 2), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // ── LAYER 6: Y-SORTED DEPTH ENTITIES & STRUCTURES ───────────
    interface Renderable {
      yOrder: number;
      draw: () => void;
    }
    const depthList: Renderable[] = [];

    // 6.0 Dropped Items on Ground (100% Solid & Opaque with Sunnyside Item Disc)
    for (const item of engine.droppedItems) {
      const screen = worldToScreen(item.x, item.y);
      if (
        screen.sx < -cellSize * 2 ||
        screen.sx > canvas.width + cellSize * 2 ||
        screen.sy < -cellSize * 2 ||
        screen.sy > canvas.height + cellSize * 2
      ) {
        continue;
      }
      depthList.push({
        yOrder: item.y + 0.35,
        draw: () => {
          this.drawDroppedItem(ctx, item, worldToScreen, cellSize);
        },
      });
    }

    // 6.0b Ambient Perched & Flying Birds
    for (const bird of engine.ambientBirds) {
      depthList.push({
        yOrder: bird.y + (bird.isFlying ? 2.5 : 0.4),
        draw: () => {
          const s = worldToScreen(bird.x, bird.y);
          ctx.save();
          ctx.fillStyle = bird.color;
          if (bird.isFlying) {
            const wingY = Math.sin(Date.now() / 65) * 4;
            ctx.beginPath();
            ctx.ellipse(s.sx, s.sy, 4, 3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = bird.color;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(s.sx - 6, s.sy - wingY);
            ctx.lineTo(s.sx, s.sy);
            ctx.lineTo(s.sx + 6, s.sy - wingY);
            ctx.stroke();
          } else {
            // Perched bird
            ctx.beginPath();
            ctx.ellipse(s.sx, s.sy - 2, 3.5, 3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#f59e0b"; // beak
            ctx.fillRect(s.sx + 3, s.sy - 3, 2, 2);
          }
          ctx.restore();
        },
      });
    }

    // 6.1 Village Houses & Buildings (Authentic pixel crops)
    for (const village of engine.worldManager.villages) {
      for (const house of village.data.houses) {
        const wx = village.gridX + house.x;
        const wy = village.gridY + house.y;
        if (
          wx + house.footprintW < minTileX - 3 ||
          wx > maxTileX + 3 ||
          wy + house.footprintH < minTileY - 3 ||
          wy > maxTileY + 3
        ) {
          continue;
        }

        // Detailed 2.5D cutaway house with open walkable interior
        if (house.metadata?.detailedHouse && this.tilesetImg && this.tilesetImg.complete) {
          const dh = house.metadata.detailedHouse;

          // Layer A: Base foundation, floors, rugs, back north walls (yOrder = wy)
          // Placed at wy, so any entity walking on the floor (y >= wy + 1, yOrder >= wy + 1.5) renders ON TOP
          depthList.push({
            yOrder: wy,
            draw: () => {
              const screen = worldToScreen(wx, wy);
              this.detailedHouseRenderer.renderHouseBase(
                ctx,
                this.tilesetImg!,
                dh,
                {
                  cellSize,
                  showLights: false,
                  pixelOrigin: { x: screen.sx, y: screen.sy },
                }
              );
            },
          });

          // Layer B: Furniture items individually sorted by their world bottom Y
          for (const furn of dh.furniture) {
            if (furn.drawType === "rug") continue;
            const furnWorldY = wy + furn.relY + furn.h;
            depthList.push({
              yOrder: furnWorldY,
              draw: () => {
                const screen = worldToScreen(wx, wy);
                this.detailedHouseRenderer.renderFurnitureItem(
                  ctx,
                  this.tilesetImg!,
                  furn,
                  { x: screen.sx, y: screen.sy },
                  cellSize
                );
              },
            });
          }

          // Layer C: Front south wall facade, doorstep, yard fences, campfire, lights (yOrder = wy + house.footprintH + 0.05)
          depthList.push({
            yOrder: wy + house.footprintH + 0.05,
            draw: () => {
              const screen = worldToScreen(wx, wy);
              this.detailedHouseRenderer.renderHouseFront(
                ctx,
                this.tilesetImg!,
                dh,
                {
                  cellSize,
                  showLights: true,
                  pixelOrigin: { x: screen.sx, y: screen.sy },
                }
              );

              // Dynamic Night Lighting Radial Bloom (Spread radius set to 15% of original)
              if (dh.lights && dh.lights.length > 0) {
                ctx.save();
                for (const light of dh.lights) {
                  const lx = screen.sx + light.relX * cellSize;
                  const ly = screen.sy + light.relY * cellSize;
                  // Scaled to exactly 15% of original spread radius
                  const radius = Math.max(2, cellSize * (light.radius ?? 2.8) * 0.15);

                  const grad = ctx.createRadialGradient(lx, ly, 1, lx, ly, radius);
                  grad.addColorStop(0, "rgba(254, 240, 138, 0.45)");
                  grad.addColorStop(0.4, "rgba(251, 191, 36, 0.18)");
                  grad.addColorStop(1, "rgba(245, 158, 11, 0.0)");

                  ctx.fillStyle = grad;
                  ctx.beginPath();
                  ctx.arc(lx, ly, radius, 0, Math.PI * 2);
                  ctx.fill();
                }
                ctx.restore();
              }
            },
          });
          continue;
        }

        depthList.push({
          yOrder: wy + house.footprintH,
          draw: () => {
            const screen = worldToScreen(wx, wy);

            const crop =
              HOUSE_CROPS[house.id] || HOUSE_CROPS["house_cottage_01"];

            if (
              crop &&
              this.housesImg &&
              this.housesImg.complete &&
              this.housesImg.naturalWidth > 0
            ) {
              const [cx, cy, cw, ch] = crop;
              const footprintPixelW = house.footprintW * cellSize;
              const footprintPixelH = house.footprintH * cellSize;
              const scale = Math.min(
                (footprintPixelW * 1.15) / cw,
                (footprintPixelH * 1.35) / ch,
              );
              const dw = cw * scale;
              const dh = ch * scale;
              const dx = screen.sx + (footprintPixelW - dw) / 2;
              const dy = screen.sy + footprintPixelH - dh + 4;

              // Soft drop shadow
              ctx.fillStyle = "rgba(15, 23, 42, 0.35)";
              ctx.beginPath();
              ctx.ellipse(
                dx + dw / 2,
                screen.sy + footprintPixelH - 2,
                dw * 0.46,
                8,
                0,
                0,
                Math.PI * 2,
              );
              ctx.fill();

              // Rotating Windmill Blade Shadow
              if (house.id === "house_windmill_01") {
                const bladeAngle = (Date.now() / 900) % (Math.PI * 2);
                ctx.save();
                ctx.fillStyle = "rgba(15, 23, 42, 0.28)";
                ctx.translate(dx + dw * 0.5, screen.sy + footprintPixelH * 0.82);
                for (let b = 0; b < 4; b++) {
                  ctx.rotate(Math.PI / 2);
                  ctx.beginPath();
                  ctx.ellipse(
                    Math.cos(bladeAngle) * cellSize * 0.7,
                    Math.sin(bladeAngle) * cellSize * 0.25,
                    cellSize * 0.65,
                    cellSize * 0.16,
                    bladeAngle,
                    0,
                    Math.PI * 2,
                  );
                  ctx.fill();
                }
                ctx.restore();
              }

              // Roof overhang transparency when player steps inside doorway / under eaves
              const isPlayerUnderEaves =
                engine.player.x >= wx - 0.2 &&
                engine.player.x <= wx + house.footprintW + 0.2 &&
                engine.player.y >= wy - 0.3 &&
                engine.player.y <= wy + house.footprintH - 0.2;

              ctx.save();
              if (isPlayerUnderEaves) {
                ctx.globalAlpha = 0.72;
              }
              ctx.drawImage(this.housesImg, cx, cy, cw, ch, dx, dy, dw, dh);
              ctx.restore();
            }
          },
        });
      }

      // 6.1b Village Farm Objects (fences, troughs, crates, chests)
      if (village.data.farmObjects) {
        for (const obj of village.data.farmObjects) {
          const wx = village.gridX + obj.x;
          const wy = village.gridY + obj.y;
          if (
            wx < minTileX - 1 ||
            wx > maxTileX + 1 ||
            wy < minTileY - 1 ||
            wy > maxTileY + 1
          )
            continue;

          depthList.push({
            yOrder: wy + 1,
            draw: () => {
              const screen = worldToScreen(wx, wy);
              if (
                obj.id in TILE_CROPS &&
                this.tilesetImg &&
                this.tilesetImg.complete
              ) {
                const crop = TILE_CROPS[obj.id];
                ctx.drawImage(
                  this.tilesetImg,
                  crop.x,
                  crop.y,
                  crop.w,
                  crop.h,
                  screen.sx,
                  screen.sy,
                  cellSize,
                  cellSize,
                );
              } else if (obj.id in SPRITE_DEFS) {
                const def = SPRITE_DEFS[obj.id];
                const img = this.getSpriteImage(obj.id);
                if (img) {
                  const scale = cellSize / Math.max(def.w, def.h);
                  const dw = def.w * scale;
                  const dh = def.h * scale;
                  ctx.drawImage(
                    img,
                    screen.sx + (cellSize - dw) / 2,
                    screen.sy + cellSize - dh,
                    dw,
                    dh,
                  );
                }
              }
            },
          });
        }
      }

      // 6.1c Village Wells
      for (const well of village.data.wells) {
        const wx = village.gridX + well.x;
        const wy = village.gridY + well.y;
        depthList.push({
          yOrder: wy + 1,
          draw: () => {
            const screen = worldToScreen(wx, wy);
            const img =
              this.getSpriteImage(well.id) ||
              this.getSpriteImage("farm_well_covered");
            if (img) {
              const def =
                SPRITE_DEFS[well.id] || SPRITE_DEFS["farm_well_covered"];
              const scale = (cellSize * 1.5) / Math.max(def.w, def.h);
              const dw = def.w * scale;
              const dh = def.h * scale;
              ctx.drawImage(
                img,
                screen.sx + (cellSize - dw) / 2,
                screen.sy + cellSize - dh,
                dw,
                dh,
              );
            }
          },
        });
      }

      // 6.1d Village Growing Crops (handled via Layer 6.2 Chunk Resources to prevent duplicate render calls)
    }

    // 6.2 Natural Trees, Rocks, Bushes from World Chunks
    const centerChunkX = Math.floor(this.cameraX / CHUNK_SIZE);
    const centerChunkY = Math.floor(this.cameraY / CHUNK_SIZE);

    for (let dcy = -2; dcy <= 2; dcy++) {
      for (let dcx = -2; dcx <= 2; dcx++) {
        const chunk = engine.worldManager.getOrCreateChunk(
          centerChunkX + dcx,
          centerChunkY + dcy,
        );
        for (const res of chunk.resources) {
          if (res.isDepleted) continue;
          if (
            res.x < minTileX - 3 ||
            res.x > maxTileX + 3 ||
            res.y < minTileY - 3 ||
            res.y > maxTileY + 3
          )
            continue;

          depthList.push({
            yOrder: res.y + res.h,
            draw: () => {
              const screen = worldToScreen(res.x, res.y);
              const shakeOffset =
                res.shakeTimer && res.shakeTimer > 0
                  ? Math.random() * 4 - 2
                  : 0;

              if (res.type === "tree" || res.type.startsWith("tree_")) {
                const treeVariants = ["tree_01", "tree_02", "tree_03", "tree_04", "tree_05", "tree_small_01", "tree_small_02"];
                const treeType = res.subType || treeVariants[Math.abs(Math.floor(res.x * 37 + res.y * 19 + res.id)) % treeVariants.length];

                // Periodic sinusoidal wind sway on foliage
                const windSway = Math.sin(Date.now() / 650 + res.x * 1.4 + res.y * 0.8) * 2.2;
                const rustleWobble = res.shakeTimer && res.shakeTimer > 0 ? Math.sin(res.shakeTimer * 30) * 3 : 0;

                // Dynamic canopy walk-behind transparency (sub-tile walk-behind)
                const isPlayerBehind =
                  (engine.player.x >= res.x - 0.6 &&
                   engine.player.x <= res.x + res.w + 0.6 &&
                   engine.player.y >= res.y - 1.4 &&
                   engine.player.y <= res.y + res.h - 0.2) ||
                  (engine.remotePlayers && engine.remotePlayers.some((rp: any) =>
                     rp.x >= res.x - 0.6 &&
                     rp.x <= res.x + res.w + 0.6 &&
                     rp.y >= res.y - 1.4 &&
                     rp.y <= res.y + res.h - 0.2
                  ));

                ctx.save();
                if (isPlayerBehind) {
                  ctx.globalAlpha = 0.45;
                }

                if (treeType === "tree_small_01" && this.decoTree1Img && this.decoTree1Img.complete) {
                  const animFrame = Math.floor(Date.now() / 250) % 4;
                  const treeW = cellSize * 2.0;
                  const treeH = treeW * (34 / 32);
                  const dx = screen.sx + (cellSize * res.w - treeW) / 2;
                  const dy = screen.sy + cellSize * res.h - treeH;
                  ctx.drawImage(
                    this.decoTree1Img,
                    animFrame * 32,
                    0,
                    32,
                    34,
                    dx + shakeOffset + windSway * 0.5 + rustleWobble,
                    dy,
                    treeW,
                    treeH,
                  );
                } else if (treeType === "tree_small_02" && this.decoTree2Img && this.decoTree2Img.complete) {
                  const animFrame = Math.floor(Date.now() / 250) % 4;
                  const treeW = cellSize * 1.8;
                  const treeH = treeW * (43 / 28);
                  const dx = screen.sx + (cellSize * res.w - treeW) / 2;
                  const dy = screen.sy + cellSize * res.h - treeH;
                  ctx.drawImage(
                    this.decoTree2Img,
                    animFrame * 28,
                    0,
                    28,
                    43,
                    dx + shakeOffset + windSway * 0.5 + rustleWobble,
                    dy,
                    treeW,
                    treeH,
                  );
                } else if (this.treeBushImg && this.treeBushImg.complete) {
                  const crop = TREE_BUSH_CROPS[treeType] || TREE_BUSH_CROPS.tree_01;
                  const treeW = cellSize * 3.0;
                  const aspect = crop.h / crop.w;
                  const treeH = treeW * aspect;
                  const dx = screen.sx + (cellSize * 2 - treeW) / 2;
                  const dy = screen.sy + cellSize * 2 - treeH;

                  ctx.drawImage(
                    this.treeBushImg,
                    crop.x,
                    crop.y,
                    crop.w,
                    crop.h,
                    dx + shakeOffset + windSway + rustleWobble,
                    dy,
                    treeW,
                    treeH,
                  );
                }
                ctx.restore();
              } else if (res.type === "rock" || res.type === "iron_rock") {
                // Ground shadow
                ctx.fillStyle = "rgba(15, 23, 42, 0.32)";
                ctx.beginPath();
                ctx.ellipse(
                  screen.sx + cellSize / 2,
                  screen.sy + cellSize * 0.75,
                  cellSize * 0.45,
                  cellSize * 0.22,
                  0,
                  0,
                  Math.PI * 2,
                );
                ctx.fill();

                if (this.rockImg && this.rockImg.complete) {
                  const rockW = cellSize * 1.25;
                  const rockH = cellSize * 1.25;
                  const dx = screen.sx + (cellSize - rockW) / 2;
                  const dy = screen.sy + (cellSize - rockH) / 2;
                  ctx.drawImage(
                    this.rockImg,
                    dx + shakeOffset,
                    dy,
                    rockW,
                    rockH,
                  );

                  if (res.type === "iron_rock") {
                    ctx.fillStyle = "rgba(249, 115, 22, 0.8)";
                    ctx.fillRect(
                      screen.sx + cellSize * 0.4,
                      screen.sy + cellSize * 0.35,
                      3 * (this.zoom / 2),
                      3 * (this.zoom / 2),
                    );
                    ctx.fillStyle = "#fed7aa";
                    ctx.fillRect(
                      screen.sx + cellSize * 0.6,
                      screen.sy + cellSize * 0.5,
                      2 * (this.zoom / 2),
                      2 * (this.zoom / 2),
                    );
                  }
                }
              } else if (res.type === "bush") {
                const isMushroom = res.subType === "red_mushroom" || res.subType === "blue_mushroom";
                if (isMushroom) {
                  const mKey = res.subType === "red_mushroom" ? "mushrooms_deco_red" : "mushrooms_deco_blue";
                  const img = this.getSpriteImage(mKey);
                  if (img) {
                    const mW = cellSize * 0.9;
                    const mH = cellSize * 0.9;
                    ctx.drawImage(
                      img,
                      screen.sx + (cellSize - mW) / 2 + shakeOffset,
                      screen.sy + (cellSize - mH) / 2,
                      mW,
                      mH,
                    );
                  }
                } else if (this.treeBushImg && this.treeBushImg.complete) {
                  const bushVariants = ["bush_01", "bush_02", "bush_03", "bush_04"];
                  const bushType = res.subType || bushVariants[Math.abs(Math.floor(res.x * 23 + res.y * 41 + res.id)) % bushVariants.length];
                  const crop = TREE_BUSH_CROPS[bushType] || TREE_BUSH_CROPS.bush_01;
                  const bushW = cellSize * 1.3;
                  const aspect = crop.h / crop.w;
                  const bushH = bushW * aspect;
                  const rustleAngle = res.shakeTimer && res.shakeTimer > 0
                    ? Math.sin(res.shakeTimer * 32) * 0.20
                    : 0;

                  ctx.save();
                  ctx.translate(screen.sx + cellSize / 2, screen.sy + cellSize);
                  ctx.rotate(rustleAngle);
                  ctx.drawImage(
                    this.treeBushImg,
                    crop.x,
                    crop.y,
                    crop.w,
                    crop.h,
                    -bushW / 2 + shakeOffset,
                    -bushH,
                    bushW,
                    bushH,
                  );
                  ctx.restore();
                }
              } else if (res.type === "crop") {
                // If this crop is on an elevated 3D block (e.g. block_farmland),
                // render3DBlock renders it on the elevated top face of the block.
                // Do NOT render at ground level to avoid double-rendering phantom crops below the block!
                if (engine.getTopBlock && engine.getTopBlock(res.x, res.y)) {
                  return;
                }
                // Only render if we can resolve the actual crop image
                // (crop resource nodes are only created for cells with cropId)
                let farmCropId = '';
                for (const v of engine.worldManager.villages) {
                  for (const farm of v.data.farms) {
                    for (const c of farm.cells) {
                      if (v.gridX + c.x === res.x && v.gridY + c.y === res.y && c.cropId) {
                        farmCropId = c.cropId;
                        break;
                      }
                    }
                    if (farmCropId) break;
                  }
                  if (farmCropId) break;
                }
                const finalCropId = farmCropId || (res.lootItem ? String(res.lootItem) : 'carrot');
                if (finalCropId) {
                  const cropImg = this.getCropImage(finalCropId);
                  if (cropImg) {
                    // Native pixel aspect crop sizing with clear vertical breathing room
                    const nw = cropImg.naturalWidth || 10;
                    const nh = cropImg.naturalHeight || 13;
                    const cropW = Math.round(cellSize * (nw / 16));
                    const cropH = Math.round(cellSize * (nh / 16));
                    // Align plant bottom ending into the hole (9.0/16 of cell)
                    const cropBottomY = screen.sy + Math.round(cellSize * (9.0 / 16));
                    ctx.drawImage(
                      cropImg,
                      screen.sx + Math.round((cellSize - cropW) / 2),
                      cropBottomY - cropH,
                      cropW,
                      cropH,
                    );
                  }
                }
              }

              // Resource Health Bar on hit
              if (res.health < res.maxHealth) {
                const barW = cellSize * 1.2;
                const barH = 4;
                const barX = screen.sx + cellSize / 2 - barW / 2;
                const barY = screen.sy - 8;
                ctx.fillStyle = "rgba(0,0,0,0.6)";
                ctx.fillRect(barX, barY, barW, barH);
                ctx.fillStyle = "#22c55e";
                ctx.fillRect(
                  barX,
                  barY,
                  barW * (res.health / res.maxHealth),
                  barH,
                );
              }
            },
          });
        }
      }
    }

    // 6.3 Placed Structures (Walls, Doors, Campfires, Chests, Workbenches)
    for (const struct of engine.placedStructures) {
      const isFloor =
        struct.type === "wood_floor" ||
        struct.type === "stone_floor" ||
        struct.type === "farm_soil" ||
        struct.type === "wood_bridge";
      depthList.push({
        yOrder: isFloor ? struct.y - 0.2 : struct.y + struct.h,
        draw: () => {
          const rawScreen = worldToScreen(struct.x, struct.y);
          const shakeOffset =
            struct.shakeTimer && struct.shakeTimer > 0
              ? Math.random() * 4 - 2
              : 0;
          const screen = { sx: rawScreen.sx + shakeOffset, sy: rawScreen.sy };

          if (struct.type === "wood_floor") {
            ctx.fillStyle = "#92400e";
            ctx.fillRect(screen.sx, screen.sy, cellSize, cellSize);
            const plankH = cellSize / 4;
            for (let p = 0; p < 4; p++) {
              const py = screen.sy + p * plankH;
              ctx.fillStyle = "#78350f";
              ctx.fillRect(screen.sx, py, cellSize, 1.2);
              ctx.fillStyle = "#b45309";
              ctx.fillRect(screen.sx + (p % 2 === 0 ? 3 : cellSize * 0.5), py + 2, cellSize * 0.35, 1.5);
            }
          } else if (struct.type === "stone_floor") {
            ctx.fillStyle = "#64748b";
            ctx.fillRect(screen.sx, screen.sy, cellSize, cellSize);
            ctx.fillStyle = "#475569";
            ctx.fillRect(screen.sx, screen.sy + cellSize / 2, cellSize, 1.5);
            ctx.fillRect(screen.sx + cellSize / 2, screen.sy, 1.5, cellSize / 2);
            ctx.fillRect(screen.sx + cellSize * 0.3, screen.sy + cellSize / 2, 1.5, cellSize / 2);
            ctx.fillRect(screen.sx + cellSize * 0.75, screen.sy + cellSize / 2, 1.5, cellSize / 2);
            ctx.fillStyle = "#94a3b8";
            ctx.fillRect(screen.sx + 2, screen.sy + 2, cellSize / 2 - 4, 1.5);
          } else if (struct.type === "farm_soil") {
            if (this.tilesetImg && this.tilesetImg.complete) {
              const dirtCrop = TILE_CROPS["dirt_tile_01"];
              ctx.drawImage(this.tilesetImg, dirtCrop.x, dirtCrop.y, dirtCrop.w, dirtCrop.h, screen.sx, screen.sy, cellSize, cellSize);
            }
            if (this.soilImg && this.soilImg.complete && this.soilImg.naturalWidth > 0) {
              const soilW = cellSize;
              const soilH = Math.round(cellSize * (12 / 16));
              const soilY = screen.sy + Math.round(cellSize * (3 / 16));
              ctx.drawImage(this.soilImg, screen.sx, soilY, soilW, soilH);
            } else {
              ctx.fillStyle = "#3d2314";
              ctx.fillRect(screen.sx, screen.sy, cellSize, cellSize);
              const furrowH = cellSize / 4;
              for (let f = 0; f < 4; f++) {
                const fy = screen.sy + f * furrowH;
                ctx.fillStyle = "#271406";
                ctx.fillRect(screen.sx, fy + furrowH * 0.6, cellSize, furrowH * 0.4);
                ctx.fillStyle = "#5c381e";
                ctx.fillRect(screen.sx, fy, cellSize, furrowH * 0.4);
              }
            }
          } else if (struct.type === "wood_bridge") {
            ctx.fillStyle = "rgba(10, 25, 20, 0.45)";
            ctx.fillRect(screen.sx + 2, screen.sy + cellSize * 0.75, cellSize - 4, cellSize * 0.35);
            ctx.fillStyle = "#54260a";
            ctx.fillRect(screen.sx + 1, screen.sy + 1, cellSize - 2, cellSize - 2);
            const plankW = (cellSize - 4) / 4;
            for (let i = 0; i < 4; i++) {
              const px = screen.sx + 2 + i * plankW;
              ctx.fillStyle = "#854117";
              ctx.fillRect(px, screen.sy + 3, plankW - 1.5, cellSize - 6);
              ctx.fillStyle = "#a16207";
              ctx.fillRect(px, screen.sy + 3, plankW - 1.5, 2);
            }
            ctx.fillStyle = "#421d07";
            ctx.fillRect(screen.sx, screen.sy, cellSize, 3);
            ctx.fillRect(screen.sx, screen.sy + cellSize - 3, cellSize, 3);
          } else if (struct.type === "wood_wall") {
            const wallHeight = cellSize * 1.5;
            const topY = screen.sy + cellSize - wallHeight;
            ctx.fillStyle = "rgba(0,0,0,0.32)";
            ctx.fillRect(screen.sx, screen.sy + cellSize - 3, cellSize, 6);
            ctx.fillStyle = "#54260a";
            ctx.fillRect(screen.sx, topY, cellSize, wallHeight);
            const numLogs = 4;
            const logW = cellSize / numLogs;
            for (let l = 0; l < numLogs; l++) {
              const lx = screen.sx + l * logW;
              ctx.fillStyle = "#783812";
              ctx.fillRect(lx + 1, topY + 4, logW - 2, wallHeight - 8);
              ctx.fillStyle = "#944b1c";
              ctx.fillRect(lx + 2, topY + 5, 2, wallHeight - 10);
            }
            ctx.fillStyle = "#421d07";
            ctx.fillRect(screen.sx, topY, cellSize, 5);
            ctx.fillStyle = "#854117";
            ctx.fillRect(screen.sx, topY, cellSize, 2);
            ctx.fillStyle = "#3a1705";
            ctx.fillRect(screen.sx, screen.sy + cellSize - 4, cellSize, 4);
          } else if (struct.type === "stone_wall") {
            const wallHeight = cellSize * 1.5;
            const topY = screen.sy + cellSize - wallHeight;
            ctx.fillStyle = "rgba(0,0,0,0.32)";
            ctx.fillRect(screen.sx, screen.sy + cellSize - 3, cellSize, 6);
            ctx.fillStyle = "#334155";
            ctx.fillRect(screen.sx, topY, cellSize, wallHeight);
            const courseH = wallHeight / 3;
            for (let c = 0; c < 3; c++) {
              const cy = topY + c * courseH;
              const offset = (c % 2) * (cellSize / 3);
              for (let b = -1; b < 3; b++) {
                const bx = screen.sx + b * (cellSize / 2) + offset;
                const bw = cellSize / 2 - 2;
                if (bx + bw > screen.sx && bx < screen.sx + cellSize) {
                  const clipX = Math.max(screen.sx, bx);
                  const clipW = Math.min(screen.sx + cellSize, bx + bw) - clipX;
                  ctx.fillStyle = "#64748b";
                  ctx.fillRect(clipX, cy + 1, clipW, courseH - 2);
                  ctx.fillStyle = "#94a3b8";
                  ctx.fillRect(clipX, cy + 1, clipW, 1.5);
                }
              }
            }
            ctx.fillStyle = "#475569";
            ctx.fillRect(screen.sx, topY, cellSize, 5);
            ctx.fillStyle = "#94a3b8";
            ctx.fillRect(screen.sx, topY, cellSize, 1.5);
          } else if (struct.type === "wall_window") {
            const wallHeight = cellSize * 1.5;
            const topY = screen.sy + cellSize - wallHeight;
            ctx.fillStyle = "#54260a";
            ctx.fillRect(screen.sx, topY, cellSize, wallHeight);
            const winW = cellSize * 0.55;
            const winH = cellSize * 0.6;
            const winX = screen.sx + (cellSize - winW) / 2;
            const winY = topY + (wallHeight - winH) / 2;
            ctx.fillStyle = "#271406";
            ctx.fillRect(winX - 2, winY - 2, winW + 4, winH + 4);
            ctx.fillStyle = "#38bdf8";
            ctx.fillRect(winX, winY, winW, winH);
            ctx.fillStyle = "#54260a";
            ctx.fillRect(winX + winW / 2 - 1, winY, 2, winH);
            ctx.fillRect(winX, winY + winH / 2 - 1, winW, 2);
            ctx.fillStyle = "rgba(255,255,255,0.45)";
            ctx.fillRect(winX + 2, winY + 2, winW * 0.35, winH * 0.35);
          } else if (struct.type === "wood_door") {
            const doorH = cellSize * 1.35;
            const topY = screen.sy + cellSize - doorH;
            ctx.fillStyle = "#3a1705";
            ctx.fillRect(screen.sx, topY, cellSize, doorH);
            if (struct.isOpen) {
              ctx.fillStyle = "rgba(20, 10, 5, 0.4)";
              ctx.fillRect(screen.sx + 4, topY + 4, cellSize - 8, doorH - 4);
              ctx.fillStyle = "#854117";
              ctx.fillRect(screen.sx + cellSize - 7, topY + 4, 5, doorH - 6);
              ctx.fillStyle = "#fbbf24";
              ctx.fillRect(screen.sx + cellSize - 5, topY + doorH * 0.5, 3, 3);
            } else {
              ctx.fillStyle = "#783812";
              ctx.fillRect(screen.sx + 3, topY + 3, cellSize - 6, doorH - 4);
              ctx.fillStyle = "#1e293b";
              ctx.fillRect(screen.sx + 3, topY + doorH * 0.25, cellSize - 6, 2.5);
              ctx.fillRect(screen.sx + 3, topY + doorH * 0.72, cellSize - 6, 2.5);
              ctx.fillStyle = "#fbbf24";
              ctx.beginPath();
              ctx.arc(screen.sx + cellSize - 8, topY + doorH * 0.52, 3, 0, Math.PI * 2);
              ctx.fill();
            }
            const dist = Math.hypot(engine.player.x - (struct.x + 0.5), engine.player.y - (struct.y + 0.5));
            if (dist < 2.0) {
              ctx.font = `bold ${9 * (this.zoom / 2)}px sans-serif`;
              ctx.fillStyle = "rgba(0,0,0,0.7)";
              ctx.fillRect(screen.sx - 6, screen.sy - 20, 80, 16);
              ctx.fillStyle = "#fef08a";
              ctx.textAlign = "center";
              ctx.fillText(struct.isOpen ? "[E] Close Door" : "[E] Open Door", screen.sx + 34, screen.sy - 8);
            }
          } else if (struct.type === "farm_fence") {
            const fx = screen.sx;
            const fy = screen.sy;
            ctx.fillStyle = "rgba(0,0,0,0.22)";
            ctx.fillRect(fx + 2, fy + cellSize * 0.7, cellSize - 4, 4);

            const hasN = engine.placedStructures.some((s) => s.x === struct.x && s.y === struct.y - 1 && (s.type === "farm_fence" || s.type === "farm_gate"));
            const hasS = engine.placedStructures.some((s) => s.x === struct.x && s.y === struct.y + 1 && (s.type === "farm_fence" || s.type === "farm_gate"));
            const hasE = engine.placedStructures.some((s) => s.x === struct.x + 1 && s.y === struct.y && (s.type === "farm_fence" || s.type === "farm_gate"));
            const hasW = engine.placedStructures.some((s) => s.x === struct.x - 1 && s.y === struct.y && (s.type === "farm_fence" || s.type === "farm_gate"));
            const defaultH = !hasN && !hasS && !hasE && !hasW;

            ctx.fillStyle = "#783812";
            if (hasE || defaultH) {
              ctx.fillRect(fx + cellSize * 0.4, fy + cellSize * 0.3, cellSize * 0.6, cellSize * 0.1);
              ctx.fillRect(fx + cellSize * 0.4, fy + cellSize * 0.6, cellSize * 0.6, cellSize * 0.1);
            }
            if (hasW) {
              ctx.fillRect(fx, fy + cellSize * 0.3, cellSize * 0.5, cellSize * 0.1);
              ctx.fillRect(fx, fy + cellSize * 0.6, cellSize * 0.5, cellSize * 0.1);
            }
            if (hasN) {
              ctx.fillRect(fx + cellSize * 0.45, fy, cellSize * 0.1, cellSize * 0.5);
            }
            if (hasS) {
              ctx.fillRect(fx + cellSize * 0.45, fy + cellSize * 0.5, cellSize * 0.1, cellSize * 0.5);
            }

            ctx.fillStyle = "#54260a";
            ctx.fillRect(fx + cellSize * 0.38, fy + cellSize * 0.15, cellSize * 0.24, cellSize * 0.75);
            ctx.fillStyle = "#944b1c";
            ctx.fillRect(fx + cellSize * 0.38, fy + cellSize * 0.15, cellSize * 0.24, 3);
          } else if (struct.type === "farm_gate") {
            const fx = screen.sx;
            const fy = screen.sy;
            ctx.fillStyle = "#54260a";
            ctx.fillRect(fx + 2, fy + cellSize * 0.15, cellSize * 0.18, cellSize * 0.75);
            ctx.fillRect(fx + cellSize - cellSize * 0.18 - 2, fy + cellSize * 0.15, cellSize * 0.18, cellSize * 0.75);
            ctx.fillStyle = "#944b1c";
            ctx.fillRect(fx + 2, fy + cellSize * 0.15, cellSize * 0.18, 2.5);
            ctx.fillRect(fx + cellSize - cellSize * 0.18 - 2, fy + cellSize * 0.15, cellSize * 0.18, 2.5);

            if (struct.isOpen) {
              ctx.fillStyle = "#854117";
              ctx.fillRect(fx + cellSize - cellSize * 0.18 - 4, fy + cellSize * 0.22, 5, cellSize * 0.5);
            } else {
              ctx.fillStyle = "#854117";
              ctx.fillRect(fx + 4, fy + cellSize * 0.28, cellSize - 8, cellSize * 0.1);
              ctx.fillRect(fx + 4, fy + cellSize * 0.62, cellSize - 8, cellSize * 0.1);
              ctx.fillStyle = "#54260a";
              ctx.fillRect(fx + cellSize * 0.46, fy + cellSize * 0.25, 3, cellSize * 0.5);
              ctx.fillStyle = "#0f172a";
              ctx.fillRect(fx + cellSize * 0.7, fy + cellSize * 0.44, 4, 4);
            }
            const dist = Math.hypot(engine.player.x - (struct.x + 0.5), engine.player.y - (struct.y + 0.5));
            if (dist < 2.0) {
              ctx.font = `bold ${9 * (this.zoom / 2)}px sans-serif`;
              ctx.fillStyle = "rgba(0,0,0,0.7)";
              ctx.fillRect(screen.sx - 6, screen.sy - 20, 80, 16);
              ctx.fillStyle = "#fef08a";
              ctx.textAlign = "center";
              ctx.fillText(struct.isOpen ? "[E] Close Gate" : "[E] Open Gate", screen.sx + 34, screen.sy - 8);
            }
          } else if (struct.type === "water_well") {
            const wellSize = cellSize * 1.3;
            const wx = screen.sx + (cellSize - wellSize) / 2;
            const wy = screen.sy + cellSize - wellSize;
            ctx.fillStyle = "rgba(0,0,0,0.3)";
            ctx.beginPath();
            ctx.ellipse(wx + wellSize / 2, wy + wellSize - 4, wellSize * 0.45, 6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#475569";
            ctx.beginPath();
            ctx.arc(wx + wellSize / 2, wy + wellSize * 0.65, wellSize * 0.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#0284c7";
            ctx.beginPath();
            ctx.arc(wx + wellSize / 2, wy + wellSize * 0.65, wellSize * 0.26, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#78350f";
            ctx.fillRect(wx + 3, wy + 2, wellSize - 6, wellSize * 0.35);
            ctx.fillStyle = "#92400e";
            ctx.fillRect(wx + 3, wy + 2, wellSize - 6, 3);
          } else if (struct.type === "campfire") {
            ctx.fillStyle = "rgba(0,0,0,0.4)";
            ctx.beginPath();
            ctx.ellipse(
              screen.sx + cellSize / 2,
              screen.sy + cellSize * 0.8,
              cellSize * 0.4,
              cellSize * 0.2,
              0,
              0,
              Math.PI * 2,
            );
            ctx.fill();

            const flicker = Math.sin(Date.now() * 0.01) * 3;
            ctx.fillStyle = "#f97316";
            ctx.beginPath();
            ctx.arc(
              screen.sx + cellSize / 2,
              screen.sy + cellSize / 2 - 2,
              cellSize * 0.35 + flicker,
              0,
              Math.PI * 2,
            );
            ctx.fill();
            ctx.fillStyle = "#fef08a";
            ctx.beginPath();
            ctx.arc(
              screen.sx + cellSize / 2,
              screen.sy + cellSize / 2 - 4,
              cellSize * 0.18,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          } else if (struct.type === "workbench") {
            ctx.fillStyle = "#9a3412";
            ctx.fillRect(
              screen.sx + 2,
              screen.sy + 2,
              cellSize - 4,
              cellSize - 4,
            );
            ctx.fillStyle = "#fbbf24";
            ctx.font = `${14 * (this.zoom / 2)}px sans-serif`;
            ctx.textAlign = "center";
            ctx.fillText(
              "🛠️",
              screen.sx + cellSize / 2,
              screen.sy + cellSize / 2,
            );
          } else if (struct.type === "chest") {
            ctx.fillStyle = "#854d0e";
            ctx.fillRect(
              screen.sx + 2,
              screen.sy + 4,
              cellSize - 4,
              cellSize - 8,
            );
            ctx.fillStyle = "#fef08a";
            ctx.fillRect(
              screen.sx + cellSize / 2 - 2,
              screen.sy + cellSize / 2 - 2,
              4,
              4,
            );
          } else if (struct.type === "windmill") {
            // Windmill (3x3 tiles): Authentic Tower Structure + Rotating Blades on Top
            const wmImg = this.getSpriteImage("windmill");
            const wmShadowImg = this.getSpriteImage("windmill_shadow");

            const towerW = cellSize * 2.8;
            const towerH = cellSize * 2.7;
            const towerX = screen.sx + (cellSize * struct.w - towerW) / 2;
            const towerY = screen.sy + cellSize * struct.h - towerH;

            // 1. Render the Windmill Tower Base from houses.png (Crop: 800, 12, 256, 247)
            if (this.housesImg && this.housesImg.complete && this.housesImg.naturalWidth > 0) {
              ctx.drawImage(
                this.housesImg,
                800,
                12,
                256,
                247,
                towerX,
                towerY,
                towerW,
                towerH,
              );
            }

            // 2. Windmill Ground Shadow
            const fanSize = cellSize * 2.6;
            const fanCenterX = towerX + towerW * 0.53;
            const fanCenterY = towerY + towerH * 0.38;
            const fanX = fanCenterX - fanSize / 2;
            const fanY = fanCenterY - fanSize / 2;

            const frameIdx = struct.isOperating ? Math.floor(Date.now() / 90) % 9 : 0;

            if (wmShadowImg) {
              ctx.drawImage(
                wmShadowImg,
                frameIdx * 112,
                0,
                112,
                112,
                fanX + cellSize * 0.25,
                fanY + cellSize * 0.25,
                fanSize,
                fanSize,
              );
            }

            // 3. Windmill Rotating Fan Blades mounted directly on top of the tower
            if (wmImg) {
              ctx.drawImage(
                wmImg,
                frameIdx * 112,
                0,
                112,
                112,
                fanX,
                fanY,
                fanSize,
                fanSize,
              );
            }

            const dist = Math.hypot(engine.player.x - (struct.x + struct.w / 2), engine.player.y - (struct.y + struct.h / 2));
            if (dist < 2.5) {
              ctx.font = `bold ${9 * (this.zoom / 2)}px sans-serif`;
              ctx.fillStyle = "rgba(0,0,0,0.7)";
              ctx.fillRect(screen.sx + cellSize * 0.8, screen.sy - 22, 90, 16);
              ctx.fillStyle = struct.isOperating ? "#fef08a" : "#cbd5e1";
              ctx.textAlign = "center";
              ctx.fillText(struct.isOperating ? "Milling Wheat..." : "[E] Insert Wheat", screen.sx + cellSize * 0.8 + 45, screen.sy - 10);
            }
          } else if (struct.type === "stone_oven") {
            // Stone Oven with animated baking fire VFX
            const ovenW = cellSize * 1.6;
            const ovenH = cellSize * 1.6;
            const ovenX = screen.sx + (cellSize * struct.w - ovenW) / 2;
            const ovenY = screen.sy + cellSize * struct.h - ovenH;

            ctx.fillStyle = "#475569";
            ctx.fillRect(ovenX + 4, ovenY + 6, ovenW - 8, ovenH - 8);
            ctx.fillStyle = "#334155";
            ctx.fillRect(ovenX + 8, ovenY + 12, ovenW - 16, ovenH - 16);
            ctx.strokeStyle = "#1e293b";
            ctx.lineWidth = 2;
            ctx.strokeRect(ovenX + 4, ovenY + 6, ovenW - 8, ovenH - 8);

            if (struct.isOperating || (struct.fuelTimer && struct.fuelTimer > 0)) {
              const fireImg = this.getSpriteImage("fire_vfx");
              if (fireImg) {
                const fIdx = Math.floor(Date.now() / 100) % 4;
                ctx.drawImage(
                  fireImg,
                  fIdx * 5,
                  0,
                  5,
                  10,
                  ovenX + ovenW / 2 - 8,
                  ovenY + ovenH / 2 - 4,
                  16,
                  20,
                );
              }
            }

            const dist = Math.hypot(engine.player.x - (struct.x + struct.w / 2), engine.player.y - (struct.y + struct.h / 2));
            if (dist < 2.5) {
              ctx.font = `bold ${9 * (this.zoom / 2)}px sans-serif`;
              ctx.fillStyle = "rgba(0,0,0,0.7)";
              ctx.fillRect(screen.sx + 4, screen.sy - 20, 96, 16);
              ctx.fillStyle = struct.isOperating ? "#fbbf24" : "#f8fafc";
              ctx.textAlign = "center";
              ctx.fillText(struct.isOperating ? "Baking Bread..." : "[E] Bake Bread", screen.sx + 52, screen.sy - 8);
            }
          } else if (struct.type === "chimney") {
            // Brick chimney with rising animated smoke
            ctx.fillStyle = "#b91c1c";
            ctx.fillRect(screen.sx + 4, screen.sy + 2, cellSize - 8, cellSize - 4);
            ctx.strokeStyle = "#7f1d1d";
            ctx.lineWidth = 1;
            ctx.strokeRect(screen.sx + 4, screen.sy + 2, cellSize - 8, cellSize - 4);

            const smokeImg = this.getSpriteImage("chimney_smoke");
            if (smokeImg) {
              const sIdx = Math.floor(Date.now() / 70) % 30;
              const smokeW = cellSize * 0.9;
              const smokeH = cellSize * 2.2;
              ctx.drawImage(
                smokeImg,
                sIdx * 15,
                0,
                15,
                37,
                screen.sx + cellSize / 2 - smokeW / 2,
                screen.sy - smokeH + 4,
                smokeW,
                smokeH,
              );
            }
          } else if (struct.type === "coracle") {
            // Coracle boat floating on water
            const boatImg = this.getSpriteImage("coracle");
            if (boatImg) {
              const bob = Math.sin(Date.now() / 350 + struct.x) * 2;
              const frameIdx = Math.floor(Date.now() / 250) % 4;
              const bw = cellSize * 1.8;
              const bh = cellSize * 1.4;
              ctx.drawImage(
                boatImg,
                frameIdx * 48,
                0,
                48,
                37,
                screen.sx + (cellSize - bw) / 2,
                screen.sy + (cellSize - bh) / 2 + bob,
                bw,
                bh,
              );

              const dist = Math.hypot(engine.player.x - (struct.x + 0.5), engine.player.y - (struct.y + 0.5));
              if (dist < 2.0 && !engine.player.isMountedBoat) {
                ctx.font = `bold ${9 * (this.zoom / 2)}px sans-serif`;
                ctx.fillStyle = "rgba(0,0,0,0.7)";
                ctx.fillRect(screen.sx - 10, screen.sy - 22, 80, 16);
                ctx.fillStyle = "#38bdf8";
                ctx.textAlign = "center";
                ctx.fillText("[E] Board Boat", screen.sx + 30, screen.sy - 10);
              }
            }
          } else if (struct.type === "bed") {
            ctx.fillStyle = "#78350f";
            ctx.fillRect(screen.sx + 2, screen.sy + 2, cellSize - 4, cellSize - 4);
            ctx.fillStyle = "#38bdf8";
            ctx.fillRect(screen.sx + 4, screen.sy + 8, cellSize - 8, cellSize - 10);
            ctx.fillStyle = "#f8fafc";
            ctx.fillRect(screen.sx + 5, screen.sy + 4, cellSize - 10, 6);

            const dist = Math.hypot(engine.player.x - (struct.x + 0.5), engine.player.y - (struct.y + 0.5));
            if (dist < 2.0) {
              ctx.font = `bold ${9 * (this.zoom / 2)}px sans-serif`;
              ctx.fillStyle = "rgba(0,0,0,0.7)";
              ctx.fillRect(screen.sx - 4, screen.sy - 20, 72, 16);
              ctx.fillStyle = "#fef08a";
              ctx.textAlign = "center";
              ctx.fillText("[E] Sleep", screen.sx + 32, screen.sy - 8);
            }
          } else if (struct.type === "brewing_stand") {
            ctx.fillStyle = "#334155";
            ctx.fillRect(screen.sx + 4, screen.sy + cellSize * 0.4, cellSize - 8, cellSize * 0.6);
            ctx.fillStyle = "#a855f7";
            ctx.beginPath();
            ctx.arc(screen.sx + cellSize * 0.35, screen.sy + cellSize * 0.3, 4, 0, Math.PI * 2);
            ctx.arc(screen.sx + cellSize * 0.65, screen.sy + cellSize * 0.3, 4, 0, Math.PI * 2);
            ctx.fill();

            const dist = Math.hypot(engine.player.x - (struct.x + 0.5), engine.player.y - (struct.y + 0.5));
            if (dist < 2.0) {
              ctx.font = `bold ${9 * (this.zoom / 2)}px sans-serif`;
              ctx.fillStyle = "rgba(0,0,0,0.7)";
              ctx.fillRect(screen.sx - 6, screen.sy - 20, 80, 16);
              ctx.fillStyle = "#c084fc";
              ctx.textAlign = "center";
              ctx.fillText("[E] Brew Potion", screen.sx + 34, screen.sy - 8);
            }
          }

          if (
            struct.health !== undefined &&
            struct.maxHealth &&
            struct.health < struct.maxHealth
          ) {
            const barW = cellSize * 0.8;
            const barH = 4;
            const barX = screen.sx + (cellSize - barW) / 2;
            const barY = screen.sy - 8;
            ctx.fillStyle = "rgba(0,0,0,0.6)";
            ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
            ctx.fillStyle = "#ef4444";
            ctx.fillRect(barX, barY, barW, barH);
            ctx.fillStyle = "#22c55e";
            ctx.fillRect(
              barX,
              barY,
              barW * Math.max(0, struct.health / struct.maxHealth),
              barH,
            );
          }
        },
      });
    }

    // 6.35 Placeable 3D Volumetric Blocks (Multi-Tier Stacking)
    for (const block of engine.placedBlocks) {
      if (block.isNatural) continue;
      depthList.push({
        yOrder: block.y + 0.9 + block.z * 0.05,
        draw: () => {
          this.render3DBlock(ctx, block, engine, cellSize, worldToScreen);
        },
      });
    }

    // 6.4 Living Wildlife Animals (Cows, Sheep, Chickens, Rabbits)
    const pcx = Math.floor(engine.player.x / 16);
    const pcy = Math.floor(engine.player.y / 16);
    for (const animal of engine.animals) {
      if (!animal.isActive) continue;
      const acx = Math.floor(animal.position.x / 16);
      const acy = Math.floor(animal.position.y / 16);
      if (Math.abs(acx - pcx) > 4 || Math.abs(acy - pcy) > 4) continue;

      depthList.push({
        yOrder: animal.position.y + 0.5,
        draw: () => {
          const screen = worldToScreen(animal.position.x, animal.position.y);
          const animScale = (animal as any).isBaby ? 0.6 : 1.0;
          this.lifeformRenderer.renderEntity(
            ctx,
            animal,
            cellSize,
            false,
            screen.sx + cellSize / 2,
            screen.sy + cellSize / 2,
            animScale,
          );

          // Breeding love hearts
          if ((animal as any).loveTimer && (animal as any).loveTimer > 0) {
            const heartImg = this.getSpriteImage("ui_expression_love");
            if (heartImg) {
              const bsz = 16 * (this.zoom / 2);
              const bob = Math.sin(Date.now() / 200) * 3;
              ctx.drawImage(
                heartImg,
                screen.sx + cellSize / 2 - bsz / 2,
                screen.sy - 18 + bob,
                bsz,
                bsz,
              );
            }
          }
        },
      });
    }

    // 6.5 Village NPCs (Frozen and hidden when outside 4-chunk active radius)
    for (const npc of engine.npcs) {
      if (!npc.isActive) continue;
      const ncx = Math.floor(npc.position.x / 16);
      const ncy = Math.floor(npc.position.y / 16);
      if (Math.abs(ncx - pcx) > 4 || Math.abs(ncy - pcy) > 4) continue;

      depthList.push({
        yOrder: npc.position.y + 0.5,
        draw: () => {
          const screen = worldToScreen(npc.position.x, npc.position.y);

          this.lifeformRenderer.renderEntity(
            ctx,
            npc,
            cellSize,
            false,
            screen.sx + cellSize / 2,
            screen.sy + cellSize / 2,
            1.0,
          );

          // Name Tag & Role (cleanly above head)
          const title = npc.customTitle || "Villager";
          ctx.font = "bold 9px sans-serif";
          const tw = ctx.measureText(title).width;
          const boxW = Math.max(48, tw + 12);
          ctx.fillStyle = "rgba(0,0,0,0.65)";
          ctx.fillRect(
            screen.sx + cellSize / 2 - boxW / 2,
            screen.sy - 38,
            boxW,
            14,
          );

          ctx.fillStyle = "#fef08a";
          ctx.textAlign = "center";
          ctx.fillText(title, screen.sx + cellSize / 2, screen.sy - 27);

          // Sleeping "Zzz" animation
          if ((npc as any).isSleeping || (npc as any).scheduleState === "SLEEP") {
            ctx.font = `bold ${10 * (this.zoom / 2)}px 'JetBrains Mono', monospace`;
            ctx.fillStyle = "#38bdf8";
            const zBob = (Date.now() / 320) % 3;
            ctx.fillText("💤 Z" + "zz".slice(0, Math.floor(zBob)), screen.sx + cellSize / 2, screen.sy - 46);
          } else if ((npc as any).combatTarget) {
            ctx.font = `bold ${11 * (this.zoom / 2)}px sans-serif`;
            ctx.fillStyle = "#ef4444";
            ctx.fillText("⚔️ Fight!", screen.sx + cellSize / 2, screen.sy - 46);
          } else {
            // Overhead active expression bubble (love, chat, etc. - no sweat/water droplets)
            const expr = (npc as any).currentExpression;
            const exprKey = expr && expr !== "working" && expr !== "sleep" ? `ui_expression_${expr}` : null;
            const distToPlayer = Math.hypot(
              engine.player.x - npc.position.x,
              engine.player.y - npc.position.y,
            );
            const activeExpr = exprKey || (distToPlayer <= 2.2 ? "ui_expression_chat" : null);

            if (activeExpr) {
              const exprImg = this.getSpriteImage(activeExpr);
              if (exprImg) {
                const bsz = 16 * (this.zoom / 2);
                const bob = Math.sin(Date.now() / 250) * 3;
                const bx = screen.sx + cellSize / 2 - bsz / 2;
                const by = screen.sy - 58 + bob;

                // Speech bubble backdrop pill
                ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
                ctx.strokeStyle = "#334155";
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                if (typeof (ctx as any).roundRect === "function") {
                  (ctx as any).roundRect(bx - 3, by - 3, bsz + 6, bsz + 6, 4);
                } else {
                  ctx.rect(bx - 3, by - 3, bsz + 6, bsz + 6);
                }
                ctx.fill();
                ctx.stroke();

                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(exprImg, bx, by, bsz, bsz);
              }
            }
          }

          // Villager Health Bar if damaged
          const maxHp = (npc as any).maxHealth || 50;
          if (npc.health < maxHp && npc.health > 0) {
            const barW = cellSize * 0.8;
            const barH = 3;
            const barX = screen.sx + cellSize / 2 - barW / 2;
            const barY = screen.sy - 38;
            ctx.fillStyle = "rgba(0,0,0,0.6)";
            ctx.fillRect(barX, barY, barW, barH);
            ctx.fillStyle = ((npc as any).role === "guard" || (npc as any).role === "guide") ? "#38bdf8" : "#22c55e";
            ctx.fillRect(barX, barY, barW * (npc.health / maxHp), barH);
          }
        },
      });
    }

    // 6.6 Hostile Night Enemies (Animated Goblin & Skeleton sprites)
    for (const enemy of engine.enemies) {
      depthList.push({
        yOrder: enemy.y + 0.5,
        draw: () => {
          const screen = worldToScreen(enemy.x, enemy.y);
          this.lifeformRenderer.renderShadow(
            ctx,
            screen.sx + cellSize / 2,
            screen.sy + cellSize * 0.8,
            cellSize * 0.35,
            cellSize * 0.18,
          );
          this.lifeformRenderer.renderEnemy(
            ctx,
            enemy,
            cellSize,
            screen.sx + cellSize / 2,
            screen.sy + cellSize / 2,
          );

          // Enemy Health Bar or Neutral Trader Label
          if (enemy.subType === "TRADER" || enemy.subType === "neutral_trader") {
            ctx.font = "bold 9px sans-serif";
            ctx.fillStyle = "rgba(0,0,0,0.7)";
            ctx.fillRect(screen.sx + cellSize / 2 - 45, screen.sy - 22, 90, 14);
            ctx.fillStyle = "#38bdf8";
            ctx.textAlign = "center";
            ctx.fillText("[E] Goblin Trader", screen.sx + cellSize / 2, screen.sy - 12);
          } else if (enemy.health < enemy.maxHealth && enemy.health > 0) {
            const barW = cellSize * 0.9;
            const barH = 3;
            ctx.fillStyle = "rgba(0,0,0,0.6)";
            ctx.fillRect(
              screen.sx + cellSize / 2 - barW / 2,
              screen.sy - 8,
              barW,
              barH,
            );
            ctx.fillStyle = "#ef4444";
            ctx.fillRect(
              screen.sx + cellSize / 2 - barW / 2,
              screen.sy - 8,
              barW * (enemy.health / enemy.maxHealth),
              barH,
            );
          }
        },
      });
    }

    // 6.7 Player Character & Held Item
    if (!this.isWorldGenMode && !this.isMenuMode) {
      depthList.push({
        yOrder: engine.player.y + 0.92 + (engine.player.z || 0) * 0.05,
        draw: () => {
          const p = engine.player;
        const screen = worldToScreen(p.x, p.y);
        const isFacingLeft = p.facing === "LEFT";
        const activeSlot = engine.getActiveItemSlot();
        const activeItemDef = activeSlot?.item
          ? ITEM_CATALOG[activeSlot.item]
          : null;
        const isToolOrWeapon =
          activeItemDef?.category === "tool" ||
          activeItemDef?.category === "weapon";

        // Determine human animation action
        let action = "IDLE";
        let frameIndex = 0;

        if (p.isDead) {
          action = "DEATH";
          frameIndex = Math.min(12, Math.floor(Date.now() / 100) % 13);
        } else if (p.hurtTimer && p.hurtTimer > 0) {
          action = "HURT";
          frameIndex = Math.floor(Date.now() / 90) % 8;
        } else if (p.fishingState && p.fishingState !== "NONE") {
          if (p.fishingState === "CASTING") {
            action = "CASTING";
            const progress = Math.min(1, Math.max(0, 1 - (p.fishingTimer || 0) / 0.8));
            frameIndex = Math.min(14, Math.floor(progress * 15));
          } else if (p.fishingState === "WAITING" || p.fishingState === "HOOKED") {
            action = "CASTING";
            frameIndex = 14; // Stay in the cast waiting pose holding rod in water!
          } else if (p.fishingState === "REELING") {
            action = "REELING";
            const progress = Math.min(1, Math.max(0, 1 - (p.fishingTimer || 0) / 1.0));
            frameIndex = Math.min(12, Math.floor(progress * 13));
          } else if (p.fishingState === "CAUGHT") {
            action = "CAUGHT";
            const progress = Math.min(1, Math.max(0, 1 - (p.fishingTimer || 0) / 1.2));
            frameIndex = Math.min(9, Math.floor(progress * 10));
          }
        } else if (p.doingTimer && p.doingTimer > 0) {
          action = "DOING";
          frameIndex = Math.floor(Date.now() / 110) % 8;
        } else if (p.swingTimer > 0) {
          const activeItem = activeSlot?.item || "";
          let dur = (p as any).swingDuration || 0.35;
          if (activeItem.includes("pickaxe")) {
            action = "MINING";
            dur = 0.40;
          } else if (activeItem.includes("axe")) {
            action = "AXE";
            dur = 0.38;
          } else if (
            activeItem.includes("hoe") ||
            activeItem.includes("shovel")
          ) {
            action = "DIG";
            dur = 0.42;
          } else if (activeItem.includes("water")) {
            action = "WATERING";
            dur = 0.42;
          } else if (activeItem.includes("hammer") || engine.buildPiece) {
            action = "HAMMERING";
            dur = 0.42;
          } else if (activeItem.includes("rod")) {
            action = "CASTING";
            dur = 0.40;
          } else {
            action = "ATTACK";
            dur = 0.34;
          }
          const progress = Math.min(1, Math.max(0, 1 - p.swingTimer / dur));
          const totalF = HUMAN_ANIMATIONS[action]?.totalFrames || 10;
          frameIndex = Math.min(totalF - 1, Math.floor(progress * totalF));
        } else if (p.isSwimming) {
          action = "SWIMMING";
          frameIndex = Math.floor(Date.now() / 100) % 12;
        } else if (p.hopTimer && p.hopTimer > 0) {
          action = "JUMP";
          const progress = Math.max(0, Math.min(1, 1 - p.hopTimer / 0.55));
          frameIndex = Math.min(8, Math.floor(progress * 9));
        } else if (activeSlot && activeSlot.item && !isToolOrWeapon) {
          action = "CARRY";
          frameIndex =
            p.vx !== 0 || p.vy !== 0 ? Math.floor(Date.now() / 110) % 8 : 0;
        } else if (p.isSprinting && (p.vx !== 0 || p.vy !== 0)) {
          action = "RUN";
          frameIndex = Math.floor(Date.now() / 90) % 8;
        } else if (p.vx !== 0 || p.vy !== 0) {
          action = "WALK";
          frameIndex = Math.floor(Date.now() / 110) % 8;

        } else {
          action = "IDLE";
          frameIndex = Math.floor(Date.now() / 140) % 9;
        }

        const isSwinging = p.swingTimer > 0;
        const tierH = Math.round(cellSize * 0.85);
        const surfaceZ = engine.getSurfaceZAt ? engine.getSurfaceZAt(p.x, p.y) : 0;
        const pZ = p.z || 0;
        const airHeight = Math.max(0, pZ - surfaceZ);
        const playerCenterX = screen.sx + cellSize / 2;
        const groundY = screen.sy + cellSize / 2 - surfaceZ * tierH;

        // RENDER CHARACTER BODY WITH INTEGRATED TOOL ANIMATION
        const playerEntity: any = {
          position: { x: p.x, y: p.y },
          species: "player",
          type: "PLAYER",
          isActive: true,
          behaviorState: p.isDead ? "DEAD" : "WALK",
          hairstyle: "mophair",
          hurtTimer: p.hurtTimer || 0,
          anim: {
            action,
            currentFrame: frameIndex,
            flipX: isFacingLeft,
            jumpOffset: airHeight * tierH + (p.hopOffset || 0) * 12,
            eatingBobOffset: 0,
            deathAlpha: p.isDead ? 1.0 : 1.0,
            hasTool: isToolOrWeapon,
            showTool:
              isToolOrWeapon ||
              [
                "AXE",
                "MINING",
                "ATTACK",
                "DIG",
                "WATERING",
                "HAMMERING",
                "CASTING",
                "REELING",
                "CAUGHT",
                "DOING",
                "JUMP",
                "SWIMMING",

              ].includes(action),
          },
        };

        if ((p as any).isMountedBoat) {
          const boatImg = this.getSpriteImage("coracle");
          if (boatImg) {
            const bob = Math.sin(Date.now() / 350) * 2;
            const bw = cellSize * 2.0;
            const bh = cellSize * 1.5;
            ctx.drawImage(
              boatImg,
              0,
              0,
              48,
              37,
              playerCenterX - bw / 2,
              groundY - bh / 2 + bob + cellSize * 0.15,
              bw,
              bh,
            );
          }
        }

        this.lifeformRenderer.renderEntity(
          ctx,
          playerEntity,
          cellSize,
          false,
          playerCenterX,
          groundY,
          1.0,
          action,
        );

        if (p.isBlocking) {
          ctx.save();
          ctx.font = `${14 * (this.zoom / 2)}px sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText("🛡️", playerCenterX + 14, groundY - cellSize * 0.7);
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(playerCenterX, groundY - cellSize * 0.4, cellSize * 0.45, -Math.PI * 0.7, Math.PI * 0.7);
          ctx.stroke();
          ctx.restore();
        }

        // Fishing Line & Floating Bobber in Water
        if ((p as any).fishingTarget && (p.fishingState === "WAITING" || p.fishingState === "HOOKED" || p.fishingState === "REELING")) {
          const ft = (p as any).fishingTarget;
          const bScreen = worldToScreen(ft.x, ft.y);
          const bx = bScreen.sx + cellSize / 2;
          const by = bScreen.sy + cellSize / 2;

          ctx.save();
          // Fishing line
          ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(playerCenterX + (isFacingLeft ? -10 : 10), groundY - cellSize * 0.7);
          ctx.quadraticCurveTo(
            (playerCenterX + bx) / 2,
            Math.min(groundY - cellSize, by) - 8,
            bx,
            by,
          );
          ctx.stroke();

          // Water ripple around bobber
          const rippleR = 3 + (Math.sin(Date.now() / 250) + 1) * 2;
          ctx.strokeStyle = "rgba(186, 230, 253, 0.75)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(bx, by + 2, rippleR, rippleR * 0.5, 0, 0, Math.PI * 2);
          ctx.stroke();

          // Bobber
          ctx.fillStyle = p.fishingState === "HOOKED" ? "#f59e0b" : "#ef4444";
          ctx.beginPath();
          ctx.arc(bx, by + Math.sin(Date.now() / 180) * 1.5, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(bx, by + Math.sin(Date.now() / 180) * 1.5 - 1, 1.5, 0, Math.PI * 2);
          ctx.fill();

          // Hooked exclamation
          if (p.fishingState === "HOOKED") {
            ctx.font = "bold 13px sans-serif";
            ctx.fillStyle = "#facc15";
            ctx.textAlign = "center";
            ctx.fillText("❗", bx, by - 12);
          }
          ctx.restore();
        }
        },
      });
    }

    // 6.8 Other Connected Players (Multiplayer)
    if (!this.isMenuMode && engine.remotePlayers && engine.remotePlayers.length > 0) {
      for (const rp of engine.remotePlayers) {
        depthList.push({
          yOrder: rp.y + 0.92 + (rp.z || 0) * 0.05,
          draw: () => {
            const screen = worldToScreen(rp.x, rp.y);
            const tierH = Math.round(cellSize * 0.85);
            const rpSurfaceZ = engine.getSurfaceZAt ? engine.getSurfaceZAt(rp.x, rp.y) : 0;
            const rpZ = rp.z !== undefined ? rp.z : rpSurfaceZ;
            const rpAirHeight = Math.max(0, rpZ - rpSurfaceZ);
            const playerCenterX = screen.sx + cellSize / 2;
            const groundY = screen.sy + cellSize / 2 - rpSurfaceZ * tierH;
            const isFacingLeft =
              rp.facing === "LEFT" || rp.direction === "LEFT";

            // Determine active held tool/item
            const rpItem = rp.activeHeldItem || (rp.hotbar ? rp.hotbar[rp.activeHotbarIndex || 0]?.item : null);
            const rpItemDef = rpItem ? (ITEM_CATALOG as Record<string, any>)[rpItem] : null;
            const isToolOrWeapon = rpItemDef?.category === "tool" || rpItemDef?.category === "weapon" || (!!rpItem && (rpItem.includes("axe") || rpItem.includes("pickaxe") || rpItem.includes("sword") || rpItem.includes("shovel") || rpItem.includes("water") || rpItem.includes("hammer") || rpItem.includes("rod")));

            let action = "IDLE";
            let frameIndex = 0;

            if (rp.isDead) {
              action = "DEATH";
              frameIndex = Math.min(12, Math.floor(Date.now() / 100) % 13);
            } else if (rp.hurtTimer > 0) {
              action = "HURT";
              frameIndex = Math.floor(Date.now() / 90) % 8;
            } else if (rp.fishingState && rp.fishingState !== "NONE") {
              if (rp.fishingState === "CASTING") {
                action = "CASTING";
                const progress = Math.min(1, Math.max(0, 1 - (rp.fishingTimer || 0) / 0.8));
                frameIndex = Math.min(14, Math.floor(progress * 15));
              } else if (rp.fishingState === "WAITING" || rp.fishingState === "HOOKED") {
                action = "CASTING";
                frameIndex = 14;
              } else if (rp.fishingState === "REELING") {
                action = "REELING";
                const progress = Math.min(1, Math.max(0, 1 - (rp.fishingTimer || 0) / 1.0));
                frameIndex = Math.min(12, Math.floor(progress * 13));
              } else if (rp.fishingState === "CAUGHT") {
                action = "CAUGHT";
                const progress = Math.min(1, Math.max(0, 1 - (rp.fishingTimer || 0) / 1.2));
                frameIndex = Math.min(9, Math.floor(progress * 10));
              }
            } else if (rp.doingTimer > 0) {
              action = "DOING";
              frameIndex = Math.floor(Date.now() / 110) % 8;
            } else if (rp.rollTimer > 0) {
              action = "ROLL";
              frameIndex = Math.floor(Date.now() / 80) % 10;
            } else if (rp.swingTimer > 0) {
              const activeItem = rpItem || "";
              let dur = (rp as any).swingDuration || 0.25;
              if (rp.activeAction) {
                action = rp.activeAction;
              } else if (activeItem.includes("pickaxe")) {
                action = "MINING";
              } else if (activeItem.includes("axe")) {
                action = "AXE";
              } else if (activeItem.includes("hoe") || activeItem.includes("shovel")) {
                action = "DIG";
                dur = 0.35;
              } else if (activeItem.includes("water")) {
                action = "WATERING";
                dur = 0.35;
              } else if (activeItem.includes("hammer")) {
                action = "HAMMERING";
                dur = 0.35;
              } else if (activeItem.includes("rod")) {
                action = "CASTING";
                dur = 0.35;
              } else {
                action = "ATTACK";
              }
              const progress = Math.min(1, Math.max(0, 1 - rp.swingTimer / dur));
              const totalF = HUMAN_ANIMATIONS[action]?.totalFrames || 10;
              frameIndex = Math.min(totalF - 1, Math.floor(progress * totalF));
            } else if (rp.isSwimming) {
              action = "SWIMMING";
              frameIndex = Math.floor(Date.now() / 100) % 12;
            } else if (rp.hopTimer > 0) {
              action = "JUMP";
              const progress = Math.max(0, Math.min(1, 1 - rp.hopTimer / 0.55));
              frameIndex = Math.min(8, Math.floor(progress * 9));
            } else if (rp.isSprinting && (rp.vx !== 0 || rp.vy !== 0)) {
              action = "RUN";
              frameIndex = Math.floor(Date.now() / 90) % 8;
            } else if (rp.vx !== 0 || rp.vy !== 0) {
              action = "WALK";
              frameIndex = Math.floor(Date.now() / 110) % 8;
            } else {
              action = "IDLE";
              frameIndex = Math.floor(Date.now() / 140) % 9;
            }

            const remoteEntity: any = {
              position: { x: rp.x, y: rp.y },
              species: "player",
              type: "PLAYER",
              isActive: true,
              behaviorState: rp.isDead ? "DEAD" : "WALK",
              hairstyle: rp.hairstyle || "curlyhair",
              hurtTimer: rp.hurtTimer || 0,
              anim: {
                action,
                currentFrame: frameIndex,
                flipX: isFacingLeft,
                jumpOffset: rpAirHeight * tierH + (rp.hopOffset || 0) * 12,
                eatingBobOffset: 0,
                deathAlpha: 1.0,
                hasTool: isToolOrWeapon,
                showTool:
                  isToolOrWeapon ||
                  [
                    "AXE",
                    "MINING",
                    "ATTACK",
                    "DIG",
                    "WATERING",
                    "HAMMERING",
                    "CASTING",
                    "REELING",
                    "CAUGHT",
                    "DOING",
                    "JUMP",
                    "SWIMMING",
                  ].includes(action),
              },
            };

            this.lifeformRenderer.renderEntity(
              ctx,
              remoteEntity,
              cellSize,
              false,
              playerCenterX,
              groundY,
              1.0,
              action,
            );

            if (rp.isBlocking) {
              ctx.save();
              ctx.font = `${14 * (this.zoom / 2)}px sans-serif`;
              ctx.textAlign = "center";
              ctx.fillText("🛡️", playerCenterX + 14, groundY - cellSize * 0.7);
              ctx.strokeStyle = "#38bdf8";
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.arc(playerCenterX, groundY - cellSize * 0.4, cellSize * 0.45, -Math.PI * 0.7, Math.PI * 0.7);
              ctx.stroke();
              ctx.restore();
            }

            // Health bar if damaged (< 100)
            if (rp.health !== undefined && rp.health < 100) {
              ctx.save();
              const hpW = 34;
              const hpH = 4;
              const hpX = playerCenterX - hpW / 2;
              const hpY = groundY - cellSize * 1.5 - 7;
              const hpPct = Math.max(0, Math.min(1, rp.health / 100));
              ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
              ctx.fillRect(hpX - 1, hpY - 1, hpW + 2, hpH + 2);
              ctx.fillStyle = hpPct > 0.5 ? "#22c55e" : hpPct > 0.25 ? "#eab308" : "#ef4444";
              ctx.fillRect(hpX, hpY, hpW * hpPct, hpH);
              ctx.restore();
            }

            // Name Tag Badge
            ctx.save();
            ctx.font = "bold 11px 'Outfit', sans-serif";
            ctx.textAlign = "center";
            const tagText = rp.name || "Explorer";
            const tagW = ctx.measureText(tagText).width + 12;
            ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
            ctx.beginPath();
            ctx.roundRect(
              playerCenterX - tagW / 2,
              groundY - cellSize * 1.5,
              tagW,
              16,
              4,
            );
            ctx.fill();
            ctx.fillStyle = "#38bdf8";
            ctx.fillText(tagText, playerCenterX, groundY - cellSize * 1.5 + 12);
            ctx.restore();
          },
        });
      }
    }

    // Execute depth-sorted drawing
    depthList.sort((a, b) => a.yOrder - b.yOrder);
    depthList.forEach((item) => item.draw());

    // ── LAYER 7: PARTICLES & FLOATING DAMAGE TEXT ───────────────
    for (const heart of engine.particles) {
      const screen = worldToScreen(heart.x, heart.y);
      ctx.save();
      ctx.globalAlpha = heart.alpha;
      const loveImg = this.getSpriteImage("ui_expression_love");
      if (loveImg) {
        const sz = 16 * (this.zoom / 2);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(loveImg, screen.sx - sz / 2, screen.sy - sz / 2, sz, sz);
      } else {
        ctx.font = `${16 * (this.zoom / 2)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillStyle = "#f43f5e";
        ctx.fillText("♥", screen.sx, screen.sy);
      }
      ctx.restore();
    }

    for (const chip of engine.woodChips) {
      const screen = worldToScreen(chip.x, chip.y);
      ctx.fillStyle = chip.color;
      ctx.fillRect(screen.sx, screen.sy, chip.size, chip.size);
    }

    for (const text of engine.floatingTexts) {
      const screen = worldToScreen(text.x, text.y);
      ctx.save();
      ctx.globalAlpha = Math.min(1, text.life / 0.4);
      ctx.fillStyle = text.color;
      ctx.font = `bold ${12 * (this.zoom / 2)}px Outfit, sans-serif`;
      ctx.textAlign = "center";
      ctx.strokeStyle = "rgba(0,0,0,0.8)";
      ctx.lineWidth = 3;
      ctx.strokeText(text.text, screen.sx, screen.sy);
      ctx.fillText(text.text, screen.sx, screen.sy);
      ctx.restore();
    }

    // ── LAYER 7b: DRIFTING ATMOSPHERIC PARTICLES (Leaves, Petals, Pollen) ──
    const nowSec = Date.now() / 1000;
    for (let i = 0; i < 24; i++) {
      const seed = i * 137.49;
      const px = ((seed * 43 + nowSec * 35) % (canvas.width + 120)) - 60;
      const py = ((seed * 67 + Math.sin(nowSec * 1.2 + seed) * 30) % (canvas.height + 120)) - 60;
      const isLeaf = i % 3 === 0;
      ctx.save();
      ctx.fillStyle = isLeaf ? "rgba(74, 222, 128, 0.45)" : "rgba(254, 240, 138, 0.4)";
      ctx.beginPath();
      ctx.arc(px, py, isLeaf ? 2.0 : 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ── LAYER 7c: CINEMATIC COLOR TEMPERATURE (Golden Hour Dawn/Dusk) ──
    const hour = engine.worldTime.hour + engine.worldTime.minute / 60;
    let goldenHourIntensity = 0;
    if (hour >= 5.0 && hour <= 7.5) {
      goldenHourIntensity = 1 - Math.abs(hour - 6.25) / 1.25;
    } else if (hour >= 17.5 && hour <= 20.0) {
      goldenHourIntensity = 1 - Math.abs(hour - 18.75) / 1.25;
    }
    if (goldenHourIntensity > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(251, 146, 60, ${0.12 * goldenHourIntensity})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }

    // ── LAYER 8: DYNAMIC NIGHT LIGHTING CUTOUT ──────────────────
    if (engine.worldTime.lightLevel < 0.65) {
      ctx.save();
      const darkness = (0.65 - engine.worldTime.lightLevel) / 0.65;

      if (!this.nightCanvas) {
        this.nightCanvas = document.createElement("canvas");
      }
      if (
        this.nightCanvas.width !== canvas.width ||
        this.nightCanvas.height !== canvas.height
      ) {
        this.nightCanvas.width = canvas.width;
        this.nightCanvas.height = canvas.height;
      }
      const lctx = this.nightCanvas.getContext("2d");

      if (lctx) {
        lctx.clearRect(0, 0, this.nightCanvas.width, this.nightCanvas.height);
        lctx.fillStyle = `rgba(10, 15, 28, ${Math.min(0.90, darkness * 0.95)})`;
        lctx.fillRect(0, 0, this.nightCanvas.width, this.nightCanvas.height);
        lctx.globalCompositeOperation = "destination-out";

        // Cutout around Player
        const activeItem = engine.getActiveItemSlot()?.item;
        const isHoldingTorch = activeItem === "torch";
        if (!this.isWorldGenMode && !this.isMenuMode) {
          const playerScreen = worldToScreen(engine.player.x, engine.player.y);
          const playerRadius = (isHoldingTorch ? 170 : 95) * (this.zoom / 2);

          const playerGlow = lctx.createRadialGradient(
            playerScreen.sx + cellSize / 2,
            playerScreen.sy + cellSize / 2,
            10,
            playerScreen.sx + cellSize / 2,
            playerScreen.sy + cellSize / 2,
            playerRadius,
          );
          playerGlow.addColorStop(0, "rgba(0,0,0,1)");
          playerGlow.addColorStop(0.7, "rgba(0,0,0,0.8)");
          playerGlow.addColorStop(1, "rgba(0,0,0,0)");
          lctx.fillStyle = playerGlow;
          lctx.beginPath();
          lctx.arc(
            playerScreen.sx + cellSize / 2,
            playerScreen.sy + cellSize / 2,
            playerRadius,
            0,
            Math.PI * 2,
          );
          lctx.fill();
        }

        // Cutouts for remote players
        if (engine.remotePlayers && Array.isArray(engine.remotePlayers)) {
          for (const rp of engine.remotePlayers) {
            if (!rp || typeof rp.x !== "number" || typeof rp.y !== "number") continue;
            const rScreen = worldToScreen(rp.x, rp.y);
            const rRadius = 90 * (this.zoom / 2);
            const rGlow = lctx.createRadialGradient(
              rScreen.sx + cellSize / 2,
              rScreen.sy + cellSize / 2,
              10,
              rScreen.sx + cellSize / 2,
              rScreen.sy + cellSize / 2,
              rRadius,
            );
            rGlow.addColorStop(0, "rgba(0,0,0,1)");
            rGlow.addColorStop(0.7, "rgba(0,0,0,0.8)");
            rGlow.addColorStop(1, "rgba(0,0,0,0)");
            lctx.fillStyle = rGlow;
            lctx.beginPath();
            lctx.arc(
              rScreen.sx + cellSize / 2,
              rScreen.sy + cellSize / 2,
              rRadius,
              0,
              Math.PI * 2,
            );
            lctx.fill();
          }
        }

        // Cutout around Campfires
        for (const struct of engine.placedStructures) {
          if (struct.type === "campfire") {
            const screen = worldToScreen(struct.x, struct.y);
            const campRadius = 140 * (this.zoom / 2);
            const campGlow = lctx.createRadialGradient(
              screen.sx + cellSize / 2,
              screen.sy + cellSize / 2,
              10,
              screen.sx + cellSize / 2,
              screen.sy + cellSize / 2,
              campRadius,
            );
            campGlow.addColorStop(0, "rgba(0,0,0,1)");
            campGlow.addColorStop(0.65, "rgba(0,0,0,0.75)");
            campGlow.addColorStop(1, "rgba(0,0,0,0)");
            lctx.fillStyle = campGlow;
            lctx.beginPath();
            lctx.arc(
              screen.sx + cellSize / 2,
              screen.sy + cellSize / 2,
              campRadius,
              0,
              Math.PI * 2,
            );
            lctx.fill();
          }
        }

        lctx.globalCompositeOperation = "source-over";
        ctx.drawImage(this.nightCanvas, 0, 0);
      }
      ctx.restore();
    }

    // ── LAYER 9: BUILDING PREVIEW GHOST (with 3D Block Volumetric Preview) ──
    const activeHotbarItem = engine.getActiveItemSlot()?.item;
    const isHolding3DBlock = activeHotbarItem && activeHotbarItem.startsWith("block_");
    const previewPiece = engine.buildPiece || (isHolding3DBlock ? activeHotbarItem : null);

    if ((engine.isBuildMode || isHolding3DBlock) && previewPiece) {
      const is3D = previewPiece.startsWith("block_");
      const z = is3D ? (engine.buildPreviewZ || 0) : 0;
      const screen = worldToScreen(engine.buildPreviewX, engine.buildPreviewY);

      ctx.save();
      if (is3D) {
        const W = cellSize;
        const tierH = Math.round(W * 0.85);
        const topFaceX = screen.sx;
        const topFaceTopY = screen.sy - (z + 1) * tierH;
        const topFaceH = W;
        const faceTopY = topFaceTopY + topFaceH;
        const faceH = tierH;

        const fillTop = engine.isBuildPreviewValid
          ? "rgba(34, 197, 94, 0.45)"
          : "rgba(239, 68, 68, 0.45)";
        const fillFront = engine.isBuildPreviewValid
          ? "rgba(22, 163, 74, 0.55)"
          : "rgba(220, 38, 38, 0.55)";
        const strokeColor = engine.isBuildPreviewValid ? "#22c55e" : "#ef4444";

        // 1. Top Horizontal Face
        ctx.fillStyle = fillTop;
        ctx.fillRect(topFaceX, topFaceTopY, W, topFaceH);
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(topFaceX, topFaceTopY, W, topFaceH);

        // 2. Front South Vertical Face
        ctx.fillStyle = fillFront;
        ctx.fillRect(topFaceX, faceTopY, W, faceH);
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(topFaceX, faceTopY, W, faceH);

        // Elevation Stack Badge
        ctx.fillStyle = "#ffffff";
        ctx.font = `bold ${Math.max(10, Math.round(11 * (this.zoom / 2)))}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(`Tier ${z + 1}`, topFaceX + W / 2, topFaceTopY - 6);
      } else {
        const topX = screen.sx;
        const topY = screen.sy;
        const topW = cellSize;
        const topH = cellSize;
        const validColor = "rgba(34, 197, 94, 0.45)";
        const invalidColor = "rgba(239, 68, 68, 0.45)";
        const strokeColor = engine.isBuildPreviewValid ? "#22c55e" : "#ef4444";

        ctx.fillStyle = engine.isBuildPreviewValid ? validColor : invalidColor;
        ctx.fillRect(topX, topY, topW, topH);
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 2;
        ctx.strokeRect(topX, topY, topW, topH);
      }
      ctx.restore();
    }

    // ── LAYER 9b: PERSISTENT WORLD-SPACE CLOUD OVERLAY (Always active, independent of player) ──
    if (!(this as any).disableClouds) {
      ctx.save();
      const worldSec = Date.now() / 1000;
      // Gentle wind vector in world space: drifts west to east, slightly south
      const windVx = 0.82;
      const windVy = 0.26;
      const windWorldX = worldSec * windVx;
      const windWorldY = worldSec * windVy;

      const CELL_W = 28;
      const CELL_H = 22;

      const minGX = Math.floor((minTileX - 45 - windWorldX) / CELL_W);
      const maxGX = Math.ceil((maxTileX + 45 - windWorldX) / CELL_W);
      const minGY = Math.floor((minTileY - 45 - windWorldY) / CELL_H);
      const maxGY = Math.ceil((maxTileY + 45 - windWorldY) / CELL_H);

      // Stylized cumulus cloud archetype formations (matching reference art)
      const cloudShapes = [
        // Type 0: Classic 7-puff cumulus formation
        [
          { ox: 0, oy: 0, rMult: 1.0, isTop: true },
          { ox: -0.78, oy: 0.16, rMult: 0.78, isTop: true },
          { ox: 0.80, oy: 0.12, rMult: 0.84, isTop: true },
          { ox: -1.45, oy: 0.30, rMult: 0.58, isTop: false },
          { ox: 1.50, oy: 0.24, rMult: 0.62, isTop: false },
          { ox: -0.42, oy: -0.48, rMult: 0.72, isTop: true },
          { ox: 0.44, oy: -0.42, rMult: 0.75, isTop: true },
        ],
        // Type 1: Stretched billowing cloud with trailing baby puff
        [
          { ox: 0, oy: 0, rMult: 0.95, isTop: true },
          { ox: -0.85, oy: 0.12, rMult: 0.75, isTop: true },
          { ox: 0.82, oy: 0.10, rMult: 0.80, isTop: true },
          { ox: 1.62, oy: 0.20, rMult: 0.55, isTop: false },
          { ox: -1.55, oy: 0.22, rMult: 0.52, isTop: false },
          { ox: -0.32, oy: -0.44, rMult: 0.68, isTop: true },
          { ox: 0.38, oy: -0.40, rMult: 0.72, isTop: true },
          { ox: 2.25, oy: 0.10, rMult: 0.34, isTop: true }, // drifting trailing wisp
        ],
        // Type 2: Tall puffy summer cumulus
        [
          { ox: 0, oy: 0.10, rMult: 1.05, isTop: false },
          { ox: -0.72, oy: 0.20, rMult: 0.76, isTop: false },
          { ox: 0.74, oy: 0.18, rMult: 0.78, isTop: false },
          { ox: -0.30, oy: -0.50, rMult: 0.82, isTop: true },
          { ox: 0.32, oy: -0.45, rMult: 0.85, isTop: true },
          { ox: 0.0, oy: -0.82, rMult: 0.65, isTop: true },
          { ox: -1.35, oy: 0.32, rMult: 0.48, isTop: false },
        ],
      ];

      for (let gy = minGY; gy <= maxGY; gy++) {
        for (let gx = minGX; gx <= maxGX; gx++) {
          const n = Math.sin(gx * 127.1 + gy * 311.7) * 43758.5453123;
          const rand = n - Math.floor(n);
          if (rand < 0.28) continue; // Natural atmospheric distribution

          const n2 = Math.sin(gx * 269.5 + gy * 183.3) * 43758.5453123;
          const rand2 = n2 - Math.floor(n2);
          const n3 = Math.sin(gx * 419.2 + gy * 371.9) * 43758.5453123;
          const rand3 = n3 - Math.floor(n3);

          const cloudWx = gx * CELL_W + windWorldX + (rand2 * 16 - 8);
          const cloudWy = gy * CELL_H + windWorldY + (rand3 * 12 - 6);
          const screen = worldToScreen(cloudWx, cloudWy);

          // 2x in width and 2x in height (scaled from 1.2+rand*0.9 to 2.4+rand*1.8)
          const baseRadius = cellSize * (2.4 + rand * 1.8);
          const shapeIdx = Math.floor(rand2 * cloudShapes.length) % cloudShapes.length;
          const puffs = cloudShapes[shapeIdx];

          // Boundary cull
          const approxBound = baseRadius * 2.8;
          if (
            screen.sx + approxBound < -50 ||
            screen.sx - approxBound > canvas.width + 50 ||
            screen.sy + approxBound < -50 ||
            screen.sy - approxBound > canvas.height + 50
          ) {
            continue;
          }

          // Translucent composite: world and player are visible through the cloud!
          ctx.save();
          ctx.globalAlpha = 0.42;

          // 1. Lower Shadow Underside (cool sky-blue shadow rim on bottom)
          const shadowDy = Math.max(5, baseRadius * 0.15);
          const shadowDx = Math.max(2.5, baseRadius * 0.04);
          ctx.fillStyle = "#8dc5f0";
          ctx.beginPath();
          for (const p of puffs) {
            const px = screen.sx + p.ox * baseRadius + shadowDx;
            const py = screen.sy + p.oy * baseRadius + shadowDy;
            const pr = p.rMult * baseRadius + Math.max(2, baseRadius * 0.05);
            ctx.moveTo(px + pr, py);
            ctx.arc(px, py, pr, 0, Math.PI * 2);
          }
          ctx.fill();

          // 2. Crisp White Cumulus Body (Unified solid shape)
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          for (const p of puffs) {
            const px = screen.sx + p.ox * baseRadius;
            const py = screen.sy + p.oy * baseRadius;
            const pr = p.rMult * baseRadius;
            ctx.moveTo(px + pr, py);
            ctx.arc(px, py, pr, 0, Math.PI * 2);
          }
          ctx.fill();

          // 3. Volumetric Highlights (Soft sunny crests clipped to cloud body)
          ctx.save();
          ctx.beginPath();
          for (const p of puffs) {
            const px = screen.sx + p.ox * baseRadius;
            const py = screen.sy + p.oy * baseRadius;
            const pr = p.rMult * baseRadius;
            ctx.moveTo(px + pr, py);
            ctx.arc(px, py, pr, 0, Math.PI * 2);
          }
          ctx.clip();

          // Puffy volumetric highlights inside each lobe
          ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
          ctx.beginPath();
          for (const p of puffs) {
            const hx = screen.sx + p.ox * baseRadius - p.rMult * baseRadius * 0.12;
            const hy = screen.sy + p.oy * baseRadius - p.rMult * baseRadius * 0.22;
            const hr = p.rMult * baseRadius * 0.68;
            ctx.moveTo(hx + hr, hy);
            ctx.arc(hx, hy, hr, 0, Math.PI * 2);
          }
          ctx.fill();

          // Extra bright upper crest on top-facing puffs
          ctx.fillStyle = "rgba(255, 255, 255, 0.50)";
          ctx.beginPath();
          for (const p of puffs) {
            if (!p.isTop) continue;
            const hx = screen.sx + p.ox * baseRadius - p.rMult * baseRadius * 0.15;
            const hy = screen.sy + p.oy * baseRadius - p.rMult * baseRadius * 0.32;
            const hr = p.rMult * baseRadius * 0.45;
            ctx.moveTo(hx + hr, hy);
            ctx.arc(hx, hy, hr, 0, Math.PI * 2);
          }
          ctx.fill();

          ctx.restore(); // restore clip
          ctx.restore(); // restore globalAlpha
        }
      }
      ctx.restore();
    }

    // ── LAYER 10: QUEST & ADVENTURE JOURNAL MODAL ([J] Key) ─────
    if ((engine as any).showJournal) {
      ctx.save();
      // Dark backdrop
      ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const modalW = Math.min(680, canvas.width - 40);
      const modalH = Math.min(460, canvas.height - 40);
      const mx = (canvas.width - modalW) / 2;
      const my = (canvas.height - modalH) / 2;

      // Outer diary panel frame
      ctx.fillStyle = "#fffbeb";
      ctx.strokeStyle = "#78350f";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(mx, my, modalW, modalH, 12);
      ctx.fill();
      ctx.stroke();

      // Inner ornate header banner
      ctx.fillStyle = "#78350f";
      ctx.beginPath();
      ctx.roundRect(mx + 8, my + 8, modalW - 16, 44, 8);
      ctx.fill();

      ctx.font = "bold 18px 'Outfit', sans-serif";
      ctx.fillStyle = "#fef08a";
      ctx.textAlign = "center";
      ctx.fillText("📖 ADVENTURE JOURNAL & GUILD LOG", mx + modalW / 2, my + 36);

      // Tab bar
      const activeTab = (engine as any).activeJournalTab || "ALMANAC";
      const tabs = [
        { id: "ALMANAC", label: "🌱 Farmer's Almanac" },
        { id: "ANGLER", label: "🎣 Angler's Log" },
        { id: "QUESTS", label: "📜 Village Quests" },
      ];

      const tabW = (modalW - 32) / tabs.length;
      tabs.forEach((tab, ti) => {
        const tx = mx + 16 + ti * tabW;
        const ty = my + 60;
        const isSelected = activeTab === tab.id;
        ctx.fillStyle = isSelected ? "#fef3c7" : "#e2e8f0";
        ctx.strokeStyle = isSelected ? "#b45309" : "#94a3b8";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(tx + 2, ty, tabW - 4, 30, 6);
        ctx.fill();
        ctx.stroke();

        ctx.font = isSelected ? "bold 13px sans-serif" : "12px sans-serif";
        ctx.fillStyle = isSelected ? "#78350f" : "#475569";
        ctx.textAlign = "center";
        ctx.fillText(tab.label, tx + tabW / 2, ty + 20);
      });

      // Tab Content Area
      const contentY = my + 104;
      if (activeTab === "ALMANAC") {
        // Full 11 crops list with seasonal badge & discovery
        ctx.font = "bold 13px sans-serif";
        ctx.fillStyle = "#78350f";
        ctx.textAlign = "left";
        ctx.fillText(`Current Season: ${(engine.worldTime as any).season || "Spring"} (Day ${engine.worldTime.dayNumber})`, mx + 24, contentY + 14);

        const CROPS_LIST = [
          { name: "Cabbage", season: "Spring", icon: "cabbage_05" },
          { name: "Carrot", season: "Spring", icon: "carrot_05" },
          { name: "Parsnip", season: "Spring", icon: "parsnip_05" },
          { name: "Radish", season: "Spring", icon: "radish_05" },
          { name: "Wheat", season: "Summer", icon: "wheat_05" },
          { name: "Sunflower", season: "Summer", icon: "sunflower_05" },
          { name: "Cauliflower", season: "Summer", icon: "cauliflower_05" },
          { name: "Pumpkin", season: "Autumn", icon: "pumpkin_05" },
          { name: "Beetroot", season: "Autumn", icon: "beetroot_05" },
          { name: "Kale", season: "Autumn", icon: "kale_05" },
          { name: "Potato", season: "Autumn", icon: "potato_05" },
        ];

        CROPS_LIST.forEach((c, idx) => {
          const col = idx % 4;
          const row = Math.floor(idx / 4);
          const cx = mx + 24 + col * ((modalW - 48) / 4);
          const cy = contentY + 30 + row * 90;

          ctx.fillStyle = "#ffffff";
          ctx.strokeStyle = "#cbd5e1";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(cx, cy, (modalW - 72) / 4, 80, 8);
          ctx.fill();
          ctx.stroke();

          // Crop icon
          const cropImg = this.getCropImage(c.icon);
          if (cropImg) {
            ctx.drawImage(cropImg, cx + 8, cy + 12, 32, 32);
          }

          ctx.font = "bold 12px sans-serif";
          ctx.fillStyle = "#0f172a";
          ctx.textAlign = "left";
          ctx.fillText(c.name, cx + 46, cy + 24);

          ctx.font = "10px sans-serif";
          ctx.fillStyle = c.season === "Spring" ? "#16a34a" : c.season === "Summer" ? "#d97706" : "#b45309";
          ctx.fillText(c.season, cx + 46, cy + 40);

          ctx.fillStyle = "#64748b";
          ctx.fillText("✓ Recorded", cx + 46, cy + 56);
        });
      } else if (activeTab === "ANGLER") {
        ctx.font = "bold 13px sans-serif";
        ctx.fillStyle = "#78350f";
        ctx.textAlign = "left";
        ctx.fillText("Freshwater & Deep Ocean Species Log", mx + 24, contentY + 14);

        const FISH_LIST = [
          { name: "Sunnyside Bass", rarity: "Common", weight: "2.4 kg", habitat: "Village Pond" },
          { name: "River Salmon", rarity: "Uncommon", weight: "4.1 kg", habitat: "Swift Rivers" },
          { name: "Rainbow Trout", rarity: "Uncommon", weight: "3.2 kg", habitat: "Clear Lakes" },
          { name: "Golden Carp", rarity: "Rare", weight: "5.8 kg", habitat: "Deep Lakes" },
          { name: "Midnight Catfish", rarity: "Rare", weight: "7.0 kg", habitat: "Night Waters" },
          { name: "Great Reef Shark", rarity: "Legendary", weight: "42.5 kg", habitat: "Deep Ocean" },
        ];

        FISH_LIST.forEach((f, idx) => {
          const col = idx % 2;
          const row = Math.floor(idx / 2);
          const fx = mx + 24 + col * ((modalW - 48) / 2);
          const fy = contentY + 30 + row * 95;

          ctx.fillStyle = "#ffffff";
          ctx.strokeStyle = "#cbd5e1";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(fx, fy, (modalW - 64) / 2, 85, 8);
          ctx.fill();
          ctx.stroke();

          ctx.font = "bold 24px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("🐟", fx + 32, fy + 48);

          ctx.font = "bold 13px sans-serif";
          ctx.fillStyle = "#0f172a";
          ctx.textAlign = "left";
          ctx.fillText(f.name, fx + 60, fy + 26);

          ctx.font = "11px sans-serif";
          ctx.fillStyle = f.rarity === "Legendary" ? "#e11d48" : f.rarity === "Rare" ? "#9333ea" : "#2563eb";
          ctx.fillText(`${f.rarity} • Max: ${f.weight}`, fx + 60, fy + 46);

          ctx.fillStyle = "#64748b";
          ctx.fillText(`Habitat: ${f.habitat}`, fx + 60, fy + 64);
        });
      } else {
        // Quests tab
        ctx.font = "bold 13px sans-serif";
        ctx.fillStyle = "#78350f";
        ctx.textAlign = "left";
        ctx.fillText("Village Notice Board Tasks (Rewards Gold Coins)", mx + 24, contentY + 14);

        const QUESTS_LIST = [
          { title: "Milling for the Outpost", desc: "Deliver 10 Wheat to the Windmill to grind into flour.", reward: "25 Coins", status: "Active" },
          { title: "Bakery Warmth", desc: "Bake 2 Fresh Loaves of Bread in the Stone Oven.", reward: "30 Coins", status: "Active" },
          { title: "Midnight Vanguard", desc: "Defend the settlement against 3 midnight invading skeletons.", reward: "50 Coins", status: "Active" },
          { title: "Ocean Wayfarer", desc: "Board a Coracle Boat and explore an offshore island.", reward: "40 Coins", status: "Completed" },
        ];

        QUESTS_LIST.forEach((q, idx) => {
          const qy = contentY + 30 + idx * 72;
          ctx.fillStyle = "#ffffff";
          ctx.strokeStyle = "#cbd5e1";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(mx + 24, qy, modalW - 48, 64, 8);
          ctx.fill();
          ctx.stroke();

          ctx.font = "bold 13px sans-serif";
          ctx.fillStyle = "#0f172a";
          ctx.textAlign = "left";
          ctx.fillText(q.title, mx + 40, qy + 24);

          ctx.font = "11px sans-serif";
          ctx.fillStyle = "#64748b";
          ctx.fillText(q.desc, mx + 40, qy + 44);

          // Reward & status badge
          ctx.fillStyle = q.status === "Completed" ? "#dcfce7" : "#fef3c7";
          ctx.beginPath();
          ctx.roundRect(mx + modalW - 160, qy + 16, 120, 32, 6);
          ctx.fill();

          ctx.font = "bold 11px sans-serif";
          ctx.fillStyle = q.status === "Completed" ? "#16a34a" : "#b45309";
          ctx.textAlign = "center";
          ctx.fillText(`🪙 ${q.reward} [${q.status}]`, mx + modalW - 100, qy + 36);
        });
      }

      // Footer
      ctx.font = "11px sans-serif";
      ctx.fillStyle = "#78350f";
      ctx.textAlign = "center";
      ctx.fillText("Press [J] or [ESC] to close journal • Click tabs 1-3 to switch categories", mx + modalW / 2, my + modalH - 14);

      ctx.restore();
    }
  }

  /**
   * Renders a dropped item on the ground with 100% opacity,
   * authentic item disc base, bobbing animation, and crisp item sprite/stack badge.
   */
  public drawDroppedItem(
    ctx: CanvasRenderingContext2D,
    item: DroppedItem,
    worldToScreen: (x: number, y: number) => { sx: number; sy: number },
    cellSize: number,
  ) {
    const screen = worldToScreen(item.x, item.y);
    const bobY = Math.sin(item.bobTimer || 0) * 3;
    const centerX = screen.sx + cellSize / 2;
    const groundY = screen.sy + cellSize / 2 + 4;

    ctx.save();
    ctx.globalAlpha = 1.0;
    ctx.imageSmoothingEnabled = false;

    // 1. Solid grounding shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.ellipse(
      centerX,
      groundY + 3,
      7 * (this.zoom / 2),
      3.5 * (this.zoom / 2),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // 2. Sunnyside World Item Disc (wood pedestal)
    if (this.itemDiscImg && this.itemDiscImg.complete && this.itemDiscImg.naturalWidth > 0) {
      const discW = 18 * (this.zoom / 2);
      const discH = 19 * (this.zoom / 2);
      ctx.drawImage(
        this.itemDiscImg,
        centerX - discW / 2,
        groundY - discH / 2,
        discW,
        discH,
      );
    }

    // 3. 100% Opaque Item Sprite (or high-contrast fallback)
    const sprite = this.getItemSprite(item.item);
    const itemSize = 16 * (this.zoom / 2);
    const itemDrawY = groundY - itemSize / 2 - 3 + bobY;

    if (sprite && sprite.complete && sprite.naturalWidth > 0) {
      ctx.drawImage(
        sprite,
        centerX - itemSize / 2,
        itemDrawY,
        itemSize,
        itemSize,
      );
    } else {
      const def = (ITEM_CATALOG as any)[item.item];
      ctx.fillStyle = "#ffffff";
      ctx.font = `bold ${14 * (this.zoom / 2)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        def?.icon || "📦",
        centerX,
        itemDrawY + itemSize / 2,
      );
    }

    // 4. Item Stack Count (Opaque badge)
    if (item.count > 1) {
      const countStr = `${item.count}`;
      ctx.font = `bold ${9 * (this.zoom / 2)}px 'JetBrains Mono', monospace`;
      const tw = ctx.measureText(countStr).width;
      const badgeW = tw + 6;
      const badgeH = 11 * (this.zoom / 2);
      const badgeX = centerX + 3 * (this.zoom / 2);
      const badgeY = itemDrawY + itemSize - 4;

      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 2);
      } else {
        ctx.rect(badgeX, badgeY, badgeW, badgeH);
      }
      ctx.fill();
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#fef08a";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(countStr, badgeX + badgeW / 2, badgeY + badgeH / 2);
    }

    ctx.restore();
  }

  /**
   * Renders a volumetric authentic 3D isometric cube with:
   * - Top Face: Sunlit 2:1 isometric diamond rhombus receiving direct daylight
   * - Left Face: Vertical facet receiving diffuse fill light with perspective texture
   * - Right Face: Deep directional shadow vertical facet
   * - Central 3D Ridge: Crisp dividing edge where left and right faces meet
   * - Multi-Tier Stacking: Base chevron \/ of tier z+1 perfectly aligns with top diamond of tier z
   * - Ground Drop Shadow: Ambient ground shadow under tier z = 0
   */
  public render3DBlock(
    ctx: CanvasRenderingContext2D,
    block: Placed3DBlock,
    engine: any,
    cellSize: number,
    worldToScreen: (wx: number, wy: number) => { sx: number; sy: number },
  ) {
    const rawScreen = worldToScreen(block.x, block.y);
    const shakeOffset =
      block.shakeTimer && block.shakeTimer > 0 ? Math.random() * 4 - 2 : 0;
    const sx = rawScreen.sx + shakeOffset;
    const sy = rawScreen.sy;

    const isTestBlock = block.material === "block_test" || (block as any).opacity !== undefined;
    const blockOpacity = (block as any).opacity !== undefined ? (block as any).opacity : (block.material === "block_test" ? 0.5 : 1.0);

    if (blockOpacity < 1.0) {
      ctx.save();
      ctx.globalAlpha = blockOpacity;
    }

    const W = cellSize;
    // Consistent 2.5D tier vertical height increment (scaled to match player character visual height)
    const tierH = Math.round(W * 0.85);

    // Top face is an oblique square (W x W) elevated by (z + 1) * tierH above ground tile (sx, sy)
    const topFaceTopY = sy - (block.z + 1) * tierH;
    const topFaceH = W;
    // Front south face drops vertically down by tierH from the bottom edge of top face
    const faceTopY = topFaceTopY + topFaceH; // = sy + W - (block.z + 1) * tierH
    const faceBottomY = faceTopY + tierH;    // = sy + W - block.z * tierH
    const groundBottomY = sy + W;

    // Check adjacent neighbors at same elevation to join continuous walls seamlessly
    const hasEast = !!engine.getBlockAt(block.x + 1, block.y, block.z);
    const hasWest = !!engine.getBlockAt(block.x - 1, block.y, block.z);
    const hasNorth = !!engine.getBlockAt(block.x, block.y - 1, block.z);
    const hasSouth = !!engine.getBlockAt(block.x, block.y + 1, block.z);
    const hasBlockAbove = !!engine.getBlockAt(block.x, block.y, block.z + 1);
    const faceW = W + (hasEast ? 1 : 0); // eliminate 1px subpixel seams between joined wall blocks

    // ── 0. GROUND CONTACT SHADOW & HEIGHT-AWARE CAST SHADOW ──
    if (block.z === 0 && !hasSouth) {
      // Subtle ground contact ambient line along base of front face
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
      ctx.fillRect(sx, groundBottomY - 1, faceW, 2);
      ctx.restore();
    }

    // Directional cast shadow extending northward proportional to total height
    if (!hasNorth && !hasBlockAbove) {
      const shadowLength = Math.round((block.z + 1) * tierH * 0.45);
      ctx.save();
      ctx.fillStyle = "rgba(8, 16, 26, 0.18)";
      ctx.beginPath();
      ctx.moveTo(sx, topFaceTopY + topFaceH * 0.3);
      ctx.lineTo(sx - shadowLength * 0.35, topFaceTopY - shadowLength);
      ctx.lineTo(sx + W - shadowLength * 0.35, topFaceTopY - shadowLength);
      ctx.lineTo(sx + W, topFaceTopY + topFaceH * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // ── 1. FRONT VERTICAL FACE (Direct South-Facing, Directional Diffuse Shade) ──
    if (!hasSouth) {
      ctx.save();
      const faceW = W + (hasEast ? 1 : 0); // eliminate 1px subpixel seams between joined wall blocks
      const faceH = tierH + 1; // 1px overlap with block below

      switch (block.material) {
        case "block_grass": {
          if (this.tilesetImg && this.tilesetImg.complete) {
            const fc = TILE_CROPS["cliff_face_center"];
            ctx.drawImage(this.tilesetImg, fc.x, fc.y, fc.w, fc.h, sx, faceTopY, faceW, faceH);
            const oc = TILE_CROPS["cliff_overhang_s"];
            ctx.drawImage(this.tilesetImg, oc.x, oc.y, oc.w, oc.h, sx, faceTopY - Math.round(faceH * 0.25), faceW, Math.round(faceH * 0.55));
          } else {
            ctx.fillStyle = "#b76145";
            ctx.fillRect(sx, faceTopY, faceW, faceH);
            ctx.fillStyle = "#a8543a";
            ctx.fillRect(sx, faceTopY + Math.round(faceH * 0.5), faceW, 2);
            ctx.fillStyle = "#63c74d";
            ctx.fillRect(sx, faceTopY, faceW, Math.round(faceH * 0.32));
            ctx.fillStyle = "#7bcf5c";
            ctx.fillRect(sx, faceTopY, faceW, 2);
          }
          break;
        }
        case "block_dirt": {
          if (this.tilesetImg && this.tilesetImg.complete) {
            const fc = TILE_CROPS["cliff_face_center"];
            ctx.drawImage(this.tilesetImg, fc.x, fc.y, fc.w, fc.h, sx, faceTopY, faceW, faceH);
          } else {
            ctx.fillStyle = "#b76145";
            ctx.fillRect(sx, faceTopY, faceW, faceH);
            ctx.fillStyle = "#a8543a";
            ctx.fillRect(sx, faceTopY + Math.round(faceH * 0.5), faceW, 2);
            ctx.fillStyle = "#c1755a";
            ctx.fillRect(sx + 2, faceTopY + 2, faceW - 4, 2);
          }
          break;
        }
        case "block_farmland": {
          if (this.tilesetImg && this.tilesetImg.complete) {
            const fc = TILE_CROPS["cliff_face_center"];
            ctx.drawImage(this.tilesetImg, fc.x, fc.y, fc.w, fc.h, sx, faceTopY, faceW, faceH);
            ctx.fillStyle = "rgba(180, 110, 75, 0.30)";
            ctx.fillRect(sx, faceTopY, faceW, faceH);
          } else {
            ctx.fillStyle = "#a86649";
            ctx.fillRect(sx, faceTopY, faceW, faceH);
            ctx.fillStyle = "#8a4f32";
            ctx.fillRect(sx, faceTopY + Math.round(faceH * 0.5), faceW, 2);
          }
          break;
        }
        case "block_sand": {
          ctx.fillStyle = "#d97706";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          ctx.fillStyle = "#b45309";
          ctx.fillRect(sx, faceTopY + Math.round(faceH * 0.35), faceW, 1.5);
          ctx.fillRect(sx, faceTopY + Math.round(faceH * 0.7), faceW, 1.5);
          ctx.fillStyle = "#fef08a";
          ctx.fillRect(sx + Math.round(faceW * 0.3), faceTopY + Math.round(faceH * 0.2), 2, 2);
          ctx.fillRect(sx + Math.round(faceW * 0.75), faceTopY + Math.round(faceH * 0.55), 2, 2);
          break;
        }
        case "block_sandstone": {
          ctx.fillStyle = "#b45309";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          ctx.fillStyle = "#78350f";
          ctx.fillRect(sx, faceTopY + Math.round(faceH * 0.45), faceW, 2);
          const sOffset = (block.x % 2 === 0) ? 0.4 : 0.6;
          ctx.fillRect(sx + Math.round(faceW * sOffset), faceTopY, 2, Math.round(faceH * 0.45));
          ctx.fillRect(sx + Math.round(faceW * (1 - sOffset)), faceTopY + Math.round(faceH * 0.45), 2, Math.round(faceH * 0.55));
          break;
        }
        case "block_stone": {
          ctx.fillStyle = "#475569";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          ctx.strokeStyle = "#1e293b";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx, faceTopY + Math.round(faceH * 0.5));
          ctx.lineTo(sx + faceW, faceTopY + Math.round(faceH * 0.5));
          ctx.stroke();
          const jOffset = (block.x % 2 === 0) ? 0.35 : 0.65;
          ctx.beginPath();
          ctx.moveTo(sx + Math.round(faceW * jOffset), faceTopY);
          ctx.lineTo(sx + Math.round(faceW * jOffset), faceTopY + Math.round(faceH * 0.5));
          ctx.moveTo(sx + Math.round(faceW * (1 - jOffset)), faceTopY + Math.round(faceH * 0.5));
          ctx.lineTo(sx + Math.round(faceW * (1 - jOffset)), faceBottomY);
          ctx.stroke();
          ctx.fillStyle = "#334155";
          ctx.fillRect(sx + Math.round(faceW * 0.2), faceTopY + Math.round(faceH * 0.3), 2, 2);
          ctx.fillRect(sx + Math.round(faceW * 0.75), faceTopY + Math.round(faceH * 0.7), 2, 2);
          break;
        }
        case "block_stone_slab": {
          ctx.fillStyle = "#64748b";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          ctx.fillStyle = "#94a3b8";
          ctx.fillRect(sx, faceTopY, faceW, 2);
          ctx.fillStyle = "#334155";
          ctx.fillRect(sx, faceBottomY - 2, faceW, 2);
          break;
        }
        case "block_path": {
          ctx.fillStyle = "#78350f";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          ctx.fillStyle = "#a16207";
          ctx.fillRect(sx, faceTopY, faceW, 2);
          ctx.fillStyle = "#94a3b8";
          ctx.fillRect(sx + Math.round(faceW * 0.3), faceTopY + Math.round(faceH * 0.4), 3, 2);
          ctx.fillStyle = "#451a03";
          ctx.fillRect(sx + Math.round(faceW * 0.65), faceTopY + Math.round(faceH * 0.6), 2, 2);
          break;
        }
        case "block_wood": {
          ctx.fillStyle = "#78350f";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          ctx.fillStyle = "#451a03";
          ctx.fillRect(sx + Math.round(faceW * 0.33), faceTopY, 1.5, faceH);
          ctx.fillRect(sx + Math.round(faceW * 0.66), faceTopY, 1.5, faceH);
          ctx.fillStyle = "#92400e";
          ctx.fillRect(sx + 2, faceTopY + Math.round(faceH * 0.25), Math.round(faceW * 0.25), 1);
          ctx.fillRect(sx + Math.round(faceW * 0.4), faceTopY + Math.round(faceH * 0.65), Math.round(faceW * 0.22), 1);
          break;
        }
        case "block_log": {
          ctx.fillStyle = "#451a03";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          ctx.fillStyle = "#78350f";
          ctx.fillRect(sx + Math.round(faceW * 0.15), faceTopY, Math.round(faceW * 0.15), faceH);
          ctx.fillRect(sx + Math.round(faceW * 0.45), faceTopY, Math.round(faceW * 0.18), faceH);
          ctx.fillRect(sx + Math.round(faceW * 0.75), faceTopY, Math.round(faceW * 0.15), faceH);
          ctx.fillStyle = "#270e02";
          ctx.fillRect(sx + Math.round(faceW * 0.35), faceTopY, 1.5, faceH);
          ctx.fillRect(sx + Math.round(faceW * 0.65), faceTopY, 1.5, faceH);
          break;
        }
        case "block_brick": {
          ctx.fillStyle = "#7f1d1d";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          ctx.strokeStyle = "#450a0a";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx, faceTopY + Math.round(faceH * 0.33));
          ctx.lineTo(sx + faceW, faceTopY + Math.round(faceH * 0.33));
          ctx.moveTo(sx, faceTopY + Math.round(faceH * 0.66));
          ctx.lineTo(sx + faceW, faceTopY + Math.round(faceH * 0.66));
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(sx + Math.round(faceW * 0.5), faceTopY);
          ctx.lineTo(sx + Math.round(faceW * 0.5), faceTopY + Math.round(faceH * 0.33));
          ctx.moveTo(sx + Math.round(faceW * 0.25), faceTopY + Math.round(faceH * 0.33));
          ctx.lineTo(sx + Math.round(faceW * 0.25), faceTopY + Math.round(faceH * 0.66));
          ctx.moveTo(sx + Math.round(faceW * 0.75), faceTopY + Math.round(faceH * 0.33));
          ctx.lineTo(sx + Math.round(faceW * 0.75), faceTopY + Math.round(faceH * 0.66));
          ctx.moveTo(sx + Math.round(faceW * 0.5), faceTopY + Math.round(faceH * 0.66));
          ctx.lineTo(sx + Math.round(faceW * 0.5), faceBottomY);
          ctx.stroke();
          break;
        }
        case "block_plaster": {
          ctx.fillStyle = "#f1f5f9";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          ctx.fillStyle = "#451a03";
          const postW = Math.max(3, Math.round(faceW * 0.12));
          if (!hasWest) ctx.fillRect(sx, faceTopY, postW, faceH);
          if (!hasEast) ctx.fillRect(sx + faceW - postW, faceTopY, postW, faceH);
          ctx.fillRect(sx, faceBottomY - Math.max(2, Math.round(faceH * 0.12)), faceW, Math.max(2, Math.round(faceH * 0.12)));
          if (!hasWest && !hasEast) {
            ctx.strokeStyle = "#5c361b";
            ctx.lineWidth = postW;
            ctx.beginPath();
            ctx.moveTo(sx + postW, faceTopY);
            ctx.lineTo(sx + faceW - postW, faceBottomY - 2);
            ctx.stroke();
          } else {
            ctx.fillStyle = "#5c361b";
            ctx.fillRect(sx, faceTopY + Math.round(faceH * 0.45), faceW, Math.max(2, Math.round(faceH * 0.1)));
          }
          break;
        }
        case "block_glass": {
          ctx.fillStyle = "rgba(56, 189, 248, 0.40)";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.70)";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(sx + (hasWest ? 0 : 2), faceTopY + 2, faceW - (hasWest ? 0 : 2) - (hasEast ? 0 : 2), faceH - 4);
          ctx.beginPath();
          ctx.moveTo(sx + faceW / 2, faceTopY + 2);
          ctx.lineTo(sx + faceW / 2, faceBottomY - 2);
          ctx.moveTo(sx + (hasWest ? 0 : 2), faceTopY + faceH / 2);
          ctx.lineTo(sx + faceW - (hasEast ? 0 : 2), faceTopY + faceH / 2);
          ctx.stroke();
          ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx + 4, faceTopY + faceH - 4);
          ctx.lineTo(sx + faceW - 4, faceTopY + 4);
          ctx.stroke();
          break;
        }
        case "block_iron": {
          ctx.fillStyle = "#334155";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          ctx.strokeStyle = "#1e293b";
          ctx.lineWidth = 1;
          ctx.strokeRect(sx + (hasWest ? 0 : 3), faceTopY + 3, faceW - (hasWest ? 0 : 3) - (hasEast ? 0 : 3), faceH - 6);
          ctx.fillStyle = "#94a3b8";
          if (!hasWest) {
            ctx.fillRect(sx + 4, faceTopY + 4, 2, 2);
            ctx.fillRect(sx + 4, faceBottomY - 6, 2, 2);
          }
          if (!hasEast) {
            ctx.fillRect(sx + faceW - 6, faceTopY + 4, 2, 2);
            ctx.fillRect(sx + faceW - 6, faceBottomY - 6, 2, 2);
          }
          break;
        }
        case "block_gold": {
          ctx.fillStyle = "#ca8a04";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          ctx.fillStyle = "#eab308";
          ctx.fillRect(sx + (hasWest ? 0 : 3), faceTopY + 3, faceW - (hasWest ? 0 : 3) - (hasEast ? 0 : 3), faceH - 6);
          ctx.fillStyle = "#fef08a";
          if (!hasWest) ctx.fillRect(sx + 5, faceTopY + 5, 2, Math.round(faceH * 0.4));
          ctx.fillRect(sx + (hasWest ? 0 : 5), faceTopY + 5, Math.round(faceW * 0.4), 2);
          break;
        }
        case "block_mossy_stone": {
          ctx.fillStyle = "#475569";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          ctx.strokeStyle = "#1e293b";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx, faceTopY + Math.round(faceH * 0.5));
          ctx.lineTo(sx + faceW, faceTopY + Math.round(faceH * 0.5));
          ctx.stroke();
          ctx.fillStyle = "#15803d";
          ctx.fillRect(sx + Math.round(faceW * 0.2), faceTopY, Math.round(faceW * 0.3), Math.round(faceH * 0.45));
          ctx.fillRect(sx + Math.round(faceW * 0.65), faceTopY, Math.round(faceW * 0.25), Math.round(faceH * 0.7));
          ctx.fillStyle = "#22c55e";
          ctx.fillRect(sx + Math.round(faceW * 0.25), faceTopY + Math.round(faceH * 0.2), 2, Math.round(faceH * 0.35));
          ctx.fillRect(sx + Math.round(faceW * 0.72), faceTopY + Math.round(faceH * 0.35), 2, Math.round(faceH * 0.4));
          break;
        }
        case "block_test": {
          ctx.fillStyle = "#0284c7";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          ctx.fillStyle = "#e0f2fe";
          ctx.font = `bold ${Math.max(9, Math.round(W * 0.20))}px sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText("TEST", sx + faceW / 2, faceTopY + faceH / 2 + 4);
          break;
        }
        default: {
          ctx.fillStyle = "#475569";
          ctx.fillRect(sx, faceTopY, faceW, faceH);
          break;
        }
      }

      // Exposed Side Facets (directional shadow when neighbor is missing)
      if (!hasEast) {
        const sideW = Math.max(2, Math.round(W * 0.14));
        ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
        ctx.fillRect(sx + W - sideW, faceTopY, sideW, faceH);
      }
      if (!hasWest) {
        const sideW = Math.max(1, Math.round(W * 0.08));
        ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
        ctx.fillRect(sx, faceTopY, sideW, faceH);
      }

      // Bottom shadow bevel line
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.fillRect(sx, faceBottomY - 1, faceW, 1);
      ctx.restore();
    }

    // ── 2. TOP HORIZONTAL FACE (Sunlit Overhead Surface) ──
    if (!hasBlockAbove) {
      ctx.save();
      const topW = W + (hasEast ? 1 : 0);
      const topH = topFaceH + (hasSouth ? 1 : 0);

      switch (block.material) {
        case "block_grass": {
          if (this.tilesetImg && this.tilesetImg.complete) {
            const gc = TILE_CROPS["grass_textured_01"];
            ctx.drawImage(this.tilesetImg, gc.x, gc.y, gc.w, gc.h, sx, topFaceTopY, topW, topH);
          } else {
            ctx.fillStyle = "#5ea326";
            ctx.fillRect(sx, topFaceTopY, topW, topH);
            ctx.fillStyle = "#74c431";
            ctx.fillRect(sx + Math.round(topW * 0.3), topFaceTopY + Math.round(topH * 0.3), 3, 2);
            ctx.fillRect(sx + Math.round(topW * 0.7), topFaceTopY + Math.round(topH * 0.6), 2, 3);
          }
          break;
        }
        case "block_dirt": {
          if (this.tilesetImg && this.tilesetImg.complete) {
            const dc = TILE_CROPS["cliff_face_variant"];
            ctx.drawImage(this.tilesetImg, dc.x, dc.y, dc.w, dc.h, sx, topFaceTopY, topW, topH);
          } else {
            ctx.fillStyle = "#c1755a";
            ctx.fillRect(sx, topFaceTopY, topW, topH);
            ctx.fillStyle = "#b76145";
            ctx.fillRect(sx + Math.round(topW * 0.2), topFaceTopY + Math.round(topH * 0.4), 2, 2);
            ctx.fillRect(sx + Math.round(topW * 0.65), topFaceTopY + Math.round(topH * 0.25), 3, 2);
            ctx.fillStyle = "#d18c73";
            ctx.fillRect(sx + Math.round(topW * 0.5), topFaceTopY + Math.round(topH * 0.7), 2, 2);
          }
          break;
        }
        case "block_farmland": {
          // 1. Warm loam soil base (dirt_tile_01)
          if (this.tilesetImg && this.tilesetImg.complete) {
            const dirtCrop = TILE_CROPS["dirt_tile_01"];
            ctx.drawImage(this.tilesetImg, dirtCrop.x, dirtCrop.y, dirtCrop.w, dirtCrop.h, sx, topFaceTopY, topW, topH);
          } else {
            ctx.fillStyle = "#cb9264";
            ctx.fillRect(sx, topFaceTopY, topW, topH);
          }

          // 2. Beveled circular/octagonal tilled planting mound with central dark hole (soil_04)
          if (this.soilImg && this.soilImg.complete && this.soilImg.naturalWidth > 0) {
            const soilW = topW;
            const soilH = Math.round(topH * (12 / 16));
            const soilY = topFaceTopY + Math.round(topH * (2 / 16));
            ctx.drawImage(this.soilImg, sx, soilY, soilW, soilH);
          } else {
            // High fidelity procedural fallback matching media_1795971346574_2a651d22.png
            const cx = sx + topW / 2;
            const cy = topFaceTopY + topH / 2;
            const r = topW * 0.36;
            ctx.fillStyle = "#b0785d";
            ctx.beginPath();
            ctx.ellipse(cx, cy, r, r * 0.8, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#a86649";
            ctx.beginPath();
            ctx.ellipse(cx, cy, r * 0.72, r * 0.58, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#462c2f";
            ctx.beginPath();
            ctx.ellipse(cx, cy, r * 0.42, r * 0.36, 0, 0, Math.PI * 2);
            ctx.fill();
          }

          // 3. If crops planted on this block, render mature crop nestled inside dark planting hole
          const cropRes = engine.worldManager.getResourceAt(block.x + 0.5, block.y + 0.5, 0.6);
          if (!hasBlockAbove && cropRes && cropRes.type === "crop" && !cropRes.isDepleted) {
            const cropType = String(cropRes.lootItem || "carrot");
            const cropImg = this.getCropImage(cropType);
            if (cropImg) {
              // Native pixel aspect crop sizing with clear vertical breathing room
              const nw = cropImg.naturalWidth || 10;
              const nh = cropImg.naturalHeight || 13;
              const cropW = Math.round(topW * (nw / 16));
              const cropH = Math.round(topH * (nh / 16));
              // In soil_04 at y=2/16, the hole's bottom edge is at 9.0/16 of topH
              const cropBottomY = topFaceTopY + Math.round(topH * (9.0 / 16));
              ctx.drawImage(
                cropImg,
                sx + Math.round((topW - cropW) / 2),
                cropBottomY - cropH,
                cropW,
                cropH
              );
            }
          }
          break;
        }
        case "block_sand": {
          ctx.fillStyle = "#eab308";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          ctx.fillStyle = "#ca8a04";
          ctx.fillRect(sx + 2, topFaceTopY + Math.round(topH * 0.3), topW - 4, 1.5);
          ctx.fillRect(sx + 4, topFaceTopY + Math.round(topH * 0.7), topW - 8, 1.5);
          ctx.fillStyle = "#fef08a";
          ctx.fillRect(sx + Math.round(topW * 0.4), topFaceTopY + Math.round(topH * 0.2), 2, 2);
          ctx.fillRect(sx + Math.round(topW * 0.75), topFaceTopY + Math.round(topH * 0.5), 2, 2);
          break;
        }
        case "block_sandstone": {
          ctx.fillStyle = "#f59e0b";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          ctx.fillStyle = "#fbbf24";
          ctx.fillRect(sx + 2, topFaceTopY + 2, topW - 4, 2);
          ctx.strokeStyle = "#d97706";
          ctx.lineWidth = 1;
          ctx.beginPath();
          if (!hasNorth) { ctx.moveTo(sx, topFaceTopY + 1); ctx.lineTo(sx + topW, topFaceTopY + 1); }
          if (!hasSouth) { ctx.moveTo(sx, topFaceTopY + topH - 1); ctx.lineTo(sx + topW, topFaceTopY + topH - 1); }
          if (!hasWest) { ctx.moveTo(sx + 1, topFaceTopY); ctx.lineTo(sx + 1, topFaceTopY + topH); }
          if (!hasEast) { ctx.moveTo(sx + topW - 1, topFaceTopY); ctx.lineTo(sx + topW - 1, topFaceTopY + topH); }
          ctx.stroke();
          break;
        }
        case "block_stone": {
          ctx.fillStyle = "#64748b";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          ctx.fillStyle = "#94a3b8";
          ctx.fillRect(sx + Math.round(topW * 0.25), topFaceTopY + Math.round(topH * 0.3), 3, 2);
          ctx.fillRect(sx + Math.round(topW * 0.7), topFaceTopY + Math.round(topH * 0.6), 2, 3);
          ctx.fillStyle = "#334155";
          ctx.fillRect(sx + Math.round(topW * 0.5), topFaceTopY + Math.round(topH * 0.45), 2, 2);
          break;
        }
        case "block_stone_slab": {
          ctx.fillStyle = "#94a3b8";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          ctx.fillStyle = "#64748b";
          ctx.fillRect(sx, topFaceTopY + Math.round(topH * 0.5), topW, 1.5);
          ctx.fillRect(sx + Math.round(topW * 0.5), topFaceTopY, 1.5, topH);
          ctx.fillStyle = "#cbd5e1";
          ctx.fillRect(sx + 2, topFaceTopY + 2, Math.round(topW * 0.4), 2);
          break;
        }
        case "block_path": {
          ctx.fillStyle = "#a16207";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          ctx.fillStyle = "#cbd5e1";
          ctx.fillRect(sx + Math.round(topW * 0.25), topFaceTopY + Math.round(topH * 0.35), 3, 2);
          ctx.fillRect(sx + Math.round(topW * 0.7), topFaceTopY + Math.round(topH * 0.65), 2, 2);
          ctx.fillStyle = "#78350f";
          ctx.fillRect(sx + Math.round(topW * 0.5), topFaceTopY + Math.round(topH * 0.2), 2, 2);
          break;
        }
        case "block_wood": {
          ctx.fillStyle = "#b45309";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          ctx.fillStyle = "#d97706";
          ctx.fillRect(sx + 2, topFaceTopY + Math.round(topH * 0.33), topW - 4, 1.5);
          ctx.fillRect(sx + 2, topFaceTopY + Math.round(topH * 0.66), topW - 4, 1.5);
          ctx.fillStyle = "#78350f";
          ctx.fillRect(sx + Math.round(topW * 0.45), topFaceTopY, 1.5, Math.round(topH * 0.33));
          ctx.fillRect(sx + Math.round(topW * 0.65), topFaceTopY + Math.round(topH * 0.33), 1.5, Math.round(topH * 0.33));
          break;
        }
        case "block_log": {
          ctx.fillStyle = "#b45309";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          ctx.strokeStyle = "#38200f";
          ctx.lineWidth = Math.max(2, Math.round(topW * 0.08));
          ctx.strokeRect(sx + 1, topFaceTopY + 1, topW - 2, topH - 2);
          ctx.strokeStyle = "#78350f";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(sx + topW / 2, topFaceTopY + topH / 2, topW * 0.32, topH * 0.32, 0, 0, Math.PI * 2);
          ctx.ellipse(sx + topW / 2, topFaceTopY + topH / 2, topW * 0.16, topH * 0.16, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = "#451a03";
          ctx.beginPath();
          ctx.arc(sx + topW / 2, topFaceTopY + topH / 2, 2.5, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case "block_brick": {
          ctx.fillStyle = "#b91c1c";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          ctx.fillStyle = "#dc2626";
          ctx.fillRect(sx + 2, topFaceTopY + 2, topW - 4, 1.5);
          ctx.fillStyle = "#7f1d1d";
          ctx.fillRect(sx, topFaceTopY + Math.round(topH * 0.5), topW, 1.5);
          ctx.fillRect(sx + Math.round(topW * 0.5), topFaceTopY, 1.5, Math.round(topH * 0.5));
          ctx.fillRect(sx + Math.round(topW * 0.25), topFaceTopY + Math.round(topH * 0.5), 1.5, Math.round(topH * 0.5));
          ctx.fillRect(sx + Math.round(topW * 0.75), topFaceTopY + Math.round(topH * 0.5), 1.5, Math.round(topH * 0.5));
          break;
        }
        case "block_plaster": {
          ctx.fillStyle = "#f1f5f9";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          ctx.fillStyle = "#5c361b";
          if (!hasNorth) ctx.fillRect(sx, topFaceTopY, topW, 2);
          if (!hasSouth) ctx.fillRect(sx, topFaceTopY + topH - 2, topW, 2);
          if (!hasWest) ctx.fillRect(sx, topFaceTopY, 2, topH);
          if (!hasEast) ctx.fillRect(sx + topW - 2, topFaceTopY, 2, topH);
          break;
        }
        case "block_glass": {
          ctx.fillStyle = "rgba(186, 230, 253, 0.55)";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          ctx.strokeStyle = "rgba(224, 242, 254, 0.85)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          if (!hasNorth) { ctx.moveTo(sx, topFaceTopY + 1); ctx.lineTo(sx + topW, topFaceTopY + 1); }
          if (!hasSouth) { ctx.moveTo(sx, topFaceTopY + topH - 1); ctx.lineTo(sx + topW, topFaceTopY + topH - 1); }
          if (!hasWest) { ctx.moveTo(sx + 1, topFaceTopY); ctx.lineTo(sx + 1, topFaceTopY + topH); }
          if (!hasEast) { ctx.moveTo(sx + topW - 1, topFaceTopY); ctx.lineTo(sx + topW - 1, topFaceTopY + topH); }
          ctx.stroke();
          ctx.strokeStyle = "rgba(255, 255, 255, 0.90)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx + 3, topFaceTopY + topH - 3);
          ctx.lineTo(sx + topW - 3, topFaceTopY + 3);
          ctx.stroke();
          break;
        }
        case "block_iron": {
          ctx.fillStyle = "#475569";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          ctx.strokeStyle = "#64748b";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          if (!hasNorth) { ctx.moveTo(sx, topFaceTopY + 1); ctx.lineTo(sx + topW, topFaceTopY + 1); }
          if (!hasSouth) { ctx.moveTo(sx, topFaceTopY + topH - 1); ctx.lineTo(sx + topW, topFaceTopY + topH - 1); }
          if (!hasWest) { ctx.moveTo(sx + 1, topFaceTopY); ctx.lineTo(sx + 1, topFaceTopY + topH); }
          if (!hasEast) { ctx.moveTo(sx + topW - 1, topFaceTopY); ctx.lineTo(sx + topW - 1, topFaceTopY + topH); }
          ctx.stroke();
          ctx.fillStyle = "#94a3b8";
          if (!hasNorth && !hasWest) ctx.fillRect(sx + 3, topFaceTopY + 3, 2, 2);
          if (!hasNorth && !hasEast) ctx.fillRect(sx + topW - 5, topFaceTopY + 3, 2, 2);
          if (!hasSouth && !hasWest) ctx.fillRect(sx + 3, topFaceTopY + topH - 5, 2, 2);
          if (!hasSouth && !hasEast) ctx.fillRect(sx + topW - 5, topFaceTopY + topH - 5, 2, 2);
          break;
        }
        case "block_gold": {
          ctx.fillStyle = "#facc15";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          ctx.strokeStyle = "#ca8a04";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          if (!hasNorth) { ctx.moveTo(sx, topFaceTopY + 1); ctx.lineTo(sx + topW, topFaceTopY + 1); }
          if (!hasSouth) { ctx.moveTo(sx, topFaceTopY + topH - 1); ctx.lineTo(sx + topW, topFaceTopY + topH - 1); }
          if (!hasWest) { ctx.moveTo(sx + 1, topFaceTopY); ctx.lineTo(sx + 1, topFaceTopY + topH); }
          if (!hasEast) { ctx.moveTo(sx + topW - 1, topFaceTopY); ctx.lineTo(sx + topW - 1, topFaceTopY + topH); }
          ctx.stroke();
          ctx.fillStyle = "#fef08a";
          ctx.fillRect(sx + 4, topFaceTopY + 4, Math.round(topW * 0.4), 2);
          ctx.fillRect(sx + 4, topFaceTopY + 4, 2, Math.round(topH * 0.4));
          break;
        }
        case "block_mossy_stone": {
          ctx.fillStyle = "#64748b";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          ctx.fillStyle = "#16a34a";
          ctx.fillRect(sx + Math.round(topW * 0.2), topFaceTopY + Math.round(topH * 0.2), Math.round(topW * 0.4), Math.round(topH * 0.35));
          ctx.fillRect(sx + Math.round(topW * 0.55), topFaceTopY + Math.round(topH * 0.5), Math.round(topW * 0.35), Math.round(topH * 0.4));
          ctx.fillStyle = "#22c55e";
          ctx.fillRect(sx + Math.round(topW * 0.25), topFaceTopY + Math.round(topH * 0.25), 3, 2);
          ctx.fillRect(sx + Math.round(topW * 0.65), topFaceTopY + Math.round(topH * 0.6), 2, 3);
          break;
        }
        case "block_test": {
          ctx.fillStyle = "#38bdf8";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          ctx.fillStyle = "#ffffff";
          ctx.font = `bold ${Math.max(9, Math.round(W * 0.22))}px sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText("TEST", sx + topW / 2, topFaceTopY + topH / 2 + 4);
          break;
        }
        default: {
          ctx.fillStyle = "#64748b";
          ctx.fillRect(sx, topFaceTopY, topW, topH);
          break;
        }
      }

      // Exposed top face edges
      if (!hasEast) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
        ctx.fillRect(sx + topW - Math.round(W * 0.12), topFaceTopY, Math.round(W * 0.12), topH);
      }
      if (!hasWest) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
        ctx.fillRect(sx, topFaceTopY, Math.round(W * 0.08), topH);
      }

      // Top front dividing ridge highlight (separates horizontal top from vertical front)
      if (!hasSouth) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
        ctx.fillRect(sx, faceTopY - 1, topW, 1.5);
      }

      // ── 3. AUTHENTIC CASTLE CRENELLATIONS & BATTLEMENTS (Defensive Wall Requirement 7.5) ──
      if (
        (block.material === "block_stone" || block.material === "block_brick") &&
        block.z >= 1
      ) {
        const merlonW = Math.max(3, Math.round(W * 0.36));
        const merlonH = Math.max(3, Math.round(tierH * 0.32));
        const merlonColor = block.material === "block_stone" ? "#475569" : "#7f1d1d";
        const merlonTop = block.material === "block_stone" ? "#64748b" : "#b91c1c";

        // Left merlon
        ctx.fillStyle = merlonColor;
        ctx.fillRect(sx, topFaceTopY - merlonH, merlonW, merlonH);
        ctx.fillStyle = merlonTop;
        ctx.fillRect(sx, topFaceTopY - merlonH, merlonW, 1.5);

        // Right merlon
        if (!hasEast) {
          ctx.fillStyle = merlonColor;
          ctx.fillRect(sx + W - merlonW, topFaceTopY - merlonH, merlonW, merlonH);
          ctx.fillStyle = merlonTop;
          ctx.fillRect(sx + W - merlonW, topFaceTopY - merlonH, merlonW, 1.5);
        }
      }

      ctx.restore();
    }

    // ── 4. DAMAGE CRACKING ──
    if (block.health < block.maxHealth) {
      const dmgRatio = 1 - block.health / block.maxHealth;
      ctx.save();
      ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
      ctx.lineWidth = Math.max(1, Math.round(1.5 * (this.zoom / 2)));
      ctx.beginPath();
      // Crack across front face
      ctx.moveTo(sx + W * 0.5, faceTopY);
      ctx.lineTo(sx + W * 0.35, faceTopY + tierH * 0.5);
      ctx.lineTo(sx + W * 0.6, faceBottomY);
      if (dmgRatio > 0.5) {
        ctx.moveTo(sx + W * 0.35, faceTopY + tierH * 0.5);
        ctx.lineTo(sx + W * 0.2, faceTopY + tierH * 0.8);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (blockOpacity < 1.0) {
      ctx.restore();
    }

    // Solid black border lines for test block (User request: "each line of its border to be solid black")
    if (block.material === "block_test") {
      ctx.save();
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = 2.0;

      // Top face 4 outer borders:
      // (sx, topFaceTopY) to (sx + W, topFaceTopY) [North back edge]
      // (sx + W, topFaceTopY) to (sx + W, faceTopY) [East edge]
      // (sx + W, faceTopY) to (sx, faceTopY) [Front dividing edge]
      // (sx, faceTopY) to (sx, topFaceTopY) [West edge]
      ctx.beginPath();
      ctx.strokeRect(sx, topFaceTopY, W, topFaceH);

      // Front face 3 additional outer borders:
      // (sx, faceTopY) down to (sx, faceBottomY) [Front-left vertical edge]
      // (sx, faceBottomY) to (sx + W, faceBottomY) [Front-bottom horizontal edge]
      // (sx + W, faceBottomY) up to (sx + W, faceTopY) [Front-right vertical edge]
      ctx.beginPath();
      ctx.moveTo(sx, faceTopY);
      ctx.lineTo(sx, faceBottomY);
      ctx.lineTo(sx + W, faceBottomY);
      ctx.lineTo(sx + W, faceTopY);
      ctx.stroke();

      ctx.restore();
    }
  }
}
