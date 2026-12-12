import React from 'react';
import { Sparkles, Trophy, Wifi, WifiOff } from 'lucide-react';
import { BingoGlobeCanvas } from '../globe';
import {
  COLUMN_COLORS,
  numberToLetter,
  TOTAL_NUMBERS,
} from '../types';
import { BingoStore } from '../store/useBingoStore';
import { CurrentBallDisplay } from './CurrentBallDisplay';
import { MasterBoard } from './MasterBoard';
import { BingoOverlay } from './BingoOverlay';
import { ReviewOverlay } from './ReviewOverlay';
import { PedraMaiorOverlay } from './PedraMaiorOverlay';

interface TVDisplayProps {
  store: BingoStore;
}

export const TVDisplay: React.FC<TVDisplayProps> = ({ store }) => {
  const { state } = store;
  const recentBalls = state.drawn.slice(-8).reverse();
  const prizeLabel =
    state.total_prizes <= 1
      ? 'Prêmio Único'
      : `Prêmio ${state.current_prize_index} de ${state.total_prizes}`;

  return (
    <div className="tv-screen">
      {/* Minimalist Broadcast Top Banner */}
      <header className="tv-topbar">
        <div className="tv-brand">
          <div className="brand-emblem brand-emblem--tv" aria-hidden="true">
            <span>B</span>
          </div>
          <h1 className="tv-event-title">{state.event_title || 'BINGO'}</h1>

          <div
            className="prize-pill-badge"
            title={`Rodada ${state.round_number} — ${prizeLabel}`}
          >
            <Trophy size={16} />
            <span>
              Rodada {state.round_number} • <strong>{prizeLabel}</strong>
            </span>
          </div>
        </div>

        <div className="tv-recent-strip">
          <span className="recent-label">Últimas Bolas</span>
          {recentBalls.length === 0 ? (
            <span className="recent-empty">Aguardando sorteio</span>
          ) : (
            <div className="recent-balls-list">
              {recentBalls.map((num, idx) => {
                const letter = numberToLetter(num);
                const palette = COLUMN_COLORS[letter];
                return (
                  <span
                    key={num}
                    className={`history-ball history-ball--tv ${idx === 0 ? 'history-ball--latest' : ''}`}
                    style={{
                      background: `radial-gradient(circle at 32% 28%, ${palette.light}, ${palette.primary} 58%, ${palette.dark})`,
                      color: palette.text,
                    }}
                  >
                    <small>{letter}</small>
                    <strong>{String(num).padStart(2, '0')}</strong>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        <div className="tv-status-right">
          <div className="counter-pill counter-pill--tv">
            <strong className="counter-pill-val">{state.drawn.length}</strong>
            <span className="counter-pill-sep">/</span>
            <span className="counter-pill-total">{TOTAL_NUMBERS}</span>
          </div>

          <span
            className={`tv-sync-dot ${store.wsConnected ? 'is-online' : ''}`}
            title={store.wsConnected ? 'Sincronizado em tempo real' : 'Sincronização local'}
          >
            {store.wsConnected ? <Wifi size={16} /> : <WifiOff size={16} />}
          </span>
        </div>
      </header>

      {/* Main Broadcast Stage: Maximized 3D Globe + Giant Current Ball + Master Board */}
      <main className="tv-stage">
        <div className="tv-left-stage">
          <div className="tv-globe-wrapper">
            <BingoGlobeCanvas
              remainingNumbers={state.remaining}
              currentNumber={state.current}
              theme={state.globe_theme}
              isDrawing={store.isDrawing}
              pendingNumber={store.pendingNumber}
              spinDuration={state.spin_duration}
            />
          </div>

          <CurrentBallDisplay
            currentNumber={state.current}
            isDrawing={store.isDrawing}
            finished={state.finished}
            patternId={state.pattern_id}
            customPattern={state.custom_pattern}
            roundNumber={state.round_number}
            currentPrizeIndex={state.current_prize_index}
            totalPrizes={state.total_prizes}
            autoMode={state.auto_mode}
            autoRunning={state.auto_running}
            autoProgress={store.autoProgress}
            tvMode
          />
        </div>

        <div className="tv-right-stage">
          <MasterBoard
            drawn={state.drawn}
            currentNumber={state.current}
            tvMode
          />
        </div>
      </main>

      {/* Minimalist Waiting Overlay while Host Configures Round Setup */}
      {store.roundSetupOpen && !store.bingoOverlay && !store.pedraOverlay && !store.reviewOverlay && (
        <div
          className="tv-waiting-round"
          role="status"
          aria-live="polite"
          aria-label={`Preparando Rodada ${state.round_number}`}
        >
          <div className="drawing-pulse-ring" aria-hidden="true">
            <Sparkles size={36} />
          </div>
          <h2>Preparando Rodada {state.round_number}...</h2>
          <p>{state.event_title || 'BINGO PRO'} • Aguardando início oficial</p>
        </div>
      )}

      {/* Synced Broadcast Overlays */}
      <ReviewOverlay
        open={store.reviewOverlay}
        drawn={state.drawn}
        currentNumber={state.current}
        onClose={() => {}}
        tvMode
      />

      <BingoOverlay
        open={store.bingoOverlay}
        drawn={state.drawn}
        patternId={state.pattern_id}
        customPattern={state.custom_pattern}
        roundNumber={state.round_number}
        currentPrizeIndex={state.current_prize_index}
        totalPrizes={state.total_prizes}
        onContinue={() => {}}
        onConfirmPrizeAndContinue={() => {}}
        prizeConfirmed={store.bingoPrizeConfirmed}
        onStartPedraForWinners={() => {}}
        tvMode
      />

      <PedraMaiorOverlay
        open={store.pedraOverlay}
        pedra={state.pedra_maior}
        status={store.pedraStatus}
        globeTheme={state.globe_theme}
        spinDuration={state.spin_duration}
        isDrawing={store.pedraDrawing}
        pendingNumber={store.pedraPendingNumber}
        currentIndex={store.pedraCurrentIndex}
        roundNumber={state.round_number}
        currentPrizeIndex={state.current_prize_index}
        totalPrizes={state.total_prizes}
        onClose={() => {}}
        onSetCountText={() => {}}
        onConfirmCount={() => {}}
        onSetName={() => {}}
        onShuffleOrder={() => {}}
        onReshuffleOrder={() => {}}
        onStartDrawPhase={() => {}}
        onGoBack={() => {}}
        onReset={() => {}}
        onDrawNext={() => {}}
        onRevealComplete={() => {}}
        onStartTieBreaker={() => {}}
        tvMode
      />
    </div>
  );
};
