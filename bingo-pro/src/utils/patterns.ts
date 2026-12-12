import { BINGO_LETTERS, BingoPatternId } from '../types';

export interface BingoPatternDefinition {
  id: BingoPatternId;
  name: string;
  shortName: string;
  description: string;
  /** Representative 5x5 boolean preview mask */
  previewMask: boolean[][];
  isMultiOption?: boolean;
}

export interface PatternWinResult {
  isWinner: boolean;
  description: string;
  missingCells: [number, number][];
}

function makeMask(coords: [number, number][]): boolean[][] {
  const grid = Array.from({ length: 5 }, () => Array<boolean>(5).fill(false));
  for (const [r, c] of coords) {
    if (r >= 0 && r < 5 && c >= 0 && c < 5) {
      grid[r][c] = true;
    }
  }
  return grid;
}

const ALL_COORDS: [number, number][] = [];
for (let r = 0; r < 5; r++) {
  for (let c = 0; c < 5; c++) {
    ALL_COORDS.push([r, c]);
  }
}

const FOUR_CORNERS_COORDS: [number, number][] = [
  [0, 0],
  [0, 4],
  [4, 0],
  [4, 4],
];

const LETTER_X_COORDS: [number, number][] = [
  [0, 0], [1, 1], [2, 2], [3, 3], [4, 4],
  [0, 4], [1, 3], [3, 1], [4, 0],
];

const CROSS_COORDS: [number, number][] = [
  [0, 2], [1, 2], [2, 2], [3, 2], [4, 2],
  [2, 0], [2, 1], [2, 3], [2, 4],
];

const LETTER_L_COORDS: [number, number][] = [
  [0, 0], [1, 0], [2, 0], [3, 0], [4, 0],
  [4, 1], [4, 2], [4, 3], [4, 4],
];

const FRAME_COORDS: [number, number][] = [];
for (let r = 0; r < 5; r++) {
  for (let c = 0; c < 5; c++) {
    if (r === 0 || r === 4 || c === 0 || c === 4) {
      FRAME_COORDS.push([r, c]);
    }
  }
}

export function createDefaultCustomPattern(): boolean[][] {
  return makeMask([
    [0, 0], [0, 2], [0, 4],
    [2, 0], [2, 2], [2, 4],
    [4, 0], [4, 2], [4, 4],
  ]);
}

export const BINGO_PATTERNS: BingoPatternDefinition[] = [
  {
    id: 'full_card',
    name: 'Cartela Cheia',
    shortName: 'Cartela Cheia',
    description: 'Complete todos os 24 números da cartela.',
    previewMask: makeMask(ALL_COORDS),
  },
  {
    id: 'any_line',
    name: 'Quina — Qualquer Linha, Coluna ou Diagonal',
    shortName: 'Quina (Qualquer)',
    description: 'Complete qualquer linha horizontal, coluna vertical ou diagonal.',
    previewMask: makeMask([[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]),
    isMultiOption: true,
  },
  {
    id: 'horizontal_line',
    name: 'Linha Horizontal',
    shortName: 'Linha Horizontal',
    description: 'Complete qualquer uma das 5 linhas horizontais.',
    previewMask: makeMask([[2, 0], [2, 1], [2, 2], [2, 3], [2, 4]]),
    isMultiOption: true,
  },
  {
    id: 'vertical_line',
    name: 'Coluna Vertical',
    shortName: 'Coluna Vertical',
    description: 'Complete qualquer uma das 5 colunas (B, I, N, G ou O).',
    previewMask: makeMask([[0, 2], [1, 2], [2, 2], [3, 2], [4, 2]]),
    isMultiOption: true,
  },
  {
    id: 'diagonal',
    name: 'Diagonal',
    shortName: 'Diagonal',
    description: 'Complete qualquer uma das duas diagonais passando pelo centro.',
    previewMask: makeMask([[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]),
    isMultiOption: true,
  },
  {
    id: 'four_corners',
    name: 'Quatro Cantos',
    shortName: '4 Cantos',
    description: 'Complete os quatro cantos externos da cartela.',
    previewMask: makeMask(FOUR_CORNERS_COORDS),
  },
  {
    id: 'letter_x',
    name: 'Letra X',
    shortName: 'Letra X',
    description: 'Complete ambas as diagonais formando um X.',
    previewMask: makeMask(LETTER_X_COORDS),
  },
  {
    id: 'cross',
    name: 'Cruz',
    shortName: 'Cruz',
    description: 'Complete a linha central e a coluna central formando uma cruz.',
    previewMask: makeMask(CROSS_COORDS),
  },
  {
    id: 'letter_l',
    name: 'Letra L',
    shortName: 'Letra L',
    description: 'Complete a coluna B inteira e a última linha horizontal.',
    previewMask: makeMask(LETTER_L_COORDS),
  },
  {
    id: 'frame',
    name: 'Moldura / Borda',
    shortName: 'Moldura',
    description: 'Complete todas as 16 casas da borda externa da cartela.',
    previewMask: makeMask(FRAME_COORDS),
  },
  {
    id: 'custom',
    name: 'Personalizado',
    shortName: 'Personalizado',
    description: 'Padrão livre definido manualmente na grade 5×5.',
    previewMask: createDefaultCustomPattern(),
  },
];

export const PATTERN_MAP: Record<BingoPatternId, BingoPatternDefinition> = BINGO_PATTERNS.reduce(
  (acc, pattern) => {
    acc[pattern.id] = pattern;
    return acc;
  },
  {} as Record<BingoPatternId, BingoPatternDefinition>
);

export function getPatternDisplayMask(
  patternId: BingoPatternId,
  customPattern: boolean[][]
): boolean[][] {
  if (patternId === 'custom') {
    return normalizeCustomPattern(customPattern);
  }
  return PATTERN_MAP[patternId]?.previewMask ?? PATTERN_MAP.full_card.previewMask;
}

export function normalizeCustomPattern(customPattern?: boolean[][]): boolean[][] {
  if (!Array.isArray(customPattern) || customPattern.length !== 5) {
    return createDefaultCustomPattern();
  }
  return Array.from({ length: 5 }, (_, r) => {
    const row = Array.isArray(customPattern[r]) ? customPattern[r] : [];
    return Array.from({ length: 5 }, (_, c) => {
      if (r === 2 && c === 2) return true;
      return Boolean(row[c]);
    });
  });
}

interface LineCandidate {
  label: string;
  cells: [number, number][];
}

function getHorizontalCandidates(): LineCandidate[] {
  return Array.from({ length: 5 }, (_, r) => ({
    label: `Linha Horizontal ${r + 1}`,
    cells: Array.from({ length: 5 }, (_, c) => [r, c] as [number, number]),
  }));
}

function getVerticalCandidates(): LineCandidate[] {
  return Array.from({ length: 5 }, (_, c) => ({
    label: `Coluna ${BINGO_LETTERS[c]}`,
    cells: Array.from({ length: 5 }, (_, r) => [r, c] as [number, number]),
  }));
}

function getDiagonalCandidates(): LineCandidate[] {
  return [
    {
      label: 'Diagonal Principal',
      cells: Array.from({ length: 5 }, (_, i) => [i, i] as [number, number]),
    },
    {
      label: 'Diagonal Secundária',
      cells: Array.from({ length: 5 }, (_, i) => [i, 4 - i] as [number, number]),
    },
  ];
}

function evaluateMask(
  matchedCells: boolean[][],
  mask: boolean[][],
  label: string,
  freeCenter: boolean
): PatternWinResult {
  const missingCells: [number, number][] = [];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      if (freeCenter && r === 2 && c === 2) continue; // FREE center is always satisfied
      if (mask[r]?.[c] && !matchedCells[r]?.[c]) {
        missingCells.push([r, c]);
      }
    }
  }
  return {
    isWinner: missingCells.length === 0,
    description: label,
    missingCells,
  };
}

function evaluateCandidates(
  matchedCells: boolean[][],
  candidates: LineCandidate[],
  freeCenter: boolean
): PatternWinResult {
  let best: PatternWinResult | null = null;

  for (const candidate of candidates) {
    const missingCells: [number, number][] = [];
    for (const [r, c] of candidate.cells) {
      if (freeCenter && r === 2 && c === 2) continue;
      if (!matchedCells[r]?.[c]) {
        missingCells.push([r, c]);
      }
    }

    if (missingCells.length === 0) {
      return {
        isWinner: true,
        description: candidate.label,
        missingCells: [],
      };
    }

    if (!best || missingCells.length < best.missingCells.length) {
      best = {
        isWinner: false,
        description: candidate.label,
        missingCells,
      };
    }
  }

  return (
    best ?? {
      isWinner: false,
      description: 'Quina',
      missingCells: [],
    }
  );
}

export function checkPatternWin(
  matchedCells: boolean[][],
  patternId: BingoPatternId,
  customPattern: boolean[][],
  freeCenter = true
): PatternWinResult {
  switch (patternId) {
    case 'any_line':
      return evaluateCandidates(matchedCells, [
        ...getHorizontalCandidates(),
        ...getVerticalCandidates(),
        ...getDiagonalCandidates(),
      ], freeCenter);
    case 'horizontal_line':
      return evaluateCandidates(matchedCells, getHorizontalCandidates(), freeCenter);
    case 'vertical_line':
      return evaluateCandidates(matchedCells, getVerticalCandidates(), freeCenter);
    case 'diagonal':
      return evaluateCandidates(matchedCells, getDiagonalCandidates(), freeCenter);
    case 'full_card':
      return evaluateMask(matchedCells, PATTERN_MAP.full_card.previewMask, 'Cartela Cheia', freeCenter);
    case 'four_corners':
      return evaluateMask(matchedCells, PATTERN_MAP.four_corners.previewMask, 'Quatro Cantos', freeCenter);
    case 'letter_x':
      return evaluateMask(matchedCells, PATTERN_MAP.letter_x.previewMask, 'Letra X', freeCenter);
    case 'cross':
      return evaluateMask(matchedCells, PATTERN_MAP.cross.previewMask, 'Cruz', freeCenter);
    case 'letter_l':
      return evaluateMask(matchedCells, PATTERN_MAP.letter_l.previewMask, 'Letra L', freeCenter);
    case 'frame':
      return evaluateMask(matchedCells, PATTERN_MAP.frame.previewMask, 'Moldura / Borda', freeCenter);
    case 'custom': {
      const normalized = normalizeCustomPattern(customPattern);
      return evaluateMask(matchedCells, normalized, 'Padrão Personalizado', freeCenter);
    }
  }
}
