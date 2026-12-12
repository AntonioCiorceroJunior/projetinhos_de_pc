import type {
  AnnouncementKey,
  AudioController,
  BingoLetter,
  VoiceId,
} from '../types';
import { SoundSynthesizer } from './SoundSynthesizer';
import { VoiceNarrator } from './VoiceNarrator';

export class AudioEngine implements AudioController {
  private readonly synth: SoundSynthesizer;
  private readonly narrator: VoiceNarrator;

  constructor(
    synth: SoundSynthesizer = new SoundSynthesizer(),
    narrator: VoiceNarrator = new VoiceNarrator()
  ) {
    this.synth = synth;
    this.narrator = narrator;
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

  public speakBall(number: number): Promise<void> {
    return this.narrator.speakBall(number);
  }

  public speakBallCallout(number: number, fallbackText?: string): Promise<void> {
    return this.narrator.speakBallCallout(number, fallbackText);
  }

  public speakAnnouncement(key: AnnouncementKey): Promise<void> {
    return this.narrator.speakAnnouncement(key);
  }

  public speakText(text: string): Promise<void> {
    return this.narrator.speakText(text);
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
    this.synth.playBingoFanfare();
  }

  public playClick(): void {
    this.synth.playClick();
  }

  public playCountdownTick(): void {
    this.synth.playCountdownTick();
  }
}
