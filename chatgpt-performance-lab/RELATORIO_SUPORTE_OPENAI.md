# Relatório Técnico Reproduzível para Engenharia / Suporte da OpenAI

## 1. Sumário do Problema

Usuários em Windows 11 com hardware de alto desempenho (AMD Ryzen 7 9800X3D, NVIDIA RTX 3060, monitor `240 Hz` / `239 Hz` WMI) enfrentam **microtravamentos visuais severos durante o streaming de respostas** tanto no **Brave (`158.1.100.59`)** quanto no **aplicativo oficial Windows (`OpenAI.Codex` v`26.1120.6357.0` / `ChatGPT.exe`, runtime Chromium `158.0.8127.89`)**.

O problema não é causado por rede (`chatgpt.com` HTTP/2 TTFB mediano `163,69 ms`, TCP `11,58 ms`, 0 erros), driver/GPU (`GPUTask` p50 `0,20 ms`, máx `4,84 ms`) nem falta de CPU/RAM. Trata-se de **bloqueios recorrentes da main thread (`50–258 ms`) disparados na chegada dos fragmentos de streaming** combinados com **Forced Synchronous Reflows** e **animações contínuas na main thread**.

---

## 2. Evidências Quantitativas de Trace (`Trace-20261201T175425.json.gz`, 280,48 s)

- **Ambiente da captura:** Renderer PID `24104` (`CrRendererMain` TID `19704`), `hostDPR: 1.5`, `1.034.701` eventos totais.
- **Concentração extrema em Long Tasks:** De `26.904` `RunTask`s (`21.409,14 ms`), apenas **`206` Long Tasks (`0,766%`)** consomem **`16.020,95 ms` (`74,83%`)** do tempo total da main thread (máx `442,43 ms`, #2 `258,04 ms`, #3 `225,50 ms`, #4 `134,03 ms`).
- **Correlação direta chunk -> Long Task:** Na requisição de streaming `24104.3708` (`235` eventos `ResourceReceivedData` ao longo de `279,85 s`, `112` pacotes ~`18 KB`, intervalo mediano `958,54 ms`), **`200 / 235` (`85,11%`)** precedem imediatamente o início de uma Long Task em `0–100 ms` (lag mediano **`51,064 ms`**, vs `18,84%` de probabilidade aleatória basal).
- **Pipeline de quadros e animações:** `PipelineReporter` (Host `2`, `3.273` quadros) reporta **`100%` dos quadros com `has_main_animation: true`**, `0` com `has_compositor_animation`, **`877` quadros `STATE_DROPPED`** e `878` eventos `DroppedFrame` (`858` parciais). Em telas de `240 Hz` (`4,18 ms/frame`), tarefas de `100–258 ms` descartam dezenas de quadros consecutivos.
- **Allocation Churn:** Entre `186,67 s` e `269,74 s`, o heap JS subiu de `305,9 MiB` para **`935,87 MiB`** (`21.565` nós DOM, `10.588` event listeners) antes que `MajorGC #11` (`27,21 ms`) liberasse **`615,13 MiB`** de uma só vez.

---

## 3. Hotspots Exatos Identificados nos Bundles (`startup-v2/optimized/assets/*`)

Localizações exatas observadas no `ProfileChunk` (`24104:0x1`, 0-based `line:col`) e nas pilhas de `Layout` / `UpdateLayoutTree`:

1. **ProseMirror `ViewDesc.setSelection` -> `Selection.collapse` forçando Reflow Síncrono:**
   - `399565.e75d2fb35c.js:60:160904` (`setSelection`) chamando `Selection.prototype.collapse`: **`853,27 ms` de Self-Time** em `109` Long Tasks (dominando os ranks #6 a #12 entre `100,9 ms` e `109,5 ms`).
   - Responsável por **`109 / 137` (`664,59 ms`) de todos os `Layout`s** do trace (100% Forced Synchronous Layout com `stackTrace`) e `109` `UpdateLayoutTree`s (`139,06 ms`).
2. **`MutationObserver` global em todos os ancestrais atualizando `--puik-portal-zoom`:**
   - `982306.59d361d113.js:2:10253` (função `a` dentro do componente `l`): itera `for (let a = v; null != a; a = a.parentElement) b.observe(a, {attributes: true, attributeFilter: ["class", "style"]})` e lê `v.currentCSSZoom`, causando **`368,19 ms` de Self-Time** e dominando as **Long Tasks #2 (`258,04 ms`) e #3 (`225,50 ms`)**.
3. **Leituras síncronas de geometria/estilo durante scroll/streaming:**
   - `810303.793bf1352d.js:1:25950` (`aj`): dispara **`112` `UpdateLayoutTree`s forçados** lendo `a.clientHeight <= 0` após mutação.
   - `731863.54a461df47.js:1:246650` e `1:254956`: lê `getBoundingClientRect()` em `[data-turn-key]` / `data-thread-reading-passage` e percorre `composedPath()` chamando `getComputedStyle(f)` + `scrollHeight - clientHeight`.
4. **Re-parsing Micromark/mdast + decodificação HTML via DOM:**
   - `399565.e75d2fb35c.js`: `2.944,18 ms` Self-Time (`4.271,38 ms` Total) em tokenização Markdown (`at`, `write`, `consume`, `b.constructs`) + **`444,65 ms` Self** apenas em `cxUs` (`46:146364`) criando um `document.createElement("i")` e atribuindo `d.innerHTML = "&" + a + ";"` repetidamente.
5. **Travessia completa de `mapping`, validação Zod repetida e re-renderização na raiz:**
   - `337882.4d01d363ce.js`: `2.270,80 ms` Self / `7.990,78 ms` Total (`mapping` traversal `32:171112`, `Zod safeParse` em metadados `30:290650`, `aO`/`renderedTurns` `27:288337`).
   - `403331.d4ee45f908.js`: React reconciler + Zod v4 (`4.899,52 ms` Self / `15.386,42 ms` Total, `ij`/`iW`/`iY` em `205/206` Long Tasks).
   - `116124.92fc9930ca.js:0:190768` (`h1`): `6.129,85 ms` Total-Time no componente raiz da conversa.
   - `878089.dc4a9c099c.js`: `1.412,58 ms` Self em propagação de sinais Maitai + `useSyncExternalStore`.

---

## 4. Recomendações de Engenharia para a OpenAI

1. **Mover parsing Markdown (`Micromark/mdast`) e decodificação de entidades HTML para Web Worker** (e substituir `element.innerHTML` por tabela de mapeamento pura em JS, eliminando parsing HTML no DOM para cada entidade).
2. **Batching / coalescimento de chunks por `requestAnimationFrame` e virtualização real dos turnos antigos:** evitar re-percorrer `mapping` e re-validar Zod `safeParse` para mensagens antigas já concluídas a cada token novo; memorizar por ID de turno imutável.
3. **Eliminar Forced Synchronous Layouts:**
   - Não chamar `ProseMirror setSelection` / `Selection.collapse` durante streaming ou quando a seleção não mudou.
   - Trocar leituras diretas de `clientHeight` / `getBoundingClientRect()` / `getComputedStyle()` pós-mutação (`810303.js`, `731863.js`) por `ResizeObserver` / leitura em fase separada pré-escrita.
4. **Substituir o `MutationObserver` ancestral de `--puik-portal-zoom` (`982306.js`):** observar `class`/`style` em todos os pais até `<html>` amplifica qualquer mutação de estilo na página; usar `ResizeObserver` direcionado ou cálculo sob demanda ao abrir o portal.
5. **Transferir animações de streaming para o compositor** (`transform` / `opacity` com `will-change`, evitando `has_main_animation: true` em `100%` dos frames) e aplicar `content-visibility: auto; contain: layout style` nativamente nos turnos históricos fora da tela.

---

## 5. Como Reproduzir

Os scripts de auditoria e o benchmark controlado estão em `./scripts/`:
- `node analyze-trace.mjs <trace.json.gz>` reproduz integralmente todas as tabelas de `ProfileChunk`, `LongTask`, `Layout`, `PipelineReporter` e `ResourceReceivedData`.
- `node cdp-benchmark.mjs --before-after --reps 3` demonstra que apenas o isolamento CSS da barra lateral/turnos e a redução de animações cortam `TaskDuration` em `73,9%` e `RecalcStyle` em `39,8%` na carga calibrada, restando o trabalho JS síncrono citado na Seção 3 como causa residual proprietária.
