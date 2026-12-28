# EU AI Act notes for Inborn

Spec basis: §11.3 (Art. 50 paragraph), §10.5 #36–#38, §11.5. Written 5 September 2026 against the Act's text and the Commission's 2026 guidance; revised 26 December 2026 for the recording and dictation version. This is an engineering-facing compliance note, not legal advice; the conclusions marked **decision** need Moshe or a lawyer.

## 1. What Inborn is under the Act

| Role in the Act | Who | Why |
|---|---|---|
| Provider of a **general-purpose AI model** (Art. 3(63), obligations in Art. 53–55) | Prism ML and Alibaba (writer), Cohere and OpenAI (speech), and the makers of the models offered on computers | They trained and released the weights. Their GPAI obligations (documentation, copyright policy, training summary) sit with them. We do not fine-tune, so we do not become a model provider ourselves. |
| **Provider of an AI system** (Art. 3(3)) | **Us.** Inborn is an AI system placed on the EU market under our name. | Art. 50(1) and 50(2) bind the provider of the system, not the model author. Building on a third-party GPAI model does not move the duty: it attaches to whoever ships the final generative system (Commission transparency guidelines, 2026). |
| **Deployer** (Art. 3(4)) | The user | Art. 2(10): the Act does not apply to natural persons using AI in a purely personal, non-professional activity. A lawyer or clinic using Inborn for work is a deployer in a professional capacity; their deployer duties (Art. 50(4), Art. 4 literacy) are theirs, and our job is to make them easy (see §5). |
| Distributor of the model weights (Art. 3(7)) | Arguably us, for the models we deliver | Weights are redistributed, some of them converted and quantized, under Apache-2.0 and MIT. No Art. 50 duty arises from distribution; the licence notice duties are covered in `licenses.md`. |

**Risk class:** Inborn records, transcribes, sorts and sums up for the person using it. Annex III point 8(a) covers systems "intended to be used by a judicial authority or on their behalf"; a lawyer's own notes are not that. Keep out: triage, scores, eligibility, and any recommendation about a person. Adding one re-opens this classification and the medical-device question.

**Prohibited practices (Art. 5, in force since 2 February 2025):** nothing in the product touches them (no emotion recognition at work/school, no social scoring, no manipulative techniques, no biometric categorisation). The crisis card (S14) detects wording on-device to show a resource; it does not infer emotional state for any decision, and it must stay that way.

**AI literacy (Art. 4, since 2 February 2025):** applies to providers and deployers for their own staff. For a one-person company this note plus the spec is the record; keep a one-line "read on <date>" log in the repo when a second person joins.

## 2. Article 50: what applies and from when

Article 50 became applicable on **2 August 2026** (Art. 113). The Digital Omnibus package deferred the Annex III high-risk timeline to 2 December 2027, but **left Article 50 in force on schedule**. The only transitional relief is a grace period until **2 December 2026** for the machine-readable *marking* duty of Art. 50(2), and it covers only **generative AI systems already on the market before 2 August 2026**.

**No transition for Inborn.** Inborn reached Google Play in October 2026, after 2 August 2026, so the transition never applied. Art. 50(1) and 50(2) bind the live version.

Sources: Commission guidelines on transparency obligations (digital-strategy.ec.europa.eu/en/policies/guidelines-ai-transparency-obligations); Code of Practice on Transparency of AI-generated Content, finalised 10 June 2026 (digital-strategy.ec.europa.eu/en/policies/code-practice-ai-generated-content); Cooley, "EU AI Act: Transparency Obligations Take Effect 2 August 2026"; artificialintelligenceact.eu/transparency-rules-article-50/.

### Art. 50(1): tell people they are talking to AI

Provider duty, applies to Inborn. Users must be informed at first interaction that they are interacting with an AI system, unless obvious to a reasonably well-informed person. The guidelines warn against relying on "obvious", so we do not.

What the app shows:
- The question screen: "This is AI running on your phone. It can be wrong. Check important facts.", until the user dismisses it.
- An answer about a recording or a paper: "Written by AI on this phone", with a reminder to check it against the lines shown. An exported chat: a visible line at the top.
- The notes of a conversation or a paper, on the screen and in the file: a line that says the sentences are the source's own and that AI sorted them and can be wrong.
- A dictation that was only tidied and sorted: no line, because the sentences are the speaker's.

### Art. 50(2): mark synthetic output in a machine-readable way

Provider duty, applies to Inborn, covers **text** as well as audio, image and video. Exceptions: systems that only assist with standard editing (grammar fixing) or do not substantially alter the input. Marking must be "effective, interoperable, robust and reliable as far as technically feasible", by state of the art.

Commission guidelines C/2026/6005, paragraphs 65, 68 and 90 to 92, are the basis for not marking a tidied and sorted dictation or the notes of a conversation or a paper. The assessment is case-specific (91). The facts it rests on: the tidying is done by code and not by a language model; the model returns only a section or a kind for each line, or line numbers, and code prints the lines; the only words it writes are a short title; it is not asked for sections when the speaker names the headings aloud; every sentence stays the source's own. "AI-generated summaries of text" need the mark (list after 92), so these notes are never called a summary. If a later version lets a model rephrase or sum up a dictation, a conversation or a paper, that text needs the mark.

The Code of Practice describes a layered approach for providers; for text the practical techniques are metadata and provenance because text watermarking is fragile and not required where infeasible. What Inborn does:

| Output | Marking |
|---|---|
| Word and web files (dictation, conversation, paper) | No mark: no sentence in them was written by a model. The notes of a conversation or a paper carry a visible line |
| Answer about a recording or a paper | Visible line on the screen. It is not saved or exported; selected text is plain text, which has no metadata |
| Chat export (Markdown) | `ai_generated: true`, `digital_source_type` = the IPTC value `trainedAlgorithmicMedia`, and a visible line |
| Transcript, subtitles, dictation tidied and sorted, notes of a conversation or a paper | None (guidelines 65, 90 to 92) |
| Means of detection (guidelines 70, 75, 76) | inbornapp.com/ai-mark: a public page that explains where the mark sits and reads it from an exported chat in the browser. It goes live with the relaunched website |

Inborn exports no synthetic speech and generates no images. If either is added, its marking is a separate compliance item.

The user's own edits to an exported file are the user's act.

### Art. 50(3) and 50(4): not applicable to us

Emotion recognition and biometric categorisation (50(3)): not present. Deployer labelling of deepfakes and public-interest text (50(4)): a deployer duty; private users are out of scope, and professional users who publish AI-generated text on matters of public interest have to label it themselves. The terms (§4, Marking) tell them not to remove a mark where the law requires it to stay.

## 3. What the stores already force that overlaps

Google Play's AI-Generated Content policy (in-app reporting, no prohibited content, developer responsibility) and Apple's age-rating note on chatbot output line up with Art. 50(1) and the safety system prompt. Play's separate "Declaring AI-generated content" checkbox is about **store listing assets** (screenshots, videos), not about the app's runtime output; answer it per asset. Details in `app-privacy-details.md`.

## 4. Penalties and enforcement

Non-compliance with Art. 50 falls under Art. 99(3): fines up to €15 million or 3% of worldwide annual turnover, whichever is higher (SMEs: whichever is lower). Enforcement is by national market-surveillance authorities from 2 August 2026. Signing the Code of Practice is voluntary; signatories get a presumption of conformity for the marking duty, non-signatories must show their own approach is adequate. **Decision for Moshe:** signing the Code is free and possible for small providers; the cost is a public commitment and a yearly report. Recommendation: do not sign at launch (overhead for a one-person shop), keep this note and the export-marking implementation as our adequacy record, revisit at gate C.

## 5. Professional users as deployers

Professional users are deployers. What we ship so that they can comply without asking us:
- Texts that say what the architecture does: what runs where, what leaves the device, which models are used and how their output is marked. Never say "HIPAA-compliant", "privileged" or "AI Act-compliant".
- A line on every answer and on the notes of every conversation that asks the user to check them against the source, which supports the checking bar guidance expects (ABA Opinion 512, Florida Bar 24-1, California 2026 guidance).
- Deletion of any item or of everything, automatic deletion of old chats, and exports, so a firm can keep its own records.

## 6. Checklist (owner: lead; verified at M8)

- [ ] The AI line shows on the question screen, on every answer and on the notes of every conversation and paper, in every app language.
- [ ] The chat export carries the marking table above, and Word and web files carry no mark; unit tests assert both.
- [ ] The mark can be read on the public page.
- [ ] This note re-read when: image or speech generation is added; a cloud/BYO-key mode is ever considered (D6 says never); a scoring or decision feature is proposed; a model is allowed to rephrase or sum up a dictation, a conversation or a paper; the Code of Practice is revised.
