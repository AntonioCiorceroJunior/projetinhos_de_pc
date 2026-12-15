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
  normalizeEventManagementData,
} from '../src/utils/eventManagement.ts';
import {
  TOTAL_NUMBERS,
  type AISettings,
  type BingoPersistedState,
  type EventManagementData,
  type EventThemeId,
  type GlobeTheme,
  type PedraMaiorState,
  type ShowmanPersonality,
  type TVSyncState,
  type VoiceId,
  type WSMessage,
} from '../src/types.ts';
import {
  normalizeActivePatterns,
  normalizeCustomPattern,
} from '../src/utils/patterns.ts';
import {
  getLocalDateKey,
  normalizeCardBatch,
  normalizeEventLogo,
  normalizeGameMode,
  normalizeIntermission,
  normalizeNaLoucaInterval,
  normalizeNaLoucaTarget,
  normalizeOpeningMessage,
  normalizePrizes,
  normalizeRoundLabel,
  normalizeSponsors,
  resolveSmartRoundNumber,
  validateRemoteCommand,
} from '../src/utils/stageState.ts';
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

const STATE_DIR = process.env.BINGO_STATE_DIR?.trim()
  ? path.resolve(process.env.BINGO_STATE_DIR.trim())
  : path.join(os.homedir(), 'Library', 'Application Support', 'Bingo');
const STATE_FILE = path.join(STATE_DIR, 'state.json');
const EVENT_DATA_FILE = path.join(STATE_DIR, 'event-data.json');

const PORT = (() => {
  const parsed = Number.parseInt(process.env.PORT ?? '4173', 10);
  return Number.isFinite(parsed) && parsed > 0 && parsed < 65536 ? parsed : 4173;
})();
const HOST = '0.0.0.0';
const SERVER_VERSION = '2.1.0';

const VALID_GLOBE_THEMES = new Set<GlobeTheme>(['classic_brass', 'acrylic_tv', 'casino_royale']);
const VALID_VOICES = new Set<VoiceId>(['pt-BR-AntonioNeural', 'pt-BR-FranciscaNeural', 'system']);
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
  showman_enabled: false,
  personality: 'tv_classico',
  ticker_enabled: false,
  voice_commands_enabled: false,
  speak_commentary: false,
  event_theme: 'classico',
  event_subtitle: '',
  event_honoree: '',
  current_prize: '',
  ollama_enabled: false,
  ollama_url: 'http://127.0.0.1:11434',
  ollama_model: 'gemma3:4b',
  wake_word_enabled: false,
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

  const drawn = Array.isArray(obj.drawn) ? dedupeValidNumbers(obj.drawn) : [];
  const drawnSet = new Set<number>(drawn);

  // Always reconcile remaining against 1..75 \ drawn, preserving provided order when valid
  const providedRemaining = Array.isArray(obj.remaining)
    ? dedupeValidNumbers(obj.remaining, drawnSet)
    : [];
  const providedSet = new Set<number>(providedRemaining);
  const missingRemaining: number[] = [];
  for (let n = 1; n <= TOTAL_NUMBERS; n += 1) {
    if (!drawnSet.has(n) && !providedSet.has(n)) {
      missingRemaining.push(n);
    }
  }
  const remaining = [...providedRemaining, ...missingRemaining];

  const pending =
    isValidBallNumber(obj.pending) && !drawnSet.has(obj.pending) ? obj.pending : null;

  const explicitFinished = typeof obj.finished === 'boolean' ? obj.finished : null;

  let current: number | null;
  if (isValidBallNumber(obj.current) && drawnSet.has(obj.current)) {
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

  const active_patterns = normalizeActivePatterns(obj.active_patterns, obj.pattern_id);
  const pattern_id = active_patterns[0];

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

  const savedSessionDate =
    typeof obj.event_session_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.event_session_date.trim())
      ? obj.event_session_date.trim()
      : undefined;
  const todayKey = getLocalDateKey();
  const smartRound = resolveSmartRoundNumber({
    savedRoundNumber: round_number,
    savedSessionDate,
    todayKey,
    drawnCount: drawn.length,
    roundConfigured: round_configured,
  });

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
    spin_duration: clampNumber(obj.spin_duration, 1.8, 8, 3.4),
    active_patterns,
    pattern_id,
    custom_pattern: normalizeCustomPattern(obj.custom_pattern as boolean[][] | undefined),
    hdmi_keep_alive: typeof obj.hdmi_keep_alive === 'boolean' ? obj.hdmi_keep_alive : true,
    card_seed,
    event_title,
    round_number: smartRound,
    round_configured,
    total_prizes,
    current_prize_index,
    ai: normalizeAISettings(obj.ai),
    prizes: normalizePrizes(obj.prizes, total_prizes),
    event_logo: normalizeEventLogo(obj.event_logo),
    sponsors: normalizeSponsors(obj.sponsors),
    bgm_enabled: typeof obj.bgm_enabled === 'boolean' ? obj.bgm_enabled : false,
    bgm_volume: clampNumber(obj.bgm_volume, 0, 1, 0.25),
    intermission: normalizeIntermission(obj.intermission),
    card_batch: normalizeCardBatch(obj.card_batch, card_seed),
    game_mode: normalizeGameMode(obj.game_mode),
    na_louca_interval: normalizeNaLoucaInterval(obj.na_louca_interval),
    na_louca_target: normalizeNaLoucaTarget(obj.na_louca_target),
    round_label: normalizeRoundLabel(obj.round_label),
    is_extra_round: typeof obj.is_extra_round === 'boolean' ? obj.is_extra_round : false,
    opening_message: normalizeOpeningMessage(obj.opening_message),
    event_session_date: savedSessionDate ?? todayKey,
  };
}

function cleanupStaleTmpFiles(): void {
  try {
    if (!fs.existsSync(STATE_DIR)) return;
    const prefix = `${path.basename(STATE_FILE)}.`;
    for (const entry of fs.readdirSync(STATE_DIR)) {
      if (entry.startsWith(prefix) && entry.endsWith('.tmp')) {
        try {
          fs.unlinkSync(path.join(STATE_DIR, entry));
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore
  }
}

cleanupStaleTmpFiles();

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
    console.warn(`[state] Failed to read ${STATE_FILE}, backing up corrupt file and falling back to defaults:`, err);
    try {
      if (fs.existsSync(STATE_FILE)) {
        fs.copyFileSync(STATE_FILE, `${STATE_FILE}.corrupt.${Date.now()}.bak`);
      }
    } catch {
      // ignore backup failure
    }
    return normalizeState({});
  }
}

function writeJsonAtomically(targetFile: string, payloadObj: unknown): void {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  const tmpFile = `${targetFile}.${process.pid}.${crypto.randomUUID()}.tmp`;
  const payload = `${JSON.stringify(payloadObj, null, 2)}\n`;
  let fd: number | null = null;
  try {
    fd = fs.openSync(tmpFile, 'w', 0o644);
    fs.writeSync(fd, payload, 0, 'utf-8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpFile, targetFile);
  } catch (err) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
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

function saveStateAtomically(state: BingoPersistedState): void {
  writeJsonAtomically(STATE_FILE, state);
}

function loadEventDataFromDisk(): EventManagementData {
  try {
    if (!fs.existsSync(EVENT_DATA_FILE)) {
      return normalizeEventManagementData({});
    }
    const rawText = fs.readFileSync(EVENT_DATA_FILE, 'utf-8');
    if (!rawText.trim()) {
      return normalizeEventManagementData({});
    }
    const parsed: unknown = JSON.parse(rawText);
    return normalizeEventManagementData(parsed);
  } catch (err) {
    console.warn(`[event-data] Failed to read ${EVENT_DATA_FILE}, falling back to defaults:`, err);
    return normalizeEventManagementData({});
  }
}

function saveEventDataAtomically(data: EventManagementData): void {
  writeJsonAtomically(EVENT_DATA_FILE, data);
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
  const lanRemoteUrls: string[] = [];
  for (const item of candidates) {
    if (!seen.has(item.address)) {
      seen.add(item.address);
      lanUrls.push(`http://${item.address}:${PORT}/tv`);
      lanRemoteUrls.push(`http://${item.address}:${PORT}/remote`);
    }
  }

  const localUrl = `http://127.0.0.1:${PORT}`;
  const tvUrl = `http://127.0.0.1:${PORT}/tv`;
  const remoteUrl = `http://127.0.0.1:${PORT}/remote`;

  return {
    port: PORT,
    localUrl,
    tvUrl,
    remoteUrl,
    lanUrls,
    lanRemoteUrls,
  };
}

// --- Express App ---

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '12mb' }));

const activeChildProcesses = new Set<ChildProcess>();
const piperWavCache = new Map<string, Buffer>();

function sanitizePin(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return /^\d{4}$/.test(trimmed) ? trimmed : null;
}

let remotePin = sanitizePin(process.env.BINGO_REMOTE_PIN) ?? String(crypto.randomInt(1000, 10000));
const remotePinAttempts = new Map<string, { count: number; resetAt: number }>();

function verifyPinTimingSafe(candidate: unknown): boolean {
  const clean = sanitizePin(candidate);
  if (!clean) return false;
  const a = Buffer.from(clean, 'utf8');
  const b = Buffer.from(remotePin, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function checkRemotePinRateLimit(ip: string | undefined): boolean {
  const key = ip || 'unknown';
  const now = Date.now();
  const entry = remotePinAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    remotePinAttempts.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 20) {
    return false;
  }
  entry.count += 1;
  return true;
}

function isLocalAddress(ip: string | undefined): boolean {
  if (!ip) return false;
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function requireLocalhost(req: Request, res: Response, next: NextFunction): void {
  const remote = req.socket?.remoteAddress;
  if (!isLocalAddress(remote)) {
    res.status(403).json({ ok: false, error: 'Acesso restrito ao computador operador local.' });
    return;
  }
  next();
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, version: SERVER_VERSION });
});

// Network info for dual-screen / Smart TV / iPad LAN connections
app.get('/api/network-info', (_req: Request, res: Response) => {
  res.json(getNetworkInfo());
});

// Remote control info & PIN management
app.get('/api/remote/info', requireLocalhost, (_req: Request, res: Response) => {
  const net = getNetworkInfo();
  res.json({
    pin: remotePin,
    remoteUrl: net.remoteUrl,
    lanRemoteUrls: net.lanRemoteUrls,
    connectedCount: countRemoteClients(),
  });
});

app.post('/api/remote/pin', requireLocalhost, (req: Request, res: Response) => {
  const body = isPlainObject(req.body) ? req.body : {};
  const requestedPin = body.pin !== undefined ? sanitizePin(body.pin) : null;
  if (body.pin !== undefined && !requestedPin) {
    res.status(400).json({ ok: false, error: 'O PIN deve ter exatamente 4 dígitos.' });
    return;
  }
  remotePin = requestedPin ?? String(crypto.randomInt(1000, 10000));
  for (const client of wss.clients) {
    const tracked = client as TrackedWebSocket;
    if (tracked.role === 'remote' && tracked.readyState === WebSocket.OPEN) {
      try {
        tracked.close(4002, 'PIN alterado pelo operador');
      } catch {
        // ignore
      }
    }
  }
  broadcastRemoteClientCount();
  res.json({ ok: true, pin: remotePin });
});

app.post('/api/remote/verify-pin', (req: Request, res: Response) => {
  if (!checkRemotePinRateLimit(req.socket?.remoteAddress)) {
    res.status(429).json({ ok: false, error: 'Muitas tentativas. Aguarde 1 minuto.' });
    return;
  }
  const body = isPlainObject(req.body) ? req.body : {};
  if (!verifyPinTimingSafe(body.pin)) {
    res.status(401).json({ ok: false, error: 'PIN incorreto.' });
    return;
  }
  res.json({ ok: true });
});

// Load persisted state (backwards compatible with legacy state.json)
app.get('/api/state', (_req: Request, res: Response) => {
  const state = loadStateFromDisk();
  res.json(state);
});

// Validate, normalize, and atomically save state (Operator local only)
app.put('/api/state', requireLocalhost, (req: Request, res: Response) => {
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

// Event management persistence (winners, combos, expenses, PIX keys, audit log)
app.get('/api/event-data', requireLocalhost, (_req: Request, res: Response) => {
  res.json(loadEventDataFromDisk());
});

app.put('/api/event-data', requireLocalhost, (req: Request, res: Response) => {
  if (!isPlainObject(req.body)) {
    res.status(400).json({ ok: false, error: 'Invalid event-data payload: expected JSON object' });
    return;
  }

  try {
    const normalized = normalizeEventManagementData(req.body);
    saveEventDataAtomically(normalized);
    res.json({ ok: true, data: normalized });
  } catch (err) {
    console.error('[event-data] Failed to persist event data:', err);
    res.status(500).json({ ok: false, error: 'Failed to save event data' });
  }
});

// Optional macOS `say` fallback TTS (injection-safe: spawn with shell: false and `--` delimiter)
app.post('/api/say', requireLocalhost, (req: Request, res: Response) => {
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
  const vol = clampNumber(body.volume, 0, 1, 0.85);
  const args: string[] = ['-v', voice];

  if (typeof body.rate === 'number' && Number.isFinite(body.rate)) {
    const rate = Math.round(clampNumber(body.rate, 80, 400, 180));
    args.push('-r', String(rate));
  }

  // Embedded speech controls apply app volume & brief lead-in silence for HDMI receivers
  const spokenPayload = `[[volm ${vol.toFixed(2)}]] [[slnc 180]] ${text}`;
  args.push('--', spokenPayload);

  stopCurrentSay();

  const child = spawn('say', args, {
    shell: false,
    stdio: ['ignore', 'ignore', 'pipe'],
  });

  activeSayProcess = child;
  activeChildProcesses.add(child);
  let stderr = '';
  child.stderr?.on('data', (chunk: Buffer) => {
    if (stderr.length < 1024) stderr += chunk.toString('utf-8');
  });

  let settled = false;
  const finish = (status: number, payload: Record<string, unknown>) => {
    if (settled) return;
    settled = true;
    activeChildProcesses.delete(child);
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
      console.error(`[say] Exited with code ${code ?? 'unknown'}:`, stderr.trim());
      finish(500, { ok: false, error: `say exited with code ${code ?? 'unknown'}` });
    }
  });
});

app.post('/api/say/stop', requireLocalhost, (_req: Request, res: Response) => {
  stopCurrentSay();
  res.json({ ok: true });
});

// 100% offline Apple Vision Bingo Card OCR
app.post('/api/ocr/card', requireLocalhost, async (req: Request, res: Response) => {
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
app.post('/api/vision/analyze', requireLocalhost, async (req: Request, res: Response) => {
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
  const currentBallStr =
    typeof rawCtx?.currentBall === 'number'
      ? String(rawCtx.currentBall)
      : typeof rawCtx?.currentBall === 'string'
        ? rawCtx.currentBall
        : typeof rawCtx?.lastBall === 'string'
          ? rawCtx.lastBall
          : undefined;
  const gameContext = rawCtx
    ? {
        drawnCount: typeof rawCtx.drawnCount === 'number' ? rawCtx.drawnCount : undefined,
        lastBall: currentBallStr,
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

app.post('/api/tts/piper', requireLocalhost, async (req: Request, res: Response) => {
  const body = isPlainObject(req.body) ? req.body : {};
  const text = sanitizePiperText(body.text);
  if (!text) {
    res.status(400).json({ ok: false, error: 'Missing or invalid text' });
    return;
  }

  const cachedWav = piperWavCache.get(text);
  if (cachedWav) {
    piperWavCache.delete(text);
    piperWavCache.set(text, cachedWav);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(cachedWav);
    return;
  }

  if (!fs.existsSync(VENV_PYTHON) || !fs.existsSync(PIPER_SCRIPT) || !fs.existsSync(PIPER_MODEL_PATH)) {
    res.status(503).json({ ok: false, error: 'Offline Piper TTS model or Python environment not available' });
    return;
  }

  const tmpWavPath = path.join(os.tmpdir(), `bingo-piper-${crypto.randomUUID()}.wav`);
  let childProc: ChildProcess | null = null;
  let aborted = false;

  const onReqClose = () => {
    aborted = true;
    if (childProc && !childProc.killed && childProc.exitCode === null) {
      try {
        childProc.kill('SIGKILL');
      } catch {}
    }
  };
  req.on('close', onReqClose);

  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(VENV_PYTHON, [PIPER_SCRIPT, '--model', PIPER_MODEL_PATH, '--output', tmpWavPath], {
        cwd: PROJECT_ROOT,
        shell: false,
        stdio: ['pipe', 'ignore', 'pipe'],
      });
      childProc = child;
      activeChildProcesses.add(child);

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
        activeChildProcesses.delete(child);
        reject(err);
      });

      child.once('exit', (code) => {
        clearTimeout(timer);
        activeChildProcesses.delete(child);
        if (aborted) {
          reject(new Error('Piper TTS aborted by client'));
          return;
        }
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

    if (aborted) return;

    const wavBuffer = await fsp.readFile(tmpWavPath);
    if (wavBuffer.length === 0) {
      res.status(500).json({ ok: false, error: 'Piper produced an empty WAV file' });
      return;
    }

    piperWavCache.set(text, wavBuffer);
    if (piperWavCache.size > 40) {
      const oldest = piperWavCache.keys().next().value;
      if (oldest) piperWavCache.delete(oldest);
    }

    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(wavBuffer);
  } catch (err) {
    if (aborted) return;
    const message = err instanceof Error ? err.message : 'Piper TTS synthesis failed';
    console.error('[piper] Synthesis error:', message);
    if (!res.headersSent) {
      res.status(500).json({ ok: false, error: message });
    }
  } finally {
    req.off('close', onReqClose);
    await fsp.unlink(tmpWavPath).catch(() => {
      // ignore temp cleanup errors
    });
  }
});

// Check local-only Ollama availability & installed models (supports lazy autoStart of app-managed bin/ollama)
app.post('/api/ai/ollama/status', requireLocalhost, async (req: Request, res: Response) => {
  const body = isPlainObject(req.body) ? req.body : {};
  const url = typeof body.url === 'string' ? body.url : undefined;
  if (body.autoStart === true) {
    await ensureManagedOllamaRunning(url);
  }
  const status = await checkOllamaStatus(url);
  res.json(status);
});

// Proxy commentary generation to local Ollama with graceful offline fallback
app.post('/api/ai/commentary', requireLocalhost, async (req: Request, res: Response) => {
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

app.post('/api/window/:action', requireLocalhost, async (req: Request, res: Response) => {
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

// Express JSON error middleware (handles invalid JSON, >12mb payloads, etc.)
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith('/api')) {
    const status = typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
    const message = err instanceof Error ? err.message : 'Internal server error';
    if (!res.headersSent) {
      res.status(status).json({ ok: false, error: message });
    }
    return;
  }
  next(err);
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
  role?: 'controller' | 'tv' | 'remote';
}

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 * 1024 });
let lastSyncPayload: TVSyncState | null = null;

function countTVClients(): number {
  let count = 0;
  for (const client of wss.clients) {
    const tracked = client as TrackedWebSocket;
    if (tracked.readyState === WebSocket.OPEN && tracked.role === 'tv') {
      count += 1;
    }
  }
  return count;
}

function countRemoteClients(): number {
  let count = 0;
  for (const client of wss.clients) {
    const tracked = client as TrackedWebSocket;
    if (tracked.readyState === WebSocket.OPEN && tracked.role === 'remote') {
      count += 1;
    }
  }
  return count;
}

function broadcastToControllers(message: WSMessage): void {
  const serialized = JSON.stringify(message);
  for (const client of wss.clients) {
    const tracked = client as TrackedWebSocket;
    if (tracked.readyState === WebSocket.OPEN && tracked.role === 'controller') {
      try {
        tracked.send(serialized);
      } catch {
        // ignore
      }
    }
  }
}

function broadcastTVClientCount(): void {
  broadcastToControllers({ type: 'tv_clients', payload: { count: countTVClients() } });
}

function broadcastRemoteClientCount(): void {
  broadcastToControllers({ type: 'remote_clients', payload: { count: countRemoteClients() } });
}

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

  // Only allow controller role from loopback host; remote requires valid PIN; others are TV viewers
  let requestedRole = '';
  let providedPin = '';
  try {
    const parsedUrl = new URL(req.url ?? '/ws', `http://127.0.0.1:${PORT}`);
    requestedRole = parsedUrl.searchParams.get('role') ?? '';
    providedPin = parsedUrl.searchParams.get('pin') ?? '';
  } catch {
    // ignore URL parse errors
  }

  const remoteIp = req.socket?.remoteAddress;
  if (requestedRole === 'remote') {
    if (!verifyPinTimingSafe(providedPin)) {
      ws.close(4001, 'PIN inválido');
      return;
    }
    ws.role = 'remote';
    if (lastSyncPayload !== null) {
      safeSend(ws, { type: 'sync', payload: lastSyncPayload });
    } else {
      broadcastToOthers(ws, { type: 'request_sync' });
    }
    broadcastRemoteClientCount();
  } else {
    ws.role = requestedRole === 'controller' && isLocalAddress(remoteIp) ? 'controller' : 'tv';

    if (ws.role === 'tv') {
      if (lastSyncPayload !== null) {
        safeSend(ws, { type: 'sync', payload: lastSyncPayload });
      } else {
        broadcastToOthers(ws, { type: 'request_sync' });
      }
      broadcastTVClientCount();
    } else {
      safeSend(ws, { type: 'tv_clients', payload: { count: countTVClients() } });
      safeSend(ws, { type: 'remote_clients', payload: { count: countRemoteClients() } });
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
        if (ws.role !== 'controller') return;
        if (isPlainObject(message.payload) && isPlainObject(message.payload.state)) {
          const normalizedPayload: TVSyncState = {
            ...(message.payload as TVSyncState),
            state: normalizeState(message.payload.state),
          };
          lastSyncPayload = normalizedPayload;
          broadcastToOthers(ws, { type: 'sync', payload: normalizedPayload });
        }
        break;
      }
      case 'draw_trigger':
      case 'pedra_draw_trigger': {
        if (ws.role !== 'controller') return;
        if (isPlainObject(message.payload)) {
          broadcastToOthers(ws, message);
        }
        break;
      }
      case 'remote_command': {
        if (ws.role !== 'remote') return;
        const cmd = validateRemoteCommand(message.payload);
        if (!cmd) return;
        let delivered = 0;
        const serialized = JSON.stringify({ type: 'remote_command', payload: cmd } satisfies WSMessage);
        for (const client of wss.clients) {
          const tracked = client as TrackedWebSocket;
          if (tracked.readyState === WebSocket.OPEN && tracked.role === 'controller') {
            try {
              tracked.send(serialized);
              delivered += 1;
            } catch {
              // ignore
            }
          }
        }
        if (delivered === 0) {
          safeSend(ws, {
            type: 'remote_ack',
            payload: { ok: false, action: cmd.action, message: 'Estúdio operador desconectado' },
          });
        } else {
          safeSend(ws, {
            type: 'remote_ack',
            payload: { ok: true, action: cmd.action },
          });
        }
        break;
      }
      case 'request_sync': {
        if (lastSyncPayload !== null) {
          safeSend(ws, { type: 'sync', payload: lastSyncPayload });
        }
        broadcastToOthers(ws, { type: 'request_sync' });
        break;
      }
      default:
        break;
    }
  });

  ws.on('close', () => {
    if (ws.role === 'tv') {
      broadcastTVClientCount();
    } else if (ws.role === 'remote') {
      broadcastRemoteClientCount();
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

let isShuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[server] Received ${signal}, shutting down...`);
  stopCurrentSay();
  for (const child of activeChildProcesses) {
    try {
      child.kill('SIGKILL');
    } catch {}
  }
  activeChildProcesses.clear();
  clearInterval(heartbeatInterval);

  const forceExit = setTimeout(() => process.exit(0), 3000);
  forceExit.unref();

  await stopManagedOllama();
  wss.close();
  server.close(() => {
    clearTimeout(forceExit);
    process.exit(0);
  });
}

process.on('SIGINT', () => { void shutdown('SIGINT'); });
process.on('SIGTERM', () => { void shutdown('SIGTERM'); });

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[server] Port ${PORT} is already in use (EADDRINUSE).`);
  } else {
    console.error('[server] HTTP server error:', err);
  }
  process.exit(1);
});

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
