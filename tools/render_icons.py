#!/usr/bin/env python3
"""Render the extension icons (PNG) and the editable SVG source.

Usage: python3 tools/render_icons.py
Outputs icons/icon{16,32,48,128}.png and icons/icon.svg next to the
extension manifest. Requires Pillow (pip install pillow).
"""
import os
from PIL import Image, ImageDraw, ImageFont

S, SS = 512, 4
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "icons")

def font(size):
    for path in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
                 "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()

def base(color):
    im = Image.new("RGBA", (S * SS, S * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([16 * SS, 16 * SS, 496 * SS, 496 * SS],
                        radius=104 * SS, fill=color)
    return im, d

def save(im, svg):
    os.makedirs(OUT, exist_ok=True)
    im = im.resize((S, S), Image.LANCZOS)
    for size in (16, 32, 48, 128):
        im.resize((size, size), Image.LANCZOS).save(
            os.path.join(OUT, f"icon{size}.png"))
    with open(os.path.join(OUT, "icon.svg"), "w", encoding="utf-8") as fh:
        fh.write(svg)
    print("Wrote icons to", OUT)

def main():
    # Navy (#142b4a, the popup header) rounded square, white magnifying
    # glass with ascending ranking bars inside the lens.
    im, d = base((20, 43, 74, 255))
    d.ellipse([96 * SS, 84 * SS, 360 * SS, 348 * SS],
              outline=(255, 255, 255, 255), width=44 * SS)
    d.line([330 * SS, 318 * SS, 428 * SS, 416 * SS],
           fill=(255, 255, 255, 255), width=56 * SS)
    for i, (x, h) in enumerate([(170, 50), (218, 90), (266, 130)]):
        color = (52, 199, 123, 255) if i == 2 else (255, 255, 255, 255)
        d.rounded_rectangle([x * SS, (278 - h) * SS, (x + 34) * SS, 278 * SS],
                            radius=8 * SS, fill=color)
    save(im, SVG)

SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect x="16" y="16" width="480" height="480" rx="104" fill="#142b4a"/>
  <circle cx="228" cy="216" r="110" fill="none" stroke="#ffffff" stroke-width="44"/>
  <line x1="330" y1="318" x2="428" y2="416" stroke="#ffffff" stroke-width="56" stroke-linecap="round"/>
  <rect x="170" y="228" width="34" height="50" rx="8" fill="#ffffff"/>
  <rect x="218" y="188" width="34" height="90" rx="8" fill="#ffffff"/>
  <rect x="266" y="148" width="34" height="130" rx="8" fill="#34c77b"/>
</svg>
"""

if __name__ == "__main__":
    main()
