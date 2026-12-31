import { betterReading, detectLanguage, ExtractError, type DocSource, type Ocr, type OpenedDocument, type TextExtractor } from "@inborn/core";

export interface PaperText {
  /** One text per page, as it was read; a page without words is an empty one, so page numbers stay true. */
  pages: string[];
  language: string | null;
}

export interface ReadPaperOptions {
  extractors: readonly TextExtractor[];
  ocr: Ocr | null;
  signal: AbortSignal;
  onPage?(page: number, pages: number): void;
}

export class PaperCancelled extends Error {}

/* A photo of an empty desk still gives the reader a few stray marks. */
const FEWEST_CHARACTERS = 8;
export const hasWords = (text: string): boolean => (text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= FEWEST_CHARACTERS;

/** Every word of a document, page after page; printed pages are read with OCR. Rejects with an ExtractError the documents strings can explain. */
export async function readPaper(source: DocSource, { extractors, ocr, signal, onPage }: ReadPaperOptions): Promise<PaperText> {
  const check = () => {
    if (signal.aborted) throw new PaperCancelled();
  };
  const extractor = extractors.find((x) => x.supports(source.kind));
  if (!extractor) throw new ExtractError("unsupported", source.name);
  const opened: OpenedDocument & { render?: (index: number) => Promise<string> } = await extractor.open(source);
  try {
    const languages = ocr && opened.render ? await ocr.languages() : [];
    const pages: string[] = [];
    for (let i = 0; i < opened.pages; i++) {
      check();
      onPage?.(i + 1, opened.pages);
      const page = await opened.page(i);
      let text = page.text;
      if (page.needsOcr && ocr && opened.render) {
        check();
        /* `recognize` deletes the picture it is given, so nothing waits between the two. */
        const seen = (await ocr.recognize(await opened.render(i), languages)).text;
        if (hasWords(seen)) text = betterReading(text, seen, page.filled);
      }
      pages.push(text.trim() ? text : "");
    }
    check();
    return { pages, language: detectLanguage(pages.join("\n").slice(0, 20_000)) };
  } finally {
    await opened.close().catch(() => undefined);
  }
}
