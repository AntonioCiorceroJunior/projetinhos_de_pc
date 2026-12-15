import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  BINGO_LETTERS,
  BingoCard,
  BingoPatternId,
  CardPdfLayout,
  CardVerificationResult,
  COLUMN_COLORS,
  COLUMN_RANGES,
  EventThemeId,
} from '../types';
import { getEventTheme } from '../ai';
import { checkMultiPatternWin, normalizeActivePatterns } from './patterns';

export interface CardPDFThemeOptions {
  subtitle?: string;
  prize?: string;
  themeId?: EventThemeId;
  logoDataUrl?: string;
  layout?: CardPdfLayout;
  cardsPerCombo?: number;
  showCutGuides?: boolean;
  onProgress?: (current: number, total: number) => void;
}

/** Deterministic 32-bit FNV-1a / Murmur-style hash from string */
function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Avalanche mix
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Mulberry32 deterministic PRNG */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function formatCardCode(id: number): string {
  const safeId = Math.max(1, Math.min(999999, Math.floor(id)));
  return `#${String(safeId).padStart(4, '0')}`;
}

export function normalizeSeed(seed: string): string {
  const trimmed = (seed || '').trim();
  return trimmed.length > 0 ? trimmed.toUpperCase() : 'BINGO-2026';
}

export function computeCardChecksum(id: number, seed: string): string {
  const safeId = Math.max(1, Math.min(999999, Math.floor(id)));
  const normalizedSeed = normalizeSeed(seed);
  const hash = hashString(`${normalizedSeed}::CHK::${safeId}`);
  return (hash & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

export function encodeCardQrPayload(id: number, seed: string): string {
  const safeId = Math.max(1, Math.min(999999, Math.floor(id)));
  const normalizedSeed = normalizeSeed(seed).replace(/:/g, '-');
  const checksum = computeCardChecksum(safeId, normalizedSeed);
  return `BPRO1:${normalizedSeed}:${safeId}:${checksum}`;
}

export interface ParsedCardReference {
  id: number;
  seed: string | null;
  validChecksum: boolean;
  isQr: boolean;
}

export function parseCardQrPayload(raw: string): ParsedCardReference | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;

  const qrMatch = trimmed.match(/^BPRO1:([^:]+):(\d{1,6}):([0-9A-F]{4})$/i);
  if (qrMatch) {
    const seed = normalizeSeed(qrMatch[1]);
    const id = parseInt(qrMatch[2], 10);
    const providedChk = qrMatch[3].toUpperCase();
    if (!Number.isFinite(id) || id < 1 || id > 999999) return null;
    const expectedChk = computeCardChecksum(id, seed);
    return {
      id,
      seed,
      validChecksum: providedChk === expectedChk,
      isQr: true,
    };
  }

  const numMatch = trimmed.match(/^#?(\d{1,6})$/);
  if (numMatch) {
    const id = parseInt(numMatch[1], 10);
    if (!Number.isFinite(id) || id < 1 || id > 999999) return null;
    return {
      id,
      seed: null,
      validChecksum: true,
      isQr: false,
    };
  }

  return null;
}

/**
 * Deterministically generates a valid 5x5 Brazilian Bingo card for (id, seed).
 * Center [2][2] is always 0 (FREE). Columns are sorted ascending without duplicates.
 */
export function generateBingoCard(id: number, seed: string): BingoCard {
  const safeId = Math.max(1, Math.min(999999, Math.floor(id)));
  const normalizedSeed = normalizeSeed(seed);
  const rng = mulberry32(hashString(`${normalizedSeed}::CARD::${safeId}`));

  const grid: number[][] = Array.from({ length: 5 }, () => Array<number>(5).fill(0));

  for (let col = 0; col < 5; col++) {
    const letter = BINGO_LETTERS[col];
    const [min, max] = COLUMN_RANGES[letter];
    const pool = Array.from({ length: max - min + 1 }, (_, idx) => min + idx);

    // Fisher-Yates shuffle
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }

    const picked = pool.slice(0, 5).sort((a, b) => a - b);
    for (let row = 0; row < 5; row++) {
      grid[row][col] = picked[row];
    }
  }

  // Center is always FREE
  grid[2][2] = 0;

  return {
    id: safeId,
    code: formatCardCode(safeId),
    seed: normalizedSeed,
    grid,
  };
}

/**
 * Verifies whether a deterministic Bingo card has won under the active pattern.
 */
export function verifyBingoCard(
  id: number,
  seed: string,
  drawnNumbers: number[],
  patternOrList: BingoPatternId | BingoPatternId[],
  customPattern: boolean[][]
): CardVerificationResult {
  const card = generateBingoCard(id, seed);
  const drawnSet = new Set(drawnNumbers);

  const matchedCells: boolean[][] = Array.from({ length: 5 }, (_, r) =>
    Array.from({ length: 5 }, (_, c) => {
      if (r === 2 && c === 2) return true;
      return drawnSet.has(card.grid[r][c]);
    })
  );

  const activeList = Array.isArray(patternOrList)
    ? normalizeActivePatterns(patternOrList)
    : [patternOrList];
  const check = checkMultiPatternWin(matchedCells, activeList, customPattern, true);
  const missingNumbers = check.bestMissingCells
    .map(([r, c]) => card.grid[r][c])
    .filter((n) => n > 0)
    .sort((a, b) => a - b);

  return {
    card,
    isWinner: check.isWinner,
    matchedCells,
    missingCount: missingNumbers.length,
    missingNumbers,
    winningDescription: check.primaryDescription,
  };
}

function hexToRgb(hex: string, fallback: [number, number, number] = [15, 23, 42]): [number, number, number] {
  const clean = (hex || '').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function getContrastTextRgb([r, g, b]: [number, number, number]): [number, number, number] {
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? [15, 23, 42] : [255, 255, 255];
}

function drawFivePointStar(
  doc: jsPDF,
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number
): void {
  const points: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const angle = (-Math.PI / 2) + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? outerRadius : innerRadius;
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  const lines: number[][] = [];
  for (let i = 1; i < points.length; i++) {
    lines.push([points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]]);
  }
  doc.lines(lines, points[0][0], points[0][1], [1, 1], 'FD', true);
}

/**
 * Exports a batch of deterministic Bingo cards to a crisp print-ready A4 PDF
 * (4, 6 or 9 cards per page with optional dotted cut guides, QR Code, logo, and combo tag).
 */
export async function exportCardsToPDF(
  startId: number,
  count: number,
  seed: string,
  eventTitle: string,
  themeOptions?: CardPDFThemeOptions
): Promise<void> {
  const safeStart = Math.max(1, Math.min(999999, Math.floor(startId)));
  const safeCount = Math.max(1, Math.min(1000, Math.floor(count)));
  const normalizedSeed = normalizeSeed(seed);
  const titleText = (eventTitle || 'BINGO').trim().toUpperCase();
  const theme = themeOptions?.themeId ? getEventTheme(themeOptions.themeId) : null;
  const subtitleText = (themeOptions?.subtitle || '').trim();
  const prizeText = (themeOptions?.prize || '').trim();
  const layout: CardPdfLayout =
    themeOptions?.layout === '9up' ? '9up' : themeOptions?.layout === '6up' ? '6up' : '4up';
  const cardsPerCombo = Math.max(1, Math.min(12, Math.round(themeOptions?.cardsPerCombo ?? 1)));
  const showCutGuides = themeOptions?.showCutGuides !== false;
  const logoDataUrl =
    typeof themeOptions?.logoDataUrl === 'string' && themeOptions.logoDataUrl.startsWith('data:image/')
      ? themeOptions.logoDataUrl
      : '';

  const headerRgb = hexToRgb(theme?.headerHex || '#0f172a', [15, 23, 42]);
  const accentRgb = hexToRgb(theme?.accentHex || '#daa937', [218, 169, 55]);
  const pillTextRgb = getContrastTextRgb(accentRgb);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const is9up = layout === '9up';
  const is6up = layout === '6up';
  const marginX = is9up ? 7 : 10;
  const marginY = is9up ? 8 : 10;
  const gapX = is9up ? 5 : 8;
  const gapY = is9up ? 5 : is6up ? 6.5 : 8;
  const rowsPerPage = is9up || is6up ? 3 : 2;
  const colsPerPage = is9up ? 3 : 2;
  const cardsPerPage = rowsPerPage * colsPerPage;
  const cardW = (pageW - marginX * 2 - gapX * (colsPerPage - 1)) / colsPerPage;
  const cardH = (pageH - marginY * 2 - gapY * (rowsPerPage - 1)) / rowsPerPage;

  const totalPages = Math.ceil(safeCount / cardsPerPage);
  const hasSubtitle = subtitleText.length > 0 && layout === '4up';
  const hasPrize = prizeText.length > 0;

  for (let page = 0; page < totalPages; page++) {
    if (page > 0) doc.addPage();

    if (showCutGuides) {
      // Subtle dotted cut guidelines between cards
      doc.setDrawColor(185, 192, 204);
      doc.setLineWidth(0.25);
      doc.setLineDashPattern([2, 2], 0);
      for (let cCut = 1; cCut < colsPerPage; cCut++) {
        const cutX = marginX + cCut * cardW + (cCut - 0.5) * gapX;
        doc.line(cutX, 4, cutX, pageH - 4);
      }
      for (let rCut = 1; rCut < rowsPerPage; rCut++) {
        const cutY = marginY + rCut * cardH + (rCut - 0.5) * gapY;
        doc.line(4, cutY, pageW - 4, cutY);
      }
      doc.setLineDashPattern([], 0);
    }

    for (let slot = 0; slot < cardsPerPage; slot++) {
      const idx = page * cardsPerPage + slot;
      if (idx >= safeCount) break;

      const cardId = safeStart + idx;
      const card = generateBingoCard(cardId, normalizedSeed);
      const comboNum = cardsPerCombo > 1 ? Math.floor(idx / cardsPerCombo) + 1 : null;
      const qrPayload = encodeCardQrPayload(cardId, normalizedSeed);
      const qrDataUrl = await QRCode.toDataURL(qrPayload, {
        width: is9up ? 96 : 120,
        margin: 1,
        errorCorrectionLevel: 'M',
      });

      const colSlot = slot % colsPerPage;
      const rowSlot = Math.floor(slot / colsPerPage);
      const x = marginX + colSlot * (cardW + gapX);
      const y = marginY + rowSlot * (cardH + gapY);

      // Outer white card frame with themed dark border
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(headerRgb[0], headerRgb[1], headerRgb[2]);
      doc.setLineWidth(is9up ? 0.45 : is6up ? 0.55 : 0.7);
      doc.roundedRect(x, y, cardW, cardH, is9up ? 2.2 : 3.0, is9up ? 2.2 : 3.0, 'FD');

      // Themed accent inner border
      doc.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
      doc.setLineWidth(is9up ? 0.25 : 0.35);
      doc.roundedRect(x + 1.1, y + 1.1, cardW - 2.2, cardH - 2.2, is9up ? 1.6 : 2.2, is9up ? 1.6 : 2.2, 'S');

      // Top themed studio banner
      const bannerH = is9up ? 8.6 : is6up ? 11.0 : hasSubtitle ? 16.0 : 13.5;
      doc.setFillColor(headerRgb[0], headerRgb[1], headerRgb[2]);
      doc.roundedRect(x + 2.0, y + 2.0, cardW - 4.0, bannerH, 1.6, 1.6, 'F');

      let titleX = x + (is9up ? 3.4 : 4.8);
      if (logoDataUrl) {
        try {
          const logoSize = bannerH - 2.0;
          doc.addImage(logoDataUrl, x + 3.0, y + 3.0, logoSize, logoSize);
          titleX += logoSize + 1.4;
        } catch {
          // Ignore unsupported image format silently
        }
      }

      // Event title inside banner
      doc.setTextColor(252, 231, 162);
      doc.setFont('helvetica', 'bold');
      const titleFontSize = is9up
        ? titleText.length > 14
          ? 6.0
          : 6.8
        : is6up
          ? titleText.length > 16
            ? 8.2
            : 9.4
          : titleText.length > 18
            ? 9.5
            : 11.6;
      doc.setFontSize(titleFontSize);
      doc.text(
        titleText.slice(0, is9up ? 16 : 24),
        titleX,
        is9up ? y + 7.2 : is6up ? y + 9.2 : hasSubtitle ? y + 8.8 : y + 10.6
      );

      if (hasSubtitle) {
        doc.setTextColor(226, 232, 240);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        doc.text(subtitleText.slice(0, 34), titleX, y + 14.5);
      }

      // Card code accent pill on right of banner
      const pillW = is9up ? 14.5 : is6up ? 19 : 21;
      const pillH = is9up ? 5.2 : is6up ? 6.4 : 7.4;
      const pillX = x + cardW - 2.0 - pillW - 1.4;
      const pillY = y + 2.0 + (bannerH - pillH) / 2;
      doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
      doc.roundedRect(pillX, pillY, pillW, pillH, 1.2, 1.2, 'F');
      doc.setTextColor(pillTextRgb[0], pillTextRgb[1], pillTextRgb[2]);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(is9up ? 6.6 : is6up ? 8.4 : 9.2);
      doc.text(card.code, pillX + pillW / 2, pillY + (is9up ? 3.7 : is6up ? 4.5 : 5.1), { align: 'center' });

      // Grid dimensions
      const gridPad = is9up ? 2.6 : 4;
      const gridX = x + gridPad;
      const gridW = cardW - gridPad * 2;
      const cellW = gridW / 5;
      const headerH = is9up ? 5.6 : is6up ? 7.5 : 10.6;
      const headerY = y + bannerH + (is9up ? 2.2 : is6up ? 3.4 : 4.2);

      // Colored B-I-N-G-O headers
      for (let c = 0; c < 5; c++) {
        const letter = BINGO_LETTERS[c];
        const palette = COLUMN_COLORS[letter];
        const cx = gridX + c * cellW;
        const [r, g, b] = hexToRgb(palette.primary);

        doc.setFillColor(r, g, b);
        doc.setDrawColor(15, 23, 42);
        doc.setLineWidth(is9up ? 0.22 : 0.3);
        doc.rect(cx, headerY, cellW, headerH, 'FD');

        const [tr, tg, tb] = hexToRgb(palette.text);
        doc.setTextColor(tr, tg, tb);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(is9up ? 8.8 : is6up ? 11.5 : 15.2);
        doc.text(letter, cx + cellW / 2, headerY + headerH * 0.74, { align: 'center' });
      }

      // 5x5 number cells
      const gridTopY = headerY + headerH;
      const cellH = is9up ? 10.2 : is6up ? 9.3 : hasPrize ? 15.1 : 16.1;

      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
          const cx = gridX + c * cellW;
          const cy = gridTopY + r * cellH;
          const val = card.grid[r][c];
          const isCenter = r === 2 && c === 2;

          if (isCenter) {
            doc.setFillColor(254, 246, 224);
          } else {
            doc.setFillColor(r % 2 === 0 ? 255 : 248, r % 2 === 0 ? 255 : 250, r % 2 === 0 ? 255 : 252);
          }
          doc.setDrawColor(51, 65, 85);
          doc.setLineWidth(is9up ? 0.22 : 0.3);
          doc.rect(cx, cy, cellW, cellH, 'FD');

          if (isCenter) {
            doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
            doc.setDrawColor(headerRgb[0], headerRgb[1], headerRgb[2]);
            doc.setLineWidth(0.18);
            drawFivePointStar(
              doc,
              cx + cellW / 2,
              cy + cellH / 2 - (is9up ? 1.1 : is6up ? 1.1 : 1.9),
              is9up ? 1.9 : is6up ? 2.4 : 3.7,
              is9up ? 0.85 : is6up ? 1.1 : 1.7
            );

            doc.setTextColor(133, 90, 12);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(is9up ? 4.2 : is6up ? 5.2 : 6.8);
            doc.text('LIVRE', cx + cellW / 2, cy + cellH - (is9up ? 1.1 : is6up ? 1.0 : 1.8), {
              align: 'center',
            });
          } else {
            doc.setTextColor(15, 23, 42);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(is9up ? 9.0 : is6up ? 11.4 : 16.2);
            doc.text(
              String(val).padStart(2, '0'),
              cx + cellW / 2,
              cy + cellH / 2 + (is9up ? 1.1 : is6up ? 1.4 : 2.1),
              { align: 'center' }
            );
          }
        }
      }

      // Bottom bar with QR Code on right and prize / combo / serial on left
      const qrSize = is9up ? 11.2 : is6up ? 12.2 : 14.5;
      const qrX = x + cardW - gridPad - qrSize;
      const qrY = y + cardH - (is9up ? 2.6 : 3.2) - qrSize;
      doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);

      const leftTextMaxW = cardW - gridPad * 2 - qrSize - 2.4;
      const textTopY = y + cardH - qrSize - 0.5;

      if (hasPrize) {
        doc.setFillColor(254, 249, 231);
        doc.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
        doc.setLineWidth(0.25);
        doc.roundedRect(
          gridX,
          is9up ? qrY - 4.4 : textTopY - 2.2,
          leftTextMaxW,
          is9up ? 4.1 : is6up ? 5.2 : 5.8,
          1.0,
          1.0,
          'FD'
        );
        doc.setTextColor(headerRgb[0], headerRgb[1], headerRgb[2]);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(is9up ? 5.2 : is6up ? 6.4 : 7.2);
        doc.text(
          `PRÊMIO: ${prizeText.slice(0, is9up ? 20 : is6up ? 28 : 34)}`,
          gridX + 1.8,
          is9up ? qrY - 1.5 : textTopY + (is6up ? 1.4 : 1.9)
        );
      }

      doc.setTextColor(51, 65, 85);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(is9up ? 5.6 : is6up ? 6.8 : 7.8);
      const comboLabel = comboNum !== null ? ` • C${comboNum}` : '';
      doc.text(
        `Cartela ${card.code}${comboNum !== null ? (is9up ? comboLabel : `  •  Combo ${comboNum}`) : ''}`,
        gridX,
        y + cardH - (is9up ? 6.8 : is6up ? 8.2 : 9.4)
      );

      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(is9up ? 4.9 : is6up ? 6.1 : 6.9);
      doc.text(
        is9up ? `${normalizedSeed} • QR` : `Série: ${normalizedSeed}  •  QR Verificável`,
        gridX,
        y + cardH - (is9up ? 3.6 : is6up ? 4.4 : 5.2)
      );
    }

    themeOptions?.onProgress?.(Math.min(safeCount, (page + 1) * cardsPerPage), safeCount);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  const endId = safeStart + safeCount - 1;
  const filename = `cartelas-bingo-${safeStart}-a-${endId}.pdf`;
  const native = (
    window as unknown as {
      webkit?: { messageHandlers?: { bingoNative?: { postMessage(p: Record<string, unknown>): void } } };
    }
  ).webkit?.messageHandlers?.bingoNative;

  if (native) {
    const dataUri = doc.output('datauristring');
    native.postMessage({ action: 'savePdf', base64: dataUri, filename });
    return;
  }

  doc.save(filename);
}
