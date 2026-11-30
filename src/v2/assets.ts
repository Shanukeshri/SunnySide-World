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
      loadImg("/spr_tileset_sunnysideworld_16px.png"),
      loadImg("/trees_and_bushes.png"),
      loadImg("/houses.png"),
      loadImg("/assets/plants/spr_deco_tree_01_strip4.png"),
      loadImg("/assets/plants/spr_deco_tree_02_strip4.png"),
      loadImg("/assets/v2/cliff_rock_face.png"),
      loadImg("/assets/v2/nature_details.png"),
      loadImg("/assets/plants/spr_deco_mushroom_blue_01_strip4.png"),
      loadImg("/assets/plants/spr_deco_mushroom_red_01_strip4.png"),
      loadImg("/assets/v2/top_grass_lush.png"),
      loadImg("/assets/v2/top_grass_autumn.png"),
      loadImg("/assets/v2/top_sand_beach.png"),
      loadImg("/assets/v2/top_stone_mountain.png"),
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

      // Deciduous green trees & bushes from trees_and_bushes.png
      tree_01: { img: "trees", x: 10, y: 10, w: 50, h: 57 },
      tree_02: { img: "trees", x: 73, y: 10, w: 48, h: 57 },
      tree_03: { img: "trees", x: 131, y: 11, w: 51, h: 56 },
      tree_04: { img: "trees", x: 10, y: 75, w: 49, h: 52 },
      tree_05: { img: "trees", x: 73, y: 75, w: 49, h: 52 },

      bush_01: { img: "trees", x: 133, y: 84, w: 46, h: 42 },
      bush_02: { img: "trees", x: 12, y: 139, w: 47, h: 44 },
      bush_03: { img: "trees", x: 72, y: 138, w: 48, h: 44 },
      bush_04: { img: "trees", x: 133, y: 135, w: 48, h: 47 },

      // Conifers
      conifer_01: { img: "conifer1", x: 0, y: 0, w: 32, h: 34 },
      conifer_02: { img: "conifer2", x: 0, y: 0, w: 28, h: 43 },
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

  private generateProceduralVariants(): void {
    if (!this.tilesetImg || !this.treesImg) return;

    // 1. Autumn Foliage Trees (Vibrant Orange, Fiery Red, Golden Yellow)
    this.createTintedTree("tree_autumn_orange", "tree_01", (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [
        Math.min(255, lum * 255 + 50),
        Math.min(255, lum * 140 + 20),
        Math.min(255, lum * 30),
      ];
    });

    this.createTintedTree("tree_autumn_red", "tree_03", (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [
        Math.min(255, lum * 240 + 60),
        Math.min(255, lum * 40),
        Math.min(255, lum * 30),
      ];
    });

    this.createTintedTree("tree_autumn_yellow", "tree_02", (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [
        Math.min(255, lum * 255 + 50),
        Math.min(255, lum * 210 + 35),
        Math.min(255, lum * 45),
      ];
    });

    // 2. Enchanted / Mystical Purple Trees & Grass for Crystal Grove
    this.createTintedTree("tree_purple", "tree_01", (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [
        Math.min(255, lum * 190 + 60),
        Math.min(255, lum * 45 + 10),
        Math.min(255, lum * 240 + 45),
      ];
    });

    this.createTintedVariant("magic_grass", "grass_textured_01", (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [
        Math.min(255, lum * 140 + 60),
        Math.min(255, lum * 45 + 20),
        Math.min(255, lum * 185 + 55),
      ];
    });

    // 3. Swamp Willow Tree & Swamp Grass
    this.createTintedTree("tree_swamp", "tree_05", (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [
        Math.min(255, lum * 70 + 20),
        Math.min(255, lum * 115 + 25),
        Math.min(255, lum * 65 + 15),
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
    makeFromCrop("cobble_road_tile", "cobble_c");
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

  private createTintedTree(
    variantId: string,
    sourceCropId: string,
    tintFn: (r: number, g: number, b: number) => [number, number, number],
  ): void {
    const crop = this.getCrop(sourceCropId);
    if (!crop || !this.treesImg) return;

    const canvas = document.createElement("canvas");
    canvas.width = crop.w;
    canvas.height = crop.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(
      this.treesImg,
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
      if (d[i + 3] < 15) continue;
      const isGreenLeaf = d[i + 1] > d[i] && d[i + 1] > d[i + 2];
      if (isGreenLeaf) {
        const [nr, ng, nb] = tintFn(d[i], d[i + 1], d[i + 2]);
        d[i] = nr;
        d[i + 1] = ng;
        d[i + 2] = nb;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    this.canvasCache.set(variantId, canvas);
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

    ctx.fillStyle = "#5c381e";
    ctx.beginPath();
    ctx.ellipse(12, 14, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#7a4b27";
    ctx.fillRect(4, 7, 16, 7);

    ctx.fillStyle = "#c79d67";
    ctx.beginPath();
    ctx.ellipse(12, 7, 8, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#a67c48";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(12, 7, 5, 2.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    this.canvasCache.set(id, canvas);
  }

  private createFallenLog(id: string): void {
    const canvas = document.createElement("canvas");
    canvas.width = 36;
    canvas.height = 18;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.fillRect(4, 11, 28, 5);

    ctx.fillStyle = "#6e4324";
    ctx.fillRect(5, 5, 25, 9);
    ctx.fillStyle = "#8a5630";
    ctx.fillRect(5, 6, 25, 4);

    ctx.fillStyle = "#c79d67";
    ctx.beginPath();
    ctx.ellipse(30, 9.5, 4, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#996e3d";
    ctx.lineWidth = 1;
    ctx.stroke();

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

    ctx.fillStyle = "#4c1d95";
    ctx.beginPath();
    ctx.ellipse(10, 19, 8, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#c084fc";
    ctx.beginPath();
    ctx.moveTo(10, 2);
    ctx.lineTo(13, 18);
    ctx.lineTo(7, 18);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#a855f7";
    ctx.beginPath();
    ctx.moveTo(5, 7);
    ctx.lineTo(8, 18);
    ctx.lineTo(2, 18);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#f3e8ff";
    ctx.beginPath();
    ctx.moveTo(15, 8);
    ctx.lineTo(17, 18);
    ctx.lineTo(12, 18);
    ctx.closePath();
    ctx.fill();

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
        const srcY = row === 0 ? 12 : row === 1 ? 48 : 88;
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

    cacheImg(this.topGrassLushImg, "top_grass_lush");
    cacheImg(this.topGrassAutumnImg, "top_grass_autumn");
    cacheImg(this.topGrassLushImg, "top_turf_swamp", (_r, _g, _b, lum) => [
      18 + lum * 45,
      44 + lum * 64,
      26 + lum * 44,
    ]);
    cacheImg(this.topGrassLushImg, "top_turf_crystal", (_r, _g, _b, lum) => [
      68 + lum * 95,
      22 + lum * 45,
      128 + lum * 115,
    ]);
    cacheImg(this.topGrassLushImg, "top_snow", (_r, _g, _b, lum) => [
      190 + lum * 62,
      208 + lum * 46,
      228 + lum * 27,
    ]);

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
