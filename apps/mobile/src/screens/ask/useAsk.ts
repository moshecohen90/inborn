import { useCallback, useEffect, useRef, useState } from "react";
import { getLocales } from "expo-localization";
import { askPlan, crisisNumbersIn, detectCrisis, detectLanguage, helpResources, readAnswer, screenText, withoutCrisisNumbers, type AskedBefore, type AskedLine, type CrisisResource, type Message } from "@inborn/core";
import { i18next } from "@inborn/i18n";
import { getEngine, loadSession, wasStoppedByGuard } from "../../engine";
import { useRecordings } from "../../recordings";
import type { RecordingsService } from "../../recordings/service";
import { useAppServices } from "../../services/AppServices";
import { stands } from "./basis";

export interface Asked {
  key: number;
  question: string;
  text: string;
  /** The answer as the model wrote it, for a question that goes on from this one. */
  reply: string;
  /** The lines the answer stands on; empty until it is whole. */
  sources: AskedLine[];
  /** Every line the model was given; the answer goes when one of them does. */
  basis: AskedLine[];
  /** One of its lines comes from a conversation. */
  talk: boolean;
  /** `none`: no line has anything to do with the question. */
  state: "writing" | "done" | "none" | "replaced" | "failed";
  care: CrisisResource[] | null;
}

const ANSWER_TOKENS = 400;

/** Questions about one item or many, answered from their lines; "And how much was it?" goes on from the one before. Nothing is stored. */
export function useAsk(service: RecordingsService, ids: readonly string[]) {
  const { prefs } = useAppServices();
  const { state } = useRecordings();
  const [entries, setEntries] = useState<Asked[]>([]);
  const shown = useRef(entries);
  shown.current = entries;
  const run = useRef<AbortController | null>(null);
  const next = useRef(0);
  const familySafe = prefs.contentSafety;
  useEffect(() => () => run.current?.abort(), []);

  /* What was deleted, corrected or moved out of here does not live on in an answer. */
  const within = ids.join();
  const based = entries.map((e) => (e.basis.length ? e.key : "")).join();
  useEffect(() => {
    const standing = shown.current.filter((e) => e.basis.length);
    if (!standing.length) return;
    let alive = true;
    const used = new Set(standing.flatMap((e) => e.basis.map((l) => l.recordingId)));
    service.sources(ids.filter((id) => used.has(id))).then(
      (now) => {
        const fallen = standing.filter((e) => !stands(e.basis, now)).map((e) => e.key);
        if (!alive || !fallen.length) return;
        if (shown.current.some((e) => e.state === "writing" && fallen.includes(e.key))) run.current?.abort();
        setEntries((all) => all.filter((e) => !fallen.includes(e.key)));
      },
      (e: unknown) => console.warn("[ask] check", e),
    );
    return () => {
      alive = false;
    };
  }, [service, within, based, state?.recordings, state?.revision]);

  const answer = useCallback(
    async (key: number, question: string, before: AskedBefore | null, signal: AbortSignal) => {
      const show = (change: Partial<Asked>) => !signal.aborted && setEntries((all) => all.map((e) => (e.key === key ? { ...e, ...change } : e)));
      const region = getLocales()[0]?.regionCode ?? undefined;
      const care = detectCrisis(question) ? helpResources(region) : null;
      if (care) show({ care });
      const sources = await service.sources(ids);
      /* Named, not left to the model: it answered a Japanese question in Chinese and a German one in English. */
      const language = detectLanguage(question) ?? (before && detectLanguage(before.question)) ?? i18next.language;
      const plan = askPlan(question, sources, language, { before });
      if (!plan) return show({ state: "none" });
      show({ basis: plan.refs });
      /* A crisis number or a hard phrase the papers themselves hold may be repeated; one the model made up may not. */
      const known = [question, before?.question ?? "", ...plan.refs.map((l) => l.text)].join("\n");
      const clean = (reply: string, streaming: boolean) => service.asPrinted(withoutCrisisNumbers(readAnswer(reply, plan.refs).text, { streaming, question: known, region }), language);
      const reply = await generate(plan.messages, signal, (text) => show({ text: clean(text, true) }));
      if (reply === null) return show({ state: "failed" });
      const { text, sources: lines } = readAnswer(reply, plan.refs);
      if (screenText(text, familySafe, known).flagged) return show({ state: "replaced", text: "" });
      show({ state: "done", text: clean(reply, false), reply, sources: lines, talk: lines.some((l) => sources.some((s) => s.talk && s.recordingId === l.recordingId)), ...(crisisNumbersIn(text, known, region).length ? { care: helpResources(region) } : {}) });
    },
    [service, ids, familySafe],
  );

  const ask = useCallback(
    (question: string) => {
      run.current?.abort();
      const mine = (run.current = new AbortController());
      const key = next.current++;
      const last = shown.current.find((e) => e.state === "done");
      setEntries((all) => [{ key, question, text: "", reply: "", sources: [], basis: [], talk: false, state: "writing", care: null }, ...all.filter((e) => e.state !== "writing")]);
      void answer(key, question, last ? { question: last.question, reply: last.reply, refs: last.basis } : null, mine.signal).catch((e: unknown) => {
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
