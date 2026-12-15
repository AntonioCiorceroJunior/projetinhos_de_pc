import React, { useEffect, useState } from 'react';
import { Shuffle, Snowflake, Sparkles, Trophy, Wifi, WifiOff } from 'lucide-react';
import { BingoGlobeCanvas } from '../globe';
import {
  COLUMN_COLORS,
  numberToLetter,
  TOTAL_NUMBERS,
} from '../types';
import { BingoStore } from '../store/useBingoStore';
import { formatActivePatternsSummary, normalizeActivePatterns } from '../utils/patterns';
import { formatRoundHeading, getCurrentPrizeInfo } from '../utils/stageState';
import { CurrentBallDisplay } from './CurrentBallDisplay';
import { MasterBoard } from './MasterBoard';
import { BingoOverlay } from './BingoOverlay';
import { ReviewOverlay } from './ReviewOverlay';
import { PedraMaiorOverlay } from './PedraMaiorOverlay';
import { LiveTicker } from './LiveTicker';
import { IntermissionOverlay } from './IntermissionOverlay';
import { PorUmaBolaBar } from './PorUmaBolaBar';
import { MiniGamesOverlay } from './MiniGamesOverlay';
import { WinnersWallOverlay } from './WinnersWallOverlay';
import { BrandBallIcon } from './HeaderBar';

interface TVDisplayProps {
  store: BingoStore;
}

export const TVDisplay: React.FC<TVDisplayProps> = ({ store }) => {
  const { state } = store;
  const recentBalls = state.drawn.slice(-8).reverse();
  const prizeInfo = getCurrentPrizeInfo(state);
  const normalizedPatterns = normalizeActivePatterns(state.active_patterns, state.pattern_id);
  const patternSummary = formatActivePatternsSummary(normalizedPatterns);
  const displayPatternName =
    state.game_mode === 'na_louca'
      ? `${state.na_louca_target} na Louca (qualquer posição)`
      : state.game_mode === 'pe_frio'
        ? 'Pé Frio (0 acertos)'
        : patternSummary;
  const [sponsorIdx, setSponsorIdx] = useState(0);

  useEffect(() => {
    if (state.sponsors.length <= 1) {
      setSponsorIdx(0);
      return;
    }
    const id = window.setInterval(() => {
      setSponsorIdx((prev) => (prev + 1) % state.sponsors.length);
    }, 7000);
    return () => window.clearInterval(id);
  }, [state.sponsors.length]);

  const activeSponsor =
    state.sponsors.length > 0 ? state.sponsors[sponsorIdx % state.sponsors.length] : null;

  const anyFullscreenOverlay =
    store.bingoOverlay ||
    store.reviewOverlay ||
    store.pedraOverlay ||
    store.roundSetupOpen ||
    state.intermission.active ||
    store.miniGame.active ||
    store.winnersWallOpen;

  const showThermometerOnTV =
    state.card_batch.enabled &&
    state.card_batch.showThermometerOnTV &&
    (state.game_mode === 'pe_frio'
      ? (store.porUmaBolaStats.peFrio?.survivorsCount ?? 0) > 0 || store.porUmaBolaStats.winnersCount > 0
      : store.porUmaBolaStats.oneAwayCount > 0 || store.porUmaBolaStats.winnersCount > 0);

  const showFooter = state.ai.ticker_enabled || state.sponsors.length > 0 || showThermometerOnTV;
  const roundHeading = formatRoundHeading(state.round_number, state.round_label, state.is_extra_round);

  return (
    <div className="tv-screen">
      {/* Minimalist Broadcast Top Banner */}
      <header className="tv-topbar">
        <div className="tv-brand">
          <div className="brand-emblem brand-emblem--tv" aria-hidden="true">
            {state.event_logo ? (
              <img src={state.event_logo} alt="" className="brand-logo-img" />
            ) : (
              <BrandBallIcon size={28} />
            )}
          </div>
          <div className="tv-brand-titles">
            <h1 className="tv-event-title">{state.event_title || 'BINGO'}</h1>
            {state.ai.event_subtitle.trim() && (
              <span className="tv-event-subtitle">{state.ai.event_subtitle.trim()}</span>
            )}
          </div>

          <div
            className="prize-pill-badge"
            title={`${roundHeading} — ${prizeInfo.formatted}`}
          >
            <Trophy size={16} />
            <span>
              {roundHeading} • <strong>{prizeInfo.formatted}</strong>
            </span>
          </div>

          {state.game_mode === 'pe_frio' && (
            <span className="mode-pill-badge is-pe-frio">
              <Snowflake size={14} />
              <span>PÉ FRIO</span>
            </span>
          )}

          {state.game_mode === 'na_louca' && (
            <span className="mode-pill-badge is-na-louca">
              <Shuffle size={14} />
              <span>{state.na_louca_target} NA LOUCA</span>
            </span>
          )}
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
              spinDuration={store.tvSpinDuration ?? state.spin_duration}
              onRevealComplete={store.completeDraw}
              paused={anyFullscreenOverlay}
            />
          </div>

          <CurrentBallDisplay
            currentNumber={state.current}
            isDrawing={store.isDrawing}
            finished={state.finished}
            patternId={state.pattern_id}
            activePatterns={state.active_patterns}
            customPattern={state.custom_pattern}
            gameMode={state.game_mode}
            naLoucaTarget={state.na_louca_target}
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

      {showFooter && (
        <footer className="tv-footer-bar">
          <PorUmaBolaBar
            batch={state.card_batch}
            stats={store.porUmaBolaStats}
            gameMode={state.game_mode}
            tvMode
          />

          {state.ai.ticker_enabled && (
            <div className="tv-footer-ticker">
              <LiveTicker
                state={state}
                patternName={displayPatternName}
                priorityMessage={store.porUmaBolaStats.suspensePhrase || undefined}
                tvMode
              />
            </div>
          )}

          {activeSponsor && (
            <div className="tv-sponsor-banner" aria-label="Patrocinador do Evento">
              <span className="tv-sponsor-kicker">Apoio</span>
              {activeSponsor.logoDataUrl && (
                <img
                  src={activeSponsor.logoDataUrl}
                  alt={activeSponsor.name}
                  className="tv-sponsor-logo"
                />
              )}
              <div className="tv-sponsor-copy">
                <strong>{activeSponsor.name}</strong>
                {activeSponsor.tagline && <small>{activeSponsor.tagline}</small>}
              </div>
            </div>
          )}
        </footer>
      )}

      {/* Customizable Opening Poster Overlay while Host Configures Round Setup */}
      {store.roundSetupOpen && !store.bingoOverlay && !store.pedraOverlay && !store.reviewOverlay && !state.intermission.active && !store.miniGame.active && !store.winnersWallOpen && (
        <div className="tv-waiting-backdrop">
          <div
            className="tv-waiting-round tv-opening-poster"
            role="status"
            aria-live="polite"
            aria-label={`Preparando ${roundHeading}`}
          >
            <div className="tv-opening-logo-ring" aria-hidden="true">
              {state.event_logo ? (
                <img src={state.event_logo} alt="" className="tv-opening-logo-img" />
              ) : (
                <Sparkles size={38} />
              )}
            </div>

            <span className="tv-opening-kicker">{roundHeading}</span>
            <h2>{state.event_title || 'BINGO PRO'}</h2>
            {state.ai.event_subtitle.trim() && (
              <p className="tv-opening-subtitle">{state.ai.event_subtitle.trim()}</p>
            )}
            {state.ai.event_honoree.trim() && (
              <div className="tv-opening-honoree">✨ {state.ai.event_honoree.trim()}</div>
            )}

            <div className="tv-opening-meta-chips">
              <span className="tv-opening-chip">
                {state.game_mode === 'pe_frio'
                  ? '❄️ Modo Pé Frio'
                  : state.game_mode === 'na_louca'
                    ? `🎲 ${state.na_louca_target} na Louca • Qualquer posição na cartela`
                    : `🎯 Padrão: ${patternSummary}`}
              </span>
              {state.prizes.some((p) => p.title.trim()) && (
                <span className="tv-opening-chip">
                  🏆 {state.prizes.filter((p) => p.title.trim()).map((p, idx) =>
                    state.prizes.length === 1 ? p.title : `${idx + 1}º ${p.title}`
                  ).join(' • ')}
                </span>
              )}
            </div>

            <p className="tv-opening-msg">{state.opening_message}</p>
          </div>
        </div>
      )}

      {/* Synced Broadcast Overlays */}
      <ReviewOverlay
        open={store.reviewOverlay}
        drawn={state.drawn}
        currentNumber={state.current}
        viewMode={store.reviewViewMode}
        onClose={() => {}}
        tvMode
      />

      <BingoOverlay
        open={store.bingoOverlay}
        drawn={state.drawn}
        patternId={state.pattern_id}
        activePatterns={state.active_patterns}
        customPattern={state.custom_pattern}
        gameMode={state.game_mode}
        naLoucaTarget={state.na_louca_target}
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
        onRevealComplete={store.completePedraSingleDraw}
        onStartTieBreaker={() => {}}
        tvMode
      />

      <IntermissionOverlay
        intermission={state.intermission}
        eventTitle={state.event_title}
        eventLogo={state.event_logo}
        sponsors={state.sponsors}
      />

      <MiniGamesOverlay
        miniGame={store.miniGame}
        tvMode
        onClose={() => {}}
        onChangeTab={() => {}}
        onChangeTitle={() => {}}
        onGenerateEntries={() => {}}
        onUpdateBuyer={() => {}}
        onToggleEliminated={() => {}}
        onClearHistory={() => {}}
        onStartSpin={() => {}}
      />

      <WinnersWallOverlay
        open={store.winnersWallOpen}
        winners={store.tvWinnersWallList}
        eventTitle={state.event_title}
        eventLogo={state.event_logo}
      />
    </div>
  );
};
