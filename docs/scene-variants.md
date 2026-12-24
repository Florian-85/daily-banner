# Scene variants: the format read today

One file per variant: `packs/<pack>/scenes/<scene>/variants/<id>.json`. The pack folder needs its `pack.json`.
The machine-readable form is [`schema/scene-variant.schema.json`](../schema/scene-variant.schema.json); point your
editor to it with `"$schema"`. `npm test` loads every variant and checks it against the schema.

| Key | Rule |
|---|---|
| `id` | the name of the file, without `.json`; lowercase letters, digits, dashes |
| `scene` | the name of the scene folder |
| `name`, `author` | one line, 1 to 48 characters |
| `tags` | words of 40 characters at most, used by `excludeTags` |
| `keywords` | `{ "en": [...], "fr": [...] }`: 1 to 20 different words or short phrases (30 characters, with a letter or a digit) per language, for the gallery search: theme, celebration, mood, drawn elements, colours. They never exclude anything, unlike `tags` |
| `requires` | `name.initial`, `name.end` or `mascot.<anchor>`; without them the variant is not offered |
| `seed` | whole number: the same seed gives the same particles |
| `text` | `mode`: `"prefix"` (before the owner's phrases) or `"replace"`; `phrases`: `en` and/or `fr`, one line of 1 to 48 characters each |
| `layers` | at least one of the layers below |

| Layer | Options |
|---|---|
| `particles` | `kind`: `snow`, `bats`, `confetti`, `digits` |
| `overlay` | `kind`: `water` |
| `attach` | `asset` and its `target`: `santa-hat` on `name.initial`, `snow-cap` on `mascot.head-top`, `snorkel` on `mascot.mouth` |
| `glow` | `target`: `name.initial`; `color`: `{ "dark": "#RRGGBB", "light": "#RRGGBB" }` |
| `motion` | `target`: `name.initial`; `kind`: `fall` |

A variant has one `glow` or `motion` layer at most. Nothing else is accepted: no code, no free SVG, no coordinates.

## Previews

`npm run build:previews` draws every variant into `out/previews/` (open `index.html`): a short name, a long one, a
non-Latin one and another mascot, in two languages and four themes. Each pull request builds them too, as the
`scene-previews` artifact of the `Tests` run, kept 7 days.

## Gallery

`npm run build:gallery` writes a static page into `out/gallery/`: every variant with its author, tags, keywords and the
built-in mascots it works with, searchable and filtered by keyword in English or French, and the banner of each day of the year and of the next one (`npm run build:gallery -- 2027` to start from another one). It
only writes files. The `Gallery` workflow publishes them at <https://florian-85.github.io/daily-banner/> when `main`
changes and on January 1 (GitHub disables scheduled workflows after 60 days without repository activity; run it from
the Actions tab then; the page still covers the following year). The repository needs
**Settings → Pages → Source: GitHub Actions**, or the deployment step fails.
