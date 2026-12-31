import { beforeEach, describe, expect, it, vi } from "vitest";
import { gemmaPrompt, type GenOpts, type Message } from "@inborn/core";
import type { LiteRtOpen, LiteRtWrite, NativeLiteRtLm } from "../../modules/litert-lm";

vi.mock("../../modules/litert-lm", () => ({ liteRtLm: null }));
const { LiteRtLM } = await import("./liteRtLm");

const stopped = () => Object.assign(new Error("stopped"), { code: "ERR_LITERT_STOPPED" });
const NATIVE_CRASH = 5;
const SWIPED_AWAY = 10;
const LOW_MEMORY = 3;

/** A phone with the engine on it: what is read, written and noted, and what survives the app. */
class FakePhone {
  notes = new Map<string, string>();
  exits = new Map<number, number>();
  pid = 100;
  /** Fails on the graphics chip: when it starts, or at its first words. */
  chip: "works" | "never starts" | "breaks at once" = "works";
  replies: string[] = [];
  loads: { gpu: boolean; nCtx: number; path: string }[] = [];
  log: string[] = [];
  texts = new Map<string, { text: string; opts: LiteRtOpen }>();
  seen: { text: string; how: LiteRtWrite }[] = [];
  /** Called while the engine works, to stop it or end the app there. */
  during: (what: string) => void = () => undefined;
  private gpu = false;
  private halt = false;

  run(): NativeLiteRtLm {
    const listeners: ((e: { id: string; text: string }) => void)[] = [];
    const held = (id: string) => {
      const h = this.texts.get(id);
      if (!h) throw new Error(`nothing read as ${id}`);
      return h;
    };
    const pid = ++this.pid;
    return {
      version: "0.21.0",
      phone: "phone/1",
      pid,
      load: async (path, { gpu, nCtx }) => {
        this.loads.push({ gpu, nCtx, path });
        this.during("load");
        if (gpu && this.chip === "never starts") throw new Error("no graphics chip");
        this.gpu = gpu;
        return 1;
      },
      notice: async () => "",
      unload: async () => void this.texts.clear(),
      open: async (id, opts) => void this.texts.set(id, { text: "", opts }),
      copy: async (from, to) => void this.texts.set(to, { ...held(from) }),
      close: async (id) => void this.texts.delete(id),
      read: async (id, text) => {
        const h = held(id);
        this.log.push(`read ${text.length}`);
        h.text += text;
        this.during("read");
        return Math.ceil(text.length / 4);
      },
      write: async (id, text, how) => {
        const h = held(id);
        h.text += text;
        this.seen.push({ text: h.text, how });
        this.log.push(`write after ${h.text.length}`);
        if (this.gpu && this.chip === "breaks at once") {
          this.texts.delete(id);
          throw new Error("graphics chip failed");
        }
        const reply = this.replies.shift() ?? "Yes.";
        this.halt = false;
        let said = "";
        for (const word of reply.match(/\S+\s*/g)!) {
          for (const l of listeners) l({ id, text: word });
          said += word;
          this.during("write");
          await Promise.resolve();
          if (this.halt) break;
        }
        const reason = this.halt ? "cancelled" : "stop";
        if (reason === "stop") h.text += `${said}<turn|>`;
        else this.texts.delete(id);
        return { reason, promptTokens: Math.ceil(text.length / 4), tokens: said.split(" ").length, ttftMs: 1, tokPerSec: 10 };
      },
      stop: () => void (this.halt = true),
      memory: async () => ({ freeMB: 1000, appMB: 100, low: false }),
      recall: (key) => this.notes.get(key) ?? null,
      remember: (key, value) => {
        if (value === null) this.notes.delete(key);
        else this.notes.set(key, value);
        return true;
      },
      exitReason: (was) => this.exits.get(was) ?? null,
      clearCache: async () => 0,
      addListener: (_, l) => {
        listeners.push(l);
        return { remove: () => undefined };
      },
    };
  }
}

const MODEL = { id: "writer-e4b", uri: "file:///data/models/gemma%20e4b.litertlm" };
const PAPER: GenOpts = { temperature: 0.2, repeatPenalty: 1, maxTokens: 300 };
const CHAT: GenOpts = { temperature: 0.3, maxTokens: 500 };
const LETTER = Array.from({ length: 80 }, (_, i) => `[${i + 1}] The rent of flat ${i} is due on the first day.`).join("\n");
const about = (question: string, lines = LETTER): Message[] => [
  { role: "system", content: "Answer from the lines." },
  { role: "user", content: `${lines}\n\n${question}` },
];

let phone: FakePhone;
const open = async () => {
  const lm = new LiteRtLM(phone.run());
  const session = await lm.load(MODEL, { nCtx: 4096 });
  const ask = async (messages: Message[], opts: GenOpts, signal = new AbortController().signal) => {
    let out = "";
    let done = false;
    for await (const d of lm.generate(session, messages, opts, signal)) {
      out += d.text ?? "";
      done ||= !!d.done;
    }
    return { out, done };
  };
  return { lm, session, ask };
};
beforeEach(() => {
  phone = new FakePhone();
});

describe("a question about a paper", () => {
  it("is asked of the whole prompt, and the paper is read only once for all of them", async () => {
    const { ask } = await open();
    await ask(about(""), { ...PAPER, maxTokens: 0 });
    const paper = phone.log.length;
    expect(paper).toBeGreaterThan(1);
    phone.replies = ["On the first day.", "80 flats."];
    expect(await ask(about("Question: when?"), PAPER)).toEqual({ out: "On the first day.", done: true });
    await ask(about(""), { ...PAPER, maxTokens: 0 });
    expect((await ask(about("Question: how many?"), PAPER)).out).toBe("80 flats.");
    expect(phone.log.slice(paper).map((l) => l.split(" ")[0])).toEqual(["read", "write", "read", "write"]);
    expect(phone.seen.map((s) => s.text)).toEqual([gemmaPrompt(about("Question: when?")), gemmaPrompt(about("Question: how many?"))]);
  });

  it("goes on from where reading ahead was stopped", async () => {
    const { ask } = await open();
    const early = new AbortController();
    phone.during = () => early.abort();
    expect(await ask(about(""), { ...PAPER, maxTokens: 0 }, early.signal)).toEqual({ out: "", done: false });
    expect(phone.log).toHaveLength(1);
    phone.during = () => undefined;
    await ask(about("Question: when?"), PAPER);
    expect(phone.seen[0]!.text).toBe(gemmaPrompt(about("Question: when?")));
    const read = phone.log.filter((l) => l.startsWith("read")).reduce((n, l) => n + Number(l.split(" ")[1]), 0);
    expect(read).toBe(gemmaPrompt(about("Question: when?")).length);
  });

  it("about another paper leaves the first one behind", async () => {
    const { ask } = await open();
    await ask(about(""), { ...PAPER, maxTokens: 0 });
    await ask(about("", "[1] She left."), { ...PAPER, maxTokens: 0 });
    await ask(about("Question: who?", "[1] She left."), PAPER);
    expect(phone.seen[0]!.text).toBe(gemmaPrompt(about("Question: who?", "[1] She left.")));
    expect([...phone.texts.keys()]).toEqual(["paper"]);
  });
});

describe("a talk", () => {
  const first: Message[] = [{ role: "system", content: "Be brief." }, { role: "user", content: "Hallo" }];

  it("reads only what is new, as long as it goes on from its last answer", async () => {
    const { ask } = await open();
    phone.replies = ["Guten Tag.", "Gut."];
    await ask(first, CHAT);
    const next: Message[] = [...first, { role: "assistant", content: "Guten Tag." }, { role: "user", content: "Wie geht es?" }];
    await ask(next, CHAT);
    expect(phone.seen[1]!.text).toBe(gemmaPrompt(next));
    expect(phone.seen[1]!.how.repeatPenalty).toBe(1.1);
    const other: Message[] = [...first, { role: "assistant", content: "Something else." }, { role: "user", content: "Why?" }];
    await ask(other, CHAT);
    expect(phone.seen[2]!.text).toBe(gemmaPrompt(other));
  });

  it("stops in the middle of an answer and can be continued there", async () => {
    const { ask } = await open();
    phone.replies = ["One two three four five.", "three four."];
    const stop = new AbortController();
    let words = 0;
    phone.during = (what) => what === "write" && ++words === 2 && stop.abort();
    const cut = await ask(first, CHAT, stop.signal);
    expect(cut.out).toBe("One two ");
    phone.during = () => undefined;
    await ask(first, { ...CHAT, continueFrom: { text: cut.out } });
    expect(phone.seen[1]!.text).toBe(gemmaPrompt(first, { from: { text: "One two " } }));
  });

  it("is not lost while notes are written, which come as a form on one line", async () => {
    const { ask } = await open();
    phone.replies = ["Hi.", '{"title": "Rent"}', "Fine."];
    await ask(first, CHAT);
    expect((await ask(about("Notes"), { ...PAPER, background: true, schema: { type: "object", properties: { title: { type: "string" } } } })).out).toBe('{"title": "Rent"}');
    expect(JSON.parse(phone.seen[1]!.how.schema!)).toMatchObject({ type: "object", "x-guidance": { whitespace_flexible: false } });
    const next: Message[] = [...first, { role: "assistant", content: "Hi." }, { role: "user", content: "How are you?" }];
    phone.log.length = 0;
    await ask(next, CHAT);
    expect(phone.seen[2]!.text).toBe(gemmaPrompt(next));
    expect([...phone.texts.keys()]).toEqual(["talk"]);
  });
});

describe("which processor it runs on", () => {
  const last = () => phone.loads.at(-1)!;

  it("is the graphics chip, with room for a whole contract", async () => {
    await open();
    expect(phone.loads).toEqual([{ gpu: true, nCtx: 8192, path: "/data/models/gemma e4b.litertlm" }]);
  });

  it("is the processor at once and from then on where the chip does not start", async () => {
    phone.chip = "never starts";
    const { ask } = await open();
    expect((await ask(about("Question: when?"), PAPER)).done).toBe(true);
    await open();
    expect(phone.loads.map((l) => l.gpu)).toEqual([true, false, false]);
  });

  it("changes in the middle of the first question when the chip breaks there, and the answer still comes", async () => {
    phone.chip = "breaks at once";
    const { ask } = await open();
    await ask(about(""), { ...PAPER, maxTokens: 0 });
    expect(await ask(about("Question: when?"), PAPER)).toEqual({ out: "Yes.", done: true });
    expect(phone.seen.at(-1)!.text).toBe(gemmaPrompt(about("Question: when?")));
    expect(last().gpu).toBe(false);
  });

  /** The app ends inside the engine: nothing after this point runs. */
  const endApp = async (where: string, why: number, before?: (ask: Awaited<ReturnType<typeof open>>["ask"]) => Promise<unknown>) => {
    let ended = false;
    const frozen = new Promise<never>(() => undefined);
    const run = phone.run();
    const dies = <A extends unknown[], R>(f: (...a: A) => Promise<R>, name: string) => (...a: A): Promise<R> => {
      if (name !== where || !armed) return f(...a);
      ended = true;
      phone.exits.set(run.pid, why);
      return frozen;
    };
    let armed = !before;
    const lm = new LiteRtLM({ ...run, load: dies(run.load, "load"), write: dies(run.write, "write") });
    const go = async () => {
      const session = await lm.load(MODEL, { nCtx: 4096 });
      const ask = async (messages: Message[], opts: GenOpts) => {
        let out = "";
        for await (const d of lm.generate(session, messages, opts, new AbortController().signal)) out += d.text ?? "";
        return { out, done: true };
      };
      await before?.(ask as never);
      armed = true;
      await ask(about("Question: when?"), PAPER);
    };
    void go();
    await vi.waitFor(() => expect(ended).toBe(true));
  };

  it("is the processor after the app died while the chip started, and the file is not blamed for it", async () => {
    expect(new LiteRtLM(phone.run()).blamesFile(MODEL)).toBe(false);
    await endApp("load", NATIVE_CRASH);
    expect(new LiteRtLM(phone.run()).blamesFile(MODEL)).toBe(true);
    await open();
    expect(last().gpu).toBe(false);
  });

  it("is the processor after the phone ran out of memory at the chip's first words", async () => {
    await endApp("write", LOW_MEMORY);
    await open();
    expect(last().gpu).toBe(false);
  });

  it("stays the chip when the app was only swiped away, or ran out of memory once the chip had proven itself", async () => {
    await endApp("write", SWIPED_AWAY);
    await open();
    expect(last().gpu).toBe(true);
    await endApp("write", LOW_MEMORY, (ask) => ask(about("Question: when?"), PAPER));
    await open();
    expect(last().gpu).toBe(true);
    await endApp("write", NATIVE_CRASH, (ask) => ask(about("Question: when?"), PAPER));
    await open();
    expect(last().gpu).toBe(false);
  });

  it("is tried anew after a system update", async () => {
    phone.chip = "never starts";
    await open();
    phone.chip = "works";
    const updated = { ...phone.run(), phone: "phone/2" };
    await new LiteRtLM(updated).load(MODEL, { nCtx: 4096 });
    expect(last().gpu).toBe(true);
  });
});

it("a stopped engine is no error, and an unloaded one says so", async () => {
  const { lm, session, ask } = await open();
  const native = (lm as unknown as { native: NativeLiteRtLm }).native;
  native.write = async () => Promise.reject(stopped());
  expect(await ask(about("Question: when?"), PAPER)).toEqual({ out: "", done: false });
  await lm.unload();
  await expect(lm.generate(session, about("x"), PAPER, new AbortController().signal)[Symbol.asyncIterator]().next()).rejects.toThrow("model not loaded");
});
