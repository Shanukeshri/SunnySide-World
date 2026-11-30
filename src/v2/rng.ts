/**
 * Deterministic hashing, 2D/3D noise, ridged noise, and domain warping
 * for Minecraft-like voxel world generation.
 */

export function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function hash2D(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ (seed | 0);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function hash3D(x: number, y: number, z: number, seed: number): number {
  let h =
    Math.imul(x | 0, 374761393) ^
    Math.imul(y | 0, 668265263) ^
    Math.imul(z | 0, 2147483647) ^
    (seed | 0);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function valueNoise2D(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const u = smoothstep(xf);
  const v = smoothstep(yf);

  const n00 = hash2D(xi, yi, seed);
  const n10 = hash2D(xi + 1, yi, seed);
  const n01 = hash2D(xi, yi + 1, seed);
  const n11 = hash2D(xi + 1, yi + 1, seed);

  const nx0 = lerp(n00, n10, u);
  const nx1 = lerp(n01, n11, u);
  return lerp(nx0, nx1, v) * 2 - 1; // [-1, 1]
}

export function fbm2D(
  x: number,
  y: number,
  seed: number,
  octaves = 4,
  lacunarity = 2.0,
  gain = 0.5
): number {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let maxAmp = 0;

  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, y * freq, seed + i * 1013) * amp;
    maxAmp += amp;
    amp *= gain;
    freq *= lacunarity;
  }

  return sum / maxAmp; // [-1, 1]
}

export function ridgedFbm2D(
  x: number,
  y: number,
  seed: number,
  octaves = 4,
  lacunarity = 2.0,
  gain = 0.5
): number {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let maxAmp = 0;

  for (let i = 0; i < octaves; i++) {
    const n = valueNoise2D(x * freq, y * freq, seed + i * 1013);
    const signal = 1.0 - Math.abs(n);
    sum += signal * signal * amp;
    maxAmp += amp;
    amp *= gain;
    freq *= lacunarity;
  }

  return sum / maxAmp; // [0, 1]
}

export function valueNoise3D(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = x - xi;
  const yf = y - yi;
  const zf = z - zi;

  const u = smoothstep(xf);
  const v = smoothstep(yf);
  const w = smoothstep(zf);

  const c000 = hash3D(xi, yi, zi, seed);
  const c100 = hash3D(xi + 1, yi, zi, seed);
  const c010 = hash3D(xi, yi + 1, zi, seed);
  const c110 = hash3D(xi + 1, yi + 1, zi, seed);
  const c001 = hash3D(xi, yi, zi + 1, seed);
  const c101 = hash3D(xi + 1, yi, zi + 1, seed);
  const c011 = hash3D(xi, yi + 1, zi + 1, seed);
  const c111 = hash3D(xi + 1, yi + 1, zi + 1, seed);

  const c00 = lerp(c000, c100, u);
  const c10 = lerp(c010, c110, u);
  const c01 = lerp(c001, c101, u);
  const c11 = lerp(c011, c111, u);

  const c0 = lerp(c00, c10, v);
  const c1 = lerp(c01, c11, v);

  return lerp(c0, c1, w) * 2 - 1; // [-1, 1]
}

export function fbm3D(
  x: number,
  y: number,
  z: number,
  seed: number,
  octaves = 3,
  lacunarity = 2.0,
  gain = 0.5
): number {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let maxAmp = 0;

  for (let i = 0; i < octaves; i++) {
    sum += valueNoise3D(x * freq, y * freq, z * freq, seed + i * 1013) * amp;
    maxAmp += amp;
    amp *= gain;
    freq *= lacunarity;
  }

  return sum / maxAmp; // [-1, 1]
}

export function domainWarp2D(
  x: number,
  y: number,
  seed: number,
  strength = 14
): [number, number] {
  const qx = fbm2D(x * 0.005, y * 0.005, seed, 2);
  const qy = fbm2D(x * 0.005 + 5.2, y * 0.005 + 1.3, seed + 101, 2);
  return [x + qx * strength, y + qy * strength];
}

export interface SeedStreams {
  terrain: number;
  continent: number;
  mountain: number;
  valley: number;
  biome: number;
  temperature: number;
  moisture: number;
  water: number;
  caves: number;
  ores: number;
  forest: number;
  settlement: number;
  variant: number;
  warp: number;
}

export function createSeedStreams(worldSeed: string | number): SeedStreams {
  const base = typeof worldSeed === 'number' ? worldSeed | 0 : hashString(worldSeed);
  return {
    terrain: base ^ 0x1a2b3c4d,
    continent: base ^ 0x2c3d4e5f,
    mountain: base ^ 0x3d4e5f60,
    valley: base ^ 0x4e5f6071,
    biome: base ^ 0x5f607182,
    temperature: base ^ 0x60718293,
    moisture: base ^ 0x718293a4,
    water: base ^ 0x8293a4b5,
    caves: base ^ 0x93a4b5c6,
    ores: base ^ 0xa4b5c6d7,
    forest: base ^ 0xb5c6d7e8,
    settlement: base ^ 0xc6d7e8f9,
    variant: base ^ 0xd7e8f90a,
    warp: base ^ 0xe8f90a1b,
  };
}
