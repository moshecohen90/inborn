import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { compactGrammar } from "../src/llm/grammar";
import type { Message } from "../src/llm/types";
import { readJson, talkItems, titleMessages, titleOf, writeNotes } from "../src/recordings/notes";
import type { TranscriptLine } from "../src/recordings/types";

const at = (n: string) => process.argv[process.argv.indexOf(`--${n}`) + 1]!;
const out = at("out");
const lang = at("langs");
const FILE: Record<string, string> = { pt: "pt-BR", zh: "zh-Hant" };
const talks = JSON.parse(readFileSync(new URL("./talks.json", import.meta.url), "utf8")) as Record<string, { lang: string; text: string }>;
const line = (text: string, i: number): TranscriptLine => ({ no: i + 1, startMs: i * 3000, endMs: i * 3000 + 2900, text }) as TranscriptLine;
const split = (text: string): TranscriptLine[] => (text.match(/[^.?!。？！]+[.?!。？！]+\s*/g) ?? [text]).map((s, i) => line(s.trim(), i));
const cases: { id: string; lines: TranscriptLine[] }[] = Object.entries(talks).filter(([, t]) => t.lang === lang).map(([id, t]) => ({ id, lines: split(t.text) }));
for (const who of ["lawyer", "doctor"]) {
  const { lines } = JSON.parse(readFileSync(new URL(`../../../apps/mobile/assets/examples/example-${FILE[lang] ?? lang}-${who}.json`, import.meta.url), "utf8")) as { lines: TranscriptLine[] };
  cases.push({ id: who, lines });
  if (who === "lawyer") {
    const from = lines[0]!.startMs;
    cases.push({ id: "store-44s", lines: lines.filter((l) => l.endMs <= from + 44_000) });
    cases.push({ id: "store-38s", lines: lines.filter((l) => l.endMs > lines.at(-1)!.endMs - 38_000).map((l, i) => ({ ...l, no: i + 1 })) });
  }
}
async function complete(messages: Message[], schema: Record<string, unknown>, max_tokens: number): Promise<string> {
  const r = await fetch("http://127.0.0.1:8080/v1/chat/completions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages, max_tokens, temperature: 0.2, top_p: 0.9, repeat_penalty: 1, seed: 100, chat_template_kwargs: { enable_thinking: false }, grammar: compactGrammar(schema) }) });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return ((await r.json()) as { choices: { message: { content: string } }[] }).choices[0]!.message.content;
}
const TITLE = { type: "object", properties: { title: { type: "string", maxLength: 70 } }, required: ["title"], additionalProperties: false };
const titled = async (said: string[]) => titleOf(String(readJson(await complete(titleMessages(said, lang), TITLE, 60))?.title ?? "").replace(/\s+/g, " "));
writeFileSync(out, "");
for (const c of cases) {
  const t0 = Date.now();
  const w = await writeNotes(c.lines, { language: lang, complete });
  const ms = Date.now() - t0;
  const items = w ? talkItems(w.items, c.lines) : [];
  const all = c.lines.map((l) => l.text);
  const kept = items.map((i) => i.text);
  const titles = { kept: w?.title, opening: await titled(all.slice(0, 30)), all: await titled(all), openingKept: await titled([...all.slice(0, 10), ...kept.filter((k) => !all.slice(0, 10).includes(k))]) };
  console.log(`${lang} ${c.id}: ${c.lines.length} lines, ${["task", "decision", "date", "point"].map((k) => `${items.filter((i) => i.kind === k).length} ${k}`).join(", ")}, ${Math.round(ms / 1000)} s\n  ${JSON.stringify(titles)}`);
  appendFileSync(out, `${JSON.stringify({ lang, id: c.id, ms, titles, lines: all, items })}\n`);
}
