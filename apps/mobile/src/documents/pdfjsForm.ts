import type { FormField, FormLine, FormPage } from "@inborn/core";
import type { PDFPageProxy } from "pdfjs-dist";

/** What pdf.js tells about one field; its own types say `any`. */
interface Widget {
  subtype?: string;
  rect: number[];
  fieldType?: string;
  fieldValue?: string | string[] | null;
  defaultFieldValue?: string | string[] | null;
  alternativeText?: string;
  contentsObj?: { str: string };
  checkBox?: boolean;
  radioButton?: boolean;
  exportValue?: string;
  buttonValue?: string;
  options?: { exportValue: string; displayValue: string }[];
  multiLine?: boolean;
  password?: boolean;
  readOnly?: boolean;
  fieldName?: string;
  annotationFlags?: number;
}

const HIDDEN = (1 << 1) | (1 << 5);
/** The code printed in the margin of an official form is written by the form itself, for a machine. */
const BARCODE = /bar ?code|pdf417/i;

type Box = Pick<FormField, "x" | "y" | "width" | "height">;

const keptIn = (v: Widget["fieldValue"]) => [v ?? ""].flat().join("\n");

function fieldOf(w: Widget, box: Box): FormField | null {
  const label = w.alternativeText ?? "";
  if ((w.annotationFlags ?? 0) & HIDDEN) return null;
  if (w.subtype === "FreeText") return w.contentsObj?.str.trim() ? { ...box, kind: "text", value: w.contentsObj.str, label: "", multiline: true } : null;
  if (w.subtype !== "Widget" || w.password || (w.readOnly && BARCODE.test(`${label}\n${w.fieldName ?? ""}`))) return null;
  const value = keptIn(w.fieldValue);
  if (w.fieldType === "Tx") return { ...box, kind: "text", value, label, multiline: w.multiLine };
  if (w.fieldType === "Ch") return { ...box, kind: "choice", value, label, options: w.options?.map((o) => ({ value: o.exportValue, text: o.displayValue })) };
  if (w.checkBox) return { ...box, kind: "tick", value: "", on: !["", "Off"].includes(value) && value === (w.exportValue ?? value), label };
  if (w.radioButton) return { ...box, kind: "tick", value: "", on: value !== "" && value === w.buttonValue, label };
  return null;
}

/** Whether anything stands in the page's fields that the form did not come with. */
export async function isFilled(page: PDFPageProxy): Promise<boolean> {
  return ((await page.getAnnotations()) as Widget[]).some((w) => {
    const field = fieldOf(w, { x: 0, y: 0, width: 0, height: 0 });
    return !!field && (field.on || !!field.value.trim()) && (w.subtype === "FreeText" || keptIn(w.fieldValue) !== keptIn(w.defaultFieldValue));
  });
}

/** The fields of a page and its printed lines with the place of each word, as the phones hand them over; undefined for a page without fields. pdf.js gives the width of a piece, not of a letter, so a word stands at its share of the piece. */
export async function readForm(page: PDFPageProxy): Promise<FormPage | undefined> {
  const view = page.getViewport({ scale: 1 });
  const boxOf = (corners: number[]): Box => {
    const [ax, ay, bx, by] = view.convertToViewportRectangle(corners) as [number, number, number, number];
    return { x: Math.min(ax, bx) / view.width, y: Math.min(ay, by) / view.height, width: Math.abs(ax - bx) / view.width, height: Math.abs(ay - by) / view.height };
  };
  const fields = ((await page.getAnnotations()) as Widget[]).flatMap((w) => fieldOf(w, boxOf(w.rect)) ?? []);
  if (!fields.length) return undefined;
  const lines: FormLine[] = [];
  for (const item of (await page.getTextContent()).items) {
    if (!("str" in item) || !item.str.trim()) continue;
    const [a, b, , , e, f] = item.transform as [number, number, number, number, number, number];
    const size = Math.hypot(a, b) || 1;
    const [cos, sin] = [a / size, b / size];
    const at = (from: number, to: number) => boxOf([e + cos * from + sin * item.height * 0.2, f + sin * from - cos * item.height * 0.2, e + cos * to - sin * item.height * 0.8, f + sin * to + cos * item.height * 0.8]);
    const words = [...item.str.matchAll(/\S+/g)].map((m) => {
      const { x, width } = at((item.width * m.index) / item.str.length, (item.width * (m.index + m[0].length)) / item.str.length);
      return { text: m[0], x, width };
    });
    const box = at(0, item.width);
    const last = lines[lines.length - 1];
    const gap = last ? box.x - last.x - last.width : 1;
    if (last && Math.abs(last.y + last.height / 2 - box.y - box.height / 2) < box.height / 3 && gap > -box.height && gap < box.height * 0.3) {
      /* A piece can end inside a word. */
      if (gap < box.height * 0.1 && !/\s$/.test(last.text) && !/^\s/.test(item.str)) {
        const tail = last.words[last.words.length - 1]!;
        const head = words.shift()!;
        tail.text += head.text;
        tail.width = head.x + head.width - tail.x;
      }
      last.words.push(...words);
      last.text = `${last.text}${item.str}`;
      last.width = box.x + box.width - last.x;
    } else lines.push({ ...box, text: item.str, words });
  }
  return { lines: lines.map((l) => ({ ...l, text: l.words.map((w) => w.text).join(" ") })), fields };
}
