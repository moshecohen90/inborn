import { existsSync, readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { fileURLToPath, URL } from "node:url";

/* The core is written for a bundler: imports without an extension, JSON without an attribute, TypeScript that has to be translated. */
registerHooks({
  resolve(name, context, next) {
    if (/^\.{1,2}\//.test(name) && context.parentURL?.endsWith(".ts") && !/\.(ts|json)$/.test(name)) for (const end of [".ts", "/index.ts"]) { const u = new URL(name + end, context.parentURL); if (existsSync(fileURLToPath(u))) return next(u.href, context); }
    return next(name, context);
  },
  load(u, context, next) {
    if (!u.includes("/packages/core/") || !/\.(ts|json)$/.test(u)) return next(u, context);
    const text = readFileSync(fileURLToPath(u), "utf8");
    return { format: "module", shortCircuit: true, source: u.endsWith(".json") ? `export default ${text}` : stripTypeScriptTypes(text, { mode: "transform" }) };
  },
});
const core = (f) => import(new URL(`../../../packages/core/src/recordings/${f}.ts`, import.meta.url).href);
const [{ exportRecording }, { cleanByCode }, { formOf }] = await Promise.all(["recordingExport", "tidy", "forms"].map(core));

/** The document the app itself makes of an example dictation, as the body of its HTML file: `app` holds the words of that language. */
export function documentOf(example, app) {
  const { title, lines, language, durationMs, form, items } = example;
  const clean = new Map(cleanByCode(lines, language).map((l) => [l.no, l.text]));
  const sections = formOf(form).sections.map((s) => ({ title: app[`form.${form}.${s.id}`], items: items.filter((i) => i.section === s.id).map((i) => ({ ...i, text: i.lines.map((n) => clean.get(n)).join(" ") })) }));
  const recording = { title, language, durationMs, origin: "dictation", createdAt: new Date(2026, 10, 9, 10, 12).getTime() };
  const html = exportRecording({ recording, lines, notes: null, words: {}, form: { name: app[`form.${form}`], sections } }, "html").body;
  return html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
}
