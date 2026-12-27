// What is free and what Premium opens, on two recordings longer than the free half hour: the gift, the locked rest, the paywall, the files and the question across everything.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { OUT, adb, go, launch, log, name, nodes, pause, press, run, sh, shot, sleep, talkOf, touch, wait } from "./kit.mjs";
import { finish, look, question, ready, report, share, stage, texts } from "./real.mjs";

const HERS = /Helen Carter/;
const PATIENTS = /Linda Harris/;
/* One talk at the start, silence, the other talk after minute 36: past the free half hour and its three minutes of grace. */
const long = (first, last, file) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", talkOf(first), "-i", talkOf(last), "-filter_complex",
  "[0]aresample=16000,aformat=channel_layouts=mono,apad=whole_dur=2160[a];[1]aresample=16000,aformat=channel_layouts=mono[b];[a][b]concat=n=2:v=0:a=1", "-c:a", "aac", "-b:a", "48k", file]);
const check = (label, ok, said = "") => {
  log(label, ok ? "DONE" : "NOT DONE", said);
  report.push({ label, ok: !!ok, seconds: 0, memory: {}, screen: { said } });
};
const open = (id) => [go(`item/${id}`), wait("item"), pause(1500)];
/* A file from outside waits for its answer. */
const talk = (id) => [...open(id), press("item-kind-talk"), pause(1500)];
const has = (seen, re) => [...seen.keys()].some((k) => re.test(k));

/** Waits for the words and the notes; a phone that writes slowly asks first. */
async function heard(id, label, steps = open(id)) {
  const words = (s) => s.has("item-write") || (!s.has("item-status") && (s.has("item-text") || s.has("item-notes")));
  const seen = await stage(label, steps, words, 120);
  return seen.has("item-write") ? stage(`${label}-notes`, [press("item-write"), pause(2500)], (s) => !s.has("item-status"), 60) : seen;
}
/** The whole text of an item; the list holds only what is near the screen. */
async function textOf(id) {
  await run("text", open(id), "live");
  if ((await look()).has("doc-text")) await run("text-view", [press("doc-text"), pause(1200)], "live");
  const lines = new Map();
  for (let i = 0; i < 8; i++) {
    for (const [k, v] of await look()) if (/^line-\d+$/.test(k)) lines.set(k, v);
    touch.swipeUp();
    await sleep(900);
  }
  return [...lines].sort(([a], [b]) => a.slice(5) - b.slice(5)).map(([, v]) => v).join("\n");
}
/** Does the steps and expects the paywall, with its reason and a price, then goes back. */
async function paywall(label, steps) {
  await run(label, [...steps, wait("paywall-title"), pause(1500), shot(label)], "premium");
  const seen = await look();
  check(label, seen.has("paywall-title") && seen.has("paywall-values") && has(seen, /^price-/), texts(seen, /^(paywall-|price-|owned)/));
  await run(`${label}-close`, [press("close-paywall"), pause(1200)], "premium");
}
/** The system's own screen for a new file stands in front of the app: its button is pressed by a finger. */
async function saveScreen(label) {
  for (let i = 0; i < 40; i++) {
    const button = nodes().find((n) => n.id === "button1" || /^save$/i.test(n.text));
    if (button) {
      writeFileSync(join(OUT, `${name}-premium-${label}-system.png`), execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 64 << 20, timeout: 60_000 }));
      const [l, t, r, b] = button.b;
      sh(`input tap ${(l + r) >> 1} ${(t + b) >> 1}`);
      return true;
    }
    await sleep(1000);
  }
  return false;
}
async function save(id, view, kind, reads) {
  const label = `save-${kind}`;
  sh(`rm -f /sdcard/Download/*.${kind}`);
  await run(`${label}-open`, [...open(id), ...(view ? [press(view), pause(1200)] : []), press("open-share"), wait("share-sheet"), pause(500), shot(`${label}-kinds`), press(`share-${kind}`), wait("share-save"), pause(600)], "premium");
  const [, tapped] = await Promise.all([run(label, [press("share-save"), pause(3000), wait("share-save", 60_000), shot(label)], "premium"), saveScreen(label)]);
  const seen = await look();
  const file = sh(`ls -t /sdcard/Download/*.${kind}`).split("\n")[0].trim();
  if (file) adb("pull", file, join(OUT, `saved.${kind}`));
  const text = existsSync(join(OUT, `saved.${kind}`)) ? reads(join(OUT, `saved.${kind}`)) : "";
  check(label, tapped && HERS.test(text), `${file} | ${seen.get("share-save")} | ${text.length} characters`);
  await run(`${label}-close`, [press("share-sheet-close"), pause(800)], "premium");
}

await ready();
await finish(async () => {
  long("lawyer", "doctor", "first-hearing.m4a");
  long("doctor", "lawyer", "second-hearing.m4a");

  const gift = await share("first-hearing.m4a", "audio/mp4", "first", 30);
  const given = await heard(gift, "first-heard", talk(gift));
  await run("gift", [pause(500), shot("gift")], "premium");
  check("gift-card", given.has("item-gift") && !given.has("item-locked"), texts(given, /^item-(gift|locked|heading)$/));
  const whole = await textOf(gift);
  check("gift-whole", HERS.test(whole) && PATIENTS.test(whole), whole);

  const second = await share("second-hearing.m4a", "audio/mp4", "second", 30);
  const half = await heard(second, "second-heard", talk(second));
  check("second-locked", half.has("item-locked") && !half.has("item-gift"), texts(half, /^item-(gift|locked|heading)$/));
  const part = await textOf(second);
  check("second-half", PATIENTS.test(part) && !HERS.test(part), part);
  await run("locked", [...open(second), shot("locked")], "premium");
  await paywall("paywall-rest", [press("item-unlock")]);
  await paywall("paywall-files", [...open(second), press("open-share"), wait("share-sheet"), pause(500), press("share-docx")]);
  await paywall("paywall-ask", [go("search"), wait("search"), pause(600), press("ask-all")]);

  await run("premium", [{ op: "setTier", tier: "pro" }, pause(1000)], "premium");
  const rest = await heard(second, "rest-heard");
  await run("unlocked", [pause(500), shot("unlocked")], "premium");
  check("rest-open", !rest.has("item-locked"), texts(rest, /^item-(gift|locked|stale|heading)$/));
  const all = await textOf(second);
  check("rest-whole", PATIENTS.test(all) && HERS.test(all), all);

  const chip = rest.has("doc-text") ? "doc-text" : null;
  await save(second, chip, "docx", (f) => spawnSync("unzip", ["-p", f, "word/document.xml"], { encoding: "utf8" }).stdout ?? "");
  await save(second, chip, "srt", (f) => spawnSync("cat", [f], { encoding: "utf8" }).stdout ?? "");

  await run("ask-all", [go("search"), wait("search"), pause(600), press("ask-all"), wait("ask-input"), pause(500)], "premium");
  await question(null, "How much was the deposit?", "ask-all");
  await run("ask-all-shot", [pause(500), shot("ask-all")], "premium");

  await launch();
  const after = await textOf(second);
  check("after-closing", PATIENTS.test(after) && HERS.test(after), after);
});
