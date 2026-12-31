import { requireOptionalNativeModule } from "expo";
import type { FormPage, TextPiece } from "@inborn/core";

/** Page text from the native PDF stack: PDFKit on iOS, pdfbox-android on Android. */
export interface NativePageText {
  text: string;
  /** No text layer on the page at all; `isScan` also finds a scan that has one. */
  needsOcr: boolean;
  /** How much of the page its pictures cover, 0 to 1. */
  imageShare: number;
  /** Its printed lines with their places, where `text` may be out of order (iOS). */
  pieces?: TextPiece[];
  /** The fields of the page; only in a file where someone filled something in. */
  form?: FormPage;
}

export interface NativeOpened {
  id: string;
  pages: number;
}

export interface NativeOcrResult {
  text: string;
  confidence: number;
  /** What read this picture, where one phone has two readers (iOS). */
  engine?: string;
  /** What was found where; absent when only plain text came back (Hebrew on iOS). */
  pieces?: TextPiece[];
}

interface NativeDocExtract {
  /** Opens a PDF; rejects with ERR_ENCRYPTED when it asks for a password to open (not when it only restricts copying or printing), ERR_XFA for a form that only Adobe Acrobat can show, else ERR_CORRUPT. */
  openPdf(path: string): Promise<NativeOpened>;
  pageText(id: string, index: number): Promise<NativePageText>;
  /** Renders one page to a PNG in the cache directory at `scale` × 72 dpi and returns its file URI. */
  renderPage(id: string, index: number, scale: number): Promise<string>;
  closePdf(id: string): Promise<void>;
  /** BCP-47 tags of the languages this phone can read a picture in. */
  ocrLanguages(): Promise<string[]>;
  /** Text recognition on an image file, fully on the device. */
  recognizeText(imageUri: string, languages: string[]): Promise<NativeOcrResult>;
  /** "vision" | "tesseract"; tells the details screen what read the scan. */
  ocrEngine(): string;
}

/* A page number, a fax line, a court stamp or a disclaimer stays under this; a printed page holds a few thousand. */
const SCAN_TEXT_AT_MOST = 500;
const SCAN_SHARE_AT_LEAST = 0.5;

/**
 * A page whose words are in a picture: no text at all, or a picture over most of the page with a few printed words on it
 * (a scan with a selectable page number). Read it with OCR, and keep the printed text when OCR found no more than that.
 */
export function isScan(page: Pick<NativePageText, "text" | "needsOcr" | "imageShare">): boolean {
  if (page.needsOcr) return true;
  return page.imageShare >= SCAN_SHARE_AT_LEAST && (page.text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) <= SCAN_TEXT_AT_MOST;
}

const native = requireOptionalNativeModule<NativeDocExtract>("DocExtract");

export const hasDocExtract = (): boolean => native !== null;

function must(): NativeDocExtract {
  if (!native) throw new Error("DocExtract native module unavailable");
  return native;
}

export const openPdf = (path: string): Promise<NativeOpened> => must().openPdf(path);
export const pageText = (id: string, index: number): Promise<NativePageText> => must().pageText(id, index);
export const renderPage = (id: string, index: number, scale = 2): Promise<string> => must().renderPage(id, index, scale);
export const closePdf = (id: string): Promise<void> => must().closePdf(id);
export const ocrLanguages = (): Promise<string[]> => (native ? native.ocrLanguages() : Promise.resolve([]));
export const recognizeText = (imageUri: string, languages: string[]): Promise<NativeOcrResult> => must().recognizeText(imageUri, languages);
export const ocrEngine = (): string => native?.ocrEngine() ?? "none";
