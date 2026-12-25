#!/usr/bin/env node
/**
 * Gate for the built site: every page references nothing off-origin, the only script is our own player where there is an
 * example, every link, file and redirect target exists, every language is complete, no page uses a word from wording.mjs,
 * and no page scrolls sideways.
 *
 *   node apps/site/check.mjs              (after build.mjs)
 *   RELEASE=1 node apps/site/check.mjs    also refuses a stand-in picture, sound or example
 */
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EN, LOCALES, MOVED_PAGES, RTL_LOCALES, TOKENS, appOrigin, legalRoutes, placeholders, siteOrigin, strings } from "./build.mjs";
import { headerProblems } from "./headerCheck.mjs";
import { stringProblems, wordingProblems } from "./wording.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const dist = path.join(here, "dist");
const src = path.join(here, "src");
const problems = [];

/** Strings the seven other languages still show in English, on purpose and by name. */
const toTranslate = new Set(readFileSync(path.join(src, "i18n/TODO-translate.txt"), "utf8").split("\n").filter((k) => k && !k.startsWith("#")));

/* ---------- The eight languages (F314–F316) ---------- */

/* The site's locale list is not allowed to be its own opinion: packages/i18n decides which languages exist, and a
   language that ships in the app with no page here (or the reverse) is exactly the drift this reads the source for. */
const i18nSrc = ["index.ts", "documentLang.ts"].map((f) => readFileSync(path.join(repoRoot, "packages/i18n/src", f), "utf8")).join("\n");
const declared = (name) => [...(/\[([^\]]*)\]/.exec(new RegExp(`${name}[^=]*=[^[]*(\\[[^\\]]*\\])`).exec(i18nSrc)?.[1] ?? "")?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const launch = declared("LAUNCH_LOCALES");
const siteCodes = LOCALES.map((l) => l.code);
if (launch.join(",") !== siteCodes.join(",")) problems.push(`the site builds ${siteCodes.join(",")} but packages/i18n launches ${launch.join(",")}`);
const rtl = [...(/RTL_LOCALES[^=]*=\s*new Set\(\[([^\]]*)\]/.exec(i18nSrc)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
if (rtl.join(",") !== [...RTL_LOCALES].join(",")) problems.push(`the site's RTL set is ${[...RTL_LOCALES].join(",")}, packages/i18n says ${rtl.join(",")}`);

/* Nothing here may be identical to English by accident. A short string legitimately can be (a brand, a licence id,
   "0 B", a model name), so the rule is: a sentence — long, with a space — that came back untouched was not translated.
   A string waiting for its translation is named in TODO-translate.txt. */
const enStrings = strings[EN.code];
const setOf = (s, re) => [...s.matchAll(re)].map((m) => m[0]).sort().join("|");
for (const key of toTranslate) if (!(key in enStrings)) problems.push(`TODO-translate.txt: "${key}" is not a key of en.json`);
for (const l of LOCALES) problems.push(...stringProblems(l.code, strings[l.code] ?? {}));
const tokensOf = (s) => setOf(s, /\{\{[A-Za-z_:.-]+\}\}/g);
const tagsOf = (s) => setOf(s, /<[^>]+>/g);
for (const l of LOCALES) {
  if (l === EN) continue;
  const file = `src/i18n/${l.code}.json`;
  if (!existsSync(path.join(src, `i18n/${l.code}.json`))) { problems.push(`missing ${file}`); continue; }
  const got = strings[l.code];
  for (const key of Object.keys(enStrings)) {
    if (!(key in got)) { problems.push(`${file}: no "${key}"`); continue; }
    if (tokensOf(enStrings[key]) !== tokensOf(got[key])) problems.push(`${file}: "${key}" does not carry the same {{tokens}} as English`);
    if (tagsOf(enStrings[key]) !== tagsOf(got[key])) problems.push(`${file}: "${key}" does not carry the same HTML as English`);
    if (!toTranslate.has(key) && got[key] === enStrings[key] && enStrings[key].length > 45 && /\s/.test(enStrings[key])) problems.push(`${file}: "${key}" is still the English sentence`);
  }
  for (const key of Object.keys(got)) if (!(key in enStrings)) problems.push(`${file}: "${key}" is not a key of en.json`);
}

/** Every .html under dist, in every language. */
function htmlFiles(dir, base = dist) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? htmlFiles(path.join(dir, e.name), base) : e.name.endsWith(".html") ? [path.relative(base, path.join(dir, e.name))] : []);
}
const pages = htmlFiles(dist);

/** The English page set is the contract: every other language serves the same paths under its own prefix. */
const localeDirs = LOCALES.filter((l) => l.dir).map((l) => l.dir);
const enPages = pages.filter((f) => !localeDirs.some((d) => f === `${d}` || f.startsWith(`${d}/`)));
for (const l of LOCALES) {
  if (l === EN) continue;
  for (const file of enPages) {
    if (!existsSync(path.join(dist, l.dir, file))) problems.push(`${l.code} is missing ${file}`);
  }
  if (!existsSync(path.join(dist, l.dir, "llms.txt"))) problems.push(`${l.code} is missing llms.txt`);
}
if (pages.length !== enPages.length * LOCALES.length) problems.push(`dist holds ${pages.length} pages, expected ${enPages.length} × ${LOCALES.length}`);

/** The path a file serves, e.g. "de/support.html" → "/de/support", "ja/index.html" → "/ja/". */
const servedPath = (file) => "/" + file.replace(/index\.html$/, "").replace(/\.html$/, "");
const localeOf = (file) => LOCALES.find((l) => l.dir && (file === `${l.dir}/index.html` || file.startsWith(`${l.dir}/`))) ?? EN;

/* An hreflang set is only useful if it is complete and if every page it names names this one back: a one-way
   alternate is the single most common way a multilingual site tells a search engine the wrong thing. */
const alternatesOf = (html) => new Map([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => [m[1], m[2]]));
/** A page that waits for review is built only on request, says so, and must stay out of every index and link. */
const isDraft = (file) => readFileSync(path.join(dist, file), "utf8").includes('<meta name="robots" content="noindex">');
const drafts = pages.filter(isDraft);
if (process.env.RELEASE === "1") problems.push(...drafts.map((f) => `${f}: a draft page is in the build (build without DRAFTS=1)`));
const byUrl = new Map(pages.map((f) => [`${siteOrigin}${servedPath(f)}`, f]));
for (const file of pages) {
  const html = readFileSync(path.join(dist, file), "utf8");
  const l = localeOf(file);
  const alt = alternatesOf(html);
  const expected = [...LOCALES.map((o) => o.code), "x-default"];
  const got = [...alt.keys()];
  if (got.join(",") !== expected.join(",")) { problems.push(`${file}: hreflang set is ${got.join(",") || "empty"}, expected ${expected.join(",")}`); continue; }
  if (alt.get("x-default") !== alt.get(EN.code)) problems.push(`${file}: x-default is ${alt.get("x-default")}, not the English page`);
  if (alt.get(l.code) !== `${siteOrigin}${servedPath(file)}`) problems.push(`${file}: does not name itself as the ${l.code} alternate`);
  const canonical = /<link rel="canonical" href="([^"]+)">/.exec(html)?.[1];
  if (canonical !== `${siteOrigin}${servedPath(file)}`) problems.push(`${file}: canonical is ${canonical}, not its own URL`);
  const lang = /<html lang="([^"]+)" dir="([^"]+)">/.exec(html);
  if (lang?.[1] !== l.code) problems.push(`${file}: <html lang> is ${lang?.[1]}, expected ${l.code}`);
  if (lang?.[2] !== (RTL_LOCALES.has(l.code.split("-")[0]) ? "rtl" : "ltr")) problems.push(`${file}: wrong dir for ${l.code}`);
  for (const [code, url] of alt) {
    if (code === "x-default") continue;
    const target = byUrl.get(url);
    if (!target) { problems.push(`${file}: alternate ${code} points at ${url}, which the site does not build`); continue; }
    const back = alternatesOf(readFileSync(path.join(dist, target), "utf8"));
    if (back.get(l.code) !== `${siteOrigin}${servedPath(file)}`) problems.push(`${file}: ${code} (${target}) does not point back at it`);
  }
  /* The English legal texts and the English example are published as English on purpose and carry lang="en"; nothing else may be. */
  if (l !== EN) {
    const outside = html.replace(/<(article|aside|a|h2|p|span)\b[^>]* lang="en"[^>]*>[\s\S]*?<\/\1>/g, "").replace(/<(script|style)[\s\S]*?<\/\1>/g, "");
    for (const key of Object.keys(enStrings)) {
      if (toTranslate.has(key)) continue;
      const value = enStrings[key];
      if (value.length > 45 && /\s/.test(value) && outside.includes(value.replace(/&/g, "&amp;"))) {
        problems.push(`${file}: still shows the English "${key}"`);
        break;
      }
    }
  }
}

/* One index, eight maps, and each map lists exactly the pages that language serves: a sitemap that promises a URL
   the build does not write is worse than no sitemap, and a page missing from it is a page that stays unindexed. */
const index = readFileSync(path.join(dist, "sitemap.xml"), "utf8");
const listed = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const expectedMaps = LOCALES.map((l) => `${siteOrigin}/sitemap-${l.code}.xml`);
if (listed.join(",") !== expectedMaps.join(",")) problems.push(`sitemap.xml lists ${listed.join(",")}, expected ${expectedMaps.join(",")}`);
for (const l of LOCALES) {
  const map = path.join(dist, `sitemap-${l.code}.xml`);
  if (!existsSync(map)) { problems.push(`missing sitemap-${l.code}.xml`); continue; }
  const urls = [...readFileSync(map, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
  const want = pages.filter((f) => localeOf(f) === l && !f.endsWith("404.html") && !isDraft(f)).map((f) => `${siteOrigin}${servedPath(f)}`).sort();
  if (urls.join("\n") !== want.join("\n")) problems.push(`sitemap-${l.code}.xml does not list exactly the ${l.code} pages (${urls.length} vs ${want.length})`);
  for (const u of urls) if (!byUrl.has(u)) problems.push(`sitemap-${l.code}.xml lists ${u}, which is not built`);
  const llms = readFileSync(path.join(dist, l.dir, "llms.txt"), "utf8");
  if (!llms.includes(`](${siteOrigin}${l.dir ? `/${l.dir}` : ""}/)`)) problems.push(`${l.dir || "."}/llms.txt does not link its own home page`);
  for (const o of LOCALES) if (!llms.includes(`${siteOrigin}${o.dir ? `/${o.dir}` : ""}/`)) problems.push(`${l.dir || "."}/llms.txt does not name the ${o.code} site`);
}
if (!readFileSync(path.join(dist, "robots.txt"), "utf8").includes(`Sitemap: ${siteOrigin}/sitemap.xml`)) problems.push("robots.txt does not name the sitemap index");

problems.push(...headerProblems(readFileSync(path.join(dist, "_headers"), "utf8")));

/* A redirect has to name a page that is gone and land on one that exists, at a spot that exists on it. */
const hasId = (file, id) => new RegExp(`\\bid="${id}"`).test(readFileSync(path.join(dist, file), "utf8"));
const fileOf = (served) => pages.find((f) => servedPath(f) === served);
const moved = readFileSync(path.join(dist, "_redirects"), "utf8").trim().split("\n").map((line) => line.split(" "));
if (moved.length !== Object.keys(MOVED_PAGES).length * LOCALES.length) problems.push(`_redirects holds ${moved.length} lines, expected ${Object.keys(MOVED_PAGES).length} × ${LOCALES.length}`);
for (const [from, to, code] of moved) {
  const [target, id] = to.split("#");
  if (code !== "301") problems.push(`_redirects: ${from} answers ${code}, not 301`);
  if (fileOf(from)) problems.push(`_redirects: ${from} is a page the site still builds`);
  if (!fileOf(target)) problems.push(`_redirects: ${from} goes to ${to}, which the site does not build`);
  else if (id && !hasId(fileOf(target), id)) problems.push(`_redirects: ${from} goes to ${to}, and that page has no "${id}"`);
}

/* The stand-ins are listed by content, so putting the real file in its place is what clears one. */
const standIns = [path.join(dist, "media"), path.join(src, "example")]
  .flatMap((dir) => readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)))
  .filter((f) => statSync(f).isFile())
  .map((f) => placeholders[createHash("sha256").update(readFileSync(f)).digest("hex")])
  .filter(Boolean);
if (process.env.RELEASE === "1") problems.push(...standIns.map((what) => `still a stand-in: ${what}`));

/** The site's own scripts, each with the part of a page that needs it. */
const SCRIPTS = [
  { tag: /<script src="\/demo\.js\?v=[0-9a-f]{10}" defer><\/script>/g, needs: /<section[^>]* data-demo /, what: "the player" },
  { tag: /<script src="\/mark\.js\?v=[0-9a-f]{10}" type="module"><\/script>/g, needs: /<div[^>]* data-mark /, what: "the reader of the AI mark" },
];
for (const file of pages) {
  const html = readFileSync(path.join(dist, file), "utf8");
  /* JSON-LD is a data block: WHATWG "prepare the script element" returns before the CSP step, so it never executes.
     A script of ours is loaded once, and only by a page that holds what it serves. Any other is fatal. */
  const ld = [];
  const stripped = html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (_, body) => { ld.push(body); return ""; });
  for (const { tag, needs, what } of SCRIPTS) {
    const loads = stripped.match(tag)?.length ?? 0;
    if (loads !== (needs.test(html) ? 1 : 0)) problems.push(`${file}: loads ${what} ${loads} times`);
  }
  if (/<script/i.test(SCRIPTS.reduce((rest, { tag }) => rest.replace(tag, ""), stripped))) problems.push(`${file}: contains <script>`);
  if (!ld.length && !file.endsWith("404.html")) problems.push(`${file}: no JSON-LD`);
  for (const body of ld) {
    if (/[<>]/.test(body)) problems.push(`${file}: ld+json contains a raw angle bracket (escape as \\u003c / \\u003e)`);
    try {
      const data = JSON.parse(body);
      if (data["@context"] !== "https://schema.org") problems.push(`${file}: ld+json @context is not https://schema.org`);
      /* A German page whose structured data says inLanguage "en" is a German page a search engine files as English. */
      for (const node of data["@graph"] ?? []) {
        if (node.inLanguage && node.inLanguage !== localeOf(file).code) problems.push(`${file}: ld+json ${node["@type"]} says inLanguage ${node.inLanguage}`);
      }
    } catch (e) {
      problems.push(`${file}: ld+json is not valid JSON (${e.message})`);
    }
  }
  const ownLocale = localeOf(file).dir ? `/${localeOf(file).dir}` : "";
  if (!legalRoutes.includes(servedPath(file).slice(ownLocale.length))) problems.push(...wordingProblems(file, html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ")), ...ld.flatMap((body) => wordingProblems(`${file} (JSON-LD)`, body)));
  if (/<iframe|<object|<embed/i.test(html)) problems.push(`${file}: embeds content`);
  /* The legal texts render their own {{PLACEHOLDER}} chips on purpose; only the generator's own tokens are a bug. */
  const stray = new RegExp(`\\{\\{(${TOKENS.join("|")})\\}\\}`).exec(html);
  if (stray) problems.push(`${file}: unresolved build token ${stray[0]}`);
  const strayKey = /\{\{t:[^}]*\}\}/.exec(html);
  if (strayKey) problems.push(`${file}: unresolved string key ${strayKey[0]}`);
  for (const m of html.matchAll(/\b(?:src|srcset|data-src|href|action)="([^"]+)"/g)) {
    const ref = m[1];
    if (/^https?:\/\//.test(ref)) {
      // Outbound hyperlinks (stores' refund pages, licence texts) are fine; anything the browser would fetch is not.
      const tag = html.slice(Math.max(0, m.index - 200), m.index);
      const isAsset = /<(link|img|script|source|video|audio|iframe|object|embed)\b[^>]*$/i.test(tag);
      const own = ref.startsWith(siteOrigin);
      if (isAsset && !own) problems.push(`${file}: loads external asset ${ref}`);
      if (ref.startsWith(appOrigin)) problems.push(`${file}: links to the earlier web app (${ref})`);
      if (ref.startsWith("https://play.google.com/store/apps/details") && !/&(amp;)?referrer=.*utm_campaign%3Dsite-/.test(ref)) problems.push(`${file}: a Google Play link with no campaign tag (${ref})`);
      continue;
    }
    if (/^(mailto:|data:)/.test(ref)) continue;
    const [local, id] = [ref.replace(/[#?].*$/, "") || servedPath(file), /#(.+)$/.exec(ref)?.[1]];
    if (!isDraft(file) && drafts.some((d) => servedPath(d) === local)) problems.push(`${file}: links to a draft page (${ref})`);
    if (id && fileOf(local) && !hasId(fileOf(local), id)) problems.push(`${file}: ${ref} names a spot that page does not have`);
    const candidates = [local, `${local}.html`, local.replace(/\/$/, "/index.html")].map((p) => path.join(dist, p));
    if (!candidates.some((p) => existsSync(p))) problems.push(`${file}: dead link ${ref}`);
  }
  if (!/<meta name="description"/.test(html)) problems.push(`${file}: no meta description`);
  if (!/<html lang="/.test(html)) problems.push(`${file}: no lang attribute`);
}
for (const f of ["sitemap.xml", "robots.txt", "llms.txt", "404.html", "favicon.svg", "site.css", "demo.js", "mark.js"]) {
  if (!existsSync(path.join(dist, f))) problems.push(`missing ${f}`);
}

/* A page that pans sideways on a phone is unreadable there, and CSS alone cannot say whether it does: the home band
   held a 760px table and overflowed by 388px at 390 with every rule looking correct (QA F240). So: measure it. */
const WIDTHS = [390, 768, 1280];
const listing = (dir) => (existsSync(dir) ? readdirSync(dir).sort().reverse().map((d) => path.join(dir, d)) : []);
/** playwright-core and a headless shell, wherever npx and Playwright keep them on this machine; null when either is missing. */
function headlessShell() {
  const require = createRequire(import.meta.url);
  const npx = listing(path.join(os.homedir(), ".npm/_npx")).map((d) => path.join(d, "node_modules"));
  const modules = [process.env.PLAYWRIGHT_CORE_DIR, ...npx].filter(Boolean).map((d) => path.join(d, "playwright-core")).find((d) => existsSync(d));
  const caches = ["Library/Caches/ms-playwright", ".cache/ms-playwright"].flatMap((d) => listing(path.join(os.homedir(), d)));
  const executablePath = process.env.CHROMIUM_PATH ??
    caches.filter((d) => /chromium_headless_shell-\d+$/.test(d)).flatMap(listing).map((d) => path.join(d, "chrome-headless-shell")).find((f) => existsSync(f));
  return modules && executablePath ? { playwright: require(modules), executablePath } : null;
}

const MIME = { ".html": "text/html", ".css": "text/css", ".svg": "image/svg+xml", ".txt": "text/plain", ".xml": "application/xml", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp", ".js": "text/javascript", ".m4a": "audio/mp4" };
/* Over file:// the pages' absolute /site.css never loads and every unstyled table "overflows": the gate has to serve dist. */
function serve() {
  const server = createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "") || "index.html";
    const file = [rel, `${rel}.html`, path.join(rel, "index.html")].map((p) => path.join(dist, p)).find((p) => p.startsWith(dist) && existsSync(p) && statSync(p).isFile());
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ server, port: server.address().port })));
}

const shell = headlessShell();
if (!shell) {
  console.log("· no headless chromium: the sideways-scroll measurement was skipped (needs playwright-core and a chrome-headless-shell; PLAYWRIGHT_CORE_DIR and CHROMIUM_PATH say where)");
} else {
  const { server, port } = await serve();
  const browser = await shell.playwright.chromium.launch({ headless: true, executablePath: shell.executablePath, args: ["--disable-gpu", "--hide-scrollbars", "--use-mock-keychain"] });
  for (const width of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await ctx.newPage();
    for (const file of pages) {
      await page.goto(`http://127.0.0.1:${port}/${file}`, { waitUntil: "load" });
      const out = await page.evaluate(() => {
        const dom = globalThis.document;
        const win = globalThis.innerWidth;
        const wide = [...dom.querySelectorAll("*")]
          .filter((el) => el.getBoundingClientRect().right > win + 1)
          .map((el) => `${el.tagName.toLowerCase()}.${(el.className || "").toString().split(" ")[0]}`)
          .slice(0, 4);
        return { doc: dom.documentElement.scrollWidth, win, wide: [...new Set(wide)] };
      });
      if (out.doc > out.win + 1) problems.push(`${file}: scrolls sideways at ${width} (${out.doc} > ${out.win})${out.wide.length ? ` — ${out.wide.join(", ")}` : ""}`);
    }
    await ctx.close();
  }
  await browser.close();
  server.close();
}

if (problems.length) {
  console.error(problems.map((p) => `✗ ${p}`).join("\n"));
  process.exit(1);
}
console.log(`✓ ${pages.length} pages in ${LOCALES.length} languages: strings complete, hreflang symmetric, sitemaps exact, ${moved.length} redirects land, no script but our own, no external assets, no dead links, no banned wording, CSP present${shell ? `, no sideways scroll at ${WIDTHS.join("/")}` : ""}`);
if (drafts.length) console.log(`· ${drafts.length} of them are drafts (DRAFTS=1); RELEASE=1 refuses them`);
if (toTranslate.size) console.log(`· ${toTranslate.size} strings are still English in the other languages (src/i18n/TODO-translate.txt)`);
if (standIns.length) console.log(`· ${standIns.length} stand-ins are still in place (src/placeholders.json); RELEASE=1 refuses them`);
