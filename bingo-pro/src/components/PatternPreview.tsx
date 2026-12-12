import React from 'react';
import { Star } from 'lucide-react';
import { BingoPatternId } from '../types';
import { getPatternDisplayMask } from '../utils/patterns';

interface PatternPreviewProps {
  patternId: BingoPatternId;
  customPattern: boolean[][];
  size?: 'xs' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
  onToggleCell?: (row: number, col: number) => void;
}

export const PatternPreview: React.FC<PatternPreviewProps> = ({
  patternId,
  customPattern,
  size = 'sm',
  interactive = false,
  onToggleCell,
}) => {
  const mask = getPatternDisplayMask(patternId, customPattern);

  return (
    <div
      className={`pattern-grid pattern-grid--${size} ${interactive ? 'pattern-grid--interactive' : ''}`}
      role={interactive ? 'group' : 'img'}
      aria-label="Prévia do padrão de Bingo"
    >
      {mask.map((row, r) =>
        row.map((active, c) => {
          const isCenter = r === 2 && c === 2;
          const className = active ? 'pattern-cell pattern-cell--active' : 'pattern-cell';

          if (interactive) {
            return (
              <button
                key={`${r}-${c}`}
                type="button"
                className={className}
                aria-pressed={active}
                disabled={isCenter}
                onClick={() => onToggleCell?.(r, c)}
                title={isCenter ? 'Centro Livre' : `Linha ${r + 1}, Coluna ${c + 1}`}
              >
                {isCenter && <Star aria-hidden="true" fill="currentColor" />}
              </button>
            );
          }

          return (
            <span key={`${r}-${c}`} className={className}>
              {isCenter && size !== 'xs' && <Star aria-hidden="true" fill="currentColor" />}
            </span>
          );
        })
      )}
    </div>
  );
};
