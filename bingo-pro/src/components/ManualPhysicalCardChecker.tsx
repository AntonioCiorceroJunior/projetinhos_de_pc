import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Flame,
  RotateCcw,
  Star,
} from 'lucide-react';
import {
  BINGO_LETTERS,
  BingoPatternId,
  COLUMN_COLORS,
  COLUMN_RANGES,
  GameMode,
  numberToLetter,
  TOTAL_NUMBERS,
} from '../types';
import { checkMultiPatternWin, evaluateNaLoucaCard, normalizeActivePatterns } from '../utils/patterns';
import { DrawnNumberBoard } from './DrawnNumberBoard';

interface ManualPhysicalCardCheckerProps {
  drawn: number[];
  patternId: BingoPatternId;
  activePatterns?: BingoPatternId[];
  customPattern: boolean[][];
  gameMode?: GameMode;
  naLoucaTarget?: number;
}

function createEmptyDrafts(freeCenter = true): string[][] {
  return Array.from({ length: 5 }, (_, r) =>
    Array.from({ length: 5 }, (_, c) => (freeCenter && r === 2 && c === 2 ? '0' : ''))
  );
}

// Flat editable cell order (row-major)
const CELL_ORDER: Array<[number, number]> = [];
for (let r = 0; r < 5; r += 1) {
  for (let c = 0; c < 5; c += 1) {
    CELL_ORDER.push([r, c]);
  }
}

export const ManualPhysicalCardChecker: React.FC<ManualPhysicalCardCheckerProps> = ({
  drawn,
  patternId,
  activePatterns,
  customPattern,
  gameMode = 'normal',
  naLoucaTarget = 5,
}) => {
  const [drafts, setDrafts] = useState<string[][]>(() => createEmptyDrafts());
  const [freeCenter, setFreeCenter] = useState(true);
  const [standardColumns, setStandardColumns] = useState(true);
  const editableCells = freeCenter ? CELL_ORDER.filter(([r, c]) => r !== 2 || c !== 2) : CELL_ORDER;
  const [pasteText, setPasteText] = useState('');
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const pasteTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pasteTimerRef.current !== null) {
        window.clearTimeout(pasteTimerRef.current);
      }
    };
  }, []);

  const focusCell = (r: number, c: number) => {
    inputRefs.current[`${r}-${c}`]?.focus();
    inputRefs.current[`${r}-${c}`]?.select();
  };

  const focusNext = (r: number, c: number, delta: 1 | -1) => {
    const idx = editableCells.findIndex(([rr, cc]) => rr === r && cc === c);
    if (idx === -1) return;
    const nextIdx = idx + delta;
    if (nextIdx >= 0 && nextIdx < editableCells.length) {
      const [nr, nc] = editableCells[nextIdx];
      focusCell(nr, nc);
    }
  };

  const handleCellChange = (r: number, c: number, raw: string) => {
    const digits = raw.replace(/[^0-9]/g, '').slice(0, 2);
    setDrafts((prev) => {
      const next = prev.map((row) => [...row]);
      next[r][c] = digits;
      return next;
    });
    if (digits.length === 2) {
      focusNext(r, c, 1);
    }
  };

  const handleCellKeyDown = (r: number, c: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && drafts[r][c] === '') {
      e.preventDefault();
      focusNext(r, c, -1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      focusNext(r, c, 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      let nc = c + 1;
      if (freeCenter && r === 2 && nc === 2) nc += 1;
      if (nc < 5) focusCell(r, nc);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      let nc = c - 1;
      if (freeCenter && r === 2 && nc === 2) nc -= 1;
      if (nc >= 0) focusCell(r, nc);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      let nr = r + 1;
      if (freeCenter && nr === 2 && c === 2) nr += 1;
      if (nr < 5) focusCell(nr, c);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      let nr = r - 1;
      if (freeCenter && nr === 2 && c === 2) nr -= 1;
      if (nr >= 0) focusCell(nr, c);
    }
  };

  const handleApplyPaste = () => {
    const tokens = pasteText.match(/\d+/g) ?? [];
    const numbers = tokens.map(Number).filter(value => value >= 1 && value <= TOTAL_NUMBERS);
    const next = createEmptyDrafts(freeCenter);

    if (standardColumns) {
      const buckets = BINGO_LETTERS.map(letter => numbers.filter(value => numberToLetter(value) === letter));
      for (const [r, c] of editableCells) {
        const number = buckets[c].shift();
        if (number !== undefined) next[r][c] = String(number);
      }
    } else {
      editableCells.forEach(([r, c], index) => {
        if (numbers[index] !== undefined) next[r][c] = String(numbers[index]);
      });
    }
    const placed = editableCells.filter(([r, c]) => next[r][c]).length;
    setDrafts(next);
    setPasteNotice(placed > 0 ? `${placed} números preenchidos` : 'Nenhum número válido (1–75)');
    if (pasteTimerRef.current !== null) window.clearTimeout(pasteTimerRef.current);
    pasteTimerRef.current = window.setTimeout(() => {
      setPasteNotice(null);
      pasteTimerRef.current = null;
    }, 2400);
  };

  const handleClear = () => {
    setDrafts(createEmptyDrafts(freeCenter));
    setPasteText('');
    setPasteNotice(null);
    focusCell(0, 0);
  };

  const normalizedPatterns = useMemo(
    () => normalizeActivePatterns(activePatterns, patternId),
    [activePatterns, patternId]
  );

  const verification = useMemo(() => {
    const drawnSet = new Set(drawn);
    const counts = new Map<number, number>();
    const grid: (number | null)[][] = Array.from({ length: 5 }, (_, r) =>
      Array.from({ length: 5 }, (_, c) => {
        if (freeCenter && r === 2 && c === 2) return 0;
        const raw = drafts[r][c];
        if (!raw) return null;
        const n = parseInt(raw, 10);
        if (Number.isNaN(n) || n < 1 || n > TOTAL_NUMBERS) return null;
        counts.set(n, (counts.get(n) ?? 0) + 1);
        return n;
      })
    );

    const isCellValid = (r: number, c: number, val: number | null): boolean => {
      if (val === null || val <= 0) return false;
      const [min, max] = COLUMN_RANGES[BINGO_LETTERS[c]];
      const inRange = !standardColumns || (val >= min && val <= max);
      return inRange && counts.get(val) === 1;
    };

    let filledCount = 0;
    let matchedCount = 0;
    let invalidCellCount = 0;
    const matchedCells: boolean[][] = Array.from({ length: 5 }, (_, r) =>
      Array.from({ length: 5 }, (_, c) => {
        if (freeCenter && r === 2 && c === 2) return true;
        const raw = drafts[r][c];
        const val = grid[r][c];
        if (raw) {
          filledCount += 1;
          if (!isCellValid(r, c, val)) {
            invalidCellCount += 1;
            return false;
          }
          if (val !== null && drawnSet.has(val)) {
            matchedCount += 1;
            return true;
          }
        }
        return false;
      })
    );

    if (gameMode === 'na_louca') {
      const nl = evaluateNaLoucaCard(matchedCells, naLoucaTarget, freeCenter);
      return {
        grid,
        counts,
        matchedCells,
        winningCellMask: nl.winningCellMask,
        matchedPatterns: nl.isWinner
          ? [{ patternId: 'full_card' as BingoPatternId, variantLabel: nl.description }]
          : [],
        nearMisses: [] as Array<{ patternId: BingoPatternId; variantLabel: string; ballLabel: string }>,
        filledCount,
        matchedCount,
        invalidCellCount,
        isWinner: nl.isWinner,
        description: nl.description,
        missingCount: nl.remainingNeeded,
        missingNumbers: [] as number[],
        emptyMissing: 0,
        invalidMissing: 0,
      };
    }

    const check = checkMultiPatternWin(matchedCells, normalizedPatterns, customPattern, freeCenter);
    const missingNumbers: number[] = [];
    let emptyMissing = 0;
    let invalidMissing = 0;

    for (const [r, c] of check.bestMissingCells) {
      const raw = drafts[r][c];
      const val = grid[r][c];
      if (!raw) {
        emptyMissing += 1;
      } else if (isCellValid(r, c, val) && val !== null) {
        missingNumbers.push(val);
      } else {
        invalidMissing += 1;
      }
    }
    missingNumbers.sort((a, b) => a - b);

    const nearMissSummary = check.nearMisses
      .map((nm) => {
        const [mr, mc] = nm.missingCells[0];
        const val = grid[mr][mc];
        const label =
          val !== null && isCellValid(mr, mc, val)
            ? `${numberToLetter(val)}-${String(val).padStart(2, '0')}`
            : 'célula pendente';
        return { ...nm, ballLabel: label };
      });

    return {
      grid,
      counts,
      matchedCells,
      winningCellMask: check.winningCellMask,
      matchedPatterns: check.matchedPatterns,
      nearMisses: nearMissSummary,
      filledCount,
      matchedCount,
      invalidCellCount,
      isWinner: check.isWinner,
      description: check.primaryDescription,
      missingCount: check.bestMissingCount,
      missingNumbers: Array.from(new Set(missingNumbers)),
      emptyMissing,
      invalidMissing,
    };
  }, [drafts, drawn, normalizedPatterns, customPattern, freeCenter, standardColumns, gameMode, naLoucaTarget]);

  return (
    <div className="manual-review">
      <p>Compare os números da cartela com o quadro. Os sorteados estão destacados.</p>
      <DrawnNumberBoard drawn={drawn} />
      <details className="manual-entry">
        <summary>Digitar números da cartela (opcional)</summary>
        <div className="manual-checker-layout">
          {/* Left: Fast 5x5 Interactive Physical Grid */}
          <div className="manual-grid-col">
            <div className={`bingo-card-visual ${verification.isWinner ? 'is-winner-card' : ''}`}>
              <div className="bingo-card-visual-top">
                <span>DIGITE OS NÚMEROS DA CARTELA</span>
                <strong>{verification.filledCount}/{editableCells.length}</strong>
              </div>

              <div className="bingo-card-headers">
                {BINGO_LETTERS.map((letter) => {
                  const palette = COLUMN_COLORS[letter];
                  const [minCol, maxCol] = COLUMN_RANGES[letter];
                  return (
                    <div
                      key={letter}
                      className="bingo-card-col-head manual-col-head"
                      style={{ backgroundColor: palette.primary, color: palette.text }}
                      title={`Coluna ${letter}: ${minCol}–${maxCol}`}
                    >
                      <span>{standardColumns ? letter : BINGO_LETTERS.indexOf(letter) + 1}</span>
                      {standardColumns && <small>{minCol}-{maxCol}</small>}
                    </div>
                  );
                })}
              </div>

              <div className="bingo-card-grid">
                {drafts.map((row, r) =>
                  row.map((draft, c) => {
                    const isCenter = freeCenter && r === 2 && c === 2;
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

                    const val = verification.grid[r][c];
                    const matched = verification.matchedCells[r][c];
                    const inWinPattern = verification.winningCellMask[r]?.[c] ?? false;
                    const letter = BINGO_LETTERS[c];
                    const [minCol, maxCol] = COLUMN_RANGES[letter];
                    const outOfRange = standardColumns && val !== null && (val < minCol || val > maxCol);
                    const isDup = val !== null && (verification.counts.get(val) ?? 0) > 1;
                    const invalidText = draft !== '' && val === null;

                    return (
                      <div
                        key={`${r}-${c}`}
                        className={[
                          'bingo-card-cell',
                          'manual-input-cell',
                          matched ? 'is-matched' : '',
                          inWinPattern ? 'is-winning-cell' : '',
                          outOfRange || isDup || invalidText ? 'is-low-conf' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        title={
                          outOfRange
                            ? `Coluna ${letter}: ${minCol}–${maxCol}`
                            : isDup
                            ? 'Número duplicado'
                            : `Coluna ${letter} (${minCol}–${maxCol})`
                        }
                      >
                        <input
                          ref={(el) => {
                            inputRefs.current[`${r}-${c}`] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          className="manual-cell-input"
                          value={draft}
                          maxLength={2}
                          placeholder="—"
                          onChange={(e) => handleCellChange(r, c, e.target.value)}
                          onKeyDown={(e) => handleCellKeyDown(r, c, e)}
                          aria-label={`Linha ${r + 1} Coluna ${letter}`}
                        />
                      </div>
                    );
                  })
                )}
              </div>

              <label className="scanner-center-toggle">
                <input type="checkbox" checked={freeCenter} onChange={(event) => {
                  const checked = event.target.checked;
                  setFreeCenter(checked);
                  setDrafts(previous => previous.map((row, r) =>
                    r === 2 ? row.map((value, c) => c === 2 ? (checked ? '0' : '') : value) : row
                  ));
                }} />
                Centro livre
              </label>
              <label className="scanner-center-toggle">
                <input type="checkbox" checked={standardColumns} onChange={event => setStandardColumns(event.target.checked)} />
                Colunas B‑I‑N‑G‑O de 15 números
              </label>
              <div className="bingo-card-footer scanner-legend">
                <span className="legend-dot legend-dot--win" /> Sorteado ({verification.matchedCount})
                <span className="legend-dot legend-dot--warn" /> Fora da coluna / Repetido
              </div>
            </div>
          </div>

          {/* Right: Instant Verdict + Quick Paste + Clear */}
          <div className="manual-controls-col">
            {verification.filledCount > 0 ? (
              <div
                className={`verdict-banner ${
                  verification.isWinner ? 'verdict-banner--win' : 'verdict-banner--pending'
                }`}
              >
                <div className="verdict-icon">
                  {verification.isWinner ? <CheckCircle2 size={32} /> : <AlertCircle size={30} />}
                </div>
                <div className="verdict-text">
                  <strong>
                    {verification.isWinner
                      ? 'PADRÃO CONFERIDO NA GRADE'
                      : `FALTAM ${verification.missingCount} ${
                          verification.missingCount === 1 ? 'NÚMERO' : 'NÚMEROS'
                        }`}
                  </strong>
                  <span>
                    {verification.isWinner
                      ? `Padrões batidos: ${verification.description}`
                      : `${verification.matchedCount} acertos • Mais próximo: ${verification.description}`}
                  </span>
                </div>
              </div>
            ) : (
              <div className="verdict-banner verdict-banner--empty">
                Digite os números na grade 5×5 ou cole abaixo.
              </div>
            )}

            {verification.isWinner && verification.matchedPatterns.length > 0 && (
              <div className="matched-patterns-chips">
                {verification.matchedPatterns.map((mp) => (
                  <span key={`${mp.patternId}-${mp.variantLabel}`} className="matched-pattern-chip">
                    ✅ {mp.variantLabel}
                  </span>
                ))}
              </div>
            )}

            {!verification.isWinner && verification.nearMisses.length > 0 && (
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

            {verification.filledCount > 0 &&
              !verification.isWinner &&
              (verification.missingNumbers.length > 0 ||
                verification.emptyMissing > 0 ||
                verification.invalidMissing > 0) && (
                <div className="missing-numbers-box">
                  <span className="missing-numbers-label">Faltam ({verification.description}):</span>
                  <div className="missing-numbers-list">
                    {verification.missingNumbers.map((num) => (
                      <span key={num} className="missing-num-pill">
                        {String(num).padStart(2, '0')}
                      </span>
                    ))}
                    {verification.emptyMissing > 0 && (
                      <span className="missing-num-pill missing-num-pill--amber">
                        +{verification.emptyMissing} em branco
                      </span>
                    )}
                    {verification.invalidMissing > 0 && (
                      <span className="missing-num-pill missing-num-pill--amber">
                        +{verification.invalidMissing} inválida(s)/repetida(s)
                      </span>
                    )}
                  </div>
                </div>
              )}

            {/* Quick Paste Box */}
            <div className="manual-paste-card">
              <label className="field-block">
                <span>Colar lista de números</span>
                <textarea
                  className="studio-input manual-paste-textarea"
                  rows={3}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder="Ex: 3, 12, 18, 25, 34, 41, 52, 68, 74..."
                />
              </label>
              <div className="manual-paste-actions">
                <button
                  type="button"
                  className="primary-gold-btn"
                  disabled={!pasteText.trim()}
                  onClick={handleApplyPaste}
                >
                  <ClipboardPaste size={15} />
                  <span>Preencher Grade</span>
                </button>
                <button type="button" className="ghost-btn" onClick={handleClear}>
                  <RotateCcw size={15} />
                  <span>Limpar</span>
                </button>
              </div>
              {pasteNotice && <span className="manual-paste-notice">{pasteNotice}</span>}
            </div>
          </div>
        </div>
      </details>
    </div>
  );
};
