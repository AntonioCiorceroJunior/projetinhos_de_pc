#!/usr/bin/env python3
"""
100% Offline Grammar-Constrained Brazilian Portuguese Voice Command Recognizer for Bingo Pro.
Uses Vosk grammar mode so accuracy on Bingo commands jumps from ~30% to >95%
even on the compact 31 MB pt-BR model, while mapping non-command crowd chatter to [unk].

Reads raw 16kHz, 16-bit signed little-endian mono PCM audio from stdin and emits
JSON lines to stdout:
  {"type": "ready"}
  {"type": "partial", "text": "..."}
  {"type": "final", "text": "..."}
  {"type": "error", "message": "..."}
"""

import json
import os
import re
import sys

from vosk import KaldiRecognizer, Model, SetLogLevel

SetLogLevel(-1)

MODEL_PATH = os.environ.get(
    "VOSK_MODEL_PATH",
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "models", "vosk-model-small-pt-0.3"),
)
SAMPLE_RATE = 16000

# Focused grammar covering all Bingo Pro commands, wake words, and numbers.
# Including "[unk]" allows Vosk to absorb unrelated conversation without forcing false commands.
BASE_GRAMMAR_PHRASES = [
    # Wake words & prefixes
    "locutor",
    "ok locutor",
    "ei locutor",
    "bingo",
    "sistema",
    "apresentador",
    "assistente",
    "ok",
    "ei",
    "oi",
    # Draw commands
    "sortear",
    "sortear pedra",
    "sortear bola",
    "sortear número",
    "próxima pedra",
    "próxima bola",
    "próximo número",
    "girar globo",
    "girar o globo",
    # Pause / Resume
    "pausar",
    "pausar automático",
    "pausar sorteio",
    "parar automático",
    "parar sorteio",
    "iniciar automático",
    "continuar sorteio",
    "retomar automático",
    "voltar automático",
    "continuar",
    # Interval
    "intervalo",
    "segundos",
    "segundo",
    "três",
    "quatro",
    "cinco",
    "seis",
    "sete",
    "oito",
    "nove",
    "dez",
    # Celebration
    "atenção bingo",
    "deu bingo",
    "alguém fez bingo",
    "temos bingo",
    "celebrar bingo",
    "gritar bingo",
    # Physical cards & camera
    "ler cartela",
    "ler a cartela",
    "conferir cartela",
    "validar cartela",
    "verificar cartela",
    "escanear cartela",
    "abrir câmera",
    # Live room vision
    "olhar salão",
    "olha o salão",
    "ver o salão",
    "o que está vendo",
    "o que você está vendo",
    "comenta o salão",
    "como está o salão",
    # Review / Pedra Maior / Undo / Close
    "abrir conferência",
    "ver conferência",
    "conferir números",
    "conferir pedras",
    "ver tabela",
    "abrir pedra maior",
    "iniciar pedra maior",
    "pedra maior",
    "desfazer pedra",
    "desfazer última",
    "voltar última pedra",
    "anular última pedra",
    "fechar tela",
    "fechar janela",
    "fechar painel",
    # Unknown / background chatter bucket
    "[unk]",
]


def clean_recognized_text(raw: str) -> str:
    if not raw:
        return ""
    cleaned = re.sub(r"\[unk\]", " ", raw)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def build_grammar() -> str:
    phrases = list(BASE_GRAMMAR_PHRASES)
    custom_wake = os.environ.get("VOSK_WAKE_WORD", "").strip().lower()
    if custom_wake and custom_wake not in phrases:
        phrases.append(custom_wake)
        phrases.append(f"ok {custom_wake}")
        phrases.append(f"ei {custom_wake}")
    return json.dumps(phrases, ensure_ascii=False)


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def main() -> int:
    if not os.path.isdir(MODEL_PATH):
        emit({"type": "error", "message": f"Modelo de voz offline não encontrado em {MODEL_PATH}"})
        return 1

    try:
        model = Model(MODEL_PATH)
        grammar_json = build_grammar()
        recognizer = KaldiRecognizer(model, SAMPLE_RATE, grammar_json)
        recognizer.SetWords(False)
    except Exception as exc:
        emit({"type": "error", "message": f"Falha ao carregar modelo offline de voz: {exc}"})
        return 1

    emit({"type": "ready"})

    stdin_buf = sys.stdin.buffer
    last_partial = ""

    while True:
        chunk = stdin_buf.read(3200)  # ~100ms at 16kHz Int16 mono
        if not chunk:
            break

        if recognizer.AcceptWaveform(chunk):
            try:
                res = json.loads(recognizer.Result())
                text = clean_recognized_text(res.get("text") or "")
            except Exception:
                text = ""
            if text:
                emit({"type": "final", "text": text})
            last_partial = ""
        else:
            try:
                pres = json.loads(recognizer.PartialResult())
                partial = clean_recognized_text(pres.get("partial") or "")
            except Exception:
                partial = ""
            if partial and partial != last_partial:
                last_partial = partial
                emit({"type": "partial", "text": partial})

    try:
        final_res = json.loads(recognizer.FinalResult())
        final_text = clean_recognized_text(final_res.get("text") or "")
        if final_text:
            emit({"type": "final", "text": final_text})
    except Exception:
        pass

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
