// AI 뱀의 생각: 먹이 찾기, 피하기, 앞길 막기, 둘러싸서 가두기
import { MAP, SP, CELL, GC, TAU, DT, angDiff, turnOf, speedOf, BOOST } from "./sim.js";

// gap 생각 간격, look 앞을 보는 거리, err 실수, atk 공격성, run 달리기, hum 사람을 노릴 확률, pack 한 사람을 한꺼번에 노리는 수
// slow 빠르기, grow 먹이를 먹고 크는 정도, big 처음 크기 차이, me 사람의 처음 점수, safe 사람이 처음에 안 다치는 시간(초)
export const HEARTS = [5, 3, 1, 0]; // AI 대결에서만 쓰는 하트
export const LEVEL = [
  { gap: 0.42, look: 0.58, err: 0.36, atk: 0, run: 0.05, hum: 0, pack: 0, slow: 0.82, grow: 0.4, big: 30, me: 200, safe: 10 },
  { gap: 0.32, look: 0.66, err: 0.26, atk: 0.1, run: 0.15, hum: 0.08, pack: 1, slow: 0.89, grow: 0.55, big: 50, me: 150, safe: 8 },
  { gap: 0.22, look: 0.88, err: 0.13, atk: 0.3, run: 0.4, hum: 0.35, pack: 2, slow: 0.95, grow: 0.75, big: 100, me: 120, safe: 6 },
  { gap: 0.12, look: 1.15, err: 0.04, atk: 0.75, run: 0.8, hum: 1, pack: 5, slow: 1, grow: 1, big: 160, me: 100, safe: 4 }];
const K = 28, clr = new Float64Array(K);

export function makeBrain(diff, r) {
  const l = LEVEL[diff] || LEVEL[1], v = 0.7 + r() * 0.6; // 같은 난이도여도 성격이 조금씩 달라요
  return { gap: l.gap, look: l.look * (0.9 + r() * 0.2), err: l.err, hum: l.hum, pack: l.pack, atk: Math.min(1, l.atk * v), run: l.run * v, next: r() * 0.4, food: -1, gen: 0, prey: -1, until: 0, rest: 3 + r() * 6, wander: r() * TAU, side: r() < 0.5 ? 1 : -1 };
}
function mark(ang, half, d) { const a = Math.ceil((ang - half) / TAU * K), b = Math.floor((ang + half) / TAU * K); if (b < a) { const k = ((Math.round(ang / TAU * K) % K) + K) % K; if (d < clr[k]) clr[k] = d; return; } for (let i = a; i <= b; i++) { const k = ((i % K) + K) % K; if (d < clr[k]) clr[k] = d; } }

function findFood(w, s, b) {
  const cx = s.x / CELL | 0, cy = s.y / CELL | 0, tr = speedOf(s.w) / turnOf(s.w); let best = 0, id = -1;
  for (let j = Math.max(0, cy - 1); j <= Math.min(GC - 1, cy + 1); j++) for (let i = Math.max(0, cx - 1); i <= Math.min(GC - 1, cx + 1); i++) for (const f of w.cells[i + j * GC]) {
    const dx = w.fx[f] - s.x, dy = w.fy[f] - s.y, d = Math.hypot(dx, dy), t = Math.abs(angDiff(Math.atan2(dy, dx), s.a));
    if (d < tr * 2 && t > 0.9 + d / tr * 0.3) continue; // 너무 급하게 돌아야 하면 그냥 지나가요
    const q = Math.pow(w.fv[f], 0.8) / (d + 70 + t * 90); if (q > best) { best = q; id = f; }
  }
  b.food = id; b.gen = id < 0 ? 0 : w.fg[id];
}

export function think(w, s) {
  const b = s.brain, r = w.rnd; if (w.t < b.next) return; b.next = w.t + b.gap * (0.8 + r() * 0.4);
  const v = speedOf(s.w), R = 200 + s.r * 7 + v * 1.3 * b.look, danger = v * 0.95 * b.look + s.w * 1.6; clr.fill(R);
  let prey = null, pd = 1e9, bigNear = false;
  for (const o of w.snakes) {
    if (o === s || !o.alive || s.x < o.x0 - R || s.x > o.x1 + R || s.y < o.y0 - R || s.y > o.y1 + R) continue;
    const X = o.px, Y = o.py, sum = s.r * 0.75 + o.r + 9, st = o.r > 24 ? 2 : 1;
    for (let i = X.length - 1; i >= 0;) { const dx = X[i] - s.x, dy = Y[i] - s.y, d = Math.hypot(dx, dy); if (d > R + sum) { i -= Math.max(1, (d - R - sum) / (SP + 1) | 0); continue; } mark(Math.atan2(dy, dx), d <= sum ? 1.3 : Math.asin(sum / d), Math.max(0, d - sum)); i -= st; }
    const hd = Math.hypot(o.x - s.x, o.y - s.y), ov = o.v || v; // 상대 머리가 곧 갈 자리도 피해요
    if (hd < R + 200) for (let t = 0.15; t < 0.75 * b.look; t += 0.15) { const dx = o.x + Math.cos(o.a) * ov * t - s.x, dy = o.y + Math.sin(o.a) * ov * t - s.y, d = Math.hypot(dx, dy); mark(Math.atan2(dy, dx), d <= sum ? 1.1 : Math.asin(sum / d), Math.max(10, d - sum)); }
    if (hd < 420 && o.boosting && Math.abs(angDiff(Math.atan2(s.y - o.y, s.x - o.x), o.a)) < 0.8) bigNear = true;
    if (hd < 780 && hd < pd && w.t > o.shield && (!o.human || r() < b.hum && w.snakes.filter(q => !q.human && q.alive && q.brain && q.brain.prey === o.id).length < b.pack)) { pd = hd; prey = o; }
  }
  for (let k = 0; k < K; k++) { const a = k / K * TAU, c = Math.cos(a), q = Math.sin(a), tx = c > 1e-6 ? (MAP - s.x) / c : c < -1e-6 ? -s.x / c : 1e9, ty = q > 1e-6 ? (MAP - s.y) / q : q < -1e-6 ? -s.y / q : 1e9, d = Math.max(0, Math.min(tx, ty) - s.r - 14); if (d < clr[k]) clr[k] = d; }

  let want = b.wander, boost = false, close = 0.55;
  // 사냥: 가끔 마음먹고 앞길을 막거나, 몸이 충분히 길면 빙 둘러싸요
  if (b.prey >= 0) { const o = w.snakes[b.prey]; if (!o.alive || w.t > b.until || Math.hypot(o.x - s.x, o.y - s.y) > 1000) { b.prey = -1; b.rest = w.t + (3 + r() * 9) * (1.5 - b.atk); } }
  if (b.prey < 0 && prey && w.t > b.rest && r() < b.atk * 0.35 && s.score > 130) { b.prey = prey.id; b.until = w.t + 3 + b.atk * 4; b.side = angDiff(Math.atan2(s.y - prey.y, s.x - prey.x), prey.a) > 0 ? 1 : -1; }
  if (b.prey >= 0) {
    const o = w.snakes[b.prey], dx = o.x - s.x, dy = o.y - s.y, d = Math.hypot(dx, dy), ring = 90 + s.w * 1.5 + o.w * 2;
    if (s.len > TAU * ring * 0.95 && d < ring * 2.4) { // 가두기: 상대를 가운데 두고 원을 그려요
      const out = Math.atan2(s.y - o.y, s.x - o.x), sp = angDiff(s.a, out) > 0 ? 1 : -1; want = out + sp * (Math.PI / 2 + Math.max(-0.7, Math.min(0.7, (d - ring) / ring))); boost = r() < b.run; close = 0.35; b.until += b.gap * 0.7;
    } else { // 앞지르기: 상대가 갈 곳보다 조금 앞을 노려요
      const t = Math.min(1.3, d / (v * BOOST) + 0.35), ov = o.v || v; want = Math.atan2(o.y + Math.sin(o.a) * ov * t - s.y, o.x + Math.cos(o.a) * ov * t - s.x); boost = d < 560 && r() < b.run + 0.2 && s.score > 160; close = 0.42;
    }
  } else {
    if (b.food < 0 || w.fc[b.food] < 0 || w.fg[b.food] !== b.gen || r() < 0.12) findFood(w, s, b);
    const f = w.fest, fd = f ? Math.hypot(f.x - s.x, f.y - s.y) : 1e9;
    if (f && fd > f.r && fd < 2600 && (s.id * 7 + (f.x | 0)) % 10 < 6) { want = Math.atan2(f.y - s.y, f.x - s.x); boost = s.score > 400 && fd < 900 && r() < b.run * 0.4; }
    else if (b.food >= 0) { const dx = w.fx[b.food] - s.x, dy = w.fy[b.food] - s.y; want = Math.atan2(dy, dx); if (w.fv[b.food] > 11 && w.fk[b.food] === 1 && dx * dx + dy * dy > 14400 && s.score > 140) boost = r() < b.run; }
    else { if (r() < 0.05) b.wander += (r() - 0.5) * 2; want = b.wander; }
  }
  want += (r() - 0.5) * b.err * 2;
  // 여러 방향 가운데 "가고 싶은 쪽"이면서 "막히지 않은 쪽"을 골라요
  // 돌아가는 길목이 막혀 있으면(벽이나 몸이 바로 옆이면) 그쪽으로는 돌지 않아요.
  const need = danger * (close + 0.45), tr = v / turnOf(s.w) * 1.7 + s.r, h0 = Math.round(s.a / TAU * K); let bs = -1e9, bk = 0, bd = 1, bn = 0;
  for (const dir of [1, -1]) {
    let sum = 0;
    for (let n = 0; n <= K / 2; n++) {
      const k = (((h0 + dir * n) % K) + K) % K, a = k / K * TAU, l = clr[(k + K - 1) % K], m = clr[(k + 1) % K], c = Math.min(clr[k], (l + clr[k] * 2 + m) / 4), u = Math.max(0, 1 - c / need), z = n > 1 ? sum / (n - 1) : 0;
      const q = -Math.abs(angDiff(a, want)) - Math.abs(angDiff(a, s.a)) * 0.22 - u * u * 9 - u * 1.2 - z * 7; if (q > bs) { bs = q; bk = k; bd = dir; bn = n; } if (n) sum += Math.max(0, 1 - clr[k] / tr);
    }
  }
  let a = bk / K * TAU; if (Math.abs(angDiff(a, want)) < TAU / K && clr[bk] > need * 0.9) a = want;
  if (bn > K * 0.3) a = s.a + bd * 1.9; // 크게 돌 때는 고른 쪽으로 끝까지 돌아요
  const ahead = clr[((Math.round(s.a / TAU * K) % K) + K) % K];
  if (ahead < danger * 0.75) { boost = false; b.next = Math.min(b.next, w.t + DT * 2); }
  if (bigNear && !boost && ahead > danger * 1.1 && s.score > 150 && r() < b.run * 0.6) boost = true;
  s.want = a; s.boost = boost;
}
