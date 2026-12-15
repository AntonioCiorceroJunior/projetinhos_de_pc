import {
  LETTER_SPEECH_PT,
  numberToLetter,
  type AnnouncementKey,
  type VoiceId,
} from '../types';
import type { SoundSynthesizer } from './SoundSynthesizer';

const ANNOUNCEMENT_TEXTS_PT: Record<AnnouncementKey, string> = {
  bingo: 'Bingo! Atenção, temos um possível ganhador! Vamos conferir a cartela!',
  pedra_maior: 'Atenção! Vai começar a disputa da Pedra Maior!',
  pedra_winner: 'Atenção! Temos o grande vencedor da Pedra Maior! Parabéns!',
  game_over: 'Atenção! Todas as setenta e cinco pedras foram sorteadas. Fim de jogo!',
  welcome: 'Bem-vindos ao Bingo! Preparem suas cartelas, o sorteio vai começar!',
  prize_not_won: 'Esta cartela ainda não completou o prêmio. O sorteio continua!',
  prize_won_unico: 'Cartela conferida e validada! Temos o grande ganhador da rodada!',
  prize_won_01: 'Primeiro prêmio conferido e validado! Parabéns ao ganhador!',
  prize_won_02: 'Segundo prêmio conferido e validado! Parabéns ao ganhador!',
  prize_won_03: 'Terceiro prêmio conferido e validado! Parabéns ao ganhador!',
  prize_won_04: 'Quarto prêmio conferido e validado! Parabéns ao ganhador!',
  prize_won_05: 'Quinto prêmio conferido e validado! Parabéns ao ganhador!',
  prize_won_06: 'Sexto prêmio conferido e validado! Parabéns ao ganhador!',
  prize_won_07: 'Sétimo prêmio conferido e validado! Parabéns ao ganhador!',
  prize_won_08: 'Oitavo prêmio conferido e validado! Parabéns ao ganhador!',
  prize_won_09: 'Nono prêmio conferido e validado! Parabéns ao ganhador!',
  prize_won_10: 'Décimo prêmio conferido e validado! Parabéns ao ganhador!',
  opening_classico: 'Senhoras e senhores, sejam muito bem-vindos ao grande Bingo! Preparem suas cartelas!',
  opening_aniversario: 'Atenção convidados! Vai começar o Bingo especial de Aniversário!',
  opening_festa_junina: 'Alô arraiá! Prepara a cartela que vai começar o grande Bingo da Festa Junina!',
  opening_natal: 'Feliz Natal a todos! Preparem suas cartelas que o Bingo de Natal vai começar!',
  opening_corporativo: 'Sejam bem-vindos ao nosso Bingo de Confraternização!',
  opening_cha_bebe: 'Que alegria celebrar esse momento especial! O Bingo do Chá de Bebê vai começar!',
  opening_beneficente: 'Muito obrigado pela presença de cada um! Vamos começar o Bingo Beneficente!',
};

const UNITS_PT: readonly string[] = [
  '',
  'um',
  'dois',
  'três',
  'quatro',
  'cinco',
  'seis',
  'sete',
  'oito',
  'nove',
];

const TEENS_PT: readonly string[] = [
  'dez',
  'onze',
  'doze',
  'treze',
  'quatorze',
  'quinze',
  'dezesseis',
  'dezessete',
  'dezoito',
  'dezenove',
];

const TENS_PT: Record<number, string> = {
  20: 'vinte',
  30: 'trinta',
  40: 'quarenta',
  50: 'cinquenta',
  60: 'sessenta',
  70: 'setenta',
};

export type VoicePlaybackEngine =
  | 'webaudio-mp3'
  | 'webaudio-piper'
  | 'html-audio'
  | 'system-say'
  | 'web-speech'
  | 'none';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function numeroParaExtensoPt(num: number): string {
  const n = Math.trunc(num);
  if (n < 1 || n > 75) return String(num);
  if (n < 10) return UNITS_PT[n];
  if (n < 20) return TEENS_PT[n - 10];
  const tens = Math.floor(n / 10) * 10;
  const unit = n % 10;
  if (unit === 0) return TENS_PT[tens] ?? String(n);
  return `${TENS_PT[tens]} e ${UNITS_PT[unit]}`;
}

function buildBallSpeechText(num: number): string {
  const letter = numberToLetter(num);
  const spokenLetter = LETTER_SPEECH_PT[letter];
  return `${spokenLetter}... ${numeroParaExtensoPt(num)}!`;
}

function padBallNumber(num: number): string {
  return String(Math.trunc(num)).padStart(2, '0');
}

export class VoiceNarrator {
  private readonly synth?: SoundSynthesizer;
  private narratorEnabled = true;
  private volume = 0.85;
  private voiceId: VoiceId = 'pt-BR-AntonioNeural';

  private decodedBufferCache = new Map<string, AudioBuffer>();
  private htmlAudioCache = new Map<string, HTMLAudioElement>();
  private activeSourceNode: AudioBufferSourceNode | null = null;
  private activeAudio: HTMLAudioElement | null = null;
  private activeAbortController: AbortController | null = null;
  private activeBackendSay = false;
  private activeCleanup: (() => void) | null = null;
  private speaking = false;
  private speechToken = 0;
  private lastSuccessEngine: VoicePlaybackEngine = 'none';

  constructor(synth?: SoundSynthesizer) {
    this.synth = synth;
    this.synth?.onContextRebuilt(() => {
      // Decoded AudioBuffers are tied to the old AudioContext sample rate
      this.decodedBufferCache.clear();
      this.htmlAudioCache.clear();
    });
  }

  public getLastEngine(): VoicePlaybackEngine {
    return this.lastSuccessEngine;
  }

  public unlock(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // Ignore
      }
    }
    if (this.voiceId !== 'system') {
      this.preloadAnnouncements(this.voiceId);
    }
  }

  public setNarratorEnabled(enabled: boolean): void {
    this.narratorEnabled = enabled;
    if (!enabled) {
      this.stopSpeech();
    }
  }

  public setVolume(volume: number): void {
    this.volume = clamp(Number.isFinite(volume) ? volume : 0.85, 0, 1);
    if (this.activeAudio) {
      this.activeAudio.volume = this.volume;
    }
  }

  public setVoice(voice: VoiceId): void {
    if (this.voiceId === voice) return;
    this.voiceId = voice;
    this.decodedBufferCache.clear();
    if (voice !== 'system') {
      this.preloadAnnouncements(voice);
    }
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public stopSpeech(): void {
    this.speechToken += 1;
    this.speaking = false;
    this.synth?.setSfxDucked(false);

    if (this.activeCleanup) {
      const cleanup = this.activeCleanup;
      this.activeCleanup = null;
      cleanup();
    }

    if (this.activeSourceNode) {
      try {
        this.activeSourceNode.onended = null;
        this.activeSourceNode.stop();
        this.activeSourceNode.disconnect();
      } catch {
        // Ignore stop errors
      }
      this.activeSourceNode = null;
    }

    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.currentTime = 0;
      } catch {
        // Ignore audio reset errors
      }
      this.activeAudio = null;
    }

    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
      if (this.activeBackendSay && typeof fetch === 'function') {
        this.activeBackendSay = false;
        void fetch('/api/say/stop', { method: 'POST' }).catch(() => {
          // Ignore backend stop errors
        });
      }
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // Ignore speechSynthesis cancellation errors
      }
    }
  }

  public async speakBall(number: number): Promise<void> {
    if (!this.narratorEnabled || this.volume <= 0.001) {
      return;
    }

    const padded = padBallNumber(number);
    const fallbackText = buildBallSpeechText(number);
    const audioUrl =
      this.voiceId !== 'system'
        ? `/audio/voices/${this.voiceId}/ball_${padded}.mp3`
        : null;

    await this.speakWithFallback(audioUrl, fallbackText, 8500);
  }

  public async speakBallCallout(number: number, fallbackText = ''): Promise<void> {
    if (!this.narratorEnabled || this.volume <= 0.001) {
      return;
    }

    const padded = padBallNumber(number);
    const audioUrl =
      this.voiceId !== 'system'
        ? `/audio/voices/${this.voiceId}/callout_${padded}.mp3`
        : null;

    const cleanFallback = fallbackText.trim();
    if (!audioUrl && !cleanFallback) {
      return;
    }

    await this.speakWithFallback(audioUrl, cleanFallback, 7500);
  }

  public async speakAnnouncement(key: AnnouncementKey): Promise<void> {
    if (!this.narratorEnabled || this.volume <= 0.001) {
      return;
    }

    const fallbackText = ANNOUNCEMENT_TEXTS_PT[key];
    const audioUrl =
      this.voiceId !== 'system'
        ? `/audio/voices/${this.voiceId}/${key}.mp3`
        : null;

    await this.speakWithFallback(audioUrl, fallbackText, 16000);
  }

  public async speakText(text: string): Promise<void> {
    if (!this.narratorEnabled || this.volume <= 0.001) {
      return;
    }

    const cleanText = text.trim();
    if (!cleanText) {
      return;
    }

    const timeoutMs = clamp(4500 + cleanText.length * 110, 7000, 30000);
    await this.speakWithFallback(null, cleanText, timeoutMs);
  }

  /**
   * Forces an audible voice diagnostic test (even if narrator is off or volume is 0)
   * so the operator can verify HDMI / speakers before or during an event.
   */
  public async speakDiagnosticTest(): Promise<{
    ok: boolean;
    engine: VoicePlaybackEngine;
    error?: string;
  }> {
    const prevEnabled = this.narratorEnabled;
    const prevVolume = this.volume;
    const testVolume = Math.max(prevVolume, 0.75);

    this.narratorEnabled = true;
    this.setVolume(testVolume);
    this.synth?.setVolume(testVolume);
    this.synth?.unlock();

    try {
      const audioUrl =
        this.voiceId !== 'system'
          ? `/audio/voices/${this.voiceId}/ball_12.mp3`
          : null;
      const played = await this.speakWithFallback(
        audioUrl,
        'Teste de áudio do Bingo Pro. Bê, doze!',
        8500
      );
      return {
        ok: played,
        engine: this.lastSuccessEngine,
        error: played ? undefined : 'Nenhum motor de voz conseguiu reproduzir o teste.',
      };
    } catch (err) {
      return {
        ok: false,
        engine: this.lastSuccessEngine,
        error: err instanceof Error ? err.message : 'Erro desconhecido no teste de voz',
      };
    } finally {
      this.narratorEnabled = prevEnabled;
      this.setVolume(prevVolume);
      this.synth?.setVolume(prevVolume);
    }
  }

  // ---------------------------------------------------------------------------
  // Playback pipeline & fallbacks
  // ---------------------------------------------------------------------------

  private async speakWithFallback(
    audioUrl: string | null,
    fallbackText: string,
    timeoutMs: number
  ): Promise<boolean> {
    this.stopSpeech();

    const token = ++this.speechToken;
    this.speaking = true;
    this.synth?.setSfxDucked(true);

    try {
      // 1. Primary path: unified Web Audio API (decodeAudioData -> voiceBus)
      // Automatically resamples 24kHz mono MP3 to the active HDMI / speaker sample rate (48kHz / 44.1kHz).
      if (audioUrl) {
        const webAudioPlayed = await this.playUrlViaWebAudio(audioUrl, token, timeoutMs);
        if (token !== this.speechToken) return false;
        if (webAudioPlayed) {
          this.lastSuccessEngine = 'webaudio-mp3';
          return true;
        }

        // 1b. Secondary MP3 attempt via HTMLAudioElement (with fixed failure-on-timeout)
        const htmlPlayed = await this.playMp3HtmlFallback(audioUrl, token, timeoutMs);
        if (token !== this.speechToken) return false;
        if (htmlPlayed) {
          this.lastSuccessEngine = 'html-audio';
          return true;
        }
      }

      if (token !== this.speechToken || !fallbackText) return false;

      // 2. Dynamic neural TTS path: 100% offline Piper TTS routed through unified Web Audio
      if (this.voiceId !== 'system') {
        const piperPlayed = await this.playViaPiper(fallbackText, token, timeoutMs);
        if (token !== this.speechToken) return false;
        if (piperPlayed) {
          this.lastSuccessEngine = 'webaudio-piper';
          return true;
        }
      }

      if (token !== this.speechToken) return false;

      // 3. Fallback 1: backend macOS `say` endpoint (/api/say)
      const apiPlayed = await this.playViaBackendSay(fallbackText, token, timeoutMs);
      if (token !== this.speechToken) return false;
      if (apiPlayed) {
        this.lastSuccessEngine = 'system-say';
        return true;
      }

      if (token !== this.speechToken) return false;

      // 4. Fallback 2: browser Web Speech API (pt-BR)
      const webSpeechPlayed = await this.playViaSpeechSynthesis(fallbackText, token, timeoutMs);
      if (webSpeechPlayed && token === this.speechToken) {
        this.lastSuccessEngine = 'web-speech';
      }
      return webSpeechPlayed;
    } finally {
      if (token === this.speechToken) {
        this.speaking = false;
        this.activeCleanup = null;
        this.synth?.setSfxDucked(false);
      }
    }
  }

  private async getDecodedAudioBuffer(url: string, ctx: AudioContext): Promise<AudioBuffer | null> {
    const cached = this.decodedBufferCache.get(url);
    if (cached && Math.abs(cached.sampleRate - ctx.sampleRate) < 1) {
      // Refresh LRU order
      this.decodedBufferCache.delete(url);
      this.decodedBufferCache.set(url, cached);
      return cached;
    }

    if (typeof fetch !== 'function') return null;

    const controller = new AbortController();
    this.activeAbortController = controller;
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) return null;
      const arrayBuf = await response.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));

      this.decodedBufferCache.set(url, decoded);
      if (this.decodedBufferCache.size > 85) {
        const oldestKey = this.decodedBufferCache.keys().next().value;
        if (oldestKey && oldestKey !== url) {
          this.decodedBufferCache.delete(oldestKey);
        }
      }
      return decoded;
    } catch {
      return null;
    } finally {
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
    }
  }

  private async playAudioBuffer(
    buffer: AudioBuffer,
    ctx: AudioContext,
    voiceBus: GainNode,
    token: number,
    timeoutMs: number
  ): Promise<boolean> {
    if (token !== this.speechToken) return false;

    // Ensure context is running before scheduling voice source
    const state = ctx.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      try {
        await Promise.race([
          ctx.resume(),
          new Promise<void>((r) => setTimeout(r, 450)),
        ]);
      } catch {
        // Check state below
      }
    }
    if ((ctx.state as string) !== 'running' || token !== this.speechToken) {
      return false;
    }

    return new Promise<boolean>((resolve) => {
      let settled = false;
      let timerId: ReturnType<typeof setTimeout> | null = null;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(voiceBus);
      this.activeSourceNode = source;

      const finish = (ok: boolean): void => {
        if (settled) return;
        settled = true;
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
        source.onended = null;
        try {
          source.stop();
        } catch {
          // Ignore if already ended
        }
        try {
          source.disconnect();
        } catch {
          // Ignore
        }
        if (this.activeSourceNode === source) {
          this.activeSourceNode = null;
        }
        if (this.activeCleanup === cancelCleanup) {
          this.activeCleanup = null;
        }
        resolve(ok);
      };

      const cancelCleanup = (): void => finish(false);
      this.activeCleanup = cancelCleanup;

      source.onended = () => finish(true);

      const maxWait = Math.min(timeoutMs, Math.ceil(buffer.duration * 1000) + 1500);
      timerId = setTimeout(() => finish(false), maxWait);

      try {
        source.start(0);
      } catch {
        finish(false);
      }
    });
  }

  private async playUrlViaWebAudio(
    url: string,
    token: number,
    timeoutMs: number
  ): Promise<boolean> {
    if (!this.synth) return false;
    const ctx = this.synth.getAudioContext();
    const voiceBus = this.synth.getVoiceBus();
    if (!ctx || !voiceBus) return false;

    const buffer = await this.getDecodedAudioBuffer(url, ctx);
    if (!buffer || token !== this.speechToken) return false;

    return this.playAudioBuffer(buffer, ctx, voiceBus, token, timeoutMs);
  }

  private getOrCreateHtmlAudio(url: string): HTMLAudioElement {
    let audio = this.htmlAudioCache.get(url);
    if (!audio) {
      audio = new Audio();
      audio.preload = 'auto';
      audio.src = url;
      this.htmlAudioCache.set(url, audio);

      if (this.htmlAudioCache.size > 60) {
        const oldestKey = this.htmlAudioCache.keys().next().value;
        if (oldestKey && oldestKey !== url) {
          this.htmlAudioCache.delete(oldestKey);
        }
      }
    }
    return audio;
  }

  private preloadAnnouncements(voice: Exclude<VoiceId, 'system'>): void {
    const keys: readonly AnnouncementKey[] = ['bingo', 'pedra_maior', 'game_over', 'welcome'];
    const ctx = this.synth?.getAudioContext();
    if (ctx && typeof fetch === 'function') {
      for (const key of keys) {
        const url = `/audio/voices/${voice}/${key}.mp3`;
        if (!this.decodedBufferCache.has(url)) {
          void fetch(url)
            .then((res) => (res.ok ? res.arrayBuffer() : null))
            .then((buf) => (buf ? ctx.decodeAudioData(buf) : null))
            .then((decoded) => {
              if (decoded) this.decodedBufferCache.set(url, decoded);
            })
            .catch(() => {});
        }
      }
      return;
    }

    if (typeof Audio === 'undefined') return;
    for (const key of keys) {
      const url = `/audio/voices/${voice}/${key}.mp3`;
      if (!this.htmlAudioCache.has(url)) {
        const el = this.getOrCreateHtmlAudio(url);
        try {
          el.load();
        } catch {
          // Ignore
        }
      }
    }
  }

  private playMp3HtmlFallback(url: string, token: number, timeoutMs: number): Promise<boolean> {
    if (typeof Audio === 'undefined') {
      return Promise.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      if (token !== this.speechToken) {
        resolve(false);
        return;
      }

      const audio = this.getOrCreateHtmlAudio(url);
      this.activeAudio = audio;

      let settled = false;
      let timerId: ReturnType<typeof setTimeout> | null = null;
      let stallTimerId: ReturnType<typeof setTimeout> | null = null;
      let lastTime = 0;

      const finish = (success: boolean): void => {
        if (settled) return;
        settled = true;

        if (timerId !== null) clearTimeout(timerId);
        if (stallTimerId !== null) clearTimeout(stallTimerId);
        audio.removeEventListener('ended', onEnded);
        audio.removeEventListener('error', onError);
        audio.removeEventListener('timeupdate', onTimeUpdate);

        if (!success) {
          this.htmlAudioCache.delete(url);
        }

        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        if (this.activeCleanup === cancelCleanup) {
          this.activeCleanup = null;
        }
        resolve(success);
      };

      const resetStallWatchdog = (): void => {
        if (stallTimerId !== null) clearTimeout(stallTimerId);
        stallTimerId = setTimeout(() => {
          if (audio.currentTime <= lastTime + 0.01) {
            try {
              audio.pause();
              audio.currentTime = 0;
            } catch {}
            finish(false);
          }
        }, 2000);
      };

      const onTimeUpdate = (): void => {
        if (audio.currentTime > lastTime + 0.01) {
          lastTime = audio.currentTime;
          resetStallWatchdog();
        }
      };

      const onEnded = (): void => finish(true);
      const onError = (): void => finish(false);
      const cancelCleanup = (): void => finish(false);

      this.activeCleanup = cancelCleanup;
      audio.addEventListener('ended', onEnded);
      audio.addEventListener('error', onError);
      audio.addEventListener('timeupdate', onTimeUpdate);

      // IMPORTANT: Timeout MUST resolve false so fallback engines actually run!
      timerId = setTimeout(() => {
        try {
          audio.pause();
          audio.currentTime = 0;
        } catch {}
        finish(false);
      }, timeoutMs);

      resetStallWatchdog();

      try {
        audio.pause();
        audio.currentTime = 0;
        audio.volume = this.volume;
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise.catch(() => finish(false));
        }
      } catch {
        finish(false);
      }
    });
  }

  private playBlobAudioFallback(blob: Blob, token: number, timeoutMs: number): Promise<boolean> {
    if (
      typeof Audio === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return Promise.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      if (token !== this.speechToken) {
        resolve(false);
        return;
      }

      const objectUrl = URL.createObjectURL(blob);
      const audio = new Audio(objectUrl);
      audio.preload = 'auto';
      this.activeAudio = audio;

      let settled = false;
      let timerId: ReturnType<typeof setTimeout> | null = null;
      let stallTimerId: ReturnType<typeof setTimeout> | null = null;
      let lastTime = 0;

      const finish = (success: boolean): void => {
        if (settled) return;
        settled = true;

        if (timerId !== null) clearTimeout(timerId);
        if (stallTimerId !== null) clearTimeout(stallTimerId);

        audio.removeEventListener('ended', onEnded);
        audio.removeEventListener('error', onError);
        audio.removeEventListener('timeupdate', onTimeUpdate);

        try {
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
        } catch {}

        try {
          URL.revokeObjectURL(objectUrl);
        } catch {}

        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        if (this.activeCleanup === cancelCleanup) {
          this.activeCleanup = null;
        }
        resolve(success);
      };

      const resetStallWatchdog = (): void => {
        if (stallTimerId !== null) clearTimeout(stallTimerId);
        stallTimerId = setTimeout(() => {
          if (audio.currentTime <= lastTime + 0.01) {
            finish(false);
          }
        }, 2000);
      };

      const onTimeUpdate = (): void => {
        if (audio.currentTime > lastTime + 0.01) {
          lastTime = audio.currentTime;
          resetStallWatchdog();
        }
      };

      const onEnded = (): void => finish(true);
      const onError = (): void => finish(false);
      const cancelCleanup = (): void => finish(false);

      this.activeCleanup = cancelCleanup;
      audio.addEventListener('ended', onEnded);
      audio.addEventListener('error', onError);
      audio.addEventListener('timeupdate', onTimeUpdate);

      // IMPORTANT: Timeout resolves false so fallback engines run cleanly
      timerId = setTimeout(() => finish(false), timeoutMs);
      resetStallWatchdog();

      try {
        audio.volume = this.volume;
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise.catch(() => finish(false));
        }
      } catch {
        finish(false);
      }
    });
  }

  private async playViaPiper(
    text: string,
    token: number,
    timeoutMs: number
  ): Promise<boolean> {
    if (typeof fetch !== 'function') {
      return false;
    }

    const controller = new AbortController();
    this.activeAbortController = controller;
    this.activeBackendSay = false;

    const fetchTimeoutMs = Math.min(timeoutMs, 15000);
    const timerId = setTimeout(() => controller.abort(), fetchTimeoutMs);

    try {
      const response = await fetch('/api/tts/piper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });

      if (token !== this.speechToken) return false;
      if (!response.ok) return false;

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      if (contentType && !contentType.startsWith('audio/') && !contentType.includes('octet-stream')) {
        return false;
      }

      const arrayBuf = await response.arrayBuffer();
      if (token !== this.speechToken) return false;
      if (!arrayBuf || arrayBuf.byteLength < 44) return false;

      clearTimeout(timerId);
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }

      // Prefer unified Web Audio playback (automatically resampled to active hardware sample rate)
      if (this.synth) {
        const ctx = this.synth.getAudioContext();
        const voiceBus = this.synth.getVoiceBus();
        if (ctx && voiceBus) {
          try {
            const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
            if (token !== this.speechToken) return false;
            return await this.playAudioBuffer(decoded, ctx, voiceBus, token, timeoutMs);
          } catch {
            // Fall through to HTMLAudio fallback
          }
        }
      }

      const blob = new Blob([arrayBuf], { type: 'audio/wav' });
      return await this.playBlobAudioFallback(blob, token, timeoutMs);
    } catch {
      return false;
    } finally {
      clearTimeout(timerId);
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
    }
  }

  private async playViaBackendSay(
    text: string,
    token: number,
    timeoutMs: number
  ): Promise<boolean> {
    if (typeof fetch !== 'function') return false;

    const controller = new AbortController();
    this.activeAbortController = controller;
    this.activeBackendSay = true;

    const timerId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch('/api/say', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice: 'Luciana', volume: this.volume }),
        signal: controller.signal,
      });

      if (token !== this.speechToken) return false;
      if (!response.ok) return false;

      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.startsWith('audio/')) {
        const blob = await response.blob();
        if (token !== this.speechToken) return false;
        return await this.playBlobAudioFallback(blob, token, timeoutMs);
      }

      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timerId);
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
        this.activeBackendSay = false;
      }
    }
  }

  private playViaSpeechSynthesis(
    text: string,
    token: number,
    timeoutMs: number
  ): Promise<boolean> {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return Promise.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      if (token !== this.speechToken) {
        resolve(false);
        return;
      }

      let settled = false;
      let timerId: ReturnType<typeof setTimeout> | null = null;
      let speakDelayId: ReturnType<typeof setTimeout> | null = null;

      const finish = (ok: boolean): void => {
        if (settled) return;
        settled = true;
        if (timerId !== null) clearTimeout(timerId);
        if (speakDelayId !== null) clearTimeout(speakDelayId);
        if (this.activeCleanup === cancelCleanup) {
          this.activeCleanup = null;
        }
        resolve(ok);
      };

      const cancelCleanup = (): void => finish(false);
      this.activeCleanup = cancelCleanup;

      try {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }

        // WebKit drops utterance events if speak() is called synchronously right after cancel()
        speakDelayId = setTimeout(() => {
          if (settled || token !== this.speechToken) {
            finish(false);
            return;
          }

          try {
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.lang = 'pt-BR';
            utterance.rate = 1.02;
            utterance.pitch = 1.0;
            utterance.volume = this.volume;

            const ptVoice = this.pickBestPtBrVoice();
            if (ptVoice) {
              utterance.voice = ptVoice;
            }

            utterance.onend = () => finish(true);
            utterance.onerror = () => finish(false);

            timerId = setTimeout(() => {
              try {
                window.speechSynthesis.cancel();
              } catch {}
              finish(false);
            }, timeoutMs);

            window.speechSynthesis.speak(utterance);
          } catch {
            finish(false);
          }
        }, 60);
      } catch {
        finish(false);
      }
    });
  }

  private pickBestPtBrVoice(): SpeechSynthesisVoice | null {
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices.length) return null;

      const ptBrVoices = voices.filter((v) =>
        v.lang.toLowerCase().replace('_', '-').startsWith('pt-br')
      );
      if (ptBrVoices.length > 0) {
        const preferred = ptBrVoices.find((v) =>
          /luciana|felipe|antonio|francisca|google|microsoft/i.test(v.name)
        );
        return preferred ?? ptBrVoices[0];
      }

      return voices.find((v) => v.lang.toLowerCase().startsWith('pt')) ?? null;
    } catch {
      return null;
    }
  }
}
