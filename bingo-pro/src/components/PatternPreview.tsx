import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { BingoPatternId } from '../types';
import {
  formatActivePatternsSummary,
  getPatternDisplayMask,
  getPatternSafe,
  normalizeActivePatterns,
} from '../utils/patterns';

interface PatternPreviewProps {
  patternId: BingoPatternId;
  patternIds?: BingoPatternId[];
  customPattern: boolean[][];
  size?: 'xs' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
  showCycleLabel?: boolean;
  onToggleCell?: (row: number, col: number) => void;
}

export const PatternPreview: React.FC<PatternPreviewProps> = ({
  patternId,
  patternIds,
  customPattern,
  size = 'sm',
  interactive = false,
  showCycleLabel = false,
  onToggleCell,
}) => {
  const activeList = interactive
    ? [patternId]
    : normalizeActivePatterns(patternIds, patternId);
  const [cycleIndex, setCycleIndex] = useState(0);

  const listKey = activeList.join(',');
  useEffect(() => {
    setCycleIndex(0);
    if (interactive || activeList.length <= 1) return;
    const timer = window.setInterval(() => {
      setCycleIndex((prev) => (prev + 1) % activeList.length);
    }, 2800);
    return () => window.clearInterval(timer);
  }, [interactive, listKey, activeList.length]);

  const currentPatternId = activeList[cycleIndex % activeList.length] ?? patternId;
  const mask = getPatternDisplayMask(currentPatternId, customPattern);
  const currentDef = getPatternSafe(currentPatternId);

  return (
    <div className={`pattern-preview-wrap ${showCycleLabel ? 'has-cycle-label' : ''}`}>
      <div
        className={`pattern-grid pattern-grid--${size} ${interactive ? 'pattern-grid--interactive' : ''}`}
        role={interactive ? 'group' : 'img'}
        aria-label={`Prévia do padrão: ${formatActivePatternsSummary(activeList)}`}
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

      {showCycleLabel && (
        <div className="pattern-cycle-meta">
          <span className="pattern-cycle-name">{currentDef.shortName}</span>
          {activeList.length > 1 && (
            <span className="pattern-cycle-count">
              {(cycleIndex % activeList.length) + 1}/{activeList.length}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
