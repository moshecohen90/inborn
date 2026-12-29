import { beforeEach, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => ({ made: new Set<string>(), marked: [] as string[], refuse: "" }));
vi.mock("expo-file-system", () => {
  class Directory {
    readonly uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((p) => (typeof p === "string" ? p : p.uri)).join("/");
    }
    get name(): string {
      return this.uri.split("/").at(-1)!;
    }
    get exists(): boolean {
      return disk.made.has(this.uri);
    }
    create(): void {
      disk.made.add(this.uri);
    }
    list(): Directory[] {
      return [...disk.made].filter((uri) => uri.startsWith(`${this.uri}/`)).map((uri) => new Directory(uri));
    }
  }
  return { Directory, Paths: { document: new Directory("file:///app/Documents") } };
});
vi.mock("../../modules/vault-native", () => ({
  excludeFromBackup: (uri: string) => uri !== disk.refuse && disk.marked.push(uri) > 0,
  isExcludedFromBackup: (uri: string) => disk.marked.includes(uri),
}));

import { backupMarks, keepOutOfBackup } from "./backup";

beforeEach(() => {
  disk.made.clear();
  disk.marked.length = 0;
  disk.refuse = "";
});

it("marks the app's whole folder and each of the four on every start, making the ones that are missing", () => {
  disk.made.add("file:///app/Documents/SQLite");
  keepOutOfBackup();
  expect(disk.marked).toEqual(["", "/SQLite", "/documents", "/recordings", "/models"].map((d) => `file:///app/Documents${d}`));
  expect(backupMarks().every((m) => m.excluded)).toBe(true);
});

it("a folder the system would not mark is named, and the others still are", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  disk.refuse = "file:///app/Documents/documents";
  keepOutOfBackup();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("documents was not marked"));
  expect(backupMarks().filter((m) => !m.excluded).map((m) => m.name)).toEqual(["documents"]);
  warn.mockRestore();
});
