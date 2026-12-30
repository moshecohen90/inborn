// The build for a phone that has no Play install: both model files come from our own server, asked for by the app's own buttons.
import { get, go, launch, log, name, pause, prefs, press, put, realBar, run, setUp, sh, shot, sleep, talkOf, wait } from "./kit.mjs";
import { check, finish, look, question, share, stage, texts } from "./real.mjs";
const installs = () => Object.keys(JSON.parse(get("models/vault.json") ?? "{}").installs ?? {});
process.env.APK = "plain.apk";
await setUp();
sh("cmd connectivity airplane-mode disable; svc wifi enable; svc data enable"); realBar(); sh("svc power stayon true");
put("prefs.json", prefs("light"));
await sleep(20_000);
log("net", sh("ping -c 1 -W 5 models.inbornapp.com").split("\n")[1]);
await launch();
await finish(async () => {
  await run("home", [go(""), wait("home"), pause(1500), shot("home")], "phone");
  const id = await share(talkOf("doctor"), "audio/mp4", "taken-in", 5);
  const page = [go(`item/${id}`), wait("item"), pause(1500)];
  await stage("heard-by-the-small-one", [...page, press("item-kind-dictation"), pause(1500)], (s) => s.has("speech-card-get") && !s.has("item-status"), 30);
  log("listener asked", installs().join(" "));
  await stage("listener-comes", [press("speech-card-get"), pause(4000), shot("listener-arriving")], (s) => !s.has("speech-card") && installs().some((i) => i.startsWith("speech-")), 30);
  const said = (s) => texts(s, /^line-\d/);
  const before = said(await look());
  const after = said(await stage("heard-again", [...page, press("speech-again-go"), pause(4000)], (s) => !s.has("item-status") && !s.has("speech-again-go") && s.has("line-1"), 60));
  check("written-again", before && after && before !== after, `BEFORE ${before}\nAFTER ${after}`);
  await stage("writer-offered", [go("chat"), pause(2500)], (s) => s.has("writer-card-get") || s.has("writer-card"), 3);
  await stage("writer-comes", [press("writer-card-get"), pause(4000), shot("writer-arriving")], (s) => !s.has("writer-card") && installs().includes("writer"), 40);
  log("installed", installs().join(" "), sh("ls -l /data/data/com.inbornapp.mobile.qa/files/models"));
  sh("cmd connectivity airplane-mode enable");
  await question(id, "Which medicine was changed, and to what dose?", "ask-offline");
});
