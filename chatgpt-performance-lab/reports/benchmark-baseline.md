# CDP Benchmark Baseline Report

- **Generated**: 2026-12-01T21:35:24.818Z
- **Node.js**: v24.22.1
- **Repetitions per scenario**: 3

## Summary Across Scenarios (Median, Mean, P95 Across 3 Reps)

| Scenario | Status | rAF p50 (ms) | rAF p95 (ms) | rAF >4.18ms (%) | rAF >16.67ms (%) | LongTasks | TBT (ms) | MaxTask (ms) | Script / Layout / Style (ms) | DOM Nodes | Heap (MiB) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S1: Synthetic Trace — Brave GPU ON (Default D3D11) | 3/3 ok | 4.2 (mean 4.2, p95 4.2) | 4.3 (mean 4.3, p95 4.3) | 62.08% (mean 62.193, p95 62.467) | 0.56% (mean 0.533, p95 0.578) | 14 (mean 13.667, p95 14) | 258 (mean 300, p95 373.2) | 93 (mean 94.667, p95 100.2) | 597.769 / 272.116 / 880.103 | 27036 (CDP: 75184) | 4.46 |
| S2: Synthetic Trace — Brave GPU OFF (--disable-gpu) | 3/3 ok | 8.3 (mean 8.3, p95 8.3) | 12.5 (mean 12.467, p95 12.5) | 95.17% (mean 95.37, p95 95.98) | 1.48% (mean 1.54, p95 1.696) | 14 (mean 14.667, p95 15.8) | 422 (mean 454.667, p95 540.8) | 107 (mean 107, p95 114.2) | 651.446 / 320.969 / 932.911 | 27036 (CDP: 118692) | 6.73 |
| S3: Synthetic Trace — Brave ANGLE OpenGL (--use-angle=gl) | 3/3 ok | 4.2 (mean 4.2, p95 4.2) | 4.3 (mean 4.3, p95 4.3) | 64.02% (mean 63.69, p95 64.191) | 0.5% (mean 0.497, p95 0.527) | 12 (mean 12, p95 12.9) | 220 (mean 265.333, p95 352.3) | 88 (mean 91.667, p95 101.5) | 535.185 / 257.02 / 875.699 | 27036 (CDP: 107891) | 5.4 |
| S4: Synthetic Trace — Chrome GPU ON (Control) | 3/3 ok | 4.2 (mean 4.2, p95 4.2) | 4.3 (mean 4.3, p95 4.3) | 61.74% (mean 61.797, p95 61.956) | 0.46% (mean 0.47, p95 0.496) | 14 (mean 13.333, p95 14) | 292 (mean 315.333, p95 356.8) | 97 (mean 100.333, p95 107.8) | 154.238 / 275.853 / 915.069 | 27036 (CDP: 83974) | 2.41 |
| S5a: Live chatgpt.com — Brave GPU ON | 3/3 ok | 4.2 (mean 4.2, p95 4.2) | 4.3 (mean 4.3, p95 4.3) | 62.07% (mean 61.847, p95 62.079) | 0.03% (mean 0.03, p95 0.03) | 0 (mean 0, p95 0) | 0 (mean 0, p95 0) | 0 (mean 0, p95 0) | 59.226 / 0 / 2.114 | 1075 (CDP: 4147) | 16.88 |
| S5b: Live chatgpt.com — Brave GPU OFF | 3/3 ok | 4.2 (mean 4.2, p95 4.2) | 4.3 (mean 4.3, p95 4.3) | 62.69% (mean 62.673, p95 62.807) | 0% (mean 0, p95 0) | 0 (mean 0, p95 0) | 0 (mean 0, p95 0) | 0 (mean 0, p95 0) | 57.546 / 0 / 1.935 | 1075 (CDP: 4145) | 16.98 |
| S6: Live gemini.google.com — Brave GPU ON | 3/3 ok | 4.2 (mean 4.2, p95 4.2) | 4.3 (mean 4.3, p95 4.3) | 61.82% (mean 61.957, p95 62.396) | 0% (mean 0.01, p95 0.027) | 0 (mean 0, p95 0) | 0 (mean 0, p95 0) | 0 (mean 0, p95 0) | 54.885 / 2.754 / 639.258 | 485 (CDP: 2200) | 58.83 |

## Detailed Scenario Breakdown

### S1: Synthetic Trace — Brave GPU ON (Default D3D11) (`s1_brave_gpu_on`)
- **Browser**: Chrome/158.0.8127.92 | **GPU Mode**: GPU ON (Default D3D11) | **Target**: `http://127.0.0.1/synthetic-bench.html`
- **rAF Frame Pacing**: p50=4.2ms (mean 4.2, p95 4.2) | p95=4.3ms (mean 4.3, p95 4.3) | p99=8.4ms (mean 8.4, p95 8.4) | max=245.8ms (mean 201.4, p95 249.67)
- **Refresh Budget Misses**: >4.18ms (240Hz)=62.08% (mean 62.193, p95 62.467) | >8.33ms (120Hz)=1.05% (mean 1.057, p95 1.086) | >16.67ms (60Hz)=0.56% (mean 0.533, p95 0.578)
- **Main Thread Long Tasks**: count=14 (mean 13.667, p95 14) | TBT=258ms (mean 300, p95 373.2) | max=93ms (mean 94.667, p95 100.2)
- **CDP Performance Deltas**: Task=7667.673ms (mean 7757.948, p95 8009.354) | Script=597.769ms (mean 638.006, p95 745.078) | Layout=272.116ms (mean 271.741, p95 272.564) (22x) | RecalcStyle=880.103ms (mean 886.218, p95 897.228) (4631x)
- **End Snapshot**: DOM=27036 | CDP Nodes=75184 | Listeners=600 | JSHeap=4.46 MiB
- **Synthetic Chunk Sync Cost**: mean=59.595ms (mean 61.792, p95 65.895) | p95=86.245ms (mean 89.507, p95 98.409)
- **Saved Trace(s)**: `bench-s1_brave_gpu_on-rep1.json.gz` (2381.7 KiB gz)

### S2: Synthetic Trace — Brave GPU OFF (--disable-gpu) (`s2_brave_gpu_off`)
- **Browser**: Chrome/158.0.8127.92 | **GPU Mode**: GPU OFF (--disable-gpu) | **Target**: `http://127.0.0.1/synthetic-bench.html`
- **rAF Frame Pacing**: p50=8.3ms (mean 8.3, p95 8.3) | p95=12.5ms (mean 12.467, p95 12.5) | p99=17.24ms (mean 18.301, p95 20.534) | max=116.7ms (mean 118.033, p95 127.86)
- **Refresh Budget Misses**: >4.18ms (240Hz)=95.17% (mean 95.37, p95 95.98) | >8.33ms (120Hz)=37.45% (mean 37.333, p95 38.602) | >16.67ms (60Hz)=1.48% (mean 1.54, p95 1.696)
- **Main Thread Long Tasks**: count=14 (mean 14.667, p95 15.8) | TBT=422ms (mean 454.667, p95 540.8) | max=107ms (mean 107, p95 114.2)
- **CDP Performance Deltas**: Task=5186.544ms (mean 5289.959, p95 5475.06) | Script=651.446ms (mean 710.65, p95 824.979) | Layout=320.969ms (mean 321.814, p95 335.148) (22x) | RecalcStyle=932.911ms (mean 929.995, p95 937.271) (2532x)
- **End Snapshot**: DOM=27036 | CDP Nodes=118692 | Listeners=600 | JSHeap=6.73 MiB
- **Synthetic Chunk Sync Cost**: mean=68.015ms (mean 70.085, p95 75.031) | p95=105.745ms (mean 103.832, p95 111.941)
- **Saved Trace(s)**: `bench-s2_brave_gpu_off-rep1.json.gz` (1709.5 KiB gz)

### S3: Synthetic Trace — Brave ANGLE OpenGL (--use-angle=gl) (`s3_brave_angle_gl`)
- **Browser**: Chrome/158.0.8127.92 | **GPU Mode**: ANGLE OpenGL (--use-angle=gl) | **Target**: `http://127.0.0.1/synthetic-bench.html`
- **rAF Frame Pacing**: p50=4.2ms (mean 4.2, p95 4.2) | p95=4.3ms (mean 4.3, p95 4.3) | p99=8.3ms (mean 8.3, p95 8.3) | max=108.4ms (mean 118.133, p95 149.62)
- **Refresh Budget Misses**: >4.18ms (240Hz)=64.02% (mean 63.69, p95 64.191) | >8.33ms (120Hz)=0.95% (mean 0.95, p95 0.968) | >16.67ms (60Hz)=0.5% (mean 0.497, p95 0.527)
- **Main Thread Long Tasks**: count=12 (mean 12, p95 12.9) | TBT=220ms (mean 265.333, p95 352.3) | max=88ms (mean 91.667, p95 101.5)
- **CDP Performance Deltas**: Task=7533.395ms (mean 7659.504, p95 7877.208) | Script=535.185ms (mean 581.082, p95 663.319) | Layout=257.02ms (mean 259.802, p95 266.872) (22x) | RecalcStyle=875.699ms (mean 872.704, p95 882.41) (4681x)
- **End Snapshot**: DOM=27036 | CDP Nodes=107891 | Listeners=600 | JSHeap=5.4 MiB
- **Synthetic Chunk Sync Cost**: mean=56.815ms (mean 59.435, p95 64.569) | p95=82.995ms (mean 88.545, p95 99.285)
- **Saved Trace(s)**: `bench-s3_brave_angle_gl-rep1.json.gz` (2426.2 KiB gz)

### S4: Synthetic Trace — Chrome GPU ON (Control) (`s4_chrome_gpu_on`)
- **Browser**: Chrome/158.0.8127.38 | **GPU Mode**: GPU ON (Control) | **Target**: `http://127.0.0.1/synthetic-bench.html`
- **rAF Frame Pacing**: p50=4.2ms (mean 4.2, p95 4.2) | p95=4.3ms (mean 4.3, p95 4.3) | p99=4.3ms (mean 4.3, p95 4.3) | max=254.3ms (mean 220.933, p95 288.05)
- **Refresh Budget Misses**: >4.18ms (240Hz)=61.74% (mean 61.797, p95 61.956) | >8.33ms (120Hz)=0.54% (mean 0.547, p95 0.603) | >16.67ms (60Hz)=0.46% (mean 0.47, p95 0.496)
- **Main Thread Long Tasks**: count=14 (mean 13.333, p95 14) | TBT=292ms (mean 315.333, p95 356.8) | max=97ms (mean 100.333, p95 107.8)
- **CDP Performance Deltas**: Task=7343.148ms (mean 7466.675, p95 7681.758) | Script=154.238ms (mean 194.159, p95 262.981) | Layout=275.853ms (mean 272.941, p95 277.529) (22x) | RecalcStyle=915.069ms (mean 911.589, p95 919.067) (4717x)
- **End Snapshot**: DOM=27036 | CDP Nodes=83974 | Listeners=600 | JSHeap=2.41 MiB
- **Synthetic Chunk Sync Cost**: mean=61.19ms (mean 62.297, p95 64.588) | p95=89.515ms (mean 92.687, p95 100.9)
- **Saved Trace(s)**: `bench-s4_chrome_gpu_on-rep1.json.gz` (2356.5 KiB gz)

### S5a: Live chatgpt.com — Brave GPU ON (`s5a_chatgpt_brave_gpu_on`)
- **Browser**: Chrome/158.0.8127.92 | **GPU Mode**: GPU ON (Default D3D11) | **Target**: `https://chatgpt.com/`
- **rAF Frame Pacing**: p50=4.2ms (mean 4.2, p95 4.2) | p95=4.3ms (mean 4.3, p95 4.3) | p99=4.3ms (mean 4.3, p95 4.3) | max=29.3ms (mean 29.267, p95 32.99)
- **Refresh Budget Misses**: >4.18ms (240Hz)=62.07% (mean 61.847, p95 62.079) | >8.33ms (120Hz)=0.03% (mean 0.03, p95 0.03) | >16.67ms (60Hz)=0.03% (mean 0.03, p95 0.03)
- **Main Thread Long Tasks**: count=0 (mean 0, p95 0) | TBT=0ms (mean 0, p95 0) | max=0ms (mean 0, p95 0)
- **CDP Performance Deltas**: Task=464.991ms (mean 499.96, p95 562.274) | Script=59.226ms (mean 60.999, p95 65.127) | Layout=0ms (mean 0, p95 0) (0x) | RecalcStyle=2.114ms (mean 2.11, p95 2.456) (3x)
- **End Snapshot**: DOM=1075 | CDP Nodes=4147 | Listeners=740 | JSHeap=16.88 MiB
- **Saved Trace(s)**: `bench-s5a_chatgpt_brave_gpu_on-rep1.json.gz` (1258.6 KiB gz)

### S5b: Live chatgpt.com — Brave GPU OFF (`s5b_chatgpt_brave_gpu_off`)
- **Browser**: Chrome/158.0.8127.92 | **GPU Mode**: GPU OFF (--disable-gpu) | **Target**: `https://chatgpt.com/`
- **rAF Frame Pacing**: p50=4.2ms (mean 4.2, p95 4.2) | p95=4.3ms (mean 4.3, p95 4.3) | p99=4.3ms (mean 4.3, p95 4.3) | max=4.4ms (mean 4.367, p95 4.4)
- **Refresh Budget Misses**: >4.18ms (240Hz)=62.69% (mean 62.673, p95 62.807) | >8.33ms (120Hz)=0% (mean 0, p95 0) | >16.67ms (60Hz)=0% (mean 0, p95 0)
- **Main Thread Long Tasks**: count=0 (mean 0, p95 0) | TBT=0ms (mean 0, p95 0) | max=0ms (mean 0, p95 0)
- **CDP Performance Deltas**: Task=447.164ms (mean 473.551, p95 524.807) | Script=57.546ms (mean 58.961, p95 61.854) | Layout=0ms (mean 0, p95 0) (0x) | RecalcStyle=1.935ms (mean 1.953, p95 2.098) (3x)
- **End Snapshot**: DOM=1075 | CDP Nodes=4145 | Listeners=738 | JSHeap=16.98 MiB
- **Saved Trace(s)**: `bench-s5b_chatgpt_brave_gpu_off-rep1.json.gz` (1250.9 KiB gz)

### S6: Live gemini.google.com — Brave GPU ON (`s6_gemini_brave_gpu_on`)
- **Browser**: Chrome/158.0.8127.92 | **GPU Mode**: GPU ON (Default D3D11) | **Target**: `https://gemini.google.com/`
- **rAF Frame Pacing**: p50=4.2ms (mean 4.2, p95 4.2) | p95=4.3ms (mean 4.3, p95 4.3) | p99=4.3ms (mean 4.3, p95 4.3) | max=16.5ms (mean 15.3, p95 24.06)
- **Refresh Budget Misses**: >4.18ms (240Hz)=61.82% (mean 61.957, p95 62.396) | >8.33ms (120Hz)=0.03% (mean 0.02, p95 0.03) | >16.67ms (60Hz)=0% (mean 0.01, p95 0.027)
- **Main Thread Long Tasks**: count=0 (mean 0, p95 0) | TBT=0ms (mean 0, p95 0) | max=0ms (mean 0, p95 0)
- **CDP Performance Deltas**: Task=1865.644ms (mean 1901.236, p95 1989.921) | Script=54.885ms (mean 58.198, p95 64.412) | Layout=2.754ms (mean 2.766, p95 2.852) (12x) | RecalcStyle=639.258ms (mean 632.251, p95 643.139) (3614x)
- **End Snapshot**: DOM=485 | CDP Nodes=2200 | Listeners=627 | JSHeap=58.83 MiB
- **Saved Trace(s)**: `bench-s6_gemini_brave_gpu_on-rep1.json.gz` (2034.3 KiB gz)
