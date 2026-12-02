# ChatGPT Performance Lab

Laboratório de engenharia de performance criado para diagnosticar a causa raiz dos microtravamentos do ChatGPT no Windows 11 (Brave e aplicativo oficial) e validar mitigações objetivas e reversíveis.

## Resumo Executivo

- **Causa raiz primária:** O gargalo está no **frontend web do `chatgpt.com`** (compartilhado tanto pelo Brave `158.1.100.59` quanto pelo aplicativo oficial Windows `ChatGPT.exe`, que executa Chromium embutido `158.0.8127.89` / `CodexBrowser` e **não** WebView2). No trace real de `280,48 s`, **85,11% (`200/235`)** dos fragmentos de streaming precedem imediatamente uma Long Task (`>= 50 ms`) com atraso mediano de `51,06 ms`, somando **`16.020,95 ms` (`74,83%` do tempo ativo da main thread)** em apenas `206` tarefas.
- **Descoberta crítica sobre `403331.d4ee45f908.js`:** Esse bundle contém **React + ReactDOM reconciler + Zod v4**; ele aparece em `205/206` tarefas longas principalmente por conter o *work loop* raiz do React (`ij`/`iW`/`iY`: `12.365,2 ms` Total, `0,31 ms` Self) além de `4.899,52 ms` de Self-Time próprio. O trabalho pesado ocorre em cascata nos bundles a jusante: **Micromark/mdast + decodificação HTML via DOM + ProseMirror `setSelection` (`Selection.collapse`, 109 Forced Layouts)** (`399565.js`), travessia de `mapping` + Zod `safeParse` (`337882.js`), sinais Maitai (`878089.js`), leitura síncrona de layout no scroll (`810303.js` / `731863.js`) e um `MutationObserver` global em todos os ancestrais (`982306.js`, até `258 ms`).
- **Amplificadores locais confirmados:** Monitor primário em `240 Hz` (`4,18 ms/frame` de orçamento) + monitor secundário `60 Hz`, `HwSchMode=1` (HAGS desativado) e MPO ativo no Windows. **Desativar aceleração gráfica no Brave piora gravemente a fluidez** (TBT `+63,6%`, frames `>8,33 ms` sobem de `1,05%` para `37,45%`).
- **Rede descartada:** `chatgpt.com` apresentou TCP `11,58 ms`, TLS `14,69 ms` e TTFB `163,69 ms` (mais rápido que `gemini.google.com` com `769,53 ms`), sem proxy, VPN ou inspeção SSL.
- **Solução entregue:** Extensão Manifest V3 local de permissões mínimas (`storage` + `https://chatgpt.com/*`) em [extension/](./extension/README_EXTENSAO.md), com 6 controles individuais e HUD opcional em Shadow DOM, reduzindo na carga calibrada `Task` em **`-73,9%`**, `RecalcStyle` em **`-39,8%`** (`4.634 -> 176` recálculos) e `TBT` em **`-43,4%`**.

## Estrutura do Laboratório

| Caminho | Finalidade |
| --- | --- |
| [DIAGNOSTICO_TECNICO.md](./DIAGNOSTICO_TECNICO.md) | Auditoria completa de hardware, SO, GPU, rede, CSVs, trace DevTools e benchmarks baseline |
| [ANALISE_CAUSA_RAIZ.md](./ANALISE_CAUSA_RAIZ.md) | Cadeia causal comprovada, revisão do `403331.js`, comparação ChatGPT vs Gemini e amplificadores |
| [PLANO_DE_CORRECAO.md](./PLANO_DE_CORRECAO.md) | Guia de instalação da extensão + ajustes opcionais e reversíveis no Windows/Brave (com backup/rollback) |
| [RESULTADOS_ANTES_DEPOIS.md](./RESULTADOS_ANTES_DEPOIS.md) | Métricas objetivas antes/depois por toggle individual, preset completo, HUD e página real |
| [RELATORIO_SUPORTE_OPENAI.md](./RELATORIO_SUPORTE_OPENAI.md) | Dossiê técnico reproduzível para a equipe de engenharia da OpenAI |
| [extension/](./extension/README_EXTENSAO.md) | Extensão Manifest V3 `ChatGPT Performance Guard` v1.0.0 |
| [scripts/](./scripts/run-benchmark-suite.ps1) | Scripts de análise forense, auditoria read-only, CDP benchmark, coleta ao vivo e backup |
| [reports/](./reports/trace-forensics.md) | Relatórios detalhados gerados pelos scripts (`trace-forensics`, `diag-zip-audit`, `system-audit`, `network-audit`, `benchmark-baseline`, `before-after`) |
| `logs/` | Dados brutos JSON e backups de Registro (`logs/system-backup/`, gerados localmente e ignorados no git) |
| `traces/` | Traces CDP `.json.gz` capturados durante a bateria automatizada (gerados localmente e ignorados no git) |

## Como Executar a Bateria de Testes

O script principal [run-benchmark-suite.ps1](./scripts/run-benchmark-suite.ps1) executa todas as etapas ou modos individuais (requer Node.js `v24+` e PowerShell; nenhuma configuração do Windows é alterada):

```powershell
# Executar auditorias + baseline + antes/depois + processos vivos (3 repeticoes)
powershell -ExecutionPolicy Bypass -File ".\scripts\run-benchmark-suite.ps1" -Mode All -Reps 3

# Apenas re-executar comparacao Antes vs Depois da extensao
powershell -ExecutionPolicy Bypass -File ".\scripts\run-benchmark-suite.ps1" -Mode BeforeAfter -Reps 3

# Apenas auditar trace, CSVs, sistema e rede (somente leitura)
powershell -ExecutionPolicy Bypass -File ".\scripts\run-benchmark-suite.ps1" -Mode Audit

# Medir sessao autenticada real (se o Brave for iniciado com --remote-debugging-port=9222)
powershell -ExecutionPolicy Bypass -File ".\scripts\run-benchmark-suite.ps1" -Mode LiveAttach -Port 9222 -DurationSec 60
```
