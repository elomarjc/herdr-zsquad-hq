<p align="center">
  <img src="docs/hero-banner.png" alt="Herdr Z-Squad HQ — Anime Command Center" width="100%" />
</p>

<h1 align="center">Herdr Z-Squad HQ</h1>

<p align="center">
  <strong>Turn Herdr into an animated Anime Command Center with specialist delegation, live PowerPoint TV briefings, character voices, and dynamic multi-account quota tanks.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Windows%2011%20%2F%20Herdr-0ea5e9?style=flat-square" />
  <img src="https://img.shields.io/badge/CLIs-agy%20%7C%20Claude%20Code%20%7C%20Codex%20%7C%20OpenCode%20%7C%20Gemini-00ff66?style=flat-square" />
  <img src="https://img.shields.io/badge/Models-External%20(Zero%20Bloat)-f59e0b?style=flat-square" />
  <img src="https://img.shields.io/badge/Bundle-~22%20MB-6366f1?style=flat-square" />
</p>

---

## Live Preview

<p align="center">
  <img src="docs/demo.gif" alt="Live Demo: Animated Command Center card & dynamic 1/2/3-bay tabletop quota console" width="100%" />
</p>

| Full Z-Squad HQ War Room | Dynamic 1 / 2 / 3-Bay Tabletop Console |
| :---: | :---: |
| <img src="docs/preview-hq.png" alt="Z-Squad HQ War Room" width="320" /> | <img src="docs/preview-holders.png" alt="1, 2, and 3 bay holders" width="520" /> |

---

## What You Get

- **Animated `Command Center` Sidebar Card** — custom anime hero banner (`mods/anime-side/assets/`), live falling Matrix code rain, subtle sunglasses-glint sweep, drop-shadowed label, and active agent counter.
- **Z-Squad HQ War Room** — live animated boardroom characters with open-mouth lip-sync patches, nameplate glow badges (`?` blocked, `✓` finished, `i` reply ready), and an auto-syncing **TV PowerPoint Briefing Deck**.
- **Dynamic 0 / 1 / 2 / 3-Bay Quota Fuel Tanks** — brushed gunmetal & bronze console crafted locally via **Ideogram 4.6**; automatically switches between **empty table (0)**, **1-bay**, **2-bay**, and **3-bay** based on how many accounts are connected, with live glowing liquid tanks & reset timers.
- **Multi-Account Pool + Soonest-Reset Priority (`agy-pool`)** — tracks Gemini (`G`) and Claude (`C`) pools separately, defaults to **Gemini Helium (High)**, steps up to standalone **Gemini Neon (Medium/High)** (no Orchestrator overhead), falls back to **Claude Sonnet 5.5 (Medium)**, and **always prioritizes whichever account's timer resets soonest** (`agy-pool best`).
- **Multi-CLI Delegation (`squad-delegate`)** — works with **Antigravity CLI (`agy`)**, **Claude Code**, **Codex**, **OpenCode**, and **Gemini CLI** via `--agent`.
- **Voice Cloning & Character Swapping** — supports zero-VRAM `edge-tts`, zero-shot **Chatterbox** cloning (like the default Commander voice), and full **RVC v2** character voice conversion — **no giant model weights bundled** (see [`manifest.json`](manifest.json)).

---

## Quick Start (Windows)

```powershell
git clone https://github.com/elomarjc/herdr-zsquad-hq.git
cd herdr-zsquad-hq
.\setup.ps1
```

The interactive first-run wizard (`setup.ps1`):
1. Checks prerequisites (`node`, `python`, `agy`, `herdr-app`, `herdr-core`, optional `ffmpeg`).
2. Prompts for your **Commander name**, **repos root folder**, **hub space name** (default: `Command Center`), and **1–3 Google accounts**.
3. Installs `mods/anime-hq`, `mods/anime-side`, `layouts/anime-hq.json`, `agy-pool`, `squad-delegate`, and `switch-agy`.
4. Optionally installs lightweight voice packages (`edge-tts`, `faster-whisper`).
5. Runs `herdr-app check` on both mods and walks you through opening your warm account tabs.

Then switch Herdr's layout to **`anime-hq`** (`Ctrl+Shift+L` or command palette → `layout.switch`).

---

## Reading the Tabletop Quota Dashboard

- **Left cyan tank (`G`)** — Gemini pool (`min(5-hour %, weekly %)` remaining).
- **Right amber/red tank (`C`)** — Claude & GPT pool (turns **red** at `<= 10%`).
- **Numbers under the tanks** — exact remaining `%`.
- **Below the bronze lip:** account label, Gemini reset timers (`<5h> · <weekly>`), and Claude weekly reset (`C:<reset>` or `C:ok`).
- **Click any bay** — refreshes live quotas via `agy-pool status --refresh`.

---

## Commands

```powershell
# Multi-account pool & soonest-reset routing (Antigravity CLI)
agy-pool status --refresh
agy-pool best
agy-pool model <tab> <helium|neon-medium|neon-high|sonnet-medium>
agy-pool handoff <tab> [--to <tab>] [--step-up] [--dry-run]
agy-pool watch [--interval 30] [--auto-handoff]

# Delegate tasks to any specialist & any AI coding CLI
squad-delegate --role itachi --space my-app --task "Trace the auth bug"
squad-delegate --agent claude --role piccolo --space my-app --task "Design the API"
squad-delegate --role vegeta --space my-app --step-up --task "Deep security audit"
```

---

## Guides & Customization

- 🎙️ **[Voice Cloning Guide (`docs/VOICE_CLONING.md`)](docs/VOICE_CLONING.md)** — `edge-tts`, Chatterbox zero-shot cloning (Commander voice), RVC v2 character voices, and Ollama summaries.
- 🎭 **[Swapping & Adding Characters (`docs/CHARACTER_SWAP.md`)](docs/CHARACTER_SWAP.md)** — replacing sprites, mouth patches, nameplate glows, and auto-matching a voice for the new character.
- ⚡ **[Multi-CLI Support (`docs/MULTI_CLI_SUPPORT.md`)](docs/MULTI_CLI_SUPPORT.md)** — running Z-Squad HQ with Claude Code, Codex, OpenCode, Gemini CLI, or Antigravity CLI.
- 📦 **[Downloadable Dependencies (`manifest.json`)](manifest.json)** — every external model/package excluded from this repo to keep it tiny and fast.
- 🤖 **[Agent Rules (`AGENTS.md`)](AGENTS.md)** — instructs AI coding assistants to auto-match a voice whenever swapping characters and to use local ComfyUI safely.

---

## Privacy & Open-Source Hygiene

This repository contains **only** the Herdr layout, custom UI mods, generated art assets, templates, and automation scripts. **Zero** personal emails, phone numbers, API keys, credentials, private repo icons, or large voice/image models are included.
