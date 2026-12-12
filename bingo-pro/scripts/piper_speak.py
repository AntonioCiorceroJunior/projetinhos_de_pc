#!/usr/bin/env python3
"""100% offline neural Brazilian Portuguese TTS helper using Piper ONNX."""

import argparse
import io
import os
import sys
import warnings
import wave
from pathlib import Path

warnings.filterwarnings("ignore", category=DeprecationWarning)

try:
    from piper_tts.voice import PiperVoice
except ImportError:
    from piper.voice import PiperVoice  # type: ignore

DEFAULT_MODEL_PATH = str(Path(__file__).resolve().parents[1] / "models" / "piper" / "pt_BR-faber-medium.onnx")


def main() -> int:
    parser = argparse.ArgumentParser(description="Synthesize pt-BR speech to WAV using local Piper ONNX model.")
    parser.add_argument(
        "--model",
        default=os.environ.get("PIPER_MODEL_PATH", DEFAULT_MODEL_PATH),
        help="Path to the Piper .onnx model file",
    )
    parser.add_argument(
        "--output",
        default="",
        help="Output WAV file path (defaults to raw WAV bytes on stdout)",
    )
    args = parser.parse_args()

    text = sys.stdin.read().strip()
    if not text:
        sys.stderr.write("Error: empty input text\n")
        return 1

    if not os.path.isfile(args.model):
        sys.stderr.write(f"Error: Piper model not found at {args.model}\n")
        return 2

    voice = PiperVoice.load(args.model)

    if args.output:
        with wave.open(args.output, "wb") as wav_file:
            voice.synthesize_wav(text, wav_file)
    else:
        buf = io.BytesIO()
        with wave.open(buf, "wb") as wav_file:
            voice.synthesize_wav(text, wav_file)
        sys.stdout.buffer.write(buf.getvalue())
        sys.stdout.buffer.flush()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
