import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  DollarSign,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Ticket,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  AuditEventType,
  ComboSaleItem,
  ComboSaleStatus,
  EventManagementData,
  ExpenseCategory,
  WinnerRecord,
} from '../types';
import { computeFinancialSummary, formatBRL } from '../utils/financialSummary';
import {
  exportAuditCSV,
  exportCombosCSV,
  exportEventReportPDF,
} from '../utils/reportExporter';
import { buildSimplePixPayload } from '../utils/stageState';

type ManagementTab = 'winners' | 'combos' | 'finance' | 'audit';

interface EventManagementModalProps {
  open: boolean;
  onClose: () => void;
  eventTitle: string;
  currentRound: number;
  currentPrizeLabel: string;
  currentPatternSummary: string;
  drawnCount: number;
  eventData: EventManagementData;
  winnersWallOpen: boolean;
  onToggleWinnersWall: () => void;
  onRecordWinner: (input: Omit<WinnerRecord, 'id' | 'at'>) => void;
  onRemoveWinner: (id: string) => void;
  onCreateCombosBatch: (count: number, cardsPerCombo: number, price: number) => void;
  onUpdateCombo: (id: string, patch: Partial<ComboSaleItem>) => void;
  onAddExpense: (description: string, category: ExpenseCategory, amount: number) => void;
  onRemoveExpense: (id: string) => void;
  onAddPixKey: (label: string, key: string) => void;
  onRemovePixKey: (id: string) => void;
  onClearAuditLog: () => void;
}

const AUDIT_LABELS: Record<AuditEventType, string> = {
  round_start: 'Rodada',
  draw: 'Sorteio',
  undo: 'Desfazer',
  reset: 'Reinício',
  bingo_confirmed: 'BINGO OK',
  bingo_rejected: 'Sem Bingo',
  pedra_winner: 'Pedra Maior',
  na_louca_rotate: 'Na Louca',
  combo_paid: 'Combo Pago',
};

export const EventManagementModal: React.FC<EventManagementModalProps> = ({
  open,
  onClose,
  eventTitle,
  currentRound,
  currentPrizeLabel,
  currentPatternSummary,
  drawnCount,
  eventData,
  winnersWallOpen,
  onToggleWinnersWall,
  onRecordWinner,
  onRemoveWinner,
  onCreateCombosBatch,
  onUpdateCombo,
  onAddExpense,
  onRemoveExpense,
  onAddPixKey,
  onRemovePixKey,
  onClearAuditLog,
}) => {
  const [tab, setTab] = useState<ManagementTab>('winners');

  // Winners manual add state
  const [winnerName, setWinnerName] = useState('');
  const [winnerCardCode, setWinnerCardCode] = useState('');
  const [winnerPrizeTitle, setWinnerPrizeTitle] = useState('');

  // Combos batch + filter + PIX state
  const [batchCount, setBatchCount] = useState(50);
  const [batchCardsPerCombo, setBatchCardsPerCombo] = useState(eventData.defaultCardsPerCombo || 3);
  const [batchPrice, setBatchPrice] = useState(eventData.defaultComboPrice || 20);
  const [comboFilter, setComboFilter] = useState<'all' | ComboSaleStatus>('all');
  const [comboSearch, setComboSearch] = useState('');
  const [selectedPixId, setSelectedPixId] = useState<string>('');
  const [newPixLabel, setNewPixLabel] = useState('');
  const [newPixKey, setNewPixKey] = useState('');
  const [activePixCombo, setActivePixCombo] = useState<ComboSaleItem | null>(null);
  const [pixQrUrl, setPixQrUrl] = useState('');

  // Expenses state
  const [expDesc, setExpDesc] = useState('');
  const [expCat, setExpCat] = useState<ExpenseCategory>('premios');
  const [expAmount, setExpAmount] = useState('');

  // Audit filter state
  const [auditTypeFilter, setAuditTypeFilter] = useState<'all' | AuditEventType>('all');
  const [auditSearch, setAuditSearch] = useState('');

  const fin = useMemo(
    () => computeFinancialSummary(eventData.combos, eventData.expenses),
    [eventData.combos, eventData.expenses]
  );

  const activePixKey = useMemo(() => {
    const found = eventData.pixKeys.find((p) => p.id === selectedPixId);
    return found ?? eventData.pixKeys[0] ?? null;
  }, [eventData.pixKeys, selectedPixId]);

  useEffect(() => {
    let cancelled = false;
    if (!activePixCombo || !activePixKey) {
      setPixQrUrl('');
      return;
    }
    const payload = buildSimplePixPayload(activePixKey.key, eventTitle || 'BINGO PRO');
    QRCode.toDataURL(payload, { width: 220, margin: 2 })
      .then((url) => {
        if (!cancelled) setPixQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPixQrUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [activePixCombo, activePixKey, eventTitle]);

  const filteredCombos = useMemo(() => {
    const q = comboSearch.trim().toLowerCase();
    return eventData.combos.filter((c) => {
      if (comboFilter !== 'all' && c.status !== comboFilter) return false;
      if (!q) return true;
      return (
        String(c.comboNumber).includes(q) ||
        c.cardsRange.toLowerCase().includes(q) ||
        c.buyerName.toLowerCase().includes(q)
      );
    });
  }, [eventData.combos, comboFilter, comboSearch]);

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return eventData.auditLog.filter((a) => {
      if (auditTypeFilter !== 'all' && a.type !== auditTypeFilter) return false;
      if (!q) return true;
      return (
        a.summary.toLowerCase().includes(q) ||
        (a.details?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [eventData.auditLog, auditTypeFilter, auditSearch]);

  if (!open) return null;

  const handleAddWinner = (e: React.FormEvent) => {
    e.preventDefault();
    if (!winnerName.trim()) return;
    onRecordWinner({
      roundNumber: currentRound,
      prizeIndex: 1,
      prizeTitle: winnerPrizeTitle.trim() || currentPrizeLabel,
      winnerName: winnerName.trim(),
      ...(winnerCardCode.trim() ? { cardCode: winnerCardCode.trim() } : {}),
      patternSummary: currentPatternSummary,
      ballsCount: drawnCount,
    });
    setWinnerName('');
    setWinnerCardCode('');
    setWinnerPrizeTitle('');
  };

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(expAmount.replace(',', '.'));
    if (!expDesc.trim() || Number.isNaN(parsed) || parsed < 0) return;
    onAddExpense(expDesc.trim(), expCat, parsed);
    setExpDesc('');
    setExpAmount('');
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Gestão do Evento"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-shell modal-shell--wide modal-shell--management">
        <header className="modal-header">
          <div className="modal-title-group">
            <ClipboardList size={22} className="modal-title-icon" />
            <div>
              <h2>Gestão Profissional do Evento</h2>
              <span>
                Mural de Ganhadores, Combos & PIX, Financeiro ({formatBRL(fin.netProfit)}) e Caixa Preta
              </span>
            </div>
          </div>

          <button type="button" className="icon-chip" onClick={onClose} aria-label="Fechar gestão">
            <X size={18} />
          </button>
        </header>

        <div className="modal-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'winners'}
            className={`modal-tab-btn ${tab === 'winners' ? 'is-active' : ''}`}
            onClick={() => setTab('winners')}
          >
            <Trophy size={15} />
            <span>🏆 Ganhadores ({eventData.winners.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'combos'}
            className={`modal-tab-btn ${tab === 'combos' ? 'is-active' : ''}`}
            onClick={() => setTab('combos')}
          >
            <Ticket size={15} />
            <span>🎟️ Combos & PIX ({fin.paidCount}/{fin.totalCombos})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'finance'}
            className={`modal-tab-btn ${tab === 'finance' ? 'is-active' : ''}`}
            onClick={() => setTab('finance')}
          >
            <DollarSign size={15} />
            <span>💰 Financeiro & PDF</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'audit'}
            className={`modal-tab-btn ${tab === 'audit' ? 'is-active' : ''}`}
            onClick={() => setTab('audit')}
          >
            <ShieldCheck size={15} />
            <span>🛡️ Auditoria ({eventData.auditLog.length})</span>
          </button>
        </div>

        <div className="modal-body mgmt-scroll">
          {/* TAB 1: WINNERS WALL */}
          {tab === 'winners' && (
            <div className="mgmt-section-stack">
              <div className="mgmt-banner-row">
                <div>
                  <strong>Mural de Ganhadores no Telão (/tv)</strong>
                  <small>Exiba em tela cheia todos os ganhadores da noite entre rodadas.</small>
                </div>
                <button
                  type="button"
                  className={winnersWallOpen ? 'sec-btn sec-btn--danger' : 'primary-gold-btn'}
                  onClick={onToggleWinnersWall}
                >
                  {winnersWallOpen ? <EyeOff size={16} /> : <Eye size={16} />}
                  <span>{winnersWallOpen ? 'Fechar Mural na TV' : 'Exibir Mural na TV'}</span>
                </button>
              </div>

              <form className="mgmt-form-row" onSubmit={handleAddWinner}>
                <input
                  type="text"
                  className="studio-input"
                  maxLength={80}
                  value={winnerName}
                  onChange={(e) => setWinnerName(e.target.value)}
                  placeholder="Nome do ganhador"
                  required
                />
                <input
                  type="text"
                  className="studio-input"
                  maxLength={24}
                  value={winnerCardCode}
                  onChange={(e) => setWinnerCardCode(e.target.value)}
                  placeholder="Cartela (ex.: #0042)"
                />
                <input
                  type="text"
                  className="studio-input"
                  maxLength={80}
                  value={winnerPrizeTitle}
                  onChange={(e) => setWinnerPrizeTitle(e.target.value)}
                  placeholder={`Prêmio (padrão: ${currentPrizeLabel})`}
                />
                <button type="submit" className="primary-gold-btn">
                  <Plus size={15} />
                  <span>Registrar</span>
                </button>
              </form>

              {eventData.winners.length === 0 ? (
                <div className="code-verifier-empty">
                  Nenhum ganhador registrado ainda. Ao confirmar um BINGO ou cadastrar acima, ele aparecerá aqui e no Mural da TV.
                </div>
              ) : (
                <div className="mgmt-list">
                  {eventData.winners.map((w) => (
                    <div key={w.id} className="mgmt-list-row">
                      <div>
                        <strong>
                          🏆 {w.winnerName}
                          {w.cardCode ? ` • Cartela ${w.cardCode}` : ''}
                        </strong>
                        <small>
                          Rodada {w.roundNumber} • {w.prizeTitle}
                          {w.prizeValue ? ` (${w.prizeValue})` : ''} • {w.patternSummary} ({w.ballsCount} bolas)
                        </small>
                      </div>
                      <button
                        type="button"
                        className="icon-chip"
                        onClick={() => onRemoveWinner(w.id)}
                        title="Remover ganhador"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: COMBOS & PIX */}
          {tab === 'combos' && (
            <div className="mgmt-section-stack">
              <div className="mgmt-card-box">
                <div className="mgmt-box-title">Gerar / Atualizar Lote de Combos</div>
                <div className="mgmt-batch-row">
                  <label className="studio-field">
                    <span>Qtd. Combos</span>
                    <input
                      type="number"
                      className="studio-input"
                      min={1}
                      max={500}
                      value={batchCount}
                      onChange={(e) => setBatchCount(Math.max(1, Number(e.target.value) || 1))}
                    />
                  </label>
                  <label className="studio-field">
                    <span>Cartelas / Combo</span>
                    <input
                      type="number"
                      className="studio-input"
                      min={1}
                      max={12}
                      value={batchCardsPerCombo}
                      onChange={(e) => setBatchCardsPerCombo(Math.max(1, Number(e.target.value) || 1))}
                    />
                  </label>
                  <label className="studio-field">
                    <span>Valor Unitário (R$)</span>
                    <input
                      type="number"
                      className="studio-input"
                      min={0}
                      step="1"
                      value={batchPrice}
                      onChange={(e) => setBatchPrice(Math.max(0, Number(e.target.value) || 0))}
                    />
                  </label>
                  <button
                    type="button"
                    className="primary-gold-btn"
                    onClick={() => onCreateCombosBatch(batchCount, batchCardsPerCombo, batchPrice)}
                  >
                    <Plus size={15} />
                    <span>Gerar Combos</span>
                  </button>
                </div>
              </div>

              {/* Saved PIX Keys */}
              <div className="mgmt-card-box">
                <div className="mgmt-box-title">Chaves PIX Salvas</div>
                <div className="mgmt-pix-add-row">
                  <input
                    type="text"
                    className="studio-input"
                    maxLength={48}
                    value={newPixLabel}
                    onChange={(e) => setNewPixLabel(e.target.value)}
                    placeholder="Rótulo (ex.: Banco Inter)"
                  />
                  <input
                    type="text"
                    className="studio-input"
                    maxLength={180}
                    value={newPixKey}
                    onChange={(e) => setNewPixKey(e.target.value)}
                    placeholder="Chave PIX (CPF, celular, e-mail ou aleatória)"
                  />
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => {
                      if (!newPixKey.trim()) return;
                      onAddPixKey(newPixLabel || 'PIX', newPixKey);
                      setNewPixLabel('');
                      setNewPixKey('');
                    }}
                  >
                    <Plus size={14} />
                    <span>Salvar PIX</span>
                  </button>
                </div>

                {eventData.pixKeys.length > 0 && (
                  <div className="sponsors-chips-list" style={{ marginTop: 8 }}>
                    {eventData.pixKeys.map((pk) => {
                      const isSelected = activePixKey?.id === pk.id;
                      return (
                        <div
                          key={pk.id}
                          className={`sponsor-chip-item ${isSelected ? 'is-selected' : ''}`}
                          style={{ cursor: 'pointer' }}
                          onClick={() => setSelectedPixId(pk.id)}
                        >
                          <div>
                            <strong>{pk.label}</strong>
                            <small>{pk.key}</small>
                          </div>
                          <button
                            type="button"
                            className="icon-chip"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemovePixKey(pk.id);
                            }}
                            aria-label={`Remover ${pk.label}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {activePixCombo && activePixKey && pixQrUrl && (
                <div className="mgmt-pix-modal-card">
                  <img src={pixQrUrl} alt="QR Code PIX Combo" />
                  <div style={{ flex: 1 }}>
                    <strong>
                      Cobrança PIX • Combo #{activePixCombo.comboNumber} ({activePixCombo.cardsRange})
                    </strong>
                    <p>
                      Valor: <strong>{formatBRL(activePixCombo.price)}</strong> • Chave:{' '}
                      <code>{activePixKey.key}</code>
                    </p>
                  </div>
                  <button
                    type="button"
                    className="ghost-btn ghost-btn--sm"
                    onClick={() => setActivePixCombo(null)}
                  >
                    Fechar QR
                  </button>
                </div>
              )}

              {/* Combo Filter & List */}
              <div className="mgmt-filter-bar">
                <div className="intermission-timer-chips">
                  {(['all', 'disponivel', 'reservado', 'pago'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`pattern-preset-chip ${comboFilter === st ? 'is-active' : ''}`}
                      onClick={() => setComboFilter(st)}
                    >
                      {st === 'all'
                        ? `Todos (${eventData.combos.length})`
                        : st === 'disponivel'
                          ? `Disponíveis (${fin.availableCount})`
                          : st === 'reservado'
                            ? `Reservados (${fin.reservedCount})`
                            : `Pagos (${fin.paidCount})`}
                    </button>
                  ))}
                </div>

                <div className="code-input-wrap" style={{ minWidth: 210 }}>
                  <Search size={15} />
                  <input
                    type="text"
                    className="studio-input"
                    value={comboSearch}
                    onChange={(e) => setComboSearch(e.target.value)}
                    placeholder="Buscar combo ou comprador..."
                  />
                </div>
              </div>

              <div className="mgmt-combos-list">
                {filteredCombos.slice(0, 120).map((c) => (
                  <div key={c.id} className={`mgmt-combo-row is-${c.status}`}>
                    <div className="mgmt-combo-id">
                      <strong>#{c.comboNumber}</strong>
                      <small>{c.cardsRange}</small>
                    </div>

                    <input
                      type="text"
                      className="studio-input"
                      maxLength={80}
                      value={c.buyerName}
                      onChange={(e) => onUpdateCombo(c.id, { buyerName: e.target.value })}
                      placeholder="Nome do comprador..."
                    />

                    <span className="mgmt-combo-price">{formatBRL(c.price)}</span>

                    <div className="mgmt-combo-actions">
                      {c.status !== 'reservado' && (
                        <button
                          type="button"
                          className="ghost-btn ghost-btn--sm"
                          onClick={() => onUpdateCombo(c.id, { status: 'reservado' })}
                          title="Reservar combo (15 min)"
                        >
                          <Clock size={13} />
                          <span>Reservar</span>
                        </button>
                      )}
                      {c.status !== 'pago' && (
                        <button
                          type="button"
                          className="ghost-btn ghost-btn--sm is-green"
                          onClick={() => onUpdateCombo(c.id, { status: 'pago' })}
                          title="Confirmar pagamento"
                        >
                          <CheckCircle2 size={13} />
                          <span>Pago</span>
                        </button>
                      )}
                      {c.status !== 'disponivel' && (
                        <button
                          type="button"
                          className="ghost-btn ghost-btn--sm"
                          onClick={() => onUpdateCombo(c.id, { status: 'disponivel', buyerName: '' })}
                        >
                          Liberar
                        </button>
                      )}
                      {activePixKey && (
                        <button
                          type="button"
                          className="icon-chip"
                          onClick={() => setActivePixCombo(c)}
                          title="Exibir QR Code PIX"
                        >
                          <QrCode size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: FINANCE & REPORTS */}
          {tab === 'finance' && (
            <div className="mgmt-section-stack">
              <div className="mgmt-kpi-grid">
                <div className="mgmt-kpi-card is-green">
                  <small>Arrecadado (Pagos)</small>
                  <strong>{formatBRL(fin.grossRevenue)}</strong>
                  <span>{fin.paidCount} combo(s)</span>
                </div>
                <div className="mgmt-kpi-card is-amber">
                  <small>A Receber (Reservados)</small>
                  <strong>{formatBRL(fin.pendingRevenue)}</strong>
                  <span>{fin.reservedCount} combo(s)</span>
                </div>
                <div className="mgmt-kpi-card is-red">
                  <small>Despesas Totais</small>
                  <strong>{formatBRL(fin.totalExpenses)}</strong>
                  <span>{eventData.expenses.length} lançamento(s)</span>
                </div>
                <div className="mgmt-kpi-card is-gold">
                  <small>Saldo Líquido</small>
                  <strong>{formatBRL(fin.netProfit)}</strong>
                  <span>Potencial total: {formatBRL(fin.potentialRevenue)}</span>
                </div>
              </div>

              <div className="mgmt-export-bar">
                <button
                  type="button"
                  className="primary-gold-btn"
                  onClick={() => exportEventReportPDF(eventTitle, eventData)}
                >
                  <FileText size={16} />
                  <span>Exportar Relatório Completo (PDF)</span>
                </button>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => exportCombosCSV(eventTitle, eventData.combos)}
                >
                  <FileSpreadsheet size={16} />
                  <span>Combos (CSV)</span>
                </button>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => exportAuditCSV(eventTitle, eventData.auditLog)}
                >
                  <Download size={16} />
                  <span>Auditoria (CSV)</span>
                </button>
              </div>

              <form className="mgmt-form-row" onSubmit={handleAddExpense}>
                <input
                  type="text"
                  className="studio-input"
                  maxLength={100}
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="Descrição da despesa (ex.: Air Fryer, som, impressão)"
                  required
                />
                <select
                  className="studio-input studio-select"
                  value={expCat}
                  onChange={(e) => setExpCat(e.target.value as ExpenseCategory)}
                >
                  <option value="premios">Prêmios</option>
                  <option value="estrutura">Estrutura / Som</option>
                  <option value="divulgacao">Divulgação</option>
                  <option value="outros">Outros</option>
                </select>
                <input
                  type="number"
                  className="studio-input"
                  min={0}
                  step="0.01"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="Valor R$"
                  required
                />
                <button type="submit" className="primary-gold-btn">
                  <Plus size={15} />
                  <span>Lançar Despesa</span>
                </button>
              </form>

              <div className="mgmt-list">
                {eventData.expenses.map((ex) => (
                  <div key={ex.id} className="mgmt-list-row">
                    <div>
                      <strong>{ex.description}</strong>
                      <small>
                        Categoria: {ex.category.toUpperCase()} • {formatBRL(ex.amount)}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="icon-chip"
                      onClick={() => onRemoveExpense(ex.id)}
                      title="Remover despesa"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: AUDIT LOG ("CAIXA PRETA") */}
          {tab === 'audit' && (
            <div className="mgmt-section-stack">
              <div className="mgmt-filter-bar">
                <select
                  className="studio-input studio-select"
                  style={{ width: 190 }}
                  value={auditTypeFilter}
                  onChange={(e) => setAuditTypeFilter(e.target.value as 'all' | AuditEventType)}
                >
                  <option value="all">Todos os eventos</option>
                  {Object.entries(AUDIT_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>

                <div className="code-input-wrap" style={{ flex: '1 1 200px' }}>
                  <Search size={15} />
                  <input
                    type="text"
                    className="studio-input"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Filtrar auditoria..."
                  />
                </div>

                <button
                  type="button"
                  className="ghost-btn ghost-btn--sm"
                  onClick={() => exportAuditCSV(eventTitle, eventData.auditLog)}
                >
                  <Download size={14} />
                  <span>CSV</span>
                </button>

                <button
                  type="button"
                  className="ghost-btn ghost-btn--sm"
                  onClick={onClearAuditLog}
                >
                  <Trash2 size={14} />
                  <span>Limpar</span>
                </button>
              </div>

              <div className="mgmt-list">
                {filteredAudit.slice(0, 200).map((entry) => (
                  <div key={entry.id} className="mgmt-audit-row">
                    <span className="mgmt-audit-time">
                      {new Date(entry.at).toLocaleTimeString('pt-BR')}
                    </span>
                    <span className={`mgmt-audit-tag is-${entry.type}`}>
                      {AUDIT_LABELS[entry.type]}
                    </span>
                    <span className="mgmt-audit-round">R{entry.roundNumber}</span>
                    <div className="mgmt-audit-text">
                      <strong>{entry.summary}</strong>
                      {entry.details && <small>{entry.details}</small>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
