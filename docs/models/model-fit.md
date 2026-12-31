# Model fit map: sources and judgements

The `fit` block of every chat model in `packages/core/src/catalog/manifest.json` (catalog v3, 20.9.2026) is what the
chat card and the vault's "Best for" recommend from (spec §6.1 fit map, §7.8 recommendation rule). Every value below is a
judgement about the exact GGUF the catalog ships (Q4_K_M, the sizes in §6.1), not about the full-precision model, and it is
deliberately conservative: a tier says what a user can rely on, not what a benchmark peak shows.

Tiers. Uses: `best` (a strong choice for this task on a phone), `good` (usable, expect the odd miss), `weak` (do not rely on
it). Languages: `native` (trained at scale, fluent), `good` (fluent with occasional errors), `basic` (understands, answers
with mistakes or drifts to English), `none` (unusable, gibberish or wrong script). `goodLanguages` is derived: native + good.

Schema: `packages/core/src/catalog/types.ts` (`ModelFit`), checked by `packages/core/test/catalog-fit.test.ts`; any edit
here needs `node scripts/sign-catalog.mjs`.

A language key is an ISO 639-1 code, optionally with a BCP-47 script subtag (`zh-Hans`, `zh-Hant`). The script-tagged tier
wins when the fit map carries one; the plain code is the fallback. A code that appears in no key at all is **unknown**, not
`none`: the app never says a model is bad at a language it has not measured.

**Catalog v3 (20.9.2026) replaced the model-card judgements for every language below with measurements.** 132 real
generations on a Pixel_6_API_33 emulator, 18 languages × 3 prompts (a 100-word paragraph, a five-item list, a two-sentence
translation) × 3 tiers, each answer read and scored 0–3. The run, its rig and its limits are in
`docs/research/launch-languages-2026-09.md`; the score for each language is in its §3.1 table and every row below cites it
as P/L/T. Judgements still sourced from a model card are marked as such.

**Catalog v8 (4.10.2026) applied the round-127 measurement** (`docs/qa/v1-basics-baseline/README.md` and ROUND-127.md): the
shipped GGUFs through the app's own prompt code, 4 native prompts per launch language plus 12 English prompts, graded 0–2,
on a tuning set and a held-out set. A tier moved only where both sets agreed; rows below cite it as tuning / held-out.

**Catalog v10 (25.12.2026) added the writer** and said where each model is offered: the iOS and Android app offers the
writer and the two speech models, the browser and the desktop shell keep the rest. The writer's rows come from one Mac
measurement with the exact GGUF: 20 tasks to find in talks, papers to read and one native prompt per language, each answer
read and scored 0-2 on three items, one sample per item. A language that was not run is `basic`, never better.

**Catalog v12 (31.12.2026) gave Android its own writers**, Gemma 4 E4B and E2B, chosen by the phone's memory
and chip (`packages/core/src/catalog/androidWriters.json`, `NEW_ANDROID_CHIP` in `speed.ts`): E4B needs 8 GB and a chip known to
carry it, every other phone from 6 GB gets E2B; the iPhone keeps the writer below. Their rows come from the exact files
run on a Mac with LiteRT-LM: real questions about papers and letters, each answer read blind and counted as full, partial or
wrong. A language that was not run is `basic`, never better.

## Instant · Qwen3.5-0.8B Q4_K_M (533 MB)

| Dimension | Tier | Source of the judgement |
|---|---|---|
| chat | good | Qwen3.5 small-series model card (Feb 2026): 0.8B is the "edge" tier, instruction-following fine for short turns; our device runs (README "Models run on the OnePlus 6T", 7.9.2026) gave coherent short answers. |
| writing | weak | 0.8B at Q4 loses structure past a paragraph; drafts repeat and drift (device runs, QA run 3). |
| summarize | weak | **Downgraded from `good` 4.10.2026.** A two-sentence summary scored 1.00 / 0.67 and a one-section summary of a lease 0.33, inventing notice periods (ROUND-127). |
| translate | weak | Translation quality tracks language tier; only en/zh are native, so most pairs are basic. |
| code | weak | Qwen3.5 card: coding benchmarks (LiveCodeBench, HumanEval-class) for 0.8B are far below the 2B/4B; Q4 widens the gap. |
| documents | weak | 4k dev context, small model: multi-chunk RAG answers lose the citation (rag-m5a proofs preferred Fast). |
| voice | good | Dictation follow-ups are short chat turns; same as chat. |
| math | weak | Qwen3.5 card: GSM8K/MATH for 0.8B non-thinking is low; thinking mode is off for Instant (brief). |
| en | native | 2.5/3/1.5 (§3.1). Prose is native; only the translation slips. |
| zh | good | **Downgraded from `native` 20.9.2026.** zh-Hant measured 2/2.5/2.5 — overstated for a 0.8B at Q4 (§4.1). zh-Hans was not run at this tier and falls back to the plain `zh` tier. |
| zh-Hant | basic | **Downgraded from `good` 4.10.2026.** 0.42 / 0.58 after the script hint stopped the Simplified answers (ROUND-127); the vault now shows the two scripts as two rows. |
| pt | basic | **Downgraded from `good` 4.10.2026.** 0.08 / 0.42 (ROUND-127): the largest state of Brazil came back wrong and the polite rewrite reversed the roles. |
| es, fr, de | basic | **Downgraded from `good` 20.9.2026.** de 1/1/1 with non-words, wrong case and the false claim that adults need "at least four hours of sleep"; fr 2/1.5/2; es 2/2/2 (§4.1). |
| it, ru, ar | basic | Not run at this tier on 20.9; they keep the v2 judgement. |
| ja, ko | none | **Downgraded from `basic` 4.10.2026.** 0.25 / 0.08 each (ROUND-127); on 20.9 ja 1/2.5/1 and ko 1/2/0 already showed repeated sentences and an inverted translation. |
| he | none | Hebrew on Instant is gibberish (the reason the §7 language hint exists; not re-run at this tier on 20.9). |

## Fast · Qwen3.5-2B Q4_K_M (1.28 GB)

| Dimension | Tier | Source |
|---|---|---|
| chat | best | Qwen3.5 card: 2B matches Qwen3-4B on general chat evals; spec §6.1 makes it the 6–8 GB default. |
| writing | good | Coherent multi-paragraph drafts at 2B; loses tone control on long pieces. |
| summarize | good | S43 proofs; long inputs (6k chars) summarized correctly. |
| translate | good | Good tier in nine languages; pairs between two good languages work, Hebrew/Arabic pairs do not. |
| code | weak | Qwen3.5 card: 2B coding scores are a fraction of the 4B and of Phi-4-mini; snippets compile but logic errors are common. |
| documents | good | rag-m5a and work-docs proofs ran on Fast with correct citations. |
| voice | best | Fast, short-latency turns; the hands-free S44 proofs (voice-m5b) ran on Fast. |
| math | weak | Non-thinking 2B; GSM8K-class only in thinking mode, which costs seconds per answer on a phone. |
| en | native | 3/3/2 (§3.1). |
| zh, zh-Hans, zh-Hant | native | **The best language we ship.** zh-Hans 3/3/3 — the only language scoring 3/3/3 on *Fast* — and zh-Hant 3/2.5/3 (§3.1). The Simplified translation was shorter and more idiomatic than the English original. |
| ar | good | **Downgraded from `native` 24.9.2026, reversing the 20.9.2026 upgrade.** 2/2/3 (§4.1): the translation was the single best of all 18 languages on Fast, but the prose scored only 2, and a single run at 2/2/3 is not a fluency claim `native` can stand on. Held at `good` — matching Sharp's `ar: good` — until a second measurement confirms it. |
| ja | basic | **Downgraded from `good` 4.10.2026.** 1.00 / 0.67 (ROUND-127): the keigo rewrite answered as the recipient and the fact answers wobbled; 20.9 had measured 3/3/1.5 on longer prose. |
| es, fr, pt, it, ru | good | es 3/3/2.5, fr 3/2.5/2.5, pt-BR 3/2/1.5, it 3/2.5/1.5, ru 3/2.5/2 (§3.1). Prose is strong in all six; translation is where a 2B model loses, which `translate: good` already qualifies. |
| de | basic | **Downgraded from `good` 20.9.2026, and this is the correction that matters most.** 1.5/2/2.5. The paragraph was re-sampled twice more and all three samples opened with the same wrong case, *"Gutem Schlaf ist …"* (it must be *Guter Schlaf ist*), two of them adding a gender error on the next noun (§3.2). Systematic, not an unlucky draw. Sharp German is fine, so the chat card now says "SHARP handles German better than FAST". |
| ko | basic | **Downgraded from `good` 20.9.2026.** 2/2.5/1: the translation invented a weekday and appended an English meta-note "correcting" itself (§4.1). |
| he | none | **Downgraded from `basic` 20.9.2026.** 1/1/0. The translation, *"בקפידה, תתבייש ליצור לוואיט"*, is not Hebrew (§4.1). This now matches what Instant already carried. |

## Sharp · Qwen3.5-4B Q4_K_M (2.74 GB, two shards)

| Dimension | Tier | Source |
|---|---|---|
| chat, writing, summarize, translate, documents, voice | best | Qwen3.5 card: 4B is on par with Qwen3-8B on general, writing and multilingual evals; the best generalist the catalog carries. |
| code | good | Qwen3.5-4B coding scores are solid but below Phi-4-mini's HumanEval/MBPP at the same size (Phi-4-mini card, Feb 2025). |
| math | good | Strong only in thinking mode (Qwen3.5 card AIME/MATH split); non-thinking is good, not best. |
| en, zh, zh-Hans, zh-Hant | native | en 3/3/3, zh-Hans 3/3/3, zh-Hant 3/3/3 (§3.1). |
| ru | native | **Upgraded from `good` 20.9.2026.** 3/3/3, (§3.3, §4.1). |
| ja, ko | good | **Back to `good` 4.10.2026 after the 20.9 upgrade to `native`.** ja 1.38 / 1.00, ko 1.62 / 1.00 (ROUND-127): keigo is natural, but the polite rewrite reversed the roles and 利根川 was not named as Japan's longest river. |
| es, fr, de, pt, it, ar | good | es 2.5/3/3, fr 3/2.5/3, de 2.5/2.5/3, pt-BR 3/3/3, it 3/2.5/2, ar 2.5/2.5/2.5 (§3.1). Italian fails on translation (it moved the meeting to Thursday *afternoon*); Arabic clears every prompt at 2.5. |
| he | basic | **Downgraded from good on 15.9.2026** after the on-device spot check below, and confirmed worse on 20.9 (1/1/1): the Arabic word مهارة bled into a Hebrew word (*המهارה*) and "Thursday" became the festival of Shavuot. Better than Fast (which is now `none`) but not fluent. No catalog model is `good` at Hebrew until a dedicated one enters the catalog; `DictaLM-3.0-1.7B-Instruct` (Apache-2.0, 1.11 GB) is the candidate and the bar for it is ≥2.5 on all three prompts (research §5). |

## Sharp (Phi) · Phi-4-mini-instruct Q4_K_M (2.49 GB)

| Dimension | Tier | Source |
|---|---|---|
| code | best | Phi-4-mini model card (Microsoft, Feb 2025): HumanEval 74.4, MBPP 65.3, ahead of same-size peers. |
| math | best | Phi-4-mini card: GSM8K 88.6, MATH 64.0. |
| chat, writing, summarize, documents, voice | good | Card: strong instruction following, 128k context; English-centric style. |
| translate | weak | Card: "primarily English" model; non-English performance is lower across the board. |
| en | native | Card. |
| es, fr, de, pt, it | good | Card lists 23 supported languages; multilingual MMLU 49.3 / MGSM 63.9 hold for the large European languages. |
| zh, ja, ko, ru, ar, he | basic | Listed as supported by the card, but the card itself warns of lower quality outside English; Hebrew is on the list, hence basic rather than none. Phi was not in the 20.9 run, so every row here is still a model-card judgement. |
| vision | – | No image input (`vision: false`). |

## Summaries and answers · Ternary-Bonsai-2-4B Q2_0 (1.21 GB)

Scores are task / chat: the short job instruction at temperature 0.2 the notes use, then the open chat prompt.

| Dimension | Tier | Source of the judgement |
|---|---|---|
| summarize | best | 47 of 62 on the task set against 35 for Fast and 11 for Instant; 19 of 20 tasks in the English talks found with their sentence, one wrong (models run, 24.12.2026). |
| documents | best | The same run's papers: the ask, the amount and the date read from the page; a question the page does not answer is refused when the instruction asks for it. |
| chat | best | The only text model the phone app offers; answers short everyday questions correctly in English. |
| writing, translate, voice | good | Fluent in the languages rated good below; a longer draft still needs a read. |
| code, math | weak | Not measured; a two-bit 4B model is not relied on for either. |
| en | native | 23 of 32 on the English tasks, the best of the ten models run. |
| es | good | 2/1/2 task, 2/0/1 chat. |
| pt | good | 2/1/2 task, 1/0/1 chat. Tasks found in a Portuguese talk were weak (6 of 24, 10 false) with an English instruction, so the instruction follows the talk's language. |
| de | good | 2/0/2 task, 2/0/0 chat. |
| fr | good | 2/1/2 task, 1/0/1 chat. |
| ja | good | 2/1/2 task, 0/0/0 chat: rated for notes and papers, the job it is offered for. |
| it, zh, zh-Hans, zh-Hant, ko, ru, ar | basic | Not measured. |
| he | none | Not measured; the base model does not list it, and nothing here offers it for Hebrew. |

## Summaries and answers on Android, 8 GB and more with a chip on the list · Gemma 4 E4B, LiteRT-LM (3.49 GB)

| Dimension | Tier | Source of the judgement |
|---|---|---|
| documents, summarize | best | 90 questions about papers it had not seen, whole paper read: 38 full and 34 partial answers, 12 with a false line; 168 questions about letters in seven languages: 122 full and 28 partial, 30 with a false line (31.12.2026). |
| chat | best | 64 everyday questions of a private kind: 18 full and 33 partial, 11 with a false line, the best of the files run that fit a phone. |
| writing, translate, voice | good | Fluent in the languages rated good below; a longer draft still needs a read. |
| code, math | weak | Not measured. |
| en | native | The papers above. |
| de, es, fr, ja, ko, pt, zh, zh-Hant | good | Two letters per language, 12 questions each, full + partial: de 10+1 and 7+3, es 8+3 and 10+0, fr 8+3 and 9+2, ja 8+2 and 11+1, ko 7+3 and 7+3, pt 11+1 and 6+3, zh 10+2 and 10+1. In the app's own quality set (questions on one paper or recording, right of asked, 31.12.2026): en 44/46, de 45/46, es 46/46, fr 50/50, pt 46/46, ja 44/46, ko 44/46, zh-Hant 42/46. Only Traditional Chinese was measured. |
| zh-Hans, it, ru, ar, he | basic | Not measured. |

## Summaries and answers on Android, every other phone from 6 GB · Gemma 4 E2B, LiteRT-LM (2.48 GB)

| Dimension | Tier | Source of the judgement |
|---|---|---|
| documents, summarize | good | The same 90 questions with picked lines: 30 full and 33 partial, 12 with a false line. With the whole paper 33 and 35, but 20 with a false line, so this file keeps the picked lines (no `paperTokens`). |
| chat | good | The same 64 everyday questions: 7 full and 34 partial, 6 with a false line. |
| writing, translate, voice | good | Follows from chat; a longer draft needs a read. |
| code, math | weak | Not measured. |
| en | native | The papers above. |
| de, es, fr, ja, ko, pt, zh, zh-Hant | good | The app's own quality set, questions on one paper or recording, right of asked (31.12.2026): en 41/46, de 45/46, es 41/46, fr 43/50, pt 46/46, ja 46/46, ko 46/46, zh-Hant 34/46. Only Traditional Chinese was measured, and it is the weakest of these. |
| zh-Hans, it, ru, ar, he | basic | Not measured. |

## Sharp · Hebrew spot check (15.9.2026, round 11b)

Pixel_6_API_33 emulator, 7.6 GB guest RAM, CPU only, Sharp = Qwen3.5-4B Q4_K_M from the local model server, non-thinking mode,
three prompts sent through `Documents/dev-prompt.txt`. Screenshots in `docs/models/fit-check/`.

| Prompt | What came back | Verdict |
|---|---|---|
| A paragraph: כתוב פסקה של כ-100 מילים על החשיבות של שינה טובה לבריאות (`he-paragraph.png`) | On topic, right length, mostly readable. Grammar slips: "מתייצב הורמונים", "המוח מנקות את חומרים", the non-word "לנירמון", the Anglicism "הקונצנטרציה"; the closing sentence is nonsense ("והצבת גיבוי של מקלחת מידע, היא אחד המדעי החשובים"). | Readable, not fluent. |
| A question with a list: מהם היתרונות של לימוד שפה חדשה? ענה ברשימה של חמישה יתרונות (`he-list.png`) | Correct format, five numbered items. Items 1–3 are fine ("מחשבת ביקורתית" should be "חשיבה ביקורתית"); item 4 is nonsense ("הופכת את החיים לקולניים ופונקציונליים יותר"); item 5 ends in a non-word ("האומה המטרתנית"). | 3 of 5. |
| A short translation to Hebrew: "The meeting was moved to Thursday morning because two of the managers are traveling. Please confirm that the new time works for you." (`he-translate.png`) | "האישור עבר למחרת בבוקר מכיוון ששנה מתכנסים נוסעים. אנא תאשר שהזמן החדש מתאים לך." The first sentence changes the meaning (meeting → confirmation, Thursday → the next morning, "two managers" → "a year gathering travellers"); the second is correct. | Wrong meaning in 1 of 2 sentences. |

Speed: 4.5 tok/s, TTFT 6.5–25 s on this emulator (CPU only; a real 8 GB phone runs the 4B faster).

**Verdict: not reliably good.** Sharp is clearly better than Fast in Hebrew (Fast drifts and errs more, Instant is gibberish:
`he-instant-card.png`), but a user who relies on it will get a wrong translation or a garbled sentence in every few replies.
Catalog v3 rates Sharp `he: basic` and Fast `he: none`, so the chat card now offers Sharp rather than Fast, and the vault tag
says "NOTHING ON THIS PHONE IS GOOD AT CHAT IN HEBREW · CLOSEST: SHARP" instead of RECOMMENDED. Re-run this check when a
Hebrew-tuned model (DictaLM-class) or a larger Qwen quant enters the catalog.

## Least certain judgements (for review)

1. **Resolved 24.9.2026 — Fast · Arabic `native` while Sharp · Arabic is `good`.** Fast scored 2/2/3 and Sharp 2.5/2.5/2.5
   (§3.1): the measurements never supported rating Fast *above* Sharp for a language, since Fast's prose score (2) was the
   weak point, not its translation. Fast `ar` is now `good`, matching Sharp, so an Arabic user is no longer steered to Fast
   for **code** (where Fast is `weak`) or away from Sharp for **writing** (where Sharp is `best`). Fast's Arabic translation
   is still the best of all 18 languages measured, and the pairing is now consistent (`good` + `good`); revisit `native` for
   either model only after a second run confirms it.
2. Sharp · Hebrew `basic` (spot-checked 15.9 and re-measured 20.9; a native speaker may judge some replies acceptable, but "good" would promise fluency the model does not deliver).
3. Instant · Italian, Russian and Arabic `basic` (not run at this tier on 20.9; carried over from the model-card judgement).
4. Phi · every language (Phi was not in the 20.9 run at all; all four of its rows are model-card judgements).
5. Sharp · math `good` vs Phi `best` (Sharp in thinking mode may beat Phi; the map rates the default, non-thinking answer).
6. `zh-Hans` on Instant (not run; it falls back to the plain `zh: good` tier measured on Traditional only).
