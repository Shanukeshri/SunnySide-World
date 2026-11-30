/**
 * WaterFlow.ts - Dynamic water simulation for block-water interaction.
 * When a player places a block in a river channel, water redirects around
 * the obstruction or pools upstream.
 */

import { WaterTile, FlowDirection } from "./WaterTypes";

const CARDINAL_DIRS: { dx: number; dy: number; dir: FlowDirection }[] = [
  { dx: 0, dy: -1, dir: "north" },
  { dx: 0, dy: 1, dir: "south" },
  { dx: 1, dy: 0, dir: "east" },
  { dx: -1, dy: 0, dir: "west" },
];

export class WaterFlow {
  /**
   * Called when a solid block is placed at (bx, by, bz).
   * If water existed at (bx, by) at or below bz, redirects water to an adjacent open cell.
   */
  public static handleBlockPlaced(
    bx: number,
    by: number,
    bz: number,
    waterMap: Map<string, WaterTile>,
    isSolidAt: (x: number, y: number, z: number) => boolean,
    getElevationAt: (x: number, y: number) => number
  ): WaterTile[] {
    const key = `${bx},${by}`;
    const existing = waterMap.get(key);
    if (!existing || bz > existing.surfaceZ + 1) {
      return [];
    }

    // Remove water from obstructed cell
    waterMap.delete(key);
    const redirected: WaterTile[] = [];

    // Redirect to lowest unblocked adjacent cell
    let bestTarget: { x: number; y: number; dir: FlowDirection; elev: number } | null = null;
    for (const d of CARDINAL_DIRS) {
      const nx = bx + d.dx;
      const ny = by + d.dy;
      const elev = getElevationAt(nx, ny);
      if (!isSolidAt(nx, ny, existing.surfaceZ)) {
        if (!bestTarget || elev < bestTarget.elev) {
          bestTarget = { x: nx, y: ny, dir: d.dir, elev };
        }
      }
    }

    if (bestTarget) {
      const nKey = `${bestTarget.x},${bestTarget.y}`;
      if (!waterMap.has(nKey)) {
        const newTile: WaterTile = {
          x: bestTarget.x,
          y: bestTarget.y,
          surfaceZ: existing.surfaceZ,
          depth: existing.depth,
          flowDirection: bestTarget.dir,
          flowRate: existing.flowRate,
        };
        waterMap.set(nKey, newTile);
        redirected.push(newTile);
      }
    }

    return redirected;
  }
}
