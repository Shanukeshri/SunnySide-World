import { EnvironmentInfo, EnvironmentType } from './types';

export interface SettlementData {
  houses: Array<{ x: number; y: number; footprintW: number; footprintH: number; door?: { x: number; y: number }; [key: string]: any }>;
  trees: Array<{ x: number; y: number; footprintW?: number; footprintH?: number }>;
  farms?: Array<{ x: number; y: number; w?: number; h?: number }>;
  roads?: Array<{ x: number; y: number }>;
  waterBodies?: Array<{ cells: any[]; [key: string]: any }>;
  [key: string]: any;
}

export class EnvironmentDetector {
  private settlementData: SettlementData;
  private jungleZones: Array<{ x: number; y: number; radius: number }> = [];
  public originX: number = 0;
  public originY: number = 0;
  public worldManager?: any;

  constructor(data: SettlementData, originX: number = 0, originY: number = 0, worldManager?: any) {
    this.settlementData = data;
    this.originX = originX;
    this.originY = originY;
    this.worldManager = worldManager;
    this.detectJungleClusters();
  }

  public updateSettlementData(data: SettlementData): void {
    this.settlementData = data;
    this.detectJungleClusters();
  }

  /**
   * Identifies dense tree clusters containing >= 20 trees as "Jungle" environments.
   */
  private detectJungleClusters(): void {
    this.jungleZones = [];
    const trees = this.settlementData?.trees || [];
    if (trees.length === 0) return;

    // Spatial binning to find clusters of trees
    const visited = new Set<number>();
    const CLUSTER_DISTANCE = 4.0; // Distance within which trees belong to the same grove

    for (let i = 0; i < trees.length; i++) {
      if (visited.has(i)) continue;

      const cluster: Array<{ x: number; y: number }> = [];
      const queue: number[] = [i];
      visited.add(i);

      while (queue.length > 0) {
        const currentIdx = queue.shift()!;
        const currentTree = trees[currentIdx];
        cluster.push({ x: currentTree.x, y: currentTree.y });

        for (let j = 0; j < trees.length; j++) {
          if (visited.has(j)) continue;
          const otherTree = trees[j];
          const dist = Math.hypot(currentTree.x - otherTree.x, currentTree.y - otherTree.y);
          if (dist <= CLUSTER_DISTANCE) {
            visited.add(j);
            queue.push(j);
          }
        }
      }

      // Specification: Jungle (dense tree clusters >= 20 trees)
      if (cluster.length >= 20) {
        const avgX = cluster.reduce((sum, t) => sum + t.x, 0) / cluster.length;
        const avgY = cluster.reduce((sum, t) => sum + t.y, 0) / cluster.length;
        let maxRadius = 0;
        for (const t of cluster) {
          const d = Math.hypot(t.x - avgX, t.y - avgY);
          if (d > maxRadius) maxRadius = d;
        }
        this.jungleZones.push({
          x: avgX,
          y: avgY,
          radius: Math.max(maxRadius + 2, 5),
        });
      }
    }
  }

  /**
   * Checks if a logical tile coordinate is traversable for entities.
   */
  /**
   * Checks if a logical tile coordinate is traversable for entities.
   */
  public isWalkable(x: number, y: number, allowWater: boolean = false, waterOnly: boolean = false): boolean {
    if (this.worldManager) {
      const tileX = Math.floor(x);
      const tileY = Math.floor(y);
      const tile = this.worldManager.getTile(tileX, tileY);
      if (!tile) return false;

      const isBridge = Boolean(tile.isBridge || (tile.terrain && tile.terrain.startsWith('bridge_')));
      const isWater = Boolean((tile.isWater || (tile.terrain && tile.terrain.startsWith('water_'))) && !isBridge);

      if (waterOnly) {
        return isWater;
      }
      if (isWater && !allowWater) {
        return false;
      }
      if (tile.isBlocked) {
        return false;
      }

      // Houses extra safety padding for creatures
      if (this.worldManager.villages) {
        for (const v of this.worldManager.villages) {
          if (v.data?.houses) {
            for (const house of v.data.houses) {
              const hx = v.gridX + house.x;
              const hy = v.gridY + house.y;
              if (
                x >= hx - 0.25 &&
                x < hx + house.footprintW + 0.25 &&
                y >= hy - 0.25 &&
                y < hy + house.footprintH + 0.25
              ) {
                return false;
              }
            }
          }
        }
      }
      return true;
    }

    if (!this.settlementData) return true;

    const margin = 0.5;
    const localX = x - this.originX;
    const localY = y - this.originY;
    if (
      localX < margin ||
      localX >= this.settlementData.width - margin ||
      localY < margin ||
      localY >= this.settlementData.height - margin
    ) {
      return false;
    }

    const tileX = Math.floor(localX);
    const tileY = Math.floor(localY);
    const row = this.settlementData.grid[tileY];
    if (!row) return false;
    const cell = row[tileX];
    if (!cell) return false;

    const isBridge = Boolean(cell.isBridge || cell.terrain?.startsWith('bridge_'));
    const isCellWater = Boolean((cell.isWater || cell.terrain?.startsWith('water_')) && !isBridge);

    if (waterOnly) {
      return isCellWater;
    }

    if (isCellWater && !allowWater) {
      return false;
    }

    if (this.settlementData.houses) {
      for (const house of this.settlementData.houses) {
        const hx = this.originX + house.x;
        const hy = this.originY + house.y;
        if (
          x >= hx - 0.25 &&
          x < hx + house.footprintW + 0.25 &&
          y >= hy - 0.25 &&
          y < hy + house.footprintH + 0.25
        ) {
          return false;
        }
      }
    }

    if (this.settlementData.farmObjects) {
      for (const obj of this.settlementData.farmObjects) {
        if (obj.id === 'fence_wood_gate_open') continue;
        const ox = this.originX + obj.x;
        const oy = this.originY + obj.y;
        const w = obj.footprintW || 1;
        const h = obj.footprintH || 1;
        if (
          x >= ox &&
          x < ox + w &&
          y >= oy &&
          y < oy + h
        ) {
          return false;
        }
      }
    }

    if (this.settlementData.wells) {
      for (const well of this.settlementData.wells) {
        const wx = this.originX + well.x;
        const wy = this.originY + well.y;
        const w = well.footprintW || 1;
        const h = well.footprintH || 1;
        if (
          x >= wx &&
          x < wx + w &&
          y >= wy &&
          y < wy + h
        ) {
          return false;
        }
      }
    }

    if (this.settlementData.trees) {
      for (const tree of this.settlementData.trees) {
        const tx = this.originX + tree.x;
        const ty = this.originY + tree.y;
        const w = tree.footprintW || 2;
        const h = tree.footprintH || 2;
        const startY = h > 1 ? ty + h - 1 : ty;
        if (
          x >= tx + 0.15 &&
          x < tx + w - 0.15 &&
          y >= startY &&
          y < ty + h
        ) {
          return false;
        }
      }
    }

    return true;
  }

  /**
   * Checks if an entity foot bounding area is traversable without clipping into walls or water.
   */
  public isAreaWalkable(
    x: number,
    y: number,
    radiusX: number = 0.20,
    radiusY: number = 0.14,
    allowWater: boolean = false,
    waterOnly: boolean = false
  ): boolean {
    return (
      this.isWalkable(x - radiusX, y - radiusY, allowWater, waterOnly) &&
      this.isWalkable(x + radiusX, y - radiusY, allowWater, waterOnly) &&
      this.isWalkable(x - radiusX, y + radiusY, allowWater, waterOnly) &&
      this.isWalkable(x + radiusX, y + radiusY, allowWater, waterOnly)
    );
  }

  /**
   * Computes the distance to the nearest village structure (houses, well, roads).
   */
  public getDistanceToVillageCenter(x: number, y: number): number {
    const houses = this.settlementData.houses;
    if (houses.length === 0) return 999;

    let minDist = 999;
    for (const h of houses) {
      const cx = h.x + h.footprintW / 2;
      const cy = h.y + h.footprintH / 2;
      const d = Math.hypot(x - cx, y - cy);
      if (d < minDist) minDist = d;
    }
    return minDist;
  }

  /**
   * Analyzes the environment at a specific coordinate.
   */
  public getEnvironmentAt(x: number, y: number): EnvironmentInfo {
    const tileX = Math.max(0, Math.min(this.settlementData.width - 1, Math.floor(x)));
    const tileY = Math.max(0, Math.min(this.settlementData.height - 1, Math.floor(y)));
    const cell = this.settlementData.grid[tileY]?.[tileX];

    const distToVillage = this.getDistanceToVillageCenter(x, y);

    // Tree density in 4-tile radius
    let nearbyTrees = 0;
    for (const tree of this.settlementData.trees) {
      if (Math.hypot(x - tree.x, y - tree.y) <= 4.0) {
        nearbyTrees++;
      }
    }

    // Check Jungle
    const inJungle = this.jungleZones.some(
      (j) => Math.hypot(x - j.x, y - j.y) <= j.radius
    ) || nearbyTrees >= 8;

    const isWater = Boolean(cell?.isWater || cell?.terrain?.startsWith('water_'));
    const isVillage = distToVillage <= 7.0 || Boolean(cell?.isRoad) || Boolean(cell?.isFarm);

    let type: EnvironmentType = 'GRASSLAND';

    if (isWater) {
      type = 'WATER';
    } else if (inJungle) {
      type = 'JUNGLE';
    } else if (isVillage) {
      type = 'VILLAGE';
    } else {
      type = 'GRASSLAND';
    }

    const hasGrass = Boolean(
      cell &&
      !cell.isWater &&
      !cell.isRoad &&
      !cell.blocked &&
      (cell.terrain.includes('grass') || cell.terrain.includes('plain'))
    );

    return {
      grass: hasGrass,
      water: isWater,
      village: isVillage,
      denseTrees: inJungle,
      type,
      isWalkable: this.isWalkable(x, y),
      hasGrass,
      treeDensity: nearbyTrees,
      distToVillageCenter: distToVillage,
    };
  }

  /**
   * Finds an edible grass patch near an entity position.
   */
  public findNearbyGrass(
    originX: number,
    originY: number,
    radius: number = 5.0
  ): { x: number; y: number } | null {
    const startX = Math.max(0, Math.floor(originX - radius));
    const endX = Math.min(this.settlementData.width - 1, Math.ceil(originX + radius));
    const startY = Math.max(0, Math.floor(originY - radius));
    const endY = Math.min(this.settlementData.height - 1, Math.ceil(originY + radius));

    const candidates: Array<{ x: number; y: number; dist: number }> = [];

    for (let py = startY; py <= endY; py++) {
      for (let px = startX; px <= endX; px++) {
        const d = Math.hypot(px + 0.5 - originX, py + 0.5 - originY);
        if (d <= radius && this.isWalkable(px + 0.5, py + 0.5)) {
          const cell = this.settlementData.grid[py]?.[px];
          if (
            cell &&
            !cell.isWater &&
            !cell.isRoad &&
            !cell.isFarm &&
            !cell.blocked &&
            cell.terrain.includes('grass')
          ) {
            candidates.push({ x: px + 0.5, y: py + 0.5, dist: d });
          }
        }
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.dist - b.dist);
    // Return one of the nearest valid patches
    return { x: candidates[0].x, y: candidates[0].y };
  }

  /**
   * Finds a walkable spawn location matching preferred environments.
   */
  public findSpawnLocation(
    preferred: EnvironmentType[],
    maxAttempts: number = 30,
    rngGen: () => number
  ): { x: number; y: number } | null {
    // If WATER is preferred and water bodies exist, spawn directly inside pond!
    if (preferred.includes('WATER') && this.settlementData.waterBodies && this.settlementData.waterBodies.length > 0) {
      const validBodies = this.settlementData.waterBodies.filter((b) => b.cells.length > 0);
      if (validBodies.length > 0) {
        const body = validBodies[Math.floor(rngGen() * validBodies.length)];
        const cell = body.cells[Math.floor(rngGen() * body.cells.length)];
        return { x: cell.x + 0.5, y: cell.y + 0.5 };
      }
    }

    const w = this.settlementData.width;
    const h = this.settlementData.height;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const rx = 2 + rngGen() * (w - 4);
      const ry = 2 + rngGen() * (h - 4);

      if (!this.isWalkable(rx, ry)) continue;

      const env = this.getEnvironmentAt(rx, ry);
      if (preferred.includes(env.type)) {
        return { x: rx, y: ry };
      }
    }

    // Fallback: any walkable spot
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const rx = 2 + rngGen() * (w - 4);
      const ry = 2 + rngGen() * (h - 4);
      if (this.isWalkable(rx, ry)) {
        return { x: rx, y: ry };
      }
    }

    return null;
  }
}
