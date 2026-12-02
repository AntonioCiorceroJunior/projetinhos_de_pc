(() => {
  'use strict';

  const DEFAULT_SETTINGS = Object.freeze({
    containTurns: false,
    isolateSidebar: false,
    reduceAnimations: false,
    stabilizeScroll: false,
    slimCodeBlocks: false,
    realtimeHud: false
  });

  const ATTR_MAP = Object.freeze({
    containTurns: 'data-cgpt-perf-turns',
    isolateSidebar: 'data-cgpt-perf-sidebar',
    reduceAnimations: 'data-cgpt-perf-anim',
    stabilizeScroll: 'data-cgpt-perf-scroll',
    slimCodeBlocks: 'data-cgpt-perf-code'
  });

  let currentSettings = { ...DEFAULT_SETTINGS };

  // --- Optional Realtime Telemetry HUD (isolated Shadow DOM) ---
  const hud = {
    active: false,
    host: null,
    els: null,
    rafId: 0,
    slowTimerId: 0,
    observer: null,
    lastFrameTs: null,
    frameDeltas: [],
    frameCountWindow: 0,
    windowStartTs: 0,
    longTaskTimestamps: []
  };

  function percentile(sorted, p) {
    if (!sorted.length) return 0;
    const idx = (p / 100) * (sorted.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  }

  function mountHudDom() {
    if (hud.host) return;
    const parent = document.documentElement || document.body;
    if (!parent) return;

    const host = document.createElement('div');
    host.id = 'cgpt-perf-guard-hud-host';
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
        position: fixed !important;
        bottom: 12px !important;
        right: 12px !important;
        z-index: 2147483647 !important;
        pointer-events: auto !important;
        display: block !important;
        contain: layout style paint;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      }
      .hud-card {
        background: rgba(15, 17, 23, 0.92);
        color: #e7ebf3;
        border: 1px solid rgba(16, 163, 127, 0.45);
        border-radius: 10px;
        padding: 8px 11px;
        font-size: 11px;
        line-height: 1.45;
        min-width: 210px;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
        font-variant-numeric: tabular-nums;
        user-select: none;
      }
      .hud-title {
        font-weight: 700;
        font-size: 10.5px;
        color: #10a37f;
        margin-bottom: 4px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        letter-spacing: 0.02em;
      }
      .hud-row {
        display: flex;
        justify-content: space-between;
        gap: 12px;
      }
      .hud-label {
        color: #98a2b3;
      }
      .hud-val {
        color: #f3f4f6;
        font-weight: 600;
      }
    `;

    const card = document.createElement('div');
    card.className = 'hud-card';
    card.innerHTML = `
      <div class="hud-title"><span>Perf Guard HUD</span><span>LOCAL</span></div>
      <div class="hud-row"><span class="hud-label">FPS</span><span class="hud-val" data-k="fps">--</span></div>
      <div class="hud-row"><span class="hud-label">rAF p95 / p99</span><span class="hud-val" data-k="raf">--</span></div>
      <div class="hud-row"><span class="hud-label">Long Tasks/min</span><span class="hud-val" data-k="lt">0</span></div>
      <div class="hud-row"><span class="hud-label">DOM Nodes</span><span class="hud-val" data-k="dom">--</span></div>
      <div class="hud-row"><span class="hud-label">JS Heap</span><span class="hud-val" data-k="heap">--</span></div>
    `;

    shadow.append(style, card);
    parent.appendChild(host);

    hud.host = host;
    hud.els = {
      fps: shadow.querySelector('[data-k="fps"]'),
      raf: shadow.querySelector('[data-k="raf"]'),
      lt: shadow.querySelector('[data-k="lt"]'),
      dom: shadow.querySelector('[data-k="dom"]'),
      heap: shadow.querySelector('[data-k="heap"]')
    };
  }

  function hudRafTick(ts) {
    if (!hud.active) return;
    if (hud.lastFrameTs !== null) {
      const dt = ts - hud.lastFrameTs;
      if (dt >= 0 && dt < 5000) {
        hud.frameDeltas.push(dt);
        if (hud.frameDeltas.length > 120) {
          hud.frameDeltas.shift();
        }
      }
    }
    hud.lastFrameTs = ts;
    hud.frameCountWindow++;
    hud.rafId = requestAnimationFrame(hudRafTick);
  }

  function updateHudDisplay() {
    if (!hud.active || !hud.els) return;
    const now = performance.now();
    const elapsedSec = Math.max(0.1, (now - hud.windowStartTs) / 1000);
    const fps = Math.round(hud.frameCountWindow / elapsedSec);
    hud.frameCountWindow = 0;
    hud.windowStartTs = now;

    const sorted = hud.frameDeltas.slice().sort((a, b) => a - b);
    const p95 = percentile(sorted, 95);
    const p99 = percentile(sorted, 99);

    const cutoff = now - 60000;
    while (hud.longTaskTimestamps.length && hud.longTaskTimestamps[0] < cutoff) {
      hud.longTaskTimestamps.shift();
    }

    const domCount = document.getElementsByTagName('*').length;
    const mem = performance.memory
      ? `${(performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1)} MiB`
      : 'n/a';

    hud.els.fps.textContent = String(fps);
    hud.els.raf.textContent = sorted.length ? `${p95.toFixed(1)} / ${p99.toFixed(1)} ms` : '--';
    hud.els.lt.textContent = String(hud.longTaskTimestamps.length);
    hud.els.dom.textContent = String(domCount);
    hud.els.heap.textContent = mem;
  }

  function startHud() {
    if (hud.active) return;
    hud.active = true;
    hud.lastFrameTs = null;
    hud.frameDeltas = [];
    hud.frameCountWindow = 0;
    hud.windowStartTs = performance.now();
    hud.longTaskTimestamps = [];

    mountHudDom();

    if (typeof PerformanceObserver !== 'undefined') {
      try {
        if (
          PerformanceObserver.supportedEntryTypes &&
          PerformanceObserver.supportedEntryTypes.includes('longtask')
        ) {
          hud.observer = new PerformanceObserver((list) => {
            if (!hud.active) return;
            const now = performance.now();
            for (const _entry of list.getEntries()) {
              hud.longTaskTimestamps.push(now);
            }
          });
          hud.observer.observe({ type: 'longtask', buffered: false });
        }
      } catch (_) {
        hud.observer = null;
      }
    }

    hud.rafId = requestAnimationFrame(hudRafTick);
    updateHudDisplay();
    hud.slowTimerId = window.setInterval(updateHudDisplay, 1000);
  }

  function stopHud() {
    if (!hud.active && !hud.host) return;
    hud.active = false;
    if (hud.rafId) {
      cancelAnimationFrame(hud.rafId);
      hud.rafId = 0;
    }
    if (hud.slowTimerId) {
      clearInterval(hud.slowTimerId);
      hud.slowTimerId = 0;
    }
    if (hud.observer) {
      try {
        hud.observer.disconnect();
      } catch (_) {}
      hud.observer = null;
    }
    if (hud.host) {
      try {
        hud.host.remove();
      } catch (_) {}
      hud.host = null;
    }
    hud.els = null;
    hud.lastFrameTs = null;
    hud.frameDeltas = [];
    hud.longTaskTimestamps = [];
  }

  // --- Root Attribute Application ---
  function applySettings(raw) {
    const next = {
      containTurns: Boolean(raw?.containTurns),
      isolateSidebar: Boolean(raw?.isolateSidebar),
      reduceAnimations: Boolean(raw?.reduceAnimations),
      stabilizeScroll: Boolean(raw?.stabilizeScroll),
      slimCodeBlocks: Boolean(raw?.slimCodeBlocks),
      realtimeHud: Boolean(raw?.realtimeHud)
    };
    currentSettings = next;

    const root = document.documentElement;
    if (root) {
      for (const [key, attr] of Object.entries(ATTR_MAP)) {
        if (next[key]) {
          if (root.getAttribute(attr) !== '1') {
            root.setAttribute(attr, '1');
          }
        } else if (root.hasAttribute(attr)) {
          root.removeAttribute(attr);
        }
      }
    }

    if (next.realtimeHud) {
      startHud();
    } else {
      stopHud();
    }
  }

  function init() {
    const hasStorage =
      typeof chrome !== 'undefined' &&
      chrome &&
      chrome.storage &&
      chrome.storage.local;

    if (!hasStorage) {
      applySettings(DEFAULT_SETTINGS);
      return;
    }

    try {
      chrome.storage.local.get(DEFAULT_SETTINGS, (items) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          applySettings(DEFAULT_SETTINGS);
          return;
        }
        applySettings(items || DEFAULT_SETTINGS);
      });

      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;
        const next = { ...currentSettings };
        let dirty = false;
        for (const key of Object.keys(DEFAULT_SETTINGS)) {
          if (Object.prototype.hasOwnProperty.call(changes, key)) {
            next[key] = Boolean(changes[key].newValue);
            dirty = true;
          }
        }
        if (dirty) {
          applySettings(next);
        }
      });
    } catch (_) {
      applySettings(DEFAULT_SETTINGS);
    }
  }

  init();
})();
