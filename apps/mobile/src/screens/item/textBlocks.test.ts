import { describe, expect, it } from "vitest";
import { PAGE_MS, paperLines, type Recording, type TranscriptLine } from "@inborn/core";
import { cleanLines, textBlocks } from "./textBlocks";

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
});

describe("a dictation without its slips", () => {
  it("shows the tidied words, the spoken ones where nothing was tidied yet, and drops what was only a filler", () => {
    const lines = [line(0, 0, "Um, he called.", { clean: "He called." }), line(1, 4000, "Er.", { clean: "" }), line(2, 8000, "He paid.")];
    expect(cleanLines(lines).map((l) => [l.no, l.text])).toEqual([[0, "He called."], [2, "He paid."]]);
  });
});
