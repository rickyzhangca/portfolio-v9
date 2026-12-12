The visual-test font file is a pinned Latin WOFF2 subset from Google Fonts:

- Playpen Sans v22 (`playpen-sans-latin-variable.woff2`)

Its SIL Open Font License 1.1 notice is included alongside the file. The
visual fixture replaces the remote stylesheet with embedded font data under
the same production font-family name. It does not override production font
tokens. The page's own font, Allo, is self-hosted in `src/assets/fonts/allo/`
and needs no pinning.

Playpen Sans is requested at its production weight of 400. Upgrade fixtures
deliberately with the font licenses and review new screenshot baselines.
