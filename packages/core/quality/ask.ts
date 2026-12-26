/**
 * How well the phone's writer answers a question about one letter or one dictation, through the app's own code. Needs a
 * llama-server with the writer loaded:
 *   tsx packages/core/quality/ask.ts --langs en,de --url http://127.0.0.1:8080 --out asked.jsonl
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Message } from "../src/llm/types";
import { askPlan, readAnswer, type AskSource } from "../src/recordings/ask";

interface Cases {
  language: string;
  /** `must` holds the facts of a right answer, "a|b" for either; none at all when the source does not say. */
  sources: { id: string; paper: boolean; title: string; when: string; summary?: string; lines: string[]; ask: { question: string; must: string[] }[] }[];
}

const arg = (name: string, fallback: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? fallback : (process.argv[at + 1] ?? fallback);
};
const url = arg("url", "http://127.0.0.1:8080");
const out = arg("out", "asked.jsonl");
const seeds = arg("seeds", "100,101").split(",").map(Number);

const LOOK =
  "The answer often stands in a list: the line above a list says what its lines are about. Read every line before you answer. Only when no line has anything to do with the question, say in one sentence that you did not find it in the";
const map = (m: Message[], f: (s: string) => string): Message[] => m.map((x) => ({ ...x, content: f(x.content as string) }));
const noSum = (m: Message[]) => map(m, (s) => s.replace(/\nIn short: .*/, ""));
const look = (m: Message[]) => map(m, (s) => s.replace("If they do not answer the question, say in one sentence that you did not find it in the", LOOK));
const indent = (m: Message[]) =>
  map(m, (s) => {
    let inList = false;
    return s.split("\n").map((l) => {
      if (!/^\[\d+\]/.test(l)) return l;
      const opens = /[:：]\s*$/.test(l);
      const row = inList && !opens && !/[.。!?]$/.test(l) ? `  - ${l}` : l;
      inList = opens || row !== l;
      return row;
    }).join("\n");
  });
const VARIANTS: Record<string, (m: Message[]) => Message[]> = {
  app: (m) => m,
  nosum: noSum,
  look,
  "look-nosum": (m) => look(noSum(m)),
  "indent-look-nosum": (m) => indent(look(noSum(m))),
};

async function complete(messages: Message[], seed: number): Promise<string> {
  const r = await fetch(`${url}/v1/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages, max_tokens: 400, temperature: 0.2, top_p: 0.9, repeat_penalty: 1, seed, chat_template_kwargs: { enable_thinking: false } }),
  });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return ((await r.json()) as { choices: { message: { content: string } }[] }).choices[0]!.message.content;
}

const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[’']/g, "'").replace(/(\d)[ .,](?=\d{3})/g, "$1");
const holds = (text: string, fact: string) => fact.split("|").some((f) => plain(text).includes(plain(f)));

writeFileSync(out, "");
for (const lang of arg("langs", "en").split(",")) {
  const cases = JSON.parse(readFileSync(join(import.meta.dirname, "cases", "ask", `${lang}.json`), "utf8")) as Cases;
  for (const variant of arg("variants", "app").split(",")) {
    const sum = { asked: 0, right: 0, open: 0 };
    for (const s of cases.sources) {
      const source: AskSource = {
        recordingId: s.id, title: s.title, when: s.when, paper: s.paper,
        lines: s.lines.map((text, i) => ({ no: i + 1, startMs: i * 5000, endMs: i * 5000 + 4500, text })),
        ...(s.summary ? { notes: { summary: s.summary, items: [] } } : {}),
      };
      for (const { question, must } of s.ask) {
        const plan = askPlan(question, [source], null)!;
        for (const seed of seeds) {
          const reply = await complete(VARIANTS[variant]!(plan.messages), seed);
          const answer = readAnswer(reply, plan.refs);
          const missing = must.filter((m) => !holds(answer.text, m));
          if (must.length) {
            sum.asked++;
            if (!missing.length) sum.right++;
          } else sum.open++;
          appendFileSync(out, `${JSON.stringify({ lang, variant, id: s.id, seed, question, answer: answer.text, sources: answer.sources.map((l) => l.no), missing, open: !must.length })}\n`);
        }
      }
    }
    console.log(`${lang} ${variant}: ${sum.right}/${sum.asked} answers hold every fact, ${sum.open} questions the source does not answer`);
  }
}
