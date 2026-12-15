import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BICHO_ANIMALS,
  createBichoEntries,
  createNamesEntries,
  pickNextNaLoucaPattern,
  pickRandomEligibleIndex,
} from '../src/utils/miniGames.ts';
import { generateBingoCard } from '../src/utils/cardGenerator.ts';
import { createDefaultCustomPattern, evaluateNaLoucaCard } from '../src/utils/patterns.ts';
import { computePorUmaBolaStats } from '../src/utils/porUmaBola.ts';
import {
  DEFAULT_OPENING_MESSAGE,
  formatRoundHeading,
  normalizeCardBatch,
  normalizeGameMode,
  normalizeNaLoucaInterval,
  normalizeNaLoucaTarget,
  formatNaLoucaLabel,
  normalizeOpeningMessage,
  normalizeRoundLabel,
  resolveSmartRoundNumber,
} from '../src/utils/stageState.ts';

test('stageState normalizes game modes, Na Louca interval, and round labels', () => {
  assert.equal(normalizeGameMode('pe_frio'), 'pe_frio');
  assert.equal(normalizeGameMode('na_louca'), 'na_louca');
  assert.equal(normalizeGameMode('unknown'), 'normal');

  assert.equal(normalizeNaLoucaInterval(0), 0);
  assert.equal(normalizeNaLoucaInterval(5), 5);
  assert.equal(normalizeNaLoucaInterval(99), 20);
  assert.equal(normalizeNaLoucaInterval('abc'), 5);

  assert.equal(normalizeRoundLabel('  Rodada Especial  '), 'Rodada Especial');
  assert.equal(normalizeOpeningMessage(''), DEFAULT_OPENING_MESSAGE);

  assert.equal(formatRoundHeading(1), '1ª Rodada');
  assert.equal(formatRoundHeading(2, 'Relâmpago', false), '2ª Rodada — Relâmpago');
  assert.equal(formatRoundHeading(3, 'Beneficente', true), '3ª Rodada Extra — Beneficente');

  // Smart round numbering: new day with no active game resets to 1; same day keeps progression; active game always preserved
  assert.equal(
    resolveSmartRoundNumber({
      savedRoundNumber: 4,
      savedSessionDate: '2026-12-13',
      todayKey: '2026-12-14',
      drawnCount: 0,
      roundConfigured: false,
    }),
    1
  );
  assert.equal(
    resolveSmartRoundNumber({
      savedRoundNumber: 2,
      savedSessionDate: undefined,
      todayKey: '2026-12-14',
      drawnCount: 0,
      roundConfigured: false,
    }),
    1
  );
  assert.equal(
    resolveSmartRoundNumber({
      savedRoundNumber: 3,
      savedSessionDate: '2026-12-14',
      todayKey: '2026-12-14',
      drawnCount: 0,
      roundConfigured: false,
    }),
    3
  );
  assert.equal(
    resolveSmartRoundNumber({
      savedRoundNumber: 2,
      savedSessionDate: '2026-12-13',
      todayKey: '2026-12-14',
      drawnCount: 5,
      roundConfigured: true,
    }),
    2
  );
});

test('miniGames helpers generate unique Bichos, preserve buyers, and pick valid winners', () => {
  assert.equal(BICHO_ANIMALS.length, 50);

  const initial = createBichoEntries(10);
  assert.equal(initial.length, 10);
  initial[2].buyer = 'Maria';

  const expanded = createBichoEntries(25, initial);
  assert.equal(expanded.length, 25);
  assert.equal(expanded[2].buyer, 'Maria');

  const names = createNamesEntries(['  João ', 'Ana', '']);
  assert.equal(names.length, 2);
  assert.equal(names[0].label, 'João');

  // Eliminated items should never be picked
  names[0].eliminated = true;
  assert.equal(pickRandomEligibleIndex(names, () => 0), 1);

  names[1].eliminated = true;
  assert.equal(pickRandomEligibleIndex(names), null);

  const nextPattern = pickNextNaLoucaPattern('letter_x', () => 0.4);
  assert.notEqual(nextPattern, 'letter_x');
});

test('computePorUmaBolaStats Pe Frio tracks zero-hit survivors and last-eliminated ties', () => {
  const custom = createDefaultCustomPattern();
  const batch = normalizeCardBatch({
    enabled: true,
    seed: 'PE-FRIO-26',
    startId: 1,
    count: 2,
    cardsPerCombo: 1,
  });

  const c1 = generateBingoCard(1, 'PE-FRIO-26');
  const c2 = generateBingoCard(2, 'PE-FRIO-26');

  // Find a number exclusive to c1 so c2 stays survivor (0 hits)
  const c2Set = new Set(c2.grid.flat().filter((n) => n > 0));
  const c1Set = new Set(c1.grid.flat().filter((n) => n > 0));
  const onlyC1 = Array.from(c1Set).find((n) => !c2Set.has(n));
  assert.ok(onlyC1);

  const singleWinner = computePorUmaBolaStats(batch, [onlyC1], ['full_card'], custom, 'pe_frio');
  assert.equal(singleWinner.peFrio?.survivorsCount, 1);
  assert.equal(singleWinner.peFrio?.winnerStatus, 'single_survivor');
  assert.equal(singleWinner.peFrio?.winners[0].cardId, 2);
  assert.equal(singleWinner.winnersCount, 1);

  // Now hit c2 on the next ball -> survivorsCount = 0 and c2 was just eliminated on last ball
  const onlyC2 = Array.from(c2Set).find((n) => !c1Set.has(n));
  assert.ok(onlyC2);
  const lastElim = computePorUmaBolaStats(batch, [onlyC1, onlyC2], ['full_card'], custom, 'pe_frio');
  assert.equal(lastElim.peFrio?.survivorsCount, 0);
  assert.equal(lastElim.peFrio?.winnerStatus, 'tie_last_eliminated');
  assert.equal(lastElim.peFrio?.winners[0].cardId, 2);
});

test('Na Louca N-numbers mode normalizes presets/custom targets, ignores free center, and computes thermometer', () => {
  assert.equal(normalizeNaLoucaTarget(undefined), 5);
  assert.equal(normalizeNaLoucaTarget('foo'), 5);
  assert.equal(normalizeNaLoucaTarget(0), 1);
  assert.equal(normalizeNaLoucaTarget(3), 3);
  assert.equal(normalizeNaLoucaTarget(10), 10);
  assert.equal(normalizeNaLoucaTarget(7), 7);
  assert.equal(normalizeNaLoucaTarget(99), 24);
  assert.equal(formatNaLoucaLabel(5), '5 na Louca');
  assert.equal(formatNaLoucaLabel(7), '7 na Louca');

  // Matched matrix with free center [2][2] = true and 4 real hits across scattered positions
  const matched = Array.from({ length: 5 }, (_, r) =>
    Array.from({ length: 5 }, (_, c) => r === 2 && c === 2)
  );
  matched[0][0] = true;
  matched[1][4] = true;
  matched[3][1] = true;
  matched[4][3] = true;

  // 4 hits is one away from 5 na Louca, but already wins 3 na Louca
  const res5Pending = evaluateNaLoucaCard(matched, 5, true);
  assert.equal(res5Pending.hitsCount, 4);
  assert.equal(res5Pending.remainingNeeded, 1);
  assert.equal(res5Pending.isWinner, false);

  const res3Win = evaluateNaLoucaCard(matched, 3, true);
  assert.equal(res3Win.hitsCount, 4);
  assert.equal(res3Win.isWinner, true);
  assert.equal(res3Win.winningCellMask[2][2], false);
  assert.equal(res3Win.winningCellMask[0][0], true);

  // Add 5th real hit -> wins 5 na Louca, still 2 away from 7 na Louca
  matched[2][0] = true;
  const res5Win = evaluateNaLoucaCard(matched, 5, true);
  assert.equal(res5Win.isWinner, true);
  assert.equal(res5Win.hitsCount, 5);

  const res7Custom = evaluateNaLoucaCard(matched, 7, true);
  assert.equal(res7Custom.isWinner, false);
  assert.equal(res7Custom.remainingNeeded, 2);

  // Thermometer in na_louca mode
  const custom = createDefaultCustomPattern();
  const batch = normalizeCardBatch({
    enabled: true,
    seed: 'NALOUCA-26',
    startId: 1,
    count: 1,
    cardsPerCombo: 1,
  });
  const card = generateBingoCard(1, 'NALOUCA-26');
  const cardNums = card.grid.flat().filter((n) => n > 0);

  const oneAway = computePorUmaBolaStats(batch, cardNums.slice(0, 4), ['full_card'], custom, 'na_louca', 5);
  assert.equal(oneAway.winnersCount, 0);
  assert.equal(oneAway.oneAwayCount, 1);
  assert.match(oneAway.suspensePhrase, /5 NA LOUCA/);

  const winner = computePorUmaBolaStats(batch, cardNums.slice(0, 5), ['full_card'], custom, 'na_louca', 5);
  assert.equal(winner.winnersCount, 1);
  assert.equal(winner.oneAwayCount, 0);
});
