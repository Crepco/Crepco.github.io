// The route of the thread. Seen from the ground it is a labyrinth; seen from
// far enough up it is one word, written in a single stroke.
//
// Units are metres-ish, y is "up the page" here and becomes -z in the world.

const a = (ox, last) => [
  [ox + 7, 8], [ox + 13, 23], [ox + 21, 35.5], [ox + 31, 39.5], [ox + 39.5, 36],
  [ox + 40, 38.6], [ox + 30, 41], [ox + 17, 36], [ox + 9.5, 22], [ox + 11, 7],
  [ox + 21, 0], [ox + 32, 5], [ox + 39, 20], [ox + 42, 36], [ox + 44, 37], [ox + 44.6, 26],
  [ox + 45, 10], ...(last || [[ox + 49, 1.5], [ox + 56, 1]]),
];

export const LETTERS = [
  { id: 'h', pts: [[-62, 3], [-46, 2], [-30, 3], [-14, 8], [3, 22], [16, 44], [22, 66], [19, 81], [11, 85], [5, 76], [3, 56], [3, 30], [3, 5], [5, 0], [7.4, 5], [10, 20], [18, 35], [28, 39.5], [35, 33], [36.4, 18], [38, 5], [43, 0.5]] },
  { id: 'a', pts: a(46) },
  { id: 'm', pts: [[108, 7], [113, 24], [117, 37], [120, 38], [121, 26], [121, 5], [122.8, 0], [125, 5], [128, 22], [135, 36], [143, 38], [147.5, 29], [148, 5], [149.8, 0], [152, 5], [155, 22], [162, 36], [170, 38], [174.6, 29], [175.4, 10], [179, 1.5], [186, 1]] },
  { id: 'z', pts: [[192, 8], [197, 24], [204, 36], [214, 38.6], [226, 37], [231, 38], [229, 33], [218, 19], [206, 4], [205, 0], [210, 0], [222, 1.5], [234, 0]] },
  { id: 'a2', pts: a(236, [[285, 2], [293, 1], [304, 5], [316, 14]]) },
];

export const BASE = LETTERS.flatMap((l) => l.pts);

// centripetal Catmull-Rom, then resampled to an even step
export function buildPath(step = 0.25) {
  const P = BASE.map(([x, y]) => [x, -y]);
  const raw = [];
  const T = (p, q) => Math.pow(Math.hypot(q[0] - p[0], q[1] - p[1]), 0.5) || 1e-4;
  for (let i = 0; i < P.length - 1; i++) {
    const p1 = P[i], p2 = P[i + 1];
    const p0 = P[i - 1] || [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]];
    const p3 = P[i + 2] || [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
    const t0 = 0, t1 = t0 + T(p0, p1), t2 = t1 + T(p1, p2), t3 = t2 + T(p2, p3);
    const L = (A, B, ta, tb, t) => [
      ((tb - t) * A[0] + (t - ta) * B[0]) / (tb - ta),
      ((tb - t) * A[1] + (t - ta) * B[1]) / (tb - ta)];
    for (let k = 0; k < 40; k++) {
      const t = t1 + (t2 - t1) * (k / 40);
      const A1 = L(p0, p1, t0, t1, t), A2 = L(p1, p2, t1, t2, t), A3 = L(p2, p3, t2, t3, t);
      const B1 = L(A1, A2, t0, t2, t), B2 = L(A2, A3, t1, t3, t);
      raw.push(L(B1, B2, t1, t2, t));
    }
  }
  raw.push(P[P.length - 1]);

  const out = [raw[0][0], raw[0][1]];
  let need = step, prev = raw[0];
  for (let i = 1; i < raw.length; i++) {
    let cur = raw[i], d = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    while (d >= need) {
      const k = need / d;
      prev = [prev[0] + (cur[0] - prev[0]) * k, prev[1] + (cur[1] - prev[1]) * k];
      out.push(prev[0], prev[1]);
      d -= need; need = step;
    }
    need -= d; prev = cur;
  }
  const n = out.length / 2;
  const xz = new Float32Array(out);

  // A gaussian-smoothed copy for the camera, so tight turns of the pen
  // become a gentle sway instead of whiplash.
  const soft = new Float32Array(xz.length);
  const R = Math.round(16 / step);
  for (let i = 0; i < n; i++) {
    let wx = 0, wz = 0, w = 0;
    for (let j = -R; j <= R; j += 2) {
      const q = Math.min(n - 1, Math.max(0, i + j));
      const g = Math.exp(-3.2 * (j / R) * (j / R));
      wx += xz[q * 2] * g; wz += xz[q * 2 + 1] * g; w += g;
    }
    soft[i * 2] = wx / w; soft[i * 2 + 1] = wz / w;
  }
  const length = (n - 1) * step;
  const sample = (arr) => (s, o) => {
    const f = Math.min(n - 1.001, Math.max(0, s / step)), i = f | 0, k = f - i;
    o.x = arr[i * 2] * (1 - k) + arr[i * 2 + 2] * k;
    o.z = arr[i * 2 + 1] * (1 - k) + arr[i * 2 + 3] * k;
    return o;
  };
  const nearest = (x, z, from = 0, to = length) => {
    let best = 1e9, bs = 0;
    for (let i = (from / step) | 0; i < Math.min(n, to / step); i++) {
      const d = (xz[i * 2] - x) ** 2 + (xz[i * 2 + 1] - z) ** 2;
      if (d < best) { best = d; bs = i * step; }
    }
    return bs;
  };
  return { xz, soft, n, step, length, at: sample(xz), atSoft: sample(soft), nearest };
}
