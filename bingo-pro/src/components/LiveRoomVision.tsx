import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CameraOff,
  Eye,
  Hand,
  Loader2,
  Sparkles,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { audioEngine } from '../audio';
import { LiveVisionSnapshot } from '../types';

export interface LiveVisionGameContext {
  eventTitle: string;
  drawnCount: number;
  currentBall: string | null;
  patternName: string;
  prize: string;
}

interface LiveRoomVisionProps {
  enabled: boolean;
  pausedForScanner: boolean;
  speakEnabled: boolean;
  narratorEnabled: boolean;
  isDrawing: boolean;
  ollamaUrl: string;
  ollamaModel: string;
  gameContext: LiveVisionGameContext;
  lookNowTrigger: number;
  onRoomComment: (comment: string) => void;
  onToggleSpeak: (enabled: boolean) => void;
  onDisable: () => void;
}

const CAPTURE_W = 384;
const CAPTURE_H = 216;
const SAMPLE_STRIDE = 8;
const SPONTANEOUS_SPEAK_COOLDOWN_MS = 35_000;

export const LiveRoomVision: React.FC<LiveRoomVisionProps> = ({
  enabled,
  pausedForScanner,
  speakEnabled,
  narratorEnabled,
  isDrawing,
  ollamaUrl,
  ollamaModel,
  gameContext,
  lookNowTrigger,
  onRoomComment,
  onToggleSpeak,
  onDisable,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevLumaRef = useRef<Uint8Array | null>(null);
  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastSpontaneousSpokenAtRef = useRef(0);
  const lastCommentTextRef = useRef('');
  const oneShotHideTimerRef = useRef<number | null>(null);
  const lastProcessedTriggerRef = useRef(lookNowTrigger);

  // Fresh refs for callbacks inside intervals
  const speakEnabledRef = useRef(speakEnabled);
  speakEnabledRef.current = speakEnabled;

  const narratorEnabledRef = useRef(narratorEnabled);
  narratorEnabledRef.current = narratorEnabled;

  const isDrawingRef = useRef(isDrawing);
  isDrawingRef.current = isDrawing;

  const ollamaUrlRef = useRef(ollamaUrl);
  ollamaUrlRef.current = ollamaUrl;

  const ollamaModelRef = useRef(ollamaModel);
  ollamaModelRef.current = ollamaModel;

  const gameContextRef = useRef(gameContext);
  gameContextRef.current = gameContext;

  const onRoomCommentRef = useRef(onRoomComment);
  onRoomCommentRef.current = onRoomComment;

  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'ready' | 'error'>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<LiveVisionSnapshot | null>(null);
  const [latestComment, setLatestComment] = useState<string>('');
  const [analyzingOllama, setAnalyzingOllama] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [oneShotVisible, setOneShotVisible] = useState(false);

  const stopStream = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    inFlightRef.current = false;
    prevLumaRef.current = null;

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraState('idle');
  }, []);

  const ensureCanvas = () => {
    if (!canvasRef.current) {
      const c = document.createElement('canvas');
      c.width = CAPTURE_W;
      c.height = CAPTURE_H;
      canvasRef.current = c;
    }
    return canvasRef.current;
  };

  const captureFrameAndMotion = useCallback((video: HTMLVideoElement): { imageBase64: string; motionScore: number } | null => {
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }
    const canvas = ensureCanvas();
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(video, 0, 0, CAPTURE_W, CAPTURE_H);
    const imgData = ctx.getImageData(0, 0, CAPTURE_W, CAPTURE_H).data;

    const totalPixels = CAPTURE_W * CAPTURE_H;
    const sampleCount = Math.ceil(totalPixels / SAMPLE_STRIDE);
    const currLuma = new Uint8Array(sampleCount);

    let diffSum = 0;
    let compared = 0;
    const prev = prevLumaRef.current;

    for (let px = 0, s = 0; px < totalPixels; px += SAMPLE_STRIDE, s += 1) {
      const i = px * 4;
      // Fast integer luma approximation
      const luma = (imgData[i] * 77 + imgData[i + 1] * 150 + imgData[i + 2] * 29) >> 8;
      currLuma[s] = luma;
      if (prev && prev.length === sampleCount) {
        diffSum += Math.abs(luma - prev[s]);
        compared += 1;
      }
    }

    prevLumaRef.current = currLuma;
    const avgDiff = compared > 0 ? diffSum / compared : 0;
    const motionScore = Math.min(1, Math.round((avgDiff / 36) * 1000) / 1000);
    const imageBase64 = canvas.toDataURL('image/jpeg', 0.72);

    return { imageBase64, motionScore };
  }, []);

  const handleVisionResponse = useCallback((data: LiveVisionSnapshot, wasForced: boolean) => {
    setSnapshot(data);

    const comment = typeof data.ollamaComment === 'string' ? data.ollamaComment.trim() : '';
    if (!comment) return;

    const cleaned = comment.replace(/^["'“”]+|["'“”]+$/g, '').slice(0, 96);
    if (!cleaned) return;

    const isSameAsLast = cleaned === lastCommentTextRef.current;
    lastCommentTextRef.current = cleaned;
    setLatestComment(cleaned);
    onRoomCommentRef.current(cleaned);

    // Speech discipline: NEVER speak while ball is drawing or narrator is already speaking
    if (isDrawingRef.current || audioEngine.isSpeaking()) {
      return;
    }

    if (wasForced) {
      // Explicit user request ("Olhar agora" / "Locutor, olhar salão")
      if (narratorEnabledRef.current) {
        audioEngine.speakText(cleaned).catch(() => {});
      }
      return;
    }

    // Automatic spontaneous comment: ONLY speak if live_vision_speak is ON + 35s cooldown
    if (speakEnabledRef.current && narratorEnabledRef.current && !isSameAsLast) {
      const now = Date.now();
      if (now - lastSpontaneousSpokenAtRef.current >= SPONTANEOUS_SPEAK_COOLDOWN_MS) {
        lastSpontaneousSpokenAtRef.current = now;
        audioEngine.speakText(cleaned).catch(() => {});
      }
    }
  }, []);

  const sendFrameToVision = useCallback(
    async (imageBase64: string, motionScore: number, forceOllama: boolean) => {
      if (inFlightRef.current && !forceOllama) return;

      if (forceOllama && abortRef.current) {
        abortRef.current.abort();
      }

      const controller = new AbortController();
      abortRef.current = controller;
      inFlightRef.current = true;
      if (forceOllama) setAnalyzingOllama(true);

      try {
        const res = await fetch('/api/vision/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            imageBase64,
            motionScore,
            forceOllama,
            ollamaEnabled: true,
            ollamaUrl: ollamaUrlRef.current,
            ollamaModel: ollamaModelRef.current,
            gameContext: gameContextRef.current,
          }),
        });

        const data = (await res.json().catch(() => null)) as LiveVisionSnapshot | null;
        if (res.ok && data && data.ok) {
          handleVisionResponse(data, forceOllama);
        } else if (forceOllama && data?.error) {
          setCameraError(data.error);
        }
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError' && forceOllama) {
          setCameraError('Falha ao analisar o salão.');
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          inFlightRef.current = false;
          if (forceOllama) setAnalyzingOllama(false);
        }
      }
    },
    [handleVisionResponse]
  );

  // Continuous 1-second loop when enabled && !pausedForScanner
  useEffect(() => {
    if (!enabled || pausedForScanner) {
      stopStream();
      return;
    }

    let cancelled = false;
    let intervalId: number | null = null;
    setCameraError(null);
    setCameraState('starting');

    (async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCameraState('error');
          setCameraError('Câmera indisponível.');
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 640 },
            height: { ideal: 360 },
          },
          audio: false,
        });

        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        if (cancelled) {
          stopStream();
          return;
        }

        setCameraState('ready');

        // 1-second Layer-1 capture loop
        intervalId = window.setInterval(() => {
          if (cancelled || !videoRef.current || inFlightRef.current) return;
          const captured = captureFrameAndMotion(videoRef.current);
          if (!captured) return;
          void sendFrameToVision(captured.imageBase64, captured.motionScore, false);
        }, 1000);
      } catch {
        if (!cancelled) {
          setCameraState('error');
          setCameraError('Sem permissão de câmera.');
        }
      }
    })();

    return () => {
      cancelled = true;
      if (intervalId !== null) window.clearInterval(intervalId);
      stopStream();
    };
  }, [enabled, pausedForScanner, stopStream, captureFrameAndMotion, sendFrameToVision]);

  // Explicit "Olhar agora" action (works both when continuous mode is ON or as a clean one-shot when OFF)
  const triggerLookNow = useCallback(async () => {
    if (pausedForScanner) return;
    setCameraError(null);

    // Case 1: Live stream is already running
    if (enabled && streamRef.current && videoRef.current && videoRef.current.readyState >= 2) {
      const captured = captureFrameAndMotion(videoRef.current);
      if (captured) {
        await sendFrameToVision(captured.imageBase64, Math.max(0.3, captured.motionScore), true);
      }
      return;
    }

    // Case 2: One-shot look (open camera briefly, snap 1 frame, release immediately)
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setOneShotVisible(true);
      setCameraError('Câmera indisponível.');
      return;
    }

    setOneShotVisible(true);
    setAnalyzingOllama(true);

    let tempStream: MediaStream | null = null;
    try {
      tempStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 360 } },
        audio: false,
      });

      const tempVideo = document.createElement('video');
      tempVideo.muted = true;
      tempVideo.playsInline = true;
      tempVideo.srcObject = tempStream;
      await tempVideo.play().catch(() => {});

      // Wait briefly for first decoded frame
      await new Promise<void>((resolve) => {
        if (tempVideo.readyState >= 2 && tempVideo.videoWidth > 0) {
          window.setTimeout(resolve, 180);
          return;
        }
        const onReady = () => {
          tempVideo.removeEventListener('loadeddata', onReady);
          window.setTimeout(resolve, 180);
        };
        tempVideo.addEventListener('loadeddata', onReady);
        window.setTimeout(resolve, 1200);
      });

      const captured = captureFrameAndMotion(tempVideo);
      tempVideo.srcObject = null;

      // Release camera tracks immediately BEFORE waiting on Ollama HTTP response
      for (const t of tempStream.getTracks()) {
        try {
          t.stop();
        } catch {
          // ignore
        }
      }
      tempStream = null;

      if (captured) {
        await sendFrameToVision(captured.imageBase64, 0.5, true);
      } else {
        setCameraError('Não foi possível capturar imagem.');
        setAnalyzingOllama(false);
      }
    } catch {
      if (tempStream) {
        for (const t of tempStream.getTracks()) {
          try {
            t.stop();
          } catch {
            // ignore
          }
        }
      }
      setCameraError('Sem permissão de câmera.');
      setAnalyzingOllama(false);
    } finally {
      if (oneShotHideTimerRef.current !== null) {
        window.clearTimeout(oneShotHideTimerRef.current);
      }
      oneShotHideTimerRef.current = window.setTimeout(() => {
        setOneShotVisible(false);
        oneShotHideTimerRef.current = null;
      }, 14_000);
    }
  }, [enabled, pausedForScanner, captureFrameAndMotion, sendFrameToVision]);

  // Triggered by voice command `"Locutor, olhar salão"`
  useEffect(() => {
    if (lookNowTrigger > lastProcessedTriggerRef.current) {
      lastProcessedTriggerRef.current = lookNowTrigger;
      void triggerLookNow();
    }
  }, [lookNowTrigger, triggerLookNow]);

  // Clean up one-shot hide timer on unmount
  useEffect(() => {
    return () => {
      if (oneShotHideTimerRef.current !== null) {
        window.clearTimeout(oneShotHideTimerRef.current);
      }
    };
  }, []);

  if (!enabled && !oneShotVisible) {
    return null;
  }

  const facesCount = snapshot?.facesCount ?? 0;
  const raisedHandsCount = snapshot?.raisedHandsCount ?? 0;
  const peopleLabel = `${facesCount} ${facesCount === 1 ? 'pessoa' : 'pessoas'}`;

  return (
    <div className="live-vision-hud" role="region" aria-label="Câmera Viva do Salão">
      {/* Hidden or collapsible live video element */}
      {enabled && !pausedForScanner && (
        <div className={`live-vision-preview-wrap ${showPreview ? 'is-expanded' : 'is-hidden'}`}>
          <video
            ref={videoRef}
            className="live-vision-video"
            playsInline
            muted
            autoPlay
          />
          {showPreview && (
            <span className="live-vision-preview-tag">AO VIVO • 1s</span>
          )}
        </div>
      )}

      {/* Main Compact Floating Pill */}
      <div className={`live-vision-pill ${raisedHandsCount > 0 ? 'has-raised-hand' : ''}`}>
        <div className="live-vision-row">
          <span className={`live-vision-eye ${cameraState === 'ready' ? 'is-active' : ''}`}>
            {cameraState === 'error' ? <CameraOff size={14} /> : <Eye size={14} />}
          </span>

          <div className="live-vision-metrics">
            {pausedForScanner ? (
              <span className="live-vision-status-text">Câmera pausada (lendo cartela)</span>
            ) : cameraState === 'error' || cameraError ? (
              <span className="live-vision-status-text is-err">{cameraError || 'Erro na câmera'}</span>
            ) : !enabled && analyzingOllama ? (
              <span className="live-vision-status-text">Olhando o salão...</span>
            ) : cameraState === 'starting' ? (
              <span className="live-vision-status-text">Iniciando câmera...</span>
            ) : (
              <span className="live-vision-status-text">
                <strong>{peopleLabel}</strong>
                {enabled ? ' • 1s' : ' • foto'}
              </span>
            )}
          </div>

          {raisedHandsCount > 0 && !pausedForScanner && (
            <span className="live-vision-hand-badge">
              <Hand size={12} />
              <span>Mão levantada!</span>
            </span>
          )}

          <div className="live-vision-controls">
            <button
              type="button"
              className="live-vision-btn live-vision-btn--look"
              disabled={analyzingOllama || pausedForScanner}
              onClick={() => void triggerLookNow()}
              title="Analisar o salão agora com Ollama"
            >
              {analyzingOllama ? <Loader2 size={12} className="spin-anim" /> : <Sparkles size={12} />}
              <span>Olhar agora</span>
            </button>

            <button
              type="button"
              className={`live-vision-btn ${speakEnabled ? 'is-speak-on' : ''}`}
              onClick={() => onToggleSpeak(!speakEnabled)}
              title={
                speakEnabled
                  ? 'Voz automática ligada (mín. 35s) — clique para silenciar'
                  : 'Ativar fala espontânea via Piper (mín. 35s)'
              }
              aria-pressed={speakEnabled}
            >
              {speakEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
              <span>Falar</span>
            </button>

            {enabled && !pausedForScanner && (
              <button
                type="button"
                className={`live-vision-icon-btn ${showPreview ? 'is-on' : ''}`}
                onClick={() => setShowPreview((v) => !v)}
                title={showPreview ? 'Ocultar miniatura' : 'Mostrar miniatura da câmera'}
              >
                {showPreview ? <Video size={13} /> : <VideoOff size={13} />}
              </button>
            )}

            <button
              type="button"
              className="live-vision-icon-btn"
              onClick={() => {
                setOneShotVisible(false);
                if (enabled) onDisable();
              }}
              title="Desligar Câmera Viva"
              aria-label="Desligar Câmera Viva"
            >
              <X size={13} />
            </button>
          </div>
        </div>

        {latestComment && (
          <div className="live-vision-comment" title={latestComment}>
            “{latestComment}”
          </div>
        )}
      </div>
    </div>
  );
};
