import { useCallback, useEffect, useRef, useState } from "react";
import { getLocales } from "expo-localization";
import { askedInWords, askOpening, askPlan, crisisNumbersIn, detectCrisis, detectLanguage, helpResources, inWords, isAcknowledgement, opensWith, paperBudget, readAnswer, screenText, withoutCrisisNumbers, type AskedBefore, type AskedLine, type AskSource, type CrisisResource, type Message } from "@inborn/core";
import { i18next } from "@inborn/i18n";
import { getEngine, loadSession, wasStoppedByGuard } from "../../engine";
import { useRecordings } from "../../recordings";
import { countSent } from "../../proof/countSent";
import type { RecordingsService } from "../../recordings/service";
import { useAppServices } from "../../services/AppServices";
import { getVault } from "../../vault/store";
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
  /** `none`: no line has anything to do with the question. `thanks`: it was no question. */
  state: "writing" | "done" | "none" | "thanks" | "replaced" | "failed";
  care: CrisisResource[] | null;
  /** What left the device since the question was asked; null when it could not be counted. */
  sent: number | null;
}

const ANSWER_TOKENS = 400;
/** What the answers from a paper read whole were measured with. */
const WHOLE_ANSWER_TOKENS = 300;

/** How much is read before the question when this model answers best from everything there is and it fits; undefined = the lines that match the question are picked. */
async function wholeOf(sources: readonly AskSource[]): Promise<number | undefined> {
  const tokens = getVault().activeModel()?.model.paperTokens;
  const most = tokens && paperBudget(sources, tokens, (await loadSession()).nCtx);
  return most && askOpening(sources, null, most) ? most : undefined;
}

/** Questions about one item or many, answered from their lines; "And how much was it?" goes on from the one before. Nothing is stored. `open`: a question may come any moment. `near`: what it would be about is on the screen. */
export function useAsk(service: RecordingsService, ids: readonly string[], open: boolean, near: boolean) {
  const { prefs, engine, watchSent } = useAppServices();
  const { state } = useRecordings();
  const [entries, setEntries] = useState<Asked[]>([]);
  const shown = useRef(entries);
  shown.current = entries;
  const run = useRef<AbortController | null>(null);
  const reading = useRef<{ ac: AbortController; opening: Message[] | null } | null>(null);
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

  /* Reading the lines is most of the wait for an answer, so it starts while the question is still being typed. Work already under way is not stopped for it. */
  const idle = !state?.work;
  /* The writer that has just been downloaded is picked up a moment after it counts as ready. */
  const file = engine.model.uri;
  const ready = near || open;
  useEffect(() => {
    if (ready && idle) loadSession().catch((e: unknown) => console.warn("[ask] starting the engine", e));
  }, [ready, idle, file]);
  useEffect(() => {
    if (!open || !idle || !getEngine().engine.capabilities().readsAhead) return;
    const ac = new AbortController();
    const mine: { ac: AbortController; opening: Message[] | null } = { ac, opening: null };
    reading.current = mine;
    void service
      .sources(ids)
      .then(async (sources) => {
        const opening = (mine.opening = askOpening(sources, i18next.language, await wholeOf(sources)));
        if (opening && !ac.signal.aborted) await generate(opening, ac.signal, () => undefined, 0);
      })
      .catch((e: unknown) => console.warn("[ask] reading ahead", e));
    return () => ac.abort();
  }, [service, within, open, idle, file]);

  const answer = useCallback(
    async (key: number, question: string, before: AskedBefore | null, signal: AbortSignal) => {
      const show = (change: Partial<Asked>) => !signal.aborted && setEntries((all) => all.map((e) => (e.key === key ? { ...e, ...change } : e)));
      const region = getLocales()[0]?.regionCode ?? undefined;
      const care = detectCrisis(question) ? helpResources(region) : null;
      if (care) show({ care });
      const sources = await service.sources(ids);
      /* Named, not left to the model: it answered a Japanese question in Chinese and a German one in English. */
      const language = detectLanguage(question) ?? (before && detectLanguage(before.question)) ?? i18next.language;
      const whole = await wholeOf(sources);
      const plan = askPlan(question, sources, language, { before, budget: whole });
      const read = reading.current;
      if (read && !(plan && read.opening && opensWith(plan.messages, read.opening))) read.ac.abort();
      if (!plan) return show({ state: "none" });
      show({ basis: plan.refs });
      /* A crisis number or a hard phrase the papers themselves hold may be repeated; one the model made up may not. */
      const known = [question, before?.question ?? "", ...plan.refs.map((l) => l.text)].join("\n");
      const clean = (reply: string, streaming: boolean) => service.asPrinted(withoutCrisisNumbers(readAnswer(reply, plan.refs).text, { streaming, question: known, region }), language);
      /* Read by themselves first, the lines are not read again for the next question; the engine goes on only from where a reading ended. */
      const opening = getEngine().engine.capabilities().readsAhead ? askOpening(sources, language, whole) : null;
      if (opening && opensWith(plan.messages, opening)) {
        await generate(opening, signal, () => undefined, 0);
        if (wasStoppedByGuard()) return show({ state: "failed" });
      }
      const reply = await generate(plan.messages, signal, (text) => show({ text: clean(text, true) }), whole ? WHOLE_ANSWER_TOKENS : ANSWER_TOKENS);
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
      const thanks = shown.current.length > 0 && isAcknowledgement(question);
      setEntries((all) => [{ key, question, text: "", reply: "", sources: [], basis: [], talk: false, state: thanks ? "thanks" : "writing", care: null, sent: null }, ...all.filter((e) => e.state !== "writing")]);
      if (thanks) return;
      const counted = countSent(watchSent(), (sent) => setEntries((all) => all.map((x) => (x.key === key ? { ...x, sent } : x))));
      void answer(key, question, last ? { question: last.question, reply: last.reply, refs: last.basis } : null, mine.signal)
        .catch((e: unknown) => {
          console.warn("[ask]", e);
          if (!mine.signal.aborted) setEntries((all) => all.map((x) => (x.key === key ? { ...x, state: "failed" } : x)));
        })
        .finally(counted);
    },
    [answer, watchSent],
  );
  /** An answer that is not whole is not kept: half a sentence about a meeting can say the opposite of the whole one. */
  const stop = useCallback(() => {
    run.current?.abort();
    setEntries((all) => all.filter((e) => e.state !== "writing"));
  }, []);
  return { entries, ask, stop, busy: entries[0]?.state === "writing" };
}

/** The whole reply, or null when it was cut off. */
async function generate(messages: Message[], signal: AbortSignal, onText: (soFar: string) => void, maxTokens: number): Promise<string | null> {
  const session = await loadSession();
  let text = "";
  let done = false;
  const run = (asked: Message[]) => getEngine().engine.generate(session, asked, { maxTokens, temperature: 0.2, repeatPenalty: 1, reasoning: false }, signal);
  for await (const d of inWords(run(messages), () => run(askedInWords(messages)), () => signal.aborted || wasStoppedByGuard())) {
    if (d.text) onText((text += d.text));
    if (d.done) done = true;
  }
  return done && text.trim() && !wasStoppedByGuard() ? text : null;
}
