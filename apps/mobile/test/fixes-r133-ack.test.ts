import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ANSWER_CEILING, FOLLOW_UP_LINE, LENGTH_TOKENS, SMALL_TALK_LINE, detectUse, isPlainChatTurn, plainChatKind, planAnswerLength, turnSystemPrompt } from "@inborn/core";
import { planDocsTurn } from "../src/lib/docsGate";

const chat = readFileSync(join(__dirname, "../src/screens/Chat.tsx"), "utf8");

/* Build 37: "And now" and "Thanks" after a summary were searched in the PDF as if they were questions about it. */
describe("round 133B · thanks and a short follow-up are not questions for the file", () => {
  it("which messages are about the conversation, and which ask the file", () => {
    for (const text of ["thank you", "תודה רבה", "ありがとう", "And now", "shorter", "translate it"]) expect(isPlainChatTurn(text), text).toBe(true);
    for (const text of ["What does it say about treason?", "serial number of the turbine?", "and page 3", "Summarize it"]) expect(isPlainChatTurn(text), text).toBe(false);
  });

  it("the turn goes to the model, never to retrieval, whatever the files' state", () => {
    const states = [
      { hasAttachment: true, hasIndex: true },
      { hasAttachment: true, hasIndex: false, indexing: true },
      { hasAttachment: true, hasIndex: false, blocked: "no-text" as const },
    ];
    for (const s of states) {
      expect(planDocsTurn({ ...s, smallTalk: true })).toEqual({ kind: "model" });
      expect(planDocsTurn(s).kind).not.toBe("model");
    }
  });

  it("Chat feeds the same signal to the turn plan", () => {
    expect(chat).toMatch(/const plainChat = existingMessageId \? null : plainChatKind\(lastUser\);\s+const smallTalk = plainChat !== null;/);
    expect(chat).toContain("planDocsTurn({ ...library.attachmentState(attachKey), smallTalk })");
  });
});

describe("round 134A · a follow-up reworks the previous answer, a thanks gets a sentence", () => {
  it("Chat hands the kind, not a yes or no, to the length plan and the system prompt", () => {
    expect(chat).toMatch(/continuing: !!existingMessageId,\s+plainChat,\s+\}\);/);
    expect(chat).toContain("length: lengthLine, plainChat });");
    expect(chat).not.toMatch(/length: lengthLine, smallTalk/);
  });

  it("what Chat computes for each turn: a follow-up gets the full plan and its own line, a thanks the short plan", () => {
    const turn = (text: string) => {
      const plainChat = plainChatKind(text);
      const length = planAnswerLength({ text, use: detectUse({ text, hasDocuments: true }), continuing: false, plainChat });
      const system = turnSystemPrompt({ familySafe: false, tier: "instant", length: length.instruction, plainChat });
      return { plainChat, length, system };
    };
    for (const text of ["shorter", "translate it", "And now", "longer", "בעברית"]) {
      const t = turn(text);
      expect(t.plainChat, text).toBe("follow-up");
      expect(t.length.maxTokens, text).toBe(ANSWER_CEILING);
      expect(t.system, text).toContain(FOLLOW_UP_LINE);
      expect(t.system, text).not.toContain(SMALL_TALK_LINE);
    }
    const thanks = turn("thank you");
    expect(thanks.plainChat).toBe("acknowledgement");
    expect(thanks.length.maxTokens).toBe(LENGTH_TOKENS.short);
    expect(thanks.system).toContain(SMALL_TALK_LINE);
    expect(turn("What does it say about treason?").plainChat).toBeNull();
  });
});
