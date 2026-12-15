import type { BingoLetter, SoundboardEffect } from '../types';

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

interface CageNodes {
  masterGain: GainNode;
  rattleNoise: AudioBufferSourceNode;
  rattleFilter: BiquadFilterNode;
  rattleLfo: OscillatorNode;
  rattleLfoGain: GainNode;
  ringNoise: AudioBufferSourceNode;
  ringFilter: BiquadFilterNode;
  ringGain: GainNode;
  rumbleOscA: OscillatorNode;
  rumbleOscB: OscillatorNode;
  rumbleFilter: BiquadFilterNode;
  rumbleGain: GainNode;
}

const MIN_CLACK_GAP_MS = 35;

/** Broadcast TV chord frequencies (Hz) tailored per B-I-N-G-O column */
const LETTER_CHIME_CHORDS: Record<BingoLetter, readonly number[]> = {
  B: [523.25, 659.25, 783.99, 987.77, 1174.66], // Cmaj9
  I: [587.33, 739.99, 880.0, 1108.73, 1318.51], // Dmaj9
  N: [659.25, 830.61, 987.77, 1244.51, 1479.98], // Emaj9
  G: [698.46, 880.0, 1046.5, 1318.51, 1567.98], // Fmaj9
  O: [783.99, 987.77, 1174.66, 1479.98, 1760.0], // Gmaj9
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class SoundSynthesizer {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private voiceBus: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private bgmDuckGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private keepAliveSource: AudioBufferSourceNode | null = null;
  private keepAliveGain: GainNode | null = null;
  private cageNodes: CageNodes | null = null;

  private sfxEnabled = true;
  private sfxDucked = false;
  private bgmEnabled = false;
  private bgmVolume = 0.25;
  private bgmDuckCount = 0;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private bgmStep = 0;
  private hdmiKeepAlive = true;
  private volume = 0.85;
  private currentCageIntensity = 0;
  private lastClackTimeMs = 0;
  private routeListenersAttached = false;
  private rebuildTimer: ReturnType<typeof setTimeout> | null = null;
  private contextRebuiltListeners = new Set<() => void>();

  constructor() {
    this.attachRouteChangeListeners();
  }

  public onContextRebuilt(listener: () => void): () => void {
    this.contextRebuiltListeners.add(listener);
    return () => {
      this.contextRebuiltListeners.delete(listener);
    };
  }

  public getAudioContext(): AudioContext | null {
    return this.getReadyContext();
  }

  public getVoiceBus(): GainNode | null {
    this.getReadyContext();
    return this.voiceBus;
  }

  public setSfxDucked(ducked: boolean): void {
    if (this.sfxDucked === ducked) return;
    this.sfxDucked = ducked;
    this.updateMasterGain();
  }

  public setHdmiKeepAlive(enabled: boolean): void {
    this.hdmiKeepAlive = enabled;
    if (!enabled) {
      this.stopKeepAlive();
    } else if (this.ctx && this.ctx.state === 'running') {
      this.ensureKeepAlive();
    }
  }

  public getHdmiKeepAlive(): boolean {
    return this.hdmiKeepAlive;
  }

  public getDiagnosticsState(): { contextState: string; sampleRate: number; hdmiKeepAlive: boolean } {
    return {
      contextState: this.ctx?.state ?? 'uninitialized',
      sampleRate: this.ctx?.sampleRate ?? 0,
      hdmiKeepAlive: this.hdmiKeepAlive,
    };
  }

  public async rebuildContext(_reason = 'manual'): Promise<void> {
    if (this.rebuildTimer !== null) {
      clearTimeout(this.rebuildTimer);
      this.rebuildTimer = null;
    }

    const prevCtx = this.ctx;
    this.stopKeepAlive();
    this.stopCageNodes();
    this.stopBgmLoop();

    this.ctx = null;
    this.sfxBus = null;
    this.voiceBus = null;
    this.bgmBus = null;
    this.bgmDuckGain = null;
    this.limiter = null;
    this.whiteNoiseBuffer = null;
    this.pinkNoiseBuffer = null;

    if (prevCtx && prevCtx.state !== 'closed') {
      try {
        await prevCtx.close();
      } catch {
        // Ignore close errors
      }
    }

    for (const listener of this.contextRebuiltListeners) {
      try {
        listener();
      } catch {
        // Ignore listener errors
      }
    }

    const fresh = this.ensureContext();
    if (fresh) {
      await this.resumeIfNeeded(fresh);
      if (this.hdmiKeepAlive) {
        this.ensureKeepAlive();
      }
      if (this.sfxEnabled && this.currentCageIntensity > 0.001) {
        this.applyCageIntensity(this.currentCageIntensity);
      }
      if (this.bgmEnabled) {
        this.startBgmLoop();
      }
    }
  }

  /**
   * Lazily initializes and unlocks the Web Audio API context.
   * Safe to call on any user gesture.
   */
  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    void this.resumeIfNeeded(ctx);

    // Play a 1-sample silent buffer to reliably unlock Safari/WKWebView audio pipelines
    try {
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore if context is not yet running
    }

    if (this.hdmiKeepAlive) {
      this.ensureKeepAlive();
    }
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    this.updateMasterGain();
    if (!enabled) {
      this.applyCageIntensity(0);
    } else if (this.currentCageIntensity > 0) {
      this.applyCageIntensity(this.currentCageIntensity);
    }
  }

  public setVolume(volume: number): void {
    this.volume = clamp(Number.isFinite(volume) ? volume : 0.85, 0, 1);
    this.updateMasterGain();
  }

  public setBgmEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
    if (enabled) {
      this.getReadyContext();
      this.startBgmLoop();
    } else {
      this.stopBgmLoop();
    }
    this.updateMasterGain();
  }

  public setBgmVolume(volume: number): void {
    this.bgmVolume = clamp(Number.isFinite(volume) ? volume : 0.25, 0, 1);
    this.updateMasterGain();
  }

  public setBgmDucked(ducked: boolean): void {
    if (ducked) {
      this.bgmDuckCount += 1;
    } else {
      this.bgmDuckCount = Math.max(0, this.bgmDuckCount - 1);
    }
    if (!this.ctx || !this.bgmDuckGain || this.ctx.state === 'closed') return;
    const isDucked = this.bgmDuckCount > 0;
    const target = isDucked ? 0.2 : 1.0;
    const tc = isDucked ? 0.07 : 0.24;
    this.bgmDuckGain.gain.setTargetAtTime(target, this.ctx.currentTime, tc);
  }

  public playSoundboard(effect: SoundboardEffect): void {
    if (!this.sfxEnabled || this.volume <= 0.001) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus) return;

    switch (effect) {
      case 'drumroll':
        this.playDrumroll(2.2);
        break;
      case 'applause':
        this.scheduleApplauseBurst(ctx, ctx.currentTime + 0.01, 2.6);
        break;
      case 'buzzer':
        this.playFalseBingoBuzzer();
        break;
      case 'stinger':
        this.playPrizeStinger();
        break;
      default:
        break;
    }
  }

  private playDrumroll(duration = 2.2): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    const hits = 34;
    for (let i = 0; i < hits; i += 1) {
      const progress = i / hits;
      // Slightly accelerate toward the end for suspense
      const t = now + Math.pow(progress, 0.9) * (duration - 0.22);
      const amp = 0.04 + progress * 0.14;

      const src = ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400 + progress * 450, t);
      bp.Q.setValueAtTime(1.8, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxBus);
      src.start(t, (i * 0.07) % 1.2, 0.065);
    }

    // Soft cymbal accent at the end
    const endT = now + duration - 0.15;
    const cym = ctx.createBufferSource();
    cym.buffer = this.whiteNoiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(4200, endT);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, endT);
    cg.gain.linearRampToValueAtTime(0.14, endT + 0.015);
    cg.gain.exponentialRampToValueAtTime(0.0001, endT + 0.75);
    cym.connect(hp);
    hp.connect(cg);
    cg.connect(this.sfxBus);
    cym.start(endT, 0, 0.8);
  }

  private playFalseBingoBuzzer(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;

    const now = ctx.currentTime;
    const notes: readonly { start: number; freq: number; dur: number }[] = [
      { start: 0, freq: 185, dur: 0.22 },
      { start: 0.24, freq: 138.59, dur: 0.42 },
    ];

    for (const note of notes) {
      const t = now + note.start;
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscB.type = 'triangle';
      oscA.frequency.setValueAtTime(note.freq, t);
      oscB.frequency.setValueAtTime(note.freq * 1.015, t);
      if (note.start > 0) {
        oscA.frequency.exponentialRampToValueAtTime(note.freq * 0.88, t + note.dur);
      }

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(680, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + note.dur);

      oscA.connect(lp);
      oscB.connect(lp);
      lp.connect(g);
      g.connect(this.sfxBus);
      oscA.start(t);
      oscB.start(t);
      oscA.stop(t + note.dur + 0.03);
      oscB.stop(t + note.dur + 0.03);
    }
  }

  private playPrizeStinger(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    const seq: readonly { at: number; freq: number; dur: number; pan: number }[] = [
      { at: 0, freq: 523.25, dur: 0.28, pan: -0.25 },
      { at: 0.11, freq: 659.25, dur: 0.28, pan: 0 },
      { at: 0.22, freq: 783.99, dur: 0.34, pan: 0.25 },
      { at: 0.34, freq: 1046.5, dur: 0.85, pan: 0 },
    ];
    for (const n of seq) {
      this.scheduleBrassBellNote(ctx, now + n.at, n.freq, n.dur, 0.2, n.pan);
    }
  }

  /**
   * Continuously modulates the physical metallic bingo cage tumbling & rattling sound bed.
   * intensity: 0 (silent) -> 1 (full spin). Smoothly ramps down via setTargetAtTime.
   */
  public setCageSpinIntensity(intensity: number): void {
    const clamped = clamp(Number.isFinite(intensity) ? intensity : 0, 0, 1);
    this.currentCageIntensity = clamped;

    if (!this.sfxEnabled) {
      this.applyCageIntensity(0);
      return;
    }

    if (clamped <= 0.001 && !this.cageNodes) {
      return;
    }

    this.applyCageIntensity(clamped);
  }

  /**
   * Synthesizes an organic billiard/acrylic ball-on-ball & wire clack with randomized pitch
   * variance and stereo placement. Rate-limited (~35ms) to avoid harsh clipping during heavy tumbling.
   */
  public playBallClack(strength = 0.7): void {
    if (!this.sfxEnabled || this.volume <= 0.001) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastClackTimeMs < MIN_CLACK_GAP_MS) {
      return;
    }
    this.lastClackTimeMs = nowMs;

    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus || !this.whiteNoiseBuffer) return;

    const s = clamp(Number.isFinite(strength) ? strength : 0.7, 0.08, 1);
    const now = ctx.currentTime;

    // Slight random stereo placement inside the globe
    const panner = this.createPanner(ctx, (Math.random() - 0.5) * 0.65);
    panner.connect(this.sfxBus);

    // Randomized resonant base frequency so consecutive clacks never sound robotic
    const baseFreq = 2150 + Math.random() * 880;
    const bodyDuration = 0.024 + Math.random() * 0.014;

    // 1. Primary acrylic/phenolic ball body transient
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(baseFreq, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(baseFreq * 0.64, now + bodyDuration);

    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(0.28 * s, now + 0.0015);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + bodyDuration);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(panner);
    bodyOsc.start(now);
    bodyOsc.stop(now + bodyDuration + 0.005);

    // 2. High inharmonic resonant ping (hard ball shell + brass wire)
    const pingOsc = ctx.createOscillator();
    const pingGain = ctx.createGain();
    const pingFreq = baseFreq * (1.46 + Math.random() * 0.18);
    const pingDuration = 0.018 + Math.random() * 0.01;

    pingOsc.type = 'sine';
    pingOsc.frequency.setValueAtTime(pingFreq, now);
    pingOsc.frequency.exponentialRampToValueAtTime(pingFreq * 0.88, now + pingDuration);

    pingGain.gain.setValueAtTime(0.0001, now);
    pingGain.gain.linearRampToValueAtTime(0.16 * s, now + 0.001);
    pingGain.gain.exponentialRampToValueAtTime(0.0001, now + pingDuration);

    pingOsc.connect(pingGain);
    pingGain.connect(panner);
    pingOsc.start(now);
    pingOsc.stop(now + pingDuration + 0.005);

    // 3. Crisp micro surface-contact noise snap
    const snapSrc = ctx.createBufferSource();
    snapSrc.buffer = this.whiteNoiseBuffer;
    const snapFilter = ctx.createBiquadFilter();
    snapFilter.type = 'bandpass';
    snapFilter.frequency.setValueAtTime(3400 + Math.random() * 1800, now);
    snapFilter.Q.setValueAtTime(2.6, now);

    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.0001, now);
    snapGain.gain.linearRampToValueAtTime(0.22 * s, now + 0.001);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.012);

    snapSrc.connect(snapFilter);
    snapFilter.connect(snapGain);
    snapGain.connect(panner);
    const offset = Math.random() * Math.max(0.05, this.whiteNoiseBuffer.duration - 0.05);
    snapSrc.start(now, offset, 0.016);
  }

  /**
   * Metallic chute slide followed by a satisfying low-mid thud and tray double-bounce.
   */
  public playChuteDrop(): void {
    if (!this.sfxEnabled || this.volume <= 0.001) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus || !this.whiteNoiseBuffer) return;

    const now = ctx.currentTime;

    // Part A: Metallic chute slide sweep (0..185ms)
    const slideNoise = ctx.createBufferSource();
    slideNoise.buffer = this.whiteNoiseBuffer;

    const slideFilter = ctx.createBiquadFilter();
    slideFilter.type = 'bandpass';
    slideFilter.frequency.setValueAtTime(2900, now);
    slideFilter.frequency.exponentialRampToValueAtTime(1150, now + 0.185);
    slideFilter.Q.setValueAtTime(4.8, now);

    const slideGain = ctx.createGain();
    slideGain.gain.setValueAtTime(0.0001, now);
    slideGain.gain.linearRampToValueAtTime(0.18, now + 0.025);
    slideGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.195);

    slideNoise.connect(slideFilter);
    slideFilter.connect(slideGain);
    slideGain.connect(this.sfxBus);
    slideNoise.start(now, 0, 0.21);

    // Subtle metallic guide-rail ring during slide
    const railOsc = ctx.createOscillator();
    const railGain = ctx.createGain();
    railOsc.type = 'sine';
    railOsc.frequency.setValueAtTime(1680, now);
    railOsc.frequency.exponentialRampToValueAtTime(1240, now + 0.17);

    railGain.gain.setValueAtTime(0.0001, now);
    railGain.gain.linearRampToValueAtTime(0.045, now + 0.02);
    railGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    railOsc.connect(railGain);
    railGain.connect(this.sfxBus);
    railOsc.start(now);
    railOsc.stop(now + 0.19);

    // Part B: Main thud + crisp acrylic click at t = 0.175s, plus secondary bounce at t = 0.265s
    this.scheduleTrayBounce(ctx, now + 0.175, 1.0, 1.0);
    this.scheduleTrayBounce(ctx, now + 0.265, 0.44, 1.14);
  }

  /**
   * Bright, broadcast-TV harmonic chime chord with musical key variation per B-I-N-G-O letter.
   */
  public playRevealChime(letter: BingoLetter): void {
    if (!this.sfxEnabled || this.volume <= 0.001) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus) return;

    const now = ctx.currentTime;
    const chord = LETTER_CHIME_CHORDS[letter] ?? LETTER_CHIME_CHORDS.B;

    chord.forEach((freq, idx) => {
      const start = now + idx * 0.024;
      const decay = 0.85 + idx * 0.08;
      const pan = -0.35 + (idx / Math.max(1, chord.length - 1)) * 0.7;
      const panner = this.createPanner(ctx, pan);
      panner.connect(this.sfxBus!);

      // Warm bell fundamental
      const fundOsc = ctx.createOscillator();
      const fundGain = ctx.createGain();
      fundOsc.type = 'sine';
      fundOsc.frequency.setValueAtTime(freq, start);

      const amp = 0.145 * (1 - idx * 0.08);
      fundGain.gain.setValueAtTime(0.0001, start);
      fundGain.gain.linearRampToValueAtTime(amp, start + 0.007);
      fundGain.gain.exponentialRampToValueAtTime(0.0001, start + decay);

      fundOsc.connect(fundGain);
      fundGain.connect(panner);
      fundOsc.start(start);
      fundOsc.stop(start + decay + 0.02);

      // Broadcast bell shimmer (2x octave overtone)
      const overOsc = ctx.createOscillator();
      const overGain = ctx.createGain();
      overOsc.type = 'triangle';
      overOsc.frequency.setValueAtTime(freq * 2, start);

      overGain.gain.setValueAtTime(0.0001, start);
      overGain.gain.linearRampToValueAtTime(amp * 0.28, start + 0.005);
      overGain.gain.exponentialRampToValueAtTime(0.0001, start + decay * 0.42);

      overOsc.connect(overGain);
      overGain.connect(panner);
      overOsc.start(start);
      overOsc.stop(start + decay * 0.45);
    });
  }

  /**
   * Rich celebratory brass/bell arpeggio fanfare layered with a shimmering synthesized applause burst.
   */
  public playBingoFanfare(): void {
    if (!this.sfxEnabled || this.volume <= 0.001) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus) return;

    const now = ctx.currentTime;

    // 1. Celebratory ascending brass + bell pickup: C5 -> E5 -> G5 -> C6
    const pickupNotes: readonly { freq: number; time: number; dur: number; gain: number }[] = [
      { freq: 523.25, time: 0.0, dur: 0.16, gain: 0.2 },
      { freq: 659.25, time: 0.11, dur: 0.16, gain: 0.21 },
      { freq: 783.99, time: 0.22, dur: 0.18, gain: 0.23 },
      { freq: 1046.5, time: 0.34, dur: 0.95, gain: 0.26 },
    ];

    for (const note of pickupNotes) {
      this.scheduleBrassBellNote(ctx, now + note.time, note.freq, note.dur, note.gain, 0);
    }

    // 2. Triumphant sustained C-major studio chord swell at t = 0.34s
    const finalChord: readonly { freq: number; pan: number; gain: number }[] = [
      { freq: 261.63, pan: -0.2, gain: 0.14 }, // C4 bass foundation
      { freq: 523.25, pan: -0.45, gain: 0.16 }, // C5
      { freq: 659.25, pan: -0.15, gain: 0.16 }, // E5
      { freq: 783.99, pan: 0.2, gain: 0.17 }, // G5
      { freq: 1046.5, pan: 0.45, gain: 0.18 }, // C6
      { freq: 1318.51, pan: 0.3, gain: 0.11 }, // E6 sparkle
    ];

    for (const voice of finalChord) {
      this.scheduleBrassBellNote(ctx, now + 0.34, voice.freq, 1.65, voice.gain, voice.pan);
    }

    // 3. High celebratory glockenspiel sparkle arpeggio
    const sparkles = [1046.5, 1318.51, 1567.98, 2093.0, 2637.02];
    sparkles.forEach((freq, i) => {
      const start = now + 0.42 + i * 0.065;
      const panner = this.createPanner(ctx, -0.5 + i * 0.25);
      panner.connect(this.sfxBus!);

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);

      osc.connect(gain);
      gain.connect(panner);
      osc.start(start);
      osc.stop(start + 0.68);
    });

    // 4. Shimmering studio audience applause burst
    this.scheduleApplauseBurst(ctx, now + 0.22, 2.55);
  }

  /**
   * Subtle tactile UI click.
   */
  public playClick(): void {
    if (!this.sfxEnabled || this.volume <= 0.001) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus || !this.whiteNoiseBuffer) return;

    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1050, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.018);

    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.linearRampToValueAtTime(0.11, now + 0.0015);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);

    osc.connect(oscGain);
    oscGain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.025);

    const noise = ctx.createBufferSource();
    noise.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2800, now);
    filter.Q.setValueAtTime(2.0, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(0.07, now + 0.001);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.008);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxBus);
    noise.start(now, 0, 0.01);
  }

  /**
   * Crisp soft studio tick for the final 3 seconds of auto-mode countdown.
   */
  public playCountdownTick(): void {
    if (!this.sfxEnabled || this.volume <= 0.001) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus) return;

    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.028);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);

    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.042);

    // Subtle harmonic tick click
    const hiOsc = ctx.createOscillator();
    const hiGain = ctx.createGain();
    hiOsc.type = 'triangle';
    hiOsc.frequency.setValueAtTime(2640, now);

    hiGain.gain.setValueAtTime(0.0001, now);
    hiGain.gain.linearRampToValueAtTime(0.06, now + 0.001);
    hiGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);

    hiOsc.connect(hiGain);
    hiGain.connect(this.sfxBus);
    hiOsc.start(now);
    hiOsc.stop(now + 0.02);
  }

  // ---------------------------------------------------------------------------
  // Internal synthesis helpers
  // ---------------------------------------------------------------------------

  private attachRouteChangeListeners(): void {
    if (this.routeListenersAttached || typeof window === 'undefined') return;
    this.routeListenersAttached = true;

    const scheduleRebuild = () => {
      if (!this.ctx) return;
      if (this.rebuildTimer !== null) {
        clearTimeout(this.rebuildTimer);
      }
      this.rebuildTimer = setTimeout(() => {
        this.rebuildTimer = null;
        void this.rebuildContext('route-change');
      }, 350);
    };

    try {
      navigator.mediaDevices?.addEventListener('devicechange', scheduleRebuild);
    } catch {
      // Ignore if mediaDevices is unavailable
    }

    window.addEventListener('bingo-audio-route-changed', scheduleRebuild);
  }

  private async resumeIfNeeded(ctx: AudioContext): Promise<void> {
    const state = ctx.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      try {
        await ctx.resume();
      } catch {
        // Ignore autoplay restriction until user gesture
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx && this.ctx.state !== 'closed') return this.ctx;
    if (typeof window === 'undefined') return null;

    const AudioCtx = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      const sfxBus = ctx.createGain();
      const voiceBus = ctx.createGain();
      const bgmBus = ctx.createGain();
      const bgmDuckGain = ctx.createGain();
      const limiter = ctx.createDynamicsCompressor();

      limiter.threshold.setValueAtTime(-10, ctx.currentTime);
      limiter.knee.setValueAtTime(12, ctx.currentTime);
      limiter.ratio.setValueAtTime(4, ctx.currentTime);
      limiter.attack.setValueAtTime(0.003, ctx.currentTime);
      limiter.release.setValueAtTime(0.15, ctx.currentTime);

      const sfxLevel = this.sfxEnabled ? this.volume * (this.sfxDucked ? 0.38 : 1) : 0;
      const bgmLevel = this.bgmEnabled ? this.volume * this.bgmVolume * 0.28 : 0;
      sfxBus.gain.setValueAtTime(sfxLevel, ctx.currentTime);
      voiceBus.gain.setValueAtTime(this.volume, ctx.currentTime);
      bgmBus.gain.setValueAtTime(bgmLevel, ctx.currentTime);
      bgmDuckGain.gain.setValueAtTime(this.bgmDuckCount > 0 ? 0.2 : 1.0, ctx.currentTime);

      sfxBus.connect(limiter);
      voiceBus.connect(limiter);
      bgmBus.connect(bgmDuckGain);
      bgmDuckGain.connect(limiter);
      limiter.connect(ctx.destination);

      ctx.onstatechange = () => {
        const currentState = ctx.state as string;
        if (currentState === 'interrupted' || currentState === 'suspended') {
          void this.resumeIfNeeded(ctx);
        } else if (currentState === 'running' && this.hdmiKeepAlive) {
          this.ensureKeepAlive();
        }
      };

      this.ctx = ctx;
      this.sfxBus = sfxBus;
      this.voiceBus = voiceBus;
      this.bgmBus = bgmBus;
      this.bgmDuckGain = bgmDuckGain;
      this.limiter = limiter;
      this.whiteNoiseBuffer = this.createWhiteNoiseBuffer(ctx, 2.0);
      this.pinkNoiseBuffer = this.createPinkNoiseBuffer(ctx, 2.5);
      return ctx;
    } catch {
      return null;
    }
  }

  private getReadyContext(): AudioContext | null {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    const state = ctx.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      void this.resumeIfNeeded(ctx);
    }
    if (this.hdmiKeepAlive && ctx.state === 'running') {
      this.ensureKeepAlive();
    }
    return ctx;
  }

  private updateMasterGain(): void {
    if (!this.ctx || this.ctx.state === 'closed') return;
    if (this.sfxBus) {
      const targetSfx = this.sfxEnabled ? this.volume * (this.sfxDucked ? 0.38 : 1) : 0;
      this.sfxBus.gain.setTargetAtTime(targetSfx, this.ctx.currentTime, 0.04);
    }
    if (this.voiceBus) {
      this.voiceBus.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
    if (this.bgmBus) {
      const targetBgm = this.bgmEnabled ? this.volume * this.bgmVolume * 0.28 : 0;
      this.bgmBus.gain.setTargetAtTime(targetBgm, this.ctx.currentTime, 0.08);
    }
  }

  private startBgmLoop(): void {
    if (this.bgmTimer !== null || typeof window === 'undefined') return;
    this.scheduleNextBgmChord();
    this.bgmTimer = setInterval(() => {
      if (this.bgmEnabled) {
        this.scheduleNextBgmChord();
      }
    }, 3200);
  }

  private stopBgmLoop(): void {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private scheduleNextBgmChord(): void {
    if (!this.bgmEnabled || this.volume <= 0.001) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.bgmBus || ctx.state !== 'running') return;

    const chords: readonly (readonly number[])[] = [
      [130.81, 261.63, 329.63, 392.0, 493.88], // Cmaj7
      [110.0, 220.0, 261.63, 329.63, 392.0],  // Am7
      [87.31, 220.0, 261.63, 349.23, 440.0],  // Fmaj7
      [98.0, 246.94, 293.66, 349.23, 440.0],  // G13
    ];
    const chord = chords[this.bgmStep % chords.length];
    this.bgmStep += 1;

    const now = ctx.currentTime;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(920, now);
    lp.connect(this.bgmBus);

    for (let i = 0; i < chord.length; i += 1) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(chord[i], now);

      const g = ctx.createGain();
      const peak = i === 0 ? 0.24 : 0.11;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.55);
      g.gain.setValueAtTime(peak * 0.82, now + 2.2);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 3.45);

      osc.connect(g);
      g.connect(lp);
      osc.start(now + i * 0.045);
      osc.stop(now + 3.5);
    }
  }

  private ensureKeepAlive(): void {
    if (!this.hdmiKeepAlive || this.keepAliveSource || !this.ctx || !this.whiteNoiseBuffer) return;
    if (this.ctx.state === 'closed') return;

    try {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      src.loop = true;

      // Low-pass sub-audible dither (~-75 dB) keeps HDMI LPCM clock active without audible hiss
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(120, ctx.currentTime);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.00018, ctx.currentTime);

      src.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
      src.start(0);

      this.keepAliveSource = src;
      this.keepAliveGain = gain;
    } catch {
      // Ignore keep-alive setup error
    }
  }

  private stopKeepAlive(): void {
    if (this.keepAliveSource) {
      try {
        this.keepAliveSource.stop();
      } catch {
        // Ignore
      }
      try {
        this.keepAliveSource.disconnect();
      } catch {
        // Ignore
      }
      this.keepAliveSource = null;
    }
    if (this.keepAliveGain) {
      try {
        this.keepAliveGain.disconnect();
      } catch {
        // Ignore
      }
      this.keepAliveGain = null;
    }
  }

  private stopCageNodes(): void {
    if (!this.cageNodes) return;
    const nodes = this.cageNodes;
    this.cageNodes = null;
    try { nodes.rattleNoise.stop(); } catch {}
    try { nodes.rattleLfo.stop(); } catch {}
    try { nodes.ringNoise.stop(); } catch {}
    try { nodes.rumbleOscA.stop(); } catch {}
    try { nodes.rumbleOscB.stop(); } catch {}
    try { nodes.masterGain.disconnect(); } catch {}
  }

  private ensureCageNodes(): CageNodes | null {
    if (this.cageNodes) return this.cageNodes;
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus || !this.whiteNoiseBuffer) return null;

    const now = ctx.currentTime;
    const cageMaster = ctx.createGain();
    cageMaster.gain.setValueAtTime(0, now);
    cageMaster.connect(this.sfxBus);

    // Layer 1: Rhythmic tumbling wire-cage noise bed
    const rattleNoise = ctx.createBufferSource();
    rattleNoise.buffer = this.whiteNoiseBuffer;
    rattleNoise.loop = true;

    const rattleFilter = ctx.createBiquadFilter();
    rattleFilter.type = 'bandpass';
    rattleFilter.frequency.setValueAtTime(1500, now);
    rattleFilter.Q.setValueAtTime(3.0, now);

    const rattleAmp = ctx.createGain();
    rattleAmp.gain.setValueAtTime(0.55, now);

    const rattleLfo = ctx.createOscillator();
    rattleLfo.type = 'triangle';
    rattleLfo.frequency.setValueAtTime(5.5, now);

    const rattleLfoGain = ctx.createGain();
    rattleLfoGain.gain.setValueAtTime(0.42, now);

    rattleLfo.connect(rattleLfoGain);
    rattleLfoGain.connect(rattleAmp.gain);

    rattleNoise.connect(rattleFilter);
    rattleFilter.connect(rattleAmp);
    rattleAmp.connect(cageMaster);

    // Layer 2: High metallic wire resonant shimmer
    const ringNoise = ctx.createBufferSource();
    ringNoise.buffer = this.whiteNoiseBuffer;
    ringNoise.loop = true;

    const ringFilter = ctx.createBiquadFilter();
    ringFilter.type = 'bandpass';
    ringFilter.frequency.setValueAtTime(4100, now);
    ringFilter.Q.setValueAtTime(9.5, now);

    const ringGain = ctx.createGain();
    ringGain.gain.setValueAtTime(0.24, now);

    ringNoise.connect(ringFilter);
    ringFilter.connect(ringGain);
    ringGain.connect(cageMaster);

    // Layer 3: Low mechanical bearing & globe hub rumble
    const rumbleOscA = ctx.createOscillator();
    rumbleOscA.type = 'triangle';
    rumbleOscA.frequency.setValueAtTime(52, now);

    const rumbleOscB = ctx.createOscillator();
    rumbleOscB.type = 'sine';
    rumbleOscB.frequency.setValueAtTime(84, now);

    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.setValueAtTime(175, now);

    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.22, now);

    rumbleOscA.connect(rumbleFilter);
    rumbleOscB.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(cageMaster);

    rattleNoise.start(now);
    rattleLfo.start(now);
    ringNoise.start(now, 0.7);
    rumbleOscA.start(now);
    rumbleOscB.start(now);

    this.cageNodes = {
      masterGain: cageMaster,
      rattleNoise,
      rattleFilter,
      rattleLfo,
      rattleLfoGain,
      ringNoise,
      ringFilter,
      ringGain,
      rumbleOscA,
      rumbleOscB,
      rumbleFilter,
      rumbleGain,
    };

    return this.cageNodes;
  }

  private applyCageIntensity(intensity: number): void {
    const nodes = intensity > 0.001 ? this.ensureCageNodes() : this.cageNodes;
    if (!nodes || !this.ctx) return;

    const now = this.ctx.currentTime;
    const smoothTime = intensity > 0.01 ? 0.045 : 0.13;

    // Nonlinear loudness curve feels much more natural during spin-up & coast-down
    const targetGain = intensity <= 0.001 ? 0 : Math.pow(intensity, 1.25) * 0.26;
    nodes.masterGain.gain.setTargetAtTime(targetGain, now, smoothTime);

    // Scale pitch, filter brightness, and tumbling modulation rate with spin speed
    nodes.rattleFilter.frequency.setTargetAtTime(1350 + intensity * 1350, now, 0.06);
    nodes.rattleLfo.frequency.setTargetAtTime(4.2 + intensity * 9.8, now, 0.06);
    nodes.ringFilter.frequency.setTargetAtTime(3800 + intensity * 1100, now, 0.06);
    nodes.rumbleOscA.frequency.setTargetAtTime(46 + intensity * 26, now, 0.06);
    nodes.rumbleOscB.frequency.setTargetAtTime(76 + intensity * 38, now, 0.06);
  }

  private scheduleTrayBounce(
    ctx: AudioContext,
    startTime: number,
    amplitude: number,
    pitchScale: number
  ): void {
    if (!this.sfxBus) return;

    // Low-mid physical thud
    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thudOsc.type = 'sine';
    thudOsc.frequency.setValueAtTime(215 * pitchScale, startTime);
    thudOsc.frequency.exponentialRampToValueAtTime(74 * pitchScale, startTime + 0.075);

    thudGain.gain.setValueAtTime(0.0001, startTime);
    thudGain.gain.linearRampToValueAtTime(0.32 * amplitude, startTime + 0.004);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.09);

    thudOsc.connect(thudGain);
    thudGain.connect(this.sfxBus);
    thudOsc.start(startTime);
    thudOsc.stop(startTime + 0.1);

    // Crisp acrylic/metal rim click
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(1920 * pitchScale, startTime);
    clickOsc.frequency.exponentialRampToValueAtTime(1280 * pitchScale, startTime + 0.024);

    clickGain.gain.setValueAtTime(0.0001, startTime);
    clickGain.gain.linearRampToValueAtTime(0.18 * amplitude, startTime + 0.0015);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.028);

    clickOsc.connect(clickGain);
    clickGain.connect(this.sfxBus);
    clickOsc.start(startTime);
    clickOsc.stop(startTime + 0.032);
  }

  private scheduleBrassBellNote(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    duration: number,
    peakGain: number,
    pan: number
  ): void {
    if (!this.sfxBus) return;

    const panner = this.createPanner(ctx, pan);
    panner.connect(this.sfxBus);

    // Warm filtered sawtooth for studio brass punch
    const brassOsc = ctx.createOscillator();
    brassOsc.type = 'sawtooth';
    brassOsc.frequency.setValueAtTime(freq, startTime);

    const brassFilter = ctx.createBiquadFilter();
    brassFilter.type = 'lowpass';
    brassFilter.frequency.setValueAtTime(freq * 1.4, startTime);
    brassFilter.frequency.exponentialRampToValueAtTime(Math.min(7200, freq * 5.2), startTime + 0.045);
    brassFilter.frequency.exponentialRampToValueAtTime(freq * 2.1, startTime + duration);

    const brassGain = ctx.createGain();
    brassGain.gain.setValueAtTime(0.0001, startTime);
    brassGain.gain.linearRampToValueAtTime(peakGain * 0.65, startTime + 0.018);
    brassGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    brassOsc.connect(brassFilter);
    brassFilter.connect(brassGain);
    brassGain.connect(panner);
    brassOsc.start(startTime);
    brassOsc.stop(startTime + duration + 0.03);

    // Clean triangle bell reinforcement
    const bellOsc = ctx.createOscillator();
    bellOsc.type = 'triangle';
    bellOsc.frequency.setValueAtTime(freq * 2, startTime);

    const bellGain = ctx.createGain();
    bellGain.gain.setValueAtTime(0.0001, startTime);
    bellGain.gain.linearRampToValueAtTime(peakGain * 0.32, startTime + 0.008);
    bellGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.65);

    bellOsc.connect(bellGain);
    bellGain.connect(panner);
    bellOsc.start(startTime);
    bellOsc.stop(startTime + duration * 0.7);
  }

  private scheduleApplauseBurst(ctx: AudioContext, startTime: number, duration: number): void {
    if (!this.sfxBus || !this.pinkNoiseBuffer) return;

    const bands: readonly { freq: number; q: number; pan: number; modHz: number; gain: number }[] = [
      { freq: 950, q: 1.1, pan: -0.55, modHz: 13.5, gain: 0.14 },
      { freq: 1550, q: 1.3, pan: -0.18, modHz: 16.2, gain: 0.15 },
      { freq: 2350, q: 1.4, pan: 0.22, modHz: 19.4, gain: 0.13 },
      { freq: 3400, q: 1.6, pan: 0.55, modHz: 14.8, gain: 0.09 },
    ];

    for (let i = 0; i < bands.length; i++) {
      const band = bands[i];
      const src = ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(band.freq, startTime);
      filter.Q.setValueAtTime(band.q, startTime);

      // Subtle rapid amplitude shimmer creates realistic hand-clap texture
      const modGain = ctx.createGain();
      modGain.gain.setValueAtTime(0.7, startTime);
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(band.modHz, startTime);
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.setValueAtTime(0.28, startTime);
      lfo.connect(lfoDepth);
      lfoDepth.connect(modGain.gain);

      const envGain = ctx.createGain();
      envGain.gain.setValueAtTime(0.0001, startTime);
      envGain.gain.linearRampToValueAtTime(band.gain, startTime + 0.22 + i * 0.03);
      envGain.gain.setValueAtTime(band.gain * 0.9, startTime + duration * 0.52);
      envGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      const panner = this.createPanner(ctx, band.pan);

      src.connect(filter);
      filter.connect(modGain);
      modGain.connect(envGain);
      envGain.connect(panner);
      panner.connect(this.sfxBus);

      src.start(startTime, i * 0.45, duration + 0.05);
      lfo.start(startTime);
      lfo.stop(startTime + duration + 0.05);
    }
  }

  private createPanner(ctx: AudioContext, pan: number): AudioNode {
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(clamp(pan, -1, 1), ctx.currentTime);
      return panner;
    }
    // Fallback transparent node for older environments without StereoPannerNode
    return ctx.createGain();
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Paul Kellet's pink noise filter approximation
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }
}
