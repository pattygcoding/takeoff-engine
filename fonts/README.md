# Self-hosted webfonts

The app's Civil / Highway Signage typography (see `src/index.css` for the `@font-face`
rules). All three families are SIL Open Font License 1.1 (see the `OFL-*.txt` files in
this folder) and are served locally so the UI works offline and without a third-party
font CDN.

| Role | Family | Weights shipped | Source |
| --- | --- | --- | --- |
| Headings | Barlow Semi Condensed | 500, 600, 700, 800 | <https://fonts.google.com/specimen/Barlow+Semi+Condensed> |
| Body & UI | Public Sans (variable) | 300–800 | <https://fonts.google.com/specimen/Public+Sans> |
| Numbers / math | IBM Plex Mono | 400, 500, 600, 700 | <https://fonts.google.com/specimen/IBM+Plex+Mono> |

Each weight ships the Google Fonts `latin` and `latin-ext` subsets (`-latin.woff2` and
`-latin-ext.woff2`), which cover English, Spanish, French and Portuguese. To refresh a
file, download the woff2 from the Google Fonts CSS API (`?family=...&display=swap` with a
modern browser user agent) and replace the matching file — keep the file names so the
`@font-face` rules in `src/index.css` stay valid.
