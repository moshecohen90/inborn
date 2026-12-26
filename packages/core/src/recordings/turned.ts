import { evidenceTerms, mainScript, sourceShare } from "../rag/citations";
import { turnsRound } from "./facts";

const words = (list: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, "iu");

/* "Denies chest pain", "stop the ibuprofen": a "not" in another word. */
const REFUSES: Record<string, RegExp> = {
  en: words("den(?:y|ies|ied|ying)|(?:refus|declin|stop|avoid|exclud|cancel|reject|withh|withdr|discontinu|lack|fail)\\p{L}*|rul(?:e|es|ed|ing) out|negative|absen(?:t|ce)|free of"),
  de: words("(?:vernein|abgelehn|ablehn|lehn|weiger|verweiger|abgesetz|absetz|setz|gestoppt|stopp|vermeid|ausgeschl|ausschl|negativ|storn|gestrich|bestreit|bestritt|unterlass)\\p{L}*"),
  es: words("(?:nieg|neg|rechaz|suspend|evit|descart|cancel|ausen)\\p{L}*|dej\\p{L}+ de"),
  fr: words("nie(?:nt)?|(?:refus|arrêt|évit|exclu|négati|annul|absen|cess|suspen|contest)\\p{L}*"),
  pt: words("(?:neg|recus|suspen|evit|descart|cancel|ausên|ausent)\\p{L}*|(?:par|deix)\\p{L}+ de"),
  ja: /中止|やめ|止め|拒否|否定|禁止|避け|控え|除外|陰性|取り消|キャンセル|断/u,
  ko: /부인|거부|거절|중단|중지|금지|취소|음성|배제|피하|삼가|끊/u,
  zh: /否[認认]|拒[絕绝]|停[止用藥药]|避免|排除|[陰阴]性|取消|禁止|(?<![特分個个區区性級级類类])[別别](?![的人墅])/u,
};

/* Words a "not" of the model's can fairly stand for: "still unpaid" is "not paid", "only at night" is "not by day". */
const NARROWS: Record<string, RegExp> = {
  en: words("un(?!der|til|it|ion|iq|less)\\p{L}{3,}|im(?:possible|proper)\\p{L}*|only|until|instead|rather|except|against|overdue|outstanding|missing|zero|nothing|nobody|hardly|barely|forb\\p{L}+|prohibit\\p{L}*|skip\\p{L}*|less|yet"),
  de: words("un(?!ter|ser|gefähr)\\p{L}{3,}|\\p{L}{3,}los(?:e[nrsm]?)?|\\p{L}*frei|nur|erst|statt|anstatt|offen\\p{L}*|fehl\\p{L}*|ausstehend\\p{L}*|kaum|verboten|bisher|noch"),
  es: words("falt\\p{L}*|s[oó]lo|solamente|hasta|pendiente\\p{L}*|impag\\p{L}*|imposib\\p{L}*|en (?:lugar|vez)|apenas|prohib\\p{L}*|todavía|aún|libre"),
  fr: words("manqu\\p{L}*|seule?ment|uniquement|jusqu\\p{L}*|impay\\p{L}*|impossib\\p{L}*|au lieu|plutôt|à peine|interdi\\p{L}*|encore|n"),
  pt: words("falt\\p{L}*|só|somente|apenas|até|pendent\\p{L}*|impag\\p{L}*|impossív\\p{L}*|em vez|proib\\p{L}*|ainda|livre"),
  ja: /ず|未|不|無|だけ|のみ|まで|なけ|代わり|まだ/u,
  ko: /만(?=[\s,.]|$)|까지|미[납지수]|불|대신|아직/u,
  zh: /[只才欠缺]|直到/u,
};

/* A "not" that turns nothing round: "don't forget", "no later than Friday", "must" and "shall we" as Japanese puts them. */
const TURNS_NOTHING = new RegExp(
  [
    "(?<![\\p{L}\\p{N}])(?:(?:no|not|never|\\p{L}+n['’]t) (?:to )?(?:only|forget|exceed|(?:more|longer|later|less|fewer) than|go (?:over|above))|(?:no|not an?) (?:doubt|problem)|no\\.? ?(?=\\d)",
    "kein problem|vergessen sie (?:bitte )?nicht|vergiss (?:bitte )?nicht|nicht (?:vergessen|nur|überschreiten|(?:mehr|später|länger) als)",
    "no (?:se )?(?:olvid\\p{L}+|s[oó]lo|más (?:de|tarde)|superar|obstante)|sin (?:embargo|duda|falta|problemas?)|no (?:es|hay)(?: ning[uú]n)? problema|nada más",
    "n['’]oubli\\p{L}+ pas|ne pas (?:oublier|dépasser)|pas plus (?:de|tard)|pas (?:de|un) problème|non seulement|sans (?:doute|faute)",
    "não (?:se )?(?:esqueç\\p{L}+|só|mais (?:de|do|que|tarde)|obstante|passar)|sem (?:dúvida|falta|problemas?)|não (?:é|tem|há)(?: nenhum)? problema)(?![\\p{L}\\p{N}])",
    "忘れな[いく]|忘れずに|な(?:ければ|くては|いと)(?:なりません|ならない|いけません|いけない)|かもしれ(?:ません|ない)|に(?:過ぎ|すぎ)(?:ません|ない)|間違いな[いく]|問題(?:な[いく]|ありません)|(?:ません|ない(?:です)?)か(?![\\p{Script=Hiragana}])",
    "잊지 ?[마말]|지 ?않으면 ?안|뿐만 ?아니라|문제 ?없",
    "(?:不要|[別别])忘|不[過过僅仅但同錯错少久斷断]|[無无][論论]|未[來来]|差不多|[對对]不起|不得不|不超[過过]|不晚[於于]|[沒没]問題|没问题",
  ].join("|"),
  "giu",
);

const CLAUSES = /(?<=[?？])|[,;.!](?!\d)|[、。！；，\n]|(?<!\p{L})(?:but|aber|sondern|pero|sino|mais|mas)(?!\p{L})/iu;
/* "If they don't move I'll ask the other supplier": the "not" is the condition's. */
const IF = /(?<!\p{L})(?:if|unless|when|wenn|falls|si|cuando|quand|se|caso|quando)(?!\p{L})|たら|れば|なら|면(?=[\s,]|$)|如果|若|要是/iu;
const ASKED = /[?？]$|か$/u;
const SAYS_NO = /^(?:(?:no|nope|never|not(?! yet)|nein|nee|nö|non|não)(?!\p{L})|いいえ|いや|ない|아니|아뇨|不|[沒没])/iu;
const PAUSE = /^(?:u[hm]+|e[hm]+|ähm?|euh|well|so|also|bueno|pues|bom|えっと|ええと|あの|음|어|嗯|呃)$/iu;

const clausesOf = (text: string): string[] =>
  text
    .split(CLAUSES)
    .map((c) => c.trim())
    .filter((c) => /[\p{L}\p{N}]/u.test(c) && !PAUSE.test(c));

/** Below this share of its words found in a clause, a sentence is not about that clause. */
const SAME_THING = 0.5;

/**
 * Whether a sentence the model wrote says the opposite of the lines it was taken from: it carries a "not" they do not, or
 * lacks the one its own words stand beside. An answer counts for its question: "Any chest pain?" "No." `wider` holds a
 * few more lines around them, where a "not" of the sentence's own may have been said.
 */
export function turnedRound(text: string, near: readonly string[], language: string | null, wider: readonly string[] = near): boolean {
  const tongue = (language ?? "").toLowerCase().split("-")[0]!;
  const [refuses, narrows] = [REFUSES[tongue], NARROWS[tongue]];
  const heard = near.join("\n");
  if (!refuses || !narrows || !heard || mainScript(heard) !== mainScript(text)) return false;
  const plain = (s: string) => s.replace(TURNS_NOTHING, " ");
  const negative = (s: string) => turnsRound(s, language) || refuses.test(s);
  const said = plain(text);
  if (turnsRound(said, language)) return !negative(plain(wider.join("\n"))) && !narrows.test(wider.join("\n"));
  if (refuses.test(said) || narrows.test(said)) return false;
  const clauses = clausesOf(plain(heard)).map((c, i, all) => ({ text: c, not: (negative(c) && !IF.test(c)) || (ASKED.test(c) && SAYS_NO.test(all[i + 1] ?? "")) }));
  return clausesOf(said).some((s) => {
    const terms = [...evidenceTerms(s)];
    const best = (not: boolean) => Math.max(0, ...clauses.filter((c) => c.not === not).map((c) => sourceShare(terms, [c.text])));
    return best(true) >= SAME_THING && best(true) > best(false);
  });
}
