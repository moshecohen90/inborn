import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BUNDLED_MANIFEST, hasLicenceText, licenceText } from "@inborn/core";
import notice from "../../../docs/legal/NOTICE.json";
import { defaultPrefs, mergePrefs } from "../src/services/prefsTypes";

/**
 * Round 25 (gaps 1, 3, 16, 19, 20, 21 of `docs/qa/spec-conformance-2026-09-22.md`). Screens need a device, so
 * these hold the parts that do not: the pref, the licence map, and the source of the four screens whose whole
 * finding was "this line of UI is wrong". A screen assertion reads the file, the way `webBundle.test.ts` does.
 */

const SRC = join(__dirname, "../src");
const source = (p: string) => readFileSync(join(SRC, p), "utf8");
const en = JSON.parse(readFileSync(join(__dirname, "../../../packages/i18n/locales/en.json"), "utf8")) as Record<string, string>;

describe("F50 · family-safe mode is on by default and survives an upgrade", () => {
  it("a fresh install starts with it on", () => {
    expect(defaultPrefs(Date.now()).contentSafety).toBe(true);
  });
  it("prefs written before the mode existed come back with it on, not off", () => {
    const old = JSON.stringify({ ...defaultPrefs(1), contentSafety: undefined });
    expect(mergePrefs(JSON.parse(old) as Record<string, unknown>, Date.now()).contentSafety).toBe(true);
  });
  it("a user who turned it off keeps it off across a restart", () => {
    const stored = { ...defaultPrefs(1), contentSafety: false };
    expect(mergePrefs(JSON.parse(JSON.stringify(stored)) as Record<string, unknown>, Date.now()).contentSafety).toBe(false);
  });
  it("Settings → Chat carries the switch, because a filter nobody can turn off fails Guideline 1.2", () => {
    expect(source("screens/Settings/Settings.tsx")).toContain('toggle={prefs.contentSafety}');
  });
  it("the answer surface screens its output", () => {
    expect(source("screens/Chat.tsx")).toContain("screenText(");
  });
  it("the family-safe line reaches the model through the prompt of every answer", () => {
    expect(source("screens/Chat.tsx").match(/turnSystemPrompt\(\{ familySafe, tier: modelTier, /g)).toHaveLength(1);
  });
});

describe("F51 · nothing in the app claims a source the reader cannot open", () => {
  it("the Proof screen no longer links to the private repository", () => {
    const proof = source("screens/Proof/Proof.tsx");
    expect(proof).not.toContain("github.com/moshecohen90/inborn");
    expect(proof).toContain("proof.build.source");
  });
  /* `about.openSource` is the third-party dependency list, which really is open source; the claim we had to drop is about OUR code. */
  it("no shipped string offers Inborn's own source or a hash the user could match", () => {
    const OURS = /our (?:open[- ]source|published) (?:core|source)|verify (?:it )?in the source|source code ↗|against the published hash|match it against/i;
    for (const [k, v] of Object.entries(en)) expect(v, k).not.toMatch(OURS);
  });
  it("the third-party licence screen still exists, because those components are open source", () => {
    expect(en["about.openSource"]).toBe("Open-source licenses");
  });
});

describe("F52 · the Android backup sentence matches allowBackup=\"false\"", () => {
  it("Android gets its own string, and it says nothing is backed up", () => {
    expect(source("screens/Settings/Storage.tsx")).toContain('"storage.backup.android"');
    expect(en["storage.backup.android"]).toMatch(/backs up nothing/i);
  });
  it("the iPhone wording says the same of recordings, papers and chats, which storage/backup.ts keeps out of the backup", () => {
    expect(en["storage.backup"]).toMatch(/backup holds nothing/i);
    for (const kept of [/recordings/, /papers/, /chats/]) expect(en["storage.backup"]).toMatch(kept);
  });
  it("all three platform strings exist and say different things", () => {
    const [android, other, web] = [en["storage.backup.android"]!, en["storage.backup"]!, en["storage.backup.web"]!];
    expect(new Set([android, other, web]).size).toBe(3);
  });
});

describe("F54 · every model we distribute can show its licence on a device with no network", () => {
  const models = BUNDLED_MANIFEST.models;
  const components = notice.components as { id: string; group: string; license: string; attribution?: string; scope?: string }[];
  /* Spelled out: no rule connects "whisper.cpp small" and "Whisper base and small". A model missing here fails the test. */
  const NOTICE_ID: Readonly<Record<string, string>> = {
    instant: "qwen3.5-0.8b",
    fast: "qwen3.5-2b",
    sharp: "qwen3.5-4b",
    "sharp-phi": "phi-4-mini-instruct",
    writer: "ternary-bonsai-2-4b",
    "writer-e4b": "gemma-4-e4b",
    "writer-e2b": "gemma-4-e2b",
    "embed-e5": "multilingual-e5-large-instruct",
    "speech-cohere": "cohere-transcribe",
    "speech-whisper-small": "whisper-base",
    "vision-qwen35": "qwen3.5-mmproj",
    "vision-qwen35-2b": "qwen3.5-mmproj",
    "vision-qwen35-4b": "qwen3.5-mmproj",
  };
  const componentOf = (id: string) => components.find((c) => c.id === NOTICE_ID[id]);
  it("there is something to check", () => {
    expect(models.length).toBeGreaterThan(5);
  });
  it("the licence screen lists no model that the app neither carries nor offers", () => {
    const listed = components.filter((c) => c.group === "model" && /^(shipped|catalogue)/.test(c.scope ?? "")).map((c) => c.id);
    const inTheAppItself = ["silero-vad", "apple-foundation-models"];
    expect(listed.filter((id) => !inTheAppItself.includes(id)).sort()).toEqual([...new Set(models.map((m) => NOTICE_ID[m.id]))].sort());
  });
  it.each(models.map((m) => [m.id, m.license] as const))("%s (%s) is on the licence screen with its text", (id, license) => {
    const component = componentOf(id);
    expect(component, `${id} has no entry in NOTICE.json`).toBeTruthy();
    /* The licence screen lists what ships and what the catalogue offers, never what is only planned. */
    expect(component!.scope, id).toMatch(/^(shipped|catalogue)\b/);
    expect(component!.license, id).toBe(license);
    expect(hasLicenceText(license)).toBe(true);
    expect(licenceText(license, component!.attribution)).toBeTruthy();
  });
  it("the MIT models carry their own copyright holder, not a generic line (F334)", () => {
    for (const id of ["sharp-phi", "embed-e5"]) expect(licenceText("MIT", componentOf(id)!.attribution), id).toContain("Copyright (c) Microsoft Corporation");
  });
  it("whisper's copyright is OpenAI's, not Microsoft's: the map is per model, not per licence", () => {
    expect(componentOf("speech-whisper-small")!.attribution).toContain("OpenAI");
  });
});

describe("F55 · the storage screen advertises nothing that was cut from 1.0", () => {
  const storage = source("screens/Settings/Storage.tsx");
  it("the greyed Export all and Transfer rows are gone", () => {
    expect(storage).not.toContain("storage.exportAll");
    expect(storage).not.toContain("storage.transfer");
  });
  it("their strings left the locales too, rather than sitting there unread", () => {
    expect(en["storage.exportAll"]).toBeUndefined();
    expect(en["storage.transfer"]).toBeUndefined();
    expect(en["storage.pro"]).toBeUndefined();
  });
  it("the delete actions, which do work, are still there", () => {
    expect(storage).toContain("storage.deleteChats");
    expect(storage).toContain("storage.deleteEverything");
  });
});
