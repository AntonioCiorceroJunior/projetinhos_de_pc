#!/usr/bin/env node
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const args = {
    port: 9222,
    durationSec: 15,
    domain: 'chatgpt.com',
    outJson: path.join(ROOT_DIR, 'logs', 'live-session-attach.json')
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port' && argv[i + 1]) args.port = parseInt(argv[++i], 10);
    else if (a === '--duration' && argv[i + 1]) args.durationSec = Math.max(3, parseInt(argv[++i], 10));
    else if (a === '--domain' && argv[i + 1]) args.domain = argv[++i].toLowerCase();
    else if (a === '--out-json' && argv[i + 1]) args.outJson = argv[++i];
  }
  return args;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
  }
  connect(timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const timer = setTimeout(() => {
        try { ws.close(); } catch (_) {}
        reject(new Error(`Timeout connecting to ${this.wsUrl}`));
      }, timeoutMs);
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(); });
      ws.addEventListener('error', (e) => { clearTimeout(timer); reject(e?.error || new Error('WS error')); });
      ws.addEventListener('message', (evt) => {
        let msg;
        try { msg = JSON.parse(typeof evt.data === 'string' ? evt.data : evt.data.toString()); } catch (_) { return; }
        if (msg.id !== undefined) {
          const entry = this.pending.get(msg.id);
          if (entry) {
            this.pending.delete(msg.id);
            clearTimeout(entry.timer);
            if (msg.error) entry.reject(new Error(`${entry.method}: ${msg.error.message}`));
            else entry.resolve(msg.result);
          }
        }
      });
    });
  }
  send(method, params = {}, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try { this.ws?.close(); } catch (_) {}
  }
}

function metricsToMap(res) {
  const m = {};
  for (const item of res?.metrics || []) m[item.name] = item.value;
  return m;
}

const ANONYMOUS_COLLECTOR_START = `
(() => {
  if (window.__LIVE_PERF_COLLECTOR && window.__LIVE_PERF_COLLECTOR.stop) {
    window.__LIVE_PERF_COLLECTOR.stop();
  }
  const st = { rafDeltas: [], lastTs: null, running: true, rafId: 0, longTasks: [], obs: null };
  function loop(ts) {
    if (!st.running) return;
    if (st.lastTs !== null) {
      const dt = ts - st.lastTs;
      if (dt >= 0 && dt < 10000) st.rafDeltas.push(dt);
    }
    st.lastTs = ts;
    st.rafId = requestAnimationFrame(loop);
  }
  try {
    if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
      st.obs = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) st.longTasks.push(Number(e.duration.toFixed(2)));
      });
      st.obs.observe({ type: 'longtask', buffered: false });
    }
  } catch (_) {}
  st.rafId = requestAnimationFrame(loop);
  window.__LIVE_PERF_COLLECTOR = {
    stop() {
      st.running = false;
      if (st.rafId) cancelAnimationFrame(st.rafId);
      if (st.obs) try { st.obs.disconnect(); } catch (_) {}
    },
    finishAndRead() {
      this.stop();
      const sorted = st.rafDeltas.slice().sort((a, b) => a - b);
      const pct = (p) => {
        if (!sorted.length) return 0;
        const idx = (p / 100) * (sorted.length - 1);
        const lo = Math.floor(idx), hi = Math.ceil(idx);
        return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
      };
      const count = sorted.length;
      const lts = st.longTasks;
      const tbt = lts.reduce((acc, d) => acc + Math.max(0, d - 50), 0);
      const result = {
        domain: location.hostname,
        rafFrameTimeMs: {
          count,
          p50: Number(pct(50).toFixed(3)),
          p95: Number(pct(95).toFixed(3)),
          p99: Number(pct(99).toFixed(3)),
          max: count ? Number(sorted[count - 1].toFixed(3)) : 0,
          pctOver4_18ms: count ? Number(((sorted.filter((x) => x > 4.18).length / count) * 100).toFixed(2)) : 0,
          pctOver8_33ms: count ? Number(((sorted.filter((x) => x > 8.33).length / count) * 100).toFixed(2)) : 0,
          pctOver16_67ms: count ? Number(((sorted.filter((x) => x > 16.67).length / count) * 100).toFixed(2)) : 0
        },
        longTasks: {
          count: lts.length,
          maxMs: lts.length ? Math.max(...lts) : 0,
          tbtMs: Number(tbt.toFixed(2))
        },
        domNodes: document.getElementsByTagName('*').length
      };
      delete window.__LIVE_PERF_COLLECTOR;
      return result;
    }
  };
  return location.hostname;
})();
`;

async function main() {
  const args = parseArgs(process.argv);
  const endpoint = `http://127.0.0.1:${args.port}/json/list`;
  let targets;
  try {
    const res = await fetch(endpoint);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    targets = await res.json();
  } catch (err) {
    console.log(`[attach-live] DevTools endpoint not reachable at ${endpoint} (${err.message}).`);
    console.log('[attach-live] To attach to an authenticated Brave session later, start Brave with:');
    console.log(`  "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe" --remote-debugging-port=${args.port}`);
    process.exit(0);
  }

  const pageTargets = (targets || []).filter((t) => t.type === 'page' && t.webSocketDebuggerUrl && /^https?:\/\//i.test(t.url || ''));
  if (!pageTargets.length) {
    console.log('[attach-live] Connected to DevTools, but no open http/https page targets found.');
    process.exit(0);
  }

  // Strictly match by hostname only; never log or persist full URLs or page titles
  let chosen = pageTargets.find((t) => {
    try { return new URL(t.url).hostname.toLowerCase().includes(args.domain); } catch { return false; }
  }) || pageTargets[0];

  const domainOnly = (() => {
    try { return new URL(chosen.url).hostname; } catch { return 'unknown'; }
  })();

  console.log(`[attach-live] Attaching passively to domain=${domainOnly} for ${args.durationSec}s (anonymous metrics only)...`);

  const cdp = new CDPClient(chosen.webSocketDebuggerUrl);
  await cdp.connect();
  try {
    await cdp.send('Runtime.enable');
    await cdp.send('Performance.enable');

    const m0 = metricsToMap(await cdp.send('Performance.getMetrics'));
    await cdp.send('Runtime.evaluate', { expression: ANONYMOUS_COLLECTOR_START, returnByValue: true });

    await sleep(args.durationSec * 1000);

    const m1 = metricsToMap(await cdp.send('Performance.getMetrics'));
    const evalRes = await cdp.send('Runtime.evaluate', {
      expression: 'window.__LIVE_PERF_COLLECTOR ? window.__LIVE_PERF_COLLECTOR.finishAndRead() : null',
      returnByValue: true
    });

    const secMs = (k) => Number((((m1[k] || 0) - (m0[k] || 0)) * 1000).toFixed(3));
    const report = {
      capturedAt: new Date().toISOString(),
      port: args.port,
      durationSec: args.durationSec,
      domain: domainOnly,
      collector: evalRes?.result?.value || null,
      cdpDelta: {
        TaskDurationMs: secMs('TaskDuration'),
        ScriptDurationMs: secMs('ScriptDuration'),
        LayoutDurationMs: secMs('LayoutDuration'),
        RecalcStyleDurationMs: secMs('RecalcStyleDuration'),
        LayoutCount: Math.round((m1.LayoutCount || 0) - (m0.LayoutCount || 0)),
        RecalcStyleCount: Math.round((m1.RecalcStyleCount || 0) - (m0.RecalcStyleCount || 0))
      },
      cdpEnd: {
        JSHeapUsedMB: Number(((m1.JSHeapUsedSize || 0) / (1024 * 1024)).toFixed(2)),
        Nodes: Math.round(m1.Nodes || 0),
        JSEventListeners: Math.round(m1.JSEventListeners || 0)
      }
    };

    await fsp.mkdir(path.dirname(args.outJson), { recursive: true });
    await fsp.writeFile(args.outJson, JSON.stringify(report, null, 2), 'utf8');
    console.log(JSON.stringify(report, null, 2));
    console.log(`[attach-live] Saved anonymous telemetry -> ${args.outJson}`);
  } finally {
    cdp.close();
  }
}

main().catch((err) => {
  console.error('[attach-live] ERROR:', err.message);
  process.exit(1);
});
