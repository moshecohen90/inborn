// Takes a picture of every screen, by day and by night.
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { OUT, PKG, act, adb, faults, go, hold, launch, loud, log, name, locale, pause, prefs, press, put, run, setUp, sh, sheet, shot, sleep, talkOf, touch, wait } from "./kit.mjs";
import { items, share, stage } from "./real.mjs";

await setUp();
for (const theme of ["light", "dark"]) {
  sh(`cmd uimode night ${theme === "dark" ? "yes" : "no"}`);
  sh(`pm clear ${PKG}`);
  /* Clearing takes the answers away with everything else, and nobody here answers the system. */
  for (const p of ["RECORD_AUDIO", "POST_NOTIFICATIONS", "CAMERA"]) sh(`pm grant ${PKG} android.permission.${p}`);
  await launch();
  await run("opening", [
    wait("opening", 60000), pause(2500), shot("00a-opening"), press("opening-continue"), wait("opening-proof"), pause(1200), shot("00b-proof"),
    ...sheet("proof-row-own", "proof-own-sheet", "00c-own-page"), press("proof-code"), pause(900), shot("00d-code"),
    press("opening-continue"), wait("opening-first"), pause(900), shot("00e-first"), press("opening-first-paper"), pause(500), shot("00f-first-paper"),
    act(() => touch.first("opening-later", "opening-continue")), wait("paywall-price-offline"), pause(900), shot("00g-premium"), press("paywall-free"), wait("begin"), pause(900), shot("00h-landing"), press("begin-close"), pause(900), shot("00i-new-home"),
  ], theme);
  sh(`am force-stop ${PKG}`);
  put("prefs.json", prefs(theme));
  await launch();
  await sleep(2500);
  const first = await run("home", [wait("home", 60000), pause(2500), shot("01-home"), { op: "dump" }], theme);
  const [lease] = items(new Map((first?.steps.at(-1)?.nodes ?? []).map((n) => [n.testID, n.text])));
  log("lease", lease);
  if (!lease) { writeFileSync(join(OUT, `${name}-${theme}-noitems.log`), adb("logcat", "-d", "-t", "4000")); continue; }
  await run("home2", [
    ...sheet("record-talk", "record-sheet", "02-consent"),
    press("home-ask"), wait("empty-headline"), pause(1500), shot("02b-ask-focused"), go(""), wait("home"), pause(900),
    hold(`item-${lease}`), wait("item-menu"), pause(500), shot("03-row-menu"), press("item-menu-close"), pause(500),
  ], theme);
  await run("paper", [
    go(`item/${lease}`), wait("item"), pause(1500), shot("04-paper"),
    act(() => touch.swipeUp()), pause(600), shot("05-paper-more"),
    go(`item/page?id=${lease}&page=3`), wait("page"), pause(2500), shot("06-page"),
    go(`item/${lease}`), wait("item"), pause(1200),
    ...sheet("open-ask", "ask-sheet", "07-ask-paper"),
    ...sheet("open-share", "share-sheet", "08-share"),
    ...sheet("open-menu", "item-menu", "09-menu"),
    press("open-menu"), wait("item-menu"), pause(400), press("item-compare"), wait("compare-sheet"), pause(700), shot("10-compare"), press("compare-sheet-close"), pause(500),
  ], theme);
  const talk = await share(talkOf("lawyer"), "audio/mp4", `${theme}-taken-in`, 20);
  if (talk) {
    await stage(`${theme}-heard`, [go(`item/${talk}`), wait("item-kind"), press("item-kind-dictation"), pause(1500)], (s) => !s.has("item-status") && s.has("item-text"), 90);
    await run("dictation", [
      go(`item/${talk}`), wait("item"), pause(1500), shot("11-dictation"),
      hold("line-2"), wait("line-edit"), pause(500), shot("12-line-edit"), press("line-edit-close"), pause(500),
      ...sheet("make-form", "forms-sheet", "13-forms"),
      ...sheet("open-ask", "ask-sheet", "14-ask-dictation"),
      ...sheet("open-menu", "item-menu", "15-menu-dictation"),
    ], theme);
  }
  await run("settings", [
    go("settings"), wait("settings"), pause(800), shot("20-settings"), { op: "scrollTo", testID: "row-storage" }, pause(400), shot("21-settings-2"), { op: "scrollTo", testID: "row-about" }, pause(400), shot("22-settings-3"),
    press("row-wipe"), pause(900), shot("23-wipe"),
    go("settings/storage"), pause(1500), shot("24-storage"), go("settings/language"), pause(1000), shot("25-language"), go("settings/reports"), pause(1000), shot("26-reports"),
    go("settings/about"), pause(1000), shot("27-about"), go("settings/licenses"), pause(1500), shot("28-licenses"),
    go("proof"), pause(1800), shot("29-proof"), press("proof-details"), pause(600), act(() => touch.swipeUp()), pause(600), shot("30-proof-2"), go("proof/airplane"), pause(1200), shot("31-airplane"), act(() => touch.swipeUp()), pause(600), shot("31b-airplane-2"),
    go("paywall"), wait("paywall-price-offline"), pause(700), shot("32-paywall"), act(() => touch.swipeUp()), pause(500), shot("33-paywall-2"),
    go("search"), pause(900), shot("34-search"), { op: "type", testID: "search-input", text: { en: "deposit", de: "Kündigung", es: "fianza", fr: "dépôt", ja: "敷金", ko: "보증금", "pt-BR": "caução", "zh-Hant": "押金" }[locale] ?? "deposit" }, pause(1500), shot("35-search-hits"),
    go("documents"), pause(1200), shot("36-documents"), go("chat"), wait("empty-headline"), pause(1500), shot("37-chat"), go("chats"), pause(1000), shot("38-chats"),
    go("legal/privacy"), pause(1500), shot("39-privacy"),
  ], theme);
  await run("recording", [
    go(""), wait("home"), pause(1000), press("dictate"), wait("recording", 20000), pause(3500), shot("40-recording"), press("recording-pause"), pause(900), shot("41-paused"), press("recording-pause"), pause(2500), press("recording-stop"), pause(4000), shot("42-stopped"), pause(12000), shot("43-heard"), ...sheet("open-folder", "folder-sheet", "45-folder"), go(""), pause(1500), shot("44-home-after"),
  ], theme);
}
writeFileSync(join(OUT, `${name}.log`), adb("logcat", "-d", "-t", "6000", "ReactNativeJS:V", "AndroidRuntime:E", "*:S"));
writeFileSync(join(OUT, `${name}-crash.log`), adb("logcat", "-b", "crash", "-d"));
writeFileSync(join(OUT, `${name}-warnings.txt`), loud.join("\n"));
for (const l of loud) log("LOUD", l.slice(0, 400));
for (const f of faults) log("FAULT", f);
if (faults.length) process.exitCode = 1;
log("pictures", readdirSync(OUT).filter((f) => f.endsWith(".png")).length);
