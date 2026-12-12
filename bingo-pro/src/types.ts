export type BingoLetter = 'B' | 'I' | 'N' | 'G' | 'O';

export const BINGO_LETTERS: BingoLetter[] = ['B', 'I', 'N', 'G', 'O'];

export const TOTAL_NUMBERS = 75;
export const PEDRA_COUNT_MAX = 30;

export const COLUMN_RANGES: Record<BingoLetter, [number, number]> = {
  B: [1, 15],
  I: [16, 30],
  N: [31, 45],
  G: [46, 60],
  O: [61, 75],
};

export const COLUMN_COLORS: Record<BingoLetter, { primary: string; dark: string; light: string; text: string }> = {
  B: { primary: '#1d74e8', dark: '#0e3c82', light: '#60a5fa', text: '#ffffff' },
  I: { primary: '#e03131', dark: '#8c1818', light: '#ff8787', text: '#ffffff' },
  N: { primary: '#f8fafc', dark: '#cbd5e1', light: '#ffffff', text: '#0f172a' },
  G: { primary: '#2b9e4b', dark: '#145a28', light: '#69db7c', text: '#ffffff' },
  O: { primary: '#f07119', dark: '#9c3d06', light: '#ffa94d', text: '#ffffff' },
};

export const LETTER_SPEECH_PT: Record<BingoLetter, string> = {
  B: 'Bê',
  I: 'I',
  N: 'Ene',
  G: 'Gê',
  O: 'Ó',
};

export function numberToLetter(num: number): BingoLetter {
  if (num <= 15) return 'B';
  if (num <= 30) return 'I';
  if (num <= 45) return 'N';
  if (num <= 60) return 'G';
  return 'O';
}

export function getColumnNumbers(letter: BingoLetter): number[] {
  const [start, end] = COLUMN_RANGES[letter];
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

export type GlobeTheme = 'classic_brass' | 'acrylic_tv' | 'casino_royale';

export type VoiceId = 'pt-BR-AntonioNeural' | 'pt-BR-FranciscaNeural' | 'system';

export type BingoPatternId =
  | 'full_card'
  | 'any_line'
  | 'horizontal_line'
  | 'vertical_line'
  | 'diagonal'
  | 'four_corners'
  | 'letter_x'
  | 'cross'
  | 'letter_l'
  | 'frame'
  | 'custom';

export interface PedraMaiorState {
  step: 'count' | 'names' | 'order' | 'draw';
  count_text: string;
  names: string[];
  results: (number | null)[];
  remaining: number[];
  last_number: number | null;
  round?: number;
  tied_indices?: number[];
}

export type ShowmanPersonality = 'tv_classico' | 'quermesse' | 'cassino' | 'divertido';

export type EventThemeId =
  | 'classico'
  | 'aniversario'
  | 'festa_junina'
  | 'natal'
  | 'corporativo'
  | 'cha_bebe'
  | 'beneficente';

export interface AISettings {
  showman_enabled: boolean;
  personality: ShowmanPersonality;
  ticker_enabled: boolean;
  voice_commands_enabled: boolean;
  speak_commentary: boolean;
  event_theme: EventThemeId;
  event_subtitle: string;
  event_honoree: string;
  current_prize: string;
  ollama_enabled: boolean;
  ollama_url: string;
  ollama_model: string;
  // Real-time 1s room vision & noisy-room voice controls
  wake_word_enabled: boolean;
  wake_word: string;
  live_vision_enabled: boolean;
  live_vision_speak: boolean;
  noise_gate: number;
}

export interface LiveVisionSnapshot {
  ok: boolean;
  facesCount: number;
  raisedHandsCount: number;
  motionScore: number;
  eventTag: 'none' | 'raised_hand' | 'crowd_energy' | 'new_faces' | 'quiet';
  ollamaComment?: string;
  elapsedMs: number;
  visionMs: number;
  ollamaMs?: number;
  error?: string;
}

export type CardOCRLayout =
  | 'bingo75'
  | 'bingo90'
  | 'five-by-five'
  | 'other-grid'
  | 'numbers-only'
  | 'multiple-cards'
  | 'unreadable';

export interface CardOCRResult {
  layout?: CardOCRLayout;
  ok: boolean;
  grid: (number | null)[][];
  confidences: number[][];
  detectedCount: number;
  rawTokens: Array<{ text: string; x: number; y: number; confidence: number }>;
  engine: 'apple-vision-offline';
  elapsedMs: number;
  error?: string;
}

export interface BingoPersistedState {
  remaining: number[];
  drawn: number[];
  current: number | null;
  pending: number | null;
  finished: boolean;
  narrator_enabled: boolean;
  auto_mode: boolean;
  auto_running: boolean;
  auto_interval: number;
  auto_elapsed: number;
  pedra_maior: PedraMaiorState;
  // Extended Pro settings
  sfx_enabled: boolean;
  volume: number;
  voice_id: VoiceId;
  globe_theme: GlobeTheme;
  spin_duration: number;
  pattern_id: BingoPatternId;
  custom_pattern: boolean[][];
  card_seed: string;
  event_title: string;
  round_number: number;
  round_configured: boolean;
  total_prizes: number;
  current_prize_index: number;
  ai: AISettings;
}

export type GlobeDrawPhase = 'idle' | 'spinning' | 'chute' | 'revealing';

export interface BingoGlobeProps {
  remainingNumbers: number[];
  currentNumber: number | null;
  theme: GlobeTheme;
  isDrawing: boolean;
  pendingNumber: number | null;
  spinDuration: number;
  onPhaseChange?: (phase: GlobeDrawPhase) => void;
  onSpinIntensity?: (intensity: number, impactStrength?: number) => void;
  onRevealComplete?: (number: number) => void;
  compact?: boolean;
}

export type AnnouncementKey =
  | 'bingo'
  | 'pedra_maior'
  | 'pedra_winner'
  | 'game_over'
  | 'welcome'
  | 'opening_classico'
  | 'opening_aniversario'
  | 'opening_festa_junina'
  | 'opening_natal'
  | 'opening_corporativo'
  | 'opening_cha_bebe'
  | 'opening_beneficente';

export interface AudioController {
  unlock(): void;
  setSfxEnabled(enabled: boolean): void;
  setNarratorEnabled(enabled: boolean): void;
  setVolume(volume: number): void;
  setVoice(voice: VoiceId): void;
  speakBall(number: number): Promise<void>;
  speakBallCallout(number: number, fallbackText?: string): Promise<void>;
  speakAnnouncement(key: AnnouncementKey): Promise<void>;
  speakText(text: string): Promise<void>;
  stopSpeech(): void;
  isSpeaking(): boolean;
  setCageSpinIntensity(intensity: number): void;
  playBallClack(strength?: number): void;
  playChuteDrop(): void;
  playRevealChime(letter: BingoLetter): void;
  playBingoFanfare(): void;
  playClick(): void;
  playCountdownTick(): void;
}

export interface BingoCard {
  id: number;
  code: string;
  seed: string;
  /** 5x5 grid indexed [row][col]; center [2][2] is 0 (FREE) */
  grid: number[][];
}

export interface CardVerificationResult {
  card: BingoCard;
  isWinner: boolean;
  matchedCells: boolean[][];
  missingCount: number;
  missingNumbers: number[];
  winningDescription: string;
}

export interface TVSyncState {
  state: BingoPersistedState;
  isDrawing: boolean;
  pendingNumber: number | null;
  bingoOverlay: boolean;
  bingoPrizeConfirmed?: boolean;
  reviewOverlay: boolean;
  pedraOverlay: boolean;
  pedraDrawing: boolean;
  pedraPendingNumber: number | null;
  pedraCurrentIndex: number | null;
  roundSetupOpen?: boolean;
  autoProgress: number;
  tickerMessage?: string;
  calloutPhrase?: string;
}

export type WSMessage =
  | { type: 'sync'; payload: TVSyncState }
  | { type: 'draw_trigger'; payload: { targetNumber: number; spinDuration: number } }
  | { type: 'pedra_draw_trigger'; payload: { targetNumber: number; participantIndex: number; spinDuration: number } }
  | { type: 'request_sync' };
