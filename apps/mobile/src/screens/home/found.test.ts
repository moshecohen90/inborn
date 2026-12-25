import { expect, it } from "vitest";
import { found } from "./found";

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
