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

export type BingoPatternCategory = 'classicos' | 'linhas' | 'letras' | 'formas' | 'personalizado';

export type BingoPatternId =
  // Clássicos
  | 'full_card'
  | 'any_line'
  | 'two_lines'
  | 'four_corners'
  | 'inner_corners'
  // Linhas
  | 'horizontal_line'
  | 'vertical_line'
  | 'diagonal'
  | 'double_horizontal'
  | 'railroad'
  // Letras
  | 'letter_x'
  | 'letter_l'
  | 'letter_t'
  | 'letter_h'
  | 'letter_u'
  | 'letter_c'
  | 'letter_n'
  | 'letter_z'
  | 'letter_m'
  | 'letter_s'
  // Formas
  | 'cross'
  | 'frame'
  | 'small_frame'
  | 'diamond'
  | 'postage_stamp'
  | 'pyramid'
  | 'hourglass'
  // Personalizado
  | 'custom';

export interface AudioOutputDevice {
  id: number;
  uid: string;
  name: string;
  transport: string;
  isDefault: boolean;
  sampleRate: number;
}

export interface AudioDiagnostics {
  contextState: string;
  sampleRate: number;
  hdmiKeepAlive: boolean;
  lastEngine: string;
  outputDeviceName: string;
}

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

export interface RoundPrizeItem {
  id: string;
  title: string;
  value?: string;
}

export interface SponsorItem {
  id: string;
  name: string;
  tagline?: string;
  logoDataUrl?: string;
}

export interface IntermissionState {
  active: boolean;
  title: string;
  message: string;
  pixKey?: string;
  endsAt?: number | null;
}

export type SoundboardEffect = 'drumroll' | 'applause' | 'buzzer' | 'stinger';

export type RemoteCommandAction =
  | 'draw'
  | 'repeat'
  | 'undo'
  | 'toggle_auto'
  | 'set_auto_mode'
  | 'set_auto_interval'
  | 'bingo'
  | 'bingo_confirm_card'
  | 'bingo_reject_card'
  | 'bingo_complete_prize'
  | 'bingo_record_winner'
  | 'bingo_start_pedra'
  | 'review'
  | 'review_mode'
  | 'close_overlay'
  | 'sfx'
  | 'intermission_toggle'
  | 'intermission_preset'
  | 'intermission_timer'
  | 'pedra_open'
  | 'pedra_set_count'
  | 'pedra_set_name'
  | 'pedra_add_participant'
  | 'pedra_remove_participant'
  | 'pedra_shuffle'
  | 'pedra_start_draw'
  | 'pedra_draw_next'
  | 'pedra_tiebreaker'
  | 'pedra_finish_next_round'
  | 'minigame_open'
  | 'minigame_tab'
  | 'minigame_spin'
  | 'minigame_close'
  | 'winners_wall_toggle'
  | 'round_quick_start'
  | 'audio_toggle_narrator'
  | 'audio_toggle_sfx'
  | 'audio_toggle_bgm'
  | 'audio_set_volume';

export interface RemoteCommandPayload {
  action: RemoteCommandAction;
  effect?: SoundboardEffect;
  value?: number;
  bool?: boolean;
  text?: string;
  secondaryText?: string;
  mode?: string;
}

export type CardPdfLayout = '4up' | '6up' | '9up';

export interface IssuedCardBatch {
  enabled: boolean;
  seed: string;
  startId: number;
  count: number;
  layout: CardPdfLayout;
  cardsPerCombo: number;
  showThermometerOnTV: boolean;
  showCutGuides?: boolean;
}

export type GameMode = 'normal' | 'pe_frio' | 'na_louca';
export type MiniGameTab = 'bicho' | 'nomes';

export interface MiniGameEntry {
  id: string;
  label: string;
  emoji?: string;
  buyer: string;
  eliminated?: boolean;
}

export interface MiniGameHistoryItem {
  label: string;
  emoji?: string;
  buyer: string;
  tab: MiniGameTab;
  at: number;
}

export interface MiniGameState {
  active: boolean;
  tab: MiniGameTab;
  title: string;
  entries: MiniGameEntry[];
  drawing: boolean;
  highlightIndex: number | null;
  winnerIndex: number | null;
  history: MiniGameHistoryItem[];
}

export type AuditEventType =
  | 'round_start'
  | 'draw'
  | 'undo'
  | 'reset'
  | 'bingo_confirmed'
  | 'bingo_rejected'
  | 'pedra_winner'
  | 'na_louca_rotate'
  | 'combo_paid';

export interface AuditLogEntry {
  id: string;
  at: number;
  type: AuditEventType;
  roundNumber: number;
  summary: string;
  details?: string;
}

export interface WinnerRecord {
  id: string;
  at: number;
  roundNumber: number;
  roundLabel?: string;
  prizeIndex: number;
  prizeTitle: string;
  prizeValue?: string;
  winnerName: string;
  cardCode?: string;
  patternSummary: string;
  ballsCount: number;
}

export type ComboSaleStatus = 'disponivel' | 'reservado' | 'pago';

export interface ComboSaleItem {
  id: string;
  comboNumber: number;
  cardsRange: string;
  status: ComboSaleStatus;
  buyerName: string;
  buyerPhone?: string;
  price: number;
  reservedUntil?: number | null;
  paidAt?: number | null;
}

export type ExpenseCategory = 'premios' | 'estrutura' | 'divulgacao' | 'outros';

export interface ExpenseItem {
  id: string;
  description: string;
  category: ExpenseCategory;
  amount: number;
  at: number;
}

export interface PixKeyPreset {
  id: string;
  label: string;
  key: string;
}

export interface EventManagementData {
  winners: WinnerRecord[];
  combos: ComboSaleItem[];
  expenses: ExpenseItem[];
  pixKeys: PixKeyPreset[];
  defaultComboPrice: number;
  defaultCardsPerCombo: number;
  pixReserveMinutes: number;
  auditLog: AuditLogEntry[];
}

export interface WinnersWallSyncState {
  active: boolean;
  winners: WinnerRecord[];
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
  active_patterns: BingoPatternId[];
  pattern_id: BingoPatternId;
  custom_pattern: boolean[][];
  hdmi_keep_alive: boolean;
  card_seed: string;
  event_title: string;
  round_number: number;
  round_configured: boolean;
  total_prizes: number;
  current_prize_index: number;
  ai: AISettings;
  prizes: RoundPrizeItem[];
  event_logo: string;
  sponsors: SponsorItem[];
  bgm_enabled: boolean;
  bgm_volume: number;
  intermission: IntermissionState;
  card_batch: IssuedCardBatch;
  game_mode: GameMode;
  na_louca_interval: number;
  na_louca_target: number;
  round_label: string;
  is_extra_round: boolean;
  opening_message: string;
  event_session_date?: string;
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
  paused?: boolean;
}

export type AnnouncementKey =
  | 'bingo'
  | 'pedra_maior'
  | 'pedra_winner'
  | 'game_over'
  | 'welcome'
  | 'prize_not_won'
  | 'prize_won_unico'
  | 'prize_won_01'
  | 'prize_won_02'
  | 'prize_won_03'
  | 'prize_won_04'
  | 'prize_won_05'
  | 'prize_won_06'
  | 'prize_won_07'
  | 'prize_won_08'
  | 'prize_won_09'
  | 'prize_won_10'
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
  setBgmEnabled(enabled: boolean): void;
  setBgmVolume(volume: number): void;
  playSoundboard(effect: SoundboardEffect): void;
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
  reviewViewMode?: 'grid' | 'order';
  pedraOverlay: boolean;
  pedraDrawing: boolean;
  pedraPendingNumber: number | null;
  pedraCurrentIndex: number | null;
  roundSetupOpen?: boolean;
  autoProgress: number;
  tvClientCount?: number;
  tickerMessage?: string;
  calloutPhrase?: string;
  miniGame?: MiniGameState;
  winnersWall?: WinnersWallSyncState;
}

export type WSMessage =
  | { type: 'sync'; payload: TVSyncState }
  | { type: 'draw_trigger'; payload: { targetNumber: number; spinDuration: number } }
  | { type: 'pedra_draw_trigger'; payload: { targetNumber: number; participantIndex: number; spinDuration: number } }
  | { type: 'tv_clients'; payload: { count: number } }
  | { type: 'request_sync' }
  | { type: 'remote_command'; payload: RemoteCommandPayload }
  | { type: 'remote_clients'; payload: { count: number } }
  | { type: 'remote_ack'; payload: { ok: boolean; action: RemoteCommandAction; message?: string } };
