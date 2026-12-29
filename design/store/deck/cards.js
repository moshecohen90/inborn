// The eight pictures and the feature graphic. Each one: a headline, where a passage came from, and the page where it stands.
const v = copy.words.voice;
const spoken = (n) => voice.lines[n - 1];
/* Japanese and Chinese put no space between sentences. */
const gap = locale === "ja" || locale === "zh-Hant" ? "" : " ";
/** Where the two lines of a headline end; the larger signs of one language push what stands below it down. */
const HEAD = 70 + 2 * type.lead * type.size;
/** The title of the dictation on its page; the first word alone may be the name of a form as well. */
const TITLE = [copy.words.title ?? voice.title, voice.title.slice(0, 12)];
const CARDS = {
  dictation() {
    const c = card("navy");
    c.title();
    const [at, half] = wide ? [492, 92] : [508, 98];
    const cy = Math.max(at, HEAD + 54 + half);
    const sheet = cy + (wide ? 284 : 298);
    const [a, b] = v.noteAt;
    const { x } = c.trace(0, 52, { cy, half, lit: [a, b] });
    c.text(`${spoken(v.note - 1)}<br><b>${spoken(v.note)}</b>${gap}${spoken(v.note + 1)}`, M, cy + half + 32, 42, { lead: 1.38, w: SW, cls: "fade" });
    const line = rows("dictation", spoken(v.note), { from: wide ? 860 : 1000 });
    const first = seen("dictation", TITLE);
    const view = { ...COLUMN, from: first[0][1] - 40, y: sheet };
    const p = c.leaf("dictation", { ...view, y: settle("dictation", view) });
    const [l0, l1] = span(line).map(p.y);
    p.veil([[l0, l1]], 0.24);
    c.tie(x(a) - 5, cy - half, cy + half + 20, [l0, l1]);
  },
  cloud() {
    const c = card("green");
    c.title();
    const [cy, sheet] = [540, 763];
    const [nothing] = seen("proof", [copy.words.nothing.replace(/[:：].*/, ""), copy.words.nothing.slice(0, 9)]);
    const [since] = shots.proof.lines.filter((l) => l.b[1] > nothing[1] + nothing[3] && /\d/.test(l.t));
    const days = Number(since.t.match(/\d+/g).at(-1));
    const [up, down] = wide ? [45, 32] : [57, 46];
    /* The button further down is taller than its words: the edge of the card falls above or below it. */
    for (const l of shots.proof.lines) if (l.b[1] > since.b[1] + 100 && l.b[0] > shots.proof.w * 0.2 && l.b[2] > 100) l.b = [l.b[0], l.b[1] - 56, l.b[2], l.b[3] + 112];
    const view = { ...COLUMN, from: nothing[1] - up - 37, y: sheet };
    const p = c.leaf("proof", { ...view, y: settle("proof", view) });
    const band = [nothing[1] - up, since.b[1] + since.b[3] + down].map(p.y);
    p.veil([band]);
    c.path(Array.from({ length: days + 1 }, (_, i) => `M${M + 1 + (i * (SW - 46)) / days} ${cy + 18}v16`).join(""), 2, "--ink", 0.5);
    c.text(copy.label, M - 2, cy + 62, 56, { color: "--ink" });
    c.tie(W, cy, cy, band);
  },
  change() {
    const c = card("oxblood");
    c.title();
    const [at, half] = wide ? [560, 142] : [584, 158];
    const cy = Math.max(at, HEAD + 56 + half);
    const [t0, t1] = v.window;
    const last = v.words.at(-1);
    const from = last[0] - 0.06;
    const { x } = c.trace(t0, t1, { cy, half, lit: [from, t1] });
    /* The words stand under their own sound, in one size; one longer than its sound begins earlier, so that the line stays clear of it. */
    const words = v.words.map(([t, w], i) => [t, i === v.words.length - 1 ? `<b>${w}</b>` : w]);
    let size = 66;
    let said = [];
    for (; size > 40; size -= 2) {
      said.forEach((e) => e.remove());
      let next = W - 24;
      said = words.map(([t, w]) => [t, c.text(w, 0, cy + half + 24, size, { lead: 1.12 })]).reverse().map(([t, e], i) => {
        const w = e.getBoundingClientRect().width;
        const left = i ? Math.min(x(t) + 6, next - w) : x(t) + 6;
        const over = i ? 0 : left + w - next;
        e.style.left = `${left}px`;
        next = (i ? left : x(from) - 5) - size * 0.4;
        e.fits = left >= M - 4 && over <= 0;
        return e;
      });
      if (said.every((e) => e.fits)) break;
    }
    const low = Math.max(...said.map((e) => e.getBoundingClientRect().bottom));
    const sheet = low + (wide ? 92 : 118);
    const sentence = seen("fixed", [copy.words.kept]);
    const asSaid = seen("fixed", [spoken(v.change), copy.words.said], { from: sentence[0][1] + 60 });
    const opening = seen("fixed", [spoken(v.change).slice(0, locale === "ja" || locale === "zh-Hant" || locale === "ko" ? 3 : 14)], { from: sentence[0][1] - 150 });
    const band = [opening[0][1] - 20, span(asSaid)[1]];
    /* A little of the page above the passage, from between two paragraphs. */
    const start = [18, 14, 10].map((air) => clean("fixed", band[0] - (wide ? 170 : 236), 1, air)).find((q) => q < band[0] - 40) ?? band[0];
    const view = { ...COLUMN, from: start, y: sheet, pad: 14 };
    const p = c.leaf("fixed", { ...view, y: settle("fixed", view) });
    const on = band.map(p.y);
    p.veil([on]);
    c.tie(x(from) - 5, cy - half, p.top - 44, on);
  },
  forms() {
    const c = card("navy");
    c.title();
    const group = rows("forms", copy.words.law)[0];
    const second = rows("forms", copy.words.medicine)[0];
    const first = rows("forms", copy.words.form, { from: group[1] })[0];
    const lines = inBox("forms");
    const next = lines.filter((l) => l.b[1] > first[1] + first[3]).map((l) => l.b);
    const end = next.slice(0, 1 + next.findIndex((q, i) => i === next.length - 1 || next[i + 1][1] - q[1] - q[3] > 34));
    const head = lines.filter((l) => l.b[1] < group[1] - 30).at(-1).b;
    const right = Math.min(wide ? 420 : 150, shots.forms.w - Math.max(...[first, ...end].map((b) => b[0] + b[2])) - 48);
    const k = SW / (shots.forms.w - BOX.left - right);
    const [from, to] = [head[1] - 22, second[1] - 26];
    const sheet = H - Math.round((to - from) * k) - 34;
    const p = c.leaf("forms", { left: BOX.left, right, from, to, y: sheet, pad: 24, page: WHITE });
    const band = [first[1] - 18, Math.max(...end.map((b) => b[1] + b[3])) + 16].map(p.y);
    p.veil([band]);
    const top = HEAD + 74;
    const row = 68;
    const n = Math.floor((sheet - 40 - top) / row);
    const t = c.text(voice.lines.join(gap), M, top, 50, { lead: row / 50, w: W - M - 56, cls: "run" });
    t.style.height = `${n * row}px`;
    t.style.overflow = "hidden";
    /* The last lines step back one by one, each of them whole. */
    t.style.webkitMask = `linear-gradient(${Array.from({ length: n }, (_, i) => { const o = Math.min(1, (n - i) / 4); return `rgb(0 0 0/${o}) ${i * row}px ${(i + 1) * row}px`; }).join(",")})`;
    c.tie(SPINE, top + 8, top + 8, band);
  },
  hear() {
    const c = card("green");
    c.title();
    const bar = shots.transcript.lines.find((l) => /\d:\d\d\s*\/\s*\d:\d\d/.test(l.t))?.b ?? c.warn("transcript: no player") ?? [0, 369, 0, 0];
    const [now, all] = shots.transcript.lines.find((l) => /\d:\d\d\s*\/\s*\d:\d\d/.test(l.t)).t.match(/\d:\d\d/g).map((q) => q.split(":").reduce((m, n) => m * 60 + Number(n), 0));
    const sheet = wide ? 470 : 486;
    const view = { ...COLUMN, from: bar[1] - (wide ? 104 : 140), y: sheet };
    const p = c.leaf("transcript", { ...view, y: settle("transcript", view) });
    /* A scrolled page may show half a line under the bar: it goes, down to the next time. */
    const tabs = Math.max(...shots.transcript.lines.filter((l) => Math.abs(l.b[1] - bar[1] - 118) < 20).map((l) => l.b[1] + l.b[3]));
    const half = shots.transcript.lines.find((l) => l.b[1] > tabs && l.b[1] < tabs + 60);
    const next = shots.transcript.lines.filter((l) => /^\d:\d\d$/.test(l.t.trim()) && l.b[1] > tabs).sort((a, b) => a.b[1] - b.b[1])[0];
    if (!wide && half) c.el("", "", { position: "absolute", left: 0, top: p.y(half.b[1]) - p.top, width: SW, height: (next.b[1] - 20 - half.b[1]) * p.k, background: "var(--page)" }, p.el);
    const line = rows("transcript", spoken(v.change));
    const on = span(line, 14, 14).map(p.y);
    const player = [bar[1] - (wide ? 104 : 124), bar[1] + bar[3] + (wide ? 26 : 34)].map(p.y);
    p.veil([[p.top, player[1]], on]);
    const [w0, w1] = wide ? [288, 1312] : [226, 864];
    const x = p.x(w0 + ((w1 - w0) * now) / all);
    c.tie(x, p.y(bar[1] - (wide ? 8 : 12)), p.top - 44, on);
  },
  paper() {
    const c = card("oxblood");
    c.title();
    const q = copy.words.quote;
    const cut = q.slice(0, Math.max(6, Math.ceil(q.length * 0.6)));
    const sheetOf = letter();
    const start = seen("letter", [q, cut, q.slice(0, 8)])[0];
    const inLetter = [start, ...rows("letter", q.slice(-14), { from: start[1] - 10, quiet: true }).filter((b) => b[1] < start[1] + 120)];
    const quotes = seen("ask", [q, cut, q.slice(0, 8)], { last: true });
    const question = seen("ask", [copy.words.answer].flat());
    const lines = inBox("ask");
    const caps = lines.filter((l) => l.b[1] < question[0][1] - 10).at(-1).b;
    const up = lines.filter((l) => l.b[1] < question[0][1] - 10 && l.b[1] > caps[1] - 60)[0].b;
    const foot = lines.filter((l) => l.b[1] > quotes[0][1] + 40 && l.b[1] < 2300).at(-1)?.b ?? quotes[0];
    const from = up[1] - 34;
    const to = Math.min(foot[1] + foot[3] + (wide ? 18 : 30), 2310);
    const k = SW / (shots.ask.w - BOX.left - BOX.right);
    const sheet = Math.max(H - Math.round((to - from) * k), wide ? 860 : 940);
    const top = HEAD + 56;
    const side = sheetOf.edge - (wide ? 84 : 56);
    const kp = SW / (sheetOf.w - side);
    const mid = (inLetter[0][1] + inLetter.at(-1)[1] + inLetter.at(-1)[3]) / 2;
    const high = sheet - 60 - top;
    /* A line that runs past the edge of the card above the passage goes, with its paragraph. */
    const past = sheetOf.lines.filter((l) => l.b[0] + l.b[2] > sheetOf.w - 6 && l.b[1] + l.b[3] < inLetter[0][1]).map((l) => l.b[1] + l.b[3]);
    const above = clean("letter", mid - (high * 0.6) / kp);
    const from1 = Math.max(...past) > above ? clean("letter", Math.max(...past), 1, 24) : above;
    const to1 = clean("letter", from1 + high / kp, -1);
    const tall = (to1 - from1) * kp;
    const at = top + (high - tall) / 2;
    const l = c.leaf("letter", { left: side, from: from1, y: at, bottom: at + tall });
    l.veil([span(inLetter, 8, 8).map(l.y)], 0.3);
    const p = c.leaf("ask", { ...BOX, from, to, y: sheet, page: WHITE });
    const on = span(quotes, 12, 12).map(p.y);
    p.veil([on], 0.3);
    c.path(`M${l.x(inLetter[0][0]) - 12} ${l.y(mid)}H${SPINE}V${on[0]}`, 4);
    c.path(`M${SPINE} ${on[0]}V${on[1]}`, 16);
  },
  folders() {
    const c = card("navy");
    c.title();
    const chip = seen("folder-list", [copy.words.client], { last: false });
    const at = shots["folder-list"].lines.filter((l) => flat(l.t).includes(flat(copy.words.client)));
    const row = at.map((l) => l.b).filter((b) => b[1] > (wide ? 1000 : 600))[0] ?? chip[0];
    const top = HEAD + 70;
    const high = 210;
    const turn = top + high + 58;
    const sheet = turn + 50;
    const view = { ...COLUMN, from: row[1] - (wide ? 56 : 72), y: sheet };
    const p = c.leaf("folder-list", { ...view, y: settle("folder-list", view, 24) });
    const on = [row[1] - (wide ? 22 : 30), row[1] + row[3] + (wide ? 22 : 30)].map(p.y);
    p.veil([on], 0.24);
    const mid = M + 485;
    const [w, tall] = [214, high + 46];
    c.trace(8, 24, { cy: top + high / 2, half: high * 0.42, from: M, to: mid - w / 2 - 40 });
    c.trace(40, 60, { cy: top + high / 2, half: high * 0.42, from: mid + w / 2 + 40, to: W });
    /* The letter as it was photographed, without the table under it. */
    const y = top + high / 2 - tall / 2;
    c.leaf("photo", { from: 124, x: mid - w / 2, w, left: 126, right: 110, y, bottom: y + tall });
    c.path([M + 140, mid, mid + 337].map((x) => `M${x} ${turn - 22}V${turn}`).join(""), 4);
    c.path(`M${mid + 339} ${turn}H${SPINE}V${on[0]}`, 4);
    c.path(`M${SPINE} ${on[0]}V${on[1]}`, 16);
  },
  consent() {
    const c = card("green");
    c.title();
    const title = seen("consent", [copy.words.asked, copy.words.asked.slice(0, 8)])[0];
    const go = seen("consent", [copy.words.agreed, copy.words.agreed.slice(0, 8)], { from: title[1] })[0];
    const cancel = seen("consent", [copy.words.cancel], { from: go[1] })[0];
    const [from, to] = [title[1] - 20, cancel[1] + cancel[3] + (wide ? 22 : 50)];
    const k = SW / (shots.consent.w - BOX.left - BOX.right);
    const sheet = H - Math.round((to - from) * k) - (wide ? 40 : 60);
    const p = c.leaf("consent", { ...BOX, from, to, y: sheet, pad: 28, page: WHITE });
    const on = [go[1] - (wide ? 28 : 40), go[1] + go[3] + (wide ? 28 : 40)].map(p.y);
    p.veil([on]);
    const cy = (HEAD + sheet) / 2 - 6;
    const x = M + SW * 0.4;
    c.path(`M${M} ${cy}H${x - 10}`, 2.4, "--ink", 0.62);
    c.trace(9, 24, { cy, half: 220, from: x + 10, to: W, lit: [0, 99] });
    c.tie(x, cy - 220, sheet - 44, on);
  },
  feature() {
    const c = card("navy");
    const lines = copy.headline.split("\n");
    const left = 52;
    const page = 604;
    const t = c.title(copy.headline, 60, left - 2, 52);
    const fit = page - 60 - left;
    const size = Math.min(60 * (type.size / 137) * 1.1, (60 * fit) / t.getBoundingClientRect().width);
    t.style.fontSize = `${size}px`;
    const under = 52 + lines.length * type.lead * size + 18;
    c.text(copy.sub, left, under, 25, { lead: 1.36, w: fit - 10, cls: "run even", color: "--ink" });
    const [a, b] = v.noteAt;
    const [cy, half] = [392, 54];
    const { x } = c.trace(0, 26, { cy, half, from: left, to: page - 40, lit: [a, b], pitch: 4 });
    const line = rows("dictation", spoken(v.note), { from: wide ? 860 : 1000 });
    const first = seen("dictation", TITLE);
    const w = W - page;
    const k = w / 1080;
    const view = { from: first[0][1] - 40, x: page, w, y: 56 };
    const p = c.leaf("dictation", { ...view, y: settle("dictation", view) });
    const on = span(line).map(p.y);
    p.veil([on], 0.24);
    const spine = page - 20;
    c.path(`M${x(a) - 3} ${cy + half}V${cy + half + 18}H${spine}V${on[0]}`, 2.5);
    c.path(`M${spine} ${on[0]}V${on[1]}`, 9);
  },
};
