import { describe, expect, it } from "vitest";
import { SENTENCE_HOLD, firstSentence } from "../src/chat/answerCheck";

describe("the first sentence of an answer that is still being written", () => {
  it("is released once it is complete", () => {
    expect(firstSentence("Three dogs on gravel. A cup")).toBe("Three dogs on gravel. ");
    expect(firstSentence("Three dogs on gravel")).toBeNull();
  });
  it("is whatever there is when the answer has ended", () => {
    expect(firstSentence("Three dogs on gravel", true)).toBe("Three dogs on gravel");
  });
  it("never waits longer than the hold", () => {
    expect(firstSentence("x".repeat(SENTENCE_HOLD))).toHaveLength(SENTENCE_HOLD);
  });
  it("a decimal point does not end it", () => {
    expect(firstSentence("Tax paid .14 and change .01")).toBeNull();
  });
});
