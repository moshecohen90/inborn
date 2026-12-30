// asks the phone's model about forms filled on a computer, read with the filled values in place: node run3.mjs <way> <out.jsonl>
import fs from "node:fs"; import http from "node:http";
const [way, out] = process.argv.slice(2), mind = way.endsWith("mind"), PORT = process.env.PORT, PAR = +(process.env.PAR ?? 4);
const done = new Set(fs.existsSync(out) ? fs.readFileSync(out, "utf8").trim().split("\n").filter(Boolean).map((l) => { const j = JSON.parse(l); return `${j.doc}|${j.i}`; }) : []);
const post = (body) => new Promise((ok, no) => { const q = http.request({ host: "127.0.0.1", port: PORT, path: "/v1/chat/completions", method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body) } }, (r) => { let t = ""; r.setEncoding("utf8"); r.on("data", (d) => (t += d)); r.on("end", () => (r.statusCode === 200 ? ok(JSON.parse(t)) : no(new Error(t.slice(0, 300))))); }); q.on("error", no); q.end(body); });
const FORM = "You answer questions about a filled-in form. The text has the form's printed words and, in their places, what the person filled in. [X] before words means that box is ticked, [ ] means it was left empty. A field with nothing after or under its label was left empty: say so. Answer in one to three short plain sentences, only from the form. If the form does not say, say that it does not." + (way.startsWith("listed") ? " At the end, every typed entry is listed once more under the name of its field; when the two seem to differ, the list is right." : "");
const jobs = [];
for (const f of fs.readdirSync(".").filter((f) => /^formq-/.test(f)).sort()) {
  const id = f.slice(6, -5), text = fs.readFileSync(`form-${id}.${way.startsWith("listed") ? "listed" : "typed"}.txt`, "utf8");
  JSON.parse(fs.readFileSync(f)).forEach((q, i) => { if (!done.has(`${id}|${i}`)) jobs.push({ id, i, q: q.q, text }); });
}
await Promise.all(Array.from({ length: PAR }, async () => {
  for (let j; (j = jobs.shift()); ) {
    const t = Date.now();
    const b = await post(JSON.stringify({ messages: [{ role: "system", content: FORM }, { role: "user", content: `The form:\n${j.text}\n\nQuestion: ${j.q}` }], ...(mind ? { max_tokens: 1900, temperature: 0.6, top_p: 0.95, thinking_budget_tokens: +(process.env.BUDGET ?? 1500), thinking_budget_message: "\n\nThat is enough to answer. I now write the answer from what I found above.\n" } : { max_tokens: 300, temperature: 0.2, top_p: 0.9 }), repeat_penalty: 1, seed: 101, cache_prompt: true, chat_template_kwargs: { enable_thinking: mind } }));
    fs.appendFileSync(out, JSON.stringify({ doc: j.id, i: j.i, type: "form", q: j.q, answer: b.choices[0].message.content.trim(), thought: b.choices[0].message.reasoning_content, finish: b.choices[0].finish_reason, wrote: b.usage.completion_tokens, read: b.usage.prompt_tokens, ms: Date.now() - t }) + "\n");
  }
}));
