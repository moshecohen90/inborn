import { beforeEach, describe, expect, it, vi } from "vitest";
import { COHERE_ENCODER, COHERE_ID, WHISPER_SMALL_ID } from "./speechModels";

const ready = new Map<string, string>();
const log: string[] = [];
let whisperHears = "en";
let encoderLoads = true;
let running: { room: number; end(text: string): void } | null = null;

vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-localization", () => ({ getLocales: () => [{ languageCode: "de" }] }));
vi.mock("../vault/store", () => ({ getVault: () => ({ state: (id: string) => (ready.has(id) ? { kind: "ready", path: ready.get(id) } : { kind: "absent" }) }) }));
vi.mock("whisper.rn/index", () => ({
  initWhisper: async ({ filePath }: { filePath: string }) => {
    log.push(`whisper ${filePath}`);
    return {
      transcribe: (_: string, o: { language: string }) => ({ stop: async () => undefined, promise: Promise.resolve({ segments: [{ text: `whisper ${o.language}`, t0: 0, t1: 100 }], language: o.language === "auto" ? whisperHears : o.language }) }),
      release: async () => void log.push("whisper gone"),
    };
  },
  initWhisperVad: async () => ({ detectSpeech: async () => [], release: async () => undefined }),
}));
vi.mock("llama.rn", () => ({
  initLlama: async ({ model }: { model: string }) => {
    log.push(`cohere ${model}`);
    return {
      initMultimodal: async ({ path }: { path: string }) => (log.push(`encoder ${path}`), encoderLoads),
      getFormattedASRCompletion: async ({ audio, language }: { audio: string; language: string }) => ({ completionParams: { prompt: `${audio} ${language}` } }),
      completion: (p: { prompt: string; n_predict: number }) => {
        log.push(`asked ${p.prompt}`);
        return new Promise<{ content: string }>((done) => {
          running = { room: p.n_predict, end: (text) => done({ content: text }) };
        });
      },
      /* The native one returns nothing, whatever its type says. */
      stopCompletion: () => void log.push("stop"),
      release: async () => void log.push("cohere gone"),
    };
  },
}));

const { getEars, tokensFor } = await import("./ears");
const SPEECH = [
  { startMs: 400, endMs: 2_000 },
  { startMs: 3_000, endMs: 9_000 },
];
let room = 0;
const never = () => new AbortController().signal;
const turn = () => new Promise((r) => setTimeout(r, 0));

async function hear(language: string | null, says: string) {
  const heard = getEars().hear("/x/slice.wav", language, SPEECH, never());
  while (!running) await turn();
  room = running.room;
  running.end(says);
  return heard;
}

beforeEach(async () => {
  await getEars().free();
  ready.clear();
  log.length = 0;
  running = null;
  whisperHears = "en";
  encoderLoads = true;
});

describe("who listens", () => {
  it("the better listener hears a known language alone, from its two files side by side", async () => {
    ready.set(COHERE_ID, "/models/listen/words.gguf");
    expect(await hear("ja", " こんにちは。 ")).toEqual({ segments: [{ text: "こんにちは。", startMs: 400, endMs: 9_000 }], speech: SPEECH, language: "ja" });
    expect(log).toEqual(["cohere /models/listen/words.gguf", `encoder /models/listen/${COHERE_ENCODER}`, "asked file:///x/slice.wav ja"]);
  });

  it("is given room for what can be said in that time, so a missed end never fills its memory", async () => {
    ready.set(COHERE_ID, "/models/words.gguf");
    await hear("ja", "はい。");
    expect(room).toBe(tokensFor(9_000));
    /* The fullest half minute measured in eight languages took 156. */
    expect(tokensFor(29_000)).toBeGreaterThan(2 * 156);
  });

  it("the small model says which language it is first, and leaves before the better one loads", async () => {
    ready.set(COHERE_ID, "/models/words.gguf");
    whisperHears = "ko";
    expect(await getEars().tongue("/x/slice.wav", never())).toEqual({ language: "ko", sure: true });
    await hear("ko", "네.");
    expect(log.indexOf("whisper gone")).toBeLessThan(log.indexOf("cohere /models/words.gguf"));
    expect(log).toContain("asked file:///x/slice.wav ko");
  });

  it("alone, the small model tells the language while it listens", async () => {
    expect(await getEars().tongue("/x/slice.wav", never())).toBeNull();
    expect(log).toEqual([]);
    expect((await getEars().hear("/x/slice.wav", null, SPEECH, never())).language).toBe("en");
  });

  it("only the better listener loses its place at a pause", () => {
    expect(getEars().stopsAtPauses("en")).toBe(false);
    ready.set(COHERE_ID, "/models/words.gguf");
    expect(getEars().stopsAtPauses("en")).toBe(true);
    expect(getEars().stopsAtPauses("he")).toBe(false);
  });

  it("a language it does not know stays with Whisper", async () => {
    ready.set(COHERE_ID, "/models/words.gguf").set(WHISPER_SMALL_ID, "/models/small.bin");
    expect((await getEars().hear("/x/slice.wav", "he", SPEECH, never())).segments[0]?.text).toBe("whisper he");
    expect(log).toEqual(["whisper /models/small.bin"]);
  });

  it("a language nobody here would speak is heard again in the phone's own, and does not count", async () => {
    whisperHears = "cy";
    const heard = await getEars().hear("/x/slice.wav", null, SPEECH, never());
    expect(heard.language).toBeNull();
    expect(heard.segments[0]?.text).toBe("whisper de");
    ready.set(COHERE_ID, "/models/words.gguf");
    expect(await getEars().tongue("/x/slice.wav", never())).toEqual({ language: "de", sure: false });
  });
});

describe("when it goes wrong", () => {
  it("without its second file it is let go and the slice fails, never an empty transcript", async () => {
    ready.set(COHERE_ID, "/models/words.gguf");
    encoderLoads = false;
    await expect(getEars().hear("/x/slice.wav", "en", SPEECH, never())).rejects.toThrow("second file");
    expect(log.at(-1)).toBe("cohere gone");
  });

  it("a stop reaches the engine until it has ended, and what it had heard so far is given up", async () => {
    ready.set(COHERE_ID, "/models/words.gguf");
    const c = new AbortController();
    const heard = getEars().hear("/x/slice.wav", "en", SPEECH, c.signal);
    while (!running) await turn();
    c.abort();
    const stops = () => log.filter((l) => l === "stop").length;
    await vi.waitFor(() => expect(stops()).toBeGreaterThan(1));
    running.end("The");
    await expect(heard).rejects.toThrow("listening stopped");
    const told = stops();
    await new Promise((r) => setTimeout(r, 300));
    expect(stops()).toBe(told);
  });
});
