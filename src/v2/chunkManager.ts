import {
  buildChunkMesh,
  ChunkMeshData,
  recalculateAffectedFaces,
  VoxelReadSource,
} from './chunkMesher';
import { VOXEL_CHUNK_SIZE } from './voxelChunk';

export interface FrustumCamera {
  x: number;
  y: number;
  zoom: number;
}

export interface CullingResult {
  visibleKeys: Set<string>;
  visibleMeshes: ChunkMeshData[];
  totalChunks: number;
  visibleChunks: number;
  frustumCulledChunks: number;
  distanceCulledChunks: number;
}

export interface OptimizationStats {
  loadedChunks: number;
  meshedChunks: number;
  visibleChunks: number;
  frustumCulledChunks: number;
  distanceCulledChunks: number;
  totalSolidBlocks: number;
  exposedBlocks: number;
  culledBlocks: number;
  blockCullRatio: number;
  rawExposedFaces: number;
  mergedQuads: number;
  mergeRatio: number;
  pendingMeshRebuilds: number;
  maxRenderDistanceChunks: number;
}

interface PendingMeshTask {
  cx: number;
  cy: number;
  key: string;
  priority: number; // lower = rebuilt sooner
}

/**
 * Owns chunk meshes, frustum/distance culling, dirty-chunk rebuilding,
 * and time-sliced asynchronous mesh generation.
 * Keeps rendering geometry cleanly separated from world voxel storage.
 */
export class ChunkManager {
  public readonly meshes = new Map<string, ChunkMeshData>();
  private readonly dirtyKeys = new Set<string>();
  private readonly pendingQueue: PendingMeshTask[] = [];
  private readonly pendingSet = new Set<string>();

  /** Maximum render distance in chunk units (Euclidean from camera chunk). */
  public maxRenderDistanceChunks = 6;

  private lastCulling: CullingResult = {
    visibleKeys: new Set(),
    visibleMeshes: [],
    totalChunks: 0,
    visibleChunks: 0,
    frustumCulledChunks: 0,
    distanceCulledChunks: 0,
  };

  /** Clears all cached meshes and queues (e.g. when world regenerates). */
  clear(): void {
    this.meshes.clear();
    this.dirtyKeys.clear();
    this.pendingQueue.length = 0;
    this.pendingSet.clear();
    this.lastCulling = {
      visibleKeys: new Set(),
      visibleMeshes: [],
      totalChunks: 0,
      visibleChunks: 0,
      frustumCulledChunks: 0,
      distanceCulledChunks: 0,
    };
  }

  getMesh(cx: number, cy: number): ChunkMeshData | undefined {
    return this.meshes.get(`${cx},${cy}`);
  }

  getMeshByKey(key: string): ChunkMeshData | undefined {
    return this.meshes.get(key);
  }

  /** Marks a chunk dirty and enqueues it for high-priority async rebuild. */
  markDirty(cx: number, cy: number, priority = 0): void {
    const key = `${cx},${cy}`;
    this.dirtyKeys.add(key);
    this.enqueue(cx, cy, priority);
  }

  markDirtyByKey(key: string, priority = 0): void {
    if (this.dirtyKeys.has(key) && this.pendingSet.has(key)) return;
    const [xs, ys] = key.split(',');
    const cx = Number(xs);
    const cy = Number(ys);
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
    this.markDirty(cx, cy, priority);
  }

  /**
   * Called when a single voxel at (x, y, z) is added, removed, or modified.
   * Performs O(1) incremental face-mask recalculation on only the affected block
   * and its 6 neighbors, then marks only affected chunks dirty for greedy re-merge.
   */
  onBlockChanged(source: VoxelReadSource, x: number, y: number, z: number): string[] {
    const affected = recalculateAffectedFaces(source, this.meshes, x, y, z);
    for (const key of affected) {
      this.markDirtyByKey(key, -100); // highest priority: instant feedback for player edits
    }
    return affected;
  }

  /** Ensures a chunk is queued for meshing if it hasn't been meshed yet. */
  private enqueue(cx: number, cy: number, priority: number): void {
    const key = `${cx},${cy}`;
    if (this.pendingSet.has(key)) {
      const existing = this.pendingQueue.find((t) => t.key === key);
      if (existing && priority < existing.priority) {
        existing.priority = priority;
      }
      return;
    }
    this.pendingSet.add(key);
    this.pendingQueue.push({ cx, cy, key, priority });
  }

  /** Synchronously builds or rebuilds a single chunk mesh immediately. */
  buildChunkMeshNow(cx: number, cy: number, source: VoxelReadSource): ChunkMeshData {
    const key = `${cx},${cy}`;
    const prev = this.meshes.get(key);
    const mesh = buildChunkMesh(cx, cy, source, prev?.revision ?? 0);
    this.meshes.set(key, mesh);
    this.dirtyKeys.delete(key);
    this.pendingSet.delete(key);
    return mesh;
  }

  /**
   * Drains pending mesh builds and dirty rebuilds within a millisecond time budget
   * so meshing massive worlds never causes frame drops.
   */
  processAsyncMeshing(
    source: VoxelReadSource,
    loadedChunkCoords: ReadonlyArray<readonly [number, number]>,
    camCenterCx: number,
    camCenterCy: number,
    timeBudgetMs = 3.0,
    maxImmediateDirty = 4,
  ): number {
    // Queue any loaded chunk that doesn't have a mesh yet
    for (const [cx, cy] of loadedChunkCoords) {
      const key = `${cx},${cy}`;
      if (!this.meshes.has(key) && !this.pendingSet.has(key)) {
        const dist = Math.hypot(cx - camCenterCx, cy - camCenterCy);
        this.enqueue(cx, cy, dist);
      }
    }

    if (this.pendingQueue.length === 0) return 0;

    // Sort by priority (player edits < 0 first, then nearest chunks to camera)
    this.pendingQueue.sort((a, b) => a.priority - b.priority);

    const tStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let built = 0;

    while (this.pendingQueue.length > 0) {
      const task = this.pendingQueue.shift()!;
      this.pendingSet.delete(task.key);

      if (!source.getVoxelChunk(task.cx, task.cy)) {
        this.dirtyKeys.delete(task.key);
        continue;
      }

      const prev = this.meshes.get(task.key);
      const mesh = buildChunkMesh(task.cx, task.cy, source, prev?.revision ?? 0);
      this.meshes.set(task.key, mesh);
      this.dirtyKeys.delete(task.key);
      built++;

      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - tStart;
      // Always finish urgent dirty edits up to maxImmediateDirty for crisp responsiveness
      if (elapsed >= timeBudgetMs && !(task.priority < 0 && built < maxImmediateDirty)) {
        break;
      }
    }

    return built;
  }

  /**
   * Performs both frustum culling (2.5D projected AABB) and distance culling
   * across all loaded chunk coordinates.
   */
  cullChunks(
    loadedChunkCoords: ReadonlyArray<readonly [number, number]>,
    cam: FrustumCamera,
    viewportW: number,
    viewportH: number,
    tileSize: number,
    heightStep: number,
  ): CullingResult {
    const chunkPixelSize = VOXEL_CHUNK_SIZE * tileSize;
    const halfW = viewportW / 2 / cam.zoom;
    const halfH = viewportH / 2 / cam.zoom;

    // Frustum bounds in world pixel space (with padding for elevated cliffs/props)
    const viewMinX = cam.x - halfW - tileSize * 2;
    const viewMaxX = cam.x + halfW + tileSize * 2;
    const viewMinY = cam.y - halfH - tileSize * 4;
    const viewMaxY = cam.y + halfH + tileSize * 8;

    const camChunkX = cam.x / chunkPixelSize;
    const camChunkY = cam.y / chunkPixelSize;

    // Ensure distance cull radius never clips chunks genuinely visible inside wide/zoomed-out viewports
    const viewportChunkRadius = Math.hypot(halfW, halfH) / chunkPixelSize + 1.5;
    const effectiveMaxDist = Math.max(this.maxRenderDistanceChunks, viewportChunkRadius);
    const maxDistSq = effectiveMaxDist * effectiveMaxDist;

    const visibleKeys = new Set<string>();
    const visibleMeshes: ChunkMeshData[] = [];
    let frustumCulled = 0;
    let distanceCulled = 0;

    for (const [cx, cy] of loadedChunkCoords) {
      const key = `${cx},${cy}`;
      const centerCx = cx + 0.5;
      const centerCy = cy + 0.5;

      // 1. Distance culling
      const dx = centerCx - camChunkX;
      const dy = centerCy - camChunkY;
      if (dx * dx + dy * dy > maxDistSq) {
        distanceCulled++;
        continue;
      }

      // 2. Frustum culling (2.5D projected AABB accounting for chunk minZ..maxZ)
      const mesh = this.meshes.get(key);
      const minZ = mesh ? mesh.bounds.minZ : 0;
      const maxZ = mesh ? mesh.bounds.maxZ : 16;

      const worldMinX = cx * chunkPixelSize;
      const worldMaxX = worldMinX + chunkPixelSize;
      // Highest blocks shift upward (-maxZ * heightStep), lowest sit at (-minZ * heightStep)
      const worldMinY = cy * chunkPixelSize - maxZ * heightStep;
      const worldMaxY = cy * chunkPixelSize + chunkPixelSize - minZ * heightStep;

      if (
        worldMaxX < viewMinX ||
        worldMinX > viewMaxX ||
        worldMaxY < viewMinY ||
        worldMinY > viewMaxY
      ) {
        frustumCulled++;
        continue;
      }

      visibleKeys.add(key);
      if (mesh) visibleMeshes.push(mesh);
    }

    this.lastCulling = {
      visibleKeys,
      visibleMeshes,
      totalChunks: loadedChunkCoords.length,
      visibleChunks: visibleKeys.size,
      frustumCulledChunks: frustumCulled,
      distanceCulledChunks: distanceCulled,
    };

    return this.lastCulling;
  }

  /** Aggregates live optimization metrics across all meshed chunks. */
  getStats(): OptimizationStats {
    let totalSolidBlocks = 0;
    let exposedBlocks = 0;
    let culledBlocks = 0;
    let rawExposedFaces = 0;
    let mergedQuads = 0;

    for (const mesh of this.meshes.values()) {
      totalSolidBlocks += mesh.stats.totalSolidBlocks;
      exposedBlocks += mesh.stats.exposedBlocks;
      culledBlocks += mesh.stats.culledBlocks;
      rawExposedFaces += mesh.stats.rawExposedFaces;
      mergedQuads += mesh.stats.mergedQuads;
    }

    return {
      loadedChunks: this.lastCulling.totalChunks,
      meshedChunks: this.meshes.size,
      visibleChunks: this.lastCulling.visibleChunks,
      frustumCulledChunks: this.lastCulling.frustumCulledChunks,
      distanceCulledChunks: this.lastCulling.distanceCulledChunks,
      totalSolidBlocks,
      exposedBlocks,
      culledBlocks,
      blockCullRatio: totalSolidBlocks > 0 ? culledBlocks / totalSolidBlocks : 0,
      rawExposedFaces,
      mergedQuads,
      mergeRatio: rawExposedFaces > 0 ? 1 - mergedQuads / rawExposedFaces : 0,
      pendingMeshRebuilds: this.pendingQueue.length,
      maxRenderDistanceChunks: this.maxRenderDistanceChunks,
    };
  }
}
