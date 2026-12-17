// MaterialShapes (androidx.compose.material3.MaterialShapes) and the indeterminate
// LoadingIndicator. Outlines are sampled radially so shapes morph by interpolating radii.
import { spring, springDuration } from "./motion";

type P = [number, number];
interface Pt { p: P; r?: number }

const C: P = [0.5, 0.5];
const rad = (d: number) => (d * Math.PI) / 180;

function rotate(p: P, a: number, c: P = [0, 0]): P {
  const [x, y] = [p[0] - c[0], p[1] - c[1]];
  return [c[0] + x * Math.cos(a) - y * Math.sin(a), c[1] + x * Math.sin(a) + y * Math.cos(a)];
}

/** customPolygon(points, reps, center, mirroring) */
function custom(points: Pt[], reps: number, mirroring = false): Pt[] {
  const ang = points.map((q) => Math.atan2(q.p[1] - C[1], q.p[0] - C[0]));
  const dist = points.map((q) => Math.hypot(q.p[0] - C[0], q.p[1] - C[1]));
  const out: Pt[] = [];
  const at = (a: number, d: number): P => [C[0] + Math.cos(a) * d, C[1] + Math.sin(a) * d];
  if (!mirroring) {
    for (let i = 0; i < reps; i++)
      points.forEach((q, j) => out.push({ p: at(ang[j]! + ((2 * Math.PI) / reps) * i, dist[j]!), r: q.r }));
    return out;
  }
  const n = reps * 2;
  const section = (2 * Math.PI) / n;
  for (let it = 0; it < n; it++)
    for (let k = 0; k < points.length; k++) {
      const j = it % 2 === 0 ? k : points.length - 1 - k;
      if (j > 0 || it % 2 === 0) {
        const a = section * it + (it % 2 === 0 ? ang[j]! : section - ang[j]! + 2 * ang[0]!);
        out.push({ p: at(a, dist[j]!), r: points[j]!.r });
      }
    }
  return out;
}

function star(n: number, inner: number, r: number, rot = 0): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI / n) * i + rot;
    out.push({ p: [Math.cos(a) * (i % 2 ? inner : 1), Math.sin(a) * (i % 2 ? inner : 1)], r });
  }
  return out;
}

/** Closed outline with each corner rounded by an arc-like fillet of the given radius. */
function outline(vs: Pt[]): P[] {
  const out: P[] = [];
  const n = vs.length;
  for (let i = 0; i < n; i++) {
    const v = vs[i]!.p, a = vs[(i + n - 1) % n]!.p, b = vs[(i + 1) % n]!.p;
    const r = vs[i]!.r ?? 0;
    const d1: P = [a[0] - v[0], a[1] - v[1]], d2: P = [b[0] - v[0], b[1] - v[1]];
    const l1 = Math.hypot(...d1), l2 = Math.hypot(...d2);
    const cos = (d1[0] * d2[0] + d1[1] * d2[1]) / (l1 * l2);
    const half = Math.acos(Math.min(1, Math.max(-1, cos))) / 2;
    const cut = Math.min(r / Math.tan(half || 1e-6), l1 / 2, l2 / 2);
    if (r <= 0 || cut <= 1e-6) { out.push(v); continue; }
    const s: P = [v[0] + (d1[0] / l1) * cut, v[1] + (d1[1] / l1) * cut];
    const e: P = [v[0] + (d2[0] / l2) * cut, v[1] + (d2[1] / l2) * cut];
    for (let t = 0; t <= 8; t++) {
      const u = t / 8;
      out.push([(1 - u) ** 2 * s[0] + 2 * u * (1 - u) * v[0] + u * u * e[0], (1 - u) ** 2 * s[1] + 2 * u * (1 - u) * v[1] + u * u * e[1]]);
    }
  }
  return out;
}

const SAMPLES = 160;

/** Normalised (fits a unit box, centred) radii around the bounding-box centre. */
function sample(poly: P[]): number[] {
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = Math.max(x1 - x0, y1 - y0);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const q = poly.map((p): P => [(p[0] - cx) / s, (p[1] - cy) / s]);
  const radii: number[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const a = (2 * Math.PI * i) / SAMPLES;
    const dx = Math.cos(a), dy = Math.sin(a);
    let best = 0;
    for (let j = 0; j < q.length; j++) {
      const [p, r] = [q[j]!, q[(j + 1) % q.length]!];
      const ex = r[0] - p[0], ey = r[1] - p[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = (p[0] * ey - p[1] * ex) / den;
      const u = (p[0] * dy - p[1] * dx) / den;
      if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9) best = Math.max(best, t);
    }
    radii.push(best);
  }
  return radii;
}

const squash = (poly: P[], sx: number, sy: number, rot: number): P[] =>
  poly.map((p) => rotate([p[0] * sx, p[1] * sy], rot));

const t = (pts: Pt[], rot: number): Pt[] => pts.map((q) => ({ ...q, p: rotate(q.p, rot) }));
const circlePoly = (): P[] => Array.from({ length: 96 }, (_, i): P => [Math.cos((i / 96) * 2 * Math.PI) / 2, Math.sin((i / 96) * 2 * Math.PI) / 2]);

// The seven shapes of LoadingIndicatorDefaults.IndeterminateIndicatorPolygons.
export const SHAPES: number[][] = [
  // SoftBurst
  sample(outline(custom([{ p: [0.193, 0.277], r: 0.053 }, { p: [0.176, 0.055], r: 0.053 }], 10))),
  // Cookie9Sided
  sample(outline(t(star(9, 0.8, 0.5), rad(-90)))),
  // Pentagon
  sample(outline(custom([{ p: [0.5, -0.009], r: 0.172 }, { p: [1.03, 0.365], r: 0.164 }, { p: [0.828, 0.97], r: 0.169 }], 1, true))),
  // Pill
  sample(outline(custom([{ p: [0.961, 0.039], r: 0.426 }, { p: [1.001, 0.428] }, { p: [1.0, 0.609], r: 1.0 }], 2, true))),
  // Sunny
  sample(outline(star(8, 0.8, 0.15))),
  // Cookie4Sided
  sample(outline(custom([{ p: [1.237, 1.236], r: 0.258 }, { p: [0.5, 0.918], r: 0.233 }], 4))),
  // Oval
  sample(squash(circlePoly(), 1, 0.64, rad(-45))),
];

const MAX_R = Math.max(...SHAPES.flat());
const ACTIVE_SCALE = 38 / 48;
const MORPH_INTERVAL = 650;
const ROTATION_MS = 4666;
const MORPH = spring(0.6, 200);
const MORPH_MS = springDuration(0.6, 200, 0.1) * 1000;

function path(radii: number[], scale: number) {
  let d = "";
  for (let i = 0; i < SAMPLES; i++) {
    const a = (2 * Math.PI * i) / SAMPLES;
    d += `${i ? "L" : "M"}${(Math.cos(a) * radii[i]! * scale).toFixed(4)} ${(Math.sin(a) * radii[i]! * scale).toFixed(4)}`;
  }
  return d + "Z";
}

/** M3 Expressive LoadingIndicator; `contained` adds the PrimaryContainer circle. */
export function loadingIndicator(contained = false): HTMLElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "-0.5 -0.5 1 1");
  const g = document.createElementNS(ns, "g");
  const shape = document.createElementNS(ns, "path");
  g.append(shape);
  if (contained) {
    const bg = document.createElementNS(ns, "circle");
    bg.setAttribute("r", "0.5");
    bg.setAttribute("class", "bg");
    svg.append(bg);
  }
  svg.append(g);
  const el = document.createElement("div");
  el.className = `loading-indicator${contained ? " contained" : ""}`;
  el.setAttribute("role", "progressbar");
  el.append(svg);

  const scale = ACTIVE_SCALE / (2 * MAX_R);
  const start = performance.now();
  const tick = (now: number) => {
    if (!el.isConnected && now - start > 100) return;
    const elapsed = Math.max(0, now - start);
    const step = Math.floor(elapsed / MORPH_INTERVAL);
    const local = elapsed - step * MORPH_INTERVAL;
    const p = local >= MORPH_MS ? 1 : MORPH(local / 1000);
    const from = SHAPES[step % SHAPES.length]!, to = SHAPES[(step + 1) % SHAPES.length]!;
    shape.setAttribute("d", path(from.map((r, i) => r + (to[i]! - r) * p), scale));
    // morphProgress * 90 + (quarter turns so far) + global rotation
    const angle = Math.min(p, 1) * 90 + ((step * 90 + 90) % 360) + ((elapsed % ROTATION_MS) / ROTATION_MS) * 360;
    g.setAttribute("transform", `rotate(${angle.toFixed(2)})`);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return el;
}

/** A static Cookie9Sided shape, as used for avatars and marks. */
export function materialShape(): HTMLElement {
  const el = document.createElement("div");
  el.innerHTML = `<svg viewBox="-0.5 -0.5 1 1"><path d="${path(SHAPES[1]!, 0.9)}"/></svg>`;
  el.className = "shape-mark";
  return el;
}
