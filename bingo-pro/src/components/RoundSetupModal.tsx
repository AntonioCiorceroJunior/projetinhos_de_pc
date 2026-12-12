import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Sparkles, Trophy, X } from 'lucide-react';
import { audioEngine } from '../audio';
import { BingoPatternId } from '../types';
import { BINGO_PATTERNS } from '../utils/patterns';
import { PatternPreview } from './PatternPreview';

export interface RoundSetupModalProps {
  open: boolean;
  roundNumber: number;
  initialPatternId: BingoPatternId;
  initialCustomPattern: boolean[][];
  initialTotalPrizes: number;
  onToggleCustomCell: (row: number, col: number) => void;
  onStartRound: (patternId: BingoPatternId, totalPrizes: number) => void;
  canCancel?: boolean;
  onCancel?: () => void;
}

const QUICK_PRIZE_COUNTS = [1, 2, 3, 4, 5];

function clampPrizeCount(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(20, Math.round(value)));
}

export const RoundSetupModal: React.FC<RoundSetupModalProps> = ({
  open,
  roundNumber,
  initialPatternId,
  initialCustomPattern,
  initialTotalPrizes,
  onToggleCustomCell,
  onStartRound,
  canCancel = false,
  onCancel,
}) => {
  const [selectedPattern, setSelectedPattern] = useState<BingoPatternId>(initialPatternId);
  const [totalPrizes, setTotalPrizes] = useState<number>(() => clampPrizeCount(initialTotalPrizes));
  const [prizeInput, setPrizeInput] = useState<string>(() => String(clampPrizeCount(initialTotalPrizes)));

  useEffect(() => {
    if (!open) return;
    const clamped = clampPrizeCount(initialTotalPrizes);
    setSelectedPattern(initialPatternId);
    setTotalPrizes(clamped);
    setPrizeInput(String(clamped));
  }, [open, roundNumber, initialPatternId, initialTotalPrizes]);

  const prizePreviewText = useMemo(() => {
    if (totalPrizes <= 1) {
      return 'Prêmio Único';
    }
    if (totalPrizes <= 6) {
      return Array.from({ length: totalPrizes }, (_, i) => `Prêmio ${i + 1}`).join(' → ');
    }
    return `Prêmio 1 → Prêmio 2 → Prêmio 3 → … → Prêmio ${totalPrizes}`;
  }, [totalPrizes]);

  if (!open) return null;

  const handleSelectPattern = (patternId: BingoPatternId) => {
    audioEngine.unlock();
    audioEngine.playClick();
    setSelectedPattern(patternId);
  };

  const handleQuickPrizeClick = (count: number) => {
    audioEngine.unlock();
    audioEngine.playClick();
    const clamped = clampPrizeCount(count);
    setTotalPrizes(clamped);
    setPrizeInput(String(clamped));
  };

  const handlePrizeInputChange = (raw: string) => {
    const digits = raw.replace(/[^0-9]/g, '').slice(0, 2);
    setPrizeInput(digits);
    if (digits.length > 0) {
      const parsed = parseInt(digits, 10);
      if (!Number.isNaN(parsed)) {
        setTotalPrizes(clampPrizeCount(parsed));
      }
    }
  };

  const handlePrizeInputBlur = () => {
    const parsed = parseInt(prizeInput, 10);
    const clamped = clampPrizeCount(Number.isNaN(parsed) ? 1 : parsed);
    setTotalPrizes(clamped);
    setPrizeInput(String(clamped));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(prizeInput, 10);
    const finalPrizes = clampPrizeCount(Number.isNaN(parsed) ? totalPrizes : parsed);
    onStartRound(selectedPattern, finalPrizes);
  };

  return (
    <div
      className="round-setup-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Configurar Rodada ${roundNumber}`}
      onMouseDown={(e) => {
        if (canCancel && onCancel && e.target === e.currentTarget) {
          onCancel();
        }
      }}
    >
      <form className="round-setup-card" onSubmit={handleSubmit}>
        <header className="round-setup-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                background: 'linear-gradient(135deg, var(--gold-light), var(--gold-main))',
                color: '#080d1a',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
                boxShadow: '0 8px 24px var(--gold-glow)',
              }}
              aria-hidden="true"
            >
              <Trophy size={24} />
            </div>
            <div>
              <h2>Rodada {roundNumber}</h2>
              <p>Escolha o padrão vencedor e quantos prêmios serão disputados antes de iniciar.</p>
            </div>
          </div>

          {canCancel && onCancel && (
            <button
              type="button"
              className="icon-chip"
              onClick={onCancel}
              aria-label="Cancelar configuração da rodada"
            >
              <X size={18} />
            </button>
          )}
        </header>

        {/* Section 1: Winning Pattern */}
        <section className="round-setup-section">
          <h3>1. Qual será o padrão da Rodada {roundNumber}?</h3>

          <div className="round-setup-patterns" role="radiogroup" aria-label="Padrão vencedor da rodada">
            {BINGO_PATTERNS.map((pattern) => {
              const selected = selectedPattern === pattern.id;
              return (
                <button
                  key={pattern.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`round-setup-pattern-tile ${selected ? 'is-selected' : ''}`}
                  onClick={() => handleSelectPattern(pattern.id)}
                  title={pattern.description}
                >
                  <PatternPreview
                    patternId={pattern.id}
                    customPattern={initialCustomPattern}
                    size="sm"
                  />
                  <span>{pattern.shortName}</span>
                </button>
              );
            })}
          </div>

          {selectedPattern === 'custom' && (
            <div className="custom-pattern-editor">
              <div className="custom-pattern-editor-info">
                <strong>Desenhe o Padrão Personalizado (5×5)</strong>
                <p>
                  Clique nas células abaixo para marcar quais casas formam o Bingo desta rodada. O
                  centro (★) é sempre livre.
                </p>
              </div>
              <PatternPreview
                patternId="custom"
                customPattern={initialCustomPattern}
                size="lg"
                interactive
                onToggleCell={onToggleCustomCell}
              />
            </div>
          )}
        </section>

        {/* Section 2: Number of Prizes */}
        <section className="round-setup-section">
          <h3>2. Quantos prêmios terá esta rodada?</h3>

          <div className="prize-count-grid">
            {QUICK_PRIZE_COUNTS.map((count) => {
              const selected = totalPrizes === count;
              return (
                <button
                  key={count}
                  type="button"
                  className={`prize-count-btn ${selected ? 'is-selected' : ''}`}
                  onClick={() => handleQuickPrizeClick(count)}
                >
                  <strong>{count}</strong>
                  <small>{count === 1 ? 'Prêmio' : 'Prêmios'}</small>
                </button>
              );
            })}

            <label
              className={`prize-count-btn ${totalPrizes > 5 ? 'is-selected' : ''}`}
              style={{ cursor: 'text' }}
              title="Digite qualquer quantidade de 1 a 20 prêmios"
            >
              <input
                type="number"
                min={1}
                max={20}
                value={prizeInput}
                onChange={(e) => handlePrizeInputChange(e.target.value)}
                onBlur={handlePrizeInputBlur}
                aria-label="Quantidade personalizada de prêmios (1 a 20)"
                style={{
                  width: 54,
                  textAlign: 'center',
                  fontSize: '1.25rem',
                  fontWeight: 900,
                  background: 'rgba(6, 10, 22, 0.72)',
                  color: '#ffffff',
                  border: '1px solid var(--border-gold)',
                  borderRadius: 8,
                  padding: '4px 6px',
                  outline: 'none',
                }}
              />
              <small>Outro (1–20)</small>
            </label>
          </div>

          <div className="prize-preview-strip" aria-live="polite">
            <Sparkles size={15} />
            <span>{prizePreviewText}</span>
          </div>
        </section>

        <button type="submit" className="round-setup-submit">
          <span>Iniciar Rodada {roundNumber}</span>
          <ArrowRight size={20} />
        </button>
      </form>
    </div>
  );
};
