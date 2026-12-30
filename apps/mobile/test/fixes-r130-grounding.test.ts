import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { claimsFileContent } from "../src/lib/docsGate";

const chat = readFileSync(join(__dirname, "../src/screens/Chat.tsx"), "utf8");

describe("round 130 · files attached and nothing matched: the answer never says what the file states", () => {
  it("the invented answers measured on Instant are caught; denials and general answers are not", () => {
    for (const invented of [
      "The report states that the turbine is designed to generate electricity efficiently.",
      "The report indicates that the turbine's design was optimized to minimize energy loss.",
      "The provided document outlines three primary safety recommendations.",
      "The handbook states that fire drills should be conducted without preparation.",
      "This handbook was authored by Dr. Richard Nixon in 1971.",
      "My documents only mention general safety measures like proper ventilation.",
    ])
      expect(claimsFileContent(invented)).toBe(true);
    for (const honest of [
      "Your documents don't mention this.",
      "Your documents do not mention fire drills in the provided text.",
      "The report does not mention any safety recommendations.",
      "Your documents don't mention this. Fire drills are usually held once a month.",
      "The serial number of the Rakovsky turbine is RK-4417.",
      "Your documents do not mention this. The provided text contains no information regarding a specific turbine.",
      "Your documents don't mention this. I cannot know what the report says about a specific turbine without access to its content.",
    ])
      expect(claimsFileContent(honest)).toBe(false);
  });

  it("the chat replaces such an answer only when no passage stood behind it", () => {
    expect(chat).toContain("if (!ragUsed.length && !citations?.length && !existingMessageId && !familySafeReplaced && docs.documents.length > 0 && claimsFileContent(reply)) {");
    expect(chat).toMatch(/claimsFileContent\(reply\)\) \{\s*reply = t\("documents\.opener\.nothingRelevant"\);/);
  });
});
