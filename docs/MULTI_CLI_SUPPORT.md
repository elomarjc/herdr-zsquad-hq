# Using Herdr Z-Squad HQ With Any AI Coding CLI

Even though the multi-account fuel-tank widget (`agy-pool`) was built for **Antigravity CLI (`agy`)**, the entire **Herdr layout, Command Center card, HQ PowerPoint briefing TV, voice engine, and `squad-delegate` router** work smoothly with **Claude Code, Codex, OpenCode, and Gemini CLI**!

## Delegate With Any CLI (`--agent`)

```powershell
# Antigravity CLI (default)
squad-delegate --role itachi --space my-app --task "Trace the checkout bug"

# Claude Code
squad-delegate --agent claude --role piccolo --space my-app --task "Design the API schema"

# OpenAI Codex CLI
squad-delegate --agent codex --role goku --space my-app --task "Add end-to-end tests"

# OpenCode
squad-delegate --agent opencode --role vegeta --space my-app --task "Audit bundle size"

# Gemini CLI
squad-delegate --agent gemini --role gohan --space my-app --task "Research competitor pricing"
```

Set a permanent default CLI via your environment or `zsquad-config.json` (`defaultAgent`: `"agy" | "claude" | "codex" | "opencode" | "gemini"`).

## How Claude Code / Other CLIs Integrate With the HQ TV

- Herdr detects agent status natively via **OSC 7501** (`working`, `blocked`, `done`, `idle`).
- Any agent reporting status shows up automatically on the **Z-Squad HQ seat**, raises its nameplate glow (`?` blocked, `✓` finished, `i` reply ready), and updates the **TV PowerPoint briefing**.
- `voice_engine.py sync-live` reads recent screen context from **any** terminal running in Herdr — not just `agy`.
- For **Claude Code multi-account switching**, Claude natively supports `CLAUDE_CONFIG_DIR` to isolate accounts per tab (no warm-tab restriction!).

## Global Agent Instruction File

Copy `templates/GEMINI.md.template` into whichever instruction file your CLI reads:
- **Antigravity / Gemini CLI:** `~/.gemini/config/GEMINI.md`
- **Claude Code:** `~/.claude/CLAUDE.md`
- **Codex CLI:** `~/.codex/AGENTS.md`
- **OpenCode / Herdr:** `AGENTS.md`
