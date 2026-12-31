import { describe, expect, it } from "vitest";
import { compare, type Recording, type RecordingPaper, type TranscriptLine } from "@inborn/core";
import { changesText, hasPhoto, inOrder, named, numbersOf, othersOf, pieces } from "./compared";

const paper = (id: string, createdAt: number, more: Partial<Recording> = {}) => ({ id, title: id, origin: "paper", folder: null, createdAt, ...more }) as Recording;
const lines = (...texts: string[]) => texts.map((text, no) => ({ no, startMs: 0, endMs: 1, text }) as TranscriptLine);

describe("what a paper can be compared with", () => {
  it("offers the papers of the same client first, the newest first, and never the paper itself or a recording", () => {
    const row = paper("lease", 5, { folder: "Miller" });
    const all = [paper("old", 1), row, paper("new", 9), paper("draft", 2, { folder: "Miller" }), paper("signed", 4, { folder: "Miller" }), paper("call", 8, { origin: "mic" as Recording["origin"] })];
    expect(othersOf(row, all).map((r) => r.id)).toEqual(["signed", "draft", "new", "old"]);
  });

  it("never offers the example that came with the app", () => {
    expect(othersOf(paper("lease", 5), [paper("example", 1, { origin: "sample" }), paper("draft", 2)]).map((r) => r.id)).toEqual(["draft"]);
  });

  it("does not call papers without a folder neighbours", () => {
    expect(othersOf(paper("lease", 5), [paper("filed", 9, { folder: "Miller" }), paper("loose", 1)]).map((r) => r.id)).toEqual(["filed", "loose"]);
  });

  it("finds one by its name or its client, however it is typed", () => {
    const all = [paper("Mietvertrag Müller", 1), paper("賃貸借契約書", 2), paper("Lease", 3, { folder: "Herr Müller" })];
    expect(named(all, " MÜLLER ").map((r) => r.createdAt)).toEqual([1, 3]);
    expect(named(all, "契約").map((r) => r.createdAt)).toEqual([2]);
    expect(named(all, "nothing")).toEqual([]);
  });

  it("takes the one that came first for the older version, whichever was opened", () => {
    const [first, second] = [paper("first", 1), paper("second", 2)];
    expect([inOrder(first, second), inOrder(second, first)]).toEqual([{ a: "first", b: "second" }, { a: "first", b: "second" }]);
  });

  it("knows a paper that was photographed", () => {
    const of = (...kinds: string[]) => hasPhoto(kinds.map((kind) => ({ kind }) as RecordingPaper));
    expect([of("pdf"), of("pdf", "photo"), of()]).toEqual([false, true, false]);
  });
});

describe("a changed sentence", () => {
  it("is cut at its changed words and loses none of its text", () => {
    const side = { text: "The rent is 900 euros a month.", page: 1, line: 0, marks: [[12, 15], [22, 29]] as [number, number][] };
    expect(pieces(side).filter((p) => p.marked).map((p) => p.text)).toEqual(["900", "a month"]);
    expect(pieces(side).map((p) => p.text).join("")).toBe(side.text);
  });

  it("is one piece when nothing in it is marked", () => {
    expect(pieces({ text: "New clause.", page: 1, line: 0, marks: [] })).toEqual([{ text: "New clause.", marked: false }]);
  });
});

describe("the list as plain text", () => {
  const words = {
    title: "What changed",
    before: "Before",
    after: "After",
    count: "2 changes",
    notes: ["Check the contract itself."],
    numbers: null,
    kind: { changed: "Changed", added: "Added", removed: "Removed", moved: "Moved" },
    page: (n: number) => `p. ${n}`,
  };
  it("says what each sentence was and is, and what the list cannot tell", () => {
    const list = compare(lines("The tenant pays 900 euros on the first day of each month.", "The flat is let without furniture to one household only."), lines("The tenant pays 950 euros on the first day of each month.", "The flat is let without furniture to one household only.", "Dogs need the written consent of the landlord."));
    expect(changesText({ before: "Lease 1", after: "Lease 2" }, list, words)).toBe(
      ["What changed", "Before: Lease 1\nAfter: Lease 2", "2 changes", "1. Changed\nBefore, p. 1: The tenant pays 900 euros on the first day of each month.\nAfter, p. 1: The tenant pays 950 euros on the first day of each month.", "2. Added\nAfter, p. 1: Dogs need the written consent of the landlord.", "Check the contract itself.\n"].join("\n\n"),
    );
  });

  it("names clauses that only have a new number", () => {
    expect(numbersOf({ rows: [], alike: true, renumbered: [{ before: "7", after: "8" }, { before: "8", after: "9" }] })).toBe("7 → 8, 8 → 9");
  });
});
