import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  /** The most context the chip has memory for. */
  most = Infinity;
  replies: string[] = [];
  loads: { gpu: boolean; nCtx: number; path: string }[] = [];
  log: string[] = [];
  texts = new Map<string, { text: string; opts: LiteRtOpen; root: number }>();
  seen: { text: string; how: LiteRtWrite }[] = [];
  freeMB = 1000;
  /** Whether the phone says it runs short, asked anew each time. */
  low: () => boolean = () => false;
  /** Copies share the root of what they were copied from; leaving one root for another saves the first whole, unless nothing holds on to it. */
  private on = 0;
  private roots = 0;
  saves = 0;
  /** What a question began with, and how often the engine had to copy the whole paper because the next one began the same. */
  private began: string | null = null;
  slowStarts = 0;
  /** What one step of 128 tokens takes, a half empty one included; and the tokens of every piece read. */
  stepMs = 0;
  now = 1_000_000;
  pieces: number[] = [];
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
    const turnTo = (root: number) => {
      if (root === this.on) return;
      if ([...this.texts.values()].some((h) => h.root === this.on)) {
        if (this.freeMB < 700) throw new Error("no memory to save it");
        this.saves++;
      }
      this.on = root;
    };
    const pid = ++this.pid;
    return {
      version: "0.21.0",
      phone: "phone/1",
      pid,
      load: async (path, { gpu, nCtx }) => {
        this.loads.push({ gpu, nCtx, path });
        this.during("load");
        if (gpu && (this.chip === "never starts" || nCtx > this.most)) throw new Error("no graphics chip");
        this.gpu = gpu;
        return 1;
      },
      notice: async () => "",
      unload: async () => void this.texts.clear(),
      open: async (id, opts) => void this.texts.set(id, { text: "", opts, root: ++this.roots }),
      copy: async (from, to) => void this.texts.set(to, { ...held(from) }),
      close: async (id) => void this.texts.delete(id),
      read: async (id, text) => {
        const h = held(id);
        turnTo(h.root);
        if (id !== "paper") {
          if (text[0] === this.began) this.slowStarts++;
          this.began = text[0]!;
        }
        if (id !== "rinse") this.log.push(`read ${text.length}`);
        h.text += text;
        this.during("read");
        const tokens = Math.ceil(text.length / (/[\u3000-\u9fff]/.test(text) ? 0.9 : 4.3));
        this.pieces.push(tokens);
        this.now += this.stepMs * Math.ceil(tokens / 128);
        return tokens;
      },
      write: async (id, text, how) => {
        const h = held(id);
        turnTo(h.root);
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
      memory: async () => ({ freeMB: this.freeMB, appMB: 100, low: this.low() }),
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
  const session = await lm.load(MODEL, { nCtx: 6144 });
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

  it("starts as fast as the first one when it begins with the same words", async () => {
    const { ask } = await open();
    await ask(about(""), { ...PAPER, maxTokens: 0 });
    for (const q of ["when?", "how many?", "who?"]) expect((await ask(about(`Question: ${q}`), PAPER)).done).toBe(true);
    expect(phone.slowStarts).toBe(0);
  });

  it("costs the processor nothing more, which starts every question alike", async () => {
    phone.chip = "never starts";
    const { ask } = await open();
    await ask(about(""), { ...PAPER, maxTokens: 0 });
    phone.pieces.length = 0;
    await ask(about("Question: when?"), PAPER);
    await ask(about("Question: who?"), PAPER);
    expect(phone.pieces).toHaveLength(2);
  });

  it("is answered in full before anything is done for the next one, and a failure there costs nothing", async () => {
    const { lm, ask } = await open();
    const native = (lm as unknown as { native: NativeLiteRtLm }).native;
    const { read } = native;
    native.read = async (id, text) => (id === "rinse" ? Promise.reject(new Error("no memory left")) : read(id, text));
    await ask(about(""), { ...PAPER, maxTokens: 0 });
    expect(await ask(about("Question: when?"), PAPER)).toEqual({ out: "Yes.", done: true });
    expect(await ask(about("Question: who?"), PAPER)).toEqual({ out: "Yes.", done: true });
    await lm.unload();
    expect(JSON.parse([...phone.notes.values()][0]!)).toMatchObject({ gpu: true, busy: null });
  });

  it.each([
    { phoneIs: "slow", stepMs: 4900, language: "English", line: "The rent of the flat is due on the first day of each month. ", waits: 4900 },
    { phoneIs: "slow", stepMs: 4900, language: "Japanese", line: "家賃は毎月一日までに支払うものとします。", waits: 4900 },
    { phoneIs: "middling", stepMs: 550, language: "English", line: "The rent of the flat is due on the first day of each month. ", waits: 1650 },
    { phoneIs: "fast", stepMs: 40, language: "Japanese", line: "家賃は毎月一日までに支払うものとします。", waits: 1500 },
  ])("is read without waste on a $phoneIs phone in $language, and a stop is heard within one step or two seconds", async ({ stepMs, line, waits }) => {
    const { ask } = await open();
    phone.stepMs = stepMs;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => phone.now);
    try {
      await ask([{ role: "user", content: line.repeat(line.length > 40 ? 200 : 170) }], { ...PAPER, maxTokens: 0 });
    } finally {
      clock.mockRestore();
    }
    const steps = phone.pieces.map((n) => Math.ceil(n / 128));
    const all = phone.pieces.reduce((n, p) => n + p, 0);
    expect(all).toBeGreaterThan(2500);
    /* The first piece is a guess, the last one takes what is left. */
    expect(Math.max(...steps.slice(1, -1)) * stepMs).toBeLessThanOrEqual(waits);
    expect(steps.reduce((n, p) => n + p, 0)).toBeLessThanOrEqual(Math.ceil((all / 128) * 1.2) + 1);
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

  /* Told to write its JSON on one line, the engine returned empty lists for a page full of duties and dates. */
  it("leaves the form of the notes to the engine exactly as the app wrote it", async () => {
    const { ask } = await open();
    const list = { type: "array", maxItems: 3, items: { type: "integer", minimum: 1, maximum: 9 } };
    const schema = { type: "object", properties: { tasks: list, dates: list }, required: ["tasks", "dates"], additionalProperties: false };
    phone.replies = ['{\n  "tasks": [\n    3\n  ],\n  "dates": []\n}'];
    const { out } = await ask([{ role: "user", content: "Notes, please" }], { ...PAPER, schema });
    expect(JSON.parse(phone.seen[0]!.how.schema!)).toEqual(schema);
    expect(JSON.parse(out)).toEqual({ tasks: [3], dates: [] });
  });

  it("still finds the paper read after a form was filled in between, where there is memory for both", async () => {
    const { ask } = await open();
    await ask(about(""), { ...PAPER, maxTokens: 0 });
    await ask([{ role: "user", content: "Notes, please" }], { ...PAPER, schema: { type: "object" } });
    const before = phone.log.length;
    await ask(about(""), { ...PAPER, maxTokens: 0 });
    expect(phone.log).toHaveLength(before);
    expect(phone.saves).toBe(1);
  });

  it("is answered on a phone with no memory for two texts, whatever was asked in between", async () => {
    const { ask } = await open();
    phone.freeMB = 500;
    const question = async () => {
      await ask(about(""), { ...PAPER, maxTokens: 0 });
      return (await ask(about("Question: when?"), PAPER)).done;
    };
    expect(await question()).toBe(true);
    expect((await ask([{ role: "user", content: "Notes, please" }], { ...PAPER, schema: { type: "object" } })).done).toBe(true);
    expect(await question()).toBe(true);
    expect((await ask([{ role: "user", content: "Hello" }], CHAT)).done).toBe(true);
    expect((await ask([{ role: "user", content: "Notes, please" }], { ...PAPER, schema: { type: "object" } })).done).toBe(true);
    expect((await ask([{ role: "user", content: "Hello" }], CHAT)).done).toBe(true);
    expect(await question()).toBe(true);
    expect((await ask([{ role: "user", content: "A question about picked lines" }], PAPER)).done).toBe(true);
    expect(phone.saves).toBe(0);
  });

  it("about another paper leaves the first one behind", async () => {
    const { ask } = await open();
    await ask(about(""), { ...PAPER, maxTokens: 0 });
    await ask(about("", "[1] She left."), { ...PAPER, maxTokens: 0 });
    await ask(about("Question: who?", "[1] She left."), PAPER);
    expect(phone.seen[0]!.text).toBe(gemmaPrompt(about("Question: who?", "[1] She left.")));
    await vi.waitFor(() => expect([...phone.texts.keys()]).toEqual(["paper"]));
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

  it("is not lost while notes are written", async () => {
    const { ask } = await open();
    phone.replies = ["Hi.", '{"title": "Rent"}', "Fine."];
    await ask(first, CHAT);
    expect((await ask(about("Notes"), { ...PAPER, background: true, schema: { type: "object", properties: { title: { type: "string" } } } })).out).toBe('{"title": "Rent"}');
    const next: Message[] = [...first, { role: "assistant", content: "Hi." }, { role: "user", content: "How are you?" }];
    phone.log.length = 0;
    await ask(next, CHAT);
    expect(phone.seen[2]!.text).toBe(gemmaPrompt(next));
    expect([...phone.texts.keys()]).toEqual(["talk"]);
  });
});

describe("which processor it runs on", () => {
  const last = () => phone.loads.at(-1)!;

  it("is the graphics chip, with the room that was asked for", async () => {
    await open();
    expect(phone.loads).toEqual([{ gpu: true, nCtx: 6144, path: "/data/models/gemma e4b.litertlm" }]);
  });

  it("stays the graphics chip with less room when it has no memory for more, and asks for that from then on", async () => {
    phone.most = 4096;
    expect((await open()).session.nCtx).toBe(4096);
    expect((await open()).session.nCtx).toBe(4096);
    expect(phone.loads.map((l) => [l.gpu, l.nCtx])).toEqual([
      [true, 6144],
      [true, 4096],
      [true, 4096],
    ]);
  });

  describe("on a phone the chip leaves short of memory", () => {
    beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout"], shouldAdvanceTime: true, advanceTimeDelta: 1000 }));
    afterEach(() => void vi.useRealTimers());

    it("is the chip with less room, and from the next start on at once", async () => {
      phone.low = () => phone.loads.at(-1)!.nCtx > 4096;
      const { session } = await open();
      expect(session.nCtx).toBe(4096);
      await open();
      expect(phone.loads.map((l) => [l.gpu, l.nCtx])).toEqual([[true, 6144], [true, 4096], [true, 4096]]);
    });

    it("is the processor when less room does not help", async () => {
      phone.low = () => phone.loads.at(-1)!.gpu;
      const { ask, session } = await open();
      expect(phone.loads.map((l) => [l.gpu, l.nCtx])).toEqual([[true, 6144], [true, 4096], [false, 6144]]);
      expect(session.nCtx).toBe(6144);
      expect((await ask(about("Question: when?"), PAPER)).done).toBe(true);
    });

    it("stays as it is when the phone was short only for a moment", async () => {
      let asked = 0;
      phone.low = () => ++asked === 1;
      await open();
      await open();
      expect(phone.loads.map((l) => [l.gpu, l.nCtx])).toEqual([[true, 6144], [true, 6144]]);
    });

    it("asks for less from the next start on when it runs short while answering", async () => {
      const { ask, lm } = await open();
      phone.low = () => phone.seen.length > 0 && phone.loads.at(-1)!.nCtx > 4096;
      expect((await ask(about("Question: when?"), PAPER)).done).toBe(true);
      await vi.advanceTimersByTimeAsync(3000);
      await lm.unload();
      await open();
      expect(phone.loads.map((l) => [l.gpu, l.nCtx])).toEqual([[true, 6144], [true, 4096]]);
    });
  });

  it("is the processor at once and from then on where the chip does not start", async () => {
    phone.chip = "never starts";
    const { ask } = await open();
    expect((await ask(about("Question: when?"), PAPER)).done).toBe(true);
    await open();
    expect(phone.loads.map((l) => [l.gpu, l.nCtx])).toEqual([
      [true, 6144],
      [true, 4096],
      [false, 6144],
      [false, 6144],
    ]);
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
      const session = await lm.load(MODEL, { nCtx: 6144 });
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
    await new LiteRtLM(updated).load(MODEL, { nCtx: 6144 });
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
