import { describe, expect, it } from "vitest";
import { PAGE_MS, type Recording } from "@inborn/core";
import { liveState, pageMeta, placeIn, rowMeta } from "./meta";

const t = (key: string, o?: Record<string, unknown>) => (o && "defaultValue" in o ? (key === "language.en" ? "English" : "") : o ? `${key}(${Object.values(o).join()})` : key);
const row = (over: Partial<Recording> = {}): Recording => ({ id: "a", title: "Meeting", origin: "mic", createdAt: new Date(2026, 5, 1, 9).getTime(), durationMs: 125_000, audio: "a.m4a", stage: "ready", language: "en", transcribedMs: 125_000, notesMs: null, openTasks: 0, forms: [], ...over }) as Recording;
const idle = { live: null, work: null };

describe("the line under a title", () => {
  it("says what is happening, and otherwise what is still to do", () => {
    expect(rowMeta(t, "en", row({ openTasks: 3 }), idle)).toMatch(/ · 2:05 · home\.meta\.tasks\(3\)$/);
    expect(rowMeta(t, "en", row({ openTasks: 3 }), { live: null, work: { id: "a", step: "notes", share: 0 } })).toMatch(/home\.meta\.notes$/);
    expect(rowMeta(t, "en", row(), idle)).toMatch(/ · 2:05$/);
  });
  it("names the documents that came of a dictation, and the one being written", () => {
    const said = row({ origin: "dictation", forms: ["visit", "referral"] });
    expect(rowMeta(t, "en", said, idle)).toMatch(/ · 2:05 · form\.visit · form\.referral$/);
    expect(liveState(t, said, { live: null, work: { id: "a", step: "form", form: "referral", share: 0.4 } })).toBe("item.status.form(form.referral,40)");
  });
  it("says what the thing is while its title is only the date", () => {
    const dated = row({ titleSource: "date", origin: "import" });
    expect(rowMeta(t, "en", dated, idle)).toBe("kind.import · 2:05");
    expect(pageMeta(t, "en", dated)).toBe("kind.import · 2:05 · English");
    expect(rowMeta(t, "en", row({ titleSource: "date", origin: "sample" }), idle)).toMatch(/^home\.example · /);
    expect(pageMeta(t, "en", row({ titleSource: "written" }))).toMatch(/^Jun 1, 2026/);
  });
  it("a running recording has no length yet", () => {
    expect(rowMeta(t, "en", row({ stage: "recording" }), { live: { id: "a", paused: false, silenced: false }, work: null })).toMatch(/ · recorder\.recording$/);
    expect(liveState(t, row(), { live: { id: "b", paused: false, silenced: false }, work: null })).toBeNull();
  });
  it("a paper is measured in pages, a line in it by its page", () => {
    const paper = row({ origin: "paper", audio: null, durationMs: 3 * PAGE_MS });
    expect(rowMeta(t, "en", paper, idle)).toContain("documents.pages(3)");
    expect(placeIn(t, paper, 2 * PAGE_MS)).toBe("item.page(3)");
    expect(placeIn(t, row(), 65_000)).toBe("1:05");
  });
  it("leaves out a language we have no name for", () => {
    expect(pageMeta(t, "en", row())).toBe("Jun 1, 2026 · 2:05 · English");
    expect(pageMeta(t, "en", row({ language: "cy" }))).toBe("Jun 1, 2026 · 2:05");
  });
});
