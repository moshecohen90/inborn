import { beforeEach, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Map<string, string>());
const sent = vi.hoisted(() => [] as { uri: string; body: string | undefined }[]);

vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-file-system", () => {
  const join = (parts: (string | { uri: string })[]) => parts.map((p) => (typeof p === "string" ? p : p.uri)).join("/");
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts);
    }
    create() {}
    get exists() {
      return [...disk.keys()].some((k) => k.startsWith(`${this.uri}/`));
    }
    delete() {
      for (const k of [...disk.keys()]) if (k.startsWith(`${this.uri}/`)) disk.delete(k);
    }
  }
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts);
    }
    get name() {
      return this.uri.split("/").pop() ?? "";
    }
    get extension() {
      return /\.[^./]+$/.exec(this.uri)?.[0] ?? "";
    }
    get parentDirectory() {
      return new Directory(this.uri.slice(0, this.uri.lastIndexOf("/")));
    }
    write(body: string) {
      disk.set(this.uri, body);
    }
    async copy(to: File) {
      disk.set(to.uri, disk.get(this.uri) ?? "");
    }
  }
  return { Directory, File, Paths: { cache: { uri: "cache" } } };
});
vi.mock("expo-sharing", () => ({
  isAvailableAsync: async () => true,
  shareAsync: async (uri: string) => void sent.push({ uri, body: disk.get(uri) }),
}));
vi.mock("../../modules/share-target", () => ({ hasShareTarget: true, saveToPhone: async (uri: string) => disk.has(uri) }));

const { clearOutgoing, saveFile, shareAudio, shareFile } = await import("./share");

const letter = (body: string) => ({ filename: "Meeting.txt", mimeType: "text/plain", body });

beforeEach(() => {
  disk.clear();
  sent.length = 0;
});

it("two clients' files with one title never share a path, so the app still reading the first keeps the first", async () => {
  await shareFile(letter("client A"), "Share");
  await shareFile(letter("client B"), "Share");
  expect(sent.map((s) => s.uri.split("/").pop())).toEqual(["Meeting.txt", "Meeting.txt"]);
  expect(sent[0]!.uri).not.toBe(sent[1]!.uri);
  expect(sent.map((s) => disk.get(s.uri))).toEqual(["client A", "client B"]);
});

it("the same holds for two recordings", async () => {
  disk.set("rec/1.wav", "voice A");
  disk.set("rec/2.wav", "voice B");
  await shareAudio("rec/1.wav", "Meeting", "Share");
  await shareAudio("rec/2.wav", "Meeting", "Share");
  expect(sent.map((s) => disk.get(s.uri))).toEqual(["voice A", "voice B"]);
});

it("keeping a file on the phone cleans up its own copy and leaves the one another app is reading", async () => {
  await shareFile(letter("client A"), "Share");
  expect(await saveFile(letter("client B"))).toBe(true);
  expect([...disk.values()]).toEqual(["client A"]);
  clearOutgoing();
  expect(disk.size).toBe(0);
});

it("the copies of one item go with it and the others stay", async () => {
  await shareFile(letter("client A"), "Share", "item-a");
  disk.set("rec/a.m4a", "voice A");
  await shareAudio("rec/a.m4a", "Meeting", "Share", "item-a");
  await shareFile(letter("client B"), "Share", "item-b");
  clearOutgoing("item-a");
  expect([...disk.values()]).toEqual(["voice A", "client B"]);
});
