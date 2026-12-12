import React, { useCallback, useMemo } from 'react';
import { audioEngine } from './audio';
import { BingoGlobeCanvas } from './globe';
import { GlobeDrawPhase } from './types';
import { useBingoStore } from './store/useBingoStore';
import { HeaderBar } from './components/HeaderBar';
import { CurrentBallDisplay } from './components/CurrentBallDisplay';
import { MasterBoard } from './components/MasterBoard';
import { ControlsPanel } from './components/ControlsPanel';
import { ReviewOverlay } from './components/ReviewOverlay';
import { BingoOverlay } from './components/BingoOverlay';
import { PedraMaiorOverlay } from './components/PedraMaiorOverlay';
import { CardsModal } from './components/CardsModal';
import { SettingsModal } from './components/SettingsModal';
import { RoundSetupModal } from './components/RoundSetupModal';
import { TVDisplay } from './components/TVDisplay';
import { WindowBar } from './components/WindowBar';

function detectTVRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  return path === '/tv' || params.get('tv') === '1';
}

export const App: React.FC = () => {
  const isTV = useMemo(() => detectTVRoute(), []);
  const store = useBingoStore({ isTV });
  const { state } = store;

  const handleOpenTVWindow = useCallback(() => {
    const native = window.webkit?.messageHandlers?.bingoNative;
    if (native) {
      native.postMessage({ action: 'openTV' });
      return;
    }
    const url = `${window.location.origin}/tv`;
    window.open(url, 'bingo-pro-tv', 'noopener');
  }, []);

  const handleGlobeSpinIntensity = useCallback((intensity: number, impactStrength?: number) => {
    audioEngine.setCageSpinIntensity(intensity);
    if (impactStrength && impactStrength > 0.12) {
      audioEngine.playBallClack(impactStrength);
    }
  }, []);

  const handleGlobePhaseChange = useCallback((phase: GlobeDrawPhase) => {
    if (phase === 'chute') {
      audioEngine.playChuteDrop();
    }
  }, []);

  const activeViewLabel = isTV
    ? store.bingoOverlay
      ? 'Modo TV • BINGO!'
      : store.reviewOverlay
        ? 'Modo TV • Conferência'
        : store.pedraOverlay
          ? 'Modo TV • Pedra Maior'
          : store.roundSetupOpen
            ? `Modo TV • Preparando Rodada ${state.round_number}`
            : 'Modo TV / Telão'
    : store.roundSetupOpen
      ? `Configurar Rodada ${state.round_number}`
      : store.bingoOverlay
        ? 'BINGO!'
        : store.reviewOverlay
          ? 'Conferência'
          : store.pedraOverlay
            ? 'Pedra Maior'
            : store.cardsModalOpen
              ? 'Conferir Cartela Física'
              : store.settingsModalOpen
                ? 'Configurações'
                : 'Estúdio Principal';

  if (isTV) {
    return (
      <>
        <WindowBar
          activeViewLabel={activeViewLabel}
          isFullscreen={store.isFullscreen}
          isTV
          onToggleFullscreen={store.toggleFullscreen}
        />
        <TVDisplay store={store} />
      </>
    );
  }

  return (
    <>
      <WindowBar
        activeViewLabel={activeViewLabel}
        isFullscreen={store.isFullscreen}
        onToggleFullscreen={store.toggleFullscreen}
      />
      <div className="studio-app">
        <HeaderBar
          eventTitle={state.event_title}
          onChangeEventTitle={store.setEventTitle}
          drawn={state.drawn}
          patternId={state.pattern_id}
          customPattern={state.custom_pattern}
          roundNumber={state.round_number}
          currentPrizeIndex={state.current_prize_index}
          totalPrizes={state.total_prizes}
          onOpenCards={state.drawn.length > 0 ? store.triggerBingo : () => store.openCardsModal('scan')}
          onOpenTV={handleOpenTVWindow}
          onOpenSettings={store.openSettingsModal}
        />

        <main className="studio-main">
          {/* Left Stage: 3D Globe + Giant Current Ball + Operator Controls */}
          <div className="studio-left-col">
            <div className="globe-stage-card">
              <BingoGlobeCanvas
                remainingNumbers={state.remaining}
                currentNumber={state.current}
                theme={state.globe_theme}
                isDrawing={store.isDrawing}
                pendingNumber={store.pendingNumber}
                spinDuration={state.spin_duration}
                onPhaseChange={handleGlobePhaseChange}
                onSpinIntensity={handleGlobeSpinIntensity}
                onRevealComplete={store.completeDraw}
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
            />

            <ControlsPanel
              isDrawing={store.isDrawing}
              finished={state.finished}
              drawnCount={state.drawn.length}
              narratorEnabled={state.narrator_enabled}
              sfxEnabled={state.sfx_enabled}
              volume={state.volume}
              autoMode={state.auto_mode}
              autoRunning={state.auto_running}
              autoInterval={state.auto_interval}
              autoProgress={store.autoProgress}
              resetArmed={store.resetArmed}
              undoArmed={store.undoArmed}
              onStartDraw={store.startDraw}
              onToggleAutoRunning={store.toggleAutoRunning}
              onSetAutoMode={store.setAutoMode}
              onSetAutoInterval={store.setAutoInterval}
              onToggleNarrator={store.setNarratorEnabled}
              onToggleSfx={store.setSfxEnabled}
              onSetVolume={store.setVolume}
              onUndo={store.requestUndoLastDraw}
              onReset={store.requestResetGame}
              onOpenPedraMaior={store.openPedraMaior}
              onTriggerBingo={store.triggerBingo}
            />
          </div>

          {/* Right Stage: Master B-I-N-G-O Board */}
          <div className="studio-right-col">
            <MasterBoard
              drawn={state.drawn}
              currentNumber={state.current}
              onOpenReview={store.openReview}
            />
          </div>
        </main>

        {/* Broadcast Overlays & Modals */}
        <ReviewOverlay
          open={store.reviewOverlay}
          drawn={state.drawn}
          currentNumber={state.current}
          onClose={store.closeReview}
          onOpenVerifyCard={state.drawn.length > 0 ? store.triggerBingo : () => store.openCardsModal('scan')}
        />

        <BingoOverlay
          open={store.bingoOverlay}
          drawn={state.drawn}
          patternId={state.pattern_id}
          customPattern={state.custom_pattern}
          roundNumber={state.round_number}
          currentPrizeIndex={state.current_prize_index}
          totalPrizes={state.total_prizes}
          prizeConfirmed={store.bingoPrizeConfirmed}
          onContinue={store.rejectBingoCard}
          onCardConfirmed={store.confirmBingoCard}
          onConfirmPrizeAndContinue={store.completeCurrentPrize}
          onStartPedraForWinners={store.startPedraFromVerifiedWinners}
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
          onConfirmPrizeAndContinue={store.completeCurrentPrize}
          onFinishRoundAndSetupNext={store.startNextRoundSetup}
          onClose={store.closePedraMaior}
          onSetCountText={store.setPedraCountText}
          onConfirmCount={store.confirmPedraCount}
          onSetName={store.setPedraName}
          onShuffleOrder={store.shufflePedraOrder}
          onReshuffleOrder={store.reshufflePedraOrder}
          onStartDrawPhase={store.startPedraDrawPhase}
          onGoBack={store.goBackPedraStep}
          onReset={store.resetPedraMaior}
          onDrawNext={store.startPedraSingleDraw}
          onRevealComplete={store.completePedraSingleDraw}
          onStartTieBreaker={store.startPedraTieBreaker}
        />

        <RoundSetupModal
          open={store.roundSetupOpen}
          roundNumber={state.round_number}
          initialPatternId={state.pattern_id}
          initialCustomPattern={state.custom_pattern}
          initialTotalPrizes={state.total_prizes}
          onToggleCustomCell={store.toggleCustomPatternCell}
          onStartRound={store.configureAndStartRound}
          canCancel={state.round_configured}
          onCancel={store.closeRoundSetup}
        />

        <CardsModal
          open={store.cardsModalOpen}
          activeTab={store.cardsModalTab}
          onChangeTab={store.setCardsModalTab}
          onClose={store.closeCardsModal}
          drawn={state.drawn}
          patternId={state.pattern_id}
          customPattern={state.custom_pattern}
        />

        <SettingsModal
          open={store.settingsModalOpen}
          onClose={store.closeSettingsModal}
          globeTheme={state.globe_theme}
          onChangeGlobeTheme={store.setGlobeTheme}
          voiceId={state.voice_id}
          onChangeVoiceId={store.setVoiceId}
          spinDuration={state.spin_duration}
          onChangeSpinDuration={store.setSpinDuration}
          patternId={state.pattern_id}
          customPattern={state.custom_pattern}
          onChangePatternId={store.setPatternId}
          onToggleCustomCell={store.toggleCustomPatternCell}
          eventTitle={state.event_title}
          onChangeEventTitle={store.setEventTitle}
          onOpenTVWindow={handleOpenTVWindow}
        />

        {store.toastMessage && (
          <div className="studio-toast" role="status" aria-live="polite">
            {store.toastMessage}
          </div>
        )}
      </div>
    </>
  );
};

export default App;
