import { describe, expect, it } from "vitest";
import { chunksOf } from "../src/index";

describe("chunksOf", () => {
  it("yields a stream's chunks in order and releases the stream", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (const n of [1, 2, 3]) c.enqueue(new Uint8Array([n]));
        c.close();
      },
    });
    const seen: number[] = [];
    for await (const chunk of chunksOf(stream)) seen.push(...chunk);
    expect(seen).toEqual([1, 2, 3]);
    expect(stream.locked).toBe(false);
  });
  it("cancels the source when the reader stops early, so a file handle is not left open", async () => {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(new Uint8Array([1])), cancel: () => void (cancelled = true) });
    const first = async () => {
      for await (const chunk of chunksOf(stream)) return chunk;
    };
    expect(await first()).toEqual(new Uint8Array([1]));
    expect(cancelled).toBe(true);
  });
});
