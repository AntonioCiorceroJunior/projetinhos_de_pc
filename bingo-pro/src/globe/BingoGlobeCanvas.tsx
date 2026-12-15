import React, { Component, useEffect, useRef, useState } from 'react';
import { COLUMN_COLORS, numberToLetter, type BingoGlobeProps } from '../types';
import { BingoGlobeEngine } from './BingoGlobeEngine';

interface ErrorBoundaryProps {
  currentNumber: number | null;
  remainingCount: number;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class GlobeErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Erro ao inicializar motor 3D WebGL.',
    };
  }

  public render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <GlobeFallbackView
          currentNumber={this.props.currentNumber}
          remainingCount={this.props.remainingCount}
          message={this.state.message}
        />
      );
    }
    return this.props.children;
  }
}

function GlobeFallbackView({
  currentNumber,
  remainingCount,
  message,
}: {
  currentNumber: number | null;
  remainingCount: number;
  message?: string;
}) {
  const letter = currentNumber !== null ? numberToLetter(currentNumber) : null;
  const palette = letter ? COLUMN_COLORS[letter] : null;

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        minHeight: 190,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        borderRadius: 16,
        background:
          'radial-gradient(circle at 50% 42%, rgba(16, 74, 45, 0.72), rgba(5, 22, 13, 0.96))',
        border: '1px solid rgba(244, 201, 102, 0.25)',
        color: '#fefce8',
        padding: 20,
        textAlign: 'center',
      }}
    >
      {currentNumber !== null && letter && palette ? (
        <div
          style={{
            width: 112,
            height: 112,
            borderRadius: '50%',
            background: `radial-gradient(circle at 32% 28%, ${palette.light}, ${palette.primary} 62%, ${palette.dark})`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 14px 36px rgba(0,0,0,0.45)',
          }}
        >
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: '50%',
              background: '#ffffff',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1,
            }}
          >
            <span style={{ fontSize: 15, fontWeight: 900, color: palette.dark }}>{letter}</span>
            <span style={{ fontSize: 32, fontWeight: 900, color: '#0f172a' }}>
              {currentNumber}
            </span>
          </div>
        </div>
      ) : (
        <div
          style={{
            width: 96,
            height: 96,
            borderRadius: '50%',
            border: '3px dashed rgba(245, 185, 66, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
            fontWeight: 700,
            color: '#fbbf24',
          }}
        >
          {remainingCount} bolas
        </div>
      )}
      {message && (
        <div style={{ fontSize: 12, opacity: 0.72, maxWidth: 280 }}>{message}</div>
      )}
    </div>
  );
}

function BingoGlobeCanvasInner({
  remainingNumbers,
  currentNumber,
  theme,
  isDrawing,
  pendingNumber,
  spinDuration,
  onPhaseChange,
  onSpinIntensity,
  onRevealComplete,
  compact = false,
  paused = false,
}: BingoGlobeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BingoGlobeEngine | null>(null);
  const lastDrawKeyRef = useRef<string | null>(null);

  const [isReady, setIsReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  // Keep latest callbacks in refs so engine never remounts on parent re-renders
  const callbacksRef = useRef({
    onPhaseChange,
    onSpinIntensity,
    onRevealComplete,
  });
  callbacksRef.current = {
    onPhaseChange,
    onSpinIntensity,
    onRevealComplete,
  };

  // Mount / unmount Three.js + Rapier 3D engine (StrictMode-safe)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setIsReady(false);
    setInitError(null);
    lastDrawKeyRef.current = null;

    const engine = new BingoGlobeEngine({
      container,
      initialTheme: theme,
      initialRemaining: remainingNumbers,
      initialCurrent: currentNumber,
      compact,
      onPhaseChange: (phase) => callbacksRef.current.onPhaseChange?.(phase),
      onSpinIntensity: (intensity, impact) =>
        callbacksRef.current.onSpinIntensity?.(intensity, impact),
      onRevealComplete: (num) => callbacksRef.current.onRevealComplete?.(num),
      onReady: () => setIsReady(true),
      onError: (err) => setInitError(err.message || 'Falha ao iniciar WebGL / Física 3D'),
    });

    engineRef.current = engine;

    return () => {
      engine.dispose();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
    };
    // Intentionally mount engine once per canvas lifecycle; reactive updates flow via effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync callbacks into engine
  useEffect(() => {
    engineRef.current?.updateCallbacks({
      onPhaseChange: (phase) => callbacksRef.current.onPhaseChange?.(phase),
      onSpinIntensity: (intensity, impact) =>
        callbacksRef.current.onSpinIntensity?.(intensity, impact),
      onRevealComplete: (num) => callbacksRef.current.onRevealComplete?.(num),
    });
  }, [onPhaseChange, onSpinIntensity, onRevealComplete]);

  // Sync visual theme
  useEffect(() => {
    engineRef.current?.setTheme(theme);
  }, [theme]);

  // Sync compact framing mode
  useEffect(() => {
    engineRef.current?.setCompact(compact);
  }, [compact]);

  // Pause RAF & Rapier when covered by fullscreen overlays
  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  // Sync interior remaining balls
  useEffect(() => {
    engineRef.current?.setRemainingNumbers(remainingNumbers);
  }, [remainingNumbers]);

  // Sync idle current hero ball
  useEffect(() => {
    engineRef.current?.setCurrentNumber(currentNumber);
  }, [currentNumber]);

  // Trigger 3D physics draw sequence once per active draw request
  useEffect(() => {
    if (isDrawing && pendingNumber !== null) {
      const drawKey = `${pendingNumber}:${spinDuration}`;
      if (lastDrawKeyRef.current !== drawKey) {
        lastDrawKeyRef.current = drawKey;
        engineRef.current?.startDraw(pendingNumber, spinDuration);
      }
    } else if (!isDrawing) {
      lastDrawKeyRef.current = null;
    }
  }, [isDrawing, pendingNumber, spinDuration]);

  if (initError) {
    return (
      <GlobeFallbackView
        currentNumber={currentNumber}
        remainingCount={remainingNumbers.length}
        message={initError}
      />
    );
  }

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: compact ? 160 : 190,
        overflow: 'hidden',
        userSelect: 'none',
        touchAction: 'manipulation',
      }}
    >
      {/* WebGL Canvas Host */}
      <div
        ref={containerRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          opacity: isReady ? 1 : 0,
          transition: 'opacity 260ms ease-out',
        }}
      />

      {/* Lightweight Loading Shimmer while Rapier WASM initializes (~50-100ms) */}
      {!isReady && (
        <div
          aria-label="Carregando globo 3D"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            pointerEvents: 'none',
          }}
        >
          <div
            className="bingo-globe-pulse-ring"
            style={{
              width: compact ? 132 : 196,
              height: compact ? 132 : 196,
              borderRadius: '50%',
              background:
                'radial-gradient(circle at 35% 30%, rgba(251, 191, 36, 0.22), rgba(16, 74, 45, 0.14) 58%, rgba(5, 22, 13, 0.02) 100%)',
              border: '2px solid rgba(251, 191, 36, 0.28)',
              boxShadow: 'inset 0 0 32px rgba(251, 191, 36, 0.12)',
            }}
          />
        </div>
      )}
    </div>
  );
}

export function BingoGlobeCanvas(props: BingoGlobeProps) {
  return (
    <GlobeErrorBoundary
      currentNumber={props.currentNumber}
      remainingCount={props.remainingNumbers.length}
    >
      <BingoGlobeCanvasInner {...props} />
    </GlobeErrorBoundary>
  );
}
