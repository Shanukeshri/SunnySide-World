import { fbm2D } from './rng';

export interface PlannedRealmVillage {
  id: number;
  name: string;
  centerX: number;
  centerY: number;
  halfW: number;
  halfH: number;
  padZ: number;
  seedOffset: number;
}

/**
 * 4 planned Realm Villages matching the original game's WorldManager.planRealmVillages()
 * (separated by 2–4 village equivalents, ~195–215 tiles apart).
 */
export const PLANNED_REALM_VILLAGES: PlannedRealmVillage[] = [
  { id: 1, name: 'Oakvale', centerX: 0, centerY: 0, halfW: 22, halfH: 18, padZ: 5, seedOffset: 0 },
  { id: 2, name: 'Riverwood', centerX: 180, centerY: -80, halfW: 20, halfH: 16, padZ: 5, seedOffset: 1111 },
  { id: 3, name: 'Sunhaven', centerX: 96, centerY: 192, halfW: 20, halfH: 16, padZ: 5, seedOffset: 2222 },
  { id: 4, name: 'Pinecrest', centerX: -192, centerY: 48, halfW: 20, halfH: 16, padZ: 6, seedOffset: 3333 },
];

export const HIGHWAY_LINKS: Array<[number, number]> = [
  [0, 1], // Oakvale <-> Riverwood
  [0, 2], // Oakvale <-> Sunhaven
  [0, 3], // Oakvale <-> Pinecrest
];

export function getDistanceToNearestRealmVillage(
  wx: number,
  wy: number,
  seed: number
): { village: PlannedRealmVillage; rawDist: number; organicDist: number } {
  let best = PLANNED_REALM_VILLAGES[0];
  let bestRaw = Infinity;
  for (const v of PLANNED_REALM_VILLAGES) {
    const d = Math.hypot(wx - v.centerX, wy - v.centerY);
    if (d < bestRaw) {
      bestRaw = d;
      best = v;
    }
  }
  const wobble = fbm2D(wx * 0.035, wy * 0.035, seed + 777, 2) * 5.5;
  return {
    village: best,
    rawDist: bestRaw,
    organicDist: Math.max(0, bestRaw + wobble),
  };
}

/**
 * Returns true if (wx, wy) lies on an inter-village highway connecting Oakvale to the realm villages.
 */
export function isPointOnRealmHighway(wx: number, wy: number, seed: number): boolean {
  const wobble = fbm2D(wx * 0.025, wy * 0.025, seed + 444, 2) * 3.5;

  for (const [ia, ib] of HIGHWAY_LINKS) {
    const a = PLANNED_REALM_VILLAGES[ia];
    const b = PLANNED_REALM_VILLAGES[ib];
    const vx = b.centerX - a.centerX;
    const vy = b.centerY - a.centerY;
    const lenSq = vx * vx + vy * vy;
    if (lenSq === 0) continue;

    const t = Math.max(0, Math.min(1, ((wx - a.centerX) * vx + (wy - a.centerY) * vy) / lenSq));
    const projX = a.centerX + t * vx;
    const projY = a.centerY + t * vy;
    const dist = Math.hypot(wx - projX, wy - projY);

    // Taper wobble near village centers so highways meet village roads cleanly
    const endFade = Math.min(1, Math.min(t, 1 - t) * 8);
    if (Math.abs(dist + wobble * endFade) < 1.25) {
      return true;
    }
  }
  return false;
}
