import { evidenceTerms } from "../rag/citations";
import { compiled } from "./compiled";
import { amountsOf } from "./facts";
import { isGreeting, isIdle, isOwnName } from "./headings";
import { breaksOf, withMarks } from "./spoken";
import { brokenOff, carriedOver, findCue, mayCorrect, past, speaksAbout, speaksOfDictation, speaksOfItself, takeBack } from "./takeBack";
import { CJK, sentences } from "./transcript";
import type { TranscriptLine } from "./types";

/** A dictated line as it should read on paper. "" when it was only a command, or was taken back by the speaker. */
export interface CleanLine {
  no: number;
  text: string;
  /** The speaker took something back here, or a word may have been punctuation: worth a look before it is filed. */
  check?: true;
}

interface Speech {
  /** Sounds that are never words in this language; "um" is a filler in English and "a" in Portuguese. */
  fillers: RegExp;
  /** Words that stand twice in a sound sentence: "nous nous voyons", "moved in in May". */
  twice?: RegExp;
  /** A line that is nothing but a layout command. */
  layout: RegExp;
}

const word = (words: string, flags = "giu") => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, flags);
/* "5 mm" is a size, "Mm, five" is a filler: only where a sentence or a part of one begins. */
const HUM = "(?<=(?:^|[,.;:!?…])\\s*)(?:h+m+|m{2,})";
const whole = (words: string) => new RegExp(`^(?:${words})$`, "iu");

const SPEECH: Record<string, Speech> = {
  en: {
    fillers: word(`u+m+|u+h+|uhm+|erm+|${HUM}`),
    twice: whole("had|that|in|on"),
    layout: whole("(?:new|next) (?:line|paragraph)|full stop|period"),
  },
  de: {
    fillers: word(`ä+h+m*|ö+h+m*|${HUM}`),
    twice: whole("die|sie|das|der"),
    layout: whole("neue zeile|neuer absatz|absatz|punkt"),
  },
  es: {
    fillers: word(`e+h+m*|e+m+|${HUM}`),
    layout: whole("punto y aparte|punto aparte|nueva línea|nuevo párrafo|punto y seguido|punto"),
  },
  fr: {
    fillers: word("e+u+h+|h+e+u+|h+u+m+"),
    twice: whole("nous|vous"),
    layout: whole("(?:point,? )?à la ligne|nouveau paragraphe|nouvelle ligne|point final|point"),
  },
  pt: {
    fillers: word(`h+u+m+|a+h+n+|e+h+m+|${HUM}`),
    layout: whole("nova linha|novo parágrafo|ponto final|ponto"),
  },
  ja: {
    fillers: /(?:え[ーえ]+っ?と?|えっと|あの[ーう]+|う[ーう]+ん)[、,]?\s*/gu,
    layout: /^(?:改行|段落|句点)$/u,
  },
  ko: {
    fillers: /(?<![\p{L}\p{N}])(?:음+|어+|으음+)(?![\p{L}\p{N}])[,.…]?\s*/gu,
    layout: /^(?:줄 ?바꿈|새 문단|마침표)$/u,
  },
  zh: {
    fillers: /(?:嗯+|呃+)[，,、]?\s*/gu,
    layout: /^(?:換行|换行|句號|句号|新段落)$/u,
  },
};

const speechOf = (language: string | null): Speech | null => SPEECH[(language ?? "").toLowerCase().split("-")[0]!] ?? null;

const bare = (text: string) => text.replace(/^[\s.,;:!?…。！？、，]+|[\s.,;:!?…。！？、，]+$/gu, "");
/** What needs no understanding: fillers, a word said twice, the first letter, the end mark. */
export function plainTidy(text: string, language: string | null): string {
  const speech = speechOf(language);
  if (speech?.layout.test(bare(text))) return "";
  /* French writes a space before these. */
  const tight = /^fr/i.test(language ?? "") ? "…" : ";:!?…";
  let out = speech ? text.replace(speech.fillers, CJK.test(text) ? "" : " ") : text;
  out = out
    .replace(/(?<![\p{L}\p{N}])(\p{L}{1,4})(?:\s+\1)+(?![\p{L}\p{N}])/giu, (all: string, once: string) => (speech?.twice?.test(once) ? all : once))
    .replace(compiled(`\\s+([${tight}]|[.,](?!\\d))`, "gu"), "$1")
    .replace(/([,;:])(?:\s*[,;:])+/gu, "$1")
    .replace(/^(?:[\s;:…、，]|[.,](?!\d))+/u, "")
    .replace(/,\s*([.!?])/gu, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (!/[\p{L}\p{N}]/u.test(out)) return "";
  if (amountsOf(out).join() !== amountsOf(text).join()) return text.trim();
  return out === text.trim() ? out : out.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}

/* "Ten, no, fifteen, sorry, five": more than this in one line is not a correction. */
const TAKEN_BACK = 6;

/**
 * A dictation as it should read: fillers out, spoken punctuation in, what the speaker took back carried out. By code
 * alone, so it is there at once on every phone; what code cannot place stays as it was spoken, marked. A line somebody
 * put right by hand, or that has its clean text already, keeps it.
 */
export function cleanByCode(lines: readonly TranscriptLine[], language: string | null): CleanLine[] {
  const clean: CleanLine[] = [];
  const put = (no: number, text: string, check: boolean): CleanLine => ({ no, text, ...(check && text && { check: true as const }) });
  let before = -1;
  /* A correction the line before broke off, waiting for its right words: the line it is on, and the one it is about. */
  let hung: { on: number; about: number; sure: boolean } | null = null;
  for (const [i, line] of lines.entries()) {
    const due = hung;
    hung = null;
    if (line.clean !== undefined || line.edited) {
      clean.push(put(line.no, line.clean ?? line.text, !!line.check));
    } else {
      const said = withMarks(plainTidy(line.text, language), language);
      let { text, guessed: check } = said;
      let stays = false;
      const over = due && carriedOver(clean[due.on]!.text, text, due.about === due.on ? null : clean[due.about]!.text, language!);
      if (over) {
        clean[due.on] = put(clean[due.on]!.no, "", false);
        clean[due.about] = put(clean[due.about]!.no, over.right, true);
        before = due.about;
        text = over.rest;
      } else if (due?.sure && mayCorrect(clean[due.about]!.text, text, language!)) check = true;
      for (let from = 0, n = 0; n < TAKEN_BACK; n++) {
        const cue = findCue(text, language, from);
        if (!cue) break;
        const earlier = before < 0 || lines[before]!.edited ? null : clean[before]!.text;
        const taken = takeBack(text, cue, earlier, language!);
        if (!taken) {
          if (cue.kind !== "bare" && !(cue.kind === "weak" && cue.opens)) {
            check = true;
            /* "Weight is 171." "No, sorry, 174.": of the two it is the first that is wrong. */
            if (!text.slice(0, cue.from).trim()) {
              stays = true;
              if (earlier) clean[before]!.check = true;
            }
          }
          from = past(cue);
          continue;
        }
        if (taken.earlier === undefined) check = true;
        else clean[before] = put(clean[before]!.no, taken.earlier, true);
        text = taken.text;
        from = 0;
      }
      const broken = brokenOff(text, language);
      const about = broken && /[\p{L}\p{N}]/u.test(text.slice(0, broken.from)) ? i : before;
      if (broken && about >= 0 && !lines[about]!.edited) hung = { on: i, about, sure: broken.sure };
      if (stays || speaksOfDictation(text, language)) {
        const at = speaksAbout(text, clean.map((c, n) => (lines[n]!.edited ? "" : c.text)), language!);
        if (at >= 0) clean[at]!.check = true;
      }
      clean.push(put(line.no, text, check || Boolean(broken?.sure) || speaksOfItself(text, language)));
    }
    if (clean[i]!.text) before = i;
  }
  return clean;
}

/** The clean text as it is read: what was only "er" is gone, and a spoken "new paragraph" begins one. */
export function cleanLines(lines: readonly TranscriptLine[], language: string | null): TranscriptLine[] {
  const out: TranscriptLine[] = [];
  let begins = false;
  for (const l of lines) {
    const text = l.clean ?? l.text;
    const asked = breaksOf(l.text, language);
    if (text) out.push({ ...l, text, ...((begins || asked.before) && out.length && { begins: true as const }) });
    begins = asked.after || (begins && !text);
  }
  return out;
}

const TITLE_CHARS = 64;

/** "eBay" keeps its letter. */
export const capital = (title: string): string => title.replace(/^\p{Ll}(?=[\p{Ll}\s])/u, (c) => c.toUpperCase());

/** A dictation nobody named is called by how it begins. */
export function titleFrom(clean: readonly CleanLine[], language: string | null = null): string {
  const tells = clean.filter((c) => !isIdle(c.text, language) && !isGreeting(c.text, language) && !isOwnName(c.text, language));
  const first = [...tells, ...clean].find((c) => evidenceTerms(c.text).size > 1)?.text ?? clean.find((c) => c.text)?.text ?? "";
  const sentence = capital(bare(sentences(first)[0] ?? ""));
  const most = CJK.test(sentence) ? TITLE_CHARS / 2 : TITLE_CHARS;
  if (sentence.length <= most) return sentence;
  const cut = sentence.slice(0, most);
  /* "Attendance on Helen Carter at our office, 9 November" says it; "…, 35 minutes" may go. */
  const clause = Math.max(...[...cut.matchAll(/[，、；]|[,;:](?=\s)/gu)].map((m) => m.index));
  if (clause > most / 2) return bare(cut.slice(0, clause));
  const space = cut.lastIndexOf(" ");
  return `${bare(space > most / 2 ? cut.slice(0, space) : cut)}…`;
}
