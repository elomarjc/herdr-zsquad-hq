# Swapping & Adding Z-Squad Characters

Every character in the HQ war room is modular — you can swap **any** seat (or even replace the Commander lead!) with your own anime, sci-fi, or custom team member.

> **Auto-Voice Rule (for AI coding agents):** Whenever you ask an AI assistant to add or replace a character in Z-Squad, **it must also search for or configure a matching voice** (`edge-tts` preset, Chatterbox reference clip, or RVC `.pth` model) that fits that character's personality, pitch, and energy — not just swap the image!

## Files That Define a Character

| File | What to Update |
| :--- | :--- |
| `mods/anime-hq/roster.js` | Character `id`, `name`, role title, specialty, quips/greetings, and matching routing `--role` alias |
| `mods/anime-hq/sprites/warroom-scene-{0,1,2,3}.png` | Swap the seated character cleanly using local ComfyUI **`Ideogram 4.6` + `Ideogram46Snapback`** (set `bf16_rope: False` on `Ideogram4OptimizationsKJ`) so the rest of the room stays untouched |
| `mods/anime-hq/sprites/talk-patch-<id>.png` | Open-mouth talking overlay patch aligned to `mx, my, mw, mh` in `main.js` `SEATS` |
| `mods/anime-hq/sprites/tent-glows/tent-{ask,done,reply}-<id>.png` | Hollow rim glow aligned to the character's nameplate tent (`gx, gy, gw, gh`) |
| `mods/anime-hq/main.js` | `SEATS` coordinates + `SHORT_NAME` entry |
| `mods/anime-hq/voice_engine.py` | **Matching voice config** (`edge-tts` voice + pitch/rate, optional `clone_refs/<id>.wav`, or `rvc_models/<id>/`) |
| `scripts/squad-delegate.mjs` | Role key, display name, short role, and delegation lens prompt |

## Step-by-Step Character Swap

1. **Pick the character & role** (e.g., swapping `madara` for `gojo` as UI/UX Director).
2. **Edit the seat art locally** with ComfyUI (`Ideogram 4.6` + `Ideogram46Snapback`) so lighting, cel-shading, chair, and nameplate match the existing room. Keep `warroom-scene-0.png` updated and re-run the 0/1/2/3-bay tabletop console composite so all 4 sprites stay synced.
3. **Create the talking mouth patch** (`talk-patch-<id>.png`) cropped over the lower face with the mouth open and transparent edges.
4. **Update `roster.js` & `SEATS` in `main.js`** (`id`, name, quips, nameplate coordinates).
5. **Find & wire a matching Kokoro v1.0 → RVC v2 voice in `rvc_server.py` (`MODEL_CFG`):**
   - **Calm strategist / deep bass:** `am_onyx` or `am_adam`, speed `0.92–0.96`, `index_inf: 0.65`, `protect: 0.33`.
   - **High-energy hero / tester:** `am_eric`, speed `1.04–1.08`, `index_inf: 0.65`, `protect: 0.42`.
   - **Sharp British aristocrat / rival:** `bm_george` or `bm_daniel` (`en-gb`), speed `1.05–1.08`, `index_inf: 0.60–0.65`.
   - Place the character's trained **`.pth` + `.index`** into `rvc_models/<id>/` (or `clone_refs/<id>.wav` for Chatterbox). Keep `edge-tts` strictly as an offline fallback.
6. **Validate live in Herdr:**
   ```powershell
   herdr-app check "$env:USERPROFILE\.config\herdr-app\mods\anime-hq"
   python "$env:USERPROFILE\.config\herdr-app\mods\anime-hq\voice_engine.py" speak <id> "Reporting for duty, Commander."
   ```

## Regenerating the Command Center Card Banner

Replace these two files (kept inside `assets/` so `sync-space-icons.py` never deletes them):
- `mods/anime-side/assets/command-center-banner.png` (`640×326`, ~`2:1` landscape)
- `mods/anime-side/assets/command-center.png` (`128×128` square icon for folded rail)
