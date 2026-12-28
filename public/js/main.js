// 화면과 조작: 메뉴, 스킨 고르기, 온라인 방, 게임 중 표시, 순위표
import { Renderer } from "./render.js";
import { Game } from "./game.js";
import { LocalLink, NetLink } from "./net.js";
import { MAP, SLOTS, BOOST_MIN, lenOf, angDiff } from "./sim.js";
import { biomeAt, BIOMES, TILE } from "./land.js";
import { COLORS, GROUPS, SETS, DEFAULT, cleanSkin, randomSkin, lockOf, setLock } from "./skins.js";
import { sfx, soundOn, setSound, setMusic } from "./audio.js";
const $ = id => document.getElementById(id), num = n => Math.floor(n).toLocaleString("ko-KR"), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const DIFF = [["쉬움", "나를 노리지 않아요 · ❤️ 5개"], ["보통", "느긋하게 겨뤄요 · ❤️ 3개"], ["어려움", "가끔 앞길을 막아요 · ❤️ 1개"], ["최강", "둘러싸서 가둬요 · ❤️ 없음"]], MINS = [3, 5, 10];

// ---- 저장 ----
let save = { name: "", skin: DEFAULT, st: { best: 0, kills: 0, games: 0, wins: 0 }, hist: [], diff: 1, min: 5, tut: 0 };
try { const o = JSON.parse(localStorage.getItem("kk-save")); if (o && typeof o === "object") { save = { ...save, ...o, st: { ...save.st, ...(o.st || {}) } }; if (!Array.isArray(save.hist)) save.hist = []; } } catch { }
save.skin = cleanSkin(save.skin); if (!DIFF[save.diff]) save.diff = 1; if (!MINS.includes(save.min)) save.min = 5; if (typeof save.name !== "string") save.name = ""; const noName = !save.name;
const store = () => { try { localStorage.setItem("kk-save", JSON.stringify(save)); } catch { } };

let R; try { R = new Renderer($("cv")); } catch (e) { console.error(e); document.body.textContent = "이 브라우저에서는 그림을 그릴 수 없어요. 크롬이나 사파리를 최신으로 바꾸고 다시 열어 주세요."; throw e; }
let game = null, link = null, mode = "demo", scr = "home", room = null, tut = null, pops = new Set(), playing = false, lastOpt = null, counted = false, toastT = 0;
const pop = (id, on) => { $(id).classList.toggle("show", on); on ? pops.add(id) : pops.delete(id); };
function toast(m) { const t = $("toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3200); }
function show(id) { scr = id; for (const s of document.querySelectorAll(".scr")) s.classList.toggle("show", s.id === id); if (id === "ranks") ranks("on"); if (id === "skin") grid(); for (const b of document.querySelectorAll(".myname")) b.textContent = save.name; if (id !== "home") $("last").classList.remove("on"); }
const dot = k => { const i = el("i", "dot"); i.style.background = `radial-gradient(circle at 35% 30%,#fff8,transparent 45%),linear-gradient(135deg,${COLORS[k[0]][1]} 50%,${COLORS[k[1]][1]} 50%)`; return i; };
function row(r, k, n, tail, s, cls) { const d = el("div", "li " + (cls || "")); d.append(el("span", "", r), dot(k)); const m = el("span", "", n); if (tail) m.append(el("small", "", tail)); d.append(m, el("b", "", s)); return d; }

// ---- 게임 시작과 끝 ----
const ui = {
  begin(g) { counted = false; if (mode === "demo") return; for (const p of ["over", "full", "pause", "netpop"]) pop(p, false); show(""); playing = true; $("hud").classList.add("show"); $("feed").textContent = ""; $("big").classList.remove("on"); setMusic(true); if (mode === "net" && !g.me.live && !g.over) return goHome("연결이 끊긴 사이에 쓰러졌어요.", 0, 0); if (!tut) { save.st.games++; store(); } if (g.wait > 0.5) gather(g); else if (mode === "net" && !g.over) { const h = g.sn.filter(s => s.h).length; big(`지금 하고 있는 판에 들어왔어요\n사람 ${h}명 + AI ${SLOTS - h}마리`, 2600); } },
  spawned() { },
  heart(n) { hearts(n); sfx.no(); big(n ? `앗! 하트가 ${n}개 남았어요` : "마지막이에요! 이제 조심해요", 1800); },
  fest(o) { if (mode === "demo") return; big("🍯 먹이 축제가 열렸어요!\n노란 화살표를 따라가요", 2600); },
  kill(e, v, by) {
    if (mode === "demo") { if (e.id === game.id) demoNext(); return; } const me = game.id;
    if (e.id === me) { save.st.kills += e.kills; const nw = e.best > save.st.best; if (nw) save.st.best = e.best; if (!tut) { save.hist.push({ s: e.best, x: e.kills, d: Date.now(), m: mode === "net" ? "온라인" : "AI " + DIFF[lastOpt.diff][0] }); save.hist.sort((a, b) => b.s - a.s); save.hist.length = Math.min(30, save.hist.length); } store(); link.see(e.by); const g = game, r = Math.min(SLOTS, 1 + g.sn.filter(s => s.live && s.score > e.score).length); pop("pause", false); pop("full", false); big("쓰러졌어요!", 1800); setTimeout(() => { if (game === g && !g.over) goHome(e.how === "wall" ? "맵 끝 울타리에 부딪혔어요." : e.how === "head" ? `${by ? by.name : "상대"}와 머리끼리 부딪혔어요. 더 큰 쪽이 이겨요.` : `${by ? by.name : "상대"}의 몸에 부딪혔어요.`, e, r, nw); }, 1900); }
    const p = el("p"), n = v.name; if (e.id === me) { p.textContent = e.how === "wall" ? "울타리에 부딪혔어요" : `${by ? by.name : "누군가"}에게 당했어요`; p.className = "me"; } else if (e.by === me) { p.textContent = `${n} 쓰러뜨림! +15`; p.className = "me"; } else if (v.h || by && by.h) p.textContent = e.how === "wall" ? `${n} 울타리에 쿵` : `${by ? by.name : "?"} ▸ ${n}`; else return;
    $("feed").prepend(p); while ($("feed").children.length > 3) $("feed").lastChild.remove(); setTimeout(() => p.remove(), 3600);
  },
  over(l) { if (mode === "demo") return demo(); if (tut) return; playing = false; sfx.boost(false); for (const p of ["full", "pause", "gather"]) pop(p, false); const m = l.find(x => x.id === game.id); if (m) { if (m.s) { save.st.kills += m.x; if (m.s > save.st.best) save.st.best = m.s; save.hist.push({ s: m.s, x: m.x, r: m.r, d: Date.now(), m: mode === "net" ? "온라인" : "AI " + DIFF[lastOpt.diff][0] }); save.hist.sort((a, b) => b.s - a.s); save.hist.length = Math.min(30, save.hist.length); } if (m.r === 1) save.st.wins++; store(); } result(l, m); },
  net(k, n) { if (k === "ok") { pop("netpop", false); toast("다시 연결됐어요!"); } else if (k === "down") { $("nt").textContent = "연결이 끊겼어요"; $("nm").textContent = `다시 연결하고 있어요… (${n}번째) 30초 안에 돌아오면 그대로 이어서 할 수 있어요. 그동안 내 뱀은 AI가 몰아 줘요.`; pop("netpop", true); } else { home(); toast(k === "fail" ? "서버에 연결할 수 없어요. 인터넷을 확인하고 다시 해 주세요." : k === "moved" ? "다른 창에서 이어서 하고 있어요." : "연결이 오래 끊겨서 방에서 나왔어요. 다시 들어가 주세요."); } },
  msg(o) { if (o.t === "room") { room = o; if (!game || o.st === "lobby") lobby(); else if (o.st === "end") { if (scr === "lobby") lobby(); endNote(); } return; } if (o.t === "err") { toast(o.m); if (!room) { drop(); demo(); show("online"); } return; } if (o.t === "begin" && mode === "net" && !game) game = new Game(R, ui, 0.075); if (game) game.msg(o); },
  bin(b) { if (game) game.bin(b); }
};
function drop() { if (link) link.close(); link = null; game = null; room = null; tut = null; playing = false; sfx.boost(false); setMusic(false); $("hud").classList.remove("show"); $("tutor").classList.remove("on"); for (const p of [...pops]) pop(p, false); keys.clear(); boostBtn = mouseB = false; stick = null; }
function demo() { drop(); mode = "demo"; game = new Game(R, ui, 0.05, true); link = new LocalLink({ diff: 2, min: 10, watch: true }, { msg: o => game.msg(o), bin: b => game.bin(b) }); game.zoom = 0.85; demoNext(); }
function demoNext() { const s = link.m.w.snakes.filter(s => s.alive).sort((a, b) => b.score - a.score)[Math.random() * 6 | 0]; if (s) { link.c.id = game.id = s.id; game.snap = true; } }
function home() { demo(); show("home"); }
function goHome(why, e, r, nw) { // 쓰러지면 메인 화면으로 돌아가서 방금 기록을 보여 줘요
  const code = room && room.kind === "friend" ? room.code : ""; home(); const b = $("last"); b.textContent = ""; if (e) { b.append(el("b", "", `${num(e.best)}점`), ` · ${r}등 · ${e.kills}마리 쓰러뜨림${nw ? " · 🎉 새 최고 점수!" : ""}`, el("br")); } b.append(why); if (code) { const q = el("button", "btn sm2 blue", `🔗 친구 방(${code})으로 돌아가기`); q.onclick = () => { sfx.click(); startNet({ t: "join", code }); }; b.append(el("br"), q); } b.classList.add("on");
}
const hearts = n => { $("hearts").textContent = "❤️".repeat(n); };
function startAI(o) { drop(); mode = "ai"; lastOpt = o; game = new Game(R, ui, 0.045); link = new LocalLink({ ...o, name: save.name, skin: save.skin }, { msg: o => game.msg(o), bin: b => game.bin(b) }); hearts(link.s.hearts); }
function startNet(first) { drop(); hearts(0); mode = "net"; show("online"); link = new NetLink(ui); link.first = { ...first, name: save.name, skin: save.skin }; toast("서버에 연결하고 있어요…"); }
let bigT = 0; function big(m, ms = 1500) { const b = $("big"); b.textContent = m; b.classList.add("on"); clearTimeout(bigT); bigT = setTimeout(() => b.classList.remove("on"), ms); }
function gather(g) { // 30마리 모이기
  const b = $("g40"); b.textContent = ""; const l = g.sn.slice().sort((a, b) => b.h - a.h), h = l.filter(s => s.h).length; $("gtxt").textContent = ""; $("gnum").textContent = ""; pop("gather", true); g.lastN = 9;
  l.forEach((s, i) => { const e = el("i", s.h ? "hu" : ""); b.append(e); setTimeout(() => { e.classList.add("on"); e.style.background = `linear-gradient(135deg,${COLORS[s.k[0]][1]} 50%,${COLORS[s.k[1]][1]} 50%)`; $("gtxt").textContent = `${i + 1} / ${SLOTS} · 사람 ${Math.min(i + 1, h)}명 + AI ${Math.max(0, i + 1 - h)}마리`; }, 25 * i); });
}
function result(l, m) {
  $("ot").textContent = !m ? "경기 끝!" : m.r === 1 ? "🎉 1등이에요!" : `경기 끝! ${m.r}등이에요`; m && m.r <= 3 ? sfx.win() : sfx.fest(); const p = $("pod"); p.textContent = ""; for (const i of [1, 0, 2]) { const x = l[i], d = el("div"); d.append(el("span", "", ["🥇", "🥈", "🥉"][i])); const n = el("p", "", x.n); d.append(n, el("small", "", num(x.s) + "점")); p.append(d); }
  fill($("olist"), l); pop("over", true); endNote();
}
function endNote() { const q = room && room.kind === "quick"; $("onext").style.display = q ? "none" : ""; $("onext").textContent = mode === "net" ? "방으로" : "다시 하기"; $("onote").textContent = q ? "잠시 뒤 새 판이 저절로 시작돼요." : ""; if (q) ui.nextAt = performance.now() + room.next; else ui.nextAt = 0; }
function fill(b, l) { b.textContent = ""; let me = null; for (const x of l) { const d = row(x.r, x.k, x.n, (x.h ? "사람" : "AI") + (x.x ? ` · ${x.x}마리` : ""), x.s ? num(x.s) : "쓰러짐", x.id === game.id ? "me" : ""); if (x.id === game.id) me = d; b.append(d); } if (me) requestAnimationFrame(() => b.scrollTop = me.offsetTop - b.offsetTop - b.clientHeight / 2); }

// ---- 온라인 방 ----
function opts(box, l, cur, f, dis) { box.textContent = ""; l.forEach(([v, a, b]) => { const e = el("button", "opt" + (v === cur ? " on" : ""), a); if (b) e.append(el("small", "", b)); e.disabled = !!dis; e.onclick = () => { sfx.click(); f(v); }; box.append(e); }); }
function lobby() {
  if (!room || room.kind !== "friend") return; if (game) { game = null; playing = false; $("hud").classList.remove("show"); for (const p of ["over", "full", "pause"]) pop(p, false); } show("lobby"); $("toast").classList.remove("on"); const n = room.ps.length, host = room.you === room.host; $("lcode").textContent = room.code; $("lcount").textContent = `사람 ${n}명 + AI ${SLOTS - n}마리 = 30마리`; $("lbar").style.width = n / SLOTS * 100 + "%";
  const b = $("lps"); b.textContent = ""; for (const p of room.ps) { const c = el("div", "chip" + (p.off ? " off" : "")); c.append(dot(p.k), (p.id === room.host ? "👑 " : "") + p.n + (p.id === room.you ? " (나)" : "") + (p.off ? " · 끊김" : "")); b.append(c); }
  opts($("lDiff"), DIFF.map((d, i) => [i, d[0]]), room.diff, v => link.send({ t: "opt", diff: v }), !host); opts($("lMin"), MINS.map(m => [m, m + "분"]), room.min, v => link.send({ t: "opt", min: v }), !host); $("lgo").style.display = host ? "" : "none"; $("lwait").textContent = host ? "친구가 다 들어오면 시작을 눌러요. 시작한 뒤에도 들어올 수 있어요." : "방장이 시작하면 바로 출발해요.";
}
$("share").onclick = async () => { const u = location.origin + location.pathname + "?room=" + room.code; sfx.click(); try { if (navigator.share && matchMedia("(pointer:coarse)").matches) return await navigator.share({ title: "꿈틀대전", text: `꿈틀대전 같이 하자! 방 코드: ${room.code}`, url: u }); } catch (e) { if (e.name === "AbortError") return; } try { await navigator.clipboard.writeText(u); toast("초대 주소를 복사했어요. 친구에게 붙여넣어 보내요."); } catch { toast(`친구에게 방 코드 ${room.code} 를 알려 주세요.`); } };
$("quick").onclick = () => { sfx.click(); startNet({ t: "quick" }); }; $("create").onclick = () => { sfx.click(); startNet({ t: "create", diff: save.diff, min: save.min, open: false }); };
const join = () => { const c = $("code").value.trim().toUpperCase(); if (!/^[A-Z0-9]{5}$/.test(c)) { sfx.no(); return toast("방 코드는 영어와 숫자 5글자예요."); } sfx.click(); $("code").blur(); startNet({ t: "join", code: c }); }; $("join").onclick = join; $("code").onkeydown = e => { if (e.key === "Enter") join(); };
$("lgo").onclick = () => { sfx.pick(); link.send({ t: "start" }); }; $("lobbyOut").onclick = () => { sfx.click(); demo(); show("online"); };

// ---- 메뉴 ----
for (const b of document.querySelectorAll("[data-go]")) b.onclick = () => { sfx.click(); show(b.dataset.go); };
$("heroBtn").onclick = () => { sfx.click(); show("skin"); }; 
const N1 = "용감한 배고픈 졸린 반짝이는 날쌘 통통한 신나는 씩씩한 수줍은 엉뚱한".split(" "), N2 = "꿈틀이 구렁이 젤리 감자 번개 호떡 왕뱀 만두 용용이 콩이".split(" "); let nameDone = null;
const askName = f => { nameDone = f || null; $("name").value = save.name; pop("namepop", true); if (matchMedia("(pointer:fine)").matches) $("name").focus(); };
const setName = () => { const n = [...$("name").value.replace(/[\p{C}<>&"'`]/gu, "").replace(/\s+/g, " ").trim()].slice(0, 10).join(""); if (!n) { sfx.no(); return toast("이름을 한 글자 이상 적어 주세요."); } save.name = n; store(); for (const b of document.querySelectorAll(".myname")) b.textContent = n; $("name").blur(); pop("namepop", false); sfx.pick(); if (scr === "lobby" && link) link.send({ t: "skin", skin: save.skin, name: n }); if (nameDone) nameDone(); };
for (const b of document.querySelectorAll(".nameB")) b.onclick = () => { sfx.click(); askName(); }; $("nok").onclick = setName; $("name").onkeydown = e => { if (e.key === "Enter" && !e.isComposing) setName(); };
$("nrand").onclick = () => { sfx.click(); const p = l => l[Math.random() * l.length | 0]; let n; do n = p(N1) + " " + p(N2); while ([...n].length > 10 || n === $("name").value); $("name").value = n; };
const aiOpts = () => { opts($("aiDiff"), DIFF.map((d, i) => [i, ...d]), save.diff, v => { save.diff = v; store(); aiOpts(); }); opts($("aiMin"), MINS.map(m => [m, m + "분"]), save.min, v => { save.min = v; store(); aiOpts(); }); }; aiOpts();
$("aiGo").onclick = () => { sfx.pick(); startAI({ diff: save.diff, min: save.min }); };
const sndUI = () => { for (const b of document.querySelectorAll(".snd")) { const t = b.querySelector("b"); if (t) { b.firstChild.textContent = soundOn() ? "🔊" : "🔇"; t.textContent = soundOn() ? (b.classList.contains("wide") ? " 소리 켜짐" : "소리") : (b.classList.contains("wide") ? " 소리 꺼짐" : "꺼짐"); } else b.textContent = soundOn() ? "🔊" : "🔇"; } }; sndUI(); const flipSound = () => { setSound(!soundOn()); sndUI(); if (soundOn()) sfx.click(); }; for (const b of document.querySelectorAll(".snd")) b.onclick = flipSound;
for (const q of ["quit2", "quit3", "nq"]) $(q).onclick = () => { sfx.click(); home(); };
$("onext").onclick = () => { sfx.click(); if (mode === "net") lobby(); else startAI(lastOpt); };
const pauseOn = on => { if (!playing) return; if (mode !== "net" && link) { link.paused = on; game.frozen = on; } $("pt").textContent = mode === "net" ? "메뉴" : "잠깐 멈췄어요"; $("pn").textContent = mode === "net" ? "온라인에서는 게임이 멈추지 않아요!" : ""; pop("pause", on); if (on) sfx.boost(false); }; $("pauseB").onclick = () => pauseOn(true); $("resume").onclick = () => { sfx.click(); pauseOn(false); };
$("lb").onclick = () => { if (tut) return; pop("full", true); fillNow(); }; $("fullX").onclick = () => pop("full", false); const fillNow = () => fill($("flist"), game.rank().map((s, i) => ({ r: i + 1, id: s.id, n: s.name, k: s.k, h: s.h, s: s.live ? s.score : 0, x: s.kills })));
async function ranks(k) { for (const b of $("rtabs").children) { b.classList.toggle("on", b.dataset.r === k); b.onclick = () => { sfx.click(); ranks(b.dataset.r); }; } const b = $("rlist"); b.textContent = ""; const day = d => { const x = new Date(d); return `${x.getMonth() + 1}월 ${x.getDate()}일`; };
  if (k === "me") { const s = document.createElement("div"); s.className = "stat3"; for (const [a, v] of [["최고 점수", num(save.st.best)], ["쓰러뜨림", num(save.st.kills)], ["1등", save.st.wins + "번"]]) { const x = el("div"); x.append(el("b", "", v), a); s.append(x); } b.append(s); if (!save.hist.length) b.append(el("p", "note", "아직 기록이 없어요. 한 판 해 볼까요?")); save.hist.forEach((h, i) => b.append(row(i + 1, save.skin, h.m, `${day(h.d)} · ${h.x}마리${h.r ? ` · ${h.r}등` : ""}`, num(h.s)))); return; }
  b.append(el("p", "note", "불러오는 중…")); try { const l = await (await fetch("api/ranks", { cache: "no-store" })).json(); b.textContent = ""; if (!l.length) b.append(el("p", "note", "아직 비어 있어요. 온라인에서 첫 기록을 세워 보세요!")); l.forEach((x, i) => b.append(row(["🥇", "🥈", "🥉"][i] || i + 1, cleanSkin(x.k), x.n, `${day(x.d)} · ${x.x}마리`, num(x.s)))); } catch { b.textContent = ""; b.append(el("p", "note", "순위표를 불러오지 못했어요. 인터넷을 확인해 주세요.")); } }

// ---- 스킨 ----
let tab = -1, thumbs = [], run = 0; const ctxOf = (c, w, h) => { const d = Math.min(2, devicePixelRatio || 1); c.width = Math.round(w * d); c.height = Math.round(h * d); return c.getContext("2d"); };
function grid() {
  const T = $("tabs"); T.textContent = ""; [["✨ 완성 스킨", -1], ...GROUPS.map(([n], i) => [n, i])].forEach(([n, i]) => { const b = el("button", i === tab ? "on" : "", n); b.onclick = () => { sfx.click(); tab = i; grid(); $("grid").scrollTop = 0; }; T.append(b); if (i === tab) requestAnimationFrame(() => T.scrollLeft = b.offsetLeft - T.offsetLeft - T.clientWidth / 2 + b.clientWidth / 2); });
  const G = $("grid"), top = G.scrollTop; G.textContent = ""; thumbs = []; G.classList.toggle("sets", tab < 0);
  if (tab < 0) { SETS.forEach(([n, k]) => { const lk = setLock(k, save.st), b = el("button", "it" + (save.skin.join() === k.join() ? " on" : "") + (lk ? " lock" : "")), c = el("canvas"); b.append(c, n); thumbs.push([c, k]); if (lk) b.append(el("em", "", lk), el("span", "lk", "🔒")); b.onclick = () => { if (lk) { sfx.no(); return toast(`${lk} 하면 열려요!`.replace("점 하면", "점을 넘으면").replace("기 하면", "면")); } sfx.pick(); save.skin = k.slice(); store(); grid(); }; G.append(b); }); G.scrollTop = top; return; }
  GROUPS[tab][1].forEach((n, i) => { const lk = lockOf(tab, i, save.st), b = el("button", "it" + (save.skin[tab] === i ? " on" : "") + (lk ? " lock" : "")); if (tab < 2) { const s = el("i", "sw"); s.style.background = COLORS[i][1]; b.append(s); } else { const c = el("canvas"); b.append(c); const k = save.skin.slice(); k[tab] = i; thumbs.push([c, k]); } b.append(n); if (lk) { b.append(el("em", "", lk), el("span", "lk", "🔒")); }
    b.onclick = () => { if (lk) { sfx.no(); return toast(`${lk} 하면 열려요!`.replace("점 하면", "점을 넘으면").replace("기 하면", "면")); } sfx.pick(); save.skin = save.skin.slice(); save.skin[tab] = i; store(); if (tab === 6) run = performance.now() + 1800; grid(); }; G.append(b); }); G.scrollTop = top;
}
$("dice").onclick = () => { sfx.pick(); let k; k = randomSkin(Math.random).map((v, i) => lockOf(i, v, save.st) ? save.skin[i] : v); save.skin = k; store(); grid(); }; $("tryB").onclick = () => { sfx.click(); run = performance.now() + 2500; };
function thumbDraw() { let n = 6; while (thumbs.length && n--) { const [c, k] = thumbs.shift(); if (!c.isConnected) continue; const x = ctxOf(c, c.clientWidth || 90, 62), w = c.width; if (tab < 0) R.preview(x, k, 0.7, { len: 170, amp: 10, s: Math.min(w / 205, c.height / 56) }); else if (tab === 2) R.preview(x, k, 0.4, { len: 260, s: w / 74, x: 76, amp: 0 }); else if (tab === 6) R.preview(x, k, 0.8, { len: 150, boost: 0.8, amp: 6 }); else R.preview(x, k, 0.5, { len: 200, s: w / 66, x: 94, amp: 0 }); } }

// ---- 튜토리얼 ----
function startTut() { drop(); hearts(0); mode = "ai"; lastOpt = { diff: 0, min: 10 }; tut = { i: 0, v: 0, a: null, s: 0 }; game = new Game(R, ui, 0.045); link = new LocalLink({ diff: 0, min: 10, name: save.name, skin: save.skin, god: true }, { msg: o => game.msg(o), bin: b => game.bin(b) }); tutShow(); }
const TUT = () => [[touch ? "왼쪽 아래 조이스틱을 밀어서 방향을 바꿔요" : "마우스를 움직이면 뱀이 따라와요", touch ? "화면 아무 데나 눌러도 돼요" : "방향키나 WASD 도 돼요"], ["반짝이는 열매를 먹어요", "먹을수록 길고 굵어져요"], [touch ? "오른쪽 아래 💨 달리기를 꾹 눌러요" : "마우스를 꾹 누르거나 스페이스바로 달려요", "빨라지는 대신 몸이 조금씩 줄어요"], ["다른 뱀의 몸에 머리가 닿으면 쓰러져요!", "반대로 내 몸에 부딪히게 만들면 내가 이겨요. 쓰러진 뱀은 맛있는 먹이가 돼요."], ["준비 끝! 이제 진짜로 겨뤄 봐요", "🍯 먹이 축제와 맵 끝 빨간 울타리도 잊지 마세요."]];
function tutShow() { const b = $("tutor"), [a, c] = TUT()[tut.i]; b.textContent = a; b.append(el("small", "", c)); if (tut.i < 3) { const q = el("div", "bar"); q.append(tut.bar = el("i")); tut.bar.style.width = "0%"; b.append(q); } else { const n = el("button", "btn green", tut.i === 3 ? "알겠어요" : "시작하기"); n.onclick = () => { sfx.pick(); if (tut.i === 3) { tut.i = 4; tutShow(); } else { save.tut = 1; store(); startAI({ diff: save.diff, min: save.min }); } }; b.append(n); } b.classList.add("on"); tut.v = 0; tut.s = game.me ? game.me.score : 100; }
function tutTick(dt) { const m = game.me; if (!m || !m.n || tut.i > 2) return; if (tut.i === 0) { if (tut.a != null) tut.v += Math.abs(angDiff(m.a, tut.a)) / 4; tut.a = m.a; } else if (tut.i === 1) { tut.v = Math.max(tut.v, (m.score - tut.s) / 30); } else { link.s.score = Math.max(link.s.score, 180); if (m.fb) tut.v += dt / 1.6; } tut.bar.style.width = Math.min(1, tut.v) * 100 + "%"; if (tut.v >= 1) { sfx.pick(); tut.i++; tutShow(); } }
$("tut").onclick = () => { sfx.pick(); startTut(); };

// ---- 조작 ----
let touch = matchMedia("(pointer:coarse)").matches, aim = 0, hasAim = false, mouseB = false, boostBtn = false, stick = null; const keys = new Set(), KEY = { ArrowUp: "u", KeyW: "u", ArrowDown: "d", KeyS: "d", ArrowLeft: "l", KeyA: "l", ArrowRight: "r", KeyD: "r", Space: "b", ShiftLeft: "b", ShiftRight: "b" };
const setTouch = v => { touch = v; document.body.classList.toggle("touch", v); }; setTouch(touch); const cv = $("cv"), st = $("stick");
let mouse = null; // 마지막 마우스 자리. 마우스를 가만히 둬도 뱀은 계속 그쪽으로 가요
const mouseAim = e => { mouse = { x: e.clientX, y: e.clientY, on: true }; };
const followMouse = () => { const m = game.me; if (!mouse || !mouse.on || !m.n) return; const dx = mouse.x - ((m.P[0] - R.cx) * R.s + R.W / 2), dy = mouse.y - ((m.P[1] - R.cy) * R.s + R.H / 2); if (Math.hypot(dx, dy) > 10) { aim = Math.atan2(dy, dx); hasAim = true; } };
window.addEventListener("pointermove", e => { if (stick && e.pointerId === stick.id) { moveStick(e); return; } if (e.pointerType === "mouse") mouseAim(e); });
cv.addEventListener("pointerdown", e => { e.preventDefault(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); if (e.pointerType === "mouse") { if (touch) setTouch(false); mouseB = true; mouseAim(e); return; } if (!touch) setTouch(true); mouse = null; if (!playing || stick) return; stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; st.style.left = e.clientX + "px"; st.style.top = e.clientY + "px"; });
function moveStick(e) { let dx = e.clientX - stick.x, dy = e.clientY - stick.y; const d = Math.hypot(dx, dy); if (d > 6) { aim = Math.atan2(dy, dx); hasAim = true; } if (d > 46) { const k = d - 46; stick.x += dx / d * k; stick.y += dy / d * k; dx *= 46 / d; dy *= 46 / d; st.style.left = stick.x + "px"; st.style.top = stick.y + "px"; } st.firstChild.style.transform = `translate(${dx}px,${dy}px)`; }
const up = e => { if (e.pointerType === "mouse") mouseB = false; if (stick && e.pointerId === stick.id) { stick = null; st.style.left = st.style.top = ""; st.firstChild.style.transform = ""; } if (e.pointerId === boostBtn) { boostBtn = false; $("boost").classList.remove("dn"); } }; for (const t of ["pointerup", "pointercancel"]) window.addEventListener(t, up);
$("boost").addEventListener("pointerdown", e => { e.preventDefault(); boostBtn = e.pointerId; $("boost").classList.add("dn"); }); window.addEventListener("blur", () => { keys.clear(); mouseB = false; });
window.addEventListener("keydown", e => { if (e.target.tagName === "INPUT") return; const k = KEY[e.code]; if (k && playing) { e.preventDefault(); keys.add(k); } if (e.repeat) return; if (e.code === "Escape" && playing) pops.has("full") ? pop("full", false) : pauseOn(!pops.has("pause")); if (e.code === "KeyM") flipSound(); }); window.addEventListener("keyup", e => { const k = KEY[e.code]; if (k) keys.delete(k); });
for (const t of ["contextmenu", "gesturestart", "dblclick"]) document.addEventListener(t, e => e.preventDefault()); document.addEventListener("touchmove", e => { if (!e.target.closest(".card,#grid,#tabs,.list,.chips")) e.preventDefault(); }, { passive: false });
document.addEventListener("visibilitychange", () => { if (document.hidden) { keys.clear(); mouseB = false; if (mode === "ai" && playing) pauseOn(true); } last = performance.now(); });

// ---- 화면 크기 ----
let dprK = 1; function resize() { const v = document.documentElement; R.size(v.clientWidth || innerWidth, $("cv").clientHeight || innerHeight, Math.min(devicePixelRatio || 1, 2) * dprK); heroC = null; } let heroC = null; window.addEventListener("resize", resize); window.addEventListener("orientationchange", () => setTimeout(resize, 250)); if (window.visualViewport) visualViewport.addEventListener("resize", () => { if (document.activeElement.tagName !== "INPUT") { window.scrollTo(0, 0); resize(); } });

// ---- 작은 지도 ----
// 작은 지도: 내 둘레 9km 를 보여 주고, 오른쪽 아래 네모에 넓은 맵 전체에서 내 자리를 보여 줘요
const mg = $("map").getContext("2d"), SPAN = 9000; function drawMap() {
  const k = 300 / SPAN, g = mg, x0 = R.cx - SPAN / 2, y0 = R.cy - SPAN / 2, X = x => (x - x0) * k, Y = y => (y - y0) * k, dot = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }, hold = v => Math.max(9, Math.min(291, v));
  for (let j = Math.floor(y0 / TILE); j * TILE < y0 + SPAN; j++) for (let i = Math.floor(x0 / TILE); i * TILE < x0 + SPAN; i++) g.drawImage(R.land.cv, X(i * TILE), Y(j * TILE), TILE * k + 0.5, TILE * k + 0.5);
  g.fillStyle = "rgba(8,12,44,.28)"; g.fillRect(0, 0, 300, 300); g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = 1; g.beginPath(); for (let v = Math.ceil(x0 / 2000) * 2000; v < x0 + SPAN; v += 2000) { g.moveTo(X(v), 0); g.lineTo(X(v), 300); } for (let v = Math.ceil(y0 / 2000) * 2000; v < y0 + SPAN; v += 2000) { g.moveTo(0, Y(v)); g.lineTo(300, Y(v)); } g.stroke();
  g.fillStyle = "rgba(5,6,18,.85)"; const L = X(0), T = Y(0), E = X(MAP), B = Y(MAP); if (L > 0) g.fillRect(0, 0, L, 300); if (T > 0) g.fillRect(0, 0, 300, T); if (E < 300) g.fillRect(E, 0, 300, 300); if (B < 300) g.fillRect(0, B, 300, 300); if (L > 0 || T > 0 || E < 300 || B < 300) { g.strokeStyle = "#ff4d63"; g.lineWidth = 4; g.strokeRect(L, T, E - L, B - T); }
  const f = game.fest; if (f) { const z = 1 + 0.25 * Math.sin(game.t * 6), x = hold(X(f.x)), y = hold(Y(f.y)); g.fillStyle = "rgba(255,200,50,.35)"; dot(x, y, 17 * z); g.fillStyle = "#ffd23b"; dot(x, y, 7); }
  for (const s of game.sn) { if (!s.alive || !s.n || s.id === game.id) continue; let x = X(s.P[0]), y = Y(s.P[1]); if (s.h) { x = hold(x); y = hold(y); } g.fillStyle = s.h ? "#7df4ff" : "#ff8d7a"; dot(x, y, (s.h ? 6 : 3.2) + Math.min(4, s.w / 26 - 1)); }
  g.strokeStyle = "rgba(255,255,255,.65)"; g.lineWidth = 2; g.strokeRect(X(R.cx - R.vw), Y(R.cy - R.vh), R.vw * 2 * k, R.vh * 2 * k); const m = game.me; if (m.alive && m.n) { g.save(); g.translate(X(m.P[0]), Y(m.P[1])); g.rotate(m.a); g.fillStyle = "#ffe14a"; g.strokeStyle = "#1a1500"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(13, 0); g.lineTo(-8, 8); g.lineTo(-4, 0); g.lineTo(-8, -8); g.closePath(); g.stroke(); g.fill(); g.restore(); }
  g.fillStyle = "rgba(6,9,34,.82)"; g.fillRect(222, 222, 72, 72); g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 2; g.strokeRect(222, 222, 72, 72); g.fillStyle = "#ffe14a"; dot(222 + R.cx / MAP * 72, 222 + R.cy / MAP * 72, 5);
}
let hudT = 0, slow = 0; function hud(dt) {
  hudT += dt; if (hudT < 0.12) return; hudT = 0; slow++; const g = game, m = g.me, l = g.rank(), r = l.findIndex(s => s.id === g.id) + 1, L = Math.ceil(g.left); $("hs").textContent = num(m.live ? m.score : 0); $("hr").textContent = `${r}등 / ${SLOTS} · ${m.kills}마리`; $("time").textContent = tut ? "배우기" : `${L / 60 | 0}:${String(L % 60).padStart(2, "0")}`; $("time").classList.toggle("hot", !tut && L <= 20 && L > 0); $("boost").classList.toggle("no", m.score <= BOOST_MIN); drawMap();
  if (slow % 3 === 0) { const b = $("lb"), n = R.H < 480 ? 3 : R.W <= 640 ? 5 : 10; b.textContent = ""; const h = l.filter(s => s.h).length; b.append(el("u", "", `🏆 순위 · 사람 ${h} AI ${SLOTS - h}`)); const add = (s, i, c) => { const p = el("p", (s.id === g.id ? "m" : s.h ? "h" : "") + c); p.append(el("span", "", i + 1), el("span", "", s.name), el("span", "", num(s.live ? s.score : 0))); b.append(p); }; l.slice(0, n).forEach((s, i) => add(s, i, "")); if (r > n) add(m, r - 1, " sep"); if (m.n) { const [bn, bi] = BIOMES[biomeAt(R.cx, R.cy)]; $("hb").textContent = `${bi} ${bn}`; } if (pops.has("full") && slow % 9 === 0) { const t = $("flist").scrollTop; fillNow(); requestAnimationFrame(() => $("flist").scrollTop = t); } }
  if (g.wait <= 0 && !tut && [60, 30, 10].includes(L) && g.warn !== L) { g.warn = L; big(`${L}초 남았어요!`, 1200); }
}
function arrow() { const a = $("arrow"), f = game.fest, m = game.me; if (!f || !m.n || !m.live) { a.style.display = "none"; return; } const dx = f.x - R.cx, dy = f.y - R.cy, x = dx * R.s, y = dy * R.s, W = R.W / 2 - 40, H = R.H / 2 - 150; if (Math.abs(x) < W && Math.abs(y) < H + 60) { a.style.display = "none"; return; } const k = Math.min(W / Math.abs(x || 1), H / Math.abs(y || 1)), q = Math.atan2(y, x); a.style.display = "flex"; a.style.transform = `translate(${R.W / 2 + x * k}px,${R.H / 2 + y * k}px) rotate(${q + Math.PI / 4}rad)`; }

// ---- 매 순간 ----
let last = performance.now(), avg = 16, nq = 0, tryA = 0, bad = 0, fixQ = false;
function loop(n) {
  requestAnimationFrame(loop); const raw = n - last; if (mode === "demo" && scr !== "home" && raw < 30) return; last = n; const dt = Math.min(0.1, Math.max(0.001, raw / 1000));
  try {
    if (scr === "skin") { thumbDraw(); const c = $("stage"); if (!c.g || c.w !== c.clientWidth) { c.w = c.clientWidth; c.g = ctxOf(c, c.clientWidth, c.clientHeight); } const L = Math.min(300, 60 + c.width / c.height * 62); c.b = (c.b || 0) + ((run > n ? 1 : 0) - (c.b || 0)) * Math.min(1, dt * 6); R.preview(c.g, save.skin, n / 1000, { len: L, s: Math.min(c.width / (L + 50), c.height / 72), boost: c.b > 0.02 ? c.b : 0 }); }
    else if (scr === "home") { const c = $("hero"); if (!c.g || c.w !== c.clientWidth) { c.w = c.clientWidth; c.g = ctxOf(c, c.clientWidth, c.clientHeight); } R.preview(c.g, save.skin, n / 1000, { len: 250, s: Math.min(c.width / 300, c.height / 66) }); }
    if (pops.has("namepop")) { const c = $("nprev"); if (c.w !== c.clientWidth) { c.w = c.clientWidth; c.g = ctxOf(c, c.clientWidth, c.clientHeight); } R.preview(c.g, save.skin, n / 1000, { len: 230, s: Math.min(c.width / 280, c.height / 62) }); }
    if (!game) return;
    if (playing) { let x = 0, y = 0; if (keys.has("u")) y--; if (keys.has("d")) y++; if (keys.has("l")) x--; if (keys.has("r")) x++; if (x || y) { aim = Math.atan2(y, x); hasAim = true; if (mouse) mouse.on = false; } else followMouse(); const on = game.me && game.me.live; if (!hasAim && on && game.me.n) aim = game.me.a; const b = on && (keys.has("b") || mouseB && !pops.size || boostBtn !== false); if (on) link.input(aim, b); if (!on) hasAim = false; sfx.boost(on && game.me.fb && !pops.has("pause")); if (tut) tutTick(dt); }
    if (link) link.update(dt); if (!game) return; const sc = game.update(dt); if (sc) R.frame(sc, game.frozen ? 0 : dt);
    if (mode !== "demo" && sc && $("hud").classList.contains("show")) { hud(dt); arrow(); if (pops.has("gather")) { const w = Math.ceil(game.wait); if (w !== game.lastN) { game.lastN = w; if (w > 0 && w <= 3) { $("gnum").textContent = w; sfx.count(false); } if (w <= 0) { pop("gather", false); big("출발!", 900); sfx.count(true); } } } if (pops.has("over") && ui.nextAt) $("onote").textContent = `${Math.max(0, Math.ceil((ui.nextAt - n) / 1000))}초 뒤 새 판이 저절로 시작돼요.`; }
  } catch (e) { console.error(e); }
  if (raw < 200 && !document.hidden) { // 느린 기기에서는 선명도를 조금 낮춰 부드럽게. 낮춰도 빨라지지 않으면(절전 모드 등) 도로 올려요
    avg += (raw - avg) * 0.04; if (!fixQ && ++nq > 100 && (playing || scr === "home")) { if (tryA) { if (avg > tryA * 0.9) { if (++bad > 1) { dprK = 1; fixQ = true; resize(); } } else bad = 0; tryA = 0; } if (!fixQ && avg > 23 && dprK > 0.55) { tryA = avg; dprK = Math.max(0.55, dprK - 0.15); resize(); } nq = 0; }
  }
}
resize(); if (noName) save.name = "꿈틀이" + (10 + Math.random() * 90 | 0); const inv = (new URLSearchParams(location.search).get("room") || "").toUpperCase(); home(); if (/^[A-Z0-9]{5}$/.test(inv)) { history.replaceState(null, "", location.pathname); show("online"); $("code").value = inv; toast("초대받은 방이에요. ‘들어가기’를 눌러요!"); }
if (noName) askName(); // 처음 온 사람은 이름부터 지어요
if (new URLSearchParams(location.search).has("debug") || /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.__kk = { get game() { return game; }, get link() { return link; }, R, save, get avg() { return avg; }, get dprK() { return dprK; } };
requestAnimationFrame(loop);
