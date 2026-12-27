import { beforeEach, describe, expect, it, vi } from "vitest";
import { BUNDLED_MANIFEST, type InstallState } from "@inborn/core";

const have = vi.hoisted(() => ({ writer: null as unknown }));
vi.mock("../vault/hooks", () => ({ useVault: () => ({}) }));
vi.mock("./writer", () => ({ WRITES_NOTES: new Set(["writer"]), phoneWriter: { model: () => have.writer, slow: () => false } }));

import { fileView } from "./fileView";
import { writerView } from "./useWriter";

const file = { id: "writer", bytes: 1000 };
const at = (s: InstallState) => ({ state: () => s });
const delivering = (over: object) => at({ kind: "delivering", via: "play", bytes: 250, total: 1000, paused: false, waitingForWifi: false, needsConfirmation: false, ...over } as InstallState);

describe("a file a screen offers", () => {
  it("is offered, arrives, is checked", () => {
    expect(fileView(at({ kind: "not-installed" }), file)).toEqual({ kind: "offer", ...file });
    expect(fileView(delivering({}), file)).toMatchObject({ kind: "arriving", done: 250, total: 1000, percent: 25, wait: null, paused: false });
    expect(fileView(at({ kind: "verifying" } as InstallState), file)).toEqual({ kind: "checking", id: "writer" });
  });
  it("names what it waits for", () => {
    expect(fileView(delivering({ needsConfirmation: true, waitingForWifi: true }), file)).toMatchObject({ wait: "ok" });
    expect(fileView(delivering({ waitingForWifi: true }), file)).toMatchObject({ wait: "wifi" });
    expect(fileView(delivering({ waitingForNetwork: true }), file)).toMatchObject({ wait: "network" });
  });
  it("Play not yet knowing the size does not show a wrong percentage", () => {
    expect(fileView(delivering({ bytes: 0, total: 0 }), file)).toMatchObject({ total: 1000, percent: 0 });
  });
  it("every way to fail keeps a way to try again", () => {
    for (const s of [{ kind: "needs-space", requiredBytes: 1, freeBytes: 0 }, { kind: "corrupt", reason: "x" }, { kind: "quarantined" }, { kind: "failed", via: "play", error: "offline", retryable: true }]) {
      expect(fileView(at(s as InstallState), file), s.kind).toMatchObject({ kind: "failed", bytes: 1000 });
    }
  });
});

describe("the model that writes the notes", () => {
  const model = BUNDLED_MANIFEST.models.find((m) => m.id === "writer")!;
  const phone = (ramGB: number) => ({ offered: () => [model], device: { ramGB }, ...at({ kind: "not-installed" }) }) as unknown as Parameters<typeof writerView>[0];
  beforeEach(() => (have.writer = null));
  it("is ready, offered, or honestly not for this phone", () => {
    expect(writerView(phone(8))).toEqual({ kind: "offer", id: "writer", bytes: model.bytes });
    expect(writerView(phone(3))).toEqual({ kind: "none" });
    have.writer = {};
    expect(writerView(phone(3))).toEqual({ kind: "ready", slow: false });
  });
});
