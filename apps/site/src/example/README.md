# The playable examples

The home page plays two short dictations behind one switch, a lawyer's and a doctor's, and shows what the app made of each.
The pages for one profession play their own. `build.mjs` reads the files at build time.

| File | What it is |
|---|---|
| `src/example/<id>.<locale>.json` | the lines and the notes, in the shape below |
| `public/media/example-<id>-<locale>.m4a` | the sound, AAC mono, 24 kHz, about 32 kbit/s (a minute is about 230 KB) |

`<id>` is `lawyer` or `doctor`; the list is `EXAMPLES` in `build.mjs`, and each id has its
label (`example.<id>`) and its line about checking (`example.review.<id>`) in the strings.
`<locale>` is the code the strings use: `en`, `ja`, `de`, `fr`, `es`, `pt-BR`, `ko`, `zh-Hant`. A language that has no
pair of its own gets the English pair, labelled "Example in English". Never pair a translated text with English sound.

```json
{
  "title": "File memo, dictated after a client call",
  "language": "en",
  "durationMs": 62000,
  "lines": [{ "no": 1, "startMs": 400, "endMs": 5200, "text": "File memo, Dana Whitlock, unpaid deposit." }],
  "summary": "A few sentences.",
  "items": [{ "kind": "actions", "text": "Send the letter by 14 January.", "lines": [9], "check": true }],
  "peaks": [0.85, 0.59]
}
```

- `kind` is the heading a note stands under. File memo: `matter`, `facts`, `advice`, `instructions`, `actions`. Visit note:
  `subjective`, `objective`, `assessment`, `plan`. Any recording: `task`, `decision`, `date`, `point`.
- `lines` holds the `no` of the lines the note came from; a tap plays the first.
- `check` is optional: the app marked this note for checking, because the speaker corrected themselves there.
- `summary` is optional. A dictation has none.
- `peaks` is optional: the loudness of the sound from 0 to 1, evenly spaced, any count. It draws the strip above the text.
  Without it the strip is flat.
- The people and the cases are invented: no real firm, clinic or person, and medicines by their generic names.
- The notes must be exactly what the app wrote for this sound, because the page says so. If anyone edits them by hand, change
  that sentence too: it is the string `example.title-real` in `src/i18n/*.json`.
- The files that are in place now are stand-ins: a hum with the rhythm of the script, and notes written by hand. Their
  hashes are in `src/placeholders.json`, and `RELEASE=1 node apps/site/check.mjs` fails until all four are replaced.
