// What the walks written for Android do not ask, one part at a time. On a real iPhone: PHONE=1 DEVICE=<udid> [APP=<signed .app>] PARTS=update,downloads,… node run.mjs device en-doctor
// Makes no sound: nothing is played, and the microphone part keeps no word of the room it stood in.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PKG, faults, go, hands, launch, log, nodes, paper, pause, pid, prefs, press, put, run, setUp, shot, sleep, talkOf, tap, wait } from "./kit.mjs";
import { check, finish, items, look, question, texts } from "./real.mjs";

const parts = (process.env.PARTS ?? "").split(",");
const MIN = 60_000;
const gone = (testID, timeoutMs) => ({ op: "waitFor", testID, gone: true, timeoutMs });
const seconds = (seen) => (seen.get("recording-time") ?? "").split(":").reduce((sum, part) => sum * 60 + Number(part.replace(/\D/g, "")), 0);
const tapOn = (n) => tap((n.b[0] + n.b[2]) / 2, (n.b[1] + n.b[3]) / 2);
/** The steps run by the app's own clock while this side does something else and watches the memory. */
async function timed(label, steps, meanwhile = async () => {}) {
  let over = false;
  let peak = 0;
  const doing = run(label, steps, "live", 40 * MIN).finally(() => (over = true));
  await meanwhile(() => over);
  while (!over) {
    peak = Math.max(peak, hands.megabytes());
    await sleep(1000);
  }
  const r = await doing;
  const took = r?.steps.filter((s) => s.op === "waitFor").map((s) => `${s.testID ?? s.detail} ${(s.ms / 1000).toFixed(1)} s`).join(" | ");
  check(label, r && !r.failed, `${took} | peak ${peak} MB`);
  return r;
}
/** Picked in Files, as a person does; the clock starts when the app has it. */
async function imported(file, label, then) {
  await run(`${label}-home`, [go(""), wait("home"), pause(800)], "live");
  const before = new Set(items(await look()));
  hands.place(file);
  await timed(label, [press("open-file"), wait("item", 2 * MIN), ...then], async () => {
    await sleep(2500);
    if (!(await hands.pick(file, sleep))) faults.push(`Files does not show ${file}`);
  });
  await run(`${label}-home`, [go(""), wait("home"), pause(800)], "live");
  return items(await look()).find((v) => !before.has(v));
}
const heard = [wait("item-text", 20 * MIN)];
const bytesOf = (status = "") => {
  const m = /([\d.,]+)\s*(KB|MB|GB)/.exec(status);
  return m ? Number(m[1].replace(",", ".")) * { KB: 1 / 1000, MB: 1, GB: 1000 }[m[2]] : 0;
};
/** Where a download stands, in MB and in the app's words. */
async function standing(id) {
  const seen = await look();
  const said = seen.get(`model-status-${id}`) ?? "";
  return { mb: bytesOf(said), said, seen, ready: seen.has(`remove-${id}`), paused: seen.has(`resume-${id}`) };
}
async function until(id, done, minutes = 20) {
  const from = Date.now();
  let now = await standing(id);
  let line = "";
  while (!now.ready && !done(now) && Date.now() - from < minutes * MIN) {
    if (now.said !== line) log(id, Math.round((Date.now() - from) / 1000), "s", (line = now.said));
    await sleep(1500);
    now = await standing(id);
  }
  return { ...now, seconds: (Date.now() - from) / 1000 };
}
const PARTS = {
  /** Installed over an older version, started as its owner would: what it opens on, and what became of the old files. */
  async update() {
    await run("update", [pause(4000), shot("after-update"), { op: "dump" }], "live");
    log(texts(await look(), /./).slice(0, 1500));
    for (const f of hands.list().filter((v) => v.resources?.isDirectory !== true)) log("file", f.relativePath ?? f.name, f.metadata?.size ?? f.size ?? "");
  },
  /** Both models come from our own address: left for another app on the way, closed and opened again, and with the network gone. */
  async downloads() {
    const storage = [go("settings/storage"), pause(1500)];
    const begin = (id) => [...storage, { op: "scrollTo", testID: `install-${id}` }, press(`install-${id}`), wait("confirm-download"), pause(500), shot(`confirm-${id}`), press("confirm-download"), pause(1000)];
    await run("speech-begin", begin("speech-cohere"), "live");
    const first = await until("speech-cohere", (n) => n.mb > 90);
    log("speed", (first.mb / first.seconds).toFixed(1), "MB/s");
    await run("speech-going", [shot("downloading")], "live");
    const left = await standing("speech-cohere");
    hands.front("com.apple.Preferences");
    await sleep(20_000);
    hands.front(PKG);
    await sleep(1500);
    const back = await standing("speech-cohere");
    check("download-left-and-back", back.ready || back.mb >= left.mb - 5, `${left.said} -> ${back.said}`);
    if (!back.ready) {
      const next = await until("speech-cohere", (n) => n.mb > back.mb + 40);
      hands.front("com.apple.Preferences");
      await sleep(4000);
      hands.quit();
      await sleep(1000);
      await launch();
      await run("speech-again", [...storage, shot("download-after-close")], "live");
      const again = await standing("speech-cohere");
      if (again.paused) await run("speech-resume", [press("resume-speech-cohere"), pause(1500)], "live");
      const now = await standing("speech-cohere");
      check("download-closed-and-opened", now.ready || now.mb >= next.mb - 5, `${next.said} -> ${again.said}${again.paused ? " (Resume)" : ""} -> ${now.said}`);
    }
    const speech = await until("speech-cohere", () => false);
    check("speech-ready", speech.ready, speech.said);
    await run("writer-begin", begin("writer"), "live");
    const some = await until("writer", (n) => n.mb > 150);
    log("speed", (some.mb / some.seconds).toFixed(1), "MB/s");
    await run("writer-offline", [{ op: "network", offline: true }, pause(3000), shot("download-offline")], "live");
    const off = await standing("writer");
    await run("writer-online", [{ op: "network", offline: false }, pause(8000)], "live");
    const on = await standing("writer");
    check("download-offline-and-on", on.ready || (on.mb >= off.mb && on.mb >= some.mb), `${some.said} -> ${off.said} -> ${on.said}`);
    const writer = await until("writer", () => false);
    check("writer-ready", writer.ready, writer.said);
    await run("models-after", [...storage, shot("models-after")], "live");
  },
  async models() {
    await run("storage", [go("settings/storage"), pause(1500), shot("models-before"), { op: "dump" }], "live");
    log(texts(await look(), /./));
  },
  async backup() {
    const r = await run("backup", [{ op: "backup" }], "live");
    check("backup", r && !r.failed, JSON.stringify(r?.steps[0]?.value ?? r?.steps[0]?.detail));
  },
  async opening() {
    for (const theme of ["light", "dark"]) {
      put("prefs.json", JSON.stringify({ ...JSON.parse(prefs(theme)), openingSeen: undefined }));
      await launch();
      await run("opening", [wait("opening", MIN), pause(2500), shot("opening"), press("opening-continue"), wait("opening-proof"), pause(1200), shot("opening-proof"), press("opening-continue"), wait("opening-first"), pause(1200), shot("opening-first"), press("opening-later"), wait("paywall-title"), pause(4000), shot("premium-step"), { op: "dump" }], theme);
      log(texts(await look(), /^(paywall|price|buy)/));
      await run("first-home", [press("close-paywall"), gone("paywall"), wait("home"), pause(1500), shot("home")], theme);
    }
    put("prefs.json", prefs("light"));
    await launch();
  },
  async dictation() {
    const id = await imported(talkOf("doctor"), "imported", heard);
    await timed("sorted", [go(`item/${id}`), wait("item"), wait("item-kind"), shot("kind"), press("item-kind-dictation"), wait("item-status", 5000), gone("item-status", 20 * MIN), pause(500), shot("sorted")]);
    log(texts(await look(), /^(item-heading|line-\d+)$/));
    await timed("visit", [press("make-form"), wait("forms-sheet"), pause(500), press("pick-visit"), wait("item-status", 8000), gone("item-status", 20 * MIN), pause(500), shot("visit")]);
    await timed("referral", [press("doc-more"), wait("forms-sheet"), pause(500), press("pick-referral"), wait("item-status", 8000), gone("item-status", 20 * MIN), pause(500), shot("referral")]);
    log(texts(await look(), /^(item-heading|section-)/));
    await question(id, "What was her blood pressure today?", "ask");
    await question(null, "What is her phone number?", "ask-also");
  },
  async papers() {
    const lease = await imported(paper("lease.pdf"), "paper", [wait("item-text", 5 * MIN), pause(800), shot("paper")]);
    await question(lease, "How much is the security deposit, and when is it returned?", "ask-paper");
    const photo = await imported(paper("clinic.jpg"), "photo", [wait("item-text", 5 * MIN), pause(800), shot("photo")]);
    await question(photo, "When is the next appointment, and what should she bring?", "ask-photo");
  },
  async mic() {
    await run("mic-home", [go(""), wait("home"), pause(800)], "live");
    const before = new Set(items(await look()));
    let over = false;
    const begin = run("mic-begin", [press("record-talk"), wait("recording", MIN), pause(3000), shot("recording")], "live").finally(() => (over = true));
    while (!over) {
      await sleep(800);
      const allow = nodes().find((n) => n.id === "permission_allow_button");
      if (allow) tapOn(allow);
      else hands.allow?.();
    }
    await begin;
    const first = await look();
    const from = Date.now();
    check("mic-began", first.has("recording"), `${first.get("recording-time")} | ${first.get("recording-state")}`);
    const holds = async (label) => {
      const now = await look();
      const passed = Math.round((Date.now() - from) / 1000);
      check(label, Math.abs(seconds(now) - seconds(first) - passed) < 8, `${now.get("recording-time")} after ${passed} s | ${now.get("recording-state")}`);
    };
    hands.lock();
    await sleep(60_000);
    hands.unlock();
    await sleep(2000);
    hands.front(PKG);
    await sleep(1500);
    await holds("mic-locked");
    hands.front("com.apple.Preferences");
    await sleep(40_000);
    hands.front(PKG);
    await sleep(1500);
    await holds("mic-other-app");
    await run("mic-pause", [press("recording-pause"), pause(1500), shot("paused")], "live");
    const still = seconds(await look());
    await sleep(5000);
    check("mic-paused", seconds(await look()) === still, String(still));
    await run("mic-stop", [press("recording-pause"), pause(4000), press("recording-stop"), pause(4000), go(""), wait("home"), pause(1000)], "live");
    const mine = items(await look()).find((v) => !before.has(v));
    const at = mkdtempSync(join(tmpdir(), "mic-"));
    hands.pull("recordings", join(at, "recordings"));
    for (const f of readdirSync(join(at, "recordings"), { recursive: true, encoding: "utf8" }).filter((v) => mine && v.includes(mine))) {
      const said = spawnSync("ffmpeg", ["-i", join(at, "recordings", f), "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" }).stderr;
      log("mic-file", f, /Duration: [^,]+/.exec(said)?.[0], /mean_volume.*/.exec(said)?.[0], /max_volume.*/.exec(said)?.[0]);
    }
    rmSync(at, { recursive: true });
    if (mine) await run("mic-forget", [go(`item/${mine}`), wait("item"), pause(800), press("open-menu"), wait("item-menu"), pause(400), press("item-delete"), pause(500), press("item-delete-go"), wait("home"), pause(800)], "live");
    check("mic-forgotten", mine && !items(await look()).includes(mine));
  },
  async voiceover() {
    const said = [];
    const bare = (label) => {
      // The keyboard's own space key carries no words; it is the system's, not ours.
      for (const n of nodes()) if (n.id !== "space" && /Button|Switch|TextField|TextView|Link/.test(n.type) && !n.text.trim() && !n.desc.trim()) said.push(`${label}: ${n.type} ${n.id} ${n.b}`);
    };
    const [id] = items(await look());
    for (const [label, steps] of Object.entries({
      home: [go(""), wait("home")], talk: [press("record-talk"), wait("record-sheet")], item: [press("record-sheet-close"), pause(600), go(`item/${id}`), wait("item")],
      menu: [press("open-menu"), wait("item-menu")], share: [press("item-menu-close"), pause(600), press("open-share"), wait("share-sheet")], ask: [press("share-sheet-close"), pause(600), press("open-ask"), wait("ask-sheet")],
      settings: [press("ask-sheet-close"), pause(600), go("settings"), wait("settings")], storage: [go("settings/storage")], proof: [go("proof")], paywall: [go("paywall"), wait("paywall-title")], search: [go("search")],
    })) {
      await run(`vo-${label}`, [...steps, pause(1200)], "live");
      bare(label);
      log("SAID", label, nodes().filter((n) => n.text).map((n) => `${n.type}:${n.text.replace(/\s+/g, " ").slice(0, 60)}`).join(" / ").slice(0, 1500));
    }
    check("voiceover", !said.length, said.join("\n"));
  },
};

await setUp();
/* An update is met with the prefs its owner left; every other part starts at home. */
if (!parts.includes("update")) {
  hands.quit();
  put("prefs.json", JSON.stringify({ ...JSON.parse(prefs("light")), ...JSON.parse(hands.get("prefs.json") ?? "{}"), openingSeen: true }));
}
await launch();
log("pid", pid());
await finish(async () => {
  for (const part of parts) await PARTS[part]();
});
