// The two screens of a new install and what each way out of them leads to, then the free documents of a month from the first one to the wall.
import { execFileSync } from "node:child_process";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HERE, OUT, PKG, act, get, go, launch, locale, name, nodes, pause, press, put, run, setUp, sh, shot, sleep, talkOf, touch, wait } from "./kit.mjs";
import { check, finish, items, look, paywall, ready, share, stage, texts } from "./real.mjs";

const app = join(HERE, "../../..");
const FREE = Number(/FREE_DOCUMENTS = (\d+)/.exec(readFileSync(join(app, "packages/core/src/recordings/allowance.ts"), "utf8"))[1]);
const words = JSON.parse(readFileSync(join(app, `packages/i18n/locales/${locale}.json`), "utf8"));
const titleOf = (who) => JSON.parse(readFileSync(talkOf(who).replace(/m4a$/, "json"), "utf8")).title;
const OPENING = /^(opening|check-opening)/;
const FREE_LINES = /^(free-|item-walled|make-form|standing-form)/;
const night = (theme) => sh(`cmd uimode night ${theme === "dark" ? "yes" : "no"}`);
const used = (n) => [{ op: "documentsUsed", n }, pause(600)];
const open = (id) => [go(`item/${id}`), wait("item"), pause(1500)];
const home = [go(""), wait("home"), pause(1200)];

/** As it comes from the store: no files, no answers to the system's questions. */
async function fresh(label, theme) {
  sh(`pm clear ${PKG}`);
  night(theme);
  await launch();
  await run(`${label}-new`, [wait("opening", 60_000), pause(2500), shot(`${label}-new`)], theme);
  const seen = await look();
  check(`${label}-new`, seen.has("opening") && !seen.has("home") && seen.get("opening-written"), texts(seen, OPENING));
}
/** Home, with the example of this profession above the other one. */
async function ledBy(label, who) {
  const seen = await look();
  const [first] = items(seen).slice(-1);
  const top = seen.get(`item-${first}`) ?? "";
  check(label, seen.has("home") && !seen.has("opening") && !seen.has("paywall") && top.includes(titleOf(who)), top);
}
const FIRST_PRICE = /^(paywall-(title|once|price-offline|free|continue|why)|price-|buy-|owned)/;
/** The second screen: what Premium is and costs, with a way on that costs nothing. */
async function offered(label) {
  const seen = await look();
  const has = (re) => [...seen.keys()].some((k) => re.test(k));
  check(label, seen.has("paywall-values") && has(/^price-(?!loading)/) && has(/^buy-/) && seen.get("paywall-free") === words["paywall.free"] && !seen.has("paywall-why"), texts(seen, FIRST_PRICE));
}
/* No store answers in an emulator: the price stands there once the screen stops waiting for one. */
const onward = (label, by = "opening-continue") => [press(by), wait("paywall-title"), wait("paywall-price-offline"), pause(700), shot(label)];
const gone = (testID) => ({ ...wait(testID), gone: true });
/* Home stands behind the second screen all along. */
const arrive = (label) => [gone("paywall"), wait("home"), pause(1200), shot(label)];
const PLAY = { op: "value", testID: "opening-play" };
const said = (r) => r?.steps.filter((s) => s.op === "value").at(-1)?.value?.props.accessibilityLabel;

async function choice(chosen, who, theme, leave) {
  await fresh(chosen, theme);
  const playing = said(await run(`${chosen}-chosen`, [press(`opening-${chosen}`), pause(1500), shot(`${chosen}-chosen`), press("opening-play"), pause(900), PLAY, shot(`${chosen}-playing`)], theme));
  let after = playing;
  for (let i = 0; i < 30 && after === playing; i++) {
    await sleep(1000);
    after = said(await run("play", [PLAY], "live"));
  }
  check(`${chosen}-plays`, playing === words["recorder.pause"] && after === words["item.player.play"], `${playing} -> ${after}`);
  await run(`${chosen}-premium`, onward(`${chosen}-premium`), theme);
  await offered(`${chosen}-premium`);
  if (typeof leave === "function") leave();
  await run(`${chosen}-home`, [...(typeof leave === "string" ? [press(leave)] : []), ...arrive(`${chosen}-home`)], theme);
  await ledBy(`${chosen}-home`, who);
  await launch();
  await run(`${chosen}-later`, [wait("home", 60_000), pause(1500)], theme);
  await ledBy(`${chosen}-later`, who);
}
/** Does the steps while a finger answers what the system asks in front of the app, with the button whose id fits. */
async function answering(label, steps, theme, button) {
  let over = false;
  const asked = [];
  const doing = run(label, steps, theme).finally(() => (over = true));
  while (!over) {
    await sleep(1000);
    const b = nodes().find((n) => button.test(n.id));
    if (!b) continue;
    asked.push(b.text);
    writeFileSync(join(OUT, `${name}-${theme}-${label}-asked-${asked.length}.png`), execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 64 << 20, timeout: 60_000 }));
    sh(`input tap ${(b.b[0] + b.b[2]) >> 1} ${(b.b[1] + b.b[3]) >> 1}`);
    await sleep(1500);
  }
  await doing;
  return asked;
}
/** Shared in, and said to be one's own dictation. */
async function dictated(who, label) {
  const file = `${label}.m4a`;
  copyFileSync(talkOf(who), file);
  const id = await share(file, "audio/mp4", label, 20);
  await stage(`${label}-heard`, [...open(id), wait("item-kind"), press("item-kind-dictation"), pause(1500)], (s) => !s.has("item-status") && (s.has("item-text") || s.has("item-document")), 90);
  return id;
}
async function shown(label, steps, theme, right) {
  await run(label, [...steps, shot(label)], theme);
  const seen = await look();
  check(label, right(seen), texts(seen, FREE_LINES));
}

await setUp();
await finish(async () => {
  await choice("law", "lawyer", "light", "close-paywall");
  await choice("medicine", "doctor", "dark", touch.back);
  await choice("other", "lawyer", "light", "paywall-free");

  await fresh("dictate", "light");
  await run("dictate-premium", [...onward("dictate-premium", "opening-skip"), press("paywall-free"), ...arrive("dictate-first")], "light");
  const asked = await answering("dictate", [press("record"), wait("recording", 60_000), pause(3000), shot("dictate-recorder")], "light", /^permission_allow(_foreground_only)?_button$/);
  const recorder = await look();
  check("dictate", asked.length && recorder.has("recording"), `${asked.join(", ")} | ${recorder.get("recording-time")}`);
  await run("dictate-stop", [press("recording-stop"), pause(4000), ...home], "light");
  check("dictate-home", (await look()).has("home"));

  await fresh("refused", "dark");
  await run("refused-first", [...onward("refused-premium"), press("close-paywall"), ...arrive("refused-first")], "dark");
  await answering("refused", [press("record"), wait("record-sheet", 60_000), pause(800), shot("refused-sheet"), press("record-sheet-close"), pause(800)], "dark", /^permission_deny(_and_dont_ask_again)?_button$/);
  check("refused", (await look()).has("home"));

  /* Left before the second screen, the first one stands there again. */
  await fresh("back", "light");
  await run("back-chosen", [press("opening-medicine"), pause(1500)], "light");
  touch.back();
  await sleep(2500);
  const front = sh("dumpsys activity activities | grep -m1 topResumedActivity");
  check("back-leaves", !front.includes(PKG), front.trim());
  await launch();
  await run("back-again", [wait("opening", 60_000), pause(2500), shot("back-again")], "light");
  check("back-again", (await look()).has("opening"));

  /* A document and back, two quick taps, then the app is gone while the second screen stands: none of it asks twice. */
  await run("terms", [press("opening-continue"), wait("paywall-title"), pause(900), press("paywall-terms"), wait("legal-terms"), pause(1500), shot("terms")], "light");
  touch.back();
  await run("terms-back", [gone("legal-terms"), wait("paywall-price-offline"), pause(900), shot("terms-back")], "light");
  await offered("terms-back");
  await launch();
  await run("killed", [wait("home", 60_000), pause(1500), shot("killed-home")], "light");
  await ledBy("killed", "doctor");

  await fresh("twice", "light");
  const button = nodes().find((n) => n.id === "opening-continue").b;
  const [x, y] = [(button[0] + button[2]) >> 1, (button[1] + button[3]) >> 1];
  sh(`input tap ${x} ${y} & input tap ${x} ${y} & wait`);
  await run("twice", [wait("paywall-price-offline"), pause(700), press("close-paywall"), ...arrive("twice-home")], "light");
  await ledBy("twice", "lawyer");

  await fresh("owner", "light");
  await run("owner", [{ op: "setTier", tier: "pro" }, pause(800), press("opening-continue"), ...arrive("owner-home")], "light");
  check("owner", !(await look()).has("paywall-title"));

  await fresh("bought", "dark");
  await run("bought", [...onward("bought-before"), { op: "setTier", tier: "pro" }, pause(1500), shot("bought")], "dark");
  const has = await look();
  check("bought", has.has("owned") && has.has("paywall-continue") && !has.has("paywall-free"), texts(has, FIRST_PRICE));
  await run("bought-home", [press("paywall-continue"), ...arrive("bought-home")], "dark");

  sh("settings put system font_scale 2.0");
  await fresh("large", "light");
  await run("large", [...onward("large-premium"), act(touch.swipeUp), pause(900), shot("large-premium-2")], "light");
  await offered("large");
  await run("large-home", [press("paywall-free"), ...arrive("large-home")], "light");
  sh("settings put system font_scale 1.0");

  sh(`pm clear ${PKG}`);
  night("light");
  await ready();
  await shown("updated", [wait("home", 60_000), pause(1500)], "light", (s) => s.has("home") && !s.has("opening"));

  const first = await dictated("lawyer", "first");
  await shown("forms", [...open(first), press("make-form"), wait("forms-sheet"), pause(600)], "light", (s) => s.get("free-rule")?.includes(FREE));
  await stage("attendance", [press("pick-attendance"), pause(2500)], (s) => !s.has("item-status") && s.has("item-document"), 120);
  await shown("many-left", [...used(FREE - 6), ...open(first)], "light", (s) => s.has("item-document") && !s.has("free-left"));
  await shown("few-left", [...used(FREE - 5), ...open(first), wait("free-left"), act(() => [1, 2, 3, 4].forEach(touch.swipeUp)), pause(1200)], "light", (s) => s.get("free-left")?.includes(5) && s.get("free-left").includes(FREE));

  await shown("used-home", [...used(FREE), ...home], "light", (s) => s.has("standing-form") && s.has("free-until"));
  const walled = await dictated("doctor", "walled");
  await shown("walled", open(walled), "light", (s) => s.get("item-walled")?.includes(FREE) && s.has("item-text") && !s.has("make-form") && !s.has("item-document"));
  await paywall("walled-paywall", [press("item-walled-go")], "light");
  const later = await dictated("lawyer", "later");
  await shown("later", open(later), "light", (s) => !s.has("item-walled") && s.get("make-form")?.includes(words["gate.locked.pro"]));
  await paywall("later-paywall", [press("make-form")], "light");
  await shown("counted-goes-on", [...open(first), press("doc-more"), wait("forms-sheet"), pause(600)], "light", (s) => s.has("pick-client"));

  put("prefs.json", JSON.stringify({ ...JSON.parse(get("prefs.json")), themeMode: "dark" }));
  await launch();
  await shown("used-home", [wait("home", 60_000), pause(1500)], "dark", (s) => s.has("free-until"));
  await shown("walled", open(walled), "dark", (s) => s.has("item-walled"));
  await paywall("walled-paywall", [press("item-walled-go")], "dark");
  await shown("settings", [go("settings"), wait("settings"), pause(1000)], "dark", (s) => s.has("row-pro"));

  await shown("premium-home", [{ op: "setTier", tier: "pro" }, pause(800), ...home], "dark", (s) => s.has("standing-form") && !s.has("free-until"));
  await shown("premium-item", open(walled), "dark", (s) => !s.has("item-walled") && s.has("make-form") && !s.get("make-form").includes(words["gate.locked.pro"]));
});
