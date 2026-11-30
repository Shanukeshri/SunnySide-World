/**
 * HeightmapGenerator.ts - Multi-layer coherent noise heightmap generator.
 * Deterministic across chunk boundaries for any (x, y) world coordinate.
 */

export function createSeededRNG(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createCoherentNoise2D(seed: number): (x: number, y: number) => number {
  const perm: number[] = [];
  const rng = createSeededRNG(seed);
  for (let i = 0; i < 256; i++) perm[i] = Math.floor(rng() * 256);
  const p = [...perm, ...perm];

  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (t: number, a: number, b: number) => a + t * (b - a);
  const grad = (hash: number, x: number, y: number) => {
    const h = hash & 3;
    const u = h < 2 ? x : y;
    const v = h < 2 ? y : x;
    return (h & 1 ? -u : u) + (h & 2 ? -v : v);
  };

  return (x: number, y: number): number => {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = fade(xf);
    const v = fade(yf);
    const A = p[X] + Y;
    const B = p[X + 1] + Y;
    return lerp(
      v,
      lerp(u, grad(p[A], xf, yf), grad(p[B], xf - 1, yf)),
      lerp(u, grad(p[A + 1], xf, yf - 1), grad(p[B + 1], xf - 1, yf - 1)),
    );
  };
}

export interface HeightmapSample {
  height: number; // Discrete integer elevation 0..5
  rawHeight: number; // Continuous elevation before rounding
  continental: number;
  mountain: number;
  detail: number;
  moisture: number;
}

export class HeightmapGenerator {
  private continentalNoise: (x: number, y: number) => number;
  private mountainNoise: (x: number, y: number) => number;
  private detailNoise: (x: number, y: number) => number;
  private moistureNoise: (x: number, y: number) => number;
  private maxElevation: number;

  constructor(seed: number, maxElevation = 5) {
    this.continentalNoise = createCoherentNoise2D(seed + 101);
    this.mountainNoise = createCoherentNoise2D(seed + 202);
    this.detailNoise = createCoherentNoise2D(seed + 303);
    this.moistureNoise = createCoherentNoise2D(seed + 404);
    this.maxElevation = maxElevation;
  }

  public sample(x: number, y: number): HeightmapSample {
    const continental = this.continentalNoise(x * 0.008, y * 0.008);
    const mountainRaw = this.mountainNoise(x * 0.022, y * 0.022);
    // Ridged mountain noise for sharper peaks
    const mountain = Math.max(0, 1 - Math.abs(mountainRaw) * 2) * 0.6 + mountainRaw * 0.4;
    const detail = this.detailNoise(x * 0.08, y * 0.08);
    const moisture = (this.moistureNoise(x * 0.015, y * 0.015) + 1) * 0.5;

    // Combined elevation formula, shifted so plains sit around 1..2
    const rawHeight = 1.4 + continental * 2.4 + mountain * 2.2 + detail * 0.6;
    const height = Math.max(0, Math.min(this.maxElevation, Math.round(rawHeight)));

    return {
      height,
      rawHeight,
      continental,
      mountain,
      detail,
      moisture,
    };
  }

  public getHeight(x: number, y: number): number {
    return this.sample(x, y).height;
  }

  public generateHeightmap(startX: number, startY: number, width: number, height: number): number[][] {
    const map: number[][] = [];
    for (let dy = 0; dy < height; dy++) {
      const row: number[] = [];
      for (let dx = 0; dx < width; dx++) {
        row.push(this.getHeight(startX + dx, startY + dy));
      }
      map.push(row);
    }
    return map;
  }
}
