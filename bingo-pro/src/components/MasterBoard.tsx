import React, { useMemo } from 'react';
import { Eye } from 'lucide-react';
import {
  BINGO_LETTERS,
  COLUMN_COLORS,
  getColumnNumbers,
} from '../types';

interface MasterBoardProps {
  drawn: number[];
  currentNumber: number | null;
  onOpenReview?: () => void;
  tvMode?: boolean;
}

export const MasterBoard: React.FC<MasterBoardProps> = ({
  drawn,
  currentNumber,
  onOpenReview,
  tvMode = false,
}) => {
  const drawOrderMap = useMemo(() => {
    const map = new Map<number, number>();
    drawn.forEach((num, idx) => map.set(num, idx + 1));
    return map;
  }, [drawn]);

  return (
    <section className={`master-board ${tvMode ? 'master-board--tv' : ''}`} aria-label="Painel Geral de Números">
      {!tvMode && (
        <div className="master-board-head">
          <div className="master-board-title-group">
            <h2 className="master-board-title">PAINEL GERAL</h2>
            <span className="master-board-sub">
              {drawn.length} {drawn.length === 1 ? 'sorteada' : 'sorteadas'}
            </span>
          </div>

          {onOpenReview && (
            <button
              type="button"
              className="ver-conferencia-btn"
              onClick={onOpenReview}
              title="Abrir tela de Conferência ampliada (V)"
            >
              <Eye size={16} />
              <span>VER</span>
            </button>
          )}
        </div>
      )}

      <div className="master-board-columns">
        {BINGO_LETTERS.map((letter) => {
          const palette = COLUMN_COLORS[letter];
          const numbers = getColumnNumbers(letter);

          return (
            <div key={letter} className={`board-col board-col--${letter.toLowerCase()}`}>
              <div
                className="board-col-header"
                style={{
                  background: `linear-gradient(180deg, ${palette.primary}, ${palette.dark})`,
                  color: palette.text,
                }}
              >
                {letter}
              </div>

              <div className="board-col-cells">
                {numbers.map((num) => {
                  const order = drawOrderMap.get(num);
                  const isDrawn = order !== undefined;
                  const isLatest = currentNumber === num;

                  return (
                    <div
                      key={num}
                      className={`board-cell ${isDrawn ? 'is-drawn' : ''} ${isLatest ? 'is-latest' : ''}`}
                      title={
                        !tvMode && isDrawn
                          ? `${letter}-${String(num).padStart(2, '0')} • Sorteada em ${order}º lugar`
                          : undefined
                      }
                      style={
                        isDrawn && !isLatest
                          ? {
                              background: `linear-gradient(180deg, ${palette.primary}, ${palette.dark})`,
                              color: palette.text,
                              borderColor: palette.light,
                            }
                          : undefined
                      }
                    >
                      {String(num).padStart(2, '0')}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
