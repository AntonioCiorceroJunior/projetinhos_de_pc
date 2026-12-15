import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { LiveVisionSnapshot } from '../src/types.ts';
import { ensureManagedOllamaRunning, generateVisionComment } from './ollamaClient.ts';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOM_VISION_BINARY_PATH = path.join(__dirname, 'bin', 'room-vision');
const ROOM_VISION_TIMEOUT_MS = 3000;
const MAX_FRAME_BYTES = 8 * 1024 * 1024;

// Strict anti-chatter thresholds & cooldowns for automatic Layer-2 Ollama comments
const MOTION_BURST_THRESHOLD = 0.24;
const FACES_DELTA_THRESHOLD = 3;
const GLOBAL_AUTO_COOLDOWN_MS = 25_000;
const TRIGGER_COOLDOWNS_MS = {
  raised_hand: 15_000,
  crowd_energy: 30_000,
  new_faces: 35_000,
} as const;

export interface AnalyzeRoomFrameParams {
  imageBase64: string;
  motionScore?: number;
  forceOllama?: boolean;
  ollamaEnabled?: boolean;
  ollamaUrl?: string;
  ollamaModel?: string;
  gameContext?: {
    drawnCount?: number;
    lastBall?: string;
    eventTitle?: string;
    prize?: string;
  };
}

interface RoomVisionBinaryOutput {
  ok: boolean;
  facesCount?: number;
  raisedHandsCount?: number;
  visionMs?: number;
  error?: string;
}

// In-memory state across 1s ticks
let prevFacesCount: number | null = null;
let lastAutoOllamaCallAt = 0;
let ollamaInFlight = false;
const lastTriggerCallAt: Record<'raised_hand' | 'crowd_energy' | 'new_faces', number> = {
  raised_hand: 0,
  crowd_energy: 0,
  new_faces: 0,
};

function detectImageExt(buffer: Buffer, mimeSubtype?: string): string {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  const normalized = (mimeSubtype ?? '').toLowerCase();
  if (normalized === 'png') return 'png';
  if (normalized === 'webp') return 'webp';
  return 'jpg';
}

function buildVisionPrompt(
  facesCount: number,
  raisedHandsCount: number,
  eventTag: LiveVisionSnapshot['eventTag'],
  gameContext?: AnalyzeRoomFrameParams['gameContext'],
): string {
  const lines: string[] = [
    'Você é o locutor animado de um bingo presencial. Olhe a foto do salão e faça UM comentário bem curto (6 a 11 palavras, sem emojis, sem aspas) sobre o clima/pessoas que está vendo agora.',
  ];

  const hints: string[] = [];
  if (raisedHandsCount > 0) {
    hints.push(`${raisedHandsCount} pessoa(s) de mão levantada`);
  } else if (eventTag === 'crowd_energy') {
    hints.push('muita agitação no salão');
  } else if (eventTag === 'new_faces') {
    hints.push(`chegou mais gente (${facesCount} pessoas no salão)`);
  } else if (facesCount > 0) {
    hints.push(`${facesCount} pessoa(s) no salão`);
  }

  if (gameContext?.eventTitle) {
    hints.push(`evento: ${gameContext.eventTitle.slice(0, 48)}`);
  }
  if (gameContext?.prize) {
    hints.push(`prêmio: ${gameContext.prize.slice(0, 48)}`);
  }
  if (gameContext?.lastBall) {
    hints.push(`última bola: ${gameContext.lastBall.slice(0, 12)}`);
  }
  if (typeof gameContext?.drawnCount === 'number' && Number.isFinite(gameContext.drawnCount)) {
    hints.push(`${gameContext.drawnCount} bolas sorteadas`);
  }

  if (hints.length > 0) {
    lines.push(`Contexto: ${hints.join('; ')}.`);
  }

  return lines.join(' ');
}

export async function analyzeRoomFrame(params: AnalyzeRoomFrameParams): Promise<LiveVisionSnapshot> {
  const startTime = performance.now();
  const elapsed = () => Math.max(0, Math.round(performance.now() - startTime));

  const motionScore =
    typeof params.motionScore === 'number' && Number.isFinite(params.motionScore)
      ? Math.max(0, Math.min(1, params.motionScore))
      : 0;

  if (typeof params.imageBase64 !== 'string' || params.imageBase64.trim().length === 0) {
    return {
      ok: false,
      facesCount: 0,
      raisedHandsCount: 0,
      motionScore,
      eventTag: 'none',
      elapsedMs: elapsed(),
      visionMs: 0,
      error: 'Missing imageBase64',
    };
  }

  // Strip optional data URI prefix
  const dataUrlMatch = /^data:image\/([a-zA-Z0-9.+-]+);base64,/.exec(params.imageBase64);
  const mimeSubtype = dataUrlMatch?.[1];
  const rawBase64 = (dataUrlMatch ? params.imageBase64.slice(dataUrlMatch[0].length) : params.imageBase64).replace(
    /\s+/g,
    '',
  );

  let imageBuffer: Buffer;
  try {
    imageBuffer = Buffer.from(rawBase64, 'base64');
  } catch {
    return {
      ok: false,
      facesCount: 0,
      raisedHandsCount: 0,
      motionScore,
      eventTag: 'none',
      elapsedMs: elapsed(),
      visionMs: 0,
      error: 'Invalid base64 image payload',
    };
  }

  if (imageBuffer.length === 0 || imageBuffer.length > MAX_FRAME_BYTES) {
    return {
      ok: false,
      facesCount: 0,
      raisedHandsCount: 0,
      motionScore,
      eventTag: 'none',
      elapsedMs: elapsed(),
      visionMs: 0,
      error:
        imageBuffer.length === 0
          ? 'Empty image buffer'
          : `Image exceeds ${Math.round(MAX_FRAME_BYTES / (1024 * 1024))}MB limit`,
    };
  }

  const ext = detectImageExt(imageBuffer, mimeSubtype);
  const tmpPath = path.join(os.tmpdir(), `bingo-room-${crypto.randomUUID()}.${ext}`);

  let facesCount = 0;
  let raisedHandsCount = 0;
  let visionMs = 0;

  // Step 1: Layer 1 — ultra-fast offline Apple Vision Neural Engine (~20-50ms)
  try {
    await fs.writeFile(tmpPath, imageBuffer, { mode: 0o600 });

    const { stdout } = await execFileAsync(ROOM_VISION_BINARY_PATH, [tmpPath], {
      timeout: ROOM_VISION_TIMEOUT_MS,
      maxBuffer: 1024 * 1024,
    });

    const parsed = JSON.parse(stdout.trim()) as RoomVisionBinaryOutput;
    if (!parsed || parsed.ok !== true) {
      return {
        ok: false,
        facesCount: 0,
        raisedHandsCount: 0,
        motionScore,
        eventTag: 'none',
        elapsedMs: elapsed(),
        visionMs: typeof parsed?.visionMs === 'number' ? parsed.visionMs : 0,
        error: parsed?.error ?? 'Apple Vision room analysis failed',
      };
    }

    facesCount = typeof parsed.facesCount === 'number' && Number.isFinite(parsed.facesCount)
      ? Math.max(0, Math.round(parsed.facesCount))
      : 0;
    raisedHandsCount = typeof parsed.raisedHandsCount === 'number' && Number.isFinite(parsed.raisedHandsCount)
      ? Math.max(0, Math.round(parsed.raisedHandsCount))
      : 0;
    visionMs = typeof parsed.visionMs === 'number' && Number.isFinite(parsed.visionMs)
      ? Math.max(0, Math.round(parsed.visionMs))
      : elapsed();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Room vision binary execution failed';
    return {
      ok: false,
      facesCount: 0,
      raisedHandsCount: 0,
      motionScore,
      eventTag: 'none',
      elapsedMs: elapsed(),
      visionMs: elapsed(),
      error: message,
    };
  } finally {
    await fs.unlink(tmpPath).catch(() => {
      // ignore temp cleanup errors
    });
  }

  // Compute eventTag relative to previous frame's face count
  const prevFaces = prevFacesCount;
  const facesDelta = prevFaces === null ? 0 : Math.abs(facesCount - prevFaces);
  prevFacesCount = facesCount;

  let eventTag: LiveVisionSnapshot['eventTag'] = 'none';
  if (raisedHandsCount > 0) {
    eventTag = 'raised_hand';
  } else if (motionScore > MOTION_BURST_THRESHOLD) {
    eventTag = 'crowd_energy';
  } else if (facesDelta >= FACES_DELTA_THRESHOLD) {
    eventTag = 'new_faces';
  } else if (facesCount === 0) {
    eventTag = 'quiet';
  }

  // Step 2: Layer 2 — Ollama gemma3:4b (ONLY on forced demand or genuinely opportune events)
  const now = Date.now();
  let triggerReason: 'forced' | 'raised_hand' | 'crowd_energy' | 'new_faces' | null = null;

  if (!ollamaInFlight) {
    if (params.forceOllama === true) {
      triggerReason = 'forced';
    } else if (params.ollamaEnabled !== false && now - lastAutoOllamaCallAt >= GLOBAL_AUTO_COOLDOWN_MS) {
      if (raisedHandsCount > 0 && now - lastTriggerCallAt.raised_hand >= TRIGGER_COOLDOWNS_MS.raised_hand) {
        triggerReason = 'raised_hand';
      } else if (motionScore > MOTION_BURST_THRESHOLD && now - lastTriggerCallAt.crowd_energy >= TRIGGER_COOLDOWNS_MS.crowd_energy) {
        triggerReason = 'crowd_energy';
      } else if (facesDelta >= FACES_DELTA_THRESHOLD && now - lastTriggerCallAt.new_faces >= TRIGGER_COOLDOWNS_MS.new_faces) {
        triggerReason = 'new_faces';
      }
    }
  }

  let ollamaComment: string | undefined;
  let ollamaMs: number | undefined;

  if (triggerReason !== null) {
    ollamaInFlight = true;
    try {
      const ollamaUrl =
        typeof params.ollamaUrl === 'string' && params.ollamaUrl.trim().length > 0
          ? params.ollamaUrl.trim()
          : 'http://127.0.0.1:11434';
      const ollamaModel =
        typeof params.ollamaModel === 'string' && params.ollamaModel.trim().length > 0
          ? params.ollamaModel.trim()
          : 'gemma3:4b';

      const running = await ensureManagedOllamaRunning(ollamaUrl);
      if (running) {
        const prompt = buildVisionPrompt(facesCount, raisedHandsCount, eventTag, params.gameContext);
        const visionResult = await generateVisionComment(ollamaUrl, ollamaModel, rawBase64, prompt);
        ollamaMs = visionResult.elapsedMs;

        const completedAt = Date.now();
        if (triggerReason !== 'forced') {
          lastAutoOllamaCallAt = completedAt;
          lastTriggerCallAt[triggerReason] = completedAt;
        }

        if (visionResult.ok && visionResult.text) {
          ollamaComment = visionResult.text;
        }
      } else if (triggerReason !== 'forced') {
        // Avoid retrying startup every second when Ollama binary/model isn't ready
        lastAutoOllamaCallAt = Date.now();
      }
    } finally {
      ollamaInFlight = false;
    }
  }

  const snapshot: LiveVisionSnapshot = {
    ok: true,
    facesCount,
    raisedHandsCount,
    motionScore,
    eventTag,
    elapsedMs: elapsed(),
    visionMs,
  };

  if (ollamaComment) {
    snapshot.ollamaComment = ollamaComment;
  }
  if (typeof ollamaMs === 'number') {
    snapshot.ollamaMs = ollamaMs;
  }

  return snapshot;
}
