import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BellRing,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Coffee,
  Dices,
  Drum,
  Eye,
  Flame,
  Gamepad2,
  Grid3X3,
  HeartHandshake,
  ListOrdered,
  Lock,
  LogOut,
  Megaphone,
  Minus,
  Monitor,
  Music,
  Pause,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  Shuffle,
  Sliders,
  Smartphone,
  Snowflake,
  Sparkles,
  Swords,
  Trophy,
  Undo2,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import {
  COLUMN_COLORS,
  numberToLetter,
  PEDRA_COUNT_MAX,
  RemoteCommandAction,
  RemoteCommandPayload,
  TOTAL_NUMBERS,
  TVSyncState,
  WSMessage,
} from '../types';
import { computePedraStatus } from '../store/useBingoStore';
import { formatActivePatternsSummary, normalizeActivePatterns } from '../utils/patterns';
import { computePorUmaBolaStats } from '../utils/porUmaBola';
import {
  formatNaLoucaLabel,
  formatRoundHeading,
  getCurrentPrizeInfo,
} from '../utils/stageState';
import { RemoteCardChecker } from './RemoteCardChecker';

const REMOTE_PIN_STORAGE_KEY = 'bingo-pro-remote-pin-v1';

type RemoteTab = 'jogo' | 'telao' | 'conferir' | 'palco';

export const RemoteControl: React.FC = () => {
  const [pinInput, setPinInput] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    const urlPin = params.get('pin')?.replace(/[^0-9]/g, '').slice(0, 4) ?? '';
    if (urlPin.length === 4) return urlPin;
    try {
      return sessionStorage.getItem(REMOTE_PIN_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [activePin, setActivePin] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [wsConnected, setWsConnected] = useState(false);
  const [syncState, setSyncState] = useState<TVSyncState | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<RemoteTab>('jogo');

  // Local UI helpers
  const [undoArmed, setUndoArmed] = useState(false);
  const [lookupInput, setLookupInput] = useState('');
  const [multiPedraCount, setMultiPedraCount] = useState(2);
  const [winnerNameInput, setWinnerNameInput] = useState('');
  const [winnerCardInput, setWinnerCardInput] = useState('');
  const [winnerSaved, setWinnerSaved] = useState(false);
  const [pedraDraftNames, setPedraDraftNames] = useState<string[]>([]);
  const [pedraInlineName, setPedraInlineName] = useState('');
  const [nowTs, setNowTs] = useState(() => Date.now());

  const wsRef = useRef<WebSocket | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const prevPriorityContextRef = useRef({
    bingo: false,
    pedra: false,
    miniGame: false,
  });

  const showFeedback = useCallback((msg: string) => {
    setFeedback(msg);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
      feedbackTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  const verifyAndConnect = useCallback(async (candidatePin: string) => {
    const clean = candidatePin.replace(/[^0-9]/g, '').slice(0, 4);
    if (clean.length !== 4) {
      setPinError('Digite o PIN de 4 dígitos exibido no estúdio.');
      return;
    }
    setVerifying(true);
    setPinError(null);
    try {
      const res = await fetch('/api/remote/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        try {
          sessionStorage.removeItem(REMOTE_PIN_STORAGE_KEY);
        } catch {}
        setActivePin(null);
        setPinError(data?.error || 'PIN incorreto.');
        return;
      }
      try {
        sessionStorage.setItem(REMOTE_PIN_STORAGE_KEY, clean);
      } catch {}
      setActivePin(clean);
    } catch {
      setPinError('Sem conexão com o computador do Bingo.');
    } finally {
      setVerifying(false);
    }
  }, []);

  useEffect(() => {
    if (pinInput.length === 4 && !activePin) {
      void verifyAndConnect(pinInput);
    }
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!activePin) return;
    let closed = false;
    let reconnectTimer: number | null = null;
    let delay = 900;

    const connect = () => {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws?role=remote&pin=${encodeURIComponent(activePin)}`;
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        delay = 900;
        try {
          ws.send(JSON.stringify({ type: 'request_sync' } satisfies WSMessage));
        } catch {}
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as WSMessage;
          if (msg.type === 'sync' && msg.payload) {
            setSyncState(msg.payload);
          } else if (msg.type === 'remote_ack' && msg.payload) {
            if (!msg.payload.ok && msg.payload.message) {
              showFeedback(msg.payload.message);
            }
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = (ev) => {
        setWsConnected(false);
        if (wsRef.current === ws) wsRef.current = null;
        if (ev.code === 4001 || ev.code === 4002) {
          closed = true;
          try {
            sessionStorage.removeItem(REMOTE_PIN_STORAGE_KEY);
          } catch {}
          setActivePin(null);
          setPinError(ev.code === 4002 ? 'PIN alterado no estúdio. Digite o novo PIN.' : 'PIN inválido.');
          return;
        }
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, delay);
          delay = Math.min(6000, Math.round(delay * 1.5));
        }
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {}
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
        wsRef.current = null;
      }
    };
  }, [activePin, showFeedback]);

  // Auto-switch to "Jogo" tab when a high-priority live event starts (BINGO, Pedra Maior, Mini-Game)
  useEffect(() => {
    const bingoOn = Boolean(syncState?.bingoOverlay);
    const pedraOn = Boolean(syncState?.pedraOverlay);
    const miniOn = Boolean(syncState?.miniGame?.active);
    const prev = prevPriorityContextRef.current;

    if ((bingoOn && !prev.bingo) || (pedraOn && !prev.pedra) || (miniOn && !prev.miniGame)) {
      setActiveTab('jogo');
    }

    if (!bingoOn && prev.bingo) {
      setWinnerNameInput('');
      setWinnerCardInput('');
      setWinnerSaved(false);
    }

    prevPriorityContextRef.current = {
      bingo: bingoOn,
      pedra: pedraOn,
      miniGame: miniOn,
    };
  }, [syncState?.bingoOverlay, syncState?.pedraOverlay, syncState?.miniGame?.active]);

  // Keep draft names synced with Pedra Maior names
  useEffect(() => {
    const names = syncState?.state?.pedra_maior?.names;
    if (Array.isArray(names)) {
      setPedraDraftNames(names);
    }
  }, [syncState?.state?.pedra_maior?.names]);

  // Tick 1s when intermission timer is active
  const intermissionEndsAt = syncState?.state?.intermission?.endsAt ?? null;
  const intermissionIsOn = Boolean(syncState?.state?.intermission?.active);
  useEffect(() => {
    if (!intermissionIsOn || !intermissionEndsAt) return;
    setNowTs(Date.now());
    const id = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [intermissionIsOn, intermissionEndsAt]);

  const sendPayload = useCallback(
    (payload: RemoteCommandPayload, toastMsg?: string) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        showFeedback('Reconectando ao estúdio...');
        return;
      }
      try {
        navigator.vibrate?.(18);
      } catch {}
      ws.send(JSON.stringify({ type: 'remote_command', payload } satisfies WSMessage));
      if (toastMsg) showFeedback(toastMsg);
    },
    [showFeedback]
  );

  const sendCommand = useCallback(
    (action: RemoteCommandAction, toastMsg?: string) => {
      sendPayload({ action }, toastMsg);
    },
    [sendPayload]
  );

  const handleUndoClick = () => {
    if (!undoArmed) {
      setUndoArmed(true);
      showFeedback('Toque em Desfazer novamente em 3s para confirmar');
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = window.setTimeout(() => {
        setUndoArmed(false);
        undoTimerRef.current = null;
      }, 3200);
      return;
    }
    setUndoArmed(false);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    sendCommand('undo', 'Última bola desfeita!');
  };

  const handleDisconnect = () => {
    try {
      sessionStorage.removeItem(REMOTE_PIN_STORAGE_KEY);
    } catch {}
    setActivePin(null);
    setPinInput('');
    setSyncState(null);
    setPinError(null);
  };

  const st = syncState?.state;

  const porUmaBolaStats = useMemo(() => {
    if (!st?.card_batch?.enabled) return null;
    return computePorUmaBolaStats(
      st.card_batch,
      st.drawn,
      st.active_patterns,
      st.custom_pattern,
      st.game_mode,
      st.na_louca_target
    );
  }, [
    st?.card_batch,
    st?.drawn,
    st?.active_patterns,
    st?.custom_pattern,
    st?.game_mode,
    st?.na_louca_target,
  ]);

  const lookupResult = useMemo(() => {
    if (!st) return null;
    const digits = lookupInput.replace(/[^0-9]/g, '');
    if (!digits) return null;
    const num = parseInt(digits, 10);
    if (Number.isNaN(num) || num < 1 || num > TOTAL_NUMBERS) {
      return { valid: false as const, num };
    }
    const orderIdx = st.drawn.indexOf(num);
    const letter = numberToLetter(num);
    return {
      valid: true as const,
      num,
      letter,
      drawn: orderIdx !== -1,
      order: orderIdx !== -1 ? orderIdx + 1 : null,
    };
  }, [lookupInput, st]);

  if (!activePin) {
    return (
      <div className="remote-shell remote-shell--auth">
        <form
          className="remote-pin-card"
          onSubmit={(e) => {
            e.preventDefault();
            void verifyAndConnect(pinInput);
          }}
        >
          <div className="remote-pin-icon">
            <Smartphone size={28} />
          </div>
          <h1>Controle de Palco</h1>
          <p>Digite o PIN de 4 dígitos exibido nas Configurações do Estúdio.</p>

          <input
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={4}
            autoFocus
            className="remote-pin-input"
            placeholder="••••"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
            aria-label="PIN do Controle Remoto"
          />

          {pinError && <div className="remote-pin-error">{pinError}</div>}

          <button
            type="submit"
            className="remote-hero-btn remote-hero-btn--gold"
            disabled={verifying || pinInput.length !== 4}
          >
            <Lock size={18} />
            <span>{verifying ? 'Verificando...' : 'Conectar ao Estúdio'}</span>
          </button>
        </form>
      </div>
    );
  }

  const currentNum = st?.current ?? null;
  const currentLetter = currentNum ? numberToLetter(currentNum) : null;
  const currentPalette = currentLetter ? COLUMN_COLORS[currentLetter] : null;
  const drawnCount = st?.drawn.length ?? 0;
  const isDrawing = Boolean(syncState?.isDrawing);
  const autoMode = Boolean(st?.auto_mode);
  const autoRunning = Boolean(st?.auto_running);
  const finished = Boolean(st?.finished);
  const intermissionActive = Boolean(st?.intermission?.active);
  const prizeInfo = st
    ? getCurrentPrizeInfo(st)
    : { index: 1, total: 1, label: 'Prêmio Único', title: '', value: '', formatted: 'Sincronizando...' };
  const roundHeading = st
    ? formatRoundHeading(st.round_number, st.round_label, st.is_extra_round)
    : 'Bingo Pro';
  const normalizedPatterns = st
    ? normalizeActivePatterns(st.active_patterns, st.pattern_id)
    : (['full_card'] as const);
  const modeSummary = !st
    ? ''
    : st.game_mode === 'na_louca'
      ? `🎲 ${formatNaLoucaLabel(st.na_louca_target)} (qualquer posição)`
      : st.game_mode === 'pe_frio'
        ? '❄️ Pé Frio (0 acertos)'
        : `🎯 ${formatActivePatternsSummary([...normalizedPatterns])}`;

  const pedra = st?.pedra_maior;
  const pedraStatus = pedra ? computePedraStatus(pedra) : null;

  const activeContextLabel = syncState?.bingoOverlay
    ? 'BINGO NA TELA'
    : syncState?.pedraOverlay
      ? 'PEDRA MAIOR'
      : syncState?.miniGame?.active
        ? 'MINI-GAME'
        : syncState?.reviewOverlay
          ? 'CONFERÊNCIA'
          : intermissionActive
            ? 'INTERVALO'
            : syncState?.roundSetupOpen
              ? 'PREPARANDO RODADA'
              : autoMode
                ? 'SORTEIO AUTO'
                : 'SORTEIO MANUAL';

  const remainingIntermissionSec =
    intermissionEndsAt && intermissionEndsAt > nowTs
      ? Math.ceil((intermissionEndsAt - nowTs) / 1000)
      : 0;
  const mm = String(Math.floor(remainingIntermissionSec / 60)).padStart(2, '0');
  const ss = String(remainingIntermissionSec % 60).padStart(2, '0');

  const renderQuickBallLookup = () => (
    <div className="remote-context-card">
      <div className="remote-context-head">
        <Search size={16} />
        <strong>Consultar Número (1–75)</strong>
      </div>
      <div className="remote-lookup-row">
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={75}
          className="remote-input"
          value={lookupInput}
          onChange={(e) => setLookupInput(e.target.value.slice(0, 2))}
          placeholder="Digite o nº (ex.: 42)"
          aria-label="Consultar se número já saiu"
        />
        {lookupResult && (
          <div
            className={`remote-lookup-badge ${
              !lookupResult.valid
                ? 'is-invalid'
                : lookupResult.drawn
                  ? 'is-drawn'
                  : 'is-pending'
            }`}
          >
            {!lookupResult.valid ? (
              <span>1 a 75</span>
            ) : lookupResult.drawn ? (
              <span>
                {lookupResult.letter}-{String(lookupResult.num).padStart(2, '0')} • SAIU ({lookupResult.order}º)
              </span>
            ) : (
              <span>
                {lookupResult.letter}-{String(lookupResult.num).padStart(2, '0')} • NÃO SAIU
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );

  const renderJogoTab = () => {
    if (!st) {
      return (
        <div className="remote-context-card">
          <strong>Conectando ao estúdio...</strong>
          <small>Aguardando estado ao vivo da rodada.</small>
        </div>
      );
    }

    // 1. CONTEXTO: BINGO!
    if (syncState?.bingoOverlay) {
      const confirmed = Boolean(syncState.bingoPrizeConfirmed);
      const hasMorePrizes = st.current_prize_index < st.total_prizes;

      if (confirmed) {
        return (
          <div className="remote-stack">
            <div className="remote-context-card is-bingo">
              <div className="remote-context-head">
                <Trophy size={20} />
                <strong>BINGO CONFIRMADO!</strong>
              </div>
              <p className="remote-context-sub">
                {roundHeading} • {prizeInfo.formatted} • {drawnCount} bolas
              </p>

              <div className="remote-winner-form">
                <input
                  type="text"
                  className="remote-input"
                  maxLength={64}
                  value={winnerNameInput}
                  onChange={(e) => {
                    setWinnerNameInput(e.target.value);
                    setWinnerSaved(false);
                  }}
                  placeholder="Nome do(a) ganhador(a) para o Mural..."
                />
                <input
                  type="text"
                  className="remote-input"
                  maxLength={24}
                  value={winnerCardInput}
                  onChange={(e) => {
                    setWinnerCardInput(e.target.value);
                    setWinnerSaved(false);
                  }}
                  placeholder="Cartela (ex.: #0042)"
                />
                <button
                  type="button"
                  className="remote-btn is-active"
                  disabled={!wsConnected || !winnerNameInput.trim() || winnerSaved}
                  onClick={() => {
                    sendPayload(
                      {
                        action: 'bingo_record_winner',
                        text: winnerNameInput.trim(),
                        ...(winnerCardInput.trim() ? { secondaryText: winnerCardInput.trim() } : {}),
                      },
                      'Ganhador salvo no Mural!'
                    );
                    setWinnerSaved(true);
                  }}
                >
                  <Award size={17} />
                  <span>{winnerSaved ? 'Salvo no Mural!' : 'Registrar Ganhador no Mural'}</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              className="remote-hero-btn remote-hero-btn--gold"
              disabled={!wsConnected}
              onClick={() =>
                sendCommand(
                  'bingo_complete_prize',
                  hasMorePrizes ? 'Avançando para próximo prêmio!' : 'Encerrando rodada!'
                )
              }
            >
              <ArrowRight size={22} />
              <span>
                {hasMorePrizes
                  ? `Próximo Prêmio (${st.current_prize_index + 1}/${st.total_prizes})`
                  : 'Encerrar e Preparar Próxima Rodada'}
              </span>
            </button>

            <button
              type="button"
              className="remote-btn"
              disabled={!wsConnected}
              onClick={() => sendPayload({ action: 'bingo_start_pedra', value: 2 }, 'Abrindo Pedra Maior')}
            >
              <Swords size={18} />
              <span>Desempatar na Pedra Maior</span>
            </button>
          </div>
        );
      }

      return (
        <div className="remote-stack">
          <div className="remote-context-card is-bingo">
            <div className="remote-context-head">
              <Trophy size={20} />
              <strong>BINGO! Conferindo Cartela</strong>
            </div>
            <p className="remote-context-sub">
              {modeSummary} • {prizeInfo.formatted}
            </p>

            <div className="remote-grid-actions" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="remote-btn remote-btn--bingo"
                disabled={!wsConnected}
                onClick={() => sendCommand('bingo_confirm_card', '🎉 BINGO Confirmado!')}
              >
                <CheckCircle2 size={18} />
                <span>Confirmar 1 Ganhador</span>
              </button>

              <button
                type="button"
                className="remote-btn is-danger"
                disabled={!wsConnected}
                onClick={() => {
                  sendPayload({ action: 'sfx', effect: 'buzzer' });
                  sendCommand('bingo_reject_card', 'Cartela sem bingo — continua o jogo!');
                }}
              >
                <XCircle size={18} />
                <span>Cartela Falsa</span>
              </button>
            </div>

            <div className="remote-multi-bingo-bar">
              <span>Mais de 1 ganhador?</span>
              <div className="remote-chip-row">
                {[2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`remote-mini-chip ${multiPedraCount === n ? 'is-active' : ''}`}
                    onClick={() => setMultiPedraCount(n)}
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  className="remote-mini-chip"
                  onClick={() => setMultiPedraCount((n) => Math.max(2, n - 1))}
                  aria-label="Diminuir ganhadores"
                >
                  <Minus size={14} />
                </button>
                <button
                  type="button"
                  className="remote-mini-chip"
                  onClick={() => setMultiPedraCount((n) => Math.min(PEDRA_COUNT_MAX, n + 1))}
                  aria-label="Aumentar ganhadores"
                >
                  <Plus size={14} />
                </button>
                <button
                  type="button"
                  className="remote-btn is-active"
                  style={{ minHeight: 38, padding: '6px 10px', flex: '1 1 160px' }}
                  disabled={!wsConnected}
                  onClick={() =>
                    sendPayload(
                      { action: 'bingo_start_pedra', value: multiPedraCount },
                      `Pedra Maior para ${multiPedraCount} ganhadores!`
                    )
                  }
                >
                  <Swords size={16} />
                  <span>Pedra Maior ({multiPedraCount})</span>
                </button>
              </div>
            </div>
          </div>

          <div className="remote-context-card">
            <div className="remote-context-head">
              <QrCode size={16} />
              <strong>Validar Cartela por ID ou Foto QR</strong>
            </div>
            <RemoteCardChecker
              drawn={st.drawn}
              patternId={st.pattern_id}
              activePatterns={st.active_patterns}
              customPattern={st.custom_pattern}
              defaultSeed={st.card_batch.seed || st.card_seed}
              cardsPerCombo={st.card_batch.cardsPerCombo}
              batchStartId={st.card_batch.startId}
              gameMode={st.game_mode}
              naLoucaTarget={st.na_louca_target}
              disabled={!wsConnected}
              onConfirmValid={(code) => {
                setWinnerCardInput(code);
                sendCommand('bingo_confirm_card', `🎉 BINGO Confirmado (${code})!`);
              }}
              onRejectInvalid={() => {
                sendPayload({ action: 'sfx', effect: 'buzzer' });
                sendCommand('bingo_reject_card', 'Cartela sem bingo — continua!');
              }}
            />
          </div>

          <button
            type="button"
            className="remote-btn"
            disabled={!wsConnected}
            onClick={() => sendCommand('close_overlay', 'Voltando ao sorteio')}
          >
            <X size={17} />
            <span>Fechar BINGO e Continuar Sorteio</span>
          </button>
        </div>
      );
    }

    // 2. CONTEXTO: PEDRA MAIOR (DESEMPATE)
    if (syncState?.pedraOverlay && pedra && pedraStatus) {
      const nextIdx = pedraStatus.nextIndex;
      const nextParticipantName = nextIdx !== null ? pedra.names[nextIdx] || `Participante ${nextIdx + 1}` : null;
      const hasMorePrizes = st.current_prize_index < st.total_prizes;

      return (
        <div className="remote-stack">
          <div className="remote-context-card is-pedra">
            <div className="remote-context-head">
              <Swords size={18} />
              <strong>Pedra Maior — Desempate</strong>
            </div>
            <small className="remote-context-sub">
              {prizeInfo.formatted} • {pedra.round ? `${pedra.round}ª Rodada do desempate` : 'Etapa ativa'}
            </small>

            {pedra.step === 'count' && (
              <div className="remote-pedra-section">
                <span>Quantos participantes empataram? (2 a {PEDRA_COUNT_MAX})</span>
                <div className="remote-chip-row">
                  {[2, 3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className="remote-mini-chip is-lg"
                      disabled={!wsConnected}
                      onClick={() =>
                        sendPayload({ action: 'pedra_set_count', value: n }, `${n} participantes`)
                      }
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <div className="remote-chip-row" style={{ marginTop: 4 }}>
                  <button
                    type="button"
                    className="remote-mini-chip"
                    onClick={() => setMultiPedraCount((n) => Math.max(2, n - 1))}
                    aria-label="Diminuir participantes"
                  >
                    <Minus size={15} />
                  </button>
                  <strong style={{ minWidth: 32, textAlign: 'center', fontSize: '1.05rem' }}>
                    {multiPedraCount}
                  </strong>
                  <button
                    type="button"
                    className="remote-mini-chip"
                    onClick={() => setMultiPedraCount((n) => Math.min(PEDRA_COUNT_MAX, n + 1))}
                    aria-label="Aumentar participantes"
                  >
                    <Plus size={15} />
                  </button>
                  <button
                    type="button"
                    className="remote-btn is-active"
                    style={{ minHeight: 40, padding: '6px 12px', flex: '1 1 auto' }}
                    disabled={!wsConnected}
                    onClick={() =>
                      sendPayload({ action: 'pedra_set_count', value: multiPedraCount }, `${multiPedraCount} participantes`)
                    }
                  >
                    <ArrowRight size={16} />
                    <span>Avançar ({multiPedraCount})</span>
                  </button>
                </div>
              </div>
            )}

            {pedra.step === 'names' && (
              <div className="remote-pedra-section">
                <span>Nomes dos empatados ({pedraDraftNames.length}/{PEDRA_COUNT_MAX}):</span>
                <div className="remote-pedra-list">
                  {pedraDraftNames.map((name, idx) => (
                    <div key={idx} className="remote-pedra-name-row">
                      <span>#{idx + 1}</span>
                      <input
                        type="text"
                        className="remote-input"
                        maxLength={32}
                        value={name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPedraDraftNames((prev) => prev.map((x, i) => (i === idx ? val : x)));
                        }}
                        onBlur={() =>
                          sendPayload({ action: 'pedra_set_name', value: idx, text: name })
                        }
                        placeholder={`Participante ${idx + 1}`}
                      />
                      {pedraDraftNames.length > 2 && (
                        <button
                          type="button"
                          className="pedra-name-remove-btn"
                          disabled={!wsConnected}
                          onClick={() =>
                            sendPayload({ action: 'pedra_remove_participant', value: idx }, `Participante #${idx + 1} removido`)
                          }
                          aria-label={`Remover participante ${idx + 1}`}
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {pedraDraftNames.length < PEDRA_COUNT_MAX && (
                  <button
                    type="button"
                    className="remote-btn"
                    style={{ minHeight: 42, marginTop: 4 }}
                    disabled={!wsConnected}
                    onClick={() =>
                      sendPayload({ action: 'pedra_add_participant' }, '+1 ganhador incluído')
                    }
                  >
                    <UserPlus size={16} />
                    <span>+ Adicionar Ganhador</span>
                  </button>
                )}
                <div className="remote-grid-actions" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="remote-btn"
                    disabled={!wsConnected}
                    onClick={() => sendCommand('pedra_shuffle', 'Ordem sorteada!')}
                  >
                    <Shuffle size={17} />
                    <span>Sortear Ordem</span>
                  </button>
                  <button
                    type="button"
                    className="remote-btn remote-btn--bingo"
                    disabled={!wsConnected}
                    onClick={() => sendCommand('pedra_start_draw', 'Iniciando sorteio da Pedra!')}
                  >
                    <Play size={17} />
                    <span>Ir ao Sorteio</span>
                  </button>
                </div>
              </div>
            )}

            {pedra.step === 'order' && (
              <div className="remote-pedra-section">
                <span>Ordem definida na TV ({pedra.names.length}/{PEDRA_COUNT_MAX}):</span>
                <div className="remote-pedra-list">
                  {pedra.names.map((name, idx) => (
                    <div key={idx} className="remote-pedra-score-row">
                      <strong>{idx + 1}º {name}</strong>
                    </div>
                  ))}
                </div>
                {pedra.names.length < PEDRA_COUNT_MAX && (
                  <form
                    className="remote-pedra-add-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      sendPayload(
                        { action: 'pedra_add_participant', ...(pedraInlineName.trim() ? { text: pedraInlineName.trim() } : {}) },
                        '+1 ganhador incluído'
                      );
                      setPedraInlineName('');
                    }}
                  >
                    <input
                      type="text"
                      className="remote-input"
                      maxLength={32}
                      value={pedraInlineName}
                      onChange={(e) => setPedraInlineName(e.target.value)}
                      placeholder={`Nome do #${pedra.names.length + 1} (opcional)`}
                    />
                    <button type="submit" className="remote-mini-chip is-active" disabled={!wsConnected}>
                      <Plus size={15} />
                      <span>+</span>
                    </button>
                  </form>
                )}
                <div className="remote-grid-actions" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="remote-btn"
                    disabled={!wsConnected}
                    onClick={() => sendCommand('pedra_shuffle', 'Ordem re-sorteada!')}
                  >
                    <Shuffle size={17} />
                    <span>Re-sortear</span>
                  </button>
                  <button
                    type="button"
                    className="remote-btn remote-btn--bingo"
                    disabled={!wsConnected}
                    onClick={() => sendCommand('pedra_start_draw', 'Começando!')}
                  >
                    <Play size={17} />
                    <span>Iniciar Sorteio</span>
                  </button>
                </div>
              </div>
            )}

            {pedra.step === 'draw' && (
              <div className="remote-pedra-section">
                <div className="remote-pedra-list">
                  {pedra.names.map((name, idx) => {
                    const val = pedra.results[idx];
                    const isTurn = nextIdx === idx;
                    const isWinner = pedraStatus.winnerIndex === idx;
                    return (
                      <div
                        key={idx}
                        className={`remote-pedra-score-row ${isTurn ? 'is-turn' : ''} ${isWinner ? 'is-winner' : ''}`}
                      >
                        <span>
                          {isWinner ? '👑 ' : isTurn ? '👉 ' : ''}
                          {name || `Participante ${idx + 1}`}
                        </span>
                        <strong>{val !== null ? String(val).padStart(2, '0') : '—'}</strong>
                      </div>
                    );
                  })}
                </div>
                {pedra.names.length < PEDRA_COUNT_MAX && !syncState.pedraDrawing && (
                  <form
                    className="remote-pedra-add-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      sendPayload(
                        { action: 'pedra_add_participant', ...(pedraInlineName.trim() ? { text: pedraInlineName.trim() } : {}) },
                        '+1 ganhador incluído no desempate'
                      );
                      setPedraInlineName('');
                    }}
                  >
                    <input
                      type="text"
                      className="remote-input"
                      maxLength={32}
                      value={pedraInlineName}
                      onChange={(e) => setPedraInlineName(e.target.value)}
                      placeholder={`Incluir #${pedra.names.length + 1} (opcional)`}
                    />
                    <button type="submit" className="remote-mini-chip is-active" disabled={!wsConnected}>
                      <UserPlus size={14} />
                      <span>Incluir</span>
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>

          {pedra.step === 'draw' && nextParticipantName && (
            <button
              type="button"
              className="remote-hero-btn remote-hero-btn--gold"
              disabled={!wsConnected || syncState.pedraDrawing}
              onClick={() => sendCommand('pedra_draw_next', `Sorteando para ${nextParticipantName}`)}
            >
              <Dices size={22} />
              <span>
                {syncState.pedraDrawing ? 'SORTEANDO PEDRA...' : `SORTEAR PARA ${nextParticipantName.toUpperCase()}`}
              </span>
            </button>
          )}

          {pedra.step === 'draw' && pedraStatus.isTie && (
            <button
              type="button"
              className="remote-hero-btn remote-hero-btn--gold"
              disabled={!wsConnected}
              onClick={() => sendCommand('pedra_tiebreaker', 'Iniciando desempate!')}
            >
              <Swords size={22} />
              <span>NOVO DESEMPATE ENTRE EMPATADOS</span>
            </button>
          )}

          {pedra.step === 'draw' && pedraStatus.winnerIndex !== null && (
            <button
              type="button"
              className="remote-hero-btn remote-hero-btn--gold"
              disabled={!wsConnected}
              onClick={() =>
                sendCommand(
                  hasMorePrizes ? 'bingo_complete_prize' : 'pedra_finish_next_round',
                  hasMorePrizes ? 'Avançando prêmio!' : 'Iniciando próxima rodada!'
                )
              }
            >
              <Trophy size={22} />
              <span>
                {hasMorePrizes ? 'Confirmar Prêmio e Continuar' : 'Encerrar e Próxima Rodada'}
              </span>
            </button>
          )}

          <button
            type="button"
            className="remote-btn"
            disabled={!wsConnected || syncState.pedraDrawing}
            onClick={() => sendCommand('close_overlay', 'Fechando Pedra Maior')}
          >
            <X size={17} />
            <span>Fechar Pedra Maior</span>
          </button>
        </div>
      );
    }

    // 3. CONTEXTO: MINI-GAMES NO TELÃO
    if (syncState?.miniGame?.active) {
      const mg = syncState.miniGame;
      const winnerEntry = mg.winnerIndex !== null ? mg.entries[mg.winnerIndex] : null;
      return (
        <div className="remote-stack">
          <div className="remote-context-card">
            <div className="remote-context-head">
              <Gamepad2 size={18} />
              <strong>Mini-Game no Telão</strong>
            </div>
            <p className="remote-context-sub">{mg.title || 'Roleta ao vivo'}</p>

            <div className="remote-grid-actions" style={{ marginTop: 8 }}>
              <button
                type="button"
                className={`remote-btn ${mg.tab === 'bicho' ? 'is-active' : ''}`}
                disabled={!wsConnected || mg.drawing}
                onClick={() => sendPayload({ action: 'minigame_tab', mode: 'bicho' }, 'Jogo do Bicho')}
              >
                <span>🦁 Jogo do Bicho</span>
              </button>
              <button
                type="button"
                className={`remote-btn ${mg.tab === 'nomes' ? 'is-active' : ''}`}
                disabled={!wsConnected || mg.drawing}
                onClick={() => sendPayload({ action: 'minigame_tab', mode: 'nomes' }, 'Jogo dos Nomes')}
              >
                <Users size={16} />
                <span>Jogo dos Nomes</span>
              </button>
            </div>

            {winnerEntry && (
              <div className="remote-verdict is-win" style={{ marginTop: 10 }}>
                <Trophy size={20} />
                <div>
                  <strong>
                    {winnerEntry.emoji ? `${winnerEntry.emoji} ` : ''}
                    {winnerEntry.label}
                  </strong>
                  <small>
                    {winnerEntry.buyer ? `Comprador: ${winnerEntry.buyer}` : 'Sorteado agora no telão!'}
                  </small>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="remote-hero-btn remote-hero-btn--gold"
            disabled={!wsConnected || mg.drawing}
            onClick={() => sendCommand('minigame_spin', 'Girando roleta no telão!')}
          >
            <Dices size={22} />
            <span>{mg.drawing ? 'GIRANDO ROLETA...' : 'GIRAR ROLETA NO TELÃO'}</span>
          </button>

          <button
            type="button"
            className="remote-btn"
            disabled={!wsConnected || mg.drawing}
            onClick={() => sendCommand('minigame_close', 'Fechando Mini-Game')}
          >
            <X size={17} />
            <span>Fechar Mini-Game</span>
          </button>
        </div>
      );
    }

    // 4. CONTEXTO: CONFERÊNCIA NA TV
    if (syncState?.reviewOverlay) {
      const mode = syncState.reviewViewMode ?? 'grid';
      return (
        <div className="remote-stack">
          <div className="remote-context-card">
            <div className="remote-context-head">
              <Eye size={18} />
              <strong>Conferência Aberta na TV</strong>
            </div>
            <p className="remote-context-sub">{drawnCount} de {TOTAL_NUMBERS} pedras sorteadas</p>

            <div className="remote-grid-actions" style={{ marginTop: 8 }}>
              <button
                type="button"
                className={`remote-btn ${mode === 'grid' ? 'is-active' : ''}`}
                disabled={!wsConnected}
                onClick={() => sendPayload({ action: 'review_mode', mode: 'grid' }, 'Grade B-I-N-G-O')}
              >
                <Grid3X3 size={17} />
                <span>Grade B-I-N-G-O</span>
              </button>
              <button
                type="button"
                className={`remote-btn ${mode === 'order' ? 'is-active' : ''}`}
                disabled={!wsConnected}
                onClick={() => sendPayload({ action: 'review_mode', mode: 'order' }, 'Ordem Cronológica')}
              >
                <ListOrdered size={17} />
                <span>Ordem Sorteio</span>
              </button>
            </div>
          </div>

          {renderQuickBallLookup()}

          <button
            type="button"
            className="remote-hero-btn remote-hero-btn--gold"
            disabled={!wsConnected}
            onClick={() => sendCommand('close_overlay', 'Voltando ao sorteio')}
          >
            <X size={20} />
            <span>VOLTAR AO SORTEIO</span>
          </button>
        </div>
      );
    }

    // 5. CONTEXTO: INTERVALO ATIVO NA TV
    if (intermissionActive) {
      return (
        <div className="remote-stack">
          <div className="remote-context-card is-amber">
            <div className="remote-context-head">
              <Coffee size={18} />
              <strong>Intervalo Exibido na TV</strong>
            </div>
            <p className="remote-context-sub">
              {st.intermission.title}
              {remainingIntermissionSec > 0 ? ` • ⏱️ ${mm}:${ss}` : ''}
            </p>

            <div className="remote-chip-row" style={{ marginTop: 10 }}>
              {[1, 5, 10].map((min) => (
                <button
                  key={min}
                  type="button"
                  className="remote-mini-chip"
                  disabled={!wsConnected}
                  onClick={() =>
                    sendPayload({ action: 'intermission_timer', value: min }, `+${min} min no timer`)
                  }
                >
                  <Clock size={12} /> +{min}m
                </button>
              ))}
              <button
                type="button"
                className="remote-mini-chip"
                disabled={!wsConnected}
                onClick={() => sendPayload({ action: 'intermission_timer', value: 0 }, 'Timer removido')}
              >
                Sem Timer
              </button>
            </div>

            <div className="remote-grid-actions" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="remote-btn"
                disabled={!wsConnected}
                onClick={() => sendPayload({ action: 'intermission_preset', mode: 'break5' }, 'Intervalo 5 min')}
              >
                <span>☕ Intervalo 5m</span>
              </button>
              <button
                type="button"
                className="remote-btn"
                disabled={!wsConnected}
                onClick={() => sendPayload({ action: 'intermission_preset', mode: 'cards' }, 'Venda de cartelas')}
              >
                <span>🎟️ Venda Cartelas</span>
              </button>
              <button
                type="button"
                className="remote-btn"
                disabled={!wsConnected}
                onClick={() => sendPayload({ action: 'intermission_preset', mode: 'pix' }, 'PIX no telão')}
              >
                <span>💸 PIX no Telão</span>
              </button>
              <button
                type="button"
                className="remote-btn"
                disabled={!wsConnected}
                onClick={() => sendPayload({ action: 'intermission_preset', mode: 'next_round' }, 'Próxima rodada')}
              >
                <span>🔔 Próxima Rodada</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            className="remote-hero-btn remote-hero-btn--gold"
            disabled={!wsConnected}
            onClick={() => sendCommand('intermission_toggle', 'Intervalo encerrado!')}
          >
            <Play size={22} />
            <span>ENCERRAR INTERVALO E VOLTAR</span>
          </button>
        </div>
      );
    }

    // 6. CONTEXTO: PREPARANDO RODADA (RoundSetupModal ABERTO NO ESTÚDIO)
    if (syncState?.roundSetupOpen) {
      return (
        <div className="remote-stack">
          <div className="remote-context-card">
            <div className="remote-context-head">
              <Sparkles size={18} />
              <strong>Preparando {roundHeading}</strong>
            </div>
            <p className="remote-context-sub">
              {modeSummary} • {prizeInfo.formatted}
            </p>
            <small style={{ color: 'var(--text-muted)' }}>
              A tela de abertura está sendo exibida no telão. Você pode iniciar a rodada direto daqui:
            </small>
          </div>

          <button
            type="button"
            className="remote-hero-btn remote-hero-btn--gold"
            disabled={!wsConnected}
            onClick={() => sendCommand('round_quick_start', `${st.round_number}ª Rodada iniciada!`)}
          >
            <Play size={22} />
            <span>INICIAR {st.round_number}ª RODADA AGORA</span>
          </button>
        </div>
      );
    }

    // 7. CONTEXTO PADRÃO: SORTEIO AO VIVO
    return (
      <div className="remote-stack">
        <section className="remote-ball-stage">
          {currentNum && currentPalette ? (
            <div
              className={`remote-ball-badge ${isDrawing ? 'is-drawing' : ''}`}
              style={{
                background: `radial-gradient(circle at 32% 28%, ${currentPalette.light}, ${currentPalette.primary} 62%, ${currentPalette.dark})`,
                color: currentPalette.text,
              }}
            >
              <small>{currentLetter}</small>
              <strong>{String(currentNum).padStart(2, '0')}</strong>
            </div>
          ) : (
            <div className="remote-ball-empty">
              <span>{isDrawing ? 'Girando...' : 'Pronto'}</span>
            </div>
          )}

          <div className="remote-ball-stats">
            <div className="remote-stat-chip">
              <strong>{drawnCount}</strong>
              <span>/{TOTAL_NUMBERS} sorteadas</span>
            </div>
            <span className="remote-mode-chip">{modeSummary}</span>
          </div>
        </section>

        {porUmaBolaStats && (
          <div className={`remote-radar-strip ${porUmaBolaStats.winnersCount > 0 ? 'is-winner' : porUmaBolaStats.oneAwayCount > 0 ? 'is-hot' : ''}`}>
            {st.game_mode === 'pe_frio' ? (
              <>
                <Snowflake size={15} />
                <span>
                  Pé Frio: <strong>{porUmaBolaStats.peFrio?.survivorsCount ?? 0}</strong> cartela(s) com 0 acertos
                </span>
              </>
            ) : porUmaBolaStats.winnersCount > 0 ? (
              <>
                <Trophy size={15} />
                <span>
                  <strong>{porUmaBolaStats.winnersCount}</strong> cartela(s) batida(s) no lote!
                </span>
              </>
            ) : porUmaBolaStats.oneAwayCount > 0 ? (
              <>
                <Flame size={15} />
                <span>
                  <strong>{porUmaBolaStats.oneAwayCount}</strong> por 1 bola
                  {porUmaBolaStats.hotNumbers.length > 0
                    ? ` (${porUmaBolaStats.hotNumbers
                        .slice(0, 3)
                        .map((h) => `${numberToLetter(h.number)}-${String(h.number).padStart(2, '0')}`)
                        .join(', ')})`
                    : ''}
                </span>
              </>
            ) : (
              <>
                <Flame size={15} />
                <span>Radar ativo: {porUmaBolaStats.totalCards} cartelas (#{st.card_batch.startId}–#{st.card_batch.startId + porUmaBolaStats.totalCards - 1})</span>
              </>
            )}
          </div>
        )}

        <button
          type="button"
          className={`remote-hero-btn ${
            finished
              ? 'is-disabled'
              : autoMode && autoRunning
                ? 'remote-hero-btn--red'
                : 'remote-hero-btn--gold'
          }`}
          disabled={!wsConnected || finished || (!autoMode && isDrawing)}
          onClick={() =>
            sendCommand(
              'draw',
              autoMode ? (autoRunning ? 'Pausado' : 'Auto retomado') : 'Sorteio acionado!'
            )
          }
        >
          {autoMode ? (
            autoRunning ? (
              <>
                <Pause size={24} />
                <span>PAUSAR AUTO</span>
              </>
            ) : (
              <>
                <Play size={24} />
                <span>INICIAR AUTO</span>
              </>
            )
          ) : (
            <>
              <Sparkles size={24} />
              <span>{isDrawing ? 'SORTEANDO...' : 'SORTEAR BOLA'}</span>
            </>
          )}
        </button>

        {autoMode && (
          <label className="remote-slider-row">
            <span>Intervalo Auto: <strong>{st.auto_interval.toFixed(1)}s</strong></span>
            <input
              type="range"
              min={3}
              max={10}
              step={0.5}
              value={st.auto_interval}
              disabled={!wsConnected}
              onChange={(e) =>
                sendPayload({ action: 'set_auto_interval', value: parseFloat(e.target.value) })
              }
            />
          </label>
        )}

        <div className="remote-grid-actions">
          <button
            type="button"
            className="remote-btn"
            disabled={!wsConnected || !currentNum}
            onClick={() => sendCommand('repeat', 'Repetindo locução')}
          >
            <Megaphone size={18} />
            <span>Repetir Bola</span>
          </button>

          <button
            type="button"
            className={`remote-btn ${autoMode ? 'is-active' : ''}`}
            disabled={!wsConnected}
            onClick={() =>
              sendPayload(
                { action: 'set_auto_mode', bool: !autoMode },
                !autoMode ? 'Modo Automático' : 'Modo Manual'
              )
            }
          >
            <Sliders size={18} />
            <span>{autoMode ? 'Auto (Ir p/ Manual)' : 'Ir p/ Automático'}</span>
          </button>

          <button
            type="button"
            className="remote-btn remote-btn--bingo"
            disabled={!wsConnected || drawnCount === 0}
            onClick={() => sendCommand('bingo', 'BINGO! exibido na TV')}
          >
            <Trophy size={18} />
            <span>BINGO!</span>
          </button>

          <button
            type="button"
            className="remote-btn"
            disabled={!wsConnected}
            onClick={() => sendCommand('review', 'Abrindo Conferência na TV')}
          >
            <Eye size={18} />
            <span>Conferência</span>
          </button>

          <button
            type="button"
            className={`remote-btn ${undoArmed ? 'is-amber' : ''}`}
            disabled={!wsConnected || isDrawing || drawnCount === 0}
            onClick={handleUndoClick}
          >
            <Undo2 size={18} />
            <span>{undoArmed ? 'Confirmar Desfazer?' : 'Desfazer Bola'}</span>
          </button>

          <button
            type="button"
            className="remote-btn"
            disabled={!wsConnected}
            onClick={() => sendCommand('intermission_toggle', 'Abrindo Intervalo na TV')}
          >
            <Coffee size={18} />
            <span>Intervalo TV</span>
          </button>
        </div>

        <div className="remote-quick-sfx-bar">
          <button
            type="button"
            className="remote-sfx-chip"
            disabled={!wsConnected}
            onClick={() => sendPayload({ action: 'sfx', effect: 'drumroll' }, '🥁 Tambores')}
          >
            🥁
          </button>
          <button
            type="button"
            className="remote-sfx-chip"
            disabled={!wsConnected}
            onClick={() => sendPayload({ action: 'sfx', effect: 'applause' }, '👏 Aplausos')}
          >
            👏
          </button>
          <button
            type="button"
            className="remote-sfx-chip"
            disabled={!wsConnected}
            onClick={() => sendPayload({ action: 'sfx', effect: 'stinger' }, '🔔 Vinheta')}
          >
            🔔
          </button>
          <button
            type="button"
            className="remote-sfx-chip is-warn"
            disabled={!wsConnected}
            onClick={() => sendPayload({ action: 'sfx', effect: 'buzzer' }, '📢 Buzina')}
          >
            📢
          </button>
        </div>
      </div>
    );
  };

  const renderTelaoTab = () => (
    <div className="remote-stack">
      <div className="remote-context-card">
        <div className="remote-context-head">
          <Monitor size={18} />
          <strong>Telas do Telão (TV)</strong>
        </div>
        <div className="remote-grid-actions" style={{ marginTop: 10 }}>
          <button
            type="button"
            className={`remote-btn ${intermissionActive ? 'is-amber' : ''}`}
            disabled={!wsConnected}
            onClick={() =>
              sendCommand(
                'intermission_toggle',
                intermissionActive ? 'Intervalo encerrado' : 'Intervalo na TV'
              )
            }
          >
            <Coffee size={18} />
            <span>{intermissionActive ? 'Sair Intervalo' : 'Intervalo TV'}</span>
          </button>

          <button
            type="button"
            className={`remote-btn ${syncState?.winnersWall?.active ? 'is-active' : ''}`}
            disabled={!wsConnected}
            onClick={() => sendCommand('winners_wall_toggle', 'Mural de Ganhadores alternado')}
          >
            <Award size={18} />
            <span>Mural Ganhadores</span>
          </button>

          <button
            type="button"
            className={`remote-btn ${syncState?.miniGame?.active ? 'is-active' : ''}`}
            disabled={!wsConnected}
            onClick={() => sendCommand('minigame_open', 'Mini-Games aberto')}
          >
            <Gamepad2 size={18} />
            <span>Mini-Games</span>
          </button>

          <button
            type="button"
            className={`remote-btn ${syncState?.pedraOverlay ? 'is-active' : ''}`}
            disabled={!wsConnected}
            onClick={() => sendCommand('pedra_open', 'Pedra Maior aberto')}
          >
            <Swords size={18} />
            <span>Pedra Maior</span>
          </button>

          <button
            type="button"
            className={`remote-btn ${syncState?.reviewOverlay ? 'is-active' : ''}`}
            disabled={!wsConnected}
            onClick={() => sendCommand('review', 'Conferência alternada')}
          >
            <Eye size={18} />
            <span>Conferência</span>
          </button>

          <button
            type="button"
            className="remote-btn"
            disabled={!wsConnected}
            onClick={() => sendCommand('close_overlay', 'Fechando tela ativa')}
          >
            <X size={18} />
            <span>Voltar p/ Globo</span>
          </button>
        </div>
      </div>

      <div className="remote-context-card">
        <div className="remote-context-head">
          <Coffee size={16} />
          <strong>Atalhos de Intervalo Rápido</strong>
        </div>
        <div className="remote-grid-actions" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="remote-btn"
            disabled={!wsConnected}
            onClick={() => sendPayload({ action: 'intermission_preset', mode: 'break5' }, 'Intervalo 5 min')}
          >
            <span>☕ Intervalo 5m</span>
          </button>
          <button
            type="button"
            className="remote-btn"
            disabled={!wsConnected}
            onClick={() => sendPayload({ action: 'intermission_preset', mode: 'cards' }, 'Venda de cartelas')}
          >
            <span>🎟️ Venda Cartelas</span>
          </button>
          <button
            type="button"
            className="remote-btn"
            disabled={!wsConnected}
            onClick={() => sendPayload({ action: 'intermission_preset', mode: 'pix' }, 'PIX no telão')}
          >
            <span>💸 PIX no Telão</span>
          </button>
          <button
            type="button"
            className="remote-btn"
            disabled={!wsConnected}
            onClick={() => sendPayload({ action: 'intermission_preset', mode: 'next_round' }, 'Próxima rodada')}
          >
            <span>🔔 Próxima Rodada</span>
          </button>
        </div>
      </div>
    </div>
  );

  const renderConferirTab = () => (
    <div className="remote-stack">
      {renderQuickBallLookup()}

      {st && (
        <div className="remote-context-card">
          <div className="remote-context-head">
            <ClipboardCheck size={17} />
            <strong>Validar Cartela Offline (sem parar o jogo)</strong>
          </div>
          <p className="remote-context-sub">{modeSummary}</p>
          <RemoteCardChecker
            drawn={st.drawn}
            patternId={st.pattern_id}
            activePatterns={st.active_patterns}
            customPattern={st.custom_pattern}
            defaultSeed={st.card_batch.seed || st.card_seed}
            cardsPerCombo={st.card_batch.cardsPerCombo}
            batchStartId={st.card_batch.startId}
            gameMode={st.game_mode}
            naLoucaTarget={st.na_louca_target}
          />
        </div>
      )}
    </div>
  );

  const renderPalcoTab = () => (
    <div className="remote-stack">
      {st && (
        <div className="remote-context-card">
          <div className="remote-context-head">
            <Volume2 size={18} />
            <strong>Áudio do Estúdio</strong>
          </div>

          <div className="remote-audio-toggles">
            <button
              type="button"
              className={`remote-btn ${st.narrator_enabled ? 'is-active' : ''}`}
              disabled={!wsConnected}
              onClick={() => sendCommand('audio_toggle_narrator', 'Narrador alternado')}
            >
              <Megaphone size={17} />
              <span>Narrador {st.narrator_enabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              className={`remote-btn ${st.sfx_enabled ? 'is-active' : ''}`}
              disabled={!wsConnected}
              onClick={() => sendCommand('audio_toggle_sfx', 'Efeitos alternados')}
            >
              <Volume2 size={17} />
              <span>Efeitos {st.sfx_enabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              className={`remote-btn ${st.bgm_enabled ? 'is-active' : ''}`}
              disabled={!wsConnected}
              onClick={() => sendCommand('audio_toggle_bgm', 'Música alternada')}
            >
              <Music size={17} />
              <span>Música {st.bgm_enabled ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          <label className="remote-slider-row" style={{ marginTop: 10 }}>
            <span>Volume Geral: <strong>{Math.round(st.volume * 100)}%</strong></span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={st.volume}
              disabled={!wsConnected}
              onChange={(e) =>
                sendPayload({ action: 'audio_set_volume', value: parseFloat(e.target.value) })
              }
            />
          </label>
        </div>
      )}

      <section className="remote-soundboard" aria-label="Soundboard de Palco">
        <div className="remote-soundboard-head">Efeitos de Palco (Soundboard)</div>
        <div className="remote-soundboard-grid">
          <button
            type="button"
            className="remote-sfx-btn"
            disabled={!wsConnected}
            onClick={() => sendPayload({ action: 'sfx', effect: 'drumroll' }, '🥁 Rufar de tambores')}
          >
            <Drum size={18} />
            <span>Tambores</span>
          </button>
          <button
            type="button"
            className="remote-sfx-btn"
            disabled={!wsConnected}
            onClick={() => sendPayload({ action: 'sfx', effect: 'applause' }, '👏 Aplausos')}
          >
            <HeartHandshake size={18} />
            <span>Aplausos</span>
          </button>
          <button
            type="button"
            className="remote-sfx-btn"
            disabled={!wsConnected}
            onClick={() => sendPayload({ action: 'sfx', effect: 'stinger' }, '🎺 Vinheta')}
          >
            <BellRing size={18} />
            <span>Vinheta</span>
          </button>
          <button
            type="button"
            className="remote-sfx-btn is-warn"
            disabled={!wsConnected}
            onClick={() => sendPayload({ action: 'sfx', effect: 'buzzer' }, '📢 Cartela falsa')}
          >
            <VolumeX size={18} />
            <span>Buzina</span>
          </button>
        </div>
      </section>
    </div>
  );

  return (
    <div className="remote-shell remote-shell--tabs">
      <header className="remote-topbar">
        <div className="remote-topbar-info">
          <strong>{st?.event_title || 'BINGO PRO'}</strong>
          <span>
            {st ? `${roundHeading} • ${prizeInfo.formatted}` : 'Sincronizando...'}
          </span>
        </div>

        <div className="remote-topbar-actions">
          <span className={`remote-conn-pill ${wsConnected ? 'is-online' : ''}`}>
            {wsConnected ? <Wifi size={14} /> : <WifiOff size={14} />}
            <span>{wsConnected ? activeContextLabel : 'Offline'}</span>
          </span>
          <button
            type="button"
            className="icon-chip"
            onClick={handleDisconnect}
            title="Trocar PIN / Sair"
            aria-label="Sair do controle remoto"
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      <main className="remote-main">
        {activeTab === 'jogo' && renderJogoTab()}
        {activeTab === 'telao' && renderTelaoTab()}
        {activeTab === 'conferir' && renderConferirTab()}
        {activeTab === 'palco' && renderPalcoTab()}
      </main>

      {feedback && (
        <div className="remote-toast remote-toast--above-nav" role="status" aria-live="polite">
          {feedback}
        </div>
      )}

      <nav className="remote-bottom-nav" aria-label="Navegação do Controle Remoto">
        <button
          type="button"
          className={`remote-nav-btn ${activeTab === 'jogo' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('jogo')}
        >
          <Sparkles size={19} />
          <span>Jogo</span>
        </button>
        <button
          type="button"
          className={`remote-nav-btn ${activeTab === 'telao' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('telao')}
        >
          <Monitor size={19} />
          <span>Telão</span>
        </button>
        <button
          type="button"
          className={`remote-nav-btn ${activeTab === 'conferir' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('conferir')}
        >
          <QrCode size={19} />
          <span>Conferir</span>
        </button>
        <button
          type="button"
          className={`remote-nav-btn ${activeTab === 'palco' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('palco')}
        >
          <RotateCcw size={19} />
          <span>Palco</span>
        </button>
      </nav>
    </div>
  );
};
