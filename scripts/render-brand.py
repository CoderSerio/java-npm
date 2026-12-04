# /// script
# requires-python = ">=3.12"
# dependencies = ["pillow==13.0.0"]
# ///

"""Export the selected PNG wordmark for GitHub and the product site."""

from base64 import b64encode
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets" / "brand"
SITE = ROOT / "site"

# Artboard coordinates on the approved 1565 × 1005 transparent master.
# The split passes through the transparent gap between the J and the p.
WORDMARK = (196, 62, 1314, 925)
MONOGRAM = (196, 62, 590, 925)
LETTER_START = 590


def main():
    with Image.open(ASSETS / "jpm-readme.png") as source:
        mark = source.convert("RGBA")
    if mark.size != (1565, 1005):
        raise ValueError("Check the export bounds against the new wordmark artboard.")

    dark = mark.copy()
    bounds = (LETTER_START, 0, mark.width, mark.height)
    letters = Image.new("RGBA", (mark.width - LETTER_START, mark.height), "#f3f4f5")
    letters.putalpha(mark.crop(bounds).getchannel("A"))
    dark.paste(letters, bounds)
    dark.save(ASSETS / "jpm-readme-dark.png", optimize=True)

    for artwork, name in [(mark, "wordmark.png"), (dark, "wordmark-dark.png")]:
        wordmark = artwork.crop(WORDMARK)
        wordmark.thumbnail((320, 320), Image.Resampling.LANCZOS)
        wordmark.save(SITE / name, optimize=True)

    icon = ImageOps.pad(mark.crop(MONOGRAM), (512, 512), method=Image.Resampling.LANCZOS)
    icon.save(ASSETS / "jpm-icon.png", optimize=True)
    icon.resize((128, 128), Image.Resampling.LANCZOS).save(SITE / "icon.png", optimize=True)

    # Keep the public SVG URL and its square #symbol usable in offline embeds.
    wordmark_data = b64encode((SITE / "wordmark.png").read_bytes()).decode("ascii")
    icon_data = b64encode((SITE / "icon.png").read_bytes()).decode("ascii")
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 247" role="img" aria-labelledby="title">
  <title id="title">jpm</title>
  <defs>
    <g id="symbol"><image x="-84" width="418" height="418" href="data:image/png;base64,{icon_data}"/></g>
  </defs>
  <image width="320" height="247" href="data:image/png;base64,{wordmark_data}"/>
</svg>
'''
    (ASSETS / "jpm.svg").write_text(svg, encoding="utf-8")


if __name__ == "__main__":
    main()
