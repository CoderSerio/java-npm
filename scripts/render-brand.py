# /// script
# requires-python = ">=3.12"
# dependencies = ["resvg-py==0.5.0"]
# ///

"""Render the PNG exports of the vector wordmark for GitHub and the product site."""

from pathlib import Path

from resvg_py import svg_to_bytes

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets" / "brand"
SITE = ROOT / "site" / "public"

WORDMARK = "196 62 1118 863"
# The README PNGs keep the original 1565 × 1005 artboard so their display width stays unchanged.
ARTBOARD = "0 0 1565 1005"
# A square around the J and steam (x 213–583, y 79–909).
MONOGRAM = "-33.5 62 863 863"
LIGHT_LETTERS, DARK_LETTERS = 'fill="#100e11"', 'fill="#f3f4f5"'


def render(svg, view_box, width, height, target):
    framed = svg.replace(f'viewBox="{WORDMARK}"', f'viewBox="{view_box}"', 1)
    target.write_bytes(bytes(svg_to_bytes(svg_string=framed, width=width, height=height)))


def main():
    light = (ASSETS / "jpm.svg").read_text(encoding="utf-8")
    if f'viewBox="{WORDMARK}"' not in light or LIGHT_LETTERS not in light:
        raise ValueError("Check the export bounds and letter color against jpm.svg.")
    dark = light.replace(LIGHT_LETTERS, DARK_LETTERS)
    symbol = "\n".join(line for line in light.splitlines() if 'class="pm"' not in line)

    render(light, ARTBOARD, 1565, 1005, ASSETS / "jpm-readme.png")
    render(dark, ARTBOARD, 1565, 1005, ASSETS / "jpm-readme-dark.png")
    render(light, WORDMARK, 640, 494, SITE / "wordmark.png")
    render(dark, WORDMARK, 640, 494, SITE / "wordmark-dark.png")
    render(symbol, MONOGRAM, 512, 512, ASSETS / "jpm-icon.png")
    render(symbol, MONOGRAM, 128, 128, SITE / "icon.png")


if __name__ == "__main__":
    main()
