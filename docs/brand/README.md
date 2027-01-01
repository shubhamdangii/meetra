# Minglos logo guide

[Download the complete brand kit](./Minglos-Brand-Kit.zip) and open **Brand-Guide.html** after extraction. It includes the approved originals, transparent artwork, scalable lettering, a split motion preview, app icons and social artwork.

| Main logo | Header | Small icon |
| :---: | :---: | :---: |
| <img alt="Minglos stacked logo with a seated ticket" src="../../web/public/images/brand/primary.webp" width="184"> | <img alt="Minglos horizontal wordmark" src="../../web/public/images/brand/wordmark.webp" width="232"> | <img alt="Smiling ticket" src="../../web/public/icons/icon-192.png" width="96"> |
| Profile artwork, desktop login and footer | Website navigation and mobile login | Browser, app and search identity |

## How to use the artwork

- Use the blue square original for profile pictures. Check the circular crop before posting. The transparent main logo has a navy outline for placement on light surfaces.
- Use the continuous horizontal lettering where vertical space is limited. Keep the M angled across the i, with the dot in sunflower yellow. Leave at least one dot of space around the mark. Use the background-blue wordmark (#2D65AD, matching the existing header gradient) with the sunflower dot (#FFD23B) on white, including the login screen. Use the light version on blue. Royal blue remains available for the approved mascot backgrounds and illustrations. Two single-colour versions are included.
- The site splits Min and glos for four graphics in order, bowling, music, chess and a candle. Keep the M and i together. Each cycle takes ten seconds. When reduced motion is enabled, the full name stays together.
- The footer uses the seated mark from 1024 px. Narrower layouts keep the compact links. The mobile login is static.
- Use the ticket for small icons. Its expression comes from its mouth. Keep the face free of extra text or details.
- Generic social previews use a wide 1200 x 630 image. Event, city and game pages retain their own artwork when available.

## Colour references

| Royal blue (artwork) | Sunflower | Ink | Warm ivory | Website sapphire (UI) | Background blue (wordmark) |
| --- | --- | --- | --- | --- | --- |
| #173FBB | #FFD23B | #0B2045 | #FFFBEA | #234A85 | #2D65AD |

## Files and maintenance

The kit's **brand** folder contains the master images, **header** contains the wordmark and motion assets, **app** contains the favicon and home-screen sizes, and **social** contains the share images. Keep approved aspect ratios. Use the original logo art without stretching or redrawing it. For accessibility use “Minglos” for a standalone logo, and an empty alt attribute for an image beside equivalent text.

The website uses [optimized brand assets](../../web/public/images/brand/) and [app icons](../../web/public/icons/). Existing file names are retained where other components depend on them. In particular, primary-olive.webp is the transparent seated logo used by the invitation renderer. From web/, run node scripts/make-icons.mjs after changing the approved favicon.svg. The notification badge is a separate monochrome silhouette. The Organization schema references icons/icon-512.png.
