import { SpriteCrop } from "./types";

export class AssetManagerV2 {
  private static instance: AssetManagerV2;
  private tilesetImg: HTMLImageElement | null = null;
  private treesImg: HTMLImageElement | null = null;
  private housesImg: HTMLImageElement | null = null;
  private conifer1Img: HTMLImageElement | null = null;
  private conifer2Img: HTMLImageElement | null = null;
  private cliffRockImg: HTMLImageElement | null = null;
  private natureDetailsImg: HTMLImageElement | null = null;
  private mushBlueImg: HTMLImageElement | null = null;
  private mushRedImg: HTMLImageElement | null = null;
  private topGrassLushImg: HTMLImageElement | null = null;
  private topGrassAutumnImg: HTMLImageElement | null = null;
  private topSandBeachImg: HTMLImageElement | null = null;
  private topStoneMountainImg: HTMLImageElement | null = null;
  private soil00Img: HTMLImageElement | null = null;
  private soil04Img: HTMLImageElement | null = null;
  private wheat05Img: HTMLImageElement | null = null;
  private stripCache = new Map<string, HTMLImageElement>();
  private canvasCache = new Map<string, HTMLCanvasElement>();
  private loaded = false;

  static get(): AssetManagerV2 {
    if (!AssetManagerV2.instance) {
      AssetManagerV2.instance = new AssetManagerV2();
    }
    return AssetManagerV2.instance;
  }

  async load(): Promise<void> {
    return this.loadAll();
  }

  async loadAll(): Promise<void> {
    if (this.loaded) return;

    const loadImg = (src: string): Promise<HTMLImageElement> => {
      return new Promise((resolve) => {
        const img = new Image();
        img.src = src;
        img.onload = () => resolve(img);
        img.onerror = () => {
          console.warn(
            `[AssetManager] Failed to load image: ${src}, falling back to procedural`,
          );
          resolve(img);
        };
      });
    };

    const [
      tileset,
      trees,
      houses,
      conifer1,
      conifer2,
      cliffRock,
      natureDetails,
      mushBlue,
      mushRed,
      topGrassLush,
      topGrassAutumn,
      topSandBeach,
      topStoneMountain,
      soil00,
      soil04,
      wheat05,
    ] = await Promise.all([
      loadImg("/spr_tileset_sunnysideworld_16px.webp"),
      loadImg("/trees_and_bushes.webp"),
      loadImg("/houses.webp"),
      loadImg("/assets/plants/spr_deco_tree_01_strip4.png"),
      loadImg("/assets/plants/spr_deco_tree_02_strip4.png"),
      loadImg("/assets/v2/cliff_rock_face.webp"),
      loadImg("/assets/v2/nature_details.webp"),
      loadImg("/assets/plants/spr_deco_mushroom_blue_01_strip4.png"),
      loadImg("/assets/plants/spr_deco_mushroom_red_01_strip4.png"),
      loadImg("/assets/v2/top_grass_lush.webp"),
      loadImg("/assets/v2/top_grass_autumn.webp"),
      loadImg("/assets/v2/top_sand_beach.webp"),
      loadImg("/assets/v2/top_stone_mountain.webp"),
      loadImg('/assets/crops/soil_00.png'),
      loadImg("/assets/crops/soil_04.png"),
      loadImg("/assets/crops/wheat_05.png"),
    ]);

    this.tilesetImg = tileset;
    this.treesImg = trees;
    this.housesImg = houses;
    this.conifer1Img = conifer1;
    this.conifer2Img = conifer2;
    this.cliffRockImg = cliffRock;
    this.natureDetailsImg = natureDetails;
    this.mushBlueImg = mushBlue;
    this.mushRedImg = mushRed;
    this.topGrassLushImg = topGrassLush;
    this.topGrassAutumnImg = topGrassAutumn;
    this.topSandBeachImg = topSandBeach;
    this.topStoneMountainImg = topStoneMountain;
    this.soil00Img = soil00;
    this.topGrassAutumnImg = topGrassAutumn;
    this.topSandBeachImg = topSandBeach;
    this.topStoneMountainImg = topStoneMountain;
    this.soil04Img = soil04;
    this.wheat05Img = wheat05;

    // Load animal & human animation strips in parallel
    const stripPaths: Record<string, string> = {
      animal_cow: '/assets/animals/spr_deco_cow_strip4.png',
      animal_sheep: '/assets/animals/spr_deco_sheep_01_strip4.png',
      animal_pig: '/assets/animals/spr_deco_pig_01_strip4.png',
      animal_chicken: '/assets/animals/spr_deco_chicken_01_strip4.png',
      animal_duck: '/assets/animals/spr_deco_duck_01_strip4.png',
      animal_bird: '/assets/animals/spr_deco_bird_01_strip4.png',
      human_base_idle: '/assets/characters/human/idle/base_idle_strip9.png',
      human_base_walk: '/assets/characters/human/walking/base_walk_strip8.png',
      human_base_run: '/assets/characters/human/run/base_run_strip8.png',
      human_base_axe: '/assets/characters/human/axe/base_axe_strip10.png',
      human_base_mining: '/assets/characters/human/mining/base_mining_strip10.png',
      human_base_dig: '/assets/characters/human/dig/base_dig_strip13.png',
      human_base_attack: '/assets/characters/human/attack/base_attack_strip10.png',
      human_curlyhair_idle: '/assets/characters/human/idle/curlyhair_idle_strip9.png',
      human_curlyhair_walk: '/assets/characters/human/walking/curlyhair_walk_strip8.png',
      human_curlyhair_run: '/assets/characters/human/run/curlyhair_run_strip8.png',
      human_longhair_idle: '/assets/characters/human/idle/longhair_idle_strip9.png',
      human_longhair_walk: '/assets/characters/human/walking/longhair_walk_strip8.png',
      human_longhair_run: '/assets/characters/human/run/longhair_run_strip8.png',
      human_shorthair_idle: '/assets/characters/human/idle/shorthair_idle_strip9.png',
      human_shorthair_walk: '/assets/characters/human/walking/shorthair_walk_strip8.png',
      human_shorthair_run: '/assets/characters/human/run/shorthair_run_strip8.png',
      human_spikeyhair_idle: '/assets/characters/human/idle/spikeyhair_idle_strip9.png',
      human_spikeyhair_walk: '/assets/characters/human/walking/spikeyhair_walk_strip8.png',
      human_spikeyhair_run: '/assets/characters/human/run/spikeyhair_run_strip8.png',
      human_bowlhair_idle: '/assets/characters/human/idle/bowlhair_idle_strip9.png',
      human_bowlhair_walk: '/assets/characters/human/walking/bowlhair_walk_strip8.png',
      human_mophair_idle: '/assets/characters/human/idle/mophair_idle_strip9.png',
      human_mophair_walk: '/assets/characters/human/walking/mophair_walk_strip8.png',
      human_tools_axe: '/assets/characters/human/axe/tools_axe_strip10.png',
      human_tools_mining: '/assets/characters/human/mining/tools_mining_strip10.png',
      human_tools_dig: '/assets/characters/human/dig/tools_dig_strip13.png',
      human_tools_attack: '/assets/characters/human/attack/tools_attack_strip10.png',
      crop_wheat: '/assets/crops/wheat_04.png',
      crop_carrot: '/assets/crops/carrot_04.png',
      crop_potato: '/assets/crops/potato_04.png',
      crop_pumpkin: '/assets/crops/pumpkin_04.png',
      crop_cabbage: '/assets/crops/cabbage_04.png',
      crop_cauliflower: '/assets/crops/cauliflower_04.png',
      crop_kale: '/assets/crops/kale_04.png',
      crop_parsnip: '/assets/crops/parsnip_04.png',
      crop_radish: '/assets/crops/radish_04.png',
      crop_beetroot: '/assets/crops/beetroot_04.png',
      crop_sunflower: '/assets/crops/sunflower_04.png',
      deco_windmill: '/assets/other/spr_deco_windmill_withshadow_strip9.png',
      deco_windmill_blades: '/assets/other/spr_deco_windmill_strip9.png',
      deco_windmill_shadow: '/assets/other/spr_deco_windmillshadow_strip9.png',
      deco_coracle: '/assets/other/spr_deco_coracle_land.png',
      deco_coracle_water: '/assets/other/spr_deco_coracle_strip4.png',
      animal_blinking: '/assets/animals/spr_deco_blinking_strip12.png',
      mush_red_strip: '/assets/plants/spr_deco_mushroom_red_01_strip4.png',
      mush_blue_strip: '/assets/plants/spr_deco_mushroom_blue_01_strip4.png',
      vfx_fire_1: '/assets/vfx/spr_deco_fire_01_strip4.png',
      vfx_fire_2: '/assets/vfx/spr_deco_fire_02_strip4.png',
      vfx_smoke_1: '/assets/vfx/chimneysmoke_01_strip30.png',
      vfx_smoke_2: '/assets/vfx/chimneysmoke_02_strip30.png',
      vfx_dust_run: '/assets/vfx/dust/dust_run_strip8.png',
      vfx_dust_land: '/assets/vfx/dust/dust_land_strip6.png',
      vfx_dust_general: '/assets/vfx/dust/dust_general_strip8.png',
      vfx_glint_1: '/assets/vfx/glint/spr_deco_glint_01_strip6.png',
      vfx_glint_2: '/assets/vfx/glint/spr_deco_glint_02_strip4.png',
      goblin_idle: '/assets/characters/goblin/spr_idle_strip9.png',
      goblin_walk: '/assets/characters/goblin/spr_walk_strip8.png',
      goblin_run: '/assets/characters/goblin/spr_run_strip8.png',
      goblin_attack: '/assets/characters/goblin/spr_attack_strip10.png',
      goblin_hurt: '/assets/characters/goblin/spr_hurt_strip8.png',
      goblin_death: '/assets/characters/goblin/spr_death_strip13.png',
      skeleton_idle: '/assets/characters/skeleton/skeleton_idle_strip6.png',
      skeleton_walk: '/assets/characters/skeleton/skeleton_walk_strip8.png',
      skeleton_attack: '/assets/characters/skeleton/skeleton_attack_strip7.png',
      skeleton_hurt: '/assets/characters/skeleton/skeleton_hurt_strip7.png',
      skeleton_death: '/assets/characters/skeleton/skeleton_death_strip10.png',
    };
    await Promise.all(
      Object.entries(stripPaths).map(async ([k, path]) => {
        const im = await loadImg(path);
        if (im.width > 0) this.stripCache.set(k, im);
      })
    );

    this.generateProceduralVariants();
    this.loaded = true;
  }

  getCrop(cropId: string): SpriteCrop | null {
    const CROPS: Record<string, SpriteCrop> = {
      // Authentic Grass Variants (SunnySide rows 2..3)
      grass_textured_01: { img: "tileset", x: 16, y: 32, w: 16, h: 16 },
      grass_textured_02: { img: "tileset", x: 32, y: 32, w: 16, h: 16 },
      grass_textured_03: { img: "tileset", x: 48, y: 32, w: 16, h: 16 },
      grass_textured_04: { img: "tileset", x: 64, y: 32, w: 16, h: 16 },
      grass_textured_05: { img: "tileset", x: 80, y: 32, w: 16, h: 16 },
      grass_textured_06: { img: "tileset", x: 96, y: 32, w: 16, h: 16 },

      // Authentic Sunnyside 3D Cliff & Elevation Autotiling
      cliff_overhang_s: { img: "tileset", x: 80, y: 64, w: 16, h: 16 },
      cliff_overhang_sw: { img: "tileset", x: 96, y: 64, w: 16, h: 16 },
      cliff_overhang_se: { img: "tileset", x: 112, y: 64, w: 16, h: 16 },
      cliff_face_center: { img: "tileset", x: 176, y: 64, w: 16, h: 16 },
      cliff_face_variant: { img: "tileset", x: 176, y: 48, w: 16, h: 16 },
      cliff_face_west: { img: "tileset", x: 160, y: 64, w: 16, h: 16 },
      cliff_face_east: { img: "tileset", x: 192, y: 64, w: 16, h: 16 },
      cliff_base_sw: { img: "tileset", x: 160, y: 80, w: 16, h: 16 },
      cliff_base_se: { img: "tileset", x: 192, y: 80, w: 16, h: 16 },
      cliff_inner_nw: { img: "tileset", x: 160, y: 96, w: 16, h: 16 },
      cliff_inner_ne: { img: "tileset", x: 192, y: 96, w: 16, h: 16 },
      cliff_grass_n: { img: "tileset", x: 64, y: 48, w: 16, h: 16 },
      cliff_grass_nw: { img: "tileset", x: 128, y: 48, w: 16, h: 16 },
      cliff_grass_ne: { img: "tileset", x: 64, y: 64, w: 16, h: 16 },
      cliff_grass_w: { img: "tileset", x: 80, y: 48, w: 16, h: 16 },
      cliff_grass_e: { img: "tileset", x: 48, y: 64, w: 16, h: 16 },
      cliff_ladder: { img: "tileset", x: 592, y: 32, w: 16, h: 16 },

      // Authentic Water River, Pond & Lake Autotiling
      water_tile_01: { img: "tileset", x: 352, y: 112, w: 16, h: 16 },
      water_pond_center_01: { img: "tileset", x: 352, y: 112, w: 16, h: 16 },
      water_depth_01: { img: "tileset", x: 480, y: 128, w: 16, h: 16 },
      water_depth_02: { img: "tileset", x: 512, y: 128, w: 16, h: 16 },
      water_bank_n: { img: "tileset", x: 400, y: 112, w: 16, h: 16 },
      water_bank_s: { img: "tileset", x: 416, y: 128, w: 16, h: 16 },
      water_bank_w: { img: "tileset", x: 432, y: 112, w: 16, h: 16 },
      water_bank_e: { img: "tileset", x: 384, y: 128, w: 16, h: 16 },
      water_corner_nw: { img: "tileset", x: 464, y: 112, w: 16, h: 16 },
      water_corner_ne: { img: "tileset", x: 400, y: 128, w: 16, h: 16 },
      water_corner_sw: { img: "tileset", x: 432, y: 128, w: 16, h: 16 },
      water_corner_se: { img: "tileset", x: 448, y: 128, w: 16, h: 16 },
      water_diag_nw: { img: "tileset", x: 368, y: 112, w: 16, h: 16 },
      water_diag_ne: { img: "tileset", x: 384, y: 112, w: 16, h: 16 },
      water_diag_sw: { img: "tileset", x: 416, y: 112, w: 16, h: 16 },
      water_diag_se: { img: "tileset", x: 352, y: 128, w: 16, h: 16 },

      // Authentic Dirt Path Autotiling
      path_center: { img: "tileset", x: 16, y: 112, w: 16, h: 16 },
      dirt_tile_01: { img: "tileset", x: 16, y: 112, w: 16, h: 16 },
      dirt_path_center: { img: "tileset", x: 16, y: 112, w: 16, h: 16 },
      path_corner_tl: { img: "tileset", x: 32, y: 112, w: 16, h: 16 },
      path_corner_tr: { img: "tileset", x: 48, y: 112, w: 16, h: 16 },
      path_corner_bl: { img: "tileset", x: 80, y: 112, w: 16, h: 16 },
      path_corner_br: { img: "tileset", x: 16, y: 128, w: 16, h: 16 },
      path_top: { img: "tileset", x: 80, y: 128, w: 16, h: 16 },
      path_bottom: { img: "tileset", x: 64, y: 112, w: 16, h: 16 },
      path_left: { img: "tileset", x: 48, y: 128, w: 16, h: 16 },
      path_right: { img: "tileset", x: 96, y: 112, w: 16, h: 16 },
      path_notch_nw: { img: "tileset", x: 112, y: 128, w: 16, h: 16 },
      path_notch_ne: { img: "tileset", x: 96, y: 128, w: 16, h: 16 },
      path_notch_sw: { img: "tileset", x: 64, y: 128, w: 16, h: 16 },
      path_notch_se: { img: "tileset", x: 128, y: 112, w: 16, h: 16 },
      path_pebble_01: { img: "tileset", x: 144, y: 112, w: 16, h: 16 },
      path_pebble_02: { img: "tileset", x: 160, y: 112, w: 16, h: 16 },
      path_pebble_03: { img: "tileset", x: 176, y: 112, w: 16, h: 16 },

      // Wooden Bridges & Fences
      bridge_wood_h: { img: "tileset", x: 608, y: 80, w: 16, h: 16 },
      bridge_wood_v: { img: "tileset", x: 640, y: 80, w: 16, h: 16 },
      bridge_wood_h_ramp_l: { img: "tileset", x: 592, y: 80, w: 16, h: 16 },
      bridge_wood_h_ramp_r: { img: "tileset", x: 624, y: 80, w: 16, h: 16 },
      bridge_rail_top: { img: "tileset", x: 336, y: 160, w: 16, h: 16 },
      bridge_rail_bottom: { img: "tileset", x: 336, y: 192, w: 16, h: 16 },
      fence_wood_h: { img: "tileset", x: 624, y: 32, w: 16, h: 16 },
      fence_wood_v: { img: "tileset", x: 640, y: 48, w: 16, h: 16 },
      fence_wood_corner: { img: "tileset", x: 640, y: 32, w: 16, h: 16 },
      fence_wood_post: { img: "tileset", x: 640, y: 32, w: 16, h: 16 },

      // Sand, Stone, Cobble
      sand_tile_01: { img: "tileset", x: 80, y: 16, w: 16, h: 16 },
      stone_tile_01: { img: "tileset", x: 720, y: 32, w: 16, h: 16 },
      cobble_c: { img: "tileset", x: 720, y: 32, w: 16, h: 16 },

      // Sunnyside World Asset Pack animated trees (only spr_deco_tree_01_strip4 & spr_deco_tree_02_strip4)
      tree_01: { img: "conifer1", x: 0, y: 0, w: 32, h: 34 },
      tree_02: { img: "conifer2", x: 0, y: 0, w: 28, h: 43 },
      tree_03: { img: "conifer1", x: 0, y: 0, w: 32, h: 34 },
      tree_04: { img: "conifer1", x: 0, y: 0, w: 32, h: 34 },
      tree_05: { img: "conifer2", x: 0, y: 0, w: 28, h: 43 },

      bush_01: { img: "tileset", x: 788, y: 22, w: 24, h: 21 },
      bush_02: { img: "tileset", x: 788, y: 54, w: 24, h: 21 },
      bush_03: { img: "tileset", x: 788, y: 86, w: 24, h: 21 },
      bush_04: { img: "tileset", x: 788, y: 54, w: 24, h: 21 },

      // Asset-pack animated trees
      conifer_01: { img: "conifer1", x: 0, y: 0, w: 32, h: 34 },
      conifer_02: { img: "conifer2", x: 0, y: 0, w: 28, h: 43 },

      // Ready-made pitched-roof cottages/houses from public/houses.png (exact non-transparent bounds)
      house_01: { img: "houses", x: 89, y: 50, w: 215, h: 204 },
      house_02: { img: "houses", x: 435, y: 72, w: 292, h: 181 },
      house_03: { img: "houses", x: 873, y: 38, w: 179, h: 212 },
      house_04: { img: "houses", x: 1186, y: 60, w: 274, h: 197 },
      house_05: { img: "houses", x: 74, y: 270, w: 228, h: 210 },
      house_06: { img: "houses", x: 444, y: 307, w: 280, h: 174 },
      house_07: { img: "houses", x: 854, y: 273, w: 227, h: 206 },
      house_08: { img: "houses", x: 1198, y: 303, w: 254, h: 180 },
      house_09: { img: "houses", x: 80, y: 490, w: 208, h: 212 },
      house_10: { img: "houses", x: 445, y: 524, w: 283, h: 181 },
      house_11: { img: "houses", x: 877, y: 486, w: 182, h: 218 },
      house_12: { img: "houses", x: 1198, y: 545, w: 258, h: 158 },
      house_13: { img: "houses", x: 67, y: 734, w: 240, h: 227 },
      house_14: { img: "houses", x: 457, y: 769, w: 262, h: 198 },
      house_15: { img: "houses", x: 841, y: 734, w: 231, h: 232 },
      house_16: { img: "houses", x: 1212, y: 787, w: 261, h: 181 },

      // Sunnyside World Village, Farm, Smithy & Plaza Props (from spr_tileset_sunnysideworld_16px.png)
      sunnyside_statue: { img: "tileset", x: 704, y: 292, w: 38, h: 55 },
      sunnyside_well_roofed: { img: "tileset", x: 640, y: 295, w: 35, h: 50 },
      sunnyside_well_stone: { img: "tileset", x: 598, y: 311, w: 20, h: 25 },
      sunnyside_campfire: { img: "tileset", x: 596, y: 343, w: 23, h: 20 },
      sunnyside_anvil: { img: "tileset", x: 598, y: 290, w: 22, h: 14 },
      sunnyside_trough: { img: "tileset", x: 595, y: 270, w: 37, h: 18 },
      sunnyside_forge: { img: "tileset", x: 628, y: 272, w: 19, h: 32 },
      sunnyside_barrel_1: { img: "tileset", x: 612, y: 256, w: 16, h: 14 },
      sunnyside_barrel_2: { img: "tileset", x: 628, y: 256, w: 16, h: 14 },
      sunnyside_barrel_tools: { img: "tileset", x: 658, y: 252, w: 13, h: 18 },
      sunnyside_crate_stack: { img: "tileset", x: 568, y: 144, w: 22, h: 34 },
      sunnyside_crate_double: { img: "tileset", x: 624, y: 144, w: 20, h: 32 },
      sunnyside_crate_single: { img: "tileset", x: 642, y: 152, w: 14, h: 24 },
      sunnyside_dock: { img: "tileset", x: 633, y: 80, w: 29, h: 34 },
      sunnyside_fence_post: { img: "tileset", x: 624, y: 50, w: 12, h: 11 },
      sunnyside_fence_h: { img: "tileset", x: 614, y: 1, w: 26, h: 10 },
      sunnyside_grave_1: { img: "tileset", x: 691, y: 241, w: 15, h: 12 },
      sunnyside_grave_2: { img: "tileset", x: 706, y: 241, w: 13, h: 12 },
      sunnyside_grave_3: { img: "tileset", x: 737, y: 240, w: 13, h: 13 },
      sunnyside_minecart: { img: "tileset", x: 705, y: 106, w: 17, h: 20 },
      sunnyside_bush_plain: { img: "tileset", x: 788, y: 22, w: 24, h: 21 },
      sunnyside_bush_berry: { img: "tileset", x: 788, y: 54, w: 24, h: 21 },
      sunnyside_bush_orange: { img: "tileset", x: 788, y: 86, w: 24, h: 21 },
    };

    return CROPS[cropId] ?? null;
  }

  getImage(
    imgKey: "tileset" | "trees" | "houses" | "conifer1" | "conifer2",
  ): HTMLImageElement | null {
    switch (imgKey) {
      case "tileset":
        return this.tilesetImg;
      case "trees":
        return this.treesImg;
      case "houses":
        return this.housesImg;
      case "conifer1":
        return this.conifer1Img;
      case "conifer2":
        return this.conifer2Img;
    }
  }

  getVariantCanvas(variantId: string): HTMLCanvasElement | null {
    return this.canvasCache.get(variantId) ?? null;
  }

  getStrip(stripId: string): HTMLImageElement | null {
    return this.stripCache.get(stripId) ?? null;
  }

  private generateProceduralVariants(): void {
    if (!this.tilesetImg) return;

    this.createTintedVariant("magic_grass", "grass_textured_01", (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [
        Math.min(255, lum * 140 + 60),
        Math.min(255, lum * 45 + 20),
        Math.min(255, lum * 185 + 55),
      ];
    });

    this.createTintedVariant("swamp_grass", "grass_textured_01", (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [
        Math.min(255, lum * 50 + 25),
        Math.min(255, lum * 90 + 35),
        Math.min(255, lum * 65 + 20),
      ];
    });

    // 4. Biome-specific High-Fidelity 3D Cliff Faces
    this.createCliffFaces();

    // 5. Authentic Props & Features matching Reference Art
    this.createTreeStump("prop_stump");
    this.createFallenLog("prop_log");
    this.createMushrooms("prop_mushrooms");
    this.createRiverStone("prop_river_stone");
    this.createLilyPad("prop_lily_pad");
    this.createCactus("prop_cactus");
    this.createAnimalSkull("prop_skull");
    this.createAncientPillar("prop_ruin_pillar");
    this.createAncientSteps("prop_ruin_steps");
    this.createCrystals("prop_amethyst_cluster");
    this.createTotemPole("prop_totem");
    this.createPierTile("pier_wood");
    this.createFishingPier("prop_fishing_pier");
    this.createCaveMouth("cave_entrance_portal");
    this.createCliffStairs("cliff_stairs_wood");
    this.createWheatCrop("wheat_crop_tile");
    this.createWaterfallTextures();
    this.createMarkerPost("prop_marker_post");

    // 6. Ores & Blocks
    this.createOreVariant("ore_coal", [35, 35, 38], [15, 15, 18]);
    this.createOreVariant("ore_iron", [215, 155, 110], [175, 115, 75]);
    this.createOreVariant("ore_gold", [255, 215, 45], [215, 175, 20]);
    this.createRoofVariant("roof_terracotta");
    this.createPlankVariant("wood_wall_texture");

    // 7. Darkness Shade Gradient Variations for existing assets
    this.createShadeGradientVariants("stone_rock_surface");
    this.createShadeGradientVariants("wood_wall_texture");

    // 8. Derived Sunnyside Block Textures for all BlockTypes
    this.createDerivedBlockTextures();

    // 9. Placeable Interior Furniture & Decor Sprites
    this.createInteriorSprites();

    // 10. Custom V2 Nature Details, Biome Ground Textures & Stratified 3D Cliff Tiles
    this.createNatureDetailVariants();
    this.createBiomeGroundTextures();
    this.createStratifiedCliffVariants();
    this.createSeamlessTopTextures();
  }

  private createInteriorSprites(): void {
    const makeCanvas = (
      id: string,
      drawFn: (ctx: CanvasRenderingContext2D) => void,
    ) => {
      const c = document.createElement("canvas");
      c.width = 32;
      c.height = 32;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      drawFn(ctx);
      this.canvasCache.set(id, c);
    };

    // 1. Bed (warm oak frame, white pillow, crimson blanket)
    makeCanvas("interior_bed", (ctx) => {
      ctx.fillStyle = "rgba(0,0,0,0.32)";
      ctx.fillRect(3, 25, 26, 5);
      // Wooden frame
      ctx.fillStyle = "#3b1d07";
      ctx.fillRect(4, 2, 24, 26);
      ctx.fillStyle = "#854d0e";
      ctx.fillRect(5, 3, 22, 24);
      // Headboard
      ctx.fillStyle = "#a16207";
      ctx.fillRect(5, 3, 22, 4);
      // White pillow
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(7, 7, 18, 6);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(7, 11, 18, 2);
      // Crimson blanket
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(6, 13, 20, 12);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(6, 13, 20, 3);
      ctx.fillStyle = "#991b1b";
      ctx.fillRect(6, 22, 20, 3);
    });

    // 2. Carpet (ornate crimson & gold woven rug)
    makeCanvas("interior_carpet", (ctx) => {
      ctx.fillStyle = "#7f1d1d";
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = "#b91c1c";
      ctx.fillRect(2, 2, 28, 28);
      ctx.fillStyle = "#eab308";
      ctx.strokeStyle = "#eab308";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(4, 4, 24, 24);
      ctx.fillStyle = "#991b1b";
      ctx.fillRect(8, 8, 16, 16);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(14, 14, 4, 4);
    });

    // 3. Table (oak tabletop with shadow & legs)
    makeCanvas("interior_table", (ctx) => {
      ctx.fillStyle = "rgba(0,0,0,0.32)";
      ctx.fillRect(3, 24, 26, 5);
      // Legs
      ctx.fillStyle = "#451a03";
      ctx.fillRect(5, 18, 4, 9);
      ctx.fillRect(23, 18, 4, 9);
      // Tabletop
      ctx.fillStyle = "#3b1d07";
      ctx.fillRect(2, 5, 28, 16);
      ctx.fillStyle = "#b4783e";
      ctx.fillRect(3, 6, 26, 12);
      ctx.fillStyle = "#d99b56";
      ctx.fillRect(4, 7, 24, 4);
      ctx.fillStyle = "#78350f";
      ctx.fillRect(3, 18, 26, 2);
    });

    // 4. Chair (compact wooden chair)
    makeCanvas("interior_chair", (ctx) => {
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fillRect(8, 24, 16, 4);
      // Backrest
      ctx.fillStyle = "#3b1d07";
      ctx.fillRect(8, 3, 16, 12);
      ctx.fillStyle = "#9a5b25";
      ctx.fillRect(9, 4, 14, 10);
      // Seat
      ctx.fillStyle = "#b4783e";
      ctx.fillRect(8, 14, 16, 6);
      // Legs
      ctx.fillStyle = "#451a03";
      ctx.fillRect(9, 20, 3, 6);
      ctx.fillRect(20, 20, 3, 6);
    });

    // 5. Bookshelf (tall oak bookcase with colorful books)
    makeCanvas("interior_bookshelf", (ctx) => {
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(2, 26, 28, 4);
      ctx.fillStyle = "#3b1d07";
      ctx.fillRect(3, 2, 26, 26);
      ctx.fillStyle = "#78350f";
      ctx.fillRect(4, 3, 24, 24);
      // Top bevel
      ctx.fillStyle = "#b4783e";
      ctx.fillRect(4, 3, 24, 3);
      // Shelf bays
      const colors = [
        "#dc2626",
        "#2563eb",
        "#16a34a",
        "#eab308",
        "#9333ea",
        "#ea580c",
      ];
      for (const sy of [8, 17]) {
        ctx.fillStyle = "#291203";
        ctx.fillRect(6, sy, 20, 7);
        for (let bx = 7, cIdx = sy; bx < 24; bx += 3, cIdx++) {
          ctx.fillStyle = colors[cIdx % colors.length];
          ctx.fillRect(bx, sy + 1, 2.5, 6);
        }
      }
    });

    // 6. Chest (oak & iron-banded treasure/storage chest)
    makeCanvas("interior_chest", (ctx) => {
      ctx.fillStyle = "rgba(0,0,0,0.32)";
      ctx.fillRect(4, 24, 24, 5);
      ctx.fillStyle = "#3b1d07";
      ctx.fillRect(4, 7, 24, 20);
      ctx.fillStyle = "#b45309";
      ctx.fillRect(5, 8, 22, 18);
      ctx.fillStyle = "#d97706";
      ctx.fillRect(5, 8, 22, 7);
      // Iron bands & gold lock
      ctx.fillStyle = "#475569";
      ctx.fillRect(7, 8, 3, 18);
      ctx.fillRect(22, 8, 3, 18);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(14, 14, 4, 4);
    });

    // 7. Workbench (crafting counter with tools)
    makeCanvas("interior_workbench", (ctx) => {
      ctx.fillStyle = "rgba(0,0,0,0.32)";
      ctx.fillRect(3, 24, 26, 5);
      ctx.fillStyle = "#3b1d07";
      ctx.fillRect(3, 5, 26, 22);
      ctx.fillStyle = "#a16207";
      ctx.fillRect(4, 6, 24, 12);
      ctx.fillStyle = "#78350f";
      ctx.fillRect(4, 18, 24, 8);
      // Saw / Hammer / Grid marks on top
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(7, 9, 7, 3);
      ctx.fillStyle = "#451a03";
      ctx.fillRect(18, 8, 2, 7);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(16, 8, 6, 3);
    });

    // 8. Potted Plant (terracotta pot + lush green foliage)
    makeCanvas("interior_plant", (ctx) => {
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fillRect(9, 25, 14, 4);
      // Terracotta pot
      ctx.fillStyle = "#7c2d12";
      ctx.fillRect(10, 17, 12, 10);
      ctx.fillStyle = "#c2410c";
      ctx.fillRect(9, 16, 14, 3);
      // Green leaves
      ctx.fillStyle = "#15803d";
      ctx.beginPath();
      ctx.arc(16, 11, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#22c55e";
      ctx.beginPath();
      ctx.arc(14, 10, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fde047";
      ctx.fillRect(17, 8, 2.5, 2.5);
    });

    // 9. Lantern (warm glowing brass lamp)
    makeCanvas("interior_lantern", (ctx) => {
      // Soft warm glow halo
      const grad = ctx.createRadialGradient(16, 14, 2, 16, 14, 15);
      grad.addColorStop(0, "rgba(253, 224, 71, 0.55)");
      grad.addColorStop(1, "rgba(253, 224, 71, 0.0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 32, 32);
      // Stand & base
      ctx.fillStyle = "#334155";
      ctx.fillRect(11, 22, 10, 4);
      ctx.fillRect(10, 8, 12, 14);
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(12, 10, 8, 10);
      ctx.fillStyle = "#475569";
      ctx.fillRect(9, 6, 14, 3);
    });
  }

  private createDerivedBlockTextures(): void {
    if (!this.tilesetImg) return;

    const makeFromCrop = (
      id: string,
      cropId: string,
      tintFn?: (r: number, g: number, b: number) => [number, number, number],
    ) => {
      const crop = this.getCrop(cropId);
      if (!crop || !this.tilesetImg) return;
      const c = document.createElement("canvas");
      c.width = 32;
      c.height = 32;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        this.tilesetImg,
        crop.x,
        crop.y,
        crop.w,
        crop.h,
        0,
        0,
        32,
        32,
      );
      if (tintFn) {
        const imgData = ctx.getImageData(0, 0, 32, 32);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 10) continue;
          const [nr, ng, nb] = tintFn(d[i], d[i + 1], d[i + 2]);
          d[i] = Math.max(0, Math.min(255, nr));
          d[i + 1] = Math.max(0, Math.min(255, ng));
          d[i + 2] = Math.max(0, Math.min(255, nb));
        }
        ctx.putImageData(imgData, 0, 0);
      }
      this.canvasCache.set(id, c);
    };

    // Dirt & Mud (derived from Sunnyside dirt_tile_01)
    makeFromCrop("dirt_block_tile", "dirt_tile_01", (r, g, b) => [
      r * 0.72,
      g * 0.65,
      b * 0.58,
    ]);
    makeFromCrop("mud_block_tile", "dirt_tile_01", (r, g, b) => [
      r * 0.45,
      g * 0.4,
      b * 0.36,
    ]);

    // Snow (derived from Sunnyside grass_textured_01 remapped to icy white/blue)
    makeFromCrop("snow_block_tile", "grass_textured_01", (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [215 + lum * 40, 228 + lum * 27, 245 + lum * 10];
    });

    // Cobble Road & Stone Floor & Stone Wall (derived from Sunnyside stone_tile_01)
    makeFromCrop("cobble_road_tile", "cobble_c", (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [128 + lum * 52, 124 + lum * 48, 116 + lum * 42];
    });
    makeFromCrop("stone_floor_tile", "stone_tile_01", (r, g, b) => [
      r * 1.15,
      g * 1.15,
      b * 1.18,
    ]);
    makeFromCrop("stone_wall_tile", "stone_tile_01", (r, g, b) => [
      r * 0.78,
      g * 0.8,
      b * 0.85,
    ]);

    // Plaster & Brick Walls (derived from Sunnyside stone_tile_01)
    makeFromCrop("plaster_wall_tile", "stone_tile_01", (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [210 + lum * 40, 200 + lum * 38, 178 + lum * 35];
    });
    makeFromCrop("brick_wall_tile", "stone_tile_01", (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [145 + lum * 65, 55 + lum * 35, 42 + lum * 25];
    });

    // Wood Floor (derived from Sunnyside bridge_wood_h)
    makeFromCrop("wood_floor_tile", "bridge_wood_h", (r, g, b) => [
      r * 1.08,
      g * 1.02,
      b * 0.92,
    ]);

    // Window Wall (plaster base + cyan glass pane)
    const plasterBase = this.canvasCache.get("plaster_wall_tile");
    if (plasterBase) {
      const wc = document.createElement("canvas");
      wc.width = 32;
      wc.height = 32;
      const wctx = wc.getContext("2d");
      if (wctx) {
        wctx.drawImage(plasterBase, 0, 0);
        wctx.fillStyle = "#5c3a21";
        wctx.fillRect(7, 7, 18, 18);
        wctx.fillStyle = "#7dd3fc";
        wctx.fillRect(9, 9, 14, 14);
        wctx.fillStyle = "rgba(255,255,255,0.55)";
        wctx.fillRect(10, 10, 5, 5);
        wctx.fillStyle = "#5c3a21";
        wctx.fillRect(15, 9, 2, 14);
        wctx.fillRect(9, 15, 14, 2);
        this.canvasCache.set("window_wall_tile", wc);
      }
    }

    // Door Closed & Door Open (wood wall / wood floor base + framed oak door)
    const woodWall = this.canvasCache.get("wood_wall_texture");
    if (woodWall) {
      const dc = document.createElement("canvas");
      dc.width = 32;
      dc.height = 32;
      const dctx = dc.getContext("2d");
      if (dctx) {
        dctx.drawImage(woodWall, 0, 0);
        dctx.fillStyle = "#3b210e";
        dctx.fillRect(6, 4, 20, 26);
        dctx.fillStyle = "#6b3e1b";
        dctx.fillRect(8, 6, 16, 22);
        dctx.fillStyle = "#facc15";
        dctx.fillRect(20, 16, 2.5, 2.5);
        this.canvasCache.set("door_closed_tile", dc);
      }
    }

    const woodFloor = this.canvasCache.get("wood_floor_tile");
    if (woodFloor) {
      const doC = document.createElement("canvas");
      doC.width = 32;
      doC.height = 32;
      const doCtx = doC.getContext("2d");
      if (doCtx) {
        doCtx.drawImage(woodFloor, 0, 0);
        doCtx.fillStyle = "#3b210e";
        doCtx.fillRect(4, 2, 4, 28);
        doCtx.fillRect(24, 2, 4, 28);
        doCtx.fillRect(4, 2, 24, 4);
        this.canvasCache.set("door_open_tile", doC);
      }
    }
  }

  /**
   * Duplicates an existing cached asset and applies 4 subtle darkness shade
   * gradient overlays (_shade_0 .. _shade_3) for organic surface variation.
   */
  private createShadeGradientVariants(baseId: string): void {
    const base = this.canvasCache.get(baseId);
    if (!base) return;
    const alphas = [0.0, 0.05, 0.1, 0.16];
    for (let i = 0; i < alphas.length; i++) {
      const c = document.createElement("canvas");
      c.width = base.width;
      c.height = base.height;
      const ctx = c.getContext("2d");
      if (!ctx) continue;
      ctx.drawImage(base, 0, 0);
      if (alphas[i] > 0) {
        const grad = ctx.createLinearGradient(0, 0, base.width, base.height);
        grad.addColorStop(0, `rgba(0, 0, 0, ${alphas[i] * 0.6})`);
        grad.addColorStop(1, `rgba(0, 0, 0, ${alphas[i]})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, base.width, base.height);
      }
      this.canvasCache.set(`${baseId}_shade_${i}`, c);
    }
  }

  private createCliffFaces(): void {
    // Generate authentic 32x32 multi-column stratified rock cliff walls matching reference art
    this.createCliffFaceTexture("cliff_face_center", "standard", "center");
    this.createCliffFaceTexture("cliff_face_variant", "standard", "variant");
    this.createCliffFaceTexture("cliff_face_west", "standard", "west");
    this.createCliffFaceTexture("cliff_face_east", "standard", "east");

    // Biome themed cliff faces
    this.createCliffFaceTexture("cliff_face_autumn", "autumn", "center");
    this.createCliffFaceTexture("cliff_face_swamp", "swamp", "center");
    this.createCliffFaceTexture("cliff_face_desert", "desert", "center");
    this.createCliffFaceTexture("cliff_face_crystal", "crystal", "center");
    this.createCliffFaceTexture("cliff_face_snow", "snow", "center");
    this.createCliffFaceTexture("cliff_face_mountain", "mountain", "center");
    this.createStoneRockSurface("stone_rock_surface");
  }

  private createCliffFaceTexture(
    id: string,
    theme:
      | "standard"
      | "autumn"
      | "swamp"
      | "desert"
      | "crystal"
      | "snow"
      | "mountain",
    edge: "center" | "west" | "east" | "variant",
  ): void {
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const cropId =
      edge === "west"
        ? "cliff_face_west"
        : edge === "east"
          ? "cliff_face_east"
          : edge === "variant"
            ? "cliff_face_variant"
            : "cliff_face_center";
    const crop = this.getCrop(cropId);

    if (this.tilesetImg && crop) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        this.tilesetImg,
        crop.x,
        crop.y,
        crop.w,
        crop.h,
        0,
        0,
        32,
        32,
      );

      // Apply biome color re-mapping while preserving original Sunnyside shading
      if (theme !== "standard") {
        const imgData = ctx.getImageData(0, 0, 32, 32);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 10) continue;
          const lum =
            (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
          let nr = d[i],
            ng = d[i + 1],
            nb = d[i + 2];
          if (theme === "mountain") {
            nr = 68 + lum * 75;
            ng = 72 + lum * 78;
            nb = 80 + lum * 85;
          } else if (theme === "autumn") {
            nr = 110 + lum * 95;
            ng = 55 + lum * 55;
            nb = 25 + lum * 25;
          } else if (theme === "swamp") {
            nr = 32 + lum * 45;
            ng = 52 + lum * 62;
            nb = 42 + lum * 48;
          } else if (theme === "desert") {
            nr = 155 + lum * 80;
            ng = 95 + lum * 65;
            nb = 38 + lum * 32;
          } else if (theme === "crystal") {
            nr = 65 + lum * 85;
            ng = 28 + lum * 42;
            nb = 125 + lum * 105;
          } else if (theme === "snow") {
            nr = 90 + lum * 130;
            ng = 105 + lum * 130;
            nb = 130 + lum * 120;
          }
          d[i] = Math.min(255, nr);
          d[i + 1] = Math.min(255, ng);
          d[i + 2] = Math.min(255, nb);
        }
        ctx.putImageData(imgData, 0, 0);
      }
    } else {
      ctx.fillStyle = "#6e4324";
      ctx.fillRect(0, 0, 32, 32);
    }

    this.canvasCache.set(id, canvas);
  }

  private createStoneRockSurface(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Warm natural mountain stone slab base
    ctx.fillStyle = "#57534e";
    ctx.fillRect(0, 0, 32, 32);

    // Natural interlocking stone pavers/slabs
    const slabs = [
      { x: 1, y: 1, w: 14, h: 14 },
      { x: 17, y: 1, w: 14, h: 10 },
      { x: 1, y: 17, w: 10, h: 14 },
      { x: 13, y: 13, w: 18, h: 18 },
    ];

    for (const slab of slabs) {
      ctx.fillStyle = "#6b6661";
      ctx.fillRect(slab.x, slab.y, slab.w, slab.h);

      // Top-left specular highlight rim on stone slab
      ctx.fillStyle = "#8a837c";
      ctx.fillRect(slab.x, slab.y, slab.w, 1.5);
      ctx.fillRect(slab.x, slab.y, 1.5, slab.h);

      // Bottom-right shadow edge in crevice
      ctx.fillStyle = "#3a3633";
      ctx.fillRect(slab.x, slab.y + slab.h - 1.5, slab.w, 1.5);
      ctx.fillRect(slab.x + slab.w - 1.5, slab.y, 1.5, slab.h);
    }

    // Inter-slab dark crevices
    ctx.fillStyle = "#292524";
    ctx.fillRect(0, 15, 32, 1.5);
    ctx.fillRect(15, 0, 1.5, 15);
    ctx.fillRect(11, 16, 1.5, 16);

    // Subtle stone pebble flecks
    ctx.fillStyle = "#a8a29e";
    ctx.fillRect(6, 6, 2, 2);
    ctx.fillRect(22, 20, 2, 2);
    ctx.fillRect(24, 6, 2, 2);

    this.canvasCache.set(id, canvas);
  }

  private createTintedVariant(
    variantId: string,
    sourceCropId: string,
    tintFn: (r: number, g: number, b: number) => [number, number, number],
  ): void {
    const crop = this.getCrop(sourceCropId);
    if (!crop || !this.tilesetImg) return;

    const canvas = document.createElement("canvas");
    canvas.width = crop.w;
    canvas.height = crop.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(
      this.tilesetImg,
      crop.x,
      crop.y,
      crop.w,
      crop.h,
      0,
      0,
      crop.w,
      crop.h,
    );
    const imgData = ctx.getImageData(0, 0, crop.w, crop.h);
    const d = imgData.data;

    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 10) continue;
      const [nr, ng, nb] = tintFn(d[i], d[i + 1], d[i + 2]);
      d[i] = nr;
      d[i + 1] = ng;
      d[i + 2] = nb;
    }

    ctx.putImageData(imgData, 0, 0);
    this.canvasCache.set(variantId, canvas);
  }

  private createTreeStump(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 24;
    canvas.height = 20;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Dark pixel-art outline & flared roots (organic rounded silhouette)
    ctx.fillStyle = "#2b1709";
    ctx.fillRect(6, 4, 12, 2);
    ctx.fillRect(5, 5, 14, 10);
    ctx.fillRect(4, 12, 16, 4);
    ctx.fillRect(2, 14, 20, 3);
    ctx.fillRect(8, 16, 8, 2);

    // Bark body with vertical ridges & root flare
    ctx.fillStyle = "#6e4020";
    ctx.fillRect(6, 8, 12, 7);
    ctx.fillRect(4, 13, 16, 3);
    ctx.fillStyle = "#8a532c";
    ctx.fillRect(7, 9, 2, 6);
    ctx.fillRect(12, 9, 3, 6);
    ctx.fillRect(5, 14, 3, 2);
    ctx.fillStyle = "#4d2b13";
    ctx.fillRect(10, 9, 2, 6);
    ctx.fillRect(16, 9, 2, 6);
    ctx.fillRect(9, 15, 3, 2);

    // Rounded oval sunlit wood cut top with concentric rings
    ctx.fillStyle = "#d9ae76";
    ctx.fillRect(7, 5, 10, 4);
    ctx.fillRect(6, 6, 12, 2);
    ctx.fillStyle = "#b8874f";
    ctx.fillRect(8, 6, 8, 2);
    ctx.fillStyle = "#8c5f32";
    ctx.fillRect(10, 6, 4, 1);

    // Mossy root accent
    ctx.fillStyle = "#4f8f2d";
    ctx.fillRect(3, 14, 4, 2);
    ctx.fillStyle = "#70b543";
    ctx.fillRect(4, 13, 2, 1);

    this.canvasCache.set(id, canvas);
  }

  private createFallenLog(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 36;
    canvas.height = 18;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Soft shadow
    ctx.fillStyle = "rgba(10, 18, 12, 0.28)";
    ctx.fillRect(3, 12, 30, 4);

    // Dark pixel-art outline
    ctx.fillStyle = "#2b1709";
    ctx.fillRect(4, 4, 28, 10);

    // Bark body & ridges
    ctx.fillStyle = "#6e4020";
    ctx.fillRect(5, 5, 22, 8);
    ctx.fillStyle = "#8c5630";
    ctx.fillRect(5, 6, 22, 3);
    ctx.fillStyle = "#4d2b13";
    ctx.fillRect(9, 7, 7, 1);
    ctx.fillRect(18, 10, 6, 1);

    // Cut log end cross-section
    ctx.fillStyle = "#d9ae76";
    ctx.fillRect(27, 5, 4, 8);
    ctx.fillStyle = "#b8874f";
    ctx.fillRect(28, 7, 2, 4);

    // Mossy patch on top
    ctx.fillStyle = "#4f8f2d";
    ctx.fillRect(12, 4, 6, 2);
    ctx.fillStyle = "#70b543";
    ctx.fillRect(13, 4, 3, 1);

    this.canvasCache.set(id, canvas);
  }

  private createMushrooms(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Toadstool 1 (large)
    ctx.fillStyle = "#f5f5f4";
    ctx.fillRect(5, 8, 2, 5);
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.arc(6, 8, 4, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(5, 6, 1, 1);
    ctx.fillRect(7, 7, 1, 1);

    // Toadstool 2 (small)
    ctx.fillStyle = "#f5f5f4";
    ctx.fillRect(11, 10, 2, 4);
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(12, 10, 3, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(12, 9, 1, 1);

    this.canvasCache.set(id, canvas);
  }

  private createRiverStone(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 18;
    canvas.height = 14;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(9, 8, 8, 5, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#57534e";
    ctx.beginPath();
    ctx.ellipse(9, 7, 6, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#8a8580";
    ctx.beginPath();
    ctx.ellipse(8, 6, 4, 2, -0.2, 0, Math.PI * 2);
    ctx.fill();

    this.canvasCache.set(id, canvas);
  }

  private createLilyPad(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 14;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#15803d";
    ctx.beginPath();
    ctx.arc(8, 7, 6, 0.3, Math.PI * 1.85);
    ctx.lineTo(8, 7);
    ctx.fill();

    ctx.fillStyle = "#f472b6";
    ctx.beginPath();
    ctx.arc(10, 5, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(10, 5, 1, 0, Math.PI * 2);
    ctx.fill();

    this.canvasCache.set(id, canvas);
  }

  private createCactus(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 20;
    canvas.height = 32;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#166534";
    ctx.fillRect(8, 4, 5, 26);
    ctx.fillRect(3, 14, 6, 4);
    ctx.fillRect(3, 8, 4, 8);
    ctx.fillRect(12, 17, 6, 4);
    ctx.fillRect(15, 11, 4, 8);

    ctx.fillStyle = "#4ade80";
    ctx.fillRect(9, 5, 2, 24);

    this.canvasCache.set(id, canvas);
  }

  private createMarkerPost(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 24;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Base drop shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.ellipse(8, 22, 6, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wooden surveyor pole
    ctx.fillStyle = "#451a03";
    ctx.fillRect(7, 4, 3, 18);
    ctx.fillStyle = "#d97706";
    ctx.fillRect(7, 4, 1.5, 18);

    // Survey flag banner (orange & white checkered)
    ctx.fillStyle = "#ea580c";
    ctx.fillRect(1, 4, 6, 8);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(4, 4, 3, 4);
    ctx.fillRect(1, 8, 3, 4);

    // Golden tip finial
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(8, 3, 2, 0, Math.PI * 2);
    ctx.fill();

    this.canvasCache.set(id, canvas);
  }

  private createAnimalSkull(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 18;
    canvas.height = 14;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#f5f5f4";
    ctx.beginPath();
    ctx.ellipse(9, 7, 5, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#d6d3d1";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(6, 4, 4, Math.PI * 0.8, Math.PI * 1.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(12, 4, 4, Math.PI * 1.3, Math.PI * 0.2);
    ctx.stroke();

    ctx.fillStyle = "#44403c";
    ctx.fillRect(7, 6, 1.5, 2);
    ctx.fillRect(10, 6, 1.5, 2);

    this.canvasCache.set(id, canvas);
  }

  private createAncientPillar(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 18;
    canvas.height = 36;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#57534e";
    ctx.fillRect(2, 28, 14, 6);
    ctx.fillStyle = "#8a8580";
    ctx.fillRect(4, 6, 10, 22);
    ctx.fillStyle = "#44403c";
    ctx.fillRect(6, 6, 1.5, 22);
    ctx.fillRect(10, 6, 1.5, 22);
    ctx.fillStyle = "#57534e";
    ctx.fillRect(2, 2, 14, 5);

    ctx.fillStyle = "#4d7c0f";
    ctx.fillRect(3, 24, 4, 5);

    this.canvasCache.set(id, canvas);
  }

  private createAncientSteps(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 24;
    canvas.height = 24;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#57534e";
    ctx.fillRect(2, 16, 20, 7);
    ctx.fillStyle = "#8a8580";
    ctx.fillRect(5, 9, 14, 7);
    ctx.fillStyle = "#d6d3d1";
    ctx.fillRect(8, 2, 8, 7);

    this.canvasCache.set(id, canvas);
  }

  private createCrystals(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 20;
    canvas.height = 24;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // 16-bit pixel-art amethyst crystal cluster
    // Base shadow & outline
    ctx.fillStyle = "#2e1065";
    ctx.fillRect(4, 17, 12, 4);
    ctx.fillRect(2, 14, 16, 4);

    // Tall center shard outline
    ctx.fillRect(8, 3, 4, 15);
    ctx.fillRect(7, 5, 6, 13);
    // Left shard outline
    ctx.fillRect(3, 9, 5, 9);
    // Right shard outline
    ctx.fillRect(12, 10, 5, 8);

    // Center shard body (dark facet + bright facet + highlight)
    ctx.fillStyle = "#7e22ce";
    ctx.fillRect(8, 5, 4, 12);
    ctx.fillStyle = "#a855f7";
    ctx.fillRect(8, 5, 2, 12);
    ctx.fillStyle = "#d8b4fe";
    ctx.fillRect(9, 4, 2, 9);
    ctx.fillStyle = "#faf5ff";
    ctx.fillRect(9, 5, 1, 4);

    // Left shard body
    ctx.fillStyle = "#6b21a8";
    ctx.fillRect(4, 10, 3, 7);
    ctx.fillStyle = "#c084fc";
    ctx.fillRect(4, 10, 1, 6);
    ctx.fillStyle = "#f3e8ff";
    ctx.fillRect(4, 10, 1, 2);

    // Right shard body
    ctx.fillStyle = "#7e22ce";
    ctx.fillRect(13, 11, 3, 6);
    ctx.fillStyle = "#c084fc";
    ctx.fillRect(13, 11, 1, 5);
    ctx.fillStyle = "#faf5ff";
    ctx.fillRect(13, 11, 1, 2);

    this.canvasCache.set(id, canvas);
  }

  private createTotemPole(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 36;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#78350f";
    ctx.fillRect(4, 4, 8, 30);

    // Carved face 1 (top)
    ctx.fillStyle = "#b45309";
    ctx.fillRect(5, 6, 6, 7);
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(6, 8, 1.5, 1.5);
    ctx.fillRect(9, 8, 1.5, 1.5);

    // Carved face 2 (middle)
    ctx.fillStyle = "#92400e";
    ctx.fillRect(5, 15, 6, 7);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(6, 17, 1.5, 1.5);
    ctx.fillRect(9, 17, 1.5, 1.5);

    // Wings
    ctx.fillStyle = "#d97706";
    ctx.fillRect(1, 10, 4, 3);
    ctx.fillRect(11, 10, 4, 3);

    this.canvasCache.set(id, canvas);
  }

  private createPierTile(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#78350f";
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = "#92400e";
    for (let y = 0; y < 16; y += 4) {
      ctx.fillRect(0, y, 16, 3);
    }
    ctx.fillStyle = "#451a03";
    for (let y = 1; y < 16; y += 4) {
      ctx.fillRect(2, y, 1.5, 1.5);
      ctx.fillRect(12, y, 1.5, 1.5);
    }

    this.canvasCache.set(id, canvas);
  }

  private createFishingPier(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 36;
    canvas.height = 24;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Wooden deck with planks extending onto water
    ctx.fillStyle = "#78350f";
    ctx.fillRect(2, 4, 32, 16);
    ctx.fillStyle = "#92400e";
    for (let x = 3; x < 34; x += 4) {
      ctx.fillRect(x, 4, 3, 16);
    }
    // Nails
    ctx.fillStyle = "#451a03";
    for (let x = 4; x < 34; x += 4) {
      ctx.fillRect(x, 6, 1, 1);
      ctx.fillRect(x, 17, 1, 1);
    }
    // Wooden support pilings into water
    ctx.fillStyle = "#451a03";
    ctx.fillRect(4, 18, 3, 6);
    ctx.fillRect(30, 18, 3, 6);

    this.canvasCache.set(id, canvas);
  }

  private createCaveMouth(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Stone archway frame
    ctx.fillStyle = "#57534e";
    ctx.beginPath();
    ctx.arc(16, 16, 15, Math.PI, 0);
    ctx.lineTo(31, 32);
    ctx.lineTo(1, 32);
    ctx.closePath();
    ctx.fill();

    // Dark cavern interior
    ctx.fillStyle = "#050505";
    ctx.beginPath();
    ctx.arc(16, 18, 11, Math.PI, 0);
    ctx.lineTo(27, 32);
    ctx.lineTo(5, 32);
    ctx.closePath();
    ctx.fill();

    // Arch stones
    ctx.strokeStyle = "#8a8580";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(16, 17, 13, Math.PI, 0);
    ctx.stroke();

    // Cobblestone doorstep threshold
    ctx.fillStyle = "#a8a29e";
    for (let x = 6; x < 26; x += 4) {
      ctx.fillRect(x, 29, 3, 3);
    }

    this.canvasCache.set(id, canvas);
  }

  private createCliffStairs(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Wooden stairs cut into cliff
    ctx.fillStyle = "#451a03";
    ctx.fillRect(1, 0, 14, 16);

    // Planks & stringers
    ctx.fillStyle = "#854d0e";
    ctx.fillRect(1, 0, 2, 16);
    ctx.fillRect(13, 0, 2, 16);

    ctx.fillStyle = "#a16207";
    for (let y = 1; y < 16; y += 4) {
      ctx.fillRect(3, y, 10, 2.5);
    }

    this.canvasCache.set(id, canvas);
  }

  private createWheatCrop(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = "#eab308";
    for (let x = 1; x < 16; x += 3) {
      ctx.fillRect(x, 2, 2, 12);
      ctx.fillRect(x - 1, 3, 4, 3);
    }
    ctx.fillStyle = "#fef08a";
    for (let x = 1; x < 16; x += 3) {
      ctx.fillRect(x, 1, 2, 2);
    }

    this.canvasCache.set(id, canvas);
  }

  private createWaterfallTextures(): void {
    const stream = document.createElement("canvas");
    stream.width = 16;
    stream.height = 16;
    const sCtx = stream.getContext("2d");
    if (sCtx) {
      sCtx.fillStyle = "#2563eb";
      sCtx.fillRect(0, 0, 16, 16);
      sCtx.fillStyle = "#60a5fa";
      sCtx.fillRect(3, 0, 4, 16);
      sCtx.fillRect(10, 0, 3, 16);
      sCtx.fillStyle = "#ffffff";
      sCtx.fillRect(5, 0, 1.5, 16);
      sCtx.fillRect(11, 0, 1.5, 16);
      this.canvasCache.set("waterfall_stream", stream);
    }

    const plunge = document.createElement("canvas");
    plunge.width = 16;
    plunge.height = 16;
    const pCtx = plunge.getContext("2d");
    if (pCtx) {
      pCtx.fillStyle = "#3b82f6";
      pCtx.fillRect(0, 0, 16, 16);
      pCtx.fillStyle = "#ffffff";
      pCtx.beginPath();
      pCtx.arc(8, 8, 7, 0, Math.PI * 2);
      pCtx.fill();
      pCtx.fillStyle = "#93c5fd";
      pCtx.beginPath();
      pCtx.arc(8, 8, 4, 0, Math.PI * 2);
      pCtx.fill();
      this.canvasCache.set("waterfall_plunge", plunge);
    }
  }

  private createOreVariant(
    variantId: string,
    color1: [number, number, number],
    color2: [number, number, number],
  ): void {
    const crop = this.getCrop("stone_tile_01");
    if (!crop || !this.tilesetImg) return;

    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(
      this.tilesetImg,
      crop.x,
      crop.y,
      crop.w,
      crop.h,
      0,
      0,
      16,
      16,
    );
    ctx.fillStyle = `rgb(${color1[0]}, ${color1[1]}, ${color1[2]})`;
    ctx.fillRect(4, 4, 3, 3);
    ctx.fillRect(10, 5, 2, 2);
    ctx.fillRect(7, 10, 3, 2);

    ctx.fillStyle = `rgb(${color2[0]}, ${color2[1]}, ${color2[2]})`;
    ctx.fillRect(5, 5, 1.5, 1.5);
    ctx.fillRect(8, 11, 1.5, 1.5);

    this.canvasCache.set(variantId, canvas);
  }

  private createRoofVariant(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#c2410c";
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = "#9a3412";
    for (let y = 0; y < 16; y += 4) {
      ctx.fillRect(0, y, 16, 1);
    }
    ctx.fillStyle = "#ea580c";
    for (let y = 2; y < 16; y += 4) {
      for (let x = 0; x < 16; x += 4) {
        ctx.fillRect(x + (y % 8 === 0 ? 0 : 2), y, 2, 2);
      }
    }
    this.canvasCache.set(id, canvas);
  }

  private createPlankVariant(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#854d0e";
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = "#713f12";
    for (let y = 0; y < 16; y += 4) {
      ctx.fillRect(0, y, 16, 1);
    }
    this.canvasCache.set(id, canvas);
  }

  private createNatureDetailVariants(): void {
    if (this.natureDetailsImg && this.natureDetailsImg.width >= 128) {
      const names = [
        [
          "detail_flower_yellow",
          "detail_flower_pink",
          "detail_flower_blue",
          "detail_flower_orange",
        ],
        [
          "detail_clover_1",
          "detail_clover_2",
          "detail_tuft_1",
          "detail_tuft_2",
        ],
        [
          "detail_moss_rock_1",
          "detail_moss_rock_2",
          "detail_moss_rock_3",
          "detail_moss_rock_4",
        ],
        [
          "detail_pebbles_1",
          "detail_pebbles_2",
          "detail_shells_1",
          "detail_shells_2",
        ],
        [
          "detail_crystal_blue_1",
          "detail_crystal_blue_2",
          "detail_crystal_purple_1",
          "detail_crystal_purple_2",
        ],
      ];
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 4; c++) {
          const canvas = document.createElement("canvas");
          canvas.width = 32;
          canvas.height = 32;
          const ctx = canvas.getContext("2d");
          if (!ctx) continue;
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(
            this.natureDetailsImg,
            c * 32,
            r * 32,
            32,
            32,
            0,
            0,
            32,
            32,
          );
          this.canvasCache.set(names[r][c], canvas);
        }
      }
    }

    const extractFirstFrame = (img: HTMLImageElement | null, id: string) => {
      if (!img || img.width === 0) return;
      const frameW = Math.max(1, Math.floor(img.width / 4));
      const canvas = document.createElement("canvas");
      canvas.width = frameW;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, frameW, img.height, 0, 0, frameW, img.height);
      this.canvasCache.set(id, canvas);
    };
    extractFirstFrame(this.mushBlueImg, "sunnyside_mush_blue");
    extractFirstFrame(this.mushRedImg, "sunnyside_mush_red");
  }

  private createBiomeGroundTextures(): void {
    const grassKeys = [
      "grass_textured_01",
      "grass_textured_02",
      "grass_textured_03",
      "grass_textured_04",
      "grass_textured_05",
      "grass_textured_06",
    ];

    const makeRemappedSet = (
      prefix: string,
      remap: (
        r: number,
        g: number,
        b: number,
        lum: number,
      ) => [number, number, number],
    ) => {
      for (let idx = 0; idx < 4; idx++) {
        const srcKey = grassKeys[idx % grassKeys.length];
        const crop = this.getCrop(srcKey);
        const c = document.createElement("canvas");
        c.width = 32;
        c.height = 32;
        const ctx = c.getContext("2d");
        if (!ctx || !this.tilesetImg || !crop) continue;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          this.tilesetImg,
          crop.x,
          crop.y,
          crop.w,
          crop.h,
          0,
          0,
          32,
          32,
        );
        const imgData = ctx.getImageData(0, 0, 32, 32);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 10) continue;
          const lum =
            (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
          const [nr, ng, nb] = remap(d[i], d[i + 1], d[i + 2], lum);
          d[i] = Math.max(0, Math.min(255, nr));
          d[i + 1] = Math.max(0, Math.min(255, ng));
          d[i + 2] = Math.max(0, Math.min(255, nb));
        }
        ctx.putImageData(imgData, 0, 0);
        this.canvasCache.set(`${prefix}_0${idx + 1}`, c);
      }
    };

    makeRemappedSet("autumn_grass", (_r, _g, _b, lum) => [
      72 + lum * 75,
      105 + lum * 88,
      18 + lum * 28,
    ]);
    makeRemappedSet("swamp_turf", (_r, _g, _b, lum) => [
      26 + lum * 38,
      54 + lum * 52,
      36 + lum * 36,
    ]);
    makeRemappedSet("crystal_turf", (_r, _g, _b, lum) => [
      78 + lum * 70,
      34 + lum * 42,
      138 + lum * 95,
    ]);
    makeRemappedSet("desert_sand", (_r, _g, _b, lum) => [
      185 + lum * 55,
      125 + lum * 50,
      52 + lum * 36,
    ]);
    makeRemappedSet("beach_sand", (_r, _g, _b, lum) => [
      208 + lum * 40,
      186 + lum * 38,
      118 + lum * 36,
    ]);
  }

  private createStratifiedCliffVariants(): void {
    if (!this.cliffRockImg || this.cliffRockImg.width < 128) return;

    const themes: Array<
      | "standard"
      | "autumn"
      | "swamp"
      | "desert"
      | "crystal"
      | "snow"
      | "mountain"
    > = [
      "standard",
      "autumn",
      "swamp",
      "desert",
      "crystal",
      "snow",
      "mountain",
    ];

    for (const theme of themes) {
      for (let row = 0; row < 3; row++) {
        // Use pure stratified rock rows (48, 68, 88) — no green moss strip on top edge
        const srcY = row === 0 ? 48 : row === 1 ? 68 : 88;
        for (let col = 0; col < 4; col++) {
          const c = document.createElement("canvas");
          c.width = 32;
          c.height = 32;
          const ctx = c.getContext("2d");
          if (!ctx) continue;
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(
            this.cliffRockImg,
            col * 32,
            srcY,
            32,
            32,
            0,
            0,
            32,
            32,
          );

          if (theme !== "standard") {
            const imgData = ctx.getImageData(0, 0, 32, 32);
            const d = imgData.data;
            for (let i = 0; i < d.length; i += 4) {
              if (d[i + 3] < 10) continue;
              const lum =
                (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
              let nr = d[i],
                ng = d[i + 1],
                nb = d[i + 2];
              if (theme === "mountain") {
                nr = 52 + lum * 95;
                ng = 58 + lum * 98;
                nb = 68 + lum * 108;
              } else if (theme === "autumn") {
                nr = 85 + lum * 105;
                ng = 48 + lum * 62;
                nb = 24 + lum * 32;
              } else if (theme === "swamp") {
                nr = 28 + lum * 55;
                ng = 48 + lum * 68;
                nb = 38 + lum * 52;
              } else if (theme === "desert") {
                nr = 135 + lum * 98;
                ng = 82 + lum * 72;
                nb = 36 + lum * 40;
              } else if (theme === "crystal") {
                nr = 48 + lum * 88;
                ng = 24 + lum * 46;
                nb = 96 + lum * 120;
              } else if (theme === "snow") {
                nr = 80 + lum * 135;
                ng = 95 + lum * 135;
                nb = 120 + lum * 125;
              }
              d[i] = Math.min(255, nr);
              d[i + 1] = Math.min(255, ng);
              d[i + 2] = Math.min(255, nb);
            }
            ctx.putImageData(imgData, 0, 0);
          }

          this.canvasCache.set(`rock_cliff_${theme}_r${row}_c${col}`, c);
        }
      }
    }
  }

  private createSeamlessTopTextures(): void {
    const cacheImg = (
      img: HTMLImageElement | null,
      id: string,
      remap?: (
        r: number,
        g: number,
        b: number,
        lum: number,
      ) => [number, number, number],
    ) => {
      if (!img || img.width < 128) return;
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, 128, 128);
      if (remap) {
        const imgData = ctx.getImageData(0, 0, 128, 128);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 10) continue;
          const lum =
            (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
          const [nr, ng, nb] = remap(d[i], d[i + 1], d[i + 2], lum);
          d[i] = Math.max(0, Math.min(255, nr));
          d[i + 1] = Math.max(0, Math.min(255, ng));
          d[i + 2] = Math.max(0, Math.min(255, nb));
        }
        ctx.putImageData(imgData, 0, 0);
      }
      this.canvasCache.set(id, c);
    };

    // Build 128x128 seamless lush grass directly from Sunnyside tileset (32,16) + grass_textured_01..06
    const buildSunnysideGrassBase = (): HTMLCanvasElement | null => {
      if (!this.tilesetImg || this.tilesetImg.width === 0) return null;
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext("2d");
      if (!ctx) return null;
      ctx.imageSmoothingEnabled = false;
      const grassCoords: Array<[number, number]> = [
        [32, 16], // plain base grass (dominant)
        [32, 16],
        [32, 16],
        [32, 16],
        [16, 32], // grass_textured_01
        [32, 32], // grass_textured_02
        [48, 32], // grass_textured_03
        [64, 32], // grass_textured_04
        [80, 32], // grass_textured_05
        [96, 32], // grass_textured_06
      ];
      for (let ty = 0; ty < 4; ty++) {
        for (let tx = 0; tx < 4; tx++) {
          const h = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
          const [sx, sy] = grassCoords[h % grassCoords.length];
          ctx.drawImage(this.tilesetImg, sx, sy, 16, 16, tx * 32, ty * 32, 32, 32);
        }
      }
      return c;
    };

    const cacheCanvasVariant = (
      src: HTMLCanvasElement | null,
      id: string,
      remap?: (
        r: number,
        g: number,
        b: number,
        lum: number,
      ) => [number, number, number],
    ) => {
      if (!src) return;
      const c = document.createElement("canvas");
      c.width = src.width;
      c.height = src.height;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(src, 0, 0);
      if (remap) {
        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 10) continue;
          const lum =
            (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
          const [nr, ng, nb] = remap(d[i], d[i + 1], d[i + 2], lum);
          d[i] = Math.max(0, Math.min(255, nr));
          d[i + 1] = Math.max(0, Math.min(255, ng));
          d[i + 2] = Math.max(0, Math.min(255, nb));
        }
        ctx.putImageData(imgData, 0, 0);
      }
      this.canvasCache.set(id, c);
    };

    const sunnysideGrass = buildSunnysideGrassBase();
    cacheCanvasVariant(sunnysideGrass, "top_grass_lush");
    // Recolor the exact Sunnyside grass asset for each biome while preserving blade contrast
    cacheCanvasVariant(sunnysideGrass, "top_grass_autumn", (r, g) => {
      // Distinguish highlight blade (r>120), base grass (g>190), and shadow blade (g<185)
      if (r > 120) return [205, 178, 72];
      if (g < 185) return [134, 114, 42];
      return [172, 152, 54];
    });
    cacheCanvasVariant(sunnysideGrass, "top_turf_swamp", (r, g) => {
      if (r > 120) return [82, 138, 86];
      if (g < 185) return [44, 88, 58];
      return [62, 114, 72];
    });
    cacheCanvasVariant(sunnysideGrass, "top_turf_crystal", (r, g) => {
      if (r > 120) return [144, 102, 198];
      if (g < 185) return [84, 52, 132];
      return [112, 74, 164];
    });
    cacheCanvasVariant(sunnysideGrass, "top_snow", (r, g) => {
      if (r > 120) return [242, 248, 255];
      if (g < 185) return [186, 206, 228];
      return [218, 232, 245];
    });

    cacheImg(this.topSandBeachImg, "top_sand_beach");
    cacheImg(this.topSandBeachImg, "top_sand_desert", (_r, _g, _b, lum) => [
      155 + lum * 85,
      90 + lum * 72,
      30 + lum * 40,
    ]);
    cacheImg(this.topSandBeachImg, "top_dirt_path", (_r, _g, _b, lum) => [
      138 + lum * 82,
      86 + lum * 64,
      42 + lum * 40,
    ]);

    cacheImg(this.topStoneMountainImg, "top_stone_mountain");

    const cacheExact = (img: HTMLImageElement | null, id: string) => {
      if (!img || img.width === 0) return;
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0);
      this.canvasCache.set(id, c);
    };
    cacheExact(this.soil00Img, 'tilled_soil_plain');
    cacheExact(this.soil04Img, "tilled_soil_mound");
    cacheExact(this.wheat05Img, "wheat_crop_sprite");
  }
}
