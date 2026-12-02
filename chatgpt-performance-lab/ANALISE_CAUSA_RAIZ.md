# Análise de Causa Raiz

## 1. Cadeia Causal Comprovada

```mermaid
flowchart TD
    A["Chunk de Streaming chega (ResourceReceivedData 24104.3708, ~18 KB a cada ~959 ms)"] --> B["85,11% (200/235) disparam Long Task em ~51,06 ms"]
    B --> C["Maitai Signals (878089.js) + Travessia mapping + Zod safeParse (337882.js / 403331.js)"]
    C --> D["React Root Thread h1 (116124.js) + Reconciler (403331.js) sem virtualizacao real"]
    D --> E["Micromark/mdast + HTML entity decode via DOM (399565.js)"]
    E --> F["Forced Synchronous Reflows: ProseMirror Selection.collapse (109x), 810303.js clientHeight (112x), 731863.js getBoundingClientRect"]
    D --> G["982306.js MutationObserver em todos ancestrais (--puik-portal-zoom, ate 258 ms)"]
    F --> H["Main Thread bloqueada 50-442 ms (74,83% do tempo em 206 tarefas)"]
    G --> H
    H --> I["Estouro do orcamento 239 Hz (4,18 ms) + 100% frames c/ main_animation -> 878 DroppedFrames"]
```

## 2. Explicação dos Sintomas Observados pelo Usuário

| Sintoma Relatado | Explicação Técnica Comprovada |
| --- | --- |
| **Acontece no Brave E no app oficial para Windows** | Ambos rodam **Chromium + o mesmo frontend web do `chatgpt.com`**: Brave (`158.1.100.59`) e `ChatGPT.exe` (`OpenAI.Codex`, Chromium `158.0.8127.89` / `CodexBrowser` — e não WebView2). |
| **Conversas novas e curtas já engasgam** | Mesmo em sessões sem mensagem (`1.075` nós DOM no shell inicial vs `485` no Gemini) e após poucos turnos, cada chunk executa validação Zod (`safeParse`), sinais Maitai, re-parsing Micromark e `ProseMirror Selection.collapse` (`~101–109 ms` por ciclo) + `MutationObserver` global (`982306.js`) e `has_main_animation: true` em `100%` dos quadros. |
| **Conversas extensas agravam o comportamento** | O trace mostra ~`20.929` nós DOM, `~7.673–10.588` listeners e travessia/reconciliação do `mapping` em `337882.js` + `h1` em `116124.js` proporcional ao tamanho da conversa, além de `~80s` de acúmulo de heap (`305 -> 932 MiB`) até um `MajorGC`. |
| **Sem autenticação é mais rápido, mas ainda engasga** | Sem histórico/projetos carregados na barra lateral e sem árvore extensa de turnos, o custo de `mapping` e DOM é menor, mas o pipeline de streaming (React + Micromark + animações na main thread + reflows) permanece o mesmo. |
| **Gemini no mesmo Brave é consideravelmente mais fluido** | Apesar de usar mais CPU por núcleo (`67,52%`) e mais GPU 3D (`36%`), o Gemini mantém carga inicial de DOM menor (`485` vs `1.075` elementos) e entrega quadros sem rajadas de Long Tasks bloqueando a main thread por `100–442 ms` em cima de `Forced Reflow`. |

## 3. Revisão Crítica das Hipóteses Preliminares

1. **Atribuição a `403331.d4ee45f908.js` (Parcialmente Refutada / Esclarecida):**
   - A análise anterior culpava `403331.js` por aparecer em `203/206` tarefas. Nossa reprodução exata mostra que ele toca **`205/206` Long Tasks (`15.386,42 ms` Total-Time)** porque **ele é o próprio React + ReactDOM + Zod v4** (`ij`/`iW`/`iY` = loop raiz do React com `12.365,2 ms` Total e apenas `0,31 ms` Self). Os verdadeiros culpados a jusante são `399565.js` (`2.944 ms` Self), `337882.js` (`2.271 ms` Self), `878089.js` (`1.413 ms` Self), `982306.js` (`371 ms` Self) e o `403331.js` próprio apenas em `4.899,5 ms` Self (reconciliação Fiber + Zod `_zod.parse`).
2. **Requisição de `235` chunks (`24104.3708`):**
   - Embora a URL não conste no trace porque a conexão abriu antes do início da captura, sua cadência (`279,85 s`, `112` chunks `~18 KB`, intervalo mediano `958,5 ms`) e sua correlação temporal (**`200/235` precedem uma Long Task em `51 ms` medianos**) confirmam tratar-se do fluxo contínuo que alimenta as atualizações de estado e re-renderização na aba.
3. **Vazamento de Memória (`314 -> 932 -> 412 MiB`):**
   - **Refutado como vazamento permanente:** trata-se de *allocation churn* transitório que o V8/Blink acumulou entre `186,67 s` e `269,74 s` até disparar `MajorGC #11` (`27,21 ms`), que devolveu `615,13 MiB` imediatamente.
4. **Driver NVIDIA `621.40` / `nvlddmkm` 153 / Rede:**
   - **Descartados como causa primária:** `GPUTask` leva `0,20 ms` medianos (`4,84 ms` máx), não houve erros de driver ou quedas de rede durante o trace, e `chatgpt.com` tem latência de transporte melhor que `gemini.google.com`.

## 4. Amplificadores Locais Identificados

Mesmo sendo um problema originado no frontend do ChatGPT, três fatores locais amplificam a percepção de engasgo:
1. **Monitor a `240 Hz` (`239 Hz` WMI) + Monitor secundário a `60 Hz`:** reduz o orçamento de quadro de `16,67 ms` para **`4,18 ms`** (qualquer tarefa de `5–49 ms` já perde 1 a 11 atualizações de tela) e expõe o DWM/MPO a dessincronização entre taxas diferentes.
2. **HAGS desativado (`HwSchMode = 1`):** herdado de `MWR_Problema_e_Solucoes.txt`, mantém o agendamento de GPU legado via CPU/DWM.
3. **Extensão `Claude` (`<all_urls>`) no Brave:** injeta *content scripts* em todas as páginas (embora o app oficial `ChatGPT.exe` prove que o engasgo existe mesmo sem ela).
