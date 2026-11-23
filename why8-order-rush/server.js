// Why8 · ออเดอร์ถล่มร้าน — เกมจำออเดอร์หลายคน (เซิร์ฟเวอร์)
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { CATEGORIES, makeCard, gradeAnswer, shuffle, botAnswer, BOT_LEVELS } = require('./menu');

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

const DEFAULT_SETTINGS = {
  cardsPerPlayer: 'auto', // auto = น้อยกว่า 4 คน → คนละ 2 ใบ, 4 คนขึ้นไป → คนละ 1 ใบ
  showSec: 5,             // โชว์โจทย์ใบละกี่วิ
  answerSec: 45,          // เวลาพิมพ์ตอบต่อใบ
  rounds: 3,
  cats: ['tamsang', 'thai', 'cafe'],
};

function cardsPerPlayer(room) {
  const s = room.settings.cardsPerPlayer;
  if (s !== 'auto') return Math.max(1, Math.min(4, Number(s) || 1));
  return activePlayers(room).length < 4 ? 2 : 1;
}
const activePlayers = (room) => [...room.players.values()].filter((p) => !p.spectator);

// ---------- ส่ง state ให้ทุกคน (ซ่อนโจทย์ที่ยังไม่ควรเห็น) ----------
function publicState(room) {
  const cur = room.cards[room.serveIndex];
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    round: room.round,
    settings: room.settings,
    effectiveCardsPerPlayer: cardsPerPlayer(room),
    categories: CATEGORIES,
    players: [...room.players.values()].map((p) => ({ id: p.id, name: p.name, score: p.score, connected: p.connected, spectator: p.spectator, bot: p.bot || null })),
    botLevels: Object.fromEntries(Object.entries(BOT_LEVELS).map(([k, v]) => [k, v.label])),
    practice: !!room.practice,
    deadline: room.deadline,
    showIndex: room.showIndex,
    serveIndex: room.serveIndex,
    totalCards: room.cards.length,
    // ใบที่กำลังโชว์ช่วงจำ
    showing: room.phase === 'memorize' && room.showVisible && room.cards[room.showIndex]
      ? cardView(room.cards[room.showIndex], true) : null,
    // รายการโต๊ะทั้งหมด (ซ่อนเนื้อหาจนกว่าจะเฉลย)
    tables: room.cards.map((c, i) => cardView(c, c.result != null)),
    current: (room.phase === 'serve' || room.phase === 'reveal') && cur ? cardView(cur, room.phase === 'reveal') : null,
    countdown: room.countdown,
    now: Date.now(),
  };
}
function cardView(c, withContent) {
  const owner = c.ownerId;
  return {
    table: c.table,
    ownerId: owner,
    cat: c.card.cat,
    content: withContent ? { dish: c.card.dish, items: c.card.items } : null,
    answer: c.result != null ? c.answer : null,
    result: c.result,
    adjust: c.adjust || 0,
  };
}
const broadcast = (room) => io.to(room.code).emit('state', publicState(room));
function sysChat(room, text) {
  const msg = { id: uid(), sys: true, text, t: Date.now() };
  room.chat.push(msg); if (room.chat.length > 200) room.chat.shift();
  io.to(room.code).emit('chat', msg);
}
function clearTimers(room) { room.timers.forEach(clearTimeout); room.timers = []; }
function later(room, ms, fn) { room.timers.push(setTimeout(fn, ms)); }

// ---------- โฟลว์เกม ----------
function startGame(room) {
  room.players.forEach((p) => { p.score = 0; });
  room.round = 0;
  sysChat(room, '🔔 เปิดร้านแล้ว! เตรียมจำออเดอร์ให้ดี');
  nextRound(room);
}

function nextRound(room) {
  clearTimers(room);
  room.round += 1;
  const players = activePlayers(room);
  const per = cardsPerPlayer(room);
  const used = new Set();
  // สลับลำดับลูกค้า แต่ไม่ให้คนเดียวกันได้ติดกันถ้าเลี่ยงได้
  let owners = [];
  for (let k = 0; k < per; k++) owners.push(...shuffle(players.map((p) => p.id)));
  room.cards = owners.map((ownerId, i) => ({
    table: i + 1,
    ownerId,
    card: makeCard(room.settings.cats, room.round, used),
    answer: null,
    result: null,
    adjust: 0,
  }));
  room.phase = 'memorize';
  room.showIndex = -1;
  room.showVisible = false;
  room.serveIndex = -1;
  room.deadline = null;
  room.countdown = 3;
  sysChat(room, `📋 รอบที่ ${room.round}/${room.settings.rounds} — ลูกค้า ${room.cards.length} โต๊ะ (คนละ ${per} ใบ)`);
  broadcast(room);
  const tick = (n) => {
    room.countdown = n; broadcast(room);
    if (n > 0) later(room, 1000, () => tick(n - 1));
    else later(room, 600, () => { room.countdown = null; showNext(room); });
  };
  tick(3);
}

function showNext(room) {
  room.showIndex += 1;
  if (room.showIndex >= room.cards.length) {
    room.showVisible = false;
    later(room, 1200, () => startServe(room));
    broadcast(room);
    return;
  }
  room.showVisible = true;
  room.deadline = Date.now() + room.settings.showSec * 1000;
  broadcast(room);
  later(room, room.settings.showSec * 1000, () => {
    room.showVisible = false; room.deadline = null; broadcast(room);
    later(room, 900, () => showNext(room));
  });
}

function startServe(room) {
  room.phase = 'serve';
  room.serveIndex = -1;
  sysChat(room, '🍽️ ได้เวลาเสิร์ฟ! เจ้าของโต๊ะพิมพ์ออเดอร์ที่จำได้');
  serveNext(room);
}

function serveNext(room) {
  clearTimers(room);
  room.serveIndex += 1;
  if (room.serveIndex >= room.cards.length) return endRound(room);
  room.phase = 'serve';
  const c = room.cards[room.serveIndex];
  const owner = room.players.get(c.ownerId);
  room.deadline = Date.now() + room.settings.answerSec * 1000;
  broadcast(room);
  if (owner && owner.bot) { botTurn(room, c, owner); return; }
  // ถ้าเจ้าของโต๊ะหลุด ให้เวลาแค่ 8 วิ
  const ms = owner && owner.connected ? room.settings.answerSec * 1000 : 8000;
  if (!(owner && owner.connected)) room.deadline = Date.now() + ms;
  later(room, ms + 300, () => submitAnswer(room, c.ownerId, '', true));
}

// ---------- บอท (โหมดซ้อม) ----------
const BOT_NAMES = ['บอทมะลิ', 'บอทข้าวปั้น', 'บอทโกโก้', 'บอทต้มยำ', 'บอทชาเย็น', 'บอทขนมครก', 'บอทลูกชิ้น', 'บอทมัทฉะ'];
const BOT_LINES = {
  think: ['เอ๊ะ โต๊ะนี้สั่งอะไรนะ…', 'จำได้ๆ ใจเย็น', 'ขอนึกแป๊บ 🤔', 'ใบนี้ง่ายมาก (มั้ง)'],
  good: ['เป๊ะ! 😎', 'ฝีมือพนักงานดีเด่น', 'ง่ายจัง'],
  bad: ['ลืมไปครึ่งนึง 😭', 'ขอโทษค่ะลูกค้า…', 'ทำไมใบนี้ยากจัง'],
  cheer: ['เก่งมาก!', 'โห จำได้ไง', '👏👏'],
};
function botSay(room, bot, kind, chance = 1) {
  if (Math.random() > chance) return;
  const msg = { id: uid(), from: bot.id, name: bot.name, text: BOT_LINES[kind][Math.floor(Math.random() * BOT_LINES[kind].length)], t: Date.now() };
  room.chat.push(msg); if (room.chat.length > 200) room.chat.shift();
  io.to(room.code).emit('chat', msg);
}
function botTurn(room, c, bot) {
  const think = 2500 + Math.random() * 4500;
  later(room, 900, () => { io.to(room.code).emit('typing', { id: bot.id, on: true }); botSay(room, bot, 'think', 0.25); });
  later(room, think, () => {
    io.to(room.code).emit('typing', { id: bot.id, on: false });
    submitAnswer(room, bot.id, botAnswer(c.card, bot.bot));
  });
}
function addBot(room, level) {
  if (room.players.size >= 12) return null;
  const used = new Set([...room.players.values()].map((p) => p.name));
  const name = BOT_NAMES.find((n) => !used.has(n)) || 'บอท' + (room.players.size + 1);
  const lv = BOT_LEVELS[level] ? level : 'normal';
  const b = { id: uid(), name, score: 0, connected: true, spectator: false, bot: lv };
  room.players.set(b.id, b);
  return b;
}

function submitAnswer(room, playerId, text, timeout = false) {
  if (room.phase !== 'serve') return;
  const c = room.cards[room.serveIndex];
  if (!c || c.ownerId !== playerId) return;
  clearTimers(room);
  c.answer = String(text || '').slice(0, 200);
  c.result = gradeAnswer(c.card, c.answer);
  const p = room.players.get(playerId);
  if (p) p.score += c.result.score;
  room.phase = 'reveal';
  room.deadline = Date.now() + 7000;
  const who = p ? p.name : '?';
  if (timeout && !c.answer) sysChat(room, `⏰ โต๊ะ ${c.table}: ${who} หมดเวลา ลูกค้าโกรธแล้ว!`);
  else sysChat(room, `${c.result.perfect ? '🌟' : '🧾'} โต๊ะ ${c.table}: ${who} ได้ ${c.result.score} คะแนน${c.result.perfect ? ' (เป๊ะ!)' : ''}`);
  broadcast(room);
  if (p && p.bot) botSay(room, p, c.result.perfect || c.result.score >= c.result.max * 0.7 ? 'good' : 'bad', 0.5);
  else if (c.result.perfect) { const bots = activePlayers(room).filter((x) => x.bot); if (bots.length) botSay(room, bots[Math.floor(Math.random() * bots.length)], 'cheer', 0.6); }
  later(room, 7000, () => serveNext(room));
}

function endRound(room) {
  clearTimers(room);
  room.deadline = null;
  if (room.round >= room.settings.rounds) {
    room.phase = 'gameOver';
    const top = activePlayers(room).sort((a, b) => b.score - a.score)[0];
    sysChat(room, `🏆 ปิดร้าน! พนักงานดีเด่น: ${top ? top.name : '-'}`);
  } else {
    room.phase = 'roundEnd';
    sysChat(room, `✅ จบรอบที่ ${room.round} — หัวหน้าห้องกด "รอบต่อไป" ได้เลย`);
  }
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

  socket.on('create', ({ name, practice }) => {
    const code = newCode();
    const r = { code, hostId: null, players: new Map(), settings: { ...DEFAULT_SETTINGS, cats: [...DEFAULT_SETTINGS.cats] }, phase: 'lobby', round: 0, cards: [], timers: [], chat: [], showIndex: -1, serveIndex: -1 };
    const p = { id: uid(), name: cleanName(name), score: 0, connected: true, spectator: false };
    r.hostId = p.id; r.players.set(p.id, p); rooms.set(code, r);
    join(r, p);
    sysChat(r, `🏠 ${p.name} เปิดร้าน (ห้อง ${code})`);
    if (practice) {
      r.practice = true;
      ['easy', 'normal'].forEach((lv) => { const b = addBot(r, lv); sysChat(r, `🤖 ${b.name} (${BOT_LEVELS[lv].label}) เข้ามาซ้อมด้วย`); });
      broadcast(r);
    }
  });

  socket.on('join', ({ code, name, playerId }) => {
    const r = rooms.get(String(code || '').toUpperCase().trim());
    if (!r) return socket.emit('errorMsg', 'ไม่เจอห้องนี้');
    let p = playerId && r.players.get(playerId);
    if (p) { if (name) p.name = cleanName(name); join(r, p); sysChat(r, `🔌 ${p.name} กลับมาแล้ว`); return; }
    if (r.players.size >= 12) return socket.emit('errorMsg', 'ห้องเต็มแล้ว (12 คน)');
    p = { id: uid(), name: cleanName(name), score: 0, connected: true, spectator: r.phase !== 'lobby' };
    r.players.set(p.id, p);
    join(r, p);
    sysChat(r, `👋 ${p.name} เข้าร้าน${p.spectator ? ' (ดูไปก่อน รอเกมหน้า)' : ''}`);
  });

  socket.on('settings', (s) => {
    if (!room || me.id !== room.hostId || room.phase !== 'lobby') return;
    const st = room.settings;
    if (s.cardsPerPlayer !== undefined) st.cardsPerPlayer = s.cardsPerPlayer === 'auto' ? 'auto' : Math.max(1, Math.min(4, Number(s.cardsPerPlayer) || 1));
    if (s.showSec !== undefined) st.showSec = Math.max(2, Math.min(15, Number(s.showSec) || 5));
    if (s.answerSec !== undefined) st.answerSec = Math.max(15, Math.min(120, Number(s.answerSec) || 45));
    if (s.rounds !== undefined) st.rounds = Math.max(1, Math.min(10, Number(s.rounds) || 3));
    if (Array.isArray(s.cats)) { const c = s.cats.filter((x) => CATEGORIES[x]); if (c.length) st.cats = c; }
    broadcast(room);
  });

  socket.on('start', () => {
    if (!room || me.id !== room.hostId) return;
    if (!['lobby', 'gameOver'].includes(room.phase)) return;
    room.players.forEach((p) => { p.spectator = false; });
    for (const [id, p] of room.players) if (!p.connected) room.players.delete(id);
    startGame(room);
  });

  socket.on('addBot', ({ level } = {}) => {
    if (!room || me.id !== room.hostId || !['lobby', 'gameOver'].includes(room.phase)) return;
    const b = addBot(room, level);
    if (!b) return socket.emit('errorMsg', 'ห้องเต็มแล้ว');
    sysChat(room, `🤖 ${b.name} (${BOT_LEVELS[b.bot].label}) เข้าร้าน`);
    broadcast(room);
  });

  socket.on('setBot', ({ id, level }) => {
    if (!room || me.id !== room.hostId || !['lobby', 'gameOver'].includes(room.phase)) return;
    const b = room.players.get(id);
    if (!b || !b.bot) return;
    if (level === 'remove') { room.players.delete(id); sysChat(room, `👋 ${b.name} กลับบ้านแล้ว`); }
    else if (BOT_LEVELS[level]) b.bot = level;
    broadcast(room);
  });

  socket.on('nextRound', () => {
    if (!room || me.id !== room.hostId || room.phase !== 'roundEnd') return;
    nextRound(room);
  });

  socket.on('skipReveal', () => {
    if (!room || me.id !== room.hostId || room.phase !== 'reveal') return;
    serveNext(room);
  });

  socket.on('backToLobby', () => {
    if (!room || me.id !== room.hostId) return;
    clearTimers(room);
    room.phase = 'lobby'; room.cards = []; room.round = 0; room.deadline = null;
    room.players.forEach((p) => { p.spectator = false; });
    broadcast(room);
  });

  // หัวหน้าห้องปรับคะแนนโต๊ะได้ ±1 (เผื่อพิมพ์ถูกแต่ระบบไม่เข้าใจ)
  socket.on('adjust', ({ table, delta }) => {
    if (!room || me.id !== room.hostId) return;
    const c = room.cards.find((x) => x.table === table);
    if (!c || c.result == null) return;
    const d = delta > 0 ? 1 : -1;
    const p = room.players.get(c.ownerId);
    if (!p) return;
    if (d < 0 && p.score <= 0) return;
    c.adjust = (c.adjust || 0) + d; p.score += d;
    sysChat(room, `✏️ หัวหน้าห้องปรับคะแนนโต๊ะ ${c.table} ${d > 0 ? '+1' : '-1'}`);
    broadcast(room);
  });

  socket.on('answer', (text) => { if (room) submitAnswer(room, me.id, text); });

  socket.on('typing', (on) => {
    if (!room || room.phase !== 'serve') return;
    socket.to(room.code).emit('typing', { id: me.id, on: !!on });
  });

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
      const next = [...room.players.values()].find((p) => p.connected && !p.bot);
      if (next) { room.hostId = next.id; sysChat(room, `👑 ${next.name} เป็นหัวหน้าห้องแทน`); }
    }
    broadcast(room);
    const r = room;
    // ห้องว่างนาน 30 นาที → ลบทิ้ง
    setTimeout(() => {
      if (rooms.get(r.code) === r && ![...r.players.values()].some((p) => p.connected && !p.bot)) { clearTimers(r); rooms.delete(r.code); }
    }, 30 * 60 * 1000);
  });
});

function cleanName(n) { return String(n || '').trim().slice(0, 16) || 'พนักงานใหม่'; }

process.on('uncaughtException', (e) => console.error('uncaught', e));
server.listen(PORT, '0.0.0.0', () => console.log(`Why8 ออเดอร์ถล่มร้าน พร้อมที่ http://localhost:${PORT}`));
