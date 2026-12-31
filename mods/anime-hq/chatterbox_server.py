#!/usr/bin/env python3
"""
Persistent local Chatterbox TTS zero-shot voice cloning server for Z-Squad HQ.
Runs inside {{USER_HOME_ESC}}\\.zsquad-chatterbox-venv on 127.0.0.1:18500.
Clones Jacob (own mic), Shikamaru (Tom Gibis EN), and Nanami (David Vincent EN)
from clean WAV clips in clone_refs/.
"""
import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import torch
import torchaudio as ta

BASE_DIR = Path(__file__).resolve().parent
REFS_DIR = BASE_DIR / "clone_refs"

HOST = "127.0.0.1"
PORT = 18500

VOICE_CFG = {
    "shikamaru": {"wav": REFS_DIR / "shikamaru.wav", "exaggeration": 0.35, "cfg_weight": 0.50},
}

LOCK = threading.Lock()
MODEL = None
CONDS = {}
AVAILABLE_VOICES = []


def init_model():
    global MODEL, CONDS, AVAILABLE_VOICES
    from chatterbox.tts import ChatterboxTTS

    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"Loading ChatterboxTTS on {device}...", flush=True)
    t0 = time.time()
    MODEL = ChatterboxTTS.from_pretrained(device=device)
    avail = []
    for k, v in VOICE_CFG.items():
        if v["wav"].exists() and v["wav"].stat().st_size > 10_000:
            # Pre-encode reference voice conditionals ONCE so every reply skips WAV encoding!
            MODEL.prepare_conditionals(str(v["wav"]), exaggeration=v["exaggeration"])
            CONDS[k] = MODEL.conds
            avail.append(k)
    AVAILABLE_VOICES = avail
    print(f"Chatterbox ready (cached conds) in {time.time()-t0:.1f}s on {device} with voices: {AVAILABLE_VOICES}", flush=True)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        return

    def _send(self, code, obj):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            avail = [k for k, v in VOICE_CFG.items() if v["wav"].exists() and v["wav"].stat().st_size > 10_000]
            self._send(200, {"ok": True, "voices": avail, "device": "cuda" if torch.cuda.is_available() else "cpu"})
        else:
            self._send(404, {"ok": False})

    def do_POST(self):
        if self.path != "/synthesize":
            self._send(404, {"ok": False})
            return
        try:
            n = int(self.headers.get("Content-Length", "0"))
            data = json.loads(self.rfile.read(n).decode("utf-8"))
            hero = str(data.get("hero", "")).lower()
            text = str(data.get("text", "")).strip()
            dst = Path(data.get("output", ""))
            if hero not in VOICE_CFG or not VOICE_CFG[hero]["wav"].exists():
                self._send(400, {"ok": False, "error": f"missing clone ref: {hero}"})
                return
            if not text:
                self._send(400, {"ok": False, "error": "empty text"})
                return
            cfg = VOICE_CFG[hero]
            dst.parent.mkdir(parents=True, exist_ok=True)
            t0 = time.time()
            with LOCK:
                with torch.inference_mode():
                    if hero in CONDS:
                        MODEL.conds = CONDS[hero]
                        wav = MODEL.generate(
                            text,
                            audio_prompt_path=None,
                            exaggeration=float(data.get("exaggeration", cfg["exaggeration"])),
                            cfg_weight=float(data.get("cfg_weight", cfg["cfg_weight"])),
                        )
                    else:
                        wav = MODEL.generate(
                            text,
                            audio_prompt_path=str(cfg["wav"]),
                            exaggeration=float(data.get("exaggeration", cfg["exaggeration"])),
                            cfg_weight=float(data.get("cfg_weight", cfg["cfg_weight"])),
                        )
                ta.save(str(dst), wav, MODEL.sr)
            dur_sec = round(wav.shape[-1] / float(MODEL.sr), 2)
            sec = round(time.time() - t0, 2)
            self._send(200, {"ok": True, "hero": hero, "output": str(dst), "sec": sec, "dur_sec": dur_sec})
        except Exception as e:
            self._send(500, {"ok": False, "error": str(e)})


if __name__ == "__main__":
    init_model()
    HTTPServer((HOST, PORT), Handler).serve_forever()
