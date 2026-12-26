import { beforeEach, describe, expect, it, vi } from "vitest";
import { COHERE_ENCODER, COHERE_ID, WHISPER_SMALL_ID } from "./speechModels";

const ready = new Map<string, string>();
const log: string[] = [];
let whisperHears = "en";
let encoderLoads = true;
let running: { say(token: string): void; end(text: string): void } | null = null;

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
      completion: (p: { prompt: string }, onToken: () => void) => {
        log.push(`asked ${p.prompt}`);
        return new Promise<{ content: string }>((done) => {
          running = { say: () => onToken(), end: (text) => done({ content: text }) };
        });
      },
      stopCompletion: async () => void log.push("stop"),
      release: async () => void log.push("cohere gone"),
    };
  },
}));

const { getEars } = await import("./ears");
const SPEECH = [
  { startMs: 400, endMs: 2_000 },
  { startMs: 3_000, endMs: 9_000 },
];
const never = () => new AbortController().signal;
const turn = () => new Promise((r) => setTimeout(r, 0));

async function hear(language: string | null, says: string) {
  const heard = getEars().hear("/x/slice.wav", language, SPEECH, never());
  while (!running) await turn();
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

  it("the small model says which language it is first, and leaves before the better one loads", async () => {
    ready.set(COHERE_ID, "/models/words.gguf");
    whisperHears = "ko";
    expect((await hear(null, "네.")).language).toBe("ko");
    expect(log.indexOf("whisper gone")).toBeLessThan(log.indexOf("cohere /models/words.gguf"));
    expect(log).toContain("asked file:///x/slice.wav ko");
  });

  it("a language it does not know stays with Whisper", async () => {
    ready.set(COHERE_ID, "/models/words.gguf").set(WHISPER_SMALL_ID, "/models/small.bin");
    expect((await getEars().hear("/x/slice.wav", "he", SPEECH, never())).segments[0]?.text).toBe("whisper he");
    expect(log).toEqual(["whisper /models/small.bin"]);
  });

  it("a language nobody here would speak is heard again in the phone's own, and does not count", async () => {
    ready.set(COHERE_ID, "/models/words.gguf");
    whisperHears = "cy";
    const heard = await hear(null, "Guten Tag.");
    expect(heard.language).toBeNull();
    expect(log).toContain("asked file:///x/slice.wav de");
  });
});

describe("when it goes wrong", () => {
  it("without its second file it is let go and the slice fails, never an empty transcript", async () => {
    ready.set(COHERE_ID, "/models/words.gguf");
    encoderLoads = false;
    await expect(getEars().hear("/x/slice.wav", "en", SPEECH, never())).rejects.toThrow("second file");
    expect(log.at(-1)).toBe("cohere gone");
  });

  it("a stop is repeated on the next word, for the engine may not have begun when it came", async () => {
    ready.set(COHERE_ID, "/models/words.gguf");
    const c = new AbortController();
    const heard = getEars().hear("/x/slice.wav", "en", SPEECH, c.signal);
    while (!running) await turn();
    c.abort();
    running.say("The");
    running.end("The");
    await expect(heard).rejects.toThrow("listening stopped");
    expect(log.filter((l) => l === "stop")).toHaveLength(2);
  });
});
