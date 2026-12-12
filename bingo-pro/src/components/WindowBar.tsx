import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Minus, Square, X } from 'lucide-react';
import { audioEngine } from '../audio';

interface NativeBridge {
  postMessage(payload: Record<string, unknown>): void;
}

declare global {
  interface Window {
    webkit?: {
      messageHandlers?: {
        bingoNative?: NativeBridge;
      };
    };
  }
}

interface WindowBarProps {
  activeViewLabel: string;
  isFullscreen: boolean;
  isTV?: boolean;
  onToggleFullscreen: () => void;
}

function getNativeBridge(): NativeBridge | null {
  if (typeof window === 'undefined') return null;
  return window.webkit?.messageHandlers?.bingoNative ?? null;
}

async function callWindowApi(action: 'minimize' | 'maximize' | 'close', isTV: boolean): Promise<boolean> {
  try {
    const res = await fetch(`/api/window/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isTV }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { handled?: boolean };
    return Boolean(data.handled);
  } catch {
    return false;
  }
}

export const WindowBar: React.FC<WindowBarProps> = ({
  activeViewLabel,
  isFullscreen,
  isTV = false,
  onToggleFullscreen,
}) => {
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [isMaximizedFallback, setIsMaximizedFallback] = useState(false);

  useEffect(() => {
    const onNativeFs = (e: Event) => {
      const custom = e as CustomEvent<{ isFullscreen?: boolean }>;
      setNativeFullscreen(Boolean(custom.detail?.isFullscreen));
    };
    window.addEventListener('bingo-native-fullscreen', onNativeFs);
    return () => window.removeEventListener('bingo-native-fullscreen', onNativeFs);
  }, []);

  const handleMinimize = useCallback(async () => {
    audioEngine.playClick();
    const native = getNativeBridge();
    if (native) {
      native.postMessage({ action: 'minimize' });
      return;
    }
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore
      }
    }
    await callWindowApi('minimize', isTV);
  }, [isTV]);

  const handleExpand = useCallback(async () => {
    audioEngine.playClick();
    const native = getNativeBridge();
    if (native) {
      native.postMessage({ action: 'toggleExpand' });
      return;
    }
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        return;
      }
    } catch {
      // Fallback to native window zoom via macOS AppleScript
    }
    const handled = await callWindowApi('maximize', isTV);
    if (handled) {
      setIsMaximizedFallback((prev) => !prev);
    } else {
      onToggleFullscreen();
    }
  }, [isTV, onToggleFullscreen]);

  const handleClose = useCallback(async () => {
    audioEngine.stopSpeech();
    audioEngine.setCageSpinIntensity(0);
    const native = getNativeBridge();
    if (native) {
      native.postMessage({ action: 'close' });
      return;
    }
    const handled = await callWindowApi('close', isTV);
    if (!handled) {
      try {
        window.close();
      } catch {
        // Ignore browser restriction
      }
    }
  }, [isTV]);

  const handleBarMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    // Allow dragging the native macOS window from the empty titlebar area
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const native = getNativeBridge();
    if (native) {
      native.postMessage({ action: 'drag' });
    }
  }, []);

  const handleBarDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('button')) return;
      void handleExpand();
    },
    [handleExpand]
  );

  const expanded = isFullscreen || nativeFullscreen || isMaximizedFallback;

  return (
    <div
      className="winbar"
      role="banner"
      aria-label="Controles da Janela"
      onMouseDown={handleBarMouseDown}
      onDoubleClick={handleBarDoubleClick}
    >
      <div className="winbar-left">
        <span className="winbar-dot" aria-hidden="true" />
        <span className="winbar-brand">BINGO PRO 3D</span>
        <span className="winbar-sep" aria-hidden="true">•</span>
        <span className="winbar-view">{activeViewLabel}</span>
      </div>

      <div className="winbar-controls">
        <button
          type="button"
          className="winbar-btn winbar-btn--min"
          onClick={handleMinimize}
          title="Minimizar janela"
          aria-label="Minimizar janela"
        >
          <Minus size={14} strokeWidth={2.4} />
        </button>

        <button
          type="button"
          className="winbar-btn winbar-btn--max"
          onClick={handleExpand}
          title={expanded ? 'Restaurar janela' : 'Expandir / Tela Cheia'}
          aria-label={expanded ? 'Restaurar janela' : 'Expandir janela'}
        >
          {expanded ? <Copy size={12} strokeWidth={2.2} /> : <Square size={12} strokeWidth={2.2} />}
        </button>

        <button
          type="button"
          className="winbar-btn winbar-btn--close"
          onClick={handleClose}
          title={isTV ? 'Fechar Tela TV' : 'Sair do Bingo Pro'}
          aria-label={isTV ? 'Fechar Tela TV' : 'Sair do Bingo Pro'}
        >
          <X size={14} strokeWidth={2.4} />
        </button>
      </div>
    </div>
  );
};
