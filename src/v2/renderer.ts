import { AssetManagerV2 } from "./assets";
import { BLOCK_DEFS } from "./blocks";
import { BlockType, DebugViewOptions, PropRecord, TerrainCell } from "./types";
import { WorldV2 } from "./world";

export const TILE_SIZE = 32;
export const HEIGHT_STEP = 28;

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface HoverState {
  tileX: number;
  tileY: number;
  targetZ: number;
  canPlace: boolean;
  reason?: string;
}

export class RendererV2 {
  private ctx: CanvasRenderingContext2D;
  private assets: AssetManagerV2;

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    this.ctx = ctx;
    this.assets = AssetManagerV2.get();
    ctx.imageSmoothingEnabled = false;
  }

  screenToWorldTile(
    screenX: number,
    screenY: number,
    cam: CameraState,
    world: WorldV2,
  ): { tileX: number; tileY: number } {
    const wx = (screenX - this.canvas.width / 2) / cam.zoom + cam.x;
    const wy = (screenY - this.canvas.height / 2) / cam.zoom + cam.y;
    const tx = Math.floor(wx / TILE_SIZE);
    const approxTy = Math.floor(wy / TILE_SIZE);

    // 2.5D Elevation Raycast: Check candidate rows from front (south) to back (north)
    // A tile at row cy with height Z appears visually at y*T - Z*S (shifted upward).
    // Test rows starting from approxTy + 8 down to approxTy - 1.
    for (let cy = approxTy + 8; cy >= approxTy - 1; cy--) {
      const cell = world.getTerrainCell(tx, cy);
      if (!cell) continue;

      const effZ = cell.waterLevel > 0 ? cell.waterLevel : cell.height;
      const topY = cy * TILE_SIZE - effZ * HEIGHT_STEP;
      const botTopFaceY = topY + TILE_SIZE;

      // Check exposed vertical south cliff
      const sCell = world.getTerrainCell(tx, cy + 1);
      const sZ = sCell
        ? sCell.waterLevel > 0
          ? sCell.waterLevel
          : sCell.height
        : effZ;
      const diffS = Math.max(0, effZ - sZ);
      const cliffBotY = botTopFaceY + diffS * HEIGHT_STEP;

      if (wy >= topY && wy < cliffBotY) {
        return { tileX: tx, tileY: cy };
      }
    }

    return {
      tileX: tx,
      tileY: approxTy,
    };
  }

  render(
    world: WorldV2,
    cam: CameraState,
    hover: HoverState | null,
    selectedBlock: BlockType,
    debug: DebugViewOptions,
    timeMs: number,
  ): void {
    const { ctx, canvas } = this;
    ctx.imageSmoothingEnabled = false;

    // Atmospheric deep background
    ctx.fillStyle = debug.showUnderground ? "#040608" : "#0b131e";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    const halfW = canvas.width / 2 / cam.zoom;
    const halfH = canvas.height / 2 / cam.zoom;
    const minX = Math.floor((cam.x - halfW) / TILE_SIZE) - 2;
    const maxX = Math.ceil((cam.x + halfW) / TILE_SIZE) + 2;
    const minY = Math.floor((cam.y - halfH) / TILE_SIZE) - 4;
    const maxY = Math.ceil((cam.y + halfH) / TILE_SIZE) + 8; // Extra padding for high elevation tiles

    // Index props by anchor row Y for proper front-to-back depth sorting
    const propsByRow = new Map<number, PropRecord[]>();
    if (!debug.showUnderground) {
      for (const prop of world.props.values()) {
        if (
          prop.x >= minX - 2 &&
          prop.x <= maxX + 2 &&
          prop.y >= minY - 2 &&
          prop.y <= maxY + 2
        ) {
          let list = propsByRow.get(prop.y);
          if (!list) {
            list = [];
            propsByRow.set(prop.y, list);
          }
          list.push(prop);
        }
      }
      for (const list of propsByRow.values()) {
        list.sort((a, b) => a.x - b.x);
      }
    }

    // ==============================================================
    // PASS 1: 2.5D ROW-BY-ROW TERRAIN ELEVATION & EXPOSED SIDE FACES
    // ==============================================================
    ctx.save();
    if (debug.showUnderground) {
      ctx.globalAlpha = 0.22;
    }

    for (let y = minY; y <= maxY; y++) {
      // 1. Terrain Top Faces and Exposed Vertical Side Faces for Row y
      for (let x = minX; x <= maxX; x++) {
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;

        const curZ = cell.height;
        const effCurZ = cell.waterLevel > 0 ? cell.waterLevel : curZ;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE - effCurZ * HEIGHT_STEP;

        // A. Top Face (Water, Path, Bridge, Pier, Farmland, Sand, Stone, Grass)
        if (cell.waterLevel > 0) {
          this.drawWaterTile(px, py, x, y, cell, world, timeMs);
          const hasBridge =
            world.blockMap.getBlock(x, y, 2)?.type === "bridge" ||
            world.blockMap.getBlock(x, y, cell.waterLevel)?.type === "bridge" ||
            world.blockMap.getBlock(x, y, curZ)?.type === "bridge";
          if (hasBridge) {
            this.drawBridgeTile(px, py, x, y, world);
          }
        } else {
          const topBlock = world.blockMap.getBlock(x, y, curZ - 1);
          const blockType = topBlock ? topBlock.type : cell.surfaceMaterial;

          if (blockType === "dirt_path") {
            this.drawNaturalGround(px, py, x, y, cell, "grass");
            this.drawAutotiledDirtPath(px, py, x, y, world);
          } else if (blockType === "bridge") {
            this.drawBridgeTile(px, py, x, y, world);
          } else if (blockType === "pier") {
            this.drawSpriteOrFallback("pier_wood", px, py, "#854d0e");
          } else if (
            blockType === "tilled_soil" ||
            blockType === "wheat_crop"
          ) {
            this.drawFarmlandSoil(px, py, x, y, blockType === "wheat_crop");
          } else if (blockType === "sand") {
            this.drawNaturalGround(px, py, x, y, cell, blockType);
            this.drawBiomeTransitionEdges(px, py, x, y, cell, world);
          } else if (blockType === "stone") {
            this.drawNaturalGround(px, py, x, y, cell, blockType);
            this.drawBiomeTransitionEdges(px, py, x, y, cell, world);
          } else if (blockType === "dirt") {
            this.drawSpriteOrFallback("dirt_block_tile", px, py, "#784826");
          } else if (blockType === "mud") {
            this.drawNaturalGround(px, py, x, y, cell, blockType);
            this.drawBiomeTransitionEdges(px, py, x, y, cell, world);
          } else if (blockType === "snow") {
            this.drawSeamlessSlice("top_snow", x, y, px, py, "#e2e8f0");
          } else if (blockType === "water_bed") {
            this.drawSpriteOrFallback("water_tile_01", px, py, "#1e40af");
          } else if (blockType === "cobble_road") {
            this.drawSeamlessSlice(
              "top_stone_mountain",
              x,
              y,
              px,
              py,
              "#94a3b8",
            );
          } else if (blockType === "wood_floor") {
            this.drawSpriteOrFallback("wood_floor_tile", px, py, "#b4783e");
          } else if (blockType === "stone_floor") {
            this.drawSeamlessSlice(
              "top_stone_mountain",
              x,
              y,
              px,
              py,
              "#cbd5e1",
            );
          } else if (
            blockType === "wood_wall" ||
            blockType === "stone_wall" ||
            blockType === "plaster_wall" ||
            blockType === "brick_wall" ||
            blockType === "window_wall" ||
            blockType === "door_closed" ||
            blockType === "door_open"
          ) {
            this.drawConnectedWall(px, py, x, y, curZ - 1, blockType, world);
          } else if (blockType === "roof_tile") {
            this.drawSpriteOrFallback("roof_terracotta", px, py, "#b91c1c");
          } else if (blockType === "fence") {
            this.drawNaturalGround(px, py, x, y, cell, "grass");
            this.drawConnectedFence(px, py, x, y, curZ - 1, world);
          } else if (blockType === "carpet") {
            this.drawConnectedCarpet(px, py, x, y, curZ - 1, world);
          } else if (
            blockType === "bed" ||
            blockType === "table" ||
            blockType === "chair" ||
            blockType === "bookshelf" ||
            blockType === "chest" ||
            blockType === "workbench" ||
            blockType === "potted_plant" ||
            blockType === "lantern"
          ) {
            const under = world.blockMap.getBlock(x, y, curZ - 2);
            if (under?.type === "stone_floor") {
              this.drawSpriteOrFallback("stone_floor_tile", px, py, "#cbd5e1");
            } else if (under?.type === "wood_floor") {
              this.drawSpriteOrFallback("wood_floor_tile", px, py, "#b4783e");
            } else {
              this.drawNaturalGround(px, py, x, y, cell, "grass");
            }
            const spriteMap: Record<string, string> = {
              bed: "interior_bed",
              table: "interior_table",
              chair: "interior_chair",
              bookshelf: "interior_bookshelf",
              chest: "interior_chest",
              workbench: "interior_workbench",
              potted_plant: "interior_plant",
              lantern: "interior_lantern",
            };
            this.drawSpriteOrFallback(spriteMap[blockType], px, py, "#854d0e");
          } else if (blockType === "magic_grass") {
            this.drawNaturalGround(px, py, x, y, cell, blockType);
            this.drawBiomeTransitionEdges(px, py, x, y, cell, world);
          } else if (
            blockType === "ore_coal" ||
            blockType === "ore_iron" ||
            blockType === "ore_gold"
          ) {
            this.drawSpriteOrFallback(blockType, px, py, "#475569");
          } else {
            this.drawNaturalGround(px, py, x, y, cell, blockType);
            this.drawBiomeTransitionEdges(px, py, x, y, cell, world);
          }
        }

        // Skip side faces in underground debug mode
        if (debug.showUnderground) continue;

        // B. Exposed Vertical East Side Face (if east neighbor is lower)
        const eCell = world.getTerrainCell(x + 1, y);
        const eZ = eCell
          ? eCell.waterLevel > 0
            ? eCell.waterLevel
            : eCell.height
          : effCurZ;
        if (effCurZ > eZ) {
          this.drawEastSideFace(px, py, x, y, effCurZ, eZ, cell, eCell, world);
        }

        // C. Exposed Vertical West Side Face (sunlit left highlight edge)
        const wCell = world.getTerrainCell(x - 1, y);
        const wZ = wCell
          ? wCell.waterLevel > 0
            ? wCell.waterLevel
            : wCell.height
          : effCurZ;
        if (effCurZ > wZ) {
          this.drawWestSideFace(px, py, x, y, effCurZ, wZ, cell, wCell, world);
        }

        // D. Exposed Vertical South Side Face (connecting down to south neighbor)
        const sCell = world.getTerrainCell(x, y + 1);
        const sZ = sCell
          ? sCell.waterLevel > 0
            ? sCell.waterLevel
            : sCell.height
          : effCurZ;
        if (effCurZ > sZ) {
          const diffS = effCurZ - sZ;
          this.drawSouthSideFace(
            px,
            py,
            x,
            y,
            diffS,
            effCurZ,
            sZ,
            cell,
            sCell,
            world,
            timeMs,
          );
        }
      }

      // 2. Props Anchored on Row y (Depth-Sorted with Terrain)
      if (!debug.showUnderground) {
        const rowProps = propsByRow.get(y);
        if (rowProps) {
          for (const prop of rowProps) {
            this.drawProp(prop);
          }
        }
      }
    }
    ctx.restore();

    // ==========================================
    // PASS 2: UNDERGROUND MODE (3D CAVES & ORES)
    // ==========================================
    if (debug.showUnderground) {
      this.drawUndergroundView(minX, maxX, minY, maxY, world);
    }

    // ==========================================
    // PASS 3: DEBUG OVERLAYS
    // ==========================================
    if (debug.showGrid) this.drawDebugGrid(minX, maxX, minY, maxY, world);
    if (debug.showChunkBorders)
      this.drawDebugChunkBorders(minX, maxX, minY, maxY);
    if (debug.showHeightmap)
      this.drawDebugHeightmap(minX, maxX, minY, maxY, world);
    if (debug.showBiomes) this.drawDebugBiomes(minX, maxX, minY, maxY, world);
    if (debug.showHydrology)
      this.drawDebugHydrology(minX, maxX, minY, maxY, world);
    if (debug.showCollision)
      this.drawDebugCollision(minX, maxX, minY, maxY, world);

    // ==========================================
    // PASS 4: HOVER / PLACEMENT PREVIEW
    // ==========================================
    if (hover) {
      this.drawPlacementPreview(hover, selectedBlock);
    }

    ctx.restore();
  }

  // ----------------------------------------------------
  // WATER & RIVER AUTOTILING
  // ----------------------------------------------------
  private drawWaterTile(
    px: number,
    py: number,
    x: number,
    y: number,
    cell: TerrainCell,
    world: WorldV2,
    timeMs: number,
  ): void {
    const { ctx } = this;
    const wave = Math.sin(timeMs * 0.003 + x * 0.7 + y * 0.5) * 0.08;

    // A. Mystic Purple Pool in Crystal Grove
    if (cell.waterType === "magic_pool") {
      const pGrad = ctx.createLinearGradient(px, py, px, py + TILE_SIZE);
      pGrad.addColorStop(0, "#2e1065");
      pGrad.addColorStop(1, "#3b0764");
      ctx.fillStyle = pGrad;
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      // Glowing surface shimmer
      const pShimmer = (timeMs * 0.03 + x * 7 + y * 11) % TILE_SIZE;
      ctx.fillStyle = `rgba(192, 132, 252, ${0.45 + wave})`;
      ctx.fillRect(px + 2, py + pShimmer * 0.8, TILE_SIZE - 4, 2.5);

      // Scalloped glowing magical shoreline
      const isLand = (c: TerrainCell | null) => !c || c.waterLevel === 0;
      const n = world.getTerrainCell(x, y - 1);
      const s = world.getTerrainCell(x, y + 1);
      const w = world.getTerrainCell(x - 1, y);
      const e = world.getTerrainCell(x + 1, y);

      if (isLand(n) || isLand(s) || isLand(w) || isLand(e)) {
        ctx.strokeStyle = "#e9d5ff";
        ctx.lineWidth = 1.5;
        if (isLand(n)) {
          ctx.beginPath();
          for (let bx = 0; bx < TILE_SIZE; bx += 8)
            ctx.arc(px + bx + 4, py, 4, 0, Math.PI);
          ctx.stroke();
        }
        if (isLand(s)) {
          ctx.beginPath();
          for (let bx = 0; bx < TILE_SIZE; bx += 8)
            ctx.arc(px + bx + 4, py + TILE_SIZE, 4, Math.PI, 0);
          ctx.stroke();
        }
        if (isLand(w)) {
          ctx.beginPath();
          for (let by = 0; by < TILE_SIZE; by += 8)
            ctx.arc(px, py + by + 4, 4, -Math.PI / 2, Math.PI / 2);
          ctx.stroke();
        }
        if (isLand(e)) {
          ctx.beginPath();
          for (let by = 0; by < TILE_SIZE; by += 8)
            ctx.arc(px + TILE_SIZE, py + by + 4, 4, Math.PI / 2, Math.PI * 1.5);
          ctx.stroke();
        }
      }
      return;
    }

    // B. Waterfall (Cascading Torrent pouring over Cliff)
    if (cell.waterType === "waterfall") {
      ctx.fillStyle = "#1d4ed8";
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      // Cascading vertical blue and white torrents
      ctx.fillStyle = "#60a5fa";
      ctx.fillRect(px + 4, py, 6, TILE_SIZE);
      ctx.fillRect(px + 14, py, 8, TILE_SIZE);
      ctx.fillRect(px + 24, py, 4, TILE_SIZE);

      // Rapidly animated white froth ribbons
      const froth1 = (timeMs * 0.12 + x * 11) % TILE_SIZE;
      const froth2 = (timeMs * 0.15 + x * 19) % TILE_SIZE;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(px + 6, py + froth1, 4, 6);
      ctx.fillRect(px + 16, py + froth2, 5, 8);

      // Foaming plunge splash at bottom of waterfall
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      ctx.fillRect(px + 2, py + TILE_SIZE - 6, TILE_SIZE - 4, 6);
      return;
    }

    // C. Natural River, Pond & Ocean with Seamless Shallow-to-Deep Depth
    const n = world.getTerrainCell(x, y - 1);
    const s = world.getTerrainCell(x, y + 1);
    const w = world.getTerrainCell(x - 1, y);
    const e = world.getTerrainCell(x + 1, y);
    const nw = world.getTerrainCell(x - 1, y - 1);
    const ne = world.getTerrainCell(x + 1, y - 1);
    const sw = world.getTerrainCell(x - 1, y + 1);
    const se = world.getTerrainCell(x + 1, y + 1);

    const isLand = (c: TerrainCell | null) => !c || c.waterLevel === 0;
    const nearLand1 =
      isLand(n) ||
      isLand(s) ||
      isLand(w) ||
      isLand(e) ||
      isLand(nw) ||
      isLand(ne) ||
      isLand(sw) ||
      isLand(se);

    // Check 2-tile ring for smooth shallow -> mid -> deep water transition
    let nearLand2 = nearLand1;
    if (!nearLand2) {
      const n2 = world.getTerrainCell(x, y - 2);
      const s2 = world.getTerrainCell(x, y + 2);
      const w2 = world.getTerrainCell(x - 2, y);
      const e2 = world.getTerrainCell(x + 2, y);
      nearLand2 = isLand(n2) || isLand(s2) || isLand(w2) || isLand(e2);
    }

    // Flat seamless water color per depth tier (NO per-tile vertical gradient banding)
    if (nearLand1 || cell.waterType === "pond" || cell.waterType === "stream") {
      ctx.fillStyle = "#2d93e8";
    } else if (nearLand2) {
      ctx.fillStyle = "#2074cf";
    } else {
      ctx.fillStyle = "#1758b8";
    }
    ctx.fillRect(px - 0.5, py - 0.5, TILE_SIZE + 1, TILE_SIZE + 1);

    // World-continuous subtle water shimmer (never aligns to tile grid)
    const shimmerPhase = Math.sin(x * 0.45 + y * 0.25 + timeMs * 0.0025);
    if (shimmerPhase > 0.35) {
      const sx = px + ((Math.abs(Math.sin(x * 12.9 + y * 7.1)) * 18) | 0);
      const sy = py + ((Math.abs(Math.cos(x * 5.3 + y * 19.7)) * 20) | 0);
      ctx.fillStyle = `rgba(186, 230, 253, ${(0.22 + wave * 0.4).toFixed(2)})`;
      ctx.fillRect(sx, sy, 10, 2);
    }

    // Smooth shallow turquoise glow + soft foam shoreline along land edges
    const drawShore = (side: "n" | "s" | "w" | "e") => {
      ctx.fillStyle = "rgba(125, 211, 252, 0.55)";
      ctx.beginPath();
      if (side === "n") {
        for (let bx = 0; bx < TILE_SIZE; bx += 8) {
          ctx.moveTo(px + bx + 4, py);
          ctx.arc(px + bx + 4, py, 5.5, 0, Math.PI);
        }
      } else if (side === "s") {
        for (let bx = 0; bx < TILE_SIZE; bx += 8) {
          ctx.moveTo(px + bx + 4, py + TILE_SIZE);
          ctx.arc(px + bx + 4, py + TILE_SIZE, 5.5, Math.PI, 0);
        }
      } else if (side === "w") {
        for (let by = 0; by < TILE_SIZE; by += 8) {
          ctx.moveTo(px, py + by + 4);
          ctx.arc(px, py + by + 4, 5.5, -Math.PI / 2, Math.PI / 2);
        }
      } else {
        for (let by = 0; by < TILE_SIZE; by += 8) {
          ctx.moveTo(px + TILE_SIZE, py + by + 4);
          ctx.arc(px + TILE_SIZE, py + by + 4, 5.5, Math.PI / 2, Math.PI * 1.5);
        }
      }
      ctx.fill();

      ctx.strokeStyle = "rgba(240, 249, 255, 0.72)";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      if (side === "n") {
        for (let bx = 0; bx < TILE_SIZE; bx += 8)
          ctx.arc(px + bx + 4, py, 3.5, 0, Math.PI);
      } else if (side === "s") {
        for (let bx = 0; bx < TILE_SIZE; bx += 8)
          ctx.arc(px + bx + 4, py + TILE_SIZE, 3.5, Math.PI, 0);
      } else if (side === "w") {
        for (let by = 0; by < TILE_SIZE; by += 8)
          ctx.arc(px, py + by + 4, 3.5, -Math.PI / 2, Math.PI / 2);
      } else {
        for (let by = 0; by < TILE_SIZE; by += 8)
          ctx.arc(px + TILE_SIZE, py + by + 4, 3.5, Math.PI / 2, Math.PI * 1.5);
      }
      ctx.stroke();
    };

    if (isLand(n)) drawShore("n");
    if (isLand(s)) drawShore("s");
    if (isLand(w)) drawShore("w");
    if (isLand(e)) drawShore("e");
  }

  // ----------------------------------------------------
  // DIRT PATH AUTOTILING (SEAMLESS ORGANIC ROUNDED PATHS)
  // ----------------------------------------------------
  private drawAutotiledDirtPath(
    px: number,
    py: number,
    x: number,
    y: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const isPath = (tx: number, ty: number): boolean => {
      const c = world.getTerrainCell(tx, ty);
      if (!c) return false;
      const b = world.blockMap.getBlock(tx, ty, c.height - 1);
      return b ? b.type === "dirt_path" || b.type === "bridge" : false;
    };

    const n = isPath(x, y - 1);
    const s = isPath(x, y + 1);
    const w = isPath(x - 1, y);
    const e = isPath(x + 1, y);

    const padN = n ? 0 : 3;
    const padS = s ? 0 : 3;
    const padW = w ? 0 : 3;
    const padE = e ? 0 : 3;

    const rx = px + padW - (w ? 0.5 : 0);
    const ry = py + padN - (n ? 0.5 : 0);
    const rw = TILE_SIZE - padW - padE + (w ? 0.5 : 0) + (e ? 0.5 : 0);
    const rh = TILE_SIZE - padN - padS + (n ? 0.5 : 0) + (s ? 0.5 : 0);

    const rTL = !n && !w ? 9 : 0;
    const rTR = !n && !e ? 9 : 0;
    const rBL = !s && !w ? 9 : 0;
    const rBR = !s && !e ? 9 : 0;

    // Soft earthy outer border ONLY on exposed (non-connected) edges
    const bL = w ? 0 : 1.5;
    const bR = e ? 0 : 1.5;
    const bT = n ? 0 : 1.5;
    const bB = s ? 0 : 1.5;
    ctx.fillStyle = "#a47549";
    ctx.beginPath();
    ctx.roundRect(rx - bL, ry - bT, rw + bL + bR, rh + bT + bB, [
      rTL,
      rTR,
      rBR,
      rBL,
    ]);
    ctx.fill();

    // Warm textured dirt core clipped to rounded path (completely seamless across tiles)
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, [rTL, rTR, rBR, rBL]);
    ctx.clip();
    this.drawSeamlessSlice("top_dirt_path", x, y, px, py, "#cfa06b");
    ctx.restore();
  }

  // ----------------------------------------------------
  // NATURAL GROUND (RICH SEAMLESS TOP TEXTURES + ALTITUDE DEPTH)
  // ----------------------------------------------------
  private drawNaturalGround(
    px: number,
    py: number,
    x: number,
    y: number,
    cell: TerrainCell,
    blockType: BlockType,
  ): void {
    const { ctx } = this;
    const hash2 = Math.abs((Math.sin(x * 43.71 + y * 19.83) * 19283.4123) % 1);

    let topTexKey = "top_grass_lush";
    let fallbackColor = "#4fa633";

    if (blockType === "stone" || cell.biome === "mountain_ridge") {
      topTexKey = "top_stone_mountain";
      fallbackColor = "#6c7582";
    } else if (cell.biome === "beach") {
      topTexKey = "top_sand_beach";
      fallbackColor = "#e6d08f";
    } else if (cell.biome === "desert_badlands" || blockType === "sand") {
      topTexKey = "top_sand_desert";
      fallbackColor = "#d69745";
    } else if (cell.biome === "autumn_forest") {
      topTexKey = "top_grass_autumn";
      fallbackColor = "#749622";
    } else if (cell.biome === "swamp_ruins" || blockType === "mud") {
      topTexKey = "top_turf_swamp";
      fallbackColor = "#284a33";
    } else if (cell.biome === "crystal_grove" || blockType === "magic_grass") {
      topTexKey = "top_turf_crystal";
      fallbackColor = "#6b28c9";
    }

    this.drawSeamlessSlice(topTexKey, x, y, px, py, fallbackColor);

    // Crisp pixel-art nature details (flowers, clovers, shells, crystals)
    if (cell.biome === "beach" && hash2 > 0.86) {
      const detailKey =
        hash2 > 0.95
          ? "detail_shells_1"
          : hash2 > 0.91
            ? "detail_shells_2"
            : "detail_pebbles_1";
      const dc = this.assets.getVariantCanvas(detailKey);
      if (dc) ctx.drawImage(dc, px + 6, py + 6, 20, 20);
    } else if (
      (cell.biome === "desert_badlands" || blockType === "sand") &&
      hash2 > 0.88
    ) {
      const dc = this.assets.getVariantCanvas(
        hash2 > 0.94 ? "detail_pebbles_2" : "detail_pebbles_1",
      );
      if (dc) ctx.drawImage(dc, px + 6, py + 8, 18, 18);
    } else if (cell.biome === "autumn_forest" && hash2 > 0.84) {
      const detailKey =
        hash2 > 0.93
          ? "detail_flower_orange"
          : hash2 > 0.88
            ? "detail_tuft_2"
            : "detail_clover_2";
      const dc = this.assets.getVariantCanvas(detailKey);
      if (dc) ctx.drawImage(dc, px + 6, py + 6, 18, 18);
    } else if (
      (cell.biome === "swamp_ruins" || blockType === "mud") &&
      hash2 > 0.84
    ) {
      const detailKey = hash2 > 0.92 ? "detail_moss_rock_1" : "detail_tuft_1";
      const dc = this.assets.getVariantCanvas(detailKey);
      if (dc) ctx.drawImage(dc, px + 6, py + 6, 18, 18);
    } else if (
      (cell.biome === "crystal_grove" || blockType === "magic_grass") &&
      hash2 > 0.85
    ) {
      const detailKey =
        hash2 > 0.93 ? "detail_crystal_purple_1" : "detail_crystal_blue_2";
      const dc = this.assets.getVariantCanvas(detailKey);
      if (dc) ctx.drawImage(dc, px + 7, py + 5, 18, 18);
    } else if (cell.biome === "lush_meadow" && hash2 > 0.83) {
      const detailKey =
        hash2 > 0.96
          ? "detail_flower_pink"
          : hash2 > 0.92
            ? "detail_flower_yellow"
            : hash2 > 0.88
              ? "detail_flower_blue"
              : "detail_clover_1";
      const dc = this.assets.getVariantCanvas(detailKey);
      if (dc) ctx.drawImage(dc, px + 6, py + 6, 18, 18);
    }

    // Subtle elevation-based atmospheric depth (uniform per height tier, never per-tile)
    if (cell.height <= 3) {
      ctx.fillStyle = "rgba(10, 25, 45, 0.06)";
      ctx.fillRect(px - 0.5, py - 0.5, TILE_SIZE + 1, TILE_SIZE + 1);
    } else if (cell.height >= 8) {
      ctx.fillStyle = "rgba(255, 252, 235, 0.07)";
      ctx.fillRect(px - 0.5, py - 0.5, TILE_SIZE + 1, TILE_SIZE + 1);
    }
  }

  private drawSeamlessSlice(
    textureId: string,
    x: number,
    y: number,
    px: number,
    py: number,
    fallbackColor: string,
  ): void {
    const tex = this.assets.getVariantCanvas(textureId);
    if (tex && tex.width >= 128) {
      const sx = (((x % 4) + 4) % 4) * 32;
      const sy = (((y % 4) + 4) % 4) * 32;
      this.ctx.drawImage(
        tex,
        sx,
        sy,
        32,
        32,
        px - 0.4,
        py - 0.4,
        TILE_SIZE + 0.8,
        TILE_SIZE + 0.8,
      );
    } else {
      this.ctx.fillStyle = fallbackColor;
      this.ctx.fillRect(px - 0.4, py - 0.4, TILE_SIZE + 0.8, TILE_SIZE + 0.8);
    }
  }

  // ----------------------------------------------------
  // ORGANIC BIOME / MATERIAL TRANSITION OVERLAPS
  // ----------------------------------------------------
  private drawBiomeTransitionEdges(
    px: number,
    py: number,
    x: number,
    y: number,
    cell: TerrainCell,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const priority = (c: TerrainCell | null): number => {
      if (!c || c.waterLevel > 0) return -1;
      switch (c.biome) {
        case "beach":
          return 1;
        case "desert_badlands":
          return 2;
        case "swamp_ruins":
          return 3;
        case "mountain_ridge":
          return 4;
        case "autumn_forest":
          return 5;
        case "lush_meadow":
        case "farmland_plateau":
          return 6;
        case "crystal_grove":
          return 7;
        default:
          return 0;
      }
    };

    const edgeColor = (c: TerrainCell): string => {
      switch (c.biome) {
        case "lush_meadow":
        case "farmland_plateau":
          return "#5bb33e";
        case "autumn_forest":
          return "#7d9e24";
        case "crystal_grove":
          return "#7e3bd6";
        case "swamp_ruins":
          return "#2b4f38";
        case "desert_badlands":
          return "#d69745";
        case "mountain_ridge":
          return "#6b7280";
        default:
          return "#5bb33e";
      }
    };

    const myPrio = priority(cell);
    const n = world.getTerrainCell(x, y - 1);
    const s = world.getTerrainCell(x, y + 1);
    const w = world.getTerrainCell(x - 1, y);
    const e = world.getTerrainCell(x + 1, y);

    const effH = cell.height;
    const checkNeighbor = (nb: TerrainCell | null): TerrainCell | null => {
      if (!nb || nb.waterLevel > 0 || nb.height !== effH) return null;
      return priority(nb) > myPrio ? nb : null;
    };

    const topNb = checkNeighbor(n);
    const botNb = checkNeighbor(s);
    const leftNb = checkNeighbor(w);
    const rightNb = checkNeighbor(e);

    if (!topNb && !botNb && !leftNb && !rightNb) return;

    const drawScallopEdge = (nb: TerrainCell, side: "n" | "s" | "w" | "e") => {
      ctx.fillStyle = edgeColor(nb);
      ctx.beginPath();
      if (side === "n") {
        for (let bx = 0; bx < TILE_SIZE; bx += 8) {
          ctx.moveTo(px + bx + 4, py);
          ctx.arc(px + bx + 4, py, 4.5, 0, Math.PI);
        }
      } else if (side === "s") {
        for (let bx = 0; bx < TILE_SIZE; bx += 8) {
          ctx.moveTo(px + bx + 4, py + TILE_SIZE);
          ctx.arc(px + bx + 4, py + TILE_SIZE, 4.5, Math.PI, 0);
        }
      } else if (side === "w") {
        for (let by = 0; by < TILE_SIZE; by += 8) {
          ctx.moveTo(px, py + by + 4);
          ctx.arc(px, py + by + 4, 4.5, -Math.PI / 2, Math.PI / 2);
        }
      } else {
        for (let by = 0; by < TILE_SIZE; by += 8) {
          ctx.moveTo(px + TILE_SIZE, py + by + 4);
          ctx.arc(px + TILE_SIZE, py + by + 4, 4.5, Math.PI / 2, Math.PI * 1.5);
        }
      }
      ctx.fill();
    };

    if (topNb) drawScallopEdge(topNb, "n");
    if (botNb) drawScallopEdge(botNb, "s");
    if (leftNb) drawScallopEdge(leftNb, "w");
    if (rightNb) drawScallopEdge(rightNb, "e");
  }

  // ----------------------------------------------------
  // FARMLAND SOIL & GOLDEN WHEAT CROPS
  // ----------------------------------------------------
  private drawFarmlandSoil(
    px: number,
    py: number,
    x: number,
    y: number,
    hasCrop: boolean
  ): void {
    const { ctx } = this;
    // 1. Seamless warm earthen dirt base
    this.drawSeamlessSlice('top_dirt_path', x, y, px, py, '#cfa06b');

    // 2. Tilled soil mound: plain mound (soil_00, no hole) when empty, hole mound (soil_04) when planted
    const soilMound = this.assets.getVariantCanvas(hasCrop ? 'tilled_soil_mound' : 'tilled_soil_plain');
    if (soilMound) {
      const soilW = TILE_SIZE;
      const soilH = Math.round(TILE_SIZE * (12 / 16));
      const soilY = py + Math.round(TILE_SIZE * (3 / 16));
      ctx.drawImage(soilMound, px, soilY, soilW, soilH);
    } else {
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.ellipse(px + TILE_SIZE * 0.5, py + TILE_SIZE * 0.55, 11, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3b1a08';
      ctx.beginPath();
      ctx.ellipse(px + TILE_SIZE * 0.5, py + TILE_SIZE * 0.5, 5, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dense golden wheat stalks matching reference image
    for (let wx = 3; wx < TILE_SIZE; wx += 6) {
      ctx.fillStyle = "#ca8a04";
      ctx.fillRect(px + wx, py + 4, 2.5, TILE_SIZE - 6);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(px + wx - 1, py + 2, 4.5, 5);
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(px + wx, py + 1, 2.5, 2.5);
    }
  }

  // ----------------------------------------------------
  // CONNECTED FENCES & WALLS (N/S/E/W AUTOTILING)
  // ----------------------------------------------------
  private drawConnectedFence(
    px: number,
    py: number,
    x: number,
    y: number,
    z: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const hasFence = (nx: number, ny: number): boolean => {
      const topZ = world.blockMap.getColumnTopZ(nx, ny);
      if (topZ < 0) return false;
      const b = world.blockMap.getBlock(nx, ny, topZ);
      return b?.type === "fence";
    };

    const n = hasFence(x, y - 1);
    const s = hasFence(x, y + 1);
    const e = hasFence(x + 1, y);
    const w = hasFence(x - 1, y);

    // Contact shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.fillRect(px + 10, py + 22, 12, 5);

    // Horizontal rails (West / East)
    const drawHRail = (rx: number, rw: number) => {
      for (const ry of [py + 10, py + 19]) {
        ctx.fillStyle = "#4a270c";
        ctx.fillRect(rx, ry - 1, rw, 6);
        ctx.fillStyle = "#9a5b25";
        ctx.fillRect(rx, ry, rw, 4);
        ctx.fillStyle = "#c48042";
        ctx.fillRect(rx, ry, rw, 1.5);
      }
    };
    if (w) drawHRail(px, 16);
    if (e) drawHRail(px + 16, 16);

    // Vertical rails (North / South)
    const drawVRail = (ry: number, rh: number) => {
      ctx.fillStyle = "#4a270c";
      ctx.fillRect(px + 12, ry, 8, rh);
      ctx.fillStyle = "#854d0e";
      ctx.fillRect(px + 13, ry, 6, rh);
      ctx.fillStyle = "#b4783e";
      ctx.fillRect(px + 13.5, ry, 2, rh);
    };
    if (n) drawVRail(py, 16);
    if (s) drawVRail(py + 16, 16);

    // Central fence post (on top of rail joints)
    ctx.fillStyle = "#3b1d07";
    ctx.fillRect(px + 11, py + 5, 10, 21);
    ctx.fillStyle = "#9a5b25";
    ctx.fillRect(px + 12, py + 6, 8, 19);
    // Sunlit top cap
    ctx.fillStyle = "#d99b56";
    ctx.fillRect(px + 12, py + 6, 8, 4);
    ctx.fillStyle = "#f3c182";
    ctx.fillRect(px + 13, py + 7, 4, 2);
  }

  private drawConnectedWall(
    px: number,
    py: number,
    x: number,
    y: number,
    z: number,
    blockType: BlockType,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const isWallType = (t?: BlockType): boolean =>
      t === "wood_wall" ||
      t === "stone_wall" ||
      t === "plaster_wall" ||
      t === "brick_wall" ||
      t === "window_wall" ||
      t === "door_closed" ||
      t === "door_open";

    const hasWall = (nx: number, ny: number): boolean => {
      const topZ = world.blockMap.getColumnTopZ(nx, ny);
      if (topZ < 0) return false;
      const b = world.blockMap.getBlock(nx, ny, topZ);
      return isWallType(b?.type);
    };

    const n = hasWall(x, y - 1);
    const s = hasWall(x, y + 1);
    const e = hasWall(x + 1, y);
    const w = hasWall(x - 1, y);

    const spriteMap: Record<string, [string, string]> = {
      wood_wall: ["wood_wall_texture", "#854d0e"],
      stone_wall: ["stone_wall_tile", "#475569"],
      plaster_wall: ["plaster_wall_tile", "#f3ead8"],
      brick_wall: ["brick_wall_tile", "#b44c38"],
      window_wall: ["window_wall_tile", "#7dd3fc"],
      door_closed: ["door_closed_tile", "#6b3e1b"],
      door_open: ["door_open_tile", "#9a6b3b"],
    };
    const [spriteId, fallback] = spriteMap[blockType] ?? [
      "stone_wall_tile",
      "#475569",
    ];
    this.drawSpriteOrFallback(spriteId, px, py, fallback);

    // Connected perimeter trim: outer borders ONLY where no adjacent wall connects
    ctx.fillStyle = "rgba(20, 12, 6, 0.72)";
    if (!n) ctx.fillRect(px, py, TILE_SIZE, 2);
    if (!s) ctx.fillRect(px, py + TILE_SIZE - 2, TILE_SIZE, 2);
    if (!w) ctx.fillRect(px, py, 2, TILE_SIZE);
    if (!e) ctx.fillRect(px + TILE_SIZE - 2, py, 2, TILE_SIZE);

    // Sunlit inner bevel on exposed North & West edges
    ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
    if (!n)
      ctx.fillRect(
        px + (w ? 0 : 2),
        py + 2,
        TILE_SIZE - (w ? 0 : 2) - (e ? 0 : 2),
        2,
      );
    if (!w)
      ctx.fillRect(
        px + 2,
        py + (n ? 0 : 2),
        2,
        TILE_SIZE - (n ? 0 : 2) - (s ? 0 : 2),
      );
  }

  private drawConnectedCarpet(
    px: number,
    py: number,
    x: number,
    y: number,
    z: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const hasCarpet = (nx: number, ny: number): boolean => {
      const topZ = world.blockMap.getColumnTopZ(nx, ny);
      if (topZ < 0) return false;
      return world.blockMap.getBlock(nx, ny, topZ)?.type === "carpet";
    };

    const n = hasCarpet(x, y - 1);
    const s = hasCarpet(x, y + 1);
    const e = hasCarpet(x + 1, y);
    const w = hasCarpet(x - 1, y);

    // Rich crimson woven base
    ctx.fillStyle = "#991b1b";
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    ctx.fillStyle = "#b91c1c";
    ctx.fillRect(
      px + (w ? 0 : 2),
      py + (n ? 0 : 2),
      TILE_SIZE - (w ? 0 : 2) - (e ? 0 : 2),
      TILE_SIZE - (n ? 0 : 2) - (s ? 0 : 2),
    );

    // Gold trim ONLY on exposed outer edges of the carpet patch
    ctx.fillStyle = "#eab308";
    if (!n)
      ctx.fillRect(
        px + (w ? 0 : 3),
        py + 3,
        TILE_SIZE - (w ? 0 : 3) - (e ? 0 : 3),
        2,
      );
    if (!s)
      ctx.fillRect(
        px + (w ? 0 : 3),
        py + TILE_SIZE - 5,
        TILE_SIZE - (w ? 0 : 3) - (e ? 0 : 3),
        2,
      );
    if (!w)
      ctx.fillRect(
        px + 3,
        py + (n ? 0 : 3),
        2,
        TILE_SIZE - (n ? 0 : 3) - (s ? 0 : 3),
      );
    if (!e)
      ctx.fillRect(
        px + TILE_SIZE - 5,
        py + (n ? 0 : 3),
        2,
        TILE_SIZE - (n ? 0 : 3) - (s ? 0 : 3),
      );

    // Subtle central diamond motif
    ctx.fillStyle = "rgba(250, 204, 21, 0.28)";
    ctx.fillRect(px + 14, py + 14, 4, 4);
  }

  // ----------------------------------------------------
  // 2.5D EXPOSED SIDE FACES & CLIFF WALLS
  // ----------------------------------------------------
  private drawSouthSideFace(
    px: number,
    py: number,
    x: number,
    y: number,
    diffS: number,
    effCurZ: number,
    sZ: number,
    cell: TerrainCell,
    sCell: TerrainCell | null,
    world: WorldV2,
    timeMs: number,
  ): void {
    const { ctx } = this;
    const faceX = px;
    const faceY = py + TILE_SIZE;
    const faceW = TILE_SIZE;
    const faceH = diffS * HEIGHT_STEP;

    // 0. Architectural Wall South Face
    const topWall = world.blockMap.getBlock(x, y, effCurZ - 1);
    if (
      topWall &&
      (topWall.type === "wood_wall" ||
        topWall.type === "stone_wall" ||
        topWall.type === "plaster_wall" ||
        topWall.type === "brick_wall" ||
        topWall.type === "window_wall" ||
        topWall.type === "door_closed" ||
        topWall.type === "door_open")
    ) {
      const wallSpriteMap: Record<string, string> = {
        wood_wall: "wood_wall_texture",
        stone_wall: "stone_wall_tile",
        plaster_wall: "plaster_wall_tile",
        brick_wall: "brick_wall_tile",
        window_wall: "window_wall_tile",
        door_closed: "door_closed_tile",
        door_open: "door_open_tile",
      };
      const wCanvas = this.assets.getVariantCanvas(
        wallSpriteMap[topWall.type] ?? "stone_wall_tile",
      );
      for (let k = 0; k < diffS; k++) {
        const lvlY = faceY + k * HEIGHT_STEP;
        if (wCanvas) {
          ctx.drawImage(wCanvas, 0, 0, 32, 32, faceX, lvlY, faceW, HEIGHT_STEP);
        } else {
          ctx.fillStyle = "#6b3e1b";
          ctx.fillRect(faceX, lvlY, faceW, HEIGHT_STEP);
        }
      }
      ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
      ctx.fillRect(faceX, faceY, faceW, faceH);
      return;
    }

    // 0b. Interior Furniture South Face (draw underlying floor edge instead of dirt cliff)
    if (
      topWall &&
      (topWall.type === "bed" ||
        topWall.type === "table" ||
        topWall.type === "chair" ||
        topWall.type === "bookshelf" ||
        topWall.type === "chest" ||
        topWall.type === "workbench" ||
        topWall.type === "potted_plant" ||
        topWall.type === "lantern")
    ) {
      const under = world.blockMap.getBlock(x, y, effCurZ - 2);
      const uCanvas = this.assets.getVariantCanvas(
        under?.type === "stone_floor" ? "stone_floor_tile" : "wood_floor_tile",
      );
      if (uCanvas) {
        ctx.drawImage(uCanvas, 0, 0, 32, 32, faceX, faceY, faceW, faceH);
      } else {
        ctx.fillStyle = "#854d0e";
        ctx.fillRect(faceX, faceY, faceW, faceH);
      }
      ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
      ctx.fillRect(faceX, faceY, faceW, faceH);
      return;
    }

    // 1. Waterfall Cascade over Cliff Drop
    const isWaterHere = cell.waterLevel > 0 || cell.waterType === "waterfall";
    const isWaterSouth =
      sCell && (sCell.waterLevel > 0 || sCell.waterType === "waterfall");
    if (
      (isWaterHere || cell.flowAccumulation >= 20) &&
      (isWaterSouth || sCell?.waterType === "river")
    ) {
      this.drawWaterfallCascade(faceX, faceY, faceW, faceH, x, y, timeMs);
      return;
    }

    // 2. Cliff Ladder / Wooden Stairs
    const stairBlock =
      world.blockMap.getBlock(x, y, effCurZ) ||
      world.blockMap.getBlock(x, y + 1, sZ) ||
      world.blockMap.getBlock(x, y, effCurZ - 1);
    if (
      stairBlock &&
      (stairBlock.type === "cliff_ladder" || stairBlock.type === "bridge")
    ) {
      this.drawCliffStairs(faceX, faceY, faceW, faceH, diffS);
      return;
    }

    // 3. Cave Entrance Archway
    const caveBlock =
      world.blockMap.getBlock(x, y, effCurZ - 1) ||
      world.blockMap.getBlock(x, y + 1, sZ);
    if (caveBlock && caveBlock.type === "cave_entrance") {
      const caveCanvas = this.assets.getVariantCanvas("cave_entrance_portal");
      if (caveCanvas) {
        ctx.drawImage(
          caveCanvas,
          faceX - 4,
          faceY - 4,
          faceW + 8,
          Math.max(faceH + 4, 32),
        );
        return;
      }
    }

    // 4. Biome-themed Stratified 3D Cliff Face with Overhang Lip & Deep Shadow
    let theme:
      | "autumn"
      | "swamp"
      | "desert"
      | "crystal"
      | "mountain"
      | "standard" = "standard";
    if (cell.biome === "autumn_forest") theme = "autumn";
    else if (cell.biome === "swamp_ruins") theme = "swamp";
    else if (cell.biome === "desert_badlands") theme = "desert";
    else if (cell.biome === "crystal_grove") theme = "crystal";
    else if (cell.biome === "mountain_ridge") theme = "mountain";

    const wCell = world.getTerrainCell(x - 1, y);
    const wZ = wCell
      ? wCell.waterLevel > 0
        ? wCell.waterLevel
        : wCell.height
      : effCurZ;
    const eCell = world.getTerrainCell(x + 1, y);
    const eZ = eCell
      ? eCell.waterLevel > 0
        ? eCell.waterLevel
        : eCell.height
      : effCurZ;

    // Fallback Sunnyside cliff crop if rock_cliff isn't loaded
    const fallbackKey =
      theme === "autumn"
        ? "cliff_face_autumn"
        : theme === "swamp"
          ? "cliff_face_swamp"
          : theme === "desert"
            ? "cliff_face_desert"
            : theme === "crystal"
              ? "cliff_face_crystal"
              : theme === "mountain"
                ? "cliff_face_mountain"
                : "cliff_face_center";

    for (let k = 0; k < diffS; k++) {
      const lvlY = faceY + k * HEIGHT_STEP;
      const lvlH = HEIGHT_STEP;

      const strataRow = k === 0 ? 0 : k === diffS - 1 && diffS > 1 ? 2 : 1;
      const strataCol = Math.abs((x * 7 + k * 3) % 4);
      const rockCanvas =
        this.assets.getVariantCanvas(
          `rock_cliff_${theme}_r${strataRow}_c${strataCol}`,
        ) || this.assets.getVariantCanvas(fallbackKey);

      if (rockCanvas) {
        ctx.drawImage(rockCanvas, 0, 0, 32, 32, faceX, lvlY, faceW, lvlH);
      } else {
        ctx.fillStyle = "#6e4324";
        ctx.fillRect(faceX, lvlY, faceW, lvlH);
      }

      // Continuous vertical depth darkening down the cliff wall
      const depthDark = Math.min(0.32, (k / Math.max(1, diffS)) * 0.25);
      if (depthDark > 0) {
        ctx.fillStyle = `rgba(8, 6, 12, ${depthDark.toFixed(2)})`;
        ctx.fillRect(faceX, lvlY, faceW, lvlH);
      }

      // Soft outer corner highlights (west) / shadows (east)
      if (effCurZ > wZ) {
        ctx.fillStyle = "rgba(255, 245, 220, 0.16)";
        ctx.fillRect(faceX, lvlY, 2, lvlH);
      }
      if (effCurZ > eZ) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
        ctx.fillRect(faceX + faceW - 3, lvlY, 3, lvlH);
      }
    }

    // Lush Turf / Sand Overhang Lip at top of cliff (Stardew Valley style)
    const lipColors: Record<string, [string, string]> = {
      standard: ["#4b9e32", "#265c18"],
      autumn: ["#7d9e24", "#4a5f10"],
      swamp: ["#2b4f38", "#14291c"],
      desert: ["#d69745", "#8c5a1f"],
      crystal: ["#7e3bd6", "#42177d"],
      mountain: ["#78818f", "#3f454f"],
    };
    const [lipTop, lipShade] = lipColors[theme] ?? lipColors.standard;
    ctx.fillStyle = lipShade;
    ctx.beginPath();
    for (let bx = 0; bx < TILE_SIZE; bx += 8) {
      ctx.moveTo(faceX + bx + 4, faceY + 1);
      ctx.arc(faceX + bx + 4, faceY + 1, 4.5, 0, Math.PI);
    }
    ctx.fill();
    ctx.fillStyle = lipTop;
    ctx.beginPath();
    for (let bx = 0; bx < TILE_SIZE; bx += 8) {
      ctx.moveTo(faceX + bx + 4, faceY - 1);
      ctx.arc(faceX + bx + 4, faceY - 1, 4, 0, Math.PI);
    }
    ctx.fill();

    // Base contact drop shadow cast onto lower ground
    const shadowH = Math.min(14, Math.max(6, diffS * 4 + 3));
    const grad = ctx.createLinearGradient(
      faceX,
      faceY + faceH,
      faceX,
      faceY + faceH + shadowH,
    );
    grad.addColorStop(0, "rgba(0, 0, 0, 0.50)");
    grad.addColorStop(0.55, "rgba(0, 0, 0, 0.22)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(faceX, faceY + faceH, faceW, shadowH);
  }

  private drawWaterfallCascade(
    faceX: number,
    faceY: number,
    faceW: number,
    faceH: number,
    x: number,
    y: number,
    timeMs: number,
  ): void {
    const { ctx } = this;
    // Deep water core
    const wfGrad = ctx.createLinearGradient(faceX, faceY, faceX, faceY + faceH);
    wfGrad.addColorStop(0, "#38bdf8");
    wfGrad.addColorStop(0.35, "#2563eb");
    wfGrad.addColorStop(1, "#1d4ed8");
    ctx.fillStyle = wfGrad;
    ctx.fillRect(faceX, faceY, faceW, faceH);

    // Vertical cascading ribbons
    ctx.fillStyle = "rgba(147, 197, 253, 0.85)";
    ctx.fillRect(faceX + 3, faceY, 5, faceH);
    ctx.fillRect(faceX + 12, faceY, 8, faceH);
    ctx.fillRect(faceX + 24, faceY, 5, faceH);

    // Animated falling white froth streaks
    const froth1 = (timeMs * 0.16 + x * 11) % Math.max(1, faceH);
    const froth2 = (timeMs * 0.2 + x * 17) % Math.max(1, faceH);
    const froth3 = (timeMs * 0.14 + x * 23) % Math.max(1, faceH);
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.fillRect(faceX + 4, faceY + froth1, 3, Math.min(8, faceH));
    ctx.fillRect(faceX + 14, faceY + froth2, 4, Math.min(10, faceH));
    ctx.fillRect(faceX + 25, faceY + froth3, 3, Math.min(7, faceH));

    // Top crest foam lip
    ctx.fillStyle = "rgba(240, 249, 255, 0.90)";
    ctx.fillRect(faceX + 1, faceY - 1, faceW - 2, 4);

    // Subtle rainbow mist shimmer on tall waterfalls (Stardew inspiration)
    if (faceH >= HEIGHT_STEP * 2) {
      const rbGrad = ctx.createLinearGradient(
        faceX,
        faceY + faceH * 0.55,
        faceX + faceW,
        faceY + faceH * 0.85,
      );
      rbGrad.addColorStop(0, "rgba(248, 113, 113, 0.16)");
      rbGrad.addColorStop(0.33, "rgba(250, 204, 21, 0.16)");
      rbGrad.addColorStop(0.66, "rgba(74, 222, 128, 0.16)");
      rbGrad.addColorStop(1, "rgba(96, 165, 250, 0.16)");
      ctx.fillStyle = rbGrad;
      ctx.fillRect(faceX, faceY + faceH * 0.55, faceW, faceH * 0.35);
    }

    // Plunge pool mist & foam splash at bottom
    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    ctx.beginPath();
    for (let bx = 2; bx < TILE_SIZE - 2; bx += 7) {
      ctx.arc(faceX + bx + 3, faceY + faceH - 1, 4.5, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.fillStyle = "rgba(186, 230, 253, 0.55)";
    ctx.fillRect(faceX - 2, faceY + faceH - 2, faceW + 4, 6);
  }

  private drawCliffStairs(
    faceX: number,
    faceY: number,
    faceW: number,
    faceH: number,
    diffS: number,
  ): void {
    const { ctx } = this;
    const steps = Math.max(2, diffS * 2);
    const stepH = faceH / steps;

    ctx.fillStyle = "#451a03";
    ctx.fillRect(faceX + 3, faceY, faceW - 6, faceH);

    for (let i = 0; i < steps; i++) {
      const sy = faceY + i * stepH;
      ctx.fillStyle = "#b45309";
      ctx.fillRect(faceX + 4, sy, faceW - 8, stepH * 0.7);
      ctx.fillStyle = "#d97706";
      ctx.fillRect(faceX + 4, sy, faceW - 8, 1.5);
      ctx.fillStyle = "#292524";
      ctx.fillRect(faceX + 4, sy + stepH * 0.7, faceW - 8, stepH * 0.3);
    }

    ctx.fillStyle = "#78350f";
    ctx.fillRect(faceX + 2, faceY, 2, faceH);
    ctx.fillRect(faceX + faceW - 4, faceY, 2, faceH);
  }

  private drawEastSideFace(
    px: number,
    py: number,
    x: number,
    y: number,
    effCurZ: number,
    eZ: number,
    cell: TerrainCell,
    eCell: TerrainCell | null,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const diffE = effCurZ - eZ;

    // Check if cliff ladder / stair is placed on this step
    const hasStair =
      world.blockMap.getBlock(x, y, effCurZ)?.type === "cliff_ladder" ||
      world.blockMap.getBlock(x, y, effCurZ - 1)?.type === "cliff_ladder" ||
      world.blockMap.getBlock(x + 1, y, eZ)?.type === "cliff_ladder";
    if (hasStair) {
      this.drawCliffStairs(px + TILE_SIZE - 6, py, 10, TILE_SIZE, diffE);
      return;
    }

    // 1. 3D Rocky East Cliff Bevel (facing away from top-left sun)
    ctx.fillStyle = "#4a3525";
    ctx.fillRect(px + TILE_SIZE - 5, py, 5, TILE_SIZE + 0.5);
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.fillRect(px + TILE_SIZE - 2, py, 2, TILE_SIZE + 0.5);

    // 2. Deep directional drop shadow cast onto the lower East ground (sun from North-West)
    const shadowW = Math.min(24, Math.max(8, diffE * 7));
    const shadowGrad = ctx.createLinearGradient(
      px + TILE_SIZE,
      py + diffE * HEIGHT_STEP,
      px + TILE_SIZE + shadowW,
      py + diffE * HEIGHT_STEP,
    );
    shadowGrad.addColorStop(0, "rgba(0, 0, 0, 0.45)");
    shadowGrad.addColorStop(0.5, "rgba(0, 0, 0, 0.18)");
    shadowGrad.addColorStop(1, "rgba(0, 0, 0, 0.0)");
    ctx.fillStyle = shadowGrad;
    ctx.fillRect(
      px + TILE_SIZE,
      py + diffE * HEIGHT_STEP,
      shadowW,
      TILE_SIZE + 0.5,
    );
  }

  private drawWestSideFace(
    px: number,
    py: number,
    x: number,
    y: number,
    effCurZ: number,
    wZ: number,
    cell: TerrainCell,
    wCell: TerrainCell | null,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const diffW = effCurZ - wZ;

    // Check if cliff ladder / stair is placed on this step
    const hasStair =
      world.blockMap.getBlock(x, y, effCurZ)?.type === "cliff_ladder" ||
      world.blockMap.getBlock(x, y, effCurZ - 1)?.type === "cliff_ladder" ||
      world.blockMap.getBlock(x - 1, y, wZ)?.type === "cliff_ladder";
    if (hasStair) {
      this.drawCliffStairs(px - 4, py, 10, TILE_SIZE, diffW);
      return;
    }

    // 1. 3D Sunlit West Cliff Bevel (struck by top-left sun)
    ctx.fillStyle = "#7c5c43";
    ctx.fillRect(px, py, 4, TILE_SIZE + 0.5);
    ctx.fillStyle = "rgba(255, 250, 225, 0.32)";
    ctx.fillRect(px, py, 2, TILE_SIZE + 0.5);

    // 2. Ambient occlusion along the base where lower ground meets West cliff
    const aoW = Math.min(10, Math.max(4, diffW * 3));
    const aoGrad = ctx.createLinearGradient(
      px - aoW,
      py + diffW * HEIGHT_STEP,
      px,
      py + diffW * HEIGHT_STEP,
    );
    aoGrad.addColorStop(0, "rgba(0, 0, 0, 0.0)");
    aoGrad.addColorStop(1, "rgba(0, 0, 0, 0.30)");
    ctx.fillStyle = aoGrad;
    ctx.fillRect(px - aoW, py + diffW * HEIGHT_STEP, aoW, TILE_SIZE + 0.5);
  }

  // ----------------------------------------------------
  // PROPS & STRUCTURES (DEPTH-SORTED)
  // ----------------------------------------------------
  private drawProp(prop: PropRecord): void {
    const { ctx } = this;
    const px = prop.x * TILE_SIZE;
    const py = prop.y * TILE_SIZE - prop.z * HEIGHT_STEP;

    const scale = TILE_SIZE / 16;
    const drawW = (prop.w / 16) * TILE_SIZE;
    const drawH = (prop.h / 16) * TILE_SIZE;
    const drawX = px + TILE_SIZE * 0.5 - drawW * prop.anchorX;
    const drawY = py + TILE_SIZE * 0.5 - drawH * prop.anchorY;

    // Concentric circular wake ripples in water for river stepping stones
    if (prop.type === "river_stone") {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.70)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(
        px + TILE_SIZE * 0.5,
        py + TILE_SIZE * 0.5,
        drawW * 0.65,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.strokeStyle = "rgba(186, 230, 253, 0.45)";
      ctx.beginPath();
      ctx.arc(
        px + TILE_SIZE * 0.5,
        py + TILE_SIZE * 0.5,
        drawW * 0.95,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }

    // 1. Soft oval ground contact shadow
    if (prop.type !== "river_stone" && prop.type !== "lily_pad") {
      ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
      ctx.beginPath();
      ctx.ellipse(
        px + TILE_SIZE * 0.5,
        py + TILE_SIZE * 0.5,
        drawW * 0.35,
        drawH * 0.12,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    // 2. Check procedural variant canvas first
    const variantCanvas = this.assets.getVariantCanvas(prop.spriteId);
    if (variantCanvas) {
      ctx.drawImage(variantCanvas, drawX, drawY, drawW, drawH);
      return;
    }

    // 3. Check authentic image crop
    const crop = this.assets.getCrop(prop.spriteId);
    if (crop) {
      const img = this.assets.getImage(crop.img);
      if (img) {
        ctx.drawImage(
          img,
          crop.x,
          crop.y,
          crop.w,
          crop.h,
          drawX,
          drawY,
          drawW,
          drawH,
        );
        return;
      }
    }

    // Fallback block
    ctx.fillStyle = "#15803d";
    ctx.fillRect(drawX, drawY, drawW, drawH);
  }

  // ----------------------------------------------------
  // BRIDGE & FENCE RENDERING
  // ----------------------------------------------------
  private drawBridgeTile(
    px: number,
    py: number,
    x: number,
    y: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    // Soft water drop shadow underneath the bridge deck
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.fillRect(px, py + TILE_SIZE - 2, TILE_SIZE, 6);

    // Solid wooden deck base
    ctx.fillStyle = "#78350f";
    ctx.fillRect(px, py + 2, TILE_SIZE, TILE_SIZE - 4);

    // Horizontal bridge deck planks with sunlit highlight & grain
    for (let bx = 1; bx < TILE_SIZE; bx += 5) {
      ctx.fillStyle = "#9a5b25";
      ctx.fillRect(px + bx, py + 3, 3.5, TILE_SIZE - 6);
      ctx.fillStyle = "#b4783e";
      ctx.fillRect(px + bx, py + 3, 1.5, TILE_SIZE - 6);
    }

    // Top Handrail beam and posts
    ctx.fillStyle = "#451a03";
    ctx.fillRect(px, py, TILE_SIZE, 3.5);
    ctx.fillStyle = "#d97706";
    ctx.fillRect(px, py + 1, TILE_SIZE, 1.5);
    ctx.fillStyle = "#5c381e";
    ctx.fillRect(px + 2, py, 3, 5);
    ctx.fillRect(px + TILE_SIZE - 5, py, 3, 5);

    // Bottom Handrail beam and posts
    ctx.fillStyle = "#451a03";
    ctx.fillRect(px, py + TILE_SIZE - 3.5, TILE_SIZE, 3.5);
    ctx.fillStyle = "#92400e";
    ctx.fillRect(px, py + TILE_SIZE - 2.5, TILE_SIZE, 1.5);
    ctx.fillStyle = "#5c381e";
    ctx.fillRect(px + 2, py + TILE_SIZE - 5, 3, 5);
    ctx.fillRect(px + TILE_SIZE - 5, py + TILE_SIZE - 5, 3, 5);
  }

  // ----------------------------------------------------
  // UNDERGROUND MODE VIEW (3D CAVES & ORE VEINS)
  // ----------------------------------------------------
  private drawUndergroundView(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;

        const maxZ = cell.height;
        for (let z = 0; z < maxZ - 1; z++) {
          const block = world.blockMap.getBlock(x, y, z);
          if (!block) {
            // Air cavity inside mountain (3D Cave System)
            ctx.fillStyle = "#050505";
            ctx.fillRect(px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8);
          } else if (block.type.startsWith("ore_")) {
            const oreCanvas = this.assets.getVariantCanvas(block.type);
            if (oreCanvas) {
              ctx.drawImage(oreCanvas, px, py, TILE_SIZE, TILE_SIZE);
            } else {
              ctx.fillStyle =
                block.type === "ore_gold"
                  ? "#f59e0b"
                  : block.type === "ore_iron"
                    ? "#d97706"
                    : "#374151";
              ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
            }
          }
        }
      }
    }
  }

  // ----------------------------------------------------
  // UTILITIES & DEBUG OVERLAYS
  // ----------------------------------------------------
  private drawSpriteOrFallback(
    spriteId: string,
    px: number,
    py: number,
    fallbackColor?: string,
  ): void {
    const variantCanvas = this.assets.getVariantCanvas(spriteId);
    if (variantCanvas) {
      this.ctx.drawImage(
        variantCanvas,
        px,
        py,
        TILE_SIZE + 0.75,
        TILE_SIZE + 0.75,
      );
      return;
    }

    const crop = this.assets.getCrop(spriteId);
    if (crop) {
      const img = this.assets.getImage(crop.img);
      if (img) {
        this.ctx.drawImage(
          img,
          crop.x,
          crop.y,
          crop.w,
          crop.h,
          px,
          py,
          TILE_SIZE + 0.75,
          TILE_SIZE + 0.75,
        );
        return;
      }
    }

    if (fallbackColor) {
      this.ctx.fillStyle = fallbackColor;
      this.ctx.fillRect(px, py, TILE_SIZE + 0.75, TILE_SIZE + 0.75);
    }
  }

  private drawCropOrColor(
    cropKey: string,
    px: number,
    py: number,
    fallbackColor?: string,
  ): void {
    const crop = this.assets.getCrop(cropKey);
    const tileset = this.assets.getImage("tileset");
    if (crop && tileset) {
      this.ctx.drawImage(
        tileset,
        crop.x,
        crop.y,
        crop.w,
        crop.h,
        px,
        py,
        TILE_SIZE + 0.75,
        TILE_SIZE + 0.75,
      );
    } else if (fallbackColor) {
      this.ctx.fillStyle = fallbackColor;
      this.ctx.fillRect(px, py, TILE_SIZE + 0.75, TILE_SIZE + 0.75);
    }
  }

  private drawPlacementPreview(hover: HoverState, blockType: BlockType): void {
    const { ctx } = this;
    const px = hover.tileX * TILE_SIZE;
    const py = hover.tileY * TILE_SIZE - hover.targetZ * HEIGHT_STEP;

    ctx.save();
    ctx.fillStyle = hover.canPlace
      ? "rgba(74, 222, 128, 0.45)"
      : "rgba(239, 68, 68, 0.45)";
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    ctx.strokeStyle = hover.canPlace ? "#22c55e" : "#ef4444";
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    ctx.restore();
  }

  private drawDebugGrid(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.20)";
    ctx.lineWidth = 1;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;
        const effZ = cell.waterLevel > 0 ? cell.waterLevel : cell.height;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE - effZ * HEIGHT_STEP;

        // Top face square
        ctx.strokeRect(px, py, TILE_SIZE, TILE_SIZE);

        // Exposed south cliff vertical face
        const sCell = world.getTerrainCell(x, y + 1);
        const sZ = sCell
          ? sCell.waterLevel > 0
            ? sCell.waterLevel
            : sCell.height
          : effZ;
        if (effZ > sZ) {
          ctx.strokeRect(
            px,
            py + TILE_SIZE,
            TILE_SIZE,
            (effZ - sZ) * HEIGHT_STEP,
          );
        }
      }
    }
    ctx.restore();
  }

  private drawDebugChunkBorders(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
  ): void {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = "rgba(239, 68, 68, 0.85)";
    ctx.lineWidth = 2;
    const minCx = Math.floor(minX / 16);
    const maxCx = Math.ceil(maxX / 16);
    const minCy = Math.floor(minY / 16);
    const maxCy = Math.ceil(maxY / 16);
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        ctx.strokeRect(
          cx * 16 * TILE_SIZE,
          cy * 16 * TILE_SIZE,
          16 * TILE_SIZE,
          16 * TILE_SIZE,
        );
      }
    }
    ctx.restore();
  }

  private drawDebugHeightmap(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    ctx.save();
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;
        const h = cell.height;
        const effZ = cell.waterLevel > 0 ? cell.waterLevel : h;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE - effZ * HEIGHT_STEP;

        // Distinct elevation color tiers
        const col =
          h <= 1
            ? "rgba(37, 99, 235, 0.65)"
            : h === 2
              ? "rgba(16, 185, 129, 0.60)"
              : h === 3
                ? "rgba(132, 204, 22, 0.65)"
                : h === 4
                  ? "rgba(234, 179, 8, 0.70)"
                  : h === 5
                    ? "rgba(249, 115, 22, 0.75)"
                    : "rgba(239, 68, 68, 0.80)";

        ctx.fillStyle = col;
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 9px monospace";
        ctx.fillText(`Z:${h}`, px + 4, py + 18);

        // Label cliff face if south neighbor is lower
        const sCell = world.getTerrainCell(x, y + 1);
        const sZ = sCell
          ? sCell.waterLevel > 0
            ? sCell.waterLevel
            : sCell.height
          : effZ;
        if (effZ > sZ) {
          const diffS = effZ - sZ;
          ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
          ctx.fillRect(px, py + TILE_SIZE, TILE_SIZE, diffS * HEIGHT_STEP);
          ctx.fillStyle = "#fde047";
          ctx.font = "8px monospace";
          ctx.fillText(`ΔZ:${diffS}`, px + 3, py + TILE_SIZE + 9);
        }
      }
    }
    ctx.restore();
  }

  private drawDebugBiomes(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    const colors: Record<string, string> = {
      lush_meadow: "rgba(34, 197, 94, 0.65)",
      autumn_forest: "rgba(249, 115, 22, 0.65)",
      swamp_ruins: "rgba(20, 184, 166, 0.65)",
      desert_badlands: "rgba(234, 179, 8, 0.65)",
      crystal_grove: "rgba(168, 85, 247, 0.65)",
      mountain_ridge: "rgba(148, 163, 184, 0.65)",
      farmland_plateau: "rgba(250, 204, 21, 0.65)",
      ocean: "rgba(59, 130, 246, 0.65)",
      beach: "rgba(253, 224, 71, 0.65)",
    };
    ctx.save();
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;
        const effZ = cell.waterLevel > 0 ? cell.waterLevel : cell.height;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE - effZ * HEIGHT_STEP;
        ctx.fillStyle = colors[cell.biome] ?? "rgba(255, 255, 255, 0.3)";
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      }
    }
    ctx.restore();
  }

  private drawDebugHydrology(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    ctx.save();
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;
        const effZ = cell.waterLevel > 0 ? cell.waterLevel : cell.height;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE - effZ * HEIGHT_STEP;

        if (cell.flowAccumulation > 10 && cell.flowDir) {
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = Math.min(
            4,
            Math.max(1, cell.flowAccumulation * 0.05),
          );
          ctx.beginPath();
          ctx.moveTo(px + TILE_SIZE / 2, py + TILE_SIZE / 2);
          const targetCell = world.getTerrainCell(
            x + cell.flowDir[0],
            y + cell.flowDir[1],
          );
          const targetZ = targetCell
            ? targetCell.waterLevel > 0
              ? targetCell.waterLevel
              : targetCell.height
            : effZ;
          const targetPx = (x + cell.flowDir[0]) * TILE_SIZE + TILE_SIZE / 2;
          const targetPy =
            (y + cell.flowDir[1]) * TILE_SIZE -
            targetZ * HEIGHT_STEP +
            TILE_SIZE / 2;
          ctx.lineTo(targetPx, targetPy);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  private drawDebugCollision(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    world: WorldV2,
  ): void {
    const { ctx } = this;
    ctx.save();
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = world.getTerrainCell(x, y);
        if (!cell) continue;
        const effZ = cell.waterLevel > 0 ? cell.waterLevel : cell.height;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE - effZ * HEIGHT_STEP;

        // 1. South traversal barrier / step check
        const sRes = world.canTraverse(x, y, x, y + 1);
        if (sRes.reason === "ladder" || sRes.reason === "stairs") {
          ctx.strokeStyle = "#06b6d4";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(px, py + TILE_SIZE);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
        } else if (!sRes.walkable) {
          // Impassable cliff wall (ΔZ >= 2 or deep water)
          ctx.strokeStyle = "#ef4444";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(px, py + TILE_SIZE);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
        } else if (sRes.deltaZ !== 0) {
          // Walkable elevation step (ΔZ = ±1)
          ctx.strokeStyle = "#22c55e";
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(px, py + TILE_SIZE);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // 2. East traversal barrier / step check
        const eRes = world.canTraverse(x, y, x + 1, y);
        if (eRes.reason === "ladder" || eRes.reason === "stairs") {
          ctx.strokeStyle = "#06b6d4";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(px + TILE_SIZE, py);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
        } else if (!eRes.walkable) {
          ctx.strokeStyle = "#ef4444";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(px + TILE_SIZE, py);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
        } else if (eRes.deltaZ !== 0) {
          ctx.strokeStyle = "#22c55e";
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(px + TILE_SIZE, py);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
    ctx.restore();
  }
}
