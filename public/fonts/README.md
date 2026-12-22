# Fonts

All fonts here are from Google Fonts and are licensed under the
[SIL Open Font License 1.1](https://openfontlicense.org), which allows embedding them in PDFs
and printing them, including commercially.

They are static (non-variable) TrueType files, named `Family-weight.ttf`, because pdf-lib embeds
them and fontkit measures them; variable fonts are not used.

| File | Family | Copyright |
| --- | --- | --- |
| Inter-*.ttf | Inter | The Inter Project Authors |
| Montserrat-*.ttf | Montserrat | The Montserrat Project Authors |
| PlayfairDisplay-800.ttf | Playfair Display | The Playfair Project Authors |
| SourceSans3-*.ttf | Source Sans 3 | Adobe |
| SpaceGrotesk-700.ttf | Space Grotesk | The Space Grotesk Project Authors |
| SpaceMono-*.ttf | Space Mono | Google / Colophon |
| BebasNeue-400.ttf | Bebas Neue | Dharma Type |
| WorkSans-*.ttf | Work Sans | The Work Sans Project Authors |

## Added later

Downloaded unchanged (only renamed) from the official Google Fonts repository,
`https://raw.githubusercontent.com/google/fonts/main/ofl/<family>/<source file>`.
Each family's `OFL.txt` in that folder is its licence (SIL OFL 1.1).

| File | Family | Source file (in google/fonts) | Licence |
| --- | --- | --- | --- |
| CrimsonText-400.ttf | Crimson Text | ofl/crimsontext/CrimsonText-Regular.ttf | OFL 1.1 |
| CrimsonText-600.ttf | Crimson Text | ofl/crimsontext/CrimsonText-SemiBold.ttf | OFL 1.1 |
| CrimsonText-700.ttf | Crimson Text | ofl/crimsontext/CrimsonText-Bold.ttf | OFL 1.1 |
| DMSerifDisplay-400.ttf | DM Serif Display | ofl/dmserifdisplay/DMSerifDisplay-Regular.ttf | OFL 1.1 |
| AbrilFatface-400.ttf | Abril Fatface | ofl/abrilfatface/AbrilFatface-Regular.ttf | OFL 1.1 |
| Anton-400.ttf | Anton | ofl/anton/Anton-Regular.ttf | OFL 1.1 |
| ArchivoExpanded-900.ttf | Archivo (width 125, weight 900) | static instance served by Google Fonts (`Archivo:wdth,wght@125,900`); source ofl/archivo | OFL 1.1 |
| KronaOne-400.ttf | Krona One | ofl/kronaone/KronaOne-Regular.ttf | OFL 1.1 |
| CourierPrime-400.ttf | Courier Prime | ofl/courierprime/CourierPrime-Regular.ttf | OFL 1.1 |
| CourierPrime-700.ttf | Courier Prime | ofl/courierprime/CourierPrime-Bold.ttf | OFL 1.1 |
| Sniglet-400.ttf | Sniglet | ofl/sniglet/Sniglet-Regular.ttf | OFL 1.1 |
| Sniglet-800.ttf | Sniglet | ofl/sniglet/Sniglet-ExtraBold.ttf | OFL 1.1 |
| BebasNeue-400.ttf | Bebas Neue | ofl/bebasneue/BebasNeue-Regular.ttf (replaces an earlier copy whose last glyphs were corrupt) | OFL 1.1 |

`SpaceGrotesk-700.ttf` has 12 zero bytes appended after its last table. Its final glyph is
empty and sits at the very end of the file, and fontkit reads a glyph header there when pdf-lib
embeds the whole font, which crashed the PDF export. The padding is outside every table, so the
font data and checksums are unchanged.
