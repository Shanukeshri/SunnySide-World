import { ITEM_DEFS, InventorySlot, STARTER_QUESTS } from './items';

export const BAG_SIZE = 20;
export const CHEST_SIZE = 16;

export interface WorldDrop {
  id: number;
  itemId: string;
  count: number;
  x: number;
  y: number;
  z: number;
  vz: number;
  age: number;
  vx: number;
  vy: number;
}

export interface FloatingText {
  id: number;
  text: string;
  x: number;
  y: number;
  z: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface QuestProgress {
  [questId: string]: number;
}

export interface SaveStateV2 {
  version: number;
  savedAt: number;
  seed: string;
  gameMinutes: number;
  weather: string;
  creativeMode: boolean;
  player: {
    name: string;
    hairstyle: string;
    x: number;
    y: number;
    z: number;
    health: number;
    hunger: number;
    stamina: number;
    bedSpawn?: { x: number; y: number; z: number } | null;
  };
  bag: Array<InventorySlot | null>;
  chests: Record<string, Array<InventorySlot | null>>;
  edits: Array<{ tx: number; ty: number; tz: number; blockType: string | null }>;
  removedProps: string[];
  quests: QuestProgress;
  crops: Array<{ x: number; y: number; z: number; crop: string; stage: number; watered: boolean }>;
  signs: Record<string, string>;
}

const SAVE_KEY = 'sunnyside_v2_save';

export class InventoryManager {
  public bag: Array<InventorySlot | null> = Array.from({ length: BAG_SIZE }, () => null);
  public chests = new Map<string, Array<InventorySlot | null>>();
  public drops: WorldDrop[] = [];
  public floatingTexts: FloatingText[] = [];
  public quests: QuestProgress = {};
  public creativeMode = false;
  public bedSpawn: { x: number; y: number; z: number } | null = null;
  public signs = new Map<string, string>();
  private nextDropId = 1;
  private nextTextId = 1;

  constructor() {
    this.seedStarterItems();
    for (const q of STARTER_QUESTS) this.quests[q.id] = 0;
  }

  public seedStarterItems(): void {
    this.bag = Array.from({ length: BAG_SIZE }, () => null);
    this.addItem('wood', 12);
    this.addItem('stone', 8);
    this.addItem('coal', 4);
    this.addItem('seeds_wheat', 4);
    this.addItem('seeds_carrot', 2);
    this.addItem('bread', 2);
    this.addItem('torch', 4);
    this.addItem('cliff_ladder', 6);
    this.addItem('coracle', 1);
    this.addItem('coin', 15);
  }

  public countItem(itemId: string): number {
    let total = 0;
    for (const slot of this.bag) {
      if (slot && slot.itemId === itemId) total += slot.count;
    }
    return total;
  }

  public addItem(itemId: string, count: number): number {
    if (count <= 0) return 0;
    const def = ITEM_DEFS[itemId];
    const maxStack = def ? def.maxStack : 64;
    let remaining = count;

    // 1. Merge into existing stacks
    for (const slot of this.bag) {
      if (remaining <= 0) break;
      if (slot && slot.itemId === itemId && slot.count < maxStack) {
        const take = Math.min(remaining, maxStack - slot.count);
        slot.count += take;
        remaining -= take;
      }
    }

    // 2. Fill empty slots
    for (let i = 0; i < this.bag.length && remaining > 0; i++) {
      if (!this.bag[i]) {
        const take = Math.min(remaining, maxStack);
        this.bag[i] = { itemId, count: take };
        remaining -= take;
      }
    }

    return count - remaining;
  }

  public removeItem(itemId: string, count: number): boolean {
    if (this.creativeMode) return true;
    if (this.countItem(itemId) < count) return false;
    let remaining = count;
    for (let i = 0; i < this.bag.length && remaining > 0; i++) {
      const slot = this.bag[i];
      if (slot && slot.itemId === itemId) {
        const take = Math.min(remaining, slot.count);
        slot.count -= take;
        remaining -= take;
        if (slot.count <= 0) this.bag[i] = null;
      }
    }
    return true;
  }

  public getOrCreateChest(key: string): Array<InventorySlot | null> {
    let slots = this.chests.get(key);
    if (!slots) {
      slots = Array.from({ length: CHEST_SIZE }, () => null);
      this.chests.set(key, slots);
    }
    return slots;
  }

  public transferBagToChest(bagIdx: number, chestKey: string): boolean {
    const slot = this.bag[bagIdx];
    if (!slot) return false;
    const chest = this.getOrCreateChest(chestKey);
    const maxStack = ITEM_DEFS[slot.itemId]?.maxStack ?? 64;

    for (const cs of chest) {
      if (cs && cs.itemId === slot.itemId && cs.count < maxStack) {
        const move = Math.min(slot.count, maxStack - cs.count);
        cs.count += move;
        slot.count -= move;
        if (slot.count <= 0) {
          this.bag[bagIdx] = null;
          return true;
        }
      }
    }
    for (let i = 0; i < chest.length; i++) {
      if (!chest[i]) {
        chest[i] = { ...slot };
        this.bag[bagIdx] = null;
        return true;
      }
    }
    return false;
  }

  public transferChestToBag(chestKey: string, chestIdx: number): boolean {
    const chest = this.getOrCreateChest(chestKey);
    const slot = chest[chestIdx];
    if (!slot) return false;
    const added = this.addItem(slot.itemId, slot.count);
    if (added <= 0) return false;
    slot.count -= added;
    if (slot.count <= 0) chest[chestIdx] = null;
    return true;
  }

  public spawnDrop(itemId: string, count: number, x: number, y: number, z: number): WorldDrop {
    const ang = Math.random() * Math.PI * 2;
    const speed = 0.9 + Math.random() * 1.1;
    const drop: WorldDrop = {
      id: this.nextDropId++,
      itemId,
      count,
      x,
      y,
      z: z + 0.15,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      vz: 3.4 + Math.random() * 1.2,
      age: 0,
    };
    this.drops.push(drop);
    return drop;
  }

  public spawnText(text: string, x: number, y: number, z: number, color = '#ffffff'): void {
    this.floatingTexts.push({
      id: this.nextTextId++,
      text,
      x,
      y,
      z,
      color,
      life: 1.05,
      maxLife: 1.05,
    });
  }

  public updateDrops(
    dt: number,
    playerX: number,
    playerY: number,
    getGroundZ: (x: number, y: number) => number,
    onPickup?: (itemId: string, count: number) => void
  ): void {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vx *= Math.pow(0.08, dt);
      d.vy *= Math.pow(0.08, dt);

      const gz = getGroundZ(d.x, d.y);
      d.vz -= 12 * dt;
      d.z += d.vz * dt;
      if (d.z <= gz) {
        d.z = gz;
        d.vz = Math.abs(d.vz) > 1.2 ? -d.vz * 0.32 : 0;
      }

      // Magnetic pull toward player
      if (d.age > 0.32) {
        const dx = playerX - d.x;
        const dy = playerY - d.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 2.2) {
          const pull = (1 - dist / 2.2) * 8.5 + 2.5;
          d.x += (dx / Math.max(0.01, dist)) * pull * dt;
          d.y += (dy / Math.max(0.01, dist)) * pull * dt;
        }
        if (dist < 0.55) {
          const added = this.addItem(d.itemId, d.count);
          if (added > 0) {
            onPickup?.(d.itemId, added);
            this.spawnText(`+${added} ${ITEM_DEFS[d.itemId]?.name ?? d.itemId}`, playerX, playerY - 0.5, d.z + 0.5, '#fde68a');
            d.count -= added;
            if (d.count <= 0) {
              this.drops.splice(i, 1);
              continue;
            }
          }
        }
      }

      if (d.age > 120) this.drops.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.z += dt * 0.9;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  public advanceQuest(questId: string, amount = 1): { completed: boolean; reward?: { itemId: string; count: number; title: string } } {
    const def = STARTER_QUESTS.find((q) => q.id === questId);
    if (!def) return { completed: false };
    const prev = this.quests[questId] ?? 0;
    if (prev >= def.goal) return { completed: false };
    const next = Math.min(def.goal, prev + amount);
    this.quests[questId] = next;
    if (next >= def.goal && prev < def.goal) {
      this.addItem(def.rewardItem, def.rewardCount);
      return {
        completed: true,
        reward: { itemId: def.rewardItem, count: def.rewardCount, title: def.title },
      };
    }
    return { completed: false };
  }

  public saveToLocalStorage(state: SaveStateV2): boolean {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }

  public loadFromLocalStorage(): SaveStateV2 | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SaveStateV2;
      if (!parsed || typeof parsed.seed !== 'string') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  public hasSave(): boolean {
    try {
      return Boolean(localStorage.getItem(SAVE_KEY));
    } catch {
      return false;
    }
  }
}
