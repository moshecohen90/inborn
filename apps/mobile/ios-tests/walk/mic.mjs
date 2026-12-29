// A dictation spoken into the iPhone's own microphone: left for another app while it runs, paused, stopped, written down. The sound goes through the runner's loopback device: LOOPBACK=1 says there is one.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { PKG, go, hands, launch, pause, press, run, shot, sleep, talkOf, wait } from "./kit.mjs";
import { check, finish, look, ready, stage, texts } from "./real.mjs";

if (!process.env.LOOPBACK) throw new Error("this walk plays speech aloud: only where the sound goes to a loopback device");
const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ");
const spoken = JSON.parse(readFileSync(talkOf("doctor").replace(/m4a$/, "json"), "utf8"));
const seconds = (seen) => (seen.get("recording-time") ?? "").split(":").reduce((sum, part) => sum * 60 + Number(part.replace(/\D/g, "")), 0);

await ready();
await finish(async () => {
  await run("begin", [go(""), wait("home"), pause(1000), press("record"), wait("recording", 30_000), pause(1500)], "live", 90_000);
  const from = Date.now();
  const voice = spawn("afplay", [talkOf("doctor")], { stdio: "ignore" });
  const ended = new Promise((done) => voice.on("exit", done));
  await sleep(12_000);
  await run("speaking", [shot("speaking")], "live");
  hands.front("com.apple.Preferences");
  await sleep(20_000);
  hands.front(PKG);
  await sleep(2500);
  const back = await look();
  const passed = (Date.now() - from) / 1000;
  check("left-and-back", seconds(back) > passed - 8, `${back.get("recording-time")} after ${Math.round(passed)} s | ${back.get("recording-state")}`);
  await ended;
  await sleep(1500);
  await run("pause", [press("recording-pause"), pause(1500), shot("paused")], "live");
  const still = seconds(await look());
  await sleep(4000);
  const later = seconds(await look());
  check("paused", still === later && later > 60, `${still} then ${later}`);
  await run("resume", [press("recording-pause"), pause(3000)], "live");
  check("resumed", seconds(await look()) > later);
  const heard = await stage("heard", [press("recording-stop"), pause(3000), wait("item", 60_000)], (s) => /No speech/.test(s.get("item-status") ?? "") || (!s.has("item-status") && (s.has("item-text") || s.has("item-document"))), 30);
  if (heard.has("doc-base")) await run("text", [press("doc-base"), pause(1200), shot("text")], "live");
  const written = texts(await look(), /^line-\d+$/);
  const said = plain(spoken.lines.slice(0, 5).map((l) => l.text).join(" "));
  const has = new Set(plain(written));
  const kept = said.filter((w) => has.has(w)).length / said.length;
  check("what-was-said", kept > 0.8, `${Math.round(kept * 100)}% of the first words\n${written}`);
  await launch();
  await run("again", [wait("home", 60_000), pause(1200), shot("home-after")], "live");
});
