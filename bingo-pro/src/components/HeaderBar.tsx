import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Edit3,
  History,
  Settings,
  Trophy,
  Tv,
  X,
} from 'lucide-react';
import {
  BingoPatternId,
  COLUMN_COLORS,
  numberToLetter,
  TOTAL_NUMBERS,
} from '../types';
import { PATTERN_MAP } from '../utils/patterns';
import { PatternPreview } from './PatternPreview';

interface HeaderBarProps {
  eventTitle: string;
  onChangeEventTitle: (title: string) => void;
  drawn: number[];
  patternId: BingoPatternId;
  customPattern: boolean[][];
  roundNumber: number;
  currentPrizeIndex: number;
  totalPrizes: number;
  onOpenCards: () => void;
  onOpenTV: () => void;
  onOpenSettings: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  eventTitle,
  onChangeEventTitle,
  drawn,
  patternId,
  customPattern,
  roundNumber,
  currentPrizeIndex,
  totalPrizes,
  onOpenCards,
  onOpenTV,
  onOpenSettings,
}) => {
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(eventTitle);
  const [historyOpen, setHistoryOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftTitle(eventTitle);
  }, [eventTitle]);

  useEffect(() => {
    if (editingTitle) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editingTitle]);

  useEffect(() => {
    if (!historyOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setHistoryOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [historyOpen]);

  const commitTitle = () => {
    const cleaned = draftTitle.trim();
    onChangeEventTitle(cleaned || 'BINGO');
    setEditingTitle(false);
  };

  const recentBalls = drawn.slice(-6).reverse();
  const patternDef = PATTERN_MAP[patternId];

  return (
    <header className="header-bar">
      {/* Left: Brand Emblem + Editable Event Title */}
      <div className="header-brand">
        <div className="brand-emblem" aria-hidden="true">
          <span>B</span>
        </div>

        {editingTitle ? (
          <div className="title-edit-wrap">
            <input
              ref={inputRef}
              className="title-edit-input"
              value={draftTitle}
              maxLength={42}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') {
                  setDraftTitle(eventTitle);
                  setEditingTitle(false);
                }
              }}
              aria-label="Editar título do evento"
            />
            <button
              type="button"
              className="icon-chip icon-chip--gold"
              onMouseDown={(e) => e.preventDefault()}
              onClick={commitTitle}
              title="Salvar título"
            >
              <Check size={15} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="title-display-btn"
            onClick={() => setEditingTitle(true)}
            title="Clique para editar o título do evento"
          >
            <h1 className="event-title">{eventTitle || 'BINGO'}</h1>
            <Edit3 size={14} className="title-edit-icon" />
          </button>
        )}
      </div>

      {/* Center: Last 6 Drawn Balls + Chronological History Popover */}
      <div className="header-history" ref={popoverRef}>
        <div className="recent-strip" aria-label="Últimas bolas sorteadas">
          <span className="recent-label">Últimas</span>
          {recentBalls.length === 0 ? (
            <span className="recent-empty">Aguardando primeiro sorteio</span>
          ) : (
            <div className="recent-balls-list">
              {recentBalls.map((num, idx) => {
                const letter = numberToLetter(num);
                const palette = COLUMN_COLORS[letter];
                return (
                  <span
                    key={num}
                    className={`history-ball ${idx === 0 ? 'history-ball--latest' : ''}`}
                    style={{
                      background: `radial-gradient(circle at 32% 28%, ${palette.light}, ${palette.primary} 58%, ${palette.dark})`,
                      color: palette.text,
                    }}
                    title={`${drawn.length - idx}º sorteio: ${letter}-${String(num).padStart(2, '0')}`}
                  >
                    <small>{letter}</small>
                    <strong>{String(num).padStart(2, '0')}</strong>
                  </span>
                );
              })}
            </div>
          )}

          <button
            type="button"
            className={`history-toggle-btn ${historyOpen ? 'is-active' : ''}`}
            onClick={() => setHistoryOpen((v) => !v)}
            title="Ver histórico cronológico completo"
          >
            <History size={15} />
            <span>Histórico</span>
          </button>
        </div>

        {historyOpen && (
          <div className="history-popover" role="dialog" aria-label="Histórico cronológico de sorteios">
            <div className="history-popover-head">
              <div>
                <strong>Ordem Cronológica</strong>
                <span>{drawn.length} de {TOTAL_NUMBERS} sorteadas</span>
              </div>
              <button
                type="button"
                className="icon-chip"
                onClick={() => setHistoryOpen(false)}
                aria-label="Fechar histórico"
              >
                <X size={15} />
              </button>
            </div>

            {drawn.length === 0 ? (
              <div className="history-popover-empty">Nenhuma bola sorteada ainda.</div>
            ) : (
              <div className="history-popover-grid">
                {[...drawn].reverse().map((num, revIdx) => {
                  const orderNum = drawn.length - revIdx;
                  const letter = numberToLetter(num);
                  const palette = COLUMN_COLORS[letter];
                  return (
                    <div
                      key={num}
                      className={`history-chip ${revIdx === 0 ? 'history-chip--latest' : ''}`}
                    >
                      <span className="history-chip-order">{orderNum}º</span>
                      <span
                        className="history-chip-dot"
                        style={{ backgroundColor: palette.primary, color: palette.text }}
                      >
                        {letter}
                      </span>
                      <strong className="history-chip-num">{String(num).padStart(2, '0')}</strong>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Round + Prize Badge + Pattern Badge + X / 75 Counter + 3 Crisp Toolbar Buttons */}
      <div className="header-right">
        <div
          className="prize-pill-badge"
          title={`Rodada ${roundNumber} — ${
            totalPrizes <= 1
              ? 'Prêmio Único'
              : `Prêmio ${currentPrizeIndex} de ${totalPrizes}`
          }`}
        >
          <Trophy size={14} />
          <span>
            Rodada {roundNumber} •{' '}
            <strong>
              {totalPrizes <= 1
                ? 'Prêmio Único'
                : `Prêmio ${currentPrizeIndex} de ${totalPrizes}`}
            </strong>
          </span>
        </div>

        <button
          type="button"
          className="pattern-badge-btn"
          onClick={onOpenSettings}
          title={`Padrão ativo: ${patternDef.name} (clique para alterar)`}
        >
          <PatternPreview
            patternId={patternId}
            customPattern={customPattern}
            size="xs"
          />
          <span className="pattern-badge-text">{patternDef.shortName}</span>
        </button>

        <div className="counter-pill" title="Números sorteados">
          <strong className="counter-pill-val">{drawn.length}</strong>
          <span className="counter-pill-sep">/</span>
          <span className="counter-pill-total">{TOTAL_NUMBERS}</span>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="toolbar-btn"
            onClick={onOpenCards}
            title="Conferir Cartela Física"
          >
            <Camera size={17} />
            <span className="toolbar-btn-label">Conferir Cartela</span>
          </button>

          <button
            type="button"
            className="toolbar-btn"
            onClick={onOpenTV}
            title="Abrir Modo TV / Telão em nova janela"
          >
            <Tv size={17} />
            <span className="toolbar-btn-label">Modo TV</span>
          </button>

          <button
            type="button"
            className="toolbar-btn"
            onClick={onOpenSettings}
            title="Configurações do Estúdio"
          >
            <Settings size={17} />
            <span className="toolbar-btn-label">Configurações</span>
          </button>
        </div>
      </div>
    </header>
  );
};
