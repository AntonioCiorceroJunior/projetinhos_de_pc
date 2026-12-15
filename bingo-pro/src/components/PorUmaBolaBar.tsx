import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Flame, Search, Snowflake, Trophy, Zap } from 'lucide-react';
import { GameMode, IssuedCardBatch, numberToLetter } from '../types';
import { PorUmaBolaStats } from '../utils/porUmaBola';

interface PorUmaBolaBarProps {
  batch: IssuedCardBatch;
  stats: PorUmaBolaStats;
  gameMode?: GameMode;
  tvMode?: boolean;
  onVerifyCardId?: (cardId: number) => void;
}

export const PorUmaBolaBar: React.FC<PorUmaBolaBarProps> = ({
  batch,
  stats,
  gameMode = 'normal',
  tvMode = false,
  onVerifyCardId,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (!batch.enabled) return null;

  if (gameMode === 'pe_frio' && stats.peFrio) {
    const pf = stats.peFrio;
    const hasWinner = pf.winnerStatus === 'single_survivor' || pf.winnerStatus === 'tie_last_eliminated';

    if (tvMode) {
      if (!batch.showThermometerOnTV) return null;
      if (pf.survivorsCount === 0 && !hasWinner) return null;

      return (
        <div
          className={`thermometer-tv-pill ${hasWinner ? 'has-winner' : 'is-pe-frio'}`}
          role="status"
          aria-live="polite"
        >
          {hasWinner ? <Trophy size={16} /> : <Snowflake size={16} />}
          <span>
            {hasWinner
              ? pf.winnerStatus === 'single_survivor'
                ? '❄️ PÉ FRIO! APENAS 1 CARTELA ZERADA!'
                : `❄️ PÉ FRIO! ${pf.winners.length} CARTELAS RESISTIRAM ATÉ O FIM!`
              : `❄️ PÉ FRIO: ${pf.survivorsCount} CARTELAS INVICTAS (0 acertos)`}
          </span>
        </div>
      );
    }

    const endId = batch.startId + batch.count - 1;
    const listToShow = hasWinner ? pf.winners : pf.survivorCards;

    return (
      <section className="thermometer-studio-bar is-pe-frio" aria-label="Radar Pé Frio">
        <div className="thermometer-studio-summary">
          <div className="thermometer-batch-meta">
            <Snowflake size={15} />
            <span>
              Radar Pé Frio • #{batch.startId}–#{endId}
            </span>
          </div>

          <div className="thermometer-counters">
            <span className={`therm-pill ${hasWinner ? 'is-winner' : 'is-pe-frio'}`}>
              <Snowflake size={13} />
              <strong>{pf.survivorsCount}</strong> invicta(s)
            </span>
            {pf.justEliminatedCount > 0 && (
              <span className="therm-pill">
                <strong>{pf.justEliminatedCount}</strong> eliminada(s) agora
              </span>
            )}
          </div>

          {listToShow.length > 0 && (
            <button
              type="button"
              className="ghost-btn ghost-btn--sm"
              onClick={() => setExpanded((v) => !v)}
            >
              <span>{expanded ? 'Ocultar' : 'Detalhes'}</span>
              {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}
        </div>

        {expanded && listToShow.length > 0 && (
          <div className="thermometer-details-drawer">
            {listToShow.map((c) => (
              <div key={`pf-${c.cardId}`} className={`therm-card-row ${hasWinner ? 'is-winner' : ''}`}>
                <span>
                  ❄️ <strong>{c.code}</strong>
                  {c.comboNumber ? ` (Combo ${c.comboNumber})` : ''} —{' '}
                  {c.status === 'survivor' ? '0 acertos (Invicta)' : 'Última eliminada'}
                </span>
                {onVerifyCardId && (
                  <button
                    type="button"
                    className="ghost-btn ghost-btn--sm"
                    onClick={() => onVerifyCardId(c.cardId)}
                  >
                    <Search size={12} />
                    <span>Conferir</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  if (tvMode) {
    if (!batch.showThermometerOnTV) return null;
    if (stats.oneAwayCount === 0 && stats.winnersCount === 0) return null;

    return (
      <div
        className={`thermometer-tv-pill ${stats.winnersCount > 0 ? 'has-winner' : 'has-one-away'}`}
        role="status"
        aria-live="polite"
      >
        {stats.winnersCount > 0 ? <Trophy size={16} /> : <Flame size={16} />}
        <span>
          {stats.winnersCount > 0
            ? `${stats.winnersCount} ${stats.winnersCount === 1 ? 'CARTELA BATIDA!' : 'CARTELAS BATIDAS!'}`
            : `${stats.oneAwayCount} ${stats.oneAwayCount === 1 ? 'CARTELA POR UMA BOLA!' : 'CARTELAS POR UMA BOLA!'}`}
        </span>
      </div>
    );
  }

  const endId = batch.startId + batch.count - 1;
  const hasAlerts = stats.oneAwayCount > 0 || stats.winnersCount > 0;

  return (
    <section className="thermometer-studio-bar" aria-label="Termômetro Por Uma Bola">
      <div className="thermometer-studio-summary">
        <div className="thermometer-batch-meta">
          <Flame size={15} className="thermometer-flame-icon" />
          <span>
            Lote #{batch.startId}–#{endId} ({batch.seed})
          </span>
        </div>

        <div className="thermometer-counters">
          <span className={`therm-pill ${stats.winnersCount > 0 ? 'is-winner' : ''}`}>
            <Trophy size={13} />
            <strong>{stats.winnersCount}</strong> batida(s)
          </span>
          <span className={`therm-pill ${stats.oneAwayCount > 0 ? 'is-hot' : ''}`}>
            <Flame size={13} />
            <strong>{stats.oneAwayCount}</strong> por 1 bola
          </span>
          <span className="therm-pill">
            <Zap size={13} />
            <strong>{stats.twoAwayCount}</strong> por 2
          </span>
        </div>

        {hasAlerts && (
          <button
            type="button"
            className="ghost-btn ghost-btn--sm"
            onClick={() => setExpanded((v) => !v)}
          >
            <span>{expanded ? 'Ocultar' : 'Detalhes'}</span>
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
      </div>

      {stats.hotNumbers.length > 0 && (
        <div className="thermometer-hot-numbers">
          <small>Pedras mais esperadas:</small>
          {stats.hotNumbers.slice(0, 4).map((hn) => (
            <span key={hn.number} className="hot-num-chip">
              {numberToLetter(hn.number)}-{String(hn.number).padStart(2, '0')} ({hn.cardsWaiting}×)
            </span>
          ))}
        </div>
      )}

      {expanded && hasAlerts && (
        <div className="thermometer-details-drawer">
          {stats.winnerCards.map((c) => (
            <div key={`w-${c.cardId}`} className="therm-card-row is-winner">
              <span>
                🏆 <strong>{c.code}</strong>
                {c.comboNumber ? ` (Combo ${c.comboNumber})` : ''} — {c.patternLabel}
              </span>
              {onVerifyCardId && (
                <button
                  type="button"
                  className="ghost-btn ghost-btn--sm"
                  onClick={() => onVerifyCardId(c.cardId)}
                >
                  <Search size={12} />
                  <span>Conferir</span>
                </button>
              )}
            </div>
          ))}
          {stats.oneAwayCards.map((c) => {
            const num = c.missingNumbers[0];
            return (
              <div key={`o-${c.cardId}`} className="therm-card-row">
                <span>
                  🔥 <strong>{c.code}</strong>
                  {c.comboNumber ? ` (Combo ${c.comboNumber})` : ''} —{' '}
                  {num !== undefined ? (
                    <>
                      falta{' '}
                      <strong>
                        {numberToLetter(num)}-{String(num).padStart(2, '0')}
                      </strong>
                    </>
                  ) : (
                    <span>{c.patternLabel}</span>
                  )}
                </span>
                {onVerifyCardId && (
                  <button
                    type="button"
                    className="ghost-btn ghost-btn--sm"
                    onClick={() => onVerifyCardId(c.cardId)}
                  >
                    <Search size={12} />
                    <span>Conferir</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
