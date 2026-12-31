import { describe, expect, it, vi } from "vitest";
import type { DocKind, DocSource, ExtractedPage, Ocr, TextExtractor } from "@inborn/core";
import { PaperCancelled, readPaper } from "./readPaper";

const source = (kind: DocKind = "pdf"): DocSource => ({ uri: "file:///a", name: "a", kind, bytes: 1 });
const PRINTED = "The tenant shall pay the rent on the first day of each month.";

function paper(pages: Omit<ExtractedPage, "page">[], kind: DocKind = "pdf") {
  const close = vi.fn(async () => undefined);
  const extractor: TextExtractor = {
    supports: (k) => k === kind,
    open: async () => ({ pages: pages.length, page: async (i: number) => ({ page: i + 1, ...pages[i]! }), render: async (i: number) => `file:///page-${i + 1}.jpg`, close }) as never,
  };
  const read: string[] = [];
  const ocr: Ocr = { id: "test", languages: async () => ["en"], recognize: async (image) => (read.push(image), { text: image.includes("page-2") ? PRINTED : "~ . |" }) };
  return { extractor, ocr, read, close };
}

describe("reading a paper", () => {
  it("takes the text a file has and reads the scanned pages with OCR", async () => {
    const p = paper([{ text: PRINTED, needsOcr: false }, { text: "", needsOcr: true }]);
    const seen: string[] = [];
    const out = await readPaper(source(), { extractors: [p.extractor], ocr: p.ocr, signal: new AbortController().signal, onPage: (a, b) => seen.push(`${a}/${b}`) });
    expect(out).toEqual({ pages: [PRINTED, PRINTED], language: "en" });
    expect(p.read).toEqual(["file:///page-2.jpg"]);
    expect(seen).toEqual(["1/2", "2/2"]);
    expect(p.close).toHaveBeenCalledOnce();
  });
  it("keeps an empty page in its place, without the marks OCR sees on it", async () => {
    const p = paper([{ text: "", needsOcr: true }, { text: PRINTED, needsOcr: false }]);
    expect((await readPaper(source(), { extractors: [p.extractor], ocr: p.ocr, signal: new AbortController().signal })).pages).toEqual(["", PRINTED]);
  });
  it("reads a scan that has a printed page number, and keeps the printed words where OCR found no more", async () => {
    const p = paper([{ text: "Page 1", needsOcr: true }, { text: "12", needsOcr: true }]);
    expect((await readPaper(source(), { extractors: [p.extractor], ocr: p.ocr, signal: new AbortController().signal })).pages).toEqual(["Page 1", PRINTED]);
  });
  it("keeps what was typed into a scanned form beside the words OCR reads on it", async () => {
    const filled = "What was filled in:\n- Tenant: Ana Ruiz";
    const p = paper([{ text: "", needsOcr: true }, { text: `Ana Ruiz\n\n${filled}`, needsOcr: true, filled }]);
    expect((await readPaper(source(), { extractors: [p.extractor], ocr: p.ocr, signal: new AbortController().signal })).pages).toEqual(["", `${PRINTED}\n\n${filled}`]);
  });
  it("keeps the few printed words of a page", async () => {
    const p = paper([{ text: "Annex A", needsOcr: false }, { text: " \n ", needsOcr: false }]);
    expect((await readPaper(source(), { extractors: [p.extractor], ocr: p.ocr, signal: new AbortController().signal })).pages).toEqual(["Annex A", ""]);
  });
  it("stops between pages when it is called off, and lets go of the file", async () => {
    const p = paper([{ text: PRINTED, needsOcr: false }, { text: PRINTED, needsOcr: false }]);
    const ac = new AbortController();
    await expect(readPaper(source(), { extractors: [p.extractor], ocr: null, signal: ac.signal, onPage: () => ac.abort() })).rejects.toBeInstanceOf(PaperCancelled);
    expect(p.close).toHaveBeenCalledOnce();
  });
  it("says so when nothing here reads that kind of file", async () => {
    const p = paper([]);
    await expect(readPaper(source("image"), { extractors: [p.extractor], ocr: null, signal: new AbortController().signal })).rejects.toMatchObject({ reason: "unsupported" });
  });
});
