import { jsPDF } from 'jspdf';
import type {
  AuditLogEntry,
  ComboSaleItem,
  EventManagementData,
} from '../types';
import { buildCsvContent, downloadCsvFile } from './csvExport';
import { computeFinancialSummary, formatBRL } from './financialSummary';

function formatDateTimePT(ms: number): string {
  try {
    return new Date(ms).toLocaleString('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'medium',
    });
  } catch {
    return String(ms);
  }
}

function formatTimePT(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

function sanitizeFilenameSlug(input: string): string {
  const clean = (input || 'bingo')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return clean || 'bingo';
}

export function exportCombosCSV(eventTitle: string, combos: readonly ComboSaleItem[]): void {
  const headers = [
    'Combo',
    'Cartelas',
    'Status',
    'Comprador',
    'Telefone',
    'Valor (BRL)',
    'Pago em',
  ];
  const rows = combos.map((c) => [
    `#${c.comboNumber}`,
    c.cardsRange,
    c.status.toUpperCase(),
    c.buyerName || '',
    c.buyerPhone || '',
    c.price.toFixed(2).replace('.', ','),
    c.paidAt ? formatDateTimePT(c.paidAt) : '',
  ]);
  const csv = buildCsvContent(headers, rows);
  downloadCsvFile(`combos-${sanitizeFilenameSlug(eventTitle)}.csv`, csv);
}

export function exportAuditCSV(eventTitle: string, auditLog: readonly AuditLogEntry[]): void {
  const headers = ['Data/Hora', 'Rodada', 'Tipo', 'Resumo', 'Detalhes'];
  const rows = auditLog.map((a) => [
    formatDateTimePT(a.at),
    `R${a.roundNumber}`,
    a.type,
    a.summary,
    a.details || '',
  ]);
  const csv = buildCsvContent(headers, rows);
  downloadCsvFile(`auditoria-${sanitizeFilenameSlug(eventTitle)}.csv`, csv);
}

export function exportEventReportPDF(eventTitle: string, data: EventManagementData): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 16) {
      doc.addPage();
      y = 16;
    }
  };

  const drawSectionTitle = (title: string) => {
    ensureSpace(12);
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(marginX, y, contentW, 7.5, 1.5, 1.5, 'F');
    doc.setTextColor(253, 230, 138);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(title, marginX + 3.5, y + 5.1);
    y += 11;
    doc.setTextColor(15, 23, 42);
  };

  // Header Banner
  doc.setFillColor(10, 42, 28);
  doc.roundedRect(marginX, y, contentW, 20, 2.5, 2.5, 'F');
  doc.setTextColor(253, 230, 138);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(`RELATÓRIO OFICIAL — ${(eventTitle || 'BINGO PRO').toUpperCase()}`, marginX + 5, y + 8.5);
  doc.setTextColor(226, 232, 240);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text(`Emitido em: ${formatDateTimePT(Date.now())}`, marginX + 5, y + 15);
  y += 26;

  // 1. Financial Summary
  const fin = computeFinancialSummary(data.combos, data.expenses);
  drawSectionTitle('1. Resumo Financeiro & Combos');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const finLines = [
    `Combos: ${fin.totalCombos} total  |  Pagos: ${fin.paidCount}  |  Reservados: ${fin.reservedCount}  |  Disponíveis: ${fin.availableCount}`,
    `Receita Confirmada (Pagos): ${formatBRL(fin.grossRevenue)}    |    A Receber (Reservados): ${formatBRL(fin.pendingRevenue)}`,
    `Despesas Totais (${data.expenses.length} lançamentos): ${formatBRL(fin.totalExpenses)}`,
    `SALDO LÍQUIDO DO EVENTO: ${formatBRL(fin.netProfit)}`,
  ];
  for (let i = 0; i < finLines.length; i += 1) {
    ensureSpace(6);
    doc.setFont('helvetica', i === finLines.length - 1 ? 'bold' : 'normal');
    doc.text(finLines[i], marginX + 2, y);
    y += 5.5;
  }
  y += 4;

  // 2. Winners Wall
  drawSectionTitle(`2. Mural de Ganhadores da Noite (${data.winners.length})`);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  if (data.winners.length === 0) {
    ensureSpace(6);
    doc.text('Nenhum ganhador registrado até o momento.', marginX + 2, y);
    y += 6;
  } else {
    for (const w of data.winners) {
      ensureSpace(6.5);
      const line = `R${w.roundNumber} • ${w.prizeTitle}${w.prizeValue ? ` (${w.prizeValue})` : ''} — ${w.winnerName}${w.cardCode ? ` [${w.cardCode}]` : ''} • ${w.patternSummary} (${w.ballsCount} bolas)`;
      doc.text(line.slice(0, 108), marginX + 2, y);
      y += 5.2;
    }
  }
  y += 4;

  // 3. Expenses
  drawSectionTitle(`3. Despesas Registradas (${data.expenses.length})`);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  if (data.expenses.length === 0) {
    ensureSpace(6);
    doc.text('Nenhuma despesa cadastrada.', marginX + 2, y);
    y += 6;
  } else {
    for (const e of data.expenses) {
      ensureSpace(6);
      const line = `[${e.category.toUpperCase()}] ${e.description} — ${formatBRL(e.amount)}`;
      doc.text(line.slice(0, 105), marginX + 2, y);
      y += 5.0;
    }
  }
  y += 4;

  // 4. Sold / Reserved Combos
  const soldOrReserved = data.combos.filter((c) => c.status !== 'disponivel');
  drawSectionTitle(`4. Combos Vendidos e Reservados (${soldOrReserved.length})`);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  if (soldOrReserved.length === 0) {
    ensureSpace(6);
    doc.text('Nenhum combo vendido ou reservado registrado.', marginX + 2, y);
    y += 6;
  } else {
    for (const c of soldOrReserved.slice(0, 120)) {
      ensureSpace(5.5);
      const line = `Combo #${c.comboNumber} (${c.cardsRange}) • ${c.status.toUpperCase()} • ${c.buyerName || 'Sem nome'} • ${formatBRL(c.price)}`;
      doc.text(line.slice(0, 108), marginX + 2, y);
      y += 4.8;
    }
  }
  y += 4;

  // 5. Audit Log ("Caixa Preta")
  const recentAudit = data.auditLog.slice(0, 80);
  drawSectionTitle(`5. Caixa Preta — Auditoria (últimos ${recentAudit.length} registros)`);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  if (recentAudit.length === 0) {
    ensureSpace(6);
    doc.text('Nenhum evento de auditoria registrado.', marginX + 2, y);
  } else {
    for (const a of recentAudit) {
      ensureSpace(5);
      const line = `${formatTimePT(a.at)} | R${a.roundNumber} | ${a.summary}${a.details ? ` (${a.details})` : ''}`;
      doc.text(line.slice(0, 112), marginX + 2, y);
      y += 4.5;
    }
  }

  const filename = `relatorio-${sanitizeFilenameSlug(eventTitle)}.pdf`;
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
