import { jsPDF } from 'jspdf';
import {
  BINGO_LETTERS,
  BingoCard,
  BingoPatternId,
  CardVerificationResult,
  COLUMN_COLORS,
  COLUMN_RANGES,
  EventThemeId,
} from '../types';
import { getEventTheme } from '../ai';
import { checkPatternWin } from './patterns';

export interface CardPDFThemeOptions {
  subtitle?: string;
  prize?: string;
  themeId?: EventThemeId;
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
  patternId: BingoPatternId,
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

  const check = checkPatternWin(matchedCells, patternId, customPattern);
  const missingNumbers = check.missingCells
    .map(([r, c]) => card.grid[r][c])
    .filter((n) => n > 0)
    .sort((a, b) => a - b);

  return {
    card,
    isWinner: check.isWinner,
    matchedCells,
    missingCount: missingNumbers.length,
    missingNumbers,
    winningDescription: check.description,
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
 * (4 cards per page in a 2x2 grid with dotted cut guides).
 */
export function exportCardsToPDF(
  startId: number,
  count: number,
  seed: string,
  eventTitle: string,
  themeOptions?: CardPDFThemeOptions
): void {
  const safeStart = Math.max(1, Math.min(99999, Math.floor(startId)));
  const safeCount = Math.max(1, Math.min(400, Math.floor(count)));
  const normalizedSeed = normalizeSeed(seed);
  const titleText = (eventTitle || 'BINGO').trim().toUpperCase();
  const theme = themeOptions?.themeId ? getEventTheme(themeOptions.themeId) : null;
  const subtitleText = (themeOptions?.subtitle || '').trim();
  const prizeText = (themeOptions?.prize || '').trim();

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
  const marginX = 10;
  const marginY = 10;
  const gapX = 8;
  const gapY = 8;
  const cardW = (pageW - marginX * 2 - gapX) / 2; // 91mm
  const cardH = (pageH - marginY * 2 - gapY) / 2; // 134.5mm

  const cardsPerPage = 4;
  const totalPages = Math.ceil(safeCount / cardsPerPage);
  const hasSubtitle = subtitleText.length > 0;
  const hasPrize = prizeText.length > 0;

  for (let page = 0; page < totalPages; page++) {
    if (page > 0) doc.addPage();

    // Subtle dotted cut guidelines in page center
    doc.setDrawColor(185, 192, 204);
    doc.setLineWidth(0.25);
    doc.setLineDashPattern([2, 2], 0);
    doc.line(pageW / 2, 4, pageW / 2, pageH - 4);
    doc.line(4, pageH / 2, pageW - 4, pageH / 2);
    doc.setLineDashPattern([], 0);

    for (let slot = 0; slot < cardsPerPage; slot++) {
      const idx = page * cardsPerPage + slot;
      if (idx >= safeCount) break;

      const cardId = safeStart + idx;
      const card = generateBingoCard(cardId, normalizedSeed);

      const colSlot = slot % 2;
      const rowSlot = Math.floor(slot / 2);
      const x = marginX + colSlot * (cardW + gapX);
      const y = marginY + rowSlot * (cardH + gapY);

      // Outer white card frame with themed dark border
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(headerRgb[0], headerRgb[1], headerRgb[2]);
      doc.setLineWidth(0.7);
      doc.roundedRect(x, y, cardW, cardH, 3.2, 3.2, 'FD');

      // Themed accent inner border
      doc.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
      doc.setLineWidth(0.4);
      doc.roundedRect(x + 1.4, y + 1.4, cardW - 2.8, cardH - 2.8, 2.4, 2.4, 'S');

      // Top themed studio banner
      const bannerH = hasSubtitle ? 17.2 : 15;
      doc.setFillColor(headerRgb[0], headerRgb[1], headerRgb[2]);
      doc.roundedRect(x + 2.5, y + 2.5, cardW - 5, bannerH, 1.8, 1.8, 'F');

      // Event title inside banner
      doc.setTextColor(252, 231, 162);
      doc.setFont('helvetica', 'bold');
      const titleFontSize = titleText.length > 18 ? 9.8 : 12.2;
      doc.setFontSize(titleFontSize);
      doc.text(titleText.slice(0, 26), x + 5.2, hasSubtitle ? y + 9.2 : y + 11.4);

      if (hasSubtitle) {
        doc.setTextColor(226, 232, 240);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.text(subtitleText.slice(0, 38), x + 5.2, y + 15.3);
      }

      // Card code accent pill on right of banner
      const pillW = 21;
      const pillH = 7.6;
      const pillX = x + cardW - 2.5 - pillW - 2;
      const pillY = y + 2.5 + (bannerH - pillH) / 2;
      doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
      doc.roundedRect(pillX, pillY, pillW, pillH, 1.5, 1.5, 'F');
      doc.setTextColor(pillTextRgb[0], pillTextRgb[1], pillTextRgb[2]);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(card.code, pillX + pillW / 2, pillY + 5.2, { align: 'center' });

      // Grid dimensions
      const gridPad = 4;
      const gridX = x + gridPad;
      const gridW = cardW - gridPad * 2; // 83mm
      const cellW = gridW / 5; // 16.6mm
      const headerH = hasSubtitle || hasPrize ? 12.2 : 13.5;
      const headerY = y + bannerH + (hasSubtitle ? 3.8 : 5);

      // Colored B-I-N-G-O headers
      for (let c = 0; c < 5; c++) {
        const letter = BINGO_LETTERS[c];
        const palette = COLUMN_COLORS[letter];
        const cx = gridX + c * cellW;
        const [r, g, b] = hexToRgb(palette.primary);

        doc.setFillColor(r, g, b);
        doc.setDrawColor(15, 23, 42);
        doc.setLineWidth(0.35);
        doc.rect(cx, headerY, cellW, headerH, 'FD');

        const [tr, tg, tb] = hexToRgb(palette.text);
        doc.setTextColor(tr, tg, tb);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(16.5);
        doc.text(letter, cx + cellW / 2, headerY + headerH * 0.72, { align: 'center' });
      }

      // 5x5 number cells
      const gridTopY = headerY + headerH;
      const cellH = hasPrize ? 16.4 : hasSubtitle ? 17.0 : 17.6;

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
          doc.setLineWidth(0.35);
          doc.rect(cx, cy, cellW, cellH, 'FD');

          if (isCenter) {
            doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
            doc.setDrawColor(headerRgb[0], headerRgb[1], headerRgb[2]);
            doc.setLineWidth(0.22);
            drawFivePointStar(doc, cx + cellW / 2, cy + cellH / 2 - 2.0, 4.0, 1.8);

            doc.setTextColor(133, 90, 12);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.0);
            doc.text('LIVRE', cx + cellW / 2, cy + cellH - 2.0, { align: 'center' });
          } else {
            doc.setTextColor(15, 23, 42);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(17.0);
            doc.text(String(val).padStart(2, '0'), cx + cellW / 2, cy + cellH / 2 + 2.2, {
              align: 'center',
            });
          }
        }
      }

      const gridBottomY = gridTopY + cellH * 5;

      if (hasPrize) {
        const prizeBoxY = gridBottomY + 2.2;
        doc.setFillColor(254, 249, 231);
        doc.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
        doc.setLineWidth(0.3);
        doc.roundedRect(gridX, prizeBoxY, gridW, 6.2, 1.2, 1.2, 'FD');
        doc.setTextColor(headerRgb[0], headerRgb[1], headerRgb[2]);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        doc.text(`PRÊMIO: ${prizeText.slice(0, 42)}`, x + cardW / 2, prizeBoxY + 4.3, {
          align: 'center',
        });
      }

      // Card footer with code + seed for verification
      const footerY = hasPrize ? gridBottomY + 12.6 : gridBottomY + 6.2;
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.text(`Cartela ${card.code}  •  Série: ${normalizedSeed}`, x + cardW / 2, footerY, {
        align: 'center',
      });
    }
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
