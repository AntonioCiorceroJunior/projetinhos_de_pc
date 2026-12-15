import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { CardOCRResult } from '../src/types.ts';
import { readNumber, reconstructCard, type VisionToken } from './cardLayout.ts';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OCR_BINARY_PATH = path.join(__dirname, 'bin', 'card-ocr');
const OCR_TIMEOUT_MS = 10_000;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

interface VisionVariant {
  tokens: VisionToken[];
  aspectRatio: number;
}

interface VisionBinaryOutput {
  ok: boolean;
  tokens?: VisionToken[];
  variants?: VisionVariant[];
  error?: string;
}

function makeErrorResult(error: string, startTime: number): CardOCRResult {
  return {
    ok: false,
    layout: 'unreadable',
    grid: [],
    confidences: [],
    detectedCount: 0,
    rawTokens: [],
    engine: 'apple-vision-offline',
    elapsedMs: Math.round(performance.now() - startTime),
    error,
  };
}

async function runVision(imagePath: string, options: string[] = []): Promise<VisionVariant[]> {
  const { stdout } = await execFileAsync(OCR_BINARY_PATH, [imagePath, ...options], {
    timeout: OCR_TIMEOUT_MS,
    maxBuffer: 4 * 1024 * 1024,
  });
  const result = JSON.parse(stdout) as VisionBinaryOutput;
  if (!result.ok) throw new Error(result.error);
  return result.variants ?? [{ tokens: result.tokens ?? [], aspectRatio: 1 }];
}

function detectImageExtension(buffer: Buffer, mimeSubtype?: string): string {
  // Check magic bytes first
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }

  const normalized = (mimeSubtype ?? '').toLowerCase();
  if (normalized === 'jpeg' || normalized === 'jpg') return 'jpg';
  if (normalized === 'webp') return 'webp';
  if (normalized === 'heic' || normalized === 'heif') return 'heic';
  if (normalized === 'tiff' || normalized === 'tif') return 'tiff';
  return 'png';
}

export async function recognizeBingoCardFromBase64(imageBase64: string): Promise<CardOCRResult> {
  const startTime = performance.now();

  if (typeof imageBase64 !== 'string' || imageBase64.trim().length === 0) {
    return makeErrorResult('Missing or empty imageBase64 payload', startTime);
  }

  let mimeSubtype: string | undefined;
  let cleanBase64 = imageBase64.trim();

  const dataUrlMatch = cleanBase64.match(/^data:image\/([a-zA-Z0-9.+-]+);base64,(.+)$/s);
  if (dataUrlMatch) {
    mimeSubtype = dataUrlMatch[1];
    cleanBase64 = dataUrlMatch[2];
  } else {
    // Strip any generic data URL prefix if present
    cleanBase64 = cleanBase64.replace(/^data:[^;]+;base64,/i, '');
  }

  cleanBase64 = cleanBase64.replace(/\s+/g, '');

  let imageBuffer: Buffer;
  try {
    imageBuffer = Buffer.from(cleanBase64, 'base64');
  } catch {
    return makeErrorResult('Invalid base64 image data', startTime);
  }

  if (imageBuffer.length < 16) {
    return makeErrorResult('Decoded image data is empty or too small', startTime);
  }
  if (imageBuffer.length > MAX_IMAGE_BYTES) {
    return makeErrorResult('Image exceeds maximum supported size (12 MB)', startTime);
  }

  const ext = detectImageExtension(imageBuffer, mimeSubtype);
  const tempFileName = `bingo-ocr-${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const tempFilePath = path.join(os.tmpdir(), tempFileName);

  try {
    await fs.writeFile(tempFilePath, imageBuffer, { mode: 0o600 });

    const variants = await runVision(tempFilePath);
    if (!variants.length) {
      return makeErrorResult('Nenhuma leitura obtida pela câmera.', startTime);
    }
    const [original] = variants;
    const evaluate = (variant: VisionVariant) => ({
      ...reconstructCard(variant.tokens, variant.aspectRatio),
      rawTokens: variant.tokens,
    });
    let best = evaluate(original);
    const regions = best.areas ?? [];
    if (best.reading.layout !== 'multiple-cards' && regions.length > 0 && regions.length <= 5) {
      const crops = await runVision(tempFilePath, ['--regions', JSON.stringify(regions)]).catch(() => []);
      const seen = new Set(best.reading.grid.flat());
      regions.forEach(({ row, col }, index) => {
        const tokens = crops[index]?.tokens ?? [];
        const numbers = tokens.flatMap(token => {
          const number = readNumber(token.text);
          return number !== null && token.confidence >= 0.75 ? [{ number, confidence: token.confidence }] : [];
        });
        if (numbers.length !== 1) return;
        const { number, confidence } = numbers[0];
        if (number > 75 || seen.has(number) ||
          (best.reading.layout === 'bingo75' && Math.floor((number - 1) / 15) !== col)) return;
        best.reading.grid[row][col] = number;
        best.reading.confidences[row][col] = confidence;
        best.reading.detectedCount++;
        best.score++;
        seen.add(number);
      });
    }
    const layout = best.reading.layout;
    const complete = (layout === 'bingo75' || layout === 'five-by-five') &&
      best.reading.grid.every(row => row.every(value => value !== null));
    if (layout !== 'multiple-cards' && !complete) {
      const retries = await runVision(tempFilePath, ['--retry']).catch(() => []);
      for (const retry of retries) {
        const candidate = evaluate(retry);
        if (candidate.score > best.score ||
            (candidate.score === 0 && best.score === 0 && candidate.reading.detectedCount > best.reading.detectedCount)) {
          best = candidate;
        }
      }
    }

    return {
      ok: true,
      ...best.reading,
      rawTokens: best.rawTokens,
      engine: 'apple-vision-offline',
      elapsedMs: Math.round(performance.now() - startTime),
    };
  } catch (err) {
    console.error('[card-ocr] Recognition failed:', err);
    return makeErrorResult('Não foi possível ler a imagem. Tente outra foto ou confira manualmente.', startTime);
  } finally {
    try {
      await fs.unlink(tempFilePath);
    } catch {
      // Ignore cleanup errors
    }
  }
}
