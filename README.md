<p align="center">
  <img src="docs/hero-banner.png" alt="Herdr Z-Squad HQ — Anime Command Center" width="100%" />
</p>

<h1 align="center">Herdr Z-Squad HQ</h1>

<p align="center">
  <strong>An animated Herdr workspace skin with specialist delegation, live PowerPoint TV briefings, character voices, and dynamic multi-account quota tanks.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Windows%2011%20%2F%20Herdr-0ea5e9?style=flat-square" />
  <img src="https://img.shields.io/badge/CLIs-agy%20%7C%20Claude%20Code%20%7C%20Codex%20%7C%20OpenCode%20%7C%20Gemini-00ff66?style=flat-square" />
  <img src="https://img.shields.io/badge/Bundle-~25%20MB%20(No%20Heavy%20Models)-6366f1?style=flat-square" />
</p>

---

## Live Preview

<p align="center">
  <img src="docs/demo.gif" alt="Command Center card & dynamic 1/2/3-bay tabletop quota console" width="100%" />
</p>

### Presentation TV (Live Briefing Screen)

<p align="center">
  <img src="docs/preview-tv-deck.png" alt="Z-Squad HQ Presentation TV auto-syncing live CLI briefings" width="90%" />
</p>

The wall-mounted OLED screen behind the squad turns active terminal sessions into a **live auto-cycling slide deck** — showing which agents are `LIVE`, `DONE`, or `BLOCKED`, changed-file counts, commits, and current request summaries. When a character's nameplate lights up (`?` question, `✓` finished, `i` reply), clicking it jumps straight to that pane and speaks the briefing.

### War Room & Dynamic Tabletop Console

| Full War Room | 1 / 2 / 3-Bay Console (Matches Connected Accounts) |
| :---: | :---: |
| <img src="docs/preview-hq.png" alt="Z-Squad HQ War Room" width="280" /> | <img src="docs/preview-holders.png" alt="1, 2, and 3 bay holders" width="540" /> |

---

## Quick Start

```powershell
git clone https://github.com/elomarjc/herdr-zsquad-hq.git
cd herdr-zsquad-hq
.\setup.ps1
```

`setup.ps1` checks prerequisites (`node`, `python`, `agy`, `herdr-app`, `herdr-core`, optional `ffmpeg`), prompts for your Commander name, repos folder, hub name (`Command Center`), and 1–3 Google accounts, installs the mods/layout/scripts, validates with `herdr-app check`, and prints login steps. Switch layout to **`anime-hq`** (`Ctrl+Shift+L`).

---

## Tabletop Quota Dashboard

The gunmetal & bronze console switches automatically between **empty table (0)**, **1-bay**, **2-bay**, and **3-bay** to match your connected accounts:

- **Cyan tank (`G`)** — Gemini pool (`min(5-hour %, weekly %)` remaining).
- **Amber/red tank (`C`)** — Claude & GPT pool (turns **red** at `<= 10%`).
- **Below bezel** — account label, Gemini timers (`<5h> · <weekly>`), and Claude weekly reset (`C:<reset>` / `C:ok`).
- **Click any bay** — runs `agy-pool status --refresh`.

---

## Commands

```powershell
# Multi-account pool & soonest-reset routing (agy)
agy-pool status --refresh
agy-pool best                  # Prioritize whichever quota timer resets soonest
agy-pool model <tab> <helium|neon-medium|neon-high|sonnet-medium>
agy-pool handoff <tab> [--to <tab>] [--step-up] [--dry-run]
agy-pool watch [--interval 30] [--auto-handoff]

# Delegate across any specialist & any coding CLI
squad-delegate --role itachi --space my-app --task "Trace the auth bug"
squad-delegate --agent claude --role piccolo --space my-app --task "Design the API"
squad-delegate --role vegeta --space my-app --step-up --task "Deep security audit"
```

Default model policy: **`Gemini Helium (High)`** → step-up **`Gemini Neon (Medium/High)`** → Claude fallback **`Claude Sonnet 5.5 (Medium)`**.

---

## Docs

- **[Voice Cloning (`docs/VOICE_CLONING.md`)](docs/VOICE_CLONING.md)** — `edge-tts`, Chatterbox zero-shot cloning, RVC v2, and Ollama summaries.
- **[Character Swapping (`docs/CHARACTER_SWAP.md`)](docs/CHARACTER_SWAP.md)** — sprites, mouth patches, nameplate glows, and auto-matching a voice for new characters.
- **[Multi-CLI Support (`docs/MULTI_CLI_SUPPORT.md`)](docs/MULTI_CLI_SUPPORT.md)** — Claude Code, Codex, OpenCode, Gemini CLI, and `agy`.
- **[External Downloads (`manifest.json`)](manifest.json)** — heavy models excluded from this repo (RVC weights, Ollama, optional ComfyUI Ideogram 4.6).
- **[Agent Rules (`AGENTS.md`)](AGENTS.md)** — keeps AI assistants auto-matching voices, respecting GPU VRAM, and protecting `assets/`.

No personal emails, phone numbers, API keys, credentials, or heavy model weights are bundled.
