#!/usr/bin/env node
// Validates every Inborn store-listing JSON against the real store field limits.
// Exits non-zero on any overflow or rule violation. Run: node docs/store/scripts/check-store-copy.mjs
import { Buffer } from 'node:buffer';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

// An argument points the check at a copy of the listings, which is how the guard's own test watches it go red.
const STORE_DIR = process.argv[2] ? resolve(process.argv[2]) : join(dirname(fileURLToPath(import.meta.url)), '..');
const cp = (s) => [...s].length;                     // Unicode code points (store char count)
const bytes = (s) => Buffer.byteLength(s, 'utf8');   // UTF-8 bytes (Apple keyword field is 100 bytes)

// char limits. keywords is byte-limited and handled separately.
const LIMITS = {
  'apple.name': 30, 'apple.subtitle': 30, 'apple.promotional_text': 170,
  'apple.description': 4000, 'apple.whats_new': 4000,
  'google.title': 30, 'google.short_description': 80, 'google.full_description': 4000,
};
const KEYWORDS_BYTES = 100;

// Claims that must never reach a store listing, in any locale. Each one was published once and is false:
// the source is private (docs/legal/verification.md), an incognito attachment does touch disk for the length
// of the session (privacy-policy.md §6), no reproducible hash is published, and DeepSeek is not in the catalog.
const BANNED = [
  {
    id: 'open-source',
    why: 'the source is private; see docs/legal/verification.md "Wording that is safe to publish"',
    re: /open[\s-]?source|quelloffen|code\s+source\s+ouvert|c[óo]digo\s+abierto|c[óo]digo\s+aberto|オープンソース|오픈\s?소스|開放原始碼|開源/iu,
  },
  {
    id: 'disk-claim',
    why: 'an incognito attachment is written to a temporary file for the session; say "saves nothing, ends with the session"',
    re: /never\s+(?:touches|writes\s+to)\s+disk|(?:nie|ohne)[^.\n]{0,40}auf\s+die\s+Platte\s+schreib|ohne\s+Schreiben\s+auf\s+die\s+Platte|(?:n['’]écrit\s+jamais|sans\s+écriture)\s+sur\s+le\s+disque|no\s+escribe\s+en\s+el\s+disco|nunca\s+escribe\s+en\s+el\s+disco|n[ãa]o\s+grava\s+no\s+disco|nunca\s+grava\s+no\s+disco|ディスクに[^。\n]{0,10}書き込/iu,
  },
  {
    id: 'disk-claim',
    why: 'same claim in Korean / Traditional Chinese',
    re: /디스크에[^.\n]{0,12}(?:쓰지|쓰는)|(?:不|從不|完全不)寫入磁碟/u,
  },
  {
    id: 'published-hash',
    why: 'no reproducible build, so a published hash proves nothing a user can check',
    re: /published\s+hash|veröffentlichtem?\s+Hash|empreinte\s+publiée|hash\s+publicad[oa]|ハッシュを公開|해시를\s?공개|公布雜湊值/iu,
  },
  {
    id: 'deepseek',
    why: 'DeepSeek is not a model we ship or list in the catalog',
    re: /deepseek/iu,
  },
];

/**
 * F205. Metadata a shopper reads may not send them to the other platform. App Store Review Guideline 2.3.10 is the hard
 * one: an Apple description that names Android is a metadata rejection in every storefront at once, and bullet 2 of
 * `apple.description` carried exactly that in all eight locales until round 48. The Play side is the same courtesy
 * in reverse. `reviewer_notes` is exempt, because it is written for a reviewer and names both platforms on purpose,
 * and so are the A/B fields, which never leave this repository.
 */
const PLATFORM_FIELDS = {
  apple: {
    fields: ['apple.name', 'apple.subtitle', 'apple.promotional_text', 'apple.description', 'apple.whats_new', 'apple.keywords'],
    re: /\bandroid\b|\bgoogle play\b|\bplay store\b|\bplay console\b|アンドロイド|안드로이드|安卓/iu,
    why: 'App Store Review Guideline 2.3.10: Apple metadata may not reference another mobile platform',
  },
  google: {
    fields: ['google.title', 'google.short_description', 'google.full_description'],
    re: /\biphone\b|\bipad\b|\bapp store\b|\bapple\b|\bios\b|アップル|애플|蘋果/iu,
    why: 'Play metadata should not point a buyer at another store, and an Apple platform name is copy no Android reader can act on',
  },
};
/* The pictures are one shared set that both stores render, so their words may name neither platform. */
const pictureTexts = (data) => [...strings(data.screenshots ?? [], 'screenshots'), ...strings(data.feature_graphic ?? {}, 'feature_graphic')]
  .filter(([path]) => !path.endsWith('.id'));

/**
 * A picture is read in a second and quoted alone, so it may not promise what the app does not do or what a store
 * reads as a health or pricing claim: no medical words, no price, no promise that everything is right.
 */
const PICTURE_NEVER = /\bdoctors?\b|\bdoses?\b|\bphysicians?\b|\bpatients?\b|\bmedical\b|\bclinic(?:al)?\b|\bhospital\b|\bHIPAA\b|\bGDPR\b|\bArzt|\bÄrzt|\bPatient|\bmédec|\bmédic|\bpacient|\bpatient|\bclínic|\bcliniqu|\bhôpital|\bhospita|医師|医者|患者|病院|診療|의사|환자|병원|진료|醫師|醫生|病患|病人|醫院|診所|\bfree\b|\bkostenlos|\bgratuit|\bgrat[iu]s|\bgrátis|無料|무료|免費|[$€¥₩£]\s?\d|\bPremium\b/iu;

// Two short rows at one size across the whole set: what fits a phone picture, a full-width character counting as two.
const HEADLINE_ROWS = 2;
const FEATURE_ROWS = 3;
const HEADLINE_ROW_MAX = 22;
const PICTURES = ['dictation', 'cloud', 'change', 'forms', 'hear', 'paper', 'folders', 'consent'];
const width = (s) => [...s].reduce((n, c) => n + (/[\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/u.test(c) ? 2 : 1), 0);

// Every string in the listing, with its dotted path, so a hit names the field to fix.
function* strings(node, path = '') {
  if (typeof node === 'string') { yield [path, node]; return; }
  if (Array.isArray(node)) { for (const [i, v] of node.entries()) yield* strings(v, `${path}[${i}]`); return; }
  if (node && typeof node === 'object') { for (const [k, v] of Object.entries(node)) yield* strings(v, path ? `${path}.${k}` : k); }
}
const AB_SUBTITLE_MAX = 30;
const AB_SHORT_MAX = 80;

// Where each legal document is published. These are what goes into App Store Connect and Play Console; the app
// links to the same paths (apps/mobile/src/lib/legalLinks.ts) and the site builds them (apps/site/build.mjs).
const SITE = 'https://inbornapp.com';
const REQUIRED_URLS = {
  marketing: `${SITE}/`,
  privacy: `${SITE}/privacy`,
  terms: `${SITE}/terms`,
  accessibility: `${SITE}/accessibility`,
  support: `${SITE}/support`,
};

let errors = [], warns = [], rows = [];

function get(obj, path) { return path.split('.').reduce((o, k) => (o ?? {})[k], obj); }

function tokens(kwField) {
  // Apple tokenizes the keyword field on commas AND spaces.
  return kwField.split(',').flatMap((p) => p.trim().split(/\s+/)).filter(Boolean).map((t) => t.toLowerCase());
}

for (const file of readdirSync(STORE_DIR).filter((f) => /^listing\..+\.json$/.test(f)).sort()) {
  const loc = file.replace(/^listing\.|\.json$/g, '');
  const data = JSON.parse(readFileSync(join(STORE_DIR, file), 'utf8'));

  for (const [path, text] of strings(data)) {
    for (const rule of BANNED) {
      const hit = text.match(rule.re);
      if (hit) errors.push(`${loc}: ${path} carries the banned "${rule.id}" claim ("${hit[0]}") — ${rule.why}`);
    }
  }

  for (const [store, rule] of Object.entries(PLATFORM_FIELDS)) {
    const watched = [
      ...rule.fields.map((f) => [f, get(data, f)]),
      ...pictureTexts(data),
    ];
    for (const [path, text] of watched) {
      if (typeof text !== 'string') continue;
      const hit = text.match(rule.re);
      if (hit) errors.push(`${loc}: ${path} names the other platform ("${hit[0]}") in ${store} metadata. ${rule.why}`);
    }
  }

  for (const [path, max] of Object.entries(LIMITS)) {
    const v = get(data, path);
    if (v == null) { errors.push(`${loc}: missing ${path}`); continue; }
    const n = cp(v);
    rows.push([loc, path, `${n}/${max}`, n > max ? 'OVER' : 'ok']);
    if (n > max) errors.push(`${loc}: ${path} is ${n} chars, limit ${max}`);
  }

  // Apple keyword field: byte limit, no space after comma, >=3 UTF-8 bytes per keyword phrase (a 2-character CJK word passes), no dup tokens,
  // and no token already present in name or subtitle (Apple indexes those separately).
  const kw = get(data, 'apple.keywords');
  if (kw == null) { errors.push(`${loc}: missing apple.keywords`); }
  else {
    const b = bytes(kw);
    rows.push([loc, 'apple.keywords', `${b}/${KEYWORDS_BYTES}B`, b > KEYWORDS_BYTES ? 'OVER' : 'ok']);
    if (b > KEYWORDS_BYTES) errors.push(`${loc}: apple.keywords is ${b} bytes, limit ${KEYWORDS_BYTES}`);
    if (/,\s/.test(kw)) errors.push(`${loc}: apple.keywords has a space after a comma (wastes characters)`);
    const phrases = kw.split(',').map((p) => p.trim());
    const seen = new Set();
    for (const p of phrases) {
      if (p === '') errors.push(`${loc}: apple.keywords has an empty entry`);
      if (bytes(p) < 3) errors.push(`${loc}: apple.keywords entry "${p}" is under 3 bytes (Apple ignores it)`);
      const key = p.toLowerCase();
      if (seen.has(key)) errors.push(`${loc}: apple.keywords duplicate entry "${p}"`);
      seen.add(key);
    }
    // dup against name + subtitle tokens
    const titleToks = new Set([
      ...tokens((get(data, 'apple.name') || '').replace(/[:\-–—]/g, ' ')),
      ...tokens((get(data, 'apple.subtitle') || '').replace(/[:\-–—]/g, ' ')),
    ]);
    const kwToks = tokens(kw);
    const dups = [...new Set(kwToks.filter((t) => titleToks.has(t)))];
    if (dups.length) warns.push(`${loc}: apple.keywords repeats name/subtitle token(s): ${dups.join(', ')} (wasted budget)`);
  }

  // the pictures
  const ids = (data.screenshots || []).map((s) => s.id);
  if (ids.join() !== PICTURES.join()) errors.push(`${loc}: screenshots are [${ids}], expected [${PICTURES}]`);
  for (const [name, card] of [...(data.screenshots || []).map((s, i) => [`screenshots[${i}]`, s]), ['feature_graphic', data.feature_graphic ?? {}]]) {
    const lines = (card.headline || '').split('\n');
    if (!card.headline) errors.push(`${loc}: ${name} has no headline`);
    const most = name === 'feature_graphic' ? FEATURE_ROWS : HEADLINE_ROWS;
    if (lines.length > most) errors.push(`${loc}: ${name}.headline has ${lines.length} rows, at most ${most}`);
    const second = name === 'feature_graphic' ? 'sub' : card.id === 'cloud' ? 'label' : null;
    if (second && !card[second]) errors.push(`${loc}: ${name} has no ${second}`);
    for (const line of lines) if (width(line) > HEADLINE_ROW_MAX) errors.push(`${loc}: ${name}.headline row "${line}" is ${width(line)} wide, at most ${HEADLINE_ROW_MAX}`);
  }
  /* What the cover says about access is a promise, so it is the listing's own sentence and no freer version of it. */
  if (data.feature_graphic?.sub && !get(data, 'google.full_description')?.includes(data.feature_graphic.sub)) errors.push(`${loc}: feature_graphic.sub does not stand in google.full_description`);
  for (const [path, text] of pictureTexts(data)) {
    const hit = text.match(PICTURE_NEVER);
    if (hit) errors.push(`${loc}: ${path} says "${hit[0]}", which no store picture may say`);
  }

  if (!data.reviewer_notes) errors.push(`${loc}: missing reviewer_notes`);
  else if (Buffer.byteLength(data.reviewer_notes) > 4000) errors.push(`${loc}: reviewer_notes is ${Buffer.byteLength(data.reviewer_notes)} bytes, App Store Connect takes 4000`);

  // The URLs a store form asks for. Apple and Play both refuse a listing without a privacy policy URL, and the
  // accessibility statement is the one a regulator looks for, so every locale carries the same canonical set.
  const urls = data.urls || {};
  for (const [key, expected] of Object.entries(REQUIRED_URLS)) {
    if (urls[key] == null) errors.push(`${loc}: urls.${key} is missing`);
    else if (urls[key] !== expected) errors.push(`${loc}: urls.${key} is "${urls[key]}", expected "${expected}"`);
  }
  for (const key of Object.keys(urls)) if (!(key in REQUIRED_URLS)) warns.push(`${loc}: urls.${key} is not a store field we fill`);

  // A/B variants (English only carries them; others carry ab_note)
  if (loc === 'en') {
    const ab = data.ab_variants || {};
    const subs = ab.apple_subtitle || [], shorts = ab.google_short_description || [];
    if (subs.length !== 3) errors.push(`en: expected 3 apple_subtitle variants, found ${subs.length}`);
    if (shorts.length !== 3) errors.push(`en: expected 3 google_short_description variants, found ${shorts.length}`);
    subs.forEach((v, i) => {
      if (!v.hypothesis) errors.push(`en: apple_subtitle variant ${i + 1} missing hypothesis`);
      if (cp(v.text || '') > AB_SUBTITLE_MAX) errors.push(`en: apple_subtitle variant ${i + 1} "${v.text}" is ${cp(v.text)} chars, limit ${AB_SUBTITLE_MAX}`);
    });
    shorts.forEach((v, i) => {
      if (!v.hypothesis) errors.push(`en: google_short_description variant ${i + 1} missing hypothesis`);
      if (cp(v.text || '') > AB_SHORT_MAX) errors.push(`en: google_short_description variant ${i + 1} is ${cp(v.text)} chars, limit ${AB_SHORT_MAX}`);
    });
  } else if (!data.ab_note) {
    warns.push(`${loc}: no ab_note (A/B runs in English; note recommended)`);
  }
}

const w = (a) => String(a);
console.log('FIELD LENGTHS');
console.log(rows.map((r) => `  ${w(r[0]).padEnd(6)} ${w(r[1]).padEnd(24)} ${w(r[2]).padStart(10)}  ${r[3]}`).join('\n'));
if (warns.length) { console.log('\nWARNINGS'); warns.forEach((x) => console.log('  ! ' + x)); }
if (errors.length) { console.log('\nERRORS'); errors.forEach((x) => console.log('  x ' + x)); console.log(`\nFAIL: ${errors.length} error(s).`); process.exit(1); }
console.log(`\nPASS: all fields within limits${warns.length ? `, ${warns.length} warning(s)` : ''}.`);
