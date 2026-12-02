import { EntityManagerV2 } from "../v2/entities";
import { CameraState, HEIGHT_STEP, RendererV2, TILE_SIZE } from "../v2/renderer";
import { WorldV2 } from "../v2/world";

/**
 * MenuBackgroundRenderer: Renders the starting screen background using the V2 world engine
 * with a slow cinematic camera pan over the starter village.
 */
export class MenuBackgroundRenderer {
  private container: HTMLElement | null = null;
  private canvas: HTMLCanvasElement;
  private animId: number | null = null;
  private world: WorldV2;
  private entities: EntityManagerV2;
  private renderer: RendererV2;
  private startTime: number = performance.now();
  private lastTime: number = performance.now();
  private villageCenterX: number = 18;
  private villageCenterY: number = 12;
  private onResize: () => void;

  constructor(containerId: string, shared?: { world: WorldV2; entities: EntityManagerV2 }) {
    this.container = document.getElementById(containerId);

    this.canvas = document.createElement("canvas");
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.canvas.style.display = "block";

    if (this.container) {
      this.container.innerHTML = "";
      this.container.appendChild(this.canvas);
    }

    if (shared) {
      this.world = shared.world;
      this.entities = shared.entities;
      this.villageCenterX = shared.entities.player.x;
      this.villageCenterY = shared.entities.player.y;
    } else {
      this.world = new WorldV2("minecraft-ridge-valley", false);
      this.world.ensureChunksAround(this.villageCenterX, this.villageCenterY, 2);
      this.entities = new EntityManagerV2(this.world);
    }
    this.entities.spawnAnimalsInVisibleChunks(this.world, this.villageCenterX, this.villageCenterY);
    this.renderer = new RendererV2(this.canvas);

    this.onResize = () => this.handleResize();
    window.addEventListener("resize", this.onResize);
    this.handleResize();

    this.startLoop();
  }

  private handleResize() {
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = rect.width || window.innerWidth;
    this.canvas.height = rect.height || window.innerHeight;
  }

  private startLoop() {
    const render = (now: number) => {
      this.renderFrame(now);
      this.animId = requestAnimationFrame(render);
    };
    this.animId = requestAnimationFrame(render);
  }

  private renderFrame(now: number) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    const t = (now - this.startTime) * 0.00018;
    const camTileX = this.villageCenterX + Math.sin(t) * 6;
    const camTileY = this.villageCenterY + Math.cos(t * 0.7) * 4;
    this.world.ensureChunksAround(Math.floor(camTileX), Math.floor(camTileY), 2);
    this.entities.updateAnimals(dt, this.world, 11 * 60 + 30);

    const groundZ = this.entities.getGroundZ(camTileX, camTileY, this.world);
    const cam: CameraState = {
      x: camTileX * TILE_SIZE,
      y: camTileY * TILE_SIZE - groundZ * HEIGHT_STEP,
      zoom: 1.0,
    };

    this.renderer.render(
      this.world,
      cam,
      null,
      "grass",
      {
        showGrid: false,
        showChunkBorders: false,
        showHeightmap: false,
        showBiomes: false,
        showHydrology: false,
        showUnderground: false,
        showCollision: false,
      },
      now,
      this.entities,
      false,
    );

    const ctx = this.canvas.getContext("2d");
    if (ctx) {
      const halfW = this.canvas.width / 2;
      const halfH = this.canvas.height / 2;
      const gradient = ctx.createRadialGradient(
        halfW,
        halfH,
        Math.min(halfW, halfH) * 0.35,
        halfW,
        halfH,
        Math.max(halfW, halfH) * 1.05,
      );
      gradient.addColorStop(0, "rgba(255, 245, 210, 0.03)");
      gradient.addColorStop(0.7, "rgba(15, 23, 42, 0.35)");
      gradient.addColorStop(1, "rgba(10, 15, 30, 0.72)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  public destroy() {
    if (this.animId !== null) {
      cancelAnimationFrame(this.animId);
      this.animId = null;
    }
    window.removeEventListener("resize", this.onResize);
    if (this.canvas.parentElement) {
      this.canvas.parentElement.removeChild(this.canvas);
    }
  }
}
