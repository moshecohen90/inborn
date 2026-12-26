#!/usr/bin/env node
/**
 * Static site generator for the Inborn website.
 *
 *   node apps/site/build.mjs            → apps/site/dist
 *
 * Plain HTML and CSS, plus a script of our own on two kinds of page (public/demo.js plays an example, public/mark.js looks
 * for the AI mark in a file), and zero third-party requests. Every page reads in full without the scripts. privacy.html, terms.html and accessibility.html are
 * rendered from docs/legal/*.md and licenses.html from docs/legal/NOTICE.json at build time, so the site cannot drift
 * from the legal sources. `{{PLACEHOLDER}}` tokens in the legal texts are rendered as visible chips until they are filled.
 *
 * Every page is built once per launch locale: English at the root, the other seven under /<locale>/. The page
 * fragments hold structure only: every string lives in src/i18n/<locale>.json under the same key. A string still waiting
 * for its translation is English in that file and its key is listed in src/i18n/TODO-translate.txt.
 *
 * Environment:
 *   DRAFTS=1      also builds the pages that wait for review (PROFESSIONS below), each marked as a draft and noindex
 *   SITE_ORIGIN   canonical origin for links, sitemap and JSON-LD (default packages/core/src/site/origins.json)
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { qrSvg } from "./qr.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const src = path.join(here, "src");
const pub = path.join(here, "public");
const dist = path.join(here, "dist");
/* The one place the origins are written down; the deploy passes the same values as env (packages/core/src/site/origins.json). */
const origins = JSON.parse(readFileSync(path.join(repoRoot, "packages/core/src/site/origins.json"), "utf8"));
export const siteOrigin = process.env.SITE_ORIGIN ?? origins.site;
/** The earlier chat web app. It keeps running for the people whose chats sit in it, and no page here links to it (check.mjs). */
export const appOrigin = process.env.APP_ORIGIN ?? origins.app;

/* ---------- Locales ---------- */

/**
 * The eight launch locales of packages/i18n, in that order, English first because the root of the site is English
 * (check.mjs asserts the two lists match). `dir` is the URL segment: lowercase, because a static host is the one
 * place where `/pt-BR/` and `/pt-br/` are two different pages.
 */
export const LOCALES = [
  { code: "en", dir: "", name: "English", og: "en_US" },
  { code: "ja", dir: "ja", name: "日本語", og: "ja_JP" },
  { code: "de", dir: "de", name: "Deutsch", og: "de_DE" },
  { code: "fr", dir: "fr", name: "Français", og: "fr_FR" },
  { code: "es", dir: "es", name: "Español", og: "es_ES" },
  { code: "pt-BR", dir: "pt-br", name: "Português (Brasil)", og: "pt_BR" },
  { code: "ko", dir: "ko", name: "한국어", og: "ko_KR" },
  { code: "zh-Hant", dir: "zh-hant", name: "繁體中文", og: "zh_TW" },
];
/** Same set as packages/i18n RTL_LOCALES: none of them launches today, and the layout must already be right when one does. */
export const RTL_LOCALES = new Set(["he", "ar", "fa", "ur"]);
export const EN = LOCALES[0];
/** The writing direction a locale renders in. None of the eight launches RTL; the layout must already be right when one does. */
export const htmlDir = (code) => (RTL_LOCALES.has(code.split("-")[0]) ? "rtl" : "ltr");
const root = (l) => (l.dir ? `/${l.dir}` : "");
/** A page's path inside a locale: "/" is the locale's home, everything else keeps the English path. */
const href = (l, p) => (p === "/" ? `${root(l)}/` : `${root(l)}${p}`);
const abs = (l, p) => `${siteOrigin}${href(l, p)}`;

export const strings = Object.fromEntries(
  LOCALES.map((l) => {
    const file = path.join(src, `i18n/${l.code}.json`);
    if (!existsSync(file)) {
      if (l !== EN) console.warn(`· no src/i18n/${l.code}.json yet: that locale falls back to English (check.mjs fails on it)`);
      return [l.code, {}];
    }
    return [l.code, JSON.parse(readFileSync(file, "utf8"))];
  }),
);
/** A missing key falls back to English so a half-finished translation still builds; check.mjs is what refuses to ship it. */
export function t(l, key) {
  const value = strings[l.code][key] ?? strings[EN.code][key];
  if (value === undefined) throw new Error(`no string "${key}" in src/i18n/en.json`);
  return value;
}

/* ---------- Facts ---------- */

/** Must read exactly like packages/core's formatModelBytes (catalog-resume.test.ts), or the app and the site quote two different sizes for the same file (F281). */
function formatModelBytes(bytes) {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(bytes >= 10e9 ? 0 : 1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.round(bytes / 1e3)} kB`;
}
const catalog = JSON.parse(readFileSync(path.join(repoRoot, "packages/core/src/catalog/manifest.json"), "utf8"));
const bytesOf = (id) => catalog.models.find((m) => m.id === id)?.bytes ?? (() => { throw new Error(`catalog has no model "${id}"`); })();

/**
 * Every number the pages quote, written once. The words round them ("about", "a phone with … or more") are strings, so
 * they translate. File sizes come from the catalog the app itself downloads by.
 */
export const FACTS = {
  PRICE_USD: "14.99",
  APP_SIZE: "130 MB",
  WRITER_MEMORY: "6 GB",
  SIZE_WRITER: formatModelBytes(bytesOf("writer")),
  SIZE_EARS_EU: formatModelBytes(bytesOf("speech-parakeet")),
  SIZE_EARS_ASIA: formatModelBytes(bytesOf("speech-whisper-small")),
};

/** `live` turns on when the public listing resolves: it puts the store's badge on every page and drops the "not yet" line. */
export const stores = {
  android: { name: "Google Play", live: true, href: "https://play.google.com/store/apps/details?id=com.inbornapp.mobile" },
  ios: { name: "App Store", live: false, href: "https://apps.apple.com/app/id6809165161" },
};

/** One page per profession, from src/profession.html. While `live` is false only a DRAFTS build writes them; no menu links to them either way. */
export const PROFESSIONS = { live: false, pages: { lawyers: "lawyer", doctors: "doctor" } };

/** The line about a computer version. It stays off until there is one to download. */
const DESKTOP_LIVE = false;

/** Play Console reports installs by this tag, so the site needs no analytics of its own to know which page worked. */
export const playUrl = (place) =>
  `${stores.android.href}&referrer=${encodeURIComponent(`utm_source=inbornapp.com&utm_medium=web&utm_campaign=site-${place}`)}`;

/** Apple's localized artwork varies per language, Google's is one ratio; both are drawn 48 px high. */
const APPLE_BADGE_WIDTH = { ja: 131, fr: 152, ko: 156, "zh-Hant": 131 };
const badgeWidth = (id, code) => (id === "ios" ? (APPLE_BADGE_WIDTH[code] ?? 144) : 162);
export const BADGES_DIR = path.join(repoRoot, "apps/mobile/public/badges");

/* ---------- Files with a hash in their address ---------- */

const sha = (data) => createHash("sha256").update(data).digest("hex");

/** The files a browser keeps for a year. The hash in the address is what lets a new release reach someone who has the old one. */
function asset(p) {
  const file = p === "/site.css" ? path.join(src, "site.css") : path.join(pub, p);
  return `${p}?v=${sha(readFileSync(file)).slice(0, 10)}`;
}

/** Stand-ins by content: replacing the file is all it takes to clear one (check.mjs refuses a release while any is left). */
export const placeholders = JSON.parse(readFileSync(path.join(src, "placeholders.json"), "utf8"));
const isPlaceholder = (file) => sha(readFileSync(file)) in placeholders;

/** Placeholders we can fill now; everything else stays a visible chip (title attribute explains why). */
const filled = { PRIVACY_URL: "/privacy" };

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

/** JSON-LD is a data block, never executed: the three characters that could close the element early are escaped, not entity-encoded. */
const ldjson = (obj) =>
  `<script type="application/ld+json">${JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029")}</script>`;

/** Google only trusts <lastmod> if it matches the real change date, so it comes from git, never from build time. */
function lastmod(...relPaths) {
  try {
    const out = execFileSync("git", ["log", "-1", "--format=%ad", "--date=short", "--", ...relPaths], { cwd: repoRoot, stdio: ["ignore", "pipe", "ignore"] });
    const date = out.toString().trim();
    if (date) return date;
  } catch {
    /* not a git checkout, or the file is new: fall through */
  }
  return new Date().toISOString().slice(0, 10);
}

/* ---------- Markdown (the subset docs/legal uses: headings, paragraphs, lists, hr, bold, code, bare URLs) ---------- */

function inline(text) {
  let out = esc(text);
  out = out.replace(/`\{\{([^}`]+)\}\}`/g, (_, k) => placeholder(k)).replace(/\{\{([^}]+)\}\}/g, (_, k) => placeholder(k));
  out = out.replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`);
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,;])/g, (_, pre, url) => `${pre}<a href="${url}" rel="noopener">${url}</a>`);
  return out;
}

function placeholder(key) {
  const name = key.trim();
  if (filled[name]) return `<a href="${filled[name]}">${esc(siteOrigin + filled[name])}</a>`;
  return `<mark class="ph" title="Filled at launch">{{${esc(name)}}}</mark>`;
}

export function markdownToHtml(md) {
  const lines = md.replace(/\r/g, "").split("\n");
  const html = [];
  let para = [];
  let list = null;
  const flush = () => {
    if (para.length) { html.push(`<p>${inline(para.join(" "))}</p>`); para = []; }
    if (list) { html.push(`<ul>${list.map((i) => `<li>${inline(i)}</li>`).join("")}</ul>`); list = null; }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^### Notes for the maintainer/.test(line)) break; // internal notes never ship
    if (/^Spec basis:/.test(line)) continue;
    const h = /^(#{1,3}) (.+)$/.exec(line);
    if (h) { flush(); const lvl = h[1].length; const t = h[2]; html.push(`<h${lvl} id="${slug(t)}">${inline(t)}</h${lvl}>`); continue; }
    if (/^---+$/.test(line)) { flush(); html.push("<hr>"); continue; }
    const li = /^[-*] (.+)$/.exec(line);
    if (li) { if (para.length) flush(); (list ??= []).push(li[1]); continue; }
    if (line === "") { flush(); continue; }
    if (list) { list[list.length - 1] += " " + line.trim(); continue; }
    para.push(line.trim());
  }
  flush();
  return html.join("\n");
}

/**
 * The first `**Status: …**` paragraph of a legal draft becomes a notice above the text instead of body copy.
 * The text itself is only ever published in English: a policy is the document a reader can be held to, and a
 * translated one would be a second, unreviewed contract. Outside English the page says so above the text.
 */
function legalPage(file) {
  const md = readFileSync(path.join(repoRoot, "docs/legal", file), "utf8");
  const status = /^\*\*Status: ([^*]+)\*\*$/m.exec(md);
  const edited = /Last edited ([^.\n]+)\./.exec(md);
  const body = markdownToHtml(md.replace(status?.[0] ?? "", ""));
  const notice = status
    ? `<aside class="notice" role="note"><span class="label">Status</span>${inline(status[1])}${edited ? ` Last edited ${esc(edited[1])}.` : ""}</aside>`
    : "";
  return (l) => `${l === EN ? "" : `<aside class="notice" role="note"><span class="label">${esc(t(l, "ui.legal.english-label"))}</span>${esc(t(l, "ui.legal.english-only"))}</aside>\n`}<article class="prose legal"${l === EN ? "" : ' lang="en" dir="ltr"'}>${notice}${body.replace(/^<h1[^>]*>.*?<\/h1>\n?/, "")}</article>`;
}

/* ---------- Licenses from NOTICE.json ---------- */

/** Four license addresses in NOTICE.json answer 404 (checked 25.12.2026). The file is the app's own list; these are the pages that moved. */
const MOVED_LICENSES = {
  "https://github.com/ngxson/wllama/blob/master/LICENSE": "https://github.com/ngxson/wllama/blob/master/LICENCE",
  "https://necolas.github.io/react-native-web/": "https://github.com/necolas/react-native-web",
  "https://github.com/formatjs/formatjs/blob/main/LICENSE.md": "https://github.com/formatjs/formatjs/blob/main/packages/intl-messageformat/LICENSE.md",
  "https://github.com/tauri-apps/tauri/blob/dev/LICENSE_MIT": "https://github.com/tauri-apps/tauri/blob/dev/LICENSE-MIT",
};
const licenseUrl = (url) => esc(MOVED_LICENSES[url] ?? url);

function licensesPage(l) {
  const notice = JSON.parse(readFileSync(path.join(repoRoot, "docs/legal/NOTICE.json"), "utf8"));
  const groups = [
    ["model", "ui.licenses.models", "ui.licenses.models-intro"],
    ["engine", "ui.licenses.engines", null],
    ["library", "ui.licenses.libraries", null],
    ["font", "ui.licenses.fonts", null],
  ];
  const row = (c) => `<tr>
  <td><a href="${licenseUrl(c.homepage ?? c.licenseUrl)}" rel="noopener">${esc(c.name)}</a>${c.version ? `<div class="mono small">${esc(c.version)}</div>` : ""}${c.tier ? `<div class="mono small">${esc(c.tier)}</div>` : ""}</td>
  <td><a href="${licenseUrl(c.licenseUrl)}" rel="noopener">${esc(c.license)}</a></td>
  <td>${esc(c.attribution ?? "")}${c.restrictions?.length ? `<div class="small">${esc(t(l, "ui.licenses.restrictions"))} ${esc(c.restrictions.join("; "))}</div>` : ""}</td>
  <td class="mono small">${esc(c.scope)}</td>
</tr>`;
  const sections = groups.map(([g, title, intro]) => {
    const items = notice.components.filter((c) => c.group === g);
    if (!items.length) return "";
    return `<h2 id="${g}">${esc(t(l, title))}</h2>${intro ? `<p>${esc(t(l, intro))}</p>` : ""}
<div class="table-wrap"><table>
<thead><tr><th>${esc(t(l, "ui.licenses.component"))}</th><th>${esc(t(l, "ui.licenses.license"))}</th><th>${esc(t(l, "ui.licenses.attribution"))}</th><th>${esc(t(l, "ui.licenses.scope"))}</th></tr></thead>
<tbody>${items.map(row).join("")}</tbody></table></div>`;
  }).join("\n");
  const excluded = notice.excludedByRule.map((e) => `<li><strong>${esc(e.family)}</strong> (${esc(e.license)}): ${esc(e.reason)}.</li>`).join("");
  return `<article class="prose">
<p>${t(l, "ui.licenses.lede")
  .replace("{{APP_NAME}}", esc(notice.app.name))
  .replace("{{CORE_SCOPE}}", esc(notice.app.coreScope))
  .replace("{{CORE_LICENSE}}", esc(notice.app.coreLicense))
  .replace("{{GENERATED}}", esc(notice.generated))}</p>
<p class="small"><span class="label">${esc(t(l, "ui.licenses.scope"))}</span> ${esc(t(l, "ui.licenses.scope-key"))}</p>
${sections}
<h2 id="excluded">${esc(t(l, "ui.licenses.excluded"))}</h2>
<p>${esc(t(l, "ui.licenses.excluded-intro"))}</p>
<ul>${excluded}</ul>
</article>`;
}

/* ---------- Pictures ---------- */

export const SHOT_SIZE = [540, 1170];

/** A screen of the app, day and night. A language gets its own pair by putting it in public/media/<locale>/. */
function shot(l, name) {
  const at = (mode) => {
    const own = `/media/${l.code}/shot-${name}-${mode}.webp`;
    return asset(existsSync(path.join(pub, own)) ? own : `/media/shot-${name}-${mode}.webp`);
  };
  return `<picture class="shot shot-${name}"><source srcset="${at("day")}" media="(prefers-color-scheme: light)"><img src="${at("night")}" width="${SHOT_SIZE[0]}" height="${SHOT_SIZE[1]}" loading="lazy" decoding="async" alt="${esc(t(l, `shot.${name}.alt`))}"></picture>`;
}

/* ---------- The playable examples ---------- */

/** One pair per id: src/example/<id>.<locale>.json and public/media/example-<id>-<locale>.m4a. The home page shows them all behind one switch. */
export const EXAMPLES = ["lawyer", "doctor"];
/** The headings an example's notes may use, in the order they are shown. */
const KINDS = ["matter", "facts", "advice", "instructions", "actions", "subjective", "objective", "assessment", "plan", "task", "decision", "date", "point"];
const EXAMPLE_BARS = 96;
const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
const playIcon = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="i-play" d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8a.8.8 0 0 0-1.2.7z"/><path class="i-pause" d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z"/></svg>`;
const jumpIcon = `<svg viewBox="0 0 10 10" aria-hidden="true" focusable="false"><path d="M2 1.2v7.6L8.6 5z"/></svg>`;

/** A language with no pair of its own gets the English one, whole: translated notes over English sound would not match what is heard. */
function example(l, id) {
  const own = existsSync(path.join(src, `example/${id}.${l.code}.json`)) && existsSync(path.join(pub, `media/example-${id}-${l.code}.m4a`));
  const code = own ? l.code : EN.code;
  const file = path.join(src, `example/${id}.${code}.json`);
  const sound = `/media/example-${id}-${code}.m4a`;
  return { code, sound, data: JSON.parse(readFileSync(file, "utf8")), real: !isPlaceholder(file) && !isPlaceholder(path.join(pub, sound)) };
}

function strip(l, data, lit) {
  const peaks = data.peaks?.length ? data.peaks : [0.5];
  const bars = Array.from({ length: EXAMPLE_BARS }, (_, i) => {
    const part = peaks.slice(Math.floor((i * peaks.length) / EXAMPLE_BARS), Math.max(Math.ceil(((i + 1) * peaks.length) / EXAMPLE_BARS), 1));
    const level = part.reduce((a, b) => a + b, 0) / (part.length || 1);
    const height = Math.max(4, Math.round(level * 92));
    const ms = ((i + 0.5) / EXAMPLE_BARS) * data.durationMs;
    const src = lit.some((n) => n.startMs <= ms && ms <= n.endMs);
    return `<rect${src ? ' class="src"' : ""} x="${((i / EXAMPLE_BARS) * 100).toFixed(2)}%" y="${(50 - height / 2).toFixed(0)}%" width="${(62 / EXAMPLE_BARS).toFixed(2)}%" height="${height}%"/>`;
  }).join("");
  /* A label that would run into the one before it, or over the edge, is left out; at 11 px a Latin letter is about 0.9% of the strip and a Han, kana or Hangul one twice that. */
  let free = 0;
  const marks = data.items
    .filter((n) => n.kind !== "point")
    .map((n) => ({ kind: n.kind, at: (data.lines.find((x) => x.no === n.lines[0]).startMs / data.durationMs) * 100 }))
    .sort((a, b) => a.at - b.at)
    .filter((n, i, all) => n.kind !== all[i - 1]?.kind)
    .map(({ kind, at }) => {
      const text = t(l, strings[EN.code][`example.mark.${kind}`] ? `example.mark.${kind}` : `example.kind.${kind}`);
      const end = at + [...text].reduce((w, c) => w + (c.codePointAt(0) > 0x2e80 ? 1.8 : 0.9), 0);
      if (at < free || end > 100) return "";
      free = end + 1;
      return `<text x="${at.toFixed(2)}%" y="11">${esc(text)}</text>`;
    }).join("");
  return `<div class="strip-box" dir="ltr" aria-hidden="true"><svg class="marks">${marks}</svg><div class="strip"><svg class="bars">${bars}</svg><span class="head"></span></div></div>`;
}

function exampleHtml(l, id) {
  const { code, sound, data, real } = example(l, id);
  const line = (no) => data.lines.find((x) => x.no === no);
  const linesOf = (items) => new Set(items.flatMap((n) => n.lines).map(line));
  const sourced = linesOf(data.items);
  /* The colour points at something: the lines behind the notes, or, when every line is in the notes, the ones to check. */
  const lit = [...(sourced.size === data.lines.length ? linesOf(data.items.filter((n) => n.check)) : sourced)];
  const lang = code === l.code ? "" : ` lang="${code}"`;
  const title = real && code === l.code ? t(l, "example.title-real").replace("{{EXAMPLE_TITLE}}", data.title) : data.title;
  const jump = (ms) => `<span class="jump">${jumpIcon}${clock(ms)}</span>`;
  const notes = KINDS.map((kind) => {
    const items = data.items.filter((n) => n.kind === kind);
    if (!items.length) return "";
    return `<h3>${esc(t(l, `example.kind.${kind}`))}</h3><ul>${items.map((n) => {
      const from = line(n.lines[0]);
      return `<li><a href="#${id}-${from.no}" data-at="${from.startMs / 1000}">${jump(from.startMs)}<span><span${lang}>${esc(n.text)}</span>${n.check ? ` <span class="verify">${esc(t(l, "example.check"))}</span>` : ""}</span></a></li>`;
    }).join("")}</ul>`;
  }).join("");
  const said = data.lines.map((x) => `<li><a class="said${lit.includes(x) ? " src" : ""}" id="${id}-${x.no}" href="#${id}-${x.no}" data-at="${x.startMs / 1000}"><span class="when">${clock(x.startMs)}</span><span class="words"${lang}>${esc(x.text)}</span></a></li>`).join("");
  return `<section class="example" id="${id}" data-demo data-src="${asset(sound)}" data-seconds="${data.durationMs / 1000}" data-failed="${esc(t(l, "example.failed"))}" aria-labelledby="${id}-title">
<div class="example-head">
<h2 id="${id}-title"${lang}>${esc(title)}</h2>
<p>${code === l.code ? "" : `${esc(t(l, "example.in-english"))} `}<span class="tap">${esc(t(l, "example.tap"))}</span></p>
</div>
<div class="player">
<button class="play" type="button" aria-label="${esc(t(l, "example.play"))}" data-play="${esc(t(l, "example.play"))}" data-pause="${esc(t(l, "example.pause"))}">${playIcon}</button>
${strip(l, data, lit)}
<p class="clock"><span class="at">0:00</span> / ${clock(data.durationMs)}</p>
<p class="now">${esc(t(l, "example.start"))}</p>
<audio preload="none"></audio>
</div>
<div class="example-body">
<div class="notes">
${data.summary ? `<h3>${esc(t(l, "example.short"))}</h3>\n<p${lang}>${esc(data.summary)}</p>\n` : ""}${notes}
<p class="review">${esc(t(l, `example.review.${id}`))}</p>
</div>
<div class="talk">
<h3>${esc(t(l, "example.said"))}</h3>
<ol>${said}</ol>
</div>
</div>
<p class="small">${esc(t(l, "example.made"))}</p>
</section>`;
}

/** The switch is two radio buttons and one CSS rule, so it works without the script; a browser too old for the rule shows both examples. */
function examplesHtml(l, ids) {
  const pick = ids.length < 2 ? "" : `<fieldset class="pick"><legend class="sr-only">${esc(t(l, "example.pick"))}</legend>${ids.map((id, i) =>
    `<label><input type="radio" name="example" value="${id}"${i ? "" : " checked"}><span>${esc(t(l, `example.${id}`))}</span></label>`).join("")}</fieldset>\n`;
  return `<div class="examples" id="example">\n${pick}${ids.map((id) => exampleHtml(l, id)).join("\n")}\n</div>`;
}

const computerHtml = (l) => (DESKTOP_LIVE
  ? `<section class="where"><div class="wrap">\n<h2>${esc(t(l, "computer.h"))}</h2>\n<div><p>${esc(t(l, "computer.p"))}</p></div>\n</div></section>`
  : "");

/* ---------- Layout ---------- */

const sealSvg = `<svg class="seal" viewBox="0 0 1024 1024" aria-hidden="true" focusable="false"><circle cx="512" cy="512" r="294" fill="none" stroke="var(--sealed)" stroke-width="92"/><path d="M 723.5 307.8 A 294 294 0 0 1 794.6 431" fill="none" stroke="var(--accent-fill)" stroke-width="92" stroke-linecap="round"/><path d="M 723.5 307.8 A 294 294 0 0 1 794.6 431" fill="none" stroke="#FFD9A3" stroke-width="30" stroke-linecap="round"/></svg>`;

const nav = [
  ["/#example", "ui.nav.example"],
  ["/offline-transcription", "ui.nav.offline"],
  ["/support", "ui.nav.support"],
];

/* Every legal page the app links out to, so the footer and the app's Legal screen cannot drift apart. */
export const legalRoutes = ["/privacy", "/terms", "/licenses", "/accessibility"];

const legalLabel = (l, route) => t(l, `ui.legal.${route.slice(1)}`);

/** Every `{{TOKEN}}` the generator fills. Anything else left in a page is an unfilled placeholder and a bug. */
export const TOKENS = ["PRICE", "SIZE_APP", "SIZE_WRITER", "SIZE_EARS_EU", "SIZE_EARS_ASIA", "WRITER_PHONES", "DATE", "BADGES", "IPHONE_LINE", "EXAMPLE", "QR", "LANGUAGE_ROWS", "COMPUTER"];

/** Two locales read a dollar price with a comma; the amount and the currency stay the ones the store charges in the US. */
/** The same file size as each language writes it: a decimal comma where the language has one, octets in French, never split over two lines. */
const size = (l, text) => {
  const number = new Intl.NumberFormat(l.code).format(1.5).includes(",") ? text.replace(/(\d)\.(\d)/, "$1,$2") : text;
  return (l.code === "fr" ? number.replace(/([MG])B$/, "$1o") : number).replace(" ", "\u00a0");
};
const price = (l) => new Intl.NumberFormat(l.code, { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" }).format(Number(FACTS.PRICE_USD));

function badges(l, place) {
  return Object.entries(stores).filter(([, s]) => s.live).map(([id]) =>
    `<a class="store-badge" href="${esc(id === "android" ? playUrl(place) : stores[id].href)}" rel="noopener"><img src="/badges/${id === "ios" ? "app-store" : "google-play"}-${l.code}.svg" width="${badgeWidth(id, l.code)}" height="48" alt="${esc(t(l, `ui.store.badge-${id}`))}"></a>`).join("");
}

/** Languages that share one honest answer share a row; the page's own language comes first. */
const LANGUAGE_GROUPS = [["en", "es"], ["pt-BR"], ["de", "fr"], ["ko"], ["ja"], ["zh-Hant"]];
function languageRows(l) {
  const groups = [...LANGUAGE_GROUPS].sort((a, b) => Number(b.includes(l.code)) - Number(a.includes(l.code)));
  return groups.map((g) => {
    const id = g.join("-");
    return `<tr><th scope="row">${esc(t(l, `lang.${id}.name`))}</th><td>${esc(t(l, `lang.${id}.now`))}</td><td>${esc(quote(l, t(l, `lang.${id}.file`)))}</td></tr>`;
  }).join("");
}

/** The numbers a string may quote. */
function quote(l, s) {
  const facts = {
    PRICE: price(l),
    SIZE_APP: t(l, "fact.size-app").replace("{{APP_SIZE}}", size(l, FACTS.APP_SIZE)),
    SIZE_WRITER: size(l, FACTS.SIZE_WRITER),
    SIZE_EARS_EU: size(l, FACTS.SIZE_EARS_EU),
    SIZE_EARS_ASIA: size(l, FACTS.SIZE_EARS_ASIA),
    WRITER_PHONES: t(l, "fact.writer-phones").replace("{{WRITER_MEMORY}}", size(l, FACTS.WRITER_MEMORY)),
  };
  return s.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => facts[k] ?? m);
}

/** Resolves a fragment: strings first (their values may quote a number), then the generator's own tokens. */
function fill(l, page, html) {
  const place = page.path === "/" ? "home" : page.path.slice(1);
  const blocks = {
    DATE: lastmod(...page.source),
    BADGES: badges(l, place),
    IPHONE_LINE: stores.ios.live ? "" : esc(t(l, "ui.store.iphone-not-yet")),
    EXAMPLE: page.examples ? examplesHtml(l, page.examples) : "",
    QR: page.examples ? qrSvg(playUrl("qr"), esc(t(l, "get.qr-label"))) : "",
    COMPUTER: computerHtml(l),
    LANGUAGE_ROWS: languageRows(l),
  };
  return quote(l, html
    .replace(/\{\{shot:([a-z-]+)\}\}/g, (_, name) => shot(l, name))
    .replace(/\{\{t:([A-Za-z0-9.-]+)\}\}/g, (_, k) => t(l, k)))
    .replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => blocks[k] ?? m);
}

/** Files that exist once, at the root, in every language; every other absolute path is a page that exists per locale. */
const ROOT_FILES = /^\/(site\.css|demo\.js|mark\.js|favicon\.svg|apple-touch-icon\.png|icon-512\.png|robots\.txt|sitemap|og\/|fonts\/|badges\/|media\/)/;

/**
 * A link written inside a fragment or a translated string names the English path ("/support"). On a localized page it
 * has to stay inside that language, or a reader who followed one sentence lands on the English site (F314).
 */
export function localizeLinks(l, html) {
  if (l === EN) return html;
  return html.replace(/\b(href|action)="(\/[^"]*)"/g, (m, attr, p) =>
    ROOT_FILES.test(p) || p === root(l) || p.startsWith(`${root(l)}/`) ? m : `${attr}="${root(l)}${p}"`);
}

/** Plain links: the same page in every language, marked so a crawler reads it as the alternate set. */
function langSwitch(l, p, place) {
  const links = LOCALES.map((other) => `<a href="${href(other, p)}" hreflang="${other.code}" lang="${other.code}"${other === l ? ' aria-current="true"' : ""}>${esc(other.name)}</a>`).join("");
  if (place === "footer") return `<nav class="lang-list" aria-label="${esc(t(l, "ui.lang.label"))}">${links}</nav>`;
  return `<details class="lang"><summary aria-label="${esc(t(l, "ui.lang.label"))}"><span>${esc(l.code.toUpperCase())}</span></summary><div class="lang-menu">${links}</div></details>`;
}

/** These titles are the document's own name in every language; the brand is added here. Every other title is written whole. */
const BRAND_AFTER = new Set(["/privacy", "/terms", "/accessibility", "/404"]);

function layout(l, { title, description, path: p, body, h1, kind = "narrow", script, draft, jsonld = [] }) {
  const pageTitle = BRAND_AFTER.has(p) ? `${title} · Inborn` : title;
  const url = abs(l, p);
  const alt = t(l, "ui.og-alt");
  const graph = [orgGraph(l), ...jsonld].flat();
  const alternates = LOCALES.map((other) => `<link rel="alternate" hreflang="${other.code}" href="${abs(other, p)}">`).join("\n") +
    `\n<link rel="alternate" hreflang="x-default" href="${abs(EN, p)}">`;
  return `<!doctype html>
<html lang="${l.code}" dir="${htmlDir(l.code)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(pageTitle)}</title>
<meta name="description" content="${esc(description)}">
${draft ? '<meta name="robots" content="noindex">\n' : ""}<meta name="color-scheme" content="dark light">
<meta name="theme-color" content="#0A0D11" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#F3F5F7" media="(prefers-color-scheme: light)">
<link rel="canonical" href="${url}">
${alternates}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/fonts/IBMPlexSans-SemiBold.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${asset("/site.css")}">
${script ? `<script src="${asset(script)}"${script === "/mark.js" ? ' type="module"' : " defer"}></script>\n` : ""}<meta property="og:site_name" content="Inborn">
<meta property="og:locale" content="${l.og}">
${LOCALES.filter((o) => o !== l).map((o) => `<meta property="og:locale:alternate" content="${o.og}">`).join("\n")}
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(pageTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${siteOrigin}${asset("/og/default.png")}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(pageTitle)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${siteOrigin}${asset("/og/default.png")}">
<meta name="twitter:image:alt" content="${esc(alt)}">
${ldjson({ "@context": "https://schema.org", "@graph": graph })}
</head>
<body>
<a class="skip" href="#main">${esc(t(l, "ui.skip"))}</a>
<header class="top"><div class="wrap">
  <a class="brand" href="${href(l, "/")}" aria-label="${esc(t(l, "ui.brand-home"))}">${sealSvg}<span>Inborn</span></a>
  <nav aria-label="${esc(t(l, "ui.nav.main"))}">${nav.map(([link, label]) => `<a href="${href(l, link)}"${p === link ? ' aria-current="page"' : ""}>${esc(t(l, label))}</a>`).join("")}</nav>
  ${langSwitch(l, p, "header")}
  <a class="btn primary" href="${href(l, "/#get")}">${esc(t(l, "ui.get-inborn"))}</a>
</div></header>
<main id="main" class="${kind}">
${draft ? '<div class="wrap"><aside class="notice draft" role="note" lang="en"><strong>Draft for review.</strong> This page is not published.</aside></div>\n' : ""}${h1 ? `<h1>${h1}</h1>` : ""}
${body}
</main>
<footer class="bottom"><div class="wrap">
  <div class="footer-grid">
    <div>
      <a class="brand" href="${href(l, "/")}" aria-label="${esc(t(l, "ui.brand-home"))}">${sealSvg}<span>Inborn</span></a>
      <p>${esc(t(l, "ui.footer.tagline"))}</p>
    </div>
    <nav aria-label="${esc(t(l, "ui.nav.footer"))}">
      ${nav.map(([link, label]) => `<a href="${href(l, link)}">${esc(t(l, label))}</a>`).join("")}
      <a href="mailto:support@inbornapp.com">support@inbornapp.com</a>
    </nav>
    <nav aria-label="${esc(t(l, "ui.nav.legal"))}">
      ${legalRoutes.map((r) => `<a href="${href(l, r)}">${esc(legalLabel(l, r))}</a>`).join("")}
    </nav>
  </div>
  ${langSwitch(l, p, "footer")}
  <div class="fine">
    <p>${esc(t(l, "ui.footer.ai-notice"))} <a href="${href(l, "/ai-mark")}">${esc(t(l, "ui.footer.mark"))}</a></p>
    <p>${esc(t(l, "ui.footer.site"))}</p>
    <p>${t(l, "ui.footer.source")} ${stores.ios.live ? `${esc(t(l, "ui.footer.apple"))} ` : ""}${esc(t(l, "ui.footer.google"))}</p>
  </div>
</div></footer>
</body>
</html>
`;
}

/* ---------- Structured data ---------- */

/* The publisher and the brand are one entity in every language, so they keep one id at the root. A page is not:
   each locale's WebSite and app description are their own nodes, in their own language. */
const ID = {
  org: `${siteOrigin}/#organization`,
  brand: `${siteOrigin}/#brand`,
  logo: `${siteOrigin}/#logo`,
  site: (l) => `${abs(l, "/")}#website`,
  app: (l) => `${abs(l, "/")}#app`,
};

const baseGraph = (l) => ({
  "@type": "WebSite",
  "@id": ID.site(l),
  url: abs(l, "/"),
  name: "Inborn",
  description: t(l, "what.sentence"),
  inLanguage: l.code,
  publisher: { "@id": ID.org },
});

const orgGraph = () => [
  {
    "@type": "Organization",
    "@id": ID.org,
    name: "Cohen Apps",
    url: `${siteOrigin}/`,
    email: "support@inbornapp.com",
    logo: { "@type": "ImageObject", "@id": ID.logo, url: `${siteOrigin}/icon-512.png`, width: 512, height: 512, caption: "Inborn" },
    brand: { "@id": ID.brand },
  },
  {
    "@type": "Brand",
    "@id": ID.brand,
    name: "Inborn",
    url: `${siteOrigin}/`,
    logo: { "@id": ID.logo },
    slogan: "Dictate your notes. Keep them private.",
    description: t(EN, "what.sentence"),
  },
];

const webPage = (l, page, extra = {}) => ({
  "@type": "WebPage",
  "@id": `${abs(l, page.path)}#page`,
  url: abs(l, page.path),
  name: metaOf(page.id, "h1", l) ?? metaOf(page.id, "title", l),
  description: quote(l, t(l, `${page.id}.meta.description`)),
  inLanguage: l.code,
  isPartOf: { "@id": ID.site(l) },
  about: { "@id": ID.app(l) },
  dateModified: lastmod(...page.source),
  ...extra,
});

const breadcrumb = (l, p, trail) => ({
  "@type": "BreadcrumbList",
  "@id": `${abs(l, p)}#breadcrumb`,
  itemListElement: trail.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, ...(item ? { item: abs(l, item) } : {}) })),
});

/** No rating: there is none to show. Without one Google draws no app result, so this only says what Inborn is. */
const homeGraph = (l) => [
  {
    "@type": "MobileApplication",
    "@id": ID.app(l),
    name: "Inborn",
    description: t(l, "what.sentence"),
    url: abs(l, "/"),
    applicationCategory: "BusinessApplication",
    operatingSystem: "Android 8.0 or later",
    installUrl: stores.android.href,
    screenshot: `${siteOrigin}${asset("/media/shot-transcript-night.webp")}`,
    inLanguage: l.code,
    publisher: { "@id": ID.org },
    brand: { "@id": ID.brand },
    offers: [["free", "price.free.h", "0"], ["premium", "price.premium.h", FACTS.PRICE_USD]].map(([id, name, amount]) => ({
      "@type": "Offer", "@id": `${abs(l, "/")}#offer-${id}`, name: t(l, name), price: amount, priceCurrency: "USD", availability: "https://schema.org/InStock",
    })),
  },
];

const offlineGraph = (l, page) => [
  webPage(l, page, { breadcrumb: { "@id": `${abs(l, page.path)}#breadcrumb` } }),
  breadcrumb(l, page.path, [["Inborn", "/"], [t(l, "ui.nav.offline"), null]]),
];

const professionGraph = (l, page) => [
  webPage(l, page, { breadcrumb: { "@id": `${abs(l, page.path)}#breadcrumb` } }),
  breadcrumb(l, page.path, [["Inborn", "/"], [t(l, `${page.id}.name`), null]]),
];

/* ---------- Pages ---------- */

const metaOf = (id, field, l) => {
  const key = `${id}.meta.${field}`;
  return strings[EN.code][key] === undefined ? undefined : quote(l, t(l, key));
};

/* ---------- Addresses the earlier site had ---------- */

/** What each removed page became. Search engines and old links hold these in all eight languages. */
export const MOVED_PAGES = {
  "/download": "/#get",
  "/proof": "/offline-transcription",
  "/compare": "/offline-transcription",
  "/blog/why-on-device": "/offline-transcription",
  "/blog/how-the-proof-works": "/offline-transcription",
  "/blog/choosing-a-model": "/offline-transcription",
  "/blog": "/",
};

/** 301 is written out because the host answers 302 without it. */
const redirects = () => LOCALES.flatMap((l) => Object.entries(MOVED_PAGES).map(([from, to]) => `${href(l, from)} ${href(l, to)} 301`)).join("\n") + "\n";

/* ---------- Answer-engine files ---------- */

/**
 * One llms.txt per language, each listing that language's own URLs, plus a Languages section so an engine that
 * fetched the root file (the only path the convention fixes) can find the rest.
 */
function llmsTxt(l, pages) {
  const link = (p) => {
    const page = pages.find((x) => x.path === p);
    return `- [${page.title}](${abs(l, p)}): ${page.description}`;
  };
  const languages = LOCALES.map((other) => `- ${other.name} (${other.code}): ${abs(other, "/")}`).join("\n");
  return `# Inborn

> ${t(l, "what.sentence")}

${["llms.offline", "llms.price", "llms.not"].map((k) => `- ${quote(l, t(l, k))}`).join("\n")}

## ${t(l, "llms.product")}

${["/", ...(PROFESSIONS.live ? Object.keys(PROFESSIONS.pages).map((id) => `/${id}`) : []), "/offline-transcription", "/support", "/ai-mark"].map(link).join("\n")}

## ${t(l, "llms.legal")}

${legalRoutes.map(link).join("\n")}

## ${t(l, "llms.languages")}

${languages}
`;
}

/** We want answer engines to read and cite us; the block list is data resellers and training-only scrapers. */
function robotsTxt() {
  const allow = ["Googlebot", "Google-Extended", "Bingbot", "OAI-SearchBot", "ChatGPT-User", "GPTBot", "ClaudeBot", "Claude-SearchBot", "Claude-User", "anthropic-ai", "PerplexityBot", "Perplexity-User", "Applebot", "Applebot-Extended", "DuckAssistBot", "MistralAI-User", "MistralAI-Index", "meta-externalagent", "meta-externalfetcher", "Amazonbot", "YouBot", "CCBot", "cohere-ai", "facebookexternalhit"];
  const deny = ["Bytespider", "TikTokSpider", "omgili", "omgilibot", "Webzio-Extended", "Timpibot", "VelenPublicWebCrawler", "Diffbot", "ImagesiftBot", "ISSCyberRiskCrawler", "SemrushBot-OCOB"];
  return `# ${siteOrigin}/robots.txt
# Inborn is an Android app that writes up dictated notes, recordings and scanned pages on the phone. We want search and answer engines to read and cite this site.
# The same site is published in ${LOCALES.length} languages: English at the root, the others under /<locale>/.

${allow.map((ua) => `User-agent: ${ua}\nAllow: /`).join("\n\n")}

# Data resellers and training-only scrapers with no answer surface we can reach.
# robots.txt is a request, not a control; enforcement would be at the CDN.

${deny.map((ua) => `User-agent: ${ua}\nDisallow: /`).join("\n\n")}

User-agent: *
Allow: /

Content-Signal: search=yes, ai-input=yes, ai-train=yes

Sitemap: ${siteOrigin}/sitemap.xml
`;
}

/* ---------- Build ---------- */

const LEGAL_PAGES = [
  ["privacy", "privacy-policy.md", legalPage("privacy-policy.md")],
  ["terms", "terms.md", legalPage("terms.md")],
  ["accessibility", "accessibility-policy.md", legalPage("accessibility-policy.md")],
  ["licenses", "NOTICE.json", licensesPage],
];
const PAGE_GRAPH = { home: homeGraph, "offline-transcription": offlineGraph, support: (l, page) => [webPage(l, page)], "ai-mark": (l, page) => [webPage(l, page)], lawyers: professionGraph, doctors: professionGraph };
const PAGE_KIND = { home: "home", "offline-transcription": "read", support: "read", "ai-mark": "read" };

/** The locale-independent page set: path, id, template or body function. */
function pageSet(drafts) {
  const pages = readdirSync(path.join(src, "pages")).map((file) => {
    const name = file.replace(/\.html$/, "");
    const id = name === "index" ? "home" : name;
    return {
      id,
      path: name === "index" ? "/" : `/${name}`,
      kind: PAGE_KIND[id],
      examples: id === "home" ? EXAMPLES : undefined,
      tpl: readFileSync(path.join(src, "pages", file), "utf8"),
      file: `apps/site/src/pages/${file}`,
    };
  });
  const profession = readFileSync(path.join(src, "profession.html"), "utf8");
  if (PROFESSIONS.live || drafts) for (const [id, sample] of Object.entries(PROFESSIONS.pages)) {
    pages.push({ id, path: `/${id}`, kind: "home", examples: [sample], draft: !PROFESSIONS.live, tpl: profession.replaceAll("{{t:~.", `{{t:${id}.`), file: "apps/site/src/profession.html" });
  }
  for (const [id, file, body] of LEGAL_PAGES) pages.push({ id, path: `/${id}`, file: `docs/legal/${file}`, body });
  return pages;
}

/** The page as one locale sees it: every string resolved, ready for the layout and llms.txt. */
function render(l, entry) {
  /* A page of ours changes when its structure or its words do; a legal text only with its own document. */
  const page = { ...entry, source: entry.body ? [entry.file] : [entry.file, `apps/site/src/i18n/${l.code}.json`] };
  return {
    ...page,
    html: localizeLinks(l, page.body ? page.body(l) : fill(l, page, page.tpl)),
    title: metaOf(page.id, "title", l),
    h1: metaOf(page.id, "h1", l),
    description: metaOf(page.id, "description", l),
    script: page.examples ? "/demo.js" : page.id === "ai-mark" ? "/mark.js" : undefined,
    jsonld: [baseGraph(l), ...(PAGE_GRAPH[page.id]?.(l, page) ?? [])],
  };
}

/** `out` exists so two test files can build at once without wiping each other's dist (they run in parallel workers). */
export function build({ out = dist, drafts = process.env.DRAFTS === "1" } = {}) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(pub, out, { recursive: true });
  cpSync(BADGES_DIR, path.join(out, "badges"), { recursive: true });
  writeFileSync(path.join(out, "site.css"), readFileSync(path.join(src, "site.css")));
  writeFileSync(path.join(out, "_redirects"), redirects());

  const set = pageSet(drafts);
  const built = [];
  for (const l of LOCALES) {
    const pages = set.map((page) => render(l, page));
    for (const page of pages) {
      const rel = page.path === "/" ? "index.html" : `${page.path.slice(1)}.html`;
      const file = path.join(root(l).slice(1), rel);
      mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
      writeFileSync(path.join(out, file), layout(l, { ...page, body: page.html }));
      built.push(href(l, page.path));
    }
    const urls = pages.filter((p) => p.path !== "/404" && !p.draft).map((p) => `  <url><loc>${abs(l, p.path)}</loc><lastmod>${lastmod(...p.source)}</lastmod></url>`).join("\n");
    writeFileSync(path.join(out, `sitemap-${l.code}.xml`), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
    writeFileSync(path.join(out, root(l).slice(1), "llms.txt"), llmsTxt(l, pages));
  }
  /* One index, so a search engine finds all eight language maps from the one path robots.txt names. */
  const maps = LOCALES.map((l) => `  <sitemap><loc>${siteOrigin}/sitemap-${l.code}.xml</loc><lastmod>${lastmod("apps/site")}</lastmod></sitemap>`).join("\n");
  writeFileSync(path.join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${maps}\n</sitemapindex>\n`);
  writeFileSync(path.join(out, "robots.txt"), robotsTxt());
  return built;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = build();
  console.log(`built ${out.length} pages in ${LOCALES.length} languages → ${path.relative(process.cwd(), dist)}`);
}
