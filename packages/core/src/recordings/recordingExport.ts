import { strToU8, zipSync } from "fflate";
import { AI_SOURCE, safeFilename, stamp } from "../chat/export";
import { directionOf } from "../chat/language";
import { isPaper, pageAt, paperText } from "./paper";
import { clock, joinText, paragraphs } from "./transcript";
import { cleanLines } from "./tidy";
import { isDictated, type FormItem, type NoteItem, type NoteKind, type Recording, type RecordingNotes, type TranscriptLine } from "./types";

export type RecordingFormat = "text" | "docx" | "html" | "srt";

export interface RecordingFile {
  filename: string;
  mimeType: string;
  body: string | Uint8Array;
}

/** Headings in the user's language; the core has no translations of its own. */
export interface ExportWords {
  tasks: string;
  decisions: string;
  dates: string;
  points: string;
  transcript: string;
  /** EU AI Act Art. 50(2): what a model wrote or sorted says so. */
  aiNotice: string;
  /** "p. 2", where a recording has the minute. */
  page: (n: number) => string;
}

export interface RecordingExportInput {
  recording: Pick<Recording, "title" | "createdAt" | "durationMs" | "origin" | "language">;
  notes: Pick<RecordingNotes, "items"> | null;
  lines: readonly TranscriptLine[];
  words: ExportWords;
  /** Notes only, without the transcript. */
  notesOnly?: boolean;
  /** A document made from it, which then goes out alone; headings in the user's language. */
  form?: { name: string; sections: { title: string; items: readonly Pick<FormItem, "text" | "lines">[] }[] } | null;
}

const ORDER: readonly NoteKind[] = ["task", "decision", "date", "point"];
const heading = (kind: NoteKind, w: ExportWords) => ({ task: w.tasks, decision: w.decisions, date: w.dates, point: w.points })[kind];

interface Row {
  text: string;
  time?: string;
  done?: boolean;
}

/** One heading with what stands under it; every format prints the same blocks. */
interface Block {
  title?: string;
  list?: boolean;
  rows: Row[];
}

const place = (o: RecordingExportInput, ms: number) => (isPaper(o.recording) ? o.words.page(pageAt(ms)) : clock(ms));

const joined = (lines: readonly { text: string }[]) => lines.map((l) => l.text).reduce(joinText, "");

/** A dictated document reads as prose: sentences said one after the other stay one paragraph. */
function prose(items: readonly Pick<FormItem, "text" | "lines">[]): Row[] {
  const out: (Row & { last: number })[] = [];
  for (const i of items) {
    const open = out[out.length - 1];
    const last = i.lines[i.lines.length - 1] ?? 0;
    if (open && i.lines[0] === open.last + 1) Object.assign(open, { text: joinText(open.text, i.text), last });
    else out.push({ text: i.text, last });
  }
  return out;
}

function blocks(o: RecordingExportInput): Block[] {
  const timeOf = (i: Pick<NoteItem, "lines">) => {
    const line = o.lines.find((l) => l.no === i.lines[0]);
    return line ? place(o, line.startMs) : "";
  };
  const dictated = isDictated(o.recording);
  if (o.form) {
    const own = o.form.sections.filter((s) => s.items.length);
    return own.map((s) => (dictated ? { title: s.title, rows: prose(s.items) } : { title: s.title, list: true, rows: s.items.map((i) => ({ text: i.text, time: timeOf(i) })) }));
  }
  const out: Block[] = [];
  /* The sentences no other heading took stand in the paper itself, right below. */
  const kinds = isPaper(o.recording) && !o.notesOnly ? ORDER.filter((k) => k !== "point") : ORDER;
  for (const kind of kinds) {
    const rows = (o.notes?.items ?? []).filter((i) => i.kind === kind).map((i) => ({ text: i.text, time: timeOf(i), done: i.done }));
    if (rows.length) out.push({ title: heading(kind, o.words), list: true, rows });
  }
  if (o.notesOnly) return out;
  if (dictated) out.push({ rows: paragraphs(cleanLines(o.lines, o.recording.language)).map((p) => ({ text: joined(p.lines) })) });
  else if (isPaper(o.recording)) out.push({ title: o.words.transcript, rows: paperText(o.lines).map((p, i, all) => ({ time: p.page !== all[i - 1]?.page ? o.words.page(p.page) : "", text: joined(p.lines) })) });
  else out.push({ title: o.words.transcript, rows: paragraphs(o.lines).map((p) => ({ time: clock(p.startMs), text: joined(p.lines) })) });
  return out.filter((b) => b.rows.length);
}

const subtitle = (o: RecordingExportInput) => [...(o.form ? [o.form.name] : []), stamp(o.recording.createdAt), ...(isPaper(o.recording) ? [] : [clock(o.recording.durationMs)])].join(" · ");

/** A dictation keeps the speaker's own sentences; anything else had a model at work, which the reader is told. */
const byModel = (o: RecordingExportInput) => (o.form ? !isDictated(o.recording) : !!o.notes);

/** The machine-readable mark is for text a model wrote; the notes of a paper are its own sentences, sorted. */
const generated = (o: RecordingExportInput) => byModel(o) && (!!o.form || !isPaper(o.recording));

function asText(o: RecordingExportInput): string {
  const out = [o.recording.title, subtitle(o)];
  if (byModel(o)) out.push(o.words.aiNotice);
  for (const b of blocks(o)) {
    out.push("", ...(b.title ? [b.title] : []));
    if (b.list) out.push(...b.rows.map((i) => `${i.done ? "✓" : "-"} ${i.text}${i.time ? ` (${i.time})` : ""}`));
    else out.push(...b.rows.flatMap((p, i) => [...(i ? [""] : []), ...(p.time ? [p.time] : []), p.text]));
  }
  return `${out.join("\n").trimEnd()}\n`;
}

/* Control characters are not allowed in XML at all, escaped or not; Word refuses the whole file. */
const xmlAllowed = (c: string) => c >= " " || c === "\t" || c === "\n" || c === "\r";

const xml = (s: string) =>
  [...s]
    .filter(xmlAllowed)
    .join("")
    .replace(/[\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const xmlLines = (s: string) => xml(s).replace(/\n/g, "<br>");

/** A page for the phone's own print service, which makes the PDF. */
function asHtml(o: RecordingExportInput): string {
  const dir = directionOf(o.recording.title + (o.lines[0]?.text ?? ""));
  const time = (i: Row) => (i.time ? `<span>${xml(i.time)}</span>` : "");
  const body = blocks(o)
    .map((b) => {
      const rows = b.list ? `<ul>${b.rows.map((i) => `<li${i.done ? ' class="done"' : ""}>${xmlLines(i.text)} ${time(i)}</li>`).join("")}</ul>` : b.rows.map((p) => `<p dir="auto">${time(p)} ${xmlLines(p.text)}</p>`).join("");
      return (b.title ? `<h2>${xml(b.title)}</h2>` : "") + rows;
    })
    .join("");
  return `<!DOCTYPE html><html dir="${dir}"><head><meta charset="utf-8">${generated(o) ? `<meta name="digitalSourceType" content="${AI_SOURCE}">` : ""}<title>${xml(o.recording.title)}</title><style>
@page{margin:20mm 18mm}body{font:11pt/1.55 -apple-system,Roboto,"Noto Sans",sans-serif;color:#1b1b1b;margin:0}
h1{font-size:19pt;line-height:1.25;margin:0 0 2mm}h2{font-size:12pt;margin:7mm 0 2mm;break-after:avoid}
.meta,.ai{color:#666;font-size:9pt;margin:0 0 1mm}ul{margin:0;padding-inline-start:5mm}li{margin:0 0 1.5mm}li.done{text-decoration:line-through}
span{color:#777;font-size:9pt;font-variant-numeric:tabular-nums}p{margin:0 0 3mm;orphans:2;widows:2}</style></head><body>
<h1>${xml(o.recording.title)}</h1><p class="meta">${xml(subtitle(o))}</p>${byModel(o) ? `<p class="ai">${xml(o.words.aiNotice)}</p>` : ""}
${body}</body></html>`;
}

function asDocx(o: RecordingExportInput): Uint8Array {
  const rtl = (t: string) => directionOf(t) === "rtl";
  const run = (text: string, props = "") => `<w:r><w:rPr>${props}${rtl(text) ? "<w:rtl/>" : ""}</w:rPr>${text.split("\n").map((l) => `<w:t xml:space="preserve">${xml(l)}</w:t>`).join("<w:br/>")}</w:r>`;
  const para = (runs: string, style = "", bidi = false) => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}${bidi ? "<w:bidi/>" : ""}</w:pPr>${runs}</w:p>`;
  const quiet = '<w:color w:val="777777"/><w:sz w:val="18"/>';
  const body = [para(run(o.recording.title), "Title", rtl(o.recording.title)), para(run(subtitle(o), quiet))];
  if (byModel(o)) body.push(para(run(o.words.aiNotice, quiet)));
  for (const b of blocks(o)) {
    if (b.title) body.push(para(run(b.title), "Heading1", rtl(b.title)));
    for (const i of b.rows) {
      const time = i.time ? run(b.list ? i.time : `${i.time}  `, quiet) : "";
      body.push(para(b.list ? run(`${i.done ? "✓" : "•"} ${i.text} `) + time : time + run(i.text), "", rtl(i.text)));
    }
  }
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const style = (id: string, name: string, size: number, before: number) =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="${before}" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`;
  const marked = generated(o);
  const files: Record<string, string> = {
    "[Content_Types].xml": `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>${marked ? '<Override PartName="/docProps/custom.xml" ContentType="application/vnd.openxmlformats-officedocument.custom-properties+xml"/>' : ""}</Types>`,
    "_rels/.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>${marked ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties" Target="docProps/custom.xml"/>' : ""}</Relationships>`,
    "word/_rels/document.xml.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "word/styles.xml": `${head}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${style("Title", "Title", 36, 0)}${style("Heading1", "heading 1", 26, 280)}</w:styles>`,
    "word/document.xml": `${head}<w:document ${W}><w:body>${body.join("")}<w:sectPr><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    ...(marked
      ? {
          "docProps/custom.xml": `${head}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="2" name="DigitalSourceType"><vt:lpwstr>${AI_SOURCE}</vt:lpwstr></property></Properties>`,
        }
      : {}),
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
}

const srtTime = (ms: number) => {
  const two = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${two(ms / 3_600_000)}:${two((ms % 3_600_000) / 60_000)}:${two((ms % 60_000) / 1000)},${String(Math.floor(ms % 1000)).padStart(3, "0")}`;
};

function asSrt(lines: readonly TranscriptLine[]): string {
  return lines
    .map((l, i) => {
      /* Players drop a cue that ends where it starts or runs into the next one. */
      const next = lines[i + 1]?.startMs ?? Infinity;
      const end = Math.min(Math.max(l.endMs, l.startMs + 700), Math.max(next, l.startMs + 1));
      return `${i + 1}\n${srtTime(l.startMs)} --> ${srtTime(end)}\n${l.text}\n`;
    })
    .join("\n");
}

export function exportRecording(o: RecordingExportInput, format: RecordingFormat): RecordingFile {
  const stem = safeFilename(o.recording.title, "recording");
  switch (format) {
    case "text":
      return { filename: `${stem}.txt`, mimeType: "text/plain", body: asText(o) };
    case "docx":
      return { filename: `${stem}.docx`, mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", body: asDocx(o) };
    case "html":
      return { filename: `${stem}.html`, mimeType: "text/html", body: asHtml(o) };
    case "srt":
      return { filename: `${stem}.srt`, mimeType: "application/x-subrip", body: asSrt(isDictated(o.recording) ? cleanLines(o.lines, o.recording.language).map((l) => ({ ...l, text: l.text.replace(/\n/g, " ") })) : o.lines) };
  }
}
