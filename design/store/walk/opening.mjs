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
  /* The store of this build takes 25 seconds to answer. */
  sh(`pm clear ${PKG}`);
  night("light");
  await launch();
  await run("slow", [wait("opening", 60_000), press("opening-continue"), wait("price-loading", 5_000), wait("paywall-free"), shot("slow-loading")], "light");
  check("slow-loading", (await look()).has("paywall-values"));
  await run("slow-late", [wait("paywall-price-offline", 15_000), pause(500), shot("slow-late")], "light");
  await offered("slow-late");
  await run("slow-home", [press("paywall-free"), ...arrive("slow-home")], "light");
  await ledBy("slow-home", "lawyer");

  /* Quick answer after a long wait: the price line goes when the answer comes, the page stays. */
  sh(`pm clear ${PKG}`);
  await launch();
  await run("answered", [wait("opening", 60_000), press("opening-continue"), wait("paywall-title"), pause(28_000), shot("answered")], "light");
  await offered("answered");
  await run("answered-bought", [{ op: "setTier", tier: "pro" }, pause(1200), shot("answered-bought"), press("paywall-continue"), ...arrive("answered-home")], "light");
});
