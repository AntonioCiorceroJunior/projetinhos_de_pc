import React, { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CheckCircle2,
  QrCode,
  Search,
  Snowflake,
  Star,
  XCircle,
} from 'lucide-react';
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
import {
  checkMultiPatternWin,
  evaluateNaLoucaCard,
  normalizeActivePatterns,
} from '../utils/patterns';

interface RemoteCardCheckerProps {
  drawn: number[];
  patternId: BingoPatternId;
  activePatterns?: BingoPatternId[];
  customPattern: boolean[][];
  defaultSeed: string;
  cardsPerCombo?: number;
  batchStartId?: number;
  gameMode?: GameMode;
  naLoucaTarget?: number;
  onConfirmValid?: (cardCode: string) => void;
  onRejectInvalid?: () => void;
  disabled?: boolean;
}

function decodeQrFromImageFile(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 960;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const decoded = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' });
        resolve(decoded?.data ?? null);
      } catch {
        resolve(null);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

export const RemoteCardChecker: React.FC<RemoteCardCheckerProps> = ({
  drawn,
  patternId,
  activePatterns,
  customPattern,
  defaultSeed,
  cardsPerCombo = 1,
  batchStartId = 1,
  gameMode = 'normal',
  naLoucaTarget = 5,
  onConfirmValid,
  onRejectInvalid,
  disabled = false,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [seedInput, setSeedInput] = useState(() => normalizeSeed(defaultSeed));
  const [qrStatus, setQrStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [decodingPhoto, setDecodingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSeedInput(normalizeSeed(defaultSeed));
  }, [defaultSeed]);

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
          primaryDescription: naLoucaResult.description,
          winningCellMask: naLoucaResult.winningCellMask,
          bestMissingCells: [] as Array<[number, number]>,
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
  }, [
    parsedInput,
    effectiveSeed,
    drawn,
    activePatterns,
    patternId,
    customPattern,
    cardsPerCombo,
    batchStartId,
    gameMode,
    naLoucaTarget,
  ]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDecodingPhoto(true);
    setQrStatus(null);
    try {
      const rawData = await decodeQrFromImageFile(file);
      if (!rawData) {
        setQrStatus({
          ok: false,
          text: 'Nenhum QR Code encontrado na foto. Aproxime mais ou digite o ID.',
        });
        return;
      }
      const parsed = parseCardQrPayload(rawData);
      if (!parsed) {
        setQrStatus({ ok: false, text: 'QR Code não pertence ao formato Bingo Pro.' });
        return;
      }
      setCodeInput(String(parsed.id));
      if (parsed.seed) setSeedInput(parsed.seed);
      setQrStatus({
        ok: parsed.validChecksum,
        text: parsed.validChecksum
          ? `QR lido: Cartela ${formatCardCode(parsed.id)} (${parsed.seed ?? seedInput})`
          : `Atenção: QR da cartela ${formatCardCode(parsed.id)} com checksum inválido!`,
      });
    } finally {
      setDecodingPhoto(false);
    }
  };

  return (
    <div className="remote-checker">
      <div className="remote-checker-inputs">
        <div className="remote-search-box">
          <Search size={15} />
          <input
            type="text"
            inputMode="text"
            className="remote-input"
            value={codeInput}
            onChange={(e) => {
              setCodeInput(e.target.value);
              setQrStatus(null);
            }}
            placeholder="ID da cartela (ex.: 42) ou QR..."
            aria-label="ID da cartela ou código QR"
          />
        </div>

        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={(e) => void handlePhotoSelect(e)}
        />
        <button
          type="button"
          className="remote-btn remote-qr-btn"
          disabled={decodingPhoto}
          onClick={() => photoInputRef.current?.click()}
        >
          {decodingPhoto ? <QrCode size={16} /> : <Camera size={16} />}
          <span>{decodingPhoto ? 'Lendo...' : 'Foto QR'}</span>
        </button>
      </div>

      <div className="remote-seed-row">
        <span>Série:</span>
        <input
          type="text"
          className="remote-seed-input"
          maxLength={32}
          value={seedInput}
          onChange={(e) => setSeedInput(e.target.value.toUpperCase())}
          aria-label="Série da cartela"
        />
      </div>

      {qrStatus && (
        <div className={`remote-checker-note ${qrStatus.ok ? 'is-ok' : 'is-err'}`}>
          {qrStatus.text}
        </div>
      )}

      {verification && (
        <div className="remote-checker-result">
          <div className="remote-checker-head">
            <strong>
              Cartela {verification.card.code}
              {verification.comboNumber ? ` • Combo ${verification.comboNumber}` : ''}
            </strong>
            <span>Série {verification.card.seed}</span>
          </div>

          {!verification.validChecksum && (
            <div className="remote-checker-note is-err">Checksum do QR Code inválido!</div>
          )}

          {gameMode === 'pe_frio' ? (
            <div className={`remote-verdict ${verification.peFrioHits === 0 ? 'is-win' : 'is-miss'}`}>
              <Snowflake size={20} />
              <div>
                <strong>
                  {verification.peFrioHits === 0
                    ? 'INVICTA NO PÉ FRIO! (0 acertos)'
                    : `Eliminada (${verification.peFrioHits} ${verification.peFrioHits === 1 ? 'acerto' : 'acertos'})`}
                </strong>
                <small>
                  {verification.peFrioHits === 0
                    ? 'Nenhum número desta cartela saiu até agora.'
                    : 'Esta cartela já marcou pedra(s).'}
                </small>
              </div>
            </div>
          ) : verification.winResult.isWinner ? (
            <div className="remote-verdict is-win">
              <CheckCircle2 size={20} />
              <div>
                <strong>BINGO VÁLIDO!</strong>
                <small>{verification.winResult.primaryDescription}</small>
              </div>
            </div>
          ) : (
            <div className="remote-verdict is-miss">
              <XCircle size={20} />
              <div>
                <strong>
                  {verification.naLoucaResult
                    ? verification.naLoucaResult.remainingNeeded === 1
                      ? `FALTA 1 NÚMERO (${verification.naLoucaResult.hitsCount}/${verification.naLoucaResult.target})`
                      : `Faltam ${verification.naLoucaResult.remainingNeeded} (${verification.naLoucaResult.hitsCount}/${verification.naLoucaResult.target})`
                    : verification.missingNumbers.length === 1
                      ? 'FALTA 1 BOLA!'
                      : `Faltam ${verification.missingNumbers.length} bolas`}
                </strong>
                <small>
                  {verification.naLoucaResult
                    ? 'Vale qualquer letra e qualquer posição.'
                    : verification.missingNumbers.length > 0
                      ? `Faltam: ${verification.missingNumbers.map((n) => String(n).padStart(2, '0')).join(', ')}`
                      : 'Ainda não completou o padrão.'}
                </small>
              </div>
            </div>
          )}

          <div className="remote-mini-grid">
            {BINGO_LETTERS.map((letter) => (
              <div
                key={letter}
                className="remote-mini-hdr"
                style={{ background: COLUMN_COLORS[letter].primary, color: COLUMN_COLORS[letter].text }}
              >
                {letter}
              </div>
            ))}
            {verification.card.grid.map((row, r) =>
              row.map((val, c) => {
                const isCenter = r === 2 && c === 2;
                const matched = verification.matchedCells[r][c];
                const winning = verification.winResult.winningCellMask[r]?.[c] ?? false;
                return (
                  <div
                    key={`${r}-${c}`}
                    className={`remote-mini-cell ${isCenter ? 'is-free' : ''} ${matched ? 'is-matched' : ''} ${
                      winning ? 'is-win' : ''
                    }`}
                  >
                    {isCenter ? <Star size={11} /> : String(val).padStart(2, '0')}
                  </div>
                );
              })
            )}
          </div>

          {(onConfirmValid || onRejectInvalid) && (
            <div className="remote-grid-actions" style={{ marginTop: 8 }}>
              {onRejectInvalid && (
                <button
                  type="button"
                  className="remote-btn is-danger"
                  disabled={disabled}
                  onClick={onRejectInvalid}
                >
                  <XCircle size={17} />
                  <span>Cartela Falsa</span>
                </button>
              )}
              {onConfirmValid && (
                <button
                  type="button"
                  className="remote-btn remote-btn--bingo"
                  disabled={disabled}
                  onClick={() => onConfirmValid(verification.card.code)}
                >
                  <CheckCircle2 size={17} />
                  <span>Confirmar {verification.card.code}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
