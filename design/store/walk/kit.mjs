// Drives the QA build in an emulator: scripts for the in-app bridge, a finger for the rest, a picture on request.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/* The name says it all: a language, then "-large" (big letters), "-tablet", or whose dictation it is. */
export const name = process.argv[2] ?? "en";
export const locale = ["pt-BR", "zh-Hant"].find((l) => name.startsWith(l)) ?? name.slice(0, 2);
const scale = name.endsWith("-large") ? "1.3" : "1.0";
const size = name.endsWith("-tablet") ? "1600x2560@320" : "";
export const HERE = dirname(fileURLToPath(import.meta.url));
export const paper = (file) => join(HERE, "papers", file);
export const talkOf = (who) => join(HERE, "../../../apps/mobile/assets/examples", `example-${locale}-${who}.m4a`);
export const PKG = "com.inbornapp.mobile.qa";
export const DOC = `/data/data/${PKG}/files`;
export const OUT = "shots";
mkdirSync(OUT, { recursive: true });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
export const adb = (...a) => spawnSync("adb", a, { encoding: "utf8", maxBuffer: 64 << 20, timeout: 180_000 }).stdout ?? "";
export const sh = (cmd) => adb("shell", cmd);
let uid = "";
export const put = (rel, text) => {
  writeFileSync("tmp.bin", text);
  adb("push", "tmp.bin", "/data/local/tmp/t");
  const dest = `${DOC}/${rel}`;
  sh(`mkdir -p ${dest.slice(0, dest.lastIndexOf("/"))} && mv /data/local/tmp/t ${dest} && chown -R ${uid}:${uid} ${DOC} && chmod 600 ${dest} && restorecon -R ${DOC}`);
};
export const get = (rel) => {
  const r = spawnSync("adb", ["exec-out", `cat ${DOC}/${rel} 2>/dev/null`], { encoding: "utf8", maxBuffer: 64 << 20, timeout: 60_000 });
  return r.stdout || null;
};
export const prefs = (themeMode, now = Date.now()) => JSON.stringify({ installedAt: now - 12 * 86400e3, themeMode, locale, lock: { enabled: false, timeoutSec: 0, hideInSwitcher: false, screenshotProtection: false, wipeAfterFailed: null }, lockReminderShown: true, autoDeleteDays: 0, clipboardExpirySec: 0, contentSafety: true, dictationForm: null, meter: { outBytes: 0, inBytes: 0, lastTx: 0, lastRx: 0, since: now - 12 * 86400e3 } });

export function nodes() {
  for (let i = 0; i < 4; i++) {
    sh("uiautomator dump /sdcard/ui.xml");
    const xml = sh("cat /sdcard/ui.xml");
    const all = [...xml.matchAll(/<node [^>]*>/g)].map(([n]) => {
      const at = (k) => new RegExp(` ${k}="([^"]*)"`).exec(n)?.[1] ?? "";
      const b = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(at("bounds"));
      return { id: at("resource-id").replace(/^.*:id\//, ""), text: at("text"), desc: at("content-desc"), b: b ? b.slice(1).map(Number) : [0, 0, 0, 0] };
    });
    if (all.length) return all;
  }
  return [];
}
/* A finger, for what the bridge cannot do: a part of a segmented control, a long press, the back key. */
export const touch = {
  part: (id, i, n) => {
    const x = nodes().find((v) => v.id === id);
    if (!x) return log("  no node", id);
    const [l, t, r, b] = x.b;
    sh(`input tap ${Math.round(l + ((r - l) * (i + 0.5)) / n)} ${(t + b) >> 1}`);
  },
  hold: (re, nth = 0) => {
    const x = nodes().filter((v) => re.test(v.id))[nth];
    if (!x) { faults.push(`no node ${re}`); return log("  no node", String(re)); }
    const [l, t, r, b] = x.b;
    const [cx, cy] = [(l + r) >> 1, (t + b) >> 1];
    sh(`input swipe ${cx} ${cy} ${cx} ${cy} 900`);
  },
  /* The first of these that is on the screen: a button that stands there only in some states, or else its neighbour. */
  first: (...ids) => {
    const on = nodes();
    const x = ids.map((id) => on.find((v) => v.id === id)).find(Boolean);
    if (!x) { faults.push(`none of ${ids}`); return log("  none of", ids.join(" ")); }
    const [l, t, r, b] = x.b;
    sh(`input tap ${(l + r) >> 1} ${(t + b) >> 1}`);
  },
  back: () => sh("input keyevent 4"),
  swipeUp: () => sh("input swipe 500 1400 500 300 400"),
};

/* The emulator's own launcher stops answering on a loaded runner, and its dialog lands on every picture. */
export const clear = async () => {
  for (let i = 0; i < 5; i++) {
    const focus = sh("dumpsys window | grep mCurrentFocus");
    if (!/Not Responding|Application Error/.test(focus)) return;
    log("  dialog away:", focus.trim().slice(0, 120));
    sh("am force-stop com.google.android.apps.nexuslauncher; am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS");
    await sleep(1200);
  }
};
export const loud = [];
/* What did not go as written; a walk with any of these ends red. */
export const faults = [];

let seq = 0;
const acts = [];
export const act = (f) => ({ op: "screenshot", name: `act-${acts.push(f) - 1}` });
export async function run(label, steps, theme, timeout = 420_000) {
  const runId = `t${process.pid}-${seq++}`;
  put(`qa/in/${runId}.json`, JSON.stringify({ runId, steps }));
  const took = new Set();
  const until = Date.now() + timeout;
  let end = null;
  let last = "";
  let since = Date.now();
  while (Date.now() < until && !end) {
    let p = null;
    try { p = JSON.parse(get(`qa/out/${runId}/progress.json`) ?? "null"); } catch { /* half written */ }
    const mark = JSON.stringify(p);
    if (mark !== last) { last = mark; since = Date.now(); }
    /* An app that was sent to the back stands still for ever: say so and bring it back. */
    else if (Date.now() - since > 45_000) {
      const front = sh("dumpsys activity activities | grep -m1 topResumedActivity").trim();
      if (!front.includes(PKG)) { faults.push(`${theme} ${label}: the app was in the back at ${last.slice(0, 160)}`); log("  in the back:", front.slice(0, 140)); sh(`am start -n ${PKG}/.MainActivity`); }
      since = Date.now();
    }
    if (p?.awaiting && !took.has(p.awaiting)) {
      const m = /^act-(\d+)$/.exec(p.awaiting);
      if (m) await acts[+m[1]]();
      else {
        await sleep(700);
        await clear();
        writeFileSync(join(OUT, `${name}-${theme}-${p.awaiting}.png`), execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 64 << 20, timeout: 60_000 }));
      }
      put(`qa/ack/${runId}/${p.awaiting}.ok`, "ok");
      took.add(p.awaiting);
    }
    if (p?.state === "done" || p?.state === "crashed") end = p;
    else await sleep(400);
  }
  const r = JSON.parse(get(`qa/out/${runId}/result.json`) ?? "null");
  if (!r) { faults.push(`${theme} ${label}: no result`); log(label, "no result", JSON.stringify(end)); return null; }
  writeFileSync(join(OUT, `${name}-${theme}-${label}.json`), JSON.stringify(r, null, 1));
  log(label, theme, `${r.passed} ok, ${r.failed} failed`);
  for (const s of r.steps) if (!s.ok) faults.push(`${theme} ${label}: step ${s.i} ${JSON.stringify(steps[s.i])} ${String(s.detail).slice(0, 160)}`);
  for (const s of r.steps) if (!s.ok) log("  step", s.i, s.op, JSON.stringify(steps[s.i]), String(s.detail).slice(0, 200));
  for (const e of r.errors) {
    log("  console", String(e).slice(0, 300));
    if (/\[recordings\]|TypeError|ReferenceError|undefined/.test(String(e))) loud.push(`${theme} ${label}: ${e}`);
  }
  return r;
}
export async function launch() {
  sh(`am force-stop ${PKG}`);
  sh(`rm -rf ${DOC}/qa`);
  /* Started right after a clear, the new process can be killed along with the task Android is still removing: start it again. */
  for (let start = 0; start < 3; start++) {
    if (start) { log("  starting again"); sh(`am force-stop ${PKG}`); await sleep(3000); }
    sh(`am start -W -a android.intent.action.VIEW -d inborn:// ${PKG}`);
    for (let i = 0; i < 60; i++) {
      if (get("qa/boot.json")) return;
      await sleep(1000);
    }
  }
  writeFileSync(join(OUT, `${name}-noboot.png`), execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 64 << 20, timeout: 60_000 }));
  writeFileSync(join(OUT, `${name}-noboot.log`), adb("logcat", "-d", "-t", "3000"));
  throw new Error("the bridge never answered");
}

export const shot = (n) => ({ op: "screenshot", name: n });
export const press = (testID) => ({ op: "press", testID });
export const hold = (testID) => ({ op: "press", testID, long: true });
export const wait = (testID, timeoutMs = 15000) => ({ op: "waitFor", testID, timeoutMs });
export const go = (url) => ({ op: "deeplink", url: `inborn://${url}` });
export const pause = (ms) => ({ op: "sleep", ms });
export const sheet = (open, id, n) => [press(open), wait(id), pause(500), shot(n), press(`${id}-close`), pause(600)];

/* A status bar with nothing in it but 9:41; a change of screen size brings the real one back. */
export const quietBar = () => sh("settings put global sysui_demo_allowed 1; am broadcast -a com.android.systemui.demo -e command enter; am broadcast -a com.android.systemui.demo -e command clock -e hhmm 0941; am broadcast -a com.android.systemui.demo -e command notifications -e visible false; am broadcast -a com.android.systemui.demo -e command battery -e level 100 -e plugged false");

/** The phone's own bar: the demo bar cannot show the airplane. */
export const realBar = () => sh("am broadcast -a com.android.systemui.demo -e command exit");

export async function setUp() {
  adb("root"); await sleep(3000); adb("wait-for-device");
  adb("install", "-r", "-g", process.env.APK);
  uid = /userId=(\d+)/.exec(sh(`dumpsys package ${PKG}`))?.[1] ?? /appId=(\d+)/.exec(sh(`dumpsys package ${PKG}`))?.[1];
  log("uid", uid);
  if (scale !== "1.0") sh(`settings put system font_scale ${scale}`);
  if (size) { const [px, dpi] = size.split("@"); sh(`wm size ${px}`); sh(`wm density ${dpi}`); }
  sh("settings put global hide_error_dialogs 1; am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS");
  sh("settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 1");
  sh("cmd connectivity airplane-mode enable");
  quietBar();
  adb("logcat", "-c");
}
