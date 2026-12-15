import { ComboSaleItem, ExpenseItem } from '../types';

export interface FinancialSummary {
  totalCombos: number;
  paidCount: number;
  reservedCount: number;
  availableCount: number;
  grossRevenue: number;
  pendingRevenue: number;
  potentialRevenue: number;
  totalExpenses: number;
  netProfit: number;
}

export function computeFinancialSummary(
  combos: readonly ComboSaleItem[],
  expenses: readonly ExpenseItem[]
): FinancialSummary {
  let totalCombos = 0;
  let paidCount = 0;
  let reservedCount = 0;
  let availableCount = 0;
  let grossRevenue = 0;
  let pendingRevenue = 0;
  let potentialRevenue = 0;
  let totalExpenses = 0;

  for (const combo of combos) {
    totalCombos++;
    if (combo.status === 'pago') {
      paidCount++;
      grossRevenue += Number.isFinite(combo.price) && combo.price > 0 ? combo.price : 0;
    } else if (combo.status === 'reservado') {
      reservedCount++;
      pendingRevenue += Number.isFinite(combo.price) && combo.price > 0 ? combo.price : 0;
    } else if (combo.status === 'disponivel') {
      availableCount++;
    }
    potentialRevenue += Number.isFinite(combo.price) && combo.price > 0 ? combo.price : 0;
  }

  for (const expense of expenses) {
    totalExpenses += Number.isFinite(expense.amount) && expense.amount > 0 ? expense.amount : 0;
  }

  const netProfit = grossRevenue - totalExpenses;

  return {
    totalCombos,
    paidCount,
    reservedCount,
    availableCount,
    grossRevenue,
    pendingRevenue,
    potentialRevenue,
    totalExpenses,
    netProfit,
  };
}

export function formatBRL(value: number): string {
  const safeValue = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(safeValue);
}
