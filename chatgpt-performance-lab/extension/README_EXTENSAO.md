# ChatGPT Performance Guard (Manifest V3)

Extensão MV3 local, segura e 100% reversível para reduzir custo de `RecalcStyle`, `Layout`, `Paint`, compositing de `backdrop-filter`/animações e instabilidade de rolagem em conversas longas no `chatgpt.com`.

---

## 1. Como instalar no Brave

1. Abra o Brave e acesse `brave://extensions`.
2. No canto superior direito, ative **Modo do desenvolvedor** (*Developer mode*).
3. Clique em **Carregar sem compactação** (*Load unpacked*).
4. Selecione a pasta:
   `<LAB_DIR>\extension` (esta pasta `extension/`)
5. (Opcional) Fixe o ícone da extensão na barra de ferramentas para alternar os modos rapidamente.

---

## 2. Controles disponíveis no Popup

### Botões rápidos
- **Modo Performance (Recomendado)**: ativa os 5 controles de otimização CSS (`containTurns`, `isolateSidebar`, `reduceAnimations`, `stabilizeScroll`, `slimCodeBlocks`) e mantém o HUD desligado (`realtimeHud: false`) para zero overhead.
- **Restaurar Padrão (Tudo OFF)**: desativa todos os 6 controles imediatamente (estado idêntico ao site sem otimizações).

### Controles individuais
1. **Conter turnos fora da tela (`containTurns`)** — `data-cgpt-perf-turns="1"`
   - Aplica `content-visibility: auto; contain-intrinsic-size: auto 320px; contain: layout style;` em turnos antigos (`article[data-testid^="conversation-turn-"]`, `[data-turn-key]`, `.bench-turn`).
   - **Proteção explícita**: exclui os 2 últimos turnos (`:not(:nth-last-child(-n+2))`), qualquer turno com foco (`:not(:focus-within)`) e qualquer turno em edição (`:not(:has(textarea, [contenteditable="true"]))`), evitando cortar o streaming ativo ou caixas de edição.
2. **Isolar barra lateral (`isolateSidebar`)** — `data-cgpt-perf-sidebar="1"`
   - Aplica `content-visibility: auto; contain-intrinsic-size: auto 36px; contain: layout style paint;` nos links do histórico (`nav a[href*="/c/"]`, `nav a[href*="/g/"]`, `.bench-sidebar-item`).
3. **Reduzir animações e blur (`reduceAnimations`)** — `data-cgpt-perf-anim="1"`
   - Remove `backdrop-filter: blur(...)` pesado em cabeçalhos, sidebar e composer, desativa efeitos decorativos (`shimmer`/`pulse`/`.ambient-orb`) e encurta transições/animações não essenciais para `0.001ms` em `main`, `nav` e `aside`.
4. **Estabilizar rolagem (`stabilizeScroll`)** — `data-cgpt-perf-scroll="1"`
   - Define `scroll-behavior: auto !important; overflow-anchor: auto; overscroll-behavior-y: contain;` nos containers de scroll (`main`, `[data-scroll-root]`, `.bench-scroll`, containers `overflow-y-auto`).
5. **Otimizar blocos de código (`slimCodeBlocks`)** — `data-cgpt-perf-code="1"`
   - Aplica `content-visibility: auto; contain-intrinsic-size: auto 220px; contain: content;` a elementos `<pre>` dentro de turnos antigos (fora dos 2 últimos turnos e fora de foco/edição).
6. **HUD de telemetria local (`realtimeHud`)** — OFF por padrão
   - Renderiza um painel discreto dentro de um **Shadow DOM isolado** (`#cgpt-perf-guard-hud-host`) exibindo FPS em tempo real, `rAF` p95/p99, Long Tasks/min (`PerformanceObserver`), contagem de nós DOM (atualizada apenas a cada `1000ms`) e JS Heap (`performance.memory`).
   - Ao desligar o toggle, o `PerformanceObserver`, o loop `requestAnimationFrame`, o `setInterval` e o elemento host são destruídos imediatamente.

---

## 3. Nota técnica de engenharia (`MutationObserver` de `982306.js`)

Na análise forense de trace do `chatgpt.com`, o módulo `982306.59d361d113.js` anexa um `MutationObserver` com `attributeFilter: ["class", "style"]` em todos os ancestrais de portais (incluindo `<html>`).  
Por isso, a extensão **nunca modifica `class` ou `style` em `<html>`** — todos os ajustes de CSS são ativados exclusivamente via atributos `data-cgpt-perf-*` em `document.documentElement`.

---

## 4. Auditoria de permissões e privacidade

No arquivo `manifest.json`:
- `"manifest_version": 3`
- `"permissions": ["storage"]` — apenas para salvar o estado dos 6 toggles localmente via `chrome.storage.local`.
- `"host_permissions": ["https://chatgpt.com/*"]` — restrito exclusivamente a `chatgpt.com`.
- `"content_scripts[0].matches": ["https://chatgpt.com/*"]` — injeta apenas `styles.css` e `content.js` em `document_idle`.

A extensão **não**:
- lê cookies, tokens ou cabeçalhos HTTP;
- intercepta `fetch`, `XMLHttpRequest` ou `WebSocket`;
- lê ou envia texto de conversas;
- faz qualquer requisição de rede externa;
- altera o comportamento interno do React, ProseMirror, Zod ou Micromark (otimizações de JS de streaming continuam dependendo do bundle proprietário da OpenAI).

---

## 5. Como desativar ou remover

- **Temporariamente**: abra o popup da extensão e clique em **Restaurar Padrão (Tudo OFF)**.
- **Permanentemente**: acesse `brave://extensions`, localize **ChatGPT Performance Guard** e clique em **Remover** (*Remove*), ou desative o switch da extensão.
