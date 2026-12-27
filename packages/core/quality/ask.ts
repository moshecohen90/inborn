/**
 * How well the phone's writer answers a question about one letter or one dictation, through the app's own code. Needs a
 * llama-server with the writer loaded:
 *   tsx packages/core/quality/ask.ts --langs en,de --url http://127.0.0.1:8080 --out asked.jsonl
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { detectLanguage } from "../src/chat/detectLanguage";
import type { Message } from "../src/llm/types";
import { askPlan, readAnswer, type AskedBefore, type AskSource } from "../src/recordings/ask";

interface Case {
  question: string;
  must: string[];
  /** Questions that only make sense after this one. */
  then?: Case[];
}

interface Cases {
  language: string;
  /** `must` holds the facts of a right answer, "a|b" for either; none at all when the source does not say. */
  sources: { id: string; paper: boolean; title: string; when: string; summary?: string; lines: string[]; ask: Case[] }[];
}

const arg = (name: string, fallback: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? fallback : (process.argv[at + 1] ?? fallback);
};
const url = arg("url", "http://127.0.0.1:8080");
const out = arg("out", "asked.jsonl");
const seeds = arg("seeds", "100,101").split(",").map(Number);
/** `alone`: every question by itself; `after`: with the one asked before it, as the app does. */
const modes = arg("modes", "after").split(",") as ("alone" | "after")[];

async function complete(messages: Message[], seed: number): Promise<string> {
  const r = await fetch(`${url}/v1/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages, max_tokens: 400, temperature: 0.2, top_p: 0.9, repeat_penalty: 1, seed, chat_template_kwargs: { enable_thinking: false } }),
  });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return ((await r.json()) as { choices: { message: { content: string } }[] }).choices[0]!.message.content;
}

const CJK = "[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}]";
const plain = (s: string) =>
  s.normalize("NFKC").toLowerCase().replace(/[’']/g, "'").replace(/(\d)[ .,](?=\d{3})/g, "$1")
    .replace(new RegExp(`(?<=\\d) +(?=${CJK})|(?<=${CJK}) +(?=\\d)`, "gu"), "");
const holds = (text: string, fact: string) => fact.split("|").some((f) => plain(text).includes(plain(f)));

writeFileSync(out, "");
for (const lang of arg("langs", "en").split(",")) {
  const cases = JSON.parse(readFileSync(join(import.meta.dirname, "cases", "ask", `${lang}.json`), "utf8")) as Cases;
  for (const s of cases.sources) {
    const source: AskSource = {
      recordingId: s.id, title: s.title, when: s.when, paper: s.paper,
      lines: s.lines.map((text, i) => ({ no: i + 1, startMs: i * 5000, endMs: i * 5000 + 4500, text })),
      ...(s.summary ? { notes: { summary: s.summary, items: [] } } : {}),
    };
    for (const mode of modes)
      for (const seed of seeds) {
        const put = async ({ question, must }: Case, before: AskedBefore | null, follows: boolean): Promise<AskedBefore> => {
          const plan = askPlan(question, [source], detectLanguage(question) ?? cases.language, { before: mode === "after" ? before : null })!;
          const reply = await complete(plan.messages, seed);
          const answer = readAnswer(reply, plan.refs);
          const missing = must.filter((m) => !holds(answer.text, m));
          const row = { lang, id: s.id, mode, seed, follows, after: before?.question ?? null, question, answer: answer.text, reply, sources: answer.sources.map((l) => l.no), missing, open: !must.length };
          appendFileSync(out, `${JSON.stringify(row)}\n`);
          return { question, reply, refs: plan.refs };
        };
        let before: AskedBefore | null = null;
        for (const c of s.ask) {
          before = await put(c, before, false);
          for (const next of c.then ?? []) await put(next, before, true);
        }
      }
  }
}
