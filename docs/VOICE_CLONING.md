# Exact Live Voice Stack: Kokoro v1.0 ONNX → RVC v2 (HuBERT + RMVPE + FAISS)

This HQ does **not** use basic robotic TTS by default. The live voice pipeline is a persistent, zero-reload local studio server (`mods/anime-hq/rvc_server.py` on `127.0.0.1:18499`):

1. **Base TTS — Kokoro v1.0 ONNX** (CPU, 0 VRAM, zero cloud latency, zero timeouts) with exact anime/name IPA lexicon overrides (`ANIME_IPA_LEXICON`).
2. **Voice Conversion — RVC v2** (`infer_rvc_python` + **HuBERT** + **RMVPE** on CUDA) with per-character `.pth` weights + **FAISS `.index`** retrieval preloaded ONCE into memory.
3. **Zero-Shot Cloning (optional) — Chatterbox TTS** (`mods/anime-hq/chatterbox_server.py` on `127.0.0.1:18500`) to clone any voice from a single 15–60s dry WAV clip in `clone_refs/`.
4. **STT & Local Brain** — **`faster-whisper`** (CPU int8, multilingual) + **Ollama** (auto-uses whichever model is warm in `/api/ps`).

---

## 1. Install Exact Kokoro v1.0 ONNX Models (CPU, ~337 MB)

Target folder: `%USERPROFILE%\.zsquad-kokoro\`
- `kokoro-v1.0.onnx` (`~310 MB`)
- `voices-v1.0.bin` (`~27 MB`)

Download directly from the official `kokoro-onnx` releases:
```powershell
$k = "$env:USERPROFILE\.zsquad-kokoro"
New-Item -ItemType Directory -Force -Path $k | Out-Null
curl.exe -L -o "$k\kokoro-v1.0.onnx" "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx"
curl.exe -L -o "$k\voices-v1.0.bin"  "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin"
```

---

## 2. Install Exact RVC v2 Server (`%USERPROFILE%\.zsquad-rvc-venv`)

```powershell
# Isolated venv with CUDA PyTorch + infer_rvc_python + kokoro-onnx + FAISS + FFmpeg
winget install Gyan.FFmpeg
python -m venv "$env:USERPROFILE\.zsquad-rvc-venv"
& "$env:USERPROFILE\.zsquad-rvc-venv\Scripts\python.exe" -m pip install --upgrade pip
& "$env:USERPROFILE\.zsquad-rvc-venv\Scripts\python.exe" -m pip install `
  torch torchaudio --index-url https://download.pytorch.org/whl/cu128
& "$env:USERPROFILE\.zsquad-rvc-venv\Scripts\python.exe" -m pip install `
  infer-rvc-python kokoro-onnx faiss-cpu soundfile numpy scipy faster-whisper edge-tts
```

*(Note: `edge-tts` is installed strictly as a last-resort fallback if the CUDA server is offline — normal speech always runs through **Kokoro v1.0 → RVC v2**.)*

Place **`rmvpe.pt`** (`~173 MB`) in:
```text
%USERPROFILE%\.config\herdr-app\mods\anime-hq\rvc_models\rmvpe.pt
```

Place each character's trained **RVC v2 `.pth` + `.index`** in:
```text
%USERPROFILE%\.config\herdr-app\mods\anime-hq\rvc_models\<id>\<id>.pth
%USERPROFILE%\.config\herdr-app\mods\anime-hq\rvc_models\<id>\<id>.index
```

Exact base Kokoro + RVC tuning used in `rvc_server.py`:

> **Note:** Jacob's private `jacob.pth` and `sheikh.pth` weights are **not** distributed in this repo. On a fresh install, **`rvc_server.py` automatically outputs the full studio `Kokoro v1.0 ONNX` voice** (`am_michael` for Commander, `am_onyx` deep baritone for Mentor, etc.) until you drop your own cloned or public `.pth`/`.index` files into `rvc_models/<id>/` — zero crashes and zero downgrade to robotic `edge-tts`.

| Character | Kokoro Voice | Speed | Locale | `index_inf` | `protect` | Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **`jacob`** *(Commander)* | `am_michael` *(prompted)* | `1.06` | `en-us` | `0.55` | `0.45` | **Clone your own voice** (or pick a ready-made Kokoro / public RVC v2 character voice) |
| **`sheikh`** *(Mentor)* | `am_onyx` *(installable)* | `0.95` | `en-us` | `0.65` | `0.33` | Public deep studio baritone ready out of the box (no private `sheikh.pth` bundled) |
| **`goku`** | `am_eric` | `1.08` | `en-us` | `0.65` | `0.42` |
| **`vegeta`** | `bm_george` | `1.08` | `en-gb` | `0.65` | `0.33` |
| **`gohan`** | `am_eric` | `1.04` | `en-us` | `0.65` | `0.33` |
| **`lelouch`** | `bm_daniel` | `1.05` | `en-gb` | `0.60` | `0.33` |
| **`madara`** | `am_adam` | `0.92` | `en-us` | `0.60` | `0.33` |
| **`itachi`** | `am_adam` | `0.96` | `en-us` | `0.65` | `0.33` |
| **`piccolo`** | `am_onyx` | `0.96` | `en-us` | `0.65` | `0.33` |

---

## 3. Clone Your Own Voice (Just Like Commander Jacob)

1. Record **15–60s** of clean, dry speech (quiet room, no music/reverb, steady pace), mono WAV:
   ```powershell
   ffmpeg -i my_voice.m4a -ac 1 -ar 24000 -sample_fmt s16 "$env:USERPROFILE\.config\herdr-app\mods\anime-hq\clone_refs\commander.wav"
   ```
2. **Option A — Instant Zero-Shot Clone (Chatterbox TTS):**
   ```powershell
   python -m venv "$env:USERPROFILE\.zsquad-chatterbox-venv"
   & "$env:USERPROFILE\.zsquad-chatterbox-venv\Scripts\python.exe" -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128
   & "$env:USERPROFILE\.zsquad-chatterbox-venv\Scripts\python.exe" -m pip install chatterbox-tts
   ```
   Wire `commander.wav` into `mods/anime-hq/chatterbox_server.py` (`127.0.0.1:18500`).
3. **Option B — Studio RVC v2 (Fastest & Best Quality, Used Live for `jacob`):**
   Train a 150–300 epoch RVC v2 model on 2–10 min of clean recordings (`rmvpe` pitch extraction, `40k` sample rate) using [Applio](https://github.com/IAHispano/Applio), export `<id>.pth` + `<id>.index`, drop them into `rvc_models\<id>\`, and map them in `MODEL_CFG` inside `rvc_server.py`.

---

## 4. Test Live

```powershell
# Start persistent Kokoro + RVC CUDA server
& "$env:USERPROFILE\.zsquad-rvc-venv\Scripts\python.exe" "$env:USERPROFILE\.config\herdr-app\mods\anime-hq\rvc_server.py"

# Speak with full Kokoro -> RVC pipeline
python "$env:USERPROFILE\.config\herdr-app\mods\anime-hq\voice_engine.py" speak piccolo "Systems online, Commander."
```

*(Also install [Ollama](https://ollama.com/download) + `ollama pull gemma4:12b` or `qwen3:8b` for live voice summaries and chat.)*
