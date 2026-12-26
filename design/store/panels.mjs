/**
 * The look of the store pictures, for compose.mjs: warm paper, a headline of two lines at most with one green word, one flat
 * icon, and under it the part of the real screen that matters. Each panel sets window.__lines, which compose checks.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const FONTS = join(dirname(fileURLToPath(import.meta.url)), "fonts");
const GREEN = "#13965E";
const INK = "#1B2228";
const INK_2 = "#5F6A73";

export const fileUrl = (p) => pathToFileURL(p).href;
export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/* Plex Sans 700 is not among the TTFs the README lists; fetched once from @fontsource (OFL) */
const BOLD = "IBMPlexSans-Bold.woff2";
export async function ensureFonts() {
  if (existsSync(join(FONTS, BOLD))) return;
  const res = await fetch("https://cdn.jsdelivr.net/npm/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-700-normal.woff2");
  if (!res.ok) throw new Error(`font ${BOLD}: ${res.status}`);
  mkdirSync(FONTS, { recursive: true });
  writeFileSync(join(FONTS, BOLD), Buffer.from(await res.arrayBuffer()));
}

const face = (family, file, weight) => `@font-face{font-family:"${family}";src:url("${fileUrl(join(FONTS, file))}");font-weight:${weight}}`;
const WEIGHTS = { 400: "Regular", 500: "Medium", 600: "SemiBold" };
const fontCss = () =>
  [
    ...["", "JP", "KR", "TC"].flatMap((k) => Object.entries(WEIGHTS).map(([w, name]) => face(`Plex${k}`, `IBMPlexSans${k}-${name}.ttf`, w))),
    face("Plex", BOLD, 700),
    face("PlexMono", "IBMPlexMono-Medium.ttf", 500),
  ].join("\n");

/* Plex Sans JP / KR / TC carry their own Latin, so a CJK panel is set in one family; everything else in Plex Sans. */
const CJK = { ja: "PlexJP", ko: "PlexKR", "zh-Hant": "PlexTC" };
const familyFor = (locale) => (CJK[locale] ? `"${CJK[locale]}","Plex"` : '"Plex","PlexJP"');
/* Japanese and Chinese have no spaces, so a long sentence breaks mid-word; each sentence is kept whole while it fits the line */
const phrased = (locale, text) =>
  locale === "ja" || locale === "zh-Hant"
    ? text
        .split(/(?<=[。！？、，])/)
        .map((p) => `<span style="display:inline-block">${esc(p)}</span>`)
        .join("")
    : esc(text);
const breakCss = (locale) =>
  locale === "ko" ? "word-break:keep-all;" : locale === "ja" ? "line-break:strict;word-break:auto-phrase;" : locale === "zh-Hant" ? "line-break:strict;word-break:normal;" : "hyphens:none;";

/* the one word the eye lands on is the listing entry's `accent`; a word the headline does not contain just stays plain */
const accented = (html, accent) => {
  const word = esc(accent ?? "");
  const at = word ? html.indexOf(word) : -1;
  return at < 0 ? html : `${html.slice(0, at)}<span class="acc">${word}</span>${html.slice(at + word.length)}`;
};

/* The part of each phone screen that matters, as fractions of the capture's height. A tablet's own bar of other apps stays out. */
const REGION = {
  ios: { dictation: [0.09, 0.9], proof: [0.061, 0.73], ask: [0.09, 0.9], transcript: [0.09, 0.9], folders: [0.09, 0.9], consent: [0.3, 1] },
  android: { dictation: [0.095, 0.9], proof: [0.035, 0.8], ask: [0.09, 0.9], transcript: [0.095, 0.9], folders: [0.06, 0.9], consent: [0.3, 1] },
  "android-tablet": { dictation: [0.045, 0.9], proof: [0.045, 0.6], ask: [0.045, 0.7], transcript: [0.045, 0.7], folders: [0.045, 0.7], consent: [0.045, 0.7] },
};

const ICONS = {
  dictation: `<rect x="8.5" y="2" width="7" height="12.5" rx="3.5" fill="#fff"/><path d="M5 11.5a7 7 0 0 0 14 0M12 18.5V22M8.5 22h7" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  proof: `<path fill="#fff" d="M12 2 4 5.2v6.1c0 5 3.4 9.4 8 10.7 4.6-1.3 8-5.7 8-10.7V5.2z"/><path d="m8.4 12.2 2.5 2.5 4.8-5" stroke="${GREEN}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  ask: `<path fill="#fff" d="M6 2h8.5L20 7.5V22H6z"/><path d="M9 12h8M9 15.5h8M9 19h5" stroke="${GREEN}" stroke-width="1.6" stroke-linecap="round"/>`,
  transcript: `<path fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round" d="M8 4.5v15L19.5 12z"/>`,
  folders: `<path fill="#fff" d="M2.5 6.5A2.5 2.5 0 0 1 5 4h4.2l2.4 2.6H19a2.5 2.5 0 0 1 2.5 2.5v8.4A2.5 2.5 0 0 1 19 20H5a2.5 2.5 0 0 1-2.5-2.5z"/>`,
  consent: `<circle cx="8.5" cy="8" r="3.6" fill="#fff"/><circle cx="16.8" cy="9" r="2.8" fill="#fff"/><path fill="#fff" d="M1.8 20c0-4 2.9-6.6 6.7-6.6s6.7 2.6 6.7 6.6zM16.4 20h5.8c0-3.6-2.2-6-5.4-6-.9 0-1.7.2-2.4.5 1.3 1.4 2 3.3 2 5.5z"/>`,
};

/* The headline steps down until it fits two lines (to 68% at most), then the screen takes all the room left under the copy. */
const layout = ({ w, h, maxW, gap, bottom }) => `<script>
document.fonts.ready.then(()=>{
  const h=document.getElementById('h'),s=document.getElementById('s'),copy=document.getElementById('copy'),card=document.getElementById('card');
  const fs0=parseFloat(getComputedStyle(h).fontSize);let fs=fs0;
  const lines=()=>Math.round(h.offsetHeight/(fs*1.08));
  const split=()=>[...h.querySelectorAll('span[style*=inline-block]')].some((c)=>c.offsetHeight>fs*1.08*1.5);
  while((lines()>2||split())&&fs>fs0*0.68){fs=Math.round(fs*0.96);h.style.fontSize=fs+'px'}
  const cw=+card.dataset.w,ch=+card.dataset.h,top=copy.getBoundingClientRect().bottom+${gap},avail=${h}-${bottom}-top;
  const k=Math.min(${maxW}/cw,avail/ch),win=card.firstElementChild,img=win.firstElementChild;
  img.style.width=(cw*k)+'px';img.style.marginTop=(-card.dataset.y0*k)+'px';
  win.style.width=(cw*k)+'px';win.style.height=(ch*k)+'px';
  card.style.top=(top+Math.max(0,(avail-ch*k)/2))+'px';card.style.left=((${w}-card.offsetWidth)/2)+'px';
  const c=copy.getBoundingClientRect();
  window.__lines={h:lines(),s:Math.round(s.offsetHeight/parseFloat(getComputedStyle(s).lineHeight)),overflow:h.scrollWidth>h.clientWidth+1||s.scrollWidth>s.clientWidth+1||c.left<0||c.right>${w}||c.bottom>${h},warn:k<0.5?['screen shown at '+Math.round(k*100)+'%']:[]};
});
</script>`;

export function panel({ set, locale, screen, headline, subline, accent, image, imgW, imgH, src }) {
  const { w, h } = set;
  /* one type scale per set: the 6.9" panel's sizes, bounded by the shorter side of the panel */
  const U = set.tablet ? (h / 2868) * 1.12 : Math.min(w / 1320, h / 2868);
  const px = (n) => `${Math.round(n * U)}px`;
  const cjk = locale in CJK;
  const copyW = set.tablet ? Math.round(w * 0.8) : w - Math.round(180 * U);
  const [from, to] = REGION[src]?.[screen] ?? [0, 1];
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontCss()}
html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden}*{box-sizing:border-box}
body{background:radial-gradient(80% 40% at 50% 0%,#FFFBF5,rgba(255,251,245,0) 70%),radial-gradient(70% 40% at 50% 100%,#EADFCF,rgba(234,223,207,0) 70%),#F4EEE5}
h1,p{text-wrap:balance;${breakCss(locale)}}
#copy{position:absolute;left:${(w - copyW) / 2}px;width:${copyW}px;top:${px(150)};text-align:center;font-family:${familyFor(locale)}}
.ico{display:inline-flex;width:${px(150)};height:${px(150)};border-radius:${px(44)};background:${GREEN};align-items:center;justify-content:center;box-shadow:0 ${px(18)} ${px(40)} rgba(19,150,94,.28)}
.ico svg{width:${px(84)};height:${px(84)}}
h1{margin:${px(52)} 0 0;font-weight:600;font-size:${px(cjk ? 112 : 124)};line-height:1.08;letter-spacing:${cjk ? 0 : -0.03}em;color:${INK}}
.acc{color:${GREEN}}
p{margin:${px(34)} 0 0;font-weight:400;font-size:${px(54)};line-height:1.35;color:${INK_2}}
#card{position:absolute;padding:${px(22)};border-radius:${px(78)};background:#fff;box-shadow:0 2px 0 rgba(0,0,0,.04),0 ${px(50)} ${px(120)} rgba(80,60,30,.22)}
.win{overflow:hidden;border-radius:${px(58)};background:#F4F6F8}.win img{display:block}
</style></head><body>
<div id="copy"><div class="ico"><svg viewBox="0 0 24 24">${ICONS[screen]}</svg></div><h1 id="h">${accented(phrased(locale, headline), accent)}</h1><p id="s">${phrased(locale, subline)}</p></div>
<div id="card" data-w="${imgW}" data-h="${Math.round((to - from) * imgH)}" data-y0="${Math.round(from * imgH)}"><div class="win"><img src="${fileUrl(image)}"></div></div>
${layout({ w, h, maxW: set.tablet ? w * 0.86 : w - Math.round(180 * U), gap: Math.round(80 * U), bottom: Math.round(100 * U) })}</body></html>`;
}

/* Play's feature graphic, 1024×500: the icon, the name, and the short description as the line. */
export function feature({ locale, text, sealLabel, icon }) {
  const small = locale === "ja" || locale === "zh-Hant";
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontCss()}
html,body{margin:0;width:1024px;height:500px;overflow:hidden}
.g{position:relative;width:1024px;height:500px;overflow:hidden;background:radial-gradient(70% 90% at 22% 50%,#FFFBF5,#F1E9DD 70%);font-family:${familyFor(locale)}}
img{position:absolute;left:130px;top:132px;width:236px;height:236px;border-radius:52px;box-shadow:0 30px 70px rgba(80,60,30,.3)}
.t{position:absolute;left:480px;right:50px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center}
.eb{display:flex;align-items:center;gap:10px;font-family:"PlexMono",${familyFor(locale)};font-weight:500;font-size:18px;letter-spacing:.2em;color:${GREEN}}
.n{font:700 100px/1 Plex;letter-spacing:-.03em;color:${INK};margin-top:10px}
.d{font-size:${small ? 25 : 27}px;line-height:1.3;color:${INK_2};margin-top:14px;text-wrap:balance;${breakCss(locale)}}
</style></head><body><div class="g"><img src="${fileUrl(icon)}"><div class="t">
<div class="eb"><svg width="22" height="22" viewBox="0 0 28 28" fill="none"><circle cx="14" cy="14" r="11" stroke="${GREEN}" stroke-width="2.4"/><circle cx="14" cy="14" r="3" fill="${GREEN}"/></svg><span>${esc(sealLabel)}</span></div>
<div class="n">Inborn</div><div class="d">${phrased(locale, text)}</div></div></div></body></html>`;
}
