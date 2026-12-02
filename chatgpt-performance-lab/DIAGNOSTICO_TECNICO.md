# Diagnóstico Técnico Completo

Todos os números abaixo foram reproduzidos diretamente dos arquivos originais, do ambiente local e das capturas executadas nesta investigação.

---

## 1. Sistema Operacional, Hardware e Subsistema Gráfico

Fonte: [audit-system.ps1](./scripts/audit-system.ps1) -> [system-audit.md](./reports/system-audit.md) e `logs/system-audit.json` (local).

| Componente | Especificação / Estado Confirmado |
| --- | --- |
| **Sistema Operacional** | Microsoft Windows 11 Pro `26H2` (Build `26300.9974`) |
| **Processador** | AMD Ryzen 7 9800X3D (8 núcleos / 16 threads lógicas, base/máx WMI `4700 MHz`) |
| **Plano de Energia** | `Equilibrado` (`381b4222-f694-41f0-9685-ff5bb260df2e`) |
| **Memória RAM** | `32.455,52 MB` visíveis (`2x16 GB`, configurado `5600 MHz`), `18.756,75 MB` disponíveis em média (mín `17.122 MB`), `Pages Input/sec` = `0` (zero hard faults na amostragem) |
| **Pagefile** | `C:\pagefile.sys` (`138 / 2048 MB` usados, pico `200 MB`) |
| **GPU Dedicada** | NVIDIA GeForce RTX 3060 (`12.288 MiB` VRAM), Driver `621.40` (WMI `32.0.16.2140` de `20/11/2026`), P-State `P8`, `44,5–45,2 °C`, `18,61 W` |
| **GPU Integrada** | AMD Radeon(TM) Graphics (`32.0.21043.5001`) ativa no dispositivo `0001` |
| **Monitores (Taxa Mista)** | `\\.\DISPLAY1` (Primário, `AOC2402`): `1920x1080 @ 240 Hz` (WMI `239 Hz`, faixa `48–239 Hz`)<br>`\\.\DISPLAY2` (Secundário, `GSM5C9D`): `3840x2160 @ 60 Hz` em `(-3840, 0)` |
| **Registro (`GraphicsDrivers`)** | `TdrDelay = 10`, `TdrLevel = 3`, `HwSchMode = 1` (**HAGS desativado**, consistente com `MWR_Problema_e_Solucoes.txt`) |
| **Registro (`Dwm` / `DirectX`)** | `OverlayTestMode` **não definido** (MPO ativo por padrão); `brave.exe` com `GpuPreference=2` (RTX 3060); `GameDVR_Enabled=0` |
| **Overlays na GPU (`nvidia-smi`)** | `NVIDIA Overlay.exe` (2 processos), `EOSOverlayRenderer-Win64-Shipping.exe`, `vgtray.exe` (Riot Vanguard) |
| **DWM (`dwm.exe`, PID `1812`)** | WS `110,39 MB`, Private `476,12 MB`, `58` threads, CPU média `4,88%` (máx `29%`) |
| **Event Logs (30 dias)** | 1 evento `nvlddmkm` ID `153` (`25/11/2026 11:40:43`); `0` `WHEA-Logger`; `0` `Application Error`/`Hang` para Brave/ChatGPT. As `234` entradas WER `LiveKernelEvent P1:193` referenciam todas o dump antigo `WATCHDOG-20261012-1452.dmp` |

---

## 2. Inventário de Navegadores e Aplicativo Oficial ChatGPT

- **Brave:** `v158.1.100.59` (`17` processos ativos). `hardware_acceleration_mode.enabled = true`, `enabled_labs_experiments = []`, processo GPU `PID 28420` com `--gpu-recent-crash-count=0` e flags padrão.
  - **Extensões no perfil `Default`:** `Claude` (`fcoeoabgfenejglbffodgkkbkcdhcgfn` v`1.0.109`, content scripts em `<all_urls>`) e `Netflix AutoSkip` (`oglhelhnbhiigifcgohdmhgaodaonhjl` v`2.2.3`, somente Netflix).
- **Aplicativo Oficial ChatGPT Windows (`OpenAI.Codex`):** Pacote `OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0` (`12` processos `ChatGPT.exe`).
  - **Descoberta importante:** O aplicativo oficial **não utiliza WebView2**. Ele roda um runtime Chromium embarcado (`158.0.8127.89` / `CodexBrowser` com `--enable-blink-features=WebMCP,FocusgroupV2`). Os `6` processos `msedgewebview2.exe` (`v158.0.4370.45`) observados no sistema pertencem ao `SearchHost.exe` do Windows.
- **Google Chrome:** Instalado (`v158.0.8127.38`), usado como grupo de controle Chromium.
- **Mozilla Firefox:** Não instalado no sistema (`firefoxInstalled: false`).
- **HWiNFO64:** Instalado em `C:\Program Files\HWiNFO64\HWiNFO64.EXE`, sem logs CSV recentes e não estava em execução durante a auditoria.

---

## 3. Auditoria dos CSVs Comparativos (`ChatGPT-Diagnostico-20261201-170758`)

Fonte: [analyze-diag-zip.mjs](./scripts/analyze-diag-zip.mjs) -> [diag-zip-audit.md](./reports/diag-zip-audit.md).

| Indicador Reproduzido | Fase ChatGPT (`24` amostras / `59,57s`) | Fase Gemini (`26` amostras / `59,14s`) |
| --- | ---: | ---: |
| **CPU Total Média / Pico** | `8,21%` / `21%` | `11,27%` / `18%` |
| **RAM Disponível Mínima** | `18.611 MB` | `18.593 MB` |
| **RAM Média Brave (WorkingSet / Private)** | `2.949,9 MB` / `3.253,65 MB` | `3.151,45 MB` / `3.307,32 MB` |
| **Pico de 1 Núcleo por PID (`CPU_OneCorePct`)** | `32,81%` (`brave` PID `25228`, média `18,18%`) — `0` amostras `>=50%` | `67,52%` (`brave` PID `30800`, média `43,8%`) — `6` amostras `>=50%` |
| **Maior Utilização de Motor GPU (`engtype_3D`)** | `30%` (PID `28420`, máx combinado `47%`) | `36%` (PID `28420`, máx combinado `48%`) |
| **Fila de Disco (`DiskQueue`)** | `0 / 0` | `0 / 0` |
| **Tráfego Médio / Pico de Rede** | `10.838 B/s` (`10,6 KB/s`) / `75.055 B/s` | `123.553 B/s` (`120,7 KB/s`) / `1.401.699 B/s` |

**Conclusão da auditoria dos CSVs:** A cadência de ~`2,37 s` diluiu os picos de `50–258 ms` do ChatGPT; mesmo assim, o Gemini consumiu **mais CPU por núcleo (`67,52%`) e mais GPU (`21,5%` média em 3D vs `5,83%` no ChatGPT)** e permaneceu fluido — provando que o problema do ChatGPT não é falta de capacidade de CPU/GPU, mas **bloqueios intermitentes (Long Tasks) e reflows síncronos**.

---

## 4. Forense Completa do Trace (`Trace-20261201T175425.json.gz`)

Fonte: [analyze-trace.mjs](./scripts/analyze-trace.mjs) -> [trace-forensics.md](./reports/trace-forensics.md).

### 4.1 Tarefas e Orçamento de `239 Hz` (`4,18 ms/frame`) em `24104:19704` (`CrRendererMain`)

| Faixa de Duração (`RunTask`) | Quantidade | % das Tarefas | Tempo Total (ms) | % do Tempo Total |
| --- | ---: | ---: | ---: | ---: |
| `<= 4,18 ms` (dentro de 239 Hz) | `26.518` | `98,565%` | `2.064,89` | `9,64%` |
| `(4,18, 8,33] ms` (estoura 239 Hz) | `33` | `0,123%` | `177,17` | `0,83%` |
| `(8,33, 16,67] ms` (estoura 120 Hz) | `27` | `0,100%` | `380,52` | `1,78%` |
| `(16,67, 50,00) ms` (estoura 60 Hz) | `120` | `0,446%` | `2.765,60` | `12,92%` |
| **`>= 50,00 ms` (Long Tasks)** | **`206`** | **`0,766%`** | **`16.020,95`** | **`74,83%`** |
| **Total** | **`26.904`** | **`100%`** | **`21.409,14`** | **`100%`** |

### 4.2 Validação de `403331.d4ee45f908.js` e Hotspots Reais (Self-Time vs Total-Time)

| Bundle (Assets Públicos Verificados HTTP 200) | Função / Papel Identificado | Global Self (ms) | Global Total (ms) | Long Tasks Tocadas |
| --- | --- | ---: | ---: | ---: |
| `403331.d4ee45f908.js` (`363.530 B`) | **React + ReactDOM reconciler + Zod v4** (`ij`/`iW`/`iY` work loop; `createElement`, `dV`, `g8`/`g9`, `gG`, `af` `_zod.parse`) | `4.899,52` | `15.386,42` | `205 / 206` |
| `399565.e75d2fb35c.js` (`2.237.094 B`) | **Micromark/mdast** (`at`, `write`, `consume`), decoder HTML (`<i>.innerHTML`: `444,65 ms`), **ProseMirror `setSelection`** -> `Selection.collapse` (`853,27 ms` Self) | `2.944,18` | `4.271,38` | `205 / 206` |
| `337882.4d01d363ce.js` (`1.775.035 B`) | Travessia da árvore `mapping`, `Zod safeParse` em metadados, `aO` (`renderedTurns`), `applyMessage` | `2.270,80` | `7.990,78` | `204 / 206` |
| `878089.dc4a9c099c.js` (`1.712.604 B`) | Sinais reativos **Maitai** (`s`, `w`, `set`) + `useSyncExternalStore` | `1.412,58` | `2.919,10` | `204 / 206` |
| `116124.92fc9930ca.js` (`309.084 B`) | Componente raiz da conversa (`h1` React Compiler memoized) | `142,83` | `6.282,90` | `202 / 206` |
| `982306.59d361d113.js` (`92.594 B`) | `MutationObserver` em todos os ancestrais (`class`/`style`) atualizando `--puik-portal-zoom` (Long Tasks #2 `258,04 ms` e #3 `225,50 ms`) | `371,39` | — | Top #2 e #3 |
| `[native/v8] (garbage collector)` | `MinorGC` (`290x`, `1.076,12 ms`), `MajorGC` (`11x`, `203,07 ms`), `V8.GC_MC_INCREMENTAL` (`369,56 ms`) + `CppGC.*` (`1.168,31 ms`) | `1.661,03` | `1.661,03` | `199 / 206` |

### 4.3 Reflows Síncronos Forçados, Layers, GPU e Pipeline de Quadros

- **`Layout` (`137` eventos / `683,39 ms`):** **`122 / 137` (`89,05%`)** têm `stackTrace` JS (Forced Synchronous Layout), dos quais **`109` (`664,59 ms`)** originam de `ProseMirror setSelection` (`399565.js:61:161895`).
- **`UpdateLayoutTree` (`384` eventos / `689,46 ms`, pico `189,48 ms`):** `248` (`64,58%`) com `stackTrace` JS (`aj` em `810303.793bf1352d.js` lendo `clientHeight`: `112x`; `setSelection`: `109x`; `731863.54a461df47.js` lendo `getBoundingClientRect()` e `getComputedStyle()`: `16x`).
- **`UpdateLayer`:** `31.582` eventos distribuídos por `158` `layerId`s (~`28,2` por `Commit`).
- **`PipelineReporter` (Host `2`, `3.273` quadros):** **`100%` com `has_main_animation: true`**, `0` com `has_compositor_animation`, **`877` `STATE_DROPPED`** (e `878` `DroppedFrame`, `858` parciais).
- **`GPUTask` (`28420`):** `7.028` tarefas, p50 `0,20 ms`, p95 `0,447 ms`, máx **`4,837 ms`** — a GPU não é o gargalo.

### 4.4 Rede do Trace (`24104.3708`) e Memória (`314 -> 932 -> 412 MiB`)

- **Requisição `24104.3708`:** `235` eventos `ResourceReceivedData` em `279,85 s` (`2.051.099 B` totais, distribuição bimodal: `123` `<=200 B` e `112` `~18 KB`; intervalo mediano `958,54 ms`, p95 `2.040,18 ms`, máx `2.663,22 ms`). O streaming iniciou antes da gravação (sem `ResourceSendRequest`), mas **`200 / 235` (`85,11%`)** precedem imediatamente uma Long Task em `0–100 ms` (lag mediano **`51,064 ms`**).
- **Memória:** Não há vazamento permanente. Entre `186,67 s` e `269,74 s` não houve `MajorGC` enquanto alocações temporárias elevaram o heap a `932,23 MiB` (`21.565` nós, `10.588` listeners); `MajorGC #11` (`27,21 ms`) liberou **`615,13 MiB`** (`935,87 -> 320,74 MiB`).

---

## 5. Auditoria de Rede Externa (`audit-network.mjs`)

Fonte: [network-audit.md](./reports/network-audit.md) (`20` amostras sequenciais HTTPS `HEAD /` por endpoint).

| Endpoint | TCP Med / p95 (ms) | TLS Med / p95 (ms) | TTFB Total Med / p95 (ms) | Protocolo | Perda ICMP (IPv6 / IPv4) |
| --- | ---: | ---: | ---: | --- | --- |
| `chatgpt.com` | `11,58 / 14,37` | `14,69 / 17,84` | `163,69 / 225,64` | `h2` (`TLSv1.3`) | `10%` / `0%` (20/20 TCP ok) |
| `cdn.oaistatic.com` | `11,43 / 13,83` | `17,14 / 22,70` | `50,48 / 77,82` | `h2` (`alt-svc: h3`) | — |
| `ab.chatgpt.com` | `11,93 / 31,84` | `14,84 / 39,85` | `54,34 / 111,15` | `h2` | — |
| `gemini.google.com` | `10,35 / 14,35` | `63,88 / 71,60` | `769,53 / 822,03` | `h2` (`alt-svc: h3`) | `0%` / `0%` |

Sem proxy (`WinHTTP` direto, `ProxyEnable=0`), sem VPN ativa e apenas Windows Defender ativo (sem antivírus com proxy SSL).

---

## 6. Bateria Automatizada Baseline (`cdp-benchmark.mjs`, 3 repetições)

Fonte: [benchmark-baseline.md](./reports/benchmark-baseline.md).

| Cenário (`3/3 ok`) | rAF p50 / p95 / p99 (ms) | rAF >8,33ms (%) | LongTasks | TBT (ms) | Script / Layout / Style (ms) | DOM / CDP Nodes |
| --- | --- | ---: | ---: | ---: | --- | --- |
| **S1: Sintético Brave GPU ON (D3D11)** | `4,2 / 4,3 / 8,4` | `1,05%` | `14` | `258` | `597,8 / 272,1 / 880,1` | `27.036 / 75.184` |
| **S2: Sintético Brave GPU OFF (`--disable-gpu`)** | **`8,3 / 12,5 / 17,24`** | **`37,45%`** | `14` | **`422`** | `651,4 / 321,0 / 932,9` | `27.036 / 118.692` |
| **S3: Sintético Brave ANGLE OpenGL (`--use-angle=gl`)** | `4,2 / 4,3 / 8,3` | `0,95%` | `12` | `220` | `535,2 / 257,0 / 875,7` | `27.036 / 107.891` |
| **S4: Sintético Chrome GPU ON (Controle)** | `4,2 / 4,3 / 4,3` | `0,54%` | `14` | `292` | `154,2 / 275,9 / 915,1` | `27.036 / 83.974` |
| **S5a: Live `chatgpt.com` Brave GPU ON (sem login)** | `4,2 / 4,3 / 4,3` | `0,03%` | `0` | `0` | `59,2 / 0 / 2,1` | `1.075 / 4.147` |
| **S6: Live `gemini.google.com` Brave GPU ON (sem login)** | `4,2 / 4,3 / 4,3` | `0,03%` | `0` | `0` | `54,9 / 2,8 / 639,3` | `485 / 2.200` |
