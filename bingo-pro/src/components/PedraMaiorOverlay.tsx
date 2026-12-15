import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Crown,
  Dices,
  Minus,
  Plus,
  RotateCcw,
  Shuffle,
  Sparkles,
  Swords,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { audioEngine } from '../audio';
import { BingoGlobeCanvas } from '../globe';
import {
  COLUMN_COLORS,
  GlobeDrawPhase,
  GlobeTheme,
  numberToLetter,
  PEDRA_COUNT_MAX,
  PedraMaiorState,
} from '../types';
import { PedraStatus } from '../store/useBingoStore';
import { formatBallCalloutPt } from '../utils/numbers';

interface PedraMaiorOverlayProps {
  open: boolean;
  pedra: PedraMaiorState;
  status: PedraStatus;
  globeTheme: GlobeTheme;
  spinDuration: number;
  isDrawing: boolean;
  pendingNumber: number | null;
  currentIndex: number | null;
  roundNumber?: number;
  currentPrizeIndex?: number;
  totalPrizes?: number;
  onConfirmPrizeAndContinue?: () => void;
  onFinishRoundAndSetupNext?: () => void;
  onClose: () => void;
  onSetCountText: (text: string) => void;
  onConfirmCount: () => void;
  onSetName: (index: number, value: string) => void;
  onAddParticipant?: (name?: string) => void;
  onRemoveParticipant?: (index: number) => void;
  onShuffleOrder: () => void;
  onReshuffleOrder: () => void;
  onStartDrawPhase: () => void;
  onGoBack: () => void;
  onReset: () => void;
  onDrawNext: () => void;
  onRevealComplete: (num: number) => void;
  onStartTieBreaker: () => void;
  tvMode?: boolean;
}

const SHUFFLE_DURATION_MS = 900;
const SHUFFLE_TICK_MS = 85;

export const PedraMaiorOverlay: React.FC<PedraMaiorOverlayProps> = ({
  open,
  pedra,
  status,
  globeTheme,
  spinDuration,
  isDrawing,
  pendingNumber,
  currentIndex,
  roundNumber = 1,
  currentPrizeIndex = 1,
  totalPrizes = 1,
  onConfirmPrizeAndContinue,
  onFinishRoundAndSetupNext,
  onClose,
  onSetCountText,
  onConfirmCount,
  onSetName,
  onAddParticipant,
  onRemoveParticipant,
  onShuffleOrder,
  onReshuffleOrder,
  onStartDrawPhase,
  onGoBack,
  onReset,
  onDrawNext,
  onRevealComplete,
  onStartTieBreaker,
  tvMode = false,
}) => {
  const [isShuffling, setIsShuffling] = useState(false);
  const [shuffleTick, setShuffleTick] = useState(0);
  const [addingInline, setAddingInline] = useState(false);
  const [inlineName, setInlineName] = useState('');

  const nameInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const shuffleIntervalRef = useRef<number | null>(null);
  const shuffleTimeoutRef = useRef<number | null>(null);
  const prevStepRef = useRef<PedraMaiorState['step'] | null>(null);
  const celebratedWinnerKeyRef = useRef<string | null>(null);

  const clearShuffleTimers = useCallback(() => {
    if (shuffleIntervalRef.current !== null) {
      window.clearInterval(shuffleIntervalRef.current);
      shuffleIntervalRef.current = null;
    }
    if (shuffleTimeoutRef.current !== null) {
      window.clearTimeout(shuffleTimeoutRef.current);
      shuffleTimeoutRef.current = null;
    }
  }, []);

  const triggerShuffleAnimation = useCallback(() => {
    clearShuffleTimers();
    setIsShuffling(true);
    setShuffleTick(0);

    shuffleIntervalRef.current = window.setInterval(() => {
      setShuffleTick((t) => t + 1);
    }, SHUFFLE_TICK_MS);

    shuffleTimeoutRef.current = window.setTimeout(() => {
      clearShuffleTimers();
      setIsShuffling(false);
    }, SHUFFLE_DURATION_MS);
  }, [clearShuffleTimers]);

  // Run 900ms visual shuffle whenever entering step === 'order'
  useEffect(() => {
    if (!open) {
      prevStepRef.current = null;
      clearShuffleTimers();
      setIsShuffling(false);
      setAddingInline(false);
      setInlineName('');
      return;
    }

    const enteredOrder = pedra.step === 'order' && prevStepRef.current !== 'order';
    prevStepRef.current = pedra.step;

    if (enteredOrder) {
      triggerShuffleAnimation();
    } else if (pedra.step !== 'order') {
      clearShuffleTimers();
      setIsShuffling(false);
    }
  }, [open, pedra.step, triggerShuffleAnimation, clearShuffleTimers]);

  // Clean up timers on unmount
  useEffect(() => clearShuffleTimers, [clearShuffleTimers]);

  // Celebrate Pedra Maior winner once with confetti
  useEffect(() => {
    if (!open || pedra.step !== 'draw' || status.winnerIndex === null || status.highestNumber === null) {
      if (!open || status.winnerIndex === null) {
        celebratedWinnerKeyRef.current = null;
      }
      return;
    }

    const winnerKey = `${pedra.round ?? 1}-${status.winnerIndex}-${status.highestNumber}`;
    if (celebratedWinnerKeyRef.current === winnerKey) return;
    celebratedWinnerKeyRef.current = winnerKey;

    const colors = ['#f7d066', '#fbbf24', '#1d74e8', '#2b9e4b', '#f07119', '#ffffff'];
    confetti({
      particleCount: 85,
      spread: 90,
      origin: { x: 0.25, y: 0.65 },
      colors,
      zIndex: 2000,
    });
    confetti({
      particleCount: 85,
      spread: 90,
      origin: { x: 0.75, y: 0.65 },
      colors,
      zIndex: 2000,
    });
    const t = window.setTimeout(() => {
      confetti({
        particleCount: 70,
        spread: 115,
        origin: { x: 0.5, y: 0.45 },
        colors: ['#f7d066', '#fde68a', '#ffffff'],
        zIndex: 2000,
      });
    }, 450);

    return () => window.clearTimeout(t);
  }, [open, pedra.step, pedra.round, status.winnerIndex, status.highestNumber]);

  const handleSpinIntensity = useCallback(
    (intensity: number, impactStrength?: number) => {
      if (tvMode) return;
      audioEngine.setCageSpinIntensity(intensity);
      if (impactStrength && impactStrength > 0.15) {
        audioEngine.playBallClack(impactStrength);
      }
    },
    [tvMode]
  );

  const handlePhaseChange = useCallback(
    (phase: GlobeDrawPhase) => {
      if (tvMode) return;
      if (phase === 'chute') {
        audioEngine.playChuteDrop();
      }
    },
    [tvMode]
  );

  const handleReshuffleClick = useCallback(() => {
    if (tvMode) return;
    onReshuffleOrder();
    triggerShuffleAnimation();
  }, [tvMode, onReshuffleOrder, triggerShuffleAnimation]);

  // Visual preview order during the 900ms shuffle animation; locks to true pedra.names once done
  const displayedOrderNames = useMemo(() => {
    const names = pedra.names;
    if (!isShuffling || names.length <= 1) return names;
    const n = names.length;
    const offset = shuffleTick % n;
    return names.map((_, idx) => {
      const srcIdx = (idx + offset) % n;
      return names[srcIdx];
    });
  }, [pedra.names, isShuffling, shuffleTick]);

  if (!open) return null;

  const activePlayerIdx = isDrawing ? currentIndex : status.nextIndex;
  const activePlayerName =
    activePlayerIdx !== null && pedra.names[activePlayerIdx]
      ? pedra.names[activePlayerIdx]
      : null;

  const winnerName =
    status.winnerIndex !== null && pedra.names[status.winnerIndex]
      ? pedra.names[status.winnerIndex]
      : null;

  const lastNum = pedra.last_number;
  const lastLetter = lastNum !== null ? numberToLetter(lastNum) : null;
  const lastPalette = lastLetter ? COLUMN_COLORS[lastLetter] : null;
  const pedraSpinDuration = Math.min(3.0, Math.max(2.2, spinDuration * 0.8));
  const hasMorePrizes = currentPrizeIndex < totalPrizes;

  return (
    <div
      className="fullscreen-overlay pedra-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Pedra Maior — Desempate"
    >
      <div className="pedra-shell">
        {/* Top Bar */}
        <header className="pedra-header">
          <div className="pedra-title-wrap">
            <div className="pedra-badge-icon">
              <Dices size={22} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <h2>PEDRA MAIOR</h2>
                {totalPrizes > 1 && (
                  <span className="prize-pill-badge">
                    <Trophy size={13} />
                    <span>
                      Prêmio {currentPrizeIndex} de {totalPrizes}
                    </span>
                  </span>
                )}
              </div>
              <span>
                Rodada {roundNumber} •{' '}
                {pedra.step === 'count' && 'Passo 1 de 4 — Quantidade de participantes'}
                {pedra.step === 'names' &&
                  `Passo 2 de 4 — Nomes dos ${pedra.names.length} participantes`}
                {pedra.step === 'order' && 'Passo 3 de 4 — Ordem aleatória sorteada'}
                {pedra.step === 'draw' &&
                  ((pedra.round ?? 1) > 1
                    ? `Rodada de Desempate #${pedra.round}`
                    : 'Passo 4 de 4 — Sorteio da maior pedra')}
              </span>
            </div>
          </div>

          {!tvMode && (
            <div className="pedra-header-actions">
              {pedra.step !== 'count' && (
                <button
                  type="button"
                  className="ghost-btn"
                  disabled={isDrawing || isShuffling}
                  onClick={onGoBack}
                >
                  <ArrowLeft size={16} />
                  <span>Voltar</span>
                </button>
              )}
              <button
                type="button"
                className="ghost-btn"
                disabled={isDrawing || isShuffling}
                onClick={onReset}
              >
                <RotateCcw size={16} />
                <span>Reiniciar</span>
              </button>
              <button
                type="button"
                className="overlay-close-btn"
                disabled={isDrawing}
                onClick={onClose}
              >
                <X size={18} />
                <span>Fechar</span>
              </button>
            </div>
          )}
        </header>

        {/* STEP 1: COUNT */}
        {pedra.step === 'count' && (
          <div className="pedra-step-center">
            <div className="pedra-setup-card">
              <Users size={38} className="pedra-setup-icon" />
              <h3>Quantos participantes empataram?</h3>
              <p>Escolha entre 2 e {PEDRA_COUNT_MAX} participantes para disputar a Pedra Maior.</p>

              <div className="pedra-count-input-row">
                <div className="pedra-count-stepper">
                  {!tvMode && (
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => {
                        const cur = parseInt(pedra.count_text, 10);
                        const next = Math.max(2, (Number.isNaN(cur) ? 2 : cur) - 1);
                        onSetCountText(String(next));
                      }}
                      aria-label="Diminuir participantes"
                    >
                      <Minus size={18} />
                    </button>
                  )}
                  <input
                    type="number"
                    min={2}
                    max={PEDRA_COUNT_MAX}
                    className="pedra-count-input"
                    value={pedra.count_text}
                    disabled={tvMode}
                    readOnly={tvMode}
                    onChange={(e) => {
                      if (!tvMode) onSetCountText(e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (!tvMode && e.key === 'Enter') onConfirmCount();
                    }}
                    aria-label="Quantidade de participantes"
                  />
                  {!tvMode && (
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => {
                        const cur = parseInt(pedra.count_text, 10);
                        const next = Math.min(PEDRA_COUNT_MAX, (Number.isNaN(cur) ? 2 : cur) + 1);
                        onSetCountText(String(next));
                      }}
                      aria-label="Aumentar participantes"
                    >
                      <Plus size={18} />
                    </button>
                  )}
                </div>
                <div className="pedra-quick-counts">
                  {[2, 3, 4, 5, 6, 8, 10].map((n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={tvMode}
                      className={`quick-num-chip ${pedra.count_text === String(n) ? 'is-active' : ''}`}
                      onClick={() => {
                        if (!tvMode) onSetCountText(String(n));
                      }}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              {!tvMode && (
                <button
                  type="button"
                  className="primary-gold-btn primary-gold-btn--lg"
                  onClick={onConfirmCount}
                >
                  <span>Avançar para Nomes</span>
                  <ArrowRight size={18} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: NAMES */}
        {pedra.step === 'names' && (
          <div className="pedra-names-step">
            <div className="pedra-names-grid-scroll">
              {pedra.names.map((name, idx) => {
                const isLast = idx === pedra.names.length - 1;
                return (
                  <label key={idx} className="pedra-name-field">
                    <span>#{idx + 1}</span>
                    <input
                      ref={(el) => {
                        nameInputRefs.current[idx] = el;
                      }}
                      type="text"
                      value={name}
                      maxLength={32}
                      placeholder={`Participante ${idx + 1}`}
                      onChange={(e) => onSetName(idx, e.target.value)}
                      onKeyDown={(e) => {
                        if (tvMode || e.key !== 'Enter') return;
                        e.preventDefault();
                        if (isLast) {
                          onShuffleOrder();
                        } else {
                          nameInputRefs.current[idx + 1]?.focus();
                          nameInputRefs.current[idx + 1]?.select();
                        }
                      }}
                      disabled={tvMode}
                    />
                    {!tvMode && onRemoveParticipant && pedra.names.length > 2 && (
                      <button
                        type="button"
                        className="pedra-name-remove-btn"
                        onClick={() => onRemoveParticipant(idx)}
                        title={`Remover Participante ${idx + 1}`}
                        aria-label={`Remover Participante ${idx + 1}`}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </label>
                );
              })}
            </div>

            {!tvMode && (
              <div className="pedra-names-footer" style={{ gap: 10, flexWrap: 'wrap' }}>
                {onAddParticipant && (
                  <button
                    type="button"
                    className="ghost-btn"
                    disabled={pedra.names.length >= PEDRA_COUNT_MAX}
                    onClick={() => {
                      const nextIdx = pedra.names.length;
                      onAddParticipant('');
                      window.setTimeout(() => {
                        nameInputRefs.current[nextIdx]?.focus();
                      }, 40);
                    }}
                    title="Adicionar mais um ganhador na Pedra Maior"
                  >
                    <UserPlus size={16} />
                    <span>+ Adicionar Ganhador ({pedra.names.length}/{PEDRA_COUNT_MAX})</span>
                  </button>
                )}
                <button
                  type="button"
                  className="primary-gold-btn primary-gold-btn--lg"
                  onClick={() => {
                    onShuffleOrder();
                  }}
                >
                  <Shuffle size={18} />
                  <span>🎲 Sortear Ordem Aleatória</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* STEP 3: RANDOMIZED ORDER REVEAL */}
        {pedra.step === 'order' && (
          <div className="pedra-names-step">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                padding: '14px 18px',
                borderRadius: 'var(--radius-lg)',
                background: isShuffling
                  ? 'linear-gradient(135deg, rgba(37, 99, 235, 0.24), rgba(244, 201, 102, 0.14))'
                  : 'linear-gradient(135deg, rgba(244, 201, 102, 0.16), rgba(15, 23, 42, 0.72))',
                border: `1px solid ${isShuffling ? 'rgba(96, 165, 250, 0.6)' : 'var(--border-gold)'}`,
                transition: 'all 0.25s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: isShuffling
                      ? 'linear-gradient(135deg, #60a5fa, #2563eb)'
                      : 'linear-gradient(135deg, var(--gold-light), var(--gold-main))',
                    color: isShuffling ? '#ffffff' : '#080d1a',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Shuffle size={22} className={isShuffling ? 'spin-anim' : ''} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', color: '#ffffff' }}>
                    {isShuffling
                      ? 'Embaralhando ordem aleatória...'
                      : 'Ordem Sorteada para a Pedra Maior'}
                  </h3>
                  <span style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                    {isShuffling
                      ? 'Definindo quem gira o globo primeiro...'
                      : `Todos os ${pedra.names.length} participantes estão em ordem justa e aleatória.`}
                  </span>
                </div>
              </div>

              {!isShuffling && (
                <span className="pedra-leader-pill">
                  <Sparkles size={13} /> Ordem Confirmada
                </span>
              )}
            </div>

            <div
              className="pedra-names-grid-scroll"
              style={{
                gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
                gap: 12,
              }}
            >
              {displayedOrderNames.map((name, idx) => {
                const isHighlighted =
                  isShuffling && idx === shuffleTick % Math.max(1, displayedOrderNames.length);
                const isFirst = !isShuffling && idx === 0;

                return (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '12px 14px',
                      borderRadius: 14,
                      background: isHighlighted
                        ? 'rgba(59, 130, 246, 0.25)'
                        : isFirst
                        ? 'linear-gradient(135deg, rgba(244, 201, 102, 0.2), rgba(15, 23, 42, 0.85))'
                        : 'rgba(6, 10, 22, 0.78)',
                      border: `1.5px solid ${
                        isHighlighted
                          ? '#60a5fa'
                          : isFirst
                          ? 'var(--gold-main)'
                          : 'var(--border-subtle)'
                      }`,
                      transform: isHighlighted ? 'scale(1.02)' : 'scale(1)',
                      transition: 'transform 0.08s ease, border-color 0.12s ease, background 0.12s ease',
                    }}
                  >
                    <span
                      style={{
                        minWidth: 42,
                        height: 42,
                        borderRadius: 12,
                        display: 'grid',
                        placeItems: 'center',
                        fontWeight: 900,
                        fontSize: '1.02rem',
                        background: isFirst
                          ? 'linear-gradient(135deg, var(--gold-light), var(--gold-main))'
                          : 'rgba(244, 201, 102, 0.14)',
                        color: isFirst ? '#080d1a' : 'var(--gold-light)',
                        border: isFirst ? 'none' : '1px solid rgba(244, 201, 102, 0.35)',
                        flexShrink: 0,
                      }}
                    >
                      {idx + 1}º
                    </span>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: '0.74rem',
                          fontWeight: 800,
                          letterSpacing: '0.06em',
                          textTransform: 'uppercase',
                          color: isFirst ? 'var(--gold-light)' : 'var(--text-muted)',
                        }}
                      >
                        {idx + 1}º a sortear
                      </div>
                      <strong
                        style={{
                          display: 'block',
                          fontSize: '1.05rem',
                          color: '#ffffff',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {idx + 1}º a sortear — {name}
                      </strong>
                    </div>
                  </div>
                );
              })}
            </div>

            {!tvMode && (
              <div
                className="pedra-names-footer"
                style={{
                  gap: 12,
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="ghost-btn"
                    disabled={isShuffling}
                    onClick={() => {
                      onGoBack();
                    }}
                  >
                    <ArrowLeft size={16} />
                    <span>Editar Nomes</span>
                  </button>

                  <button
                    type="button"
                    className="ghost-btn"
                    disabled={isShuffling}
                    onClick={handleReshuffleClick}
                  >
                    <Shuffle size={16} />
                    <span>🎲 Reembaralhar</span>
                  </button>

                  {onAddParticipant && (
                    <button
                      type="button"
                      className="ghost-btn"
                      disabled={isShuffling || pedra.names.length >= PEDRA_COUNT_MAX}
                      onClick={() => onAddParticipant()}
                    >
                      <UserPlus size={16} />
                      <span>+ Adicionar Ganhador</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  className="primary-gold-btn primary-gold-btn--lg"
                  disabled={isShuffling}
                  onClick={() => {
                    onStartDrawPhase();
                  }}
                >
                  <Sparkles size={18} />
                  <span>Iniciar Sorteio da Pedra Maior</span>
                  <ArrowRight size={18} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* STEP 4: LIVE 3D DRAW */}
        {pedra.step === 'draw' && (
          <div className="pedra-draw-layout">
            {/* Left: 3D Globe + Active Ball Readout + Winner / Tie Banner */}
            <div className="pedra-stage-col">
              <div className="pedra-globe-box">
                <BingoGlobeCanvas
                  remainingNumbers={pedra.remaining}
                  currentNumber={pedra.last_number}
                  theme={globeTheme}
                  isDrawing={isDrawing}
                  pendingNumber={pendingNumber}
                  spinDuration={pedraSpinDuration}
                  onPhaseChange={handlePhaseChange}
                  onSpinIntensity={handleSpinIntensity}
                  onRevealComplete={tvMode ? undefined : onRevealComplete}
                  compact
                />
              </div>

              {/* Result / Turn Status Banner */}
              <div className="pedra-status-card">
                {status.winnerIndex !== null && winnerName !== null ? (
                  <div className="pedra-winner-banner" style={{ flexWrap: 'wrap', gap: 14 }}>
                    <div className="pedra-winner-crown">
                      <Trophy size={28} />
                    </div>
                    <div className="pedra-winner-info" style={{ flex: 1, minWidth: 220 }}>
                      <span className="pedra-winner-kicker">
                        🏆 MAIOR PEDRA CONFIRMADA
                        {totalPrizes > 1 ? ` • PRÊMIO ${currentPrizeIndex} DE ${totalPrizes}` : ''}!
                      </span>
                      <strong>
                        Parabéns, {winnerName}! Você ganhou o {totalPrizes === 1 ? 'prêmio único' : `prêmio ${currentPrizeIndex}`}!
                      </strong>
                      <small>
                        Pedra vencedora:{' '}
                        {status.highestNumber !== null
                          ? formatBallCalloutPt(status.highestNumber)
                          : ''}
                      </small>
                    </div>

                    {!tvMode && (hasMorePrizes ? onConfirmPrizeAndContinue : onFinishRoundAndSetupNext) && (
                      <button
                        type="button"
                        className="primary-gold-btn primary-gold-btn--lg"
                        onClick={() => {
                          audioEngine.playClick();
                          if (hasMorePrizes) {
                            onConfirmPrizeAndContinue?.();
                          } else {
                            onFinishRoundAndSetupNext?.();
                          }
                        }}
                      >
                        {hasMorePrizes ? (
                          <>
                            <CheckCircle2 size={18} />
                            <span>
                              Confirmar Prêmio {currentPrizeIndex} → Próximo Prêmio (
                              {currentPrizeIndex + 1}/{totalPrizes})
                            </span>
                          </>
                        ) : (
                          <>
                            <Trophy size={18} />
                            <span>Encerrar Rodada → Configurar Próxima Rodada</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                ) : status.isTie ? (
                  <div className="pedra-tie-banner">
                    <div className="pedra-tie-info">
                      <span className="pedra-tie-kicker">
                        <Swords size={16} /> EMPATE NA LIDERANÇA!
                      </span>
                      <strong>
                        {status.tiedWinners.map((i) => `${i + 1}º ${pedra.names[i]}`).join(' • ')}
                      </strong>
                      <small>
                        Empatados com a bola{' '}
                        {status.highestNumber !== null
                          ? `${numberToLetter(status.highestNumber)}-${String(status.highestNumber).padStart(2, '0')}`
                          : ''}
                      </small>
                    </div>
                    {!tvMode && (
                      <button
                        type="button"
                        className="primary-gold-btn"
                        onClick={onStartTieBreaker}
                      >
                        <Swords size={16} />
                        <span>Desempatar Empatados</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="pedra-turn-row">
                    <div className="pedra-turn-meta">
                      <span className="pedra-turn-kicker">
                        {isDrawing ? 'SORTEANDO PEDRA' : 'VEZ DE SORTEAR'}
                      </span>
                      <strong className="pedra-turn-name">
                        {activePlayerIdx !== null && activePlayerName
                          ? `${isDrawing ? 'Sorteando para' : 'Vez de'}: ${activePlayerIdx + 1}º — ${activePlayerName}`
                          : '—'}
                      </strong>
                    </div>

                    {lastNum !== null && lastLetter && lastPalette && !isDrawing && (
                      <div className="pedra-last-chip">
                        <span>Última</span>
                        <strong
                          style={{
                            background: `linear-gradient(145deg, ${lastPalette.light}, ${lastPalette.primary}, ${lastPalette.dark})`,
                            color: lastPalette.text,
                          }}
                        >
                          {lastLetter}-{String(lastNum).padStart(2, '0')}
                        </strong>
                      </div>
                    )}

                    {!tvMode && status.nextIndex !== null && (
                      <button
                        type="button"
                        className="primary-gold-btn primary-gold-btn--lg"
                        disabled={isDrawing}
                        onClick={onDrawNext}
                      >
                        <Sparkles size={18} />
                        <span>{isDrawing ? 'Sorteando...' : 'Sortear Pedra'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Scrollable Participant Standings (handles up to 30 cleanly) */}
            <aside className="pedra-list-col" aria-label="Placar de Participantes">
              <div className="pedra-list-head" style={{ gap: 8, flexWrap: 'wrap' }}>
                <strong>Ordem & Placar ({status.activeIndices.length})</strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {!tvMode && onAddParticipant && pedra.names.length < PEDRA_COUNT_MAX && (
                    <button
                      type="button"
                      className="ghost-btn ghost-btn--sm"
                      disabled={isDrawing}
                      onClick={() => setAddingInline((v) => !v)}
                      title="Incluir mais um ganhador neste desempate"
                    >
                      <UserPlus size={14} />
                      <span>+ Ganhador</span>
                    </button>
                  )}
                  {status.highestNumber !== null && (
                    <span className="pedra-leader-pill">
                      <Crown size={14} /> Maior: {numberToLetter(status.highestNumber)}-
                      {String(status.highestNumber).padStart(2, '0')}
                    </span>
                  )}
                </div>
              </div>

              {!tvMode && addingInline && onAddParticipant && (
                <form
                  className="pedra-inline-add"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (isDrawing) return;
                    onAddParticipant(inlineName);
                    setInlineName('');
                    setAddingInline(false);
                  }}
                >
                  <input
                    type="text"
                    className="studio-input"
                    maxLength={32}
                    autoFocus
                    value={inlineName}
                    onChange={(e) => setInlineName(e.target.value)}
                    placeholder={`Nome do #${pedra.names.length + 1} (opcional)`}
                  />
                  <button type="submit" className="primary-gold-btn" style={{ padding: '7px 12px' }}>
                    <Plus size={15} />
                    <span>Incluir</span>
                  </button>
                </form>
              )}

              <div className="pedra-participants-scroll">
                {pedra.names.map((name, idx) => {
                  const isActiveInRound = status.activeIndices.includes(idx);
                  const val = pedra.results[idx];
                  const isLeader = status.leaderIndices.includes(idx);
                  const isWinner = status.winnerIndex === idx;
                  const isCurrentTurn = activePlayerIdx === idx && !status.allDrawn;
                  const letter = val !== null ? numberToLetter(val) : null;
                  const palette = letter ? COLUMN_COLORS[letter] : null;

                  return (
                    <div
                      key={idx}
                      className={[
                        'pedra-player-row',
                        !isActiveInRound ? 'is-eliminated' : '',
                        isCurrentTurn ? 'is-current-turn' : '',
                        isLeader ? 'is-leader' : '',
                        isWinner ? 'is-winner' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      <span
                        className="pedra-player-rank"
                        style={{
                          minWidth: 30,
                          color: isCurrentTurn
                            ? '#93c5fd'
                            : isWinner || isLeader
                            ? 'var(--gold-light)'
                            : undefined,
                        }}
                      >
                        {idx + 1}º
                      </span>
                      <div className="pedra-player-name-wrap">
                        <strong>{name}</strong>
                        {isWinner && <span className="pedra-tag pedra-tag--winner">🏆 Campeão</span>}
                        {!isWinner && isCurrentTurn && (
                          <span
                            className="pedra-tag"
                            style={{
                              background: 'rgba(59, 130, 246, 0.25)',
                              color: '#93c5fd',
                            }}
                          >
                            {isDrawing ? 'Sorteando...' : 'Sua vez'}
                          </span>
                        )}
                        {!isWinner && isLeader && isActiveInRound && (
                          <span className="pedra-tag pedra-tag--leader">
                            <Crown size={11} /> Líder
                          </span>
                        )}
                        {!isActiveInRound && <span className="pedra-tag">Rodada anterior</span>}
                      </div>

                      <div className="pedra-player-ball">
                        {val !== null && letter && palette ? (
                          <span
                            className="pedra-result-ball"
                            style={{
                              background: `radial-gradient(circle at 30% 25%, ${palette.light}, ${palette.primary} 60%, ${palette.dark})`,
                              color: palette.text,
                            }}
                          >
                            <small>{letter}</small>
                            <strong>{String(val).padStart(2, '0')}</strong>
                          </span>
                        ) : (
                          <span className="pedra-pending-slot">
                            {isCurrentTurn && isDrawing ? '...' : '—'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
};
