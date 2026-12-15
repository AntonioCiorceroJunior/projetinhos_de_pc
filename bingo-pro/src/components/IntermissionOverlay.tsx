import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Coffee, QrCode, Sparkles, Timer } from 'lucide-react';
import { IntermissionState, SponsorItem } from '../types';
import { buildSimplePixPayload } from '../utils/stageState';
import { BrandBallIcon } from './HeaderBar';

interface IntermissionOverlayProps {
  intermission: IntermissionState;
  eventTitle: string;
  eventLogo?: string;
  sponsors: SponsorItem[];
}

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const IntermissionOverlay: React.FC<IntermissionOverlayProps> = ({
  intermission,
  eventTitle,
  eventLogo,
  sponsors,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pixQrDataUrl, setPixQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (!intermission.active || !intermission.endsAt) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(id);
  }, [intermission.active, intermission.endsAt]);

  useEffect(() => {
    let cancelled = false;
    const rawKey = intermission.pixKey?.trim() ?? '';
    if (!intermission.active || !rawKey) {
      setPixQrDataUrl('');
      return;
    }

    const payload = buildSimplePixPayload(rawKey, eventTitle || 'BINGO PRO');
    if (!payload) {
      setPixQrDataUrl('');
      return;
    }

    QRCode.toDataURL(payload, {
      width: 240,
      margin: 2,
      color: { dark: '#0b1410', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setPixQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPixQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [intermission.active, intermission.pixKey, eventTitle]);

  if (!intermission.active) return null;

  const remainingMs = intermission.endsAt ? intermission.endsAt - nowMs : null;
  const hasTimer = remainingMs !== null && Number.isFinite(remainingMs);

  return (
    <div className="intermission-overlay" role="status" aria-live="polite" aria-label="Intervalo do Evento">
      <div className="intermission-card">
        <div className="intermission-brand-row">
          <div className="intermission-logo-box">
            {eventLogo ? (
              <img src={eventLogo} alt={eventTitle || 'Logo do evento'} className="intermission-logo-img" />
            ) : (
              <BrandBallIcon size={44} />
            )}
          </div>
          <div className="intermission-brand-meta">
            <span className="intermission-pill">
              <Coffee size={14} />
              <span>INTERVALO OFICIAL</span>
            </span>
            <p className="intermission-event-name">{eventTitle || 'BINGO PRO'}</p>
          </div>
        </div>

        <div className="intermission-body">
          <div className="intermission-main-copy">
            <h2 className="intermission-title">{intermission.title}</h2>
            <p className="intermission-message">{intermission.message}</p>

            {hasTimer && (
              <div className={`intermission-countdown ${remainingMs! <= 0 ? 'is-ready' : ''}`}>
                <Timer size={24} />
                <div>
                  <small>{remainingMs! > 0 ? 'Retorno previsto em' : 'Voltamos já!'}</small>
                  <strong>{remainingMs! > 0 ? formatRemaining(remainingMs!) : '00:00'}</strong>
                </div>
              </div>
            )}
          </div>

          {pixQrDataUrl && (
            <div className="intermission-pix-card">
              <div className="intermission-pix-head">
                <QrCode size={16} />
                <span>PIX / Apoio</span>
              </div>
              <img src={pixQrDataUrl} alt="QR Code PIX" className="intermission-pix-qr" />
              <code className="intermission-pix-key">{intermission.pixKey}</code>
            </div>
          )}
        </div>

        {sponsors.length > 0 && (
          <div className="intermission-sponsors-bar">
            <span className="intermission-sponsors-label">
              <Sparkles size={13} />
              <span>Apoio & Patrocínio</span>
            </span>
            <div className="intermission-sponsors-list">
              {sponsors.map((sp) => (
                <div key={sp.id} className="intermission-sponsor-chip">
                  {sp.logoDataUrl && (
                    <img src={sp.logoDataUrl} alt={sp.name} className="intermission-sponsor-logo" />
                  )}
                  <div>
                    <strong>{sp.name}</strong>
                    {sp.tagline && <small>{sp.tagline}</small>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
