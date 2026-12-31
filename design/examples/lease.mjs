// The lease every phone starts with: lease.<locale>.json as a four-page PDF, and beside it what each page says.
// PLAYWRIGHT_CORE_DIR=<node_modules with playwright-core> node design/examples/lease.mjs [locale …]
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findChromium, loadPlaywright } from "../store/chromium.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const TO = join(HERE, "../../apps/mobile/assets/examples");
/* Open Font License: the letters travel inside the PDF. */
const FONT = { ja: "Noto Serif JP", ko: "Noto Serif KR", "zh-Hant": "Noto Serif TC" };
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

const html = (locale, l) => {
  const font = FONT[locale] ?? "Noto Serif";
  /* One file with just the letters it has. */
  const letters = encodeURIComponent([...new Set(`${JSON.stringify(l)}0123456789`)].sort().join(""));
  return `<!doctype html><html lang="${locale}"><title>${esc(l.title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${font.replaceAll(" ", "+")}:wght@400;700&amp;display=block&amp;text=${letters}">
<style>
@page { size: ${locale === "en" ? "8.5in 11in" : "A4"}; margin: 0 }
* { margin: 0; box-sizing: border-box }
body { font: 400 17pt/1.6 "${font}"; color: #1c1c1c; text-spacing-trim: trim-start }
section { position: relative; height: ${locale === "en" ? "11in" : "297mm"}; padding: 24mm 24mm 20mm; break-after: page; overflow: hidden }
section:last-of-type { break-after: auto }
h1 { font-size: 29pt; line-height: 1.25; margin-bottom: 3mm }
.note { font-size: 13pt; color: #555; padding-bottom: 7mm; border-bottom: .4mm solid #1c1c1c }
h2 { font-size: 18pt; margin: 9mm 0 2.5mm }
section > h2:first-child { margin-top: 0 }
p + p { margin-top: 3mm }
footer { position: absolute; bottom: 9mm; left: 0; right: 0; text-align: center; font-size: 12pt; color: #555 }
</style>
${l.pages
  .map((page, i) => `<section>${i ? "" : `<h1>${esc(l.title)}</h1><p class="note">${esc(l.note)}</p>`}${page.map((c) => `<h2>${esc(c.h)}</h2>${c.p.map((p) => `<p>${esc(p)}</p>`).join("")}`).join("")}<footer>${esc(l.page.replace("{n}", i + 1))}</footer></section>`)
  .join("\n")}`;
};

const pw = loadPlaywright();
if (!pw) throw new Error("PLAYWRIGHT_CORE_DIR must hold playwright-core");
const browser = await pw.chromium.launch({ executablePath: findChromium(pw.chromium) });
mkdirSync(TO, { recursive: true });
const asked = process.argv.slice(2);
for (const locale of asked.length ? asked : readdirSync(HERE).flatMap((f) => /^lease\.(.+)\.json$/.exec(f)?.[1] ?? [])) {
  const l = JSON.parse(readFileSync(join(HERE, `lease.${locale}.json`), "utf8"));
  /* An old browser gets plain font files. A variable one is drawn into the PDF letter by letter, and the iPhone's reader then mixes up the words of a line. */
  const page = await browser.newPage({ userAgent: "Mozilla/5.0 (Windows NT 6.1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/40.0.2214.115 Safari/537.36" });
  await page.setContent(html(locale, l), { waitUntil: "networkidle" });
  const loaded = await page.evaluate(async () => (await document.fonts.ready, [...document.fonts].filter((f) => f.status === "loaded").length));
  if (!loaded) throw new Error(`${locale}: the font did not load`);
  const over = await page.evaluate(() => [...document.querySelectorAll("section")].findIndex((s) => s.lastElementChild.previousElementSibling.getBoundingClientRect().bottom > s.lastElementChild.getBoundingClientRect().top - 8));
  if (over >= 0) throw new Error(`${locale}: page ${over + 1} is too long`);
  writeFileSync(join(TO, `lease-${locale}.pdf`), await page.pdf({ preferCSSPageSize: true }));
  await page.close();
  const pages = l.pages.map((page, i) => [...(i ? [] : [l.title, l.note]), ...page.flatMap((c) => [c.h, ...c.p])].join("\n\n"));
  writeFileSync(join(TO, `lease-${locale}.json`), `${JSON.stringify({ name: `${l.file}.pdf`, language: locale.slice(0, 2), pages }, null, 2)}\n`);
  console.log(locale, l.pages.length, "pages");
}
await browser.close();
