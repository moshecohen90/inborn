import { describe, expect, it, vi } from "vitest";
import type { NewRecording, NotesDraft, Recording, RecordingNotes, RecordingPaper, RecordingStore, TranscriptLine } from "@inborn/core";
import type { AudioSlice, RecorderState } from "../../modules/recorder";
import type { Heard } from "./scribe";
import { RecordingsService, WriterStopped, type RecordingsDeps } from "./service";

const MIN = 60_000;
const after = (signal: AbortSignal | undefined, ms = 0) => new Promise<void>((r) => (signal?.aborted ? r() : (setTimeout(r, ms), signal?.addEventListener("abort", () => r(), { once: true }))));

class MemoryStore implements RecordingStore {
  rows = new Map<string, Recording>();
  text = new Map<string, TranscriptLine[]>();
  written = new Map<string, RecordingNotes>();
  drafts = new Map<string, NotesDraft>();
  sheets: RecordingPaper[] = [];
  list = async () => [...this.rows.values()].sort((a, b) => b.createdAt - a.createdAt).map((r) => this.shown(r));
  get = async (id: string) => (this.rows.has(id) ? this.shown(this.rows.get(id)!) : null);
  private shown = (r: Recording): Recording => ({ ...r, notesMs: this.written.get(r.id)?.coveredMs ?? null });
  add = async (r: NewRecording) => void this.rows.set(r.id, { ...r, notesMs: null });
  patch: RecordingStore["patch"] = async (id, p) => void (this.rows.has(id) && this.rows.set(id, { ...this.rows.get(id)!, ...p }));
  remove = async (id: string) => void [this.rows, this.text, this.written, this.drafts].forEach((m) => m.delete(id));
  lines = async (id: string) => this.text.get(id) ?? [];
  lastLine = async (id: string) => this.text.get(id)?.at(-1) ?? null;
  commitLines: RecordingStore["commitLines"] = async (id, lines, transcribedMs, language) => {
    const r = this.rows.get(id);
    if (!r) throw new Error("no such recording");
    this.text.set(id, [...(this.text.get(id) ?? []), ...lines]);
    this.rows.set(id, { ...r, transcribedMs, language: r.language ?? language });
  };
  clearLines = async (id: string) => {
    [this.text, this.written, this.drafts].forEach((m) => m.delete(id));
    await this.patch(id, { transcribedMs: 0 });
  };
  editLine = async () => undefined;
  notes = async (id: string) => this.written.get(id) ?? null;
  putNotes = async (n: RecordingNotes) => {
    this.written.set(n.recordingId, n);
    this.drafts.delete(n.recordingId);
  };
  putItems = async () => undefined;
  dropNotes = async (id: string) => void [this.written, this.drafts].forEach((m) => m.delete(id));
  draft = async (id: string) => this.drafts.get(id) ?? null;
  putDraft = async (id: string, d: NotesDraft) => void this.drafts.set(id, d);
  papers = async (id: string) => this.sheets.filter((p) => p.recordingId === id);
  addPaper = async (p: RecordingPaper) => void this.sheets.push(p);
  removePaper = async () => undefined;
  search = async () => [];
}

const IDLE: RecorderState = { state: "idle", path: null, durationMs: 0, silenced: false, endedBy: null };

/** A phone in memory: files are lengths, a slice is half a minute, and what is heard names the second it starts at. */
function phone(over: { tier?: "free" | "pro"; model?: string | null } = {}) {
  const store = new MemoryStore();
  const disk = new Map<string, number>();
  let mic: RecorderState = IDLE;
  let listen: Parameters<RecordingsDeps["onMic"]>[0] | null = null;
  const log: string[] = [];
  const world = { tier: over.tier ?? "free", model: over.model === undefined ? "fast" : over.model, busy: false, now: 1000, loadedEars: false, hearMs: 0, hearing: 0, failHear: false, answer: async (_s: AbortSignal): Promise<string> => NOTES };
  const deps: RecordingsDeps = {
    store,
    mic: {
      state: () => mic,
      start: async (path) => {
        disk.set(path, 0);
        mic = { ...IDLE, state: "recording", path };
      },
      pause: () => void (mic = { ...mic, state: "paused" }),
      resume: () => void (mic = { ...mic, state: "recording" }),
      stop: async () => {
        const was = mic;
        mic = IDLE;
        return { ...was, state: "idle" };
      },
      setWorking: async (on) => {
        log.push(on ? "awake" : "asleep");
        return true;
      },
      repair: async (p) => disk.get(p) ?? 0,
      slice: async (p, from, _min, max, last, out): Promise<AudioSlice | null> => {
        const left = (disk.get(p) ?? 0) - from;
        if (left <= 0 || (left < max && !last)) return null;
        disk.set(out, Math.min(left, max));
        return { endMs: from + Math.min(left, max), peakDb: -20, floorDb: -60 };
      },
      peaks: async () => [0.5],
      compress: async (wav, m4a) => void disk.set(m4a, disk.get(wav)!),
      importMedia: async (from, to) => {
        const ms = disk.get(from);
        if (ms === undefined) throw Object.assign(new Error("no audio"), { code: "ERR_NO_AUDIO" });
        disk.set(to, ms);
        return ms;
      },
      cancelImport: () => undefined,
    },
    onMic: (l) => {
      listen = l;
      return () => void (listen = null);
    },
    ears: {
      speech: async () => [{ startMs: 0, endMs: 5000 }],
      hear: async (_p, language, speech, signal): Promise<Heard> => {
        world.loadedEars = true;
        world.hearing++;
        await after(signal, world.hearMs);
        world.hearing--;
        if (signal.aborted) throw new Error("stopped");
        if (world.failHear) throw new Error("engine");
        return { segments: [{ text: ` Sentence ${log.push("hear")} was said.`, startMs: 0, endMs: 4000 }], speech, language: language ?? "en" };
      },
      free: async () => {
        await vi.waitFor(() => expect(world.hearing).toBe(0));
        world.loadedEars = false;
      },
    },
    files: {
      path: (n) => `/r/${n}`,
      temp: (n) => `/t/${n}`,
      size: (n) => disk.get(`/r/${n}`) ?? 0,
      exists: (n) => disk.has(`/r/${n}`),
      remove: (n) => void disk.delete(`/r/${n}`),
      removeTemp: (n) => void disk.delete(`/t/${n}`),
      names: () => [...disk.keys()].filter((k) => k.startsWith("/r/")).map((k) => k.slice(3)),
    },
    writer: {
      model: () => world.model,
      busy: () => world.busy,
      release: async () => void log.push("release"),
      complete: async (_m, _s, _n, signal) => {
        expect(world.loadedEars).toBe(false);
        log.push("write");
        return world.answer(signal);
      },
    },
    tier: () => world.tier,
    words: () => ({ channel: "", recording: "", paused: "", working: "", pause: "", resume: "", stop: "" }),
    dateTitle: (at) => `at ${at}`,
    now: () => world.now++,
  };
  const make = () => new RecordingsService(deps);
  const service = make();
  return {
    store,
    disk,
    world,
    log,
    service,
    make,
    /** The microphone keeps `ms` more. */
    speak(ms: number) {
      const at = (disk.get(mic.path!) ?? 0) + ms;
      disk.set(mic.path!, at);
      mic = { ...mic, durationMs: at };
      listen?.level(at);
    },
    /** The phone ends the recording by itself, or the notification's Stop button does. */
    ends(endedBy: RecorderState["endedBy"]) {
      const was = mic;
      mic = IDLE;
      listen?.state({ ...was, state: "idle", endedBy });
    },
    async up(s = service) {
      await s.load();
      await s.open();
    },
    quiet: (s = service) => vi.waitFor(() => expect([s.getState().work, log.at(-1)]).toEqual([null, "asleep"]), { timeout: 3000 }),
  };
}

const NOTES = JSON.stringify({ title: "Boiler visit", summary: "The boiler was discussed.", items: [{ kind: "task", text: "Call the plumber", source: 1 }], tasks: [], decisions: [], facts: [], questions: [] });

describe("RecordingsService", () => {
  it("records, writes while the microphone is open, then notes, then keeps only the small file", async () => {
    const p = phone();
    await p.up();
    const id = await p.service.start();
    expect(p.service.getState().live?.id).toBe(id);
    p.speak(30_000);
    await vi.waitFor(() => expect(p.store.rows.get(id)!.transcribedMs).toBe(29_000));
    expect(p.log).not.toContain("write");
    p.speak(15_000);
    await p.service.stop();
    await p.quiet();
    expect(p.store.rows.get(id)).toMatchObject({ stage: "ready", durationMs: 45_000, transcribedMs: 45_000, audio: `${id}.m4a`, language: "en", titleSource: "written" });
    expect(p.store.text.get(id)).toHaveLength(2);
    expect(p.store.written.get(id)).toMatchObject({ coveredMs: 45_000, modelId: "fast" });
    expect([...p.disk.keys()]).toEqual([`/r/${id}.m4a`]);
    expect(p.world.loadedEars).toBe(false);
  });

  it("goes on after the app was killed, without hearing a slice twice", async () => {
    const p = phone();
    await p.up();
    const id = await p.service.start();
    p.speak(30_000);
    await vi.waitFor(() => expect(p.store.rows.get(id)!.transcribedMs).toBe(29_000));
    p.disk.set(`/r/${id}.wav`, 70_000);
    p.disk.set("/r/orphan.wav", 5);
    await p.service.stop();
    p.store.rows.set(id, { ...p.store.rows.get(id)!, stage: "recording", durationMs: 0 });
    p.disk.set(`/r/${id}.wav`, 70_000);
    await p.service.close();
    p.store.rows.set(id, { ...p.store.rows.get(id)!, stage: "recording", durationMs: 0, transcribedMs: 29_000, audio: `${id}.wav` });
    p.store.text.set(id, p.store.text.get(id)!.slice(0, 1));

    const next = p.make();
    await p.up(next);
    await p.quiet(next);
    expect(p.store.rows.get(id)).toMatchObject({ stage: "ready", durationMs: 70_000, transcribedMs: 70_000 });
    expect(p.store.text.get(id)).toHaveLength(3);
    expect(p.disk.has("/r/orphan.wav")).toBe(false);
  });

  it("writes half an hour of a long recording for free and the rest once Premium is bought", async () => {
    const p = phone();
    await p.up();
    p.disk.set("content://talk", 70 * MIN);
    const id = await p.service.importFile("content://talk", "Lecture 4.mp3");
    await p.quiet();
    const free = p.store.rows.get(id)!;
    expect(free).toMatchObject({ title: "Boiler visit", stage: "ready", durationMs: 70 * MIN });
    expect(free.transcribedMs).toBeGreaterThanOrEqual(30 * MIN);
    expect(free.transcribedMs).toBeLessThan(31 * MIN);
    p.world.tier = "pro";
    p.service.look();
    await vi.waitFor(() => expect(p.store.rows.get(id)!.transcribedMs).toBe(70 * MIN), { timeout: 3000 });
    await p.quiet();
    expect(p.store.written.get(id)!.coveredMs).toBe(70 * MIN);
    expect([...p.disk.keys()].filter((k) => k !== "content://talk")).toEqual([`/r/${id}.m4a`]);
  });

  it("gives the phone to a chat answer in either step and takes up the work where it was", async () => {
    const p = phone();
    await p.up();
    p.disk.set("content://a", 5 * MIN);
    p.world.hearMs = 20;
    const id = await p.service.importFile("content://a", "a.mp3");
    await vi.waitFor(() => expect(p.store.rows.get(id)!.transcribedMs).toBeGreaterThan(0));
    p.world.busy = true;
    await p.service.yieldToChat();
    expect(p.world.loadedEars).toBe(false);
    await vi.waitFor(() => expect(p.service.getState().work).toBeNull());
    const reached = p.store.rows.get(id)!.transcribedMs;
    p.service.poke();
    await after(undefined, 60);
    expect(p.store.rows.get(id)!.transcribedMs).toBe(reached);
    expect(p.service.getState().held.size).toBe(0);

    p.world.busy = false;
    p.world.hearMs = 0;
    let stopped = false;
    p.world.answer = async (signal) => {
      await after(signal, 60_000);
      stopped = signal.aborted;
      return "";
    };
    p.service.poke();
    await vi.waitFor(() => expect(p.service.getState().work?.step).toBe("notes"), { timeout: 3000 });
    p.world.busy = true;
    await p.service.yieldToChat();
    await vi.waitFor(() => expect(p.service.getState().work).toBeNull());
    expect(stopped).toBe(true);
    p.world.busy = false;
    p.world.answer = async () => NOTES;
    p.service.poke();
    await p.quiet();
    expect(p.store.written.has(id)).toBe(true);
    expect(p.store.text.get(id)!.map((l) => l.no)).toEqual(p.store.text.get(id)!.map((_, i) => i + 1));
  });

  it("does not try a failure again until the app comes back to the front", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const p = phone();
    await p.up();
    p.world.failHear = true;
    p.disk.set("content://a", 40_000);
    const id = await p.service.importFile("content://a", "a.mp3");
    await p.quiet();
    expect(p.service.getState().held.has(id)).toBe(true);
    p.world.failHear = false;
    p.service.poke();
    await after(undefined, 20);
    expect(p.store.rows.get(id)!.transcribedMs).toBe(0);
    p.service.look();
    await vi.waitFor(() => expect(p.store.written.has(id)).toBe(true));
    warn.mockRestore();
  });

  it("holds notes the phone cut short, without a warning", async () => {
    const warn = vi.spyOn(console, "warn");
    const p = phone();
    await p.up();
    p.world.answer = async () => {
      throw new WriterStopped("hot");
    };
    p.disk.set("content://a", 10_000);
    const id = await p.service.importFile("content://a", "a.mp3");
    await p.quiet();
    expect(p.service.getState().held.has(id)).toBe(true);
    expect(p.store.rows.get(id)!.stage).toBe("ready");
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("keeps the transcript without a language model and writes the notes when one arrives", async () => {
    const p = phone({ model: null });
    await p.up();
    p.disk.set("content://a", 10_000);
    const id = await p.service.importFile("content://a", "a.mp3");
    await p.quiet();
    expect(p.store.rows.get(id)!.stage).toBe("ready");
    expect(p.store.written.has(id)).toBe(false);
    p.world.model = "fast";
    p.service.poke();
    await vi.waitFor(() => expect(p.store.written.has(id)).toBe(true));
  });

  it("says why a recording ended by itself and still writes it out", async () => {
    const p = phone();
    await p.up();
    const id = await p.service.start();
    p.speak(12_000);
    p.ends("space");
    expect(p.service.getState()).toMatchObject({ live: null, cutShort: { id, reason: "space" } });
    await p.quiet();
    expect(p.store.rows.get(id)).toMatchObject({ stage: "ready", durationMs: 12_000, transcribedMs: 12_000 });
  });

  it("removes a recording while it is being written out", async () => {
    const p = phone();
    await p.up();
    p.world.hearMs = 30;
    p.disk.set("content://a", 5 * MIN);
    const id = await p.service.importFile("content://a", "a.mp3");
    await vi.waitFor(() => expect(p.service.getState().work?.id).toBe(id));
    await p.service.remove(id);
    await p.quiet();
    expect(p.store.rows.size).toBe(0);
    expect(p.store.text.get(id)).toBeUndefined();
    expect([...p.disk.keys()]).toEqual(["content://a"]);
  });

  it("writes everything again in the language the user picked", async () => {
    const p = phone();
    await p.up();
    p.disk.set("content://a", 60_000);
    const id = await p.service.importFile("content://a", "a.mp3");
    await p.quiet();
    await p.service.rewrite(id, "de");
    await vi.waitFor(() => expect(p.store.written.get(id)?.coveredMs).toBe(60_000));
    expect(p.store.rows.get(id)).toMatchObject({ language: "de", stage: "ready", audio: `${id}.m4a` });
    expect(p.store.text.get(id)).toHaveLength(3);
  });
});
