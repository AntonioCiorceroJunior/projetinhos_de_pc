# Network & Streaming Transport Audit Report

- **Generated at:** 2026-12-01T21:16:56.632Z
- **Node.js version:** v24.22.1
- **curl.exe version:** curl 8.22.0 (Windows) libcurl/8.22.0 Schannel zlib/1.3.2 WinIDN WinLDAP
- **Scope:** Read-only network diagnostics (no cookies, tokens, or auth credentials read or exported).

## 1. DNS Resolution & OS DNS Configuration

### Configured DNS Servers

| Interface | Address Family | Server Addresses |
| --- | --- | --- |
| Ethernet | IPv4 | 192.168.15.1 |
| Ethernet | IPv6 | [LOCAL_ROUTER_IPV6_DNS], [LOCAL_ROUTER_IPV6_DNS] |
| Conexão de Rede Bluetooth | IPv6 | fec0:0:0:ffff::1, fec0:0:0:ffff::2, fec0:0:0:ffff::3 |
| Loopback Pseudo-Interface 1 | IPv6 | fec0:0:0:ffff::1, fec0:0:0:ffff::2, fec0:0:0:ffff::3 |

### Endpoint DNS Resolution (5 iterations)

| Host | Preferred IP (OS) | IPv4 Addresses | IPv6 Addresses | Lookup Min / Median / Max (ms) |
| --- | --- | --- | --- | --- |
| `chatgpt.com` | 2a06:98c1:3101::6812:202f (IPv6) | 104.18.32.47<br>172.64.155.209 | 2a06:98c1:3101::6812:202f<br>2606:4700:4408::ac40:9bd1 | 0.25 / 0.35 / 7.37 |
| `cdn.oaistatic.com` | 2a06:98c1:3108::6812:299e (IPv6) | 104.18.41.158<br>172.64.146.98 | 2a06:98c1:3108::6812:299e<br>2a06:98c1:310b::ac40:9262 | 0.27 / 0.28 / 3.56 |
| `ab.chatgpt.com` | 2a06:98c1:3101::6812:202f (IPv6) | 104.18.32.47<br>172.64.155.209 | 2a06:98c1:3101::6812:202f<br>2606:4700:4408::ac40:9bd1 | 0.22 / 0.27 / 5.1 |
| `gemini.google.com` | 2001:4860:482a:200:: (IPv6) | 142.251.157.2<br>142.251.152.2<br>142.251.154.2<br>142.251.151.2<br>142.251.155.2<br>142.251.150.2<br>142.251.156.2<br>142.251.153.2 | 2001:4860:482a:200::<br>2001:4860:482d:200::<br>2001:4860:4829:200::<br>2001:4860:482b:200::<br>2001:4860:482c:200::<br>2001:4860:4826:200::<br>2001:4860:4828:200::<br>2001:4860:4827:200:: | 0.26 / 0.28 / 0.32 |

## 2. TCP, TLS Handshake & HTTP TTFB (20 sequential HTTPS HEAD samples)

| Host | Success / Errors | Status Codes | Family | TCP Median / p95 (ms) | TLS Median / p95 (ms) | Server TTFB Median / p95 (ms) | Total TTFB Min / Median / p95 / Max (ms) | Total TTFB StdDev / IQR (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `chatgpt.com` | 20/20 (err: 0) | 200 (20x) | IPv6 (20x) | 11.58 / 14.37 | 14.69 / 17.84 | 137.57 / 202.22 | 137.87 / 163.69 / 225.64 / 292.68 | 34.99 / 24.36 |
| `cdn.oaistatic.com` | 20/20 (err: 0) | 404 (20x) | IPv6 (20x) | 11.43 / 13.83 | 17.14 / 22.7 | 20.4 / 35 | 43.01 / 50.48 / 77.82 / 90.74 | 11.94 / 11.66 |
| `ab.chatgpt.com` | 20/20 (err: 0) | 403 (20x) | IPv6 (19x), IPv4 (1x) | 11.93 / 31.84 | 14.84 / 39.85 | 26.45 / 43.65 | 44.98 / 54.34 / 111.15 / 645.59 | 132.03 / 7.48 |
| `gemini.google.com` | 20/20 (err: 0) | 200 (20x) | IPv6 (20x) | 10.35 / 14.35 | 63.88 / 71.6 | 688.59 / 740.42 | 656.11 / 769.53 / 822.03 / 897.09 | 53.94 / 71.34 |

## 3. HTTP/2 & HTTP/3 (QUIC) Protocol Support

| Host | ALPN (`tls.connect`) | TLS Version & Cipher | `http2.connect` Status | `alt-svc` Header | HTTP/3 Advertised | `curl.exe --http3-only` Result |
| --- | --- | --- | --- | --- | --- | --- |
| `chatgpt.com` | `h2` | TLSv1.3 (TLS_AES_256_GCM_SHA384) | 200 (alpn=h2) | `None` | No | Exit 2: curl: option --http3-only: the installed libcurl version does not support this; curl: try 'curl --help' for more information |
| `cdn.oaistatic.com` | `h2` | TLSv1.3 (TLS_AES_256_GCM_SHA384) | 404 (alpn=h2) | `h3=":443"; ma=86400` | Yes | Exit 2: curl: option --http3-only: the installed libcurl version does not support this; curl: try 'curl --help' for more information |
| `ab.chatgpt.com` | `h2` | TLSv1.3 (TLS_AES_256_GCM_SHA384) | 403 (alpn=h2) | `None` | No | Exit 2: curl: option --http3-only: the installed libcurl version does not support this; curl: try 'curl --help' for more information |
| `gemini.google.com` | `h2` | TLSv1.3 (TLS_AES_256_GCM_SHA384) | 200 (alpn=h2) | `h3=":443"; ma=2592000,h3-29=":443"; ma=2592000` | Yes | Exit 2: curl: option --http3-only: the installed libcurl version does not support this; curl: try 'curl --help' for more information |

### TLS Certificate Issuers Observed (SSL Inspection Check)

- `chatgpt.com`: Subject CN=`chatgpt.com`, Issuer O=`Google Trust Services`, Issuer CN=`WE1`, Valid To=`Feb 16 22:08:19 2027 GMT`
- `cdn.oaistatic.com`: Subject CN=`oaistatic.com`, Issuer O=`Let's Encrypt`, Issuer CN=`YE1`, Valid To=`Feb 13 21:02:10 2027 GMT`
- `ab.chatgpt.com`: Subject CN=`chatgpt.com`, Issuer O=`Google Trust Services`, Issuer CN=`WE1`, Valid To=`Feb 12 06:24:24 2027 GMT`
- `gemini.google.com`: Subject CN=`*.google.com`, Issuer O=`Google Trust Services`, Issuer CN=`WE2`, Valid To=`Jan 26 08:26:49 2027 GMT`

## 4. ICMP Ping (`ping -n 20`) & TCP Port 443 Reachability

| Host | Probe | Target IP | Sent / Recv / Lost | Loss % | RTT Min / Median / p95 / Max (ms) | RTT StdDev / IQR (ms) | `Test-NetConnection -Port 443` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `chatgpt.com` | Default (`ping -n 20`) | 2a06:98c1:3101::6812:202f | 20 / 18 / 2 | 10% | 7 / 8.5 / 10 / 10 | 0.86 / 1 | TCP=true, Ping=false (N/Ams, 2a06:98c1:3101::6812:202f) |
| `chatgpt.com` | IPv4 (`ping -4 -n 20`) | 104.18.32.47 | 20 / 20 / 0 | 0% | 13 / 14 / 15.1 / 17 | 1.06 / 2 | — |
| `gemini.google.com` | Default (`ping -n 20`) | 2001:4860:482a:200:: | 20 / 20 / 0 | 0% | 9 / 9 / 11 / 11 | 0.69 / 1 | TCP=true, Ping=false (N/Ams, 2001:4860:482a:200::) |
| `gemini.google.com` | IPv4 (`ping -4 -n 20`) | 142.251.157.2 | 20 / 20 / 0 | 0% | 7 / 8 / 9 / 9 | 0.72 / 1 | — |

## 5. Local Network Stack Inspection (Read-Only)

### Proxy Configuration
- **WinHTTP Proxy (`netsh winhttp show proxy`):** `Configurações do proxy WinHTTP atuais: Acesso direto (nenhum servidor proxy).`
- **WinINet Registry:** ProxyEnable=`0`, ProxyServer=`None`, AutoConfigURL=`None`

### Network Adapters

| Name | Description | Status | Link Speed | Virtual |
| --- | --- | --- | --- | --- |
| Conexão de Rede Bluetooth | Bluetooth Device (Personal Area Network) | Disconnected | 3 Mbps | true |
| Ethernet | Realtek Gaming 2.5GbE Family Controller | Up | 1 Gbps | false |

### Firewall & Security / AV Products

- **Firewall (Domain):** Enabled=`1`, Inbound=`0`, Outbound=`0`
- **Firewall (Private):** Enabled=`1`, Inbound=`0`, Outbound=`0`
- **Firewall (Public):** Enabled=`1`, Inbound=`0`, Outbound=`0`
- **SecurityCenter2 AntiVirusProduct:** `Windows Defender` (productState=`397568`)
- **Windows Defender Status:** AntivirusEnabled=`true`, RealTimeProtection=`true`, BehaviorMonitor=`true`, NetworkInspection(Nis)=`true`

## 6. Comparison Summary: `chatgpt.com` vs `gemini.google.com`

- **TCP + TLS Handshake:** `chatgpt.com` median TCP=11.58 ms / TLS=14.69 ms vs `gemini.google.com` median TCP=10.35 ms / TLS=63.88 ms.
- **HTTP TTFB & Jitter (20 samples):** `chatgpt.com` Total TTFB median=163.69 ms (p95=225.64 ms, StdDev=34.99 ms, IQR=24.36 ms, errors=0) vs `gemini.google.com` Total TTFB median=769.53 ms (p95=822.03 ms, StdDev=53.94 ms, IQR=71.34 ms, errors=0).
- **ICMP Ping (20 packets):** Default (IPv6) `chatgpt.com` (2a06:98c1:3101::6812:202f) loss=10%, RTT median=8.5 ms (p95=10 ms, StdDev=0.86 ms); IPv4 `chatgpt.com` (104.18.32.47) loss=0%, RTT median=14 ms. `gemini.google.com` (2001:4860:482a:200::) loss=0%, RTT median=9 ms (p95=11 ms, StdDev=0.69 ms); IPv4 loss=0%, RTT median=8 ms.
- **Protocol Support:** Both negotiate `h2` over `TLSv1.3` via Node TLS/HTTP2. `chatgpt.com` advertises `alt-svc: none`; `gemini.google.com` advertises `alt-svc: h3=":443"; ma=2592000,h3-29=":443"; ma=2592000`.

**Transport vs Visual Stuttering Assessment:** Network transport to `chatgpt.com` is fast and healthy at the TCP/TLS/edge layer (ICMP RTT median=8.5 ms, Although ICMPv6 ping to `chatgpt.com` showed 10% loss (IPv4 ping loss=0%), TCP/TLS port 443 had 0/20 errors and low handshake latency (TCP median=11.58 ms, p95=14.37 ms), indicating ICMP echo rate-limiting/deprioritization on Cloudflare edge rather than TCP transport drops. Total HTTP `HEAD /` TTFB IQR=24.36 ms reflects origin SSR shell generation rather than packet transport stalls). Furthermore, no local proxy or SSL-inspecting MITM antivirus was detected. Therefore, network transport does **not** explain frame-by-frame visual stuttering during text rendering—smoothness issues during token streaming point to client-side DOM/React/layout/compositor work rather than network transport.
