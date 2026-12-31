/**
 * Drives the LiteRT-LM module from a file in the app's own folder on shared storage, which adb can write to in a build
 * that is not debuggable. Only Bridge.tsx imports it, so it exists in no build without `EXPO_PUBLIC_QA=1`.
 */
import { File } from "expo-file-system";
import { Platform } from "react-native";
import { liteRtLm, type LiteRtLoad, type LiteRtOpen, type LiteRtWrite } from "../../modules/litert-lm";
import { sleep } from "./runtime";

export type BenchStep =
  | { do: "load"; file: string; opts: LiteRtLoad }
  | { do: "unload" | "memory" }
  | { do: "open"; id: string; opts: LiteRtOpen }
  | { do: "read"; id: string; text: string; piece?: number }
  | { do: "copy"; from: string; to: string }
  | { do: "close"; id: string }
  | { do: "write"; id: string; text: string; opts: LiteRtWrite; stopAfterMs?: number }
  | { do: "clearCache" };

const FOLDER = "file:///storage/emulated/0/Android/data/com.inbornapp.mobile.qa/files/bench";

async function step(s: BenchStep): Promise<unknown> {
  const lm = liteRtLm!;
  switch (s.do) {
    case "load":
      return { ms: await lm.load(`${FOLDER.replace("file://", "")}/${s.file}`, s.opts) };
    case "unload":
      return lm.unload();
    case "memory":
      return lm.memory();
    case "open":
      return lm.open(s.id, s.opts);
    case "read": {
      const size = s.piece ?? s.text.length;
      const pieces: { chars: number; tokens: number; ms: number }[] = [];
      for (let i = 0; i < s.text.length; i += size) {
        const t = Date.now();
        const text = s.text.slice(i, i + size);
        pieces.push({ chars: text.length, tokens: await lm.read(s.id, text), ms: Date.now() - t });
      }
      return pieces;
    }
    case "copy":
      return lm.copy(s.from, s.to);
    case "close":
      return lm.close(s.id);
    case "write": {
      let text = "";
      const sub = lm.addListener("onText", (e) => {
        if (e.id === s.id) text += e.text;
      });
      const stop = s.stopAfterMs === undefined ? undefined : setTimeout(() => lm.stop(), s.stopAfterMs);
      try {
        const reply = await lm.write(s.id, s.text, s.opts);
        return { ...reply, text };
      } finally {
        clearTimeout(stop);
        sub.remove();
      }
    }
    case "clearCache":
      return lm.clearCache(null);
  }
}

/** Takes `in.json` (a list of steps) and writes `out.json` after every step, so a crash shows how far it got. */
export async function watchEngineBench(alive: () => boolean): Promise<void> {
  if (Platform.OS !== "android" || !liteRtLm) return;
  while (alive()) {
    await sleep(1000);
    const input = new File(`${FOLDER}/in.json`);
    if (!input.exists) continue;
    const steps = JSON.parse(input.textSync()) as BenchStep[];
    input.delete();
    const out: { do: string; ms: number; result?: unknown; error?: string }[] = [];
    const save = (state: string) => new File(`${FOLDER}/out.json`).write(JSON.stringify({ state, version: liteRtLm!.version, out }, null, 1));
    for (const s of steps) {
      save(`running ${s.do}`);
      const t = Date.now();
      try {
        out.push({ do: s.do, result: await step(s), ms: Date.now() - t });
      } catch (e: unknown) {
        out.push({ do: s.do, error: e instanceof Error ? e.message : String(e), ms: Date.now() - t });
      }
    }
    save("done");
  }
}
