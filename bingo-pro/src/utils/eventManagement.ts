import type {
  AuditEventType,
  AuditLogEntry,
  ComboSaleItem,
  ComboSaleStatus,
  EventManagementData,
  ExpenseCategory,
  ExpenseItem,
  PixKeyPreset,
  WinnerRecord,
} from '../types';
import { formatCardCode } from './cardGenerator';

export const MAX_AUDIT_ENTRIES = 2000;
export const MAX_COMBOS = 500;
export const MAX_WINNERS = 200;
export const MAX_EXPENSES = 300;
export const MAX_PIX_KEYS = 20;

export const DEFAULT_EVENT_MANAGEMENT_DATA: EventManagementData = {
  winners: [],
  combos: [],
  expenses: [],
  pixKeys: [],
  defaultComboPrice: 20,
  defaultCardsPerCombo: 3,
  pixReserveMinutes: 15,
  auditLog: [],
};

const VALID_AUDIT_TYPES = new Set<AuditEventType>([
  'round_start',
  'draw',
  'undo',
  'reset',
  'bingo_confirmed',
  'bingo_rejected',
  'pedra_winner',
  'na_louca_rotate',
  'combo_paid',
]);

const VALID_COMBO_STATUSES = new Set<ComboSaleStatus>(['disponivel', 'reservado', 'pago']);
const VALID_EXPENSE_CATEGORIES = new Set<ExpenseCategory>([
  'premios',
  'estrutura',
  'divulgacao',
  'outros',
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampMoney(raw: unknown, fallback = 0): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(0, Math.min(1_000_000, Math.round(raw * 100) / 100));
}

function clampPositiveInt(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

export function normalizeEventManagementData(raw: unknown): EventManagementData {
  const obj = isPlainRecord(raw) ? raw : {};

  const winners: WinnerRecord[] = [];
  if (Array.isArray(obj.winners)) {
    for (let i = 0; i < obj.winners.length && winners.length < MAX_WINNERS; i += 1) {
      const w = obj.winners[i];
      if (!isPlainRecord(w)) continue;
      const winnerName = typeof w.winnerName === 'string' ? w.winnerName.trim().slice(0, 80) : '';
      const prizeTitle = typeof w.prizeTitle === 'string' ? w.prizeTitle.trim().slice(0, 80) : '';
      if (!winnerName && !prizeTitle) continue;
      winners.push({
        id: typeof w.id === 'string' && w.id.trim() ? w.id.trim().slice(0, 48) : `win-${i + 1}`,
        at: typeof w.at === 'number' && Number.isFinite(w.at) && w.at > 0 ? Math.round(w.at) : Date.now(),
        roundNumber: clampPositiveInt(w.roundNumber, 1, 999, 1),
        ...(typeof w.roundLabel === 'string' && w.roundLabel.trim()
          ? { roundLabel: w.roundLabel.trim().slice(0, 48) }
          : {}),
        prizeIndex: clampPositiveInt(w.prizeIndex, 1, 20, 1),
        prizeTitle: prizeTitle || 'Prêmio',
        ...(typeof w.prizeValue === 'string' && w.prizeValue.trim()
          ? { prizeValue: w.prizeValue.trim().slice(0, 40) }
          : {}),
        winnerName: winnerName || 'Ganhador',
        ...(typeof w.cardCode === 'string' && w.cardCode.trim()
          ? { cardCode: w.cardCode.trim().slice(0, 24) }
          : {}),
        patternSummary:
          typeof w.patternSummary === 'string' && w.patternSummary.trim()
            ? w.patternSummary.trim().slice(0, 80)
            : 'Padrão',
        ballsCount: clampPositiveInt(w.ballsCount, 0, 75, 0),
      });
    }
  }

  const combos: ComboSaleItem[] = [];
  if (Array.isArray(obj.combos)) {
    for (let i = 0; i < obj.combos.length && combos.length < MAX_COMBOS; i += 1) {
      const c = obj.combos[i];
      if (!isPlainRecord(c)) continue;
      const comboNumber = clampPositiveInt(c.comboNumber, 1, 9999, i + 1);
      const status: ComboSaleStatus =
        typeof c.status === 'string' && VALID_COMBO_STATUSES.has(c.status as ComboSaleStatus)
          ? (c.status as ComboSaleStatus)
          : 'disponivel';
      const cardsRange =
        typeof c.cardsRange === 'string' && c.cardsRange.trim()
          ? c.cardsRange.trim().slice(0, 48)
          : formatCardCode(comboNumber);
      combos.push({
        id: typeof c.id === 'string' && c.id.trim() ? c.id.trim().slice(0, 32) : `combo-${comboNumber}`,
        comboNumber,
        cardsRange,
        status,
        buyerName: typeof c.buyerName === 'string' ? c.buyerName.trim().slice(0, 80) : '',
        ...(typeof c.buyerPhone === 'string' && c.buyerPhone.trim()
          ? { buyerPhone: c.buyerPhone.trim().slice(0, 32) }
          : {}),
        price: clampMoney(c.price, 0),
        reservedUntil:
          typeof c.reservedUntil === 'number' && Number.isFinite(c.reservedUntil) && c.reservedUntil > 0
            ? Math.round(c.reservedUntil)
            : null,
        paidAt:
          typeof c.paidAt === 'number' && Number.isFinite(c.paidAt) && c.paidAt > 0
            ? Math.round(c.paidAt)
            : null,
      });
    }
  }

  const expenses: ExpenseItem[] = [];
  if (Array.isArray(obj.expenses)) {
    for (let i = 0; i < obj.expenses.length && expenses.length < MAX_EXPENSES; i += 1) {
      const e = obj.expenses[i];
      if (!isPlainRecord(e)) continue;
      const description = typeof e.description === 'string' ? e.description.trim().slice(0, 100) : '';
      if (!description) continue;
      const category: ExpenseCategory =
        typeof e.category === 'string' && VALID_EXPENSE_CATEGORIES.has(e.category as ExpenseCategory)
          ? (e.category as ExpenseCategory)
          : 'outros';
      expenses.push({
        id: typeof e.id === 'string' && e.id.trim() ? e.id.trim().slice(0, 48) : `exp-${i + 1}`,
        description,
        category,
        amount: clampMoney(e.amount, 0),
        at: typeof e.at === 'number' && Number.isFinite(e.at) && e.at > 0 ? Math.round(e.at) : Date.now(),
      });
    }
  }

  const pixKeys: PixKeyPreset[] = [];
  if (Array.isArray(obj.pixKeys)) {
    for (let i = 0; i < obj.pixKeys.length && pixKeys.length < MAX_PIX_KEYS; i += 1) {
      const p = obj.pixKeys[i];
      if (!isPlainRecord(p)) continue;
      const key = typeof p.key === 'string' ? p.key.trim().slice(0, 180) : '';
      if (!key) continue;
      const label = typeof p.label === 'string' && p.label.trim() ? p.label.trim().slice(0, 48) : 'PIX';
      pixKeys.push({
        id: typeof p.id === 'string' && p.id.trim() ? p.id.trim().slice(0, 48) : `pix-${i + 1}`,
        label,
        key,
      });
    }
  }

  const auditLog: AuditLogEntry[] = [];
  if (Array.isArray(obj.auditLog)) {
    for (let i = 0; i < obj.auditLog.length && auditLog.length < MAX_AUDIT_ENTRIES; i += 1) {
      const a = obj.auditLog[i];
      if (!isPlainRecord(a)) continue;
      const summary = typeof a.summary === 'string' ? a.summary.trim().slice(0, 140) : '';
      if (!summary) continue;
      const type: AuditEventType =
        typeof a.type === 'string' && VALID_AUDIT_TYPES.has(a.type as AuditEventType)
          ? (a.type as AuditEventType)
          : 'round_start';
      auditLog.push({
        id: typeof a.id === 'string' && a.id.trim() ? a.id.trim().slice(0, 48) : `aud-${i + 1}`,
        at: typeof a.at === 'number' && Number.isFinite(a.at) && a.at > 0 ? Math.round(a.at) : Date.now(),
        type,
        roundNumber: clampPositiveInt(a.roundNumber, 1, 999, 1),
        summary,
        ...(typeof a.details === 'string' && a.details.trim()
          ? { details: a.details.trim().slice(0, 220) }
          : {}),
      });
    }
  }

  return {
    winners,
    combos,
    expenses,
    pixKeys,
    defaultComboPrice: clampMoney(obj.defaultComboPrice, DEFAULT_EVENT_MANAGEMENT_DATA.defaultComboPrice),
    defaultCardsPerCombo: clampPositiveInt(
      obj.defaultCardsPerCombo,
      1,
      12,
      DEFAULT_EVENT_MANAGEMENT_DATA.defaultCardsPerCombo
    ),
    pixReserveMinutes: clampPositiveInt(
      obj.pixReserveMinutes,
      1,
      180,
      DEFAULT_EVENT_MANAGEMENT_DATA.pixReserveMinutes
    ),
    auditLog,
  };
}

export function generateComboBatch(
  count: number,
  cardsPerCombo: number,
  price: number,
  startCardId = 1,
  existingCombos: readonly ComboSaleItem[] = []
): ComboSaleItem[] {
  const safeCount = clampPositiveInt(count, 1, MAX_COMBOS, 50);
  const safePerCombo = clampPositiveInt(cardsPerCombo, 1, 12, 1);
  const safePrice = clampMoney(price, 20);
  const safeStart = clampPositiveInt(startCardId, 1, 999999, 1);

  const existingByNum = new Map(existingCombos.map((c) => [c.comboNumber, c]));
  const result: ComboSaleItem[] = [];

  for (let i = 0; i < safeCount; i += 1) {
    const comboNumber = i + 1;
    const firstCard = safeStart + i * safePerCombo;
    const lastCard = firstCard + safePerCombo - 1;
    const cardsRange =
      safePerCombo === 1
        ? formatCardCode(firstCard)
        : `${formatCardCode(firstCard)}–${formatCardCode(lastCard)}`;

    const prev = existingByNum.get(comboNumber);
    result.push({
      id: `combo-${comboNumber}`,
      comboNumber,
      cardsRange,
      status: prev?.status ?? 'disponivel',
      buyerName: prev?.buyerName ?? '',
      ...(prev?.buyerPhone ? { buyerPhone: prev.buyerPhone } : {}),
      price: prev ? prev.price : safePrice,
      reservedUntil: prev?.reservedUntil ?? null,
      paidAt: prev?.paidAt ?? null,
    });
  }

  return result;
}

export function expireStaleReservations(
  combos: readonly ComboSaleItem[],
  nowMs: number = Date.now()
): { combos: ComboSaleItem[]; expiredCount: number } {
  let expiredCount = 0;
  const next = combos.map((c) => {
    if (c.status === 'reservado' && typeof c.reservedUntil === 'number' && c.reservedUntil <= nowMs) {
      expiredCount += 1;
      return {
        ...c,
        status: 'disponivel' as const,
        reservedUntil: null,
      };
    }
    return c;
  });
  return { combos: next, expiredCount };
}
