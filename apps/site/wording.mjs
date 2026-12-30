/**
 * Words the site may not use, in any language's strings and on any page of ours. The legal texts and the licence list
 * are not checked: they have their own owner and their own review.
 *
 * check.mjs runs this over the built pages and the site tests run it in CI.
 */
const BANNED = [
  [/\b(HIPAA|GDPR|DSGVO|RGPD|LGPD)\b/i, "names a law as if we were certified for it"],
  [/\bcomplian(t|ce)\b/i, "claims compliance"],
  [/\bprivileged?\b/i, "speaks about legal privilege"],
  [/\bmedical[- ]grade\b/i, "claims medical reliability"],
  [/\b(clinical|medical) (documentation|scribe)\b|\bscribe\b/i, "sells a clinical tool"],
  [/\bmeeting minutes\b/i, "says meeting minutes"],
  [/\bwho (does|did|said) what\b/i, "says the app knows the speakers"],
  [/\bguarantee/i, "guarantees something"],
  [/\b100\s?%/, "promises 100%"],
  [/\b(completely|fully|totally|entirely) offline\b/i, "hides the files that download once"],
  [/\b(accurate|accuracy|error[- ]free|flawless|perfect(ly)?|precise(ly)?)\b/i, "promises accuracy"],
  [/\b((?<!l['’])instant(ly)?|in seconds|faster|save(s)? (you )?time|saves? hours)\b/i, "promises speed"],
  [/\bunlimited\b/i, "promises unlimited transcription"],
];

/** The locale strings that belong to the legal pages and the licence list. */
const LEGAL_KEY = /^(ui\.licenses|privacy|terms|licenses|accessibility)\./;

/** One line per hit in a text of ours. */
export const wordingProblems = (where, text) =>
  BANNED.flatMap(([re, why]) => {
    const hit = re.exec(text);
    return hit ? [`${where}: "${hit[0]}" ${why}`] : [];
  });

export const stringProblems = (code, strings) =>
  Object.entries(strings).filter(([key]) => !LEGAL_KEY.test(key)).flatMap(([key, value]) => wordingProblems(`${code}.json ${key}`, value));
