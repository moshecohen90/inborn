import { useCallback, useEffect, useRef, useState } from "react";
import { getLocales } from "expo-localization";
import { askPlan, crisisNumbersIn, detectCrisis, helpResources, readAnswer, screenText, withoutCrisisNumbers, type AskedLine, type CrisisResource, type Message } from "@inborn/core";
import { getEngine, loadSession, wasStoppedByGuard } from "../../engine";
import type { RecordingsService } from "../../recordings/service";
import { useAppServices } from "../../services/AppServices";

export interface Asked {
  key: number;
  question: string;
  text: string;
  /** The lines the answer stands on; empty until it is whole. */
  sources: AskedLine[];
  /** `none`: no line has anything to do with the question. */
  state: "writing" | "done" | "none" | "refused" | "replaced" | "failed";
  care: CrisisResource[] | null;
}

const ANSWER_TOKENS = 400;

/** Questions about one item or many, each answered on its own from their lines. Nothing is stored. */
export function useAsk(service: RecordingsService, ids: readonly string[]) {
  const { prefs } = useAppServices();
  const [entries, setEntries] = useState<Asked[]>([]);
  const run = useRef<AbortController | null>(null);
  const next = useRef(0);
  const familySafe = prefs.contentSafety;
  useEffect(() => () => run.current?.abort(), []);

  const answer = useCallback(
    async (key: number, question: string, signal: AbortSignal) => {
      const show = (change: Partial<Asked>) => !signal.aborted && setEntries((all) => all.map((e) => (e.key === key ? { ...e, ...change } : e)));
      const region = getLocales()[0]?.regionCode ?? undefined;
      const care = detectCrisis(question) ? helpResources(region) : null;
      if (screenText(question, familySafe).flagged) return show({ state: "refused", care });
      if (care) show({ care });
      const sources = await service.sources(ids);
      const plan = askPlan(question, sources, null);
      if (!plan) return show({ state: "none" });
      /* A number the recording itself names may be repeated; one the model made up may not. */
      const known = [question, ...plan.refs.map((l) => l.text)].join("\n");
      const clean = (reply: string, streaming: boolean) => withoutCrisisNumbers(readAnswer(reply, plan.refs).text, { streaming, question: known, region });
      const reply = await generate(plan.messages, signal, (text) => show({ text: clean(text, true) }));
      if (reply === null) return show({ state: "failed" });
      const { text, sources: lines } = readAnswer(reply, plan.refs);
      if (screenText(text, familySafe).flagged) return show({ state: "replaced", text: "" });
      show({ state: "done", text: clean(reply, false), sources: lines, ...(crisisNumbersIn(text, known, region).length ? { care: helpResources(region) } : {}) });
    },
    [service, ids, familySafe],
  );

  const ask = useCallback(
    (question: string) => {
      run.current?.abort();
      const mine = (run.current = new AbortController());
      const key = next.current++;
      setEntries((all) => [{ key, question, text: "", sources: [], state: "writing", care: null }, ...all.filter((e) => e.state !== "writing")]);
      void answer(key, question, mine.signal).catch((e: unknown) => {
        console.warn("[ask]", e);
        if (!mine.signal.aborted) setEntries((all) => all.map((x) => (x.key === key ? { ...x, state: "failed" } : x)));
      });
    },
    [answer],
  );
  /** An answer that is not whole is not kept: half a sentence about a meeting can say the opposite of the whole one. */
  const stop = useCallback(() => {
    run.current?.abort();
    setEntries((all) => all.filter((e) => e.state !== "writing"));
  }, []);
  return { entries, ask, stop, busy: entries[0]?.state === "writing" };
}

/** The whole reply, or null when it was cut off. */
async function generate(messages: Message[], signal: AbortSignal, onText: (soFar: string) => void): Promise<string | null> {
  const session = await loadSession();
  let text = "";
  let done = false;
  for await (const d of getEngine().engine.generate(session, messages, { maxTokens: ANSWER_TOKENS, temperature: 0.2, repeatPenalty: 1, reasoning: false }, signal)) {
    if (d.text) onText((text += d.text));
    if (d.done) done = true;
  }
  return done && text.trim() && !wasStoppedByGuard() ? text : null;
}
