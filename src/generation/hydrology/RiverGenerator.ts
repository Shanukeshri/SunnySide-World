/**
 * RiverGenerator.ts - Heightmap-based hydrology:
 * 1. Deterministic mountain springs / water sources
 * 2. Downhill neighbor tracing (8-directional, loop-safe, equal-height handling)
 * 3. Lake formation in low-lying basins
 * 4. River carving & waterfall detection
 */

import { HeightmapGenerator, createSeededRNG } from "../HeightmapGenerator";
import { FlowDirection, WaterSource, WaterTile } from "./WaterTypes";

const NEIGHBORS: { dx: number; dy: number; dir: FlowDirection }[] = [
  { dx: 0, dy: -1, dir: "north" },
  { dx: 0, dy: 1, dir: "south" },
  { dx: 1, dy: 0, dir: "east" },
  { dx: -1, dy: 0, dir: "west" },
  { dx: 1, dy: -1, dir: "northeast" },
  { dx: -1, dy: -1, dir: "northwest" },
  { dx: 1, dy: 1, dir: "southeast" },
  { dx: -1, dy: 1, dir: "southwest" },
];

export class RiverGenerator {
  private heightmap: HeightmapGenerator;
  private seed: number;
  public waterMap = new Map<string, WaterTile>();
  public sources: WaterSource[] = [];

  constructor(seed: number, heightmap: HeightmapGenerator) {
    this.seed = seed;
    this.heightmap = heightmap;
  }

  private key(x: number, y: number): string {
    return `${x},${y}`;
  }

  /**
   * Deterministically generates springs in elevated areas within a region
   * and traces rivers downhill to lakes or oceans.
   */
  public generateRegionRivers(minX: number, minY: number, maxX: number, maxY: number, maxSprings = 6): void {
    const rng = createSeededRNG(this.seed + minX * 73856093 + minY * 19349663);
    const width = maxX - minX;
    const height = maxY - minY;
    let spawned = 0;

    for (let attempt = 0; attempt < 120 && spawned < maxSprings; attempt++) {
      const sx = minX + Math.floor(rng() * width);
      const sy = minY + Math.floor(rng() * height);
      const h = this.heightmap.getHeight(sx, sy);
      if (h >= 3) {
        const source: WaterSource = { x: sx, y: sy, z: h, type: "spring", flowRate: 1 };
        this.sources.push(source);
        this.traceRiver(source, 140);
        spawned++;
      }
    }
  }

  private traceRiver(source: WaterSource, maxSteps: number): void {
    let cx = source.x;
    let cy = source.y;
    const visited = new Set<string>();

    for (let step = 0; step < maxSteps; step++) {
      const k = this.key(cx, cy);
      if (visited.has(k)) break;
      visited.add(k);

      const currentH = this.heightmap.getHeight(cx, cy);
      if (currentH <= 0) {
        // Reached ocean/sea level
        this.waterMap.set(k, {
          x: cx,
          y: cy,
          surfaceZ: 0,
          depth: 1,
          flowDirection: "none",
          flowRate: source.flowRate,
          isLake: true,
        });
        break;
      }

      // Find lowest downhill neighbor
      let lowest: { x: number; y: number; dir: FlowDirection; h: number } | null = null;
      let lowestH = currentH;

      for (const n of NEIGHBORS) {
        const nx = cx + n.dx;
        const ny = cy + n.dy;
        if (visited.has(this.key(nx, ny))) continue;
        const nh = this.heightmap.getHeight(nx, ny);
        if (nh < lowestH) {
          lowestH = nh;
          lowest = { x: nx, y: ny, dir: n.dir, h: nh };
        }
      }

      // If no strictly lower neighbor, allow flowing to an equal-height unvisited neighbor
      if (!lowest) {
        for (const n of NEIGHBORS) {
          const nx = cx + n.dx;
          const ny = cy + n.dy;
          if (visited.has(this.key(nx, ny))) continue;
          const nh = this.heightmap.getHeight(nx, ny);
          if (nh === currentH) {
            lowest = { x: nx, y: ny, dir: n.dir, h: nh };
            break;
          }
        }
      }

      if (!lowest) {
        // Basin reached -> form a small lake
        this.formLake(cx, cy, currentH, 2);
        break;
      }

      const isWaterfall = currentH - lowest.h >= 2;
      this.waterMap.set(k, {
        x: cx,
        y: cy,
        surfaceZ: Math.max(0, currentH - 1),
        depth: 1,
        flowDirection: lowest.dir,
        flowRate: source.flowRate,
        isWaterfall,
      });

      cx = lowest.x;
      cy = lowest.y;
    }
  }

  private formLake(centerX: number, centerY: number, surfaceZ: number, radius: number): void {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy <= radius * radius) {
          const lx = centerX + dx;
          const ly = centerY + dy;
          const h = this.heightmap.getHeight(lx, ly);
          if (h <= surfaceZ) {
            this.waterMap.set(this.key(lx, ly), {
              x: lx,
              y: ly,
              surfaceZ: Math.max(0, h - 1),
              depth: 1,
              flowDirection: "none",
              flowRate: 0.5,
              isLake: true,
            });
          }
        }
      }
    }
  }

  public getWaterAt(x: number, y: number): WaterTile | undefined {
    return this.waterMap.get(this.key(x, y));
  }
}
