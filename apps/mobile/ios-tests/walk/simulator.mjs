// The hands of a walk on an iPhone simulator: its files lie on this Mac, idb is the finger.
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

export const PKG = "com.inbornapp.mobile.qa";
const { DEVICE, APP } = process.env;
const GROUP = `group.${PKG}`;
const call = (cmd, args, timeout = 180_000) => spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 << 20, timeout }).stdout ?? "";
export const simctl = (...a) => call("xcrun", ["simctl", ...a]);
const idb = (...a) => call("idb", [...a, "--udid", DEVICE], 60_000);
let home = "";
/** The container moves with every install, as it does on a phone after an update. */
const container = (kind = "data") => simctl("get_app_container", DEVICE, PKG, kind).trim();
const doc = (rel) => join((home ||= container()), "Documents", rel);
export const put = (rel, text) => {
  mkdirSync(dirname(doc(rel)), { recursive: true });
  writeFileSync(doc(rel), text);
};
export const get = (rel) => {
  try { return readFileSync(doc(rel), "utf8") || null; } catch { return null; }
};
export const clone = (from, rel) => { mkdirSync(dirname(doc(rel)), { recursive: true }); cpSync(from, doc(rel), { mode: 2 }); };
export const picture = (file) => simctl("io", DEVICE, "screenshot", file);
export const pid = () => {
  const running = simctl("spawn", DEVICE, "launchctl", "list");
  /* A Mac with its hands full says nothing at all; that is no word about the app. */
  if (!running.trim()) return "unknown";
  return /^(\d+)\s/m.exec(running.split("\n").filter((l) => l.includes(`UIKitApplication:${PKG}[`)).join("\n"))?.[1] ?? "";
};
export const quit = () => simctl("terminate", DEVICE, PKG);
/** Opens the app anew and waits for the bridge. */
export async function start(sleep) {
  quit();
  rmSync(doc("qa"), { recursive: true, force: true });
  simctl("launch", DEVICE, PKG);
  for (let i = 0; i < 90 && !get("qa/boot.json"); i++) await sleep(1000);
  return !!get("qa/boot.json");
}
export const front = (bundle) => simctl("launch", DEVICE, bundle);
export function install() {
  simctl("install", DEVICE, APP);
  simctl("privacy", DEVICE, "grant", "microphone", PKG);
  home = "";
  return !!container();
}
/** As it comes from the store; the keychain outlives the app, as it does on a phone. */
export function reinstall() {
  quit();
  simctl("uninstall", DEVICE, PKG);
  simctl("install", DEVICE, APP);
  home = "";
}
export function nodes() {
  for (let i = 0; i < 4; i++) {
    try {
      const all = JSON.parse(idb("ui", "describe-all"));
      if (all.length) return all.map((n) => ({ id: n.AXUniqueId ?? "", text: n.AXLabel ?? "", desc: String(n.AXValue ?? ""), type: n.type, b: [n.frame.x, n.frame.y, n.frame.x + n.frame.width, n.frame.y + n.frame.height].map(Math.round) }));
    } catch { /* asked too early */ }
  }
  return [];
}
export const tap = (x, y, seconds) => idb("ui", "tap", String(Math.round(x)), String(Math.round(y)), ...(seconds ? ["--duration", String(seconds)] : []));
export const swipe = (x1, y1, x2, y2, seconds = 0.4) => idb("ui", "swipe", ...[x1, y1, x2, y2].map((v) => String(Math.round(v))), "--duration", String(seconds));
export const night = (on) => simctl("ui", DEVICE, "appearance", on ? "dark" : "light");
export const letters = (size) => simctl("ui", DEVICE, "content_size", size);
export const quietBar = () => simctl("status_bar", DEVICE, "override", "--time", "9:41", "--batteryState", "charged", "--batteryLevel", "100", "--cellularBars", "4", "--wifiBars", "3");
export const realBar = () => simctl("status_bar", DEVICE, "clear");
export const megabytes = () => Math.round(Number(call("ps", ["-o", "rss=", "-p", pid() || "0"])) / 1024);
/** Hands the file over the way the share extension does: a copy in the App Group, its description in the group's defaults, then the app's address. */
export function handOver(file, type) {
  const group = container(GROUP);
  const at = join(group, basename(file));
  copyFileSync(file, at);
  const about = [{ path: pathToFileURL(at).href, fileName: basename(file), fileSize: statSync(file).size, mimeType: type, type: type.startsWith("image/") ? 0 : 2 }];
  simctl("spawn", DEVICE, "defaults", "write", join(group, "Library/Preferences", GROUP), "inbornShareKey", "-data", Buffer.from(JSON.stringify(about)).toString("hex"));
  simctl("openurl", DEVICE, `inborn://dataUrl=inbornShareKey#${type.startsWith("image/") ? "media" : "file"}`);
}
/** What "Save to Files" left on this phone, the newest first: in the phone's own folder or in the app's. */
export const saved = (kind) => {
  const groups = join(homedir(), "Library/Developer/CoreSimulator/Devices", DEVICE, "data/Containers/Shared/AppGroup");
  return [...readdirSync(groups).map((g) => join(groups, g, "File Provider Storage")), doc("")].filter((d) => existsSync(d))
    .flatMap((d) => readdirSync(d).filter((f) => f.endsWith(`.${kind}`)).map((f) => join(d, f))).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
};
