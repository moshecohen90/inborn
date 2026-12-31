import type { Message } from "../llm/types";
import { evidenceTerms } from "../rag/citations";
import { placeMessages, placeSchema, sectionOf, lineKey, UNPLACED } from "./filing";
import { type Headed, headed, isGreeting, isIdle, isOwnName, isSignOff, namesMeeting, namesNewMatter } from "./headings";
import { planNotes, readJson, slices } from "./notes";
import { titleFrom, type CleanLine } from "./tidy";
import type { FormId, FormItem, RecordingForm, TranscriptLine } from "./types";

/** A document a dictation is put into. Its name and the names of its sections are the app's, in its language. */
export interface Form {
  id: FormId;
  group: "everyone" | "law" | "medicine";
  sections: readonly FormSection[];
}

export interface FormSection {
  id: string;
}

export const FORMS: readonly Form[] = [
  {
    id: "notes",
    group: "everyone",
    sections: [
      { id: "about" },
      { id: "points" },
      { id: "decided" },
      { id: "todo" },
      { id: "questions" },
    ],
  },
  {
    id: "attendance",
    group: "law",
    sections: [
      { id: "matter" },
      { id: "facts" },
      { id: "advice" },
      { id: "instructions" },
      { id: "actions" },
    ],
  },
  {
    id: "client",
    group: "law",
    sections: [
      { id: "background" },
      { id: "progress" },
      { id: "next" },
    ],
  },
  {
    id: "visit",
    group: "medicine",
    sections: [
      { id: "subjective" },
      { id: "objective" },
      { id: "assessment" },
      { id: "plan" },
    ],
  },
  {
    id: "referral",
    group: "medicine",
    sections: [
      { id: "reason" },
      { id: "history" },
      { id: "findings" },
      { id: "request" },
    ],
  },
  {
    id: "phone",
    group: "medicine",
    sections: [
      { id: "concern" },
      { id: "advice" },
      { id: "followup" },
    ],
  },
];

export const formOf = (id: string): Form | null => FORMS.find((f) => f.id === id) ?? null;

/** The note a letter is made from, and where in the letter each part of the note can go; the likeliest first. */
const NOTE_OF: Partial<Record<FormId, readonly [FormId, Record<string, readonly string[]>]>> = {
  client: ["attendance", { matter: ["background"], facts: ["background", "progress"], advice: ["next", "background"], instructions: ["progress", "next"], actions: ["next"] }],
  referral: ["visit", { subjective: ["history", "reason"], objective: ["findings"], assessment: ["findings", "reason"], plan: ["request", "history"] }],
};

interface Spoken extends Headed {
  /** The headings are those of the note, so none of them is ever repeated in the letter. */
  note?: true;
}

/** The sections the speaker named: the form's own, or in a letter those of the note it is made from. */
function spokenSections(form: Form, lines: readonly TranscriptLine[], language: string | null): Spoken {
  const own = headed(form, lines, language);
  const [id, into] = NOTE_OF[form.id] ?? [];
  const note = id && formOf(id);
  if (!note || !into) return own;
  const said = headed(note, lines, language);
  if (namedIn(said) <= namedIn(own)) return own;
  const out: Spoken = { ...said, under: new Map(), rest: new Map(), open: new Map(), whole: false, note: true };
  /* "One more thing about the facts" is a remark, two headings are the order of a note. */
  if (namedIn(said) < 2) return out;
  for (const [no, at] of said.under) {
    const may = [at, ...(said.open.get(no) ?? [])].flatMap((s) => into[s] ?? [UNPLACED]);
    out.under.set(no, may[0]!);
    out.open.set(no, new Set(may));
  }
  /* The letter prints titles of its own: "Going back to her history, …" stands under History there. */
  return { ...out, rest: new Map([...said.rest, ...own.rest]) };
}

const namedIn = ({ names, first, under }: Headed) => new Set([...names, ...first].map((no) => under.get(no))).size;

type Said = Omit<FormItem, "id">;

export interface FilledForm {
  title: string;
  items: Said[];
}

/** With the example, the kinds and an answer for every line these fill the context. */
const PLACE_TOKENS = 1400;
const PLACE_LINES = 40;

/** How many lines a speaker takes to say what this is about. */
const OPENING = 4;

/** The lines that leave a trace in the document, in their clean words. */
const speakable = (lines: readonly TranscriptLine[], clean: readonly CleanLine[], language: string | null) => {
  const texts = new Map(clean.map((c) => [c.no, c]));
  const kept = lines.flatMap(({ no, startMs, endMs }): TranscriptLine[] => {
    const c = texts.get(no);
    return c?.text ? [{ no, startMs, endMs, text: c.text, ...(c.check && { check: c.check }) }] : [];
  });
  while (kept.length > 1 && isSignOff(kept[kept.length - 1]!.text, language)) kept.pop();
  /* "Attendance note." is printed above the page already. After anything else that was said, "Referral letter." is something to do. */
  const begins = kept.slice(0, OPENING).findIndex((l) => !isIdle(l.text, language) && !isGreeting(l.text, language));
  if (begins >= 0 && kept.length > 1 && isOwnName(kept[begins]!.text, language)) kept.splice(begins, 1);
  return kept;
};

const placedItem = (l: TranscriptLine, section: string): Said => ({ section, text: l.text, lines: [l.no], ...(l.check ? { check: true as const } : {}) });

const inOrder = (form: Form, items: Said[]): Said[] => {
  const order = [...form.sections.map((s) => s.id), UNPLACED];
  return items.sort((a, b) => order.indexOf(a.section) - order.indexOf(b.section) || a.lines[0]! - b.lines[0]!);
};

/**
 * A dictation whose speaker named the sections: they sorted it themselves, and no model is asked. Null when they did
 * not. After going back to a section they may never say where they went on: with `sure` that is null as well, without
 * it those sentences stay unplaced.
 */
export function placeByName(form: Form, lines: readonly TranscriptLine[], clean: readonly CleanLine[], language: string | null, sure = false): FilledForm | null {
  const kept = speakable(lines, clean, language);
  const { under, names, rest, open, whole } = spokenSections(form, kept, language);
  if (!whole || (sure && open.size)) return null;
  const said = kept.filter((l) => !names.has(l.no));
  return { title: titleFrom(said.map((l) => ({ no: l.no, text: rest.get(l.no) ?? l.text })), language), items: inOrder(form, said.map((l) => placedItem(l, open.has(l.no) ? UNPLACED : under.get(l.no)!))) };
}

export interface FillOptions {
  /** One completion constrained to `schema`, the whole reply returned once it is done. */
  complete: (messages: Message[], schema: Record<string, unknown>, maxTokens: number) => Promise<string>;
  language: string | null;
  signal?: AbortSignal;
  /** How much of it is sorted, from 0 to 1. */
  onPart?: (share: number) => void;
}

/* Too few words to call a document by. */
const short = (text: string) => evidenceTerms(text).size < 3 && !/\d/.test(text);

/** The forms that open with a greeting. */
const LETTERS: ReadonlySet<string> = new Set(["client", "referral"]);

/**
 * A dictation in its form: the speaker's own sentences, each put where it belongs. The model only sorts; it writes no
 * word of the document. Null when aborted, or when nothing usable came back.
 */
export async function placeDictation(form: Form, lines: readonly TranscriptLine[], clean: readonly CleanLine[], o: FillOptions): Promise<FilledForm | null> {
  const kept = speakable(lines, clean, o.language);
  if (!kept.length) return null;
  const { under, rest, names, first, open } = spokenSections(form, kept, o.language);
  const firstNamed = Math.min(...names, ...first);
  /* "No allergies." is as short as "Good morning, everyone.", and only one of them may be left out. */
  const empty = (text: string) => isIdle(text, o.language) || (!LETTERS.has(form.id) && isGreeting(text, o.language));
  const placed = new Map<number, string>();
  let last: string | undefined;
  let answered = false;
  const parts = planNotes(kept, PLACE_TOKENS).parts.flatMap((p) => slices(p, PLACE_LINES));
  for (const [i, part] of parts.entries()) {
    if (o.signal?.aborted) return null;
    const json = readJson(await o.complete(placeMessages(part, form, o.language, last), placeSchema(part, form), 80 + part.length * 24));
    if (o.signal?.aborted) return null;
    answered ||= json !== null;
    last ??= UNPLACED;
    for (const line of part) {
      const kind = json?.[lineKey(line)];
      const section = sectionOf(form, kind) ?? UNPLACED;
      const at = under.get(line.no);
      const greeting = section === UNPLACED && line.no < firstNamed && empty(line.text);
      placed.set(line.no, !at || greeting || open.get(line.no)?.has(section) ? section : at);
      if (section !== UNPLACED) last = kind as string;
    }
    o.onPart?.((i + 1) / parts.length);
  }
  if (!answered) return null;
  /* What a document is about is said first, and it is the sentence the model fails to place most often. */
  const starts = form.sections[0]!.id;
  const ends = form.sections[form.sections.length - 1]!.id;
  for (const line of kept) {
    if (names.has(line.no) || under.has(line.no)) break;
    if (empty(line.text)) continue;
    const at = placed.get(line.no);
    const greets = isGreeting(line.text, o.language);
    /* "Appointment of 9 November with Mrs Lambert" is how a lawyer's note begins, not something still to do. */
    if (at === UNPLACED || (at === ends && form.group === "law" && kept.length > 2 && namesMeeting(line.text, o.language))) {
      placed.set(line.no, starts);
    }
    if (!greets) break;
  }
  if (form.id === "attendance") {
    for (const { no, text } of kept.slice(0, OPENING)) if (!names.has(no) && !under.has(no) && namesNewMatter(text, o.language)) placed.set(no, starts);
  }
  const items = kept.filter((l) => !names.has(l.no) && (placed.get(l.no) !== UNPLACED || !empty(l.text))).map((l) => placedItem(l, placed.get(l.no)!));
  const own = kept.filter((l) => !names.has(l.no)).map((l) => ({ no: l.no, text: rest.get(l.no) ?? l.text }));
  const about = own.filter((l) => placed.get(l.no) !== UNPLACED);
  const opens = own.slice(0, 2).some((l) => l.no === about[0]?.no) ? about : own.filter((l) => !short(l.text));
  return { title: titleFrom(opens.length ? opens : own, o.language), items: inOrder(form, items) };
}

/** A form as it is read: a dictated sentence is its line as it stands now, so correcting the line corrects every document. */
export function readForm(form: RecordingForm, lines: readonly TranscriptLine[], language: string | null): RecordingForm {
  const at = new Map(lines.map((l) => [l.no, l]));
  const known = formOf(form.form);
  const named = known && spokenSections(known, lines.map((l) => ({ ...l, text: l.clean ?? l.text })), language);
  const items = form.items.flatMap((i): FormItem[] => {
    if (i.text) return [i];
    const line = at.get(i.lines[0] ?? 0);
    if (!line) return [];
    /* "Plan: start amlodipine" stands under the heading Plan already. */
    const text = ((named?.note || named?.under.get(line.no) === i.section) && named?.rest.get(line.no)) || (line.clean ?? line.text);
    /* Marked when it was placed; whoever corrected the line has looked at it. */
    const { check, ...placed } = i;
    return text ? [{ ...placed, text, ...(line.check || (check && !line.edited) ? { check: true as const } : {}), ...(line.edited ? { edited: true as const } : {}) }] : [];
  });
  return { ...form, items };
}
