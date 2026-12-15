import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_PATTERN_IDS,
  BINGO_PATTERNS,
  BUILTIN_PATTERN_IDS,
  PATTERN_MAP,
  checkMultiPatternWin,
  checkPatternWin,
  formatActivePatternsSpoken,
  formatActivePatternsSummary,
  normalizeActivePatterns,
} from '../src/utils/patterns.ts';
import type { BingoPatternId } from '../src/types.ts';

function emptyGrid(centerFree = true): boolean[][] {
  const g = Array.from({ length: 5 }, () => Array<boolean>(5).fill(false));
  if (centerFree) g[2][2] = true;
  return g;
}

function setCoords(grid: boolean[][], coords: [number, number][]): boolean[][] {
  for (const [r, c] of coords) {
    grid[r][c] = true;
  }
  return grid;
}

test('catalog contains all 28 patterns and 27 built-in patterns', () => {
  assert.equal(BINGO_PATTERNS.length, 28);
  assert.equal(ALL_PATTERN_IDS.length, 28);
  assert.equal(BUILTIN_PATTERN_IDS.length, 27);
  assert.ok(!BUILTIN_PATTERN_IDS.includes('custom'));
  for (const id of ALL_PATTERN_IDS) {
    assert.ok(PATTERN_MAP[id], `Missing PATTERN_MAP entry for ${id}`);
  }
});

test('normalizeActivePatterns migrates legacy pattern_id and deduplicates', () => {
  assert.deepEqual(normalizeActivePatterns(undefined, 'letter_x'), ['letter_x']);
  assert.deepEqual(normalizeActivePatterns(['invalid', 'cross', 'cross', 'frame'], 'full_card'), [
    'cross',
    'frame',
  ]);
  assert.deepEqual(normalizeActivePatterns([], 'unknown'), ['full_card']);
});

test('empty custom pattern never falsely triggers BINGO', () => {
  const emptyCustom = emptyGrid(true);
  const card = emptyGrid(true);
  const single = checkPatternWin(card, 'custom', emptyCustom, true);
  assert.equal(single.isWinner, false);

  const multi = checkMultiPatternWin(card, ['custom'], emptyCustom, true);
  assert.equal(multi.isWinner, false);
});

test('checkMultiPatternWin detects multiple active patterns and builds winningCellMask', () => {
  const card = emptyGrid(true);
  // Complete Letter X (also satisfies four_corners + diagonal + any_line + two_lines)
  setCoords(card, [
    [0, 0], [1, 1], [3, 3], [4, 4],
    [0, 4], [1, 3], [3, 1], [4, 0],
  ]);

  const result = checkMultiPatternWin(
    card,
    ['four_corners', 'letter_x', 'full_card'],
    undefined,
    true
  );

  assert.equal(result.isWinner, true);
  const ids = result.matchedPatterns.map((m) => m.patternId);
  assert.ok(ids.includes('four_corners'));
  assert.ok(ids.includes('letter_x'));
  assert.ok(!ids.includes('full_card'));
  assert.equal(result.winningCellMask[0][0], true);
  assert.equal(result.winningCellMask[0][1], false);
});

test('all 27 built-in patterns run together and deduplicate any_line vs horizontal_line', () => {
  const card = emptyGrid(true);
  // Complete Row 0
  setCoords(card, [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]]);

  const result = checkMultiPatternWin(card, BUILTIN_PATTERN_IDS, undefined, true);
  assert.equal(result.isWinner, true);
  assert.equal(result.matchedPatterns.length, 1);
  assert.equal(result.matchedPatterns[0].patternId, 'horizontal_line');
  assert.equal(result.matchedPatterns[0].variantLabel, 'Linha Horizontal 1');
});

test('new shapes and letters evaluate accurately', () => {
  const patternExpectations: Array<[BingoPatternId, [number, number][]]> = [
    ['inner_corners', [[1, 1], [1, 3], [3, 1], [3, 3]]],
    ['railroad', [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 4], [1, 4], [2, 4], [3, 4], [4, 4]]],
    ['two_lines', [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [4, 0], [4, 1], [4, 2], [4, 3], [4, 4]]],
    ['double_horizontal', [[1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [3, 0], [3, 1], [3, 2], [3, 3], [3, 4]]],
    ['postage_stamp', [[3, 3], [3, 4], [4, 3], [4, 4]]],
    ['small_frame', [[1, 1], [1, 2], [1, 3], [2, 1], [2, 3], [3, 1], [3, 2], [3, 3]]],
    ['diamond', [[0, 2], [1, 1], [1, 3], [2, 0], [2, 4], [3, 1], [3, 3], [4, 2]]],
    ['pyramid', [[3, 1], [3, 2], [3, 3], [4, 0], [4, 1], [4, 2], [4, 3], [4, 4]]],
    ['hourglass', [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [1, 1], [1, 3], [3, 1], [3, 3], [4, 0], [4, 1], [4, 2], [4, 3], [4, 4]]],
    ['letter_t', [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [3, 2], [4, 2]]],
    ['letter_h', [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [2, 1], [2, 3], [0, 4], [1, 4], [2, 4], [3, 4], [4, 4]]],
    ['letter_u', [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [4, 1], [4, 2], [4, 3], [0, 4], [1, 4], [2, 4], [3, 4], [4, 4]]],
    ['letter_c', [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [1, 0], [2, 0], [3, 0], [4, 0], [4, 1], [4, 2], [4, 3], [4, 4]]],
    ['letter_n', [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [1, 1], [3, 3], [0, 4], [1, 4], [2, 4], [3, 4], [4, 4]]],
    ['letter_z', [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [1, 3], [3, 1], [4, 0], [4, 1], [4, 2], [4, 3], [4, 4]]],
    ['letter_m', [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [1, 1], [1, 3], [0, 4], [1, 4], [2, 4], [3, 4], [4, 4]]],
    ['letter_s', [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [1, 0], [2, 0], [2, 1], [2, 3], [2, 4], [3, 4], [4, 0], [4, 1], [4, 2], [4, 3], [4, 4]]],
  ];

  for (const [id, coords] of patternExpectations) {
    const card = emptyGrid(true);
    setCoords(card, coords);
    const res = checkMultiPatternWin(card, [id], undefined, true);
    assert.equal(res.isWinner, true, `Expected pattern ${id} to win`);
  }
});

test('nearMisses reports 1-away cells and freeCenter=false checks center [2][2]', () => {
  const card = emptyGrid(false);
  setCoords(card, [[0, 0], [0, 4], [4, 0]]);
  const near = checkMultiPatternWin(card, ['four_corners', 'cross'], undefined, true);
  assert.equal(near.isWinner, false);
  assert.equal(near.nearMisses.length, 1);
  assert.equal(near.nearMisses[0].patternId, 'four_corners');
  assert.deepEqual(near.nearMisses[0].missingCells, [[4, 4]]);

  // Without free center, cross missing [2][2] is 1 away instead of won
  const crossCard = emptyGrid(false);
  setCoords(crossCard, [[0, 2], [1, 2], [3, 2], [4, 2], [2, 0], [2, 1], [2, 3], [2, 4]]);
  const noFree = checkMultiPatternWin(crossCard, ['cross'], undefined, false);
  assert.equal(noFree.isWinner, false);
  assert.deepEqual(noFree.bestMissingCells, [[2, 2]]);
});

test('summary and spoken formatters handle single, multiple, and all patterns', () => {
  assert.equal(formatActivePatternsSummary(['full_card']), 'Cartela Cheia');
  assert.equal(formatActivePatternsSummary(['any_line', 'four_corners']), 'Quina (Qualquer) + 4 Cantos');
  assert.equal(formatActivePatternsSummary(BUILTIN_PATTERN_IDS), 'Todos os Padrões (27)');
  assert.equal(formatActivePatternsSpoken(BUILTIN_PATTERN_IDS), 'todos os padrões');
});
