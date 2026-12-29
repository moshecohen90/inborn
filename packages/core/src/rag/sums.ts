/* "元" alone is every dollar and the yuan, so it is never read as one of them. */
const CURRENCIES: Record<string, string> = {
  brl: "R\\$|BRL|rea(?:is|l)|レアル|헤알",
  twd: "NT\\$|TWD|新[臺台]幣",
  usd: "(?:US)?\\$|USD|(?:US-?)?dollars?|d[oó]lar(?:es)?|ドル|달러|美元|美金",
  eur: "€|EUR|euros?|ユーロ|유로|[歐欧]元",
  gbp: "£|GBP|pounds?|pfund|livres?|libras?|ポンド|파운드|英鎊",
  jpy: "¥|JPY|yens?|ienes?|円|엔|日[圓元]",
  krw: "₩|KRW|won|원|ウォン",
};
const ANY = Object.values(CURRENCIES).join("|");
const NUMBER = "\\d{1,3}(?:[.,'’\\u00A0\\u202F ]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?";
const EDGE = "(?![\\p{Ll}\\p{Lu}\\d])";
const SUM = new RegExp(`(?<![\\p{Ll}\\p{Lu}\\d.,])(?:(${ANY})[ \\u00A0\\u202F]?)?(?<!\\d)(${NUMBER})(?![\\d])(?:[ \\u00A0\\u202F-]?(${ANY})${EDGE})?`, "giu");

const currencyOf = (mark: string): string => Object.entries(CURRENCIES).find(([, p]) => new RegExp(`^(?:${p})$`, "iu").test(mark))![0];
const valueOf = (number: string): string => {
  const [, whole, part = ""] = /^(.*?)(?:[.,](\d{1,2}))?$/u.exec(number)!;
  return `${whole!.replace(/\D/g, "")}.${part.padEnd(2, "0")}`;
};
const sumsIn = (text: string) =>
  [...text.matchAll(SUM)].map((m) => {
    const mark = m[1] ?? m[3];
    return { printed: m[0], value: valueOf(m[2]!), currency: mark ? currencyOf(mark) : null };
  });

/**
 * A sum keeps the money its source prints. Asked in German about a lease in dollars, the model wrote "2.500 Euro": when
 * every place the sources name that figure gives it one other currency, the answer says it as they do.
 */
export function sumsAsWritten(answer: string, sources: readonly string[]): string {
  const said = sumsIn(sources.join("\n"));
  return answer.replace(SUM, (printed, before: string | undefined, number: string, after: string | undefined) => {
    const mark = before ?? after;
    if (!mark) return printed;
    const same = said.filter((s) => s.value === valueOf(number));
    const [first] = same;
    return first?.currency && first.currency !== currencyOf(mark) && same.every((s) => s.currency === first.currency) ? first.printed : printed;
  });
}
