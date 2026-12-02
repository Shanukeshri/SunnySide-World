import { LivingEntity } from './LivingEntity';
import { SpeciesConfig } from './types';
import { EnvironmentDetector } from './EnvironmentDetector';

function seededRand(seed: number, step: number, subIndex: number = 0): number {
  let h = (seed * 374761393 + step * 668265263 + subIndex * 12345) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class Animal extends LivingEntity {
  private stateTimer: number = 0;
  private aiDecisionCount: number = 0;

  // Husbandry, Breeding & Production:
  public isBaby: boolean = false;
  public growthTimer: number = 0;
  public loveTimer: number = 0;
  public gestationTimer: number = 0;
  public hasMilk: boolean = true;
  public hasWool: boolean = true;
  public eggTimer: number = 0;
  public parentId?: number;

  constructor(id: number, config: SpeciesConfig, initialX: number, initialY: number) {
    super(id, config, initialX, initialY);
  }

  private computeFlockingForces(allAnimals: Animal[]): {
    neighbors: number;
    cohX: number;
    cohY: number;
    alignX: number;
    alignY: number;
    sepX: number;
    sepY: number;
    fleeAlert: boolean;
  } {
    const flockRadius = this.species === 'chicken' || this.species === 'sheep' ? 7.5 : 9.0;
    const minSep = this.species === 'chicken' ? 0.95 : 1.25;
    let neighbors = 0;
    let sumX = 0;
    let sumY = 0;
    let alignX = 0;
    let alignY = 0;
    let sepX = 0;
    let sepY = 0;
    let fleeAlert = false;
    const baseSpeed = this.config.movementSpeed ?? this.config.defaultSpeed;

    for (const other of allAnimals) {
      if (other === this || other.species !== this.species || other.behaviorState === 'DEAD') {
        continue;
      }
      const dx = other.position.x - this.position.x;
      const dy = other.position.y - this.position.y;
      const dist = Math.hypot(dx, dy);
      if (dist > flockRadius || dist < 0.0001) continue;

      neighbors++;
      sumX += other.position.x;
      sumY += other.position.y;

      // Alignment with moving flockmates
      if (other.movement.isMoving && other.movement.targetX !== null && other.movement.targetY !== null) {
        const odx = other.movement.targetX - other.position.x;
        const ody = other.movement.targetY - other.position.y;
        const od = Math.hypot(odx, ody);
        if (od > 0.05) {
          alignX += odx / od;
          alignY += ody / od;
        }
      }

      // Flee propagation inside close herd radius
      if (dist < 4.5 && other.movement.speed > baseSpeed * 1.35) {
        fleeAlert = true;
      }

      // Separation force to maintain comfortable spacing
      if (dist < minSep) {
        const push = (minSep - dist) / minSep;
        sepX -= (dx / dist) * push;
        sepY -= (dy / dist) * push;
      }
    }

    const cohX = neighbors > 0 ? sumX / neighbors - this.position.x : 0;
    const cohY = neighbors > 0 ? sumY / neighbors - this.position.y : 0;
    return { neighbors, cohX, cohY, alignX, alignY, sepX, sepY, fleeAlert };
  }

  updateAI(dt: number, det: EnvironmentDetector, worldTime?: any, worldManager?: any) {
    if (this.behaviorState === 'DEAD') return;

    if (this.interaction.isPetted) {
      if (this.interaction.pettedTimer > 0) {
        this.interaction.pettedTimer = Math.max(0, this.interaction.pettedTimer - dt);
      }
      if (this.interaction.pettedTimer <= 0) {
        this.interaction.isPetted = false;
        this.behaviorState = 'IDLE';
        this.stateTimer = 1.0;
      }
      return;
    }

    const allowWater = Boolean(this.config.isAmphibious || this.config.isAquatic);
    const waterOnly = Boolean(this.config.isAquatic && !this.config.isAmphibious);
    const flockList: Animal[] | null = Array.isArray(worldManager?.animals) ? worldManager.animals : null;
    const flock = flockList ? this.computeFlockingForces(flockList) : null;
    const baseSpeed = this.config.movementSpeed ?? this.config.defaultSpeed;

    // Continuous separation & flock scatter response
    if (flock && flock.neighbors > 0) {
      if (flock.fleeAlert && this.movement.speed <= baseSpeed * 1.1) {
        this.behaviorState = 'WANDER';
        this.stateTimer = 2.0;
        this.movement.speed = baseSpeed * 1.5;
      }
      const sepMag = Math.hypot(flock.sepX, flock.sepY);
      if (sepMag > 0.15) {
        const nudge = Math.min(0.65, sepMag) * dt * baseSpeed * 0.9;
        const nx = this.position.x + (flock.sepX / sepMag) * nudge;
        const ny = this.position.y + (flock.sepY / sepMag) * nudge;
        if (det.isAreaWalkable(nx, ny, 0.20, 0.14, allowWater, waterOnly)) {
          this.position.x = nx;
          this.position.y = ny;
        }
      }
    }

    this.stateTimer -= dt;

    if (this.stateTimer <= 0) {
      const step = ++this.aiDecisionCount;
      if (this.behaviorState === 'IDLE' || this.behaviorState === 'EATING') {
        this.behaviorState = 'WANDER';
        const rDuration = seededRand(this.id, step, 1);
        this.stateTimer = this.config.wanderDurationMin + rDuration * (this.config.wanderDurationMax - this.config.wanderDurationMin);

        // Drift wander origin slowly with deterministic herd direction + live flock centroid
        if (worldTime) {
          const herdId = Math.floor(this.id / 5);
          const timePhase = Math.floor(worldTime.totalSeconds / 30);
          const pseudoRandom = Math.sin(herdId * 12.9898 + timePhase * 78.233) * 43758.5453;
          const sharedAngle = (pseudoRandom - Math.floor(pseudoRandom)) * Math.PI * 2;
          const nextOriginX = this.movement.wanderOriginX + Math.cos(sharedAngle) * 1.5;
          const nextOriginY = this.movement.wanderOriginY + Math.sin(sharedAngle) * 1.5;
          if (det.isAreaWalkable(nextOriginX, nextOriginY, 0.20, 0.14, allowWater, waterOnly)) {
            this.movement.wanderOriginX = nextOriginX;
            this.movement.wanderOriginY = nextOriginY;
          }
        }
        if (flock && flock.neighbors > 0) {
          // Keep wander origin anchored near living flockmates so herds stay together while roaming
          const targetOrigX = this.position.x + flock.cohX * 0.45;
          const targetOrigY = this.position.y + flock.cohY * 0.45;
          if (det.isAreaWalkable(targetOrigX, targetOrigY, 0.20, 0.14, allowWater, waterOnly)) {
            this.movement.wanderOriginX = targetOrigX;
            this.movement.wanderOriginY = targetOrigY;
          }
        }

        // Compute flock-blended wander target (cohesion + alignment + separation + organic jitter)
        const angle = seededRand(this.id, step, 2) * Math.PI * 2;
        const dist = (0.35 + 0.65 * seededRand(this.id, step, 3)) * this.movement.wanderRadius;
        let dirX = Math.cos(angle);
        let dirY = Math.sin(angle);

        if (flock && flock.neighbors > 0) {
          const cohDist = Math.hypot(flock.cohX, flock.cohY);
          const cohWeight = cohDist > 2.6 ? 1.55 : cohDist > 1.4 ? 0.85 : 0.25;
          if (cohDist > 0.05) {
            dirX += (flock.cohX / cohDist) * cohWeight;
            dirY += (flock.cohY / cohDist) * cohWeight;
          }
          const alignDist = Math.hypot(flock.alignX, flock.alignY);
          if (alignDist > 0.05) {
            dirX += (flock.alignX / alignDist) * 0.65;
            dirY += (flock.alignY / alignDist) * 0.65;
          }
          const sepDist = Math.hypot(flock.sepX, flock.sepY);
          if (sepDist > 0.05) {
            dirX += (flock.sepX / sepDist) * 0.9;
            dirY += (flock.sepY / sepDist) * 0.9;
          }
        }

        const dirLen = Math.hypot(dirX, dirY) || 1;
        const tx = this.position.x + (dirX / dirLen) * dist;
        const ty = this.position.y + (dirY / dirLen) * dist;

        if (det.isAreaWalkable(tx, ty, 0.20, 0.14, allowWater, waterOnly)) {
          this.setTarget(tx, ty);
        } else {
          this.behaviorState = 'IDLE';
          this.stateTimer = 1.0;
        }
      } else if (this.behaviorState === 'WANDER') {
        if (seededRand(this.id, step, 4) < 0.3) {
          this.behaviorState = 'EATING';
          this.stateTimer = this.config.eatingDuration || 3.0;
        } else {
          this.behaviorState = 'IDLE';
          const rIdle = seededRand(this.id, step, 5);
          this.stateTimer = this.config.idleDurationMin + rIdle * (this.config.idleDurationMax - this.config.idleDurationMin);
        }
        this.clearTarget();
      }
    }
  }

  onTargetReached() {
    this.behaviorState = 'IDLE';
    this.movement.speed = this.config.movementSpeed ?? this.config.defaultSpeed;
    const r = seededRand(this.id, ++this.aiDecisionCount, 6);
    this.stateTimer = this.config.idleDurationMin + r * (this.config.idleDurationMax - this.config.idleDurationMin);
  }

  onMovementBlocked() {
    this.behaviorState = 'IDLE';
    this.movement.speed = this.config.movementSpeed ?? this.config.defaultSpeed;
    this.stateTimer = 1.0;
  }

  fleeFrom(x: number, y: number, det: EnvironmentDetector) {
    // Dynamic flee behavior: boost speed and steer directly away from attacker
    this.behaviorState = 'WANDER';
    this.stateTimer = 3.0;
    this.movement.speed = (this.config.movementSpeed ?? this.config.defaultSpeed) * 2.2;
    const dx = this.position.x - x;
    const dy = this.position.y - y;
    const angle = Math.atan2(dy, dx);
    const tx = this.position.x + Math.cos(angle) * 5.5;
    const ty = this.position.y + Math.sin(angle) * 5.5;
    if (det.isAreaWalkable(tx, ty, 0.20, 0.14, Boolean(this.config.isAmphibious || this.config.isAquatic), Boolean(this.config.isAquatic && !this.config.isAmphibious))) {
      this.setTarget(tx, ty);
    }
  }

  pet() {
    if (!this.config.canPet) return false;
    this.interaction.isPetted = true;
    this.interaction.pettedTimer = this.interaction.pettedDuration;
    this.behaviorState = 'PETTED';
    this.stateTimer = this.interaction.pettedDuration;
    this.interaction.heartsEmitted = true;
    this.triggerPetJumps();
    return true;
  }

  feed() {
    if (!this.config.canFeed) return false;
    this.interaction.isPetted = true;
    this.interaction.pettedTimer = this.interaction.pettedDuration;
    this.behaviorState = 'EATING';
    this.stateTimer = this.interaction.pettedDuration;
    this.interaction.heartsEmitted = true;
    this.triggerPetJumps();
    return true;
  }
}
