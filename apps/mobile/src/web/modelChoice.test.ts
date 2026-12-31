import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUNDLED_MANIFEST, offeredOn } from "@inborn/core";
import { chosenSource, webDeviceProfile, webModelChoices, webRoom, webRoomNote } from "./modelChoice";
import { classifyDevice, type DeviceGate } from "./deviceGate";
import type { WebModelSource } from "./modelDelivery";
import type { ModelStatus } from "./opfs";

/* The real catalog, cut the way scripts/web-manifest.mjs cuts it: a chat model, free, one file, reachable over https. */
const SOURCES: WebModelSource[] = BUNDLED_MANIFEST.models
  .filter((m) => offeredOn(m, "web"))
  .filter((m) => m.role === "chat" && !m.proOnly && !m.parts && m.delivery.some((d) => d.kind === "https"))
  .map((m) => ({ id: m.id, tier: m.tier!, name: m.name, file: m.file, bytes: m.bytes, url: `/models/${m.id}.gguf`, sha256: "0f" }));

const gate = (over: Partial<DeviceGate> = {}): DeviceGate => ({ formFactor: "desktop", maxTier: "sharp", ramGB: 8, cores: 8, iphone: false, webgpu: false, ...over });
const ids = (g: DeviceGate, installed: string[] = []) => webModelChoices({ sources: SOURCES, gate: g, installed, languageCode: "en" }).map((c) => c.source.id);
const recommended = (g: DeviceGate, installed: string[] = []) => webModelChoices({ sources: SOURCES, gate: g, installed, languageCode: "en" }).find((c) => c.recommended)?.source.id;

describe("F311 · the browser door offers a choice, best for this device first", () => {
  it("offers the two free single-file chat models and neither Pro one, so the choice is real and sellable", () => {
    expect(SOURCES.map((s) => s.id)).toEqual(["instant", "fast"]);
    /* Sharp is split across two files and Sharp (Phi) is Pro; the browser tier can neither stitch nor sell. */
    expect(BUNDLED_MANIFEST.models.filter((m) => m.role === "chat").map((m) => m.id)).toContain("sharp-phi");
  });

  it("recommends the biggest tier the browser can actually run, and lists the rest", () => {
    expect(recommended(gate())).toBe("fast");
    expect(ids(gate())).toEqual(["fast", "instant"]);
  });

  it("offers a phone only Instant: §14.3 is a gate, not a preference", () => {
    expect(ids(gate({ formFactor: "phone", maxTier: "instant", ramGB: 4 }))).toEqual(["instant"]);
    expect(recommended(gate({ formFactor: "phone", maxTier: "instant", ramGB: 4 }))).toBe("instant");
  });

  it("reads cores when the browser hides its memory: many cores earn Fast, few get Instant with Fast still on the list", () => {
    const many = gate({ ramGB: null, cores: 10, maxTier: "fast" });
    const few = gate({ ramGB: null, cores: 2, maxTier: "fast" });
    expect(recommended(many)).toBe("fast");
    expect(recommended(few)).toBe("instant");
    expect(ids(few)).toContain("fast");
    expect(webDeviceProfile(many).ramGB).toBe(6);
    expect(webDeviceProfile(few).ramGB).toBe(4);
  });

  it("never recommends a model the §6.3 RAM floor rules out, but still lets the reader take it", () => {
    const small = gate({ ramGB: 4, maxTier: "fast" });
    expect(recommended(small)).toBe("instant");
    expect(ids(small)).toEqual(["instant", "fast"]);
  });

  /* Two models that differ in nothing but their tier, so the only thing that can move the tag is the installed flag. */
  it("means best for this device, not already downloaded", () => {
    const base = BUNDLED_MANIFEST.models.find((m) => m.id === "instant")!;
    const twins = [
      { ...base, id: "small", tier: "instant" as const, bytes: 1 },
      { ...base, id: "big", tier: "fast" as const, bytes: 2 },
    ];
    const sources: WebModelSource[] = twins.map((m) => ({ id: m.id, tier: m.tier, name: m.id, file: `${m.id}.gguf`, bytes: m.bytes, url: `/models/${m.id}.gguf`, sha256: "0f" }));
    const pick = (installed: string[]) => webModelChoices({ sources, gate: gate(), installed, languageCode: "en", catalog: twins }).find((c) => c.recommended)?.source.id;
    expect(pick([])).toBe("big");
    expect(pick(["small"])).toBe("big");
    expect(webModelChoices({ sources, gate: gate(), installed: ["small"], languageCode: "en", catalog: twins }).find((c) => c.source.id === "small")?.installed).toBe(true);
  });

  it("carries the numbers the card prints, from the catalog and the §6.4 table", () => {
    const [top] = webModelChoices({ sources: SOURCES, gate: gate(), languageCode: "en" });
    expect(top!.source.bytes).toBe(BUNDLED_MANIFEST.models.find((m) => m.id === top!.source.id)!.bytes);
    expect(top!.speed).toEqual([4, 15]);
    expect(top!.languages.length).toBeGreaterThan(0);
  });

  it("keeps the reader's pick and falls back to the recommendation when it is gone", () => {
    const choices = webModelChoices({ sources: SOURCES, gate: gate(), languageCode: "en" });
    expect(chosenSource(choices, "instant")?.id).toBe("instant");
    expect(chosenSource(choices, "sharp-phi")?.id).toBe("fast");
    expect(chosenSource(choices, null)?.id).toBe("fast");
    expect(chosenSource([], "instant")).toBeNull();
  });
});

describe("F346 · the site's browser rule is the gate's rule", () => {
  const offers = (userAgent: string, over: Partial<Parameters<typeof classifyDevice>[0]> = {}) =>
    webModelChoices({ sources: SOURCES, gate: classifyDevice({ userAgent, webgpu: false, ...over }), languageCode: "en" }).map((c) => c.source.id);
  const site = readFileSync(join(__dirname, "../../../site/src/i18n/en.json"), "utf8");
  it("says Fast is for capable computers and tablets, because the gate offers it on both and never on a phone", () => {
    expect(site).toContain("(Fast, on capable computers and tablets)");
    expect(site).not.toContain("capable desktops");
    expect(offers("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", { deviceMemoryGB: 8, hardwareConcurrency: 8 })).toContain("fast");
    expect(offers("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", { maxTouchPoints: 5, hardwareConcurrency: 8 })).toContain("fast");
    expect(offers("Mozilla/5.0 (Linux; Android 14; SM-X710) Safari/537.36", { hardwareConcurrency: 8 })).toContain("fast");
    expect(offers("Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36", { deviceMemoryGB: 8, hardwareConcurrency: 8 })).toEqual(["instant"]);
  });
});

describe("F13 · the offer and the vault lead with the model that fits the free space", () => {
  const MB = 1024 ** 2;
  const missing: ModelStatus[] = SOURCES.map(() => ({ kind: "missing" }));
  const quota = (free: number) => ({ quota: 10_000 * MB, usage: 10_000 * MB - free, persisted: null });
  const at = (free: number, statuses = missing) => webRoom(quota(free), SOURCES, statuses);

  it("at 944 MB free Instant is recommended, Fast is still offered, and the note says why", () => {
    const room = at(944 * MB);
    const choices = webModelChoices({ sources: SOURCES, gate: gate(), languageCode: "en", room });
    expect(choices.map((c) => [c.source.id, c.recommended])).toEqual([["instant", true], ["fast", false]]);
    const note = webRoomNote({ sources: SOURCES, gate: gate(), languageCode: "en", room });
    expect(note).toMatchObject({ skipped: { id: "fast" }, picked: { id: "instant" }, freeBytes: 944 * MB });
    /* The same number the door's own no-space line prints for Fast: file plus 256 MB of headroom. */
    expect(note!.neededBytes).toBe(SOURCES.find((s) => s.id === "fast")!.bytes + 256 * MB);
  });

  it("at 105 MB nothing fits: the ranking stays, and there is no note (the no-space door speaks)", () => {
    const room = at(105 * MB);
    expect(webModelChoices({ sources: SOURCES, gate: gate(), languageCode: "en", room }).find((c) => c.recommended)?.source.id).toBe("fast");
    expect(webRoomNote({ sources: SOURCES, gate: gate(), languageCode: "en", room })).toBeNull();
  });

  it("a half-downloaded Fast needs only what is missing, and a stored one needs nothing", () => {
    const fast = SOURCES.findIndex((s) => s.id === "fast");
    const fastBytes = SOURCES[fast]!.bytes;
    const partial = SOURCES.map((_, i): ModelStatus => (i === fast ? { kind: "partial" as const, have: fastBytes - 500 * MB } : { kind: "missing" as const }));
    expect(webModelChoices({ sources: SOURCES, gate: gate(), languageCode: "en", room: at(944 * MB, partial) }).find((c) => c.recommended)?.source.id).toBe("fast");
    const ready = SOURCES.map((_, i): ModelStatus => (i === fast ? { kind: "ready" as const, meta: {} as never } : { kind: "missing" as const }));
    expect(webModelChoices({ sources: SOURCES, gate: gate(), languageCode: "en", room: at(105 * MB, ready) }).find((c) => c.recommended)?.source.id).toBe("fast");
  });

  it("a browser that will not report its quota is never demoted", () => {
    expect(webRoom({ quota: null, usage: null, persisted: null }, SOURCES, missing)).toBeNull();
  });
});
