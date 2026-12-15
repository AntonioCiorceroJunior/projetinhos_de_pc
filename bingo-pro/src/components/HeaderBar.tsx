import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ClipboardList,
  Coffee,
  Dices,
  Edit3,
  History,
  Settings,
  Shuffle,
  Smartphone,
  Snowflake,
  Trophy,
  Tv,
  X,
} from 'lucide-react';
import {
  BingoPatternId,
  COLUMN_COLORS,
  GameMode,
  numberToLetter,
  RoundPrizeItem,
  TOTAL_NUMBERS,
} from '../types';
import { formatRoundHeading, getCurrentPrizeInfo } from '../utils/stageState';
import {
  formatActivePatternsSummary,
  normalizeActivePatterns,
} from '../utils/patterns';
import { PatternPreview } from './PatternPreview';

interface HeaderBarProps {
  eventTitle: string;
  eventSubtitle?: string;
  eventLogo?: string;
  onChangeEventTitle: (title: string) => void;
  drawn: number[];
  patternId: BingoPatternId;
  activePatterns?: BingoPatternId[];
  customPattern: boolean[][];
  roundNumber: number;
  roundLabel?: string;
  isExtraRound?: boolean;
  gameMode?: GameMode;
  naLoucaTarget?: number;
  onRotateNaLoucaPattern?: () => void;
  currentPrizeIndex: number;
  totalPrizes: number;
  prizes?: RoundPrizeItem[];
  tvClientCount?: number;
  remoteClientCount?: number;
  intermissionActive?: boolean;
  cardBatchActive?: boolean;
  winnersWallActive?: boolean;
  onOpenCards: () => void;
  onOpenMiniGames?: () => void;
  onOpenEventManagement?: () => void;
  onOpenTV: () => void;
  onOpenIntermission?: () => void;
  onOpenSettings: () => void;
  onOpenRoundSetup?: () => void;
}

export const BrandBallIcon: React.FC<{ size?: number }> = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <circle cx="16" cy="16" r="14" fill="url(#bingoBrandGrad)" stroke="rgba(255,255,255,0.45)" strokeWidth="1.2" />
    <circle cx="16" cy="16" r="8.2" fill="#fffdf7" />
    <circle cx="16" cy="16" r="8.2" stroke="#b78020" strokeWidth="1.3" />
    <text
      x="16"
      y="19.6"
      textAnchor="middle"
      fill="#0d1b12"
      fontSize="11"
      fontWeight="900"
      fontFamily="system-ui, -apple-system, sans-serif"
    >
      B
    </text>
    <defs>
      <radialGradient id="bingoBrandGrad" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(11 10) rotate(50) scale(22)">
        <stop stopColor="#fde68a" />
        <stop offset="0.55" stopColor="#daa937" />
        <stop offset="1" stopColor="#8c5e10" />
      </radialGradient>
    </defs>
  </svg>
);

export const HeaderBar: React.FC<HeaderBarProps> = ({
  eventTitle,
  eventSubtitle = '',
  eventLogo,
  onChangeEventTitle,
  drawn,
  patternId,
  activePatterns,
  customPattern,
  roundNumber,
  roundLabel = '',
  isExtraRound = false,
  gameMode = 'normal',
  naLoucaTarget = 5,
  onRotateNaLoucaPattern,
  currentPrizeIndex,
  totalPrizes,
  prizes = [],
  tvClientCount = 0,
  remoteClientCount = 0,
  intermissionActive = false,
  cardBatchActive = false,
  winnersWallActive = false,
  onOpenCards,
  onOpenMiniGames,
  onOpenEventManagement,
  onOpenTV,
  onOpenIntermission,
  onOpenSettings,
  onOpenRoundSetup,
}) => {
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(eventTitle);
  const [historyOpen, setHistoryOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const cancelEditRef = useRef(false);

  useEffect(() => {
    setDraftTitle(eventTitle);
  }, [eventTitle]);

  useEffect(() => {
    if (editingTitle) {
      cancelEditRef.current = false;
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
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setHistoryOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, [historyOpen]);

  const commitTitle = () => {
    if (cancelEditRef.current) {
      cancelEditRef.current = false;
      setDraftTitle(eventTitle);
      setEditingTitle(false);
      return;
    }
    const cleaned = draftTitle.trim();
    onChangeEventTitle(cleaned || 'BINGO');
    setEditingTitle(false);
  };

  const recentBalls = drawn.slice(-6).reverse();
  const normalizedPatterns = normalizeActivePatterns(activePatterns, patternId);
  const patternSummary = formatActivePatternsSummary(normalizedPatterns);
  const prizeInfo = getCurrentPrizeInfo({
    prizes,
    total_prizes: totalPrizes,
    current_prize_index: currentPrizeIndex,
  });

  return (
    <header className="header-bar">
      {/* Left: Brand Emblem + Editable Event Title */}
      <div className="header-brand">
        <div className="brand-emblem" aria-hidden="true">
          {eventLogo ? (
            <img src={eventLogo} alt="" className="brand-logo-img" />
          ) : (
            <BrandBallIcon size={24} />
          )}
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
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitTitle();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  cancelEditRef.current = true;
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
            <div className="brand-title-stack">
              <h1 className="event-title">{eventTitle || 'BINGO'}</h1>
              {eventSubtitle.trim() && (
                <span className="event-subtitle-chip">{eventSubtitle.trim()}</span>
              )}
            </div>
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

      {/* Right: Round + Prize (clickable) + Pattern Chip + Counter + Toolbar */}
      <div className="header-right">
        <button
          type="button"
          className="prize-pill-badge prize-pill-badge--btn"
          onClick={onOpenRoundSetup ?? onOpenSettings}
          title={`${formatRoundHeading(roundNumber, roundLabel, isExtraRound)} — ${prizeInfo.formatted} (clique para configurar rodada e padrões)`}
        >
          <Trophy size={14} />
          <span>
            {isExtraRound ? `Extra R${roundNumber}` : `R${roundNumber}`}
            {roundLabel.trim() ? ` (${roundLabel.trim()})` : ''} •{' '}
            <strong>
              {prizeInfo.title
                ? prizeInfo.title
                : totalPrizes <= 1
                  ? 'Prêmio Único'
                  : `${currentPrizeIndex}/${totalPrizes}`}
            </strong>
          </span>
        </button>

        {gameMode === 'pe_frio' && (
          <button
            type="button"
            className="mode-pill-badge is-pe-frio"
            onClick={onOpenRoundSetup ?? onOpenSettings}
            title="Modo Pé Frio ativo (vence quem ficar com 0 acertos)"
          >
            <Snowflake size={13} />
            <span>Pé Frio</span>
          </button>
        )}

        {gameMode === 'na_louca' && (
          <button
            type="button"
            className="mode-pill-badge is-na-louca"
            onClick={onOpenRoundSetup ?? onOpenSettings ?? onRotateNaLoucaPattern}
            title={`Modo ${naLoucaTarget} na Louca: vale a cartela inteira (clique para alterar)`}
          >
            <Shuffle size={13} />
            <span>{naLoucaTarget} na Louca</span>
          </button>
        )}

        {gameMode === 'normal' && (
          <button
            type="button"
            className="pattern-badge-btn"
            onClick={onOpenRoundSetup ?? onOpenSettings}
            title={`Padrões ativos: ${patternSummary} (clique para escolher)`}
          >
            <PatternPreview
              patternId={normalizedPatterns[0]}
              patternIds={normalizedPatterns}
              customPattern={customPattern}
              size="xs"
            />
            <span className="pattern-badge-text">{patternSummary}</span>
          </button>
        )}

        <div className="counter-pill" title="Números sorteados">
          <strong className="counter-pill-val">{drawn.length}</strong>
          <span className="counter-pill-sep">/</span>
          <span className="counter-pill-total">{TOTAL_NUMBERS}</span>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className={`toolbar-btn ${cardBatchActive ? 'toolbar-btn--batch-on' : ''}`}
            onClick={onOpenCards}
            title="Gerar PDF com QR Code, validar por ID ou conferir cartela física (sem exibir na TV)"
          >
            <Camera size={17} />
            <span className="toolbar-btn-label">Cartelas</span>
          </button>

          {onOpenMiniGames && (
            <button
              type="button"
              className="toolbar-btn"
              onClick={onOpenMiniGames}
              title="Mini-Games no Telão (Jogo do Bicho & Jogo dos Nomes)"
            >
              <Dices size={17} />
              <span className="toolbar-btn-label">Mini-Games</span>
            </button>
          )}

          {onOpenEventManagement && (
            <button
              type="button"
              className={`toolbar-btn ${winnersWallActive ? 'toolbar-btn--intermission-on' : ''}`}
              onClick={onOpenEventManagement}
              title="Gestão do Evento: Mural de Ganhadores, Combos & PIX, Financeiro e Auditoria"
            >
              <ClipboardList size={17} />
              <span className="toolbar-btn-label">Gestão</span>
            </button>
          )}

          {onOpenIntermission && (
            <button
              type="button"
              className={`toolbar-btn ${intermissionActive ? 'toolbar-btn--intermission-on' : ''}`}
              onClick={onOpenIntermission}
              title="Exibir tela de intervalo / avisos / PIX no telão (Atalho I)"
            >
              <Coffee size={17} />
              <span className="toolbar-btn-label">
                {intermissionActive ? 'No Intervalo' : 'Intervalo'}
              </span>
            </button>
          )}

          <button
            type="button"
            className={`toolbar-btn ${tvClientCount > 0 ? 'toolbar-btn--tv-online' : ''}`}
            onClick={onOpenTV}
            title={
              tvClientCount > 0
                ? `${tvClientCount} tela(s) TV conectada(s) — clique para abrir/focar`
                : 'Abrir Modo TV / Telão em nova janela'
            }
          >
            <Tv size={17} />
            <span className="toolbar-btn-label">
              {tvClientCount > 0 ? `TV (${tvClientCount})` : 'Modo TV'}
            </span>
            <span
              className={`tv-status-dot ${tvClientCount > 0 ? 'is-online' : ''}`}
              aria-hidden="true"
            />
          </button>

          {remoteClientCount > 0 && (
            <button
              type="button"
              className="toolbar-btn toolbar-btn--remote-online"
              onClick={onOpenSettings}
              title={`${remoteClientCount} celular(es) conectado(s) ao Controle Remoto`}
            >
              <Smartphone size={16} />
              <span className="toolbar-btn-label">Remoto ({remoteClientCount})</span>
            </button>
          )}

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
