import React, { useMemo, useState } from 'react';
import {
  Check,
  Mic,
  MicOff,
  Radio,
  ShieldCheck,
  Sliders,
  Volume2,
  X,
} from 'lucide-react';
import { VOICE_COMMAND_GUIDE, type VoiceMicStatus } from '../ai';

interface VoiceCommandsPanelProps {
  open: boolean;
  onClose: () => void;
  voiceEnabled: boolean;
  voiceStatus: VoiceMicStatus;
  voiceStatusMessage?: string;
  audioLevel: number;
  noiseGate: number;
  lastHeardTranscript: string;
  wakeWordEnabled: boolean;
  wakeWord: string;
  pushToTalkActive: boolean;
  onToggleVoice: () => void;
  onChangeNoiseGate: (value: number) => void;
  onToggleWakeWord: (enabled: boolean) => void;
  onChangeWakeWord: (word: string) => void;
  onPushToTalkChange: (active: boolean) => void;
}

const CATEGORIES: Array<'Sorteio' | 'Cartelas & Câmera' | 'Telas & Modos'> = [
  'Sorteio',
  'Cartelas & Câmera',
  'Telas & Modos',
];

function capitalizeWord(word: string): string {
  const clean = word.trim() || 'locutor';
  return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
}

function formatCommandExample(example: string, wakeWordEnabled: boolean, wakeWord: string): string {
  const cleanWake = (wakeWord.trim() || 'locutor').toLowerCase();
  const escapedWake = cleanWake.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stripped = example
    .trim()
    .replace(new RegExp(`^(?:${escapedWake}|locutor)\\s*,?\\s*`, 'i'), '')
    .trim();

  if (!wakeWordEnabled) {
    return stripped || example.trim();
  }
  return `${capitalizeWord(cleanWake)}, ${stripped || example.trim()}`;
}

export const VoiceCommandsPanel: React.FC<VoiceCommandsPanelProps> = ({
  open,
  onClose,
  voiceEnabled,
  voiceStatus,
  voiceStatusMessage,
  audioLevel,
  noiseGate,
  lastHeardTranscript,
  wakeWordEnabled,
  wakeWord,
  pushToTalkActive,
  onToggleVoice,
  onChangeNoiseGate,
  onToggleWakeWord,
  onChangeWakeWord,
  onPushToTalkChange,
}) => {
  const [copiedIdx, setCopiedIdx] = useState<string | null>(null);

  const groupedCommands = useMemo(() => {
    const map = new Map<string, Array<{ example: string; description: string }>>();
    for (const cat of CATEGORIES) {
      map.set(cat, []);
    }
    for (const item of VOICE_COMMAND_GUIDE) {
      const list = map.get(item.category) ?? [];
      list.push({ example: item.example, description: item.description });
      map.set(item.category, list);
    }
    return CATEGORIES.map((cat) => ({
      category: cat,
      items: map.get(cat) ?? [],
    })).filter((g) => g.items.length > 0);
  }, []);

  if (!open) return null;

  // Map RMS 0..0.18 to 0..100% so typical room speech & noise gate (0.005..0.15) read clearly
  const maxMeterScale = 0.18;
  const levelPct = Math.min(100, Math.max(0, Math.round((audioLevel / maxMeterScale) * 100)));
  const gatePct = Math.min(100, Math.max(2, Math.round((noiseGate / maxMeterScale) * 100)));
  const isAboveGate = voiceEnabled && audioLevel >= noiseGate;
  const isListening = voiceEnabled && voiceStatus === 'listening';
  const displayWake = capitalizeWord(wakeWord);

  const statusLabel = !voiceEnabled
    ? 'Desligado'
    : voiceStatus === 'listening'
    ? pushToTalkActive
      ? 'Falando (PTT)'
      : 'Ouvindo'
    : voiceStatus === 'error'
    ? 'Erro no Mic'
    : voiceStatus === 'unsupported'
    ? 'Indisponível'
    : 'Iniciando...';

  const handleCopyPhrase = (key: string, phrase: string) => {
    navigator.clipboard?.writeText(phrase).catch(() => {});
    setCopiedIdx(key);
    window.setTimeout(() => {
      setCopiedIdx((cur) => (cur === key ? null : cur));
    }, 1200);
  };

  return (
    <aside
      className="voice-guide-panel"
      role="complementary"
      aria-label="Guia de Comandos de Voz e Teste de Microfone"
    >
      {/* Header */}
      <div className="voice-guide-head">
        <div className="voice-guide-title-wrap">
          <div className={`voice-guide-status-dot ${isListening ? 'is-live' : voiceStatus === 'error' ? 'is-err' : ''}`} />
          <div>
            <h3>Comandos de Voz</h3>
            <span className="voice-guide-status-sub">
              {statusLabel}
              {voiceEnabled && voiceStatusMessage && voiceStatus === 'error'
                ? ` • ${voiceStatusMessage}`
                : ''}
            </span>
          </div>
        </div>

        <div className="voice-guide-head-actions">
          <button
            type="button"
            className={`voice-guide-mic-pill ${voiceEnabled ? 'is-on' : ''}`}
            onClick={onToggleVoice}
            title={voiceEnabled ? 'Desligar microfone' : 'Ligar microfone'}
          >
            {voiceEnabled ? <Mic size={14} /> : <MicOff size={14} />}
            <span>{voiceEnabled ? 'Ligado' : 'Ligar'}</span>
          </button>
          <button
            type="button"
            className="icon-chip"
            onClick={onClose}
            aria-label="Fechar painel de comandos"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Live VU Meter + Noise Gate Slider */}
      <div className="voice-meter-card">
        <div className="voice-meter-top">
          <span className="voice-meter-label">
            <Volume2 size={13} />
            Volume ao Vivo
          </span>
          <span className={`voice-gate-badge ${isAboveGate ? 'is-passing' : ''}`}>
            {!voiceEnabled
              ? 'Mic desligado'
              : isAboveGate
              ? 'Voz acima do filtro ✓'
              : 'Ruído filtrado'}
          </span>
        </div>

        <div className="voice-vu-track" aria-label={`Volume do microfone: ${levelPct}%`}>
          <div
            className={`voice-vu-fill ${isAboveGate ? 'is-passing' : ''} ${pushToTalkActive ? 'is-ptt' : ''}`}
            style={{ width: `${voiceEnabled ? levelPct : 0}%` }}
          />
          <div
            className="voice-vu-gate-line"
            style={{ left: `${gatePct}%` }}
            title={`Filtro de barulho: ${gatePct}%`}
          />
        </div>

        <div className="voice-gate-slider-row">
          <span className="voice-gate-slider-label">
            <Sliders size={12} />
            Filtro de Barulho
          </span>
          <input
            type="range"
            min={0}
            max={0.12}
            step={0.002}
            value={noiseGate}
            onChange={(e) => onChangeNoiseGate(parseFloat(e.target.value))}
            aria-label="Filtro de barulho do microfone"
          />
          <strong className="voice-gate-val">{gatePct}%</strong>
        </div>

        {/* Last Heard Transcript */}
        <div className="voice-heard-box" aria-live="polite">
          <span className="voice-heard-label">
            <Radio size={11} />
            Ouvido:
          </span>
          <span className="voice-heard-text">
            {lastHeardTranscript.trim() ? `“${lastHeardTranscript.trim()}”` : 'Aguardando voz...'}
          </span>
        </div>
      </div>

      {/* Wake Word Toggle + Push-to-Talk */}
      <div className="voice-guard-card">
        <div className="voice-guard-row">
          <div className="voice-guard-meta">
            <strong>
              <ShieldCheck size={13} />
              Palavra de ativação
            </strong>
            <small>
              {wakeWordEnabled ? `Exige “${displayWake}, ...”` : 'Sem palavra (ouve tudo)'}
            </small>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={wakeWordEnabled}
            className={`studio-switch ${wakeWordEnabled ? 'is-on' : ''}`}
            onClick={() => onToggleWakeWord(!wakeWordEnabled)}
          >
            <span className="studio-switch-thumb" />
          </button>
        </div>

        {wakeWordEnabled && (
          <div className="voice-wake-input-row">
            <span>Palavra:</span>
            <input
              type="text"
              className="voice-wake-input"
              value={wakeWord}
              maxLength={24}
              onChange={(e) => onChangeWakeWord(e.target.value)}
              placeholder="locutor"
              aria-label="Palavra de ativação"
            />
          </div>
        )}

        <button
          type="button"
          className={`voice-ptt-btn ${pushToTalkActive ? 'is-holding' : ''}`}
          onPointerDown={(e) => {
            e.preventDefault();
            if (!voiceEnabled) onToggleVoice();
            onPushToTalkChange(true);
          }}
          onPointerUp={() => onPushToTalkChange(false)}
          onPointerLeave={() => {
            if (pushToTalkActive) onPushToTalkChange(false);
          }}
          onPointerCancel={() => onPushToTalkChange(false)}
        >
          <Mic size={16} />
          <span>
            {pushToTalkActive
              ? '🎙️ Pode falar agora (solte ao terminar)'
              : '🎙️ Segurar para Falar (ou tecla M)'}
          </span>
        </button>
      </div>

      {/* Scrollable Categorized Commands List */}
      <div className="voice-commands-scroll">
        {groupedCommands.map((group) => (
          <div key={group.category} className="voice-cmd-group">
            <h4 className="voice-cmd-cat">{group.category}</h4>
            <div className="voice-cmd-list">
              {group.items.map((item, idx) => {
                const phrase = formatCommandExample(item.example, wakeWordEnabled, wakeWord);
                const key = `${group.category}-${idx}`;
                const copied = copiedIdx === key;
                return (
                  <button
                    key={key}
                    type="button"
                    className="voice-cmd-item"
                    onClick={() => handleCopyPhrase(key, phrase)}
                    title="Clique para copiar o comando"
                  >
                    <span className="voice-cmd-phrase">“{phrase}”</span>
                    <span className="voice-cmd-desc">
                      {copied ? (
                        <span className="voice-cmd-copied">
                          <Check size={11} /> Copiado
                        </span>
                      ) : (
                        item.description
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
};
