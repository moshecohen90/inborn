import { DocxExtractor, ExtractError, HtmlExtractor, TextFileExtractor, XlsxExtractor, type DocKind, type DocSource, type Ocr, type OpenedDocument, type TextExtractor } from "@inborn/core";
import { readBytes } from "./files";
import { formText } from "./formText";
import { isFilled, readForm } from "./pdfjsForm";

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let pdfjs: Promise<PdfJs> | null = null;

/* The worker file is copied next to the bundle by `pnpm wasm` (apps/mobile/package.json); pdf.js never fetches fonts or cmaps here. */
async function loadPdfJs(): Promise<PdfJs> {
  return (pdfjs ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((m) => {
    m.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
    return m;
  }));
}

/** Web + desktop: pdf.js in the page (spec §5.5 "Web/Desktop pdf.js"); no network, the file is a local Blob. */
export class PdfJsExtractor implements TextExtractor {
  supports(kind: DocKind): boolean {
    return kind === "pdf";
  }

  async open(source: DocSource): Promise<OpenedDocument> {
    const lib = await loadPdfJs();
    const data = await readBytes(source.uri);
    if (!data.length) throw new ExtractError("empty");
    let doc;
    try {
      doc = await lib.getDocument({ data, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: true, enableXfa: true }).promise;
    } catch (e: unknown) {
      const name = (e as { name?: string }).name;
      if (name === "PasswordException") throw new ExtractError("encrypted", "password-protected PDF");
      throw new ExtractError("corrupt", e instanceof Error ? e.message : "cannot parse PDF");
    }
    if (doc.isPureXfa) {
      await doc.destroy();
      throw new ExtractError("adobe-only", "a form in Adobe's own format");
    }
    let filled: Promise<boolean> | null = null;
    const anyFilled = async () => {
      for (let n = 1; n <= doc.numPages; n++) if (await isFilled(await doc.getPage(n))) return true;
      return false;
    };
    return {
      pages: doc.numPages,
      page: async (index) => {
        const page = await doc.getPage(index + 1);
        const form = (await (filled ??= anyFilled())) ? formText(await readForm(page)) : null;
        if (form) return { page: index + 1, text: form.text, needsOcr: false, filled: form.filled };
        const content = await page.getTextContent();
        let text = "";
        let lastY: number | null = null;
        for (const item of content.items) {
          if (!("str" in item)) continue;
          const y = item.transform[5] as number;
          if (lastY !== null && Math.abs(y - lastY) > 2) text += "\n";
          else if (text && !text.endsWith(" ") && !text.endsWith("\n")) text += " ";
          text += item.str;
          lastY = y;
        }
        page.cleanup();
        return { page: index + 1, text, needsOcr: !text.trim() };
      },
      close: () => doc.destroy(),
    };
  }
}

export function createExtractors(): TextExtractor[] {
  return [new PdfJsExtractor(), new TextFileExtractor(readBytes), new DocxExtractor(readBytes), new XlsxExtractor(readBytes), new HtmlExtractor(readBytes)];
}

/** No text recognition in a browser or on a desktop: a photo is refused at the door, a scan is said to hold no text. */
export const readsPhotos = (): boolean => false;

export function nativeOcr(): Ocr | null {
  return null;
}
