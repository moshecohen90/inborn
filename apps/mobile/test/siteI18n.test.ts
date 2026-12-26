import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LAUNCH_LOCALES, RTL_LOCALES } from "@inborn/i18n";

/**
 * Round 67 (F314–F318). Moshe, 24.9: "the site defaults to English but the same site exists in all the other
 * languages, with a language switcher and a matching sitemap". The site is static, so every one of those claims is a
 * file that either exists or does not: these read the built output rather than the generator's intentions.
 */

const repo = join(__dirname, "../../..");
/* Its own output directory: legal-texts.test.ts builds the site too, and a shared dist is a race between workers. */
const dist = mkdtempSync(join(tmpdir(), "inborn-site-i18n-"));
const draftDist = mkdtempSync(join(tmpdir(), "inborn-site-drafts-"));
const read = (p: string) => readFileSync(join(repo, p), "utf8");
const readDist = (p: string) => readFileSync(join(dist, p), "utf8");

type Locale = { code: string; dir: string; name: string; og: string };
let site: {
  build: (options?: { out?: string; drafts?: boolean }) => string[];
  EXAMPLES: string[];
  PROFESSIONS: { live: boolean; pages: Record<string, string> };
  LOCALES: Locale[];
  EN: Locale;
  RTL_LOCALES: Set<string>;
  htmlDir: (code: string) => string;
  localizeLinks: (l: Locale, html: string) => string;
  siteOrigin: string;
  appOrigin: string;
  strings: Record<string, Record<string, string>>;
};
let wording: {
  wordingProblems: (where: string, text: string) => string[];
  stringProblems: (code: string, strings: Record<string, string>) => string[];
};
let built: string[] = [];

beforeAll(async () => {
  site = (await import(/* @vite-ignore */ join(repo, "apps/site/build.mjs"))) as typeof site;
  wording = (await import(/* @vite-ignore */ join(repo, "apps/site/wording.mjs"))) as typeof wording;
  built = site.build({ out: dist, drafts: false });
  site.build({ out: draftDist, drafts: true });
}, 120_000);

afterAll(() => {
  for (const dir of [dist, draftDist]) rmSync(dir, { recursive: true, force: true });
});

const pageOf = (l: Locale, p: string) => readDist(`${l.dir ? `${l.dir}/` : ""}${p.replace(/^\//, "")}`);
const urlOf = (l: Locale, p: string) => `${site.siteOrigin}${l.dir ? `/${l.dir}` : ""}${p === "/index.html" ? "/" : p.replace(/\.html$/, "")}`;
/** The pages the English root serves; every other language owes exactly the same set. */
const PAGES = ["/index.html", "/offline-transcription.html", "/support.html", "/ai-mark.html", "/privacy.html", "/terms.html", "/licenses.html", "/accessibility.html", "/404.html"];
/** Strings still in English in the other seven files, named one by one so that an unnamed one fails. */
const TO_TRANSLATE = read("apps/site/src/i18n/TODO-translate.txt").split("\n").filter((k) => k && !k.startsWith("#"));

describe("F314 · the same site in eight languages", () => {
  it("builds the launch locales packages/i18n declares, English first and at the root", () => {
    expect(site.LOCALES.map((l) => l.code)).toEqual([...LAUNCH_LOCALES]);
    expect(site.EN.code).toBe("en");
    expect(site.EN.dir).toBe("");
    /* A static host serves /pt-BR/ and /pt-br/ as two different pages, so the URL segment is lowercase. */
    for (const l of site.LOCALES.slice(1)) expect(l.dir).toBe(l.code.toLowerCase());
  });

  it("serves every page in every language", () => {
    for (const l of site.LOCALES) {
      for (const p of PAGES) expect(existsSync(join(dist, l.dir, p)), `${l.code}${p}`).toBe(true);
    }
    expect(built.length).toBe(PAGES.length * site.LOCALES.length);
  });

  it("holds a complete string file per language, with the same keys and the same tokens", () => {
    const en = site.strings.en!;
    expect(Object.keys(en).length).toBeGreaterThan(200);
    const marks = (s: string) => [...s.matchAll(/\{\{[A-Za-z_:.-]+\}\}/g)].map((m) => m[0]).sort().join("|");
    for (const l of site.LOCALES.slice(1)) {
      const got = site.strings[l.code]!;
      expect(Object.keys(got).sort(), l.code).toEqual(Object.keys(en).sort());
      for (const key of Object.keys(en)) expect(marks(got[key]!), `${l.code} ${key}`).toBe(marks(en[key]!));
    }
  });

  /* The complement: identical key sets would also pass on eight copies of the English file. */
  it("does not ship English prose as a translation", () => {
    const en = site.strings.en!;
    expect(TO_TRANSLATE.filter((k) => !(k in en)), "TODO-translate.txt names keys that do not exist").toEqual([]);
    const sentences = Object.keys(en).filter((k) => en[k]!.length > 45 && /\s/.test(en[k]!) && !TO_TRANSLATE.includes(k));
    expect(sentences.length).toBeGreaterThan(10);
    for (const l of site.LOCALES.slice(1)) {
      const same = sentences.filter((k) => site.strings[l.code]![k] === en[k]);
      expect(same, `${l.code} left ${same.length} English sentences`).toEqual([]);
    }
  });

  it("marks each page with its own language, and would mark an RTL language as RTL", () => {
    for (const l of site.LOCALES) {
      expect(pageOf(l, "/index.html")).toContain(`<html lang="${l.code}" dir="ltr">`);
    }
    expect([...site.RTL_LOCALES]).toEqual([...RTL_LOCALES]);
    for (const code of ["he", "ar", "he-IL"]) expect(site.htmlDir(code)).toBe("rtl");
    for (const code of ["en", "de", "pt-BR", "zh-Hant"]) expect(site.htmlDir(code)).toBe("ltr");
  });

  /* A reader who follows a link inside a German sentence must stay on the German site (three translators hit this). */
  it("keeps a link written inside the copy in its own language", () => {
    const de = site.LOCALES.find((l) => l.code === "de")!;
    expect(site.localizeLinks(de, '<a href="/support">x</a>')).toBe('<a href="/de/support">x</a>');
    expect(site.localizeLinks(de, '<a href="/terms#2-free">x</a>')).toBe('<a href="/de/terms#2-free">x</a>');
    expect(site.localizeLinks(de, '<a href="/">x</a>')).toBe('<a href="/de/">x</a>');
    /* Already localized, an asset, an anchor and an absolute URL are all left alone. */
    expect(site.localizeLinks(de, '<a href="/de/support">x</a>')).toBe('<a href="/de/support">x</a>');
    expect(site.localizeLinks(de, '<link href="/site.css">')).toBe('<link href="/site.css">');
    expect(site.localizeLinks(de, '<a href="#get">x</a>')).toBe('<a href="#get">x</a>');
    expect(site.localizeLinks(de, '<a href="https://inbornapp.com/support">x</a>')).toBe('<a href="https://inbornapp.com/support">x</a>');
    expect(site.localizeLinks(site.EN, '<a href="/support">x</a>')).toBe('<a href="/support">x</a>');
    for (const l of site.LOCALES.slice(1)) {
      /* The two switchers link out of the language on purpose; everything else on the page must not. */
      const html = pageOf(l, "/support.html")
        .replace(/<link rel="alternate"[^>]*>/g, "")
        .replace(/<details class="lang">[\s\S]*?<\/details>/g, "")
        .replace(/<nav class="lang-list"[\s\S]*?<\/nav>/g, "");
      const foreign = [...html.matchAll(/href="(\/[^"#]*)"/g)].map((m) => m[1]!).filter((h) => !h.startsWith(`/${l.dir}/`) && !/^\/(site\.css|demo\.js|media\/|badges\/|favicon\.svg|apple-touch-icon\.png|icon-512\.png|og\/|fonts\/)/.test(h));
      expect(foreign, `${l.code}/support links out of its language`).toEqual([]);
    }
  });
});

describe("F315 · a language switcher, hreflang, sitemaps and llms.txt", () => {
  it("offers every language from every page, as plain links and with no script", () => {
    for (const l of site.LOCALES) {
      const html = pageOf(l, "/support.html");
      for (const other of site.LOCALES) {
        expect(html, `${l.code} does not offer ${other.code}`).toContain(`<a href="${other.dir ? `/${other.dir}` : ""}/support" hreflang="${other.code}" lang="${other.code}"`);
      }
      expect(html).toContain('aria-current="true"');
      expect(html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "")).not.toMatch(/<script/);
    }
  });

  it("names every language as an alternate of every page, with x-default on English", () => {
    for (const l of site.LOCALES) {
      for (const p of PAGES) {
        const html = pageOf(l, p);
        for (const other of site.LOCALES) expect(html, `${l.code}${p} → ${other.code}`).toContain(`<link rel="alternate" hreflang="${other.code}" href="${urlOf(other, p)}">`);
        expect(html).toContain(`<link rel="alternate" hreflang="x-default" href="${urlOf(site.EN, p)}">`);
        expect(html).toContain(`<link rel="canonical" href="${urlOf(l, p)}">`);
        expect(html).toContain(`<meta property="og:locale" content="${l.og}">`);
      }
    }
  });

  it("publishes one sitemap per language under one index, listing exactly the pages it built", () => {
    const index = readDist("sitemap.xml");
    expect(index).toContain("<sitemapindex");
    for (const l of site.LOCALES) {
      expect(index).toContain(`<loc>${site.siteOrigin}/sitemap-${l.code}.xml</loc>`);
      const map = readDist(`sitemap-${l.code}.xml`);
      const urls = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!).sort();
      /* 404 is the one page a sitemap must not offer: it is reached, never indexed. */
      expect(urls).toEqual(PAGES.filter((p) => p !== "/404.html").map((p) => urlOf(l, p)).sort());
    }
    expect(readDist("robots.txt")).toContain(`Sitemap: ${site.siteOrigin}/sitemap.xml`);
  });

  it("writes llms.txt per language, each naming its own URLs and all eight sites", () => {
    for (const l of site.LOCALES) {
      const llms = readDist(`${l.dir ? `${l.dir}/` : ""}llms.txt`);
      for (const p of PAGES.filter((x) => x !== "/404.html")) expect(llms, `${l.code}${p}`).toContain(`](${urlOf(l, p)}):`);
      for (const other of site.LOCALES) expect(llms, `${l.code}/llms.txt omits ${other.code}`).toContain(urlOf(other, "/index.html"));
    }
  });

  it("declares the page's own language in its structured data", () => {
    for (const l of site.LOCALES) {
      const graph = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(pageOf(l, "/index.html"))![1]!.replace(/\\u003c/g, "<").replace(/\\u003e/g, ">").replace(/\\u0026/g, "&"));
      const langs = graph["@graph"].filter((n: { inLanguage?: string }) => n.inLanguage).map((n: { inLanguage: string }) => n.inLanguage);
      expect(langs.length).toBeGreaterThan(1);
      for (const code of langs) expect(code).toBe(l.code);
    }
  });
});

describe("the examples and the pages for one profession", () => {
  const PROFESSION_PAGES = ["/lawyers.html", "/doctors.html"];
  const text = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ");

  it("shows a lawyer's and a doctor's example on the home page, each with the line that says to check it", () => {
    expect(site.EXAMPLES).toEqual(["lawyer", "doctor"]);
    for (const l of site.LOCALES) {
      const html = pageOf(l, "/index.html");
      const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!);
      expect(ids.filter((id, i) => ids.indexOf(id) !== i), `${l.code} repeats an id`).toEqual([]);
      for (const id of site.EXAMPLES) {
        const example = new RegExp(`<section class="example" id="${id}"[\\s\\S]*?</section>`).exec(html)?.[0] ?? "";
        expect(example, `${l.code} ${id}`).toContain(`/media/example-${id}-`);
        expect(example, `${l.code} ${id}`).toContain(site.strings[l.code]![`example.review.${id}`]!);
      }
    }
    for (const id of site.EXAMPLES) expect(site.strings.en![`example.review.${id}`]).toMatch(/^This is a draft\. Check every name, .* against the recording/);
  });

  it("keeps the drafts out of the site until they are switched on", () => {
    if (site.PROFESSIONS.live) return;
    for (const l of site.LOCALES) {
      for (const [page, id] of Object.entries(site.PROFESSIONS.pages)) {
        const p = `/${page}.html`;
        expect(existsSync(join(dist, l.dir, p)), `${l.code}${p} is in the site`).toBe(false);
        const draft = readFileSync(join(draftDist, l.dir, p), "utf8");
        expect(draft, `${l.code}${p}`).toContain('<meta name="robots" content="noindex">');
        expect(draft, `${l.code}${p}`).toContain("Draft for review.");
        expect(draft, `${l.code}${p}`).toContain(site.strings[l.code]![`example.review.${id}`]!);
      }
      for (const file of [`sitemap-${l.code}.xml`, join(l.dir, "llms.txt"), join(l.dir, "index.html"), join(l.dir, "support.html")]) {
        expect(readFileSync(join(draftDist, file), "utf8"), `${file} names a draft`).not.toMatch(/\/(lawyers|doctors)\b/);
      }
    }
  });

  /* ci.yml does not run apps/site/check.mjs, so the wording rule has to hold here too. */
  it("uses no banned word in any string or on any page of ours", () => {
    expect(wording.wordingProblems("x", "HIPAA compliant, 100% accurate meeting minutes")).toHaveLength(5);
    for (const l of site.LOCALES) {
      expect(wording.stringProblems(l.code, site.strings[l.code]!)).toEqual([]);
      for (const p of ["/index.html", "/offline-transcription.html", "/support.html", "/404.html", ...PROFESSION_PAGES]) {
        expect(wording.wordingProblems(`${l.code}${p}`, text(readFileSync(join(draftDist, l.dir, p), "utf8")))).toEqual([]);
      }
    }
  });
});

describe("the home page's one script and where the site sends people", () => {
  it("runs the examples' player on the home page, the reader of our mark on its own page and nothing anywhere else", () => {
    for (const l of site.LOCALES) {
      for (const p of PAGES) {
        const scripts = [...pageOf(l, p).matchAll(/<script(?! type="application\/ld\+json")[^>]*>/g)].map((m) => m[0]);
        const own = p === "/index.html" ? /^<script src="\/demo\.js\?v=[0-9a-f]+" defer>$/ : p === "/ai-mark.html" ? /^<script src="\/mark\.js\?v=[0-9a-f]+" type="module">$/ : null;
        if (own) expect(scripts, `${l.code}${p}`).toEqual([expect.stringMatching(own)]);
        else expect(scripts, `${l.code}${p}`).toEqual([]);
      }
    }
  });

  /* The browser chat is the earlier product: a reader who came for a recorder must not land in it. */
  it("links to the earlier web app from no page", () => {
    for (const l of site.LOCALES) for (const p of PAGES) expect(pageOf(l, p), `${l.code}${p}`).not.toContain(`href="${site.appOrigin}`);
  });

  it("sends every address of the old site to a page that exists", () => {
    const rules = readDist("_redirects").split("\n").filter((line) => line.startsWith("/")).map((line) => line.split(/\s+/));
    expect(rules.length).toBe(7 * site.LOCALES.length);
    for (const [from, to, code] of rules) {
      const page = to!.split("#")[0]!;
      expect(code, from).toBe("301");
      expect(existsSync(join(dist, page.endsWith("/") ? `${page}index.html` : `${page}.html`)), `${from} → ${to}`).toBe(true);
      expect(existsSync(join(dist, `${from}.html`)), `${from} is still a page`).toBe(false);
    }
  });
});

describe("F316 · the stylesheet is direction-agnostic", () => {
  /* No RTL language launches, so nothing would catch a physical margin until Hebrew shipped and the page mirrored wrong. */
  it("lays out with logical properties, not left and right", () => {
    const css = read("apps/site/src/site.css");
    const layout = css.split("\n").filter((line) => /(margin|padding|border|inset)-(left|right)\s*:|(^|\s)(left|right)\s*:/.test(line) && !/border-right: 1\.5px|border-bottom: 1\.5px/.test(line));
    expect(layout, `physical side properties: ${layout.join(" · ")}`).toEqual([]);
    expect(css).not.toMatch(/text-align:\s*(left|right)/);
  });
});

describe("the page set is the one the app links to", () => {
  it("every legal page the app opens exists in every language", () => {
    for (const l of site.LOCALES) {
      for (const p of ["/privacy.html", "/terms.html", "/licenses.html", "/accessibility.html"]) {
        expect(existsSync(join(dist, l.dir, p)), `${l.code}${p}`).toBe(true);
      }
    }
    /* The app links to the English URLs (legalLinks.ts), which stay at the root. */
    expect(read("apps/mobile/src/lib/legalLinks.ts")).toContain('"/privacy"');
  });

  it("publishes the legal texts in English only, and says so on every translated page", () => {
    for (const l of site.LOCALES.slice(1)) {
      const html = pageOf(l, "/privacy.html");
      expect(html, `${l.code}/privacy`).toContain('<article class="prose legal" lang="en" dir="ltr">');
      expect(html).toContain(site.strings[l.code]!["ui.legal.english-only"]!.slice(0, 40));
    }
    expect(pageOf(site.EN, "/privacy.html")).toContain('<article class="prose legal">');
  });
});

describe("the sources the build reads are the ones in the repository", () => {
  it("has a string file per locale and no orphan", () => {
    const files = readdirSync(join(repo, "apps/site/src/i18n")).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")).sort();
    expect(files).toEqual(site.LOCALES.map((l) => l.code).sort());
  });
});
