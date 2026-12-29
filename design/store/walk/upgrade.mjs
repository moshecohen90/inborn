// The live app 1.0.0 with a real chat and a document in it, then the new build put over it as the store does.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { DOC, PKG, adb, get, go, launch, log, paper, pause, prefs, press, put, run, setUp, sh, shot, sleep, wait } from "./kit.mjs";
import { finish, look, report, stage, texts } from "./real.mjs";

const OLD = "Qwen3.5-0.8B-Q4_K_M.gguf";
const NEW = "Ternary-Bonsai-2-4B-Q2_0.gguf";
const fresh = () => (/\bavx2\b/.test(sh("cat /proc/cpuinfo")) && existsSync("avx2.apk") ? "avx2.apk" : "plain.apk");
const check = (label, ok, said = "") => { log(label, ok ? "DONE" : "NOT DONE", said); report.push({ label, ok: !!ok, seconds: 0, memory: {}, screen: { said } }); };
const prompt = (text) => put("dev-prompt.txt", text);
const all = (seen) => [...seen].map(([k, v]) => `${k}: ${String(v ?? "").slice(0, 160)}`).join("\n");
const state = () => sh(`ls -la ${DOC} ${DOC}/SQLite ${DOC}/documents ${DOC}/models; dumpsys package ${PKG} | grep -E 'versionName|versionCode|lastUpdateTime|firstInstallTime'`);

process.env.APK = "old.apk";
await setUp();
sh("svc power stayon true");
const old = JSON.parse(prefs("light"));
put("prefs.json", JSON.stringify({ ...old, onboarded: true }));
sh(`mkdir -p ${DOC}/models`);
execFileSync("adb", ["push", `models/${OLD}`, "/data/local/tmp/m"], { stdio: "ignore" });
sh(`mv /data/local/tmp/m ${DOC}/models/${OLD}`);
put("models/.nothing", "");
await launch();
await sleep(20_000);
await finish(async () => {
  await run("old-home", [pause(1500), shot("old-home")], "live");
  log(all(await look()));
  for (let i = 0; i < 60; i++) {
    const have = Object.keys(JSON.parse(get("models/vault.json") ?? "{}").installs ?? {});
    if (have.length) { log("installed", have.join(" ")); break; }
    await sleep(5000);
  }
  await launch();
  await sleep(30_000);
  prompt("My tenant owes me 1,050 pounds. Write one sentence to remind them.");
  await stage("old-chat", [pause(4000)], (s) => s.has("user-message") && !s.has("stop"), 25);
  log(all(await look()));
  adb("push", paper("lease.pdf"), "/data/local/tmp/lease.pdf");
  sh(`mv /data/local/tmp/lease.pdf ${DOC}/lease.pdf`);
  put("models/.nothing", "");
  prompt("attach: lease.pdf");
  await sleep(45_000);
  await run("old-chats", [go("chats"), pause(2500), shot("old-chats")], "live");
  const chats = await look();
  log(all(chats));
  await run("old-documents", [go("documents"), pause(2500), shot("old-documents")], "live");
  const documents = await look();
  log(all(documents));
  const chat = [...chats.keys()].map((k) => /^chat-row-(.+)$/.exec(k)?.[1]).find(Boolean);
  check("old-has-chat", chat, chat);
  log(state());
  const before = get("prefs.json");

  sh(`am force-stop ${PKG}`);
  sh(`rm -f ${DOC}/models/${OLD}`);
  log("update", adb("install", "-r", fresh()).trim());
  await launch();
  await sleep(8000);
  await run("new-home", [pause(1500), shot("new-home")], "live");
  const home = await look();
  log(all(home));
  check("new-home", home.has("home") && home.has("record"), texts(home, /^(home|record|item-|folder-)/));
  await run("new-chats", [go("chats"), pause(2500), shot("new-chats")], "live");
  const kept = await look();
  log(all(kept));
  check("chat-kept", kept.has(`chat-row-${chat}`));
  await run("new-chat", [press(`chat-row-${chat}`), pause(4000), shot("new-chat")], "live");
  const talk = await look();
  log(all(talk));
  check("words-kept", /1,050/.test(all(talk)));
  check("chat-offers", talk.has("writer-card-get"), texts(talk, /^(writer-card|status-line)/));
  await run("new-documents", [go("documents"), pause(2500), shot("new-documents")], "live");
  const papers = await look();
  log(all(papers));
  check("document-kept", /lease/i.test(all(papers)));
  const doc = [...papers.keys()].find((k) => k.startsWith("doc-select-"));
  await run("new-ask", [press(doc), pause(500), press("documents-ask-selected"), wait("ask-sheet"), pause(1500), shot("new-ask")], "live");
  const sheet = await look();
  log(all(sheet));
  check("document-offers", sheet.has("writer-card-get"), texts(sheet, /^writer-card/));
  await run("new-settings", [go("settings"), wait("settings", 8000), pause(800), shot("new-settings")], "live");
  log("prefs before", before, "\nprefs after", get("prefs.json"));
  log(state());
  await launch();
  await run("new-again", [go("chats"), pause(2500), shot("new-again")], "live");
  check("chat-kept-again", (await look()).has(`chat-row-${chat}`));

  sh(`am force-stop ${PKG}`);
  execFileSync("adb", ["push", `models/${NEW}`, "/data/local/tmp/m"], { stdio: "ignore" });
  sh(`mv /data/local/tmp/m ${DOC}/models/${NEW}`);
  put("models/.nothing", "");
  await launch();
  for (let i = 0; i < 120; i++) {
    const have = Object.keys(JSON.parse(get("models/vault.json") ?? "{}").installs ?? {});
    if (have.includes("writer")) { log("installed", have.join(" ")); break; }
    await sleep(5000);
  }
  await run("ready-chat", [go("chats"), wait(`chat-row-${chat}`), press(`chat-row-${chat}`), pause(6000), shot("ready-chat")], "live");
  const live = await look();
  log(all(live));
  check("offer-gone", !live.has("writer-card") && !live.has("status-line"), texts(live, /^(writer-card|status-line)/));
  const goes = await stage("chat-goes-on", [{ op: "type", testID: "composer-input", text: "How much is the security deposit in the lease?" }, pause(500), press("send"), pause(8000)], (s) => !s.has("stop") && !s.has("composer-waiting") && !s.has("status-line"), 40);
  /* The bridge names only the upper of two messages, so the screen itself is read, until the answer stands there. */
  let said = [];
  for (let i = 0; i < 40 && !said.length; i++) {
    sh("uiautomator dump /sdcard/ui.xml");
    said = [...sh("cat /sdcard/ui.xml").matchAll(/ text="([^"]*2,500[^"]*)"/g)].map((m) => m[1]);
    if (!said.length) await new Promise((r) => setTimeout(r, 10000));
  }
  await run("chat-answered", [pause(1500), shot("chat-answered")], "live");
  check("chat-answer", said.length > 0, said.join(" | "));
  log(all(goes));
  const asked = await stage("document-asked", [go("documents"), pause(2500), press(doc), pause(500), press("documents-ask-selected"), wait("ask-sheet"), pause(1000), { op: "type", testID: "ask-input", text: "When does the lease end?" }, pause(500), press("ask-send"), pause(3000)], (s) => s.has("ask-answer") && !s.has("ask-stop"), 40);
  log(all(asked));
  check("document-answer", /August 31|31 August/.test(asked.get("ask-answer") ?? ""), asked.get("ask-answer"));
});
