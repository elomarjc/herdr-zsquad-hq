# Exact Voice Cloning Recipe (Same Method Used for Commander & Mentor)

This HQ runs **Kokoro v1.0 ONNX (CPU, 0 VRAM) → RVC v2 (`HuBERT` + `RMVPE` + `FAISS`, CUDA)** preloaded once in memory (`mods/anime-hq/rvc_server.py` on `127.0.0.1:18499`). That exact two-stage pipeline is why the voices sound natural, fast, and clean — not robotic cloud TTS.

## 1. Install the Exact Runtime

```powershell
# Kokoro v1.0 ONNX base TTS (~337 MB)
$k = "$env:USERPROFILE\.zsquad-kokoro"
New-Item -ItemType Directory -Force -Path $k | Out-Null
curl.exe -L -o "$k\kokoro-v1.0.onnx" "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx"
curl.exe -L -o "$k\voices-v1.0.bin"  "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin"

# Isolated RVC v2 CUDA venv
winget install Gyan.FFmpeg
python -m venv "$env:USERPROFILE\.zsquad-rvc-venv"
& "$env:USERPROFILE\.zsquad-rvc-venv\Scripts\python.exe" -m pip install --upgrade pip
& "$env:USERPROFILE\.zsquad-rvc-venv\Scripts\python.exe" -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128
& "$env:USERPROFILE\.zsquad-rvc-venv\Scripts\python.exe" -m pip install infer-rvc-python kokoro-onnx faiss-cpu soundfile numpy scipy faster-whisper edge-tts
```

Place **`rmvpe.pt`** (`~173 MB`) in:
```text
%USERPROFILE%\.config\herdr-app\mods\anime-hq\rvc_models\rmvpe.pt
```

> **Fresh install behavior:** Jacob's private `jacob.pth` and `sheikh.pth` are **not** distributed here. When a `.pth` is missing, `rvc_server.py` automatically outputs the clean **studio `Kokoro v1.0 ONNX`** voice (`am_michael` for Commander, `am_onyx` deep baritone for Mentor) until you drop in your own `.pth`/`.index` files — zero crashes and zero robotic `edge-tts` downgrade.

---

## 2. Clone Your Own Voice (Exact Winning RVC v2 Recipe)

This is the exact workflow used for both **Jacob** and **Sheikh** (better clarity, stability, and speed than zero-shot cloning):

1. **Record 90s–3 min of clean dry speech** (USB/studio mic, quiet room, zero music/reverb, natural speaking energy — mix in a few extra clips for any second language/terms you use):
   ```powershell
   ffmpeg -i raw_recording.m4a -ac 1 -ar 40000 -sample_fmt s16 dataset_clean.wav
   ```
2. **Train an RVC v2 model** (e.g. with [Applio](https://github.com/IAHispano/Applio)):
   - Architecture: **RVC v2**, `40k` sample rate
   - Pitch extraction: **`rmvpe`**
   - Training: **150–300 epochs** + build the **FAISS `.index`** file
3. **Drop the exported files into:**
   ```text
   %USERPROFILE%\.config\herdr-app\mods\anime-hq\rvc_models\<id>\<id>.pth
   %USERPROFILE%\.config\herdr-app\mods\anime-hq\rvc_models\<id>\<id>.index
   ```
4. **Match these exact `rvc_server.py` inference settings:**
   - **Natural expressive lead (`jacob` style):** `pitch: 0`, `index_inf: 0.55`, `protect: 0.45`, Kokoro `am_michael` (`1.06x`)
   - **Deep authoritative mentor (`sheikh` style):** `pitch: 0`, `index_inf: 0.65`, `protect: 0.33`, Kokoro `am_onyx` (`0.95x`)
   - **Silence padding (already built into `rvc_server.py`):** `0.22s` lead + `0.26s` tail before RVC (prevents HuBERT/RMVPE smearing on short 1-word replies), trimmed afterwards (`thresh=0.008`, `pad_ms=65`).
   - **Exact IPA pronunciation:** add custom names/terms to `ANIME_IPA_LEXICON` inside `rvc_server.py`.

---

## 3. All `MODEL_CFG` Character Slots

| Slot | Default Installable Kokoro | Speed | `index_inf` | `protect` | Notes |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **`jacob`** *(Commander)* | `am_michael` (`en-us`) | `1.06` | `0.55` | `0.45` | `setup.ps1` prompts: clone yourself or pick a ready-made voice + character |
| **`sheikh`** *(Mentor)* | `am_onyx` (`en-us`) | `0.95` | `0.65` | `0.33` | Public deep studio baritone ready out of the box (no private `.pth`) |
| **`goku`** | `am_eric` (`en-us`) | `1.08` | `0.65` | `0.42` | Drop `goku.pth` + `.index` |
| **`vegeta`** | `bm_george` (`en-gb`) | `1.08` | `0.65` | `0.33` | Drop `vegeta.pth` + `.index` |
| **`gohan`** | `am_eric` (`en-us`) | `1.04` | `0.65` | `0.33` | Drop `gohan.pth` + `.index` |
| **`lelouch`** | `bm_daniel` (`en-gb`) | `1.05` | `0.60` | `0.33` | Drop `lelouch.pth` + `.index` |
| **`madara`** | `am_adam` (`en-us`) | `0.92` | `0.60` | `0.33` | Drop `madara.pth` + `.index` |
| **`itachi`** | `am_adam` (`en-us`) | `0.96` | `0.65` | `0.33` | Drop `itachi.pth` + `.index` |
| **`piccolo`** | `am_onyx` (`en-us`) | `0.96` | `0.65` | `0.33` | Drop `piccolo.pth` + `.index` |

*(Optional: **`chatterbox_server.py`** on `127.0.0.1:18500` handles quick 15–30s zero-shot WAV clones before you train a full RVC v2 `.pth`.)*

---

## 4. Test & Local Summaries

`voice_engine.py` auto-starts `rvc_server.py` **silently in the background** (no visible terminal window) using `CREATE_NO_WINDOW` and a startup lockfile to prevent duplicate servers:

```powershell
python "$env:USERPROFILE\.config\herdr-app\mods\anime-hq\voice_engine.py" speak piccolo "Systems online, Commander."
```

If you ever want to pre-launch `rvc_server.py` manually without a visible terminal window:

```powershell
Start-Process -FilePath "$env:USERPROFILE\.zsquad-rvc-venv\Scripts\python.exe" `
  -ArgumentList "`"$env:USERPROFILE\.config\herdr-app\mods\anime-hq\rvc_server.py`"" `
  -WorkingDirectory "$env:USERPROFILE\.config\herdr-app\mods\anime-hq\rvc_models" `
  -WindowStyle Hidden
```

Install [Ollama](https://ollama.com/download) (`ollama pull gemma4:12b` or `qwen3:8b`) for live spoken summaries and Q&A.
