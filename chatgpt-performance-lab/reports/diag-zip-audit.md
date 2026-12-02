# Diagnostic Bundle Audit (`ChatGPT-Diagnostico-20261201-170758`)

- **Source**: `%USERPROFILE%\Desktop\ChatGPT-Diagnostico-20261201-170758`
- **Generated**: 2026-12-01T21:13:02.569Z
- **OS**: Microsoft Windows 11 Pro (Version 10.0.26300, Build 26300)
- **CPU**: AMD Ryzen 7 9800X3D 8-Core Processor (8 cores / 16 logical)
- **RAM**: 32455.5 MB total visible, 19294.7 MB free at capture start
- **GPU**: NVIDIA GeForce RTX 3060 | Driver 32.0.16.2140 (20/11/2026 21:00:00) | Refresh 239 Hz

## 1. Preliminary Table Verification (ChatGPT vs Gemini)

| Metric | ChatGPT Phase | Gemini Phase | Notes |
| --- | ---: | ---: | --- |
| Samples / Duration (s) | 24 (59.57s) | 26 (59.14s) | ~2.37s sampling interval |
| Total System CPU Avg / Peak (%) | 8.21% / 21% | 11.27% / 18% | From `recursos.csv` |
| Min Available RAM (MB) | 18611 MB | 18593 MB | Healthy (~18.6 GB free) |
| Brave Avg RAM (WorkingSet / Private) | 2949.9 MB / 3253.65 MB | 3151.45 MB / 3307.32 MB | Sum across Brave PIDs per timestamp |
| ChatGPT Desktop + WebView2 Avg WS | 1753.56 MB + 379.88 MB | 1638.62 MB + 379.66 MB | Idle/backgrounded during test |
| Max Single-Engine GPU Util (%) | 30% | 36% | PID 28420 (`brave`) `engtype_3D` |
| Max Combined 3D GPU Util (per timestamp) | 47% | 48% | Sum of PIDs on `engtype_3D` |
| Disk Queue Avg / Max | 0 / 0 | 0 / 0 | Zero disk queue saturation |
| Network Traffic Avg / Max (bytes/s) | 10837.96 / 75055 | 123553.15 / 1401699 | Streaming vs page load |
| Hard Page Faults (`PagesInputPerSec` > 0) | 1 sample(s) (max 214/s) | 2 sample(s) (max 227/s) | Occasional small spikes |

## 2. Per-PID `CPU_OneCorePct` Analysis (`processos.csv`)

Note: The first sample timestamp in each phase has blank `CPU_OneCorePct` / `CPU_TotalPct` (leaving 23 valid CPU samples per persistent PID in ChatGPT and 25 in Gemini).

### ChatGPT Phase — Top PIDs by Peak `CPU_OneCorePct`

| Process | PID | Samples | Avg (%) | P95 (%) | Max (%) | >=50% | >=80% | Avg WS (MB) | Max Private (MB) | Peak Time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| brave | 25228 | 23 | 18.18 | 28.19 | 32.81 | 0 | 0 | 575.17 | 638.2 | 2026-12-01T17:10:21.7018004-03:00 |
| brave | 19080 | 23 | 5.69 | 11.91 | 12.47 | 0 | 0 | 290.6 | 205.8 | 2026-12-01T17:10:38.3298564-03:00 |
| brave | 28420 | 23 | 3.18 | 7.28 | 9.85 | 0 | 0 | 199.05 | 1320.6 | 2026-12-01T17:10:38.3298564-03:00 |
| HWiNFO64 | 18984 | 23 | 4.77 | 7.83 | 7.97 | 0 | 0 | 131.88 | 80.8 | 2026-12-01T17:11:04.3381963-03:00 |
| brave | 28308 | 23 | 0.89 | 4.64 | 5.3 | 0 | 0 | 320.47 | 345 | 2026-12-01T17:10:26.4556836-03:00 |
| brave | 25704 | 23 | 0.6 | 3.31 | 4.62 | 0 | 0 | 333.88 | 243.1 | 2026-12-01T17:11:13.7965881-03:00 |
| brave | 23060 | 23 | 0.5 | 1.32 | 1.99 | 0 | 0 | 100.24 | 71.4 | 2026-12-01T17:10:40.6872793-03:00 |
| brave | 29828 | 23 | 0.28 | 1.19 | 1.97 | 0 | 0 | 66.12 | 47.2 | 2026-12-01T17:10:35.9492315-03:00 |
| ChatGPT | 8332 | 23 | 0.03 | 0 | 0.66 | 0 | 0 | 99.4 | 94 | 2026-12-01T17:11:13.7965881-03:00 |
| ChatGPT | 22160 | 23 | 0.03 | 0 | 0.66 | 0 | 0 | 78.5 | 75.5 | 2026-12-01T17:10:35.9492315-03:00 |
| ChatGPT | 28872 | 23 | 0.11 | 0.66 | 0.66 | 0 | 0 | 399.37 | 310.4 | 2026-12-01T17:10:31.2043541-03:00 |
| brave | 24104 | 23 | 0.01 | 0 | 0.21 | 0 | 0 | 619.53 | 570.2 | 2026-12-01T17:10:21.7018004-03:00 |
| ChatGPT | 28192 | 23 | 0.01 | 0 | 0.21 | 0 | 0 | 123.13 | 110.5 | 2026-12-01T17:10:21.7018004-03:00 |
| brave | 3652 | 23 | 0 | 0 | 0 | 0 | 0 | 60.1 | 49.4 | 2026-12-01T17:10:21.7018004-03:00 |
| brave | 13828 | 23 | 0 | 0 | 0 | 0 | 0 | 24.05 | 9.3 | 2026-12-01T17:10:21.7018004-03:00 |

### Gemini Phase — Top PIDs by Peak `CPU_OneCorePct`

| Process | PID | Samples | Avg (%) | P95 (%) | Max (%) | >=50% | >=80% | Avg WS (MB) | Max Private (MB) | Peak Time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| brave | 30800 | 25 | 43.8 | 63.5 | 67.52 | 6 | 0 | 724.72 | 718.3 | 2026-12-01T17:12:32.8599550-03:00 |
| brave | 28420 | 25 | 16.64 | 27.23 | 28.47 | 0 | 0 | 206.93 | 1261.8 | 2026-12-01T17:12:06.8546739-03:00 |
| brave | 19080 | 25 | 4.7 | 13.32 | 13.91 | 0 | 0 | 293.97 | 206.9 | 2026-12-01T17:12:06.8546739-03:00 |
| HWiNFO64 | 18984 | 25 | 4.94 | 8.98 | 9.25 | 0 | 0 | 131.34 | 80.8 | 2026-12-01T17:12:02.1313119-03:00 |
| brave | 28308 | 25 | 0.34 | 0 | 8.6 | 0 | 0 | 317.5 | 342.7 | 2026-12-01T17:12:35.2223005-03:00 |
| brave | 25704 | 25 | 0.37 | 2.91 | 3.31 | 0 | 0 | 337.07 | 265.3 | 2026-12-01T17:11:47.9494754-03:00 |
| ChatGPT | 28872 | 25 | 0.16 | 0.66 | 2.65 | 0 | 0 | 399.46 | 311 | 2026-12-01T17:12:21.0372737-03:00 |
| brave | 29828 | 25 | 0.48 | 1.99 | 2.63 | 0 | 0 | 65.85 | 44.9 | 2026-12-01T17:11:43.2264534-03:00 |
| brave | 15092 | 25 | 0.05 | 0.53 | 0.66 | 0 | 0 | 46.2 | 55.7 | 2026-12-01T17:12:06.8546739-03:00 |
| brave | 24104 | 25 | 0.05 | 0.53 | 0.66 | 0 | 0 | 621.69 | 571.2 | 2026-12-01T17:12:11.5865382-03:00 |
| ChatGPT | 6704 | 25 | 0.03 | 0 | 0.66 | 0 | 0 | 46.71 | 15.8 | 2026-12-01T17:12:21.0372737-03:00 |
| ChatGPT | 22160 | 25 | 0.03 | 0 | 0.66 | 0 | 0 | 78.5 | 75.5 | 2026-12-01T17:12:23.4096158-03:00 |
| ChatGPT | 23048 | 25 | 0.03 | 0 | 0.66 | 0 | 0 | 543.09 | 477 | 2026-12-01T17:12:21.0372737-03:00 |
| ChatGPT | 25732 | 25 | 0.05 | 0.53 | 0.66 | 0 | 0 | 117.82 | 499.7 | 2026-12-01T17:11:45.5911086-03:00 |
| msedgewebview2 | 12824 | 25 | 0.05 | 0.53 | 0.66 | 0 | 0 | 112.44 | 32.6 | 2026-12-01T17:12:02.1313119-03:00 |

### Single-Thread Spike Check (>= 50% and >= 80% of 1 Logical Core)

- **ChatGPT**: 0 PID(s) >= 50% one-core (none); 0 PID(s) >= 80% one-core (none).
- **Gemini**: 1 PID(s) >= 50% one-core (brave PID 30800: max 67.52% (6x)); 0 PID(s) >= 80% one-core (none).

## 3. GPU Engine Utilization Analysis (`gpu.csv`)

### ChatGPT Phase

**By Engine Type (`engtype`):**

| Engine Type | Active Rows | Timestamps w/ Activity | Avg When Active (%) | Avg Across All Timestamps (%) | Max Timestamp Sum (%) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 3D | 29 | 14/24 | 8.03% | 9.71% | 47% |
| Copy | 1 | 1/24 | 3% | 0.13% | 3% |

**By PID & Engine:**

| PID | Process | Engine Type | Active Samples | Avg When Active (%) | P95 (%) | Max (%) | Avg Across All Samples (%) |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 28420 | brave | 3D | 14/24 | 10% | 27.4% | 30% | 5.83% |
| 1812 | dwm | 3D | 14/24 | 6.43% | 16.35% | 17% | 3.75% |
| 4 | System | Copy | 1/24 | 3% | 3% | 3% | 0.13% |
| 1252 | unknown | 3D | 1/24 | 3% | 3% | 3% | 0.13% |

### Gemini Phase

**By Engine Type (`engtype`):**

| Engine Type | Active Rows | Timestamps w/ Activity | Avg When Active (%) | Avg Across All Timestamps (%) | Max Timestamp Sum (%) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 3D | 50 | 25/26 | 14.62% | 28.12% | 48% |
| Copy | 1 | 1/26 | 3% | 0.12% | 3% |

**By PID & Engine:**

| PID | Process | Engine Type | Active Samples | Avg When Active (%) | P95 (%) | Max (%) | Avg Across All Samples (%) |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 28420 | brave | 3D | 25/26 | 22.36% | 34.6% | 36% | 21.5% |
| 1812 | dwm | 3D | 25/26 | 6.88% | 12.8% | 13% | 6.62% |
| 4 | System | Copy | 1/26 | 3% | 3% | 3% | 0.12% |

## 4. Event Log Snapshot (`eventos.csv`)

| TimeCreated | Id | ProviderName | LevelDisplayName |
| --- | ---: | --- | --- |
| 25/11/2026 11:40:43 | 153 | nvlddmkm | Erro |
