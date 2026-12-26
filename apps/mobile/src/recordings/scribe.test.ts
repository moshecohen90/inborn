import { describe, expect, it } from "vitest";
import type { SpeechSpan, TranscriptLine } from "@inborn/core";
import { SLICE_MAX_MS, transcribe, type Ears } from "./scribe";

type Said = SpeechSpan & { text: string };

/** A talk of sentences at known moments, and a listener that stops for good at a pause of over a second. */
function talk(said: Said[], totalMs: number, o: { tongue?: Awaited<ReturnType<Ears["tongue"]>>[]; stops?: boolean } = {}) {
  const lines: TranscriptLine[] = [];
  const heard: { from: number; to: number; language: string | null }[] = [];
  let slice = { from: 0, to: 0 };
  let language: string | null = null;
  const inside = () => said.filter((s) => s.startMs >= slice.from && s.startMs < slice.to);
  const spans = () => inside().map((s) => ({ startMs: s.startMs - slice.from, endMs: Math.min(s.endMs, slice.to) - slice.from }));
  const run = (known: string | null) =>
    transcribe({
      recording: { id: "r", transcribedMs: 0, language: known },
      store: {
        commitLines: async (_id: string, l: TranscriptLine[], _at: number, spoken: string | null) => {
          lines.push(...l);
          language = spoken;
        },
        lastLine: async () => null,
      } as never,
      ears: {
        speech: async () => spans(),
        tongue: async () => o.tongue?.shift() ?? null,
        stopsAtPauses: () => o.stops ?? true,
        hear: async (_path, spoken, speech) => {
          heard.push({ ...slice, language: spoken });
          const texts = inside();
          const end = o.stops === false ? -1 : texts.findIndex((s, i) => (texts[i + 1]?.startMs ?? 0) - s.endMs > 1000);
          return { segments: (end < 0 ? texts : texts.slice(0, end + 1)).map((s) => ({ text: s.text, startMs: s.startMs - slice.from, endMs: s.endMs - slice.from })), speech, language: spoken };
        },
      },
      slice: async (from, min, max) => {
        if (from >= totalMs) return null;
        slice = { from, to: Math.min(from + (min === max ? max : SLICE_MAX_MS), totalMs) };
        return { path: "slice.wav", endMs: slice.to, peakDb: -20 };
      },
      live: () => false,
      more: async () => undefined,
      limitMs: () => null,
      signal: new AbortController().signal,
      onProgress: () => undefined,
    });
  return { run, lines, heard, language: () => language };
}

const SAID: Said[] = [
  { startMs: 500, endMs: 4_000, text: "I saw Mrs Carter on 9 November." },
  { startMs: 6_500, endMs: 9_000, text: "Her landlord keeps the deposit." },
  { startMs: 9_600, endMs: 12_000, text: "It is £1,050." },
];

describe("a listener that stops at a long pause", () => {
  it("gets the talk in pieces cut inside its long pauses, and nothing after one is lost", async () => {
    const t = talk(SAID, 14_000);
    expect(await t.run("en")).toBe(14_000);
    expect(t.lines.map((l) => l.text)).toEqual(SAID.map((s) => s.text));
    expect(t.lines.map((l) => l.startMs)).toEqual(SAID.map((s) => s.startMs));
    expect(t.heard.map((h) => [h.from, h.to])).toEqual([
      [0, 5_250],
      [5_250, 14_000],
    ]);
  });

  it("one that does not stop there keeps its whole slices", async () => {
    const t = talk(SAID, 14_000, { stops: false });
    await t.run("en");
    expect(t.heard).toHaveLength(1);
  });
});

describe("the language of a talk", () => {
  it("is asked of the small model first and settled by two slices in a row; one it is not sure of does not count", async () => {
    const t = talk(SAID, 14_000, { tongue: [{ language: "de", sure: false }, { language: "en", sure: true }] });
    await t.run(null);
    expect(t.heard.map((h) => h.language)).toEqual(["de", "en"]);
    expect(t.language()).toBe("en");
  });

  it("is not settled by the same stretch of sound heard twice", async () => {
    const long: Said[] = [
      { startMs: 500, endMs: 4_000, text: "Ich habe Frau Krüger gesehen." },
      { startMs: 6_500, endMs: 9_000, text: "She keeps the deposit." },
      { startMs: 33_000, endMs: 36_000, text: "It is £1,050." },
      { startMs: 62_000, endMs: 65_000, text: "The letter goes out on Monday." },
    ];
    const t = talk(long, 70_000, { tongue: [{ language: "de", sure: true }, { language: "de", sure: true }, { language: "en", sure: true }, { language: "en", sure: true }, { language: "en", sure: true }] });
    await t.run(null);
    expect(t.language()).toBe("en");
  });
});
