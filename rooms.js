// 온라인 방: 서버가 40마리의 위치와 충돌을 모두 계산하고, 화면은 그 결과를 그리기만 해요
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Match } from "./public/js/match.js";
import { SLOTS, DT } from "./public/js/sim.js";
import { cleanSkin } from "./public/js/skins.js";

const MAXROOM = Number(process.env.MAX_ROOMS) || 24, GRACE = 30000, ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const rooms = new Map();
const cleanName = s => { const t = [...String(typeof s === "string" ? s : "").replace(/[\p{C}<>&"'`]/gu, "").replace(/\s+/g, " ").trim()].slice(0, 10).join(""); return t || "손님" + crypto.randomInt(100, 1000); };
const pick = (v, l, d) => l.includes(v) ? v : d;

// ---- 명예의 전당: 서버가 계산한 점수만 올라가요 ----
const DATA = process.env.DATA_DIR || "", FILE = DATA && path.join(DATA, "ranks.json"); let ranks = [], dirty = false;
if (FILE) try { const l = JSON.parse(fs.readFileSync(FILE, "utf8")); if (Array.isArray(l)) ranks = l.filter(x => x && Number.isFinite(x.s)).slice(0, 50).map(x => ({ n: cleanName(x.n), s: Math.floor(x.s), x: x.x | 0, k: cleanSkin(x.k), d: Number(x.d) || 0 })); } catch { }
function record(n, s, x, k) { if (s < 200 || (ranks.length >= 50 && s <= ranks[49].s)) return; ranks.push({ n, s, x, k, d: Date.now() }); ranks.sort((a, b) => b.s - a.s); ranks.length = Math.min(ranks.length, 50); dirty = true; }
setInterval(() => { if (!dirty || !FILE) return; dirty = false; fs.writeFile(FILE + ".tmp", JSON.stringify(ranks), e => { if (!e) fs.rename(FILE + ".tmp", FILE, () => 0); }); }, 5000).unref();
export const top = () => ranks;

class Room {
  constructor(kind, o) { do this.code = Array.from({ length: 5 }, () => ABC[crypto.randomInt(ABC.length)]).join(""); while (rooms.has(this.code)); this.kind = kind; this.diff = pick(o.diff, [0, 1, 2, 3], 1); this.min = pick(o.min, [3, 5, 10], 5); this.open = kind === "quick" || o.open !== false; this.ps = []; this.st = "lobby"; this.m = null; this.ids = 0; rooms.set(this.code, this); if (kind === "quick") this.begin(); }
  view() { return { t: "room", code: this.code, kind: this.kind, st: this.st, diff: this.diff, min: this.min, open: this.open, host: this.ps[0] ? this.ps[0].id : 0, next: this.nextAt ? Math.max(0, this.nextAt - Date.now()) : 0, ps: this.ps.map(p => ({ id: p.id, n: p.name, k: p.skin, off: p.c ? 0 : 1, slot: p.slot })) }; }
  sync() { const v = this.view(); for (const p of this.ps) if (p.c) p.c.send({ ...v, you: p.id, tok: p.tok }); }
  add(c, name, skin) { clearTimeout(this.et); const p = { id: ++this.ids, name, skin, c, slot: -1, room: this, tok: crypto.randomBytes(16).toString("hex") }; c.p = p; this.ps.push(p); this.sync(); if (this.st === "play") this.enter(p); }
  begin() {
    clearTimeout(this.nt); this.nextAt = 0; this.st = "play"; this.m = new Match({ diff: this.diff, min: this.min, seed: crypto.randomInt(1, 2 ** 31), wait: 5 });
    this.m.onEvent = e => { if (e.t === "kill" && e.hum) { const p = this.ps.find(p => p.slot === e.id); if (p) record(p.name, e.best, e.kills, p.skin); } };
    this.m.onOver = l => { for (const p of this.ps) { const x = l.find(x => x.id === p.slot), s = this.m.w.snakes[p.slot]; if (x && s && s.alive) record(p.name, Math.floor(s.best), s.kills, p.skin); } this.st = "end"; if (this.kind === "quick") { this.nextAt = Date.now() + 15000; this.nt = setTimeout(() => this.ps.some(p => p.c) ? this.begin() : this.end(), 15000); } this.sync(); };
    for (const p of this.ps) this.seat(p); for (const p of this.ps) this.sit(p); this.sync();
  }
  seat(p) { const s = this.m.take(p.name, p.skin); p.slot = s ? s.id : -1; }
  sit(p) { if (p.slot < 0) return; if (p.c) this.link(p); else this.m.auto(p.slot, true); }
  enter(p) { this.seat(p); this.sit(p); }
  link(p) { this.unlink(p); const c = p.c; p.v = { id: p.slot, see: -1, send: o => c.send(o), bin: b => c.bin(b), full: () => c.full() }; this.m.attach(p.v); this.m.auto(p.slot, false); }
  unlink(p) { if (p.v && this.m) this.m.detach(p.v); p.v = null; }
  drop(p) { clearTimeout(p.t); const i = this.ps.indexOf(p); if (i < 0) return; this.unlink(p); this.ps.splice(i, 1); if (this.m && p.slot >= 0) this.m.leave(p.slot); if (p.c) p.c.p = null; if (this.ps.length) this.sync(); else if (this.kind === "friend") this.et = setTimeout(() => this.end(), 60000); else this.end(); } // 친구 방은 비어도 1분 동안 남겨서 다시 들어올 수 있어요
  end() { clearTimeout(this.nt); clearTimeout(this.et); this.gone = true; for (const p of this.ps) { clearTimeout(p.t); if (p.c) p.c.p = null; } rooms.delete(this.code); }
}

const roomy = () => { if (rooms.size >= MAXROOM) for (const r of rooms.values()) if (!r.ps.length) { r.end(); break; } return rooms.size < MAXROOM; };
const FULL = { t: "err", m: "지금은 서버에 방이 너무 많아요. 잠시 뒤에 다시 해 주세요." };
export const on = {
  close(c) { const p = c.p; if (!p || p.c !== c) return; const r = p.room; p.c = null; r.unlink(p); if (r.m && p.slot >= 0) r.m.auto(p.slot, true); p.t = setTimeout(() => r.drop(p), GRACE); r.sync(); }, // 끊기면 30초 동안 AI가 대신 몰아 줘요
  bin(c, b) { const p = c.p; if (!p || b.length !== 4 || b[0] !== 1 || p.room.st !== "play") return; p.room.m.input(p.slot, b.readUInt16BE(1) / 65535 * Math.PI * 2, b[3] & 1); },
  msg(c, m) {
    const p = c.p, r = p && p.room;
    if (m.t === "ping") return c.send({ t: "pong", at: Number(m.at) || 0 });
    if (m.t === "quick" || m.t === "create" || m.t === "join") {
      if (r) r.drop(p); const name = cleanName(m.name), skin = cleanSkin(m.skin); let q;
      if (m.t === "join") { q = rooms.get(String(m.code || "").toUpperCase().slice(0, 8)); if (!q) return c.send({ t: "err", m: "그런 방이 없어요. 방 코드를 다시 확인해 주세요." }); if (q.ps.length >= SLOTS) return c.send({ t: "err", m: "방이 꽉 찼어요. (40명)" }); }
      else if (m.t === "create") { if (!roomy()) return c.send(FULL); q = new Room("friend", m); }
      else { q = [...rooms.values()].filter(q => q.open && q.ps.length < SLOTS && (q.st === "play" && q.m.left > 40 || q.st === "end" && q.kind === "quick")).sort((a, b) => b.ps.length - a.ps.length)[0]; if (!q) { if (!roomy()) return c.send(FULL); q = new Room("quick", { diff: 1, min: 5 }); } }
      return q.add(c, name, skin);
    }
    if (m.t === "back") { // 끊겼다가 돌아온 사람
      const q = rooms.get(String(m.code)), o = q && typeof m.tok === "string" && q.ps.find(p => p.tok === m.tok); if (!o) return c.send({ t: "gone" }); if (r && p !== o) r.drop(p);
      clearTimeout(o.t); if (o.c && o.c !== c) { const x = o.c; x.p = null; x.send({ t: "moved" }); x.close(); } o.c = c; c.p = o; q.sync(); if (q.m && o.slot >= 0) q.link(o); return;
    }
    if (!p) return;
    if (m.t === "leave") return r.drop(p);
    if (m.t === "start") { if (r.kind === "friend" && r.st !== "play" && r.ps[0] === p) r.begin(); return; }
    if (m.t === "see") { if (p.v && Number.isInteger(m.id) && m.id >= -1 && m.id < SLOTS) p.v.see = m.id; return; }
    if (m.t === "skin") { if (r.st !== "play") { p.skin = cleanSkin(m.skin); if (typeof m.name === "string" && m.name.trim()) p.name = cleanName(m.name); r.sync(); } return; }
    if (m.t === "opt") { if (r.kind === "friend" && r.st !== "play" && r.ps[0] === p) { r.diff = pick(m.diff, [0, 1, 2, 3], r.diff); r.min = pick(m.min, [3, 5, 10], r.min); if (typeof m.open === "boolean") r.open = m.open; r.sync(); } return; }
  }
};
// 모든 방을 1초에 25번씩 계산해요
let last = performance.now(), acc = 0;
setInterval(() => { const n = performance.now(); acc = Math.min(acc + (n - last) / 1000, 0.25); last = n; while (acc >= DT) { acc -= DT; for (const r of [...rooms.values()]) if (r.st === "play") try { r.m.step(); } catch (e) { console.error(e); r.end(); } } }, 10);
export const stat = () => ({ rooms: rooms.size, people: [...rooms.values()].reduce((a, r) => a + r.ps.length, 0) });
