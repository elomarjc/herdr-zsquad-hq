"""Paint an atmospheric, cozy 2D 3/4-view anime Dojo-Office interior (360x760) for Z-SQUAD HQ."""

from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SPRITES_DIR = Path(__file__).resolve().parent / "sprites"
SPRITES_DIR.mkdir(parents=True, exist_ok=True)

W, H = 360, 760


def radial_glow(canvas: Image.Image, cx: int, cy: int, rx: float, ry: float, rgb: tuple[int, int, int], max_a: int):
    yy, xx = np.mgrid[0:H, 0:W]
    d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    falloff = np.clip(1.0 - d, 0.0, 1.0) ** 2
    ov = np.zeros((H, W, 4), dtype=np.uint8)
    ov[:, :, 0] = rgb[0]
    ov[:, :, 1] = rgb[1]
    ov[:, :, 2] = rgb[2]
    ov[:, :, 3] = (falloff * max_a).astype(np.uint8)
    return Image.alpha_composite(canvas, Image.fromarray(ov, mode="RGBA"))


def main():
    rng = np.random.default_rng(42)

    # 1. Warm dark oak hardwood floor planks (y: 96..H)
    base = np.zeros((H, W, 3), dtype=np.float32)
    base[:, :] = [27, 25, 24]
    plank_w = 24
    for x0 in range(0, W, plank_w):
        shade = rng.integers(-3, 4)
        base[96:, x0 : x0 + plank_w] += shade
        # Subtle plank seam
        base[96:, x0] -= 6
        # Staggered horizontal plank joints
        offset = ((x0 // plank_w) % 3) * 32
        for yj in range(110 + offset, H, 96):
            if yj < H:
                base[yj, x0 : min(W, x0 + plank_w)] -= 6

    # Top wall dark timber paneling (y: 0..96)
    base[:96, :] = [24, 24, 30]
    for wx in range(0, W, 36):
        base[10:92, wx] -= 4

    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), mode="RGB").convert("RGBA")
    d = ImageDraw.Draw(img)

    # Baseboard & wall cast shadow
    d.rectangle([0, 90, W, 96], fill=(42, 36, 32, 255))
    d.rectangle([0, 96, W, 104], fill=(10, 10, 14, 110))

    # --- Top Wall Features ---
    # 1) Shoji Moonlight Window (upper-left)
    d.rectangle([18, 12, 98, 78], fill=(38, 54, 82, 255), outline=(66, 52, 42, 255), width=3)
    for lx in (44, 71):
        d.line([(lx, 14), (lx, 76)], fill=(66, 52, 42, 255), width=2)
    for ly in (34, 56):
        d.line([(20, ly), (96, ly)], fill=(66, 52, 42, 255), width=2)
    img = radial_glow(img, 58, 46, 95, 75, (96, 165, 250), 34)
    d = ImageDraw.Draw(img)

    # 2) Hanging Dojo Scroll (center top wall)
    d.rectangle([156, 10, 204, 13], fill=(92, 68, 46, 255))
    d.rectangle([160, 13, 200, 74], fill=(214, 202, 182, 255), outline=(88, 72, 56, 255), width=1)
    d.rectangle([156, 74, 204, 78], fill=(92, 68, 46, 255))
    # Abstract martial dojo calligraphy brushstrokes on scroll
    d.line([(170, 24), (190, 22)], fill=(38, 34, 32, 230), width=3)
    d.line([(180, 18), (180, 56)], fill=(38, 34, 32, 230), width=3)
    d.line([(172, 34), (188, 34)], fill=(38, 34, 32, 220), width=2)
    d.line([(173, 44), (187, 42)], fill=(38, 34, 32, 220), width=2)
    d.rectangle([183, 60, 191, 68], fill=(185, 56, 48, 220))  # red hanko seal stamp!

    # 3) Wall-Mounted Tech Status Screen (upper-right)
    d.rounded_rectangle([244, 14, 342, 66], radius=4, fill=(14, 22, 36, 255), outline=(58, 70, 92, 255), width=2)
    d.rectangle([252, 24, 290, 28], fill=(56, 189, 248, 200))
    d.rectangle([252, 33, 320, 36], fill=(99, 102, 241, 160))
    d.rectangle([252, 42, 304, 45], fill=(245, 158, 11, 175))
    d.rectangle([252, 51, 282, 54], fill=(34, 197, 94, 175))
    img = radial_glow(img, 293, 40, 80, 52, (56, 189, 248), 26)
    d = ImageDraw.Draw(img)

    # --- Zone A (Upper-Left): Library Bookshelf + Study Desk ---
    # Bookshelf tucked against upper-left wall
    d.rectangle([16, 82, 128, 134], fill=(48, 35, 26, 255), outline=(28, 20, 15, 255), width=2)
    for sy in (100, 118):
        d.rectangle([20, sy, 124, sy + 3], fill=(34, 24, 18, 255))
    book_cols = [(168, 68, 58), (64, 122, 168), (196, 148, 62), (72, 142, 98), (138, 92, 158), (186, 108, 64)]
    for sy in (86, 104):
        bx = 22
        while bx < 120:
            bw = int(rng.integers(5, 9))
            col = book_cols[int(rng.integers(0, len(book_cols)))]
            d.rectangle([bx, sy, min(122, bx + bw - 1), sy + 13], fill=col)
            bx += bw

    # Study desk (upper-left)
    d.rounded_rectangle([24, 184, 138, 224], radius=5, fill=(68, 48, 34, 255), outline=(36, 24, 16, 255), width=2)
    d.rectangle([28, 188, 134, 192], fill=(86, 62, 44, 255))
    # Open book + warm desk lamp
    d.rectangle([52, 196, 88, 214], fill=(224, 212, 188, 255), outline=(92, 62, 40, 255))
    d.line([(70, 196), (70, 214)], fill=(120, 105, 88, 255), width=1)
    d.ellipse([28, 188, 42, 200], fill=(245, 186, 82, 255), outline=(140, 96, 36, 255))
    img = radial_glow(img, 42, 198, 84, 68, (245, 158, 11), 36)
    d = ImageDraw.Draw(img)

    # --- Zone B (Upper-Right): Commander Jacob's Dual-Monitor PC Station ---
    d.rounded_rectangle([216, 174, 342, 220], radius=5, fill=(52, 42, 36, 255), outline=(28, 22, 18, 255), width=2)
    # Dual monitors
    d.polygon([(228, 166), (272, 158), (272, 182), (228, 186)], fill=(22, 36, 58, 255), outline=(72, 84, 104, 255))
    d.polygon([(276, 158), (320, 166), (320, 186), (276, 182)], fill=(22, 36, 58, 255), outline=(72, 84, 104, 255))
    # Code lines on monitors
    d.line([(234, 169), (264, 165)], fill=(96, 165, 250, 220), width=2)
    d.line([(234, 175), (258, 172)], fill=(56, 189, 248, 180), width=2)
    d.line([(284, 165), (312, 169)], fill=(96, 165, 250, 220), width=2)
    d.line([(284, 172), (306, 175)], fill=(245, 158, 11, 180), width=2)
    # Keyboard + mug + mini bonsai
    d.rectangle([252, 194, 298, 206], fill=(24, 28, 36, 255), outline=(58, 66, 82, 255))
    d.ellipse([306, 194, 316, 204], fill=(92, 64, 48, 255))
    d.ellipse([322, 182, 336, 196], fill=(56, 118, 64, 255))
    d.rectangle([326, 196, 333, 203], fill=(138, 86, 58, 255))
    img = radial_glow(img, 274, 178, 86, 68, (59, 130, 246), 34)
    d = ImageDraw.Draw(img)

    # --- Zone C (Center): Woven Tatami Sparring & Training Mat ---
    mx0, my0, mx1, my1 = 44, 296, 316, 466
    # Outer wood frame + soft drop shadow
    d.rounded_rectangle([mx0 - 3, my0 + 4, mx1 + 3, my1 + 6], radius=8, fill=(8, 8, 12, 110))
    d.rounded_rectangle([mx0, my0, mx1, my1], radius=6, fill=(44, 54, 42, 255), outline=(72, 52, 36, 255), width=4)
    # Subtle woven straw pattern inside tatami
    for ty in range(my0 + 6, my1 - 6, 4):
        col = (50, 62, 46, 255) if (ty // 4) % 2 == 0 else (40, 50, 38, 255)
        d.line([(mx0 + 6, ty), (mx1 - 6, ty)], fill=col, width=1)
    # Traditional tatami panel dividers
    mid_x = (mx0 + mx1) // 2
    mid_y = (my0 + my1) // 2
    d.line([(mid_x, my0 + 4), (mid_x, my1 - 4)], fill=(28, 34, 26, 220), width=2)
    d.line([(mx0 + 4, mid_y), (mx1 - 4, mid_y)], fill=(28, 34, 26, 220), width=2)
    # Center sparring emblem circle on tatami
    d.ellipse([mid_x - 36, mid_y - 24, mid_x + 36, mid_y + 24], outline=(196, 152, 74, 52), width=2)
    # Wooden training staff rack along left tatami edge
    d.rectangle([16, 346, 28, 418], fill=(64, 46, 32, 255), outline=(34, 22, 16, 255))
    d.line([(20, 336), (20, 428)], fill=(124, 92, 62, 255), width=3)
    d.line([(25, 340), (25, 424)], fill=(104, 78, 52, 255), width=2)

    # --- Zone D (Lower-Left): Cozy Tea & Coffee Lounge ---
    # Soft woven dark area rug
    d.rounded_rectangle([18, 524, 158, 636], radius=10, fill=(38, 34, 44, 255), outline=(88, 72, 92, 140), width=2)
    # Low wooden tea table (chabudai)
    d.rounded_rectangle([46, 562, 128, 602], radius=6, fill=(76, 52, 36, 255), outline=(38, 26, 18, 255), width=2)
    # Ceramic teapot + two mugs
    d.ellipse([80, 574, 96, 588], fill=(56, 120, 114, 255), outline=(28, 62, 60, 255))
    d.ellipse([60, 578, 70, 588], fill=(216, 206, 192, 255))
    d.ellipse([104, 576, 114, 586], fill=(216, 206, 192, 255))
    # Floor cushions (zabuton)
    d.rounded_rectangle([68, 536, 106, 554], radius=5, fill=(92, 48, 52, 255), outline=(48, 24, 26, 255))
    d.rounded_rectangle([68, 608, 106, 626], radius=5, fill=(52, 74, 96, 255), outline=(28, 40, 54, 255))
    # Warm glowing paper floor lantern
    d.rounded_rectangle([24, 530, 42, 552], radius=4, fill=(252, 211, 124, 240), outline=(120, 82, 38, 255))
    img = radial_glow(img, 34, 542, 78, 66, (251, 191, 36), 34)
    d = ImageDraw.Draw(img)

    # --- Zone E (Lower-Right): Second Tech PC Workstation ---
    d.rounded_rectangle([210, 548, 342, 598], radius=5, fill=(46, 48, 58, 255), outline=(24, 26, 34, 255), width=2)
    # Wide glowing PC monitor + keyboard + warm lamp
    d.rectangle([238, 524, 314, 554], fill=(20, 32, 52, 255), outline=(74, 86, 108, 255), width=2)
    d.line([(246, 534), (298, 534)], fill=(56, 189, 248, 220), width=2)
    d.line([(246, 542), (288, 542)], fill=(168, 85, 247, 190), width=2)
    d.rectangle([248, 566, 304, 580], fill=(22, 26, 34, 255), outline=(56, 64, 78, 255))
    d.ellipse([320, 554, 334, 566], fill=(245, 186, 82, 255), outline=(120, 82, 36, 255))
    img = radial_glow(img, 276, 548, 86, 70, (56, 189, 248), 30)

    # Soft overall vignette framing edge
    yy3, xx3 = np.mgrid[0:H, 0:W]
    vx = np.abs((xx3 - W / 2) / (W / 2))
    vy = np.abs((yy3 - H / 2) / (H / 2))
    vig = np.clip(np.maximum(vx, vy) - 0.72, 0, 1) * 0.6
    arr = np.array(img).astype(np.float32)
    arr[:, :, :3] *= (1.0 - vig[:, :, None])
    out = Image.fromarray(np.clip(arr[:, :, :3], 0, 255).astype(np.uint8))

    dest = SPRITES_DIR / "room-dojo-office.png"
    out.save(dest, format="PNG", optimize=True)
    print(f"Saved illustrated Dojo-Office room ({dest.stat().st_size // 1024} KB) -> {dest}")


if __name__ == "__main__":
    main()
