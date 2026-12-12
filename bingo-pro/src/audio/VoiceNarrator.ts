import {
  LETTER_SPEECH_PT,
  numberToLetter,
  type AnnouncementKey,
  type VoiceId,
} from '../types';

const ANNOUNCEMENT_TEXTS_PT: Record<AnnouncementKey, string> = {
  bingo: 'Bingo! Atenção, temos um possível ganhador! Vamos conferir a cartela!',
  pedra_maior: 'Atenção! Vai começar a disputa da Pedra Maior!',
  pedra_winner: 'Atenção! Temos o grande vencedor da Pedra Maior! Parabéns!',
  game_over: 'Atenção! Todas as setenta e cinco pedras foram sorteadas. Fim de jogo!',
  welcome: 'Bem-vindos ao Bingo! Preparem suas cartelas, o sorteio vai começar!',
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
  private narratorEnabled = true;
  private volume = 0.85;
  private voiceId: VoiceId = 'pt-BR-AntonioNeural';

  private audioCache = new Map<string, HTMLAudioElement>();
  private activeAudio: HTMLAudioElement | null = null;
  private activeAbortController: AbortController | null = null;
  private activeBackendSay = false;
  private activeCleanup: (() => void) | null = null;
  private speaking = false;
  private speechToken = 0;

  public unlock(): void {
    // Pre-warm browser speechSynthesis voice list if available
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // Ignore
      }
    }
    // Preload common announcement clips for instant playback when using neural voices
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

    if (this.activeCleanup) {
      const cleanup = this.activeCleanup;
      this.activeCleanup = null;
      cleanup();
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

  // ---------------------------------------------------------------------------
  // Playback pipeline & fallbacks
  // ---------------------------------------------------------------------------

  private async speakWithFallback(
    audioUrl: string | null,
    fallbackText: string,
    timeoutMs: number
  ): Promise<void> {
    // Cancel any currently playing narration cleanly
    this.stopSpeech();

    const token = ++this.speechToken;
    this.speaking = true;

    try {
      // 1. Primary path: pre-generated offline neural MP3
      if (audioUrl) {
        const played = await this.playMp3(audioUrl, token, timeoutMs);
        if (played || token !== this.speechToken) {
          return;
        }
      }

      if (token !== this.speechToken || !fallbackText) return;

      // 2. Dynamic neural TTS path: 100% offline Piper TTS (pt_BR-faber-medium)
      if (this.voiceId !== 'system') {
        const piperPlayed = await this.playViaPiper(fallbackText, token, timeoutMs);
        if (piperPlayed || token !== this.speechToken) {
          return;
        }
      }

      if (token !== this.speechToken) return;

      // 3. Fallback 1: backend macOS `say` endpoint (/api/say)
      const apiPlayed = await this.playViaBackendSay(fallbackText, token, timeoutMs);
      if (apiPlayed || token !== this.speechToken) {
        return;
      }

      if (token !== this.speechToken) return;

      // 4. Fallback 2: browser Web Speech API (pt-BR)
      await this.playViaSpeechSynthesis(fallbackText, token, timeoutMs);
    } finally {
      if (token === this.speechToken) {
        this.speaking = false;
        this.activeCleanup = null;
      }
    }
  }

  private getOrCreateAudio(url: string): HTMLAudioElement {
    let audio = this.audioCache.get(url);
    if (!audio) {
      audio = new Audio();
      audio.preload = 'auto';
      audio.src = url;
      this.audioCache.set(url, audio);

      // Keep cache bounded so long multi-voice sessions stay lightweight
      if (this.audioCache.size > 170) {
        const oldestKey = this.audioCache.keys().next().value;
        if (oldestKey && oldestKey !== url) {
          this.audioCache.delete(oldestKey);
        }
      }
    }
    return audio;
  }

  private preloadAnnouncements(voice: Exclude<VoiceId, 'system'>): void {
    if (typeof Audio === 'undefined') return;
    const keys: readonly AnnouncementKey[] = ['bingo', 'pedra_maior', 'game_over', 'welcome'];
    for (const key of keys) {
      const url = `/audio/voices/${voice}/${key}.mp3`;
      if (!this.audioCache.has(url)) {
        const el = this.getOrCreateAudio(url);
        try {
          el.load();
        } catch {
          // Ignore preload errors
        }
      }
    }
  }

  private playMp3(url: string, token: number, timeoutMs: number): Promise<boolean> {
    if (typeof Audio === 'undefined') {
      return Promise.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      if (token !== this.speechToken) {
        resolve(false);
        return;
      }

      const audio = this.getOrCreateAudio(url);
      this.activeAudio = audio;

      let settled = false;
      let timerId: ReturnType<typeof setTimeout> | null = null;

      const finish = (success: boolean): void => {
        if (settled) return;
        settled = true;

        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
        audio.removeEventListener('ended', onEnded);
        audio.removeEventListener('error', onError);

        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        if (this.activeCleanup === cancelCleanup) {
          this.activeCleanup = null;
        }
        resolve(success);
      };

      const onEnded = (): void => finish(true);
      const onError = (): void => {
        // Evict broken entry so future attempts can retry
        this.audioCache.delete(url);
        finish(false);
      };

      const cancelCleanup = (): void => {
        finish(false);
      };

      this.activeCleanup = cancelCleanup;
      audio.addEventListener('ended', onEnded);
      audio.addEventListener('error', onError);

      timerId = setTimeout(() => {
        try {
          audio.pause();
          audio.currentTime = 0;
        } catch {
          // Ignore
        }
        finish(true);
      }, timeoutMs);

      try {
        audio.pause();
        audio.currentTime = 0;
        audio.volume = this.volume;
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise.catch(() => {
            finish(false);
          });
        }
      } catch {
        finish(false);
      }
    });
  }

  private playBlobAudio(blob: Blob, token: number, timeoutMs: number): Promise<boolean> {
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

      const finish = (success: boolean): void => {
        if (settled) return;
        settled = true;

        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }

        audio.removeEventListener('ended', onEnded);
        audio.removeEventListener('error', onError);

        try {
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
        } catch {
          // Ignore audio teardown errors
        }

        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // Ignore object URL revoke errors
        }

        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        if (this.activeCleanup === cancelCleanup) {
          this.activeCleanup = null;
        }
        resolve(success);
      };

      const onEnded = (): void => finish(true);
      const onError = (): void => finish(false);
      const cancelCleanup = (): void => finish(false);

      this.activeCleanup = cancelCleanup;
      audio.addEventListener('ended', onEnded);
      audio.addEventListener('error', onError);

      timerId = setTimeout(() => {
        finish(true);
      }, timeoutMs);

      try {
        audio.volume = this.volume;
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise.catch(() => {
            finish(false);
          });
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
    if (
      typeof fetch !== 'function' ||
      typeof Audio === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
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

      if (token !== this.speechToken) {
        return true;
      }

      if (!response.ok) {
        return false;
      }

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      if (contentType && !contentType.startsWith('audio/') && !contentType.includes('octet-stream')) {
        return false;
      }

      const blob = await response.blob();
      if (token !== this.speechToken) {
        return true;
      }

      // A valid WAV header alone is 44 bytes; ignore empty/corrupt responses so fallback can run
      if (!blob || blob.size < 44) {
        return false;
      }

      clearTimeout(timerId);
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }

      const played = await this.playBlobAudio(blob, token, timeoutMs);
      if (token !== this.speechToken) {
        return true;
      }
      return played;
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
        body: JSON.stringify({ text, voice: 'Luciana' }),
        signal: controller.signal,
      });

      if (token !== this.speechToken) {
        return true;
      }

      if (!response.ok) {
        return false;
      }

      // If backend streams audio bytes directly, play them via an object URL
      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.startsWith('audio/')) {
        const blob = await response.blob();
        if (token !== this.speechToken) return true;
        return await this.playBlobAudio(blob, token, timeoutMs);
      }

      // Otherwise backend ran macOS `say` on host and returned JSON upon completion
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
  ): Promise<void> {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      if (token !== this.speechToken) {
        resolve();
        return;
      }

      let settled = false;
      let timerId: ReturnType<typeof setTimeout> | null = null;

      const finish = (): void => {
        if (settled) return;
        settled = true;
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
        if (this.activeCleanup === cancelCleanup) {
          this.activeCleanup = null;
        }
        resolve();
      };

      const cancelCleanup = (): void => {
        finish();
      };

      this.activeCleanup = cancelCleanup;

      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'pt-BR';
        utterance.rate = 1.02;
        utterance.pitch = 1.0;
        utterance.volume = this.volume;

        const ptVoice = this.pickBestPtBrVoice();
        if (ptVoice) {
          utterance.voice = ptVoice;
        }

        utterance.onend = () => finish();
        utterance.onerror = () => finish();

        // Safety timeout in case the browser drops the speechSynthesis onend event
        timerId = setTimeout(() => {
          try {
            window.speechSynthesis.cancel();
          } catch {
            // Ignore
          }
          finish();
        }, timeoutMs);

        window.speechSynthesis.speak(utterance);
      } catch {
        finish();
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
        // Prefer Luciana / Felipe / Google / Microsoft voices if present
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
