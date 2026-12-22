import type { ReactNode } from 'react';

interface Section {
  id: string;
  title: string;
  body: ReactNode;
}

/** Tappable label that looks like the button it describes */
const B = ({ children }: { children: ReactNode }) => <span className="g-btn">{children}</span>;

const SECTIONS: Section[] = [
  {
    id: 'start',
    title: 'Your first poster in one minute',
    body: (
      <ol>
        <li>
          Tap <B>Poster</B> at the top.
        </li>
        <li>
          Type an artist and album in the search box, for example <em>Daft Punk Discovery</em>, and tap <B>Search</B>. Only albums
          and EPs are listed; turn on <B>Show singles too</B> to find singles.
        </li>
        <li>
          Tap the right album in the list (the year and number of tracks help you pick the normal version over a deluxe
          one). The poster appears with the cover, tracklist and colours filled in. Nothing found? Use fewer words, or tap{' '}
          <B>MusicBrainz only</B> under the search box.
        </li>
        <li>
          Under <B>Design</B>, pick a poster type, a font and a size.
        </li>
        <li>
          Check the coloured box under the poster (the <em>DPI</em> check). Green or yellow is fine to print.
        </li>
        <li>
          Tap <B>Export</B> → <B>Download PDF for Gelato</B>. That file is what you upload to Gelato.
        </li>
      </ol>
    ),
  },
  {
    id: 'spotify',
    title: 'Make a poster, step by step',
    body: (
      <>
        <p>
          The popular “Spotify poster” look: the artwork fills the whole poster, the tracklist sits bottom left, the
          artist and album title bottom right, with the date, running time, a Spotify logo with sound-wave bars and five
          colour blocks from the cover.
        </p>
        <h4>Make one</h4>
        <ol>
          <li>
            Search for the album and tap it (or open a poster from <B>My posters</B>).
          </li>
          <li>
            Open the <B>Design</B> tab. At the top, under <em>Poster type</em>, tap one of the five pictures (see below).{' '}
            <B>Blurred cover</B> is a safe start for any album. You can switch any time: your other settings stay.
          </li>
          <li>
            Leave <strong>Text colours</strong> on <B>Auto</B>, or tap one of the five cover colours next to Title,
            Date &amp; time, Tracklist or Spotify bars to choose it yourself.
          </li>
          <li>
            Pick a font. <em>Montserrat — geometric</em> gives the classic look.
          </li>
          <li>
            Check the DPI box under the poster. If it’s yellow or red, press <B>✨ Upscale with AI</B> near the top
            of the Design tab.
          </li>
          <li>
            Download the PDF in <B>Export</B>.
          </li>
        </ol>
        <h4>Poster type: which one to use</h4>
        <ul>
          <li>
            <B>Blurred cover</B>: the cover on top, with a soft blurred copy of itself filling the rest. Works for every
            album, like the wallpaper or starfield look.
          </li>
          <li>
            <B>Full image</B>: the cover alone fills the whole poster, text on top of the picture. Best when the cover
            has calm space at the bottom (sky, a wall, a plain colour), like a photo of someone on a swing against the
            sky.
          </li>
          <li>
            <B>Fade</B>: the cover runs edge to edge across the top and its bottom melts smoothly into a solid colour.
          </li>
          <li>
            <B>Solid colour</B>: the cover on a plain colour picked from its own edge.
          </li>
          <li>
            <B>Gallery</B>: artist and date on top, a strip of the cover’s colours under it, a wide heavy title, a small tracklist and
            the band members. The names are looked up for you; change them in <B>Edit</B>, under Band members. For a plain page instead
            of the blurred cover, tap White or a cover colour next to Background.
          </li>
        </ul>
        <p>
          <strong>Darken background</strong> (0–70 %) makes the background darker so light text stands out. With{' '}
          <em>Full image</em> it softly darkens only the area behind the text. Raise it if the tracklist is hard to
          read; set it to 0 for bright, airy covers.
        </p>
        <h4>Arrange: move the parts</h4>
        <ul>
          <li>
            <strong>Cover size</strong> (50–100 %) makes the square cover smaller. Then pick where it sits:{' '}
            <B>Normal</B>, <B>Top</B>, <B>Middle</B> or <B>Low</B>. This works with <em>Blurred cover</em> and{' '}
            <em>Solid colour</em>; Full image and Fade always fill the top.
          </li>
          <li>
            <strong>Tracklist on the right</strong> swaps the sides: tracklist right, title and bars left.
          </li>
        </ul>
        <h4>Text: font, size, capitals, alignment</h4>
        <ul>
          <li>
            <strong>Title &amp; artist font</strong>: pick a different font just for the big text (for example{' '}
            <em>Bebas</em> or <em>Anton</em> for a bold, tall look). <em>Same as Fonts below</em> keeps the normal one.
          </li>
          <li>
            Three size sliders: <strong>Title &amp; artist</strong>, <strong>Tracklist</strong> and{' '}
            <strong>Date &amp; time</strong>. If you make something too big, the poster shrinks it just enough to fit, so
            nothing ever runs off the page or overlaps.
          </li>
          <li>
            <strong>CAPITALS</strong> switches turn the title and artist, or the tracklist, into capital letters.
          </li>
          <li>
            <B>Align right</B> (like Spotify) or <B>Align left</B> for the title, date, bars and colour blocks.
          </li>
          <li>
            <B>Reset arrange &amp; text</B> puts all of these back to normal.
          </li>
          <li>
            Like your look? Save it in <em>Saved styles</em> near the top of Design. All of these settings are saved with it.
          </li>
        </ul>
        <h4>Background, corners and shadow</h4>
        <ul>
          <li>
            <strong>Background</strong>: tap one of the cover’s own colours to use it behind the text. Good for dark covers. Works with
            every type except Full image.
          </li>
          <li>
            <strong>Square, Soft or Round</strong> corners and <strong>Shadow behind the cover</strong>: for Blurred cover and Solid colour.
          </li>
          <li>
            <strong>Big album title</strong> puts the album first with the artist smaller beneath it. <strong>Same size</strong> gives both the same size.
          </li>
        </ul>
        <h4>Text colours</h4>
        <ul>
          <li>
            <B>Auto</B> picks a colour from the cover that’s easy to read on the background, so a yellow title on a dark
            starfield, or cream text on blue sky.
          </li>
          <li>
            Tap a colour chip to use that cover colour instead, or the small colour box for any colour you like.
          </li>
          <li>
            Title, Date &amp; time, Tracklist and Spotify bars can each have their own colour. Two colours (for
            example a bright title, white details) usually looks best.
          </li>
        </ul>
        <h4>Spotify logo and bars</h4>
        <p>
          While the <em>Spotify logo &amp; bars</em> switch is on, choose:
        </p>
        <ul>
          <li>
            <B>Bars</B>: the Spotify logo with a sound-wave pattern, for the look only. It can’t be scanned.
          </li>
          <li>
            <B>Scannable code</B>: a real Spotify code that opens the album when scanned in the Spotify app. Paste the
            album’s Spotify link in <B>Edit</B> first (in Spotify: ⋯ → Share → Copy link).
          </li>
          <li>
            To hide the logo completely, switch off <B>Spotify logo &amp; bars</B> under <em>Show</em>.
          </li>
        </ul>
        <h4>Turn parts on or off</h4>
        <p>
          In the <em>Adjust</em> box, under <em>Show</em>, each part has its own switch: <B>Tracklist</B>, <B>Artist</B>,{' '}
          <B>Release date</B>, <B>Running time</B>, <B>Spotify logo &amp; bars</B> and <B>Colour blocks</B>. Switch
          off what you don’t want; the rest moves to fill the space neatly.
        </p>
        <h4>Extras (at the bottom of the Design tab, work with every type)</h4>
        <ul>
          <li>
            <strong>Parental Advisory badge</strong>: switch it on for explicit albums and pick <B>Top left</B>, <B>Top right</B>,{' '}
            <B>Bottom left</B> or <B>Bottom right</B>. If it would cover text there, it moves to another corner or gets
            smaller by itself.
          </li>
          <li>
            <strong>Texture</strong>: switch on and pick <em>Paper</em>, <em>Film grain</em>, <em>Grunge</em> or{' '}
            <em>Dust &amp; scratches</em>, then set the <em>Strength</em>. Grunge with a dark red cover gives the worn,
            cracked look; Film grain at low strength adds a subtle print feel.
          </li>
          <li>
            <strong>Sticker / logo</strong>: switch on, tap <B>Upload PNG</B> and pick an image, for example the
            artist’s logo. Move it with the sliders or the corner buttons and set its size. A PNG with a transparent
            background looks best.
          </li>
        </ul>
        <h4>Tips for a great result</h4>
        <ul>
          <li>
            In <B>Edit</B>, turn on <em>Clean titles</em> and <em>Remove “(feat. …)”</em> so the tracklist stays short and
            tidy.
          </li>
          <li>Long albums automatically go into two tracklist columns.</li>
          <li>
            The date is shown like “August 28, 2026” and the running time like 51:02 or 2:14:13. You can change both
            in <B>Edit</B>.
          </li>
          <li>
            Making a set? Save the look in <em>Saved styles</em> (near the top of the Design tab) and apply it to other posters in{' '}
            <B>My posters</B>.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'design',
    title: 'Design tab: the look of the poster',
    body: (
      <>
        <h4>✨ Upscale with AI (make the cover sharper)</h4>
        <p>
          Near the top of the Design tab. If the cover is too small for the poster size, press{' '}
          <B>✨ Upscale with AI</B>. A free AI on your own device makes the image up to 4 times bigger and adds real
          detail, so the DPI check goes up (often from red to green).
        </p>
        <ul>
          <li>It takes a few seconds to a minute on a computer, longer on a phone. You can press Cancel any time.</li>
          <li>The first time, it downloads the AI (about 3 MB). After that it’s quick to start.</li>
          <li>Phones get a smaller result (up to 4096 px) so they don’t run out of memory. For the biggest result, use a computer.</li>
          <li>The sharper cover is saved with the poster and used in every PDF, PNG and ZIP.</li>
          <li>If the cover is already big enough it says “Not needed”.</li>
        </ul>
        <h4>Poster type</h4>
        <p>
          Five small pictures made from your own cover: <B>Blurred cover</B>, <B>Full image</B>, <B>Fade</B>,{' '}
          <B>Solid colour</B> and <B>Gallery</B>. Tap one to switch; your colours and sizes stay the same. Gallery brings its own wide font;
          you can pick another one afterwards.
        </p>
        <h4>Fonts</h4>
        <p>
          13 font pairs, from clean and modern to classic serif, bold poster capitals, typewriter and rounded. Each button
          shows the font itself. They are all free fonts and are built into the PDF.
        </p>
        <h4>Size</h4>
        <p>
          30×40, 50×70, 70×100 cm, A4, A3, A2, or <em>Custom size…</em> (width and height in cm, 10 to 200). The poster
          adapts to any size, and the tracklist never runs off the poster: it gets smaller or splits into columns.
        </p>
        <h4>The DPI check (sharpness)</h4>
        <p>It tells you how sharp the cover will print at the chosen size:</p>
        <ul>
          <li>
            <span className="g-dot good" /> <strong>Green, 200 or more</strong>: sharp.
          </li>
          <li>
            <span className="g-dot ok" /> <strong>Yellow, 150–199</strong>: fine from normal viewing distance.
          </li>
          <li>
            <span className="g-dot bad" /> <strong>Red, under 150</strong>: will look blurry. Press <B>✨ Upscale with AI</B>,
            pick a smaller size, or upload a bigger cover image (Edit tab).
          </li>
        </ul>
        <h4>Print margins</h4>
        <ul>
          <li>
            <strong>Bleed per side</strong> (normally 3 mm): extra background around the edge that the printer cuts off,
            so no white line is left after cutting. Keep 3 unless Gelato asks for something else.
          </li>
          <li>
            <strong>Safe margin</strong> (normally 10 mm): text and the cover stay at least this far inside the edge.
          </li>
          <li>
            <strong>Show guides</strong> draws the cut line, bleed and safe area on the preview only. They are never printed.
          </li>
        </ul>
        <h4>Saved styles</h4>
        <p>
          To keep a look you like, type a name in <B>Saved styles</B> (for example <em>Living room</em>) and tap <B>Save</B>:
          that keeps the poster type, colours, fonts, size, margins and title options. Your saved styles then appear in every
          style list, so you can also apply one to many posters at once in <B>My posters</B>.
        </p>
      </>
    ),
  },
  {
    id: 'edit',
    title: 'Edit tab: change any text',
    body: (
      <ul>
        <li>Everything filled in automatically can be changed: title, artist, tracks, date, length, label and genre.</li>
        <li>Empty a field to leave it off the poster.</li>
        <li>
          <strong>Tracks</strong>: one per line. Add a length at the end if you like, e.g. <em>One More Time 5:20</em>.
        </li>
        <li>
          <strong>Clean titles</strong> removes extras like “(Remastered 2011)” and “- Deluxe Edition”.{' '}
          <strong>Remove “(feat. …)”</strong> drops guest artists from track names. <strong>Show track lengths</strong> adds
          the times.
        </li>
        <li>
          <strong>Length</strong>: leave empty to add up the track lengths automatically.
        </li>
        <li>
          <strong>Spotify album link</strong> (optional): paste a link from the Spotify app (Share → Copy link) to add a
          scannable Spotify code at the bottom. If Spotify doesn’t send a code, it’s simply left off.
        </li>
        <li>
          <strong>Your own cover image</strong>: pick a JPG or PNG from your phone or computer to replace the cover. Use the
          biggest, squarest image you have. The DPI check updates straight away.
        </li>
      </ul>
    ),
  },
  {
    id: 'export',
    title: 'Download and print on Gelato',
    body: (
      <>
        <ul>
          <li>
            <B>Download PDF for Gelato</B> (Export tab): the print file. It is exactly your size plus the bleed, with sharp
            text and the cover at full quality. It’s named like <em>Daft Punk - Discovery - 50x70cm.pdf</em>.
          </li>
          <li>
            <B>JPG</B> / <B>PNG</B>: picture copies for sharing. Phones can only make smaller pictures, so always print from
            the PDF.
          </li>
          <li>
            Where downloads go: on iPhone, the <em>Files</em> app → <em>Downloads</em>. On Android, the <em>Downloads</em> folder.
            On a computer, your Downloads folder.
          </li>
        </ul>
        <h4>Ordering the print</h4>
        <ol>
          <li>Download the PDF at the size you want (for example 50×70 cm).</li>
          <li>
            On gelato.com, open <em>Posters</em> (for example a matte paper poster) and pick the <strong>same size</strong>,
            <strong> portrait</strong>. The size must match the file.
          </li>
          <li>Upload the PDF. It already has the 3 mm bleed and the cut line built in.</li>
          <li>Check Gelato’s preview: nothing important should touch the edge.</li>
          <li>For a frame, pick a framed poster in the same size, or frame the print yourself.</li>
          <li>
            If Gelato asks for a different bleed, change <em>Bleed per side</em> in Design and download the PDF again.
          </li>
        </ol>
      </>
    ),
  },
  {
    id: 'posters',
    title: 'My posters: many posters at once',
    body: (
      <>
        <ul>
          <li>Every poster is saved automatically while you work. Tap <B>Open</B> to keep working on one.</li>
          <li>
            <B>+ New poster</B> starts an empty one.
          </li>
          <li>
            <strong>Add many albums</strong>: search at the top of My posters and tap as many results as you like (they get
            a ✓). They load one after another. Choose <em>Style for new posters</em> first to give them all the same look.
          </li>
          <li>Tick the boxes next to posters (or <em>Select all</em>), then:</li>
        </ul>
        <ul>
          <li>
            <B>Download … PDFs as ZIP</B>: one PDF per poster in one ZIP file. They are made one by one, so give it a moment
            (you can cancel).
          </li>
          <li>
            <B>Apply style</B>: give all ticked posters a poster type or one of your saved styles.
          </li>
          <li>
            <B>Delete selected</B>: removes them from this device (asks first).
          </li>
        </ul>
        <h4>Backup and other devices</h4>
        <p>
          Posters are saved in this browser. To see them on your other devices too, connect GitHub under{' '}
          <B>Sync between your devices</B> in My posters. For every other device, tap <B>Connect another device</B> there and scan the code with its camera. After
          that everything syncs by itself.
          To move or keep them safe: <B>Save backup file</B> on one device, then <B>Load backup file</B> on the other.
          Clearing your browser data deletes saved posters, so save a backup now and then.
        </p>
      </>
    ),
  },
  {
    id: 'mockups',
    title: 'Mockups: see a poster framed in a room',
    body: (
      <>
        <ol>
          <li>Save at least one poster (posters save themselves as you make them).</li>
          <li>
            Open <strong>Mockups</strong> at the top. The big picture shows the room you picked with your poster in it.
          </li>
          <li>
            Under <strong>Rooms</strong>, tap a room. <em>One poster</em> shows rooms with a single frame;{' '}
            <em>Several</em> shows rooms with 2, 3 or 4 frames.
          </li>
          <li>
            Pick which poster goes in each frame with the <strong>Poster</strong> (or <strong>Frame 1, 2…</strong>) boxes. The
            poster open in the editor is listed first.
          </li>
          <li>
            Tap <strong>Download picture (JPG)</strong> to save it (1800 × 1800 px), ready to share or post.
          </li>
        </ol>
        <p>
          <strong>When the frame’s shape differs</strong> from your poster’s: <em>Whole poster</em> shows all of it with a
          little white border; <em>Fill frame</em> fills the frame and trims the edges a little.
        </p>
        <p>
          The light and shadows of the room fall across your poster, just like in the photo. The site remembers the last
          room and your choices.
        </p>
      </>
    ),
  },
  {
    id: 'wall',
    title: 'Wall: plan a gallery wall',
    body: (
      <ul>
        <li>Shows all saved posters in one row, at their true sizes compared with each other.</li>
        <li>
          <strong>Order</strong>: move a poster left or right with the ◀ ▶ arrows.
        </li>
        <li>
          <strong>Wall width</strong> (default 300 cm) and <strong>Gap</strong> between posters, in cm. Measure your wall
          for a realistic picture.
        </li>
        <li>
          <strong>Alignment</strong>: line the posters up along their top, centre or bottom.
        </li>
        <li>If the posters don’t fit on the wall width, it tells you.</li>
      </ul>
    ),
  },
  {
    id: 'help',
    title: 'If something goes wrong',
    body: (
      <ul>
        <li>
          <strong>Search finds nothing</strong>: try fewer words, or tap <B>MusicBrainz only</B> under the search box.
        </li>
        <li>
          <strong>No cover</strong>: upload your own in Edit → <em>Your own cover image</em>.
        </li>
        <li>
          <strong>Red DPI warning</strong>: choose a smaller size or upload a bigger image.
        </li>
        <li>
          <strong>A track title ends in “…”</strong>: it was too long to fit. Shorten it in Edit, or turn on Clean titles.
        </li>
        <li>
          <strong>A poster disappeared</strong>: posters live on the device where you made them. Load a backup file.
        </li>
        <li>
          <strong>“Storage is full”</strong>: delete posters you don’t need, or save a backup and start fresh.
        </li>
      </ul>
    ),
  },
];

/** Full usage guide, shown as its own screen in the app. */
export function GuideView() {
  return (
    <div className="guide">
      <section className="card">
        <h2 className="g-title">How to use Album Poster Generator</h2>
        <p className="muted">Make minimalist album posters, then print them through Gelato. Tap a topic to jump to it.</p>
        <nav aria-label="Guide topics">
          <ol className="g-toc">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#g-${s.id}`}>{s.title}</a>
              </li>
            ))}
          </ol>
        </nav>
      </section>
      {SECTIONS.map((s, i) => (
        <section key={s.id} id={`g-${s.id}`} className="card g-section">
          <h3>
            {i + 1}. {s.title}
          </h3>
          {s.body}
          <p className="g-top">
            <a href="#top">↑ Back to top</a>
          </p>
        </section>
      ))}
    </div>
  );
}
