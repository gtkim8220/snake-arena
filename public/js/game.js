// 받은 자료를 부드럽게 이어서 보여 주는 부분: 위치 사이 채우기, 카메라, 효과
import { MAP, SLOTS, DT, SP, TAU, angDiff, lenOf, widOf, viewOf } from "./sim.js";
import { trailOf, foodRGB } from "./render.js";
import { rgb } from "./skins.js";
import { sfx as REAL } from "./audio.js";
const Q = MAP / 16777215, p24 = (d, o) => (d.getUint16(o) << 8 | d.getUint8(o + 2)) * Q, MUTE = new Proxy({}, { get: () => () => 0 });

export class Game {
  constructor(R, ui, delay, watch) { this.sfx = watch ? MUTE : REAL; this.watch = watch; this.R = R; this.ui = ui; this.base = delay; this.delay = delay; this.sn = Array.from({ length: SLOTS }, (_, id) => ({ id, name: "", k: [0, 0, 0, 0, 0, 0, 0], h: 0, alive: false, x: [], y: [], T: [], A: [], S: [], score: 0, kills: 0, boost: 0, shield: 0, pulses: [], P: [], n: 0 })); this.foods = new Map(); this.fly = []; this.q = []; this.gone = []; this.id = -1; this.tick = 0; this.now = 0; this.t = 0; this.cam = { x: MAP / 2, y: MAP / 2, s: 0.6, sc: 100 }; this.shake = 0; this.ready = false; this.see = -1; this.left = 0; this.wait = 0; this.jit = 0; R.fx.length = 0; }
  get me() { return this.sn[this.id]; }
  msg(o) {
    if (o.t === "begin") { this.id = o.id; this.dur = o.dur; this.left = o.dur; this.wait = o.wait; this.over = o.over; this.foods.clear(); this.q.length = 0; this.fly.length = 0; this.ready = false; for (const s of o.s) { const v = this.sn[s.id]; v.name = s.n; v.k = s.k; v.h = s.h; v.x.length = v.y.length = v.T.length = v.A.length = v.S.length = 0; v.alive = v.live = false; if (s.a) this.body(v, s.b); } if (o.fest) this.fest = { ...o.fest, left: o.fest.dur, age: 1 }; else this.fest = null; this.ui.begin(this); return; }
    if (o.t === "spawn") { const v = this.sn[o.id]; if (o.n) { v.name = o.n; v.k = o.k; v.h = o.h; } this.body(v, o.b); if (o.id === this.id) { this.see = -1; this.snap = true; this.sfx.spawn(); this.ui.spawned(); } return; }
    if (o.t === "info") { const v = this.sn[o.id]; v.name = o.n; v.k = o.k; v.h = o.h; return; }
    if (o.t === "kill") { this.sn[o.id].live = false; this.q.push({ at: this.tick * DT + DT, e: o }); return; }
    if (o.t === "heart") { if (o.id === this.id) this.ui.heart(o.n); return; }
    if (o.t === "fest") { this.fest = { ...o, left: o.dur, age: 0 }; this.ui.fest(o); this.sfx.fest(); return; }
    if (o.t === "over") { this.over = true; this.ui.over(o.l); }
  }
  body(v, b) { v.x.length = v.y.length = v.T.length = v.A.length = v.S.length = 0; for (let i = 0; i < b.length; i += 2) { v.x.push(b[i]); v.y.push(b[i + 1]); v.T.push(-1); v.A.push(0); v.S.push(100); } v.alive = v.live = true; v.pulses = []; v.boost = 0; v.born = this.t; }
  bin(u) {
    const d = new DataView(u.buffer, u.byteOffset, u.byteLength); if (d.getUint8(0) !== 1) return; const tick = d.getUint32(1), T = tick * DT, now = performance.now() / 1000; let o = 9; const n = d.getUint8(8);
    const late = (now - this.got) - (T - this.tick * DT); if (this.ready) this.jit += (Math.min(0.2, Math.abs(late)) - this.jit) * 0.08; this.got = now; this.tick = tick; this.left = d.getUint16(5) / 10; this.wait = d.getUint8(7) / 20;
    for (let i = 0; i < n; i++, o += 12) { const f = d.getUint8(o), v = this.sn[i]; if (!(f & 1) || !v.live) continue; const x = p24(d, o + 1), y = p24(d, o + 4); v.fb = f & 2; v.fs = f & 4; v.off = f & 8; v.kills = d.getUint8(o + 11); v.score = d.getUint16(o + 9); if (v.T.length && v.T[v.T.length - 1] >= T) continue; v.x.push(x); v.y.push(y); v.T.push(T); v.A.push(d.getUint16(o + 7) / 65535 * TAU); v.S.push(v.score); }
    const nd = d.getUint16(o), del = []; o += 2; for (let i = 0; i < nd; i++, o += 3) del.push(d.getUint16(o), d.getUint8(o + 2)); const na = d.getUint16(o), add = []; o += 2; for (let i = 0; i < na; i++, o += 10) { const h = d.getUint8(o + 9); add.push(d.getUint16(o), p24(d, o + 2), p24(d, o + 5), d.getUint8(o + 8), h & 15, h >> 4); }
    if (nd || na) this.q.push({ at: T, del, add }); if (!this.ready) { this.ready = true; this.now = T - this.delay; this.snap = true; this.apply(1e9, true); }
  }
  apply(t, quiet) {
    while (this.q.length && this.q[0].at <= t) {
      const p = this.q.shift(); if (p.e) { this.kill(p.e); continue; }
      for (let i = 0; i < p.del.length; i += 2) { const f = this.foods.get(p.del[i]), e = p.del[i + 1]; if (!f) continue; this.foods.delete(p.del[i]); if (e < SLOTS && this.sn[e].alive) { this.fly.push({ ...f, id: p.del[i], e, p: 0, X: f.x, Y: f.y, R: 8 }); const v = this.sn[e]; if (v.pulses.length < 5 && (!v.pulses.length || v.pulses[v.pulses.length - 1].d > v.w * 0.8)) v.pulses.push({ d: 0, k: Math.min(1.5, 0.6 + f.v / 14) }); if (e === this.id) this.sfx.eat(f.v); } }
      for (let i = 0; i < p.add.length; i += 6) this.foods.set(p.add[i], { x: p.add[i + 1], y: p.add[i + 2], v: p.add[i + 3], h: p.add[i + 4] & 7, k: p.add[i + 5], at: quiet ? -9 : this.t });
    }
  }
  kill(e) {
    const v = this.sn[e.id], R = this.R; if (v.n && this.near(v.P[0], v.P[1], 900)) {
      this.gone.push({ ...v, P: v.P.slice(), pulses: null, gone: 0.01, name: "" }); const A = rgb(v.k[0]), B = rgb(v.k[1]), m = Math.min(90, v.n), W = v.w;
      R.puff({ s: "ring", x: v.P[0], y: v.P[1], size: W, grow: W * 14, life: 0.55, r: 1, g: 0.9, b: 0.7 }); R.puff({ x: v.P[0], y: v.P[1], size: W * 5, life: 0.4, r: 1, g: 0.85, b: 0.6 });
      for (let i = 0; i < m; i++) { const j = (i / m * v.n | 0) * 2, a = Math.random() * TAU, sp = 40 + Math.random() * 170, c = i & 1 ? A : B; R.puff({ s: i % 4 ? "glow" : "star", x: v.P[j], y: v.P[j + 1], vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: W * (0.18 + Math.random() * 0.4), grow: -W * 0.15, life: 0.7 + Math.random() * 0.7, r: c[0], g: c[1], b: c[2], vr: 5, add: i % 4 ? 1 : 0 }); if (i % 3 === 0) R.puff({ s: "smoke", x: v.P[j], y: v.P[j + 1], vx: Math.cos(a) * 25, vy: Math.sin(a) * 25, size: W * 0.6, grow: W, life: 1, a: 0.5, r: 0.8, g: 0.8, b: 0.9, add: 0 }); }
      const d = Math.hypot(v.P[0] - this.cam.x, v.P[1] - this.cam.y); this.shake = Math.max(this.shake, e.id === this.id ? 1 : e.by === this.id ? 0.7 : Math.max(0, 0.35 - d / 2500)); if (e.id !== this.id && e.by !== this.id) this.sfx.boom(Math.max(0.1, 1 - d / 900));
    }
    if (!v.live) { v.alive = false; v.n = 0; } if (e.id === this.id) { this.see = e.by; this.sfx.die(); this.sfx.boost(false); } else if (e.by === this.id) this.sfx.kill(); this.ui.kill(e, v, e.by >= 0 ? this.sn[e.by] : null);
  }
  near(x, y, r) { return Math.abs(x - this.cam.x) < this.R.vw + r && Math.abs(y - this.cam.y) < this.R.vh + r; }
  // 지나온 길을 거꾸로 따라가며 몸 길이만큼 점을 찍어요
  pose(v, t) {
    const T = v.T, n = T.length; if (n < 2) { v.n = 0; return; } let i = n - 1; while (i > 0 && T[i] > t) i--; const j = Math.min(n - 1, i + 1), k = j > i && T[j] > T[i] && T[i] >= 0 ? Math.min(1, (t - T[i]) / (T[j] - T[i])) : 0;
    const hx = v.x[i] + (v.x[j] - v.x[i]) * k, hy = v.y[i] + (v.y[j] - v.y[i]) * k; v.a = T[i] < 0 ? v.A[j] : v.A[i] + angDiff(v.A[j], v.A[i]) * k; const sc = v.S[i] + (v.S[j] - v.S[i]) * k; v.vs = v.vs && v.born !== this.t ? v.vs + (sc - v.vs) * 0.12 : sc; v.w = widOf(v.vs); const L = lenOf(v.vs), st = v.step = Math.max(5, v.w * 0.2), P = v.P; P.length = 0; P.push(hx, hy);
    let x = hx, y = hy, need = st, tot = 0, q = i; while (q >= 0 && tot < L) { const dx = v.x[q] - x, dy = v.y[q] - y, d = Math.hypot(dx, dy); if (d < need) { need -= d; x = v.x[q]; y = v.y[q]; q--; } else { x += dx / d * need; y += dy / d * need; tot += need; need = st; P.push(x, y); } }
    v.n = P.length / 2; if (q > 80) { const c = q - 40; v.x.splice(0, c); v.y.splice(0, c); T.splice(0, c); v.A.splice(0, c); v.S.splice(0, c); }
  }
  update(dt) {
    this.t += dt; if (!this.ready) return null; const now = performance.now() / 1000, dl = this.base + this.jit * 2.2, est = this.tick * DT + Math.min(0.25, now - this.got) * (this.frozen ? 0 : 1) - dl; if (!this.frozen) { this.now += dt; const e = est - this.now; if (Math.abs(e) > 0.6) this.now = est; else this.now += e * Math.min(1, dt * 5); } const t = Math.min(this.now, this.tick * DT);
    this.apply(t); const R = this.R, show = [];
    for (const v of this.sn) {
      if (!v.alive) continue; this.pose(v, t); if (!v.n) continue; v.boost += ((v.fb ? 1 : 0) - v.boost) * Math.min(1, dt * 9); if (v.boost < 0.01) v.boost = 0; v.shield += ((v.fs ? 1 : 0) - v.shield) * Math.min(1, dt * 6); if (v.shield < 0.02) v.shield = 0; const tr = angDiff(v.a, v.pa == null ? v.a : v.pa) / Math.max(dt, 0.004); v.pa = v.a; v.look = (v.look || 0) + (Math.max(-1, Math.min(1, tr * 0.45)) - (v.look || 0)) * Math.min(1, dt * 10); v.blink = (this.t + v.id * 0.83) % 3.7 < 0.13 ? 0.12 : 1;
      for (let i = v.pulses.length - 1; i >= 0; i--) { v.pulses[i].d += dt * 620; if (v.pulses[i].d > v.n * v.step) v.pulses.splice(i, 1); }
      let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < v.P.length; i += 8) { const x = v.P[i], y = v.P[i + 1]; if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > d) d = y; } v.box = [a, b, c, d];
    }
    // 카메라
    const m = this.me, C = this.cam, on = m && m.alive && m.n, tg = on ? m : this.see >= 0 && this.sn[this.see].alive && this.sn[this.see].n ? this.sn[this.see] : null;
    if (tg) { const la = on ? 0 : 0, tx = tg.P[0] + Math.cos(tg.a) * la, ty = tg.P[1] + Math.sin(tg.a) * la, f = on ? 1 : Math.min(1, dt * 3); if (this.snap || on && Math.hypot(tx - C.x, ty - C.y) < 700) { const e = this.snap ? 1 : on ? Math.min(1, dt * 14) : f; C.x += (tx - C.x) * e; C.y += (ty - C.y) * e; if (on) { C.x = tx; C.y = ty; } } else { C.x += (tx - C.x) * Math.min(1, dt * 4); C.y += (ty - C.y) * Math.min(1, dt * 4); } const e = this.snap ? 1 : Math.min(1, dt * 1.6); C.sc += (Math.max(tg.vs, on ? 0 : 400) - C.sc) * e; this.snap = false; }
    const zoom = (this.zoom || 1) * (on && m.boost ? 1 - m.boost * 0.05 : 1), s = Math.sqrt(R.W * R.H) / viewOf(C.sc) * zoom; this.shake = Math.max(0, this.shake - dt * 1.6); const sh = this.shake * this.shake * 26 / s; R.cam(C.x, C.y, s, R.W, R.H);
    for (const v of this.sn) if (v.alive && v.n && v.box[0] < C.x + R.vw + 90 && v.box[1] > C.x - R.vw - 90 && v.box[2] < C.y + R.vh + 90 && v.box[3] > C.y - R.vh - 90) { v.me = v.id === this.id && !this.watch; v.human = v.h; show.push(v); if (v.boost > 0.4 && Math.random() < dt * 42) { const i = (v.n * (0.12 + Math.random() * 0.88) | 0) * 2, o = trailOf(v.k, Math.random() * 99 | 0, this.t), a = Math.random() * TAU, z = v.w / 26; R.puff({ s: o.s, x: v.P[i] + Math.cos(a) * v.w * 0.5, y: v.P[i + 1] + Math.sin(a) * v.w * 0.5, vx: Math.cos(a) * 46, vy: Math.sin(a) * 46, size: o.z * z * 1.3, grow: -o.z * z * 0.8, life: 0.7, r: o.c[0], g: o.c[1], b: o.c[2], add: o.add, vr: 4, rot: a }); } }
    show.sort((a, b) => a.w - b.w); for (let i = this.gone.length - 1; i >= 0; i--) { const g = this.gone[i]; g.gone += dt / 0.75; if (g.gone >= 1) this.gone.splice(i, 1); }
    for (let i = this.fly.length - 1; i >= 0; i--) { const f = this.fly[i], v = this.sn[f.e]; f.p += dt / 0.15; if (f.p >= 1 || !v.alive || !v.n) { this.fly.splice(i, 1); if (f.e === this.id && v.n) { const c = foodRGB(f.h); R.puff({ x: v.P[0], y: v.P[1], size: 16 + f.v, grow: 40, life: 0.2, r: c[0], g: c[1], b: c[2], a: 0.6 }); } continue; } const e = f.p * f.p; f.X = f.x + (v.P[0] - f.x) * e; f.Y = f.y + (v.P[1] - f.y) * e; f.R = (6.5 + Math.sqrt(f.v) * 2.4) * (1 - e * 0.6); }
    if (this.fest) { this.fest.left -= this.frozen ? 0 : dt; this.fest.age += dt; if (this.fest.left <= 0) this.fest = null; }
    return { t: this.t, x: C.x + (Math.random() - 0.5) * sh, y: C.y + (Math.random() - 0.5) * sh, s, snakes: this.gone.concat(show), foods: this.foods, fly: this.fly, fest: this.fest };
  }
  rank() { return this.sn.slice().sort((a, b) => (b.live ? b.score : 0) - (a.live ? a.score : 0) || a.id - b.id); }
}
