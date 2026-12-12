import React from 'react';
import { Sparkles, Trophy } from 'lucide-react';
import {
  BingoPatternId,
  COLUMN_COLORS,
  numberToLetter,
} from '../types';
import { formatBallCalloutPt } from '../utils/numbers';
import { PATTERN_MAP } from '../utils/patterns';
import { PatternPreview } from './PatternPreview';

interface CurrentBallDisplayProps {
  currentNumber: number | null;
  isDrawing: boolean;
  finished: boolean;
  patternId: BingoPatternId;
  customPattern: boolean[][];
  roundNumber?: number;
  currentPrizeIndex?: number;
  totalPrizes?: number;
  autoMode?: boolean;
  autoRunning?: boolean;
  autoProgress?: number;
  tvMode?: boolean;
}

export const CurrentBallDisplay: React.FC<CurrentBallDisplayProps> = ({
  currentNumber,
  isDrawing,
  finished,
  patternId,
  customPattern,
  roundNumber = 1,
  currentPrizeIndex = 1,
  totalPrizes = 1,
  autoMode = false,
  autoRunning = false,
  autoProgress = 0,
  tvMode = false,
}) => {
  const letter = currentNumber !== null ? numberToLetter(currentNumber) : null;
  const palette = letter ? COLUMN_COLORS[letter] : null;
  const patternDef = PATTERN_MAP[patternId];
  const prizeLabel =
    totalPrizes <= 1
      ? 'Prêmio Único'
      : `Prêmio ${currentPrizeIndex} de ${totalPrizes}`;

  return (
    <section
      className={`current-ball-card ${isDrawing ? 'is-drawing' : ''} ${tvMode ? 'current-ball-card--tv' : ''}`}
      aria-live="polite"
    >
      {/* Active Prize Corner Badge */}
      <div
        className="current-prize-badge"
        title={`Rodada ${roundNumber} — ${prizeLabel}`}
      >
        <Trophy size={tvMode ? 16 : 13} />
        <span>
          <strong>{prizeLabel}</strong>
        </span>
      </div>

      {/* Active Pattern Corner Preview */}
      <div className="current-pattern-corner" title={patternDef.name}>
        <PatternPreview
          patternId={patternId}
          customPattern={customPattern}
          size={tvMode ? 'md' : 'sm'}
        />
        <span className="current-pattern-label">{patternDef.shortName}</span>
      </div>

      {/* Main Broadcast Readout */}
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
