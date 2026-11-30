/**
 * BuildingBlueprints.ts - Library of procedural house blueprints built from unified blocks.
 */

import { BlockMaterial } from "../../game/GameTypes";

export type BlueprintKind = "wooden_cottage" | "stone_house" | "farmhouse" | "workshop";

export interface BlueprintBlock {
  dx: number;
  dy: number;
  dz: number;
  material: BlockMaterial;
}

export interface BuildingBlueprint {
  kind: BlueprintKind;
  width: number;
  depth: number;
  height: number;
  foundationMaterial: BlockMaterial;
  wallMaterial: BlockMaterial;
  roofMaterial: BlockMaterial;
  windowMaterial: BlockMaterial;
  doorOffset: { dx: number; dy: number };
}

export const BUILDING_BLUEPRINTS: Record<BlueprintKind, BuildingBlueprint> = {
  wooden_cottage: {
    kind: "wooden_cottage",
    width: 5,
    depth: 5,
    height: 3,
    foundationMaterial: "block_stone",
    wallMaterial: "block_wood",
    roofMaterial: "block_log",
    windowMaterial: "block_glass",
    doorOffset: { dx: 2, dy: 4 },
  },
  stone_house: {
    kind: "stone_house",
    width: 6,
    depth: 5,
    height: 3,
    foundationMaterial: "block_mossy_stone",
    wallMaterial: "block_brick",
    roofMaterial: "block_stone_slab",
    windowMaterial: "block_glass",
    doorOffset: { dx: 3, dy: 4 },
  },
  farmhouse: {
    kind: "farmhouse",
    width: 6,
    depth: 6,
    height: 3,
    foundationMaterial: "block_stone",
    wallMaterial: "block_plaster",
    roofMaterial: "block_wood",
    windowMaterial: "block_glass",
    doorOffset: { dx: 3, dy: 5 },
  },
  workshop: {
    kind: "workshop",
    width: 5,
    depth: 6,
    height: 3,
    foundationMaterial: "block_stone",
    wallMaterial: "block_log",
    roofMaterial: "block_stone_slab",
    windowMaterial: "block_glass",
    doorOffset: { dx: 2, dy: 5 },
  },
};
