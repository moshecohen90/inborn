import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("F457 · both screens that show a documents answer drop the copied passage header", () => {
  const src = (rel: string) => readFileSync(join(__dirname, "../src", rel), "utf8");
  it("Ask your documents: held back while streaming, dropped from the final answer that the chips read", () => {
    const ask = src("screens/documents/AskDocuments.tsx");
    expect(ask).toContain("setAnswer(withoutEchoedLabels(withoutEchoedInstructions(reply, instructions, { streaming: true }), { streaming: true, citations: prompt.citations }));");
    expect(ask).toContain("reply = withoutEchoedLabels(withoutEchoedInstructions(reply, instructions));");
    expect(ask.indexOf("reply = withoutEchoedLabels(withoutEchoedInstructions(reply, instructions));")).toBeLessThan(ask.indexOf("library.citationsFor(reply,"));
  });
  it("the chat with attached files: the row, its stored copy and Continue all read the same text", () => {
    const chat = src("screens/Chat.tsx");
    expect(chat).toContain("const bare = sources && !prefix ? withoutEchoedLabels(text, { streaming: live, citations: sources }) : text;");
    expect(chat).toContain("sources = rag.prompt.citations;");
    expect(chat).not.toMatch(/role: "assistant",\n\s+content: reply,/);
  });
});
