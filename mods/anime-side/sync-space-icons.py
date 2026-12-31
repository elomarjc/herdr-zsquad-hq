"""Harvest and normalize website favicons & app logos for Herdr's anime-side Spaces list."""

import base64
import json
import re
import shutil
import urllib.parse
from pathlib import Path
from PIL import Image

MOD_DIR = Path(__file__).resolve().parent
OUT_DIR = MOD_DIR / "space-icons"
OUT_DIR.mkdir(parents=True, exist_ok=True)
CUSTOM_DIR = MOD_DIR / "custom-space-icons"
REPOS_ROOT = Path(r"{{REPOS_ROOT}}")

# Verified priority sources per repo folder
PRIORITY_MAP = {
    "Workspace": ["public/apple-touch-icon.png", "public/favicon.png"],
    "jacob-portfolio": ["public/favicon.png", "public/apple-touch-icon.png"],
    "nikah-platform": ["public/favicon.svg", "public/icon-192.png"],
    "DawahEdit": ["assets/AIS Logo PNG.png"],
    "tech-job-search": ["docs/assets/app_icon.png", "docs/assets/icons/dashboard_icon.png"],
    "ArabicBookTranslator": ["assets/icon.png"],
    "OpenStudio": ["apps/mobile/assets/app-icon.png"],
    "nikah-booking": ["public/images/logo-nikah.png", "public/images/logo-nikah.svg"],
    "blivmuslimnu": ["public/apple-touch-icon.png"],
    "muslim-marriage-counselling": ["public/images/logo-nasiha.png", "public/images/logo-nasihah-arch.svg"],
    "pictogram-maker": ["public/apple-touch-icon.png", "public/favicon.svg"],
    "paedagog-mesteren": ["app_icon.ico"],
    "sellbird": ["sellbird/web/sellbird-mark.svg"],
    "grow_a_fish": ["assets/app_icon/grow_a_fish_app_icon.png"],
    "final-phase-lite": ["public/moon.svg"],
}

AUTO_CANDIDATES = [
    "public/apple-touch-icon.png",
    "public/favicon.svg",
    "public/favicon.png",
    "public/icon.svg",
    "public/icon.png",
    "apple-touch-icon.png",
    "favicon.svg",
    "favicon.png",
    "icon.svg",
    "icon.png",
    "favicon.ico",
    "public/favicon.ico",
]

HTML_CANDIDATES = ["index.html", "public/index.html", "templates/index.html", "web/index.html"]


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9_-]+", "-", name.lower()).strip("-") or "space"


# Transparent dark/low-contrast icons that specifically need white backing on dark mode
FORCE_WHITE_BG = set()


def needs_white_bg_raster(key: str, im: Image.Image) -> bool:
    """True ONLY when icon is explicitly flagged low-contrast or genuinely dark ink (avg_lum < 100)."""
    if key in FORCE_WHITE_BG:
        return True
    rgba = im.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    corners = [px[0, 0][3], px[w - 1, 0][3], px[0, h - 1][3], px[w - 1, h - 1][3]]
    transparent = 0
    lum_sum = 0.0
    opaque = 0
    total = w * h
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 40:
                transparent += 1
            elif a > 180:
                opaque += 1
                lum_sum += 0.2126 * r + 0.7152 * g + 0.0722 * b
    has_transparent_bg = (sum(1 for a in corners if a < 60) >= 2) or (transparent / max(1, total) > 0.15)
    if not has_transparent_bg or opaque == 0:
        return False
    return (lum_sum / opaque) < 100.0


def needs_white_bg_svg(key: str, svg_text: str) -> bool:
    """True ONLY when icon is explicitly flagged or transparent SVG uses predominantly dark ink."""
    if key in FORCE_WHITE_BG:
        return True
    has_full_rect = bool(
        re.search(
            r'<rect[^>]+(?:width=["\'](?:100%|64|512|128|100)["\'][^>]+height=["\'](?:100%|64|512|128|100)["\']|rx=["\']\d+["\'])[^>]*fill=["\'](?!none|transparent)',
            svg_text,
            re.I,
        )
    )
    if has_full_rect:
        return False

    colors = re.findall(r"(?:fill|stroke)\s*[:=]\s*['\"]?([^'\"\s;>]+)", svg_text, re.I)
    dark_hits = 0
    bright_hits = 0
    for c in colors:
        cl = c.lower()
        if cl in ("none", "transparent", "inherit"):
            continue
        if cl in ("black", "#000", "#000000", "currentcolor"):
            dark_hits += 1
            continue
        m = re.fullmatch(r"#([0-9a-f]{3}|[0-9a-f]{6})", cl)
        if m:
            hx = m.group(1)
            if len(hx) == 3:
                hx = "".join(ch * 2 for ch in hx)
            r, g, b = int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16)
            lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
            if lum < 100:
                dark_hits += 1
            else:
                bright_hits += 1
        elif not cl.startswith("url("):
            bright_hits += 1
    return dark_hits > 0 and bright_hits == 0


def normalize_raster(key: str, src: Path, dest: Path) -> bool:
    with Image.open(src) as im:
        if getattr(im, "n_frames", 1) > 1:
            best_idx = 0
            best_area = 0
            for idx in range(im.n_frames):
                im.seek(idx)
                area = im.size[0] * im.size[1]
                if area >= best_area:
                    best_area = area
                    best_idx = idx
            im.seek(best_idx)
        rgba = im.convert("RGBA")
        w, h = rgba.size
        scale = min(64 / w, 64 / h)
        nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
        resized = rgba.resize((nw, nh), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
        canvas.alpha_composite(resized, ((64 - nw) // 2, (64 - nh) // 2))
        white_bg = needs_white_bg_raster(key, canvas)
        canvas.save(dest, format="PNG", optimize=True)
        return white_bg


def extract_inline_svg_favicon(repo: Path) -> str | None:
    for rel in HTML_CANDIDATES:
        html_path = repo / rel
        if not html_path.is_file():
            continue
        try:
            text = html_path.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        m = re.search(r'href=["\'](data:image/svg\+xml[^"\']+)["\']', text, re.I)
        if not m:
            continue
        uri = m.group(1)
        if ";base64," in uri:
            return base64.b64decode(uri.split(";base64,", 1)[1]).decode("utf-8", errors="ignore")
        if "," in uri:
            return urllib.parse.unquote(uri.split(",", 1)[1])
    return None


def main():
    space_icons = {}
    dark_mode_white_bg = []

    if not REPOS_ROOT.is_dir():
        raise SystemExit(f"Missing repos root: {REPOS_ROOT}")

    for f in OUT_DIR.iterdir():
        if f.is_file():
            f.unlink()

    for repo in sorted([p for p in REPOS_ROOT.iterdir() if p.is_dir()], key=lambda p: p.name.lower()):
        key = repo.name.lower()
        slug = slugify(repo.name)
        candidates = list(PRIORITY_MAP.get(repo.name, [])) + AUTO_CANDIDATES

        src = None
        for rel in candidates:
            p = repo / rel
            if p.is_file():
                src = p
                break

        if src is not None:
            if src.suffix.lower() == ".svg":
                dest = OUT_DIR / f"{slug}.svg"
                shutil.copy2(src, dest)
                svg_text = dest.read_text(encoding="utf-8", errors="ignore")
                white_bg = needs_white_bg_svg(key, svg_text)
                space_icons[key] = f"mods/anime-side/space-icons/{dest.name}"
                if white_bg:
                    dark_mode_white_bg.append(key)
                print(f"[OK SVG] {repo.name:30s} <- {src.relative_to(repo)} (white_bg={white_bg})")
            else:
                dest = OUT_DIR / f"{slug}.png"
                try:
                    white_bg = normalize_raster(key, src, dest)
                    space_icons[key] = f"mods/anime-side/space-icons/{dest.name}"
                    if white_bg:
                        dark_mode_white_bg.append(key)
                    print(f"[OK PNG] {repo.name:30s} <- {src.relative_to(repo)} (white_bg={white_bg})")
                except Exception as exc:
                    print(f"[WARN]   {repo.name:30s} failed {src}: {exc}")
        else:
            inline_svg = extract_inline_svg_favicon(repo)
            if inline_svg:
                dest = OUT_DIR / f"{slug}.svg"
                dest.write_text(inline_svg, encoding="utf-8")
                white_bg = needs_white_bg_svg(key, inline_svg)
                space_icons[key] = f"mods/anime-side/space-icons/{dest.name}"
                if white_bg:
                    dark_mode_white_bg.append(key)
                print(f"[OK HTML] {repo.name:29s} <- inline data SVG (white_bg={white_bg})")
            elif CUSTOM_DIR.is_dir():
                custom = next((CUSTOM_DIR / f"{slug}{ext}" for ext in (".png", ".svg") if (CUSTOM_DIR / f"{slug}{ext}").is_file()), None)
                if custom is not None:
                    dest = OUT_DIR / custom.name
                    shutil.copy2(custom, dest)
                    space_icons[key] = f"mods/anime-side/space-icons/{custom.name}"
                    print(f"[OK CUST] {repo.name:29s} <- custom-space-icons/{custom.name}")
                else:
                    print(f"[NONE]   {repo.name:30s} (will use clean letter badge fallback)")
            else:
                print(f"[NONE]   {repo.name:30s} (will use clean letter badge fallback)")

    js_path = MOD_DIR / "space-icons.js"
    bg_list = sorted(set(dark_mode_white_bg))
    js_content = (
        "// Auto-generated by sync-space-icons.py\n"
        f"export const SPACE_ICONS = {json.dumps(space_icons, indent=2)};\n\n"
        f"export const DARK_MODE_WHITE_BG = new Set({json.dumps(bg_list)});\n"
        "export const LIGHT_BACKING = DARK_MODE_WHITE_BG;\n"
    )
    js_path.write_text(js_content, encoding="utf-8")
    print(f"\nWrote {len(space_icons)} icons ({len(bg_list)} transparent -> white_bg in dark mode) -> {js_path}")


if __name__ == "__main__":
    main()
