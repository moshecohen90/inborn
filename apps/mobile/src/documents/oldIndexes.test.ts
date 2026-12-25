import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryEmbeddingStore, type Chunk, type DocKind, type DocumentRecord, type TextExtractor } from "@inborn/core";

/* A library written by an older version, as the database would hand it back. */
const saved = new MemoryEmbeddingStore();
const files = new Map<string, string>();
const opened: string[] = [];
let ocr: { languages: () => Promise<string[]>; recognize: () => Promise<{ text: string }> } | null = null;

vi.mock("./db", () => ({ openRagStore: async () => saved, ragStoreKind: () => "sqlcipher" }));
vi.mock("./extract", () => ({
  nativeOcr: () => ocr,
  createExtractors: (): TextExtractor[] => [
    {
      supports: (_kind: DocKind) => true,
      open: async (source) => {
        opened.push(source.uri);
        const text = files.get(source.uri) ?? "";
        return { pages: 1, page: async () => ({ page: 1, text, needsOcr: !text }), render: async () => "/tmp/page.png", close: async () => undefined };
      },
    },
  ],
}));
vi.mock("./files", () => ({
  restoreFiles: async () => undefined,
  whenStored: async () => true,
  copyIntoLibrary: (uri: string, id: string, name: string) => {
    const stored = `/library/${id}-${name}`;
    files.set(stored, files.get(uri) ?? "");
    return stored;
  },
  missingSource: (uri: string) => !files.has(uri),
  deleteFile: (uri: string | undefined) => void (uri && files.delete(uri)),
  readHead: () => new TextEncoder().encode("plain text"),
  resolveDocUri: (uri: string) => uri,
  sha256Of: async (uri: string) => `sha-${files.get(uri) ?? uri}`,
  sizeOf: (uri: string) => (files.get(uri) ?? "").length || 1,
  storedDocPath: (uri: string) => uri,
}));
let prefs = { attachments: {} as Record<string, string[]> };
vi.mock("./prefs", () => ({ readPrefs: () => prefs, writePrefs: (p: typeof prefs) => void (prefs = p) }));

const { DocumentLibrary } = await import("./library");
type Library = InstanceType<typeof DocumentLibrary>;

const TEXT = "The access code for the greenhouse is ZR-4471-QX and it changes every spring.";

const PASSAGE: Chunk = { id: "a:0", docId: "a", ord: 0, page: 1, text: TEXT, start: 0, end: TEXT.length, tokens: 20 };

const record = (id: string, over: Partial<DocumentRecord>): DocumentRecord => ({
  id,
  name: `${id}.txt`,
  kind: "txt",
  sha256: `sha-${TEXT}`,
  bytes: TEXT.length,
  pages: 1,
  indexedPages: 1,
  chunkCount: 1,
  ocrPages: 0,
  flaggedLines: 0,
  status: "indexed",
  embedModel: "embed-e5",
  addedAt: 1,
  uri: `/library/${id}`,
  ...over,
});

const settle = async (library: Library) => {
  for (let i = 0; i < 400; i++) {
    if (library.state().documents.every((d) => d.status !== "queued" && d.status !== "indexing")) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error("indexing never settled");
};

async function boot(...docs: DocumentRecord[]): Promise<Library> {
  for (const d of docs) await saved.putDocument(d);
  const library = new DocumentLibrary();
  await library.ready();
  await settle(library);
  return library;
}

const answers = async (library: Library, id: string) => (await library.ask("What is the access code?", { docIds: [id], history: [], nCtx: 4096, systemPrompt: "" })).prompt.used.length > 0;

beforeEach(async () => {
  for (const d of await saved.listDocuments()) await saved.deleteDocument(d.id);
  files.clear();
  opened.length = 0;
  ocr = null;
  prefs = { attachments: {} };
});

describe("a library an older version left behind", () => {
  it("passages stored for a half-built meaning index are searched by their words, without reading the file again", async () => {
    files.set("/library/a", TEXT);
    await saved.putChunks([PASSAGE], [new Float32Array(1)]);
    const library = await boot(record("a", { vectorPages: 0, error: "no-embedder" }));
    const doc = library.document("a")!;
    expect(doc.status).toBe("indexed");
    expect(doc.vectorPages).toBeUndefined();
    expect(doc.error).toBeUndefined();
    expect(opened).toEqual([]);
    expect(await answers(library, "a")).toBe(true);
  });

  it("a rebuild that never finished, and a read that waited for the index model, are read by their words", async () => {
    files.set("/library/a", TEXT);
    files.set("/library/b", TEXT);
    await saved.putChunks([PASSAGE], [new Float32Array(1)]);
    const library = await boot(record("a", { reindexFrom: "embed-e5", indexedPages: 0 }), record("b", { status: "failed", error: "no-embedder", chunkCount: 0, indexedPages: 0 }));
    for (const id of ["a", "b"]) {
      expect(library.document(id)!.status, id).toBe("indexed");
      expect(library.document(id)!.reindexFrom, id).toBeUndefined();
      expect(await answers(library, id), id).toBe(true);
    }
  });

  it("an unread scan is read once where the device can read pictures, and left alone where it cannot", async () => {
    files.set("/library/scan", "");
    const scan = record("scan", { kind: "pdf", status: "needs-ocr", chunkCount: 0 });
    expect((await boot(scan)).document("scan")!.status).toBe("needs-ocr");
    expect(opened).toEqual([]);

    ocr = { languages: async () => ["en"], recognize: async () => ({ text: TEXT }) };
    const library = await boot(scan);
    expect(library.document("scan")!.status).toBe("indexed");
    expect(await answers(library, "scan")).toBe(true);
  });

  it("a stored document whose file is gone takes the copy the reader adds again", async () => {
    const library = await boot(record("a", { chunkCount: 0, indexedPages: 0, status: "failed", error: "missing" }));
    files.set("/picked/a.txt", TEXT);
    const again = await library.importFile("/picked/a.txt", "a.txt");
    await settle(library);
    expect(again.id).toBe("a");
    expect(library.state().documents).toHaveLength(1);
    expect(library.document("a")!.status).toBe("indexed");
    expect(await answers(library, "a")).toBe(true);
  });
});
