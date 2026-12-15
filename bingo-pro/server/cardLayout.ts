import type { CardOCRResult } from '../src/types.ts';

export interface VisionToken {
  text: string;
  x: number;
  y: number;
  confidence: number;
}

type Reading = Pick<CardOCRResult, 'grid' | 'confidences' | 'detectedCount' | 'layout'>;
type Digit = { value: number; x: number; y: number; confidence: number; index: number };
type Axis = { start: number; step: number; hits: number; error: number };
type Fit = { reading: Reading; score: number; indexes: Set<number>; areas: CellArea[] };
export type CellArea = { row: number; col: number; x: number; y: number; width: number; height: number };
type Candidate = { reading: Reading; score: number; areas?: CellArea[] };

const SHAPES = [[5, 5], [3, 9], [3, 5], [4, 4], [3, 3], [4, 5], [5, 4]] as const;
const FREE_LABEL = /^(?:FREE|LIVRE|GR[ÁA]TIS|★|☆|\*)$/i;
const TOLERANCE = 0.29;

const BINGO_COL_RANGES: Record<string, [number, number]> = {
  B: [1, 15],
  I: [16, 30],
  N: [31, 45],
  G: [46, 60],
  O: [61, 75],
};

export function readNumber(text: string): number | null {
  const trimmed = text.trim();
  // Pure number (optionally wrapped in brackets/parens)
  const plain = trimmed.match(/^[(\[]?(\d{1,2})[)\]]?$/);
  if (plain) {
    const value = Number(plain[1]);
    return value >= 1 && value <= 90 ? value : null;
  }
  // Separated letter+number like "B-07" or "G 48"
  const separated = trimmed.match(/^([BINGO])[\s\-–.:/]+(\d{1,2})$/i);
  if (separated) {
    const value = Number(separated[2]);
    return value >= 1 && value <= 90 ? value : null;
  }
  // Attached letter+number (e.g. "B12" vs OCR misread of "12" as "I2"):
  // accept only when the digit belongs to that letter's BINGO-75 range.
  const attached = trimmed.match(/^([BINGO])(\d{1,2})$/i);
  if (attached) {
    const letter = attached[1].toUpperCase();
    const value = Number(attached[2]);
    const range = BINGO_COL_RANGES[letter];
    if (range && value >= range[0] && value <= range[1]) {
      return value;
    }
  }
  return null;
}

function nearestLine(value: number, axis: Axis, size: number): number {
  const position = (value - axis.start) / axis.step;
  const line = Math.round(position);
  return line >= 0 && line < size && Math.abs(position - line) <= TOLERANCE ? line : -1;
}

function fitAxis(values: number[], size: number, minimumStep: number): Axis[] {
  // Collapse repeated coordinates from the same row or column before proposing spacings.
  const samples = Array.from(new Set(values.map(value => Math.round(value * 400) / 400))).sort((a, b) => a - b);
  const proposals = new Map<string, Axis>();

  for (let left = 0; left < samples.length; left++) {
    for (let right = left + 1; right < samples.length; right++) {
      for (let gap = 1; gap < size; gap++) {
        const step = (samples[right] - samples[left]) / gap;
        if (step < minimumStep || step * (size - 1) > 1.7) continue;
        for (let line = 0; line + gap < size; line++) {
          const start = samples[left] - line * step;
          const key = `${Math.round(start / 0.006)}:${Math.round(step / 0.004)}`;
          if (!proposals.has(key)) proposals.set(key, { start, step, hits: 0, error: 0 });
        }
      }
    }
  }

  const ranked: Axis[] = [];
  for (const axis of proposals.values()) {
    let mask = 0;
    for (const value of values) {
      const line = nearestLine(value, axis, size);
      if (line < 0) continue;
      mask |= 1 << line;
      axis.hits++;
      axis.error += Math.abs((value - axis.start) / axis.step - line);
    }
    const occupied = mask.toString(2).replaceAll('0', '').length;
    if (occupied >= Math.max(3, size - 3)) ranked.push(axis);
  }

  ranked.sort((a, b) => (b.hits - b.error * 1.5) - (a.hits - a.error * 1.5));
  const axes: Axis[] = [];
  for (const axis of ranked) {
    const similar = axes.some(previous =>
      Math.abs(previous.start - axis.start) < axis.step * 0.24 &&
      Math.abs(previous.step - axis.step) * (size - 1) < axis.step * 0.30
    );
    if (!similar) axes.push(axis);
    if (axes.length === 10) break;
  }
  return axes;
}

function readGrid(digits: Digit[], freeLabels: VisionToken[], horizontal: Axis, vertical: Axis, rows: number, cols: number): Fit | null {
  const cells: Array<Array<{ digit: Digit; error: number } | null>> = Array.from({ length: rows }, () => Array(cols).fill(null));
  for (const digit of digits) {
    const col = nearestLine(digit.x, horizontal, cols);
    const row = nearestLine(digit.y, vertical, rows);
    if (row < 0 || col < 0) continue;
    const error = Math.abs((digit.x - horizontal.start) / horizontal.step - col)
      + Math.abs((digit.y - vertical.start) / vertical.step - row);
    const prior = cells[row][col];
    if (!prior || error - digit.confidence * 0.14 < prior.error - prior.digit.confidence * 0.14) {
      cells[row][col] = { digit, error };
    }
  }

  const numbers = cells.flat().flatMap(cell => cell ? [cell] : []);
  const unique = new Set(numbers.map(cell => cell.digit.value));
  const isFive = rows === 5 && cols === 5;
  const isStrip = rows === 3 && cols === 9;
  const occupiedCols = Array.from({ length: cols }, (_, col) => cells.some(row => row[col])).filter(Boolean).length;
  const minNumbers = isStrip ? 10 : Math.ceil(rows * cols * 0.56);
  if (unique.size < minNumbers || cells.some(row => row.filter(Boolean).length < 2) ||
      occupiedCols < (isStrip ? 6 : cols)) return null;

  const matchesColumns = (reversed: boolean) => isFive && cells.every(row => row.every(
    (cell, col) => !cell || Math.floor((cell.digit.value - 1) / 15) === (reversed ? 4 - col : col)
  ));
  const upsideDown = matchesColumns(true);
  const regularColumns = matchesColumns(false) || upsideDown;
  const stripNumbers = isStrip && cells.every(row => row.every(
    (cell, col) => !cell || Math.min(8, Math.floor(cell.digit.value / 10)) === col
  ));
  if (isStrip && !stripNumbers && unique.size < 18) return null;
  const grid = cells.map(row => row.map(cell => cell?.digit.value ?? null));
  const confidences = cells.map(row => row.map(cell => cell?.digit.confidence ?? 0));
  const centerLabel = isFive && freeLabels.some(label =>
    nearestLine(label.x, horizontal, cols) === 2 && nearestLine(label.y, vertical, rows) === 2
  );
  if (centerLabel && grid[2][2] === null) {
    grid[2][2] = 0;
    confidences[2][2] = 1;
  }
  const detectedCount = grid.flat().filter(value => value !== null && value > 0).length;
  const score = unique.size + (regularColumns ? 2.8 : 0) + (stripNumbers ? 3 : 0) + (centerLabel ? 0.8 : 0)
    - (numbers.length - unique.size) * 2
    - ((isStrip && stripNumbers ? 15 : rows * cols) - numbers.length) * 0.23
    + numbers.reduce((sum, cell) => sum + cell.digit.confidence * 0.2 - cell.error * 0.48, 0);

  const areas: CellArea[] = [];
  if (isFive && detectedCount >= 20) {
    grid.forEach((row, r) => row.forEach((value, c) => {
      if (value !== null) return;
      areas.push({
        row: upsideDown ? 4 - r : r,
        col: upsideDown ? 4 - c : c,
        x: horizontal.start + c * horizontal.step,
        y: vertical.start + r * vertical.step,
        width: horizontal.step * 0.79,
        height: vertical.step * 0.79,
      });
    }));
  }

  return {
    reading: {
      grid: upsideDown ? grid.reverse().map(row => row.reverse()) : grid,
      confidences: upsideDown ? confidences.reverse().map(row => row.reverse()) : confidences,
      detectedCount,
      layout: regularColumns ? 'bingo75' : stripNumbers ? 'bingo90' : isFive ? 'five-by-five' : 'other-grid',
    },
    score,
    areas,
    indexes: new Set(numbers.map(cell => cell.digit.index)),
  };
}

function findCard(tokens: VisionToken[], aspectRatio: number, allowSplit: boolean): Candidate {
  const digits: Digit[] = tokens.flatMap((token, index) => {
    const value = readNumber(token.text);
    return value === null || token.confidence < 0.24 ? [] : [{ ...token, value, index }];
  }).sort((a, b) => b.confidence - a.confidence).slice(0, 110);
  const freeLabels = tokens.filter(token => FREE_LABEL.test(token.text.trim()));
  const fallback: Reading = {
    grid: digits.length ? [[...new Set(digits.map(digit => digit.value))].sort((a, b) => a - b)] : [],
    confidences: [],
    detectedCount: new Set(digits.map(digit => digit.value)).size,
    layout: digits.length ? 'numbers-only' : 'unreadable',
  };

  if (digits.length < 9) return { reading: fallback, score: 0 };

  const fits: Fit[] = [];
  for (const degrees of [0, -6, 6, -12, 12, -18, 18]) {
    const angle = degrees * Math.PI / 180;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const rotate = <T extends { x: number; y: number }>(point: T): T => ({
      ...point,
      x: point.x * cosine + point.y * sine / aspectRatio,
      y: point.y * cosine - point.x * sine * aspectRatio,
    });
    const points = digits.map(rotate);
    const labels = freeLabels.map(rotate);
    const xAxes = new Map<number, Axis[]>();
    const yAxes = new Map<number, Axis[]>();
    for (const [rows, cols] of SHAPES) {
      if (!xAxes.has(cols)) xAxes.set(cols, fitAxis(points.map(point => point.x), cols, 0.016));
      if (!yAxes.has(rows)) yAxes.set(rows, fitAxis(points.map(point => point.y), rows, 0.021));
      for (const horizontal of xAxes.get(cols) ?? []) {
        for (const vertical of yAxes.get(rows) ?? []) {
          const fit = readGrid(points, labels, horizontal, vertical, rows, cols);
          if (fit) {
            fit.areas = fit.areas.map(area => ({
              ...area,
              x: area.x * cosine - area.y * sine / aspectRatio,
              y: area.y * cosine + area.x * sine * aspectRatio,
            }));
            fits.push(fit);
          }
        }
      }
    }
    // An upright, nearly complete card with little outside text needs no tilt search.
    if (degrees === 0 && digits.length <= 28 && fits.some(fit => fit.reading.detectedCount >= 24 && fit.score > 25)) break;
  }

  const best = fits.sort((a, b) => b.score - a.score)[0];
  if (!best) return { reading: fallback, score: 0 };

  const cardFits = fits.filter(fit => fit.reading.detectedCount >= 14 && fit.score >= best.score * 0.65);
  const distinctCards = cardFits.slice(0, 24).some((fit, i) =>
    cardFits.slice(i + 1).some(other => [...fit.indexes].filter(index => other.indexes.has(index)).length <= 2)
  );
  if (distinctCards || (allowSplit && digits.length >= 28 && findSplitCards(tokens, digits, aspectRatio))) {
    return { reading: { ...fallback, layout: 'multiple-cards', grid: [], detectedCount: 0 }, score: best.score };
  }
  return { reading: best.reading, score: best.score, areas: best.areas };
}

function findSplitCards(tokens: VisionToken[], digits: Digit[], aspectRatio: number): boolean {
  for (const axis of ['x', 'y'] as const) {
    const positions = digits.map(digit => digit[axis]).sort((a, b) => a - b);
    const splits = positions.flatMap((position, i) => {
      const gap = positions[i + 1] - position;
      return i >= 13 && positions.length - i >= 15 && gap >= 0.022
        ? [{ gap, boundary: position + gap / 2 }]
        : [];
    }).sort((a, b) => b.gap - a.gap).slice(0, 2);

    for (const { boundary } of splits) {
      const first = findCard(tokens.filter(token => token[axis] < boundary), aspectRatio, false);
      if (first.reading.detectedCount < 14 || first.score <= 0) continue;
      const second = findCard(tokens.filter(token => token[axis] >= boundary), aspectRatio, false);
      if (second.reading.detectedCount >= 14 && second.score > 0) return true;
    }
  }
  return false;
}

export function reconstructCard(tokens: VisionToken[], aspectRatio = 1): Candidate {
  return findCard(tokens, aspectRatio, true);
}
