import { describe, expect, it } from "vitest";
import { askPlan, readAnswer, type AskSource } from "../src/recordings/ask";
import { sourceLines } from "../src/recordings/notes";
import { paperLines } from "../src/recordings/paper";
import { joinRows, type TextPiece } from "../src/recordings/joinRows";
import pages from "./fixtures/join-rows.json";

const line = (no: number, text: string) => ({ no, startMs: no * 5000, endMs: no * 5000 + 4000, text });

describe("tables on a photographed page", () => {
  const all = pages as { name: string; rows: string[][]; pieces: TextPiece[] }[];
  for (const page of all.filter((p) => p.rows.length)) {
    it(`keeps every row of its own: ${page.name}`, () => {
      const lines = paperLines([joinRows(page.pieces)]).map((l) => l.text);
      for (const row of page.rows) {
        const [name, second] = row.filter(Boolean) as [string, string];
        const mine = lines.find((l) => l.toLowerCase().startsWith(name.toLowerCase()));
        expect(mine, name).toContain(second);
        for (const other of page.rows) if (other !== row) expect(mine).not.toContain(other[0]);
      }
    });
  }
  it("leaves two columns of running text, and a page without a table, as they were read", () => {
    const columns = all.find((p) => p.name.startsWith("two columns"))!.pieces;
    expect(joinRows(columns, "as read")).toBe("as read");
    expect(joinRows([{ text: "Dear Ms Novak,", x: 0.1, y: 0.1, width: 0.2, height: 0.015 }], "as read")).toBe("as read");
  });
});

describe("numbers a photo reader misreads", () => {
  it("knows 4,2OO and l2,600 as the amounts the note names", () => {
    const part = [
      line(1, "Dear tenant, the deposit of $4,2OO is due by March 3O."),
      line(2, "The yearly rent rises to $l2,600 from May."),
      line(3, "Kind regards, the office"),
    ];
    expect(sourceLines("The deposit of $4,200 is due by March 30", 1, part)).toEqual([1]);
    expect(sourceLines("The yearly rent rises to $12,600", 2, part)).toEqual([2]);
  });
});

describe("a question about a long recording", () => {
  const talk = Array.from({ length: 400 }, (_, i) =>
    line(i + 1, `Filler sentence number ${i + 1} says nothing in particular about anything here.`),
  );
  talk[299] = line(300, "Marta sends the drawings to the printer on Friday.");
  const source = (notes?: AskSource["notes"]): AskSource => ({
    recordingId: "r",
    title: "Team",
    when: "today",
    lines: talk,
    notes,
  });
  it("reads the lines its notes stand on when the words do not match", () => {
    const notes = { summary: "A meeting.", items: [{ kind: "task", lines: [300] }] } as AskSource["notes"];
    const refs = askPlan("What do I have to do now?", [source(notes)], "en")!.refs;
    expect(refs.some((l) => l.no === 300)).toBe(true);
  });
  it("drops a line number that was cut off", () => {
    const answer = readAnswer("Marta sends the drawings on Friday [1]. The printer needs them. [1", [
      { ...talk[299]!, recordingId: "r" },
    ]);
    expect(answer.text).not.toMatch(/\[/);
  });
});
