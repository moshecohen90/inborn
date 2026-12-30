import { describe, expect, it } from "vitest";
import { cleanLines, PAGE_MS, paperLines, type Recording, type TranscriptLine } from "@inborn/core";
import { textBlocks, unreadPages } from "./textBlocks";

const row = (over: Partial<Recording> = {}) => ({ id: "a", origin: "mic", audio: "a.m4a", ...over }) as Recording;
const line = (no: number, startMs: number, text = `Line ${no}.`, over: Partial<TranscriptLine> = {}): TranscriptLine => ({ no, startMs, endMs: startMs + 4000, text, ...over });
const place = (ms: number) => `@${ms}`;

describe("the text of an item, as it is read", () => {
  it("names the minute of a talk's stretches, and none in a clean dictation", () => {
    const lines = [line(0, 0), line(1, 4000), line(2, 12_000)];
    expect(textBlocks(row(), lines, place).map((b) => [b.place, b.lines.length])).toEqual([["@0", 2], ["@12000", 1]]);
    expect(textBlocks(row({ origin: "dictation" }), lines, place, true).map((b) => [b.place, b.lines.length])).toEqual([[null, 2], [null, 1]]);
  });
  it("keeps a minute of steady dictation in one paragraph", () => {
    const lines = Array.from({ length: 15 }, (_, i) => line(i, i * 4000));
    expect(textBlocks(row(), lines, place).length).toBeGreaterThan(1);
    expect(textBlocks(row({ origin: "dictation" }), lines, place, true)).toHaveLength(1);
  });
  it("names a page of a paper once", () => {
    const lines = paperLines(["First.\n\nSecond.", "Third."]);
    expect(textBlocks(row({ origin: "paper", audio: null }), lines, place).map((b) => b.place)).toEqual(["@0", null, `@${PAGE_MS}`]);
  });
  it("says where a page of a scan could not be read, in its place", () => {
    const lines = paperLines(["First.", "", "Third.", ""]);
    const paper = row({ origin: "paper", audio: null, durationMs: 4 * PAGE_MS });
    expect(unreadPages(paper, lines, () => true)).toEqual([2, 4]);
    expect(unreadPages(paper, lines, (page) => page < 4)).toEqual([2]);
    expect(textBlocks(paper, lines, place, false, [2, 4]).map((b) => [b.place, b.lines.length])).toEqual([["@0", 1], [`@${PAGE_MS}`, 0], [`@${2 * PAGE_MS}`, 1], [`@${3 * PAGE_MS}`, 0]]);
  });
});

describe("a dictation without its slips", () => {
  it("shows the tidied words, the spoken ones where nothing was tidied yet, and drops what was only a filler", () => {
    const lines = [line(0, 0, "Um, he called.", { clean: "He called." }), line(1, 4000, "Er.", { clean: "" }), line(2, 8000, "He paid.")];
    expect(cleanLines(lines, "en").map((l) => [l.no, l.text])).toEqual([[0, "He called."], [2, "He paid."]]);
  });
  it("begins a paragraph where the speaker asked for one, and nowhere else", () => {
    const said = [line(0, 0, "He called."), line(1, 4000, "New paragraph."), line(2, 9000, "He paid."), line(3, 30_000, "By card.")];
    const clean = cleanLines(said.map((l) => ({ ...l, clean: l.no === 1 ? "" : l.text })), "en");
    expect(textBlocks(row({ origin: "dictation" }), clean, place, true).map((b) => b.lines.map((l) => l.no))).toEqual([[0], [2, 3]]);
  });
});
