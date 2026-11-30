/**
 * HouseGenerator.ts - Generates procedurally constructed houses using unified Placed3DBlock.
 * Maintains StructureIdentity so houses can be recognized as buildings while sharing
 * block placement, rendering, and collision logic with terrain.
 */

import { Placed3DBlock } from "../../game/GameTypes";
import { createBlock } from "../TerrainGenerator";
import { BUILDING_BLUEPRINTS, BlueprintKind } from "./BuildingBlueprints";

export interface StructureIdentity {
  id: string;
  kind: BlueprintKind;
  originX: number;
  originY: number;
  baseZ: number;
  width: number;
  depth: number;
  height: number;
  blockKeys: string[];
}

export class HouseGenerator {
  public static generateHouse(
    id: string,
    originX: number,
    originY: number,
    baseZ: number,
    kind: BlueprintKind
  ): { blocks: Placed3DBlock[]; identity: StructureIdentity } {
    const bp = BUILDING_BLUEPRINTS[kind];
    const blocks: Placed3DBlock[] = [];
    const blockKeys: string[] = [];

    const addBlock = (dx: number, dy: number, dz: number, mat: Placed3DBlock["material"]) => {
      const wx = originX + dx;
      const wy = originY + dy;
      const wz = baseZ + dz;
      const b = createBlock(wx, wy, wz, mat, false, `struct_${id}`);
      blocks.push(b);
      blockKeys.push(`${wx},${wy},${wz}`);
    };

    // 1. Foundation (dz = 0)
    for (let dy = 0; dy < bp.depth; dy++) {
      for (let dx = 0; dx < bp.width; dx++) {
        addBlock(dx, dy, 0, bp.foundationMaterial);
      }
    }

    // 2. Walls (dz = 1..height-1) with door & windows
    for (let dz = 1; dz < bp.height; dz++) {
      for (let dy = 0; dy < bp.depth; dy++) {
        for (let dx = 0; dx < bp.width; dx++) {
          const isPerimeter = dx === 0 || dx === bp.width - 1 || dy === 0 || dy === bp.depth - 1;
          if (!isPerimeter) continue;

          // Door opening
          if (dx === bp.doorOffset.dx && dy === bp.doorOffset.dy && dz <= 2) {
            continue;
          }

          // Windows on side walls at dz === 2
          const isWindow =
            dz === 2 &&
            ((dy === Math.floor(bp.depth / 2) && (dx === 0 || dx === bp.width - 1)) ||
              (dx === Math.floor(bp.width / 2) && dy === 0));

          addBlock(dx, dy, dz, isWindow ? bp.windowMaterial : bp.wallMaterial);
        }
      }
    }

    // 3. Roof (dz = height)
    for (let dy = 0; dy < bp.depth; dy++) {
      for (let dx = 0; dx < bp.width; dx++) {
        addBlock(dx, dy, bp.height, bp.roofMaterial);
      }
    }

    return {
      blocks,
      identity: {
        id,
        kind,
        originX,
        originY,
        baseZ,
        width: bp.width,
        depth: bp.depth,
        height: bp.height,
        blockKeys,
      },
    };
  }
}
