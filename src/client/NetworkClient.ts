import {
  joinRoom,
  type JsonValue,
  type MessageAction,
  type Room,
  type SharedState,
  type UserState,
} from "trystero";
import { SnapshotInterpolation } from "@geckos.io/snapshot-interpolation";
import { SPRINT_SPEED, WALK_SPEED, SWIM_MULTIPLIER } from "../game/MovementConstants";

const TRYSTERO_APP_ID = "sunnyside-rts-v2-p2p";
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const POS_SEND_INTERVAL_MS = 33;
const JOIN_WORLD_TIMEOUT_MS = 25000;

const NOSTR_RELAY_URLS = [
  "wss://relay.damus.io",
  "wss://nos.lol",
  "wss://relay.nostr.band",
  "wss://nostr.mom",
  "wss://offchain.pub",
];

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "stun:global.stun.twilio.com:3478" },
  {
    urls: "turn:openrelay.metered.ca:80",
    username: "openrelayproject",
    credential: "openrelayproject",
  },
  {
    urls: "turn:openrelay.metered.ca:443",
    username: "openrelayproject",
    credential: "openrelayproject",
  },
  {
    urls: "turn:openrelay.metered.ca:443?transport=tcp",
    username: "openrelayproject",
    credential: "openrelayproject",
  },
];

export type SnapshotPlayer = {
  sessionId: string;
  name: string;
  hairstyle: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  direction: string;
  facing: "LEFT" | "RIGHT";
  health: number;
  hunger: number;
  stamina: number;
  isSprinting: boolean;
  lastProcessedInputSeq: number;
  activeHeldItem?: string | null;
  activeHotbarIndex?: number;
  behaviorState?: string;
  animFrame?: number;
  posZ?: number;
  hopTimer?: number;
  hopOffset?: number;
  swingTimer?: number;
  hurtTimer?: number;
  rollTimer?: number;
  isBlocking?: boolean;
};

export type Snapshot = {
  tick: number;
  seed: number;
  roomCode: string;
  hostSessionId?: string;
  entities?: any;
  players: SnapshotPlayer[];
  serverTimeMs?: number;
};

type PlayerProfile = {
  name: string;
  hairstyle: string;
};

type WorldMeta = {
  seed: number;
  hostPeerId: string;
  seq: number;
};

type PlayerPosPayload = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  isSprinting: boolean;
  direction: string;
  facing: "LEFT" | "RIGHT";
  isMoving: boolean;
  seq: number;
  dt: number;
  time: number;
  health?: number;
  hunger?: number;
  stamina?: number;
  activeHeldItem?: string | null;
  activeHotbarIndex?: number;
  behaviorState?: string;
  animFrame?: number;
  posZ?: number;
};

type WireActionPayload = {
  type: string;
  actionId?: string;
  sessionId?: string;
  [key: string]: JsonValue | undefined;
};

function generateRoomCode(length = 5): string {
  let code = "";
  for (let i = 0; i < length; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Jitter Removal via @geckos.io/snapshot-interpolation.
 * Every incoming position update is pushed into a snapshot buffer (SI.snapshot.add),
 * and on every frame SI.calcInterpolation() blends between buffered frames so
 * remote players and entities glide smoothly instead of stuttering.
 */
export class SnapshotEntityInterpolator {
  private interpolators = new Map<string | number, SnapshotInterpolation>();
  private latestPositions = new Map<
    string | number,
    { x: number; y: number; vx: number; vy: number; time: number }
  >();

  private getSI(id: string | number): SnapshotInterpolation {
    let si = this.interpolators.get(id);
    if (!si) {
      // 25-30 FPS tick rate with 100ms interpolation buffer window
      si = new SnapshotInterpolation(25);
      si.interpolationBuffer.set(100);
      this.interpolators.set(id, si);
    }
    return si;
  }

  public push(id: string | number, x: number, y: number, vx = 0, vy = 0, time = Date.now()) {
    this.latestPositions.set(id, { x, y, vx, vy, time });
    const si = this.getSI(id);
    si.snapshot.add({
      id: SnapshotInterpolation.NewId(),
      time,
      state: [{ id: String(id), x, y, vx, vy }],
    });
  }

  public getInterpolatedEntity(
    id: string | number,
    currentX: number,
    currentY: number,
    dt: number = 0.016,
  ) {
    const last = this.latestPositions.get(id);
    if (!last) {
      return { x: currentX, y: currentY, vx: 0, vy: 0, isMoving: false };
    }

    const si = this.interpolators.get(id);
    let targetX = currentX;
    let targetY = currentY;
    let targetVx = last.vx;
    let targetVy = last.vy;
    let interpolated = false;

    if (si) {
      const interp = si.calcInterpolation("x y vx vy");
      if (interp && interp.state && interp.state.length > 0) {
        const s = interp.state[0] as any;
        targetX = s.x;
        targetY = s.y;
        if (typeof s.vx === "number") targetVx = s.vx;
        if (typeof s.vy === "number") targetVy = s.vy;
        interpolated = true;
      }
    }

    if (!interpolated) {
      // Smooth extrapolation / lerp toward latest known position when buffer is catching up
      const dx = last.x - currentX;
      const dy = last.y - currentY;
      const dist = Math.hypot(dx, dy);
      if (dist > 3.0) {
        targetX = last.x;
        targetY = last.y;
      } else {
        const lerpFactor = Math.min(1.0, dt * 10);
        targetX = currentX + dx * lerpFactor + targetVx * dt;
        targetY = currentY + dy * lerpFactor + targetVy * dt;
      }
    }

    const dist = Math.hypot(targetX - currentX, targetY - currentY);

    // Instant snap if teleported or too far out of sync (> 4 tiles)
    if (dist > 4.0) {
      return {
        x: targetX,
        y: targetY,
        vx: targetVx,
        vy: targetVy,
        isMoving: Math.hypot(targetVx, targetVy) > 0.02,
      };
    }

    const hasVelocity = Math.hypot(targetVx, targetVy) > 0.02;
    const isClosingDistance = dist > 0.008;
    const isMoving = hasVelocity || isClosingDistance;

    const effVx = hasVelocity ? targetVx : (dt > 0 ? (targetX - currentX) / dt : 0);
    const effVy = hasVelocity ? targetVy : (dt > 0 ? (targetY - currentY) / dt : 0);

    return {
      x: targetX,
      y: targetY,
      vx: isMoving ? effVx : 0,
      vy: isMoving ? effVy : 0,
      isMoving,
    };
  }
}

/**
 * Client Prediction for 0-latency local movement responsiveness.
 */
export class ClientPrediction {
  private seq = 0;
  private x = 22;
  private y = 18;
  private visualX = 22;
  private visualY = 18;
  private pending: Array<{ seq: number; vx: number; vy: number; isSprinting: boolean; dt: number }> = [];

  public get predictedX() { return this.x; }
  public get predictedY() { return this.y; }

  public reset(x: number, y: number) {
    this.x = this.visualX = x;
    this.y = this.visualY = y;
    this.seq = 0;
    this.pending = [];
  }

  public stepMovement(
    startX: number,
    startY: number,
    vx: number,
    vy: number,
    sprint: boolean,
    swimming: boolean,
    dt: number,
    canMove: (x: number, y: number) => boolean,
  ) {
    const length = Math.hypot(vx, vy);
    if (!length) return { x: startX, y: startY, vx: 0, vy: 0 };
    const nvx = vx / length;
    const nvy = vy / length;
    const speed = (sprint ? SPRINT_SPEED : WALK_SPEED) * (swimming ? SWIM_MULTIPLIER : 1);
    const nx = startX + nvx * speed * dt;
    const ny = startY + nvy * speed * dt;
    if (canMove(nx, ny)) {
      return { x: nx, y: ny, vx: nvx, vy: nvy };
    }
    let resX = startX;
    let resY = startY;
    if (canMove(nx, startY)) resX = nx;
    if (canMove(startX, ny)) resY = ny;
    return { x: resX, y: resY, vx: nvx, vy: nvy };
  }

  public predictMovement(
    vx: number,
    vy: number,
    sprint: boolean,
    swimming: boolean,
    dt: number,
    canMove: (x: number, y: number) => boolean,
  ) {
    const res = this.stepMovement(this.x, this.y, vx, vy, sprint, swimming, dt, canMove);
    this.x = res.x;
    this.y = res.y;
    this.visualX = this.x;
    this.visualY = this.y;
    const input = { vx: res.vx, vy: res.vy, isSprinting: sprint, seq: ++this.seq, dt };
    this.pending.push(input);
    if (this.pending.length > 60) this.pending.shift();
    return input;
  }

  public reconcile(player: SnapshotPlayer, canMove?: (x: number, y: number) => boolean) {
    this.pending = this.pending.filter((input) => input.seq > player.lastProcessedInputSeq);
    this.x = player.x;
    this.y = player.y;
    for (const input of this.pending) {
      if (canMove) {
        const res = this.stepMovement(this.x, this.y, input.vx, input.vy, input.isSprinting, false, input.dt, canMove);
        this.x = res.x;
        this.y = res.y;
      } else {
        const speed = input.isSprinting ? SPRINT_SPEED : WALK_SPEED;
        this.x += input.vx * speed * input.dt;
        this.y += input.vy * speed * input.dt;
      }
    }
    this.visualX += (this.x - this.visualX) * 0.35;
    this.visualY += (this.y - this.visualY) * 0.35;
  }

  public updateSmoothing(_dt: number) {
    this.visualX += (this.x - this.visualX) * 0.15;
    this.visualY += (this.y - this.visualY) * 0.15;
  }

  public getVisualPosition() {
    return { x: this.visualX, y: this.visualY };
  }
}

/**
 * Zero-Backend Peer-to-Peer WebRTC Multiplayer via Trystero & @geckos.io/snapshot-interpolation.
 * - Static Hosting: 100% client-side zero-backend multiplayer (uses decentralized Nostr signaling relays).
 * - Direct WebRTC DataChannels: Encrypted peer-to-peer transport for player positions, actions, and world state.
 * - Automatic Host Election & Migration: Deterministic host assignment via synced worldMeta state.
 */
export class NetworkClient {
  public connectionState: "DISCONNECTED" | "CONNECTING" | "CONNECTED" | "LOCAL_SERVER" = "DISCONNECTED";
  public isHost = false;
  public readonly prediction = new ClientPrediction();
  public readonly interpolator = new SnapshotEntityInterpolator();
  public roomCode = "";
  public seed = 123456;

  private room: Room | null = null;
  private localPeerId = "";
  private hostPeerId = "";
  private peers = new Set<string>();
  private peerToUser = new Map<string, string>();
  private remotePosStates = new Map<string, PlayerPosPayload>();
  private localPosState: PlayerPosPayload | null = null;
  private lastPosSendTime = 0;

  private worldMetaState: SharedState<WorldMeta | null> | null = null;
  private profileState: UserState<PlayerProfile> | null = null;
  private posAction: MessageAction<PlayerPosPayload> | null = null;
  private playerAction: MessageAction<WireActionPayload> | null = null;
  private entitiesAction: MessageAction<JsonValue> | null = null;

  private identity: PlayerProfile = { name: "Explorer", hairstyle: "mophair" };
  private tick = 0;
  private snapshotInterval: ReturnType<typeof setInterval> | null = null;
  private unsubscribes: Array<() => void> = [];

  private onSnapshot: (snapshot: Snapshot) => void;
  private onJoined: (snapshot: Snapshot) => void;
  private onStatus: (text: string, playerCount: number) => void;
  private onAction?: (action: { sessionId: string; type: string; [key: string]: any }) => void;
  private onSyncEntities?: (entities: any) => void;
  private onPeerJoinCb?: (peerId: string) => void;

  constructor(options: {
    onSnapshot: (snapshot: Snapshot) => void;
    onJoined: (snapshot: Snapshot) => void;
    onStatus: (text: string, playerCount: number) => void;
    onAction?: (action: { sessionId: string; type: string; [key: string]: any }) => void;
    onSyncEntities?: (entities: any) => void;
    onPeerJoin?: (peerId: string) => void;
  }) {
    this.onSnapshot = options.onSnapshot;
    this.onJoined = options.onJoined;
    this.onStatus = options.onStatus;
    this.onAction = options.onAction;
    this.onSyncEntities = options.onSyncEntities;
    this.onPeerJoinCb = options.onPeerJoin;
  }

  public get clientId(): string {
    return this.localPeerId;
  }

  /**
   * Host a shared world over Trystero P2P WebRTC with a generated room code.
   */
  public async hostWorld(
    name: string,
    hairstyle: string,
    options?: { skipLobby?: boolean; roomCode?: string },
  ) {
    await this.disconnect();

    this.identity = { name: name || "Host", hairstyle: hairstyle || "mophair" };
    this.roomCode = (options?.roomCode?.trim().toUpperCase()) || generateRoomCode();
    this.connectionState = "CONNECTING";
    this.onStatus(`Opening Room ${this.roomCode}…`, 1);

    try {
      const room = joinRoom(
        {
          appId: TRYSTERO_APP_ID,
          identity: "none",
          relayConfig: { urls: NOSTR_RELAY_URLS },
          rtcConfig: { iceServers: ICE_SERVERS },
        },
        this.roomCode,
      );
      this.room = room;

      await room.ready;
      const self = await room.getSelf();
      this.localPeerId = self.peerId;
      this.hostPeerId = self.peerId;
      this.isHost = true;
      this.seed = Math.floor(Math.random() * 89999999) + 10000000;

      this.setupTrysteroNetworking(room);

      await this.worldMetaState?.set({
        seed: this.seed,
        hostPeerId: this.localPeerId,
        seq: 1,
      });
      await this.profileState?.set(this.identity);

      this.connectionState = "CONNECTED";
      this.startSnapshotLoop();
      this.onStatus(`Online · ${this.roomCode}`, this.peers.size + 1);

      this.prediction.reset(22, 18);
      this.onJoined({
        tick: 0,
        seed: this.seed,
        roomCode: this.roomCode,
        hostSessionId: this.localPeerId,
        players: this.buildSnapshotPlayers(),
      });
    } catch (err: any) {
      console.error("Trystero host error:", err);
      await this.disconnect();
      this.onStatus(err?.message || "Multiplayer failed to launch", 1);
    }
  }

  /**
   * Join an existing shared world via room code using Trystero P2P WebRTC.
   */
  public async joinWorld(
    code: string,
    name: string,
    hairstyle: string,
    _options?: { skipLobby?: boolean },
  ) {
    await this.disconnect();

    const cleanCode = code.trim().toUpperCase();
    this.identity = { name: name || "Explorer", hairstyle: hairstyle || "mophair" };
    this.roomCode = cleanCode;
    this.connectionState = "CONNECTING";
    this.onStatus(`Connecting to ${cleanCode}…`, 1);

    try {
      const room = joinRoom(
        {
          appId: TRYSTERO_APP_ID,
          identity: "none",
          relayConfig: { urls: NOSTR_RELAY_URLS },
          rtcConfig: { iceServers: ICE_SERVERS },
        },
        cleanCode,
      );
      this.room = room;

      await room.ready;
      const self = await room.getSelf();
      this.localPeerId = self.peerId;
      this.isHost = false;

      this.setupTrysteroNetworking(room);
      this.profileState?.set(this.identity).catch(() => {});

      const meta = await this.waitForWorldMeta(JOIN_WORLD_TIMEOUT_MS);
      this.seed = meta.seed;
      this.hostPeerId = meta.hostPeerId;
      this.isHost = meta.hostPeerId === this.localPeerId;

      this.connectionState = "CONNECTED";
      this.startSnapshotLoop();
      this.onStatus(`Online · ${this.roomCode}`, this.peers.size + 1);

      this.prediction.reset(22, 18);
      this.onJoined({
        tick: 0,
        seed: this.seed,
        roomCode: this.roomCode,
        hostSessionId: this.hostPeerId,
        players: this.buildSnapshotPlayers(),
      });
    } catch (err: any) {
      console.error("Trystero join error:", err);
      await this.disconnect();
      this.onStatus(err?.message || `Unable to join room ${cleanCode}`, 1);
    }
  }

  /**
   * Leave the active Trystero room and clean up listeners/timers.
   */
  public async disconnect() {
    if (this.snapshotInterval) {
      clearInterval(this.snapshotInterval);
      this.snapshotInterval = null;
    }
    for (const unsub of this.unsubscribes) {
      try {
        unsub();
      } catch {
        // ignore cleanup error
      }
    }
    this.unsubscribes = [];

    const activeRoom = this.room;
    this.room = null;
    this.worldMetaState = null;
    this.profileState = null;
    this.posAction = null;
    this.playerAction = null;
    this.entitiesAction = null;
    this.peers.clear();
    this.peerToUser.clear();
    this.remotePosStates.clear();
    this.localPosState = null;
    this.localPeerId = "";
    this.hostPeerId = "";
    this.isHost = false;
    this.connectionState = "DISCONNECTED";

    if (activeRoom) {
      try {
        await activeRoom.leave();
      } catch {
        // ignore leave error
      }
    }
  }

  private setupTrysteroNetworking(room: Room) {
    this.worldMetaState = room.makeState<WorldMeta>("worldMeta", null);
    this.profileState = room.makeUserState<PlayerProfile>("profile", {
      name: "Explorer",
      hairstyle: "mophair",
    });
    this.posAction = room.makeAction<PlayerPosPayload>("playerPos");
    this.playerAction = room.makeAction<WireActionPayload>("playerAction");
    this.entitiesAction = room.makeAction<JsonValue>("syncEntities");

    this.localPosState = {
      x: 22,
      y: 18,
      vx: 0,
      vy: 0,
      direction: "DOWN",
      facing: "RIGHT",
      isMoving: false,
      isSprinting: false,
      seq: 0,
      dt: 0.016,
      time: Date.now(),
    };

    this.unsubscribes.push(
      room.onPeerJoin(({ peerId, userId }) => {
        this.peers.add(peerId);
        this.peerToUser.set(peerId, userId);

        if (this.localPosState && this.posAction) {
          this.posAction.send(this.localPosState, { target: peerId }).catch(() => {});
        }
        if (this.connectionState === "CONNECTED") {
          this.onStatus(`Online · ${this.roomCode}`, this.peers.size + 1);
          this.onPeerJoinCb?.(peerId);
        }
      }),
    );

    this.unsubscribes.push(
      room.onPeerLeave(({ peerId }) => {
        this.peers.delete(peerId);
        this.peerToUser.delete(peerId);
        this.remotePosStates.delete(peerId);

        if (peerId === this.hostPeerId && this.connectionState === "CONNECTED") {
          this.electNewHost();
        }
        if (this.connectionState === "CONNECTED") {
          this.onStatus(`Online · ${this.roomCode}`, this.peers.size + 1);
          this.onPeerJoinCb?.(peerId);
        }
      }),
    );

    this.unsubscribes.push(
      room.onError((err) => {
        console.warn("Trystero room error:", err.code, err.message);
      }),
    );

    this.unsubscribes.push(
      this.worldMetaState.onChange((meta) => {
        if (!meta || !meta.hostPeerId) return;
        this.hostPeerId = meta.hostPeerId;
        this.isHost = meta.hostPeerId === this.localPeerId;
      }),
    );

    this.unsubscribes.push(
      this.posAction.onMessage((pos, { peerId }) => {
        this.remotePosStates.set(peerId, pos);
        this.interpolator.push(peerId, pos.x, pos.y, pos.vx, pos.vy, Date.now());
      }),
    );

    this.unsubscribes.push(
      this.playerAction.onMessage((action, { peerId }) => {
        this.onAction?.({ ...action, sessionId: peerId });
      }),
    );

    this.unsubscribes.push(
      this.entitiesAction.onMessage((entities) => {
        if (!this.isHost && this.connectionState === "CONNECTED") {
          this.onSyncEntities?.(entities);
        }
      }),
    );
  }

  private waitForWorldMeta(timeoutMs: number): Promise<WorldMeta> {
    const existing = this.worldMetaState?.get();
    if (existing && existing.seed && existing.hostPeerId) {
      return Promise.resolve(existing);
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      let unsub: (() => void) | undefined;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        unsub?.();
        reject(new Error(`Timed out joining room ${this.roomCode}`));
      }, timeoutMs);

      if (!this.worldMetaState) {
        clearTimeout(timer);
        reject(new Error("Room state not initialized"));
        return;
      }

      unsub = this.worldMetaState.onChange(
        (meta) => {
          if (settled || !meta || !meta.seed || !meta.hostPeerId) return;
          settled = true;
          clearTimeout(timer);
          unsub?.();
          resolve(meta);
        },
        { replay: true },
      );
    });
  }

  private electNewHost() {
    if (!this.localPeerId) return;
    const candidates = [this.localPeerId, ...Array.from(this.peers)].sort();
    const nextHost = candidates[0];
    this.hostPeerId = nextHost;
    this.isHost = nextHost === this.localPeerId;

    if (this.isHost && this.worldMetaState) {
      const prevSeq = this.worldMetaState.get()?.seq ?? 1;
      this.worldMetaState
        .set({
          seed: this.seed,
          hostPeerId: this.localPeerId,
          seq: prevSeq + 1,
        })
        .catch(() => {});
    }
  }

  private startSnapshotLoop() {
    if (this.snapshotInterval) clearInterval(this.snapshotInterval);
    this.snapshotInterval = setInterval(() => {
      this.pollNetworkState();
    }, 33);
  }

  /**
   * Send continuous position inputs over WebRTC DataChannels (throttled to ~30Hz unless state changes).
   */
  public sendInput(
    vx: number,
    vy: number,
    isSprinting: boolean,
    seq: number,
    dt: number,
    extra?: {
      activeHeldItem?: string | null;
      activeHotbarIndex?: number;
      posX?: number;
      posY?: number;
      posZ?: number;
      facing?: "LEFT" | "RIGHT";
      behaviorState?: string;
      animFrame?: number;
    },
  ) {
    if (this.connectionState !== "CONNECTED") return;

    const position =
      extra?.posX !== undefined && extra?.posY !== undefined
        ? { x: extra.posX, y: extra.posY }
        : this.prediction.getVisualPosition();
    const speed = isSprinting ? SPRINT_SPEED : WALK_SPEED;
    const direction =
      Math.abs(vx) > Math.abs(vy)
        ? vx > 0
          ? "RIGHT"
          : "LEFT"
        : vy > 0
        ? "DOWN"
        : "UP";
    const facing = extra?.facing ?? (vx < 0 ? "LEFT" : "RIGHT");
    const isMoving = Math.hypot(vx, vy) > 0.01;

    const prev = this.localPosState;
    const stateChanged =
      !prev ||
      prev.facing !== facing ||
      prev.isMoving !== isMoving ||
      prev.isSprinting !== isSprinting ||
      prev.behaviorState !== extra?.behaviorState;

    const nextState: PlayerPosPayload = {
      x: position.x,
      y: position.y,
      vx: vx * speed,
      vy: vy * speed,
      isSprinting,
      direction,
      facing,
      isMoving,
      seq,
      dt,
      time: Date.now(),
      ...extra,
    };
    this.localPosState = nextState;

    if (!this.posAction || this.peers.size === 0) return;

    const now = performance.now();
    if (stateChanged || now - this.lastPosSendTime >= POS_SEND_INTERVAL_MS) {
      this.lastPosSendTime = now;
      this.posAction.send(nextState).catch(() => {});
    }
  }

  /**
   * Send critical gameplay actions (block placement/removal, animations) directly over WebRTC DataChannels.
   */
  public sendAction(action: { type: string; [key: string]: any }, targetPeerId?: string) {
    if (this.connectionState !== "CONNECTED" || !this.playerAction) return;
    const payload: WireActionPayload = {
      ...action,
      actionId:
        action.actionId ||
        `${this.localPeerId || "client"}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      sessionId: action.sessionId || this.localPeerId || "local",
    };
    if (targetPeerId) {
      if (!this.peers.has(targetPeerId)) return;
      this.playerAction.send(payload, { target: targetPeerId }).catch(() => {});
      return;
    }
    if (this.peers.size === 0) return;
    this.playerAction.send(payload).catch(() => {});
  }

  /**
   * Host broadcasts world entities (animals, NPCs, enemies) to connected guests over WebRTC.
   */
  public sendEntitiesSync(entities: any) {
    if (!this.isHost || this.connectionState !== "CONNECTED" || !this.entitiesAction) return;
    if (this.peers.size === 0) return;
    this.entitiesAction.send(entities as JsonValue).catch(() => {});
  }

  /**
   * Periodic snapshot tick (30Hz) emitting merged local + remote player states to the game loop.
   */
  private pollNetworkState() {
    if (this.connectionState !== "CONNECTED") return;

    if (this.hostPeerId && this.hostPeerId !== this.localPeerId && !this.peers.has(this.hostPeerId)) {
      this.electNewHost();
    }

    const snapshotPlayers = this.buildSnapshotPlayers();

    this.onSnapshot({
      tick: ++this.tick,
      seed: this.seed,
      roomCode: this.roomCode,
      hostSessionId: this.hostPeerId || (this.isHost ? this.localPeerId : undefined),
      players: snapshotPlayers,
      serverTimeMs: Date.now(),
    });
  }

  private buildSnapshotPlayers(): SnapshotPlayer[] {
    const list: SnapshotPlayer[] = [];

    if (this.localPeerId) {
      const pos = this.localPosState;
      list.push({
        sessionId: this.localPeerId,
        name: this.identity.name || "Explorer",
        hairstyle: this.identity.hairstyle || "mophair",
        x: pos?.x ?? 22,
        y: pos?.y ?? 18,
        vx: pos?.vx ?? 0,
        vy: pos?.vy ?? 0,
        direction: pos?.direction || "DOWN",
        facing: pos?.facing || "RIGHT",
        health: pos?.health ?? 100,
        hunger: pos?.hunger ?? 100,
        stamina: pos?.stamina ?? 100,
        isSprinting: Boolean(pos?.isSprinting),
        lastProcessedInputSeq: pos?.seq ?? 0,
        activeHeldItem: pos?.activeHeldItem,
        activeHotbarIndex: pos?.activeHotbarIndex,
        behaviorState: pos?.behaviorState,
        animFrame: pos?.animFrame,
        posZ: pos?.posZ,
      });
    }

    for (const peerId of this.peers) {
      const pos = this.remotePosStates.get(peerId);
      const userId = this.peerToUser.get(peerId);
      const profile = (userId ? this.profileState?.get(userId) : null) ?? {
        name: "Explorer",
        hairstyle: "mophair",
      };

      list.push({
        sessionId: peerId,
        name: profile.name || "Explorer",
        hairstyle: profile.hairstyle || "mophair",
        x: pos?.x ?? 22,
        y: pos?.y ?? 18,
        vx: pos?.vx ?? 0,
        vy: pos?.vy ?? 0,
        direction: pos?.direction || "DOWN",
        facing: pos?.facing || "RIGHT",
        health: pos?.health ?? 100,
        hunger: pos?.hunger ?? 100,
        stamina: pos?.stamina ?? 100,
        isSprinting: Boolean(pos?.isSprinting),
        lastProcessedInputSeq: pos?.seq ?? 0,
        activeHeldItem: pos?.activeHeldItem,
        activeHotbarIndex: pos?.activeHotbarIndex,
        behaviorState: pos?.behaviorState,
        animFrame: pos?.animFrame,
        posZ: pos?.posZ,
      });
    }

    return list;
  }
}
