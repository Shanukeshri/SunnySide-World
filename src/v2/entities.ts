import { SPRINT_SPEED, SWIM_MULTIPLIER, WALK_SPEED } from '../game/MovementConstants';
import { Animal } from '../lifeforms/Animal';
import { EnvironmentDetector } from '../lifeforms/EnvironmentDetector';
import { LifeformRenderer, HUMAN_ANIMATIONS } from '../lifeforms/LifeformRenderer';
import { NPC, NPCRole } from '../lifeforms/NPC';
import { Player } from '../lifeforms/Player';
import { SPECIES_CONFIGS } from '../lifeforms/speciesConfig';
import { EnvironmentInfo, EnvironmentType, HeartParticle, SpeciesType } from '../lifeforms/types';
import { BLOCK_DEFS } from './blocks';
import { compute8DirAngle, HIT_CONE_HALF_ARC_RAD, HIT_CONE_RADIUS, isTargetInHitCone } from './items';
import { WorldV2 } from './world';

export interface V2RemotePlayer {
  sessionId: string;
  name: string;
  hairstyle: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  facing: 'LEFT' | 'RIGHT';
  isMoving: boolean;
  isSprinting: boolean;
  behaviorState: 'IDLE' | 'WALK' | 'WORKING' | 'ATTACK';
  actionTimer: number;
  animTime: number;
  entity: Player;
}

/**
 * Adapts the original game's EnvironmentDetector to query WorldV2's
 * 2.5D terrain, bridges, water, fences, and solid props.
 */
export class V2EnvironmentDetector extends EnvironmentDetector {
  constructor(private world: WorldV2) {
    super(
      {
        seed: 1,
        width: 1,
        height: 1,
        grid: [[{ terrain: 'grass', isRoad: false, isRoadReserved: false, isWater: false, isFarm: false, blocked: false }]],
        houses: [],
        farms: [],
        farmObjects: [],
        wells: [],
        trees: [],
        bushes: [],
        decorations: [],
        waterBodies: [],
        validation: {} as any,
      },
      0,
      0
    );
  }

  public override isWalkable(x: number, y: number, allowWater = false, waterOnly = false): boolean {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    const cell = this.world.getTerrainCell(tx, ty);
    if (!cell) return false;

    const topZ = this.world.blockMap.getColumnTopZ(tx, ty);
    const topBlock = topZ >= 0 ? this.world.blockMap.getBlock(tx, ty, topZ) : undefined;
    const surf = this.world.getSurfaceAt(tx, ty);

    const isWater = surf.hasWater && cell.waterType !== 'none';
    if (waterOnly) return isWater;
    if (isWater && !allowWater) return false;

    if (topBlock && !BLOCK_DEFS[topBlock.type].walkableTop) {
      return false;
    }

    // Check solid props across nearby chunks (houses, trees, pillars, windmills)
    const cx = Math.floor(tx / 16);
    const cy = Math.floor(ty / 16);
    for (let dcy = -1; dcy <= 1; dcy++) {
      for (let dcx = -1; dcx <= 1; dcx++) {
        const chunk = this.world.chunks.get(`${cx + dcx},${cy + dcy}`);
        if (!chunk) continue;
        for (const prop of chunk.props) {
          if (!prop.solid) continue;
          if (prop.type === 'house') {
            const tw = (prop.w || 100) / 16;
            const th = (prop.h || 76) / 16;
            const halfW = tw * 0.44;
            const botY = prop.y + 0.5 + th * (1 - (prop.anchorY || 0.9)) - 0.12;
            const depth = Math.min(2.1, th * 0.42);
            const topY = botY - depth;
            if (Math.abs(x - (prop.x + 0.5)) < halfW && y >= topY && y <= botY) {
              return false;
            }
          } else if (prop.type === 'windmill') {
            const tw = (prop.w || 64) / 16;
            const th = (prop.h || 64) / 16;
            const halfW = tw * 0.34;
            const botY = prop.y + 0.5 + th * (1 - (prop.anchorY || 0.9)) - 0.1;
            const topY = botY - 1.5;
            if (Math.abs(x - (prop.x + 0.5)) < halfW && y >= topY && y <= botY) {
              return false;
            }
          } else if (prop.type.includes('tree') || prop.type === 'conifer') {
            // 2.5D trunk base footprint: allows walking behind the upper canopy
            if (Math.abs(x - (prop.x + 0.5)) < 0.36 && y >= prop.y + 0.25 && y <= prop.y + 0.68) {
              return false;
            }
          } else {
            const halfW = Math.max(0.28, Math.min(0.9, ((prop.w || 16) / 16) * 0.38));
            const halfD = Math.max(0.22, halfW * 0.65);
            const nx = (x - (prop.x + 0.5)) / halfW;
            const ny = (y - (prop.y + 0.5)) / halfD;
            if (nx * nx + ny * ny < 1.0) {
              return false;
            }
          }
        }
      }
    }

    return true;
  }

  public override getEnvironmentAt(x: number, y: number): EnvironmentInfo {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    const cell = this.world.getTerrainCell(tx, ty);
    const isWater = Boolean(cell && cell.waterLevel > 0);
    const isGrass = Boolean(cell && !isWater && (cell.biome === 'lush_meadow' || cell.biome === 'autumn_forest'));
    let type: EnvironmentType = 'GRASSLAND';
    if (isWater) type = 'WATER';
    else if (cell?.biome === 'autumn_forest') type = 'JUNGLE';
    return {
      grass: isGrass,
      water: isWater,
      village: false,
      denseTrees: cell?.biome === 'autumn_forest',
      type,
      isWalkable: this.isWalkable(x, y),
      hasGrass: isGrass,
      treeDensity: cell?.biome === 'autumn_forest' ? 0.6 : 0.1,
      distToVillageCenter: 20,
    };
  }
}

function seededRand(seed: number, step: number): number {
  let h = (seed * 374761393 + step * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface V2VfxParticle {
  id: number;
  stripId: string;
  x: number;
  y: number;
  z: number;
  frame: number;
  totalFrames: number;
  timer: number;
  speed: number;
  scale: number;
}

export interface V2Coracle {
  id: string;
  x: number;
  y: number;
  z: number;
  facing: 'LEFT' | 'RIGHT';
  occupiedBy?: string;
}

export interface V2Bird {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  frame: number;
  timer: number;
  stateTimer: number;
  isIdle: boolean;
}

export interface V2Enemy {
  id: number;
  type: 'slime' | 'goblin' | 'skeleton' | 'wolf';
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  state: 'IDLE' | 'PATROL' | 'CHASE' | 'ATTACK' | 'DEAD';
  patrolTimer: number;
  attackCooldown: number;
  attackAnimTimer?: number;
  hurtTimer: number;
  deathTimer: number;
  facing: 'LEFT' | 'RIGHT';
  frame: number;
  frameTimer: number;
  lastAnimState?: string;
}

export interface EnemyAnimSpec {
  stripKey: string;
  totalFrames: number;
  speed: number;
  loop: boolean;
}

const GOBLIN_ANIMS: Record<string, EnemyAnimSpec> = {
  DEAD: { stripKey: 'goblin_death', totalFrames: 9, speed: 0.09, loop: false },
  HURT: { stripKey: 'goblin_hurt', totalFrames: 8, speed: 0.075, loop: true },
  ATTACK: { stripKey: 'goblin_attack', totalFrames: 9, speed: 0.07, loop: false },
  CHASE: { stripKey: 'goblin_run', totalFrames: 8, speed: 0.08, loop: true },
  PATROL: { stripKey: 'goblin_walk', totalFrames: 8, speed: 0.1, loop: true },
  IDLE: { stripKey: 'goblin_idle', totalFrames: 8, speed: 0.13, loop: true },
};

const SKELETON_ANIMS: Record<string, EnemyAnimSpec> = {
  DEAD: { stripKey: 'skeleton_death', totalFrames: 10, speed: 0.09, loop: false },
  HURT: { stripKey: 'skeleton_hurt', totalFrames: 7, speed: 0.075, loop: true },
  ATTACK: { stripKey: 'skeleton_attack', totalFrames: 7, speed: 0.075, loop: false },
  CHASE: { stripKey: 'skeleton_walk', totalFrames: 8, speed: 0.08, loop: true },
  PATROL: { stripKey: 'skeleton_walk', totalFrames: 8, speed: 0.11, loop: true },
  IDLE: { stripKey: 'skeleton_idle', totalFrames: 6, speed: 0.14, loop: true },
};

export function getEnemyAnimSpec(en: Pick<V2Enemy, 'type' | 'state' | 'hurtTimer'>): { key: string; spec: EnemyAnimSpec } {
  const table = en.type === 'skeleton' ? SKELETON_ANIMS : GOBLIN_ANIMS;
  const key =
    en.state === 'DEAD'
      ? 'DEAD'
      : en.hurtTimer > 0
      ? 'HURT'
      : en.state === 'ATTACK'
      ? 'ATTACK'
      : en.state === 'CHASE'
      ? 'CHASE'
      : en.state === 'PATROL'
      ? 'PATROL'
      : 'IDLE';
  return { key, spec: table[key] || table.IDLE };
}

export type V2ToolType = 'axe' | 'pickaxe' | 'sword' | 'shovel' | 'water' | 'rod' | 'hammer' | 'carry';

export class EntityManagerV2 {
  public detector: V2EnvironmentDetector;
  public lifeformRenderer = new LifeformRenderer();
  public playerEntity: Player;
  public remotePlayers = new Map<string, V2RemotePlayer>();
  public animals: Animal[] = [];
  public npcs: NPC[] = [];
  public enemies: V2Enemy[] = [];
  public birds: V2Bird[] = [];
  public coracles: V2Coracle[] = [];
  private nextCoracleId = 1;
  private boatWakeTimer = 0;
  public vfx: V2VfxParticle[] = [];
  public particles: HeartParticle[] = [];

  // Visual Z-smoothing & gravity physics per entity id
  private visualZ = new Map<number, number>();
  private verticalVel = new Map<number, number>();
  private nextEntityId = 1;
  private nextParticleId = 1;
  private spawnedChunks = new Set<string>();
  private playerActionTimer = 0;
  private playerActionName = 'IDLE';
  private lastPlayerAnimAction = 'IDLE';
  private runDustTimer = 0;
  private wasJumping = false;
  private nightSpawnTimer = 0;
  public activeTool: V2ToolType = 'hammer';
  public facingAngle = 0; // Quantized 8-direction instantaneous movement angle (radians)
  public fishingState: 'NONE' | 'CASTING' | 'WAITING' | 'REELING' | 'CAUGHT' = 'NONE';
  public fishingTimer = 0;
  public fishingBobber: { x: number; y: number; z: number } | null = null;
  public rollTimer = 0;
  public rollCooldown = 0;
  public hurtTimer = 0;
  public isDead = false;
  public deathTimer = 0;
  public isDowned = false;
  public downedTimer = 0;
  public stuckTimer = 0;
  public footstepTimer = 0;
  public onPlayerDied?: () => void;
  public onPlayerHurt?: () => void;
  public onShieldBlock?: () => void;
  public onFootstep?: (surface: 'grass' | 'dirt' | 'sand' | 'water' | 'wood') => void;
  public onFishCaught?: (x: number, y: number, z: number) => void;
  public onFishBite?: () => void;
  public onEnemyKilled?: (en: V2Enemy, z: number) => void;
  public onAnimalHunted?: (species: string, x: number, y: number, z: number) => void;
  public onInteractNpc?: (npc: NPC) => void;

  // Compatibility state for HUD & networking
  public player = {
    id: 'local',
    name: 'Explorer',
    hairstyle: 'curlyhair',
    x: 18.5,
    y: 12.5,
    z: 3,
    vx: 0,
    vy: 0,
    facing: 'RIGHT' as 'LEFT' | 'RIGHT',
    health: 100,
    maxHealth: 100,
    hunger: 100,
    maxHunger: 100,
    stamina: 100,
    maxStamina: 100,
    isSprinting: false,
    inWater: false,
    inBoat: false,
    activeBoatId: null as string | null,
    wood: 12,
    stone: 8,
    food: 5,
  };

  constructor(world: WorldV2) {
    this.detector = new V2EnvironmentDetector(world);
    const spawn = this.findSafeSpawn(world, 18, 12);
    this.playerEntity = new Player(
      this.nextEntityId++,
      SPECIES_CONFIGS.player,
      spawn.x,
      spawn.y,
      'curlyhair'
    );
    this.visualZ.set(this.playerEntity.id, spawn.z);
    this.syncPlayerMirror(spawn.z);
  }

  private syncPlayerMirror(z: number): void {
    this.player.x = this.playerEntity.position.x;
    this.player.y = this.playerEntity.position.y;
    this.player.z = z;
    this.player.facing = this.playerEntity.anim.flipX ? 'LEFT' : 'RIGHT';
    this.player.health = this.playerEntity.health;
  }

  public getGroundZ(x: number, y: number, world: WorldV2): number {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    const cell = world.getTerrainCell(tx, ty);
    const surf = world.getSurfaceAt(tx, ty);
    if (surf.surfaceZ >= 0) return surf.surfaceZ;
    return cell ? (cell.waterLevel > 0 ? cell.waterLevel : cell.height) : 3;
  }

  public getVisualZ(entityId: number, x: number, y: number, world: WorldV2): number {
    const cached = this.visualZ.get(entityId);
    if (cached !== undefined) return cached;
    return this.getGroundZ(x, y, world);
  }

  public spawnCoracle(x: number, y: number, z: number): V2Coracle {
    const boat: V2Coracle = {
      id: `coracle_${this.nextCoracleId++}`,
      x,
      y,
      z,
      facing: 'RIGHT',
    };
    this.coracles.push(boat);
    return boat;
  }

  public removeCoracle(id: string): V2Coracle | null {
    const idx = this.coracles.findIndex((c) => c.id === id);
    if (idx < 0) return null;
    const [removed] = this.coracles.splice(idx, 1);
    return removed;
  }

  public findNearestCoracle(x: number, y: number, maxDist = 2.6): V2Coracle | null {
    let best: V2Coracle | null = null;
    let bestD = maxDist;
    for (const c of this.coracles) {
      const d = Math.hypot(c.x - x, c.y - y);
      if (d <= bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  public findNearestWaterTile(x: number, y: number, world: WorldV2, maxRadius = 2): { tx: number; ty: number; waterLevel: number } | null {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    let best: { tx: number; ty: number; waterLevel: number } | null = null;
    let bestD = Infinity;
    for (let dy = -maxRadius; dy <= maxRadius; dy++) {
      for (let dx = -maxRadius; dx <= maxRadius; dx++) {
        const tx = cx + dx;
        const ty = cy + dy;
        const cell = world.getTerrainCell(tx, ty);
        if (!cell) continue;
        const surf = world.getSurfaceAt(tx, ty);
        if (surf.hasWater || (cell.waterLevel > 0 && cell.waterType !== 'none')) {
          const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - y);
          if (d < bestD) {
            bestD = d;
            best = { tx, ty, waterLevel: cell.waterLevel || 2 };
          }
        }
      }
    }
    return best;
  }

  public findNearestDryShoreTile(x: number, y: number, world: WorldV2, maxRadius = 3): { tx: number; ty: number } | null {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    let best: { tx: number; ty: number } | null = null;
    let bestD = Infinity;
    for (let dy = -maxRadius; dy <= maxRadius; dy++) {
      for (let dx = -maxRadius; dx <= maxRadius; dx++) {
        const tx = cx + dx;
        const ty = cy + dy;
        const cell = world.getTerrainCell(tx, ty);
        if (!cell) continue;
        const surf = world.getSurfaceAt(tx, ty);
        if (!surf.hasWater && this.detector.isWalkable(tx + 0.5, ty + 0.5)) {
          const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - y);
          if (d < bestD) {
            bestD = d;
            best = { tx, ty };
          }
        }
      }
    }
    return best;
  }

  public boardCoracle(boat: V2Coracle, world: WorldV2): void {
    boat.occupiedBy = this.player.id;
    this.player.inBoat = true;
    this.player.activeBoatId = boat.id;
    this.player.inWater = false;
    this.playerEntity.position.x = boat.x;
    this.playerEntity.position.y = boat.y;
    const cell = world.getTerrainCell(Math.floor(boat.x), Math.floor(boat.y));
    const wz = cell?.waterLevel || boat.z;
    this.visualZ.set(this.playerEntity.id, wz);
    this.verticalVel.set(this.playerEntity.id, 0);
    this.playerEntity.isJumping = false;
    this.player.x = boat.x;
    this.player.y = boat.y;
    this.player.z = wz;
  }

  public disembarkCoracle(world: WorldV2): boolean {
    if (!this.player.inBoat) return false;
    const shore = this.findNearestDryShoreTile(this.playerEntity.position.x, this.playerEntity.position.y, world, 3);
    if (!shore) return false;
    const boat = this.coracles.find((c) => c.id === this.player.activeBoatId);
    if (boat) boat.occupiedBy = undefined;
    this.player.inBoat = false;
    this.player.activeBoatId = null;
    this.playerEntity.position.x = shore.tx + 0.5;
    this.playerEntity.position.y = shore.ty + 0.5;
    const gz = this.getGroundZ(this.playerEntity.position.x, this.playerEntity.position.y, world);
    this.visualZ.set(this.playerEntity.id, gz);
    this.verticalVel.set(this.playerEntity.id, 0);
    this.player.x = shore.tx + 0.5;
    this.player.y = shore.ty + 0.5;
    this.player.z = gz;
    return true;
  }

  public getEntityZ(entityId: number, x: number, y: number, world: WorldV2, dt = 0): number {
    const targetZ = this.getGroundZ(x, y, world);
    const prev = this.visualZ.get(entityId) ?? targetZ;
    if (dt <= 0) {
      return prev;
    }

    let vz = this.verticalVel.get(entityId) ?? 0;
    let next = prev;

    const GRAVITY = 18.0; // Z-levels / s^2
    if (prev < targetZ - 0.001 && vz <= 0) {
      // Smooth jump arc when stepping/climbing from a lower level to a higher level
      const rise = targetZ - prev + 0.42;
      vz = Math.sqrt(2 * GRAVITY * rise);
    }

    if (prev > targetZ + 0.001 || prev < targetZ - 0.001 || Math.abs(vz) > 0.001) {
      vz -= GRAVITY * dt;
      next = prev + vz * dt;
      if (vz <= 0 && next <= targetZ) {
        if (vz < -4.0 && entityId === this.playerEntity.id) {
          this.spawnVfx('vfx_dust_land', x, y, targetZ, 6, 0.06, 1.4);
        }
        next = targetZ;
        vz = 0;
      }
    } else {
      next = targetZ;
      vz = 0;
    }

    this.visualZ.set(entityId, next);
    this.verticalVel.set(entityId, vz);
    return next;
  }

  resetForWorld(world: WorldV2): void {
    this.animals = [];
    this.npcs = [];
    this.enemies = [];
    this.birds = [];
    this.vfx = [];
    this.particles = [];
    this.visualZ.clear();
    this.verticalVel.clear();
    this.spawnedChunks.clear();
    this.nextEntityId = 1;
    const spawn = this.findSafeSpawn(world, 18, 12);
    this.playerEntity = new Player(
      this.nextEntityId++,
      SPECIES_CONFIGS.player,
      spawn.x,
      spawn.y,
      this.player.hairstyle
    );
    this.visualZ.set(this.playerEntity.id, spawn.z);
    this.syncPlayerMirror(spawn.z);
  }

  public validateAndResolveSpawn(
    world: WorldV2,
    startX: number,
    startY: number,
    minConnectedTiles = 16
  ): { x: number; y: number; z: number; relocated: boolean; builtPlatform: boolean } {
    const isCandidateSafe = (tx: number, ty: number): { safe: boolean; z: number } => {
      const cell = world.getTerrainCell(tx, ty);
      if (!cell || cell.waterLevel > 0) return { safe: false, z: 0 };
      const topZ = world.blockMap.getColumnTopZ(tx, ty);
      if (topZ < 0) return { safe: false, z: 0 };
      const topBlock = world.blockMap.getBlock(tx, ty, topZ);
      if (!topBlock || !BLOCK_DEFS[topBlock.type].walkableTop || BLOCK_DEFS[topBlock.type].requireJumpToEnter) {
        return { safe: false, z: 0 };
      }
      if (!this.detector.isWalkable(tx + 0.5, ty + 0.5)) return { safe: false, z: 0 };

      // Check at least 2 adjacent cardinal exits
      const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      let exits = 0;
      for (const [dx, dy] of dirs) {
        if (
          world.canTraverse(tx, ty, tx + dx, ty + dy).walkable &&
          this.detector.isWalkable(tx + dx + 0.5, ty + dy + 0.5)
        ) {
          exits++;
        }
      }
      if (exits < 2) return { safe: false, z: 0 };

      // BFS reachability check so player can never spawn in a closed yard / tiny pillar / pit
      const visited = new Set<string>();
      const queue: Array<[number, number]> = [[tx, ty]];
      visited.add(`${tx},${ty}`);
      let idx = 0;
      while (idx < queue.length && visited.size < minConnectedTiles) {
        const [cx, cy] = queue[idx++];
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          const key = `${nx},${ny}`;
          if (visited.has(key)) continue;
          if (
            world.canTraverse(cx, cy, nx, ny).walkable &&
            this.detector.isWalkable(nx + 0.5, ny + 0.5)
          ) {
            visited.add(key);
            queue.push([nx, ny]);
          }
        }
      }
      if (visited.size < minConnectedTiles) return { safe: false, z: 0 };

      const surf = world.getSurfaceAt(tx, ty);
      return { safe: true, z: surf.surfaceZ >= 0 ? surf.surfaceZ : cell.height };
    };

    const baseTx = Math.floor(startX);
    const baseTy = Math.floor(startY);
    const direct = isCandidateSafe(baseTx, baseTy);
    if (direct.safe) {
      return { x: baseTx + 0.5, y: baseTy + 0.5, z: direct.z, relocated: false, builtPlatform: false };
    }

    for (let r = 1; r <= 48; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const tx = baseTx + dx;
          const ty = baseTy + dy;
          const check = isCandidateSafe(tx, ty);
          if (check.safe) {
            return { x: tx + 0.5, y: ty + 0.5, z: check.z, relocated: true, builtPlatform: false };
          }
        }
      }
    }

    // Last-resort safety net: construct a safe 3x3 wooden dock at sea level so game never softlocks
    const dockZ = 2;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        world.blockMap.placeBlock('wood_floor', baseTx + dx, baseTy + dy, dockZ, 'system', {
          allowOverwrite: true,
          skipSupportCheck: true,
          recordPlayerEdit: false,
        });
      }
    }
    console.warn('[SpawnSafety] Built emergency 3x3 wooden platform at', baseTx, baseTy);
    return { x: baseTx + 0.5, y: baseTy + 0.5, z: dockZ + 1, relocated: true, builtPlatform: true };
  }

  public ensurePlayerNotStuck(world: WorldV2): boolean {
    const safe = this.validateAndResolveSpawn(world, this.playerEntity.position.x, this.playerEntity.position.y, 12);
    if (safe.relocated) {
      this.playerEntity.position.x = safe.x;
      this.playerEntity.position.y = safe.y;
      this.visualZ.set(this.playerEntity.id, safe.z);
      this.verticalVel.set(this.playerEntity.id, 0);
      this.syncPlayerMirror(safe.z);
    }
    return safe.relocated;
  }

  public respawnPlayer(world: WorldV2, preferred?: { x: number; y: number; z: number } | null): void {
    const target = preferred ?? { x: 18, y: 12, z: 3 };
    const safe = this.validateAndResolveSpawn(world, target.x, target.y, 16);
    this.isDead = false;
    this.isDowned = false;
    this.deathTimer = 0;
    this.hurtTimer = 0;
    this.playerEntity.health = this.player.maxHealth;
    this.player.health = this.player.maxHealth;
    this.player.hunger = Math.max(60, this.player.hunger);
    this.player.stamina = this.player.maxStamina;
    this.playerEntity.position.x = safe.x;
    this.playerEntity.position.y = safe.y;
    this.visualZ.set(this.playerEntity.id, safe.z);
    this.verticalVel.set(this.playerEntity.id, 0);
    this.syncPlayerMirror(safe.z);
  }

  findSafeSpawn(world: WorldV2, startX: number, startY: number): { x: number; y: number; z: number } {
    const res = this.validateAndResolveSpawn(world, startX, startY, 16);
    return { x: res.x, y: res.y, z: res.z };
  }

  spawnAnimalsInVisibleChunks(world: WorldV2, centerX: number, centerY: number): void {
    const ccx = Math.floor(centerX / 16);
    const ccy = Math.floor(centerY / 16);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = ccx + dx;
        const cy = ccy + dy;
        const key = `${cx},${cy}`;
        if (this.spawnedChunks.has(key)) continue;
        this.spawnedChunks.add(key);

        const chunk = world.getOrCreateChunk(cx, cy);
        const seedBase = cx * 73856093 + cy * 19349663;

        // 1. Spawn NPCs near village cottages & paths (using all 9 NPC_ROLE_CONFIGS & composite sheets)
        const roles: NPCRole[] = ['farmer', 'builder', 'blacksmith', 'fisher', 'guard', 'guide', 'merchant', 'child', 'villager'];
        for (const prop of chunk.props) {
          if (prop.type === 'house' && this.npcs.length < 48) {
            const perHouse = 2 + (Math.floor(seededRand(seedBase, prop.x * 13 + prop.y) * 2));
            for (let k = 0; k < perHouse && this.npcs.length < 48; k++) {
              const nid = this.nextEntityId++;
              const role = roles[nid % roles.length];
              const ox = (k - 0.5) * 1.6;
              const oy = 1.9 + (k % 2) * 0.9;
              const nx = prop.x + 0.5 + ox;
              const ny = prop.y + oy;
              const npc = new NPC(nid, SPECIES_CONFIGS.villager, nx, ny, nx, ny, role);
              this.npcs.push(npc);
              this.visualZ.set(nid, prop.z);
            }
          }
        }

        // Also spawn occasional wandering NPCs on flat meadow/road tiles (strolling/guiding roles only)
        if (this.npcs.length < 48 && seededRand(seedBase, 7) < 0.55) {
          const wanderRoles: NPCRole[] = ['villager', 'guide', 'merchant'];
          for (let attempt = 0; attempt < 4; attempt++) {
            const lx = 3 + Math.floor(seededRand(seedBase, 80 + attempt * 2) * 10);
            const ly = 3 + Math.floor(seededRand(seedBase, 81 + attempt * 2) * 10);
            const cell = chunk.cells[ly * 16 + lx];
            if (cell && cell.waterLevel === 0 && cell.slope <= 1 && (cell.biome === 'lush_meadow' || cell.biome === 'farmland_plateau')) {
              const nid = this.nextEntityId++;
              const role = wanderRoles[nid % wanderRoles.length];
              const npc = new NPC(nid, SPECIES_CONFIGS.villager, cell.x + 0.5, cell.y + 0.5, cell.x + 0.5, cell.y + 0.5, role);
              // Assign nearest house/shelter prop as bedLocation so villagers sleep near homes at night
              const shelter = chunk.props.find((pr) => pr.type.includes('house') || pr.type.includes('cottage') || pr.type.includes('smith') || pr.type.includes('tavern'));
              if (shelter) {
                npc.bedLocation = { x: shelter.x + 0.5, y: shelter.y + 2.2 };
                npc.homeX = shelter.x + 0.5;
                npc.homeY = shelter.y + 2.2;
              }
              this.npcs.push(npc);
              this.visualZ.set(nid, cell.height);
              break;
            }
          }
        }

        if (this.animals.length >= 160) continue;

        // 1b. Spawn Goblin & Skeleton enemies only in dark ruins/crystal groves during initial chunk load
        if (this.enemies.length < 12 && seededRand(seedBase, 19) < 0.25) {
          for (let attempt = 0; attempt < 4; attempt++) {
            const lx = 3 + Math.floor(seededRand(seedBase, 90 + attempt * 2) * 10);
            const ly = 3 + Math.floor(seededRand(seedBase, 91 + attempt * 2) * 10);
            const cell = chunk.cells[ly * 16 + lx];
            if (cell && cell.waterLevel === 0 && cell.slope <= 1 && (cell.biome === 'swamp_ruins' || cell.biome === 'crystal_grove') && Math.hypot(cell.x - 18, cell.y - 12) > 14) {
              const isSkel = cell.biome === 'swamp_ruins' || seededRand(seedBase, 95) < 0.45;
              const eid = this.nextEntityId++;
              this.enemies.push({
                id: eid,
                type: isSkel ? 'skeleton' : 'goblin',
                x: cell.x + 0.5,
                y: cell.y + 0.5,
                vx: 0,
                vy: 0,
                hp: isSkel ? 45 : 35,
                maxHp: isSkel ? 45 : 35,
                speed: isSkel ? 2.1 : 2.5,
                damage: isSkel ? 10 : 8,
                state: 'IDLE',
                patrolTimer: 1.5,
                attackCooldown: 0,
                hurtTimer: 0,
                deathTimer: 0,
                facing: 'LEFT',
                frame: 0,
                frameTimer: 0,
              });
              this.visualZ.set(eid, cell.height);
              break;
            }
          }
        }

        // 1c. Spawn ambient ground birds (calm, normal speed, walking on terrain)
        if (this.birds.length < 18 && seededRand(seedBase, 29) < 0.7) {
          const bx = cx * 16 + 4 + seededRand(seedBase, 31) * 8;
          const by = cy * 16 + 4 + seededRand(seedBase, 32) * 8;
          const bCell = world.getTerrainCell(Math.floor(bx), Math.floor(by));
          if (bCell && bCell.waterLevel === 0) {
            const ang = seededRand(seedBase, 33) * Math.PI * 2;
            const spd = 0.42 + seededRand(seedBase, 34) * 0.25;
            this.birds.push({
              id: this.nextEntityId++,
              x: bx,
              y: by,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              frame: 0,
              timer: 0,
              stateTimer: 1.5 + seededRand(seedBase, 35) * 3.0,
              isIdle: seededRand(seedBase, 36) < 0.45,
            });
          }
        }

        // 2. Spawn Animal herds (cow, sheep, pig, chicken, duck, rabbit, deer) — multiple herds per chunk
        let herdsSpawned = 0;
        for (let attempt = 0; attempt < 10 && herdsSpawned < 3 && this.animals.length < 160; attempt++) {
          const lx = 2 + Math.floor(seededRand(seedBase, 10 + attempt * 3) * 12);
          const ly = 2 + Math.floor(seededRand(seedBase, 11 + attempt * 3) * 12);
          const cell = chunk.cells[ly * 16 + lx];
          if (!cell) continue;

          let species: SpeciesType | null = null;
          if (cell.waterType === 'pond' || cell.waterType === 'river') {
            species = 'duck';
          } else if (cell.waterLevel === 0 && cell.slope <= 1) {
            if (cell.biome === 'lush_meadow') {
              const pick = seededRand(seedBase, 40 + attempt);
              species = pick < 0.24 ? 'cow' : pick < 0.48 ? 'sheep' : pick < 0.70 ? 'chicken' : pick < 0.88 ? 'pig' : 'rabbit';
            } else if (cell.biome === 'autumn_forest') {
              const pick = seededRand(seedBase, 40 + attempt);
              species = pick < 0.35 ? 'deer' : pick < 0.65 ? 'pig' : 'rabbit';
            } else if (cell.biome === 'beach') {
              species = 'rabbit';
            }
          }

          if (species) {
            const count = species === 'cow' || species === 'sheep' || species === 'chicken' || species === 'duck' ? 4 : 3;
            for (let k = 0; k < count; k++) {
              const id = this.nextEntityId++;
              const ax = cell.x + 0.5 + (k % 2) * 0.9;
              const ay = cell.y + 0.5 + Math.floor(k / 2) * 0.8;
              const animal = new Animal(id, SPECIES_CONFIGS[species], ax, ay);
              this.animals.push(animal);
              this.visualZ.set(id, cell.waterLevel > 0 ? cell.waterLevel : cell.height);
            }
            herdsSpawned++;
          }
        }
      }
    }
  }

  updatePlayer(
    dt: number,
    inputX: number,
    inputY: number,
    sprinting: boolean,
    world: WorldV2
  ): void {
    const p = this.player;
    const pe = this.playerEntity;

    const curCell = world.getTerrainCell(Math.floor(pe.position.x), Math.floor(pe.position.y));
    p.inWater = Boolean(curCell && curCell.waterLevel > 0 && curCell.waterType !== 'none') && !p.inBoat;

    const len = Math.hypot(inputX, inputY);
    const canSprint = sprinting && p.stamina > 5 && len > 0.01 && !p.inWater && !p.inBoat;
    p.isSprinting = canSprint;
    if (canSprint) {
      p.stamina = Math.max(0, p.stamina - dt * 16);
    } else {
      p.stamina = Math.min(p.maxStamina, p.stamina + dt * 12);
    }
    // Hunger / stamina coupling: high hunger regenerates HP, 0 hunger slowly starves
    p.hunger = Math.max(0, p.hunger - dt * (canSprint ? 0.55 : p.inBoat ? 0.1 : 0.2));
    if (p.hunger >= 75 && pe.health < p.maxHealth && !this.isDead) {
      pe.health = Math.min(p.maxHealth, pe.health + dt * 1.4);
      p.health = pe.health;
    } else if (p.hunger <= 0 && !this.isDead) {
      pe.health = Math.max(0, pe.health - dt * 1.8);
      p.health = pe.health;
      if (pe.health <= 0) {
        this.isDead = true;
        this.onPlayerDied?.();
      }
    }

    const baseSpeed = p.inBoat ? WALK_SPEED * 1.48 : canSprint ? SPRINT_SPEED : WALK_SPEED;
    pe.movement.speed = p.inWater ? baseSpeed * SWIM_MULTIPLIER : baseSpeed;
    pe.moveInputX = inputX;
    pe.moveInputY = inputY;
    if (len > 0.05) {
      this.facingAngle = compute8DirAngle(inputX, inputY, this.facingAngle);
    }

    const prevX = pe.position.x;
    const prevY = pe.position.y;
    if (p.inBoat) {
      // Sailing physics: smooth water-only gliding with shoreline axis-sliding
      const norm = len > 1 ? len : 1;
      const dx = (inputX / norm) * pe.movement.speed * dt;
      const dy = (inputY / norm) * pe.movement.speed * dt;
      const isWaterPos = (wx: number, wy: number) => {
        const c = world.getTerrainCell(Math.floor(wx), Math.floor(wy));
        if (!c) return false;
        const surf = world.getSurfaceAt(Math.floor(wx), Math.floor(wy));
        return surf.hasWater || (c.waterLevel > 0 && c.waterType !== 'none');
      };
      if (Math.abs(inputX) > 0.05) {
        p.facing = inputX > 0 ? 'RIGHT' : 'LEFT';
        pe.anim.flipX = inputX < 0;
      }
      const nextX = prevX + dx;
      const nextY = prevY + dy;
      if (isWaterPos(nextX, nextY)) {
        pe.position.x = nextX;
        pe.position.y = nextY;
      } else if (isWaterPos(nextX, prevY)) {
        pe.position.x = nextX;
      } else if (isWaterPos(prevX, nextY)) {
        pe.position.y = nextY;
      }
      pe.movement.isMoving = Math.hypot(pe.position.x - prevX, pe.position.y - prevY) > 0.0005;
      const boat = this.coracles.find((c) => c.id === p.activeBoatId);
      const boatCell = world.getTerrainCell(Math.floor(pe.position.x), Math.floor(pe.position.y));
      const boatZ = boatCell?.waterLevel || this.getGroundZ(pe.position.x, pe.position.y, world);
      if (boat) {
        boat.x = pe.position.x;
        boat.y = pe.position.y;
        boat.z = boatZ;
        boat.facing = p.facing;
      }
      this.visualZ.set(pe.id, boatZ);
      this.verticalVel.set(pe.id, 0);
      if (pe.movement.isMoving) {
        this.boatWakeTimer += dt;
        if (this.boatWakeTimer >= 0.22) {
          this.boatWakeTimer = 0;
          this.spawnVfx('vfx_glint_2', prevX, prevY + 0.1, boatZ, 3, 0.09, 1.1);
        }
      }
    } else {
      pe.updatePlayer(dt, this.detector);
    }

    // Enforce 2.5D cliff-wall traversal check on tile change with axis-sliding and airborne clearance
    const curVisZ = this.visualZ.get(pe.id) ?? this.getGroundZ(prevX, prevY, world);
    const canStepTile = (fromTx: number, fromTy: number, toTx: number, toTy: number): boolean => {
      if (p.inBoat) return true;
      if (fromTx === toTx && fromTy === toTy) return true;
      const trav = world.canTraverse(fromTx, fromTy, toTx, toTy);
      if (trav.reason === 'ladder') return true;
      const playerVz = this.verticalVel.get(pe.id) ?? 0;
      const isAirborne = pe.isJumping || curVisZ > trav.fromZ + 0.15;
      const mustJumpToStepUp = trav.reason === 'step_up' && !isAirborne && playerVz <= 0;
      if (trav.walkable && !mustJumpToStepUp) return true;

      // Allow stepping onto a tile at or below our current airborne height
      if (isAirborne && trav.toZ <= Math.ceil(curVisZ) && this.detector.isWalkable(toTx + 0.5, toTy + 0.5)) {
        return true;
      }

      const destCell = world.getTerrainCell(toTx, toTy);
      const topZ = world.blockMap.getColumnTopZ(toTx, toTy);
      const topBlock = topZ >= 0 ? world.blockMap.getBlock(toTx, toTy, topZ) : undefined;
      const destWalkableBlock = !topBlock || BLOCK_DEFS[topBlock.type].walkableTop;
      return Boolean(
        trav.reason === 'cliff_wall' &&
        trav.deltaZ < 0 &&
        destWalkableBlock &&
        destCell &&
        (destCell.waterLevel === 0 || destCell.waterType === 'pond')
      );
    };

    const fromTx = Math.floor(prevX);
    const fromTy = Math.floor(prevY);
    const toTx = Math.floor(pe.position.x);
    const toTy = Math.floor(pe.position.y);
    if (fromTx !== toTx || fromTy !== toTy) {
      if (!canStepTile(fromTx, fromTy, toTx, toTy)) {
        if (fromTx !== toTx && canStepTile(fromTx, fromTy, toTx, fromTy)) {
          pe.position.y = prevY;
        } else if (fromTy !== toTy && canStepTile(fromTx, fromTy, fromTx, toTy)) {
          pe.position.x = prevX;
        } else {
          pe.position.x = prevX;
          pe.position.y = prevY;
        }
      }
    }

    p.vx = (pe.position.x - prevX) / Math.max(0.001, dt);
    p.vy = (pe.position.y - prevY) / Math.max(0.001, dt);

    // Update vertical Z physics with gravity before deciding airborne/landing animations
    const z = this.getEntityZ(pe.id, pe.position.x, pe.position.y, world, dt);
    const groundZ = this.getGroundZ(pe.position.x, pe.position.y, world);

    // Surface-aware footsteps synced with movement (quiet when sailing!)
    if (pe.movement.isMoving && !this.isDead && !p.inBoat) {
      const stepInterval = p.isSprinting ? 0.26 : p.inWater ? 0.44 : 0.36;
      this.footstepTimer += dt;
      if (this.footstepTimer >= stepInterval) {
        this.footstepTimer = 0;
        const surf = world.getSurfaceAt(Math.floor(pe.position.x), Math.floor(pe.position.y));
        const kind = p.inWater
          ? 'water'
          : surf.surfaceType === 'bridge' || surf.surfaceType === 'wood_floor' || surf.surfaceType === 'pier'
          ? 'wood'
          : surf.surfaceType === 'sand'
          ? 'sand'
          : surf.surfaceType === 'dirt' || surf.surfaceType === 'dirt_path' || surf.surfaceType === 'tilled_soil'
          ? 'dirt'
          : 'grass';
        this.onFootstep?.(kind);
      }
    } else {
      this.footstepTimer = 0.2;
    }

    // Passive self-stuck watchdog: if holding input > 1s without moving on invalid tile, nudge out
    if (len > 0.2 && Math.hypot(pe.position.x - prevX, pe.position.y - prevY) < 0.005) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 1.0 && !this.detector.isWalkable(pe.position.x, pe.position.y)) {
        this.ensurePlayerNotStuck(world);
        this.stuckTimer = 0;
      }
    } else {
      this.stuckTimer = 0;
    }

    // Update timers
    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    if (this.rollTimer > 0) this.rollTimer = Math.max(0, this.rollTimer - dt);
    if (this.rollCooldown > 0) this.rollCooldown = Math.max(0, this.rollCooldown - dt);
    if (this.isDead) {
      this.deathTimer += dt;
    }

    // Fishing state machine (cancel cleanly if player moves away)
    if (this.fishingState !== 'NONE') {
      this.playerActionTimer = 0;
      if (len > 0.1) {
        this.fishingState = 'NONE';
        this.fishingTimer = 0;
        this.fishingBobber = null;
      } else {
        this.fishingTimer -= dt;
        if (this.fishingState === 'CASTING' && this.fishingTimer <= 0) {
          this.fishingState = 'WAITING';
          this.fishingTimer = 1.4 + Math.random() * 1.4;
          pe.anim.currentFrame = 14;
          pe.anim.frameTimer = 0;
        } else if (this.fishingState === 'WAITING' && this.fishingTimer <= 0) {
          this.fishingState = 'REELING';
          this.fishingTimer = 0.85;
          pe.anim.currentFrame = 0;
          pe.anim.frameTimer = 0;
          this.onFishBite?.();
        } else if (this.fishingState === 'REELING' && this.fishingTimer <= 0) {
          this.fishingState = 'CAUGHT';
          this.fishingTimer = 0.9;
          pe.anim.currentFrame = 0;
          pe.anim.frameTimer = 0;
          p.food += 1;
          this.onFishCaught?.(pe.position.x, pe.position.y, z);
          this.spawnVfx('vfx_glint_1', pe.position.x, pe.position.y - 0.6, z, 6, 0.08, 1.5);
        } else if (this.fishingState === 'CAUGHT' && this.fishingTimer <= 0) {
          this.fishingState = 'NONE';
          this.fishingBobber = null;
          pe.anim.currentFrame = 0;
          pe.anim.frameTimer = 0;
        }
      }
    }

    // Landing dust VFX when jump or level climb/fall ends
    const vz = this.verticalVel.get(pe.id) ?? 0;
    const isAirborneZ = z > groundZ + 0.10 || z < groundZ - 0.08 || Math.abs(vz) > 0.4;
    const isFallingNow = z > groundZ + 0.14;
    const isJumpingNow = pe.isJumping || pe.anim.jumpOffset > 0.1 || isAirborneZ;
    if (this.wasJumping && !isJumpingNow) {
      this.spawnVfx('vfx_dust_land', pe.position.x, pe.position.y, groundZ, 6, 0.06, 1.5);
    }
    this.wasJumping = isJumpingNow;

    // Sprint dust trail
    if (p.isSprinting && pe.movement.isMoving && !p.inWater && !isFallingNow) {
      this.runDustTimer += dt;
      if (this.runDustTimer >= 0.22) {
        this.runDustTimer = 0;
        this.spawnVfx('vfx_dust_run', pe.position.x, pe.position.y + 0.1, z, 8, 0.06, 1.3);
      }
    }

    // Priority order matching SurvivalRenderer.ts
    let action = 'IDLE';
    if (this.isDead) {
      action = 'DEATH';
    } else if (this.hurtTimer > 0) {
      action = 'HURT';
    } else if (this.fishingState !== 'NONE') {
      action = this.fishingState === 'WAITING' ? 'CASTING' : this.fishingState;
    } else if (this.rollTimer > 0) {
      action = 'ROLL';
    } else if (this.playerActionTimer > 0) {
      this.playerActionTimer = Math.max(0, this.playerActionTimer - dt);
      action = this.playerActionName;
    } else if (p.inWater) {
      action = 'SWIMMING';
    } else if (isJumpingNow) {
      action = 'JUMP';
    } else if (this.activeTool === 'carry') {
      action = 'CARRY';
    } else if (pe.movement.isMoving) {
      action = p.isSprinting ? 'RUN' : 'WALK';
    } else {
      action = 'IDLE';
    }

    if (action !== this.lastPlayerAnimAction) {
      this.lastPlayerAnimAction = action;
      pe.anim.currentFrame = 0;
      pe.anim.frameTimer = 0;
    }

    const animDef = HUMAN_ANIMATIONS[action] || HUMAN_ANIMATIONS.IDLE;
    pe.anim.action = action;
    pe.anim.showTool = true;
    pe.behaviorState = (action === 'ATTACK' ? 'ATTACK' : action === 'IDLE' ? 'IDLE' : 'WALK') as any;
    pe.hurtTimer = this.hurtTimer;

    if (this.fishingState === 'WAITING') {
      pe.anim.currentFrame = 14;
    } else if (action === 'CARRY' && !pe.movement.isMoving) {
      // Standing still while carrying: hold resting carry pose instead of walking in place
      pe.anim.currentFrame = 0;
      pe.anim.frameTimer = 0;
    } else {
      const oneShot =
        action === 'DEATH' ||
        action === 'ROLL' ||
        action === 'JUMP' ||
        action === 'HURT' ||
        action === 'AXE' ||
        action === 'MINING' ||
        action === 'DIG' ||
        action === 'ATTACK' ||
        action === 'WATERING' ||
        action === 'HAMMERING' ||
        action === 'CASTING' ||
        action === 'REELING' ||
        action === 'CAUGHT' ||
        action === 'DOING';
      const frameSpeed = action === 'JUMP' ? 0.062 : animDef.speed;
      pe.anim.frameTimer += dt;
      if (pe.anim.frameTimer >= frameSpeed) {
        pe.anim.frameTimer = 0;
        if (oneShot) {
          pe.anim.currentFrame = Math.min(animDef.totalFrames - 1, pe.anim.currentFrame + 1);
        } else {
          pe.anim.currentFrame = (pe.anim.currentFrame + 1) % animDef.totalFrames;
        }
      }
    }

    this.syncPlayerMirror(z);
  }

  public spawnVfx(
    stripId: string,
    x: number,
    y: number,
    z: number,
    totalFrames: number,
    speed = 0.07,
    scale = 1.4
  ): void {
    this.vfx.push({
      id: this.nextParticleId++,
      stripId,
      x,
      y,
      z,
      frame: 0,
      totalFrames,
      timer: 0,
      speed,
      scale,
    });
  }

  public triggerRoll(): boolean {
    if (this.rollTimer > 0 || this.rollCooldown > 0 || this.isDead || this.player.stamina < 12) return false;
    this.rollTimer = 0.48;
    this.rollCooldown = 0.72;
    this.player.stamina = Math.max(0, this.player.stamina - 12);
    this.playerEntity.anim.currentFrame = 0;
    const dir = this.playerEntity.anim.flipX ? -1 : 1;
    const nx = this.playerEntity.position.x + dir * 0.65;
    if (this.detector.isWalkable(nx, this.playerEntity.position.y)) {
      this.playerEntity.position.x = nx;
    }
    this.spawnVfx('vfx_dust_general', this.playerEntity.position.x, this.playerEntity.position.y, this.player.z, 8, 0.06, 1.5);
    return true;
  }

  public feedOrEat(): void {
    const px = this.playerEntity.position.x;
    const py = this.playerEntity.position.y;
    for (const a of this.animals) {
      if (Math.hypot(a.position.x - px, a.position.y - py) < 2.2) {
        a.behaviorState = 'EATING';
        a.triggerPetJumps();
        this.particles.push({
          id: this.nextParticleId++,
          x: a.position.x,
          y: a.position.y - 0.5,
          vx: 0,
          vy: -0.6,
          life: 1.2,
          maxLife: 1.2,
          alpha: 1,
          scale: 1,
          color: '#fb7185',
          wobbleSpeed: 5,
          wobbleAmp: 0.04,
        });
        return;
      }
    }
    if (this.player.food > 0 && this.player.hunger < this.player.maxHunger) {
      this.player.food--;
      this.player.hunger = Math.min(this.player.maxHunger, this.player.hunger + 25);
    }
  }

  public getNearestInteractable(): { kind: 'npc' | 'animal'; label: string } | null {
    const px = this.playerEntity.position.x;
    const py = this.playerEntity.position.y;
    for (const n of this.npcs) {
      if (Math.hypot(n.position.x - px, n.position.y - py) < 2.2) {
        return { kind: 'npc', label: `[E] Talk to ${n.customTitle || 'Villager'}` };
      }
    }
    for (const a of this.animals) {
      if (Math.hypot(a.position.x - px, a.position.y - py) < 2.0) {
        return { kind: 'animal', label: `[E] Pet ${a.species.toUpperCase()}` };
      }
    }
    return null;
  }

  triggerAction(
    anim:
      | 'AXE'
      | 'MINING'
      | 'DIG'
      | 'ATTACK'
      | 'WATERING'
      | 'HAMMERING'
      | 'CASTING'
      | 'DOING'
  ): void {
    const def = HUMAN_ANIMATIONS[anim] || HUMAN_ANIMATIONS.ATTACK;
    this.playerActionName = anim;
    this.lastPlayerAnimAction = anim;
    this.playerEntity.anim.action = anim;
    this.playerEntity.behaviorState = anim === 'ATTACK' ? 'ATTACK' : 'WORKING';
    this.playerEntity.anim.currentFrame = 0;
    this.playerEntity.anim.frameTimer = 0;
    this.playerActionTimer = Math.max(0.38, def.totalFrames * def.speed);

    // Only pet animals & talk to NPCs when explicitly interacting (DOING / [E]), not when swinging weapons/tools
    if (anim !== 'DOING') return;

    for (const a of this.animals) {
      if (Math.hypot(a.position.x - this.playerEntity.position.x, a.position.y - this.playerEntity.position.y) < 1.8) {
        a.triggerPetJumps();
        a.interaction.isPetted = true;
        a.interaction.pettedTimer = 2.0;
        this.playerEntity.triggerJump(8, 0.26);
        this.particles.push({
          id: this.nextParticleId++,
          x: a.position.x,
          y: a.position.y - 0.5,
          vx: 0,
          vy: -0.6,
          life: 1.2,
          maxLife: 1.2,
          alpha: 1,
          scale: 1,
          color: '#fb7185',
          wobbleSpeed: 5,
          wobbleAmp: 0.04,
        });
      }
    }

    for (const n of this.npcs) {
      if (Math.hypot(n.position.x - this.playerEntity.position.x, n.position.y - this.playerEntity.position.y) < 2.2) {
        n.currentExpression = { type: 'chat', timer: 2.5 };
        this.onInteractNpc?.(n);
        break;
      }
    }
  }

  private findRoleWorkspotInV2(
    world: WorldV2,
    role: NPCRole | undefined,
    nx: number,
    ny: number
  ): { x: number; y: number; faceX: number; faceY: number } | null {
    if (!role) return null;
    const ncx = Math.floor(nx / 16);
    const ncy = Math.floor(ny / 16);
    let bestDist = Infinity;
    let best: { x: number; y: number; faceX: number; faceY: number } | null = null;

    const tryCandidate = (tx: number, ty: number, faceX: number, faceY: number, maxRange: number) => {
      const d = Math.hypot(tx - nx, ty - ny);
      if (d < bestDist && d <= maxRange && this.detector.isAreaWalkable(tx, ty, 0.2, 0.2, false, false)) {
        bestDist = d;
        best = { x: tx, y: ty, faceX, faceY };
      }
    };

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const chunk = world.chunks.get(`${ncx + dx},${ncy + dy}`);
        if (!chunk) continue;

        if (role === 'farmer') {
          for (const prop of chunk.props) {
            if (prop.type === 'wheat') {
              tryCandidate(prop.x + 0.5, prop.y + 0.5, prop.x + 0.5, prop.y + 0.5, 16);
            }
          }
          for (let i = 0; i < chunk.cells.length; i += 3) {
            const c = chunk.cells[i];
            if (c.waterLevel === 0 && (c.biome === 'farmland_plateau' || world.blockMap.getBlock(c.x, c.y, c.height - 1)?.type === 'tilled_soil')) {
              tryCandidate(c.x + 0.5, c.y + 0.5, c.x + 0.5, c.y + 0.5, 14);
            }
          }
        } else if (role === 'builder' || role === 'blacksmith') {
          for (const prop of chunk.props) {
            const match =
              role === 'blacksmith'
                ? prop.type === 'smithy' || prop.type === 'house'
                : prop.type === 'tree' || prop.type === 'autumn_tree' || prop.type === 'conifer' || prop.type === 'house';
            if (!match) continue;
            const px = prop.x + 0.5;
            const py = prop.y + 0.5;
            const offset = prop.type === 'house' ? 1.8 : 1.1;
            tryCandidate(px - offset, py + 0.4, px, py, 16);
            tryCandidate(px + offset, py + 0.4, px, py, 16);
            tryCandidate(px, py + offset, px, py, 16);
          }
        } else if (role === 'fisher') {
          for (let i = 0; i < chunk.cells.length; i += 2) {
            const c = chunk.cells[i];
            if (c.waterLevel > 0 && c.waterType !== 'none') {
              for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const sx = c.x + ox + 0.5;
                const sy = c.y + oy + 0.5;
                const sc = world.getTerrainCell(c.x + ox, c.y + oy);
                if (sc && sc.waterLevel === 0 && sc.slope <= 1) {
                  tryCandidate(sx, sy, c.x + 0.5, c.y + 0.5, 18);
                }
              }
            }
          }
        }
      }
    }

    return best;
  }

  updateAnimals(dt: number, world: WorldV2, gameMinutes = 8 * 60 + 30, weather: 'clear' | 'overcast' | 'rain' | 'storm' = 'clear'): void {
    const hour = Math.floor(gameMinutes / 60) % 24;
    const isNight = hour >= 20 || hour < 5;
    const isDuskOrNight = hour >= 19 || hour < 5;
    const timeOfDay =
      isNight
        ? 'Night'
        : hour < 9
        ? 'Morning'
        : hour < 17
        ? 'Day'
        : 'Sunset';
    const worldTime = { hour, timeOfDay, totalSeconds: gameMinutes * 60 };
    const animalWorldContext = { animals: this.animals };
    const npcWorldContext = {
      findRoleWorkspot: (role: NPCRole, x: number, y: number) => this.findRoleWorkspotInV2(world, role, x, y),
    };

    // 0. Dynamic Night/Storm Enemy Spawning & Dawn Sunlight Burn
    this.updateNightEnemySpawning(dt, world, isDuskOrNight, weather);

    // 1. Update Animals using Animal.updateAI (with flocking) + LivingEntity.updateMovement
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i];
      if (!a.isActive && a.behaviorState === 'DEAD') {
        this.animals.splice(i, 1);
        continue;
      }
      if (Math.hypot(a.position.x - this.playerEntity.position.x, a.position.y - this.playerEntity.position.y) > 30) {
        continue;
      }
      const prevX = a.position.x;
      const prevY = a.position.y;
      a.updateAI(dt, this.detector, worldTime, animalWorldContext);
      a.updateMovement(dt, this.detector);
      if (
        Math.floor(prevX) !== Math.floor(a.position.x) ||
        Math.floor(prevY) !== Math.floor(a.position.y)
      ) {
        const trav = world.canTraverse(Math.floor(prevX), Math.floor(prevY), Math.floor(a.position.x), Math.floor(a.position.y));
        const blockedByWater = !a.config.isAquatic && trav.reason === 'deep_water';
        const blockedBySolid = !trav.walkable && trav.reason !== 'deep_water';
        if (blockedByWater || blockedBySolid) {
          a.position.x = prevX;
          a.position.y = prevY;
          a.clearTarget();
        }
      }
      const aCell = world.getTerrainCell(Math.floor(a.position.x), Math.floor(a.position.y));
      (a as any).isInWater = Boolean(aCell && aCell.waterLevel > 0 && aCell.waterType !== 'none');
      this.getEntityZ(a.id, a.position.x, a.position.y, world, dt);
    }

    // 2. Update NPCs using NPC.updateAI + LivingEntity.updateMovement (handles idle/walk/working frames)
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const n = this.npcs[i];
      if (!n.isActive && n.behaviorState === 'DEAD') {
        this.npcs.splice(i, 1);
        continue;
      }
      if (Math.hypot(n.position.x - this.playerEntity.position.x, n.position.y - this.playerEntity.position.y) > 32) {
        continue;
      }

      // Wire NPC retaliation / guard combat hit callback
      if (!n.onAttackHit) {
        n.onAttackHit = (target) => {
          if (target.type === 'enemy') {
            const en = this.enemies.find((e) => e.id === target.id && e.state !== 'DEAD');
            if (!en) return;
            en.hp -= n.attackDamage;
            en.hurtTimer = 0.35;
            en.frame = 0;
            en.frameTimer = 0;
            this.spawnVfx('vfx_glint_2', en.x, en.y - 0.3, this.getEntityZ(en.id, en.x, en.y, world), 4, 0.06, 1.4);
            if (en.hp <= 0) {
              en.state = 'DEAD';
              en.deathTimer = 1.2;
              en.frame = 0;
              en.frameTimer = 0;
            }
          } else if (target.type === 'player' && target.id === 'local' && !this.isDead) {
            if (!this.playerEntity.isGuarding) {
              this.hurtTimer = 0.45;
              this.playerEntity.health = Math.max(0, this.playerEntity.health - n.attackDamage);
              this.player.health = this.playerEntity.health;
              this.onPlayerHurt?.();
              if (this.playerEntity.health <= 0) {
                this.isDead = true;
                this.deathTimer = 0;
                this.onPlayerDied?.();
              }
            } else {
              this.onShieldBlock?.();
              this.spawnVfx('vfx_glint_2', this.playerEntity.position.x, this.playerEntity.position.y - 0.3, this.player.z, 4, 0.06, 1.4);
            }
          }
        };
      }

      // Guards & Guides actively engage nearby hostile enemies (wider patrol awareness at night)
      if ((n.role === 'guard' || n.role === 'guide') && !n.combatTarget && n.behaviorState !== 'DEAD') {
        let nearestEnemy: V2Enemy | null = null;
        let minEDist = isDuskOrNight ? 11.5 : 7.0;
        for (const en of this.enemies) {
          if (en.state === 'DEAD') continue;
          const d = Math.hypot(en.x - n.position.x, en.y - n.position.y);
          if (d < minEDist) {
            minEDist = d;
            nearestEnemy = en;
          }
        }
        if (nearestEnemy) {
          n.combatTarget = { id: nearestEnemy.id, type: 'enemy', x: nearestEnemy.x, y: nearestEnemy.y };
        }
      } else if (n.combatTarget && n.combatTarget.type === 'enemy') {
        const en = this.enemies.find((e) => e.id === n.combatTarget?.id && e.state !== 'DEAD');
        if (en) {
          n.combatTarget.x = en.x;
          n.combatTarget.y = en.y;
        } else {
          n.combatTarget = null;
          n.behaviorState = 'IDLE';
        }
      } else if (n.combatTarget && n.combatTarget.type === 'player') {
        if (this.isDead) {
          n.combatTarget = null;
          n.behaviorState = 'IDLE';
        } else if (n.combatTarget.id === 'local') {
          n.combatTarget.x = this.playerEntity.position.x;
          n.combatTarget.y = this.playerEntity.position.y;
        } else if (typeof n.combatTarget.id === 'string') {
          const rp = this.remotePlayers.get(n.combatTarget.id);
          if (rp) {
            n.combatTarget.x = rp.entity.position.x;
            n.combatTarget.y = rp.entity.position.y;
          } else {
            n.combatTarget = null;
          }
        }
      }

      const prevX = n.position.x;
      const prevY = n.position.y;
      n.updateAI(dt, this.detector, worldTime, npcWorldContext);
      n.updateMovement(dt, this.detector);
      if (
        Math.floor(prevX) !== Math.floor(n.position.x) ||
        Math.floor(prevY) !== Math.floor(n.position.y)
      ) {
        if (!world.canTraverse(Math.floor(prevX), Math.floor(prevY), Math.floor(n.position.x), Math.floor(n.position.y)).walkable) {
          n.position.x = prevX;
          n.position.y = prevY;
          n.clearTarget();
        }
      }
      const nz = this.getEntityZ(n.id, n.position.x, n.position.y, world, dt);
      const ngz = this.getGroundZ(n.position.x, n.position.y, world);
      const nvz = this.verticalVel.get(n.id) ?? 0;
      if (Math.abs(nz - ngz) > 0.1 || Math.abs(nvz) > 0.5) {
        if (n.anim.action !== 'JUMP') {
          n.anim.action = 'JUMP';
          n.anim.currentFrame = 0;
          n.anim.frameTimer = 0;
        } else {
          n.anim.frameTimer += dt;
          if (n.anim.frameTimer >= 0.07) {
            n.anim.frameTimer = 0;
            n.anim.currentFrame = (n.anim.currentFrame + 1) % 9;
          }
        }
      } else if (n.anim.action === 'JUMP') {
        n.anim.action = undefined;
        n.anim.currentFrame = 0;
        n.anim.frameTimer = 0;
      }
    }

    // 3. Update Enemies (Goblin & Skeleton AI: Patrol, Chase, Attack, Hurt, Death)
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const en = this.enemies[i];
      if (en.state === 'DEAD') {
        en.deathTimer -= dt;
        const { key, spec } = getEnemyAnimSpec(en);
        if (en.lastAnimState !== key) {
          en.lastAnimState = key;
          en.frame = 0;
          en.frameTimer = 0;
        }
        en.frameTimer += dt;
        if (en.frameTimer >= spec.speed) {
          en.frameTimer = 0;
          en.frame = Math.min(spec.totalFrames - 1, en.frame + 1);
        }
        if (en.deathTimer <= 0) this.enemies.splice(i, 1);
        continue;
      }
      if (en.hurtTimer > 0) en.hurtTimer = Math.max(0, en.hurtTimer - dt);
      if (en.attackCooldown > 0) en.attackCooldown = Math.max(0, en.attackCooldown - dt);
      if (en.attackAnimTimer && en.attackAnimTimer > 0) {
        en.attackAnimTimer = Math.max(0, en.attackAnimTimer - dt);
      }

      const dist = Math.hypot(this.playerEntity.position.x - en.x, this.playerEntity.position.y - en.y);
      if (dist > 36) continue;

      if (dist < 7.5 && !this.isDead) {
        const dxToPlayer = this.playerEntity.position.x - en.x;
        if (Math.abs(dxToPlayer) > 0.01) en.facing = dxToPlayer < 0 ? 'LEFT' : 'RIGHT';

        if (dist < 1.2 && en.attackCooldown <= 0) {
          en.state = 'ATTACK';
          const { spec } = getEnemyAnimSpec(en);
          en.attackCooldown = 1.4;
          en.attackAnimTimer = spec.totalFrames * spec.speed;
          en.lastAnimState = 'ATTACK';
          en.frame = 0;
          en.frameTimer = 0;
          en.vx = 0;
          en.vy = 0;
          if (!this.playerEntity.isGuarding) {
            this.hurtTimer = 0.45;
            this.playerEntity.health = Math.max(0, this.playerEntity.health - en.damage);
            this.player.health = this.playerEntity.health;
            this.onPlayerHurt?.();
            if (this.playerEntity.health <= 0) {
              this.isDead = true;
              this.deathTimer = 0;
              this.onPlayerDied?.();
            }
          } else {
            this.onShieldBlock?.();
            this.spawnVfx('vfx_glint_2', this.playerEntity.position.x, this.playerEntity.position.y - 0.3, this.player.z, 4, 0.06, 1.5);
          }
        } else if (en.attackAnimTimer && en.attackAnimTimer > 0) {
          en.state = 'ATTACK';
          en.vx = 0;
          en.vy = 0;
        } else if (dist >= 1.15) {
          en.state = 'CHASE';
          const ang = Math.atan2(this.playerEntity.position.y - en.y, this.playerEntity.position.x - en.x);
          en.vx = Math.cos(ang) * en.speed;
          en.vy = Math.sin(ang) * en.speed;
          const nx = en.x + en.vx * dt;
          const ny = en.y + en.vy * dt;
          if (this.detector.isWalkable(nx, ny)) {
            en.x = nx;
            en.y = ny;
          } else {
            en.vx = 0;
            en.vy = 0;
          }
        } else {
          // Waiting in melee range for attackCooldown: stand ready instead of spamming attack swing
          en.state = 'IDLE';
          en.vx = 0;
          en.vy = 0;
        }
      } else {
        en.patrolTimer -= dt;
        if (en.patrolTimer <= 0) {
          en.patrolTimer = 2.5 + Math.random() * 2.5;
          if (Math.random() < 0.45) {
            en.state = 'IDLE';
            en.vx = 0;
            en.vy = 0;
          } else {
            en.state = 'PATROL';
            const ang = Math.random() * Math.PI * 2;
            en.vx = Math.cos(ang) * en.speed * 0.55;
            en.vy = Math.sin(ang) * en.speed * 0.55;
            if (Math.abs(en.vx) > 0.01) en.facing = en.vx < 0 ? 'LEFT' : 'RIGHT';
          }
        }
        if (en.state === 'PATROL') {
          const nx = en.x + en.vx * dt;
          const ny = en.y + en.vy * dt;
          if (this.detector.isWalkable(nx, ny)) {
            en.x = nx;
            en.y = ny;
          } else {
            en.vx = -en.vx;
            en.vy = -en.vy;
            if (Math.abs(en.vx) > 0.01) en.facing = en.vx < 0 ? 'LEFT' : 'RIGHT';
          }
        }
      }

      const { key: visualKey, spec } = getEnemyAnimSpec(en);
      if (en.lastAnimState !== visualKey) {
        en.lastAnimState = visualKey;
        en.frame = 0;
        en.frameTimer = 0;
      }
      en.frameTimer += dt;
      if (en.frameTimer >= spec.speed) {
        en.frameTimer = 0;
        if (spec.loop) {
          en.frame = (en.frame + 1) % spec.totalFrames;
        } else {
          en.frame = Math.min(spec.totalFrames - 1, en.frame + 1);
        }
      }
      this.getEntityZ(en.id, en.x, en.y, world, dt);
    }

    // 4. Update Ambient Ground Birds, VFX Particles, & HeartParticles
    this.updateEffectsAndBirds(dt, world);
  }

  private updateEffectsAndBirds(dt: number, world?: WorldV2): void {
    const px = this.playerEntity.position.x;
    const py = this.playerEntity.position.y;
    for (const b of this.birds) {
      b.stateTimer -= dt;
      if (b.stateTimer <= 0) {
        b.isIdle = !b.isIdle;
        b.stateTimer = b.isIdle ? 1.8 + Math.random() * 2.8 : 2.0 + Math.random() * 3.0;
        if (!b.isIdle) {
          // Bias gently back toward player region when wandering far
          const dist = Math.hypot(b.x - px, b.y - py);
          const ang =
            dist > 28
              ? Math.atan2(py - b.y, px - b.x) + (Math.random() - 0.5) * 0.8
              : Math.random() * Math.PI * 2;
          const spd = 0.42 + Math.random() * 0.25;
          b.vx = Math.cos(ang) * spd;
          b.vy = Math.sin(ang) * spd;
        }
      }

      if (!b.isIdle) {
        const nx = b.x + b.vx * dt;
        const ny = b.y + b.vy * dt;
        const cell = world?.getTerrainCell(Math.floor(nx), Math.floor(ny));
        const blocked =
          (cell && cell.waterLevel > 0) ||
          (this.detector && !this.detector.isWalkable(nx, ny));
        if (blocked) {
          // Turn calmly away instead of sliding into water/walls
          b.vx = -b.vx * 0.8;
          b.vy = -b.vy * 0.8;
          b.isIdle = true;
          b.stateTimer = 1.0 + Math.random() * 1.5;
        } else {
          b.x = nx;
          b.y = ny;
        }
        b.timer += dt;
        if (b.timer >= 0.22) {
          b.timer = 0;
          b.frame = (b.frame + 1) % 4;
        }
      } else {
        b.frame = 0;
        b.timer = 0;
      }
    }
    for (let i = this.vfx.length - 1; i >= 0; i--) {
      const v = this.vfx[i];
      v.timer += dt;
      if (v.timer >= v.speed) {
        v.timer = 0;
        v.frame++;
        if (v.frame >= v.totalFrames) this.vfx.splice(i, 1);
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.y += pt.vy * dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
  }

  private updateNightEnemySpawning(
    dt: number,
    world: WorldV2,
    isDuskOrNight: boolean,
    weather: 'clear' | 'overcast' | 'rain' | 'storm'
  ): void {
    // Burn exposed enemies in daylight (unless storming)
    if (!isDuskOrNight && weather !== 'storm') {
      for (const en of this.enemies) {
        if (en.state === 'DEAD') continue;
        const cell = world.getTerrainCell(Math.floor(en.x), Math.floor(en.y));
        if (cell && cell.biome !== 'swamp_ruins') {
          en.hp -= dt * 7;
          if (en.hurtTimer <= 0) en.hurtTimer = 0.2;
          if (en.hp <= 0) {
            en.state = 'DEAD';
            en.deathTimer = 1.2;
            en.frame = 0;
            en.frameTimer = 0;
          }
        }
      }
      return;
    }

    // Spawn night/storm monsters around players (2 per wave)
    this.nightSpawnTimer -= dt;
    if (this.nightSpawnTimer > 0 || this.enemies.length >= 24) return;
    this.nightSpawnTimer = weather === 'storm' ? 3.5 : 4.5;

    const anchors: Array<{ x: number; y: number }> = [
      { x: this.playerEntity.position.x, y: this.playerEntity.position.y },
    ];
    for (const rp of this.remotePlayers.values()) {
      anchors.push({ x: rp.entity.position.x, y: rp.entity.position.y });
    }
    const anchor = anchors[Math.floor(Math.random() * anchors.length)];

    let spawned = 0;
    for (let attempt = 0; attempt < 8 && spawned < 2; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 8 + Math.random() * 10;
      const sx = anchor.x + Math.cos(angle) * dist;
      const sy = anchor.y + Math.sin(angle) * dist;
      const tx = Math.floor(sx);
      const ty = Math.floor(sy);
      world.ensureChunksAround(tx, ty, 1);
      const cell = world.getTerrainCell(tx, ty);
      if (cell && cell.waterLevel === 0 && cell.slope <= 1 && this.detector.isWalkable(sx, sy)) {
        const isSkel = Math.random() < 0.45;
        const eid = this.nextEntityId++;
        this.enemies.push({
          id: eid,
          type: isSkel ? 'skeleton' : 'goblin',
          x: sx,
          y: sy,
          vx: 0,
          vy: 0,
          hp: isSkel ? 45 : 35,
          maxHp: isSkel ? 45 : 35,
          speed: isSkel ? 2.15 : 2.55,
          damage: isSkel ? 10 : 8,
          state: 'IDLE',
          patrolTimer: 1.0,
          attackCooldown: 0,
          hurtTimer: 0,
          deathTimer: 0,
          facing: 'LEFT',
          frame: 0,
          frameTimer: 0,
        });
        this.visualZ.set(eid, cell.height);
        spawned++;
      }
    }
  }

  public damageNearbyEnemies(
    worldX: number,
    worldY: number,
    dmg = 18,
    attackerX = this.playerEntity.position.x,
    attackerY = this.playerEntity.position.y,
    attackerId: string = 'local',
    applyAuthoritative = true,
    world?: WorldV2,
    cone?: { angle: number; radius?: number; halfArcRad?: number },
  ): boolean {
    let hit = false;
    const isHit = (tx: number, ty: number, legacyTargetDist: number, legacySelfDist: number) => {
      if (cone) {
        return isTargetInHitCone(
          attackerX,
          attackerY,
          tx,
          ty,
          cone.angle,
          cone.radius ?? HIT_CONE_RADIUS,
          cone.halfArcRad ?? HIT_CONE_HALF_ARC_RAD,
        );
      }
      return (
        Math.hypot(tx - worldX, ty - worldY) < legacyTargetDist ||
        Math.hypot(tx - attackerX, ty - attackerY) < legacySelfDist
      );
    };

    // 1. Enemies
    for (const en of this.enemies) {
      if (en.state === 'DEAD') continue;
      if (isHit(en.x, en.y, 2.2, 1.9)) {
        if (applyAuthoritative) {
          en.hp -= dmg;
          en.hurtTimer = 0.35;
          en.frame = 0;
          const ang = Math.atan2(en.y - attackerY, en.x - attackerX);
          const kx = en.x + Math.cos(ang) * 0.4;
          const ky = en.y + Math.sin(ang) * 0.4;
          if (this.detector.isWalkable(kx, ky)) {
            en.x = kx;
            en.y = ky;
          }
          if (en.hp <= 0) {
            en.state = 'DEAD';
            en.deathTimer = 1.2;
            en.frame = 0;
            const ez = world ? this.getVisualZ(en.id, en.x, en.y, world) : this.player.z;
            if (attackerId === 'local') this.player.stone += 1;
            this.onEnemyKilled?.(en, ez);
          }
        }
        this.spawnVfx('vfx_glint_2', en.x, en.y - 0.3, this.player.z, 4, 0.06, 1.6);
        hit = true;
      }
    }

    // 2. NPCs & Guards (FIX: never pass undefined as any as world!)
    for (const n of this.npcs) {
      if (n.behaviorState === 'DEAD') continue;
      if (isHit(n.position.x, n.position.y, 2.0, 1.7)) {
        if (applyAuthoritative) {
          n.onDamaged(dmg, attackerX, attackerY, 'player', attackerId);
          if (n.health <= 0) {
            n.behaviorState = 'DEAD';
            n.deathTimer = 1.3;
          }
          // Nearby guards defend attacked villagers!
          for (const g of this.npcs) {
            if (g.id !== n.id && (g.role === 'guard' || g.role === 'guide') && g.behaviorState !== 'DEAD') {
              if (Math.hypot(g.position.x - n.position.x, g.position.y - n.position.y) < 14) {
                g.combatTarget = { id: attackerId, type: 'player', x: attackerX, y: attackerY };
                g.currentExpression = { type: 'alerted', timer: 4.0 };
              }
            }
          }
        }
        const nz = world ? this.getVisualZ(n.id, n.position.x, n.position.y, world) : (this.visualZ.get(n.id) ?? this.player.z);
        this.spawnVfx('vfx_glint_2', n.position.x, n.position.y - 0.3, nz, 4, 0.06, 1.4);
        hit = true;
      }
    }

    // 3. Animals (cow, sheep, pig, chicken, duck, rabbit, deer)
    for (const a of this.animals) {
      if (a.behaviorState === 'DEAD') continue;
      if (isHit(a.position.x, a.position.y, 2.0, 1.7)) {
        if (applyAuthoritative) {
          a.takeDamage(dmg);
          a.hurtTimer = 0.35;
          const ang = Math.atan2(a.position.y - attackerY, a.position.x - attackerX);
          const fx = a.position.x + Math.cos(ang) * 5;
          const fy = a.position.y + Math.sin(ang) * 5;
          if (this.detector.isWalkable(fx, fy)) {
            a.setTarget(fx, fy);
          }
          if (a.health <= 0) {
            a.behaviorState = 'DEAD';
            a.deathTimer = 1.0;
            a.clearTarget();
            const az = world ? this.getVisualZ(a.id, a.position.x, a.position.y, world) : this.player.z;
            this.onAnimalHunted?.(a.species, a.position.x, a.position.y, az);
          }
        }
        this.spawnVfx('vfx_dust_general', a.position.x, a.position.y - 0.2, this.player.z, 6, 0.06, 1.3);
        hit = true;
      }
    }

    return hit;
  }

  public upsertRemotePlayer(
    sessionId: string,
    name: string,
    hairstyle: string,
    x: number,
    y: number,
    vx: number,
    vy: number,
    facing: 'LEFT' | 'RIGHT',
    isSprinting: boolean,
    world: WorldV2,
    dt = 0.016,
    remoteAction?: string,
    remoteZ?: number
  ): void {
    let rp = this.remotePlayers.get(sessionId);
    const cell = world.getTerrainCell(Math.floor(x), Math.floor(y));
    const rz = cell ? (cell.waterLevel > 0 ? cell.waterLevel : cell.height) : 3;
    const isMoving = Math.hypot(vx, vy) > 0.05;

    if (!rp) {
      const ent = new Player(this.nextEntityId++, SPECIES_CONFIGS.player, x, y, hairstyle || 'longhair');
      (ent as any).customTitle = name || 'Explorer';
      rp = {
        sessionId,
        name: name || 'Explorer',
        hairstyle: hairstyle || 'longhair',
        x,
        y,
        z: rz,
        vx,
        vy,
        facing,
        isMoving,
        isSprinting,
        behaviorState: isMoving ? 'WALK' : 'IDLE',
        actionTimer: 0,
        animTime: 0,
        entity: ent,
      };
      this.remotePlayers.set(sessionId, rp);
      this.visualZ.set(ent.id, rz);
    } else {
      rp.name = name || rp.name;
      rp.hairstyle = hairstyle || rp.hairstyle;
      rp.x = x;
      rp.y = y;
      const physZ = this.getEntityZ(rp.entity.id, x, y, world, dt);
      if (typeof remoteZ === 'number') {
        rp.z = rp.z + (remoteZ - rp.z) * Math.min(1, dt * 18);
        this.visualZ.set(rp.entity.id, rp.z);
      } else {
        rp.z = physZ;
      }
      rp.vx = vx;
      rp.vy = vy;
      rp.facing = facing;
      rp.isMoving = isMoving;
      rp.isSprinting = isSprinting;
      rp.entity.position.x = x;
      rp.entity.position.y = y;
      rp.entity.hairstyle = rp.hairstyle;
      (rp.entity as any).customTitle = rp.name;
      rp.entity.anim.flipX = facing === 'LEFT';
      rp.entity.movement.isMoving = isMoving;
    }

    if (rp.actionTimer > 0) {
      rp.actionTimer = Math.max(0, rp.actionTimer - dt);
      const act = rp.entity.anim.action || 'ATTACK';
      const def = HUMAN_ANIMATIONS[act] || HUMAN_ANIMATIONS.ATTACK;
      rp.entity.anim.showTool = true;
      rp.entity.anim.frameTimer += dt;
      if (rp.entity.anim.frameTimer >= def.speed) {
        rp.entity.anim.frameTimer = 0;
        rp.entity.anim.currentFrame = Math.min(def.totalFrames - 1, rp.entity.anim.currentFrame + 1);
      }
      if (rp.actionTimer === 0) {
        rp.behaviorState = isMoving ? 'WALK' : 'IDLE';
        rp.entity.anim.action = isMoving ? (isSprinting ? 'RUN' : 'WALK') : 'IDLE';
        rp.entity.anim.currentFrame = 0;
        rp.entity.anim.frameTimer = 0;
      }
    } else {
      const validRemote = remoteAction && HUMAN_ANIMATIONS[remoteAction] ? remoteAction : null;
      const act = validRemote || (isMoving ? (isSprinting ? 'RUN' : 'WALK') : 'IDLE');
      const def = HUMAN_ANIMATIONS[act] || HUMAN_ANIMATIONS.IDLE;
      if (rp.entity.anim.action !== act) {
        rp.entity.anim.currentFrame = 0;
        rp.entity.anim.frameTimer = 0;
      }
      rp.behaviorState = act === 'ATTACK' ? 'ATTACK' : isMoving ? 'WALK' : 'IDLE';
      rp.entity.anim.action = act;
      rp.entity.anim.showTool = true;
      rp.entity.behaviorState = rp.behaviorState;
      if (act === 'CARRY' && !isMoving) {
        rp.entity.anim.currentFrame = 0;
        rp.entity.anim.frameTimer = 0;
      } else {
        rp.entity.anim.frameTimer += dt;
        if (rp.entity.anim.frameTimer >= def.speed) {
          rp.entity.anim.frameTimer = 0;
          rp.entity.anim.currentFrame = (rp.entity.anim.currentFrame + 1) % def.totalFrames;
        }
      }
    }
    rp.entity.behaviorState = rp.behaviorState;
    rp.entity.updateJumpAnimation(dt);
  }

  public triggerRemoteAction(
    sessionId: string,
    anim: string,
    ax?: number,
    ay?: number
  ): void {
    const rp = this.remotePlayers.get(sessionId);
    if (!rp) return;
    if (anim === 'JUMP') {
      rp.entity.jump();
      return;
    }
    const def = HUMAN_ANIMATIONS[anim] || HUMAN_ANIMATIONS.ATTACK;
    rp.behaviorState = anim === 'ATTACK' ? 'ATTACK' : 'WORKING';
    rp.actionTimer = Math.max(0.38, def.totalFrames * def.speed);
    rp.entity.anim.action = anim;
    rp.entity.anim.showTool = true;
    rp.entity.behaviorState = rp.behaviorState;
    rp.entity.anim.currentFrame = 0;
    rp.entity.anim.frameTimer = 0;

    if (anim !== 'DOING') return;

    const px = ax ?? rp.x;
    const py = ay ?? rp.y;
    for (const a of this.animals) {
      if (Math.hypot(a.position.x - px, a.position.y - py) < 1.8) {
        a.triggerPetJumps();
        a.interaction.isPetted = true;
        a.interaction.pettedTimer = 2.0;
        rp.entity.triggerJump(8, 0.26);
        this.particles.push({
          id: this.nextParticleId++,
          x: a.position.x,
          y: a.position.y - 0.5,
          vx: 0,
          vy: -0.6,
          life: 1.2,
          maxLife: 1.2,
          alpha: 1,
          scale: 1,
          color: '#fb7185',
          wobbleSpeed: 5,
          wobbleAmp: 0.04,
        });
      }
    }
    for (const n of this.npcs) {
      if (Math.hypot(n.position.x - px, n.position.y - py) < 2.0) {
        n.currentExpression = { type: 'chat', timer: 2.5 };
      }
    }
  }

  public exportEntitiesSync(): {
    animals: Array<{ id: number; sp: SpeciesType; x: number; y: number; fx: boolean; bs: string; af: number; hp: number; ht: boolean }>;
    npcs: Array<{ id: number; role: NPCRole; x: number; y: number; fx: boolean; bs: string; af: number; ex: string | null; hp: number; ht: boolean; sl: boolean }>;
    enemies: Array<{ id: number; type: V2Enemy['type']; x: number; y: number; st: string; fx: string; fr: number; hp: number; ht: boolean }>;
    birds: Array<{ id: number; x: number; y: number; vx: number; vy: number; fr: number }>;
  } {
    return {
      animals: this.animals.map((a) => ({
        id: a.id,
        sp: a.species,
        x: Math.round(a.position.x * 100) / 100,
        y: Math.round(a.position.y * 100) / 100,
        fx: a.anim.flipX,
        bs: a.behaviorState,
        af: a.anim.currentFrame,
        hp: Math.round(a.health),
        ht: Boolean(a.hurtTimer && a.hurtTimer > 0),
      })),
      npcs: this.npcs.map((n) => ({
        id: n.id,
        role: n.role ?? 'villager',
        x: Math.round(n.position.x * 100) / 100,
        y: Math.round(n.position.y * 100) / 100,
        fx: n.anim.flipX,
        bs: n.behaviorState,
        af: n.anim.currentFrame,
        ex: n.currentExpression ? n.currentExpression.type : null,
        hp: Math.round(n.health),
        ht: Boolean(n.hurtTimer && n.hurtTimer > 0),
        sl: Boolean(n.isSleeping),
      })),
      enemies: this.enemies.map((e) => ({
        id: e.id,
        type: e.type,
        x: Math.round(e.x * 100) / 100,
        y: Math.round(e.y * 100) / 100,
        st: e.state,
        fx: e.facing,
        fr: e.frame,
        hp: Math.round(e.hp),
        ht: e.hurtTimer > 0,
      })),
      birds: this.birds.map((b) => ({
        id: b.id,
        x: Math.round(b.x * 100) / 100,
        y: Math.round(b.y * 100) / 100,
        vx: Math.round(b.vx * 100) / 100,
        vy: Math.round(b.vy * 100) / 100,
        fr: b.frame,
      })),
    };
  }

  public applyEntitiesSync(
    data: { animals?: any[]; npcs?: any[]; enemies?: any[]; birds?: any[] },
    world: WorldV2,
    interpolator?: { push: (id: string, x: number, y: number, vx?: number, vy?: number) => void }
  ): void {
    const now = Date.now();
    if (Array.isArray(data.animals)) {
      const byId = new Map(this.animals.map((a) => [a.id, a]));
      const nextAnimals: Animal[] = [];
      for (const sa of data.animals) {
        let a = byId.get(sa.id);
        if (!a) {
          const cfg = SPECIES_CONFIGS[sa.sp as SpeciesType] ?? SPECIES_CONFIGS.cow;
          a = new Animal(sa.id, cfg, sa.x, sa.y);
          const cell = world.getTerrainCell(Math.floor(sa.x), Math.floor(sa.y));
          this.visualZ.set(a.id, cell ? (cell.waterLevel > 0 ? cell.waterLevel : cell.height) : 3);
        }
        a.anim.flipX = Boolean(sa.fx);
        a.behaviorState = sa.bs || 'IDLE';
        a.anim.currentFrame = sa.af ?? 0;
        if (typeof sa.hp === 'number') a.health = sa.hp;
        a.hurtTimer = sa.ht ? 0.25 : 0;
        if (interpolator) {
          interpolator.push(`animal_${a.id}`, sa.x, sa.y, 0, 0);
        } else {
          a.position.x = sa.x;
          a.position.y = sa.y;
        }
        nextAnimals.push(a);
      }
      this.animals = nextAnimals;
    }

    if (Array.isArray(data.npcs)) {
      const byId = new Map(this.npcs.map((n) => [n.id, n]));
      const nextNpcs: NPC[] = [];
      for (const sn of data.npcs) {
        let n = byId.get(sn.id);
        if (!n) {
          n = new NPC(sn.id, SPECIES_CONFIGS.villager, sn.x, sn.y, sn.x, sn.y, sn.role || 'villager');
          const cell = world.getTerrainCell(Math.floor(sn.x), Math.floor(sn.y));
          this.visualZ.set(n.id, cell ? (cell.waterLevel > 0 ? cell.waterLevel : cell.height) : 3);
        }
        n.anim.flipX = Boolean(sn.fx);
        n.behaviorState = sn.bs || 'IDLE';
        n.anim.currentFrame = sn.af ?? 0;
        if (typeof sn.hp === 'number') n.health = sn.hp;
        n.hurtTimer = sn.ht ? 0.25 : 0;
        n.isSleeping = Boolean(sn.sl);
        if (sn.ex) {
          n.currentExpression = { type: sn.ex, timer: 1.5 };
        } else if (n.currentExpression && now > 0) {
          n.currentExpression = undefined;
        }
        if (interpolator) {
          interpolator.push(`npc_${n.id}`, sn.x, sn.y, 0, 0);
        } else {
          n.position.x = sn.x;
          n.position.y = sn.y;
        }
        nextNpcs.push(n);
      }
      this.npcs = nextNpcs;
    }

    if (Array.isArray(data.enemies)) {
      const byId = new Map(this.enemies.map((e) => [e.id, e]));
      const nextEnemies: V2Enemy[] = [];
      for (const se of data.enemies) {
        let e = byId.get(se.id);
        if (!e) {
          e = {
            id: se.id,
            type: se.type || 'goblin',
            x: se.x,
            y: se.y,
            vx: 0,
            vy: 0,
            hp: se.hp ?? 35,
            maxHp: 45,
            speed: 2.2,
            damage: 8,
            state: se.st || 'IDLE',
            patrolTimer: 1,
            attackCooldown: 0,
            hurtTimer: 0,
            deathTimer: 0,
            facing: se.fx || 'LEFT',
            frame: se.fr ?? 0,
            frameTimer: 0,
          };
          const cell = world.getTerrainCell(Math.floor(se.x), Math.floor(se.y));
          this.visualZ.set(e.id, cell ? cell.height : 3);
        }
        e.state = se.st || 'IDLE';
        e.facing = se.fx || 'LEFT';
        e.frame = se.fr ?? 0;
        e.hp = se.hp ?? e.hp;
        e.hurtTimer = se.ht ? 0.25 : 0;
        if (interpolator) {
          interpolator.push(`enemy_${e.id}`, se.x, se.y, 0, 0);
        } else {
          e.x = se.x;
          e.y = se.y;
        }
        nextEnemies.push(e);
      }
      this.enemies = nextEnemies;
    }

    if (Array.isArray(data.birds)) {
      const byId = new Map(this.birds.map((b) => [b.id, b]));
      const nextBirds: V2Bird[] = [];
      for (const sb of data.birds) {
        let b = byId.get(sb.id);
        if (!b) {
          b = {
            id: sb.id,
            x: sb.x,
            y: sb.y,
            vx: sb.vx ?? 0,
            vy: sb.vy ?? 0,
            frame: sb.fr ?? 0,
            timer: 0,
            stateTimer: 2.0,
            isIdle: Math.hypot(sb.vx ?? 0, sb.vy ?? 0) < 0.05,
          };
        } else {
          b.vx = sb.vx ?? b.vx;
          b.vy = sb.vy ?? b.vy;
        }
        if (interpolator) {
          interpolator.push(`bird_${b.id}`, sb.x, sb.y, sb.vx ?? 0, sb.vy ?? 0);
        } else {
          b.x = sb.x;
          b.y = sb.y;
        }
        nextBirds.push(b);
      }
      this.birds = nextBirds;
    }
  }

  public updateGuestEntities(
    dt: number,
    world: WorldV2,
    interpolator: {
      getInterpolatedEntity: (id: string, cx: number, cy: number, dt: number) => { x: number; y: number; isMoving: boolean };
    }
  ): void {
    for (const a of this.animals) {
      const res = interpolator.getInterpolatedEntity(`animal_${a.id}`, a.position.x, a.position.y, dt);
      a.position.x = res.x;
      a.position.y = res.y;
      a.movement.isMoving = res.isMoving;
      a.updateJumpAnimation(dt);
      this.getEntityZ(a.id, a.position.x, a.position.y, world, dt);
    }
    for (const n of this.npcs) {
      const res = interpolator.getInterpolatedEntity(`npc_${n.id}`, n.position.x, n.position.y, dt);
      n.position.x = res.x;
      n.position.y = res.y;
      n.movement.isMoving = res.isMoving;
      const nz = this.getEntityZ(n.id, n.position.x, n.position.y, world, dt);
      const ngz = this.getGroundZ(n.position.x, n.position.y, world);
      const nvz = this.verticalVel.get(n.id) ?? 0;
      if (Math.abs(nz - ngz) > 0.1 || Math.abs(nvz) > 0.5) {
        if (n.anim.action !== 'JUMP') {
          n.anim.action = 'JUMP';
          n.anim.currentFrame = 0;
          n.anim.frameTimer = 0;
        } else {
          n.anim.frameTimer += dt;
          if (n.anim.frameTimer >= 0.07) {
            n.anim.frameTimer = 0;
            n.anim.currentFrame = (n.anim.currentFrame + 1) % 9;
          }
        }
      } else if (n.anim.action === 'JUMP') {
        n.anim.action = undefined;
        n.anim.currentFrame = 0;
        n.anim.frameTimer = 0;
      }
    }
    for (const e of this.enemies) {
      const res = interpolator.getInterpolatedEntity(`enemy_${e.id}`, e.x, e.y, dt);
      e.x = res.x;
      e.y = res.y;
      this.getEntityZ(e.id, e.x, e.y, world, dt);
    }
    for (const b of this.birds) {
      const res = interpolator.getInterpolatedEntity(`bird_${b.id}`, b.x, b.y, dt);
      b.x = res.x;
      b.y = res.y;
      b.timer += dt;
      if (b.timer >= 0.12) {
        b.timer = 0;
        b.frame = (b.frame + 1) % 4;
      }
    }
    for (let i = this.vfx.length - 1; i >= 0; i--) {
      const v = this.vfx[i];
      v.timer += dt;
      if (v.timer >= v.speed) {
        v.timer = 0;
        v.frame++;
        if (v.frame >= v.totalFrames) this.vfx.splice(i, 1);
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.y += pt.vy * dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
  }
}
