// The eight cards. Each one: a headline, one thing drawn by hand that says it at a glance, and the piece of the real screen it is about.
const CARDS = {
  /* 1. The voice goes in as a line and lands as writing. */
  dictation() {
    const c = card("green");
    const t = c.title();
    const s = c.screen("dictation", { from: above("dictation", copy.words.form, 48), to: tablet ? 2290 : 2150, y: H * 0.545, corners: "top", ...COLUMN });
    const y = t.b + 44;
    const h = s.y - y - 56;
    const m = mic(c, W * 0.54, y, h, 8);
    const r = ring(s.at(word("dictation", copy.words.form)), { pad: [36, 28], seed: 4, from: -0.75, turns: 1.12 });
    const [fx, fy] = m.foot;
    const R = h * 0.17;
    const [lx, ly] = [W * 0.36, fy - R * 0.72];
    c.ink(curve([[fx, fy], [fx - 70, fy + 16], [lx + R * 0.95, ly + R * 0.98], ...arc(lx, ly, R * 1.15, R, Math.PI * 0.56, Math.PI * 2.2, 11), [lx + R * 0.5, ly + R * 1.12], [r[0][0] + 92, r[0][1] - 64], ...r.filter((_, i) => i % 6 === 0)]), 13, { seed: 8, ends: [1, 0.35], lead: 0.01 });
    c.hand(copy.hand[0], { x: M + 24, y: y + 14, w: W * 0.42, h: h * 0.44, max: 210, turn: -5 });
  },

  /* 2. The only thing in the cloud is the word "nothing". */
  cloud() {
    const c = card("night");
    const t = c.title();
    const s = c.screen("proof", { from: above("proof", copy.words.nothing, 74), to: tablet ? 1500 : 1300, y: H * 0.6, corners: "top", ...COLUMN });
    const y = t.b + 60;
    const h = s.y - y - 130;
    cloud(c, M, y, W - 2 * M, h);
    c.hand(copy.hand[0], { x: W * 0.17, y: y + h * 0.4, w: W * 0.66, h: h * 0.46, max: 290, turn: -4, align: "center" });
    const l = s.at(find("proof", copy.words.nothing).b);
    c.ink(ring(l, { pad: tablet ? [28, 17] : [34, 26], seed: 6 }), 11, { seed: 3 });
    c.arrow([[W * 0.6, y + h + 30], [W * 0.63, y + h + 96], [l.r + 86, l.cy - 40], [l.r + 52, l.cy - 4]], 12, { seed: 2, size: 42 });
  },

  /* 3. What was said wrong is struck out, what was meant is kept, and it says so. */
  change() {
    const c = card("pad");
    const t = c.title();
    const [wrong, turn, right, note] = copy.hand;
    const s = c.screen("fixed", { from: above("fixed", copy.words.start ?? copy.words.kept, 44), to: tablet ? 2290 : 2150, y: H * 0.69, corners: "top", ...COLUMN });
    const y = t.b + 60;
    const h = s.y - y - 110;
    const ink = "var(--ink)";
    const a = c.hand(wrong, { x: M + 30, y, w: W * 0.6, h: h * 0.33, max: 380, turn: -4, color: ink });
    c.ink(curve([[a.x - 30, a.cy + 40], [a.cx, a.cy + 6], [a.r + 40, a.cy - 40]]), 18, { seed: 3 });
    c.ink(curve([[a.x - 8, a.cy + 84], [a.cx + 20, a.cy + 44], [a.r + 28, a.cy + 6]]), 15, { seed: 7 });
    const tx = Math.min(a.r + 60, W * 0.5);
    c.hand(turn, { x: tx, y: a.b - 6, w: W - M - tx, h: h * (turn.includes("\n") ? 0.22 : 0.12), max: 116, turn: -4, color: ink });
    const b = c.hand(right, { x: W * 0.14, y: y + h * 0.56, w: W * 0.66, h: h * 0.36, max: 420, turn: -4, color: ink });
    c.ink(ring(b, { pad: [70, 56], seed: 5 }), 16, { seed: 5 });
    const w = s.at(word("fixed", copy.words.kept));
    const tip = Math.min(w.y - 14, s.y + 28); // the number may stand on the second line, and the first is there to be read
    c.arrow([[b.r + 66, b.cy + 40], [b.r + 116, b.b + 70], [w.cx + 60, tip - 60], [w.cx - 4, tip]], 12, { seed: 4, size: 42 });
    const k = s.at(find("fixed", copy.words.check).b);
    c.hand(note, { x: k.r + 50, y: k.y - (tablet ? 4 : 20), w: W - M - k.r - 80, h: k.h + (tablet ? 16 : 40), max: 60, min: tablet ? 30 : 36, turn: -1.5, mid: true });
  },

  /* 4. A question in handwriting, the answer in print, the line on the paper. */
  paper() {
    const c = card("mint");
    const t = c.title();
    const q = c.hand(copy.hand[0], { x: M + 6, y: t.b + 62, w: W - 2 * M - 10, h: H * 0.17, max: 150, turn: -2.5 });
    const said = [copy.words.answer].flat(); // the same question can be answered in other words on the tablet
    const top = above("ask", said.find((q) => shots.ask.lines.some((l) => flat(l.t).includes(flat(q)))) ?? said[0], 50);
    const lines = rows("ask", copy.words.quote, top, true); // the page behind the answer can hold the same words, and so can the answer
    const last = lines.at(-1) ?? [0, 1900, 900, 40];
    const a = c.screen("ask", { from: top, to: last[1] + last[3] + 34, y: q.b + 70, radius: 40, ...BOX });
    const quote = rows("page", copy.words.quote).at(-1) ?? [0, 900, 900, 60];
    const p = c.sheet("page-left", "page", { from: above("page", copy.words.paper, 60), to: 1960, x: M + 40, y: a.b + 84, fit: quote });
    const l = p.at(quote);
    c.ink(ring(l, { pad: [28, Math.max(14, l.h * 0.36)], seed: 7 }), 12, { seed: 3 });
    for (const [i, q] of lines.map(a.at).entries()) c.ink(curve([[q.x - 4, q.b + 8], [q.cx, q.b + 4], [q.r + 8, q.b + 7]]), 8, { seed: i + 5 });
    const f = a.at(shots.ask.lines.find((l) => Math.abs(l.b[1] - last[1]) < 12 && l.b[0] <= last[0])?.b ?? last);
    c.arrow([[f.x - 34, f.cy], [M - 16, f.cy + 90], [M - 4, l.y - 60], [l.x - 42, l.y + l.h * 0.5]], 12, { seed: 6, size: 44 });
  },

  /* 5. The recording is one tap away from every sentence. */
  hear() {
    const c = card("green");
    const t = c.title();
    const said = rows("transcript-night", copy.words.said);
    const first = said[0]?.[1] ?? 1100;
    const time = shots["transcript-night"].lines.filter((l) => /^\d+:\d\d$/.test(l.t.trim()) && l.b[1] > 300 && l.b[1] < first).at(-1);
    const s = c.screen("transcript-night", { from: time ? time.b[1] - 44 : clean("transcript-night", first - (tablet ? 210 : 410)), to: tablet ? 2290 : 2120, y: H * (tablet ? 0.57 : 0.5), corners: "top", ...COLUMN });
    const y = t.b + 56;
    const h = s.y - y - 80;
    const R = h * 0.46;
    const [cx, cy] = [M + R + 10, y + h * 0.5];
    c.ink(arc(cx, cy, R, R * 0.98, -2.2, -2.2 + TAU * 1.05, 90), 17, { seed: 2 });
    c.ink(curve([[cx - R * 0.3, cy - R * 0.46], [cx - R * 0.31, cy], [cx - R * 0.28, cy + R * 0.48], [cx + R * 0.1, cy + R * 0.26], [cx + R * 0.54, cy + R * 0.02], [cx + R * 0.1, cy - R * 0.22], [cx - R * 0.32, cy - R * 0.47]]), 16, { seed: 6 });
    c.ink(curve(wave(cx + R + 40, W - M, cy - h * 0.13, h * 0.36, { seed: 5, pitch: 62 }), 5), 13, { seed: 9 });
    if (copy.hand[0]) c.hand(copy.hand[0], { x: cx + R + 40, y: cy + h * 0.27, w: W - M - cx - R - 40, h: h * 0.27, max: 92, turn: -3, align: "center" });
    for (const [i, q] of said.map(s.at).entries()) c.ink(curve([[q.x - 6, q.b + 6], [q.cx, q.b + 3], [q.r + 8, q.b + 5]]), 7, { seed: i + 3 });
  },

  /* 6. A folder is a folder. */
  folders() {
    const c = card("night");
    const t = c.title();
    const from = above("folder-list", copy.words.top, 56);
    const long = Math.max(...shots["folder-list"].lines.filter((l) => l.b[1] > from && l.b[1] < 2200 && l.t.length > 3).map((l) => l.b[0] + l.b[2]));
    const s = c.screen("folder-list", { from, to: tablet ? 2360 : 2190, x: M + 34, w: W - 2 * M - 68, y: H * 0.55, radius: 34, corners: "top", ...(tablet ? { left: 118, right: 1600 - Math.min(1482, long + 60) } : {}) });
    folder(c, M, t.b + 74, W - 2 * M, s);
  },

  /* 7. The question comes before the recording. */
  consent() {
    const c = card("pad");
    const t = c.title();
    const asked = find("consent", copy.words.asked)?.b[1] ?? 1090;
    const s = c.screen("consent", tablet ? { from: asked - 36, to: below("consent", copy.words.cancel, 46), y: H * 0.69, radius: 40, ...BOX } : { from: above("consent", copy.words.asked, 50), to: 2290, y: H * 0.665, radius: 40 });
    const y = t.b + 60;
    const h = s.y - y - 70;
    const say = (text, x, top, w, high, tail, turn) => { bubble(c, x, top, w, high, tail); c.hand(text, { x: x + 44, y: top + 34, w: w - 88, h: high - 68, max: 190, turn, align: "center", color: "var(--ink)" }); };
    say(copy.hand[0], M + 6, y, W * 0.72, h * 0.46, 0.16, -3);
    say(copy.hand[1], W * 0.26, y + h * 0.58, W * 0.27, h * 0.3, 0.76, -4);
    say(copy.hand[2], W * 0.61, y + h * 0.53, W * 0.33, h * 0.36, 0.76, 3);
    c.ink(ring(s.at(find("consent", copy.words.agreed).b), { pad: [60, 38], seed: 3 }), 12, { seed: 3 });
  },

  /* 8. No bars, and the button is still there. */
  signal() {
    const c = card("mint"); // on a tablet the picture stops above the medical example: no store picture speaks of patients
    const t = c.title();
    const air = find("fresh", copy.words.air)?.b[1] ?? 1182;
    const s = c.screen("fresh", tablet ? { from: air - 384, to: air + 545, y: H * 0.62, corners: "top", ...COLUMN } : { from: air - 492, to: air + 458, y: H * 0.56, corners: "top" });
    const y = t.b + 64;
    const h = s.y - y - 80;
    const bw = W * 0.09;
    for (let i = 0; i < 4; i++) {
      const bh = h * [0.3, 0.52, 0.76, 1][i];
      c.ink(curve(box(M + 14 + i * bw * 1.38, y + h - bh, bw, bh, 18, { seed: i + 2, sway: 4 }), 6), 14, { seed: i + 1 });
    }
    const r = M + 14 + bw * 5.14;
    c.ink(curve([[M + 6, y + h * 0.1], [M + (r - M) * 0.5, y + h * 0.5], [r + 26, y + h * 0.99]]), 21, { seed: 5, color: "var(--red)" });
    c.ink(curve([[r + 4, y + h * 0.08], [M + (r - M) * 0.52, y + h * 0.52], [M - 6, y + h * 0.95]]), 21, { seed: 9, color: "var(--red)" });
    c.hand(copy.hand[0], { x: r + 66, y: y + 6, w: W - M - r - 60, h: h * 0.94, max: 118, turn: -3 });
    c.ink(ring(s.at(find("fresh", copy.words.air).b), { pad: [34, 26], seed: 4 }), 12, { seed: 3 });
  },
};

/* The feature graphic: a real name in a real note, and the pen that ties the promise to it. */
CARDS.feature = () => {
  const c = card("night");
  const lines = copy.headline.split("\n");
  const t = c.el("title", lines.join("<br>"), { left: 52, top: 60, fontSize: 40 });
  let size = 40;
  while (size < 76 && c.place(t).w < 536) t.style.fontSize = `${(size += 1)}px`;
  const b = c.place(t);
  const named = rows("dictation", copy.client)[0]?.[1] ?? 700; // the title may break in the middle of the name
  const from = clean("dictation", named - 14, -1) - 22;
  const s = c.screen("dictation", { from, to: from + 1300, x: 640, y: 74, w: 610, radius: 32, corners: "top" });
  /* The name stands in the title too; the folder's line is the short one. */
  const folder = shots.dictation.lines.filter((l) => flat(l.t).includes(flat(copy.client))).sort((a, b) => a.t.length - b.t.length)[0];
  const n = s.at(part(folder, flat(folder.t).indexOf(flat(copy.client)), flat(copy.client).length));
  const wide = [...copy.hand].reduce((n, q) => n + (q.charCodeAt(0) > 0x2e80 ? 2 : 1), 0);
  const h = c.hand(copy.hand, { x: 70, y: b.b + 62, w: 450, h: wide > 17 ? 160 : 112, max: 118, turn: -5 });
  c.ink(ring({ ...n, x: n.x - 30, w: n.w + 30 }, { pad: [22, 17], seed: 4 }), 8, { seed: 3 });
  c.arrow([[h.r + 22, h.cy + 8], [h.r + 70, h.cy + 24], [n.x - 120, n.cy + 44], [n.x - 62, n.cy + 8]], 9, { seed: 4, size: 28 });
};

/** A desk microphone drawn large. Returns where the cable leaves it. */
function mic(c, x, y, h, tilt = 0) {
  const u = h / 100;
  const [ox, oy] = [x + 30 * u, y + 50 * u];
  const a = (tilt * Math.PI) / 180;
  const at = ([px, py]) => { const [dx, dy] = [(px - 30) * u, (py - 50) * u]; return [ox + dx * Math.cos(a) - dy * Math.sin(a), oy + dx * Math.sin(a) + dy * Math.cos(a)]; };
  const go = (pts, w, seed, soft = true, ends) => c.ink(soft ? curve(pts.map(at), 6) : line(pts.map(at), 6), w, { seed, ...(ends ? { ends } : {}) });
  const w = Math.max(13, u * 2.7);
  const cap = [...arc(30, 20, 15.5, 16, Math.PI, TAU, 14), ...arc(30, 44, 15.5, 16, 0, Math.PI, 14), [14.6, 32], [14.6, 20], [15.4, 15]];
  go(cap, w, 2);
  go([[15, 25], [30, 26], [45, 24.6]], w * 0.62, 4);
  go([[15, 33], [30, 34.2], [45, 33]], w * 0.62, 5);
  go([[15.4, 41], [30, 42.4], [44.8, 41]], w * 0.62, 6);
  go([[6, 34], [6, 46], [10.5, 59.5], [21, 68], [30, 69.4], [40, 67.6], [49.4, 59.5], [54, 46], [54, 33]], w, 3);
  go([[30, 69.6], [30.4, 80], [30, 92]], w, 7, true, [0.9, 0.9]);
  go([[13, 93.4], [30, 92], [47.4, 93]], w, 8);
  return { foot: at([13, 93.4]), r: at([56, 30])[0], b: at([30, 94])[1] };
}

function cloud(c, x, y, w, h) {
  const p = [[0.17, 0.97], [0.05, 0.9], [0.0, 0.73], [0.05, 0.55], [0.17, 0.48], [0.165, 0.3], [0.25, 0.13], [0.37, 0.12], [0.44, 0.2], [0.5, 0.06], [0.63, 0.0], [0.76, 0.07], [0.82, 0.25], [0.815, 0.4], [0.93, 0.43], [1.0, 0.6], [0.98, 0.8], [0.88, 0.95], [0.7, 0.98], [0.45, 0.965], [0.13, 0.985]];
  c.ink(curve(p.map(([a, b]) => [x + a * w, y + b * h]), 6), 18, { seed: 4 });
}

function folder(c, x, y, w, s) {
  const names = copy.hand;
  const tab = 136;
  // The folders behind show their tabs; the open one, in front, holds the list.
  names.forEach((name, i) => {
    const k = i + 3 - names.length;
    const front = k === 2;
    const inset = (2 - k) * 22;
    const [l, r] = [x + inset, x + w - inset];
    const ty = y + (k * (s.y - y - tab - 44)) / 2;
    const tw = w * 0.56;
    const tx = [r - tw - 46, l + w * 0.2, l][k];
    const p = [[l, H + 40], [l, tx > l ? ty + tab + 26 : ty + 40], ...(tx > l ? [[l + 26, ty + tab], [tx - 12, ty + tab], [tx + 18, ty + 24]] : [[l + 12, ty + 12]]), [tx + 46, ty], [tx + tw - 46, ty], [tx + tw - 18, ty + 24], [tx + tw + 12, ty + tab], [r - 26, ty + tab], [r, ty + tab + 26], [r, H + 40]];
    const on = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    on.setAttribute("class", "fill");
    const fill = c.el("fill", "", { background: ["#15332a", "#1b4535", "#225a44"][k], clipPath: `polygon(${p.map((q) => `${q[0]}px ${q[1]}px`).join(",")})` });
    c.root.insertBefore(fill, s.el);
    c.root.insertBefore(on, s.el);
    c.ink(line(p, 8), front ? 14 : 11, { seed: i + 2, ends: [1, 1], on });
    const e = c.hand(name, { x: tx + 50, y: ty + 28, w: tw - 100, h: tab - 44, max: front ? 112 : 96, min: 44, turn: -1.5, mid: true, color: front ? "var(--pen)" : "var(--ink)" });
    c.root.insertBefore(e.el, s.el);
  });
}

function bubble(c, x, y, w, h, tail) {
  const r = Math.min(h * 0.42, 90);
  const tx = x + w * tail;
  const p = [[tx + 30, y + h], ...arc(x + w - r, y + h - r, r, r, Math.PI / 2, 0, 8), ...arc(x + w - r, y + r, r, r, 0, -Math.PI / 2, 8), ...arc(x + r, y + r, r, r, -Math.PI / 2, -Math.PI, 8), ...arc(x + r, y + h - r, r, r, Math.PI, Math.PI / 2, 8), [tx - 24, y + h + 2], [tx - 34 + (tail > 0.5 ? 60 : -20), y + h + 62], [tx + 32, y + h - 4]];
  c.ink(line(p, 8), 13, { seed: Math.round(x) });
}
