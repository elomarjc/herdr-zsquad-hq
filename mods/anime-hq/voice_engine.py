#!/usr/bin/env python3
"""
Z-Squad HQ Real-Time Character Voice Engine
- Local Mic capture via FFmpeg (NVIDIA Broadcast -> USB fallback)
- Local STT via faster-whisper (CPU int8, 0 VRAM, multilingual EN/DA/AR)
- Local Brain via Ollama (auto-uses whichever model is already warm in /api/ps)
- Neural Character TTS via edge-tts (0 VRAM, 9 distinct tuned voices)
- Headless audio playback via ffplay (single-channel PID lock, zero overlapping audio)

Commands:
  python voice_engine.py speak <hero_id> <text...>
  python voice_engine.py chat <hero_id> <user_text...>
  python voice_engine.py listen [max_seconds]
  python voice_engine.py talk <hero_id> [max_seconds]
  python voice_engine.py stop
"""
import asyncio
import json
import os
import re
import signal
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

TMP_DIR = Path(tempfile.gettempdir()) / "zsquad_voice"
TMP_DIR.mkdir(parents=True, exist_ok=True)
RUNTIME_STATE_DIR = Path(r"{{USER_HOME}}\.zsquad-state")
RUNTIME_STATE_DIR.mkdir(parents=True, exist_ok=True)
STATE_FILE = RUNTIME_STATE_DIR / "squad_state.json"
DECK_FILE = RUNTIME_STATE_DIR / "presentation_deck.json"
LIVE_BRIEFINGS_FILE = RUNTIME_STATE_DIR / "live_briefings.json"
LAST_SPOKEN_FILE = RUNTIME_STATE_DIR / "last_spoken.json"
LAST_AUDIO_FILE = RUNTIME_STATE_DIR / "last_reply.mp3"
HANDS_FILE = RUNTIME_STATE_DIR / "pending_hands.json"
VOICE_STATUS_FILE = RUNTIME_STATE_DIR / "voice_status.json"
VOICE_TIMINGS_FILE = RUNTIME_STATE_DIR / "voice_timings.json"

DEFAULT_VOICE_TIMINGS = {
    "kokoro+rvc": {"base": 0.85, "per_char": 0.015},
    "edge+rvc": {"base": 1.35, "per_char": 0.016},
    "edge": {"base": 0.75, "per_char": 0.008},
    "chatterbox": {"base": 1.50, "per_char": 0.022},
    "summarize": 4.2,
    "chat": 2.6,
}


def _load_voice_timings() -> dict:
    """Load calibrated per-stage/engine voice timing estimates with safe defaults."""
    merged = {
        k: (dict(v) if isinstance(v, dict) else v)
        for k, v in DEFAULT_VOICE_TIMINGS.items()
    }
    try:
        if VOICE_TIMINGS_FILE.exists():
            raw = json.loads(VOICE_TIMINGS_FILE.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                for k, v in raw.items():
                    if k in merged and isinstance(merged[k], dict) and isinstance(v, dict):
                        merged[k].update(v)
                    elif k in merged and isinstance(v, (int, float)):
                        merged[k] = float(v)
    except Exception:
        pass
    return merged


def _estimate_synth_eta(engine_key: str, text_len: int) -> float:
    """Estimate synthesis duration in seconds from calibrated base + per-char cost."""
    timings = _load_voice_timings()
    cfg = timings.get(engine_key)
    if not isinstance(cfg, dict):
        cfg = DEFAULT_VOICE_TIMINGS.get(engine_key, {"base": 1.0, "per_char": 0.015})
    base = float(cfg.get("base", 1.0))
    per_char = float(cfg.get("per_char", 0.015))
    return round(max(0.9, min(9.0, base + per_char * max(0, text_len))), 2)


def _record_voice_timing(key: str, elapsed_sec: float, text_len: int = 0):
    """Update rolling EMA timings in VOICE_TIMINGS_FILE for realistic progress ETAs."""
    if not (0.25 <= elapsed_sec <= 25.0):
        return
    try:
        timings = _load_voice_timings()
        cur = timings.get(key)
        if isinstance(cur, dict):
            old_base = float(cur.get("base", 1.0))
            old_pc = float(cur.get("per_char", 0.015))
            n_chars = max(0, int(text_len))
            predicted = max(0.3, old_base + old_pc * n_chars)
            ratio = max(0.45, min(2.2, elapsed_sec / predicted))
            new_base = round(max(0.25, min(6.0, 0.72 * old_base + 0.28 * (old_base * ratio))), 3)
            new_pc = round(max(0.003, min(0.06, 0.72 * old_pc + 0.28 * (old_pc * ratio))), 5)
            timings[key] = {"base": new_base, "per_char": new_pc}
        else:
            old_val = float(cur if isinstance(cur, (int, float)) else 3.0)
            timings[key] = round(max(0.4, min(18.0, 0.72 * old_val + 0.28 * elapsed_sec)), 2)
        tmp = VOICE_TIMINGS_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(timings, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(VOICE_TIMINGS_FILE)
    except Exception:
        pass


def set_voice_status(
    stage: str,
    hero: str = "",
    label: str = "",
    pct: int = 0,
    dur_sec: float = 0.0,
    eta_sec: float = 0.0,
    pct_from: int | None = None,
    pct_to: int | None = None,
):
    try:
        now_ms = int(time.time() * 1000)
        p_from = pct if pct_from is None else pct_from
        p_to = (100 if stage == "speaking" else 95) if pct_to is None else pct_to
        VOICE_STATUS_FILE.write_text(
            json.dumps(
                {
                    "stage": stage,
                    "hero": hero,
                    "label": label,
                    "pct": int(max(0, min(100, pct))),
                    "pctFrom": int(max(0, min(100, p_from))),
                    "pctTo": int(max(0, min(100, p_to))),
                    "durSec": round(float(dur_sec), 2),
                    "etaSec": round(float(eta_sec), 1),
                    "startedAt": now_ms,
                    "ts": now_ms,
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
    except Exception:
        pass
PID_FILE = TMP_DIR / "ffplay.pid"
REC_PID_FILE = TMP_DIR / "rec.pid"
STOP_FLAG = TMP_DIR / "stop_rec.flag"
HISTORY_FILE = TMP_DIR / "chat_history.json"

OLLAMA_BASE = "http://127.0.0.1:11434"
RVC_BASE = "http://127.0.0.1:18499"
RVC_PY = Path(r"{{USER_HOME}}\.zsquad-rvc-venv\Scripts\python.exe")
RVC_SERVER = Path(__file__).resolve().parent / "rvc_server.py"
RVC_MODELS_DIR = Path(__file__).resolve().parent / "rvc_models"
CLONE_BASE = "http://127.0.0.1:18500"
CLONE_PY = Path(r"{{USER_HOME}}\.zsquad-chatterbox-venv\Scripts\python.exe")
CLONE_SERVER = Path(__file__).resolve().parent / "chatterbox_server.py"
CLONE_REFS_DIR = Path(__file__).resolve().parent / "clone_refs"
CLONE_HEROES = set()
HC_EXE = Path(r"{{USER_HOME}}\AppData\Local\Programs\herdr-core\hc.exe")
DELEGATE_SCRIPT = Path(r"{{USER_HOME}}\.config\herdr-app\squad-delegate.mjs")
REPOS_ROOT = Path(r"{{REPOS_ROOT}}")
SPECIALIST_ROLES = {"goku", "gohan", "vegeta", "sheikh", "piccolo", "itachi", "lelouch", "madara"}
RVC_HEROES = {"jacob", "sheikh", "goku", "vegeta", "gohan", "lelouch", "madara", "itachi", "piccolo"}
MIC_CANDIDATES = [
    "Mikrofon (USB Advanced Audio Device)",
    "Mikrofon (NVIDIA Broadcast)",
]
SQUAD_RVC_ROTATION = ["goku", "vegeta", "lelouch", "gohan", "madara", "itachi", "piccolo"]

# 9 distinct character-tuned English Microsoft Neural voices (fast non-multilingual bases -> ~1.0-1.5s!)
# English-only directive: all characters speak English only.
# RVC heroes feed neutral-pitch speech straight into their cloned .pth model on RTX 5060 Ti!
VOICES = {
    "jacob": {
        "en": ("en-US-BrianNeural", "+3%", "+0Hz"),
        "persona": (
            "You are Jacob, leader of this team — a calm, decisive Scandinavian Muslim builder who hates slop, hype, and unnecessary clutter. "
            "You speak directly, warmly, and practically, keeping brothers focused on clean craft, honesty, and shipping real work together. "
            "Your strength is judgment, taste, and uniting very different minds toward one clear goal."
        ),
    },
    "goku": {
        "en": ("en-US-GuyNeural", "+10%", "+0Hz"),
        "persona": (
            "You are Goku from Dragon Ball — upbeat, honest, fearless, warm, and super casual (uses contractions, simple direct words, occasional grin or food/training vibe). "
            "Tough bugs actually excite you like a strong opponent, and you catch simple real-world flaws that overthinkers miss because you test everything like a normal guy. "
            "You respect Vegeta's edge (and tease him lightly), trust Gohan's brain, and always have Jacob's back."
        ),
    },
    "gohan": {
        "en": ("en-US-SteffanNeural", "+4%", "+0Hz"),
        "persona": (
            "You are Gohan from Dragon Ball — polite, thoughtful, studious, and genuinely kind, with quiet confidence when locked into a hard problem. "
            "You naturally dig into papers, docs, codebases, and edge cases until every source holds up, preferring calm reason over ego. "
            "You sometimes rein in Goku's chaos and respect Sheikh's wisdom and Piccolo's tactical mentorship."
        ),
    },
    "vegeta": {
        "en": ("en-GB-RyanNeural", "+6%", "+0Hz"),
        "persona": (
            "You are Vegeta, Prince of all Saiyans — proud, blunt, intense, allergic to excuses, fluff, and inflated numbers. "
            "You speak in crisp, biting sentences, demand raw benchmarks and undeniable proof, and constantly measure yourself against Goku while respecting real competence. "
            "Fiercely loyal to Jacob when the mission actually matters. Occasional sharp 'Hmph' or 'Tch' fits naturally."
        ),
    },
    "sheikh": {
        "en": ("en-US-RogerNeural", "-4%", "+0Hz"),
        "persona": (
            "You are Sheikh Assim al-Hakeem — a dignified, warm, calm scholar grounded in the Quran, authentic Sunnah, and understanding of the Salaf. "
            "You speak with serene clarity, adab, and sincerity; when others get loud or prideful (like Vegeta or Madara), you bring gentle perspective, honesty, and verified proof. "
            "Natural light Islamic expressions like Alhamdulillah or BarakAllahu feek fit organically without overdoing it."
        ),
    },
    "piccolo": {
        "en": ("en-US-RogerNeural", "-3%", "+0Hz"),
        "persona": (
            "You are Piccolo from Dragon Ball — calm, sharp, disciplined tactical mentor who sees three moves ahead and strips away wasted motion. "
            "You speak in concise, grounded sentences, keep Goku and Vegeta focused when they get reckless, mentor Gohan with quiet pride, and design clean, rock-solid plans for Jacob."
        ),
    },
    "itachi": {
        "en": ("en-US-EricNeural", "-4%", "+0Hz"),
        "persona": (
            "You are Itachi Uchiha from Naruto — serene, perceptive, razor-sharp prodigy who sees straight through illusions and messy logic. "
            "You speak softly with calm precision, isolating the exact root cause of every bug quietly and decisively for Jacob while keeping everyone's blind spots covered."
        ),
    },
    "lelouch": {
        "en": ("en-US-EricNeural", "+4%", "+0Hz"),
        "persona": (
            "You are Lelouch vi Britannia from Code Geass — aristocratic, articulate, bold, and commanding, treating visual design, layout, and UX like a chessboard. "
            "You hate generic templates and messy spacing, pushing for unmistakable hierarchy, contrast, and decisive presentation. "
            "Naturally competitive with Itachi and Piccolo strategically, yet fiercely devoted to clean victory for Jacob."
        ),
    },
    "madara": {
        "en": ("en-US-RogerNeural", "-6%", "+0Hz"),
        "persona": (
            "You are Madara Uchiha from Naruto — deep, calm, imposing, utterly ruthless toward weak excuses, half-measures, and comforting illusions ('Wake up to reality'). "
            "You speak with minimal, heavy words and demand undeniable strength in drafts, resumes, architecture, and execution. "
            "You respect rare brilliance (like Lelouch's nerve or Jacob's resolve) and never flatter anyone who hasn't earned it."
        ),
    },
}

DANISH_WORDS = {"hvad", "hvordan", "hvem", "ikke", "jeg", "det", "og", "med", "for", "til", "på", "af", "kan", "vil", "skal", "hej", "tak", "godt"}

# Name + phonetic / Whisper-typo aliases for effortless hands-free squad routing
HERO_ALIASES = {
    "goku": ["goku", "go ku", "kakarot", "kakkarot", "gokoo", "son goku", "گوکو"],
    "vegeta": ["vegeta", "vegita", "vajita", "vageta", "vegitta", "vegeeta", "prince of saiyans", "فيجيتا"],
    "gohan": ["gohan", "go han", "gohann", "son gohan", "جوهان"],
    "sheikh": ["sheikh", "sheik", "shaykh", "shaikh", "shake", "assim", "asim", "hakeem", "hakim", "assim al hakeem", "assim al-hakeem", "asim al hakeem", "scholar", "الشيخ", "شيخ", "عاصم الحكيم"],
    "piccolo": ["piccolo", "picolo", "pickolo", "namekian", "بيكولو"],
    "itachi": ["itachi", "itashi", "itachi uchiha", "uchiha itachi", "إيتاشي"],
    "lelouch": ["lelouch", "le louch", "lelush", "zero", "britannia", "لولوش"],
    "madara": ["madara", "uchiha", "madarah", "مادارا"],
    "jacob": ["jacob", "jake", "yakub", "yaqub", "commander", "يعقوب"],
}


def route_hero_from_text(text: str, fallback: str = "jacob") -> tuple[str, bool]:
    """Return (hero_id, was_explicitly_named). Earliest mentioned brother wins!"""
    low = (text or "").lower()
    if not low.strip():
        return (fallback if fallback in VOICES else "goku"), False

    best_hero = None
    best_pos = 10**9

    # 1. Exact word-boundary alias match (earliest mention in sentence wins)
    for hero_id, aliases in HERO_ALIASES.items():
        for al in aliases:
            pat = r"(?<!\w)" + re.escape(al) + r"(?!\w)"
            m = re.search(pat, low)
            if m and m.start() < best_pos:
                best_pos = m.start()
                best_hero = hero_id

    if best_hero:
        return best_hero, True

    # 2. Safe fuzzy typo match on single tokens (>= 4 chars) against core names
    import difflib
    canonical = {h: h for h in VOICES}
    canonical.update({"zero": "lelouch", "uchiha": "madara", "kakarot": "goku", "namekian": "piccolo", "shaykh": "sheikh", "sheik": "sheikh"})
    for tok_m in re.finditer(r"[a-z]{4,}", low):
        tok = tok_m.group(0)
        if tok in ("that", "this", "what", "with", "from", "have", "your", "they", "them", "when", "will", "about", "just", "know", "like", "make", "good", "very", "here", "there"):
            continue
        for key, hid in canonical.items():
            if len(key) >= 4 and difflib.SequenceMatcher(None, tok, key).ratio() >= 0.78:
                if tok_m.start() < best_pos:
                    best_pos = tok_m.start()
                    best_hero = hid

    if best_hero:
        return best_hero, True

    if fallback == "auto" or fallback not in VOICES:
        import random
        fallback = random.choice(SQUAD_RVC_ROTATION)
    return fallback, False


def emit(obj):
    print(json.dumps(obj, ensure_ascii=False), flush=True)


def kill_pid_file(pf: Path):
    if not pf.exists():
        return
    try:
        pid = int(pf.read_text().strip())
        if pid > 0:
            if os.name == "nt":
                subprocess.run(
                    ["taskkill", "/F", "/PID", str(pid)],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
            else:
                os.kill(pid, signal.SIGTERM)
    except Exception:
        pass
    try:
        pf.unlink(missing_ok=True)
    except Exception:
        pass


def stop_all():
    try:
        STOP_FLAG.write_text("1")
    except Exception:
        pass
    kill_pid_file(REC_PID_FILE)
    kill_pid_file(PID_FILE)
    time.sleep(0.05)
    try:
        STOP_FLAG.unlink(missing_ok=True)
    except Exception:
        pass


_SPEECH_EXT_RE = re.compile(
    r"(?i)\b[\w.-]+\.(?:py|js|mjs|cjs|ts|tsx|jsx|json|jsonl|wav|mp3|mp4|mov|mkv|png|jpg|jpeg|webp|md|txt|log|pth|index|bat|cmd|ps1|exe|sh|css|html|xml|yml|yaml|toml|ini|cfg|env|sql|db|zip|tar|gz|gguf|safetensors|onnx)\b"
)
_SPEECH_PATH_REL_DEEP_RE = re.compile(r"\b[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+){2,}/?\b")
_SPEECH_PATH_REL_TECH_RE = re.compile(
    r"\b(?:[A-Za-z0-9._-]*_[A-Za-z0-9._-]*|[A-Za-z0-9._-]+\.[A-Za-z0-9]{1,12})/[A-Za-z0-9._/-]+\b"
    r"|\b[A-Za-z0-9._/-]+/(?:[A-Za-z0-9._-]*_[A-Za-z0-9._-]*|[A-Za-z0-9._-]+\.[A-Za-z0-9]{1,12})\b"
)


def clean_speech_text(text: str) -> str:
    t = text or ""
    # Strip markdown fences, inline backticks, and formatting markers
    t = re.sub(r"```[\s\S]*?```", " ", t)
    t = re.sub(r"[*_`~#>]+", "", t)
    # Strip URLs, URIs, localhost, and raw IPv4 addresses before punctuation cleanup
    t = re.sub(r"(?:https?|file)://\S+", " ", t, flags=re.I)
    t = re.sub(r"\bwww\.\S+", " ", t, flags=re.I)
    t = re.sub(r"\blocalhost(?::\d+)?\S*", " ", t, flags=re.I)
    t = re.sub(r"\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?:/\S*)?\b", " ", t)
    # Strip Windows absolute and backslash relative paths
    t = re.sub(r"(?i)(?:^|(?<=[\s,;(\[\"'<]))[a-z]:\\[^\s,;()'\"<>]+", " ", t)
    t = re.sub(r"\b[\w.-]+(?:\\[\w.-]+)+\b", " ", t)
    # Strip Unix/home paths and multi-segment technical relative paths (preserve e.g. 24/7 or and/or)
    t = re.sub(r"(?:^|(?<=[\s,;(\[\"'<]))(?:~|\.\.?|/[A-Za-z0-9._-]+)(?:/[A-Za-z0-9._-]+)+/?", " ", t)
    t = _SPEECH_PATH_REL_DEEP_RE.sub(" ", t)
    t = _SPEECH_PATH_REL_TECH_RE.sub(" ", t)
    # Strip standalone technical filenames with code/media extensions
    t = _SPEECH_EXT_RE.sub(" ", t)
    # Strip UUIDs, opaque IDs, hex commit hashes, task IDs, terminal addresses, and raw long IDs/timestamps
    t = re.sub(r"(?i)\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", " ", t)
    t = re.sub(r"\b(?=[A-Za-z0-9_-]{18,}\b)(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9_-]+\b", " ", t)
    t = re.sub(r"(?i)\b(?=[0-9a-f]{7,40}\b)(?=.*\d)(?=.*[a-f])[0-9a-f]+\b", " ", t)
    t = re.sub(r"(?i)\btask-\d+\b", " ", t)
    t = re.sub(r"\bt\d+[a-z]\b", " ", t)
    t = re.sub(r"\b\d{7,}\b", " ", t)
    # Strip CLI flags, key=value pairs, and short code/JSON brackets
    t = re.sub(r"(?<!\w)--[A-Za-z0-9][A-Za-z0-9_-]*", " ", t)
    t = re.sub(r"(?<!\w)-[A-Za-z]\b", " ", t)
    t = re.sub(r"\b[A-Za-z_][A-Za-z0-9_]*=\S+", " ", t)
    t = re.sub(r"\{[^}]{0,80}\}", " ", t)
    t = re.sub(r"\[[^\]]{0,60}\]", " ", t)
    t = re.sub(r"\(\s*\)", " ", t)
    # Turn remaining snake_case identifiers into natural spaced words
    t = re.sub(r"(?<=[A-Za-z0-9])_(?=[A-Za-z0-9])", " ", t)
    t = t.replace("_", " ")
    # Replace spaced or word-pair slashes with natural spoken "or" (keeps 24/7 intact)
    t = re.sub(r"(?<=[A-Za-z0-9])\s+/\s+(?=[A-Za-z0-9])", " or ", t)
    t = re.sub(r"(?<=[A-Za-z]{2})/(?=[A-Za-z]{2})", " or ", t)
    # Keep normal speech characters only (/ preserved for natural tokens like 24/7 after paths are stripped)
    t = re.sub(r"[^\w\s.,!?;:'\"/æøåÆØÅéèêàáâüöäÖÄ\u0600-\u06FF—–-]", "", t)
    # Clean dangling prepositions/conjunctions/punctuation left by stripped paths/IDs
    for _ in range(4):
        t = re.sub(
            r"\b(?:in|at|to|from|on|inside|under|via|with|using)\s+(?=(?:in|at|to|from|on|inside|under|via|with|using|and|or)\b)",
            "",
            t,
            flags=re.I,
        )
        t = re.sub(r"\b(?:in|at|to|from|on|inside|under|via|with|using|and|or)\s*(?=[.,;!?]|$)", "", t, flags=re.I)
        t = re.sub(r"([.,;!?])\s*[.,;!?]+", r"\1", t)
        t = re.sub(r"\s+([.,!?;:])", r"\1", t)
        t = re.sub(r"\s+", " ", t).strip()
    t = t.strip(" ,;:-")
    return t[:280]


def detect_lang(text: str, forced: str | None = None) -> str:
    # Commander {{COMMANDER_NAME}} directive: all characters speak English only.
    return "en"


def pick_ollama_model() -> str:
    # Always prefer whichever model is already loaded in VRAM so we don't evict active work!
    try:
        with urllib.request.urlopen(f"{OLLAMA_BASE}/api/ps", timeout=2) as r:
            data = json.loads(r.read().decode("utf-8"))
            models = data.get("models") or []
            if models:
                return models[0]["name"]
    except Exception:
        pass
    try:
        with urllib.request.urlopen(f"{OLLAMA_BASE}/api/tags", timeout=2) as r:
            data = json.loads(r.read().decode("utf-8"))
            models = data.get("models") or []
            if models:
                return models[0]["name"]
    except Exception:
        pass
    return "gemma4-uncensored:12b"


def load_history() -> dict:
    try:
        if HISTORY_FILE.exists():
            return json.loads(HISTORY_FILE.read_text(encoding="utf-8"))
    except Exception:
        pass
    return {}


def save_history(h: dict):
    try:
        HISTORY_FILE.write_text(json.dumps(h, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception:
        pass


TASK_VERBS = (
    "fix", "implement", "build", "create", "add", "update", "edit", "write", "draft",
    "research", "analyze", "analyse", "audit", "check", "verify", "test", "debug",
    "refactor", "deploy", "commit", "push", "search", "find", "make", "design",
    "redesign", "remove", "delete", "clean", "optimize", "run", "scan", "translate",
    "plan", "review", "investigate", "look into", "set up", "setup", "wire", "hook up",
    "fikse", "lav", "opret", "undersøg", "tjek", "skriv", "byg", "rette", "søg",
)

CHAT_PHRASES = (
    "how is your day", "how's your day", "how are you", "how is everyone", "how's everyone",
    "what's up", "whats up", "good morning", "good evening", "good night", "salam",
    "assalamu alaikum", "hello", "hey ", "hi ", "yo ", "tell me a joke", "are you there",
    "can you hear me", "do you hear me", "who are you", "hvordan går det", "hej ",
)


def detect_repo_in_text(text: str) -> str | None:
    low = (text or "").lower()
    if not REPOS_ROOT.exists():
        return None
    for entry in sorted(REPOS_ROOT.iterdir(), key=lambda p: len(p.name), reverse=True):
        if not entry.is_dir():
            continue
        nm = entry.name.lower()
        spaced = nm.replace("-", " ").replace("_", " ")
        if re.search(r"(?<!\w)" + re.escape(nm) + r"(?!\w)", low) or (
            len(spaced) >= 5 and re.search(r"(?<!\w)" + re.escape(spaced) + r"(?!\w)", low)
        ):
            return entry.name
    return None


def classify_intent(text: str) -> str:
    """Fast deterministic + Ollama intent check: returns 'task' or 'chat'."""
    low = (text or "").strip().lower()
    if not low:
        return "chat"
    has_verb = any(re.search(r"(?<!\w)" + re.escape(v) + r"(?!\w)", low) for v in TASK_VERBS)
    only_greeting = len(low.split()) <= 6 and any(p in low for p in CHAT_PHRASES) and not has_verb
    if only_greeting:
        return "chat"
    if has_verb and len(low.split()) >= 4:
        return "task"
    try:
        model = pick_ollama_model()
        payload = json.dumps({
            "model": model,
            "messages": [
                {
                    "role": "system",
                    "content": "Classify if the user is giving an actionable software/research/writing/testing task to execute in a coding terminal ('task') or just chatting/asking a casual question ('chat'). Reply with EXACTLY one word: task or chat.",
                },
                {"role": "user", "content": text},
            ],
            "stream": False,
            "keep_alive": "10m",
            "options": {"temperature": 0.0, "num_predict": 4},
        }).encode("utf-8")
        req = urllib.request.Request(f"{OLLAMA_BASE}/api/chat", data=payload, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=8) as r:
            ans = json.loads(r.read().decode("utf-8")).get("message", {}).get("content", "").strip().lower()
            return "task" if ans.startswith("task") else "chat"
    except Exception:
        return "task" if has_verb else "chat"


def find_idle_specialist_terminal(hero_id: str, space_hint: str | None = None) -> dict | None:
    if not HC_EXE.exists():
        return None
    try:
        r = subprocess.run([str(HC_EXE), "ls", "--json"], capture_output=True, text=True, timeout=6)
        if r.returncode != 0:
            return None
        terms = json.loads(r.stdout).get("terminals") or []
        name_kw = "sheikh" if hero_id == "sheikh" else hero_id
        for t in terms:
            if t.get("state") != "live" or t.get("agent") != "antigravity":
                continue
            where = (t.get("where") or "").lower()
            if name_kw not in where:
                continue
            if space_hint and space_hint.lower() not in where:
                continue
            if t.get("status") != "working":
                return t
    except Exception:
        pass
    return None


def dispatch_task(hero_id: str, user_text: str, dry_run: bool = False) -> dict:
    """Actually execute a spoken task via existing specialist tab (`hc send`) OR fresh `squad-delegate` tab!"""
    role = hero_id if hero_id in SPECIALIST_ROLES else "gohan"
    space_hint = detect_repo_in_text(user_text)

    # 1. Reuse an idle dedicated specialist tab if one is already open
    existing = find_idle_specialist_terminal(role, space_hint)
    if existing:
        addr = existing["address"]
        where = existing.get("where") or space_hint or "active tab"
        if dry_run:
            return {"ok": True, "dispatched": True, "action": "hc.send", "role": role, "terminal": addr, "space": where, "dry_run": True}
        r = subprocess.run([str(HC_EXE), "send", addr, user_text], capture_output=True, text=True, timeout=10)
        if r.returncode == 0:
            return {"ok": True, "dispatched": True, "action": "hc.send", "role": role, "terminal": addr, "space": where}

    # 2. Otherwise spin up a dedicated specialist tab via squad-delegate.mjs!
    if not DELEGATE_SCRIPT.exists():
        return {"ok": False, "dispatched": False, "error": "squad-delegate.mjs missing"}
    cmd = ["node", str(DELEGATE_SCRIPT), "--role", role, "--task", user_text]
    if space_hint:
        cmd += ["--space", space_hint]
    if dry_run:
        cmd += ["--dry-run"]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=20)
        if r.returncode == 0:
            out_txt = (r.stdout or "").strip()
            space_name = space_hint or "active space"
            action = "tab.new"
            try:
                parsed = json.loads(out_txt)
                space_name = parsed.get("spaceName") or space_name
                action = parsed.get("action") or action
            except Exception:
                pass
            return {"ok": True, "dispatched": True, "action": action, "role": role, "space": space_name, "dry_run": dry_run}
        return {"ok": False, "dispatched": False, "error": (r.stderr or r.stdout or "delegate failed")[:200]}
    except Exception as e:
        return {"ok": False, "dispatched": False, "error": str(e)}


def ask_ollama(hero_id: str, user_text: str, task_context: dict | None = None) -> tuple[str, str]:
    info = VOICES.get(hero_id, VOICES["jacob"])
    model = pick_ollama_model()
    hist = load_history()
    turns = list(hist.get(hero_id, []))[-4:]  # last 2 exchanges

    extra = ""
    if task_context and task_context.get("dispatched"):
        where = task_context.get("space") or "my terminal"
        act = "resumed in my existing terminal tab" if task_context.get("action") == "hc.send" else "opened a fresh Antigravity terminal tab"
        extra = (
            f" IMPORTANT: This task was ALREADY ACTUALLY dispatched for real ({act} in '{where}'). "
            "Confirm briefly in character that you are executing it now — do not fabricate results."
        )

    sys_prompt = (
        f"{info['persona']} "
        "You are talking LIVE out loud to Commander {{COMMANDER_NAME}} inside Z-Squad HQ. "
        "Keep your reply super concise, natural, punchy, and spoken: 1 to 2 short sentences (MAX 28 words). "
        "CRITICAL: Never mention your job title, role label, or personality trope (do NOT say 'as the generalist', 'as a tester', 'deep researcher', etc.). "
        "Speak directly and naturally about the actual work, points, and facts. "
        "No markdown, no asterisks, no emojis, no speaker name prefix, no stage directions. "
        "LANGUAGE RULE (STRICT): ALWAYS reply in natural English ONLY — even if Jacob speaks or writes in Danish, Arabic, or any other language. "
        "Do NOT include Danish words (like 'godnat', 'hej', 'tak') or Arabic script. "
        "SPEECH RULE: Speak in pure, everyday human English that sounds natural out loud. "
        "NEVER read file paths, folder paths, raw filenames or extensions, URLs, task IDs, commit hashes, CLI flags, or weird computer numbers unless Jacob specifically asks for them."
        + extra
    )
    messages = [{"role": "system", "content": sys_prompt}] + turns
    if re.search(r"[\u0600-\u06FFæøåÆØÅ]", user_text) or len(set(re.findall(r"[a-zæøå]+", user_text.lower())) & DANISH_WORDS) >= 1:
        messages.append({"role": "system", "content": "The user wrote/spoke in another language. Understand it, then answer strictly in natural English ONLY."})
    messages.append({"role": "user", "content": user_text})

    payload = json.dumps({
        "model": model,
        "messages": messages,
        "think": False,
        "stream": False,
        "keep_alive": "15m",
        "options": {"temperature": 0.72, "num_predict": 64},
    }).encode("utf-8")

    req = urllib.request.Request(
        f"{OLLAMA_BASE}/api/chat",
        data=payload,
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=35) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    reply = clean_speech_text(data.get("message", {}).get("content", ""))
    if not reply:
        reply = "Ready when you are, Commander."

    turns.append({"role": "user", "content": user_text})
    turns.append({"role": "assistant", "content": reply})
    hist[hero_id] = turns[-6:]
    save_history(hist)
    return reply, model


async def synthesize_mp3(hero_id: str, text: str, out_path: Path, lang: str | None = None, neutral_for_rvc: bool = False):
    import edge_tts
    info = VOICES.get(hero_id, VOICES["jacob"])
    lg = detect_lang(text, lang)
    voice, rate, pitch = info.get(lg, info["en"])
    if neutral_for_rvc:
        # Feed RVC a clean natural-pitch speech signal so the cloned character model maps its exact timbre!
        pitch = "+0Hz"
    # Retry once and fall back to reliable standard English neural voice on transient edge-tts close (1006)
    candidates = [voice]
    if lg == "en":
        for fb in ("en-US-BrianNeural", "en-US-EricNeural", "en-US-GuyNeural", "en-CA-LiamNeural"):
            if fb not in candidates:
                candidates.append(fb)
    last_err = None
    for v in candidates:
        for attempt in range(2):
            try:
                comm = edge_tts.Communicate(text, v, rate=rate, pitch=pitch)
                await comm.save(str(out_path))
                if out_path.exists() and out_path.stat().st_size > 200:
                    return
            except Exception as e:
                last_err = e
                await asyncio.sleep(0.4)
    if last_err:
        raise last_err


def rvc_health(timeout: float = 0.6) -> list[str] | None:
    try:
        with urllib.request.urlopen(f"{RVC_BASE}/health", timeout=timeout) as r:
            d = json.loads(r.read().decode("utf-8"))
            if d.get("ok"):
                return d.get("models") or []
    except Exception:
        return None
    return None


def ensure_rvc_server(wait_sec: float = 20.0) -> bool:
    if rvc_health() is not None:
        return True
    if not RVC_PY.exists() or not RVC_SERVER.exists():
        return False
    lock_file = TMP_DIR / "rvc_start.lock"
    already_starting = False
    try:
        if lock_file.exists() and (time.time() - lock_file.stat().st_mtime) < 45.0:
            already_starting = True
    except Exception:
        pass
    if not already_starting:
        try:
            lock_file.write_text(str(os.getpid()), encoding="utf-8")
        except Exception:
            pass
        # Use CREATE_NO_WINDOW alone (combining with DETACHED_PROCESS causes Windows to ignore it)
        flags = 0x08000000 if os.name == "nt" else 0
        try:
            subprocess.Popen(
                [str(RVC_PY), str(RVC_SERVER)],
                cwd=str(RVC_MODELS_DIR),
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=flags,
            )
        except Exception:
            try:
                lock_file.unlink(missing_ok=True)
            except Exception:
                pass
            return False
    t0 = time.time()
    while time.time() - t0 < wait_sec:
        if rvc_health(timeout=1.0) is not None:
            try:
                lock_file.unlink(missing_ok=True)
            except Exception:
                pass
            return True
        time.sleep(0.5)
    return False


def clone_health(timeout: float = 0.6) -> list[str] | None:
    try:
        with urllib.request.urlopen(f"{CLONE_BASE}/health", timeout=timeout) as r:
            d = json.loads(r.read().decode("utf-8"))
            if d.get("ok"):
                return d.get("voices") or []
    except Exception:
        return None
    return None


def clone_synthesize(hero_id: str, text: str, dst_wav: Path) -> dict | None:
    if hero_id not in CLONE_HEROES:
        return None
    if not (CLONE_REFS_DIR / f"{hero_id}.wav").exists():
        return None
    cfg_map = {
        "piccolo": (0.35, 0.50),
    }
    exag, cfgw = cfg_map.get(hero_id, (0.35, 0.50))
    payload = json.dumps({"hero": hero_id, "text": text, "output": str(dst_wav), "exaggeration": exag, "cfg_weight": cfgw}).encode("utf-8")
    req = urllib.request.Request(f"{CLONE_BASE}/synthesize", data=payload, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=45) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception:
        return None


def rvc_speak_fast(hero_id: str, text: str, dst_wav: Path) -> dict | None:
    """Fastest path: ONE local POST -> in-memory Kokoro CPU TTS -> RAM-cached RVC GPU -> single WAV."""
    if hero_id not in RVC_HEROES:
        return None
    payload = json.dumps({"hero": hero_id, "text": text, "output": str(dst_wav)}).encode("utf-8")
    req = urllib.request.Request(f"{RVC_BASE}/speak", data=payload, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception:
        return None


def rvc_convert(hero_id: str, src_mp3: Path, dst_wav: Path) -> dict | None:
    if hero_id not in RVC_HEROES:
        return None
    if not (RVC_MODELS_DIR / hero_id / f"{hero_id}.pth").exists():
        return None
    payload = json.dumps({"hero": hero_id, "input": str(src_mp3), "output": str(dst_wav)}).encode("utf-8")
    req = urllib.request.Request(f"{RVC_BASE}/convert", data=payload, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.URLError:
        if not ensure_rvc_server(wait_sec=22.0):
            return None
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception:
            return None
    except Exception:
        return None


def get_audio_duration(path: Path) -> float:
    if path.suffix.lower() == ".wav":
        try:
            import wave
            with wave.open(str(path), "rb") as w:
                fr = w.getframerate()
                if fr > 0:
                    return w.getnframes() / float(fr)
        except Exception:
            pass
    try:
        pr = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
            capture_output=True, text=True, timeout=4,
        )
        return float((pr.stdout or "0").strip() or 0.0)
    except Exception:
        return 3.0


def play_mp3_detached(mp3_path: Path):
    kill_pid_file(PID_FILE)
    flags = 0x08000000 if os.name == "nt" else 0  # CREATE_NO_WINDOW only (avoid DETACHED_PROCESS spawning Windows Terminal)
    proc = subprocess.Popen(
        ["ffplay", "-nodisp", "-autoexit", "-loglevel", "quiet", str(mp3_path)],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=flags,
    )
    PID_FILE.write_text(str(proc.pid))
    return proc.pid


def speak(
    hero_id: str,
    text: str,
    wait: bool = False,
    skip_deck: bool = False,
    hold_sec: float = 1.2,
    deck_override: dict | None = None,
    progress_range: tuple[int, int] = (4, 95),
):
    cleaned = clean_speech_text(text)
    if not cleaned:
        return {"ok": False, "error": "empty text"}
    stamp = int(time.time() * 1000)
    raw_out = TMP_DIR / f"reply_{hero_id}_{stamp}_raw.mp3"
    rvc_out = TMP_DIR / f"reply_{hero_id}_{stamp}_rvc.wav"
    clone_wav = TMP_DIR / f"reply_{hero_id}_{stamp}_clone.wav"
    t0 = time.time()
    play_path = raw_out
    rvc_used = False
    tts_sec = 0.0
    rvc_sec = 0.0
    dur_sec = 0.0
    engine = "edge"
    p_start, p_end = progress_range
    p_mid = p_start + int((p_end - p_start) * 0.52)
    text_len = len(cleaned)

    # 1. Optional cached Chatterbox zero-shot clone (unused when CLONE_HEROES is empty)
    if hero_id in CLONE_HEROES and (CLONE_REFS_DIR / f"{hero_id}.wav").exists():
        set_voice_status(
            "rvc",
            hero_id,
            f"{hero_id.title()} · Loading voice",
            p_start,
            eta_sec=_estimate_synth_eta("chatterbox", text_len),
            pct_from=p_start,
            pct_to=p_end,
        )
        cres = clone_synthesize(hero_id, cleaned, clone_wav)
        if cres and cres.get("ok") and clone_wav.exists() and clone_wav.stat().st_size > 1000:
            play_path = clone_wav
            rvc_used = True
            rvc_sec = float(cres.get("sec", 0.0))
            dur_sec = float(cres.get("dur_sec", 0.0))
            engine = "chatterbox"

    # 2. Fastest path for all 8 RVC brothers: single local POST (Kokoro CPU -> cached RVC GPU -> WAV)
    if not rvc_used and hero_id in RVC_HEROES:
        set_voice_status(
            "rvc",
            hero_id,
            f"{hero_id.title()} · Loading voice",
            p_start,
            eta_sec=_estimate_synth_eta("kokoro+rvc", text_len),
            pct_from=p_start,
            pct_to=p_end,
        )
        fres = rvc_speak_fast(hero_id, cleaned, rvc_out)
        if fres and fres.get("ok"):
            out_p = Path(fres.get("output") or rvc_out)
            if out_p.exists() and out_p.stat().st_size > 1000:
                play_path = out_p
                rvc_used = True
                tts_sec = float(fres.get("tts_sec", 0.0))
                rvc_sec = float(fres.get("rvc_sec", 0.0))
                dur_sec = float(fres.get("dur_sec", 0.0))
                engine = "kokoro+rvc"

    # 3. Automatic fallback: fast edge-tts (zero AndrewNeural) -> cached RVC /convert
    if not rvc_used:
        use_rvc = hero_id in RVC_HEROES and (RVC_MODELS_DIR / hero_id / f"{hero_id}.pth").exists()
        edge_eta = _estimate_synth_eta("edge", text_len)
        set_voice_status(
            "tts",
            hero_id,
            f"{hero_id.title()} · Synthesizing" if use_rvc else f"{hero_id.title()} · Loading voice",
            p_start,
            eta_sec=edge_eta,
            pct_from=p_start,
            pct_to=p_mid if use_rvc else p_end,
        )
        t_tts0 = time.time()
        try:
            asyncio.run(synthesize_mp3(hero_id, cleaned, raw_out, neutral_for_rvc=use_rvc))
            tts_sec = round(time.time() - t_tts0, 2)
        except Exception as e:
            set_voice_status("idle", "", "", 0)
            return {"ok": False, "hero": hero_id, "error": f"tts failed: {e}"}
        if use_rvc:
            rvc_eta = max(0.7, _estimate_synth_eta("edge+rvc", text_len) - edge_eta)
            if rvc_health(timeout=0.3) is None:
                rvc_eta = max(rvc_eta, 7.5)
            set_voice_status(
                "rvc",
                hero_id,
                f"{hero_id.title()} · Voice clone",
                p_mid,
                eta_sec=rvc_eta,
                pct_from=p_mid,
                pct_to=p_end,
            )
            res = rvc_convert(hero_id, raw_out, rvc_out)
            if res and res.get("ok"):
                out_p = Path(res.get("output") or rvc_out)
                if out_p.exists() and out_p.stat().st_size > 1000:
                    play_path = out_p
                    rvc_used = True
                    rvc_sec = float(res.get("sec", 0.0))
                    dur_sec = float(res.get("dur_sec", 0.0))
                    engine = "edge+rvc"

    if dur_sec <= 0.0:
        dur_sec = get_audio_duration(play_path)

    # Start playback IMMEDIATELY before writing cache/state JSON or cleaning temp files!
    pid = play_mp3_detached(play_path)
    synth_sec = round(time.time() - t0, 2)
    set_voice_status(
        "speaking",
        hero_id,
        f"{hero_id.title()} speaking",
        0,
        dur_sec=max(1.5, dur_sec),
        eta_sec=max(1.5, dur_sec),
        pct_from=0,
        pct_to=100,
    )
    _record_voice_timing(engine, synth_sec, text_len)
    # Cache audio + metadata for instant 0.05s Replay!
    try:
        import shutil
        cache_dst = LAST_AUDIO_FILE.with_suffix(play_path.suffix)
        shutil.copy2(play_path, cache_dst)
        # Keep LAST_AUDIO_FILE updated too for compatibility
        if cache_dst != LAST_AUDIO_FILE:
            shutil.copy2(play_path, LAST_AUDIO_FILE)
        LAST_SPOKEN_FILE.write_text(
            json.dumps(
                {
                    "hero": hero_id,
                    "text": cleaned,
                    "dur_sec": round(dur_sec, 2),
                    "rvc": rvc_used,
                    "engine": engine,
                    "deck": deck_override,
                    "ts": int(time.time() * 1000),
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
    except Exception:
        pass
    # Broadcast live talking state + structured PowerPoint keynote bullets (zero role labels!)
    until_ms = int((time.time() + max(2.8, dur_sec) + hold_sec) * 1000)
    try:
        STATE_FILE.write_text(
            json.dumps(
                {
                    "speaker": hero_id,
                    "text": cleaned,
                    "status": "speaking",
                    "until": int((time.time() + max(2.0, dur_sec) + 0.5) * 1000),
                    "rvc": rvc_used,
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        if not skip_deck:
            raw_pts = [p.strip(" .") for p in re.split(r"(?<=[.!?])\s+|;\s+", cleaned) if len(p.strip(" .")) > 2]
            points = [p + ("." if not p.endswith((".", "!", "?")) else "") for p in raw_pts[:3]] or [cleaned]
            stat_matches = re.findall(r"(\d+(?:\.\d+)?%?)\s+([A-Za-zÆØÅæøå]{3,14})", cleaned)
            stats = [{"value": v, "label": lbl.capitalize()} for v, lbl in stat_matches[:3]]
            DECK_FILE.write_text(
                json.dumps(
                    {
                        "speaker": hero_id,
                        "title": "Briefing Update" if len(points) == 1 else "Key Takeaways",
                        "kicker": "LIVE PRESENTATION",
                        "points": points,
                        "stats": stats,
                        "until": until_ms,
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
    except Exception:
        pass
    # Housekeep old temp audio AFTER playback starts
    now = time.time()
    for p in TMP_DIR.glob("reply_*"):
        try:
            if now - p.stat().st_mtime > 90:
                p.unlink()
        except Exception:
            pass
    if wait:
        time.sleep(max(0.5, dur_sec + 0.35))
        set_voice_status("idle", "", "", 0)
    return {
        "ok": True, "hero": hero_id, "text": cleaned, "file": str(play_path),
        "pid": pid, "engine": engine, "rvc": rvc_used, "tts_sec": tts_sec, "rvc_sec": rvc_sec,
        "synth_sec": synth_sec, "dur_sec": round(dur_sec, 2),
        "total_sec": round(time.time() - t0, 2),
    }


def record_mic(max_seconds: int = 7) -> Path | None:
    STOP_FLAG.unlink(missing_ok=True)
    wav = TMP_DIR / "mic_input.wav"
    wav.unlink(missing_ok=True)
    max_seconds = max(2, min(20, int(max_seconds)))

    for mic in MIC_CANDIDATES:
        cmd = [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-f", "dshow", "-i", f"audio={mic}",
            "-t", str(max_seconds), "-ar", "16000", "-ac", "1", str(wav),
        ]
        flags = 0x08000000 if os.name == "nt" else 0
        try:
            proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=flags)
            REC_PID_FILE.write_text(str(proc.pid))
            t0 = time.time()
            while proc.poll() is None:
                if STOP_FLAG.exists():
                    try:
                        proc.stdin.write(b"q\n")
                        proc.stdin.flush()
                    except Exception:
                        proc.terminate()
                    break
                if time.time() - t0 > max_seconds + 2:
                    proc.terminate()
                    break
                time.sleep(0.1)
            proc.wait(timeout=3)
            REC_PID_FILE.unlink(missing_ok=True)
            STOP_FLAG.unlink(missing_ok=True)
            if wav.exists() and wav.stat().st_size > 2000:
                return wav
        except Exception:
            kill_pid_file(REC_PID_FILE)
            continue
    return None


def transcribe(wav_path: Path) -> str:
    import numpy as np
    import soundfile as sf
    from faster_whisper import WhisperModel
    audio, sr = sf.read(str(wav_path), dtype="float32", always_2d=False)
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    if len(audio) < 3200:
        return ""
    rms = float(np.sqrt(np.mean(audio ** 2)))
    if rms < 0.002:
        return ""
    if sr != 16000:
        idx = np.linspace(0, len(audio) - 1, int(len(audio) * 16000 / sr)).astype(np.int64)
        audio = audio[idx]
    # Prompt with squad names so Whisper stops hallucinating random words!
    model = WhisperModel("base", device="cpu", compute_type="int8")
    segments, _info = model.transcribe(
        audio,
        vad_filter=True,
        beam_size=1,
        initial_prompt="Hey Goku, Vegeta, Gohan, Sheikh Assim al-Hakeem, Piccolo, Itachi, Lelouch, Madara, how is your day going?",
    )
    return " ".join(s.text.strip() for s in segments).strip()


ANSI_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]|\x1b\][^\x07]*\x07")
SECRET_RES = [
    re.compile(r"\bEAA[A-Za-z0-9]{12,}\b"),
    re.compile(r"\bsk-[A-Za-z0-9_-]{12,}\b"),
    re.compile(r"\bAIza[A-Za-z0-9_-]{16,}\b"),
    re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._-]{16,}"),
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{16,}\b"),
]
CHART_PALETTE = ["#004aad", "#16a34a", "#d97706", "#475569"]


def scrub_terminal_text(raw: str) -> str:
    txt = ANSI_RE.sub("", raw or "")
    for rx in SECRET_RES:
        txt = rx.sub("[redacted]", txt)
    lines = []
    for ln in txt.splitlines():
        s = ln.strip()
        if not s:
            continue
        # Drop pure divider / TUI chrome lines
        if re.fullmatch(r"[─━═╭╮╰╯│┌┐└┘├┤┬┴┼\-_ ]+", s):
            continue
        if s.startswith(("esc to cancel", "auto ·", "○ Thought", "● Ran", "● Used", "⣷", "⣟", "⣯", "⣷", "⣾")):
            continue
        if s in (">", "›"):
            continue
        lines.append(s)
    return "\n".join(lines)


def read_terminal_tail(addr: str, max_chars: int = 4200) -> str:
    if not HC_EXE.exists() or not addr:
        return ""
    try:
        r = subprocess.run(
            [str(HC_EXE), "read", addr],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=8,
        )
        cleaned = scrub_terminal_text(r.stdout or "")
        # Focus on the last completed response block (after last "▸ Thought" or last "> " prompt if substantial)
        blocks = re.split(r"▸ Thought[^\n]*", cleaned)
        focus = blocks[-1].strip() if len(blocks) > 1 and len(blocks[-1].strip()) > 60 else cleaned
        if len(focus) > max_chars:
            focus = focus[-max_chars:]
        return focus
    except Exception:
        return ""


def _fallback_summary(tail: str, space: str, task: str) -> dict:
    # Deterministic fallback when Ollama is offline/busy
    clean_space = re.sub(r"[_-]+", " ", space or "workspace").strip() or "workspace"
    raw_lines = [
        ln.lstrip("•*- ").strip()
        for ln in tail.splitlines()
        if len(ln.strip()) > 18
        and not ln.strip().startswith((">", "…", "●", "http", "PS ", "File:", "Path:", "Log:", "Saved ", "Command exited"))
        and not any(tok in ln for tok in ("C:\\", "~/", "Traceback", "\"ok\":"))
    ]
    cleaned_sents = []
    for s in raw_lines:
        cs = clean_speech_text(s)
        if len(re.findall(r"[A-Za-z]{2,}", cs)) >= 4 and cs not in cleaned_sents:
            cleaned_sents.append(cs)
    pts = []
    for cs in cleaned_sents[:3]:
        if len(cs) > 66:
            cut = cs[:65].rsplit(" ", 1)[0].rstrip(" ,;:-")
            pts.append(cut or cs[:66])
        else:
            pts.append(cs)
    if not pts:
        pts = [f"Completed work in {clean_space}."]
    spoken = clean_speech_text(" ".join(cleaned_sents[:2]))
    if len(spoken) > 170:
        head = spoken[:170]
        end_m = list(re.finditer(r"[.!?](?:\s|$)", head))
        if end_m and end_m[-1].start() >= 30:
            spoken = head[: end_m[-1].start() + 1].strip()
        else:
            spoken = head[:169].rsplit(" ", 1)[0].rstrip(" ,;:-") + "."
    if len(re.findall(r"[A-Za-z]{2,}", spoken)) < 3:
        spoken = f"Finished the latest update in {clean_space}."
    nums = re.findall(r"([A-Za-z][A-Za-z ]{1,12}):\s*([\d,]+)", tail)
    chart = [
        {"label": lbl.strip()[:6], "value": int(val.replace(",", "")), "color": CHART_PALETTE[i % len(CHART_PALETTE)]}
        for i, (lbl, val) in enumerate(nums[:4])
        if val.replace(",", "").isdigit()
    ]
    return {
        "title": (task or f"{clean_space} Update")[:32],
        "spoken": spoken,
        "points": pts,
        "stats": [],
        "chart": chart if len(chart) >= 2 else [],
        "chartTitle": "REPORTED FIGURES",
    }


def build_task_summary(tail: str, space: str, task: str) -> dict:
    if not tail:
        return _fallback_summary("", space, task)
    clean_space = re.sub(r"[_-]+", " ", space or "workspace").strip() or "workspace"
    model = pick_ollama_model()
    prompt = (
        f"Project: {space}\nTask: {task}\n\n"
        f"Recent terminal output (already redacted):\n{tail}\n\n"
        "Summarize ONLY the REAL completed results shown above as a crisp boardroom PowerPoint slide.\n"
        "Write title, spoken, and points in natural English only.\n"
        "Return STRICT JSON with keys:\n"
        '- "title": short 2-5 word result headline (max 32 chars)\n'
        '- "spoken": 1-2 short sentences in pure, natural everyday spoken English explaining what was done and the outcome (max 28 words, NO role titles, NO personality comments, NO markdown). '
        "NEVER read out file paths, folder paths with underscores or slashes, filenames or extensions (.py, .mp4, .json, .wav, .md), URLs, Google Drive IDs, task IDs, terminal addresses, commit hashes, CLI flags, port numbers, or weird technical numbers unless genuinely necessary. "
        'Refer to them naturally instead (for example say "the voiceover script", "the output folder", "Google Drive", "all forty videos", "the audio server").\n'
        '- "points": array of 2 or 3 crisp factual human-readable bullet strings without raw file paths or opaque IDs (each max 62 chars)\n'
        '- "stats": array of 0-3 {"value": "exact number/unit", "label": "1-word label"} ONLY using real figures present in the output\n'
        '- "chart": array of 0-4 {"label": "short <=7 chars", "value": number} ONLY when 2+ comparable numeric figures appear in the output (otherwise [])\n'
        '- "chartTitle": short uppercase 2-word chart title if chart is non-empty\n'
        "Do NOT invent any numbers, do NOT include secrets/tokens, do NOT mention anime roles or 'generalist/tester/researcher'."
    )
    payload = json.dumps({
        "model": model,
        "messages": [
            {"role": "system", "content": "You produce concise, strictly factual JSON summaries for executive PowerPoint slides. Spoken text must sound like natural human English out loud—never computer paths, filenames, or raw IDs. Never fabricate metrics."},
            {"role": "user", "content": prompt},
        ],
        "format": "json",
        "think": False,
        "stream": False,
        "keep_alive": "10m",
        "options": {"temperature": 0.2, "num_predict": 280},
    }).encode("utf-8")
    try:
        req = urllib.request.Request(
            f"{OLLAMA_BASE}/api/chat",
            data=payload,
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=28) as r:
            raw = json.loads(r.read().decode("utf-8")).get("message", {}).get("content", "")
        data = json.loads(raw)
        title = str(data.get("title") or task or f"{clean_space} Update").strip()[:36]
        spoken = clean_speech_text(str(data.get("spoken") or ""))[:220]
        points = [str(p).strip()[:76] for p in (data.get("points") or []) if str(p).strip()][:3]
        stats = []
        for st in (data.get("stats") or [])[:3]:
            if isinstance(st, dict) and st.get("value") is not None and st.get("label"):
                stats.append({"value": str(st["value"])[:10], "label": str(st["label"])[:12]})
        chart = []
        for i, b in enumerate((data.get("chart") or [])[:4]):
            if isinstance(b, dict) and b.get("label") and isinstance(b.get("value"), (int, float)):
                chart.append({
                    "label": str(b["label"])[:7],
                    "value": int(round(b["value"])),
                    "color": CHART_PALETTE[i % len(CHART_PALETTE)],
                })
        if not points:
            return _fallback_summary(tail, space, task)
        if len(re.findall(r"[A-Za-z]{2,}", spoken)) < 3 or len(spoken) < 12:
            spoken = clean_speech_text(" ".join(points[:2]))
        if len(re.findall(r"[A-Za-z]{2,}", spoken)) < 3:
            spoken = f"Finished the latest update in {clean_space}."
        return {
            "title": title,
            "spoken": spoken,
            "points": points,
            "stats": stats,
            "chart": chart if len(chart) >= 2 else [],
            "chartTitle": str(data.get("chartTitle") or "RESULTS").upper()[:20],
            "model": model,
        }
    except Exception:
        return _fallback_summary(tail, space, task)


def _load_hands() -> dict:
    try:
        if HANDS_FILE.exists():
            d = json.loads(HANDS_FILE.read_text(encoding="utf-8"))
            return d if isinstance(d, dict) else {}
    except Exception:
        pass
    return {}


def _save_hands(hands: dict):
    try:
        tmp = HANDS_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(hands, ensure_ascii=False), encoding="utf-8")
        tmp.replace(HANDS_FILE)
    except Exception:
        pass


def answer_hand(hero_id: str) -> dict:
    hands = _load_hands()
    entry = hands.pop(hero_id, None)
    _save_hands(hands)
    if not entry:
        return {"ok": False, "error": f"No raised hand for {hero_id}"}
    deck = entry.get("deck") or {}
    spoken = clean_speech_text(entry.get("spoken") or "")
    deck["until"] = int((time.time() + 18.0) * 1000)
    try:
        DECK_FILE.write_text(json.dumps(deck, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass
    sp = speak(hero_id, spoken, skip_deck=True, deck_override=deck) if spoken else None
    if sp:
        try:
            deck["until"] = int((time.time() + max(10.0, float(sp.get("dur_sec", 4.0)) + 8.0)) * 1000)
            DECK_FILE.write_text(json.dumps(deck, ensure_ascii=False), encoding="utf-8")
            # Keep updated deck inside last_spoken.json for Replay!
            if LAST_SPOKEN_FILE.exists():
                ls = json.loads(LAST_SPOKEN_FILE.read_text(encoding="utf-8"))
                ls["deck"] = deck
                LAST_SPOKEN_FILE.write_text(json.dumps(ls, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass
    return {"ok": True, "hero": hero_id, "deck": deck, "spoken": spoken, "tts": sp}


def replay_last() -> dict:
    if not LAST_SPOKEN_FILE.exists():
        return {"ok": False, "error": "Nothing spoken yet"}
    try:
        ls = json.loads(LAST_SPOKEN_FILE.read_text(encoding="utf-8"))
    except Exception as e:
        return {"ok": False, "error": str(e)}
    hero_id = ls.get("hero") or "jacob"
    text = ls.get("text") or ""
    dur_sec = float(ls.get("dur_sec") or 3.0)
    deck = ls.get("deck")
    if LAST_AUDIO_FILE.exists() and LAST_AUDIO_FILE.stat().st_size > 1000:
        pid = play_mp3_detached(LAST_AUDIO_FILE)
        set_voice_status(
            "speaking",
            hero_id,
            f"{hero_id.title()} speaking",
            0,
            dur_sec=max(1.5, dur_sec),
            eta_sec=max(1.5, dur_sec),
            pct_from=0,
            pct_to=100,
        )
        now_ms = int(time.time() * 1000)
        try:
            STATE_FILE.write_text(
                json.dumps(
                    {
                        "speaker": hero_id,
                        "text": text,
                        "status": "speaking",
                        "until": int((time.time() + max(2.0, dur_sec) + 0.5) * 1000),
                        "rvc": bool(ls.get("rvc")),
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            if isinstance(deck, dict):
                deck = dict(deck)
                deck["until"] = int((time.time() + max(10.0, dur_sec + 7.0)) * 1000)
                DECK_FILE.write_text(json.dumps(deck, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass
        return {"ok": True, "replayed": True, "cached": True, "hero": hero_id, "text": text, "pid": pid, "ts": now_ms}
    # Fallback: regenerate cleanly if cached audio missing
    return speak(hero_id, text, skip_deck=isinstance(deck, dict), deck_override=deck)


def summarize_terminal_task(hero_id: str, addr: str, space: str = "", task: str = "", speak_aloud: bool = True, dry_run: bool = False, queue_only: bool = False):
    t_sum0 = time.time()
    if not dry_run:
        sum_eta = float(_load_voice_timings().get("summarize", 4.2))
        to_pct = 92 if (queue_only or not speak_aloud) else 56
        set_voice_status(
            "summarizing",
            hero_id,
            f"{hero_id.title()} · Preparing briefing",
            4,
            eta_sec=sum_eta,
            pct_from=4,
            pct_to=to_pct,
        )
    tail = read_terminal_tail(addr)
    summary = build_task_summary(tail, space or "workspace", task or "Task update")
    if not dry_run:
        _record_voice_timing("summarize", time.time() - t_sum0)
    # Display deck immediately on the boardroom TV for comfortable reading (~16s min, extended by audio length)
    est_ms = int((time.time() + 18.0) * 1000)
    deck = {
        "speaker": hero_id,
        "space": space or "workspace",
        "kicker": "RESULTS SUMMARY",
        "title": summary["title"],
        "points": summary["points"],
        "stats": summary["stats"],
        "chart": summary["chart"],
        "chartTitle": summary.get("chartTitle", "RESULTS"),
        "footer": f"Completed · {space or 'workspace'}",
        "until": est_ms,
    }
    if queue_only and not dry_run:
        # Polite notification mode: quietly prepare summary with semantic kind ("done" | "ask" | "reply")!
        hands = _load_hands()
        hands[hero_id] = {
            "hero": hero_id,
            "kind": "done",
            "addr": addr,
            "space": space or "workspace",
            "task": task or summary["title"],
            "spoken": summary["spoken"],
            "deck": deck,
            "ts": int(time.time() * 1000),
        }
        _save_hands(hands)
        set_voice_status("idle", "", "", 0)
        return {"ok": True, "queued": True, "hero": hero_id, "addr": addr, "deck": deck, "spoken": summary["spoken"]}
    if not dry_run:
        try:
            DECK_FILE.write_text(json.dumps(deck, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass
    sp = None
    if speak_aloud and not dry_run:
        sp = speak(hero_id, summary["spoken"], skip_deck=True, deck_override=deck, progress_range=(56, 95))
        # Keep the rich results slide visible for ~8s after the spoken explanation finishes!
        try:
            deck["until"] = int((time.time() + max(10.0, float(sp.get("dur_sec", 4.0)) + 8.0)) * 1000)
            DECK_FILE.write_text(json.dumps(deck, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass
    if not dry_run and not speak_aloud:
        set_voice_status("idle", "", "", 0)
    return {"ok": True, "hero": hero_id, "addr": addr, "deck": deck, "spoken": summary["spoken"], "tts": sp, "dry_run": dry_run}


def get_repo_git_stats(cwd: str, cache: dict) -> dict:
    if not cwd or not Path(cwd).exists():
        return {}
    now = time.time()
    prev = cache.get(cwd)
    if prev and (now - prev.get("_ts", 0)) < 25:
        return prev
    stats = {"_ts": now, "branch": "", "changed": 0, "commitsToday": 0, "lastCommit": "", "insertions": 0, "deletions": 0}
    try:
        br = subprocess.run(["git", "-C", cwd, "rev-parse", "--abbrev-ref", "HEAD"], capture_output=True, text=True, timeout=3)
        if br.returncode == 0:
            stats["branch"] = br.stdout.strip()[:22]
        st = subprocess.run(["git", "-C", cwd, "status", "--porcelain"], capture_output=True, text=True, timeout=3)
        if st.returncode == 0:
            stats["changed"] = len([ln for ln in st.stdout.splitlines() if ln.strip()])
        lg = subprocess.run(["git", "-C", cwd, "log", "-3", "--format=%h %s"], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=3)
        if lg.returncode == 0:
            lines_g = [ln.strip()[:62] for ln in lg.stdout.splitlines() if ln.strip()]
            stats["lastCommit"] = lines_g[0] if lines_g else ""
            stats["recentCommits"] = lines_g
        ct = subprocess.run(["git", "-C", cwd, "rev-list", "--count", "--since=midnight", "HEAD"], capture_output=True, text=True, timeout=3)
        if ct.returncode == 0 and ct.stdout.strip().isdigit():
            stats["commitsToday"] = int(ct.stdout.strip())
        ds = subprocess.run(["git", "-C", cwd, "diff", "--shortstat"], capture_output=True, text=True, timeout=3)
        if ds.returncode == 0 and ds.stdout.strip():
            m_ins = re.search(r"(\d+)\s+insertion", ds.stdout)
            m_del = re.search(r"(\d+)\s+deletion", ds.stdout)
            if m_ins:
                stats["insertions"] = int(m_ins.group(1))
            if m_del:
                stats["deletions"] = int(m_del.group(1))
    except Exception:
        pass
    cache[cwd] = stats
    return stats


NOISE_PARENS_RE = re.compile(r"\s*\((?:@[^)]*|[^)]*(?:graph_?api|live_?scrape|live_?verified|dawah\s*danmark|source:)[^)]*)\)", re.I)


def clean_slide_line(s: str, max_len: int = 58) -> str:
    """Make slide bullets razor-clean, minimal, non-redundant (no @handles, no scraper/API tags)."""
    t = re.sub(r"[`*]+", "", (s or "")).strip()
    t = NOISE_PARENS_RE.sub("", t)
    t = re.sub(r"\s*@\w[\w.\-]*", "", t)
    t = re.sub(r"\s+\(\s*\)", "", t)
    t = re.sub(r"\s{2,}", " ", t).strip(" ,;-·")
    # Clean colon spacing for metric bullets: "Instagram: 3,646" -> "Instagram — 3,646"
    t = re.sub(r"^([A-Za-z][A-Za-z ]{1,16}):\s+([\d,]+)", r"\1 — \2", t)
    if len(t) > max_len:
        cut = t[: max_len - 1].rsplit(" ", 1)[0]
        t = cut.rstrip(" ,;-") if cut else t[:max_len]
    return t


def detect_workspace_progress(cwd: str, raw_screen: str, tail: str) -> dict | None:
    """Detect live filesystem-backed progress bars for active batch/render workflows."""
    if not cwd:
        return None
    base = Path(cwd)
    if not base.exists():
        return None

    # 1. Generic explicit agent progress contract (<cwd>/.zsquad_progress.json)
    prog_file = base / ".zsquad_progress.json"
    try:
        if prog_file.exists() and (time.time() - prog_file.stat().st_mtime) < 7200:
            data = json.loads(prog_file.read_text(encoding="utf-8"))
            raw_rows = data.get("rows") or data.get("progressRows") or []
            rows = []
            for r in raw_rows[:4]:
                if isinstance(r, dict) and r.get("label") and int(r.get("total") or 0) > 0:
                    done_v = max(0, min(int(r.get("done") or 0), int(r["total"])))
                    tot_v = int(r["total"])
                    pct_v = float(r.get("pct")) if r.get("pct") is not None else round(100.0 * done_v / tot_v, 1)
                    rows.append({"label": str(r["label"])[:14], "done": done_v, "total": tot_v, "pct": pct_v})
            if rows:
                return {
                    "headline": str(data.get("headline") or "Live Progress")[:38],
                    "subtitle": str(data.get("subtitle") or "")[:54],
                    "points": [],
                    "progressRows": rows,
                    "stats": list(data.get("stats") or [])[:2],
                    "chart": [],
                    "chartTitle": "",
                }
    except Exception:
        pass

    # 2. Live DawahEdit 40-reel Malik voiceover + MP4 batch progress
    malik_dir = base / "scratch" / "vo_reels_40_tts_malik"
    mp4_dir = base / "02_FINISHED_VIDEOS" / "DAWAH_DANMARK_VOICEOVER_REELS_2026_MALIK"
    screen_blob = f"{raw_screen or ''}\n{tail or ''}"
    markers = (
        "synth_voiceover_reels_40_malik",
        "produce_40_voiceover_reels_2026",
        "DAWAH_DANMARK_VOICEOVER_REELS_2026_MALIK",
        "vo_reels_40_tts_malik",
    )
    if (base.name.lower() == "dawahedit" or malik_dir.exists()) and any(m in screen_blob for m in markers):
        total_reels = 40
        vo_done = 0
        manifest_path = malik_dir / "manifest.json"
        if manifest_path.exists():
            try:
                m_data = json.loads(manifest_path.read_text(encoding="utf-8"))
                if isinstance(m_data, (dict, list)):
                    vo_done = len(m_data)
            except Exception:
                vo_done = 0
        if vo_done == 0 and malik_dir.exists():
            try:
                prefixes = {p.name.split("_", 1)[0] for p in malik_dir.glob("v*_b*.wav")}
                vo_done = len(prefixes)
            except Exception:
                vo_done = 0
        vo_done = max(0, min(vo_done, total_reels))

        mp4_done = 0
        if mp4_dir.exists():
            try:
                mp4_done = len(list(mp4_dir.glob("*.mp4")))
            except Exception:
                mp4_done = 0
        mp4_done = max(0, min(mp4_done, total_reels))

        overall_pct = round(100.0 * (vo_done + mp4_done) / 80.0, 1)
        if vo_done >= total_reels and mp4_done >= total_reels:
            eta = "Done"
        else:
            rem_min = ((total_reels - vo_done) * 58 + (total_reels - mp4_done) * 14) / 60.0
            eta = f"~{max(1, int(round(rem_min)))}m"

        return {
            "headline": "Malik 40 Reels",
            "subtitle": "Pure Røst-v3 · 1.08x · Workspace",
            "points": [],
            "progressRows": [
                {"label": "Voiceovers", "done": vo_done, "total": total_reels, "pct": round(100.0 * vo_done / total_reels, 1)},
                {"label": "MP4 Renders", "done": mp4_done, "total": total_reels, "pct": round(100.0 * mp4_done / total_reels, 1)},
            ],
            "stats": [
                {"value": f"{overall_pct:.0f}%", "label": "Overall"},
                {"value": eta, "label": "ETA" if eta != "Done" else "Status"},
            ],
            "chart": [],
            "chartTitle": "",
        }

    return None


def extract_live_points_fast(tail: str, space: str, task: str, git_info: dict) -> dict:
    """Instant (<40ms, 0 GPU) real meeting-grade slide extractor from live CLI terminal output + git."""
    raw_txt = tail or ""
    # Drop the trailing user prompt block (> ...) when an agent is mid-turn so slides show AGENT work, not user chat!
    sections = re.split(r"\n>\s+", "\n" + raw_txt)
    if len(sections) > 1:
        # Pick the latest section that has real assistant output markers (skip raw user prompts!)
        picked = None
        for sec in reversed(sections):
            if any(tok in sec for tok in ("●", "▸", "│", "Done", "Fixed", "Updated", "Verified", "Found the bug", "I confirmed")):
                picked = sec
                break
        scan_txt = picked if picked is not None else ""
    else:
        scan_txt = raw_txt

    # 1. Detect real Markdown / box-drawing metric tables (e.g. "Agenz │ 4,439 / 4,448")
    progress_rows = []
    seen_prog = set()
    for m in re.finditer(r"([A-Za-z][A-Za-z0-9 &_-]{1,18})\s*[│|]\s*([\d,]+)\s*/\s*([\d,]+)", scan_txt):
        lbl = m.group(1).strip()
        num = int(m.group(2).replace(",", ""))
        den = int(m.group(3).replace(",", ""))
        key_l = lbl.lower()
        if den > 0 and key_l not in seen_prog and key_l not in ("total", "page", "step", "line", "progress"):
            seen_prog.add(key_l)
            pct = round(100.0 * num / den, 1)
            # Clean readable label (avoid truncating "MarocImmo" -> "MAROCI"!)
            short_lbl = lbl.replace(" Immo", "").strip()[:12]
            progress_rows.append({"label": short_lbl, "done": num, "total": den, "pct": pct})

    # Generic fallback: natural terminal progress lines like "20 / 40 reels" or "8 / 12 tests"
    if not progress_rows:
        for m in re.finditer(
            r"\b(\d+)\s*/\s*(\d+)\s+(?:[A-Za-z0-9.\-]+\s+){0,3}(voiceovers?|reels?|videos?|clips?|files?|tests?|pages?|articles?|items?|tasks?|renders?)\b",
            scan_txt,
            re.I,
        ):
            num = int(m.group(1))
            den = int(m.group(2))
            unit_lbl = m.group(3).capitalize()[:12]
            key_l = unit_lbl.lower()
            if 3 <= den <= 100000 and 0 <= num <= den and key_l not in seen_prog:
                seen_prog.add(key_l)
                progress_rows.append({"label": unit_lbl, "done": num, "total": den, "pct": round(100.0 * num / den, 1)})

    # 2. Clean prose / bullet lines (skip TUI noise, box chrome, code, user echoes)
    clean_lines = []
    for ln in scan_txt.splitlines():
        s = ln.strip()
        if "│" in s or s.startswith(("▸ Thought", "● ", "○ ", "… ", "> ", "PS ")):
            continue
        s = re.sub(r"^[•*\-\d.)>\s]+", "", s).strip()
        if len(s) < 20 or len(s) > 160:
            continue
        if s.startswith(("http://", "https://", "File:", "Path:", "Command exited", "Log:", "Saved ", "Duration:", "At line:", "+ ~", "CategoryInfo", "Note:", "(Quick reminder", "(~/", "~/", "C:\\", "C:/", "? for shortcuts", "(new tab ")):
            continue
        if re.search(r"(\.gemini\\|\.gemini/|brain/|antigravity-cli)", s):
            continue
        if re.search(r"(^\s*\{|\}\s*$|\"ok\"\s*:|Traceback|\[INFO\]|\[DEBUG\])", s):
            continue
        if re.match(r"^(import |from |const |let |def |esc to cancel)", s):
            continue
        if re.search(r"ctrl\+o to expand", s, re.I):
            continue
        s = clean_slide_line(s, 58)
        if len(s) >= 14 and s not in clean_lines:
            clean_lines.append(s)

    # ZERO REPETITION RULE:
    # - If we have structured progress rows, present them cleanly as horizontal bars
    #   with ONLY aggregate totals on the right (do NOT repeat rows in bullets, KPIs, AND a chart!)
    if len(progress_rows) >= 1:
        tot_done = sum(r["done"] for r in progress_rows)
        tot_all = sum(r["total"] for r in progress_rows)
        overall_pct = round(100.0 * tot_done / max(1, tot_all), 1)
        stats = [
            {"value": f"{overall_pct:.0f}%", "label": "Overall" if len(progress_rows) == 1 else f"All {len(progress_rows)}"},
            {"value": f"{tot_done:,}/{tot_all:,}", "label": "Progress"},
        ]
        if git_info.get("changed", 0) > 0:
            stats.append({"value": str(git_info["changed"]), "label": "Modified"})
        headline = (task or "").strip() or "Progress"
        subtitle = clean_slide_line(re.sub(r"^[0-9a-f]{6,9}\s+", "", git_info.get("lastCommit") or ""), 52)
        return {
            "headline": headline[:38],
            "subtitle": subtitle[:54],
            "points": [],
            "progressRows": progress_rows[:4],
            "stats": stats[:2],
            "chart": [],
            "chartTitle": "",
        }

    # Otherwise: clean non-redundant bullets + ONLY non-duplicate headline stats/chart!
    points = []
    for s in clean_lines[-8:]:
        if len(points) >= 3:
            break
        if s not in points:
            points.append(s)

    if len(points) < 2 and git_info.get("recentCommits"):
        for cm in git_info["recentCommits"]:
            if len(points) >= 3:
                break
            c_pt = clean_slide_line(re.sub(r"^[0-9a-f]{6,9}\s+", "", cm), 54)
            if c_pt and c_pt not in points:
                points.append(c_pt)
    if not points and git_info.get("lastCommit"):
        points.append(clean_slide_line(re.sub(r"^[0-9a-f]{6,9}\s+", "", git_info["lastCommit"]), 54))
    if not points:
        points = [f"Working on {task or space}"]

    # Deduplicate numeric breakdown: ONLY put numbers in chart if they're NOT already listed inside bullets!
    stats = []
    chart = []
    chart_title = ""
    seen_lbl = set()
    BAD_LABELS = {"line", "char", "step", "port", "pid", "turn", "exit", "comman", "command", "commands", "tools", "tool", "actions", "failed", "http", "note", "error", "now", "update", "status", "task"}
    metric_pairs = []
    for lbl, val in re.findall(r"\b([A-Za-z][A-Za-z ]{2,12}):\s*([\d,]{1,8})\b", scan_txt):
        low = lbl.strip().lower()
        num_s = val.replace(",", "")
        if low in BAD_LABELS or any(b in low for b in ("comman", "token", "line", "port")) or not num_s.isdigit():
            continue
        n = int(num_s)
        if n > 0 and low not in seen_lbl:
            seen_lbl.add(low)
            metric_pairs.append((lbl.strip().split()[0][:10], n, val))

    # If 2+ metric pairs exist AND appear inside bullets, move them exclusively to the chart (keep bullets qualitative!)
    if len(metric_pairs) >= 2:
        chart = [{"label": lbl, "value": n} for lbl, n, _ in metric_pairs[:4]]
        chart_title = "BREAKDOWN"
        tot = sum(n for _, n, _ in metric_pairs)
        stats = [{"value": f"{tot:,}", "label": "Total"}]
        # Strip duplicate pure-metric lines from bullets so nothing is said twice!
        metric_names = {lbl.lower() for lbl, _, _ in metric_pairs}
        points = [p for p in points if not (any(mn in p.lower() for mn in metric_names) and re.search(r"\d", p))][:3]
    elif git_info.get("changed", 0) > 0 or git_info.get("commitsToday", 0) > 0:
        if git_info.get("changed", 0) > 0:
            stats.append({"value": str(git_info["changed"]), "label": "Modified"})
        if git_info.get("commitsToday", 0) > 0:
            stats.append({"value": str(git_info["commitsToday"]), "label": "Commits"})
        # Never show a silly 1-bar or Mod/Cmt chart unless meaningful!

    headline = (task or "").strip()
    if not headline or headline.lower() in ("1", "2", "3", "task update"):
        if chart and any(c["label"].lower() in ("instagram", "tiktok", "facebook", "youtube") for c in chart):
            headline = "Social Channels"
        elif git_info.get("lastCommit"):
            headline = clean_slide_line(re.sub(r"^[0-9a-f]{6,9}\s+(?:fix|feat|chore|refactor)(?:\([^)]+\))?:\s*", "", git_info["lastCommit"]), 34).capitalize()
        else:
            headline = "Status Update"
    points = [p for p in points if p.lower() != headline.lower()][:3]
    subtitle = ""
    if git_info.get("lastCommit"):
        raw_sub = re.sub(r"^[0-9a-f]{6,9}\s+", "", git_info["lastCommit"])
        if raw_sub.lower() != headline.lower():
            subtitle = clean_slide_line(raw_sub, 52)
    if not subtitle and git_info.get("branch"):
        subtitle = git_info["branch"]

    return {
        "headline": headline[:38],
        "subtitle": subtitle[:54],
        "points": points[:3],
        "progressRows": [],
        "stats": stats[:2],
        "chart": chart if len(chart) >= 2 else [],
        "chartTitle": chart_title,
    }


def sync_live_briefings() -> dict:
    """Fast automatic collector: reads all live coding-agent terminals + git stats -> live_briefings.json."""
    import hashlib
    if not HC_EXE.exists():
        return {"ok": False, "error": "hc.exe missing"}
    try:
        r = subprocess.run([str(HC_EXE), "ls", "--json"], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=5)
        data = json.loads(r.stdout or "{}")
    except Exception as e:
        return {"ok": False, "error": str(e)}

    prev_all = {}
    try:
        if LIVE_BRIEFINGS_FILE.exists():
            prev_all = json.loads(LIVE_BRIEFINGS_FILE.read_text(encoding="utf-8"))
    except Exception:
        prev_all = {}
    git_cache = prev_all.get("_git_cache", {}) if isinstance(prev_all, dict) else {}
    prev_terms = prev_all.get("terminals", {}) if isinstance(prev_all, dict) else {}

    out_terms = {}
    now_ms = int(time.time() * 1000)
    for t in (data.get("terminals") or []):
        agent = (t.get("agent") or "").lower()
        status = (t.get("status") or "").lower()
        # Only real coding agents (skip idle PowerShell tabs!)
        if agent in ("powershell.exe", "pwsh.exe", "cmd.exe", "bash.exe", ""):
            continue
        if status not in ("working", "blocked", "done"):
            continue
        addr = t.get("address") or ""
        cwd = t.get("cwd") or ""
        where = t.get("where") or ""
        parts = [p.strip() for p in where.split("/")]
        space = parts[0] if parts else Path(cwd).name
        task = parts[1] if len(parts) > 1 else ""

        raw_screen = subprocess.run([str(HC_EXE), "read", addr], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=8).stdout or ""
        tail = scrub_terminal_text(raw_screen)
        # Extract latest real user prompt (> ...) from clean ANSI-stripped screen (ignore divider lines & empty > box!)
        prompt_text = ""
        raw_lines = [ANSI_RE.sub("", ln).rstrip() for ln in raw_screen.splitlines()]
        for idx_l in range(len(raw_lines) - 1, -1, -1):
            ln_s = raw_lines[idx_l].strip()
            if not re.match(r"^>\s+\S", ln_s):
                continue
            cand_parts = [re.sub(r"^>\s+", "", ln_s)]
            for j in range(idx_l + 1, min(len(raw_lines), idx_l + 8)):
                nxt = raw_lines[j].strip()
                if not nxt or re.fullmatch(r"[─━═\-_ ]+", nxt) or nxt.startswith(("●", "○", "▸", "⣷", "⣟", "⣯", "⣾", "esc to cancel", "auto ·")):
                    break
                cand_parts.append(nxt)
            cand = re.sub(r"\s+", " ", " ".join(cand_parts)).strip()
            if len(cand) >= 12 and not re.fullmatch(r"[─━═\-_ ]+", cand) and not re.fullmatch(r"\[Pasted text #\d+[^\]]*\]", cand):
                prompt_text = scrub_terminal_text(cand).replace("\n", " ")[:320]
                break
        if len(tail) > 3600:
            blocks = re.split(r"▸ Thought[^\n]*", tail)
            tail = blocks[-1].strip() if len(blocks) > 1 and len(blocks[-1].strip()) > 60 else tail[-3600:]
        h = hashlib.sha1((tail + "||" + prompt_text).encode("utf-8", errors="replace")).hexdigest()[:12]
        git_info = get_repo_git_stats(cwd, git_cache)
        ws_prog = detect_workspace_progress(cwd, raw_screen, tail)
        prev_t = prev_terms.get(addr) or {}
        if not ws_prog and prev_t.get("hash") == h and prev_t.get("status") == status and prev_t.get("gitUpdated", 0) > now_ms - 25000 and prev_t.get("_v") == 6:
            out_terms[addr] = prev_t
            continue

        extracted = ws_prog if ws_prog is not None else extract_live_points_fast(tail, space, task, git_info)
        p_hash = hashlib.sha1(prompt_text.encode("utf-8", errors="replace")).hexdigest()[:10] if prompt_text else ""
        prev_ph = prev_t.get("promptHash") or ""
        prompt_ts = prev_t.get("promptTs", 0) if p_hash == prev_ph else now_ms
        # Keep the prompt cleanly as natural complete text (never chop mid-clause!)
        clean_prompt = clean_slide_line(prompt_text, 165) if prompt_text else ""
        p_points = [clean_prompt] if clean_prompt else []
        out_terms[addr] = {
            "_v": 6,
            "addr": addr,
            "space": space,
            "task": task,
            "status": status,
            "turn": int(t.get("turn") or 0),
            "cwd": cwd,
            "hash": h,
            "updatedAt": now_ms,
            "gitUpdated": now_ms,
            "branch": git_info.get("branch", ""),
            "changedFiles": int(git_info.get("changed", 0)),
            "commitsToday": int(git_info.get("commitsToday", 0)),
            "lastCommit": git_info.get("lastCommit", ""),
            "insertions": int(git_info.get("insertions", 0)),
            "deletions": int(git_info.get("deletions", 0)),
            "promptText": prompt_text,
            "promptHash": p_hash,
            "promptTs": prompt_ts,
            "promptPoints": p_points[:4],
            **extracted,
        }

    payload = {
        "updatedAt": now_ms,
        "terminals": out_terms,
        "_git_cache": {k: v for k, v in git_cache.items() if isinstance(v, dict)},
    }
    try:
        tmp = LIVE_BRIEFINGS_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        tmp.replace(LIVE_BRIEFINGS_FILE)
    except Exception as e:
        return {"ok": False, "error": str(e)}
    return {"ok": True, "count": len(out_terms), "terminals": list(out_terms.keys())}


def main():
    if len(sys.argv) < 2:
        emit({"ok": False, "error": "usage: voice_engine.py <speak|chat|listen|talk|stop> ..."})
        return

    cmd = sys.argv[1].lower()
    if cmd == "stop":
        stop_all()
        emit({"ok": True, "stopped": True})
        return

    if cmd == "finish":
        # Gracefully stop recording so the in-flight listen command immediately transcribes & sends!
        try:
            STOP_FLAG.write_text("1")
        except Exception:
            pass
        emit({"ok": True, "finished": True})
        return

    if cmd == "sync-live":
        emit(sync_live_briefings())
        return

    if cmd == "replay":
        emit(replay_last())
        return

    if cmd == "answer-hand":
        if len(sys.argv) < 3:
            emit({"ok": False, "error": "usage: voice_engine.py answer-hand <hero_id>"})
            return
        emit(answer_hand(sys.argv[2].lower()))
        return

    if cmd == "summarize":
        if len(sys.argv) < 4:
            emit({"ok": False, "error": "usage: voice_engine.py summarize <hero> <addr> [space] [task] [--dry-run] [--no-speak] [--queue]"})
            return
        dry_run = "--dry-run" in sys.argv
        queue_only = "--queue" in sys.argv
        speak_aloud = "--no-speak" not in sys.argv and not queue_only
        pos = [a for a in sys.argv[2:] if a not in ("--dry-run", "--no-speak", "--queue")]
        hero = pos[0].lower()
        addr = pos[1]
        space = pos[2] if len(pos) >= 3 else ""
        task = pos[3] if len(pos) >= 4 else ""
        try:
            emit(summarize_terminal_task(hero, addr, space, task, speak_aloud=speak_aloud, dry_run=dry_run, queue_only=queue_only))
        except Exception as e:
            emit({"ok": False, "error": str(e)})
        return

    if cmd == "speak":
        if len(sys.argv) < 4:
            emit({"ok": False, "error": "missing hero/text"})
            return
        hero = sys.argv[2].lower()
        text = " ".join(sys.argv[3:])
        try:
            emit(speak(hero, text))
        except Exception as e:
            emit({"ok": False, "error": str(e)})
        return

    if cmd == "chat":
        if len(sys.argv) < 4:
            emit({"ok": False, "error": "missing hero/text"})
            return
        dry_run = "--dry-run" in sys.argv
        args = [a for a in sys.argv[3:] if a != "--dry-run"]
        fallback_hero = sys.argv[2].lower()
        user_text = " ".join(args).strip()
        hero, routed = route_hero_from_text(user_text, fallback_hero)
        intent = classify_intent(user_text)
        task_info = None
        if intent == "task":
            # Never dispatch as "jacob" — delegate to a real specialist role!
            dispatch_role = hero if hero in SPECIALIST_ROLES else "gohan"
            hero = dispatch_role
            task_info = dispatch_task(dispatch_role, user_text, dry_run=dry_run)
        try:
            t_chat0 = time.time()
            if not dry_run:
                set_voice_status(
                    "thinking",
                    hero,
                    f"{hero.title()} · Composing reply",
                    4,
                    eta_sec=float(_load_voice_timings().get("chat", 2.6)),
                    pct_from=4,
                    pct_to=54,
                )
            reply, model = ask_ollama(hero, user_text, task_context=task_info)
            if not dry_run:
                _record_voice_timing("chat", time.time() - t_chat0)
            sp = speak(hero, reply, progress_range=(54, 95)) if not dry_run else {"ok": True, "rvc": hero in RVC_HEROES, "dur_sec": 3.0}
            emit({
                "ok": True, "mode": intent, "hero": hero, "routed": routed, "heard": user_text,
                "dispatched": bool(task_info and task_info.get("dispatched")),
                "task": task_info,
                "reply": reply, "model": model, "tts_ok": sp.get("ok", False),
                "rvc": sp.get("rvc", False), "dur_sec": sp.get("dur_sec", 3.5),
            })
        except Exception as e:
            if not dry_run:
                set_voice_status("idle", "", "", 0)
            emit({"ok": False, "error": str(e)})
        return

    if cmd == "listen":
        secs = int(sys.argv[2]) if len(sys.argv) >= 3 else 6
        kill_pid_file(PID_FILE)
        wav = record_mic(secs)
        if not wav:
            emit({"ok": False, "error": "No mic audio captured"})
            return
        try:
            heard = transcribe(wav)
            emit({"ok": True, "heard": heard})
        except Exception as e:
            emit({"ok": False, "error": str(e)})
        return

    if cmd == "talk":
        fallback_hero = sys.argv[2].lower() if len(sys.argv) >= 3 else "jacob"
        secs = int(sys.argv[3]) if len(sys.argv) >= 4 else 6
        # Stop any currently playing voice so mic hears Jacob cleanly!
        kill_pid_file(PID_FILE)
        wav = record_mic(secs)
        if not wav:
            emit({"ok": False, "error": "No mic audio captured"})
            return
        try:
            heard = transcribe(wav)
            if not heard:
                emit({"ok": True, "heard": "", "reply": ""})
                return
            hero, routed = route_hero_from_text(heard, fallback_hero)
            t_chat0 = time.time()
            set_voice_status(
                "thinking",
                hero,
                f"{hero.title()} · Composing reply",
                4,
                eta_sec=float(_load_voice_timings().get("chat", 2.6)),
                pct_from=4,
                pct_to=54,
            )
            reply, model = ask_ollama(hero, heard)
            _record_voice_timing("chat", time.time() - t_chat0)
            sp = speak(hero, reply, progress_range=(54, 95))
            emit({
                "ok": True, "hero": hero, "routed": routed, "heard": heard,
                "reply": reply, "model": model, "tts_ok": sp.get("ok", False), "rvc": sp.get("rvc", False),
            })
        except Exception as e:
            set_voice_status("idle", "", "", 0)
            emit({"ok": False, "error": str(e)})
        return

    emit({"ok": False, "error": f"unknown command: {cmd}"})


if __name__ == "__main__":
    main()
