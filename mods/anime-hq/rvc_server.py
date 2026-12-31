#!/usr/bin/env python3
"""
Persistent local ultra-fast Z-Squad HQ Voice Engine Server.
Runs inside {{USER_HOME_ESC}}\\.zsquad-rvc-venv on 127.0.0.1:18499.
- Preloads HuBERT + RMVPE ONCE on CUDA (RTX 5060 Ti).
- Preloads ALL 8 RVC v2 models + FAISS indices into memory ONCE (zero reload per call!).
- Preloads Kokoro v1.0 ONNX TTS on CPU (0 VRAM, 0 cloud latency, 0 timeouts!).
- POST /speak   -> in-memory Kokoro -> in-memory RVC -> single WAV -> instant playback!
- POST /convert -> cached RVC conversion (fallback path when edge-tts is used).
"""
import json
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import faiss
import numpy as np
import soundfile as sf
import torch

BASE_DIR = Path(__file__).resolve().parent
MODELS_DIR = BASE_DIR / "rvc_models"
KOKORO_DIR = Path(r"{{USER_HOME}}\.zsquad-kokoro")
os.chdir(str(MODELS_DIR))

from infer_rvc_python import BaseLoader
from infer_rvc_python.main import load_trained_model

HOST = "127.0.0.1"
PORT = 18499

MODEL_CFG = {
    "jacob":     {"pitch": 0, "index_inf": 0.55, "protect": 0.45, "kokoro": ("am_michael", 1.06, "en-us")},
    "sheikh":    {"pitch": 0, "index_inf": 0.65, "protect": 0.33, "kokoro": ("am_onyx",    0.95, "en-us")},
    "goku":      {"pitch": 0, "index_inf": 0.65, "protect": 0.42, "kokoro": ("am_eric",    1.08, "en-us")},
    "vegeta":    {"pitch": 0, "index_inf": 0.65, "protect": 0.33, "kokoro": ("bm_george",  1.08, "en-gb")},
    "gohan":     {"pitch": 0, "index_inf": 0.65, "protect": 0.33, "kokoro": ("am_eric",    1.04, "en-us")},
    "lelouch":   {"pitch": 0, "index_inf": 0.60, "protect": 0.33, "kokoro": ("bm_daniel",  1.05, "en-gb")},
    "madara":    {"pitch": 0, "index_inf": 0.60, "protect": 0.33, "kokoro": ("am_adam",    0.92, "en-us")},
    "itachi":    {"pitch": 0, "index_inf": 0.65, "protect": 0.33, "kokoro": ("am_adam",    0.96, "en-us")},
    "piccolo":   {"pitch": 0, "index_inf": 0.65, "protect": 0.33, "kokoro": ("am_onyx",    0.96, "en-us")},
}

# Exact Kokoro IPA overrides (longest phrases first) so every character pronounces
# all anime names, squad members, and Islamic terms accurately in English dub style.
ANIME_IPA_LEXICON: list[tuple[str, str, str]] = [
    ("Lelouch vi Britannia", "ləlˈuːʃ viː bɹɪtˈæniə", "z"),
    ("vi Britannia",         "viː bɹɪtˈæniə",         "z"),
    ("Wa alaykum as-salam",  "wɑː ɑːlˈeɪkʊm æssælˈɑːm", ""),
    ("Wa alaykum assalam",   "wɑː ɑːlˈeɪkʊm æssælˈɑːm", ""),
    ("As-salamu alaykum",    "æssælˈɑːmuː ɑːlˈeɪkʊm",    ""),
    ("Assalamu alaykum",     "æssælˈɑːmuː ɑːlˈeɪkʊm",    ""),
    ("JazakAllahu khayran",  "dʒæzˈɑːk ɔːlˈɑːhuː hˈeɪɹæn", ""),
    ("BarakAllahu feek",     "bˈɑːɹək ɔːlˈɑːhuː fˈiːk",   ""),
    ("Dawah Danmark",        "dˈɑːwədˌænmɑːk",            "s"),
    ("Dawah Denmark",        "dˈɑːwədˌɛnmɑːk",            "s"),
    ("Danmark",              "dˈænmɑːk",                   "s"),
    ("Assim al-Hakeem",      "ˈɑːsɪm æl həkˈiːm",       "s"),
    ("Assim al Hakeem",      "ˈɑːsɪm æl həkˈiːm",       "s"),
    ("Asim al-Hakeem",       "ˈɑːsɪm æl həkˈiːm",       "s"),
    ("Asim al Hakeem",       "ˈɑːsɪm æl həkˈiːm",       "s"),
    ("al-Hakeem",            "æl həkˈiːm",             "s"),
    ("Assim",                "ˈɑːsɪm",                  "s"),
    ("Asim",                 "ˈɑːsɪm",                  "s"),
    ("Hakeem",               "həkˈiːm",                 "s"),
    ("Insha'Allah",          "ɪnʃˈɑː ɔːlˈɑː",              ""),
    ("InshaAllah",           "ɪnʃˈɑː ɔːlˈɑː",              ""),
    ("Inshallah",            "ɪnʃˈɑː ɔːlˈɑː",              ""),
    ("Masha'Allah",          "mɑːʃˈɑː ɔːlˈɑː",             ""),
    ("MashaAllah",           "mɑːʃˈɑː ɔːlˈɑː",             ""),
    ("Mashallah",            "mɑːʃˈɑː ɔːlˈɑː",             ""),
    ("SubhanAllah",          "sʊbhˈɑːn ɔːlˈɑː",             ""),
    ("Subhan'Allah",         "sʊbhˈɑːn ɔːlˈɑː",             ""),
    ("Alhamdulillah",        "ælhˌæmdʊlɪlˈlɑː",            ""),
    ("Bismillah",            "bɪsmɪlˈlɑː",                 ""),
    ("BarakAllahu",          "bˈɑːɹək ɔːlˈɑːhuː",          ""),
    ("MobilePay",            "mˈoʊbaɪl pˈeɪ",              "z"),
    ("Vegeta",               "vədʒˈiːtə",              "z"),
    ("Itachi",               "ɪtˈɑːtʃi",               "z"),
    ("Uchiha",               "uːtʃˈiːhɑː",             "z"),
    ("Lelouch",              "ləlˈuːʃ",                "ɪz"),
    ("Madara",               "mˈɑːdəɹə",               "z"),
    ("Gohan",                "ɡˈoʊhɑːn",               "z"),
    ("Goku",                 "ɡˈoʊkˌuː",               "z"),
    ("Piccolo",              "pˈɪkəlˌoʊ",              "z"),
    ("Kakarot",              "kˈækəɹˌɑːt",             "s"),
    ("Saiyans",              "sˈeɪjənz",               ""),
    ("Saiyan",               "sˈeɪjən",                "z"),
    ("Sharingan",            "ʃɑːɹˈɪŋɡɑːn",            "z"),
    ("Mangekyo",             "mɑːŋɡˈɛkjoʊ",            "z"),
    ("Kamehameha",           "kɑːmˌeɪhɑːmˌeɪhˈɑː",     "z"),
    ("Geass",                "ɡiˈɑːs",                 "ɪz"),
    ("Namekian",             "nəmˈɛkiən",              "z"),
    ("Sheikh",               "ʃˈeɪk",                  "s"),
    ("Yusuf",                "jˈuːsʊf",                "s"),
    ("Barak",                "bˈɑːɹɑːk",               "s"),
    ("Jacob",                "dʒˈeɪkəb",               "z"),
    ("Muhammad",             "mʊhˈæməd",                "z"),
    ("Allah",                "ɔːlˈɑː",                    "z"),
    ("Islam",                "ɪslˈɑːm",                    "z"),
    ("Quran",                "kʊɹˈɑːn",                    "z"),
    ("Sunnah",               "sˈʊnə",                      "z"),
    ("Hadith",               "hædˈiːθ",                    "s"),
    ("Aqeedah",              "ɑːkˈiːdɑː",                  "z"),
    ("Aqidah",               "ɑːkˈiːdɑː",                  "z"),
    ("Shariah",              "ʃæɹˈiːɑː",                   "z"),
    ("Sharia",               "ʃæɹˈiːɑː",                   "z"),
    ("Shahadah",             "ʃəhˈɑːdɑː",                  "z"),
    ("Shahada",              "ʃəhˈɑːdɑː",                  "z"),
    ("Ramadan",              "ɹɑːmɑːdˈɑːn",                "z"),
    ("Tawheed",              "tɑːwhˈiːd",                  "z"),
    ("Tawhid",               "tɑːwhˈiːd",                  "z"),
    ("Dawah",                "dˈɑːwə",                     "z"),
    ("Salaf",                "sˈælæf",                   "s"),
    ("Zakat",                "zækˈɑːt",                  "s"),
    ("Wudu",                 "wʊdˈuː",                   "z"),
    ("Imam",                 "ɪmˈɑːm",                   "z"),
    ("Fiqh",                 "fˈɪk",                     "s"),
    ("Hajj",                 "hˈædʒ",                    "ɪz"),
    ("Adab",                 "ˈɑːdæb",                   "z"),
    ("Hmph",                 "hˈʌmf",                  ""),
    ("Tch",                  "tʃ",                     ""),
]
_LEXICON_MAP = {term.lower(): (ipa, poss) for term, ipa, poss in ANIME_IPA_LEXICON}
_LEXICON_RE = re.compile(
    r"(?<!\w)(" + "|".join(re.escape(t) for t, _, _ in ANIME_IPA_LEXICON) + r")('s)?(?!\w)",
    re.IGNORECASE,
)
_KOKORO_VOCAB = None


def phonemize_with_lexicon(kokoro, text: str, lang: str) -> str:
    global _KOKORO_VOCAB
    if _KOKORO_VOCAB is None:
        from kokoro_onnx.tokenizer import VOCAB
        _KOKORO_VOCAB = VOCAB
        bad = {c for _, ipa, poss in ANIME_IPA_LEXICON for c in (ipa + poss) if c not in VOCAB}
        if bad:
            print(f"[rvc_server] WARNING: IPA chars missing from Kokoro VOCAB: {bad}", flush=True)

    norm_text = text.replace("\u2019", "'").replace("\u2018", "'")
    parts: list[str] = []
    pos = 0
    for m in _LEXICON_RE.finditer(norm_text):
        gap = norm_text[pos:m.start()]
        if gap:
            if gap[0].isspace() and parts:
                parts.append(" ")
            stripped = gap.strip()
            if stripped:
                ph_gap = kokoro.tokenizer.phonemize(stripped, lang)
                if ph_gap:
                    parts.append(ph_gap)
            if gap[-1].isspace() and (not parts or parts[-1] != " "):
                parts.append(" ")

        term_key = m.group(1).lower()
        ipa, poss = _LEXICON_MAP[term_key]
        if m.group(2) and poss:
            ipa = ipa + poss
        parts.append(ipa)
        pos = m.end()

    tail = norm_text[pos:]
    if tail:
        if tail[0].isspace() and parts and parts[-1] != " ":
            parts.append(" ")
        stripped = tail.strip()
        if stripped:
            ph_tail = kokoro.tokenizer.phonemize(stripped, lang)
            if ph_tail:
                parts.append(ph_tail)

    combined = "".join(parts)
    if _KOKORO_VOCAB is not None:
        combined = "".join(ch for ch in combined if ch in _KOKORO_VOCAB)
    return re.sub(r"  +", " ", combined).strip()

LOCK = threading.Lock()
CONVERTER = None
MODEL_CACHE = {}
LOADED_MODELS = []
KOKORO = None


def init_kokoro():
    global KOKORO
    model_path = KOKORO_DIR / "kokoro-v1.0.onnx"
    voices_path = KOKORO_DIR / "voices_male.json"
    if not model_path.exists() or not voices_path.exists():
        print("Kokoro files missing; /speak will rely on /convert fallback.", flush=True)
        return
    from kokoro_onnx import Kokoro
    t0 = time.time()
    k = Kokoro(str(model_path), str(voices_path))
    orig_run = k.sess.run

    def _v1_run(output_names, feed, **kw):
        if "tokens" in feed:
            feed = {
                "input_ids": np.asarray(feed["tokens"], dtype=np.int64),
                "style": feed["style"],
                "speed": feed["speed"],
            }
        return orig_run(output_names, feed, **kw)

    k.sess.run = _v1_run
    # Warm up ONNX CPU kernels once so first live reply is instant!
    k.create("Ready.", voice="am_michael", speed=1.05, lang="en-us", trim=False)
    KOKORO = k
    print(f"Kokoro v1.0 ONNX ready on CPU in {time.time()-t0:.2f}s", flush=True)


def init_converter():
    global CONVERTER, LOADED_MODELS, MODEL_CACHE
    t0 = time.time()
    conv = BaseLoader(only_cpu=False, preload_models=True)
    loaded = []
    for hero, cfg in MODEL_CFG.items():
        hdir = MODELS_DIR / hero
        pth = hdir / f"{hero}.pth"
        idx_path = hdir / f"{hero}.index"
        if not (pth.exists() and pth.stat().st_size > 100_000):
            continue
        conv.apply_conf(
            tag=hero,
            file_model=str(pth),
            file_index=str(idx_path) if idx_path.exists() and idx_path.stat().st_size > 10_000 else "",
            pitch_algo="rmvpe+",
            pitch_lvl=cfg["pitch"],
            index_influence=cfg["index_inf"],
            respiration_median_filtering=3,
            envelope_ratio=0.25,
            consonant_breath_protection=cfg["protect"],
        )
        n_spk, tgt_sr, net_g, pipe, cpt, version = load_trained_model(str(pth), conv.config)
        if_f0 = cpt.get("f0", 1)
        pipe.model_rmvpe = conv.model_pitch_estimator

        index_rate = cfg["index_inf"]
        index = None
        big_npy = None
        if idx_path.exists() and idx_path.stat().st_size > 10_000 and index_rate != 0:
            try:
                index = faiss.read_index(str(idx_path))
                if index.ntotal > 0:
                    big_npy = index.reconstruct_n(0, index.ntotal)
                else:
                    index_rate = 0
                    index = big_npy = None
            except Exception as e:
                print(f"[{hero}] index load warning: {e}", flush=True)
                index_rate = 0
                index = big_npy = None

        MODEL_CACHE[hero] = {
            "params": conv.model_config[hero],
            "n_spk": n_spk,
            "tgt_sr": tgt_sr,
            "net_g": net_g,
            "pipe": pipe,
            "cpt": cpt,
            "version": version,
            "if_f0": if_f0,
            "index_rate": index_rate,
            "index": index,
            "big_npy": big_npy,
            "inp_f0": None,
        }
        loaded.append(hero)

    CONVERTER = conv
    LOADED_MODELS = loaded
    print(f"All {len(loaded)} RVC models RAM/VRAM-cached in {time.time()-t0:.2f}s: {loaded}", flush=True)

    # Single tiny CUDA warmup so first real utterance doesn't pay cuDNN kernel compile cost
    if "jacob" in MODEL_CACHE:
        try:
            dummy = np.zeros(24000, dtype=np.float32)
            _run_rvc_cached("jacob", (dummy, 24000))
            print("RVC CUDA warmup complete.", flush=True)
        except Exception as e:
            print(f"RVC warmup note: {e}", flush=True)


def _trim_silence(audio: np.ndarray, sr: int, thresh: float = 0.008, pad_ms: int = 45) -> np.ndarray:
    t = thresh * 32768.0 if np.issubdtype(audio.dtype, np.integer) else thresh
    idx = np.flatnonzero(np.abs(audio) > t)
    if idx.size == 0:
        return audio
    pad = int(sr * pad_ms / 1000.0)
    lo = max(0, int(idx[0]) - pad)
    hi = min(len(audio), int(idx[-1]) + pad)
    return audio[lo:hi]


def _run_rvc_cached(hero: str, input_audio) -> tuple[np.ndarray, int]:
    entry = MODEL_CACHE[hero]
    with torch.inference_mode():
        audio_opt, final_sr = CONVERTER.infer(
            hero,
            entry["params"],
            entry["n_spk"],
            entry["tgt_sr"],
            entry["net_g"],
            entry["pipe"],
            entry["cpt"],
            entry["version"],
            entry["if_f0"],
            entry["index_rate"],
            entry["index"],
            entry["big_npy"],
            entry["inp_f0"],
            input_audio,
            False,
            "array",
        )
    return audio_opt, final_sr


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
            self._send(200, {
                "ok": True,
                "models": LOADED_MODELS,
                "kokoro": KOKORO is not None,
                "cached": True,
                "device": "cuda:0",
            })
        else:
            self._send(404, {"ok": False})

    def do_POST(self):
        if self.path == "/speak":
            self._handle_speak()
        elif self.path == "/convert":
            self._handle_convert()
        else:
            self._send(404, {"ok": False})

    def _handle_speak(self):
        try:
            n = int(self.headers.get("Content-Length", "0"))
            data = json.loads(self.rfile.read(n).decode("utf-8"))
            hero = str(data.get("hero", "")).lower()
            text = str(data.get("text", "")).strip()
            dst = Path(data.get("output", ""))
            if hero not in MODEL_CFG:
                self._send(400, {"ok": False, "error": f"unknown hero: {hero}"})
                return
            if not text:
                self._send(400, {"ok": False, "error": "empty text"})
                return
            if KOKORO is None:
                self._send(503, {"ok": False, "error": "kokoro unavailable"})
                return

            vname, spd, lg = MODEL_CFG[hero]["kokoro"]
            has_rvc = hero in MODEL_CACHE
            t0 = time.time()
            # Run Kokoro CPU synthesis -> in-memory float32 -> RVC GPU (when .pth installed) -> single WAV write
            with LOCK:
                ph = phonemize_with_lexicon(KOKORO, text, lg)
                samples, sr = KOKORO.create(text, voice=vname, speed=spd, lang=lg, phonemes=ph or None, trim=False)
                samples = _trim_silence(np.asarray(samples, dtype=np.float32), sr)
                t_tts = time.time()
                if has_rvc:
                    # Pad leading/trailing silence so short 1-word utterances aren't smeared by HuBERT/RMVPE boundary windows
                    padded = np.concatenate([
                        np.zeros(int(sr * 0.22), dtype=np.float32),
                        samples,
                        np.zeros(int(sr * 0.26), dtype=np.float32),
                    ])
                    audio_opt, final_sr = _run_rvc_cached(hero, (padded, sr))
                    audio_opt = _trim_silence(np.asarray(audio_opt), final_sr, thresh=0.008, pad_ms=65)
                else:
                    # Clean studio Kokoro v1.0 ONNX direct output until user drops a custom/cloned .pth into rvc_models/<hero>/
                    audio_opt, final_sr = samples, sr
                t_rvc = time.time()

            dst.parent.mkdir(parents=True, exist_ok=True)
            out_wav = dst.with_suffix(".wav")
            sf.write(str(out_wav), audio_opt, final_sr)
            dur_sec = round(len(audio_opt) / float(final_sr), 2)
            self._send(200, {
                "ok": True,
                "hero": hero,
                "engine": "kokoro+rvc" if has_rvc else "kokoro",
                "output": str(out_wav),
                "tts_sec": round(t_tts - t0, 2),
                "rvc_sec": round(t_rvc - t_tts, 2),
                "sec": round(time.time() - t0, 2),
                "dur_sec": dur_sec,
            })
        except Exception as e:
            self._send(500, {"ok": False, "error": str(e)})

    def _handle_convert(self):
        try:
            n = int(self.headers.get("Content-Length", "0"))
            data = json.loads(self.rfile.read(n).decode("utf-8"))
            hero = str(data.get("hero", "")).lower()
            src = Path(data.get("input", ""))
            dst = Path(data.get("output", ""))
            if hero not in MODEL_CACHE:
                self._send(400, {"ok": False, "error": f"model not loaded: {hero}"})
                return
            if not src.exists():
                self._send(400, {"ok": False, "error": "input missing"})
                return
            t0 = time.time()
            with LOCK:
                audio_opt, final_sr = _run_rvc_cached(hero, str(src))
            dst.parent.mkdir(parents=True, exist_ok=True)
            out_wav = dst.with_suffix(".wav")
            sf.write(str(out_wav), audio_opt, final_sr)
            dur_sec = round(len(audio_opt) / float(final_sr), 2)
            self._send(200, {
                "ok": True,
                "hero": hero,
                "output": str(out_wav),
                "sec": round(time.time() - t0, 2),
                "dur_sec": dur_sec,
            })
        except Exception as e:
            self._send(500, {"ok": False, "error": str(e)})


if __name__ == "__main__":
    init_kokoro()
    init_converter()
    print(f"Z-Squad ultra-fast voice server listening on http://{HOST}:{PORT}", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
