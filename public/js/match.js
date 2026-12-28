// 한 판(40마리) 진행: 온라인 서버와 AI 대결이 같이 써요. 화면으로 보내는 자료를 만들어요.
import { World, MAP, SLOTS, DT, CELL, GC, seeOf } from "./sim.js";
const Q = 16777215 / MAP, p24 = (d, o, v) => { v = Math.max(0, Math.min(16777215, Math.round(v * Q))); d.setUint16(o, v >> 8); d.setUint8(o + 2, v & 255); }; // 위치는 3바이트로 촘촘하게 보내요

export class Match {
  constructor({ diff = 1, min = 5, seed = 1, wait = 3.5 } = {}) { this.w = new World({ diff, seed }); this.diff = diff; this.dur = min * 60; this.left = this.dur; this.wait = wait; this.cl = new Set(); this.over = false; this.buf = new ArrayBuffer(200000); this.dv = new DataView(this.buf); this.u8 = new Uint8Array(this.buf); }
  humans() { return this.w.snakes.filter(s => s.human).length; }
  // 사람이 들어오면 AI 자리 하나를 넘겨받아요 (항상 40마리)
  take(name, skin) {
    const w = this.w, l = w.snakes.filter(s => !s.human).sort((a, b) => (a.alive ? a.score : 0) - (b.alive ? b.score : 0)); const s = l[0]; if (!s) return null;
    s.human = true; s.auto = false; s.name = name; s.skin = skin; s.alive = false; w.spawn(s, w.t < 1 && !w.snakes.some(o => o.human && o.alive)); w.ev.pop(); w.feed(); this.tell({ t: "spawn", id: s.id, n: name, k: skin, h: 1, b: this.body(s) }); return s;
  }
  leave(id) { const s = this.w.snakes[id]; if (!s || !s.human) return; s.human = false; s.auto = true; s.god = false; if (!s.alive) s.deadAt = this.w.t; this.tell({ t: "info", id, n: s.name, k: s.skin, h: 0 }); }
  auto(id, on) { const s = this.w.snakes[id]; if (s && s.human) { s.auto = on; if (on) s.boost = false; } }
  body(s) { const o = [], n = s.px.length; for (let i = 0; i < n; i += 2) o.push(Math.round(s.px[i]), Math.round(s.py[i])); return o; }
  // 구경꾼·선수 연결. c: {id, send(obj), bin(u8)}
  attach(c) {
    c.cells = new Set(); c.fx = c.fy = -1; c.fz = 0; c.need = true; this.cl.add(c); const f = this.w.fest;
    c.send({ t: "begin", id: c.id, dur: this.dur, diff: this.diff, wait: this.wait, over: this.over, s: this.w.snakes.map(s => ({ id: s.id, n: s.name, k: s.skin, h: s.human ? 1 : 0, a: s.alive ? 1 : 0, b: s.alive ? this.body(s) : [] })), fest: f ? { x: f.x, y: f.y, r: f.r, dur: f.end - this.w.t } : null });
  }
  detach(c) { this.cl.delete(c); }
  input(id, a, boost) { const s = this.w.snakes[id]; if (s && s.human && !s.auto && Number.isFinite(a)) { s.want = a; s.boost = !!boost; } }
  tell(o) { for (const c of this.cl) c.send(o); }
  list() { return this.w.rank().map((s, i) => ({ r: i + 1, id: s.id, n: s.name, k: s.skin, h: s.human ? 1 : 0, s: s.alive ? Math.floor(s.score) : 0, x: s.kills || 0 })); }
  step() {
    if (this.over) return; const w = this.w;
    w.eyes = [...this.cl].map(c => this.eye(c).id);
    if (this.wait > 0) { this.wait -= DT; this.send(); w.adds.length = w.dels.length = w.ev.length = 0; return; }
    w.step(); this.left -= DT; for (const e of w.ev) { if (e.t === "spawn") { const s = w.snakes[e.id]; this.tell({ t: "spawn", id: e.id, n: s.name, k: s.skin, h: s.human ? 1 : 0, b: this.body(s) }); } else this.tell(e); if (this.onEvent) this.onEvent(e); }
    this.send();
    if (this.left <= 0) { this.over = true; const l = this.list(); this.tell({ t: "over", l }); if (this.onOver) this.onOver(l); }
  }
  send() {
    const w = this.w, d = this.dv; let o = 0;
    d.setUint8(o, 1); d.setUint32(o + 1, w.tick); d.setUint16(o + 5, Math.max(0, Math.round(this.left * 10))); d.setUint8(o + 7, Math.max(0, Math.round(this.wait * 20))); d.setUint8(o + 8, SLOTS); o = 9;
    for (const s of w.snakes) { d.setUint8(o, (s.alive ? 1 : 0) | (s.boosting ? 2 : 0) | (w.t < s.shield || s.god ? 4 : 0) | (s.auto && s.human ? 8 : 0)); p24(d, o + 1, s.x); p24(d, o + 4, s.y); d.setUint16(o + 7, s.a / 6.283186 * 65535); d.setUint16(o + 9, s.score); d.setUint8(o + 11, Math.min(255, s.kills)); o += 12; }
    const base = o;
    for (const c of this.cl) {
      if (c.full && c.full()) { c.need = true; continue; } // 밀린 연결에는 잠깐 안 보내고, 풀리면 처음부터 다시 보내요
      if (c.need) { c.need = false; if (c.late) { this.cl.delete(c); this.attach(c); c.need = false; } c.late = true; }
      o = this.foods(c, base); c.bin(this.u8.slice(0, o));
    }
  }
  eye(c) { const l = this.w.snakes, s = l[c.id] || l[0]; return !s.alive && c.see >= 0 && l[c.see].alive ? l[c.see] : s; }
  foods(c, o) {
    const w = this.w, d = this.dv, s = this.eye(c), add = [], del = [], cs = c.cells;
    for (let i = 0; i < w.dels.length; i += 3) if (cs.has(w.dels[i + 2])) del.push(w.dels[i], w.dels[i + 1]);
    for (const f of w.adds) if (w.fc[f] >= 0 && cs.has(w.fc[f])) add.push(f);
    const x = s.x, y = s.y, R = seeOf(Math.max(s.score, s.id === c.id ? 0 : 400));
    if (Math.abs(x - c.fx) + Math.abs(y - c.fy) > 60 || Math.abs(R - c.fz) > 40) { // 화면 둘레의 칸만 보내요
      c.fx = x; c.fy = y; c.fz = R; const a = Math.max(0, (x - R) / CELL | 0), b = Math.min(GC - 1, (x + R) / CELL | 0), e = Math.max(0, (y - R) / CELL | 0), g = Math.min(GC - 1, (y + R) / CELL | 0);
      for (const k of cs) { const i = k % GC, j = k / GC | 0; if (i < a - 1 || i > b + 1 || j < e - 1 || j > g + 1) { cs.delete(k); for (const f of w.cells[k]) del.push(f, 254); } }
      for (let j = e; j <= g; j++) for (let i = a; i <= b; i++) { const k = i + j * GC; if (!cs.has(k)) { cs.add(k); for (const f of w.cells[k]) add.push(f); } }
    }
    const nd = Math.min(del.length / 2, 20000), na = Math.min(add.length, 12000);
    d.setUint16(o, nd); o += 2; for (let i = 0; i < nd; i++) { d.setUint16(o, del[i * 2]); d.setUint8(o + 2, del[i * 2 + 1]); o += 3; }
    d.setUint16(o, na); o += 2; for (let i = 0; i < na; i++) { const f = add[i]; d.setUint16(o, f); p24(d, o + 2, w.fx[f]); p24(d, o + 5, w.fy[f]); d.setUint8(o + 8, w.fv[f]); d.setUint8(o + 9, w.fh[f] | w.fk[f] << 4); o += 10; }
    return o;
  }
}
