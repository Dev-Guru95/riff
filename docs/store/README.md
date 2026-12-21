# Play Store listing assets

## play-icon-512.png

The Google Play **store listing** icon, 512x512 RGBA.

It is the website's own app icon. `src/app/icon.svg` is the canonical
artwork (the standalone pick in Crisp White on the brand gradient, per
RIFF Brand Guidelines p.8); this PNG is `mobile/assets/images/icon.png`
-- the same artwork at 1024 -- downscaled with LANCZOS.

Verified against a live render of `https://riffartists.com/icon.svg`:
mean channel difference 4.8/255 across an 8x8 grid.

**Full-bleed on purpose.** `icon.svg` bakes in `rx="112"` rounding
because the web serves it unmasked. Play applies its own rounded mask,
so a pre-rounded icon would be clipped twice and show pale corners.

Replaced the pre-rebrand `icon-512.png` (concentric rings on black),
which was still live on the store listing while the app itself already
shipped the new mark. Submitted for review 2026-12-21.
