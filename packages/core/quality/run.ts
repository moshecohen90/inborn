/**
 * How well the phone's writer files a dictation: every case of a set, through the app's own code, against the sections
 * two professionals would accept. Needs a llama-server with the writer loaded:
 *   tsx packages/core/quality/run.ts --set dev --langs en,de --place yes --fix yes --url http://127.0.0.1:8080 --out results.jsonl
 * `--forms notes,visit` keeps to those documents.
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compactGrammar } from "../src/llm/grammar";
import type { Message } from "../src/llm/types";
import { UNPLACED } from "../src/recordings/filing";
import { formOf, placeDictation } from "../src/recordings/forms";
import { cleanByCode } from "../src/recordings/tidy";
import type { TranscriptLine } from "../src/recordings/types";

interface Dictation {
  id: string;
  form: string;
  /** The line, then the sections it may stand in, the best one first. */
  lines: [text: string, ...sections: string[]][];
}

interface Correction {
  id: string;
  lines: string[];
  want: string[];
  must: string[];
  never: string[];
}

interface Cases {
  language: string;
  dictations: Dictation[];
  corrections: Correction[];
}

const arg = (name: string, fallback: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? fallback : (process.argv[at + 1] ?? fallback);
};
const list = (s: string) => s.split(",").filter(Boolean);

const url = arg("url", "http://127.0.0.1:8080");
const out = arg("out", "results.jsonl");
const sets = list(arg("set", "dev"));
const langs = list(arg("langs", "en"));
const forms = list(arg("forms", ""));
const place = arg("place", "") !== "";
const fix = arg("fix", "") !== "";

const speed = { read: 0, readMs: 0, wrote: 0, wroteMs: 0 };

async function complete(messages: Message[], schema: Record<string, unknown>, maxTokens: number): Promise<string> {
  const r = await fetch(`${url}/v1/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    /* The app's own settings for work in the background (recordings/writer.ts). */
    body: JSON.stringify({ messages, max_tokens: maxTokens, temperature: 0.2, top_p: 0.9, repeat_penalty: 1, seed: 100, chat_template_kwargs: { enable_thinking: false }, grammar: compactGrammar(schema) }),
  });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  const j = (await r.json()) as { choices: { message: { content: string } }[]; timings?: { prompt_n: number; prompt_ms: number; predicted_n: number; predicted_ms: number } };
  if (j.timings) {
    speed.read += j.timings.prompt_n;
    speed.readMs += j.timings.prompt_ms;
    speed.wrote += j.timings.predicted_n;
    speed.wroteMs += j.timings.predicted_ms;
  }
  return j.choices[0]!.message.content;
}

const linesOf = (texts: readonly string[]): TranscriptLine[] => texts.map((text, i) => ({ no: i + 1, startMs: i * 5000, endMs: i * 5000 + 4500, text }));
const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const save = (row: Record<string, unknown>) => appendFileSync(out, `${JSON.stringify(row)}\n`);

writeFileSync(out, "");
for (const set of sets) {
  for (const lang of langs) {
    const cases = JSON.parse(readFileSync(join(import.meta.dirname, "cases", set, `${lang}.json`), "utf8")) as Cases;
    if (place) {
      const sum = { lines: 0, right: 0, lost: 0, last: 0, lastRight: 0 };
      for (const d of cases.dictations.filter((c) => !forms.length || forms.includes(c.form))) {
        const form = formOf(d.form)!;
        const lines = linesOf(d.lines.map(([text]) => text));
        const filled = await placeDictation(form, lines, lines, { language: lang, complete });
        const where = new Map(filled?.items.map((i) => [i.lines[0], i.section]));
        const got = lines.map((l) => where.get(l.no) ?? UNPLACED);
        const end = form.sections[form.sections.length - 1]!.id;
        for (const [i, [, ...want]] of d.lines.entries()) {
          sum.lines++;
          if (want.includes(got[i]!)) sum.right++;
          else if (got[i] === UNPLACED) sum.lost++;
          if (want[0] === end) {
            sum.last++;
            if (want.includes(got[i]!)) sum.lastRight++;
          }
        }
        save({ kind: "place", set, lang, variant: "app", id: d.id, form: d.form, title: filled?.title, lines: d.lines.map(([text, ...want], i) => ({ text, want, got: got[i] })) });
      }
      console.log(`${set} ${lang} sorting: ${sum.right}/${sum.lines} lines right, ${sum.lost} left out, last section ${sum.lastRight}/${sum.last}`);
    }
    if (fix) {
      const sum = { all: 0, exact: 0, right: 0, kept: 0, flagged: 0, wrong: 0 };
      for (const c of cases.corrections) {
        const lines = linesOf(c.lines);
        const clean = cleanByCode(lines, lang);
        const text = plain(clean.map((l) => l.text).join(" "));
        const facts = c.must.every((m) => text.includes(plain(m))) && !c.never.some((n) => text.includes(plain(n)));
        const verdict = text === plain(c.want.join(" ")) ? "exact" : facts ? "right" : text === plain(c.lines.join(" ")) ? (clean.some((l) => l.check) ? "kept" : "wrong") : clean.some((l) => l.check) ? "flagged" : "wrong";
        sum.all++;
        sum[verdict]++;
        save({ kind: "fix", set, lang, id: c.id, verdict, said: c.lines, want: c.want, got: clean });
      }
      console.log(`${set} ${lang} corrections: of ${sum.all}, ${sum.exact} exact, ${sum.right} right in other words, ${sum.kept} kept as spoken with a mark, ${sum.flagged} changed wrongly with a mark, ${sum.wrong} wrong without a mark`);
    }
  }
}
console.log(`read ${speed.read} tokens at ${((speed.read / speed.readMs) * 1000).toFixed(1)}/s, wrote ${speed.wrote} at ${((speed.wrote / speed.wroteMs) * 1000).toFixed(1)}/s`);
