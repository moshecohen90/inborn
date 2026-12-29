import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** The lowest and highest sample of every 1/`rate` second of a recording, flat: [lo, hi, lo, hi, …] in thousandths. macOS only (afconvert). */
export function envelope(file, rate = 200) {
  const dir = mkdtempSync(join(tmpdir(), "voice-"));
  const out = join(dir, "v.wav");
  execFileSync("afconvert", ["-f", "WAVE", "-d", "LEI16@16000", "-c", "1", file, out]);
  const b = readFileSync(out);
  rmSync(dir, { recursive: true });
  let p = 12;
  while (b.toString("latin1", p, p + 4) !== "data") p += 8 + b.readUInt32LE(p + 4) + (b.readUInt32LE(p + 4) & 1);
  const end = Math.min(b.length, p + 8 + b.readUInt32LE(p + 4));
  const list = [];
  for (let at = p + 8, step = 2 * Math.round(16000 / rate); at + step <= end; at += step) {
    let [lo, hi] = [0, 0];
    for (let i = at; i < at + step; i += 2) { const v = b.readInt16LE(i); if (v < lo) lo = v; if (v > hi) hi = v; }
    list.push(Math.round(lo / 32.768), Math.round(hi / 32.768));
  }
  return { rate, list };
}
