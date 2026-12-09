import type { WeaponId } from '../types/game';

export type SoundEventId =
  | 'jump'
  | 'land'
  | 'switch'
  | 'dryFire'
  | 'explosion'
  | 'jumpPad'
  | 'doorSlide'
  | 'pickup'
  | 'impactConcrete'
  | 'impactMetal'
  | 'uiClick';

/**
 * Hybrid Web Audio API Sound Engine:
 * - Immediate zero-404 procedural synthesis routed through a DynamicsCompressor + Master Gain bus
 *   so gunshots, footsteps, jumps, impacts, reloads, explosions, and UI clicks sound crisp and punchy.
 * - Optional `loadExternalAsset(eventId, url)` buffer registry so real .wav/.ogg/.mp3 packs can be
 *   dropped in later without changing gameplay callers.
 */
export class AudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly customBuffers = new Map<string, AudioBuffer>();
  private muted = false;
  private masterVolume = 0.82;

  /**
   * Call synchronously inside click/pointerdown/keydown/touchstart handlers
   * to satisfy desktop & mobile Android/iOS Web Audio autoplay policies.
   */
  public unlock(): void {
    try {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore Web Audio autoplay/hardware restriction errors
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();

        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -12;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.16;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.masterVolume;

        this.masterGain.connect(compressor);
        compressor.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.noiseBuffer && this.ctx) {
        const len = Math.max(1, Math.floor(this.ctx.sampleRate * 1.5));
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buf;
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private get out(): AudioNode {
    return this.masterGain ?? this.ctx!.destination;
  }

  /**
   * Optional hook to register an external licensed audio file for any sound key.
   */
  public async loadExternalAsset(key: string, url: string): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Audio asset HTTP ${res.status}: ${url}`);
    const arrayBuf = await res.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuf);
    this.customBuffers.set(key, decoded);
  }

  private tryPlayCustom(key: string, gainVal = 0.75, pitchJitter = 0.04): boolean {
    const buf = this.customBuffers.get(key);
    if (!buf || !this.ctx) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitchJitter;
    const g = this.ctx.createGain();
    g.gain.value = gainVal;
    src.connect(g).connect(this.out);
    src.start(this.ctx.currentTime);
    return true;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(
        muted ? 0 : this.masterVolume,
        this.ctx.currentTime
      );
    }
  }

  public playUiClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.tryPlayCustom('uiClick', 0.45, 0.02)) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.045);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playWeaponFire(weaponId: WeaponId): void {
    if (weaponId === 'knife') {
      this.playKnifeSlash();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    if (this.tryPlayCustom(`fire_${weaponId}`, 0.85, 0.03)) return;
    const now = ctx.currentTime;

    if (weaponId === 'smg') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.055);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain).connect(this.out);
      osc.start(now);
      osc.stop(now + 0.07);

      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2300;
      filter.Q.value = 1.4;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.28, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      noise.connect(filter).connect(nGain).connect(this.out);
      noise.start(now);
      noise.stop(now + 0.085);
      return;
    }

    if (weaponId === 'shotgun') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(26, now + 0.24);
      g.gain.setValueAtTime(0.55, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(g).connect(this.out);
      osc.start(now);
      osc.stop(now + 0.27);

      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2500, now);
      filter.frequency.exponentialRampToValueAtTime(240, now + 0.3);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.58, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      noise.connect(filter).connect(nGain).connect(this.out);
      noise.start(now);
      noise.stop(now + 0.33);

      const pump = ctx.createOscillator();
      const pGain = ctx.createGain();
      pump.type = 'square';
      pump.frequency.setValueAtTime(920, now + 0.26);
      pump.frequency.exponentialRampToValueAtTime(360, now + 0.35);
      pGain.gain.setValueAtTime(0.09, now + 0.26);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      pump.connect(pGain).connect(this.out);
      pump.start(now + 0.26);
      pump.stop(now + 0.37);
      return;
    }

    if (weaponId === 'sniper') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(30, now + 0.26);
      g.gain.setValueAtTime(0.48, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(g).connect(this.out);
      osc.start(now);
      osc.stop(now + 0.31);

      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2100, now);
      filter.frequency.exponentialRampToValueAtTime(260, now + 0.42);
      filter.Q.value = 0.65;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.56, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
      noise.connect(filter).connect(nGain).connect(this.out);
      noise.start(now);
      noise.stop(now + 0.46);
      return;
    }

    if (weaponId === 'rocket') {
      const thump = ctx.createOscillator();
      const tGain = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(115, now);
      thump.frequency.exponentialRampToValueAtTime(28, now + 0.2);
      tGain.gain.setValueAtTime(0.52, now);
      tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      thump.connect(tGain).connect(this.out);
      thump.start(now);
      thump.stop(now + 0.23);

      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(620, now);
      filter.frequency.exponentialRampToValueAtTime(1650, now + 0.26);
      filter.Q.value = 1.3;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.44, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
      noise.connect(filter).connect(nGain).connect(this.out);
      noise.start(now);
      noise.stop(now + 0.48);
      return;
    }

    if (weaponId === 'pistol') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.075);
      g.gain.setValueAtTime(0.36, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(g).connect(this.out);
      osc.start(now);
      osc.stop(now + 0.095);

      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 920;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.34, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      noise.connect(filter).connect(nGain).connect(this.out);
      noise.start(now);
      noise.stop(now + 0.115);
      return;
    }

    if (weaponId === 'plasma' || weaponId === 'thunderbolt') {
      const isBolt = weaponId === 'thunderbolt';
      const zap = ctx.createOscillator();
      const zGain = ctx.createGain();
      zap.type = isBolt ? 'sawtooth' : 'sine';
      zap.frequency.setValueAtTime(isBolt ? 1280 : 880, now);
      zap.frequency.exponentialRampToValueAtTime(isBolt ? 240 : 185, now + 0.14);
      zGain.gain.setValueAtTime(isBolt ? 0.38 : 0.34, now);
      zGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      zap.connect(zGain).connect(this.out);
      zap.start(now);
      zap.stop(now + 0.16);

      const sub = ctx.createOscillator();
      const sGain = ctx.createGain();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(isBolt ? 220 : 170, now);
      sub.frequency.exponentialRampToValueAtTime(48, now + 0.12);
      sGain.gain.setValueAtTime(0.32, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      sub.connect(sGain).connect(this.out);
      sub.start(now);
      sub.stop(now + 0.14);

      if (isBolt) {
        const crackle = ctx.createBufferSource();
        crackle.buffer = this.noiseBuffer;
        const flt = ctx.createBiquadFilter();
        flt.type = 'highpass';
        flt.frequency.value = 2400;
        const cGain = ctx.createGain();
        cGain.gain.setValueAtTime(0.24, now);
        cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        crackle.connect(flt).connect(cGain).connect(this.out);
        crackle.start(now);
        crackle.stop(now + 0.12);
      }
      return;
    }

    if (weaponId === 'minigun') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.048);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain).connect(this.out);
      osc.start(now);
      osc.stop(now + 0.06);

      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1900;
      filter.Q.value = 1.1;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.28, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
      noise.connect(filter).connect(nGain).connect(this.out);
      noise.start(now);
      noise.stop(now + 0.068);
      return;
    }

    // Phantom AR & Burst Demon
    const isBurst = weaponId === 'burst';
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isBurst ? 205 : 172, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.095);
    oscGain.gain.setValueAtTime(0.36, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(oscGain).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.14);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1500, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.19);
    filter.Q.value = 0.85;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.42, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    noise.connect(filter).connect(nGain).connect(this.out);
    noise.start(now);
    noise.stop(now + 0.19);

    const clack = ctx.createOscillator();
    const cGain = ctx.createGain();
    clack.type = 'square';
    clack.frequency.setValueAtTime(2400, now + 0.015);
    clack.frequency.exponentialRampToValueAtTime(750, now + 0.045);
    cGain.gain.setValueAtTime(0.065, now + 0.015);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    clack.connect(cGain).connect(this.out);
    clack.start(now + 0.015);
    clack.stop(now + 0.055);
  }

  public playHitImpact(isMetal: boolean, distanceMeters: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    if (distanceMeters > 75) return;
    const key = isMetal ? 'impactMetal' : 'impactConcrete';
    const atten = Math.max(0.08, 1 - distanceMeters / 75);
    if (this.tryPlayCustom(key, 0.5 * atten, 0.1)) return;
    const now = ctx.currentTime;

    if (isMetal) {
      // Crisp metallic ricochet ping
      const ping = ctx.createOscillator();
      const g = ctx.createGain();
      ping.type = 'sine';
      const base = 1650 + Math.random() * 650;
      ping.frequency.setValueAtTime(base, now);
      ping.frequency.exponentialRampToValueAtTime(base * 0.52, now + 0.14);
      g.gain.setValueAtTime(0.14 * atten, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      ping.connect(g).connect(this.out);
      ping.start(now);
      ping.stop(now + 0.16);
    } else {
      // Concrete/dirt bullet thud
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 650 + Math.random() * 280;
      filter.Q.value = 1.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18 * atten, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      noise.connect(filter).connect(g).connect(this.out);
      noise.start(now);
      noise.stop(now + 0.09);
    }
  }

  public playExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    if (this.tryPlayCustom('explosion', 0.95, 0.04)) return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(98, now);
    sub.frequency.exponentialRampToValueAtTime(20, now + 0.55);
    sGain.gain.setValueAtTime(0.7, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    sub.connect(sGain).connect(this.out);
    sub.start(now);
    sub.stop(now + 0.64);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(130, now + 0.78);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.68, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    noise.connect(filter).connect(nGain).connect(this.out);
    noise.start(now);
    noise.stop(now + 0.87);
  }

  public playJump(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    if (this.tryPlayCustom('jump', 0.5, 0.05)) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.exponentialRampToValueAtTime(780, now + 0.09);
    filter.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    noise.connect(filter).connect(g).connect(this.out);
    noise.start(now);
    noise.stop(now + 0.11);
  }

  public playJumpPad(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.tryPlayCustom('jumpPad', 0.65, 0.02)) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(170, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.24);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    osc.connect(g).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playDoorSlide(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    if (this.tryPlayCustom('doorSlide', 0.5, 0.03)) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.linearRampToValueAtTime(240, now + 0.24);
    filter.Q.value = 3.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    noise.connect(filter).connect(g).connect(this.out);
    noise.start(now);
    noise.stop(now + 0.28);
  }

  public playPickup(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.tryPlayCustom('pickup', 0.65, 0.02)) return;
    const now = ctx.currentTime;
    for (const [offset, freq] of [
      [0, 580],
      [0.06, 880],
    ]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + offset);
      g.gain.setValueAtTime(0.16, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.12);
      osc.connect(g).connect(this.out);
      osc.start(now + offset);
      osc.stop(now + offset + 0.13);
    }
  }

  public playSwitch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.tryPlayCustom('switch', 0.55, 0.03)) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.065);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(g).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playDryFire(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.tryPlayCustom('dryFire', 0.5, 0.02)) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1850, now);
    osc.frequency.exponentialRampToValueAtTime(600, now + 0.025);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    osc.connect(gain).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  public playReloadStage(stage: 'out' | 'in' | 'bolt'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    if (this.tryPlayCustom(`reload_${stage}`, 0.65, 0.03)) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    if (stage === 'out') {
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.065);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    } else if (stage === 'in') {
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.06);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    } else {
      osc.frequency.setValueAtTime(1120, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.095);
      gain.gain.setValueAtTime(0.17, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    }
    osc.connect(gain).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playFootstep(onMetal: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const key = onMetal ? 'step_metal' : 'step_ground';
    if (this.tryPlayCustom(key, 0.42, 0.08)) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = onMetal ? 'bandpass' : 'lowpass';
    filter.frequency.value = onMetal
      ? 920 + Math.random() * 240
      : 310 + Math.random() * 90;
    filter.Q.value = onMetal ? 4.0 : 1.0;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(onMetal ? 0.11 : 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    noise.connect(filter).connect(gain).connect(this.out);
    noise.start(now);
    noise.stop(now + 0.095);
  }

  public playLand(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.tryPlayCustom('land', 0.6, 0.05)) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.12);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playHitmarker(headshot: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = headshot ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(headshot ? 2150 : 1280, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 1320 : 620, now + 0.055);
    g.gain.setValueAtTime(headshot ? 0.24 : 0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playKillConfirm(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const [offset, f] of [
      [0, 680],
      [0.055, 1020],
    ]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + offset);
      g.gain.setValueAtTime(0.18, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
      osc.connect(g).connect(this.out);
      osc.start(now + offset);
      osc.stop(now + offset + 0.15);
    }
  }

  public playPlayerHurt(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.15);

    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 720;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    n.connect(flt).connect(ng).connect(this.out);
    n.start(now);
    n.stop(now + 0.1);
  }

  public playBotWeaponFire(weaponId: WeaponId, distanceMeters: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    if (distanceMeters > 85) return;
    const atten = Math.max(0.04, 1 / (1 + distanceMeters * 0.075));
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value =
      weaponId === 'shotgun'
        ? 950
        : weaponId === 'sniper' || weaponId === 'plasma' || weaponId === 'thunderbolt'
          ? 1450
          : 1750;
    filter.Q.value = 1.0;

    const gain = ctx.createGain();
    const peak = (weaponId === 'shotgun' || weaponId === 'sniper' ? 0.36 : 0.25) * atten;
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    noise.connect(filter).connect(gain).connect(this.out);
    noise.start(now);
    noise.stop(now + 0.15);
  }

  public playKnifeSlash(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(1200, now);
    flt.frequency.exponentialRampToValueAtTime(3400, now + 0.1);
    flt.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    n.connect(flt).connect(g).connect(this.out);
    n.start(now);
    n.stop(now + 0.13);
  }

  public playGrenadePin(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2200, now);
    osc.frequency.exponentialRampToValueAtTime(1400, now + 0.06);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playGrenadeBounce(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.045);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playHeal(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [520, 680, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      g.gain.setValueAtTime(0.14, now + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.14);
      osc.connect(g).connect(this.out);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.15);
    });
  }

  public playLootOpen(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.08);
    g.gain.setValueAtTime(0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playCountdownTick(finalGo = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(finalGo ? 980 : 540, now);
    g.gain.setValueAtTime(finalGo ? 0.2 : 0.13, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (finalGo ? 0.22 : 0.11));
    osc.connect(g).connect(this.out);
    osc.start(now);
    osc.stop(now + (finalGo ? 0.24 : 0.12));
  }

  public dispose(): void {
    this.customBuffers.clear();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
