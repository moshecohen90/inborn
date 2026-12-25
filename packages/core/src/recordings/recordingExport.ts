import { strToU8, zipSync } from "fflate";
import { safeFilename, stamp } from "../chat/export";
import { directionOf } from "../chat/language";
import { isPaper, pageAt, paperText } from "./paper";
import { clock, paragraphs } from "./transcript";
import type { NoteItem, NoteKind, Recording, RecordingNotes, TranscriptLine } from "./types";

export type RecordingFormat = "text" | "docx" | "html" | "srt";

export interface RecordingFile {
  filename: string;
  mimeType: string;
  body: string | Uint8Array;
}

/** Headings in the user's language; the core has no translations of its own. */
export interface ExportWords {
  summary: string;
  tasks: string;
  decisions: string;
  dates: string;
  points: string;
  transcript: string;
  /** EU AI Act Art. 50(2): every exported summary says it was written by AI. */
  aiNotice: string;
  /** "p. 2", where a recording has the minute. */
  page: (n: number) => string;
}

export interface RecordingExportInput {
  recording: Pick<Recording, "title" | "createdAt" | "durationMs" | "origin">;
  notes: Pick<RecordingNotes, "summary" | "items"> | null;
  lines: readonly TranscriptLine[];
  words: ExportWords;
  /** Notes only, without the transcript. */
  notesOnly?: boolean;
}

const ORDER: readonly NoteKind[] = ["task", "decision", "date", "point"];
const heading = (kind: NoteKind, w: ExportWords) => ({ task: w.tasks, decision: w.decisions, date: w.dates, point: w.points })[kind];

interface Section {
  title: string;
  items: { text: string; time: string; done?: boolean }[];
}

const place = (o: RecordingExportInput, ms: number) => (isPaper(o.recording) ? o.words.page(pageAt(ms)) : clock(ms));

function sections(o: RecordingExportInput): Section[] {
  const timeOf = (i: NoteItem) => {
    const line = o.lines.find((l) => l.no === i.lines[0]);
    return line ? place(o, line.startMs) : "";
  };
  return ORDER.map((kind) => ({ title: heading(kind, o.words), items: (o.notes?.items ?? []).filter((i) => i.kind === kind).map((i) => ({ text: i.text, time: timeOf(i), ...(i.done ? { done: true } : {}) })) })).filter((s) => s.items.length);
}

const joined = (lines: readonly TranscriptLine[]) => lines.map((l) => l.text).join(" ");

/** The whole text; a paper names each page once, where it begins. */
function talk(o: RecordingExportInput): { time: string; text: string }[] {
  if (o.notesOnly) return [];
  if (!isPaper(o.recording)) return paragraphs(o.lines).map((p) => ({ time: clock(p.startMs), text: joined(p.lines) }));
  return paperText(o.lines).map((p, i, all) => ({ time: p.page !== all[i - 1]?.page ? o.words.page(p.page) : "", text: joined(p.lines) }));
}

const subtitle = (o: RecordingExportInput) => (isPaper(o.recording) ? stamp(o.recording.createdAt) : `${stamp(o.recording.createdAt)} · ${clock(o.recording.durationMs)}`);

function asText(o: RecordingExportInput): string {
  const out = [o.recording.title, subtitle(o)];
  if (o.notes) out.push(o.words.aiNotice);
  if (o.notes?.summary) out.push("", o.words.summary, o.notes.summary);
  for (const s of sections(o)) out.push("", s.title, ...s.items.map((i) => `${i.done ? "✓" : "-"} ${i.text}${i.time ? ` (${i.time})` : ""}`));
  const body = talk(o);
  if (body.length) out.push("", o.words.transcript, ...body.flatMap((p) => [...(p.time ? [p.time] : []), p.text, ""]));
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

/** A page for the phone's own print service, which makes the PDF. */
function asHtml(o: RecordingExportInput): string {
  const dir = directionOf(o.recording.title + (o.notes?.summary ?? "") + (o.lines[0]?.text ?? ""));
  const list = sections(o)
    .map((s) => `<h2>${xml(s.title)}</h2><ul>${s.items.map((i) => `<li${i.done ? ' class="done"' : ""}>${xml(i.text)}${i.time ? ` <span>${xml(i.time)}</span>` : ""}</li>`).join("")}</ul>`)
    .join("");
  const body = talk(o)
    .map((p) => `<p dir="auto">${p.time ? `<span>${xml(p.time)}</span> ` : ""}${xml(p.text)}</p>`)
    .join("");
  return `<!DOCTYPE html><html dir="${dir}"><head><meta charset="utf-8"><title>${xml(o.recording.title)}</title><style>
@page{margin:20mm 18mm}body{font:11pt/1.55 -apple-system,Roboto,"Noto Sans",sans-serif;color:#1b1b1b;margin:0}
h1{font-size:19pt;line-height:1.25;margin:0 0 2mm}h2{font-size:12pt;margin:7mm 0 2mm;break-after:avoid}
.meta,.ai{color:#666;font-size:9pt;margin:0 0 1mm}ul{margin:0;padding-inline-start:5mm}li{margin:0 0 1.5mm}li.done{text-decoration:line-through}
span{color:#777;font-size:9pt;font-variant-numeric:tabular-nums}p{margin:0 0 3mm;orphans:2;widows:2}</style></head><body>
<h1>${xml(o.recording.title)}</h1><p class="meta">${subtitle(o)}</p>${o.notes ? `<p class="ai">${xml(o.words.aiNotice)}</p>` : ""}
${o.notes?.summary ? `<h2>${xml(o.words.summary)}</h2><p dir="auto">${xml(o.notes.summary)}</p>` : ""}${list}${body ? `<h2>${xml(o.words.transcript)}</h2>${body}` : ""}</body></html>`;
}

function asDocx(o: RecordingExportInput): Uint8Array {
  const rtl = (t: string) => directionOf(t) === "rtl";
  const run = (text: string, props = "") => `<w:r><w:rPr>${props}${rtl(text) ? "<w:rtl/>" : ""}</w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
  const para = (runs: string, style = "", bidi = false) => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}${bidi ? "<w:bidi/>" : ""}</w:pPr>${runs}</w:p>`;
  const quiet = '<w:color w:val="777777"/><w:sz w:val="18"/>';
  const body = [para(run(o.recording.title), "Title", rtl(o.recording.title)), para(run(subtitle(o), quiet))];
  if (o.notes) body.push(para(run(o.words.aiNotice, quiet)));
  if (o.notes?.summary) body.push(para(run(o.words.summary), "Heading1", rtl(o.words.summary)), para(run(o.notes.summary), "", rtl(o.notes.summary)));
  for (const s of sections(o)) {
    body.push(para(run(s.title), "Heading1", rtl(s.title)));
    for (const i of s.items) body.push(para(run(`${i.done ? "✓" : "•"} ${i.text} `) + (i.time ? run(i.time, quiet) : ""), "", rtl(i.text)));
  }
  const spoken = talk(o);
  if (spoken.length) body.push(para(run(o.words.transcript), "Heading1", rtl(o.words.transcript)));
  for (const p of spoken) body.push(para((p.time ? run(`${p.time}  `, quiet) : "") + run(p.text), "", rtl(p.text)));
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const style = (id: string, name: string, size: number, before: number) =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="${before}" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`;
  const files: Record<string, string> = {
    "[Content_Types].xml": `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    "_rels/.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/_rels/document.xml.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "word/styles.xml": `${head}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${style("Title", "Title", 36, 0)}${style("Heading1", "heading 1", 26, 280)}</w:styles>`,
    "word/document.xml": `${head}<w:document ${W}><w:body>${body.join("")}<w:sectPr><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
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
      return { filename: `${stem}.srt`, mimeType: "application/x-subrip", body: asSrt(o.lines) };
  }
}
