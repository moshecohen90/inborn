import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { compactGrammar } from "../src/llm/grammar";
import type { Message } from "../src/llm/types";
import { mergeItems, partMessages, partSchema, planNotes, readPart } from "../src/recordings/notes";
import type { TranscriptLine } from "../src/recordings/types";

const at = (n: string) => process.argv[process.argv.indexOf(`--${n}`) + 1]!;
const out = at("out");
const lang = at("langs");
const FILE: Record<string, string> = { pt: "pt-BR", zh: "zh-Hant" };
const talks = JSON.parse(readFileSync(new URL("./talks.json", import.meta.url), "utf8")) as Record<string, { lang: string; text: string }>;
const split = (text: string): TranscriptLine[] => (text.match(/[^.?!。？！]+[.?!。？！]+\s*/g) ?? [text]).map((s, i) => ({ no: i + 1, startMs: i * 3000, endMs: i * 3000 + 2900, text: s.trim() }) as TranscriptLine);
const cases: { id: string; lines: TranscriptLine[] }[] = Object.entries(talks).filter(([, t]) => t.lang === lang).map(([id, t]) => ({ id, lines: split(t.text) }));
for (const who of ["lawyer", "doctor"]) {
  const { lines } = JSON.parse(readFileSync(new URL(`../../../apps/mobile/assets/examples/example-${FILE[lang] ?? lang}-${who}.json`, import.meta.url), "utf8")) as { lines: TranscriptLine[] };
  cases.push({ id: who, lines });
  cases.push({ id: `${who}-middle`, lines: lines.slice(3, 13).map((l, i) => ({ ...l, no: i + 1 })) });
}
const NEW = 'kind "task": something somebody still has to do after this conversation, such as send, pay, call, sign or bring. What already happened, what is so and what was explained is never a task. kind "decision"';
type Schema = { properties: { items: { items: { properties: Record<string, unknown>; required: string[] } } } };
const VARIANTS = { now: [false, false], order: [true, false], both: [true, true], words: [false, true] } as const;
async function complete(messages: Message[], schema: Record<string, unknown>): Promise<string> {
  const r = await fetch("http://127.0.0.1:8080/v1/chat/completions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages, max_tokens: 1000, temperature: 0.2, top_p: 0.9, repeat_penalty: 1, seed: 100, chat_template_kwargs: { enable_thinking: false }, grammar: compactGrammar(schema) }) });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return ((await r.json()) as { choices: { message: { content: string } }[] }).choices[0]!.message.content;
}
writeFileSync(out, "");
for (const [variant, [order, words]] of Object.entries(VARIANTS)) {
  for (const c of cases) {
    const parts = [];
    for (const part of planNotes(c.lines).parts) {
      const messages = partMessages(part, lang);
      if (words) messages[0] = { ...messages[0]!, content: String(messages[0]!.content).replace(/kind "task": something somebody has to do\. kind "decision"/, NEW) };
      const schema = partSchema(part) as unknown as Schema;
      if (order) { const { kind, text, line } = schema.properties.items.items.properties; schema.properties.items.items.properties = { text, line, kind }; schema.properties.items.items.required = ["text", "line", "kind"]; }
      parts.push(readPart(await complete(messages, schema as unknown as Record<string, unknown>), part, lang));
    }
    const items = mergeItems(parts, lang);
    const n = (k: string) => items.filter((i) => i.kind === k).length;
    console.log(`${lang} ${variant} ${c.id}: ${n("task")} task, ${n("decision")} decision, ${n("date")} date, ${n("point")} point`);
    appendFileSync(out, `${JSON.stringify({ lang, variant, id: c.id, lines: c.lines.map((l) => l.text), items })}\n`);
  }
}
