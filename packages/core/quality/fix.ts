/** Whether a sentence about self-corrections helps an answer about a conversation, and what it costs the other answers. */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { detectLanguage } from "../src/chat/detectLanguage";
import type { Message } from "../src/llm/types";
import { askPlan, readAnswer, type AskedBefore, type AskSource } from "../src/recordings/ask";
const arg = (n: string, d: string) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]!; };
const url = "http://127.0.0.1:8080", lang = arg("lang", "en"), set = arg("set", "fix"), out = arg("out", "fix.jsonl"), seeds = arg("seeds", "1,2,3").split(",").map(Number);
const only = arg("ways", "");
const A = "When a speaker corrects what they have just said, only the corrected version counts: give that one alone and leave out what was taken back.";
const B = "When a speaker corrects what they have just said, as in \"room six, no, sorry, room seven\", only the last version counts: give that one alone.";
const system = (line: string) => (m: Message[]): Message[] => [{ ...m[0]!, content: m[0]!.content.replace("\nDo not calculate", `\n${line}\nDo not calculate`) }, ...m.slice(1)];
const WAYS: Record<string, (m: Message[]) => Message[]> = {
  old: (m) => m,
  told: system(A),
  shown: system(B),
  last: (m) => [m[0]!, { ...m[1]!, content: `${m[1]!.content}\n${A}` }],
};
async function complete(messages: Message[], seed: number): Promise<string> {
  const r = await fetch(`${url}/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages, max_tokens: 400, temperature: 0.2, top_p: 0.9, repeat_penalty: 1, seed, chat_template_kwargs: { enable_thinking: false } }) });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return ((await r.json()) as any).choices[0].message.content;
}
const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[’']/g, "'").replace(/(\d)[ .,\u00a0\u202f](?=\d{3})/g, "$1");
const has = (text: string, any: string) => any.split("|").some((f) => { const p = plain(f); return new RegExp(`(?<![\\d${/^[a-zà-ÿ ]+$/i.test(p) ? "\\p{L}" : ""}])${p}(?![\\d${/^[a-zà-ÿ ]+$/i.test(p) ? "\\p{L}" : ""}])`, "u").test(plain(text)); });
const loose = (text: string, any: string) => any.split("|").some((f) => plain(text).includes(plain(f)));
const src = (id: string, lines: string[], paper: boolean, title: string, when: string): AskSource => ({ recordingId: id, title, when, paper, talk: !paper, lines: lines.map((text, i) => ({ no: i + 1, startMs: i * 5000, endMs: i * 5000 + 4500, text })) });
writeFileSync(out, "");
const put = (row: object) => appendFileSync(out, `${JSON.stringify(row)}\n`);
const ways = Object.entries(WAYS).filter(([w]) => !only || only.split(",").includes(w));
if (set === "fix") {
  const c = JSON.parse(readFileSync(join(import.meta.dirname, "fix.json"), "utf8"))[lang];
  for (const id of ["home", "clinic"]) {
    const s = src(id, c[id], false, id === "home" ? "Deposit" : "Visit", "8 January 2027");
    for (const [way, change] of ways) for (const [question, must, not] of c[`${id}Ask`]) for (const seed of seeds) {
      const plan = askPlan(question, [s], detectLanguage(question) ?? lang, {})!;
      const answer = readAnswer(await complete(change(plan.messages), seed), plan.refs).text;
      const missing = must.split("&").filter((m: string) => !(lang === "ja" || lang === "ko" || lang === "zh" ? new RegExp(`(?<!\\d)(?:${plain(m)})`, "u").test(plain(answer)) : has(answer, m)));
      const old = not ? (lang === "ja" || lang === "ko" || lang === "zh" ? new RegExp(`(?<!\\d)(?:${plain(not)})(?!\\d)`, "u").test(plain(answer)) : has(answer, not)) : null;
      put({ set, lang, id, way, question, seed, answer, missing, old });
    }
  }
} else {
  const cases = JSON.parse(readFileSync(join(import.meta.dirname, "cases", "ask", `${lang}.json`), "utf8"));
  for (const s of cases.sources.filter((x: any) => !x.paper)) for (const [way, change] of ways) for (const seed of seeds) {
    const one = src(s.id, s.lines, false, s.title, s.when);
    const go = async ({ question, must }: any, before: AskedBefore | null): Promise<AskedBefore> => {
      const plan = askPlan(question, [one], detectLanguage(question) ?? cases.language, { before })!;
      const reply = await complete(change(plan.messages), seed);
      const answer = readAnswer(reply, plan.refs).text;
      put({ set, lang, id: s.id, way, question, seed, answer, missing: must.filter((m: string) => !loose(answer, m)), open: !must.length });
      return { question, reply, refs: plan.refs };
    };
    let before: AskedBefore | null = null;
    for (const c of s.ask) { before = await go(c, before); for (const next of c.then ?? []) await go(next, before); }
  }
}
