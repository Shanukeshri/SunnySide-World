/**
 * WaterTypes.ts - Data structures for the separate fluid/water layer.
 */

export type FlowDirection =
  | "north"
  | "south"
  | "east"
  | "west"
  | "northeast"
  | "northwest"
  | "southeast"
  | "southwest"
  | "none";

export interface WaterSource {
  x: number;
  y: number;
  z: number;
  type: "spring" | "lake" | "ocean";
  flowRate: number;
}

export interface WaterTile {
  x: number;
  y: number;
  surfaceZ: number;
  depth: number;
  flowDirection: FlowDirection;
  flowRate: number;
  isWaterfall?: boolean;
  isLake?: boolean;
}
