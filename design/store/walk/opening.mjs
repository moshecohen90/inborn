// The first screen of a new install and what each way out of it leads to, then the free documents of a month from the first one to the wall.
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
  check(label, seen.has("home") && !seen.has("opening") && top.includes(titleOf(who)), top);
}
const PLAY = { op: "value", testID: "opening-play" };
const said = (r) => r?.steps.filter((s) => s.op === "value").at(-1)?.value?.props.accessibilityLabel;

async function choice(chosen, who, theme) {
  await fresh(chosen, theme);
  const playing = said(await run(`${chosen}-chosen`, [press(`opening-${chosen}`), pause(1500), shot(`${chosen}-chosen`), press("opening-play"), pause(900), PLAY, shot(`${chosen}-playing`)], theme));
  const sentence = (await look()).get("opening-written");
  let after = playing;
  for (let i = 0; i < 30 && after === playing; i++) {
    await sleep(1000);
    after = said(await run("play", [PLAY], "live"));
  }
  check(`${chosen}-plays`, playing === words["recorder.pause"] && after === words["item.player.play"], `${playing} -> ${after}`);
  await run(`${chosen}-example`, [press("opening-example"), wait("item"), pause(1500), shot(`${chosen}-example`)], theme);
  const seen = await look();
  check(`${chosen}-example`, seen.get("item-heading")?.includes(titleOf(who)) && sentence && seen.get("item-document")?.includes(sentence), `${seen.get("item-heading")} | ${sentence}`);
  touch.back();
  await run(`${chosen}-home`, [wait("home"), pause(1200), shot(`${chosen}-home`)], theme);
  await ledBy(`${chosen}-home`, who);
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
  await choice("law", "lawyer", "light");
  await choice("medicine", "doctor", "dark");
  await choice("other", "lawyer", "light");

  await fresh("dictate", "light");
  const asked = await answering("dictate", [press("opening-dictate"), wait("recording", 60_000), pause(3000), shot("dictate-recorder")], "light", /^permission_allow(_foreground_only)?_button$/);
  const recorder = await look();
  check("dictate", asked.length && recorder.has("recording"), `${asked.join(", ")} | ${recorder.get("recording-time")}`);
  await run("dictate-stop", [press("recording-stop"), pause(4000), ...home], "light");
  check("dictate-home", (await look()).has("home"));

  await fresh("refused", "dark");
  await answering("refused", [press("opening-dictate"), wait("record-sheet", 60_000), pause(800), shot("refused-sheet"), press("record-sheet-close"), pause(800)], "dark", /^permission_deny(_and_dont_ask_again)?_button$/);
  check("refused", (await look()).has("home"));

  await fresh("back", "light");
  await run("back-chosen", [press("opening-medicine"), pause(1500)], "light");
  await launch();
  await run("back-again", [wait("opening", 60_000), pause(2500), shot("back-again")], "light");
  check("back-again", (await look()).has("opening"));
  touch.back();
  await run("back-home", [wait("home"), pause(1200), shot("back-home")], "light");
  await ledBy("back-home", "doctor");
  await launch();
  await run("back-later", [wait("home", 60_000), pause(1500)], "light");
  await ledBy("back-later", "doctor");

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
