/**
 * GameAudio.ts - Zero-dependency procedural Web Audio API sound synthesizer
 * Implements audio feedback for all survival game actions as specified in gameLogicV1.txt Section 53.
 */

class SoundSynthesizer {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private masterGain: GainNode | null = null;

  private bgmAudio: HTMLAudioElement | null = null;
  private bgmStarted = false;
  private masterVolume = 1.0;
  private musicVolume = 0.4;
  private sfxVolume = 0.85;
  private ambienceVolume = 0.6;
  private readonly BGM_BASE_VOLUME = 0.25;
  private rainNode: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

  constructor() {
    if (typeof window !== "undefined") {
      (window as any).GameAudio = this;
      this.loadVolumes();
    }
    // Attempt instant autoplay on site arrival, with user interaction fallbacks
    this.startBgm();
    this.setupUserInteractionListener();
  }

  private loadVolumes() {
    try {
      const raw = localStorage.getItem("sunnyside_audio_prefs");
      if (!raw) return;
      const p = JSON.parse(raw);
      if (typeof p.master === "number") this.masterVolume = p.master;
      if (typeof p.music === "number") this.musicVolume = p.music;
      if (typeof p.sfx === "number") this.sfxVolume = p.sfx;
      if (typeof p.ambience === "number") this.ambienceVolume = p.ambience;
      if (typeof p.muted === "boolean") this.enabled = !p.muted;
    } catch {}
  }

  private saveVolumes() {
    try {
      localStorage.setItem("sunnyside_audio_prefs", JSON.stringify({
        master: this.masterVolume,
        music: this.musicVolume,
        sfx: this.sfxVolume,
        ambience: this.ambienceVolume,
        muted: !this.enabled,
      }));
    } catch {}
  }

  public getVolumes() {
    return {
      master: this.masterVolume,
      music: this.musicVolume,
      sfx: this.sfxVolume,
      ambience: this.ambienceVolume,
      muted: !this.enabled,
    };
  }

  public setVolumes(v: Partial<{ master: number; music: number; sfx: number; ambience: number }>) {
    if (typeof v.master === "number") this.masterVolume = Math.max(0, Math.min(1, v.master));
    if (typeof v.music === "number") this.musicVolume = Math.max(0, Math.min(1, v.music));
    if (typeof v.sfx === "number") this.sfxVolume = Math.max(0, Math.min(1, v.sfx));
    if (typeof v.ambience === "number") this.ambienceVolume = Math.max(0, Math.min(1, v.ambience));
    this.applyVolumeNodes();
    this.saveVolumes();
  }

  private applyVolumeNodes() {
    if (this.masterGain) {
      this.masterGain.gain.value = this.enabled ? 0.25 * this.masterVolume * this.sfxVolume : 0;
    }
    if (this.bgmAudio) {
      this.bgmAudio.volume = this.enabled ? this.BGM_BASE_VOLUME * this.masterVolume * this.musicVolume : 0;
    }
    if (this.rainNode && this.ctx) {
      const target = this.enabled ? 0.14 * this.masterVolume * this.ambienceVolume : 0;
      this.rainNode.gain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
    }
  }

  private setupUserInteractionListener() {
    if (typeof window === "undefined") return;
    const startAudio = () => {
      this.initContext();
      this.startBgm();
      if (this.bgmAudio && !this.bgmAudio.paused) {
        window.removeEventListener("click", startAudio);
        window.removeEventListener("keydown", startAudio);
        window.removeEventListener("pointerdown", startAudio);
        window.removeEventListener("touchstart", startAudio);
        window.removeEventListener("mousemove", startAudio);
      }
    };
    window.addEventListener("click", startAudio);
    window.addEventListener("keydown", startAudio);
    window.addEventListener("pointerdown", startAudio);
    window.addEventListener("touchstart", startAudio);
    window.addEventListener("mousemove", startAudio, { once: true });
  }

  public startBgm() {
    if (typeof window === "undefined") return;
    if (!this.bgmAudio) {
      this.bgmAudio = new Audio("/audio/bgm.mp3");
      this.bgmAudio.loop = true;
      this.bgmAudio.volume = this.enabled ? this.BGM_BASE_VOLUME * this.masterVolume * this.musicVolume : 0;
    }
    if (this.enabled && this.bgmAudio.paused) {
      this.bgmAudio.play().then(() => {
        this.bgmStarted = true;
      }).catch(() => {
        // Autoplay policy might block until next interaction
      });
    }
  }

  public stopBgm() {
    if (this.bgmAudio) {
      this.bgmAudio.pause();
    }
  }

  private initContext() {
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.25;
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  public toggleMute(): boolean {
    this.enabled = !this.enabled;
    this.applyVolumeNodes();
    if (this.enabled && this.bgmAudio && this.bgmAudio.paused) {
      this.bgmAudio.play().catch(() => {});
    }
    this.saveVolumes();
    return !this.enabled;
  }

  public isMuted(): boolean {
    return !this.enabled;
  }

  // 1. Footstep sound with surface awareness
  public playFootstep(surface: 'grass' | 'dirt' | 'sand' | 'water' | 'wood' = 'grass') {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;

    if (surface === 'water') {
      // Liquid squelch / soft splash
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(320 + Math.random() * 40, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.08);

      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (surface === 'wood') {
      // Hollow resonant clatter
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(220 + Math.random() * 30, now);
      osc.frequency.exponentialRampToValueAtTime(70, now + 0.07);

      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.07);
    } else if (surface === 'dirt' || surface === 'sand') {
      // Granular scuff / crisp friction
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(150 + Math.random() * 30, now);
      osc.frequency.exponentialRampToValueAtTime(50, now + 0.06);

      gain.gain.setValueAtTime(0.10, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.06);
    } else {
      // Lush grass muffled turf swish
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(95 + Math.random() * 20, now);
      osc.frequency.exponentialRampToValueAtTime(35, now + 0.06);

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.06);
    }
  }

  // 1b. Plant / Bush rustle sound
  public playRustle() {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(450 + Math.random() * 60, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.09);

    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  // 2. Tree Chop (wood impact with woody resonance)
  public playChop() {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(260 + Math.random() * 40, now);
    osc.frequency.exponentialRampToValueAtTime(80, now + 0.12);

    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  // 3. Mining Rock (metallic/mineral crack)
  public playMine() {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = "square";
    osc.frequency.setValueAtTime(520 + Math.random() * 80, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.1);

    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  // 4. Pickup Item (cheerful high blip)
  public playPickup() {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(600, now);
    osc.frequency.exponentialRampToValueAtTime(950, now + 0.08);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  // 5. Crafting Success (fanfare chime)
  public playCraft() {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx || !this.masterGain) return;

    const notes = [440, 554, 659];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const start = this.ctx.currentTime + idx * 0.07;

      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.2, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.16);
    });
  }

  // 6. Pet Animal (warm heart chime)
  public playHeartChime() {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx || !this.masterGain) return;

    const notes = [587, 880];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const start = this.ctx.currentTime + idx * 0.1;

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.05, start + 0.2);

      gain.gain.setValueAtTime(0.22, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.25);
    });
  }

  // 7. Eat Food (crunch / munch sound)
  public playEat() {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx || !this.masterGain) return;

    for (let i = 0; i < 3; i++) {
      const start = this.ctx.currentTime + i * 0.09;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(280 + Math.random() * 50, start);
      osc.frequency.exponentialRampToValueAtTime(120, start + 0.06);

      gain.gain.setValueAtTime(0.15, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.06);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.06);
    }
  }

  // 8. Player or Enemy Hurt (low thud)
  public playHurt() {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + 0.18);

    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  // 9. Build Structure Placed (solid hammer tap)
  public playBuild() {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(380, now);
    osc.frequency.exponentialRampToValueAtTime(100, now + 0.15);

    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  // 10. Sword Attack Swing
  public playSwing() {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.1);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  // 11. Jump Hop Sound
  public playJump() {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.12);

    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playBlockBreak() {
    this.playTone(220, 75, 0.14, "square", 0.16);
  }

  public playDig() {
    this.playTone(170, 65, 0.11, "triangle", 0.22);
  }

  public playWater() {
    this.playTone(540, 260, 0.15, "sine", 0.14);
  }

  public playCast() {
    this.playTone(300, 680, 0.16, "sine", 0.12);
  }

  public playSplash() {
    this.playTone(360, 110, 0.18, "sine", 0.2);
  }

  public playBite() {
    this.playTone(880, 1170, 0.14, "triangle", 0.24);
  }

  public playCatch() {
    this.playArpeggio([523, 659, 784, 1047], 0.08, 0.18, "triangle");
  }

  public playShieldBlock() {
    this.playTone(900, 260, 0.12, "square", 0.18);
  }

  public playDoorCreak() {
    this.playTone(190, 130, 0.18, "sawtooth", 0.09);
  }

  public playThunder() {
    this.playTone(95, 32, 0.9, "sawtooth", 0.22);
  }

  public playUiClick() {
    this.playTone(620, 440, 0.05, "sine", 0.08);
  }

  public playEnemyDeath() {
    this.playTone(240, 52, 0.26, "sawtooth", 0.2);
  }

  public playAnimalSound(species: string) {
    if (species === "cow") this.playTone(160, 115, 0.35, "sawtooth", 0.07);
    else if (species === "sheep") this.playTone(320, 280, 0.22, "triangle", 0.08);
    else if (species === "chicken") this.playTone(760, 520, 0.1, "sine", 0.07);
    else if (species === "duck") this.playTone(540, 380, 0.12, "square", 0.05);
    else if (species === "pig") this.playTone(210, 160, 0.14, "sawtooth", 0.06);
  }

  public setWeatherAmbience(weather: "clear" | "overcast" | "rain" | "storm") {
    if (!this.enabled) return;
    if (weather === "rain" || weather === "storm") {
      this.initContext();
      if (!this.ctx) return;
      if (!this.rainNode) {
        const len = this.ctx.sampleRate * 2;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = weather === "storm" ? 1300 : 950;
        const gain = this.ctx.createGain();
        gain.gain.value = 0.0;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        src.start();
        this.rainNode = { src, gain };
      }
      const vol = (weather === "storm" ? 0.18 : 0.10) * this.masterVolume * this.ambienceVolume;
      this.rainNode.gain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.4);
    } else if (this.rainNode && this.ctx) {
      this.rainNode.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.5);
    }
  }

  private playTone(freqStart: number, freqEnd: number, dur: number, type: OscillatorType, vol: number) {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur);
  }

  private playArpeggio(freqs: number[], step: number, vol: number, type: OscillatorType) {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx || !this.masterGain) return;
    freqs.forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = this.ctx.currentTime + i * step;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }
}

export const GameAudio = new SoundSynthesizer();
