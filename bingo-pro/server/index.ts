import express, { type Request, type Response, type NextFunction } from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { WebSocketServer, WebSocket } from 'ws';
import {
  TOTAL_NUMBERS,
  type AISettings,
  type BingoPatternId,
  type BingoPersistedState,
  type EventThemeId,
  type GlobeTheme,
  type PedraMaiorState,
  type ShowmanPersonality,
  type TVSyncState,
  type VoiceId,
  type WSMessage,
} from '../src/types.ts';
import { recognizeBingoCardFromBase64 } from './cardOcr.ts';
import { analyzeRoomFrame } from './liveVision.ts';
import {
  checkOllamaStatus,
  ensureManagedOllamaRunning,
  generateLocalCommentary,
  normalizeLocalOllamaUrl,
  stopManagedOllama,
} from './ollamaClient.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const VENV_PYTHON = path.join(PROJECT_ROOT, '.venv', 'bin', 'python3');
const PIPER_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'piper_speak.py');
const PIPER_MODEL_PATH = path.join(PROJECT_ROOT, 'models', 'piper', 'pt_BR-faber-medium.onnx');

const STATE_DIR = path.join(os.homedir(), 'Library', 'Application Support', 'Bingo');
const STATE_FILE = path.join(STATE_DIR, 'state.json');

const PORT = (() => {
  const parsed = Number.parseInt(process.env.PORT ?? '4173', 10);
  return Number.isFinite(parsed) && parsed > 0 && parsed < 65536 ? parsed : 4173;
})();
const HOST = '0.0.0.0';
const SERVER_VERSION = '2.0.0';

const VALID_GLOBE_THEMES = new Set<GlobeTheme>(['classic_brass', 'acrylic_tv', 'casino_royale']);
const VALID_VOICES = new Set<VoiceId>(['pt-BR-AntonioNeural', 'pt-BR-FranciscaNeural', 'system']);
const VALID_PATTERNS = new Set<BingoPatternId>([
  'full_card',
  'any_line',
  'horizontal_line',
  'vertical_line',
  'diagonal',
  'four_corners',
  'letter_x',
  'cross',
  'letter_l',
  'frame',
  'custom',
]);
const VALID_PEDRA_STEPS = new Set<PedraMaiorState['step']>(['count', 'names', 'order', 'draw']);
const VALID_PERSONALITIES = new Set<ShowmanPersonality>([
  'tv_classico',
  'quermesse',
  'cassino',
  'divertido',
]);
const VALID_EVENT_THEMES = new Set<EventThemeId>([
  'classico',
  'aniversario',
  'festa_junina',
  'natal',
  'corporativo',
  'cha_bebe',
  'beneficente',
]);

export const DEFAULT_AI_SETTINGS: AISettings = {
  showman_enabled: true,
  personality: 'tv_classico',
  ticker_enabled: true,
  voice_commands_enabled: false,
  speak_commentary: false,
  event_theme: 'classico',
  event_subtitle: '',
  event_honoree: '',
  current_prize: '',
  ollama_enabled: false,
  ollama_url: 'http://127.0.0.1:11434',
  ollama_model: 'gemma3:4b',
  wake_word_enabled: true,
  wake_word: 'locutor',
  live_vision_enabled: false,
  live_vision_speak: false,
  noise_gate: 0.004,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidBallNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= TOTAL_NUMBERS;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function createShuffledDeck(exclude?: ReadonlySet<number>): number[] {
  const deck: number[] = [];
  for (let n = 1; n <= TOTAL_NUMBERS; n += 1) {
    if (!exclude || !exclude.has(n)) {
      deck.push(n);
    }
  }
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function defaultCustomPattern(): boolean[][] {
  return [
    [true, true, true, true, true],
    [true, false, false, false, true],
    [true, false, true, false, true],
    [true, false, false, false, true],
    [true, true, true, true, true],
  ];
}

function normalizeCustomPattern(raw: unknown): boolean[][] {
  if (
    Array.isArray(raw) &&
    raw.length === 5 &&
    raw.every((row) => Array.isArray(row) && row.length === 5)
  ) {
    return raw.map((row) => (row as unknown[]).map((cell) => Boolean(cell)));
  }
  return defaultCustomPattern();
}

function dedupeValidNumbers(input: unknown, exclude?: ReadonlySet<number>): number[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<number>(exclude);
  const result: number[] = [];
  for (const item of input) {
    if (isValidBallNumber(item) && !seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
}

function normalizePedraMaior(raw: unknown): PedraMaiorState {
  const obj = isPlainObject(raw) ? raw : {};

  const step: PedraMaiorState['step'] =
    typeof obj.step === 'string' && VALID_PEDRA_STEPS.has(obj.step as PedraMaiorState['step'])
      ? (obj.step as PedraMaiorState['step'])
      : 'count';

  const count_text = typeof obj.count_text === 'string' ? obj.count_text.slice(0, 16) : '';
  const names = Array.isArray(obj.names)
    ? obj.names.map((n) => (typeof n === 'string' ? n.slice(0, 64) : ''))
    : [];
  const results = Array.isArray(obj.results)
    ? obj.results.map((r) => (isValidBallNumber(r) ? r : null))
    : [];

  const remaining = Array.isArray(obj.remaining)
    ? dedupeValidNumbers(obj.remaining)
    : createShuffledDeck();

  const last_number = isValidBallNumber(obj.last_number) ? obj.last_number : null;

  const normalized: PedraMaiorState = {
    step,
    count_text,
    names,
    results,
    remaining,
    last_number,
  };

  if (typeof obj.round === 'number' && Number.isInteger(obj.round) && obj.round >= 1) {
    normalized.round = obj.round;
  }

  if (Array.isArray(obj.tied_indices)) {
    const validIndices = obj.tied_indices.filter(
      (idx): idx is number => typeof idx === 'number' && Number.isInteger(idx) && idx >= 0,
    );
    normalized.tied_indices = validIndices;
  }

  return normalized;
}

function normalizeAISettings(raw: unknown): AISettings {
  const obj = isPlainObject(raw) ? raw : {};

  const personality: ShowmanPersonality =
    typeof obj.personality === 'string' && VALID_PERSONALITIES.has(obj.personality as ShowmanPersonality)
      ? (obj.personality as ShowmanPersonality)
      : DEFAULT_AI_SETTINGS.personality;

  const event_theme: EventThemeId =
    typeof obj.event_theme === 'string' && VALID_EVENT_THEMES.has(obj.event_theme as EventThemeId)
      ? (obj.event_theme as EventThemeId)
      : DEFAULT_AI_SETTINGS.event_theme;

  const validatedOllamaUrl =
    typeof obj.ollama_url === 'string' && obj.ollama_url.trim().length > 0
      ? normalizeLocalOllamaUrl(obj.ollama_url)
      : { ok: true as const, url: DEFAULT_AI_SETTINGS.ollama_url };

  const ollama_model =
    typeof obj.ollama_model === 'string' && obj.ollama_model.trim().length > 0
      ? obj.ollama_model.trim().slice(0, 128)
      : DEFAULT_AI_SETTINGS.ollama_model;

  const wake_word =
    typeof obj.wake_word === 'string' && obj.wake_word.trim().length > 0
      ? obj.wake_word.trim().slice(0, 32)
      : DEFAULT_AI_SETTINGS.wake_word;

  const noise_gate = clampNumber(obj.noise_gate, 0, 0.5, DEFAULT_AI_SETTINGS.noise_gate);

  return {
    showman_enabled:
      typeof obj.showman_enabled === 'boolean' ? obj.showman_enabled : DEFAULT_AI_SETTINGS.showman_enabled,
    personality,
    ticker_enabled:
      typeof obj.ticker_enabled === 'boolean' ? obj.ticker_enabled : DEFAULT_AI_SETTINGS.ticker_enabled,
    voice_commands_enabled:
      typeof obj.voice_commands_enabled === 'boolean'
        ? obj.voice_commands_enabled
        : DEFAULT_AI_SETTINGS.voice_commands_enabled,
    speak_commentary:
      typeof obj.speak_commentary === 'boolean'
        ? obj.speak_commentary
        : DEFAULT_AI_SETTINGS.speak_commentary,
    event_theme,
    event_subtitle:
      typeof obj.event_subtitle === 'string' ? obj.event_subtitle.trim().slice(0, 160) : '',
    event_honoree:
      typeof obj.event_honoree === 'string' ? obj.event_honoree.trim().slice(0, 120) : '',
    current_prize:
      typeof obj.current_prize === 'string' ? obj.current_prize.trim().slice(0, 160) : '',
    ollama_enabled:
      typeof obj.ollama_enabled === 'boolean' ? obj.ollama_enabled : DEFAULT_AI_SETTINGS.ollama_enabled,
    ollama_url: validatedOllamaUrl.ok ? validatedOllamaUrl.url : DEFAULT_AI_SETTINGS.ollama_url,
    ollama_model,
    wake_word_enabled:
      typeof obj.wake_word_enabled === 'boolean'
        ? obj.wake_word_enabled
        : DEFAULT_AI_SETTINGS.wake_word_enabled,
    wake_word,
    live_vision_enabled:
      typeof obj.live_vision_enabled === 'boolean'
        ? obj.live_vision_enabled
        : DEFAULT_AI_SETTINGS.live_vision_enabled,
    live_vision_speak:
      typeof obj.live_vision_speak === 'boolean'
        ? obj.live_vision_speak
        : DEFAULT_AI_SETTINGS.live_vision_speak,
    noise_gate,
  };
}

export function normalizeState(raw: unknown): BingoPersistedState {
  const obj = isPlainObject(raw) ? raw : {};

  const hasDrawn = Array.isArray(obj.drawn);
  const hasRemaining = Array.isArray(obj.remaining);

  const drawn = hasDrawn ? dedupeValidNumbers(obj.drawn) : [];
  const drawnSet = new Set<number>(drawn);

  let remaining: number[];
  if (hasRemaining) {
    remaining = dedupeValidNumbers(obj.remaining, drawnSet);
  } else {
    remaining = createShuffledDeck(drawnSet);
  }

  const pending =
    isValidBallNumber(obj.pending) && !drawnSet.has(obj.pending) ? obj.pending : null;

  const explicitFinished = typeof obj.finished === 'boolean' ? obj.finished : null;
  if (drawn.length === 0 && remaining.length === 0 && pending === null && explicitFinished !== true) {
    remaining = createShuffledDeck();
  }

  let current: number | null;
  if (isValidBallNumber(obj.current)) {
    current = obj.current;
  } else if (obj.current === null) {
    current = null;
  } else {
    current = drawn.length > 0 ? drawn[drawn.length - 1] : null;
  }

  const finished =
    explicitFinished !== null
      ? explicitFinished
      : remaining.length === 0 && pending === null && drawn.length >= TOTAL_NUMBERS;

  const auto_interval = clampNumber(obj.auto_interval, 1, 60, 5.0);
  const auto_elapsed = clampNumber(obj.auto_elapsed, 0, auto_interval, 0.0);

  const voice_id: VoiceId =
    typeof obj.voice_id === 'string' && VALID_VOICES.has(obj.voice_id as VoiceId)
      ? (obj.voice_id as VoiceId)
      : 'pt-BR-AntonioNeural';

  const globe_theme: GlobeTheme =
    typeof obj.globe_theme === 'string' && VALID_GLOBE_THEMES.has(obj.globe_theme as GlobeTheme)
      ? (obj.globe_theme as GlobeTheme)
      : 'classic_brass';

  const pattern_id: BingoPatternId =
    typeof obj.pattern_id === 'string' && VALID_PATTERNS.has(obj.pattern_id as BingoPatternId)
      ? (obj.pattern_id as BingoPatternId)
      : 'full_card';

  const card_seed =
    typeof obj.card_seed === 'string' && obj.card_seed.trim().length > 0
      ? obj.card_seed.trim().slice(0, 64)
      : 'BINGO-2026';

  const event_title =
    typeof obj.event_title === 'string' && obj.event_title.trim().length > 0
      ? obj.event_title.trim().slice(0, 120)
      : 'BINGO PRO';

  const round_number =
    typeof obj.round_number === 'number' && Number.isInteger(obj.round_number) && obj.round_number >= 1
      ? obj.round_number
      : 1;

  const round_configured =
    typeof obj.round_configured === 'boolean' ? obj.round_configured : drawn.length > 0;

  const total_prizes = Math.round(clampNumber(obj.total_prizes, 1, 20, 1));
  const current_prize_index = Math.round(clampNumber(obj.current_prize_index, 1, total_prizes, 1));

  return {
    remaining,
    drawn,
    current,
    pending,
    finished,
    narrator_enabled: typeof obj.narrator_enabled === 'boolean' ? obj.narrator_enabled : true,
    auto_mode: typeof obj.auto_mode === 'boolean' ? obj.auto_mode : false,
    auto_running: typeof obj.auto_running === 'boolean' ? obj.auto_running : false,
    auto_interval,
    auto_elapsed,
    pedra_maior: normalizePedraMaior(obj.pedra_maior),
    sfx_enabled: typeof obj.sfx_enabled === 'boolean' ? obj.sfx_enabled : true,
    volume: clampNumber(obj.volume, 0, 1, 0.85),
    voice_id,
    globe_theme,
    spin_duration: clampNumber(obj.spin_duration, 0.8, 10, 2.8),
    pattern_id,
    custom_pattern: normalizeCustomPattern(obj.custom_pattern),
    card_seed,
    event_title,
    round_number,
    round_configured,
    total_prizes,
    current_prize_index,
    ai: normalizeAISettings(obj.ai),
  };
}

function loadStateFromDisk(): BingoPersistedState {
  try {
    if (!fs.existsSync(STATE_FILE)) {
      return normalizeState({});
    }
    const rawText = fs.readFileSync(STATE_FILE, 'utf-8');
    if (!rawText.trim()) {
      return normalizeState({});
    }
    const parsed: unknown = JSON.parse(rawText);
    return normalizeState(parsed);
  } catch (err) {
    console.warn(`[state] Failed to read ${STATE_FILE}, falling back to default state:`, err);
    return normalizeState({});
  }
}

function saveStateAtomically(state: BingoPersistedState): void {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  const tmpFile = `${STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
  const payload = `${JSON.stringify(state, null, 2)}\n`;
  try {
    fs.writeFileSync(tmpFile, payload, { encoding: 'utf-8', mode: 0o644 });
    fs.renameSync(tmpFile, STATE_FILE);
  } catch (err) {
    try {
      if (fs.existsSync(tmpFile)) {
        fs.unlinkSync(tmpFile);
      }
    } catch {
      // ignore cleanup errors
    }
    throw err;
  }
}

// --- macOS `say` TTS process management ---

let activeSayProcess: ChildProcess | null = null;
let activeSayResolve: ((interrupted: boolean) => void) | null = null;

function stopCurrentSay(): void {
  const proc = activeSayProcess;
  const resolve = activeSayResolve;
  activeSayProcess = null;
  activeSayResolve = null;

  if (proc && !proc.killed) {
    try {
      proc.kill('SIGTERM');
    } catch {
      // process may already have exited
    }
  }
  if (resolve) {
    resolve(true);
  }
}

function sanitizeSayText(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const cleaned = input
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
  return cleaned.length > 0 ? cleaned : null;
}

function sanitizeSayVoice(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.startsWith('-')) return null;
  // Allow standard macOS voice names such as "Luciana" or "Eddy (Português (Brasil))"
  if (!/^[A-Za-zÀ-ÿ0-9 _().-]{1,64}$/.test(trimmed)) return null;
  return trimmed;
}

function getNetworkInfo() {
  const interfaces = os.networkInterfaces();
  const candidates: Array<{ name: string; address: string; priority: number }> = [];

  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (entry.address.startsWith('169.254.')) continue; // skip link-local

      let priority = 10;
      if (name === 'en0') priority = 0;
      else if (name === 'en1') priority = 1;
      else if (name.startsWith('en')) priority = 2;
      else if (
        entry.address.startsWith('192.168.') ||
        entry.address.startsWith('10.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(entry.address)
      ) {
        priority = 5;
      }

      candidates.push({ name, address: entry.address, priority });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority || a.address.localeCompare(b.address));
  const seen = new Set<string>();
  const lanUrls: string[] = [];
  for (const item of candidates) {
    if (!seen.has(item.address)) {
      seen.add(item.address);
      lanUrls.push(`http://${item.address}:${PORT}/tv`);
    }
  }

  const localUrl = `http://127.0.0.1:${PORT}`;
  const tvUrl = `http://127.0.0.1:${PORT}/tv`;

  return {
    port: PORT,
    localUrl,
    tvUrl,
    lanUrls,
  };
}

// --- Express App ---

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '12mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, version: SERVER_VERSION });
});

// Network info for dual-screen / Smart TV / iPad LAN connections
app.get('/api/network-info', (_req: Request, res: Response) => {
  res.json(getNetworkInfo());
});

// Load persisted state (backwards compatible with legacy state.json)
app.get('/api/state', (_req: Request, res: Response) => {
  const state = loadStateFromDisk();
  res.json(state);
});

// Validate, normalize, and atomically save state
app.put('/api/state', (req: Request, res: Response) => {
  if (!isPlainObject(req.body)) {
    res.status(400).json({ ok: false, error: 'Invalid state payload: expected JSON object' });
    return;
  }

  try {
    const normalized = normalizeState(req.body);
    saveStateAtomically(normalized);
    res.json({ ok: true, state: normalized });
  } catch (err) {
    console.error('[state] Failed to persist state:', err);
    res.status(500).json({ ok: false, error: 'Failed to save state' });
  }
});

// Optional macOS `say` fallback TTS (injection-safe: spawn with shell: false and `--` delimiter)
app.post('/api/say', (req: Request, res: Response) => {
  if (process.platform !== 'darwin') {
    res.status(501).json({ ok: false, error: 'macOS say is only available on darwin' });
    return;
  }

  const body = isPlainObject(req.body) ? req.body : {};
  const text = sanitizeSayText(body.text);
  if (!text) {
    res.status(400).json({ ok: false, error: 'Missing or invalid text' });
    return;
  }

  const voice = sanitizeSayVoice(body.voice) ?? 'Luciana';
  const args: string[] = ['-v', voice];

  if (typeof body.rate === 'number' && Number.isFinite(body.rate)) {
    const rate = Math.round(clampNumber(body.rate, 80, 400, 180));
    args.push('-r', String(rate));
  }

  args.push('--', text);

  stopCurrentSay();

  const child = spawn('say', args, {
    shell: false,
    stdio: 'ignore',
  });

  activeSayProcess = child;

  let settled = false;
  const finish = (status: number, payload: Record<string, unknown>) => {
    if (settled) return;
    settled = true;
    if (activeSayProcess === child) {
      activeSayProcess = null;
      activeSayResolve = null;
    }
    if (!res.headersSent) {
      res.status(status).json(payload);
    }
  };

  activeSayResolve = (interrupted: boolean) => {
    finish(200, { ok: true, interrupted });
  };

  child.on('error', (err) => {
    console.error('[say] Failed to spawn say process:', err);
    finish(500, { ok: false, error: 'Failed to start speech synthesis' });
  });

  child.on('exit', (code, signal) => {
    if (signal === 'SIGTERM' || signal === 'SIGKILL') {
      finish(200, { ok: true, interrupted: true });
      return;
    }
    if (code === 0) {
      finish(200, { ok: true, interrupted: false });
    } else {
      finish(500, { ok: false, error: `say exited with code ${code ?? 'unknown'}` });
    }
  });
});

app.post('/api/say/stop', (_req: Request, res: Response) => {
  stopCurrentSay();
  res.json({ ok: true });
});

// 100% offline Apple Vision Bingo Card OCR
app.post('/api/ocr/card', async (req: Request, res: Response) => {
  if (process.platform !== 'darwin') {
    res.status(501).json({
      ok: false,
      grid: [
        [null, null, null, null, null],
        [null, null, null, null, null],
        [null, null, 0, null, null],
        [null, null, null, null, null],
        [null, null, null, null, null],
      ],
      confidences: [
        [0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0],
        [0, 0, 1, 0, 0],
        [0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0],
      ],
      detectedCount: 0,
      rawTokens: [],
      engine: 'apple-vision-offline',
      elapsedMs: 0,
      error: 'Apple Vision OCR is only available on macOS',
    });
    return;
  }

  const body = isPlainObject(req.body) ? req.body : {};
  if (typeof body.imageBase64 !== 'string' || body.imageBase64.trim().length === 0) {
    res.status(400).json({
      ok: false,
      grid: [
        [null, null, null, null, null],
        [null, null, null, null, null],
        [null, null, 0, null, null],
        [null, null, null, null, null],
        [null, null, null, null, null],
      ],
      confidences: [
        [0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0],
        [0, 0, 1, 0, 0],
        [0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0],
      ],
      detectedCount: 0,
      rawTokens: [],
      engine: 'apple-vision-offline',
      elapsedMs: 0,
      error: 'Missing or invalid imageBase64',
    });
    return;
  }

  const result = await recognizeBingoCardFromBase64(body.imageBase64);
  res.json(result);
});

// 2-Layer 100% Offline Room Vision (Layer 1: Apple Vision Neural Engine, Layer 2: App-Managed Ollama gemma3:4b)
app.post('/api/vision/analyze', async (req: Request, res: Response) => {
  if (process.platform !== 'darwin') {
    res.status(501).json({
      ok: false,
      facesCount: 0,
      raisedHandsCount: 0,
      motionScore: 0,
      eventTag: 'none',
      elapsedMs: 0,
      visionMs: 0,
      error: 'Apple Vision Room Analyzer is only available on macOS',
    });
    return;
  }

  const body = isPlainObject(req.body) ? req.body : {};
  if (typeof body.imageBase64 !== 'string' || body.imageBase64.trim().length === 0) {
    res.status(400).json({
      ok: false,
      facesCount: 0,
      raisedHandsCount: 0,
      motionScore: 0,
      eventTag: 'none',
      elapsedMs: 0,
      visionMs: 0,
      error: 'Missing or invalid imageBase64',
    });
    return;
  }

  const rawCtx = isPlainObject(body.gameContext) ? body.gameContext : undefined;
  const gameContext = rawCtx
    ? {
        drawnCount: typeof rawCtx.drawnCount === 'number' ? rawCtx.drawnCount : undefined,
        lastBall: typeof rawCtx.lastBall === 'string' ? rawCtx.lastBall : undefined,
        eventTitle: typeof rawCtx.eventTitle === 'string' ? rawCtx.eventTitle : undefined,
        prize: typeof rawCtx.prize === 'string' ? rawCtx.prize : undefined,
      }
    : undefined;

  const snapshot = await analyzeRoomFrame({
    imageBase64: body.imageBase64,
    motionScore: typeof body.motionScore === 'number' ? body.motionScore : undefined,
    forceOllama: body.forceOllama === true,
    ollamaEnabled: typeof body.ollamaEnabled === 'boolean' ? body.ollamaEnabled : undefined,
    ollamaUrl: typeof body.ollamaUrl === 'string' ? body.ollamaUrl : undefined,
    ollamaModel: typeof body.ollamaModel === 'string' ? body.ollamaModel : undefined,
    gameContext,
  });

  res.json(snapshot);
});

// 100% Offline Neural Piper TTS (pt-BR)
function sanitizePiperText(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const cleaned = input
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
  return cleaned.length > 0 ? cleaned : null;
}

app.post('/api/tts/piper', async (req: Request, res: Response) => {
  const body = isPlainObject(req.body) ? req.body : {};
  const text = sanitizePiperText(body.text);
  if (!text) {
    res.status(400).json({ ok: false, error: 'Missing or invalid text' });
    return;
  }

  if (!fs.existsSync(VENV_PYTHON) || !fs.existsSync(PIPER_SCRIPT) || !fs.existsSync(PIPER_MODEL_PATH)) {
    res.status(503).json({ ok: false, error: 'Offline Piper TTS model or Python environment not available' });
    return;
  }

  const tmpWavPath = path.join(os.tmpdir(), `bingo-piper-${crypto.randomUUID()}.wav`);
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(VENV_PYTHON, [PIPER_SCRIPT, '--model', PIPER_MODEL_PATH, '--output', tmpWavPath], {
        cwd: PROJECT_ROOT,
        shell: false,
        stdio: ['pipe', 'ignore', 'pipe'],
      });

      let stderr = '';
      child.stderr.on('data', (chunk: Buffer) => {
        if (stderr.length < 2048) {
          stderr += chunk.toString('utf-8');
        }
      });

      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        reject(new Error('Piper TTS timed out'));
      }, 10_000);

      child.once('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      child.once('exit', (code) => {
        clearTimeout(timer);
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(stderr.trim() || `Piper exited with code ${code ?? 'unknown'}`));
        }
      });

      child.stdin.on('error', () => {
        // ignore broken pipe if child exits early
      });
      child.stdin.end(text, 'utf-8');
    });

    const wavBuffer = await fsp.readFile(tmpWavPath);
    if (wavBuffer.length === 0) {
      res.status(500).json({ ok: false, error: 'Piper produced an empty WAV file' });
      return;
    }

    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(wavBuffer);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Piper TTS synthesis failed';
    console.error('[piper] Synthesis error:', message);
    if (!res.headersSent) {
      res.status(500).json({ ok: false, error: message });
    }
  } finally {
    await fsp.unlink(tmpWavPath).catch(() => {
      // ignore temp cleanup errors
    });
  }
});

// Check local-only Ollama availability & installed models (supports lazy autoStart of app-managed bin/ollama)
app.post('/api/ai/ollama/status', async (req: Request, res: Response) => {
  const body = isPlainObject(req.body) ? req.body : {};
  const url = typeof body.url === 'string' ? body.url : undefined;
  if (body.autoStart === true) {
    await ensureManagedOllamaRunning(url);
  }
  const status = await checkOllamaStatus(url);
  res.json(status);
});

// Proxy commentary generation to local Ollama with graceful offline fallback
app.post('/api/ai/commentary', async (req: Request, res: Response) => {
  const body = isPlainObject(req.body) ? req.body : {};
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';

  if (!prompt) {
    res.status(400).json({ ok: false, offlineFallback: true, error: 'Missing prompt' });
    return;
  }

  const url =
    typeof body.url === 'string' && body.url.trim().length > 0
      ? body.url.trim()
      : DEFAULT_AI_SETTINGS.ollama_url;
  const model =
    typeof body.model === 'string' && body.model.trim().length > 0
      ? body.model.trim()
      : DEFAULT_AI_SETTINGS.ollama_model;

  const result = await generateLocalCommentary(url, model, prompt);
  if (!result.ok) {
    res.json({ ok: false, offlineFallback: true, error: result.error });
    return;
  }

  res.json({ ok: true, text: result.text });
});

// Native macOS Window Controls (Minimize, Maximize/Zoom, Close) for Bingo Pro window
function runMacWindowAction(action: 'minimize' | 'maximize' | 'close', isTV = false): Promise<boolean> {
  if (process.platform !== 'darwin') return Promise.resolve(false);

  const portMatch = `:${PORT}`;
  const pathCheck = isTV
    ? `(u contains "${portMatch}/tv" or u contains "tv=1")`
    : `(u contains "${portMatch}" and u does not contain "${portMatch}/tv" and u does not contain "tv=1")`;

  const chromiumAction =
    action === 'minimize'
      ? 'set minimized of w to true'
      : action === 'maximize'
        ? 'set zoomed of w to (not zoomed of w)'
        : 'close w';

  const safariAction =
    action === 'minimize'
      ? 'set miniaturized of w to true'
      : action === 'maximize'
        ? 'set zoomed of w to (not zoomed of w)'
        : 'close w';

  const script = `
set didAct to false
repeat with appName in {"Google Chrome", "Brave Browser", "Microsoft Edge"}
  if not didAct and application appName is running then
    try
      tell application appName
        repeat with w in windows
          try
            set u to URL of active tab of w
            if ${pathCheck} then
              ${chromiumAction}
              set didAct to true
              exit repeat
            end if
          end try
        end repeat
        if not didAct then
          repeat with w in windows
            try
              set u to URL of active tab of w
              if u contains "${portMatch}" then
                ${chromiumAction}
                set didAct to true
                exit repeat
              end if
            end try
          end repeat
        end if
      end tell
    end try
  end if
end repeat
if not didAct and application "Safari" is running then
  try
    tell application "Safari"
      repeat with w in windows
        try
          set u to URL of current tab of w
          if u contains "${portMatch}" then
            ${safariAction}
            set didAct to true
            exit repeat
          end if
        end try
      end repeat
    end tell
  end try
end if
return didAct
`;

  return new Promise((resolve) => {
    execFile('osascript', ['-e', script], { timeout: 3000 }, (err, stdout) => {
      if (err) {
        resolve(false);
        return;
      }
      resolve(stdout.trim() === 'true');
    });
  });
}

app.post('/api/window/:action', async (req: Request, res: Response) => {
  const action = req.params.action;
  if (action !== 'minimize' && action !== 'maximize' && action !== 'close') {
    res.status(400).json({ ok: false, error: 'Invalid window action' });
    return;
  }
  const body = isPlainObject(req.body) ? req.body : {};
  const isTV = Boolean(body.isTV);
  if (action === 'close') {
    stopCurrentSay();
  }
  const handled = await runMacWindowAction(action, isTV);
  res.json({ ok: true, handled });
});

// Unknown API routes return JSON 404
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ ok: false, error: 'API endpoint not found' });
});

// Static assets: public/ (voices, icons, etc.) and dist/ (Vite production bundle)
app.use(express.static(PUBLIC_DIR));
app.use(express.static(DIST_DIR));

// SPA fallback for `/` and `/tv` (Express 5 compatible middleware, no `*` route pattern)
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    next();
    return;
  }
  if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
    next();
    return;
  }
  const indexHtml = path.join(DIST_DIR, 'index.html');
  if (fs.existsSync(indexHtml)) {
    res.sendFile(indexHtml);
    return;
  }
  next();
});

// --- HTTP + WebSocket Server ---

const server = http.createServer(app);

interface TrackedWebSocket extends WebSocket {
  isAlive?: boolean;
}

const wss = new WebSocketServer({ server, path: '/ws' });
let lastSyncPayload: TVSyncState | null = null;

function safeSend(client: WebSocket, message: WSMessage): void {
  if (client.readyState === WebSocket.OPEN) {
    try {
      client.send(JSON.stringify(message));
    } catch (err) {
      console.warn('[ws] Failed to send message:', err);
    }
  }
}

function broadcastToOthers(sender: WebSocket, rawOrMessage: string | WSMessage): void {
  const serialized = typeof rawOrMessage === 'string' ? rawOrMessage : JSON.stringify(rawOrMessage);
  for (const client of wss.clients) {
    if (client !== sender && client.readyState === WebSocket.OPEN) {
      try {
        client.send(serialized);
      } catch (err) {
        console.warn('[ws] Broadcast send failed:', err);
      }
    }
  }
}

wss.on('connection', (ws: TrackedWebSocket, req) => {
  ws.isAlive = true;

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  // Check if client identified itself as controller; otherwise (TV or unspecified) send latest sync
  let role = '';
  try {
    const parsedUrl = new URL(req.url ?? '/ws', `http://127.0.0.1:${PORT}`);
    role = parsedUrl.searchParams.get('role') ?? '';
  } catch {
    // ignore URL parse errors
  }

  if (role !== 'controller') {
    if (lastSyncPayload !== null) {
      safeSend(ws, { type: 'sync', payload: lastSyncPayload });
    } else {
      broadcastToOthers(ws, { type: 'request_sync' });
    }
  }

  ws.on('message', (data) => {
    let parsed: unknown;
    try {
      const text = typeof data === 'string' ? data : data.toString('utf-8');
      parsed = JSON.parse(text);
    } catch {
      return;
    }

    if (!isPlainObject(parsed) || typeof parsed.type !== 'string') {
      return;
    }

    const message = parsed as unknown as WSMessage;

    switch (message.type) {
      case 'sync': {
        if (isPlainObject(message.payload)) {
          lastSyncPayload = message.payload as TVSyncState;
          broadcastToOthers(ws, message);
        }
        break;
      }
      case 'draw_trigger':
      case 'pedra_draw_trigger': {
        if (isPlainObject(message.payload)) {
          broadcastToOthers(ws, message);
        }
        break;
      }
      case 'request_sync': {
        if (lastSyncPayload !== null) {
          safeSend(ws, { type: 'sync', payload: lastSyncPayload });
        }
        // Also ask connected controllers so the freshest live state is pushed
        broadcastToOthers(ws, { type: 'request_sync' });
        break;
      }
      default:
        break;
    }
  });

  ws.on('error', (err) => {
    console.warn('[ws] Client socket error:', err);
  });
});

// Periodic heartbeat to prune stale LAN / sleeping TV sockets
const heartbeatInterval = setInterval(() => {
  for (const rawClient of wss.clients) {
    const client = rawClient as TrackedWebSocket;
    if (client.isAlive === false) {
      client.terminate();
      continue;
    }
    client.isAlive = false;
    try {
      client.ping();
    } catch {
      client.terminate();
    }
  }
}, 30_000);
heartbeatInterval.unref();

wss.on('close', () => {
  clearInterval(heartbeatInterval);
});

function shutdown(signal: string): void {
  console.log(`[server] Received ${signal}, shutting down...`);
  stopCurrentSay();
  stopManagedOllama();
  clearInterval(heartbeatInterval);
  wss.close();
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

server.listen(PORT, HOST, () => {
  const net = getNetworkInfo();
  console.log(`[Bingo Pro Server v${SERVER_VERSION}] Listening on http://${HOST}:${PORT}`);
  console.log(`  Operator : ${net.localUrl}`);
  console.log(`  Local TV : ${net.tvUrl}`);
  if (net.lanUrls.length > 0) {
    console.log(`  LAN TV   : ${net.lanUrls.join(', ')}`);
  }
  console.log(`  State    : ${STATE_FILE}`);
});
