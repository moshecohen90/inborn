import { beforeEach, describe, expect, it, vi } from "vitest";
import { COHERE_ID } from "./speechModels";

let gpu = true;
const asked: boolean[] = [];

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-localization", () => ({ getLocales: () => [{ languageCode: "en" }] }));
vi.mock("../vault/store", () => ({ getVault: () => ({ state: (id: string) => (id === COHERE_ID ? { kind: "ready", path: "/models/words.gguf" } : { kind: "absent" }) }) }));
vi.mock("whisper.rn/index", () => ({ initWhisper: async () => undefined, initWhisperVad: async () => undefined }));
vi.mock("llama.rn", () => ({
  initLlama: async () => ({
    gpu,
    initMultimodal: async ({ use_gpu }: { use_gpu: boolean }) => (asked.push(use_gpu), true),
    getFormattedASRCompletion: async () => ({ completionParams: {} }),
    completion: async () => ({ content: "Heard." }),
    stopCompletion: async () => undefined,
    release: async () => undefined,
  }),
}));

const { getEars } = await import("./ears");
const hear = () => getEars().hear("/x/slice.wav", "en", [{ startMs: 0, endMs: 2_000 }], new AbortController().signal);

beforeEach(async () => {
  await getEars().free();
  asked.length = 0;
});

describe("the listener's second file on an iPhone", () => {
  it("goes to the GPU with the first", async () => {
    gpu = true;
    await hear();
    expect(asked).toEqual([true]);
  });

  it("stays off it where the library turned it down for the first", async () => {
    gpu = false;
    await hear();
    expect(asked).toEqual([false]);
  });
});
