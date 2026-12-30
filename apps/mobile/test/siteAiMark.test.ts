import { describe, expect, it } from "vitest";
import { exportChat, exportRecording, type RecordingExportInput, type RecordingFormat } from "@inborn/core";
import { join } from "node:path";

/** The site's page "Was this file written by AI?" reads files the app itself writes. */
const site = join(__dirname, "../../site/public/mark.js");
const look = async (name: string, body: string | Uint8Array): Promise<string> => {
  const { look: read } = (await import(/* @vite-ignore */ site)) as { look: (name: string, bytes: Uint8Array) => Promise<string> };
  return read(name, typeof body === "string" ? new TextEncoder().encode(body) : body);
};

const talk: RecordingExportInput = {
  recording: { title: 'Hart <v> "Nowak"', createdAt: Date.UTC(2026, 11, 24, 9), durationMs: 60_000, origin: "mic", language: "en" },
  notes: { items: [{ id: "1", kind: "task", text: "Ask for the settlement offer.", lines: [1] }] },
  lines: [{ no: 1, startMs: 0, endMs: 4000, text: "She wants to settle." }],
  words: { tasks: "To do", decisions: "Decided", dates: "Dates", points: "Worth knowing", transcript: "What was said", aiNotice: "Written by AI.", page: (n) => `p. ${n}` },
};
const dictation: RecordingExportInput = { ...talk, recording: { ...talk.recording, origin: "dictation" }, notes: null };
const read = (o: RecordingExportInput, format: RecordingFormat) => {
  const f = exportRecording(o, format);
  return look(f.filename, f.body);
};

describe("the page that looks for the AI mark", () => {
  it("finds the mark in a chat, where the app's AI wrote the answers", async () => {
    const chat = exportChat({ id: "c", title: "Lease", createdAt: 0, updatedAt: 0, modelId: "writer" } as Parameters<typeof exportChat>[0], []);
    expect(await look(chat.filename, chat.body)).toBe("yes");
    expect(await look("old.md", "---\ntitle: Lease\nai_generated: true\n---\nText\n")).toBe("yes");
    expect(await look("mine.md", "---\ntitle: Lease\nai_generated: false\n---\nText\n")).toBe("no");
  });

  it("finds none in a conversation or a dictation, whose sentences the app only sorted", async () => {
    for (const o of [talk, dictation]) for (const format of ["docx", "html"] as const) expect(await read(o, format)).toBe("no");
  });

  it("does not take the words in the text for the mark", async () => {
    const quoted = { ...dictation, lines: [{ ...dictation.lines[0]!, text: 'name="digitalSourceType" content="trainedAlgorithmicMedia" DigitalSourceType' }] };
    expect(await read(quoted, "docx")).toBe("no");
    expect(await read(quoted, "html")).toBe("no");
    expect(await look("a.md", "Text\n---\ndigital_source_type: trainedAlgorithmicMedia\n---\n")).toBe("no");
  });

  it("says when it cannot read a file, and never calls that an answer", async () => {
    expect(await look("a.pdf", "x")).toBe("other");
    await expect(look("a.docx", "not a zip")).rejects.toThrow();
    const cut = exportRecording(talk, "docx").body as Uint8Array;
    await expect(look("a.docx", cut.slice(0, cut.length - 40))).rejects.toThrow();
  });
});
