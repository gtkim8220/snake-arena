// 게임 규칙 엔진: 서버(온라인)와 브라우저(AI 대결)가 똑같은 이 파일을 써요.
// 단위는 미터(m)와 초(s). 맵은 100km × 100km = 10,000제곱킬로미터.
// 맵이 아주 넓어서 먹이와 AI 는 사람 둘레에만 두고, 사람이 움직이면 따라가요.
import { think, makeBrain, LEVEL } from "./ai.js";
import { randomSkin } from "./skins.js";

export const MAP = 100000, SLOTS = 40, DT = 1 / 25, SP = 16;
export const CELL = 500, GC = MAP / CELL;
export const START = 100, PER = 13, MAXFOOD = 40000; // PER: 한 칸(500m)에 놓이는 먹이 수
export const LOCAL = 4200, FAR = 6000; // 뱀들이 모이는 넓이, 이보다 멀어진 AI 는 사람 가까이로 옮겨요
export const lenOf = s => 220 * Math.pow(s / 100, 0.62);
export const widOf = s => 26 * Math.pow(s / 100, 0.3);
export const viewOf = s => 950 * Math.pow(widOf(s) / 26, 0.55); // 화면에 보이는 넓이의 제곱근
export const seeOf = s => viewOf(s) * 0.86 + 150; // 먹이를 보내는 거리
export const speedOf = w => 230 * Math.pow(w / 26, 0.22);
export const turnOf = w => 4.6 * Math.pow(w / 26, -0.5);
export const BOOST = 1.85, BOOST_MIN = 115;
export const TAU = Math.PI * 2;
export const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const NAMES = ("꼬물이 용용이 새벽별 바람돌이 콩이 두부 번개 은하수 말랑이 호떡 구름이 초코 까망이 달님 솜사탕 도토리 쭈욱이 감자 라온 미르 하늘이 깜찍이 보리 젤리 파도 단비 후추 만두 자두 별똥별 "
  + "찹쌀이 꼬불이 망고 여우비 산들이 누룽지 토리 반달 불꽃이 얼음이 땅콩 모찌 소나기 해솔 꾸물이 왕꿈틀 살구 무지개 식빵 나무늘보 참깨 노을 수박이 동글이 길쭉이 태풍 고구마 라면 눈송이 매콤이").split(" ");

export class World {
  constructor({ diff = 1, seed = 1 } = {}) {
    this.diff = diff; this.lv = LEVEL[diff] || LEVEL[1]; this.rnd = rng(seed); this.t = 0; this.tick = 0;
    this.snakes = []; this.ev = []; this.adds = []; this.dels = []; this.names = NAMES.slice().sort(() => this.rnd() - 0.5); this.ni = 0;
    this.fx = new Float32Array(MAXFOOD); this.fy = new Float32Array(MAXFOOD); this.fv = new Uint8Array(MAXFOOD); this.fh = new Uint8Array(MAXFOOD); this.fk = new Uint8Array(MAXFOOD);
    this.fc = new Int32Array(MAXFOOD).fill(-1); this.fi = new Int32Array(MAXFOOD); this.fg = new Uint32Array(MAXFOOD);
    this.free = []; for (let i = MAXFOOD - 1; i >= 0; i--) this.free.push(i);
    this.cells = Array.from({ length: GC * GC }, () => []); this.amb = new Uint16Array(GC * GC); this.act = new Map(); this.al = []; this.eyes = []; this.old = []; this.oldAt = 0;
    this.fest = null; this.nextFest = 12;
    this.hx = 9000 + this.rnd() * (MAP - 18000); this.hy = 9000 + this.rnd() * (MAP - 18000); // 이번 판이 열리는 곳
    for (let i = 0; i < SLOTS; i++) { const s = { id: i, alive: false, human: false, auto: false, px: [], py: [] }; this.snakes.push(s); this.newBot(s); this.spawn(s, true); }
    this.feed(); this.adds.length = this.ev.length = 0;
  }
  // ---- 먹이 ----
  addFood(x, y, v, h, k) {
    if (!this.free.length) return -1;
    x = clamp(x, 30, MAP - 30); y = clamp(y, 30, MAP - 30);
    const i = this.free.pop(), c = (x / CELL | 0) + (y / CELL | 0) * GC, l = this.cells[c];
    this.fx[i] = x; this.fy[i] = y; this.fv[i] = clamp(Math.round(v), 1, 255); this.fh[i] = h; this.fk[i] = k; this.fc[i] = c; this.fi[i] = l.length; l.push(i);
    if (k === 0) this.amb[c]++; else this.old.push(i, this.fg[i], this.t + (k === 2 ? 45 : 60));
    this.adds.push(i); return i;
  }
  delFood(i, eater) {
    const c = this.fc[i]; if (c < 0) return;
    const l = this.cells[c], last = l.pop(); if (last !== i) { l[this.fi[i]] = last; this.fi[last] = this.fi[i]; }
    if (this.fk[i] === 0) this.amb[c]--;
    this.fc[i] = -1; this.fg[i]++; this.dels.push(i, eater, c); this.reuse = this.reuse || []; this.reuse.push(i); // 번호는 다음 틱에 다시 써요
  }
  cluster(c) { // 칸 하나에 먹이 한 무더기
    const r = this.rnd, X = c % GC * CELL, Y = (c / GC | 0) * CELL, x = X + r() * CELL, y = Y + r() * CELL, n = 3 + (r() * 7 | 0), h = r() * 8 | 0, R = 40 + r() * 120, fit = (v, a) => { const q = v - a; return a + clamp(q < 0 ? -q : q >= CELL ? 2 * CELL - 1 - q : q, 1, CELL - 1); };
    for (let i = 0; i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * R; this.addFood(fit(x + Math.cos(a) * d, X), fit(y + Math.sin(a) * d, Y), r() < 0.12 ? 10 : 3 + (r() * 3 | 0), h, 0); }
  }
  // 뱀 둘레의 칸에만 먹이를 채우고, 아무도 없는 칸은 비워요
  feed() {
    for (const s of this.snakes) {
      if (!s.alive) continue; const R = s.human || this.eyes.includes(s.id) ? seeOf(Math.max(s.score, 400)) + 450 : 750, a = Math.max(0, (s.x - R) / CELL | 0), b = Math.min(GC - 1, (s.x + R) / CELL | 0), c = Math.max(0, (s.y - R) / CELL | 0), d = Math.min(GC - 1, (s.y + R) / CELL | 0);
      for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const k = i + j * GC; if (!this.act.has(k)) { this.al.push(k); while (this.amb[k] < PER - 2 && this.free.length > 3000) this.cluster(k); } this.act.set(k, this.tick); }
    }
    if (this.tick % 25 === 0) { let cut = false; for (const [k, at] of this.act) if (this.tick - at > 500) { for (const f of this.cells[k].slice()) if (this.fk[f] === 0) this.delFood(f, 255); this.act.delete(k); cut = true; } if (cut) this.al = [...this.act.keys()]; }
  }
  // 놀이가 벌어지는 곳: 살아 있는 사람들. 사람이 없으면 구경하는 뱀 둘레
  focus(not) {
    const l = this.snakes.filter(s => s.human && s.alive && s !== not); if (l.length) return l;
    const e = this.eyes.map(i => this.snakes[i]).filter(s => s && s.alive && s !== not); return e.length ? e : [{ x: this.hx, y: this.hy, score: 400 }];
  }
  quiet(F) { let b = F[0], n = 1e9; for (const f of F) { let c = this.rnd() * 0.9; for (const o of this.snakes) if (o.alive && !o.human && Math.hypot(o.x - f.x, o.y - f.y) < 4500) c++; if (c < n) { n = c; b = f; } } return b; } // 둘레에 AI 가 가장 적은 사람
  lay(s, x, y, a) {
    s.x = x; s.y = y; s.a = s.want = a; s.boost = s.boosting = false; s.px.length = s.py.length = 0; const n = Math.ceil(lenOf(s.score) / SP) + 1, c = Math.cos(a), q = Math.sin(a);
    for (let i = n; i >= 1; i--) { s.px.push(x - c * SP * i); s.py.push(y - q * SP * i); } this.size(s);
  }
  gather() { // 사람들에게서 너무 멀어진 AI 를 화면 밖 가까운 곳으로 옮겨요
    const F = this.focus(), r = this.rnd;
    for (const s of this.snakes) {
      if (!s.alive || s.human || this.eyes.includes(s.id) || F.some(f => Math.hypot(f.x - s.x, f.y - s.y) < FAR || s.x0 < f.x + 2700 && s.x1 > f.x - 2700 && s.y0 < f.y + 2700 && s.y1 > f.y - 2700)) continue;
      const f = this.quiet(F), L = lenOf(s.score);
      for (let k = 0; k < 10; k++) {
        const b = r() * TAU, d = Math.max(2600, seeOf(f.score) * 1.1 + 300) + r() * 1300, x = f.x + Math.cos(b) * d, y = f.y + Math.sin(b) * d, a = b + Math.PI + (r() - 0.5) * 1.6, tx = x - Math.cos(a) * L, ty = y - Math.sin(a) * L;
        if (Math.min(x, y, tx, ty) < 300 || Math.max(x, y, tx, ty) > MAP - 300 || F.some(q => Math.hypot(q.x - x, q.y - y) < 2500) || this.snakes.some(o => o !== s && o.alive && this.touch(o, x, y, 500))) continue;
        this.lay(s, x, y, a); s.shield = this.t + 2; s.brain.prey = s.brain.food = -1; this.ev.push({ t: "spawn", id: s.id }); break;
      }
    }
  }
  // ---- 뱀 ----
  newBot(s) { s.human = false; s.auto = true; s.name = this.names[this.ni++ % this.names.length]; s.skin = randomSkin(this.rnd); s.brain = makeBrain(this.diff, this.rnd); s.fresh = true; }
  spawn(s, first) {
    const r = this.rnd, F = first ? null : this.focus(s), f = F ? s.human ? F[r() * F.length | 0] : this.quiet(F) : { x: this.hx, y: this.hy }, near = F && (s.human || r() < 0.55); let bx = 0, by = 0, best = -1;
    for (let k = 0; k < 24; k++) {
      let x, y; if (near) { const a = r() * TAU, d = 1100 + r() * 1300; x = f.x + Math.cos(a) * d; y = f.y + Math.sin(a) * d; } else { x = f.x + (r() * 2 - 1) * LOCAL; y = f.y + (r() * 2 - 1) * LOCAL; }
      if (x < 500 || y < 500 || x > MAP - 500 || y > MAP - 500) continue;
      let d = 1e9; for (const o of this.snakes) if (o.alive && o !== s) { d = Math.min(d, Math.hypot(o.x - x, o.y - y)); if (this.touch(o, x, y, 350)) d = Math.min(d, 1); }
      if (d > best) { best = d; bx = x; by = y; } if (best > (near ? 900 : 1300)) break;
    }
    if (best < 0) { bx = clamp(f.x, 800, MAP - 800); by = clamp(f.y, 800, MAP - 800); }
    s.score = s.human ? this.lv.me : START + r() * (first ? this.lv.big : Math.min(60, this.lv.big)) | 0; s.kills = 0; s.best = s.score; s.born = this.t; s.alive = true; s.shield = this.t + (s.human ? this.lv.safe : 2); s.drop = 0;
    this.lay(s, bx, by, r() * TAU); this.ev.push({ t: "spawn", id: s.id, fresh: s.fresh }); s.fresh = false;
  }
  size(s) {
    s.w = widOf(s.score); s.r = s.w / 2; s.len = lenOf(s.score);
    const n = Math.ceil(s.len / SP), over = s.px.length - n; if (over > 0) { s.px.splice(0, over); s.py.splice(0, over); }
    let a = s.x, b = s.x, c = s.y, d = s.y; for (let i = s.px.length - 1; i >= 0; i--) { const x = s.px[i], y = s.py[i]; if (x < a) a = x; else if (x > b) b = x; if (y < c) c = y; else if (y > d) d = y; }
    s.x0 = a; s.x1 = b; s.y0 = c; s.y1 = d;
  }
  // 점 (x,y) 가 뱀 o 의 몸에서 r 보다 가까운가? 멀면 여러 마디를 건너뛰어 빨라요
  touch(o, x, y, r) {
    if (x < o.x0 - r || x > o.x1 + r || y < o.y0 - r || y > o.y1 + r) return false;
    const X = o.px, Y = o.py;
    for (let i = X.length - 1; i >= 0;) { const dx = X[i] - x, dy = Y[i] - y, q = dx * dx + dy * dy; if (q < r * r) return true; const k = (Math.sqrt(q) - r) / (SP + 1) | 0; i -= k > 1 ? k : 1; }
    return false;
  }
  move(s) {
    const mx = turnOf(s.w) * DT, d = angDiff(s.want, s.a); s.a = (s.a + clamp(d, -mx, mx) + TAU) % TAU;
    s.boosting = s.boost && s.score > BOOST_MIN; const v = s.v = speedOf(s.w) * (s.boosting ? BOOST : 1) * (s.human ? 1 : this.lv.slow);
    if (s.boosting) { // 빨리 달리면 몸이 줄고, 줄어든 만큼 뒤에 먹이로 떨어져요
      const c = (5 + s.score * 0.014) * DT; s.score -= c; s.drop += c * 0.8;
      if (s.drop > 5 && s.px.length) { this.addFood(s.px[0] + (this.rnd() - 0.5) * s.w, s.py[0] + (this.rnd() - 0.5) * s.w, s.drop, s.skin[0] % 8, 1); s.drop = 0; }
    }
    s.x += Math.cos(s.a) * v * DT; s.y += Math.sin(s.a) * v * DT;
    const n = s.px.length; let lx = s.px[n - 1], ly = s.py[n - 1], q = Math.hypot(s.x - lx, s.y - ly);
    while (q >= SP) { lx += (s.x - lx) / q * SP; ly += (s.y - ly) / q * SP; s.px.push(lx); s.py.push(ly); q -= SP; }
  }
  eat(s) {
    const R = s.r + 30, a = Math.max(0, (s.x - R) / CELL | 0), b = Math.min(GC - 1, (s.x + R) / CELL | 0), c = Math.max(0, (s.y - R) / CELL | 0), d = Math.min(GC - 1, (s.y + R) / CELL | 0);
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const l = this.cells[i + j * GC]; for (let k = l.length - 1; k >= 0; k--) { const f = l[k], dx = this.fx[f] - s.x, dy = this.fy[f] - s.y; if (dx * dx + dy * dy < R * R) { s.score += this.fv[f] * (s.human ? 1 : this.lv.grow); this.delFood(f, s.id); } } }
    if (s.score > 60000) s.score = 60000; if (s.score > s.best) s.best = s.score;
  }
  kill(s, by, how) {
    s.alive = false; s.deadAt = this.t; s.lifeScore = Math.floor(s.score); const tot = s.score * 0.72, m = s.px.length, n = clamp(Math.round(tot / 14), 6, 130);
    for (let i = 0; i < n; i++) { const k = (i + this.rnd()) / n * m | 0; this.addFood(s.px[k] + (this.rnd() - 0.5) * s.w * 1.1, s.py[k] + (this.rnd() - 0.5) * s.w * 1.1, tot / n, s.skin[i & 1] % 8, 1); }
    if (by) { by.kills++; by.score += 15; }
    this.ev.push({ t: "kill", id: s.id, by: by ? by.id : -1, how, score: s.lifeScore, best: Math.floor(s.best), kills: s.kills, len: Math.round(lenOf(s.score)), life: Math.round(this.t - s.born), hum: s.human });
  }
  collide() {
    const dead = [];
    for (const s of this.snakes) {
      if (!s.alive) continue;
      if (s.x < s.r * 0.6 || s.y < s.r * 0.6 || s.x > MAP - s.r * 0.6 || s.y > MAP - s.r * 0.6) { if (s.god) { s.x = clamp(s.x, 40, MAP - 40); s.y = clamp(s.y, 40, MAP - 40); s.want = s.a = Math.atan2(MAP / 2 - s.y, MAP / 2 - s.x); } else dead.push([s, null, "wall"]); continue; }
      if (s.god || this.t < s.shield) continue;
      for (const o of this.snakes) {
        if (o === s || !o.alive) continue;
        const h = Math.hypot(o.x - s.x, o.y - s.y);
        if (h < (o.r + s.r) * 0.8) { if (!o.god && (s.score < o.score || (s.score === o.score && s.id < o.id))) { dead.push([s, o, "head"]); break; } continue; } // 머리끼리는 작은 쪽이 져요
        if (this.touch(o, s.x + Math.cos(s.a) * s.r * 0.35, s.y + Math.sin(s.a) * s.r * 0.35, s.r * 0.6 + o.r * 0.88)) { dead.push([s, o, "body"]); break; }
      }
    }
    for (const [s, o, how] of dead) {
      if (!(s.hearts > 0)) { this.kill(s, o, how); continue; }
      s.hearts--; s.shield = this.t + 3; this.ev.push({ t: "heart", id: s.id, n: s.hearts }); // 하트(AI 대결)가 있으면 쓰러지지 않고 3초 동안 보호돼요
      if (how === "wall") { s.x = clamp(s.x, 40, MAP - 40); s.y = clamp(s.y, 40, MAP - 40); s.want = s.a = Math.atan2(MAP / 2 - s.y, MAP / 2 - s.x); }
    }
  }
  festival() {
    if (this.fest && this.t > this.fest.end) this.fest = null;
    if (!this.fest && this.t > this.nextFest) {
      const r = this.rnd, F = this.focus(), p = F[r() * F.length | 0], a = r() * TAU, d = 1300 + r() * 900, x = clamp(p.x + Math.cos(a) * d, 900, MAP - 900), y = clamp(p.y + Math.sin(a) * d, 900, MAP - 900);
      this.fest = { x: Math.round(x), y: Math.round(y), r: 420, end: this.t + 28 }; this.nextFest = this.t + 48; this.ev.push({ t: "fest", x: this.fest.x, y: this.fest.y, r: 420, dur: 28 });
    }
    if (this.fest && this.tick % 3 === 0) { const f = this.fest, a = this.rnd() * TAU, d = Math.sqrt(this.rnd()) * f.r; this.addFood(f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, 12 + this.rnd() * 10, this.rnd() * 8 | 0, 2); }
  }
  step() {
    this.adds.length = this.dels.length = this.ev.length = 0; this.t += DT; this.tick++;
    if (this.reuse) { this.free.push(...this.reuse); this.reuse = null; }
    for (const s of this.snakes) if (s.alive && s.auto) think(this, s);
    for (const s of this.snakes) if (s.alive) { this.move(s); this.eat(s); this.size(s); }
    this.collide(); this.festival();
    if (this.tick % 5 === 0) this.feed(); if (this.tick % 25 === 12) this.gather();
    for (let k = 0; k < 8 && this.free.length > 3000; k++) { const c = this.al[this.rnd() * this.al.length | 0]; if (c != null && this.amb[c] < PER - 3) this.cluster(c); }
    while (this.oldAt < this.old.length && this.old[this.oldAt + 2] < this.t) { const i = this.old[this.oldAt]; if (this.fg[i] === this.old[this.oldAt + 1] && this.fc[i] >= 0) this.delFood(i, 255); this.oldAt += 3; }
    if (this.oldAt > 6000) { this.old.splice(0, this.oldAt); this.oldAt = 0; }
    for (const s of this.snakes) if (!s.alive && !s.human && this.t - s.deadAt > 2.5) { this.newBot(s); this.spawn(s); }
  }
  rank() { return this.snakes.slice().sort((a, b) => (b.alive ? b.score : 0) - (a.alive ? a.score : 0) || a.id - b.id); }
}
