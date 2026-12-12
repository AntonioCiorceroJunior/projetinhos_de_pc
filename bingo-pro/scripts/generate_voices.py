#!/usr/bin/env python3
"""
Offline Neural Brazilian Portuguese Voice Generator for Bingo Pro.

Generates studio-quality MP3 narration assets using Microsoft Edge Neural TTS
(`edge-tts`) for both male (`pt-BR-AntonioNeural`) and female (`pt-BR-FranciscaNeural`)
Brazilian Portuguese announcers.

Output structure:
  public/audio/voices/<voice_id>/ball_01.mp3 .. ball_75.mp3
  public/audio/voices/<voice_id>/bingo.mp3
  public/audio/voices/<voice_id>/pedra_maior.mp3
  public/audio/voices/<voice_id>/game_over.mp3
  public/audio/voices/<voice_id>/welcome.mp3
"""

from __future__ import annotations

import argparse
import asyncio
import random
import sys
import time
from dataclasses import dataclass
from pathlib import Path

import edge_tts

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUTPUT_BASE = PROJECT_ROOT / "public" / "audio" / "voices"

VOICES: tuple[str, ...] = (
    "pt-BR-AntonioNeural",
    "pt-BR-FranciscaNeural",
)

LETTER_SPEECH_PT: dict[str, str] = {
    "B": "Bê",
    "I": "I",
    "N": "Ene",
    "G": "Gê",
    "O": "Ó",
}

ANNOUNCEMENTS: dict[str, str] = {
    "bingo": "Bingo! Atenção, temos um possível ganhador! Vamos conferir a cartela!",
    "pedra_maior": "Atenção! Vai começar a disputa da Pedra Maior!",
    "game_over": "Atenção! Todas as setenta e cinco pedras foram sorteadas. Fim de jogo!",
    "welcome": "Bem-vindos ao Bingo! Preparem suas cartelas, o sorteio vai começar!",
}

UNITS_PT: dict[int, str] = {
    1: "um",
    2: "dois",
    3: "três",
    4: "quatro",
    5: "cinco",
    6: "seis",
    7: "sete",
    8: "oito",
    9: "nove",
}

TEENS_PT: dict[int, str] = {
    10: "dez",
    11: "onze",
    12: "doze",
    13: "treze",
    14: "quatorze",
    15: "quinze",
    16: "dezesseis",
    17: "dezessete",
    18: "dezoito",
    19: "dezenove",
}

TENS_PT: dict[int, str] = {
    20: "vinte",
    30: "trinta",
    40: "quarenta",
    50: "cinquenta",
    60: "sessenta",
    70: "setenta",
}


def number_to_letter(num: int) -> str:
    if num <= 15:
        return "B"
    if num <= 30:
        return "I"
    if num <= 45:
        return "N"
    if num <= 60:
        return "G"
    return "O"


def numero_para_extenso(num: int) -> str:
    """Convert an integer 1..75 to exact Brazilian Portuguese words."""
    if not 1 <= num <= 75:
        raise ValueError(f"Bingo number out of range (1..75): {num}")
    if num < 10:
        return UNITS_PT[num]
    if num < 20:
        return TEENS_PT[num]
    tens = (num // 10) * 10
    unit = num % 10
    if unit == 0:
        return TENS_PT[tens]
    return f"{TENS_PT[tens]} e {UNITS_PT[unit]}"


def ball_phrase(num: int) -> str:
    letter = number_to_letter(num)
    spoken_letter = LETTER_SPEECH_PT[letter]
    spoken_num = numero_para_extenso(num)
    return f"{spoken_letter}... {spoken_num}!"


@dataclass(frozen=True)
class SynthesisJob:
    voice: str
    label: str
    text: str
    output_path: Path
    rate: str = "+2%"


def build_jobs(voices: tuple[str, ...]) -> list[SynthesisJob]:
    jobs: list[SynthesisJob] = []
    for voice in voices:
        voice_dir = OUTPUT_BASE / voice
        voice_dir.mkdir(parents=True, exist_ok=True)

        for num in range(1, 76):
            filename = f"ball_{num:02d}.mp3"
            jobs.append(
                SynthesisJob(
                    voice=voice,
                    label=f"{voice}/{filename}",
                    text=ball_phrase(num),
                    output_path=voice_dir / filename,
                    rate="+2%",
                )
            )

        for key, text in ANNOUNCEMENTS.items():
            filename = f"{key}.mp3"
            jobs.append(
                SynthesisJob(
                    voice=voice,
                    label=f"{voice}/{filename}",
                    text=text,
                    output_path=voice_dir / filename,
                    rate="+3%",
                )
            )
    return jobs


async def synthesize_one(
    job: SynthesisJob,
    semaphore: asyncio.Semaphore,
    force: bool = False,
    max_retries: int = 5,
) -> tuple[SynthesisJob, str, str | None]:
    """Generate a single MP3 with retry logic and atomic file replacement."""
    if not force and job.output_path.exists() and job.output_path.stat().st_size > 512:
        return (job, "skipped", None)

    tmp_path = job.output_path.with_suffix(".mp3.tmp")
    last_error: str | None = None

    for attempt in range(1, max_retries + 1):
        try:
            async with semaphore:
                communicate = edge_tts.Communicate(
                    text=job.text,
                    voice=job.voice,
                    rate=job.rate,
                )
                await communicate.save(str(tmp_path))

            if tmp_path.exists() and tmp_path.stat().st_size > 512:
                tmp_path.replace(job.output_path)
                return (job, "generated", None)

            last_error = "Empty or truncated MP3 output"
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
        except Exception as exc:
            last_error = f"{type(exc).__name__}: {exc}"
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)

        if attempt < max_retries:
            backoff = min(12.0, (1.5**attempt) + random.uniform(0.2, 0.9))
            await asyncio.sleep(backoff)

    return (job, "failed", last_error)


async def run_generation(voices: tuple[str, ...], concurrency: int, force: bool) -> int:
    jobs = build_jobs(voices)
    semaphore = asyncio.Semaphore(concurrency)
    total = len(jobs)

    print(f"Generating {total} Brazilian Portuguese neural voice assets ({len(voices)} voices)...")
    started = time.monotonic()

    tasks = [
        asyncio.create_task(synthesize_one(job, semaphore, force=force))
        for job in jobs
    ]

    generated = 0
    skipped = 0
    failed: list[tuple[SynthesisJob, str | None]] = []

    for idx, coro in enumerate(asyncio.as_completed(tasks), start=1):
        job, status, error = await coro
        if status == "generated":
            generated += 1
        elif status == "skipped":
            skipped += 1
        else:
            failed.append((job, error))
            print(f"  [FAIL] {job.label}: {error}", file=sys.stderr)

        if idx % 20 == 0 or idx == total:
            elapsed = time.monotonic() - started
            print(
                f"  Progress: {idx}/{total} "
                f"(generated={generated}, skipped={skipped}, failed={len(failed)}, {elapsed:.1f}s)"
            )

    elapsed = time.monotonic() - started
    print(
        f"\nDone in {elapsed:.1f}s — "
        f"generated: {generated}, skipped: {skipped}, failed: {len(failed)} / {total}"
    )

    if failed:
        print("\nFailed items:", file=sys.stderr)
        for job, err in failed:
            print(f"  - {job.label} ({job.text!r}): {err}", file=sys.stderr)
        return 1

    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate pt-BR neural Bingo announcer MP3s.")
    parser.add_argument(
        "--voice",
        choices=VOICES,
        action="append",
        help="Generate only the specified voice(s). Defaults to all voices.",
    )
    parser.add_argument(
        "--concurrency",
        type=int,
        default=6,
        help="Max concurrent edge-tts synthesis tasks (default: 6).",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Regenerate files even if they already exist.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    selected_voices = tuple(args.voice) if args.voice else VOICES
    return asyncio.run(
        run_generation(
            voices=selected_voices,
            concurrency=max(1, args.concurrency),
            force=args.force,
        )
    )


if __name__ == "__main__":
    raise SystemExit(main())
