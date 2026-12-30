// What the walks with the real models share: put the models in, share a file, wait for the app, ask a question, write down times and memory.
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DOC, OUT, PKG, adb, faults, get, go, launch, log, name, pause, prefs, press, put, run, setUp, sh, shot, sleep, wait } from "./kit.mjs";

const MODELS = ["cohere-transcribe-2.0-nano-Q8_0.gguf", "mmproj-cohere-transcribe-2.0-nano-Q8_0.gguf", "Ternary-Bonsai-2-4B-Q2_0.gguf"];
export const report = [];
const MIN = 60_000;
const memory = () => {
  const s = sh(`cat /proc/$(pidof ${PKG})/status`);
  const mb = (k) => Math.round(Number(new RegExp(`${k}:\\s+(\\d+)`).exec(s)?.[1] ?? 0) / 1024);
  return { now: mb("VmRSS"), peak: mb("VmHWM") };
};
/* What the app itself holds on the screen, by testID; of two alike the upper one, which is the newer answer. */
export const look = async () => {
  const r = await run("look", [{ op: "dump" }], "live", 120_000);
  return new Map((r?.steps[0]?.nodes ?? []).map((n) => [n.testID, n.text]).reverse());
};
let phase = 0;
/** Does the steps, then waits for `done`, and writes down how long it took and what stood on the screen. */
export async function stage(label, steps, done, maxMinutes) {
  const nn = String(++phase).padStart(2, "0");
  sh(`echo 5 > /proc/$(pidof ${PKG})/clear_refs`);
  const from = Date.now();
  const began = await run(`${nn}-${label}`, steps, "live");
  /* Without the item's page there is nothing whose result could still come. */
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
    if (!sh(`pidof ${PKG}`).trim()) { log(label, "THE APP DIED"); break; }
    await sleep(8000);
  }
  const ok = done(seen);
  const m = memory();
  await run(`${nn}-${label}-shot`, [pause(600), shot(`${nn}-${label}`)], "live");
  report.push({ label, ok, seconds: Math.round((Date.now() - from) / 1000), memory: m, screen: Object.fromEntries(seen) });
  writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 1));
  /* The device keeps only its newest lines, and a step may last an hour. */
  writeFileSync(join(OUT, `${nn}-${label}.log`), adb("logcat", "-d", "-t", "4000").split("\n").filter((l) => /ReactNativeJS|RNLlama|llama|whisper|inborn|AndroidRuntime|lowmemory/i.test(l)).join("\n"));
  log(label, ok ? "DONE" : "NOT DONE", report.at(-1).seconds, "s", JSON.stringify(m));
  return seen;
}
/* The ids the app gives its items; the item page has names of its own that begin the same way, such as item-position. */
const ID = /^item-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-z]{8,9}-[0-9a-z]{1,4}-[0-9a-z]{4,8})$/;
export const items = (seen) => [...seen.keys()].map((k) => ID.exec(k)?.[1]).filter(Boolean);
/** Shares a file into the app the way another app does; answers with the id of the item it became. */
export async function share(file, type, label, minutes) {
  await run("back-home", [go(""), wait("home"), pause(1000)], "live");
  const before = new Set(items(await look()));
  const device = `/sdcard/Download/${file.split("/").pop()}`;
  adb("push", file, device);
  sh(`am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://${device}; content call --uri content://media --method scan_file --arg ${device}`);
  await sleep(4000);
  const id = /_id=(\d+)/.exec(sh(`content query --uri content://media/external/file --projection _id --where "_data like '%${device.split("/").pop()}'"`))?.[1];
  const uri = `content://media/external/file/${id}`;
  log("share", device, uri, sh(`su 2000 am start -n ${PKG}/.MainActivity -a android.intent.action.SEND -d ${uri} -t ${type} --eu android.intent.extra.STREAM ${uri} --grant-read-uri-permission`).trim());
  const fresh = (seen) => items(seen).find((v) => !before.has(v));
  /* A sound opens its own page at once, a paper stays in the list; the id is read in the list. */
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
/** Does the steps and expects the paywall, with its reason and a price, then goes back. */
export async function paywall(label, steps, theme = "premium") {
  await run(label, [...steps, wait("paywall-title"), pause(1500), shot(label)], theme);
  const seen = await look();
  check(label, seen.has("paywall-title") && seen.has("paywall-values") && [...seen.keys()].some((k) => k.startsWith("price-")), texts(seen, /^(paywall-|price-|owned)/));
  await run(`${label}-close`, [press("close-paywall"), pause(1200)], theme);
}
const asks = (q) => [{ op: "type", testID: "ask-input", text: q }, pause(300), press("ask-send"), pause(1500)];
const answered = (s) => s.has("ask-answer") && !s.has("ask-stop");
/** With `id` null the question goes into the sheet that is already open, after the one before it. */
export async function question(id, q, label) {
  const seen = await stage(label, [...(id ? [go(`item/${id}`), wait("item"), pause(1200), press("open-ask"), wait("ask-input")] : []), ...asks(q)], answered, 90);
  log("Q", q, "\nA", texts(seen, /^(ask-answer|ask-no-source|source-)/));
}

export async function ready({ before = () => {}, now = Date.now() } = {}) {
  /* The faster build only where the emulator passes the wide instructions through. */
  const wide = /\bavx2\b/.test(sh("cat /proc/cpuinfo")) && existsSync("avx2.apk");
  process.env.APK = wide ? "avx2.apk" : "plain.apk";
  log("apk", process.env.APK, sh("grep -m1 -i 'model name' /proc/cpuinfo").trim(), sh("grep MemTotal /proc/meminfo").trim());
  await setUp();
  before();
  sh("svc power stayon true");
  put("prefs.json", prefs("light", now));
  sh(`mkdir -p ${DOC}/models`);
  for (const m of MODELS) {
    execFileSync("adb", ["push", `models/${m}`, "/data/local/tmp/m"], { stdio: "ignore" });
    sh(`mv /data/local/tmp/m ${DOC}/models/${m}`);
  }
  put("models/.nothing", "");
  log("models", sh(`ls -l ${DOC}/models`));
  await launch();
  for (let i = 0; i < 120; i++) {
    const have = Object.keys(JSON.parse(get("models/vault.json") ?? "{}").installs ?? {});
    if (have.length >= 2) { log("installed", have.join(" ")); break; }
    await sleep(5000);
  }
}

export async function finish(work) {
  try { await work(); } finally {
    writeFileSync(join(OUT, `${name}-live.log`), adb("logcat", "-d", "-t", "20000"));
    writeFileSync(join(OUT, `${name}-crash.log`), adb("logcat", "-b", "crash", "-d"));
    for (const r of report) log(r.label.padEnd(12), r.ok ? "ok " : "NO ", String(r.seconds).padStart(5), "s  peak", r.memory.peak, "MB");
    for (const f of faults) log("FAULT", f);
    if (!report.length || report.some((r) => !r.ok) || faults.length) process.exitCode = 1;
  }
}
