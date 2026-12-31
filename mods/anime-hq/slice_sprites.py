"""Slice generated 2x2 anime animation sheets into crisp 160x160 lossless/high-quality WebPs."""

import shutil
from pathlib import Path
from PIL import Image, ImageDraw

ARTIFACT_DIR = Path(r"{{USER_HOME}}\.gemini\antigravity-cli\brain\90d79f67-a3a2-4b4e-8530-d63d3fbfe82e")
MOD_DIR = Path(__file__).resolve().parent
SPRITES_DIR = MOD_DIR / "sprites"
SPRITES_DIR.mkdir(parents=True, exist_ok=True)
RAW_DIR = MOD_DIR / "raw"
if RAW_DIR.exists():
    shutil.rmtree(RAW_DIR, ignore_errors=True)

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
TARGET_SIZE = 160


def slice_quadrants(path: Path) -> list[Image.Image]:
    with Image.open(path) as im:
        rgb = im.convert("RGB")
        w, h = rgb.size
        hw, hh = w // 2, h // 2
        mx = max(2, round(hw * 0.02))
        my = max(2, round(hh * 0.02))
        boxes = [
            (mx, my, hw - mx, hh - my),
            (hw + mx, my, w - mx, hh - my),
            (mx, hh + my, hw - mx, h - my),
            (hw + mx, hh + my, w - mx, h - my),
        ]
        frames = []
        for box in boxes:
            crop = rgb.crop(box)
            # Center-square crop before resize so framing stays true 1:1
            cw, ch = crop.size
            side = min(cw, ch)
            ox, oy = (cw - side) // 2, (ch - side) // 2
            sq = crop.crop((ox, oy, ox + side, oy + side))
            frames.append(sq.resize((TARGET_SIZE, TARGET_SIZE), Image.Resampling.LANCZOS))
        return frames


def main():
    # Clean all old blocky sprites & preview sheets
    for old in SPRITES_DIR.glob("*.webp"):
        old.unlink()
    for old in SPRITES_DIR.glob("_preview*.png"):
        old.unlink()

    contact_rows = []
    for cid, filename in SHEETS.items():
        src = ARTIFACT_DIR / filename
        if not src.is_file():
            raise FileNotFoundError(f"Missing source sheet: {src}")
        frames = slice_quadrants(src)
        work_out = SPRITES_DIR / f"{cid}-working.webp"
        frames[0].save(
            work_out,
            format="WEBP",
            save_all=True,
            append_images=frames[1:],
            duration=320,
            loop=0,
            quality=90,
            method=4,
        )

        if cid == "jacob":
            with Image.open(ARTIFACT_DIR / JACOB_IDLE) as jim:
                jrgb = jim.convert("RGB")
                jw, jh = jrgb.size
                jside = min(jw, jh)
                jox, joy = (jw - jside) // 2, (jh - jside) // 2
                idle_img = jrgb.crop((jox, joy, jox + jside, joy + jside)).resize(
                    (TARGET_SIZE, TARGET_SIZE), Image.Resampling.LANCZOS
                )
        else:
            idle_img = frames[0]

        idle_out = SPRITES_DIR / f"{cid}-idle.webp"
        idle_img.save(idle_out, format="WEBP", quality=90, method=4)
        contact_rows.append((cid, idle_img, frames[1], frames[3]))
        print(f"[OK] {cid:10s} | work={work_out.stat().st_size//1024}KB | idle={idle_out.stat().st_size//1024}KB")

    # Build v3 contact sheet (idle | working f2 | working f4)
    sheet_w = 130 + 3 * (TARGET_SIZE + 12) + 12
    sheet_h = 36 + len(contact_rows) * (TARGET_SIZE + 16)
    sheet = Image.new("RGB", (sheet_w, sheet_h), (20, 24, 34))
    draw = ImageDraw.Draw(sheet)
    draw.text((140, 10), "IDLE", fill=(180, 190, 210))
    draw.text((140 + TARGET_SIZE + 12, 10), "WORK F2", fill=(180, 190, 210))
    draw.text((140 + 2 * (TARGET_SIZE + 12), 10), "WORK F4", fill=(180, 190, 210))

    for i, (cid, id_im, wf2, wf4) in enumerate(contact_rows):
        y = 32 + i * (TARGET_SIZE + 16)
        draw.text((14, y + 68), cid.upper(), fill=(235, 240, 250))
        sheet.paste(id_im, (130, y))
        sheet.paste(wf2, (130 + TARGET_SIZE + 12, y))
        sheet.paste(wf4, (130 + 2 * (TARGET_SIZE + 12), y))

    contact_path = SPRITES_DIR / "_v3_contact_sheet.png"
    sheet.save(contact_path, format="PNG")
    total_kb = sum(p.stat().st_size for p in SPRITES_DIR.glob("*.webp")) // 1024
    print(f"Total sprites WebP size: {total_kb} KB | contact: {contact_path}")


if __name__ == "__main__":
    main()
