import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Crop,
  Cpu,
  Edit3,
  Flame,
  Loader2,
  RotateCcw,
  RotateCw,
  ScanLine,
  Star,
  Upload,
} from 'lucide-react';
import {
  BINGO_LETTERS,
  BingoPatternId,
  CardOCRLayout,
  CardOCRResult,
  COLUMN_COLORS,
  COLUMN_RANGES,
  GameMode,
  numberToLetter,
  TOTAL_NUMBERS,
} from '../types';
import { checkMultiPatternWin, evaluateNaLoucaCard, normalizeActivePatterns } from '../utils/patterns';
import { CardPhotoPreview, type PhotoArea } from './CardPhotoPreview';

interface CameraCardScannerProps {
  drawn: number[];
  patternId: BingoPatternId;
  activePatterns?: BingoPatternId[];
  customPattern: boolean[][];
  gameMode?: GameMode;
  naLoucaTarget?: number;
  onOpenManual?: () => void;
}

function createEmptyGrid(): (number | null)[][] {
  return Array.from({ length: 5 }, (_, r) =>
    Array.from({ length: 5 }, (_, c) => (r === 2 && c === 2 ? 0 : null))
  );
}

function createEmptyConfidences(): number[][] {
  return Array.from({ length: 5 }, (_, r) =>
    Array.from({ length: 5 }, (_, c) => (r === 2 && c === 2 ? 1 : 0))
  );
}

function downscaleImageToJpegDataUrl(
  source: HTMLVideoElement | HTMLImageElement,
  area?: PhotoArea,
  turnClockwise = false
): string {
  const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  if (!srcW || !srcH) return '';
  const { x, y, width, height } = area ?? { x: 0, y: 0, width: 1, height: 1 };
  const cropWidth = srcW * width;
  const cropHeight = srcH * height;
  const scale = Math.min(1, 2200 / Math.max(cropWidth, cropHeight));

  const canvas = document.createElement('canvas');
  const outWidth = Math.max(1, Math.round(cropWidth * scale));
  const outHeight = Math.max(1, Math.round(cropHeight * scale));
  canvas.width = turnClockwise ? outHeight : outWidth;
  canvas.height = turnClockwise ? outWidth : outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  if (turnClockwise) {
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.drawImage(source, x * srcW, y * srcH, cropWidth, cropHeight, 0, 0, outWidth, outHeight);
  return canvas.toDataURL('image/jpeg', 0.9);
}

export const CameraCardScanner: React.FC<CameraCardScannerProps> = ({
  drawn,
  patternId,
  activePatterns,
  customPattern,
  gameMode = 'normal',
  naLoucaTarget = 5,
  onOpenManual,
}) => {
  const mountedRef = useRef(true);
  const uploadSeqRef = useRef(0);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const previewRef = useRef<HTMLImageElement | null>(null);
  const scanRequestRef = useRef<AbortController | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraRequestRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cellInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraStatus, setCameraStatus] = useState<'starting' | 'ready' | 'unavailable' | 'paused'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);

  const [selectingArea, setSelectingArea] = useState(false);
  const [layout, setLayout] = useState<CardOCRLayout>('bingo75');
  const [alternateGrid, setAlternateGrid] = useState<(number | null)[][]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [ocrMeta, setOcrMeta] = useState<{ elapsedMs: number; detectedCount: number } | null>(null);

  const [grid, setGrid] = useState<(number | null)[][]>(() => createEmptyGrid());
  const [confidences, setConfidences] = useState<number[][]>(() => createEmptyConfidences());
  const [hasScanned, setHasScanned] = useState(false);

  const [editingCell, setEditingCell] = useState<{ r: number; c: number } | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const stopCamera = useCallback(() => {
    cameraRequestRef.current += 1;
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    const requestId = cameraRequestRef.current;
    setUploadedPreviewUrl(null);
    setSelectingArea(false);
    setCameraError(null);
    setCameraStatus('starting');

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('unavailable');
      setCameraError('Câmera indisponível. Use "Enviar Foto".');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment',
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });

      const video = videoRef.current;
      if (requestId !== cameraRequestRef.current || !video) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      video.srcObject = stream;
      await video.play();
      if (requestId === cameraRequestRef.current) setCameraStatus('ready');
    } catch {
      if (requestId !== cameraRequestRef.current) return;
      stopCamera();
      setCameraStatus('unavailable');
      setCameraError('Sem acesso à câmera. Verifique permissão ou envie uma foto.');
    }
  }, [stopCamera]);

  // Start camera on mount and always clean up tracks on unmount
  useEffect(() => {
    void startCamera();
    return () => {
      stopCamera();
      scanRequestRef.current?.abort();
    };
  }, [startCamera, stopCamera]);

  // Focus inline cell input when editing starts
  useEffect(() => {
    if (editingCell) {
      cellInputRef.current?.focus();
      cellInputRef.current?.select();
    }
  }, [editingCell]);

  const sendDataUrlToOCR = useCallback(async (dataUrl: string) => {
    if (scanRequestRef.current && !scanRequestRef.current.signal.aborted) return;
    const controller = new AbortController();
    scanRequestRef.current = controller;
    setIsScanning(true);
    setSelectingArea(false);
    setLayout('bingo75');
    setAlternateGrid([]);
    setScanError(null);
    setEditingCell(null);
    setGrid(createEmptyGrid());
    setConfidences(createEmptyConfidences());
    setOcrMeta(null);
    setHasScanned(false);

    try {
      const res = await fetch('/api/ocr/card', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: dataUrl }),
      });

      const data = (await res.json().catch(() => null)) as CardOCRResult | null;
      if (!res.ok || !data || !data.ok) {
        throw new Error(data?.error || 'Falha ao ler cartela via Apple Vision offline.');
      }

      const detectedLayout = data.layout ?? 'bingo75';
      if (detectedLayout === 'multiple-cards') {
        throw new Error('Há mais de uma cartela na imagem. Use Selecionar área para ler uma de cada vez.');
      }
      if (!data.detectedCount) {
        throw new Error('Nenhum número foi lido. Selecione a área da cartela, tente outra imagem ou confira manualmente.');
      }

      setLayout(detectedLayout);
      setOcrMeta({ elapsedMs: data.elapsedMs, detectedCount: data.detectedCount });
      if (detectedLayout === 'bingo75' || detectedLayout === 'five-by-five') {
        setGrid(data.grid);
        setConfidences(data.confidences);
        setHasScanned(true);
      } else {
        setAlternateGrid(data.grid);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      const message = err instanceof Error ? err.message : 'Erro inesperado na leitura da cartela.';
      setScanError(message);
    } finally {
      if (scanRequestRef.current === controller) {
        scanRequestRef.current = null;
        if (!controller.signal.aborted) setIsScanning(false);
      }
    }
  }, []);

  const handleCaptureCamera = useCallback(async () => {
    if (!videoRef.current || cameraStatus !== 'ready' || isScanning) return;
    const dataUrl = downscaleImageToJpegDataUrl(videoRef.current);
    if (!dataUrl) {
      setScanError('Não foi possível capturar o quadro da câmera.');
      return;
    }
    setUploadedPreviewUrl(dataUrl);
    stopCamera();
    setCameraStatus('paused');
    await sendDataUrlToOCR(dataUrl);
  }, [cameraStatus, isScanning, sendDataUrlToOCR, stopCamera]);

  const scanSelectedArea = (area: PhotoArea) => {
    const image = previewRef.current;
    const dataUrl = image && downscaleImageToJpegDataUrl(image, area);
    if (dataUrl) void sendDataUrlToOCR(dataUrl);
  };

  const rotatePhoto = () => {
    const image = previewRef.current;
    const dataUrl = image && downscaleImageToJpegDataUrl(image, undefined, true);
    if (!dataUrl) return;
    setUploadedPreviewUrl(dataUrl);
    void sendDataUrlToOCR(dataUrl);
  };

  const handleUploadFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      const seq = ++uploadSeqRef.current;
      stopCamera();
      setCameraStatus('paused');
      setScanError(null);

      const reader = new FileReader();
      reader.onload = () => {
        if (!mountedRef.current || uploadSeqRef.current !== seq) return;
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (!result) {
          setScanError('Não foi possível ler o arquivo selecionado.');
          return;
        }
        setUploadedPreviewUrl(result);

        const img = new Image();
        img.onload = () => {
          if (!mountedRef.current || uploadSeqRef.current !== seq) return;
          const jpegUrl = downscaleImageToJpegDataUrl(img) || result;
          void sendDataUrlToOCR(jpegUrl);
        };
        img.onerror = () => {
          if (!mountedRef.current || uploadSeqRef.current !== seq) return;
          void sendDataUrlToOCR(result);
        };
        img.src = result;
      };
      reader.onerror = () => {
        if (!mountedRef.current || uploadSeqRef.current !== seq) return;
        setScanError('Erro ao abrir imagem selecionada.');
      };
      reader.readAsDataURL(file);
    },
    [stopCamera, sendDataUrlToOCR]
  );

  const handleStartCellEdit = (r: number, c: number) => {
    if (grid[r][c] === 0 || isScanning) return;
    const cur = grid[r][c];
    setEditingCell({ r, c });
    setEditDraft(cur !== null ? String(cur) : '');
  };

  const commitCellEdit = () => {
    if (!editingCell) return;
    const { r, c } = editingCell;
    const cleaned = editDraft.replace(/[^0-9]/g, '');
    const parsed = cleaned ? parseInt(cleaned, 10) : null;
    const validNum = parsed !== null && !Number.isNaN(parsed) && parsed >= 1 && parsed <= 90 ? parsed : null;

    setGrid((prev) => {
      const next = prev.map((row) => [...row]);
      next[r][c] = validNum;
      return next;
    });
    setConfidences((prev) => {
      const next = prev.map((row) => [...row]);
      next[r][c] = validNum !== null ? 1 : 0;
      return next;
    });
    setHasScanned(true);
    setEditingCell(null);
  };

  const freeCenter = grid[2][2] === 0;
  const changeFreeCenter = () => {
    setGrid(previous => previous.map((row, r) => r === 2 ? row.map((value, c) => c === 2 ? (freeCenter ? null : 0) : value) : row));
    setConfidences(previous => previous.map((row, r) => r === 2 ? row.map((value, c) => c === 2 ? (freeCenter ? 0 : 1) : value) : row));
  };

  const handleClearGrid = () => {
    setLayout('bingo75');
    setAlternateGrid([]);
    setGrid(createEmptyGrid());
    setConfidences(createEmptyConfidences());
    setOcrMeta(null);
    setScanError(null);
    setHasScanned(false);
    setEditingCell(null);
  };

  const expectedCount = freeCenter ? 24 : 25;
  const drawnSet = useMemo(() => new Set(drawn), [drawn]);
  const otherGrid = layout === 'other-grid' || layout === 'bingo90';
  const outsideRound = [...grid.flat(), ...alternateGrid.flat()].some(value => value !== null && value > TOTAL_NUMBERS);
  const scannedNumbers = alternateGrid.flat().filter((value): value is number => value !== null);

  const normalizedPatterns = useMemo(
    () => normalizeActivePatterns(activePatterns, patternId),
    [activePatterns, patternId]
  );

  // Leave uncertain or out-of-column cells out of the pattern check until the operator confirms the digit.
  const verification = useMemo(() => {
    const counts = new Map<number, number>();
    for (const value of grid.flat()) {
      if (value !== null && value !== 0) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    const trustworthy = (r: number, c: number) => {
      const value = grid[r][c];
      if (value === null || value < 1 || value > TOTAL_NUMBERS) return false;
      if (counts.get(value) !== 1 || confidences[r][c] < 0.75) return false;
      if (layout === 'bingo75') {
        const [minCol, maxCol] = COLUMN_RANGES[BINGO_LETTERS[c]];
        if (value < minCol || value > maxCol) return false;
      }
      return true;
    };
    const matchedCells = grid.map((row, r) => row.map((value, c) =>
      value === 0 || (value !== null && trustworthy(r, c) && drawnSet.has(value))
    ));
    if (gameMode === 'na_louca') {
      const nl = evaluateNaLoucaCard(matchedCells, naLoucaTarget, freeCenter);
      return {
        matchedCells,
        winningCellMask: nl.winningCellMask,
        matchedPatterns: nl.isWinner
          ? [{ patternId: 'full_card' as BingoPatternId, variantLabel: nl.description }]
          : [],
        nearMisses: [] as Array<{ patternId: BingoPatternId; variantLabel: string; ballLabel: string }>,
        isWinner: nl.isWinner,
        description: nl.description,
        missingCount: nl.remainingNeeded,
        missingNumbers: [] as number[],
        missingUnreadableCount: 0,
        filledCount: grid.flat().filter(value => value !== null && value !== 0).length,
        counts,
      };
    }

    const check = checkMultiPatternWin(matchedCells, normalizedPatterns, customPattern, freeCenter);
    const missingNumbers: number[] = [];
    let missingUnreadableCount = 0;

    for (const [r, c] of check.bestMissingCells) {
      const val = grid[r][c];
      if (val !== null && trustworthy(r, c)) {
        missingNumbers.push(val);
      } else {
        missingUnreadableCount += 1;
      }
    }
    missingNumbers.sort((a, b) => a - b);

    const nearMisses = check.nearMisses.map((nm) => {
      const [mr, mc] = nm.missingCells[0];
      const val = grid[mr][mc];
      const label =
        val !== null && trustworthy(mr, mc)
          ? `${numberToLetter(val)}-${String(val).padStart(2, '0')}`
          : 'célula pendente';
      return { ...nm, ballLabel: label };
    });

    return {
      matchedCells,
      winningCellMask: check.winningCellMask,
      matchedPatterns: check.matchedPatterns,
      nearMisses,
      isWinner: check.isWinner,
      description: check.primaryDescription,
      missingCount: check.bestMissingCount,
      missingNumbers: Array.from(new Set(missingNumbers)),
      missingUnreadableCount,
      filledCount: grid.flat().filter(value => value !== null && value !== 0).length,
      counts,
    };
  }, [grid, confidences, drawnSet, layout, normalizedPatterns, customPattern, freeCenter, gameMode, naLoucaTarget]);

  return (
    <div className="scanner-layout">
      {/* Left Column: Live Camera / Uploaded Photo Preview + Actions */}
      <div className="scanner-camera-col">
        <div className="scanner-viewport">
          {uploadedPreviewUrl ? (
            <CardPhotoPreview
              src={uploadedPreviewUrl}
              imageRef={previewRef}
              selecting={selectingArea}
              onSelect={scanSelectedArea}
            />
          ) : (
            <video
              ref={videoRef}
              className={`scanner-video ${cameraStatus === 'ready' ? 'is-ready' : ''}`}
              playsInline
              muted
              autoPlay
            />
          )}

          {/* Camera starting / unavailable fallback */}
          {!uploadedPreviewUrl && cameraStatus === 'starting' && (
            <div className="scanner-camera-placeholder">
              <Loader2 size={28} className="spin-anim" />
              <span>Iniciando câmera...</span>
            </div>
          )}

          {!uploadedPreviewUrl && cameraStatus === 'unavailable' && (
            <div className="scanner-camera-placeholder">
              <CameraOff size={32} />
              <strong>Câmera indisponível</strong>
              <p>{cameraError}</p>
            </div>
          )}

          {/* Active OCR Scanning Overlay */}
          {isScanning && (
            <div className="scanner-loading-overlay">
              <Loader2 size={30} className="spin-anim" />
              <strong>Lendo cartela offline...</strong>
              <span>Apple Vision Neural OCR</span>
            </div>
          )}
        </div>

        {!uploadedPreviewUrl && cameraStatus === 'ready' && (
          <p className="scanner-frame-tip">Mantenha a cartela inteira visível em qualquer parte da imagem.</p>
        )}

        {selectingArea && <p className="scanner-frame-tip">Arraste um retângulo em volta de uma cartela inteira.</p>}
        {/* Camera & Upload Controls */}
        <div className="scanner-actions">
          {uploadedPreviewUrl ? (
            <button
              type="button"
              className="primary-gold-btn"
              disabled={isScanning}
              onClick={() => void startCamera()}
            >
              <Camera size={17} />
              <span>Voltar à câmera</span>
            </button>
          ) : (
            <button
              type="button"
              className="primary-gold-btn"
              disabled={isScanning || cameraStatus !== 'ready'}
              onClick={() => void handleCaptureCamera()}
            >
              <ScanLine size={17} />
              <span>
                {isScanning ? 'Lendo cartela...' : 'Capturar e Ler (Offline)'}
              </span>
            </button>
          )}

          <div className="scanner-secondary-actions">
            {uploadedPreviewUrl && (
              <button type="button" className="ghost-btn" aria-pressed={selectingArea}
                disabled={isScanning} onClick={() => setSelectingArea(!selectingArea)}>
                <Crop size={15} />
                <span>{selectingArea ? 'Cancelar seleção' : 'Selecionar área'}</span>
              </button>
            )}
            {uploadedPreviewUrl && (
              <button type="button" className="ghost-btn" disabled={isScanning} onClick={rotatePhoto}>
                <RotateCw size={15} />
                <span>Girar foto</span>
              </button>
            )}
            {onOpenManual && (
              <button type="button" className="ghost-btn" onClick={onOpenManual}>
                <Edit3 size={15} />
                <span>Conferir manualmente</span>
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="sr-only-input"
              onChange={(e) => void handleUploadFile(e)}
            />
            <button
              type="button"
              className="ghost-btn"
              disabled={isScanning}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} />
              <span>Enviar Foto</span>
            </button>

            <button
              type="button"
              className="ghost-btn"
              disabled={isScanning}
              onClick={handleClearGrid}
              title="Limpar grade para digitar ou escanear novamente"
            >
              <RotateCcw size={15} />
              <span>Limpar</span>
            </button>
          </div>
        </div>

        {/* OCR Engine Status Badge & Errors */}
        {ocrMeta && (
          <div className="scanner-meta-badge">
            <Cpu size={14} />
            <span>
              Lido offline em <strong>{ocrMeta.elapsedMs}ms</strong> • Apple Vision ({ocrMeta.detectedCount}{hasScanned ? `/${expectedCount} células` : ' números lidos'})
            </span>
          </div>
        )}

        {scanError && (
          <div className="scanner-error-banner" role="alert">
            <AlertTriangle size={16} />
            <span>{scanError}</span>
          </div>
        )}
      </div>

      {/* Right Column: Interactive 5x5 Verification Grid + Verdict */}
      <div className="scanner-result-col">
        {outsideRound && (
          <div className="scanner-error-banner" role="alert">
            <AlertTriangle size={16} />
            <span>Há números acima de {TOTAL_NUMBERS}. Compare com o papel. O sorteio desta rodada vai de 1 a {TOTAL_NUMBERS}.</span>
          </div>
        )}
        {alternateGrid.length > 0 ? (
          <div className="scanner-alternate-card bingo-card-visual">
            <div className="bingo-card-visual-top">
              <strong>{layout === 'bingo90' ? 'Cartela de 90 bolas • 3 × 9' : otherGrid ? `Grade ${alternateGrid.length} × ${alternateGrid[0].length}` : 'Números reconhecidos na imagem'}</strong>
            </div>
            <div
              className={`scanner-alternate-numbers ${otherGrid ? 'is-grid' : ''}`}
              style={otherGrid ? { gridTemplateColumns: `repeat(${alternateGrid[0].length}, minmax(0, 1fr))` } : undefined}
            >
              {(otherGrid ? alternateGrid.flat() : scannedNumbers).map((value, index) => (
                <div key={index} className={`bingo-card-cell ${value !== null && drawnSet.has(value) ? 'is-matched' : ''}`}>
                  {value === null ? '–' : String(value).padStart(2, '0')}
                </div>
              ))}
            </div>
            <p>{layout === 'bingo90'
              ? 'Este formato usa regras de 90 bolas. O sorteio atual vai de 1 a 75.'
              : 'Compare os números destacados com a cartela de papel e confira o padrão manualmente.'}</p>
          </div>
        ) : <>
          {/* Live Verdict Banner */}
          {hasScanned || verification.filledCount > 0 ? (
            <div
              className={`verdict-banner ${
                verification.isWinner && !outsideRound ? 'verdict-banner--win' : 'verdict-banner--pending'
              }`}
            >
              <div className="verdict-icon">
                {verification.isWinner && !outsideRound ? <CheckCircle2 size={32} /> : <AlertCircle size={30} />}
              </div>
              <div className="verdict-text">
                <strong>
                  {outsideRound
                    ? 'REVISE OS NÚMEROS DA CARTELA'
                    : verification.isWinner
                    ? 'PADRÃO ENCONTRADO NA LEITURA'
                    : verification.missingUnreadableCount > 0
                    ? 'LEITURA INCOMPLETA PARA O PADRÃO'
                    : `Faltam ${verification.missingCount} ${
                        verification.missingCount === 1 ? 'número' : 'números'
                      }`}
                </strong>
                <span>
                  {verification.isWinner && !outsideRound
                    ? `${verification.description} • Compare a leitura com a cartela antes de confirmar`
                    : `${verification.filledCount}/${expectedCount} lidos • Mais próximo: ${verification.description}`}
                </span>
              </div>
            </div>
          ) : (
            <div className="verdict-banner verdict-banner--empty">
              Aponte a cartela na câmera ou envie foto. Clique em qualquer casa para corrigir.
            </div>
          )}

          {/* Interactive Editable 5x5 Card */}
          <div className={`bingo-card-visual scanner-card-visual ${verification.isWinner && !outsideRound ? 'is-winner-card' : ''}`}>
            <div className="bingo-card-visual-top">
              <span>{layout === 'five-by-five' ? 'GRADE 5×5 • CLIQUE PARA CORRIGIR' : 'CONFERÊNCIA FÍSICA • CLIQUE PARA CORRIGIR'}</span>
              <strong>{verification.filledCount}/{expectedCount}</strong>
            </div>

            <div className="bingo-card-headers">
              {BINGO_LETTERS.map((letter) => {
                const palette = COLUMN_COLORS[letter];
                return (
                  <div
                    key={letter}
                    className="bingo-card-col-head"
                    style={{ backgroundColor: palette.primary, color: palette.text }}
                  >
                    {layout === 'five-by-five' ? BINGO_LETTERS.indexOf(letter) + 1 : letter}
                  </div>
                );
              })}
            </div>

            <div className="bingo-card-grid">
              {grid.map((row, r) =>
                row.map((val, c) => {
                  const isCenter = val === 0;
                  const matched = verification.matchedCells[r][c];
                  const inWinPattern = verification.winningCellMask[r]?.[c] ?? false;
                  const conf = confidences[r]?.[c] ?? 0;
                  const isLowConf = !isCenter && hasScanned && (val === null || conf < 0.75);
                  const isEditing = editingCell?.r === r && editingCell?.c === c;
                  const letter = BINGO_LETTERS[c];
                  const [minCol, maxCol] = COLUMN_RANGES[letter];
                  const outOfRange = val !== null && (val > TOTAL_NUMBERS ||
                    (layout === 'bingo75' && (val < minCol || val > maxCol)));
                  const isDuplicate = val !== null && (verification.counts.get(val) ?? 0) > 1;
                  const needsReview = isLowConf || outOfRange || isDuplicate;

                  if (isCenter) {
                    return (
                      <div key={`${r}-${c}`} className="bingo-card-cell is-free">
                        <div className="free-star-cell">
                          <Star size={18} fill="currentColor" />
                          <span>LIVRE</span>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={`${r}-${c}`}
                      className={[
                        'bingo-card-cell',
                        'scanner-grid-cell',
                        matched ? 'is-matched' : '',
                        inWinPattern ? 'is-winning-cell' : '',
                        needsReview ? 'is-low-conf' : '',
                        isEditing ? 'is-editing' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => {
                        if (!isEditing) handleStartCellEdit(r, c);
                      }}
                      title={
                        isDuplicate ? 'Número repetido na cartela'
                        : outOfRange
                          ? `Fora da faixa da coluna ${letter} (${minCol}-${maxCol}) — clique para corrigir`
                          : isLowConf
                          ? 'Baixa confiança na leitura — clique para confirmar/corrigir'
                          : 'Clique para editar número'
                      }
                    >
                      {isEditing ? (
                        <input
                          ref={cellInputRef}
                          type="text"
                          inputMode="numeric"
                          className="scanner-cell-input"
                          value={editDraft}
                          maxLength={2}
                          onChange={(e) => setEditDraft(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
                          onBlur={commitCellEdit}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitCellEdit();
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setEditingCell(null);
                            }
                          }}
                          aria-label={`Editar linha ${r + 1} coluna ${letter}`}
                        />
                      ) : val !== null ? (
                        <>
                          <span>{String(val).padStart(2, '0')}</span>
                          {needsReview && (
                            <Edit3 size={10} className="scanner-cell-warn-icon" />
                          )}
                        </>
                      ) : (
                        <span className="scanner-cell-empty">?</span>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <label className="scanner-center-toggle">
              <input type="checkbox" checked={freeCenter} disabled={isScanning} onChange={changeFreeCenter} />
              Centro livre
            </label>
            <div className="bingo-card-footer scanner-legend">
              <span className="legend-dot legend-dot--win" /> Sorteado
              <span className="legend-dot legend-dot--warn" /> Revisar / Faltando
            </div>
          </div>

          {hasScanned && verification.isWinner && !outsideRound && verification.matchedPatterns.length > 0 && (
            <div className="matched-patterns-chips">
              {verification.matchedPatterns.map((mp) => (
                <span key={`${mp.patternId}-${mp.variantLabel}`} className="matched-pattern-chip">
                  ✅ {mp.variantLabel}
                </span>
              ))}
            </div>
          )}

          {hasScanned && !verification.isWinner && verification.nearMisses.length > 0 && (
            <div className="near-miss-box">
              <div className="near-miss-head">
                <Flame size={15} />
                <strong>POR 1 BOLA!</strong>
              </div>
              <div className="near-miss-list">
                {verification.nearMisses.slice(0, 6).map((nm) => (
                  <span key={`${nm.patternId}-${nm.variantLabel}`} className="near-miss-chip">
                    Falta <strong>{nm.ballLabel}</strong> ({nm.variantLabel})
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Missing Numbers List */}
          {hasScanned && !verification.isWinner && (verification.missingNumbers.length > 0 || verification.missingUnreadableCount > 0) && (
            <div className="missing-numbers-box">
              <span className="missing-numbers-label">
                Faltam para completar ({verification.description}):
              </span>
              <div className="missing-numbers-list">
                {verification.missingNumbers.map((num) => (
                  <span key={num} className="missing-num-pill">
                    {String(num).padStart(2, '0')}
                  </span>
                ))}
                {verification.missingUnreadableCount > 0 && (
                  <span className="missing-num-pill missing-num-pill--amber">
                    +{verification.missingUnreadableCount} não {verification.missingUnreadableCount === 1 ? 'lido' : 'lidos'}
                  </span>
                )}
              </div>
            </div>
          )}
        </>}
      </div>
    </div>
  );
};
