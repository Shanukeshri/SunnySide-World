/**
 * BiomeGenerator.ts - Classifies world coordinates into biomes using elevation & moisture.
 */

export type BiomeType = "ocean" | "beach" | "plains" | "forest" | "desert" | "hills" | "mountain";

export class BiomeGenerator {
  public getBiome(elevation: number, moisture: number): BiomeType {
    if (elevation <= 0) {
      return "ocean";
    }
    if (elevation === 1 && moisture < 0.28) {
      return "desert";
    }
    if (elevation === 1 && moisture < 0.35) {
      return "beach";
    }
    if (elevation >= 4) {
      return "mountain";
    }
    if (elevation === 3) {
      return "hills";
    }
    if (moisture >= 0.55) {
      return "forest";
    }
    return "plains";
  }
}
