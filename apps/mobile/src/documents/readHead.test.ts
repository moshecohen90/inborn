import { beforeEach, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Map<string, string>());
const seen = vi.hoisted(() => ({ copies: [] as string[], modes: [] as unknown[] }));

vi.mock("expo-file-system", () => {
  const join = (parts: (string | { uri: string })[]) => parts.map((p) => (typeof p === "string" ? p : p.uri)).join("/");
  class Directory {
    uri: string;
    exists = true;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts);
    }
  }
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts);
    }
    get exists() {
      return disk.has(this.uri);
    }
    get size() {
      return disk.get(this.uri)?.length ?? null;
    }
    copySync(to: File) {
      seen.copies.push(to.uri);
      disk.set(to.uri, disk.get(this.uri)!);
    }
    delete() {
      disk.delete(this.uri);
    }
    open(mode: unknown) {
      seen.modes.push(mode);
      /* What the library answers for another app's address, whatever the mode. */
      if (this.uri.startsWith("content:")) throw new Error("File handle is not supported");
      const body = disk.get(this.uri)!;
      return { readBytes: (n: number) => new TextEncoder().encode(body.slice(0, n)), close() {} };
    }
  }
  return { Directory, File, FileMode: { ReadOnly: "r" }, Paths: { cache: { uri: "cache" }, document: { uri: "document" } } };
});
vi.mock("../vault/hash", () => ({ fileSha256: async () => "" }));

const { MAX_DOCUMENT_BYTES } = await import("@inborn/core");
const { readHead } = await import("./files.native");
const head = (uri: string) => new TextDecoder().decode(readHead(uri, 5));

beforeEach(() => {
  disk.clear();
  seen.copies.length = 0;
  seen.modes.length = 0;
});

it("reads the first bytes of a file another app shares, and leaves no copy behind", () => {
  disk.set("content://media/external/file/12", "%PDF-1.7 the lease");
  expect(head("content://media/external/file/12")).toBe("%PDF-");
  expect(seen.copies).toHaveLength(1);
  expect([...disk.keys()]).toEqual(["content://media/external/file/12"]);
});

it("reads the app's own file where it lies, without asking to write", () => {
  disk.set("file:///picked/lease.pdf", "%PDF-1.7");
  expect(head("file:///picked/lease.pdf")).toBe("%PDF-");
  expect(seen).toEqual({ copies: [], modes: ["r"] });
});

it("does not copy a file that is too large to take anyway", () => {
  disk.set("content://huge", { length: MAX_DOCUMENT_BYTES + 1 } as unknown as string);
  expect(readHead("content://huge")).toHaveLength(0);
  expect(seen.copies).toEqual([]);
});
