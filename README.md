# Album Poster Generator

Make minimalist album posters for your wall and print them through [Gelato](https://www.gelato.com).
Search for an album, the app designs the poster, you tweak it, and you download a print-ready PDF.
For personal use.

**Live app:** https://banditbeater200.github.io/album-poster-generator-real/

## What it does

- **Search** iTunes (MusicBrainz is the automatic fallback, or pick it directly). No accounts, no API keys.
- **Spotify-style posters:** cover art with a matching background, numbered tracklist (a second column is added and
  the text shrinks when needed, so it never overflows), artist and title, release date, running time, Spotify bars or
  a scannable code, and 5 colour blocks taken from the cover.
- **Five poster types:** Blurred cover, Full image, Fade, Solid colour and Gallery. Switch any time without losing other settings.
  Pick a background colour from the cover, round the cover's corners or add a soft shadow.
- **Fonts:** 11 open-licence (OFL) pairs, embedded in the PDF.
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

### Posters for a whole wall

- **My posters:** every album you pick is saved automatically on your device (covers included, even ones you
  uploaded). Open any of them again later.
- **Add many at once:** on *My posters*, search and tap as many albums as you like. They load one after another.
- **Series style:** in *Design → Saved styles*, save the current poster type, fonts, size and margins under a name
  (for example "Living room"). Use it on one poster, or select several posters in *My posters* and press *Apply style*.
- **Download all:** select posters in *My posters* and download all their PDFs as one ZIP file. They are made one
  at a time, so it works on a phone too.
- **Wall preview:** see your posters side by side at their real sizes on a 3 m wall (change the width and gaps,
  and reorder them with the arrows).
- **Backup file:** *My posters → Save backup file* saves every poster and style in one file; *Load backup file*
  brings them back, on the same or another device.

### Password

The site shows a password screen when a password is set. To set or change it: on GitHub open the repository's
**Settings → Secrets and variables → Actions**, and create (or update) the secret **`SITE_PASSWORD`**. Then run the
*Test and deploy* workflow again (Actions tab → the latest run → *Re-run all jobs*), or merge any change.
Only a scrambled version (hash) of the password ends up on the website. Tick *Remember this device* to unlock once
per device; *Lock* in the top corner locks it again. Note: this is a simple lock for a free static website. It keeps
casual visitors out, but it is not bank-level security. Nothing private is stored on the site itself: your posters
stay on your own devices.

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
