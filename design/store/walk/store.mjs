// The six store pictures from the real app: a lawyer's dictation, a photographed letter and a voice message of one client, read and answered by the real models.
import { execFileSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { go, launch, locale, log, paper, pause, press, quietBar, run, sh, shot, sleep, talkOf, wait } from "./kit.mjs";
import { finish, look, question, ready, share, stage, texts } from "./real.mjs";

const CLIENTS = {
  en: { client: "Helen Carter", said: "Voice message from Helen Carter", ask: "What is he keeping the deposit for, and how much for each?" },
  de: { client: "Sabine Krüger", said: "Sprachnachricht von Sabine Krüger", ask: "Zu welchem Datum wird gekündigt, und wie viele Urlaubstage sind noch offen?" },
  es: { client: "Patricia Morales", said: "Mensaje de voz de Patricia Morales", ask: "¿Cuánto le ofrecen y hasta qué fecha?" },
  fr: { client: "Claire Lambert", said: "Message vocal de Claire Lambert", ask: "Combien retient-il pour chaque pièce ?" },
  "pt-BR": { client: "Márcia Oliveira", said: "Mensagem de voz de Márcia Oliveira", ask: "Qual é o valor total e em quantas parcelas?" },
  ja: { client: "佐藤美咲", said: "佐藤美咲さんからの音声メッセージ", ask: "部屋ごとの金額はいくらですか？" },
  ko: { client: "한지영", said: "한지영 님의 음성 메시지", ask: "언제, 얼마씩 돌려준다고 하나요?" },
  "zh-Hant": { client: "黃淑娟", said: "黃淑娟的語音訊息", ask: "每個房間的粉刷費用是多少？" },
};
const { client, said, ask } = CLIENTS[locale];
const clock = (at) => sh(`date ${at}2026.00`);

await ready({ before: () => { sh("settings put global auto_time 0; setprop persist.sys.timezone UTC"); clock("11061710"); }, now: Date.UTC(2026, 10, 6, 17) });
await finish(async () => {
  await run("fresh", [go(""), wait("home"), pause(1500), shot("fresh")], "store");
  const letter = await share(paper(`${locale}.jpg`), "image/jpeg", "letter", 30);
  clock("11091120");
  /* A part of the same talk stands in for what the client sent. */
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", "16", "-t", "44", "-i", talkOf("lawyer"), "-b:a", "64k", "voice.m4a"]);
  const voice = await share("voice.m4a", "audio/mp4", "voice", 20);
  await stage("voice-heard", [go(`item/${voice}`), wait("item"), pause(1000)], (s) => !s.has("item-status") && (s.has("item-text") || s.has("item-notes")), 90);
  clock("11091540");
  /* A recorder's own file name, so the app gives the dictation its title. */
  copyFileSync(talkOf("lawyer"), "rec.m4a");
  const talk = await share("rec.m4a", "audio/mp4", "talk", 20);
  const heard = await stage("heard", [go(`item/${talk}`), wait("item"), pause(1000), press("open-menu"), wait("item-menu"), press("item-dictation"), pause(1500)], (s) => !s.has("item-status") && s.has("item-text"), 90);
  log(texts(heard, /^(item-heading|line-\d+)$/));
  const made = await stage("form", [go(`item/${talk}`), wait("item"), pause(1200), press("make-form"), wait("forms-sheet"), pause(500), press("pick-attendance"), pause(2500)], (s) => !s.has("item-status") && s.has("item-document"), 120);
  log(texts(made, /^(item-heading|section-)/));

  const file = (id, first) => [go(`item/${id}`), wait("item"), pause(1000), press("open-folder"), wait("folder-sheet"), pause(500), ...(first ? [{ op: "type", testID: "folder-name", text: client }, pause(300), press("folder-name-save")] : [press(`pick-folder-${client}`)]), pause(1200)];
  await run("filed", [
    go(`item/${voice}`), wait("item"), pause(1000), press("open-menu"), wait("item-menu"), press("item-rename"), wait("item-title"), { op: "type", testID: "item-title", text: said }, pause(300), press("item-title-save"), pause(1200),
    ...file(letter, true), ...file(voice), ...file(talk),
  ], "store");

  await views(async () => {
    await question(letter, ask, "ask");
    await run("ask-shot", [pause(600), shot("ask")], "store");
    const source = [...(await look()).keys()].find((k) => /^source-\d+$/.test(k));
    if (source) await run("page", [press(source), pause(2500), shot("page")], "store");
  });
  /* The same six on a tablet: Play shows its own set for them. Opened anew, because the app asks once whether it is on a phone. */
  sh("wm size 1600x2560; wm density 320");
  await sleep(4000);
  quietBar();
  await launch();
  await views(async () => {
    await question(letter, ask, "ask-tablet");
    await run("ask-shot-tablet", [pause(600), shot("ask-tablet")], "store");
  }, "-tablet");

  async function views(asked, kind = "") {
    await run(`document${kind}`, [go(`item/${talk}`), wait("item"), pause(2500), shot(`dictation${kind}`), press("doc-text"), pause(1500), press("line-5"), pause(1800), shot(`transcript${kind}`), press("item-play"), pause(500)], "store");
    await run(`folders${kind}`, [go(""), wait("home"), pause(1200), press(`folder-${client}`), pause(1500), shot(`folders${kind}`), press("record-talk"), wait("record-sheet"), pause(900), shot(`consent${kind}`), press("record-sheet-close"), pause(800)], "store");
    await run(`proof${kind}`, [go("proof"), wait("proof"), pause(1500), shot(`proof${kind}`)], "store");
    await asked();
  }
});
