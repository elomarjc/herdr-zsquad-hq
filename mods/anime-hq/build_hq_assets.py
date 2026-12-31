"""Create borderless RGBA anime character cutouts (animated WebP) and atmospheric HQ scene backdrops."""

from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from rembg import new_session, remove

ARTIFACT_DIR = Path(r"{{USER_HOME}}\.gemini\antigravity-cli\brain\90d79f67-a3a2-4b4e-8530-d63d3fbfe82e")
MOD_DIR = Path(__file__).resolve().parent
SPRITES_DIR = MOD_DIR / "sprites"
SPRITES_DIR.mkdir(parents=True, exist_ok=True)

SHEETS = {
    "jacob": "jacob_working_sheet_v2_1798508546633.jpg",
    "goku": "goku_working_sheet_1798508514793.jpg",
    "gohan": "gohan_working_sheet_1798508509755.jpg",
    "vegeta": "vegeta_scouter_sheet_1798508564349.jpg",
    "sheikh": "sheikh_working_sheet_v2_1798508577443.jpg",
    "shikamaru": "shikamaru_shogi_anim_sheet_1798508560090.jpg",
    "kira": "light_yagami_writing_sheet_1798508566326.jpg",
    "gojo": "gojo_ui_animation_2x2_1798508576820.jpg",
    "nanami": "nanami_office_animation_sheet_1798508561963.jpg",
}
JACOB_IDLE = "jacob_idle_1798508509912.jpg"
TARGET = 180


def slice_quadrants(path: Path) -> list[Image.Image]:
    with Image.open(path) as im:
        rgb = im.convert("RGB")
        w, h = rgb.size
        hw, hh = w // 2, h // 2
        mx = max(4, round(hw * 0.025))
        my = max(4, round(hh * 0.025))
        boxes = [
            (mx, my, hw - mx, hh - my),
            (hw + mx, my, w - mx, hh - my),
            (mx, hh + my, hw - mx, h - my),
            (hw + mx, hh + my, w - mx, h - my),
        ]
        out = []
        for box in boxes:
            crop = rgb.crop(box)
            cw, ch = crop.size
            side = min(cw, ch)
            ox, oy = (cw - side) // 2, (ch - side) // 2
            out.append(crop.crop((ox, oy, ox + side, oy + side)).resize((320, 320), Image.Resampling.LANCZOS))
        return out


def cutout_frame(rgb_img: Image.Image, session, keep_cyan_holo: bool = False, soft_sides: bool = False) -> Image.Image:
    # Run rembg on 320x320 before downscaling to 180x180 for cleaner edges
    cut = remove(rgb_img, session=session).convert("RGBA")
    arr = np.array(cut)
    orig = np.array(rgb_img.convert("RGB"))
    h, w, _ = arr.shape

    if keep_cyan_holo:
        # Preserve glowing cyan holograms (Gojo UI wireframe, Vegeta Scouter readout)
        r = orig[:, :, 0].astype(np.int16)
        g = orig[:, :, 1].astype(np.int16)
        b = orig[:, :, 2].astype(np.int16)
        cyan_glow = ((b - r) > 35) & (g > 110) & (b > 135)
        # Dilate cyan region slightly for glow halo
        glow_mask = cv2.GaussianBlur((cyan_glow.astype(np.float32) * 255.0), (9, 9), 2.5)
        # Blend glowing RGB back where rembg clipped the hologram
        add_alpha = np.clip(glow_mask * 1.15, 0, 235).astype(np.uint8)
        mask_strong = add_alpha > arr[:, :, 3]
        arr[mask_strong, :3] = orig[mask_strong]
        arr[:, :, 3] = np.maximum(arr[:, :, 3], add_alpha)

    alpha = arr[:, :, 3].astype(np.float32)

    # Clean tiny isolated noise specks via largest connected components / morphology
    kernel = np.ones((3, 3), np.uint8)
    alpha_u8 = (alpha > 45).astype(np.uint8) * 255
    alpha_clean = cv2.morphologyEx(alpha_u8, cv2.MORPH_OPEN, kernel)
    alpha = np.minimum(alpha, cv2.GaussianBlur(alpha_clean.astype(np.float32), (3, 3), 0.7))

    # Feather bottom 14px smoothly so seated desks / waistlines blend cleanly onto HQ stage
    ramp = np.linspace(1.0, 0.0, 14, dtype=np.float32)[:, None]
    alpha[h - 14 :, :] *= ramp

    # Feather left/right outer 6px if desk/table extends to edge so there's zero hard box edge
    side_w = 10 if soft_sides else 4
    lramp = np.linspace(0.0, 1.0, side_w, dtype=np.float32)[None, :]
    rramp = np.linspace(1.0, 0.0, side_w, dtype=np.float32)[None, :]
    alpha[:, :side_w] *= lramp
    alpha[:, w - side_w :] *= rramp

    arr[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    return Image.fromarray(arr, mode="RGBA").resize((TARGET, TARGET), Image.Resampling.LANCZOS)


def make_backdrops():
    # 1. Command Bridge Backdrop (360 x 156)
    bw, bh = 360, 156
    y_grad = np.linspace(0, 1, bh)[:, None, None]
    top_col = np.array([15, 21, 34], dtype=np.float32)
    bot_col = np.array([22, 31, 50], dtype=np.float32)
    bridge = (top_col * (1 - y_grad) + bot_col * y_grad)
    bridge_img = Image.fromarray(np.broadcast_to(bridge, (bh, bw, 3)).astype(np.uint8), mode="RGB").convert("RGBA")

    # Subtle spotlight radial behind Jacob (left-center)
    yy, xx = np.mgrid[0:bh, 0:bw]
    dist = np.sqrt(((xx - 68) / 78.0) ** 2 + ((yy - 76) / 68.0) ** 2)
    glow = np.clip(1.0 - dist, 0.0, 1.0) ** 2
    overlay = np.zeros((bh, bw, 4), dtype=np.uint8)
    overlay[:, :, 0] = 59
    overlay[:, :, 1] = 130
    overlay[:, :, 2] = 246
    overlay[:, :, 3] = (glow * 52).astype(np.uint8)
    bridge_img = Image.alpha_composite(bridge_img, Image.fromarray(overlay, mode="RGBA"))

    draw = ImageDraw.Draw(bridge_img)
    # Faint Nordic-tech horizon deck grid & bridge rail
    for gy in (96, 118, 138):
        draw.line([(0, gy), (bw, gy)], fill=(59, 130, 246, 22), width=1)
    draw.line([(0, bh - 2), (bw, bh - 2)], fill=(59, 130, 246, 70), width=2)
    bridge_img.save(SPRITES_DIR / "bg-bridge.png", format="PNG")

    # 2. Training Dojo & War Room Backdrop (360 x 620)
    dw, dh = 360, 620
    dy_grad = np.linspace(0, 1, dh)[:, None, None]
    d_top = np.array([17, 20, 28], dtype=np.float32)
    d_bot = np.array([23, 27, 38], dtype=np.float32)
    dojo = d_top * (1 - dy_grad) + d_bot * dy_grad
    dojo_img = Image.fromarray(np.broadcast_to(dojo, (dh, dw, 3)).astype(np.uint8), mode="RGB").convert("RGBA")

    # Subtle ambient arena spotlights + tactical floor ring
    yy2, xx2 = np.mgrid[0:dh, 0:dw]
    d2 = np.sqrt(((xx2 - dw * 0.5) / 150.0) ** 2 + ((yy2 - 180) / 180.0) ** 2)
    g2 = np.clip(1.0 - d2, 0.0, 1.0) ** 2
    ov2 = np.zeros((dh, dw, 4), dtype=np.uint8)
    ov2[:, :, 0] = 99
    ov2[:, :, 1] = 102
    ov2[:, :, 2] = 241
    ov2[:, :, 3] = (g2 * 24).astype(np.uint8)
    dojo_img = Image.alpha_composite(dojo_img, Image.fromarray(ov2, mode="RGBA"))

    ddraw = ImageDraw.Draw(dojo_img)
    # Subtle dojo floor perspective seams + tactical center ring
    for py in range(110, dh, 72):
        ddraw.line([(0, py), (dw, py)], fill=(255, 255, 255, 9), width=1)
    ddraw.ellipse([54, 150, 306, 236], outline=(148, 163, 184, 22), width=1)
    ddraw.ellipse([86, 164, 274, 222], outline=(245, 158, 11, 20), width=1)
    ddraw.ellipse([54, 370, 306, 456], outline=(148, 163, 184, 20), width=1)
    dojo_img.save(SPRITES_DIR / "bg-dojo.png", format="PNG")
    return bridge_img, dojo_img


def main():
    print("Initializing rembg session...")
    session = new_session()
    bridge_img, dojo_img = make_backdrops()

    preview_rows = []
    for cid, fname in SHEETS.items():
        print(f"Processing {cid}...")
        quads = slice_quadrants(ARTIFACT_DIR / fname)
        keep_holo = cid in ("gojo", "vegeta")
        soft_sides = cid in ("jacob", "sheikh", "gohan", "kira", "shikamaru")
        work_frames = [cutout_frame(q, session, keep_cyan_holo=keep_holo, soft_sides=soft_sides) for q in quads]

        work_out = SPRITES_DIR / f"{cid}-working.webp"
        work_frames[0].save(
            work_out,
            format="WEBP",
            save_all=True,
            append_images=work_frames[1:],
            duration=300,
            loop=0,
            lossless=False,
            quality=92,
            method=4,
        )

        if cid == "jacob":
            with Image.open(ARTIFACT_DIR / JACOB_IDLE) as jim:
                jrgb = jim.convert("RGB")
                jw, jh = jrgb.size
                jside = min(jw, jh)
                jox, joy = (jw - jside) // 2, (jh - jside) // 2
                jcrop = jrgb.crop((jox, joy, jox + jside, joy + jside)).resize((320, 320), Image.Resampling.LANCZOS)
                idle_img = cutout_frame(jcrop, session, soft_sides=True)
        else:
            idle_img = work_frames[0]

        idle_out = SPRITES_DIR / f"{cid}-idle.webp"
        idle_img.save(idle_out, format="WEBP", quality=92, method=4)
        preview_rows.append((cid, idle_img, work_frames[1]))
        print(f"  -> {work_out.name} ({work_out.stat().st_size//1024}KB), {idle_out.name} ({idle_out.stat().st_size//1024}KB)")

    # Composite preview on dark dojo tile so we inspect cutout cleanliness
    pw = 130 + 2 * (TARGET + 20)
    ph = 32 + len(preview_rows) * (TARGET + 12)
    preview = Image.new("RGBA", (pw, ph), (19, 23, 33, 255))
    pdraw = ImageDraw.Draw(preview)
    for idx, (cid, id_im, wf_im) in enumerate(preview_rows):
        y = 24 + idx * (TARGET + 12)
        pdraw.text((14, y + 75), cid.upper(), fill=(226, 232, 240, 255))
        # Subtle glow shadow under cutout just like HQ floor
        pdraw.ellipse([130 + 28, y + TARGET - 26, 130 + TARGET - 28, y + TARGET - 6], fill=(59, 130, 246, 55))
        preview.alpha_composite(id_im, (130, y))
        pdraw.ellipse([130 + TARGET + 20 + 28, y + TARGET - 26, 130 + 2 * TARGET + 20 - 28, y + TARGET - 6], fill=(245, 158, 11, 65))
        preview.alpha_composite(wf_im, (130 + TARGET + 20, y))

    prev_path = SPRITES_DIR / "_cutout_preview.png"
    preview.save(prev_path, format="PNG")
    tot_kb = sum(p.stat().st_size for p in SPRITES_DIR.glob("*.webp")) // 1024
    print(f"Done! WebPs={tot_kb} KB | preview={prev_path}")


if __name__ == "__main__":
    main()
