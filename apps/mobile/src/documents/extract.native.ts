import { asPrinted, DocxExtractor, ExtractError, HtmlExtractor, joinRows, TextFileExtractor, XlsxExtractor, type DocKind, type DocSource, type Ocr, type OpenedDocument, type TextExtractor } from "@inborn/core";
import { i18next } from "@inborn/i18n";
import { getLocales } from "expo-localization";
import { closePdf, hasDocExtract, isScan, ocrEngine, ocrLanguages, openPdf, pageText, recognizeText, renderPage } from "../../modules/doc-extract";
import { uprightPhoto } from "../images/pick";
import { deleteFile, readBytes } from "./files";
import { formText } from "./formText";
import { isReadable, readInItsLanguage, scanLanguages } from "./scanLanguages";

const reasonOf = (e: unknown): ExtractError => {
  const code = (e as { code?: string }).code ?? "";
  const msg = e instanceof Error ? e.message : String(e);
  if (code === "ERR_ENCRYPTED") return new ExtractError("encrypted", msg);
  if (code === "ERR_XFA") return new ExtractError("adobe-only", msg);
  if (code === "ERR_EMPTY") return new ExtractError("empty", msg);
  return new ExtractError("corrupt", msg);
};

/** PDFs through the native module (PDFKit / pdfbox-android); pages are read one at a time. */
export class NativePdfExtractor implements TextExtractor {
  supports(kind: DocKind): boolean {
    return kind === "pdf" && hasDocExtract();
  }

  async open(source: DocSource): Promise<OpenedDocument & { render: (index: number) => Promise<string> }> {
    let opened;
    try {
      opened = await openPdf(source.uri);
    } catch (e: unknown) {
      throw reasonOf(e);
    }
    const id = opened.id;
    return {
      pages: opened.pages,
      page: async (index) => {
        const r = await pageText(id, index);
        const form = formText(r.form);
        return { page: index + 1, text: form?.text ?? joinRows(r.pieces ?? [], r.text), needsOcr: isScan(r), ...(form ? { filled: form.filled, withPicture: (seen) => formText(r.form, seen)?.text ?? null } : {}) };
      },
      /* Tesseract misreads small print that Vision still reads. */
      render: (index) => renderPage(id, index, ocrEngine() === "tesseract" ? 4 : 2),
      close: () => closePdf(id),
    };
  }
}

/** A photo or scan is a one-page document whose only content comes from OCR. */
export class ImageExtractor implements TextExtractor {
  supports(kind: DocKind): boolean {
    return kind === "image";
  }

  async open(source: DocSource): Promise<OpenedDocument & { render: (index: number) => Promise<string> }> {
    return { pages: 1, page: async () => ({ page: 1, text: "", needsOcr: true }), render: () => uprightPhoto(source.uri), close: async () => undefined };
  }
}

export function createExtractors(): TextExtractor[] {
  return [new NativePdfExtractor(), new ImageExtractor(), new TextFileExtractor(readBytes), new DocxExtractor(readBytes), new XlsxExtractor(readBytes), new HtmlExtractor(readBytes)];
}

/** Photos and scans are read as text here; false only without the native module (Expo Go). */
export const readsPhotos = (): boolean => hasDocExtract();

/** Every picture handed over is a temporary copy of one page, so it goes once it has been read. */
const readAndDelete: Ocr["recognize"] = async (uri, languages) => {
  try {
    const read = await readInItsLanguage((asked) => recognizeText(uri, asked), languages, await ocrLanguages());
    /* Vision counts in coarse steps, so only Tesseract's own figure can tell a guess from a reading. */
    if ((read.engine ?? ocrEngine()) === "tesseract" && !isReadable(read)) return { ...read, text: "", pieces: [] };
    return { ...read, text: asPrinted(joinRows(read.pieces ?? [], read.text)) };
  } finally {
    deleteFile(uri);
  }
};

/** iOS Vision (+ Tesseract for scripts Vision lacks) / Android Tesseract, all on the device; null when the native module is missing (Expo Go). */
export function nativeOcr(): Ocr | null {
  if (!hasDocExtract()) return null;
  return {
    id: ocrEngine(),
    languages: async () => scanLanguages([i18next.language, ...getLocales().map((l) => l.languageTag)], await ocrLanguages()),
    recognize: readAndDelete,
  };
}
