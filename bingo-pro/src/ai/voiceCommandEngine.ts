export type VoiceCommand =
  | { type: 'draw' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'bingo' }
  | { type: 'review' }
  | { type: 'scan_card' }
  | { type: 'look_room' }
  | { type: 'close' }
  | { type: 'undo' }
  | { type: 'pedra_maior' }
  | { type: 'set_interval'; seconds: number }
  | { type: 'verify_card'; cardId: number };

export type VoiceCommandCategory = 'Sorteio' | 'Cartelas & Câmera' | 'Telas & Modos';

export interface VoiceCommandGuideItem {
  category: VoiceCommandCategory;
  example: string;
  phrase: string;
  description: string;
  aliases?: string[];
  commandType: VoiceCommand['type'];
}

export const VOICE_COMMAND_GUIDE: VoiceCommandGuideItem[] = [
  // Sorteio
  {
    category: 'Sorteio',
    example: 'sortear pedra',
    phrase: 'sortear pedra',
    description: 'Sorteia a próxima pedra do globo',
    aliases: ['sortear bola', 'próxima pedra', 'girar globo'],
    commandType: 'draw',
  },
  {
    category: 'Sorteio',
    example: 'pausar automático',
    phrase: 'pausar automático',
    description: 'Pausa o sorteio automático',
    aliases: ['pausar sorteio', 'parar automático'],
    commandType: 'pause',
  },
  {
    category: 'Sorteio',
    example: 'iniciar automático',
    phrase: 'iniciar automático',
    description: 'Retoma o sorteio automático',
    aliases: ['continuar sorteio', 'retomar automático'],
    commandType: 'resume',
  },
  {
    category: 'Sorteio',
    example: 'intervalo cinco segundos',
    phrase: 'intervalo cinco segundos',
    description: 'Define o ritmo do automático (3 a 10s)',
    aliases: ['intervalo 3 segundos', 'intervalo 10 segundos'],
    commandType: 'set_interval',
  },
  {
    category: 'Sorteio',
    example: 'desfazer pedra',
    phrase: 'desfazer pedra',
    description: 'Anula a última pedra sorteada',
    aliases: ['desfazer última', 'anular última pedra'],
    commandType: 'undo',
  },
  {
    category: 'Sorteio',
    example: 'atenção bingo',
    phrase: 'atenção bingo',
    description: 'Aciona o alerta e celebração de Bingo',
    aliases: ['deu bingo', 'temos bingo', 'alguém fez bingo'],
    commandType: 'bingo',
  },
  // Cartelas & Câmera
  {
    category: 'Cartelas & Câmera',
    example: 'ler cartela',
    phrase: 'ler cartela',
    description: 'Abre a câmera para conferir uma cartela',
    aliases: ['conferir cartela', 'escanear cartela', 'abrir câmera'],
    commandType: 'scan_card',
  },
  {
    category: 'Cartelas & Câmera',
    example: 'olhar salão',
    phrase: 'olhar salão',
    description: 'Pede para a IA observar e comentar o salão',
    aliases: ['ver o salão', 'como está o salão'],
    commandType: 'look_room',
  },
  // Telas & Modos
  {
    category: 'Telas & Modos',
    example: 'abrir conferência',
    phrase: 'abrir conferência',
    description: 'Mostra a tabela com todas as pedras sorteadas',
    aliases: ['ver conferência', 'conferir números', 'ver tabela'],
    commandType: 'review',
  },
  {
    category: 'Telas & Modos',
    example: 'abrir pedra maior',
    phrase: 'abrir pedra maior',
    description: 'Inicia o modo de desempate Pedra Maior',
    aliases: ['iniciar pedra maior', 'pedra maior'],
    commandType: 'pedra_maior',
  },
  {
    category: 'Telas & Modos',
    example: 'fechar tela',
    phrase: 'fechar tela',
    description: 'Fecha o painel ou janela aberta',
    aliases: ['fechar janela', 'fechar painel'],
    commandType: 'close',
  },
];

export type VoiceMicStatus = 'idle' | 'listening' | 'unsupported' | 'error';

export interface ParseVoiceCommandOptions {
  wakeWordEnabled?: boolean;
  wakeWord?: string;
}

export interface VoiceCommandEngineOptions {
  lang?: string;
  cooldownMs?: number;
  wakeWordEnabled?: boolean;
  wakeWord?: string;
  noiseGate?: number;
  onCommand?: (command: VoiceCommand, transcript: string) => void;
  onStatusChange?: (status: VoiceMicStatus, message: string) => void;
  onTranscript?: (transcript: string, isFinal: boolean) => void;
  onAudioLevel?: (level: number) => void;
}

// ---------------------------------------------------------------------------
// Minimal ambient types for browser SpeechRecognition / webkitSpeechRecognition
// ---------------------------------------------------------------------------

interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
  readonly confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: ((this: SpeechRecognitionLike, ev: Event) => void) | null;
  onend: ((this: SpeechRecognitionLike, ev: Event) => void) | null;
  onerror:
    | ((this: SpeechRecognitionLike, ev: SpeechRecognitionErrorEventLike) => void)
    | null;
  onresult:
    | ((this: SpeechRecognitionLike, ev: SpeechRecognitionEventLike) => void)
    | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface SpeechWindow extends Window {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

// ---------------------------------------------------------------------------
// Normalization & Portuguese number parsing
// ---------------------------------------------------------------------------

export function normalizePortugueseTranscript(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[#º°.,!?;:()[\]"'–—-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const PT_UNITS: Record<string, number> = {
  zero: 0,
  um: 1,
  uma: 1,
  hum: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
};

const PT_TEENS: Record<string, number> = {
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  quatorze: 14,
  catorze: 14,
  quinze: 15,
  dezesseis: 16,
  dezasseis: 16,
  dezessete: 17,
  dezassete: 17,
  dezoito: 18,
  dezenove: 19,
  dezanove: 19,
};

const PT_TENS: Record<string, number> = {
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  sessenta: 60,
  setenta: 70,
  oitenta: 80,
  noventa: 90,
};

const PT_HUNDREDS: Record<string, number> = {
  cem: 100,
  cento: 100,
  duzentos: 200,
  duzentas: 200,
  trezentos: 300,
  trezentas: 300,
  quatrocentos: 400,
  quatrocentas: 400,
  quinhentos: 500,
  quinhentas: 500,
  seiscentos: 600,
  seiscentas: 600,
  setecentos: 700,
  setecentas: 700,
  oitocentos: 800,
  oitocentas: 800,
  novecentos: 900,
  novecentas: 900,
};

/**
 * Parses a positive integer (1..9999) from a normalized Portuguese phrase,
 * supporting both digits ("42") and Portuguese number words ("cento e vinte e tres").
 */
export function parsePortugueseNumber(normalizedFragment: string): number | null {
  const fragment = normalizedFragment.trim();
  if (!fragment) return null;

  // 1. Direct numeric digits anywhere in the fragment (e.g. "numero 42")
  const digitMatch = fragment.match(/\b(\d{1,4})\b/);
  if (digitMatch) {
    const parsed = Number.parseInt(digitMatch[1], 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 9999) {
      return parsed;
    }
    return null;
  }

  // 2. Portuguese spoken number words
  const tokens = fragment.split(' ');
  let total = 0;
  let current = 0;
  let started = false;

  for (const token of tokens) {
    if (!token) continue;

    if (token === 'e') {
      // Conjunction inside compound numbers ("cento e vinte e tres")
      continue;
    }

    if (token === 'mil') {
      started = true;
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
      continue;
    }

    if (token in PT_HUNDREDS) {
      started = true;
      current += PT_HUNDREDS[token];
      continue;
    }

    if (token in PT_TENS) {
      started = true;
      current += PT_TENS[token];
      continue;
    }

    if (token in PT_TEENS) {
      started = true;
      current += PT_TEENS[token];
      continue;
    }

    if (token in PT_UNITS) {
      started = true;
      current += PT_UNITS[token];
      continue;
    }

    // Stop once we hit trailing non-number words after starting a number
    if (started) {
      break;
    }
  }

  if (!started) return null;

  const value = total + current;
  return value >= 1 && value <= 9999 ? value : null;
}

// ---------------------------------------------------------------------------
// Command parser (noisy-room hardened: mandatory wake word + specific phrases)
// ---------------------------------------------------------------------------

function hasWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(text);
}

function hasAnyPhrase(text: string, phrases: readonly string[]): boolean {
  return phrases.some((phrase) => hasWord(text, phrase));
}

function clampIntervalSeconds(value: number): number {
  return Math.max(3, Math.min(10, Math.round(value)));
}

function clampNoiseGate(value: number): number {
  if (!Number.isFinite(value)) return 0.02;
  return Math.max(0, Math.min(1, value));
}

/**
 * Extracts normalized command fragments occurring AFTER each occurrence of the
 * normalized wake word, ordered from the latest occurrence backwards so rolling
 * continuous transcripts resolve the most recent command cleanly.
 */
function extractWakeWordSegments(normalizedText: string, normalizedWakeWord: string): string[] {
  const escaped = normalizedWakeWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(?:^|\\s)${escaped}(?=\\s|$)`, 'g');
  const segments: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(normalizedText)) !== null) {
    const after = normalizedText.slice(match.index + match[0].length).trim();
    if (after) {
      segments.push(after);
    }
  }

  return segments.reverse();
}

function parseSpecificCommand(text: string, wakeWordMatched: boolean): VoiceCommand | null {
  if (!text) return null;

  // 1. Verify card by number (e.g. "verificar cartela 42", "conferir cartela cento e vinte")
  // Must precede scan_card so "conferir cartela 42" extracts the number instead of opening camera
  const verifyCardMatch = text.match(
    /(?:^|\s)(?:verificar|conferir|checar|validar)(?:\s+a)?\s+cartela(?:\s+(?:de|da|do|numero|num|n))?\s+(.+)$/
  );
  if (verifyCardMatch) {
    const cardId = parsePortugueseNumber(verifyCardMatch[1]);
    if (cardId !== null) {
      return { type: 'verify_card', cardId };
    }
  }

  // 2. Auto-draw interval ("intervalo <3..10> segundos")
  const intervalMatch = text.match(
    /(?:^|\s)intervalo(?:\s+(?:de|para|em))?\s+(.+?)\s+segundos?(?:\s|$)/
  );
  if (intervalMatch) {
    const parsedSeconds = parsePortugueseNumber(intervalMatch[1]);
    if (parsedSeconds !== null) {
      return { type: 'set_interval', seconds: clampIntervalSeconds(parsedSeconds) };
    }
  }

  // 3. Pedra Maior (must precede draw / undo)
  if (
    hasAnyPhrase(text, [
      'abrir pedra maior',
      'iniciar pedra maior',
      'pedra maior',
    ])
  ) {
    return { type: 'pedra_maior' };
  }

  // 4. Undo last drawn ball
  if (
    hasAnyPhrase(text, [
      'desfazer pedra',
      'desfazer ultima',
      'voltar ultima pedra',
      'anular ultima pedra',
    ])
  ) {
    return { type: 'undo' };
  }

  // 5. Bingo alert (intentional multi-word phrases only — never bare "bingo")
  if (
    hasAnyPhrase(text, [
      'atencao bingo',
      'alguem fez bingo',
      'deu bingo',
      'temos bingo',
      'gritar bingo',
      'celebrar bingo',
    ])
  ) {
    return { type: 'bingo' };
  }

  // 6. Scan physical card via camera
  if (
    hasAnyPhrase(text, [
      'ler cartela',
      'ler a cartela',
      'conferir cartela',
      'validar cartela',
      'abrir camera',
      'escanear cartela',
    ])
  ) {
    return { type: 'scan_card' };
  }

  // 7. Look at room (AI live vision commentary)
  if (
    hasAnyPhrase(text, [
      'olhar salao',
      'olha o salao',
      'ver o salao',
      'o que esta vendo',
      'o que voce esta vendo',
      'comenta o salao',
      'como esta o salao',
    ])
  ) {
    return { type: 'look_room' };
  }

  // 8. Review drawn numbers board
  if (
    hasAnyPhrase(text, [
      'abrir conferencia',
      'ver conferencia',
      'conferir numeros',
      'conferir pedras',
      'ver tabela',
    ])
  ) {
    return { type: 'review' };
  }

  // 9. Pause auto-draw
  if (
    hasAnyPhrase(text, [
      'pausar automatico',
      'pausar sorteio',
      'parar automatico',
      'parar sorteio',
    ]) ||
    (wakeWordMatched && hasWord(text, 'pausar'))
  ) {
    return { type: 'pause' };
  }

  // 10. Resume / start auto-draw
  if (
    hasAnyPhrase(text, [
      'iniciar automatico',
      'continuar sorteio',
      'retomar automatico',
      'voltar automatico',
    ]) ||
    (wakeWordMatched ? hasWord(text, 'continuar') : text === 'continuar')
  ) {
    return { type: 'resume' };
  }

  // 11. Close active modal / overlay
  if (
    hasAnyPhrase(text, [
      'fechar tela',
      'fechar janela',
      'fechar painel',
    ])
  ) {
    return { type: 'close' };
  }

  // 12. Draw next ball
  if (
    hasAnyPhrase(text, [
      'sortear pedra',
      'sortear bola',
      'proxima pedra',
      'proxima bola',
      'proximo numero',
      'girar globo',
      'girar o globo',
      'sortear numero',
    ]) ||
    (wakeWordMatched && hasWord(text, 'sortear'))
  ) {
    return { type: 'draw' };
  }

  return null;
}

export function parsePortugueseVoiceCommand(
  transcript: string,
  options?: ParseVoiceCommandOptions
): VoiceCommand | null {
  const text = normalizePortugueseTranscript(transcript);
  if (!text) return null;

  const wakeWordEnabled = options?.wakeWordEnabled ?? true;
  const normalizedWakeWord =
    normalizePortugueseTranscript(options?.wakeWord ?? 'locutor') || 'locutor';

  const wakeSegments = extractWakeWordSegments(text, normalizedWakeWord);

  if (wakeWordEnabled) {
    if (wakeSegments.length === 0) {
      return null;
    }
    for (const segment of wakeSegments) {
      const parsed = parseSpecificCommand(segment, true);
      if (parsed) {
        return parsed;
      }
    }
    return null;
  }

  // Wake word bypassed (e.g. Push-to-Talk active):
  // If the speaker still said the wake word out of habit, strip it cleanly first.
  for (const segment of wakeSegments) {
    const parsed = parseSpecificCommand(segment, true);
    if (parsed) {
      return parsed;
    }
  }

  return parseSpecificCommand(text, false);
}

// ---------------------------------------------------------------------------
// VoiceCommandEngine (Native macOS SFSpeechRecognizer + Web Speech fallback)
// ---------------------------------------------------------------------------

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as SpeechWindow;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function serializeCommand(cmd: VoiceCommand): string {
  if (cmd.type === 'verify_card') return `verify_card:${cmd.cardId}`;
  if (cmd.type === 'set_interval') return `set_interval:${cmd.seconds}`;
  return cmd.type;
}

function getNativeBingoBridge(): { postMessage(payload: Record<string, unknown>): void } | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    webkit?: { messageHandlers?: { bingoNative?: { postMessage(p: Record<string, unknown>): void } } };
  };
  return w.webkit?.messageHandlers?.bingoNative ?? null;
}

export class VoiceCommandEngine {
  private lang: string;
  private cooldownMs: number;
  private wakeWordEnabled: boolean;
  private wakeWord: string;
  private noiseGate: number;
  private pushToTalkActive = false;

  private onCommand?: (command: VoiceCommand, transcript: string) => void;
  private onStatusChange?: (status: VoiceMicStatus, message: string) => void;
  private onTranscript?: (transcript: string, isFinal: boolean) => void;
  private onAudioLevel?: (level: number) => void;

  private recognition: SpeechRecognitionLike | null = null;
  private nativeEventListener: ((event: Event) => void) | null = null;
  private status: VoiceMicStatus = 'idle';
  private statusMessage = 'Comandos de voz desligados.';
  private shouldBeListening = false;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private consecutiveErrors = 0;

  private lastCommandKey = '';
  private lastCommandAt = 0;
  private lastAnyCommandAt = 0;
  private consumedResultIndices = new Set<number>();

  constructor(options: VoiceCommandEngineOptions = {}) {
    this.lang = options.lang ?? 'pt-BR';
    this.cooldownMs = options.cooldownMs ?? 1200;
    this.wakeWordEnabled = options.wakeWordEnabled ?? true;
    this.wakeWord = (options.wakeWord ?? 'locutor').trim() || 'locutor';
    this.noiseGate = clampNoiseGate(options.noiseGate ?? 0.02);
    this.onCommand = options.onCommand;
    this.onStatusChange = options.onStatusChange;
    this.onTranscript = options.onTranscript;
    this.onAudioLevel = options.onAudioLevel;

    if (!VoiceCommandEngine.isSupported()) {
      this.status = 'unsupported';
      this.statusMessage =
        'Reconhecimento de voz não suportado neste ambiente. Abra o aplicativo Bingo Pro.';
    }
  }

  public static isSupported(): boolean {
    return getNativeBingoBridge() !== null || getSpeechRecognitionCtor() !== null;
  }

  public isSupported(): boolean {
    return VoiceCommandEngine.isSupported();
  }

  public getStatus(): VoiceMicStatus {
    return this.status;
  }

  public getStatusMessage(): string {
    return this.statusMessage;
  }

  public isListening(): boolean {
    return this.shouldBeListening && this.status === 'listening';
  }

  public isPushToTalkActive(): boolean {
    return this.pushToTalkActive;
  }

  public setWakeWord(enabled: boolean, word?: string): void {
    this.wakeWordEnabled = enabled;
    if (word !== undefined) {
      const trimmed = word.trim();
      this.wakeWord = trimmed || 'locutor';
    }
  }

  public setPushToTalk(active: boolean): void {
    this.pushToTalkActive = Boolean(active);
  }

  public setNoiseGate(threshold: number): void {
    const clamped = clampNoiseGate(threshold);
    this.noiseGate = clamped;
    const native = getNativeBingoBridge();
    if (native) {
      native.postMessage({ action: 'setNoiseGate', value: clamped });
    }
  }

  public setHandlers(options: Partial<VoiceCommandEngineOptions>): void {
    if (options.lang !== undefined) this.lang = options.lang;
    if (options.cooldownMs !== undefined) this.cooldownMs = options.cooldownMs;
    if (options.wakeWordEnabled !== undefined) this.wakeWordEnabled = options.wakeWordEnabled;
    if (options.wakeWord !== undefined) {
      this.wakeWord = options.wakeWord.trim() || 'locutor';
    }
    if (options.noiseGate !== undefined) {
      this.setNoiseGate(options.noiseGate);
    }
    if ('onCommand' in options) this.onCommand = options.onCommand;
    if ('onStatusChange' in options) this.onStatusChange = options.onStatusChange;
    if ('onTranscript' in options) this.onTranscript = options.onTranscript;
    if ('onAudioLevel' in options) this.onAudioLevel = options.onAudioLevel;
  }

  private getParseOptions(): ParseVoiceCommandOptions {
    return {
      wakeWordEnabled: this.wakeWordEnabled && !this.pushToTalkActive,
      wakeWord: this.wakeWord,
    };
  }

  public start(): boolean {
    const native = getNativeBingoBridge();
    if (native) {
      this.shouldBeListening = true;
      this.attachNativeSpeechListener();
      this.updateStatus('listening', 'Iniciando microfone offline do Bingo Pro...');
      native.postMessage({ action: 'startVoice' });
      this.setNoiseGate(this.noiseGate);
      return true;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      this.updateStatus(
        'unsupported',
        'Reconhecimento de voz não suportado neste ambiente. Abra o aplicativo Bingo Pro.'
      );
      return false;
    }

    this.clearRestartTimer();
    this.shouldBeListening = true;
    this.consecutiveErrors = 0;
    this.consumedResultIndices.clear();

    if (this.recognition && this.status === 'listening') {
      return true;
    }

    this.startInstance(Ctor);
    return true;
  }

  public stop(): void {
    this.shouldBeListening = false;
    this.pushToTalkActive = false;
    this.clearRestartTimer();
    this.consumedResultIndices.clear();
    this.onAudioLevel?.(0);

    const native = getNativeBingoBridge();
    if (native) {
      native.postMessage({ action: 'stopVoice' });
      this.detachNativeSpeechListener();
      this.updateStatus('idle', 'Comandos de voz desligados.');
      return;
    }

    const rec = this.recognition;
    this.recognition = null;
    if (rec) {
      rec.onstart = null;
      rec.onend = null;
      rec.onerror = null;
      rec.onresult = null;
      try {
        rec.stop();
      } catch {
        try {
          rec.abort();
        } catch {
          // Ignore stop/abort errors
        }
      }
    }

    if (this.status !== 'unsupported') {
      this.updateStatus('idle', 'Comandos de voz desligados.');
    }
  }

  private attachNativeSpeechListener(): void {
    if (this.nativeEventListener || typeof window === 'undefined') return;
    this.nativeEventListener = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          type?: 'status' | 'transcript' | 'level';
          status?: VoiceMicStatus;
          message?: string;
          text?: string;
          isFinal?: boolean;
          level?: number;
        }>
      ).detail;
      if (!detail) return;

      if (detail.type === 'level') {
        if (typeof detail.level === 'number' && Number.isFinite(detail.level)) {
          this.onAudioLevel?.(Math.max(0, Math.min(1, detail.level)));
        }
        return;
      }

      if (detail.type === 'status' && detail.status) {
        if (detail.status === 'error' || detail.status === 'idle') {
          this.shouldBeListening = false;
          this.onAudioLevel?.(0);
        }
        this.updateStatus(detail.status, detail.message ?? '');
        return;
      }

      if (detail.type === 'transcript' && detail.text && this.shouldBeListening) {
        const text = detail.text.trim();
        const isFinal = Boolean(detail.isFinal);
        if (!text) return;
        this.onTranscript?.(text, isFinal);

        const parsed = parsePortugueseVoiceCommand(text, this.getParseOptions());
        if (!parsed) return;
        if (parsed.type === 'verify_card' && !isFinal) {
          return;
        }
        if (this.shouldDispatchCommand(parsed)) {
          this.onCommand?.(parsed, text);
        }
      }
    };
    window.addEventListener('bingo-native-speech', this.nativeEventListener);
  }

  private detachNativeSpeechListener(): void {
    if (this.nativeEventListener && typeof window !== 'undefined') {
      window.removeEventListener('bingo-native-speech', this.nativeEventListener);
      this.nativeEventListener = null;
    }
  }

  public toggle(): boolean {
    if (this.shouldBeListening) {
      this.stop();
      return false;
    }
    return this.start();
  }

  public destroy(): void {
    this.stop();
    this.onCommand = undefined;
    this.onStatusChange = undefined;
    this.onTranscript = undefined;
    this.onAudioLevel = undefined;
  }

  // ---------------------------------------------------------------------------
  // Internal lifecycle & recognition handling
  // ---------------------------------------------------------------------------

  private startInstance(Ctor: SpeechRecognitionCtor): void {
    if (this.recognition) {
      const prev = this.recognition;
      this.recognition = null;
      prev.onstart = null;
      prev.onend = null;
      prev.onerror = null;
      prev.onresult = null;
      try {
        prev.abort();
      } catch {
        // Ignore
      }
    }

    const rec = new Ctor();
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 3;

    rec.onstart = () => {
      this.consecutiveErrors = 0;
      this.consumedResultIndices.clear();
      this.updateStatus(
        'listening',
        this.wakeWordEnabled
          ? `Ouvindo... Diga "${this.wakeWord}, sortear pedra" ou segure M (Push-to-Talk).`
          : 'Ouvindo comandos específicos em português... (ex: "sortear pedra", "ler cartela")'
      );
    };

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      this.handleRecognitionResult(event);
    };

    rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
      this.handleRecognitionError(event.error);
    };

    rec.onend = () => {
      if (this.recognition === rec) {
        this.recognition = null;
      }

      if (!this.shouldBeListening) {
        if (this.status === 'listening') {
          this.updateStatus('idle', 'Comandos de voz desligados.');
        }
        return;
      }

      // Auto-restart cleanly while active
      const delayMs = Math.min(300 + this.consecutiveErrors * 450, 2200);
      this.clearRestartTimer();
      this.restartTimer = setTimeout(() => {
        this.restartTimer = null;
        if (!this.shouldBeListening) return;
        const NextCtor = getSpeechRecognitionCtor();
        if (NextCtor) {
          this.startInstance(NextCtor);
        }
      }, delayMs);
    };

    this.recognition = rec;

    try {
      rec.start();
    } catch {
      this.consecutiveErrors += 1;
      if (this.consecutiveErrors >= 4) {
        this.shouldBeListening = false;
        this.updateStatus(
          'error',
          'Não foi possível iniciar o microfone. Verifique as permissões do navegador.'
        );
      } else {
        this.clearRestartTimer();
        this.restartTimer = setTimeout(() => {
          this.restartTimer = null;
          if (this.shouldBeListening) {
            this.startInstance(Ctor);
          }
        }, 500);
      }
    }
  }

  private handleRecognitionResult(event: SpeechRecognitionEventLike): void {
    const parseOptions = this.getParseOptions();

    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (!result || result.length === 0) continue;

      const primaryTranscript = (result[0]?.transcript ?? '').trim();
      if (primaryTranscript) {
        this.onTranscript?.(primaryTranscript, result.isFinal);
      }

      if (this.consumedResultIndices.has(i)) {
        continue;
      }

      // Inspect all alternatives to maximize pt-BR match accuracy
      let matchedCommand: VoiceCommand | null = null;
      let matchedTranscript = primaryTranscript;

      for (let altIdx = 0; altIdx < result.length; altIdx += 1) {
        const altText = (result[altIdx]?.transcript ?? '').trim();
        if (!altText) continue;
        const parsed = parsePortugueseVoiceCommand(altText, parseOptions);
        if (parsed) {
          matchedCommand = parsed;
          matchedTranscript = altText;
          break;
        }
      }

      if (!matchedCommand) continue;

      // For verify_card, wait for final result so multi-word numbers ("cento e vinte") complete
      if (matchedCommand.type === 'verify_card' && !result.isFinal) {
        continue;
      }

      if (this.shouldDispatchCommand(matchedCommand)) {
        this.consumedResultIndices.add(i);
        this.onCommand?.(matchedCommand, matchedTranscript);
      }
    }
  }

  private shouldDispatchCommand(command: VoiceCommand): boolean {
    const now = Date.now();
    const key = serializeCommand(command);

    // Debounce identical command within cooldownMs (~1.2s)
    if (key === this.lastCommandKey && now - this.lastCommandAt < this.cooldownMs) {
      return false;
    }

    // Brief guard against accidental double-triggers from overlapping hypotheses
    if (now - this.lastAnyCommandAt < 450) {
      return false;
    }

    this.lastCommandKey = key;
    this.lastCommandAt = now;
    this.lastAnyCommandAt = now;
    return true;
  }

  private handleRecognitionError(errorCode: string): void {
    switch (errorCode) {
      case 'no-speech':
        // Normal silence during continuous listening; let onend restart silently
        return;

      case 'aborted':
        // Ignore expected aborts during manual stop/restart
        return;

      case 'not-allowed':
      case 'service-not-allowed':
        this.shouldBeListening = false;
        this.updateStatus(
          'error',
          'Permissão do microfone negada. Libere o acesso nas configurações do navegador.'
        );
        return;

      case 'audio-capture':
        this.shouldBeListening = false;
        this.updateStatus(
          'error',
          'Nenhum microfone detectado. Conecte um microfone e tente novamente.'
        );
        return;

      case 'network':
        this.shouldBeListening = false;
        this.updateStatus(
          'error',
          'Reconhecimento de voz offline indisponível neste navegador. Ative o Ditado offline do macOS/Safari ou use os atalhos de teclado.'
        );
        return;

      default:
        this.consecutiveErrors += 1;
        if (this.consecutiveErrors >= 5) {
          this.shouldBeListening = false;
          this.updateStatus(
            'error',
            'Erro contínuo no reconhecimento de voz. Tente ativar o microfone novamente.'
          );
        } else {
          this.updateStatus(
            'error',
            'Oscilação no microfone. Reconectando comandos de voz...'
          );
        }
    }
  }

  private clearRestartTimer(): void {
    if (this.restartTimer !== null) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private updateStatus(status: VoiceMicStatus, message: string): void {
    if (this.status === status && this.statusMessage === message) {
      return;
    }
    this.status = status;
    this.statusMessage = message;
    this.onStatusChange?.(status, message);
  }
}
