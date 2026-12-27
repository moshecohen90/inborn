import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Message } from "@inborn/core";

const llama = vi.hoisted(() => ({ runs: [] as { prompt?: string; messages?: Message[]; n_predict: number }[] }));

vi.mock("llama.rn", () => ({
  initLlama: async () => ({
    model: { desc: "", size: 0, nParams: 0 },
    /* Trims each message, as the models' own templates do. */
    getFormattedChat: async (messages: Message[]) => ({ type: "jinja", prompt: `${messages.map((m) => `<${m.role}>${m.content.trim()}</>`).join("")}<assistant>` }),
    completion: async (params: (typeof llama.runs)[number]) => {
      llama.runs.push(params);
      return { content: "Yes.", timings: { predicted_per_second: params.n_predict ? 5 : NaN }, tokens_predicted: 1 };
    },
    stopCompletion: async () => undefined,
    release: async () => undefined,
  }),
}));

(globalThis as { __DEV__?: boolean }).__DEV__ = false;
const { LlamaRnLM } = await import("./llamaRn");

const about = (rest: string, lines = "[1] He came on Monday."): Message[] => [
  { role: "system", content: "Answer from the lines." },
  { role: "user", content: `${lines}\n\n${rest}` },
];

describe("reading ahead", () => {
  let lm: InstanceType<typeof LlamaRnLM>;
  let run: (messages: Message[], maxTokens: number, signal?: AbortSignal) => Promise<string>;
  beforeEach(async () => {
    llama.runs.length = 0;
    lm = new LlamaRnLM();
    const session = await lm.load({ id: "writer", uri: "file://writer.gguf" }, { nCtx: 4096 });
    run = async (messages, maxTokens, signal = new AbortController().signal) => {
      let out = "";
      for await (const d of lm.generate(session, messages, { maxTokens, reasoning: false }, signal)) out += d.text ?? (d.done ? "|" : "");
      return out;
    };
  });

  it("reads up to where the question will stand, line breaks included, and writes nothing", async () => {
    expect(await run(about(""), 0)).toBe("");
    expect(llama.runs).toMatchObject([{ prompt: "<system>Answer from the lines.</><user>[1] He came on Monday.\n\n", n_predict: 0 }]);
    expect(lm.stats().tokPerSec).toBe(0);
  });

  it("is not done twice while every question is about the same lines", async () => {
    await run(about(""), 0);
    expect(await run(about("Question: when?"), 400)).toBe("Yes.|");
    await run(about(""), 0);
    expect(llama.runs.map((r) => r.n_predict)).toEqual([0, 400]);
  });

  it("is done again after something else was asked, or when it was stopped", async () => {
    await run(about(""), 0);
    await run(about("Question: when?", "[1] She left."), 400);
    const stopped = new AbortController();
    const cut = run(about(""), 0, stopped.signal);
    stopped.abort();
    await cut;
    await run(about(""), 0);
    expect(llama.runs.map((r) => r.n_predict)).toEqual([0, 400, 0]);
  });
});
