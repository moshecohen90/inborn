import { NUMBER_WORDS } from "./facts";

/** "Comma", "new paragraph": punctuation a speaker says as a word. */
interface Marks {
  /** The word and its mark; never the mark where an article or the like stands before it: "add a comma". */
  marks: [string, string][];
  /** A new line or a new paragraph. */
  breaks: string;
  /** Said at both ends: the words that open, the words that close, and the two marks. */
  pairs: [string, string, string, string][];
  /** Just as often a word of its own ("the colon", "ein guter Punkt"): taken for the mark where nothing speaks against it, and pointed out. */
  guess: [string, string][];
  /** Words before which it is a thing talked about. */
  after: string;
  /** Words after which it is one: "a new line of treatment". */
  before: string;
}

/* Where a sentence begins that has no capital yet. */
const BEGINS = "\u0001";

/* A full stop that is one word is only looked for where a sentence can end. */
const atEnd = (words: string) => `(?:${words})(?=[\\s.]*$)`;

/* "…, period." and "Absatz." between two pauses: said by itself such a word is a command, inside a sentence it is a word. */
const byItself = (words: string) => `(?<=(?:^|[.,;:!?…${BEGINS}])\\s*)(?:${words})(?=\\s*(?:[.,;:!?…]|$))`;

const MARKS: Record<string, Marks> = {
  en: {
    marks: [["comma", ","], ["semi-?colon", ";"], [byItself("colon"), ":"], [`full stop|${byItself("period")}`, "."], ["question mark", "?"], ["exclamation (?:mark|point)", "!"]],
    breaks: `(?:new|next) (?:line|paragraph)|${byItself("paragraph")}`,
    pairs: [["open (?:quotes?|quotation marks?|inverted commas)", "close (?:quotes?|quotation marks?|inverted commas)", "\"", "\""], ["quote", "unquote|end quote", "\"", "\""], ["open (?:brackets?|parenthes[ie]s)", "close (?:brackets?|parenthes[ie]s)", "(", ")"]],
    guess: [["colon", ":"]],
    after: "an?|the|this|that|these|those|each|every|his|her|their|our|your|my|its|in|of|to|per|by|with|without|and|or|another|inverted|one|first|second|third|last|final|no|any|left|right|sigmoid|ascending|descending|transverse|distal|proximal|whole|entire|spastic|irritable|large|bowel|normal|descended|perforated|redundant|sigmoidal|rectum|stomach",
    before: "of|in|for|to|on|about|with|under|from|between|is|was|has|cancer|carcinoma|polyps?|resection|surgery|screening|biops(?:y|ies)|wall|mucosa|adenomas?|normal|clear|unremarkable|appears?|looks?|showed|shows|and|or|\\d+",
  },
  de: {
    marks: [["komma", ","], ["semikolon|strichpunkt", ";"], ["doppelpunkt", ":"], [byItself("punkt"), "."], ["fragezeichen", "?"], ["ausrufezeichen", "!"]],
    breaks: `neue zeile|nächste zeile|neuer absatz|nächster absatz|${byItself("absatz")}`,
    pairs: [["anführungszeichen (?:unten|auf|anfang)", "anführungszeichen (?:oben|zu|ende)", "„", "“"], ["klammer auf", "klammer zu", "(", ")"]],
    guess: [[atEnd("punkt"), "."]],
    after: "der|die|das|den|dem|des|eine?[nmrs]?|kein\\p{L}*|dies\\p{L}*|jed\\p{L}*|jen\\p{L}*|welch\\p{L}*|im|am|zum|vom|beim|\\p{L}+(?:st|sch|ig|lich)e[nmrs]?|erste[nmrs]?|zweite[nmrs]?|nächste[nmrs]?|auf|mein\\p{L}*|sein\\p{L}*|ihr\\p{L}*|\\p{L}*(?:gut|schlecht|wund|strittig|offen|neu|alt|letzt|einzig|klein|groß)e[nmrs]?|wunder|toter|einzelner?",
    before: "der|des|von|für|im|in|ist|war|und|oder|um|\\d+",
  },
  es: {
    marks: [["punto y coma", ";"], [`punto y seguido|punto final|${byItself("punto")}`, "."], [byItself("coma"), ","], [byItself("dos puntos"), ":"], ["signo de interrogación", "?"], ["signo de exclamación", "!"]],
    breaks: "punto y aparte|punto aparte|nueva línea|nuevo párrafo",
    pairs: [["abr\\p{L}+ comillas", "(?:cierr\\p{L}+|cerr\\p{L}+) comillas", "«", "»"], ["abr\\p{L}+ paréntesis", "(?:cierr\\p{L}+|cerr\\p{L}+) paréntesis", "(", ")"]],
    guess: [["coma", ","], ["dos puntos", ":"], [atEnd("punto"), "."]],
    after: "una?|el|la|los|las|este|esta|ese|esa|cada|su|sus|en|de|del|al|que|no|cuando|si|se|lo|usted|mientras|aunque|quizás?|tal vez|primer[oa]?|segund[oa]|últim[oa]|otr[oa]|estos|esos|entre|con|sin|y|o|a|hasta|unos|unas|son|hay|pon\\p{L}+|puso|pusieron|dio|dieron|dar|lleva|quedan?|retir\\p{L}+|buen|mal|mejor|peor|gran|mismo|único|solo|primer|tercer|cierto|algún|ningún|medio|estado",
    before: "de|del|en|por|que|para|entre|inducido|diabétic\\p{L}*|profundo|etílico|hepátic\\p{L}*|vigil|superficial|\\d+",
  },
  fr: {
    marks: [["point[- ]virgule", ";"], ["virgule", ","], [`point final|${byItself("point")}`, "."], [byItself("deux[- ]points"), ":"], ["point d['’]interrogation", "?"], ["point d['’]exclamation", "!"]],
    breaks: "(?:point,? )?à la ligne|nouveau paragraphe|nouvelle ligne",
    pairs: [["(?:ouvr\\p{L}+|entre|en)(?: les)? guillemets", "ferm\\p{L}+(?: les)? guillemets|fin de citation", "« ", " »"], ["ouvr(?:ez|ir|e)(?: la| les)? parenthèses?", "ferm(?:ez|er|e)(?: la| les)? parenthèses?", "(", ")"]],
    guess: [["deux[- ]points", ":"], [atEnd("point"), "."]],
    after: "une?|le|la|les|l|ce|cet|cette|ces|chaque|son|sa|ses|leur|notre|votre|mon|ma|de|du|des|au|aux|à|en|sur|par|premier|première|dernier|dernière|autre|aucun|nul|pêche|aller|passer|quel|tout|et|ou|mis|mise|avec|a|sont|bon|mauvais|petit|gros|seul|même|second|deuxième|troisième|certain|tel|quelque|posé|fait",
    before: "de|du|des|d|en|sur|par|qui|que|où|à|ont|sont|\\d+",
  },
  pt: {
    marks: [["ponto e vírgula", ";"], ["vírgula", ","], [`ponto final|${byItself("ponto")}`, "."], [byItself("dois[- ]pontos"), ":"], ["ponto de interrogação", "?"], ["ponto de exclamação", "!"]],
    breaks: `(?:nova|próxima) linha|(?:novo|próximo) parágrafo|${byItself("parágrafo")}`,
    pairs: [["abr\\p{L}+ aspas", "fech\\p{L}+ aspas", "“", "”"], ["abr\\p{L}+ parênteses?", "fech\\p{L}+ parênteses?", "(", ")"]],
    guess: [["dois[- ]pontos", ":"], [atEnd("ponto"), "."]],
    after: "uma?|o|a|os|as|este|esta|esse|essa|nesse|neste|desse|deste|cada|seu|sua|em|no|na|de|do|da|dos|das|ao|à|por|que|primeir[oa]|segund[oa]|últim[oa]|outr[oa]|nenhum|certo|entre|com|sem|e|ou|a|até|uns|são|há|deu|deram|dar|leva|bom|mau|melhor|pior|grande|mesmo|único|só|primeiro|terceiro|algum|meio",
    before: "de|do|da|em|no|na|por|que|para|entre|\\d+",
  },
  ja: {
    marks: [["読点|カンマ|コンマ", "、"], ["句点|ピリオド", "。"], ["中黒|中点", "・"], ["疑問符|はてなマーク", "？"], ["コロン", "："]],
    breaks: "改行|(?:新しい|新|次の|別の)?段落",
    pairs: [["(?:かぎ|鉤|カギ)(?:かっこ|括弧|カッコ)(?:開き|開く|ひらく|始め)?", "(?:かぎ|鉤|カギ)(?:かっこ|括弧|カッコ)(?:閉じる?|とじる?|終わり)", "「", "」"], ["(?:かっこ|括弧|カッコ)(?:開き|開く|ひらく|始め)?", "(?:かっこ|括弧|カッコ)(?:閉じる?|とじる?|終わり)", "（", "）"]],
    guess: [],
    after: "の|この|その|各|第|と|や",
    before: "の|を|が|は|に|で|と|し|や|も",
  },
  ko: {
    marks: [["쉼표", ","], ["마침표", "."], ["물음표", "?"], ["느낌표", "!"], ["쌍점|콜론", ":"], ["쌍반점|세미콜론", ";"]],
    breaks: "줄 ?바꿈|줄 ?바꾸고|새 ?문단|새 줄|다음 줄",
    pairs: [["(?:큰|작은)?따옴표(?: (?:열고|열기|시작))?", "(?:큰|작은)?따옴표 (?:닫고|닫기|끝)", "\"", "\""], ["괄호 (?:열고|열기)", "괄호 (?:닫고|닫기)", "(", ")"]],
    guess: [],
    after: "이|그|저|한|두|첫|각|모든",
    before: "하나|두 개|세 개|및",
  },
  zh: {
    marks: [["逗[號号]", "，"], ["句[號号]", "。"], ["[問问][號号]", "？"], ["冒[號号]", "："], ["分[號号]", "；"], ["[頓顿][號号]", "、"], ["[驚惊][嘆叹][號号]|感[嘆叹][號号]", "！"]],
    breaks: "[換换]行|(?:新|下一)段落|下一段|另起(?:新的)?一[段行]|另起段落",
    pairs: [["(?:上|左|前)引[號号]", "(?:下|右|後|后)引[號号]", "「", "」"], ["(?:上|左|前)括[號号]", "(?:下|右|後|后)括[號号]", "（", "）"]],
    guess: [],
    after: "[畫画劃划][下上]|個|个|的|一|這|这|那|打|加|用|少|多|是",
    before: "的|是|要|和|後面|后面|前面|分隔",
  },
};

const code = (language: string | null) => (language ?? "").toLowerCase().split("-")[0]!;
const marksOf = (language: string | null): Marks | null => MARKS[code(language)] ?? null;
const HAN = new Set(["ja", "zh"]);

/* What the speech model wrote around the word goes with it: ", comma, " is one comma. */
const AROUND = `(?:(?![.,]\\d)[\\s,.;:，。、；：…${BEGINS}])*`;

interface Finders {
  marks: [RegExp, string][];
  breaks: RegExp;
  pairs: RegExp[];
  guess: [RegExp, string][];
  /** Any of these words at all; most lines hold none, and are done with it. */
  any: RegExp;
}
const made = new Map<string, Finders>();
function findersOf(language: string | null): Finders | null {
  const m = marksOf(language);
  if (!m) return null;
  const known = made.get(code(language));
  if (known) return known;
  const han = HAN.has(code(language));
  const [start, end] = han ? ["", ""] : ["(?<![\\p{L}\\p{N}])", "(?![\\p{L}\\p{N}])"];
  const alone = (words: string) => `${han ? `(?<!${m.after.split("|").join(")(?<!")})` : `(?<!(?<![\\p{L}\\p{N}])(?:${m.after})[\\s'’]+)`}${start}(?:${words})${end}(?!\\s*${han ? `(?:${m.before})` : `(?<=\\s)(?:${m.before})(?![\\p{L}\\p{N}])`})`;
  /* "Zwei Komma fünf" is a number. */
  const every = [...m.marks, ...m.guess];
  const number = `(?<!(?:\\d|(?<![\\p{L}])(?:${NUMBER_WORDS}))\\s+(?=(?:${every.map(([w]) => w).join("|")})\\s+(?:\\d|(?:${NUMBER_WORDS})(?![\\p{L}]))))`;
  const finder = ([words, mark]: [string, string]): [RegExp, string] => [new RegExp(`(${AROUND})${han ? "" : number}${alone(words)}(${AROUND})`, "giu"), mark];
  const f: Finders = {
    marks: m.marks.map(finder),
    guess: m.guess.map(finder),
    breaks: new RegExp(`(${AROUND})${alone(m.breaks)}(${AROUND})`, "giu"),
    /* Chinese and Japanese put no pause around a bracket, and Korean hangs its particle on the closing word. */
    pairs: m.pairs.map(([open, close]) => new RegExp(`${han ? "[，、,]?" : start}(?:${open})${end}${AROUND}((?:(?!(?:${close})).)+?)${AROUND}(?:${close})${han ? "[，、,]?" : code(language) === "ko" ? "" : end}`, "giu")),
    any: new RegExp([...every.map(([words]) => words), m.breaks, ...m.pairs.map(([open]) => open)].join("|"), "iu"),
  };
  made.set(code(language), f);
  return f;
}

const STOPS = /[.!?。！？]$/u;
const upper = (s: string) => s.replace(/^([\s"„«“「(]*)(\p{Ll})/u, (_, before: string, c: string) => before + c.toUpperCase());

export interface Spoken {
  text: string;
  /** A word was taken for punctuation that can also be a word of its own. */
  guessed: boolean;
}

/** The dictated punctuation put in; what is talked about rather than dictated ("add a comma") is left as it was said. */
export function withMarks(text: string, language: string | null): Spoken {
  const f = findersOf(language);
  if (!f?.any.test(text)) return { text, guessed: false };
  const han = HAN.has(code(language));
  const gap = han ? "" : " ";
  let out = text;
  marksOf(language)!.pairs.forEach(([, , left, right], i) => (out = out.replace(f.pairs[i]!, (_, inside: string) => left + inside + right)));
  let guessed = false;
  for (const [re, mark] of [...f.marks, ...f.guess]) {
    const ends = STOPS.test(mark);
    const before = out;
    out = out.replace(re, (all: string, _before: string, _after: string, at: number, whole: string) => {
      const rest = whole.slice(at + all.length);
      /* "A question mark over the diagnosis": in the middle of a sentence it is not the end of one. */
      if (/[?!？！]/.test(mark) && rest && !/^\p{Lu}/u.test(rest)) return all;
      if (!rest && !ends) return mark;
      const lead = code(language) === "fr" && /[;:?!]/.test(mark) ? " " : "";
      return `${lead}${mark}${rest ? gap : ""}${ends && rest ? BEGINS : ""}`;
    });
    if (out !== before && f.guess.some(([g]) => g === re)) guessed = true;
  }
  out = out.replace(f.breaks, (all: string, _b: string, _a: string, at: number, whole: string) => {
    const said = whole.slice(0, at);
    const rest = whole.slice(at + all.length);
    if (!said || !rest) return said && !STOPS.test(said) ? (han ? "。" : ".") : "";
    return `${STOPS.test(said) ? "" : han ? "。" : "."}\n${BEGINS}`;
  });
  out = out.replace(new RegExp(`${BEGINS}(.?)`, "gu"), (_, c: string) => c.toUpperCase());
  if (!/[\p{L}\p{N}]/u.test(out)) return { text: "", guessed: false };
  return { text: out === text ? text : upper(out.trim()), guessed };
}

/** Whether a dictated line asks for a new paragraph before its words or after them; one that says nothing else asks for it after. */
export function breaksOf(text: string, language: string | null): { before: boolean; after: boolean } {
  const f = findersOf(language);
  const rest = f?.any.test(text) ? text.replace(f.breaks, "\n") : "";
  if (!rest.includes("\n")) return { before: false, after: false };
  return { before: /^[^\p{L}\p{N}]*\n/u.test(rest) && /[\p{L}\p{N}]/u.test(rest), after: /\n[^\p{L}\p{N}]*$/u.test(rest) };
}
