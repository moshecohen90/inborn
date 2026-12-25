/**
 * Incremental indexing (spec §5.5: a 200-page file is indexed page by page with a visible progress; §10.4 #30).
 * Every page is committed with its chunks and vectors before `indexedPages` advances, so a cancel, a crash or a
 * full disk resumes from the last committed page and never leaves half a page behind.
 */
import { DEFAULT_CHUNK, chunkPage, chunkingOf, type ChunkOptions } from "./chunker";
import { forDocuments, indexModelOf } from "./embedder";
import { countInstructionLines } from "./injection";
import { LEXICAL_INDEX_ID } from "./overview";
import { detectScript } from "./tokens";
import type { Chunk, DocumentRecord, Embedder, EmbeddingStore, IndexProgress, Ocr, OpenedDocument } from "./types";

export interface IndexOptions {
  doc: DocumentRecord;
  opened: OpenedDocument;
  /** Null while no index model is installed: the chunks are stored without vectors and found by their words. */
  embedder: Embedder | null;
  store: EmbeddingStore;
  /** When set, pages without a text layer are read by OCR; otherwise they only count towards "needs OCR". */
  ocr?: { engine: Ocr; languages: string[]; render: (page: number) => Promise<string> };
  onProgress?: (p: IndexProgress) => void;
  signal?: AbortSignal;
  /** Chunks embedded per engine call. */
  batchSize?: number;
  /** Hard cap on pages (the Free tier's 20-page attachment, §7.3). */
  maxPages?: number;
  chunk?: ChunkOptions;
  now?: () => number;
}

export const chunkId = (docId: string, page: number, ord: number): string => `${docId}:${page}:${ord}`;

/** Has rows a question can search: its own index, or while a rebuild runs, the old embedder's rows found by their words. */
export const isSearchable = (doc: Pick<DocumentRecord, "chunkCount" | "reindexFrom">): boolean => doc.chunkCount > 0 || !!doc.reindexFrom;

/* Bounded so a long file's run cannot hold every vector it made. */
const MEMO_LIMIT = 256;

/** Embeds `texts` in batches; a text already embedded in this run (a repeated header page, an empty form) reuses its vector. */
async function embedTexts(embedder: Embedder, texts: string[], batchSize: number, memo: Map<string, Float32Array>, signal?: AbortSignal): Promise<Float32Array[]> {
  const fresh = [...new Set(texts.filter((t) => !memo.has(t)))];
  for (let i = 0; i < fresh.length; i += batchSize) {
    if (signal?.aborted) throw new IndexCancelled();
    const batch = fresh.slice(i, i + batchSize);
    const vectors = await embedder.embed(forDocuments(embedder.id, batch), signal);
    batch.forEach((t, j) => memo.set(t, vectors[j]!));
  }
  const out = texts.map((t) => memo.get(t)!);
  for (const key of memo.keys()) {
    if (memo.size <= MEMO_LIMIT) break;
    memo.delete(key);
  }
  return out;
}

export class IndexCancelled extends Error {
  constructor() {
    super("cancelled");
    this.name = "IndexCancelled";
  }
}

/** Runs to completion, cancel, or failure; the returned record is what the store holds. */
export async function indexDocument(o: IndexOptions): Promise<DocumentRecord> {
  const now = o.now ?? Date.now;
  const started = now();
  const batchSize = o.batchSize ?? 8;
  const total = Math.min(o.opened.pages, o.maxPages ?? Infinity);
  const doc: DocumentRecord = { ...o.doc, pages: o.opened.pages, status: "indexing", embedModel: o.embedder ? indexModelOf(o.embedder) : LEXICAL_INDEX_ID, chunking: chunkingOf({ ...DEFAULT_CHUNK, ...o.chunk }) };
  delete doc.vectorPages;
  const report = (phase: IndexProgress["phase"]) => o.onProgress?.({ docId: doc.id, phase, page: doc.indexedPages, pages: total, chunks: doc.chunkCount, elapsedMs: now() - started });
  const cancelled = () => o.signal?.aborted === true;
  /* Rows past the committed page are either a page interrupted mid-commit or the old embedder's rows of a rebuild:
     both are replaced page by page below, so a question asked meanwhile still finds the old rows by their words. */
  await o.store.putDocument(doc);
  let ord = (await o.store.chunksOf(doc.id)).filter((c) => c.page <= doc.indexedPages).length;
  doc.chunkCount = ord;
  let blankPages = 0;
  const memo = new Map<string, Float32Array>();
  const scripts = new Map<string, number>();
  try {
    for (let p = doc.indexedPages; p < total; p++) {
      if (cancelled()) throw new IndexCancelled();
      report("extract");
      const page = await o.opened.page(p);
      let text = page.text;
      if (page.needsOcr) {
        if (o.ocr) {
          report("ocr");
          const image = await o.ocr.render(p);
          if (cancelled()) throw new IndexCancelled();
          text = (await o.ocr.engine.recognize(image, o.ocr.languages)).text;
          if (text.trim()) doc.ocrPages++;
        } else blankPages++;
      }
      const { text: normalized, chunks } = chunkPage(text, o.chunk);
      if (!chunks.length) {
        await o.store.deleteChunksOfPage(doc.id, p + 1);
        doc.indexedPages = p + 1;
        await o.store.putDocument(doc);
        report("store");
        continue;
      }
      doc.flaggedLines += countInstructionLines(normalized);
      const script = detectScript(normalized);
      scripts.set(script, (scripts.get(script) ?? 0) + normalized.length);
      const rows: Chunk[] = chunks.map((c, i) => ({ id: chunkId(doc.id, p + 1, ord + i), docId: doc.id, page: p + 1, ord: ord + i, text: c.text, start: c.start, end: c.end, tokens: c.tokens }));
      ord += rows.length;
      if (o.embedder) report("embed");
      const vectors = o.embedder ? await embedTexts(o.embedder, rows.map((r) => r.text), batchSize, memo, o.signal) : [];
      await o.store.deleteChunksOfPage(doc.id, p + 1);
      await o.store.putChunks(rows, vectors);
      doc.chunkCount += rows.length;
      doc.indexedPages = p + 1;
      await o.store.putDocument(doc);
      report("store");
    }
    /* Pages past a lowered cap, or an old index of a longer file, keep no rows once the rebuild is complete. */
    await o.store.deleteChunksFrom(doc.id, total + 1);
    delete doc.reindexFrom;
    const dominant = [...scripts].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (dominant) doc.language = dominant;
    if (!doc.chunkCount) doc.status = blankPages > 0 && !o.ocr ? "needs-ocr" : "empty";
    else doc.status = "indexed";
    delete doc.error;
    await o.store.putDocument(doc);
    report(doc.status === "indexed" ? "done" : doc.status);
    return doc;
  } catch (e: unknown) {
    if (e instanceof IndexCancelled || cancelled()) {
      doc.status = "cancelled";
      await o.store.putDocument(doc);
      report("cancelled");
      return doc;
    }
    doc.status = "failed";
    doc.error = e instanceof Error ? e.message : String(e);
    await o.store.putDocument(doc);
    report("failed");
    return doc;
  }
}
