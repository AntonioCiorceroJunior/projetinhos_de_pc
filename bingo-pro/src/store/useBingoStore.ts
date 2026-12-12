import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../audio';
import {
  AISettings,
  BingoPatternId,
  BingoPersistedState,
  EventThemeId,
  GlobeTheme,
  numberToLetter,
  PEDRA_COUNT_MAX,
  PedraMaiorState,
  ShowmanPersonality,
  TOTAL_NUMBERS,
  TVSyncState,
  VoiceId,
  WSMessage,
} from '../types';
import { createDefaultCustomPattern, normalizeCustomPattern } from '../utils/patterns';

const LOCAL_STORAGE_KEY = 'bingo-pro-state-v1';
const BROADCAST_CHANNEL_NAME = 'bingo-pro-sync';

export type CardsModalTab = 'scan' | 'manual';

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
    pattern_id: 'full_card',
    custom_pattern: createDefaultCustomPattern(),
    card_seed: 'BINGO-2026',
    event_title: 'BINGO',
    round_number: 1,
    round_configured: false,
    total_prizes: 1,
    current_prize_index: 1,
    ai: { ...DEFAULT_AI_SETTINGS },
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

  const total_prizes =
    typeof obj.total_prizes === 'number' && Number.isFinite(obj.total_prizes)
      ? Math.max(1, Math.min(20, Math.round(obj.total_prizes)))
      : defaults.total_prizes;

  const current_prize_index =
    typeof obj.current_prize_index === 'number' && Number.isFinite(obj.current_prize_index)
      ? Math.max(1, Math.min(total_prizes, Math.round(obj.current_prize_index)))
      : defaults.current_prize_index;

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
    pattern_id: isValidPatternId(obj.pattern_id) ? obj.pattern_id : defaults.pattern_id,
    custom_pattern: normalizeCustomPattern(obj.custom_pattern),
    card_seed: typeof obj.card_seed === 'string' && obj.card_seed.trim() ? obj.card_seed : defaults.card_seed,
    event_title:
      typeof obj.event_title === 'string' && obj.event_title.trim() ? obj.event_title : defaults.event_title,
    round_number,
    round_configured,
    total_prizes,
    current_prize_index,
    ai: normalizeAISettings(obj.ai),
  };
}

function isValidPatternId(v: unknown): v is BingoPatternId {
  return (
    v === 'full_card' ||
    v === 'any_line' ||
    v === 'horizontal_line' ||
    v === 'vertical_line' ||
    v === 'diagonal' ||
    v === 'four_corners' ||
    v === 'letter_x' ||
    v === 'cross' ||
    v === 'letter_l' ||
    v === 'frame' ||
    v === 'custom'
  );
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
  const [autoProgress, setAutoProgress] = useState(0);

  // Overlays & modals
  const [bingoOverlay, setBingoOverlay] = useState(false);
  const [bingoPrizeConfirmed, setBingoPrizeConfirmed] = useState(false);
  const resumeAutoAfterReviewRef = useRef(false);
  const resumeAutoAfterBingoRef = useRef(false);
  const [reviewOverlay, setReviewOverlay] = useState(false);
  const [pedraOverlay, setPedraOverlay] = useState(false);
  const [cardsModalOpen, setCardsModalOpen] = useState(false);
  const [cardsModalTab, setCardsModalTab] = useState<CardsModalTab>('scan');
  const [verifyCardId, setVerifyCardId] = useState<string>('1');
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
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

  const wsRef = useRef<WebSocket | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const drawFallbackTimerRef = useRef<number | null>(null);
  const pedraFallbackTimerRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);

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

  // Sync audioEngine parameters whenever state changes (operator side only)
  useEffect(() => {
    if (isTV) return;
    audioEngine.setSfxEnabled(state.sfx_enabled);
    audioEngine.setNarratorEnabled(state.narrator_enabled);
    audioEngine.setVolume(state.volume);
    audioEngine.setVoice(state.voice_id);
  }, [isTV, state.sfx_enabled, state.narrator_enabled, state.volume, state.voice_id]);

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

  // Build TVSyncState snapshot
  const buildSyncSnapshot = useCallback((): TVSyncState => {
    return {
      state: stateRef.current,
      isDrawing: isDrawingRef.current,
      pendingNumber: pendingNumberRef.current,
      bingoOverlay,
      bingoPrizeConfirmed: bingoOverlay && bingoPrizeConfirmed,
      reviewOverlay,
      pedraOverlay,
      pedraDrawing: pedraDrawingRef.current,
      pedraPendingNumber: pedraPendingRef.current,
      pedraCurrentIndex: pedraCurrentIdxRef.current,
      roundSetupOpen: roundSetupOpenRef.current,
      autoProgress,
    };
  }, [bingoOverlay, bingoPrizeConfirmed, reviewOverlay, pedraOverlay, autoProgress]);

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
    sendMessage({ type: 'sync', payload: buildSyncSnapshot() });
  }, [isTV, sendMessage, buildSyncSnapshot]);

  // Initial state hydration from /api/state (with localStorage fallback)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/state', { cache: 'no-store' });
        if (!res.ok) throw new Error('API unavailable');
        const json = await res.json();
        if (cancelled) return;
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
        if (cancelled) return;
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

  // Handle incoming sync messages (both WS and BroadcastChannel)
  const handleIncomingMessage = useCallback(
    (msg: WSMessage) => {
      if (!msg || typeof msg !== 'object') return;

      if (!isTV) {
        if (msg.type === 'request_sync') {
          sendMessage({ type: 'sync', payload: buildSyncSnapshot() });
        }
        return;
      }

      // TV mode handlers
      if (msg.type === 'sync' && msg.payload) {
        const p = msg.payload;
        const incomingState = p.state;
        const totalPrizes =
          typeof incomingState?.total_prizes === 'number' && Number.isFinite(incomingState.total_prizes)
            ? Math.max(1, Math.min(20, Math.round(incomingState.total_prizes)))
            : 1;
        const currentPrizeIndex =
          typeof incomingState?.current_prize_index === 'number' &&
          Number.isFinite(incomingState.current_prize_index)
            ? Math.max(1, Math.min(totalPrizes, Math.round(incomingState.current_prize_index)))
            : 1;
        const roundNumber =
          typeof incomingState?.round_number === 'number' &&
          Number.isInteger(incomingState.round_number) &&
          incomingState.round_number >= 1
            ? incomingState.round_number
            : 1;
        const drawnCount = Array.isArray(incomingState?.drawn) ? incomingState.drawn.length : 0;
        const roundConfigured =
          typeof incomingState?.round_configured === 'boolean'
            ? incomingState.round_configured
            : drawnCount > 0;

        setState({
          ...incomingState,
          round_number: roundNumber,
          round_configured: roundConfigured,
          total_prizes: totalPrizes,
          current_prize_index: currentPrizeIndex,
          ai: normalizeAISettings(incomingState?.ai),
        });
        setIsDrawing(p.isDrawing);
        setPendingNumber(p.pendingNumber);
        setBingoOverlay(p.bingoOverlay);
        setBingoPrizeConfirmed(p.bingoPrizeConfirmed === true);
        setReviewOverlay(p.reviewOverlay);
        setPedraOverlay(p.pedraOverlay);
        setPedraDrawing(p.pedraDrawing);
        setPedraPendingNumber(p.pedraPendingNumber);
        setPedraCurrentIndex(p.pedraCurrentIndex);
        setTvRoundSetupOpen(
          typeof p.roundSetupOpen === 'boolean'
            ? p.roundSetupOpen
            : !roundConfigured && drawnCount === 0
        );
        setAutoProgress(p.autoProgress);
      } else if (msg.type === 'draw_trigger' && msg.payload) {
        setIsDrawing(true);
        setPendingNumber(msg.payload.targetNumber);
        setAutoProgress(0);
      } else if (msg.type === 'pedra_draw_trigger' && msg.payload) {
        setPedraOverlay(true);
        setPedraDrawing(true);
        setPedraPendingNumber(msg.payload.targetNumber);
        setPedraCurrentIndex(msg.payload.participantIndex);
      }
    },
    [isTV, sendMessage, buildSyncSnapshot]
  );

  const handleIncomingRef = useRef(handleIncomingMessage);
  handleIncomingRef.current = handleIncomingMessage;

  // WebSocket + BroadcastChannel lifecycle
  useEffect(() => {
    let closed = false;
    let reconnectDelay = 800;
    let reconnectTimer: number | null = null;

    // BroadcastChannel fallback for pure Vite dev mode or same-browser second tab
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
          } catch {
            // ignore
          }
        } else {
          try {
            ws.send(JSON.stringify({ type: 'sync', payload: buildSyncSnapshot() } satisfies WSMessage));
          } catch {
            // ignore
          }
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
        } catch {
          // ignore
        }
      };
    };

    connectWS();

    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      if (bcRef.current) {
        bcRef.current.close();
        bcRef.current = null;
      }
    };
  }, [isTV, buildSyncSnapshot]);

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
    reviewOverlay,
    pedraOverlay,
    pedraDrawing,
    pedraPendingNumber,
    pedraCurrentIndex,
    roundSetupOpen,
    autoProgress,
    broadcastSync,
  ]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  // Generic state updater helper
  const updateState = useCallback(
    (updater: (prev: BingoPersistedState) => BingoPersistedState, immediate = false) => {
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
      if (isTV) return;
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

      let isNowFinished = false;

      updateState((prev) => {
        const alreadyDrawn = prev.drawn.includes(finalNumber);
        const nextDrawn = alreadyDrawn ? prev.drawn : [...prev.drawn, finalNumber];
        const nextRemaining = prev.remaining.filter((n) => n !== finalNumber);
        isNowFinished = nextRemaining.length === 0;
        return {
          ...prev,
          remaining: nextRemaining,
          drawn: nextDrawn,
          current: finalNumber,
          pending: null,
          finished: isNowFinished,
          auto_running: isNowFinished ? false : prev.auto_running,
          auto_elapsed: 0,
        };
      }, true);

      audioEngine.setCageSpinIntensity(0);
      audioEngine.playRevealChime(numberToLetter(finalNumber));

      const speechSeq = ++drawSpeechSeqRef.current;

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
    },
    [isTV, updateState]
  );

  const startDraw = useCallback(() => {
    if (isTV) return;
    const cur = stateRef.current;
    if (roundSetupOpenRef.current || !cur.round_configured) return;
    if (isDrawingRef.current || cur.finished || cur.remaining.length === 0) return;

    drawSpeechSeqRef.current += 1;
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
  }, [isTV, updateState, showToast]);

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
    (patternId: BingoPatternId, totalPrizes: number, customPattern?: boolean[][]) => {
      if (isTV) return;
      const clampedPrizes = Math.max(1, Math.min(20, Math.round(Number.isFinite(totalPrizes) ? totalPrizes : 1)));
      audioEngine.unlock();
      audioEngine.playClick();

      const currentRound = stateRef.current.round_number;

      updateState(
        (prev) => ({
          ...prev,
          pattern_id: patternId,
          custom_pattern: customPattern ? normalizeCustomPattern(customPattern) : prev.custom_pattern,
          total_prizes: clampedPrizes,
          current_prize_index: 1,
          round_configured: true,
        }),
        true
      );
      setRoundSetupManualOpen(false);
      showToast(
        clampedPrizes === 1
          ? `Rodada ${currentRound} iniciada! Prêmio Único.`
          : `Rodada ${currentRound} iniciada! Valendo Prêmio 1 de ${clampedPrizes}.`,
        3200
      );
    },
    [isTV, updateState, showToast]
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
    setPedraOverlay(false);
    setReviewOverlay(false);
    setCardsModalOpen(false);
    setSettingsModalOpen(false);
    setRoundSetupManualOpen(false);

    const nextRound = stateRef.current.round_number + 1;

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
        round_configured: false,
        current_prize_index: 1,
        pedra_maior: createDefaultPedraMaior(),
      }),
      true
    );
    showToast(`Configure o padrão e os prêmios da Rodada ${nextRound}.`, 3200);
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
      setPedraOverlay(false);

      updateState(
        (prev) => ({
          ...prev,
          current_prize_index: Math.min(prev.total_prizes, prev.current_prize_index + 1),
          auto_running: resumeAuto && prev.auto_mode && !prev.finished && prev.remaining.length > 0,
          auto_elapsed: 0,
          pedra_maior: createDefaultPedraMaior(),
        }),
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
    setPedraOverlay(false);
    setReviewOverlay(false);
    setRoundSetupManualOpen(false);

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
        round_configured: false,
        current_prize_index: 1,
        pedra_maior: createDefaultPedraMaior(),
      }),
      true
    );
    showToast('Rodada reiniciada! Escolha o padrão e o número de prêmios.', 3200);
  }, [isTV, updateState, showToast]);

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
    roundSetupOpen || bingoOverlay || reviewOverlay || pedraOverlay || cardsModalOpen || settingsModalOpen;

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
      if (audioEngine.isSpeaking()) {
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

  const setPatternId = useCallback(
    (pattern_id: BingoPatternId) => {
      audioEngine.unlock();
      audioEngine.playClick();
      updateState((prev) => ({ ...prev, pattern_id }), true);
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
        return {
          ...prev,
          pattern_id: 'custom',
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
    [isTV, updateState]
  );

  // ===== OVERLAY CONTROLS =====
  const openReview = useCallback(() => {
    if (reviewOverlay) return;
    resumeAutoAfterReviewRef.current = stateRef.current.auto_running;
    audioEngine.unlock();
    audioEngine.playClick();
    pauseAutoIfRunning();
    setReviewOverlay(true);
  }, [pauseAutoIfRunning, reviewOverlay]);

  const closeReview = useCallback(() => {
    audioEngine.playClick();
    setReviewOverlay(false);
  }, []);

  const triggerBingo = useCallback(() => {
    const cur = stateRef.current;
    if (isTV || bingoOverlay || isDrawingRef.current || pedraDrawingRef.current || !cur.round_configured || !cur.drawn.length) return;
    resumeAutoAfterBingoRef.current = cur.auto_running || (reviewOverlay && resumeAutoAfterReviewRef.current);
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
    audioEngine.playClick();
    setBingoOverlay(false);
  }, [bingoPrizeConfirmed]);

  const confirmBingoCard = useCallback(() => {
    setBingoPrizeConfirmed(true);
  }, []);

  const rejectBingoCard = useCallback(() => {
    if (bingoPrizeConfirmed) return;
    setBingoOverlay(false);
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
    audioEngine.unlock();
    audioEngine.playClick();
    pauseAutoIfRunning();
    setSettingsModalOpen(true);
  }, [pauseAutoIfRunning]);

  const closeSettingsModal = useCallback(() => {
    audioEngine.playClick();
    setSettingsModalOpen(false);
  }, []);

  const closeActiveOverlay = useCallback(() => {
    if (bingoOverlay) closeBingo();
    else if (reviewOverlay) setReviewOverlay(false);
    else if (cardsModalOpen) setCardsModalOpen(false);
    else if (settingsModalOpen) setSettingsModalOpen(false);
    else if (pedraOverlay && !pedraDrawingRef.current) setPedraOverlay(false);
  }, [bingoOverlay, closeBingo, reviewOverlay, cardsModalOpen, settingsModalOpen, pedraOverlay]);

  // ===== PEDRA MAIOR =====
  const openPedraMaior = useCallback(() => {
    resumeAutoAfterBingoRef.current = false;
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
      if (isTV || !pedraDrawingRef.current) return;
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

      let nextPmSnapshot: PedraMaiorState | null = null;

      updateState((prev) => {
        const nextResults = [...prev.pedra_maior.results];
        nextResults[participantIdx] = targetNum;
        const nextRemaining = prev.pedra_maior.remaining.filter((n) => n !== targetNum);
        const nextPm: PedraMaiorState = {
          ...prev.pedra_maior,
          results: nextResults,
          remaining: nextRemaining.length > 0 ? nextRemaining : createShuffledNumberPool(),
          last_number: targetNum,
        };
        nextPmSnapshot = nextPm;
        return {
          ...prev,
          pedra_maior: nextPm,
        };
      }, true);

      audioEngine.setCageSpinIntensity(0);
      audioEngine.playRevealChime(numberToLetter(targetNum));

      const pmFinal = nextPmSnapshot ?? stateRef.current.pedra_maior;
      const nextStatus = computePedraStatus(pmFinal);
      const winnerName = nextStatus.winnerIndex === null ? null : pmFinal.names[nextStatus.winnerIndex];
      const cur = stateRef.current;
      const prize = cur.total_prizes === 1 ? 'prêmio único' : `prêmio ${cur.current_prize_index}`;

      audioEngine
        .speakBall(targetNum)
        .then(() => {
          if (winnerName && stateRef.current.narrator_enabled) {
            return audioEngine.speakText(`Parabéns, ${winnerName}! Você ganhou o ${prize}!`);
          }
        })
        .catch(() => {});
    },
    [isTV, updateState]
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

  // ===== GLOBAL KEYBOARD SHORTCUTS (Operator Mode) =====
  useEffect(() => {
    if (isTV) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (isInputFocused) {
          target?.blur();
        }
        if (roundSetupOpen && stateRef.current.round_configured) setRoundSetupManualOpen(false);
        else if (bingoOverlay) closeBingo();
        else if (reviewOverlay) setReviewOverlay(false);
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
      } else if (lower === 'z') {
        if (!anyOverlayOpen) {
          e.preventDefault();
          requestUndoLastDraw();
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
    startDraw,
    toggleAutoRunning,
    startPedraSingleDraw,
    triggerBingo,
    closeBingo,
    openReview,
    closeReview,
    toggleFullscreen,
    requestUndoLastDraw,
  ]);

  return {
    state,
    hydrated,
    isDrawing,
    pendingNumber,
    autoProgress,
    roundSetupOpen,
    bingoOverlay,
    bingoPrizeConfirmed,
    reviewOverlay,
    pedraOverlay,
    cardsModalOpen,
    cardsModalTab,
    verifyCardId,
    settingsModalOpen,
    pedraDrawing,
    pedraPendingNumber,
    pedraCurrentIndex,
    pedraStatus,
    resetArmed,
    undoArmed,
    wsConnected,
    isFullscreen,
    toastMessage,

    // Round Setup & Multi-Prize Progression
    configureAndStartRound,
    completeCurrentPrize,
    startNextRoundSetup,
    openRoundSetup,
    closeRoundSetup,

    // Main draw
    startDraw,
    completeDraw,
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
    setPatternId,
    toggleCustomPatternCell,
    setEventTitle,
    setCardSeed,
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
    closeActiveOverlay,
    toggleFullscreen,

    // Pedra Maior
    openPedraMaior,
    startPedraFromVerifiedWinners,
    closePedraMaior,
    setPedraCountText,
    confirmPedraCount,
    setPedraName,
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
