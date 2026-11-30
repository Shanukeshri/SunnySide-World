import { SpriteCrop } from './types';

export class AssetManagerV2 {
  private static instance: AssetManagerV2;
  private tilesetImg: HTMLImageElement | null = null;
  private treesImg: HTMLImageElement | null = null;
  private housesImg: HTMLImageElement | null = null;
  private conifer1Img: HTMLImageElement | null = null;
  private conifer2Img: HTMLImageElement | null = null;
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
          console.warn(`[AssetManager] Failed to load image: ${src}, falling back to procedural`);
          resolve(img);
        };
      });
    };

    const [tileset, trees, houses, conifer1, conifer2] = await Promise.all([
      loadImg('/spr_tileset_sunnysideworld_16px.png'),
      loadImg('/trees_and_bushes.png'),
      loadImg('/houses.png'),
      loadImg('/assets/plants/spr_deco_tree_01_strip4.png'),
      loadImg('/assets/plants/spr_deco_tree_02_strip4.png'),
    ]);

    this.tilesetImg = tileset;
    this.treesImg = trees;
    this.housesImg = houses;
    this.conifer1Img = conifer1;
    this.conifer2Img = conifer2;

    this.generateProceduralVariants();
    this.loaded = true;
  }

  getCrop(cropId: string): SpriteCrop | null {
    const CROPS: Record<string, SpriteCrop> = {
      // Authentic Grass Variants (SunnySide rows 2..3)
      grass_textured_01: { img: 'tileset', x: 16, y: 32, w: 16, h: 16 },
      grass_textured_02: { img: 'tileset', x: 32, y: 32, w: 16, h: 16 },
      grass_textured_03: { img: 'tileset', x: 48, y: 32, w: 16, h: 16 },
      grass_textured_04: { img: 'tileset', x: 64, y: 32, w: 16, h: 16 },
      grass_textured_05: { img: 'tileset', x: 80, y: 32, w: 16, h: 16 },
      grass_textured_06: { img: 'tileset', x: 96, y: 32, w: 16, h: 16 },

      // Authentic Sunnyside 3D Cliff & Elevation Autotiling
      cliff_overhang_s: { img: 'tileset', x: 80, y: 64, w: 16, h: 16 },
      cliff_overhang_sw: { img: 'tileset', x: 96, y: 64, w: 16, h: 16 },
      cliff_overhang_se: { img: 'tileset', x: 112, y: 64, w: 16, h: 16 },
      cliff_face_center: { img: 'tileset', x: 176, y: 64, w: 16, h: 16 },
      cliff_face_variant: { img: 'tileset', x: 176, y: 48, w: 16, h: 16 },
      cliff_face_west: { img: 'tileset', x: 160, y: 64, w: 16, h: 16 },
      cliff_face_east: { img: 'tileset', x: 192, y: 64, w: 16, h: 16 },
      cliff_base_sw: { img: 'tileset', x: 160, y: 80, w: 16, h: 16 },
      cliff_base_se: { img: 'tileset', x: 192, y: 80, w: 16, h: 16 },
      cliff_inner_nw: { img: 'tileset', x: 160, y: 96, w: 16, h: 16 },
      cliff_inner_ne: { img: 'tileset', x: 192, y: 96, w: 16, h: 16 },
      cliff_grass_n: { img: 'tileset', x: 64, y: 48, w: 16, h: 16 },
      cliff_grass_nw: { img: 'tileset', x: 128, y: 48, w: 16, h: 16 },
      cliff_grass_ne: { img: 'tileset', x: 64, y: 64, w: 16, h: 16 },
      cliff_grass_w: { img: 'tileset', x: 80, y: 48, w: 16, h: 16 },
      cliff_grass_e: { img: 'tileset', x: 48, y: 64, w: 16, h: 16 },
      cliff_ladder: { img: 'tileset', x: 592, y: 32, w: 16, h: 16 },

      // Authentic Water River, Pond & Lake Autotiling
      water_tile_01: { img: 'tileset', x: 352, y: 112, w: 16, h: 16 },
      water_pond_center_01: { img: 'tileset', x: 352, y: 112, w: 16, h: 16 },
      water_depth_01: { img: 'tileset', x: 480, y: 128, w: 16, h: 16 },
      water_depth_02: { img: 'tileset', x: 512, y: 128, w: 16, h: 16 },
      water_bank_n: { img: 'tileset', x: 400, y: 112, w: 16, h: 16 },
      water_bank_s: { img: 'tileset', x: 416, y: 128, w: 16, h: 16 },
      water_bank_w: { img: 'tileset', x: 432, y: 112, w: 16, h: 16 },
      water_bank_e: { img: 'tileset', x: 384, y: 128, w: 16, h: 16 },
      water_corner_nw: { img: 'tileset', x: 464, y: 112, w: 16, h: 16 },
      water_corner_ne: { img: 'tileset', x: 400, y: 128, w: 16, h: 16 },
      water_corner_sw: { img: 'tileset', x: 432, y: 128, w: 16, h: 16 },
      water_corner_se: { img: 'tileset', x: 448, y: 128, w: 16, h: 16 },
      water_diag_nw: { img: 'tileset', x: 368, y: 112, w: 16, h: 16 },
      water_diag_ne: { img: 'tileset', x: 384, y: 112, w: 16, h: 16 },
      water_diag_sw: { img: 'tileset', x: 416, y: 112, w: 16, h: 16 },
      water_diag_se: { img: 'tileset', x: 352, y: 128, w: 16, h: 16 },

      // Authentic Dirt Path Autotiling
      path_center: { img: 'tileset', x: 16, y: 112, w: 16, h: 16 },
      dirt_tile_01: { img: 'tileset', x: 16, y: 112, w: 16, h: 16 },
      dirt_path_center: { img: 'tileset', x: 16, y: 112, w: 16, h: 16 },
      path_corner_tl: { img: 'tileset', x: 32, y: 112, w: 16, h: 16 },
      path_corner_tr: { img: 'tileset', x: 48, y: 112, w: 16, h: 16 },
      path_corner_bl: { img: 'tileset', x: 80, y: 112, w: 16, h: 16 },
      path_corner_br: { img: 'tileset', x: 16, y: 128, w: 16, h: 16 },
      path_top: { img: 'tileset', x: 80, y: 128, w: 16, h: 16 },
      path_bottom: { img: 'tileset', x: 64, y: 112, w: 16, h: 16 },
      path_left: { img: 'tileset', x: 48, y: 128, w: 16, h: 16 },
      path_right: { img: 'tileset', x: 96, y: 112, w: 16, h: 16 },
      path_notch_nw: { img: 'tileset', x: 112, y: 128, w: 16, h: 16 },
      path_notch_ne: { img: 'tileset', x: 96, y: 128, w: 16, h: 16 },
      path_notch_sw: { img: 'tileset', x: 64, y: 128, w: 16, h: 16 },
      path_notch_se: { img: 'tileset', x: 128, y: 112, w: 16, h: 16 },
      path_pebble_01: { img: 'tileset', x: 144, y: 112, w: 16, h: 16 },
      path_pebble_02: { img: 'tileset', x: 160, y: 112, w: 16, h: 16 },
      path_pebble_03: { img: 'tileset', x: 176, y: 112, w: 16, h: 16 },

      // Wooden Bridges & Fences
      bridge_wood_h: { img: 'tileset', x: 608, y: 80, w: 16, h: 16 },
      bridge_wood_v: { img: 'tileset', x: 640, y: 80, w: 16, h: 16 },
      bridge_wood_h_ramp_l: { img: 'tileset', x: 592, y: 80, w: 16, h: 16 },
      bridge_wood_h_ramp_r: { img: 'tileset', x: 624, y: 80, w: 16, h: 16 },
      bridge_rail_top: { img: 'tileset', x: 336, y: 160, w: 16, h: 16 },
      bridge_rail_bottom: { img: 'tileset', x: 336, y: 192, w: 16, h: 16 },
      fence_wood_h: { img: 'tileset', x: 624, y: 32, w: 16, h: 16 },
      fence_wood_v: { img: 'tileset', x: 640, y: 48, w: 16, h: 16 },
      fence_wood_corner: { img: 'tileset', x: 640, y: 32, w: 16, h: 16 },
      fence_wood_post: { img: 'tileset', x: 640, y: 32, w: 16, h: 16 },

      // Sand, Stone, Cobble
      sand_tile_01: { img: 'tileset', x: 80, y: 16, w: 16, h: 16 },
      stone_tile_01: { img: 'tileset', x: 720, y: 32, w: 16, h: 16 },
      cobble_c: { img: 'tileset', x: 720, y: 32, w: 16, h: 16 },

      // Deciduous green trees & bushes from trees_and_bushes.png
      tree_01: { img: 'trees', x: 10, y: 10, w: 50, h: 57 },
      tree_02: { img: 'trees', x: 73, y: 10, w: 48, h: 57 },
      tree_03: { img: 'trees', x: 131, y: 11, w: 51, h: 56 },
      tree_04: { img: 'trees', x: 10, y: 75, w: 49, h: 52 },
      tree_05: { img: 'trees', x: 73, y: 75, w: 49, h: 52 },

      bush_01: { img: 'trees', x: 133, y: 84, w: 46, h: 42 },
      bush_02: { img: 'trees', x: 12, y: 139, w: 47, h: 44 },
      bush_03: { img: 'trees', x: 72, y: 138, w: 48, h: 44 },
      bush_04: { img: 'trees', x: 133, y: 135, w: 48, h: 47 },

      // Conifers
      conifer_01: { img: 'conifer1', x: 0, y: 0, w: 32, h: 34 },
      conifer_02: { img: 'conifer2', x: 0, y: 0, w: 28, h: 43 },
    };

    return CROPS[cropId] ?? null;
  }

  getImage(imgKey: 'tileset' | 'trees' | 'houses' | 'conifer1' | 'conifer2'): HTMLImageElement | null {
    switch (imgKey) {
      case 'tileset':
        return this.tilesetImg;
      case 'trees':
        return this.treesImg;
      case 'houses':
        return this.housesImg;
      case 'conifer1':
        return this.conifer1Img;
      case 'conifer2':
        return this.conifer2Img;
    }
  }

  getVariantCanvas(variantId: string): HTMLCanvasElement | null {
    return this.canvasCache.get(variantId) ?? null;
  }

  private generateProceduralVariants(): void {
    if (!this.tilesetImg || !this.treesImg) return;

    // 1. Autumn Foliage Trees (Vibrant Orange, Fiery Red, Golden Yellow)
    this.createTintedTree('tree_autumn_orange', 'tree_01', (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [Math.min(255, lum * 255 + 50), Math.min(255, lum * 140 + 20), Math.min(255, lum * 30)];
    });

    this.createTintedTree('tree_autumn_red', 'tree_03', (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [Math.min(255, lum * 240 + 60), Math.min(255, lum * 40), Math.min(255, lum * 30)];
    });

    this.createTintedTree('tree_autumn_yellow', 'tree_02', (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [Math.min(255, lum * 255 + 50), Math.min(255, lum * 210 + 35), Math.min(255, lum * 45)];
    });

    // 2. Enchanted / Mystical Purple Trees & Grass for Crystal Grove
    this.createTintedTree('tree_purple', 'tree_01', (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [Math.min(255, lum * 190 + 60), Math.min(255, lum * 45 + 10), Math.min(255, lum * 240 + 45)];
    });

    this.createTintedVariant('magic_grass', 'grass_textured_01', (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [Math.min(255, lum * 140 + 60), Math.min(255, lum * 45 + 20), Math.min(255, lum * 185 + 55)];
    });

    // 3. Swamp Willow Tree & Swamp Grass
    this.createTintedTree('tree_swamp', 'tree_05', (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [Math.min(255, lum * 70 + 20), Math.min(255, lum * 115 + 25), Math.min(255, lum * 65 + 15)];
    });

    this.createTintedVariant('swamp_grass', 'grass_textured_01', (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      return [Math.min(255, lum * 50 + 25), Math.min(255, lum * 90 + 35), Math.min(255, lum * 65 + 20)];
    });

    // 4. Biome-specific High-Fidelity 3D Cliff Faces
    this.createCliffFaces();

    // 5. Authentic Props & Features matching Reference Art
    this.createTreeStump('prop_stump');
    this.createFallenLog('prop_log');
    this.createMushrooms('prop_mushrooms');
    this.createRiverStone('prop_river_stone');
    this.createLilyPad('prop_lily_pad');
    this.createCactus('prop_cactus');
    this.createAnimalSkull('prop_skull');
    this.createAncientPillar('prop_ruin_pillar');
    this.createAncientSteps('prop_ruin_steps');
    this.createCrystals('prop_amethyst_cluster');
    this.createTotemPole('prop_totem');
    this.createPierTile('pier_wood');
    this.createFishingPier('prop_fishing_pier');
    this.createCaveMouth('cave_entrance_portal');
    this.createCliffStairs('cliff_stairs_wood');
    this.createWheatCrop('wheat_crop_tile');
    this.createWaterfallTextures();
    this.createMarkerPost('prop_marker_post');

    // 6. Ores & Blocks
    this.createOreVariant('ore_coal', [35, 35, 38], [15, 15, 18]);
    this.createOreVariant('ore_iron', [215, 155, 110], [175, 115, 75]);
    this.createOreVariant('ore_gold', [255, 215, 45], [215, 175, 20]);
    this.createRoofVariant('roof_terracotta');
    this.createPlankVariant('wood_wall_texture');

    // 7. Darkness Shade Gradient Variations for existing assets
    this.createShadeGradientVariants('stone_rock_surface');
    this.createShadeGradientVariants('wood_wall_texture');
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
      const c = document.createElement('canvas');
      c.width = base.width;
      c.height = base.height;
      const ctx = c.getContext('2d');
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
    tintFn: (r: number, g: number, b: number) => [number, number, number]
  ): void {
    const crop = this.getCrop(sourceCropId);
    if (!crop || !this.treesImg) return;

    const canvas = document.createElement('canvas');
    canvas.width = crop.w;
    canvas.height = crop.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(this.treesImg, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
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
    this.createCliffFaceTexture('cliff_face_center', 'standard', 'center');
    this.createCliffFaceTexture('cliff_face_variant', 'standard', 'variant');
    this.createCliffFaceTexture('cliff_face_west', 'standard', 'west');
    this.createCliffFaceTexture('cliff_face_east', 'standard', 'east');

    // Biome themed cliff faces
    this.createCliffFaceTexture('cliff_face_autumn', 'autumn', 'center');
    this.createCliffFaceTexture('cliff_face_swamp', 'swamp', 'center');
    this.createCliffFaceTexture('cliff_face_desert', 'desert', 'center');
    this.createCliffFaceTexture('cliff_face_crystal', 'crystal', 'center');
    this.createCliffFaceTexture('cliff_face_snow', 'snow', 'center');
    this.createCliffFaceTexture('cliff_face_mountain', 'mountain', 'center');
    this.createStoneRockSurface('stone_rock_surface');
  }

  private createCliffFaceTexture(
    id: string,
    theme: 'standard' | 'autumn' | 'swamp' | 'desert' | 'crystal' | 'snow' | 'mountain',
    edge: 'center' | 'west' | 'east' | 'variant'
  ): void {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Palette configuration per theme
    let baseCol = '#6e4324';
    let hiCol = '#a67246';
    let shCol = '#3a1e0d';
    let fissCol = '#200f05';
    let grassCol = '#15803d';
    let grassDark = '#166534';

    if (theme === 'mountain') {
      baseCol = '#5a381e';
      hiCol = '#8c5931';
      shCol = '#331a0b';
      fissCol = '#1c0d05';
      grassCol = '#78716c';
      grassDark = '#44403c';
    } else if (theme === 'autumn') {
      baseCol = '#78350f';
      hiCol = '#b45309';
      shCol = '#451a03';
      fissCol = '#240c02';
      grassCol = '#ea580c';
      grassDark = '#9a3412';
    } else if (theme === 'swamp') {
      baseCol = '#27382f';
      hiCol = '#3d5648';
      shCol = '#141d18';
      fissCol = '#0a0f0c';
      grassCol = '#065f46';
      grassDark = '#064e3b';
    } else if (theme === 'desert') {
      baseCol = '#b45309';
      hiCol = '#d97706';
      shCol = '#78350f';
      fissCol = '#451a03';
      grassCol = '#d97706';
      grassDark = '#92400e';
    } else if (theme === 'crystal') {
      baseCol = '#4c1d95';
      hiCol = '#7c3aed';
      shCol = '#2e1065';
      fissCol = '#1e0845';
      grassCol = '#9333ea';
      grassDark = '#6b21a8';
    } else if (theme === 'snow') {
      baseCol = '#475569';
      hiCol = '#64748b';
      shCol = '#1e293b';
      fissCol = '#0f172a';
      grassCol = '#f8fafc';
      grassDark = '#cbd5e1';
    }

    // 1. Solid rock base backing
    ctx.fillStyle = baseCol;
    ctx.fillRect(0, 0, 32, 32);

    // 2. Rounded vertical rock columns (3 columns across 32px width)
    const lobes = [
      { x: 0, w: 10 },
      { x: 9, w: 13 },
      { x: 21, w: 11 },
    ];

    for (const lobe of lobes) {
      // Left highlight rim on lobe
      ctx.fillStyle = hiCol;
      ctx.fillRect(lobe.x, 3, 3, 27);
      ctx.fillStyle = baseCol;
      ctx.fillRect(lobe.x + 3, 3, lobe.w - 5, 27);
      // Right shadow groove on lobe
      ctx.fillStyle = shCol;
      ctx.fillRect(lobe.x + lobe.w - 2, 3, 2, 27);
    }

    // Edge bevels
    if (edge === 'west') {
      ctx.fillStyle = shCol;
      ctx.fillRect(0, 0, 3, 32);
    } else if (edge === 'east') {
      ctx.fillStyle = shCol;
      ctx.fillRect(29, 0, 3, 32);
    }

    // 3. Horizontal stratified rock fissures and stone ledges
    const crackY = edge === 'variant' ? [7, 14, 21, 27] : [6, 13, 20, 26];
    for (const cy of crackY) {
      // Deep fissure groove
      ctx.fillStyle = fissCol;
      ctx.fillRect(1, cy, 30, 1.5);
      // Ledge specular highlight right below fissure
      ctx.fillStyle = hiCol;
      ctx.fillRect(2, cy + 1.5, 28, 1);
    }

    // 4. Overhanging top grass/turf lobes with hanging notches
    ctx.fillStyle = grassDark;
    ctx.fillRect(0, 0, 32, 3);
    ctx.fillStyle = grassCol;
    ctx.fillRect(0, 0, 32, 2);

    // Hanging grass teeth / scalloped fringes
    for (let gx = 0; gx < 32; gx += 4) {
      const toothH = ((gx * 7) % 3) + 2;
      ctx.fillStyle = grassCol;
      ctx.fillRect(gx, 2, 3, toothH);
      ctx.fillStyle = fissCol;
      ctx.fillRect(gx, 2 + toothH, 3, 1);
    }

    // 5. Contact shadow & fallen scree pebbles at cliff base
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(0, 29, 32, 3);

    // Small scree stones
    ctx.fillStyle = hiCol;
    ctx.fillRect(4, 28, 3, 2);
    ctx.fillRect(16, 29, 2, 2);
    ctx.fillRect(24, 28, 3, 2);

    this.canvasCache.set(id, canvas);
  }

  private createStoneRockSurface(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Warm natural mountain stone slab base
    ctx.fillStyle = '#57534e';
    ctx.fillRect(0, 0, 32, 32);

    // Natural interlocking stone pavers/slabs
    const slabs = [
      { x: 1, y: 1, w: 14, h: 14 },
      { x: 17, y: 1, w: 14, h: 10 },
      { x: 1, y: 17, w: 10, h: 14 },
      { x: 13, y: 13, w: 18, h: 18 },
    ];

    for (const slab of slabs) {
      ctx.fillStyle = '#6b6661';
      ctx.fillRect(slab.x, slab.y, slab.w, slab.h);

      // Top-left specular highlight rim on stone slab
      ctx.fillStyle = '#8a837c';
      ctx.fillRect(slab.x, slab.y, slab.w, 1.5);
      ctx.fillRect(slab.x, slab.y, 1.5, slab.h);

      // Bottom-right shadow edge in crevice
      ctx.fillStyle = '#3a3633';
      ctx.fillRect(slab.x, slab.y + slab.h - 1.5, slab.w, 1.5);
      ctx.fillRect(slab.x + slab.w - 1.5, slab.y, 1.5, slab.h);
    }

    // Inter-slab dark crevices
    ctx.fillStyle = '#292524';
    ctx.fillRect(0, 15, 32, 1.5);
    ctx.fillRect(15, 0, 1.5, 15);
    ctx.fillRect(11, 16, 1.5, 16);

    // Subtle stone pebble flecks
    ctx.fillStyle = '#a8a29e';
    ctx.fillRect(6, 6, 2, 2);
    ctx.fillRect(22, 20, 2, 2);
    ctx.fillRect(24, 6, 2, 2);

    this.canvasCache.set(id, canvas);
  }

  private createTintedVariant(
    variantId: string,
    sourceCropId: string,
    tintFn: (r: number, g: number, b: number) => [number, number, number]
  ): void {
    const crop = this.getCrop(sourceCropId);
    if (!crop || !this.tilesetImg) return;

    const canvas = document.createElement('canvas');
    canvas.width = crop.w;
    canvas.height = crop.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(this.tilesetImg, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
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
    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 20;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#5c381e';
    ctx.beginPath();
    ctx.ellipse(12, 14, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#7a4b27';
    ctx.fillRect(4, 7, 16, 7);

    ctx.fillStyle = '#c79d67';
    ctx.beginPath();
    ctx.ellipse(12, 7, 8, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#a67c48';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(12, 7, 5, 2.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    this.canvasCache.set(id, canvas);
  }



  private createFallenLog(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 36;
    canvas.height = 18;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(4, 11, 28, 5);

    ctx.fillStyle = '#6e4324';
    ctx.fillRect(5, 5, 25, 9);
    ctx.fillStyle = '#8a5630';
    ctx.fillRect(5, 6, 25, 4);

    ctx.fillStyle = '#c79d67';
    ctx.beginPath();
    ctx.ellipse(30, 9.5, 4, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#996e3d';
    ctx.lineWidth = 1;
    ctx.stroke();

    this.canvasCache.set(id, canvas);
  }



  private createMushrooms(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Toadstool 1 (large)
    ctx.fillStyle = '#f5f5f4';
    ctx.fillRect(5, 8, 2, 5);
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(6, 8, 4, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(5, 6, 1, 1);
    ctx.fillRect(7, 7, 1, 1);

    // Toadstool 2 (small)
    ctx.fillStyle = '#f5f5f4';
    ctx.fillRect(11, 10, 2, 4);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(12, 10, 3, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(12, 9, 1, 1);

    this.canvasCache.set(id, canvas);
  }



  private createRiverStone(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 18;
    canvas.height = 14;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(9, 8, 8, 5, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#57534e';
    ctx.beginPath();
    ctx.ellipse(9, 7, 6, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#8a8580';
    ctx.beginPath();
    ctx.ellipse(8, 6, 4, 2, -0.2, 0, Math.PI * 2);
    ctx.fill();

    this.canvasCache.set(id, canvas);
  }



  private createLilyPad(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 14;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.arc(8, 7, 6, 0.3, Math.PI * 1.85);
    ctx.lineTo(8, 7);
    ctx.fill();

    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.arc(10, 5, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(10, 5, 1, 0, Math.PI * 2);
    ctx.fill();

    this.canvasCache.set(id, canvas);
  }



  private createCactus(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 20;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#166534';
    ctx.fillRect(8, 4, 5, 26);
    ctx.fillRect(3, 14, 6, 4);
    ctx.fillRect(3, 8, 4, 8);
    ctx.fillRect(12, 17, 6, 4);
    ctx.fillRect(15, 11, 4, 8);

    ctx.fillStyle = '#4ade80';
    ctx.fillRect(9, 5, 2, 24);

    this.canvasCache.set(id, canvas);
  }



  private createMarkerPost(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 24;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Base drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(8, 22, 6, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wooden surveyor pole
    ctx.fillStyle = '#451a03';
    ctx.fillRect(7, 4, 3, 18);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(7, 4, 1.5, 18);

    // Survey flag banner (orange & white checkered)
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(1, 4, 6, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(4, 4, 3, 4);
    ctx.fillRect(1, 8, 3, 4);

    // Golden tip finial
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(8, 3, 2, 0, Math.PI * 2);
    ctx.fill();

    this.canvasCache.set(id, canvas);
  }

  private createAnimalSkull(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 18;
    canvas.height = 14;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#f5f5f4';
    ctx.beginPath();
    ctx.ellipse(9, 7, 5, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#d6d3d1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(6, 4, 4, Math.PI * 0.8, Math.PI * 1.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(12, 4, 4, Math.PI * 1.3, Math.PI * 0.2);
    ctx.stroke();

    ctx.fillStyle = '#44403c';
    ctx.fillRect(7, 6, 1.5, 2);
    ctx.fillRect(10, 6, 1.5, 2);

    this.canvasCache.set(id, canvas);
  }



  private createAncientPillar(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 18;
    canvas.height = 36;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#57534e';
    ctx.fillRect(2, 28, 14, 6);
    ctx.fillStyle = '#8a8580';
    ctx.fillRect(4, 6, 10, 22);
    ctx.fillStyle = '#44403c';
    ctx.fillRect(6, 6, 1.5, 22);
    ctx.fillRect(10, 6, 1.5, 22);
    ctx.fillStyle = '#57534e';
    ctx.fillRect(2, 2, 14, 5);

    ctx.fillStyle = '#4d7c0f';
    ctx.fillRect(3, 24, 4, 5);

    this.canvasCache.set(id, canvas);
  }



  private createAncientSteps(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 24;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#57534e';
    ctx.fillRect(2, 16, 20, 7);
    ctx.fillStyle = '#8a8580';
    ctx.fillRect(5, 9, 14, 7);
    ctx.fillStyle = '#d6d3d1';
    ctx.fillRect(8, 2, 8, 7);

    this.canvasCache.set(id, canvas);
  }



  private createCrystals(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 20;
    canvas.height = 24;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#4c1d95';
    ctx.beginPath();
    ctx.ellipse(10, 19, 8, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#c084fc';
    ctx.beginPath();
    ctx.moveTo(10, 2);
    ctx.lineTo(13, 18);
    ctx.lineTo(7, 18);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#a855f7';
    ctx.beginPath();
    ctx.moveTo(5, 7);
    ctx.lineTo(8, 18);
    ctx.lineTo(2, 18);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f3e8ff';
    ctx.beginPath();
    ctx.moveTo(15, 8);
    ctx.lineTo(17, 18);
    ctx.lineTo(12, 18);
    ctx.closePath();
    ctx.fill();

    this.canvasCache.set(id, canvas);
  }



  private createTotemPole(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 36;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#78350f';
    ctx.fillRect(4, 4, 8, 30);

    // Carved face 1 (top)
    ctx.fillStyle = '#b45309';
    ctx.fillRect(5, 6, 6, 7);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(6, 8, 1.5, 1.5);
    ctx.fillRect(9, 8, 1.5, 1.5);

    // Carved face 2 (middle)
    ctx.fillStyle = '#92400e';
    ctx.fillRect(5, 15, 6, 7);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(6, 17, 1.5, 1.5);
    ctx.fillRect(9, 17, 1.5, 1.5);

    // Wings
    ctx.fillStyle = '#d97706';
    ctx.fillRect(1, 10, 4, 3);
    ctx.fillRect(11, 10, 4, 3);

    this.canvasCache.set(id, canvas);
  }



  private createPierTile(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#78350f';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#92400e';
    for (let y = 0; y < 16; y += 4) {
      ctx.fillRect(0, y, 16, 3);
    }
    ctx.fillStyle = '#451a03';
    for (let y = 1; y < 16; y += 4) {
      ctx.fillRect(2, y, 1.5, 1.5);
      ctx.fillRect(12, y, 1.5, 1.5);
    }

    this.canvasCache.set(id, canvas);
  }



  private createFishingPier(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 36;
    canvas.height = 24;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Wooden deck with planks extending onto water
    ctx.fillStyle = '#78350f';
    ctx.fillRect(2, 4, 32, 16);
    ctx.fillStyle = '#92400e';
    for (let x = 3; x < 34; x += 4) {
      ctx.fillRect(x, 4, 3, 16);
    }
    // Nails
    ctx.fillStyle = '#451a03';
    for (let x = 4; x < 34; x += 4) {
      ctx.fillRect(x, 6, 1, 1);
      ctx.fillRect(x, 17, 1, 1);
    }
    // Wooden support pilings into water
    ctx.fillStyle = '#451a03';
    ctx.fillRect(4, 18, 3, 6);
    ctx.fillRect(30, 18, 3, 6);

    this.canvasCache.set(id, canvas);
  }



  private createCaveMouth(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Stone archway frame
    ctx.fillStyle = '#57534e';
    ctx.beginPath();
    ctx.arc(16, 16, 15, Math.PI, 0);
    ctx.lineTo(31, 32);
    ctx.lineTo(1, 32);
    ctx.closePath();
    ctx.fill();

    // Dark cavern interior
    ctx.fillStyle = '#050505';
    ctx.beginPath();
    ctx.arc(16, 18, 11, Math.PI, 0);
    ctx.lineTo(27, 32);
    ctx.lineTo(5, 32);
    ctx.closePath();
    ctx.fill();

    // Arch stones
    ctx.strokeStyle = '#8a8580';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(16, 17, 13, Math.PI, 0);
    ctx.stroke();

    // Cobblestone doorstep threshold
    ctx.fillStyle = '#a8a29e';
    for (let x = 6; x < 26; x += 4) {
      ctx.fillRect(x, 29, 3, 3);
    }

    this.canvasCache.set(id, canvas);
  }



  private createCliffStairs(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Wooden stairs cut into cliff
    ctx.fillStyle = '#451a03';
    ctx.fillRect(1, 0, 14, 16);

    // Planks & stringers
    ctx.fillStyle = '#854d0e';
    ctx.fillRect(1, 0, 2, 16);
    ctx.fillRect(13, 0, 2, 16);

    ctx.fillStyle = '#a16207';
    for (let y = 1; y < 16; y += 4) {
      ctx.fillRect(3, y, 10, 2.5);
    }

    this.canvasCache.set(id, canvas);
  }



  private createWheatCrop(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ca8a04';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#eab308';
    for (let x = 1; x < 16; x += 3) {
      ctx.fillRect(x, 2, 2, 12);
      ctx.fillRect(x - 1, 3, 4, 3);
    }
    ctx.fillStyle = '#fef08a';
    for (let x = 1; x < 16; x += 3) {
      ctx.fillRect(x, 1, 2, 2);
    }

    this.canvasCache.set(id, canvas);
  }



  private createWaterfallTextures(): void {
    const stream = document.createElement('canvas');
    stream.width = 16;
    stream.height = 16;
    const sCtx = stream.getContext('2d');
    if (sCtx) {
      sCtx.fillStyle = '#2563eb';
      sCtx.fillRect(0, 0, 16, 16);
      sCtx.fillStyle = '#60a5fa';
      sCtx.fillRect(3, 0, 4, 16);
      sCtx.fillRect(10, 0, 3, 16);
      sCtx.fillStyle = '#ffffff';
      sCtx.fillRect(5, 0, 1.5, 16);
      sCtx.fillRect(11, 0, 1.5, 16);
      this.canvasCache.set('waterfall_stream', stream);
    }

    const plunge = document.createElement('canvas');
    plunge.width = 16;
    plunge.height = 16;
    const pCtx = plunge.getContext('2d');
    if (pCtx) {
      pCtx.fillStyle = '#3b82f6';
      pCtx.fillRect(0, 0, 16, 16);
      pCtx.fillStyle = '#ffffff';
      pCtx.beginPath();
      pCtx.arc(8, 8, 7, 0, Math.PI * 2);
      pCtx.fill();
      pCtx.fillStyle = '#93c5fd';
      pCtx.beginPath();
      pCtx.arc(8, 8, 4, 0, Math.PI * 2);
      pCtx.fill();
      this.canvasCache.set('waterfall_plunge', plunge);
    }
  }

  private createOreVariant(
    variantId: string,
    color1: [number, number, number],
    color2: [number, number, number]
  ): void {
    const crop = this.getCrop('stone_tile_01');
    if (!crop || !this.tilesetImg) return;

    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(this.tilesetImg, crop.x, crop.y, crop.w, crop.h, 0, 0, 16, 16);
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
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#c2410c';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#9a3412';
    for (let y = 0; y < 16; y += 4) {
      ctx.fillRect(0, y, 16, 1);
    }
    ctx.fillStyle = '#ea580c';
    for (let y = 2; y < 16; y += 4) {
      for (let x = 0; x < 16; x += 4) {
        ctx.fillRect(x + (y % 8 === 0 ? 0 : 2), y, 2, 2);
      }
    }
    this.canvasCache.set(id, canvas);
  }



  private createPlankVariant(id: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#854d0e';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#713f12';
    for (let y = 0; y < 16; y += 4) {
      ctx.fillRect(0, y, 16, 1);
    }
    this.canvasCache.set(id, canvas);
  }


}
