import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Image as ImageIcon,
  Layers,
  Palette,
  Shuffle,
  Snowflake,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { audioEngine } from '../audio';
import { EVENT_THEMES } from '../ai/eventThemes';
import {
  BingoPatternCategory,
  BingoPatternId,
  EventThemeId,
  GameMode,
  RoundPrizeItem,
} from '../types';
import {
  BINGO_PATTERNS,
  BUILTIN_PATTERN_IDS,
  countCustomRequiredCells,
  formatActivePatternsSummary,
  normalizeActivePatterns,
  normalizeCustomPattern,
  PATTERN_CATEGORIES,
  PATTERN_PRESETS,
} from '../utils/patterns';
import { resizeImageFileToDataUrl } from '../utils/imageResize';
import {
  DEFAULT_OPENING_MESSAGE,
  NA_LOUCA_PRESETS,
  normalizeNaLoucaTarget,
  normalizePrizes,
} from '../utils/stageState';
import { RoundSetupCustomOptions } from '../store/useBingoStore';
import { PatternPreview } from './PatternPreview';

export interface RoundSetupModalProps {
  open: boolean;
  roundNumber: number;
  initialActivePatterns: BingoPatternId[];
  initialCustomPattern: boolean[][];
  initialTotalPrizes: number;
  initialPrizes?: RoundPrizeItem[];
  initialEventTitle?: string;
  initialEventSubtitle?: string;
  initialEventHonoree?: string;
  initialEventTheme?: EventThemeId;
  initialEventLogo?: string;
  initialRoundLabel?: string;
  initialIsExtraRound?: boolean;
  initialOpeningMessage?: string;
  initialGameMode?: GameMode;
  initialNaLoucaInterval?: number;
  initialNaLoucaTarget?: number;
  isRoundInProgress?: boolean;
  onStartRound: (
    activePatterns: BingoPatternId[],
    totalPrizes: number,
    customPattern: boolean[][],
    prizes: RoundPrizeItem[],
    customOptions?: RoundSetupCustomOptions
  ) => void;
  canCancel?: boolean;
  onCancel?: () => void;
}

const QUICK_PRIZE_COUNTS = [1, 2, 3, 4, 5];

function clampPrizeCount(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(20, Math.round(value)));
}

/**
 * Resizes draft prize rows WITHOUT trimming whitespace so the user can type spaces naturally.
 */
function resizeDraftPrizes(prev: RoundPrizeItem[], count: number): RoundPrizeItem[] {
  const safeCount = clampPrizeCount(count);
  return Array.from({ length: safeCount }, (_, i) => {
    const existing = prev[i];
    return {
      id: existing?.id || `p${i + 1}`,
      title: existing?.title ?? '',
      value: existing?.value ?? '',
    };
  });
}

export const RoundSetupModal: React.FC<RoundSetupModalProps> = ({
  open,
  roundNumber,
  initialActivePatterns,
  initialCustomPattern,
  initialTotalPrizes,
  initialPrizes,
  initialEventTitle = 'BINGO',
  initialEventSubtitle = '',
  initialEventHonoree = '',
  initialEventTheme = 'classico',
  initialEventLogo = '',
  initialRoundLabel = '',
  initialIsExtraRound = false,
  initialOpeningMessage = DEFAULT_OPENING_MESSAGE,
  initialGameMode = 'normal',
  initialNaLoucaInterval = 5,
  initialNaLoucaTarget = 5,
  isRoundInProgress = false,
  onStartRound,
  canCancel = false,
  onCancel,
}) => {
  const [selectedPatterns, setSelectedPatterns] = useState<BingoPatternId[]>(() =>
    normalizeActivePatterns(initialActivePatterns)
  );
  const [draftCustomPattern, setDraftCustomPattern] = useState<boolean[][]>(() =>
    normalizeCustomPattern(initialCustomPattern)
  );
  const [activeCategory, setActiveCategory] = useState<'all' | BingoPatternCategory>('all');
  const [totalPrizes, setTotalPrizes] = useState<number>(() => clampPrizeCount(initialTotalPrizes));
  const [prizeInput, setPrizeInput] = useState<string>(() =>
    String(clampPrizeCount(initialTotalPrizes))
  );
  const [draftPrizes, setDraftPrizes] = useState<RoundPrizeItem[]>(() =>
    resizeDraftPrizes(initialPrizes ?? [], clampPrizeCount(initialTotalPrizes))
  );

  // Event & Round Opening Customization
  const [eventTitle, setEventTitle] = useState(initialEventTitle);
  const [eventSubtitle, setEventSubtitle] = useState(initialEventSubtitle);
  const [eventHonoree, setEventHonoree] = useState(initialEventHonoree);
  const [eventTheme, setEventTheme] = useState<EventThemeId>(initialEventTheme);
  const [eventLogo, setEventLogo] = useState(initialEventLogo);
  const [roundLabel, setRoundLabel] = useState(initialRoundLabel);
  const [isExtraRound, setIsExtraRound] = useState(initialIsExtraRound);
  const [openingMessage, setOpeningMessage] = useState(initialOpeningMessage);
  const [gameMode, setGameMode] = useState<GameMode>(initialGameMode);
  const [naLoucaTarget, setNaLoucaTarget] = useState<number>(() =>
    normalizeNaLoucaTarget(initialNaLoucaTarget)
  );
  const [isCustomNaLouca, setIsCustomNaLouca] = useState<boolean>(
    () => !NA_LOUCA_PRESETS.includes(normalizeNaLoucaTarget(initialNaLoucaTarget) as 3 | 5 | 10)
  );
  const [customNaLoucaInput, setCustomNaLoucaInput] = useState<string>(() =>
    String(normalizeNaLoucaTarget(initialNaLoucaTarget))
  );
  const [draftRoundNumber, setDraftRoundNumber] = useState<number>(Math.max(1, Math.round(roundNumber || 1)));
  const [logoError, setLogoError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const clamped = clampPrizeCount(initialTotalPrizes);
    setSelectedPatterns(normalizeActivePatterns(initialActivePatterns));
    setDraftCustomPattern(normalizeCustomPattern(initialCustomPattern));
    setTotalPrizes(clamped);
    setPrizeInput(String(clamped));
    setDraftPrizes(resizeDraftPrizes(initialPrizes ?? [], clamped));

    setEventTitle(initialEventTitle);
    setEventSubtitle(initialEventSubtitle);
    setEventHonoree(initialEventHonoree);
    setEventTheme(initialEventTheme);
    setEventLogo(initialEventLogo);
    setRoundLabel(initialRoundLabel);
    setIsExtraRound(initialIsExtraRound);
    setOpeningMessage(initialOpeningMessage);
    setGameMode(initialGameMode);
    const normalizedTarget = normalizeNaLoucaTarget(initialNaLoucaTarget);
    setNaLoucaTarget(normalizedTarget);
    setIsCustomNaLouca(!NA_LOUCA_PRESETS.includes(normalizedTarget as 3 | 5 | 10));
    setCustomNaLoucaInput(String(normalizedTarget));
    setDraftRoundNumber(Math.max(1, Math.min(99, Math.round(roundNumber || 1))));
    setLogoError(null);
  }, [
    open,
    roundNumber,
    initialActivePatterns,
    initialCustomPattern,
    initialTotalPrizes,
    initialPrizes,
    initialEventTitle,
    initialEventSubtitle,
    initialEventHonoree,
    initialEventTheme,
    initialEventLogo,
    initialRoundLabel,
    initialIsExtraRound,
    initialOpeningMessage,
    initialGameMode,
    initialNaLoucaTarget,
  ]);

  const filteredPatterns = useMemo(() => {
    if (activeCategory === 'all') return BINGO_PATTERNS;
    return BINGO_PATTERNS.filter((p) => p.category === activeCategory);
  }, [activeCategory]);

  const isAllBuiltInSelected = useMemo(() => {
    const selectedSet = new Set(selectedPatterns);
    return BUILTIN_PATTERN_IDS.every((id) => selectedSet.has(id));
  }, [selectedPatterns]);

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

  const handleTogglePattern = (patternId: BingoPatternId) => {
    audioEngine.unlock();
    audioEngine.playClick();
    setSelectedPatterns((prev) => {
      if (prev.includes(patternId)) {
        if (prev.length <= 1) return prev;
        return prev.filter((id) => id !== patternId);
      }
      return [...prev, patternId];
    });
  };

  const handleApplyPreset = (patterns: BingoPatternId[]) => {
    audioEngine.unlock();
    audioEngine.playClick();
    setSelectedPatterns(normalizeActivePatterns(patterns));
  };

  const handleSelectAll = () => {
    audioEngine.unlock();
    audioEngine.playClick();
    setSelectedPatterns([...BUILTIN_PATTERN_IDS]);
  };

  const handleToggleDraftCustomCell = (row: number, col: number) => {
    if (row === 2 && col === 2) return;
    audioEngine.unlock();
    audioEngine.playClick();
    setDraftCustomPattern((prev) => {
      const next = prev.map((r) => [...r]);
      next[row][col] = !next[row][col];
      next[2][2] = true;
      if (countCustomRequiredCells(next) === 0) {
        return prev;
      }
      return next;
    });
  };

  const handleQuickPrizeClick = (count: number) => {
    audioEngine.unlock();
    audioEngine.playClick();
    const clamped = clampPrizeCount(count);
    setTotalPrizes(clamped);
    setPrizeInput(String(clamped));
    setDraftPrizes((prev) => resizeDraftPrizes(prev, clamped));
  };

  const handlePrizeInputChange = (raw: string) => {
    const digits = raw.replace(/[^0-9]/g, '').slice(0, 2);
    setPrizeInput(digits);
    if (digits.length > 0) {
      const parsed = parseInt(digits, 10);
      if (!Number.isNaN(parsed)) {
        const clamped = clampPrizeCount(parsed);
        setTotalPrizes(clamped);
        setDraftPrizes((prev) => resizeDraftPrizes(prev, clamped));
      }
    }
  };

  const handlePrizeInputBlur = () => {
    const parsed = parseInt(prizeInput, 10);
    const clamped = clampPrizeCount(Number.isNaN(parsed) ? 1 : parsed);
    setTotalPrizes(clamped);
    setPrizeInput(String(clamped));
    setDraftPrizes((prev) => resizeDraftPrizes(prev, clamped));
  };

  const handleUpdatePrizeField = (idx: number, field: 'title' | 'value', val: string) => {
    const maxLen = field === 'title' ? 80 : 40;
    const sliced = val.slice(0, maxLen);
    setDraftPrizes((prev) =>
      resizeDraftPrizes(prev, totalPrizes).map((item, i) =>
        i === idx ? { ...item, [field]: sliced } : item
      )
    );
  };

  const handleUploadLogo = async (file: File | undefined) => {
    if (!file) return;
    setLogoError(null);
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 320, 160);
      setEventLogo(dataUrl);
    } catch {
      setLogoError('Não foi possível carregar a logo.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(prizeInput, 10);
    const finalPrizes = clampPrizeCount(Number.isNaN(parsed) ? totalPrizes : parsed);
    const parsedTarget = parseInt(customNaLoucaInput, 10);
    const finalNaLoucaTarget = normalizeNaLoucaTarget(
      Number.isNaN(parsedTarget) ? naLoucaTarget : parsedTarget
    );
    onStartRound(
      selectedPatterns,
      finalPrizes,
      draftCustomPattern,
      normalizePrizes(draftPrizes, finalPrizes),
      {
        roundNumber: draftRoundNumber,
        eventTitle,
        eventSubtitle,
        eventHonoree,
        eventTheme,
        eventLogo,
        roundLabel,
        isExtraRound,
        openingMessage,
        gameMode,
        naLoucaInterval: initialNaLoucaInterval,
        naLoucaTarget: finalNaLoucaTarget,
      }
    );
  };

  const customSelected = selectedPatterns.includes('custom');
  const visiblePrizes = resizeDraftPrizes(draftPrizes, totalPrizes);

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
      <form className="round-setup-card round-setup-card--wide" onSubmit={handleSubmit}>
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
                overflow: 'hidden',
              }}
              aria-hidden="true"
            >
              {eventLogo ? (
                <img src={eventLogo} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', padding: 4 }} />
              ) : (
                <Trophy size={24} />
              )}
            </div>
            <div>
              <h2>
                {isExtraRound ? `${draftRoundNumber}ª Rodada Extra` : `${draftRoundNumber}ª Rodada`}
                {roundLabel.trim() ? ` — ${roundLabel.trim()}` : ''}
              </h2>
              <p>
                Personalize o cartaz do evento, o modo de jogo, padrões vencedores e os prêmios na TV.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="round-number-stepper" aria-label="Número da rodada">
              <button
                type="button"
                className="icon-chip"
                onClick={() => {
                  audioEngine.playClick();
                  setDraftRoundNumber((n) => Math.max(1, n - 1));
                }}
                disabled={draftRoundNumber <= 1}
                aria-label="Diminuir número da rodada"
              >
                −
              </button>
              <input
                type="number"
                min={1}
                max={99}
                value={draftRoundNumber}
                onChange={(e) => {
                  const parsed = parseInt(e.target.value, 10);
                  if (!Number.isNaN(parsed)) {
                    setDraftRoundNumber(Math.max(1, Math.min(99, parsed)));
                  }
                }}
                aria-label="Número da rodada"
              />
              <button
                type="button"
                className="icon-chip"
                onClick={() => {
                  audioEngine.playClick();
                  setDraftRoundNumber((n) => Math.min(99, n + 1));
                }}
                aria-label="Aumentar número da rodada"
              >
                +
              </button>
              {draftRoundNumber > 1 && (
                <button
                  type="button"
                  className="ghost-btn ghost-btn--sm"
                  onClick={() => {
                    audioEngine.playClick();
                    setDraftRoundNumber(1);
                  }}
                  title="Voltar para a 1ª Rodada"
                >
                  1ª Rodada
                </button>
              )}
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
          </div>
        </header>

        {/* Section 1: Event & Round Opening Customization */}
        <section className="round-setup-section">
          <div className="pattern-section-head">
            <h3>1. Identidade do Evento & Abertura na TV</h3>
            <span className="pattern-selection-badge">
              <Palette size={13} />
              <span>{EVENT_THEMES.find((t) => t.id === eventTheme)?.name ?? 'Clássico'}</span>
            </span>
          </div>

          <div className="setup-custom-grid">
            <label className="studio-field">
              <span>Nome do Bingo / Evento</span>
              <input
                type="text"
                className="studio-input"
                maxLength={42}
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="Ex.: BINGO DA FAMÍLIA"
              />
            </label>

            <label className="studio-field">
              <span>Subtítulo / Slogan na TV (opcional)</span>
              <input
                type="text"
                className="studio-input"
                maxLength={80}
                value={eventSubtitle}
                onChange={(e) => setEventSubtitle(e.target.value)}
                placeholder="Ex.: Noite de Prêmios & Muita Diversão"
              />
            </label>

            <label className="studio-field">
              <span>Nome Personalizado da Rodada (opcional)</span>
              <input
                type="text"
                className="studio-input"
                maxLength={48}
                value={roundLabel}
                onChange={(e) => setRoundLabel(e.target.value)}
                placeholder="Ex.: Rodada Especial • Relâmpago"
              />
            </label>

            <label className="studio-field">
              <span>Homenageado / Causa (opcional)</span>
              <input
                type="text"
                className="studio-input"
                maxLength={60}
                value={eventHonoree}
                onChange={(e) => setEventHonoree(e.target.value)}
                placeholder="Ex.: Aniversário da Maria / Beneficente"
              />
            </label>
          </div>

          <div className="setup-custom-row-2">
            <label className="studio-field" style={{ flex: '1 1 300px' }}>
              <span>Mensagem de Abertura no Telão</span>
              <input
                type="text"
                className="studio-input"
                maxLength={160}
                value={openingMessage}
                onChange={(e) => setOpeningMessage(e.target.value)}
                placeholder={DEFAULT_OPENING_MESSAGE}
              />
            </label>

            <div className="setup-extra-controls">
              <button
                type="button"
                className={`pattern-preset-chip ${isExtraRound ? 'is-active' : ''}`}
                onClick={() => {
                  audioEngine.playClick();
                  setIsExtraRound((v) => !v);
                }}
                title="Marcar esta rodada como Rodada Extra"
              >
                {isExtraRound ? '✓ Rodada Extra' : '+ Rodada Extra'}
              </button>

              <label className="ghost-btn ghost-btn--sm" style={{ cursor: 'pointer' }}>
                <ImageIcon size={14} />
                <span>{eventLogo ? 'Trocar Logo' : 'Logo do Evento'}</span>
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleUploadLogo(e.target.files?.[0])}
                />
              </label>

              {eventLogo && (
                <button
                  type="button"
                  className="ghost-btn ghost-btn--sm"
                  onClick={() => setEventLogo('')}
                  title="Remover logo"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>

          {logoError && <div className="audio-test-badge is-err">{logoError}</div>}

          <div className="event-themes-grid" style={{ marginBottom: 0 }}>
            {EVENT_THEMES.map((theme) => (
              <button
                key={theme.id}
                type="button"
                className={`event-theme-chip ${eventTheme === theme.id ? 'is-selected' : ''}`}
                onClick={() => {
                  audioEngine.playClick();
                  setEventTheme(theme.id);
                }}
              >
                <span className="event-theme-dot" style={{ background: theme.accentHex }} />
                <span>
                  {theme.emoji} {theme.name}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Section 2: Game Mode */}
        <section className="round-setup-section">
          <h3>2. Modo de Jogo da Rodada</h3>
          <div className="game-mode-grid">
            <button
              type="button"
              className={`game-mode-card ${gameMode === 'normal' ? 'is-selected' : ''}`}
              onClick={() => {
                audioEngine.playClick();
                setGameMode('normal');
              }}
            >
              <span className="game-mode-icon">🎱</span>
              <div>
                <strong>Clássico (Normal)</strong>
                <small>Ganha quem completar 1 ou mais padrões selecionados abaixo.</small>
              </div>
            </button>

            <button
              type="button"
              className={`game-mode-card ${gameMode === 'pe_frio' ? 'is-selected' : ''}`}
              onClick={() => {
                audioEngine.playClick();
                setGameMode('pe_frio');
              }}
            >
              <span className="game-mode-icon">
                <Snowflake size={20} />
              </span>
              <div>
                <strong>Pé Frio</strong>
                <small>Vence a última cartela a permanecer ZERADA (0 marcações)!</small>
              </div>
            </button>

            <button
              type="button"
              className={`game-mode-card ${gameMode === 'na_louca' ? 'is-selected' : ''}`}
              onClick={() => {
                audioEngine.playClick();
                setGameMode('na_louca');
              }}
            >
              <span className="game-mode-icon">
                <Shuffle size={20} />
              </span>
              <div>
                <strong>{naLoucaTarget} na Louca</strong>
                <small>
                  Vale a cartela inteira! Quem marcar primeiro {naLoucaTarget}{' '}
                  {naLoucaTarget === 1 ? 'número' : 'números'} em qualquer posição ganha.
                </small>
              </div>
            </button>
          </div>

          {gameMode === 'na_louca' && (
            <div className="na-louca-config-box">
              <div className="na-louca-presets-row">
                <span className="na-louca-config-label">Quantos números na louca para ganhar?</span>
                <div className="intermission-timer-chips">
                  {NA_LOUCA_PRESETS.map((preset) => {
                    const active = !isCustomNaLouca && naLoucaTarget === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        className={`pattern-preset-chip ${active ? 'is-active' : ''}`}
                        onClick={() => {
                          audioEngine.playClick();
                          setIsCustomNaLouca(false);
                          setNaLoucaTarget(preset);
                          setCustomNaLoucaInput(String(preset));
                        }}
                      >
                        {preset} na Louca
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className={`pattern-preset-chip ${isCustomNaLouca ? 'is-active' : ''}`}
                    onClick={() => {
                      audioEngine.playClick();
                      setIsCustomNaLouca(true);
                    }}
                  >
                    Personalizado
                  </button>
                </div>
              </div>

              {isCustomNaLouca && (
                <div className="na-louca-custom-row">
                  <div className="round-number-stepper na-louca-custom-stepper">
                    <button
                      type="button"
                      className="ghost-btn ghost-btn--sm"
                      onClick={() => {
                        audioEngine.playClick();
                        const next = normalizeNaLoucaTarget(naLoucaTarget - 1);
                        setNaLoucaTarget(next);
                        setCustomNaLoucaInput(String(next));
                      }}
                      aria-label="Diminuir quantidade de números na louca"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={customNaLoucaInput}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 2);
                        setCustomNaLoucaInput(digits);
                        if (digits.length > 0) {
                          const parsed = parseInt(digits, 10);
                          if (!Number.isNaN(parsed)) {
                            setNaLoucaTarget(normalizeNaLoucaTarget(parsed));
                          }
                        }
                      }}
                      onBlur={() => {
                        const parsed = parseInt(customNaLoucaInput, 10);
                        const next = normalizeNaLoucaTarget(Number.isNaN(parsed) ? naLoucaTarget : parsed);
                        setNaLoucaTarget(next);
                        setCustomNaLoucaInput(String(next));
                      }}
                      aria-label="Quantidade personalizada de números na louca (1 a 24)"
                    />
                    <button
                      type="button"
                      className="ghost-btn ghost-btn--sm"
                      onClick={() => {
                        audioEngine.playClick();
                        const next = normalizeNaLoucaTarget(naLoucaTarget + 1);
                        setNaLoucaTarget(next);
                        setCustomNaLoucaInput(String(next));
                      }}
                      aria-label="Aumentar quantidade de números na louca"
                    >
                      +
                    </button>
                  </div>
                  <span className="na-louca-custom-hint">
                    números em qualquer letra/posição (1 a 24)
                  </span>
                </div>
              )}

              <p className="na-louca-rule-hint">
                Regra ativa: <strong>{naLoucaTarget} na Louca</strong> — vale a cartela inteira (qualquer letra B-I-N-G-O e qualquer posição; centro ★ não conta).
              </p>
            </div>
          )}

          {gameMode === 'pe_frio' && (
            <div className="pe-frio-info-banner">
              <Snowflake size={18} />
              <span>
                No modo <strong>Pé Frio</strong>, não há padrão geométrico: o Radar acompanha o lote ativo e vence quem resistir sem marcar nenhum número (ou os últimos eliminados na mesma pedra).
              </span>
            </div>
          )}
        </section>

        {/* Section 3: Multi-Pattern Selector (only in Classic/Normal mode) */}
        {gameMode === 'normal' && (
          <section className="round-setup-section">
            <div className="pattern-section-head">
              <h3>3. Padrões vencedores da Rodada {roundNumber}</h3>
              <span className="pattern-selection-badge">
                <Layers size={13} />
                <span>{formatActivePatternsSummary(selectedPatterns)}</span>
              </span>
            </div>

            <div className="pattern-presets-bar">
              <button
                type="button"
                className={`pattern-preset-chip pattern-preset-chip--all ${isAllBuiltInSelected ? 'is-active' : ''}`}
                onClick={handleSelectAll}
              >
                Todos os Padrões ({BUILTIN_PATTERN_IDS.length})
              </button>
              {PATTERN_PRESETS.filter((p) => p.id !== 'todos_padroes').map((preset) => {
                const isMatch =
                  preset.patterns.length === selectedPatterns.length &&
                  preset.patterns.every((id) => selectedPatterns.includes(id));
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`pattern-preset-chip ${isMatch ? 'is-active' : ''}`}
                    onClick={() => handleApplyPreset(preset.patterns)}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="pattern-category-tabs" role="tablist" aria-label="Categorias de padrões">
              <button
                type="button"
                role="tab"
                aria-selected={activeCategory === 'all'}
                className={`pattern-cat-tab ${activeCategory === 'all' ? 'is-active' : ''}`}
                onClick={() => setActiveCategory('all')}
              >
                Todos ({BINGO_PATTERNS.length})
              </button>
              {PATTERN_CATEGORIES.map((cat) => {
                const countInCat = BINGO_PATTERNS.filter((p) => p.category === cat.id).length;
                const selectedInCat = BINGO_PATTERNS.filter(
                  (p) => p.category === cat.id && selectedPatterns.includes(p.id)
                ).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={activeCategory === cat.id}
                    className={`pattern-cat-tab ${activeCategory === cat.id ? 'is-active' : ''}`}
                    onClick={() => setActiveCategory(cat.id)}
                  >
                    {cat.label}
                    {selectedInCat > 0 && <em className="cat-dot">{selectedInCat}/{countInCat}</em>}
                  </button>
                );
              })}
            </div>

            <div
              className="round-setup-patterns"
              role="group"
              aria-label="Selecionar um ou mais padrões vencedores"
            >
              {filteredPatterns.map((pattern) => {
                const selected = selectedPatterns.includes(pattern.id);
                return (
                  <button
                    key={pattern.id}
                    type="button"
                    aria-pressed={selected}
                    className={`round-setup-pattern-tile ${selected ? 'is-selected' : ''}`}
                    onClick={() => handleTogglePattern(pattern.id)}
                    title={pattern.description}
                  >
                    <span className={`pattern-tile-check ${selected ? 'is-checked' : ''}`} aria-hidden="true">
                      {selected && <Check size={11} strokeWidth={3} />}
                    </span>
                    <PatternPreview
                      patternId={pattern.id}
                      customPattern={draftCustomPattern}
                      size="sm"
                    />
                    <span>{pattern.shortName}</span>
                  </button>
                );
              })}
            </div>

            {customSelected && (
              <div className="custom-pattern-editor">
                <div className="custom-pattern-editor-info">
                  <strong>Desenhe o Padrão Personalizado (5×5)</strong>
                  <p>
                    Clique nas células abaixo para marcar quais casas formam o padrão personalizado. O
                    centro (★) é sempre livre (mínimo 1 casa além do centro).
                  </p>
                </div>
                <PatternPreview
                  patternId="custom"
                  customPattern={draftCustomPattern}
                  size="lg"
                  interactive
                  onToggleCell={handleToggleDraftCustomCell}
                />
              </div>
            )}
          </section>
        )}

        {/* Section 4: Number & Details of Prizes */}
        <section className="round-setup-section">
          <h3>{gameMode === 'pe_frio' ? '3' : '4'}. Quantos prêmios terá esta rodada?</h3>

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

          <div className="prize-details-list" aria-label="Nome e valor dos prêmios (opcional)">
            {visiblePrizes.map((prize, idx) => (
              <div key={prize.id} className="prize-detail-row">
                <span className="prize-detail-idx">
                  {totalPrizes === 1 ? 'Prêmio' : `${idx + 1}º`}
                </span>
                <input
                  type="text"
                  className="studio-input prize-detail-title"
                  maxLength={80}
                  value={prize.title}
                  onChange={(e) => handleUpdatePrizeField(idx, 'title', e.target.value)}
                  placeholder={`Descrição do ${totalPrizes === 1 ? 'prêmio' : `${idx + 1}º prêmio`} (ex.: Air Fryer 5L)`}
                  aria-label={`Descrição do prêmio ${idx + 1}`}
                />
                <input
                  type="text"
                  className="studio-input prize-detail-value"
                  maxLength={40}
                  value={prize.value ?? ''}
                  onChange={(e) => handleUpdatePrizeField(idx, 'value', e.target.value)}
                  placeholder="Valor (ex.: R$ 300)"
                  aria-label={`Valor do prêmio ${idx + 1}`}
                />
              </div>
            ))}
          </div>
        </section>

        <button type="submit" className="round-setup-submit">
          <span>
            {isRoundInProgress
              ? `Atualizar ${draftRoundNumber}ª Rodada`
              : `Iniciar ${isExtraRound ? `${draftRoundNumber}ª Rodada Extra` : `${draftRoundNumber}ª Rodada`}`}
          </span>
          <ArrowRight size={20} />
        </button>
      </form>
    </div>
  );
};
