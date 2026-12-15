import React from 'react';
import { Camera, Grid3X3, Printer, QrCode, X } from 'lucide-react';
import { BingoPatternId, EventThemeId, GameMode, IssuedCardBatch } from '../types';
import { CardsModalTab } from '../store/useBingoStore';
import { formatActivePatternsSummary, normalizeActivePatterns } from '../utils/patterns';
import { CameraCardScanner } from './CameraCardScanner';
import { ManualPhysicalCardChecker } from './ManualPhysicalCardChecker';
import { CardCodeVerifier } from './CardCodeVerifier';
import { CardGeneratorPanel } from './CardGeneratorPanel';

interface CardsModalProps {
  open: boolean;
  activeTab: CardsModalTab;
  onChangeTab: (tab: CardsModalTab) => void;
  onClose: () => void;
  drawn: number[];
  patternId: BingoPatternId;
  activePatterns?: BingoPatternId[];
  customPattern: boolean[][];
  cardBatch: IssuedCardBatch;
  gameMode?: GameMode;
  naLoucaTarget?: number;
  verifyCardId: string;
  eventTitle: string;
  eventTheme: EventThemeId;
  eventLogo: string;
  currentPrizeLabel: string;
  onUpdateCardBatch: (patch: Partial<IssuedCardBatch>) => void;
  onSelectVerifyCardId: (cardId: number) => void;
}

export const CardsModal: React.FC<CardsModalProps> = ({
  open,
  activeTab,
  onChangeTab,
  onClose,
  drawn,
  patternId,
  activePatterns,
  customPattern,
  cardBatch,
  gameMode = 'normal',
  naLoucaTarget = 5,
  verifyCardId,
  eventTitle,
  eventTheme,
  eventLogo,
  currentPrizeLabel,
  onUpdateCardBatch,
  onSelectVerifyCardId,
}) => {
  if (!open) return null;

  const normalizedPatterns = normalizeActivePatterns(activePatterns, patternId);
  const patternSummary = formatActivePatternsSummary(normalizedPatterns);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Cartelas & Conferência"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-shell modal-shell--wide">
        <header className="modal-header">
          <div className="modal-title-group">
            <QrCode size={22} className="modal-title-icon" />
            <div>
              <h2>Cartelas & Conferência</h2>
              <span>
                {gameMode === 'na_louca' ? (
                  <>
                    Modo: <strong>{naLoucaTarget} na Louca (qualquer posição)</strong>
                  </>
                ) : gameMode === 'pe_frio' ? (
                  <>
                    Modo: <strong>Pé Frio (0 acertos)</strong>
                  </>
                ) : (
                  <>
                    Padrões: <strong>{patternSummary}</strong>
                  </>
                )}{' '}
                • {drawn.length} sorteadas • Série: <strong>{cardBatch.seed}</strong>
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
            aria-selected={activeTab === 'verify_id'}
            className={`modal-tab-btn ${activeTab === 'verify_id' ? 'is-active' : ''}`}
            onClick={() => onChangeTab('verify_id')}
          >
            <QrCode size={16} />
            <span>⚡ Validar ID / QR</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'generate'}
            className={`modal-tab-btn ${activeTab === 'generate' ? 'is-active' : ''}`}
            onClick={() => onChangeTab('generate')}
          >
            <Printer size={16} />
            <span>🖨️ Gerar PDF + QR</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'scan'}
            className={`modal-tab-btn ${activeTab === 'scan' ? 'is-active' : ''}`}
            onClick={() => onChangeTab('scan')}
          >
            <Camera size={16} />
            <span>📷 Ler Física (OCR)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'manual'}
            className={`modal-tab-btn ${activeTab === 'manual' ? 'is-active' : ''}`}
            onClick={() => onChangeTab('manual')}
          >
            <Grid3X3 size={16} />
            <span>✏️ Manual (5×5)</span>
          </button>
        </div>

        <div className="modal-body">
          <div style={{ display: activeTab === 'verify_id' ? 'block' : 'none' }}>
            <CardCodeVerifier
              drawn={drawn}
              patternId={normalizedPatterns[0]}
              activePatterns={normalizedPatterns}
              customPattern={customPattern}
              defaultSeed={cardBatch.seed}
              initialCode={verifyCardId}
              cardsPerCombo={cardBatch.cardsPerCombo}
              batchStartId={cardBatch.startId}
              gameMode={gameMode}
              naLoucaTarget={naLoucaTarget}
            />
          </div>
          <div style={{ display: activeTab === 'generate' ? 'block' : 'none' }}>
            <CardGeneratorPanel
              batch={cardBatch}
              eventTitle={eventTitle}
              eventTheme={eventTheme}
              eventLogo={eventLogo}
              currentPrizeLabel={currentPrizeLabel}
              onUpdateBatch={onUpdateCardBatch}
              onVerifyCardId={(id) => {
                onSelectVerifyCardId(id);
                onChangeTab('verify_id');
              }}
            />
          </div>
          <div style={{ display: activeTab === 'scan' ? 'block' : 'none' }}>
            <CameraCardScanner
              onOpenManual={() => onChangeTab('manual')}
              drawn={drawn}
              patternId={normalizedPatterns[0]}
              activePatterns={normalizedPatterns}
              customPattern={customPattern}
              gameMode={gameMode}
              naLoucaTarget={naLoucaTarget}
            />
          </div>
          <div style={{ display: activeTab === 'manual' ? 'block' : 'none' }}>
            <ManualPhysicalCardChecker
              drawn={drawn}
              patternId={normalizedPatterns[0]}
              activePatterns={normalizedPatterns}
              customPattern={customPattern}
              gameMode={gameMode}
              naLoucaTarget={naLoucaTarget}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
