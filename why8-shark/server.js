// Why8 · Shark — ลงไพ่ห้ามซ้ำ ไม่งั้นฉลามงับ (เซิร์ฟเวอร์)
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const app = express();
app.set('trust proxy', true);
app.get('/healthz', (req, res) => res.json({ ok: true, rooms: rooms.size }));
app.use(express.static(path.join(__dirname, 'public')));
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 20000, pingTimeout: 25000 });

const rooms = new Map();
const uid = () => Math.random().toString(36).slice(2, 10);
const newCode = () => { let c; do { c = Math.random().toString(36).slice(2, 6).toUpperCase(); } while (rooms.has(c)); return c; };
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// อวัยวะที่เสียไปทีละครั้ง (ครั้งสุดท้าย = หัว = ตาย)
const PARTS = {
  3: [['legL', 'legR'], ['armL', 'armR'], ['head']],
  5: [['legL'], ['legR'], ['armL'], ['armR'], ['head']],
};
const PART_TH = { legL: 'ขาซ้าย', legR: 'ขาขวา', armL: 'แขนซ้าย', armR: 'แขนขวา', head: 'หัว' };

const DEFAULT_SETTINGS = {
  lives: 5,        // 3 หรือ 5 ครั้งโดนงับ
  mouthSize: 8,    // ช่องฟันในปากฉลาม — ลงครบโดยไม่ซ้ำ = ฉลามอิ่ม ได้อวัยวะคืน 1
  maxNum: 12,      // เลขไพ่ 1..maxNum
  handSize: 4,     // ไพ่ในมือ
  turnSec: 20,     // เวลาต่อตา
  peek: 2,         // เห็นเลขไพ่ที่ลงกี่วิ (0 = เห็นตลอด)
  trap: true,      // มีฟันกับดัก 1 ซี่ ลงช่องนั้นโดนงับเลย (แบบของเล่นฉลามงับ)
};

const activePlayers = (room) => [...room.players.values()].filter((p) => !p.spectator);

// ---------- state (ไพ่ในมือส่งให้เจ้าของเท่านั้น) ----------
function publicState(room, forId) {
  const now = Date.now();
  const st = room.settings;
  const n = room.mouth.length;
  const me = room.players.get(forId);
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    settings: st,
    parts: PARTS[st.lives],
    players: [...room.players.values()].map((p) => ({
      id: p.id, name: p.name, connected: p.connected, spectator: p.spectator,
      alive: p.alive, lost: p.lost, safe: p.safe, bites: p.bites, heals: p.heals, place: p.place,
      handCount: p.hand ? p.hand.length : 0,
    })),
    order: room.order,
    turnId: room.phase === 'playing' && !room.busy ? room.order[room.turnIdx] : null,
    busy: !!room.busy,
    deadline: room.deadline,
    mouth: room.mouth.map((m, i) => ({
      by: m.by,
      num: st.peek === 0 || room.revealAll || (i === n - 1 && now < room.revealUntil) ? m.num : null,
    })),
    trapSlot: room.revealAll && room.event && room.event.type === 'trap' ? room.trapSlot : null,
    event: room.event,
    deckCount: room.deck.length,
    hand: me && me.hand ? me.hand : [],
    now,
  };
}
function broadcast(room) {
  for (const p of room.players.values()) if (p.connected && p.socketId) io.to(p.socketId).emit('state', publicState(room, p.id));
}
function sysChat(room, text) {
  const msg = { id: uid(), sys: true, text, t: Date.now() };
  room.chat.push(msg); if (room.chat.length > 200) room.chat.shift();
  io.to(room.code).emit('chat', msg);
}
function clearTimers(room) { room.timers.forEach(clearTimeout); room.timers = []; }
function later(room, ms, fn) { room.timers.push(setTimeout(fn, ms)); }

// ---------- ไพ่ ----------
let cardSeq = 1;
function buildDeck(room) {
  const st = room.settings;
  const copies = Math.max(4, Math.ceil((activePlayers(room).length * st.handSize + st.mouthSize) * 1.5 / st.maxNum));
  const deck = [];
  for (let n = 1; n <= st.maxNum; n++) for (let k = 0; k < copies; k++) deck.push({ id: cardSeq++, num: n });
  return shuffle(deck);
}
function draw(room, p, k) {
  for (let i = 0; i < k; i++) {
    if (!room.deck.length) { room.deck = shuffle(room.discard); room.discard = []; }
    if (!room.deck.length) return;
    p.hand.push(room.deck.pop());
  }
  p.hand.sort((a, b) => a.num - b.num);
}
function resetMouth(room) {
  room.discard.push(...room.mouth.map((m) => ({ id: m.cid, num: m.num })));
  room.mouth = [];
  room.revealAll = false;
  room.revealUntil = 0;
  // ฟันกับดักสุ่มจากฟันทั้งแถว (2 เท่าของช่อง) → ราวครึ่งหนึ่งของรอบไม่มีกับดักในช่องที่ลงได้
  const m = room.settings.mouthSize;
  const t = 1 + Math.floor(Math.random() * (m * 2 - 1));
  room.trapSlot = room.settings.trap && t < m ? t : -1;
}

// ---------- โฟลว์เกม ----------
function startGame(room) {
  clearTimers(room);
  const ps = activePlayers(room);
  room.order = shuffle(ps.map((p) => p.id));
  room.deck = buildDeck(room);
  room.discard = [];
  room.mouth = [];
  room.deaths = 0;
  room.startedWith = ps.length;
  ps.forEach((p) => { p.lost = 0; p.alive = true; p.safe = 0; p.bites = 0; p.heals = 0; p.place = null; p.hand = []; draw(room, p, room.settings.handSize); });
  resetMouth(room);
  room.phase = 'playing';
  room.event = null;
  room.busy = false;
  sysChat(room, `🦈 ฉลามหิวแล้ว! ลงไพ่ห้ามซ้ำเลขที่อยู่ในปาก ไม่งั้นโดนงับ`);
  beginTurn(room, 0);
}

function nextAliveIdx(room, from) {
  const n = room.order.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    const p = room.players.get(room.order[i]);
    if (p && p.alive) return i;
  }
  return -1;
}

function beginTurn(room, idx) {
  room.turnIdx = idx;
  const p = room.players.get(room.order[idx]);
  if (!p || !p.alive) return nextTurn(room);
  if (!p.hand.length) { sysChat(room, `🃏 ${p.name} ไม่มีไพ่ ข้ามตา`); return later(room, 800, () => nextTurn(room)); }
  const ms = p.connected ? room.settings.turnSec * 1000 : 5000;
  room.deadline = Date.now() + ms;
  broadcast(room);
  later(room, ms + 250, () => playCard(room, p.id, null, true));
}
function nextTurn(room) {
  const i = nextAliveIdx(room, room.turnIdx);
  if (i < 0) return endGame(room);
  beginTurn(room, i);
}

function playCard(room, pid, cardId, auto = false) {
  if (room.phase !== 'playing' || room.busy) return;
  if (room.order[room.turnIdx] !== pid) return;
  const p = room.players.get(pid);
  let i = p.hand.findIndex((c) => c.id === cardId);
  if (i < 0) { if (!auto || !p.hand.length) return; i = Math.floor(Math.random() * p.hand.length); }
  clearTimers(room);
  const st = room.settings;
  const card = p.hand.splice(i, 1)[0];
  const slot = room.mouth.length;
  const dupSlot = room.mouth.findIndex((m) => m.num === card.num);
  room.mouth.push({ num: card.num, by: pid, cid: card.id });
  draw(room, p, 1);
  room.deadline = null;
  const base = { by: pid, num: card.num, slot, auto, t: Date.now() };
  if (auto) sysChat(room, `⏰ ${p.name} หมดเวลา สุ่มลงให้เลข ${card.num}`);

  if (dupSlot >= 0 || slot === room.trapSlot) {
    // งับ!
    room.busy = true;
    room.revealAll = true;
    room.event = { ...base, type: dupSlot >= 0 ? 'dup' : 'trap', dupSlot };
    broadcast(room);
    later(room, 2200, () => bite(room, p));
    return;
  }

  p.safe += 1;
  if (room.mouth.length >= st.mouthSize) {
    // ฉลามอิ่ม — คนที่ลงใบสุดท้ายได้อวัยวะคืน 1
    room.busy = true;
    room.revealAll = true;
    const healed = p.lost > 0 ? PARTS[st.lives][p.lost - 1].map((x) => PART_TH[x]).join(' + ') : null;
    if (healed) { p.lost -= 1; p.heals += 1; }
    room.event = { ...base, type: 'full', healed };
    sysChat(room, `😋 ฉลามอิ่ม! ${p.name} ลงใบที่ ${st.mouthSize} รอด${healed ? ` ได้${healed}คืน` : ''}`);
    broadcast(room);
    later(room, 2000, () => { resetMouth(room); room.busy = false; room.event = { type: 'reset', t: Date.now() }; nextTurn(room); });
    return;
  }

  room.event = { ...base, type: 'play' };
  room.revealUntil = st.peek ? Date.now() + st.peek * 1000 : 0;
  if (st.peek) later(room, st.peek * 1000 + 50, () => broadcast(room));
  nextTurn(room);
}

function bite(room, p) {
  const groups = PARTS[room.settings.lives];
  const ev = room.event;
  p.lost += 1; p.bites += 1;
  const lostTxt = groups[p.lost - 1].map((x) => PART_TH[x]).join(' + ');
  const why = ev.type === 'dup' ? `ลงเลข ${ev.num} ซ้ำ` : `ลงโดนฟันกับดัก`;
  if (p.lost >= groups.length) {
    p.alive = false;
    room.deaths += 1;
    p.place = room.startedWith - room.deaths + 1;
    sysChat(room, `💀 งับ! ${p.name} ${why} — โดนงับหัว ตกรอบ!`);
  } else {
    sysChat(room, `🦈 งับ! ${p.name} ${why} — เสีย${lostTxt}`);
  }
  room.event = { ...ev, type: 'bitten', cause: ev.type, lostTxt, dead: !p.alive };
  resetMouth(room);
  room.busy = false;
  const alive = room.order.filter((id) => { const q = room.players.get(id); return q && q.alive; });
  if (alive.length === 0 || (room.startedWith > 1 && alive.length <= 1)) return endGame(room);
  nextTurn(room);
}

function endGame(room) {
  clearTimers(room);
  room.phase = 'gameOver';
  room.deadline = null;
  room.busy = false;
  room.order.forEach((id) => { const p = room.players.get(id); if (p && p.alive) p.place = 1; });
  const w = room.order.map((id) => room.players.get(id)).find((p) => p && p.place === 1);
  sysChat(room, w ? `🏆 ${w.name} รอดจากฉลามคนสุดท้าย!` : '🦈 ฉลามกินหมดทุกคน…');
  broadcast(room);
}

// ---------- socket ----------
io.on('connection', (socket) => {
  let room = null;
  let me = null;

  const join = (r, p) => {
    room = r; me = p;
    p.connected = true; p.socketId = socket.id;
    socket.join(r.code);
    socket.emit('joined', { playerId: p.id, code: r.code });
    socket.emit('chatHistory', r.chat);
    broadcast(r);
  };
  const newPlayer = (name, spectator) => ({ id: uid(), name: cleanName(name), connected: true, spectator, alive: false, lost: 0, safe: 0, bites: 0, heals: 0, place: null, hand: [] });

  socket.on('create', ({ name }) => {
    const code = newCode();
    const r = { code, hostId: null, players: new Map(), settings: { ...DEFAULT_SETTINGS }, phase: 'lobby', order: [], turnIdx: -1, mouth: [], deck: [], discard: [], timers: [], chat: [], event: null, busy: false };
    const p = newPlayer(name, false);
    r.hostId = p.id; r.players.set(p.id, p); rooms.set(code, r);
    join(r, p);
    sysChat(r, `🏝️ ${p.name} เปิดห้อง ${code}`);
  });

  socket.on('join', ({ code, name, playerId }) => {
    const r = rooms.get(String(code || '').toUpperCase().trim());
    if (!r) return socket.emit('errorMsg', 'ไม่เจอห้องนี้');
    let p = playerId && r.players.get(playerId);
    if (p) { if (name) p.name = cleanName(name); join(r, p); sysChat(r, `🔌 ${p.name} กลับมาแล้ว`); return; }
    if (r.players.size >= 10) return socket.emit('errorMsg', 'ห้องเต็มแล้ว (10 คน)');
    p = newPlayer(name, r.phase !== 'lobby');
    r.players.set(p.id, p);
    join(r, p);
    sysChat(r, `👋 ${p.name} กระโดดลงน้ำ${p.spectator ? ' (ดูอยู่บนเรือ รอเกมหน้า)' : ''}`);
  });

  socket.on('settings', (s) => {
    if (!room || me.id !== room.hostId || room.phase !== 'lobby') return;
    const st = room.settings;
    const pick = (v, list, d) => (list.includes(Number(v)) ? Number(v) : d);
    if (s.lives !== undefined) st.lives = pick(s.lives, [3, 5], st.lives);
    if (s.mouthSize !== undefined) st.mouthSize = pick(s.mouthSize, [6, 8, 10], st.mouthSize);
    if (s.maxNum !== undefined) st.maxNum = pick(s.maxNum, [9, 12, 15], st.maxNum);
    if (s.handSize !== undefined) st.handSize = pick(s.handSize, [3, 4, 5], st.handSize);
    if (s.turnSec !== undefined) st.turnSec = pick(s.turnSec, [10, 15, 20, 30], st.turnSec);
    if (s.peek !== undefined) st.peek = pick(s.peek, [0, 1, 2, 4], st.peek);
    if (s.trap !== undefined) st.trap = !!s.trap;
    broadcast(room);
  });

  socket.on('start', () => {
    if (!room || me.id !== room.hostId) return;
    if (!['lobby', 'gameOver'].includes(room.phase)) return;
    for (const [id, p] of room.players) if (!p.connected) room.players.delete(id);
    room.players.forEach((p) => { p.spectator = false; });
    startGame(room);
  });

  socket.on('backToLobby', () => {
    if (!room || me.id !== room.hostId) return;
    clearTimers(room);
    room.phase = 'lobby'; room.mouth = []; room.event = null; room.deadline = null; room.busy = false;
    room.players.forEach((p) => { p.spectator = false; p.hand = []; p.alive = false; p.lost = 0; p.place = null; });
    broadcast(room);
  });

  socket.on('play', (cardId) => { if (room && me) playCard(room, me.id, Number(cardId)); });

  socket.on('chat', (text) => {
    if (!room) return;
    const t = String(text || '').trim().slice(0, 300);
    if (!t) return;
    const msg = { id: uid(), from: me.id, name: me.name, text: t, t: Date.now() };
    room.chat.push(msg); if (room.chat.length > 200) room.chat.shift();
    io.to(room.code).emit('chat', msg);
  });

  socket.on('disconnect', () => {
    if (!room || !me || me.socketId !== socket.id) return;
    me.connected = false;
    sysChat(room, `💤 ${me.name} หลุดออกไป`);
    if (room.hostId === me.id) {
      const next = [...room.players.values()].find((p) => p.connected);
      if (next) { room.hostId = next.id; sysChat(room, `👑 ${next.name} เป็นหัวหน้าห้องแทน`); }
    }
    // หลุดตอนถึงตาตัวเอง → เหลือเวลา 5 วิ แล้วสุ่มลงให้
    if (room.phase === 'playing' && !room.busy && room.order[room.turnIdx] === me.id) {
      clearTimers(room);
      room.deadline = Date.now() + 5000;
      const r = room, id = me.id;
      later(r, 5250, () => playCard(r, id, null, true));
    }
    broadcast(room);
    const r = room;
    setTimeout(() => {
      if (rooms.get(r.code) === r && ![...r.players.values()].some((p) => p.connected)) { clearTimers(r); rooms.delete(r.code); }
    }, 30 * 60 * 1000);
  });
});

function cleanName(n) { return String(n || '').trim().slice(0, 16) || 'นักว่ายน้ำ'; }

process.on('uncaughtException', (e) => console.error('uncaught', e));
server.listen(PORT, '0.0.0.0', () => console.log(`Why8 Shark พร้อมที่ http://localhost:${PORT}`));
