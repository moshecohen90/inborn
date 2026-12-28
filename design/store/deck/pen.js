// The pen: a centre line goes in, one filled outline comes out, so a line swells and thins as a felt pen does.
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (seed) => {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => ((s = (s ^ (s << 13)) >>> 0), (s = (s ^ (s >>> 17)) >>> 0), (s = (s ^ (s << 5)) >>> 0), s / 4294967296);
};

/** A soft curve through every point. */
function curve(points, step = 7) {
  if (points.length < 3) return line(points, step);
  const out = [];
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const q = (j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t ** 3);
      out.push([q(0), q(1)]);
    }
  }
  return [...out, points.at(-1)];
}
function line(points, step = 7) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
  }
  return [...out, points.at(-1)];
}
const arc = (cx, cy, rx, ry, from, to, n = 48) => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(from, to, i / n); return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });

/** `w` pen width; `ends` how thin the two ends get (1 = not at all). Lines pressed downwards are a little heavier. */
function pen(points, w, { seed = 1, ends = [0.55, 0.35], lead = 0.06 } = {}) {
  const r = rand(seed);
  const waves = [r() * TAU, r() * TAU];
  const n = points.length;
  const dist = [0];
  for (let i = 1; i < n; i++) dist.push(dist[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const total = dist[n - 1] || 1;
  const tip = Math.max(lead * total, w * 1.5);
  const left = [];
  const right = [];
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 2)];
    const b = points[Math.min(n - 1, i + 2)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [dx, dy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    let k = 1 + 0.1 * Math.sin(waves[0] + dist[i] / (w * 9)) + 0.06 * Math.sin(waves[1] + dist[i] / (w * 3.7)) + 0.13 * dy;
    if (dist[i] < tip) k *= lerp(ends[0], 1, Math.sin((dist[i] / tip) * (Math.PI / 2)));
    if (total - dist[i] < tip) k *= lerp(ends[1], 1, Math.sin(((total - dist[i]) / tip) * (Math.PI / 2)));
    const h = (w * k) / 2;
    left.push([points[i][0] - dy * h, points[i][1] + dx * h]);
    right.unshift([points[i][0] + dy * h, points[i][1] - dx * h]);
  }
  const path = (p) => p.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join("L");
  const cap = (e) => ((w * e) / 2).toFixed(1);
  return `M${path(left)}A${cap(ends[1])} ${cap(ends[1])} 0 0 0 ${path(right)}A${cap(ends[0])} ${cap(ends[0])} 0 0 0 ${path([left[0]])}Z`;
}

/** A ring round a box, drawn in one go: it starts top left, comes round and passes its own start. */
function ring(b, { pad = [26, 16], seed = 3, turns = 1.09, from = -2.45, square = 2.7 } = {}) {
  const r = rand(seed);
  const [p, q] = [r() * TAU, r() * TAU];
  const [cx, cy, rx, ry] = [b.x + b.w / 2, b.y + b.h / 2, b.w / 2 + pad[0], b.h / 2 + pad[1]];
  const n = 120;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const a = from + t * turns * TAU;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const k = (Math.abs(c) ** square + Math.abs(s) ** square) ** (-1 / square) * (0.97 + 0.07 * t + 0.012 * Math.sin(p + a * 2) + 0.01 * Math.sin(q + a * 3));
    return [cx + rx * k * c, cy + ry * k * s - rx * k * c * 0.012];
  });
}
/** A box with round corners, the pen passing its own start. */
function box(x, y, w, h, r, { seed = 2, over = 0.04, sway = 5 } = {}) {
  const g = rand(seed);
  const j = () => (g() - 0.5) * 2 * sway;
  const p = [];
  const side = (a, b, across) => { const m = j(); for (let i = 0; i <= 14; i++) { const t = i / 14; const o = Math.sin(t * Math.PI) * m; p.push([lerp(a[0], b[0], t) + (across ? 0 : o), lerp(a[1], b[1], t) + (across ? o : 0)]); } };
  const turn = (cx, cy, a) => p.push(...arc(cx, cy, r, r, a + 0.12, a + Math.PI / 2 - 0.12, 8));
  side([x + r, y], [x + w - r, y], true); turn(x + w - r, y + r, -Math.PI / 2);
  side([x + w, y + r], [x + w, y + h - r], false); turn(x + w - r, y + h - r, 0);
  side([x + w - r, y + h], [x + r, y + h], true); turn(x + r, y + h - r, Math.PI / 2);
  side([x, y + h - r], [x, y + r], false); turn(x + r, y + r, Math.PI);
  return [...p, ...p.slice(0, Math.round(p.length * over)).map(([a, b], i) => [a, b - i * 0.8])];
}
/** The two strokes of an arrow head at the end of a line. */
function head(points, size, spread = 0.55) {
  const e = points.at(-1);
  const b = points[Math.max(0, points.length - 9)];
  const a = Math.atan2(e[1] - b[1], e[0] - b[0]) + Math.PI;
  return [a + spread, a - spread].map((d) => [[e[0] + size * Math.cos(d), e[1] + size * Math.sin(d)], [e[0] + size * 0.5 * Math.cos(d * 0.98 + a * 0.02), e[1] + size * 0.5 * Math.sin(d * 0.98 + a * 0.02)], e]);
}
/** A spoken line as a wave between two points: quiet, loud, quiet, with the pauses of real speech. */
function wave(x0, x1, y, height, { seed = 5, pitch = 34 } = {}) {
  const r = rand(seed);
  const n = Math.round((x1 - x0) / pitch) * 2;
  const p = [[x0, y]];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const loud = Math.sin(t * Math.PI) ** 0.8 * (0.35 + 0.65 * Math.abs(Math.sin(t * 9.5 + seed)));
    p.push([lerp(x0, x1, t), y + (i % 2 ? -1 : 1) * height * loud * (0.7 + 0.3 * r())]);
  }
  return [...p, [x1, y]];
}
