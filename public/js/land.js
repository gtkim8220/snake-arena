// 10,000제곱킬로미터 땅: 여섯 가지 지형을 계산으로 만들어요 (그림 파일 없음)
export const TILE = 10000; // 땅 그림 한 장이 덮는 넓이(m)
const H = new Uint8Array(512); { let a = 90210; const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { a = Math.imul(a, 1103515245) + 12345 >>> 0; const j = (a >>> 8) % (i + 1);[p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) H[i] = p[i & 255]; }
export function noise(x, y, per = 256) { const X = Math.floor(x), Y = Math.floor(y), f = x - X, g = y - Y, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), m = i => ((i % per) + per) % per, a = m(X), b = m(X + 1), c = m(Y), d = m(Y + 1), h = (i, j) => H[H[i & 255] + (j & 255)] / 255; return (h(a, c) * (1 - u) + h(b, c) * u) * (1 - v) + (h(a, d) * (1 - u) + h(b, d) * u) * v; }
export function fbm(x, y, o, per = 256) { let s = 0, a = 0.5, t = 0; for (let i = 0; i < o; i++) { s += noise(x, y, per) * a; t += a; a *= 0.5; x *= 2; y *= 2; per *= 2; } return s / t; }
export const BIOMES = [["달빛 초원", "🌿"], ["노을 사막", "🏜️"], ["눈꽃 벌판", "❄️"], ["불꽃 화산", "🌋"], ["수정 숲", "🔮"], ["거울 호수", "💧"]];
const COL = [[38, 104, 74], [178, 124, 78], [116, 150, 190], [58, 38, 44], [74, 56, 132], [24, 92, 140]];
const ss = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
const out = new Float64Array(6);
export function weights(x, y) {
  const u = x / TILE * 3.4, v = y / TILE * 3.4, wx = fbm(u * 2 + 9, v * 2 + 3, 3) - 0.5, wy = fbm(u * 2 + 31, v * 2 + 17, 3) - 0.5;
  const t = noise(u + wx * 1.5 + 5.2, v + wy * 1.5 + 1.3), m = noise(u + wx * 1.5 + 40.7, v + wy * 1.5 + 22.1), l = noise(u * 1.5 + wx * 1.7 + 70.3, v * 1.5 + wy * 1.7 + 61.8);
  const hot = ss(0.44, 0.48, t), cold = ss(0.31, 0.275, t), wet = ss(0.5, 0.58, m), lake = ss(0.785, 0.81, l), mid = Math.max(0, 1 - hot - cold), cr = ss(0.68, 0.74, m);
  out[1] = hot * wet; out[3] = hot * (1 - wet); out[2] = cold; out[4] = mid * cr; out[0] = mid * (1 - cr); for (let i = 0; i < 5; i++) out[i] *= 1 - lake; out[5] = lake; return out;
}
export function biomeAt(x, y) { const w = weights(x, y); let b = 0; for (let i = 1; i < 6; i++) if (w[i] > w[b]) b = i; return b; }
// 맵 전체를 한 번에 그리면 너무 커서, 내 둘레 10km 만 그려 두고 움직인 만큼만 새로 칠해요 (끝과 끝이 이어진 그림)
export class Land {
  constructor(n = 512) { this.n = n; this.st = TILE / n; this.base = new Uint8ClampedArray(n * n * 4); this.kind = new Uint8ClampedArray(n * n * 4); this.gx = this.gy = 1e9; this.cv = document.createElement("canvas"); this.cv.width = this.cv.height = n; this.g = this.cv.getContext("2d"); }
  dot(X, Y) {
    const n = this.n, k = (((X % n) + n) % n + (((Y % n) + n) % n) * n) * 4, w = weights((X + 0.5) * this.st, (Y + 0.5) * this.st), f = 0.82 + fbm(X / 14, Y / 14, 3) * 0.4, B = this.base, K = this.kind; let r = 0, g = 0, b = 0; for (let q = 0; q < 6; q++) { r += COL[q][0] * w[q]; g += COL[q][1] * w[q]; b += COL[q][2] * w[q]; }
    B[k] = r * f; B[k + 1] = g * f; B[k + 2] = b * f; B[k + 3] = 255; K[k] = w[3] * 255; K[k + 1] = w[5] * 255; K[k + 2] = w[2] * 255; K[k + 3] = w[4] * 255;
  }
  // 새로 칠한 줄마다 put(x, y, 너비, 높이) 를 불러요
  move(x, y, put) {
    const n = this.n, gx = Math.round(x / this.st) - n / 2, gy = Math.round(y / this.st) - n / 2, dx = gx - this.gx, dy = gy - this.gy; if (!dx && !dy) return; const m = v => ((v % n) + n) % n;
    if (!(Math.abs(dx) < n / 2 && Math.abs(dy) < n / 2)) { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.dot(gx + i, gy + j); this.gx = gx; this.gy = gy; put(0, 0, n, n); return; }
    for (let i = 0; i < Math.abs(dx); i++) { const X = dx > 0 ? this.gx + n + i : this.gx - 1 - i; for (let j = 0; j < n; j++) this.dot(X, this.gy + j); put(m(X), 0, 1, n); } this.gx = gx;
    for (let i = 0; i < Math.abs(dy); i++) { const Y = dy > 0 ? this.gy + n + i : this.gy - 1 - i; for (let j = 0; j < n; j++) this.dot(this.gx + j, Y); put(0, m(Y), n, 1); } this.gy = gy;
  }
  part(src, x, y, w, h) { const n = this.n; if (w === n && h === n) return src; const o = new Uint8ClampedArray(w * h * 4); for (let j = 0; j < h; j++) o.set(src.subarray(((y + j) * n + x) * 4, ((y + j) * n + x + w) * 4), j * w * 4); return o; }
}
export function bakeNoise(n = 256) {
  const d = new Uint8Array(n * n * 4), P = 14, pts = []; for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) pts.push([i + H[i * 7 + j * 31 & 255] / 255, j + H[i * 13 + j * 57 + 9 & 255] / 255]);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 4) {
    d[k] = fbm(i / n * 6, j / n * 6, 5, 6) * 255; d[k + 1] = fbm(i / n * 5 + 0.37, j / n * 5 + 0.61, 4, 5) * 255; const h = H[H[(i * 3 + 11) & 255] + (j * 5 & 255)] ^ H[(i * 7 + j * 13) & 255]; d[k + 2] = h > 250 ? 255 : 0;
    const x = i / n * P, y = j / n * P, cx = x | 0, cy = y | 0; let a = 9, b = 9; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const X = (cx + p + P) % P, Y = (cy + q + P) % P, o = pts[X + Y * P], e = Math.hypot(o[0] - X + cx + p - x, o[1] - Y + cy + q - y); if (e < a) { b = a; a = e; } else if (e < b) b = e; } d[k + 3] = Math.min(255, (b - a) * 255);
  }
  return { n, d };
}
