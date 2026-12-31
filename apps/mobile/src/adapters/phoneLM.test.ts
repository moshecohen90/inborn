import { beforeEach, expect, it, vi } from "vitest";
import type { LocalLM, ModelRef } from "@inborn/core";

const log: string[] = [];
const native = vi.hoisted(() => ({ liteRtLm: {} as object | null }));

/** An engine that only says what it was asked to do. */
class Engine {
  constructor(
    readonly id: string,
    readonly capabilities: () => object,
  ) {}
  async load(model: ModelRef) {
    log.push(`${this.id} loads ${model.id}`);
    return { model };
  }
  async unload() {
    log.push(`${this.id} lets go`);
  }
  async *generate(session: { model: ModelRef }) {
    log.push(`${this.id} answers from ${session.model.id}`);
    yield { text: "yes" };
  }
}

vi.mock("../../modules/litert-lm", () => native);
vi.mock("./llamaRn", () => ({
  LlamaRnLM: class extends Engine {
    constructor() {
      super("llama.rn", () => ({}));
    }
  },
}));
vi.mock("./liteRtLm", () => ({
  LiteRtLM: class extends Engine {
    constructor() {
      super("litert-lm", () => ({ readsAhead: true }));
    }
    blamesFile = () => false;
  },
}));
const { PhoneLM } = await import("./phoneLM");

const gemma: ModelRef = { id: "writer-e4b", uri: "file:///models/gemma-4-E4B-it.litertlm" };
const older: ModelRef = { id: "writer", uri: "file:///models/ternary-bonsai.gguf" };
const answer = async (lm: LocalLM, model: ModelRef) => {
  const session = await lm.load(model, { nCtx: 4096 });
  for await (const _ of lm.generate(session, [], { maxTokens: 1 }, new AbortController().signal)) void _;
};

beforeEach(() => {
  log.length = 0;
  native.liteRtLm = {};
});

it("each model answers through the engine its file is made for", async () => {
  let current = gemma;
  const lm = new PhoneLM(() => current);
  expect(lm.id).toBe("litert-lm");
  await answer(lm, gemma);
  current = older;
  expect(lm.id).toBe("llama.rn");
  await answer(lm, older);
  expect(log).toEqual(["litert-lm loads writer-e4b", "litert-lm answers from writer-e4b", "litert-lm lets go", "llama.rn loads writer", "llama.rn answers from writer"]);
});

it("the model loaded again on the same engine is not thrown out by the switch", async () => {
  const lm = new PhoneLM(() => gemma);
  await lm.load(gemma, { nCtx: 4096 });
  await lm.load(gemma, { nCtx: 4096 });
  expect(log).toEqual(["litert-lm loads writer-e4b", "litert-lm loads writer-e4b"]);
});

it("a failed start is held against the file only when the engine says so", () => {
  const lm = new PhoneLM(() => gemma);
  expect(lm.blamesFile(gemma)).toBe(false);
  expect(lm.blamesFile(older)).toBe(true);
});

it("where Google's engine is not part of the app, everything goes to the other one", () => {
  native.liteRtLm = null;
  expect(new PhoneLM(() => older).id).toBe("llama.rn");
});
