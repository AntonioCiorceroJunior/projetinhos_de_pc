import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPatternWin } from '../src/utils/patterns.ts';
import { reconstructCard, type VisionToken } from './cardLayout.ts';

const standard = [
  [1, 16, 31, 46, 61],
  [5, 20, 35, 50, 65],
  [7, 22, 0, 52, 67],
  [11, 26, 41, 56, 71],
  [15, 30, 45, 60, 75],
];

function tokensFor(grid: (number | null)[][], x: number, y: number, step: number): VisionToken[] {
  return grid.flatMap((row, r) => row.flatMap((value, c) => value === null ? [] : [{
    text: value === 0 ? 'LIVRE' : String(value),
    x: x + c * step,
    y: y + r * step,
    confidence: 0.98,
  }]));
}

test('reads a small standard card at the edge without using a header or nearby text', () => {
  const tokens = tokensFor(standard, 0.72, 0.61, 0.056);
  tokens.push({ text: '04', x: 0.85, y: 0.31, confidence: 0.99 });
  tokens.push({ text: '86', x: 0.2, y: 0.65, confidence: 0.99 });
  tokens[0].text = 'B-01';
  const { reading } = reconstructCard(tokens, 16 / 9);
  assert.equal(reading.layout, 'bingo75');
  assert.deepEqual(reading.grid, standard);
});

test('preserves token positions on a tilted card with random columns and a numbered center', () => {
  const random = [
    [73, 28, 15, 12, 47],
    [26, 72, 53, 17, 36],
    [54, 21, 49, 66, 32],
    [45, 51, 2, 29, 13],
    [6, 42, 18, 4, 71],
  ];
  const aspect = 1.33;
  const angle = 12 * Math.PI / 180;
  const tokens = tokensFor(random, 0.28, 0.20, 0.082).map(token => ({
    ...token,
    x: token.x * Math.cos(angle) - token.y * Math.sin(angle) / aspect,
    y: token.x * Math.sin(angle) * aspect + token.y * Math.cos(angle),
  }));
  const { reading } = reconstructCard(tokens, aspect);
  assert.equal(reading.layout, 'five-by-five');
  assert.deepEqual(reading.grid, random);
});

test('reports separate cards without mixing their numbers', () => {
  const second = standard.map(row => row.map(value => value === 0 ? 0 : value % 15 === 0 ? value - 1 : value + 1));
  const { reading } = reconstructCard([
    ...tokensFor(standard, 0.08, 0.3, 0.067),
    ...tokensFor(second, 0.58, 0.3, 0.067),
  ]);
  assert.equal(reading.layout, 'multiple-cards');
  assert.deepEqual(reading.grid, []);
});

test('preserves blank cells and numbers above 75 on a 90-ball card', () => {
  const ticket = [
    [2, null, 20, null, 42, 53, null, null, 83],
    [null, 14, null, 32, null, 58, 61, 72, null],
    [7, null, 25, null, 46, null, 65, null, 90],
  ];
  const { reading } = reconstructCard(tokensFor(ticket, 0.12, 0.35, 0.078));
  assert.equal(reading.layout, 'bingo90');
  assert.deepEqual(reading.grid, ticket);
});

test('shows isolated digits as unstructured instead of inventing bingo positions', () => {
  const { reading } = reconstructCard([
    { text: '19', x: 0.18, y: 0.95, confidence: 0.96 },
    { text: '67', x: 0.63, y: 0.14, confidence: 0.91 },
    { text: '#0003', x: 0.54, y: 0.55, confidence: 0.91 },
  ]);
  assert.equal(reading.layout, 'numbers-only');
  assert.deepEqual(reading.grid, [[19, 67]]);
});

test('requires the center number for a full card when it is not free', () => {
  const marked = standard.map(row => row.map(value => value !== 0));
  assert.equal(checkPatternWin(marked, 'full_card', [], false).isWinner, false);
  assert.equal(checkPatternWin(marked, 'full_card', []).isWinner, true);
});

test('never overwrites a real center number on a recognized 5×5 grid', () => {
  const grid = standard.map((row, r) => row.map((value, c) => r === 2 && c === 2 ? 38 : value));
  const { reading } = reconstructCard(tokensFor(grid, 0.25, 0.21, 0.1));
  assert.equal(reading.detectedCount, 25);
  assert.deepEqual(reading.grid, grid);
});
