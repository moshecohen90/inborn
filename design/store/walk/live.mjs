// The whole chain with the real models: a sound shared in, heard, cleaned, made into documents, asked about, put right by hand, left and opened again; then a paper and a photographed page.
import { act, go, hold, launch, log, name, paper, talkOf, pause, press, run, shot, touch, wait } from "./kit.mjs";
import { finish, look, question, ready, report, share, stage, texts } from "./real.mjs";

const JOBS = {
  "en-doctor": { forms: ["visit", "referral"], ask: ["What was her blood pressure today?", "And at home?"], also: "What is her phone number?", wrong: ["one blood pressure pill", "one losartan pill"], more: true },
  "en-lawyer": { forms: ["attendance", "client"], ask: ["How much was the deposit?", "And how did she pay it?", "Thanks"], wrong: ["Peter Marsh.", "Peter Marshe."], talk: true },
  "de-lawyer": { forms: ["attendance", "client"], ask: ["Bis wann muss die Klage eingereicht sein?", "Und wann reiche ich sie ein?"], wrong: ["ein Möbelhaus", "das Möbelhaus Brandt"] },
  "ja-doctor": { forms: ["visit"], ask: ["アムロジピンは何ミリグラムに増やしますか?", "いつ飲みますか?"], wrong: ["頭が重い", "頭が痛い"] },
};
const job = JOBS[name];

/** One sentence put right by hand: the documents must say it too, and still say it after the app was closed. */
async function putRight(talk, was, is) {
  await run("clean-text", [go(`item/${talk}`), wait("item"), pause(1200), press("doc-base"), pause(800)], "live");
  const [id, text] = [...(await look())].find(([k, v]) => /^line-\d+$/.test(k) && v.includes(was)) ?? [];
  if (!id) { report.push({ label: "put-right", ok: false, seconds: 0, memory: {}, screen: {} }); return log("put-right: no line says", was); }
  const seen = await stage("put-right", [hold(id), wait("line-edit"), pause(400), shot("line-edit"), { op: "type", testID: "line-text", text: text.replace(was, is) }, pause(300), press("line-text-save"), pause(2000)], (s) => !s.has("line-text"), 3);
  if (seen.has("word-sheet")) await run("word-always", [press("word-always"), pause(1200), shot("word-always")], "live");
  const says = (s) => s.get("item-document")?.includes(is.replace(/\.$/, ""));
  const form = job.forms.at(-1);
  await stage("in-the-document", [press(`doc-${form}`), pause(1500)], says, 3);
  await launch();
  await stage("after-closing", [wait("home"), pause(800), shot("home-again"), press(`item-${talk}`), wait("item"), pause(1500)], says, 3);
}

await ready();
await finish(async () => {
  const talk = await share(talkOf(name.split("-")[1]), "audio/mp4", "taken-in", 20);
  if (!talk) throw new Error("the sound did not arrive");
  const heard = await stage("heard", [go(`item/${talk}`), wait("item"), pause(1000), wait("item-kind"), shot("kind"), press("open-menu"), wait("item-menu"), shot("menu"), press("item-menu-close"), pause(600), press("item-kind-dictation"), pause(1500)], (s) => !s.has("item-status") && s.has("item-text"), 90);
  log(texts(heard, /^(item-heading|line-\d+)$/));
  if (!report.at(-1).ok) throw new Error("not heard: nothing after it can work");
  for (const form of job.forms) {
    const seen = await stage(form, [go(`item/${talk}`), wait("item"), pause(1200), press(form === job.forms[0] ? "make-form" : "doc-more"), wait("forms-sheet"), pause(500), press(`pick-${form}`), pause(2500)], (s) => !s.has("item-status") && s.has("item-document"), 120);
    log(texts(seen, /^(item-heading|section-)/));
    await run(`${form}-more`, [act(() => touch.swipeUp()), pause(700), shot(`${form}-more`)], "live");
  }
  for (const [i, q] of job.ask.entries()) await question(i ? null : talk, q, `ask-${i + 1}`);
  if (job.also) await question(talk, job.also, "ask-also");
  await putRight(talk, ...job.wrong);
  if (job.more) {
    const lease = await share(paper("lease.pdf"), "application/pdf", "paper", 20);
    if (lease) {
      await run("paper-page", [go(`item/${lease}`), wait("item"), pause(1500), shot("paper")], "live");
      await question(lease, "How much is the security deposit, and when is it returned?", "ask-paper");
    }
    const photo = await share(paper("clinic.jpg"), "image/jpeg", "photo", 30);
    if (photo) {
      const read = await stage("photo-read", [go(`item/${photo}`), wait("item"), pause(1500)], (s) => s.has("item-text"), 20);
      log(texts(read, /^line-\d+$/));
      await run("photo-page", [go(`item/page?id=${photo}&page=1&line=8`), wait("page"), pause(9000), shot("photo-page")], "live");
      await question(photo, "When is the next appointment, and what should she bring?", "ask-photo");
    }
  }
  if (job.talk) {
    await stage("made-again", [go(`item/${talk}`), wait("item"), pause(1200), press("open-menu"), wait("item-menu"), press("item-conversation"), pause(2500)], (s) => !s.has("item-status") && (s.has("item-notes") || s.has("item-document")), 60);
    /* The page opens on the newest document; the notes stand one view before it. */
    const seen = await stage("notes", [press("doc-base"), pause(1000)], (s) => s.has("item-notes"), 3);
    log(texts(seen, /^(item-heading|item-notes|item-points|item-left-out)$/));
  }
});
