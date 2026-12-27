#!/usr/bin/env node
/**
 * Composes the store pictures from the real captures (design/store/raw/<platform>/<locale>/<screen>.png) and the approved copy in
 * docs/store/listing.<locale>.json → design/store/out/<store>/<locale>/<set>/NN-<screen>.png + out/preview.html.
 *
 *   node design/store/compose.mjs [--locale=en,ja,...] [--listings=<dir>] [--out=<dir>] [--screens=dictation,proof,...] [--set=apple-6.9,apple-6.5,apple-ipad-13,play-phone,play-tablet-7,play-tablet-10,play-feature]
 *
 * One type scale per set. The look lives in panels.mjs, the fonts in design/store/fonts.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findChromium, loadPlaywright } from "./chromium.mjs";
import { ensureFonts, esc, feature, fileUrl, panel } from "./panels.mjs";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "../..");
const RAW = join(__dir, "raw");
const OUT = resolve(process.argv.find((a) => a.startsWith("--out="))?.slice(6) ?? join(__dir, "out"));
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=").slice(1).join("=") ?? d;
/* the panel order; listing.screenshots[i] is panel i */
const SCREENS = arg("screens", "dictation,proof,ask,transcript,folders,consent").split(",").filter(Boolean);

const LOCALES = arg("locale", "en,ja,de,fr,es,pt-BR,ko,zh-Hant").split(",").filter(Boolean);
const APP_ICON = join(ROOT, "apps/mobile/assets/icon.png");

/* Store sizes. `src` is the raw platform folder; a missing iPad/tablet capture falls back to the phone capture, centred and noted. */
const SETS = {
  "apple-6.9": { store: "apple", dir: "6.9", w: 1320, h: 2868, src: "ios" },
  "apple-6.5": { store: "apple", dir: "6.5", w: 1284, h: 2778, src: "ios" },
  "apple-ipad-13": { store: "apple", dir: "ipad-13", w: 2064, h: 2752, src: "ipad", fallback: "ios", tablet: true },
  "play-phone": { store: "play", dir: "phone", w: 1080, h: 1920, src: "android" },
  "play-tablet-7": { store: "play", dir: "tablet-7", w: 1200, h: 1920, src: "android-tablet", tablet: true, fallback: "android" },
  "play-tablet-10": { store: "play", dir: "tablet-10", w: 1600, h: 2560, src: "android-tablet", tablet: true, fallback: "android" },
  "play-feature": { store: "play", dir: ".", w: 1024, h: 500, feature: true },
};
const ONLY = arg("set", Object.keys(SETS).join(",")).split(",").filter(Boolean);

const C = { bg: "#0A0D11", s1: "#12161B", border: "#1F262E", text: "#EEF2F5", text2: "#9AA6B2", text3: "#667380", accent: "#F0B35B" };
/* --listings=<dir>: copy from another checkout (a copy branch not yet merged into this one) */
const LISTINGS = resolve(arg("listings", join(ROOT, "docs/store")));
const listing = (locale) => JSON.parse(readFileSync(join(LISTINGS, `listing.${locale}.json`), "utf8"));
/* The eyebrow is the line the app's own proof screen opens with. */
const sent = (locale) => {
  const words = JSON.parse(readFileSync(join(ROOT, "packages/i18n/locales", `${locale}.json`), "utf8"))["home.sentNothing"];
  if (!words) throw new Error(`${locale}: home.sentNothing is missing`);
  return words;
};

async function main() {
  const pw = loadPlaywright();
  if (!pw) throw new Error("playwright-core not found (set PLAYWRIGHT_CORE_DIR)");
  await ensureFonts();
  const browser = await pw.chromium.launch({ executablePath: findChromium(pw.chromium) });
  const page = await browser.newPage();
  const tmp = join(OUT, ".panel.html");
  mkdirSync(OUT, { recursive: true });
  const preview = [];
  const warnings = [];
  for (const locale of LOCALES) {
    const copy = listing(locale);
    for (const [name, set] of Object.entries(SETS)) {
      if (!ONLY.includes(name)) continue;
      const dir = join(OUT, set.store, locale, set.dir);
      mkdirSync(dir, { recursive: true });
      /* the upload scripts send every NN-*.png in the folder, so panels of an older order must not linger */
      if (!set.feature) for (const f of readdirSync(dir)) if (/^\d\d-.+\.png$/.test(f)) rmSync(join(dir, f));
      await page.setViewportSize({ width: set.w, height: set.h });
      if (set.feature) {
        const text = copy.google.short_description;
        writeFileSync(tmp, feature({ locale, text, sent: sent(locale), icon: APP_ICON }));
        await page.goto(fileUrl(tmp));
        await page.evaluate(() => document.fonts.ready);
        if (await page.evaluate(() => document.querySelector(".g").scrollWidth > 1024 || document.querySelector(".g").scrollHeight > 500)) warnings.push(`${locale}/${name}: the feature graphic copy runs outside 1024×500`);
        const file = join(dir, "feature-graphic.png");
        await page.screenshot({ path: file });
        preview.push({ locale, set: name, file, label: "feature graphic" });
        continue;
      }
      for (const [i, screen] of SCREENS.entries()) {
        let platform = set.src;
        let src = join(RAW, platform, locale, `${screen}.png`);
        if (!existsSync(src) && set.fallback) {
          platform = set.fallback;
          src = join(RAW, platform, locale, `${screen}.png`);
          warnings.push(`${locale}/${name}/${screen}: ${set.src === "ipad" ? "iPhone capture on the iPad canvas" : "phone capture on the tablet canvas"}`);
        }
        if (!existsSync(src)) {
          warnings.push(`${locale}/${name}/${screen}: no capture at ${relative(ROOT, src)}`);
          continue;
        }
        /* Android-only wording (e.g. "no internet permission") lives in sublinePlay and never reaches an Apple image */
        const { headline, accent } = copy.screenshots[i];
        const subline = (set.store === "play" && copy.screenshots[i].sublinePlay) || copy.screenshots[i].subline;
        const dims = pngSize(src);
        writeFileSync(tmp, panel({ set, locale, screen, headline, subline, accent, image: src, imgW: dims.w, imgH: dims.h, src: platform }));
        await page.goto(fileUrl(tmp));
        await page.evaluate(() => document.fonts.ready);
        const lines = await (await page.waitForFunction(() => globalThis.__lines)).jsonValue();
        if (lines.h > 2) warnings.push(`${locale}/${name}/${screen}: headline wraps to ${lines.h} lines → shorten the copy`);
        if (lines.s > 2) warnings.push(`${locale}/${name}/${screen}: subline wraps to ${lines.s} lines → shorten the copy`);
        if (lines.overflow) warnings.push(`${locale}/${name}/${screen}: copy runs outside the panel`);
        for (const w of lines.warn ?? []) warnings.push(`${locale}/${name}/${screen}: ${w}`);
        const file = join(dir, `${String(i + 1).padStart(2, "0")}-${screen}.png`);
        await page.screenshot({ path: file });
        preview.push({ locale, set: name, file, label: headline, screen });
      }
      console.log(`${locale} ${name} → ${relative(ROOT, dir)}`);
    }
  }
  /* Play hi-res icon: the launcher artwork at 512×512, 32-bit PNG */
  if (ONLY.includes("play-feature")) {
    await page.setViewportSize({ width: 512, height: 512 });
    writeFileSync(tmp, `<!doctype html><html><body style="margin:0;width:512px;height:512px;overflow:hidden"><img src="${fileUrl(APP_ICON)}" style="display:block;width:512px;height:512px"></body></html>`);
    await page.goto(fileUrl(tmp));
    const icon = join(OUT, "play", "icon-512.png");
    mkdirSync(dirname(icon), { recursive: true });
    await page.screenshot({ path: icon, omitBackground: false });
    preview.push({ locale: "all", set: "play-icon", file: icon, label: "Play hi-res icon 512×512" });
  }
  await browser.close();
  rmSync(tmp, { force: true });
  writePreview(preview, warnings);
  for (const w of warnings) console.warn("WARN", w);
}

function pngSize(file) {
  const b = readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

/* A single page for the eye: every set per locale as a strip of thumbnails; paths are relative so the folder travels. */
function writePreview(items, warnings) {
  const groups = new Map();
  const order = Object.keys(SETS).concat("play-icon");
  items = [...items].sort((a, b) => order.indexOf(a.set) - order.indexOf(b.set) || LOCALES.indexOf(a.locale) - LOCALES.indexOf(b.locale));
  for (const it of items) {
    const k = `${it.set} · ${it.locale}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  const rel = (f) => relative(OUT, f).split("/").map(encodeURIComponent).join("/");
  let html = `<!doctype html><html><head><meta charset="utf-8"><title>Inborn store screenshots</title><style>
body{margin:0;background:${C.bg};color:${C.text};font:15px/1.5 -apple-system,"IBM Plex Sans",system-ui,sans-serif;padding:32px}
h1{font-size:22px;margin:0 0 6px}h2{font-size:15px;margin:36px 0 12px;color:${C.text2};font-weight:500;letter-spacing:.06em;text-transform:uppercase}
h2.set{font-size:18px;color:${C.text};margin:56px 0 4px;padding-top:20px;border-top:1px solid ${C.border}}h3{font-size:13px;margin:18px 0 8px;color:${C.text3};font-weight:500}
.strip{display:flex;gap:14px;overflow-x:auto;padding-bottom:10px}.strip figure{margin:0;flex:0 0 auto;width:220px}
.strip img{width:220px;border-radius:12px;box-shadow:0 0 0 1px ${C.border};display:block;background:${C.s1}}
.strip.wide img{width:440px}.strip.wide figure{width:440px}
figcaption{font-size:12px;color:${C.text3};margin-top:6px;white-space:normal}
.warn{background:${C.s1};border:1px solid ${C.border};border-radius:10px;padding:12px 16px;margin:18px 0;color:${C.accent};font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:13px}
a{color:${C.text2}}</style></head><body>
<h1>Inborn · store screenshots</h1><div style="color:${C.text3}">generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} · raw captures from the QA builds (simulators + emulator, driven by the in-app QA bridge) · copy from docs/store/listing.*.json</div>`;
  if (warnings.length) html += `<div class="warn">${warnings.map(esc).join("<br>")}</div>`;
  let lastSet = null;
  for (const list of groups.values()) {
    const set = list[0].set;
    if (set !== lastSet) {
      const dims = SETS[set] ? `${SETS[set].w}×${SETS[set].h}` : "512×512";
      html += `<h2 class="set">${esc(set)} · ${dims}</h2>`;
      lastSet = set;
    }
    const wide = list.some((i) => i.set.includes("feature") || i.set.includes("ipad") || i.set.includes("tablet"));
    html += `<h3>${esc(list[0].locale)}</h3><div class="strip${wide ? " wide" : ""}">${list.map((i) => `<figure><a href="${rel(i.file)}"><img src="${rel(i.file)}" loading="lazy"></a><figcaption>${esc(i.label)}</figcaption></figure>`).join("")}</div>`;
  }
  html += "</body></html>";
  writeFileSync(join(OUT, "preview.html"), html);
  console.log(`preview → ${relative(ROOT, join(OUT, "preview.html"))}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
