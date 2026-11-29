// ═══════════════════════════════════════════════════════════════════
// SETTLEMENT RENDERER (Canvas 2D, Pixel-perfect, Strict map.txt assets)
// ═══════════════════════════════════════════════════════════════════

import { SettlementData } from './SettlementGenerator';
import { Animal } from '../lifeforms/Animal';
import { NPC } from '../lifeforms/NPC';
import { Player } from '../lifeforms/Player';
import { HeartParticle } from '../lifeforms/types';
import { LifeformRenderer } from '../lifeforms/LifeformRenderer';
import { DetailedHouseRenderer } from './DetailedHouseRenderer';
import {
  MASTER_TILESHEET_PATH,
  getMasterTilesheetImage,
  getAtlasRect,
  TILE_CROPS_ATLAS,
  HOUSE_CROPS_ATLAS,
  TREE_BUSH_CROPS_ATLAS,
} from '../data/masterTilesheetData';

export interface RenderOptions {
  cellSize?: number;        // default 24px
  showGrid?: boolean;       // show 16x16 grid lines
  showClearance?: boolean;  // show road clearance buffer
  showFootprints?: boolean; // show object collision footprints
}

export interface DynamicLifeforms {
  animals: readonly Animal[];
  npcs: readonly NPC[];
  player: Player | null;
  particles: readonly HeartParticle[];
}

export interface PreparedSettlementScene {
  data: SettlementData;
  cellSize: number;
  backgroundCanvas: HTMLCanvasElement;
  renderFrame: (
    targetCanvas: HTMLCanvasElement,
    lifeforms?: DynamicLifeforms,
    lifeformRenderer?: LifeformRenderer,
    options?: RenderOptions
  ) => void;
}

// ═══════════════════════════════════════════════════════════════════
// ASSET PATHS & CROPS DIRECT FROM map.txt
// ═══════════════════════════════════════════════════════════════════

const TILESET_PATH = MASTER_TILESHEET_PATH;
const HOUSES_PATH = MASTER_TILESHEET_PATH;
const SOIL_PATH = MASTER_TILESHEET_PATH;
const TREES_AND_BUSHES_PATH = MASTER_TILESHEET_PATH;

interface TilesetCrop {
  x: number;
  y: number;
  w: number;
  h: number;
}

const TREE_BUSH_CROPS: Record<string, TilesetCrop> = TREE_BUSH_CROPS_ATLAS;
const TILESET_CROPS: Record<string, TilesetCrop> = TILE_CROPS_ATLAS;
const HOUSE_CROPS: Record<string, [number, number, number, number]> = HOUSE_CROPS_ATLAS;

// Standalone sprites from Sunnyside asset pack
interface SpriteDef {
  path: string;
  w: number;
  h: number;
  cropW?: number;
  cropH?: number;
}

const SPRITE_DEFS: Record<string, SpriteDef> = {
  farm_well: {
    path: '/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_well/c3d011a3-e1d2-4f14-83d7-d21b9f689713.png',
    w: 20, h: 25,
  },
  farm_well_covered: {
    path: '/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_well_covered/28ee3935-0d63-4141-b01a-2338fa50e040.png',
    w: 20, h: 40,
  },
  farm_trough: {
    path: '/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_trough/e83dc18e-a89c-4aae-999e-4531c1c9bb02.png',
    w: 29, h: 16,
  },
  farm_waterbowl: {
    path: '/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_waterbowl/fb5f5698-0641-4a29-aad1-d97504abe0d6.png',
    w: 8, h: 11,
  },
  farm_crate_01: {
    path: '/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_crate_01/658157b4-7ff5-452e-9e1d-c4cad561928b.png',
    w: 16, h: 21,
  },
  farm_crate_02: {
    path: '/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_crate_02/d9ac3d57-03c4-4730-98eb-600ee4457ee2.png',
    w: 16, h: 21,
  },
  farm_chest_closed: {
    path: '/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_chest_01_closed/496b079e-4729-46a2-8b47-cff42b294c71.png',
    w: 16, h: 21,
  },
  small_rock_01: {
    path: '/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Elements/Crops/rock.png',
    w: 10, h: 10,
  },
  flowers_wild_01: {
    path: '/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_flowers_house_01/36388643-e82c-4037-97b4-3d1fa4cb65fb.png',
    w: 8, h: 18,
  },
  flowers_wild_02: {
    path: '/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_flowers_house_02/93175c94-bed5-4a79-9562-232e8f9f075e.png',
    w: 12, h: 19,
  },
  mushrooms_deco_blue: {
    path: '/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_mushroom_blue_01/28f072d2-4413-4dab-a4b7-7473337cd625.png',
    w: 16, h: 16,
  },
  mushrooms_deco_red: {
    path: '/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_mushroom_red_01/32c3ffa9-6757-47f4-9800-5b7024450659.png',
    w: 16, h: 16,
  },
  acorn_deco_01: {
    path: '/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_acron/ada48c07-f133-4861-ac13-16e671ac36cd.png',
    w: 10, h: 9,
  },
  truffle_deco_01: {
    path: '/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Gamemaker/sprites/spr_deco_truffle/e6dbb225-174c-41bd-ab66-36e9fff04f0a.png',
    w: 10, h: 10,
  },
};

// ═══════════════════════════════════════════════════════════════════
// IMAGE CACHE
// ═══════════════════════════════════════════════════════════════════

const imageCache: Map<string, HTMLImageElement> = new Map();

function loadImage(_src: string): Promise<HTMLImageElement> {
  const master = getMasterTilesheetImage();
  if (master && master.complete && master.naturalWidth > 0) {
    return Promise.resolve(master);
  }
  return new Promise((resolve) => {
    master.addEventListener('load', () => resolve(master), { once: true });
  });
}

function getCropPath(cropId: string): string | null {
  if (!cropId) return null;
  const parts = cropId.replace('crop_', '').split('_stage_');
  if (parts.length === 2) {
    const name = parts[0];
    const stage = parts[1].padStart(2, '0');
    return `/assets/crops/${name}_${stage}.png`;
  }
  return `/assets/crops/${cropId}_04.png`;
}

// ═══════════════════════════════════════════════════════════════════
// PREPARE SETTLEMENT SCENE & RENDER PIPELINE
// ═══════════════════════════════════════════════════════════════════

export async function prepareSettlementScene(
  data: SettlementData,
  options: RenderOptions = {}
): Promise<PreparedSettlementScene> {
  const cellSize = options.cellSize || 24;

  // Preload primary assets
  const [tilesetImg, housesImg, soilImg, treeBushImg] = await Promise.all([
    loadImage(TILESET_PATH),
    loadImage(HOUSES_PATH),
    loadImage(SOIL_PATH),
    loadImage(TREES_AND_BUSHES_PATH),
  ]);

  // Preload props, trees, and farm objects
  const spritePromises: Promise<HTMLImageElement>[] = [];
  for (const key of Object.keys(SPRITE_DEFS)) {
    spritePromises.push(loadImage(SPRITE_DEFS[key].path));
  }
  // Preload crops
  for (const farm of data.farms) {
    for (const cell of farm.cells) {
      if (cell.cropId) {
        const path = getCropPath(cell.cropId);
        if (path) spritePromises.push(loadImage(path));
      }
    }
  }
  await Promise.all(spritePromises);

  const detailedHouseRenderer = new DetailedHouseRenderer(cellSize);
  await detailedHouseRenderer.preloadAssets();

  // ── PRE-RENDER STATIC GROUND TO OFFSCREEN CANVAS (Layers 1-5) ──
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = data.width * cellSize;
  bgCanvas.height = data.height * cellSize;
  const bgCtx = bgCanvas.getContext('2d');

  if (bgCtx) {
    bgCtx.imageSmoothingEnabled = false;

    // ── LAYER 1: Base flat ground (Grass, Sand, Stone) ─────────────
    for (let y = 0; y < data.height; y++) {
      for (let x = 0; x < data.width; x++) {
        const cell = data.grid[y][x];
        const dx = x * cellSize;
        const dy = y * cellSize;

        const grassCropKey =
          cell.terrain in TILESET_CROPS &&
          (cell.terrain.startsWith('grass_textured_') || cell.terrain.startsWith('grass_tile_'))
            ? cell.terrain
            : 'grass_textured_01';
        const grassCrop = TILESET_CROPS[grassCropKey] || TILESET_CROPS['grass_textured_01'];
        bgCtx.drawImage(tilesetImg, grassCrop.x, grassCrop.y, grassCrop.w, grassCrop.h, dx, dy, cellSize, cellSize);

        if (cell.terrain === 'sand_tile_01') {
          const sandCrop = TILESET_CROPS['sand_tile_01'];
          bgCtx.drawImage(tilesetImg, sandCrop.x, sandCrop.y, sandCrop.w, sandCrop.h, dx, dy, cellSize, cellSize);
        }

        if (cell.terrain === 'stone_tile_01') {
          const stoneCrop = TILESET_CROPS['stone_tile_01'];
          bgCtx.drawImage(tilesetImg, stoneCrop.x, stoneCrop.y, stoneCrop.w, stoneCrop.h, dx, dy, cellSize, cellSize);
        }
      }
    }

    // ── LAYER 2: Water Bodies & Rotated Diagonal Corner Transitions ──
    for (let y = 0; y < data.height; y++) {
      for (let x = 0; x < data.width; x++) {
        const cell = data.grid[y][x];
        if (!cell.isWater && !cell.terrain.startsWith('water_tile_') && cell.terrain !== 'shore_transition_01') continue;

        const dx = x * cellSize;
        const dy = y * cellSize;

        if (cell.terrain === 'shore_transition_01') {
          const shoreCrop = TILESET_CROPS['shore_transition_01'];
          const rot = cell.rotation || 0;

          bgCtx.save();
          bgCtx.translate(dx + cellSize / 2, dy + cellSize / 2);
          bgCtx.rotate(rot);
          bgCtx.drawImage(
            tilesetImg,
            shoreCrop.x, shoreCrop.y, shoreCrop.w, shoreCrop.h,
            -cellSize / 2, -cellSize / 2, cellSize, cellSize
          );
          bgCtx.restore();
        } else {
          const waterCrop = TILESET_CROPS['water_tile_01'];
          bgCtx.drawImage(tilesetImg, waterCrop.x, waterCrop.y, waterCrop.w, waterCrop.h, dx, dy, cellSize, cellSize);
        }
      }
    }

    // ── LAYER 3: Road & Paths ───────────────────────────────────────
    for (let y = 0; y < data.height; y++) {
      for (let x = 0; x < data.width; x++) {
        const cell = data.grid[y][x];
        if (!cell.isRoad || cell.isWater) continue;

        const dx = x * cellSize;
        const dy = y * cellSize;

        const pathCropKey =
          cell.terrain in TILESET_CROPS && cell.terrain.startsWith('path_tile_')
            ? cell.terrain
            : 'path_tile_01';
        const pathCrop = TILESET_CROPS[pathCropKey] || TILESET_CROPS['path_tile_01'];

        bgCtx.drawImage(tilesetImg, pathCrop.x, pathCrop.y, pathCrop.w, pathCrop.h, dx, dy, cellSize, cellSize);
      }
    }

    // ── LAYER 3.5: Wooden Bridges & Piers directly over water (3D Stilts & Drop Shadow) ──
    for (let y = 0; y < data.height; y++) {
      for (let x = 0; x < data.width; x++) {
        const cell = data.grid[y][x];
        if (!cell.isBridge && cell.terrain !== 'bridge_wood') continue;

        const dx = x * cellSize;
        const dy = y * cellSize;

        // 1. Water has already been drawn underneath in Layer 2!

        const isB = (gx: number, gy: number) => {
          if (gx < 0 || gx >= data.width || gy < 0 || gy >= data.height) return false;
          const c = data.grid[gy][gx];
          return c.isBridge || c.terrain === 'bridge_wood';
        };

        const hasBN = isB(x, y - 1);
        const hasBS = isB(x, y + 1);
        const hasBW = isB(x - 1, y);
        const hasBE = isB(x + 1, y);

        // 2. Soft Drop Shadows on water directly under and extending onto adjacent water
        bgCtx.fillStyle = 'rgba(3, 14, 26, 0.42)';
        bgCtx.fillRect(dx, dy, cellSize, cellSize);
        if (!hasBE) {
          bgCtx.fillRect(dx + cellSize, dy + 3, 7, cellSize + 3);
        }
        if (!hasBS) {
          bgCtx.fillRect(dx + 3, dy + cellSize - 1, cellSize + 3, 7);
        }
        if (!hasBE && !hasBS) {
          bgCtx.fillRect(dx + cellSize, dy + cellSize, 7, 7);
        }

        // 3. Elevated Wooden Plank Deck (elevated 3px up)
        const deckOffsetY = -3;
        const isHorizontalSpan = (hasBW || hasBE) && !hasBN && !hasBS;
        const bridgeCrop = isHorizontalSpan
          ? TILESET_CROPS['bridge_wood_v']
          : TILESET_CROPS['bridge_wood_h'];

        if (bridgeCrop) {
          bgCtx.drawImage(
            tilesetImg,
            bridgeCrop.x, bridgeCrop.y, bridgeCrop.w, bridgeCrop.h,
            dx, dy + deckOffsetY, cellSize, cellSize
          );
        }

        // 4. 3D Front Timber Fascia Rim along south edge
        if (!hasBS) {
          const fy = dy + cellSize + deckOffsetY;
          bgCtx.fillStyle = '#451a03';
          bgCtx.fillRect(dx, fy, cellSize, 4);
          bgCtx.fillStyle = '#b45309';
          bgCtx.fillRect(dx, fy, cellSize, 1);
          bgCtx.fillStyle = '#1e0e02';
          bgCtx.fillRect(dx, fy + 3, cellSize, 1);
        }

        // 5. Timber curb rails along exposed sides
        if (!hasBW) {
          bgCtx.fillStyle = '#78350f';
          bgCtx.fillRect(dx, dy + deckOffsetY, 2, cellSize);
          bgCtx.fillStyle = '#b45309';
          bgCtx.fillRect(dx + 1, dy + deckOffsetY, 1, cellSize);
        }
        if (!hasBE) {
          bgCtx.fillStyle = '#78350f';
          bgCtx.fillRect(dx + cellSize - 2, dy + deckOffsetY, 2, cellSize);
          bgCtx.fillStyle = '#b45309';
          bgCtx.fillRect(dx + cellSize - 2, dy + deckOffsetY, 1, cellSize);
        }
        if (!hasBN) {
          bgCtx.fillStyle = '#78350f';
          bgCtx.fillRect(dx, dy + deckOffsetY, cellSize, 2);
          bgCtx.fillStyle = '#b45309';
          bgCtx.fillRect(dx, dy + deckOffsetY, cellSize, 1);
        }

        // 6. Wooden Stilts / Pilings dipping into water (drawn ON TOP of deck rim, extending down into water)
        const stiltW = Math.max(3, Math.round(cellSize * 0.18));
        const stiltH = Math.max(8, Math.round(cellSize * 0.42));

        const drawStilt = (px: number, py: number) => {
          // Shadow under post on water
          bgCtx.fillStyle = 'rgba(2, 10, 20, 0.55)';
          bgCtx.fillRect(px + 2, py + 2, stiltW + 3, stiltH + 3);
          // Timber post body
          bgCtx.fillStyle = '#2d1204';
          bgCtx.fillRect(px, py, stiltW, stiltH);
          bgCtx.fillStyle = '#78350f';
          bgCtx.fillRect(px + 1, py, Math.max(1, stiltW - 2), stiltH);
          bgCtx.fillStyle = '#c86414';
          bgCtx.fillRect(px + 1, py, 1, Math.max(1, stiltH - 2));
          // Submerged waterline ripple ring
          bgCtx.fillStyle = 'rgba(186, 230, 253, 0.85)';
          bgCtx.fillRect(px - 2, py + stiltH - 2, stiltW + 4, 1.5);
          bgCtx.fillStyle = 'rgba(2, 44, 34, 0.45)';
          bgCtx.fillRect(px - 1, py + stiltH, stiltW + 2, 1);
        };

        // South edge stilts
        if (!hasBS) {
          if (!hasBW) {
            drawStilt(dx + 2, dy + cellSize - 2);
          }
          if (!hasBE) {
            drawStilt(dx + cellSize - stiltW - 2, dy + cellSize - 2);
          }
          if (hasBW && hasBE) {
            drawStilt(dx + Math.round(cellSize * 0.5 - stiltW / 2), dy + cellSize - 2);
          }
        }
        // Interval side pilings along West and East edges
        if ((Math.abs(x) + Math.abs(y)) % 2 === 1) {
          if (!hasBW) {
            drawStilt(dx - 3, dy + Math.round(cellSize * 0.25));
          }
          if (!hasBE) {
            drawStilt(dx + cellSize - 1, dy + Math.round(cellSize * 0.25));
          }
        }
      }
    }

    // ── LAYER 4: Farmland Tilled Soil Ground ───────────────────────
    // Warm dirt base + circular/octagonal tilled soil mound (soil_04) per farm cell
    for (const farm of data.farms) {
      const cells = farm.cells.length > 0
        ? farm.cells
        : (() => {
            // Fallback: scan grid for isFarm cells in this farm's bounding box
            const fallback: { x: number; y: number }[] = [];
            for (let dy = 0; dy < farm.h; dy++) {
              for (let dx = 0; dx < farm.w; dx++) {
                const gx = farm.x + dx;
                const gy = farm.y + dy;
                if (gy >= 0 && gy < data.height && gx >= 0 && gx < data.width) {
                  if (data.grid[gy][gx].isFarm) fallback.push({ x: gx, y: gy });
                }
              }
            }
            return fallback;
          })();

      for (const c of cells) {
        const dx = c.x * cellSize;
        const dy = c.y * cellSize;

        // 1. Warm dirt base
        const dirtCrop = TILESET_CROPS['dirt_tile_01'] || { x: 16, y: 112, w: 16, h: 16 };
        bgCtx.drawImage(
          tilesetImg,
          dirtCrop.x, dirtCrop.y, dirtCrop.w, dirtCrop.h,
          dx, dy, cellSize, cellSize
        );

        // 2. Circular tilled soil mound (soil_04)
        const soilCrop = getAtlasRect('/assets/crops/soil_04.png') || getAtlasRect('crop_soil_04') || { x: 3087, y: 3220, w: 16, h: 12 };
        const soilW = cellSize;
        const soilH = Math.round(cellSize * (12 / 16));
        const soilY = dy + Math.round(cellSize * (3 / 16));
        bgCtx.drawImage(
          tilesetImg,
          soilCrop.x, soilCrop.y, soilCrop.w, soilCrop.h,
          dx, soilY, soilW, soilH
        );
      }
    }

    // ── LAYER 5: Ground Scatter & Natural Decorations ──────────────
    for (const deco of data.decorations) {
      const dx = deco.x * cellSize;
      const dy = deco.y * cellSize;

      if (deco.id in TILESET_CROPS) {
        const crop = TILESET_CROPS[deco.id];
        bgCtx.drawImage(tilesetImg, crop.x, crop.y, crop.w, crop.h, dx, dy, cellSize, cellSize);
      } else if (deco.id in SPRITE_DEFS) {
        const def = SPRITE_DEFS[deco.id];
        const rect = getAtlasRect(def.path) || getAtlasRect(deco.id);
        if (rect) {
          const isLyingSmall = deco.id === 'acorn_deco_01' || deco.id === 'truffle_deco_01' || deco.id.includes('berry');
          const targetDim = isLyingSmall ? cellSize * 0.45 : cellSize * 0.85;
          const scale = targetDim / Math.max(rect.w, rect.h);
          const dw = rect.w * scale;
          const dh = rect.h * scale;
          const sx = dx + (cellSize - dw) / 2;
          const sy = dy + (cellSize - dh) / 2;
          bgCtx.drawImage(tilesetImg, rect.x, rect.y, rect.w, rect.h, sx, sy, dw, dh);
        }
      }
    }
  }

  // Define render frame callback
  const renderFrame = (
    targetCanvas: HTMLCanvasElement,
    lifeforms?: DynamicLifeforms,
    lifeformRenderer?: LifeformRenderer,
    frameOptions: RenderOptions = {}
  ): void => {
    const showGrid = frameOptions.showGrid ?? options.showGrid ?? false;
    const showClearance = frameOptions.showClearance ?? options.showClearance ?? false;
    const showFootprints = frameOptions.showFootprints ?? options.showFootprints ?? false;

    if (targetCanvas.width !== bgCanvas.width) targetCanvas.width = bgCanvas.width;
    if (targetCanvas.height !== bgCanvas.height) targetCanvas.height = bgCanvas.height;

    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return;

    ctx.imageSmoothingEnabled = false;

    // Blit pre-rendered background
    ctx.drawImage(bgCanvas, 0, 0);

    // ── LAYER 6: Y-Sorted Structures & Lifeforms ──────────────────
    interface DrawableEntity {
      ySort: number;
      draw: () => void;
    }

    const entities: DrawableEntity[] = [];

    // Farm Crops (Sown on top of tilled soil, Y-sorted so character/animals walking behind hide behind them)
    for (const farm of data.farms) {
      for (const c of farm.cells) {
        entities.push({
          ySort: c.y + 0.999, // Rooted in tilled soil cell (occludes entities walking behind or through furrow)
          draw: () => {
            if (!c.cropId) return; // Do not draw if no crop is planted
            const path = getCropPath(c.cropId);
            const rect = getAtlasRect(c.cropId) || (path ? getAtlasRect(path) : null) || getAtlasRect('crop_carrot_04');
            if (rect) {
              const scale = (cellSize / 16) * 1.15;
              const cw = Math.round(rect.w * scale);
              const ch = Math.round(rect.h * scale);
              const cx = Math.round(c.x * cellSize + (cellSize - cw) / 2);
              const cy = Math.round((c.y + 0.90) * cellSize - ch);
              ctx.drawImage(tilesetImg, rect.x, rect.y, rect.w, rect.h, cx, cy, cw, ch);
            }
          },
        });
      }
    }

    // Farm Objects & Continuous Fences
    if (data.farmObjects) {
      for (const obj of data.farmObjects) {
        entities.push({
          ySort: obj.y + 1,
          draw: () => {
            if (obj.id in TILESET_CROPS) {
              const crop = TILESET_CROPS[obj.id];
              ctx.drawImage(
                tilesetImg,
                crop.x, crop.y, crop.w, crop.h,
                obj.x * cellSize, obj.y * cellSize, cellSize, cellSize
              );
            } else if (obj.id in SPRITE_DEFS) {
              const def = SPRITE_DEFS[obj.id];
              const rect = getAtlasRect(def.path) || getAtlasRect(obj.id);
              if (rect) {
                const scale = cellSize / Math.max(rect.w, rect.h);
                const dw = rect.w * scale;
                const dh = rect.h * scale;
                const ddx = obj.x * cellSize + (cellSize - dw) / 2;
                const ddy = (obj.y + 1) * cellSize - dh;
                ctx.drawImage(tilesetImg, rect.x, rect.y, rect.w, rect.h, ddx, ddy, dw, dh);
              }
            }
          },
        });
      }
    }

    // Wells
    for (const well of data.wells) {
      entities.push({
        ySort: well.y + 1,
        draw: () => {
          const def = SPRITE_DEFS[well.id];
          const rect = getAtlasRect(def?.path || well.id) || getAtlasRect('farm_well');
          if (rect) {
            const scale = cellSize / Math.max(rect.w, rect.h);
            const dw = rect.w * scale;
            const dh = rect.h * scale;
            const dx = well.x * cellSize + (cellSize - dw) / 2;
            const dy = (well.y + 1) * cellSize - dh;
            ctx.drawImage(tilesetImg, rect.x, rect.y, rect.w, rect.h, dx, dy, dw, dh);
          }
        },
      });
    }

    // Trees
    for (const tree of data.trees) {
      entities.push({
        ySort: tree.y + 2,
        draw: () => {
          const crop = TREE_BUSH_CROPS[tree.id] || TREE_BUSH_CROPS['tree_01'];
          if (treeBushImg && treeBushImg.width > 0) {
            const targetW = cellSize * 3;
            const aspect = crop.h / crop.w;
            const targetH = targetW * aspect;
            const dx = tree.x * cellSize - (targetW - cellSize * 2) / 2;
            const dy = (tree.y + 2) * cellSize - targetH;
            ctx.drawImage(treeBushImg, crop.x, crop.y, crop.w, crop.h, dx, dy, targetW, targetH);
          }
        },
      });
    }

    // Bushes
    if (data.bushes) {
      for (const bush of data.bushes) {
        entities.push({
          ySort: bush.y + 1,
          draw: () => {
            const crop = TREE_BUSH_CROPS[bush.id] || TREE_BUSH_CROPS['bush_01'];
            if (treeBushImg && treeBushImg.width > 0) {
              const bushW = cellSize;
              const aspect = crop.h / crop.w;
              const bushH = bushW * aspect;
              const dx = bush.x * cellSize + (cellSize - bushW) / 2;
              const dy = (bush.y + 1) * cellSize - bushH;
              ctx.drawImage(treeBushImg, crop.x, crop.y, crop.w, crop.h, dx, dy, bushW, bushH);
            }
          },
        });
      }
    }

    // Houses
    for (const house of data.houses) {
      entities.push({
        ySort: house.y + house.footprintH,
        draw: () => {
          if (house.metadata?.detailedHouse) {
            detailedHouseRenderer.renderHouse(
              ctx,
              tilesetImg,
              house.metadata.detailedHouse,
              house.x,
              house.y,
              { cellSize, showLights: true }
            );
          } else {
            const crop = HOUSE_CROPS[house.id];
            if (crop && housesImg.width > 0) {
              const [cx, cy, cw, ch] = crop;
              const footprintPixelW = house.footprintW * cellSize;
              const footprintPixelH = house.footprintH * cellSize;
              const scale = Math.min((footprintPixelW * 1.15) / cw, (footprintPixelH * 1.35) / ch);
              const dw = cw * scale;
              const dh = ch * scale;
              const dx = house.x * cellSize + (footprintPixelW - dw) / 2;
              const dy = (house.y + house.footprintH) * cellSize - dh + 4;

              ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
              ctx.beginPath();
              ctx.ellipse(dx + dw / 2, (house.y + house.footprintH) * cellSize - 2, dw * 0.46, 8, 0, 0, Math.PI * 2);
              ctx.fill();

              ctx.drawImage(housesImg, cx, cy, cw, ch, dx, dy, dw, dh);
            }
          }
        },
      });
    }

    // Dynamic Lifeforms (Animals, Villagers, Player)
    let targetedAnimal: Animal | null = null;
    if (lifeforms && lifeformRenderer) {
      // if (lifeforms.player) {
      //   targetedAnimal = lifeforms.player.findNearbyInteractable(lifeforms.animals as Animal[], 2.0);
      // }

      // Animals
      for (const animal of lifeforms.animals) {
        if (!animal.isActive) continue;
        entities.push({
          ySort: animal.position.y,
          draw: () => {
            lifeformRenderer.renderEntity(ctx, animal, cellSize, animal === targetedAnimal);
          },
        });
      }

      // NPCs
      for (const npc of lifeforms.npcs) {
        if (!npc.isActive) continue;
        entities.push({
          ySort: npc.position.y,
          draw: () => {
            lifeformRenderer.renderEntity(ctx, npc, cellSize);
          },
        });
      }

      // Player removed from generator view
      // if (lifeforms?.player && lifeforms.player.isActive) {
      //   const player = lifeforms.player;
      //   entities.push({
      //     ySort: player.position.y,
      //     draw: () => {
      //       lifeformRenderer.renderEntity(ctx, player, cellSize);
      //     },
      //   });
      // }
    }

    // Sort and draw entities back-to-front
    entities.sort((a, b) => a.ySort - b.ySort);
    for (const ent of entities) {
      ent.draw();
    }

    // Dynamic particles & HUD prompt overlays
    if (lifeforms && lifeformRenderer) {
      lifeformRenderer.renderParticles(ctx, lifeforms.particles, cellSize);
      if (targetedAnimal) {
        lifeformRenderer.renderInteractionPrompt(ctx, targetedAnimal, cellSize);
      }
    }

    // ── LAYER 7: Debug Overlays ────────────────────────────────────
    if (showClearance) {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
      ctx.lineWidth = 1;
      for (let y = 0; y < data.height; y++) {
        for (let x = 0; x < data.width; x++) {
          if (data.grid[y][x].isRoadReserved && !data.grid[y][x].isRoad) {
            ctx.strokeRect(x * cellSize + 0.5, y * cellSize + 0.5, cellSize - 1, cellSize - 1);
          }
        }
      }
    }

    if (showGrid) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= data.width; x++) {
        ctx.beginPath();
        ctx.moveTo(x * cellSize, 0);
        ctx.lineTo(x * cellSize, data.height * cellSize);
        ctx.stroke();
      }
      for (let y = 0; y <= data.height; y++) {
        ctx.beginPath();
        ctx.moveTo(0, y * cellSize);
        ctx.lineTo(data.width * cellSize, y * cellSize);
        ctx.stroke();
      }
    }

    if (showFootprints) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      for (const h of data.houses) {
        ctx.strokeRect(
          h.x * cellSize + 1,
          h.y * cellSize + 1,
          h.footprintW * cellSize - 2,
          h.footprintH * cellSize - 2
        );
      }

      ctx.strokeStyle = '#10b981';
      for (const f of data.farms) {
        ctx.strokeRect(
          f.x * cellSize + 1,
          f.y * cellSize + 1,
          f.w * cellSize - 2,
          f.h * cellSize - 2
        );
      }
    }
  };

  return {
    data,
    cellSize,
    backgroundCanvas: bgCanvas,
    renderFrame,
  };
}

export async function renderSettlement(
  canvas: HTMLCanvasElement,
  data: SettlementData,
  options: RenderOptions = {}
): Promise<void> {
  const scene = await prepareSettlementScene(data, options);
  scene.renderFrame(canvas, undefined, undefined, options);
}

