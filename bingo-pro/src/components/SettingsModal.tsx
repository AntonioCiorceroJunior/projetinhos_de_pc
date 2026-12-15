import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Activity,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Layers,
  Megaphone,
  Music,
  Palette,
  Plus,
  RefreshCw,
  Settings,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Tv,
  Volume2,
  X,
} from 'lucide-react';
import { audioEngine } from '../audio';
import { EVENT_THEMES } from '../ai/eventThemes';
import {
  AudioDiagnostics,
  AudioOutputDevice,
  BingoPatternCategory,
  BingoPatternId,
  EventThemeId,
  GlobeTheme,
  SponsorItem,
  VoiceId,
} from '../types';
import {
  BINGO_PATTERNS,
  BUILTIN_PATTERN_IDS,
  formatActivePatternsSummary,
  normalizeActivePatterns,
  PATTERN_CATEGORIES,
  PATTERN_PRESETS,
} from '../utils/patterns';
import { MAX_SPONSORS } from '../utils/stageState';
import { resizeImageFileToDataUrl } from '../utils/imageResize';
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
  activePatterns: BingoPatternId[];
  customPattern: boolean[][];
  onTogglePattern: (id: BingoPatternId) => void;
  onSetActivePatterns: (ids: BingoPatternId[]) => void;
  onToggleCustomCell: (row: number, col: number) => void;
  hdmiKeepAlive: boolean;
  onChangeHdmiKeepAlive: (enabled: boolean) => void;
  drawnCount?: number;
  eventTitle: string;
  onChangeEventTitle: (title: string) => void;
  eventTheme: EventThemeId;
  onChangeEventTheme: (theme: EventThemeId) => void;
  eventLogo: string;
  onChangeEventLogo: (dataUrl: string) => void;
  sponsors: SponsorItem[];
  onChangeSponsors: (sponsors: SponsorItem[]) => void;
  tickerEnabled: boolean;
  onChangeTickerEnabled: (enabled: boolean) => void;
  bgmEnabled: boolean;
  onChangeBgmEnabled: (enabled: boolean) => void;
  bgmVolume: number;
  onChangeBgmVolume: (vol: number) => void;
  onOpenTVWindow: () => void;
}

interface NetworkInfo {
  lanUrls?: string[];
  lanRemoteUrls?: string[];
  lanUrl?: string;
  tvUrl?: string;
  remoteUrl?: string;
  localUrl?: string;
  ip?: string;
  port?: number;
}

interface RemoteInfo {
  pin: string;
  remoteUrl: string;
  lanRemoteUrls: string[];
  connectedCount: number;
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

function ensureTvSuffix(rawUrl: string): string {
  const clean = rawUrl.trim().replace(/\/+$/, '');
  return clean.endsWith('/tv') ? clean : `${clean}/tv`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  globeTheme,
  onChangeGlobeTheme,
  voiceId,
  onChangeVoiceId,
  spinDuration,
  onChangeSpinDuration,
  activePatterns,
  customPattern,
  onTogglePattern,
  onSetActivePatterns,
  onToggleCustomCell,
  hdmiKeepAlive,
  onChangeHdmiKeepAlive,
  drawnCount = 0,
  eventTitle,
  onChangeEventTitle,
  eventTheme,
  onChangeEventTheme,
  eventLogo,
  onChangeEventLogo,
  sponsors,
  onChangeSponsors,
  tickerEnabled,
  onChangeTickerEnabled,
  bgmEnabled,
  onChangeBgmEnabled,
  bgmVolume,
  onChangeBgmVolume,
  onOpenTVWindow,
}) => {
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [remoteInfo, setRemoteInfo] = useState<RemoteInfo | null>(null);
  const [remoteQrUrl, setRemoteQrUrl] = useState<string>('');
  const [copiedRemoteUrl, setCopiedRemoteUrl] = useState(false);
  const [rotatingPin, setRotatingPin] = useState(false);
  const [newSponsorName, setNewSponsorName] = useState('');
  const [newSponsorTagline, setNewSponsorTagline] = useState('');
  const [newSponsorLogo, setNewSponsorLogo] = useState('');
  const [brandingError, setBrandingError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [testingVoice, setTestingVoice] = useState(false);
  const [rebuildingAudio, setRebuildingAudio] = useState(false);
  const [audioTestStatus, setAudioTestStatus] = useState<{ ok: boolean; label: string } | null>(null);
  const [diagnostics, setDiagnostics] = useState<AudioDiagnostics>(() => audioEngine.getDiagnostics());
  const [nativeDevices, setNativeDevices] = useState<AudioOutputDevice[]>([]);
  const [patternCategory, setPatternCategory] = useState<'all' | BingoPatternCategory>('all');
  const copyTimerRef = useRef<number | null>(null);

  const normalizedPatterns = useMemo(
    () => normalizeActivePatterns(activePatterns),
    [activePatterns]
  );

  const filteredPatterns = useMemo(() => {
    if (patternCategory === 'all') return BINGO_PATTERNS;
    return BINGO_PATTERNS.filter((p) => p.category === patternCategory);
  }, [patternCategory]);

  const isAllSelected = useMemo(() => {
    const set = new Set(normalizedPatterns);
    return BUILTIN_PATTERN_IDS.every((id) => set.has(id));
  }, [normalizedPatterns]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setAudioTestStatus(null);
    setDiagnostics(audioEngine.getDiagnostics());
    audioEngine.requestNativeAudioDevices();

    fetch('/api/network-info', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setNetworkInfo(data);
      })
      .catch(() => {});

    fetch('/api/remote/info', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: RemoteInfo | null) => {
        if (!cancelled && data?.pin) setRemoteInfo(data);
      })
      .catch(() => {});

    const onDevices = (ev: Event) => {
      const list = (ev as CustomEvent<AudioOutputDevice[]>).detail;
      if (Array.isArray(list)) {
        setNativeDevices(list);
        const def = list.find((d) => d.isDefault);
        if (def?.name) audioEngine.setOutputDeviceName(def.name);
        setDiagnostics(audioEngine.getDiagnostics());
      }
    };

    const onRouteChanged = () => {
      window.setTimeout(() => {
        if (!cancelled) setDiagnostics(audioEngine.getDiagnostics());
      }, 450);
    };

    window.addEventListener('bingo-audio-devices', onDevices);
    window.addEventListener('bingo-audio-route-changed', onRouteChanged);
    return () => {
      cancelled = true;
      window.removeEventListener('bingo-audio-devices', onDevices);
      window.removeEventListener('bingo-audio-route-changed', onRouteChanged);
    };
  }, [open]);

  const remotePairingUrl = useMemo(() => {
    if (!remoteInfo) return '';
    const base = remoteInfo.lanRemoteUrls?.[0] || remoteInfo.remoteUrl || `${window.location.origin}/remote`;
    return `${base}?pin=${encodeURIComponent(remoteInfo.pin)}`;
  }, [remoteInfo]);

  useEffect(() => {
    let cancelled = false;
    if (!open || !remotePairingUrl) {
      setRemoteQrUrl('');
      return;
    }
    QRCode.toDataURL(remotePairingUrl, {
      width: 210,
      margin: 2,
      color: { dark: '#0b1410', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setRemoteQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setRemoteQrUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, remotePairingUrl]);

  if (!open) return null;

  const fallbackTvUrl = `${window.location.origin}/tv`;
  const rawTvUrl =
    networkInfo?.lanUrls?.[0] ||
    networkInfo?.lanUrl ||
    networkInfo?.tvUrl ||
    (networkInfo?.ip
      ? `http://${networkInfo.ip}:${networkInfo.port || window.location.port || 4173}/tv`
      : fallbackTvUrl);
  const tvUrl = ensureTvSuffix(rawTvUrl);

  const handleCopyTvUrl = async () => {
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(tvUrl);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = tvUrl;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (!copied) return;
    setCopiedUrl(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedUrl(false);
      copyTimerRef.current = null;
    }, 2200);
  };

  const handleTestVoice = async () => {
    audioEngine.unlock();
    audioEngine.setVoice(voiceId);
    setTestingVoice(true);
    setAudioTestStatus(null);
    try {
      const res = await audioEngine.runAudioDiagnosticTest();
      setDiagnostics(audioEngine.getDiagnostics());
      setAudioTestStatus({
        ok: res.ok,
        label: res.ok
          ? `Áudio OK (${res.engine} • ${res.sampleRate || 48000} Hz)`
          : res.error || 'Falha ao reproduzir teste de áudio',
      });
    } finally {
      setTestingVoice(false);
    }
  };

  const handleRebuildAudio = async () => {
    setRebuildingAudio(true);
    try {
      await audioEngine.rebuildAudioContext('manual');
      audioEngine.unlock();
      setDiagnostics(audioEngine.getDiagnostics());
      setAudioTestStatus({ ok: true, label: 'Motor de áudio reiniciado.' });
    } finally {
      setRebuildingAudio(false);
    }
  };

  const handleSelectNativeOutput = (deviceIdStr: string) => {
    const id = Number(deviceIdStr);
    if (!Number.isFinite(id)) return;
    audioEngine.setNativeAudioOutput(id);
    window.setTimeout(() => {
      audioEngine.requestNativeAudioDevices();
      setDiagnostics(audioEngine.getDiagnostics());
    }, 450);
  };

  const defaultNativeDevice = nativeDevices.find((d) => d.isDefault);

  const handleRotatePin = async () => {
    setRotatingPin(true);
    try {
      const res = await fetch('/api/remote/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.pin) {
        setRemoteInfo((prev) =>
          prev
            ? { ...prev, pin: data.pin, connectedCount: 0 }
            : { pin: data.pin, remoteUrl: `${window.location.origin}/remote`, lanRemoteUrls: [], connectedCount: 0 }
        );
      }
    } finally {
      setRotatingPin(false);
    }
  };

  const handleCopyRemoteUrl = async () => {
    if (!remotePairingUrl) return;
    try {
      await navigator.clipboard?.writeText(remotePairingUrl);
      setCopiedRemoteUrl(true);
      window.setTimeout(() => setCopiedRemoteUrl(false), 2000);
    } catch {}
  };

  const handleEventLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    setBrandingError(null);
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 320, 160);
      onChangeEventLogo(dataUrl);
    } catch {
      setBrandingError('Não foi possível processar a imagem da logo.');
    }
  };

  const handleSponsorLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    setBrandingError(null);
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 260, 120);
      setNewSponsorLogo(dataUrl);
    } catch {
      setBrandingError('Não foi possível processar a logo do patrocinador.');
    }
  };

  const handleAddSponsor = () => {
    const cleanName = newSponsorName.trim();
    if (!cleanName || sponsors.length >= MAX_SPONSORS) return;
    const next: SponsorItem = {
      id: `sp-${Date.now().toString(36)}`,
      name: cleanName.slice(0, 60),
      ...(newSponsorTagline.trim() ? { tagline: newSponsorTagline.trim().slice(0, 90) } : {}),
      ...(newSponsorLogo ? { logoDataUrl: newSponsorLogo } : {}),
    };
    onChangeSponsors([...sponsors, next]);
    setNewSponsorName('');
    setNewSponsorTagline('');
    setNewSponsorLogo('');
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
              <span>Globo 3D, áudio HDMI/voz, ritmo, padrões da rodada e Segunda Tela TV</span>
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

          {/* Identidade Visual, Tema, Música Ambiente & Patrocinadores */}
          <section className="settings-section">
            <h3 className="settings-section-title">
              <Palette size={16} />
              <span>Tema do Evento, Marca & Patrocinadores</span>
            </h3>

            <div className="event-themes-grid">
              {EVENT_THEMES.map((theme) => (
                <button
                  key={theme.id}
                  type="button"
                  className={`event-theme-chip ${eventTheme === theme.id ? 'is-selected' : ''}`}
                  onClick={() => onChangeEventTheme(theme.id)}
                >
                  <span className="event-theme-dot" style={{ background: theme.accentHex }} />
                  <span>
                    {theme.emoji} {theme.name}
                  </span>
                </button>
              ))}
            </div>

            <div className="branding-toggles-grid">
              <div className="audio-hdmi-row">
                <div>
                  <strong>Faixa "AO VIVO" no Telão (Ticker)</strong>
                  <small>Exibe rodapé animado na TV com status do sorteio e frases do tema.</small>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={tickerEnabled}
                  className={`hdmi-switch-btn ${tickerEnabled ? 'is-on' : ''}`}
                  onClick={() => onChangeTickerEnabled(!tickerEnabled)}
                >
                  {tickerEnabled ? 'ATIVO' : 'DESLIGADO'}
                </button>
              </div>

              <div className="audio-hdmi-row">
                <div>
                  <strong>
                    <Music size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                    Trilha Sonora Ambiente + Auto-Ducking
                  </strong>
                  <small>Música suave de palco que abaixa automaticamente quando o locutor fala.</small>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={bgmEnabled}
                  className={`hdmi-switch-btn ${bgmEnabled ? 'is-on' : ''}`}
                  onClick={() => onChangeBgmEnabled(!bgmEnabled)}
                >
                  {bgmEnabled ? 'ATIVA' : 'DESLIGADA'}
                </button>
              </div>

              {bgmEnabled && (
                <label className="bgm-volume-row">
                  <span>Volume da Trilha ({Math.round(bgmVolume * 100)}%)</span>
                  <input
                    type="range"
                    min={0.05}
                    max={0.8}
                    step={0.05}
                    value={bgmVolume}
                    onChange={(e) => onChangeBgmVolume(parseFloat(e.target.value))}
                  />
                </label>
              )}
            </div>

            <div className="branding-logo-row">
              <div className="branding-logo-preview">
                {eventLogo ? (
                  <img src={eventLogo} alt="Logo do evento" />
                ) : (
                  <ImageIcon size={22} />
                )}
              </div>
              <div className="branding-logo-actions">
                <strong>Logo do Evento (Estúdio & Telão)</strong>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <label className="ghost-btn ghost-btn--sm" style={{ cursor: 'pointer' }}>
                    <ImageIcon size={14} />
                    <span>{eventLogo ? 'Trocar Logo' : 'Enviar Logo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => void handleEventLogoUpload(e.target.files?.[0])}
                    />
                  </label>
                  {eventLogo && (
                    <button
                      type="button"
                      className="ghost-btn ghost-btn--sm"
                      onClick={() => onChangeEventLogo('')}
                    >
                      <Trash2 size={14} />
                      <span>Remover</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="sponsors-manager">
              <div className="sponsors-head">
                <strong>Patrocinadores na TV ({sponsors.length}/{MAX_SPONSORS})</strong>
                <small>Alternam automaticamente no rodapé do telão e aparecem no intervalo.</small>
              </div>

              <div className="sponsor-add-row">
                <input
                  type="text"
                  className="studio-input"
                  maxLength={60}
                  value={newSponsorName}
                  onChange={(e) => setNewSponsorName(e.target.value)}
                  placeholder="Nome do patrocinador"
                />
                <input
                  type="text"
                  className="studio-input"
                  maxLength={90}
                  value={newSponsorTagline}
                  onChange={(e) => setNewSponsorTagline(e.target.value)}
                  placeholder="Slogan / telefone (opcional)"
                />
                <label className="ghost-btn ghost-btn--sm" style={{ cursor: 'pointer' }}>
                  <ImageIcon size={14} />
                  <span>{newSponsorLogo ? 'Logo OK' : 'Logo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => void handleSponsorLogoUpload(e.target.files?.[0])}
                  />
                </label>
                <button
                  type="button"
                  className="primary-gold-btn"
                  style={{ padding: '8px 14px' }}
                  disabled={!newSponsorName.trim() || sponsors.length >= MAX_SPONSORS}
                  onClick={handleAddSponsor}
                >
                  <Plus size={15} />
                  <span>Adicionar</span>
                </button>
              </div>

              {brandingError && <div className="audio-test-badge is-err">{brandingError}</div>}

              {sponsors.length > 0 && (
                <div className="sponsors-chips-list">
                  {sponsors.map((sp) => (
                    <div key={sp.id} className="sponsor-chip-item">
                      {sp.logoDataUrl && <img src={sp.logoDataUrl} alt="" />}
                      <div>
                        <strong>{sp.name}</strong>
                        {sp.tagline && <small>{sp.tagline}</small>}
                      </div>
                      <button
                        type="button"
                        className="icon-chip"
                        onClick={() => onChangeSponsors(sponsors.filter((item) => item.id !== sp.id))}
                        aria-label={`Remover ${sp.name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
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

          {/* Voz do Locutor + Áudio HDMI / Tempo de Giro & Modo TV */}
          <div className="settings-2col">
            <section className="settings-section">
              <div className="settings-section-head-inline">
                <h3 className="settings-section-title">
                  <Megaphone size={16} />
                  <span>Voz & Áudio HDMI</span>
                </h3>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="ghost-btn ghost-btn--sm"
                    disabled={rebuildingAudio}
                    onClick={handleRebuildAudio}
                    title="Reconectar motor de áudio ao dispositivo atual (útil ao plugar/desplugar HDMI)"
                  >
                    <RefreshCw size={13} />
                    <span>Reiniciar</span>
                  </button>
                  <button
                    type="button"
                    className="ghost-btn ghost-btn--sm"
                    disabled={testingVoice}
                    onClick={handleTestVoice}
                  >
                    <Volume2 size={14} />
                    <span>{testingVoice ? 'Falando...' : 'Testar Áudio'}</span>
                  </button>
                </div>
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

              {/* HDMI Keep-Alive & Diagnostics */}
              <div className="audio-hdmi-box">
                <div className="audio-hdmi-row">
                  <div>
                    <strong>Manter Áudio HDMI Ativo (Anti-Corte)</strong>
                    <small>
                      Sinal sub-audível contínuo que impede TVs/projetores HDMI de cortar o início das vozes.
                    </small>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={hdmiKeepAlive}
                    className={`hdmi-switch-btn ${hdmiKeepAlive ? 'is-on' : ''}`}
                    onClick={() => onChangeHdmiKeepAlive(!hdmiKeepAlive)}
                  >
                    {hdmiKeepAlive ? 'ATIVO' : 'DESLIGADO'}
                  </button>
                </div>

                {nativeDevices.length > 0 && (
                  <label className="audio-output-select-label">
                    <span>Saída de Áudio do Mac:</span>
                    <select
                      className="studio-input studio-select"
                      value={defaultNativeDevice ? String(defaultNativeDevice.id) : ''}
                      onChange={(e) => handleSelectNativeOutput(e.target.value)}
                    >
                      {nativeDevices.map((dev) => (
                        <option key={dev.uid} value={String(dev.id)}>
                          {dev.name} ({dev.transport.toUpperCase()} • {Math.round(dev.sampleRate / 1000)}kHz)
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <div className="audio-diag-strip">
                  <Activity size={13} />
                  <span>
                    Motor: <strong>{diagnostics.contextState}</strong>
                    {diagnostics.sampleRate > 0 ? ` • ${diagnostics.sampleRate} Hz` : ''}
                    {diagnostics.outputDeviceName ? ` • ${diagnostics.outputDeviceName}` : ''}
                  </span>
                </div>

                {audioTestStatus && (
                  <div className={`audio-test-badge ${audioTestStatus.ok ? 'is-ok' : 'is-err'}`}>
                    {audioTestStatus.label}
                  </div>
                )}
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

              {/* Controle Remoto pelo Celular (/remote) */}
              {remoteInfo && (
                <div className="tv-link-card remote-pair-card">
                  <div className="tv-link-head">
                    <Smartphone size={18} />
                    <div>
                      <strong>Controle Remoto pelo Celular</strong>
                      <small>
                        Escaneie o QR Code no mesmo Wi-Fi para controlar sorteio, BINGO e efeitos do palco.
                      </small>
                    </div>
                  </div>

                  <div className="remote-pair-body">
                    {remoteQrUrl && (
                      <img
                        src={remoteQrUrl}
                        alt="QR Code do Controle Remoto"
                        className="remote-pair-qr"
                      />
                    )}
                    <div className="remote-pair-meta">
                      <div className="remote-pin-badge-row">
                        <span>PIN de Acesso:</span>
                        <strong className="remote-pin-code">{remoteInfo.pin}</strong>
                        <button
                          type="button"
                          className="ghost-btn ghost-btn--sm"
                          disabled={rotatingPin}
                          onClick={handleRotatePin}
                        >
                          <RefreshCw size={13} />
                          <span>Novo PIN</span>
                        </button>
                      </div>

                      <div className="tv-url-row">
                        <code className="tv-url-code">{remotePairingUrl}</code>
                        <button
                          type="button"
                          className="ghost-btn ghost-btn--sm"
                          onClick={handleCopyRemoteUrl}
                        >
                          {copiedRemoteUrl ? <Check size={14} /> : <Copy size={14} />}
                          <span>{copiedRemoteUrl ? 'Copiado!' : 'Copiar'}</span>
                        </button>
                      </div>

                      <small className="remote-connected-hint">
                        Celulares conectados agora: <strong>{remoteInfo.connectedCount}</strong>
                      </small>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Padrões da Rodada (28 padrões + seleção múltipla + 5×5 personalizado) */}
          <section className="settings-section">
            <div className="pattern-section-head">
              <h3 className="settings-section-title">
                <Layers size={16} />
                <span>Padrões Ativos da Rodada ({normalizedPatterns.length})</span>
              </h3>
              <span className="pattern-selection-badge">
                {formatActivePatternsSummary(normalizedPatterns)}
              </span>
            </div>

            {drawnCount > 0 && (
              <p className="settings-pattern-warn">
                Atenção: já existem {drawnCount} pedra(s) sorteada(s). Alterar padrões agora vale imediatamente para a conferência desta rodada.
              </p>
            )}

            <div className="pattern-presets-bar">
              <button
                type="button"
                className={`pattern-preset-chip pattern-preset-chip--all ${isAllSelected ? 'is-active' : ''}`}
                onClick={() => onSetActivePatterns(BUILTIN_PATTERN_IDS)}
              >
                Todos os Padrões ({BUILTIN_PATTERN_IDS.length})
              </button>
              {PATTERN_PRESETS.filter((p) => p.id !== 'todos_padroes').map((preset) => {
                const isMatch =
                  preset.patterns.length === normalizedPatterns.length &&
                  preset.patterns.every((id) => normalizedPatterns.includes(id));
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`pattern-preset-chip ${isMatch ? 'is-active' : ''}`}
                    onClick={() => onSetActivePatterns(preset.patterns)}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="pattern-category-tabs" role="tablist" aria-label="Filtrar padrões">
              <button
                type="button"
                role="tab"
                aria-selected={patternCategory === 'all'}
                className={`pattern-cat-tab ${patternCategory === 'all' ? 'is-active' : ''}`}
                onClick={() => setPatternCategory('all')}
              >
                Todos ({BINGO_PATTERNS.length})
              </button>
              {PATTERN_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={patternCategory === cat.id}
                  className={`pattern-cat-tab ${patternCategory === cat.id ? 'is-active' : ''}`}
                  onClick={() => setPatternCategory(cat.id)}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="patterns-selector-grid">
              {filteredPatterns.map((pat) => {
                const selected = normalizedPatterns.includes(pat.id);
                return (
                  <button
                    key={pat.id}
                    type="button"
                    aria-pressed={selected}
                    className={`pattern-option-card ${selected ? 'is-selected' : ''}`}
                    onClick={() => onTogglePattern(pat.id)}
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
                    <span className={`pattern-tile-check ${selected ? 'is-checked' : ''}`} aria-hidden="true">
                      {selected && <Check size={11} strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}
            </div>

            {normalizedPatterns.includes('custom') && (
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
