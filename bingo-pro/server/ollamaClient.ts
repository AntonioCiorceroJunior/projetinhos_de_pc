import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, type ChildProcess } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const OLLAMA_BINARY_PATH = path.join(PROJECT_ROOT, 'bin', 'ollama');
const OLLAMA_MODELS_DIR = path.join(PROJECT_ROOT, 'models', 'ollama');

const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';
const ALLOWED_LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

const STATUS_TIMEOUT_MS = 1500;
const GENERATE_TIMEOUT_MS = 3500;
const VISION_TIMEOUT_MS = 6000;
const STARTUP_WAIT_TIMEOUT_MS = 8000;
const STARTUP_POLL_INTERVAL_MS = 250;

let managedOllamaProcess: ChildProcess | null = null;
let startOllamaInFlight: Promise<boolean> | null = null;
let exitHookRegistered = false;
let shuttingDownOllama = false;

export interface OllamaStatusResult {
  available: boolean;
  models: string[];
  url: string;
  error?: string;
}

export interface OllamaCommentaryResult {
  ok: boolean;
  text?: string;
  error?: string;
}

export interface OllamaVisionResult {
  ok: boolean;
  text?: string;
  elapsedMs: number;
  error?: string;
}

/**
 * Validates and normalizes an Ollama URL, strictly restricting it to local loopback
 * (`127.0.0.1` / `localhost` / `::1`) so zero traffic ever leaves the machine.
 */
export function normalizeLocalOllamaUrl(
  rawUrl?: string,
): { ok: true; url: string } | { ok: false; url: string; error: string } {
  const input = typeof rawUrl === 'string' && rawUrl.trim().length > 0 ? rawUrl.trim() : DEFAULT_OLLAMA_URL;

  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    return {
      ok: false,
      url: DEFAULT_OLLAMA_URL,
      error: 'Invalid Ollama URL format',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      url: DEFAULT_OLLAMA_URL,
      error: 'Only http:// local Ollama URLs are allowed',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_LOCAL_HOSTS.has(host)) {
    return {
      ok: false,
      url: DEFAULT_OLLAMA_URL,
      error: 'Security restriction: Ollama URL must be local (127.0.0.1 or localhost)',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      url: DEFAULT_OLLAMA_URL,
      error: 'Credentials are not permitted in local Ollama URL',
    };
  }

  return {
    ok: true,
    url: parsed.origin,
  };
}

/**
 * Strips quotes, emojis, and markdown, keeping strictly the FIRST concise sentence
 * (max 85 characters / ~12 words) so Ollama never produces long paragraphs.
 */
export function enforceShortPhrase(raw: string): string {
  if (typeof raw !== 'string') return '';

  let text = raw
    // Remove markdown links [label](url) -> label
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    // Remove emojis, pictographs, and zero-width joiners / variation selectors
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[\u200D\uFE0E\uFE0F]/g, '')
    // Strip markdown symbols and quotes
    .replace(/[*_`~#>«»""''""'']/g, '')
    .replace(/["']/g, '')
    // Collapse newlines & tabs into spaces
    .replace(/[\r\n\t]+/g, ' ')
    // Strip leading bullet/numbering markers
    .replace(/^\s*(?:[-•–—]+|\d+[.)])\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return '';

  // Keep strictly the FIRST sentence (split at . ! ? followed by space or end)
  const firstSentenceMatch = text.match(/^.+?[.!?](?=\s|$)/);
  if (firstSentenceMatch) {
    text = firstSentenceMatch[0].trim();
  }

  // Enforce max 12 words
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length > 12) {
    text = words.slice(0, 12).join(' ');
  }

  // Enforce max 85 chars without splitting words mid-word
  if (text.length > 85) {
    const truncatedWords = text.split(/\s+/);
    let acc = '';
    for (const word of truncatedWords) {
      const candidate = acc ? `${acc} ${word}` : word;
      if (candidate.length > 85) break;
      acc = candidate;
    }
    text = acc || text.slice(0, 85).trim();
  }

  // Clean trailing dangling punctuation
  text = text.replace(/[,;:\-–—]+$/g, '').trim();

  return text;
}

function registerExitCleanupHook(): void {
  if (exitHookRegistered) return;
  exitHookRegistered = true;
  process.once('exit', () => {
    if (managedOllamaProcess && managedOllamaProcess.exitCode === null && !managedOllamaProcess.killed) {
      try {
        managedOllamaProcess.kill('SIGKILL');
      } catch {
        // already exited
      }
      managedOllamaProcess = null;
    }
  });
}

async function isOllamaReachable(baseUrl: string, timeoutMs = 900): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/api/tags`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveOllamaHostBind(baseUrl: string): string {
  try {
    const parsed = new URL(baseUrl);
    const host = parsed.hostname === 'localhost' ? '127.0.0.1' : parsed.hostname;
    const port = parsed.port || '11434';
    return `${host}:${port}`;
  } catch {
    return '127.0.0.1:11434';
  }
}

/**
 * Lazily ensures a local app-managed `bin/ollama serve` instance is running.
 * Never installs or starts a background LaunchAgent/daemon; the spawned child
 * is strictly owned by this Node process and terminated by `stopManagedOllama()`.
 */
export async function ensureManagedOllamaRunning(url?: string): Promise<boolean> {
  if (shuttingDownOllama) {
    return false;
  }
  const validated = normalizeLocalOllamaUrl(url);
  if (!validated.ok) {
    return false;
  }

  const baseUrl = validated.url;

  if (await isOllamaReachable(baseUrl, 900)) {
    return true;
  }

  if (startOllamaInFlight) {
    return startOllamaInFlight;
  }

  startOllamaInFlight = (async (): Promise<boolean> => {
    try {
      if (!fs.existsSync(OLLAMA_BINARY_PATH)) {
        console.warn(`[ollama] Local binary not found at ${OLLAMA_BINARY_PATH}`);
        return false;
      }

      // If we do not already have a live child, spawn one bound strictly to local loopback
      if (!managedOllamaProcess || managedOllamaProcess.exitCode !== null || managedOllamaProcess.killed) {
        registerExitCleanupHook();

        const hostBind = resolveOllamaHostBind(baseUrl);
        const child = spawn(OLLAMA_BINARY_PATH, ['serve'], {
          cwd: PROJECT_ROOT,
          shell: false,
          detached: true,
          stdio: 'ignore',
          env: {
            ...process.env,
            OLLAMA_HOST: hostBind,
            OLLAMA_MODELS: OLLAMA_MODELS_DIR,
            OLLAMA_KEEP_ALIVE: '3m',
          },
        });
        child.unref();

        managedOllamaProcess = child;

        child.once('exit', () => {
          if (managedOllamaProcess === child) {
            managedOllamaProcess = null;
          }
        });

        child.once('error', (err) => {
          console.warn('[ollama] Failed to launch local ollama binary:', err.message);
          if (managedOllamaProcess === child) {
            managedOllamaProcess = null;
          }
        });
      }

      const deadline = Date.now() + STARTUP_WAIT_TIMEOUT_MS;
      while (Date.now() < deadline) {
        if (shuttingDownOllama) {
          return false;
        }
        if (await isOllamaReachable(baseUrl, 700)) {
          return true;
        }
        // Bail early if our managed process died unexpectedly
        if (!managedOllamaProcess || managedOllamaProcess.exitCode !== null) {
          // One final reachability check in case another local process bound the port
          return await isOllamaReachable(baseUrl, 500);
        }
        await sleep(STARTUP_POLL_INTERVAL_MS);
      }

      return false;
    } finally {
      startOllamaInFlight = null;
    }
  })();

  return startOllamaInFlight;
}

/**
 * Cleanly terminates the app-managed `ollama serve` child process (`SIGTERM`,
 * then `SIGKILL` fallback) so ZERO Ollama processes remain when the app closes.
 */
export async function stopManagedOllama(): Promise<void> {
  shuttingDownOllama = true;
  const proc = managedOllamaProcess;
  managedOllamaProcess = null;
  startOllamaInFlight = null;

  if (!proc) return;
  if (proc.exitCode !== null || proc.killed) return;

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      resolve();
    };

    proc.once('exit', finish);

    const killTarget = (sig: NodeJS.Signals) => {
      try {
        if (proc.pid) {
          process.kill(-proc.pid, sig);
        } else {
          proc.kill(sig);
        }
      } catch {
        try {
          proc.kill(sig);
        } catch {
          // already exited
        }
      }
    };

    killTarget('SIGTERM');

    const killTimer = setTimeout(() => {
      if (proc.exitCode === null && !proc.killed) {
        killTarget('SIGKILL');
      }
      setTimeout(finish, 120);
    }, 1200);
    killTimer.unref();
  });
}

export async function checkOllamaStatus(url?: string): Promise<OllamaStatusResult> {
  const validated = normalizeLocalOllamaUrl(url);
  if (!validated.ok) {
    return {
      available: false,
      models: [],
      url: validated.url,
      error: validated.error,
    };
  }

  const baseUrl = validated.url;

  try {
    const response = await fetch(`${baseUrl}/api/tags`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        available: false,
        models: [],
        url: baseUrl,
        error: `Ollama returned HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as {
      models?: Array<{ name?: unknown; model?: unknown }>;
    };

    const models = Array.isArray(data?.models)
      ? data.models
          .map((item) => {
            if (typeof item?.name === 'string' && item.name.trim()) return item.name.trim();
            if (typeof item?.model === 'string' && item.model.trim()) return item.model.trim();
            return null;
          })
          .filter((name): name is string => name !== null)
      : [];

    return {
      available: true,
      models,
      url: baseUrl,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Connection failed';
    return {
      available: false,
      models: [],
      url: baseUrl,
      error: message,
    };
  }
}

export async function generateLocalCommentary(
  url: string,
  model: string,
  prompt: string,
): Promise<OllamaCommentaryResult> {
  const validated = normalizeLocalOllamaUrl(url);
  if (!validated.ok) {
    return {
      ok: false,
      error: validated.error,
    };
  }

  const cleanModel = typeof model === 'string' ? model.trim().slice(0, 128) : '';
  if (!cleanModel) {
    return {
      ok: false,
      error: 'Missing Ollama model name',
    };
  }

  const cleanPrompt = typeof prompt === 'string' ? prompt.trim().slice(0, 2000) : '';
  if (!cleanPrompt) {
    return {
      ok: false,
      error: 'Missing prompt',
    };
  }

  const baseUrl = validated.url;

  try {
    const response = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model: cleanModel,
        prompt: cleanPrompt,
        stream: false,
        keep_alive: '3m',
        options: {
          num_predict: 30,
          temperature: 0.7,
        },
      }),
      signal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `Ollama returned HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as { response?: unknown; error?: unknown };
    if (typeof data?.response === 'string' && data.response.trim().length > 0) {
      const shortText = enforceShortPhrase(data.response);
      if (shortText.length > 0) {
        return {
          ok: true,
          text: shortText,
        };
      }
    }

    return {
      ok: false,
      error: typeof data?.error === 'string' ? data.error : 'Empty response from Ollama',
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Local Ollama request failed';
    return {
      ok: false,
      error: message,
    };
  }
}

export async function generateVisionComment(
  url: string,
  model: string,
  imageBase64: string,
  prompt: string,
): Promise<OllamaVisionResult> {
  const startTime = performance.now();
  const elapsed = () => Math.max(0, Math.round(performance.now() - startTime));

  const validated = normalizeLocalOllamaUrl(url);
  if (!validated.ok) {
    return {
      ok: false,
      elapsedMs: elapsed(),
      error: validated.error,
    };
  }

  const cleanModel = typeof model === 'string' ? model.trim().slice(0, 128) : '';
  if (!cleanModel) {
    return {
      ok: false,
      elapsedMs: elapsed(),
      error: 'Missing Ollama vision model name',
    };
  }

  const cleanPrompt = typeof prompt === 'string' ? prompt.trim().slice(0, 2000) : '';
  if (!cleanPrompt) {
    return {
      ok: false,
      elapsedMs: elapsed(),
      error: 'Missing prompt',
    };
  }

  const rawBase64 = typeof imageBase64 === 'string'
    ? imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').replace(/\s+/g, '')
    : '';
  if (!rawBase64) {
    return {
      ok: false,
      elapsedMs: elapsed(),
      error: 'Missing imageBase64',
    };
  }

  const baseUrl = validated.url;

  try {
    const response = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model: cleanModel,
        prompt: cleanPrompt,
        images: [rawBase64],
        stream: false,
        keep_alive: '3m',
        options: {
          num_predict: 30,
          temperature: 0.65,
        },
      }),
      signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        ok: false,
        elapsedMs: elapsed(),
        error: `Ollama returned HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as { response?: unknown; error?: unknown };
    if (typeof data?.response === 'string' && data.response.trim().length > 0) {
      const shortText = enforceShortPhrase(data.response);
      if (shortText.length > 0) {
        return {
          ok: true,
          text: shortText,
          elapsedMs: elapsed(),
        };
      }
    }

    return {
      ok: false,
      elapsedMs: elapsed(),
      error: typeof data?.error === 'string' ? data.error : 'Empty vision response from Ollama',
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Local Ollama vision request failed';
    return {
      ok: false,
      elapsedMs: elapsed(),
      error: message,
    };
  }
}
