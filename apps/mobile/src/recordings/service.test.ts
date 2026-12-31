import { describe, expect, it, vi } from "vitest";
import { FREE_DOCUMENTS, type FormId, type NewRecording, type NotesDraft, type Recording, type RecordingForm, type RecordingNotes, type RecordingPaper, type RecordingStore, type TranscriptLine } from "@inborn/core";
import type { AudioSlice, RecorderState } from "../../modules/recorder";
import type { Heard } from "./scribe";
import { RecordingsService, WriterStopped, type Example, type RecordingsDeps } from "./service";

const MIN = 60_000;
const after = (signal: AbortSignal | undefined, ms = 0) => new Promise<void>((r) => (signal?.aborted ? r() : (setTimeout(r, ms), signal?.addEventListener("abort", () => r(), { once: true }))));

class MemoryStore implements RecordingStore {
  rows = new Map<string, Recording>();
  text = new Map<string, TranscriptLine[]>();
  written = new Map<string, RecordingNotes>();
  drafts = new Map<string, NotesDraft>();
  filled: RecordingForm[] = [];
  sheets: RecordingPaper[] = [];
  facts = new Map<string, string>();
  list = async () => [...this.rows.values()].sort((a, b) => b.createdAt - a.createdAt).map((r) => this.shown(r));
  get = async (id: string) => (this.rows.has(id) ? this.shown(this.rows.get(id)!) : null);
  private shown = (r: Recording): Recording => ({
    ...r,
    formDue: this.filled.findLast((f) => f.recordingId === r.id && f.coveredMs < r.transcribedMs)?.form ?? null,
    forms: this.filled.filter((f) => f.recordingId === r.id && f.coveredMs > 0).map((f) => f.form),
    notesMs: this.written.get(r.id)?.coveredMs ?? null,
    openTasks: this.written.get(r.id)?.items.filter((i) => i.kind === "task" && !i.done && !i.gone).length ?? 0,
  });
  add = async (r: NewRecording) => void this.rows.set(r.id, { ...r, notesMs: null, openTasks: 0, formDue: null, forms: [] });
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
  clearLines: RecordingStore["clearLines"] = async (id, language) => {
    [this.text, this.written, this.drafts].forEach((m) => m.delete(id));
    this.filled = this.filled.map((f) => (f.recordingId === id ? { ...f, items: [], coveredMs: 0 } : f));
    await this.patch(id, { transcribedMs: 0, language, stage: "transcribing" });
  };
  retake: RecordingStore["retake"] = async (id, origin) => {
    [this.written, this.drafts].forEach((m) => m.delete(id));
    this.filled = origin === "mic" ? this.filled.filter((f) => f.recordingId !== id) : this.filled.map((f) => (f.recordingId === id ? { ...f, items: [], coveredMs: 0 } : f));
    this.text.set(id, (this.text.get(id) ?? []).map(({ clean, check: _, ...l }) => {
      const text = l.edited && clean ? clean : l.text;
      return { ...l, text, ...(l.edited && origin === "dictation" ? { clean: text } : {}) };
    }));
    this.rows.set(id, { ...this.rows.get(id)!, origin, correctedAt: undefined });
  };
  editLine: RecordingStore["editLine"] = async (id, no, text, column = "text", at) => {
    this.text.set(id, this.text.get(id)!.map((l) => (l.no === no ? { ...l, [column]: text, check: undefined, edited: true } : l)));
    if (column === "text") this.rows.set(id, { ...this.rows.get(id)!, correctedAt: at });
  };
  putClean: RecordingStore["putClean"] = async (id, clean) =>
    void this.text.set(id, this.text.get(id)!.map((l) => {
      const c = clean.find((x) => x.no === l.no);
      return c && !l.edited ? { ...l, clean: c.text, check: c.check } : l;
    }));
  forms = async (id: string) => this.filled.filter((f) => f.recordingId === id);
  putForm = async (form: RecordingForm) => {
    const at = this.filled.findIndex((f) => f.recordingId === form.recordingId && f.form === form.form);
    this.filled = at < 0 ? [...this.filled, form] : this.filled.with(at, form);
  };
  dropForm: RecordingStore["dropForm"] = async (id, form) => void (this.filled = this.filled.filter((f) => f.recordingId !== id || f.form !== form));
  notes = async (id: string) => this.written.get(id) ?? null;
  putNotes = async (n: RecordingNotes) => {
    this.written.set(n.recordingId, n);
    this.drafts.delete(n.recordingId);
  };
  putItems: RecordingStore["putItems"] = async (id, items) => void this.written.set(id, { ...this.written.get(id)!, items: [...items] });
  renewNotes = async (id: string) => {
    if (this.written.has(id)) this.written.set(id, { ...this.written.get(id)!, coveredMs: 0 });
    this.drafts.delete(id);
  };
  draft = async (id: string) => this.drafts.get(id) ?? null;
  putDraft = async (id: string, d: NotesDraft) => void this.drafts.set(id, d);
  papers = async (id: string) => this.sheets.filter((p) => p.recordingId === id);
  addPages: RecordingStore["addPages"] = async (id, { papers, lines, durationMs, bytes }, fresh) => {
    if (fresh) await this.add(fresh);
    const r = this.rows.get(id);
    if (!r) throw new Error("no such recording");
    this.sheets.push(...papers);
    this.text.set(id, [...(this.text.get(id) ?? []), ...lines]);
    this.rows.set(id, { ...r, durationMs, transcribedMs: durationMs, sizeBytes: r.sizeBytes + bytes });
  };
  renameFolder: RecordingStore["renameFolder"] = async (from, to) => this.rows.forEach((r) => void (r.folder === from && this.rows.set(r.id, { ...r, folder: to })));
  state: RecordingStore["state"] = async (key) => this.facts.get(key) ?? null;
  putState: RecordingStore["putState"] = async (key, value) => void this.facts.set(key, value);
  search: RecordingStore["search"] = async ([term]) =>
    [...this.text].flatMap(([recordingId, lines]) => lines.filter((l) => `${l.text} ${l.clean ?? ""}`.toLowerCase().includes(term!.toLowerCase())).map((line) => ({ recordingId, line })));
}

const IDLE: RecorderState = { state: "idle", path: null, durationMs: 0, silenced: false, endedBy: null };

/** A phone in memory: files are lengths, a slice is half a minute, and what is heard names the second it starts at. */
function phone(over: { tier?: "free" | "pro"; model?: string | null; slow?: boolean } = {}) {
  const store = new MemoryStore();
  const disk = new Map<string, number>();
  let mic: RecorderState = IDLE;
  let listen: Parameters<RecordingsDeps["onMic"]>[0] | null = null;
  const log: string[] = [];
  const world = { tier: over.tier ?? "free", model: over.model === undefined ? "fast" : over.model, busy: false, now: 1000, loadedEars: false, hearMs: 0, hearing: 0, failHear: false, unreadable: new Set<string>(), decoding: 0, decode: async (): Promise<void> => undefined, peaks: async (): Promise<void> => undefined, says: null as string[] | null, speaks: "en", asked: [] as string[], answer: async (_s: AbortSignal, _keys?: string[]): Promise<string> => sorts(_s, _keys) };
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
      repair: async (p) => {
        if (world.unreadable.has(p)) throw new Error("the file could not be opened");
        return disk.get(p) ?? 0;
      },
      slice: async (p, from, _min, max, last, out): Promise<AudioSlice | null> => {
        const left = (disk.get(p) ?? 0) - from;
        if (left <= 0 || (left < max && !last)) return null;
        disk.set(out, Math.min(left, max));
        return { endMs: from + Math.min(left, max), peakDb: -20 };
      },
      peaks: async () => (await world.peaks(), [0.5]),
      compress: async (wav, m4a) => void disk.set(m4a, disk.get(wav)!),
      importMedia: async (from, to) => {
        const ms = disk.get(from);
        if (ms === undefined || world.unreadable.has(from)) throw Object.assign(new Error("no audio"), { code: "ERR_NO_AUDIO" });
        disk.set(to, ms);
        return ms;
      },
      cancelImport: () => undefined,
      decode: async (from, to) => {
        world.decoding++;
        try {
          const ms = disk.get(from);
          if (ms === undefined || world.unreadable.has(from)) throw Object.assign(new Error("no audio"), { code: "ERR_NO_AUDIO" });
          await world.decode();
          disk.set(to, ms);
          return ms;
        } finally {
          world.decoding--;
        }
      },
      cancelDecode: () => void log.push("cancel decode"),
    },
    onMic: (l) => {
      listen = l;
      return () => void (listen = null);
    },
    ears: {
      speech: async () => [{ startMs: 0, endMs: 5000 }],
      tongue: async () => null,
      stopsAtPauses: () => false,
      hear: async (_p, language, speech, signal): Promise<Heard> => {
        world.loadedEars = true;
        world.hearing++;
        await after(signal, world.hearMs);
        world.hearing--;
        if (signal.aborted) throw new Error("stopped");
        if (world.failHear) throw new Error("engine");
        const text = world.says?.shift() ?? ` Sentence ${log.push("hear")} was said.`;
        return { segments: [{ text, startMs: 0, endMs: 4000 }], speech, language: language ?? world.speaks };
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
      adopt: async (uri, n) => {
        if (world.unreadable.has(uri)) throw new Error("the file could not be read");
        disk.set(`/r/${n}`, disk.get(uri) ?? 7);
      },
      remove: (n) => void disk.delete(`/r/${n}`),
      removeTemp: (n) => void disk.delete(`/t/${n}`),
      dropShared: (id) => void log.push(`drop shared ${id}`),
      names: () => [...disk.keys()].filter((k) => k.startsWith("/r/")).map((k) => k.slice(3)),
      tempNames: () => [...disk.keys()].filter((k) => k.startsWith("/t/")).map((k) => k.slice(3)),
      madeAt: () => 500,
    },
    writer: {
      model: () => world.model,
      slow: () => !!over.slow,
      busy: () => world.busy,
      release: async () => void log.push("release"),
      complete: async (m, schema, _n, signal) => {
        expect(world.loadedEars).toBe(false);
        world.asked.push(m.map((x) => x.content).join("\n"));
        log.push("write");
        return world.answer(signal, schema.required as string[]);
      },
    },
    tier: () => world.tier,
    words: () => ({ channel: "", recording: "", paused: "", working: "", pause: "", resume: "", stop: "" }),
    dateTitle: (at) => `at ${at}`,
    inTheirScript: (text) => text.replaceAll("约", "約").replaceAll("议", "議"),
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
    ends(endedBy: RecorderState["endedBy"], silencedMs = 0) {
      const was = { ...mic, silencedMs };
      mic = IDLE;
      listen?.state({ ...was, state: "idle", endedBy });
    },
    /** A sound file taken in that is known to be a conversation. */
    async opened(uri: string, name: string, folder?: string) {
      const add = store.add;
      store.add = (r) => add({ ...r, origin: "mic" });
      const id = await service.importAudio(uri, name, folder);
      store.add = add;
      return id;
    },
    /** The notification's Stop button while something is being written. */
    stopWork: () => listen?.stopWork(),
    async up(s = service) {
      await s.load();
      await s.open();
    },
    quiet: (s = service) => vi.waitFor(() => expect([s.getState().work, log.at(-1)]).toEqual([null, "asleep"]), { timeout: 3000 }),
  };
}

/** The writer's replies in turn: a kind for each line it is asked about, or a title. */
const kinds = (named: Record<number, string>, title = "Two things") => async (_s: AbortSignal, keys: string[] = []) =>
  JSON.stringify(keys[0] === "title" ? { title } : Object.fromEntries(keys.map((k) => [k, named[Number.parseInt(k, 10)] ?? "talk"])));
const sorts = kinds({}, "Boiler visit");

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
    await p.store.putState("gift", "an earlier one");
    await p.up();
    p.disk.set("content://talk", 70 * MIN);
    const id = await p.opened("content://talk", "Lecture 4.mp3");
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

  it.each([
    ["just past the free half hour", "an earlier one", 32 * MIN],
    ["longer than the half hour, given whole", null, 40 * MIN],
  ])("writes the end of a recording that stops while it is still being heard: %s", async (_, gift, length) => {
    const p = phone();
    if (gift) await p.store.putState("gift", gift);
    await p.up();
    const id = await p.service.start();
    p.speak(10 * MIN);
    await vi.waitFor(() => expect(p.store.rows.get(id)!.transcribedMs).toBeGreaterThan(9 * MIN));
    p.world.hearMs = 5;
    p.speak(length - 10 * MIN);
    await vi.waitFor(() => expect(p.store.rows.get(id)!.transcribedMs).toBeGreaterThan(11 * MIN));
    /* The phone takes its time over the peaks, and the list is read again meanwhile. */
    let measured = () => undefined as void;
    p.world.peaks = () => new Promise<void>((resolve) => (measured = resolve));
    const stopped = p.service.stop();
    await p.service.rename(id, "Call with the landlord");
    await after(new AbortController().signal, 30);
    measured();
    await stopped;
    await p.quiet();
    expect(p.store.rows.get(id)).toMatchObject({ stage: "ready", durationMs: length, transcribedMs: length });
    const lines = p.store.text.get(id)!;
    expect(lines.at(-1)!.startMs).toBeGreaterThan(length - MIN);
  });

  it("gives the phone to a chat answer in either step and takes up the work where it was", async () => {
    const p = phone();
    await p.up();
    p.disk.set("content://a", 5 * MIN);
    p.world.hearMs = 20;
    const id = await p.opened("content://a", "a.mp3");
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
    p.world.answer = sorts;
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
    const id = await p.opened("content://a", "a.mp3");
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
    const id = await p.opened("content://a", "a.mp3");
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
    const id = await p.opened("content://a", "a.mp3");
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

  it("says so when the notes need more than a few minutes on this phone", async () => {
    const slow = async (msPerLook: number) => {
      const p = phone();
      await p.up();
      const seen: unknown[] = [];
      p.service.subscribe(() => {
        const w = p.service.getState().work;
        if (w?.step === "notes" && w.share > 0) seen.push(w.slow);
      });
      p.world.model = "writer";
      p.world.answer = async () => JSON.stringify({ tasks: [], dates: [], decisions: [] });
      let at = 0;
      const clock = vi.spyOn(Date, "now").mockImplementation(() => (at += msPerLook));
      try {
        await p.service.addPaper([{ kind: "file", name: "lease.txt", uri: "file:///tmp/lease.txt", pages: [Array.from({ length: 60 }, (_, i) => `Clause ${i + 1} says what the tenant has to do.`).join("\n\n")] }], "en");
        await p.quiet();
      } finally {
        clock.mockRestore();
      }
      return seen;
    };
    expect(await slow(400_000)).toContain(true);
    expect(await slow(1_000)).not.toContain(true);
  });

  it("removes a recording while it is being written out", async () => {
    const p = phone();
    await p.up();
    p.world.hearMs = 30;
    p.disk.set("content://a", 5 * MIN);
    const id = await p.opened("content://a", "a.mp3");
    await vi.waitFor(() => expect(p.service.getState().work?.id).toBe(id));
    await p.service.remove(id);
    await p.quiet();
    expect(p.store.rows.size).toBe(0);
    expect(p.log).toContain(`drop shared ${id}`);
    expect(p.store.text.get(id)).toBeUndefined();
    expect([...p.disk.keys()]).toEqual(["content://a"]);
  });

  it("writes everything again in the language the user picked", async () => {
    const p = phone();
    await p.up();
    p.disk.set("content://a", 60_000);
    const id = await p.opened("content://a", "a.mp3");
    await p.quiet();
    await p.service.rewrite(id, "de");
    await vi.waitFor(() => expect(p.store.written.get(id)?.coveredMs).toBe(60_000));
    expect(p.store.rows.get(id)).toMatchObject({ language: "de", stage: "ready", audio: `${id}.m4a` });
    expect(p.store.text.get(id)).toHaveLength(3);
  });

  it("remembers which recording the better listener was fetched for, until that one is written out again", async () => {
    const p = phone();
    await p.up();
    p.disk.set("content://a", 60_000);
    const id = await p.opened("content://a", "a.mp3");
    await p.quiet();
    await p.service.wantsBetter(id);
    const next = p.make();
    await p.up(next);
    expect(next.getState().better).toBe(id);
    await next.rewrite(id, "en");
    expect(next.getState().better).toBeNull();
    const last = p.make();
    await last.load();
    expect(last.getState().better).toBeNull();
  });

  it("keeps the gift when the file could not be taken in", async () => {
    const p = phone();
    await p.up();
    p.disk.set("content://a", 40 * MIN);
    p.world.unreadable.add("content://a");
    await expect(p.service.importAudio("content://a", "a.mp3")).rejects.toThrow();
    expect([p.service.getState().gift, p.store.facts.get("gift")]).toEqual([null, undefined]);
  });

  it("gives the first long recording whole, and no second one after it was deleted", async () => {
    const p = phone();
    await p.up();
    const first = await p.service.start();
    p.speak(40 * MIN);
    await p.service.stop();
    await p.quiet();
    expect(p.store.rows.get(first)!.transcribedMs).toBe(40 * MIN);
    expect([p.service.getState().gift, p.service.tierOf(first), p.service.tierOf("other")]).toEqual([first, "pro", "free"]);
    await p.service.remove(first);
    p.disk.set("content://b", 40 * MIN);
    const second = await p.opened("content://b", "b.mp3");
    await p.quiet();
    expect(p.store.rows.get(second)!.transcribedMs).toBeLessThan(31 * MIN);
  });

  it("keeps a letter as an item, and writes its notes again when a page is added", async () => {
    const p = phone({ tier: "free" });
    await p.up();
    p.world.answer = async () => JSON.stringify({ tasks: [3], dates: [3], decisions: [] });
    const id = await p.service.addPaper([{ kind: "photo", name: "Page 1", uri: "file:///tmp/one.JPG?x=1", pages: ["Dear customer,\n\nWater bill reminder\n\nPlease pay 84.20 by 3 March."] }], "en");
    await p.quiet();
    expect(p.store.rows.get(id)).toMatchObject({ origin: "paper", audio: null, stage: "ready", title: "Water bill reminder", durationMs: 5000, transcribedMs: 5000, sizeBytes: 7 });
    expect(p.world.asked[0]).toContain("You read a letter or document");
    expect(p.store.written.get(id)!.items).toMatchObject([{ kind: "task", text: "", lines: [3] }]);
    expect((await p.service.read(id)).notes!.items[0]!.text).toBe("Please pay 84.20 by 3 March.");
    await p.service.addPages(id, [{ kind: "photo", name: "Page 2", uri: "file:///tmp/two.jpg", pages: ["A late payment costs 5.00 more."] }]);
    await vi.waitFor(() => expect(p.store.written.get(id)!.coveredMs).toBe(10_000));
    expect(p.store.text.get(id)!.map((l) => [l.no, l.startMs])).toEqual([[1, 0], [2, 1], [3, 2], [4, 5000]]);
    const { papers } = await p.service.read(id);
    expect(papers.map((x) => [x.name, x.file.split(".")[1]])).toEqual([["Page 1", "jpg"], ["Page 2", "jpg"]]);
    expect(papers.map((x) => [x.firstPage, x.pages])).toEqual([[1, 1], [2, 1]]);
    await p.service.rewrite(id, "de");
    expect(p.store.text.get(id)).toHaveLength(4);
    await p.service.remove(id);
    expect([...p.disk.keys()]).toEqual([]);
  });

  it("on a slow phone writes notes only when somebody asks, and remembers that they did", async () => {
    const p = phone({ slow: true });
    await p.up();
    p.disk.set("content://visit", 40_000);
    const id = (await p.opened("content://visit", "visit.m4a"))!;
    await p.quiet();
    expect([p.store.rows.get(id)!.stage, p.world.asked.length]).toEqual(["ready", 0]);
    p.world.busy = true;
    await p.service.writeNow(id);
    await p.service.close();
    const later = p.make();
    await later.load();
    expect([...later.getState().asked]).toEqual([id]);
    p.world.busy = false;
    await later.open();
    await p.quiet(later);
    expect(p.store.written.has(id)).toBe(true);
  });

  it("puts what the writer wrote into the reader's characters and closes up its numbers", async () => {
    const p = phone();
    await p.up();
    p.world.answer = kinds({ 1: "date" }, "租约争议");
    p.world.speaks = "zh";
    p.world.says = ["租约在9月30日結束。押金36,000元。"];
    p.disk.set("content://lease", 40_000);
    const id = (await p.opened("content://lease", "IMG_1.m4a"))!;
    await p.quiet();
    expect(p.store.rows.get(id)!.title).toBe("租約争議");
    expect((await p.service.read(id)).notes!.items[0]!.text).toMatch(/^租約在9月30日結束。/);
  });

  it("hears a file from outside at once, and makes nothing of it until somebody says what it is", async () => {
    const p = phone();
    await p.up();
    p.disk.set("content://a", 10_000);
    const id = (await p.service.importAudio("content://a", "a.mp3"))!;
    await p.quiet();
    expect([p.store.rows.get(id)!.transcribedMs, p.world.asked.length, p.store.written.has(id), p.store.text.get(id)![0]!.clean]).toEqual([10_000, 0, false, undefined]);
    await p.service.retake(id, "mic");
    await vi.waitFor(() => expect(p.store.written.get(id)?.coveredMs).toBe(10_000));
  });

  it("writes the document that was chosen for dictations when a file from outside turns out to be one", async () => {
    const p = phone();
    await p.up();
    p.world.says = ["Client is Anna Berg. She will send the lease."];
    p.disk.set("content://a", 10_000);
    const id = (await p.service.importAudio("content://a", "a.mp3"))!;
    await p.quiet();
    await p.service.retake(id, "dictation", "client");
    await vi.waitFor(() => expect(p.store.filled.find((f) => f.form === "client")?.coveredMs).toBe(10_000));
    expect([p.store.rows.get(id)!.origin, p.store.written.has(id), !!p.store.text.get(id)![0]!.clean]).toEqual(["dictation", false, true]);
  });

  it("keeps a sentence put right before the file was called a dictation: in the text, in an answer, and open to another correction", async () => {
    const p = phone();
    await p.up();
    p.world.says = ["Um, take 15 milligrams."];
    p.disk.set("content://a", 10_000);
    const id = (await p.service.importAudio("content://a", "a.mp3"))!;
    await p.quiet();
    await p.service.correct(id, 1, "Take 50 milligrams.");
    await p.service.retake(id, "dictation");
    await p.quiet();
    expect(await p.service.sources([id])).toMatchObject([{ lines: [{ text: "Take 50 milligrams." }] }]);
    await p.service.correct(id, 1, "Take 55 milligrams.");
    expect(await p.service.sources([id])).toMatchObject([{ lines: [{ text: "Take 55 milligrams." }] }]);
  });

  it("reads a thick document in, and writes its notes only when somebody asks", async () => {
    const p = phone();
    await p.up();
    p.world.answer = async () => JSON.stringify({ tasks: [1], dates: [], decisions: [] });
    const pages = Array.from({ length: 21 }, (_, i) => `Clause ${i + 1} says what the tenant has to do.`);
    const id = await p.service.addPaper([{ kind: "file", name: "Harbour lease.docx", uri: "file:///tmp/a.docx", pages }], "en", "Harbour lease.docx");
    await p.quiet();
    expect([p.world.asked.length, p.store.written.has(id)]).toEqual([0, false]);
    await p.service.writeNow(id);
    await p.quiet();
    expect(p.store.written.get(id)!.coveredMs).toBe(21 * 5000);
    expect(p.store.rows.get(id)!.title).toBe("Harbour lease");
  });

  it("takes in every page of a paper or none, one batch after the other", async () => {
    const p = phone({ model: null });
    await p.up();
    const sheet = (n: number, uri = `file:///tmp/${n}.jpg`) => ({ kind: "photo" as const, name: `Page ${n}`, uri, pages: [`Page ${n} says something.`] });
    p.world.unreadable.add("file:///tmp/lost.jpg");
    await expect(p.service.addPaper([sheet(1), sheet(2, "file:///tmp/lost.jpg")], "en")).rejects.toThrow("could not be read");
    expect([[...p.disk.keys()], p.store.rows.size, p.store.sheets]).toEqual([[], 0, []]);
    const id = await p.service.addPaper([sheet(1)], "en");
    await Promise.all([p.service.addPages(id, [sheet(2)]), p.service.addPages(id, [sheet(3)])]);
    expect((await p.service.read(id)).papers.map((x) => [x.name, x.firstPage])).toEqual([["Page 1", 1], ["Page 2", 2], ["Page 3", 3]]);
    expect(p.store.text.get(id)!.map((l) => l.no)).toEqual([1, 2, 3]);
    await expect(p.service.addPages(id, [sheet(4, "file:///tmp/lost.jpg")])).rejects.toThrow("could not be read");
    expect([p.store.text.get(id)!.length, p.disk.size]).toEqual([3, 3]);
  });

  it("keeps a recording it could not repair, and seals it once the file opens", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const p = phone({ model: null });
    const left = { title: "x", titleSource: "date" as const, origin: "mic" as const, durationMs: 0, sizeBytes: 0, stage: "recording" as const, language: null, peaks: [], folder: null };
    await p.store.add({ ...left, id: "a", createdAt: 1, audio: "a.wav", transcribedMs: 0 });
    await p.store.add({ ...left, id: "gone", createdAt: 2, audio: "gone.wav", transcribedMs: 0 });
    await p.store.add({ ...left, id: "text", createdAt: 3, audio: "text.wav", transcribedMs: 0 });
    await p.store.commitLines("text", [{ no: 1, startMs: 0, endMs: 900, text: "What was heard." }], 25_000, "en");
    p.disk.set("/r/a.wav", 20_000);
    p.world.unreadable.add("/r/a.wav");
    await p.up();
    expect([[...p.store.rows.keys()], [...p.service.getState().held], p.disk.has("/r/a.wav")]).toEqual([["a", "text"], ["a"], true]);
    expect(p.store.rows.get("text")).toMatchObject({ stage: "ready", audio: null, durationMs: 25_000 });
    p.world.unreadable.clear();
    p.service.look();
    await vi.waitFor(() => expect(p.store.rows.get("a")).toMatchObject({ stage: "ready", durationMs: 20_000, transcribedMs: 20_000 }));
    warn.mockRestore();
  });

  it("takes sound files back after the database was rebuilt without them, and leaves papers alone", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const p = phone({ model: null });
    p.disk.set("/r/a.m4a", 40_000);
    p.disk.set("/r/b.wav", 20_000);
    p.disk.set("/r/c.m4a", 30_000);
    p.disk.set("/r/letter.jpg", 7);
    p.disk.set("/t/a.again.wav", 1);
    p.disk.set("/t/old.slice.wav", 1);
    p.disk.set("/t/doc-extract-1a2b-0.png", 1);
    p.world.unreadable.add("/r/c.m4a");
    await p.store.putState("repaired", "all");
    await p.up();
    expect([...p.store.rows.keys()].sort()).toEqual(["a", "b"]);
    expect(p.store.rows.get("a")).toMatchObject({ origin: "mic", createdAt: 500, durationMs: 40_000, audio: "a.m4a" });
    expect([p.disk.has("/r/letter.jpg"), p.disk.has("/r/c.m4a"), await p.store.state("repaired")]).toEqual([true, true, "all"]);
    await p.quiet();
    expect([...p.disk.keys()].filter((k) => k.startsWith("/t/"))).toEqual([]);
    await p.service.close();
    p.world.unreadable.clear();
    const next = p.make();
    await p.up(next);
    expect([p.store.rows.size, p.disk.has("/r/letter.jpg"), await p.store.state("repaired")]).toEqual([3, true, "papers"]);
    await p.quiet(next);
    warn.mockRestore();
  });

  it("does not drop the text of a recording whose sound it cannot read", async () => {
    const p = phone({ model: null });
    await p.up();
    p.disk.set("content://a", 40_000);
    const id = await p.opened("content://a", "a.mp3");
    await p.quiet();
    const heard = p.store.text.get(id);
    p.world.unreadable.add(`/r/${id}.m4a`);
    await expect(p.service.rewrite(id, "de")).rejects.toThrow("no audio");
    expect([p.store.text.get(id), p.store.rows.get(id)!.language, p.store.rows.get(id)!.stage]).toEqual([heard, "en", "ready"]);
    p.world.unreadable.clear();
    await p.service.rewrite(id, "de");
    await p.quiet();
    expect(p.store.rows.get(id)).toMatchObject({ language: "de", stage: "ready", transcribedMs: 40_000 });
    expect([p.store.text.get(id)!.length, p.store.text.get(id)![0]!.text !== heard![0]!.text]).toEqual([2, true]);
  });

  it("says that the sound is being read again, and that it could not be", async () => {
    const p = phone({ model: null });
    await p.up();
    p.disk.set("content://a", 40_000);
    const id = await p.opened("content://a", "a.mp3");
    await p.quiet();
    let read = () => undefined as void;
    p.world.decode = () => new Promise((resolve) => (read = resolve));
    const asked = p.service.rewrite(id, "de");
    await vi.waitFor(() => expect(p.world.decoding).toBe(1));
    expect(p.service.getState().again).toEqual({ id, failed: false });
    p.world.unreadable.add(`/r/${id}.m4a`);
    read();
    await asked;
    expect(p.service.getState().again).toBeNull();
    await p.quiet();
    await p.service.rewrite(id, "fr").catch(() => undefined);
    expect(p.service.getState().again).toEqual({ id, failed: true });
    p.service.seenAgain(id);
    expect(p.service.getState().again).toBeNull();
  });

  it("reads one kept sound at a time and stops only the reading that was called off", async () => {
    const p = phone({ model: null });
    await p.store.putState("gift", "an earlier one");
    await p.up();
    p.disk.set("content://a", 3_600_000);
    p.disk.set("content://b", 40_000);
    const long = await p.opened("content://a", "a.mp3");
    const other = await p.opened("content://b", "b.mp3");
    await p.quiet();
    const opens: (() => void)[] = [];
    let most = 0;
    p.world.decode = () => new Promise((resolve) => (most = Math.max(most, p.world.decoding), opens.push(resolve)));
    /* Premium arrives: the rest of the long one is written, from its kept sound. */
    p.world.tier = "pro";
    p.service.look();
    await vi.waitFor(() => expect(opens).toHaveLength(1));
    const asked = p.service.rewrite(other, "de");
    await vi.waitFor(() => expect(p.log.filter((x) => x === "cancel decode")).toHaveLength(1));
    expect(opens).toHaveLength(1);
    opens[0]!();
    await vi.waitFor(() => expect(opens).toHaveLength(2));
    p.world.decode = async () => undefined;
    opens[1]!();
    await asked;
    await p.quiet();
    expect(most).toBe(1);
    expect(p.log.filter((x) => x === "cancel decode")).toHaveLength(1);
    expect(p.store.rows.get(other)).toMatchObject({ language: "de", transcribedMs: 40_000 });
    expect(p.store.rows.get(long)).toMatchObject({ transcribedMs: 3_600_000 });
  });

  it("keeps how long another app had the microphone after the recording ended", async () => {
    const p = phone();
    await p.up();
    const id = await p.service.start();
    p.speak(60_000);
    p.ends(null, 20_000);
    expect(p.service.getState().cutShort).toEqual({ id, reason: null, silencedMs: 20_000 });
    await p.quiet();
    await p.service.start();
    expect(p.service.getState().cutShort).toBeNull();
    p.speak(60_000);
    p.ends(null, 400);
    expect(p.service.getState().cutShort).toBeNull();
    await p.quiet();
  });

  it("shows the old notes until the new ones are there, with the ticks and what was taken out", async () => {
    const p = phone();
    await p.up();
    const answer = kinds({ 1: "to_do", 2: "to_do" });
    p.world.says = ["Somebody has to call the plumber about the boiler.", "The invoice of the painter, 400 euros, has to be paid."];
    p.world.answer = answer;
    p.disk.set("content://a", 40_000);
    const id = await p.opened("content://a", "a.mp3");
    await p.quiet();
    const [first, second] = (await p.service.read(id)).notes!.items;
    await p.service.tick(id, first!.id, true);
    await p.service.dropItem(id, second!.id);
    let go = () => undefined as void;
    const allowed = new Promise<void>((r) => void (go = r));
    p.world.answer = (s, keys) => allowed.then(() => answer(s, keys));
    const asked = p.world.asked.length;
    await p.service.renewNotes(id);
    await vi.waitFor(() => expect(p.world.asked.length).toBeGreaterThan(asked));
    expect((await p.service.read(id)).notes!.items).toMatchObject([{ id: first!.id, done: true }]);
    go();
    await vi.waitFor(async () => expect((await p.service.read(id)).notes!.items[0]!.id).not.toBe(first!.id));
    const { items } = (await p.service.read(id)).notes!;
    expect(items).toMatchObject([{ text: "Somebody has to call the plumber about the boiler.", done: true }]);
    expect((await p.service.read(id)).leftOut).toEqual([]);
  });

  it("shows a line put right while the notes are written in the notes, and asks nothing twice", async () => {
    const p = phone();
    await p.up();
    const answer = kinds({ 1: "to_do" });
    let go = () => undefined as void;
    const allowed = new Promise<void>((r) => void (go = r));
    p.world.says = ["Somebody has to call Miller about the boiler."];
    p.world.answer = (s, keys) => allowed.then(() => answer(s, keys));
    p.disk.set("content://a", 40_000);
    const id = await p.opened("content://a", "a.mp3");
    await vi.waitFor(() => expect(p.world.asked.length).toBe(1));
    await p.service.correct(id, 1, "Somebody has to call Millner about the boiler.");
    go();
    await p.quiet();
    expect((await p.service.read(id)).notes!.items).toMatchObject([{ kind: "task", text: "Somebody has to call Millner about the boiler." }]);
    expect(p.world.asked).toHaveLength(2);
  });

  it("puts an import into the folder as it is called when it arrives", async () => {
    const p = phone({ model: null });
    await p.up();
    p.disk.set("content://a", 10_000);
    const coming = p.service.importAudio("content://a", "a.mp3", "Novak");
    await p.service.renameFolder("Novak", "Novak v Harbour");
    expect(p.store.rows.get(await coming)!.folder).toBe("Novak v Harbour");
  });

  /** Dictates these slices of speech and waits until everything about them is written. */
  const dictate = async (p: ReturnType<typeof phone>, says: string[], form?: FormId) => {
    await p.up();
    p.world.says = [...says];
    const id = await p.service.start("dictation", form);
    p.speak(says.length * 25_000);
    await p.service.stop();
    await p.quiet();
    return id;
  };
  const clean = async (p: ReturnType<typeof phone>, id: string) => (await p.service.read(id)).lines.map((l) => l.clean);

  it("has the clean text of a dictation at once, with no language model on the phone and no notes with one", async () => {
    for (const model of [null, "writer"]) {
      const p = phone({ model });
      const id = await dictate(p, ["Um, the tenant pays pays 900 a month."]);
      expect(await clean(p, id)).toEqual(["The tenant pays 900 a month."]);
      expect(p.store.text.get(id)![0]!.text).toContain("pays pays");
      expect(p.store.rows.get(id)).toMatchObject({ origin: "dictation", stage: "ready", title: "The tenant pays 900 a month", titleSource: "written" });
      expect([p.log.includes("write"), p.store.written.has(id)]).toEqual([false, false]);
    }
  });

  it("puts a correction right at once, without a language model, and says which line to check", async () => {
    const p = phone({ model: null });
    const id = await dictate(p, ["The rent is 900, no, sorry, 950 a month."]);
    expect((await p.service.read(id)).lines[0]).toMatchObject({ clean: "The rent is 950 a month.", check: true });
    expect(p.store.rows.get(id)!.title).toBe("The rent is 950 a month");
    expect(p.world.asked).toEqual([]);
  });

  it("takes a file from somebody's own recorder as their dictation, and gives it back as a conversation", async () => {
    const p = phone();
    await p.up();
    p.disk.set("content://a", 20_000);
    p.world.says = ["Um, the tenant pays pays 900, no, sorry, 950 a month."];
    p.world.answer = sorts;
    const id = await p.opened("content://a", "a.mp3");
    await p.quiet();
    expect(p.store.written.has(id)).toBe(true);
    await p.service.retake(id, "dictation");
    await p.quiet();
    expect((await p.service.read(id)).lines[0]).toMatchObject({ clean: "The tenant pays 950 a month.", check: true });
    expect(p.store.written.has(id)).toBe(false);
    expect(p.store.rows.get(id)).toMatchObject({ origin: "dictation", title: "The tenant pays 950 a month" });
    await p.service.correct(id, 1, "The tenant pays 955 a month.");
    await p.service.retake(id, "mic");
    await p.quiet();
    expect(p.store.text.get(id)![0]).toMatchObject({ text: "The tenant pays 955 a month." });
    expect(p.store.text.get(id)![0]!.clean).toBeUndefined();
    expect(p.store.written.has(id)).toBe(true);
  });

  it("cleans a file named a dictation while it is still being heard", async () => {
    const p = phone({ model: null });
    await p.up();
    p.disk.set("content://a", 40_000);
    p.world.hearMs = 20;
    p.world.says = ["Um, the tenant pays 900.", "Um, he moved in in May."];
    const id = await p.opened("content://a", "a.mp3");
    await p.service.retake(id, "dictation");
    await vi.waitFor(() => expect(p.store.rows.get(id)!.stage).toBe("ready"));
    expect(await clean(p, id)).toEqual(["The tenant pays 900.", "He moved in in May."]);
  });

  const SAID = ["The client called about the flat.", "I told her to keep the deposit letter."];
  const PLACED = JSON.stringify({ "1 The client called about": "event", "2 I told her to": "lawyer_explained" });

  it("files a dictation in the form it was spoken for, in the speaker's own words", async () => {
    const p = phone();
    p.world.answer = async () => PLACED;
    const id = await dictate(p, SAID, "attendance");
    const form = async () => (await p.service.read(id)).forms[0]!.items.map((i) => [i.section, i.text]);
    expect(await form()).toEqual([["facts", SAID[0]], ["advice", SAID[1]]]);
    expect(p.store.filled[0]).toMatchObject({ coveredMs: 50_000, modelId: "fast", items: [{ text: "" }, { text: "" }] });
    expect(p.store.rows.get(id)!.title).toBe("The client called about the flat");

    const [first, second] = p.store.filled[0]!.items;
    await p.service.correct(id, 2, "I told her to keep the letter.");
    await p.service.editForm(id, "attendance", second!.id, { section: "instructions" });
    await p.service.editForm(id, "attendance", first!.id, { text: "The client rang about the flat." });
    expect(await form()).toEqual([["facts", "The client rang about the flat."], ["instructions", "I told her to keep the letter."]]);
    expect(p.store.text.get(id)!.map((l) => l.text)).toEqual(SAID);
    await p.service.editForm(id, "attendance", first!.id, null);
    expect(await form()).toEqual([["instructions", "I told her to keep the letter."]]);
    expect(await p.service.sources([id])).toMatchObject([{ lines: [{ text: "The client rang about the flat." }, { text: "I told her to keep the letter." }] }]);
    await p.service.strike(id, 1);
    expect((await p.service.sources([id]))[0]!.lines).toHaveLength(1);
  });

  it("says so when the sentence that was corrected is no longer there, so what was typed stays", async () => {
    const p = phone();
    p.world.answer = async () => PLACED;
    const id = await dictate(p, SAID, "attendance");
    await expect(p.service.editForm(id, "attendance", "gone", { text: "The client rang." })).rejects.toThrow();
    await expect(p.service.correct("gone", 1, "The client rang.")).rejects.toThrow();
  });

  it("writes the form that was just asked for before the one still waiting, and a slow phone says at once that it takes a while", async () => {
    const p = phone({ slow: true });
    p.world.answer = async () => PLACED;
    const id = await dictate(p, SAID);
    const seen = new Map<unknown, unknown>();
    p.service.subscribe(() => {
      const w = p.service.getState().work;
      if (w?.step === "form" && !seen.has(w.form)) seen.set(w.form, w.slow);
    });
    await p.store.putForm({ recordingId: id, form: "attendance", items: [], modelId: null, createdAt: 1, coveredMs: 0 });
    await p.service.askForm(id, "client");
    await p.quiet();
    expect([...seen]).toEqual([["client", true], ["attendance", true]]);
    expect(p.service.getState().recordings[0]).toMatchObject({ formDue: null });
  });

  describe("the free comparison", () => {
    it("is one pair of papers, and that pair stays open whichever of the two is the older one", async () => {
      const p = phone();
      await p.service.load();
      expect([p.service.comparisonsLeft(), p.service.mayCompare("a", "b")]).toEqual([1, true]);
      await p.service.countComparison("a", "b");
      await p.service.countComparison("b", "a");
      const next = p.make();
      await next.load();
      expect(next.getState().comparisons).toHaveLength(1);
      expect([next.comparisonsLeft(), next.mayCompare("b", "a"), next.mayCompare("a", "c")]).toEqual([0, true, false]);
    });

    it("has no limit with Premium, and nothing is counted then", async () => {
      const p = phone();
      p.world.tier = "pro";
      await p.service.load();
      await p.service.countComparison("a", "b");
      expect([p.service.comparisonsLeft(), p.service.mayCompare("a", "c"), p.service.getState().comparisons]).toEqual([null, true, []]);
    });
  });

  describe("the free documents of a month", () => {
    const AT = new Date(2027, 0, 31, 12).getTime();
    /** So many were made this month before the test begins. */
    const used = async (p: ReturnType<typeof phone>, n: number, month = "2027-01") => {
      p.world.now = AT;
      p.world.answer = async () => PLACED;
      await p.store.putState("documents", JSON.stringify(Object.fromEntries(Array.from({ length: n }, (_, i) => [`old-${i}`, month]))));
    };

    it("counts a dictation once, whatever is made of it, and gives nothing back when it is deleted", async () => {
      const p = phone();
      await used(p, 3);
      const id = await dictate(p, SAID, "attendance");
      expect(p.service.documentsLeft()).toBe(FREE_DOCUMENTS - 4);
      await p.service.askForm(id, "client");
      await p.quiet();
      await p.service.askForm(id, "attendance");
      await p.quiet();
      expect([p.service.documentsLeft(), p.store.filled.length]).toEqual([FREE_DOCUMENTS - 4, 2]);
      await p.service.remove(id);
      const next = p.make();
      await next.load();
      expect(next.documentsLeft()).toBe(FREE_DOCUMENTS - 4);
    });

    it("counts nothing for plain text", async () => {
      const p = phone();
      await used(p, 0);
      await dictate(p, SAID);
      expect([p.store.filled.length, p.service.documentsLeft()]).toEqual([0, FREE_DOCUMENTS]);
    });

    it("leaves the next one as clean text, says so on that page only, and still makes more of what was counted", async () => {
      const p = phone();
      await used(p, FREE_DOCUMENTS - 1);
      const last = await dictate(p, SAID, "attendance");
      const plain = await dictate(p, SAID, "attendance");
      const later = await dictate(p, SAID, "attendance");
      expect(p.store.filled.map((f) => f.recordingId)).toEqual([last]);
      expect(p.store.rows.get(plain)).toMatchObject({ stage: "ready" });
      expect(await clean(p, plain)).toHaveLength(2);
      expect([last, plain, later].map((id) => [p.service.mayMake(id), p.service.isWalled(id)])).toEqual([[true, false], [false, true], [false, false]]);
      await p.service.askForm(plain, "client");
      await p.service.askForm(last, "client");
      await p.quiet();
      expect(p.store.filled.map((f) => [f.recordingId, f.form])).toEqual([[last, "attendance"], [last, "client"]]);
    });

    it("starts again on the first of the month, and ends with Premium", async () => {
      const p = phone();
      await used(p, FREE_DOCUMENTS);
      const plain = await dictate(p, SAID, "attendance");
      expect([p.service.documentsLeft(), p.service.isWalled(plain)]).toEqual([0, true]);
      p.world.tier = "pro";
      expect([p.service.documentsLeft(), p.service.isWalled(plain)]).toEqual([null, false]);
      p.world.tier = "free";
      p.world.now = new Date(2027, 1, 1, 0, 0, 1).getTime();
      expect([p.service.documentsLeft(), p.service.isWalled(plain)]).toEqual([FREE_DOCUMENTS, false]);
      await p.service.askForm(plain, "attendance");
      await p.quiet();
      expect(p.service.documentsLeft()).toBe(FREE_DOCUMENTS - 1);
    });

    it("leaves the examples alone", async () => {
      const p = phone();
      await used(p, FREE_DOCUMENTS);
      const id = await dictate(p, SAID);
      p.store.rows.set(id, { ...p.store.rows.get(id)!, origin: "sample" });
      await p.service.rename(id, "Example");
      expect(p.service.mayMake(id)).toBe(true);
      await p.service.askForm(id, "attendance");
      await p.quiet();
      expect([p.store.filled.length, Object.keys(p.service.getState().documents).length]).toEqual([1, FREE_DOCUMENTS]);
    });
  });

  it("writes one dictation in several forms, writes one again and drops one", async () => {
    const p = phone();
    p.world.answer = async () => PLACED;
    const id = await dictate(p, SAID);
    expect(p.store.filled).toEqual([]);
    await p.service.askForm(id, "attendance");
    await p.quiet();
    await p.service.askForm(id, "client");
    await p.quiet();
    expect(p.service.getState().recordings[0]).toMatchObject({ forms: ["attendance", "client"], formDue: null });
    const [old] = p.store.filled[0]!.items;
    await p.service.askForm(id, "attendance");
    await p.quiet();
    expect(p.store.filled[0]!.items[0]!.id).not.toBe(old!.id);
    await p.service.dropForm(id, "client");
    expect(p.service.getState().recordings[0]!.forms).toEqual(["attendance"]);
  });

  it("offers to write a word it keeps hearing wrong, and writes it from then on", async () => {
    const p = phone({ model: null });
    const first = await dictate(p, ["She takes lysinopryl at night."]);
    expect(await p.service.correct(first, 1, "She takes lisinopril at night.")).toBeNull();
    const second = await dictate(p, ["Lysinopryl was raised."]);
    const word = await p.service.correct(second, 1, "Lisinopril was raised.");
    expect(word).toEqual({ heard: "Lysinopryl", meant: "lisinopril" });
    await p.service.learn(word!);
    const third = await dictate(p, ["Stop lysinopryl today."]);
    expect(await clean(p, third)).toEqual(["Stop lisinopril today."]);

    const later = p.make();
    await later.load();
    expect(later.getState().learned).toEqual([word]);
    await p.service.forget(word!);
    expect(JSON.parse(p.store.facts.get("words")!)).toEqual([]);
  });

  it("asks about a word once, and learns nothing from a conversation", async () => {
    const p = phone({ model: null });
    const id = await dictate(p, ["We saw Hendriksen."]);
    await p.service.correct(id, 1, "We saw Henrickson.");
    const again = await dictate(p, ["Call Hendriksen."]);
    const word = await p.service.correct(again, 1, "Call Henrickson.");
    p.service.onlyHere(word!);
    const more = await dictate(p, ["Hendriksen paid."]);
    expect(await p.service.correct(more, 1, "Henrickson paid.")).toBeNull();

    p.world.says = ["Lysinopryl helps."];
    p.disk.set("content://a", 25_000);
    const talk = await p.opened("content://a", "a.mp3");
    await p.quiet();
    expect(await p.service.correct(talk, 1, "Lisinopril helps.")).toBeNull();
  });

  it("makes no document of a conversation: one that turns out to be one keeps its notes and nothing else", async () => {
    const p = phone();
    p.world.answer = async () => PLACED;
    const id = await dictate(p, SAID, "attendance");
    expect(p.store.filled[0]?.coveredMs).toBeGreaterThan(0);
    p.world.answer = sorts;
    await p.service.retake(id, "mic");
    await p.quiet();
    expect([p.store.filled, p.store.written.has(id), p.service.getState().recordings[0]!.formDue]).toEqual([[], true, null]);
  });

  it("finds every Japanese and Chinese line again in the model's reply", async () => {
    for (const [speaks, says, keys, kinds] of [
      ["ja", ["佐藤さんが事務所に来ました。", "敷金は17万円です。", "2週間待つように伝えました。"], ["1 佐藤さんが事務所", "2 敷金は17万円で", "3 2週間待つように"], ["who_and_when", "event", "lawyer_explained"]],
      ["zh", ["今天和黃小姐見面。", "租约在9月30日结束。", "我请她保留收据。"], ["1 今天和黃小姐見面", "2 租約在9月30日", "3 我请她保留收据。"], ["who_and_when", "event", "lawyer_explained"]],
    ] as const) {
      const p = phone();
      p.world.speaks = speaks;
      p.world.answer = async () => JSON.stringify(Object.fromEntries(keys.map((key, i) => [key, kinds[i]])));
      const id = await dictate(p, [...says], "attendance");
      expect((await p.service.read(id)).forms[0]!.items.map((i) => i.section), speaks).toEqual(["matter", "facts", "advice"]);
    }
  });

  it("files a dictation whose sections were named aloud without a model, and leaves any other to wait for one", async () => {
    const p = phone({ model: null });
    const named = await dictate(p, ["Subjective. Her knee hurts.", "Assessment. A sprain.", "Plan. Rest for two weeks."], "visit");
    expect((await p.service.read(named)).forms[0]!.items.map((i) => [i.section, i.text])).toEqual([["subjective", "Her knee hurts."], ["assessment", "A sprain."], ["plan", "Rest for two weeks."]]);
    expect(p.store.filled[0]).toMatchObject({ modelId: null, coveredMs: 75_000 });
    const plain = await dictate(p, SAID, "attendance");
    expect([(await p.store.get(plain))!.formDue, p.service.getState().held.size, p.world.asked]).toEqual(["attendance", 0, []]);
  });

  it("holds a form the model could not fill, and leaves a silent dictation alone", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const p = phone();
    p.world.answer = async () => "?";
    const id = await dictate(p, SAID, "visit");
    expect([p.service.getState().held.has(id), p.store.filled[0]!.coveredMs]).toEqual([true, 0]);
    const q = phone();
    const silent = await dictate(q, ["", ""], "visit");
    expect([q.store.text.get(silent), q.service.getState().held.size, q.world.asked]).toEqual([[], 0, []]);
    warn.mockRestore();
  });

  it("stops one item where it is and goes on with the next; only a tap takes it up again", async () => {
    const p = phone({ model: null });
    await p.up();
    p.world.hearMs = 20;
    p.disk.set("content://a", 5 * MIN);
    p.disk.set("content://b", 10_000);
    const id = await p.opened("content://a", "a.mp3");
    await vi.waitFor(() => expect(p.store.rows.get(id)!.transcribedMs).toBeGreaterThan(0));
    p.service.stopWriting();
    const next = await p.opened("content://b", "b.mp3");
    await vi.waitFor(() => expect(p.store.rows.get(next)!.transcribedMs).toBe(10_000));
    await p.quiet();
    const reached = p.store.rows.get(id)!.transcribedMs;
    expect(reached).toBeLessThan(5 * MIN);
    expect(p.store.text.get(id)!.length).toBeGreaterThan(0);
    p.service.look();
    await after(undefined, 60);
    expect([p.store.rows.get(id)!.transcribedMs, [...p.service.getState().stopped]]).toEqual([reached, [id]]);
    await p.service.show(id);
    await after(undefined, 60);
    expect([p.store.rows.get(id)!.transcribedMs, [...p.service.getState().stopped]]).toEqual([reached, [id]]);

    p.world.hearMs = 0;
    await p.service.first(id);
    await vi.waitFor(() => expect(p.store.rows.get(id)!.transcribedMs).toBe(5 * MIN));
    expect(p.service.getState().stopped.size).toBe(0);
  });

  it("the notification's Stop rests everything until the app is opened again", async () => {
    const p = phone({ model: null });
    await p.up();
    p.world.hearMs = 20;
    p.disk.set("content://a", 5 * MIN);
    p.disk.set("content://b", 10_000);
    const id = await p.opened("content://a", "a.mp3");
    await vi.waitFor(() => expect(p.store.rows.get(id)!.transcribedMs).toBeGreaterThan(0));
    p.stopWork();
    const next = await p.opened("content://b", "b.mp3");
    await after(undefined, 80);
    expect([p.store.rows.get(next)!.transcribedMs, p.service.getState().work]).toEqual([0, null]);
    p.service.look();
    await vi.waitFor(() => expect(p.store.rows.get(next)!.transcribedMs).toBe(10_000));
    expect([...p.service.getState().stopped]).toEqual([id]);
  });

  it("keeps what belongs to one client together", async () => {
    const p = phone();
    await p.up();
    p.disk.set("content://a", 10_000);
    const talk = await p.opened("content://a", "a.mp3", "Novak");
    const letter = await p.service.addPaper([{ kind: "photo", name: "Page 1", uri: "file:///tmp/one.jpg", pages: ["The hearing is on 4 May."] }], "en", "", "Novak");
    const own = await dictate(p, ["The tenant paid."]);
    const folders = () => [talk, letter, own].map((id) => p.service.getState().recordings.find((r) => r.id === id)!.folder);
    expect(folders()).toEqual(["Novak", "Novak", null]);
    await p.service.putFolder(own, " Novak ");
    await p.service.renameFolder("Novak", "Novak v Harbour");
    expect(folders()).toEqual(Array(3).fill("Novak v Harbour"));
    await p.service.putFolder(talk, null);
    await p.service.renameFolder("Novak v Harbour", "  ");
    expect(folders()).toEqual([null, null, null]);
  });

  it("keeps what the user corrects, ticks and removes", async () => {
    const p = phone();
    await p.up();
    p.world.says = ["The boiler in the cellar is twenty years old.", "Somebody has to call the plumber about the boiler."];
    p.world.answer = kinds({ 1: "fact", 2: "to_do" });
    p.disk.set("content://a", 40_000);
    const id = await p.opened("content://a", "a.mp3");
    await p.quiet();
    await p.service.correct(id, 1, "  Put   right. ");
    await p.service.correct(id, 2, "  ");
    const [first, second] = (await p.service.read(id)).notes!.items;
    expect(first!.text).toBe("Put right.");
    await p.service.tick(id, second!.id, true);
    await p.service.dropItem(id, first!.id);
    const { lines, notes } = await p.service.read(id);
    expect(lines[0]).toMatchObject({ text: "Put right.", edited: true });
    expect(lines[1]!.edited).toBeUndefined();
    expect(notes!.items).toMatchObject([{ id: second!.id, done: true }]);
  });

  it("puts the examples in an empty list once, finished", async () => {
    const p = phone();
    await p.up();
    const examples = (): Example[] => [
      { title: "Harbour Street", language: "en", durationMs: 60_000, audio: "asset://law.m4a", peaks: [1], lines: [{ no: 1, startMs: 0, endMs: 900, text: "The client called.", clean: "The client called." }], form: "attendance", items: [{ section: "facts", lines: [1] }] },
      { title: "Knee pain", language: "en", durationMs: 50_000, audio: "asset://visit.m4a", peaks: [1], lines: [{ no: 1, startMs: 0, endMs: 900, text: "Knee pain.", clean: "Knee pain." }], form: "visit", items: [{ section: "subjective", lines: [1] }] },
    ];
    await p.service.addExamples(examples);
    const rows = p.service.getState().recordings;
    expect(rows).toMatchObject([{ origin: "sample", title: "Knee pain", forms: ["visit"] }, { origin: "sample", title: "Harbour Street", stage: "ready", forms: ["attendance"], formDue: null }]);
    expect((await p.service.read(rows[1]!.id)).forms[0]!.items).toMatchObject([{ section: "facts", text: "The client called." }]);
    for (const r of rows) await p.service.remove(r.id);
    await p.service.addExamples(examples);
    expect(p.service.getState().recordings).toEqual([]);
    expect(p.log).not.toContain("write");
  });
});
