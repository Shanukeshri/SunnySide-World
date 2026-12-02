import { LivingEntity } from "./LivingEntity";
import { SpeciesConfig } from "./types";
import { EnvironmentDetector } from "./EnvironmentDetector";

function seededRand(seed: number, step: number, subIndex: number = 0): number {
  let h = (seed * 374761393 + step * 668265263 + subIndex * 12345) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const HAIRSTYLE_VARIANTS = [
  "bowlhair",
  "curlyhair",
  "longhair",
  "mophair",
  "shorthair",
  "spikeyhair",
] as const;

export type NPCRole =
  | "blacksmith"
  | "builder"
  | "farmer"
  | "fisher"
  | "guard"
  | "guide"
  | "merchant"
  | "child"
  | "villager";

export interface NPCRoleConfig {
  role: NPCRole;
  title: string;
  compositeSheet?: string;
  totalFrames?: number;
  speed?: number;
  dialogue: string;
  hairstyle?: string;
}

export const NPC_ROLE_CONFIGS: Record<NPCRole, NPCRoleConfig> = {
  blacksmith: {
    role: "blacksmith",
    title: "Vulcan the Blacksmith",
    compositeSheet:
      "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Characters/Composites/blacksmith_spikeyhair_hammering_strip23.png",
    totalFrames: 23,
    speed: 0.08,
    dialogue:
      "Greetings traveler! I forge tools and sturdy hardware. Keep an iron pickaxe handy for mineral veins!",
    hairstyle: "spikeyhair",
  },
  builder: {
    role: "builder",
    title: "Bob the Builder",
    compositeSheet:
      "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Characters/Composites/builder_mophair_axe_strip10.png",
    totalFrames: 10,
    speed: 0.08,
    dialogue:
      "Timber is the foundation of every shelter. Chop oak trees with your axe to gather wood!",
    hairstyle: "mophair",
  },
  farmer: {
    role: "farmer",
    title: "Hayley the Farmer",
    compositeSheet:
      "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Characters/Composites/farmer_curlyhair_watering_strip5.png",
    totalFrames: 5,
    speed: 0.1,
    dialogue:
      "The crops look vibrant today! Till fertile soil with a shovel and keep them hydrated with a watering can.",
    hairstyle: "curlyhair",
  },
  fisher: {
    role: "fisher",
    title: "Finn the Fisher",
    compositeSheet:
      "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Characters/Composites/fisher_bowlhair_reeling_strip13.png",
    totalFrames: 13,
    speed: 0.08,
    dialogue:
      "The river is plentiful! Cast your rod into clear water and reel in fish for hearty meals.",
    hairstyle: "bowlhair",
  },
  guard: {
    role: "guard",
    title: "Gareth the Village Guard",
    dialogue:
      "I stand vigilant day and night. Any monster or trespasser seeking to harm our people will answer to my blade!",
    hairstyle: "longhair",
  },
  guide: {
    role: "guide",
    title: "Alden the Village Guide",
    dialogue:
      "Stay watchful when dusk arrives. Skeletons and forest goblins prowl the wilderness beyond our gates.",
    hairstyle: "longhair",
  },
  merchant: {
    role: "merchant",
    title: "Milo the Merchant",
    compositeSheet:
      "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Characters/Composites/merchant_longhair_waiting_strip9.png",
    totalFrames: 9,
    speed: 0.12,
    dialogue:
      "Welcome to Sunnyside Outpost! I trade valuable provisions, seeds, and craft essentials.",
    hairstyle: "longhair",
  },
  child: {
    role: "child",
    title: "Pip the Village Youth",
    compositeSheet:
      "/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Characters/Composites/child_bowlhair_jump_strip9.png",
    totalFrames: 9,
    speed: 0.08,
    dialogue: "Look at the ducks swimming in the pond! Aren't they quick?",
    hairstyle: "bowlhair",
  },
  villager: {
    role: "villager",
    title: "Villager", // Will be prefixed by a dynamic name
    dialogue:
      "It's a serene day in the settlement. Make sure your campfire is lit before nighttime.",
  },
};

export class NPC extends LivingEntity {
  public role?: NPCRole;
  public compositeSheet?: string;
  public compositeFrames?: number;
  public compositeSpeed?: number;
  public customTitle?: string;
  public customDialogue?: string;
  private stateTimer: number = 0;
  private aiDecisionCount: number = 0;

  public homeX: number;
  public homeY: number;

  // Dynamic 24-Hour Schedule, Emotions & Workstations
  public scheduleState: "SLEEP" | "STROLL" | "WORK" | "TAVERN" = "WORK";
  public workstation?: { x: number; y: number; type: string };
  public bedLocation?: { x: number; y: number };
  public happiness: number = 85; // 0 to 100
  public currentExpression?: {
    type: "love" | "chat" | "working" | "stress" | "alerted" | "sleep";
    timer: number;
  };

  // Sleep & Night Schedule
  public isSleeping: boolean = false;

  // Combat & Fighting Back
  public combatTarget: { id?: string | number; type: "player" | "enemy"; x: number; y: number } | null = null;
  public attackCooldown: number = 0;
  public attackDamage: number = 8;
  public attackRange: number = 1.3;
  public onAttackHit?: (target: { id?: string | number; type: "player" | "enemy"; x: number; y: number }) => void;
  public workspotTarget: {
    x: number;
    y: number;
    faceX?: number;
    faceY?: number;
    action: "WORKING" | "WATERING" | "DIG";
  } | null = null;

  constructor(
    id: number,
    config: SpeciesConfig,
    initialX: number,
    initialY: number,
    homeX: number,
    homeY: number,
    roleOrHairstyle?: NPCRole | string,
  ) {
    super(id, config, initialX, initialY);
    this.homeX = homeX;
    this.homeY = homeY;

    this.hairstyle =
      (roleOrHairstyle as string) ||
      HAIRSTYLE_VARIANTS[Math.floor(Math.random() * HAIRSTYLE_VARIANTS.length)];

    if (roleOrHairstyle && roleOrHairstyle in NPC_ROLE_CONFIGS) {
      this.setRole(roleOrHairstyle as NPCRole);
    }

    this.behaviorState = "IDLE"; // They only idle for now!
    this.clearTarget();
  }

  public setRole(role: NPCRole) {
    this.role = role;
    const cfg = NPC_ROLE_CONFIGS[role];
    if (cfg) {
      this.compositeSheet = cfg.compositeSheet;
      this.compositeFrames = cfg.totalFrames;
      this.compositeSpeed = cfg.speed;

      if (cfg.hairstyle) {
        this.hairstyle = cfg.hairstyle;
      }

      if (role === "villager") {
        const randomNames = [
          "Alden",
          "Bryn",
          "Cael",
          "Dara",
          "Elara",
          "Finn",
          "Gael",
          "Hollis",
          "Ida",
          "Jace",
          "Kira",
          "Leo",
          "Mila",
          "Nora",
          "Orin",
          "Pia",
          "Quin",
          "Rowan",
          "Sia",
          "Theo",
        ];
        const name =
          randomNames[Math.floor(Math.random() * randomNames.length)];
        this.customTitle = `${name} the ${cfg.title}`;
      } else {
        this.customTitle = cfg.title;
      }
      this.customDialogue = cfg.dialogue;
    }

    if (role === "guard" || role === "guide") {
      this.attackDamage = 14;
      this.attackRange = 1.4;
      this.health = 80;
      this.maxHealth = 80;
    } else {
      this.attackDamage = 7;
      this.attackRange = 1.2;
      this.health = 50;
      this.maxHealth = 50;
    }
  }

  public onDamaged(
    damage: number,
    attackerX: number,
    attackerY: number,
    attackerType: "player" | "enemy" = "player",
    attackerId?: string | number,
  ) {
    this.takeDamage(damage);
    this.isSleeping = false;
    this.hurtTimer = 0.35;
    this.combatTarget = { id: attackerId, type: attackerType, x: attackerX, y: attackerY };
    this.currentExpression = { type: "alerted", timer: 4.0 };
    this.behaviorState = "WALK";
    this.setTarget(attackerX, attackerY);
  }

  updateAI(
    dt: number,
    det: EnvironmentDetector,
    worldTime?: any,
    worldManager?: any,
  ) {
    if (this.health <= 0) {
      this.behaviorState = "DEAD";
      this.clearTarget();
      return;
    }

    if (this.attackCooldown > 0) {
      this.attackCooldown -= dt;
    }

    // 1. Handle Active Combat & Retaliation
    if (this.combatTarget) {
      const dist = Math.hypot(
        this.combatTarget.x - this.position.x,
        this.combatTarget.y - this.position.y,
      );
      if (dist <= this.attackRange) {
        this.behaviorState = "ATTACK";
        this.anim.flipX = this.combatTarget.x < this.position.x;
        this.direction = this.combatTarget.x >= this.position.x ? "RIGHT" : "LEFT";
        this.clearTarget();
        if (this.attackCooldown <= 0) {
          this.attackCooldown = 1.1;
          this.onAttackHit?.(this.combatTarget);
        }
        return;
      } else if (dist < 18) {
        this.behaviorState = "WALK";
        this.setTarget(this.combatTarget.x, this.combatTarget.y);
        return;
      } else {
        // Lost target
        this.combatTarget = null;
      }
    }

    const isNight = worldTime && (worldTime.timeOfDay === "Night" || worldTime.hour >= 21 || worldTime.hour < 5);
    const isGuard = this.role === "guard" || this.role === "guide" || this.customTitle?.toLowerCase().includes("guard");

    // 2. Night Schedule: Everyone goes home and sleeps, EXCEPT the village guard!
    if (isNight && !isGuard) {
      this.workspotTarget = null;
      const bedX = this.bedLocation?.x ?? this.homeX;
      const bedY = this.bedLocation?.y ?? this.homeY;
      const distToHome = Math.hypot(bedX - this.position.x, bedY - this.position.y);

      if (distToHome > 1.2) {
        this.isSleeping = false;
        this.scheduleState = "SLEEP";
        this.setTarget(bedX, bedY);
        this.behaviorState = "WALK";
        return;
      } else {
        // In bed: sleep soundly
        this.isSleeping = true;
        this.scheduleState = "SLEEP";
        this.behaviorState = "IDLE";
        this.clearTarget();
        this.currentExpression = { type: "sleep", timer: 10 };
        return;
      }
    } else {
      this.isSleeping = false;
    }

    // 3. Guard Night Patrol: stays awake and guards the settlement!
    if (isNight && isGuard) {
      this.workspotTarget = null;
      this.scheduleState = "WORK";
      this.isSleeping = false;
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.stateTimer = 2.5 + Math.random() * 2.5;
        const step = ++this.aiDecisionCount;
        const patrolAngle = (step * 1.2) % (Math.PI * 2);
        const patrolRadius = 6 + (step % 4) * 3;
        const targetX = this.homeX + Math.cos(patrolAngle) * patrolRadius;
        const targetY = this.homeY + Math.sin(patrolAngle) * patrolRadius;
        if (det.isAreaWalkable(targetX, targetY, 0.2, 0.2, false, false)) {
          this.setTarget(targetX, targetY);
          this.behaviorState = "WALK";
        } else {
          this.clearTarget();
          this.behaviorState = "IDLE";
        }
      }
      return;
    }

    // 4. Regular Daytime Routine
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.stateTimer = 2.4 + Math.random() * 3.0; // Check every 2.4-5.4s

      let targetX = this.homeX;
      let targetY = this.homeY;
      this.workspotTarget = null;

      const isDaytime =
        !worldTime ||
        worldTime.timeOfDay === "Morning" ||
        worldTime.timeOfDay === "Day" ||
        worldTime.timeOfDay === "Sunset";

      if (isDaytime) {
        if (this.role === "farmer" && worldManager) {
          const spot =
            typeof worldManager.findRoleWorkspot === "function"
              ? worldManager.findRoleWorkspot("farmer", this.position.x, this.position.y)
              : this.findNearestFarm(worldManager);
          if (spot) {
            targetX = spot.x;
            targetY = spot.y;
            const action: "WATERING" | "DIG" = this.id % 2 === 0 ? "WATERING" : "DIG";
            this.workspotTarget = { x: spot.x, y: spot.y, faceX: spot.faceX ?? spot.x, faceY: spot.faceY ?? spot.y, action };
            const dist = Math.hypot(this.position.x - targetX, this.position.y - targetY);
            if (dist <= 2.2) {
              this.behaviorState = action;
              this.stateTimer = 3.5 + Math.random() * 2.5;
              const fx = spot.faceX ?? spot.x;
              this.direction = fx >= this.position.x ? "RIGHT" : "LEFT";
              this.anim.flipX = fx < this.position.x;
              this.clearTarget();
              return;
            }
          }
        } else if (this.role === "fisher" && worldManager) {
          const spot =
            typeof worldManager.findRoleWorkspot === "function"
              ? worldManager.findRoleWorkspot("fisher", this.position.x, this.position.y)
              : this.findNearestPond(worldManager);
          if (spot) {
            targetX = spot.x;
            targetY = spot.y;
            this.workspotTarget = { x: spot.x, y: spot.y, faceX: spot.faceX ?? spot.x, faceY: spot.faceY ?? spot.y, action: "WORKING" };
            const dist = Math.hypot(this.position.x - targetX, this.position.y - targetY);
            if (dist <= 1.8) {
              this.behaviorState = "WORKING";
              this.stateTimer = 4.0 + Math.random() * 3.0;
              const fx = spot.faceX ?? spot.x;
              this.direction = fx >= this.position.x ? "RIGHT" : "LEFT";
              this.anim.flipX = fx < this.position.x;
              this.clearTarget();
              return;
            }
          }
        } else if (this.role === "builder" && worldManager && typeof worldManager.findRoleWorkspot === "function") {
          const spot = worldManager.findRoleWorkspot("builder", this.position.x, this.position.y);
          if (spot) {
            targetX = spot.x;
            targetY = spot.y;
            this.workspotTarget = { x: spot.x, y: spot.y, faceX: spot.faceX ?? spot.x, faceY: spot.faceY ?? spot.y, action: "WORKING" };
            const dist = Math.hypot(this.position.x - targetX, this.position.y - targetY);
            if (dist <= 1.8) {
              this.behaviorState = "WORKING";
              this.stateTimer = 3.2 + Math.random() * 2.5;
              const fx = spot.faceX ?? spot.x;
              this.direction = fx >= this.position.x ? "RIGHT" : "LEFT";
              this.anim.flipX = fx < this.position.x;
              this.clearTarget();
              return;
            }
          }
        } else if (this.role === "blacksmith" && worldManager && typeof worldManager.findRoleWorkspot === "function") {
          const spot = worldManager.findRoleWorkspot("blacksmith", this.position.x, this.position.y);
          if (spot) {
            targetX = spot.x;
            targetY = spot.y;
            this.workspotTarget = { x: spot.x, y: spot.y, faceX: spot.faceX ?? spot.x, faceY: spot.faceY ?? spot.y, action: "WORKING" };
            const dist = Math.hypot(this.position.x - targetX, this.position.y - targetY);
            if (dist <= 2.0) {
              this.behaviorState = "WORKING";
              this.stateTimer = 3.8 + Math.random() * 2.5;
              const fx = spot.faceX ?? spot.x;
              this.direction = fx >= this.position.x ? "RIGHT" : "LEFT";
              this.anim.flipX = fx < this.position.x;
              this.clearTarget();
              return;
            }
          }
        } else if (this.role === "guide" || this.role === "guard") {
          const step = ++this.aiDecisionCount;
          targetX = this.homeX + (seededRand(this.id, step, 1) - 0.5) * 14;
          targetY = this.homeY + (seededRand(this.id, step, 2) - 0.5) * 14;
        } else if (this.role === "child") {
          const step = ++this.aiDecisionCount;
          if (seededRand(this.id, step, 3) < 0.25 && !this.isJumping) {
            this.triggerJump(8, 0.42);
            this.behaviorState = "IDLE";
            this.clearTarget();
            return;
          }
          targetX = this.homeX + (seededRand(this.id, step, 1) - 0.5) * 7;
          targetY = this.homeY + (seededRand(this.id, step, 2) - 0.5) * 7;
        } else {
          const step = ++this.aiDecisionCount;
          targetX = this.homeX + (seededRand(this.id, step, 1) - 0.5) * 6;
          targetY = this.homeY + (seededRand(this.id, step, 2) - 0.5) * 6;
        }

        // Fallback wander near home if specialized role didn't find a workspot
        if (!this.workspotTarget && (this.role === "farmer" || this.role === "fisher" || this.role === "builder" || this.role === "blacksmith")) {
          const step = ++this.aiDecisionCount;
          targetX = this.homeX + (seededRand(this.id, step, 1) - 0.5) * 6;
          targetY = this.homeY + (seededRand(this.id, step, 2) - 0.5) * 6;
        }
      } else {
        const step = ++this.aiDecisionCount;
        targetX = this.homeX + (seededRand(this.id, step, 1) - 0.5) * 2;
        targetY = this.homeY + (seededRand(this.id, step, 2) - 0.5) * 2;
      }

      if (seededRand(this.id, this.aiDecisionCount, 9) < 0.35) {
        this.clearTarget();
        this.behaviorState = this.role === "merchant" ? "WORKING" : "IDLE";
        return;
      }

      if (det.isAreaWalkable(targetX, targetY, 0.2, 0.2, false, false)) {
        this.setTarget(targetX, targetY);
        this.behaviorState = "WALK";
      } else {
        this.clearTarget();
        this.behaviorState = "IDLE";
      }
    }
  }

  private findNearestFarm(worldManager: any): { x: number; y: number; faceX?: number; faceY?: number } | null {
    if (!worldManager?.villages) return null;
    let bestDist = Infinity;
    let best = null;
    for (const village of worldManager.villages) {
      if (!village.data.farms) continue;
      for (const farm of village.data.farms) {
        for (const cell of farm.cells) {
          const wx = village.gridX + cell.x;
          const wy = village.gridY + cell.y;
          const d = Math.hypot(wx - this.position.x, wy - this.position.y);
          if (d < bestDist && d < 40) {
            bestDist = d;
            best = { x: wx, y: wy };
          }
        }
      }
    }
    return best;
  }

  private findNearestPond(worldManager: any): { x: number; y: number; faceX?: number; faceY?: number } | null {
    if (!worldManager?.villages) return null;
    let bestDist = Infinity;
    let best = null;
    for (const village of worldManager.villages) {
      if (!village.data.waterBodies) continue;
      for (const pond of village.data.waterBodies) {
        for (const cell of pond.cells) {
          const wx = village.gridX + cell.x;
          const wy = village.gridY + cell.y;
          const d = Math.hypot(wx - this.position.x, wy - this.position.y);
          if (d < bestDist && d < 40) {
            bestDist = d;
            best = { x: wx, y: wy };
          }
        }
      }
    }
    return best;
  }

  onTargetReached() {
    if (
      this.workspotTarget &&
      Math.hypot(this.workspotTarget.x - this.position.x, this.workspotTarget.y - this.position.y) <= 2.4
    ) {
      const fx = this.workspotTarget.faceX ?? this.workspotTarget.x;
      if (Math.abs(fx - this.position.x) > 0.05) {
        this.anim.flipX = fx < this.position.x;
        this.direction = fx >= this.position.x ? "RIGHT" : "LEFT";
      }
      this.behaviorState = this.workspotTarget.action;
      return;
    }

    if (this.role === "merchant") {
      this.behaviorState = seededRand(this.id, ++this.aiDecisionCount, 3) > 0.3 ? "WORKING" : "IDLE";
    } else {
      this.behaviorState = "IDLE";
    }
  }

  onMovementBlocked() {
    this.workspotTarget = null;
    this.behaviorState = "IDLE";
  }
}
