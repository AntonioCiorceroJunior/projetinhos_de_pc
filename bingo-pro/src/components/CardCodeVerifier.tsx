import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  QrCode,
  Search,
  Snowflake,
  Star,
  XCircle,
} from 'lucide-react';
import { audioEngine } from '../audio';
import {
  BINGO_LETTERS,
  BingoPatternId,
  COLUMN_COLORS,
  GameMode,
} from '../types';
import {
  formatCardCode,
  generateBingoCard,
  normalizeSeed,
  parseCardQrPayload,
} from '../utils/cardGenerator';
import { checkMultiPatternWin, evaluateNaLoucaCard, normalizeActivePatterns } from '../utils/patterns';

interface CardCodeVerifierProps {
  drawn: number[];
  patternId: BingoPatternId;
  activePatterns?: BingoPatternId[];
  customPattern: boolean[][];
  defaultSeed: string;
  initialCode?: string;
  cardsPerCombo?: number;
  batchStartId?: number;
  gameMode?: GameMode;
  naLoucaTarget?: number;
  onVerdict?: (verdict: 'valid' | 'invalid') => void;
}

export const CardCodeVerifier: React.FC<CardCodeVerifierProps> = ({
  drawn,
  patternId,
  activePatterns,
  customPattern,
  defaultSeed,
  initialCode = '1',
  cardsPerCombo = 1,
  batchStartId = 1,
  gameMode = 'normal',
  naLoucaTarget = 5,
  onVerdict,
}) => {
  const [codeInput, setCodeInput] = useState<string>(initialCode);
  const [seedInput, setSeedInput] = useState<string>(() => normalizeSeed(defaultSeed));
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [qrScanNotice, setQrScanNotice] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialCode && initialCode.trim()) {
      setCodeInput(initialCode.trim());
    }
  }, [initialCode]);

  useEffect(() => {
    setSeedInput(normalizeSeed(defaultSeed));
  }, [defaultSeed]);

  const stopQrScanner = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setScannerOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      stopQrScanner();
    };
  }, [stopQrScanner]);

  const startQrScanner = async () => {
    setCameraError(null);
    setQrScanNotice(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Câmera não disponível neste dispositivo/navegador.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 960 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setScannerOpen(true);

      window.setTimeout(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play().catch(() => {});

        if (scanTimerRef.current !== null) window.clearInterval(scanTimerRef.current);
        scanTimerRef.current = window.setInterval(() => {
          const v = videoRef.current;
          const canvas = canvasRef.current;
          if (!v || !canvas || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return;
          const w = Math.min(720, v.videoWidth);
          const h = Math.round((v.videoHeight / v.videoWidth) * w);
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(v, 0, 0, w, h);
          const img = ctx.getImageData(0, 0, w, h);
          const decoded = jsQR(img.data, w, h, { inversionAttempts: 'attemptBoth' });
          if (decoded?.data) {
            const parsed = parseCardQrPayload(decoded.data);
            if (parsed) {
              audioEngine.unlock();
              audioEngine.playClick();
              setCodeInput(String(parsed.id));
              if (parsed.seed) {
                setSeedInput(parsed.seed);
              }
              setQrScanNotice(
                parsed.validChecksum
                  ? `QR lido: Cartela ${formatCardCode(parsed.id)} (Série ${parsed.seed ?? seedInput})`
                  : `Atenção: QR da cartela ${formatCardCode(parsed.id)} com checksum inválido!`
              );
              stopQrScanner();
            }
          }
        }, 180);
      }, 60);
    } catch {
      setCameraError('Permissão de câmera negada ou câmera ocupada.');
      stopQrScanner();
    }
  };

  const parsedInput = useMemo(() => parseCardQrPayload(codeInput), [codeInput]);
  const effectiveSeed = parsedInput?.seed ?? normalizeSeed(seedInput);

  const verification = useMemo(() => {
    if (!parsedInput) return null;
    const card = generateBingoCard(parsedInput.id, effectiveSeed);
    const drawnSet = new Set(drawn);
    const matchedCells = Array.from({ length: 5 }, (_, r) =>
      Array.from({ length: 5 }, (_, c) => {
        if (r === 2 && c === 2) return true;
        return drawnSet.has(card.grid[r][c]);
      })
    );
    const activeList = normalizeActivePatterns(activePatterns, patternId);
    const naLoucaResult =
      gameMode === 'na_louca' ? evaluateNaLoucaCard(matchedCells, naLoucaTarget, true) : null;
    const winResult = naLoucaResult
      ? {
          isWinner: naLoucaResult.isWinner,
          matchedPatterns: naLoucaResult.isWinner
            ? [
                {
                  patternId: 'full_card' as BingoPatternId,
                  patternName: `${naLoucaResult.target} na Louca`,
                  patternShortName: `${naLoucaResult.target} na Louca`,
                  variantLabel: naLoucaResult.description,
                  cells: [] as Array<[number, number]>,
                },
              ]
            : [],
          nearMisses: [],
          closestPatterns: [],
          primaryDescription: naLoucaResult.description,
          bestMissingCount: naLoucaResult.remainingNeeded,
          bestMissingCells: [] as Array<[number, number]>,
          winningCellMask: naLoucaResult.winningCellMask,
        }
      : checkMultiPatternWin(matchedCells, activeList, customPattern, true);
    const missingNumbers = naLoucaResult
      ? []
      : winResult.bestMissingCells
          .map(([r, c]) => card.grid[r][c])
          .filter((n) => n > 0)
          .sort((a, b) => a - b);

    const comboNumber =
      cardsPerCombo > 1 && card.id >= batchStartId
        ? Math.floor((card.id - batchStartId) / cardsPerCombo) + 1
        : null;

    let peFrioHits = 0;
    for (let r = 0; r < 5; r += 1) {
      for (let c = 0; c < 5; c += 1) {
        if (card.grid[r][c] > 0 && drawnSet.has(card.grid[r][c])) {
          peFrioHits += 1;
        }
      }
    }

    return {
      card,
      matchedCells,
      winResult,
      naLoucaResult,
      missingNumbers,
      comboNumber,
      peFrioHits,
      validChecksum: parsedInput.validChecksum,
    };
  }, [parsedInput, effectiveSeed, drawn, activePatterns, patternId, customPattern, cardsPerCombo, batchStartId, gameMode, naLoucaTarget]);

  return (
    <div className="code-verifier">
      <div className="code-verifier-controls">
        <label className="studio-field" style={{ flex: '1 1 200px' }}>
          <span>ID da Cartela ou Código QR</span>
          <div className="code-input-wrap">
            <Search size={16} />
            <input
              type="text"
              className="studio-input"
              value={codeInput}
              onChange={(e) => {
                setCodeInput(e.target.value);
                setQrScanNotice(null);
              }}
              placeholder="Ex.: 42, #0042 ou BPRO1:..."
              aria-label="Número ou código QR da cartela"
            />
          </div>
        </label>

        <label className="studio-field" style={{ width: 170 }}>
          <span>Série / Seed</span>
          <input
            type="text"
            className="studio-input"
            maxLength={32}
            value={seedInput}
            onChange={(e) => setSeedInput(e.target.value.toUpperCase())}
            placeholder="BINGO-2026"
            aria-label="Série da cartela"
          />
        </label>

        <div className="code-verifier-qr-btn-col">
          {scannerOpen ? (
            <button type="button" className="sec-btn sec-btn--danger" onClick={stopQrScanner}>
              <CameraOff size={16} />
              <span>Parar QR</span>
            </button>
          ) : (
            <button type="button" className="primary-gold-btn" onClick={() => void startQrScanner()}>
              <QrCode size={16} />
              <span>Ler QR (Câmera)</span>
            </button>
          )}
        </div>
      </div>

      {cameraError && (
        <div className="audio-test-badge is-err">
          <AlertTriangle size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          {cameraError}
        </div>
      )}

      {qrScanNotice && (
        <div className={`audio-test-badge ${verification && !verification.validChecksum ? 'is-err' : 'is-ok'}`}>
          {qrScanNotice}
        </div>
      )}

      {scannerOpen && (
        <div className="qr-scanner-viewport">
          <video ref={videoRef} playsInline muted className="qr-scanner-video" />
          <canvas ref={canvasRef} style={{ display: 'none' }} />
          <div className="qr-scanner-reticle">
            <Camera size={16} />
            <span>Aponte para o QR Code da cartela...</span>
          </div>
        </div>
      )}

      {!verification ? (
        <div className="code-verifier-empty">
          Digite o número da cartela (ex.: <strong>15</strong>) ou aponte a câmera para o QR Code impresso.
        </div>
      ) : (
        <div className="code-verifier-result">
          <div className="code-verifier-card-panel">
            <div className="code-verifier-card-head">
              <div>
                <strong>Cartela {verification.card.code}</strong>
                <span>
                  Série: {verification.card.seed}
                  {verification.comboNumber ? ` • Combo ${verification.comboNumber}` : ''}
                </span>
              </div>
              {!verification.validChecksum && (
                <span className="verifier-warn-pill">Checksum inválido</span>
              )}
            </div>

            <div className="verifier-grid-5x5">
              {BINGO_LETTERS.map((letter) => {
                const pal = COLUMN_COLORS[letter];
                return (
                  <div
                    key={letter}
                    className="verifier-grid-header"
                    style={{ background: pal.primary, color: pal.text }}
                  >
                    {letter}
                  </div>
                );
              })}

              {verification.card.grid.map((row, r) =>
                row.map((val, c) => {
                  const isCenter = r === 2 && c === 2;
                  const isMatched = verification.matchedCells[r][c];
                  const isWinningCell = verification.winResult.winningCellMask[r]?.[c] ?? false;

                  return (
                    <div
                      key={`${r}-${c}`}
                      className={`verifier-grid-cell ${isCenter ? 'is-free' : ''} ${isMatched ? 'is-matched' : ''} ${
                        isWinningCell ? 'is-winning-cell' : ''
                      }`}
                    >
                      {isCenter ? <Star size={16} /> : String(val).padStart(2, '0')}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="code-verifier-verdict-panel">
            {gameMode === 'pe_frio' ? (
              <div className={`verdict-banner ${verification.peFrioHits === 0 ? 'is-winner' : 'is-pending'}`}>
                <Snowflake size={28} />
                <div>
                  <strong>
                    {verification.peFrioHits === 0
                      ? '❄️ INVICTA NO PÉ FRIO! (0 marcações)'
                      : `Eliminada no Pé Frio (${verification.peFrioHits} ${verification.peFrioHits === 1 ? 'acerto' : 'acertos'})`}
                  </strong>
                  <p>
                    {verification.peFrioHits === 0
                      ? 'Nenhum número desta cartela saiu até agora!'
                      : 'Esta cartela já marcou número(s) sorteado(s).'}
                  </p>
                </div>
              </div>
            ) : verification.winResult.isWinner ? (
              <div className="verdict-banner is-winner">
                <CheckCircle2 size={28} />
                <div>
                  <strong>BINGO CONFIRMADO!</strong>
                  <p>{verification.winResult.primaryDescription}</p>
                </div>
              </div>
            ) : (
              <div className="verdict-banner is-pending">
                <XCircle size={28} />
                <div>
                  <strong>
                    {verification.naLoucaResult
                      ? verification.naLoucaResult.remainingNeeded === 1
                        ? `FALTA 1 NÚMERO (${verification.naLoucaResult.hitsCount}/${verification.naLoucaResult.target})!`
                        : `Faltam ${verification.naLoucaResult.remainingNeeded} números (${verification.naLoucaResult.hitsCount}/${verification.naLoucaResult.target})`
                      : `Ainda não bateu (${verification.missingNumbers.length === 1
                          ? 'FALTA 1 BOLA!'
                          : `faltam ${verification.missingNumbers.length}`})`}
                  </strong>
                  <p>
                    {verification.naLoucaResult
                      ? 'Qualquer letra e qualquer posição contam neste modo.'
                      : verification.missingNumbers.length > 0
                        ? `Faltam: ${verification.missingNumbers.map((n) => String(n).padStart(2, '0')).join(', ')}`
                        : 'Nenhuma casa pendente encontrada.'}
                  </p>
                </div>
              </div>
            )}

            {gameMode !== 'pe_frio' && verification.winResult.matchedPatterns.length > 0 && (
              <div className="matched-patterns-chips">
                {verification.winResult.matchedPatterns.map((mp) => (
                  <span key={mp.patternId} className="matched-pattern-chip">
                    ✓ {mp.patternName}
                  </span>
                ))}
              </div>
            )}

            {onVerdict && (
              <div className="code-verifier-actions">
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => onVerdict('invalid')}
                >
                  <XCircle size={16} />
                  <span>Marcar como Sem Bingo</span>
                </button>
                <button
                  type="button"
                  className="primary-gold-btn"
                  onClick={() => onVerdict('valid')}
                >
                  <CheckCircle2 size={16} />
                  <span>Confirmar Cartela Válida</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
