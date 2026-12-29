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
    const [nothing] = seen("proof", [copy.words.nothing.replace(/[:：].*/, ""), copy.words.nothing.slice(0, 9)]);
    const [since] = shots.proof.lines.filter((l) => l.b[1] > nothing[1] + nothing[3] && /\d/.test(l.t));
    const [up, down] = wide ? [45, 32] : [57, 46];
    /* The button further down is taller than its words: the edge of the card falls above or below it. */
    for (const l of shots.proof.lines) if (l.b[1] > since.b[1] + 100 && l.b[0] > shots.proof.w * 0.2 && l.b[2] > 100) l.b = [l.b[0], l.b[1] - 56, l.b[2], l.b[3] + 112];
    const r = wide ? 300 : 330;
    const cy = HEAD + 56 + r * 1.16;
    const cx = W / 2 + 14;
    const view = { ...COLUMN, from: nothing[1] - up - 37, y: Math.round(cy + r * 1.16 + 64) };
    const p = c.leaf("proof", { ...view, y: settle("proof", view) });
    const band = [nothing[1] - up, since.b[1] + since.b[3] + down].map(p.y);
    p.veil([band]);
    /* The letter as it was photographed and the voice, both inside the closed ring of the app's mark. */
    const high = r * 1.18;
    const w = high * 0.72;
    c.trace(8, 24, { cy, half: r * 0.42, from: cx - r * 0.84, to: cx + r * 0.84 });
    c.leaf("photo", { from: 124, x: cx - w / 2, w, left: 126, right: 110, y: cy - high / 2, bottom: cy + high / 2 });
    const { outer } = c.seal(cx, cy, r);
    c.tie(cx - outer, cy, cy, band);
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
    const fill = v.fill.map(([no, phrase]) => ({ phrase, t: voice.times[no - 1] }));
    const half = wide ? 74 : 84;
    const cy = HEAD + 46 + half;
    const { x } = c.trace(0, voice.times.at(-1)[1] + 0.4, { cy, half, to: W - 40, lit: fill.map((f) => f.t) });
    /* What was said there, under its own sound, as large as the three go side by side. */
    const under = cy + half + 20;
    let size = 50;
    let said = [];
    for (; size > 30; size -= 2) {
      said.forEach((e) => e.remove());
      said = fill.map((f) => c.text(`<b>${f.phrase}</b>`, 0, under, size));
      if (said.reduce((sum, e) => sum + e.getBoundingClientRect().width, 0) + size * 1.4 <= W - M - 40) break;
    }
    const wides = said.map((e) => e.getBoundingClientRect().width);
    const lefts = fill.map((f, i) => (x(f.t[0]) + x(f.t[1]) - wides[i]) / 2);
    for (let i = 0; i < 3; i++) lefts[i] = Math.max(lefts[i], i ? lefts[i - 1] + wides[i - 1] + size * 0.7 : M);
    for (let i = 2; i >= 0; i--) lefts[i] = Math.min(lefts[i], (i < 2 ? lefts[i + 1] - size * 0.7 : W - 40) - wides[i]);
    said.forEach((e, i) => { e.style.left = `${lefts[i]}px`; });
    const rail = under + size + 46;
    const tab = rail + 46;
    const high = 74;
    /* As large as the three names stand side by side. */
    let at = W + 1;
    for (let px = 34, tabs = []; px > 20 && at > W - M + 10; px -= 1) {
      tabs.forEach((e) => e.remove());
      at = M;
      tabs = [copy.words.form, copy.words.update, copy.words.clean].map((name, i) => {
        const e = c.el(`tab ${i ? "" : "on"}`, name, { left: at, top: tab, height: high + 14, fontSize: px, lineHeight: `${high}px`, padding: `0 ${px - 4}px` });
        at += e.getBoundingClientRect().width + 10;
        return e;
      });
    }
    if (at > W) c.warn("the names of the forms run off the card");
    /* The whole page, to its own last line: a finished document is told by its shape before it is read. */
    let marks;
    for (let pt = 2.7; ; pt -= 0.05) {
      const page = c.sheet({ x: M, y: tab + high, w: W - 2 * M, pt, margin: 20, bottom: null });
      if (page.bottom <= H - 60 || pt < 1.6) {
        marks = fill.map((f) => page.mark(f.phrase));
        break;
      }
      page.remove();
    }
    c.path(lefts.map((l, i) => `M${l + wides[i] / 2} ${under + size + 12}V${rail}`).join(""), 4);
    c.path(`M${lefts[2] + wides[2] / 2 + 2} ${rail}H${SPINE}V${marks.at(-1)[1]}`, 4);
    for (const [a, b] of marks) c.path(`M${SPINE} ${a - 6}V${b + 6}`, 16);
  },
  hear() {
    const c = card("green");
    c.title();
    const line = rows("transcript", spoken(v.change));
    /* The passage the sentence stands in, from its time on, and as much of the next one as leaves the sound its room. */
    const at = shots.transcript.lines.filter((l) => /^\d:\d\d$/.test(l.t.trim()) && l.b[1] <= line[0][1] + 30).map((l) => l.b[1]).sort((a, b) => a - b).at(-1);
    const from = at - 44;
    const k = SW / (shots.transcript.w - (COLUMN.left ?? 0) - (COLUMN.right ?? 0));
    const sheet = HEAD + 70;
    const edge = sheet + (clean("transcript", from + (H - 620 - sheet) / k, -1, 12) - from) * k;
    const p = c.leaf("transcript", { ...COLUMN, from, y: sheet, bottom: edge });
    const on = span(line, 14, 14).map(p.y);
    p.veil([on], 0.3);
    const [t0, t1] = voice.times[v.change - 1];
    const half = wide ? 170 : 190;
    const cy = (edge + H) / 2 + 6;
    const r = 92;
    const start = M + 2 * r + 34;
    const { x } = c.trace(t0 - 0.35, t1 + 2.2, { cy, half, from: start, lit: [t0, t1], tone: "--line" });
    c.play(M + r, cy, r);
    c.path(`M${SPINE} ${on[0]}V${on[1]}`, 16);
    c.path(`M${SPINE} ${on[1]}V${edge + 46}H${x(t0) + 60}V${cy - half}`, 4);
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
    /* What a client leaves behind, in one folder with the client's name on it: a letter, a document, a dictation. */
    const top = HEAD + 60;
    const [out, deep] = wide ? [210, 236] : [236, 272];
    const [front, foot] = [top + out, top + out + deep];
    const w = W - 2 * M;
    c.el("folder back", "", { left: M, top: top + 74, width: w, height: foot - top - 74 });
    c.el("folder ear", "", { left: M, top: top + 34, width: w * 0.34, height: 60 });
    const paper = w * 0.37;
    c.leaf("photo", { from: 124, x: M + w * 0.09, w: paper, left: 126, right: 110, y: top + 10, bottom: front + 40 });
    c.sheet({ x: W - M - w * 0.09 - paper, y: top - 14, w: paper, pt: 1.75, bottom: front + 40, margin: 14 });
    c.el("folder", "", { left: M, top: front, width: w, height: deep });
    const name = c.text(copy.words.client, M + 40, front + 36, wide ? 62 : 68, { color: "--on-green" });
    name.style.fontWeight = 600;
    c.trace(6, 24, { cy: front + deep * 0.68, half: deep * 0.2, from: M + 40, to: W - M - 40, lit: [0, 99], tone: "--on-green" });
    const view = { ...COLUMN, from: row[1] - (wide ? 40 : 52), y: foot + (wide ? 60 : 68) };
    c.leaf("folder-list", { ...view, y: settle("folder-list", view, 24) });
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
    c.trace(9, 24, { cy, half: 220, from: x + 10, to: W, lit: [0, 99], tone: "--green" });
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
    /* The voice comes out of the ring that starts a recording in the app. */
    const r = 46;
    const { outer } = c.seal(left + r * 1.16, cy, r);
    const { x } = c.trace(0, 26, { cy, half, from: left + r * 1.16 + outer + 14, to: page - 40, lit: [a, b], pitch: 4 });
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
