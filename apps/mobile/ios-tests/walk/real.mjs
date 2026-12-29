// What design/store/walk/real.mjs does on Android, for an iPhone simulator: the models, a file shared in, waiting, questions, times and memory.
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { DEVICE, OUT, PKG, clone, container, faults, get, go, launch, log, name, nodes, pause, pid, prefs, press, put, run, setUp, shot, simctl, sleep, tap, wait } from "./kit.mjs";

const MODELS = ["cohere-transcribe-2.0-nano-Q8_0.gguf", "mmproj-cohere-transcribe-2.0-nano-Q8_0.gguf", "Ternary-Bonsai-2-4B-Q2_0.gguf"];
const GROUP = `group.${PKG}`;
export const report = [];
const MIN = 60_000;
let top = 0;
const memory = () => {
  const now = Math.round(Number(spawnSync("ps", ["-o", "rss=", "-p", pid() || "0"], { encoding: "utf8" }).stdout) / 1024);
  return { now, peak: (top = Math.max(top, now)) };
};
export const look = async () => {
  const r = await run("look", [{ op: "dump" }], "live", 120_000);
  return new Map((r?.steps[0]?.nodes ?? []).map((n) => [n.testID, n.text]).reverse());
};
let phase = 0;
export async function stage(label, steps, done, maxMinutes) {
  const nn = String(++phase).padStart(2, "0");
  top = 0;
  const from = Date.now();
  const began = await run(`${nn}-${label}`, steps, "live");
  const lost = !!began?.steps.some((s) => !s.ok && /^waitFor item never/.test(s.detail));
  let seen;
  let line = "";
  for (;;) {
    seen = await look();
    if (done(seen)) break;
    const status = `${seen.get("item-status") ?? seen.get("importing") ?? seen.get("ask-answer") ?? ""}`.replace(/\s+/g, " ").slice(0, 110);
    if (status !== line) log(label, Math.round((Date.now() - from) / 1000), "s", (line = status), JSON.stringify(memory()));
    if (["item-retry", "not-read", "scan-close"].some((id) => seen.has(id))) { log(label, "STOPPED:", seen.get("item-status") ?? seen.get("not-read") ?? "the file was refused"); break; }
    if (lost || Date.now() - from > maxMinutes * MIN) { log(label, lost ? "THE ITEM DID NOT OPEN" : "GAVE UP"); break; }
    if (!pid()) { log(label, "THE APP DIED"); break; }
    await sleep(2000);
  }
  const ok = done(seen);
  const m = memory();
  await run(`${nn}-${label}-shot`, [pause(600), shot(`${nn}-${label}`)], "live");
  report.push({ label, ok, seconds: Math.round((Date.now() - from) / 1000), memory: m, screen: Object.fromEntries(seen) });
  writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 1));
  log(label, ok ? "DONE" : "NOT DONE", report.at(-1).seconds, "s", JSON.stringify(m));
  return seen;
}
const ID = /^item-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-z]{8,9}-[0-9a-z]{1,4}-[0-9a-z]{4,8})$/;
export const items = (seen) => [...seen.keys()].map((k) => ID.exec(k)?.[1]).filter(Boolean);

/** Hands the file over the way the share extension does: a copy in the App Group, its description in the group's defaults, then the app's address. */
export function handOver(file, type) {
  const folder = container(GROUP);
  const at = join(folder, basename(file));
  copyFileSync(file, at);
  const about = [{ path: pathToFileURL(at).href, fileName: basename(file), fileSize: statSync(file).size, mimeType: type, type: type.startsWith("image/") ? 0 : 2 }];
  simctl("spawn", DEVICE, "defaults", "write", GROUP, "inbornShareKey", "-data", Buffer.from(JSON.stringify(about)).toString("hex"));
  simctl("openurl", DEVICE, `inborn://dataUrl=inbornShareKey#${type.startsWith("image/") ? "media" : "file"}`);
}
/** iOS may ask whether the app may be opened. */
const allowOpening = async () => {
  for (let i = 0; i < 4; i++) {
    const open = nodes().find((n) => n.type === "Button" && /^(Open|Öffnen|開く)$/.test(n.text));
    if (open) return tap((open.b[0] + open.b[2]) / 2, (open.b[1] + open.b[3]) / 2);
    await sleep(700);
  }
};
export async function share(file, type, label, minutes) {
  await run("back-home", [go(""), wait("home"), pause(1000)], "live");
  const before = new Set(items(await look()));
  handOver(file, type);
  await allowOpening();
  const fresh = (seen) => items(seen).find((v) => !before.has(v));
  const arrived = await stage(label, [pause(2000)], (seen) => (seen.has("item") || !!fresh(seen)) && !seen.has("importing"), minutes);
  let mine = fresh(arrived);
  if (!mine) {
    await run("back-home", [go(""), wait("home"), pause(1000)], "live");
    mine = fresh(await look());
  }
  log(label, "item", mine);
  return mine;
}
export const texts = (seen, re) => [...seen].filter(([k]) => re.test(k)).map(([k, v]) => `${k}: ${v}`).join("\n");
export const check = (label, ok, said = "") => {
  log(label, ok ? "DONE" : "NOT DONE", said);
  report.push({ label, ok: !!ok, seconds: 0, memory: {}, screen: { said } });
};
export async function paywall(label, steps, theme = "premium") {
  await run(label, [...steps, wait("paywall-title"), pause(1500), shot(label)], theme);
  const seen = await look();
  check(label, seen.has("paywall-title") && seen.has("paywall-values") && [...seen.keys()].some((k) => k.startsWith("price-")), texts(seen, /^(paywall-|price-|owned)/));
  await run(`${label}-close`, [press("close-paywall"), pause(1200)], theme);
}
const asks = (q) => [{ op: "type", testID: "ask-input", text: q }, pause(300), press("ask-send"), pause(1500)];
const answered = (s) => s.has("ask-answer") && !s.has("ask-stop");
export async function question(id, q, label) {
  const seen = await stage(label, [...(id ? [go(`item/${id}`), wait("item"), pause(1200), press("open-ask"), wait("ask-input")] : []), ...asks(q)], answered, 90);
  log("Q", q, "\nA", texts(seen, /^(ask-answer|ask-no-source|source-)/));
}

/** The models lie in `MODELS_DIR` once the app itself has fetched them; a clone takes no room on the disk. */
export async function ready({ before = () => {}, now = Date.now() } = {}) {
  await setUp();
  before();
  put("prefs.json", prefs("light", now));
  for (const m of MODELS) {
    const kept = join(process.env.MODELS_DIR ?? "models", m);
    if (existsSync(kept)) clone(kept, `models/${m}`);
  }
  await launch();
  for (let i = 0; i < 120; i++) {
    const have = Object.keys(JSON.parse(get("models/vault.json") ?? "{}").installs ?? {});
    if (have.length >= 2) { log("installed", have.join(" ")); break; }
    await sleep(3000);
  }
}

export async function finish(work) {
  try { await work(); } finally {
    writeFileSync(join(OUT, `${name}-faults.txt`), faults.join("\n"));
    for (const r of report) log(r.label.padEnd(12), r.ok ? "ok " : "NO ", String(r.seconds).padStart(5), "s  peak", r.memory.peak, "MB");
    if (!report.length || report.some((r) => !r.ok)) process.exitCode = 1;
  }
}
