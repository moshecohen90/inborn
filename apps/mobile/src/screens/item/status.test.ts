import { describe, expect, it } from "vitest";
import type { LicenceTier, Recording } from "@inborn/core";
import type { RecordingsState, Written } from "../../recordings/service";
import type { WriterView } from "../../recordings/useWriter";
import { lockedMinutes, statusOf } from "./status";

const MIN = 60_000;
const row = (over: Partial<Recording> = {}): Recording => ({ id: "a", title: "Meeting", titleSource: "auto", origin: "mic", createdAt: 1, durationMs: 40 * MIN, audio: "a.m4a", sizeBytes: 1, stage: "ready", language: "en", transcribedMs: 30 * MIN, peaks: [], notesMs: null, openTasks: 0, formDue: null, forms: [], ...over }) as Recording;
const written = (lines = 1, notes = false): Written => ({ lines: Array.from({ length: lines }, (_, no) => ({ no, startMs: 0, endMs: 1, text: "x" })), notes: notes ? {} : null, draft: null, forms: [], papers: [] }) as unknown as Written;
type Work = Pick<RecordingsState, "work" | "held" | "asked" | "stopped" | "again">;
const state = (over: Partial<Work> = {}): Work => ({ work: null, held: new Set(), asked: new Set(), stopped: new Set(), again: null, ...over });
const READY: WriterView = { kind: "ready", slow: false };
const OFFER: WriterView = { kind: "offer", id: "writer", bytes: 1 };
const of = (r: Recording, w: Written | null, s = state(), tier: LicenceTier = "free", writer: WriterView = READY) => statusOf(r, w, s, tier, writer)?.kind ?? null;

describe("what an item says about itself", () => {
  it("says nothing while it is still recording, or before its text was read", () => {
    expect(of(row({ stage: "recording" }), null)).toBeNull();
    expect(of(row(), null)).toBeNull();
  });
  it("offers another try for a recording whose file could not be read after a crash", () => {
    expect(of(row({ stage: "recording" }), null, state({ held: new Set(["a"]) }))).toBe("held");
  });
  it("says that it is being read again, until that failed", () => {
    expect(of(row({ notesMs: 30 * MIN }), written(1, true), state({ again: { id: "a", failed: false } }))).toBe("rereading");
    expect(of(row({ notesMs: 30 * MIN }), written(1, true), state({ again: { id: "a", failed: true } }))).toBeNull();
    expect(of(row({ notesMs: 30 * MIN }), written(1, true), state({ again: { id: "b", failed: false } }))).toBeNull();
  });
  it("shows the work that runs on it, never a full hundred", () => {
    expect(statusOf(row(), written(), state({ work: { id: "a", step: "transcript", share: 1 } }), "free", READY)).toEqual({ kind: "transcribing", percent: 99 });
    expect(statusOf(row(), written(), state({ work: { id: "a", step: "notes", share: 0.5, slow: true } }), "free", READY)).toEqual({ kind: "writing", percent: 50, slow: true });
  });
  it("waits its turn, and says so when it was stopped", () => {
    expect(of(row({ transcribedMs: 5 * MIN }), written())).toBe("waiting");
    expect(of(row({ transcribedMs: 5 * MIN }), written(), state({ held: new Set(["a"]) }))).toBe("held");
    expect(of(row({ transcribedMs: 5 * MIN }), written(), state({ stopped: new Set(["a"]) }))).toBe("stopped");
    expect(of(row({ origin: "dictation" }), written(), state({ stopped: new Set(["a"]) }))).toBeNull();
    expect(of(row({ notesMs: 30 * MIN }), written(1, true), state({ stopped: new Set(["a"]) }))).toBeNull();
  });
  it("Free is done with a long recording at its first 30 minutes; Premium goes on", () => {
    expect(of(row(), written())).toBe("next");
    expect(of(row(), written(), state(), "pro")).toBe("waiting");
  });
  it("leaves a thick paper alone until its notes are asked for", () => {
    const thick = row({ origin: "paper", audio: null, durationMs: 21 * 5000, transcribedMs: 21 * 5000 });
    expect(statusOf(thick, written(), state(), "free", READY)).toEqual({ kind: "thick", pages: 21 });
    expect(of(thick, written(), state({ asked: new Set(["a"]) }))).toBe("next");
    expect(of({ ...thick, durationMs: 20 * 5000, transcribedMs: 20 * 5000 }, written())).toBe("next");
  });
  it("owes nothing for a file from outside until somebody says what it is", () => {
    expect(of(row({ origin: "import", durationMs: 30 * MIN }), written())).toBeNull();
    expect(of(row({ origin: "import", transcribedMs: 5 * MIN }), written())).toBe("waiting");
  });
  it("on a slow phone the notes wait until they are asked for", () => {
    const slow: WriterView = { kind: "ready", slow: true };
    expect(of(row(), written(), state(), "free", slow)).toBe("slow");
    expect(of(row(), written(), state({ asked: new Set(["a"]) }), "free", slow)).toBe("next");
    expect(of(row({ origin: "dictation" }), written(), state(), "free", slow)).toBeNull();
    expect(of(row({ notesMs: 30 * MIN }), written(1, true), state(), "free", slow)).toBeNull();
  });
  it("offers the writer only while the notes are missing", () => {
    expect(of(row(), written(), state(), "free", OFFER)).toBe("writer");
    expect(of(row({ notesMs: 30 * MIN }), written(1, true), state(), "free", OFFER)).toBeNull();
  });
  it("a phone that cannot write says so once, and keeps notes it already has", () => {
    expect(of(row(), written(), state(), "free", { kind: "none" })).toBe("writer");
    expect(of(row({ notesMs: 10 * MIN }), written(1, true), state(), "free", { kind: "none" })).toBeNull();
  });
  it("a dictation is readable at once: only a form is worth waiting for", () => {
    const said = row({ origin: "dictation" });
    expect(of(said, written())).toBeNull();
    expect(of(said, written(), state(), "free", OFFER)).toBeNull();
    const asked = row({ origin: "dictation", formDue: "visit" });
    expect(statusOf(asked, written(), state(), "free", READY)).toEqual({ kind: "formNext", form: "visit" });
    expect(of(asked, written(), state({ held: new Set(["a"]) }))).toBe("held");
    expect(statusOf(asked, written(), state(), "free", OFFER)).toEqual({ kind: "writer", view: OFFER, form: "visit" });
    expect(statusOf(asked, written(), state({ work: { id: "a", step: "form", form: "visit", share: 0.5 } }), "free", READY)).toEqual({ kind: "form", form: "visit", percent: 50, slow: false });
  });
  it("a conversation gets its notes first, then the form asked for", () => {
    expect(of(row({ formDue: "client" }), written())).toBe("next");
    expect(of(row({ formDue: "client", notesMs: 30 * MIN }), written(1, true))).toBe("formNext");
  });
  it("a recording without a word says so", () => {
    expect(of(row(), written(0))).toBe("silent");
  });
});

describe("the minutes Premium would write", () => {
  it("are those past the first 30, and none for Premium or a paper", () => {
    expect(lockedMinutes(row(), "free")).toBe(10);
    expect(lockedMinutes(row(), "pro")).toBe(0);
    expect(lockedMinutes(row({ origin: "paper", audio: null }), "free")).toBe(0);
    expect(lockedMinutes(row({ durationMs: 32 * MIN }), "free")).toBe(0);
  });
});
