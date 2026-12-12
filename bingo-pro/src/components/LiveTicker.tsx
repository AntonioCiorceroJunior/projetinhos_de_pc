import React, { useEffect, useMemo, useState } from 'react';
import { Radio, Sparkles } from 'lucide-react';
import { buildLiveTickerItems } from '../ai';
import { BingoPersistedState } from '../types';

interface LiveTickerProps {
  state: BingoPersistedState;
  patternName: string;
  priorityMessage?: string;
  tvMode?: boolean;
}

export const LiveTicker: React.FC<LiveTickerProps> = ({
  state,
  patternName,
  priorityMessage,
  tvMode = false,
}) => {
  const items = useMemo(() => {
    const base = buildLiveTickerItems(state, patternName);
    const cleaned = base.map((s) => s.trim()).filter(Boolean);
    if (priorityMessage && priorityMessage.trim() && !cleaned.includes(priorityMessage.trim())) {
      return [priorityMessage.trim(), ...cleaned];
    }
    return cleaned.length > 0 ? cleaned : ['Acompanhe o sorteio ao vivo!'];
  }, [state, patternName, priorityMessage]);

  const [index, setIndex] = useState(0);

  // Jump to first item when a new ball is drawn or priority message changes
  useEffect(() => {
    setIndex(0);
  }, [state.current, state.drawn.length, priorityMessage]);

  useEffect(() => {
    if (items.length <= 1) return;
    const intervalMs = tvMode ? 6500 : 5800;
    const id = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % items.length);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [items.length, tvMode]);

  const safeIdx = index % items.length;
  const activeText = items[safeIdx] ?? items[0];

  return (
    <div
      className={`live-ticker ${tvMode ? 'live-ticker--tv' : ''}`}
      role="status"
      aria-live="off"
      onClick={!tvMode && items.length > 1 ? () => setIndex((prev) => (prev + 1) % items.length) : undefined}
      title={!tvMode ? 'Clique para avançar o comentário' : undefined}
    >
      <div className="live-ticker-badges">
        <span className="ticker-live-pill">
          <span className="ticker-live-dot" aria-hidden="true" />
          <Radio size={tvMode ? 14 : 12} />
          <span>AO VIVO</span>
        </span>
        <span className="ticker-ai-pill">
          <Sparkles size={tvMode ? 12 : 10} />
          <span>IA OFFLINE</span>
        </span>
      </div>

      <span className="live-ticker-divider" aria-hidden="true" />

      <div className="live-ticker-viewport">
        <span key={`${safeIdx}-${activeText}`} className="live-ticker-text">
          {activeText}
        </span>
      </div>

      {items.length > 1 && (
        <div className="live-ticker-dots" aria-hidden="true">
          {items.slice(0, 6).map((_, i) => (
            <span
              key={i}
              className={`live-ticker-dot ${i === safeIdx % Math.min(items.length, 6) ? 'is-active' : ''}`}
            />
          ))}
        </div>
      )}
    </div>
  );
};
