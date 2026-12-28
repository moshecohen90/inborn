// The screens behind the store pictures, from the real app, phone and tablet: one client's dictation, letter, voice message and what came later, read and answered by the real models.
import { execFileSync } from "node:child_process";
import { copyFileSync, readFileSync } from "node:fs";
import { URL } from "node:url";
import { PKG, act, faults, go, launch, locale, log, paper, pause, prefs, press, put, quietBar, realBar, run, sh, shot, sleep, talkOf, wait } from "./kit.mjs";
import { finish, look, question, ready, share, stage, texts } from "./real.mjs";

/* `more` stands beside the first three in the folder: two papers and the first talk, so the folder looks like a matter that has been open for a while. */
const CLIENTS = {
  en: { client: "Helen Carter", said: "Voice message from Helen Carter", kept: /1,?050/, ask: "What is he keeping the deposit for, and how much for each?", more: ["Second meeting with Helen Carter", "Bank transfer, March 2023", "Check-out inventory"] },
  de: { client: "Sabine Krüger", said: "Sprachnachricht von Sabine Krüger", kept: /2\.?800/, ask: "Zu welchem Datum wird gekündigt, und wie viele Urlaubstage sind noch offen?", more: ["Zweites Gespräch mit Sabine Krüger", "Lohnabrechnung Oktober", "Zwischenzeugnis 2024"] },
  es: { client: "Patricia Morales", said: "Mensaje de voz de Patricia Morales", kept: /5 de noviembre/, ask: "¿Cuánto le ofrecen y hasta qué fecha?", more: ["Segunda reunión con Patricia Morales", "Recibo de nómina, octubre", "Contrato de trabajo, marzo de 2019"] },
  fr: { client: "Claire Lambert", said: "Message vocal de Claire Lambert", kept: /680/, ask: "Combien retient-il pour chaque pièce ?", more: ["Deuxième entretien avec Claire Lambert", "État des lieux de sortie", "Quittance de loyer, août"] },
  "pt-BR": { client: "Márcia Oliveira", said: "Mensagem de voz de Márcia Oliveira", kept: /14 de outubro/, ask: "Qual é o valor total e em quantas parcelas?", more: ["Segunda conversa com Márcia Oliveira", "Holerite de setembro", "Carteira de trabalho"] },
  ja: { client: "佐藤美咲", said: "佐藤美咲さんからの音声メッセージ", kept: /17万/, ask: "部屋ごとの金額はいくらですか？", more: ["佐藤美咲さんとの2回目の面談", "敷金の振込明細", "退去時の確認書"] },
  ko: { client: "한지영", said: "한지영 님의 음성 메시지", kept: /5천만/, ask: "언제, 얼마를 돌려받나요?", more: ["한지영 님 두 번째 상담", "보증금 이체 내역", "임대차 계약서"] },
  "zh-Hant": { client: "黃淑芬", said: "黃淑芬的語音訊息", kept: /三萬六千|36,?000|3萬6/, ask: "每個房間的粉刷費用是多少？", more: ["與黃淑芬的第二次面談", "押金轉帳明細", "點交清單"] },
};
const { client, said, kept, ask, more } = CLIENTS[locale];
const plain = (text) => text.replace(/[^\p{L}\p{N}]/gu, "");
/** The line the picture rings on the paper. */
const quote = plain(JSON.parse(readFileSync(new URL("../deck/words.json", import.meta.url), "utf8"))[locale].quote);
const clock = (at) => sh(`date ${at}2026.00`);

const now = Date.UTC(2026, 10, 6, 17);
const open = (id) => [go(`item/${id}`), wait("item"), pause(1000)];
const name = (id, title) => [...open(id), press("open-menu"), wait("item-menu"), press("item-rename"), wait("item-title"), { op: "type", testID: "item-title", text: title }, pause(300), press("item-title-save"), pause(1200)];
const file = (id, first) => [...open(id), press("open-folder"), wait("folder-sheet"), pause(500), ...(first ? [{ op: "type", testID: "folder-name", text: client }, pause(300), press("folder-name-save")] : [press(`pick-folder-${client}`)]), pause(1200)];
/* A part of the same talk stands in for what the client sent and for what was said the next time. */
const talked = async (from, seconds, label) => {
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", from, "-t", seconds, "-i", talkOf("lawyer"), "-b:a", "64k", `${label}.m4a`]);
  const id = await share(`${label}.m4a`, "audio/mp4", label, 20);
  await stage(`${label}-heard`, [go(`item/${id}`), wait("item-kind"), press("item-kind-talk"), pause(1000)], (s) => !s.has("item-status") && (s.has("item-text") || s.has("item-notes")), 90);
  return id;
};

await ready({ before: () => { sh("settings put global auto_time 0; setprop persist.sys.timezone UTC"); clock("11061710"); }, now });
await finish(async () => {
  realBar();
  await run("fresh", [go(""), wait("home"), pause(1500), shot("fresh")], "store");
  await tablet(true);
  realBar();
  await run("fresh-tablet", [go(""), wait("home"), pause(1500), shot("fresh-tablet")], "store");
  await tablet(false);
  quietBar();
  const letter = await share(paper(`${locale}.jpg`), "image/jpeg", "letter", 30);
  clock("11091120");
  const voice = await talked("16", "44", "voice");
  clock("11091540");
  /* A recorder's own file name, so the app gives the dictation its title. */
  copyFileSync(talkOf("lawyer"), "rec.m4a");
  const talk = await share("rec.m4a", "audio/mp4", "talk", 20);
  const heard = await stage("heard", [go(`item/${talk}`), wait("item"), wait("item-kind"), press("item-kind-dictation"), pause(1500)], (s) => !s.has("item-status") && s.has("item-text"), 90);
  log(texts(heard, /^(item-heading|line-\d+)$/));
  const spoken = [...heard].find(([k, v]) => /^line-\d+$/.test(k) && kept.test(v))?.[0] ?? "line-5";
  /* Before there is a document: afterwards the sheet leaves out the form that was made. */
  await forms("");
  await tablet(true);
  await forms("-tablet");
  await tablet(false);
  const made = await stage("form", [...open(talk), press("make-form"), wait("forms-sheet"), pause(500), press("pick-attendance"), pause(2500)], (s) => !s.has("item-status") && s.has("item-document"), 120);
  log(texts(made, /^(item-heading|section-|check-|quote-)/));
  /* The line where the speaker corrected himself, with its mark: the picture is about that one. */
  const fixed = [...made].map(([k, v]) => [/^form-(.+)$/.exec(k)?.[1], v]).find(([id, v]) => id && kept.test(v) && made.has(`check-${id}`))?.[0];
  if (!fixed) faults.push(`the corrected line is not marked: ${kept}`);
  clock("11091555");
  const early = await share(paper(`${locale}.jpg`), "image/jpeg", "paper-early", 30);
  clock("11121005");
  const second = await talked("0", "38", "second");
  clock("11121050");
  const late = await share(paper(`${locale}.jpg`), "image/jpeg", "paper-late", 30);
  await run("filed", [
    ...name(voice, said), ...name(second, more[0]), ...name(early, more[1]), ...name(late, more[2]),
    ...file(letter, true), ...[voice, talk, early, second, late].flatMap((id) => file(id)),
  ], "store");

  /* The list says when notes are still being written, and the picture is of a list at rest. */
  await stage("settled", [go(`item/${late}`), wait("item"), pause(1500)], (s) => !s.has("item-status"), 90);

  await views("");
  await asked("");
  /* The same on a tablet: Play shows its own set for them. */
  await tablet(true);
  await views("-tablet");
  await asked("-tablet");
  await recording("-tablet");
  await tablet(false);
  await recording("");
  for (const f of faults) log("FAULT", f);

  /* Opened anew, because the app asks once whether it is on a phone. */
  async function tablet(on) {
    sh(on ? "wm size 1600x2560; wm density 320" : "wm size reset; wm density reset");
    await sleep(4000);
    sh(`am force-stop ${PKG}`);
    put("prefs.json", prefs("light", now));
    await sleep(1500);
    quietBar();
    await launch();
  }
  async function forms(kind) {
    await run(`forms${kind}`, [{ op: "setTier", tier: "pro" }, ...open(talk), press("make-form"), wait("forms-sheet"), pause(1200), shot(`forms${kind}`), press("forms-sheet-close"), pause(800)], "store");
  }
  async function views(kind) {
    await run(`document${kind}`, [{ op: "setTier", tier: "pro" }, ...open(talk), pause(1500), shot(`dictation${kind}`), ...(fixed ? [{ op: "scrollTo", testID: `form-${fixed}` }, pause(900), shot(`fixed${kind}`)] : []), press("doc-text"), pause(1500), press(spoken), pause(1800), shot(`transcript${kind}`), press("item-play"), pause(500)], "store");
    await run(`folders${kind}`, [go(""), wait("home"), pause(1200), press(`folder-${client}`), pause(1500), shot(`folders${kind}`), { op: "scrollTo", testID: `item-${late}` }, pause(900), shot(`folder-list${kind}`), { op: "scrollTo", testID: "record-talk" }, press("record-talk"), wait("record-sheet"), pause(900), shot(`consent${kind}`), press("record-sheet-close"), pause(800)], "store");
    await run(`proof${kind}`, [go("proof"), wait("proof"), pause(1500), shot(`proof${kind}`)], "store");
  }
  async function asked(kind) {
    await question(letter, ask, `ask${kind}`);
    await run(`ask-shot${kind}`, [pause(600), shot(`ask${kind}`)], "store");
    /* Where the page is lit it is shown close; the picture also needs the margin beside it. */
    const source = [...(await look())].find(([k, v]) => /^source-\d+$/.test(k) && plain(v).includes(quote))?.[0];
    if (!source) return void faults.push(`the answer does not name the line in the picture${kind}`);
    const [from, to] = kind ? [300, 1300] : [200, 900];
    await run(`page-open${kind}`, [press(source), wait("page"), pause(2500)], "store");
    for (let i = 0; i < 20 && (await look()).has("page-state"); i++) await sleep(1500); // finding the line in a small print takes its time
    await run(`page${kind}`, [pause(1200), shot(`page${kind}`), act(() => sh(`input swipe ${from} 1200 ${to} 1200 900`)), pause(900), shot(`page-left${kind}`)], "store");
  }
  /* Last, because it leaves a recording of an empty room. The phone's own bar, for the airplane in it. */
  async function recording(kind) {
    realBar();
    await run(`recording${kind}`, [go(""), wait("home"), pause(1000), press("record"), wait("recording", 20000), pause(7000), shot(`airplane${kind}`), press("recording-stop"), pause(2500)], "store");
  }
});
