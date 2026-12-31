"""Generate 10 distinct 16-bit pixel-art anime/leadership sprites (40x40 -> 120x120 RGBA animated WebP) for Herdr Z-SQUAD HQ."""

import shutil
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
SPRITES_DIR = ROOT / "sprites"
SPRITES_DIR.mkdir(parents=True, exist_ok=True)

# Clean old unused frames dir & retired characters
old_frames = SPRITES_DIR / "frames"
if old_frames.exists():
    shutil.rmtree(old_frames)
for legacy in SPRITES_DIR.glob("piccolo-*.webp"):
    legacy.unlink()
for legacy in SPRITES_DIR.glob("krillin-*.webp"):
    legacy.unlink()

GRID = 40
SCALE = 3
SIZE = GRID * SCALE  # 120x120 RGBA

def hx(h, a=255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)

OUTLINE = (15, 18, 25, 255)
SHADOW_FLOOR = (8, 12, 22, 130)

# Common colors
SKIN = hx("#f7c8a0")
SKIN_SH = hx("#dca072")
SKIN_HI = hx("#ffe2c6")
EYE_DARK = hx("#161a26")
EYE_WHITE = hx("#f8fafc")
EYE_SSJ = hx("#22d3ee")
EYE_AMBER = hx("#ef4444")
MOUTH_LINE = hx("#9d523e")

BLACK_HAIR = hx("#1b1f2e")
BLACK_HAIR_HI = hx("#36415a")
BROWN_DARK = hx("#261f1b")
BROWN_DARK_HI = hx("#40342e")
BEARD_BLACK = hx("#181617")
BEARD_SH = hx("#2d292a")

CHESTNUT = hx("#7c4a27")
CHESTNUT_HI = hx("#a16237")
CHESTNUT_SH = hx("#522f18")

WHITE_HAIR = hx("#f1f5f9")
WHITE_HAIR_HI = hx("#ffffff")
WHITE_HAIR_SH = hx("#cbd5e1")

BLONDE = hx("#facc15")
BLONDE_HI = hx("#fef08a")
BLONDE_SH = hx("#ca8a04")

LAVENDER = hx("#c4b5fd")
LAVENDER_HI = hx("#e9d5ff")
LAVENDER_SH = hx("#8b5cf6")

SSJ_GOLD = hx("#fde047")
SSJ_HI = hx("#fef9c3")
SSJ_SH = hx("#f59e0b")

# Outfits
BLUE_SHIRT = hx("#bfdbfe")
BLUE_SHIRT_HI = hx("#dbeafe")
BLUE_SHIRT_SH = hx("#93c5fd")
NAVY_PANTS = hx("#1e293b")
NAVY_PANTS_SH = hx("#0f172a")

GI_ORANGE = hx("#f97316")
GI_ORANGE_HI = hx("#fb923c")
GI_ORANGE_SH = hx("#c2410c")

GI_PURPLE = hx("#6d28d9")
GI_PURPLE_HI = hx("#8b5cf6")
GI_PURPLE_SH = hx("#4c1d95")

BLUE_DARK = hx("#1d4ed8")
BLUE_MID = hx("#2563eb")
BLUE_HI = hx("#60a5fa")
BLUE_NAVY = hx("#1e3a8a")

THOBE_W = hx("#f8fafc")
THOBE_HI = hx("#ffffff")
THOBE_SH = hx("#cbd5e1")
GHUTRA_RED = hx("#dc2626")
BOOK_COVER = hx("#78350f")
BOOK_PAGE = hx("#fef3c7")

OLIVE_VEST = hx("#4d7c0f")
OLIVE_HI = hx("#65a30d")
OLIVE_SH = hx("#365314")

CHARCOAL = hx("#334155")
CHARCOAL_HI = hx("#475569")
CHARCOAL_SH = hx("#1e293b")

TAN_SUIT = hx("#d6c4a0")
TAN_HI = hx("#e7dac0")
TAN_SH = hx("#a89268")

WHITE = hx("#f1f5f9")
WHITE_SH = hx("#cbd5e1")
GOLD = hx("#facc15")
GOLD_SH = hx("#ca8a04")
RED = hx("#ef4444")
RED_SH = hx("#b91c1c")
STEEL = hx("#94a3b8")
STEEL_HI = hx("#e2e8f0")
BLACK = hx("#11131a")

# FX colors
KI_WHITE = hx("#ffffff", 245)
KI_CYAN = hx("#38bdf8", 235)
ALERT_RED = hx("#ef4444", 255)
ALERT_BG = hx("#7f1d1d", 235)
ALERT_AMBER = hx("#fbbf24", 255)
STAR_GREEN = hx("#4ade80", 245)
STAR_GOLD = hx("#fde047", 245)
ZZZ_BLUE = hx("#93c5fd", 215)


def put(buf, x, y, color):
    if 0 <= x < GRID and 0 <= y < GRID:
        buf[(x, y)] = color


def rect(buf, x0, y0, x1, y1, color):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(buf, x, y, color)


def pixels(buf, pts, color):
    for x, y in pts:
        put(buf, x, y, color)


def add_outline(buf):
    outlined = dict(buf)
    for (x, y), col in buf.items():
        if col[3] < 200:
            continue
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < GRID and 0 <= ny < GRID and (nx, ny) not in outlined:
                outlined[(nx, ny)] = OUTLINE
    return outlined


def draw_head(buf, y_off, eye_style="normal", glasses=None, beard=False, smile=False, blink=False, scowl=False, six_eyes=False, blindfold=False):
    # Head centered x=15..24 (width 10), y=10..19
    rect(buf, 15, 10 + y_off, 24, 18 + y_off, SKIN)
    rect(buf, 16, 19 + y_off, 23, 19 + y_off, SKIN)
    # Cheek shadows & forehead highlight
    rect(buf, 15, 16 + y_off, 16, 18 + y_off, SKIN_SH)
    rect(buf, 23, 16 + y_off, 24, 18 + y_off, SKIN_SH)
    rect(buf, 18, 11 + y_off, 21, 11 + y_off, SKIN_HI)
    # Ears
    rect(buf, 14, 13 + y_off, 14, 15 + y_off, SKIN_SH)
    rect(buf, 25, 13 + y_off, 25, 15 + y_off, SKIN_SH)

    # Beard framing lower cheeks, jaw & chin
    if beard:
        rect(buf, 15, 15 + y_off, 16, 18 + y_off, BEARD_BLACK)
        rect(buf, 23, 15 + y_off, 24, 18 + y_off, BEARD_BLACK)
        rect(buf, 16, 18 + y_off, 23, 20 + y_off, BEARD_BLACK)
        rect(buf, 17, 17 + y_off, 22, 17 + y_off, BEARD_SH)
        # Keep teeth/smile crisp inside beard!
        rect(buf, 18, 17 + y_off, 21, 17 + y_off, SKIN)
        rect(buf, 18, 18 + y_off, 21, 18 + y_off, EYE_WHITE if smile else MOUTH_LINE)
    else:
        if smile:
            rect(buf, 18, 18 + y_off, 21, 18 + y_off, EYE_WHITE)
            put(buf, 18, 17 + y_off, MOUTH_LINE)
            put(buf, 21, 17 + y_off, MOUTH_LINE)
        else:
            rect(buf, 18, 18 + y_off, 21, 18 + y_off, MOUTH_LINE)

    # Eyes / Blindfold
    if blindfold:
        rect(buf, 15, 12 + y_off, 24, 15 + y_off, BLACK)
        rect(buf, 17, 13 + y_off, 22, 13 + y_off, CHARCOAL)
    elif six_eyes:
        # Glowing electric-cyan Six Eyes!
        rect(buf, 16, 13 + y_off, 18, 15 + y_off, EYE_WHITE)
        rect(buf, 21, 13 + y_off, 23, 15 + y_off, EYE_WHITE)
        rect(buf, 17, 14 + y_off, 18, 15 + y_off, KI_CYAN)
        rect(buf, 21, 14 + y_off, 22, 15 + y_off, KI_CYAN)
        put(buf, 17, 14 + y_off, KI_WHITE)
        put(buf, 22, 14 + y_off, KI_WHITE)
    elif blink:
        rect(buf, 16, 15 + y_off, 18, 15 + y_off, EYE_DARK)
        rect(buf, 21, 15 + y_off, 23, 15 + y_off, EYE_DARK)
    else:
        iris = EYE_SSJ if eye_style == "ssj" else (EYE_AMBER if eye_style == "kira" else EYE_DARK)
        brow_c = SSJ_SH if eye_style == "ssj" else BLACK_HAIR
        if eye_style == "narrow":
            # Calm Shikamaru eyes
            rect(buf, 16, 14 + y_off, 18, 14 + y_off, EYE_DARK)
            rect(buf, 21, 14 + y_off, 23, 14 + y_off, EYE_DARK)
            put(buf, 17, 15 + y_off, EYE_DARK)
            put(buf, 22, 15 + y_off, EYE_DARK)
        else:
            rect(buf, 16, 14 + y_off, 18, 15 + y_off, EYE_WHITE)
            rect(buf, 21, 14 + y_off, 23, 15 + y_off, EYE_WHITE)
            put(buf, 17, 14 + y_off, iris)
            put(buf, 17, 15 + y_off, iris)
            put(buf, 22, 14 + y_off, iris)
            put(buf, 22, 15 + y_off, iris)
        # Brows
        if scowl:
            pixels(buf, [(16, 12 + y_off), (17, 12 + y_off), (18, 13 + y_off), (21, 13 + y_off), (22, 12 + y_off), (23, 12 + y_off)], brow_c)
        else:
            rect(buf, 16, 13 + y_off, 18, 13 + y_off, brow_c)
            rect(buf, 21, 13 + y_off, 23, 13 + y_off, brow_c)

    # Glasses overlay
    if glasses == "wayfarer":
        # Thick black Wayfarer frames (Jacob!)
        rect(buf, 15, 13 + y_off, 19, 13 + y_off, BLACK)
        rect(buf, 20, 13 + y_off, 24, 13 + y_off, BLACK)
        rect(buf, 15, 16 + y_off, 19, 16 + y_off, BLACK)
        rect(buf, 20, 16 + y_off, 24, 16 + y_off, BLACK)
        put(buf, 15, 14 + y_off, BLACK)
        put(buf, 15, 15 + y_off, BLACK)
        put(buf, 19, 14 + y_off, BLACK)
        put(buf, 20, 14 + y_off, BLACK)
        put(buf, 24, 14 + y_off, BLACK)
        put(buf, 24, 15 + y_off, BLACK)
        put(buf, 16, 14 + y_off, hx("#bae6fd"))  # glint
        put(buf, 21, 14 + y_off, hx("#bae6fd"))
    elif glasses == "rect":
        # Gohan dark scholar frames
        rect(buf, 15, 13 + y_off, 18, 13 + y_off, BLACK)
        rect(buf, 21, 13 + y_off, 24, 13 + y_off, BLACK)
        rect(buf, 15, 16 + y_off, 18, 16 + y_off, BLACK)
        rect(buf, 21, 16 + y_off, 24, 16 + y_off, BLACK)
        put(buf, 19, 14 + y_off, BLACK)
        put(buf, 20, 14 + y_off, BLACK)
        put(buf, 15, 14 + y_off, BLACK)
        put(buf, 24, 14 + y_off, BLACK)
        put(buf, 16, 14 + y_off, EYE_WHITE)
        put(buf, 21, 14 + y_off, EYE_WHITE)
    elif glasses == "nanami":
        # Nanami round green-tinted glasses
        rect(buf, 16, 13 + y_off, 18, 16 + y_off, hx("#34d399"))
        rect(buf, 21, 13 + y_off, 23, 16 + y_off, hx("#34d399"))
        put(buf, 15, 14 + y_off, hx("#15803d"))
        put(buf, 15, 15 + y_off, hx("#15803d"))
        put(buf, 24, 14 + y_off, hx("#15803d"))
        put(buf, 24, 15 + y_off, hx("#15803d"))
        put(buf, 19, 14 + y_off, GOLD)
        put(buf, 20, 14 + y_off, GOLD)
        put(buf, 16, 14 + y_off, EYE_WHITE)
        put(buf, 21, 14 + y_off, EYE_WHITE)


# ---------- HAIR STYLES (40x40 canvas!) ----------

def hair_jacob(buf, y_off):
    # Neat short crop dark brown/black hair
    rect(buf, 15, 8 + y_off, 24, 11 + y_off, BROWN_DARK)
    rect(buf, 16, 7 + y_off, 23, 8 + y_off, BROWN_DARK)
    rect(buf, 14, 10 + y_off, 15, 12 + y_off, BROWN_DARK)
    rect(buf, 24, 10 + y_off, 25, 12 + y_off, BROWN_DARK)
    rect(buf, 17, 8 + y_off, 21, 9 + y_off, BROWN_DARK_HI)


def hair_goku(buf, y_off, ssj):
    c = SSJ_GOLD if ssj else BLACK_HAIR
    hi = SSJ_HI if ssj else BLACK_HAIR_HI
    # Core crown
    rect(buf, 14, 7 + y_off, 25, 11 + y_off, c)
    if ssj:
        # Dramatic tall Super Saiyan spikes shooting up & outward!
        pixels(buf, [
            (19, 1 + y_off), (20, 1 + y_off), (18, 2 + y_off), (19, 2 + y_off), (20, 2 + y_off), (21, 2 + y_off),
            (17, 3 + y_off), (18, 3 + y_off), (19, 3 + y_off), (20, 3 + y_off), (21, 3 + y_off), (22, 3 + y_off),
            (15, 2 + y_off), (16, 3 + y_off), (15, 4 + y_off), (16, 4 + y_off),
            (23, 3 + y_off), (24, 3 + y_off), (23, 4 + y_off), (24, 4 + y_off),
            (12, 4 + y_off), (13, 5 + y_off), (14, 5 + y_off), (13, 6 + y_off),
            (25, 5 + y_off), (26, 5 + y_off), (27, 4 + y_off), (26, 6 + y_off),
            (11, 7 + y_off), (12, 7 + y_off), (13, 7 + y_off), (12, 8 + y_off),
            (26, 7 + y_off), (27, 7 + y_off), (28, 7 + y_off), (27, 8 + y_off),
            (15, 11 + y_off), (18, 11 + y_off), (19, 12 + y_off), (22, 11 + y_off),
        ], c)
        rect(buf, 16, 4 + y_off, 22, 7 + y_off, c)
        pixels(buf, [(19, 2 + y_off), (20, 3 + y_off), (16, 5 + y_off), (23, 5 + y_off)], hi)
    else:
        # Unmistakable Goku silhouette: sharp pointed 3 left spikes + 2 right spikes + tall slanted crown!
        # Left upper spike (pointed up-left)
        rect(buf, 10, 6 + y_off, 13, 7 + y_off, c)
        rect(buf, 12, 7 + y_off, 14, 8 + y_off, c)
        pixels(buf, [(8, 5 + y_off), (9, 5 + y_off), (9, 6 + y_off)], c)
        # Left mid spike (flaring sharp left!)
        rect(buf, 9, 9 + y_off, 13, 10 + y_off, c)
        rect(buf, 11, 10 + y_off, 14, 11 + y_off, c)
        pixels(buf, [(7, 9 + y_off), (8, 9 + y_off), (8, 10 + y_off)], c)
        # Left lower spike (angled down-left)
        rect(buf, 10, 12 + y_off, 14, 13 + y_off, c)
        put(buf, 9, 13 + y_off, c)
        # Right upper spike (pointed up-right)
        rect(buf, 25, 6 + y_off, 28, 7 + y_off, c)
        rect(buf, 25, 7 + y_off, 27, 8 + y_off, c)
        pixels(buf, [(29, 5 + y_off), (30, 5 + y_off), (29, 6 + y_off)], c)
        # Right lower spike (pointed right)
        rect(buf, 25, 9 + y_off, 28, 11 + y_off, c)
        pixels(buf, [(29, 9 + y_off), (30, 9 + y_off), (29, 10 + y_off)], c)
        # Crown top spikes (crisp slanted peaks)
        pixels(buf, [
            (16, 4 + y_off), (16, 5 + y_off), (17, 5 + y_off), (18, 5 + y_off),
            (15, 6 + y_off), (16, 6 + y_off), (17, 6 + y_off), (18, 6 + y_off),
            (21, 2 + y_off), (20, 3 + y_off), (21, 3 + y_off), (20, 4 + y_off), (21, 4 + y_off), (22, 4 + y_off),
            (19, 5 + y_off), (20, 5 + y_off), (21, 5 + y_off), (22, 5 + y_off), (23, 5 + y_off),
            (20, 6 + y_off), (21, 6 + y_off), (22, 6 + y_off), (23, 6 + y_off), (24, 6 + y_off),
            # Front bang locks over forehead
            (15, 11 + y_off), (18, 11 + y_off), (18, 12 + y_off), (21, 11 + y_off), (24, 11 + y_off),
        ], c)
        pixels(buf, [(20, 4 + y_off), (17, 6 + y_off), (11, 9 + y_off), (26, 7 + y_off)], hi)


def hair_gohan(buf, y_off, ssj):
    c = SSJ_GOLD if ssj else BLACK_HAIR
    hi = SSJ_HI if ssj else BLACK_HAIR_HI
    rect(buf, 14, 7 + y_off, 25, 10 + y_off, c)
    # Sharp swept-up teenage Gohan crown + iconic single lock down between glasses!
    pixels(buf, [
        (16, 3 + y_off), (17, 4 + y_off), (18, 5 + y_off),
        (19, 2 + y_off), (20, 2 + y_off), (19, 3 + y_off), (20, 3 + y_off), (20, 4 + y_off),
        (22, 3 + y_off), (23, 4 + y_off), (21, 5 + y_off), (22, 5 + y_off), (23, 5 + y_off),
        (15, 5 + y_off), (16, 5 + y_off), (17, 5 + y_off), (19, 5 + y_off), (20, 5 + y_off),
        (15, 6 + y_off), (16, 6 + y_off), (17, 6 + y_off), (18, 6 + y_off), (19, 6 + y_off), (20, 6 + y_off), (21, 6 + y_off), (22, 6 + y_off), (23, 6 + y_off), (24, 6 + y_off),
        (13, 6 + y_off), (13, 8 + y_off), (13, 9 + y_off), (14, 10 + y_off),
        (26, 6 + y_off), (26, 8 + y_off), (26, 9 + y_off), (25, 10 + y_off),
        # Single signature bang dropping between glasses!
        (19, 11 + y_off), (19, 12 + y_off), (20, 11 + y_off),
    ], c)
    pixels(buf, [(19, 3 + y_off), (17, 6 + y_off), (22, 6 + y_off), (19, 11 + y_off)], hi)


def hair_vegeta(buf, y_off, ssj):
    c = SSJ_GOLD if ssj else BLACK_HAIR
    hi = SSJ_HI if ssj else BLACK_HAIR_HI
    # Tall vertical flame-shaped silhouette with sharp M-shaped widow's peak!
    rect(buf, 15, 6 + y_off, 24, 10 + y_off, c)
    rect(buf, 16, 3 + y_off, 23, 6 + y_off, c)
    rect(buf, 17, 1 + y_off, 22, 3 + y_off, c)
    pixels(buf, [(19, 0 + y_off), (20, 0 + y_off), (14, 7 + y_off), (14, 9 + y_off), (25, 7 + y_off), (25, 9 + y_off)], c)
    # Crisp widow's peak V dipping at x=19..20 while exposing temples!
    rect(buf, 16, 10 + y_off, 18, 11 + y_off, SKIN)
    rect(buf, 21, 10 + y_off, 23, 11 + y_off, SKIN)
    put(buf, 19, 11 + y_off, c)
    put(buf, 20, 11 + y_off, c)
    put(buf, 19, 12 + y_off, c)
    pixels(buf, [(19, 2 + y_off), (18, 5 + y_off), (21, 5 + y_off)], hi)


def hair_sheikh(buf, y_off):
    # Traditional flowing white/red-woven ghutra + crisp black iqal!
    rect(buf, 14, 7 + y_off, 25, 10 + y_off, THOBE_W)
    rect(buf, 15, 6 + y_off, 24, 7 + y_off, THOBE_HI)
    # Black iqal cord band across crown
    rect(buf, 14, 8 + y_off, 25, 9 + y_off, BLACK)
    rect(buf, 15, 8 + y_off, 24, 8 + y_off, CHARCOAL)
    # Draped cloth down both sides behind beard
    rect(buf, 12, 10 + y_off, 14, 21 + y_off, THOBE_W)
    rect(buf, 25, 10 + y_off, 27, 21 + y_off, THOBE_W)
    rect(buf, 12, 15 + y_off, 13, 21 + y_off, THOBE_SH)
    rect(buf, 26, 15 + y_off, 27, 21 + y_off, THOBE_SH)
    # Subtle red/crimson traditional pattern accents on cloth
    for py in (11, 14, 17, 20):
        put(buf, 13, py + y_off, GHUTRA_RED)
        put(buf, 26, py + y_off, GHUTRA_RED)


def hair_shikamaru(buf, y_off):
    # Sleek pulled-back hair + iconic high spiky ponytail angled up-right!
    rect(buf, 15, 8 + y_off, 24, 11 + y_off, BLACK_HAIR)
    rect(buf, 14, 10 + y_off, 15, 13 + y_off, BLACK_HAIR)
    rect(buf, 24, 10 + y_off, 25, 13 + y_off, BLACK_HAIR)
    # Hair tie + sweeping ponytail up-right
    rect(buf, 21, 6 + y_off, 22, 7 + y_off, RED_SH)
    pixels(buf, [
        (22, 5 + y_off), (23, 5 + y_off), (24, 4 + y_off), (25, 4 + y_off),
        (23, 6 + y_off), (24, 5 + y_off), (25, 5 + y_off), (26, 4 + y_off), (27, 3 + y_off),
        (26, 5 + y_off), (27, 5 + y_off), (28, 5 + y_off), (28, 6 + y_off), (29, 6 + y_off),
        (25, 6 + y_off), (26, 6 + y_off), (27, 6 + y_off),
    ], BLACK_HAIR)
    pixels(buf, [(18, 9 + y_off), (24, 5 + y_off), (26, 5 + y_off)], BLACK_HAIR_HI)


def hair_kira(buf, y_off):
    # Sleek chestnut-brown layered bangs (Light Yagami)
    rect(buf, 14, 7 + y_off, 25, 11 + y_off, CHESTNUT)
    rect(buf, 15, 6 + y_off, 24, 7 + y_off, CHESTNUT)
    rect(buf, 13, 9 + y_off, 15, 14 + y_off, CHESTNUT)
    rect(buf, 24, 9 + y_off, 26, 14 + y_off, CHESTNUT)
    # Layered bangs across forehead
    pixels(buf, [
        (16, 12 + y_off), (17, 11 + y_off), (19, 12 + y_off), (21, 11 + y_off), (23, 12 + y_off),
    ], CHESTNUT_SH)
    rect(buf, 16, 8 + y_off, 22, 9 + y_off, CHESTNUT_HI)


def hair_gojo(buf, y_off):
    # Tall snow-white gravity-defying spiky hair!
    rect(buf, 14, 6 + y_off, 25, 11 + y_off, WHITE_HAIR)
    rect(buf, 15, 4 + y_off, 24, 6 + y_off, WHITE_HAIR)
    pixels(buf, [
        (15, 2 + y_off), (16, 3 + y_off), (18, 1 + y_off), (19, 2 + y_off), (20, 2 + y_off),
        (22, 1 + y_off), (23, 3 + y_off), (25, 3 + y_off), (13, 5 + y_off), (26, 5 + y_off),
        (13, 8 + y_off), (26, 8 + y_off),
    ], WHITE_HAIR_HI)
    rect(buf, 15, 10 + y_off, 24, 11 + y_off, WHITE_HAIR_SH)


def hair_nanami(buf, y_off):
    # Sharp sleek blonde 7:3 side-part hair
    rect(buf, 14, 7 + y_off, 25, 11 + y_off, BLONDE)
    rect(buf, 15, 6 + y_off, 24, 7 + y_off, BLONDE)
    rect(buf, 14, 9 + y_off, 15, 13 + y_off, BLONDE_SH)
    rect(buf, 24, 9 + y_off, 25, 13 + y_off, BLONDE_SH)
    # Neat side sweep on left brow
    pixels(buf, [(16, 12 + y_off), (17, 12 + y_off), (18, 11 + y_off)], BLONDE)
    rect(buf, 17, 8 + y_off, 22, 9 + y_off, BLONDE_HI)


def hair_trunks(buf, y_off, ssj):
    c = SSJ_GOLD if ssj else LAVENDER
    hi = SSJ_HI if ssj else LAVENDER_HI
    sh = SSJ_SH if ssj else LAVENDER_SH
    if ssj:
        rect(buf, 14, 5 + y_off, 25, 11 + y_off, c)
        pixels(buf, [(16, 3 + y_off), (19, 2 + y_off), (20, 2 + y_off), (23, 3 + y_off), (13, 6 + y_off), (26, 6 + y_off)], c)
        rect(buf, 17, 5 + y_off, 22, 7 + y_off, hi)
    else:
        # Iconic center-parted lavender curtain hair!
        rect(buf, 14, 7 + y_off, 25, 10 + y_off, c)
        rect(buf, 15, 6 + y_off, 24, 7 + y_off, c)
        rect(buf, 13, 9 + y_off, 15, 15 + y_off, c)
        rect(buf, 24, 9 + y_off, 26, 15 + y_off, c)
        put(buf, 19, 10 + y_off, SKIN)
        put(buf, 20, 10 + y_off, SKIN)
        rect(buf, 16, 7 + y_off, 23, 8 + y_off, hi)
        put(buf, 14, 12 + y_off, sh)
        put(buf, 25, 12 + y_off, sh)


# ---------- BODIES & PROPS (40x40 canvas: torso y=20..28, legs y=29..36) ----------

def draw_legs(buf, y_off, wide, pants_c, pants_sh, boot_c, trim_c=None):
    lx = 14 if wide else 15
    rx = 25 if wide else 24
    rect(buf, lx, 28 + y_off, lx + 3, 33 + y_off, pants_c)
    rect(buf, rx - 3, 28 + y_off, rx, 33 + y_off, pants_c)
    rect(buf, lx, 29 + y_off, lx, 33 + y_off, pants_sh)
    rect(buf, rx, 29 + y_off, rx, 33 + y_off, pants_sh)
    rect(buf, lx - 1, 34 + y_off, lx + 3, 36 + y_off, boot_c)
    rect(buf, rx - 3, 34 + y_off, rx + 1, 36 + y_off, boot_c)
    if trim_c:
        rect(buf, lx, 36 + y_off, lx + 2, 36 + y_off, trim_c)
        rect(buf, rx - 2, 36 + y_off, rx, 36 + y_off, trim_c)


def draw_arms(buf, y_off, state, frame, sleeve_c, hand_c, wrist_c=None, prop=None):
    if state == "working":
        lift = -1 if frame in (1, 3) else 0
        rect(buf, 11, 21 + y_off + lift, 14, 24 + y_off + lift, sleeve_c)
        rect(buf, 25, 21 + y_off + lift, 28, 24 + y_off + lift, sleeve_c)
        if wrist_c:
            rect(buf, 11, 25 + y_off + lift, 13, 25 + y_off + lift, wrist_c)
            rect(buf, 26, 25 + y_off + lift, 28, 25 + y_off + lift, wrist_c)
        rect(buf, 10, 24 + y_off + lift, 12, 26 + y_off + lift, hand_c)
        rect(buf, 27, 24 + y_off + lift, 29, 26 + y_off + lift, hand_c)
    elif state == "blocked":
        wave = -1 if frame in (1, 2) else 0
        rect(buf, 11, 17 + y_off + wave, 14, 22 + y_off + wave, sleeve_c)
        rect(buf, 11, 15 + y_off + wave, 13, 16 + y_off + wave, hand_c)
        rect(buf, 25, 21 + y_off, 27, 26 + y_off, sleeve_c)
        rect(buf, 26, 27 + y_off, 27, 28 + y_off, hand_c)
    elif state == "done":
        rect(buf, 12, 21 + y_off, 14, 26 + y_off, sleeve_c)
        rect(buf, 12, 27 + y_off, 13, 28 + y_off, hand_c)
        lift = -1 if frame % 2 == 1 else 0
        rect(buf, 25, 17 + y_off + lift, 28, 22 + y_off + lift, sleeve_c)
        rect(buf, 26, 15 + y_off + lift, 28, 16 + y_off + lift, hand_c)
    else:
        rect(buf, 12, 21 + y_off, 14, 26 + y_off, sleeve_c)
        rect(buf, 12, 27 + y_off, 13, 28 + y_off, hand_c)
        rect(buf, 25, 21 + y_off, 27, 26 + y_off, sleeve_c)
        rect(buf, 26, 27 + y_off, 27, 28 + y_off, hand_c)

    if prop == "book":
        # Open classical Islamic book held comfortably in front/left!
        rect(buf, 8, 22 + y_off, 15, 27 + y_off, BOOK_COVER)
        rect(buf, 9, 23 + y_off, 11, 26 + y_off, BOOK_PAGE)
        rect(buf, 12, 23 + y_off, 14, 26 + y_off, BOOK_PAGE)
    elif prop == "notebook":
        # Kira black notebook + silver pen
        rect(buf, 8, 22 + y_off, 13, 28 + y_off, BLACK)
        rect(buf, 9, 23 + y_off, 12, 23 + y_off, WHITE_SH)
        pixels(buf, [(28, 22 + y_off), (29, 21 + y_off), (30, 20 + y_off)], STEEL_HI)


def draw_z_sword(buf, y_off, gold=False):
    # Diagonal sword hilt behind right shoulder (Gohan Z-Sword / Trunks broadsword!)
    blade_c = GOLD if gold else STEEL
    guard_c = GOLD if gold else STEEL_HI
    pixels(buf, [
        (26, 16 + y_off), (27, 15 + y_off), (28, 14 + y_off),
        (29, 13 + y_off), (30, 12 + y_off), (31, 11 + y_off),
    ], BLACK_HAIR)
    pixels(buf, [
        (27, 16 + y_off), (28, 15 + y_off),
        (25, 16 + y_off), (26, 17 + y_off), (27, 17 + y_off),
    ], guard_c)
    put(buf, 31, 11 + y_off, blade_c)
    put(buf, 32, 10 + y_off, GOLD)


# ---------- CHARACTER COMPOSERS ----------

def compose_character(cid, state, frame):
    if state == "working":
        y_off = -1 if frame in (1, 3) else 0
    elif state in ("blocked", "done"):
        y_off = -1 if frame == 1 else 0
    else:
        y_off = 1 if frame == 2 else 0

    ssj = state == "working" and cid in ("goku", "gohan", "vegeta", "trunks")
    blink = state == "idle" and frame == 2
    smile = state == "done" or (cid == "jacob" and state == "idle")
    wide = state == "working"

    buf = {}

    if cid == "jacob":
        draw_head(buf, y_off, glasses="wayfarer", beard=True, smile=smile, blink=blink)
        hair_jacob(buf, y_off)
        draw_legs(buf, y_off, wide, NAVY_PANTS, NAVY_PANTS_SH, BLACK)
        # Light-blue collared shirt with subtle placket
        rect(buf, 15, 21 + y_off, 24, 28 + y_off, BLUE_SHIRT)
        rect(buf, 16, 21 + y_off, 18, 27 + y_off, BLUE_SHIRT_HI)
        rect(buf, 22, 21 + y_off, 24, 27 + y_off, BLUE_SHIRT_SH)
        rect(buf, 18, 21 + y_off, 21, 22 + y_off, WHITE)  # crisp collar V
        put(buf, 19, 24 + y_off, BLUE_SHIRT_SH)
        put(buf, 19, 26 + y_off, BLUE_SHIRT_SH)
        draw_arms(buf, y_off, state, frame, BLUE_SHIRT, SKIN)

    elif cid == "goku":
        draw_head(buf, y_off, eye_style="ssj" if ssj else "normal", smile=smile, blink=blink)
        hair_goku(buf, y_off, ssj=ssj)
        draw_legs(buf, y_off, wide, GI_ORANGE, GI_ORANGE_SH, BLUE_NAVY, trim_c=RED)
        rect(buf, 15, 21 + y_off, 24, 27 + y_off, GI_ORANGE)
        rect(buf, 16, 22 + y_off, 17, 26 + y_off, GI_ORANGE_HI)
        rect(buf, 23, 22 + y_off, 24, 26 + y_off, GI_ORANGE_SH)
        rect(buf, 18, 21 + y_off, 21, 23 + y_off, BLUE_DARK)
        rect(buf, 15, 27 + y_off, 24, 28 + y_off, BLUE_MID)  # belt
        put(buf, 18, 29 + y_off, BLUE_MID)
        put(buf, 21, 29 + y_off, BLUE_MID)
        draw_arms(buf, y_off, state, frame, GI_ORANGE, SKIN, wrist_c=BLUE_MID)

    elif cid == "gohan":
        draw_z_sword(buf, y_off, gold=False)
        draw_head(buf, y_off, eye_style="ssj" if ssj else "normal", glasses="rect", smile=smile, blink=blink)
        hair_gohan(buf, y_off, ssj=ssj)
        draw_legs(buf, y_off, wide, GI_PURPLE, GI_PURPLE_SH, BLUE_DARK, trim_c=GOLD)
        rect(buf, 15, 21 + y_off, 24, 27 + y_off, GI_PURPLE)
        rect(buf, 16, 22 + y_off, 17, 26 + y_off, GI_PURPLE_HI)
        rect(buf, 23, 22 + y_off, 24, 26 + y_off, GI_PURPLE_SH)
        rect(buf, 18, 21 + y_off, 21, 22 + y_off, WHITE_SH)
        rect(buf, 15, 27 + y_off, 24, 28 + y_off, RED)
        draw_arms(buf, y_off, state, frame, GI_PURPLE, SKIN, wrist_c=RED)

    elif cid == "vegeta":
        draw_head(buf, y_off, eye_style="ssj" if ssj else "normal", scowl=True, smile=False, blink=blink)
        hair_vegeta(buf, y_off, ssj=ssj)
        draw_legs(buf, y_off, wide, BLUE_MID, BLUE_DARK, WHITE)
        rect(buf, 15, 21 + y_off, 24, 28 + y_off, BLUE_DARK)
        # White Saiyan armor + gold shoulder straps!
        rect(buf, 15, 21 + y_off, 24, 26 + y_off, WHITE)
        rect(buf, 16, 25 + y_off, 23, 26 + y_off, WHITE_SH)
        rect(buf, 15, 21 + y_off, 16, 22 + y_off, GOLD)
        rect(buf, 23, 21 + y_off, 24, 22 + y_off, GOLD)
        draw_arms(buf, y_off, state, frame, BLUE_MID, WHITE)

    elif cid == "sheikh":
        draw_head(buf, y_off, beard=True, smile=smile, blink=blink)
        hair_sheikh(buf, y_off)
        # Dignified flowing white thobe
        rect(buf, 15, 21 + y_off, 24, 34 + y_off, THOBE_W)
        rect(buf, 16, 22 + y_off, 18, 33 + y_off, THOBE_HI)
        rect(buf, 23, 22 + y_off, 24, 33 + y_off, THOBE_SH)
        rect(buf, 19, 21 + y_off, 20, 25 + y_off, THOBE_SH)  # placket
        rect(buf, 16, 35 + y_off, 18, 36 + y_off, BROWN_DARK)
        rect(buf, 21, 35 + y_off, 23, 36 + y_off, BROWN_DARK)
        draw_arms(buf, y_off, state, frame, THOBE_W, SKIN, prop="book")

    elif cid == "shikamaru":
        draw_head(buf, y_off, eye_style="narrow", smile=smile, blink=blink)
        hair_shikamaru(buf, y_off)
        draw_legs(buf, y_off, wide, NAVY_PANTS, NAVY_PANTS_SH, NAVY_PANTS_SH)
        # Olive-green Konoha tactical flak vest over navy sleeves
        rect(buf, 15, 21 + y_off, 24, 28 + y_off, OLIVE_VEST)
        rect(buf, 16, 22 + y_off, 18, 27 + y_off, OLIVE_HI)
        rect(buf, 22, 22 + y_off, 24, 27 + y_off, OLIVE_SH)
        rect(buf, 18, 21 + y_off, 21, 22 + y_off, OLIVE_HI)  # vest collar
        put(buf, 16, 25 + y_off, OLIVE_SH)  # pockets
        put(buf, 23, 25 + y_off, OLIVE_SH)
        draw_arms(buf, y_off, state, frame, NAVY_PANTS, SKIN)

    elif cid == "kira":
        draw_head(buf, y_off, eye_style="kira" if state == "working" else "normal", scowl=(state == "working"), smile=smile, blink=blink)
        hair_kira(buf, y_off)
        draw_legs(buf, y_off, wide, CHARCOAL_SH, BLACK, BLACK)
        # Charcoal blazer + white shirt + bold red tie!
        rect(buf, 15, 21 + y_off, 24, 28 + y_off, CHARCOAL)
        rect(buf, 16, 22 + y_off, 17, 27 + y_off, CHARCOAL_HI)
        rect(buf, 18, 21 + y_off, 21, 25 + y_off, WHITE)
        rect(buf, 19, 21 + y_off, 20, 26 + y_off, RED)  # red necktie
        draw_arms(buf, y_off, state, frame, CHARCOAL, SKIN, prop="notebook")

    elif cid == "gojo":
        draw_head(buf, y_off, six_eyes=(state == "working"), blindfold=(state != "working"), smile=True)
        hair_gojo(buf, y_off)
        draw_legs(buf, y_off, wide, NAVY_PANTS_SH, BLACK, BLACK)
        # Sleek dark navy high-collar jujutsu uniform + gold button
        rect(buf, 15, 20 + y_off, 24, 28 + y_off, NAVY_PANTS)
        rect(buf, 17, 20 + y_off, 22, 21 + y_off, NAVY_PANTS_SH)
        put(buf, 21, 22 + y_off, GOLD)
        draw_arms(buf, y_off, state, frame, NAVY_PANTS, SKIN)

    elif cid == "nanami":
        draw_head(buf, y_off, glasses="nanami", smile=smile, blink=blink)
        hair_nanami(buf, y_off)
        draw_legs(buf, y_off, wide, TAN_SH, hx("#786545"), BROWN_DARK)
        # Tan suit + sky-blue shirt + yellow spotted tie!
        rect(buf, 15, 21 + y_off, 24, 28 + y_off, TAN_SUIT)
        rect(buf, 16, 22 + y_off, 17, 27 + y_off, TAN_HI)
        rect(buf, 18, 21 + y_off, 21, 25 + y_off, BLUE_SHIRT)
        rect(buf, 19, 21 + y_off, 20, 26 + y_off, GOLD)
        put(buf, 19, 23 + y_off, BLACK)
        draw_arms(buf, y_off, state, frame, TAN_SUIT, SKIN)

    elif cid == "trunks":
        draw_z_sword(buf, y_off, gold=True)
        draw_head(buf, y_off, eye_style="ssj" if ssj else "normal", smile=smile, blink=blink)
        hair_trunks(buf, y_off, ssj=ssj)
        draw_legs(buf, y_off, wide, NAVY_PANTS, NAVY_PANTS_SH, GOLD_SH, trim_c=GOLD)
        # Cropped blue Capsule jacket + black undershirt + red belt
        rect(buf, 15, 21 + y_off, 24, 26 + y_off, BLUE_MID)
        rect(buf, 18, 21 + y_off, 21, 26 + y_off, BLACK)
        rect(buf, 16, 22 + y_off, 17, 25 + y_off, BLUE_HI)
        rect(buf, 18, 21 + y_off, 21, 21 + y_off, RED)  # neckerchief
        rect(buf, 15, 27 + y_off, 24, 28 + y_off, RED_SH)
        put(buf, 19, 27 + y_off, GOLD)
        draw_arms(buf, y_off, state, frame, BLUE_MID, SKIN)

    return add_outline(buf)


# ---------- ANIMATED FX LAYERS (40x40) ----------

AURA_THEMES = {
    "jacob": (hx("#3b82f6", 90), hx("#93c5fd", 160), hx("#fef08a", 230)),
    "goku": (hx("#f59e0b", 95), hx("#fde047", 165), hx("#fef9c3", 230)),
    "gohan": (hx("#f59e0b", 95), hx("#fde047", 165), hx("#fef9c3", 230)),
    "vegeta": (hx("#f59e0b", 95), hx("#fde047", 165), hx("#fef9c3", 230)),
    "trunks": (hx("#f59e0b", 90), hx("#fde047", 160), hx("#fef9c3", 230)),
    "sheikh": (hx("#10b981", 80), hx("#6ee7b7", 145), hx("#fef08a", 220)),
    "shikamaru": (hx("#4338ca", 95), hx("#818cf8", 165), hx("#c7d2fe", 225)),
    "kira": (hx("#b91c1c", 90), hx("#ef4444", 160), hx("#fde047", 230)),
    "gojo": (hx("#7e22ce", 95), hx("#38bdf8", 170), hx("#f0abfc", 230)),
    "nanami": (hx("#eab308", 85), hx("#38bdf8", 155), hx("#fef08a", 230)),
}


def add_working_aura(fx, cid, frame):
    out_c, mid_c, core_c = AURA_THEMES[cid]
    wobble = 1 if frame % 2 == 1 else 0
    for y in range(6, 36):
        spread = max(1, (y - 5) // 6)
        wave = ((y + frame) % 3 == 0)
        lx = 12 - spread - (1 if wave else 0)
        rx = 27 + spread + (1 if not wave else 0)
        for x in range(max(4, lx), 14):
            put(fx, x, y, out_c if x == lx else mid_c)
        for x in range(26, min(36, rx + 1)):
            put(fx, x, y, out_c if x == rx else mid_c)

    # Rising flame tips & sparks
    tips = [
        (13, 3 - wobble), (14, 2 - wobble), (25, 2 - (1 - wobble)), (26, 3 - (1 - wobble)),
        (8, 16 - (frame % 3)), (31, 15 - ((frame + 1) % 3)),
        (7, 26 - (frame % 2)), (32, 25 - ((frame + 1) % 2)),
    ]
    for x, y in tips:
        put(fx, x, y, mid_c)
        put(fx, x, y + 1, core_c)

    sparks_y = [31, 24, 17, 10]
    put(fx, 6, sparks_y[frame], core_c)
    put(fx, 33, sparks_y[(frame + 2) % 4], core_c)

    if cid == "gohan":
        # Crisp SSJ2 electric cyan lightning arcs!
        bolts = [
            [(7, 17), (8, 16), (7, 15), (8, 14)],
            [(31, 13), (32, 12), (31, 11), (32, 10)],
            [(7, 28), (8, 27), (7, 26)],
            [(32, 27), (31, 26), (32, 25)],
        ]
        for pt in bolts[frame]:
            put(fx, pt[0], pt[1], KI_CYAN)
        put(fx, bolts[frame][1][0], bolts[frame][1][1], KI_WHITE)

    if cid == "shikamaru":
        # Shadow possession tendrils crawling along dojo floor!
        for sx in range(5 + frame, 14):
            put(fx, sx, 36, hx("#1e1b4b", 230))
            if sx % 3 == 0:
                put(fx, sx, 35, hx("#6366f1", 210))
        for sx in range(26, 35 - frame):
            put(fx, sx, 36, hx("#1e1b4b", 230))
            if sx % 3 == 0:
                put(fx, sx, 35, hx("#6366f1", 210))

    if cid == "nanami":
        # Crisp 7:3 target reticle bar
        ry = 14 + (frame % 3) * 5
        for rx in range(29, 34):
            put(fx, rx, ry, KI_CYAN if (rx + frame) % 2 == 0 else core_c)


def add_blocked_alert(fx, frame):
    pulse = frame in (1, 3)
    bx, by = 31, 3 - (1 if pulse else 0)
    rect(fx, bx, by, bx + 5, by + 7, ALERT_BG)
    bg = ALERT_AMBER if pulse else ALERT_RED
    rect(fx, bx + 1, by + 1, bx + 4, by + 6, bg)
    rect(fx, bx + 2, by + 1, bx + 3, by + 4, KI_WHITE)
    rect(fx, bx + 2, by + 6, bx + 3, by + 6, KI_WHITE)


def add_done_stars(fx, frame):
    locs = [(7, 9), (32, 11), (8, 22), (32, 24)]
    for i, (sx, sy) in enumerate(locs):
        phase = (frame + i) % 4
        col = STAR_GOLD if i % 2 == 0 else STAR_GREEN
        if phase in (0, 1):
            put(fx, sx, sy, KI_WHITE)
            put(fx, sx - 1, sy, col)
            put(fx, sx + 1, sy, col)
            put(fx, sx, sy - 1, col)
            put(fx, sx, sy + 1, col)
        elif phase == 2:
            put(fx, sx, sy, col)


def add_idle_zzz(fx, frame):
    y = 5 - (frame % 3)
    x = 30 + (1 if frame == 2 else 0)
    pixels(fx, [
        (x, y), (x + 1, y), (x + 2, y), (x + 3, y),
        (x + 2, y + 1),
        (x + 1, y + 2),
        (x, y + 3), (x + 1, y + 3), (x + 2, y + 3), (x + 3, y + 3),
    ], ZZZ_BLUE)


def render_frame(cid, state, frame):
    outlined = compose_character(cid, state, frame)
    fx = {}
    if state == "working":
        add_working_aura(fx, cid, frame)
    elif state == "blocked":
        add_blocked_alert(fx, frame)
    elif state == "done":
        add_done_stars(fx, frame)
    elif state == "idle":
        add_idle_zzz(fx, frame)

    img = Image.new("RGBA", (GRID, GRID), (0, 0, 0, 0))
    px = img.load()

    # Ground shadow
    for sx in range(13, 27):
        px[sx, 36] = SHADOW_FLOOR
    for sx in range(14, 26):
        px[sx, 37] = SHADOW_FLOOR

    if state == "working":
        for (x, y), col in fx.items():
            px[x, y] = col

    for (x, y), col in outlined.items():
        px[x, y] = col

    for (x, y), col in fx.items():
        if state != "working":
            px[x, y] = col
        elif (x, y) not in outlined and col[3] >= 220:
            px[x, y] = col

    return img.resize((SIZE, SIZE), Image.Resampling.NEAREST)


CHARACTERS = [
    ("jacob", "JACOB (Commander)"),
    ("goku", "GOKU (Tester)"),
    ("gohan", "GOHAN (Research)"),
    ("vegeta", "VEGETA (Facts)"),
    ("sheikh", "SHEIKH (Scholar)"),
    ("shikamaru", "SHIKAMARU (Strategy)"),
    ("kira", "KIRA (Debug)"),
    ("gojo", "GOJO (UI/UX)"),
    ("nanami", "NANAMI (Jobs)"),
    ("trunks", "TRUNKS (Builder)"),
]
STATES = [
    ("working", 130),
    ("blocked", 200),
    ("done", 260),
    ("idle", 420),
]


def main():
    sheet_w = len(STATES) * SIZE + 200
    sheet_h = len(CHARACTERS) * (SIZE + 20) + 40
    sheet = Image.new("RGBA", (sheet_w, sheet_h), hx("#111622"))
    draw = ImageDraw.Draw(sheet)

    for r_idx, (cid, label) in enumerate(CHARACTERS):
        y = 32 + r_idx * (SIZE + 20)
        draw.text((12, y + 48), label, fill=hx("#e2e8f0"))
        for c_idx, (st, ms) in enumerate(STATES):
            frames = [render_frame(cid, st, f) for f in range(4)]
            webp_path = SPRITES_DIR / f"{cid}-{st}.webp"
            frames[0].save(
                webp_path,
                format="WEBP",
                save_all=True,
                append_images=frames[1:],
                duration=ms,
                loop=0,
                lossless=True,
                quality=100,
            )
            x = 190 + c_idx * SIZE
            if r_idx == 0:
                draw.text((x + 28, 8), st.upper(), fill=hx("#94a3b8"))
            sheet.alpha_composite(frames[1], (x, y))

    sheet.save(SPRITES_DIR / "_preview_sheet.png", format="PNG")
    print(f"Generated {len(CHARACTERS) * len(STATES)} lossless animated WebPs.")


if __name__ == "__main__":
    main()
