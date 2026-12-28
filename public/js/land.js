// 100제곱킬로미터 땅: 여섯 가지 지형을 계산으로 만들어요 (그림 파일 없음)
import { MAP } from "./sim.js";
const H = new Uint8Array(512); { let a = 90210; const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { a = Math.imul(a, 1103515245) + 12345 >>> 0; const j = (a >>> 8) % (i + 1);[p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) H[i] = p[i & 255]; }
export function noise(x, y, per = 256) { const X = Math.floor(x), Y = Math.floor(y), f = x - X, g = y - Y, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), m = i => ((i % per) + per) % per, a = m(X), b = m(X + 1), c = m(Y), d = m(Y + 1), h = (i, j) => H[H[i & 255] + (j & 255)] / 255; return (h(a, c) * (1 - u) + h(b, c) * u) * (1 - v) + (h(a, d) * (1 - u) + h(b, d) * u) * v; }
export function fbm(x, y, o, per = 256) { let s = 0, a = 0.5, t = 0; for (let i = 0; i < o; i++) { s += noise(x, y, per) * a; t += a; a *= 0.5; x *= 2; y *= 2; per *= 2; } return s / t; }
export const BIOMES = [["달빛 초원", "🌿"], ["노을 사막", "🏜️"], ["눈꽃 벌판", "❄️"], ["불꽃 화산", "🌋"], ["수정 숲", "🔮"], ["거울 호수", "💧"]];
const COL = [[38, 104, 74], [178, 124, 78], [116, 150, 190], [58, 38, 44], [74, 56, 132], [24, 92, 140]];
const ss = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
const out = new Float64Array(6);
export function weights(x, y) {
  const u = x / MAP * 3.4, v = y / MAP * 3.4, wx = fbm(u * 2 + 9, v * 2 + 3, 3) - 0.5, wy = fbm(u * 2 + 31, v * 2 + 17, 3) - 0.5;
  const t = noise(u + wx * 1.5 + 5.2, v + wy * 1.5 + 1.3), m = noise(u + wx * 1.5 + 40.7, v + wy * 1.5 + 22.1), l = noise(u * 1.5 + wx * 1.7 + 70.3, v * 1.5 + wy * 1.7 + 61.8);
  const hot = ss(0.44, 0.48, t), cold = ss(0.31, 0.275, t), wet = ss(0.5, 0.58, m), lake = ss(0.785, 0.81, l), mid = Math.max(0, 1 - hot - cold), cr = ss(0.68, 0.74, m);
  out[1] = hot * wet; out[3] = hot * (1 - wet); out[2] = cold; out[4] = mid * cr; out[0] = mid * (1 - cr); for (let i = 0; i < 5; i++) out[i] *= 1 - lake; out[5] = lake; return out;
}
export function biomeAt(x, y) { const w = weights(x, y); let b = 0; for (let i = 1; i < 6; i++) if (w[i] > w[b]) b = i; return b; }
export function bakeLand(n = 512) {
  const base = new Uint8ClampedArray(n * n * 4), kind = new Uint8ClampedArray(n * n * 4);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 4) {
    const w = weights((i + 0.5) / n * MAP, (j + 0.5) / n * MAP), f = 0.82 + fbm(i / 14, j / 14, 3) * 0.4; let r = 0, g = 0, b = 0; for (let q = 0; q < 6; q++) { r += COL[q][0] * w[q]; g += COL[q][1] * w[q]; b += COL[q][2] * w[q]; }
    base[k] = r * f; base[k + 1] = g * f; base[k + 2] = b * f; base[k + 3] = 255; kind[k] = w[3] * 255; kind[k + 1] = w[5] * 255; kind[k + 2] = w[2] * 255; kind[k + 3] = w[4] * 255;
  }
  return { n, base, kind };
}
export function bakeNoise(n = 256) {
  const d = new Uint8Array(n * n * 4), P = 14, pts = []; for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) pts.push([i + H[i * 7 + j * 31 & 255] / 255, j + H[i * 13 + j * 57 + 9 & 255] / 255]);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 4) {
    d[k] = fbm(i / n * 6, j / n * 6, 5, 6) * 255; d[k + 1] = fbm(i / n * 5 + 0.37, j / n * 5 + 0.61, 4, 5) * 255; const h = H[H[(i * 3 + 11) & 255] + (j * 5 & 255)] ^ H[(i * 7 + j * 13) & 255]; d[k + 2] = h > 250 ? 255 : 0;
    const x = i / n * P, y = j / n * P, cx = x | 0, cy = y | 0; let a = 9, b = 9; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const X = (cx + p + P) % P, Y = (cy + q + P) % P, o = pts[X + Y * P], e = Math.hypot(o[0] - X + cx + p - x, o[1] - Y + cy + q - y); if (e < a) { b = a; a = e; } else if (e < b) b = e; } d[k + 3] = Math.min(255, (b - a) * 255);
  }
  return { n, d };
}
