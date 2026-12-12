#!/usr/bin/env python3
"""
Pre-generates 100% offline neural pt-BR MP3s for all 75 traditional bingo callouts
in both pt-BR-AntonioNeural and pt-BR-FranciscaNeural, reading the exact callouts
from src/ai/showmanEngine.ts.
"""

import asyncio
import os
import re
import sys

import edge_tts

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOWMAN_TS = os.path.join(ROOT, "src", "ai", "showmanEngine.ts")
OUT_BASE = os.path.join(ROOT, "public", "audio", "voices")
VOICES = ["pt-BR-AntonioNeural", "pt-BR-FranciscaNeural"]


def load_callouts() -> dict[int, str]:
    with open(SHOWMAN_TS, "r", encoding="utf-8") as f:
        src = f.read()
    m = re.search(r"export const TRADITIONAL_CALLOUTS_PT[^{]*\{([\s\S]*?)\n\};", src)
    if not m:
        raise RuntimeError("Could not find TRADITIONAL_CALLOUTS_PT in showmanEngine.ts")
    body = m.group(1)
    callouts: dict[int, str] = {}
    for num_str, text in re.findall(r"^\s*(\d+):\s*'([^']+)'", body, flags=re.MULTILINE):
        callouts[int(num_str)] = text
    if len(callouts) != 75:
        raise RuntimeError(f"Expected 75 callouts, found {len(callouts)}")
    return callouts


async def synth_one(sem: asyncio.Semaphore, voice: str, num: int, text: str) -> None:
    out_dir = os.path.join(OUT_BASE, voice)
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, f"callout_{num:02d}.mp3")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 1000:
        return
    tmp_path = out_path + ".tmp"
    async with sem:
        for attempt in range(4):
            try:
                comm = edge_tts.Communicate(text=text, voice=voice, rate="+5%")
                await comm.save(tmp_path)
                os.replace(tmp_path, out_path)
                return
            except Exception as exc:
                if attempt == 3:
                    raise RuntimeError(f"Failed {voice} callout {num}: {exc}") from exc
                await asyncio.sleep(0.8 * (attempt + 1))


async def main() -> None:
    callouts = load_callouts()
    sem = asyncio.Semaphore(8)
    tasks = [
        synth_one(sem, voice, num, text)
        for voice in VOICES
        for num, text in sorted(callouts.items())
    ]
    await asyncio.gather(*tasks)
    print(f"Generated/verified {len(tasks)} neural callout MP3s successfully.")


if __name__ == "__main__":
    asyncio.run(main())
