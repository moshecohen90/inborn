import { expect, it } from "vitest";
import type { RecordingHit } from "@inborn/core";
import { byRecording, found } from "./found";

const line = { text: "um the patient takes metoprolol fifty twice a day", clean: "The patient takes metoprolol 50 mg twice a day." };

it("a word of the clean text shows the clean sentence, not the one it was made from", () => {
  expect(found(line, "50 mg", true)).toEqual({ text: line.clean, spoken: false });
  expect(found(line, "Metoprolol  PATIENT", true)).toEqual({ text: line.clean, spoken: false });
});

it("a word only the voice said shows what was said and leads there", () => {
  expect(found(line, "fifty", true)).toEqual({ text: line.text, spoken: true });
  expect(found({ ...line, clean: "" }, "metoprolol", true)).toEqual({ text: line.text, spoken: true });
  expect(found({ text: line.text }, "metoprolol", true)).toEqual({ text: line.text, spoken: true });
});

it("a conversation has one text", () => {
  expect(found({ text: "We meet on Thursday." }, "thursday", false)).toEqual({ text: "We meet on Thursday.", spoken: true });
});

it("lists a recording's lines right under its name, title matches first", () => {
  const hit = (recordingId: string, no?: number) => ({ recordingId, line: no === undefined ? null : { no } }) as RecordingHit;
  expect(byRecording([hit("b"), hit("a"), hit("c", 4), hit("b", 1), hit("b", 2), hit("a", 9)])).toEqual([hit("b"), hit("b", 1), hit("b", 2), hit("a"), hit("a", 9), hit("c", 4)]);
});
