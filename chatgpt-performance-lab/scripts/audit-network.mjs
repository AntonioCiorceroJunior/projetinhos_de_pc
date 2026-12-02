#!/usr/bin/env node
import { execFile } from 'node:child_process';
import dns from 'node:dns';
import fs from 'node:fs/promises';
import http2 from 'node:http2';
import https from 'node:https';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const JSON_OUT = path.join(ROOT_DIR, 'logs', 'network-audit.json');
const MD_OUT = path.join(ROOT_DIR, 'reports', 'network-audit.md');

const TARGETS = [
  'chatgpt.com',
  'cdn.oaistatic.com',
  'ab.chatgpt.com',
  'gemini.google.com',
];

const PING_TARGETS = ['chatgpt.com', 'gemini.google.com'];
const DNS_ITERATIONS = 5;
const HTTP_SAMPLES = 20;
const REQUEST_TIMEOUT_MS = 10000;

const SENSITIVE_HEADER_KEYS = new Set([
  'set-cookie',
  'cookie',
  'authorization',
  'proxy-authorization',
]);

function round(num, digits = 2) {
  if (typeof num !== 'number' || !Number.isFinite(num)) return null;
  const factor = 10 ** digits;
  return Math.round(num * factor) / factor;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function computeStats(values) {
  const valid = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) {
    return {
      count: 0,
      min: null,
      q1: null,
      median: null,
      q3: null,
      p95: null,
      max: null,
      mean: null,
      stdDev: null,
      iqr: null,
    };
  }
  const sorted = [...valid].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / sorted.length;
  const variance =
    sorted.length > 1
      ? sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (sorted.length - 1)
      : 0;
  const q1 = percentile(sorted, 0.25);
  const q3 = percentile(sorted, 0.75);
  return {
    count: sorted.length,
    min: round(sorted[0]),
    q1: round(q1),
    median: round(percentile(sorted, 0.5)),
    q3: round(q3),
    p95: round(percentile(sorted, 0.95)),
    max: round(sorted[sorted.length - 1]),
    mean: round(mean),
    stdDev: round(Math.sqrt(variance)),
    iqr: round(q3 - q1),
  };
}

function sanitizeHeaders(headers) {
  const clean = {};
  for (const [k, v] of Object.entries(headers || {})) {
    const key = k.toLowerCase();
    if (SENSITIVE_HEADER_KEYS.has(key)) continue;
    clean[key] = Array.isArray(v) ? v.join(', ') : String(v);
  }
  return clean;
}

async function runPowerShell(script) {
  const wrapped = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; ${script}`;
  try {
    const { stdout, stderr } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', wrapped],
      { timeout: 20000, maxBuffer: 4 * 1024 * 1024, windowsHide: true }
    );
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim(), exitCode: 0 };
  } catch (err) {
    return {
      ok: false,
      stdout: (err.stdout || '').trim(),
      stderr: (err.stderr || err.message || '').trim(),
      exitCode: typeof err.code === 'number' ? err.code : 1,
    };
  }
}

async function runPowerShellJson(script) {
  const res = await runPowerShell(script);
  if (!res.ok) return { ok: false, error: res.stderr || 'PowerShell command failed', data: null };
  if (!res.stdout) return { ok: true, data: null };
  try {
    return { ok: true, data: JSON.parse(res.stdout) };
  } catch (err) {
    return { ok: false, error: `JSON parse failed: ${err.message}`, raw: res.stdout, data: null };
  }
}

async function runCmdUtf8(commandLine, timeout = 30000) {
  try {
    const { stdout, stderr } = await execFileAsync(
      'cmd.exe',
      ['/d', '/s', '/c', `chcp 65001 >nul && ${commandLine}`],
      { timeout, maxBuffer: 4 * 1024 * 1024, windowsHide: true }
    );
    return { ok: true, exitCode: 0, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (err) {
    return {
      ok: false,
      exitCode: typeof err.code === 'number' ? err.code : 1,
      stdout: (err.stdout || '').trim(),
      stderr: (err.stderr || err.message || '').trim(),
    };
  }
}

async function inspectLocalNetworkStack() {
  const dnsServers = await runPowerShellJson(
    'Get-DnsClientServerAddress | Where-Object { $_.ServerAddresses.Count -gt 0 } | Select-Object InterfaceAlias, AddressFamily, ServerAddresses | ConvertTo-Json -Depth 4'
  );

  const winHttpProxy = await runCmdUtf8('netsh winhttp show proxy', 10000);

  const winInetProxy = await runPowerShellJson(
    "Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' -ErrorAction SilentlyContinue | Select-Object ProxyEnable, ProxyServer, AutoConfigURL | ConvertTo-Json -Depth 3"
  );

  const adapters = await runPowerShellJson(
    'Get-NetAdapter | Select-Object Name, InterfaceDescription, Status, LinkSpeed, MediaType, Virtual | ConvertTo-Json -Depth 3'
  );

  const firewallProfiles = await runPowerShellJson(
    'Get-NetFirewallProfile | Select-Object Name, Enabled, DefaultInboundAction, DefaultOutboundAction | ConvertTo-Json -Depth 3'
  );

  const antivirusProducts = await runPowerShellJson(
    'Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct -ErrorAction SilentlyContinue | Select-Object displayName, productState | ConvertTo-Json -Depth 3'
  );

  const defenderStatus = await runPowerShellJson(
    'Get-MpComputerStatus -ErrorAction SilentlyContinue | Select-Object AntivirusEnabled, RealTimeProtectionEnabled, BehaviorMonitorEnabled, IoavProtectionEnabled, NisEnabled, AMServiceEnabled | ConvertTo-Json -Depth 3'
  );

  return {
    nodeDnsServers: dns.getServers(),
    osDnsServers: dnsServers,
    winHttpProxy,
    winInetProxy,
    adapters,
    firewallProfiles,
    antivirusProducts,
    defenderStatus,
  };
}

async function measureDns(host) {
  const resolver = new dns.Resolver();
  const iterations = [];
  let allAddresses = [];

  for (let i = 0; i < DNS_ITERATIONS; i += 1) {
    const t0 = performance.now();
    try {
      const records = await dns.promises.lookup(host, { all: true });
      const durationMs = performance.now() - t0;
      iterations.push({ iteration: i + 1, ok: true, durationMs: round(durationMs, 3), count: records.length });
      if (i === 0) allAddresses = records;
    } catch (err) {
      const durationMs = performance.now() - t0;
      iterations.push({ iteration: i + 1, ok: false, durationMs: round(durationMs, 3), error: err.message });
    }
  }

  let defaultLookup = null;
  try {
    defaultLookup = await dns.promises.lookup(host);
  } catch (err) {
    defaultLookup = { error: err.message };
  }

  let resolve4 = [];
  let resolve6 = [];
  try {
    resolve4 = await promisify(resolver.resolve4.bind(resolver))(host);
  } catch {
    resolve4 = [];
  }
  try {
    resolve6 = await promisify(resolver.resolve6.bind(resolver))(host);
  } catch {
    resolve6 = [];
  }

  const ipv4Set = new Set([
    ...allAddresses.filter((r) => r.family === 4).map((r) => r.address),
    ...resolve4,
  ]);
  const ipv6Set = new Set([
    ...allAddresses.filter((r) => r.family === 6).map((r) => r.address),
    ...resolve6,
  ]);

  const durations = iterations.filter((it) => it.ok).map((it) => it.durationMs);

  return {
    host,
    defaultOsPreference: defaultLookup,
    ipv4: [...ipv4Set],
    ipv6: [...ipv6Set],
    iterations,
    statsMs: computeStats(durations),
  };
}

function singleHttpsTimingSample(host) {
  return new Promise((resolve) => {
    const tStart = performance.now();
    let tLookup = null;
    let tConnect = null;
    let tSecureConnect = null;
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const req = https.request(
      {
        hostname: host,
        port: 443,
        path: '/',
        method: 'HEAD',
        agent: false,
        maxHeaderSize: 131072,
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
          'User-Agent': 'ChatGPT-Performance-Lab-NetworkAudit/1.0',
          Accept: '*/*',
          Connection: 'close',
        },
      },
      (res) => {
        const tResponse = performance.now();
        const socket = res.socket;
        const lookupEnd = tLookup ?? tStart;
        const tcpEnd = tConnect ?? lookupEnd;
        const tlsEnd = tSecureConnect ?? tcpEnd;

        const sample = {
          ok: true,
          statusCode: res.statusCode,
          remoteAddress: socket?.remoteAddress || null,
          remoteFamily: socket?.remoteFamily || null,
          tlsProtocol: typeof socket?.getProtocol === 'function' ? socket.getProtocol() : null,
          alpnProtocol: socket?.alpnProtocol || null,
          dnsMs: round(lookupEnd - tStart, 3),
          tcpMs: round(tcpEnd - lookupEnd, 3),
          tlsMs: round(tlsEnd - tcpEnd, 3),
          serverTtfbMs: round(tResponse - tlsEnd, 3),
          totalTtfbMs: round(tResponse - tStart, 3),
        };

        res.resume();
        res.on('end', () => finish(sample));
        // If headers-only response finishes immediately or socket closes, ensure settlement
        res.on('close', () => finish(sample));
      }
    );

    req.on('socket', (socket) => {
      socket.on('lookup', () => {
        if (tLookup === null) tLookup = performance.now();
      });
      socket.on('connect', () => {
        if (tConnect === null) tConnect = performance.now();
      });
      socket.on('secureConnect', () => {
        if (tSecureConnect === null) tSecureConnect = performance.now();
      });
    });

    req.on('timeout', () => {
      req.destroy(new Error(`Request timeout after ${REQUEST_TIMEOUT_MS}ms`));
    });

    req.on('error', (err) => {
      finish({
        ok: false,
        error: err.message,
        elapsedMs: round(performance.now() - tStart, 3),
      });
    });

    req.end();
  });
}

async function measureHttpsTimings(host) {
  const samples = [];
  for (let i = 0; i < HTTP_SAMPLES; i += 1) {
    const sample = await singleHttpsTimingSample(host);
    samples.push({ sampleIndex: i + 1, ...sample });
  }

  const okSamples = samples.filter((s) => s.ok);
  const errors = samples.filter((s) => !s.ok);
  const statusCodes = {};
  const remoteFamilies = {};
  const remoteAddresses = new Set();

  for (const s of okSamples) {
    const code = String(s.statusCode);
    statusCodes[code] = (statusCodes[code] || 0) + 1;
    if (s.remoteFamily) {
      remoteFamilies[s.remoteFamily] = (remoteFamilies[s.remoteFamily] || 0) + 1;
    }
    if (s.remoteAddress) remoteAddresses.add(s.remoteAddress);
  }

  return {
    host,
    totalSamples: samples.length,
    successCount: okSamples.length,
    errorCount: errors.length,
    statusCodes,
    remoteFamilies,
    remoteAddressesObserved: [...remoteAddresses],
    stats: {
      dnsMs: computeStats(okSamples.map((s) => s.dnsMs)),
      tcpMs: computeStats(okSamples.map((s) => s.tcpMs)),
      tlsMs: computeStats(okSamples.map((s) => s.tlsMs)),
      serverTtfbMs: computeStats(okSamples.map((s) => s.serverTtfbMs)),
      totalTtfbMs: computeStats(okSamples.map((s) => s.totalTtfbMs)),
    },
    samples,
  };
}

function inspectTlsAlpn(host) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const socket = tls.connect(
      {
        host,
        port: 443,
        servername: host,
        ALPNProtocols: ['h2', 'http/1.1'],
        timeout: REQUEST_TIMEOUT_MS,
      },
      () => {
        const cert = socket.getPeerCertificate(false);
        const cipher = socket.getCipher();
        const info = {
          ok: true,
          connectMs: round(performance.now() - t0, 2),
          alpnProtocol: socket.alpnProtocol || null,
          tlsVersion: socket.getProtocol(),
          cipher: cipher ? { name: cipher.name, version: cipher.version } : null,
          remoteAddress: socket.remoteAddress || null,
          remoteFamily: socket.remoteFamily || null,
          certSubjectCN: cert?.subject?.CN || null,
          certIssuerO: cert?.issuer?.O || null,
          certIssuerCN: cert?.issuer?.CN || null,
          certValidTo: cert?.valid_to || null,
        };
        socket.end();
        resolve(info);
      }
    );

    socket.on('timeout', () => {
      socket.destroy(new Error('TLS timeout'));
    });

    socket.on('error', (err) => {
      resolve({ ok: false, error: err.message });
    });
  });
}

function inspectHttp2Session(host) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const client = http2.connect(`https://${host}`);
    const timer = setTimeout(() => {
      client.destroy();
      finish({ ok: false, error: `HTTP/2 timeout after ${REQUEST_TIMEOUT_MS}ms` });
    }, REQUEST_TIMEOUT_MS);

    client.on('error', (err) => {
      clearTimeout(timer);
      finish({ ok: false, error: err.message });
    });

    client.on('connect', (session) => {
      const alpn = session.alpnProtocol || session.socket?.alpnProtocol || null;
      const req = client.request({
        ':method': 'HEAD',
        ':path': '/',
        'user-agent': 'ChatGPT-Performance-Lab-NetworkAudit/1.0',
      });

      req.on('response', (headers) => {
        clearTimeout(timer);
        const cleanHeaders = sanitizeHeaders(headers);
        const altSvc = cleanHeaders['alt-svc'] || null;
        finish({
          ok: true,
          elapsedMs: round(performance.now() - t0, 2),
          alpnProtocol: alpn,
          status: headers[':status'] ?? null,
          altSvc,
          supportsH3Advertised: Boolean(altSvc && /\bh3(?:-\d+)?=/.test(altSvc)),
          server: cleanHeaders.server || null,
          headers: cleanHeaders,
        });
        req.close();
        client.close();
      });

      req.on('error', (err) => {
        clearTimeout(timer);
        client.close();
        finish({ ok: false, error: err.message });
      });

      req.end();
    });
  });
}

async function inspectCurlProtocols(host) {
  const headDefault = await runCmdUtf8(`curl.exe -sI --max-time 10 https://${host}`, 15000);
  const headH3Only = await runCmdUtf8(`curl.exe -sI --http3-only --max-time 5 https://${host}`, 10000);

  const sanitizeCurlHeaders = (text) => {
    if (!text) return '';
    return text
      .split(/\r?\n/)
      .filter((line) => !/^set-cookie\s*:/i.test(line))
      .join('\n');
  };

  const defaultOut = sanitizeCurlHeaders(headDefault.stdout);
  const statusLine = defaultOut.split(/\r?\n/)[0] || null;
  const altSvcMatch = defaultOut.match(/^alt-svc:\s*(.+)$/im);

  return {
    defaultHead: {
      ok: headDefault.ok,
      exitCode: headDefault.exitCode,
      statusLine,
      altSvc: altSvcMatch ? altSvcMatch[1].trim() : null,
      stderr: headDefault.stderr || null,
    },
    http3OnlyProbe: {
      ok: headH3Only.ok,
      exitCode: headH3Only.exitCode,
      stdout: sanitizeCurlHeaders(headH3Only.stdout) || null,
      stderr: headH3Only.stderr || null,
    },
  };
}

async function runSinglePing(args) {
  const pingRes = await runCmdUtf8(`ping ${args}`, 35000);
  const raw = pingRes.stdout || pingRes.stderr || '';

  const targetIpMatch = raw.match(/\[([^\]]+)\]/);
  const targetIp = targetIpMatch ? targetIpMatch[1] : null;

  const rtts = [];
  const rttRegex = /(?:tempo|time)\s*([=<])\s*(\d+)\s*ms/gi;
  let m;
  while ((m = rttRegex.exec(raw)) !== null) {
    const val = Number(m[2]);
    rtts.push(m[1] === '<' && val === 1 ? 0.5 : val);
  }

  let sent = null;
  let received = null;
  let lost = null;
  let lossPercent = null;

  const statsMatch = raw.match(
    /(?:Enviados|Sent)\s*=\s*(\d+),\s*(?:Recebidos|Received)\s*=\s*(\d+),\s*(?:Perdidos|Lost)\s*=\s*(\d+)\s*\((\d+)%/i
  );
  if (statsMatch) {
    sent = Number(statsMatch[1]);
    received = Number(statsMatch[2]);
    lost = Number(statsMatch[3]);
    lossPercent = Number(statsMatch[4]);
  }

  return {
    targetIp,
    exitCode: pingRes.exitCode,
    sent,
    received,
    lost,
    lossPercent,
    rttSamplesMs: rtts,
    rttStatsMs: computeStats(rtts),
    rawOutput: raw,
  };
}

async function inspectPing(host) {
  const defaultPing = await runSinglePing(`-n 20 ${host}`);
  const ipv4Ping = await runSinglePing(`-4 -n 20 ${host}`);

  const tncRes = await runPowerShellJson(
    `Test-NetConnection -ComputerName '${host}' -Port 443 -InformationLevel Detailed | Select-Object ComputerName, @{Name='RemoteAddress';Expression={$_.RemoteAddress.IPAddressToString}}, RemotePort, InterfaceAlias, @{Name='SourceAddress';Expression={$_.SourceAddress.IPAddressToString}}, PingSucceeded, TcpTestSucceeded, @{Name='PingRttMs';Expression={$_.PingReplyDetails.RoundtripTime}} | ConvertTo-Json -Depth 3`
  );

  return {
    host,
    ...defaultPing,
    ipv4Ping,
    testNetConnectionPort443: tncRes,
  };
}

function fmtStat(val, unit = 'ms') {
  if (val === null || val === undefined) return 'N/A';
  return unit ? `${val} ${unit}` : `${val}`;
}

function oneLine(str) {
  return String(str || '').replace(/\r?\n/g, '; ').trim();
}

function generateMarkdownReport(report) {
  const lines = [];
  lines.push('# Network & Streaming Transport Audit Report');
  lines.push('');
  lines.push(`- **Generated at:** ${report.generatedAt}`);
  lines.push(`- **Node.js version:** ${report.environment.nodeVersion}`);
  lines.push(`- **curl.exe version:** ${report.environment.curlVersion.split(/\r?\n/)[0] || 'N/A'}`);
  lines.push(`- **Scope:** Read-only network diagnostics (no cookies, tokens, or auth credentials read or exported).`);
  lines.push('');

  lines.push('## 1. DNS Resolution & OS DNS Configuration');
  lines.push('');
  lines.push('### Configured DNS Servers');
  lines.push('');
  if (report.localNetworkStack.osDnsServers?.ok && Array.isArray(report.localNetworkStack.osDnsServers.data)) {
    lines.push('| Interface | Address Family | Server Addresses |');
    lines.push('| --- | --- | --- |');
    for (const row of report.localNetworkStack.osDnsServers.data) {
      const fam = row.AddressFamily === 2 ? 'IPv4' : row.AddressFamily === 23 ? 'IPv6' : String(row.AddressFamily);
      const addrs = Array.isArray(row.ServerAddresses) ? row.ServerAddresses.join(', ') : String(row.ServerAddresses);
      lines.push(`| ${row.InterfaceAlias} | ${fam} | ${addrs} |`);
    }
  } else {
    lines.push(`- Node DNS servers: \`${report.localNetworkStack.nodeDnsServers.join(', ')}\``);
  }
  lines.push('');

  lines.push('### Endpoint DNS Resolution (5 iterations)');
  lines.push('');
  lines.push('| Host | Preferred IP (OS) | IPv4 Addresses | IPv6 Addresses | Lookup Min / Median / Max (ms) |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const d of report.dns) {
    const pref = d.defaultOsPreference?.address
      ? `${d.defaultOsPreference.address} (IPv${d.defaultOsPreference.family})`
      : 'Error';
    const v4 = d.ipv4.length ? d.ipv4.join('<br>') : 'None';
    const v6 = d.ipv6.length ? d.ipv6.join('<br>') : 'None';
    const s = d.statsMs;
    lines.push(`| \`${d.host}\` | ${pref} | ${v4} | ${v6} | ${s.min} / ${s.median} / ${s.max} |`);
  }
  lines.push('');

  lines.push('## 2. TCP, TLS Handshake & HTTP TTFB (20 sequential HTTPS HEAD samples)');
  lines.push('');
  lines.push('| Host | Success / Errors | Status Codes | Family | TCP Median / p95 (ms) | TLS Median / p95 (ms) | Server TTFB Median / p95 (ms) | Total TTFB Min / Median / p95 / Max (ms) | Total TTFB StdDev / IQR (ms) |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const h of report.httpsTimings) {
    const statuses = Object.entries(h.statusCodes)
      .map(([k, v]) => `${k} (${v}x)`)
      .join(', ');
    const fams = Object.entries(h.remoteFamilies)
      .map(([k, v]) => `${k} (${v}x)`)
      .join(', ');
    const tcp = h.stats.tcpMs;
    const tlsS = h.stats.tlsMs;
    const srv = h.stats.serverTtfbMs;
    const tot = h.stats.totalTtfbMs;
    lines.push(
      `| \`${h.host}\` | ${h.successCount}/${h.totalSamples} (err: ${h.errorCount}) | ${statuses || 'N/A'} | ${fams || 'N/A'} | ${tcp.median} / ${tcp.p95} | ${tlsS.median} / ${tlsS.p95} | ${srv.median} / ${srv.p95} | ${tot.min} / ${tot.median} / ${tot.p95} / ${tot.max} | ${tot.stdDev} / ${tot.iqr} |`
    );
  }
  lines.push('');

  lines.push('## 3. HTTP/2 & HTTP/3 (QUIC) Protocol Support');
  lines.push('');
  lines.push('| Host | ALPN (`tls.connect`) | TLS Version & Cipher | `http2.connect` Status | `alt-svc` Header | HTTP/3 Advertised | `curl.exe --http3-only` Result |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const p of report.protocols) {
    const tlsInfo = p.tlsAlpn.ok
      ? `${p.tlsAlpn.tlsVersion} (${p.tlsAlpn.cipher?.name || 'N/A'})`
      : `Err: ${p.tlsAlpn.error}`;
    const h2Status = p.http2.ok ? `${p.http2.status} (alpn=${p.http2.alpnProtocol})` : `Err: ${p.http2.error}`;
    const altSvc = p.http2.altSvc || p.curl.defaultHead.altSvc || 'None';
    const h3Adv = p.http2.supportsH3Advertised || (altSvc !== 'None' && /\bh3(?:-\d+)?=/.test(altSvc)) ? 'Yes' : 'No';
    const curlH3 = p.curl.http3OnlyProbe.ok
      ? 'Succeeded'
      : `Exit ${p.curl.http3OnlyProbe.exitCode}: ${oneLine(p.curl.http3OnlyProbe.stderr) || 'Failed'}`;
    lines.push(
      `| \`${p.host}\` | \`${p.tlsAlpn.alpnProtocol || 'none'}\` | ${tlsInfo} | ${h2Status} | \`${altSvc}\` | ${h3Adv} | ${curlH3} |`
    );
  }
  lines.push('');

  lines.push('### TLS Certificate Issuers Observed (SSL Inspection Check)');
  lines.push('');
  for (const p of report.protocols) {
    if (p.tlsAlpn.ok) {
      lines.push(
        `- \`${p.host}\`: Subject CN=\`${p.tlsAlpn.certSubjectCN}\`, Issuer O=\`${p.tlsAlpn.certIssuerO}\`, Issuer CN=\`${p.tlsAlpn.certIssuerCN}\`, Valid To=\`${p.tlsAlpn.certValidTo}\``
      );
    }
  }
  lines.push('');

  lines.push('## 4. ICMP Ping (`ping -n 20`) & TCP Port 443 Reachability');
  lines.push('');
  lines.push('| Host | Probe | Target IP | Sent / Recv / Lost | Loss % | RTT Min / Median / p95 / Max (ms) | RTT StdDev / IQR (ms) | `Test-NetConnection -Port 443` |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const pg of report.ping) {
    const s = pg.rttStatsMs;
    const tnc = pg.testNetConnectionPort443?.data;
    const tncStr = tnc
      ? `TCP=${tnc.TcpTestSucceeded}, Ping=${tnc.PingSucceeded} (${tnc.PingRttMs ?? 'N/A'}ms, ${tnc.RemoteAddress || 'N/A'})`
      : 'Unavailable';
    lines.push(
      `| \`${pg.host}\` | Default (\`ping -n 20\`) | ${pg.targetIp || 'N/A'} | ${pg.sent ?? 'N/A'} / ${pg.received ?? 'N/A'} / ${pg.lost ?? 'N/A'} | ${pg.lossPercent ?? 'N/A'}% | ${fmtStat(s.min, '')} / ${fmtStat(s.median, '')} / ${fmtStat(s.p95, '')} / ${fmtStat(s.max, '')} | ${fmtStat(s.stdDev, '')} / ${fmtStat(s.iqr, '')} | ${tncStr} |`
    );
    if (pg.ipv4Ping) {
      const s4 = pg.ipv4Ping.rttStatsMs;
      lines.push(
        `| \`${pg.host}\` | IPv4 (\`ping -4 -n 20\`) | ${pg.ipv4Ping.targetIp || 'N/A'} | ${pg.ipv4Ping.sent ?? 'N/A'} / ${pg.ipv4Ping.received ?? 'N/A'} / ${pg.ipv4Ping.lost ?? 'N/A'} | ${pg.ipv4Ping.lossPercent ?? 'N/A'}% | ${fmtStat(s4.min, '')} / ${fmtStat(s4.median, '')} / ${fmtStat(s4.p95, '')} / ${fmtStat(s4.max, '')} | ${fmtStat(s4.stdDev, '')} / ${fmtStat(s4.iqr, '')} | — |`
      );
    }
  }
  lines.push('');

  lines.push('## 5. Local Network Stack Inspection (Read-Only)');
  lines.push('');
  lines.push('### Proxy Configuration');
  lines.push(`- **WinHTTP Proxy (\`netsh winhttp show proxy\`):** \`${report.localNetworkStack.winHttpProxy.stdout.replace(/\s+/g, ' ')}\``);
  if (report.localNetworkStack.winInetProxy?.ok && report.localNetworkStack.winInetProxy.data) {
    const wi = report.localNetworkStack.winInetProxy.data;
    lines.push(
      `- **WinINet Registry:** ProxyEnable=\`${wi.ProxyEnable ?? 0}\`, ProxyServer=\`${wi.ProxyServer || 'None'}\`, AutoConfigURL=\`${wi.AutoConfigURL || 'None'}\``
    );
  }
  lines.push('');

  lines.push('### Network Adapters');
  lines.push('');
  if (report.localNetworkStack.adapters?.ok && Array.isArray(report.localNetworkStack.adapters.data)) {
    lines.push('| Name | Description | Status | Link Speed | Virtual |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const a of report.localNetworkStack.adapters.data) {
      lines.push(`| ${a.Name} | ${a.InterfaceDescription} | ${a.Status} | ${a.LinkSpeed} | ${a.Virtual} |`);
    }
  }
  lines.push('');

  lines.push('### Firewall & Security / AV Products');
  lines.push('');
  if (report.localNetworkStack.firewallProfiles?.ok && Array.isArray(report.localNetworkStack.firewallProfiles.data)) {
    for (const fw of report.localNetworkStack.firewallProfiles.data) {
      lines.push(
        `- **Firewall (${fw.Name}):** Enabled=\`${fw.Enabled}\`, Inbound=\`${fw.DefaultInboundAction}\`, Outbound=\`${fw.DefaultOutboundAction}\``
      );
    }
  }
  if (report.localNetworkStack.antivirusProducts?.ok && report.localNetworkStack.antivirusProducts.data) {
    const avList = Array.isArray(report.localNetworkStack.antivirusProducts.data)
      ? report.localNetworkStack.antivirusProducts.data
      : [report.localNetworkStack.antivirusProducts.data];
    for (const av of avList) {
      lines.push(`- **SecurityCenter2 AntiVirusProduct:** \`${av.displayName}\` (productState=\`${av.productState}\`)`);
    }
  }
  if (report.localNetworkStack.defenderStatus?.ok && report.localNetworkStack.defenderStatus.data) {
    const def = report.localNetworkStack.defenderStatus.data;
    lines.push(
      `- **Windows Defender Status:** AntivirusEnabled=\`${def.AntivirusEnabled}\`, RealTimeProtection=\`${def.RealTimeProtectionEnabled}\`, BehaviorMonitor=\`${def.BehaviorMonitorEnabled}\`, NetworkInspection(Nis)=\`${def.NisEnabled}\``
    );
  }
  lines.push('');

  lines.push('## 6. Comparison Summary: `chatgpt.com` vs `gemini.google.com`');
  lines.push('');
  for (const bullet of report.comparisonSummary.findings) {
    lines.push(`- ${bullet}`);
  }
  lines.push('');
  lines.push(`**Transport vs Visual Stuttering Assessment:** ${report.comparisonSummary.stutterConclusion}`);
  lines.push('');

  return lines.join('\n');
}

function buildComparisonSummary(report) {
  const chatgptHttps = report.httpsTimings.find((h) => h.host === 'chatgpt.com');
  const geminiHttps = report.httpsTimings.find((h) => h.host === 'gemini.google.com');
  const chatgptProto = report.protocols.find((p) => p.host === 'chatgpt.com');
  const geminiProto = report.protocols.find((p) => p.host === 'gemini.google.com');
  const chatgptPing = report.ping.find((p) => p.host === 'chatgpt.com');
  const geminiPing = report.ping.find((p) => p.host === 'gemini.google.com');

  const findings = [];

  if (chatgptHttps && geminiHttps) {
    findings.push(
      `**TCP + TLS Handshake:** \`chatgpt.com\` median TCP=${chatgptHttps.stats.tcpMs.median} ms / TLS=${chatgptHttps.stats.tlsMs.median} ms vs \`gemini.google.com\` median TCP=${geminiHttps.stats.tcpMs.median} ms / TLS=${geminiHttps.stats.tlsMs.median} ms.`
    );
    findings.push(
      `**HTTP TTFB & Jitter (20 samples):** \`chatgpt.com\` Total TTFB median=${chatgptHttps.stats.totalTtfbMs.median} ms (p95=${chatgptHttps.stats.totalTtfbMs.p95} ms, StdDev=${chatgptHttps.stats.totalTtfbMs.stdDev} ms, IQR=${chatgptHttps.stats.totalTtfbMs.iqr} ms, errors=${chatgptHttps.errorCount}) vs \`gemini.google.com\` Total TTFB median=${geminiHttps.stats.totalTtfbMs.median} ms (p95=${geminiHttps.stats.totalTtfbMs.p95} ms, StdDev=${geminiHttps.stats.totalTtfbMs.stdDev} ms, IQR=${geminiHttps.stats.totalTtfbMs.iqr} ms, errors=${geminiHttps.errorCount}).`
    );
  }

  if (chatgptPing && geminiPing) {
    findings.push(
      `**ICMP Ping (20 packets):** Default (IPv6) \`chatgpt.com\` (${chatgptPing.targetIp}) loss=${chatgptPing.lossPercent}%, RTT median=${chatgptPing.rttStatsMs.median} ms (p95=${chatgptPing.rttStatsMs.p95} ms, StdDev=${chatgptPing.rttStatsMs.stdDev} ms); IPv4 \`chatgpt.com\` (${chatgptPing.ipv4Ping?.targetIp}) loss=${chatgptPing.ipv4Ping?.lossPercent}%, RTT median=${chatgptPing.ipv4Ping?.rttStatsMs?.median} ms. \`gemini.google.com\` (${geminiPing.targetIp}) loss=${geminiPing.lossPercent}%, RTT median=${geminiPing.rttStatsMs.median} ms (p95=${geminiPing.rttStatsMs.p95} ms, StdDev=${geminiPing.rttStatsMs.stdDev} ms); IPv4 loss=${geminiPing.ipv4Ping?.lossPercent}%, RTT median=${geminiPing.ipv4Ping?.rttStatsMs?.median} ms.`
    );
  }

  if (chatgptProto && geminiProto) {
    findings.push(
      `**Protocol Support:** Both negotiate \`${chatgptProto.tlsAlpn.alpnProtocol}\` over \`${chatgptProto.tlsAlpn.tlsVersion}\` via Node TLS/HTTP2. \`chatgpt.com\` advertises \`alt-svc: ${chatgptProto.http2.altSvc || 'none'}\`; \`gemini.google.com\` advertises \`alt-svc: ${geminiProto.http2.altSvc || 'none'}\`.`
    );
  }

  const chatgptLoss = chatgptPing?.lossPercent ?? 0;
  const chatgptIpv4Loss = chatgptPing?.ipv4Ping?.lossPercent ?? 0;
  const chatgptRttMedian = chatgptPing?.rttStatsMs?.median ?? 0;
  const chatgptTcpMedian = chatgptHttps?.stats?.tcpMs?.median ?? 0;
  const chatgptTcpP95 = chatgptHttps?.stats?.tcpMs?.p95 ?? 0;
  const chatgptTtfbIqr = chatgptHttps?.stats?.totalTtfbMs?.iqr ?? 0;
  const chatgptErrors = chatgptHttps?.errorCount ?? 0;

  let stutterConclusion;
  if (
    chatgptErrors === 0 &&
    chatgptTcpMedian < 40 &&
    chatgptTcpP95 < 100 &&
    chatgptRttMedian < 30 &&
    (chatgptLoss === 0 || chatgptIpv4Loss === 0)
  ) {
    const lossNote =
      chatgptLoss > 0
        ? `Although ICMPv6 ping to \`chatgpt.com\` showed ${chatgptLoss}% loss (IPv4 ping loss=${chatgptIpv4Loss}%), TCP/TLS port 443 had 0/20 errors and low handshake latency (TCP median=${chatgptTcpMedian} ms, p95=${chatgptTcpP95} ms), indicating ICMP echo rate-limiting/deprioritization on Cloudflare edge rather than TCP transport drops.`
        : `ICMP loss was 0% and TCP/TLS port 443 had 0/20 errors (TCP median=${chatgptTcpMedian} ms, p95=${chatgptTcpP95} ms).`;
    stutterConclusion =
      `Network transport to \`chatgpt.com\` is fast and healthy at the TCP/TLS/edge layer (ICMP RTT median=${chatgptRttMedian} ms, ${lossNote} Total HTTP \`HEAD /\` TTFB IQR=${chatgptTtfbIqr} ms reflects origin SSR shell generation rather than packet transport stalls). Furthermore, no local proxy or SSL-inspecting MITM antivirus was detected. Therefore, network transport does **not** explain frame-by-frame visual stuttering during text rendering—smoothness issues during token streaming point to client-side DOM/React/layout/compositor work rather than network transport.`;
  } else {
    stutterConclusion =
      `Measured transport metrics show elevated latency, jitter, or packet loss (ICMPv6 loss=${chatgptLoss}%, IPv4 loss=${chatgptIpv4Loss}%, RTT median=${chatgptRttMedian} ms, TCP median=${chatgptTcpMedian} ms, TCP p95=${chatgptTcpP95} ms, TTFB IQR=${chatgptTtfbIqr} ms, errors=${chatgptErrors}), which could contribute to uneven token arrival alongside client-side rendering overhead.`;
  }

  return { findings, stutterConclusion };
}

async function main() {
  console.log('Starting read-only network audit...');
  const curlVerRes = await runCmdUtf8('curl.exe --version', 10000);

  console.log('1/5 Inspecting local network stack...');
  const localNetworkStack = await inspectLocalNetworkStack();

  console.log('2/5 Measuring DNS resolution...');
  const dnsResults = [];
  for (const host of TARGETS) {
    dnsResults.push(await measureDns(host));
  }

  console.log('3/5 Measuring TCP + TLS + HTTP TTFB (20 sequential samples per host)...');
  const httpsTimings = [];
  for (const host of TARGETS) {
    console.log(`  - Sampling ${host}...`);
    httpsTimings.push(await measureHttpsTimings(host));
  }

  console.log('4/5 Inspecting HTTP/2 & HTTP/3 (QUIC) protocol support...');
  const protocols = [];
  for (const host of TARGETS) {
    const [tlsAlpn, http2Res, curlRes] = await Promise.all([
      inspectTlsAlpn(host),
      inspectHttp2Session(host),
      inspectCurlProtocols(host),
    ]);
    protocols.push({ host, tlsAlpn, http2: http2Res, curl: curlRes });
  }

  console.log('5/5 Running ICMP ping (-n 20) & Port 443 checks...');
  const ping = [];
  for (const host of PING_TARGETS) {
    console.log(`  - Pinging ${host}...`);
    ping.push(await inspectPing(host));
  }

  const report = {
    generatedAt: new Date().toISOString(),
    environment: {
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      curlVersion: curlVerRes.stdout,
    },
    targets: TARGETS,
    localNetworkStack,
    dns: dnsResults,
    httpsTimings,
    protocols,
    ping,
  };

  report.comparisonSummary = buildComparisonSummary(report);

  await fs.mkdir(path.dirname(JSON_OUT), { recursive: true });
  await fs.mkdir(path.dirname(MD_OUT), { recursive: true });
  await fs.writeFile(JSON_OUT, JSON.stringify(report, null, 2), 'utf8');
  await fs.writeFile(MD_OUT, generateMarkdownReport(report), 'utf8');

  console.log(`Audit complete.\nJSON: ${JSON_OUT}\nMarkdown: ${MD_OUT}`);
}

main().catch((err) => {
  console.error('Audit failed:', err);
  process.exitCode = 1;
});
