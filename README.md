# Album Poster Generator

Make minimalist album posters for your wall and print them through [Gelato](https://www.gelato.com).
Search for an album, the app designs the poster, you tweak it, and you download a print-ready PDF.
For personal use.

**Live app:** https://banditbeater200.github.io/album-poster-generator-real/

## What it does

- **Search** iTunes (MusicBrainz is the automatic fallback, or pick it directly). No accounts, no API keys.
- **Poster layout:** square cover, divider, title and artist, 5 colour swatches taken from the cover,
  a numbered tracklist in 1–3 columns that never overflows (the font shrinks or a column is added),
  a footer with release date, length, label and genre, and an optional scannable Spotify code.
- **Templates:** Light, Dark, Colour-match (background taken from the cover, with readable text) and Pure white.
- **Fonts:** 5 open-licence (OFL) pairs, embedded in the PDF.
- **Everything is editable:** title, artist, tracks, date, length, label, genre. *Clean titles* removes
  “(Remastered 2011)” and “- Deluxe Edition”. *Remove “(feat. …)”* is separate.
- **Your own cover:** upload a higher-resolution image to replace the fetched one.
- **Print sizes:** 30×40, 50×70, 70×100 cm, A4, A3, A2, and custom sizes. Bleed (default 3 mm) and a safe margin
  (default 10 mm) are adjustable, and you can preview trim, bleed and safe-area guides.
- **Resolution check:** shows the cover's print resolution in DPI. Green is 200 or more, yellow is 150–199, red is below 150 (prints blurry).
- **Exports:**
  - **PDF** (the file for Gelato): exact size plus bleed, real vector text with embedded fonts, and the cover at its full original resolution.
    It's named like `Daft Punk - Discovery - 50x70cm.pdf`.
  - **JPG / PNG** backup in sRGB, at 300 DPI where the browser can manage it. Phones limit image size, so expect
    about 170 DPI at 50×70 on a phone. The app tells you the DPI it used.
- **Sources panel:** shows which data services respond from your browser.

Covers from iTunes are usually 3000–4000 px, enough for about 200 DPI or more at 50×70 cm.

## Ordering on Gelato

1. Export the **PDF** at the size you want to order (for example 50×70 cm).
2. On gelato.com, open **Posters** (for example *Premium matte paper poster*) and choose the **same size**
   in portrait (*50×70 cm / 20×28″*). Gelato only prints the size you select, so it must match the file.
3. Upload the PDF. The file already includes 3 mm bleed on every side and a trim box, so Gelato can place
   it without scaling. If Gelato's upload page asks for a different bleed, change *Bleed per side* in the
   Design tab and export again.
4. Check the preview Gelato shows: nothing important should be near the edge (everything stays 10 mm or more inside).
5. Order. Frames: pick a framed poster product in the same size, or order the print and frame it yourself.

Tip: look at the DPI badge before ordering. Yellow is fine from normal viewing distance. On red,
upload a larger cover image or choose a smaller size.

## Changing sizes

All size presets live in one file: [`src/config/sizes.ts`](src/config/sizes.ts). Add a line, push, and it deploys.

## For developers

```bash
npm install
npm run dev      # local dev server
npm test         # layout, PDF, DPI and text tests
npm run build
```

Stack: Vite + React + TypeScript. Layout is computed in millimetres by `src/lib/layout.ts` and drawn three
ways: SVG preview, canvas (JPG/PNG) and pdf-lib (PDF). All three use the same font files, measured with fontkit.
GitHub Actions runs the tests on every push and pull request and deploys `main` to GitHub Pages.

Data sources, all free and keyless: iTunes Search API, MusicBrainz (max 1 request/second, which the app respects),
Cover Art Archive, and the unofficial Spotify scannables endpoint. If that endpoint fails, the code is just hidden.

Note: the iTunes search deliberately does **not** send `media=music`. With that parameter, Apple redirects iPhone
browsers to the Music app and the request fails.
