import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { askSheetRoute } from "../lib/docsGate";

const src = (p: string) => readFileSync(join(__dirname, p), "utf8");

/** F365/F366 wiring: the screens run the core rules on the real turn, not only in core's tests. */
describe("F365 · the library judges hits with the word search's own doors", () => {
  it("the prompt and the logcat line both use them", () => {
    const library = src("./library.ts");
    expect(library).toMatch(/const doors = relevanceDoors\(LEXICAL_INDEX_ID\);/);
    expect(library).toMatch(/embedderId: LEXICAL_INDEX_ID,/);
  });
});

describe("F366 · SOURCES only under an answer that took something from a passage", () => {
  it("the chat keeps only grounded chips", () => {
    const chat = src("../screens/Chat.tsx");
    expect(chat).toContain("groundedCitations(shown(), lastUser, ragUsed, citations, { overview })");
    expect(chat).toContain("citations = kept.length ? kept : undefined;");
  });

  it("Ask documents shows chips only for grounded passages", () => {
    expect(src("../screens/documents/AskDocuments.tsx")).toContain("library.citationsFor(reply, groundedCitations(reply, text, prompt.used, prompt.citations, { overview: !!overview }))");
    expect(src("../screens/documents/AskDocuments.tsx")).toContain("reply = withoutStrayMarkers(reply, shown.cited ? shown.shown : []);");
  });
});

describe("an answer that is only its source mark is asked for again in words", () => {
  it.each(["../screens/Chat.tsx", "../screens/documents/AskDocuments.tsx", "../screens/ask/useAsk.ts"])("%s", (p) => {
    expect(src(p)).toMatch(/inWords\(run\([\w., ]+\), \(\) => run\(askedInWords\([\w.]+\)[\w, ]*\), \(\) => [\w.]+\.aborted \|\| wasStoppedByGuard\(\)\)/);
  });
});

/* Round 134K: the sheet answers only from passages. */
describe("F416 · Documents → Ask with no passage shows the opener, not a general answer", () => {
  const ask = src("../screens/documents/AskDocuments.tsx");
  it("a no-answer prompt and an empty passage list both skip the model", () => {
    expect(askSheetRoute({ noAnswer: true, usedPassages: 0 })).toBe("not-found");
    expect(askSheetRoute({ noAnswer: false, usedPassages: 0 })).toBe("not-found");
    expect(askSheetRoute({ noAnswer: false, usedPassages: 1 })).toBe("answer");
  });

  it("the not-found branch returns before the model", () => {
    expect(ask).toContain('const route = scope ? "answer" : askSheetRoute({ noAnswer: prompt.noAnswer, usedPassages: prompt.used.length });');
    expect(ask).toMatch(/if \(route === "not-found"\) \{[\s\S]{0,900}return;\n {6}\}[\s\S]{0,300}engine\.generate\(/);
  });
});
