import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));

const { awakeWhileWriting } = await import("./awake");
const { DownloadAwake } = await import("../vault/keepAwake");

type State = Parameters<typeof awakeWhileWriting>[0] extends { getState: () => infer S } ? S : never;
const work: State["work"] = { id: "a", step: "notes", share: 0 };
const live = { id: "b" } as State["live"];

function setUp() {
  let state: State = { work: null, live: null };
  const heard = new Set<() => void>();
  const calls: string[] = [];
  const awake = new DownloadAwake({ activate: async () => void calls.push("on"), deactivate: async () => void calls.push("off") });
  const stop = awakeWhileWriting({ getState: () => state, subscribe: (l) => (heard.add(l), () => void heard.delete(l)) }, awake);
  const set = (next: Partial<State>) => {
    state = { ...state, ...next };
    for (const l of heard) l();
  };
  return { set, stop, calls, awake };
}

describe("the screen stays on while an iPhone writes a recording up", () => {
  it("holds once for a whole job and lets go at its end", () => {
    const { set, calls } = setUp();
    set({ work });
    set({ work: { ...work, share: 0.5 } });
    set({ work: null });
    expect(calls).toEqual(["on", "off"]);
  });

  it("lets the screen sleep while a recording is being made", () => {
    const { set, calls } = setUp();
    set({ live, work });
    expect(calls).toEqual([]);
    set({ live: null });
    expect(calls).toEqual(["on"]);
  });

  it("leaves a download's own hold alone", () => {
    const { set, calls, awake } = setUp();
    awake.hold("model");
    set({ work });
    set({ work: null });
    expect(calls).toEqual(["on"]);
    awake.release("model");
    expect(calls).toEqual(["on", "off"]);
  });

  it("lets go when the recordings close in the middle of a job", () => {
    const { set, stop, calls } = setUp();
    set({ work });
    stop();
    expect(calls).toEqual(["on", "off"]);
  });
});
