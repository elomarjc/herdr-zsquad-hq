# Herdr Z-Squad HQ — Agent Instructions

When working on or customizing this starter kit for a user:

1. **Character Swaps Always Include a Matching Voice:**
   If the user asks to replace or add a character in Z-Squad, update **both**:
   - The visual assets (`roster.js`, `warroom-scene-{0,1,2,3}.png`, `talk-patch-<id>.png`, `tent-glows/`, `SEATS` in `main.js`), **and**
   - **Commander Seat Setup:** When helping a new user install `herdr-zsquad-hq`, explicitly ask whether they want to **(1) clone their own voice & swap their own Commander portrait**, or **(2) pick a ready-made installable Kokoro v1.0 / public RVC v2 character voice** for the Commander seat. The `sheikh` / mentor slot defaults to the installable **`Kokoro v1.0 ONNX` `am_onyx` (`0.95x`)** baritone (no private `sheikh.pth` bundled) and can be replaced with any public RVC v2 character model.
   - **Character Swap = Auto-Voice Rule:** If the user asks to replace or add a character in Z-Squad, update **both** visual assets and a **matching voice** in `rvc_server.py` (`MODEL_CFG` Kokoro base voice + speed + locale + `index_inf` + `protect`) plus `rvc_models/<id>/` (`.pth`/`.index`) or Chatterbox `clone_refs/<id>.wav`. Always use the full **Kokoro v1.0 ONNX → RVC v2** pipeline — never downgrade default voices to robotic `edge-tts`.
2. **Never Bundle Large Models or Personal Secrets:**
   Keep `rvc_models/*.pth`, `rvc_models/*.index`, `clone_refs/*`, emails, phone numbers, API keys, and personal repo icons out of git. List downloadable dependencies in `manifest.json` instead.
3. **Local Image Editing First:**
   When ComfyUI (`http://127.0.0.1:8188`) is running with free GPU VRAM (check `nvidia-smi` first so you don't OOM active Ollama/LLM jobs), use **`ideogram_4.6_int8_convrot.safetensors` + `Ideogram46Snapback`** (with `bf16_rope: False` on `Ideogram4OptimizationsKJ`) for small targeted edits on existing HQ scenes.
4. **Multi-CLI Support:**
   Keep `squad-delegate.mjs`, `templates/GEMINI.md.template`, and docs compatible with `agy`, `claude`, `codex`, `opencode`, and `gemini`.
5. **Command Center Banner Location:**
   Always store `command-center-banner.png` and `command-center.png` in `mods/anime-side/assets/` (never inside `space-icons/`, which `sync-space-icons.py` overwrites).
6. **Verify Before Done:**
   Always run `herdr-app check` on any edited mod and inspect a live `herdr-app shot` capture when changing visuals.
