import { describe, expect, it } from "vitest";
import type { Delta } from "@inborn/core";
import { emptyTurn, silenced } from "./emptyAnswer";
import { MemoryStrikes } from "../device/memoryStrikes";

describe("a turn that came back with no words (build 38 X6, finding 1)", () => {
  it("is a system stop with Continue unless the user pressed Stop", () => {
    expect(emptyTurn({ reply: "", reasoning: "" })).toBe("systemStop");
    expect(emptyTurn({ reply: "  \n", reasoning: "", stoppedBy: "system" })).toBe("systemStop");
    expect(emptyTurn({ reply: "", reasoning: "", stoppedBy: "user" })).toBe("drop");
    expect(emptyTurn({ reply: "The", reasoning: "", stoppedBy: "system" })).toBeNull();
    expect(emptyTurn({ reply: "", reasoning: "thinking", stoppedBy: "system" })).toBeNull();
  });

  it("the QA seam keeps only the stream's end", async () => {
    async function* stream(): AsyncIterable<Delta> {
      yield { text: "Hello" };
      yield { reasoning: "hm" };
      yield { done: { promptTokens: 160, completionTokens: 2, ttftMs: 1, tokPerSec: 1 } };
    }
    const out: Delta[] = [];
    for await (const d of silenced(stream())) out.push(d);
    expect(out).toEqual([{ done: { promptTokens: 160, completionTokens: 2, ttftMs: 1, tokPerSec: 1 } }]);
  });
});

describe("a memory warning is answered once", () => {
  it("the stop and unload are owed from the warning until they are done, and again on the next one", () => {
    const s = new MemoryStrikes();
    expect(s.due()).toBe(false);
    s.warn();
    expect(s.due()).toBe(true);
    s.acted();
    expect(s.due()).toBe(false);
    s.warn();
    expect(s.due()).toBe(true);
  });
});
