import type {
  BingoPersistedState,
  CardPdfLayout,
  GameMode,
  IntermissionState,
  IssuedCardBatch,
  RemoteCommandAction,
  RemoteCommandPayload,
  RoundPrizeItem,
  SoundboardEffect,
  SponsorItem,
} from '../types';

export const MAX_SPONSORS = 12;
export const MAX_EVENT_LOGO_CHARS = 260_000;
export const MAX_SPONSOR_LOGO_CHARS = 180_000;

export const DEFAULT_INTERMISSION: IntermissionState = {
  active: false,
  title: 'Intervalo do Evento',
  message: 'Voltamos em instantes com a próxima rodada!',
  pixKey: '',
  endsAt: null,
};

export const DEFAULT_CARD_BATCH: IssuedCardBatch = {
  enabled: false,
  seed: 'BINGO-2026',
  startId: 1,
  count: 60,
  layout: '4up',
  cardsPerCombo: 1,
  showThermometerOnTV: true,
  showCutGuides: true,
};

export const DEFAULT_OPENING_MESSAGE =
  'Preparem suas cartelas — o sorteio oficial já vai começar!';

export const VALID_SOUNDBOARD_EFFECTS: readonly SoundboardEffect[] = [
  'drumroll',
  'applause',
  'buzzer',
  'stinger',
];

export const VALID_REMOTE_ACTIONS: readonly RemoteCommandAction[] = [
  'draw',
  'repeat',
  'undo',
  'toggle_auto',
  'set_auto_mode',
  'set_auto_interval',
  'bingo',
  'bingo_confirm_card',
  'bingo_reject_card',
  'bingo_complete_prize',
  'bingo_record_winner',
  'bingo_start_pedra',
  'review',
  'review_mode',
  'close_overlay',
  'sfx',
  'intermission_toggle',
  'intermission_preset',
  'intermission_timer',
  'pedra_open',
  'pedra_set_count',
  'pedra_set_name',
  'pedra_add_participant',
  'pedra_remove_participant',
  'pedra_shuffle',
  'pedra_start_draw',
  'pedra_draw_next',
  'pedra_tiebreaker',
  'pedra_finish_next_round',
  'minigame_open',
  'minigame_tab',
  'minigame_spin',
  'minigame_close',
  'winners_wall_toggle',
  'round_quick_start',
  'audio_toggle_narrator',
  'audio_toggle_sfx',
  'audio_toggle_bgm',
  'audio_set_volume',
];

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampPrizeTotal(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(20, Math.round(value)));
}

function normalizeImageDataUrl(raw: unknown, maxChars: number): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxChars) return '';
  if (!/^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i.test(trimmed)) {
    return '';
  }
  return trimmed;
}

export function normalizePrizes(raw: unknown, totalPrizes: number): RoundPrizeItem[] {
  const count = clampPrizeTotal(totalPrizes);
  const input = Array.isArray(raw) ? raw : [];
  const result: RoundPrizeItem[] = [];

  for (let i = 0; i < count; i += 1) {
    const entry = input[i];
    const obj = isPlainRecord(entry) ? entry : {};
    const rawId = typeof obj.id === 'string' ? obj.id.trim().slice(0, 24) : '';
    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 80) : '';
    const value = typeof obj.value === 'string' ? obj.value.trim().slice(0, 40) : '';
    result.push({
      id: rawId || `p${i + 1}`,
      title,
      ...(value ? { value } : {}),
    });
  }

  return result;
}

export function normalizeEventLogo(raw: unknown): string {
  return normalizeImageDataUrl(raw, MAX_EVENT_LOGO_CHARS);
}

export function normalizeSponsors(raw: unknown): SponsorItem[] {
  if (!Array.isArray(raw)) return [];
  const result: SponsorItem[] = [];

  for (let i = 0; i < raw.length && result.length < MAX_SPONSORS; i += 1) {
    const entry = raw[i];
    if (!isPlainRecord(entry)) continue;
    const name = typeof entry.name === 'string' ? entry.name.trim().slice(0, 60) : '';
    if (!name) continue;
    const rawId = typeof entry.id === 'string' ? entry.id.trim().slice(0, 32) : '';
    const tagline = typeof entry.tagline === 'string' ? entry.tagline.trim().slice(0, 90) : '';
    const logoDataUrl = normalizeImageDataUrl(entry.logoDataUrl, MAX_SPONSOR_LOGO_CHARS);

    result.push({
      id: rawId || `sp-${result.length + 1}`,
      name,
      ...(tagline ? { tagline } : {}),
      ...(logoDataUrl ? { logoDataUrl } : {}),
    });
  }

  return result;
}

export function normalizeIntermission(raw: unknown): IntermissionState {
  const obj = isPlainRecord(raw) ? raw : {};
  const active = typeof obj.active === 'boolean' ? obj.active : DEFAULT_INTERMISSION.active;
  const rawTitle = typeof obj.title === 'string' ? obj.title.trim().slice(0, 80) : '';
  const rawMessage = typeof obj.message === 'string' ? obj.message.trim().slice(0, 220) : '';
  const pixKey = typeof obj.pixKey === 'string' ? obj.pixKey.trim().slice(0, 180) : '';
  const endsAt =
    typeof obj.endsAt === 'number' && Number.isFinite(obj.endsAt) && obj.endsAt > 0
      ? Math.round(obj.endsAt)
      : null;

  return {
    active,
    title: rawTitle || DEFAULT_INTERMISSION.title,
    message: rawMessage || DEFAULT_INTERMISSION.message,
    pixKey,
    endsAt,
  };
}

export function normalizeCardBatch(raw: unknown, fallbackSeed = 'BINGO-2026'): IssuedCardBatch {
  const obj = isPlainRecord(raw) ? raw : {};
  const cleanFallback = fallbackSeed.trim().toUpperCase().slice(0, 32) || DEFAULT_CARD_BATCH.seed;

  const rawSeed = typeof obj.seed === 'string' ? obj.seed.trim().toUpperCase().slice(0, 32) : '';
  const startId =
    typeof obj.startId === 'number' && Number.isFinite(obj.startId)
      ? Math.max(1, Math.min(999999, Math.round(obj.startId)))
      : DEFAULT_CARD_BATCH.startId;
  const count =
    typeof obj.count === 'number' && Number.isFinite(obj.count)
      ? Math.max(1, Math.min(1000, Math.round(obj.count)))
      : DEFAULT_CARD_BATCH.count;
  const layout: CardPdfLayout =
    obj.layout === '9up' ? '9up' : obj.layout === '6up' ? '6up' : '4up';
  const cardsPerCombo =
    typeof obj.cardsPerCombo === 'number' && Number.isFinite(obj.cardsPerCombo)
      ? Math.max(1, Math.min(12, Math.round(obj.cardsPerCombo)))
      : DEFAULT_CARD_BATCH.cardsPerCombo;

  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_CARD_BATCH.enabled,
    seed: rawSeed || cleanFallback,
    startId,
    count,
    layout,
    cardsPerCombo,
    showThermometerOnTV:
      typeof obj.showThermometerOnTV === 'boolean'
        ? obj.showThermometerOnTV
        : DEFAULT_CARD_BATCH.showThermometerOnTV,
    showCutGuides:
      typeof obj.showCutGuides === 'boolean'
        ? obj.showCutGuides
        : true,
  };
}

export function normalizeGameMode(raw: unknown): GameMode {
  if (raw === 'pe_frio' || raw === 'na_louca') return raw;
  return 'normal';
}

export const NA_LOUCA_PRESETS = [3, 5, 10] as const;

export function normalizeNaLoucaInterval(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 5;
  const rounded = Math.round(raw);
  if (rounded <= 0) return 0;
  return Math.max(1, Math.min(20, rounded));
}

export function normalizeNaLoucaTarget(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 5;
  return Math.max(1, Math.min(24, Math.round(raw)));
}

export function formatNaLoucaLabel(target: number): string {
  return `${normalizeNaLoucaTarget(target)} na Louca`;
}

export function normalizeRoundLabel(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 48);
}

export function normalizeOpeningMessage(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_OPENING_MESSAGE;
  const trimmed = raw.trim().slice(0, 160);
  return trimmed || DEFAULT_OPENING_MESSAGE;
}

export function getLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveSmartRoundNumber(params: {
  savedRoundNumber: number;
  savedSessionDate?: string;
  todayKey: string;
  drawnCount: number;
  roundConfigured: boolean;
}): number {
  const safeSaved =
    Number.isFinite(params.savedRoundNumber) && params.savedRoundNumber >= 1
      ? Math.round(params.savedRoundNumber)
      : 1;

  // Never override an active or in-progress round (crash recovery safe)
  if (params.drawnCount > 0 || params.roundConfigured) {
    return safeSaved;
  }

  // New day / missing session date with no active round starts fresh at 1ª Rodada
  const cleanDate = typeof params.savedSessionDate === 'string' ? params.savedSessionDate.trim() : '';
  if (!cleanDate || cleanDate !== params.todayKey) {
    return 1;
  }

  return safeSaved;
}

export function formatRoundHeading(
  roundNumber: number,
  roundLabel?: string,
  isExtra?: boolean
): string {
  const safeRound = Number.isFinite(roundNumber) && roundNumber >= 1 ? Math.round(roundNumber) : 1;
  const prefix = isExtra ? `${safeRound}ª Rodada Extra` : `${safeRound}ª Rodada`;
  const cleanLabel = typeof roundLabel === 'string' ? roundLabel.trim() : '';
  return cleanLabel ? `${prefix} — ${cleanLabel}` : prefix;
}

export function getCurrentPrizeInfo(
  state: Pick<BingoPersistedState, 'prizes' | 'total_prizes' | 'current_prize_index'>
): {
  index: number;
  total: number;
  label: string;
  title: string;
  value: string;
  formatted: string;
} {
  const total = clampPrizeTotal(state.total_prizes);
  const rawIdx = typeof state.current_prize_index === 'number' && Number.isFinite(state.current_prize_index)
    ? Math.round(state.current_prize_index)
    : 1;
  const index = Math.max(1, Math.min(total, rawIdx));
  const label = total <= 1 ? 'Prêmio Único' : `Prêmio ${index} de ${total}`;

  const item = Array.isArray(state.prizes) ? state.prizes[index - 1] : undefined;
  const title = typeof item?.title === 'string' ? item.title.trim() : '';
  const value = typeof item?.value === 'string' ? item.value.trim() : '';

  let formatted = label;
  if (title && value) {
    formatted = `${label}: ${title} (${value})`;
  } else if (title) {
    formatted = `${label}: ${title}`;
  } else if (value) {
    formatted = `${label} (${value})`;
  }

  return { index, total, label, title, value, formatted };
}

const VALID_INTERMISSION_PRESETS = new Set(['break5', 'cards', 'pix', 'next_round']);

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

export function validateRemoteCommand(raw: unknown): RemoteCommandPayload | null {
  if (!isPlainRecord(raw) || typeof raw.action !== 'string') return null;
  if (!VALID_REMOTE_ACTIONS.includes(raw.action as RemoteCommandAction)) return null;
  const action = raw.action as RemoteCommandAction;

  switch (action) {
    case 'sfx': {
      if (typeof raw.effect !== 'string') return null;
      if (!VALID_SOUNDBOARD_EFFECTS.includes(raw.effect as SoundboardEffect)) return null;
      return { action, effect: raw.effect as SoundboardEffect };
    }
    case 'set_auto_mode': {
      if (typeof raw.bool !== 'boolean') return null;
      return { action, bool: raw.bool };
    }
    case 'set_auto_interval': {
      if (typeof raw.value !== 'number' || !Number.isFinite(raw.value)) return null;
      const clamped = Math.max(1, Math.min(60, Math.round(raw.value * 2) / 2));
      return { action, value: clamped };
    }
    case 'bingo_start_pedra': {
      const value = raw.value === undefined ? 2 : clampInt(raw.value, 2, 30, 2);
      return { action, value };
    }
    case 'bingo_record_winner': {
      if (typeof raw.text !== 'string') return null;
      const text = raw.text.trim().slice(0, 64);
      if (!text) return null;
      const secondaryText =
        typeof raw.secondaryText === 'string' && raw.secondaryText.trim()
          ? raw.secondaryText.trim().slice(0, 24)
          : undefined;
      return secondaryText ? { action, text, secondaryText } : { action, text };
    }
    case 'review_mode': {
      if (raw.mode !== 'grid' && raw.mode !== 'order') return null;
      return { action, mode: raw.mode };
    }
    case 'intermission_preset': {
      if (typeof raw.mode !== 'string' || !VALID_INTERMISSION_PRESETS.has(raw.mode)) return null;
      return { action, mode: raw.mode };
    }
    case 'intermission_timer': {
      if (typeof raw.value !== 'number' || !Number.isFinite(raw.value)) return null;
      const value = raw.value <= 0 ? 0 : Math.max(1, Math.min(60, Math.round(raw.value)));
      return { action, value };
    }
    case 'pedra_set_count': {
      if (typeof raw.value !== 'number' || !Number.isFinite(raw.value)) return null;
      return { action, value: clampInt(raw.value, 2, 30, 2) };
    }
    case 'pedra_set_name': {
      if (typeof raw.value !== 'number' || !Number.isFinite(raw.value)) return null;
      if (typeof raw.text !== 'string') return null;
      return {
        action,
        value: clampInt(raw.value, 0, 29, 0),
        text: raw.text.slice(0, 32),
      };
    }
    case 'pedra_add_participant': {
      const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, 32) : '';
      return text ? { action, text } : { action };
    }
    case 'pedra_remove_participant': {
      if (typeof raw.value !== 'number' || !Number.isFinite(raw.value)) return null;
      return { action, value: clampInt(raw.value, 0, 29, 0) };
    }
    case 'minigame_tab': {
      if (raw.mode !== 'bicho' && raw.mode !== 'nomes') return null;
      return { action, mode: raw.mode };
    }
    case 'audio_set_volume': {
      if (typeof raw.value !== 'number' || !Number.isFinite(raw.value)) return null;
      const value = Math.max(0, Math.min(1, Math.round(raw.value * 100) / 100));
      return { action, value };
    }
    default:
      return { action };
  }
}

function tlv(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, '0')}${value}`;
}

function sanitizeAsciiField(input: string, maxLen: number, fallback: string): string {
  const normalized = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return normalized || fallback;
}

function computeCrc16Ccitt(payload: string): string {
  const bytes = new TextEncoder().encode(payload);
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i] << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function buildSimplePixPayload(
  pixKey: string,
  merchantName = 'BINGO PRO',
  city = 'BRASIL'
): string {
  const trimmedKey = pixKey.trim();
  if (!trimmedKey) return '';
  if (trimmedKey.startsWith('000201')) {
    return trimmedKey;
  }

  const safeName = sanitizeAsciiField(merchantName, 25, 'BINGO PRO');
  const safeCity = sanitizeAsciiField(city, 15, 'BRASIL');
  const merchantAccount = tlv('00', 'br.gov.bcb.pix') + tlv('01', trimmedKey.slice(0, 99));

  const withoutCrc =
    tlv('00', '01') +
    tlv('26', merchantAccount) +
    tlv('52', '0000') +
    tlv('53', '986') +
    tlv('58', 'BR') +
    tlv('59', safeName) +
    tlv('60', safeCity) +
    tlv('62', tlv('05', '***')) +
    '6304';

  return withoutCrc + computeCrc16Ccitt(withoutCrc);
}
