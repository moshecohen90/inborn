import { compiled } from "./compiled";

/** A day as it is said or printed: the words that lead to it, its article, and the day itself. */
interface Day {
  by: string;
  the: string;
  day: string;
}

const NUMERIC = "\\d{1,2}[/.-]\\d{1,2}[/.-](?:\\d{4}|\\d{2})(?!\\d)";

const latin = (by: string, the: string, weekday: string, month: string, day: (weekday: string, month: string) => string): Day => ({ by, the, day: `${day(weekday, month)}|${NUMERIC}|(?:${weekday})` });

const DAYS: Record<string, Day> = {
  en: latin("no later than|not later than|on or before|by|on|until|till|before|after|from|since|for", "the", "(?:mon|tues|wednes|thurs|fri|satur|sun)day", "jan(?:uary|\\.)?|feb(?:ruary|\\.)?|mar(?:ch|\\.)?|apr(?:il|\\.)?|may|june?|july?|aug(?:ust|\\.)?|sept?(?:ember|\\.)?|oct(?:ober|\\.)?|nov(?:ember|\\.)?|dec(?:ember|\\.)?", (w, m) => `(?:(?:${w}),?\\s+(?:the\\s+)?)?(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${m})|(?:${m})\\s+(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)?(?!\\d))(?:,?\\s+\\d{4}(?!\\d))?`),
  de: latin("(?:bis|spätestens)(?: spätestens| bis)?(?: zum| am)?|am|ab(?: dem)?|vom|zum|vor dem|nach dem|seit(?: dem)?|für den", "der|den|dem", "(?:mon|diens|donners|frei|sams|sonn)tag|mittwoch", "januar|jänner|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember", (w, m) => `(?:(?:${w}),?\\s+(?:(?:den|dem|der)\\s+)?)?\\d{1,2}\\.\\s*(?:(?:${m})|\\d{1,2}\\.)(?:\\s*\\d{4}(?!\\d))?`),
  es: latin("a más tardar|antes del?|a partir del?|después del?|hasta|para|desde|al", "el", "lunes|martes|miércoles|jueves|viernes|sábado|domingo", "enero|febrero|marzo|abril|mayo|junio|julio|agosto|sept?iembre|octubre|noviembre|diciembre", (w, m) => `(?:(?:${w}),?\\s+)?(?:día\\s+)?(?:\\d{1,2}|primero)\\s+de\\s+(?:${m})(?:\\s+del?\\s+\\d{4}(?!\\d))?`),
  fr: latin("au plus tard|avant|jusqu['’]au|d['’]ici(?: au)?|à partir du|dès|pour|après|depuis|au|du", "le", "lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche", "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre", (w, m) => `(?:(?:${w}),?\\s+(?:le\\s+)?)?(?:\\d{1,2}|1er)\\s+(?:${m})(?:\\s+\\d{4}(?!\\d))?`),
  pt: latin("no máximo até|até|antes d[eo]|a partir d[eo]|depois d[eo]|para|desde|em|no|na", "o|a", "(?:segunda|terça|quarta|quinta|sexta)(?:-feira)?|sábado|domingo", "janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro", (w, m) => `(?:(?:${w}),?\\s+)?(?:dia\\s+)?(?:\\d{1,2}º?|primeiro)\\s+de\\s+(?:${m})(?:\\s+de\\s+\\d{4}(?!\\d))?`),
  ja: { by: "", the: "", day: "(?:(?:\\d{4}|令和\\s*\\d{1,2})\\s*年\\s*)?\\d{1,2}\\s*月\\s*\\d{1,2}\\s*日(?:\\s*[(（]?[月火水木金土日](?:曜日?)?[)）]|\\s*[月火水木金土日]曜日?)?|[月火水木金土日]曜日?" },
  ko: { by: "", the: "", day: "(?:\\d{4}\\s*년\\s*)?\\d{1,2}\\s*월\\s*\\d{1,2}\\s*일(?:\\s*[(]?[월화수목금토일](?:요일)?[)]|\\s*[월화수목금토일]요일)?|[월화수목금토일]요일" },
  zh: { by: "", the: "", day: "(?:\\d{4}\\s*年\\s*)?\\d{1,2}\\s*月\\s*\\d{1,2}\\s*[日號号](?:\\s*[(（]?(?:星期|週|周|禮拜|礼拜)[一二三四五六日天][)）]?)?|(?:星期|週|周|禮拜|礼拜)[一二三四五六日天]" },
};

const codeOf = (language: string | null): string => (language ?? "").toLowerCase().split("-")[0]!;

export interface Dated {
  start: number;
  /** Where the day itself begins, behind "by" and "the". */
  day: number;
  end: number;
  by: string;
  the: string;
}

/** Every day named in a text, in order. */
export function daysIn(text: string, language: string | null): Dated[] {
  const days = DAYS[codeOf(language)];
  if (!days) return [];
  const spaced = Boolean(days.by);
  const re = spaced ? compiled(`(?<![\\p{L}\\p{N}])(?:(${days.by})\\s+)?(?:(${days.the})\\s+)?(${days.day})(?![\\p{L}\\p{N}])`, "giu") : compiled(`()()(${days.day})`, "giu");
  re.lastIndex = 0;
  return [...text.matchAll(re)].map((m) => ({ start: m.index, day: m.index + m[0].length - m[3]!.length, end: m.index + m[0].length, by: m[1] ?? "", the: m[2] ?? "" }));
}

/** What makes a day or a stretch of time a deadline: "@" is a day, "#" a number; what `span` takes away is a stretch ("from … to …"). */
interface Deadline {
  says: string;
  span?: string;
}

const count = (words: string): string => `(?:\\d{1,3}|${words})(?:\\s*\\(\\d{1,3}\\))?`;
const CJK_COUNT = "(?:\\d{1,3}|[〇一二三四五六七八九十]{1,3})\\s*";

const DEADLINES: Record<string, { number: string } & Deadline> = {
  en: { number: count("two|three|four|five|seven|ten|fourteen|twenty-one|twenty-eight|thirty|sixty|ninety"), says: "(?:no|not) later than|at the latest|(?:on or before|by|have until|expires on|due on)\\s+(?:the\\s+)?@|within\\s+(?:the next\\s+)?#\\s+(?:calendar |working |business )?(?:days|weeks|months)" },
  de: { number: count("zwei|drei|vier|fünf|sieben|zehn|vierzehn|dreißig"), says: "spätestens|(?:bis|bis zum|bis einschließlich)\\s+(?:den\\s+)?@|(?:innerhalb|binnen)\\s+(?:von\\s+|der nächsten\\s+)?#\\s+(?:Kalendertagen?|Werktagen?|Arbeitstagen?|Tagen?|Wochen|Monaten?)", span: "\\bvo[nm]\\s.{1,30}?\\sbis\\b" },
  es: { number: count("dos|tres|cuatro|cinco|siete|diez|quince|treinta"), says: "a más tardar|como máximo el|(?:antes del?|hasta el?|hasta)\\s+(?:el\\s+)?@|(?:en (?:un|el) plazo (?:máximo )?de|dentro de(?: los)?|plazo de)\\s+#\\s+(?:días|semanas|meses)", span: "\\b(?:del?|desde el?)\\s.{1,30}?\\shasta\\b" },
  fr: { number: count("deux|trois|quatre|cinq|sept|huit|dix|quinze|trente"), says: "au plus tard|(?:avant|d['’]ici(?: au)?|jusqu['’]au)\\s+(?:le\\s+)?@|(?:sous|dans (?:un délai de|les)|délai de)\\s+#\\s+(?:jours|semaines|mois)", span: "\\bdu\\s.{1,30}?\\sjusqu['’]au\\b" },
  pt: { number: count("dois|duas|três|quatro|cinco|sete|dez|quinze|trinta"), says: "no máximo até|o mais tardar|(?:até|antes d[eo])\\s+(?:[oa]\\s+)?@|(?:no prazo (?:máximo )?de|em até|dentro de|prazo de)\\s+#\\s+(?:dias|semanas|meses)", span: "\\bd[eo]\\s.{1,30}?\\saté\\s" },
  ja: { number: CJK_COUNT, says: "@\\s*(?:まで|迄)|#(?:日|週間|か月|ヶ月|カ月|ヵ月)\\s*以内|期限", span: "[^、。]{1,20}から[^、。]{1,20}(?:まで|迄)" },
  ko: { number: CJK_COUNT, says: "@\\s*까지|#(?:일|주|개월|달)\\s*(?:이내|안에)|기한", span: "[^,.]{1,20}(?:부터|에서)[^,.]{1,20}까지" },
  zh: { number: CJK_COUNT, says: "@\\s*(?:之前|以前|前)|#(?:天|日|週|周|個月|个月)\\s*(?:之內|之内|以內|以内|內|内)|期限|截止" },
};

/** "no later than 27 November", "within 14 days": a day or a stretch of time something has to be done by. */
export function setsDeadline(text: string, language: string | null): boolean {
  const code = codeOf(language);
  const days = DAYS[code];
  const deadline = DEADLINES[code];
  if (!days || !deadline) return false;
  const says = deadline.says.replaceAll("@", `(?:${days.day})`).replaceAll("#", deadline.number);
  const edge = days.by ? ["(?<![\\p{L}\\p{N}])", "(?![\\p{L}\\p{N}])"] : ["", ""];
  const bare = deadline.span ? text.replace(compiled(deadline.span, "giu"), " ") : text;
  return bare.search(compiled(`${edge[0]}(?:${says})${edge[1]}`, "iu")) >= 0;
}
