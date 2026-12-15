import { BINGO_LETTERS, BingoPatternCategory, BingoPatternId } from '../types';

export interface BingoPatternDefinition {
  id: BingoPatternId;
  category: BingoPatternCategory;
  name: string;
  shortName: string;
  description: string;
  /** Representative 5x5 boolean preview mask */
  previewMask: boolean[][];
  isMultiOption?: boolean;
}

export interface PatternPreset {
  id: string;
  label: string;
  patterns: BingoPatternId[];
}

export interface PatternWinResult {
  isWinner: boolean;
  description: string;
  missingCells: [number, number][];
}

export interface MatchedPatternDetail {
  patternId: BingoPatternId;
  patternName: string;
  patternShortName: string;
  variantLabel: string;
  cells: [number, number][];
}

export interface PatternProgressDetail {
  patternId: BingoPatternId;
  patternName: string;
  patternShortName: string;
  variantLabel: string;
  missingCells: [number, number][];
  missingCount: number;
}

export interface MultiPatternWinResult {
  isWinner: boolean;
  matchedPatterns: MatchedPatternDetail[];
  nearMisses: PatternProgressDetail[];
  closestPatterns: PatternProgressDetail[];
  primaryDescription: string;
  bestMissingCount: number;
  bestMissingCells: [number, number][];
  winningCellMask: boolean[][];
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

function maskToCoords(mask: boolean[][]): [number, number][] {
  const coords: [number, number][] = [];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      if (mask[r]?.[c]) coords.push([r, c]);
    }
  }
  return coords;
}

const ALL_COORDS: [number, number][] = [];
for (let r = 0; r < 5; r++) {
  for (let c = 0; c < 5; c++) {
    ALL_COORDS.push([r, c]);
  }
}

const FOUR_CORNERS_COORDS: [number, number][] = [
  [0, 0], [0, 4], [4, 0], [4, 4],
];

const INNER_CORNERS_COORDS: [number, number][] = [
  [1, 1], [1, 3], [3, 1], [3, 3],
];

const RAILROAD_COORDS: [number, number][] = [
  [0, 0], [1, 0], [2, 0], [3, 0], [4, 0],
  [0, 4], [1, 4], [2, 4], [3, 4], [4, 4],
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

const LETTER_T_COORDS: [number, number][] = [
  [0, 0], [0, 1], [0, 2], [0, 3], [0, 4],
  [1, 2], [2, 2], [3, 2], [4, 2],
];

const LETTER_H_COORDS: [number, number][] = [
  [0, 0], [1, 0], [2, 0], [3, 0], [4, 0],
  [2, 1], [2, 2], [2, 3],
  [0, 4], [1, 4], [2, 4], [3, 4], [4, 4],
];

const LETTER_U_COORDS: [number, number][] = [
  [0, 0], [1, 0], [2, 0], [3, 0], [4, 0],
  [4, 1], [4, 2], [4, 3],
  [0, 4], [1, 4], [2, 4], [3, 4], [4, 4],
];

const LETTER_C_COORDS: [number, number][] = [
  [0, 0], [0, 1], [0, 2], [0, 3], [0, 4],
  [1, 0], [2, 0], [3, 0],
  [4, 0], [4, 1], [4, 2], [4, 3], [4, 4],
];

const LETTER_N_COORDS: [number, number][] = [
  [0, 0], [1, 0], [2, 0], [3, 0], [4, 0],
  [1, 1], [2, 2], [3, 3],
  [0, 4], [1, 4], [2, 4], [3, 4], [4, 4],
];

const LETTER_Z_COORDS: [number, number][] = [
  [0, 0], [0, 1], [0, 2], [0, 3], [0, 4],
  [1, 3], [2, 2], [3, 1],
  [4, 0], [4, 1], [4, 2], [4, 3], [4, 4],
];

const LETTER_M_COORDS: [number, number][] = [
  [0, 0], [1, 0], [2, 0], [3, 0], [4, 0],
  [1, 1], [2, 2], [1, 3],
  [0, 4], [1, 4], [2, 4], [3, 4], [4, 4],
];

const LETTER_S_COORDS: [number, number][] = [
  [0, 0], [0, 1], [0, 2], [0, 3], [0, 4],
  [1, 0],
  [2, 0], [2, 1], [2, 2], [2, 3], [2, 4],
  [3, 4],
  [4, 0], [4, 1], [4, 2], [4, 3], [4, 4],
];

const FRAME_COORDS: [number, number][] = [];
for (let r = 0; r < 5; r++) {
  for (let c = 0; c < 5; c++) {
    if (r === 0 || r === 4 || c === 0 || c === 4) {
      FRAME_COORDS.push([r, c]);
    }
  }
}

const SMALL_FRAME_COORDS: [number, number][] = [
  [1, 1], [1, 2], [1, 3],
  [2, 1],         [2, 3],
  [3, 1], [3, 2], [3, 3],
];

const DIAMOND_COORDS: [number, number][] = [
  [0, 2], [1, 1], [1, 3], [2, 0], [2, 4], [3, 1], [3, 3], [4, 2],
];

const PYRAMID_COORDS: [number, number][] = [
  [2, 2],
  [3, 1], [3, 2], [3, 3],
  [4, 0], [4, 1], [4, 2], [4, 3], [4, 4],
];

const HOURGLASS_COORDS: [number, number][] = [
  [0, 0], [0, 1], [0, 2], [0, 3], [0, 4],
  [1, 1], [1, 3], [2, 2], [3, 1], [3, 3],
  [4, 0], [4, 1], [4, 2], [4, 3], [4, 4],
];

export function createDefaultCustomPattern(): boolean[][] {
  return makeMask([
    [0, 0], [0, 2], [0, 4],
    [2, 0], [2, 2], [2, 4],
    [4, 0], [4, 2], [4, 4],
  ]);
}

export const PATTERN_CATEGORIES: Array<{ id: BingoPatternCategory; label: string }> = [
  { id: 'classicos', label: 'Clássicos' },
  { id: 'linhas', label: 'Linhas' },
  { id: 'letras', label: 'Letras' },
  { id: 'formas', label: 'Formas' },
  { id: 'personalizado', label: 'Personalizado' },
];

export const BINGO_PATTERNS: BingoPatternDefinition[] = [
  // Clássicos
  {
    id: 'full_card',
    category: 'classicos',
    name: 'Cartela Cheia',
    shortName: 'Cartela Cheia',
    description: 'Complete todos os 24 números da cartela.',
    previewMask: makeMask(ALL_COORDS),
  },
  {
    id: 'any_line',
    category: 'classicos',
    name: 'Quina — Qualquer Linha, Coluna ou Diagonal',
    shortName: 'Quina (Qualquer)',
    description: 'Complete qualquer linha horizontal, coluna vertical ou diagonal.',
    previewMask: makeMask([[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]),
    isMultiOption: true,
  },
  {
    id: 'two_lines',
    category: 'classicos',
    name: 'Duas Quinas',
    shortName: '2 Quinas',
    description: 'Complete quaisquer 2 linhas, colunas ou diagonais distintas.',
    previewMask: makeMask([
      [1, 0], [1, 1], [1, 2], [1, 3], [1, 4],
      [3, 0], [3, 1], [3, 2], [3, 3], [3, 4],
    ]),
    isMultiOption: true,
  },
  {
    id: 'four_corners',
    category: 'classicos',
    name: 'Quatro Cantos',
    shortName: '4 Cantos',
    description: 'Complete os quatro cantos externos da cartela.',
    previewMask: makeMask(FOUR_CORNERS_COORDS),
  },
  {
    id: 'inner_corners',
    category: 'classicos',
    name: 'Quatro Cantos Internos',
    shortName: 'Cantos Internos',
    description: 'Complete os 4 cantos internos ao redor do centro.',
    previewMask: makeMask(INNER_CORNERS_COORDS),
  },

  // Linhas
  {
    id: 'horizontal_line',
    category: 'linhas',
    name: 'Linha Horizontal',
    shortName: 'Linha Horizontal',
    description: 'Complete qualquer uma das 5 linhas horizontais.',
    previewMask: makeMask([[2, 0], [2, 1], [2, 2], [2, 3], [2, 4]]),
    isMultiOption: true,
  },
  {
    id: 'vertical_line',
    category: 'linhas',
    name: 'Coluna Vertical',
    shortName: 'Coluna Vertical',
    description: 'Complete qualquer uma das 5 colunas (B, I, N, G ou O).',
    previewMask: makeMask([[0, 2], [1, 2], [2, 2], [3, 2], [4, 2]]),
    isMultiOption: true,
  },
  {
    id: 'diagonal',
    category: 'linhas',
    name: 'Diagonal',
    shortName: 'Diagonal',
    description: 'Complete qualquer uma das duas diagonais passando pelo centro.',
    previewMask: makeMask([[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]),
    isMultiOption: true,
  },
  {
    id: 'double_horizontal',
    category: 'linhas',
    name: 'Duas Linhas Horizontais',
    shortName: '2 Horizontais',
    description: 'Complete quaisquer 2 linhas horizontais da cartela.',
    previewMask: makeMask([
      [1, 0], [1, 1], [1, 2], [1, 3], [1, 4],
      [3, 0], [3, 1], [3, 2], [3, 3], [3, 4],
    ]),
    isMultiOption: true,
  },
  {
    id: 'railroad',
    category: 'linhas',
    name: 'Trilhos (Colunas B e O)',
    shortName: 'Trilhos',
    description: 'Complete toda a primeira coluna (B) e a última coluna (O).',
    previewMask: makeMask(RAILROAD_COORDS),
  },

  // Letras
  {
    id: 'letter_x',
    category: 'letras',
    name: 'Letra X',
    shortName: 'Letra X',
    description: 'Complete ambas as diagonais formando um X.',
    previewMask: makeMask(LETTER_X_COORDS),
  },
  {
    id: 'letter_l',
    category: 'letras',
    name: 'Letra L',
    shortName: 'Letra L',
    description: 'Complete a coluna B inteira e a última linha horizontal.',
    previewMask: makeMask(LETTER_L_COORDS),
  },
  {
    id: 'letter_t',
    category: 'letras',
    name: 'Letra T',
    shortName: 'Letra T',
    description: 'Complete a primeira linha horizontal e a coluna central (N).',
    previewMask: makeMask(LETTER_T_COORDS),
  },
  {
    id: 'letter_h',
    category: 'letras',
    name: 'Letra H',
    shortName: 'Letra H',
    description: 'Complete as colunas B e O e a linha central.',
    previewMask: makeMask(LETTER_H_COORDS),
  },
  {
    id: 'letter_u',
    category: 'letras',
    name: 'Letra U',
    shortName: 'Letra U',
    description: 'Complete as colunas B e O e a última linha horizontal.',
    previewMask: makeMask(LETTER_U_COORDS),
  },
  {
    id: 'letter_c',
    category: 'letras',
    name: 'Letra C',
    shortName: 'Letra C',
    description: 'Complete a coluna B e a primeira e última linhas.',
    previewMask: makeMask(LETTER_C_COORDS),
  },
  {
    id: 'letter_n',
    category: 'letras',
    name: 'Letra N',
    shortName: 'Letra N',
    description: 'Complete as colunas B e O e a diagonal principal.',
    previewMask: makeMask(LETTER_N_COORDS),
  },
  {
    id: 'letter_z',
    category: 'letras',
    name: 'Letra Z',
    shortName: 'Letra Z',
    description: 'Complete a primeira e última linhas e a diagonal secundária.',
    previewMask: makeMask(LETTER_Z_COORDS),
  },
  {
    id: 'letter_m',
    category: 'letras',
    name: 'Letra M',
    shortName: 'Letra M',
    description: 'Complete as colunas B e O e o V superior formando um M.',
    previewMask: makeMask(LETTER_M_COORDS),
  },
  {
    id: 'letter_s',
    category: 'letras',
    name: 'Letra S',
    shortName: 'Letra S',
    description: 'Complete as três linhas horizontais ligadas formando um S.',
    previewMask: makeMask(LETTER_S_COORDS),
  },

  // Formas
  {
    id: 'cross',
    category: 'formas',
    name: 'Cruz (+)',
    shortName: 'Cruz',
    description: 'Complete a linha central e a coluna central formando uma cruz.',
    previewMask: makeMask(CROSS_COORDS),
  },
  {
    id: 'frame',
    category: 'formas',
    name: 'Moldura / Borda Externa',
    shortName: 'Moldura',
    description: 'Complete todas as 16 casas da borda externa da cartela.',
    previewMask: makeMask(FRAME_COORDS),
  },
  {
    id: 'small_frame',
    category: 'formas',
    name: 'Moldura Interna',
    shortName: 'Moldura Int.',
    description: 'Complete o anel de 8 casas ao redor do centro.',
    previewMask: makeMask(SMALL_FRAME_COORDS),
  },
  {
    id: 'diamond',
    category: 'formas',
    name: 'Losango / Diamante',
    shortName: 'Diamante',
    description: 'Complete as 8 casas em formato de losango/diamante.',
    previewMask: makeMask(DIAMOND_COORDS),
  },
  {
    id: 'postage_stamp',
    category: 'formas',
    name: 'Selo Postal (2×2)',
    shortName: 'Selo 2×2',
    description: 'Complete um quadrado 2×2 em qualquer um dos 4 cantos.',
    previewMask: makeMask([[0, 0], [0, 1], [1, 0], [1, 1]]),
    isMultiOption: true,
  },
  {
    id: 'pyramid',
    category: 'formas',
    name: 'Pirâmide',
    shortName: 'Pirâmide',
    description: 'Complete o triângulo inferior da base até o centro.',
    previewMask: makeMask(PYRAMID_COORDS),
  },
  {
    id: 'hourglass',
    category: 'formas',
    name: 'Ampulheta',
    shortName: 'Ampulheta',
    description: 'Complete a primeira e última linhas e ambas as diagonais.',
    previewMask: makeMask(HOURGLASS_COORDS),
  },

  // Personalizado
  {
    id: 'custom',
    category: 'personalizado',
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

export const ALL_PATTERN_IDS: BingoPatternId[] = BINGO_PATTERNS.map((p) => p.id);

export const BUILTIN_PATTERN_IDS: BingoPatternId[] = BINGO_PATTERNS
  .filter((p) => p.id !== 'custom')
  .map((p) => p.id);

export const PATTERN_PRESETS: PatternPreset[] = [
  {
    id: 'full_card_only',
    label: 'Só Cartela Cheia',
    patterns: ['full_card'],
  },
  {
    id: 'quina_e_cheia',
    label: 'Quina + Cheia',
    patterns: ['any_line', 'full_card'],
  },
  {
    id: 'classicos_festa',
    label: 'Clássicos de Festa',
    patterns: ['any_line', 'four_corners', 'letter_x', 'cross', 'frame', 'full_card'],
  },
  {
    id: 'todas_letras',
    label: 'Todas as Letras',
    patterns: BINGO_PATTERNS.filter((p) => p.category === 'letras').map((p) => p.id),
  },
  {
    id: 'todas_formas',
    label: 'Todas as Formas',
    patterns: BINGO_PATTERNS.filter((p) => p.category === 'formas').map((p) => p.id),
  },
  {
    id: 'todos_padroes',
    label: 'Todos os Padrões',
    patterns: BUILTIN_PATTERN_IDS,
  },
];

export function isValidPatternId(value: unknown): value is BingoPatternId {
  return typeof value === 'string' && value in PATTERN_MAP;
}

export function getPatternSafe(patternId: unknown): BingoPatternDefinition {
  if (isValidPatternId(patternId)) {
    return PATTERN_MAP[patternId];
  }
  return PATTERN_MAP.full_card;
}

export function normalizeActivePatterns(
  rawActive: unknown,
  fallbackPatternId?: unknown
): BingoPatternId[] {
  if (Array.isArray(rawActive)) {
    const unique = Array.from(new Set(rawActive.filter(isValidPatternId)));
    if (unique.length > 0) {
      return unique;
    }
  }
  if (isValidPatternId(fallbackPatternId)) {
    return [fallbackPatternId];
  }
  return ['full_card'];
}

export function formatActivePatternsSummary(activePatterns: BingoPatternId[]): string {
  const normalized = normalizeActivePatterns(activePatterns);
  if (normalized.length === 1) {
    return getPatternSafe(normalized[0]).shortName;
  }
  const builtInSet = new Set(normalized.filter((id) => id !== 'custom'));
  if (builtInSet.size === BUILTIN_PATTERN_IDS.length) {
    return normalized.includes('custom')
      ? `Todos + Custom (${normalized.length})`
      : `Todos os Padrões (${BUILTIN_PATTERN_IDS.length})`;
  }
  if (normalized.length === 2) {
    return `${getPatternSafe(normalized[0]).shortName} + ${getPatternSafe(normalized[1]).shortName}`;
  }
  return `${normalized.length} Padrões Ativos`;
}

export function formatActivePatternsSpoken(activePatterns: BingoPatternId[]): string {
  const normalized = normalizeActivePatterns(activePatterns);
  if (normalized.length === 1) {
    return getPatternSafe(normalized[0]).name;
  }
  const builtInCount = normalized.filter((id) => id !== 'custom').length;
  if (builtInCount === BUILTIN_PATTERN_IDS.length) {
    return 'todos os padrões';
  }
  if (normalized.length <= 3) {
    const names = normalized.map((id) => getPatternSafe(id).shortName);
    return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
  }
  return `${normalized.length} padrões ativos`;
}

export function getPatternDisplayMask(
  patternId: BingoPatternId,
  customPattern: boolean[][]
): boolean[][] {
  if (patternId === 'custom') {
    return normalizeCustomPattern(customPattern);
  }
  return getPatternSafe(patternId).previewMask;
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

export function countCustomRequiredCells(customPattern?: boolean[][]): number {
  const mask = normalizeCustomPattern(customPattern);
  let count = 0;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      if (r === 2 && c === 2) continue;
      if (mask[r]?.[c]) count++;
    }
  }
  return count;
}

interface PatternCandidate {
  label: string;
  cells: [number, number][];
}

function getHorizontalCandidates(): PatternCandidate[] {
  return Array.from({ length: 5 }, (_, r) => ({
    label: `Linha Horizontal ${r + 1}`,
    cells: Array.from({ length: 5 }, (_, c) => [r, c] as [number, number]),
  }));
}

function getVerticalCandidates(): PatternCandidate[] {
  return Array.from({ length: 5 }, (_, c) => ({
    label: `Coluna ${BINGO_LETTERS[c]}`,
    cells: Array.from({ length: 5 }, (_, r) => [r, c] as [number, number]),
  }));
}

function getDiagonalCandidates(): PatternCandidate[] {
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

function getAllLineCandidates(): PatternCandidate[] {
  return [
    ...getHorizontalCandidates(),
    ...getVerticalCandidates(),
    ...getDiagonalCandidates(),
  ];
}

function combineCandidatePairs(lines: PatternCandidate[]): PatternCandidate[] {
  const pairs: PatternCandidate[] = [];
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const seen = new Set<string>();
      const cells: [number, number][] = [];
      for (const [r, c] of [...lines[i].cells, ...lines[j].cells]) {
        const key = `${r},${c}`;
        if (!seen.has(key)) {
          seen.add(key);
          cells.push([r, c]);
        }
      }
      pairs.push({
        label: `${lines[i].label} + ${lines[j].label}`,
        cells,
      });
    }
  }
  return pairs;
}

function getPostageStampCandidates(): PatternCandidate[] {
  return [
    { label: 'Selo Superior Esquerdo', cells: [[0, 0], [0, 1], [1, 0], [1, 1]] },
    { label: 'Selo Superior Direito', cells: [[0, 3], [0, 4], [1, 3], [1, 4]] },
    { label: 'Selo Inferior Esquerdo', cells: [[3, 0], [3, 1], [4, 0], [4, 1]] },
    { label: 'Selo Inferior Direito', cells: [[3, 3], [3, 4], [4, 3], [4, 4]] },
  ];
}

const TWO_LINES_CANDIDATES = combineCandidatePairs(getAllLineCandidates());
const DOUBLE_HORIZONTAL_CANDIDATES = combineCandidatePairs(getHorizontalCandidates());
const POSTAGE_STAMP_CANDIDATES = getPostageStampCandidates();

function getCandidatesForPattern(
  patternId: BingoPatternId,
  customPattern?: boolean[][]
): PatternCandidate[] {
  switch (patternId) {
    case 'any_line':
      return getAllLineCandidates();
    case 'two_lines':
      return TWO_LINES_CANDIDATES;
    case 'horizontal_line':
      return getHorizontalCandidates();
    case 'vertical_line':
      return getVerticalCandidates();
    case 'diagonal':
      return getDiagonalCandidates();
    case 'double_horizontal':
      return DOUBLE_HORIZONTAL_CANDIDATES;
    case 'postage_stamp':
      return POSTAGE_STAMP_CANDIDATES;
    case 'custom': {
      const mask = normalizeCustomPattern(customPattern);
      return [{ label: 'Padrão Personalizado', cells: maskToCoords(mask) }];
    }
    default: {
      const def = getPatternSafe(patternId);
      return [{ label: def.name, cells: maskToCoords(def.previewMask) }];
    }
  }
}

function canonicalCellKey(cells: [number, number][], freeCenter: boolean): string {
  return cells
    .filter(([r, c]) => !(freeCenter && r === 2 && c === 2))
    .map(([r, c]) => `${r},${c}`)
    .sort()
    .join('|');
}

function evaluateCandidateCells(
  matchedCells: boolean[][],
  cells: [number, number][],
  freeCenter: boolean
): { missingCells: [number, number][]; requiredCount: number } {
  const missingCells: [number, number][] = [];
  let requiredCount = 0;

  for (const [r, c] of cells) {
    if (freeCenter && r === 2 && c === 2) continue;
    requiredCount++;
    if (!matchedCells[r]?.[c]) {
      missingCells.push([r, c]);
    }
  }

  return { missingCells, requiredCount };
}

/** Specificity priority so exact sub-patterns beat generic aliases on identical cells */
const PATTERN_SPECIFICITY: Partial<Record<BingoPatternId, number>> = {
  horizontal_line: 3,
  vertical_line: 3,
  diagonal: 3,
  double_horizontal: 3,
  any_line: 1,
  two_lines: 1,
};

export function checkMultiPatternWin(
  matchedCells: boolean[][],
  activePatterns: BingoPatternId[],
  customPattern?: boolean[][],
  freeCenter = true
): MultiPatternWinResult {
  const normalizedPatterns = normalizeActivePatterns(activePatterns);
  const matchedByCellKey = new Map<string, MatchedPatternDetail>();
  const nearMissByCellKey = new Map<string, PatternProgressDetail>();
  const closestPatterns: PatternProgressDetail[] = [];

  for (const patternId of normalizedPatterns) {
    const def = getPatternSafe(patternId);
    const candidates = getCandidatesForPattern(patternId, customPattern);
    let bestIncompleteForPattern: PatternProgressDetail | null = null;

    for (const candidate of candidates) {
      const { missingCells, requiredCount } = evaluateCandidateCells(
        matchedCells,
        candidate.cells,
        freeCenter
      );

      // Guard against empty custom mask falsely triggering instant BINGO
      if (requiredCount === 0) {
        continue;
      }

      const key = canonicalCellKey(candidate.cells, freeCenter);

      if (missingCells.length === 0) {
        const existing = matchedByCellKey.get(key);
        const newSpec = PATTERN_SPECIFICITY[patternId] ?? 2;
        const oldSpec = existing ? (PATTERN_SPECIFICITY[existing.patternId] ?? 2) : -1;
        if (!existing || newSpec > oldSpec) {
          matchedByCellKey.set(key, {
            patternId,
            patternName: def.name,
            patternShortName: def.shortName,
            variantLabel: candidate.label,
            cells: candidate.cells,
          });
        }
      } else {
        const progress: PatternProgressDetail = {
          patternId,
          patternName: def.name,
          patternShortName: def.shortName,
          variantLabel: candidate.label,
          missingCells,
          missingCount: missingCells.length,
        };

        if (missingCells.length === 1) {
          const existingNear = nearMissByCellKey.get(key);
          const newSpec = PATTERN_SPECIFICITY[patternId] ?? 2;
          const oldSpec = existingNear ? (PATTERN_SPECIFICITY[existingNear.patternId] ?? 2) : -1;
          if (!existingNear || newSpec > oldSpec) {
            nearMissByCellKey.set(key, progress);
          }
        }

        if (!bestIncompleteForPattern || missingCells.length < bestIncompleteForPattern.missingCount) {
          bestIncompleteForPattern = progress;
        }
      }
    }

    if (bestIncompleteForPattern) {
      closestPatterns.push(bestIncompleteForPattern);
    }
  }

  const matchedPatterns = Array.from(matchedByCellKey.values());
  const nearMisses = Array.from(nearMissByCellKey.values());
  closestPatterns.sort((a, b) => a.missingCount - b.missingCount);

  const winningCellMask = Array.from({ length: 5 }, () => Array<boolean>(5).fill(false));
  for (const match of matchedPatterns) {
    for (const [r, c] of match.cells) {
      if (r >= 0 && r < 5 && c >= 0 && c < 5) {
        winningCellMask[r][c] = true;
      }
    }
  }

  const isWinner = matchedPatterns.length > 0;
  const bestClosest = closestPatterns[0];

  let primaryDescription = 'Nenhum padrão ativo';
  if (isWinner) {
    primaryDescription =
      matchedPatterns.length === 1
        ? matchedPatterns[0].variantLabel
        : matchedPatterns.map((m) => m.patternShortName).join(' • ');
  } else if (bestClosest) {
    primaryDescription =
      bestClosest.variantLabel || bestClosest.patternName;
  } else if (normalizedPatterns.includes('custom')) {
    primaryDescription = 'Personalizado (nenhuma casa selecionada)';
  }

  return {
    isWinner,
    matchedPatterns,
    nearMisses,
    closestPatterns,
    primaryDescription,
    bestMissingCount: isWinner ? 0 : (bestClosest?.missingCount ?? 0),
    bestMissingCells: isWinner ? [] : (bestClosest?.missingCells ?? []),
    winningCellMask,
  };
}

export function checkPatternWin(
  matchedCells: boolean[][],
  patternId: BingoPatternId,
  customPattern: boolean[][],
  freeCenter = true
): PatternWinResult {
  const result = checkMultiPatternWin(matchedCells, [patternId], customPattern, freeCenter);
  return {
    isWinner: result.isWinner,
    description: result.primaryDescription,
    missingCells: result.bestMissingCells,
  };
}

export interface NaLoucaCheckResult {
  target: number;
  hitsCount: number;
  remainingNeeded: number;
  isWinner: boolean;
  winningCellMask: boolean[][];
  description: string;
}

/**
 * Evaluates a 5x5 Bingo card in "X na Louca" mode: any position across the entire card
 * counts equally (ignoring the free center star when `freeCenter` is true).
 */
export function evaluateNaLoucaCard(
  matchedCells: boolean[][],
  targetCount: number,
  freeCenter = true
): NaLoucaCheckResult {
  const maxCells = freeCenter ? 24 : 25;
  const target = Math.max(
    1,
    Math.min(maxCells, Math.round(Number.isFinite(targetCount) ? targetCount : 5))
  );

  let hitsCount = 0;
  for (let r = 0; r < 5; r += 1) {
    for (let c = 0; c < 5; c += 1) {
      if (freeCenter && r === 2 && c === 2) continue;
      if (matchedCells[r]?.[c]) {
        hitsCount += 1;
      }
    }
  }

  const isWinner = hitsCount >= target;
  const remainingNeeded = Math.max(0, target - hitsCount);
  const winningCellMask = Array.from({ length: 5 }, (_, r) =>
    Array.from({ length: 5 }, (_, c) => {
      if (!isWinner) return false;
      if (freeCenter && r === 2 && c === 2) return false;
      return Boolean(matchedCells[r]?.[c]);
    })
  );

  const description = isWinner
    ? `${target} na Louca (${hitsCount}/${target} números marcados!)`
    : `${hitsCount}/${target} marcados — ${
        remainingNeeded === 1 ? 'falta 1 número' : `faltam ${remainingNeeded} números`
      } em qualquer posição`;

  return {
    target,
    hitsCount,
    remainingNeeded,
    isWinner,
    winningCellMask,
    description,
  };
}
