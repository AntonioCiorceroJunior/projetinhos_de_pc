import React from 'react';
import { Award, Sparkles, Trophy } from 'lucide-react';
import { WinnerRecord } from '../types';
import { BrandBallIcon } from './HeaderBar';

interface WinnersWallOverlayProps {
  open: boolean;
  winners: WinnerRecord[];
  eventTitle: string;
  eventLogo?: string;
}

export const WinnersWallOverlay: React.FC<WinnersWallOverlayProps> = ({
  open,
  winners,
  eventTitle,
  eventLogo,
}) => {
  if (!open) return null;

  return (
    <div
      className="fullscreen-overlay winners-wall-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Mural de Ganhadores da Noite"
    >
      <div className="winners-wall-shell">
        <header className="winners-wall-header">
          <div className="winners-wall-brand">
            <div className="intermission-logo-box">
              {eventLogo ? (
                <img src={eventLogo} alt="" className="intermission-logo-img" />
              ) : (
                <BrandBallIcon size={40} />
              )}
            </div>
            <div>
              <span className="intermission-pill">
                <Trophy size={14} />
                <span>HALL DA FAMA • {eventTitle || 'BINGO PRO'}</span>
              </span>
              <h2>Mural de Ganhadores da Noite</h2>
            </div>
          </div>

          <div className="winners-wall-count">
            <Award size={20} />
            <strong>{winners.length}</strong>
            <span>{winners.length === 1 ? 'Prêmio Entregue' : 'Prêmios Entregues'}</span>
          </div>
        </header>

        {winners.length === 0 ? (
          <div className="winners-wall-empty">
            <Sparkles size={42} />
            <h3>Aguardando os primeiros vencedores da noite!</h3>
            <p>Assim que os prêmios forem confirmados, os nomes aparecerão em destaque aqui.</p>
          </div>
        ) : (
          <div className="winners-wall-grid">
            {winners.map((w, idx) => (
              <article key={w.id} className="winner-wall-card">
                <div className="winner-wall-card-top">
                  <span className="winner-wall-round">
                    Rodada {w.roundNumber}
                    {w.roundLabel ? ` • ${w.roundLabel}` : ''}
                  </span>
                  <span className="winner-wall-rank">#{winners.length - idx}</span>
                </div>

                <h3 className="winner-wall-name">{w.winnerName}</h3>

                <div className="winner-wall-prize">
                  <Trophy size={15} />
                  <span>
                    {w.prizeTitle}
                    {w.prizeValue ? ` (${w.prizeValue})` : ''}
                  </span>
                </div>

                <div className="winner-wall-meta">
                  {w.cardCode && <span className="winner-meta-chip">Cartela {w.cardCode}</span>}
                  <span className="winner-meta-chip">{w.patternSummary}</span>
                  <span className="winner-meta-chip">{w.ballsCount} bolas</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
