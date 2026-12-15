import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../audio';
import {
  AISettings,
  AuditEventType,
  AuditLogEntry,
  BingoPatternId,
  BingoPersistedState,
  ComboSaleItem,
  EventManagementData,
  EventThemeId,
  ExpenseCategory,
  GameMode,
  GlobeTheme,
  IntermissionState,
  IssuedCardBatch,
  MiniGameState,
  MiniGameTab,
  numberToLetter,
  PEDRA_COUNT_MAX,
  PedraMaiorState,
  RemoteCommandPayload,
  RoundPrizeItem,
  ShowmanPersonality,
  SoundboardEffect,
  SponsorItem,
  TOTAL_NUMBERS,
  TVSyncState,
  VoiceId,
  WinnerRecord,
  WSMessage,
} from '../types';
import {
  DEFAULT_EVENT_MANAGEMENT_DATA,
  expireStaleReservations,
  generateComboBatch,
  MAX_AUDIT_ENTRIES,
  normalizeEventManagementData,
} from '../utils/eventManagement';
import { getEventTheme } from '../ai/eventThemes';
import {
  DEFAULT_CARD_BATCH,
  DEFAULT_INTERMISSION,
  DEFAULT_OPENING_MESSAGE,
  formatNaLoucaLabel,
  getCurrentPrizeInfo,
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
} from '../utils/stageState';
import { computePorUmaBolaStats } from '../utils/porUmaBola';
import {
  createBichoEntries,
  createNamesEntries,
  DEFAULT_MINI_GAME_STATE,
  pickNextNaLoucaPattern,
  pickRandomEligibleIndex,
} from '../utils/miniGames';
import {
  BUILTIN_PATTERN_IDS,
  createDefaultCustomPattern,
  formatActivePatternsSummary,
  getPatternSafe,
  normalizeActivePatterns,
  normalizeCustomPattern,
} from '../utils/patterns';

const LOCAL_STORAGE_KEY = 'bingo-pro-state-v1';
const EVENT_DATA_STORAGE_KEY = 'bingo-pro-event-data-v1';
const BROADCAST_CHANNEL_NAME = 'bingo-pro-sync';

export type CardsModalTab = 'verify_id' | 'generate' | 'scan' | 'manual';

export interface RoundSetupCustomOptions {
  roundNumber?: number;
  eventTitle?: string;
  eventSubtitle?: string;
  eventHonoree?: string;
  eventTheme?: EventThemeId;
  eventLogo?: string;
  roundLabel?: string;
  isExtraRound?: boolean;
  openingMessage?: string;
  gameMode?: GameMode;
  naLoucaInterval?: number;
  naLoucaTarget?: number;
}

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

function isValidPersonality(v: unknown): v is ShowmanPersonality {
  return v === 'tv_classico' || v === 'quermesse' || v === 'cassino' || v === 'divertido';
}

function isValidEventTheme(v: unknown): v is EventThemeId {
  return (
    v === 'classico' ||
    v === 'aniversario' ||
    v === 'festa_junina' ||
    v === 'natal' ||
    v === 'corporativo' ||
    v === 'cha_bebe' ||
    v === 'beneficente'
  );
}

export function normalizeAISettings(raw: unknown): AISettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_AI_SETTINGS };
  }
  const obj = raw as Partial<AISettings>;
  return {
    showman_enabled:
      typeof obj.showman_enabled === 'boolean' ? obj.showman_enabled : DEFAULT_AI_SETTINGS.showman_enabled,
    personality: isValidPersonality(obj.personality) ? obj.personality : DEFAULT_AI_SETTINGS.personality,
    ticker_enabled:
      typeof obj.ticker_enabled === 'boolean' ? obj.ticker_enabled : DEFAULT_AI_SETTINGS.ticker_enabled,
    voice_commands_enabled:
      typeof obj.voice_commands_enabled === 'boolean'
        ? obj.voice_commands_enabled
        : DEFAULT_AI_SETTINGS.voice_commands_enabled,
    speak_commentary:
      typeof obj.speak_commentary === 'boolean' ? obj.speak_commentary : DEFAULT_AI_SETTINGS.speak_commentary,
    event_theme: isValidEventTheme(obj.event_theme) ? obj.event_theme : DEFAULT_AI_SETTINGS.event_theme,
    event_subtitle: typeof obj.event_subtitle === 'string' ? obj.event_subtitle.slice(0, 80) : '',
    event_honoree: typeof obj.event_honoree === 'string' ? obj.event_honoree.slice(0, 60) : '',
    current_prize: typeof obj.current_prize === 'string' ? obj.current_prize.slice(0, 80) : '',
    ollama_enabled:
      typeof obj.ollama_enabled === 'boolean' ? obj.ollama_enabled : DEFAULT_AI_SETTINGS.ollama_enabled,
    ollama_url:
      typeof obj.ollama_url === 'string' && obj.ollama_url.trim().length > 0
        ? obj.ollama_url.trim().slice(0, 120)
        : DEFAULT_AI_SETTINGS.ollama_url,
    ollama_model:
      typeof obj.ollama_model === 'string' && obj.ollama_model.trim().length > 0
        ? obj.ollama_model.trim().slice(0, 80)
        : DEFAULT_AI_SETTINGS.ollama_model,
    wake_word_enabled:
      typeof obj.wake_word_enabled === 'boolean'
        ? obj.wake_word_enabled
        : DEFAULT_AI_SETTINGS.wake_word_enabled,
    wake_word:
      typeof obj.wake_word === 'string' && obj.wake_word.trim().length > 0
        ? obj.wake_word.trim().slice(0, 24)
        : DEFAULT_AI_SETTINGS.wake_word,
    live_vision_enabled:
      typeof obj.live_vision_enabled === 'boolean'
        ? obj.live_vision_enabled
        : DEFAULT_AI_SETTINGS.live_vision_enabled,
    live_vision_speak:
      typeof obj.live_vision_speak === 'boolean'
        ? obj.live_vision_speak
        : DEFAULT_AI_SETTINGS.live_vision_speak,
    noise_gate:
      typeof obj.noise_gate === 'number' && Number.isFinite(obj.noise_gate)
        ? Math.max(0, Math.min(0.25, Math.round(obj.noise_gate * 1000) / 1000))
        : DEFAULT_AI_SETTINGS.noise_gate,
  };
}

export interface PedraStatus {
  activeIndices: number[];
  nextIndex: number | null;
  highestNumber: number | null;
  leaderIndices: number[];
  allDrawn: boolean;
  winnerIndex: number | null;
  isTie: boolean;
  tiedWinners: number[];
}

export function createFullNumberPool(): number[] {
  return Array.from({ length: TOTAL_NUMBERS }, (_, i) => i + 1);
}

function shuffleArray<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createShuffledNumberPool(): number[] {
  return shuffleArray(createFullNumberPool());
}

export function createDefaultPedraMaior(): PedraMaiorState {
  return {
    step: 'count',
    count_text: '2',
    names: ['Participante 1', 'Participante 2'],
    results: [null, null],
    remaining: createShuffledNumberPool(),
    last_number: null,
    round: 1,
    tied_indices: [],
  };
}

export function createDefaultState(): BingoPersistedState {
  return {
    remaining: createShuffledNumberPool(),
    drawn: [],
    current: null,
    pending: null,
    finished: false,
    narrator_enabled: true,
    auto_mode: false,
    auto_running: false,
    auto_interval: 5.0,
    auto_elapsed: 0,
    pedra_maior: createDefaultPedraMaior(),
    sfx_enabled: true,
    volume: 0.85,
    voice_id: 'pt-BR-AntonioNeural',
    globe_theme: 'classic_brass',
    spin_duration: 3.4,
    active_patterns: ['full_card'],
    pattern_id: 'full_card',
    custom_pattern: createDefaultCustomPattern(),
    hdmi_keep_alive: true,
    card_seed: 'BINGO-2026',
    event_title: 'BINGO',
    round_number: 1,
    round_configured: false,
    total_prizes: 1,
    current_prize_index: 1,
    ai: { ...DEFAULT_AI_SETTINGS },
    prizes: normalizePrizes([], 1),
    event_logo: '',
    sponsors: [],
    bgm_enabled: false,
    bgm_volume: 0.25,
    intermission: { ...DEFAULT_INTERMISSION },
    card_batch: { ...DEFAULT_CARD_BATCH },
    game_mode: 'normal',
    na_louca_interval: 5,
    na_louca_target: 5,
    round_label: '',
    is_extra_round: false,
    opening_message: DEFAULT_OPENING_MESSAGE,
    event_session_date: getLocalDateKey(),
  };
}

function normalizeLoadedState(raw: unknown): BingoPersistedState {
  const defaults = createDefaultState();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Partial<BingoPersistedState>;

  const drawnSet = new Set<number>();
  const cleanDrawn: number[] = [];
  if (Array.isArray(obj.drawn)) {
    for (const n of obj.drawn) {
      if (typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= TOTAL_NUMBERS && !drawnSet.has(n)) {
        drawnSet.add(n);
        cleanDrawn.push(n);
      }
    }
  }

  let cleanRemaining = createFullNumberPool().filter((n) => !drawnSet.has(n));
  let current =
    typeof obj.current === 'number' && drawnSet.has(obj.current)
      ? obj.current
      : cleanDrawn.length > 0
      ? cleanDrawn[cleanDrawn.length - 1]
      : null;

  // Auto-recover interrupted two-phase pending draw
  const pending =
    typeof obj.pending === 'number' &&
    Number.isInteger(obj.pending) &&
    obj.pending >= 1 &&
    obj.pending <= TOTAL_NUMBERS
      ? obj.pending
      : null;

  if (pending !== null && !drawnSet.has(pending)) {
    drawnSet.add(pending);
    cleanDrawn.push(pending);
    cleanRemaining = cleanRemaining.filter((n) => n !== pending);
    current = pending;
  }

  const rawPm = obj.pedra_maior;
  const defaultPm = createDefaultPedraMaior();
  const names =
    rawPm && Array.isArray(rawPm.names) && rawPm.names.length > 0
      ? rawPm.names.slice(0, PEDRA_COUNT_MAX).map((s, i) => (typeof s === 'string' ? s : `Participante ${i + 1}`))
      : defaultPm.names;
  const results =
    rawPm && Array.isArray(rawPm.results)
      ? names.map((_, idx) => {
          const v = rawPm.results[idx];
          return typeof v === 'number' && v >= 1 && v <= TOTAL_NUMBERS ? v : null;
        })
      : names.map(() => null);
  const pmRemaining =
    rawPm && Array.isArray(rawPm.remaining)
      ? rawPm.remaining.filter((n) => typeof n === 'number' && n >= 1 && n <= TOTAL_NUMBERS)
      : createFullNumberPool();

  const pedra_maior: PedraMaiorState = {
    step:
      rawPm?.step === 'names' || rawPm?.step === 'order' || rawPm?.step === 'draw'
        ? rawPm.step
        : 'count',
    count_text: typeof rawPm?.count_text === 'string' ? rawPm.count_text : String(names.length),
    names,
    results,
    remaining: pmRemaining.length > 0 ? pmRemaining : createShuffledNumberPool(),
    last_number: typeof rawPm?.last_number === 'number' ? rawPm.last_number : null,
    round: typeof rawPm?.round === 'number' && rawPm.round >= 1 ? rawPm.round : 1,
    tied_indices: Array.isArray(rawPm?.tied_indices)
      ? rawPm.tied_indices.filter((i) => typeof i === 'number' && i >= 0 && i < names.length)
      : [],
  };

  const round_number =
    typeof obj.round_number === 'number' && Number.isInteger(obj.round_number) && obj.round_number >= 1
      ? obj.round_number
      : defaults.round_number;

  const round_configured =
    typeof obj.round_configured === 'boolean' ? obj.round_configured : cleanDrawn.length > 0;

  const savedSessionDate =
    typeof obj.event_session_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.event_session_date.trim())
      ? obj.event_session_date.trim()
      : undefined;
  const todayKey = getLocalDateKey();
  const smartRoundNumber = resolveSmartRoundNumber({
    savedRoundNumber: round_number,
    savedSessionDate,
    todayKey,
    drawnCount: cleanDrawn.length,
    roundConfigured: round_configured,
  });

  const total_prizes =
    typeof obj.total_prizes === 'number' && Number.isFinite(obj.total_prizes)
      ? Math.max(1, Math.min(20, Math.round(obj.total_prizes)))
      : defaults.total_prizes;

  const current_prize_index =
    typeof obj.current_prize_index === 'number' && Number.isFinite(obj.current_prize_index)
      ? Math.max(1, Math.min(total_prizes, Math.round(obj.current_prize_index)))
      : defaults.current_prize_index;

  const active_patterns = normalizeActivePatterns(obj.active_patterns, obj.pattern_id);

  return {
    remaining: cleanRemaining,
    drawn: cleanDrawn,
    current,
    pending: null,
    finished: cleanRemaining.length === 0,
    narrator_enabled: typeof obj.narrator_enabled === 'boolean' ? obj.narrator_enabled : defaults.narrator_enabled,
    auto_mode: typeof obj.auto_mode === 'boolean' ? obj.auto_mode : defaults.auto_mode,
    auto_running: false, // Never auto-resume immediately on reload
    auto_interval:
      typeof obj.auto_interval === 'number'
        ? Math.max(3, Math.min(10, obj.auto_interval))
        : defaults.auto_interval,
    auto_elapsed: 0,
    pedra_maior,
    sfx_enabled: typeof obj.sfx_enabled === 'boolean' ? obj.sfx_enabled : defaults.sfx_enabled,
    volume: typeof obj.volume === 'number' ? Math.max(0, Math.min(1, obj.volume)) : defaults.volume,
    voice_id:
      obj.voice_id === 'pt-BR-AntonioNeural' ||
      obj.voice_id === 'pt-BR-FranciscaNeural' ||
      obj.voice_id === 'system'
        ? obj.voice_id
        : defaults.voice_id,
    globe_theme:
      obj.globe_theme === 'classic_brass' ||
      obj.globe_theme === 'acrylic_tv' ||
      obj.globe_theme === 'casino_royale'
        ? obj.globe_theme
        : defaults.globe_theme,
    spin_duration:
      typeof obj.spin_duration === 'number'
        ? Math.max(2.5, Math.min(6.0, obj.spin_duration))
        : defaults.spin_duration,
    active_patterns,
    pattern_id: active_patterns[0],
    custom_pattern: normalizeCustomPattern(obj.custom_pattern),
    hdmi_keep_alive: typeof obj.hdmi_keep_alive === 'boolean' ? obj.hdmi_keep_alive : defaults.hdmi_keep_alive,
    card_seed: typeof obj.card_seed === 'string' && obj.card_seed.trim() ? obj.card_seed : defaults.card_seed,
    event_title:
      typeof obj.event_title === 'string' && obj.event_title.trim() ? obj.event_title : defaults.event_title,
    round_number: smartRoundNumber,
    round_configured,
    total_prizes,
    current_prize_index,
    ai: normalizeAISettings(obj.ai),
    prizes: normalizePrizes(obj.prizes, total_prizes),
    event_logo: normalizeEventLogo(obj.event_logo),
    sponsors: normalizeSponsors(obj.sponsors),
    bgm_enabled: typeof obj.bgm_enabled === 'boolean' ? obj.bgm_enabled : defaults.bgm_enabled,
    bgm_volume:
      typeof obj.bgm_volume === 'number' && Number.isFinite(obj.bgm_volume)
        ? Math.max(0, Math.min(1, obj.bgm_volume))
        : defaults.bgm_volume,
    intermission: normalizeIntermission(obj.intermission),
    card_batch: normalizeCardBatch(obj.card_batch, typeof obj.card_seed === 'string' ? obj.card_seed : defaults.card_seed),
    game_mode: normalizeGameMode(obj.game_mode),
    na_louca_interval: normalizeNaLoucaInterval(obj.na_louca_interval),
    na_louca_target: normalizeNaLoucaTarget(obj.na_louca_target),
    round_label: normalizeRoundLabel(obj.round_label),
    is_extra_round: typeof obj.is_extra_round === 'boolean' ? obj.is_extra_round : false,
    opening_message: normalizeOpeningMessage(obj.opening_message),
    event_session_date: savedSessionDate ?? todayKey,
  };
}

export function computePedraStatus(pm: PedraMaiorState): PedraStatus {
  const total = pm.names.length;
  const activeIndices =
    pm.tied_indices && pm.tied_indices.length > 0
      ? pm.tied_indices.filter((idx) => idx >= 0 && idx < total)
      : Array.from({ length: total }, (_, i) => i);

  let nextIndex: number | null = null;
  let highestNumber: number | null = null;

  for (const idx of activeIndices) {
    const val = pm.results[idx];
    if (val === null || val === undefined) {
      if (nextIndex === null) nextIndex = idx;
    } else if (highestNumber === null || val > highestNumber) {
      highestNumber = val;
    }
  }

  const leaderIndices =
    highestNumber === null
      ? []
      : activeIndices.filter((idx) => pm.results[idx] === highestNumber);

  const allDrawn = activeIndices.length > 0 && nextIndex === null;
  const winnerIndex = allDrawn && leaderIndices.length === 1 ? leaderIndices[0] : null;
  const isTie = allDrawn && leaderIndices.length > 1;
  const tiedWinners = isTie ? leaderIndices : [];

  return {
    activeIndices,
    nextIndex,
    highestNumber,
    leaderIndices,
    allDrawn,
    winnerIndex,
    isTie,
    tiedWinners,
  };
}

function saveToLocalStorage(state: BingoPersistedState): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function loadFromLocalStorage(): BingoPersistedState | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    return normalizeLoadedState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function useBingoStore(options: { isTV?: boolean } = {}) {
  const isTV = Boolean(options.isTV);

  const [state, setState] = useState<BingoPersistedState>(() => loadFromLocalStorage() ?? createDefaultState());
  const [hydrated, setHydrated] = useState(false);

  // Live draw states
  const [isDrawing, setIsDrawing] = useState(false);
  const [pendingNumber, setPendingNumber] = useState<number | null>(null);
  const [tvSpinDuration, setTvSpinDuration] = useState<number | null>(null);
  const [autoProgress, setAutoProgress] = useState(0);
  const [narratorSpeaking, setNarratorSpeaking] = useState(false);

  // Overlays & modals
  const [bingoOverlay, setBingoOverlay] = useState(false);
  const [bingoPrizeConfirmed, setBingoPrizeConfirmed] = useState(false);
  const resumeAutoAfterReviewRef = useRef(false);
  const resumeAutoAfterBingoRef = useRef(false);
  const [reviewOverlay, setReviewOverlay] = useState(false);
  const [reviewViewMode, setReviewViewMode] = useState<'grid' | 'order'>('grid');
  const [pedraOverlay, setPedraOverlay] = useState(false);
  const [cardsModalOpen, setCardsModalOpen] = useState(false);
  const [cardsModalTab, setCardsModalTab] = useState<CardsModalTab>('scan');
  const [verifyCardId, setVerifyCardId] = useState<string>('1');
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [intermissionModalOpen, setIntermissionModalOpen] = useState(false);
  const [eventManagementOpen, setEventManagementOpen] = useState(false);
  const [winnersWallOpen, setWinnersWallOpen] = useState(false);
  const [tvWinnersWallList, setTvWinnersWallList] = useState<WinnerRecord[]>([]);
  const [eventData, setEventData] = useState<EventManagementData>(() => {
    try {
      const raw = localStorage.getItem(EVENT_DATA_STORAGE_KEY);
      if (raw) return normalizeEventManagementData(JSON.parse(raw));
    } catch {}
    return DEFAULT_EVENT_MANAGEMENT_DATA;
  });
  const [miniGame, setMiniGame] = useState<MiniGameState>(DEFAULT_MINI_GAME_STATE);
  const [roundSetupManualOpen, setRoundSetupManualOpen] = useState(false);
  const [tvRoundSetupOpen, setTvRoundSetupOpen] = useState<boolean>(
    () => !state.round_configured && state.drawn.length === 0
  );

  const roundSetupOpen = isTV
    ? tvRoundSetupOpen
    : roundSetupManualOpen || (!state.round_configured && state.drawn.length === 0);

  // Pedra Maior live spin states
  const [pedraDrawing, setPedraDrawing] = useState(false);
  const [pedraPendingNumber, setPedraPendingNumber] = useState<number | null>(null);
  const [pedraCurrentIndex, setPedraCurrentIndex] = useState<number | null>(null);

  // Confirmation states & connection status
  const [resetArmed, setResetArmed] = useState(false);
  const [undoArmed, setUndoArmed] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [tvClientCount, setTvClientCount] = useState(0);
  const [remoteClientCount, setRemoteClientCount] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Refs for fresh closures
  const stateRef = useRef(state);
  stateRef.current = state;

  const roundSetupOpenRef = useRef(roundSetupOpen);
  roundSetupOpenRef.current = roundSetupOpen;

  const isDrawingRef = useRef(isDrawing);
  isDrawingRef.current = isDrawing;

  const pendingNumberRef = useRef(pendingNumber);
  pendingNumberRef.current = pendingNumber;

  const pedraDrawingRef = useRef(pedraDrawing);
  pedraDrawingRef.current = pedraDrawing;

  const pedraPendingRef = useRef(pedraPendingNumber);
  pedraPendingRef.current = pedraPendingNumber;

  const pedraCurrentIdxRef = useRef(pedraCurrentIndex);
  pedraCurrentIdxRef.current = pedraCurrentIndex;

  const drawSpeechSeqRef = useRef(0);
  const hasLocalMutationRef = useRef(false);
  const lastNonProgressSyncRef = useRef('');
  const lastProgressSentAtRef = useRef(0);
  const preMuteVolumeRef = useRef(0.85);
  const remoteDispatchRef = useRef<((cmd: RemoteCommandPayload) => void) | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const drawFallbackTimerRef = useRef<number | null>(null);
  const drawStaggerTimerRef = useRef<number | null>(null);
  const pedraFallbackTimerRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const eventSaveTimerRef = useRef<number | null>(null);
  const hasEventDataMutationRef = useRef(false);
  const eventDataRef = useRef(eventData);
  eventDataRef.current = eventData;
  const miniGameSpinTimerRef = useRef<number | null>(null);
  const miniGameRef = useRef(miniGame);
  miniGameRef.current = miniGame;

  const showToast = useCallback((msg: string, durationMs = 3000) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  // Clean up all timers on unmount
  useEffect(() => {
    return () => {
      if (drawFallbackTimerRef.current !== null) window.clearTimeout(drawFallbackTimerRef.current);
      if (drawStaggerTimerRef.current !== null) window.clearTimeout(drawStaggerTimerRef.current);
      if (pedraFallbackTimerRef.current !== null) window.clearTimeout(pedraFallbackTimerRef.current);
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      if (eventSaveTimerRef.current !== null) window.clearTimeout(eventSaveTimerRef.current);
      if (miniGameSpinTimerRef.current !== null) window.clearTimeout(miniGameSpinTimerRef.current);
    };
  }, []);

  // Sync audioEngine parameters whenever state changes (operator side only)
  useEffect(() => {
    if (isTV) return;
    audioEngine.setSfxEnabled(state.sfx_enabled);
    audioEngine.setNarratorEnabled(state.narrator_enabled);
    audioEngine.setVolume(state.volume);
    audioEngine.setVoice(state.voice_id);
    audioEngine.setHdmiKeepAlive(state.hdmi_keep_alive);
    audioEngine.setBgmEnabled(state.bgm_enabled);
    audioEngine.setBgmVolume(state.bgm_volume);
  }, [
    isTV,
    state.sfx_enabled,
    state.narrator_enabled,
    state.volume,
    state.voice_id,
    state.hdmi_keep_alive,
    state.bgm_enabled,
    state.bgm_volume,
  ]);

  // Apply selected event theme CSS variables across Studio and TV
  useEffect(() => {
    const theme = getEventTheme(state.ai.event_theme);
    const root = document.documentElement;
    root.style.setProperty('--event-accent', theme.accentHex);
    root.style.setProperty('--event-header', theme.headerHex);
    root.dataset.eventTheme = theme.id;
  }, [state.ai.event_theme]);

  // Listen to native macOS CoreAudio output device updates to keep diagnostics current
  useEffect(() => {
    if (isTV) return;
    const onDevices = (ev: Event) => {
      const detail = (ev as CustomEvent<Array<{ name?: string; isDefault?: boolean }>>).detail;
      if (Array.isArray(detail)) {
        const def = detail.find((d) => d?.isDefault);
        if (def?.name) {
          audioEngine.setOutputDeviceName(def.name);
        }
      }
    };
    window.addEventListener('bingo-audio-devices', onDevices);
    audioEngine.requestNativeAudioDevices();
    return () => window.removeEventListener('bingo-audio-devices', onDevices);
  }, [isTV]);

  // Persist state atomically to server + localStorage
  const persistState = useCallback(
    (nextState: BingoPersistedState, immediate = false) => {
      if (isTV) return;
      saveToLocalStorage(nextState);

      const sendPut = () => {
        fetch('/api/state', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextState),
        }).catch(() => {
          // Offline / Vite-only dev mode — localStorage already saved
        });
      };

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      if (immediate) {
        sendPut();
      } else {
        saveTimerRef.current = window.setTimeout(() => {
          saveTimerRef.current = null;
          sendPut();
        }, 120);
      }
    },
    [isTV]
  );

  const persistEventData = useCallback(
    (nextData: EventManagementData, immediate = false) => {
      if (isTV) return;
      try {
        localStorage.setItem(EVENT_DATA_STORAGE_KEY, JSON.stringify(nextData));
      } catch {}

      const sendPut = () => {
        fetch('/api/event-data', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextData),
        }).catch(() => {});
      };

      if (eventSaveTimerRef.current !== null) {
        window.clearTimeout(eventSaveTimerRef.current);
        eventSaveTimerRef.current = null;
      }

      if (immediate) {
        sendPut();
      } else {
        eventSaveTimerRef.current = window.setTimeout(() => {
          eventSaveTimerRef.current = null;
          sendPut();
        }, 180);
      }
    },
    [isTV]
  );

  const updateEventData = useCallback(
    (updater: (prev: EventManagementData) => EventManagementData, immediate = false) => {
      hasEventDataMutationRef.current = true;
      setEventData((prev) => {
        const next = updater(prev);
        eventDataRef.current = next;
        persistEventData(next, immediate);
        return next;
      });
    },
    [persistEventData]
  );

  const appendAudit = useCallback(
    (type: AuditEventType, summary: string, details?: string) => {
      if (isTV) return;
      const entry: AuditLogEntry = {
        id: `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        at: Date.now(),
        type,
        roundNumber: stateRef.current.round_number,
        summary: summary.slice(0, 140),
        ...(details ? { details: details.slice(0, 220) } : {}),
      };
      updateEventData((prev) => ({
        ...prev,
        auditLog: [entry, ...prev.auditLog].slice(0, MAX_AUDIT_ENTRIES),
      }));
    },
    [isTV, updateEventData]
  );

  // Build TVSyncState snapshot
  const buildSyncSnapshot = useCallback((): TVSyncState => {
    return {
      state: stateRef.current,
      isDrawing: isDrawingRef.current,
      pendingNumber: pendingNumberRef.current,
      bingoOverlay,
      bingoPrizeConfirmed: bingoOverlay && bingoPrizeConfirmed,
      reviewOverlay,
      reviewViewMode,
      pedraOverlay,
      pedraDrawing: pedraDrawingRef.current,
      pedraPendingNumber: pedraPendingRef.current,
      pedraCurrentIndex: pedraCurrentIdxRef.current,
      roundSetupOpen: roundSetupOpenRef.current,
      autoProgress,
      miniGame: miniGameRef.current,
      winnersWall: {
        active: winnersWallOpen,
        winners: eventDataRef.current.winners,
      },
    };
  }, [
    bingoOverlay,
    bingoPrizeConfirmed,
    reviewOverlay,
    reviewViewMode,
    pedraOverlay,
    autoProgress,
    miniGame,
    winnersWallOpen,
    eventData.winners,
  ]);

  const buildSyncSnapshotRef = useRef(buildSyncSnapshot);
  buildSyncSnapshotRef.current = buildSyncSnapshot;

  const sendMessage = useCallback((msg: WSMessage) => {
    const raw = JSON.stringify(msg);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(raw);
      } catch {
        // Ignore transient WS errors
      }
    }
    if (bcRef.current) {
      try {
        bcRef.current.postMessage(msg);
      } catch {
        // Ignore BroadcastChannel errors
      }
    }
  }, []);

  const broadcastSync = useCallback(() => {
    if (isTV) return;
    const snapshot = buildSyncSnapshotRef.current();
    const coreKey = JSON.stringify({ ...snapshot, autoProgress: 0 });
    const now = performance.now();
    // Throttle high-frequency autoProgress ticks to <= 4Hz so TV & WS stay lightweight
    if (coreKey === lastNonProgressSyncRef.current && now - lastProgressSentAtRef.current < 250) {
      return;
    }
    lastNonProgressSyncRef.current = coreKey;
    lastProgressSentAtRef.current = now;
    sendMessage({ type: 'sync', payload: snapshot });
  }, [isTV, sendMessage]);

  // Initial state hydration from /api/state (with localStorage fallback)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/state', { cache: 'no-store' });
        if (!res.ok) throw new Error('API unavailable');
        const json = await res.json();
        if (cancelled || hasLocalMutationRef.current) return;
        const normalized = normalizeLoadedState(json);
        const hadPending = Boolean(json && typeof json === 'object' && json.pending !== null && json.pending !== undefined);
        setState(normalized);
        if (isTV) {
          setTvRoundSetupOpen(!normalized.round_configured && normalized.drawn.length === 0);
        } else {
          saveToLocalStorage(normalized);
          if (hadPending) {
            persistState(normalized, true);
            showToast(`Sorteio anterior recuperado: bola ${normalized.current}`, 4000);
          }
        }
      } catch {
        if (cancelled || hasLocalMutationRef.current) return;
        const local = loadFromLocalStorage();
        if (local) {
          setState(local);
          if (isTV) {
            setTvRoundSetupOpen(!local.round_configured && local.drawn.length === 0);
          }
        }
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isTV, persistState, showToast]);

  // Hydrate event management data (winners, combos, expenses, audit log) on operator
  useEffect(() => {
    if (isTV) return;
    let cancelled = false;
    fetch('/api/event-data', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled && json && !hasEventDataMutationRef.current) {
          const norm = normalizeEventManagementData(json);
          setEventData(norm);
          try {
            localStorage.setItem(EVENT_DATA_STORAGE_KEY, JSON.stringify(norm));
          } catch {}
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isTV]);

  // Periodically expire timed-out combo reservations on operator
  useEffect(() => {
    if (isTV) return;
    const id = window.setInterval(() => {
      const hasReserved = eventDataRef.current.combos.some(
        (c) => c.status === 'reservado' && typeof c.reservedUntil === 'number'
      );
      if (!hasReserved) return;
      const { combos: nextCombos, expiredCount } = expireStaleReservations(eventDataRef.current.combos);
      if (expiredCount > 0) {
        updateEventData((prev) => ({ ...prev, combos: nextCombos }), true);
        showToast(`${expiredCount} reserva(s) de combo expiraram e voltaram para disponível.`, 3200);
      }
    }, 30_000);
    return () => window.clearInterval(id);
  }, [isTV, updateEventData, showToast]);

  // Handle incoming sync messages (both WS and BroadcastChannel)
  const handleIncomingMessage = useCallback(
    (msg: WSMessage) => {
      if (!msg || typeof msg !== 'object') return;

      if (!isTV) {
        if (msg.type === 'request_sync') {
          sendMessage({ type: 'sync', payload: buildSyncSnapshotRef.current() });
        } else if (msg.type === 'tv_clients' && msg.payload) {
          setTvClientCount(Math.max(0, Number(msg.payload.count) || 0));
        } else if (msg.type === 'remote_clients' && msg.payload) {
          setRemoteClientCount(Math.max(0, Number(msg.payload.count) || 0));
        } else if (msg.type === 'remote_command' && msg.payload) {
          remoteDispatchRef.current?.(msg.payload);
        }
        return;
      }

      // TV mode handlers
      if (msg.type === 'sync' && msg.payload) {
        const p = msg.payload;
        const incomingState = normalizeLoadedState(p.state);
        // Preserve TV's active globe spin reveal until TV's own 3D globe finishes rolling out
        const keepTvSpinReveal = isDrawingRef.current && !p.isDrawing;

        setState((prev) =>
          keepTvSpinReveal
            ? {
                ...incomingState,
                drawn: prev.drawn,
                remaining: prev.remaining,
                current: prev.current,
              }
            : incomingState
        );

        if (!keepTvSpinReveal) {
          setIsDrawing(p.isDrawing);
          setPendingNumber(p.pendingNumber);
          if (!p.isDrawing) setTvSpinDuration(null);
        }
        setBingoOverlay(p.bingoOverlay);
        setBingoPrizeConfirmed(p.bingoPrizeConfirmed === true);
        setReviewOverlay(p.reviewOverlay);
        if (p.reviewViewMode === 'grid' || p.reviewViewMode === 'order') {
          setReviewViewMode(p.reviewViewMode);
        }
        setPedraOverlay(p.pedraOverlay);
        setPedraDrawing(p.pedraDrawing);
        setPedraPendingNumber(p.pedraPendingNumber);
        setPedraCurrentIndex(p.pedraCurrentIndex);
        setTvRoundSetupOpen(
          typeof p.roundSetupOpen === 'boolean'
            ? p.roundSetupOpen
            : !incomingState.round_configured && incomingState.drawn.length === 0
        );
        setAutoProgress(p.autoProgress);
        if (p.miniGame) {
          setMiniGame(p.miniGame);
        }
        if (p.winnersWall) {
          setWinnersWallOpen(Boolean(p.winnersWall.active));
          setTvWinnersWallList(Array.isArray(p.winnersWall.winners) ? p.winnersWall.winners : []);
        }
      } else if (msg.type === 'draw_trigger' && msg.payload) {
        const dur = typeof msg.payload.spinDuration === 'number' ? msg.payload.spinDuration : 3.4;
        const target = msg.payload.targetNumber;
        setTvSpinDuration(dur);
        isDrawingRef.current = true;
        pendingNumberRef.current = target;
        setIsDrawing(true);
        setPendingNumber(target);
        setAutoProgress(0);
        if (drawFallbackTimerRef.current !== null) {
          window.clearTimeout(drawFallbackTimerRef.current);
        }
        drawFallbackTimerRef.current = window.setTimeout(() => {
          drawFallbackTimerRef.current = null;
          if (isDrawingRef.current && pendingNumberRef.current === target) {
            isDrawingRef.current = false;
            pendingNumberRef.current = null;
            setIsDrawing(false);
            setPendingNumber(null);
            setTvSpinDuration(null);
            setState((prev) => {
              const alreadyDrawn = prev.drawn.includes(target);
              const nextDrawn = alreadyDrawn ? prev.drawn : [...prev.drawn, target];
              const nextRemaining = prev.remaining.filter((n) => n !== target);
              return {
                ...prev,
                drawn: nextDrawn,
                remaining: nextRemaining,
                current: target,
                pending: null,
                finished: nextRemaining.length === 0,
              };
            });
          }
        }, Math.round((dur + 3.5) * 1000));
      } else if (msg.type === 'pedra_draw_trigger' && msg.payload) {
        setPedraOverlay(true);
        setPedraDrawing(true);
        setPedraPendingNumber(msg.payload.targetNumber);
        setPedraCurrentIndex(msg.payload.participantIndex);
      }
    },
    [isTV, sendMessage]
  );

  const handleIncomingRef = useRef(handleIncomingMessage);
  handleIncomingRef.current = handleIncomingMessage;

  // WebSocket + BroadcastChannel lifecycle (stable on [isTV] — never tears down during auto mode!)
  useEffect(() => {
    let closed = false;
    let reconnectDelay = 800;
    let reconnectTimer: number | null = null;

    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      bcRef.current = bc;
      bc.onmessage = (ev) => {
        handleIncomingRef.current(ev.data as WSMessage);
      };
      if (isTV) {
        bc.postMessage({ type: 'request_sync' } satisfies WSMessage);
      }
    }

    const connectWS = () => {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws?role=${isTV ? 'tv' : 'controller'}`;
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        reconnectDelay = 800;
        if (isTV) {
          try {
            ws.send(JSON.stringify({ type: 'request_sync' } satisfies WSMessage));
          } catch {}
        } else {
          try {
            ws.send(JSON.stringify({ type: 'sync', payload: buildSyncSnapshotRef.current() } satisfies WSMessage));
          } catch {}
        }
      };

      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as WSMessage;
          handleIncomingRef.current(parsed);
        } catch {
          // Ignore invalid payloads
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (wsRef.current === ws) wsRef.current = null;
        if (!closed) {
          reconnectTimer = window.setTimeout(connectWS, reconnectDelay);
          reconnectDelay = Math.min(8000, Math.floor(reconnectDelay * 1.6));
        }
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {}
      };
    };

    connectWS();

    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
        wsRef.current = null;
      }
      if (bcRef.current) {
        bcRef.current.close();
        bcRef.current = null;
      }
    };
  }, [isTV]);

  // Broadcast state updates to TV whenever key state changes
  useEffect(() => {
    if (!hydrated || isTV) return;
    broadcastSync();
  }, [
    hydrated,
    isTV,
    state,
    isDrawing,
    pendingNumber,
    bingoOverlay,
    bingoPrizeConfirmed,
    reviewOverlay,
    reviewViewMode,
    pedraOverlay,
    pedraDrawing,
    pedraPendingNumber,
    pedraCurrentIndex,
    roundSetupOpen,
    autoProgress,
    miniGame,
    winnersWallOpen,
    eventData.winners,
    broadcastSync,
  ]);

  // Fullscreen listener (browser Fullscreen API + native macOS WKWebView fullscreen bridge)
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const onNativeFs = (ev: Event) => {
      const detail = (ev as CustomEvent<{ isFullscreen?: boolean }>).detail;
      if (typeof detail?.isFullscreen === 'boolean') {
        setIsFullscreen(detail.isFullscreen);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('bingo-native-fullscreen', onNativeFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('bingo-native-fullscreen', onNativeFs);
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    const native = window.webkit?.messageHandlers?.bingoNative;
    if (native) {
      native.postMessage({ action: 'toggleExpand' });
      return;
    }
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  // Generic state updater helper
  const updateState = useCallback(
    (updater: (prev: BingoPersistedState) => BingoPersistedState, immediate = false) => {
      hasLocalMutationRef.current = true;
      setState((prev) => {
        const next = updater(prev);
        stateRef.current = next;
        persistState(next, immediate);
        return next;
      });
    },
    [persistState]
  );

  // Pause auto mode cleanly whenever opening overlays
  const pauseAutoIfRunning = useCallback(() => {
    if (stateRef.current.auto_running) {
      updateState((prev) => ({ ...prev, auto_running: false, auto_elapsed: 0 }), true);
      setAutoProgress(0);
    }
  }, [updateState]);

  // ===== TWO-PHASE MAIN DRAW =====
  const completeDraw = useCallback(
    (revealedNumber: number) => {
      if (isTV) {
        if (!isDrawingRef.current) return;
        const expected = pendingNumberRef.current;
        const finalNumber = expected ?? revealedNumber;
        isDrawingRef.current = false;
        pendingNumberRef.current = null;
        setIsDrawing(false);
        setPendingNumber(null);
        setTvSpinDuration(null);
        setState((prev) => {
          const alreadyDrawn = prev.drawn.includes(finalNumber);
          const nextDrawn = alreadyDrawn ? prev.drawn : [...prev.drawn, finalNumber];
          const nextRemaining = prev.remaining.filter((n) => n !== finalNumber);
          return {
            ...prev,
            drawn: nextDrawn,
            remaining: nextRemaining,
            current: finalNumber,
            pending: null,
            finished: nextRemaining.length === 0,
          };
        });
        return;
      }

      if (!isDrawingRef.current) return;
      const expected = pendingNumberRef.current;
      const finalNumber = expected ?? revealedNumber;

      if (drawFallbackTimerRef.current !== null) {
        window.clearTimeout(drawFallbackTimerRef.current);
        drawFallbackTimerRef.current = null;
      }

      isDrawingRef.current = false;
      pendingNumberRef.current = null;
      setIsDrawing(false);
      setPendingNumber(null);
      setAutoProgress(0);

      // Compute finished synchronously BEFORE updateState so React 18 batching cannot hide it
      const curSnapshot = stateRef.current;
      const nextRemainingLen = curSnapshot.remaining.filter((n) => n !== finalNumber).length;
      const isNowFinished = nextRemainingLen === 0;
      const nextDrawnCount = curSnapshot.drawn.includes(finalNumber)
        ? curSnapshot.drawn.length
        : curSnapshot.drawn.length + 1;

      updateState((prev) => {
        const alreadyDrawn = prev.drawn.includes(finalNumber);
        const nextDrawn = alreadyDrawn ? prev.drawn : [...prev.drawn, finalNumber];
        const nextRemaining = prev.remaining.filter((n) => n !== finalNumber);
        const finishedNow = nextRemaining.length === 0;
        return {
          ...prev,
          remaining: nextRemaining,
          drawn: nextDrawn,
          current: finalNumber,
          pending: null,
          finished: finishedNow,
          auto_running: finishedNow ? false : prev.auto_running,
          auto_elapsed: 0,
        };
      }, true);

      const ballLabel = `${numberToLetter(finalNumber)}-${String(finalNumber).padStart(2, '0')}`;
      appendAudit('draw', `Bola sorteada: ${ballLabel}`, `${nextDrawnCount}ª bola da rodada`);

      audioEngine.setCageSpinIntensity(0);
      audioEngine.playRevealChime(numberToLetter(finalNumber));

      const speechSeq = ++drawSpeechSeqRef.current;
      if (drawStaggerTimerRef.current !== null) {
        window.clearTimeout(drawStaggerTimerRef.current);
      }
      // Stagger speech ~160ms after chime so the opening consonant is never masked
      drawStaggerTimerRef.current = window.setTimeout(() => {
        drawStaggerTimerRef.current = null;
        if (drawSpeechSeqRef.current !== speechSeq || isDrawingRef.current) return;
        audioEngine
          .speakBall(finalNumber)
          .then(async () => {
            if (drawSpeechSeqRef.current !== speechSeq) return;
            if (!stateRef.current.narrator_enabled || isDrawingRef.current) return;
            if (isNowFinished) {
              await audioEngine.speakAnnouncement('game_over').catch(() => {});
            }
          })
          .catch(() => {});
      }, 160);
    },
    [isTV, updateState, showToast, appendAudit]
  );

  const startDraw = useCallback(() => {
    if (isTV) return;
    const cur = stateRef.current;
    if (roundSetupOpenRef.current || !cur.round_configured) return;
    if (isDrawingRef.current || cur.finished || cur.remaining.length === 0) return;

    drawSpeechSeqRef.current += 1;
    if (drawStaggerTimerRef.current !== null) {
      window.clearTimeout(drawStaggerTimerRef.current);
      drawStaggerTimerRef.current = null;
    }
    audioEngine.stopSpeech();
    audioEngine.unlock();
    audioEngine.playClick();

    // Cancel armed confirmations
    setResetArmed(false);
    setUndoArmed(false);

    const randomIndex = Math.floor(Math.random() * cur.remaining.length);
    const targetNumber = cur.remaining[randomIndex];

    // Phase 1: Reserve target in persisted state immediately
    updateState(
      (prev) => ({
        ...prev,
        pending: targetNumber,
        auto_elapsed: 0,
      }),
      true
    );

    isDrawingRef.current = true;
    pendingNumberRef.current = targetNumber;
    setIsDrawing(true);
    setPendingNumber(targetNumber);
    setAutoProgress(0);

    sendMessage({
      type: 'draw_trigger',
      payload: {
        targetNumber,
        spinDuration: cur.spin_duration,
      },
    });

    // Safety fallback if globe reveal callback is ever stalled (e.g. background tab)
    if (drawFallbackTimerRef.current !== null) {
      window.clearTimeout(drawFallbackTimerRef.current);
    }
    const fallbackMs = Math.round((cur.spin_duration + 4.5) * 1000);
    drawFallbackTimerRef.current = window.setTimeout(() => {
      drawFallbackTimerRef.current = null;
      if (isDrawingRef.current && pendingNumberRef.current === targetNumber) {
        completeDraw(targetNumber);
      }
    }, fallbackMs);
  }, [isTV, updateState, sendMessage, completeDraw]);

  const repeatCurrentBall = useCallback(() => {
    if (isTV || isDrawingRef.current) return;
    const curBall = stateRef.current.current;
    if (curBall === null) return;
    audioEngine.unlock();
    audioEngine.playClick();
    if (!stateRef.current.narrator_enabled) {
      showToast('Narrador desativado. Ative o Narrador para repetir a pedra.', 2800);
      return;
    }
    if (stateRef.current.volume <= 0.001) {
      showToast('Volume em 0%. Aumente o volume para ouvir a repetição.', 2800);
      return;
    }
    const speechSeq = ++drawSpeechSeqRef.current;
    audioEngine.speakBall(curBall).catch(() => {});
    if (drawSpeechSeqRef.current === speechSeq) {
      showToast(`Repetindo: ${numberToLetter(curBall)}-${String(curBall).padStart(2, '0')}`, 2000);
    }
  }, [isTV, showToast]);

  const toggleMute = useCallback(() => {
    if (isTV) return;
    const curVol = stateRef.current.volume;
    if (curVol > 0.001) {
      preMuteVolumeRef.current = curVol;
      updateState((prev) => ({ ...prev, volume: 0 }), true);
      showToast('Áudio silenciado (M)', 1800);
    } else {
      const restored = preMuteVolumeRef.current > 0.05 ? preMuteVolumeRef.current : 0.85;
      updateState((prev) => ({ ...prev, volume: restored }), true);
      showToast(`Áudio restaurado (${Math.round(restored * 100)}%)`, 1800);
    }
  }, [isTV, updateState, showToast]);

  // ===== UNDO LAST DRAW =====
  const executeUndoLastDraw = useCallback(() => {
    if (isTV || isDrawingRef.current) return;
    const cur = stateRef.current;
    if (cur.drawn.length === 0) return;

    drawSpeechSeqRef.current += 1;
    audioEngine.unlock();
    audioEngine.stopSpeech();
    audioEngine.playClick();

    const removed = cur.drawn[cur.drawn.length - 1];
    const nextDrawn = cur.drawn.slice(0, -1);
    const nextRemaining = [...cur.remaining, removed].sort((a, b) => a - b);
    const nextCurrent = nextDrawn.length > 0 ? nextDrawn[nextDrawn.length - 1] : null;

    setUndoArmed(false);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }

    updateState(
      (prev) => ({
        ...prev,
        drawn: nextDrawn,
        remaining: nextRemaining,
        current: nextCurrent,
        pending: null,
        finished: false,
        auto_running: false,
        auto_elapsed: 0,
      }),
      true
    );
    setAutoProgress(0);
    showToast(`Bola ${numberToLetter(removed)}-${String(removed).padStart(2, '0')} devolvida ao globo`, 2800);
    appendAudit('undo', `Desfeito sorteio da bola ${numberToLetter(removed)}-${String(removed).padStart(2, '0')}`);
  }, [isTV, updateState, showToast, appendAudit]);

  const requestUndoLastDraw = useCallback(() => {
    if (isTV || isDrawingRef.current || stateRef.current.drawn.length === 0) return;
    audioEngine.unlock();
    audioEngine.playClick();

    if (undoArmed) {
      executeUndoLastDraw();
      return;
    }

    setUndoArmed(true);
    showToast('Pressione Desfazer (ou Z) novamente em 3s para confirmar', 3200);
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => {
      setUndoArmed(false);
      undoTimerRef.current = null;
    }, 3500);
  }, [isTV, undoArmed, executeUndoLastDraw, showToast]);

  // ===== ROUND SETUP & MULTI-PRIZE PROGRESSION =====
  const configureAndStartRound = useCallback(
    (
      activePatterns: BingoPatternId[],
      totalPrizes: number,
      customPattern?: boolean[][],
      prizes?: RoundPrizeItem[],
      customOptions?: RoundSetupCustomOptions
    ) => {
      if (isTV) return;
      const clampedPrizes = Math.max(1, Math.min(20, Math.round(Number.isFinite(totalPrizes) ? totalPrizes : 1)));
      const normalizedPatterns = normalizeActivePatterns(activePatterns);
      audioEngine.unlock();
      audioEngine.playClick();

      const cur = stateRef.current;
      const currentRound = cur.round_number;
      const targetRound =
        typeof customOptions?.roundNumber === 'number' && Number.isFinite(customOptions.roundNumber)
          ? Math.max(1, Math.min(99, Math.round(customOptions.roundNumber)))
          : currentRound;
      const alreadyInProgress = cur.round_configured && cur.drawn.length > 0;
      const todayKey = getLocalDateKey();

      updateState(
        (prev) => {
          const nextPrizeIndex = alreadyInProgress
            ? Math.min(clampedPrizes, prev.current_prize_index)
            : 1;
          const nextPrizes = normalizePrizes(prizes ?? prev.prizes, clampedPrizes);
          const prizeInfo = getCurrentPrizeInfo({
            prizes: nextPrizes,
            total_prizes: clampedPrizes,
            current_prize_index: nextPrizeIndex,
          });
          const nextTitle =
            customOptions?.eventTitle !== undefined
              ? customOptions.eventTitle.trim().slice(0, 42) || 'BINGO'
              : prev.event_title;
          const nextLogo =
            customOptions?.eventLogo !== undefined
              ? normalizeEventLogo(customOptions.eventLogo)
              : prev.event_logo;
          const nextMode =
            customOptions?.gameMode !== undefined
              ? normalizeGameMode(customOptions.gameMode)
              : prev.game_mode;
          const nextInterval =
            customOptions?.naLoucaInterval !== undefined
              ? normalizeNaLoucaInterval(customOptions.naLoucaInterval)
              : prev.na_louca_interval;
          const nextNaLoucaTarget =
            customOptions?.naLoucaTarget !== undefined
              ? normalizeNaLoucaTarget(customOptions.naLoucaTarget)
              : prev.na_louca_target;
          const nextRoundLabel =
            customOptions?.roundLabel !== undefined
              ? normalizeRoundLabel(customOptions.roundLabel)
              : prev.round_label;
          const nextIsExtra =
            customOptions?.isExtraRound !== undefined
              ? customOptions.isExtraRound
              : prev.is_extra_round;
          const nextOpeningMsg =
            customOptions?.openingMessage !== undefined
              ? normalizeOpeningMessage(customOptions.openingMessage)
              : prev.opening_message;

          return {
            ...prev,
            round_number: targetRound,
            event_session_date: todayKey,
            event_title: nextTitle,
            event_logo: nextLogo,
            active_patterns: normalizedPatterns,
            pattern_id: normalizedPatterns[0],
            custom_pattern: customPattern ? normalizeCustomPattern(customPattern) : prev.custom_pattern,
            total_prizes: clampedPrizes,
            current_prize_index: nextPrizeIndex,
            prizes: nextPrizes,
            game_mode: nextMode,
            na_louca_interval: nextInterval,
            na_louca_target: nextNaLoucaTarget,
            round_label: nextRoundLabel,
            is_extra_round: nextIsExtra,
            opening_message: nextOpeningMsg,
            ai: {
              ...prev.ai,
              event_theme: customOptions?.eventTheme ?? prev.ai.event_theme,
              event_subtitle:
                customOptions?.eventSubtitle !== undefined
                  ? customOptions.eventSubtitle.trim().slice(0, 80)
                  : prev.ai.event_subtitle,
              event_honoree:
                customOptions?.eventHonoree !== undefined
                  ? customOptions.eventHonoree.trim().slice(0, 60)
                  : prev.ai.event_honoree,
              current_prize: prizeInfo.title || prizeInfo.label,
            },
            round_configured: true,
          };
        },
        true
      );
      setRoundSetupManualOpen(false);
      const effectiveMode = normalizeGameMode(customOptions?.gameMode ?? stateRef.current.game_mode);
      const effectiveTarget = normalizeNaLoucaTarget(
        customOptions?.naLoucaTarget ?? stateRef.current.na_louca_target
      );
      const patternSummary = formatActivePatternsSummary(normalizedPatterns);
      const modeDesc =
        effectiveMode === 'pe_frio'
          ? '❄️ Pé Frio (0 acertos)'
          : effectiveMode === 'na_louca'
            ? `🎲 ${formatNaLoucaLabel(effectiveTarget)} (qualquer posição)`
            : patternSummary;
      showToast(
        alreadyInProgress
          ? `${targetRound}ª Rodada atualizada: ${modeDesc}.`
          : clampedPrizes === 1
            ? `${targetRound}ª Rodada iniciada! ${modeDesc} • Prêmio Único.`
            : `${targetRound}ª Rodada iniciada! ${modeDesc} • ${clampedPrizes} prêmios.`,
        3400
      );
      appendAudit(
        'round_start',
        alreadyInProgress
          ? `${targetRound}ª Rodada atualizada`
          : `${targetRound}ª Rodada iniciada`,
        `${modeDesc} • ${clampedPrizes} prêmio(s)`
      );
    },
    [isTV, updateState, showToast, appendAudit]
  );

  const startNextRoundSetup = useCallback(() => {
    if (isTV || isDrawingRef.current || pedraDrawingRef.current) return;
    audioEngine.unlock();
    audioEngine.playClick();

    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setResetArmed(false);
    setUndoArmed(false);
    drawSpeechSeqRef.current += 1;
    audioEngine.stopSpeech();
    setAutoProgress(0);

    setBingoOverlay(false);
    setBingoPrizeConfirmed(false);
    setPedraOverlay(false);
    setReviewOverlay(false);
    setCardsModalOpen(false);
    setSettingsModalOpen(false);
    setRoundSetupManualOpen(false);

    const nextRound = stateRef.current.round_number + 1;
    const todayKey = getLocalDateKey();

    updateState(
      (prev) => ({
        ...prev,
        remaining: createShuffledNumberPool(),
        drawn: [],
        current: null,
        pending: null,
        finished: false,
        auto_running: false,
        auto_elapsed: 0,
        round_number: prev.round_number + 1,
        round_label: '',
        is_extra_round: false,
        event_session_date: todayKey,
        round_configured: false,
        current_prize_index: 1,
        pedra_maior: createDefaultPedraMaior(),
      }),
      true
    );
    showToast(`Configure os padrões e os prêmios da ${nextRound}ª Rodada.`, 3200);
  }, [isTV, updateState, showToast]);

  const completeCurrentPrize = useCallback(() => {
    if (isTV || isDrawingRef.current || pedraDrawingRef.current) return;
    const cur = stateRef.current;

    const resumeAuto = resumeAutoAfterBingoRef.current;
    resumeAutoAfterBingoRef.current = false;
    if (cur.current_prize_index < cur.total_prizes) {
      const deliveredPrize = cur.current_prize_index;
      const nextPrize = deliveredPrize + 1;
      audioEngine.unlock();
      audioEngine.playClick();

      setBingoOverlay(false);
      setBingoPrizeConfirmed(false);
      setPedraOverlay(false);

      updateState(
        (prev) => {
          const nextIdx = Math.min(prev.total_prizes, prev.current_prize_index + 1);
          const nextInfo = getCurrentPrizeInfo({
            prizes: prev.prizes,
            total_prizes: prev.total_prizes,
            current_prize_index: nextIdx,
          });
          return {
            ...prev,
            current_prize_index: nextIdx,
            ai: {
              ...prev.ai,
              current_prize: nextInfo.title || nextInfo.label,
            },
            auto_running: resumeAuto && prev.auto_mode && !prev.finished && prev.remaining.length > 0,
            auto_elapsed: 0,
            pedra_maior: createDefaultPedraMaior(),
          };
        },
        true
      );
      showToast(
        `Prêmio ${deliveredPrize} entregue! Agora valendo o Prêmio ${nextPrize} de ${cur.total_prizes}`,
        3800
      );
    } else {
      startNextRoundSetup();
    }
  }, [isTV, updateState, showToast, startNextRoundSetup]);

  const openRoundSetup = useCallback(() => {
    if (isTV || isDrawingRef.current) return;
    audioEngine.unlock();
    audioEngine.playClick();
    setUndoArmed(false);
    setResetArmed(false);
    pauseAutoIfRunning();
    setRoundSetupManualOpen(true);
  }, [isTV, pauseAutoIfRunning]);

  const closeRoundSetup = useCallback(() => {
    if (!stateRef.current.round_configured) return;
    audioEngine.playClick();
    setRoundSetupManualOpen(false);
  }, []);

  // ===== IMMEDIATE RESET (used by confirmed Reset — re-opens Round Setup) =====
  const resetGameImmediate = useCallback(() => {
    if (isTV || isDrawingRef.current) return;
    audioEngine.unlock();
    audioEngine.playClick();

    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    setResetArmed(false);
    setUndoArmed(false);
    drawSpeechSeqRef.current += 1;
    audioEngine.stopSpeech();
    setAutoProgress(0);

    setBingoOverlay(false);
    setBingoPrizeConfirmed(false);
    setPedraOverlay(false);
    setReviewOverlay(false);
    setRoundSetupManualOpen(false);

    const todayKey = getLocalDateKey();
    const resetToFirstRound = stateRef.current.drawn.length === 0;

    updateState(
      (prev) => ({
        ...prev,
        remaining: createShuffledNumberPool(),
        drawn: [],
        current: null,
        pending: null,
        finished: false,
        auto_running: false,
        auto_elapsed: 0,
        round_number: resetToFirstRound ? 1 : prev.round_number,
        round_label: resetToFirstRound ? '' : prev.round_label,
        is_extra_round: resetToFirstRound ? false : prev.is_extra_round,
        event_session_date: todayKey,
        round_configured: false,
        current_prize_index: 1,
        pedra_maior: createDefaultPedraMaior(),
      }),
      true
    );
    appendAudit(
      'reset',
      resetToFirstRound
        ? 'Evento reiniciado para a 1ª Rodada'
        : `${stateRef.current.round_number}ª Rodada reiniciada manualmente pelo operador`
    );
    showToast(
      resetToFirstRound
        ? 'Evento reiniciado na 1ª Rodada! Escolha o padrão e os prêmios.'
        : `${stateRef.current.round_number}ª Rodada reiniciada! Escolha o padrão e os prêmios.`,
      3200
    );
  }, [isTV, updateState, showToast, appendAudit]);

  // ===== SAFE DOUBLE-CLICK REINICIAR =====
  const requestResetGame = useCallback(() => {
    if (isTV || isDrawingRef.current) return;
    audioEngine.unlock();
    audioEngine.playClick();

    if (!resetArmed) {
      setResetArmed(true);
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = window.setTimeout(() => {
        setResetArmed(false);
        resetTimerRef.current = null;
      }, 3000);
      return;
    }

    resetGameImmediate();
  }, [isTV, resetArmed, resetGameImmediate]);

  // ===== AUTO MODE LOOP =====
  const anyOverlayOpen =
    roundSetupOpen ||
    bingoOverlay ||
    reviewOverlay ||
    pedraOverlay ||
    cardsModalOpen ||
    settingsModalOpen ||
    intermissionModalOpen ||
    eventManagementOpen ||
    miniGame.active;

  useEffect(() => {
    if (isTV) return;
    if (!state.auto_mode || !state.auto_running || isDrawing || state.finished || anyOverlayOpen) {
      return;
    }

    let elapsed = 0;
    let lastTick = performance.now();
    let lastSecondTicked = -1;
    const intervalSec = Math.max(3, Math.min(10, state.auto_interval));

    const timerId = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - lastTick) / 1000;
      lastTick = now;

      // Wait for narrator to finish speaking before advancing countdown
      const speaking = audioEngine.isSpeaking();
      setNarratorSpeaking((prev) => (prev !== speaking ? speaking : prev));
      if (speaking) {
        return;
      }

      elapsed += dt;
      const progress = Math.min(1, elapsed / intervalSec);
      setAutoProgress(progress);

      const remainingSec = Math.ceil(intervalSec - elapsed);
      if (remainingSec <= 3 && remainingSec >= 1 && remainingSec !== lastSecondTicked) {
        lastSecondTicked = remainingSec;
        audioEngine.playCountdownTick();
      }

      if (elapsed >= intervalSec) {
        window.clearInterval(timerId);
        setAutoProgress(0);
        startDraw();
      }
    }, 50);

    return () => {
      window.clearInterval(timerId);
    };
  }, [
    isTV,
    state.auto_mode,
    state.auto_running,
    state.auto_interval,
    state.finished,
    isDrawing,
    anyOverlayOpen,
    startDraw,
  ]);

  // ===== MODE & SETTINGS ACTIONS =====
  const setAutoMode = useCallback(
    (enabled: boolean) => {
      audioEngine.unlock();
      audioEngine.playClick();
      setAutoProgress(0);
      updateState(
        (prev) => ({
          ...prev,
          auto_mode: enabled,
          auto_running: false,
          auto_elapsed: 0,
        }),
        true
      );
    },
    [updateState]
  );

  const toggleAutoRunning = useCallback(() => {
    if (isTV) return;
    const cur = stateRef.current;
    if (roundSetupOpenRef.current || !cur.round_configured) return;
    if (cur.finished || cur.remaining.length === 0) return;

    audioEngine.unlock();
    audioEngine.playClick();

    const nextRunning = !cur.auto_running;
    updateState(
      (prev) => ({
        ...prev,
        auto_mode: true,
        auto_running: nextRunning,
        auto_elapsed: 0,
      }),
      true
    );
    setAutoProgress(0);

    // If starting fresh with no ball drawn yet, kick off first draw immediately
    if (nextRunning && cur.drawn.length === 0 && !isDrawingRef.current) {
      window.setTimeout(() => {
        if (stateRef.current.auto_running && !isDrawingRef.current) {
          startDraw();
        }
      }, 150);
    }
  }, [isTV, updateState, startDraw]);

  const setAutoInterval = useCallback(
    (seconds: number) => {
      const clamped = Math.max(3, Math.min(10, Math.round(seconds * 2) / 2));
      updateState((prev) => ({ ...prev, auto_interval: clamped }));
    },
    [updateState]
  );

  const setNarratorEnabled = useCallback(
    (enabled: boolean) => {
      audioEngine.unlock();
      audioEngine.playClick();
      if (!enabled) {
        drawSpeechSeqRef.current += 1;
        audioEngine.stopSpeech();
      }
      updateState((prev) => ({ ...prev, narrator_enabled: enabled }), true);
    },
    [updateState]
  );

  const setSfxEnabled = useCallback(
    (enabled: boolean) => {
      audioEngine.unlock();
      updateState((prev) => ({ ...prev, sfx_enabled: enabled }), true);
    },
    [updateState]
  );

  const setVolume = useCallback(
    (volume: number) => {
      const clamped = Math.max(0, Math.min(1, volume));
      updateState((prev) => ({ ...prev, volume: clamped }));
    },
    [updateState]
  );

  const setVoiceId = useCallback(
    (voice_id: VoiceId) => {
      audioEngine.unlock();
      audioEngine.playClick();
      updateState((prev) => ({ ...prev, voice_id }), true);
    },
    [updateState]
  );

  const setGlobeTheme = useCallback(
    (globe_theme: GlobeTheme) => {
      audioEngine.unlock();
      audioEngine.playClick();
      updateState((prev) => ({ ...prev, globe_theme }), true);
    },
    [updateState]
  );

  const setSpinDuration = useCallback(
    (seconds: number) => {
      const clamped = Math.max(2.5, Math.min(6.0, Math.round(seconds * 10) / 10));
      updateState((prev) => ({ ...prev, spin_duration: clamped }));
    },
    [updateState]
  );

  const setActivePatterns = useCallback(
    (patterns: BingoPatternId[]) => {
      const normalized = normalizeActivePatterns(patterns);
      audioEngine.unlock();
      audioEngine.playClick();
      updateState(
        (prev) => ({
          ...prev,
          active_patterns: normalized,
          pattern_id: normalized[0],
        }),
        true
      );
    },
    [updateState]
  );

  const toggleActivePattern = useCallback(
    (patternId: BingoPatternId) => {
      audioEngine.unlock();
      audioEngine.playClick();
      updateState((prev) => {
        const current = normalizeActivePatterns(prev.active_patterns, prev.pattern_id);
        const exists = current.includes(patternId);
        let next: BingoPatternId[];
        if (exists) {
          if (current.length <= 1) {
            return prev;
          }
          next = current.filter((id) => id !== patternId);
        } else {
          next = [...current, patternId];
        }
        return {
          ...prev,
          active_patterns: next,
          pattern_id: next[0],
        };
      }, true);
    },
    [updateState]
  );

  const selectAllPatterns = useCallback(
    (includeCustom = false) => {
      audioEngine.unlock();
      audioEngine.playClick();
      const next: BingoPatternId[] = includeCustom
        ? [...BUILTIN_PATTERN_IDS, 'custom']
        : [...BUILTIN_PATTERN_IDS];
      updateState(
        (prev) => ({
          ...prev,
          active_patterns: next,
          pattern_id: next[0],
        }),
        true
      );
    },
    [updateState]
  );

  const setPatternId = useCallback(
    (pattern_id: BingoPatternId) => {
      setActivePatterns([pattern_id]);
    },
    [setActivePatterns]
  );

  const setHdmiKeepAlive = useCallback(
    (enabled: boolean) => {
      audioEngine.unlock();
      audioEngine.playClick();
      audioEngine.setHdmiKeepAlive(enabled);
      updateState((prev) => ({ ...prev, hdmi_keep_alive: enabled }), true);
    },
    [updateState]
  );

  const toggleCustomPatternCell = useCallback(
    (row: number, col: number) => {
      if (row === 2 && col === 2) return; // Center is always FREE
      audioEngine.unlock();
      audioEngine.playClick();
      updateState((prev) => {
        const next = prev.custom_pattern.map((r) => [...r]);
        next[row][col] = !next[row][col];
        next[2][2] = true;
        // Prevent unchecking the last remaining non-center cell
        let nonCenterCount = 0;
        for (let r = 0; r < 5; r++) {
          for (let c = 0; c < 5; c++) {
            if ((r !== 2 || c !== 2) && next[r][c]) nonCenterCount++;
          }
        }
        if (nonCenterCount === 0) {
          return prev;
        }
        const curActive = normalizeActivePatterns(prev.active_patterns, prev.pattern_id);
        const nextActive = curActive.includes('custom') ? curActive : [...curActive, 'custom' as BingoPatternId];
        return {
          ...prev,
          active_patterns: nextActive,
          pattern_id: nextActive[0],
          custom_pattern: next,
        };
      }, true);
    },
    [updateState]
  );

  const setEventTitle = useCallback(
    (title: string) => {
      updateState((prev) => ({ ...prev, event_title: title.slice(0, 42) }));
    },
    [updateState]
  );

  const setCardSeed = useCallback(
    (seed: string) => {
      updateState((prev) => ({ ...prev, card_seed: seed.slice(0, 32) }));
    },
    [updateState]
  );

  const updateCardBatch = useCallback(
    (patch: Partial<IssuedCardBatch>) => {
      updateState((prev) => {
        const nextBatch = normalizeCardBatch({ ...prev.card_batch, ...patch }, prev.card_seed);
        return {
          ...prev,
          card_seed: nextBatch.seed,
          card_batch: nextBatch,
        };
      }, true);
    },
    [updateState]
  );

  const porUmaBolaStats = useMemo(
    () =>
      computePorUmaBolaStats(
        state.card_batch,
        state.drawn,
        state.active_patterns,
        state.custom_pattern,
        state.game_mode,
        state.na_louca_target
      ),
    [state.card_batch, state.drawn, state.active_patterns, state.custom_pattern, state.game_mode, state.na_louca_target]
  );

  const rotateNaLoucaPattern = useCallback(() => {
    if (isTV) return;
    audioEngine.unlock();
    const nextPat = pickNextNaLoucaPattern(stateRef.current.pattern_id);
    const patDef = getPatternSafe(nextPat);
    updateState(
      (prev) => ({
        ...prev,
        active_patterns: [nextPat],
        pattern_id: nextPat,
      }),
      true
    );
    audioEngine.playSoundboard('stinger');
    showToast(`🎲 Padrão trocado para: ${patDef.name}`, 3200);
  }, [isTV, updateState, showToast]);

  const setEventSubtitle = useCallback(
    (subtitle: string) => {
      updateState((prev) => ({
        ...prev,
        ai: { ...prev.ai, event_subtitle: subtitle.slice(0, 80) },
      }));
    },
    [updateState]
  );

  const setEventHonoree = useCallback(
    (honoree: string) => {
      updateState((prev) => ({
        ...prev,
        ai: { ...prev.ai, event_honoree: honoree.slice(0, 60) },
      }));
    },
    [updateState]
  );

  // ===== MINI-GAMES (JOGO DO BICHO & NOMES) =====
  const openMiniGames = useCallback(
    (tab?: MiniGameTab) => {
      if (isTV) return;
      audioEngine.unlock();
      audioEngine.playClick();
      pauseAutoIfRunning();
      setMiniGame((prev) => {
        const targetTab = tab ?? prev.tab;
        const entries =
          prev.entries.length > 0
            ? prev.entries
            : targetTab === 'bicho'
              ? createBichoEntries(25)
              : createNamesEntries(20);
        return {
          ...prev,
          active: true,
          tab: targetTab,
          entries,
          drawing: false,
          highlightIndex: null,
        };
      });
    },
    [isTV, pauseAutoIfRunning]
  );

  const closeMiniGames = useCallback(() => {
    if (miniGameSpinTimerRef.current !== null) {
      window.clearTimeout(miniGameSpinTimerRef.current);
      miniGameSpinTimerRef.current = null;
    }
    audioEngine.playClick();
    setMiniGame((prev) => ({
      ...prev,
      active: false,
      drawing: false,
      highlightIndex: null,
    }));
  }, []);

  const setMiniGameTab = useCallback((tab: MiniGameTab) => {
    audioEngine.playClick();
    setMiniGame((prev) => {
      if (prev.drawing || prev.tab === tab) return prev;
      return {
        ...prev,
        tab,
        entries: tab === 'bicho' ? createBichoEntries(25) : createNamesEntries(20),
        highlightIndex: null,
        winnerIndex: null,
      };
    });
  }, []);

  const setMiniGameTitle = useCallback((title: string) => {
    setMiniGame((prev) => ({ ...prev, title: title.slice(0, 80) }));
  }, []);

  const generateMiniGameEntries = useCallback((countOrNames: number | string[]) => {
    audioEngine.playClick();
    setMiniGame((prev) => {
      if (prev.drawing) return prev;
      const entries =
        prev.tab === 'bicho' && typeof countOrNames === 'number'
          ? createBichoEntries(countOrNames, prev.entries)
          : createNamesEntries(countOrNames, prev.entries);
      return {
        ...prev,
        entries,
        highlightIndex: null,
        winnerIndex: null,
      };
    });
  }, []);

  const updateMiniGameBuyer = useCallback((id: string, buyer: string) => {
    setMiniGame((prev) => ({
      ...prev,
      entries: prev.entries.map((e) => (e.id === id ? { ...e, buyer: buyer.slice(0, 48) } : e)),
    }));
  }, []);

  const toggleMiniGameEliminated = useCallback((id: string) => {
    audioEngine.playClick();
    setMiniGame((prev) => {
      if (prev.drawing) return prev;
      return {
        ...prev,
        entries: prev.entries.map((e) => (e.id === id ? { ...e, eliminated: !e.eliminated } : e)),
      };
    });
  }, []);

  const clearMiniGameHistory = useCallback(() => {
    audioEngine.playClick();
    setMiniGame((prev) => ({ ...prev, history: [], winnerIndex: null }));
  }, []);

  const startMiniGameSpin = useCallback(() => {
    if (isTV) return;
    const currentMg = miniGameRef.current;
    if (currentMg.drawing) return;

    const finalIndex = pickRandomEligibleIndex(currentMg.entries);
    if (finalIndex === null) {
      showToast('Nenhum item elegível para sortear neste mini-game.', 2600);
      return;
    }

    const eligibleIndices = currentMg.entries
      .map((e, idx) => (!e.eliminated ? idx : -1))
      .filter((idx) => idx >= 0);

    audioEngine.unlock();
    audioEngine.playSoundboard('drumroll');

    if (miniGameSpinTimerRef.current !== null) {
      window.clearTimeout(miniGameSpinTimerRef.current);
      miniGameSpinTimerRef.current = null;
    }

    setMiniGame((prev) => ({
      ...prev,
      drawing: true,
      winnerIndex: null,
      highlightIndex: finalIndex,
    }));

    const totalSteps = 22;
    let step = 0;

    const advanceStep = () => {
      step += 1;
      if (step >= totalSteps) {
        miniGameSpinTimerRef.current = null;
        audioEngine.playBingoFanfare();
        setMiniGame((prev) => {
          const winner = prev.entries[finalIndex];
          const historyItem = winner
            ? [
                {
                  label: winner.label,
                  emoji: winner.emoji,
                  buyer: winner.buyer.trim() || 'Sem comprador',
                  tab: prev.tab,
                  at: Date.now(),
                },
                ...prev.history,
              ].slice(0, 20)
            : prev.history;
          return {
            ...prev,
            drawing: false,
            highlightIndex: finalIndex,
            winnerIndex: finalIndex,
            history: historyItem,
          };
        });
        return;
      }

      const pick =
        step === totalSteps - 1
          ? finalIndex
          : eligibleIndices[Math.floor(Math.random() * eligibleIndices.length)] ?? finalIndex;
      audioEngine.playCountdownTick();
      setMiniGame((prev) => ({ ...prev, highlightIndex: pick }));

      const delayMs = 70 + Math.round(Math.pow(step / totalSteps, 2) * 230);
      miniGameSpinTimerRef.current = window.setTimeout(advanceStep, delayMs);
    };

    miniGameSpinTimerRef.current = window.setTimeout(advanceStep, 80);
  }, [isTV, showToast]);

  const setEventLogo = useCallback(
    (dataUrl: string) => {
      const clean = normalizeEventLogo(dataUrl);
      updateState((prev) => ({ ...prev, event_logo: clean }), true);
    },
    [updateState]
  );

  const setSponsors = useCallback(
    (sponsors: SponsorItem[]) => {
      const clean = normalizeSponsors(sponsors);
      updateState((prev) => ({ ...prev, sponsors: clean }), true);
    },
    [updateState]
  );

  const setEventTheme = useCallback(
    (event_theme: EventThemeId) => {
      audioEngine.unlock();
      audioEngine.playClick();
      updateState(
        (prev) => ({
          ...prev,
          ai: { ...prev.ai, event_theme },
        }),
        true
      );
    },
    [updateState]
  );

  const setTickerEnabled = useCallback(
    (ticker_enabled: boolean) => {
      audioEngine.unlock();
      audioEngine.playClick();
      updateState(
        (prev) => ({
          ...prev,
          ai: { ...prev.ai, ticker_enabled },
        }),
        true
      );
    },
    [updateState]
  );

  const setBgmEnabled = useCallback(
    (bgm_enabled: boolean) => {
      audioEngine.unlock();
      audioEngine.playClick();
      updateState((prev) => ({ ...prev, bgm_enabled }), true);
    },
    [updateState]
  );

  const setBgmVolume = useCallback(
    (vol: number) => {
      const bgm_volume = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.25));
      updateState((prev) => ({ ...prev, bgm_volume }));
    },
    [updateState]
  );

  const playSoundboard = useCallback(
    (effect: SoundboardEffect) => {
      if (isTV) return;
      audioEngine.unlock();
      audioEngine.playSoundboard(effect);
    },
    [isTV]
  );

  const updateIntermission = useCallback(
    (patch: Partial<IntermissionState>) => {
      audioEngine.unlock();
      audioEngine.playClick();
      updateState(
        (prev) => {
          const merged = normalizeIntermission({ ...prev.intermission, ...patch });
          const shouldPauseAuto = merged.active && prev.auto_running;
          return {
            ...prev,
            intermission: merged,
            auto_running: shouldPauseAuto ? false : prev.auto_running,
          };
        },
        true
      );
    },
    [updateState]
  );

  const toggleIntermission = useCallback(() => {
    const nextActive = !stateRef.current.intermission.active;
    updateIntermission({
      active: nextActive,
      endsAt: nextActive ? stateRef.current.intermission.endsAt ?? null : null,
    });
    showToast(nextActive ? 'Tela de intervalo exibida na TV.' : 'Intervalo encerrado na TV.', 2600);
  }, [updateIntermission, showToast]);

  const setAutoRunning = useCallback(
    (running: boolean) => {
      if (isTV) return;
      const cur = stateRef.current;
      if (running && (roundSetupOpenRef.current || !cur.round_configured || cur.finished || cur.remaining.length === 0)) return;
      audioEngine.unlock();
      audioEngine.playClick();
      updateState(
        (prev) => ({
          ...prev,
          auto_mode: running ? true : prev.auto_mode,
          auto_running: running,
          auto_elapsed: 0,
        }),
        true
      );
      setAutoProgress(0);
    },
    [isTV, updateState, showToast]
  );

  // ===== OVERLAY CONTROLS =====
  const openReview = useCallback(() => {
    if (reviewOverlay) return;
    resumeAutoAfterReviewRef.current = stateRef.current.auto_running;
    setUndoArmed(false);
    setResetArmed(false);
    audioEngine.unlock();
    audioEngine.playClick();
    pauseAutoIfRunning();
    setReviewOverlay(true);
  }, [pauseAutoIfRunning, reviewOverlay]);

  const closeReview = useCallback(() => {
    audioEngine.playClick();
    setReviewOverlay(false);
    const resumeAuto = resumeAutoAfterReviewRef.current;
    resumeAutoAfterReviewRef.current = false;
    if (resumeAuto) {
      updateState(
        (prev) => ({
          ...prev,
          auto_running: prev.auto_mode && !prev.finished && prev.remaining.length > 0,
          auto_elapsed: 0,
        }),
        true
      );
    }
  }, [updateState]);

  const triggerBingo = useCallback(() => {
    const cur = stateRef.current;
    if (isTV || bingoOverlay || isDrawingRef.current || pedraDrawingRef.current || !cur.round_configured || !cur.drawn.length) return;
    resumeAutoAfterBingoRef.current = cur.auto_running || (reviewOverlay && resumeAutoAfterReviewRef.current);
    resumeAutoAfterReviewRef.current = false;
    setUndoArmed(false);
    setResetArmed(false);
    setBingoPrizeConfirmed(false);
    drawSpeechSeqRef.current += 1;
    audioEngine.unlock();
    pauseAutoIfRunning();
    setReviewOverlay(false);
    setPedraOverlay(false);
    setSettingsModalOpen(false);
    setCardsModalOpen(false);
    setBingoOverlay(true);
  }, [isTV, bingoOverlay, reviewOverlay, pauseAutoIfRunning]);

  const closeBingo = useCallback(() => {
    if (bingoPrizeConfirmed) return;
    resumeAutoAfterBingoRef.current = false;
    audioEngine.playClick();
    setBingoOverlay(false);
  }, [bingoPrizeConfirmed]);

  const confirmBingoCard = useCallback(() => {
    setBingoPrizeConfirmed(true);
    const prizeInfo = getCurrentPrizeInfo(stateRef.current);
    appendAudit(
      'bingo_confirmed',
      `BINGO confirmado — ${prizeInfo.formatted}`,
      `${stateRef.current.drawn.length} bolas sorteadas`
    );
  }, [appendAudit]);

  const rejectBingoCard = useCallback(() => {
    if (bingoPrizeConfirmed) return;
    setBingoOverlay(false);
    appendAudit('bingo_rejected', 'BINGO rejeitado (cartela sem bingo)');
    const resumeAuto = resumeAutoAfterBingoRef.current;
    resumeAutoAfterBingoRef.current = false;
    if (resumeAuto) {
      updateState(
        (prev) => ({
          ...prev,
          auto_running: prev.auto_mode && !prev.finished && prev.remaining.length > 0,
          auto_elapsed: 0,
        }),
        true
      );
    }
    const cur = stateRef.current;
    const prize = cur.total_prizes === 1 ? 'o prêmio único' : `o prêmio ${cur.current_prize_index}`;
    showToast(`Cartela sem bingo. Continua valendo ${prize}.`, 3800);
  }, [bingoPrizeConfirmed, showToast, updateState]);

  const openCardsModal = useCallback(
    (tab: CardsModalTab = 'scan', cardId?: number | string) => {
      setUndoArmed(false);
      setResetArmed(false);
      audioEngine.unlock();
      audioEngine.playClick();
      pauseAutoIfRunning();
      setBingoOverlay(false);
      setReviewOverlay(false);
      if (cardId !== undefined && cardId !== null) {
        const cleaned = String(cardId).replace(/[^0-9]/g, '').slice(0, 6);
        if (cleaned) setVerifyCardId(cleaned);
      }
      setCardsModalTab(tab);
      setCardsModalOpen(true);
    },
    [pauseAutoIfRunning]
  );

  const closeCardsModal = useCallback(() => {
    audioEngine.playClick();
    setCardsModalOpen(false);
  }, []);

  const openSettingsModal = useCallback(() => {
    setUndoArmed(false);
    setResetArmed(false);
    audioEngine.unlock();
    audioEngine.playClick();
    pauseAutoIfRunning();
    setSettingsModalOpen(true);
  }, [pauseAutoIfRunning]);

  const closeSettingsModal = useCallback(() => {
    audioEngine.playClick();
    setSettingsModalOpen(false);
  }, []);

  const openIntermissionModal = useCallback(() => {
    setUndoArmed(false);
    setResetArmed(false);
    audioEngine.unlock();
    audioEngine.playClick();
    setIntermissionModalOpen(true);
  }, []);

  const closeIntermissionModal = useCallback(() => {
    audioEngine.playClick();
    setIntermissionModalOpen(false);
  }, []);

  const openEventManagementModal = useCallback(() => {
    setUndoArmed(false);
    setResetArmed(false);
    audioEngine.unlock();
    audioEngine.playClick();
    setEventManagementOpen(true);
  }, []);

  const closeEventManagementModal = useCallback(() => {
    audioEngine.playClick();
    setEventManagementOpen(false);
  }, []);

  const toggleWinnersWall = useCallback(() => {
    audioEngine.unlock();
    audioEngine.playClick();
    setWinnersWallOpen((prev) => {
      const next = !prev;
      showToast(next ? 'Mural de Ganhadores exibido na TV.' : 'Mural de Ganhadores fechado na TV.', 2500);
      return next;
    });
  }, [showToast]);

  const recordWinner = useCallback(
    (input: Omit<WinnerRecord, 'id' | 'at'>) => {
      const item: WinnerRecord = {
        ...input,
        id: `win-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        at: Date.now(),
      };
      updateEventData(
        (prev) => ({
          ...prev,
          winners: [item, ...prev.winners],
        }),
        true
      );
      showToast(`🏆 Ganhador registrado: ${item.winnerName}`, 2800);
    },
    [updateEventData, showToast]
  );

  const removeWinner = useCallback(
    (id: string) => {
      audioEngine.playClick();
      updateEventData((prev) => ({ ...prev, winners: prev.winners.filter((w) => w.id !== id) }), true);
    },
    [updateEventData]
  );

  const createCombosBatch = useCallback(
    (count: number, cardsPerCombo: number, price: number) => {
      audioEngine.playClick();
      updateEventData(
        (prev) => ({
          ...prev,
          defaultComboPrice: Math.max(0, price),
          defaultCardsPerCombo: Math.max(1, Math.min(12, Math.round(cardsPerCombo))),
          combos: generateComboBatch(
            count,
            cardsPerCombo,
            price,
            stateRef.current.card_batch.startId,
            prev.combos
          ),
        }),
        true
      );
      showToast(`${count} combos preparados na gestão.`, 2600);
    },
    [updateEventData, showToast]
  );

  const updateCombo = useCallback(
    (id: string, patch: Partial<ComboSaleItem>) => {
      const target = eventDataRef.current.combos.find((c) => c.id === id);
      if (!target) return;
      const nextStatus = patch.status ?? target.status;
      const now = Date.now();
      const reserveMs = (eventDataRef.current.pixReserveMinutes || 15) * 60_000;

      const updated: ComboSaleItem = {
        ...target,
        ...patch,
        status: nextStatus,
        reservedUntil:
          nextStatus === 'reservado'
            ? patch.reservedUntil ?? target.reservedUntil ?? now + reserveMs
            : null,
        paidAt: nextStatus === 'pago' ? patch.paidAt ?? target.paidAt ?? now : null,
      };

      updateEventData(
        (prev) => ({
          ...prev,
          combos: prev.combos.map((c) => (c.id === id ? updated : c)),
        }),
        true
      );

      if (target.status !== 'pago' && nextStatus === 'pago') {
        appendAudit(
          'combo_paid',
          `Combo #${updated.comboNumber} pago (${updated.buyerName || 'Sem nome'})`,
          `R$ ${updated.price.toFixed(2)}`
        );
      }
    },
    [updateEventData, appendAudit]
  );

  const addExpense = useCallback(
    (description: string, category: ExpenseCategory, amount: number) => {
      const cleanDesc = description.trim().slice(0, 100);
      if (!cleanDesc || !Number.isFinite(amount) || amount < 0) return;
      audioEngine.playClick();
      updateEventData(
        (prev) => ({
          ...prev,
          expenses: [
            {
              id: `exp-${Date.now().toString(36)}`,
              description: cleanDesc,
              category,
              amount: Math.round(amount * 100) / 100,
              at: Date.now(),
            },
            ...prev.expenses,
          ],
        }),
        true
      );
    },
    [updateEventData]
  );

  const removeExpense = useCallback(
    (id: string) => {
      audioEngine.playClick();
      updateEventData((prev) => ({ ...prev, expenses: prev.expenses.filter((e) => e.id !== id) }), true);
    },
    [updateEventData]
  );

  const addPixKey = useCallback(
    (label: string, key: string) => {
      const cleanKey = key.trim().slice(0, 180);
      if (!cleanKey) return;
      audioEngine.playClick();
      updateEventData(
        (prev) => ({
          ...prev,
          pixKeys: [
            ...prev.pixKeys,
            {
              id: `pix-${Date.now().toString(36)}`,
              label: label.trim().slice(0, 48) || 'PIX Principal',
              key: cleanKey,
            },
          ],
        }),
        true
      );
    },
    [updateEventData]
  );

  const removePixKey = useCallback(
    (id: string) => {
      audioEngine.playClick();
      updateEventData((prev) => ({ ...prev, pixKeys: prev.pixKeys.filter((p) => p.id !== id) }), true);
    },
    [updateEventData]
  );

  const clearAuditLog = useCallback(() => {
    audioEngine.playClick();
    updateEventData((prev) => ({ ...prev, auditLog: [] }), true);
  }, [updateEventData]);

  const closeActiveOverlay = useCallback(() => {
    if (bingoOverlay) closeBingo();
    else if (reviewOverlay) closeReview();
    else if (miniGame.active && !miniGame.drawing) closeMiniGames();
    else if (eventManagementOpen) setEventManagementOpen(false);
    else if (intermissionModalOpen) setIntermissionModalOpen(false);
    else if (cardsModalOpen) setCardsModalOpen(false);
    else if (settingsModalOpen) setSettingsModalOpen(false);
    else if (pedraOverlay && !pedraDrawingRef.current) setPedraOverlay(false);
  }, [
    bingoOverlay,
    closeBingo,
    reviewOverlay,
    closeReview,
    miniGame.active,
    miniGame.drawing,
    closeMiniGames,
    eventManagementOpen,
    intermissionModalOpen,
    cardsModalOpen,
    settingsModalOpen,
    pedraOverlay,
  ]);

  // ===== PEDRA MAIOR =====
  const openPedraMaior = useCallback(() => {
    resumeAutoAfterBingoRef.current = false;
    setUndoArmed(false);
    setResetArmed(false);
    audioEngine.unlock();
    audioEngine.playClick();
    pauseAutoIfRunning();
    setPedraOverlay(true);
    audioEngine.speakAnnouncement('pedra_maior').catch(() => {});
  }, [pauseAutoIfRunning]);

  const startPedraFromVerifiedWinners = useCallback(
    (winnerCount: number) => {
      if (pedraDrawingRef.current) return;
      audioEngine.unlock();
      audioEngine.playClick();
      pauseAutoIfRunning();

      const parsed = Math.floor(Number.isFinite(winnerCount) ? winnerCount : 2);
      const count = Math.max(2, Math.min(PEDRA_COUNT_MAX, parsed));

      setBingoOverlay(false);
      setReviewOverlay(false);
      setCardsModalOpen(false);
      setSettingsModalOpen(false);

      updateState(
        (prev) => ({
          ...prev,
          pedra_maior: {
            step: 'names',
            count_text: String(count),
            names: Array.from({ length: count }, () => ''),
            results: Array(count).fill(null),
            remaining: createShuffledNumberPool(),
            last_number: null,
            round: 1,
            tied_indices: [],
          },
        }),
        true
      );

      setPedraOverlay(true);
      audioEngine.speakAnnouncement('pedra_maior').catch(() => {});
    },
    [pauseAutoIfRunning, updateState]
  );

  const closePedraMaior = useCallback(() => {
    if (pedraDrawingRef.current) return;
    audioEngine.playClick();
    setPedraOverlay(false);
  }, []);

  const setPedraCountText = useCallback(
    (count_text: string) => {
      const cleaned = count_text.replace(/[^0-9]/g, '').slice(0, 2);
      updateState((prev) => ({
        ...prev,
        pedra_maior: { ...prev.pedra_maior, count_text: cleaned },
      }));
    },
    [updateState]
  );

  const confirmPedraCount = useCallback(() => {
    audioEngine.unlock();
    audioEngine.playClick();
    const parsed = parseInt(stateRef.current.pedra_maior.count_text, 10);
    const count = Math.max(2, Math.min(PEDRA_COUNT_MAX, Number.isNaN(parsed) ? 2 : parsed));

    updateState(
      (prev) => {
        const existingNames = prev.pedra_maior.names;
        const names = Array.from({ length: count }, (_, idx) => {
          const existing = existingNames[idx]?.trim();
          return existing ? existing : `Participante ${idx + 1}`;
        });
        return {
          ...prev,
          pedra_maior: {
            ...prev.pedra_maior,
            step: 'names',
            count_text: String(count),
            names,
            results: Array(count).fill(null),
            remaining: createShuffledNumberPool(),
            last_number: null,
            round: 1,
            tied_indices: [],
          },
        };
      },
      true
    );
  }, [updateState]);

  const setPedraName = useCallback(
    (index: number, value: string) => {
      updateState((prev) => {
        const names = [...prev.pedra_maior.names];
        if (index >= 0 && index < names.length) {
          names[index] = value.slice(0, 32);
        }
        return {
          ...prev,
          pedra_maior: { ...prev.pedra_maior, names },
        };
      });
    },
    [updateState]
  );

  const addPedraParticipant = useCallback(
    (customName?: string) => {
      if (pedraDrawingRef.current) return;
      if (stateRef.current.pedra_maior.names.length >= PEDRA_COUNT_MAX) {
        showToast(`Limite máximo de ${PEDRA_COUNT_MAX} participantes atingido.`, 2400);
        return;
      }
      audioEngine.unlock();
      audioEngine.playClick();
      updateState(
        (prev) => {
          const pm = prev.pedra_maior;
          if (pm.names.length >= PEDRA_COUNT_MAX) return prev;
          const nextIdx = pm.names.length;
          const trimmed = typeof customName === 'string' ? customName.trim().slice(0, 32) : '';
          const nextLabel =
            trimmed || (pm.step === 'names' ? '' : `Participante ${nextIdx + 1}`);
          const nextNames = [...pm.names, nextLabel];
          const nextResults = [...pm.results, null];
          const hasTiedSubset = Array.isArray(pm.tied_indices) && pm.tied_indices.length > 0;
          const nextTiedIndices = hasTiedSubset
            ? [...pm.tied_indices!, nextIdx]
            : pm.tied_indices;

          return {
            ...prev,
            pedra_maior: {
              ...pm,
              count_text: String(nextNames.length),
              names: nextNames,
              results: nextResults,
              ...(nextTiedIndices !== undefined ? { tied_indices: nextTiedIndices } : {}),
            },
          };
        },
        true
      );
    },
    [updateState, showToast]
  );

  const removePedraParticipant = useCallback(
    (index: number) => {
      if (pedraDrawingRef.current) return;
      audioEngine.unlock();
      audioEngine.playClick();
      updateState(
        (prev) => {
          const pm = prev.pedra_maior;
          if (pm.names.length <= 2 || index < 0 || index >= pm.names.length) return prev;
          if (pm.step === 'draw' && pm.results[index] !== null && pm.results[index] !== undefined) {
            return prev;
          }
          const nextNames = pm.names.filter((_, i) => i !== index);
          const nextResults = pm.results.filter((_, i) => i !== index);
          const nextTiedIndices = Array.isArray(pm.tied_indices)
            ? pm.tied_indices
                .filter((i) => i !== index)
                .map((i) => (i > index ? i - 1 : i))
            : pm.tied_indices;

          return {
            ...prev,
            pedra_maior: {
              ...pm,
              count_text: String(nextNames.length),
              names: nextNames,
              results: nextResults,
              ...(nextTiedIndices !== undefined ? { tied_indices: nextTiedIndices } : {}),
            },
          };
        },
        true
      );
    },
    [updateState]
  );

  const shufflePedraOrder = useCallback(() => {
    if (pedraDrawingRef.current) return;
    audioEngine.unlock();
    audioEngine.playClick();
    updateState(
      (prev) => {
        const cleanedNames = prev.pedra_maior.names.map((name, idx) =>
          name.trim().length > 0 ? name.trim() : `Participante ${idx + 1}`
        );
        const shuffledNames = shuffleArray(cleanedNames);
        return {
          ...prev,
          pedra_maior: {
            ...prev.pedra_maior,
            step: 'order',
            names: shuffledNames,
            results: Array(shuffledNames.length).fill(null),
            remaining: createShuffledNumberPool(),
            last_number: null,
            round: 1,
            tied_indices: [],
          },
        };
      },
      true
    );
  }, [updateState]);

  const reshufflePedraOrder = useCallback(() => {
    if (pedraDrawingRef.current) return;
    audioEngine.unlock();
    audioEngine.playClick();
    updateState(
      (prev) => {
        const cleanedNames = prev.pedra_maior.names.map((name, idx) =>
          name.trim().length > 0 ? name.trim() : `Participante ${idx + 1}`
        );
        const shuffledNames = shuffleArray(cleanedNames);
        return {
          ...prev,
          pedra_maior: {
            ...prev.pedra_maior,
            step: 'order',
            names: shuffledNames,
            results: Array(shuffledNames.length).fill(null),
            last_number: null,
            tied_indices: [],
          },
        };
      },
      true
    );
  }, [updateState]);

  const startPedraDrawPhase = useCallback(() => {
    if (pedraDrawingRef.current) return;
    audioEngine.unlock();
    audioEngine.playClick();
    updateState(
      (prev) => {
        const names = prev.pedra_maior.names.map((name, idx) =>
          name.trim().length > 0 ? name.trim() : `Participante ${idx + 1}`
        );
        return {
          ...prev,
          pedra_maior: {
            ...prev.pedra_maior,
            step: 'draw',
            names,
            results: Array(names.length).fill(null),
            remaining: createShuffledNumberPool(),
            last_number: null,
            round: 1,
            tied_indices: [],
          },
        };
      },
      true
    );
  }, [updateState]);

  const goBackPedraStep = useCallback(() => {
    if (pedraDrawingRef.current) return;
    audioEngine.playClick();
    updateState(
      (prev) => {
        const prevStep: PedraMaiorState['step'] =
          prev.pedra_maior.step === 'draw'
            ? 'order'
            : prev.pedra_maior.step === 'order'
              ? 'names'
              : 'count';
        return {
          ...prev,
          pedra_maior: {
            ...prev.pedra_maior,
            step: prevStep,
            results: prev.pedra_maior.step === 'draw'
              ? Array(prev.pedra_maior.names.length).fill(null)
              : prev.pedra_maior.results,
            last_number: prev.pedra_maior.step === 'draw' ? null : prev.pedra_maior.last_number,
            round: prev.pedra_maior.step === 'draw' ? 1 : prev.pedra_maior.round,
            tied_indices: [],
          },
        };
      },
      true
    );
  }, [updateState]);

  const resetPedraMaior = useCallback(() => {
    if (pedraDrawingRef.current) return;
    audioEngine.playClick();
    updateState(
      (prev) => ({
        ...prev,
        pedra_maior: createDefaultPedraMaior(),
      }),
      true
    );
  }, [updateState]);

  const completePedraSingleDraw = useCallback(
    (revealedNumber: number) => {
      if (isTV) {
        if (!pedraDrawingRef.current) return;
        pedraDrawingRef.current = false;
        pedraPendingRef.current = null;
        pedraCurrentIdxRef.current = null;
        setPedraDrawing(false);
        setPedraPendingNumber(null);
        setPedraCurrentIndex(null);
        return;
      }
      if (!pedraDrawingRef.current) return;
      const targetNum = pedraPendingRef.current ?? revealedNumber;
      const participantIdx = pedraCurrentIdxRef.current;

      if (pedraFallbackTimerRef.current !== null) {
        window.clearTimeout(pedraFallbackTimerRef.current);
        pedraFallbackTimerRef.current = null;
      }

      pedraDrawingRef.current = false;
      pedraPendingRef.current = null;
      pedraCurrentIdxRef.current = null;
      setPedraDrawing(false);
      setPedraPendingNumber(null);
      setPedraCurrentIndex(null);

      if (participantIdx === null) return;

      // Compute next Pedra Maior state synchronously BEFORE updateState (React 18 batching safety!)
      const curSnapshot = stateRef.current;
      const nextResults = [...curSnapshot.pedra_maior.results];
      nextResults[participantIdx] = targetNum;
      const nextRemaining = curSnapshot.pedra_maior.remaining.filter((n) => n !== targetNum);
      const pmFinal: PedraMaiorState = {
        ...curSnapshot.pedra_maior,
        results: nextResults,
        remaining: nextRemaining.length > 0 ? nextRemaining : createShuffledNumberPool(),
        last_number: targetNum,
      };

      updateState(
        (prev) => ({
          ...prev,
          pedra_maior: pmFinal,
        }),
        true
      );

      audioEngine.setCageSpinIntensity(0);
      audioEngine.playRevealChime(numberToLetter(targetNum));

      const nextStatus = computePedraStatus(pmFinal);
      const winnerName = nextStatus.winnerIndex === null ? null : pmFinal.names[nextStatus.winnerIndex];
      const prize = curSnapshot.total_prizes === 1 ? 'prêmio único' : `prêmio ${curSnapshot.current_prize_index}`;

      audioEngine
        .speakBall(targetNum)
        .then(() => {
          if (winnerName && stateRef.current.narrator_enabled) {
            return audioEngine.speakText(`Parabéns, ${winnerName}! Você ganhou o ${prize}!`);
          }
        })
        .catch(() => {});
    },
    [isTV, updateState, showToast]
  );

  const startPedraSingleDraw = useCallback(() => {
    if (isTV || pedraDrawingRef.current) return;
    const pm = stateRef.current.pedra_maior;
    if (pm.step !== 'draw') return;

    const status = computePedraStatus(pm);
    if (status.nextIndex === null) return;

    const pool = pm.remaining.length > 0 ? pm.remaining : createShuffledNumberPool();
    const targetNumber = pool[Math.floor(Math.random() * pool.length)];
    const spinDuration = Math.min(3.0, Math.max(2.2, stateRef.current.spin_duration * 0.8));

    audioEngine.unlock();
    audioEngine.playClick();

    pedraDrawingRef.current = true;
    pedraPendingRef.current = targetNumber;
    pedraCurrentIdxRef.current = status.nextIndex;
    setPedraDrawing(true);
    setPedraPendingNumber(targetNumber);
    setPedraCurrentIndex(status.nextIndex);

    sendMessage({
      type: 'pedra_draw_trigger',
      payload: {
        targetNumber,
        participantIndex: status.nextIndex,
        spinDuration,
      },
    });

    if (pedraFallbackTimerRef.current !== null) {
      window.clearTimeout(pedraFallbackTimerRef.current);
    }
    pedraFallbackTimerRef.current = window.setTimeout(() => {
      pedraFallbackTimerRef.current = null;
      if (pedraDrawingRef.current && pedraPendingRef.current === targetNumber) {
        completePedraSingleDraw(targetNumber);
      }
    }, Math.round((spinDuration + 4.0) * 1000));
  }, [isTV, sendMessage, completePedraSingleDraw]);

  const startPedraTieBreaker = useCallback(() => {
    if (isTV || pedraDrawingRef.current) return;
    const pm = stateRef.current.pedra_maior;
    const status = computePedraStatus(pm);
    if (!status.isTie || status.tiedWinners.length < 2) return;

    audioEngine.unlock();
    audioEngine.playClick();

    const shuffledTied = shuffleArray(status.tiedWinners);

    updateState(
      (prev) => {
        const nextResults = [...prev.pedra_maior.results];
        for (const idx of shuffledTied) {
          nextResults[idx] = null;
        }
        const needFreshPool = prev.pedra_maior.remaining.length < shuffledTied.length;
        return {
          ...prev,
          pedra_maior: {
            ...prev.pedra_maior,
            results: nextResults,
            remaining: needFreshPool ? createShuffledNumberPool() : prev.pedra_maior.remaining,
            last_number: null,
            round: (prev.pedra_maior.round ?? 1) + 1,
            tied_indices: shuffledTied,
          },
        };
      },
      true
    );
  }, [isTV, updateState]);

  const pedraStatus = useMemo(() => computePedraStatus(state.pedra_maior), [state.pedra_maior]);

  // ===== GLOBAL KEYBOARD SHORTCUTS (Operator & TV Fullscreen) =====
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isTV) {
        if (!isInputFocused && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'f') {
          e.preventDefault();
          toggleFullscreen();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (isInputFocused) {
          target?.blur();
        }
        if (roundSetupOpen && stateRef.current.round_configured) setRoundSetupManualOpen(false);
        else if (bingoOverlay) closeBingo();
        else if (reviewOverlay) closeReview();
        else if (miniGame.active && !miniGame.drawing) closeMiniGames();
        else if (eventManagementOpen) setEventManagementOpen(false);
        else if (intermissionModalOpen) setIntermissionModalOpen(false);
        else if (cardsModalOpen) setCardsModalOpen(false);
        else if (settingsModalOpen) setSettingsModalOpen(false);
        else if (pedraOverlay && !pedraDrawingRef.current) setPedraOverlay(false);
        return;
      }

      if (isInputFocused || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (pedraOverlay && stateRef.current.pedra_maior.step === 'draw') {
          startPedraSingleDraw();
          return;
        }
        if (anyOverlayOpen) return;
        if (stateRef.current.auto_mode) {
          toggleAutoRunning();
        } else {
          startDraw();
        }
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'b') {
        if (!roundSetupOpen && !settingsModalOpen && !cardsModalOpen && !pedraOverlay) {
          e.preventDefault();
          triggerBingo();
        }
      } else if (lower === 'v') {
        if (!roundSetupOpen && !bingoOverlay && !settingsModalOpen && !cardsModalOpen && !pedraOverlay) {
          e.preventDefault();
          if (reviewOverlay) closeReview();
          else openReview();
        }
      } else if (lower === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (lower === 'r') {
        if (!anyOverlayOpen) {
          e.preventDefault();
          repeatCurrentBall();
        }
      } else if (lower === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (lower === 'z') {
        if (!anyOverlayOpen) {
          e.preventDefault();
          requestUndoLastDraw();
        }
      } else if (lower === 'i') {
        if (!anyOverlayOpen) {
          e.preventDefault();
          openIntermissionModal();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isTV,
    anyOverlayOpen,
    roundSetupOpen,
    bingoOverlay,
    reviewOverlay,
    pedraOverlay,
    cardsModalOpen,
    settingsModalOpen,
    intermissionModalOpen,
    eventManagementOpen,
    miniGame.active,
    miniGame.drawing,
    startDraw,
    toggleAutoRunning,
    startPedraSingleDraw,
    triggerBingo,
    closeBingo,
    openReview,
    closeReview,
    closeMiniGames,
    toggleFullscreen,
    repeatCurrentBall,
    toggleMute,
    requestUndoLastDraw,
    openIntermissionModal,
  ]);

  remoteDispatchRef.current = (cmd: RemoteCommandPayload) => {
    if (isTV) return;
    audioEngine.unlock();
    const cur = stateRef.current;
    switch (cmd.action) {
      case 'draw':
        if (cur.intermission.active) {
          updateIntermission({ active: false, endsAt: null });
        }
        if (cur.auto_mode) {
          toggleAutoRunning();
        } else {
          startDraw();
        }
        showToast('📱 Remoto: Sorteio acionado', 1800);
        break;
      case 'repeat':
        repeatCurrentBall();
        showToast('📱 Remoto: Repetindo bola', 1800);
        break;
      case 'undo':
        if (!isDrawingRef.current && cur.drawn.length > 0) {
          executeUndoLastDraw();
        }
        break;
      case 'toggle_auto':
        if (cur.auto_mode) {
          toggleAutoRunning();
        } else {
          setAutoRunning(true);
        }
        showToast('📱 Remoto: Modo automático alternado', 1800);
        break;
      case 'set_auto_mode':
        if (typeof cmd.bool === 'boolean') {
          setAutoMode(cmd.bool);
        }
        break;
      case 'set_auto_interval':
        if (typeof cmd.value === 'number') {
          setAutoInterval(cmd.value);
        }
        break;
      case 'bingo':
        triggerBingo();
        showToast('📱 Remoto: BINGO acionado!', 2200);
        break;
      case 'bingo_confirm_card':
        if (bingoOverlay && !bingoPrizeConfirmed) {
          confirmBingoCard();
          showToast('📱 Remoto: BINGO confirmado!', 2400);
        }
        break;
      case 'bingo_reject_card':
        if (bingoOverlay && !bingoPrizeConfirmed) {
          rejectBingoCard();
        }
        break;
      case 'bingo_complete_prize':
        if (bingoOverlay || pedraOverlay) {
          completeCurrentPrize();
        }
        break;
      case 'bingo_record_winner': {
        const cleanWinner = typeof cmd.text === 'string' ? cmd.text.trim() : '';
        if (!cleanWinner) break;
        const prizeInfo = getCurrentPrizeInfo(cur);
        const patternSummary =
          cur.game_mode === 'na_louca'
            ? formatNaLoucaLabel(cur.na_louca_target)
            : cur.game_mode === 'pe_frio'
              ? 'Pé Frio (0 acertos)'
              : formatActivePatternsSummary(normalizeActivePatterns(cur.active_patterns, cur.pattern_id));
        recordWinner({
          roundNumber: cur.round_number,
          roundLabel: cur.round_label || undefined,
          prizeIndex: prizeInfo.index,
          prizeTitle: prizeInfo.title || prizeInfo.label,
          prizeValue: prizeInfo.value || undefined,
          winnerName: cleanWinner,
          cardCode: cmd.secondaryText || undefined,
          patternSummary,
          ballsCount: cur.drawn.length,
        });
        break;
      }
      case 'bingo_start_pedra':
        startPedraFromVerifiedWinners(cmd.value ?? 2);
        break;
      case 'review':
        if (reviewOverlay) closeReview();
        else openReview();
        break;
      case 'review_mode':
        setReviewViewMode(cmd.mode === 'order' ? 'order' : 'grid');
        if (!reviewOverlay) openReview();
        break;
      case 'close_overlay':
        closeActiveOverlay();
        break;
      case 'sfx':
        if (cmd.effect) {
          playSoundboard(cmd.effect);
          showToast(`📱 Remoto: Efeito ${cmd.effect}`, 1600);
        }
        break;
      case 'intermission_toggle':
        toggleIntermission();
        break;
      case 'intermission_preset': {
        const now = Date.now();
        if (cmd.mode === 'break5') {
          updateIntermission({
            active: true,
            title: 'Intervalo do Evento',
            message: 'Voltamos em 5 minutos com a próxima rodada! Aproveite para garantir novas cartelas.',
            endsAt: now + 5 * 60_000,
          });
        } else if (cmd.mode === 'cards') {
          updateIntermission({
            active: true,
            title: 'Venda de Cartelas Aberta!',
            message: 'Garanta sua cartela ou combo com nossa equipe antes do início da próxima rodada!',
            endsAt: null,
          });
        } else if (cmd.mode === 'pix') {
          updateIntermission({
            active: true,
            title: 'Pagamento via PIX',
            message: 'Escaneie o QR Code na tela para pagar seu combo ou cartela com rapidez!',
            endsAt: null,
          });
        } else if (cmd.mode === 'next_round') {
          updateIntermission({
            active: true,
            title: 'Próxima Rodada em Breve',
            message: 'Preparem suas cartelas! O próximo sorteio começa já já.',
            endsAt: now + 3 * 60_000,
          });
        }
        break;
      }
      case 'intermission_timer':
        if (typeof cmd.value === 'number') {
          if (cmd.value <= 0) {
            updateIntermission({ endsAt: null });
          } else {
            const base = Math.max(Date.now(), cur.intermission.endsAt ?? Date.now());
            updateIntermission({ active: true, endsAt: base + cmd.value * 60_000 });
          }
        }
        break;
      case 'pedra_open':
        openPedraMaior();
        break;
      case 'pedra_set_count':
        if (!pedraDrawingRef.current && typeof cmd.value === 'number') {
          const count = Math.max(2, Math.min(PEDRA_COUNT_MAX, Math.round(cmd.value)));
          updateState(
            (prev) => {
              const names = Array.from({ length: count }, (_, idx) => {
                const existing = prev.pedra_maior.names[idx]?.trim();
                return existing || `Participante ${idx + 1}`;
              });
              return {
                ...prev,
                pedra_maior: {
                  ...prev.pedra_maior,
                  step: 'names',
                  count_text: String(count),
                  names,
                  results: Array(count).fill(null),
                  remaining: createShuffledNumberPool(),
                  last_number: null,
                  round: 1,
                  tied_indices: [],
                },
              };
            },
            true
          );
          if (!pedraOverlay) setPedraOverlay(true);
        }
        break;
      case 'pedra_set_name':
        if (!pedraDrawingRef.current && typeof cmd.value === 'number') {
          setPedraName(cmd.value, cmd.text ?? '');
        }
        break;
      case 'pedra_add_participant':
        addPedraParticipant(cmd.text);
        break;
      case 'pedra_remove_participant':
        if (typeof cmd.value === 'number') {
          removePedraParticipant(cmd.value);
        }
        break;
      case 'pedra_shuffle':
        shufflePedraOrder();
        break;
      case 'pedra_start_draw':
        startPedraDrawPhase();
        break;
      case 'pedra_draw_next':
        startPedraSingleDraw();
        break;
      case 'pedra_tiebreaker':
        startPedraTieBreaker();
        break;
      case 'pedra_finish_next_round':
        startNextRoundSetup();
        break;
      case 'minigame_open':
        openMiniGames();
        break;
      case 'minigame_tab':
        if (cmd.mode === 'bicho' || cmd.mode === 'nomes') {
          setMiniGameTab(cmd.mode);
        }
        break;
      case 'minigame_spin':
        startMiniGameSpin();
        break;
      case 'minigame_close':
        closeMiniGames();
        break;
      case 'winners_wall_toggle':
        toggleWinnersWall();
        break;
      case 'round_quick_start':
        if (roundSetupOpenRef.current) {
          configureAndStartRound(cur.active_patterns, cur.total_prizes, cur.custom_pattern, cur.prizes);
        }
        break;
      case 'audio_toggle_narrator':
        setNarratorEnabled(!cur.narrator_enabled);
        break;
      case 'audio_toggle_sfx':
        setSfxEnabled(!cur.sfx_enabled);
        break;
      case 'audio_toggle_bgm':
        setBgmEnabled(!cur.bgm_enabled);
        break;
      case 'audio_set_volume':
        if (typeof cmd.value === 'number') {
          setVolume(cmd.value);
        }
        break;
      default:
        break;
    }
  };

  return {
    state,
    hydrated,
    isDrawing,
    pendingNumber,
    tvSpinDuration,
    autoProgress,
    narratorSpeaking,
    roundSetupOpen,
    bingoOverlay,
    bingoPrizeConfirmed,
    reviewOverlay,
    reviewViewMode,
    setReviewViewMode,
    pedraOverlay,
    cardsModalOpen,
    cardsModalTab,
    verifyCardId,
    settingsModalOpen,
    intermissionModalOpen,
    eventManagementOpen,
    winnersWallOpen,
    tvWinnersWallList,
    eventData,
    miniGame,
    pedraDrawing,
    pedraPendingNumber,
    pedraCurrentIndex,
    pedraStatus,
    resetArmed,
    undoArmed,
    wsConnected,
    tvClientCount,
    remoteClientCount,
    isFullscreen,
    toastMessage,
    porUmaBolaStats,

    // Round Setup & Multi-Prize Progression
    configureAndStartRound,
    completeCurrentPrize,
    startNextRoundSetup,
    openRoundSetup,
    closeRoundSetup,

    // Main draw
    startDraw,
    completeDraw,
    repeatCurrentBall,
    toggleMute,
    requestUndoLastDraw,
    requestResetGame,
    resetGameImmediate,

    // Mode & settings
    setAutoMode,
    toggleAutoRunning,
    setAutoRunning,
    setAutoInterval,
    setNarratorEnabled,
    setSfxEnabled,
    setVolume,
    setVoiceId,
    setGlobeTheme,
    setSpinDuration,
    setActivePatterns,
    toggleActivePattern,
    selectAllPatterns,
    setPatternId,
    toggleCustomPatternCell,
    setHdmiKeepAlive,
    setEventTitle,
    setEventSubtitle,
    setEventHonoree,
    setCardSeed,
    updateCardBatch,
    rotateNaLoucaPattern,
    setEventLogo,
    setSponsors,
    setEventTheme,
    setTickerEnabled,
    setBgmEnabled,
    setBgmVolume,
    playSoundboard,
    updateIntermission,
    toggleIntermission,
    showToast,

    // Overlays
    openReview,
    closeReview,
    triggerBingo,
    closeBingo,
    confirmBingoCard,
    rejectBingoCard,
    dismissBingo: closeBingo,
    openCardsModal,
    setCardsModalTab,
    setVerifyCardId,
    closeCardsModal,
    openSettingsModal,
    closeSettingsModal,
    openIntermissionModal,
    closeIntermissionModal,
    openEventManagementModal,
    closeEventManagementModal,
    toggleWinnersWall,
    recordWinner,
    removeWinner,
    createCombosBatch,
    updateCombo,
    addExpense,
    removeExpense,
    addPixKey,
    removePixKey,
    clearAuditLog,
    openMiniGames,
    closeMiniGames,
    setMiniGameTab,
    setMiniGameTitle,
    generateMiniGameEntries,
    updateMiniGameBuyer,
    toggleMiniGameEliminated,
    clearMiniGameHistory,
    startMiniGameSpin,
    closeActiveOverlay,
    toggleFullscreen,

    // Pedra Maior
    openPedraMaior,
    startPedraFromVerifiedWinners,
    closePedraMaior,
    setPedraCountText,
    confirmPedraCount,
    setPedraName,
    addPedraParticipant,
    removePedraParticipant,
    shufflePedraOrder,
    reshufflePedraOrder,
    startPedraDrawPhase,
    goBackPedraStep,
    resetPedraMaior,
    startPedraSingleDraw,
    completePedraSingleDraw,
    startPedraTieBreaker,
  };
}

export type BingoStore = ReturnType<typeof useBingoStore>;
