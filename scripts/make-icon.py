#!/usr/bin/env python3
"""Generate the plugin storefront icon (stacked project cards + thread line + chat bubble).

Usage:  python3 scripts/make-icon.py            # writes assets/icon-180.png and assets/icon-512.png
Requires Pillow. Geometry is defined on a 180-unit grid and rendered with
supersampling, then downscaled with Lanczos for clean edges.
"""
from pathlib import Path
from PIL import Image, ImageDraw

# ---- parameters (180-unit grid) ----
BG = (38, 41, 48, 255)       # base plate
FG = (240, 242, 246, 255)    # front card + thread line
MID = (120, 128, 142, 255)   # back card
ACC = (110, 168, 254, 255)   # chat bubble
PLATE_RADIUS = 40
CARD_RADIUS = 14
BACK_CARD = (48, 34, 124, 96)
FRONT_CARD = (26, 62, 106, 126)
LINE_Y, LINE_W, LINE_X = 94, 18, (100, 132)
BUBBLE = (140, 94, 22)        # cx, cy, r
SUPER = 2048                  # supersampled canvas size
OUTPUTS = {180: "assets/icon-180.png", 512: "assets/icon-512.png"}


def render(n: int) -> Image.Image:
    k = n / 180
    s = lambda *v: [x * k for x in v]
    fg = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(fg)
    d.rounded_rectangle(s(*BACK_CARD), radius=CARD_RADIUS * k, fill=MID)
    d.rounded_rectangle(s(*FRONT_CARD), radius=CARD_RADIUS * k, fill=FG)
    d.rectangle(s(LINE_X[0], LINE_Y - LINE_W / 2, LINE_X[1], LINE_Y + LINE_W / 2), fill=FG)
    cx, cy, r = BUBBLE
    d.ellipse(s(cx - r, cy - r, cx + r, cy + r), fill=ACC)
    d.polygon(s(cx - r * .75, cy + r * .35, cx - r * 1.05, cy + r * 1.05, cx - r * .1, cy + r * .8), fill=ACC)
    # centre the artwork on the plate
    bb = fg.getbbox()
    dx, dy = round(n / 2 - (bb[0] + bb[2]) / 2), round(n / 2 - (bb[1] + bb[3]) / 2)
    out = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    ImageDraw.Draw(out).rounded_rectangle([0, 0, n - 1, n - 1], radius=PLATE_RADIUS * k, fill=BG)
    out.alpha_composite(fg, (dx, dy))
    return out


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    big = render(SUPER)
    for size, rel in OUTPUTS.items():
        img = big.resize((size, size), Image.LANCZOS)
        img.save(root / rel, optimize=True)
        print(f"wrote {rel} ({size}x{size}, {(root / rel).stat().st_size} bytes)")


if __name__ == "__main__":
    main()
