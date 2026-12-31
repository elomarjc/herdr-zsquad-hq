# <img src="docs/zsquad-logo.png" alt="Herdr Z-Squad HQ logo" width="32" align="absmiddle" /> Herdr Z-Squad HQ

Turn [Herdr](https://herdr.dev) into your own animated squad HQ — talk to your agents, delegate across repos, track live briefings on the wall TV, and monitor multi-account quota tanks on the table.

<p align="center">
  <img src="docs/preview-full-hq.png" alt="Full Herdr Z-Squad HQ workspace" width="100%" />
</p>

## What’s Included (Complete Setup)

| Piece | Included Path | What It Does |
| :--- | :--- | :--- |
| **Layout & Spacing** | `layouts/anime-hq.json` | 3-column Herdr layout with pane gaps, rounded corners, and sidebar sizing. |
| **Spaces Sidebar & Repo Logos** | `mods/anime-side/` | Animated `Command Center` card (assets protected in `assets/`), auto-discovers repos (`github-sync.js`), and auto-pulls real repo favicons/logos (`sync-space-icons.py`). |
| **War Room & TV Briefings** | `mods/anime-hq/` | Boardroom characters, mouth lip-sync patches, nameplate glows (`?` / `✓` / `i`), and the **auto-cycling Presentation TV** summarizing live `LIVE`/`DONE`/`BLOCKED` tasks, changed files, and commits. |
| **Dynamic Quota Console** | `mods/anime-hq/sprites/warroom-scene-{0,1,2,3}.png` | Matches connected accounts (**0 = empty, 1/2/3-bay** gunmetal & bronze console). `G` (cyan) = Gemini, `C` (amber/red) = Claude, with `5h` & `wk` reset timers. Click any bay to refresh. |
| **Voices & Cloning** | `rvc_server.py`, `voice_engine.py`, `chatterbox_server.py` | Exact **Kokoro v1.0 ONNX → RVC v2** (`HuBERT` + `RMVPE` + `FAISS`, `0.22s`/`0.26s` pad, IPA lexicon). Fresh clones play studio Kokoro out of the box (no private `jacob.pth`/`sheikh.pth` bundled); `setup.ps1` prompts to clone your Commander voice or pick a ready-made one. |
| **Delegation & Account Pool** | `scripts/{squad-delegate,agy-pool,switch-agy}.mjs` | Multi-CLI routing (`--agent agy\|claude\|codex\|opencode\|gemini`) + soonest-reset quota routing (`agy-pool best`). |
| **Agent Instructions** | `AGENTS.md`, `templates/GEMINI.md.template` | Teaches your AI to auto-match a voice when swapping characters, respect GPU VRAM, and route tasks properly. |

<p align="center">
  <img src="docs/demo.gif" alt="Animated Command Center card & 1/2/3-bay quota console demo" width="90%" />
</p>

## Setup

**Manual:**
```powershell
git clone https://github.com/elomarjc/herdr-zsquad-hq.git
cd herdr-zsquad-hq
.\setup.ps1
```
Then press `Ctrl+Shift+L` in Herdr → select **`anime-hq`**.

**Or paste this into Claude Code / Codex / Gemini / `agy`:**
> Set up `herdr-zsquad-hq` from this repo by reading `AGENTS.md`, `manifest.json`, and running `.\setup.ps1`. Configure my repos folder, sync repo favicons with `sync-space-icons.py`, set up the **exact Kokoro v1.0 ONNX → RVC v2 (HuBERT + RMVPE + FAISS) voice stack** from `docs/VOICE_CLONING.md` (download `kokoro-v1.0.onnx` + `voices-v1.0.bin`, build `.zsquad-rvc-venv`, guide me on adding `rmvpe.pt` and character `.pth`/`.index` files), keep `command-center-*.png` in `mods/anime-side/assets/`, and verify both mods with `herdr-app check`.

## Key Commands

```powershell
agy-pool status --refresh     # Live accounts, models & quotas
agy-pool best                 # Soonest-reset account priority
agy-pool handoff <tab> [--to <tab>] [--step-up] [--dry-run]
squad-delegate --role itachi --space my-app --task "Fix the bug"
squad-delegate --agent claude --role piccolo --space my-app --task "Plan API"
```

Default models: **`Gemini Helium (High)`** → step-up **`Gemini Neon (Medium/High)`** → fallback **`Claude Sonnet 5.5 (Medium)`**.

## Docs

- [`docs/VOICE_CLONING.md`](docs/VOICE_CLONING.md) — exact Kokoro v1.0 → RVC v2 server, Chatterbox cloning, Ollama
- [`docs/CHARACTER_SWAP.md`](docs/CHARACTER_SWAP.md) — swapping characters + auto-matching voices
- [`docs/MULTI_CLI_SUPPORT.md`](docs/MULTI_CLI_SUPPORT.md) — Claude Code, Codex, OpenCode, Gemini CLI, `agy`
- [`manifest.json`](manifest.json) — optional external downloads not bundled in git
