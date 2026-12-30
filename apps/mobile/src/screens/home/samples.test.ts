import { describe, expect, it } from "vitest";
import type { Recording } from "@inborn/core";
import type { Example, Sample } from "../../recordings/service";
import { byProfession, leadFirst, openingOf } from "./samples";

const row = (id: string, origin: Recording["origin"], ...forms: Recording["forms"]) => ({ id, origin, forms }) as Recording;
const own = row("own", "dictation", "visit");
const visit = row("visit", "sample", "visit");
const attendance = row("attendance", "sample", "attendance");
const ids = (rows: readonly Recording[]) => rows.map((r) => r.id);

describe("the example of the reader's profession", () => {
  it("comes before the other one, and moves nothing of their own", () => {
    expect(ids(leadFirst([own, visit, attendance], "law"))).toEqual(["own", "attendance", "visit"]);
    expect(ids(leadFirst([visit, own, attendance], "law"))).toEqual(["attendance", "own", "visit"]);
    expect(ids(leadFirst([own, visit, attendance], "medicine"))).toEqual(["own", "visit", "attendance"]);
  });
  it("is nobody's while nothing was chosen", () => {
    expect(ids(leadFirst([visit, own, attendance], null))).toEqual(["visit", "own", "attendance"]);
  });
  it("is offered only when both professions have one", () => {
    const sample = (r: Recording) => ({ row: r }) as Sample;
    expect(byProfession([sample(visit), sample(attendance)])).toMatchObject({ law: { row: attendance }, medicine: { row: visit } });
    expect(byProfession([sample(visit)])).toBeNull();
    expect(byProfession([])).toBeNull();
  });
});

describe("the sentence of the opening", () => {
  const line = (no: number, text: string) => ({ no, startMs: no * 1000, endMs: no * 1000 + 900, text });
  const example = {
    language: "en",
    lines: [line(1, "Not this one."), line(2, "Call at 10 no, 11"), line(3, "on Friday."), line(4, "Nor this.")],
    items: [{ section: "actions", lines: [2] }],
    opening: { lines: [2, 3], dropped: "10 no, " },
  } as unknown as Example;

  it("is split at the words that are dropped, and plays from its own start to its own end", () => {
    expect(openingOf(example)).toMatchObject({ before: "Call at ", dropped: "10 no, ", after: "11 on Friday.", section: "actions", startMs: 2000, endMs: 3900 });
  });
  it("joins the lines of a language without spaces without one", () => {
    expect(openingOf({ ...example, language: "ja" }).after).toBe("11on Friday.");
  });
});
