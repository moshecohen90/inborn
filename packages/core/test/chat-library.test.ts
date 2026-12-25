import { describe, expect, it } from "vitest";
import {
  InMemoryChatRepository,
  answerInLanguageInstruction,
  crisisResources,
  detectCrisis,
  directionOf,
  exportChat,
  languageHint,
  safeFilename,
  scriptOf,
  type Chat,
  type ChatMessage,
} from "../src/index";

const repo = () => {
  let t = 1;
  let n = 0;
  return new InMemoryChatRepository({ now: () => t++, newId: () => `id${++n}` });
};

describe("the in-memory repository", () => {
  it("bulk deletes and deletes messages from a point (edit-and-resend), dropping a summary that no longer applies", async () => {
    const r = repo();
    const a = await r.createChat({ modelId: "instant", title: "a" });
    const b = await r.createChat({ modelId: "instant", title: "b" });
    const m1 = await r.appendMessage({ chatId: a.id, role: "user", content: "one" });
    const m2 = await r.appendMessage({ chatId: a.id, role: "assistant", content: "two" });
    const m3 = await r.appendMessage({ chatId: a.id, role: "user", content: "three" });
    await r.updateChat(a.id, { summary: "s", summaryUpTo: m2.id });
    expect(await r.deleteMessagesFrom(a.id, m3.id)).toBe(1);
    expect((await r.getChat(a.id))?.summary).toBe("s");
    expect(await r.deleteMessagesFrom(a.id, m2.id)).toBe(1);
    expect((await r.listMessages(a.id)).map((m) => m.id)).toEqual([m1.id]);
    expect((await r.getChat(a.id))?.summary).toBeUndefined();
    expect(await r.deleteMessagesFrom(a.id, "nope")).toBe(0);
    await r.deleteChats([a.id, b.id]);
    expect(await r.listChats()).toEqual([]);
  });
});

describe("reports", () => {
  it("stores reports locally, newest first, and deletes them", async () => {
    const r = repo();
    const a = await r.saveReport({ reason: "wrong", note: "bad math", messageText: "2+2=5", modelId: "instant" });
    const b = await r.saveReport({ reason: "other", note: "" });
    expect((await r.listReports()).map((x) => x.id)).toEqual([b.id, a.id]);
    await r.deleteReport(a.id);
    expect(await r.listReports()).toHaveLength(1);
  });
});

describe("exportChat", () => {
  const chat: Chat = { id: "c1", title: "Trip to Rome / plan?", createdAt: Date.UTC(2026, 8, 5, 10, 30), updatedAt: 1, modelId: "instant" };
  const messages: ChatMessage[] = [
    { id: "m1", chatId: "c1", role: "user", content: "Best month?", createdAt: chat.createdAt },
    { id: "m2", chatId: "c1", role: "assistant", content: "**May**.\n\n- mild\n- cheaper", createdAt: chat.createdAt + 1000, modelId: "instant", reasoning: "think", stopped: true, usage: { promptTokens: 10, completionTokens: 5, ttftMs: 100, tokPerSec: 20 } },
  ];

  it("writes Markdown with headings per turn and optional reasoning", () => {
    const md = exportChat(chat, messages, "markdown", { modelNames: { instant: "Fast" } });
    expect(md.filename).toBe("Trip-to-Rome-plan.md");
    expect(md.mimeType).toBe("text/markdown");
    expect(md.body).toContain("# Trip to Rome / plan?");
    expect(md.body).toContain("## You\n\nBest month?");
    expect(md.body).toContain("## Fast\n\n**May**.");
    expect(md.body).toContain("_Stopped_");
    expect(md.body).not.toContain("think");
    expect(md.body.startsWith("---\nai_generated: true\ngenerator: Inborn\nmodel: Fast\ngenerated_at: ")).toBe(true);
    expect(md.body).toContain("Generated with Inborn (on-device AI). Verify before use.");
    expect(exportChat(chat, messages, "markdown", { reasoning: true }).body).toContain("<details><summary>Reasoning</summary>");
  });

  it("writes plain text and JSON", () => {
    const txt = exportChat(chat, messages, "text");
    expect(txt.filename).toBe("Trip-to-Rome-plan.txt");
    expect(txt.body.split("\n")[0]).toBe("Trip to Rome / plan?");
    expect(txt.body).toContain("INSTANT · ");
    expect(txt.body).toContain("Generated with Inborn (on-device AI). Verify before use.");
    const json = exportChat(chat, messages, "json", { now: 0 });
    const parsed = JSON.parse(json.body) as { aiGenerated: boolean; generator: string; chat: { title: string }; messages: { role: string; usage?: unknown; reasoning?: string }[] };
    expect(parsed.aiGenerated).toBe(true);
    expect(parsed.generator).toBe("Inborn (on-device AI)");
    expect(parsed.chat.title).toBe(chat.title);
    expect(parsed.messages).toHaveLength(2);
    expect(parsed.messages[1]!.usage).toBeDefined();
    expect(parsed.messages[1]!.reasoning).toBeUndefined();
  });

  it("makes safe file names for any script", () => {
    expect(safeFilename("תכנון טיול לרומא!")).toBe("תכנון-טיול-לרומא");
    expect(safeFilename("///")).toBe("chat");
    expect(safeFilename("x".repeat(100))).toHaveLength(48);
  });
});

describe("language", () => {
  it("detects direction and script and builds a hint for non-Latin scripts", () => {
    expect(directionOf("שלום world")).toBe("rtl");
    expect(directionOf("123 hello שלום")).toBe("ltr");
    expect(directionOf("!!!")).toBe("ltr");
    expect(scriptOf("מה השעה עכשיו?")).toBe("hebrew");
    expect(scriptOf("ما هو الوقت")).toBe("arabic");
    expect(scriptOf("What time is it")).toBe("latin");
    expect(scriptOf("こんにちは")).toBe("japanese");
    expect(languageHint("מה השעה")).toBe("The user writes in Hebrew. Answer in Hebrew.");
    expect(languageHint("hello")).toBe("");
    expect(answerInLanguageInstruction("Hebrew")).toBe("Answer in Hebrew.");
  });
});

describe("safety", () => {
  it("flags crisis phrases in several languages and maps regions to hotlines", () => {
    expect(detectCrisis("I want to die")).toBe(true);
    expect(detectCrisis("אני רוצה למות")).toBe(true);
    expect(detectCrisis("how do I bake bread")).toBe(false);
    expect(crisisResources("IL")[0]?.phone).toBe("1201");
    expect(crisisResources("us")[0]?.phone).toBe("988");
    expect(crisisResources(undefined).length).toBeGreaterThan(1);
  });
});
