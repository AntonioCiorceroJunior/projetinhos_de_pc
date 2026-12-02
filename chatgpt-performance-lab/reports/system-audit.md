# System, GPU, Registry & App Diagnostics Audit

- **Generated**: 2026-12-01T18:17:09.0838252-03:00
- **OS**: Microsoft Windows 11 Pro 26H2 (Build 26300.9974)
- **CPU**: AMD Ryzen 7 9800X3D 8-Core Processor (8C / 16T)
- **Power Plan**: GUID do Esquema de Energia: 381b4222-f694-41f0-9685-ff5bb260df2e  (Equilibrado)

## 1. CPU, Memory, Pagefile & DWM Snapshot

- **CPU Total (_Total) over 8 samples**: avg 10.62% (min 4%, max 23%)
- **CPU Perf / Base Freq**: avg 107.12% of 4700 MHz (WMI max 4700 MHz)
- **RAM**: 32455.52 MB visible | Available avg 18756.75 MB (min 17122 MB)
- **Hard Page Faults**: Pages Input/sec avg 0 (max 0) | Page Reads/sec avg 0 | Total Page Faults/sec avg 41770.38
- **Pagefile**: C:\pagefile.sys: 138/2048 MB (peak 200 MB) (Registry PagingFiles: ?:\pagefile.sys)
- **dwm.exe (PID 1812)**: WS 110.39 MB, Private 476.12 MB, Threads 58, Handles 2194, Sampled CPU avg 4.88% (max 29%)

### Per-Core CPU Utilization (%)

| Core | Min (%) | Avg (%) | Max (%) |
| --- | ---: | ---: | ---: |
| _Total | 4 | 10.62 | 23 |
| 0 | 0 | 3.12 | 6 |
| 1 | 0 | 2.38 | 6 |
| 2 | 6 | 22.38 | 50 |
| 3 | 6 | 30.38 | 75 |
| 4 | 12 | 39.62 | 81 |
| 5 | 6 | 39.62 | 75 |
| 6 | 0 | 5.38 | 12 |
| 7 | 0 | 6.25 | 25 |
| 8 | 0 | 13.25 | 56 |
| 9 | 0 | 9.38 | 31 |
| 10 | 0 | 3.12 | 12 |
| 11 | 0 | 3.12 | 12 |
| 12 | 0 | 0.75 | 6 |
| 13 | 0 | 2.38 | 6 |
| 14 | 0 | 3.12 | 7 |
| 15 | 0 | 2.38 | 6 |

## 2. GPU & Display

### `nvidia-smi --query-gpu`
```csv
name, driver_version, pstate, temperature.gpu, clocks.current.graphics [MHz], clocks.current.memory [MHz], utilization.gpu [%], utilization.memory [%], memory.used [MiB], memory.total [MiB]
NVIDIA GeForce RTX 3060, 621.40, P8, 45.22, 210 MHz, 405 MHz, 29 %, 51 %, 2424 MiB, 12288 MiB
```

### Active Displays (`EnumDisplaySettings`)

| Device | Adapter | Primary | Resolution | Refresh (Hz) | BPP | Position |
| --- | --- | --- | --- | ---: | ---: | --- |
| \\.\DISPLAY1 | NVIDIA GeForce RTX 3060 | True | 1920x1080 | 240 | 32 | (0, 0) |
| \\.\DISPLAY2 | NVIDIA GeForce RTX 3060 | False | 3840x2160 | 60 | 32 | (-3840, 0) |

## 3. Registry (Read-Only) & MWR Comparison

| Key | Value | Observed | MWR Note (`MWR_Problema_e_Solucoes.txt`) |
| --- | --- | --- | --- |
| GraphicsDrivers | TdrDelay | 10 | 10 |
| GraphicsDrivers | TdrLevel | 3 | 3 |
| GraphicsDrivers | TdrDdiDelay |  | (not set in note) |
| GraphicsDrivers | HwSchMode (HAGS) | 1 (1=Off, 2=On) | 1 (Disabled) |
| Dwm | OverlayTestMode (MPO) |  | (not mentioned) |
| DirectX\\UserGpuPreferences | DirectXUserGlobalSettings |  | - |
| GameConfigStore | GameDVR_Enabled / GameDVR_FSEBehaviorMode | 0 / 0 | - |
| GameBar | AutoGameModeEnabled | 1 | - |

## 4. Event Logs (Last 30 Days) & LiveKernelReports

- **System GPU/Display/WHEA/LKE Events**: 1 found
  - `2026-11-25T11:40:43.7822722-03:00` | **nvlddmkm** ID 153 (Erro): 
- **Application Crashes/Hangs mentioning brave/ChatGPT/msedgewebview2/dwm**: 2 found
  - `2026-11-22T19:07:11.3644262-03:00` | **Windows Error Reporting** ID 1001: Falha no bucket 1279842089693024637, tipo 5 Nome do Evento: RADAR_PRE_LEAK_64 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: ChatGPT.exe P2: 158.0.8127.37 P3: 10.0.26300.2.0.0 P4: P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\%USERPROFILE%\AppData\Local\Temp\RDR51A.tmp\empty.txt \\?\C:\ProgramData\Microsoft\Windows\WER\Temp\WER.0f132034-92c5-46fd-a5fe-f76c9687d810.tmp.WERInternalMetadata.xml \\?\C:\ProgramData\Microsoft\Windows\WER\Temp\WER.5fa8d436-8925-49fe-9b35-a85da00cd
  - `2026-11-09T11:58:37.3377506-03:00` | **Windows Error Reporting** ID 1001: Falha no bucket 1821520321170818912, tipo 5 Nome do Evento: RADAR_PRE_LEAK_64 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: brave.exe P2: 157.1.99.55 P3: 10.0.26300.2.0.0 P4: P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\%USERPROFILE%\AppData\Local\Temp\RDR8B0E.tmp\empty.txt \\?\C:\ProgramData\Microsoft\Windows\WER\Temp\WER.856c5692-92fb-43f2-be4e-b607d3242dcd.tmp.WERInternalMetadata.xml \\?\C:\ProgramData\Microsoft\Windows\WER\Temp\WER.b2dee536-ad31-4fb9-b2e6-9a6848e86182
- **Application Error / Hang / WER Signatures (all events, 30 days)**: 18 distinct signature(s)
  - **Windows Error Reporting|LiveKernelEvent|P1:193**: 234x (2026-11-05T14:44:38.4480472-03:00 .. 2026-12-01T17:53:34.5223988-03:00) — Falha no bucket , tipo 0 Nome do Evento: LiveKernelEvent Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: 193 P2: aaaaaaaaaaaaaaaa P3: aaaaaaaaaaaaaaaa P4: aaaaaaaaaaaaaaaa P5: aaaaaaaaaaaaaaaa P6: 10_0_26300 P7: 0_0 P8: 256_1 P9: P10: Arquivos anexados: \\?\C:\WINDOWS\LiveKernelReports\WATCHDOG\WATCHDOG-20261012-1452.dmp \\?\C:\WI
  - **Windows Error Reporting|crashpad_log|P1:MicrosoftEdgeUpdate.exe**: 38x (2026-11-05T14:45:31.4299275-03:00 .. 2026-11-29T14:54:51.7563776-03:00) — Falha no bucket , tipo 0 Nome do Evento: crashpad_log Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: MicrosoftEdgeUpdate.exe P2: 1.3.319.43 P3: OnLogonLaunchError|edge-stable P4: 0x80070002 P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\C:\ProgramData\Microsoft\EdgeUpdate\Log\MicrosoftEdgeUpdate.log \\?\C:\Windows\SystemTemp\mse
  - **Windows Error Reporting|StoreAgentInstallFailure1|P1:Update;MoUpdateOrchestratorUserScan-MoUsoCoreWorker-SearchForAllUpdatesWithUpdateOptionsAsync**: 18x (2026-11-06T14:38:03.6350689-03:00 .. 2026-11-26T19:59:32.4519328-03:00) — Falha no bucket 1543525897961916854, tipo 5 Nome do Evento: StoreAgentInstallFailure1 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: Update;MoUpdateOrchestratorUserScan-MoUsoCoreWorker-SearchForAllUpdatesWithUpdateOptionsAsync P2: 80073d02 P3: 26300 P4: 9974 P5: Windows.Desktop P6: 8 P7: P8: P9: P10: Arquivos anexados: \\?\C:\Pro
  - **Windows Error Reporting|crashpad_log|P1:setup.exe**: 12x (2026-11-05T14:52:10.5124025-03:00 .. 2026-11-27T02:43:21.9136173-03:00) — Falha no bucket , tipo 0 Nome do Evento: crashpad_log Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: setup.exe P2: 158.0.4370.45 P3: EdgeInstallerError|msedge P4: 0x21f P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\C:\Windows\SystemTemp\msedge_installer.log Esses arquivos talvez estejam disponíveis em: NULL Símbolo da análise: 
  - **Windows Error Reporting|WindowsWcpOtherFailure3|P1:10.0.26100.9703:1**: 5x (2026-11-11T18:22:58.0305066-03:00 .. 2026-11-11T18:23:02.2334099-03:00) — Falha no bucket , tipo 0 Nome do Evento: WindowsWcpOtherFailure3 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: 10.0.26100.9703:1 P2: wcp\componentstore\storelayout.cpp P3: ComponentStore::CRawStoreLayout::OpenComponentFile P4: 2265 P5: 800f0983 P6: 0x645cdb19 P7: P8: P9: P10: Arquivos anexados: \\?\C:\ProgramData\Microsoft\Windo
  - **Windows Error Reporting|StoreAgentScanForUpdatesFailure0|P1:Update;**: 2x (2026-11-08T13:45:01.5105166-03:00 .. 2026-11-08T13:53:31.7300374-03:00) — Falha no bucket 1717990469433829300, tipo 5 Nome do Evento: StoreAgentScanForUpdatesFailure0 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: Update; P2: 8024001e P3: 26300 P4: 9711 P5: Windows.Desktop P6: P7: P8: P9: P10: Arquivos anexados: \\?\C:\ProgramData\Microsoft\Windows\WER\Temp\WER.c65bf7f0-227d-4bc3-9f08-6d27c9133735.tmp.
  - **Windows Error Reporting|RADAR_PRE_LEAK_64|P1:LeagueClient.exe**: 1x (2026-11-20T23:31:44.4920385-03:00 .. 2026-11-20T23:31:44.4920385-03:00) — Falha no bucket 1399668948140093024, tipo 5 Nome do Evento: RADAR_PRE_LEAK_64 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: LeagueClient.exe P2: 16.23.840.5218 P3: 10.0.26300.2.0.0 P4: P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\%USERPROFILE%\AppData\Local\Temp\RDR8054.tmp\empty.txt \\?\C:\ProgramData\Microsoft\Windows\WER\
  - **Windows Error Reporting|RADAR_PRE_LEAK_64|P1:cs2.exe**: 1x (2026-11-25T16:51:09.5838480-03:00 .. 2026-11-25T16:51:09.5838480-03:00) — Falha no bucket 1307951916459686130, tipo 5 Nome do Evento: RADAR_PRE_LEAK_64 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: cs2.exe P2: 0.0.0.0 P3: 10.0.26300.2.0.0 P4: P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\%USERPROFILE%\AppData\Local\Temp\RDR2361.tmp\empty.txt \\?\C:\ProgramData\Microsoft\Windows\WER\Temp\WER.30f7387
  - **Windows Error Reporting|RADAR_PRE_LEAK_64|P1:ROB**: 1x (2026-11-15T20:17:18.6836901-03:00 .. 2026-11-15T20:17:18.6836901-03:00) — Falha no bucket 1424586173585894842, tipo 5 Nome do Evento: RADAR_PRE_LEAK_64 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: ROB RUN.exe P2: 6000.3.18.48821 P3: 10.0.26300.2.0.0 P4: P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\%USERPROFILE%\AppData\Local\Temp\RDR700.tmp\empty.txt \\?\C:\ProgramData\Microsoft\Windows\WER\Temp\
  - **Windows Error Reporting|RADAR_PRE_LEAK_64|P1:League**: 1x (2026-11-20T23:51:44.7489996-03:00 .. 2026-11-20T23:51:44.7489996-03:00) — Falha no bucket 2078125291552735465, tipo 5 Nome do Evento: RADAR_PRE_LEAK_64 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: League of Legends.exe P2: 16.23.840.6595 P3: 10.0.26300.2.0.0 P4: P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\%USERPROFILE%\AppData\Local\Temp\RDRD207.tmp\empty.txt \\?\C:\ProgramData\Microsoft\Windows
  - **Windows Error Reporting|RADAR_PRE_LEAK_64|P1:LAVOICE.exe**: 1x (2026-11-18T20:01:05.3582995-03:00 .. 2026-11-18T20:01:05.3582995-03:00) — Falha no bucket 1873034134628135041, tipo 5 Nome do Evento: RADAR_PRE_LEAK_64 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: LAVOICE.exe P2: 0.2.0.0 P3: 10.0.26300.2.0.0 P4: P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\%USERPROFILE%\AppData\Local\Temp\RDR3034.tmp\empty.txt \\?\C:\ProgramData\Microsoft\Windows\WER\Temp\WER.76f
  - **Windows Error Reporting|RADAR_PRE_LEAK_64|P1:VALORANT-Win64-Shipping.exe**: 1x (2026-11-20T20:51:43.2099333-03:00 .. 2026-11-20T20:51:43.2099333-03:00) — Falha no bucket 2287403650746035458, tipo 5 Nome do Evento: RADAR_PRE_LEAK_64 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: VALORANT-Win64-Shipping.exe P2: 5.3.2.0 P3: 10.0.26300.2.0.0 P4: P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\%USERPROFILE%\AppData\Local\Temp\RDRFF03.tmp\empty.txt \\?\C:\ProgramData\Microsoft\Windows\
  - **Windows Error Reporting|RADAR_PRE_LEAK_64|P1:opencode.exe**: 1x (2026-11-13T22:51:01.3399399-03:00 .. 2026-11-13T22:51:01.3399399-03:00) — Falha no bucket 2297058928251797315, tipo 5 Nome do Evento: RADAR_PRE_LEAK_64 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: opencode.exe P2: 1.4.4.0 P3: 10.0.26300.2.0.0 P4: P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\%USERPROFILE%\AppData\Local\Temp\RDR34F0.tmp\empty.txt \\?\C:\ProgramData\Microsoft\Windows\WER\Temp\WER.ec
  - **Windows Error Reporting|RADAR_PRE_LEAK_64|P1:OverwolfBrowser.exe**: 1x (2026-11-21T00:21:44.7684248-03:00 .. 2026-11-21T00:21:44.7684248-03:00) — Falha no bucket 1335298737154037185, tipo 5 Nome do Evento: RADAR_PRE_LEAK_64 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: OverwolfBrowser.exe P2: 0.314.1.1 P3: 10.0.26300.2.0.0 P4: P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\%USERPROFILE%\AppData\Local\Temp\RDR4A81.tmp\empty.txt \\?\C:\ProgramData\Microsoft\Windows\WER\Te
  - **Windows Error Reporting|RADAR_PRE_LEAK_64|P1:ChatGPT.exe**: 1x (2026-11-22T19:07:11.3644262-03:00 .. 2026-11-22T19:07:11.3644262-03:00) — Falha no bucket 1279842089693024637, tipo 5 Nome do Evento: RADAR_PRE_LEAK_64 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: ChatGPT.exe P2: 158.0.8127.37 P3: 10.0.26300.2.0.0 P4: P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\%USERPROFILE%\AppData\Local\Temp\RDR51A.tmp\empty.txt \\?\C:\ProgramData\Microsoft\Windows\WER\Temp\WE
  - **Windows Error Reporting|RADAR_PRE_LEAK_64|P1:No**: 1x (2026-11-08T15:18:24.3711624-03:00 .. 2026-11-08T15:18:24.3711624-03:00) — Falha no bucket 1385632684133530264, tipo 5 Nome do Evento: RADAR_PRE_LEAK_64 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: No Time to Relax.exe P2: 6000.3.6.45072 P3: 10.0.26300.2.0.0 P4: P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\%USERPROFILE%\AppData\Local\Temp\RDR191A.tmp\empty.txt \\?\C:\ProgramData\Microsoft\Windows\
  - **Windows Error Reporting|RADAR_PRE_LEAK_64|P1:Riot**: 1x (2026-11-07T08:08:22.5276405-03:00 .. 2026-11-07T08:08:22.5276405-03:00) — Falha no bucket 1598312315735953098, tipo 5 Nome do Evento: RADAR_PRE_LEAK_64 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: Riot Client.exe P2: 142.0.0.0 P3: 10.0.26300.2.0.0 P4: P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\%USERPROFILE%\AppData\Local\Temp\RDR1955.tmp\empty.txt \\?\C:\ProgramData\Microsoft\Windows\WER\Temp\W
  - **Windows Error Reporting|RADAR_PRE_LEAK_64|P1:brave.exe**: 1x (2026-11-09T11:58:37.3377506-03:00 .. 2026-11-09T11:58:37.3377506-03:00) — Falha no bucket 1821520321170818912, tipo 5 Nome do Evento: RADAR_PRE_LEAK_64 Resposta: Não disponível ID do CAB: 0 Assinatura do problema: P1: brave.exe P2: 157.1.99.55 P3: 10.0.26300.2.0.0 P4: P5: P6: P7: P8: P9: P10: Arquivos anexados: \\?\%USERPROFILE%\AppData\Local\Temp\RDR8B0E.tmp\empty.txt \\?\C:\ProgramData\Microsoft\Windows\WER\Temp\WER.8
- **LiveKernelReports files**: 0 file(s) (Error: O acesso ao caminho 'C:\Windows\LiveKernelReports' foi negado.)

## 5. Brave Inventory (Read-Only)

- **Brave Binary**: `C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe` v158.1.100.59
- **Local State hardware_acceleration_mode**: @{enabled=True; previous=True}
- **Local State enabled_labs_experiments**: (none)
- **Running Brave Processes**: 17

| PID | Role | WS (MB) | Private (MB) | GPU / Renderer Flags |
| ---: | --- | ---: | ---: | --- |
| 19080 | browser | 318 | 202.23 | `-` |
| 17824 | crashpad-handler | 9.74 | 2.54 | `-` |
| 28420 | gpu-process | 267.37 | 731.92 | `--gpu-recent-crash-count=0 --gpu-preferences=WAAAAAAAAABgAACBAAAAAAAAAAAAAGAAQAAAAAAAAAADAAAAAAAAADgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKAAAAAAAAAAoAAAAAAAAAAgAAAAAAAAAEAAAAAIAAAABAAAAAAAAAAgAAAAAAAAACAAAAAAAAAA=` |
| 29828 | utility | 63.99 | 45.55 | `-` |
| 21412 | utility | 21.25 | 11.31 | `-` |
| 3652 | renderer | 58.19 | 49.09 | `-` |
| 28308 | renderer | 323.12 | 339.9 | `-` |
| 20832 | renderer | 57.3 | 33.82 | `-` |
| 13828 | utility | 24.49 | 9.45 | `-` |
| 15092 | utility | 45.9 | 55.76 | `-` |
| 21560 | renderer | 88.25 | 84.53 | `-` |
| 24104 | renderer | 863.61 | 789.67 | `-` |
| 23060 | renderer | 107.51 | 57.45 | `-` |
| 17948 | renderer | 84.76 | 62.11 | `-` |
| 33488 | utility | 73.29 | 25.7 | `-` |
| 33072 | renderer | 566.01 | 475.6 | `-` |
| 27528 | renderer | 31.54 | 14.5 | `-` |

### Brave Installed Extensions (2)

| Profile | ID | Name | Version | Content Script Host Matches |
| --- | --- | --- | --- | --- |
| Default | `fcoeoabgfenejglbffodgkkbkcdhcgfn` | Claude | 1.0.109 | https://claude.ai/*, https://*.claude.ai/*, <all_urls>, https://meet.google.com/* |
| Default | `oglhelhnbhiigifcgohdmhgaodaonhjl` | Netflix AutoSkip | 2.2.3 | https://www.netflix.com/* |

## 6. ChatGPT Official App & WebView2 Inventory

- **Appx Packages**: 4
  - `Microsoft.Win32WebViewHost_10.0.26100.1_neutral_neutral_cw5n1h2txyewy` (v10.0.26100.1, Neutral)
  - `OpenAI.CodexPrimaryRuntime.v26-1119-907-0_26.1119.907.0_x64__3k8sg7r9htsxt` (v26.1119.907.0, X64)
  - `OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0` (v26.1120.6357.0, X64)
  - `OpenAI.CodexPrimaryRuntime.v26-1130-87-0_26.1130.87.0_x64__3k8sg7r9htsxt` (v26.1130.87.0, X64)
- **WebView2 Binaries**:
  - `C:\Program Files (x86)\Microsoft\EdgeWebView\Application\158.0.4370.45\msedgewebview2.exe` v158.0.4370.45
- **Running ChatGPT & WebView2 Processes**: 18

| Name | PID | Role | WS (MB) | Private (MB) | Executable |
| --- | ---: | --- | ---: | ---: | --- |
| msedgewebview2.exe | 12824 | main/host | 113.05 | 33.02 | `C:\Program Files (x86)\Microsoft\EdgeWebView\Application\158.0.4370.45\msedgewebview2.exe` |
| msedgewebview2.exe | 12984 | crashpad-handler | 14.84 | 3.04 | `C:\Program Files (x86)\Microsoft\EdgeWebView\Application\158.0.4370.45\msedgewebview2.exe` |
| msedgewebview2.exe | 13384 | utility | 46.62 | 12.55 | `C:\Program Files (x86)\Microsoft\EdgeWebView\Application\158.0.4370.45\msedgewebview2.exe` |
| msedgewebview2.exe | 13408 | gpu-process | 71.87 | 115.22 | `C:\Program Files (x86)\Microsoft\EdgeWebView\Application\158.0.4370.45\msedgewebview2.exe` |
| msedgewebview2.exe | 13516 | utility | 22.36 | 7.64 | `C:\Program Files (x86)\Microsoft\EdgeWebView\Application\158.0.4370.45\msedgewebview2.exe` |
| msedgewebview2.exe | 13744 | renderer | 115.89 | 77.4 | `C:\Program Files (x86)\Microsoft\EdgeWebView\Application\158.0.4370.45\msedgewebview2.exe` |
| ChatGPT.exe | 28872 | main/host | 270.66 | 309.16 | `C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe` |
| ChatGPT.exe | 22172 | crashpad-handler | 8.85 | 2.39 | `C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe` |
| ChatGPT.exe | 25732 | gpu-process | 106.63 | 300.9 | `C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe` |
| ChatGPT.exe | 6704 | utility | 44.77 | 15.75 | `C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe` |
| ChatGPT.exe | 10932 | utility | 20.51 | 18.77 | `C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe` |
| ChatGPT.exe | 28192 | utility | 76.41 | 112.51 | `C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe` |
| ChatGPT.exe | 23048 | renderer | 515.18 | 531.79 | `C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe` |
| ChatGPT.exe | 16952 | renderer | 89.51 | 54.62 | `C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe` |
| ChatGPT.exe | 8332 | utility | 52.11 | 94.07 | `C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe` |
| ChatGPT.exe | 5764 | renderer | 48.71 | 23.53 | `C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe` |
| ChatGPT.exe | 5532 | renderer | 28.72 | 18.6 | `C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe` |
| ChatGPT.exe | 22160 | utility | 56.74 | 75.59 | `C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe` |

## 7. HWiNFO64 & Firefox

- **HWiNFO64 Running Processes**: 0
- **Recent CSV Files (Desktop/Documents/Downloads)**: 0
- **Firefox Installed**: False
