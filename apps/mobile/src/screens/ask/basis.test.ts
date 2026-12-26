import { expect, it } from "vitest";
import type { AskedLine, AskSource } from "@inborn/core";
import { stands } from "./basis";

const line = (recordingId: string, no: number, text: string) => ({ recordingId, no, text, startMs: 0, endMs: 1 }) as unknown as AskedLine;
const source = (recordingId: string, lines: AskedLine[]): AskSource => ({ recordingId, title: "", when: "", lines });

const basis = [line("a", 1, "The rent is 4,200."), line("b", 7, "He will not sign.")];

it("an answer stands while its lines are what they were", () => {
  expect(stands(basis, [source("a", [basis[0]!, line("a", 2, "More was added.")]), source("b", [basis[1]!])])).toBe(true);
});

it("it falls with an item that was deleted or left the folder", () => {
  expect(stands(basis, [source("a", [basis[0]!])])).toBe(false);
});

it("it falls with a corrected number and with a line that was struck out", () => {
  expect(stands(basis, [source("a", [line("a", 1, "The rent is 4,700.")]), source("b", [basis[1]!])])).toBe(false);
  expect(stands(basis, [source("a", [basis[0]!]), source("b", [])])).toBe(false);
});
