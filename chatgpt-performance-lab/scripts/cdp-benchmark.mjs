#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SYNTHETIC_HTML_PATH = path.join(ROOT_DIR, 'scripts', 'synthetic-bench.html');
const EXTENSION_DIR = path.join(ROOT_DIR, 'extension');
const BRAVE_PATH = 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function parseArgs(argv) {
  const args = {
    reps: 3,
    scenarios: null,
    loadExtension: null,
    extensionDir: EXTENSION_DIR,
    beforeAfter: false,
    syntheticQuery: '',
    outJson: null,
    outMd: null,
    tracesDir: path.join(ROOT_DIR, 'traces'),
    liveDurationMs: 15000,
    traceReps: null
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--reps' && argv[i + 1]) args.reps = Math.max(1, parseInt(argv[++i], 10));
    else if (a === '--scenarios' && argv[i + 1]) args.scenarios = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--load-extension' && argv[i + 1]) args.loadExtension = argv[++i];
    else if (a === '--extension-dir' && argv[i + 1]) args.extensionDir = argv[++i];
    else if (a === '--before-after') args.beforeAfter = true;
    else if (a === '--synthetic-query' && argv[i + 1]) args.syntheticQuery = argv[++i];
    else if (a === '--out-json' && argv[i + 1]) args.outJson = argv[++i];
    else if (a === '--out-md' && argv[i + 1]) args.outMd = argv[++i];
    else if (a === '--traces-dir' && argv[i + 1]) args.tracesDir = argv[++i];
    else if (a === '--live-duration-ms' && argv[i + 1]) args.liveDurationMs = Math.max(2000, parseInt(argv[++i], 10));
    else if (a === '--trace-reps' && argv[i + 1]) args.traceReps = Math.max(0, parseInt(argv[++i], 10));
  }
  if (!args.outJson) {
    args.outJson = path.join(ROOT_DIR, 'logs', args.beforeAfter ? 'before-after.json' : 'benchmark-baseline.json');
  }
  if (!args.outMd) {
    args.outMd = path.join(ROOT_DIR, 'reports', args.beforeAfter ? 'before-after.md' : 'benchmark-baseline.md');
  }
  if (args.traceReps === null) {
    args.traceReps = args.beforeAfter ? 0 : 1;
  }
  return args;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function summarizeNumbers(values) {
  const clean = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (!clean.length) return { count: 0, min: null, median: null, mean: null, p95: null, max: null };
  const sum = clean.reduce((a, b) => a + b, 0);
  return {
    count: clean.length,
    min: Number(clean[0].toFixed(3)),
    median: Number(percentile(clean, 50).toFixed(3)),
    mean: Number((sum / clean.length).toFixed(3)),
    p95: Number(percentile(clean, 95).toFixed(3)),
    max: Number(clean[clean.length - 1].toFixed(3))
  };
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function startStaticServer() {
  const htmlBuffer = await fsp.readFile(SYNTHETIC_HTML_PATH);
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    if (reqUrl.pathname === '/synthetic-bench.html' || reqUrl.pathname === '/') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end(htmlBuffer);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  return { server, port: addr.port };
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect(timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const timer = setTimeout(() => {
        try { ws.close(); } catch (_) {}
        reject(new Error(`WebSocket connect timeout: ${this.wsUrl}`));
      }, timeoutMs);

      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      });
      ws.addEventListener('error', (err) => {
        clearTimeout(timer);
        reject(err?.error || new Error(`WebSocket error: ${this.wsUrl}`));
      });
      ws.addEventListener('message', (evt) => {
        let msg;
        try {
          msg = JSON.parse(typeof evt.data === 'string' ? evt.data : evt.data.toString());
        } catch (_) {
          return;
        }
        if (msg.id !== undefined) {
          const entry = this.pending.get(msg.id);
          if (entry) {
            this.pending.delete(msg.id);
            clearTimeout(entry.timer);
            if (msg.error) entry.reject(new Error(`${entry.method}: ${msg.error.message} (${msg.error.code})`));
            else entry.resolve(msg.result);
          }
        } else if (msg.method) {
          const set = this.listeners.get(msg.method);
          if (set) {
            for (const fn of set) {
              try { fn(msg.params || {}); } catch (_) {}
            }
          }
        }
      });
      ws.addEventListener('close', () => {
        for (const [, entry] of this.pending.entries()) {
          clearTimeout(entry.timer);
          entry.reject(new Error(`WebSocket closed before response for ${entry.method}`));
        }
        this.pending.clear();
      });
    });
  }

  send(method, params = {}, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error(`WebSocket not open for ${method}`));
        return;
      }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout after ${timeoutMs}ms: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
    return () => this.listeners.get(method)?.delete(fn);
  }

  once(method, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        reject(new Error(`Timed out waiting for event ${method}`));
      }, timeoutMs);
      const off = this.on(method, (params) => {
        clearTimeout(timer);
        off();
        resolve(params);
      });
    });
  }

  close() {
    if (this.ws) {
      try { this.ws.close(); } catch (_) {}
    }
  }
}

async function fetchJson(url, timeoutMs = 5000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function waitForDevToolsEndpoint(port, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const version = await fetchJson(`http://127.0.0.1:${port}/json/version`, 1500);
      const targets = await fetchJson(`http://127.0.0.1:${port}/json/list`, 1500);
      const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (version.webSocketDebuggerUrl && pageTarget) {
        return { version, pageTarget };
      }
    } catch (_) {}
    await sleep(200);
  }
  throw new Error(`Timed out waiting for DevTools endpoint on port ${port}`);
}

async function cleanupDirWithRetries(dirPath) {
  for (let i = 0; i < 12; i++) {
    try {
      await fsp.rm(dirPath, { recursive: true, force: true });
      return true;
    } catch (_) {
      await sleep(300);
    }
  }
  return false;
}

async function terminateProcessTree(proc) {
  if (!proc || proc.exitCode !== null) return;
  try {
    proc.kill();
  } catch (_) {}
  const waited = await Promise.race([
    new Promise((r) => proc.once('exit', () => r(true))),
    sleep(2500).then(() => false)
  ]);
  if (!waited && proc.pid) {
    try {
      await execFileAsync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true });
    } catch (_) {}
    await sleep(400);
  }
}

// Passive collector injected before page load (privacy-safe: zero text/cookie/header access)
const PASSIVE_COLLECTOR_SCRIPT = `
(() => {
  if (window.__PERF_COLLECTOR) return;
  const state = {
    rafDeltas: [],
    lastRafTs: null,
    rafRunning: false,
    rafId: 0,
    longTasks: [],
    observer: null
  };

  function pct(sorted, p) {
    if (!sorted.length) return 0;
    const idx = (p / 100) * (sorted.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  }

  function rafLoop(ts) {
    if (!state.rafRunning) return;
    if (state.lastRafTs !== null) {
      const dt = ts - state.lastRafTs;
      if (dt >= 0 && dt < 10000) state.rafDeltas.push(dt);
    }
    state.lastRafTs = ts;
    state.rafId = requestAnimationFrame(rafLoop);
  }

  function ensureObserver() {
    if (state.observer || typeof PerformanceObserver === 'undefined') return;
    try {
      if (!PerformanceObserver.supportedEntryTypes || !PerformanceObserver.supportedEntryTypes.includes('longtask')) return;
      state.observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          state.longTasks.push({
            startTime: Number(entry.startTime.toFixed(2)),
            duration: Number(entry.duration.toFixed(2))
          });
        }
      });
      state.observer.observe({ type: 'longtask', buffered: true });
    } catch (_) {}
  }

  function start() {
    ensureObserver();
    if (!state.rafRunning) {
      state.rafRunning = true;
      state.lastRafTs = null;
      state.rafId = requestAnimationFrame(rafLoop);
    }
  }

  function reset() {
    state.rafDeltas = [];
    state.lastRafTs = null;
    state.longTasks = [];
    start();
  }

  function snapshot() {
    const sorted = state.rafDeltas.slice().sort((a, b) => a - b);
    const count = sorted.length;
    const sum = sorted.reduce((a, b) => a + b, 0);
    const over4 = sorted.filter((d) => d > 4.18).length;
    const over8 = sorted.filter((d) => d > 8.33).length;
    const over16 = sorted.filter((d) => d > 16.67).length;

    const lts = state.longTasks;
    let ltTotal = 0;
    let tbt = 0;
    let ltMin = lts.length ? lts[0].duration : 0;
    let ltMax = 0;
    for (const t of lts) {
      ltTotal += t.duration;
      if (t.duration > 50) tbt += (t.duration - 50);
      if (t.duration < ltMin) ltMin = t.duration;
      if (t.duration > ltMax) ltMax = t.duration;
    }

    const mem = performance.memory ? {
      usedJSHeapSizeMB: Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2)),
      totalJSHeapSizeMB: Number((performance.memory.totalJSHeapSize / (1024 * 1024)).toFixed(2)),
      jsHeapSizeLimitMB: Number((performance.memory.jsHeapSizeLimit / (1024 * 1024)).toFixed(2))
    } : null;

    return {
      rafFrameTimeMs: {
        count,
        mean: count ? Number((sum / count).toFixed(3)) : 0,
        p50: Number(pct(sorted, 50).toFixed(3)),
        p95: Number(pct(sorted, 95).toFixed(3)),
        p99: Number(pct(sorted, 99).toFixed(3)),
        max: count ? Number(sorted[count - 1].toFixed(3)) : 0,
        pctOver4_18ms: count ? Number(((over4 / count) * 100).toFixed(2)) : 0,
        pctOver8_33ms: count ? Number(((over8 / count) * 100).toFixed(2)) : 0,
        pctOver16_67ms: count ? Number(((over16 / count) * 100).toFixed(2)) : 0
      },
      longTasks: {
        count: lts.length,
        minMs: Number(ltMin.toFixed(2)),
        maxMs: Number(ltMax.toFixed(2)),
        totalMs: Number(ltTotal.toFixed(2)),
        tbtMs: Number(tbt.toFixed(2))
      },
      domNodes: document.getElementsByTagName('*').length,
      memory: mem
    };
  }

  window.__PERF_COLLECTOR = { start, reset, snapshot };
  start();
})();
`;

function metricsListToMap(metricsResult) {
  const map = {};
  for (const m of metricsResult?.metrics || []) {
    map[m.name] = m.value;
  }
  return map;
}

function diffCdpMetrics(m0, m1) {
  const secDeltaMs = (k) => Number((((m1[k] || 0) - (m0[k] || 0)) * 1000).toFixed(3));
  const intDelta = (k) => Math.round((m1[k] || 0) - (m0[k] || 0));
  return {
    delta: {
      TaskDurationMs: secDeltaMs('TaskDuration'),
      ScriptDurationMs: secDeltaMs('ScriptDuration'),
      LayoutDurationMs: secDeltaMs('LayoutDuration'),
      RecalcStyleDurationMs: secDeltaMs('RecalcStyleDuration'),
      LayoutCount: intDelta('LayoutCount'),
      RecalcStyleCount: intDelta('RecalcStyleCount'),
      V8CompileDurationMs: secDeltaMs('V8CompileDuration')
    },
    end: {
      JSHeapUsedMB: Number((((m1.JSHeapUsedSize || 0) / (1024 * 1024))).toFixed(2)),
      JSHeapTotalMB: Number((((m1.JSHeapTotalSize || 0) / (1024 * 1024))).toFixed(2)),
      Nodes: Math.round(m1.Nodes || 0),
      JSEventListeners: Math.round(m1.JSEventListeners || 0),
      Documents: Math.round(m1.Documents || 0)
    }
  };
}

async function startTracing(browserCdp) {
  await browserCdp.send('Tracing.start', {
    traceConfig: {
      recordMode: 'recordUntilFull',
      includedCategories: [
        'devtools.timeline',
        'v8.execute',
        'disabled-by-default-devtools.timeline.frame',
        'blink.user_timing'
      ]
    },
    transferMode: 'ReturnAsStream'
  });
}

async function stopAndSaveTracing(browserCdp, outGzPath) {
  const completePromise = browserCdp.once('Tracing.tracingComplete', 60000);
  await browserCdp.send('Tracing.end');
  const complete = await completePromise;
  if (!complete.stream) {
    throw new Error('Tracing completed without stream handle');
  }
  const chunks = [];
  while (true) {
    const res = await browserCdp.send('IO.read', { handle: complete.stream, size: 1024 * 1024 });
    if (res.data) {
      chunks.push(Buffer.from(res.data, res.base64Encoded ? 'base64' : 'utf8'));
    }
    if (res.eof) break;
  }
  await browserCdp.send('IO.close', { handle: complete.stream });
  const raw = Buffer.concat(chunks);
  const gz = zlib.gzipSync(raw, { level: 6 });
  await fsp.mkdir(path.dirname(outGzPath), { recursive: true });
  await fsp.writeFile(outGzPath, gz);
  return { rawBytes: raw.length, gzipBytes: gz.length, path: outGzPath };
}

function computeUnpackedExtensionId(extDir) {
  const norm = path.resolve(extDir);
  const hash = crypto.createHash('sha256').update(norm, 'utf16le').digest('hex').slice(0, 32);
  return [...hash].map((c) => String.fromCharCode('a'.charCodeAt(0) + parseInt(c, 16))).join('');
}

async function createTempExtensionCopy(srcExtDir) {
  const tmpExt = path.join(os.tmpdir(), `cgpt-ext-bench-${Date.now()}-${Math.floor(Math.random() * 10000)}`);
  await fsp.cp(srcExtDir, tmpExt, { recursive: true });
  const manifestPath = path.join(tmpExt, 'manifest.json');
  const manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8'));
  manifest.host_permissions = [...new Set([...(manifest.host_permissions || []), 'http://127.0.0.1/*'])];
  if (Array.isArray(manifest.content_scripts) && manifest.content_scripts[0]) {
    manifest.content_scripts[0].matches = [
      ...new Set([...(manifest.content_scripts[0].matches || []), 'http://127.0.0.1/*'])
    ];
  }
  await fsp.writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  return tmpExt;
}

async function configureExtensionViaPopup(browserCdp, port, extDir, settings, usePresetBtn = false) {
  const extId = computeUnpackedExtensionId(extDir);
  const popupUrl = `chrome-extension://${extId}/popup.html`;
  const { targetId } = await browserCdp.send('Target.createTarget', { url: popupUrl });

  let popupWsUrl = null;
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const targets = await fetchJson(`http://127.0.0.1:${port}/json/list`, 1500).catch(() => []);
    const t = targets.find((x) => x.id === targetId && x.webSocketDebuggerUrl);
    if (t) {
      popupWsUrl = t.webSocketDebuggerUrl;
      break;
    }
    await sleep(150);
  }
  if (!popupWsUrl) {
    throw new Error(`Popup target did not expose WebSocket for ${popupUrl}`);
  }

  const popupCdp = new CDPClient(popupWsUrl);
  const popupErrors = [];
  await popupCdp.connect();
  try {
    await popupCdp.send('Runtime.enable');
    popupCdp.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error') {
        popupErrors.push((p.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
      }
    });
    popupCdp.on('Runtime.exceptionThrown', (p) => {
      popupErrors.push(p.exceptionDetails?.text || 'popup exception');
    });

    for (let i = 0; i < 40; i++) {
      const ready = await popupCdp.send('Runtime.evaluate', {
        expression: 'Boolean(document.documentElement.dataset.popupReady === "1" && document.getElementById("btn-perf-preset") && document.getElementById("toggle-containTurns"))',
        returnByValue: true
      });
      if (ready?.result?.value) break;
      await sleep(100);
    }

    const res = await popupCdp.send('Runtime.evaluate', {
      expression: `new Promise((resolve) => {
        const target = ${JSON.stringify(settings)};
        const usePreset = ${JSON.stringify(Boolean(usePresetBtn))};
        if (usePreset) {
          document.getElementById('btn-perf-preset').click();
          if (target.realtimeHud) {
            const hudCb = document.getElementById('toggle-realtimeHud');
            if (hudCb && !hudCb.checked) hudCb.click();
          }
        } else {
          for (const [k, v] of Object.entries(target)) {
            const el = document.getElementById('toggle-' + k);
            if (el && el.checked !== Boolean(v)) {
              el.click();
            }
          }
        }
        setTimeout(() => {
          chrome.storage.local.get(Object.keys(target), (stored) => {
            resolve({ title: document.title, stored });
          });
        }, 200);
      })`,
      awaitPromise: true,
      returnByValue: true
    });

    return {
      extId,
      popupTitle: res?.result?.value?.title || null,
      stored: res?.result?.value?.stored || null,
      popupErrors
    };
  } finally {
    popupCdp.close();
    await browserCdp.send('Target.closeTarget', { targetId }).catch(() => {});
  }
}

async function inspectExtensionDomState(pageCdp) {
  const res = await pageCdp.send('Runtime.evaluate', {
    expression: `(() => {
      const root = document.documentElement;
      const attrs = {};
      for (const name of [
        'data-cgpt-perf-turns',
        'data-cgpt-perf-sidebar',
        'data-cgpt-perf-anim',
        'data-cgpt-perf-scroll',
        'data-cgpt-perf-code'
      ]) {
        if (root.hasAttribute(name)) attrs[name] = root.getAttribute(name);
      }
      const hudHost = document.getElementById('cgpt-perf-guard-hud-host');
      const hudShadow = hudHost && hudHost.shadowRoot ? hudHost.shadowRoot : null;
      const hudText = hudShadow ? (hudShadow.textContent || '').replace(/\\s+/g, ' ').trim() : null;
      return {
        attrs,
        rootClass: root.className || '',
        rootStyle: root.getAttribute('style') || '',
        hudPresent: Boolean(hudHost),
        hudShadowPresent: Boolean(hudShadow),
        hudText
      };
    })()`,
    returnByValue: true
  }).catch(() => null);
  return res?.result?.value || null;
}

function attachErrorCollectors(pageCdp) {
  const pageConsoleErrors = [];
  const extensionErrors = [];
  const browserLogErrors = [];

  const isExtRelated = (url, text) => {
    const u = String(url || '');
    const t = String(text || '');
    return (
      u.startsWith('chrome-extension://') ||
      t.includes('chrome-extension://') ||
      t.includes('cgpt-perf') ||
      t.includes('ChatGPT Performance Guard')
    );
  };

  pageCdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type !== 'error') return;
    const text = (p.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
    const url = p.stackTrace?.callFrames?.[0]?.url || '';
    const item = { source: 'console.error', text: text.slice(0, 400), url };
    pageConsoleErrors.push(item);
    if (isExtRelated(url, text)) extensionErrors.push(item);
  });

  pageCdp.on('Runtime.exceptionThrown', (p) => {
    const details = p.exceptionDetails || {};
    const text = details.exception?.description || details.text || 'Unhandled exception';
    const url = details.url || details.stackTrace?.callFrames?.[0]?.url || '';
    const item = { source: 'exceptionThrown', text: String(text).slice(0, 400), url };
    pageConsoleErrors.push(item);
    if (isExtRelated(url, text)) extensionErrors.push(item);
  });

  pageCdp.on('Log.entryAdded', (p) => {
    const entry = p.entry || {};
    if (entry.level !== 'error') return;
    const item = {
      source: `log.${entry.source || 'unknown'}`,
      text: String(entry.text || '').slice(0, 400),
      url: entry.url || ''
    };
    browserLogErrors.push(item);
    if (isExtRelated(entry.url, entry.text)) extensionErrors.push(item);
  });

  return { pageConsoleErrors, extensionErrors, browserLogErrors };
}

async function runSingleRep(scenario, repIndex, serverPort, args) {
  const port = await getFreePort();
  const userDataDir = path.join(
    os.tmpdir(),
    `chatgpt-perf-lab-${scenario.id}-r${repIndex}-${Date.now()}-${Math.floor(Math.random() * 10000)}`
  );
  await fsp.mkdir(userDataDir, { recursive: true });

  const extPath = scenario.extensionPath || args.loadExtension || null;

  const launchArgs = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-component-update',
    '--window-size=1600,960',
    ...scenario.extraFlags
  ];
  if (extPath) {
    launchArgs.push(`--load-extension=${extPath}`);
  }
  launchArgs.push('about:blank');

  const proc = spawn(scenario.executable, launchArgs, {
    stdio: 'ignore',
    windowsHide: false
  });

  let browserCdp = null;
  let pageCdp = null;

  try {
    const { version, pageTarget } = await waitForDevToolsEndpoint(port, 25000);
    browserCdp = new CDPClient(version.webSocketDebuggerUrl);
    pageCdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
    await browserCdp.connect();
    await pageCdp.connect();

    let systemGpuInfo = null;
    try {
      const sysInfo = await browserCdp.send('SystemInfo.getInfo', {}, 5000);
      systemGpuInfo = {
        modelName: sysInfo.modelName || null,
        gpuDevices: (sysInfo.gpu?.devices || []).map((d) => ({
          vendorId: d.vendorId,
          deviceId: d.deviceId,
          vendorString: d.vendorString,
          deviceString: d.deviceString,
          driverVersion: d.driverVersion
        })),
        featureStatus: sysInfo.gpu?.featureStatus || null
      };
    } catch (_) {}

    await pageCdp.send('Page.enable');
    await pageCdp.send('Runtime.enable');
    await pageCdp.send('Log.enable').catch(() => {});
    await pageCdp.send('Performance.enable', { timeDomain: 'threadTicks' }).catch(async () => {
      await pageCdp.send('Performance.enable');
    });
    await pageCdp.send('Page.addScriptToEvaluateOnNewDocument', { source: PASSIVE_COLLECTOR_SCRIPT });

    const errorCollectors = attachErrorCollectors(pageCdp);

    let popupConfig = null;
    if (extPath && scenario.extSettings) {
      popupConfig = await configureExtensionViaPopup(
        browserCdp,
        port,
        extPath,
        scenario.extSettings,
        Boolean(scenario.extUsePresetBtn)
      );
      if (popupConfig.popupErrors?.length) {
        for (const pe of popupConfig.popupErrors) {
          errorCollectors.extensionErrors.push({ source: 'popup', text: pe, url: 'popup.html' });
        }
      }
    }

    const shouldTrace = repIndex <= args.traceReps;

    if (scenario.kind === 'synthetic') {
      const qs = new URLSearchParams();
      qs.set('mode', scenario.id || (extPath ? 'extension' : 'baseline'));
      qs.set('autostart', '0');
      if (args.syntheticQuery) {
        for (const [k, v] of new URLSearchParams(args.syntheticQuery).entries()) {
          qs.set(k, v);
        }
      }
      const targetUrl = `http://127.0.0.1:${serverPort}/synthetic-bench.html?${qs.toString()}`;
      const loadEv = pageCdp.once('Page.loadEventFired', 20000);
      await pageCdp.send('Page.navigate', { url: targetUrl });
      await loadEv;

      // Ensure ready (and give document_idle content script a moment to apply attributes)
      for (let w = 0; w < 40; w++) {
        const res = await pageCdp.send('Runtime.evaluate', {
          expression: 'Boolean(window.__BENCH_READY && window.__PERF_COLLECTOR)',
          returnByValue: true
        });
        if (res?.result?.value) break;
        await sleep(100);
      }
      if (extPath) {
        await sleep(250);
      }

      if (shouldTrace) {
        await startTracing(browserCdp);
        await sleep(250);
      }

      const m0 = metricsListToMap(await pageCdp.send('Performance.getMetrics'));
      await pageCdp.send('Runtime.evaluate', {
        expression: 'window.__PERF_COLLECTOR.reset(); window.__START_BENCH();',
        returnByValue: true
      });

      const benchWallStart = Date.now();
      let lastWheelStep = 0;
      const deadline = Date.now() + 90000;
      let done = false;
      while (Date.now() < deadline) {
        if (scenario.wheelScriptDuringSynthetic) {
          const step = Math.floor((Date.now() - benchWallStart) / 2500);
          if (step > lastWheelStep) {
            lastWheelStep = step;
            // Deterministic wheel scrolls across main thread list and sidebar list
            await pageCdp.send('Input.dispatchMouseEvent', {
              type: 'mouseWheel',
              x: 140,
              y: 480,
              deltaX: 0,
              deltaY: step % 2 === 1 ? 520 : -420
            }).catch(() => {});
            await pageCdp.send('Input.dispatchMouseEvent', {
              type: 'mouseWheel',
              x: 800,
              y: 480,
              deltaX: 0,
              deltaY: step % 2 === 1 ? -420 : 420
            }).catch(() => {});
          }
        }

        const r = await pageCdp.send('Runtime.evaluate', {
          expression: 'Boolean(window.__BENCH_DONE)',
          returnByValue: true
        });
        if (r?.result?.value) {
          done = true;
          break;
        }
        await sleep(300);
      }
      if (!done) throw new Error(`Synthetic benchmark timed out in ${scenario.id} rep ${repIndex}`);

      if (scenario.extSettings?.realtimeHud) {
        await sleep(1100);
      }

      const m1 = metricsListToMap(await pageCdp.send('Performance.getMetrics'));
      const snapRes = await pageCdp.send('Runtime.evaluate', {
        expression: '({ collector: window.__PERF_COLLECTOR.snapshot(), bench: window.__BENCH_STATS })',
        returnByValue: true
      });
      const extDomState = await inspectExtensionDomState(pageCdp);

      let traceInfo = null;
      if (shouldTrace) {
        const tracePath = path.join(args.tracesDir, `bench-${scenario.id}-rep${repIndex}.json.gz`);
        traceInfo = await stopAndSaveTracing(browserCdp, tracePath);
      }

      const payload = snapRes?.result?.value || {};
      const chunkDurs = (payload.bench?.chunks || []).map((c) => c.syncDurationMs).sort((a, b) => a - b);
      const chunkMean = chunkDurs.length ? Number((chunkDurs.reduce((a, b) => a + b, 0) / chunkDurs.length).toFixed(3)) : 0;

      return {
        rep: repIndex,
        status: 'ok',
        browserVersion: version.Browser,
        systemGpuInfo,
        collector: payload.collector,
        cdpMetrics: diffCdpMetrics(m0, m1),
        synthetic: {
          initialDomNodes: payload.bench?.initialDomNodes || null,
          finalDomNodes: payload.bench?.finalDomNodes || null,
          zoomCheckCalls: payload.bench?.zoomCheckCalls || 0,
          benchDurationMs: payload.bench?.endTimeMs && payload.bench?.startTimeMs
            ? Number((payload.bench.endTimeMs - payload.bench.startTimeMs).toFixed(2))
            : null,
          chunkSyncMsMean: chunkMean,
          chunkSyncMsP95: Number(percentile(chunkDurs, 95).toFixed(3)),
          chunkSyncMsMax: chunkDurs.length ? chunkDurs[chunkDurs.length - 1] : 0
        },
        extensionVerification: {
          popupConfig,
          extDomState,
          extensionErrorCount: errorCollectors.extensionErrors.length,
          pageConsoleErrorCount: errorCollectors.pageConsoleErrors.length,
          browserLogErrorCount: errorCollectors.browserLogErrors.length,
          extensionErrors: errorCollectors.extensionErrors,
          pageConsoleErrors: errorCollectors.pageConsoleErrors
        },
        trace: traceInfo
      };
    } else {
      // Live site scenario (passive load + 15s frame pacing/scroll observation; zero cookie/header/private text reading)
      await pageCdp.send('Network.enable');
      let mainDocStatus = null;
      let mainRequestId = null;
      const offReq = pageCdp.on('Network.requestWillBeSent', (p) => {
        if (!mainRequestId && p.type === 'Document') mainRequestId = p.requestId;
      });
      const offResp = pageCdp.on('Network.responseReceived', (p) => {
        if (p.type === 'Document' && (p.requestId === mainRequestId || mainDocStatus === null)) {
          mainDocStatus = p.response?.status ?? null;
        }
      });

      if (shouldTrace) {
        await startTracing(browserCdp);
        await sleep(250);
      }

      const navStart = Date.now();
      const loadPromise = pageCdp.once('Page.loadEventFired', 25000).catch(() => null);
      await pageCdp.send('Page.navigate', { url: scenario.url });
      await loadPromise;
      const loadWallMs = Date.now() - navStart;
      await sleep(2000);
      offReq();
      offResp();

      // Passive gate detection (ONLY HTTP status, challenge element selectors, and generic page title markers)
      const gateRes = await pageCdp.send('Runtime.evaluate', {
        expression: `(() => {
          const title = String(document.title || '');
          const lower = title.toLowerCase();
          const hasCfChallenge = Boolean(
            document.querySelector('#challenge-running, #challenge-stage, .cf-turnstile, iframe[src*="challenges.cloudflare.com"], iframe[src*="turnstile"]')
          );
          const hasCaptcha = Boolean(
            document.querySelector('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], .g-recaptcha')
          );
          const titleChallenge = /just a moment|attention required|verify you are human|access denied|robot|captcha/i.test(title);
          const hasLoginWall = Boolean(
            document.querySelector('[data-testid="login-button"], a[href*="accounts.google.com/ServiceLogin"]')
          ) && document.getElementsByTagName('*').length < 600;
          return {
            hostname: location.hostname,
            titleMarker: titleChallenge ? 'challenge_title' : (lower.includes('chatgpt') ? 'chatgpt' : (lower.includes('gemini') ? 'gemini' : 'other')),
            hasCfChallenge,
            hasCaptcha,
            titleChallenge,
            hasLoginWall,
            domNodes: document.getElementsByTagName('*').length
          };
        })()`,
        returnByValue: true
      });
      const gateInfo = gateRes?.result?.value || {};
      const isGated = Boolean(
        gateInfo.hasCfChallenge ||
        gateInfo.hasCaptcha ||
        gateInfo.titleChallenge ||
        mainDocStatus === 403 ||
        mainDocStatus === 429 ||
        mainDocStatus === 503
      );

      let gateReason = null;
      if (gateInfo.hasCfChallenge) gateReason = 'cloudflare_turnstile_or_challenge_dom';
      else if (gateInfo.hasCaptcha) gateReason = 'captcha_dom';
      else if (gateInfo.titleChallenge) gateReason = 'challenge_interstitial_title';
      else if (mainDocStatus === 403 || mainDocStatus === 429 || mainDocStatus === 503) gateReason = `http_${mainDocStatus}`;
      else if (gateInfo.hasLoginWall) gateReason = 'unauthenticated_login_wall_sparse_dom';

      // Measure 15s idle + smooth wheel scroll pacing (only if not gated, otherwise pure passive rAF)
      const m0 = metricsListToMap(await pageCdp.send('Performance.getMetrics'));
      await pageCdp.send('Runtime.evaluate', {
        expression: 'window.__PERF_COLLECTOR && window.__PERF_COLLECTOR.reset();',
        returnByValue: true
      }).catch(() => {});

      const windowMs = args.liveDurationMs;
      const steps = 10;
      const stepMs = Math.floor(windowMs / steps);
      for (let s = 0; s < steps; s++) {
        await sleep(stepMs);
        if (!isGated) {
          await pageCdp.send('Input.dispatchMouseEvent', {
            type: 'mouseWheel',
            x: 800,
            y: 480,
            deltaX: 0,
            deltaY: s % 2 === 0 ? 240 : -180
          }).catch(() => {});
        }
      }

      const m1 = metricsListToMap(await pageCdp.send('Performance.getMetrics'));
      const snapRes = await pageCdp.send('Runtime.evaluate', {
        expression: 'window.__PERF_COLLECTOR ? window.__PERF_COLLECTOR.snapshot() : null',
        returnByValue: true
      }).catch(() => null);
      const extDomState = extPath ? await inspectExtensionDomState(pageCdp) : null;

      let traceInfo = null;
      if (shouldTrace) {
        const tracePath = path.join(args.tracesDir, `bench-${scenario.id}-rep${repIndex}.json.gz`);
        traceInfo = await stopAndSaveTracing(browserCdp, tracePath);
      }

      return {
        rep: repIndex,
        status: isGated ? 'anti_bot_or_auth_gate' : 'ok',
        gateReason,
        mainDocStatus,
        loadWallMs,
        hostname: gateInfo.hostname || null,
        browserVersion: version.Browser,
        systemGpuInfo,
        collector: snapRes?.result?.value || null,
        cdpMetrics: diffCdpMetrics(m0, m1),
        extensionVerification: extPath
          ? {
              popupConfig,
              extDomState,
              extensionErrorCount: errorCollectors.extensionErrors.length,
              pageConsoleErrorCount: errorCollectors.pageConsoleErrors.length,
              browserLogErrorCount: errorCollectors.browserLogErrors.length,
              extensionErrors: errorCollectors.extensionErrors,
              pageConsoleErrors: errorCollectors.pageConsoleErrors
            }
          : null,
        trace: traceInfo
      };
    }
  } finally {
    if (pageCdp) pageCdp.close();
    if (browserCdp) {
      try { await browserCdp.send('Browser.close', {}, 3000); } catch (_) {}
      browserCdp.close();
    }
    await terminateProcessTree(proc);
    await cleanupDirWithRetries(userDataDir);
  }
}

function aggregateScenario(scenario, runs) {
  const okRuns = runs.filter((r) => r.status === 'ok');
  const gatedRuns = runs.filter((r) => r.status === 'anti_bot_or_auth_gate');
  const extract = (fn) => runs.map(fn).filter((v) => v !== null && v !== undefined);

  const extChecks = runs.map((r) => r.extensionVerification).filter(Boolean);
  const summary = {
    id: scenario.id,
    label: scenario.label,
    kind: scenario.kind,
    browser: scenario.browser,
    gpuMode: scenario.gpuMode,
    url: scenario.url || 'http://127.0.0.1/synthetic-bench.html',
    extSettings: scenario.extSettings || null,
    repsTotal: runs.length,
    repsOk: okRuns.length,
    repsGated: gatedRuns.length,
    gateReasons: [...new Set(gatedRuns.map((r) => r.gateReason).filter(Boolean))],
    browserVersion: runs.find((r) => r.browserVersion)?.browserVersion || null,
    angleOrGpuStatus: runs.find((r) => r.systemGpuInfo?.featureStatus)?.systemGpuInfo?.featureStatus || null,
    extensionSummary: extChecks.length
      ? {
          totalExtensionErrors: extChecks.reduce((a, x) => a + (x.extensionErrorCount || 0), 0),
          totalPageConsoleErrors: extChecks.reduce((a, x) => a + (x.pageConsoleErrorCount || 0), 0),
          totalBrowserLogErrors: extChecks.reduce((a, x) => a + (x.browserLogErrorCount || 0), 0),
          sampleDomState: extChecks.find((x) => x.extDomState)?.extDomState || null,
          samplePopupTitle: extChecks.find((x) => x.popupConfig)?.popupConfig?.popupTitle || null
        }
      : null,
    metrics: {
      rafP50Ms: summarizeNumbers(extract((r) => r.collector?.rafFrameTimeMs?.p50)),
      rafP95Ms: summarizeNumbers(extract((r) => r.collector?.rafFrameTimeMs?.p95)),
      rafP99Ms: summarizeNumbers(extract((r) => r.collector?.rafFrameTimeMs?.p99)),
      rafMaxMs: summarizeNumbers(extract((r) => r.collector?.rafFrameTimeMs?.max)),
      rafOver4_18Pct: summarizeNumbers(extract((r) => r.collector?.rafFrameTimeMs?.pctOver4_18ms)),
      rafOver8_33Pct: summarizeNumbers(extract((r) => r.collector?.rafFrameTimeMs?.pctOver8_33ms)),
      rafOver16_67Pct: summarizeNumbers(extract((r) => r.collector?.rafFrameTimeMs?.pctOver16_67ms)),
      longTaskCount: summarizeNumbers(extract((r) => r.collector?.longTasks?.count)),
      tbtMs: summarizeNumbers(extract((r) => r.collector?.longTasks?.tbtMs)),
      longTaskMaxMs: summarizeNumbers(extract((r) => r.collector?.longTasks?.maxMs)),
      domNodes: summarizeNumbers(extract((r) => r.collector?.domNodes ?? r.cdpMetrics?.end?.Nodes)),
      cdpNodes: summarizeNumbers(extract((r) => r.cdpMetrics?.end?.Nodes)),
      cdpListeners: summarizeNumbers(extract((r) => r.cdpMetrics?.end?.JSEventListeners)),
      jsHeapUsedMB: summarizeNumbers(extract((r) => r.cdpMetrics?.end?.JSHeapUsedMB)),
      taskDurationMs: summarizeNumbers(extract((r) => r.cdpMetrics?.delta?.TaskDurationMs)),
      scriptDurationMs: summarizeNumbers(extract((r) => r.cdpMetrics?.delta?.ScriptDurationMs)),
      layoutDurationMs: summarizeNumbers(extract((r) => r.cdpMetrics?.delta?.LayoutDurationMs)),
      recalcStyleDurationMs: summarizeNumbers(extract((r) => r.cdpMetrics?.delta?.RecalcStyleDurationMs)),
      layoutCount: summarizeNumbers(extract((r) => r.cdpMetrics?.delta?.LayoutCount)),
      recalcStyleCount: summarizeNumbers(extract((r) => r.cdpMetrics?.delta?.RecalcStyleCount)),
      zoomCheckCalls: summarizeNumbers(extract((r) => r.synthetic?.zoomCheckCalls)),
      chunkSyncMsMean: summarizeNumbers(extract((r) => r.synthetic?.chunkSyncMsMean)),
      chunkSyncMsP95: summarizeNumbers(extract((r) => r.synthetic?.chunkSyncMsP95))
    },
    runs
  };
  return summary;
}

function fmtStat(s, unit = '') {
  if (!s || s.median === null) return 'n/a';
  return `${s.median}${unit} (mean ${s.mean}, p95 ${s.p95})`;
}

function fmtDeltaPct(val, baseVal, lowerIsBetter = true) {
  if (val === null || val === undefined || baseVal === null || baseVal === undefined || baseVal === 0) {
    return 'n/a';
  }
  const pct = ((val - baseVal) / baseVal) * 100;
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

function buildBeforeAfterMarkdownReport(report) {
  const lines = [];
  const baseSc = report.scenarios.find((s) => s.id === 'baseline');
  const bm = baseSc?.metrics || {};

  lines.push('# Before vs After Benchmark — ChatGPT Performance Guard (Brave GPU ON)');
  lines.push('');
  lines.push(`- **Generated**: ${report.generatedAt}`);
  lines.push(`- **Node.js**: ${report.nodeVersion}`);
  lines.push(`- **Repetitions per scenario**: ${report.reps}`);
  lines.push(`- **Extension Source**: \`${report.extensionDir}\` (synthetic tests use a temporary \`%TEMP%\` copy adding only \`http://127.0.0.1/*\`; live test uses the untouched production folder)`);
  lines.push('');
  lines.push('## Honest Scope: CSS/Rendering Extension vs Proprietary OpenAI JS');
  lines.push('');
  lines.push('- **What this extension optimizes**: CSS `RecalcStyle`, `Layout`, `Paint`, compositor `backdrop-filter`/animation overhead, off-screen turn & `<pre>` & sidebar DOM isolation (`content-visibility: auto; contain: ...`), scroll stabilization (`scroll-behavior: auto; overflow-anchor: auto`), and optional Shadow DOM local HUD visibility — **without** touching `class`/`style` on `<html>` (avoiding `982306.js` ancestor `MutationObserver`).');
  lines.push('- **What remains OpenAI frontend work**: In `synthetic-bench.html`, both Baseline and Extension runs execute **100% identical JS workloads** (no JS shortcuts). Heavy JS parsing/validation/selection work inside OpenAI bundles (`403331.js` React+Zod, `399565.js` Micromark+`Selection.collapse`, `337882.js` mapping traversal, `878089.js` signals) cannot and must not be attributed to a CSS extension.');
  lines.push('');
  lines.push('## 1. Synthetic Workload Summary (Medians Across 3 Reps, Brave GPU ON)');
  lines.push('');
  lines.push('| Scenario | Status | Task (ms / Δ) | Layout (ms / Δ) | RecalcStyle (ms / Δ) | Script (ms) | rAF p95 / p99 (ms) | rAF >8.33ms (%) | LongTasks | TBT (ms) | ZoomChecks | Heap (MiB) | Ext Errors |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');

  for (const sc of report.scenarios.filter((s) => s.kind === 'synthetic')) {
    const m = sc.metrics;
    const isBase = sc.id === 'baseline';
    const taskStr = isBase
      ? `${m.taskDurationMs.median ?? 'n/a'}`
      : `${m.taskDurationMs.median ?? 'n/a'} (${fmtDeltaPct(m.taskDurationMs.median, bm.taskDurationMs?.median)})`;
    const layoutStr = isBase
      ? `${m.layoutDurationMs.median ?? 'n/a'}`
      : `${m.layoutDurationMs.median ?? 'n/a'} (${fmtDeltaPct(m.layoutDurationMs.median, bm.layoutDurationMs?.median)})`;
    const styleStr = isBase
      ? `${m.recalcStyleDurationMs.median ?? 'n/a'}`
      : `${m.recalcStyleDurationMs.median ?? 'n/a'} (${fmtDeltaPct(m.recalcStyleDurationMs.median, bm.recalcStyleDurationMs?.median)})`;
    const errCount = sc.extensionSummary ? sc.extensionSummary.totalExtensionErrors : 0;
    lines.push(
      `| ${sc.label} | ${sc.repsOk}/${sc.repsTotal} ok | ${taskStr} | ${layoutStr} | ${styleStr} | ${m.scriptDurationMs.median ?? 'n/a'} | ${m.rafP95Ms.median ?? 'n/a'} / ${m.rafP99Ms.median ?? 'n/a'} | ${m.rafOver8_33Pct.median ?? 'n/a'}% | ${m.longTaskCount.median ?? 'n/a'} | ${m.tbtMs.median ?? 'n/a'} | ${m.zoomCheckCalls.median ?? 'n/a'} | ${m.jsHeapUsedMB.median ?? 'n/a'} | ${errCount} |`
    );
  }

  lines.push('');
  lines.push('## 2. HUD Overhead Check (`preset_with_hud` vs `preset_performance`)');
  lines.push('');
  const perfSc = report.scenarios.find((s) => s.id === 'preset_performance');
  const hudSc = report.scenarios.find((s) => s.id === 'preset_with_hud');
  if (perfSc && hudSc) {
    const pm = perfSc.metrics;
    const hm = hudSc.metrics;
    lines.push(`- **Layout**: ${pm.layoutDurationMs.median} ms (OFF) -> ${hm.layoutDurationMs.median} ms (HUD ON, ${fmtDeltaPct(hm.layoutDurationMs.median, pm.layoutDurationMs.median)})`);
    lines.push(`- **RecalcStyle**: ${pm.recalcStyleDurationMs.median} ms (OFF) -> ${hm.recalcStyleDurationMs.median} ms (HUD ON, ${fmtDeltaPct(hm.recalcStyleDurationMs.median, pm.recalcStyleDurationMs.median)})`);
    lines.push(`- **Script**: ${pm.scriptDurationMs.median} ms (OFF) -> ${hm.scriptDurationMs.median} ms (HUD ON, ${fmtDeltaPct(hm.scriptDurationMs.median, pm.scriptDurationMs.median)})`);
    lines.push(`- **TBT**: ${pm.tbtMs.median} ms (OFF) -> ${hm.tbtMs.median} ms (HUD ON)`);
    lines.push(`- **Shadow DOM HUD Verified**: \`${hudSc.extensionSummary?.sampleDomState?.hudShadowPresent}\` (\`${hudSc.extensionSummary?.sampleDomState?.hudText || 'n/a'}\`)`);
  }

  lines.push('');
  lines.push('## 3. Live `https://chatgpt.com/` Verification (Untouched Production Extension)');
  lines.push('');
  const liveSc = report.scenarios.find((s) => s.id === 'live_chatgpt_with_real_extension');
  if (liveSc) {
    const m = liveSc.metrics;
    const ex = liveSc.extensionSummary || {};
    lines.push(`- **Browser**: ${liveSc.browserVersion || liveSc.browser} | **GPU**: ${liveSc.gpuMode}`);
    lines.push(`- **Reps Status**: ${liveSc.repsOk}/${liveSc.repsTotal} ok${liveSc.repsGated ? `, ${liveSc.repsGated} gated (${liveSc.gateReasons.join(', ')})` : ''}`);
    lines.push(`- **Extension Errors**: ${ex.totalExtensionErrors ?? 0} | **Page Console Errors**: ${ex.totalPageConsoleErrors ?? 0} | **Browser Log Errors**: ${ex.totalBrowserLogErrors ?? 0}`);
    lines.push(`- **Injected \`<html>\` Attributes**: \`${JSON.stringify(ex.sampleDomState?.attrs || {})}\``);
    lines.push(`- **Root \`class\` / \`style\` untouched**: \`class="${ex.sampleDomState?.rootClass || ''}"\`, \`style="${ex.sampleDomState?.rootStyle || ''}"\``);
    lines.push(`- **Popup Title Verified**: \`${ex.samplePopupTitle || 'n/a'}\``);
    lines.push(`- **Metrics (Median)**: rAF p50=${m.rafP50Ms.median ?? 'n/a'}ms, rAF p95=${m.rafP95Ms.median ?? 'n/a'}ms, LongTasks=${m.longTaskCount.median ?? 'n/a'}, TBT=${m.tbtMs.median ?? 'n/a'}ms, DOM=${m.domNodes.median ?? 'n/a'}, Heap=${m.jsHeapUsedMB.median ?? 'n/a'} MiB`);
  }

  lines.push('');
  lines.push('## 4. Detailed Scenario Breakdown');
  lines.push('');
  for (const sc of report.scenarios) {
    const m = sc.metrics;
    lines.push(`### ${sc.label} (\`${sc.id}\`)`);
    lines.push(`- **rAF Frame Pacing**: p50=${fmtStat(m.rafP50Ms, 'ms')} | p95=${fmtStat(m.rafP95Ms, 'ms')} | p99=${fmtStat(m.rafP99Ms, 'ms')} | max=${fmtStat(m.rafMaxMs, 'ms')}`);
    lines.push(`- **Refresh Budget Misses**: >4.18ms (240Hz)=${fmtStat(m.rafOver4_18Pct, '%')} | >8.33ms (120Hz)=${fmtStat(m.rafOver8_33Pct, '%')} | >16.67ms (60Hz)=${fmtStat(m.rafOver16_67Pct, '%')}`);
    lines.push(`- **Main Thread Long Tasks**: count=${fmtStat(m.longTaskCount)} | TBT=${fmtStat(m.tbtMs, 'ms')} | max=${fmtStat(m.longTaskMaxMs, 'ms')}`);
    lines.push(`- **CDP Deltas**: Task=${fmtStat(m.taskDurationMs, 'ms')} | Script=${fmtStat(m.scriptDurationMs, 'ms')} | Layout=${fmtStat(m.layoutDurationMs, 'ms')} (${m.layoutCount.median ?? 'n/a'}x) | RecalcStyle=${fmtStat(m.recalcStyleDurationMs, 'ms')} (${m.recalcStyleCount.median ?? 'n/a'}x)`);
    lines.push(`- **End Snapshot**: DOM=${m.domNodes.median ?? 'n/a'} | CDP Nodes=${m.cdpNodes.median ?? 'n/a'} | Listeners=${m.cdpListeners.median ?? 'n/a'} | JSHeap=${m.jsHeapUsedMB.median ?? 'n/a'} MiB`);
    if (sc.extensionSummary) {
      lines.push(`- **Extension Verification**: attrs=\`${JSON.stringify(sc.extensionSummary.sampleDomState?.attrs || {})}\` | hudPresent=${sc.extensionSummary.sampleDomState?.hudPresent} | extErrors=${sc.extensionSummary.totalExtensionErrors} | pageErrors=${sc.extensionSummary.totalPageConsoleErrors}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

function buildMarkdownReport(report) {
  const lines = [];
  lines.push('# CDP Benchmark Baseline Report');
  lines.push('');
  lines.push(`- **Generated**: ${report.generatedAt}`);
  lines.push(`- **Node.js**: ${report.nodeVersion}`);
  lines.push(`- **Repetitions per scenario**: ${report.reps}`);
  if (report.loadExtension) lines.push(`- **Loaded Extension**: \`${report.loadExtension}\``);
  lines.push('');
  lines.push('## Summary Across Scenarios (Median, Mean, P95 Across 3 Reps)');
  lines.push('');
  lines.push('| Scenario | Status | rAF p50 (ms) | rAF p95 (ms) | rAF >4.18ms (%) | rAF >16.67ms (%) | LongTasks | TBT (ms) | MaxTask (ms) | Script / Layout / Style (ms) | DOM Nodes | Heap (MiB) |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');

  for (const sc of report.scenarios) {
    const m = sc.metrics;
    const statusStr = sc.repsGated > 0
      ? `gated (${sc.repsGated}/${sc.repsTotal}: ${sc.gateReasons.join(', ')})`
      : `${sc.repsOk}/${sc.repsTotal} ok`;
    const scriptLayoutStyle = `${m.scriptDurationMs.median ?? 'n/a'} / ${m.layoutDurationMs.median ?? 'n/a'} / ${m.recalcStyleDurationMs.median ?? 'n/a'}`;
    lines.push(
      `| ${sc.label} | ${statusStr} | ${fmtStat(m.rafP50Ms)} | ${fmtStat(m.rafP95Ms)} | ${fmtStat(m.rafOver4_18Pct, '%')} | ${fmtStat(m.rafOver16_67Pct, '%')} | ${fmtStat(m.longTaskCount)} | ${fmtStat(m.tbtMs)} | ${fmtStat(m.longTaskMaxMs)} | ${scriptLayoutStyle} | ${m.domNodes.median ?? 'n/a'} (CDP: ${m.cdpNodes.median ?? 'n/a'}) | ${m.jsHeapUsedMB.median ?? 'n/a'} |`
    );
  }

  lines.push('');
  lines.push('## Detailed Scenario Breakdown');
  lines.push('');

  for (const sc of report.scenarios) {
    const m = sc.metrics;
    lines.push(`### ${sc.label} (\`${sc.id}\`)`);
    lines.push(`- **Browser**: ${sc.browserVersion || sc.browser} | **GPU Mode**: ${sc.gpuMode} | **Target**: \`${sc.url}\``);
    if (sc.repsGated > 0) {
      lines.push(`- **Gate / Auth Status**: \`anti_bot_or_auth_gate\` (${sc.gateReasons.join(', ')})`);
    }
    lines.push(`- **rAF Frame Pacing**: p50=${fmtStat(m.rafP50Ms, 'ms')} | p95=${fmtStat(m.rafP95Ms, 'ms')} | p99=${fmtStat(m.rafP99Ms, 'ms')} | max=${fmtStat(m.rafMaxMs, 'ms')}`);
    lines.push(`- **Refresh Budget Misses**: >4.18ms (240Hz)=${fmtStat(m.rafOver4_18Pct, '%')} | >8.33ms (120Hz)=${fmtStat(m.rafOver8_33Pct, '%')} | >16.67ms (60Hz)=${fmtStat(m.rafOver16_67Pct, '%')}`);
    lines.push(`- **Main Thread Long Tasks**: count=${fmtStat(m.longTaskCount)} | TBT=${fmtStat(m.tbtMs, 'ms')} | max=${fmtStat(m.longTaskMaxMs, 'ms')}`);
    lines.push(`- **CDP Performance Deltas**: Task=${fmtStat(m.taskDurationMs, 'ms')} | Script=${fmtStat(m.scriptDurationMs, 'ms')} | Layout=${fmtStat(m.layoutDurationMs, 'ms')} (${m.layoutCount.median ?? 'n/a'}x) | RecalcStyle=${fmtStat(m.recalcStyleDurationMs, 'ms')} (${m.recalcStyleCount.median ?? 'n/a'}x)`);
    lines.push(`- **End Snapshot**: DOM=${m.domNodes.median ?? 'n/a'} | CDP Nodes=${m.cdpNodes.median ?? 'n/a'} | Listeners=${m.cdpListeners.median ?? 'n/a'} | JSHeap=${m.jsHeapUsedMB.median ?? 'n/a'} MiB`);
    if (sc.kind === 'synthetic') {
      lines.push(`- **Synthetic Chunk Sync Cost**: mean=${fmtStat(m.chunkSyncMsMean, 'ms')} | p95=${fmtStat(m.chunkSyncMsP95, 'ms')}`);
    }
    const traces = sc.runs.map((r) => r.trace).filter(Boolean);
    if (traces.length) {
      lines.push(`- **Saved Trace(s)**: ${traces.map((t) => `\`${path.basename(t.path)}\` (${(t.gzipBytes / 1024).toFixed(1)} KiB gz)`).join(', ')}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

async function main() {
  const args = parseArgs(process.argv);
  let tempExtCopyDir = null;

  try {
    let allScenarios;
    if (args.beforeAfter) {
      tempExtCopyDir = await createTempExtensionCopy(args.extensionDir);
      console.log(`[bench] Temp extension copy for 127.0.0.1 testing -> ${tempExtCopyDir}`);
      const allOff = {
        containTurns: false,
        isolateSidebar: false,
        reduceAnimations: false,
        stabilizeScroll: false,
        slimCodeBlocks: false,
        realtimeHud: false
      };
      allScenarios = [
        {
          id: 'baseline',
          label: 'Baseline (Extension OFF)',
          kind: 'synthetic',
          browser: 'Brave',
          executable: BRAVE_PATH,
          gpuMode: 'GPU ON (Default D3D11)',
          extraFlags: [],
          wheelScriptDuringSynthetic: true
        },
        {
          id: 'toggle_containTurns',
          label: 'Toggle: containTurns ON',
          kind: 'synthetic',
          browser: 'Brave',
          executable: BRAVE_PATH,
          gpuMode: 'GPU ON (Default D3D11)',
          extraFlags: [],
          extensionPath: tempExtCopyDir,
          extSettings: { ...allOff, containTurns: true },
          wheelScriptDuringSynthetic: true
        },
        {
          id: 'toggle_isolateSidebar',
          label: 'Toggle: isolateSidebar ON',
          kind: 'synthetic',
          browser: 'Brave',
          executable: BRAVE_PATH,
          gpuMode: 'GPU ON (Default D3D11)',
          extraFlags: [],
          extensionPath: tempExtCopyDir,
          extSettings: { ...allOff, isolateSidebar: true },
          wheelScriptDuringSynthetic: true
        },
        {
          id: 'toggle_reduceAnimations',
          label: 'Toggle: reduceAnimations ON',
          kind: 'synthetic',
          browser: 'Brave',
          executable: BRAVE_PATH,
          gpuMode: 'GPU ON (Default D3D11)',
          extraFlags: [],
          extensionPath: tempExtCopyDir,
          extSettings: { ...allOff, reduceAnimations: true },
          wheelScriptDuringSynthetic: true
        },
        {
          id: 'toggle_stabilizeScroll',
          label: 'Toggle: stabilizeScroll ON',
          kind: 'synthetic',
          browser: 'Brave',
          executable: BRAVE_PATH,
          gpuMode: 'GPU ON (Default D3D11)',
          extraFlags: [],
          extensionPath: tempExtCopyDir,
          extSettings: { ...allOff, stabilizeScroll: true },
          wheelScriptDuringSynthetic: true
        },
        {
          id: 'preset_performance',
          label: 'Preset: Modo Performance (1-5 ON)',
          kind: 'synthetic',
          browser: 'Brave',
          executable: BRAVE_PATH,
          gpuMode: 'GPU ON (Default D3D11)',
          extraFlags: [],
          extensionPath: tempExtCopyDir,
          extUsePresetBtn: true,
          extSettings: {
            containTurns: true,
            isolateSidebar: true,
            reduceAnimations: true,
            stabilizeScroll: true,
            slimCodeBlocks: true,
            realtimeHud: false
          },
          wheelScriptDuringSynthetic: true
        },
        {
          id: 'preset_with_hud',
          label: 'Preset + HUD (1-5 + realtimeHud ON)',
          kind: 'synthetic',
          browser: 'Brave',
          executable: BRAVE_PATH,
          gpuMode: 'GPU ON (Default D3D11)',
          extraFlags: [],
          extensionPath: tempExtCopyDir,
          extUsePresetBtn: true,
          extSettings: {
            containTurns: true,
            isolateSidebar: true,
            reduceAnimations: true,
            stabilizeScroll: true,
            slimCodeBlocks: true,
            realtimeHud: true
          },
          wheelScriptDuringSynthetic: true
        },
        {
          id: 'live_chatgpt_with_real_extension',
          label: 'Live chatgpt.com (Untouched Extension)',
          kind: 'live',
          browser: 'Brave',
          executable: BRAVE_PATH,
          gpuMode: 'GPU ON (Default D3D11)',
          url: 'https://chatgpt.com/',
          extraFlags: [],
          extensionPath: args.extensionDir,
          extUsePresetBtn: true,
          extSettings: {
            containTurns: true,
            isolateSidebar: true,
            reduceAnimations: true,
            stabilizeScroll: true,
            slimCodeBlocks: true,
            realtimeHud: false
          }
        }
      ];
    } else {
      allScenarios = [
        {
          id: 's1_brave_gpu_on',
          label: 'S1: Synthetic Trace — Brave GPU ON (Default D3D11)',
          kind: 'synthetic',
          browser: 'Brave',
          executable: BRAVE_PATH,
          gpuMode: 'GPU ON (Default D3D11)',
          extraFlags: []
        },
        {
          id: 's2_brave_gpu_off',
          label: 'S2: Synthetic Trace — Brave GPU OFF (--disable-gpu)',
          kind: 'synthetic',
          browser: 'Brave',
          executable: BRAVE_PATH,
          gpuMode: 'GPU OFF (--disable-gpu)',
          extraFlags: ['--disable-gpu']
        },
        {
          id: 's3_brave_angle_gl',
          label: 'S3: Synthetic Trace — Brave ANGLE OpenGL (--use-angle=gl)',
          kind: 'synthetic',
          browser: 'Brave',
          executable: BRAVE_PATH,
          gpuMode: 'ANGLE OpenGL (--use-angle=gl)',
          extraFlags: ['--use-angle=gl']
        },
        {
          id: 's4_chrome_gpu_on',
          label: 'S4: Synthetic Trace — Chrome GPU ON (Control)',
          kind: 'synthetic',
          browser: 'Chrome',
          executable: CHROME_PATH,
          gpuMode: 'GPU ON (Control)',
          extraFlags: []
        },
        {
          id: 's5a_chatgpt_brave_gpu_on',
          label: 'S5a: Live chatgpt.com — Brave GPU ON',
          kind: 'live',
          browser: 'Brave',
          executable: BRAVE_PATH,
          gpuMode: 'GPU ON (Default D3D11)',
          url: 'https://chatgpt.com/',
          extraFlags: []
        },
        {
          id: 's5b_chatgpt_brave_gpu_off',
          label: 'S5b: Live chatgpt.com — Brave GPU OFF',
          kind: 'live',
          browser: 'Brave',
          executable: BRAVE_PATH,
          gpuMode: 'GPU OFF (--disable-gpu)',
          url: 'https://chatgpt.com/',
          extraFlags: ['--disable-gpu']
        },
        {
          id: 's6_gemini_brave_gpu_on',
          label: 'S6: Live gemini.google.com — Brave GPU ON',
          kind: 'live',
          browser: 'Brave',
          executable: BRAVE_PATH,
          gpuMode: 'GPU ON (Default D3D11)',
          url: 'https://gemini.google.com/',
          extraFlags: []
        }
      ];
    }

    const selected = args.scenarios
      ? allScenarios.filter((s) => args.scenarios.some((q) => s.id.toLowerCase().includes(q.toLowerCase())))
      : allScenarios;

    if (!selected.length) {
      throw new Error('No scenarios matched --scenarios filter');
    }

    const { server, port: serverPort } = await startStaticServer();
    console.log(`[bench] Synthetic HTTP server listening on http://127.0.0.1:${serverPort}`);

    const results = [];
    try {
      for (const sc of selected) {
        if (!fs.existsSync(sc.executable)) {
          throw new Error(`Browser binary not found: ${sc.executable}`);
        }
        console.log(`\n[bench] === Running ${sc.label} (${args.reps} reps) ===`);
        const runs = [];
        for (let r = 1; r <= args.reps; r++) {
          console.log(`[bench]   -> ${sc.id} rep ${r}/${args.reps}...`);
          try {
            const runRes = await runSingleRep(sc, r, serverPort, args);
            runs.push(runRes);
            const rafP95 = runRes.collector?.rafFrameTimeMs?.p95 ?? 'n/a';
            const tbt = runRes.collector?.longTasks?.tbtMs ?? 'n/a';
            const layoutMs = runRes.cdpMetrics?.delta?.LayoutDurationMs ?? 'n/a';
            const styleMs = runRes.cdpMetrics?.delta?.RecalcStyleDurationMs ?? 'n/a';
            const extErr = runRes.extensionVerification?.extensionErrorCount ?? 0;
            console.log(`[bench]      status=${runRes.status} layout=${layoutMs}ms style=${styleMs}ms rafP95=${rafP95}ms tbt=${tbt}ms extErr=${extErr}`);
          } catch (err) {
            console.error(`[bench]      ERROR in ${sc.id} rep ${r}: ${err.message}`);
            runs.push({ rep: r, status: 'error', error: err.message });
          }
        }
        results.push(aggregateScenario(sc, runs));
      }
    } finally {
      server.close();
    }

    const report = {
      generatedAt: new Date().toISOString(),
      nodeVersion: process.version,
      reps: args.reps,
      beforeAfter: args.beforeAfter,
      extensionDir: args.extensionDir,
      loadExtension: args.loadExtension,
      syntheticQuery: args.syntheticQuery,
      scenarios: results
    };

    await fsp.mkdir(path.dirname(args.outJson), { recursive: true });
    await fsp.mkdir(path.dirname(args.outMd), { recursive: true });
    await fsp.writeFile(args.outJson, JSON.stringify(report, null, 2), 'utf8');
    const mdText = args.beforeAfter ? buildBeforeAfterMarkdownReport(report) : buildMarkdownReport(report);
    await fsp.writeFile(args.outMd, mdText, 'utf8');

    console.log(`\n[bench] Saved JSON -> ${args.outJson}`);
    console.log(`[bench] Saved MD   -> ${args.outMd}`);
  } finally {
    if (tempExtCopyDir) {
      await cleanupDirWithRetries(tempExtCopyDir);
    }
  }
}

main().catch((err) => {
  console.error('[bench] FATAL:', err);
  process.exit(1);
});
