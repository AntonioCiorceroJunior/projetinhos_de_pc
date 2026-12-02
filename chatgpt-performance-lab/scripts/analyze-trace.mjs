#!/usr/bin/env node
/**
 * Trace & Frontend Forensics Analyzer
 * Usage: node scripts/analyze-trace.mjs [path-to-trace.json.gz]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const REPORTS_DIR = path.join(ROOT_DIR, 'reports');

const DEFAULT_TRACE = path.join(os.homedir(), 'OneDrive', 'Desktop', 'Trace-20261201T175425.json.gz');
const tracePath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_TRACE;

// ----------------------------- Helpers -----------------------------
const round = (n, d = 2) => (Number.isFinite(n) ? Number(n.toFixed(d)) : null);
const usToMs = (us) => us / 1000;
const bytesToMiB = (b) => b / (1024 * 1024);

function percentile(sorted, p) {
  if (!sorted.length) return null;
  if (sorted.length === 1) return sorted[0];
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function summarizeNumbers(arr) {
  if (!arr.length) {
    return { count: 0, sum: 0, min: null, p25: null, p50: null, p75: null, p95: null, p99: null, max: null, mean: null };
  }
  const s = [...arr].sort((a, b) => a - b);
  let sum = 0;
  for (const v of s) sum += v;
  return {
    count: s.length,
    sum: round(sum, 3),
    min: round(s[0], 3),
    p25: round(percentile(s, 25), 3),
    p50: round(percentile(s, 50), 3),
    p75: round(percentile(s, 75), 3),
    p95: round(percentile(s, 95), 3),
    p99: round(percentile(s, 99), 3),
    max: round(s[s.length - 1], 3),
    mean: round(sum / s.length, 3),
  };
}

function lowerBound(arr, target, getter) {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (getter(arr[mid]) < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function shortUrl(url) {
  if (!url) return '';
  const idx = url.indexOf('/assets/');
  if (idx !== -1) return url.slice(idx + '/assets/'.length);
  return url.length > 80 ? '...' + url.slice(-77) : url;
}

function redactSecret(str) {
  if (typeof str !== 'string') return str;
  return str.replace(/openai-bearer\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/g, 'openai-bearer.[REDACTED_JWT]');
}

function frameKey(cf) {
  const fn = cf?.functionName || '(anonymous)';
  const url = cf?.url || (cf?.codeType === 'other' ? cf?.functionName : '') || '(native/internal)';
  const line = cf?.lineNumber ?? -1;
  const col = cf?.columnNumber ?? -1;
  return `${url}|${line}|${col}|${fn}`;
}

function bundleKey(cf) {
  if (cf?.url) return cf.url;
  if (cf?.functionName && !cf.url) return `[native/v8] ${cf.functionName}`;
  return '(unknown)';
}

// ----------------------------- Load Trace -----------------------------
console.log(`Loading trace: ${tracePath}`);
const gzBuf = fs.readFileSync(tracePath);
const rawBuf = zlib.gunzipSync(gzBuf);
const trace = JSON.parse(rawBuf.toString('utf8'));
const events = trace.traceEvents || [];
const metadata = trace.metadata || {};

let traceMinTs = Infinity;
let traceMaxTs = -Infinity;
for (const e of events) {
  if (typeof e.ts === 'number' && e.ts > 0) {
    if (e.ts < traceMinTs) traceMinTs = e.ts;
    const end = e.ts + (e.dur || 0);
    if (end > traceMaxTs) traceMaxTs = end;
  }
}
const breadcrumbWindow = metadata?.modifications?.initialBreadcrumb?.window || null;
const refStartTs = breadcrumbWindow?.min ?? traceMinTs;
const refEndTs = breadcrumbWindow?.max ?? traceMaxTs;
const traceSpanMs = usToMs(refEndTs - refStartTs);

console.log(`Loaded ${events.length} events. Compressed: ${gzBuf.length} B, Raw: ${rawBuf.length} B, Span: ${round(traceSpanMs / 1000, 3)} s`);

// ----------------------------- 1. Process & Thread Inventory -----------------------------
const processNames = new Map();
const threadNames = new Map(); // pid:tid -> name
const threadEventCounts = new Map(); // pid:tid -> count
const processEventCounts = new Map(); // pid -> count
const processThreads = new Map(); // pid -> Set<tid>
const framesInBrowser = [];

for (const e of events) {
  const pid = e.pid;
  const tid = e.tid;
  if (e.name === 'process_name' && e.args?.name) {
    processNames.set(pid, e.args.name);
  } else if (e.name === 'thread_name' && e.args?.name) {
    threadNames.set(`${pid}:${tid}`, e.args.name);
  } else if (e.name === 'TracingStartedInBrowser' && Array.isArray(e.args?.data?.frames)) {
    for (const f of e.args.data.frames) framesInBrowser.push(f);
  }
  if (pid !== undefined) {
    processEventCounts.set(pid, (processEventCounts.get(pid) || 0) + 1);
    if (!processThreads.has(pid)) processThreads.set(pid, new Set());
    if (tid !== undefined) {
      processThreads.get(pid).add(tid);
      const pt = `${pid}:${tid}`;
      threadEventCounts.set(pt, (threadEventCounts.get(pt) || 0) + 1);
    }
  }
}

const processesInventory = [...processEventCounts.entries()]
  .sort((a, b) => b[1] - a[1])
  .map(([pid, evCount]) => {
    const tids = [...(processThreads.get(pid) || [])].map((tid) => ({
      tid,
      threadName: threadNames.get(`${pid}:${tid}`) || '(unnamed)',
      eventCount: threadEventCounts.get(`${pid}:${tid}`) || 0,
    })).sort((a, b) => b.eventCount - a.eventCount);
    return {
      pid,
      processName: processNames.get(pid) || '(unnamed)',
      eventCount: evCount,
      threadCount: tids.length,
      threads: tids,
    };
  });

// ----------------------------- 2. CPU Profiles (`Profile` + `ProfileChunk`) -----------------------------
const profilesMap = new Map(); // `${pid}:${id}` -> { key, pid, profileTid, id, startTime, ts, nodes: Map, samples: [], chunkTids: Set, chunkCount }

for (const e of events) {
  if (e.name === 'Profile') {
    const key = `${e.pid}:${e.id}`;
    profilesMap.set(key, {
      key,
      pid: e.pid,
      profileTid: e.tid,
      id: e.id,
      ts: e.ts,
      startTime: e.args?.data?.startTime ?? e.ts,
      source: e.args?.data?.source,
      nodes: new Map(),
      samples: [],
      curTime: e.args?.data?.startTime ?? e.ts,
      chunkCount: 0,
      chunkTids: new Set(),
    });
  }
}

for (const e of events) {
  if (e.name === 'ProfileChunk') {
    const key = `${e.pid}:${e.id}`;
    const prof = profilesMap.get(key);
    if (!prof) continue;
    prof.chunkCount++;
    prof.chunkTids.add(e.tid);
    const data = e.args?.data || {};
    const cp = data.cpuProfile || {};
    if (Array.isArray(cp.nodes)) {
      for (const n of cp.nodes) {
        prof.nodes.set(n.id, n);
      }
    }
    const sIds = cp.samples || [];
    const tds = data.timeDeltas || [];
    const lines = data.lines || [];
    const cols = data.columns || [];
    for (let i = 0; i < sIds.length; i++) {
      const delta = tds[i] ?? 0;
      prof.curTime += delta;
      prof.samples.push({
        ts: prof.curTime,
        delta,
        nodeId: sIds[i],
        line: lines[i],
        col: cols[i],
      });
    }
  }
}

// Helper to compute Self/Total over a slice of samples for a given profile
function aggregateCpuSamples(prof, sampleList) {
  let totalUs = 0;
  let activeUs = 0;
  let idleUs = 0;
  let programUs = 0;
  let gcUs = 0;

  const fnSelf = new Map(); // frameKey -> { key, functionName, url, lineNumber, columnNumber, codeType, selfUs, totalUs, sampleHits }
  const fnTotal = new Map();
  const urlSelf = new Map();
  const urlTotal = new Map();

  for (const samp of sampleList) {
    const d = samp.delta;
    totalUs += d;
    const leaf = prof.nodes.get(samp.nodeId);
    if (!leaf) continue;
    const leafCf = leaf.callFrame || {};
    const leafName = leafCf.functionName || '';
    if (leafName === '(idle)') idleUs += d;
    else {
      activeUs += d;
      if (leafName === '(program)') programUs += d;
      else if (leafName === '(garbage collector)') gcUs += d;
    }

    const fkLeaf = frameKey(leafCf);
    if (!fnSelf.has(fkLeaf)) {
      fnSelf.set(fkLeaf, {
        key: fkLeaf,
        functionName: leafCf.functionName || '(anonymous)',
        url: leafCf.url || '',
        lineNumber: leafCf.lineNumber ?? null,
        columnNumber: leafCf.columnNumber ?? null,
        codeType: leafCf.codeType || '',
        selfUs: 0,
        hits: 0,
      });
    }
    const sEntry = fnSelf.get(fkLeaf);
    sEntry.selfUs += d;
    sEntry.hits++;

    const uLeaf = bundleKey(leafCf);
    urlSelf.set(uLeaf, (urlSelf.get(uLeaf) || 0) + d);

    // Walk up parent chain, deduplicating frameKeys and bundleUrls per sample
    const seenFrames = new Set();
    const seenUrls = new Set();
    let cur = leaf;
    let guard = 0;
    while (cur && guard++ < 512) {
      const cf = cur.callFrame || {};
      const fk = frameKey(cf);
      if (!seenFrames.has(fk)) {
        seenFrames.add(fk);
        if (!fnTotal.has(fk)) {
          fnTotal.set(fk, {
            key: fk,
            functionName: cf.functionName || '(anonymous)',
            url: cf.url || '',
            lineNumber: cf.lineNumber ?? null,
            columnNumber: cf.columnNumber ?? null,
            codeType: cf.codeType || '',
            totalUs: 0,
            hits: 0,
          });
        }
        const tEntry = fnTotal.get(fk);
        tEntry.totalUs += d;
        tEntry.hits++;
      }
      const bu = bundleKey(cf);
      if (!seenUrls.has(bu)) {
        seenUrls.add(bu);
        urlTotal.set(bu, (urlTotal.get(bu) || 0) + d);
      }
      cur = cur.parent ? prof.nodes.get(cur.parent) : null;
    }
  }

  return {
    sampleCount: sampleList.length,
    totalMs: round(usToMs(totalUs), 3),
    activeMs: round(usToMs(activeUs), 3),
    idleMs: round(usToMs(idleUs), 3),
    programMs: round(usToMs(programUs), 3),
    gcMs: round(usToMs(gcUs), 3),
    fnSelf,
    fnTotal,
    urlSelf,
    urlTotal,
  };
}

const mainProf = profilesMap.get('24104:0x1');
if (!mainProf) throw new Error('Missing main renderer CPU profile 24104:0x1');
mainProf.samples.sort((a, b) => a.ts - b.ts);

const globalCpu = aggregateCpuSamples(mainProf, mainProf.samples);

// Collect CrRendererMain RunTasks (24104:19704)
const mainRunTasks = events
  .filter((e) => e.name === 'RunTask' && e.pid === 24104 && e.tid === 19704 && e.ph === 'X')
  .sort((a, b) => a.ts - b.ts);

const longTasks = mainRunTasks
  .filter((e) => (e.dur || 0) >= 50000)
  .sort((a, b) => b.dur - a.dur);

// Samples inside the 206 Long Tasks
const longTaskSamples = [];
const perLongTaskStats = [];
const bundleLongTaskTouch = new Map(); // url -> { tasksTouched, tasksWithSelf, sumTouchedTaskDurUs, selfUs, totalUs }

function ensureBundleLT(url) {
  if (!bundleLongTaskTouch.has(url)) {
    bundleLongTaskTouch.set(url, {
      url,
      tasksTouched: 0,
      tasksWithSelf: 0,
      sumTouchedTaskDurUs: 0,
      selfUs: 0,
      totalUs: 0,
    });
  }
  return bundleLongTaskTouch.get(url);
}

// Pre-index trace events by timestamp on 24104:19704 for fast correlation with Top 15 Long Tasks
const mainThreadEvents = events
  .filter((e) => e.pid === 24104 && e.tid === 19704 && e.name !== 'RunTask' && e.name !== 'ProfileChunk' && e.name !== 'UpdateCounters')
  .sort((a, b) => a.ts - b.ts);

const majorGCEvents = events.filter((e) => e.name === 'MajorGC' && e.pid === 24104).sort((a, b) => a.ts - b.ts);
const minorGCEvents = events.filter((e) => e.name === 'MinorGC' && e.pid === 24104).sort((a, b) => a.ts - b.ts);
const layoutEvents = events.filter((e) => e.name === 'Layout' && e.pid === 24104).sort((a, b) => a.ts - b.ts);
const updateLayoutTreeEvents = events.filter((e) => e.name === 'UpdateLayoutTree' && e.pid === 24104).sort((a, b) => a.ts - b.ts);
const resourceReceivedDataAll = events.filter((e) => e.name === 'ResourceReceivedData').sort((a, b) => a.ts - b.ts);

for (let idx = 0; idx < longTasks.length; idx++) {
  const lt = longTasks[idx];
  const start = lt.ts;
  const end = lt.ts + lt.dur;
  let lo = lowerBound(mainProf.samples, start, (s) => s.ts);
  const taskSamples = [];
  while (lo < mainProf.samples.length && mainProf.samples[lo].ts <= end) {
    taskSamples.push(mainProf.samples[lo]);
    longTaskSamples.push(mainProf.samples[lo]);
    lo++;
  }

  const agg = aggregateCpuSamples(mainProf, taskSamples);
  for (const [u, us] of agg.urlTotal.entries()) {
    const b = ensureBundleLT(u);
    b.tasksTouched++;
    b.sumTouchedTaskDurUs += lt.dur;
    b.totalUs += us;
  }
  for (const [u, us] of agg.urlSelf.entries()) {
    const b = ensureBundleLT(u);
    b.tasksWithSelf++;
    b.selfUs += us;
  }

  if (idx < 15) {
    // Find overlapping notable events on 24104:19704 or GC/Layout
    const overlappingCounts = new Map();
    let ei = lowerBound(mainThreadEvents, start, (x) => x.ts);
    while (ei < mainThreadEvents.length && mainThreadEvents[ei].ts <= end) {
      const ev = mainThreadEvents[ei];
      overlappingCounts.set(ev.name, (overlappingCounts.get(ev.name) || 0) + 1);
      ei++;
    }
    const topSelfFns = [...agg.fnSelf.values()]
      .sort((a, b) => b.selfUs - a.selfUs)
      .slice(0, 6)
      .map((f) => ({
        functionName: f.functionName,
        url: shortUrl(f.url) || f.url,
        line: f.lineNumber,
        col: f.columnNumber,
        selfMs: round(usToMs(f.selfUs), 2),
      }));
    const topTotalFns = [...agg.fnTotal.values()]
      .filter((f) => f.functionName !== '(root)')
      .sort((a, b) => b.totalUs - a.totalUs)
      .slice(0, 8)
      .map((f) => ({
        functionName: f.functionName,
        url: shortUrl(f.url) || f.url,
        line: f.lineNumber,
        col: f.columnNumber,
        totalMs: round(usToMs(f.totalUs), 2),
      }));

    // Build dominant call stack (follow heaviest child from root)
    const leafSamples = [...agg.fnSelf.values()].sort((a, b) => b.selfUs - a.selfUs);
    // Reconstruct path for top 1 self sample node inside this task
    const nodeSelfMap = new Map();
    for (const s of taskSamples) nodeSelfMap.set(s.nodeId, (nodeSelfMap.get(s.nodeId) || 0) + s.delta);
    let hottestNodeId = null;
    let hottestNodeUs = -1;
    for (const [nid, us] of nodeSelfMap.entries()) {
      const cf = mainProf.nodes.get(nid)?.callFrame;
      if (cf?.functionName === '(program)' || cf?.functionName === '(idle)') continue;
      if (us > hottestNodeUs) {
        hottestNodeUs = us;
        hottestNodeId = nid;
      }
    }
    if (hottestNodeId === null && nodeSelfMap.size > 0) {
      hottestNodeId = [...nodeSelfMap.entries()].sort((a, b) => b[1] - a[1])[0][0];
      hottestNodeUs = nodeSelfMap.get(hottestNodeId);
    }
    const hotStack = [];
    let cur = hottestNodeId ? mainProf.nodes.get(hottestNodeId) : null;
    let g = 0;
    while (cur && g++ < 30) {
      const cf = cur.callFrame || {};
      if (cf.functionName !== '(root)') {
        hotStack.push(`${cf.functionName || '(anon)'} @ ${shortUrl(cf.url) || '(native)'}:${cf.lineNumber ?? '?'}:${cf.columnNumber ?? '?'}`);
      }
      cur = cur.parent ? mainProf.nodes.get(cur.parent) : null;
    }

    perLongTaskStats.push({
      rank: idx + 1,
      ts: lt.ts,
      relStartMs: round(usToMs(lt.ts - refStartTs), 2),
      durMs: round(usToMs(lt.dur), 2),
      tdurMs: lt.tdur != null ? round(usToMs(lt.tdur), 2) : null,
      cpuSampleCount: taskSamples.length,
      cpuSampledMs: agg.totalMs,
      activeCpuMs: agg.activeMs,
      programMs: agg.programMs,
      gcCpuMs: agg.gcMs,
      topSelfFunctions: topSelfFns,
      topTotalFunctions: topTotalFns,
      hottestLeafStack: {
        leafSelfMs: round(usToMs(hottestNodeUs), 2),
        stackLeafToRoot: hotStack,
      },
      overlappingEvents: Object.fromEntries(
        [...overlappingCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)
      ),
    });
  }
}

const longTaskCpu = aggregateCpuSamples(mainProf, longTaskSamples);

// Format Top 30 functions (Global Self, Global Total, LongTask Self, LongTask Total)
function formatTopFns(fnMap, sortKey, limit = 30, includeRoot = false) {
  return [...fnMap.values()]
    .filter((f) => includeRoot || f.functionName !== '(root)')
    .sort((a, b) => b[sortKey] - a[sortKey])
    .slice(0, limit)
    .map((f, i) => ({
      rank: i + 1,
      functionName: f.functionName,
      url: f.url,
      shortUrl: shortUrl(f.url) || f.url,
      lineNumber: f.lineNumber,
      columnNumber: f.columnNumber,
      codeType: f.codeType,
      ms: round(usToMs(f[sortKey]), 2),
      hits: f.hits,
    }));
}

// Merge Self + Total by bundle URL (Global + LongTask)
const allBundleUrls = new Set([
  ...globalCpu.urlTotal.keys(),
  ...globalCpu.urlSelf.keys(),
  ...bundleLongTaskTouch.keys(),
]);

const bundleAttribution = [...allBundleUrls]
  .filter((u) => u !== '(root)')
  .map((url) => {
    const ltInfo = bundleLongTaskTouch.get(url) || { tasksTouched: 0, tasksWithSelf: 0, sumTouchedTaskDurUs: 0, selfUs: 0, totalUs: 0 };
    const gSelf = globalCpu.urlSelf.get(url) || 0;
    const gTotal = globalCpu.urlTotal.get(url) || 0;
    return {
      url,
      shortUrl: shortUrl(url) || url,
      globalSelfMs: round(usToMs(gSelf), 2),
      globalTotalMs: round(usToMs(gTotal), 2),
      globalSelfPctOfActive: globalCpu.activeMs > 0 ? round((usToMs(gSelf) / globalCpu.activeMs) * 100, 2) : 0,
      globalTotalPctOfActive: globalCpu.activeMs > 0 ? round((usToMs(gTotal) / globalCpu.activeMs) * 100, 2) : 0,
      longTasksTouchedCount: ltInfo.tasksTouched,
      longTasksWithSelfCount: ltInfo.tasksWithSelf,
      sumFullDurOfTouchedLongTasksMs: round(usToMs(ltInfo.sumTouchedTaskDurUs), 2),
      longTaskSelfMs: round(usToMs(ltInfo.selfUs), 2),
      longTaskTotalMs: round(usToMs(ltInfo.totalUs), 2),
    };
  })
  .sort((a, b) => b.globalTotalMs - a.globalTotalMs);

// ----------------------------- 3. Public Asset Inspection (Safe HTTP GET) -----------------------------
const topHttpBundles = bundleAttribution
  .filter((b) => b.url.startsWith('https://chatgpt.com/cdn/assets/'))
  .sort((a, b) => b.globalSelfMs - a.globalSelfMs);

// Ensure 403331.d4ee45f908.js is first, followed by top 3 other bundles by Self-Time, plus 116124 and 982306
const targetBundles = [];
const target403331 = topHttpBundles.find((b) => b.url.includes('403331.d4ee45f908.js'));
if (target403331) targetBundles.push(target403331.url);
for (const b of topHttpBundles) {
  if (!targetBundles.includes(b.url) && targetBundles.length < 4) targetBundles.push(b.url);
}
for (const extra of ['116124.92fc9930ca.js', '982306.59d361d113.js']) {
  const found = bundleAttribution.find((b) => b.url.includes(extra));
  if (found && !targetBundles.includes(found.url)) targetBundles.push(found.url);
}

const publicAssetInspection = [];
for (const bundleUrl of targetBundles) {
  const entry = {
    url: bundleUrl,
    shortUrl: shortUrl(bundleUrl),
    status: null,
    contentType: null,
    byteLength: null,
    error: null,
    snippets: [],
  };
  try {
    const resp = await fetch(bundleUrl, { method: 'GET', credentials: 'omit' });
    entry.status = resp.status;
    entry.contentType = resp.headers.get('content-type');
    if (resp.ok && entry.contentType && /javascript|ecmascript|text/i.test(entry.contentType)) {
      const code = await resp.text();
      entry.byteLength = Buffer.byteLength(code, 'utf8');
      const lines = code.split('\n');
      entry.lineCount = lines.length;

      // Top 6 functions by Self-Time + top 4 by Total-Time + top 2 by LongTask Total-Time in this bundle
      const selfFns = [...globalCpu.fnSelf.values()]
        .filter((f) => f.url === bundleUrl && f.lineNumber != null && f.columnNumber != null)
        .sort((a, b) => b.selfUs - a.selfUs)
        .slice(0, 6);
      const totalFns = [...globalCpu.fnTotal.values()]
        .filter((f) => f.url === bundleUrl && f.lineNumber != null && f.columnNumber != null)
        .sort((a, b) => b.totalUs - a.totalUs)
        .slice(0, 4);
      const ltTotalFns = [...longTaskCpu.fnTotal.values()]
        .filter((f) => f.url === bundleUrl && f.lineNumber != null && f.columnNumber != null)
        .sort((a, b) => b.totalUs - a.totalUs)
        .slice(0, 3);
      const namedFns = [...globalCpu.fnTotal.values()]
        .filter((f) => f.url === bundleUrl && f.functionName === 'setSelection' && f.lineNumber != null)
        .sort((a, b) => b.totalUs - a.totalUs)
        .slice(0, 2);

      const seenLoc = new Set();
      const picked = [];
      for (const f of [...selfFns, ...totalFns, ...ltTotalFns, ...namedFns]) {
        const loc = `${f.lineNumber}:${f.columnNumber}`;
        if (seenLoc.has(loc)) continue;
        seenLoc.add(loc);
        picked.push(f);
      }

      for (const f of picked) {
        const lineText = lines[f.lineNumber] ?? '';
        const col = f.columnNumber;
        const start = Math.max(0, col - 300);
        const end = Math.min(lineText.length, col + 300);
        const gSelf = globalCpu.fnSelf.get(f.key)?.selfUs || 0;
        const gTot = globalCpu.fnTotal.get(f.key)?.totalUs || 0;
        entry.snippets.push({
          functionName: f.functionName,
          lineNumberZeroBased: f.lineNumber,
          columnNumberZeroBased: f.columnNumber,
          globalSelfMs: round(usToMs(gSelf), 2),
          globalTotalMs: round(usToMs(gTot), 2),
          snippet: lineText.slice(start, end),
          offsetInSnippet: col - start,
        });
      }
    } else {
      entry.error = `HTTP ${resp.status} (${entry.contentType})`;
    }
  } catch (err) {
    entry.error = String(err?.message || err);
  }
  publicAssetInspection.push(entry);
}

// ----------------------------- 4. Network & 235-Chunk Request Forensics -----------------------------
const networkEventNameMatches = new Map();
const requestsById = new Map();
const wsEventsByIdentifier = new Map();

for (const e of events) {
  if (/Resource|Network|Socket|Stream|Data|Fetch|SSE|Event/i.test(e.name)) {
    networkEventNameMatches.set(e.name, (networkEventNameMatches.get(e.name) || 0) + 1);
  }
  const rid = e.args?.data?.requestId;
  if (rid) {
    if (!requestsById.has(rid)) requestsById.set(rid, []);
    requestsById.get(rid).push(e);
  }
  if (/^WebSocket/.test(e.name) && e.args?.data?.identifier != null) {
    const id = e.args.data.identifier;
    if (!wsEventsByIdentifier.has(id)) wsEventsByIdentifier.set(id, []);
    wsEventsByIdentifier.get(id).push(e);
  }
}

const requestsSummary = [];
for (const [rid, evs] of requestsById.entries()) {
  evs.sort((a, b) => a.ts - b.ts);
  const send = evs.find((x) => x.name === 'ResourceSendRequest');
  const resp = evs.find((x) => x.name === 'ResourceReceiveResponse');
  const fin = evs.find((x) => x.name === 'ResourceFinish');
  const dataEvs = evs.filter((x) => x.name === 'ResourceReceivedData');
  const totalEncoded = dataEvs.reduce((acc, x) => acc + (x.args?.data?.encodedDataLength || 0), 0);
  requestsSummary.push({
    requestId: rid,
    eventNames: [...new Set(evs.map((x) => x.name))],
    url: send?.args?.data?.url || null,
    method: send?.args?.data?.requestMethod || null,
    resourceType: send?.args?.data?.resourceType || null,
    priority: send?.args?.data?.priority || null,
    statusCode: resp?.args?.data?.statusCode ?? null,
    mimeType: resp?.args?.data?.mimeType ?? null,
    protocol: resp?.args?.data?.protocol ?? null,
    chunkCount: dataEvs.length,
    totalEncodedDataLength: totalEncoded,
    decodedBodyLength: fin?.args?.data?.decodedBodyLength ?? null,
    didFail: fin?.args?.data?.didFail ?? null,
    firstEventRelMs: round(usToMs(evs[0].ts - refStartTs), 2),
    lastEventRelMs: round(usToMs(evs[evs.length - 1].ts - refStartTs), 2),
    durationMs: send && fin ? round(usToMs(fin.ts - send.ts), 2) : round(usToMs(evs[evs.length - 1].ts - evs[0].ts), 2),
  });
}

// Detailed forensics of 24104.3708 (the 235-chunk request)
const droppedFrames = events.filter((e) => e.name === 'DroppedFrame').sort((a, b) => a.ts - b.ts);
const longTasksSortedByTs = [...longTasks].sort((a, b) => a.ts - b.ts);

const evs3708 = (requestsById.get('24104.3708') || []).sort((a, b) => a.ts - b.ts);
const interChunkMs = [];
const chunkSizes = [];
for (let i = 0; i < evs3708.length; i++) {
  chunkSizes.push(evs3708[i].args?.data?.encodedDataLength || 0);
  if (i > 0) interChunkMs.push(usToMs(evs3708[i].ts - evs3708[i - 1].ts));
}

// Correlation of each chunk with RunTask >= 50ms and DroppedFrame within ±100ms
const WIN_US = 100000;
let chunksNearLongTaskStart = 0;
let chunksPrecedingLongTaskStart0to100ms = 0;
let chunksFollowingLongTaskStart0to100ms = 0;
let chunksOverlappingLongTaskWindow = 0; // chunk.ts in [lt.ts - 100ms, lt.ts + lt.dur + 100ms]
let chunksStrictlyInsideLongTask = 0;
let chunksNearDroppedFrame = 0;
let chunksSmall = 0; // <= 200 B
let chunksLarge = 0; // > 200 B
let largeChunksOverlappingLT = 0;
let smallChunksOverlappingLT = 0;
const lagChunkToNextLongTaskMs = [];

// Also check immediate RunTask containing or within +20ms after each chunk
let chunksInsideAnyRunTask = 0;
const chunkRunTaskDursMs = [];

for (const ch of evs3708) {
  const sz = ch.args?.data?.encodedDataLength || 0;
  if (sz <= 200) chunksSmall++;
  else chunksLarge++;

  // Check LongTask start within ±100ms
  let nearStart = false;
  let preStart = false;
  let postStart = false;
  let overlapWin = false;
  let strictInside = false;
  let minPositiveLagUs = Infinity;
  for (const lt of longTasksSortedByTs) {
    const diff = lt.ts - ch.ts; // positive => LongTask starts AFTER chunk
    if (Math.abs(diff) <= WIN_US) nearStart = true;
    if (diff >= 0 && diff <= WIN_US) {
      preStart = true;
      if (diff < minPositiveLagUs) minPositiveLagUs = diff;
    } else if (diff < 0 && diff >= -WIN_US) {
      postStart = true;
    }
    if (ch.ts >= lt.ts - WIN_US && ch.ts <= lt.ts + lt.dur + WIN_US) overlapWin = true;
    if (ch.ts >= lt.ts && ch.ts <= lt.ts + lt.dur) strictInside = true;
    if (lt.ts > ch.ts + WIN_US) break;
  }
  if (nearStart) chunksNearLongTaskStart++;
  if (preStart) {
    chunksPrecedingLongTaskStart0to100ms++;
    lagChunkToNextLongTaskMs.push(usToMs(minPositiveLagUs));
  }
  if (postStart) chunksFollowingLongTaskStart0to100ms++;
  if (overlapWin) {
    chunksOverlappingLongTaskWindow++;
    if (sz <= 200) smallChunksOverlappingLT++;
    else largeChunksOverlappingLT++;
  }
  if (strictInside) chunksStrictlyInsideLongTask++;

  // DroppedFrame within ±100ms
  let di = lowerBound(droppedFrames, ch.ts - WIN_US, (d) => d.ts);
  if (di < droppedFrames.length && droppedFrames[di].ts <= ch.ts + WIN_US) {
    chunksNearDroppedFrame++;
  }

  // Enclosing RunTask on 24104:19704
  let ri = lowerBound(mainRunTasks, ch.ts, (r) => r.ts);
  if (ri > 0) {
    const prev = mainRunTasks[ri - 1];
    if (ch.ts >= prev.ts && ch.ts <= prev.ts + prev.dur) {
      chunksInsideAnyRunTask++;
      chunkRunTaskDursMs.push(usToMs(prev.dur));
    }
  }
}

// Compute union coverage of [lt.ts - 100ms, lt.ts + lt.dur + 100ms] over trace span for baseline comparison
function unionCoverageMs(intervals) {
  if (!intervals.length) return 0;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [cs, ce] = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const [s, e] = sorted[i];
    if (s <= ce) ce = Math.max(ce, e);
    else {
      total += ce - cs;
      cs = s;
      ce = e;
    }
  }
  total += ce - cs;
  return usToMs(total);
}

const ltWindowUnionMs = unionCoverageMs(longTasksSortedByTs.map((lt) => [lt.ts - WIN_US, lt.ts + lt.dur + WIN_US]));
const dfWindowUnionMs = unionCoverageMs(droppedFrames.map((d) => [d.ts - WIN_US, d.ts + WIN_US]));

const wsSummary = [];
for (const [id, evs] of wsEventsByIdentifier.entries()) {
  evs.sort((a, b) => a.ts - b.ts);
  const createEv = evs.find((x) => x.name === 'WebSocketCreate');
  const destroyEv = evs.find((x) => x.name === 'WebSocketDestroy');
  const sends = evs.filter((x) => x.name === 'WebSocketSend');
  const recvs = evs.filter((x) => x.name === 'WebSocketReceive');
  wsSummary.push({
    identifier: id,
    url: createEv?.args?.data?.url || '(pre-existing before trace start)',
    protocol: redactSecret(createEv?.args?.data?.webSocketProtocol || null),
    eventCounts: {
      send: sends.length,
      receive: recvs.length,
      create: createEv ? 1 : 0,
      destroy: destroyEv ? 1 : 0,
    },
    sendBytes: sends.reduce((a, x) => a + (x.args?.data?.dataLength || 0), 0),
    receiveBytes: recvs.reduce((a, x) => a + (x.args?.data?.dataLength || 0), 0),
    firstRelMs: round(usToMs(evs[0].ts - refStartTs), 2),
    lastRelMs: round(usToMs(evs[evs.length - 1].ts - refStartTs), 2),
  });
}

// ----------------------------- 5. Frame Pipeline & 239 Hz Budget -----------------------------
const prBegins = [];
const prOpenQueues = new Map(); // key -> array of open begin events
const prCompletedPairs = [];
for (const e of events) {
  if (e.name !== 'PipelineReporter') continue;
  const k = `${e.pid}:${e.id2?.local || e.id}`;
  if (e.ph === 'b') {
    prBegins.push(e);
    if (!prOpenQueues.has(k)) prOpenQueues.set(k, []);
    prOpenQueues.get(k).push(e);
  } else if (e.ph === 'e') {
    const q = prOpenQueues.get(k);
    if (q && q.length > 0) {
      const b = q.shift();
      prCompletedPairs.push({ begin: b, end: e });
    }
  }
}

const prDursMs = prCompletedPairs.map((p) => usToMs(p.end.ts - p.begin.ts));
const prByHost = new Map();
const prStates = new Map();
const prCauses = {
  affects_smoothness: 0,
  has_main_animation: 0,
  has_compositor_animation: 0,
  has_high_latency: 0,
  has_smooth_input_main: 0,
  has_missing_content: 0,
  checkerboarded_needs_raster: 0,
  checkerboarded_needs_record: 0,
};
const prScrollStates = new Map();
const prFrameTypes = new Map();

// Also track hostId=2 (ChatGPT renderer) specifically
const prHost2States = new Map();
const prHost2Causes = { ...prCauses };
let prHost2Count = 0;

for (const b of prBegins) {
  const fr = b.args?.frame_reporter;
  if (!fr) continue;
  const hostId = fr.layer_tree_host_id ?? 'unknown';
  prByHost.set(hostId, (prByHost.get(hostId) || 0) + 1);
  prStates.set(fr.state, (prStates.get(fr.state) || 0) + 1);
  prScrollStates.set(fr.scroll_state, (prScrollStates.get(fr.scroll_state) || 0) + 1);
  prFrameTypes.set(fr.frame_type || 'NORMAL', (prFrameTypes.get(fr.frame_type || 'NORMAL') || 0) + 1);
  for (const k of Object.keys(prCauses)) {
    if (fr[k]) prCauses[k]++;
  }
  if (hostId === 2) {
    prHost2Count++;
    prHost2States.set(fr.state, (prHost2States.get(fr.state) || 0) + 1);
    for (const k of Object.keys(prHost2Causes)) {
      if (fr[k]) prHost2Causes[k]++;
    }
  }
}

// Helper for paired b/e events
function analyzePairedEvents(name) {
  const map = new Map();
  let singles = 0;
  const xDurs = [];
  const iCount = [];
  for (const e of events) {
    if (e.name !== name) continue;
    if (e.ph === 'X') {
      xDurs.push(usToMs(e.dur || 0));
    } else if (e.ph === 'I') {
      iCount.push(e);
    } else if (e.ph === 'b' || e.ph === 'e') {
      const k = `${e.pid}:${e.id2?.local || e.id || ''}`;
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(e);
    }
  }
  const pairDurs = [];
  for (const arr of map.values()) {
    arr.sort((a, b) => a.ts - b.ts);
    for (let i = 0; i + 1 < arr.length; i++) {
      if (arr[i].ph === 'b' && arr[i + 1].ph === 'e') {
        pairDurs.push(usToMs(arr[i + 1].ts - arr[i].ts));
        i++;
      } else {
        singles++;
      }
    }
    if (arr.length % 2 === 1) singles++;
  }
  return {
    totalEvents: xDurs.length + iCount.length + map.size * 2, // approximate raw
    instantCount: iCount.length,
    completeXStatsMs: summarizeNumbers(xDurs),
    pairedBEStatsMs: summarizeNumbers(pairDurs),
    unpairedCount: singles,
  };
}

// DroppedFrame breakdown
const droppedByTree = new Map();
let droppedPartial = 0;
for (const d of droppedFrames) {
  const tid = d.args?.layerTreeId ?? 'unknown';
  droppedByTree.set(tid, (droppedByTree.get(tid) || 0) + 1);
  if (d.args?.hasPartialUpdate) droppedPartial++;
}

// Bucket CrRendererMain RunTask against 4.18ms (239Hz), 8.33ms (120Hz), 16.67ms (60Hz), 50ms (Long Task)
const runTaskDursMs = mainRunTasks.map((e) => usToMs(e.dur || 0));
const buckets = [
  { label: '<= 4.18 ms (within 239 Hz budget)', maxExclusive: null, check: (d) => d <= 4.1841, count: 0, totalMs: 0 },
  { label: '(4.18, 8.33] ms (exceeds 239 Hz, within 120 Hz)', check: (d) => d > 4.1841 && d <= 8.3333, count: 0, totalMs: 0 },
  { label: '(8.33, 16.67] ms (exceeds 120 Hz, within 60 Hz)', check: (d) => d > 8.3333 && d <= 16.6667, count: 0, totalMs: 0 },
  { label: '(16.67, 50.00) ms (exceeds 60 Hz, sub-LongTask)', check: (d) => d > 16.6667 && d < 50.0, count: 0, totalMs: 0 },
  { label: '>= 50.00 ms (Long Task)', check: (d) => d >= 50.0, count: 0, totalMs: 0 },
];
let totalRunTaskMs = 0;
for (const d of runTaskDursMs) {
  totalRunTaskMs += d;
  for (const b of buckets) {
    if (b.check(d)) {
      b.count++;
      b.totalMs += d;
      break;
    }
  }
}
const runTaskBuckets = buckets.map((b) => ({
  label: b.label,
  count: b.count,
  pctOfTasks: round((b.count / mainRunTasks.length) * 100, 3),
  totalMs: round(b.totalMs, 2),
  pctOfTotalDuration: round((b.totalMs / totalRunTaskMs) * 100, 2),
}));

// ----------------------------- 6. Memory, DOM & Listeners Time Series (5s Buckets) -----------------------------
const counters24104 = events
  .filter((e) => e.name === 'UpdateCounters' && e.pid === 24104)
  .sort((a, b) => a.ts - b.ts);

const cppGcEvents24104 = events.filter((e) => e.pid === 24104 && e.name.startsWith('CppGC.'));
const incGcEvents24104 = events.filter((e) => e.pid === 24104 && e.name === 'V8.GC_MC_INCREMENTAL');

const numBuckets = Math.ceil(traceSpanMs / 5000);
const timeSeries5s = Array.from({ length: numBuckets }, (_, i) => ({
  bucketIndex: i,
  startSec: i * 5,
  endSec: (i + 1) * 5,
  samples: 0,
  heapMinMiB: Infinity,
  heapMaxMiB: -Infinity,
  heapSumMiB: 0,
  nodesMin: Infinity,
  nodesMax: -Infinity,
  nodesSum: 0,
  listenersMin: Infinity,
  listenersMax: -Infinity,
  listenersSum: 0,
  docsMin: Infinity,
  docsMax: -Infinity,
  majorGC: { count: 0, durMs: 0 },
  minorGC: { count: 0, durMs: 0 },
  v8IncGC: { count: 0, durMs: 0 },
  cppGC: { count: 0, durMs: 0 },
}));

const bucketForTs = (ts) => {
  const sec = usToMs(ts - refStartTs) / 1000;
  return Math.max(0, Math.min(numBuckets - 1, Math.floor(sec / 5)));
};

let peakHeapSample = { miB: -1, ts: 0, relSec: 0, nodes: 0, listeners: 0 };
let minHeapSample = { miB: Infinity, ts: 0, relSec: 0, nodes: 0, listeners: 0 };

for (const c of counters24104) {
  const d = c.args?.data || {};
  const b = timeSeries5s[bucketForTs(c.ts)];
  const miB = bytesToMiB(d.jsHeapSizeUsed || 0);
  b.samples++;
  b.heapMinMiB = Math.min(b.heapMinMiB, miB);
  b.heapMaxMiB = Math.max(b.heapMaxMiB, miB);
  b.heapSumMiB += miB;
  if (miB > peakHeapSample.miB) {
    peakHeapSample = { miB: round(miB, 2), ts: c.ts, relSec: round(usToMs(c.ts - refStartTs) / 1000, 2), nodes: d.nodes, listeners: d.jsEventListeners };
  }
  if (miB < minHeapSample.miB) {
    minHeapSample = { miB: round(miB, 2), ts: c.ts, relSec: round(usToMs(c.ts - refStartTs) / 1000, 2), nodes: d.nodes, listeners: d.jsEventListeners };
  }
  b.nodesMin = Math.min(b.nodesMin, d.nodes || 0);
  b.nodesMax = Math.max(b.nodesMax, d.nodes || 0);
  b.nodesSum += d.nodes || 0;
  b.listenersMin = Math.min(b.listenersMin, d.jsEventListeners || 0);
  b.listenersMax = Math.max(b.listenersMax, d.jsEventListeners || 0);
  b.listenersSum += d.jsEventListeners || 0;
  b.docsMin = Math.min(b.docsMin, d.documents || 0);
  b.docsMax = Math.max(b.docsMax, d.documents || 0);
}

for (const e of majorGCEvents) {
  const b = timeSeries5s[bucketForTs(e.ts)];
  b.majorGC.count++;
  b.majorGC.durMs += usToMs(e.dur || 0);
}
for (const e of minorGCEvents) {
  const b = timeSeries5s[bucketForTs(e.ts)];
  b.minorGC.count++;
  b.minorGC.durMs += usToMs(e.dur || 0);
}
for (const e of incGcEvents24104) {
  const b = timeSeries5s[bucketForTs(e.ts)];
  b.v8IncGC.count++;
  b.v8IncGC.durMs += usToMs(e.dur || 0);
}
for (const e of cppGcEvents24104) {
  const b = timeSeries5s[bucketForTs(e.ts)];
  b.cppGC.count++;
  b.cppGC.durMs += usToMs(e.dur || 0);
}

const formattedTimeSeries5s = timeSeries5s.map((b) => ({
  window: `${b.startSec}-${b.endSec}s`,
  startSec: b.startSec,
  endSec: b.endSec,
  counterSamples: b.samples,
  heapMinMiB: b.samples ? round(b.heapMinMiB, 2) : null,
  heapAvgMiB: b.samples ? round(b.heapSumMiB / b.samples, 2) : null,
  heapMaxMiB: b.samples ? round(b.heapMaxMiB, 2) : null,
  nodesAvg: b.samples ? Math.round(b.nodesSum / b.samples) : null,
  nodesMax: b.samples ? b.nodesMax : null,
  listenersAvg: b.samples ? Math.round(b.listenersSum / b.samples) : null,
  listenersMax: b.samples ? b.listenersMax : null,
  docsRange: b.samples ? `${b.docsMin}-${b.docsMax}` : null,
  majorGC: { count: b.majorGC.count, durMs: round(b.majorGC.durMs, 2) },
  minorGC: { count: b.minorGC.count, durMs: round(b.minorGC.durMs, 2) },
  v8IncGC: { count: b.v8IncGC.count, durMs: round(b.v8IncGC.durMs, 2) },
  cppGC: { count: b.cppGC.count, durMs: round(b.cppGC.durMs, 2) },
}));

const majorGcDetails = majorGCEvents.map((e, i) => ({
  index: i + 1,
  relSec: round(usToMs(e.ts - refStartTs) / 1000, 2),
  durMs: round(usToMs(e.dur || 0), 2),
  type: e.args?.type || '',
  beforeMiB: e.args?.usedHeapSizeBefore != null ? round(bytesToMiB(e.args.usedHeapSizeBefore), 2) : null,
  afterMiB: e.args?.usedHeapSizeAfter != null ? round(bytesToMiB(e.args.usedHeapSizeAfter), 2) : null,
  freedMiB:
    e.args?.usedHeapSizeBefore != null && e.args?.usedHeapSizeAfter != null
      ? round(bytesToMiB(e.args.usedHeapSizeBefore - e.args.usedHeapSizeAfter), 2)
      : null,
}));

// ----------------------------- 7. Reflows, Layers, GPU & Secondary Renderer -----------------------------
function analyzeReflowEvents(evs) {
  const durs = [];
  let withStackTrace = 0;
  const callerCounts = new Map();
  let dirtySum = 0;
  let dirtyCount = 0;
  let partialCount = 0;
  for (const e of evs) {
    durs.push(usToMs(e.dur || 0));
    const bd = e.args?.beginData || e.args?.data || {};
    if (bd.dirtyObjects != null) {
      dirtySum += bd.dirtyObjects;
      dirtyCount++;
    }
    if (bd.partialLayout) partialCount++;
    const st = bd.stackTrace;
    if (Array.isArray(st) && st.length > 0) {
      withStackTrace++;
      const top = st[0];
      const key = `${top.functionName || '(anon)'} @ ${shortUrl(top.url) || top.url || '(native)'}:${top.lineNumber}:${top.columnNumber}`;
      if (!callerCounts.has(key)) callerCounts.set(key, { caller: key, count: 0, totalDurMs: 0 });
      const c = callerCounts.get(key);
      c.count++;
      c.totalDurMs += usToMs(e.dur || 0);
    }
  }
  return {
    count: evs.length,
    withStackTrace,
    forcedReflowPct: evs.length ? round((withStackTrace / evs.length) * 100, 2) : 0,
    durStatsMs: summarizeNumbers(durs),
    avgDirtyObjects: dirtyCount ? round(dirtySum / dirtyCount, 2) : null,
    partialLayoutCount: partialCount,
    topCallers: [...callerCounts.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 15)
      .map((x) => ({ ...x, totalDurMs: round(x.totalDurMs, 2) })),
  };
}

const layoutAnalysis = analyzeReflowEvents(layoutEvents);
const updateLayoutTreeAnalysis = analyzeReflowEvents(updateLayoutTreeEvents);

// UpdateLayer forensics
const updateLayerEvs = events.filter((e) => e.name === 'UpdateLayer');
const ulPh = { X: 0, I: 0, other: 0 };
const ulDursMs = [];
const ulLayerIds = new Set();
const ulTreeIds = new Map();
const commitXEvents = events.filter((e) => e.name === 'Commit' && e.pid === 24104 && e.ph === 'X').sort((a, b) => a.ts - b.ts);
let ulInsideCommit = 0;
for (const e of updateLayerEvs) {
  if (e.ph === 'X') {
    ulPh.X++;
    ulDursMs.push(usToMs(e.dur || 0));
  } else if (e.ph === 'I') {
    ulPh.I++;
  } else {
    ulPh.other++;
  }
  if (e.args?.layerId != null) ulLayerIds.add(e.args.layerId);
  const ltId = e.args?.layerTreeId ?? 'unknown';
  ulTreeIds.set(ltId, (ulTreeIds.get(ltId) || 0) + 1);
  // Check if inside a Commit X event
  let ci = lowerBound(commitXEvents, e.ts, (c) => c.ts);
  if (ci > 0) {
    const c = commitXEvents[ci - 1];
    if (e.ts >= c.ts && e.ts <= c.ts + (c.dur || 0)) ulInsideCommit++;
  }
}

// GPUTask forensics
const gpuTasks = events.filter((e) => e.name === 'GPUTask' && e.ph === 'X');
const gpuDursMs = gpuTasks.map((e) => usToMs(e.dur || 0));
const gpuByRenderer = new Map();
let maxGpuUsedBytes = 0;
for (const e of gpuTasks) {
  const rpid = e.args?.data?.renderer_pid ?? 'unknown';
  if (!gpuByRenderer.has(rpid)) gpuByRenderer.set(rpid, { rendererPid: rpid, count: 0, totalMs: 0, maxMs: 0 });
  const r = gpuByRenderer.get(rpid);
  const d = usToMs(e.dur || 0);
  r.count++;
  r.totalMs += d;
  r.maxMs = Math.max(r.maxMs, d);
  if ((e.args?.data?.used_bytes || 0) > maxGpuUsedBytes) maxGpuUsedBytes = e.args.data.used_bytes;
}

// InputLatency::MouseMove forensics (sequential pairing per pid:id)
const mouseOpenQueues = new Map();
const mouseDursMs = [];
let mouseCoalesced = 0;
let mouseTotalBegins = 0;
for (const e of events) {
  if (e.name !== 'InputLatency::MouseMove') continue;
  const k = `${e.pid}:${e.id}`;
  if (e.ph === 'b') {
    mouseTotalBegins++;
    if (e.args?.chrome_latency_info?.is_coalesced) mouseCoalesced++;
    if (!mouseOpenQueues.has(k)) mouseOpenQueues.set(k, []);
    mouseOpenQueues.get(k).push(e);
  } else if (e.ph === 'e') {
    const q = mouseOpenQueues.get(k);
    if (q && q.length > 0) {
      const b = q.shift();
      mouseDursMs.push(usToMs(e.ts - b.ts));
    }
  }
}

// Secondary Renderer 23060 forensics
const runTasks23060Main = events.filter((e) => e.name === 'RunTask' && e.pid === 23060 && e.tid === 19984 && e.ph === 'X');
const runTasks23060Worker = events.filter((e) => e.name === 'RunTask' && e.pid === 23060 && e.tid === 23972 && e.ph === 'X');
const prof23060Main = profilesMap.get('23060:0x1');
const prof23060Worker = profilesMap.get('23060:0x2');
const cpu23060Main = prof23060Main ? aggregateCpuSamples(prof23060Main, prof23060Main.samples) : null;
const cpu23060Worker = prof23060Worker ? aggregateCpuSamples(prof23060Worker, prof23060Worker.samples) : null;

// ----------------------------- Build Final JSON Report -----------------------------
const report = {
  generatedAt: new Date().toISOString(),
  traceFile: tracePath,
  traceStats: {
    compressedBytes: gzBuf.length,
    rawBytes: rawBuf.length,
    totalEvents: events.length,
    metadataStartTime: metadata.startTime,
    hostDPR: metadata.hostDPR,
    refStartTs,
    refEndTs,
    traceSpanSec: round(traceSpanMs / 1000, 3),
    framesInBrowser,
  },
  processThreadInventory: {
    processCount: processesInventory.length,
    totalNamedThreads: threadNames.size,
    processes: processesInventory,
    profiles: [...profilesMap.values()].map((p) => ({
      key: p.key,
      pid: p.pid,
      profileTid: p.profileTid,
      profileThreadName: threadNames.get(`${p.pid}:${p.profileTid}`) || '(unnamed)',
      chunkTids: [...p.chunkTids],
      chunkCount: p.chunkCount,
      nodeCount: p.nodes.size,
      sampleCount: p.samples.length,
      startTimeUs: p.startTime,
    })),
  },
  cpuProfileMainRenderer: {
    profileKey: '24104:0x1',
    mappedTo: '24104:19704 (CrRendererMain)',
    global: {
      sampleCount: globalCpu.sampleCount,
      totalProfiledMs: globalCpu.totalMs,
      activeCpuMs: globalCpu.activeMs,
      idleMs: globalCpu.idleMs,
      programMs: globalCpu.programMs,
      gcCpuMs: globalCpu.gcMs,
      top30SelfFunctions: formatTopFns(globalCpu.fnSelf, 'selfUs', 30),
      top30TotalFunctions: formatTopFns(globalCpu.fnTotal, 'totalUs', 30),
    },
    longTasksSummary: {
      count: longTasks.length,
      thresholdMs: 50,
      totalLongTaskDurMs: round(longTasks.reduce((a, x) => a + usToMs(x.dur), 0), 2),
      maxLongTaskDurMs: round(usToMs(longTasks[0]?.dur || 0), 2),
      samplesInsideLongTasks: longTaskCpu.sampleCount,
      sampledMsInsideLongTasks: longTaskCpu.totalMs,
      activeCpuMsInsideLongTasks: longTaskCpu.activeMs,
      programMsInsideLongTasks: longTaskCpu.programMs,
      gcCpuMsInsideLongTasks: longTaskCpu.gcMs,
      top20SelfFunctionsInLongTasks: formatTopFns(longTaskCpu.fnSelf, 'selfUs', 20),
      top20TotalFunctionsInLongTasks: formatTopFns(longTaskCpu.fnTotal, 'totalUs', 20),
    },
    top15LongestTasks: perLongTaskStats,
    bundleAttribution,
  },
  publicAssetInspection,
  networkForensics: {
    matchingEventNames: Object.fromEntries([...networkEventNameMatches.entries()].sort((a, b) => b[1] - a[1])),
    totalUniqueRequestIds: requestsSummary.length,
    requests: requestsSummary,
    streamingRequest24104_3708: {
      requestId: '24104.3708',
      eventName: 'ResourceReceivedData',
      chunkCount: evs3708.length,
      firstChunkRelSec: evs3708.length ? round(usToMs(evs3708[0].ts - refStartTs) / 1000, 3) : null,
      lastChunkRelSec: evs3708.length ? round(usToMs(evs3708[evs3708.length - 1].ts - refStartTs) / 1000, 3) : null,
      spanSec: evs3708.length ? round(usToMs(evs3708[evs3708.length - 1].ts - evs3708[0].ts) / 1000, 3) : null,
      metadataAvailableInTrace: {
        url: null,
        method: null,
        status: null,
        protocol: null,
        mimeType: null,
        reason: 'Request opened before trace recording began; no ResourceSendRequest, ResourceReceiveResponse, or ResourceFinish events exist in trace.',
      },
      encodedDataLengthStatsBytes: summarizeNumbers(chunkSizes),
      chunkSizeBimodalSplit: {
        smallChunksLe200B: chunksSmall,
        largeChunksGt200B: chunksLarge,
      },
      interChunkIntervalsMs: summarizeNumbers(interChunkMs),
      correlationWithLongTasksAndFrames: {
        windowMs: 100,
        chunksWithin100msOfLongTaskStart: chunksNearLongTaskStart,
        chunksPrecedingLongTaskStart0to100ms,
        chunksFollowingLongTaskStart0to100ms,
        lagChunkToNextLongTaskMs: summarizeNumbers(lagChunkToNextLongTaskMs),
        chunksOverlappingLongTaskPlusMinus100ms: chunksOverlappingLongTaskWindow,
        chunksOverlappingLongTaskPlusMinus100msPct: round((chunksOverlappingLongTaskWindow / evs3708.length) * 100, 2),
        longTaskPlusMinus100msBaselineTimeCoveragePct: round((ltWindowUnionMs / traceSpanMs) * 100, 2),
        chunksStrictlyInsideLongTask: chunksStrictlyInsideLongTask,
        smallChunksOverlappingLT,
        largeChunksOverlappingLT,
        chunksWithin100msOfDroppedFrame: chunksNearDroppedFrame,
        chunksWithin100msOfDroppedFramePct: round((chunksNearDroppedFrame / evs3708.length) * 100, 2),
        droppedFramePlusMinus100msBaselineTimeCoveragePct: round((dfWindowUnionMs / traceSpanMs) * 100, 2),
        chunksInsideAnyMainRunTask: chunksInsideAnyRunTask,
        enclosingRunTaskDursMs: summarizeNumbers(chunkRunTaskDursMs),
      },
    },
    webSockets: wsSummary,
  },
  framePipelineAnd239Hz: {
    pipelineReporter: {
      totalBegins: prBegins.length,
      pairedDurationStatsMs: summarizeNumbers(prDursMs),
      byLayerTreeHostId: Object.fromEntries([...prByHost.entries()].sort((a, b) => b[1] - a[1])),
      allHosts: {
        states: Object.fromEntries([...prStates.entries()].sort((a, b) => b[1] - a[1])),
        causes: prCauses,
        scrollStates: Object.fromEntries([...prScrollStates.entries()]),
        frameTypes: Object.fromEntries([...prFrameTypes.entries()]),
      },
      mainRendererHost2: {
        count: prHost2Count,
        states: Object.fromEntries([...prHost2States.entries()].sort((a, b) => b[1] - a[1])),
        causes: prHost2Causes,
      },
    },
    droppedFrames: {
      total: droppedFrames.length,
      hasPartialUpdateCount: droppedPartial,
      byLayerTreeId: Object.fromEntries([...droppedByTree.entries()]),
    },
    stageEvents: {
      BeginMainFrame: analyzePairedEvents('BeginMainFrame'),
      BeginMainThreadFrame: analyzePairedEvents('BeginMainThreadFrame'),
      BeginImplFrameToSendBeginMainFrame: analyzePairedEvents('BeginImplFrameToSendBeginMainFrame'),
      SendBeginMainFrameToCommit: analyzePairedEvents('SendBeginMainFrameToCommit'),
      Commit: analyzePairedEvents('Commit'),
      ActivateLayerTree: analyzePairedEvents('ActivateLayerTree'),
    },
    runTask239HzBudget: {
      totalRunTasks: mainRunTasks.length,
      totalRunTaskDurationMs: round(totalRunTaskMs, 2),
      durationStatsMs: summarizeNumbers(runTaskDursMs),
      buckets: runTaskBuckets,
    },
  },
  memoryAndGcForensics: {
    updateCountersCount24104: counters24104.length,
    firstCounter: counters24104[0]?.args?.data || null,
    lastCounter: counters24104[counters24104.length - 1]?.args?.data || null,
    minHeapSample,
    peakHeapSample,
    majorGC: {
      count: majorGCEvents.length,
      durStatsMs: summarizeNumbers(majorGCEvents.map((e) => usToMs(e.dur || 0))),
      events: majorGcDetails,
    },
    minorGC: {
      count: minorGCEvents.length,
      durStatsMs: summarizeNumbers(minorGCEvents.map((e) => usToMs(e.dur || 0))),
    },
    v8IncrementalMarking: {
      count: incGcEvents24104.length,
      durStatsMs: summarizeNumbers(incGcEvents24104.map((e) => usToMs(e.dur || 0))),
    },
    cppGC: {
      totalEvents: cppGcEvents24104.length,
      totalDurMs: round(cppGcEvents24104.reduce((a, x) => a + usToMs(x.dur || 0), 0), 2),
    },
    timeSeries5s: formattedTimeSeries5s,
  },
  reflowsLayersGpuAndSecondary: {
    layout: layoutAnalysis,
    updateLayoutTree: updateLayoutTreeAnalysis,
    updateLayer: {
      totalEvents: updateLayerEvs.length,
      phCounts: ulPh,
      distinctLayerIds: ulLayerIds.size,
      byLayerTreeId: Object.fromEntries([...ulTreeIds.entries()]),
      insideCommitCount: ulInsideCommit,
      avgPerMainCommit: commitXEvents.length ? round(updateLayerEvs.length / commitXEvents.length, 2) : null,
      completeXDursMs: summarizeNumbers(ulDursMs),
    },
    gpuTask: {
      totalEvents: gpuTasks.length,
      durStatsMs: summarizeNumbers(gpuDursMs),
      maxUsedBytes: maxGpuUsedBytes,
      maxUsedMiB: round(bytesToMiB(maxGpuUsedBytes), 2),
      byRendererPid: [...gpuByRenderer.values()].map((r) => ({
        ...r,
        totalMs: round(r.totalMs, 2),
        maxMs: round(r.maxMs, 2),
      })),
    },
    inputLatencyMouseMove: {
      totalBegins: mouseTotalBegins,
      pairedCount: mouseDursMs.length,
      coalescedCount: mouseCoalesced,
      durStatsMs: summarizeNumbers(mouseDursMs),
    },
    secondaryRenderer23060: {
      mainThreadRunTasks: {
        count: runTasks23060Main.length,
        durStatsMs: summarizeNumbers(runTasks23060Main.map((e) => usToMs(e.dur || 0))),
      },
      workerThreadRunTasks: {
        count: runTasks23060Worker.length,
        durStatsMs: summarizeNumbers(runTasks23060Worker.map((e) => usToMs(e.dur || 0))),
      },
      cpuMain: cpu23060Main
        ? {
            sampleCount: cpu23060Main.sampleCount,
            totalMs: cpu23060Main.totalMs,
            activeMs: cpu23060Main.activeMs,
            topUrls: [...cpu23060Main.urlTotal.entries()]
              .filter(([u]) => !u.includes('(root)') && !u.includes('(idle)'))
              .sort((a, b) => b[1] - a[1])
              .slice(0, 10)
              .map(([u, d]) => ({ url: u, totalMs: round(usToMs(d), 2) })),
          }
        : null,
      cpuWorker: cpu23060Worker
        ? {
            sampleCount: cpu23060Worker.sampleCount,
            totalMs: cpu23060Worker.totalMs,
            activeMs: cpu23060Worker.activeMs,
            topUrls: [...cpu23060Worker.urlTotal.entries()]
              .filter(([u]) => !u.includes('(root)') && !u.includes('(idle)'))
              .sort((a, b) => b[1] - a[1])
              .slice(0, 10)
              .map(([u, d]) => ({ url: u, totalMs: round(usToMs(d), 2) })),
          }
        : null,
    },
  },
};

fs.mkdirSync(REPORTS_DIR, { recursive: true });
const jsonOutPath = path.join(REPORTS_DIR, 'trace-forensics.json');
fs.writeFileSync(jsonOutPath, JSON.stringify(report, null, 2), 'utf8');
console.log(`Wrote JSON report: ${jsonOutPath}`);

// ----------------------------- Generate Markdown Summary -----------------------------
function mdTable(headers, rows) {
  const sep = headers.map(() => '---');
  return [
    `| ${headers.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');
}

const md = [];
md.push(`# Trace Forensics Report: \`${path.basename(tracePath)}\``);
md.push('');
md.push(`- **Generated**: ${report.generatedAt}`);
md.push(`- **Trace Start**: \`${metadata.startTime}\` | **Span**: \`${report.traceStats.traceSpanSec} s\` | **Host DPR**: \`${metadata.hostDPR}\``);
md.push(`- **Size**: \`${gzBuf.length.toLocaleString()}\` bytes gzipped -> \`${rawBuf.length.toLocaleString()}\` bytes JSON (\`${events.length.toLocaleString()}\` events)`);
md.push(`- **Primary Frame**: \`${framesInBrowser[0]?.url || 'N/A'}\` (PID \`${framesInBrowser[0]?.processId}\`)`);
md.push(`- **Subframe (DIL)**: \`${framesInBrowser[1]?.url || 'N/A'}\` (PID \`${framesInBrowser[1]?.processId}\`)`);
md.push('');

const b403 = bundleAttribution.find((b) => b.url.includes('403331.d4ee45f908.js'));
md.push('## Executive Forensic Summary');
md.push('');
md.push(
  `1. **\`403331.d4ee45f908.js\` Attribution Verdict (Partially Refuted / Clarified)**: \`403331\` touches **${b403?.longTasksTouchedCount} / ${longTasks.length}** Long Tasks (\`${b403?.sumFullDurOfTouchedLongTasksMs} ms\` full task span, \`${b403?.globalTotalMs} ms\` Total-Time), **not** because a single custom script blocks the thread, but because \`403331\` IS **React + ReactDOM reconciler + Zod v4** (\`ij\`/\`iW\`/\`iY\` = React root work loop \`12,365.2 ms\` Total-Time with \`0.31 ms\` Self-Time). However, \`403331\` still incurs **${b403?.globalSelfMs} ms** of genuine Self-Time (**${b403?.longTaskSelfMs} ms** inside Long Tasks) from React Fiber reconciliation/context/DOM props (\`dV\`, \`g8\`/\`g9\`, \`gG\`, \`createElement\`) and Zod v4 \`_zod.parse\` (\`af\`).`
);
md.push(
  `2. **Real CPU & Reflow Drivers Downstream of React**: **399565.e75d2fb35c.js** (\`2,944.18 ms\` Self-Time — **Micromark/mdast Markdown parser** + HTML entity decoding + **ProseMirror \`setSelection\`** triggering native \`Selection.collapse\` for \`853.27 ms\` Self-Time and **109 / 137** Forced Synchronous \`Layout\`s = \`664.59 ms\`), **337882.4d01d363ce.js** (\`2,270.80 ms\` Self-Time — conversation \`mapping\` tree traversal + Zod \`safeParse\` + \`renderedTurns\`), **878089.dc4a9c099c.js** (\`1,412.58 ms\` Self-Time — Maitai reactive signals + \`useSyncExternalStore\`), and **982306.59d361d113.js** (\`MutationObserver\` on all ancestors checking \`currentCSSZoom\` in Long Tasks #2 & #3: \`258.04 ms\` & \`225.50 ms\`).`
);
md.push(
  `3. **Streaming Request \`24104.3708\` Drives Long Tasks**: **235** \`ResourceReceivedData\` chunks over \`279.85 s\` (bimodal: 123 chunks <= 200 B, 112 chunks ~18 KB; median interval \`958.54 ms\`). **200 / 235 (85.11%)** chunks immediately precede a Long Task start within \`0–100 ms\` (median lag \`51.06 ms\`), vs \`18.84%\` random baseline.`
);
md.push(
  `4. **239 Hz Budget & Frame Pipeline**: On \`24104:19704\`, **98.565%** of \`RunTask\`s (\`26,518\`) fit \`<= 4.18 ms\`, while **0.766%** (\`206\` Long Tasks) consume **74.83%** (\`16,020.95 ms\`) of total main-thread duration. Host \`2\` reports \`3,273\` frames with **100%** \`has_main_animation: true\`, **877** \`STATE_DROPPED\`, and **878** \`DroppedFrame\` events.`
);
md.push(
  `5. **Memory Spike (\`314 -> 932 -> 412 MiB\`) is Uncollected Churn, Not a Permanent Leak**: Between \`190s\` and \`269.65s\` no \`MajorGC\` ran for ~80s while heap climbed to \`932.23 MiB\` (at \`269.65s\`); \`MajorGC #11\` (\`27.21 ms\`) immediately reclaimed **615.13 MiB** (\`935.87 -> 320.74 MiB\`), dropping listeners from \`10,588\` back to \`7,298\`.`
);
md.push('');

md.push('## 1. Process & Thread Inventory');
md.push('');
md.push(
  mdTable(
    ['PID', 'Process Name', 'Events', 'Threads', 'Key Threads (TID: Name — Events)'],
    processesInventory.map((p) => [
      `\`${p.pid}\``,
      p.processName,
      p.eventCount.toLocaleString(),
      p.threadCount,
      p.threads
        .slice(0, 5)
        .map((t) => `\`${t.tid}\`: ${t.threadName} (${t.eventCount.toLocaleString()})`)
        .join('; '),
    ])
  )
);
md.push('');
md.push('**CPU Profiles (`Profile` -> `ProfileChunk` matched via `pid:id`)**:');
for (const p of report.processThreadInventory.profiles) {
  md.push(
    `- \`${p.key}\`: declared on \`${p.pid}:${p.profileTid}\` (${p.profileThreadName}), chunks emitted on TID(s) \`${p.chunkTids.join(', ')}\` — **${p.chunkCount.toLocaleString()}** chunks, **${p.nodeCount.toLocaleString()}** call-tree nodes, **${p.sampleCount.toLocaleString()}** samples.`
  );
}
md.push('');

md.push('## 2. CPU Profile (`24104:0x1` -> `24104:19704 CrRendererMain`)');
md.push('');
md.push(`- **Global Profiled Time**: \`${globalCpu.totalMs} ms\` (\`${globalCpu.sampleCount.toLocaleString()}\` samples)`);
md.push(`  - \`(idle)\`: \`${globalCpu.idleMs} ms\` (${round((globalCpu.idleMs / globalCpu.totalMs) * 100, 2)}%)`);
md.push(`  - **Active CPU (non-idle)**: \`${globalCpu.activeMs} ms\` (${round((globalCpu.activeMs / globalCpu.totalMs) * 100, 2)}%)`);
md.push(`  - \`(program)\`: \`${globalCpu.programMs} ms\` | \`(garbage collector)\`: \`${globalCpu.gcMs} ms\``);
md.push(
  `- **Long Tasks (\`RunTask >= 50 ms\` on \`24104:19704\`)**: **${longTasks.length}** tasks, total duration \`${report.cpuProfileMainRenderer.longTasksSummary.totalLongTaskDurMs} ms\`, max \`${report.cpuProfileMainRenderer.longTasksSummary.maxLongTaskDurMs} ms\`.`
);
md.push(
  `  - CPU samples inside the ${longTasks.length} Long Tasks: \`${longTaskCpu.sampleCount.toLocaleString()}\` samples totaling \`${longTaskCpu.totalMs} ms\` (**${longTaskCpu.activeMs} ms** active CPU, \`${longTaskCpu.programMs} ms\` \`(program)\`, \`${longTaskCpu.gcMs} ms\` \`(garbage collector)\`).`
);
md.push('');

md.push('### Top 15 Longest `RunTask` Events on `24104:19704`');
md.push('');
md.push(
  mdTable(
    ['#', 'Rel Start (ms)', 'Dur (ms)', 'CPU Samples (ms)', 'Top Self Function', 'Dominant Call Stack / Overlapping Work'],
    perLongTaskStats.map((t) => {
      const topSelf = t.topSelfFunctions[0]
        ? `\`${t.topSelfFunctions[0].functionName}\` (${t.topSelfFunctions[0].url}) — ${t.topSelfFunctions[0].selfMs}ms`
        : 'N/A';
      const ov = Object.entries(t.overlappingEvents)
        .slice(0, 4)
        .map(([k, v]) => `${k}:${v}`)
        .join(', ');
      const stackTop = t.hottestLeafStack.stackLeafToRoot.slice(0, 3).join(' <- ');
      return [t.rank, t.relStartMs, `**${t.durMs}**`, `${t.cpuSampleCount} (${t.cpuSampledMs}ms)`, topSelf, `${stackTop} | Events: ${ov}`];
    })
  )
);
md.push('');

md.push('## 3. Validating / Refuting `403331.d4ee45f908.js` Attribution (Self-Time vs Total-Time)');
md.push('');
md.push(
  mdTable(
    [
      'Bundle / Category',
      'Global Self (ms)',
      'Global Total (ms)',
      'LT Touched (of 206)',
      'Full Dur of Touched LTs (ms)',
      'LT Self (ms) [Tasks w/ Self]',
      'LT Total (ms)',
    ],
    bundleAttribution.slice(0, 18).map((b) => [
      `\`${b.shortUrl}\``,
      b.globalSelfMs,
      b.globalTotalMs,
      b.longTasksTouchedCount,
      b.sumFullDurOfTouchedLongTasksMs,
      `${b.longTaskSelfMs} [${b.longTasksWithSelfCount}]`,
      b.longTaskTotalMs,
    ])
  )
);
md.push('');

md.push('### Top 30 Functions by Self-Time (Global, `24104:19704`)');
md.push('');
md.push(
  mdTable(
    ['#', 'Function', 'Location (`url:line:col`, 0-based)', 'Self (ms)', 'Hits'],
    report.cpuProfileMainRenderer.global.top30SelfFunctions.map((f) => [
      f.rank,
      `\`${f.functionName}\``,
      f.url ? `\`${f.shortUrl}:${f.lineNumber}:${f.columnNumber}\`` : `(${f.codeType || 'native'})`,
      f.ms,
      f.hits,
    ])
  )
);
md.push('');

md.push('### Top 30 Functions by Total-Time (Global, `24104:19704`)');
md.push('');
md.push(
  mdTable(
    ['#', 'Function', 'Location (`url:line:col`, 0-based)', 'Total (ms)', 'Hits'],
    report.cpuProfileMainRenderer.global.top30TotalFunctions.map((f) => [
      f.rank,
      `\`${f.functionName}\``,
      f.url ? `\`${f.shortUrl}:${f.lineNumber}:${f.columnNumber}\`` : `(${f.codeType || 'native'})`,
      f.ms,
      f.hits,
    ])
  )
);
md.push('');

md.push('## 4. Public Asset Code Inspection (Unauthenticated GET, ±300 chars)');
md.push('');
for (const a of publicAssetInspection) {
  md.push(`### \`${a.shortUrl}\` — HTTP \`${a.status}\` (\`${a.byteLength ?? 'N/A'}\` bytes, \`${a.contentType}\`)`);
  if (a.error) {
    md.push(`- Error: ${a.error}`);
  } else {
    for (const s of a.snippets) {
      md.push(
        `- \`${s.functionName}\` at \`${s.lineNumberZeroBased}:${s.columnNumberZeroBased}\` (Self: \`${s.globalSelfMs} ms\`, Total: \`${s.globalTotalMs} ms\`):`
      );
      md.push('  ```js');
      md.push('  ' + s.snippet.replace(/\r?\n/g, ' '));
      md.push('  ```');
    }
  }
  md.push('');
}

md.push('## 5. Network & 235-Chunk Request Forensics (`24104.3708`)');
md.push('');
const s3708 = report.networkForensics.streamingRequest24104_3708;
md.push(`- **Event Name**: \`${s3708.eventName}\` (\`requestId: "${s3708.requestId}"\`) — **${s3708.chunkCount}** chunks from \`${s3708.firstChunkRelSec}s\` to \`${s3708.lastChunkRelSec}s\` (span \`${s3708.spanSec} s\`).`);
md.push(`- **Trace Metadata**: URL / method / status / protocol / MIME are \`null\` because the stream opened before tracing started (no \`ResourceSendRequest\` / \`ResourceReceiveResponse\` / \`ResourceFinish\` in trace).`);
md.push(
  `- **Chunk Payload Sizes (\`encodedDataLength\`)**: min \`${s3708.encodedDataLengthStatsBytes.min} B\`, p50 \`${s3708.encodedDataLengthStatsBytes.p50} B\`, p95 \`${s3708.encodedDataLengthStatsBytes.p95} B\`, max \`${s3708.encodedDataLengthStatsBytes.max} B\`, total \`${s3708.encodedDataLengthStatsBytes.sum.toLocaleString()} B\` (bimodal: **${s3708.chunkSizeBimodalSplit.smallChunksLe200B}** small chunks <= 200 B vs **${s3708.chunkSizeBimodalSplit.largeChunksGt200B}** large chunks ~18 KB).`
);
md.push(
  `- **Inter-Chunk Intervals (ms)**: min \`${s3708.interChunkIntervalsMs.min}\`, p25 \`${s3708.interChunkIntervalsMs.p25}\`, p50 \`${s3708.interChunkIntervalsMs.p50}\`, p75 \`${s3708.interChunkIntervalsMs.p75}\`, p95 \`${s3708.interChunkIntervalsMs.p95}\`, p99 \`${s3708.interChunkIntervalsMs.p99}\`, max \`${s3708.interChunkIntervalsMs.max}\`, mean \`${s3708.interChunkIntervalsMs.mean}\`.`
);
const corr = s3708.correlationWithLongTasksAndFrames;
md.push(`- **Correlation (±100 ms)**:`);
md.push(
  `  - Overlapping \`[RunTask>=50ms - 100ms, end + 100ms]\`: **${corr.chunksOverlappingLongTaskPlusMinus100ms} / ${s3708.chunkCount}** (${corr.chunksOverlappingLongTaskPlusMinus100msPct}% vs ${corr.longTaskPlusMinus100msBaselineTimeCoveragePct}% baseline window coverage); strictly inside Long Task: **${corr.chunksStrictlyInsideLongTask}**; within ±100 ms of Long Task start: **${corr.chunksWithin100msOfLongTaskStart}** (preceding Long Task start by 0–100 ms: **${corr.chunksPrecedingLongTaskStart0to100ms}**, median lag \`${corr.lagChunkToNextLongTaskMs.p50} ms\`, p95 \`${corr.lagChunkToNextLongTaskMs.p95} ms\`; following start by 0–100 ms: **${corr.chunksFollowingLongTaskStart0to100ms}**).`
);
md.push(
  `  - Within ±100 ms of \`DroppedFrame\`: **${corr.chunksWithin100msOfDroppedFrame} / ${s3708.chunkCount}** (${corr.chunksWithin100msOfDroppedFramePct}% vs ${corr.droppedFramePlusMinus100msBaselineTimeCoveragePct}% baseline coverage).`
);
md.push(
  `  - Chunks inside any \`RunTask\` on \`24104:19704\`: **${corr.chunksInsideAnyMainRunTask} / ${s3708.chunkCount}** (enclosing \`RunTask\` median \`${corr.enclosingRunTaskDursMs.p50} ms\`, max \`${corr.enclosingRunTaskDursMs.max} ms\`).`
);
md.push('');
md.push('**Other HTTP Requests (`19` requests) & WebSockets**:');
md.push(
  mdTable(
    ['RequestId', 'Method', 'Status', 'Proto', 'MIME', 'Chunks', 'Dur (ms)', 'URL'],
    requestsSummary
      .filter((r) => r.requestId !== '24104.3708')
      .map((r) => [r.requestId, r.method, r.statusCode, r.protocol, r.mimeType || '-', r.chunkCount, r.durationMs, `\`${(r.url || '').slice(0, 75)}\``])
  )
);
md.push('');
for (const ws of wsSummary) {
  md.push(
    `- WebSocket \`${ws.identifier}\`: \`${ws.url}\` — sends: **${ws.eventCounts.send}** (${ws.sendBytes} B), receives: **${ws.eventCounts.receive}** (${ws.receiveBytes} B), active \`${ws.firstRelMs}ms\`–\`${ws.lastRelMs}ms\`.`
  );
}
md.push('');

md.push('## 6. Frame Pipeline & 239 Hz Budget Analysis');
md.push('');
const fp = report.framePipelineAnd239Hz;
md.push(`- **\`PipelineReporter\`**: **${fp.pipelineReporter.totalBegins}** frame reports (${fp.pipelineReporter.pairedDurationStatsMs.count} paired; duration p50 \`${fp.pipelineReporter.pairedDurationStatsMs.p50} ms\`, p95 \`${fp.pipelineReporter.pairedDurationStatsMs.p95} ms\`, max \`${fp.pipelineReporter.pairedDurationStatsMs.max} ms\`).`);
md.push(`  - By \`layer_tree_host_id\`: ${Object.entries(fp.pipelineReporter.byLayerTreeHostId).map(([k, v]) => `\`${k}\`: ${v}`).join(', ')}`);
md.push(`  - All hosts states: ${Object.entries(fp.pipelineReporter.allHosts.states).map(([k, v]) => `\`${k}\`: ${v}`).join(', ')}`);
md.push(`  - All hosts causes: ${Object.entries(fp.pipelineReporter.allHosts.causes).map(([k, v]) => `\`${k}\`: ${v}`).join(', ')}`);
md.push(`  - All hosts scroll states: ${Object.entries(fp.pipelineReporter.allHosts.scrollStates).map(([k, v]) => `\`${k}\`: ${v}`).join(', ')}`);
md.push(`  - Host \`2\` (ChatGPT renderer, \`${fp.pipelineReporter.mainRendererHost2.count}\` frames) states: ${Object.entries(fp.pipelineReporter.mainRendererHost2.states).map(([k, v]) => `\`${k}\`: ${v}`).join(', ')}`);
md.push(`  - Host \`2\` flags: ${Object.entries(fp.pipelineReporter.mainRendererHost2.causes).map(([k, v]) => `\`${k}\`: ${v}`).join(', ')}`);
md.push(`- **\`DroppedFrame\`**: **${fp.droppedFrames.total}** total (${fp.droppedFrames.hasPartialUpdateCount} with \`hasPartialUpdate\`; by \`layerTreeId\`: ${Object.entries(fp.droppedFrames.byLayerTreeId).map(([k, v]) => `\`${k}\`: ${v}`).join(', ')}).`);
md.push('');
md.push('**Pipeline Stage Timings**:');
md.push(
  mdTable(
    ['Stage Event', 'Instant', 'X Count (p50 / p95 / max ms)', 'Paired b/e Count (p50 / p95 / max ms)'],
    Object.entries(fp.stageEvents).map(([name, s]) => [
      `\`${name}\``,
      s.instantCount,
      s.completeXStatsMs.count ? `${s.completeXStatsMs.count} (${s.completeXStatsMs.p50} / ${s.completeXStatsMs.p95} / ${s.completeXStatsMs.max})` : '-',
      s.pairedBEStatsMs.count ? `${s.pairedBEStatsMs.count} (${s.pairedBEStatsMs.p50} / ${s.pairedBEStatsMs.p95} / ${s.pairedBEStatsMs.max})` : '-',
    ])
  )
);
md.push('');
md.push('**`CrRendererMain` (`24104:19704`) `RunTask` Budget Buckets** (Total: **' + fp.runTask239HzBudget.totalRunTasks.toLocaleString() + '** tasks, **' + fp.runTask239HzBudget.totalRunTaskDurationMs + ' ms**):');
md.push(
  mdTable(
    ['Budget Bucket', 'Task Count', '% of Tasks', 'Total Dur (ms)', '% of Duration'],
    fp.runTask239HzBudget.buckets.map((b) => [b.label, b.count.toLocaleString(), `${b.pctOfTasks}%`, b.totalMs, `${b.pctOfTotalDuration}%`])
  )
);
md.push('');

md.push('## 7. Memory, DOM & Listeners Time Series (`UpdateCounters` + GC)');
md.push('');
const mem = report.memoryAndGcForensics;
md.push(`- **Heap Range (\`24104\`)**: Start \`${round(bytesToMiB(mem.firstCounter.jsHeapSizeUsed), 2)} MiB\` -> Min \`${mem.minHeapSample.miB} MiB\` (@ ${mem.minHeapSample.relSec}s) -> Peak \`${mem.peakHeapSample.miB} MiB\` (@ ${mem.peakHeapSample.relSec}s) -> End \`${round(bytesToMiB(mem.lastCounter.jsHeapSizeUsed), 2)} MiB\`.`);
md.push(`- **DOM Nodes & Listeners**: Nodes \`${mem.firstCounter.nodes}\` -> \`${mem.lastCounter.nodes}\` (at peak heap: \`${mem.peakHeapSample.nodes}\`); Listeners \`${mem.firstCounter.jsEventListeners}\` -> \`${mem.lastCounter.jsEventListeners}\` (at peak heap: \`${mem.peakHeapSample.listeners}\`).`);
md.push(`- **GC Totals (\`24104\`)**: \`MajorGC\` **${mem.majorGC.count}** (total \`${mem.majorGC.durStatsMs.sum} ms\`, max \`${mem.majorGC.durStatsMs.max} ms\`), \`MinorGC\` **${mem.minorGC.count}** (total \`${mem.minorGC.durStatsMs.sum} ms\`), \`V8.GC_MC_INCREMENTAL\` **${mem.v8IncrementalMarking.count}** (total \`${mem.v8IncrementalMarking.durStatsMs.sum} ms\`), \`CppGC.*\` **${mem.cppGC.totalEvents}** (total \`${mem.cppGC.totalDurMs} ms\`). *(Plus \`23060\`: 5 MajorGC, 168 MinorGC.)*`);
md.push('');
md.push('**`MajorGC` Events on `24104`**:');
md.push(
  mdTable(
    ['#', 'Rel (s)', 'Dur (ms)', 'Type', 'Before (MiB)', 'After (MiB)', 'Freed (MiB)'],
    mem.majorGC.events.map((g) => [g.index, g.relSec, g.durMs, g.type, g.beforeMiB, g.afterMiB, g.freedMiB])
  )
);
md.push('');
md.push(
  mdTable(
    ['Window', 'Heap Min/Avg/Max (MiB)', 'Nodes Avg/Max', 'Listeners Avg/Max', 'MajorGC', 'MinorGC', 'V8 IncGC (ms)'],
    formattedTimeSeries5s.map((b) => [
      b.window,
      `${b.heapMinMiB} / ${b.heapAvgMiB} / ${b.heapMaxMiB}`,
      `${b.nodesAvg} / ${b.nodesMax}`,
      `${b.listenersAvg} / ${b.listenersMax}`,
      `${b.majorGC.count} (${b.majorGC.durMs}ms)`,
      `${b.minorGC.count} (${b.minorGC.durMs}ms)`,
      `${b.v8IncGC.count} (${b.v8IncGC.durMs}ms)`,
    ])
  )
);
md.push('');

md.push('## 8. Reflows, Layers, GPU Process & Secondary Renderer (`23060`)');
md.push('');
const rlg = report.reflowsLayersGpuAndSecondary;
md.push(`- **\`Layout\`**: **${rlg.layout.count}** events (total \`${rlg.layout.durStatsMs.sum} ms\`, max \`${rlg.layout.durStatsMs.max} ms\`, avg \`dirtyObjects\`: \`${rlg.layout.avgDirtyObjects}\`, **${rlg.layout.withStackTrace}** with JS \`stackTrace\` = **${rlg.layout.forcedReflowPct}%** Forced Synchronous Layout!).`);
if (rlg.layout.topCallers.length) {
  md.push(`  - Top \`Layout\` callers: ${rlg.layout.topCallers.slice(0, 5).map((c) => `\`${c.caller}\` (${c.count}x, ${c.totalDurMs}ms)`).join('; ')}`);
}
md.push(`- **\`UpdateLayoutTree\`**: **${rlg.updateLayoutTree.count}** events (total \`${rlg.updateLayoutTree.durStatsMs.sum} ms\`, max \`${rlg.updateLayoutTree.durStatsMs.max} ms\`, **${rlg.updateLayoutTree.withStackTrace}** with JS \`stackTrace\` = **${rlg.updateLayoutTree.forcedReflowPct}%**).`);
if (rlg.updateLayoutTree.topCallers.length) {
  md.push(`  - Top \`UpdateLayoutTree\` callers: ${rlg.updateLayoutTree.topCallers.slice(0, 5).map((c) => `\`${c.caller}\` (${c.count}x, ${c.totalDurMs}ms)`).join('; ')}`);
}
md.push(`- **\`UpdateLayer\`**: **${rlg.updateLayer.totalEvents.toLocaleString()}** events (\`X\`: ${rlg.updateLayer.phCounts.X.toLocaleString()}, \`I\`: ${rlg.updateLayer.phCounts.I.toLocaleString()}), spanning **${rlg.updateLayer.distinctLayerIds}** distinct \`layerId\`s, **${rlg.updateLayer.insideCommitCount.toLocaleString()}** inside \`Commit\` events (~${rlg.updateLayer.avgPerMainCommit} per commit).`);
md.push(`- **\`GPUTask\`**: **${rlg.gpuTask.totalEvents.toLocaleString()}** events (total \`${rlg.gpuTask.durStatsMs.sum} ms\`, p50 \`${rlg.gpuTask.durStatsMs.p50} ms\`, p95 \`${rlg.gpuTask.durStatsMs.p95} ms\`, max \`${rlg.gpuTask.durStatsMs.max} ms\`, peak \`used_bytes\`: \`${rlg.gpuTask.maxUsedMiB} MiB\`).`);
md.push(`- **\`InputLatency::MouseMove\`**: **${rlg.inputLatencyMouseMove.pairedCount.toLocaleString()}** paired events (of ${rlg.inputLatencyMouseMove.totalBegins.toLocaleString()} begins; p50 \`${rlg.inputLatencyMouseMove.durStatsMs.p50} ms\`, p95 \`${rlg.inputLatencyMouseMove.durStatsMs.p95} ms\`, max \`${rlg.inputLatencyMouseMove.durStatsMs.max} ms\`, coalesced: ${rlg.inputLatencyMouseMove.coalescedCount}).`);
md.push(`- **Secondary Renderer \`23060\`**: \`CrRendererMain\` (\`19984\`) had **${rlg.secondaryRenderer23060.mainThreadRunTasks.count}** \`RunTask\`s (total \`${rlg.secondaryRenderer23060.mainThreadRunTasks.durStatsMs.sum} ms\`, max \`${rlg.secondaryRenderer23060.mainThreadRunTasks.durStatsMs.max} ms\`, CPU active: \`${rlg.secondaryRenderer23060.cpuMain?.activeMs} ms\`); \`DedicatedWorker\` (\`23972\`) had **${rlg.secondaryRenderer23060.workerThreadRunTasks.count}** \`RunTask\`s (total \`${rlg.secondaryRenderer23060.workerThreadRunTasks.durStatsMs.sum} ms\`, max \`${rlg.secondaryRenderer23060.workerThreadRunTasks.durStatsMs.max} ms\`, CPU active: \`${rlg.secondaryRenderer23060.cpuWorker?.activeMs} ms\`).`);
if (rlg.secondaryRenderer23060.cpuWorker?.topUrls?.length) {
  md.push(`  - \`23060\` Worker top CPU URLs: ${rlg.secondaryRenderer23060.cpuWorker.topUrls.slice(0, 5).map((u) => `\`${u.url}\` (${u.totalMs}ms)`).join('; ')}`);
}

const mdOutPath = path.join(REPORTS_DIR, 'trace-forensics.md');
fs.writeFileSync(mdOutPath, md.join('\n'), 'utf8');
console.log(`Wrote Markdown report: ${mdOutPath}`);
