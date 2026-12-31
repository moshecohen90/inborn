import { cleanTranscript } from "../voice/transcript";
import { compiled } from "./compiled";
import type { TranscriptLine } from "./types";

/** What a speech engine returns for one slice; times are relative to the slice. */
export interface HeardSegment {
  text: string;
  startMs: number;
  endMs: number;
}

export interface SpeechSpan {
  startMs: number;
  endMs: number;
}

export type HeardLine = Omit<TranscriptLine, "no">;

/* Lines read as speech: long enough to make sense alone, short enough to tap and hear. */
const LINE_CHARS = 180;
const LINE_MS = 14_000;

const HAN_KANA = "[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}]";
const APART: Record<string, RegExp> = {
  ja: new RegExp(`(?<=\\d) +(?=${HAN_KANA})|(?<=${HAN_KANA}) +(?=\\d)`, "gu"),
  zh: new RegExp(`(?<=\\d) +(?=${HAN_KANA})|(?<=${HAN_KANA}) +(?=\\d)`, "gu"),
  ko: /(?<=\d) +(?=(?:년|월|일|시|분|주|개월|명|회|원|만|천|백|억|세|건))/gu,
};

/** "8 万 5000 円", "10 월 31 일": the writer sets numbers apart the way English does, print in these languages does not. */
export const closeUp = (text: string, language: string | null): string => {
  const apart = APART[(language ?? "").toLowerCase().split("-")[0]!];
  return apart ? text.replace(apart, "") : text;
};

/* CJK has no spaces and carries more per character. */
export const CJK = /[぀-ヿ一-鿿가-힯]/u;

/* Whisper was trained on subtitles and writes these over silence and noise. Whole-line matches only. */
const PHANTOMS: readonly RegExp[] = [
  /^(thanks?( you)?( so much| very much)?( for (watching|listening))?|thank you for your (time|attention)|((please|don't forget to|remember to|like( this video)?|and) )*subscribe( (to|for|and) .*(channel|videos?|bell|notifications?|updates).*)?|see you (in the )?next (time|video)|bye([- ]bye)?|you)$/,
  /^((subtitles?|captions?) by .*|(transcri(bed|ption)|translat(ed|ion)) by (casting ?words|eso|releska|rev|otter|http|www).*)$/,
  /amara\.?org|steamteamextra/,
  /^(untertitel(ung)? (im auftrag|von|der|des) .*|vielen dank( fürs zuschauen)?|das war's)$/,
  /^(sous-titr(es|age).*|merci d'avoir regardé( (cette|la|ma|notre) vidéo.*)?)$/,
  /^(subtítulos.*(comunidad|realizados).*|gracias por ver( (el|este|los|nuestro) v[ií]deos?)?|¡?suscríbete( (al|a mi|a nuestro|a este) canal.*| y .*)?)$/,
  /^(legendas? (pela|por).*|obrigad[oa] por assistir.*|inscreva-se( no (nosso |meu )?canal.*)?)$/,
  /^(ご視聴ありがとうございました|チャンネル登録(.*(お願い|よろしく|してね|してください|高評価).*)?|おやすみなさい)$/,
  /^(시청해 ?주셔서 감사합니다|구독(.{0,6}(좋아요|부탁|눌러|알림 ?설정).*)?|mbc 뉴스.*|한글자막.*)$/,
  /^(请不吝点赞.*|請不吝點贊.*|字幕(由|by|志愿者|志願者).*|谢谢(观看|大家)|謝謝(觀看|大家))$/,
];

const bare = (text: string) =>
  text
    .toLowerCase()
    .replace(/[.,:](?!\p{N})|[!?;…"“”。！？、，]+/gu, "")
    .replace(/\s+/g, " ")
    .trim();

export const isPhantom = (text: string): boolean => {
  const t = bare(text);
  return !t || PHANTOMS.some((p) => p.test(t));
};

/** Collapses "I I I I I" and "no no no no no": more than three of the same run of words is a decoder loop, not speech. A number said over and over stays: it may be a file number. */
export function unloop(text: string): string {
  let out = text.replace(/(\p{L})\1{5,}/gu, "$1");
  for (let words = 10; words >= 1; words--) {
    const unit = `((?:[^\\s]+\\s+){${words - 1}}[^\\s]+)`;
    out = out.replace(compiled(`(^|\\s)${unit}(?:\\s+\\2){3,}(?=\\s|$)`, "giu"), (all: string, lead: string, said: string) => (/\p{N}/u.test(said) ? all : lead + said));
  }
  return out.replace(/(.{2,12}?)\1{5,}/gu, (all: string, said: string) => (/\p{L}/u.test(said) && !/\p{N}/u.test(said) ? said : all));
}

const HAN_OR_KANA = "ぁ-ヿ一-鿿";
const BESIDE = new RegExp(`(?<=[${HAN_OR_KANA}」』）])\\s*([,?!:;])\\s*|\\s*([,?!:;])\\s*(?=[${HAN_OR_KANA}])`, "gu");
const STOP = new RegExp(`(?<=[${HAN_OR_KANA}])\\.(?=\\s*(?:[${HAN_OR_KANA}]|$))\\s*`, "gu");
/* The listener writes a breath between two Chinese phrases as "-": "痕跡-沒有打洞". */
const BREATH = /(?<=[一-鿿])\s*-\s*(?=[一-鿿])/gu;
/* It also puts an aside in brackets, "三萬四千元(抱歉)三萬六千元", and whole sentences in quotes or brackets; nobody says either. */
const ASIDE = new RegExp(`(?<=[${HAN_OR_KANA}])\\s*[(（]([^()（）]*)[)）]\\s*(?:(?=[${HAN_OR_KANA}])|(?=[。.！？]|$)())`, "gu");
const QUOTED = /(?<=^|[。！？])\s*[“"「『]([^”"」』]*)(?:([。！？])[”"」』]|[”"」』]([。！？]))/gu;
const BRACKETED = /(?<=^|[。！？])\s*[(（]([^()（）]*[。！？])\s*[)）]/gu;
const WIDE: Readonly<Record<string, string>> = { "?": "？", "!": "！", ":": "：", ";": "；" };

/** "出源記錄, 當事人" gets the marks its script uses; "18,000" keeps its own. */
function wideMarks(text: string): string {
  const comma = /[ぁ-ヿ]/u.test(text) ? "、" : "，";
  return (comma === "，" ? text.replace(BREATH, comma) : text)
    .replace(ASIDE, (_, said: string, last?: string) => `${comma}${said}${last ?? comma}`)
    .replace(BESIDE, (_, after?: string, before?: string) => WIDE[(after ?? before)!] ?? comma)
    .replace(STOP, "。")
    .replace(QUOTED, "$1$2$3")
    .replace(BRACKETED, "$1");
}

/* Polite Japanese ends a sentence with one of these, unless what follows hangs on it: "ですが", "ますので", "ましたら", "失礼しました、17万円". */
const JA_END = /(?<!失礼し|失礼いたし|間違え|間違い)(?:です|ます|でした|ました|ません(?:でした)?|でしょう|ましょう|ください)(?:よね|か(?!ら|ど|も)|ね|よ(?!う|り))?(?:、|(?=[^\s、。！？」』）]))(?!が|か|ので|のに|の|けど|けれど|し(?!かし|たが|ばらく)|と(?!ても|りあえず|ころで|ころが)|っ|ら|れ|ば|で(?!は|も)|ね|よ|件|場合|際|時(?!々)|通り|こと|もの|ため|はず|わけ|以上|ま(?:し|せ|す))/gu;
/* Said without a breath for longer than this, a Japanese slice came back with no stops at all. */
const JA_UNBROKEN = 25;

const withStops = (text: string): string =>
  /[ぁ-ヿ]/u.test(text) ? text.replace(/[^。！？]+/gu, (run) => (run.length > JA_UNBROKEN ? run.replace(JA_END, (end) => `${end.replace("、", "")}。`) : run)) : text;

/* A slice ends at a pause, so one of these at its end closed the sentence even when the listener wrote no stop. */
const JA_CLOSED = /(?<!失礼し|失礼いたし|間違え|間違い)(?:です|ます|でした|ました|ません(?:でした)?|でしょう|ましょう|ください)(?:よね|か|ね|よ)?$/u;

/* Abbreviations and decimals stay whole. */
export const SENTENCE_END = /(?<=[^\s.]{2}[.!?…])(?<!^(?:[-•·*]\s)?\p{N}{2}\.)(?<!(?:^|[\s(])(?:Dra?|Mrs?|Ms|Prof|Sra?|Srta|Sig|Avv|Avda?|Hr|Fr|St|Ing|Exm[oa]|bzw|inkl|zzgl|ca)\.)(?<!(?:^|[\s(])(?:\p{L}*[Ss]tr|N[ro]|[Aa]rt|Abs|Tel|Ref|[Pp][aá]gs?|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|O[ck]t|Nov|De[cz]|Dic)\.(?=\s+\p{N}))(?<!\s\p{N}{2}\.(?=\s+(?:Jan|Feb|Mär|Apr|Mai|Jun|Jul|Aug|Sep|Okt|Nov|Dez)))\s+(?=[\p{Lu}\p{Lo}\p{N}"“¿¡])|(?<=[。！？])(?![”"’」』）)])\s*|(?<=[。！？][”"’」』）)])(?!と)\s*|\n+/u;

const HANGUL = /[가-힣]/u;
/* What no Korean line may part: a date written with full stops, "2027. 1. 15.", and the word after it; figures and their units, "3,000만 원", "오후 6시 30분"; "끝.", which closes an official letter. */
const KO_DAY = String.raw`(?<![\d.])(?:(?:\d{4}|['’‘]\d{2})\.\s*\d{1,2}\.(?:\s*\d{1,2}\.)?|\d{1,2}\.\s*\d{1,2}\.)(?!\d)(?:\s+(?=[가-힣]))?`;
const KO_FIGURE = String.raw`(?<=\d[가-힣]{0,2}|오전|오후)\s+(?=\d)|(?<=[\d천만억])\s+(?=[천만억]*\s?원)`;
const KO_TOGETHER = new RegExp(`${KO_DAY}|${KO_FIGURE}|(?<=\\.)\\s+(?=끝\\.?$)`, "gu");
/* At the foot of a letter the date stands alone. */
const DATE_ALONE = /^\d{4}\.\s*\d{1,2}\.\s*\d{1,2}\.$/u;
/* Stands for a space no line may end at. */
const HELD = "\uFDD0";
/* Where a long Korean sentence takes a breath; "하여 주시기", "하고 있습니다" and "에 관하여" go on. */
const KO_CLAUSE = /(?:며|므로|지만|는데|는바|거나|으나|되나|[오으하되이]니|[으하되이시다려]면|[하되있없았었였겠않이시받]고|드리고|도록|(?<![관대통위의인])하여|되어|[해어아라]서|경우(?:에는|에|는)?)\s(?!주|드|드립|있|싶|계시|보[시아]|두|놓|[하되됩된할합]|안\s)/gu;

/** The last place in `window` a sentence can be cut at, -1 without one. */
function clauseEnd(window: string): number {
  const comma = Math.max(window.lastIndexOf(", "), window.lastIndexOf("; "), window.lastIndexOf("、"), window.lastIndexOf("，"));
  if (!HANGUL.test(window)) return comma;
  const last = [...window.matchAll(KO_CLAUSE)].pop();
  return Math.max(comma, last ? last.index + last[0].length - 1 : -1);
}

/** Sentence ends, then clause ends for a speaker who never stops. */
export function sentences(said: string): string[] {
  const parts: string[] = [];
  const korean = HANGUL.test(said);
  if (DATE_ALONE.test(said)) return [said];
  const text = korean ? said.replace(KO_TOGETHER, (all) => all.replace(/\s+/gu, HELD)) : said;
  /* Korean says as much in a letter as Chinese does, and writes the spaces too. */
  const limit = korean ? (LINE_CHARS * 2) / 3 : CJK.test(text) ? LINE_CHARS / 2 : LINE_CHARS;
  for (const s of text.split(SENTENCE_END)) {
    let rest = s.trim();
    while (rest.length > limit) {
      const window = rest.slice(0, limit);
      let cut = clauseEnd(window);
      if (cut < limit / 3) cut = window.lastIndexOf(" ");
      if (cut < limit / 3) cut = limit - 1;
      parts.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) parts.push(rest);
  }
  return korean ? parts.map((p) => p.replaceAll(HELD, " ")) : parts;
}

/** The moment `share` (0..1) of the speech inside a segment has been spoken, stepping over its silences. */
function momentAt(share: number, segment: SpeechSpan, speech: readonly SpeechSpan[]): number {
  const spans = speech.map((s) => ({ startMs: Math.max(s.startMs, segment.startMs), endMs: Math.min(s.endMs, segment.endMs) })).filter((s) => s.endMs > s.startMs);
  if (!spans.length) return segment.startMs + share * (segment.endMs - segment.startMs);
  let left = share * spans.reduce((sum, s) => sum + s.endMs - s.startMs, 0);
  for (const s of spans) {
    const length = s.endMs - s.startMs;
    if (left < length) return s.startMs + left;
    left -= length;
  }
  return spans[spans.length - 1]!.endMs;
}

/** From here on a pause can make the better listener stop and drop what follows. */
const LONG_PAUSE_MS = 1000;
/** A cough before a pause is not heard by itself: asked about next to nothing, a speech model invents words. */
const SAID_MS = 1500;

/** The middle of the first long pause in a slice with something said before it, null without one. */
export function pauseIn(speech: readonly SpeechSpan[]): number | null {
  let said = 0;
  for (const [i, span] of speech.entries()) {
    const next = speech[i + 1];
    said += span.endMs - span.startMs;
    if (next && said >= SAID_MS && next.startMs - span.endMs >= LONG_PAUSE_MS) return Math.round((span.endMs + next.startMs) / 2);
  }
  return null;
}

/**
 * One slice of audio as transcript lines. Cohere answers a slice with a single segment, so its sentences are placed
 * by their share of the speech the voice detector heard; whisper's own segment times are kept.
 */
export function linesFromSlice(segments: readonly HeardSegment[], sliceStartMs: number, speech: readonly SpeechSpan[] = []): HeardLine[] {
  const lines: HeardLine[] = [];
  for (const segment of segments) {
    const text = withStops(wideMarks(unloop(cleanTranscript(segment.text.replace(/\uFFFD/gu, "")).replace(/\s*\n\s*/g, " "))));
    const parts = sentences(text.replace(JA_CLOSED, "$&。")).filter((p) => /[\p{L}\p{N}]/u.test(p));
    /* A made-up credit beside real speech stays: better a line too many than one lost. */
    if (parts.every(isPhantom)) continue;
    const total = parts.reduce((n, p) => n + p.length, 0);
    let before = 0;
    for (const part of parts) {
      const startMs = momentAt(before / total, segment, speech);
      before += part.length;
      const endMs = Math.max(startMs, momentAt(before / total, segment, speech));
      lines.push({ startMs: Math.round(sliceStartMs + startMs), endMs: Math.round(sliceStartMs + endMs), text: part });
    }
  }
  return joinShort(lines);
}

const ENDS = /[.!?…。！？]["”’)]?$/u;

const CLOSED = /[ぁ-ヿ一-鿿、。，！？」』）]/u;

/** Two pieces of text as one: Japanese and Chinese put no space between sentences, Korean does. */
export const joinText = (a: string, b: string): string => (!a || !b ? a + b : `${a}${CLOSED.test(a.slice(-1)) && CLOSED.test(b[0]!) ? "" : " "}${b}`);

/** Whisper breaks mid-sentence; a line that did not end joins the next one while both stay short. */
function joinShort(lines: readonly HeardLine[]): HeardLine[] {
  const out: HeardLine[] = [];
  for (const line of lines) {
    const last = out[out.length - 1];
    const fits = last && !ENDS.test(last.text) && line.startMs - last.endMs < 1200 && last.text.length + line.text.length < LINE_CHARS && line.endMs - last.startMs < LINE_MS;
    if (last && fits) {
      last.text = joinText(last.text, line.text);
      last.endMs = line.endMs;
    } else out.push({ ...line });
  }
  return out;
}

/** Numbers new lines after the ones already stored, dropping a line the previous slice already ended with. */
export function appendLines(previous: TranscriptLine | null, next: readonly HeardLine[]): TranscriptLine[] {
  const out: TranscriptLine[] = [];
  let last = previous;
  let same = 0;
  for (const line of next) {
    same = last && bare(last.text) === bare(line.text) ? same + 1 : 0;
    /* People do say "yes" twice; the third identical line in a row is the decoder repeating itself. */
    if (same >= 2 || (same === 1 && bare(line.text).length > 24)) continue;
    const numbered: TranscriptLine = { ...line, no: (last?.no ?? 0) + 1 };
    out.push(numbered);
    last = numbered;
  }
  return out;
}

export interface Paragraph {
  startMs: number;
  lines: TranscriptLine[];
}

/** Lines grouped for reading: a pause of two seconds or about a minute of talk starts a new paragraph. Who says "new paragraph" decides it alone. */
export function paragraphs(lines: readonly TranscriptLine[], pauseMs = 2000, longMs = 60_000): Paragraph[] {
  const out: Paragraph[] = [];
  const said = lines.some((l) => l.begins || l.text.includes("\n"));
  const breaks = (line: TranscriptLine, last: TranscriptLine, startMs: number) => line.startMs - last.endMs >= pauseMs || (line.startMs - startMs >= longMs && ENDS.test(last.text));
  for (const line of lines) {
    const open = out[out.length - 1];
    const last = open?.lines[open.lines.length - 1];
    if (!open || !last || (said ? line.begins : breaks(line, last, open.startMs))) out.push({ startMs: line.startMs, lines: [line] });
    else open.lines.push(line);
  }
  return out;
}

/** The line being spoken at `ms`, or the last one before it. */
export function lineAt(lines: readonly TranscriptLine[], ms: number): TranscriptLine | null {
  let lo = 0;
  let hi = lines.length - 1;
  let found: TranscriptLine | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid]!.startMs <= ms) {
      found = lines[mid]!;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/** 7:05, 1:02:09. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}
