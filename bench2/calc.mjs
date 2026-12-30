// solve("... 36,500 × 8% × 5 / 365") -> "40" ; solve("12 June 2026 + 4 days") -> "16 June 2026 (Tuesday)" ; solve("1 March 2028 to 5 March 2028") -> "4 days (5 counting both ends)" ; null when it is no sum
const MON = "january february march april may june july august september october november december".split(" ");
const DAY = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
const D1 = String.raw`(?:(\d{1,2})(?:st|nd|rd|th)?\s+(${MON.join("|")}),?\s+(\d{4})|(${MON.join("|")})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})|(\d{4})-(\d\d)-(\d\d))`;
const T = String.raw`(?:,?\s*(?:at\s+)?(\d{1,2})(?::(\d\d))?\s*(am|pm|a\.m\.|p\.m\.)?)?`;
const when = (g) => { let [d, mo, y, mo2, d2, y2, iy, im, id, h, mi, ap] = g; let D = d ?? d2 ?? id, M = mo ?? mo2, Y = y ?? y2 ?? iy; M = M ? MON.indexOf(M.toLowerCase()) : +im - 1; let H = h ? +h : null; if (H != null && ap) { const p = /^p/i.test(ap); if (p && H < 12) H += 12; if (!p && H === 12) H = 0; } return { t: Date.UTC(+Y, M, +D, H ?? 0, +(mi ?? 0)), timed: H != null && (ap != null || mi != null) }; };
const show = (t, timed) => { const d = new Date(t); return `${d.getUTCDate()} ${MON[d.getUTCMonth()][0].toUpperCase() + MON[d.getUTCMonth()].slice(1)} ${d.getUTCFullYear()}${timed ? ` ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}` : ""} (${DAY[d.getUTCDay()]})`; };
const nice = (n) => { const r = Math.round((n + Number.EPSILON) * 100) / 100; return r.toLocaleString("en-US", { maximumFractionDigits: 2 }); };
// a date without a year takes the year written next to it; with none at all the day count still holds, and the weekday is left out
export function solve(raw) {
  const M = MON.join("|"), known = raw.match(/\b(?:19|20)\d\d\b(?!.*\b(?:19|20)\d\d\b)/)?.[0], y = known ?? "2027";
  const full = raw.replace(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${M})\\b(?!,?\\s+\\d{4})`, "gi"), `$1 $2 ${y}`).replace(new RegExp(`(?<!\\d\\s)\\b(${M})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!,?\\s+\\d{4})(?!\\d)`, "gi"), `$1 $2, ${y}`);
  const v = sum(full); return known || v == null ? v : v.replace(/ 2027( \d\d:\d\d)? \(\w+day\)/, "$1");
}
function sum(raw) {
  const s = raw.replace(/\s*\[[\d,\s]+\]/g, "").replace(/\*\*|`/g, "").trim();
  let g = s.match(new RegExp(D1 + T + String.raw`\s*(?:to|until|→|->|–|through|minus|-)\s*` + D1 + T + "$", "i"));
  if (g) { const a = when(g.slice(1, 13)), b = when(g.slice(13, 25)); let ms = b.t - a.t; const back = ms < 0; ms = Math.abs(ms);
    if (a.timed && b.timed) { const h = Math.floor(ms / 36e5), mi = Math.round((ms % 36e5) / 6e4); return `${h} hours${mi ? ` ${mi} minutes` : ""}${back ? ", the second is EARLIER" : ""}`; }
    const n = Math.round(ms / 864e5); return `${n} days${back ? ", the second is EARLIER" : n ? ` (${n + 1} counting both ends)` : ""}`; }
  g = s.match(new RegExp(D1 + T + String.raw`\s*([+\-−]|plus|minus)\s*(\d+)\s*(calendar\s+)?(days?|weeks?|hours?|months?)$`, "i"));
  if (g) { const a = when(g.slice(1, 13)), sign = /[+p]/i.test(g[13][0]) && !/minus/i.test(g[13]) ? 1 : -1, n = +g[14] * sign, u = g[16].toLowerCase(); let t = a.t; if (u[0] === "d") t += n * 864e5; else if (u[0] === "w") t += n * 7 * 864e5; else if (u[0] === "h") t += n * 36e5; else { const d = new Date(t); const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(day, last)); t = d.getTime(); } return show(t, a.timed || u[0] === "h"); }
  g = s.match(new RegExp(D1 + T + String.raw`\s*(?:\+|plus)\s*(\d+)\s*(?:business|working|week)\s*-?days?$`, "i"));
  if (g) { let t = when(g.slice(1, 13)).t; for (let n = +g[13]; n > 0; ) { t += 864e5; if (![0, 6].includes(new Date(t).getUTCDay())) n--; } return `${show(t, false)}, not counting public holidays`; }
  // the longest tail that is a sum of numbers
  let e = s.replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/[×✕]|(?<=\d\s*)x(?=\s*[\d$€£])/g, "*").replace(/÷/g, "/").replace(/−|–/g, "-").replace(/\\times/g, "*").replace(/\\div/g, "/").replace(/\bpercent\b/gi, "%").replace(/\bof\b/gi, "*").replace(/\bplus\b/gi, "+").replace(/\bminus\b/gi, "-").replace(/[$€£¥₪]/g, "").replace(/(\d\s*%?)\s+[a-z]+(?=\s*(?:[+\-*/]|x\s*\d))/gi, "$1").replace(/(?<=\d\s*)x(?=\s*\d)/gi, "*").replace(/\b(?:USD|EUR|VC|crowns?|dollars?|euros?|pounds?|days?|months?|hours?|weeks?|people|persons?|each|units?|instalments?|per)\b/gi, " ");
  g = e.match(/(?:[\d.]+\s*%?|[()]|[+\-*/])(?:\s*(?:[\d.]+\s*%?|[()]|[+\-*/]))*\s*$/); if (!g) return null; e = g[0].trim();
  while (e && !/^[\d(]/.test(e)) e = e.slice(1).trim(); if (!/\d\s*%?\s*\)?\s*[+\-*/]\s*\(?\s*[\d.]/.test(e)) return null;
  e = e.replace(/([\d.]+)\s*%/g, "($1/100)"); if (!/^[\d.+\-*/() ]+$/.test(e)) return null;
  try { const v = Function(`"use strict";return(${e})`)(); return Number.isFinite(v) ? nice(v) : null; } catch { return null; }
}
if (process.argv[1]?.endsWith("calc.mjs")) for (const [q, a] of [["Interest: 36,500 × 8% × 5 ÷ 365", "40"], ["$480 x 2%", "9.6"], ["Refund VC 6,000 - VC 1,200", "4,800"], ["the total is 220 + 570 + 48", "838"], ["Due: 12 June 2026 + 4 days", "16 June 2026 (Tuesday)"], ["June 16, 2026 10:35 am to June 18, 2026 10:30 am", "47 hours 55 minutes"], ["1 March 2028 to 5 March 2028", "4 days (5 counting both ends)"], ["14 July 2026 to 13 July 2026", "1 days, the second is EARLIER"], ["15% of (4,020 - 220)", "570"], ["The fee", null], ["Total rent per month 3", null], ["31 January 2027 + 1 month", "28 February 2027 (Sunday)"], ["2 shifts x 300 crowns", "600"], ["10 July to 12 July", "2 days (3 counting both ends)"], ["8 July + 14 days", "22 July"], ["June 10 to June 16, 2038", "6 days (7 counting both ends)"], ["Friday 3 January 2031 + 5 working days", "10 January 2031 (Friday), not counting public holidays"], ["12 June 2031 4:00 pm to 12 June 2031 17:00", "1 hours"]]) console.log(solve(q) === a ? "ok " : "BAD", q, "=>", solve(q));
