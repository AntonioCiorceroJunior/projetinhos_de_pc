import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Flame,
  Printer,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';
import {
  BINGO_LETTERS,
  CardPdfLayout,
  COLUMN_COLORS,
  EventThemeId,
  IssuedCardBatch,
} from '../types';
import {
  encodeCardQrPayload,
  exportCardsToPDF,
  generateBingoCard,
  normalizeSeed,
} from '../utils/cardGenerator';

interface CardGeneratorPanelProps {
  batch: IssuedCardBatch;
  eventTitle: string;
  eventTheme: EventThemeId;
  eventLogo: string;
  currentPrizeLabel: string;
  onUpdateBatch: (patch: Partial<IssuedCardBatch>) => void;
  onVerifyCardId: (cardId: number) => void;
}

const QUICK_COUNTS = [20, 60, 100, 200, 500, 1000];
const COMBO_SIZES = [1, 3, 4, 6];

export const CardGeneratorPanel: React.FC<CardGeneratorPanelProps> = ({
  batch,
  eventTitle,
  eventTheme,
  eventLogo,
  currentPrizeLabel,
  onUpdateBatch,
  onVerifyCardId,
}) => {
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ current: number; total: number } | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [previewQr, setPreviewQr] = useState<string>('');

  const previewCard = useMemo(
    () => generateBingoCard(batch.startId, batch.seed),
    [batch.startId, batch.seed]
  );

  useEffect(() => {
    let cancelled = false;
    const payload = encodeCardQrPayload(previewCard.id, previewCard.seed);
    QRCode.toDataURL(payload, { width: 120, margin: 1, errorCorrectionLevel: 'M' })
      .then((url) => {
        if (!cancelled) setPreviewQr(url);
      })
      .catch(() => {
        if (!cancelled) setPreviewQr('');
      });
    return () => {
      cancelled = true;
    };
  }, [previewCard.id, previewCard.seed]);

  const handleRandomSeed = () => {
    const suffix = Math.floor(100 + Math.random() * 900);
    onUpdateBatch({ seed: `BINGO-${suffix}` });
  };

  const showCutGuides = batch.showCutGuides !== false;

  const handleExportPdf = async () => {
    setExporting(true);
    setExportProgress({ current: 0, total: batch.count });
    setExportStatus(null);
    try {
      await exportCardsToPDF(batch.startId, batch.count, batch.seed, eventTitle, {
        themeId: eventTheme,
        logoDataUrl: eventLogo || undefined,
        prize: currentPrizeLabel,
        layout: batch.layout,
        cardsPerCombo: batch.cardsPerCombo,
        showCutGuides,
        onProgress: (current, total) => setExportProgress({ current, total }),
      });
      if (!batch.enabled) {
        onUpdateBatch({ enabled: true });
      }
      const endId = batch.startId + batch.count - 1;
      setExportStatus(`PDF gerado: cartelas #${batch.startId} a #${endId} (Série ${normalizeSeed(batch.seed)}) com QR Code!`);
    } catch {
      setExportStatus('Erro ao gerar PDF das cartelas.');
    } finally {
      setExporting(false);
      setExportProgress(null);
    }
  };

  const endId = batch.startId + batch.count - 1;
  const perPage = batch.layout === '9up' ? 9 : batch.layout === '6up' ? 6 : 4;
  const pagesCount = Math.ceil(batch.count / perPage);

  return (
    <div className="card-gen-layout">
      <div className="card-gen-form">
        <div className="card-gen-row-2">
          <label className="studio-field">
            <span>Série / Seed do Lote</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                className="studio-input"
                maxLength={32}
                value={batch.seed}
                onChange={(e) => onUpdateBatch({ seed: e.target.value.toUpperCase() })}
                placeholder="BINGO-2026"
              />
              <button
                type="button"
                className="ghost-btn ghost-btn--sm"
                onClick={handleRandomSeed}
                title="Gerar nova série única"
              >
                <RefreshCw size={14} />
              </button>
            </div>
          </label>

          <label className="studio-field">
            <span>ID Inicial</span>
            <input
              type="number"
              className="studio-input"
              min={1}
              max={999999}
              value={batch.startId}
              onChange={(e) => onUpdateBatch({ startId: Number(e.target.value) || 1 })}
            />
          </label>
        </div>

        <div className="studio-field">
          <span>Quantidade de Cartelas ({batch.count} cartelas • {pagesCount} pág. A4)</span>
          <div className="card-gen-chips-row">
            {QUICK_COUNTS.map((qty) => (
              <button
                key={qty}
                type="button"
                className={`pattern-preset-chip ${batch.count === qty ? 'is-active' : ''}`}
                onClick={() => onUpdateBatch({ count: qty })}
              >
                {qty}
              </button>
            ))}
            <input
              type="number"
              className="studio-input"
              style={{ width: 92, padding: '6px 8px' }}
              min={1}
              max={1000}
              value={batch.count}
              onChange={(e) => onUpdateBatch({ count: Math.min(1000, Math.max(1, Number(e.target.value) || 1)) })}
              aria-label="Quantidade personalizada"
            />
          </div>
        </div>

        <div className="card-gen-row-2">
          <div className="studio-field">
            <span>Cartelas por Folha A4</span>
            <div className="card-gen-chips-row">
              {(['4up', '6up', '9up'] as CardPdfLayout[]).map((lay) => (
                <button
                  key={lay}
                  type="button"
                  className={`pattern-preset-chip ${batch.layout === lay ? 'is-active' : ''}`}
                  onClick={() => onUpdateBatch({ layout: lay })}
                >
                  {lay === '4up' ? '4 por A4 (Grande)' : lay === '6up' ? '6 por A4 (Padrão)' : '9 por A4 (Mini)'}
                </button>
              ))}
            </div>
          </div>

          <div className="studio-field">
            <span>Agrupar em Combos</span>
            <div className="card-gen-chips-row">
              {COMBO_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  className={`pattern-preset-chip ${batch.cardsPerCombo === sz ? 'is-active' : ''}`}
                  onClick={() => onUpdateBatch({ cardsPerCombo: sz })}
                >
                  {sz === 1 ? 'Avulsas' : `${sz}/combo`}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="card-gen-toggles">
          <div className="audio-hdmi-row">
            <div>
              <strong>Linhas de Corte Pontilhadas</strong>
              <small>Guias pontilhadas entre as cartelas na folha A4 para facilitar o recorte.</small>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={showCutGuides}
              className={`hdmi-switch-btn ${showCutGuides ? 'is-on' : ''}`}
              onClick={() => onUpdateBatch({ showCutGuides: !showCutGuides })}
            >
              {showCutGuides ? 'COM GUIAS' : 'SEM GUIAS'}
            </button>
          </div>

          <div className="audio-hdmi-row">
            <div>
              <strong>
                <Flame size={14} style={{ verticalAlign: 'middle', marginRight: 5, color: '#fbbf24' }} />
                Monitorar Lote no Termômetro "Por Uma Bola"
              </strong>
              <small>Acompanhe ao vivo quantas cartelas (#{batch.startId}–#{endId}) estão armadas por 1 pedra.</small>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={batch.enabled}
              className={`hdmi-switch-btn ${batch.enabled ? 'is-on' : ''}`}
              onClick={() => onUpdateBatch({ enabled: !batch.enabled })}
            >
              {batch.enabled ? 'ATIVO' : 'DESLIGADO'}
            </button>
          </div>

          {batch.enabled && (
            <div className="audio-hdmi-row">
              <div>
                <strong>Exibir Alerta "Por Uma Bola" no Telão (TV)</strong>
                <small>Mostra apenas a contagem pública e frases de suspense (sem expor o número da cartela).</small>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={batch.showThermometerOnTV}
                className={`hdmi-switch-btn ${batch.showThermometerOnTV ? 'is-on' : ''}`}
                onClick={() => onUpdateBatch({ showThermometerOnTV: !batch.showThermometerOnTV })}
              >
                {batch.showThermometerOnTV ? 'NA TV' : 'SÓ ESTÚDIO'}
              </button>
            </div>
          )}
        </div>

        <div className="card-gen-actions">
          <button
            type="button"
            className="primary-gold-btn"
            disabled={exporting}
            onClick={() => void handleExportPdf()}
          >
            <Printer size={16} />
            <span>
              {exporting && exportProgress
                ? `Gerando ${exportProgress.current}/${exportProgress.total}...`
                : 'Exportar PDF para Impressão'}
            </span>
          </button>

          <button
            type="button"
            className="ghost-btn"
            onClick={() => onVerifyCardId(batch.startId)}
          >
            <Search size={15} />
            <span>Conferir {previewCard.code}</span>
          </button>
        </div>

        {exportStatus && (
          <div className="audio-test-badge is-ok">
            <CheckCircle2 size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            {exportStatus}
          </div>
        )}
      </div>

      {/* Live Preview of the First Card */}
      <aside className="card-gen-preview" aria-label="Prévia da cartela">
        <div className="card-gen-preview-head">
          <strong>Prévia • {previewCard.code}</strong>
          <span>Série {previewCard.seed}</span>
        </div>

        <div className="mini-print-card">
          <div className="mini-print-banner">
            {eventLogo && <img src={eventLogo} alt="" className="mini-print-logo" />}
            <strong>{eventTitle || 'BINGO PRO'}</strong>
            <span className="mini-print-code">{previewCard.code}</span>
          </div>

          <div className="mini-print-grid">
            {BINGO_LETTERS.map((letter) => (
              <div
                key={letter}
                className="mini-print-hdr"
                style={{ background: COLUMN_COLORS[letter].primary, color: COLUMN_COLORS[letter].text }}
              >
                {letter}
              </div>
            ))}
            {previewCard.grid.map((row, r) =>
              row.map((val, c) => {
                const isCenter = r === 2 && c === 2;
                return (
                  <div key={`${r}-${c}`} className={`mini-print-cell ${isCenter ? 'is-free' : ''}`}>
                    {isCenter ? <Star size={11} /> : String(val).padStart(2, '0')}
                  </div>
                );
              })
            )}
          </div>

          <div className="mini-print-footer">
            <div>
              <small>{batch.cardsPerCombo > 1 ? `Combo 1 (${batch.cardsPerCombo}/combo)` : 'Cartela Avulsa'}</small>
              <small>
                {batch.layout === '9up'
                  ? 'Layout 9 por A4 (Mini)'
                  : batch.layout === '6up'
                    ? 'Layout 6 por A4 (Padrão)'
                    : 'Layout 4 por A4 (Grande)'}
              </small>
            </div>
            {previewQr && <img src={previewQr} alt="QR Code prévia" className="mini-print-qr" />}
          </div>
        </div>
      </aside>
    </div>
  );
};
