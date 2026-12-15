import type {
  AnnouncementKey,
  AudioController,
  AudioDiagnostics,
  BingoLetter,
  SoundboardEffect,
  VoiceId,
} from '../types';
import { SoundSynthesizer } from './SoundSynthesizer';
import { VoiceNarrator } from './VoiceNarrator';

export class AudioEngine implements AudioController {
  private readonly synth: SoundSynthesizer;
  private readonly narrator: VoiceNarrator;
  private currentOutputDeviceName = 'Padrão do Sistema';

  constructor(
    synth: SoundSynthesizer = new SoundSynthesizer(),
    narrator?: VoiceNarrator
  ) {
    this.synth = synth;
    this.narrator = narrator ?? new VoiceNarrator(this.synth);
  }

  public unlock(): void {
    this.synth.unlock();
    this.narrator.unlock();
  }

  public setSfxEnabled(enabled: boolean): void {
    this.synth.setSfxEnabled(enabled);
  }

  public setNarratorEnabled(enabled: boolean): void {
    this.narrator.setNarratorEnabled(enabled);
  }

  public setVolume(volume: number): void {
    this.synth.setVolume(volume);
    this.narrator.setVolume(volume);
  }

  public setVoice(voice: VoiceId): void {
    this.narrator.setVoice(voice);
  }

  public setBgmEnabled(enabled: boolean): void {
    this.synth.setBgmEnabled(enabled);
  }

  public setBgmVolume(volume: number): void {
    this.synth.setBgmVolume(volume);
  }

  public setHdmiKeepAlive(enabled: boolean): void {
    this.synth.setHdmiKeepAlive(enabled);
  }

  public setOutputDeviceName(name: string): void {
    if (name.trim()) {
      this.currentOutputDeviceName = name.trim();
    }
  }

  public async rebuildAudioContext(reason = 'manual'): Promise<void> {
    this.narrator.stopSpeech();
    await this.synth.rebuildContext(reason);
  }

  public getDiagnostics(): AudioDiagnostics {
    const s = this.synth.getDiagnosticsState();
    return {
      contextState: s.contextState,
      sampleRate: s.sampleRate,
      hdmiKeepAlive: s.hdmiKeepAlive,
      lastEngine: this.narrator.getLastEngine(),
      outputDeviceName: this.currentOutputDeviceName,
    };
  }

  public async runAudioDiagnosticTest(): Promise<{
    ok: boolean;
    engine: string;
    sampleRate: number;
    contextState: string;
    error?: string;
  }> {
    this.synth.unlock();
    const res = await this.narrator.speakDiagnosticTest();
    const s = this.synth.getDiagnosticsState();
    return {
      ok: res.ok,
      engine: res.engine,
      sampleRate: s.sampleRate,
      contextState: s.contextState,
      error: res.error,
    };
  }

  public requestNativeAudioDevices(): boolean {
    const native = typeof window !== 'undefined'
      ? window.webkit?.messageHandlers?.bingoNative
      : undefined;
    if (!native) return false;
    native.postMessage({ action: 'getAudioDevices' });
    return true;
  }

  public setNativeAudioOutput(deviceId: number): boolean {
    const native = typeof window !== 'undefined'
      ? window.webkit?.messageHandlers?.bingoNative
      : undefined;
    if (!native) return false;
    native.postMessage({ action: 'setAudioOutput', deviceId });
    return true;
  }

  public async speakBall(number: number): Promise<void> {
    this.synth.setBgmDucked(true);
    try {
      await this.narrator.speakBall(number);
    } finally {
      this.synth.setBgmDucked(false);
    }
  }

  public async speakBallCallout(number: number, fallbackText?: string): Promise<void> {
    this.synth.setBgmDucked(true);
    try {
      await this.narrator.speakBallCallout(number, fallbackText);
    } finally {
      this.synth.setBgmDucked(false);
    }
  }

  public async speakAnnouncement(key: AnnouncementKey): Promise<void> {
    this.synth.setBgmDucked(true);
    try {
      await this.narrator.speakAnnouncement(key);
    } finally {
      this.synth.setBgmDucked(false);
    }
  }

  public async speakText(text: string): Promise<void> {
    this.synth.setBgmDucked(true);
    try {
      await this.narrator.speakText(text);
    } finally {
      this.synth.setBgmDucked(false);
    }
  }

  public stopSpeech(): void {
    this.narrator.stopSpeech();
  }

  public isSpeaking(): boolean {
    return this.narrator.isSpeaking();
  }

  public setCageSpinIntensity(intensity: number): void {
    this.synth.setCageSpinIntensity(intensity);
  }

  public playBallClack(strength?: number): void {
    this.synth.playBallClack(strength);
  }

  public playChuteDrop(): void {
    this.synth.playChuteDrop();
  }

  public playRevealChime(letter: BingoLetter): void {
    this.synth.playRevealChime(letter);
  }

  public playBingoFanfare(): void {
    this.duckBgmTemporarily(3200);
    this.synth.playBingoFanfare();
  }

  public playSoundboard(effect: SoundboardEffect): void {
    if (effect === 'drumroll') {
      this.duckBgmTemporarily(2300);
    } else if (effect === 'stinger' || effect === 'applause') {
      this.duckBgmTemporarily(1800);
    }
    this.synth.playSoundboard(effect);
  }

  private duckBgmTemporarily(ms: number): void {
    this.synth.setBgmDucked(true);
    setTimeout(() => {
      this.synth.setBgmDucked(false);
    }, ms);
  }

  public playClick(): void {
    this.synth.playClick();
  }

  public playCountdownTick(): void {
    this.synth.playCountdownTick();
  }
}
