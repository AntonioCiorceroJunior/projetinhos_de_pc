import React from 'react';
import {
  BellRing,
  Dices,
  Drum,
  HeartHandshake,
  Megaphone,
  Music,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SoundboardEffect } from '../types';

interface ControlsPanelProps {
  isDrawing: boolean;
  finished: boolean;
  drawnCount: number;
  narratorEnabled: boolean;
  sfxEnabled: boolean;
  bgmEnabled?: boolean;
  volume: number;
  autoMode: boolean;
  autoRunning: boolean;
  autoInterval: number;
  autoProgress: number;
  narratorSpeaking?: boolean;
  resetArmed: boolean;
  undoArmed: boolean;
  onStartDraw: () => void;
  onToggleAutoRunning: () => void;
  onSetAutoMode: (auto: boolean) => void;
  onSetAutoInterval: (sec: number) => void;
  onToggleNarrator: (enabled: boolean) => void;
  onToggleSfx: (enabled: boolean) => void;
  onToggleBgm?: (enabled: boolean) => void;
  onPlaySoundboard?: (effect: SoundboardEffect) => void;
  onSetVolume: (vol: number) => void;
  onUndo: () => void;
  onReset: () => void;
  onOpenPedraMaior: () => void;
  onTriggerBingo: () => void;
}

export const ControlsPanel: React.FC<ControlsPanelProps> = ({
  isDrawing,
  finished,
  drawnCount,
  narratorEnabled,
  sfxEnabled,
  bgmEnabled = false,
  volume,
  autoMode,
  autoRunning,
  autoInterval,
  autoProgress,
  narratorSpeaking = false,
  resetArmed,
  undoArmed,
  onStartDraw,
  onToggleAutoRunning,
  onSetAutoMode,
  onSetAutoInterval,
  onToggleNarrator,
  onToggleSfx,
  onToggleBgm,
  onPlaySoundboard,
  onSetVolume,
  onUndo,
  onReset,
  onOpenPedraMaior,
  onTriggerBingo,
}) => {
  const heroAction = () => {
    if (autoMode) {
      onToggleAutoRunning();
    } else {
      onStartDraw();
    }
  };

  const isVolumeMuted = volume <= 0.001;

  let heroVariant = 'hero-btn--gold';
  let heroLabel = 'SORTEAR';
  let HeroIcon = Sparkles;

  if (finished) {
    heroVariant = 'hero-btn--disabled';
    heroLabel = 'PARTIDA FINALIZADA';
    HeroIcon = Trophy;
  } else if (autoMode) {
    if (autoRunning) {
      heroVariant = 'hero-btn--red';
      heroLabel = isDrawing
        ? 'SORTEANDO... (PAUSAR)'
        : narratorSpeaking
          ? 'LOCUTOR FALANDO... (PAUSAR)'
          : 'PAUSAR';
      HeroIcon = Pause;
    } else {
      heroVariant = 'hero-btn--green';
      heroLabel = drawnCount === 0 ? 'INICIAR AUTO' : 'CONTINUAR';
      HeroIcon = Play;
    }
  } else if (isDrawing) {
    heroVariant = 'hero-btn--gold is-spinning';
    heroLabel = 'SORTEANDO...';
    HeroIcon = Sparkles;
  }

  return (
    <section className="controls-panel" aria-label="Controles do Operador">
      {/* Row 1: Audio toggles + Volume + Mode Segmented Control */}
      <div className="controls-top-row">
        <div className="audio-controls-group">
          <button
            type="button"
            className={`toggle-pill ${narratorEnabled ? (isVolumeMuted ? 'is-muted-warn' : 'is-on') : ''}`}
            onClick={() => onToggleNarrator(!narratorEnabled)}
            title={
              isVolumeMuted
                ? 'Volume em 0% — aumente o volume ou pressione M'
                : 'Ativar ou desativar locução em voz'
            }
          >
            {narratorEnabled && !isVolumeMuted ? <Megaphone size={15} /> : <VolumeX size={15} />}
            <span>Narrador</span>
          </button>

          <button
            type="button"
            className={`toggle-pill ${sfxEnabled ? (isVolumeMuted ? 'is-muted-warn' : 'is-on') : ''}`}
            onClick={() => onToggleSfx(!sfxEnabled)}
            title={
              isVolumeMuted
                ? 'Volume em 0% — aumente o volume ou pressione M'
                : 'Ativar ou desativar efeitos sonoros'
            }
          >
            {sfxEnabled && !isVolumeMuted ? <Volume2 size={15} /> : <VolumeX size={15} />}
            <span>Efeitos</span>
          </button>

          {onToggleBgm && (
            <button
              type="button"
              className={`toggle-pill ${bgmEnabled ? (isVolumeMuted ? 'is-muted-warn' : 'is-on') : ''}`}
              onClick={() => onToggleBgm(!bgmEnabled)}
              title="Trilha sonora ambiente suave (abaixa automaticamente quando o locutor fala)"
            >
              <Music size={15} />
              <span>Música</span>
            </button>
          )}

          <label
            className={`volume-mini ${isVolumeMuted ? 'is-muted-warn' : ''}`}
            title={`Volume geral: ${Math.round(volume * 100)}% (Atalho M para mutar)`}
          >
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => onSetVolume(parseFloat(e.target.value))}
              aria-label="Volume geral"
            />
            <span>{isVolumeMuted ? 'MUDO' : `${Math.round(volume * 100)}%`}</span>
          </label>
        </div>

        <div className="mode-controls-group">
          <div className="segmented-control" role="tablist" aria-label="Modo de sorteio">
            <button
              type="button"
              role="tab"
              aria-selected={!autoMode}
              className={`seg-btn ${!autoMode ? 'is-active' : ''}`}
              onClick={() => onSetAutoMode(false)}
            >
              Manual
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={autoMode}
              className={`seg-btn ${autoMode ? 'is-active' : ''}`}
              onClick={() => onSetAutoMode(true)}
            >
              Automático
            </button>
          </div>

          <label
            className={`interval-slider ${autoMode ? '' : 'is-hidden-slot'}`}
            title="Intervalo entre sorteios automáticos"
          >
            <span className="interval-label">Intervalo</span>
            <input
              type="range"
              min={3}
              max={10}
              step={0.5}
              value={autoInterval}
              disabled={!autoMode}
              onChange={(e) => onSetAutoInterval(parseFloat(e.target.value))}
              aria-label="Intervalo do modo automático em segundos"
            />
            <strong className="interval-value">{autoInterval.toFixed(1)}s</strong>
          </label>
        </div>
      </div>

      {/* Row 2: Hero Action Button */}
      <div className="controls-hero-row">
        <button
          type="button"
          className={`hero-btn ${heroVariant}`}
          disabled={finished || (!autoMode && isDrawing)}
          onClick={heroAction}
        >
          <HeroIcon size={22} />
          <span>{heroLabel}</span>
          {!finished && <kbd className="hero-kbd">ESPAÇO</kbd>}
          {autoMode && autoRunning && !isDrawing && (
            <span
              className="hero-btn-progress"
              style={{ width: `${Math.round(autoProgress * 100)}%` }}
            />
          )}
        </button>
      </div>

      {/* Row 3: Secondary Action Buttons */}
      <div className="controls-secondary-row">
        <button
          type="button"
          className={`sec-btn ${undoArmed ? 'sec-btn--warn' : ''}`}
          disabled={isDrawing || drawnCount === 0}
          onClick={onUndo}
          title="Devolver a última bola sorteada ao globo (Z)"
        >
          <Undo2 size={16} />
          <span>{undoArmed ? 'Confirmar?' : 'Desfazer'}</span>
        </button>

        <button
          type="button"
          className={`sec-btn ${resetArmed ? 'sec-btn--danger' : ''}`}
          disabled={isDrawing}
          onClick={onReset}
          title="Reiniciar partida (clique duas vezes para confirmar)"
        >
          <RotateCcw size={16} />
          <span>{resetArmed ? 'Zerar mesmo?' : 'Reiniciar'}</span>
        </button>

        <button
          type="button"
          className="sec-btn sec-btn--accent"
          disabled={isDrawing}
          onClick={onOpenPedraMaior}
          title="Abrir sorteio de desempate Pedra Maior"
        >
          <Dices size={16} />
          <span>Pedra Maior</span>
        </button>

        <button
          type="button"
          className="sec-btn sec-btn--bingo"
          onClick={onTriggerBingo}
          disabled={isDrawing || drawnCount === 0}
          title="Conferir BINGO na TV (B)"
        >
          <Trophy size={16} />
          <span>BINGO!</span>
        </button>
      </div>

      {onPlaySoundboard && (
        <div className="soundboard-row" aria-label="Soundboard de Palco">
          <span className="soundboard-label">Palco</span>
          <button
            type="button"
            className="soundboard-btn"
            disabled={!sfxEnabled || isVolumeMuted}
            onClick={() => onPlaySoundboard('drumroll')}
            title="Rufar de tambores (suspense)"
          >
            <Drum size={14} />
            <span>Tambores</span>
          </button>
          <button
            type="button"
            className="soundboard-btn"
            disabled={!sfxEnabled || isVolumeMuted}
            onClick={() => onPlaySoundboard('applause')}
            title="Aplausos da plateia"
          >
            <HeartHandshake size={14} />
            <span>Aplausos</span>
          </button>
          <button
            type="button"
            className="soundboard-btn"
            disabled={!sfxEnabled || isVolumeMuted}
            onClick={() => onPlaySoundboard('stinger')}
            title="Vinheta de prêmio"
          >
            <BellRing size={14} />
            <span>Vinheta</span>
          </button>
          <button
            type="button"
            className="soundboard-btn soundboard-btn--warn"
            disabled={!sfxEnabled || isVolumeMuted}
            onClick={() => onPlaySoundboard('buzzer')}
            title="Buzina de cartela falsa"
          >
            <VolumeX size={14} />
            <span>Buzina</span>
          </button>
        </div>
      )}
    </section>
  );
};
