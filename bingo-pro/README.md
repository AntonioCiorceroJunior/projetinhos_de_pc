# Bingo Pro

Estúdio de bingo de 75 bolas com globo 3D, narração em português, prêmios por rodada e painel para segunda tela. A conferência usa a câmera ou o quadro dos números sorteados. Em uma foto com mais de uma cartela, selecione a área de uma cartela por vez.

## Executar

Requer Node.js 22.12 ou superior. Para leitura offline de cartelas, use macOS com as ferramentas de linha de comando do Xcode.

```sh
npm ci
mkdir -p server/bin
swiftc -O server/card_ocr.swift -o server/bin/card-ocr
swiftc -O server/room_vision.swift -o server/bin/room-vision
npm run build
npm start
```

Abra o operador em `http://127.0.0.1:4173` e o painel em `http://127.0.0.1:4173/tv`.

Para gerar a janela nativa do macOS, execute `bash launcher/build_macos_app.sh` após a compilação. Abra `dist/Bingo Pro.app`. Gere o aplicativo novamente se mover a pasta do projeto.

## Voz e modelos opcionais

Sem áudios gravados, a narração pode usar o sintetizador do macOS ou do navegador. Para habilitar Piper e comandos offline via Vosk no aplicativo nativo:

1. Crie `.venv` com `python3 -m venv .venv` e instale `piper-tts` e `vosk` nela.
2. Instale a voz Piper `pt_BR-faber-medium` e seu JSON de configuração em `models/piper/`.
3. Extraia o modelo Vosk `vosk-model-small-pt-0.3` em `models/vosk-model-small-pt-0.3/`.
4. Para os recursos opcionais de IA, configure um Ollama local e selecione um modelo compatível no Bingo.

Os scripts de geração de áudio em `scripts/` usam o pacote `edge-tts` e conexão com a internet durante a geração. Modelos, áudios gerados, executáveis, dependências instaladas e dados de partidas não fazem parte do repositório.

## Verificar

```sh
npm run typecheck
node --import tsx --test server/cardLayout.test.ts
```
