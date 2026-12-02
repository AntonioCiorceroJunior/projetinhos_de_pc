# Resultados Antes e Depois

Todos os números abaixo foram obtidos com [cdp-benchmark.mjs](./scripts/cdp-benchmark.mjs) no Brave (`Chrome/158.0.8127.92`, GPU ON D3D11), com **3 repetições por cenário** e **carga JavaScript 100% idêntica** entre Baseline e Extensão (sem atalhos artificiais de JS).

Fontes: `logs/benchmark-baseline.json` e `logs/before-after.json` (gerados localmente, ignorados no git), [benchmark-baseline.md](./reports/benchmark-baseline.md) e [before-after.md](./reports/before-after.md).

---

## 1. Impacto da Extensão `ChatGPT Performance Guard` (Medianas de 3 Repetições)

| Configuração Testada | Task Total (ms / Δ) | RecalcStyle (ms / Contagem) | Layout (ms / Contagem) | LongTasks | TBT (ms / Δ) | rAF p99 (ms) | rAF >8,33ms (%) | Heap (MiB) | Erros Ext/Console |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Baseline (Extensão OFF)** | `8.233,45` | `925,75` (`4.634x`) | `288,55` (`22x`) | `15` | `320` | `8,40` | `1,23%` | `4,90` | `0 / 0` |
| **Apenas `containTurns` ON** | `6.925,59` (**`-15,9%`**) | `664,26` (**`-28,2%`**, `4.693x`) | `280,32` (`-2,9%`, `23x`) | **`9`** | **`156`** (**`-51,3%`**) | `8,40` | `1,13%` | `3,35` | `0 / 0` |
| **Apenas `isolateSidebar` ON** | `5.994,75` (**`-27,2%`**) | `935,21` (`+1,0%`, `4.721x`) | `260,25` (`-9,8%`, `33x`) | `13` | `277` (`-13,4%`) | `8,40` | `1,15%` | `6,08` | `0 / 0` |
| **Apenas `reduceAnimations` ON** | `2.229,21` (**`-72,9%`**) | `868,08` (`-6,2%`, **`164x`**) | `280,72` (`-2,7%`, `22x`) | `15` | `361` (`+12,8%`) | **`4,40`** | **`0,69%`** | `5,29` | `0 / 0` |
| **Apenas `stabilizeScroll` ON** | `7.936,74` (`-3,6%`) | `936,85` (`+1,2%`, `4.712x`) | `270,81` (`-6,1%`, `22x`) | `13` | `317` (`-0,9%`) | `8,45` | `1,27%` | `3,38` | `0 / 0` |
| **Preset: Modo Performance (1–5 ON)** | **`2.152,41`** (**`-73,9%`**) | **`557,66`** (**`-39,8%`**, **`176x`**) | `288,84` (`+0,1%`, `34x`) | **`10`** | **`181`** (**`-43,4%`**) | `11,58` | `1,13%` | **`2,63`** | `0 / 0` |
| **Preset + HUD (`realtimeHud` ON)** | **`2.110,95`** (**`-74,4%`**) | `572,65` (**`-38,1%`**, `197x`) | `298,92` (`+3,6%`, `55x`) | **`10`** | **`197`** (**`-38,4%`**) | **`4,40`** | **`0,81%`** | **`2,65`** | `0 / 0` |

### Leituras Técnicas Importantes
1. **Isolamento de cada otimização:**
   - `reduceAnimations` elimina `96,5%` da frequência de recálculos de estilo contínuos (`4.634 -> 164` eventos) e corta `TaskDuration` em `72,9%`, reduzindo `rAF p99` de `8,40 ms` para `4,40 ms` e frames `>8,33 ms` de `1,23%` para `0,69%`.
   - `containTurns` corta o `TBT` pela metade (**`-51,3%`**, `320 -> 156 ms`), reduz Long Tasks de `15` para `9` e `RecalcStyle` em `-28,2%`.
   - `isolateSidebar` reduz `TaskDuration` em `-27,2%` e `Layout` em `-9,8%`.
   - O **Preset Completo (1–5)** combina os ganhos: `-73,9%` em `TaskDuration`, `-39,8%` em `RecalcStyle`, `-43,4%` em `TBT`, `-46,3%` em `JSHeap` (`4,90 -> 2,63 MiB`), mantendo **`ZoomChecks = 20`** (idêntico ao baseline — confirmando que a extensão **não** dispara o `MutationObserver` de `982306.js`).
2. **Custo da HUD opcional em Shadow DOM (`preset_with_hud` vs `preset_performance`):**
   - Impacto residual mínimo: `Layout +3,5%` (`288,84 -> 298,92 ms`), `RecalcStyle +2,7%` (`557,66 -> 572,65 ms`), `TaskDuration` até menor (`2.110,95 ms`), com `0` erros e renderização confirmada no `#cgpt-perf-guard-hud-host`.

---

## 2. Verificação Direta da Extensão Real em `https://chatgpt.com/` (Sem Modificações)

- **Extensão testada:** Pasta de produção intacta `./extension` (`3/3` execuções com sucesso no Brave GPU ON).
- **Erros:** `0` erros de extensão, `0` erros no console da página, `0` erros de log do navegador.
- **Atributos injetados em `<html>`:** `{"data-cgpt-perf-turns":"1","data-cgpt-perf-sidebar":"1","data-cgpt-perf-anim":"1","data-cgpt-perf-scroll":"1","data-cgpt-perf-code":"1"}`.
- **`class` e `style` da raiz:** `style=""` e lista original de classes intacta (não disparando `982306.js`).
- **Métricas observadas na página inicial (mediana):** `rAF p50 = 4,2 ms`, `rAF p95 = 4,3 ms`, `rAF p99 = 4,3 ms`, `LongTasks = 0`, `TBT = 0 ms`, `DOM = 1.075` (`4.147` nós CDP), `Heap = 17,21 MiB`.

---

## 3. Comparação de Navegador e GPU (Baseline Controlado, 3 Repetições)

| Cenário (`synthetic-bench.html`) | rAF p50 / p95 / p99 (ms) | rAF >8,33ms (%) | LongTasks | TBT (ms) | Máx Task (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Brave GPU ON (Default D3D11) | `4,2 / 4,3 / 8,4` | `1,05%` | `14` | `258` | `93` |
| **Brave GPU OFF (`--disable-gpu`)** | **`8,3 / 12,5 / 17,24`** | **`37,45%`** | `14` | **`422`** | **`107`** |
| Brave ANGLE OpenGL (`--use-angle=gl`) | `4,2 / 4,3 / 8,3` | `0,95%` | `12` | `220` | `88` |
| Chrome GPU ON (Controle) | `4,2 / 4,3 / 4,3` | `0,54%` | `14` | `292` | `97` |

**Nota de escopo honesto:** A extensão local mitiga com sucesso os custos de estilo, composição, animações e DOM fora da tela (~74% da sobrecarga de tarefas sintéticas de render/estilo), mas o trabalho JavaScript síncrono dentro dos bundles proprietários da OpenAI (re-tokenização Micromark, validação Zod em cada update, reconciliação do componente raiz da thread e `ProseMirror Selection.collapse`) exige correção no próprio código do `chatgpt.com`.
