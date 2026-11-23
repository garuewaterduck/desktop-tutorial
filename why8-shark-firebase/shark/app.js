/* Why8 · Shark — หน้าเว็บ + เน็ตเวิร์ก (Firebase Realtime Database)
   โครงข้อมูล: shark/rooms/{CODE}/
     meta     { hostId, createdAt }          หัวหน้าห้อง (คนรันกติกา)
     members  { [id]: { name, joinedAt, online } }
     game     state ทั้งเกม (หัวหน้าห้องเขียนคนเดียว)
     actions  คำสั่งจากผู้เล่น → หัวหน้าห้องอ่านแล้วลบ
     chat     แชท */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SG = window.SharkGame;
const ROOT = 'shark/rooms';

let DB = null;          // firebase.database() หรือ SharkLocalDB
let isLocal = true;
let clockSkew = 0;      // server time offset
const now = () => Date.now() + clockSkew;

let S = null;           // view ที่ใช้วาดหน้าจอ
let G = null;           // state เกมล่าสุด
let myId = null, code = null, base = null;
let members = {}, hostId = null;
let hostMode = false, HG = null, actionsRef = null, hostOfflineSince = 0, prevOnline = new Set();
let lastFxT = 0, lastTurnId = null, viewKey = '';

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  sget(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
  sset(k, v) { try { sessionStorage.setItem(k, v); } catch {} },
};
const uid = () => Math.random().toString(36).slice(2, 10);

// ---------- เชื่อม Firebase (ถ้ามี config) ----------
function loadScript(src) { return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); }); }
async function initDB() {
  const cfg = window.SHARK_FIREBASE_CONFIG;
  if (cfg && cfg.databaseURL) {
    if (!window.firebase || !firebase.database) {
      const v = window.SHARK_FIREBASE_VERSION || '10.12.2';
      if (!window.firebase) await loadScript(`https://www.gstatic.com/firebasejs/${v}/firebase-app-compat.js`);
      await loadScript(`https://www.gstatic.com/firebasejs/${v}/firebase-database-compat.js`);
    }
    if (!firebase.apps.length) firebase.initializeApp(cfg);
    DB = firebase.database();
    isLocal = false;
    DB.ref('.info/serverTimeOffset').on('value', (s) => { clockSkew = s.val() || 0; });
  } else {
    DB = window.SharkLocalDB;
    $('#local-note').classList.remove('hidden');
  }
}

// ---------- เสียง ----------
let muted = store.get('shark.muted') === '1';
let actx = null;
function tone(freq, dur, type = 'sine', vol = 0.15, when = 0) {
  if (muted) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t = actx.currentTime + when;
    const o = actx.createOscillator(); const g = actx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur);
  } catch {}
}
const sfx = {
  play: () => tone(520, 0.08, 'triangle'),
  turn: () => { tone(660, 0.12); tone(880, 0.15, 'sine', 0.15, 0.1); },
  chomp: () => { tone(90, 0.35, 'sawtooth', 0.3); tone(60, 0.4, 'square', 0.2, 0.05); tone(140, 0.12, 'square', 0.2, 0.3); },
  full: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.14, 'triangle', 0.15, i * 0.09)),
};
const soundBtn = () => ($('#btn-sound').textContent = muted ? '🔇' : '🔊');
soundBtn();
$('#btn-sound').onclick = () => { muted = !muted; store.set('shark.muted', muted ? '1' : '0'); soundBtn(); };

// ---------- เข้าห้อง ----------
$('#in-name').value = store.get('why8.name') || '';
const urlCode = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
if (urlCode) $('#in-code').value = urlCode;
const err = (m) => { $('#join-err').textContent = m; };

function nameOrErr() {
  const n = $('#in-name').value.trim().slice(0, 16);
  if (!n) { err('ใส่ชื่อก่อนน้า'); $('#in-name').focus(); return null; }
  store.set('why8.name', n);
  return n;
}
function myIdFor(c) {
  // id ต่อแท็บ (เปิด 2 แท็บ = 2 คน) แต่รีเฟรชแล้วยังเป็นคนเดิม
  const saved = JSON.parse(store.sget('shark.session') || 'null');
  return saved && saved.code === c ? saved.playerId : uid();
}

$('#btn-create').onclick = async () => {
  const n = nameOrErr(); if (!n || !DB) return;
  let c, tries = 0;
  do { c = Math.random().toString(36).slice(2, 6).toUpperCase(); tries++; } while ((await DB.ref(`${ROOT}/${c}/meta`).once('value')).exists() && tries < 10);
  const id = uid();
  await DB.ref(`${ROOT}/${c}`).set({ meta: { hostId: id, createdAt: now() }, game: SG.clean(SG.newGame()) });
  await DB.ref(`${ROOT}/${c}/chat`).push({ sys: true, text: `🏝️ ${n} เปิดห้อง ${c}`, t: now() });
  enterRoom(c, id, n);
};
$('#btn-join').onclick = async () => {
  const n = nameOrErr(); if (!n || !DB) return;
  const c = $('#in-code').value.trim().toUpperCase();
  if (!c) return err('ใส่รหัสห้องด้วย');
  if (!(await DB.ref(`${ROOT}/${c}/meta`).once('value')).exists()) return err('ไม่เจอห้องนี้');
  const id = myIdFor(c);
  const m = (await DB.ref(`${ROOT}/${c}/members/${id}`).once('value')).val();
  if (!m) {
    const all = (await DB.ref(`${ROOT}/${c}/members`).once('value')).val() || {};
    if (Object.values(all).filter((x) => x.online).length >= 10) return err('ห้องเต็มแล้ว (10 คน)');
  }
  enterRoom(c, id, n);
};
$('#in-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btn-join').click(); });

async function enterRoom(c, id, name) {
  code = c; myId = id; base = DB.ref(`${ROOT}/${c}`);
  store.sset('shark.session', JSON.stringify({ code: c, playerId: id }));
  history.replaceState(null, '', location.pathname + '?room=' + c);
  $('#screen-join').classList.add('hidden');
  $('#screen-game').classList.remove('hidden');

  const meRef = base.child(`members/${id}`);
  const old = (await meRef.once('value')).val();
  const joinedAt = old && old.joinedAt ? old.joinedAt : now();
  const goOnline = () => { meRef.onDisconnect().update({ online: false }); meRef.update({ name, joinedAt, online: true }); };
  if (isLocal) goOnline(); else DB.ref('.info/connected').on('value', (s) => { if (s.val()) goOnline(); });
  if (!old) chatSys(`👋 ${name} กระโดดลงน้ำ`); else chatSys(`🔌 ${name} กลับมาแล้ว`);

  base.child('meta/hostId').on('value', (s) => { hostId = s.val(); checkHost(); render(); });
  base.child('members').on('value', (s) => { members = s.val() || {}; checkHost(); if (hostMode) syncMembers(); render(); });
  base.child('game').on('value', (s) => { if (!hostMode) { G = SG.norm(s.val()); render(); } });
  base.child('chat').limitToLast(80).on('child_added', (s) => addMsg(s.val()));
  setInterval(checkHost, 1000);
}

const chatSys = (text) => base.child('chat').push({ sys: true, text, t: now() });
const online = (id) => !!(members[id] && members[id].online);

// ---------- หัวหน้าห้อง: รันกติกา ----------
const hostCtx = { now, online, sys: chatSys };
function checkHost() {
  if (!base || !myId) return;
  if (hostId === myId) { if (!hostMode) becomeHost(); return; }
  if (hostMode) stopHost();
  if (hostId && online(hostId)) { hostOfflineSince = 0; return; }
  hostOfflineSince = hostOfflineSince || now();
  if (now() - hostOfflineSince < 3000) return;
  const cand = Object.entries(members).filter(([, m]) => m.online).sort((a, b) => a[1].joinedAt - b[1].joinedAt)[0];
  if (cand && cand[0] === myId) {
    const stale = hostId;
    base.child('meta/hostId').transaction((cur) => (cur === stale || cur == null ? myId : undefined));
  }
}
function becomeHost() {
  hostMode = true;
  HG = SG.norm(JSON.parse(JSON.stringify(G || SG.newGame())));
  if (G && (G.phase !== 'lobby' || Object.keys(G.players).length)) chatSys(`👑 ${members[myId] ? members[myId].name : 'เรา'} เป็นหัวหน้าห้อง`);
  prevOnline = new Set(Object.keys(members).filter(online));
  syncMembers(true);
  actionsRef = base.child('actions');
  actionsRef.on('child_added', (s) => {
    const a = s.val();
    base.child(`actions/${s.key}`).remove();
    if (hostMode && a && SG.apply(HG, a, hostCtx, myId)) hostWrite();
  });
}
function stopHost() { hostMode = false; if (actionsRef) actionsRef.off(); actionsRef = null; }
function hostWrite() {
  G = HG;
  base.child('game').set(SG.clean(HG));
  render();
}
function syncMembers(force) {
  let changed = !!force;
  for (const [id, m] of Object.entries(members)) {
    if (m.online && SG.addPlayer(HG, id, m.name || 'นักว่ายน้ำ', m.joinedAt || now())) changed = true;
    else if (m.online && HG.players[id] && HG.players[id].name !== m.name) { HG.players[id].name = m.name; changed = true; }
  }
  for (const id of prevOnline) if (!online(id)) {
    if (members[id]) chatSys(`💤 ${members[id].name} หลุดออกไป`);
    if (SG.memberOffline(HG, id, hostCtx)) changed = true;
  }
  prevOnline = new Set(Object.keys(members).filter(online));
  if (changed) hostWrite();
}
setInterval(() => { if (hostMode && SG.tick(HG, hostCtx)) hostWrite(); }, 200);

// ส่งคำสั่งไปหาหัวหน้าห้อง
function act(type, payload) {
  const a = { from: myId, t: now(), type: type === 'backToLobby' ? 'lobby' : type };
  if (type === 'settings') a.s = payload;
  if (type === 'play') a.cardId = payload;
  base.child('actions').push(SG.clean(a));
}

$('#btn-copy').onclick = async () => {
  const link = location.origin + location.pathname + '?room=' + code;
  try { await navigator.clipboard.writeText(link); $('#btn-copy').textContent = 'คัดลอกแล้ว!'; } catch { prompt('ลิงก์ห้อง', link); }
  setTimeout(() => ($('#btn-copy').textContent = 'ชวนเพื่อน'), 1500);
};

// ---------- แชท ----------
function addMsg(m) {
  if (!m) return;
  const log = $('#chat-log');
  const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  const div = document.createElement('div');
  div.className = 'msg' + (m.sys ? ' sys' : '');
  div.innerHTML = m.sys ? esc(m.text) : `<b>${esc(m.name)}</b> ${esc(m.text)}`;
  log.appendChild(div);
  while (log.children.length > 150) log.firstChild.remove();
  if (nearBottom || m.from === myId) log.scrollTop = log.scrollHeight;
}
$('#chat-form').onsubmit = (e) => {
  e.preventDefault();
  const v = $('#chat-input').value.trim().slice(0, 300);
  if (v && base) base.child('chat').push({ from: myId, name: members[myId] ? members[myId].name : '?', text: v, t: now() });
  $('#chat-input').value = '';
};

// ---------- แปลง G → S สำหรับวาด (ซ่อนเลขที่คว่ำไว้) ----------
function buildView() {
  const g = G || SG.newGame();
  const n = g.mouth.length;
  const t = now();
  const players = Object.entries(g.players).map(([id, p]) => ({
    id, name: p.name, connected: online(id), spectator: p.spectator, alive: p.alive, lost: p.lost || 0,
    safe: p.safe || 0, bites: p.bites || 0, heals: p.heals || 0, place: p.place, handCount: p.hand.length, joinedAt: p.joinedAt,
  })).sort((a, b) => a.joinedAt - b.joinedAt);
  const me = g.players[myId];
  return {
    code, hostId, phase: g.phase, settings: g.settings, parts: SG.PARTS[g.settings.lives], players, order: g.order,
    turnId: g.phase === 'playing' && !g.busy ? g.order[g.turnIdx] : null, busy: !!g.busy, deadline: g.deadline,
    mouth: g.mouth.map((m, i) => ({ by: m.by, num: g.settings.peek === 0 || g.revealAll || (i === n - 1 && t < g.revealUntil) ? m.num : null })),
    trapSlot: g.revealAll && g.event && g.event.type === 'trap' ? g.trapSlot : null,
    event: g.event, deckCount: g.deck.length, hand: me ? me.hand : [],
  };
}

const isHost = () => S && S.hostId === myId;
const P = (id) => S.players.find((p) => p.id === id) || { name: '?', lost: 0 };
const pname = (id) => P(id).name;

function render() {
  if (!base) return;
  S = buildView();
  $('#room-code').textContent = S.code;
  const turnName = S.turnId ? (S.turnId === myId ? 'ถึงตาเรา!' : `ตาของ ${pname(S.turnId)}`) : '';
  $('#status').textContent = { lobby: 'รอเริ่มเกม', gameOver: 'จบเกม' }[S.phase] || (S.busy ? '🦈 …' : turnName);
  renderPlayers();
  if (S.turnId === myId && lastTurnId !== myId) { sfx.turn(); if (navigator.vibrate) navigator.vibrate(60); }
  lastTurnId = S.turnId;
  const key = JSON.stringify([S.phase, S.turnId, S.busy, S.mouth, S.event && S.event.t, S.event && S.event.type, S.hand.map((c) => c.id), S.players.map((p) => [p.id, p.lost, p.alive, p.spectator, p.connected]), S.phase === 'lobby' ? S.settings : 0, isHost()]);
  if (key !== viewKey) { viewKey = key; renderView(); }
}
setInterval(render, 300); // ให้เลขที่โชว์อยู่คว่ำเองเมื่อหมดเวลา

// ตัวคน: ส่วนที่โดนงับไปแล้วเป็นเส้นประแดง
function figure(p, size = 34) {
  const gone = new Set(S.parts.slice(0, p.lost || 0).flat());
  const cls = (k) => `bp ${k === 'head' ? 'head' : ''} ${gone.has(k) ? 'gone' : ''}`;
  const dead = p.alive === false && S.phase !== 'lobby' && p.place;
  return `<svg class="fig ${dead ? 'dead' : ''}" width="${size}" height="${size * 1.4}" viewBox="0 0 40 56" aria-label="อวัยวะที่เหลือ">
    <circle class="${cls('head')}" cx="20" cy="9" r="7"/>
    <line class="bp" x1="20" y1="16" x2="20" y2="34"/>
    <line class="${cls('armL')}" x1="20" y1="21" x2="8" y2="30"/>
    <line class="${cls('armR')}" x1="20" y1="21" x2="32" y2="30"/>
    <line class="${cls('legL')}" x1="20" y1="34" x2="11" y2="51"/>
    <line class="${cls('legR')}" x1="20" y1="34" x2="29" y2="51"/>
  </svg>`;
}
const livesLeft = (p) => S.parts.length - (p.lost || 0);


function renderPlayers() {
  if (!S) return;
  const list = S.phase === 'lobby' ? S.players : [...S.players].sort((a, b) => {
    const ia = S.order.indexOf(a.id), ib = S.order.indexOf(b.id);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  $('#players').innerHTML = list.map((p) => {
    const inGame = S.phase !== 'lobby' && !p.spectator;
    return `<li class="${p.id === myId ? 'me' : ''} ${p.connected ? '' : 'off'} ${p.id === S.turnId ? 'turn' : ''} ${inGame && !p.alive ? 'dead' : ''}">
      ${inGame ? figure(p, 22) : `<span>${p.id === S.hostId ? '👑' : p.spectator ? '🚤' : '🏊'}</span>`}
      <span class="pname">${p.id === S.hostId && inGame ? '👑 ' : ''}${esc(p.name)}${p.id === myId ? ' (เรา)' : ''}</span>
      ${inGame ? `<span class="pstat">${p.alive ? `❤️ ${livesLeft(p)}` : p.place ? `💀 ที่ ${p.place}` : ''}<br>🃏 ${p.handCount}</span>` : p.spectator ? '<span class="pstat">ดูอยู่</span>' : ''}
    </li>`;
  }).join('');
}

function sharkHTML() {
  const st = S.settings;
  const ev = S.event || {};
  const chomp = ev.type === 'dup' || ev.type === 'trap';
  const fresh = ev.t && ev.t !== lastFxT;
  const cols = Math.ceil(st.mouthSize / 2);
  const teeth = '<i></i>'.repeat(cols * 2 + 1);
  const slots = [];
  for (let i = 0; i < st.mouthSize; i++) {
    const m = S.mouth[i];
    const cls = ['slot'];
    if (m) cls.push('filled');
    if (m && m.num == null) cls.push('back');
    if (fresh && i === ev.slot && ['play', 'dup', 'trap', 'full'].includes(ev.type)) cls.push('new');
    if (chomp && (i === ev.slot || i === ev.dupSlot)) cls.push('hit');
    if (S.trapSlot === i) cls.push('trap');
    slots.push(`<div class="${cls.join(' ')}">${m ? (m.num == null ? '🦈' : m.num) : i + 1}${m ? `<span class="by">${esc(pname(m.by))}</span>` : ''}</div>`);
  }
  return `<div class="shark-wrap"><div class="shark ${chomp ? 'chomp' : ''} ${ev.type === 'full' ? 'happy' : ''}" id="shark">
    <div class="fin"></div><div class="eye l"></div><div class="eye r"></div>
    <div class="gill l1"></div><div class="gill l2"></div><div class="gill r1"></div><div class="gill r2"></div>
    <div class="mouth" id="mouth"><div class="teeth top">${teeth}</div>
      <div class="slots" style="--cols:${cols}">${slots.join('')}</div>
    <div class="teeth bot">${teeth}</div></div>
  </div></div>`;
}

function bannerHTML() {
  const ev = S.event;
  if (!ev) return `<div class="banner">${S.turnId === myId ? 'ถึงตาเรา เลือกไพ่ 1 ใบใส่ปากฉลาม' : 'ฉลามอ้าปากรอแล้ว…'}</div>`;
  const who = ev.by === myId ? 'เรา' : esc(pname(ev.by));
  switch (ev.type) {
    case 'play': return `<div class="banner">${who} ลงเลข <b>${ev.num}</b> รอดไป 😮‍💨</div>`;
    case 'dup': return `<div class="banner bad">🦈 งับ!! ${who} ลงเลข ${ev.num} ซ้ำ!</div>`;
    case 'trap': return `<div class="banner bad">🦈 งับ!! ${who} โดนฟันกับดัก!</div>`;
    case 'bitten': return `<div class="banner bad">${ev.dead ? `💀 ${who} โดนงับหัว ตกรอบ` : `🩸 ${who} เสีย${esc(ev.lostTxt)}`}</div>`;
    case 'full': return `<div class="banner good">😋 ฉลามอิ่ม! ${who} รอด${ev.healed ? ` ได้${esc(ev.healed)}คืน` : ''}</div>`;
    case 'reset': return '<div class="banner">ฉลามอ้าปากใหม่… ปากว่างแล้ว</div>';
    default: return '<div class="banner"></div>';
  }
}

function renderView() {
  const v = $('#view');
  const host = isHost();
  const st = S.settings;

  if (S.phase === 'lobby') {
    const seg = (key, opts, cur) => `<div class="seg" data-key="${key}">${opts.map(([val, lbl]) => `<button data-val="${val}" class="${String(cur) === String(val) ? 'on' : ''}" ${host ? '' : 'disabled'}>${lbl}</button>`).join('')}</div>`;
    v.innerHTML = `<div class="lobby">
      <div class="panel">
        <h3>🦈 วิธีเล่น</h3>
        <ol class="rules">
          <li>ผลัดกันลงไพ่ 1 ใบใส่ปากฉลาม (ไพ่ในมือมีแค่เราเห็น จั่วเติมให้อัตโนมัติ)</li>
          <li><b>ห้ามลงเลขที่มีอยู่แล้วในปาก</b> — ซ้ำเมื่อไหร่ ฉลามงับ เสียอวัยวะ 1 ส่วน แล้วปากถูกล้างใหม่</li>
          <li>เลขที่ลงจะโชว์แป๊บเดียวแล้วคว่ำ ต้องจำเองว่าในปากมีเลขอะไรบ้าง</li>
          <li>บางรอบมี <b>ฟันกับดัก</b> 1 ซี่ซ่อนอยู่ ลงตรงช่องนั้นก็โดนงับทั้งที่ไม่ซ้ำ (แบบของเล่นฉลามงับ)</li>
          <li>ใครลงใบสุดท้ายจนปากเต็มโดยไม่ซ้ำ = ฉลามอิ่ม ได้อวัยวะคืน 1 ส่วน</li>
          <li>เสียครบจนถึงหัว = ตกรอบ · คนสุดท้ายที่รอด ชนะ</li>
        </ol>
      </div>
      <div class="panel">
        <h3>ตั้งค่า ${host ? '' : '<small class="muted">(หัวหน้าห้องเป็นคนตั้ง)</small>'}</h3>
        <div class="setting"><div class="lbl">ชีวิต<small>3 = ขา › แขน › หัว · 5 = ทีละข้าง</small></div>${seg('lives', [[3, '3'], [5, '5']], st.lives)}</div>
        <div class="setting"><div class="lbl">ช่องในปาก<small>ลงครบ = ฉลามอิ่ม</small></div>${seg('mouthSize', [[6, '6'], [8, '8'], [10, '10']], st.mouthSize)}</div>
        <div class="setting"><div class="lbl">เลขไพ่<small>เลขน้อย = ซ้ำง่าย</small></div>${seg('maxNum', [[9, '1–9'], [12, '1–12'], [15, '1–15']], st.maxNum)}</div>
        <div class="setting"><div class="lbl">ไพ่ในมือ</div>${seg('handSize', [[3, '3'], [4, '4'], [5, '5']], st.handSize)}</div>
        <div class="setting"><div class="lbl">โชว์เลขที่ลง<small>วินาที ก่อนคว่ำ</small></div>${seg('peek', [[0, 'เปิดตลอด'], [4, '4'], [2, '2'], [1, '1']], st.peek)}</div>
        <div class="setting"><div class="lbl">เวลาต่อตา<small>หมดเวลา = สุ่มลงให้</small></div>${seg('turnSec', [[10, '10'], [15, '15'], [20, '20'], [30, '30']], st.turnSec)}</div>
        <div class="setting"><div class="lbl">ฟันกับดัก</div>${seg('trap', [[1, 'มี'], [0, 'ไม่มี']], st.trap ? 1 : 0)}</div>
      </div>
      ${host ? '<button id="btn-start" class="btn primary">ปล่อยฉลาม! เริ่มเกม</button>' : '<p class="muted" style="text-align:center">รอหัวหน้าห้องกดเริ่ม…</p>'}
    </div>`;
    if (host) {
      v.querySelectorAll('.seg[data-key] button').forEach((b) => b.onclick = () => {
        const key = b.parentElement.dataset.key;
        act('settings', { [key]: key === 'trap' ? b.dataset.val === '1' : Number(b.dataset.val) });
      });
      $('#btn-start').onclick = () => act('start');
    }
    return;
  }

  if (S.phase === 'playing') {
    const me = S.players.find((p) => p.id === myId);
    const inGame = me && S.order.includes(myId);
    const myTurn = S.turnId === myId;
    const seen = new Set(S.mouth.filter((m) => m.num != null).map((m) => m.num));
    const handHTML = inGame && me.alive
      ? `<div class="hand-area">
          <div class="me-row">${figure(me, 30)}<span class="muted">${myTurn ? '<b style="color:var(--accent)">ถึงตาเรา!</b> กดไพ่ที่จะลง' : 'ไพ่ในมือเรา'} · ❤️ ${livesLeft(me)}</span></div>
          <div class="hand">${S.hand.map((c) => `<button class="card ${myTurn ? 'go' : ''} ${seen.has(c.num) ? 'risky' : ''}" data-id="${c.id}" ${myTurn && !S.busy ? '' : 'disabled'}>${c.num}</button>`).join('')}</div>
        </div>`
      : `<p class="muted">${inGame ? '💀 โดนงับหัวไปแล้ว นั่งดูเพื่อนลุ้นต่อ' : '🚤 ดูอยู่บนเรือ รอเกมหน้า'}</p>`;
    v.innerHTML = `${bannerHTML()}${sharkHTML()}
      <div class="meta"><span>ในปาก ${S.mouth.length}/${st.mouthSize}</span><span>กองจั่ว ${S.deckCount}</span><span>เลข 1–${st.maxNum}</span>${st.trap ? '<span>อาจมีฟันกับดัก</span>' : ''}</div>
      <div class="timebar" id="timebar"><i></i></div>
      ${handHTML}`;
    v.querySelectorAll('.card.go').forEach((b) => b.onclick = () => {
      v.querySelectorAll('.card').forEach((x) => (x.disabled = true));
      act('play', Number(b.dataset.id));
    });
    const mouth = $('#mouth');
    if (mouth) mouth.style.setProperty('--mh', mouth.offsetHeight + 'px');
    playFx();
    return;
  }

  if (S.phase === 'gameOver') {
    const board = S.order.map(P).filter((p) => p.id).sort((a, b) => (a.place || 99) - (b.place || 99) || b.safe - a.safe);
    const medal = ['🏆', '🥈', '🥉'];
    v.innerHTML = `<p class="big">${board[0] && board[0].place === 1 ? `🏆 ${esc(board[0].name)} รอดคนสุดท้าย!` : '🦈 ฉลามกินเรียบ'}</p>
      <div class="board">${board.map((p, i) => `<div class="row"><span class="rank">${medal[(p.place || 99) - 1] || p.place || i + 1}</span>${figure(p, 22)}<span class="nm">${esc(p.name)}${p.id === myId ? ' (เรา)' : ''}</span><span class="sc">ลงรอด ${p.safe} ใบ · โดนงับ ${p.bites}${p.heals ? ` · ได้คืน ${p.heals}` : ''}</span></div>`).join('')}</div>
      ${host ? '<div class="host-tools"><button id="btn-again" class="btn primary">เล่นอีกตา</button><button id="btn-lobby" class="btn">กลับไปตั้งค่า</button></div>' : '<p class="muted">รอหัวหน้าห้อง…</p>'}`;
    if (host) { $('#btn-again').onclick = () => act('start'); $('#btn-lobby').onclick = () => act('backToLobby'); }
  }
}

function playFx() {
  const ev = S.event;
  if (!ev || !ev.t || ev.t === lastFxT) return;
  lastFxT = ev.t;
  if (ev.type === 'play') sfx.play();
  if (ev.type === 'dup' || ev.type === 'trap') {
    sfx.play();
    setTimeout(() => {
      sfx.chomp();
      const f = document.createElement('div'); f.className = 'flash'; document.body.appendChild(f);
      setTimeout(() => f.remove(), 800);
      if (ev.by === myId && navigator.vibrate) navigator.vibrate([120, 60, 220]);
    }, 300);
  }
  if (ev.type === 'full') sfx.full();
}

// แถบเวลา
setInterval(() => {
  const bar = $('#timebar');
  if (!bar) return;
  if (!S || !S.deadline || S.busy) { bar.style.visibility = 'hidden'; return; }
  bar.style.visibility = 'visible';
  const left = S.deadline - (Date.now() + clockSkew);
  const pct = Math.max(0, Math.min(1, left / (S.settings.turnSec * 1000)));
  bar.querySelector('i').style.width = (pct * 100) + '%';
  bar.classList.toggle('low', pct < 0.3);
}, 200);

initDB().then(() => { if (urlCode && JSON.parse(store.sget('shark.session') || 'null')?.code === urlCode && store.get('why8.name')) $('#btn-join').click(); }).catch((e) => err('เชื่อมต่อฐานข้อมูลไม่ได้: ' + e.message));
