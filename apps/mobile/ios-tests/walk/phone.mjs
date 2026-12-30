// The hands of a walk on a real iPhone over its cable: devicectl moves the files, WebDriverAgent (WDA=its address) is the finger. Changes no setting of the phone.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

export const PKG = "com.inbornapp.mobile.qa";
const { DEVICE, APP, WDA = "http://127.0.0.1:18177" } = process.env;
const temp = mkdtempSync(join(tmpdir(), "phone-walk-"));
const call = (cmd, args, timeout = 300_000) => spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 << 20, timeout });
const device = (...a) => call("xcrun", ["devicectl", "device", ...a, "--device", DEVICE]);
const inApp = ["--domain-type", "appDataContainer", "--domain-identifier", PKG];
const send = (from, rel) => device("copy", "to", ...inApp, "--source", from, "--destination", `Documents/${rel}`);
export const put = (rel, text) => {
  const file = join(temp, "put");
  writeFileSync(file, text);
  send(file, rel);
};
export const get = (rel) => {
  const file = join(temp, "got");
  rmSync(file, { recursive: true, force: true });
  device("copy", "from", ...inApp, "--source", `Documents/${rel}`, "--destination", file);
  try { return readFileSync(file, "utf8") || null; } catch { return null; }
};
export const clone = send;

const rq = (method, path, body) => {
  const args = ["-s", "-m", "60", "-X", method, WDA + path, ...(body ? ["-H", "Content-Type: application/json", "--data-binary", "@-"] : [])];
  try { return JSON.parse(spawnSync("curl", args, { input: body ? JSON.stringify(body) : undefined, encoding: "utf8", maxBuffer: 64 << 20 }).stdout); } catch { return {}; }
};
let session = "";
const wda = (method, path, body, again = false) => {
  if (!session) {
    session = rq("GET", "/status").sessionId ?? rq("POST", "/session", { capabilities: { alwaysMatch: { defaultAlertAction: "", shouldWaitForQuiescence: false } } }).sessionId;
    rq("POST", `/session/${session}/appium/settings`, { settings: { defaultAlertAction: "", respectSystemAlerts: true } });
  }
  const said = rq(method, `/session/${session}${path}`, body);
  if (said.value !== undefined && !said.value?.error) return said;
  /* The finger was started anew under the walk: its old session is gone with it. */
  session = "";
  return again ? said : wda(method, path, body, true);
};
/** What needs no session; the finger may be starting anew. */
const see = (path) => {
  for (let i = 0; i < 20; i++) {
    const { value } = rq("GET", path);
    if (value && !value.error) return value;
    spawnSync("perl", ["-e", "select(undef,undef,undef,2)"]);
  }
};
export const picture = (file) => writeFileSync(file, Buffer.from(see("/screenshot") ?? "", "base64"));
const processes = () => {
  const file = join(temp, "processes.json");
  device("info", "processes", "--json-output", file);
  try { return JSON.parse(readFileSync(file, "utf8")).result.runningProcesses; } catch { return []; }
};
export const pid = () => String(processes().find((p) => /\/Inborndev\.app\/[^/]+$/.test(p.executable ?? ""))?.processIdentifier ?? "");
/** The system's own question lies outside the app's tree. */
export const allow = () => typeof rq("GET", "/alert/text").value === "string" && wda("POST", "/alert/accept", { name: "Allow" });
export const quit = () => wda("POST", "/wda/apps/terminate", { bundleId: PKG });
/** Opens the app anew and waits for the bridge. */
export async function start(sleep) {
  const before = get("qa/boot.json");
  call("xcrun", ["devicectl", "device", "process", "launch", "--device", DEVICE, "--terminate-existing", PKG]);
  for (let i = 0; i < 60; i++) {
    const now = get("qa/boot.json");
    if (now && now !== before) return true;
    await sleep(1000);
  }
  return false;
}
export const front = (bundle) => wda("POST", "/wda/apps/activate", { bundleId: bundle });
/** Without APP the walk goes on with the app that is there. */
export function install() {
  if (APP) device("install", "app", APP);
  return true;
}
export function reinstall() {
  if (!APP) throw new Error("APP is needed to install anew");
  device("uninstall", "app", PKG);
  device("install", "app", APP);
}
export function nodes() {
  let tree = see("/source?format=json");
  if (typeof tree === "string") tree = JSON.parse(tree);
  const all = [];
  const visit = (n) => {
    const r = n.rect ?? {};
    if (["1", 1, true].includes(n.isVisible)) all.push({ id: n.name && n.name !== n.label ? n.name : "", text: n.label ?? "", desc: String(n.value ?? ""), type: n.type, b: [r.x, r.y, r.x + r.width, r.y + r.height] });
    (n.children ?? []).forEach(visit);
  };
  if (tree) visit(tree);
  return all;
}
const finger = (actions) => wda("POST", "/actions", { actions: [{ type: "pointer", id: "f", parameters: { pointerType: "touch" }, actions }] });
export const tap = (x, y, seconds = 0.08) => finger([{ type: "pointerMove", duration: 0, x, y }, { type: "pointerDown", button: 0 }, { type: "pause", duration: seconds * 1000 }, { type: "pointerUp", button: 0 }]);
export const swipe = (x1, y1, x2, y2, seconds = 0.4) => finger([{ type: "pointerMove", duration: 0, x: x1, y: y1 }, { type: "pointerDown", button: 0 }, { type: "pointerMove", duration: seconds * 1000, x: x2, y: y2 }, { type: "pointerUp", button: 0 }]);
export const night = () => {};
export const letters = () => {};
export const quietBar = () => {};
export const realBar = () => {};
/** The side button, and the way back; the phone has no passcode. */
export const lock = () => call("idevicediagnostics", ["-u", DEVICE, "sleep"], 30_000);
export const unlock = () => wda("POST", "/wda/unlock", {});
/** Copies a folder of the app to this Mac, for what a script must measure. */
export const pull = (rel, to) => device("copy", "from", ...inApp, "--source", `Documents/${rel}`, "--destination", to);
export const list = () => {
  const file = join(temp, "files.json");
  device("info", "files", "--domain-type", "appDataContainer", "--domain-identifier", PKG, "--subdirectory", "Documents", "--json-output", file);
  try { return JSON.parse(readFileSync(file, "utf8")).result.files; } catch { return []; }
};
export const megabytes = () => {
  const said = call("pymobiledevice3", ["developer", "dvt", "sysmon", "process", "single", "--udid", DEVICE, "-f", `pid=${pid()}`, "-k", "physFootprint"], 60_000).stdout ?? "";
  return Math.round(Number(/"physFootprint":\s*(\d+)/.exec(said)?.[1] ?? 0) / 1048576);
};
export const simctl = () => "";
export const saved = () => [];
/** A build signed for one phone has no share extension: the file lies in the app's own folder and is picked in Files. */
export const place = (file) => send(file, basename(file));
export async function pick(file, sleep) {
  const title = basename(file).replace(/\.[^.]+$/, "");
  const press = async (re) => {
    const n = nodes().find((v) => v.type !== "Application" && (re.test(v.text) || re.test(v.id)));
    if (!n) return false;
    tap((n.b[0] + n.b[2]) / 2, (n.b[1] + n.b[3]) / 2);
    await sleep(1500);
    return true;
  };
  const found = new RegExp(`^${title}`);
  for (let i = 0; i < 6; i++) {
    if (await press(found)) return true;
    for (const step of [/^Inborn \(dev\)/, /^On My iPhone$/, /^Browse$/]) if (await press(step)) break;
  }
  return false;
}
