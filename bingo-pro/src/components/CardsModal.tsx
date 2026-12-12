import React from 'react';
import { Camera, Grid3X3, X } from 'lucide-react';
import { BingoPatternId } from '../types';
import { CardsModalTab } from '../store/useBingoStore';
import { PATTERN_MAP } from '../utils/patterns';
import { CameraCardScanner } from './CameraCardScanner';
import { ManualPhysicalCardChecker } from './ManualPhysicalCardChecker';

interface CardsModalProps {
  open: boolean;
  activeTab: CardsModalTab;
  onChangeTab: (tab: CardsModalTab) => void;
  onClose: () => void;
  drawn: number[];
  patternId: BingoPatternId;
  customPattern: boolean[][];
}

export const CardsModal: React.FC<CardsModalProps> = ({
  open,
  activeTab,
  onChangeTab,
  onClose,
  drawn,
  patternId,
  customPattern,
}) => {
  if (!open) return null;

  const patternDef = PATTERN_MAP[patternId];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Conferir Cartela Física"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-shell modal-shell--wide">
        <header className="modal-header">
          <div className="modal-title-group">
            <Camera size={22} className="modal-title-icon" />
            <div>
              <h2>Conferir Cartela Física</h2>
              <span>
                Padrão: <strong>{patternDef.shortName}</strong> • {drawn.length} sorteadas
              </span>
            </div>
          </div>

          <button type="button" className="icon-chip" onClick={onClose} aria-label="Fechar modal">
            <X size={18} />
          </button>
        </header>

        <div className="modal-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'scan'}
            className={`modal-tab-btn ${activeTab === 'scan' ? 'is-active' : ''}`}
            onClick={() => onChangeTab('scan')}
          >
            <Camera size={16} />
            <span>📷 Ler Cartela Física (Câmera)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'manual'}
            className={`modal-tab-btn ${activeTab === 'manual' ? 'is-active' : ''}`}
            onClick={() => onChangeTab('manual')}
          >
            <Grid3X3 size={16} />
            <span>✏️ Conferir Manualmente (5×5)</span>
          </button>
        </div>

        <div className="modal-body">
          {activeTab === 'scan' ? (
            <CameraCardScanner
              onOpenManual={() => onChangeTab('manual')}
              drawn={drawn}
              patternId={patternId}
              customPattern={customPattern}
            />
          ) : (
            <ManualPhysicalCardChecker
              drawn={drawn}
              patternId={patternId}
              customPattern={customPattern}
            />
          )}
        </div>
      </div>
    </div>
  );
};
