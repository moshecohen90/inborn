import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryEmbeddingStore, type DocKind, type OpenedDocument, type TextExtractor } from "@inborn/core";
import { planDocsTurn } from "../lib/docsGate";

/**
 * Round 93 (Moshe, 25.9.2026, web app): "I attach a file and the model does not understand what it is; it is not
 * added to the model at all." Two ways the file never reached the model: a question about the file itself matched no
 * passage (docs/qa/web-attach-fix/before-embed), and without a second download the file was never read at all
 * (docs/qa/web-attach-fix/before-noembed).
 */
const saved = new MemoryEmbeddingStore();
const files = new Map<string, string>();

vi.mock("./db", () => ({ openRagStore: async () => saved, ragStoreKind: () => "indexeddb" }));
vi.mock("./extract", () => ({
  nativeOcr: () => null,
  createExtractors: (): TextExtractor[] => [
    {
      supports: (kind: DocKind) => kind === "txt",
      open: async (source): Promise<OpenedDocument> => ({ pages: 1, page: async (p: number) => ({ page: p + 1, text: files.get(source.uri) ?? "", needsOcr: false }), close: async () => undefined }),
    },
  ],
}));
vi.mock("./files", () => ({
  restoreFiles: async () => undefined,
  whenStored: async () => true,
  copyIntoLibrary: (uri: string) => uri,
  missingSource: () => false,
  deleteFile: () => undefined,
  readHead: () => new TextEncoder().encode("plain text"),
  resolveDocUri: (uri: string) => uri,
  sha256Of: async (uri: string) => `sha-${uri}`,
  sizeOf: (uri: string) => (files.get(uri) ?? "").length || 1,
  storedDocPath: (uri: string) => uri,
}));
let prefs = { attachments: {} as Record<string, string[]> };
vi.mock("./prefs", () => ({ readPrefs: () => prefs, writePrefs: (p: typeof prefs) => void (prefs = p) }));

const { DocumentLibrary } = await import("./library");
type Library = InstanceType<typeof DocumentLibrary>;

const NOTES = "Greenhouse maintenance notes. The Lindqvist greenhouse is heated by a heat pump that was installed in October 2021. The irrigation timer runs twice a day, at 06:15 and at 19:40.";
const ABOUT = "What is this file about? Quote one sentence from it.";

const settle = async (library: Library) => {
  for (let i = 0; i < 400; i++) {
    if (library.state().documents.every((d) => d.status !== "queued" && d.status !== "indexing")) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error("indexing never settled");
};

async function attachNotes(library: Library, chat = "chat") {
  files.set("/picked/greenhouse-notes.txt", NOTES);
  const doc = await library.importFile("/picked/greenhouse-notes.txt", "greenhouse-notes.txt");
  library.attach(chat, doc.id);
  await settle(library);
  return library.document(doc.id)!;
}

beforeEach(async () => {
  prefs = { attachments: {} };
  for (const d of await saved.listDocuments()) await saved.deleteDocument(d.id);
});

describe("round 93 · an attached file reaches the model", () => {
  it("'what is this file about' gets the file's passage and a source", async () => {
    const library = new DocumentLibrary();
    const doc = await attachNotes(library);
    const { prompt } = await library.ask(ABOUT, { docIds: [doc.id] });
    expect(prompt.used.map((h) => h.chunk.docId)).toEqual([doc.id]);
    expect(prompt.citations[0]?.docName).toBe("greenhouse-notes.txt");
    expect(prompt.messages.at(-1)!.content).toContain("Lindqvist greenhouse");
  });

  it("the file is read by its words, and the turn is not refused", async () => {
    const library = new DocumentLibrary();
    const doc = await attachNotes(library);
    expect(doc).toMatchObject({ status: "indexed", embedModel: "lexical" });
    expect(doc.error).toBeUndefined();
    expect(doc.chunkCount).toBeGreaterThan(0);
    const state = library.attachmentState("chat");
    expect(state.blocked).toBeNull();
    expect(planDocsTurn(state)).toEqual({ kind: "retrieve" });
  });

  it("a direct question is answered from the passage", async () => {
    const library = new DocumentLibrary();
    const doc = await attachNotes(library);
    const direct = await library.ask("When was the heat pump in the greenhouse installed?", { docIds: [doc.id] });
    expect(direct.prompt.used.map((h) => h.chunk.docId)).toEqual([doc.id]);
    expect(direct.prompt.citations).toHaveLength(1);
    const about = await library.ask(ABOUT, { docIds: [doc.id] });
    expect(about.prompt.used).toHaveLength(1);
  });

  it("a short file goes whole when no word of the question is in it: the model says whether it holds the answer", async () => {
    const library = new DocumentLibrary();
    const doc = await attachNotes(library);
    const { prompt } = await library.ask("What is the capital of France?", { docIds: [doc.id] });
    expect(prompt.noAnswer).toBe(false);
    expect(prompt.messages[0]!.content).toContain("NOT_FOUND_IN_DOCUMENTS");
    expect(prompt.messages.at(-1)!.content).toContain("Lindqvist greenhouse");
  });

  it("a long file with no matching word gives no passage, so nothing is sent to the model", async () => {
    const library = new DocumentLibrary();
    files.set("/picked/long.txt", Array.from({ length: 400 }, (_, i) => `Entry ${i}: ${NOTES}`).join("\n\n"));
    const doc = await library.importFile("/picked/long.txt", "long.txt");
    await settle(library);
    const { prompt } = await library.ask("What is the capital of France?", { docIds: [doc.id] });
    expect(prompt.used).toHaveLength(0);
    expect(prompt.noAnswer).toBe(true);
  });
});
