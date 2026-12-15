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
import { IntermissionModal } from './components/IntermissionModal';
import { MiniGamesOverlay } from './components/MiniGamesOverlay';
import { EventManagementModal } from './components/EventManagementModal';
import { PorUmaBolaBar } from './components/PorUmaBolaBar';
import { RemoteControl } from './components/RemoteControl';
import { TVDisplay } from './components/TVDisplay';
import { WindowBar } from './components/WindowBar';
import { formatActivePatternsSummary, normalizeActivePatterns } from './utils/patterns';
import { getCurrentPrizeInfo } from './utils/stageState';

type AppRoute = 'studio' | 'tv' | 'remote';

function detectAppRoute(): AppRoute {
  if (typeof window === 'undefined') return 'studio';
  const path = window.location.pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  if (path === '/tv' || params.get('tv') === '1') return 'tv';
  if (path === '/remote' || params.get('remote') === '1') return 'remote';
  return 'studio';
}

export const App: React.FC = () => {
  const appRoute = useMemo(() => detectAppRoute(), []);
  if (appRoute === 'remote') {
    return <RemoteControl />;
  }
  return <StudioOrTVApp isTV={appRoute === 'tv'} />;
};

const StudioOrTVApp: React.FC<{ isTV: boolean }> = ({ isTV }) => {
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

  const pauseBackgroundGlobe =
    store.bingoOverlay ||
    store.reviewOverlay ||
    store.pedraOverlay ||
    store.roundSetupOpen ||
    state.intermission.active ||
    store.miniGame.active ||
    store.winnersWallOpen;

  const currentPrizeInfo = getCurrentPrizeInfo(state);
  const currentPatternSummary = formatActivePatternsSummary(
    normalizeActivePatterns(state.active_patterns, state.pattern_id)
  );
  const defaultCardsTab = state.card_batch.enabled ? 'verify_id' : 'scan';

  return (
    <>
      <WindowBar
        activeViewLabel={activeViewLabel}
        isFullscreen={store.isFullscreen}
        drawnCount={state.drawn.length}
        onToggleFullscreen={store.toggleFullscreen}
      />
      <div className="studio-app">
        <HeaderBar
          eventTitle={state.event_title}
          eventSubtitle={state.ai.event_subtitle}
          eventLogo={state.event_logo}
          onChangeEventTitle={store.setEventTitle}
          drawn={state.drawn}
          patternId={state.pattern_id}
          activePatterns={state.active_patterns}
          customPattern={state.custom_pattern}
          roundNumber={state.round_number}
          roundLabel={state.round_label}
          isExtraRound={state.is_extra_round}
          gameMode={state.game_mode}
          naLoucaTarget={state.na_louca_target}
          onRotateNaLoucaPattern={store.rotateNaLoucaPattern}
          currentPrizeIndex={state.current_prize_index}
          totalPrizes={state.total_prizes}
          prizes={state.prizes}
          tvClientCount={store.tvClientCount}
          remoteClientCount={store.remoteClientCount}
          intermissionActive={state.intermission.active}
          cardBatchActive={state.card_batch.enabled}
          winnersWallActive={store.winnersWallOpen}
          onOpenCards={() => store.openCardsModal(defaultCardsTab)}
          onOpenMiniGames={() => store.openMiniGames()}
          onOpenEventManagement={store.openEventManagementModal}
          onOpenTV={handleOpenTVWindow}
          onOpenIntermission={store.openIntermissionModal}
          onOpenSettings={store.openSettingsModal}
          onOpenRoundSetup={store.openRoundSetup}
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
                paused={pauseBackgroundGlobe}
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
              onRepeatBall={store.repeatCurrentBall}
            />

            <ControlsPanel
              isDrawing={store.isDrawing}
              finished={state.finished}
              drawnCount={state.drawn.length}
              narratorEnabled={state.narrator_enabled}
              sfxEnabled={state.sfx_enabled}
              bgmEnabled={state.bgm_enabled}
              volume={state.volume}
              autoMode={state.auto_mode}
              autoRunning={state.auto_running}
              autoInterval={state.auto_interval}
              autoProgress={store.autoProgress}
              narratorSpeaking={store.narratorSpeaking}
              resetArmed={store.resetArmed}
              undoArmed={store.undoArmed}
              onStartDraw={store.startDraw}
              onToggleAutoRunning={store.toggleAutoRunning}
              onSetAutoMode={store.setAutoMode}
              onSetAutoInterval={store.setAutoInterval}
              onToggleNarrator={store.setNarratorEnabled}
              onToggleSfx={store.setSfxEnabled}
              onToggleBgm={store.setBgmEnabled}
              onPlaySoundboard={store.playSoundboard}
              onSetVolume={store.setVolume}
              onUndo={store.requestUndoLastDraw}
              onReset={store.requestResetGame}
              onOpenPedraMaior={store.openPedraMaior}
              onTriggerBingo={store.triggerBingo}
            />
          </div>

          {/* Right Stage: Por Uma Bola / Pe Frio Radar + Master B-I-N-G-O Board */}
          <div className="studio-right-col">
            <PorUmaBolaBar
              batch={state.card_batch}
              stats={store.porUmaBolaStats}
              gameMode={state.game_mode}
              onVerifyCardId={(id) => store.openCardsModal('verify_id', id)}
            />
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
          viewMode={store.reviewViewMode}
          onChangeViewMode={store.setReviewViewMode}
          onClose={store.closeReview}
          onOpenVerifyCard={() => store.openCardsModal(defaultCardsTab)}
        />

        <BingoOverlay
          open={store.bingoOverlay}
          drawn={state.drawn}
          patternId={state.pattern_id}
          activePatterns={state.active_patterns}
          customPattern={state.custom_pattern}
          cardBatch={state.card_batch}
          gameMode={state.game_mode}
          naLoucaTarget={state.na_louca_target}
          roundNumber={state.round_number}
          currentPrizeIndex={state.current_prize_index}
          totalPrizes={state.total_prizes}
          prizeConfirmed={store.bingoPrizeConfirmed}
          onContinue={store.rejectBingoCard}
          onDismissKeepPlaying={store.closeBingo}
          onCardConfirmed={store.confirmBingoCard}
          onConfirmPrizeAndContinue={store.completeCurrentPrize}
          onStartPedraForWinners={store.startPedraFromVerifiedWinners}
          onRecordWinner={store.recordWinner}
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
          onAddParticipant={store.addPedraParticipant}
          onRemoveParticipant={store.removePedraParticipant}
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
          initialActivePatterns={state.active_patterns}
          initialCustomPattern={state.custom_pattern}
          initialTotalPrizes={state.total_prizes}
          initialPrizes={state.prizes}
          initialEventTitle={state.event_title}
          initialEventSubtitle={state.ai.event_subtitle}
          initialEventHonoree={state.ai.event_honoree}
          initialEventTheme={state.ai.event_theme}
          initialEventLogo={state.event_logo}
          initialRoundLabel={state.round_label}
          initialIsExtraRound={state.is_extra_round}
          initialOpeningMessage={state.opening_message}
          initialGameMode={state.game_mode}
          initialNaLoucaInterval={state.na_louca_interval}
          initialNaLoucaTarget={state.na_louca_target}
          isRoundInProgress={state.round_configured && state.drawn.length > 0}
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
          activePatterns={state.active_patterns}
          customPattern={state.custom_pattern}
          cardBatch={state.card_batch}
          gameMode={state.game_mode}
          naLoucaTarget={state.na_louca_target}
          verifyCardId={store.verifyCardId}
          eventTitle={state.event_title}
          eventTheme={state.ai.event_theme}
          eventLogo={state.event_logo}
          currentPrizeLabel={currentPrizeInfo.formatted}
          onUpdateCardBatch={store.updateCardBatch}
          onSelectVerifyCardId={(id) => store.setVerifyCardId(String(id))}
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
          activePatterns={state.active_patterns}
          customPattern={state.custom_pattern}
          onTogglePattern={store.toggleActivePattern}
          onSetActivePatterns={store.setActivePatterns}
          onToggleCustomCell={store.toggleCustomPatternCell}
          hdmiKeepAlive={state.hdmi_keep_alive}
          onChangeHdmiKeepAlive={store.setHdmiKeepAlive}
          drawnCount={state.drawn.length}
          eventTitle={state.event_title}
          onChangeEventTitle={store.setEventTitle}
          eventTheme={state.ai.event_theme}
          onChangeEventTheme={store.setEventTheme}
          eventLogo={state.event_logo}
          onChangeEventLogo={store.setEventLogo}
          sponsors={state.sponsors}
          onChangeSponsors={store.setSponsors}
          tickerEnabled={state.ai.ticker_enabled}
          onChangeTickerEnabled={store.setTickerEnabled}
          bgmEnabled={state.bgm_enabled}
          onChangeBgmEnabled={store.setBgmEnabled}
          bgmVolume={state.bgm_volume}
          onChangeBgmVolume={store.setBgmVolume}
          onOpenTVWindow={handleOpenTVWindow}
        />

        <IntermissionModal
          open={store.intermissionModalOpen}
          intermission={state.intermission}
          onUpdate={store.updateIntermission}
          onClose={store.closeIntermissionModal}
        />

        <MiniGamesOverlay
          miniGame={store.miniGame}
          onClose={store.closeMiniGames}
          onChangeTab={store.setMiniGameTab}
          onChangeTitle={store.setMiniGameTitle}
          onGenerateEntries={store.generateMiniGameEntries}
          onUpdateBuyer={store.updateMiniGameBuyer}
          onToggleEliminated={store.toggleMiniGameEliminated}
          onClearHistory={store.clearMiniGameHistory}
          onStartSpin={store.startMiniGameSpin}
        />

        <EventManagementModal
          open={store.eventManagementOpen}
          onClose={store.closeEventManagementModal}
          eventTitle={state.event_title}
          currentRound={state.round_number}
          currentPrizeLabel={currentPrizeInfo.formatted}
          currentPatternSummary={currentPatternSummary}
          drawnCount={state.drawn.length}
          eventData={store.eventData}
          winnersWallOpen={store.winnersWallOpen}
          onToggleWinnersWall={store.toggleWinnersWall}
          onRecordWinner={store.recordWinner}
          onRemoveWinner={store.removeWinner}
          onCreateCombosBatch={store.createCombosBatch}
          onUpdateCombo={store.updateCombo}
          onAddExpense={store.addExpense}
          onRemoveExpense={store.removeExpense}
          onAddPixKey={store.addPixKey}
          onRemovePixKey={store.removePixKey}
          onClearAuditLog={store.clearAuditLog}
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
