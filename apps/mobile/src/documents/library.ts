import {
  ExtractError,
  Retriever,
  assertImportable,
  buildRagPrompt,
  chunkFor,
  citationsForAnswer,
  filePages,
  indexDocument,
  isAboutAttachment,
  lexicalEmbedder,
  openingHits,
  LEXICAL_INDEX_ID,
  isRelevant,
  relevanceDoors,
  newId,
  planWholeFile,
  readWholeFile,
  wholeFileHits,
  wholeFilePrompt,
  wholeFitTokens,
  isSearchable as searchable,
  type Citation,
  type DocumentRecord,
  type EmbeddingStore,
  type IndexProgress,
  type Message,
  type OpenedDocument,
  type RagPrompt,
  type ReadOptions,
  type RetrievalHit,
  type TextExtractor,
  type WholeFilePlan,
} from "@inborn/core";
import { MemoryEmbeddingStore } from "@inborn/core";
import { openRagStore, ragStoreKind } from "./db";
import { createExtractors, nativeOcr } from "./extract";
import { findDuplicate } from "./dedupe";
import { copyIntoLibrary, deleteFile, missingSource, readHead, resolveDocUri, restoreFiles, sha256Of, sizeOf, storedDocPath, whenStored } from "./files";
import { readPrefs, writePrefs, type DocumentPrefs } from "./prefs";
/* The gate owns the reasons, so a new one cannot be reported here and go unhandled there. */
import type { AttachmentBlock } from "../lib/docsGate";

/* The size every stored index was cut to, so an old and a new file give passages of one length. */
const WORD_INDEX_CONTEXT = 512;
/** Attachment keys with this prefix belong to a chat not created yet and are never saved. */
export const RAM_ATTACH_PREFIX = "ram:";

export interface AttachmentState {
  hasAttachment: boolean;
  hasIndex: boolean;
  /** At least one attached document is queued or still being read. */
  indexing: boolean;
  blocked: AttachmentBlock;
  /** How many attached documents are still being read, for the "reading your documents" notice. */
  reading: number;
}

export interface LibraryState {
  documents: DocumentRecord[];
  progress: Map<string, IndexProgress>;
  attachments: Record<string, string[]>;
  storeKind: string;
}

/** Instant never places [n] marks (models run D15); every larger tier and import is asked to. */
export const canCiteMarkers = (modelId: string | undefined): boolean => modelId !== "instant";

export interface AskOptions {
  docIds?: string[];
  history?: Message[];
  nCtx?: number;
  systemPrompt?: string;
  answerLanguage?: string;
  /** False for Instant: it never places [n] marks, so the prompt does not ask and the chips show as plain sources (models run D15). */
  citeMarkers?: boolean;
}

export interface AskResult {
  prompt: RagPrompt;
  /** Milliseconds spent ranking the passages. */
  retrieveMs: number;
  /** The question was about the attached file itself, so the passages are its opening, not matches (`groundedCitations`). */
  overview?: boolean;
}

export interface WholeFileOptions extends AskOptions {
  complete: ReadOptions["complete"];
  onSection?: ReadOptions["onSection"];
  signal?: AbortSignal;
}

export interface WholeFileResult {
  prompt: RagPrompt;
  plan: WholeFilePlan;
}

/** A pending or running indexing job. */
interface Job {
  abort: AbortController;
  /** Every page is read again from the first: a scan an older version never read. */
  startOver: boolean;
}

/** All of a file's passages are stored: whatever an older version still wanted to do to them, it is searchable as it is. */
function settled(doc: DocumentRecord): DocumentRecord {
  const done: DocumentRecord = { ...doc, status: "indexed" };
  delete done.reindexFrom;
  delete done.vectorPages;
  delete done.error;
  return done;
}

/**
 * The document library (spec §5.5, S40): import → extract → (OCR) → chunk → store, one document at a time, with
 * cancel/resume, per-chat attachments and the retrieval + prompt for a question. Files are searched by their words.
 */
export class DocumentLibrary {
  private store: EmbeddingStore | null = null;
  private extractors: TextExtractor[] = createExtractors();
  private retriever: Retriever | null = null;
  private docs = new Map<string, DocumentRecord>();
  private progress = new Map<string, IndexProgress>();
  private jobs = new Map<string, Job>();
  private queue: string[] = [];
  private current: { id: string; done: Promise<void> } | null = null;
  private running = false;
  private listeners = new Set<() => void>();
  private prefs: DocumentPrefs = readPrefs();
  private booted: Promise<void> | null = null;
  private disposed = false;
  private storeKind: string = ragStoreKind();

  ready(): Promise<void> {
    return (this.booted ??= this.boot());
  }

  private async boot(): Promise<void> {
    let saved: EmbeddingStore;
    try {
      saved = await openRagStore();
    } catch (e: unknown) {
      console.warn("[documents] store unavailable, keeping the index in memory for this run", e);
      saved = new MemoryEmbeddingStore();
      this.storeKind = "memory";
    }
    if (this.disposed) return;
    this.store = saved;
    for (const d of await this.store.listDocuments()) {
      /* A crash mid-index leaves "indexing"; it resumes from the committed page on the next tap. */
      const doc = d.status === "indexing" ? { ...d, status: "cancelled" as const } : d;
      const uri = doc.uri ? storedDocPath(doc.uri) : doc.uri;
      /* Records written before round 9 hold an absolute URI of a container that may be gone (QA F11); re-based once, then kept relative. */
      if (uri !== doc.uri) {
        const migrated = { ...doc, uri };
        this.docs.set(d.id, migrated);
        void this.store.putDocument(migrated);
      } else this.docs.set(d.id, doc);
    }
    await restoreFiles(new Set([...this.docs.values()].flatMap((d) => (d.uri ? [d.uri] : []))));
    this.finishOldIndexes();
    this.notify();
  }

  /** What an older version left half done: stored passages are searched as they are, the rest (unread scans too) is read. */
  private finishOldIndexes(): void {
    for (const doc of this.docs.values()) {
      if (doc.vectorPages !== undefined) this.commit(settled(doc));
      else if (doc.reindexFrom || (doc.status === "failed" && doc.error === "no-embedder")) this.enqueue(doc.id);
      else if (doc.status === "needs-ocr" && nativeOcr()) this.enqueue(doc.id, { startOver: true });
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private notify(): void {
    for (const l of this.listeners) l();
  }

  state(): LibraryState {
    return { documents: [...this.docs.values()].sort((a, b) => b.addedAt - a.addedAt), progress: this.progress, attachments: this.prefs.attachments, storeKind: this.storeKind };
  }

  document(id: string): DocumentRecord | undefined {
    return this.docs.get(id);
  }

  // ---- preferences -------------------------------------------------------------

  private savePrefs(): void {
    /* A screen unmounting after the wipe would otherwise write the old attachments back into a fresh documents.json. */
    if (this.disposed) return;
    const attachments = Object.fromEntries(Object.entries(this.prefs.attachments).filter(([k]) => !k.startsWith(RAM_ATTACH_PREFIX)));
    writePrefs({ ...this.prefs, attachments });
  }

  attach(chatId: string, docId: string): void {
    const list = this.prefs.attachments[chatId] ?? [];
    if (!list.includes(docId)) this.prefs.attachments[chatId] = [...list, docId];
    this.savePrefs();
    this.notify();
  }

  detach(chatId: string, docId: string): void {
    const list = this.prefs.attachments[chatId] ?? [];
    this.prefs.attachments[chatId] = list.filter((d) => d !== docId);
    if (!this.prefs.attachments[chatId]?.length) delete this.prefs.attachments[chatId];
    this.savePrefs();
    this.notify();
  }

  /** The first message creates the chat: what was attached under the draft key follows it to the real id. */
  moveAttachments(from: string, to: string): void {
    const list = this.prefs.attachments[from];
    delete this.prefs.attachments[from];
    if (list?.length) this.prefs.attachments[to] = [...new Set([...(this.prefs.attachments[to] ?? []), ...list])];
    this.savePrefs();
    this.notify();
  }

  detachAll(chatId: string): void {
    if (!this.prefs.attachments[chatId]) return;
    delete this.prefs.attachments[chatId];
    this.savePrefs();
    this.notify();
  }

  attachedTo(chatId: string): DocumentRecord[] {
    return (this.prefs.attachments[chatId] ?? []).map((id) => this.docs.get(id)).filter((d): d is DocumentRecord => !!d);
  }

  /**
   * What this chat's attachments can offer the turn about to be sent, read live rather than from a render snapshot
   * (QA F125/F126: the Chat screen's copy is one render behind the import that queued the job).
   */
  attachmentState(chatId: string): AttachmentState {
    const docs = this.attachedTo(chatId);
    /* An old index being read again is answered from meanwhile; only a first read is waited for (QA F353). */
    const reading = docs.filter((d) => (this.jobs.has(d.id) || d.status === "queued" || d.status === "indexing") && !d.reindexFrom);
    const indexing = reading.length > 0;
    const hasIndex = docs.some(searchable);
    const unread = docs.filter((d) => !searchable(d));
    const blocked: AttachmentBlock =
      hasIndex || indexing
        ? null
        : /* Reading is over and nothing came out: an unreadable scan holds no source, so the turn must not go out as if it did (QA F302). */
          unread.some((d) => d.status === "empty" || d.status === "needs-ocr")
          ? "no-text"
          : null;
    return { hasAttachment: docs.length > 0, hasIndex, indexing, blocked, reading: reading.length };
  }

  /** Resolves once nothing attached to this chat is queued or being read, so the answer can see what the user attached. */
  whenAttachmentsRead(chatId: string, signal?: AbortSignal): Promise<void> {
    if (!this.attachmentState(chatId).indexing || signal?.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        off();
        signal?.removeEventListener("abort", done);
        resolve();
      };
      const off = this.subscribe(() => {
        if (!this.attachmentState(chatId).indexing) done();
      });
      signal?.addEventListener("abort", done, { once: true });
    });
  }

  // ---- import -------------------------------------------------------------------

  /** Copies the file in, sniffs it, records it and queues indexing. Failures are recorded on the document, never thrown. */
  async importFile(sourceUri: string, name: string): Promise<DocumentRecord> {
    await this.ready();
    const id = newId();
    const bytes = sizeOf(sourceUri);
    const base: DocumentRecord = { id, name, kind: "unknown", bytes, pages: 0, addedAt: Date.now(), status: "queued", indexedPages: 0, chunkCount: 0, flaggedLines: 0, ocrPages: 0 };
    let doc: DocumentRecord;
    try {
      /* Asked before the size, because a source that is not there and a source of 0 bytes are the same 0 (QA F277). */
      if (missingSource(sourceUri)) throw new ExtractError("missing", `${name}: nothing to read at ${sourceUri}`);
      const kind = assertImportable(name, bytes, readHead(sourceUri));
      const uri = copyIntoLibrary(sourceUri, id, name);
      /* The record is saved only once its bytes are: a reload in between leaves no record pointing at nothing. */
      await whenStored(uri);
      /* File.copy() can return before Android has written every byte (vault D5); the hash must cover the whole file. */
      for (let i = 0; sizeOf(uri) < bytes && i < 100; i++) await new Promise((r) => setTimeout(r, 50));
      const sha256 = await sha256Of(uri);
      /* The same file picked twice is one document (models run D16): keep the indexed copy, drop the new one. */
      const twin = findDuplicate(this.docs.values(), sha256, bytes);
      if (twin) {
        const twinGone = missingSource(twin.uri ? resolveDocUri(twin.uri) : "");
        /* A twin whose bytes are gone, or whose read failed, is the file the user is trying again: it gets these bytes and a fresh read. */
        if (uri !== twin.uri && (twinGone || twin.status === "failed") && !this.jobs.has(twin.id)) {
          if (!twinGone) deleteFile(twin.uri);
          const fresh: DocumentRecord = { ...twin, kind, uri, sha256, bytes, status: "queued", indexedPages: 0, chunkCount: 0, ocrPages: 0, flaggedLines: 0 };
          delete fresh.error;
          delete fresh.reindexFrom;
          this.commit(fresh);
          this.enqueue(twin.id);
          return this.docs.get(twin.id) ?? fresh;
        }
        if (uri !== twin.uri && twinGone) this.commit({ ...twin, uri });
        else if (uri !== twin.uri) deleteFile(uri);
        /* A twin that never got an index is read again here: adding the file a second time is what a user does about it,
           and before this it was the one action that could not help (QA F138). */
        if (twin.chunkCount === 0) this.resume(twin.id);
        return this.docs.get(twin.id) ?? twin;
      }
      doc = { ...base, kind, uri, sha256 };
    } catch (e: unknown) {
      const reason = (e as Partial<ExtractError>).reason ?? "corrupt";
      if (!(e as Partial<ExtractError>).reason) console.warn("[documents] import failed", e);
      doc = { ...base, status: reason === "empty" ? "empty" : "failed", error: reason };
    }
    this.docs.set(id, doc);
    await this.store!.putDocument(doc);
    this.notify();
    if (doc.status === "queued") this.enqueue(id);
    return doc;
  }

  // ---- indexing -----------------------------------------------------------------

  private enqueue(id: string, opts: { startOver?: boolean } = {}): void {
    if (this.jobs.has(id)) return;
    this.jobs.set(id, { abort: new AbortController(), startOver: opts.startOver ?? false });
    const doc = this.docs.get(id);
    if (doc && doc.status !== "queued") this.commit({ ...doc, status: "queued" });
    this.queue.push(id);
    void this.pump();
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queue.length) {
        const id = this.queue.shift()!;
        const job = this.jobs.get(id);
        if (!job) continue;
        const done = this.runJob(id, job);
        this.current = { id, done };
        await done;
        this.current = null;
        this.jobs.delete(id);
        /* The job outlives its last commit, so a turn waiting on "nothing is being read any more" needs this one. */
        this.notify();
      }
    } finally {
      this.current = null;
      this.running = false;
    }
  }

  private async runJob(id: string, job: Job): Promise<void> {
    const doc = this.docs.get(id);
    const store = this.store;
    if (!doc || !store) return;
    const extractor = this.extractors.find((x) => x.supports(doc.kind));
    if (!extractor) {
      this.commit({ ...doc, status: "failed", error: "unsupported" });
      return;
    }
    /* Bytes no longer held (a desktop blob after a reload, a web record from before round 101): only the stored passages are left. */
    if (missingSource(doc.uri ? resolveDocUri(doc.uri) : "")) {
      this.commit(searchable(doc) ? settled(doc) : { ...doc, status: "failed", error: "missing" });
      return;
    }
    let opened: OpenedDocument & { render?: (index: number) => Promise<string> };
    try {
      opened = await this.openWithRetry(extractor, doc);
    } catch (e: unknown) {
      const reason = (e as Partial<ExtractError>).reason ?? "corrupt";
      this.commit({ ...doc, status: reason === "empty" ? "empty" : "failed", error: reason });
      return;
    }
    const ocrEngine = nativeOcr();
    const ocr = ocrEngine && opened.render ? { engine: ocrEngine, languages: await ocrEngine.languages(), render: opened.render } : undefined;
    const started = Date.now();
    const result = await indexDocument({
      doc: job.startOver ? { ...doc, indexedPages: 0, chunkCount: 0, ocrPages: 0, flaggedLines: 0 } : doc,
      opened,
      embedder: null,
      store,
      ocr,
      signal: job.abort.signal,
      chunk: chunkFor(WORD_INDEX_CONTEXT),
      onProgress: (p) => {
        this.progress.set(id, p);
        const current = this.docs.get(id);
        if (current) this.docs.set(id, { ...current, status: "indexing", indexedPages: p.page, pages: p.pages, chunkCount: p.chunks });
        if (current?.reindexFrom && p.phase === "store") this.retriever?.invalidate();
        this.notify();
      },
    });
    await opened.close().catch(() => undefined);
    const pages = Math.max(1, result.indexedPages);
    console.log(`[documents] ${doc.name}: ${result.status}${result.error ? ` (${result.error})` : ""} · ${result.indexedPages}/${result.pages} pages · ${result.chunkCount} chunks · ${Date.now() - started} ms (${Math.round((Date.now() - started) / pages)} ms/page)`);
    this.progress.delete(id);
    this.commit(result);
    this.retriever?.invalidate();
  }

  /* A copy made a moment ago can still read back as 0 bytes on Android; a non-empty file gets one more try. */
  private async openWithRetry(extractor: TextExtractor, doc: DocumentRecord): Promise<OpenedDocument> {
    const source = { uri: doc.uri ? resolveDocUri(doc.uri) : "", name: doc.name, kind: doc.kind, bytes: doc.bytes };
    try {
      return await extractor.open(source);
    } catch (e: unknown) {
      if ((e as Partial<ExtractError>).reason !== "empty" || doc.bytes === 0) throw e;
      await new Promise((r) => setTimeout(r, 400));
      return extractor.open(source);
    }
  }

  private commit(doc: DocumentRecord): void {
    if (!this.docs.has(doc.id)) return;
    this.docs.set(doc.id, doc);
    void this.store?.putDocument(doc);
    this.notify();
  }

  cancel(id: string): void {
    const job = this.jobs.get(id);
    job?.abort.abort();
    if (!job || this.current?.id === id) return;
    this.queue = this.queue.filter((q) => q !== id);
    this.jobs.delete(id);
    const doc = this.docs.get(id);
    if (doc) this.commit({ ...doc, status: "cancelled" });
  }

  /** Resumes a cancelled/failed document from its committed page. */
  resume(id: string): void {
    if (this.docs.has(id)) this.enqueue(id);
  }

  async remove(id: string): Promise<void> {
    const doc = this.docs.get(id);
    this.docs.delete(id);
    this.cancel(id);
    this.progress.delete(id);
    for (const chatId of Object.keys(this.prefs.attachments)) this.detach(chatId, id);
    deleteFile(doc?.uri);
    await this.store?.deleteDocument(id);
    /* The read under way saves its last page before it stops, which would bring the document back. */
    if (this.current?.id === id) {
      this.notify();
      await this.current.done.catch(() => undefined);
      await this.store?.deleteDocument(id);
    }
    this.retriever?.invalidate();
    this.notify();
  }

  /** Delete everything (§5.7): no job of this library outlives the wipe, and nothing it holds writes again. */
  async dispose(): Promise<void> {
    this.disposed = true;
    this.queue = [];
    for (const job of this.jobs.values()) job.abort.abort();
    this.retriever = null;
    for (let i = 0; this.running && i < 50; i++) await new Promise((r) => setTimeout(r, 100));
  }

  // ---- questions ----------------------------------------------------------------

  /** Retrieval + the fenced prompt for a question; `noAnswer` means "say not found" without the model. */
  async ask(question: string, o: AskOptions = {}): Promise<AskResult> {
    await this.ready();
    if (!this.store) throw new Error("no-store");
    const store = this.store;
    const retriever = (this.retriever ??= new Retriever(store, lexicalEmbedder));
    const docIds = (o.docIds?.length ? o.docIds : [...this.docs.keys()]).filter((id) => {
      const d = this.docs.get(id);
      return !!d && searchable(d);
    });
    /* "What is this file about?" names no subject a passage could match: it is handed the files' opening instead. */
    const overview = !!o.docIds?.length && docIds.length > 0 && isAboutAttachment(question);
    const started = Date.now();
    /* Vectors an older version stored are set aside: 0 pages of each document are searched by them. */
    const vectorPages = Object.fromEntries(docIds.map((id) => [id, 0]));
    const hits = !docIds.length ? [] : overview ? openingHits(await Promise.all(docIds.map((id) => store.chunksOf(id)))) : await retriever.retrieve(question, { docIds, vectorPages });
    const retrieveMs = Date.now() - started;
    const doors = relevanceDoors(LEXICAL_INDEX_ID);
    const only = overview && docIds.length === 1 && hits.length ? this.docs.get(docIds[0]!) : undefined;
    const opening = only ? { pages: Math.max(...hits.map((h) => h.chunk.page)), of: only.pages } : undefined;
    const shape = { question, docs: this.docs, embedderId: LEXICAL_INDEX_ID, nCtx: o.nCtx ?? 4096, history: o.history, systemPrompt: o.systemPrompt, answerLanguage: o.answerLanguage, citeMarkers: o.citeMarkers };
    let prompt = buildRagPrompt({ ...shape, hits, overview, opening });
    /* A short paper asked about in other words than its own goes in whole; the model still says when it holds no answer. */
    const whole = prompt.noAnswer && o.docIds?.length ? await this.wholeHits(question, docIds, shape.nCtx, o.systemPrompt) : [];
    if (whole.length) prompt = buildRagPrompt({ ...shape, hits: whole, overview: true });
    /* Not behind __DEV__: F282 was a release build citing an off-topic passage, and no screen prints the two numbers that decided it. */
    console.log(`[rag] words${overview ? " overview" : ""}${whole.length ? " whole" : ""} hits=${hits.length} used=${prompt.used.length} ${retrieveMs} ms | ${hits.map((h) => `${h.chunk.docId}#${h.chunk.ord} terms=${h.bm25Terms} bm25=${h.bm25.toFixed(2)} ${overview || isRelevant(h, doors) ? "KEPT" : "dropped"}`).join(" · ")}`);
    return { prompt, retrieveMs, ...(overview ? { overview: true } : {}) };
  }

  /** Every section of the files when all of them fit one prompt, else none. */
  private async wholeHits(question: string, docIds: string[], nCtx: number, systemPrompt?: string): Promise<RetrievalHit[]> {
    const files = (await Promise.all(docIds.map((id) => this.store!.chunksOf(id)))).map(filePages);
    const plan = planWholeFile(files, { fitTokens: wholeFitTokens(nCtx, systemPrompt, question), pagesOf: (id) => this.docs.get(id)?.pages ?? 0 });
    return plan.whole ? wholeFileHits(plan) : [];
  }

  /**
   * The whole of the attached files for an ask that needs all of it (round 132): in whole when it fits the prompt,
   * otherwise read section by section through `complete`. Null when nothing attached has text, or once `signal` aborts.
   */
  async readWhole(question: string, o: WholeFileOptions): Promise<WholeFileResult | null> {
    await this.ready();
    const store = this.store;
    if (!store) throw new Error("no-store");
    const docIds = (o.docIds ?? []).filter((id) => {
      const d = this.docs.get(id);
      return !!d && searchable(d);
    });
    const files = (await Promise.all(docIds.map((id) => store.chunksOf(id)))).map(filePages);
    const plan = planWholeFile(files, { fitTokens: wholeFitTokens(o.nCtx ?? 4096, o.systemPrompt, question), pagesOf: (id) => this.docs.get(id)?.pages ?? 0 });
    if (!plan.sections.length) return null;
    const started = Date.now();
    const notes = plan.whole ? undefined : await readWholeFile(plan, { complete: o.complete, docs: this.docs, onSection: o.onSection, signal: o.signal });
    if (notes === null) return null;
    const prompt = wholeFilePrompt({ question, plan, notes, docs: this.docs, systemPrompt: o.systemPrompt, answerLanguage: o.answerLanguage, citeMarkers: o.citeMarkers });
    console.log(`[rag] whole-file ${plan.whole ? "whole" : `sections=${plan.sections.length}`} pages=${plan.pagesRead}/${plan.pagesTotal} prompt≈${prompt.promptTokens} ${Date.now() - started} ms`);
    return { prompt, plan };
  }

  citationsFor(answer: string, citations: Citation[]): { shown: Citation[]; cited: boolean } {
    return citationsForAnswer(answer, citations);
  }

  async passage(chunkId: string): Promise<{ text: string; doc: DocumentRecord | undefined; page: number } | null> {
    const chunk = await this.store?.getChunk(chunkId);
    if (!chunk) return null;
    return { text: chunk.text, doc: this.docs.get(chunk.docId), page: chunk.page };
  }
}

let shared: DocumentLibrary | null = null;
export function getLibrary(): DocumentLibrary {
  return (shared ??= new DocumentLibrary());
}

/** Delete everything, before the files go: the library stops every job, watcher and write it could still make. */
export async function retireLibrary(): Promise<void> {
  await shared?.dispose();
}

/** After Delete everything the next caller boots a library from the emptied store, not the old in-memory list. */
export function resetLibrary(): void {
  shared = null;
}
