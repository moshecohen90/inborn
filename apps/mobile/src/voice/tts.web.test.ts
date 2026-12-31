import { beforeEach, expect, it, vi } from "vitest";

const spoken: { text: string; voice?: string }[] = [];
let voices: { identifier: string; language: string; quality: string; localService?: boolean }[] = [];

vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("../../modules/read-aloud", () => ({ hasReadAloud: () => false, onUtterance: () => () => {}, probeEngine: vi.fn(), speakWith: vi.fn(), stopNative: vi.fn(), ttsEngines: () => [] }));
vi.mock("expo-speech", () => ({
  getAvailableVoicesAsync: async () => voices,
  speak: (text: string, o: { voice?: string; onStart?: () => void; onDone?: () => void }) => {
    spoken.push({ text, voice: o.voice });
    o.onStart?.();
    o.onDone?.();
  },
  stop: async () => {},
}));

beforeEach(() => {
  spoken.length = 0;
  vi.resetModules();
});

it("a browser whose only voice is on a server reads nothing aloud", async () => {
  voices = [{ identifier: "server-en", language: "en-US", quality: "Default", localService: false }];
  const { speak } = await import("./tts");
  expect(await speak("The rent is due on the first.", { uiLocale: "en" })).toBe("no-voice");
  expect(spoken).toEqual([]);
});

it("a voice on the computer is the one that reads", async () => {
  voices = [
    { identifier: "server-en", language: "en-US", quality: "Enhanced", localService: false },
    { identifier: "local-en", language: "en-US", quality: "Default", localService: true },
  ];
  const { speak } = await import("./tts");
  expect(await speak("The rent is due on the first.", { uiLocale: "en" })).toBe("done");
  expect(spoken.map((s) => s.voice)).toEqual(["local-en"]);
});
