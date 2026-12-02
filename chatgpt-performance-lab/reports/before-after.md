# Before vs After Benchmark — ChatGPT Performance Guard (Brave GPU ON)

- **Generated**: 2026-12-01T21:56:27.847Z
- **Node.js**: v24.22.1
- **Repetitions per scenario**: 3
- **Extension Source**: `../extension` (synthetic tests use a temporary `%TEMP%` copy adding only `http://127.0.0.1/*`; live test uses the untouched production folder)

## Honest Scope: CSS/Rendering Extension vs Proprietary OpenAI JS

- **What this extension optimizes**: CSS `RecalcStyle`, `Layout`, `Paint`, compositor `backdrop-filter`/animation overhead, off-screen turn & `<pre>` & sidebar DOM isolation (`content-visibility: auto; contain: ...`), scroll stabilization (`scroll-behavior: auto; overflow-anchor: auto`), and optional Shadow DOM local HUD visibility — **without** touching `class`/`style` on `<html>` (avoiding `982306.js` ancestor `MutationObserver`).
- **What remains OpenAI frontend work**: In `synthetic-bench.html`, both Baseline and Extension runs execute **100% identical JS workloads** (no JS shortcuts). Heavy JS parsing/validation/selection work inside OpenAI bundles (`403331.js` React+Zod, `399565.js` Micromark+`Selection.collapse`, `337882.js` mapping traversal, `878089.js` signals) cannot and must not be attributed to a CSS extension.

## 1. Synthetic Workload Summary (Medians Across 3 Reps, Brave GPU ON)

| Scenario | Status | Task (ms / Δ) | Layout (ms / Δ) | RecalcStyle (ms / Δ) | Script (ms) | rAF p95 / p99 (ms) | rAF >8.33ms (%) | LongTasks | TBT (ms) | ZoomChecks | Heap (MiB) | Ext Errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline (Extension OFF) | 3/3 ok | 8233.451 | 288.55 | 925.75 | 590.257 | 4.3 / 8.4 | 1.23% | 15 | 320 | 20 | 4.9 | 0 |
| Toggle: containTurns ON | 3/3 ok | 6925.59 (-15.9%) | 280.324 (-2.9%) | 664.264 (-28.2%) | 570.766 | 4.3 / 8.4 | 1.13% | 9 | 156 | 20 | 3.35 | 0 |
| Toggle: isolateSidebar ON | 3/3 ok | 5994.749 (-27.2%) | 260.249 (-9.8%) | 935.207 (+1.0%) | 583.606 | 4.3 / 8.4 | 1.15% | 13 | 277 | 20 | 6.08 | 0 |
| Toggle: reduceAnimations ON | 3/3 ok | 2229.205 (-72.9%) | 280.716 (-2.7%) | 868.08 (-6.2%) | 501.817 | 4.3 / 4.4 | 0.69% | 15 | 361 | 20 | 5.29 | 0 |
| Toggle: stabilizeScroll ON | 3/3 ok | 7936.741 (-3.6%) | 270.807 (-6.1%) | 936.854 (+1.2%) | 582.059 | 4.3 / 8.45 | 1.27% | 13 | 317 | 20 | 3.38 | 0 |
| Preset: Modo Performance (1-5 ON) | 3/3 ok | 2152.413 (-73.9%) | 288.84 (+0.1%) | 557.655 (-39.8%) | 688.638 | 4.3 / 11.581 | 1.13% | 10 | 181 | 20 | 2.63 | 0 |
| Preset + HUD (1-5 + realtimeHud ON) | 3/3 ok | 2110.951 (-74.4%) | 298.919 (+3.6%) | 572.649 (-38.1%) | 590.027 | 4.3 / 4.4 | 0.81% | 10 | 197 | 20 | 2.65 | 0 |

## 2. HUD Overhead Check (`preset_with_hud` vs `preset_performance`)

- **Layout**: 288.84 ms (OFF) -> 298.919 ms (HUD ON, +3.5%)
- **RecalcStyle**: 557.655 ms (OFF) -> 572.649 ms (HUD ON, +2.7%)
- **Script**: 688.638 ms (OFF) -> 590.027 ms (HUD ON, -14.3%)
- **TBT**: 181 ms (OFF) -> 197 ms (HUD ON)
- **Shadow DOM HUD Verified**: `true` (`:host { all: initial; position: fixed !important; bottom: 12px !important; right: 12px !important; z-index: 2147483647 !important; pointer-events: auto !important; display: block !important; contain: layout style paint; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; } .hud-card { background: rgba(15, 17, 23, 0.92); color: #e7ebf3; border: 1px solid rgba(16, 163, 127, 0.45); border-radius: 10px; padding: 8px 11px; font-size: 11px; line-height: 1.45; min-width: 210px; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4); font-variant-numeric: tabular-nums; user-select: none; } .hud-title { font-weight: 700; font-size: 10.5px; color: #10a37f; margin-bottom: 4px; display: flex; justify-content: space-between; align-items: center; letter-spacing: 0.02em; } .hud-row { display: flex; justify-content: space-between; gap: 12px; } .hud-label { color: #98a2b3; } .hud-val { color: #f3f4f6; font-weight: 600; } Perf Guard HUDLOCAL FPS237 rAF p95 / p994.3 / 4.3 ms Long Tasks/min11 DOM Nodes27037 JS Heap4.6 MiB`)

## 3. Live `https://chatgpt.com/` Verification (Untouched Production Extension)

- **Browser**: Chrome/158.0.8127.92 | **GPU**: GPU ON (Default D3D11)
- **Reps Status**: 3/3 ok
- **Extension Errors**: 0 | **Page Console Errors**: 0 | **Browser Log Errors**: 0
- **Injected `<html>` Attributes**: `{"data-cgpt-perf-turns":"1","data-cgpt-perf-sidebar":"1","data-cgpt-perf-anim":"1","data-cgpt-perf-scroll":"1","data-cgpt-perf-code":"1"}`
- **Root `class` / `style` untouched**: `class="x108lcm5 xzx5cyk xojncy5 xy3g5xu x1nktip0 xwbwmuu x1it3fuk xh8yej3 xuu8av0 xeuugli xgs08xk x1javzw2 xfqjyog x1rob05q xvmahel xlh3980 x1f5fsc4 x15hbqbs x129ryfp x1j4k7t xdil6ep x1ew90b4 xf2lf2q x1q4hrvh xhzthhq xtmahst x19wwumo xf5o8ab xrs2rvu xsqb0jk x1h2x970 x18gmqe7 x1dj5c46 xuqn0r1 x1ckkleb x14mtdvj xjlr1r4 xb4n8m5 xhzdxo3 x11ferj8 x1n76ait x1qulsx2 x80uccm x113cnm9 xbs2zpe xw2csxc x1cz32y9 x1tgz2t7 xtdr75i x1odjw0f x17ld35r x3mgoj2 x1jdgkl4 xkcv6ua x1mofb07 xg83hb1 x1ira4s xexsw6k x1xuro6a xqo8n92 x1jkmww0 x9fadvk x7s33jz x1njv9kd x1rzbudj x185mbhu xosa0jh x1l1chig xikzxjy x1yqm8si x1b17es6 x725i56 x1kto299 x1d9l14f x1ftd4sf x1y1fc37 x9zpkr8 x1uz9dzm x1kvar18 x13qp82k xsajpkq xbq413r xv247kb"`, `style=""`
- **Popup Title Verified**: `ChatGPT Performance Guard`
- **Metrics (Median)**: rAF p50=4.2ms, rAF p95=4.3ms, LongTasks=0, TBT=0ms, DOM=1075, Heap=17.21 MiB

## 4. Detailed Scenario Breakdown

### Baseline (Extension OFF) (`baseline`)
- **rAF Frame Pacing**: p50=4.2ms (mean 4.2, p95 4.2) | p95=4.3ms (mean 4.3, p95 4.3) | p99=8.4ms (mean 9.767, p95 12.09) | max=254.6ms (mean 261.2, p95 272.78)
- **Refresh Budget Misses**: >4.18ms (240Hz)=62.41% (mean 62.51, p95 62.707) | >8.33ms (120Hz)=1.23% (mean 1.253, p95 1.401) | >16.67ms (60Hz)=0.56% (mean 0.627, p95 0.785)
- **Main Thread Long Tasks**: count=15 (mean 14.667, p95 15.9) | TBT=320ms (mean 345.333, p95 400.1) | max=96ms (mean 94.667, p95 96)
- **CDP Deltas**: Task=8233.451ms (mean 8567.044, p95 9211.857) | Script=590.257ms (mean 626.753, p95 734.989) | Layout=288.55ms (mean 294.929, p95 308.955) (22x) | RecalcStyle=925.75ms (mean 956.655, p95 1015.799) (4634x)
- **End Snapshot**: DOM=27036 | CDP Nodes=118692 | Listeners=850 | JSHeap=4.9 MiB
- **Extension Verification**: attrs=`{}` | hudPresent=false | extErrors=0 | pageErrors=0

### Toggle: containTurns ON (`toggle_containTurns`)
- **rAF Frame Pacing**: p50=4.2ms (mean 4.2, p95 4.2) | p95=4.3ms (mean 4.3, p95 4.3) | p99=8.4ms (mean 8.4, p95 8.4) | max=91.7ms (mean 90.3, p95 91.7)
- **Refresh Budget Misses**: >4.18ms (240Hz)=62.66% (mean 62.613, p95 62.903) | >8.33ms (120Hz)=1.13% (mean 1.143, p95 1.247) | >16.67ms (60Hz)=0.49% (mean 0.463, p95 0.49)
- **Main Thread Long Tasks**: count=9 (mean 9, p95 9) | TBT=156ms (mean 146, p95 160.5) | max=83ms (mean 84, p95 88.4)
- **CDP Deltas**: Task=6925.59ms (mean 6832.683, p95 6982.78) | Script=570.766ms (mean 575.48, p95 595.35) | Layout=280.324ms (mean 278.006, p95 287.029) (23x) | RecalcStyle=664.264ms (mean 651.115, p95 664.756) (4693x)
- **End Snapshot**: DOM=27036 | CDP Nodes=101838 | Listeners=850 | JSHeap=3.35 MiB
- **Extension Verification**: attrs=`{"data-cgpt-perf-turns":"1"}` | hudPresent=false | extErrors=0 | pageErrors=0

### Toggle: isolateSidebar ON (`toggle_isolateSidebar`)
- **rAF Frame Pacing**: p50=4.2ms (mean 4.2, p95 4.2) | p95=4.3ms (mean 4.3, p95 4.3) | p99=8.4ms (mean 8.4, p95 8.4) | max=95.9ms (mean 98.633, p95 103.37)
- **Refresh Budget Misses**: >4.18ms (240Hz)=62.61% (mean 62.517, p95 62.673) | >8.33ms (120Hz)=1.15% (mean 1.157, p95 1.177) | >16.67ms (60Hz)=0.55% (mean 0.54, p95 0.55)
- **Main Thread Long Tasks**: count=13 (mean 13, p95 13) | TBT=277ms (mean 284, p95 306.7) | max=89ms (mean 91, p95 95.3)
- **CDP Deltas**: Task=5994.749ms (mean 5994.79, p95 6029.587) | Script=583.606ms (mean 581.971, p95 588.397) | Layout=260.249ms (mean 259.92, p95 265.173) (33x) | RecalcStyle=935.207ms (mean 935.883, p95 946.274) (4721x)
- **End Snapshot**: DOM=27036 | CDP Nodes=124408 | Listeners=850 | JSHeap=6.08 MiB
- **Extension Verification**: attrs=`{"data-cgpt-perf-sidebar":"1"}` | hudPresent=false | extErrors=0 | pageErrors=0

### Toggle: reduceAnimations ON (`toggle_reduceAnimations`)
- **rAF Frame Pacing**: p50=4.2ms (mean 4.2, p95 4.2) | p95=4.3ms (mean 4.3, p95 4.3) | p99=4.4ms (mean 5.667, p95 7.82) | max=104.2ms (mean 108.3, p95 115.27)
- **Refresh Budget Misses**: >4.18ms (240Hz)=62.06% (mean 62.127, p95 62.249) | >8.33ms (120Hz)=0.69% (mean 0.717, p95 0.816) | >16.67ms (60Hz)=0.46% (mean 0.457, p95 0.46)
- **Main Thread Long Tasks**: count=15 (mean 14.667, p95 15) | TBT=361ms (mean 351.667, p95 363.7) | max=99ms (mean 102.333, p95 108.9)
- **CDP Deltas**: Task=2229.205ms (mean 2209.055, p95 2237.689) | Script=501.817ms (mean 514.245, p95 537.311) | Layout=280.716ms (mean 285.425, p95 294.191) (22x) | RecalcStyle=868.08ms (mean 868.865, p95 876.161) (164x)
- **End Snapshot**: DOM=27036 | CDP Nodes=90363 | Listeners=850 | JSHeap=5.29 MiB
- **Extension Verification**: attrs=`{"data-cgpt-perf-anim":"1"}` | hudPresent=false | extErrors=0 | pageErrors=0

### Toggle: stabilizeScroll ON (`toggle_stabilizeScroll`)
- **rAF Frame Pacing**: p50=4.2ms (mean 4.2, p95 4.2) | p95=4.3ms (mean 4.3, p95 4.3) | p99=8.45ms (mean 9.75, p95 12.005) | max=104.2ms (mean 107, p95 111.76)
- **Refresh Budget Misses**: >4.18ms (240Hz)=62.9% (mean 62.943, p95 63.305) | >8.33ms (120Hz)=1.27% (mean 1.253, p95 1.279) | >16.67ms (60Hz)=0.48% (mean 0.503, p95 0.543)
- **Main Thread Long Tasks**: count=13 (mean 13.333, p95 13.9) | TBT=317ms (mean 314.333, p95 320.6) | max=101ms (mean 102.333, p95 105.5)
- **CDP Deltas**: Task=7936.741ms (mean 7941.843, p95 7962.683) | Script=582.059ms (mean 585.267, p95 595.041) | Layout=270.807ms (mean 271.29, p95 273.25) (22x) | RecalcStyle=936.854ms (mean 937.805, p95 939.623) (4712x)
- **End Snapshot**: DOM=27036 | CDP Nodes=101842 | Listeners=850 | JSHeap=3.38 MiB
- **Extension Verification**: attrs=`{"data-cgpt-perf-scroll":"1"}` | hudPresent=false | extErrors=0 | pageErrors=0

### Preset: Modo Performance (1-5 ON) (`preset_performance`)
- **rAF Frame Pacing**: p50=4.2ms (mean 4.2, p95 4.2) | p95=4.3ms (mean 4.3, p95 4.3) | p99=11.581ms (mean 10.76, p95 12.318) | max=91.7ms (mean 93.067, p95 102.86)
- **Refresh Budget Misses**: >4.18ms (240Hz)=61.93% (mean 62.13, p95 62.497) | >8.33ms (120Hz)=1.13% (mean 1.09, p95 1.166) | >16.67ms (60Hz)=0.58% (mean 0.563, p95 0.598)
- **Main Thread Long Tasks**: count=10 (mean 10.333, p95 10.9) | TBT=181ms (mean 222, p95 316.9) | max=88ms (mean 89, p95 97)
- **CDP Deltas**: Task=2152.413ms (mean 2184.277, p95 2367.566) | Script=688.638ms (mean 688.002, p95 758.663) | Layout=288.84ms (mean 291.969, p95 317.739) (34x) | RecalcStyle=557.655ms (mean 571.824, p95 620.698) (176x)
- **End Snapshot**: DOM=27036 | CDP Nodes=52274 | Listeners=850 | JSHeap=2.63 MiB
- **Extension Verification**: attrs=`{"data-cgpt-perf-turns":"1","data-cgpt-perf-sidebar":"1","data-cgpt-perf-anim":"1","data-cgpt-perf-scroll":"1","data-cgpt-perf-code":"1"}` | hudPresent=false | extErrors=0 | pageErrors=0

### Preset + HUD (1-5 + realtimeHud ON) (`preset_with_hud`)
- **rAF Frame Pacing**: p50=4.2ms (mean 4.2, p95 4.2) | p95=4.3ms (mean 4.3, p95 4.3) | p99=4.4ms (mean 4.376, p95 4.424) | max=95.8ms (mean 101.367, p95 110.83)
- **Refresh Budget Misses**: >4.18ms (240Hz)=62.72% (mean 62.8, p95 62.99) | >8.33ms (120Hz)=0.81% (mean 0.783, p95 0.855) | >16.67ms (60Hz)=0.45% (mean 0.457, p95 0.477)
- **Main Thread Long Tasks**: count=10 (mean 9.667, p95 10.9) | TBT=197ms (mean 185, p95 208.7) | max=92ms (mean 95.667, p95 105.5)
- **CDP Deltas**: Task=2110.951ms (mean 2072.27, p95 2126.804) | Script=590.027ms (mean 577.666, p95 597.92) | Layout=298.919ms (mean 291.659, p95 305.276) (55x) | RecalcStyle=572.649ms (mean 560.685, p95 576.215) (197x)
- **End Snapshot**: DOM=27037 | CDP Nodes=65152 | Listeners=850 | JSHeap=2.65 MiB
- **Extension Verification**: attrs=`{"data-cgpt-perf-turns":"1","data-cgpt-perf-sidebar":"1","data-cgpt-perf-anim":"1","data-cgpt-perf-scroll":"1","data-cgpt-perf-code":"1"}` | hudPresent=true | extErrors=0 | pageErrors=0

### Live chatgpt.com (Untouched Extension) (`live_chatgpt_with_real_extension`)
- **rAF Frame Pacing**: p50=4.2ms (mean 4.2, p95 4.2) | p95=4.3ms (mean 4.3, p95 4.3) | p99=4.3ms (mean 4.3, p95 4.3) | max=20.8ms (mean 22.233, p95 24.67)
- **Refresh Budget Misses**: >4.18ms (240Hz)=62.02% (mean 61.913, p95 62.155) | >8.33ms (120Hz)=0.03% (mean 0.03, p95 0.03) | >16.67ms (60Hz)=0.03% (mean 0.03, p95 0.03)
- **Main Thread Long Tasks**: count=0 (mean 0, p95 0) | TBT=0ms (mean 0, p95 0) | max=0ms (mean 0, p95 0)
- **CDP Deltas**: Task=469.215ms (mean 475.449, p95 486.619) | Script=59.036ms (mean 52.542, p95 60.061) | Layout=0ms (mean 0, p95 0) (0x) | RecalcStyle=1.899ms (mean 2.03, p95 2.274) (3x)
- **End Snapshot**: DOM=1075 | CDP Nodes=4147 | Listeners=740 | JSHeap=17.21 MiB
- **Extension Verification**: attrs=`{"data-cgpt-perf-turns":"1","data-cgpt-perf-sidebar":"1","data-cgpt-perf-anim":"1","data-cgpt-perf-scroll":"1","data-cgpt-perf-code":"1"}` | hudPresent=false | extErrors=0 | pageErrors=0
