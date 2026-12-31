# Voice Cloning Guide (Commander & Z-Squad Characters)

Give your Commander (like the default **Jacob** lead) or any Z-Squad specialist a real, distinct voice using **local, zero-cloud** tools. Models are **not** bundled in this repo — download only the tiers you want.

## 3 Voice Tiers (Pick What Fits Your Hardware)

| Tier | Engine | VRAM | Setup Speed | Best For |
| :--- | :--- | :--- | :--- | :--- |
| **1. Instant (Default)** | **`edge-tts`** (neural voices) | `0 MB` | 10 seconds | Fast, clean, zero GPU cost |
| **2. Zero-Shot Clone** | **Chatterbox TTS** (`chatterbox_server.py`) | ~4–6 GB | ~2 min | Cloning your own voice from one 15–30s clip |
| **3. Full Character Voice** | **RVC v2** (`rvc_server.py`) + Kokoro/Edge | ~2–4 GB | ~5–15 min | Iconic anime / custom character timbre |

---

## Tier 1 — Zero-VRAM `edge-tts` (Recommended Starting Point)

```powershell
python -m pip install --upgrade edge-tts faster-whisper numpy soundfile scipy
winget install Gyan.FFmpeg
```

Test it:
```powershell
python "$env:USERPROFILE\.config\herdr-app\mods\anime-hq\voice_engine.py" speak piccolo "Systems online, Commander."
```

Edit character voice presets (voice ID, rate, pitch) directly inside `mods/anime-hq/voice_engine.py`.

---

## Tier 2 — Clone Your Own Voice (Just Like Commander Jacob)

1. **Record a clean dry reference clip (15–60 seconds):**
   - Quiet room, no background music, no echo, steady speaking pace.
   - Mono **44.1 kHz or 48 kHz `.wav`** (16-bit PCM).
   - Convert if needed:
     ```powershell
     ffmpeg -i my_raw_recording.m4a -ac 1 -ar 24000 -sample_fmt s16 "$env:USERPROFILE\.config\herdr-app\mods\anime-hq\clone_refs\commander.wav"
     ```
2. **Start the local Chatterbox server** (`mods/anime-hq/chatterbox_server.py`) in a dedicated Python venv with CUDA PyTorch + `chatterbox-tts`.
3. **Point your character** to `clone_refs\commander.wav` inside `voice_engine.py`.

> Tip: Always keep microphone clips clean and un-reverbed. If using a noisy mic, run light noise suppression (e.g. NVIDIA Broadcast or `afftdn` in FFmpeg) before saving.

---

## Tier 3 — Custom RVC v2 Character Voices

1. Place your trained (`.pth`) and optional feature index (`.index`) files into:
   ```text
   %USERPROFILE%\.config\herdr-app\mods\anime-hq\rvc_models\<character_id>\
   ```
   Example:
   ```text
   rvc_models\piccolo\piccolo.pth
   rvc_models\piccolo\piccolo.index
   ```
2. Install an isolated RVC venv (`%USERPROFILE%\.zsquad-rvc-venv`) with PyTorch (CUDA), `fairseq`, `faiss-cpu`, `librosa`, `soundfile`, and `parselmouth`.
3. Map `<character_id>` in `mods/anime-hq/rvc_server.py` (with recommended pitch transpose, `index_rate`, and `protect`).
4. `voice_engine.py` automatically runs **Edge/Kokoro TTS → RVC conversion → `ffplay` playback** (single-channel locked so characters never talk over each other).

---

## Local Brain for Summaries & Live Voice Chat

Install [Ollama](https://ollama.com/download) and pull one fast model (auto-detected by `voice_engine.py` from `/api/ps`):

```powershell
ollama pull gemma4:12b   # Best quality on 16 GB VRAM
# or lighter:
ollama pull qwen3:8b     # Great on 8–12 GB VRAM
```
