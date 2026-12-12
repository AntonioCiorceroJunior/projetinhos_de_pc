import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Megaphone,
  Settings,
  Sliders,
  Sparkles,
  Tv,
  Volume2,
  X,
} from 'lucide-react';
import { audioEngine } from '../audio';
import {
  BingoPatternId,
  GlobeTheme,
  VoiceId,
} from '../types';
import { BINGO_PATTERNS } from '../utils/patterns';
import { PatternPreview } from './PatternPreview';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  globeTheme: GlobeTheme;
  onChangeGlobeTheme: (theme: GlobeTheme) => void;
  voiceId: VoiceId;
  onChangeVoiceId: (voice: VoiceId) => void;
  spinDuration: number;
  onChangeSpinDuration: (sec: number) => void;
  patternId: BingoPatternId;
  customPattern: boolean[][];
  onChangePatternId: (id: BingoPatternId) => void;
  onToggleCustomCell: (row: number, col: number) => void;
  eventTitle: string;
  onChangeEventTitle: (title: string) => void;
  onOpenTVWindow: () => void;
}

interface NetworkInfo {
  lanUrls?: string[];
  lanUrl?: string;
  tvUrl?: string;
  localUrl?: string;
  ip?: string;
  port?: number;
}

const GLOBE_THEMES: { id: GlobeTheme; name: string; desc: string; swatch: string }[] = [
  {
    id: 'classic_brass',
    name: 'Gaiola Dourada Clássica',
    desc: 'Latão escovado quente com iluminação de estúdio tradicional.',
    swatch: 'linear-gradient(135deg, #f7d066, #b78020)',
  },
  {
    id: 'acrylic_tv',
    name: 'Globo Acrílico TV',
    desc: 'Esfera transparente moderna estilo sorteio televisionado ao vivo.',
    swatch: 'linear-gradient(135deg, #60a5fa, #1d4ed8)',
  },
  {
    id: 'casino_royale',
    name: 'Cassino Royale',
    desc: 'Acabamento obsidiana e ouro champanhe com brilho premium.',
    swatch: 'linear-gradient(135deg, #334155, #d4a53a)',
  },
];

const VOICES: { id: VoiceId; name: string; desc: string }[] = [
  {
    id: 'pt-BR-AntonioNeural',
    name: 'Antônio (Neural Offline)',
    desc: 'Locução de estúdio grave e vibrante estilo apresentador tradicional (100% offline).',
  },
  {
    id: 'pt-BR-FranciscaNeural',
    name: 'Francisca (Neural Offline)',
    desc: 'Voz de estúdio clara, natural e expressiva em Português do Brasil (100% offline).',
  },
  {
    id: 'system',
    name: 'Voz do Sistema (Offline)',
    desc: 'Síntese nativa do sistema operacional, 100% offline.',
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  globeTheme,
  onChangeGlobeTheme,
  voiceId,
  onChangeVoiceId,
  spinDuration,
  onChangeSpinDuration,
  patternId,
  customPattern,
  onChangePatternId,
  onToggleCustomCell,
  eventTitle,
  onChangeEventTitle,
  onOpenTVWindow,
}) => {
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [testingVoice, setTestingVoice] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch('/api/network-info', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setNetworkInfo(data);
      })
      .catch(() => {
        // Fallback handled below
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const fallbackTvUrl = `${window.location.origin}/tv`;
  const tvUrl =
    networkInfo?.lanUrls?.[0] ||
    (networkInfo?.lanUrl ? `${networkInfo.lanUrl.replace(/\/$/, '')}/tv` : null) ||
    networkInfo?.tvUrl ||
    (networkInfo?.ip
      ? `http://${networkInfo.ip}:${networkInfo.port || window.location.port || 4173}/tv`
      : fallbackTvUrl);

  const handleCopyTvUrl = () => {
    navigator.clipboard?.writeText(tvUrl).catch(() => {});
    setCopiedUrl(true);
    window.setTimeout(() => setCopiedUrl(false), 2200);
  };

  const handleTestVoice = async () => {
    audioEngine.unlock();
    audioEngine.setVoice(voiceId);
    setTestingVoice(true);
    try {
      await audioEngine.speakBall(12);
    } finally {
      setTestingVoice(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Configurações do Estúdio"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-shell modal-shell--settings">
        <header className="modal-header">
          <div className="modal-title-group">
            <Settings size={22} className="modal-title-icon" />
            <div>
              <h2>Configurações do Estúdio</h2>
              <span>Personalize o globo 3D, a voz do locutor, o ritmo, o padrão e a Segunda Tela TV</span>
            </div>
          </div>
          <button type="button" className="icon-chip" onClick={onClose} aria-label="Fechar configurações">
            <X size={18} />
          </button>
        </header>

        <div className="modal-body settings-scroll">
          {/* Título do Evento */}
          <section className="settings-section">
            <h3 className="settings-section-title">
              <Sparkles size={16} />
              <span>Título do Evento</span>
            </h3>
            <input
              type="text"
              className="studio-input"
              value={eventTitle}
              maxLength={42}
              onChange={(e) => onChangeEventTitle(e.target.value)}
              placeholder="BINGO"
            />
          </section>

          {/* Estilo do Globo 3D */}
          <section className="settings-section">
            <h3 className="settings-section-title">
              <Globe size={16} />
              <span>Estilo do Globo 3D</span>
            </h3>
            <div className="theme-cards-grid">
              {GLOBE_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`choice-card ${globeTheme === t.id ? 'is-selected' : ''}`}
                  onClick={() => onChangeGlobeTheme(t.id)}
                >
                  <span className="theme-swatch" style={{ background: t.swatch }} />
                  <div className="choice-card-text">
                    <strong>{t.name}</strong>
                    <small>{t.desc}</small>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Voz do Locutor + Tempo de Giro & Modo TV */}
          <div className="settings-2col">
            <section className="settings-section">
              <div className="settings-section-head-inline">
                <h3 className="settings-section-title">
                  <Megaphone size={16} />
                  <span>Voz do Locutor</span>
                </h3>
                <button
                  type="button"
                  className="ghost-btn ghost-btn--sm"
                  disabled={testingVoice}
                  onClick={handleTestVoice}
                >
                  <Volume2 size={14} />
                  <span>{testingVoice ? 'Falando...' : 'Testar Voz'}</span>
                </button>
              </div>
              <div className="voice-options-list">
                {VOICES.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className={`voice-option-btn ${voiceId === v.id ? 'is-selected' : ''}`}
                    onClick={() => onChangeVoiceId(v.id)}
                  >
                    <strong>{v.name}</strong>
                    <small>{v.desc}</small>
                  </button>
                ))}
              </div>
            </section>

            <section className="settings-section">
              <h3 className="settings-section-title">
                <Sliders size={16} />
                <span>Tempo de Giro do Globo</span>
              </h3>
              <div className="spin-duration-box">
                <div className="spin-duration-readout">
                  <span>Duração da animação de sorteio</span>
                  <strong>{spinDuration.toFixed(1)}s</strong>
                </div>
                <input
                  type="range"
                  min={2.5}
                  max={6.0}
                  step={0.1}
                  value={spinDuration}
                  onChange={(e) => onChangeSpinDuration(parseFloat(e.target.value))}
                  aria-label="Tempo de giro em segundos"
                />
                <div className="range-scale-labels">
                  <span>2.5s (Ágil)</span>
                  <span>4.0s (Clássico)</span>
                  <span>6.0s (Suspense)</span>
                </div>
              </div>

              {/* Modo TV (Segunda Tela) */}
              <div className="tv-link-card">
                <div className="tv-link-head">
                  <Tv size={18} />
                  <div>
                    <strong>Modo TV (Segunda Tela)</strong>
                    <small>
                      Abra em um projetor, segunda tela ou Smart TV/iPad na mesma rede Wi-Fi:
                    </small>
                  </div>
                </div>

                <div className="tv-url-row">
                  <code className="tv-url-code">{tvUrl}</code>
                  <button type="button" className="ghost-btn ghost-btn--sm" onClick={handleCopyTvUrl}>
                    {copiedUrl ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedUrl ? 'Copiado!' : 'Copiar'}</span>
                  </button>
                </div>

                <button type="button" className="primary-gold-btn" onClick={onOpenTVWindow}>
                  <ExternalLink size={15} />
                  <span>Abrir Tela TV nesta máquina</span>
                </button>
              </div>
            </section>
          </div>

          {/* Padrão da Rodada (11 padrões + 5×5 personalizado) */}
          <section className="settings-section">
            <h3 className="settings-section-title">
              <Sparkles size={16} />
              <span>Padrão da Rodada</span>
            </h3>

            <div className="patterns-selector-grid">
              {BINGO_PATTERNS.map((pat) => (
                <button
                  key={pat.id}
                  type="button"
                  className={`pattern-option-card ${patternId === pat.id ? 'is-selected' : ''}`}
                  onClick={() => onChangePatternId(pat.id)}
                >
                  <PatternPreview
                    patternId={pat.id}
                    customPattern={customPattern}
                    size="sm"
                  />
                  <div className="pattern-option-meta">
                    <strong>{pat.shortName}</strong>
                    <small>{pat.description}</small>
                  </div>
                </button>
              ))}
            </div>

            {patternId === 'custom' && (
              <div className="custom-pattern-editor">
                <div className="custom-pattern-editor-info">
                  <strong>Editor de Padrão Personalizado</strong>
                  <p>
                    Clique nas casas da grade 5×5 abaixo para ativar ou desativar os números exigidos nesta rodada. O centro (★) é sempre livre.
                  </p>
                </div>
                <PatternPreview
                  patternId="custom"
                  customPattern={customPattern}
                  size="lg"
                  interactive
                  onToggleCell={onToggleCustomCell}
                />
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
