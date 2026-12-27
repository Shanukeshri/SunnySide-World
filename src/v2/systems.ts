import type { CropType } from './items';

export interface CropPlot {
  x: number;
  y: number;
  z: number;
  crop: CropType;
  stage: number; // 0..5 (5 = mature)
  watered: boolean;
  growthProgress: number; // 0..1 per stage
}

export interface ChoppingTreeState {
  propId: string;
  hp: number;
  maxHp: number;
  shakeTimer: number;
  fallTimer: number; // > 0 when actively falling
  fallDir: number; // -1 or 1
}

export interface EmoteBubble {
  entityKey: string;
  icon: 'chat' | 'love' | 'alerted' | 'attack' | 'confused' | 'stress' | 'working';
  timer: number;
  text?: string;
}

export interface MapPing {
  id: number;
  x: number;
  y: number;
  z: number;
  author: string;
  timer: number;
}

export class WorldSystemsV2 {
  public crops = new Map<string, CropPlot>();
  public trees = new Map<string, ChoppingTreeState>();
  public bubbles: EmoteBubble[] = [];
  public pings: MapPing[] = [];
  private nextPingId = 1;

  public cropKey(x: number, y: number): string {
    return `${x},${y}`;
  }

  public plantCrop(x: number, y: number, z: number, crop: CropType): CropPlot {
    const plot: CropPlot = {
      x,
      y,
      z,
      crop,
      stage: 0,
      watered: false,
      growthProgress: 0,
    };
    this.crops.set(this.cropKey(x, y), plot);
    return plot;
  }

  public waterCrop(x: number, y: number): boolean {
    const plot = this.crops.get(this.cropKey(x, y));
    if (!plot) return false;
    plot.watered = true;
    return true;
  }

  public updateCrops(dt: number, isRaining: boolean): void {
    for (const plot of this.crops.values()) {
      if (isRaining) plot.watered = true;
      if (plot.stage >= 5 || !plot.watered) continue;
      // Mature in ~90s real time per watered crop cycle (fast & fun to test!)
      plot.growthProgress += dt * (isRaining ? 0.085 : 0.06);
      if (plot.growthProgress >= 1) {
        plot.growthProgress = 0;
        plot.stage = Math.min(5, plot.stage + 1);
        if (!isRaining && plot.stage < 5) plot.watered = false;
      }
    }
  }

  public harvestCrop(x: number, y: number): CropPlot | null {
    const k = this.cropKey(x, y);
    const plot = this.crops.get(k);
    if (!plot || plot.stage < 5) return null;
    this.crops.delete(k);
    return plot;
  }

  public hitTree(propId: string, maxHp = 3): { felled: boolean; state: ChoppingTreeState } {
    let st = this.trees.get(propId);
    if (!st) {
      st = { propId, hp: maxHp, maxHp, shakeTimer: 0.28, fallTimer: 0, fallDir: Math.random() < 0.5 ? -1 : 1 };
      this.trees.set(propId, st);
    } else {
      st.shakeTimer = 0.28;
    }
    st.hp -= 1;
    if (st.hp <= 0) {
      st.fallTimer = 0.55;
      return { felled: true, state: st };
    }
    return { felled: false, state: st };
  }

  public updateTreesAndEffects(dt: number, onTreeFelledDone?: (propId: string) => void): void {
    for (const [id, st] of Array.from(this.trees.entries())) {
      if (st.shakeTimer > 0) st.shakeTimer = Math.max(0, st.shakeTimer - dt);
      if (st.fallTimer > 0) {
        st.fallTimer = Math.max(0, st.fallTimer - dt);
        if (st.fallTimer === 0) {
          this.trees.delete(id);
          onTreeFelledDone?.(id);
        }
      }
    }

    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      this.bubbles[i].timer -= dt;
      if (this.bubbles[i].timer <= 0) this.bubbles.splice(i, 1);
    }

    for (let i = this.pings.length - 1; i >= 0; i--) {
      this.pings[i].timer -= dt;
      if (this.pings[i].timer <= 0) this.pings.splice(i, 1);
    }
  }

  public addBubble(entityKey: string, icon: EmoteBubble['icon'], text?: string, duration = 3.5): void {
    const existing = this.bubbles.find((b) => b.entityKey === entityKey);
    if (existing) {
      existing.icon = icon;
      existing.text = text;
      existing.timer = duration;
    } else {
      this.bubbles.push({ entityKey, icon, text, timer: duration });
    }
  }

  public addPing(x: number, y: number, z: number, author: string): MapPing {
    const ping: MapPing = { id: this.nextPingId++, x, y, z, author, timer: 4.5 };
    this.pings.push(ping);
    return ping;
  }

  public exportCrops(): Array<{ x: number; y: number; z: number; crop: string; stage: number; watered: boolean }> {
    return Array.from(this.crops.values()).map((c) => ({
      x: c.x,
      y: c.y,
      z: c.z,
      crop: c.crop,
      stage: c.stage,
      watered: c.watered,
    }));
  }

  public importCrops(list: Array<{ x: number; y: number; z: number; crop: string; stage: number; watered: boolean }>): void {
    this.crops.clear();
    for (const c of list) {
      this.crops.set(this.cropKey(c.x, c.y), {
        x: c.x,
        y: c.y,
        z: c.z,
        crop: (c.crop as CropType) || 'wheat',
        stage: c.stage ?? 0,
        watered: Boolean(c.watered),
        growthProgress: 0,
      });
    }
  }
}
