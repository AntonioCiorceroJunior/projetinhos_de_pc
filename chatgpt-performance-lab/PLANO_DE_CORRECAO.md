# Plano de Correção e Mitigação

Todas as intervenções abaixo são **reversíveis**, baseadas em evidências medidas, e **nenhuma alteração permanente foi aplicada ao Windows, ao Registro, aos drivers ou ao perfil pessoal do Brave** durante este diagnóstico.

---

## 1. Solução Imediata (Sem Alterar o Windows): Extensão Local `ChatGPT Performance Guard`

A solução principal para o Brave é a extensão Manifest V3 local criada em [extension/](./extension/README_EXTENSAO.md).

### Garantias de Segurança e Privacidade
- **Permissões mínimas no [manifest.json](./extension/manifest.json):** apenas `"storage"` e `"host_permissions": ["https://chatgpt.com/*"]`.
- **Zero interceptação:** não acessa cookies, tokens, `fetch`, `XHR`, `WebSocket`, histórico nem conteúdo das mensagens.
- **Compatível com `982306.59d361d113.js`:** aplica estilos via atributos `data-cgpt-perf-*` no elemento `<html>` e stylesheet estático, **nunca** modificando `class` ou `style` nos ancestrais (evitando disparar o `MutationObserver` `--puik-portal-zoom`).
- **Não destrutiva:** exclui os 2 últimos turnos ativos (`:not(:nth-last-child(-n+2))`) e qualquer turno com foco ou edição (`:not(:focus-within)` / `textarea` / `contenteditable`) para nunca quebrar geração de texto, upload de arquivos, edição, cópia ou Canvas.

### Como Instalar no Brave
1. Abra `brave://extensions` no Brave.
2. Ative o **Modo do desenvolvedor** (*Developer mode*).
3. Clique em **Carregar sem compactação** (*Load unpacked*).
4. Selecione a pasta `<LAB_DIR>\extension` (subpasta `.\extension` deste laboratório).
5. Fixe o ícone da extensão, abra o popup em `chatgpt.com` e clique em **Modo Performance (Recomendado)** (ou ative cada otimização individualmente para testar uma por vez).

### Controles Individuais Disponíveis no Popup
1. **Virtualização CSS de Turnos (`containTurns`)** — aplica `content-visibility: auto; contain: layout style` em turnos antigos fora da tela.
2. **Isolamento da Barra Lateral (`isolateSidebar`)** — isola itens do histórico (`nav a[href*="/c/"]`, `/g/`) para impedir recálculos em cascata na sidebar durante o streaming.
3. **Redução de Animações e Blur (`reduceAnimations`)** — remove `backdrop-filter: blur(...)`, *shimmer* e transições contínuas na main thread (maior impacto individual observado: **`-72,9%`** em `TaskDuration` e **`-96,5%`** na contagem de `RecalcStyle`).
4. **Estabilização de Rolagem (`stabilizeScroll`)** — força `scroll-behavior: auto`, `overflow-anchor: auto` e `overscroll-behavior-y: contain` no container principal.
5. **Blocos de Código Leves (`slimCodeBlocks`)** — aplica `content-visibility: auto; contain: content` em blocos `<pre>` de turnos anteriores.
6. **HUD de Fluidez em Tempo Real (`realtimeHud`)** — overlay opcional em Shadow DOM exibindo FPS, `rAF` p95/p99, Long Tasks/min, nós DOM e JS Heap.

---

## 2. O Que **NÃO** Fazer (Comprovado pelos Benchmarks)

- **NÃO desative a aceleração gráfica no Brave:** no benchmark controlado (`S2` vs `S1`), `--disable-gpu` dobrou a mediana de frame time (`4,2 ms -> 8,3 ms`), elevou o p95 para `12,5 ms`, disparou quadros `>8,33 ms` de `1,05%` para **`37,45%`** e aumentou o `TBT` em **`+63,6%`** (`258 ms -> 422 ms`).
- **NÃO troque apenas para Chrome/Edge:** o controle em Chrome (`S4`) apresentou comportamento equivalente (`14` Long Tasks, `292 ms` TBT vs `258 ms` no Brave), pois o gargalo está no código JS/DOM do `chatgpt.com`.

---

## 3. Ajustes Opcionais e Reversíveis (Um por Vez, Somente Com Sua Autorização)

Caso deseje testar melhorias complementares no Brave ou no Windows (aplicando **uma alteração por vez** e medindo com o modo `LiveAttach` ou `LiveProcs` antes da próxima):

### 3.1. Teste Isolado no Brave (Sem Alterar o Windows)
1. **Testar sem a extensão `Claude` (`fcoeoabgfenejglbffodgkkbkcdhcgfn`):** ela injeta *content scripts* em `<all_urls>` (incluindo `chatgpt.com`). Desative-a temporariamente em `brave://extensions` e compare. (Nota: o app oficial `ChatGPT.exe` não usa essa extensão e ainda engasga, logo ela é no máximo um fator secundário.)
2. **Testar backend ANGLE OpenGL (`--use-angle=gl`) no Brave:** no benchmark sintético (`S3` vs `S1`), reduziu `TBT` de `258 ms` para `220 ms`, `LongTasks` de `14` para `12` e o pico máximo de `245,8 ms` para `108,4 ms`. Pode ser testado de forma não permanente em `brave://flags/#use-angle` (`OpenGL`) ou em um atalho separado sem tocar no sistema.

### 3.2. Ajustes no Registro do Windows (Requerem Autorização Explícita + Backup Pronto)
Um backup completo do estado atual pode ser salvo em leitura pura em `logs/system-backup/` (gerado localmente via `prepare-system-tweaks.ps1 -Mode Backup`, ignorado no git), por exemplo:
- `GraphicsDrivers-20261201-184431.reg` (`TdrDelay=10`, `TdrLevel=3`, `HwSchMode=1`)
- `Dwm-20261201-184431.reg`
- `PowerPlan-20261201-184431.txt` (`Equilibrado`)

Scripts preparados (não executados) em [scripts/generated-tweaks/](./scripts/generated-tweaks/README.md):
1. **Reativar HAGS (`HwSchMode = 2`)** e/ou **Desativar MPO (`OverlayTestMode = 5`)**: recomendável testar apenas se os engasgos de composição persistirem no setup misto `240 Hz` + `60 Hz`. **Atenção:** `HwSchMode = 1` foi definido originalmente para mitigar o erro `0x887A0005` no *Call of Duty: MWR* (`MWR_Problema_e_Solucoes.txt`); caso reative o HAGS para testar o desktop/Brave, verifique se o jogo continua estável e use `rollback-optional-tweaks.ps1` para reverter imediatamente se necessário.
2. **Testar plano de energia `Alto Desempenho` no Windows** (`powercfg`) e verificar na **NVIDIA App / Painel de Controle NVIDIA** se o **NVIDIA Overlay** pode ser desligado temporariamente para testar impacto no `dwm.exe`.
3. **Medir sessão autenticada real no Brave:** caso queira medir sua conta real (conversa nova vs extensa vs temporária, sidebar aberta vs recolhida), feche o Brave, inicie-o com `--remote-debugging-port=9222` e execute:
   ```powershell
   powershell -ExecutionPolicy Bypass -File ".\scripts\run-benchmark-suite.ps1" -Mode LiveAttach -Port 9222 -DurationSec 60
   ```

---

## 4. Limitação Estrutural (Correção Definitiva pela OpenAI)

A extensão elimina a maior parte do custo de estilo, layout da barra lateral/turnos antigos e animações/blur, mas **não pode alterar** com segurança o JS proprietário minificado da OpenAI (`Micromark`, `Zod safeParse`, reconciliação completa de `h1` e `ProseMirror Selection.collapse`). A correção definitiva para o Brave e para o app oficial `ChatGPT.exe` depende das mudanças listadas em [RELATORIO_SUPORTE_OPENAI.md](./RELATORIO_SUPORTE_OPENAI.md).
