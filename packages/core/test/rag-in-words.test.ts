import { describe, expect, it } from "vitest";
import { inWords, isOnlyMarks, type Delta } from "../src/index";

const usage = { promptTokens: 1, completionTokens: 1, tokPerSec: 1, ttftMs: 1 };
async function* stream(...parts: string[]): AsyncIterable<Delta> {
  for (const text of parts) yield { text };
  yield { done: usage };
}
async function read(first: AsyncIterable<Delta>, again: () => AsyncIterable<Delta>, stopped = () => false) {
  const shown: string[] = [];
  let ends = 0;
  for await (const d of inWords(first, again, stopped)) {
    if (d.text) shown.push(d.text);
    if (d.done) ends++;
  }
  return { shown, ends };
}
const never = () => {
  throw new Error("asked again");
};

describe("an answer about a paper is never its source mark alone", () => {
  it.each(["[2]", " [2]", "[2].", "[1][3]", "[2, 3]", "**[2]**\n"])("%j says nothing", (a) => expect(isOnlyMarks(a)).toBe(true));
  it.each(["", "👍", "$2,500 [2]", "[2] It is $2,500.", "7", "是 [1]", "[x]"])("%j is left as it is", (a) => expect(isOnlyMarks(a)).toBe(false));

  it("asks once more and shows only the second answer", async () => {
    expect(await read(stream("[", "2", "]"), () => stream("The deposit is ", "$2,500 [2]."))).toEqual({ shown: ["The deposit is ", "$2,500 [2]."], ends: 1 });
  });

  it("holds a mark back until the first word, then passes everything on", async () => {
    expect(await read(stream("[2", "] ", "It is ", "$2,500."), never)).toEqual({ shown: ["[2] It is ", "$2,500."], ends: 1 });
  });

  it("shows no text when the second answer is a mark too", async () => {
    let asked = 0;
    const again = () => (asked++, stream("[1]"));
    expect(await read(stream("[2]"), again)).toEqual({ shown: [], ends: 1 });
    expect(asked).toBe(1);
  });

  it("does not ask again after a stop", async () => {
    expect(await read(stream("[2]"), never, () => true)).toEqual({ shown: [], ends: 1 });
  });

  it("keeps an answer without letters that is not a mark", async () => {
    expect(await read(stream("👍"), never)).toEqual({ shown: ["👍"], ends: 1 });
  });

  it("passes reasoning on while a mark waits", async () => {
    async function* thinking(): AsyncIterable<Delta> {
      yield { reasoning: "hm" };
      yield { text: "Yes.", done: usage };
    }
    const seen: Delta[] = [];
    for await (const d of inWords(thinking(), never, () => false)) seen.push(d);
    expect(seen).toEqual([{ reasoning: "hm" }, { text: "Yes." }, { done: usage }]);
  });
});
