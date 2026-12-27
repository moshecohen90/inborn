import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { MIN_FREE_BYTES, START_FREE_BYTES } from "../modules/recorder";

vi.mock("expo", () => ({ requireOptionalNativeModule: () => null }));

/* Neither language is compiled by this suite, so what must stay true of both is read out of the sources. */
const MODULE = path.resolve(__dirname, "../modules/recorder");
const kt = (name: string) => readFileSync(path.join(MODULE, "android/src/main/java/com/inbornapp/recorder", `${name}.kt`), "utf8");
const swift = (name: string) => readFileSync(path.join(MODULE, "ios", `${name}.swift`), "utf8");
const ts = readFileSync(path.join(MODULE, "index.ts"), "utf8");
/** From `start` to the next blank line. */
const block = (source: string, start: string) => {
  const at = source.indexOf(start);
  expect(at, start).toBeGreaterThan(-1);
  return source.slice(at, source.indexOf("\n\n", at));
};

describe("a recording that could not be read is never called empty", () => {
  it("the length on disk is a number or an error", () => {
    const android = block(kt("Wav"), "fun dataBytes(");
    expect(android).toContain("Os.stat(");
    expect(android).not.toMatch(/\.length\(\)|catch/);
    const ios = block(swift("Wav"), "static func dataBytes(");
    expect(ios).toContain("throws -> Int");
    expect(ios).not.toMatch(/try\?|\?\? 0/);
  });

  it("repair touches nothing but the header", () => {
    for (const source of [block(kt("RecorderModule"), 'AsyncFunction("repair")'), block(swift("RecorderModule"), 'AsyncFunction("repair")')]) {
      expect(source).toContain("Wav.seal(file)");
      expect(source).not.toMatch(/catch|try\?|delete|remove|truncate/);
    }
    /* Opening for "rw" would make a missing file, so the length is asked for first. */
    expect(block(kt("Wav"), "fun seal(")).toMatch(/dataBytes\(file\)[\s\S]*RandomAccessFile/);
  });
});

describe("a recording ends, pauses and falls silent honestly", () => {
  it("a Stop pressed as the recording ends by itself finds a recording or none, never one that cannot end", () => {
    const source = kt("Recorder");
    expect(source).toMatch(/synchronized\(Recorder\) \{\s*worker = null\s*silenced = false\s*state = IDLE\s*\}/);
    expect(source.match(/state = STOPPING/g)).toHaveLength(1);
    expect(source).toMatch(/synchronized\(this\) \{ worker\?\.also \{ state = STOPPING \} \}/);
  });

  it("what is said after Pause is not written", () => {
    const pump = block(kt("Recorder"), "val n = mic.read(");
    expect(pump.indexOf("if (state == PAUSED) continue")).toBeGreaterThan(-1);
    expect(pump.indexOf("if (state == PAUSED) continue")).toBeLessThan(pump.indexOf("out.write("));
    expect(block(swift("Recorder"), "onFrame:")).toMatch(/if snapshot\.phase != \.paused \{ queue\.async/);
  });

  it("a microphone that does not open again ends an iOS recording, whether or not it says it is open", () => {
    const check = block(swift("Recorder"), "private func check(");
    expect(check).toMatch(/^ {4}take\.deaf \+= 1$/m);
    expect(check).toContain('return end("microphone")');
  });

  it("both platforms send every part of the state that index.ts promises", () => {
    const keys = [...block(ts, "export interface RecorderState").matchAll(/^ {2}(\w+)\??:/gm)].map((m) => m[1]);
    expect(keys).toContain("silencedMs");
    for (const sent of [block(kt("RecorderModule"), "private fun snapshot()"), block(swift("RecorderModule"), "private static func state()")])
      for (const key of keys) expect(sent).toContain(`"${key}"`);
  });

  it("too little space is the same number everywhere", () => {
    expect(MIN_FREE_BYTES).toBe(40 * 1024 * 1024);
    expect(START_FREE_BYTES).toBe(2 * MIN_FREE_BYTES);
    expect(kt("Recorder")).toMatch(/MIN_FREE_BYTES = 40L \* 1024 \* 1024\s+const val START_FREE_BYTES = 2 \* MIN_FREE_BYTES/);
    expect(swift("Recorder")).toMatch(/minFreeBytes = 40 \* 1024 \* 1024\s+static let startFreeBytes = 2 \* minFreeBytes/);
  });

  it("the end of the service by the system stops the writing-out as its own Stop does", () => {
    expect(kt("RecorderService")).toMatch(/STOP_WORK -> stopWork\(\)/);
    expect(kt("RecorderService")).toMatch(/fun onTimeout\(.*\) = stopWork\(\)/);
    expect(block(kt("RecorderService"), "private fun stopWork()")).toContain("onStopWork()");
  });
});

describe("playback", () => {
  it("pauses when the headphones go", () => {
    expect(kt("Player")).toContain("ACTION_AUDIO_BECOMING_NOISY");
    expect(kt("Player")).toMatch(/fun onReceive\(.*\) = pause\(\)/);
    expect(block(swift("Player"), "@objc private func unplugged(")).toMatch(/oldDeviceUnavailable[\s\S]*pause\(\)/);
  });

  it("goes on from its place after the system's audio service started over", () => {
    expect(block(swift("Player"), "@objc private func reset(")).toContain("left = (file, told.positionMs)");
    expect(block(swift("Player"), "func play(")).toContain("left?.positionMs");
  });
});

describe("what goes into the speech model", () => {
  it("one quiet word keeps a piece from counting as silence", () => {
    expect(block(kt("Slicer"), "val keep =")).toContain("levels.take(keep / FRAME).max()");
    expect(block(swift("Slicer"), "let keep =")).toContain("levels[..<(keep / frame)].max()!");
  });

  it("long work does not stand in front of Stop on Android", () => {
    const module = kt("RecorderModule");
    for (const name of ["repair", "slice", "peaks", "compress", "importMedia", "decode"]) expect(module).toContain(`AsyncFunction("${name}") Coroutine {`);
    expect(module).toContain("withContext(Dispatchers.IO)");
  });

  it("reading a kept recording and bringing in a file do not cancel each other", () => {
    for (const source of [kt("RecorderModule"), swift("RecorderModule")]) {
      expect(source).toMatch(/Function\("cancelImport"\).*\bimports\b/);
      expect(source).toMatch(/Function\("cancelDecode"\).*\bdecodes\b/);
      expect(block(source, 'AsyncFunction("decode")')).not.toMatch(/imports|onImport/);
    }
  });

  it("a full phone is reported as one, not as a damaged file", () => {
    expect(block(kt("Codec"), "fun emit(")).toMatch(/usableSpace < Recorder\.START_FREE_BYTES\) throw IllegalStateException\("space"\)/);
    expect(kt("RecorderModule")).toContain('"space" -> "ERR_SPACE"; else -> "ERR_IMPORT"');
    expect(swift("Codec")).toContain("Recorder.freeBytes(target) < Recorder.startFreeBytes { throw Failure.space }");
    expect(block(swift("RecorderModule"), "private static func toWav(")).toMatch(/Failure\.space \{\s*throw coded\("ERR_SPACE"/);
  });

  it("two opposite sides are told apart by the same numbers on both platforms", () => {
    const numbers = (source: string, names: string[]) => names.map((n) => Number(new RegExp(`${n} = (-?[\\d.]+)`).exec(source)?.[1]));
    expect(numbers(kt("Stereo"), ["MEMORY_SECONDS", "OPPOSITE"])).toEqual([2, -0.6]);
    expect(numbers(swift("Stereo"), ["memorySeconds", "opposite"])).toEqual([2, -0.6]);
    expect(kt("Codec")).toContain("if (channels == 2) stereo.weights(all)");
    expect(swift("Codec")).toContain("usual.count == 2 ? stereo.weights(all)");
  });
});
