import { HEARTS } from "./ai.js";
// 게임과 이어 주는 줄 두 가지: 브라우저 안의 AI 대결(LocalLink)과 온라인 서버(NetLink). 둘은 같은 자료를 주고받아요
import { Match } from "./match.js";
import { DT, TAU } from "./sim.js";

export class LocalLink {
  constructor({ diff, min, name, skin, god, watch }, out) { this.out = out; this.acc = 0; this.paused = false; this.m = new Match({ diff, min, seed: Math.random() * 2 ** 31 | 0, wait: watch || god ? 0 : 4 }); this.c = { id: -1, see: -1, send: o => out.msg(o), bin: b => out.bin(b) }; if (watch) this.c.id = 0; else { const s = this.m.take(name, skin); s.god = !!god; s.hearts = god ? 0 : HEARTS[diff] || 0; this.c.id = s.id; } this.s = this.m.w.snakes[this.c.id]; this.m.attach(this.c); }
  update(dt) { if (this.paused || this.m.over) return; this.acc = Math.min(this.acc + dt, 0.2); while (this.acc >= DT) { this.acc -= DT; this.m.step(); } }
  input(a, b) { this.m.input(this.c.id, a, b); }
  see(id) { this.c.see = id; }
  close() { this.m.detach(this.c); this.m.over = true; }
}
export class NetLink {
  constructor(out) { this.out = out; this.dead = false; this.first = null; this.key = null; this.tries = 0; this.rtt = 0; this.sent = 0; this.la = -9; this.lb = null; this.open(); this.iv = setInterval(() => this.beat(), 1000); }
  open() {
    if (this.dead) return; const u = new URL("ws", location.href); u.protocol = u.protocol === "https:" ? "wss:" : "ws:"; u.search = u.hash = ""; let ws; try { ws = new WebSocket(u); } catch { return this.lost(); } this.ws = ws; ws.binaryType = "arraybuffer"; const to = setTimeout(() => { if (ws.readyState === 0) ws.close(); }, 6000); this.last = performance.now();
    ws.onopen = () => { clearTimeout(to); this.last = performance.now(); if (this.key) this.send({ t: "back", ...this.key }); else if (this.first) this.send(this.first); };
    ws.onmessage = e => { if (ws !== this.ws) return; this.last = performance.now(); if (typeof e.data !== "string") return this.out.bin(new Uint8Array(e.data)); let o; try { o = JSON.parse(e.data); } catch { return; }
      if (o.t === "pong") { this.rtt = performance.now() - o.at; return; } if (o.t === "room") { this.key = { code: o.code, tok: o.tok }; if (this.down) { this.down = 0; this.tries = 0; this.out.net("ok"); } } if (o.t === "gone") { this.close(); return this.out.net("gone"); } if (o.t === "moved") { this.close(); return this.out.net("moved"); } this.out.msg(o); };
    ws.onclose = () => { clearTimeout(to); if (ws === this.ws) this.lost(); }; ws.onerror = () => 0;
  }
  lost() { if (this.dead) return; this.ws = null; if (!this.key) { this.close(); return this.out.net("fail"); } if (!this.down) this.down = performance.now(); if (performance.now() - this.down > 32000) { this.close(); return this.out.net("gone"); } this.out.net("down", ++this.tries); this.rt = setTimeout(() => this.open(), Math.min(400 * this.tries, 2500)); }
  beat() { if (!this.ws || this.ws.readyState !== 1) return; if (performance.now() - this.last > 6000) { const w = this.ws; this.ws = null; w.onclose = null; w.close(); return this.lost(); } this.send({ t: "ping", at: performance.now() }); }
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); else if (!this.key) this.first = o; }
  update() { }
  input(a, b) { const n = performance.now(); if (!this.ws || this.ws.readyState !== 1 || n - this.sent < 38 || (Math.abs(a - this.la) < 0.004 && b === this.lb && n - this.sent < 400)) return; this.sent = n; this.la = a; this.lb = b; const q = Math.round((a % TAU + TAU) % TAU / TAU * 65535); this.ws.send(new Uint8Array([1, q >> 8, q & 255, b ? 1 : 0])); }
  see(id) { this.send({ t: "see", id }); }
  close() { if (this.ws && this.ws.readyState === 1) this.send({ t: "leave" }); this.dead = true; clearInterval(this.iv); clearTimeout(this.rt); if (this.ws) { this.ws.onclose = null; this.ws.close(); } this.ws = null; }
}
