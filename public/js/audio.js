// 소리는 모두 계산으로 만들어요 (녹음 파일 없음)
let ac = null, master, music, on = localStorage.getItem("kk-sound") !== "0", boostG = null, timer = 0, nextNote = 0, step = 0, wantMusic = false, lastEat = 0, combo = 0;
export const soundOn = () => on;
export function setSound(v) { on = v; localStorage.setItem("kk-sound", v ? "1" : "0"); if (master) master.gain.setTargetAtTime(v ? 0.8 : 0, ac.currentTime, 0.03); if (v) unlock(); }
export function unlock() { // 아이폰 사파리는 손가락으로 누른 순간에만 소리를 켤 수 있어요
  try {
    if (!ac) {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return; try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch { }
      ac = new C(); master = ac.createGain(); master.gain.value = on ? 0.8 : 0; const cp = ac.createDynamicsCompressor(); master.connect(cp); cp.connect(ac.destination); music = ac.createGain(); music.gain.value = 0.32; music.connect(master);
      const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; unlock.noise = b;
      const n = ac.createBufferSource(); n.buffer = b; n.loop = true; const f = ac.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 520; f.Q.value = 0.8; boostG = ac.createGain(); boostG.gain.value = 0; n.connect(f); f.connect(boostG); boostG.connect(master); n.start(); unlock.f = f; timer = setInterval(tick, 60);
    }
    if (ac.state !== "running" && !document.hidden) ac.resume().catch(() => 0);
  } catch { }
}
for (const e of ["pointerdown", "touchend", "keydown", "click"]) window.addEventListener(e, unlock, { passive: true, capture: true });
document.addEventListener("visibilitychange", () => { if (!ac) return; if (document.hidden) ac.suspend().catch(() => 0); else ac.resume().catch(() => 0); });
const ok = () => ac && on && ac.state === "running";
function tone(f, d, { type = "sine", v = 0.2, to = 0, at = 0, out = master, a = 0.005 } = {}) { const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.02); }
function hiss(d, { v = 0.3, f = 800, to = 100, type = "lowpass", at = 0 } = {}) { const t = ac.currentTime + at, n = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); n.buffer = unlock.noise; q.type = type; q.frequency.setValueAtTime(f, t); q.frequency.exponentialRampToValueAtTime(to, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); n.connect(q); q.connect(g); g.connect(master); n.start(t, Math.random()); n.stop(t + d + 0.02); }
const SC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
export const sfx = {
  eat(v) { if (!ok()) return; const n = performance.now(); if (n - lastEat < 45) return; combo = n - lastEat < 420 ? Math.min(combo + 1, 10) : 0; lastEat = n; const f = 392 * Math.pow(2, SC[combo] / 12); tone(f, 0.09, { type: "triangle", v: 0.13, to: f * 1.35 }); if (v > 10) tone(f * 2, 0.16, { v: 0.08, at: 0.03 }); },
  click() { if (ok()) { tone(660, 0.06, { type: "triangle", v: 0.12, to: 880 }); } },
  pick() { if (ok()) { tone(523, 0.08, { type: "triangle", v: 0.12 }); tone(784, 0.12, { type: "triangle", v: 0.12, at: 0.06 }); } },
  no() { if (ok()) tone(180, 0.16, { type: "square", v: 0.06, to: 120 }); },
  count(last) { if (ok()) tone(last ? 1046 : 523, last ? 0.45 : 0.16, { type: "square", v: 0.09 }); },
  kill() { if (!ok()) return; hiss(0.4, { v: 0.32, f: 2400, to: 120 });[0, 4, 7, 12].forEach((n, i) => tone(523 * Math.pow(2, n / 12), 0.22, { type: "triangle", v: 0.16, at: i * 0.055 })); },
  boom(v) { if (ok()) { hiss(0.45, { v: 0.28 * v, f: 1200, to: 80 }); tone(150, 0.3, { v: 0.22 * v, to: 45 }); } },
  die() { if (!ok()) return; hiss(0.9, { v: 0.5, f: 1800, to: 60 }); tone(420, 0.9, { type: "sawtooth", v: 0.13, to: 55 }); tone(110, 0.7, { v: 0.35, to: 32 }); },
  spawn() { if (ok()) [0, 7, 12].forEach((n, i) => tone(330 * Math.pow(2, n / 12), 0.18, { type: "triangle", v: 0.13, at: i * 0.07 })); },
  fest() { if (ok()) [12, 16, 19, 24, 19, 24].forEach((n, i) => tone(262 * Math.pow(2, n / 12), 0.22, { type: "triangle", v: 0.12, at: i * 0.09 })); },
  win() { if (ok()) [0, 4, 7, 12, 7, 12, 16, 24].forEach((n, i) => { tone(392 * Math.pow(2, n / 12), 0.35, { type: "triangle", v: 0.15, at: i * 0.12 }); tone(196 * Math.pow(2, n / 12), 0.35, { type: "sine", v: 0.1, at: i * 0.12 }); }); },
  boost(k) { if (ac && boostG) { boostG.gain.setTargetAtTime(k ? 0.1 : 0, ac.currentTime, 0.08); unlock.f.frequency.setTargetAtTime(k ? 900 : 420, ac.currentTime, 0.2); } }
};
export function setMusic(v) { wantMusic = v; }
const CH = [[0, 7, 12, 16], [-3, 4, 9, 12], [-7, 0, 5, 9], [-5, 2, 7, 11]], MEL = [12, -1, 16, 19, -1, 16, 14, -1, 12, -1, 9, 12, -1, 14, -1, -1]; // 느긋한 배경 음악
function tick() { if (!ok() || !wantMusic) { nextNote = 0; return; } const t = ac.currentTime; if (nextNote < t) nextNote = t + 0.05; while (nextNote < t + 0.2) { const at = nextNote - t, i = step % 16, c = CH[(step / 16 | 0) % 4], h = n => 220 * Math.pow(2, n / 12); if (i % 8 === 0) tone(h(c[0] - 12), 0.9, { v: 0.4, at, out: music, a: 0.02 }); if (i % 2 === 0) tone(h(c[(i / 2) % 4]), 0.4, { type: "triangle", v: 0.13, at, out: music }); const m = MEL[(i + (step / 64 | 0) * 5) % 16]; if (m > 0 && (step / 32 | 0) % 2) tone(h(m + (c[0] === -7 ? -2 : 0)), 0.5, { v: 0.16, at, out: music, a: 0.02 }); step++; nextNote += 0.19; } }
