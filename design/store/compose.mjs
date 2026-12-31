#!/usr/bin/env node
/**
 * The store pictures, from the real captures (design/store/raw/<platform>/<locale>/<screen>.png) and the copy in
 * docs/store/listing.<locale>.json (screenshots[], feature_graphic) → design/store/out/<store>/<locale>/<set>/NN-<id>.png + out/preview.html.
 *
 *   node design/store/compose.mjs [--locale=en,ja,...] [--set=play-phone,play-tablet-7,...] [--card=dictation] [--raw=<dir>] [--out=<dir>] [--listings=<dir>]
 *
 * The drawings are in deck/cards.js. deck/words.swift reads where each word stands on a capture, so the line ends beside it in every language (macOS only).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { findChromium, loadPlaywright } from "./chromium.mjs";
import { documentOf } from "./deck/document.mjs";
import { envelope } from "./deck/wav.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const DECK = join(HERE, "deck");
const FONTS = join(HERE, "fonts");
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=").slice(1).join("=") ?? d;
const RAW = resolve(arg("raw", join(HERE, "raw")));
const OUT = resolve(arg("out", join(HERE, "out")));
const LISTINGS = resolve(arg("listings", join(ROOT, "docs/store")));
const LOCALES = arg("locale", "en,ja,de,fr,es,pt-BR,ko,zh-Hant").split(",").filter(Boolean);

/* Every card is drawn 1080 wide, so type and lines are the same on a phone and a tablet; `w` is the width the store gets. */
const SETS = {
  "play-phone": { store: "play", dir: "phone", w: 1080, h: 1920, src: "android" },
  "play-tablet-7": { store: "play", dir: "tablet-7", w: 1200, h: 1920, src: "android-tablet" },
  "play-tablet-10": { store: "play", dir: "tablet-10", w: 1600, h: 2560, src: "android-tablet" },
  "play-feature": { store: "play", dir: ".", w: 1024, h: 500, dpr: 1, src: "android" },
  "apple-6.9": { store: "apple", dir: "6.9", w: 1320, h: 2868, src: "ios" },
  "apple-ipad-13": { store: "apple", dir: "ipad-13", w: 2064, h: 2752, src: "ipad" },
};
const ONLY = arg("set", "play-phone,play-tablet-7,play-tablet-10,play-feature").split(",").filter(Boolean);

/* One book face for every script; the CJK sisters are set smaller because their signs fill the whole square. */
const FACES = {
  ja: { file: "NotoSerifJP.ttf", size: 104, lead: 1.24, track: -0.02 },
  ko: { file: "NotoSerifKR.ttf", size: 122, lead: 1.24, track: -0.02 },
  "zh-Hant": { file: "NotoSerifTC.ttf", size: 134, lead: 1.24, track: -0.02 },
};
const LATIN = { file: "SourceSerif4-opsz-wght.ttf", size: 137, lead: 1.04, track: -0.024 };
const url = (f) => pathToFileURL(f).href;
const styles = ({ file }) => {
  if (!existsSync(join(FONTS, file))) throw new Error(`design/store/fonts/${file} is missing; docs/engineering-log.md, "Store pictures", says where it comes from`);
  return `${readFileSync(join(DECK, "deck.css"), "utf8")}@font-face{font-family:Head;font-weight:200 900;src:url("${url(join(FONTS, file))}")}`;
};
const json = (f) => JSON.parse(readFileSync(f, "utf8"));
const size = (f) => { const b = readFileSync(f); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };

/** The captures of one language with the words on them; a reading older than a capture is made again. */
function captures(src, locale) {
  const dir = join(RAW, src, locale);
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir).filter((f) => f.endsWith(".png")).sort();
  const list = join(dir, "words.jsonl");
  const photo = join(HERE, "walk/papers", `${locale}.jpg`);
  if (!existsSync(list) || files.some((f) => statSync(join(dir, f)).mtimeMs > statSync(list).mtimeMs)) {
    writeFileSync(list, execFileSync("swift", [join(DECK, "words.swift"), locale, ...files.map((f) => join(dir, f)), photo], { maxBuffer: 1 << 28 }));
  }
  const lines = Object.fromEntries(readFileSync(list, "utf8").trim().split("\n").map((l) => JSON.parse(l)).map((d) => [d.f.split("/").pop(), d.lines]));
  return { ...Object.fromEntries(files.map((f) => [f.slice(0, -4), { src: url(join(dir, f)), ...size(join(dir, f)), lines: lines[f] ?? [] }])), photo: { src: url(photo), w: 1500, h: 2000, lines: lines[`${locale}.jpg`] } };
}

/** The recording behind the pictures: the example the app itself plays, as strokes, as its sentences and as the document made from it. */
const heard = new Map();
function recording(locale, app) {
  if (!heard.has(locale)) {
    const f = join(ROOT, "apps/mobile/assets/examples", `example-${locale}-lawyer`);
    const example = json(`${f}.json`);
    const { title, lines } = example;
    heard.set(locale, { title, lines: lines.map((l) => l.text), times: lines.map((l) => [l.startMs / 1000, l.endMs / 1000]), document: documentOf(example, app), ...envelope(`${f}.m4a`) });
  }
  return heard.get(locale);
}

const pw = loadPlaywright();
if (!pw) throw new Error("playwright-core not found (set PLAYWRIGHT_CORE_DIR)");
const browser = await pw.chromium.launch({ executablePath: findChromium(pw.chromium) });
const code = ["kit.js", "cards.js"].map((f) => readFileSync(join(DECK, f), "utf8")).join("\n");
const places = json(join(DECK, "words.json"));
const shown = [];
const warnings = [];
mkdirSync(OUT, { recursive: true });

for (const name of ONLY) {
  const set = SETS[name];
  const dpr = set.dpr ?? set.w / 1080;
  const [W, H] = [Math.round(set.w / dpr), Math.round(set.h / dpr)];
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: dpr });
  page.on("pageerror", (e) => warnings.push(`${name}: ${e.message}`));
  const load = async (html) => { const f = join(OUT, `.card-${process.pid}.html`); writeFileSync(f, html); await page.goto(url(f)); rmSync(f); };
  for (const locale of LOCALES) {
    const listing = json(join(LISTINGS, `listing.${locale}.json`));
    const app = json(join(ROOT, "packages/i18n/locales", `${locale}.json`));
    const shots = captures(set.src, locale);
    if (!shots) { warnings.push(`${locale}/${name}: no captures in ${relative(ROOT, join(RAW, set.src, locale))}`); continue; }
    const words = { form: app["form.attendance"], update: app["form.client"], clean: app["form.clean"], law: app["form.group.law"], medicine: app["form.group.medicine"], nothing: app["home.sentNothing"], check: app["item.form.check"], asked: app["record.consent.title"], agreed: app["record.consent.go"], cancel: app["chats.cancel"], ...places[locale] };
    const voice = recording(locale, app);
    const face = FACES[locale] ?? LATIN;
    const css = styles(face);
    /* One headline size for the whole set: the largest at which the widest line of all the cards still fits. */
    await load(`<!doctype html><meta charset=utf8><style>${css}</style>${listing.screenshots.map((c) => `<span class=title style="font-size:100px;letter-spacing:${face.track}em">${c.headline.replace(/'/g, "’").replace("\n", "<br>")}</span>`).join("")}`);
    const widest = await page.evaluate(() => document.fonts.load("600 40px Head").then(() => Math.max(...[...document.querySelectorAll(".title")].map((t) => t.getBoundingClientRect().width))));
    const type = { ...face, size: Math.min(face.size, Math.floor((100 * 944) / widest)) };
    if (type.size < face.size * 0.86) warnings.push(`${locale}/${name}: the widest headline leaves only ${type.size} px, shorten it`);
    const dir = join(OUT, set.store, locale, set.dir);
    mkdirSync(dir, { recursive: true });
    const cards = name === "play-feature" ? [{ id: "feature", file: "feature-graphic", ...listing.feature_graphic }] : listing.screenshots.map((c, i) => ({ ...c, file: `${String(i + 1).padStart(2, "0")}-${c.id}` }));
    /* The upload scripts send every NN-*.png in the folder, so pictures of an older order must not linger. */
    if (name !== "play-feature" && !arg("card")) for (const f of readdirSync(dir)) if (/^\d\d-.+\.png$/.test(f)) rmSync(join(dir, f));
    for (const c of cards) {
      if (arg("card") && arg("card") !== c.id) continue;
      const deck = JSON.stringify({ W, H, locale, type, copy: { ...c, words }, shots, voice });
      const start = `Promise.all([document.fonts.load("600 40px Head"),document.fonts.load("400 40px Head")]).then(()=>{CARDS["${c.id}"]();return Promise.all([...document.images].map(i=>i.decode()))}).then(()=>{window.__done=1})`;
      await load(`<!doctype html><html lang=${locale}><meta charset=utf8><style>${css}</style><div id=card><svg id=lines></svg></div><script>window.__warn=[];window.DECK=${deck}</script><script>${code}\n${start}</script>`);
      await page.waitForFunction("window.__done", null, { timeout: 15000 }).catch(() => warnings.push(`${locale}/${name}/${c.id} did not finish`));
      const file = join(dir, `${c.file}.png`);
      await page.screenshot({ path: file });
      shown.push({ locale, set: name, file, label: c.headline.replace("\n", " ") });
      for (const w of await page.evaluate("window.__warn")) warnings.push(`${locale}/${name}/${c.id}: ${w}`);
    }
    console.log(`${locale} ${name} → ${relative(ROOT, dir)}`);
  }
  await page.close();
}
/* Play's icon: the launcher artwork at 512×512. */
if (ONLY.includes("play-feature") && !arg("card")) {
  const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
  const f = join(OUT, ".icon.html");
  writeFileSync(f, `<body style="margin:0"><img src="${url(join(ROOT, "apps/mobile/assets/icon.png"))}" style="display:block;width:512px;height:512px">`);
  await page.goto(url(f));
  rmSync(f);
  const icon = join(OUT, "play", "icon-512.png");
  await page.screenshot({ path: icon });
  shown.push({ locale: "all", set: "play-icon", file: icon, label: "icon" });
}
await browser.close();

const strips = Map.groupBy(shown, (s) => `${s.set} · ${s.locale}`);
writeFileSync(join(OUT, "preview.html"), `<!doctype html><meta charset=utf8><title>Inborn store pictures</title><style>body{margin:32px;background:#0c1713;color:#eaf7f0;font:15px/1.5 system-ui}h2{margin:36px 0 12px;font-size:16px}div{display:flex;gap:14px;overflow-x:auto;padding-bottom:10px}img{height:420px;border-radius:10px}</style>${[...strips].map(([k, list]) => `<h2>${k}</h2><div>${list.map((s) => `<img src="${relative(OUT, s.file).split("/").map(encodeURIComponent).join("/")}" title="${s.label.replace(/"/g, "&quot;")}" loading=lazy>`).join("")}</div>`).join("")}`);
for (const w of warnings) console.warn("WARN", w);
if (warnings.length) process.exitCode = 1;
