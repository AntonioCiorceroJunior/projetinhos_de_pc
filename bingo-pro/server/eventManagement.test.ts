import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCsvContent, escapeCsvCell } from '../src/utils/csvExport.ts';
import { computeFinancialSummary, formatBRL } from '../src/utils/financialSummary.ts';
import {
  expireStaleReservations,
  generateComboBatch,
  normalizeEventManagementData,
} from '../src/utils/eventManagement.ts';

test('normalizeEventManagementData sanitizes fields and applies safe defaults', () => {
  const empty = normalizeEventManagementData(null);
  assert.deepEqual(empty.winners, []);
  assert.deepEqual(empty.combos, []);
  assert.deepEqual(empty.expenses, []);
  assert.equal(empty.defaultComboPrice, 20);

  const custom = normalizeEventManagementData({
    winners: [{ winnerName: '  Ana  ', prizeTitle: 'Bike', roundNumber: 2, ballsCount: 41 }],
    combos: [{ comboNumber: 1, status: 'pago', price: 30, buyerName: 'Carlos' }],
    expenses: [{ description: 'Som', category: 'estrutura', amount: 150 }],
    pixKeys: [{ label: 'Chave', key: 'pix@teste.com' }],
    auditLog: [{ type: 'draw', roundNumber: 2, summary: 'Bola B-05' }],
  });

  assert.equal(custom.winners.length, 1);
  assert.equal(custom.winners[0].winnerName, 'Ana');
  assert.equal(custom.combos[0].status, 'pago');
  assert.equal(custom.expenses[0].amount, 150);
  assert.equal(custom.pixKeys[0].key, 'pix@teste.com');
  assert.equal(custom.auditLog[0].summary, 'Bola B-05');
});

test('generateComboBatch preserves existing buyers and expireStaleReservations releases only expired holds', () => {
  const initial = generateComboBatch(3, 3, 25, 1);
  assert.equal(initial.length, 3);
  assert.equal(initial[0].cardsRange, '#0001–#0003');
  assert.equal(initial[1].cardsRange, '#0004–#0006');

  const now = 1_700_000_000_000;
  initial[0].status = 'reservado';
  initial[0].buyerName = 'Expirado';
  initial[0].reservedUntil = now - 5_000;

  initial[1].status = 'reservado';
  initial[1].buyerName = 'Válido';
  initial[1].reservedUntil = now + 60_000;

  initial[2].status = 'pago';
  initial[2].buyerName = 'Pago';
  initial[2].paidAt = now - 10_000;

  const { combos: afterExpire, expiredCount } = expireStaleReservations(initial, now);
  assert.equal(expiredCount, 1);
  assert.equal(afterExpire[0].status, 'disponivel');
  assert.equal(afterExpire[0].reservedUntil, null);
  assert.equal(afterExpire[1].status, 'reservado');
  assert.equal(afterExpire[2].status, 'pago');

  // Resizing batch keeps existing combo #2 and #3 data
  const expanded = generateComboBatch(5, 3, 25, 1, afterExpire);
  assert.equal(expanded.length, 5);
  assert.equal(expanded[1].buyerName, 'Válido');
  assert.equal(expanded[2].status, 'pago');
  assert.equal(expanded[4].cardsRange, '#0013–#0015');
});

test('computeFinancialSummary and formatBRL calculate gross, pending, expenses, and net profit', () => {
  const combos = [
    { id: 'c1', comboNumber: 1, cardsRange: '#0001', status: 'pago' as const, buyerName: 'A', price: 50 },
    { id: 'c2', comboNumber: 2, cardsRange: '#0002', status: 'pago' as const, buyerName: 'B', price: 50 },
    { id: 'c3', comboNumber: 3, cardsRange: '#0003', status: 'reservado' as const, buyerName: 'C', price: 50 },
    { id: 'c4', comboNumber: 4, cardsRange: '#0004', status: 'disponivel' as const, buyerName: '', price: 50 },
  ];
  const expenses = [
    { id: 'e1', description: 'Prêmio', category: 'premios' as const, amount: 40, at: 1 },
  ];

  const summary = computeFinancialSummary(combos, expenses);
  assert.equal(summary.totalCombos, 4);
  assert.equal(summary.paidCount, 2);
  assert.equal(summary.reservedCount, 1);
  assert.equal(summary.availableCount, 1);
  assert.equal(summary.grossRevenue, 100);
  assert.equal(summary.pendingRevenue, 50);
  assert.equal(summary.potentialRevenue, 200);
  assert.equal(summary.totalExpenses, 40);
  assert.equal(summary.netProfit, 60);

  const formatted = formatBRL(1234.5);
  assert.ok(formatted.includes('1.234,50'));
});

test('csvExport escapes delimiters/quotes and prepends UTF-8 BOM', () => {
  assert.equal(escapeCsvCell('a;b'), '"a;b"');
  assert.equal(escapeCsvCell('say "hi"'), '"say ""hi"""');
  const csv = buildCsvContent(['Col1', 'Col2'], [['Texto;1', 'Linha\n2']]);
  assert.ok(csv.startsWith('\uFEFFCol1;Col2\r\n'));
  assert.ok(csv.includes('"Texto;1"'));
});
