// MotionScheme.expressive() from androidx.compose.material3 (ExpressiveMotionTokens),
// turned into CSS `<duration> linear(...)` values.
const SPECS = {
  "spatial-default": [0.8, 380],
  "spatial-fast": [0.6, 800],
  "spatial-slow": [0.8, 200],
  "effects-default": [1, 1600],
  "effects-fast": [1, 3800],
  "effects-slow": [1, 800],
} as const;

/** Position of a unit-mass spring going 0 -> 1, damping ratio z, stiffness k. */
export function spring(z: number, k: number) {
  const w0 = Math.sqrt(k);
  return (t: number) => {
    if (z < 1) {
      const wd = w0 * Math.sqrt(1 - z * z);
      return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
    }
    return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  };
}

export function springDuration(z: number, k: number, threshold = 0.001) {
  const f = spring(z, k);
  let end = 0;
  for (let t = 0; t < 6; t += 0.002) if (Math.abs(1 - f(t)) > threshold) end = t;
  return end + 0.002;
}

function cssSpring(z: number, k: number) {
  const f = spring(z, k);
  const dur = springDuration(z, k);
  const n = Math.max(24, Math.round(dur * 90));
  const pts = Array.from({ length: n + 1 }, (_, i) => +f((dur * i) / n).toFixed(4));
  pts[n] = 1;
  return `${Math.round(dur * 1000)}ms linear(${pts.join(",")})`;
}

export function installMotion() {
  const root = document.documentElement.style;
  for (const [name, [z, k]] of Object.entries(SPECS)) root.setProperty(`--${name}`, cssSpring(z, k));
}
