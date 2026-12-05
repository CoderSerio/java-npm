# The jpm mark

The blue J forms the cup beneath two red wisps of steam. Its crossbar extends to the left like the lip of a test tube, and the steam rises from the middle of that bar. The rounded hook, the open counter of the p and the compact spacing before the black pm are part of the wordmark.

## Assets

- The [vector wordmark](../../assets/brand/jpm.svg) is the master artwork. It switches pm to off-white under `prefers-color-scheme: dark` and exposes the J and steam alone as `#symbol`.
- The [transparent PNG](../../assets/brand/jpm-readme.png) and its [dark-background version](../../assets/brand/jpm-readme-dark.png) keep the original 1565 × 1005 artboard. Both READMEs display them at 264 px wide.
- The [square icon](../../assets/brand/jpm-icon.png) uses the J and steam alone. The product site uses compact PNG exports of the same artwork.

Run `uv run scripts/render-brand.py` from the repository root to regenerate the PNG exports from the SVG. The social card is a 1200 × 630 screenshot of `scripts/social-card.html`.

## Terminal

The welcome screen, creation wizard and doctor display `; jpm` in the terminal's normal foreground. A blue arrow marks the selected action and remains visible with `NO_COLOR` enabled.

The artwork was developed with AI image generation and human design direction, then traced to vector paths.
