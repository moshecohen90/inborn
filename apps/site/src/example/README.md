# The playable example

The home page plays one short recording and shows what the app wrote about it. `build.mjs` reads both files at build time.

| File | What it is |
|---|---|
| `src/example/<locale>.json` | the lines, the summary and the notes, in the shape below |
| `public/media/example-<locale>.m4a` | the sound, AAC mono, 24 kHz, about 32 kbit/s (a minute is about 230 KB) |

`<locale>` is the code the strings use: `en`, `ja`, `de`, `fr`, `es`, `pt-BR`, `ko`, `zh-Hant`. A language that has no
pair of its own gets the English pair, labelled "Example in English". Never pair a translated text with English sound.

```json
{
  "title": "A kitchen renovation meeting",
  "language": "en",
  "durationMs": 55000,
  "lines": [{ "no": 1, "startMs": 0, "endMs": 5200, "text": "Is everyone fine with me recording this? Yes, go ahead." }],
  "summary": "A few sentences.",
  "items": [{ "kind": "task", "text": "Send the tile samples by Thursday", "lines": [3] }],
  "peaks": [0.85, 0.59]
}
```

- `kind` is `task`, `decision`, `date` or `point`. `lines` holds the `no` of the lines the note came from; a tap plays the first.
- `peaks` is optional: the loudness of the sound from 0 to 1, evenly spaced, any count. It draws the strip above the text.
  Without it the strip is flat.
- The notes must be exactly what the app wrote for this sound, because the page says so. If anyone edits them by hand, change
  that sentence too: it is the string `example.title-real` in `src/i18n/*.json`.
- The files that are in place now are stand-ins: a hum with the rhythm of the script, and notes written by hand. Their
  hashes are in `src/placeholders.json`, and `RELEASE=1 node apps/site/check.mjs` fails until both are replaced.
