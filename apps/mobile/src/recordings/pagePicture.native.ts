import { Image } from "react-native";
import { i18next } from "@inborn/i18n";
import { getLocales } from "expo-localization";
import type { FormPage, RecordingPaper, TextPiece } from "@inborn/core";
import { closePdf, isScan, ocrLanguages, openPdf, pageText, recognizeText, renderPage } from "../../modules/doc-extract";
import { deleteFile } from "../documents/files";
import { formText } from "../documents/formText";
import { readInItsLanguage, scanLanguages } from "../documents/scanLanguages";
import type { PagePicture } from "./pagePicture";

export type { PagePicture };

/** Four times 72 dpi: small print stays sharp when the page is enlarged. */
const PDF_SCALE = 4;

/** Where the words of the last pages stand: going back and forth between two sentences must not read the page again. Never written down. */
const KEPT_PAGES = 8;
const places = new Map<string, TextPiece[]>();

async function readPlaces(uri: string, form?: FormPage): Promise<TextPiece[]> {
  const available = await ocrLanguages();
  const read = await readInItsLanguage((asked) => recognizeText(uri, asked), scanLanguages([i18next.language, ...getLocales().map((l) => l.languageTag)], available), available);
  return (read.pieces?.length && formText(form, read.pieces)?.pieces) || (read.pieces ?? []);
}

/** The picture of one page of a kept paper: the photo itself, or the page of a PDF drawn for the screen. */
export async function openPage(paper: RecordingPaper, index: number, path: string): Promise<PagePicture> {
  let uri = path;
  let printed: TextPiece[] | undefined;
  let scanned: FormPage | undefined;
  if (paper.kind === "pdf") {
    const pdf = await openPdf(path);
    try {
      uri = await renderPage(pdf.id, index, PDF_SCALE);
      const text = await pageText(pdf.id, index).catch(() => null);
      if (text && isScan(text)) scanned = text.form;
      else printed = text ? (formText(text.form)?.pieces ?? text.pieces) : undefined;
    } finally {
      await closePdf(pdf.id).catch(() => undefined);
    }
  }
  const drop = () => {
    if (uri !== path) deleteFile(uri);
  };
  const key = `${paper.id}/${index}`;
  let reading: Promise<TextPiece[]> | null = null;
  try {
    const { width, height } = await Image.getSize(uri);
    if (!width || !height) throw new Error("the page has no size");
    return {
      uri,
      ratio: width / height,
      pieces: () => {
        const known = places.get(key) ?? (printed?.length ? printed : null);
        if (known) return Promise.resolve(known);
        reading ??= readPlaces(uri, scanned).then((found) => {
          places.set(key, found);
          if (places.size > KEPT_PAGES) places.delete(places.keys().next().value!);
          return found;
        });
        return reading;
      },
      /* The reader may still hold the file. */
      drop: () => void (reading ?? Promise.resolve([])).then(drop, drop),
    };
  } catch (e: unknown) {
    drop();
    throw e;
  }
}
