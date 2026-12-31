import { asPrinted, rowsOf, type TextPiece } from "./joinRows";

type Box = Pick<TextPiece, "x" | "y" | "width" | "height">;

/** A printed line of a form page with the place of each of its words, in reading order. */
export interface FormLine extends TextPiece {
  words: { text: string; x: number; width: number }[];
}

/** One field of a PDF form that a person can fill in, or a note typed over the page. Boxes are shares of the page, like every `TextPiece`. */
export interface FormField extends Box {
  kind: "text" | "choice" | "tick";
  /** What was typed or chosen; empty for a tick. */
  value: string;
  /** Of a tick: whether it is set. */
  on?: boolean;
  /** Of a choice: what the file keeps for each option, and what the reader of the form sees. */
  options?: { value: string; text: string }[];
  /** The name the form gives the field for people who cannot see it. */
  label: string;
  /** Takes more than one line of text. */
  multiline?: boolean;
}

export interface FormPage {
  lines: FormLine[];
  fields: FormField[];
}

export interface FilledPage {
  /** The printed text with every value where it was typed, then `filled`. */
  text: string;
  /** Every value under its printed name, one per line. */
  filled: string;
  /** What stands where in reading order, then each line of `filled` at its field, to find a sentence on the picture of the page. */
  pieces: TextPiece[];
}

const TICKED = "[X]";
const EMPTY = "[ ]";

/** A name longer than this is the explanation printed around the field. */
const NAME_CHARS = 110;
/** A field's own name goes into the running text only while it reads as a label. */
const SHORT_NAME = 40;

const mid = (p: Box) => p.y + p.height / 2;
const right = (p: Pick<Box, "x" | "width">) => p.x + p.width;
const boxOf = ({ x, y, width, height }: Box): Box => ({ x, y, width, height });
const around = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(right(a), right(b)) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
};
const median = (sizes: number[], otherwise: number) => sizes.sort((a, b) => a - b)[sizes.length >> 1] ?? otherwise;
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/* Bullets, rows of dots or dashes and blanks to write on lead the eye, they are no words. */
const nameOf = (s: string) => oneLine(s.replace(/[.…·・‥]{2,}|(?:\s\.){2,}|_{2,}|(?:[-–—]\s?){4,}/g, " ")).replace(/^[•▪◦●*]\s*/, "");
const same = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** "12 Pier Street\nTacoma" on one line: a comma where the line break was the only mark. */
const flat = (value: string) =>
  value
    .split(/\s*[\r\n]+\s*/)
    .filter(Boolean)
    .reduce((all, line) => `${all}${/[.,;:!?、。，；：！？]$/u.test(all) ? " " : ", "}${line}`);

/** What a person sees in the field. The file may keep "02" for "Married". */
function shown(f: FormField): string {
  const value = f.value.trim();
  if (f.kind !== "choice" || !f.options) return value;
  return value.split("\n").map((v) => f.options!.find((o) => o.value === v)?.text ?? v).join(", ");
}

/** A piece of the finished page; two typed values side by side are kept apart. */
type Placed = TextPiece & { value?: true };
interface Run extends TextPiece {
  line: Line;
  from: number;
  to: number;
}
interface Line extends FormLine {
  put: { at: number; text: string; x: number }[];
}
interface Tick {
  field: FormField;
  line: Line | null;
  /** The word the box stands before; after the last word it is the number of words. */
  at: number;
  before: boolean;
}

/** The words right of a box on its own level, else the nearest words just left of it. `follows`: on this row the boxes stand after their words. */
function placeTick(field: FormField, lines: readonly Line[], follows = false): Tick {
  let best: (Tick & { score: number }) | null = null;
  for (const line of lines) {
    const off = Math.abs(mid(line) - mid(field));
    if (off > Math.max(line.height, field.height) * 0.9) continue;
    for (const [i, w] of line.words.entries()) {
      const after = w.x - right(field);
      const until = field.x - right(w);
      const slack = -field.width * 0.6;
      const before = after > slack && !follows;
      const far = before ? Math.abs(after) : until > slack ? Math.abs(until) + (follows ? 0 : 0.03) : 1;
      /* A row of dots leads to the box at its end. */
      const led = !before && /^[.…·・\s]+$/.test(w.text) ? 0.05 : 0;
      const score = far + off * 0.7 - led;
      if (far < 0.09 && (!best || score < best.score)) best = { field, line, at: before ? i : i + 1, before, score };
    }
  }
  return best ?? { field, line: null, at: 0, before: true };
}

/** "Address [ ]  Telephone [ ]": the last box of the row has no words after it and the first has some before it. */
function placeTicks(fields: readonly FormField[], lines: readonly Line[]): Tick[] {
  const near = (f: FormField, side: "left" | "right") =>
    lines.some((l) => Math.abs(mid(l) - mid(f)) < Math.max(l.height, f.height) * 0.9 && l.words.some((w) => (side === "right" ? w.x - right(f) > -f.width * 0.6 && w.x - right(f) < 0.09 : f.x - right(w) > -f.width * 0.6 && f.x - right(w) < 0.09)));
  return rowsOf(fields.map((f) => ({ ...f, text: "" }))).flatMap((row) => {
    const boxes = row as (TextPiece & FormField)[];
    const follows = boxes.length > 1 && !near(boxes[boxes.length - 1]!, "right") && near(boxes[0]!, "left");
    return boxes.map((f) => placeTick(f, lines, follows));
  });
}

/** Words of a line that belong together: no wide gap, no field and no blank to write on between them. */
function runsOf(line: Line, fields: readonly FormField[]): Run[] {
  const out: Run[] = [];
  let cut = false;
  for (const [i, w] of line.words.entries()) {
    const last = out[out.length - 1];
    if (/_{3,}/.test(w.text)) {
      cut = true;
      continue;
    }
    if (last && !cut && /^[.…·・]+$/.test(w.text)) {
      last.width = right(w) - last.x;
      continue;
    }
    const gap = last ? w.x - right(last) : 0;
    const numbered = /^\d{1,2}[a-z]?\.$/.test(w.text) && gap > line.height * 0.3 && !/\b(?:item|line|page|part)$/i.test(last?.text ?? "");
    const parted = fields.some((f) => last && Math.abs(mid(f) - mid(line)) < line.height && f.x >= right(last) - 0.004 && right(f) <= w.x + 0.004 + f.width * 0.5);
    if (!last || cut || numbered || parted || gap > line.height * 1.25) out.push({ text: w.text, x: w.x, y: line.y, width: w.width, height: line.height, line, from: i, to: i + 1 });
    else {
      last.text += ` ${w.text}`;
      last.width = right(w) - last.x;
      last.to = i + 1;
    }
    cut = false;
  }
  return out;
}

/* What follows the first sentence explains how to fill the field in; a name of two sentences would also be cut in two as a line of the paper. */
const SENTENCE_END = /(?<=[^\s.\p{N}]{2}\)?)[.!]\)?\s+(?=[\p{Lu}\p{N}(])/u;

function cutName(name: string): string {
  const end = SENTENCE_END.exec(name);
  if (end && end.index >= 12) name = name.slice(0, end.index);
  else if (end) name = `${name.slice(0, end.index)}: ${name.slice(end.index + end[0].length)}`;
  if (name.length > NAME_CHARS) name = name.slice(0, NAME_CHARS).replace(/\s\S*$/, "");
  /* An explanation in brackets that lost its end. */
  if (count(name, "(") > count(name, ")") && name.lastIndexOf("(") > 2) name = name.slice(0, name.lastIndexOf("("));
  return name.replace(/[\s:：.,;]+$/, "");
}

const count = (s: string, sign: string) => s.split(sign).length - 1;

/** A name that goes on from the line above starts there. */
function wholeName(run: Run, runs: readonly Run[], line: number): string {
  let name = run.text;
  let at = run;
  for (let n = 0; n < 4; n++) {
    const inBrackets = count(name, ")") > count(name, "(");
    if (!inBrackets && !/^[\p{Ll}(]/u.test(name)) break;
    const low = at;
    const over = (r: Run) => Math.min(right(r), right(low)) - Math.max(r.x, low.x) > 0.6 * Math.min(r.width, low.width);
    const up = runs.filter((r) => r !== low && low.y - r.y > line * 0.5 && low.y - r.y < line * 1.8 && (Math.abs(r.x - low.x) < 0.045 || over(r)) && (inBrackets || !/[.:]$/.test(r.text))).sort((a, b) => b.y - a.y || Math.abs(a.x - low.x) - Math.abs(b.x - low.x))[0];
    if (!up) break;
    name = `${up.text} ${name}`;
    at = up;
  }
  return cutName(name);
}

/** The printed words that name a field: left of it, above it, or at the top inside its frame. */
function printedName(field: FormField, fields: readonly FormField[], runs: readonly Run[], line: number): string {
  const top = field.multiline && field.height > 2 * line ? { ...field, height: line * 1.4 } : field;
  const before = runs.filter((r) => Math.abs(mid(r) - mid(top)) < line * 0.9 && right(r) <= field.x + 0.012).sort((a, b) => right(b) - right(a))[0];
  const beside = before && field.x - right(before) < 0.03 ? before : undefined;
  const over = (r: Run) => field.y - (r.y + r.height);
  /* Names in a column of their own stand away from their fields. */
  const across = before && !fields.some((f) => f !== field && Math.abs(mid(f) - mid(field)) < line && f.x >= right(before) - 0.012 && f.x < field.x) ? before : undefined;
  const above = runs
    .filter((r) => over(r) > -line * 0.7 && over(r) < line * 1.6 && Math.min(right(r), right(field)) - Math.max(r.x, field.x) > 0.004)
    .map((r) => ({ r, far: Math.abs(over(r)) + Math.abs(r.x - field.x) * 0.4 }))
    .sort((a, b) => a.far - b.far)[0]?.r;
  const inside = runs.filter((r) => r.x >= field.x - 0.012 && r.y >= field.y - line && mid(r) < mid(field) && r.x < right(field)).sort((a, b) => a.y - b.y)[0];
  const at = beside ?? (across && above && over(above) > line * 0.8 ? across : above) ?? inside ?? across;
  return at ? wholeName(at, runs, line) : "";
}

/** The rows of a table carry the name over its first one. */
function nameInTable(field: FormField, fields: readonly FormField[], runs: readonly Run[], line: number): string {
  for (let at: FormField | undefined = field; at; ) {
    const name = nameOf(at.label) ? cutName(nameOf(at.label)) : printedName(at, fields, runs, line);
    if (name) return name;
    const low: FormField = at;
    at = fields.filter((f) => f.kind !== "tick" && f.y < low.y && low.y - f.y - f.height < line * 1.5 && Math.abs(f.x - low.x) < 0.006 && Math.abs(f.width - low.width) < 0.012).sort((a, b) => b.y - a.y)[0];
  }
  return "";
}

/** "Yes", "M" or "はい" says nothing without its question; three square letters are a word of their own. */
const BARE = /^(?:.{1,2}|[\p{sc=Latn}\p{P}\s]{3}|nein|いいえ|아니[요오])$/iu;

/** The words of a ticked box and where they stand, with the question they answer when they are only "Yes". */
function tickName(tick: Tick, runs: readonly Run[], ticks: readonly Tick[], line: number): { question: string; own: string; run?: Run } {
  const label = cutName(nameOf(tick.field.label));
  const mine = (t: Tick) => runs.find((r) => r.line === t.line && (t.before ? r.from <= t.at && t.at < r.to : r.from < t.at && t.at <= r.to));
  const run = mine(tick);
  if (!run) {
    /* A narrow box in a row of fields has its word above it. */
    const centre = tick.field.x + tick.field.width / 2;
    const over = runs.find((r) => r.x - line < centre && right(r) + line > centre && r.width < 0.15 && tick.field.y - r.y - r.height > -line * 0.5 && tick.field.y - r.y - r.height < line * 1.2);
    if (over) return { question: "", own: over.text, run: over };
    return { question: "", own: ticks.some((t) => t !== tick && t.field.label === tick.field.label) && !tick.field.on ? "" : label };
  }
  /* Boxes that share one name are the answers to it. */
  const group = label && !BARE.test(label) && ticks.some((t) => t !== tick && t.field.label === tick.field.label);
  if (!BARE.test(run.text) && !group) return { question: "", own: wholeName(run, runs, line), run };
  if (label && same(label) !== same(run.text)) return { question: label, own: run.text, run };
  const taken = new Set(ticks.map(mine));
  const free = runs.filter((r) => !taken.has(r) && r.text.length > 3);
  const beside = free.filter((r) => Math.abs(mid(r) - mid(run)) < line * 0.6);
  const before = beside.filter((r) => r.x < tick.field.x).sort((a, b) => b.x - a.x)[0];
  const above = free.filter((r) => run.y - r.y - r.height > -line * 0.7 && run.y - r.y - r.height < line * 1.6 && r.x < right(run)).sort((a, b) => b.x - a.x || b.y - a.y)[0];
  const question = before ?? beside.sort((a, b) => a.x - b.x)[0] ?? above;
  return { question: question ? wholeName(question, runs, line) : "", own: run.text, run };
}

/** A word typed one letter per field, or a number in parts with nothing or a dash printed between them, is one value. */
function joinedParts(fields: readonly FormField[], lines: readonly Line[], line: number): FormField[] {
  const out: (FormField & { cell?: number })[] = [];
  for (const f of rowsOf(fields.map((f) => ({ ...f, text: f.value }))).flat() as (FormField & { text: string })[]) {
    const last = out[out.length - 1];
    const level = last && Math.abs(mid(last) - mid(f)) < line * 0.5;
    const gap = last ? f.x - right(last) : 1;
    const between = level && gap > -0.01 && gap < 0.035 ? lines.filter((l) => Math.abs(mid(l) - mid(f)) < line).flatMap((l) => l.words).filter((w) => w.x >= right(last) - 0.006 && right(w) <= f.x + 0.006).map((w) => w.text).join("") : null;
    const digits = last && /^[\d –-]+$/.test(last.value) && /^\d+$/.test(f.value) && between !== null && /^[-–—/()\s]*$/.test(between);
    const cell = f.kind === "text" && [...f.value].length === 1 && f.width < line * 3 ? f.width : undefined;
    const cells = last?.cell !== undefined && cell !== undefined && between === "" && gap < cell * 0.4 && Math.abs(last.cell - cell) < cell * 0.4;
    if (last && (digits || cells)) {
      /* Day, month and year in fields of their own must not run into one number. */
      last.value += (between || (cells ? "" : " ")) + f.value;
      last.width = right(f) - last.x;
      if (!cells) delete last.cell;
    } else out.push({ ...f, cell });
  }
  return out;
}

const named = (name: string, value: string): string => (name ? `${name}${/[?？]$/.test(name) ? "" : ":"} ${value}` : value);

const RTL = /[֐-ۿ]/u;
const mirrored = <T extends Pick<Box, "x" | "width">>(p: T): T => ({ ...p, x: 1 - p.x - p.width });

/**
 * A page of a form as a person reads it: every typed value in its place, every box before its own words, and at the end the values
 * once more under their printed names, for a value stands far from its name once the page is plain text.
 * `null` when nothing was filled in: the page then reads as any other.
 */
export function filledPage(page: FormPage, heading: string): FilledPage | null {
  const straight = page.lines.filter((l) => l.width > 0 && l.height > 0 && l.text.trim());
  /* In Hebrew and Arabic print a name stands right of its field, so the page is worked on in the mirror. */
  const fromRight = straight.filter((l) => RTL.test(l.text)).length * 2 > straight.length;
  const turn = <T extends Pick<Box, "x" | "width">>(p: T): T => (fromRight ? mirrored(p) : p);
  const lines: Line[] = straight.map((l) => ({ ...turn(l), words: l.words.map(turn), put: [] }));
  const size = median(lines.map((l) => l.height), 0.012);

  const fields = page.fields.filter((f) => f.width > 0 && f.height > 0).map((f) => ({ ...turn(f), value: f.kind === "tick" ? "" : flat(shown(f) || " ").trim() }));
  /* A form that was printed into its page keeps its fields in some files, and the value is then there twice. */
  const printed = (f: FormField) => {
    const inside = lines.filter((l) => mid(l) > f.y && mid(l) < f.y + f.height).flatMap((l) => l.words).filter((w) => w.x + w.width / 2 > f.x && w.x + w.width / 2 < right(f));
    const value = same(f.value);
    return value !== "" && same(inside.map((w) => w.text).join("")).includes(value);
  };
  const twice = fields.filter((f) => f.kind !== "tick" && printed(f));
  const typed = joinedParts(fields.filter((f) => f.kind !== "tick" && f.value), lines, size);
  const ticks = placeTicks(fields.filter((f) => f.kind === "tick"), lines);
  if (!typed.length && !ticks.length) return null;

  /* Words printed up the edge of the page name nothing beside them; shares make a word on a page lying on its side narrow too. */
  const runs = lines.filter((l) => l.width > l.height * 0.9 || l.text.length < 5).flatMap((l) => runsOf(l, fields)).map((r) => ({ ...r, text: nameOf(r.text) })).filter((r) => r.text && !twice.some((f) => r.x + r.width / 2 > f.x && r.x + r.width / 2 < right(f) && mid(r) > f.y && mid(r) < f.y + f.height));
  const names = runs.filter((r) => /\p{L}{2,}/u.test(r.text));
  const letters = median(names.map((r) => r.height), size);

  const listed: TextPiece[] = [];
  const loose: Placed[] = [];
  for (const t of ticks) {
    const mark = t.field.on ? TICKED : EMPTY;
    const { question, own, run } = t.field.on || !t.line ? tickName(t, runs, ticks, letters) : { question: "", own: "" };
    if (t.line) t.line.put.push({ at: t.at, text: mark, x: t.field.x });
    else loose.push({ ...boxOf(t.field), text: own ? `${mark} ${own}` : mark });
    if (t.field.on) listed.push({ ...(run ? around(t.field, run) : boxOf(t.field)), text: named(question, `${mark} ${own}`.trim()) });
  }
  for (const f of typed) {
    const own = nameOf(f.label);
    listed.push({ ...boxOf(f), text: named(nameInTable(f, fields, names, letters), f.value) });
    if (twice.some((t) => t.x === f.x && t.y === f.y)) continue;
    /* The words in a field of several lines start at its top. */
    const at = f.multiline && f.height > 2 * size ? { ...f, height: size * 1.2 } : f;
    const blank = lines
      .flatMap((line) => line.words.map((w, i) => ({ line, w, i })))
      .filter(({ line, w }) => /_{4,}/.test(w.text) && Math.abs(mid(line) - mid(at)) < line.height * 0.9 && Math.min(right(w), right(at)) - Math.max(w.x, at.x) > 0.3 * Math.min(w.width, at.width))
      .sort((a, b) => Math.abs(mid(a.line) - mid(at)) - Math.abs(mid(b.line) - mid(at)))[0];
    if (blank) blank.line.put.push({ at: blank.i, text: f.value, x: at.x });
    else loose.push({ ...boxOf(at), value: true, text: own && own.length < SHORT_NAME && !lines.some((l) => l.text.includes(own)) ? `${own}: ${f.value}` : f.value });
  }

  const written = (l: Line): string => {
    if (!l.put.length) return l.text;
    const words = l.words.map((w) => w.text);
    for (const p of l.put.sort((a, b) => b.at - a.at || b.x - a.x)) words.splice(p.at, 0, p.text);
    return words.join(" ");
  };
  const pieces: Placed[] = [...lines.map((l) => ({ ...boxOf(l), text: written(l) })), ...loose].map(turn);
  const rows = rowsOf(pieces) as Placed[][];
  const body = rows.map((row) => {
    const text = row.reduce((all, p, i) => all + (i ? (p.value && row[i - 1]!.value ? " | " : " ") : "") + p.text, "");
    return row.length > 1 || row[0]!.value || /\[[X ]\]/.test(text) ? `\n${text}\n` : text;
  });
  const list = rowsOf(listed.map(turn)).flat();
  const filled = list.length ? [heading, ...list.map((p) => `- ${p.text}`)].join("\n") : "";
  return { text: `${body.join("\n").replace(/[-_] ?(?:[-_] ?){9,}/g, "").replace(/\n{3,}/g, "\n\n").trim()}${filled && `\n\n${filled}`}`, filled, pieces: [...rows.flat(), ...list].map((p) => ({ ...boxOf(p), text: p.text })) };
}

const SQUARE = /[\u3040-\u30FF\u3400-\u9FFF\uF900-\uFAFF\uFF00-\uFF60\uAC00-\uD7AF]/u;

/* What a photo reader makes of an empty or a ticked square. */
const BOX_READ = /^[口ロ回□☐☑☒✓✔■◻◼][\uFE0E\uFE0F]?$/u;

/** The words a photo reader found, each where its letters stand in the line, without what it read inside the boxes and the filled fields. */
function linesSeen(seen: readonly TextPiece[], fields: readonly FormField[]): FormLine[] {
  const wide = (s: string) => [...s].reduce((sum, c) => sum + (SQUARE.test(c) || BOX_READ.test(c) ? 2 : 1), 0);
  return seen.flatMap((piece) => {
    const level = fields.filter((f) => mid(piece) > f.y && mid(piece) < f.y + f.height);
    const boxes = level.filter((f) => f.kind === "tick");
    const values = level.filter((f) => f.kind !== "tick" && f.value.trim());
    const taken = [...boxes, ...values];
    const text = asPrinted(piece.text);
    const unit = piece.width / Math.max(1, wide(text));
    const lines: FormLine["words"][] = [[]];
    let x = piece.x;
    let open = false;
    for (const part of text.match(/\s+|[^\s\u3040-\u30FF\u3400-\u9FFF\uF900-\uFAFF\uFF00-\uFF60\uAC00-\uD7AF]+|\S/gu) ?? []) {
      const width = wide(part) * unit;
      const at = x + width / 2;
      const reach = BOX_READ.test(part) ? width / 2 : 0;
      const inValue = values.some((f) => at > f.x && at < right(f));
      const box = boxes.find((f) => at > f.x - reach && at < right(f) + reach);
      const drop = !part.trim() || inValue || !!box;
      /* The place of a letter is an estimate, and a name that seems to reach into its field would leave the row. */
      const from = Math.max(x, ...taken.filter((f) => right(f) <= at).map(right));
      const to = Math.min(x + width, ...taken.filter((f) => f.x >= at).map((f) => f.x));
      const words = lines[lines.length - 1]!;
      const last = words[words.length - 1];
      if (inValue && last) lines.push([]);
      else if (!drop && open && last) Object.assign(last, { text: last.text + part, width: to - last.x });
      else if (!drop) words.push({ text: part, x: from, width: to - from });
      open = !drop;
      /* The box itself was read, so from here on the places are known again. */
      x = box && reach ? right(box) : x + width;
    }
    return lines.filter((words) => words.length).map((words) => ({ x: words[0]!.x, y: piece.y, width: right(words[words.length - 1]!) - words[0]!.x, height: piece.height, text: words.map((w) => w.text).join(" "), words }));
  });
}

/** `filledPage` for a form whose own words are a picture; `seen` is what the photo reader found on it. */
export const filledPicture = (fields: FormField[], seen: readonly TextPiece[], heading: string): FilledPage | null => filledPage({ lines: linesSeen(seen, fields), fields }, heading);
