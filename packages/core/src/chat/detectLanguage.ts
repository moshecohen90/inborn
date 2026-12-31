import { LANGUAGE_NAME_BY_CODE, chineseScriptOf, languageCodeOf } from "./language";
import { baseLanguageOf } from "../catalog/fit";

/** The 18 UI languages of spec §7.8, as ISO 639-1 codes with their English names (the translation picker and the detector share this list). */
export const TRANSLATION_LANGUAGES: readonly { code: string; name: string }[] = [
  { code: "en", name: "English" },
  { code: "es", name: "Spanish" },
  { code: "pt", name: "Portuguese" },
  { code: "de", name: "German" },
  { code: "fr", name: "French" },
  { code: "it", name: "Italian" },
  { code: "ja", name: "Japanese" },
  { code: "ko", name: "Korean" },
  { code: "zh", name: "Chinese" },
  { code: "ru", name: "Russian" },
  { code: "ar", name: "Arabic" },
  { code: "he", name: "Hebrew" },
  { code: "hi", name: "Hindi" },
  { code: "tr", name: "Turkish" },
  { code: "pl", name: "Polish" },
  { code: "vi", name: "Vietnamese" },
  { code: "id", name: "Indonesian" },
];

const listed = (code: string) => TRANSLATION_LANGUAGES.find((l) => l.code === code)?.name ?? LANGUAGE_NAME_BY_CODE[code];
/** Script variants the detector returns are named here, not listed above: they describe a text, they are not extra translation targets. */
export const languageNameOf = (code: string): string => listed(code) ?? listed(code.split("-")[0]!) ?? code;

/* Function words and the words a question is made of. A word two languages share stands in both, so it decides nothing and the words only one of them has do. */
const STOPWORDS: Record<string, ReadonlySet<string>> = Object.fromEntries(
  Object.entries({
    en: "the and is are of to with that this these those you for not have has had it its what who how why which when where can could does do did my your me i we us our they them their he she his her please was were will would should must may won yesterday there be been am a an if or but by from at on in about any some much many long no tell give make write explain need get",
    de: "der die das und ist nicht ich mit sie ein eine auf für wir wer wen wem wie was wo hat gestern heißt von den dem des zu mir bitte diese dieser dieses einen einem einer gib mach uns wurde war warum wann welche welches welcher welchen hatte sein seine ihr noch viel viele gab worum wofür bis im in am an aus bei nach über um es mich dir kein keine keinen mein meine meinen wenn dass oder aber auch nur schon muss darf kann kannst soll müssen dürfen können habe haben wird werden sind zur zum vom wohin gibt steht",
    fr: "le la les et est une un des de pas que pour vous nous dans en avec qui quel quelle du au hier soir je tu il ils on mon ma mes cet cette ce ces moi elle son sa ses se quels quelles quand combien pourquoi comment où ou était sont chaque aux ne plus par sur si mais ai a ont avez peut peux puis dois doit faut fait y me votre vos notre nos leur c'est j'ai ça",
    es: "el los las la lo es una un que por con para pero como usted está muy qué quién quien quiénes cuántos cuántas cuánta cuanto cuantos cuantas cuál cual cuándo cuando dónde donde cómo hay ayer haz este esta esto estos estas ese esa eso más mas del de al en y o a no si se me mi mis te tu le hoy dame su sus cuánto cuáles tuvo hubo quiere quieren quiero tiene tienen tengo fue cada todavía hasta desde sin sobre son soy estoy están he ha han era ya también después puedo puede pueden debo debe deben necesito dice pasa sirve hacer hazlo ella",
    pt: "o os a as uma um é não com para você muito mas isso das dos também quem qual ontem do da de em e ou hoje deixe meu minha meus minhas que por quê ele ela eles elas quanto quantos quantas quais quando onde como pelo pela teve foi está cada havia até seu sua ainda no na nos nas num numa ao à se me eu isto este esta neste nesta esse essa desde sem sobre são estou estão tenho tem posso pode podem devo deve devem preciso quero diz há era já mais depois vão serve fazer",
    it: "il lo la i gli le è non una un uno che per con sono anche questo questa della del dei delle al alla ai nel nella come cosa quanto quanta quanti quante quando perché chi di e o ma se mi ti si da in a ho hai ha hanno devo deve posso può possono dove quale quali mio mia più troppo cos'è c'è",
    tr: "ve bir bu için ile değil çok ben sen var gibi daha ama olarak",
    pl: "nie jest się na to że jak ale dla tak czy jego przez tego",
    vi: "và của là không có được cho này với những một tôi bạn trong",
    id: "dan yang untuk dengan tidak ini itu adalah dari saya anda akan juga pada",
  }).map(([code, words]) => [code, new Set(words.split(" "))]),
);

/* Letters and marks one language owns among these; each counts as one more hit, so a short question still decides. */
const SIGNALS: Record<string, RegExp> = { es: /[¿¡ñ]/, pt: /[ãõ]/, de: /[äöüß]/, fr: /[ùûœë]|\b(?:l|d|qu|j|c)['’]\p{L}/iu, tr: /[şğı]/ };

const DEVANAGARI = /[ऀ-ॿ]/u;

/**
 * Language of a text for the translation mode (§7.6 "translation mode with language detection"): script decides for
 * non-Latin text, function words for the Latin-script languages; null when the text is too short or ambiguous.
 */
export function detectLanguage(text: string): string | null {
  if (DEVANAGARI.test(text)) return "hi";
  const byScript = languageCodeOf(text);
  /* The two Chinese scripts are separate launch languages, so say which one when the characters tell them apart. */
  if (byScript === "zh") return chineseScriptOf(text) ?? "zh";
  if (byScript) return byScript === "el" ? null : byScript;
  const lower = text.toLowerCase();
  const words = lower.split(/[^\p{L}']+/u).filter(Boolean);
  if (words.length < 2) return null;
  let best: string | null = null;
  let bestHits = 0;
  let second = 0;
  for (const [code, set] of Object.entries(STOPWORDS)) {
    let hits = 0;
    for (const w of words) if (set.has(w)) hits++;
    if (SIGNALS[code]?.test(lower)) hits++;
    if (hits > bestHits) {
      second = bestHits;
      bestHits = hits;
      best = code;
    } else if (hits > second) second = hits;
  }
  /* Two clear hits with a margin over the runner-up; "the" alone must not label a German sentence English. */
  return best && bestHits >= 2 && bestHits > second ? best : null;
}

/** Target for "Translate": the app language, unless the text is already in it, then English (and Spanish when the app is English). */
export function pickTranslationTarget(detected: string | null, uiLocale: string): string {
  const ui = uiLocale.split("-")[0]?.toLowerCase() ?? "en";
  /* Compare on the plain language: "zh-Hant" into a Chinese UI is still Chinese into Chinese. */
  if (!detected || baseLanguageOf(detected) !== ui) return TRANSLATION_LANGUAGES.some((l) => l.code === ui) ? ui : "en";
  return ui === "en" ? "es" : "en";
}
