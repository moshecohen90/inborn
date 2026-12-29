// The same hands as design/store/walk/kit.mjs, on an iPhone simulator: the bridge for what has a testID, a finger (idb) for the rest.
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/* The name says it all: a language, then "-large" (big letters), "-tablet" (an iPad in DEVICE), or whose dictation it is. */
export const name = process.argv[3] ?? "en";
export const locale = ["pt-BR", "zh-Hant"].find((l) => name.startsWith(l)) ?? name.slice(0, 2);
export const HERE = join(dirname(fileURLToPath(import.meta.url)), "../../../../design/store/walk");
export const paper = (file) => join(HERE, "papers", file);
export const talkOf = (who) => join(HERE, "../../../apps/mobile/assets/examples", `example-${locale}-${who}.m4a`);
export const PKG = "com.inbornapp.mobile.qa";
export const DEVICE = process.env.DEVICE;
export const OUT = "shots";
mkdirSync(OUT, { recursive: true });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const call = (cmd, args, timeout = 180_000) => spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 << 20, timeout });
export const simctl = (...a) => call("xcrun", ["simctl", ...a]).stdout ?? "";
const idb = (...a) => call("idb", [...a, "--udid", DEVICE], 60_000).stdout ?? "";
let home = "";
/** The container moves with every install, as it does on a phone after an update. */
export const container = (kind = "data") => simctl("get_app_container", DEVICE, PKG, kind).trim();
export const doc = (rel) => join((home ||= container()), "Documents", rel);
export const put = (rel, text) => {
  mkdirSync(dirname(doc(rel)), { recursive: true });
  writeFileSync(doc(rel), text);
};
export const get = (rel) => {
  try { return readFileSync(doc(rel), "utf8") || null; } catch { return null; }
};
export const DOC = "";
export const picture = (file) => simctl("io", DEVICE, "screenshot", file);
export const prefs = (themeMode, now = Date.now()) => JSON.stringify({ installedAt: now - 12 * 86400e3, themeMode, locale, lock: { enabled: false, timeoutSec: 0, hideInSwitcher: false, screenshotProtection: false, wipeAfterFailed: null }, lockReminderShown: true, autoDeleteDays: 0, clipboardExpirySec: 0, contentSafety: true, dictationForm: null, meter: { outBytes: 0, inBytes: 0, lastTx: 0, lastRx: 0, since: now - 12 * 86400e3 } });

export const pid = () => /^(\d+)\s.*UIKitApplication:([^[]+)/m.exec(simctl("spawn", DEVICE, "launchctl", "list").split("\n").filter((l) => l.includes(`UIKitApplication:${PKG}[`)).join("\n"))?.[1] ?? "";
export const quit = () => simctl("terminate", DEVICE, PKG);
/** As it comes from the store; the keychain outlives the app, as it does on a phone. */
export function reinstall() {
  quit();
  simctl("uninstall", DEVICE, PKG);
  simctl("install", DEVICE, process.env.APP);
  home = "";
}

/* The two answers to the system's question about the microphone, under the names Android gives them. */
const ANSWERS = [[/^(Allow|Erlauben|許可)$/, "permission_allow_button"], [/^(Don.t Allow|Nicht erlauben|許可しない)$/, "permission_deny_button"]];
const idOf = (n) => n.AXUniqueId || (n.type === "Button" && ANSWERS.find(([re]) => re.test(n.AXLabel ?? ""))?.[1]) || "";
export function nodes() {
  for (let i = 0; i < 4; i++) {
    try {
      const all = JSON.parse(idb("ui", "describe-all"));
      if (all.length) return all.map((n) => ({ id: idOf(n), text: n.AXLabel ?? "", desc: String(n.AXValue ?? ""), type: n.type, b: [n.frame.x, n.frame.y, n.frame.x + n.frame.width, n.frame.y + n.frame.height].map(Math.round) }));
    } catch { /* asked too early */ }
  }
  return [];
}
export const tap = (x, y, ...more) => idb("ui", "tap", String(Math.round(x)), String(Math.round(y)), ...more);
export const swipe = (x1, y1, x2, y2, seconds = 0.4) => idb("ui", "swipe", ...[x1, y1, x2, y2].map((v) => String(Math.round(v))), "--duration", String(seconds));
const middle = ({ b: [l, t, r, b] }) => [(l + r) / 2, (t + b) / 2];
export const size = () => nodes().find((n) => n.type === "Application")?.b.slice(2) ?? [440, 956];
export const touch = {
  part: (id, i, n) => {
    const x = nodes().find((v) => v.id === id);
    if (!x) return log("  no node", id);
    const [l, t, r, b] = x.b;
    tap(l + ((r - l) * (i + 0.5)) / n, (t + b) / 2);
  },
  hold: (re, nth = 0) => {
    const x = nodes().filter((v) => re.test(v.id))[nth];
    if (!x) { faults.push(`no node ${re}`); return log("  no node", String(re)); }
    tap(...middle(x), "--duration", "0.9");
  },
  /** iOS has no back key: a finger from the left edge. */
  back: () => { const [w, h] = size(); swipe(1, h / 2, w * 0.8, h / 2, 0.3); },
  swipeUp: () => { const [w, h] = size(); swipe(w / 2, h * 0.72, w / 2, h * 0.2, 0.3); },
};
export const clear = async () => {};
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
    else if (Date.now() - since > 45_000) {
      if (!pid()) { faults.push(`${theme} ${label}: THE APP DIED at ${last.slice(0, 160)}`); log("  the app died"); break; }
      since = Date.now();
    }
    if (p?.awaiting && !took.has(p.awaiting)) {
      const m = /^act-(\d+)$/.exec(p.awaiting);
      if (m) await acts[+m[1]]();
      else {
        await sleep(700);
        picture(join(OUT, `${name}-${theme}-${p.awaiting}.png`));
      }
      put(`qa/ack/${runId}/${p.awaiting}.ok`, "ok");
      took.add(p.awaiting);
    }
    if (p?.state === "done" || p?.state === "crashed") end = p;
    else await sleep(300);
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
  quit();
  rmSync(doc("qa"), { recursive: true, force: true });
  simctl("launch", DEVICE, PKG);
  for (let i = 0; i < 90; i++) {
    if (get("qa/boot.json")) return;
    await sleep(1000);
  }
  picture(join(OUT, `${name}-noboot.png`));
  throw new Error("the bridge never answered");
}

export const shot = (n) => ({ op: "screenshot", name: n });
/* Files leave an iPhone through the system's own sheet, so there is no save button of ours: "Save to Files" opens the screen whose Save the walk presses. */
const toFiles = async () => {
  for (let i = 0; i < 20; i++) {
    const row = nodes().find((n) => /^(Save to Files|In Dateien sichern|.?ファイル.?に保存)$/.test(n.text));
    if (row) return tap(...middle(row));
    await sleep(1000);
  }
  faults.push("the system's sheet has no Save to Files");
};
export const press = (testID) => (testID === "share-save" ? { op: "sleep", ms: 300 } : { op: "press", testID });
export const hold = (testID) => ({ op: "press", testID, long: true });
export const wait = (testID, timeoutMs = 15000) => (testID !== "share-save" ? { op: "waitFor", testID, timeoutMs } : timeoutMs > 15000 ? { op: "sleep", ms: 6000 } : act(toFiles));
export const go = (url) => ({ op: "deeplink", url: `inborn://${url}` });
export const pause = (ms) => ({ op: "sleep", ms });
export const sheet = (open, id, n) => [press(open), wait(id), pause(500), shot(n), press(`${id}-close`), pause(600)];

export const quietBar = () => simctl("status_bar", DEVICE, "override", "--time", "9:41", "--batteryState", "charged", "--batteryLevel", "100", "--cellularBars", "4", "--wifiBars", "3");
export const realBar = () => simctl("status_bar", DEVICE, "clear");

/** What "Save to Files" left on this phone, the newest first: in the phone's own folder or in the app's. */
const saved = (kind) => {
  const groups = join(homedir(), "Library/Developer/CoreSimulator/Devices", DEVICE, "data/Containers/Shared/AppGroup");
  return [...readdirSync(groups).map((g) => join(groups, g, "File Provider Storage")), doc("")].filter((d) => existsSync(d))
    .flatMap((d) => readdirSync(d).filter((f) => f.endsWith(`.${kind}`)).map((f) => join(d, f))).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
};

const LETTERS = { "1.0": "large", "1.3": "extra-extra-extra-large", "2.0": "accessibility-extra-large" };
/* What the walks say to Android's shell, in this phone's words. */
const SAYS = [
  [/^am force-stop /, () => quit()],
  [/^pm clear /, () => reinstall()],
  [/^cmd uimode night (yes|no)/, (m) => simctl("ui", DEVICE, "appearance", m[1] === "yes" ? "dark" : "light")],
  [/^settings put system font_scale (\S+)/, (m) => simctl("ui", DEVICE, "content_size", LETTERS[m[1]])],
  [/^input tap (\d+) (\d+)/, (m) => tap(+m[1], +m[2])],
  [/^input swipe (\d+) (\d+) (\d+) (\d+) (\d+)/, (m) => swipe(+m[1], +m[2], +m[3], +m[4], m[5] / 1000)],
  [/^dumpsys activity activities/, () => (pid() ? PKG : "")],
  [/^pidof /, () => pid()],
  [/^ls -t \/sdcard\/Download\/\*\.(\w+)/, (m) => saved(m[1]).join("\n")],
  [/^rm -f \/sdcard\/Download\/\*\.(\w+)/, (m) => saved(m[1]).forEach((f) => rmSync(f))],
];
export const sh = (cmd) => cmd.split(";").map((one) => {
  const said = one.trim();
  for (const [re, does] of SAYS) {
    const m = re.exec(said);
    if (m) return does(m) ?? "";
  }
  if (said && !/^(svc|setprop|date|echo|settings put global|mkdir|cmd connectivity)/.test(said)) log("  not said to an iPhone:", said.slice(0, 120));
  return "";
}).join("\n");
export const adb = (verb, from, to) => (verb === "pull" ? (copyFileSync(from, to), "") : "");

export async function setUp() {
  if (!DEVICE || !existsSync(process.env.APP ?? "")) throw new Error("DEVICE (a booted simulator) and APP (the .app) are needed");
  const id = execFileSync("/usr/libexec/PlistBuddy", ["-c", "Print CFBundleIdentifier", join(process.env.APP, "Info.plist")], { encoding: "utf8" }).trim();
  if (id !== PKG) throw new Error(`not the test app: ${id}`);
  simctl("install", DEVICE, process.env.APP);
  simctl("privacy", DEVICE, "grant", "microphone", PKG);
  home = "";
  log("container", container() ? "ok" : "none");
  if (name.endsWith("-large")) simctl("ui", DEVICE, "content_size", LETTERS["1.3"]);
  else simctl("ui", DEVICE, "content_size", LETTERS["1.0"]);
  quietBar();
}
export const clone = (from, rel) => { mkdirSync(dirname(doc(rel)), { recursive: true }); cpSync(from, doc(rel), { mode: 2 }); };
