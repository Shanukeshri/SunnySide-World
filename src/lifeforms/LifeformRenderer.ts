import { Animal } from './Animal';
import { HeartParticle } from './types';
import { LivingEntity } from './LivingEntity';
import { SPECIES_CONFIGS } from './speciesConfig';
import { getMasterTilesheetImage, getAtlasRect } from '../data/masterTilesheetData';

export interface HumanAnimDef {
  folder: string;
  prefix: string;
  totalFrames: number;
  speed: number;
}

export const HUMAN_ANIMATIONS: Record<string, HumanAnimDef> = {
  IDLE:      { folder: 'IDLE',      prefix: 'idle',     totalFrames: 9,  speed: 0.15 },
  WALK:      { folder: 'WALKING',   prefix: 'walk',     totalFrames: 8,  speed: 0.10 },
  WALKING:   { folder: 'WALKING',   prefix: 'walk',     totalFrames: 8,  speed: 0.10 },
  RUN:       { folder: 'RUN',       prefix: 'run',      totalFrames: 8,  speed: 0.08 },
  ATTACK:    { folder: 'ATTACK',    prefix: 'attack',   totalFrames: 10, speed: 0.05 },
  AXE:       { folder: 'AXE',       prefix: 'axe',      totalFrames: 10, speed: 0.05 },
  MINING:    { folder: 'MINING',    prefix: 'mining',   totalFrames: 10, speed: 0.05 },
  DIG:       { folder: 'DIG',       prefix: 'dig',      totalFrames: 13, speed: 0.05 },
  WATERING:  { folder: 'WATERING',  prefix: 'watering', totalFrames: 5,  speed: 0.08 },
  HAMMERING: { folder: 'HAMMERING', prefix: 'hamering', totalFrames: 23, speed: 0.05 },
  CARRY:     { folder: 'CARRY',     prefix: 'carry',    totalFrames: 8,  speed: 0.10 },
  HURT:      { folder: 'HURT',      prefix: 'hurt',     totalFrames: 8,  speed: 0.08 },
  DEATH:     { folder: 'DEATH',     prefix: 'death',    totalFrames: 13, speed: 0.10 },
  JUMP:      { folder: 'JUMP',      prefix: 'jump',     totalFrames: 9,  speed: 0.07 },
  CASTING:   { folder: 'CASTING',   prefix: 'casting',  totalFrames: 15, speed: 0.06 },
  REELING:   { folder: 'REELING',   prefix: 'reeling',  totalFrames: 13, speed: 0.06 },
  CAUGHT:    { folder: 'CAUGHT',    prefix: 'caught',   totalFrames: 10, speed: 0.08 },
  DOING:     { folder: 'DOING',     prefix: 'doing',    totalFrames: 8,  speed: 0.08 },
  ROLL:      { folder: 'ROLL',      prefix: 'roll',     totalFrames: 10, speed: 0.06 },
  SWIMMING:  { folder: 'SWIMMING',  prefix: 'swimming', totalFrames: 12, speed: 0.08 },

};

export class LifeformRenderer {
  private masterTilesheetImg: HTMLImageElement;
  private imageCache: Map<string, HTMLImageElement> = new Map();
  private loadedImages: Set<string> = new Set();
  private cleanAnimalCache: Map<string, HTMLCanvasElement> = new Map();

  constructor() {
    this.masterTilesheetImg = getMasterTilesheetImage();
  }

  private getCleanAnimalCanvas(sheetPath: string, rect: { x: number; y: number; w: number; h: number }): HTMLCanvasElement | null {
    const cached = this.cleanAnimalCache.get(sheetPath);
    if (cached) return cached;
    if (!this.masterTilesheetImg || !this.masterTilesheetImg.complete || this.masterTilesheetImg.naturalWidth <= 0) {
      return null;
    }
    const c = document.createElement('canvas');
    c.width = rect.w;
    c.height = rect.h;
    const cctx = c.getContext('2d');
    if (!cctx) return null;
    cctx.imageSmoothingEnabled = false;
    cctx.drawImage(this.masterTilesheetImg, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
    // Strip semi-transparent baked shadow puddles (alpha < 180) so we can render a single crisp ground-anchored shadow
    const imgData = cctx.getImageData(0, 0, rect.w, rect.h);
    const data = imgData.data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0 && data[i] < 180) {
        data[i] = 0;
        data[i - 1] = 0;
        data[i - 2] = 0;
        data[i - 3] = 0;
      }
    }
    cctx.putImageData(imgData, 0, 0);
    this.cleanAnimalCache.set(sheetPath, c);
    return c;
  }

  public preloadImage(src: string): void {
    // Assets are pre-baked into the master tilesheet
  }

  public getImage(src: string): HTMLImageElement | null {
    if (this.masterTilesheetImg && this.masterTilesheetImg.complete && this.masterTilesheetImg.naturalWidth > 0) {
      return this.masterTilesheetImg;
    }
    return this.masterTilesheetImg || null;
  }

  /**
   * Renders relative scaling shadow under entity based on species size and cellSize
   */
  public renderShadow(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    screenY: number,
    radiusX: number,
    radiusY: number
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(10, 20, 15, 0.32)';
    ctx.beginPath();
    ctx.ellipse(screenX, screenY, Math.max(2, radiusX), Math.max(1.5, radiusY), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Renders subtle water ripples under swimming creatures (e.g. ducks in pond)
   */
  public renderWaterWake(
    ctx: CanvasRenderingContext2D,
    screenX: number,
    screenY: number,
    radiusX: number,
    radiusY: number
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(186, 230, 253, 0.4)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(screenX, screenY, radiusX * 1.1, radiusY * 1.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Renders an individual living entity (Animal, NPC, or Player)
   */
  public renderEntity(
    ctx: CanvasRenderingContext2D,
    entity: any,
    cellSize: number,
    isTargeted: boolean = false,
    overrideScreenX?: number,
    overrideScreenY?: number,
    scaleMultiplier: number = 1.0,
    forcedAction?: string
  ): void {
    if (!entity.isActive && entity.behaviorState !== 'DEAD') return;

    const config = SPECIES_CONFIGS[entity.species as keyof typeof SPECIES_CONFIGS];
    if (!config) return;

    const screenX = overrideScreenX !== undefined ? overrideScreenX : entity.position.x * cellSize;
    const screenY = overrideScreenY !== undefined ? overrideScreenY : entity.position.y * cellSize;

    const zoomScale = (cellSize / 24) * scaleMultiplier;
    const jumpOffset = (entity.anim?.jumpOffset || 0) + (entity.anim?.playerHopOffset || 0);
    const fallOffsetPx = entity.anim?.fallOffsetPx || 0;
    const totalAirPx = jumpOffset * zoomScale + fallOffsetPx;

    const jumpRatio = Math.min(1.0, Math.max(0, totalAirPx / 28));
    const shadowScale = Math.max(0.65, 1.0 - jumpRatio * 0.30);
    const shadowRadiusX = (config.shadowRadiusX || 10) * zoomScale * shadowScale;
    const shadowRadiusY = (config.shadowRadiusY || 4) * zoomScale * shadowScale;
    const isHuman = entity.type === 'PLAYER' || entity.type === 'NPC' || entity.species === 'player' || entity.species === 'villager';
    const shadowOffsetY = isHuman ? -1 * zoomScale : -0.5 * zoomScale;

    if (entity.species === 'duck' && entity.isInWater) {
      this.renderWaterWake(ctx, screenX, screenY, shadowRadiusX, shadowRadiusY);
    } else {
      // Single clean ground-anchored shadow under feet (baked animal sprite shadows are stripped)
      this.renderShadow(ctx, screenX, screenY + shadowOffsetY, shadowRadiusX, shadowRadiusY);
    }

    const visualOffsetY =
      (entity.anim?.eatingBobOffset || 0) * zoomScale -
      totalAirPx;

    // Check if entity is human character (Player or NPC) with specialized animation state
    const derivedAction =
      entity.behaviorState === 'DEAD' ? 'DEATH' :
      (entity.hurtTimer && entity.hurtTimer > 0 && entity.behaviorState !== 'ATTACK') ? 'HURT' :
      entity.behaviorState === 'WATERING' ? 'WATERING' :
      entity.behaviorState === 'DIG' ? 'DIG' :
      entity.behaviorState === 'ATTACK' ? 'ATTACK' :
      (entity.behaviorState === 'WALK' && (!entity.movement || entity.movement.isMoving)) ? 'WALK' :
      'IDLE';
    const actionKey = forcedAction || entity.anim?.action || derivedAction;
    const animDef = isHuman ? HUMAN_ANIMATIONS[actionKey] || HUMAN_ANIMATIONS['IDLE'] : null;

    let sheetPath = config.spriteAsset.sheetPath;
    let totalFrames = config.spriteAsset.totalFrames;

    if (isHuman && animDef) {
      sheetPath = `/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Characters/Human/${animDef.folder}/base_${animDef.prefix}_strip${animDef.totalFrames}.png`;
      totalFrames = animDef.totalFrames;
    }

    const img = this.getImage(sheetPath);

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (entity.behaviorState === 'DEAD') {
      ctx.globalAlpha = Math.max(0, Math.min(1, entity.anim?.deathAlpha ?? 1.0));
    } else if (entity.hurtTimer && entity.hurtTimer > 0) {
      ctx.filter = 'brightness(2.2) drop-shadow(0 0 5px #ef4444)';
    }

    ctx.translate(screenX, screenY + visualOffsetY);

    if (entity.anim?.flipX) {
      ctx.scale(-1, 1);
    }

    const drawW = config.spriteAsset.drawWidth * zoomScale;
    const drawH = config.spriteAsset.drawHeight * zoomScale;
    const originYOffset = (config.spriteAsset.originYOffset || 0) * zoomScale;

    const isWorking =
      entity.behaviorState === 'WORKING' ||
      (entity.behaviorState === 'WATERING' && Boolean(entity.compositeSheet?.includes('watering')));
    const compRect = entity.compositeSheet && isWorking ? getAtlasRect(entity.compositeSheet) : null;

    if (entity.compositeSheet && isWorking && compRect) {
      const totalF = entity.compositeFrames || 8;
      const currentFrame = entity.anim?.currentFrame ?? Math.floor(Date.now() / 110);
      const fIndex = currentFrame % totalF;
      const frameX = fIndex * 96;
      const frameY = 0;
      const frameW = 96;
      const frameH = 64;

      const humanScale = 1.7 * zoomScale;
      const destW = 96 * humanScale;
      const destH = 64 * humanScale;
      const destX = -48 * humanScale;
      const destY = -40 * humanScale;

      if (this.masterTilesheetImg) {
        ctx.drawImage(
          this.masterTilesheetImg,
          compRect.x + frameX,
          compRect.y + frameY,
          frameW,
          frameH,
          destX,
          destY,
          destW,
          destH
        );
      }
    } else if (isHuman && animDef) {
      const currentFrame = entity.anim?.currentFrame ?? 0;
      const fIndex = currentFrame % animDef.totalFrames;
      const frameX = fIndex * 96;
      const frameY = 0;
      const frameW = 96;
      const frameH = 64;

      const humanScale = 1.7 * zoomScale;
      const destW = 96 * humanScale;
      const destH = 64 * humanScale;
      const destX = -48 * humanScale;
      const destY = -40 * humanScale;

      // 1. Draw Base Body
      const baseRect = getAtlasRect(sheetPath);
      if (this.masterTilesheetImg && baseRect) {
        ctx.drawImage(
          this.masterTilesheetImg,
          baseRect.x + frameX,
          baseRect.y + frameY,
          frameW,
          frameH,
          destX,
          destY,
          destW,
          destH
        );
      } else {
        ctx.fillStyle = entity.type === 'PLAYER' ? '#60a5fa' : '#f59e0b';
        ctx.beginPath();
        ctx.arc(0, -drawH / 2, drawW / 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Layered hairstyle overlay
      if (entity.hairstyle) {
        const tryHairPath = `/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Characters/Human/${animDef.folder}/${entity.hairstyle}_${animDef.prefix}_strip${animDef.totalFrames}.png`;
        let hairRect = getAtlasRect(tryHairPath);
        let hairFrameIndex = fIndex;

        if (!hairRect) {
          // Actions without dedicated hair strips in master_tilesheet.png
          if (actionKey === 'ROLL' || (actionKey === 'DEATH' && fIndex >= 2)) {
            hairRect = null;
          } else if (actionKey === 'SWIMMING') {
            hairRect = getAtlasRect(`/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Characters/Human/WALKING/${entity.hairstyle}_walk_strip8.png`);
          } else {
            hairRect = getAtlasRect(`/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Characters/Human/IDLE/${entity.hairstyle}_idle_strip9.png`);
            hairFrameIndex = 0;
          }
        }

        if (this.masterTilesheetImg && hairRect) {
          const hairFrames = Math.max(1, Math.floor(hairRect.w / frameW));
          const safeHairFrame = hairFrameIndex % hairFrames;
          ctx.drawImage(
            this.masterTilesheetImg,
            hairRect.x + safeHairFrame * frameW,
            hairRect.y + frameY,
            frameW,
            frameH,
            destX,
            destY,
            destW,
            destH
          );
        }
      }

      // 3. Layered Front-Hand / Tool Movement Overlay (paired with base across actions)
      const shouldDrawTool = entity.anim?.showTool !== false;
      if (shouldDrawTool) {
        const toolPath = `/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/Characters/Human/${animDef.folder}/tools_${animDef.prefix}_strip${animDef.totalFrames}.png`;
        const toolRect = getAtlasRect(toolPath);
        if (this.masterTilesheetImg && toolRect) {
          const toolFrames = Math.max(1, Math.floor(toolRect.w / frameW));
          const safeToolFrame = fIndex % toolFrames;
          ctx.drawImage(
            this.masterTilesheetImg,
            toolRect.x + safeToolFrame * frameW,
            toolRect.y + frameY,
            frameW,
            frameH,
            destX,
            destY,
            destW,
            destH
          );
        }
      }
    } else {
      const animRect = getAtlasRect(sheetPath);
      if (this.masterTilesheetImg && animRect) {
        const frameW = config.spriteAsset.frameWidth;
        const frameH = config.spriteAsset.frameHeight;
        const strideX = config.spriteAsset.strideX || frameW;
        const sourceCropX = config.spriteAsset.sourceCropX || 0;
        const sourceCropY = config.spriteAsset.sourceCropY || 0;

        const currentFrame = entity.anim?.currentFrame ?? 0;
        const frameX = (currentFrame % totalFrames) * strideX + sourceCropX;
        const frameY = sourceCropY;

        const cleanAnimal = entity.type === 'ANIMAL' ? this.getCleanAnimalCanvas(sheetPath, animRect) : null;
        if (cleanAnimal) {
          ctx.drawImage(
            cleanAnimal,
            frameX,
            frameY,
            frameW,
            frameH,
            -drawW / 2,
            -drawH + originYOffset,
            drawW,
            drawH
          );
        } else {
          ctx.drawImage(
            this.masterTilesheetImg,
            animRect.x + frameX,
            animRect.y + frameY,
            frameW,
            frameH,
            -drawW / 2,
            -drawH + originYOffset,
            drawW,
            drawH
          );
        }
      } else {
        ctx.fillStyle = entity.type === 'PLAYER' ? '#60a5fa' : entity.type === 'NPC' ? '#f59e0b' : '#34d399';
        ctx.beginPath();
        ctx.arc(0, -drawH / 2, drawW / 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();

    // Render NPC sleep / expression / health bar indicators
    if (entity.type === 'NPC' && entity.behaviorState !== 'DEAD') {
      const expr = entity.currentExpression;
      const isSleeping = Boolean(entity.isSleeping);
      if (isSleeping || (expr && expr.timer > 0)) {
        ctx.save();
        ctx.font = `bold ${Math.round(11 * zoomScale)}px sans-serif`;
        ctx.textAlign = 'center';
        const label = isSleeping
          ? 'Zzz'
          : expr?.type === 'alerted'
          ? '!'
          : expr?.type === 'love'
          ? '♥'
          : expr?.type === 'chat'
          ? '...'
          : '';
        if (label) {
          ctx.fillStyle = isSleeping ? '#93c5fd' : expr?.type === 'alerted' ? '#ef4444' : '#fde047';
          ctx.strokeStyle = 'rgba(0,0,0,0.7)';
          ctx.lineWidth = 2.5;
          const bob = Math.sin(performance.now() * 0.005 + entity.id) * 2.5;
          const ly = screenY - 32 * zoomScale + bob;
          ctx.strokeText(label, screenX, ly);
          ctx.fillText(label, screenX, ly);
        }
        ctx.restore();
      }
    }

    if (entity.health !== undefined && entity.maxHealth !== undefined && entity.health < entity.maxHealth && entity.health > 0) {
      const barW = 24 * zoomScale;
      const barH = 3.5 * zoomScale;
      const bx = screenX - barW / 2;
      const by = screenY - (isHuman ? 28 : 20) * zoomScale;
      const ratio = Math.max(0, Math.min(1, entity.health / entity.maxHealth));
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      ctx.fillStyle = ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#eab308' : '#ef4444';
      ctx.fillRect(bx, by, barW * ratio, barH);
      ctx.restore();
    }

    if (isTargeted) {
      ctx.save();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.ellipse(screenX, screenY, shadowRadiusX + 4, shadowRadiusY + 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * Renders an animated Goblin or Skeleton enemy using Sunnyside character spritesheets!
   */
  public renderEnemy(
    ctx: CanvasRenderingContext2D,
    enemy: any,
    cellSize: number,
    screenX: number,
    screenY: number
  ): void {
    const isGoblin = enemy.type === 'goblin';
    const isSkeleton = enemy.type === 'skeleton';
    const zoomScale = cellSize / 24;

    if (isSkeleton) {
      let stripName = 'skeleton_idle_strip6.png';
      let totalFrames = 6;
      let frameDuration = 140;

      if (enemy.health <= 0) {
        stripName = 'skeleton_death_strip10.png';
        totalFrames = 10;
        frameDuration = 100;
      } else if (enemy.hurtTimer > 0) {
        stripName = 'skeleton_hurt_strip7.png';
        totalFrames = 7;
        frameDuration = 80;
      } else if (enemy.state === 'ATTACK') {
        stripName = 'skeleton_attack_strip7.png';
        totalFrames = 7;
        frameDuration = 70;
      } else if (enemy.vx !== 0 || enemy.vy !== 0) {
        stripName = 'skeleton_walk_strip8.png';
        totalFrames = 8;
        frameDuration = 100;
      }

      const path = `/assets/characters/skeleton/${stripName}`;
      const skelRect = getAtlasRect(path);

      const monsterScale = 1.7 * zoomScale;
      const destW = 96 * monsterScale;
      const destH = 64 * monsterScale;
      const destX = -48 * monsterScale;
      const destY = -40 * monsterScale;

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.translate(screenX, screenY);
      if (enemy.vx < 0 || enemy.direction === 'LEFT') {
        ctx.scale(-1, 1);
      }

      if (this.masterTilesheetImg && skelRect) {
        const frameIdx = Math.floor(Date.now() / frameDuration) % totalFrames;
        const frameX = skelRect.x + frameIdx * 96;
        const frameY = skelRect.y;
        const frameW = 96;
        const frameH = 64;

        if (enemy.hurtTimer > 0) {
          ctx.filter = 'brightness(2.2) drop-shadow(0 0 4px #ef4444)';
        }

        ctx.drawImage(this.masterTilesheetImg, frameX, frameY, frameW, frameH, destX, destY, destW, destH);
      } else {
        ctx.font = `${20 * zoomScale}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('💀', 0, -20 * zoomScale);
      }
      ctx.restore();
      return;
    }

    if (isGoblin) {
      let stripName = 'spr_idle_strip9.png';
      let totalFrames = 8;
      let frameDuration = 120;
      let cols = 8;

      if (enemy.health <= 0) {
        stripName = 'spr_death_strip13.png';
        totalFrames = 9;
        cols = 9;
        frameDuration = 90;
      } else if (enemy.hurtTimer > 0) {
        stripName = 'spr_hurt_strip8.png';
        totalFrames = 8;
        cols = 8;
        frameDuration = 80;
      } else if (enemy.state === 'ATTACK') {
        stripName = 'spr_attack_strip10.png';
        totalFrames = 9;
        cols = 9;
        frameDuration = 70;
      } else if (enemy.action === 'AXE') {
        stripName = 'spr_axe_strip10.png';
        totalFrames = 10;
        cols = 10;
        frameDuration = 80;
      } else if (enemy.action === 'MINING') {
        stripName = 'spr_mining_strip10.png';
        totalFrames = 10;
        cols = 10;
        frameDuration = 80;
      } else if (enemy.state === 'CHASE') {
        stripName = 'spr_run_strip8.png';
        totalFrames = 8;
        cols = 8;
        frameDuration = 80;
      } else if (enemy.vx !== 0 || enemy.vy !== 0) {
        stripName = 'spr_walk_strip8.png';
        totalFrames = 8;
        cols = 8;
        frameDuration = 100;
      }

      const path = `/assets/characters/goblin/${stripName}`;
      const gobRect = getAtlasRect(path);

      const monsterScale = 1.7 * zoomScale;
      const destW = 96 * monsterScale;
      const destH = 64 * monsterScale;
      const destX = -48 * monsterScale;
      const destY = -40 * monsterScale;

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.translate(screenX, screenY);
      if (enemy.vx < 0 || enemy.direction === 'LEFT') {
        ctx.scale(-1, 1);
      }

      if (this.masterTilesheetImg && gobRect) {
        const frameIdx = Math.floor(Date.now() / frameDuration) % totalFrames;
        const col = frameIdx % cols;
        const row = Math.floor(frameIdx / cols);
        const frameX = gobRect.x + col * 96;
        const frameY = gobRect.y + row * 64;
        const frameW = 96;
        const frameH = 64;

        if (enemy.hurtTimer > 0) {
          ctx.filter = 'brightness(2.2) drop-shadow(0 0 4px #ef4444)';
        }

        ctx.drawImage(this.masterTilesheetImg, frameX, frameY, frameW, frameH, destX, destY, destW, destH);
      } else {
        ctx.font = `${20 * zoomScale}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('👺', 0, -20 * zoomScale);
      }
      ctx.restore();
      return;
    }

    // Slime fallback
    ctx.save();
    ctx.font = `${20 * zoomScale}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🟢', screenX, screenY - 4);
    ctx.restore();
  }

  /**
   * Renders floating heart particles
   */
  public renderParticles(
    ctx: CanvasRenderingContext2D,
    particles: readonly HeartParticle[],
    cellSize: number
  ): void {
    if (particles.length === 0) return;

    ctx.save();
    for (const p of particles) {
      const wobble = Math.sin(p.life * (p.wobbleSpeed || 5)) * (p.wobbleAmp || 0.04);
      const px = (p.x + wobble) * cellSize;
      const py = p.y * cellSize;

      const heartSize = Math.max(9, Math.min(14, Math.round(13 * p.scale * Math.sqrt(cellSize / 24))));
      ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
      ctx.font = `bold ${heartSize}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = p.color || '#dc2626';
      ctx.shadowColor = '#881337';
      ctx.shadowBlur = 2;
      ctx.fillText('♥', px, py);
    }
    ctx.restore();
  }

  /**
   * Interaction prompt HUD overlay
   */
  public renderInteractionPrompt(
    ctx: CanvasRenderingContext2D,
    animal: Animal,
    cellSize: number
  ): void {
    const sx = animal.position.x * cellSize;
    const sy = animal.position.y * cellSize - 42;

    ctx.save();
    ctx.font = '600 11px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const text = animal.interaction.canPet && animal.interaction.pettingCooldown <= 0
      ? '[E] Pet   [F] Feed'
      : '[F] Feed';

    const metrics = ctx.measureText(text);
    const boxW = metrics.width + 16;
    const boxH = 20;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.roundRect(sx - boxW / 2, sy - boxH / 2, boxW, boxH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.fillText(text, sx, sy);
    ctx.restore();
  }
}
