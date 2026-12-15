import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  Ban,
  CheckCircle2,
  Dices,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { MiniGameState, MiniGameTab } from '../types';

interface MiniGamesOverlayProps {
  miniGame: MiniGameState;
  tvMode?: boolean;
  onClose: () => void;
  onChangeTab: (tab: MiniGameTab) => void;
  onChangeTitle: (title: string) => void;
  onGenerateEntries: (countOrNames: number | string[]) => void;
  onUpdateBuyer: (id: string, buyer: string) => void;
  onToggleEliminated: (id: string) => void;
  onClearHistory: () => void;
  onStartSpin: () => void;
}

const BICHO_COUNTS = [10, 25, 50];
const NAMES_COUNTS = [15, 25, 40];

export const MiniGamesOverlay: React.FC<MiniGamesOverlayProps> = ({
  miniGame,
  tvMode = false,
  onClose,
  onChangeTab,
  onChangeTitle,
  onGenerateEntries,
  onUpdateBuyer,
  onToggleEliminated,
  onClearHistory,
  onStartSpin,
}) => {
  const [customNamesText, setCustomNamesText] = useState('');
  const [showCustomList, setShowCustomList] = useState(false);

  useEffect(() => {
    if (!miniGame.active || miniGame.winnerIndex === null || miniGame.drawing) return;
    try {
      confetti({
        particleCount: tvMode ? 95 : 55,
        spread: 75,
        origin: { y: 0.6 },
      });
    } catch {}
  }, [miniGame.active, miniGame.winnerIndex, miniGame.drawing, tvMode]);

  if (!miniGame.active) return null;

  const winnerEntry =
    miniGame.winnerIndex !== null ? miniGame.entries[miniGame.winnerIndex] ?? null : null;
  const eligibleCount = miniGame.entries.filter((e) => !e.eliminated).length;

  const handleLoadCustomNames = () => {
    const lines = customNamesText
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length < 2) return;
    onGenerateEntries(lines);
    setShowCustomList(false);
  };

  if (tvMode) {
    return (
      <div
        className="fullscreen-overlay minigame-tv-overlay"
        role="dialog"
        aria-modal="true"
        aria-label={miniGame.title || 'Mini-Game do Intervalo'}
      >
        <div className="minigame-tv-shell">
          <header className="minigame-tv-header">
            <span className="intermission-pill">
              <Sparkles size={14} />
              <span>{miniGame.tab === 'bicho' ? 'JOGO DO BICHO' : 'RIFA DOS NOMES'}</span>
            </span>
            <h2>{miniGame.title || 'Sorteio Especial do Intervalo'}</h2>
          </header>

          {winnerEntry && !miniGame.drawing && (
            <div className="minigame-tv-winner-banner">
              <Trophy size={34} />
              <div>
                <small>SORTEADO!</small>
                <strong>
                  {winnerEntry.emoji ? `${winnerEntry.emoji} ` : ''}
                  {winnerEntry.label}
                </strong>
                {winnerEntry.buyer.trim() && (
                  <span>Comprador: {winnerEntry.buyer.trim()}</span>
                )}
              </div>
            </div>
          )}

          <div
            className={`minigame-tv-grid ${
              miniGame.entries.length > 25 ? 'is-dense' : ''
            }`}
          >
            {miniGame.entries.map((entry, idx) => {
              const isHighlighted = miniGame.highlightIndex === idx && miniGame.drawing;
              const isWinner = miniGame.winnerIndex === idx && !miniGame.drawing;
              return (
                <div
                  key={entry.id}
                  className={`minigame-tv-tile ${isHighlighted ? 'is-highlighted' : ''} ${
                    isWinner ? 'is-winner' : ''
                  } ${entry.eliminated ? 'is-eliminated' : ''}`}
                >
                  {entry.emoji && <span className="minigame-tile-emoji">{entry.emoji}</span>}
                  <div className="minigame-tile-copy">
                    <strong>{entry.label}</strong>
                    {entry.buyer.trim() && <small>{entry.buyer.trim()}</small>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fullscreen-overlay pedra-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Mini-Games de Intervalo"
    >
      <div className="pedra-shell minigame-studio-shell">
        <header className="pedra-header" style={{ flexWrap: 'wrap' }}>
          <div className="pedra-title-wrap">
            <div className="pedra-badge-icon">
              <Dices size={22} />
            </div>
            <div>
              <h2>Mini-Games no Telão</h2>
              <span>
                Entretenimento rápido no intervalo ({eligibleCount} elegíveis de {miniGame.entries.length})
              </span>
            </div>
          </div>

          <div className="pedra-header-actions">
            <div className="modal-tabs" role="tablist" style={{ padding: 4, border: 'none' }}>
              <button
                type="button"
                role="tab"
                aria-selected={miniGame.tab === 'bicho'}
                className={`modal-tab-btn ${miniGame.tab === 'bicho' ? 'is-active' : ''}`}
                disabled={miniGame.drawing}
                onClick={() => onChangeTab('bicho')}
              >
                <span>🐾 Jogo do Bicho</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={miniGame.tab === 'nomes'}
                className={`modal-tab-btn ${miniGame.tab === 'nomes' ? 'is-active' : ''}`}
                disabled={miniGame.drawing}
                onClick={() => onChangeTab('nomes')}
              >
                <Users size={15} />
                <span>🎟️ Jogo dos Nomes</span>
              </button>
            </div>

            <button
              type="button"
              className="icon-chip"
              disabled={miniGame.drawing}
              onClick={onClose}
              aria-label="Fechar Mini-Games"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="minigame-controls-bar">
          <input
            type="text"
            className="studio-input"
            style={{ flex: '1 1 220px' }}
            maxLength={80}
            value={miniGame.title}
            onChange={(e) => onChangeTitle(e.target.value)}
            placeholder="Título exibido no telão"
          />

          <div className="card-gen-chips-row">
            {(miniGame.tab === 'bicho' ? BICHO_COUNTS : NAMES_COUNTS).map((qty) => (
              <button
                key={qty}
                type="button"
                disabled={miniGame.drawing}
                className={`pattern-preset-chip ${miniGame.entries.length === qty ? 'is-active' : ''}`}
                onClick={() => onGenerateEntries(qty)}
              >
                {qty} {miniGame.tab === 'bicho' ? 'Bichos' : 'Nomes'}
              </button>
            ))}

            {miniGame.tab === 'nomes' && (
              <button
                type="button"
                disabled={miniGame.drawing}
                className={`pattern-preset-chip ${showCustomList ? 'is-active' : ''}`}
                onClick={() => setShowCustomList((v) => !v)}
              >
                Colar Lista...
              </button>
            )}
          </div>

          <button
            type="button"
            className="primary-gold-btn"
            disabled={miniGame.drawing || eligibleCount === 0}
            onClick={onStartSpin}
          >
            <Sparkles size={16} />
            <span>{miniGame.drawing ? 'Sorteando na TV...' : 'SORTEAR NO TELÃO!'}</span>
          </button>
        </div>

        {showCustomList && miniGame.tab === 'nomes' && (
          <div className="minigame-custom-list-box">
            <textarea
              className="studio-input studio-textarea"
              rows={3}
              value={customNamesText}
              onChange={(e) => setCustomNamesText(e.target.value)}
              placeholder="Cole os nomes ou números da rifa (um por linha ou separados por vírgula)"
            />
            <button
              type="button"
              className="primary-gold-btn"
              onClick={handleLoadCustomNames}
            >
              Carregar Lista
            </button>
          </div>
        )}

        {winnerEntry && !miniGame.drawing && (
          <div className="minigame-winner-strip">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Trophy size={22} color="#fde68a" />
              <div>
                <strong>
                  Ganhador: {winnerEntry.emoji ? `${winnerEntry.emoji} ` : ''}
                  {winnerEntry.label}
                </strong>
                <span>
                  {winnerEntry.buyer.trim()
                    ? ` • Comprador: ${winnerEntry.buyer.trim()}`
                    : ' • (Sem nome de comprador preenchido)'}
                </span>
              </div>
            </div>
            {!winnerEntry.eliminated && (
              <button
                type="button"
                className="ghost-btn ghost-btn--sm"
                onClick={() => onToggleEliminated(winnerEntry.id)}
              >
                <CheckCircle2 size={14} />
                <span>Marcar como já sorteado</span>
              </button>
            )}
          </div>
        )}

        <div className="minigame-studio-body">
          <div className="minigame-entries-grid">
            {miniGame.entries.map((entry, idx) => {
              const isHighlighted = miniGame.highlightIndex === idx && miniGame.drawing;
              const isWinner = miniGame.winnerIndex === idx && !miniGame.drawing;
              return (
                <div
                  key={entry.id}
                  className={`minigame-entry-card ${isHighlighted ? 'is-highlighted' : ''} ${
                    isWinner ? 'is-winner' : ''
                  } ${entry.eliminated ? 'is-eliminated' : ''}`}
                >
                  <div className="minigame-entry-head">
                    <span className="minigame-entry-title">
                      {entry.emoji ? `${entry.emoji} ` : ''}
                      {entry.label}
                    </span>
                    <button
                      type="button"
                      className="icon-chip"
                      disabled={miniGame.drawing}
                      onClick={() => onToggleEliminated(entry.id)}
                      title={entry.eliminated ? 'Reativar no sorteio' : 'Marcar como fora/já sorteado'}
                    >
                      {entry.eliminated ? <RotateCcw size={12} /> : <Ban size={12} />}
                    </button>
                  </div>
                  <input
                    type="text"
                    className="studio-input minigame-buyer-input"
                    maxLength={48}
                    disabled={miniGame.drawing}
                    value={entry.buyer}
                    onChange={(e) => onUpdateBuyer(entry.id, e.target.value)}
                    placeholder="Nome do comprador..."
                  />
                </div>
              );
            })}
          </div>

          {miniGame.history.length > 0 && (
            <aside className="minigame-history-panel">
              <div className="minigame-history-head">
                <strong>Histórico ({miniGame.history.length})</strong>
                <button
                  type="button"
                  className="icon-chip"
                  onClick={onClearHistory}
                  title="Limpar histórico"
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <div className="minigame-history-list">
                {miniGame.history.map((h, idx) => (
                  <div key={`${h.at}-${idx}`} className="minigame-history-item">
                    <strong>
                      {h.emoji ? `${h.emoji} ` : ''}
                      {h.label}
                    </strong>
                    <small>{h.buyer}</small>
                  </div>
                ))}
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
};
