import { compiled } from "./compiled";

/** A day as it is said or printed: the words that lead to it, its article, and the day itself. */
interface Day {
  by: string;
  the: string;
  day: string;
}

const NUMERIC = "\\d{1,2}[/.-]\\d{1,2}[/.-](?:\\d{4}|\\d{2})(?!\\d)|(?:19|20)\\d{2}-\\d{1,2}-\\d{1,2}(?!-?\\d)";

const latin = (by: string, the: string, weekday: string, month: string, day: (weekday: string, month: string) => string): Day => ({ by, the, day: `${day(weekday, month)}|${NUMERIC}|(?:${weekday})` });

/* Japanese and Chinese print also writes figures full width or in characters. */
const FIGURE = "[\\d０-９]";
const MONTH = `(?:${FIGURE}{1,2}|十[一二]?|[一二三四五六七八九])\\s*月`;
const DAY = `(?:${FIGURE}{1,2}|[一二三]?十[一二三四五六七八九]?|[一二三四五六七八九])\\s*`;
const YEAR = `(?:${FIGURE}{4}|[〇零一二三四五六七八九]{4})`;
const COUNTED = `(?:${FIGURE}{1,3}|元|[一二三四五六七八九十百]{1,5})`;
/** "2027/1/15", "115.1.15": a month and a day behind a year. A clause ("12.3.4"), an address of a machine and a telephone number are no day. */
const byYear = (year: string): string => `(?<![\\d/.-]|[A-Za-z])(?:${year})\\s?[/.-]\\s?(?:0?[1-9]|1[0-2])\\s?[/.-]\\s?(?:3[01]|[12]\\d|0?[1-9])(?![/.-]?\\d)`;
/** "1/15(木)": without a year only its weekday makes it a day. */
const byWeekday = (weekday: string): string => `(?<![\\d/.])(?:0?[1-9]|1[0-2])\\s?[/.]\\s?(?:3[01]|[12]\\d|0?[1-9])\\.?\\s?${weekday}`;

const JA_WEEKDAY = "[(（]\\s*[月火水木金土日](?:曜日?)?(?:\\s*[・･]\\s*[祝休])?\\s*[)）]";
const KO_WEEKDAY = "[(（]\\s*[월화수목금토일](?:요일)?\\s*[)）]";
const ZH_WEEKDAY = "[(（]\\s*(?:星期|週|周|禮拜|礼拜)?[一二三四五六日天]\\s*[)）]";

/* "quarta" is also "fourth", 每週三次 is three times a week and 一週五天 five days of one: none of them names a day there. */
const DAYS: Record<string, Day> = {
  en: latin("no later than|not later than|on or before|by|on|until|till|before|after|from|since|for", "the", "(?:mon|tues|wednes|thurs|fri|satur|sun)day", "jan(?:uary|\\.)?|feb(?:ruary|\\.)?|mar(?:ch|\\.)?|apr(?:il|\\.)?|may|june?|july?|aug(?:ust|\\.)?|sept?(?:ember|\\.)?|oct(?:ober|\\.)?|nov(?:ember|\\.)?|dec(?:ember|\\.)?", (w, m) => `(?:(?:${w}),?\\s+(?:the\\s+)?)?(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${m})|(?:${m})\\s+(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)?(?!\\d))(?:,?\\s+\\d{4}(?!\\d))?`),
  de: latin("(?:bis|spätestens)(?: spätestens| bis)?(?: zum| am)?|am|ab(?: dem)?|vom|zum|vor dem|nach dem|seit(?: dem)?|für den", "der|den|dem", "(?:mon|diens|donners|frei|sams|sonn)tag|mittwoch", "januar|jänner|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember", (w, m) => `(?:(?:${w}),?\\s+(?:(?:den|dem|der)\\s+)?)?\\d{1,2}\\.\\s*(?:(?:${m})|\\d{1,2}\\.)(?:\\s*\\d{4}(?!\\d))?`),
  es: latin("a más tardar|antes del?|a partir del?|después del?|hasta|para|desde|al", "el", "lunes|martes|miércoles|jueves|viernes|sábado|domingo", "enero|febrero|marzo|abril|mayo|junio|julio|agosto|sept?iembre|octubre|noviembre|diciembre", (w, m) => `(?:(?:${w}),?\\s+)?(?:día\\s+)?(?:\\d{1,2}|primero)\\s+de\\s+(?:${m})(?:\\s+del?\\s+\\d{4}(?!\\d))?`),
  fr: latin("au plus tard|avant|jusqu['’]au|d['’]ici(?: au)?|à partir du|dès|pour|après|depuis|au|du", "le", "lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche", "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre", (w, m) => `(?:(?:${w}),?\\s+(?:le\\s+)?)?(?:\\d{1,2}|1er)\\s+(?:${m})(?:\\s+\\d{4}(?!\\d))?`),
  pt: latin("no máximo até|até|antes d[eo]|a partir d[eo]|depois d[eo]|para|desde|em|no|na", "o|a", "(?:segunda|terça|quarta|quinta|sexta)(?:-feira|(?=\\s*(?:[.,;:!?]|$)|\\s+(?:às|à|que|de manhã|e|ou)\\s|\\s+(?:dia\\s+)?\\d{1,2}(?:\\s+de\\s|[/.-])))|sábado|domingo", "janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro", (w, m) => `(?:(?:${w}),?\\s+)?(?:dia\\s+)?(?:\\d{1,2}º?|primeiro)\\s+de\\s+(?:${m})(?:\\s+de\\s+\\d{4}(?!\\d))?`),
  ja: { by: "", the: "", day: `(?:(?:${YEAR}|(?:令和|平成|昭和|大正|[RHS])\\s*${COUNTED})\\s*年\\s*)?${MONTH}\\s*${DAY}日(?:\\s*${JA_WEEKDAY}|\\s*[月火水木金土日]曜日?)?|(?:${byYear("(?:19|20)\\d{2}|[RHS]\\s?\\d{1,2}")})(?:\\s*${JA_WEEKDAY})?|${byWeekday(JA_WEEKDAY)}|[月火水木金土日]曜日?` },
  ko: { by: "", the: "", day: `(?:(?:\\d{4}|['’‘]\\d{2})\\s*년\\s*)?\\d{1,2}\\s*월\\s*\\d{1,2}\\s*일(?:\\s*${KO_WEEKDAY}|\\s*[월화수목금토일]요일)?|(?:${byYear("(?:19|20)\\d{2}|['’‘]\\d{2}")})\\.?(?:\\s*${KO_WEEKDAY})?|${byWeekday(KO_WEEKDAY)}|[월화수목금토일]요일` },
  zh: { by: "", the: "", day: `(?:(?:(?:中華民國|中华民国|民國|民国)\\s*${COUNTED}|${YEAR}|[1-9]\\d{1,2}|一百[一二三四五六七八九十]{1,3})\\s*年\\s*)?(?:元月|${MONTH})\\s*${DAY}[日號号](?:\\s*${ZH_WEEKDAY}|\\s*(?:星期|週|周|禮拜|礼拜)[一二三四五六日天])?|(?:${byYear("(?:19|20)\\d{2}|1\\d{2}")})(?:\\s*${ZH_WEEKDAY})?|${byWeekday(ZH_WEEKDAY)}|(?<![每一两兩])(?:星期|週|周|禮拜|礼拜)[一二三四五六日天](?!次)` },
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

/**
 * What makes a day or a stretch of time a deadline: "@" is a day with its hour (`time`), "#" a number. `says` is enough by itself; `reaches` ("until",
 * "within") counts unless the sentence tells of what is `over` and holds no word of `duty`; what `span` takes away is a stretch ("from … to …").
 */
interface Deadline {
  number: string;
  time?: string;
  says: string;
  reaches: string;
  over: string;
  duty: string;
  span?: string;
}

const count = (words: string): string => `(?:\\d{1,3}|${words})(?:\\s*\\(\\d{1,3}\\))?`;
const JA_ASKS = "ください|下さい|お願い|お待ち|必要|べき|なけれ|ねば|ものとする|支払|納付|提出|返信|返送|できます|できる|有効|締切|締め切り";
const CJK_COUNT = "(?:[\\d０-９]{1,3}|[〇一二三四五六七八九十兩两]{1,3})\\s*";

/** "午後5時", "오후 6시 30분", "下午5:00" */
const timeOf = (half: string, hour: string, minute: string, noon: string): string => `(?:\\s*の?\\s*(?:${noon}|(?:${half})?\\s*[\\d０-９一二三四五六七八九十]{1,3}\\s*(?:${hour}|[:：])\\s*(?:[\\d０-９]{1,2}\\s*(?:${minute})?|半|整|반)?))?`;

const DEADLINES: Record<string, Deadline> = {
  en: {
    number: count("two|three|four|five|seven|ten|fourteen|twenty-one|twenty-eight|thirty|sixty|ninety"),
    says: "(?:no|not) later than|at the latest|(?:on or before|by|have until|expires on|due on)\\s+(?:the\\s+)?@",
    reaches: "within\\s+(?:the next\\s+)?#\\s+(?:calendar |working |business )?(?:days|weeks|months)",
    duty: "must|shall|should|will|please|you|us|if|unless|(?:have|has|need|needs|required|is|are) to|be|due|pay|payable|payments?|repl(?:y|ies)|respond|returns?|appeals?|object|contact|notify|submit|file|expected|requested|proposed",
    over: "was|were|had|did|has been|have been|went|came|took|got|gave|stayed|left|kept|felt|began|ran|wore|lay|slept|rose|fell|(?<!(?:the|an?|your|our|its|any|all)\\s)(?!need|proceed|succeed|exceed|speed)\\p{L}{2,}ed",
  },
  de: {
    number: count("zwei|drei|vier|fünf|sieben|zehn|vierzehn|dreißig"),
    says: "spätestens",
    reaches: "(?:bis|bis zum|bis einschließlich)\\s+(?:den\\s+)?@|(?:innerhalb|binnen)\\s+(?:von\\s+|der nächsten\\s+)?#\\s+(?:Kalendertagen?|Werktagen?|Arbeitstagen?|Tagen?|Wochen|Monaten?)",
    duty: "bitten?|muss|müssen|soll\\p{L}*|kann|können|wird|werden Sie|zahl\\p{L}*|fällig|frist|gilt|gültig|zu \\p{L}+en|(?:ab|an|auf|aus|ein|mit|nach|vor|zurück)zu\\p{L}+en|senden|reichen|melden|teilen|geben|Zeit|Gelegenheit",
    over: "war|waren|hat|hatten?|wurden?|worden|gewesen|blieb(?:en)?|lag(?:en)?|nahm(?:en)?|kam(?:en)?|ging(?:en)?|bekam|erhielt|dauerten?|trug|litt|klang(?:en)?|heilten?|besserten?|verschwand(?:en)?|arbeitete[nt]?|wohnten?|zahlten?|\\p{L}{3,}ierten?|\\p{L}*ge\\p{L}{2,}(?:t|en)(?=[\\s.,;]*(?:$|[.,;]|(?:und|habe|haben)\\s))",
    span: "\\bvo[nm]\\s+(?:@|\\d{1,2}\\.?)\\s+bis\\b",
  },
  es: {
    number: count("dos|tres|cuatro|cinco|siete|diez|quince|treinta"),
    says: "a más tardar|como máximo el|antes del?\\s+(?:el\\s+)?@",
    reaches: "hasta\\s+(?:el\\s+)?@|(?:en (?:un|el) plazo (?:máximo )?de|dentro de(?: los)?|plazo de)\\s+#\\s+(?:días|semanas|meses)",
    duty: "debe\\p{L}*|ha de|han de|hay que|tiene[ns]?|puede[ns]?|podrá[ns]?|pag(?:ar|o|os|ue|uen)|abon(?:ar|e|en)|por favor|rogamos|será[ns]?|recurrir|present(?:ar|e|en)|respond(?:er|a|an)|envi(?:ar|e|en)|vence|válid[oa]s?|vigente",
    over: "fue(?:ron)?|estuv\\p{L}+|era[ns]?|estaba[ns]?|había[ns]?|tenía[ns]?|ha[ns]?\\s+\\p{L}+[aid]do|\\p{L}{2,}(?:ó|aron|ieron|aba[ns]?)",
    span: "\\b(?:del?|desde(?: el)?)\\s+(?:el\\s+)?(?:@|\\d{1,2})\\s+hasta\\b",
  },
  fr: {
    number: count("deux|trois|quatre|cinq|sept|huit|dix|quinze|trente"),
    says: "au plus tard|(?:avant|d['’]ici(?: au)?)\\s+(?:le\\s+)?@",
    reaches: "jusqu['’]au\\s+@|(?:sous|dans (?:un délai de|les)|délai de)\\s+#\\s+(?:jours|semaines|mois)",
    duty: "doi(?:t|s|vent)|devez|devr\\p{L}+|veuillez|merci|prière|vous|peut|peuvent|pay(?:er|ez|able|ables)|paiement|règlement|régl(?:er|ez)|sera|seront|est à|sont à|adress(?:er|ez)|valable|court",
    over: "(?:ét|av|rest|travaill|habit|pay|pren|pouv|viv|souffr|prés|dev)(?:ent)?ai(?:t|ent)|fut|furent|(?:a|ont)\\s+(?:\\p{L}+\\s+)?\\p{L}+(?:é|i|u|is|it)(?:e?s?)|(?:est|sont)\\s+(?:rest|arriv|ven|part)\\p{L}+",
    span: "\\bdu\\s+(?:@|\\d{1,2})\\s+jusqu['’]au\\b",
  },
  pt: {
    number: count("dois|duas|três|quatro|cinco|sete|dez|quinze|trinta"),
    says: "no máximo até|o mais tardar|antes d[eo]\\s+(?:[oa]\\s+)?@",
    reaches: "até\\s+(?:[oa]\\s+)?@|(?:no prazo (?:máximo )?de|em até|dentro de|prazo de)\\s+#\\s+(?:dias|semanas|meses)",
    duty: "deve(?:m|rá|rão)?|tem|têm|há de|pode(?:m|rá|rão)?|pag(?:ar|ue|uem|amento)|por favor|favor|será|serão|recorrer|apresent(?:ar|e|em)|respond(?:er|a|am)|envi(?:ar|e|em)|vence|válid[oa]s?|prazo é",
    over: "foi|foram|esteve|estiveram|estava[m]?|era[m]?|tinha[m]?|teve|tiveram|havia|\\p{L}{2,}(?:ou|aram|eram|iram|ava|avam)|(?!mus|europ)\\p{L}{3,}(?:eu|iu)",
    span: "\\bd[eo]\\s+(?:dia\\s+)?(?:@|\\d{1,2})\\s+até\\s",
  },
  ja: {
    number: CJK_COUNT,
    time: timeOf("午前|午後|朝|夕方|夜", "時", "分", "正午"),
    /* "まで" alone is "until": a deadline only beside what is asked for. */
    says: `@\\s*(?:まで|迄)(?:に|(?=[^。]*(?:${JA_ASKS})))|@\\s*(?:必着|消印有効)|期限`,
    reaches: "(?<!過去|直近|最近)\\s*#(?:日|週間|か月|ヶ月|カ月|ヵ月)\\s*以内",
    duty: JA_ASKS,
    over: "(?:まし|でし|だっ|い|し|っ|れ|け|え|め|べ)た(?=[。、）)]|$|が|ため|の(?:で|は|に))",
    span: "@\\s*から[^、。]{1,20}(?:まで|迄)(?!に)",
  },
  ko: {
    number: CJK_COUNT,
    time: timeOf("오전|오후|낮|저녁|밤", "시", "분", "정오|자정"),
    says: "기한|마감\\s?(?:일|시한)",
    reaches: "@\\s*(?:이?전\\s*)?까지|#(?:일|주|개월|달)\\s*(?:이내|안에)",
    duty: "십시오|세요|바랍|부탁|야 합|야 하|야 한|수 있|납부|지급|제출|회신|유효",
    over: "[았었였했됐셨갔왔졌렸겼났랐](?:습니다|다|음|고|으|던|지만)|(?:최근|지난)\\s*(?:\\d|[가-힣]\\s*[일주])",
    span: "@\\s*(?:부터|에서)\\s*(?:@|[^,.]{1,20})\\s*까지",
  },
  zh: {
    number: CJK_COUNT,
    time: timeOf("上午|下午|中午|早上|晚上|晚間", "[時时點点]", "分", "中午|午夜"),
    says: "@\\s*(?:之前|以前|前(?![往後后述]|[來来](?![電电函信])))|期限|截止",
    reaches: "@\\s*(?:為|为)?止|#(?:天|日|週|周|個月|个月)\\s*(?:之內|之内|以內|以内|內|内)",
    duty: "請|请|(?<!反)[應应]|[須须必需]|可以|可於|可在|[繳缴付]|將|将|提出|回[覆复]",
    over: "[了曾]|已|消失|痊[癒愈]|康[復复]|(?:近|過去|过去)\\s*(?:\\d|[一二三四五六七八九十兩两])",
    span: "@\\s*起?\\s*[至到]\\s*@\\s*(?:[為为]?止)?",
  },
};

/** "no later than 27 November", "within 14 days": a day or a stretch of time something has to be done by. */
export function setsDeadline(text: string, language: string | null): boolean {
  const code = codeOf(language);
  const days = DAYS[code];
  const deadline = DEADLINES[code];
  if (!days || !deadline) return false;
  const [before, behind] = days.by ? ["(?<![\\p{L}\\p{N}])", "(?![\\p{L}\\p{N}])"] : ["", ""];
  const holds = (said: string, words: string) => said.search(compiled(`${before}(?:${words})${behind}`, "iu")) >= 0;
  const named = (words: string) => words.replaceAll("@", `(?:${days.day})${deadline.time ?? ""}`).replaceAll("#", deadline.number);
  const bare = deadline.span ? text.replace(compiled(named(deadline.span), "giu"), " ") : text;
  if (holds(bare, named(deadline.says))) return true;
  return holds(bare, named(deadline.reaches)) && (holds(text, deadline.duty) || !holds(text, deadline.over));
}
