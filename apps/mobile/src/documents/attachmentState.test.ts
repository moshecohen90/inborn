import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryEmbeddingStore, type DocKind, type OpenedDocument, type TextExtractor } from "@inborn/core";
import { planDocsTurn } from "../lib/docsGate";

/* The saved library, as the SQLCipher database would hold it. */
const saved = new MemoryEmbeddingStore();
const files = new Map<string, string>();
/* Held open per page so a test can ask its question while the document is still being read. */
let hold: (() => void) | null = null;
let readerBroken = false;

vi.mock("./db", () => ({ openRagStore: async () => saved, ragStoreKind: () => "sqlcipher" }));
vi.mock("./extract", () => ({
  nativeOcr: () => null,
  createExtractors: (): TextExtractor[] => [
    {
      supports: (kind: DocKind) => kind === "txt" || kind === "image" || kind === "pdf",
      open: async (source): Promise<OpenedDocument> => {
        if (readerBroken) throw new Error("the reader stopped");
        return {
          pages: 1,
          page: async (page: number) => {
            if (hold) await new Promise<void>((r) => (hold = r));
            const text = files.get(source.uri) ?? "";
            /* An empty page with no text layer is what a scan looks like where nothing can read pictures. */
            return { page: page + 1, text, needsOcr: !text };
          },
          close: async () => undefined,
        };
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
  missingSource: () => false,
  deleteFile: (uri: string | undefined) => void (uri && files.delete(uri)),
  readHead: (uri: string) => new TextEncoder().encode(/\.pdf$/.test(uri) ? "%PDF-1.4" : "plain text"),
  resolveDocUri: (uri: string) => uri,
  /* Content-addressed like the real one, so importing the same file twice really is a duplicate. */
  sha256Of: async (uri: string) => `sha-${files.get(uri) ?? uri}`,
  sizeOf: (uri: string) => (files.get(uri) ?? "").length || 1,
  storedDocPath: (uri: string) => uri,
}));
let prefs = { attachments: {} as Record<string, string[]> };
vi.mock("./prefs", () => ({ readPrefs: () => prefs, writePrefs: (p: typeof prefs) => void (prefs = p) }));

const { DocumentLibrary } = await import("./library");
type Library = InstanceType<typeof DocumentLibrary>;

const settle = async (library: Library) => {
  for (let i = 0; i < 400; i++) {
    if (library.state().documents.every((d) => d.status !== "queued" && d.status !== "indexing")) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error("indexing never settled");
};

/** Imports and attaches exactly the way the chat does: the chip appears before the document has been read. */
async function attach(library: Library, chat: string, name: string, text: string) {
  const uri = `/picked/${name}`;
  files.set(uri, text);
  const doc = await library.importFile(uri, name);
  library.attach(chat, doc.id);
  return doc;
}

beforeEach(async () => {
  for (const d of await saved.listDocuments()) await saved.deleteDocument(d.id);
  files.clear();
  hold = null;
  readerBroken = false;
  prefs = { attachments: {} };
});

describe("attachmentState: what the chat may answer from (QA F125/F126)", () => {
  it("reports a document that is still being read, and the turn waits for it", async () => {
    const library = new DocumentLibrary();
    hold = () => undefined;
    await attach(library, "chat-1", "handbook.txt", "the access code is ZR-4471-QX");

    const mid = library.attachmentState("chat-1");
    expect(mid.hasAttachment).toBe(true);
    expect(mid.indexing).toBe(true);
    expect(mid.reading).toBe(1);
    /* This is the turn that invented an access code on the 6T: it must wait, not go to the model. */
    expect(planDocsTurn(mid)).toEqual({ kind: "wait" });

    const waited = library.whenAttachmentsRead("chat-1");
    let done = false;
    void waited.then(() => (done = true));
    await new Promise((r) => setTimeout(r, 20));
    expect(done).toBe(false);

    const release = hold as unknown as () => void;
    hold = null;
    release();
    await waited;
    await settle(library);

    const after = library.attachmentState("chat-1");
    expect(after.indexing).toBe(false);
    expect(after.hasIndex).toBe(true);
    expect(planDocsTurn(after)).toEqual({ kind: "retrieve" });
  });

  it("a scan nothing here can read has no text, so the turn says so instead of answering", async () => {
    const library = new DocumentLibrary();
    await attach(library, "chat-1", "scan.pdf", "");
    await settle(library);

    const state = library.attachmentState("chat-1");
    expect(state.hasIndex).toBe(false);
    expect(state.indexing).toBe(false);
    expect(state.blocked).toBe("no-text");
    expect(planDocsTurn(state)).toEqual({ kind: "refuse", messageKey: "documents.noText" });
  });

  it("a chat with no attachment is untouched: no wait, no refusal", async () => {
    const library = new DocumentLibrary();
    await attach(library, "other-chat", "handbook.txt", "the access code is ZR-4471-QX");
    await settle(library);

    const state = library.attachmentState("chat-1");
    expect(state).toEqual({ hasAttachment: false, hasIndex: false, indexing: false, blocked: null, reading: 0 });
    expect(planDocsTurn(state)).toEqual({ kind: "model" });
    await expect(library.whenAttachmentsRead("chat-1")).resolves.toBeUndefined();
  });

  it("an aborted turn stops waiting", async () => {
    const library = new DocumentLibrary();
    hold = () => undefined;
    await attach(library, "chat-1", "handbook.txt", "the access code is ZR-4471-QX");
    expect(library.attachmentState("chat-1").indexing).toBe(true);

    const ac = new AbortController();
    const waited = library.whenAttachmentsRead("chat-1", ac.signal);
    ac.abort();
    await expect(waited).resolves.toBeUndefined();

    const release = hold as unknown as () => void;
    hold = null;
    release();
    await settle(library);
  });
});

describe("adding the same file again (QA F139)", () => {
  it("reads a twin that has no passages instead of handing back the dead record", async () => {
    const library = new DocumentLibrary();
    /* The first read is stopped before its first page is committed: a record with no passages. */
    hold = () => undefined;
    const first = await attach(library, "chat-1", "handbook.txt", "the access code is ZR-4471-QX");
    library.cancel(first.id);
    const release = hold as unknown as () => void;
    hold = null;
    release();
    await settle(library);
    expect(library.attachmentState("chat-1").hasIndex).toBe(false);

    /* The user adds the file again, which is the only move the app offers them. */
    const again = await attach(library, "chat-1", "handbook.txt", "the access code is ZR-4471-QX");
    expect(again.id).toBe(first.id);
    await settle(library);

    const state = library.attachmentState("chat-1");
    expect(state.hasIndex).toBe(true);
    expect(planDocsTurn(state)).toEqual({ kind: "retrieve" });
  });

  it("leaves an indexed twin alone: adding it again does not re-read it", async () => {
    const library = new DocumentLibrary();
    const first = await attach(library, "chat-1", "handbook.txt", "the access code is ZR-4471-QX");
    await settle(library);
    const chunks = library.state().documents.find((d) => d.id === first.id)?.chunkCount;
    expect(chunks).toBeGreaterThan(0);

    const again = await attach(library, "chat-1", "handbook.txt", "the access code is ZR-4471-QX");
    expect(again.id).toBe(first.id);
    expect(library.attachmentState("chat-1").indexing).toBe(false);
    expect(library.state().documents.find((d) => d.id === first.id)?.chunkCount).toBe(chunks);
  });
});

/**
 * F302. A file read to the end that carried no text looked exactly like a file we failed to read: `blocked` was
 * `null` for both, so the chat gave the vague "Inborn has not read it" line, and the library row called an empty
 * index "Indexed". The state now has its own name, and the refusal says what to do about it.
 */
describe("F302 · a document with no readable text is its own state", () => {
  it("names the state instead of leaving it unknown, and the turn is refused with that line", async () => {
    const library = new DocumentLibrary();
    /* Whitespace has a text layer, so OCR is not the answer: the file is simply empty of readable text. */
    const doc = await attach(library, "chat-1", "unreadable-scan.pdf", "   \n  \n");
    await settle(library);
    const record = library.state().documents.find((d) => d.id === doc.id)!;
    expect(record.chunkCount).toBe(0);

    const state = library.attachmentState("chat-1");
    expect(state).toMatchObject({ hasAttachment: true, hasIndex: false, indexing: false, blocked: "no-text" });
    expect(planDocsTurn(state)).toEqual({ kind: "refuse", messageKey: "documents.noText" });
  });

  it("a file whose read failed is not called a file with no text (F1)", async () => {
    readerBroken = true;
    const library = new DocumentLibrary();
    const doc = await attach(library, "chat-1", "greenhouse-notes.txt", "The greenhouse vents open at 27 degrees.");
    await settle(library);
    expect(library.state().documents.find((d) => d.id === doc.id)?.status).toBe("failed");

    const state = library.attachmentState("chat-1");
    expect(state.blocked).not.toBe("no-text");
    expect(planDocsTurn(state)).toEqual({ kind: "refuse", messageKey: "documents.notRead" });
  });
});

describe("removing and stopping while a document is being read", () => {
  const release = () => {
    const go = hold as unknown as () => void;
    hold = null;
    go();
  };

  it("a removed document does not come back with the page that was under way", async () => {
    const library = new DocumentLibrary();
    hold = () => undefined;
    const doc = await attach(library, "chat-1", "lease.txt", "the deposit is 1,050");
    await new Promise((r) => setTimeout(r, 10));
    const removed = library.remove(doc.id);
    release();
    await removed;
    expect(library.state().documents).toEqual([]);
    expect(await saved.listDocuments()).toEqual([]);
  });

  it("a document stopped while it waits its turn says so, and can be read later", async () => {
    const library = new DocumentLibrary();
    hold = () => undefined;
    await attach(library, "chat-1", "first.txt", "one");
    const second = await attach(library, "chat-1", "second.txt", "two");
    library.cancel(second.id);
    const status = () => library.state().documents.find((d) => d.id === second.id)?.status;
    expect(status()).toBe("cancelled");
    library.resume(second.id);
    release();
    await settle(library);
    expect(status()).toBe("indexed");
  });
});
