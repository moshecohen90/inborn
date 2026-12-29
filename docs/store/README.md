# Inborn store listings

Ready-to-paste store copy for App Store Connect and Google Play Console, eight languages:
`en`, `ja`, `de`, `fr`, `es`, `pt-BR`, `ko`, `zh-Hant`. One file per language:
`listing.<locale>.json`. English is the master; the other seven are written for their own
market, not translated sentence by sentence. `zh-Hant` serves the Taiwan and Hong Kong
storefronts and uses Taiwan vocabulary. `es` is one file for Spain and Latin America, so it
says "teléfono" and never "celular" or "móvil".

## What the listing says since the relaunch (26.12.2026)

Inborn is listed as a dictation and recording app for work that can't go in a cloud: dictate
after a meeting, record a conversation, scan a paper, ask about what was kept, send the text
as a file. The decisions behind every title, short description, keyword and screenshot are in
the relaunch research, `pro/aso-pro.md` (25.12.2026); the legal limits are in
`legal/verdict.md`. The private AI chat listing that stood here before is gone.

Rules every edit keeps. The check script does not test these yet; they were checked by hand
and with a one-off script on 26.12.2026.

- **General tool, not a health app.** No "doctor", "medical", "clinical", "patient", "visit
  note" or "referral", nor their translations, in a title, subtitle, short description,
  keyword field, promotional text or screenshot line. Each full description names a lawyer
  and a doctor once, as examples, and carries the sentence "Inborn is not a medical device and
  does not diagnose, treat, cure or prevent any medical condition. It does not give legal
  advice."
- **Never:** a compliance claim (HIPAA, GDPR), secrecy or privilege promised, "approved for",
  an accuracy claim, a speed claim, "unlimited", "completely offline" without its limit,
  meeting minutes, "who said what", a rival's name, "encrypted", a price.
- **Premium is one payment, no subscription, and adds exactly four things on a phone:**
  documents without the monthly limit (Free makes 20 a month), whole recordings written up
  however long (Free writes up the first 30 minutes of each), questions across a folder or
  all recordings and papers, and Word, web page and subtitle files.
  Recording, dictating and scanning are free. `packages/core/src/licence/gates.ts` is the
  authority (`PAYWALL_BULLETS.phone`).
- **Apple texts do not say that nothing leaves the phone**, and the shared screenshot lines do
  not either, until the backup check on iPhone is done (`legal/verdict.md`, section 3). The
  Apple description has its own privacy block under "Written on your phone".
- **The writing model is said once, near the end of each description:** an extra download,
  phones with 6 GB of memory or more, a phone with less still records and transcribes.
- **The words are the app's words.** Form names, "folder", "paper", "Premium" and the rest are
  taken from `packages/i18n/locales/<locale>.json`. German is the one exception in register:
  the app says "du", the listing says "Sie".
- No long dash, no check mark, no emoji, no word in capitals, no bullet character. Headings
  are plain lines in sentence case.

## Run the check before pasting anything

```
node docs/store/scripts/check-store-copy.mjs     # or: pn test, which runs it first
```

It reads all eight files and fails (exit 1) on any overflow, on a space after a comma in the
keyword field, on a keyword phrase under 3 UTF-8 bytes (so `AI` fails while a two-character
CJK word such as `要約` or `보안` passes), on a duplicate keyword, and
warns if a keyword repeats a word already in the app name or subtitle. It counts characters
by Unicode code point for text fields and by UTF-8 bytes for the Apple keyword field, because
Apple's 100 limit there is bytes, not characters (a Japanese character is three bytes).

It also fails on a banned claim in **any** string of a listing, in any locale: "open source"
and its translations, a promise that incognito never touches disk, a published per-release
hash, and the DeepSeek keyword. Those four shipped once in all eight languages (F99, round 33)
while the legal texts already said the opposite; `docs/legal/verification.md` is the authority
on what may be published about the source, and `privacy-policy.md` §6 on what incognito does.
In German the rule bans `quelloffen` only, because verification.md cleared "der Quellcode ist öffentlich" on 23.9.
Adding a locale means adding its translations of these phrases to `BANNED` in the script, or
the rule is blind there.

Since round 48 (F205) it also fails when a field a shopper reads names the other platform. `apple.description`
bullet 2 named Android in all eight locales, which is an App Store Review Guideline 2.3.10 metadata rejection
in every storefront at once, and `apple.whats_new` did the same in its last bullet. The rule watches the six
Apple fields, the three Play fields and the shared screenshot overlays, in both directions; `reviewer_notes`
is exempt, because a reviewer needs both names. The guard's own test is `apps/mobile/test/store-copy.test.ts`,
which runs this script against a sabotaged copy of the listings and expects exit 1:

```
node docs/store/scripts/check-store-copy.mjs <directory>   # check a copy instead of these files
```

Last run, 26.12.2026: PASS, all fields within limits, zero warnings.

## Field mapping

### Apple, App Store Connect

| JSON path | ASC field | Limit | Per locale? |
|---|---|---|---|
| `apple.name` | App Name | 30 chars | yes |
| `apple.subtitle` | Subtitle | 30 chars | yes |
| `apple.promotional_text` | Promotional Text | 170 chars | yes, editable anytime with no review |
| `apple.keywords` | Keywords | 100 bytes | yes |
| `apple.description` | Description | 4000 chars | yes |
| `apple.whats_new` | What's New in This Version | 4000 chars | yes |
| `screenshots[]` | the words on the pictures | see below | yes |
| `reviewer_notes` | App Review Information, Notes | one global field, 4000 bytes | no, use the English |

Apple indexes the app name, the subtitle and the keyword field. It does not index the
description, so the description is written for a human, not for search. The keyword fields
here are deliberately complementary: they never repeat a word already in that locale's name
or subtitle, because those are indexed separately and repeating them wastes the 100 bytes.
Terms are comma-separated with no spaces. Only about the first 70 characters of the
promotional text show before "more", so each one closes its first sentence inside that.

`apple.whats_new` is kept under 500 characters in every language so the same text fits the
Play release notes. Apple refuses What's New on an app's first version, and Inborn has never
been live on the App Store, so the field is used on Play first.

### Google Play, Play Console

| JSON path | Play field | Limit | Per locale? |
|---|---|---|---|
| `google.title` | App name | 30 chars | yes |
| `google.short_description` | Short description | 80 chars | yes |
| `google.full_description` | Full description | 4000 chars | yes |
| `screenshots[]` | the words on the pictures | see below | yes |
| `reviewer_notes` | app content / review notes | one global field | no, use the English |

Play has no keyword field. It indexes the title, the short description and the full
description, so the full descriptions read as sentences and carry the search words of their
language in them. Each Play full description states that the notes of a conversation are its
own sentences picked by AI, that answers are written by AI, that both can be wrong, that on
Android the app has no Internet permission, that the writing model comes through Google Play
and needs a connection once, and the not-a-medical-device sentence.

### The title differs by language (aso-pro.md, section 2)

Dictation in English and French, the one word that means recorder and dictation in German,
dictation plus audio to text in Spanish, transcription in Portuguese, a mix of the searched
terms in Japanese, Korean and Chinese. "Offline" is a reason to choose the app and sits in
the subtitle or short description, not in a title. Words for meeting minutes stay out of
every field, the keyword fields included, because the app does not promise minutes.

### Pictures

Eight pictures per locale and one feature graphic for Play, for a lawyer or a doctor who would have to answer for what
they put into an app. Each shows what goes in and what comes out, on a plain dark ground: the voice or the photographed letter
above, the page of the app or the finished Word file below, and one passage marked the way a careful reader marks a page: an
amber line that starts in the source and ends as a stroke in the margin beside what is written. The green is the logo's.
No phone frame, no icon, no badge.

| # | `id` | The page | The marked passage |
|---|---|---|---|
| 1 | `dictation` | The attendance note | The sentence the voice above it became |
| 2 | `cloud` | "Sent to the internet: nothing" | The ring of the logo closed round a letter and a voice, and the line of the app that says it |
| 3 | `change` | The note, with "Check this" | The figure after the speaker corrected it |
| 4 | `forms` | The Word file the app's own exporter makes from that dictation (`deck/document.mjs`) | Three things that were said, and where each stands in the file |
| 5 | `hear` | The words as spoken | The sentence that was tapped |
| 6 | `paper` | The answer, and the photographed letter | The line of the letter it stands on |
| 7 | `folders` | The folders, and what is in one | The client's folder |
| 8 | `consent` | "Has everyone agreed?" | The question before the recording starts |

`headline` is two short rows (`\n` between them; the feature graphic may have three), set at one size across the set: a row
is at most 22 wide, a full-width character counting as two. `feature_graphic.sub` is the sentence of the full description
about access, word for word, because a cover that promises more than the listing is a new promise. The words are written
per language and not translated from the English. Both stores use one set, so the words name no platform; nor do they speak
of doctors, patients, prices or Premium. The checker holds all of this.

The captures come from the `store` walk (README.md, "Store pictures and walks in an emulator") and `design/store/compose.mjs`
draws the cards round them. The few words of a capture that a card points at are in `design/store/deck/words.json`.

## Pushing the text

```
node docs/store/scripts/check-store-copy.mjs                 # must pass first
node docs/store/scripts/push-store-meta.mjs                  # dry run: every write it would make, with lengths
node docs/store/scripts/push-store-meta.mjs --apply          # [--asc-only | --play-only] [--locale ko] [--listings <dir>]
```

It writes only what differs from the live value, so a second `--apply` is a no-op. App Store Connect:
description, keywords, promotional text, support and marketing URL per version localization; name, subtitle and
privacy-policy URL per app-info localization; categories PRODUCTIVITY / UTILITIES; the App Review notes from
`reviewer_notes`, with the contact copied at run time from a live app of the same team so it never enters this
repo. Apple refuses What's New on a first version (409 STATE_ERROR); the script logs one line and moves on. Google
Play, in one edit committed at the end: title, short and full description per language, contact email (read from
the support page), contact website, default language en-US. It never touches screenshots, builds, purchases,
pricing, availability or submission.

Console only, no API: Play privacy-policy URL, app category, data safety, the health apps declaration and content
rating; ASC App Privacy and attaching the in-app purchase to the version.

## The three placeholders for docs/build.py (spec 13.2)

The lead pastes these; do not edit `build.py` here. Values are the English ones, taken from
`listing.en.json` so the rendered spec and the store stay in sync. `build.py` still holds the
strings of the old chat listing; these replace them.

```
{{IOS_KEYWORDS}}
dictaphone,dictate,speech,transcribe,transcript,meeting,memo,legal,file,letter,scan,pdf,talk,private

{{IOS_PROMO}}
Dictate after a meeting and read it as clean text on your phone. Tap any sentence to hear yourself say it. For work you can't put in the cloud. No account.

{{PLAY_OPENING}}
Dictate after a meeting, a call or a visit, and your words become clean text on your phone. Inborn is a dictation app for work you can't put in the cloud.
```

`{{IOS_KEYWORDS}}` is 100 bytes and repeats no word of the iOS name or subtitle.
`{{IOS_PROMO}}` is 155 characters. `{{PLAY_OPENING}}` is the first paragraph of the Play full
description.

## Voice lines (check on a phone before submission)

`voice_lines` lists, word for word and per field, every line that is true only if speech
turns into text with no network on a fresh install, in that language: the offline word in a
subtitle, short description or keyword, and the airplane-mode line of each description. Picture 8
("No signal?") says the same. Two items of the release checklist stand behind them (aso-pro.md,
section 7): the release has no Internet permission and dictation works in airplane mode
straight after the install, and the small listening model that ships is good enough in
Japanese, Korean and Chinese. If that check fails for a language, these are the lines to
take out or reword in that file, and nothing else in it depends on the check.

## A/B variants

There is no in-app analytics, so a listing can only be judged on store surfaces. At the
present number of store visitors a listing experiment would run for months, so the working
test is rank, read weekly: each language keeps set A (what is in its file) unless the rule in
its `ab_note` is met 28 days after release, and then switches to the set B written there.

`listing.en.json` carries `ab_variants`: three Apple subtitles and three Play short
descriptions, each with the one hypothesis it tests and the number that judges it. A subtitle
cannot be tested with Product Page Optimization (it tests icon, screenshots and preview
video), so the Apple arms run one after the other. The Play arms can run as a store listing
experiment once traffic allows. Re-run the check after any switch. If nothing beats the
control, keep the control.

## What is not decided here

No price appears in any listing text; the store shows it. `codes.md`, next to this file,
still describes the Pro and Work products of the old listing and has not been brought in line
with the single Premium purchase. The sentence in `reviewer_notes` about how the writing
model reaches an iPhone has to be confirmed against the first iOS build of this version.
Everything else here is store metadata only.
