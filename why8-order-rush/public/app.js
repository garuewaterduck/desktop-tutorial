/* Why8 · ออเดอร์ถล่มร้าน — ฝั่งหน้าเว็บ */
const socket = io();
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let S = null;            // state ล่าสุดจากเซิร์ฟเวอร์
let myId = null;
let clockSkew = 0;       // serverNow - localNow
let viewKey = '';
const typingNow = new Set();

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

// ---------- เข้าห้อง ----------
$('#in-name').value = store.get('why8.name') || '';
const urlCode = new URLSearchParams(location.search).get('room');
if (urlCode) $('#in-code').value = urlCode.toUpperCase();

function nameOrErr() {
  const n = $('#in-name').value.trim();
  if (!n) { $('#join-err').textContent = 'ใส่ชื่อก่อนน้า'; $('#in-name').focus(); return null; }
  store.set('why8.name', n);
  return n;
}
$('#btn-create').onclick = () => { const n = nameOrErr(); if (n) socket.emit('create', { name: n }); };
$('#btn-practice').onclick = () => { const n = nameOrErr(); if (n) socket.emit('create', { name: n, practice: true }); };
$('#btn-join').onclick = () => {
  const n = nameOrErr(); if (!n) return;
  const code = $('#in-code').value.trim().toUpperCase();
  if (!code) { $('#join-err').textContent = 'ใส่รหัสห้องด้วย'; return; }
  const saved = JSON.parse(store.get('why8.session') || 'null');
  socket.emit('join', { code, name: n, playerId: saved && saved.code === code ? saved.playerId : null });
};
$('#in-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btn-join').click(); });

socket.on('connect', () => {
  // ต่อใหม่อัตโนมัติถ้าเคยอยู่ในห้อง
  const saved = JSON.parse(store.get('why8.session') || 'null');
  if (saved && (myId || urlCode === saved.code)) socket.emit('join', { code: saved.code, playerId: saved.playerId });
});
socket.on('errorMsg', (m) => { $('#join-err').textContent = m; });
socket.on('joined', ({ playerId, code }) => {
  myId = playerId;
  store.set('why8.session', JSON.stringify({ code, playerId }));
  history.replaceState(null, '', '?room=' + code);
  $('#screen-join').classList.add('hidden');
  $('#screen-game').classList.remove('hidden');
});

$('#btn-copy').onclick = async () => {
  const link = location.origin + '/?room=' + S.code;
  try { await navigator.clipboard.writeText(link); $('#btn-copy').textContent = 'คัดลอกแล้ว!'; } catch { prompt('ลิงก์ห้อง', link); }
  setTimeout(() => ($('#btn-copy').textContent = 'ชวนเพื่อน'), 1500);
};

// ---------- แชท ----------
function addMsg(m) {
  const log = $('#chat-log');
  const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  const div = document.createElement('div');
  div.className = 'msg' + (m.sys ? ' sys' : '');
  div.innerHTML = m.sys ? esc(m.text) : `<b>${esc(m.name)}</b> ${esc(m.text)}`;
  log.appendChild(div);
  if (nearBottom || m.from === myId) log.scrollTop = log.scrollHeight;
}
socket.on('chatHistory', (list) => { $('#chat-log').innerHTML = ''; list.forEach(addMsg); $('#chat-log').scrollTop = 1e9; });
socket.on('chat', addMsg);
$('#chat-form').onsubmit = (e) => {
  e.preventDefault();
  const v = $('#chat-input').value.trim();
  if (v) socket.emit('chat', v);
  $('#chat-input').value = '';
};

socket.on('typing', ({ id, on }) => { on ? typingNow.add(id) : typingNow.delete(id); renderPlayers(); });

// ---------- state ----------
socket.on('state', (st) => {
  S = st;
  clockSkew = st.now - Date.now();
  if (st.phase !== 'serve') typingNow.clear();
  render();
});

const isHost = () => S && S.hostId === myId;
const pname = (id) => (S.players.find((p) => p.id === id) || { name: '?' }).name;
const catOf = (k) => S.categories[k] || { label: k, emoji: '🍽️', color: '#999' };

function render() {
  $('#room-code').textContent = S.code;
  const roundTxt = { lobby: 'รอเปิดร้าน', gameOver: 'ปิดร้านแล้ว' }[S.phase] || `รอบ ${S.round}/${S.settings.rounds}`;
  $('#round-info').textContent = roundTxt;
  renderPlayers();
  renderTables();

  const key = [S.phase, S.round, S.countdown, S.showIndex, S.showing ? 1 : 0, S.serveIndex, S.phase === 'reveal' ? S.current && S.current.adjust : '', isHost(), S.phase === 'lobby' ? JSON.stringify(S.settings) + S.players.map((p) => p.id + p.bot).join() + S.effectiveCardsPerPlayer : '', ['roundEnd', 'gameOver'].includes(S.phase) ? S.players.map((p) => p.score).join() : ''].join('|');
  if (key !== viewKey) { viewKey = key; renderView(); }
}

function renderPlayers() {
  if (!S) return;
  const turnId = S.phase === 'serve' && S.current ? S.current.ownerId : null;
  const list = [...S.players].sort((a, b) => (S.phase === 'lobby' ? 0 : b.score - a.score));
  $('#players').innerHTML = list.map((p) => `
    <li class="${p.id === myId ? 'me' : ''} ${p.connected ? '' : 'off'} ${p.id === turnId ? 'turn' : ''}">
      <span>${p.id === S.hostId ? '👑' : p.bot ? '🤖' : p.spectator ? '👀' : '🧑‍🍳'}</span>
      <span class="pname">${esc(p.name)}${p.id === myId ? ' (เรา)' : ''}</span>
      ${typingNow.has(p.id) ? '<span class="typing">กำลังพิมพ์…</span>' : ''}
      ${S.phase === 'lobby' ? '' : `<span class="pscore">${p.score}</span>`}
    </li>`).join('');
}

function renderTables() {
  const el = $('#tables');
  if (!['serve', 'reveal', 'roundEnd'].includes(S.phase) && !(S.phase === 'memorize' && S.showIndex >= 0)) { el.innerHTML = ''; return; }
  el.innerHTML = S.tables.map((t, i) => {
    const shown = S.phase !== 'memorize' || i <= S.showIndex;
    const now = (S.phase === 'serve' || S.phase === 'reveal') && i === S.serveIndex;
    const done = t.result != null;
    return `<div class="tbl ${now ? 'now' : ''} ${done ? 'done' : ''}" style="${shown ? '' : 'opacity:.35'}">
      <div class="tn">${catOf(t.cat).emoji} โต๊ะ ${t.table}</div>
      <div class="to">${shown ? esc(pname(t.ownerId)) : '...'}${t.ownerId === myId && shown ? ' ⭐' : ''}</div>
      ${done ? `<div class="ts">+${t.result.score + (t.adjust || 0)}</div>` : ''}
    </div>`;
  }).join('');
}

function ticketHTML(t, opts = {}) {
  const c = catOf(t.cat);
  const mine = t.ownerId === myId;
  const body = t.content
    ? `<p class="dish">${esc(t.content.dish)}</p><ul>${t.content.items.map((it) => `<li>${esc(it.value)}</li>`).join('')}</ul>`
    : '<p class="dish">???</p>';
  return `<div class="ticket ${mine && opts.markMine ? 'mine' : ''}">
    <div class="head"><span>โต๊ะ ${t.table}</span><span class="cat" style="background:${c.color}">${c.emoji} ${c.label}</span></div>
    ${body}
    <div class="for">ลูกค้าของ <b>${esc(pname(t.ownerId))}</b>${mine ? ' — ของเราเอง! ⭐' : ''}</div>
  </div>`;
}

function timebar() { return '<div class="timebar" id="timebar"><i></i></div>'; }

function renderView() {
  const v = $('#view');
  const host = isHost();

  if (S.phase === 'lobby') {
    const st = S.settings;
    const seg = (key, opts, cur) => `<div class="seg" data-key="${key}">${opts.map(([val, lbl]) => `<button data-val="${val}" class="${String(cur) === String(val) ? 'on' : ''}" ${host ? '' : 'disabled'}>${lbl}</button>`).join('')}</div>`;
    const catBtns = Object.entries(S.categories).map(([k, c]) => `<button data-cat="${k}" class="${st.cats.includes(k) ? 'on' : ''}" ${host ? '' : 'disabled'}>${c.emoji} ${c.label}</button>`).join('');
    const n = S.players.filter((p) => !p.spectator).length;
    v.innerHTML = `<div class="lobby">
      <div class="panel">
        <h3>วิธีเล่น</h3>
        <ol class="rules">
          <li>ใบออเดอร์จะโผล่ขึ้นมา<b>ทีละใบ</b> แล้วหายไป แต่ละใบบอกว่าเป็นลูกค้าของใคร</li>
          <li>จำออเดอร์ของตัวเองให้ได้ (แต่ทุกคนเห็นทุกใบนะ ยิ่งเยอะยิ่งงง)</li>
          <li>ตอนเสิร์ฟ ถึงตาใคร คนนั้นพิมพ์ออเดอร์ลงในช่องบนจอ</li>
          <li>ชื่อเมนูถูก +2 · ส่วนเสริมถูกชิ้นละ +1 · ใส่ของที่ไม่ได้สั่ง −1 · เป๊ะทั้งใบ +2</li>
        </ol>
      </div>
      <div class="panel">
        <h3>ตั้งค่าร้าน ${host ? '' : '<small class="muted">(หัวหน้าห้องเป็นคนตั้ง)</small>'}</h3>
        <div class="setting"><div class="lbl">โจทย์ต่อคน<small>อัตโนมัติ: น้อยกว่า 4 คน = คนละ 2 ใบ · ตอนนี้ = คนละ ${S.effectiveCardsPerPlayer} ใบ (${n} คน)</small></div>
          ${seg('cardsPerPlayer', [['auto', 'อัตโนมัติ'], [1, '1'], [2, '2'], [3, '3'], [4, '4']], st.cardsPerPlayer)}</div>
        <div class="setting"><div class="lbl">โชว์ใบละ<small>วินาที</small></div>${seg('showSec', [[3, '3'], [4, '4'], [5, '5'], [7, '7'], [10, '10']], st.showSec)}</div>
        <div class="setting"><div class="lbl">เวลาพิมพ์ตอบ<small>วินาทีต่อโต๊ะ</small></div>${seg('answerSec', [[30, '30'], [45, '45'], [60, '60'], [90, '90']], st.answerSec)}</div>
        <div class="setting"><div class="lbl">จำนวนรอบ<small>รอบหลังส่วนเสริมเยอะขึ้น</small></div>${seg('rounds', [[1, '1'], [2, '2'], [3, '3'], [5, '5']], st.rounds)}</div>
        <div class="setting"><div class="lbl">หมวดเมนู</div><div class="seg" id="cats">${catBtns}</div></div>
      </div>
      <div class="panel">
        <h3>🤖 บอทซ้อมมือ ${host ? '' : '<small class="muted">(หัวหน้าห้องเพิ่มได้)</small>'}</h3>
        <p class="muted" style="margin:0 0 8px">${S.practice ? 'ห้องซ้อม — เล่นคนเดียวกับบอทได้เลย หรือชวนเพื่อนมาเพิ่มก็ได้' : 'เพิ่มบอทมาเล่นด้วยได้ ถ้าคนไม่ครบหรืออยากซ้อม'}</p>
        ${S.players.filter((p) => p.bot).map((b) => `<div class="setting"><div class="lbl">🤖 ${esc(b.name)}</div>
          <div class="seg" data-bot="${b.id}">${Object.entries(S.botLevels).map(([k, l]) => `<button data-lv="${k}" class="${b.bot === k ? 'on' : ''}" ${host ? '' : 'disabled'}>${l}</button>`).join('')}${host ? '<button data-lv="remove">✕</button>' : ''}</div></div>`).join('')}
        ${host ? `<div class="seg" style="justify-content:flex-start;max-width:none;margin-top:8px">${Object.entries(S.botLevels).map(([k, l]) => `<button data-addbot="${k}">+ บอท${l}</button>`).join('')}</div>` : ''}
      </div>
      ${host ? '<button id="btn-start" class="btn primary">เปิดร้าน! เริ่มเกม</button>' : '<p class="muted" style="text-align:center">รอหัวหน้าห้องกดเริ่ม…</p>'}
    </div>`;
    if (host) {
      v.querySelectorAll('.seg[data-key] button').forEach((b) => b.onclick = () => {
        const key = b.parentElement.dataset.key;
        socket.emit('settings', { [key]: b.dataset.val === 'auto' ? 'auto' : Number(b.dataset.val) });
      });
      v.querySelectorAll('#cats button').forEach((b) => b.onclick = () => {
        const set = new Set(S.settings.cats);
        set.has(b.dataset.cat) ? set.delete(b.dataset.cat) : set.add(b.dataset.cat);
        if (set.size) socket.emit('settings', { cats: [...set] });
      });
      $('#btn-start').onclick = () => socket.emit('start');
      v.querySelectorAll('[data-addbot]').forEach((b) => b.onclick = () => socket.emit('addBot', { level: b.dataset.addbot }));
      v.querySelectorAll('.seg[data-bot] button').forEach((b) => b.onclick = () => socket.emit('setBot', { id: b.parentElement.dataset.bot, level: b.dataset.lv }));
    }
    return;
  }

  if (S.phase === 'memorize') {
    if (S.countdown != null) {
      v.innerHTML = `<p class="big">ลูกค้ากำลังมา… จำให้ดี!</p><div class="countdown">${S.countdown || '🔔'}</div>`;
    } else if (S.showing) {
      v.innerHTML = `<p class="muted">ออเดอร์ใบที่ ${S.showIndex + 1} / ${S.totalCards}</p>${ticketHTML(S.showing, { markMine: true })}${timebar()}`;
    } else {
      const done = S.showIndex >= S.totalCards;
      v.innerHTML = `<p class="muted">${done ? 'ครบทุกโต๊ะแล้ว!' : `ใบต่อไป… (${Math.min(S.showIndex + 2, S.totalCards)} / ${S.totalCards})`}</p><div class="ticket blank">${done ? '🍽️' : '🧾'}</div>`;
    }
    return;
  }

  if (S.phase === 'serve' && S.current) {
    const t = S.current;
    const mine = t.ownerId === myId;
    const c = catOf(t.cat);
    if (mine) {
      v.innerHTML = `<p class="big">ถึงตาเรา! เสิร์ฟโต๊ะ ${t.table} ${c.emoji}</p>
        <p class="muted">ลูกค้า${esc(c.label)} สั่งอะไรไปนะ?</p>
        ${timebar()}
        <div class="answer-box">
          <textarea id="ans" placeholder="เช่น ${esc(exampleFor(t.cat))}" maxlength="200"></textarea>
          <div class="hint">พิมพ์ชื่อเมนู + ส่วนเสริมทั้งหมดที่จำได้ เว้นวรรคหรือคั่นด้วยจุลภาคก็ได้ · กด Enter เพื่อส่ง (Shift+Enter ขึ้นบรรทัดใหม่)</div>
          <div class="actions"><button id="btn-send" class="btn primary">เสิร์ฟ! 🛎️</button></div>
        </div>`;
      const ta = $('#ans');
      ta.focus();
      let typingTimer = null;
      ta.addEventListener('input', () => {
        socket.emit('typing', true);
        clearTimeout(typingTimer);
        typingTimer = setTimeout(() => socket.emit('typing', false), 1500);
      });
      const send = () => { $('#btn-send').disabled = true; socket.emit('typing', false); socket.emit('answer', ta.value); };
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
      $('#btn-send').onclick = send;
    } else {
      v.innerHTML = `<p class="big">โต๊ะ ${t.table} ${c.emoji} — ตาของ ${esc(pname(t.ownerId))}</p>
        <p class="muted">รอเขาพิมพ์ออเดอร์… แอบนึกตามในใจว่าโต๊ะนี้สั่งอะไร</p>
        ${timebar()}
        <div class="ticket blank">🤔</div>`;
    }
    return;
  }

  if (S.phase === 'reveal' && S.current) {
    const t = S.current;
    const r = t.result;
    const total = r.score + (t.adjust || 0);
    v.innerHTML = `<p class="big">เฉลยโต๊ะ ${t.table}</p>
      <div class="reveal">
        ${ticketHTML(t)}
        <div class="your">
          <div class="muted">${esc(pname(t.ownerId))} เสิร์ฟว่า</div>
          <div class="said">${t.answer ? esc(t.answer) : '<span class="muted">(ไม่ได้ตอบ)</span>'}</div>
          <div class="parts">
            ${r.parts.map((p) => `<span class="part ${p.ok ? 'ok' : 'no'}">${p.ok ? '✓' : '✗'} ${esc(p.label)}</span>`).join('')}
            ${r.extras.map((x) => `<span class="part extra">ใส่เกิน: ${esc(x)}</span>`).join('')}
          </div>
          <div class="score-pop ${total ? '' : 'zero'}">+${total}${r.perfect ? ' 🌟' : ''}</div>
          ${t.adjust ? `<div class="muted">(หัวหน้าห้องปรับ ${t.adjust > 0 ? '+' : ''}${t.adjust})</div>` : ''}
        </div>
      </div>
      ${timebar()}
      ${host ? `<div class="host-tools">
        <button class="btn small" data-adj="-1">−1</button>
        <button class="btn small" data-adj="1">+1 (ตอบถูกแต่ระบบไม่เข้าใจ)</button>
        <button id="btn-next" class="btn primary small">โต๊ะต่อไป ▶</button></div>` : ''}`;
    if (host) {
      v.querySelectorAll('[data-adj]').forEach((b) => b.onclick = () => socket.emit('adjust', { table: t.table, delta: Number(b.dataset.adj) }));
      $('#btn-next').onclick = () => socket.emit('skipReveal');
    }
    return;
  }

  if (S.phase === 'roundEnd' || S.phase === 'gameOver') {
    const over = S.phase === 'gameOver';
    const board = S.players.filter((p) => !p.spectator).sort((a, b) => b.score - a.score);
    const medal = ['🥇', '🥈', '🥉'];
    v.innerHTML = `<p class="big">${over ? '🏆 ปิดร้าน! สรุปผลพนักงาน' : `จบรอบที่ ${S.round} แล้ว`}</p>
      <div class="board">${board.map((p, i) => `<div class="row"><span class="rank">${medal[i] || i + 1}</span><span class="nm">${esc(p.name)}${p.id === myId ? ' (เรา)' : ''}</span><span class="sc">${p.score}</span></div>`).join('')}</div>
      ${host
        ? (over ? '<div class="host-tools"><button id="btn-again" class="btn primary">เล่นอีกตา</button><button id="btn-lobby" class="btn">กลับไปตั้งค่า</button></div>'
                : '<button id="btn-round" class="btn primary">รอบต่อไป ▶</button>')
        : '<p class="muted">รอหัวหน้าห้อง…</p>'}`;
    if (host) {
      if (over) { $('#btn-again').onclick = () => socket.emit('start'); $('#btn-lobby').onclick = () => socket.emit('backToLobby'); }
      else $('#btn-round').onclick = () => socket.emit('nextRound');
    }
  }
}

function exampleFor(cat) {
  return { tamsang: 'กะเพราหมูกรอบ ไข่ดาว เผ็ดน้อย', thai: 'ส้มตำปู พริก 3 เม็ด ข้าวเหนียว', cafe: 'ลาเต้เย็น หวานน้อย นมโอ๊ต' }[cat] || 'ชื่อเมนู + ส่วนเสริม';
}

// แถบเวลา อัปเดตเองทุก 200ms
setInterval(() => {
  const bar = $('#timebar');
  if (!bar || !S || !S.deadline) { if (bar) bar.style.visibility = 'hidden'; return; }
  bar.style.visibility = 'visible';
  const total = S.phase === 'memorize' ? S.settings.showSec * 1000 : S.phase === 'reveal' ? 7000 : S.settings.answerSec * 1000;
  const left = S.deadline - (Date.now() + clockSkew);
  const pct = Math.max(0, Math.min(1, left / total));
  bar.querySelector('i').style.width = (pct * 100) + '%';
  bar.classList.toggle('low', pct < 0.25);
}, 200);
