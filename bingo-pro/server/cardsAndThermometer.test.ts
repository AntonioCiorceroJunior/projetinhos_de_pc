import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeCardQrPayload,
  generateBingoCard,
  parseCardQrPayload,
} from '../src/utils/cardGenerator.ts';
import { createDefaultCustomPattern } from '../src/utils/patterns.ts';
import { computePorUmaBolaStats } from '../src/utils/porUmaBola.ts';
import { normalizeCardBatch } from '../src/utils/stageState.ts';
import { BINGO_LETTERS, COLUMN_RANGES } from '../src/types.ts';

test('normalizeCardBatch clamps fields up to 1000, supports 9up and cut guides, and applies seed fallback', () => {
  const def = normalizeCardBatch(undefined, 'evento-x');
  assert.equal(def.enabled, false);
  assert.equal(def.seed, 'EVENTO-X');
  assert.equal(def.startId, 1);
  assert.equal(def.count, 60);
  assert.equal(def.layout, '4up');
  assert.equal(def.cardsPerCombo, 1);
  assert.equal(def.showThermometerOnTV, true);
  assert.equal(def.showCutGuides, true);

  const custom = normalizeCardBatch({
    enabled: true,
    seed: '  natal-26 ',
    startId: 100,
    count: 9999,
    layout: '9up',
    cardsPerCombo: 25,
    showThermometerOnTV: false,
    showCutGuides: false,
  });
  assert.equal(custom.enabled, true);
  assert.equal(custom.seed, 'NATAL-26');
  assert.equal(custom.startId, 100);
  assert.equal(custom.count, 1000);
  assert.equal(custom.layout, '9up');
  assert.equal(custom.cardsPerCombo, 12);
  assert.equal(custom.showThermometerOnTV, false);
  assert.equal(custom.showCutGuides, false);

  // Thermometer scales smoothly with 1000 cards
  const largeBatchStats = computePorUmaBolaStats(custom, [1, 16, 31, 46, 61], ['full_card'], createDefaultCustomPattern());
  assert.equal(largeBatchStats.totalCards, 1000);
});

test('encodeCardQrPayload and parseCardQrPayload validate checksums and numeric IDs', () => {
  const payload = encodeCardQrPayload(42, 'festa-01');
  assert.match(payload, /^BPRO1:FESTA-01:42:[0-9A-F]{4}$/);

  const parsed = parseCardQrPayload(payload);
  assert.ok(parsed);
  assert.equal(parsed.id, 42);
  assert.equal(parsed.seed, 'FESTA-01');
  assert.equal(parsed.validChecksum, true);
  assert.equal(parsed.isQr, true);

  // Tampered checksum should still parse ID/seed but flag validChecksum=false
  const tampered = `${payload.slice(0, -4)}0000` === payload
    ? `${payload.slice(0, -4)}FFFF`
    : `${payload.slice(0, -4)}0000`;
  const badParsed = parseCardQrPayload(tampered);
  assert.ok(badParsed);
  assert.equal(badParsed.validChecksum, false);

  // Simple numeric references
  const hashNum = parseCardQrPayload('#0019');
  assert.deepEqual(hashNum, { id: 19, seed: null, validChecksum: true, isQr: false });

  assert.equal(parseCardQrPayload('not-a-card'), null);
});

test('generateBingoCard is deterministic and respects 5x5 B-I-N-G-O column rules', () => {
  const cardA = generateBingoCard(7, 'serie-a');
  const cardB = generateBingoCard(7, 'SERIE-A');
  assert.deepEqual(cardA.grid, cardB.grid);
  assert.equal(cardA.grid[2][2], 0);

  for (let c = 0; c < 5; c += 1) {
    const [min, max] = COLUMN_RANGES[BINGO_LETTERS[c]];
    const colNums = cardA.grid.map((row) => row[c]);
    const nonZero = c === 2 ? colNums.filter((_, r) => r !== 2) : colNums;
    assert.equal(new Set(nonZero).size, nonZero.length);
    for (const num of nonZero) {
      assert.ok(num >= min && num <= max);
    }
    for (let i = 1; i < colNums.length; i += 1) {
      if (!(c === 2 && (i === 2 || i - 1 === 2))) {
        assert.ok(colNums[i] > colNums[i - 1]);
      }
    }
  }
});

test('computePorUmaBolaStats counts one-away cards, winners, combos, and hot numbers accurately', () => {
  const custom = createDefaultCustomPattern();
  const batch = normalizeCardBatch({
    enabled: true,
    seed: 'TEST-THERM',
    startId: 1,
    count: 1,
    cardsPerCombo: 3,
  });

  // Disabled returns empty stats
  const disabledStats = computePorUmaBolaStats({ ...batch, enabled: false }, [1, 2, 3], ['four_corners'], custom);
  assert.equal(disabledStats.totalCards, 0);
  assert.equal(disabledStats.oneAwayCount, 0);

  // Card #1 corners: [0][0], [0][4], [4][0], [4][4]
  const card1 = generateBingoCard(1, 'TEST-THERM');
  const corners = [card1.grid[0][0], card1.grid[0][4], card1.grid[4][0], card1.grid[4][4]];

  // Draw 3 of 4 corners -> card #1 should be "por uma bola" waiting on corners[3]
  const oneAwayStats = computePorUmaBolaStats(batch, corners.slice(0, 3), ['four_corners'], custom);
  assert.equal(oneAwayStats.totalCards, 1);
  assert.equal(oneAwayStats.winnersCount, 0);
  assert.equal(oneAwayStats.oneAwayCount, 1);
  assert.equal(oneAwayStats.oneAwayCards[0].cardId, 1);
  assert.equal(oneAwayStats.oneAwayCards[0].comboNumber, 1);
  assert.deepEqual(oneAwayStats.oneAwayCards[0].missingNumbers, [corners[3]]);
  assert.deepEqual(oneAwayStats.hotNumbers[0], { number: corners[3], cardsWaiting: 1 });
  assert.ok(oneAwayStats.suspensePhrase.includes('POR UMA BOLA'));

  // Draw all 4 corners -> card #1 should be winner
  const winStats = computePorUmaBolaStats(batch, corners, ['four_corners'], custom);
  assert.equal(winStats.winnersCount, 1);
  assert.equal(winStats.oneAwayCount, 0);
  assert.equal(winStats.winnerCards[0].cardId, 1);
  assert.ok(winStats.suspensePhrase.length > 0);
});
