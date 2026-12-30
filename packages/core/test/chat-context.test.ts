import { describe, expect, it } from "vitest";
import { ANSWER_CEILING, ASSISTANT_LINE, LENGTH_TOKENS, REPLY_RESERVE_TOKENS, SAFETY_BASELINE, buildPrompt, calibrate, composeSystemPrompt, estimateTokens, replyReserve, turnSystemPrompt } from "../src/index";

const msg = (id: string, role: "user" | "assistant", content: string) => ({ id, role, content });

describe("estimateTokens", () => {
  it("charges Latin about 4 chars per token and Hebrew about 2", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("a".repeat(400))).toBe(100);
    expect(estimateTokens("א".repeat(400))).toBe(200);
    expect(estimateTokens("日".repeat(130))).toBe(100);
    expect(estimateTokens("a".repeat(400), 1.5)).toBe(150);
  });
});

describe("composeSystemPrompt", () => {
  it("layers baseline, the assistant line, language hint and length; skips empty parts", () => {
    const s = composeSystemPrompt({ baseline: "Be safe.", languageHint: "Answer in Hebrew.", length: " Be short. " });
    expect(s).toBe(`Be safe.\n\n${ASSISTANT_LINE}\n\nAnswer in Hebrew.\n\nBe short.`);
    expect(composeSystemPrompt({})).toBe(ASSISTANT_LINE);
  });
});

describe("buildPrompt", () => {
  it("always includes the system prompt and the last turn, then older turns while they fit", () => {
    const messages = [msg("1", "user", "a".repeat(400)), msg("2", "assistant", "b".repeat(400)), msg("3", "user", "c".repeat(400)), msg("4", "assistant", "d".repeat(400)), msg("5", "user", "e".repeat(40))];
    const b = buildPrompt({ system: "sys", messages, nCtx: 400, reserve: 100 });
    // budget 300: sys(1+4) + last(10+4) + d(104) + c(104) = 227; b would push it to 331.
    expect(b.messages.map((m) => m.content.slice(0, 1))).toEqual(["s", "c", "d", "e"]);
    expect(b.dropped).toBe(2);
    expect(b.budget).toBe(300);
    expect(b.used).toBe(227);
    expect(b.fullness).toBeCloseTo(227 / 400, 5);
  });

  it("keeps the newest turn even when it alone exceeds the budget", () => {
    const b = buildPrompt({ system: "", messages: [msg("1", "user", "x".repeat(4000))], nCtx: 100 });
    expect(b.messages).toHaveLength(1);
    expect(b.fullness).toBeGreaterThan(1);
  });

  it("replaces summarized history with the summary block", () => {
    const messages = [msg("1", "user", "old question"), msg("2", "assistant", "old answer"), msg("3", "user", "new question")];
    const b = buildPrompt({ system: "sys", summary: "They discussed X.", summaryUpTo: "2", messages, nCtx: 4096 });
    expect(b.messages.map((m) => m.role)).toEqual(["system", "system", "user"]);
    expect(b.messages[1]!.content).toContain("They discussed X.");
    expect(b.messages[2]!.content).toBe("new question");
    const stale = buildPrompt({ system: "sys", summary: "gone", summaryUpTo: "missing", messages, nCtx: 4096 });
    expect(stale.messages.map((m) => m.content)).toEqual(["sys", "old question", "old answer", "new question"]);
  });

  it("applies the calibration scale to the estimate", () => {
    const messages = [msg("1", "user", "a".repeat(400))];
    expect(buildPrompt({ system: "", messages, nCtx: 4096 }).used).toBe(104);
    expect(buildPrompt({ system: "", messages, nCtx: 4096, scale: 2 }).used).toBe(204);
  });
});

describe("calibrate", () => {
  it("blends towards the measured ratio and clamps", () => {
    expect(calibrate(100, 150)).toBe(1.25);
    expect(calibrate(100, 150, 1.25)).toBeCloseTo(1.375, 5);
    expect(calibrate(0, 10, 1.1)).toBe(1.1);
    expect(calibrate(1, 1000)).toBe(3);
    expect(calibrate(1000, 1)).toBeCloseTo(0.5005, 4);
    expect(calibrate(1000, 1, 0.4)).toBeCloseTo(0.33, 5);
  });
});

describe("replyReserve", () => {
  it("keeps the planned answer free, never less than the default reserve", () => {
    expect(replyReserve(LENGTH_TOKENS.short)).toBe(REPLY_RESERVE_TOKENS);
    expect(replyReserve(LENGTH_TOKENS.moderate)).toBe(REPLY_RESERVE_TOKENS);
    expect(replyReserve(LENGTH_TOKENS.long)).toBe(ANSWER_CEILING);
  });

  it("a long chat leaves the full planned answer inside the context", () => {
    const messages = Array.from({ length: 60 }, (_, i) => msg(String(i), i % 2 ? "assistant" : "user", "w".repeat(400)));
    for (const nCtx of [2048, 4096]) {
      const b = buildPrompt({ system: "s".repeat(1200), messages, nCtx, reserve: replyReserve(ANSWER_CEILING) });
      expect(b.budget).toBe(nCtx - ANSWER_CEILING);
      expect(b.used + ANSWER_CEILING).toBeLessThanOrEqual(nCtx);
    }
  });
});

describe("the no-internet sentence (round 127: invented scores and prices)", () => {
  const system = (tier: "instant" | "fast" | "sharp") => turnSystemPrompt({ familySafe: true, tier });
  it("every model is told it has no live data on every turn", () => {
    expect(SAFETY_BASELINE).toContain("Offline: no live weather, news, scores or prices; never guess them.");
    expect(system("fast").startsWith(SAFETY_BASELINE)).toBe(true);
    expect(system("sharp").startsWith(SAFETY_BASELINE)).toBe(true);
    /* Round 134N2: Instant made up the weather without the line, so every text turn has it. */
    expect(system("instant").startsWith(SAFETY_BASELINE)).toBe(true);
  });
});
