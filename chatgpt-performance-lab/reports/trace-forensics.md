# Trace Forensics Report: `Trace-20261201T175425.json.gz`

- **Generated**: 2026-12-01T21:20:39.785Z
- **Trace Start**: `2026-12-01T20:54:25.102Z` | **Span**: `280.483 s` | **Host DPR**: `1.5`
- **Size**: `32.592.430` bytes gzipped -> `331.640.945` bytes JSON (`1.034.701` events)
- **Primary Frame**: `https://chatgpt.com/[REDACTED_PROJECT_CONVERSATION_URL]` (PID `24104`)
- **Subframe (DIL)**: `https://cdn.platform.openai.com/deployments/dil/v15/runner.html` (PID `23060`)

## Executive Forensic Summary

1. **`403331.d4ee45f908.js` Attribution Verdict (Partially Refuted / Clarified)**: `403331` touches **205 / 206** Long Tasks (`15578.52 ms` full task span, `15386.42 ms` Total-Time), **not** because a single custom script blocks the thread, but because `403331` IS **React + ReactDOM reconciler + Zod v4** (`ij`/`iW`/`iY` = React root work loop `12,365.2 ms` Total-Time with `0.31 ms` Self-Time). However, `403331` still incurs **4899.52 ms** of genuine Self-Time (**3474.38 ms** inside Long Tasks) from React Fiber reconciliation/context/DOM props (`dV`, `g8`/`g9`, `gG`, `createElement`) and Zod v4 `_zod.parse` (`af`).
2. **Real CPU & Reflow Drivers Downstream of React**: **399565.e75d2fb35c.js** (`2,944.18 ms` Self-Time — **Micromark/mdast Markdown parser** + HTML entity decoding + **ProseMirror `setSelection`** triggering native `Selection.collapse` for `853.27 ms` Self-Time and **109 / 137** Forced Synchronous `Layout`s = `664.59 ms`), **337882.4d01d363ce.js** (`2,270.80 ms` Self-Time — conversation `mapping` tree traversal + Zod `safeParse` + `renderedTurns`), **878089.dc4a9c099c.js** (`1,412.58 ms` Self-Time — Maitai reactive signals + `useSyncExternalStore`), and **982306.59d361d113.js** (`MutationObserver` on all ancestors checking `currentCSSZoom` in Long Tasks #2 & #3: `258.04 ms` & `225.50 ms`).
3. **Streaming Request `24104.3708` Drives Long Tasks**: **235** `ResourceReceivedData` chunks over `279.85 s` (bimodal: 123 chunks <= 200 B, 112 chunks ~18 KB; median interval `958.54 ms`). **200 / 235 (85.11%)** chunks immediately precede a Long Task start within `0–100 ms` (median lag `51.06 ms`), vs `18.84%` random baseline.
4. **239 Hz Budget & Frame Pipeline**: On `24104:19704`, **98.565%** of `RunTask`s (`26,518`) fit `<= 4.18 ms`, while **0.766%** (`206` Long Tasks) consume **74.83%** (`16,020.95 ms`) of total main-thread duration. Host `2` reports `3,273` frames with **100%** `has_main_animation: true`, **877** `STATE_DROPPED`, and **878** `DroppedFrame` events.
5. **Memory Spike (`314 -> 932 -> 412 MiB`) is Uncollected Churn, Not a Permanent Leak**: Between `190s` and `269.65s` no `MajorGC` ran for ~80s while heap climbed to `932.23 MiB` (at `269.65s`); `MajorGC #11` (`27.21 ms`) immediately reclaimed **615.13 MiB** (`935.87 -> 320.74 MiB`), dropping listeners from `10,588` back to `7,298`.

## 1. Process & Thread Inventory

| PID | Process Name | Events | Threads | Key Threads (TID: Name — Events) |
| --- | --- | --- | --- | --- |
| `28420` | GPU Process | 517.413 | 10 | `14240`: VizCompositorThread (301.058); `26172`: CrGpuMain (152.317); `25868`: GpuVSyncThread (62.022); `29716`: PerfettoTrace (1.325); `21936`: Chrome_ChildIOThread (655) |
| `24104` | Renderer | 369.588 | 28 | `19704`: CrRendererMain (312.189); `15072`: Compositor (38.415); `3412`: (unnamed) (6.546); `25408`: ThreadPoolForegroundWorker (2.605); `25684`: Chrome_ChildIOThread (2.298) |
| `19080` | Browser | 119.870 | 10 | `29236`: CrBrowserMain (93.714); `21792`: Chrome_IOThread (18.023); `31224`: Chrome_DevToolsADBThread (3.641); `6472`: PerfettoTrace (2.838); `20668`: CompositorTileWorker1 (701) |
| `23060` | Renderer | 27.829 | 19 | `23972`: DedicatedWorker thread (10.379); `19984`: CrRendererMain (5.524); `2704`: (unnamed) (5.000); `27300`: (unnamed) (4.987); `24888`: PerfettoTrace (1.323) |
| `0` | (unnamed) | 1 | 1 | `0`: swapper (1) |

**CPU Profiles (`Profile` -> `ProfileChunk` matched via `pid:id`)**:
- `24104:0x1`: declared on `24104:19704` (CrRendererMain), chunks emitted on TID(s) `3412` — **6.546** chunks, **99.463** call-tree nodes, **571.378** samples.
- `23060:0x1`: declared on `23060:19984` (CrRendererMain), chunks emitted on TID(s) `27300` — **4.987** chunks, **17** call-tree nodes, **498.634** samples.
- `23060:0x2`: declared on `23060:23972` (DedicatedWorker thread), chunks emitted on TID(s) `2704` — **5.000** chunks, **1.036** call-tree nodes, **497.185** samples.

## 2. CPU Profile (`24104:0x1` -> `24104:19704 CrRendererMain`)

- **Global Profiled Time**: `280465.753 ms` (`571.378` samples)
  - `(idle)`: `258501.215 ms` (92.17%)
  - **Active CPU (non-idle)**: `21964.538 ms` (7.83%)
  - `(program)`: `2849.819 ms` | `(garbage collector)`: `1661.025 ms`
- **Long Tasks (`RunTask >= 50 ms` on `24104:19704`)**: **206** tasks, total duration `16020.95 ms`, max `442.43 ms`.
  - CPU samples inside the 206 Long Tasks: `44.717` samples totaling `16058.761 ms` (**16058.761 ms** active CPU, `836.165 ms` `(program)`, `941.096 ms` `(garbage collector)`).

### Top 15 Longest `RunTask` Events on `24104:19704`

| # | Rel Start (ms) | Dur (ms) | CPU Samples (ms) | Top Self Function | Dominant Call Stack / Overlapping Work |
| --- | --- | --- | --- | --- | --- |
| 1 | 4.89 | **442.43** | 202 (436.792ms) | `(program)` () — 434.1ms | (anon) @ (native):?:? | Events: ScriptCatchup:464, LargeScriptCatchup:22, V8.GC_HEAP_ENSURE_SWEEPING_COMPLETED:18, V8.GC_TIME_TO_SAFEPOINT:6 |
| 2 | 5527.13 | **258.04** | 704 (257.952ms) | `a` (startup-v2/optimized/assets/982306.59d361d113.js) — 190.09ms | a @ startup-v2/optimized/assets/982306.59d361d113.js:2:10253 | Events: v8.callFunction:89, FunctionCall:89, v8::Debugger::AsyncTaskScheduled:38, V8.BytecodeBudgetInterrupt:27 |
| 3 | 21390.82 | **225.5** | 639 (226.22ms) | `a` (startup-v2/optimized/assets/982306.59d361d113.js) — 178.1ms | a @ startup-v2/optimized/assets/982306.59d361d113.js:2:10253 | Events: v8.callFunction:96, FunctionCall:96, v8::Debugger::AsyncTaskScheduled:49, TimerRemove:31 |
| 4 | 269647.94 | **134.03** | 215 (134.517ms) | `(garbage collector)` () — 49.38ms | (garbage collector) @ (native):?:? | Events: Major concurrent marking rescheduled:855, V8.GC_MC_INCREMENTAL:846, CppGC.MarkTransitiveClosureWithDeadline:305, CppGC.MarkTransitiveClosure:305 |
| 5 | 58130.26 | **115.26** | 153 (115.752ms) | `(garbage collector)` () — 33.44ms | (garbage collector) @ (native):?:? | Events: Major concurrent marking rescheduled:822, V8.GC_MC_INCREMENTAL:813, CppGC.MarkTransitiveClosureWithDeadline:292, CppGC.MarkTransitiveClosure:292 |
| 6 | 3181.43 | **109.47** | 379 (109.438ms) | `collapse` () — 8.13ms | collapse @ (native):?:? <- setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:60:160904 <- setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:60:160904 | Events: V8.HandleInterrupts:170, V8.StackGuard:169, V8.BytecodeBudgetInterrupt:159, v8.callFunction:98 |
| 7 | 161604.32 | **109.31** | 283 (109.796ms) | `collapse` () — 7.74ms | collapse @ (native):?:? <- setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:60:160904 <- setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:60:160904 | Events: V8.StackGuard:96, V8.HandleInterrupts:96, V8.BytecodeBudgetInterrupt:93, v8::Debugger::AsyncTaskScheduled:42 |
| 8 | 48393.98 | **102.79** | 373 (102.777ms) | `collapse` () — 8.32ms | collapse @ (native):?:? <- setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:60:160904 <- setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:60:160904 | Events: v8.callFunction:110, V8.BytecodeBudgetInterrupt:93, V8.HandleInterrupts:93, V8.StackGuard:92 |
| 9 | 499.69 | **102.14** | 365 (102.124ms) | `collapse` () — 7.61ms | collapse @ (native):?:? <- setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:60:160904 <- setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:60:160904 | Events: V8.BytecodeBudgetInterrupt:222, V8.HandleInterrupts:172, V8.StackGuard:170, v8.callFunction:98 |
| 10 | 95417.17 | **101.78** | 373 (101.771ms) | `collapse` () — 7.81ms | collapse @ (native):?:? <- setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:60:160904 <- setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:60:160904 | Events: v8.callFunction:122, V8.HandleInterrupts:100, V8.StackGuard:97, V8.BytecodeBudgetInterrupt:93 |
| 11 | 87522.71 | **101.2** | 382 (101.721ms) | `collapse` () — 7.92ms | collapse @ (native):?:? <- setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:60:160904 <- setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:60:160904 | Events: V8.StackGuard:127, V8.HandleInterrupts:127, v8.callFunction:122, V8.BytecodeBudgetInterrupt:102 |
| 12 | 131098.59 | **100.93** | 269 (100.917ms) | `collapse` () — 9.24ms | collapse @ (native):?:? <- setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:60:160904 <- setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:60:160904 | Events: V8.StackGuard:96, V8.HandleInterrupts:96, V8.BytecodeBudgetInterrupt:71, v8::Debugger::AsyncTaskScheduled:42 |
| 13 | 12705.1 | **100.58** | 352 (101.097ms) | `(garbage collector)` () — 10.11ms | (garbage collector) @ (native):?:? | Events: v8.callFunction:98, v8::Debugger::AsyncTaskScheduled:41, v8::Debugger::AsyncTaskRun:36, v8::Debugger::AsyncTaskCanceled:36 |
| 14 | 127875.94 | **100.29** | 170 (100.772ms) | `(garbage collector)` () — 28.19ms | (garbage collector) @ (native):?:? | Events: Major concurrent marking rescheduled:962, V8.GC_MC_INCREMENTAL:951, CppGC.MarkTransitiveClosureWithDeadline:338, CppGC.MarkTransitiveClosure:338 |
| 15 | 10704.83 | **99.6** | 350 (99.605ms) | `(garbage collector)` () — 12.12ms | (garbage collector) @ (native):?:? | Events: v8.callFunction:98, v8::Debugger::AsyncTaskScheduled:41, v8::Debugger::AsyncTaskRun:36, v8::Debugger::AsyncTaskCanceled:36 |

## 3. Validating / Refuting `403331.d4ee45f908.js` Attribution (Self-Time vs Total-Time)

| Bundle / Category | Global Self (ms) | Global Total (ms) | LT Touched (of 206) | Full Dur of Touched LTs (ms) | LT Self (ms) [Tasks w/ Self] | LT Total (ms) |
| --- | --- | --- | --- | --- | --- | --- |
| `[native/v8] (root)` | 0 | 280465.75 | 206 | 16020.95 | 0 [0] | 16058.76 |
| `[native/v8] (idle)` | 258501.21 | 258501.21 | 0 | 0 | 0 [0] | 0 |
| `startup-v2/optimized/assets/403331.d4ee45f908.js` | 4899.52 | 15386.42 | 205 | 15578.52 | 3474.38 [205] | 12743.01 |
| `startup-v2/optimized/assets/337882.4d01d363ce.js` | 2270.8 | 7990.78 | 204 | 15527.86 | 2116.01 [202] | 7449.43 |
| `startup-v2/optimized/assets/116124.92fc9930ca.js` | 142.83 | 6282.9 | 202 | 15044.31 | 120.53 [127] | 5920.7 |
| `startup-v2/optimized/assets/399565.e75d2fb35c.js` | 2944.18 | 4271.38 | 205 | 15578.52 | 2686.5 [205] | 3950.05 |
| `startup-v2/optimized/assets/257798.1601db847d.js` | 856.86 | 3911.71 | 203 | 15302.35 | 807.45 [203] | 3689.36 |
| `startup-v2/optimized/assets/878089.dc4a9c099c.js` | 1412.58 | 2919.1 | 204 | 15527.86 | 1252.56 [204] | 2499.38 |
| `[native/v8] (program)` | 2849.82 | 2849.82 | 206 | 16020.95 | 836.16 [206] | 836.16 |
| `startup-v2/optimized/assets/420899.bc201c8803.js` | 37.39 | 2387.05 | 202 | 15044.31 | 34 [54] | 2257.8 |
| `startup-v2/optimized/assets/955979.4c1f907d15.js` | 307.85 | 1779.72 | 204 | 15353.02 | 289.24 [198] | 1603.04 |
| `[native/v8] (garbage collector)` | 1661.03 | 1661.03 | 199 | 15027.7 | 941.1 [199] | 941.1 |
| `startup-v2/optimized/assets/async/204017.d556ac6a5e.js` | 10.19 | 1266.58 | 117 | 10040.46 | 9.64 [18] | 1264.91 |
| `startup-v2/optimized/assets/async/704615.27fbade29e.js` | 1.34 | 1257.57 | 110 | 9658.68 | 1.41 [4] | 1250.96 |
| `startup-v2/optimized/assets/async/789927.5c1f708ae2.js` | 3.85 | 1251.86 | 110 | 9658.68 | 3.19 [11] | 1251.19 |
| `startup-v2/optimized/assets/async/595833.c7cadb34bc.js` | 558.78 | 957.22 | 113 | 10192.89 | 288.72 [113] | 504.52 |
| `[native/v8] collapse` | 853.27 | 853.27 | 109 | 9595.16 | 853.27 [109] | 853.27 |
| `[native/v8] apply` | 5 | 405.73 | 203 | 15466.74 | 5 [9] | 373.29 |

### Top 30 Functions by Self-Time (Global, `24104:19704`)

| # | Function | Location (`url:line:col`, 0-based) | Self (ms) | Hits |
| --- | --- | --- | --- | --- |
| 1 | `(idle)` | (other) | 258501.21 | 462900 |
| 2 | `(program)` | (other) | 2849.82 | 58083 |
| 3 | `(garbage collector)` | (other) | 1661.03 | 1833 |
| 4 | `collapse` | (JS) | 853.27 | 2149 |
| 5 | `a` | `startup-v2/optimized/assets/399565.e75d2fb35c.js:46:146364` | 444.65 | 1996 |
| 6 | `(anonymous)` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:221586` | 413.52 | 721 |
| 7 | `dV` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:75095` | 411.28 | 811 |
| 8 | `d` | `startup-v2/optimized/assets/337882.4d01d363ce.js:30:290650` | 372.92 | 630 |
| 9 | `a` | `startup-v2/optimized/assets/982306.59d361d113.js:2:10253` | 368.19 | 624 |
| 10 | `(anonymous)` | (JS) | 349.81 | 606 |
| 11 | `(anonymous)` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:128033` | 334.3 | 628 |
| 12 | `gG` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:108745` | 220.41 | 380 |
| 13 | `af` | `startup-v2/optimized/assets/403331.d4ee45f908.js:4:10063` | 218 | 387 |
| 14 | `consume` | `startup-v2/optimized/assets/399565.e75d2fb35c.js:56:55901` | 209.51 | 384 |
| 15 | `(anonymous)` | `startup-v2/optimized/assets/403331.d4ee45f908.js:4:11929` | 198.02 | 334 |
| 16 | `aO` | `startup-v2/optimized/assets/337882.4d01d363ce.js:27:288337` | 196.53 | 336 |
| 17 | `f` | `startup-v2/optimized/assets/337882.4d01d363ce.js:32:171112` | 194.18 | 376 |
| 18 | `ai` | `startup-v2/optimized/assets/403331.d4ee45f908.js:4:10820` | 190.85 | 334 |
| 19 | `clearTimeout` | (JS) | 187.41 | 2200 |
| 20 | `m` | `startup-v2/optimized/assets/async/595833.c7cadb34bc.js:0:21727` | 186.77 | 319 |
| 21 | `requestAnimationFrame` | (JS) | 178 | 1011 |
| 22 | `s` | `startup-v2/optimized/assets/878089.dc4a9c099c.js:458:223773` | 168.81 | 332 |
| 23 | `u` | `startup-v2/optimized/assets/257798.1601db847d.js:85:47976` | 166.4 | 283 |
| 24 | `(anonymous)` | `startup-v2/optimized/assets/399565.e75d2fb35c.js:56:56864` | 160.4 | 293 |
| 25 | `m` | `startup-v2/optimized/assets/257798.1601db847d.js:95:15410` | 141.44 | 255 |
| 26 | `j` | `startup-v2/optimized/assets/257798.1601db847d.js:85:45500` | 139.31 | 235 |
| 27 | `i` | `startup-v2/optimized/assets/399565.e75d2fb35c.js:56:8844` | 139.21 | 287 |
| 28 | `bd` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:48674` | 136.22 | 356 |
| 29 | `b.constructs` | `startup-v2/optimized/assets/399565.e75d2fb35c.js:56:52103` | 129.87 | 292 |
| 30 | `(anonymous)` | `startup-v2/optimized/assets/403331.d4ee45f908.js:4:12654` | 127.82 | 230 |

### Top 30 Functions by Total-Time (Global, `24104:19704`)

| # | Function | Location (`url:line:col`, 0-based) | Total (ms) | Hits |
| --- | --- | --- | --- | --- |
| 1 | `(idle)` | (other) | 258501.21 | 462900 |
| 2 | `ij` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:147651` | 12365.2 | 23681 |
| 3 | `iW` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:169768` | 12299.77 | 23427 |
| 4 | `(anonymous)` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:169726` | 12297.5 | 23424 |
| 5 | `iY` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:170183` | 12297.39 | 23421 |
| 6 | `iv` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:152917` | 12155.09 | 23141 |
| 7 | `iw` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:153420` | 12152.97 | 23182 |
| 8 | `gW` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:117646` | 11966.04 | 22830 |
| 9 | `gG` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:108745` | 10354.7 | 19769 |
| 10 | `h1` | `startup-v2/optimized/assets/116124.92fc9930ca.js:0:190768` | 6129.85 | 12095 |
| 11 | `(anonymous)` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:31315` | 3620.27 | 7804 |
| 12 | `(anonymous)` | `startup-v2/optimized/assets/116124.92fc9930ca.js:0:205911` | 3619.76 | 7803 |
| 13 | `(anonymous)` | `startup-v2/optimized/assets/116124.92fc9930ca.js:0:205588` | 3442.2 | 7499 |
| 14 | `d` | `startup-v2/optimized/assets/337882.4d01d363ce.js:30:290650` | 3396.43 | 7426 |
| 15 | `(program)` | (other) | 2849.82 | 58083 |
| 16 | `(anonymous)` | `startup-v2/optimized/assets/337882.4d01d363ce.js:30:291502` | 2530.62 | 5931 |
| 17 | `b` | `startup-v2/optimized/assets/257798.1601db847d.js:95:16877` | 2530.32 | 5917 |
| 18 | `m` | `startup-v2/optimized/assets/257798.1601db847d.js:95:15410` | 2403.21 | 5672 |
| 19 | `at` | `startup-v2/optimized/assets/399565.e75d2fb35c.js:56:46053` | 2360.11 | 5644 |
| 20 | `b_` | `startup-v2/optimized/assets/116124.92fc9930ca.js:0:201981` | 2301.47 | 3901 |
| 21 | `u` | `startup-v2/optimized/assets/420899.bc201c8803.js:0:2062` | 2299.85 | 3898 |
| 22 | `a$` | `startup-v2/optimized/assets/337882.4d01d363ce.js:28:18741` | 2285.19 | 3872 |
| 23 | `aO` | `startup-v2/optimized/assets/337882.4d01d363ce.js:27:288337` | 2259.37 | 3829 |
| 24 | `(garbage collector)` | (other) | 1661.03 | 1833 |
| 25 | `hz` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:142541` | 1534.16 | 5309 |
| 26 | `hy` | `startup-v2/optimized/assets/403331.d4ee45f908.js:2:142448` | 1533.66 | 5308 |
| 27 | `write` | `startup-v2/optimized/assets/399565.e75d2fb35c.js:56:56830` | 1508.2 | 3332 |
| 28 | `(anonymous)` | `startup-v2/optimized/assets/399565.e75d2fb35c.js:56:56864` | 1445.68 | 3187 |
| 29 | `e` | `startup-v2/optimized/assets/955979.4c1f907d15.js:5:203691` | 1371.31 | 2584 |
| 30 | `applyMessage` | `startup-v2/optimized/assets/337882.4d01d363ce.js:16:19831` | 1365.26 | 2368 |

## 4. Public Asset Code Inspection (Unauthenticated GET, ±300 chars)

### `startup-v2/optimized/assets/403331.d4ee45f908.js` — HTTP `200` (`363530` bytes, `application/javascript`)
- `(anonymous)` at `2:221586` (Self: `413.52 ms`, Total: `413.52 ms`):
  ```js
  ;else if(1<f){for(var g=Array(f),h=0;h<f;h++)g[h]=arguments[h+2];d.children=g}return A(a.type,e,d)},b.createContext=function(a){return(a={$$typeof:i,_currentValue:a,_currentValue2:a,_threadCount:0,Provider:null,Consumer:null}).Provider=a,a.Consumer={$$typeof:h,_context:a},a},b.createElement=function(a,b,c){var d,e={},f=null;if(null!=b)for(d in void 0!==b.key&&(f=""+b.key),b)z.call(b,d)&&"key"!==d&&"__self"!==d&&"__source"!==d&&(e[d]=b[d]);var g=arguments.length-2;if(1===g)e.children=c;else if(1<g){for(var h=Array(g),i=0;i<g;i++)h[i]=arguments[i+2];e.children=h}if(a&&a.defaultProps)for(d in g=a
  ```
- `dV` at `2:75095` (Self: `411.28 ms`, Total: `411.28 ms`):
  ```js
  .next}}else if(18===e.tag){if(null===(g=e.return))throw Error(h(341));g.lanes|=c,null!==(f=g.alternate)&&(f.lanes|=c),dT(g,c,a),g=null}else g=e.child;if(null!==g)g.return=e;else for(g=e;null!==g;){if(g===a){g=null;break}if(null!==(e=g.sibling)){e.return=g.return,g=e;break}g=g.return}e=g}}function dV(a,b,c,d){a=null;for(var e=b,f=!1;null!==e;){if(!f){if(0!=(524288&e.flags))f=!0;else if(0!=(262144&e.flags))break}if(10===e.tag){var g=e.alternate;if(null===g)throw Error(h(387));if(null!==(g=g.memoizedProps)){var i=e.type;cA(e.pendingProps.value,g.value)||(null!==a?a.push(i):a=[i])}}else if(e===S.c
  ```
- `(anonymous)` at `2:128033` (Self: `334.3 ms`, Total: `548.23 ms`):
  ```js
  nt=null}function g8(a){var b=a.type,c=a.memoizedProps,d=a.stateNode;try{switch(b){case"button":case"input":case"select":case"textarea":c.autoFocus&&d.focus();break;case"img":c.src?d.src=c.src:c.srcSet&&(d.srcset=c.srcSet)}}catch(b){iJ(a,a.return,b)}}function g9(a,b,c){try{var d=a.stateNode;(function(a,b,c,d){switch(b){case"div":case"span":case"svg":case"path":case"a":case"g":case"p":case"li":break;case"input":var e=null,f=null,g=null,i=null,j=null,k=null,l=null;for(o in c){var m=c[o];if(c.hasOwnProperty(o)&&null!=m)switch(o){case"checked":case"value":break;case"defaultValue":j=m;default:d.hasO
  ```
- `gG` at `2:108745` (Self: `220.41 ms`, Total: `10354.7 ms`):
  ```js
  ){return ev(b,a.child,null,c),a=gD(b,b.pendingProps),a.flags|=2,eU(b),b.memoizedState=null,a}function gF(a,b){var c=b.ref;if(null===c)null!==a&&null!==a.ref&&(b.flags|=4194816);else{if("function"!=typeof c&&"object"!=typeof c)throw Error(h(284));(null===a||a.ref!==c)&&(b.flags|=4194816)}}function gG(a,b,c,d,e){return(dX(b),c=e8(a,b,c,d,void 0,e),d=fc(),null===a||gv)?(dD&&d&&dy(b),b.flags|=1,gw(a,b,c,e),b.child):(fd(a,b,e),gU(a,b,e))}function gH(a,b,c,d,e,f){return(dX(b),b.updateQueue=null,c=fa(b,d,c,e),e9(a),d=fc(),null===a||gv)?(dD&&d&&dy(b),b.flags|=1,gw(a,b,c,f),b.child):(fd(a,b,f),gU(a,b,f
  ```
- `af` at `4:10063` (Self: `218 ms`, Total: `230.4 ms`):
  ```js
  0])),e=a._zod.parse;a._zod.parse=(c,f)=>{let g=b(c.value);if(g>d&&!f?.skipChecks&&f?.direction!=="backward"){for(let[b,d]of h.W(a._zod.def.checks))if(g>b&&d._zod.def.when(c)){let b=c.issues.length;return d._zod.check(c),c.issues[b].continue=!1,h.f(c.issues,b,a),c}}return e(c,f)}}(a,ac)});function af(a,b,c,d,e,f){let g=c in d,i="optional"===f;if(g||!i||"optional"!==e){if(a.issues.length){if(void 0!==e&&i&&!g)return;b.issues.push(...h.P(c,a.issues))}if(!g&&void 0===e){a.issues.length||b.issues.push({code:"invalid_type",expected:"nonoptional",input:void 0,path:[c]});return}void 0===a.value?(g||"d
  ```
- `(anonymous)` at `4:11929` (Self: `198.02 ms`, Total: `802.72 ms`):
  ```js
  ));h.n(a,"propValues",a=>{let b=a.def.shape,c={};for(let a in b){let d=b[a]._zod;if(d.values){for(let b of(Object.prototype.hasOwnProperty.call(c,a)||h.e(c,a,new Set),d.values))c[a].add(b);void 0!==d.optin&&c[a].add(void 0)}}return c});let i=h.z,k=b.catchall,l=e.f.memoizer;l?.attach(a),a._zod.parse=(b,d)=>{c??(c=g.value);let e=b.value;if(!i(e))return b.issues.push({expected:"object",code:"invalid_type",input:e,inst:a}),b;b.value=l?l.alloc(a,b,{},d):{};let f=[],j=c.shape,m=d?.abortEarly,n=b.issues.length;for(let a of c.allKeys){if(m&&b.issues.length!==n){if(h.c(b,n))break;n=b.issues.length}if("
  ```
- `ij` at `2:147651` (Self: `0 ms`, Total: `12365.2 ms`):
  ```js
  160&(au<<=1))&&(au=262144),hY=a}else hY=0x20000000;return null!==(a=eO.current)&&(a.flags|=32),hY}function ii(a,b,c){(a===hL&&(2===hO||9===hO)||null!==a.cancelPendingCommit)&&(ip(a,0),il(a,hN,hY,!1)),aB(a,c),(0==(2&hK)||a!==hL)&&(a===hL&&(0==(2&hK)&&(hW|=c),4===hU&&il(a,hN,hY,!1)),iV(a))}function ij(a,b,c){if(0!=(6&hK))throw Error(h(327));for(var d=!c&&0==(127&b)&&0==(b&a.expiredLanes)||ay(a,b),e=d?function(a,b){var c=hK;hK|=2;var d=is(),e=it();hL!==a||hN!==b?(h4=null,h3=ae()+500,ip(a,b)):hR=ay(a,b);b:for(;;)try{if(0!==hO&&null!==hM){b=hM;var f=hP;c:switch(hO){case 1:hO=0,hP=null,iy(a,b,f,1);b
  ```
- `iW` at `2:169768` (Self: `0.21 ms`, Total: `12299.77 ms`):
  ```js
  a.stateNode;break;case 22:d=a.stateNode._retryCache;break;default:throw Error(h(314))}null!==d&&d.delete(b),iM(a,c)}var iP=null,iQ=null,iR=!1,iS=!1,iT=!1,iU=0;function iV(a){a!==iQ&&null===a.next&&(null===iQ?iP=iQ=a:iQ=iQ.next=a),iS=!0,iR||(iR=!0,jA(function(){0!=(6&hK)?aa(ag,iX):iY()}))}function iW(a,b){if(!iT&&iS){iT=!0;do for(var c=!1,d=iP;null!==d;){if(!b)if(0!==a){var e=d.pendingLanes;if(0===e)var f=0;else{var g=d.suspendedLanes,h=d.pingedLanes;f=0xc000095&(f=(1<<31-aq(42|a)+1)-1&(e&~(g&~h)))?0xc000095&f|1:f?2|f:0}0!==f&&(c=!0,i_(d,f))}else f=hN,0==(3&(f=ax(d,d===hL?f:0,null!==d.cancelPen
  ```
- `(anonymous)` at `2:169726` (Self: `0.1 ms`, Total: `12297.5 ms`):
  ```js
  null!==e&&(c=e.retryLane);break;case 19:d=a.stateNode;break;case 22:d=a.stateNode._retryCache;break;default:throw Error(h(314))}null!==d&&d.delete(b),iM(a,c)}var iP=null,iQ=null,iR=!1,iS=!1,iT=!1,iU=0;function iV(a){a!==iQ&&null===a.next&&(null===iQ?iP=iQ=a:iQ=iQ.next=a),iS=!0,iR||(iR=!0,jA(function(){0!=(6&hK)?aa(ag,iX):iY()}))}function iW(a,b){if(!iT&&iS){iT=!0;do for(var c=!1,d=iP;null!==d;){if(!b)if(0!==a){var e=d.pendingLanes;if(0===e)var f=0;else{var g=d.suspendedLanes,h=d.pingedLanes;f=0xc000095&(f=(1<<31-aq(42|a)+1)-1&(e&~(g&~h)))?0xc000095&f|1:f?2|f:0}0!==f&&(c=!0,i_(d,f))}else f=hN,0
  ```
- `iY` at `2:170183` (Self: `0 ms`, Total: `12297.39 ms`):
  ```js
  var g=d.suspendedLanes,h=d.pingedLanes;f=0xc000095&(f=(1<<31-aq(42|a)+1)-1&(e&~(g&~h)))?0xc000095&f|1:f?2|f:0}0!==f&&(c=!0,i_(d,f))}else f=hN,0==(3&(f=ax(d,d===hL?f:0,null!==d.cancelPendingCommit||-1!==d.timeoutHandle)))||ay(d,f)||(c=!0,i_(d,f));d=d.next}while(c)iT=!1}}function iX(){iY()}function iY(){iS=iR=!1;var a,b=0;0===iU||((a=window.event)&&"popstate"===a.type?a===jw||(jw=a,0):(jw=null,1))||(b=iU);for(var c=ae(),d=null,e=iP;null!==e;){var f=e.next,g=iZ(e,c);0===g?(e.next=null,null===d?iP=f:d.next=f,null===f&&(iQ=d)):(d=e,(0!==b||0!=(3&g))&&(iS=!0)),e=f}0!==h6&&5!==h6||iW(b,!1),0!==iU&&(i
  ```

### `startup-v2/optimized/assets/399565.e75d2fb35c.js` — HTTP `200` (`2237094` bytes, `application/javascript`)
- `a` at `46:146364` (Self: `444.65 ms`, Total: `444.65 ms`):
  ```js
  n e(a,b){return"function"==typeof a?a(b):a&&"object"==typeof a&&d in a?a[d](b):a instanceof Date?new a.constructor(b):new Date(b)}}),cLj0:(function(a,b,c){var d=c("Fmyb");c.d(b,{},{a:function(a,b){return(0,d.a)(b||a,a)}})}),cxUs:(function(a,b,c){let d=document.createElement("i");c.d(b,{},{a:function(a){let b="&"+a+";";d.innerHTML=b;let c=d.textContent;return(59!==c.charCodeAt(c.length-1)||"semi"===a)&&c!==b&&c}})}),EAw4:(function(a,b,c){c.d(b,{},{a:function(){},b:function(){}})}),bQNR:(function(a,b,c){var d=c("Xpmd");class e extends d.a{tokenize(a){return a.slice()}join(a){return a}removeEmpty
  ```
- `consume` at `56:55901` (Self: `209.51 ms`, Total: `212.32 ms`):
  ```js
  ument:c(n),flow:c(s),lazy:{},string:c(u),text:c(v)};return b;function c(a){return function(c){return function(a,b,c){let d={_bufferIndex:-1,_index:0,line:c&&c.line||1,column:c&&c.column||1,offset:c&&c.offset||0},e={},g=[],h=[],i=[],j={attempt:q(function(a,b){r(a,b.from)}),check:q(p),consume:function(a){(0,l.h)(a)?(d.line++,d.column=1,d.offset+=-3===a?2:1,s()):-1!==a&&(d.column++,d.offset++),d._bufferIndex<0?d._index++:(d._bufferIndex++,d._bufferIndex===h[d._index].length&&(d._bufferIndex=-1,d._index++)),k.previous=a},enter:function(a,b){let c=b||{};return c.type=a,c.start=o(),k.events.push(["e
  ```
- `(anonymous)` at `56:56864` (Self: `160.4 ms`, Total: `1445.68 ms`):
  ```js
  =typeof g)f=g;else switch(g){case -5:f="\r";break;case -4:f="\n";break;case -3:f="\r\n";break;case -2:f=b?" ":"	";break;case -1:if(!b&&c)continue;f=" ";break;default:f=String.fromCharCode(g)}c=-2===g,e.push(f)}return e.join("")}(n(a),b)},sliceStream:n,write:function(a){return(h=(0,f.a)(h,a),function(){let a;for(;d._index<h.length;){let c=h[d._index];if("string"==typeof c)for(a=d._index,d._bufferIndex<0&&(d._bufferIndex=0);d._index===a&&d._bufferIndex<c.length;){var b;b=c.charCodeAt(d._bufferIndex),m=m(b)}else m=m(c)}}(),null!==h[h.length-1])?[]:(r(b,0),k.events=(0,X.a)(g,k.events,k),k.events)}
  ```
- `i` at `56:8844` (Self: `139.21 ms`, Total: `1066.08 ms`):
  ```js
  h))if(a<this.left.length){let b=this.left.splice(a,1/0);h(this.right,b.reverse())}else{let b=this.right.splice(this.left.length+this.right.length-a,1/0);h(this.left,b.reverse())}}}function h(a,b){let c=0;if(b.length<1e4)a.push(...b);else for(;c<b.length;)a.push(...b.slice(c,c+1e4)),c+=1e4}function i(a){let b,c,d,e,h,i,j,k={},l=-1,m=new g(a);for(;++l<m.length;){for(;l in k;)l=k[l];if(b=m.get(l),l&&"chunkFlow"===b[1].type&&"listItemPrefix"===m.get(l-1)[1].type&&((d=0)<(i=b[1]._tokenizer.events).length&&"lineEndingBlank"===i[d][1].type&&(d+=2),d<i.length&&"content"===i[d][1].type))for(;++d<i.leng
  ```
- `b.constructs` at `56:52103` (Self: `129.87 ms`, Total: `430.73 ms`):
  ```js
  (b,e):function(a,b){let c;for(c in b)if(as.call(b,c))switch(c){case"canContainEols":{let d=b[c];d&&a[c].push(...d);break}case"transforms":{let d=b[c];d&&a[c].push(...d);break}case"enter":case"exit":{let d=b[c];d&&Object.assign(a[c],d)}}}(b,e)}}(b,(a||{}).mdastExtensions||[]);let c={};return function(a){let d={type:"root",children:[]},e={stack:[d],tokenStack:[],config:b,enter:g,exit:i,buffer:f,resume:j,data:c},h=[],k=-1;for(;++k<a.length;)("listOrdered"===a[k][1].type||"listUnordered"===a[k][1].type)&&("enter"===a[k][0]?h.push(k):k=function(a,b,c){let d,e,f,g,h=b-1,i=-1,j=!1;for(;++h<=c;){let b
  ```
- `(anonymous)` at `56:9308` (Self: `109.83 ms`, Total: `863.54 ms`):
  ```js
  ((d=0)<(i=b[1]._tokenizer.events).length&&"lineEndingBlank"===i[d][1].type&&(d+=2),d<i.length&&"content"===i[d][1].type))for(;++d<i.length&&"content"!==i[d][1].type;)"chunkText"===i[d][1].type&&(i[d][1]._isInFirstContentOfListItem=!0,d++);if("enter"===b[0])b[1].contentType&&(Object.assign(k,function(a,b){let c,d,e=a.get(b)[1],f=a.get(b)[2],g=b-1,h=[],i=e._tokenizer;!i&&(i=f.parser[e.contentType](e.start),e._contentTypeTextTrailing&&(i._contentTypeTextTrailing=!0));let j=i.events,k=[],l={},m=-1,n=e,o=0,p=0,q=[0];for(;n;){for(;a.get(++g)[1]!==n;);h.push(g),!n._tokenizer&&(c=f.sliceStream(n),n.ne
  ```
- `at` at `56:46053` (Self: `61.79 ms`, Total: `2360.11 ms`):
  ```js
  lineEnding"),g):(a.enter("codeTextData"),h(i))}function h(b){return null===b||32===b||96===b||(0,l.h)(b)?(a.exit("codeTextData"),g(b)):(a.consume(b),h)}}}},al={null:[ac,t]},am={null:[42,95]},an={null:[]},ao=/[\0\t\n\r]/g;var ap=c("VDyo"),aq=c("zHDs"),ar=c("huIc");let as={}.hasOwnProperty;function at(a,b,c){let g,h,k,o;return b&&"object"==typeof b&&(c=b,b=void 0),(function(a){let b={transforms:[],canContainEols:["emphasis","fragment","heading","paragraph","strong"],enter:{autolink:d(s),autolinkProtocol:k,autolinkEmail:k,atxHeading:d(p),blockQuote:d(function(){return{type:"blockquote",children:[
  ```
- `write` at `56:56830` (Self: `32.65 ms`, Total: `1508.2 ms`):
  ```js
  length;){let f,g=a[d];if("string"==typeof g)f=g;else switch(g){case -5:f="\r";break;case -4:f="\n";break;case -3:f="\r\n";break;case -2:f=b?" ":"	";break;case -1:if(!b&&c)continue;f=" ";break;default:f=String.fromCharCode(g)}c=-2===g,e.push(f)}return e.join("")}(n(a),b)},sliceStream:n,write:function(a){return(h=(0,f.a)(h,a),function(){let a;for(;d._index<h.length;){let c=h[d._index];if("string"==typeof c)for(a=d._index,d._bufferIndex<0&&(d._bufferIndex=0);d._index===a&&d._bufferIndex<c.length;){var b;b=c.charCodeAt(d._bufferIndex),m=m(b)}else m=m(c)}}(),null!==h[h.length-1])?[]:(r(b,0),k.event
  ```
- `setSelection` at `60:160904` (Self: `6.23 ms`, Total: `859.77 ms`):
  ```js
  tentDOM||!this.children.length)return!1;let b=this.children[a<0?0:this.children.length-1];return 0==b.size||b.emptyChildAt(a)}domAfterPos(a){let{node:b,offset:c}=this.domFromPos(a,0);if(1!=b.nodeType||c==b.childNodes.length)throw RangeError("No node after pos "+a);return b.childNodes[c]}setSelection(a,b,c,d=!1){let e=Math.min(a,b),f=Math.max(a,b);for(let g=0,h=0;g<this.children.length;g++){let i=this.children[g],j=h+i.size;if(e>h&&f<j)return i.setSelection(a-h-i.border,b-h-i.border,c,d);h=j}let h=this.domFromPos(a,a?-1:1),i=b==a?h:this.domFromPos(b,b?-1:1),j=c.root.getSelection(),k=c.domSelect
  ```

### `startup-v2/optimized/assets/337882.4d01d363ce.js` — HTTP `200` (`1775035` bytes, `application/javascript`)
- `d` at `30:290650` (Self: `372.92 ms`, Total: `3396.43 ms`):
  ```js
  LibraryFileId??a.mountedLibraryFileId,sourceMimeType:b.sourceMimeType??a.sourceMimeType,materializedMimeType:b.materializedMimeType??a.materializedMimeType,sourceUrl:b.sourceUrl??a.sourceUrl,sandboxPath:b.sandboxPath??a.sandboxPath,sizeBytes:b.sizeBytes??a.sizeBytes}}c.d(b,{},{a:J,b:P,c:L,d:function(a){let b,c=new I,d=new I,f=new I,n=new Map,o=new Set,q=new Map,u=new Set,w=new Map,x=[],y=function(a){let b=new Set;for(let c of a){let a=F.safeParse(c.metadata);if(a.success)for(let c of a.data.selected_mcp_sources??[]){let a=E.safeParse(c);a.success&&"MCP"===a.data.connector_type&&("ONLY_ME"===a.
  ```
- `aO` at `27:288337` (Self: `196.53 ms`, Total: `2259.37 ms`):
  ```js
  ===!0||a.metadata?.is_visually_hidden_reasoning_group===!0}let aB="ChatGPTAgentToolRateLimitException";var aC=c("fNPc"),aD=c("iHlI"),aE=c("jBAD"),aF=c("i4Do"),aG=c("f359"),aH=c("RFDM"),aI=c("kQtt"),aJ=c("XUkx"),aK=c("hFUr"),aL=c("H2t6"),aM=c("mKTJ");c("mlq7"),c("Prcn");let aN=new WeakMap;function aO(a){let b,c,d,e,{voiceImageSessionId:i,voiceImageGenerationSpawnIds:q,enableVoiceImageLoadingFix:t,activeTurnOnly:u=!1,hasPendingImageAd:w=!1,clinicalSearchEnabled:A=!1,clinicalCitationsEnabled:B=!1,enableCloudBrowserActivity:C=!1,enableImageGenerationLoadingState:G=!1,isStreaming:H=!1,isWorkConvers
  ```
- `f` at `32:171112` (Self: `194.18 ms`, Total: `194.18 ms`):
  ```js
  b;for(;null!=d&&!c.has(d);)yield d,c.add(d),d=a[d]?.parent??null}c.d(b,{},{a:h,b:function(a,b){let c=b,d=new Set;for(;!d.has(c);){d.add(c);let b=a[c]?.children?.[0];if(null==b||null==a[b])break;c=b}return c},c:f,d:g,e:function(a,b,c){for(let d of h(a,b))if(null!=c[d])return d;return null},f:function(a,b,c){let i,{fallbackParentId:j}=c,k=(0,d.g)(b),l=a[k],m=null==l?Object.values(a).filter(a=>a.parent===k).map(a=>a.id):l.children??[],n=null==l&&0===m.length,o=l?.parent??null,p=(0,e.f)(b),q=null==o?null:a[o];i=null!=q&&g(q,b)?o:null!=l?null!=p&&(null==o||null!=a[p])?p:o:"developer"===b.author.rol
  ```
- `t` at `32:119516` (Self: `91.64 ms`, Total: `155.25 ms`):
  ```js
  ),n=c("gKmr"),o=c("hx97"),p=c("G6O3");let q=h.F({rich_reasoning_titles:h.g(h.L()).nullish(),reasoning_titles:h.g(h.L()).nullish(),tool_icons:h.g(h.L()).nullish()}),r=h.F({title:h.L(),href:h.L()}),s=h.F({items:h.g(m.a).min(1),current_status:h.P().optional(),widgetResults:h.P().optional()});function t(a,b,c){var d,h;let{isStreaming:k,clinicalSearchEnabled:l,clinicalCitationsEnabled:m,intermediateWorkImageMessageIds:n,preserveStreamingOrder:p=!1,useChatSteering:q=!1}=b,r=b=>{if(null==n)return null;let d=b.flatMap(a=>"generated-image"!==a.type||c.has(a.id)?[]:[a.id]);return 0===d.length?null:t(a,{
  ```
- `k` at `32:131505` (Self: `84.8 ms`, Total: `87.94 ms`):
  ```js
  rguments.length>1&&void 0!==arguments[1]&&arguments[1],c=arguments.length>2?arguments[2]:void 0,d=A(a,b);return null==d?null:(d.browserProvider=c,{activeReasoning:d,item:{completed:!1,content:"",presentation:"thought",type:"reasoning"},role:"assistant",sourceMessage:a,turnId:(0,o.g)(a)})},k:function(a,b){let{isTurnActive:c,isLatestMessage:d,preserveStreamingOrder:h=!1}=b,i=a.content,k=(0,f.u)(a.metadata),l=(0,g.a)(k?.reasoning_recap_disclosure)??void 0;if(k?.bidi_voice_fem_message===!0)return null;if((0,j.a)(a))return{item:{type:"reasoning",presentation:"thought",content:"",completed:"in_progr
  ```
- `l` at `32:116880` (Self: `83.75 ms`, Total: `83.75 ms`):
  ```js
  wupTask","interruptAgent","listAgents"]),type:f.z("collabAgentToolCall").optional()}),j=f.F({agentPath:f.L(),agentThreadId:f.L(),id:f.L(),kind:f.p(["started","interacted","completed","interrupted"]),type:f.z("subAgentActivity").optional()});function k(a){return"waiting"===a||"working"===a}function l(a){if(!m(a))return[];let b=(0,d.u)(a.metadata),c=i.safeParse(b?.codex_collab_agent_tool_call).data,e=j.safeParse(b?.codex_sub_agent_activity).data,f=[];return null!=c&&f.push({type:"multi-agent-action",id:c.id,action:c.tool,status:c.status,senderThreadId:c.senderThreadId,receiverThreads:c.receiverT
  ```
- `(anonymous)` at `30:291502` (Self: `4.42 ms`, Total: `2530.62 ms`):
  ```js
  :null;if("user"===b.author.role||e?.length===0){let e="user"===b.author.role?c:d;for(let c of(0,h.e)(b.metadata))e.upsert(S({...c,messageId:a,mimeType:c.mountedLibraryMimeType??c.mimeType,sourceMimeType:c.mountedLibraryMimeType,materializedMimeType:c.mimeType}))}null!=e&&(x.push((0,g.e)(b)),function(a,b,c,d){let e=(0,g.g)(b);for(let f of 0===c.length?(0,l.b)(b,d):(0,k.a)(b,c,d)){if(!(0,i.a)(f))continue;let b=A.safeParse(f);if(!b.success)continue;let c=K(b.data,e,b.data.sandbox_path);c.downloadTarget=(0,r.c)(b.data,{messageId:e}),a.upsert(c)}}(d,b,e,w));let z=function(a){let b=(0,g.u)(a.metadat
  ```
- `a$` at `28:18741` (Self: `22.13 ms`, Total: `2285.19 ms`):
  ```js
  ool"}var aY=c("riVa");function aZ(){for(var a=arguments.length,b=Array(a),c=0;c<a;c++)b[c]=arguments[c];let[d,e]=b;return function(a){let b=arguments.length>1&&void 0!==arguments[1]?arguments[1]:{};return aO(a,b).renderedTurns}(d,{...e,reportToolDiagnostic:e?.reportToolDiagnostic??aY.a})}function a$(){for(var a=arguments.length,b=Array(a),c=0;c<a;c++)b[c]=arguments[c];let[d,e,f]=b;return aO(d,{...e,reportToolDiagnostic:e?.reportToolDiagnostic??aY.a},f)}}),sfmI:(function(a,b,c){function d(a,b,c){return null!=a&&!a.is_temporary_chat&&e("owner"in a?a.owner?.user_id:null,b,c)}function e(a,b,c){let
  ```

### `startup-v2/optimized/assets/878089.dc4a9c099c.js` — HTTP `200` (`1712604` bytes, `application/javascript`)
- `s` at `458:223773` (Self: `168.81 ms`, Total: `1139.27 ms`):
  ```js
  t(g)===h.n&&(j.push(g),k.push(h)),m.add(g),n.pop(),o.pop();continue}for(let d of(l.add(g),i(g,h,c)))l.has(d)||(n.push(d),o.push(f(a,b,d)))}for(let c=j.length-1;c>=0;--c){let f=j[c],i=k[c],l=!1;for(let a of i.d.keys())if(a!==f&&e.has(a)){l=!0;break}l&&(d.set(f,i.n),g(a,b,f),h(a,b,f)),d.delete(f)}},s=(a,b,c)=>{var i,j;let k,l,m=a[1],n=a[2],o=a[3],p=a[6],q=a[7],r=a[11],s=a[12],t=a[13],u=a[14],v=a[16],w=a[17],x=a[20],y=a[26],z=a[28],A=r(a,b,c),B=z[0];if(e(A)){if(m.has(c)&&n.get(c)!==A.n||A.m===B)return A.m=B,A;let d=!1;for(let[c,e]of A.d)if(u(a,b,c).n!==e){d=!0;break}if(!d)return A.m=B,A}let C=!0,
  ```
- `ak` at `4:33391` (Self: `61.89 ms`, Total: `612.06 ms`):
  ```js
  {entry:d,key:c});return b}(d);if(null==b)return;d.delete(b.key),a.autoDisposeScheduler.cancel(b.entry),(0,B.g)(b.entry.node),a.autoDisposeScheduler.schedule(b.entry,0,()=>{(0,C.b)(b.entry.node)})}0===d.size&&a.retainedScopeEntries.delete(b)}}var ag=c("ns1t");let ah=()=>{},ai=()=>ah,aj=[];function ak(a,b){var c,d;let e=(0,C.a)(a,b),f=(c=e,(0,C.v)(c)&&"function"==typeof c.get&&"function"==typeof c.subscribe),g=!f&&"object"==typeof(d=e)&&null!=d&&"cache"in d&&("cached"===d.cache||"signal"===d.cache)&&"scope"in d&&"resolve"in d&&"function"==typeof d.resolve,h=W(g?e.scope:void 0);if(f){let a=(0,Q.u
  ```
- `(anonymous)` at `4:45228` (Self: `61.36 ms`, Total: `134.3 ms`):
  ```js
  d:b,read(b,c,d,e,g,i){let j=a[h.d](b,c,d);return null!=j.disposal&&null!=e&&e(j.disposal.atom),(0,f.z)(b,c,j.value,e,g,i)}})},b:function(a,b,c){let i=(0,d.c)(c?.autoDispose),j={[h.b](b,d,e){let h=b.token===a?b:(0,f.C)(b,d,a);return(0,g.e)(h,j,(0,f.r)(e,c))},resolve:(a,b,c)=>j[h.d](a,b,c).value,[h.d](h,k,l,m){let n=arguments.length>=4?m:(0,f.r)(l,c),o=h.token===a?h:(0,f.C)(h,k,a),p=o.familyBindings.get(j);null==p&&(p=new Map,o.familyBindings.set(j,p));let q=p.get(n);if(null!=q)return(0,e.e)(o,q.debugFamilyMember),q;let r=(0,f.c)(k,a);r.set(a.id,o);let s={},t=p,u=1/0===i?void 0:(0,d.b)(o,i,()=>{
  ```
- `ao` at `4:35919` (Self: `59.95 ms`, Total: `460.84 ms`):
  ```js
  =>(null!=b.disposal&&a.store.get(b.disposal.atom)&&(b=c[F.d](a,e,d)),b)}let a={disposal:void 0,value:c};return()=>a},[e,c,d]),g=(0,Q.useCallback)(a=>{let b=f().disposal?.retain()??(()=>{});return a(),b},[f]),(0,Q.useLayoutEffect)(()=>g(()=>{}),[g]),(0,Q.useSyncExternalStore)(g,f,f).value}function ao(a,b,c){let d="object"==typeof a&&null!=a&&F.b in a?a:void 0,e=W(d?.scope),f=d?.[F.d]((0,C.B)(e,d.scope),e,b),g=f?.cacheKey,h=f?.disposal==null?f?.value:void 0,i=c?.enabled,j=(0,Q.useMemo)(()=>{if("object"!=typeof a||null==a||!(F.b in a))return a;if(null!=h)return h;let c=(0,C.B)(e,a.scope),d=(0,C.d
  ```
- `w` at `458:226082` (Self: `56.9 ms`, Total: `78.97 ms`):
  ```js
  6],h=a[11],i=a[15],j=a[18],k=a[19],l=h(a,b,c),m=e.get(c);if(m&&l.d.size>0){for(let[e,k]of l.d)if(!m.d.has(e)){let l=h(a,b,e);j(a,b,e).t.add(c),m.d.add(e),k!==l.n&&(f.add(e),i(a,b,e),null==(d=g.c)||d.call(g,e))}for(let d of m.d)if(!l.d.has(d)){m.d.delete(d);let e=k(a,b,d);null==e||e.t.delete(c)}}},w=(a,b,c)=>{var e;let f=a[1],g=a[4],h=a[5],i=a[6],j=a[10],k=a[11],l=a[12],m=a[13],n=a[14],o=a[16],p=a[18],q=k(a,b,c),r=f.get(c);if(!r){for(let d of(n(a,b,c),q.d.keys()))p(a,b,d).t.add(c);r={l:new Set,d:new Set(q.d.keys()),t:new Set},f.set(c,r),d(c)&&c.onMount&&g.add(()=>{if(f.get(c)!==r)return;let d=!
  ```
- `(anonymous)` at `4:33803` (Self: `54.92 ms`, Total: `79.15 ms`):
  ```js
  !f&&"object"==typeof(d=e)&&null!=d&&"cache"in d&&("cached"===d.cache||"signal"===d.cache)&&"scope"in d&&"resolve"in d&&"function"==typeof d.resolve,h=W(g?e.scope:void 0);if(f){let a=(0,Q.use)(ag.b);return al((0,Q.useMemo)(()=>{let b=am(a=>e.subscribe(a),a);return{...l.a.createSubscriberStore(e.atom,()=>e.store.get(e.atom),b.subscribe),prepare:b.prepare,trackLifetime:b.trackLifetime}},[e,void 0,a]),()=>(0,m.b)(e.store,e.atom))}if(!g){let a=(0,Q.useMemo)(()=>()=>e,[e,void 0,void 0]),b=(0,Q.useSyncExternalStore)(ai,a,a);return(0,Q.useInsertionEffect)(ah,[void 0]),(0,Q.useLayoutEffect)(ah,[ah,void
  ```
- `g` at `4:72403` (Self: `0.54 ms`, Total: `1363.52 ms`):
  ```js
  (0,e.c)(a,h)||h()}},h=()=>{0!==d.count&&b&&(b=!1,(0,f.c)(g))};i=d,c.set(g,i)}i.count+=1;let j=()=>{i.count-=1,0===i.count&&c.delete(g)};try{h=b(d,i.notify)}catch(a){throw j(),a}let k=!0;return()=>{k&&(k=!1,j(),h())}},a}}),PKjX:(function(a,b,c){var d=c("S20o"),e=c("AvFJ");let f=new WeakMap;function g(a,b){let c,g=a.node.store;if(f.has(g))throw Error("Cannot start a nested Maitai signal transaction");let i=new Set,j=new Map,k=[],l=new Set,m=(0,d.a)(null,(c,d)=>{let m={callbacks:i,get:a=>c(a),isReplaying:!1,record:(a,b)=>{let d=j.get(a);if(null!=d)return void d.refresh();let e=c(a),f={hasChanged:
  ```
- `set` at `458:227622` (Self: `0.34 ms`, Total: `1343.38 ms`):
  ```js
  .add(d),f(a,b),e(a,b),()=>{i.delete(d),h(a,b,c),f(a,b),e(a,b)}},C=(a,b,c,d)=>{let e=a[25],f=e.get(c);if(!f){f=new Set,e.set(c,f);let a=()=>e.delete(c);c.then(a,a)}f.add(d)},D=(a,b,c)=>{let d=a[25].get(c);null==d||d.forEach(a=>a())},E=new WeakMap;c.d(b,{},{a:function(...a){let b={get:a=>g(f,b,a),set:(a,...c)=>h(f,b,a,...c),sub:(a,c)=>i(f,b,a,c)},c=0===a.length,d=c?new q:new WeakMap,e=c?(a,c)=>{(a!==f||c!==b||0!==d.liveUpperBound)&&r(a,c)}:r,f=[new WeakMap,new WeakMap,d,new Set,new Set,new Set,{},k,l,m,n,o,p,e,s,t,u,v,w,x,y,z,A,B,void 0,new WeakMap,C,D,[0]].map((b,c)=>a[c]||b);E.set(b,Object.fre
  ```
- `A` at `458:227132` (Self: `0 ms`, Total: `1343.04 ms`):
  ```js
  ,k.d.keys())){let e=j(a,b,d);null==e||e.t.delete(c)}null==(e=h.u)||e.call(h,c);return}return l},y=(a,b,c,d)=>{let e=a[11],f=a[27],i=e(a,b,c),j="v"in i,k=i.v;if(g(d))for(let f of i.d.keys())h(c,d,e(a,b,f));i.v=d,delete i.e,j&&Object.is(k,i.v)||(++i.n,g(k)&&f(a,b,k))},z=(a,b,c)=>f((0,a[14])(a,b,c)),A=(a,b,c,...d)=>{let e=a[3],f=a[12],g=a[13],h=a[16],i=e.size;try{return h(a,b,c,d)}finally{e.size!==i&&(g(a,b),f(a,b))}},B=(a,b,c,d)=>{let e=a[12],f=a[13],g=a[18],h=a[19],i=g(a,b,c).l;return i.add(d),f(a,b),e(a,b),()=>{i.delete(d),h(a,b,c),f(a,b),e(a,b)}},C=(a,b,c,d)=>{let e=a[25],f=e.get(c);if(!f){f=
  ```
- `l` at `458:222274` (Self: `0 ms`, Total: `1341.89 ms`):
  ```js
  add(a);return g}let j=()=>{let a={},b=new WeakMap,c=c=>{var d,e;null==(d=b.get(a))||d.forEach(a=>a(c)),null==(e=b.get(c))||e.forEach(a=>a())};return c.add=(c,d)=>{let e=c||a,f=b.get(e);return f||(f=new Set,b.set(e,f)),f.add(d),()=>{f.delete(d),f.size||b.delete(e)}},c},k=(a,b,c,...d)=>c.read(...d),l=(a,b,c,...d)=>c.write(...d),m=(a,b,c)=>c.INTERNAL_onInit(b),n=(a,b,c,d)=>{var e;return null==(e=c.onMount)?void 0:e.call(c,d)},o=(a,b,c)=>{var d;let e=a[0],f=e.get(c);if(!f){let g=a[6],h=a[9];f={d:new Map,p:new Set,n:0},e.set(c,f),null==(d=g.i)||d.call(g,c),c.INTERNAL_onInit&&h(a,b,c)}return f},p=(a
  ```

### `startup-v2/optimized/assets/116124.92fc9930ca.js` — HTTP `200` (`309084` bytes, `application/javascript`)
- `h1` at `0:190768` (Self: `30.01 ms`, Total: `6129.85 ms`):
  ```js
  ymbol.for("react.memo_cache_sentinel")?(b={kind:"panel"},f[0]=b):b=f[0],f[1]!==a?(c=(0,d.jsx)(h1,{...a,isInlinePreview:!0,inlinePreviewLayout:bb.a,isTemporaryChat:!1,sharedConversationId:null,transcriptPresentation:"panel",composerPlacement:b,disableAutoFocus:!0}),f[1]=a,f[2]=c):c=f[2],c}function h1(a){let b,c,k,v,x,T,U,ad,aw,ax,ay,aC,aD,aE,aF,aG,aH,aI,aJ,aK,bb,bd,bi,bj,bo,bp,bq,br,bs,bw,bx,bz,bA,bC,bD,bE,bH,bI,bX,bY,bZ,b$,b_,b0,b1,b2,b3,b4,b6,b8,ce,cg,ch,ci,cj,ck,cl,cm,cn,co,cp,cq,cr,cs,ct,cu,cv,cw,cx,cy,cz,cA,cB,cC,cD,cE,cF,cG,cH,cI,cJ,cK,cL,cM,cP,cT,cV,cZ,c5,c6,c7,c8,c9,da,db,dc,dd,de,df,dg
  ```
- `(anonymous)` at `0:205588` (Self: `17.79 ms`, Total: `3442.2 ms`):
  ```js
  D||!fE)?gP:null,isTurnActive:fo,hasGoal:g7,isPendingUserTurn:fl&&null!=fj&&!fo,visitKey:hc});hg!==hd&&he(hg);let hh=null==ec&&!f3&&!ef&&!ev&&(fQ||g5)&&!ee,hi=hh&&gP?.mapping===eZ&&gP?.current_node===e1,hk=(0,m.x)(hi?bv.q:null,dH),hl=gP?.mapping,hn=gP?.current_node;dF[167]!==hl||dF[168]!==hn?(b8=l()(()=>{let a=null==hl?[]:(0,o.a)({mapping:hl,current_node:hn});return{messages:a,resources:(0,bW.d)(a)}}),dF[167]=hl,dF[168]=hn,dF[169]=b8):b8=dF[169];let hp=b8;dF[170]!==g5||!1!==dF[171]||dF[172]!==fl||dF[173]!==hh||dF[174]!==fo||dF[175]!==fX||dF[176]!==fw||dF[177]!==fk||dF[178]!==hp||dF[179]!==gQ||d
  ```
- `e` at `0:306399` (Self: `15.57 ms`, Total: `15.57 ms`):
  ```js
  ndarySelector:y,portalTarget:null==C?void 0:c?.querySelector(C)??void 0,targetContainer:c,targetSelector:G,windowZoom:H})))break;(0,l.d)(L.current,b)||(null==L.current&&null!=b&&O(b),L.current=b,N(b))}))},d=()=>{let a=window.getSelection();J.current||null==a||0===a.rangeCount||a.isCollapsed||c()},e=b=>{let e=window.getSelection(),f=L.current?.portalTarget;if(!J.current&&null!=e&&0!==e.rangeCount&&!e.isCollapsed){if(null!=f&&f.contains(e.getRangeAt(0).commonAncestorContainer)){let c=b.target;if(!(c instanceof Node&&f.contains(c)))return void(null!=a&&window.clearTimeout(a),a=window.setTimeout((
  ```
- `gc` at `0:132476` (Self: `9.19 ms`, Total: `19.61 ms`):
  ```js
  3]=a.isImageEditComposer,g[4]=b):b=g[4];let i=!a.isWorkConversation;return g[5]!==a?(c=b=>(0,d.jsx)(gc,{...a,initialController:b}),g[5]=a,g[6]=c):c=g[6],g[7]!==b||g[8]!==i||g[9]!==c?(f=(0,d.jsx)(fW,{draftKey:b,enableInlineSystemHints:i,children:c}),g[7]=b,g[8]=i,g[9]=c,g[10]=f):f=g[10],f}function gc(a){let b,c,f,g,h,i,j,k,l,n,o,p,q,u,v,w,x,y,z,A,B,C=(0,e.c)(101),{composerRef:D,initialController:E,...F}=a,G=(0,m.y)(as.a),H=(0,r.useContext)(f9.a),I=(0,r.useContext)(ef.a),J=(0,m.x)(fx.f,F.isTemporaryChat),{conversationId:K,isFullscreenComposer:L}=F,M=F.isInlinePreview&&(F.composerPlacement?.kind=
  ```
- `a` at `0:260228` (Self: `8.4 ms`, Total: `177.04 ms`):
  ```js
  (function(a,b,c){var d=c("JjRy"),e=c.n(d),f=c("AuIy"),g=c("G4E3"),h=c("KaH3"),i=c("Yz3b"),j=c("pqpL"),k=c("ghNX"),l=c("KvVi"),m=c("m250"),n=c("H8lk"),o=c("Ng4B"),p=c("bTKb"),q=c("dGDB"),r=c("lIsV");function s(a){return a.flatMap(a=>"chatgpt-reasoning-group"===a.type?a.items:[a])}c.d(b,{},{a:function(a){var b;let c,d,{automationReferences:t,includePages:u=!1,includeSources:v,messages:w,pendingAttachments:x=[],resources:y=(0,n.d)(w),turns:z,isTurnActive:A=z.at(-1)?.turn.status==="in_progress"}=a,B=[...y.inputs],C=v?(0,o.a)(w,z):[],D=new Map,E=new Map,F=(b=w,-1!==(c=e()(b,a=>a?.recipient==="turn_
  ```
- `gS` at `0:148286` (Self: `6.33 ms`, Total: `22.15 ms`):
  ```js
  +b.raw.slice(h)}(h,d,e),g=b+h.raw.length)}return f+c.slice(g)}(a,d.content,d.contentReferences,a=>(e.push(a),f)));if(g||e.length>0){let a=0===e.length?void 0:g.split(f);c.push({unitId:(0,eg.a)("assistant",b),text:a?.join(" ")??g,textChunks:a,equations:e})}}return gP.set(a,c),c}(c.items)}}function gS(a){let b,c,f,h,i,j,k,l,n,o,p,q,s,t,u,v,w,x,y,z,B,C,D,E,F,H,I,J,K,L,M,N,O,P,Q,R,S,T,U,V,W,X,Y=(0,e.c)(280),{findShortcut:Z,printTitle:$,trackReadState:_,trackShownImpressions:ab,composerRef:ac,workspace:ad,shouldBlockMcpApps:ae,contentX:af,conversationId:ag,sectionIndex:ah,composerConversationId:ai,
  ```
- `(anonymous)` at `0:205911` (Self: `1.04 ms`, Total: `3619.76 ms`):
  ```js
  (0,o.a)({mapping:hl,current_node:hn});return{messages:a,resources:(0,bW.d)(a)}}),dF[167]=hl,dF[168]=hn,dF[169]=b8):b8=dF[169];let hp=b8;dF[170]!==g5||!1!==dF[171]||dF[172]!==fl||dF[173]!==hh||dF[174]!==fo||dF[175]!==fX||dF[176]!==fw||dF[177]!==fk||dF[178]!==hp||dF[179]!==gQ||dF[180]!==hk?(ce=hh?l()(()=>(0,b7.a)({automationReferences:hk,includePages:fw,includeSources:fX||!1,isTurnActive:fo||fl,...hp(),pendingAttachments:fl?fk:[],turns:gQ})):null,cg=g5?ce?.():null,dF[170]=g5,dF[171]=!1,dF[172]=fl,dF[173]=hh,dF[174]=fo,dF[175]=fX,dF[176]=fw,dF[177]=fk,dF[178]=hp,dF[179]=gQ,dF[180]=hk,dF[181]=ce,d
  ```
- `b_` at `0:201981` (Self: `1.61 ms`, Total: `2301.47 ms`):
  ```js
  |dF[131]!==fP||dF[132]!==gF||dF[133]!==gE||dF[134]!==gD||dF[135]!==fY||dF[136]!==gJ||dF[137]!==gG||dF[138]!==eW||dF[139]!==ee||dF[140]!==ev||dF[141]!==fX||dF[142]!==e5||dF[143]!==fi||dF[144]!==gB||dF[145]!==el.get||dF[146]!==gA?.isEntering||dF[147]!==eY||dF[148]!==e6||dF[149]!==gM||dF[150]!==gK?(b_=()=>gN({conversation:gG,contextContinuation:gt,hasPendingImageAd:eW,clinicalSearchEnabled:f3,clinicalCitationsEnabled:f2,enableCloudBrowserActivity:fY,conversationOrigin:fP,enableVoiceImageLoadingFix:gJ,voiceImageSessionId:gK,voiceImageGenerationSpawnIds:gM,enableImageGenerationLoadingState:!ev&&!ee
  ```

### `startup-v2/optimized/assets/982306.59d361d113.js` — HTTP `200` (`92594` bytes, `application/javascript`)
- `a` at `2:10253` (Self: `368.19 ms`, Total: `368.19 ms`):
  ```js
  ar d=c("ABep"),e=c("QosV"),f=c("ULZ9"),g=c("on57"),h=c("zd8w"),i=c("v7qY"),j="TFj9W2Xc";let k=(0,h.createContext)({container:null});function l(a){let b,c,i,l,m,n,o,p,q=(0,e.c)(20),{children:r,className:s,theme:t,themeClassName:u}=a,[v,w]=(0,h.useState)(null);q[0]!==v?(b=()=>{if(null==v)return;let a=()=>{let a=String(v.currentCSSZoom??1);v.style.getPropertyValue("--puik-portal-zoom")!==a&&v.style.setProperty("--puik-portal-zoom",a)};a();let b=new MutationObserver(a);for(let a=v;null!=a;a=a.parentElement)b.observe(a,{attributes:!0,attributeFilter:["class","style"]});return()=>b.disconnect()},c=[
  ```
- `m` at `2:11246` (Self: `2.73 ms`, Total: `2.73 ms`):
  ```js
  ren:r}),q[10]=r,q[11]=m,q[12]=n):n=q[12],q[13]!==x||q[14]!==n?(o=(0,d.jsx)(f.a,{radixPortalContainer:x,children:n}),q[13]=x,q[14]=n,q[15]=o):o=q[15],q[16]!==l||q[17]!==o||q[18]!==t?(p=(0,d.jsx)("div",{ref:i,className:l,"data-theme":t,children:o}),q[16]=l,q[17]=o,q[18]=t,q[19]=p):p=q[19],p}function m(a){let b,c,l,m,n,o,p,q=(0,e.c)(24),{children:r,theme:s}=a,{container:t,themeClassName:u}=(0,h.useContext)(k);q[0]!==t?(b=t?.closest("dialog:modal"),q[0]=t,q[1]=b):b=q[1];let v=b,[w,x]=(0,h.useState)(null);q[2]!==t||q[3]!==v?.currentCSSZoom||q[4]!==w?(c=()=>{if(null==t||null==w)return;let a=t.ownerD
  ```
- `l` at `2:10095` (Self: `0.48 ms`, Total: `0.48 ms`):
  ```js
  6]!==k||g[7]!==a?(f=(0,d.jsx)(bn,{...a,onPreview:k}),g[6]=k,g[7]=a,g[8]=f):f=g[8],f}function bu(){return!1}}),MnTr:(function(a,b,c){c.d(b,{a:()=>l,b:()=>m});var d=c("ABep"),e=c("QosV"),f=c("ULZ9"),g=c("on57"),h=c("zd8w"),i=c("v7qY"),j="TFj9W2Xc";let k=(0,h.createContext)({container:null});function l(a){let b,c,i,l,m,n,o,p,q=(0,e.c)(20),{children:r,className:s,theme:t,themeClassName:u}=a,[v,w]=(0,h.useState)(null);q[0]!==v?(b=()=>{if(null==v)return;let a=()=>{let a=String(v.currentCSSZoom??1);v.style.getPropertyValue("--puik-portal-zoom")!==a&&v.style.setProperty("--puik-portal-zoom",a)};a();le
  ```
- `g` at `0:721` (Self: `0 ms`, Total: `1.04 ms`):
  ```js
  6.9-4.959-6.9-9.287V7.42c0-.6.338-1.148.888-1.42l6-3.077A1.55 1.55 0 0 1 12 2.75Z"}),(0,d.jsx)("path",{fill:"#86A0F2",d:"M12 5.154 7.4 7.512v3.975c0 3.084 1.862 5.812 4.6 7.05V5.154Z"})]})}),ULZ9:(function(a,b,c){c.d(b,{a:()=>g}),c("iYCA"),c("yCBR");var d=c("ABep"),e=c("QosV"),f=c("ylLY");function g(a){let b,c,g=(0,e.c)(8),{children:h,linkComponent:i,allowedWidgetTypes:j,radixPortalContainer:k,hydrationSafe:l}=a,m=void 0===i?"a":i,n=void 0===j?"GA":j,o=void 0!==l&&l;return g[0]!==n||g[1]!==o||g[2]!==m||g[3]!==k?(b={linkComponent:m,allowedWidgetTypes:n,radixPortalContainer:k,hydrationSafe:o},g[
  ```

## 5. Network & 235-Chunk Request Forensics (`24104.3708`)

- **Event Name**: `ResourceReceivedData` (`requestId: "24104.3708"`) — **235** chunks from `0.449s` to `280.298s` (span `279.85 s`).
- **Trace Metadata**: URL / method / status / protocol / MIME are `null` because the stream opened before tracing started (no `ResourceSendRequest` / `ResourceReceiveResponse` / `ResourceFinish` in trace).
- **Chunk Payload Sizes (`encodedDataLength`)**: min `45 B`, p50 `101 B`, p95 `18921.8 B`, max `19053 B`, total `2.051.099 B` (bimodal: **123** small chunks <= 200 B vs **112** large chunks ~18 KB).
- **Inter-Chunk Intervals (ms)**: min `0.134`, p25 `834.437`, p50 `958.542`, p75 `1859.189`, p95 `2040.18`, p99 `2143.759`, max `2663.215`, mean `1195.939`.
- **Correlation (±100 ms)**:
  - Overlapping `[RunTask>=50ms - 100ms, end + 100ms]`: **200 / 235** (85.11% vs 18.84% baseline window coverage); strictly inside Long Task: **0**; within ±100 ms of Long Task start: **200** (preceding Long Task start by 0–100 ms: **200**, median lag `51.064 ms`, p95 `51.975 ms`; following start by 0–100 ms: **26**).
  - Within ±100 ms of `DroppedFrame`: **13 / 235** (5.53% vs 9.19% baseline coverage).
  - Chunks inside any `RunTask` on `24104:19704`: **235 / 235** (enclosing `RunTask` median `0.685 ms`, max `1.221 ms`).

**Other HTTP Requests (`19` requests) & WebSockets**:
| RequestId | Method | Status | Proto | MIME | Chunks | Dur (ms) | URL |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 24104.3831 | POST | 202 | h2 | application/json | 1 | 283.88 | `https://chatgpt.com/ces/v1/rgstr?k=[REDACTED_CLIENT_KEY]` |
| 24104.3832 | GET | 200 | h2 | application/json | 1 | 244.99 | `https://chatgpt.com/backend-api/wham/usage` |
| 24104.3833 | GET | 200 | h2 | application/json | 1 | 328.27 | `https://chatgpt.com/backend-api/spaces/v2?limit=100&include_edit_hint=false` |
| 24104.3834 | GET | 200 | h2 | application/json | 1 | 285.97 | `https://chatgpt.com/backend-api/projects/[REDACTED_PROJECT_ID]` |
| 24104.3835 | GET | 200 | h2 | application/json | 1 | 166.02 | `https://chatgpt.com/backend-api/pins/content?include_checkpoint_cdn=true&pr` |
| 24104.3836 | GET | 200 | h2 | application/json | 1 | 347.37 | `https://chatgpt.com/backend-api/spaces/v2?cursor=[REDACTED_CURSOR]` |
| 24104.3837 | POST | 202 | h2 | application/json | 1 | 55.06 | `https://chatgpt.com/ces/v1/rgstr?k=[REDACTED_CLIENT_KEY]` |
| 24104.3838 | GET | 200 | h2 | application/json | 1 | 187.89 | `https://chatgpt.com/backend-api/wham/usage` |
| 24104.3839 | POST | 202 | h2 | application/json | 1 | 68.86 | `https://chatgpt.com/ces/v1/rgstr?k=[REDACTED_CLIENT_KEY]` |
| 24104.3840 | POST | 204 | h2 | - | 0 | 352.8 | `https://ab.chatgpt.com/v1/initialize?k=[REDACTED_CLIENT_KEY]` |
| 24104.3841 | GET | 200 | h2 | application/json | 1 | 196 | `https://chatgpt.com/backend-api/wham/usage` |
| 24104.3842 | POST | 202 | h2 | application/json | 1 | 60.43 | `https://chatgpt.com/ces/v1/rgstr?k=[REDACTED_CLIENT_KEY]` |
| 24104.3843 | GET | 200 | h2 | application/json | 1 | 165.54 | `https://chatgpt.com/backend-api/wham/usage` |
| 24104.3844 | POST | 202 | h2 | application/json | 1 | 58.53 | `https://chatgpt.com/ces/v1/rgstr?k=[REDACTED_CLIENT_KEY]` |
| 24104.3846 | GET | 200 | h2 | application/json | 1 | 359.63 | `https://chatgpt.com/backend-api/spaces/v2?limit=100&include_edit_hint=false` |
| 24104.3847 | GET | 200 | h2 | application/json | 1 | 148.82 | `https://chatgpt.com/backend-api/pins/content?include_checkpoint_cdn=true&pr` |
| 24104.3848 | GET | 200 | h2 | application/json | 1 | 344.5 | `https://chatgpt.com/backend-api/spaces/v2?cursor=[REDACTED_CURSOR]` |
| 24104.3849 | GET | 200 | h2 | application/json | 1 | 216.16 | `https://chatgpt.com/backend-api/wham/usage` |
| 24104.3850 | POST | 202 | h2 | application/json | 1 | 64.17 | `https://chatgpt.com/ces/v1/rgstr?k=[REDACTED_CLIENT_KEY]` |

- WebSocket `1869`: `(pre-existing before trace start)` — sends: **43** (3698 B), receives: **43** (3182 B), active `2693.24ms`–`232209.27ms`.
- WebSocket `3845`: `wss://codex-cloud-backend.chatgpt.com/` — sends: **13** (3680 B), receives: **12** (1105 B), active `233051.71ms`–`279552.75ms`.

## 6. Frame Pipeline & 239 Hz Budget Analysis

- **`PipelineReporter`**: **3886** frame reports (3886 paired; duration p50 `4.243 ms`, p95 `16.819 ms`, max `133.461 ms`).
  - By `layer_tree_host_id`: `1`: 50, `2`: 3273, `149`: 549, `189`: 3, `190`: 4, `191`: 5, `192`: 2
  - All hosts states: `STATE_NO_UPDATE_DESIRED`: 2267, `STATE_DROPPED`: 884, `STATE_PRESENTED_ALL`: 733, `STATE_PRESENTED_PARTIAL`: 2
  - All hosts causes: `affects_smoothness`: 878, `has_main_animation`: 3273, `has_compositor_animation`: 0, `has_high_latency`: 4, `has_smooth_input_main`: 0, `has_missing_content`: 0, `checkerboarded_needs_raster`: 0, `checkerboarded_needs_record`: 0
  - All hosts scroll states: `SCROLL_NONE`: 3645, `SCROLL_MAIN_THREAD`: 241
  - Host `2` (ChatGPT renderer, `3273` frames) states: `STATE_NO_UPDATE_DESIRED`: 2141, `STATE_DROPPED`: 877, `STATE_PRESENTED_ALL`: 253, `STATE_PRESENTED_PARTIAL`: 2
  - Host `2` flags: `affects_smoothness`: 878, `has_main_animation`: 3273, `has_compositor_animation`: 0, `has_high_latency`: 4, `has_smooth_input_main`: 0, `has_missing_content`: 0, `checkerboarded_needs_raster`: 0, `checkerboarded_needs_record`: 0
- **`DroppedFrame`**: **878** total (858 with `hasPartialUpdate`; by `layerTreeId`: `2`: 878).

**Pipeline Stage Timings**:
| Stage Event | Instant | X Count (p50 / p95 / max ms) | Paired b/e Count (p50 / p95 / max ms) |
| --- | --- | --- | --- |
| `BeginMainFrame` | 0 | - | - |
| `BeginMainThreadFrame` | 1120 | - | - |
| `BeginImplFrameToSendBeginMainFrame` | 0 | - | 3884 (1.869 / 4.346 / 16.666) |
| `SendBeginMainFrameToCommit` | 0 | - | 1558 (0.652 / 29.392 / 133.017) |
| `Commit` | 0 | 1558 (0.036 / 0.236 / 0.444) | 568 (0.052 / 0.23 / 0.372) |
| `ActivateLayerTree` | 130 | - | - |

**`CrRendererMain` (`24104:19704`) `RunTask` Budget Buckets** (Total: **26.904** tasks, **21409.14 ms**):
| Budget Bucket | Task Count | % of Tasks | Total Dur (ms) | % of Duration |
| --- | --- | --- | --- | --- |
| <= 4.18 ms (within 239 Hz budget) | 26.518 | 98.565% | 2064.89 | 9.64% |
| (4.18, 8.33] ms (exceeds 239 Hz, within 120 Hz) | 33 | 0.123% | 177.17 | 0.83% |
| (8.33, 16.67] ms (exceeds 120 Hz, within 60 Hz) | 27 | 0.1% | 380.52 | 1.78% |
| (16.67, 50.00) ms (exceeds 60 Hz, sub-LongTask) | 120 | 0.446% | 2765.6 | 12.92% |
| >= 50.00 ms (Long Task) | 206 | 0.766% | 16020.95 | 74.83% |

## 7. Memory, DOM & Listeners Time Series (`UpdateCounters` + GC)

- **Heap Range (`24104`)**: Start `314.39 MiB` -> Min `305.36 MiB` (@ 45.98s) -> Peak `932.23 MiB` (@ 269.65s) -> End `411.91 MiB`.
- **DOM Nodes & Listeners**: Nodes `18652` -> `20929` (at peak heap: `21553`); Listeners `7203` -> `7673` (at peak heap: `10570`).
- **GC Totals (`24104`)**: `MajorGC` **11** (total `203.073 ms`, max `27.213 ms`), `MinorGC` **290** (total `1076.117 ms`), `V8.GC_MC_INCREMENTAL` **18036** (total `369.562 ms`), `CppGC.*` **46790** (total `1168.31 ms`). *(Plus `23060`: 5 MajorGC, 168 MinorGC.)*

**`MajorGC` Events on `24104`**:
| # | Rel (s) | Dur (ms) | Type | Before (MiB) | After (MiB) | Freed (MiB) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 0.7 | 16.86 | finalize incremental marking via task | 333.64 | 307.99 | 25.65 |
| 2 | 21.69 | 16.77 | finalize incremental marking via stack guard | 434.86 | 310.78 | 124.08 |
| 3 | 45.96 | 18.54 | finalize incremental marking via task | 516.44 | 305.36 | 211.08 |
| 4 | 58.22 | 16.24 | finalize incremental marking via stack guard | 407.85 | 318.58 | 89.27 |
| 5 | 84.68 | 20.51 | finalize incremental marking via task | 528.34 | 305.6 | 222.74 |
| 6 | 89.89 | 15.66 | finalize incremental marking via task | 349.54 | 305.49 | 44.05 |
| 7 | 112.54 | 18.42 | finalize incremental marking via task | 482.34 | 319.02 | 163.33 |
| 8 | 127.95 | 16.36 | finalize incremental marking via stack guard | 454.21 | 321.12 | 133.09 |
| 9 | 158.7 | 18.55 | finalize incremental marking via task | 565.31 | 305.86 | 259.44 |
| 10 | 186.67 | 17.95 | finalize incremental marking via task | 516.57 | 305.9 | 210.68 |
| 11 | 269.74 | 27.21 | finalize incremental marking via stack guard | 935.87 | 320.74 | 615.13 |

| Window | Heap Min/Avg/Max (MiB) | Nodes Avg/Max | Listeners Avg/Max | MajorGC | MinorGC | V8 IncGC (ms) |
| --- | --- | --- | --- | --- | --- | --- |
| 0-5s | 307.99 / 330.53 / 354.36 | 18713 / 18748 | 7257 / 7311 | 1 (16.86ms) | 7 (18.19ms) | 2796 (57.67ms) |
| 5-10s | 336.77 / 365.88 / 399.18 | 18870 / 18950 | 7459 / 7628 | 0 (0ms) | 5 (56.2ms) | 0 (0ms) |
| 10-15s | 380.11 / 407.34 / 425.87 | 19028 / 19070 | 7731 / 7814 | 0 (0ms) | 5 (51.84ms) | 0 (0ms) |
| 15-20s | 412.86 / 426.13 / 434.32 | 19113 / 19124 | 7859 / 7898 | 0 (0ms) | 1 (6.99ms) | 0 (0ms) |
| 20-25s | 310.78 / 353.46 / 443.43 | 19014 / 19260 | 7475 / 8087 | 1 (16.77ms) | 5 (17.89ms) | 432 (11.07ms) |
| 25-30s | 350.29 / 384.5 / 407.81 | 19083 / 19144 | 7531 / 7639 | 0 (0ms) | 7 (25.71ms) | 0 (0ms) |
| 30-35s | 391.76 / 417.26 / 433.25 | 19218 / 19264 | 7738 / 7825 | 0 (0ms) | 4 (12.4ms) | 0 (0ms) |
| 35-40s | 424.82 / 458.58 / 478.72 | 19347 / 19397 | 7936 / 8029 | 0 (0ms) | 6 (18.83ms) | 0 (0ms) |
| 40-45s | 462.68 / 490.13 / 519.38 | 19482 / 19552 | 8138 / 8251 | 0 (0ms) | 6 (20.12ms) | 0 (0ms) |
| 45-50s | 305.36 / 406.11 / 537.86 | 19433 / 19612 | 7640 / 8335 | 1 (18.54ms) | 4 (10.65ms) | 2100 (49.49ms) |
| 50-55s | 328.61 / 357.43 / 386.07 | 19433 / 19497 | 7363 / 7467 | 0 (0ms) | 6 (19.12ms) | 0 (0ms) |
| 55-60s | 318.58 / 362.52 / 396.74 | 19534 / 19581 | 7428 / 7584 | 1 (16.24ms) | 4 (12.04ms) | 813 (15.41ms) |
| 60-65s | 335.44 / 367.55 / 389.92 | 19588 / 19652 | 7362 / 7467 | 0 (0ms) | 5 (18.98ms) | 0 (0ms) |
| 65-70s | 372.07 / 403.39 / 430.92 | 19732 / 19796 | 7566 / 7671 | 0 (0ms) | 6 (22.2ms) | 0 (0ms) |
| 70-75s | 409.49 / 438.07 / 457.05 | 19874 / 19940 | 7767 / 7875 | 0 (0ms) | 5 (15.38ms) | 0 (0ms) |
| 75-80s | 446.88 / 476.65 / 504.19 | 20020 / 20084 | 7974 / 8079 | 0 (0ms) | 6 (18.18ms) | 0 (0ms) |
| 80-85s | 305.6 / 510.77 / 531.1 | 20169 / 20229 | 8181 / 8283 | 1 (20.51ms) | 5 (17.22ms) | 2553 (54.2ms) |
| 85-90s | 305.49 / 335.64 / 356.53 | 19964 / 20037 | 7255 / 7365 | 1 (15.66ms) | 5 (15.6ms) | 2163 (48.26ms) |
| 90-95s | 305.49 / 333.1 / 351.57 | 20027 / 20062 | 7223 / 7281 | 0 (0ms) | 3 (10.54ms) | 0 (0ms) |
| 95-100s | 334.41 / 363.2 / 386.75 | 20164 / 20218 | 7400 / 7485 | 0 (0ms) | 6 (20.01ms) | 0 (0ms) |
| 100-105s | 373.96 / 400.6 / 429.05 | 20321 / 20386 | 7604 / 7689 | 0 (0ms) | 6 (19.26ms) | 0 (0ms) |
| 105-110s | 416.59 / 443.21 / 460.9 | 20480 / 20530 | 7811 / 7893 | 0 (0ms) | 5 (14.61ms) | 0 (0ms) |
| 110-115s | 319.02 / 398.94 / 482.34 | 20494 / 20608 | 7593 / 7995 | 1 (18.42ms) | 4 (14.94ms) | 831 (7.5ms) |
| 115-120s | 341.94 / 371.02 / 389.4 | 20506 / 20561 | 7379 / 7467 | 0 (0ms) | 4 (13.2ms) | 0 (0ms) |
| 120-125s | 372.03 / 403.6 / 430.55 | 20648 / 20717 | 7567 / 7671 | 0 (0ms) | 6 (21.56ms) | 0 (0ms) |
| 125-130s | 321.12 / 398.65 / 448.84 | 20741 / 20814 | 7597 / 7792 | 1 (16.36ms) | 4 (11.27ms) | 951 (6.65ms) |
| 130-135s | 338.47 / 370.44 / 392.57 | 20663 / 20685 | 7357 / 7467 | 0 (0ms) | 5 (19.36ms) | 0 (0ms) |
| 135-140s | 374.71 / 406.29 / 432.93 | 20719 / 20739 | 7567 / 7671 | 0 (0ms) | 6 (22.94ms) | 0 (0ms) |
| 140-145s | 413.01 / 443.91 / 458.49 | 20772 / 20793 | 7771 / 7875 | 0 (0ms) | 5 (16.79ms) | 0 (0ms) |
| 145-150s | 450.24 / 483.06 / 503.48 | 20827 / 20847 | 7977 / 8079 | 0 (0ms) | 5 (17.3ms) | 0 (0ms) |
| 150-155s | 485.75 / 514.14 / 543.68 | 20874 / 20901 | 8158 / 8283 | 0 (0ms) | 6 (21.88ms) | 0 (0ms) |
| 155-160s | 305.86 / 541.86 / 568.65 | 20923 / 20955 | 8333 / 8487 | 1 (18.55ms) | 5 (15.65ms) | 2427 (51.75ms) |
| 160-165s | 310.31 / 337.39 / 356.01 | 20682 / 20702 | 7260 / 7365 | 0 (0ms) | 5 (18.65ms) | 0 (0ms) |
| 165-170s | 348.29 / 378.03 / 394.7 | 20739 / 20758 | 7475 / 7569 | 0 (0ms) | 5 (16.21ms) | 0 (0ms) |
| 170-175s | 385.18 / 409.99 / 441.99 | 20787 / 20807 | 7656 / 7768 | 0 (0ms) | 6 (19.13ms) | 0 (0ms) |
| 175-180s | 423.14 / 447.99 / 468.4 | 20841 / 20861 | 7867 / 7972 | 0 (0ms) | 5 (19.38ms) | 0 (0ms) |
| 180-185s | 459.61 / 488.1 / 505.84 | 20895 / 20915 | 8071 / 8176 | 0 (0ms) | 5 (15.72ms) | 0 (0ms) |
| 185-190s | 305.9 / 417.49 / 523.73 | 20813 / 20942 | 7704 / 8278 | 1 (17.95ms) | 5 (16.11ms) | 2124 (51.35ms) |
| 190-195s | 329.22 / 355.45 / 386.18 | 20736 / 20758 | 7357 / 7467 | 0 (0ms) | 6 (21.99ms) | 0 (0ms) |
| 195-200s | 363.59 / 405.59 / 413.72 | 20810 / 20812 | 7660 / 7671 | 0 (0ms) | 5 (17.84ms) | 0 (0ms) |
| 200-205s | 404.91 / 411.85 / 452.17 | 20818 / 20866 | 7690 / 7875 | 0 (0ms) | 5 (16.02ms) | 0 (0ms) |
| 205-210s | 441.37 / 465.62 / 499.23 | 20893 / 20920 | 7974 / 8079 | 0 (0ms) | 6 (21.7ms) | 0 (0ms) |
| 210-215s | 477.92 / 483.1 / 524.17 | 20926 / 20974 | 8096 / 8283 | 0 (0ms) | 5 (16.1ms) | 0 (0ms) |
| 215-220s | 515.99 / 545.78 / 569.78 | 21004 / 21028 | 8374 / 8487 | 0 (0ms) | 5 (17.83ms) | 0 (0ms) |
| 220-225s | 551.37 / 582.7 / 609.34 | 21061 / 21082 | 8585 / 8691 | 0 (0ms) | 6 (21.43ms) | 0 (0ms) |
| 225-230s | 588.08 / 597.88 / 634.27 | 21093 / 21138 | 8722 / 8895 | 0 (0ms) | 5 (16.41ms) | 0 (0ms) |
| 230-235s | 626.36 / 657.99 / 685.55 | 21165 / 21192 | 9060 / 9236 | 0 (0ms) | 6 (22.23ms) | 0 (0ms) |
| 235-240s | 670.97 / 693.01 / 710.55 | 21216 / 21231 | 9302 / 9356 | 0 (0ms) | 4 (15.12ms) | 0 (0ms) |
| 240-245s | 696.06 / 734.59 / 754.11 | 21271 / 21300 | 9508 / 9644 | 0 (0ms) | 7 (22.5ms) | 0 (0ms) |
| 245-250s | 745.98 / 777.72 / 801.53 | 21331 / 21354 | 9741 / 9854 | 0 (0ms) | 6 (25.48ms) | 0 (0ms) |
| 250-255s | 779.89 / 803.33 / 824.53 | 21377 / 21393 | 9916 / 9974 | 0 (0ms) | 3 (12.42ms) | 0 (0ms) |
| 255-260s | 806.91 / 857.92 / 866.43 | 21456 / 21464 | 10224 / 10262 | 0 (0ms) | 7 (22.66ms) | 0 (0ms) |
| 260-265s | 856.72 / 873 / 914.78 | 21478 / 21523 | 10309 / 10468 | 0 (0ms) | 6 (25.79ms) | 0 (0ms) |
| 265-270s | 320.74 / 830.87 / 932.23 | 21542 / 21565 | 10487 / 10588 | 1 (27.21ms) | 3 (12.17ms) | 846 (16.22ms) |
| 270-275s | 328.32 / 356.27 / 379.89 | 20826 / 20851 | 7298 / 7385 | 0 (0ms) | 5 (20.79ms) | 0 (0ms) |
| 275-280s | 363.93 / 385.6 / 402.61 | 20886 / 20899 | 7511 / 7571 | 0 (0ms) | 4 (15.1ms) | 0 (0ms) |
| 280-285s | 394.71 / 418.63 / 433.35 | 20921 / 20929 | 7618 / 7673 | 0 (0ms) | 3 (10.46ms) | 0 (0ms) |

## 8. Reflows, Layers, GPU Process & Secondary Renderer (`23060`)

- **`Layout`**: **137** events (total `683.389 ms`, max `9.534 ms`, avg `dirtyObjects`: `47.97`, **122** with JS `stackTrace` = **89.05%** Forced Synchronous Layout!).
  - Top `Layout` callers: `setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:61:161895` (109x, 664.59ms); `(anon) @ startup-v2/optimized/assets/731863.54a461df47.js:1:246650` (8x, 4.5ms); `a @ startup-v2/optimized/assets/982306.59d361d113.js:3:10274` (2x, 1.3ms); `b @ startup-v2/optimized/assets/731863.54a461df47.js:1:230976` (2x, 1.02ms); `aj @ startup-v2/optimized/assets/810303.793bf1352d.js:1:25950` (1x, 0.41ms)
- **`UpdateLayoutTree`**: **384** events (total `689.462 ms`, max `189.48 ms`, **248** with JS `stackTrace` = **64.58%**).
  - Top `UpdateLayoutTree` callers: `aj @ startup-v2/optimized/assets/810303.793bf1352d.js:1:25950` (112x, 61.56ms); `setSelection @ startup-v2/optimized/assets/399565.e75d2fb35c.js:61:161895` (109x, 139.06ms); `(anon) @ startup-v2/optimized/assets/731863.54a461df47.js:1:246650` (8x, 4.99ms); `(anon) @ startup-v2/optimized/assets/731863.54a461df47.js:1:254956` (8x, 30.82ms); `e @ startup-v2/optimized/assets/116124.92fc9930ca.js:1:306503` (4x, 16.84ms)
- **`UpdateLayer`**: **31.582** events (`X`: 13.008, `I`: 18.574), spanning **158** distinct `layerId`s, **4.797** inside `Commit` events (~28.2 per commit).
- **`GPUTask`**: **7.028** events (total `1363.238 ms`, p50 `0.2 ms`, p95 `0.447 ms`, max `4.837 ms`, peak `used_bytes`: `235.68 MiB`).
- **`InputLatency::MouseMove`**: **6.904** paired events (of 6.905 begins; p50 `2.722 ms`, p95 `5.253 ms`, max `241.869 ms`, coalesced: 4583).
- **Secondary Renderer `23060`**: `CrRendererMain` (`19984`) had **1025** `RunTask`s (total `94.887 ms`, max `5.64 ms`, CPU active: `166.085 ms`); `DedicatedWorker` (`23972`) had **629** `RunTask`s (total `523.446 ms`, max `41.67 ms`, CPU active: `474.548 ms`).
  - `23060` Worker top CPU URLs: `blob:null/dc1e4aae-b51e-4b32-b430-af21b13ccccb` (332.29ms); `[native/v8] (garbage collector)` (140.59ms); `[native/v8] DIL.render.__dil.jsx.key` (86.89ms); `(unknown)` (67.09ms); `[native/v8] __dilSafe` (61.05ms)