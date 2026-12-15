import React, { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Grid3X3,
  Play,
  QrCode,
  Sparkles,
  Trophy,
  User,
  Users,
  XCircle,
} from 'lucide-react';
import { audioEngine } from '../audio';
import {
  AnnouncementKey,
  BingoPatternId,
  COLUMN_COLORS,
  GameMode,
  IssuedCardBatch,
  numberToLetter,
  PEDRA_COUNT_MAX,
  WinnerRecord,
} from '../types';
import {
  formatActivePatternsSummary,
  normalizeActivePatterns,
} from '../utils/patterns';
import { CameraCardScanner } from './CameraCardScanner';
import { CardCodeVerifier } from './CardCodeVerifier';
import { ManualPhysicalCardChecker } from './ManualPhysicalCardChecker';

interface BingoOverlayProps {
  open: boolean;
  drawn: number[];
  patternId: BingoPatternId;
  activePatterns?: BingoPatternId[];
  customPattern: boolean[][];
  cardBatch?: IssuedCardBatch;
  gameMode?: GameMode;
  naLoucaTarget?: number;
  roundNumber?: number;
  currentPrizeIndex?: number;
  totalPrizes?: number;
  prizeConfirmed: boolean;
  onCardConfirmed?: () => void;
  onContinue: () => void;
  onDismissKeepPlaying?: () => void;
  onConfirmPrizeAndContinue: () => void;
  onStartPedraForWinners: (winnerCount: number) => void;
  onRecordWinner?: (input: Omit<WinnerRecord, 'id' | 'at'>) => void;
  tvMode?: boolean;
}

type WizardStep =
  | 'celebration'
  | 'single_verify'
  | 'multi_count'
  | 'multi_verify'
  | 'multi_summary';

type InputMode = 'code' | 'camera' | 'manual';
type CardVerdict = 'valid' | 'invalid' | null;

function clampParticipantCount(raw: string): number {
  const parsed = parseInt(raw.replace(/[^0-9]/g, ''), 10);
  if (Number.isNaN(parsed)) return 2;
  return Math.max(2, Math.min(PEDRA_COUNT_MAX, parsed));
}

export const BingoOverlay: React.FC<BingoOverlayProps> = ({
  open,
  drawn,
  patternId,
  activePatterns,
  customPattern,
  cardBatch,
  gameMode = 'normal',
  naLoucaTarget = 5,
  roundNumber = 1,
  currentPrizeIndex = 1,
  totalPrizes = 1,
  prizeConfirmed,
  onCardConfirmed,
  onContinue,
  onDismissKeepPlaying,
  onConfirmPrizeAndContinue,
  onStartPedraForWinners,
  onRecordWinner,
  tvMode = false,
}) => {
  const [step, setStep] = useState<WizardStep>('celebration');
  const [inputMode, setInputMode] = useState<InputMode>(cardBatch?.enabled ? 'code' : 'camera');
  const [multiCountText, setMultiCountText] = useState('2');
  const [multiCount, setMultiCount] = useState(2);
  const [cardIndex, setCardIndex] = useState(0);
  const [results, setResults] = useState<CardVerdict[]>([]);
  const [winnerNameInput, setWinnerNameInput] = useState('');
  const [winnerCardInput, setWinnerCardInput] = useState('');

  useEffect(() => {
    if (open) return;
    setStep('celebration');
    setInputMode(cardBatch?.enabled ? 'code' : 'camera');
    setMultiCountText('2');
    setMultiCount(2);
    setCardIndex(0);
    setResults([]);
    setWinnerNameInput('');
    setWinnerCardInput('');
  }, [open]);

  useEffect(() => {
    if (!open || !prizeConfirmed) return;
    confetti({
      particleCount: 140,
      spread: 100,
      origin: { y: 0.65 },
      colors: ['#f7d066', '#fbbf24', '#1d74e8', '#2b9e4b', '#ffffff'],
      zIndex: 2000,
    });
  }, [open, prizeConfirmed]);

  const normalizedPatterns = useMemo(
    () => normalizeActivePatterns(activePatterns, patternId),
    [activePatterns, patternId]
  );
  const patternSummary = useMemo(
    () =>
      gameMode === 'na_louca'
        ? `${naLoucaTarget} na Louca (qualquer posição)`
        : gameMode === 'pe_frio'
          ? 'Pé Frio (0 acertos)'
          : formatActivePatternsSummary(normalizedPatterns),
    [gameMode, naLoucaTarget, normalizedPatterns]
  );
  const drawnCount = drawn.length;
  const lastNumber = drawnCount > 0 ? drawn[drawnCount - 1] : null;
  const lastLetter = lastNumber !== null ? numberToLetter(lastNumber) : null;
  const lastPalette = lastLetter ? COLUMN_COLORS[lastLetter] : null;

  const parsedMultiCount = useMemo(() => clampParticipantCount(multiCountText), [multiCountText]);

  const validCardsCount = useMemo(
    () => results.filter((verdict) => verdict === 'valid').length,
    [results]
  );

  const verifiedCardsCount = useMemo(
    () => results.filter((verdict) => verdict !== null).length,
    [results]
  );

  if (!open) return null;

  const handleStartSingleVerify = () => {
    audioEngine.playClick();
    setInputMode(cardBatch?.enabled ? 'code' : 'camera');
    setStep('single_verify');
  };

  const handleOpenMultiCount = () => {
    audioEngine.playClick();
    setStep('multi_count');
  };

  const handleStartMultiVerify = () => {
    const count = clampParticipantCount(multiCountText);
    audioEngine.playClick();
    setMultiCountText(String(count));
    setMultiCount(count);
    setCardIndex(0);
    setResults(Array<CardVerdict>(count).fill(null));
    setInputMode(cardBatch?.enabled ? 'code' : 'camera');
    setStep('multi_verify');
  };

  const handleCardDecision = (verdict: 'valid' | 'invalid') => {
    audioEngine.playClick();
    const nextResults = [...results];
    nextResults[cardIndex] = verdict;
    setResults(nextResults);

    // Advance sequentially to the next card, or find any remaining unchecked card
    if (cardIndex + 1 < multiCount && nextResults[cardIndex + 1] === null) {
      setCardIndex(cardIndex + 1);
      return;
    }

    const nextPendingIdx = nextResults.findIndex((item) => item === null);
    if (nextPendingIdx !== -1) {
      setCardIndex(nextPendingIdx);
      return;
    }

    setStep('multi_summary');
  };

  const hasMorePrizes = currentPrizeIndex < totalPrizes;
  const prizeBannerText =
    totalPrizes <= 1
      ? '🏆 PRÊMIO ÚNICO'
      : `🏆 PRÊMIO ${currentPrizeIndex} DE ${totalPrizes}`;
  const prizeShortLabel =
    totalPrizes <= 1
      ? 'Prêmio Único'
      : `Prêmio ${currentPrizeIndex} de ${totalPrizes}`;
  const winnerMessage = `Parabéns, você ganhou o ${totalPrizes === 1 ? 'prêmio único' : `prêmio ${currentPrizeIndex}`}!`;

  const handleFalseAlarm = () => {
    audioEngine.playClick();
    void audioEngine.speakAnnouncement('prize_not_won').catch(() => {});
    onContinue();
  };

  const handleDismissAfterMultiWinners = () => {
    audioEngine.playClick();
    (onDismissKeepPlaying ?? onContinue)();
  };

  const handleConfirmedCard = () => {
    onCardConfirmed?.();
    audioEngine.playBingoFanfare();
    let key: AnnouncementKey | null = null;
    if (totalPrizes <= 1) {
      key = 'prize_won_unico';
    } else if (currentPrizeIndex >= 1 && currentPrizeIndex <= 10) {
      key = `prize_won_${String(currentPrizeIndex).padStart(2, '0')}` as AnnouncementKey;
    }
    if (key) {
      void audioEngine.speakAnnouncement(key).catch(() => {});
    } else {
      void audioEngine.speakText(winnerMessage).catch(() => {});
    }
  };

  const handleStartPedraClick = () => {
    audioEngine.playClick();
    onStartPedraForWinners(validCardsCount);
  };

  if (prizeConfirmed) {
    const handleFinishPrize = () => {
      if (onRecordWinner && winnerNameInput.trim()) {
        onRecordWinner({
          roundNumber,
          prizeIndex: currentPrizeIndex,
          prizeTitle: prizeShortLabel,
          winnerName: winnerNameInput.trim(),
          ...(winnerCardInput.trim() ? { cardCode: winnerCardInput.trim() } : {}),
          patternSummary,
          ballsCount: drawnCount,
        });
      }
      onConfirmPrizeAndContinue();
    };

    return (
      <div className="fullscreen-overlay bingo-overlay" role="dialog" aria-modal="true" aria-label="Prêmio confirmado">
        <div className="bingo-stage">
          <div className="bingo-trophy-badge"><Trophy size={48} /></div>
          <h1>{winnerMessage}</h1>
          <p className="bingo-subtitle">Rodada {roundNumber}</p>
          {!tvMode && onRecordWinner && (
            <div className="bingo-winner-capture">
              <input
                type="text"
                className="studio-input"
                maxLength={80}
                value={winnerNameInput}
                onChange={(e) => setWinnerNameInput(e.target.value)}
                placeholder="Nome do ganhador para o Mural (opcional)"
              />
              <input
                type="text"
                className="studio-input"
                maxLength={24}
                style={{ width: 150 }}
                value={winnerCardInput}
                onChange={(e) => setWinnerCardInput(e.target.value)}
                placeholder="Cartela # (opc.)"
              />
            </div>
          )}
          {!tvMode && <button type="button" className="primary-gold-btn primary-gold-btn--lg" onClick={handleFinishPrize}>
            <ArrowRight size={18} />
            <span>{hasMorePrizes ? `Continuar para o Prêmio ${currentPrizeIndex + 1}` : 'Configurar próxima rodada'}</span>
          </button>}
        </div>
      </div>
    );
  }

  // =========================================================================
  // TV BROADCAST MODE — Clean celebration screen without operator controls
  // =========================================================================
  if (tvMode) {
    return (
      <div
        className="fullscreen-overlay bingo-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Celebração BINGO"
      >
        <div className="bingo-stage">
          <div className="bingo-rays" aria-hidden="true" />

          <div className="bingo-trophy-badge">
            <Trophy size={48} />
          </div>

          <span className="bingo-event-kicker">
            Rodada {roundNumber} • {patternSummary}
          </span>

          <h1 className="bingo-hero-title">
            <Sparkles size={42} className="bingo-sparkle-icon" />
            <span>BINGO!</span>
            <Sparkles size={42} className="bingo-sparkle-icon" />
          </h1>

          <div
            className="prize-pill-badge"
            style={{
              marginBottom: 14,
              padding: '8px 20px',
              fontSize: 'clamp(1rem, 1.5vw, 1.3rem)',
              fontWeight: 900,
              letterSpacing: '0.08em',
            }}
          >
            <span>{prizeBannerText}</span>
          </div>

          <p className="bingo-subtitle">
            Conferindo cartela(s)... • <strong>{drawnCount}</strong>{' '}
            {drawnCount === 1 ? 'bola sorteada' : 'bolas sorteadas'}
          </p>

          {lastNumber !== null && lastLetter && lastPalette && (
            <div className="bingo-last-ball-chip">
              <span>Última bola</span>
              <strong
                style={{
                  background: `linear-gradient(145deg, ${lastPalette.light}, ${lastPalette.primary}, ${lastPalette.dark})`,
                  color: lastPalette.text,
                }}
              >
                {lastLetter}-{String(lastNumber).padStart(2, '0')}
              </strong>
            </div>
          )}

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 22px',
              borderRadius: 999,
              background: 'rgba(244, 201, 102, 0.16)',
              border: '1px solid rgba(244, 201, 102, 0.45)',
              color: '#fde68a',
              fontWeight: 800,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              fontSize: '0.92rem',
            }}
          >
            <Sparkles size={16} />
            <span>Aguardando validação oficial</span>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STEP 1: CELEBRATION + "QUANTAS PESSOAS BATERAM BINGO?"
  // =========================================================================
  if (step === 'celebration') {
    return (
      <div
        className="fullscreen-overlay bingo-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Celebração BINGO — Conferência"
        style={{ overflowY: 'auto', padding: '20px 16px' }}
      >
        <div className="bingo-stage" style={{ maxWidth: 860, width: '100%' }}>
          <div className="bingo-rays" aria-hidden="true" />

          <div className="bingo-trophy-badge" style={{ width: 84, height: 84, marginBottom: 14 }}>
            <Trophy size={42} />
          </div>

          <span className="bingo-event-kicker">
            Rodada {roundNumber} • Padrão ativo: {patternSummary}
          </span>

          <h1 className="bingo-hero-title" style={{ marginBottom: 10 }}>
            <Sparkles size={38} className="bingo-sparkle-icon" />
            <span>BINGO!</span>
            <Sparkles size={38} className="bingo-sparkle-icon" />
          </h1>

          <div
            className="prize-pill-badge"
            style={{
              position: 'relative',
              marginBottom: 14,
              padding: '7px 18px',
              fontSize: '0.96rem',
              fontWeight: 900,
              letterSpacing: '0.07em',
            }}
          >
            <span>{prizeBannerText}</span>
          </div>

          <div
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 22,
            }}
          >
            <span
              style={{
                padding: '6px 14px',
                borderRadius: 999,
                background: 'rgba(255, 255, 255, 0.07)',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                color: '#cbd5e1',
                fontSize: '0.9rem',
                fontWeight: 700,
              }}
            >
              <strong>{drawnCount}</strong> {drawnCount === 1 ? 'bola sorteada' : 'bolas sorteadas'}
            </span>

            {lastNumber !== null && lastLetter && lastPalette && (
              <div className="bingo-last-ball-chip" style={{ marginBottom: 0 }}>
                <span>Última bola</span>
                <strong
                  style={{
                    background: `linear-gradient(145deg, ${lastPalette.light}, ${lastPalette.primary}, ${lastPalette.dark})`,
                    color: lastPalette.text,
                  }}
                >
                  {lastLetter}-{String(lastNumber).padStart(2, '0')}
                </strong>
              </div>
            )}
          </div>

          <h2
            style={{
              position: 'relative',
              margin: '0 0 18px',
              fontSize: 'clamp(1.25rem, 2.2vw, 1.7rem)',
              fontWeight: 800,
              color: '#ffffff',
            }}
          >
            Quantas pessoas bateram BINGO?
          </h2>

          <div
            style={{
              position: 'relative',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: 16,
              width: '100%',
              maxWidth: 700,
              marginBottom: 20,
            }}
          >
            <button
              type="button"
              className="bingo-cta bingo-cta--gold"
              onClick={handleStartSingleVerify}
              style={{
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                padding: '22px 24px',
                borderRadius: 18,
                gap: 8,
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: '1.15rem' }}>
                <User size={24} />
                <span>👤 Apenas 1 Pessoa</span>
              </div>
              <small style={{ fontSize: '0.84rem', fontWeight: 700, opacity: 0.85 }}>
                Conferir pela câmera ou pelo quadro de sorteados
              </small>
            </button>

            <button
              type="button"
              className="bingo-cta"
              onClick={handleOpenMultiCount}
              style={{
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                padding: '22px 24px',
                borderRadius: 18,
                gap: 8,
                border: '1px solid rgba(96, 165, 250, 0.55)',
                background: 'linear-gradient(135deg, rgba(37, 99, 235, 0.9), rgba(29, 78, 216, 0.92))',
                color: '#ffffff',
                boxShadow: '0 12px 32px rgba(37, 99, 235, 0.38)',
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: '1.12rem' }}>
                <Users size={24} />
                <span>👥 Mais de 1 Pessoa (Possível Pedra Maior)</span>
              </div>
              <small style={{ fontSize: '0.84rem', fontWeight: 600, opacity: 0.9 }}>
                Conferir cada cartela em sequência e desempatar
              </small>
            </button>
          </div>

          <button
            type="button"
            className="ghost-btn"
            onClick={handleFalseAlarm}
            style={{
              position: 'relative',
              opacity: 0.85,
              padding: '10px 18px',
            }}
          >
            <Play size={15} />
            <span>Alarme Falso — Continuar Jogo</span>
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STEP 2A: SINGLE PHYSICAL CARD VERIFICATION
  // =========================================================================
  if (step === 'single_verify') {
    return (
      <div
        className="fullscreen-overlay pedra-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Conferir Cartela Física"
      >
        <div className="pedra-shell" style={{ maxWidth: 1380 }}>
          <header className="pedra-header" style={{ flexWrap: 'wrap' }}>
            <div className="pedra-title-wrap">
              <div
                className="pedra-badge-icon"
                style={{ background: 'linear-gradient(135deg, #fde68a, #d99b1e)', color: '#080d1a' }}
              >
                <Trophy size={20} />
              </div>
              <div>
                <h2>Conferir Cartela Física — {prizeShortLabel}</h2>
                <span>
                  Rodada {roundNumber} • Padrão: <strong>{patternSummary}</strong> • {drawnCount}{' '}
                  {drawnCount === 1 ? 'bola sorteada' : 'bolas sorteadas'}
                </span>
              </div>
            </div>

            <div className="pedra-header-actions" style={{ flexWrap: 'wrap' }}>
              <div
                role="tablist"
                aria-label="Modo de leitura da cartela"
                style={{
                  display: 'inline-flex',
                  gap: 6,
                  padding: 4,
                  borderRadius: 12,
                  background: 'rgba(6, 10, 22, 0.7)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'code'}
                  className={`modal-tab-btn ${inputMode === 'code' ? 'is-active' : ''}`}
                  onClick={() => {
                    audioEngine.playClick();
                    setInputMode('code');
                  }}
                >
                  <QrCode size={15} />
                  <span>⚡ ID / QR Code</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'camera'}
                  className={`modal-tab-btn ${inputMode === 'camera' ? 'is-active' : ''}`}
                  onClick={() => {
                    audioEngine.playClick();
                    setInputMode('camera');
                  }}
                >
                  <Camera size={15} />
                  <span>📷 Câmera (OCR)</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'manual'}
                  className={`modal-tab-btn ${inputMode === 'manual' ? 'is-active' : ''}`}
                  onClick={() => {
                    audioEngine.playClick();
                    setInputMode('manual');
                  }}
                >
                  <Grid3X3 size={15} />
                  <span>Conferência manual</span>
                </button>
              </div>

              <button
                type="button"
                className="ghost-btn"
                onClick={() => {
                  audioEngine.playClick();
                  setStep('celebration');
                }}
              >
                <ArrowLeft size={16} />
                <span>Voltar</span>
              </button>
            </div>
          </header>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              padding: 16,
              borderRadius: 'var(--radius-lg)',
              background: 'var(--bg-panel)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {inputMode === 'code' ? (
              <CardCodeVerifier
                key="single-code"
                drawn={drawn}
                patternId={normalizedPatterns[0]}
                activePatterns={normalizedPatterns}
                customPattern={customPattern}
                defaultSeed={cardBatch?.seed || 'BINGO-2026'}
                cardsPerCombo={cardBatch?.cardsPerCombo ?? 1}
                batchStartId={cardBatch?.startId ?? 1}
                gameMode={gameMode}
                naLoucaTarget={naLoucaTarget}
                onVerdict={(verdict) => {
                  if (verdict === 'valid') handleConfirmedCard();
                  else handleFalseAlarm();
                }}
              />
            ) : inputMode === 'camera' ? (
              <CameraCardScanner
                key="single-camera"
                onOpenManual={() => setInputMode('manual')}
                drawn={drawn}
                patternId={normalizedPatterns[0]}
                activePatterns={normalizedPatterns}
                customPattern={customPattern}
                gameMode={gameMode}
                naLoucaTarget={naLoucaTarget}
              />
            ) : (
              <ManualPhysicalCardChecker
                key="single-manual"
                drawn={drawn}
                patternId={normalizedPatterns[0]}
                activePatterns={normalizedPatterns}
                customPattern={customPattern}
                gameMode={gameMode}
                naLoucaTarget={naLoucaTarget}
              />
            )}
          </div>

          <footer
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              padding: '12px 16px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-panel)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <button type="button" className="ghost-btn" onClick={handleFalseAlarm}>
              <XCircle size={18} />
              <span>Faltaram números</span>
            </button>
            <button type="button" className="primary-gold-btn primary-gold-btn--lg" onClick={handleConfirmedCard}>
              <CheckCircle2 size={18} />
              <span>Conferida</span>
            </button>
          </footer>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STEP 2B: MULTI-WINNER COUNT SELECTION
  // =========================================================================
  if (step === 'multi_count') {
    return (
      <div
        className="fullscreen-overlay pedra-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Quantas pessoas bateram BINGO"
      >
        <div className="pedra-shell" style={{ maxWidth: 960 }}>
          <header className="pedra-header">
            <div className="pedra-title-wrap">
              <div className="pedra-badge-icon">
                <Users size={22} />
              </div>
              <div>
                <h2>Conferência Múltipla</h2>
                <span>
                  Padrão: <strong>{patternSummary}</strong> • Conferência
                  sequencial antes da Pedra Maior
                </span>
              </div>
            </div>

            <button
              type="button"
              className="ghost-btn"
              onClick={() => {
                audioEngine.playClick();
                setStep('celebration');
              }}
            >
              <ArrowLeft size={16} />
              <span>Voltar</span>
            </button>
          </header>

          <div className="pedra-step-center">
            <div className="pedra-setup-card" style={{ width: 'min(580px, 94vw)' }}>
              <Users size={40} className="pedra-setup-icon" />
              <h3>Quantas pessoas bateram BINGO?</h3>
              <p>
                Vamos conferir cada cartela uma de cada vez. Se 2 ou mais forem válidas, seguiremos
                direto para a Pedra Maior!
              </p>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'center',
                  gap: 10,
                  marginTop: 6,
                }}
              >
                {[2, 3, 4, 5, 6].map((n) => {
                  const active = parsedMultiCount === n && multiCountText.trim() !== '';
                  return (
                    <button
                      key={n}
                      type="button"
                      className={`quick-num-chip ${active ? 'is-active' : ''}`}
                      onClick={() => {
                        audioEngine.playClick();
                        setMultiCountText(String(n));
                      }}
                      style={{
                        minWidth: 64,
                        height: 54,
                        fontSize: '1.35rem',
                        fontWeight: 900,
                        borderRadius: 14,
                      }}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>

              <div className="pedra-count-input-row" style={{ marginTop: 10 }}>
                <label
                  htmlFor="bingo-multi-count-input"
                  style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 700 }}
                >
                  Ou digite de 2 a {PEDRA_COUNT_MAX}:
                </label>
                <input
                  id="bingo-multi-count-input"
                  type="number"
                  min={2}
                  max={PEDRA_COUNT_MAX}
                  className="pedra-count-input"
                  value={multiCountText}
                  onChange={(e) => setMultiCountText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleStartMultiVerify();
                  }}
                  aria-label="Quantidade de cartelas para conferir"
                />
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                  marginTop: 6,
                  width: '100%',
                }}
              >
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => {
                    audioEngine.playClick();
                    setStep('celebration');
                  }}
                >
                  <ArrowLeft size={16} />
                  <span>Voltar</span>
                </button>

                <button
                  type="button"
                  className="primary-gold-btn primary-gold-btn--lg"
                  onClick={handleStartMultiVerify}
                >
                  <span>Conferir {parsedMultiCount} Cartelas (uma de cada vez)</span>
                  <ArrowRight size={18} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STEP 2C: SEQUENTIAL MULTI-CARD VERIFICATION (CARTELA 1..N)
  // =========================================================================
  if (step === 'multi_verify') {
    const progressPct = multiCount > 0 ? Math.round((verifiedCardsCount / multiCount) * 100) : 0;

    return (
      <div
        className="fullscreen-overlay pedra-overlay"
        role="dialog"
        aria-modal="true"
        aria-label={`Conferindo Cartela ${cardIndex + 1} de ${multiCount}`}
      >
        <div className="pedra-shell" style={{ maxWidth: 1400 }}>
          {/* Header with step counter & Camera/Manual toggle */}
          <header className="pedra-header" style={{ flexWrap: 'wrap' }}>
            <div className="pedra-title-wrap">
              <div
                className="pedra-badge-icon"
                style={{ background: 'linear-gradient(135deg, #fde68a, #d99b1e)', color: '#080d1a' }}
              >
                <strong style={{ fontSize: '1rem', fontWeight: 900 }}>
                  {cardIndex + 1}/{multiCount}
                </strong>
              </div>
              <div>
                <h2>
                  Conferindo Cartela {cardIndex + 1} de {multiCount}
                </h2>
                <span>
                  Padrão: <strong>{patternSummary}</strong> •{' '}
                  {verifiedCardsCount}/{multiCount} conferidas • {validCardsCount}{' '}
                  {validCardsCount === 1 ? 'válida' : 'válidas'}
                </span>
              </div>
            </div>

            <div className="pedra-header-actions" style={{ flexWrap: 'wrap' }}>
              <div
                role="tablist"
                aria-label="Modo de leitura da cartela"
                style={{
                  display: 'inline-flex',
                  gap: 6,
                  padding: 4,
                  borderRadius: 12,
                  background: 'rgba(6, 10, 22, 0.7)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'code'}
                  className={`modal-tab-btn ${inputMode === 'code' ? 'is-active' : ''}`}
                  onClick={() => {
                    audioEngine.playClick();
                    setInputMode('code');
                  }}
                >
                  <QrCode size={15} />
                  <span>⚡ ID / QR Code</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'camera'}
                  className={`modal-tab-btn ${inputMode === 'camera' ? 'is-active' : ''}`}
                  onClick={() => {
                    audioEngine.playClick();
                    setInputMode('camera');
                  }}
                >
                  <Camera size={15} />
                  <span>📷 Câmera (OCR)</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'manual'}
                  className={`modal-tab-btn ${inputMode === 'manual' ? 'is-active' : ''}`}
                  onClick={() => {
                    audioEngine.playClick();
                    setInputMode('manual');
                  }}
                >
                  <Grid3X3 size={15} />
                  <span>Conferência manual</span>
                </button>
              </div>

              <button
                type="button"
                className="ghost-btn"
                onClick={() => {
                  audioEngine.playClick();
                  setStep('multi_count');
                }}
              >
                <ArrowLeft size={16} />
                <span>Voltar</span>
              </button>
            </div>
          </header>

          {/* Progress Bar + Visual Status Pills for every card */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              padding: '10px 14px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-panel)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div
              style={{
                width: '100%',
                height: 6,
                borderRadius: 999,
                background: 'rgba(255, 255, 255, 0.08)',
                overflow: 'hidden',
              }}
              aria-hidden="true"
            >
              <div
                style={{
                  width: `${Math.max(progressPct, Math.round(((cardIndex + 1) / multiCount) * 100))}%`,
                  height: '100%',
                  borderRadius: 999,
                  background: 'linear-gradient(90deg, #f7d066, #22c55e)',
                  transition: 'width 0.25s ease',
                }}
              />
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                overflowX: 'auto',
                paddingBottom: 2,
              }}
            >
              {results.map((verdict, idx) => {
                const isCurrent = idx === cardIndex;
                let bg = 'rgba(255, 255, 255, 0.05)';
                let border = 'rgba(255, 255, 255, 0.14)';
                let color = '#cbd5e1';
                let label = `Cartela ${idx + 1}`;

                if (verdict === 'valid') {
                  bg = 'rgba(34, 197, 94, 0.18)';
                  border = 'rgba(34, 197, 94, 0.65)';
                  color = '#86efac';
                  label = `Cartela ${idx + 1} ✅ Válida`;
                } else if (verdict === 'invalid') {
                  bg = 'rgba(239, 68, 68, 0.16)';
                  border = 'rgba(239, 68, 68, 0.55)';
                  color = '#fca5a5';
                  label = `Cartela ${idx + 1} ❌ Não bateu`;
                } else if (isCurrent) {
                  bg = 'rgba(244, 201, 102, 0.2)';
                  border = 'rgba(244, 201, 102, 0.85)';
                  color = '#fde68a';
                  label = `Cartela ${idx + 1} ⏳ Conferindo...`;
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      audioEngine.playClick();
                      setCardIndex(idx);
                    }}
                    style={{
                      flexShrink: 0,
                      padding: '6px 12px',
                      borderRadius: 999,
                      background: bg,
                      border: `1.5px solid ${border}`,
                      color,
                      fontSize: '0.8rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      boxShadow: isCurrent ? '0 0 14px rgba(244, 201, 102, 0.28)' : 'none',
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Embedded Scanner or Manual Checker (freshly keyed per card & mode) */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              padding: 16,
              borderRadius: 'var(--radius-lg)',
              background: 'var(--bg-panel)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {inputMode === 'code' ? (
              <CardCodeVerifier
                key={`multi-${cardIndex}-code`}
                drawn={drawn}
                patternId={normalizedPatterns[0]}
                activePatterns={normalizedPatterns}
                customPattern={customPattern}
                defaultSeed={cardBatch?.seed || 'BINGO-2026'}
                cardsPerCombo={cardBatch?.cardsPerCombo ?? 1}
                batchStartId={cardBatch?.startId ?? 1}
                gameMode={gameMode}
                naLoucaTarget={naLoucaTarget}
                onVerdict={(verdict) => handleCardDecision(verdict)}
              />
            ) : inputMode === 'camera' ? (
              <CameraCardScanner
                onOpenManual={() => setInputMode('manual')}
                key={`multi-${cardIndex}-camera`}
                drawn={drawn}
                patternId={normalizedPatterns[0]}
                activePatterns={normalizedPatterns}
                customPattern={customPattern}
                gameMode={gameMode}
                naLoucaTarget={naLoucaTarget}
              />
            ) : (
              <ManualPhysicalCardChecker
                key={`multi-${cardIndex}-manual`}
                drawn={drawn}
                patternId={normalizedPatterns[0]}
                activePatterns={normalizedPatterns}
                customPattern={customPattern}
                gameMode={gameMode}
                naLoucaTarget={naLoucaTarget}
              />
            )}
          </div>

          {/* Operator 1-Click Decision Bar */}
          <footer
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              padding: '12px 16px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-panel)',
              border: '1px solid var(--border-gold)',
            }}
          >
            <span style={{ fontSize: '0.9rem', fontWeight: 800, color: '#e2e8f0' }}>
              Veredito da Cartela {cardIndex + 1} de {multiCount}:
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="bingo-cta"
                onClick={() => handleCardDecision('invalid')}
                style={{
                  padding: '12px 22px',
                  background: 'rgba(220, 38, 38, 0.22)',
                  border: '1.5px solid rgba(248, 113, 113, 0.7)',
                  color: '#fecaca',
                }}
              >
                <XCircle size={19} />
                <span>Faltaram números</span>
              </button>

              <button
                type="button"
                className="bingo-cta"
                onClick={() => handleCardDecision('valid')}
                style={{
                  padding: '12px 24px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #4ade80, #16a34a)',
                  color: '#052e16',
                  boxShadow: '0 8px 24px rgba(34, 197, 94, 0.35)',
                }}
              >
                <CheckCircle2 size={19} />
                <span>Conferida</span>
              </button>
            </div>
          </footer>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STEP 2D: MULTI-CARD VERIFICATION SUMMARY
  // =========================================================================
  return (
    <div
      className="fullscreen-overlay pedra-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Resultado da Conferência das Cartelas"
    >
      <div className="pedra-shell" style={{ maxWidth: 960 }}>
        <header className="pedra-header">
          <div className="pedra-title-wrap">
            <div
              className="pedra-badge-icon"
              style={{
                background:
                  validCardsCount >= 2
                    ? 'linear-gradient(135deg, #fde68a, #d99b1e)'
                    : validCardsCount === 1
                    ? 'linear-gradient(135deg, #4ade80, #16a34a)'
                    : 'linear-gradient(135deg, #94a3b8, #475569)',
                color: '#080d1a',
              }}
            >
              <Trophy size={22} />
            </div>
            <div>
              <h2>Resultado da Conferência ({multiCount} Cartelas)</h2>
              <span>
                Padrão: <strong>{patternSummary}</strong> •{' '}
                {validCardsCount} {validCardsCount === 1 ? 'cartela válida' : 'cartelas válidas'}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="ghost-btn"
            onClick={() => {
              audioEngine.playClick();
              setCardIndex(0);
              setStep('multi_verify');
            }}
          >
            <ArrowLeft size={16} />
            <span>Rever Cartelas</span>
          </button>
        </header>

        <div className="pedra-step-center" style={{ overflowY: 'auto' }}>
          <div className="pedra-setup-card" style={{ width: 'min(680px, 95vw)', gap: 18 }}>
            {/* Card badges */}
            <div
              style={{
                width: '100%',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              {results.map((verdict, idx) => {
                const isValid = verdict === 'valid';
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      audioEngine.playClick();
                      setCardIndex(idx);
                      setStep('multi_verify');
                    }}
                    title="Clique para reconferir esta cartela"
                    style={{
                      padding: '8px 14px',
                      borderRadius: 12,
                      background: isValid ? 'rgba(34, 197, 94, 0.16)' : 'rgba(239, 68, 68, 0.14)',
                      border: `1px solid ${isValid ? 'rgba(34, 197, 94, 0.6)' : 'rgba(239, 68, 68, 0.45)'}`,
                      color: isValid ? '#86efac' : '#fca5a5',
                      fontSize: '0.88rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    Cartela {idx + 1}: {isValid ? '✅ Válida' : '❌ Não bateu'}
                  </button>
                );
              })}
            </div>

            {/* Outcome message + Actions */}
            {validCardsCount === 0 && (
              <>
                <XCircle size={44} style={{ color: '#f87171' }} />
                <h3>Nenhuma cartela confirmou BINGO.</h3>
                <p>
                  Todas as {multiCount} cartelas foram descartadas. O jogo pode continuar normalmente
                  de onde parou!
                </p>
                <div className="bingo-actions" style={{ marginTop: 6 }}>
                  <button
                    type="button"
                    className="primary-gold-btn primary-gold-btn--lg"
                    onClick={handleFalseAlarm}
                  >
                    <Play size={18} />
                    <span>Continuar Jogo</span>
                  </button>
                </div>
              </>
            )}

            {validCardsCount === 1 && (
              <>
                <CheckCircle2 size={46} style={{ color: '#4ade80' }} />
                <h3>Apenas 1 cartela confirmou BINGO — temos um único vencedor!</h3>
                <p>{prizeShortLabel}</p>
                <div className="bingo-actions" style={{ marginTop: 6 }}>
                  <button type="button" className="primary-gold-btn primary-gold-btn--lg" onClick={handleConfirmedCard}>
                    <CheckCircle2 size={18} />
                    <span>Conferida</span>
                  </button>
                </div>
              </>
            )}

            {validCardsCount >= 2 && (
              <>
                <Trophy size={48} className="pedra-setup-icon" />
                <h3>
                  🏆 {validCardsCount} cartelas confirmaram BINGO! Vamos desempatar na PEDRA MAIOR!
                </h3>
                <p>
                  A seguir, cadastre os nomes dos {validCardsCount} ganhadores, sorteie a ordem
                  aleatória e gire o globo da Pedra Maior.
                </p>
                <div className="bingo-actions" style={{ marginTop: 6 }}>
                  <button
                    type="button"
                    className="primary-gold-btn primary-gold-btn--lg"
                    onClick={handleStartPedraClick}
                  >
                    <Sparkles size={18} />
                    <span>Cadastrar os {validCardsCount} Nomes para Pedra Maior</span>
                    <ArrowRight size={18} />
                  </button>
                  <button type="button" className="ghost-btn" onClick={handleDismissAfterMultiWinners}>
                    <Play size={16} />
                    <span>Continuar Jogo</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
