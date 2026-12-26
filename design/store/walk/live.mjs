// The whole chain with the real models: a sound shared in, heard, cleaned, made into documents, asked about; then a paper and a photographed page.
import { act, go, log, name, paper, talkOf, pause, press, run, shot, touch, wait } from "./kit.mjs";
import { finish, question, ready, report, share, stage, texts } from "./real.mjs";

const JOBS = {
  "en-doctor": { forms: ["visit", "referral"], ask: ["What was her blood pressure today?", "What is her phone number?"], more: true },
  "en-lawyer": { forms: ["attendance", "client"], ask: ["How much was the deposit?"], talk: true },
  "de-lawyer": { forms: ["attendance", "client"], ask: ["Bis wann muss die Klage eingereicht sein?"] },
  "ja-doctor": { forms: ["visit"], ask: ["アムロジピンは何ミリグラムに増やしますか?"] },
};
const job = JOBS[name];

await ready();
await finish(async () => {
  const talk = await share(talkOf(name.split("-")[1]), "audio/mp4", "taken-in", 20);
  if (!talk) throw new Error("the sound did not arrive");
  const heard = await stage("heard", [go(`item/${talk}`), wait("item"), pause(1000), press("open-menu"), wait("item-menu"), shot("menu"), press("item-dictation"), pause(1500)], (s) => !s.has("item-status") && s.has("item-text"), 90);
  log(texts(heard, /^(item-heading|line-\d+)$/));
  if (!report.at(-1).ok) throw new Error("not heard: nothing after it can work");
  for (const form of job.forms) {
    const seen = await stage(form, [go(`item/${talk}`), wait("item"), pause(1200), press(form === job.forms[0] ? "make-form" : "doc-more"), wait("forms-sheet"), pause(500), press(`pick-${form}`), pause(2500)], (s) => !s.has("item-status") && s.has("item-document"), 120);
    log(texts(seen, /^(item-heading|section-)/));
    await run(`${form}-more`, [act(() => touch.swipeUp()), pause(700), shot(`${form}-more`)], "live");
  }
  for (const [i, q] of job.ask.entries()) await question(talk, q, `ask-${i + 1}`);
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
    const seen = await stage("notes", [go(`item/${talk}`), wait("item"), pause(1200), press("open-menu"), wait("item-menu"), press("item-conversation"), pause(2500), press("item-write"), pause(2000)], (s) => !s.has("item-status") && s.has("item-notes"), 150);
    log(texts(seen, /^(item-heading|item-notes|item-points|item-left-out)$/));
  }
});
