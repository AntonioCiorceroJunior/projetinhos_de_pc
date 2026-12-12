import React, { useMemo } from 'react';
import { BINGO_LETTERS, COLUMN_COLORS, getColumnNumbers } from '../types';

interface DrawnNumberBoardProps {
  drawn: number[];
  currentNumber?: number | null;
}

export const DrawnNumberBoard: React.FC<DrawnNumberBoardProps> = ({ drawn, currentNumber }) => {
  const drawnSet = useMemo(() => new Set(drawn), [drawn]);

  return (
    <div className="review-bingo-rows">
      {BINGO_LETTERS.map((letter) => {
        const palette = COLUMN_COLORS[letter];
        const nums = getColumnNumbers(letter);
        return (
          <div key={letter} className="review-row">
            <div
              className="review-row-letter"
              style={{
                background: `linear-gradient(145deg, ${palette.light}, ${palette.primary} 55%, ${palette.dark})`,
                color: palette.text,
              }}
            >
              {letter}
            </div>
            <div className="review-row-numbers">
              {nums.map((num) => {
                const isDrawn = drawnSet.has(num);
                const isLatest = currentNumber === num;
                return (
                  <div
                    key={num}
                    className={`review-cell ${isDrawn ? 'is-drawn' : ''} ${isLatest ? 'is-latest' : ''}`}
                    style={
                      isDrawn
                        ? {
                            backgroundColor: isLatest ? undefined : palette.primary,
                            color: isLatest ? undefined : palette.text,
                          }
                        : undefined
                    }
                  >
                    <span className="sr-only">{isDrawn ? 'Sorteado ' : 'Não sorteado '}</span>
                    {String(num).padStart(2, '0')}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
