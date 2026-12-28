// What a card is made of: the headline, the hand, the pen, and pieces of the real screen with the places of their words.
const { W, H, margin: M, locale, copy, shots, headline: HEAD } = window.DECK;
const tablet = W > 1100;
/* The Korean pen is small for its size and the Japanese one is thin: they are drawn larger and heavier, so every language has one voice. */
const { grow = 1, weight = 0 } = { ko: { grow: 1.35, weight: 0.012 }, ja: { weight: 0.02 } }[locale] ?? {};
/* On a tablet the app keeps its text in a column, and what opens over it in a box: a picture takes that part and leaves the empty sides. */
const COLUMN = tablet ? { left: 118, right: 118 } : {};
const BOX = tablet ? { left: 244, right: 244 } : {};

function card(theme) {
  const root = document.getElementById("card");
  root.className = theme;
  const svg = document.getElementById("pen");
  const css = getComputedStyle(root);
  const el = (cls, html, style = {}, parent = root) => {
    const e = document.createElement("div");
    e.className = cls;
    e.innerHTML = html;
    for (const [k, v] of Object.entries(style)) e.style[k] = typeof v === "number" && !["opacity", "zIndex", "lineHeight", "fontWeight"].includes(k) ? `${v}px` : v;
    parent.insertBefore(e, parent === root ? svg : null);
    return e;
  };
  const place = (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom, cx: b.x + b.width / 2, cy: b.y + b.height / 2, el: e }; };
  const ink = (points, w = 13, o = {}) => { // `o.on`: another drawing to put the stroke in, for what lies under a screen
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", pen(points, w, o));
    p.setAttribute("fill", o.color ?? css.getPropertyValue("--pen"));
    if (o.opacity) p.setAttribute("opacity", o.opacity);
    (o.on ?? svg).appendChild(p);
    return points;
  };
  const arrow = (points, w = 12, o = {}) => { const l = ink(curve(points), w, { ends: [0.5, 0.9], ...o }); for (const [i, h] of head(l, o.size ?? 52).entries()) ink(curve(h), w * 0.95, { ...o, seed: (o.seed ?? 1) + i + 1, ends: [0.5, 0.9] }); };
  return {
    root, el, place, ink, arrow, css,
    title: () => place(el("title", copy.headline.replace("\n", "<br>"), { left: M, top: tablet ? 84 : 78, fontSize: HEAD })),
    /** Handwriting in the box x, y, w, h: as large as fits, `max` at most, placed by its ink and not by its line box. */
    hand(text, { x, y, w, h, max = 150, min = 56, turn = -3, align = "left", mid = align === "center", color }) {
      const whole = String(text).replace(/\S+-\S+/g, (q) => `<span style="white-space:nowrap">${q}</span>`); // no line ends at a hyphen
      const e = el("hand", whole.replace(/\n/g, "<br>"), { whiteSpace: String(text).includes("\n") ? "nowrap" : "normal", left: x, top: y, width: w, textAlign: align, webkitTextStroke: `${weight}em`, ...(color ? { color } : {}) });
      const g = document.createElement("canvas").getContext("2d");
      const measure = (size) => {
        e.style.fontSize = `${size}px`;
        const r = document.createRange();
        r.selectNodeContents(e);
        const lines = [...r.getClientRects()];
        g.font = `700 ${size}px Hand`;
        const m = g.measureText(String(text).replace(/\n/g, " "));
        const up = (q) => q.top + m.fontBoundingBoxAscent;
        const top = Math.min(...lines.map(up)) - m.actualBoundingBoxAscent;
        const bottom = Math.max(...lines.map(up)) + m.actualBoundingBoxDescent;
        const left = Math.min(...lines.map((q) => q.left));
        return { left, top, w: Math.max(...lines.map((q) => q.right)) - left, h: bottom - top };
      };
      let s = Math.round((max * grow) / 2) * 2;
      let b = measure(s);
      while (s > min && (b.w > w + 1 || (h && b.h > h))) b = measure((s -= 2));
      if (b.w > w + 1 || (h && b.h > h)) window.__warn.push(`hand "${String(text).slice(0, 24)}" does not fit`);
      const drop = y - b.top + (mid && h ? (h - b.h) / 2 : 0);
      e.style.top = `${y + drop}px`;
      e.style.transform = `rotate(${turn}deg)`;
      e.style.transformOrigin = `${b.left - x + b.w / 2}px ${b.top - y + b.h / 2}px`;
      const top = b.top + drop;
      return { x: b.left, y: top, w: b.w, h: b.h, r: b.left + b.w, b: top + b.h, cx: b.left + b.w / 2, cy: top + b.h / 2, el: e, size: s };
    },
    /** A piece of a real screen: rows `from`..`to` of the capture (pixels), set `w` wide at x, y. Returns where its words ended up. */
    screen(name, { from, to, x = M, y, w = W - 2 * M, left = 0, right = 0, radius = 44, corners = "all", shadow = true }) {
      const s = shots[name];
      const k = w / (s.w - left - right);
      const e = el(`screen ${shadow ? "lift" : ""}`, `<img src="${s.src}" style="width:${s.w * k}px;margin:${-from * k}px 0 0 ${-left * k}px">`, { left: x, top: y, width: w, height: (to - from) * k, borderRadius: corners === "top" ? `${radius}px ${radius}px 0 0` : corners === "none" ? 0 : radius });
      const at = (b) => ({ x: x + (b[0] - left) * k, y: y + (b[1] - from) * k, w: b[2] * k, h: b[3] * k, get r() { return this.x + this.w; }, get b() { return this.y + this.h; }, get cx() { return this.x + this.w / 2; }, get cy() { return this.y + this.h / 2; } });
      return { ...place(e), k, at, el: e };
    },
    /** A page that is wider than the phone: two captures of it, moved sideways, laid over each other where their lines end at the same letter. */
    sheet(left, right, { from, to, x, y, fit, skip = 90, max = 0.86, turn = -2, radius = 20 }) {
      const [l, r] = [shots[left], shots[right]];
      const steps = r.lines.filter((q) => q.b[1] > 250 && q.b[1] < to).flatMap((q) => l.lines.filter((o) => Math.abs(o.b[1] - q.b[1]) < 14 && flat(q.t).length > 3 && flat(o.t).endsWith(flat(q.t).slice(2)) && o.b[0] + o.b[2] < l.w - 24).map((o) => o.b[0] + o.b[2] - q.b[0] - q.b[2])).sort((a, b) => a - b);
      const step = steps[steps.length >> 1];
      if (step === undefined) window.__warn.push(`${left} and ${right} have no line in common`);
      const k = Math.min(max, (W - 58 - x) / (fit[0] + fit[2] + (step ?? 0) - skip)); // the line it is about stays whole; the rest may run off the card
      const img = (s, dx) => `<img src="${s.src}" style="position:absolute;left:${(dx - skip) * k}px;top:${-from * k}px;width:${s.w * k}px">`;
      const e = el("screen lift", img(r, step ?? 0) + img(l, 0), { left: x, top: y, width: (r.w + (step ?? 0) - skip) * k, height: (to - from) * k, borderRadius: radius, transform: `rotate(${turn}deg)`, transformOrigin: "0 0" });
      const g = (turn * Math.PI) / 180;
      const at = (b) => { const [dx, dy, w, h] = [(b[0] + (step ?? 0) - skip + b[2] / 2) * k, (b[1] + b[3] / 2 - from) * k, b[2] * k, b[3] * k]; const [cx, cy] = [x + dx * Math.cos(g) - dy * Math.sin(g), y + dx * Math.sin(g) + dy * Math.cos(g)]; return { x: cx - w / 2, y: cy - h / 2, w, h, r: cx + w / 2, b: cy + h / 2, cx, cy }; };
      return { at, el: e };
    },
    /** A flat tint behind words of the screen, as a highlighter leaves it. */
    mark(b, { seed = 1, color } = {}) {
      const y = b.y + b.h * 0.52;
      ink(curve([[b.x - 8, y + 3], [b.cx, y - 2], [b.r + 8, y + 2]]), b.h * 1.12, { seed, ends: [0.9, 0.9], lead: 0.01, color: color ?? css.getPropertyValue("--mark"), opacity: 0.55 });
    },
  };
}

/* The words of a capture, as the reader in words.swift found them. */
const flat = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase().replace(/[$\s.,:;·•'’"“”„()\-–—‑，。、：；！？!?]/g, "");
function find(name, text, nth = 0) {
  const want = flat(text);
  const hit = shots[name].lines.filter((l) => flat(l.t).includes(want)).at(nth);
  if (!hit) window.__warn.push(`${name}: "${text}" is not on the picture`);
  return hit ?? null;
}
/** The box of some words inside their line; the whole line when the reader gave no box for them. */
function word(name, text, nth = 0) {
  const l = find(name, text, nth);
  if (!l) return null;
  const want = flat(text);
  let run = [];
  let acc = "";
  for (const w of l.w) {
    const f = flat(w[0]);
    if (!f) continue;
    if (want.startsWith(acc + f)) { run.push(w); acc += f; } else if (want.startsWith(f)) { run = [w]; acc = f; } else { run = []; acc = ""; }
    if (acc === want) { const x = Math.min(...run.map((q) => q[1])); const r = Math.max(...run.map((q) => q[1] + q[3])); return [x, l.b[1], r - x, l.b[3]]; }
  }
  return l.b;
}
/** The boxes of a sentence, one for each line it runs over, wherever this screen breaks it. `last`: the lowest place that has it. */
function rows(name, text, from = 0, last = false) {
  const want = flat(text);
  const list = shots[name].lines.filter((l) => l.b[1] >= from).map((l) => ({ l, f: flat(l.t) }));
  for (const i of last ? [...list.keys()].reverse() : list.keys()) {
    let all = "";
    for (let j = i; j < Math.min(list.length, i + 4); j++) {
      all += list[j].f;
      const at = all.indexOf(want);
      if (at < 0 || at >= list[i].f.length) continue;
      let left = at;
      let rest = want.length;
      return list.slice(i, j + 1).map(({ l, f }) => {
        const n = Math.min(rest, f.length - left);
        const b = part(l, left, n);
        [left, rest] = [0, rest - n];
        return b;
      });
    }
  }
  window.__warn.push(`${name}: "${text}" is not on the picture`);
  return [];
}
/** The box of letters `from`..`from + n` of a line, by the words the reader boxed; inside a word, by share of its length. */
function part(l, from, n) {
  const words = l.w.map((w) => [flat(w[0]).length, w]).filter(([k]) => k);
  const total = words.reduce((q, [k]) => q + k, 0);
  if (total !== flat(l.t).length) return [l.b[0] + (l.b[2] * from) / flat(l.t).length, l.b[1], (l.b[2] * n) / flat(l.t).length, l.b[3]];
  const x = (i, end) => {
    let q = 0;
    for (const [k, w] of words) { if (i < q + k || (end && i === q + k)) return w[1] + (w[3] * (i - q)) / k; q += k; }
    return l.b[0] + l.b[2];
  };
  const a = x(from);
  return [a, l.b[1], x(from + n, true) - a, l.b[3]];
}
/** Where to cut a picture above a line: as high as the line before it allows, `air` at most. */
const above = (name, text, air = 40) => {
  const l = find(name, text);
  const y = l ? l.b[1] : 0;
  const before = Math.max(0, ...shots[name].lines.filter((q) => q.b[1] + q.b[3] <= y + 4 && q !== l).map((q) => q.b[1] + q.b[3]));
  return Math.max(y - air, before + 8);
};
/** Where to cut a picture under a line that has to stay whole. */
const below = (name, text, air = 40) => { const l = find(name, text); return l ? l.b[1] + l.b[3] + air : shots[name].h; };
const clean = (name, y, dir = 1) => { // the nearest row of pixels with no word on it
  const s = shots[name];
  let q = y;
  for (let i = 0; i < 400; i++) { if (!s.lines.some((l) => q > l.b[1] - 10 && q < l.b[1] + l.b[3] + 10)) return q; q += dir * 2; }
  return y;
};
