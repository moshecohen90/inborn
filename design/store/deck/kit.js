// What a card is made of: a headline on plain cloth, a page of the real app, and one line from where a passage came from to the passage.
const { W, H, locale, copy, shots, voice, type } = window.DECK;
const M = 88;
const SW = W - M;
const SPINE = 46;
const wide = shots.dictation.w > 1200;
/* On a tablet the app keeps its text in a column, and what opens over it in a box: a page takes that part and leaves the empty sides. */
const COLUMN = wide ? { left: 108, right: 100 } : {};
const BOX = wide ? { left: 246, right: 246 } : { left: 6, right: 6 };
const WHITE = "#ffffff";

function card(cloth) {
  const root = document.getElementById("card");
  root.className = cloth;
  const svg = document.getElementById("lines");
  const color = (name) => getComputedStyle(root).getPropertyValue(name);
  const el = (cls, html, style = {}, parent = root) => {
    const e = document.createElement("div");
    e.className = cls;
    e.innerHTML = html;
    for (const [k, v] of Object.entries(style)) e.style[k] = typeof v === "number" && !["opacity", "zIndex", "lineHeight"].includes(k) ? `${v}px` : v;
    parent.insertBefore(e, parent === root ? svg : null);
    return e;
  };
  const path = (d, width, stroke = "--line", opacity = 1, cap = "butt") => {
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    for (const [k, v] of Object.entries({ d, "stroke-width": width, stroke: color(stroke), opacity, "stroke-linecap": cap })) p.setAttribute(k, v);
    svg.appendChild(p);
  };
  const arc = (cx, cy, r, from, to) => { const at = (a) => `${cx + r * Math.cos((a * Math.PI) / 180)} ${cy + r * Math.sin((a * Math.PI) / 180)}`; return `M${at(from)}A${r} ${r} 0 0 1 ${at(to)}`; };
  return {
    root, el, path,
    title: (text = copy.headline, size = type.size, x = M - 4, y = 70) => el("title", text.replace(/'/g, "’"), { left: x, top: y, fontSize: size, lineHeight: type.lead, letterSpacing: `${type.track}em` }),
    text: (html, x, y, size, o = {}) => el(`text ${o.cls ?? ""}`, html.replace(/'/g, "’"), { left: x, top: y, fontSize: size, lineHeight: o.lead ?? 1, ...(o.w ? { width: o.w } : {}), ...(o.color ? { color: `var(${o.color})` } : {}) }),
    /** The recording from t0 to t1 seconds, one stroke every five pixels, as loud as it is there. `lit`: the parts drawn in `tone`. */
    trace(t0, t1, { cy, half, from = M, to = W, lit = [], pitch = 5, tone = "--line" }) {
      const n = Math.floor((to - from) / pitch);
      const step = ((t1 - t0) * voice.rate) / n;
      const s = Array.from({ length: n }, (_, i) => {
        let [lo, hi] = [0, 0];
        for (let k = Math.floor(t0 * voice.rate + i * step); k < Math.max(t0 * voice.rate + (i + 1) * step, Math.floor(t0 * voice.rate + i * step) + 1); k++) { lo = Math.min(lo, voice.list[2 * k] ?? 0); hi = Math.max(hi, voice.list[2 * k + 1] ?? 0); }
        return [lo, hi];
      });
      const top = Math.max(1, ...s.map(([l, h]) => Math.max(-l, h)));
      const x = (t) => from + ((t - t0) / (t1 - t0)) * (to - from);
      const parts = typeof lit[0] === "number" ? [lit] : lit;
      const on = (px) => parts.some(([a, b]) => px >= x(a) && px <= x(b));
      const d = (keep) => s.map(([l, h], i) => { const px = from + i * pitch + 1.5; return keep(px) ? `M${px} ${(cy - Math.max(h / top, 0.014) * half).toFixed(1)}V${(cy + Math.max(-l / top, 0.014) * half).toFixed(1)}` : ""; }).join("");
      path(d((p) => !on(p)), 2.4, "--ink", 0.62);
      path(d(on), 3, tone);
      return { x };
    },
    /** A page of a real screen, laid square on the cloth: rows from `from` on (pixels of the capture), running off to the right and to `bottom`. */
    leaf(name, { from, to = 1e9, y, x = M, w = SW, left = 0, right = 0, pad = 0, bottom = H, page = "var(--page)" }) {
      const s = shots[name];
      const k = w / (s.w - left - right);
      const e = el("leaf", "", { left: x, top: y, width: w, height: bottom - y, background: page });
      const box = el("", (s.parts ?? [[s.src, 0, s.w]]).map(([src, dx, sw]) => `<img src="${src}" style="width:${sw * k}px;left:${(dx - left) * k}px;top:${-from * k}px">`).join(""), { position: "absolute", left: 0, top: pad, width: w, height: Math.min((to - from) * k, bottom - y - pad), overflow: "hidden" }, e);
      const at = { y: (v) => y + pad + (v - from) * k, x: (v) => x + (v - left) * k };
      return {
        ...at, k, el: e, box, top: y,
        /** Everything but these bands ([from, to] on the card) steps back. */
        veil(bands, much = 0.4) {
          let a = 0;
          for (const [b, c] of [...bands, [bottom - y + 6 + y, 0]]) { const t = b - y - 6; if (t > a) el("veil", "", { left: 0, top: a, width: w, height: t - a, background: page, opacity: much }, e); a = c - y + 6; }
        },
      };
    },
    /** From (x, y) to the margin along `turn`, down it, and thick beside the passage [l0, l1]. */
    tie(x, y, turn, [l0, l1]) {
      path(`M${x} ${y}V${turn}H${SPINE}V${l0}`, 4);
      path(`M${SPINE} ${l0}V${l1}`, 16);
    },
    /** The ring of the app's own mark, closed: what is drawn inside it before this call stays inside. `r` is its middle, as in design/icon/inborn-icon.svg. */
    seal(cx, cy, r) {
      const w = (92 / 294) * r;
      path(`${arc(cx, cy, r, 0, 180)}${arc(cx, cy, r, 180, 360)}`, w, "--green");
      for (const [stroke, width] of [["--line", w], ["--glint", (30 / 92) * w]]) path(arc(cx, cy, r, 316, 344), width, stroke, 1, "round");
      return { inner: r - w / 2, outer: r + w / 2 };
    },
    /** The app's play button. */
    play(cx, cy, r) {
      el("play", `<svg viewBox="-1 -1 2 2"><circle r="1"/><path d="M-.3 -.46L.52 0L-.3 .46Z"/></svg>`, { left: cx - r, top: cy - r, width: 2 * r, height: 2 * r });
    },
    /** The Word file made of the dictation; `pt` is the size of one of its points on the card. Without a `bottom` it is as long as what is written on it. */
    sheet({ x, y, w, pt, bottom = H, margin = 26 }) {
      const e = el("sheet", voice.document, { left: x, top: y, width: w, height: bottom ? bottom - y : "auto", padding: `${margin * pt}px ${margin * pt}px ${bottom ? 0 : margin * pt}px`, fontSize: pt });
      const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walk.nextNode()) nodes.push(walk.currentNode);
      const marks = [];
      return {
        bottom: e.getBoundingClientRect().bottom,
        remove: () => [e, ...marks].forEach((m) => m.remove()),
        /** Marks `phrase` and returns [top, bottom] of the lines it takes. */
        mark(phrase) {
          const node = nodes.find((n) => n.data.includes(phrase));
          if (!node) return window.__warn.push(`document: "${phrase}" is not in it`), [y, y];
          const range = document.createRange();
          const at = node.data.indexOf(phrase);
          range.setStart(node, at);
          range.setEnd(node, at + phrase.length);
          const boxes = [...range.getClientRects()];
          for (const b of boxes) marks.push(el("mark", "", { left: b.left - 0.25 * b.height, top: b.top - 0.08 * b.height, width: b.width + 0.5 * b.height, height: b.height * 1.16 }));
          return [Math.min(...boxes.map((b) => b.top)), Math.max(...boxes.map((b) => b.bottom))];
        },
      };
    },
    warn: (text) => window.__warn.push(text),
  };
}

/* The words of a capture, as the reader in words.swift found them. */
/** The lines of what opened over a page, without the page's own at its sides. */
const inBox = (name) => shots[name].lines.filter((l) => l.b[0] >= BOX.left && l.b[0] + l.b[2] <= shots[name].w - BOX.right).sort((a, b) => a.b[1] - b.b[1]);
const flat = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase().replace(/[$\s.,:;·•'’"“”„()\-–—‑，。、：；！？!?]/g, "");
/** Where `want` stands in `all`, a misread letter in twelve allowed: [start, end), or nothing. */
function find(all, want) {
  let row = Array.from({ length: all.length + 1 }, (_, i) => [0, i]);
  for (let a = 1; a <= want.length; a++) {
    const next = [[a, 0]];
    for (let b = 1; b <= all.length; b++) {
      const same = [row[b - 1][0] + (want[a - 1] === all[b - 1] ? 0 : 1), row[b - 1][1]];
      const skip = [row[b][0] + 1, row[b][1]];
      const more = [next[b - 1][0] + 1, next[b - 1][1]];
      next.push([same, skip, more].reduce((m, q) => (q[0] < m[0] ? q : m)));
    }
    row = next;
  }
  const end = row.reduce((m, q, i) => (q[0] < row[m][0] ? i : m), 0);
  return row[end][0] <= Math.floor(want.length / 12) ? [row[end][1], end] : null;
}
/** The boxes of a sentence, one for each line it runs over, wherever this screen breaks it. `last`: the lowest place that has it. */
function rows(name, text, { from = 0, last = false, quiet = false } = {}) {
  const want = flat(text);
  const list = shots[name].lines.filter((l) => l.b[1] >= from).map((l) => ({ l, f: flat(l.t) }));
  for (const i of last ? [...list.keys()].reverse() : list.keys()) {
    let all = "";
    for (let j = i; j < Math.min(list.length, i + 6); j++) {
      all += list[j].f;
      if (all.length < want.length * 0.9) continue;
      const at = find(all, want);
      if (at && at[0] < list[i].f.length) return list.slice(i, j + 1).map(({ l }) => l.b);
    }
  }
  if (!quiet) window.__warn.push(`${name}: "${text}" is not on the picture`);
  return [];
}
/** The first of several ways to name a line that is really there: the reader misses a letter now and then. */
const seen = (name, texts, o = {}) => { for (const t of texts) { const r = rows(name, t, { ...o, quiet: true }); if (r.length) return r; } return rows(name, texts[0], o); };
const span = (boxes, up = 20, down = 17) => [Math.min(...boxes.map((b) => b[1])) - up, Math.max(...boxes.map((b) => b[1] + b[3])) + down];
/** The row of pixels nearest to `y`, up or down, with `air` free above and below it. */
const clean = (name, y, dir = 1, air = 10) => { const { lines } = shots[name]; for (let q = y; Math.abs(q - y) < 800; q += dir * 2) if (!lines.some((l) => q > l.b[1] - air && q < l.b[1] + l.b[3] + air)) return q; return y; };
/** How far down a page starting at `y` moves, so that the edge of the card falls between two lines of it. */
const settle = (name, { from, y, w = SW, left = 0, right = 0, pad = 0 }, air = 10) => { const k = w / (shots[name].w - left - right); const edge = from + (H - y - pad) / k; return y + (edge - clean(name, edge, -1, air)) * k; };
/** The letter with its left margin: two captures of the same page, one scrolled to each side, laid over each other. */
function letter() {
  if (shots.letter) return shots.letter;
  const [l, r] = [shots["page-left"], shots.page];
  const text = (s) => s.lines.filter((q) => q.b[1] > 230 && q.b[1] < 0.82 * s.h);
  const steps = text(r).filter((q) => q.b[0] > 20).flatMap((q) => text(l).filter((o) => Math.abs(o.b[1] - q.b[1]) < 14).map((o) => o.b[0] - q.b[0])).sort((a, b) => a - b);
  const step = steps[steps.length >> 1] ?? 0;
  if (!step) window.__warn.push("page-left and page have no line in common");
  const lines = [...text(l), ...text(r).map((q) => ({ ...q, b: [q.b[0] + step, ...q.b.slice(1)] }))];
  return (shots.letter = { parts: [[r.src, step, r.w], [l.src, 0, l.w]], w: r.w + step, h: r.h, lines, edge: Math.min(...text(l).map((q) => q.b[0])) });
}
