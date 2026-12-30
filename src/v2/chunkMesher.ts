import { BlockType } from './types';
import {
  idToBlockType,
  localVoxelIndex,
  VOXEL_AIR_ID,
  VOXEL_CHUNK_SIZE,
  VOXEL_MAX_HEIGHT,
  VoxelChunkData,
} from './voxelChunk';

export type FaceDir = 'top' | 'bottom' | 'left' | 'right' | 'front' | 'back';

export const ALL_FACES: readonly FaceDir[] = [
  'top',
  'bottom',
  'left',
  'right',
  'front',
  'back',
];

export const FACE_NORMALS: Record<FaceDir, readonly [number, number, number]> = {
  top: [0, 0, 1],
  bottom: [0, 0, -1],
  right: [1, 0, 0],
  left: [-1, 0, 0],
  front: [0, 1, 0],
  back: [0, -1, 0],
};

/** Bit flags for the 6 exposed faces per voxel in a chunk's exposure mask. */
export const FACE_BIT: Record<FaceDir, number> = {
  top: 1 << 0,
  bottom: 1 << 1,
  left: 1 << 2,
  right: 1 << 3,
  front: 1 << 4,
  back: 1 << 5,
};

/**
 * Pure read interface over world voxel storage.
 * Keeps meshing 100% decoupled from rendering and mutable WorldV2 internals.
 */
export interface VoxelReadSource {
  getVoxelChunk(cx: number, cy: number): VoxelChunkData | undefined;
  getTypeId(x: number, y: number, z: number): number;
  isOpaque(x: number, y: number, z: number): boolean;
}

/**
 * A merged rectangular face emitted by the greedy mesher.
 * Coordinates (x, y, z) are in world-voxel space.
 * (w, h) are the merged rectangle dimensions in the face's (u, v) tangent plane:
 *   - top / bottom: u = X, v = Y  -> covers [x .. x+w-1] x [y .. y+h-1] at z
 *   - left / right: u = Y, v = Z  -> covers [y .. y+w-1] x [z .. z+h-1] at x
 *   - front / back: u = X, v = Z  -> covers [x .. x+w-1] x [z .. z+h-1] at y
 */
export interface GreedyQuad {
  face: FaceDir;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  typeId: number;
  blockType: BlockType;
  isPlayerBlock: boolean;
}

export interface ChunkMeshStats {
  totalSolidBlocks: number;
  exposedBlocks: number;
  culledBlocks: number;
  rawExposedFaces: number;
  mergedQuads: number;
  /** Fraction of faces eliminated by greedy merging (0..1). */
  mergeRatio: number;
  buildTimeMs: number;
}

export interface ChunkBounds {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface ChunkMeshData {
  cx: number;
  cy: number;
  key: string;
  revision: number;
  quadsByFace: Record<FaceDir, GreedyQuad[]>;
  /** Bitmask (6 bits) of exposed faces per voxel in this chunk (16x16x38 bytes). */
  faceMask: Uint8Array;
  bounds: ChunkBounds;
  stats: ChunkMeshStats;
}

/**
 * Checks whether a single face of block (x, y, z) is exposed to air or a transparent block.
 * Bottom boundary (z === 0) is considered occluded by bedrock unless explicitly exposed.
 */
export function isFaceExposed(
  source: VoxelReadSource,
  x: number,
  y: number,
  z: number,
  face: FaceDir,
): boolean {
  const [dx, dy, dz] = FACE_NORMALS[face];
  const nx = x + dx;
  const ny = y + dy;
  const nz = z + dz;
  if (nz < 0) return false;
  if (nz >= VOXEL_MAX_HEIGHT) return true;
  return !source.isOpaque(nx, ny, nz);
}

/**
 * Returns the 6-bit exposed-face mask for a block at (x, y, z).
 * Returns 0 if the block is air or completely enclosed by opaque neighbors.
 */
export function computeBlockFaceMask(
  source: VoxelReadSource,
  x: number,
  y: number,
  z: number,
): number {
  if (source.getTypeId(x, y, z) === VOXEL_AIR_ID) return 0;
  let mask = 0;
  if (!source.isOpaque(x, y, z + 1)) mask |= FACE_BIT.top;
  if (z > 0 && !source.isOpaque(x, y, z - 1)) mask |= FACE_BIT.bottom;
  if (!source.isOpaque(x - 1, y, z)) mask |= FACE_BIT.left;
  if (!source.isOpaque(x + 1, y, z)) mask |= FACE_BIT.right;
  if (!source.isOpaque(x, y + 1, z)) mask |= FACE_BIT.front;
  if (!source.isOpaque(x, y - 1, z)) mask |= FACE_BIT.back;
  return mask;
}

export function hasAnyExposedFace(
  source: VoxelReadSource,
  x: number,
  y: number,
  z: number,
): boolean {
  return computeBlockFaceMask(source, x, y, z) !== 0;
}

/**
 * Incremental face visibility update when a single block at (x, y, z) changes.
 * Only inspects (x, y, z) and its 6 immediate neighbors — O(1) work.
 * Returns the set of chunk keys whose face masks changed and require greedy re-merge.
 */
export function recalculateAffectedFaces(
  source: VoxelReadSource,
  meshes: Map<string, ChunkMeshData>,
  x: number,
  y: number,
  z: number,
): string[] {
  const affectedChunkKeys = new Set<string>();
  const offsets: ReadonlyArray<readonly [number, number, number]> = [
    [0, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
  ];

  for (const [dx, dy, dz] of offsets) {
    const nx = x + dx;
    const ny = y + dy;
    const nz = z + dz;
    if (nz < 0 || nz >= VOXEL_MAX_HEIGHT) continue;

    const ncx = Math.floor(nx / VOXEL_CHUNK_SIZE);
    const ncy = Math.floor(ny / VOXEL_CHUNK_SIZE);
    const key = `${ncx},${ncy}`;
    const mesh = meshes.get(key);
    if (!mesh) {
      affectedChunkKeys.add(key);
      continue;
    }

    const lx = nx - ncx * VOXEL_CHUNK_SIZE;
    const ly = ny - ncy * VOXEL_CHUNK_SIZE;
    const idx = localVoxelIndex(lx, ly, nz);
    const prevMask = mesh.faceMask[idx];
    const nextMask = computeBlockFaceMask(source, nx, ny, nz);

    if (prevMask !== nextMask) {
      mesh.faceMask[idx] = nextMask;
      affectedChunkKeys.add(key);
    } else if (dx === 0 && dy === 0 && dz === 0) {
      // Type or state of the modified block itself may have changed
      affectedChunkKeys.add(key);
    }
  }

  return Array.from(affectedChunkKeys);
}

/** Packs block typeId and isPlayerBlock flag into a single integer compatibility key. */
function packCompatKey(typeId: number, isPlayerBlock: boolean): number {
  return typeId === VOXEL_AIR_ID ? 0 : (typeId << 1) | (isPlayerBlock ? 1 : 0);
}

// Reusable scratch buffer for greedy meshing slices (max 16 x 38 = 608 entries)
const SLICE_SCRATCH = new Int32Array(VOXEL_CHUNK_SIZE * VOXEL_MAX_HEIGHT);

/**
 * Builds a greedy-meshed representation for a single chunk (cx, cy).
 * - Checks all 6 neighbors (including cross-chunk neighbors) for visibility.
 * - Completely skips all enclosed blocks (0 faces emitted) while leaving world data intact.
 * - Merges adjacent compatible exposed faces into maximal rectangular GreedyQuads.
 */
export function buildChunkMesh(
  cx: number,
  cy: number,
  source: VoxelReadSource,
  prevRevision = 0,
): ChunkMeshData {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const key = `${cx},${cy}`;
  const chunk = source.getVoxelChunk(cx, cy);
  const worldX0 = cx * VOXEL_CHUNK_SIZE;
  const worldY0 = cy * VOXEL_CHUNK_SIZE;

  const faceMask = new Uint8Array(VOXEL_CHUNK_SIZE * VOXEL_CHUNK_SIZE * VOXEL_MAX_HEIGHT);
  const quadsByFace: Record<FaceDir, GreedyQuad[]> = {
    top: [],
    bottom: [],
    left: [],
    right: [],
    front: [],
    back: [],
  };

  if (!chunk || chunk.solidCount === 0) {
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      cx,
      cy,
      key,
      revision: prevRevision + 1,
      quadsByFace,
      faceMask,
      bounds: {
        minX: worldX0,
        minY: worldY0,
        minZ: 0,
        maxX: worldX0 + VOXEL_CHUNK_SIZE,
        maxY: worldY0 + VOXEL_CHUNK_SIZE,
        maxZ: 0,
      },
      stats: {
        totalSolidBlocks: 0,
        exposedBlocks: 0,
        culledBlocks: 0,
        rawExposedFaces: 0,
        mergedQuads: 0,
        mergeRatio: 0,
        buildTimeMs: t1 - t0,
      },
    };
  }

  // Fetch neighbor chunks once to eliminate per-voxel Map lookups
  const chunkE = source.getVoxelChunk(cx + 1, cy);
  const chunkW = source.getVoxelChunk(cx - 1, cy);
  const chunkS = source.getVoxelChunk(cx, cy + 1);
  const chunkN = source.getVoxelChunk(cx, cy - 1);

  const isNeighborOpaque = (lx: number, ly: number, z: number): boolean => {
    if (z < 0) return true; // bottom floor occluded
    if (z >= VOXEL_MAX_HEIGHT) return false;
    if (lx < 0) return chunkW ? chunkW.opaqueFlags[localVoxelIndex(VOXEL_CHUNK_SIZE - 1, ly, z)] === 1 : false;
    if (lx >= VOXEL_CHUNK_SIZE) return chunkE ? chunkE.opaqueFlags[localVoxelIndex(0, ly, z)] === 1 : false;
    if (ly < 0) return chunkN ? chunkN.opaqueFlags[localVoxelIndex(lx, VOXEL_CHUNK_SIZE - 1, z)] === 1 : false;
    if (ly >= VOXEL_CHUNK_SIZE) return chunkS ? chunkS.opaqueFlags[localVoxelIndex(lx, 0, z)] === 1 : false;
    return chunk.opaqueFlags[localVoxelIndex(lx, ly, z)] === 1;
  };

  // Pass 1: Compute 6-face visibility mask and skip completely enclosed blocks
  let exposedBlocks = 0;
  let rawExposedFaces = 0;
  const maxZ = Math.min(VOXEL_MAX_HEIGHT - 1, Math.max(0, chunk.maxZ));

  for (let z = Math.max(0, chunk.minZ); z <= maxZ; z++) {
    for (let ly = 0; ly < VOXEL_CHUNK_SIZE; ly++) {
      for (let lx = 0; lx < VOXEL_CHUNK_SIZE; lx++) {
        const idx = localVoxelIndex(lx, ly, z);
        if (chunk.typeIds[idx] === VOXEL_AIR_ID) continue;

        let mask = 0;
        if (!isNeighborOpaque(lx, ly, z + 1)) { mask |= FACE_BIT.top; rawExposedFaces++; }
        if (z > 0 && !isNeighborOpaque(lx, ly, z - 1)) { mask |= FACE_BIT.bottom; rawExposedFaces++; }
        if (!isNeighborOpaque(lx - 1, ly, z)) { mask |= FACE_BIT.left; rawExposedFaces++; }
        if (!isNeighborOpaque(lx + 1, ly, z)) { mask |= FACE_BIT.right; rawExposedFaces++; }
        if (!isNeighborOpaque(lx, ly + 1, z)) { mask |= FACE_BIT.front; rawExposedFaces++; }
        if (!isNeighborOpaque(lx, ly - 1, z)) { mask |= FACE_BIT.back; rawExposedFaces++; }

        if (mask !== 0) {
          faceMask[idx] = mask;
          exposedBlocks++;
        }
      }
    }
  }

  const totalSolidBlocks = chunk.solidCount;
  const culledBlocks = Math.max(0, totalSolidBlocks - exposedBlocks);

  // Helper to run 2D greedy rectangle merging on a slice of width uSize x height vSize
  const emitGreedySlice = (
    face: FaceDir,
    uSize: number,
    vSize: number,
    toWorldCoords: (u: number, v: number) => [number, number, number],
  ): void => {
    const out = quadsByFace[face];
    for (let v = 0; v < vSize; v++) {
      const rowOffset = v * uSize;
      for (let u = 0; u < uSize; ) {
        const compat = SLICE_SCRATCH[rowOffset + u];
        if (compat === 0) {
          u++;
          continue;
        }
        // Expand width along U
        let w = 1;
        while (u + w < uSize && SLICE_SCRATCH[rowOffset + u + w] === compat) {
          w++;
        }
        // Expand height along V
        let h = 1;
        outer: while (v + h < vSize) {
          const nextRow = (v + h) * uSize;
          for (let k = 0; k < w; k++) {
            if (SLICE_SCRATCH[nextRow + u + k] !== compat) break outer;
          }
          h++;
        }
        // Clear consumed cells
        for (let dv = 0; dv < h; dv++) {
          const r = (v + dv) * uSize;
          for (let du = 0; du < w; du++) {
            SLICE_SCRATCH[r + u + du] = 0;
          }
        }
        const typeId = compat >>> 1;
        const blockType = idToBlockType(typeId);
        if (blockType) {
          const [wx, wy, wz] = toWorldCoords(u, v);
          out.push({
            face,
            x: wx,
            y: wy,
            z: wz,
            w,
            h,
            typeId,
            blockType,
            isPlayerBlock: (compat & 1) === 1,
          });
        }
        u += w;
      }
    }
  };

  // Pass 2: Greedy merge for TOP (+Z) and BOTTOM (-Z) slices (u = lx, v = ly)
  const sliceLenXY = VOXEL_CHUNK_SIZE * VOXEL_CHUNK_SIZE;
  for (let z = Math.max(0, chunk.minZ); z <= maxZ; z++) {
    // TOP
    let anyTop = false;
    for (let ly = 0; ly < VOXEL_CHUNK_SIZE; ly++) {
      for (let lx = 0; lx < VOXEL_CHUNK_SIZE; lx++) {
        const idx = localVoxelIndex(lx, ly, z);
        if ((faceMask[idx] & FACE_BIT.top) !== 0) {
          SLICE_SCRATCH[ly * VOXEL_CHUNK_SIZE + lx] = packCompatKey(
            chunk.typeIds[idx],
            chunk.sourceFlags[idx] === 2,
          );
          anyTop = true;
        } else {
          SLICE_SCRATCH[ly * VOXEL_CHUNK_SIZE + lx] = 0;
        }
      }
    }
    if (anyTop) {
      emitGreedySlice('top', VOXEL_CHUNK_SIZE, VOXEL_CHUNK_SIZE, (u, v) => [worldX0 + u, worldY0 + v, z]);
    }

    // BOTTOM
    if (z > 0) {
      let anyBot = false;
      for (let ly = 0; ly < VOXEL_CHUNK_SIZE; ly++) {
        for (let lx = 0; lx < VOXEL_CHUNK_SIZE; lx++) {
          const idx = localVoxelIndex(lx, ly, z);
          if ((faceMask[idx] & FACE_BIT.bottom) !== 0) {
            SLICE_SCRATCH[ly * VOXEL_CHUNK_SIZE + lx] = packCompatKey(
              chunk.typeIds[idx],
              chunk.sourceFlags[idx] === 2,
            );
            anyBot = true;
          } else {
            SLICE_SCRATCH[ly * VOXEL_CHUNK_SIZE + lx] = 0;
          }
        }
      }
      if (anyBot) {
        emitGreedySlice('bottom', VOXEL_CHUNK_SIZE, VOXEL_CHUNK_SIZE, (u, v) => [worldX0 + u, worldY0 + v, z]);
      }
    }
  }
  void sliceLenXY;

  // Pass 3: Greedy merge for FRONT (+Y) and BACK (-Y) slices (u = lx, v = z)
  const heightSpan = maxZ + 1;
  for (let ly = 0; ly < VOXEL_CHUNK_SIZE; ly++) {
    let anyFront = false;
    for (let z = 0; z < heightSpan; z++) {
      for (let lx = 0; lx < VOXEL_CHUNK_SIZE; lx++) {
        const idx = localVoxelIndex(lx, ly, z);
        if ((faceMask[idx] & FACE_BIT.front) !== 0) {
          SLICE_SCRATCH[z * VOXEL_CHUNK_SIZE + lx] = packCompatKey(
            chunk.typeIds[idx],
            chunk.sourceFlags[idx] === 2,
          );
          anyFront = true;
        } else {
          SLICE_SCRATCH[z * VOXEL_CHUNK_SIZE + lx] = 0;
        }
      }
    }
    if (anyFront) {
      emitGreedySlice('front', VOXEL_CHUNK_SIZE, heightSpan, (u, v) => [worldX0 + u, worldY0 + ly, v]);
    }

    let anyBack = false;
    for (let z = 0; z < heightSpan; z++) {
      for (let lx = 0; lx < VOXEL_CHUNK_SIZE; lx++) {
        const idx = localVoxelIndex(lx, ly, z);
        if ((faceMask[idx] & FACE_BIT.back) !== 0) {
          SLICE_SCRATCH[z * VOXEL_CHUNK_SIZE + lx] = packCompatKey(
            chunk.typeIds[idx],
            chunk.sourceFlags[idx] === 2,
          );
          anyBack = true;
        } else {
          SLICE_SCRATCH[z * VOXEL_CHUNK_SIZE + lx] = 0;
        }
      }
    }
    if (anyBack) {
      emitGreedySlice('back', VOXEL_CHUNK_SIZE, heightSpan, (u, v) => [worldX0 + u, worldY0 + ly, v]);
    }
  }

  // Pass 4: Greedy merge for RIGHT (+X) and LEFT (-X) slices (u = ly, v = z)
  for (let lx = 0; lx < VOXEL_CHUNK_SIZE; lx++) {
    let anyRight = false;
    for (let z = 0; z < heightSpan; z++) {
      for (let ly = 0; ly < VOXEL_CHUNK_SIZE; ly++) {
        const idx = localVoxelIndex(lx, ly, z);
        if ((faceMask[idx] & FACE_BIT.right) !== 0) {
          SLICE_SCRATCH[z * VOXEL_CHUNK_SIZE + ly] = packCompatKey(
            chunk.typeIds[idx],
            chunk.sourceFlags[idx] === 2,
          );
          anyRight = true;
        } else {
          SLICE_SCRATCH[z * VOXEL_CHUNK_SIZE + ly] = 0;
        }
      }
    }
    if (anyRight) {
      emitGreedySlice('right', VOXEL_CHUNK_SIZE, heightSpan, (u, v) => [worldX0 + lx, worldY0 + u, v]);
    }

    let anyLeft = false;
    for (let z = 0; z < heightSpan; z++) {
      for (let ly = 0; ly < VOXEL_CHUNK_SIZE; ly++) {
        const idx = localVoxelIndex(lx, ly, z);
        if ((faceMask[idx] & FACE_BIT.left) !== 0) {
          SLICE_SCRATCH[z * VOXEL_CHUNK_SIZE + ly] = packCompatKey(
            chunk.typeIds[idx],
            chunk.sourceFlags[idx] === 2,
          );
          anyLeft = true;
        } else {
          SLICE_SCRATCH[z * VOXEL_CHUNK_SIZE + ly] = 0;
        }
      }
    }
    if (anyLeft) {
      emitGreedySlice('left', VOXEL_CHUNK_SIZE, heightSpan, (u, v) => [worldX0 + lx, worldY0 + u, v]);
    }
  }

  const mergedQuads =
    quadsByFace.top.length +
    quadsByFace.bottom.length +
    quadsByFace.left.length +
    quadsByFace.right.length +
    quadsByFace.front.length +
    quadsByFace.back.length;

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    cx,
    cy,
    key,
    revision: prevRevision + 1,
    quadsByFace,
    faceMask,
    bounds: {
      minX: worldX0,
      minY: worldY0,
      minZ: Math.max(0, chunk.minZ),
      maxX: worldX0 + VOXEL_CHUNK_SIZE,
      maxY: worldY0 + VOXEL_CHUNK_SIZE,
      maxZ: maxZ + 1,
    },
    stats: {
      totalSolidBlocks,
      exposedBlocks,
      culledBlocks,
      rawExposedFaces,
      mergedQuads,
      mergeRatio: rawExposedFaces > 0 ? 1 - mergedQuads / rawExposedFaces : 0,
      buildTimeMs: t1 - t0,
    },
  };
}
