import React from 'react';
import { Sparkles, Volume2 } from 'lucide-react';
import {
  BingoPatternId,
  COLUMN_COLORS,
  GameMode,
  numberToLetter,
} from '../types';
import { formatBallCalloutPt } from '../utils/numbers';
import { formatActivePatternsSummary, normalizeActivePatterns } from '../utils/patterns';
import { PatternPreview } from './PatternPreview';

interface CurrentBallDisplayProps {
  currentNumber: number | null;
  isDrawing: boolean;
  finished: boolean;
  patternId: BingoPatternId;
  activePatterns?: BingoPatternId[];
  customPattern: boolean[][];
  gameMode?: GameMode;
  naLoucaTarget?: number;
  autoMode?: boolean;
  autoRunning?: boolean;
  autoProgress?: number;
  tvMode?: boolean;
  onRepeatBall?: () => void;
}

export const CurrentBallDisplay: React.FC<CurrentBallDisplayProps> = ({
  currentNumber,
  isDrawing,
  finished,
  patternId,
  activePatterns,
  customPattern,
  gameMode = 'normal',
  naLoucaTarget = 5,
  autoMode = false,
  autoRunning = false,
  autoProgress = 0,
  tvMode = false,
  onRepeatBall,
}) => {
  const letter = currentNumber !== null ? numberToLetter(currentNumber) : null;
  const palette = letter ? COLUMN_COLORS[letter] : null;
  const normalizedPatterns = normalizeActivePatterns(activePatterns, patternId);
  const patternSummary = formatActivePatternsSummary(normalizedPatterns);

  return (
    <section
      className={`current-ball-card current-ball-card--split ${isDrawing ? 'is-drawing' : ''} ${tvMode ? 'current-ball-card--tv' : ''}`}
      aria-live="polite"
    >
      {/* Left: Main Broadcast Readout (never overlaps pattern panel) */}
      <div className="current-ball-main">
        {isDrawing ? (
          <div className="ball-drawing-state">
            <div className="drawing-pulse-ring" aria-hidden="true">
              <Sparkles size={tvMode ? 36 : 26} />
            </div>
            <div className="drawing-text-group">
              <span className="drawing-kicker">GLOBO EM MOVIMENTO</span>
              <strong className="drawing-headline">Sorteando...</strong>
            </div>
          </div>
        ) : currentNumber !== null && letter && palette ? (
          <div key={currentNumber} className="ball-revealed-state">
            <div className="ball-badge-row">
              <span
                className="ball-letter-pill"
                style={{
                  background: `linear-gradient(145deg, ${palette.light}, ${palette.primary} 55%, ${palette.dark})`,
                  color: palette.text,
                  boxShadow: `0 8px 28px ${palette.primary}55`,
                }}
              >
                {letter}
              </span>
              <span className="ball-giant-number">
                {String(currentNumber).padStart(2, '0')}
              </span>
              {!tvMode && onRepeatBall && (
                <button
                  type="button"
                  className="repeat-ball-chip"
                  onClick={onRepeatBall}
                  title="Repetir voz da última pedra (R)"
                  aria-label="Repetir voz da última pedra"
                >
                  <Volume2 size={15} />
                  <span>Repetir</span>
                </button>
              )}
            </div>
            <div className="ball-callout-pt">{formatBallCalloutPt(currentNumber)}</div>
          </div>
        ) : (
          <div className="ball-idle-state">
            <span className="ball-idle-kicker">PRONTO PARA O SORTEIO</span>
            <strong className="ball-idle-dash">— —</strong>
            <span className="ball-idle-hint">
              {tvMode ? 'Aguardando início da rodada' : 'Pressione SORTEAR ou Espaço'}
            </span>
          </div>
        )}
      </div>

      {/* Right: Dedicated Multi-Pattern Preview or Free Mode Badge */}
      <div
        className="current-pattern-panel"
        title={
          gameMode === 'na_louca'
            ? `${naLoucaTarget} na Louca — vale a cartela inteira (qualquer posição)`
            : gameMode === 'pe_frio'
              ? 'Modo Pé Frio — vence quem permanecer com 0 acertos'
              : `Padrões válidos: ${patternSummary}`
        }
      >
        {gameMode === 'na_louca' ? (
          <>
            <span className="current-pattern-kicker">MODO LIVRE</span>
            <div className="current-mode-badge-box">
              <strong className="current-mode-badge-num">{naLoucaTarget}</strong>
              <span className="current-mode-badge-sub">NA LOUCA</span>
              {tvMode && <small className="current-mode-badge-hint">Qualquer posição</small>}
            </div>
          </>
        ) : gameMode === 'pe_frio' ? (
          <>
            <span className="current-pattern-kicker">MODO ESPECIAL</span>
            <div className="current-mode-badge-box is-pe-frio">
              <strong className="current-mode-badge-num">❄️</strong>
              <span className="current-mode-badge-sub">PÉ FRIO</span>
              {tvMode && <small className="current-mode-badge-hint">0 acertos</small>}
            </div>
          </>
        ) : (
          <>
            <span className="current-pattern-kicker">
              {normalizedPatterns.length > 1 ? `VALENDO (${normalizedPatterns.length})` : 'PADRÃO'}
            </span>
            <PatternPreview
              patternId={normalizedPatterns[0]}
              patternIds={normalizedPatterns}
              customPattern={customPattern}
              size={tvMode ? 'md' : 'sm'}
              showCycleLabel
            />
          </>
        )}
      </div>

      {/* Finished Banner */}
      {finished && !isDrawing && (
        <div className="all-drawn-banner">
          Todos os 75 números foram sorteados
        </div>
      )}

      {/* Auto-mode countdown progress strip */}
      {autoMode && autoRunning && !finished && (
        <div className="auto-progress-track" aria-hidden="true">
          <div
            className="auto-progress-fill"
            style={{ width: `${Math.round(Math.min(1, Math.max(0, autoProgress)) * 100)}%` }}
          />
        </div>
      )}
    </section>
  );
};
