// The website's five pictures from the real app, by day and by night: a lawyer's dictation as spoken and written up, a question about it, a letter read, a recording in airplane mode.
import { copyFileSync } from "node:fs";
import { DOC, PKG, go, launch, locale, log, paper, pause, prefs, press, put, quietBar, run, sh, shot, sleep, talkOf, wait } from "./kit.mjs";
import { finish, question, ready, share, stage, texts } from "./real.mjs";

const ASK = {
  en: "How much was the deposit?",
  de: "Bis wann muss die Klage beim Arbeitsgericht sein?",
  es: "¿Qué día la despidieron?",
  fr: "Quel est le montant du dépôt de garantie ?",
  "pt-BR": "Em que dia ela foi dispensada?",
  ja: "敷金はいくらですか？",
  ko: "보증금은 얼마인가요?",
  "zh-Hant": "押金是多少？",
};
const clock = (at) => sh(`date ${at}2026.00`);
const now = Date.UTC(2026, 10, 9, 15, 40);

await ready({ before: () => { sh("settings put global auto_time 0; setprop persist.sys.timezone UTC"); clock("11091120"); }, now });
await finish(async () => {
  await run("fresh", [go(""), wait("home"), pause(1500), shot("fresh")], "store");
  const letter = await share(paper(`${locale}.jpg`), "image/jpeg", "letter", 30);
  await stage("letter-read", [go(`item/${letter}`), wait("item"), pause(1000)], (s) => !s.has("item-status") && s.has("item-notes"), 90);
  clock("11091540");
  copyFileSync(talkOf("lawyer"), "rec.m4a");
  const talk = await share("rec.m4a", "audio/mp4", "talk", 20);
  await stage("heard", [go(`item/${talk}`), wait("item"), pause(1000), press("open-menu"), wait("item-menu"), press("item-dictation"), pause(1500)], (s) => !s.has("item-status") && s.has("item-text"), 90);
  const made = await stage("form", [go(`item/${talk}`), wait("item"), pause(1200), press("make-form"), wait("forms-sheet"), pause(500), press("pick-attendance"), pause(2500)], (s) => !s.has("item-status") && s.has("item-document"), 120);
  log(texts(made, /^(item-heading|section-|form-)/));

  for (const [theme, mode] of [["light", "day"], ["dark", "night"]]) {
    sh(`am force-stop ${PKG}`);
    put("prefs.json", prefs(theme, now));
    sh(`cmd uimode night ${theme === "dark" ? "yes" : "no"}`);
    await sleep(1500);
    quietBar();
    sh("am broadcast -a com.android.systemui.demo -e command network -e airplane show");
    await launch();
    await run(`talk-${mode}`, [
      go(`item/${talk}`), wait("item"), pause(2500), shot(`notes-${mode}`),
      press("doc-text"), pause(1500), press("line-5"), pause(1800), shot(`transcript-${mode}`), press("item-play"), pause(500),
      go(`item/${letter}`), wait("item"), pause(2500), shot(`paper-${mode}`),
    ], "site");
    await question(talk, ASK[locale], `ask-${mode}`);
    await run(`ask-shot-${mode}`, [pause(600), shot(`ask-${mode}`)], "site");
    /* The recording is thrown away with the app: only its picture is wanted. */
    await run(`recording-${mode}`, [go(""), wait("home"), pause(1000), press("record"), wait("recording", 20000), pause(7000), shot(`airplane-${mode}`), press("recording-stop"), pause(2500)], "site");
  }
  log("left", sh(`ls ${DOC}/recordings | wc -l`).trim());
});
