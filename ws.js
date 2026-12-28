// 웹소켓을 직접 처리해요 (다른 꾸러미를 내려받지 않아요)
import crypto from "node:crypto";
const conns = new Set(), perIp = new Map();
const MAXCONN = Number(process.env.MAX_CONN) || 1200, MAXIP = Number(process.env.MAX_CONN_PER_IP) || 400, RATE = 70, ABUSE = 400;

function frame(op, buf) { const n = buf.length; let h; if (n < 126) h = Buffer.from([0x80 | op, n]); else if (n < 65536) h = Buffer.from([0x80 | op, 126, n >> 8, n & 255]); else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeUInt32BE(n, 6); } return Buffer.concat([h, buf]); }

class Conn {
  constructor(s, ip, on) { this.s = s; this.ip = ip; this.on = on; this.b = Buffer.alloc(0); this.seen = Date.now(); this.n = 0; this.nt = Date.now(); conns.add(this); perIp.set(ip, (perIp.get(ip) || 0) + 1); s.setNoDelay(true); s.on("data", d => this.data(d)); s.on("error", () => 0); s.on("end", () => s.destroy()); s.on("close", () => this.gone()); }
  raw(op, b) { if (!this.dead && this.s.writable) this.s.write(frame(op, b)); }
  send(o) { if (this.s.writableLength > 4e6) return this.s.destroy(); this.raw(1, Buffer.from(JSON.stringify(o))); }
  bin(u) { this.raw(2, Buffer.from(u.buffer, u.byteOffset, u.byteLength)); }
  full() { return this.s.writableLength > 131072; }
  close() { if (!this.s.destroyed) { try { this.s.end(frame(8, Buffer.alloc(0))); } catch { } setTimeout(() => this.s.destroy(), 500).unref(); } }
  gone() { if (this.dead) return; this.dead = true; conns.delete(this); const n = perIp.get(this.ip) - 1; if (n > 0) perIp.set(this.ip, n); else perIp.delete(this.ip); this.on.close(this); }
  data(d) {
    this.b = this.b.length ? Buffer.concat([this.b, d]) : d; if (this.b.length > 65536) return this.s.destroy();
    while (this.b.length >= 2 && !this.s.destroyed) {
      const b = this.b, op = b[0] & 15; let n = b[1] & 127, o = 2;
      if (!(b[1] & 128) || !(b[0] & 128) || b[0] & 0x70 || n === 127) return this.s.destroy(); // 규칙에 어긋난 입력은 바로 끊어요
      if (n === 126) { if (b.length < 4) return; n = b.readUInt16BE(2); o = 4; } if (n > 1024) return this.s.destroy(); if (b.length < o + 4 + n) return;
      const m = b.subarray(o, o + 4), q = Buffer.from(b.subarray(o + 4, o + 4 + n)); for (let i = 0; i < n; i++) q[i] ^= m[i & 3]; this.b = b.subarray(o + 4 + n); this.seen = Date.now();
      if (this.seen - this.nt > 1000) { this.nt = this.seen; this.n = 0; } if (++this.n > ABUSE) return this.s.destroy(); if (this.n > RATE) continue; // 너무 많은 메시지는 버리고, 심하면 끊어요
      if (op === 8) return this.close(); if (op === 9) { this.raw(10, q); continue; }
      try { if (op === 2) this.on.bin(this, q); else if (op === 1) { let j; try { j = JSON.parse(q.toString()); } catch { continue; } if (j && typeof j === "object" && !Array.isArray(j)) this.on.msg(this, j); } } catch (e) { console.error(e); }
    }
  }
}
setInterval(() => { const n = Date.now(); for (const c of conns) { if (n - c.seen > 30000) c.s.destroy(); else c.raw(9, Buffer.alloc(0)); } }, 10000).unref();

export function attach(server, on) {
  server.on("upgrade", (q, s) => {
    s.on("error", () => 0); const k = q.headers["sec-websocket-key"], ip = q.socket.remoteAddress || "?";
    if (!k || (q.headers.upgrade || "").toLowerCase() !== "websocket" || !/^\/ws(\?|$)/.test(q.url) || conns.size >= MAXCONN || (perIp.get(ip) || 0) >= MAXIP) return s.destroy();
    try { if (q.headers.origin && new URL(q.headers.origin).hostname !== new URL("http://" + (q.headers["x-forwarded-host"] || q.headers.host)).hostname) return s.destroy(); } catch { return s.destroy(); }
    s.setTimeout(0); s.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(k + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n"); new Conn(s, ip, on);
  });
}
export const count = () => conns.size;
