import fs from "node:fs"; import { execFileSync, spawn } from "node:child_process";
const B = "wcpp/build/bin/", M = "models/", RATE = 16000, FRAME = 320;
fs.mkdirSync("out", { recursive: true }); fs.mkdirSync("work", { recursive: true });
const run = (c, a) => execFileSync(c, a, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 });
const LANG = { en_us: "en", en_ami: "en", es_419: "es", pt_br: "pt", de_de: "de", fr_fr: "fr", ja_jp: "ja", ko_kr: "ko", cmn_hans_cn: "zh" };
const pcmOf = (f) => { const b = fs.readFileSync(f); let p = 12; while (b.toString("latin1", p, p + 4) !== "data") p += 8 + b.readUInt32LE(p + 4); const n = Math.min(b.readUInt32LE(p + 4), b.length - p - 8); return new Int16Array(b.buffer.slice(b.byteOffset + p + 8, b.byteOffset + p + 8 + (n & ~1))); };
const wav = (f, s) => { const h = Buffer.alloc(44), d = Buffer.from(s.buffer, s.byteOffset, s.byteLength); h.write("RIFF", 0); h.writeUInt32LE(36 + d.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(d.length, 40); fs.writeFileSync(f, Buffer.concat([h, d])); };
const levels = (s) => Array.from({ length: Math.floor(s.length / FRAME) }, (_, f) => { let n = 0; for (let i = f * FRAME; i < (f + 1) * FRAME; i++) n += s[i] * s[i]; return 20 * Math.log10(Math.sqrt(n / FRAME) / 32768 + 1e-6); });
const quietest = (l, first) => { let best = l.length, sum = Infinity; for (let i = first; i < l.length - 15; i++) { let n = 0; for (let j = i; j < i + 15; j++) n += l[j]; if (n <= sum) { sum = n; best = i + 7; } } return best; };


const clips = [];
const gap = (ms) => new Int16Array(Math.round(ms * RATE / 1000));
const hush = (ms) => Int16Array.from({ length: Math.round(ms * RATE / 1000) }, () => Math.round((Math.random() - 0.5) * 140));
const cat = (parts) => { const o = new Int16Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
for (const [set, lang] of Object.entries(LANG)) {
  const files = fs.readdirSync("audio").filter((f) => f.startsWith(set + "-") && f.endsWith(".wav")).sort();
  if (!files.length) continue;
  for (const f of files) {
    const s = pcmOf("audio/" + f), id = f.replace(/^.*-(\d+)\.wav$/, "$1"), l = levels(s);
    const add = (kind, pcm) => { const c = { set: `${set}+${kind}`, id: `${set}+${kind}+${id}`, file: `work/${set}+${kind}+${id}.wav`, lang, sec: pcm.length / RATE }; wav(c.file, pcm); clips.push(c); };
    add("alone", s);
    for (const n of [2, 5, 12]) { if (s.length > (28.5 - n) * RATE) continue; add(`lead${n}`, cat([hush(n * 1000), s])); add(`trail${n}`, cat([s, hush(n * 1000)])); }
    if (s.length < 23 * RATE) { add("zero5", cat([gap(5000), s])); add("zeroend5", cat([s, gap(5000)])); }
  }
}
const all = {}, speed = {};
const note = (who, set, sec, took) => { const s = (speed[who] ??= {}); const x = (s[set] ??= { audio: 0, took: 0 }); x.audio += sec; x.took += took; };
const keep = (who, c, text) => { (all[who] ??= {})[c.id] = text; if (c.slice) c.slice.heard[who] = text; };
const save = () => { fs.writeFileSync("out/clips.json", JSON.stringify(all, null, 1)); fs.writeFileSync("out/speed.json", JSON.stringify(speed, null, 1));  };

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
await cohere("c8", "dec8.gguf", true, () => true);
save(); console.log(clips.length, JSON.stringify(speed, null, 1));
