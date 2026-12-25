import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/* Neither language is compiled by this suite, so what must stay true of both is read out of the sources. */
const MODULE = path.resolve(__dirname, "../modules/recorder");
const kt = (name: string) => readFileSync(path.join(MODULE, "android/src/main/java/com/inbornapp/recorder", `${name}.kt`), "utf8");
const swift = (name: string) => readFileSync(path.join(MODULE, "ios", `${name}.swift`), "utf8");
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
