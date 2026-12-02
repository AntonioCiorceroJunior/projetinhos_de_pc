import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const DIAG_DIR = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(os.homedir(), 'Desktop', 'ChatGPT-Diagnostico-20261201-170758');
const OUT_JSON = path.join(ROOT_DIR, 'reports', 'diag-zip-audit.json');
const OUT_MD = path.join(ROOT_DIR, 'reports', 'diag-zip-audit.md');

/**
 * Parse a simple quoted CSV file into an array of objects.
 * Handles quoted fields with embedded commas and CRLF/LF line endings.
 */
function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const splitRow = (line) => {
    const fields = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        fields.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    fields.push(cur);
    return fields;
  };

  const headers = splitRow(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = splitRow(lines[i]);
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = vals[j] ?? '';
    }
    rows.push(obj);
  }
  return rows;
}

/**
 * Parse localized decimal number (handles Brazilian comma decimal separator).
 */
function parseNum(val) {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  if (trimmed === '') return null;
  const normalized = trimmed.replace(',', '.');
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

function round(n, decimals = 2) {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

function percentile(sortedAsc, p) {
  if (sortedAsc.length === 0) return null;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const idx = (p / 100) * (sortedAsc.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAsc[lo];
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (idx - lo);
}

function summarize(values) {
  const valid = values.filter((v) => v !== null && Number.isFinite(v));
  if (valid.length === 0) {
    return { count: 0, min: null, avg: null, p50: null, p95: null, max: null };
  }
  const sorted = [...valid].sort((a, b) => a - b);
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return {
    count: valid.length,
    min: round(sorted[0]),
    avg: round(sum / valid.length),
    p50: round(percentile(sorted, 50)),
    p95: round(percentile(sorted, 95)),
    max: round(sorted[sorted.length - 1]),
  };
}

function parseSistemaTxt(text) {
  const info = {};
  const counts = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    counts[key] = (counts[key] ?? 0) + 1;
    const outKey = counts[key] === 1 ? key : `${key}_${counts[key] - 1}`;
    info[outKey] = val;
  }
  return info;
}

function parseEngineString(engine) {
  // Example: pid_1812_luid_0x00000000_0x0000C682_phys_0_eng_0_engtype_3D
  const pidMatch = engine.match(/^pid_(\d+)_/);
  const luidMatch = engine.match(/_luid_(0x[0-9A-Fa-f]+_0x[0-9A-Fa-f]+)_/);
  const physMatch = engine.match(/_phys_(\d+)_/);
  const engMatch = engine.match(/_eng_(\d+)_/);
  const typeMatch = engine.match(/_engtype_(.+)$/);
  return {
    pid: pidMatch ? Number(pidMatch[1]) : null,
    luid: luidMatch ? luidMatch[1] : null,
    phys: physMatch ? Number(physMatch[1]) : null,
    eng: engMatch ? Number(engMatch[1]) : null,
    engtype: typeMatch ? typeMatch[1] : 'unknown',
  };
}

function readTextAuto(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le');
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    // Swap bytes for UTF-16BE
    const swapped = Buffer.allocUnsafe(buf.length - 2);
    for (let i = 2; i + 1 < buf.length; i += 2) {
      swapped[i - 2] = buf[i + 1];
      swapped[i - 1] = buf[i];
    }
    return swapped.toString('utf16le');
  }
  let text = buf.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return text;
}

function main() {
  const sistemaRaw = readTextAuto(path.join(DIAG_DIR, 'sistema.txt'));
  const recursosRaw = readTextAuto(path.join(DIAG_DIR, 'recursos.csv'));
  const processosRaw = readTextAuto(path.join(DIAG_DIR, 'processos.csv'));
  const gpuRaw = readTextAuto(path.join(DIAG_DIR, 'gpu.csv'));
  const eventosRaw = readTextAuto(path.join(DIAG_DIR, 'eventos.csv'));

  const sistema = parseSistemaTxt(sistemaRaw);
  const recursos = parseCsv(recursosRaw);
  const processos = parseCsv(processosRaw);
  const gpu = parseCsv(gpuRaw);
  const eventos = parseCsv(eventosRaw);

  const phases = [...new Set(recursos.map((r) => r.Phase))];

  // Build PID -> Process Name lookup from processos.csv
  const pidToName = new Map();
  for (const row of processos) {
    if (row.PID && row.Process && !pidToName.has(Number(row.PID))) {
      pidToName.set(Number(row.PID), row.Process);
    }
  }
  if (!pidToName.has(4)) pidToName.set(4, 'System');

  // 1. Recursos analysis per phase
  const recursosByPhase = {};
  for (const phase of phases) {
    const rows = recursos.filter((r) => r.Phase === phase);
    const times = rows.map((r) => new Date(r.Time).getTime()).filter(Number.isFinite);
    const durationSec = times.length >= 2 ? round((Math.max(...times) - Math.min(...times)) / 1000, 2) : 0;

    const totalMemKB = parseNum(sistema.TotalVisibleMemorySize);
    const totalMemMB = totalMemKB ? round(totalMemKB / 1024, 1) : null;

    const cpuSummary = summarize(rows.map((r) => parseNum(r.CPU)));
    const availMBSummary = summarize(rows.map((r) => parseNum(r.AvailableMB)));
    const pagesInputSummary = summarize(rows.map((r) => parseNum(r.PagesInputPerSec)));
    const diskQueueSummary = summarize(rows.map((r) => parseNum(r.DiskQueue)));
    const diskBytesSummary = summarize(rows.map((r) => parseNum(r.DiskBytesPerSec)));
    const netBytesSummary = summarize(rows.map((r) => parseNum(r.NetworkBytesPerSec)));

    const nonZeroPagesInput = rows.filter((r) => (parseNum(r.PagesInputPerSec) ?? 0) > 0).length;
    const nonZeroDiskQueue = rows.filter((r) => (parseNum(r.DiskQueue) ?? 0) > 0).length;

    recursosByPhase[phase] = {
      samples: rows.length,
      startTime: rows[0]?.Time ?? null,
      endTime: rows[rows.length - 1]?.Time ?? null,
      durationSec,
      totalVisibleMemoryMB: totalMemMB,
      cpuPct: cpuSummary,
      availableMB: availMBSummary,
      pagesInputPerSec: {
        ...pagesInputSummary,
        nonZeroSamples: nonZeroPagesInput,
      },
      diskQueue: {
        ...diskQueueSummary,
        nonZeroSamples: nonZeroDiskQueue,
      },
      diskBytesPerSec: diskBytesSummary,
      networkBytesPerSec: netBytesSummary,
    };
  }

  // 2. Processos analysis (Memory totals per timestamp per process group + Per-PID CPU_OneCorePct)
  const processMemoryByPhase = {};
  const perPidCpuByPhase = {};
  const perProcessCpuByPhase = {};
  const topCpuSpikes = [];

  for (const phase of phases) {
    const rows = processos.filter((r) => r.Phase === phase);
    const timestamps = [...new Set(rows.map((r) => r.Time))];

    // Group by process name per timestamp to get total WorkingSetMB & PrivateMB per timestamp
    const procNames = [...new Set(rows.map((r) => r.Process))];
    processMemoryByPhase[phase] = {};
    for (const proc of procNames) {
      const wsPerTs = [];
      const privPerTs = [];
      const pidCounts = [];
      for (const ts of timestamps) {
        const tsRows = rows.filter((r) => r.Time === ts && r.Process === proc);
        if (tsRows.length === 0) continue;
        pidCounts.push(tsRows.length);
        wsPerTs.push(tsRows.reduce((s, r) => s + (parseNum(r.WorkingSetMB) ?? 0), 0));
        privPerTs.push(tsRows.reduce((s, r) => s + (parseNum(r.PrivateMB) ?? 0), 0));
      }
      processMemoryByPhase[phase][proc] = {
        timestampsPresent: wsPerTs.length,
        avgPidCount: round(pidCounts.reduce((a, b) => a + b, 0) / pidCounts.length, 2),
        totalWorkingSetMB: summarize(wsPerTs),
        totalPrivateMB: summarize(privPerTs),
      };
    }

    // Per-PID CPU_OneCorePct & CPU_TotalPct & Memory
    const pidMap = new Map();
    for (const r of rows) {
      const pid = Number(r.PID);
      const key = `${r.Process}:${pid}`;
      if (!pidMap.has(key)) {
        pidMap.set(key, {
          phase,
          process: r.Process,
          pid,
          totalRows: 0,
          oneCoreVals: [],
          totalCpuVals: [],
          wsVals: [],
          privVals: [],
          ge50Count: 0,
          ge80Count: 0,
          maxOneCoreTime: null,
          maxOneCoreVal: -1,
        });
      }
      const entry = pidMap.get(key);
      entry.totalRows++;
      const oneCore = parseNum(r.CPU_OneCorePct);
      const totalCpu = parseNum(r.CPU_TotalPct);
      const ws = parseNum(r.WorkingSetMB);
      const priv = parseNum(r.PrivateMB);

      if (oneCore !== null) {
        entry.oneCoreVals.push(oneCore);
        if (oneCore >= 50) entry.ge50Count++;
        if (oneCore >= 80) entry.ge80Count++;
        if (oneCore > entry.maxOneCoreVal) {
          entry.maxOneCoreVal = oneCore;
          entry.maxOneCoreTime = r.Time;
        }
        if (oneCore >= 30) {
          topCpuSpikes.push({
            phase,
            time: r.Time,
            process: r.Process,
            pid,
            cpuOneCorePct: oneCore,
            cpuTotalPct: totalCpu,
            workingSetMB: ws,
            privateMB: priv,
          });
        }
      }
      if (totalCpu !== null) entry.totalCpuVals.push(totalCpu);
      if (ws !== null) entry.wsVals.push(ws);
      if (priv !== null) entry.privVals.push(priv);
    }

    const pidStats = [...pidMap.values()].map((e) => ({
      process: e.process,
      pid: e.pid,
      totalRows: e.totalRows,
      cpuSamples: e.oneCoreVals.length,
      cpuOneCorePct: {
        ...summarize(e.oneCoreVals),
        samplesGe50Pct: e.ge50Count,
        samplesGe80Pct: e.ge80Count,
        peakTime: e.maxOneCoreTime,
      },
      cpuTotalPct: summarize(e.totalCpuVals),
      workingSetMB: summarize(e.wsVals),
      privateMB: summarize(e.privVals),
    }));

    pidStats.sort((a, b) => (b.cpuOneCorePct.max ?? -1) - (a.cpuOneCorePct.max ?? -1));
    perPidCpuByPhase[phase] = pidStats;

    // Aggregate CPU_OneCorePct by Process name (all PIDs pooled and per-timestamp sum)
    perProcessCpuByPhase[phase] = {};
    for (const proc of procNames) {
      const procRows = rows.filter((r) => r.Process === proc);
      const allOneCore = procRows.map((r) => parseNum(r.CPU_OneCorePct)).filter((v) => v !== null);
      const tsSumOneCore = [];
      for (const ts of timestamps) {
        const vals = procRows
          .filter((r) => r.Time === ts)
          .map((r) => parseNum(r.CPU_OneCorePct))
          .filter((v) => v !== null);
        if (vals.length > 0) {
          tsSumOneCore.push(vals.reduce((a, b) => a + b, 0));
        }
      }
      perProcessCpuByPhase[phase][proc] = {
        pooledOneCorePct: {
          ...summarize(allOneCore),
          samplesGe50Pct: allOneCore.filter((v) => v >= 50).length,
          samplesGe80Pct: allOneCore.filter((v) => v >= 80).length,
        },
        sumOneCorePctPerTimestamp: summarize(tsSumOneCore),
      };
    }
  }

  topCpuSpikes.sort((a, b) => b.cpuOneCorePct - a.cpuOneCorePct);

  // 3. GPU analysis (by phase, PID, and engtype)
  const gpuByPhase = {};
  for (const phase of phases) {
    const rows = gpu.filter((r) => r.Phase === phase);
    const totalRecursosSamples = recursosByPhase[phase]?.samples ?? 0;

    const parsedRows = rows.map((r) => ({
      time: r.Time,
      engine: r.Engine,
      utilization: parseNum(r.Utilization) ?? 0,
      ...parseEngineString(r.Engine),
    }));

    // Overall engine row stats
    const allUtils = parsedRows.map((r) => r.utilization);

    // By engine type (engtype)
    const engTypes = [...new Set(parsedRows.map((r) => r.engtype))];
    const byEngType = {};
    for (const et of engTypes) {
      const etRows = parsedRows.filter((r) => r.engtype === et);
      // Also compute sum across PIDs per timestamp where present
      const tsMap = new Map();
      for (const r of etRows) {
        tsMap.set(r.time, (tsMap.get(r.time) ?? 0) + r.utilization);
      }
      const tsSums = [...tsMap.values()];
      // Also zero-padded across all phase timestamps
      const sumWithZeros = tsSums.reduce((a, b) => a + b, 0);
      byEngType[et] = {
        nonZeroEngineRows: etRows.length,
        timestampsWithActivity: tsSums.length,
        totalPhaseTimestamps: totalRecursosSamples,
        rowUtilizationPct: summarize(etRows.map((r) => r.utilization)),
        timestampSumUtilizationPct: summarize(tsSums),
        avgAcrossAllPhaseTimestampsPct:
          totalRecursosSamples > 0 ? round(sumWithZeros / totalRecursosSamples, 2) : null,
      };
    }

    // By PID + engtype
    const pidEngMap = new Map();
    for (const r of parsedRows) {
      const key = `${r.pid}:${r.engtype}`;
      if (!pidEngMap.has(key)) {
        pidEngMap.set(key, {
          pid: r.pid,
          process: pidToName.get(r.pid) ?? 'unknown',
          engtype: r.engtype,
          engId: r.eng,
          utils: [],
        });
      }
      pidEngMap.get(key).utils.push(r.utilization);
    }

    const byPidAndEngine = [...pidEngMap.values()]
      .map((item) => {
        const s = summarize(item.utils);
        const sumUtil = item.utils.reduce((a, b) => a + b, 0);
        return {
          pid: item.pid,
          process: item.process,
          engtype: item.engtype,
          engId: item.engId,
          activeSamples: item.utils.length,
          totalPhaseSamples: totalRecursosSamples,
          activeSampleStatsPct: s,
          avgAcrossAllPhaseSamplesPct:
            totalRecursosSamples > 0 ? round(sumUtil / totalRecursosSamples, 2) : null,
        };
      })
      .sort((a, b) => (b.activeSampleStatsPct.max ?? 0) - (a.activeSampleStatsPct.max ?? 0));

    gpuByPhase[phase] = {
      activeEngineRows: parsedRows.length,
      maxSingleEngineRowPct: summarize(allUtils).max,
      byEngType,
      byPidAndEngine,
    };
  }

  // 4. Preliminary table verification summary
  const preliminaryTableVerification = {};
  for (const phase of phases) {
    const rec = recursosByPhase[phase];
    const braveMem = processMemoryByPhase[phase]?.brave;
    const chatgptMem = processMemoryByPhase[phase]?.ChatGPT;
    const webviewMem = processMemoryByPhase[phase]?.msedgewebview2;
    const gpuPhase = gpuByPhase[phase];
    preliminaryTableVerification[phase] = {
      samples: rec.samples,
      durationSec: rec.durationSec,
      cpuAvgPct: rec.cpuPct.avg,
      cpuPeakPct: rec.cpuPct.max,
      minAvailableRamMB: rec.availableMB.min,
      maxAvailableRamMB: rec.availableMB.max,
      braveAvgWorkingSetMB: braveMem?.totalWorkingSetMB.avg ?? null,
      braveAvgPrivateMB: braveMem?.totalPrivateMB.avg ?? null,
      braveMaxWorkingSetMB: braveMem?.totalWorkingSetMB.max ?? null,
      chatgptAppAvgWorkingSetMB: chatgptMem?.totalWorkingSetMB.avg ?? null,
      webview2AvgWorkingSetMB: webviewMem?.totalWorkingSetMB.avg ?? null,
      maxGpuEngineUtilPct: gpuPhase.maxSingleEngineRowPct,
      maxGpu3DSumTimestampPct: gpuPhase.byEngType['3D']?.timestampSumUtilizationPct.max ?? null,
      diskQueueAvg: rec.diskQueue.avg,
      diskQueueMax: rec.diskQueue.max,
      avgNetworkBytesPerSec: rec.networkBytesPerSec.avg,
      maxNetworkBytesPerSec: rec.networkBytesPerSec.max,
      pagesInputNonZeroSamples: rec.pagesInputPerSec.nonZeroSamples,
      pagesInputMax: rec.pagesInputPerSec.max,
    };
  }

  const report = {
    generatedAt: new Date().toISOString(),
    sourceDir: DIAG_DIR,
    sistema,
    eventos,
    preliminaryTableVerification,
    recursosByPhase,
    processMemoryByPhase,
    perProcessCpuByPhase,
    perPidCpuByPhase,
    topCpuSpikes: topCpuSpikes.slice(0, 30),
    gpuByPhase,
  };

  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2), 'utf8');

  // Build Markdown report
  const md = [];
  md.push('# Diagnostic Bundle Audit (`ChatGPT-Diagnostico-20261201-170758`)');
  md.push('');
  md.push(`- **Source**: \`${DIAG_DIR}\``);
  md.push(`- **Generated**: ${report.generatedAt}`);
  md.push(`- **OS**: ${sistema.Caption} (Version ${sistema.Version}, Build ${sistema.BuildNumber})`);
  md.push(`- **CPU**: ${sistema.Name} (${sistema.NumberOfCores} cores / ${sistema.NumberOfLogicalProcessors} logical)`);
  md.push(
    `- **RAM**: ${round(Number(sistema.TotalVisibleMemorySize) / 1024, 1)} MB total visible, ${round(
      Number(sistema.FreePhysicalMemory) / 1024,
      1
    )} MB free at capture start`
  );
  md.push(
    `- **GPU**: ${sistema.Name_1 || 'NVIDIA GeForce RTX 3060'} | Driver ${sistema.DriverVersion} (${sistema.DriverDate}) | Refresh ${sistema.CurrentRefreshRate} Hz`
  );
  md.push('');

  md.push('## 1. Preliminary Table Verification (ChatGPT vs Gemini)');
  md.push('');
  md.push('| Metric | ChatGPT Phase | Gemini Phase | Notes |');
  md.push('| --- | ---: | ---: | --- |');
  const c = preliminaryTableVerification.ChatGPT;
  const g = preliminaryTableVerification.Gemini;
  md.push(`| Samples / Duration (s) | ${c.samples} (${c.durationSec}s) | ${g.samples} (${g.durationSec}s) | ~2.37s sampling interval |`);
  md.push(`| Total System CPU Avg / Peak (%) | ${c.cpuAvgPct}% / ${c.cpuPeakPct}% | ${g.cpuAvgPct}% / ${g.cpuPeakPct}% | From \`recursos.csv\` |`);
  md.push(`| Min Available RAM (MB) | ${c.minAvailableRamMB} MB | ${g.minAvailableRamMB} MB | Healthy (~18.6 GB free) |`);
  md.push(
    `| Brave Avg RAM (WorkingSet / Private) | ${c.braveAvgWorkingSetMB} MB / ${c.braveAvgPrivateMB} MB | ${g.braveAvgWorkingSetMB} MB / ${g.braveAvgPrivateMB} MB | Sum across Brave PIDs per timestamp |`
  );
  md.push(
    `| ChatGPT Desktop + WebView2 Avg WS | ${c.chatgptAppAvgWorkingSetMB} MB + ${c.webview2AvgWorkingSetMB} MB | ${g.chatgptAppAvgWorkingSetMB} MB + ${g.webview2AvgWorkingSetMB} MB | Idle/backgrounded during test |`
  );
  md.push(
    `| Max Single-Engine GPU Util (%) | ${c.maxGpuEngineUtilPct}% | ${g.maxGpuEngineUtilPct}% | PID 28420 (\`brave\`) \`engtype_3D\` |`
  );
  md.push(
    `| Max Combined 3D GPU Util (per timestamp) | ${c.maxGpu3DSumTimestampPct}% | ${g.maxGpu3DSumTimestampPct}% | Sum of PIDs on \`engtype_3D\` |`
  );
  md.push(`| Disk Queue Avg / Max | ${c.diskQueueAvg} / ${c.diskQueueMax} | ${g.diskQueueAvg} / ${g.diskQueueMax} | Zero disk queue saturation |`);
  md.push(
    `| Network Traffic Avg / Max (bytes/s) | ${c.avgNetworkBytesPerSec} / ${c.maxNetworkBytesPerSec} | ${g.avgNetworkBytesPerSec} / ${g.maxNetworkBytesPerSec} | Streaming vs page load |`
  );
  md.push(
    `| Hard Page Faults (\`PagesInputPerSec\` > 0) | ${c.pagesInputNonZeroSamples} sample(s) (max ${c.pagesInputMax}/s) | ${g.pagesInputNonZeroSamples} sample(s) (max ${g.pagesInputMax}/s) | Occasional small spikes |`
  );
  md.push('');

  md.push('## 2. Per-PID `CPU_OneCorePct` Analysis (`processos.csv`)');
  md.push('');
  md.push('Note: The first sample timestamp in each phase has blank `CPU_OneCorePct` / `CPU_TotalPct` (leaving 23 valid CPU samples per persistent PID in ChatGPT and 25 in Gemini).');
  md.push('');

  for (const phase of phases) {
    md.push(`### ${phase} Phase — Top PIDs by Peak \`CPU_OneCorePct\``);
    md.push('');
    md.push('| Process | PID | Samples | Avg (%) | P95 (%) | Max (%) | >=50% | >=80% | Avg WS (MB) | Max Private (MB) | Peak Time |');
    md.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |');
    for (const p of perPidCpuByPhase[phase].slice(0, 15)) {
      md.push(
        `| ${p.process} | ${p.pid} | ${p.cpuSamples} | ${p.cpuOneCorePct.avg ?? '-'} | ${p.cpuOneCorePct.p95 ?? '-'} | ${p.cpuOneCorePct.max ?? '-'} | ${p.cpuOneCorePct.samplesGe50Pct} | ${p.cpuOneCorePct.samplesGe80Pct} | ${p.workingSetMB.avg ?? '-'} | ${p.privateMB.max ?? '-'} | ${p.cpuOneCorePct.peakTime ?? '-'} |`
      );
    }
    md.push('');
  }

  md.push('### Single-Thread Spike Check (>= 50% and >= 80% of 1 Logical Core)');
  md.push('');
  for (const phase of phases) {
    const ge50 = perPidCpuByPhase[phase].filter((p) => p.cpuOneCorePct.samplesGe50Pct > 0);
    const ge80 = perPidCpuByPhase[phase].filter((p) => p.cpuOneCorePct.samplesGe80Pct > 0);
    md.push(
      `- **${phase}**: ${ge50.length} PID(s) >= 50% one-core (${
        ge50.map((p) => `${p.process} PID ${p.pid}: max ${p.cpuOneCorePct.max}% (${p.cpuOneCorePct.samplesGe50Pct}x)`).join(', ') || 'none'
      }); ${ge80.length} PID(s) >= 80% one-core (${
        ge80.map((p) => `${p.process} PID ${p.pid}: max ${p.cpuOneCorePct.max}% (${p.cpuOneCorePct.samplesGe80Pct}x)`).join(', ') || 'none'
      }).`
    );
  }
  md.push('');

  md.push('## 3. GPU Engine Utilization Analysis (`gpu.csv`)');
  md.push('');
  for (const phase of phases) {
    const gp = gpuByPhase[phase];
    md.push(`### ${phase} Phase`);
    md.push('');
    md.push('**By Engine Type (`engtype`):**');
    md.push('');
    md.push('| Engine Type | Active Rows | Timestamps w/ Activity | Avg When Active (%) | Avg Across All Timestamps (%) | Max Timestamp Sum (%) |');
    md.push('| --- | ---: | ---: | ---: | ---: | ---: |');
    for (const [et, stats] of Object.entries(gp.byEngType)) {
      md.push(
        `| ${et} | ${stats.nonZeroEngineRows} | ${stats.timestampsWithActivity}/${stats.totalPhaseTimestamps} | ${stats.rowUtilizationPct.avg}% | ${stats.avgAcrossAllPhaseTimestampsPct}% | ${stats.timestampSumUtilizationPct.max}% |`
      );
    }
    md.push('');
    md.push('**By PID & Engine:**');
    md.push('');
    md.push('| PID | Process | Engine Type | Active Samples | Avg When Active (%) | P95 (%) | Max (%) | Avg Across All Samples (%) |');
    md.push('| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |');
    for (const item of gp.byPidAndEngine) {
      md.push(
        `| ${item.pid} | ${item.process} | ${item.engtype} | ${item.activeSamples}/${item.totalPhaseSamples} | ${item.activeSampleStatsPct.avg}% | ${item.activeSampleStatsPct.p95}% | ${item.activeSampleStatsPct.max}% | ${item.avgAcrossAllPhaseSamplesPct}% |`
      );
    }
    md.push('');
  }

  md.push('## 4. Event Log Snapshot (`eventos.csv`)');
  md.push('');
  if (eventos.length === 0) {
    md.push('- No events recorded.');
  } else {
    md.push('| TimeCreated | Id | ProviderName | LevelDisplayName |');
    md.push('| --- | ---: | --- | --- |');
    for (const ev of eventos) {
      md.push(`| ${ev.TimeCreated} | ${ev.Id} | ${ev.ProviderName} | ${ev.LevelDisplayName} |`);
    }
  }
  md.push('');

  fs.writeFileSync(OUT_MD, md.join('\n'), 'utf8');
  console.log(`Wrote ${OUT_JSON} and ${OUT_MD}`);
}

main();
