import React, { useState } from 'react';
import { Camera, Grid3X3, ListOrdered, X } from 'lucide-react';
import {
  COLUMN_COLORS,
  numberToLetter,
  TOTAL_NUMBERS,
} from '../types';
import { DrawnNumberBoard } from './DrawnNumberBoard';

interface ReviewOverlayProps {
  open: boolean;
  drawn: number[];
  currentNumber: number | null;
  onClose: () => void;
  onOpenVerifyCard?: () => void;
  viewMode?: 'grid' | 'order';
  onChangeViewMode?: (mode: 'grid' | 'order') => void;
  tvMode?: boolean;
}

export const ReviewOverlay: React.FC<ReviewOverlayProps> = ({
  open,
  drawn,
  currentNumber,
  onClose,
  onOpenVerifyCard,
  viewMode: controlledViewMode,
  onChangeViewMode,
  tvMode = false,
}) => {
  const [localViewMode, setLocalViewMode] = useState<'grid' | 'order'>('grid');
  const viewMode = controlledViewMode ?? localViewMode;
  const setViewMode = (next: 'grid' | 'order') => {
    setLocalViewMode(next);
    onChangeViewMode?.(next);
  };

  if (!open) return null;

  return (
    <div className="fullscreen-overlay review-overlay" role="dialog" aria-modal="true" aria-label="Conferência de Números">
      <div className="review-topbar">
        <div className="review-title-block">
          <h2>CONFERÊNCIA</h2>
          <span className="review-counter">
            {drawn.length} / {TOTAL_NUMBERS} números sorteados
          </span>
        </div>

        <div className="review-controls">
          {!tvMode ? (
            <div className="segmented-control" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'grid'}
                className={`seg-btn ${viewMode === 'grid' ? 'is-active' : ''}`}
                onClick={() => setViewMode('grid')}
              >
                <Grid3X3 size={15} />
                <span>Grade B-I-N-G-O</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'order'}
                className={`seg-btn ${viewMode === 'order' ? 'is-active' : ''}`}
                onClick={() => setViewMode('order')}
              >
                <ListOrdered size={15} />
                <span>Ordem de Sorteio</span>
              </button>
            </div>
          ) : (
            <span className="review-counter">
              {viewMode === 'grid' ? 'Grade B-I-N-G-O' : 'Ordem de Sorteio'}
            </span>
          )}

          {!tvMode && onOpenVerifyCard && (
            <button
              type="button"
              className="primary-gold-btn"
              onClick={onOpenVerifyCard}
            >
              <Camera size={17} />
              <span>Conferir Cartela</span>
            </button>
          )}

          {!tvMode && (
            <button
              type="button"
              className="overlay-close-btn"
              onClick={onClose}
              title="Fechar Conferência (ESC)"
            >
              <X size={20} />
              <span>Fechar</span>
            </button>
          )}
        </div>
      </div>

      <div className="review-body">
        {viewMode === 'grid' ? (
          <DrawnNumberBoard drawn={drawn} currentNumber={currentNumber} />
        ) : (
          <div className="review-order-panel">
            {drawn.length === 0 ? (
              <div className="review-order-empty">Nenhum número foi sorteado ainda.</div>
            ) : (
              <div className="review-order-grid">
                {drawn.map((num, idx) => {
                  const letter = numberToLetter(num);
                  const palette = COLUMN_COLORS[letter];
                  const isLatest = idx === drawn.length - 1;
                  return (
                    <div
                      key={num}
                      className={`order-tile ${isLatest ? 'is-latest' : ''}`}
                    >
                      <span className="order-tile-step">{idx + 1}º</span>
                      <span
                        className="order-tile-ball"
                        style={{
                          background: `radial-gradient(circle at 30% 25%, ${palette.light}, ${palette.primary} 60%, ${palette.dark})`,
                          color: palette.text,
                        }}
                      >
                        <small>{letter}</small>
                        <strong>{String(num).padStart(2, '0')}</strong>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
