// The three steps of a new install, the Premium page after them and what each way out leads to, then the free documents of a month from the first one to the wall.
import { execFileSync } from "node:child_process";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HERE, OUT, PKG, act, get, go, launch, locale, name, nodes, pause, press, put, run, setUp, sh, shot, sleep, talkOf, touch, wait } from "./kit.mjs";
import { check, finish, look, paywall, ready, share, stage, texts } from "./real.mjs";

const app = join(HERE, "../../..");
const FREE = Number(/FREE_DOCUMENTS = (\d+)/.exec(readFileSync(join(app, "packages/core/src/recordings/allowance.ts"), "utf8"))[1]);
const words = JSON.parse(readFileSync(join(app, `packages/i18n/locales/${locale}.json`), "utf8"));
const OPENING = /^opening/;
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
  check(`${label}-new`, seen.has("opening") && seen.has("opening-skip") && !seen.has("home") && !seen.has("paywall"), texts(seen, OPENING));
}
const FIRST_PRICE = /^(paywall-(title|once|price-offline|free|continue|why)|price-|buy-|owned)/;
/** What Premium is and costs, with a way on that costs nothing. */
async function offered(label) {
  const seen = await look();
  const has = (re) => [...seen.keys()].some((k) => re.test(k));
  check(label, seen.has("paywall-values") && has(/^price-(?!loading)/) && has(/^buy-/) && seen.get("paywall-free") === words["paywall.free"] && !seen.has("paywall-why"), texts(seen, FIRST_PRICE));
}
const toProof = [press("opening-continue"), wait("opening-proof"), pause(900)];
const toFirst = [...toProof, press("opening-continue"), wait("opening-first"), pause(900)];
/* The model stays where it is: a walk without a store has nothing to fetch it from. */
const onward = act(() => touch.first("opening-later", "opening-continue"));
/* No store answers in an emulator: the price stands there once the screen stops waiting for one. */
const toPremium = (label) => [...toFirst, onward, wait("paywall-title"), wait("paywall-price-offline"), pause(700), shot(label)];
const gone = (testID) => ({ ...wait(testID), gone: true });
/* Home stands behind the Premium page all along. */
const arrive = (label) => [gone("paywall"), wait("home"), pause(1200), shot(label)];
/** The phone's home, with nothing of the opening left over it. A closed sheet still answers to its own name; only an open one has rows. */
const plain = (seen) => seen.has("home") && !seen.has("opening") && !seen.has("paywall") && ![...seen.keys()].some((k) => k.startsWith("begin-"));

/** Through the three steps with one thing chosen to begin with; it stands open once the Premium page is gone, and only that once. */
async function begun(chosen, theme, leave, right) {
  await fresh(chosen, theme);
  await run(`${chosen}-chosen`, [...toFirst, press(`opening-first-${chosen}`), pause(600), shot(`${chosen}-chosen`)], theme);
  await run(`${chosen}-premium`, [onward, wait("paywall-price-offline"), pause(700), shot(`${chosen}-premium`)], theme);
  await offered(`${chosen}-premium`);
  if (typeof leave === "function") leave();
  await run(`${chosen}-lands`, [...(typeof leave === "string" ? [press(leave)] : []), gone("paywall"), pause(2500), shot(`${chosen}-lands`)], theme);
  const there = await look();
  check(`${chosen}-lands`, right(there), [...there.keys()].filter((k) => /^(begin|chat|empty|home|composer)/.test(k)).join(" "));
  await launch();
  await run(`${chosen}-later`, [wait("home", 60_000), pause(1500), shot(`${chosen}-later`)], theme);
  check(`${chosen}-later`, plain(await look()));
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
  await begun("ask", "light", "close-paywall", (s) => s.has("empty-headline"));
  await begun("paper", "dark", touch.back, (s) => s.has("begin-scan") && s.has("begin-file"));
  await begun("talk", "light", "paywall-free", (s) => s.has("begin-dictate") && s.has("begin-talk"));

  await fresh("dictate", "light");
  await run("dictate-first", [press("opening-skip"), ...arrive("dictate-first")], "light");
  check("dictate-first", plain(await look()));
  const asked = await answering("dictate", [press("dictate"), wait("recording", 60_000), pause(3000), shot("dictate-recorder")], "light", /^permission_allow(_foreground_only)?_button$/);
  const recorder = await look();
  check("dictate", asked.length && recorder.has("recording"), `${asked.join(", ")} | ${recorder.get("recording-time")}`);
  await run("dictate-stop", [press("recording-stop"), pause(4000), ...home], "light");
  check("dictate-home", (await look()).has("home"));

  await fresh("refused", "dark");
  await run("refused-first", [press("opening-skip"), ...arrive("refused-first")], "dark");
  await answering("refused", [press("dictate"), wait("record-sheet", 60_000), pause(800), shot("refused-sheet"), press("record-sheet-close"), pause(800)], "dark", /^permission_deny(_and_dont_ask_again)?_button$/);
  check("refused", (await look()).has("home"));

  /* The phone's own back goes one step back, and only from the first step out of the app. */
  await fresh("back", "light");
  await run("back-third", toFirst, "light");
  touch.back();
  await run("back-second", [wait("opening-proof"), pause(900), shot("back-second")], "light");
  touch.back();
  await run("back-first", [wait("opening"), pause(900), shot("back-first")], "light");
  touch.back();
  await sleep(2500);
  const front = sh("dumpsys activity activities | grep -m1 topResumedActivity");
  check("back-leaves", !front.includes(PKG), front.trim());
  await launch();
  await run("back-again", [wait("opening", 60_000), pause(2500), shot("back-again")], "light");
  check("back-again", (await look()).has("opening"));

  /* A document and back, then the app is gone while the Premium page stands: none of it asks twice. */
  await run("terms", [...toPremium("terms-before"), press("paywall-terms"), wait("legal-terms"), pause(1500), shot("terms")], "light");
  touch.back();
  await run("terms-back", [gone("legal-terms"), wait("paywall-price-offline"), pause(900), shot("terms-back")], "light");
  await offered("terms-back");
  await launch();
  await run("killed", [wait("home", 60_000), pause(1500), shot("killed-home")], "light");
  check("killed", plain(await look()));

  /* Two quick taps go one step, not two. */
  await fresh("twice", "light");
  const button = nodes().find((n) => n.id === "opening-continue").b;
  const [x, y] = [(button[0] + button[2]) >> 1, (button[1] + button[3]) >> 1];
  sh(`input tap ${x} ${y} & input tap ${x} ${y} & wait`);
  await run("twice", [pause(1500), shot("twice")], "light");
  const after = await look();
  check("twice", after.has("opening-proof") || after.has("opening-first"), texts(after, OPENING));

  await fresh("owner", "light");
  await run("owner", [{ op: "setTier", tier: "pro" }, pause(800), ...toFirst, onward, wait("empty-headline"), pause(1200), shot("owner-lands")], "light");
  check("owner", !(await look()).has("paywall-title"));

  await fresh("bought", "dark");
  await run("bought", [...toPremium("bought-before"), { op: "setTier", tier: "pro" }, pause(1500), shot("bought")], "dark");
  const has = await look();
  check("bought", has.has("owned") && has.has("paywall-continue") && !has.has("paywall-free"), texts(has, FIRST_PRICE));
  await run("bought-lands", [press("paywall-continue"), gone("paywall"), wait("empty-headline"), pause(1200), shot("bought-lands")], "dark");

  sh("settings put system font_scale 2.0");
  await fresh("large", "light");
  await run("large", [...toProof, shot("large-proof"), press("opening-continue"), wait("opening-first"), pause(900), shot("large-first"), onward, wait("paywall-price-offline"), pause(700), shot("large-premium"), act(touch.swipeUp), pause(900), shot("large-premium-2")], "light");
  await offered("large");
  await run("large-lands", [press("paywall-free"), gone("paywall"), wait("empty-headline"), pause(1200), shot("large-lands")], "light");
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
