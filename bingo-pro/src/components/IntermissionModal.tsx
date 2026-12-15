import React, { useEffect, useState } from 'react';
import { Coffee, Eye, EyeOff, QrCode, Timer, X } from 'lucide-react';
import { IntermissionState } from '../types';

interface IntermissionModalProps {
  open: boolean;
  intermission: IntermissionState;
  onUpdate: (patch: Partial<IntermissionState>) => void;
  onClose: () => void;
}

const PRESETS: Array<{ label: string; title: string; message: string; minutes: number }> = [
  {
    label: 'Intervalo 10 min',
    title: 'Intervalo de 10 Minutos',
    message: 'Aproveite para pegar uma bebida e conferir suas cartelas. Voltamos já!',
    minutes: 10,
  },
  {
    label: 'Bar / Lanchonete',
    title: 'Pausa Rápida • Bar & Lanchonete',
    message: 'Salgados, bebidas e novas cartelas disponíveis no balcão!',
    minutes: 5,
  },
  {
    label: 'Próx. Rodada Especial',
    title: 'Preparando Próxima Rodada!',
    message: 'Garanta já a sua cartela — o próximo prêmio vem aí!',
    minutes: 0,
  },
];

const TIMER_OPTIONS = [0, 5, 10, 15];

export const IntermissionModal: React.FC<IntermissionModalProps> = ({
  open,
  intermission,
  onUpdate,
  onClose,
}) => {
  const [title, setTitle] = useState(intermission.title);
  const [message, setMessage] = useState(intermission.message);
  const [pixKey, setPixKey] = useState(intermission.pixKey ?? '');
  const [minutes, setMinutes] = useState<number>(10);

  useEffect(() => {
    if (!open) return;
    setTitle(intermission.title);
    setMessage(intermission.message);
    setPixKey(intermission.pixKey ?? '');
  }, [open, intermission.title, intermission.message, intermission.pixKey]);

  if (!open) return null;

  const applyAndShow = (active: boolean) => {
    const endsAt = active && minutes > 0 ? Date.now() + minutes * 60_000 : null;
    onUpdate({
      active,
      title: title.trim() || 'Intervalo do Evento',
      message: message.trim() || 'Voltamos em instantes!',
      pixKey: pixKey.trim(),
      endsAt,
    });
    if (!active) {
      onClose();
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Tela de Intervalo e Avisos na TV"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-shell modal-shell--intermission">
        <header className="modal-header">
          <div className="modal-title-group">
            <Coffee size={22} className="modal-title-icon" />
            <div>
              <h2>Tela de Intervalo & Avisos na TV</h2>
              <span>Exiba comunicados, cronômetro regressivo e QR Code PIX no telão sem perder a rodada</span>
            </div>
          </div>
          <button type="button" className="icon-chip" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </header>

        <div className="modal-body intermission-modal-body">
          <div className="intermission-presets-row">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="pattern-preset-chip"
                onClick={() => {
                  setTitle(p.title);
                  setMessage(p.message);
                  setMinutes(p.minutes);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>

          <label className="studio-field">
            <span>Título na TV</span>
            <input
              type="text"
              className="studio-input"
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Intervalo de 10 Minutos"
            />
          </label>

          <label className="studio-field">
            <span>Mensagem / Aviso ao Público</span>
            <textarea
              className="studio-input studio-textarea"
              rows={3}
              maxLength={220}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Ex.: Aproveite para tomar um café e garantir novas cartelas!"
            />
          </label>

          <div className="intermission-two-col">
            <div className="studio-field">
              <span>
                <Timer size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Cronômetro na TV
              </span>
              <div className="intermission-timer-chips">
                {TIMER_OPTIONS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`pattern-preset-chip ${minutes === m ? 'is-active' : ''}`}
                    onClick={() => setMinutes(m)}
                  >
                    {m === 0 ? 'Sem timer' : `${m} min`}
                  </button>
                ))}
              </div>
            </div>

            <label className="studio-field">
              <span>
                <QrCode size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Chave PIX ou Copia-e-Cola (opcional)
              </span>
              <input
                type="text"
                className="studio-input"
                maxLength={180}
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                placeholder="CPF, celular, e-mail ou chave aleatória"
              />
            </label>
          </div>

          <div className="intermission-actions-row">
            {intermission.active ? (
              <>
                <button
                  type="button"
                  className="primary-gold-btn"
                  onClick={() => applyAndShow(true)}
                >
                  <Eye size={16} />
                  <span>Atualizar na TV</span>
                </button>
                <button
                  type="button"
                  className="sec-btn sec-btn--danger"
                  onClick={() => applyAndShow(false)}
                >
                  <EyeOff size={16} />
                  <span>Encerrar Intervalo</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                className="primary-gold-btn"
                onClick={() => applyAndShow(true)}
              >
                <Eye size={16} />
                <span>Exibir Intervalo na TV</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
