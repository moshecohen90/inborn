import fs from "node:fs"; import { execFileSync, spawn } from "node:child_process";
const B = "wcpp/build/bin/", M = "models/", RATE = 16000, FRAME = 320;
fs.mkdirSync("out", { recursive: true }); fs.mkdirSync("work", { recursive: true });
const run = (c, a) => execFileSync(c, a, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 });
const LANG = { en_us: "en", en_ami: "en", es_419: "es", pt_br: "pt", de_de: "de", fr_fr: "fr", ja_jp: "ja", ko_kr: "ko", cmn_hans_cn: "zh" };
const pcmOf = (f) => { const b = fs.readFileSync(f); let p = 12; while (b.toString("latin1", p, p + 4) !== "data") p += 8 + b.readUInt32LE(p + 4); const n = Math.min(b.readUInt32LE(p + 4), b.length - p - 8); return new Int16Array(b.buffer.slice(b.byteOffset + p + 8, b.byteOffset + p + 8 + (n & ~1))); };
const wav = (f, s) => { const h = Buffer.alloc(44), d = Buffer.from(s.buffer, s.byteOffset, s.byteLength); h.write("RIFF", 0); h.writeUInt32LE(36 + d.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(d.length, 40); fs.writeFileSync(f, Buffer.concat([h, d])); };
const levels = (s) => Array.from({ length: Math.floor(s.length / FRAME) }, (_, f) => { let n = 0; for (let i = f * FRAME; i < (f + 1) * FRAME; i++) n += s[i] * s[i]; return 20 * Math.log10(Math.sqrt(n / FRAME) / 32768 + 1e-6); });
const quietest = (l, first) => { let best = l.length, sum = Infinity; for (let i = first; i < l.length - 15; i++) { let n = 0; for (let j = i; j < i + 15; j++) n += l[j]; if (n <= sum) { sum = n; best = i + 7; } } return best; };

const talks = [];
for (const f of fs.readdirSync("ears/talks").filter((f) => f.endsWith(".m4a"))) {
  const name = f.slice(0, -4), lang = name.slice(0, 2), w = `work/${name}`;
  run("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-i", "ears/talks/" + f, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", w + ".wav"]);
  const pcm = pcmOf(w + ".wav"), total = Math.floor(pcm.length * 1000 / RATE), read = (a, b) => pcm.subarray(Math.floor(a * RATE / 1000), Math.min(pcm.length, Math.floor(b * RATE / 1000)));
  const slices = []; let at = 0;
  while (at < total) {
    const s = read(at, at + 29000), l = levels(s); if (!l.length) break;
    const keep = total - at <= 29000 ? s.length : quietest(l, 1000) * FRAME, file = `${w}.${slices.length}.wav`; wav(file, s.slice(0, keep));
    const end = at + Math.floor(keep * 1000 / RATE), peakDb = [...l].sort((a, b) => a - b)[Math.floor(l.length * 95 / 100)];
    const vad = fs.readdirSync(B).find((x) => x.includes("vad-speech"));
    const speech = peakDb < -48 ? [] : [...run(B + vad, ["-f", file, "-vm", M + "vad.bin", "-vt", "0.4", "-vspd", "200", "-vsd", "200", "-vp", "60", "-np", "-t", "2"]).matchAll(/start\s*=\s*([\d.]+)\D+end\s*=\s*([\d.]+)/g)].map((x) => ({ startMs: Math.round(x[1] * 10), endMs: Math.round(x[2] * 10) }));
    slices.push({ at, end, peakDb: +peakDb.toFixed(1), speech, file, heard: {} }); at = end;
  }
  const peaks = Array.from({ length: 100 }, (_, i) => { const from = Math.floor(total * i / 100), t = Math.max(-60, ...levels(read(from, Math.min(from + 2000, Math.floor(total * (i + 1) / 100) + 20)))); return +Math.min(1, Math.max(0, (t + 55) / 45)).toFixed(3); });
  talks.push({ name, lang, durationMs: total, peaks, slices });
}
for (const [n, a] of [["quiet", "anullsrc=r=16000:cl=mono"], ["hiss", "anoisesrc=r=16000:c=pink:a=0.02"], ["hum", "sine=frequency=120:sample_rate=16000"]]) run("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-f", "lavfi", "-i", a, "-t", "12", "-ac", "1", "-c:a", "pcm_s16le", `work/none-${n}.wav`]);

const clips = [
  ...fs.readdirSync("audio").filter((f) => f.endsWith(".wav")).sort().map((f) => ({ set: f.replace(/-\d+\.wav$/, ""), id: f.slice(0, -4), file: "audio/" + f, lang: LANG[f.replace(/-\d+\.wav$/, "")] })),
  ...talks.flatMap((t) => t.slices.map((s, i) => ({ set: "talks", id: `${t.name}.${i}`, file: s.file, lang: t.lang, slice: s }))),
  ...["quiet", "hiss", "hum"].map((n) => ({ set: "none", id: n, file: `work/none-${n}.wav`, lang: "en" })),
];
for (const c of clips) c.sec = pcmOf(c.file).length / RATE;
const all = {}, speed = {};
const note = (who, set, sec, took) => { const s = (speed[who] ??= {}); const x = (s[set] ??= { audio: 0, took: 0 }); x.audio += sec; x.took += took; };
const keep = (who, c, text) => { (all[who] ??= {})[c.id] = text; if (c.slice) c.slice.heard[who] = text; };
const save = () => { fs.writeFileSync("out/clips.json", JSON.stringify(all, null, 1)); fs.writeFileSync("out/speed.json", JSON.stringify(speed, null, 1)); fs.writeFileSync("out/talks.json", JSON.stringify(talks, null, 1)); };

const PORT = 8091;
async function cohere(who, dec, withLanguage, pick) {
  const log = fs.openSync(`out/${who}.log`, "w");
  const p = spawn("./engine/llama-server", ["-m", M + dec, "-mm", M + "enc8.gguf", "-np", "1", "-c", "2048", "-t", "4", "--host", "127.0.0.1", "--port", String(PORT)], { stdio: ["ignore", log, log] });
  for (let i = 0; i < 90; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/health`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 1000)); }
  for (const c of clips.filter(pick)) {
    const f = new FormData(); f.set("file", new Blob([fs.readFileSync(c.file)], { type: "audio/wav" }), "a.wav"); f.set("temperature", "0"); f.set("response_format", "json"); if (withLanguage) f.set("language", c.lang);
    const t = Date.now(); let text;
    try { const r = await fetch(`http://127.0.0.1:${PORT}/v1/audio/transcriptions`, { method: "POST", body: f }); const b = await r.text(); try { text = JSON.parse(b).text ?? "!! " + b.slice(0, 300); } catch { text = "!! " + b.slice(0, 300); } } catch (e) { text = "!! " + e; }
    note(who, c.set, c.sec, (Date.now() - t) / 1000); keep(who, c, text.trim());
  }
  speed[who].memoryMB = Math.round(+(/VmHWM:\s+(\d+)/.exec(fs.readFileSync(`/proc/${p.pid}/status`, "utf8"))?.[1] ?? 0) / 1024);
  p.kill(); await new Promise((r) => p.once("exit", r)); save();
}
function cli(who, pick, call) {
  const todo = clips.filter(pick);
  for (const set of new Set(todo.map((c) => c.set + "|" + c.lang))) {
    const cs = todo.filter((c) => c.set + "|" + c.lang === set), t = Date.now();
    const texts = call(cs); note(who, cs[0].set, cs.reduce((n, c) => n + c.sec, 0), (Date.now() - t) / 1000);
    cs.forEach((c, i) => keep(who, c, texts[i])); save();
  }
}
const parakeet = (cs) => { run(B + "parakeet-cli", ["-m", M + "pk.bin", "-t", "4", "-np", "-otxt", ...cs.flatMap((c) => ["-f", c.file])]); return cs.map((c) => fs.readFileSync(c.file + ".txt", "utf8").trim()); };
const whisper = (model) => (cs) => { run(B + "whisper-cli", ["-m", M + model, "-l", cs[0].lang, "-t", "4", "-bs", "1", "-bo", "1", "-mc", "0", "-tp", "0", "-oj", "-np", ...cs.flatMap((c) => ["-f", c.file, "-of", "work/w-" + c.id])]); return cs.map((c) => { const s = JSON.parse(fs.readFileSync(`work/w-${c.id}.json`, "utf8")).transcription; if (c.slice) (c.slice.parts ??= {})[model] = s.map((x) => ({ text: x.text, startMs: x.offsets.from, endMs: x.offsets.to })); return s.map((x) => x.text).join("").trim(); }); };
const EAST = ["ja", "ko", "zh"];

await cohere("c4", "dec4.gguf", true, () => true);
await cohere("c8", "dec8.gguf", true, () => true);
await cohere("c4-nolang", "dec4.gguf", false, (c) => c.set !== "en_ami");
cli("pk", (c) => !EAST.includes(c.lang), parakeet);
cli("small", (c) => c.set !== "en_ami", whisper("small.bin"));
cli("turbo", (c) => EAST.includes(c.lang) || c.set === "talks", whisper("turbo.bin"));
save(); console.log(JSON.stringify(speed, null, 1));
