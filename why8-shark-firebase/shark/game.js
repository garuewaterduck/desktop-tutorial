/* Why8 · Shark — กติกาเกม (รันในเบราว์เซอร์ของหัวหน้าห้อง)
   state ทั้งเกม (G) เป็น JSON ล้วน เก็บใน Firebase ที่ shark/rooms/{code}/game
   ถ้าหัวหน้าห้องหลุด คนต่อไปอ่าน G แล้วคุมเกมต่อได้ทันที */
(function () {
  const PARTS = {
    3: [['legL', 'legR'], ['armL', 'armR'], ['head']],
    5: [['legL'], ['legR'], ['armL'], ['armR'], ['head']],
  };
  const PART_TH = { legL: 'ขาซ้าย', legR: 'ขาขวา', armL: 'แขนซ้าย', armR: 'แขนขวา', head: 'หัว' };
  const DEFAULTS = { lives: 5, mouthSize: 8, maxNum: 12, handSize: 4, turnSec: 20, peek: 2, trap: true };
  const OPTIONS = { lives: [3, 5], mouthSize: [6, 8, 10], maxNum: [9, 12, 15], handSize: [3, 4, 5], turnSec: [10, 15, 20, 30], peek: [0, 1, 2, 4] };

  const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const arr = (x) => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : []);

  function newGame() {
    return { phase: 'lobby', settings: { ...DEFAULTS }, players: {}, order: [], turnIdx: -1, mouth: [], deck: [], discard: [],
      trapSlot: -1, revealAll: false, revealUntil: 0, event: null, busy: false, deadline: null, timer: null, deaths: 0, startedWith: 0, seq: 1 };
  }
  // Firebase ไม่เก็บ array ว่าง / undefined → ซ่อมรูปร่างทุกครั้งที่อ่าน
  function norm(G) {
    G = G || newGame();
    G.settings = { ...DEFAULTS, ...(G.settings || {}) };
    G.players = G.players || {};
    for (const p of Object.values(G.players)) p.hand = arr(p.hand);
    G.order = arr(G.order); G.mouth = arr(G.mouth); G.deck = arr(G.deck); G.discard = arr(G.discard);
    G.event = G.event || null; G.timer = G.timer || null; G.deadline = G.deadline || null;
    return G;
  }
  const clean = (G) => JSON.parse(JSON.stringify(G));
  const activeIds = (G) => Object.keys(G.players).filter((id) => !G.players[id].spectator).sort((a, b) => G.players[a].joinedAt - G.players[b].joinedAt);

  function addPlayer(G, id, name, now) {
    const p = G.players[id];
    if (p) { p.name = name; return false; }
    G.players[id] = { name, joinedAt: now, spectator: G.phase !== 'lobby', alive: false, lost: 0, safe: 0, bites: 0, heals: 0, place: null, hand: [] };
    return true;
  }

  // ---------- ไพ่ ----------
  function buildDeck(G) {
    const st = G.settings;
    const copies = Math.max(4, Math.ceil((activeIds(G).length * st.handSize + st.mouthSize) * 1.5 / st.maxNum));
    const deck = [];
    for (let n = 1; n <= st.maxNum; n++) for (let k = 0; k < copies; k++) deck.push({ id: G.seq++, num: n });
    return shuffle(deck);
  }
  function draw(G, p, k) {
    for (let i = 0; i < k; i++) {
      if (!G.deck.length) { G.deck = shuffle(G.discard); G.discard = []; }
      if (!G.deck.length) return;
      p.hand.push(G.deck.pop());
    }
    p.hand.sort((a, b) => a.num - b.num);
  }
  function resetMouth(G) {
    G.discard.push(...G.mouth.map((m) => ({ id: m.cid, num: m.num })));
    G.mouth = []; G.revealAll = false; G.revealUntil = 0;
    // ฟันกับดักสุ่มจากฟันทั้งแถว (2 เท่าของช่อง) → ราวครึ่งหนึ่งของรอบไม่มีกับดัก
    const m = G.settings.mouthSize;
    const t = 1 + Math.floor(Math.random() * (m * 2 - 1));
    G.trapSlot = G.settings.trap && t < m ? t : -1;
  }

  // ---------- โฟลว์ (ctx = { now(), online(id), sys(text) }) ----------
  function start(G, ctx) {
    for (const id of Object.keys(G.players)) if (!ctx.online(id)) delete G.players[id];
    Object.values(G.players).forEach((p) => { p.spectator = false; });
    const ids = activeIds(G);
    G.order = shuffle(ids);
    G.deck = buildDeck(G); G.discard = []; G.mouth = [];
    G.deaths = 0; G.startedWith = ids.length;
    ids.forEach((id) => { const p = G.players[id]; Object.assign(p, { lost: 0, alive: true, safe: 0, bites: 0, heals: 0, place: null, hand: [] }); draw(G, p, G.settings.handSize); });
    resetMouth(G);
    G.phase = 'playing'; G.event = null; G.busy = false; G.timer = null;
    ctx.sys('🦈 ฉลามหิวแล้ว! ลงไพ่ห้ามซ้ำเลขที่อยู่ในปาก ไม่งั้นโดนงับ');
    beginTurn(G, 0, ctx);
  }
  function nextAliveIdx(G, from) {
    const n = G.order.length;
    for (let k = 1; k <= n; k++) { const i = (from + k) % n; const p = G.players[G.order[i]]; if (p && p.alive) return i; }
    return -1;
  }
  function beginTurn(G, idx, ctx) {
    G.turnIdx = idx;
    const id = G.order[idx];
    const p = G.players[id];
    if (!p || !p.alive) return nextTurn(G, ctx);
    if (!p.hand.length) { ctx.sys(`🃏 ${p.name} ไม่มีไพ่ ข้ามตา`); G.timer = { at: ctx.now() + 800, kind: 'next' }; return; }
    const ms = ctx.online(id) ? G.settings.turnSec * 1000 : 5000;
    G.deadline = ctx.now() + ms;
    G.timer = { at: G.deadline + 250, kind: 'autoplay', pid: id };
  }
  function nextTurn(G, ctx) {
    const i = nextAliveIdx(G, G.turnIdx);
    if (i < 0) return endGame(G, ctx);
    beginTurn(G, i, ctx);
  }

  function play(G, pid, cardId, ctx, auto = false) {
    if (G.phase !== 'playing' || G.busy) return false;
    if (G.order[G.turnIdx] !== pid) return false;
    const p = G.players[pid];
    let i = p.hand.findIndex((c) => c.id === cardId);
    if (i < 0) { if (!auto || !p.hand.length) return false; i = Math.floor(Math.random() * p.hand.length); }
    const st = G.settings;
    const now = ctx.now();
    const card = p.hand.splice(i, 1)[0];
    const slot = G.mouth.length;
    const dupSlot = G.mouth.findIndex((m) => m.num === card.num);
    G.mouth.push({ num: card.num, by: pid, cid: card.id });
    draw(G, p, 1);
    G.deadline = null; G.timer = null;
    const base = { by: pid, num: card.num, slot, auto, t: now };
    if (auto) ctx.sys(`⏰ ${p.name} หมดเวลา สุ่มลงให้เลข ${card.num}`);

    if (dupSlot >= 0 || slot === G.trapSlot) {
      G.busy = true; G.revealAll = true;
      G.event = { ...base, type: dupSlot >= 0 ? 'dup' : 'trap', dupSlot };
      G.timer = { at: now + 2200, kind: 'bite', pid };
      return true;
    }
    p.safe += 1;
    if (G.mouth.length >= st.mouthSize) {
      G.busy = true; G.revealAll = true;
      const healed = p.lost > 0 ? PARTS[st.lives][p.lost - 1].map((x) => PART_TH[x]).join(' + ') : null;
      if (healed) { p.lost -= 1; p.heals += 1; }
      G.event = { ...base, type: 'full', healed };
      ctx.sys(`😋 ฉลามอิ่ม! ${p.name} ลงใบที่ ${st.mouthSize} รอด${healed ? ` ได้${healed}คืน` : ''}`);
      G.timer = { at: now + 2000, kind: 'afterFull' };
      return true;
    }
    G.event = { ...base, type: 'play' };
    G.revealUntil = st.peek ? now + st.peek * 1000 : 0;
    nextTurn(G, ctx);
    return true;
  }

  function bite(G, pid, ctx) {
    const groups = PARTS[G.settings.lives];
    const p = G.players[pid];
    const ev = G.event;
    p.lost += 1; p.bites += 1;
    const lostTxt = groups[p.lost - 1].map((x) => PART_TH[x]).join(' + ');
    const why = ev.type === 'dup' ? `ลงเลข ${ev.num} ซ้ำ` : 'ลงโดนฟันกับดัก';
    if (p.lost >= groups.length) {
      p.alive = false; G.deaths += 1; p.place = G.startedWith - G.deaths + 1;
      ctx.sys(`💀 งับ! ${p.name} ${why} — โดนงับหัว ตกรอบ!`);
    } else ctx.sys(`🦈 งับ! ${p.name} ${why} — เสีย${lostTxt}`);
    G.event = { ...ev, type: 'bitten', cause: ev.type, lostTxt, dead: !p.alive, t: ctx.now() };
    resetMouth(G);
    G.busy = false;
    const alive = G.order.filter((id) => G.players[id] && G.players[id].alive);
    if (alive.length === 0 || (G.startedWith > 1 && alive.length <= 1)) return endGame(G, ctx);
    nextTurn(G, ctx);
  }

  function endGame(G, ctx) {
    G.phase = 'gameOver'; G.deadline = null; G.busy = false; G.timer = null;
    G.order.forEach((id) => { const p = G.players[id]; if (p && p.alive) p.place = 1; });
    const w = G.order.map((id) => G.players[id]).find((p) => p && p.place === 1);
    ctx.sys(w ? `🏆 ${w.name} รอดจากฉลามคนสุดท้าย!` : '🦈 ฉลามกินหมดทุกคน…');
  }

  // เรียกทุก ~200ms จากหัวหน้าห้อง คืน true ถ้า G เปลี่ยน
  function tick(G, ctx) {
    if (G.phase !== 'playing' || !G.timer || ctx.now() < G.timer.at) return false;
    const t = G.timer; G.timer = null;
    if (t.kind === 'autoplay') play(G, t.pid, null, ctx, true);
    else if (t.kind === 'bite') bite(G, t.pid, ctx);
    else if (t.kind === 'afterFull') { resetMouth(G); G.busy = false; G.event = { type: 'reset', t: ctx.now() }; nextTurn(G, ctx); }
    else if (t.kind === 'next') nextTurn(G, ctx);
    return true;
  }

  // คนที่ถึงตาแล้วหลุด → เหลือ 5 วิ
  function memberOffline(G, id, ctx) {
    if (G.phase === 'lobby') { delete G.players[id]; return true; }
    if (G.phase === 'playing' && !G.busy && G.order[G.turnIdx] === id && G.timer && G.timer.kind === 'autoplay' && G.timer.at > ctx.now() + 5250) {
      G.deadline = ctx.now() + 5000; G.timer.at = G.deadline + 250; return true;
    }
    return false;
  }

  // คำสั่งจากผู้เล่น (ผ่าน actions/ ใน Firebase)
  function apply(G, a, ctx, hostId) {
    const isHost = a.from === hostId;
    switch (a.type) {
      case 'play': return play(G, a.from, Number(a.cardId), ctx);
      case 'settings': {
        if (!isHost || G.phase !== 'lobby') return false;
        const s = a.s || {};
        for (const k of Object.keys(OPTIONS)) if (s[k] !== undefined && OPTIONS[k].includes(Number(s[k]))) G.settings[k] = Number(s[k]);
        if (s.trap !== undefined) G.settings.trap = !!s.trap;
        return true;
      }
      case 'start':
        if (!isHost || !['lobby', 'gameOver'].includes(G.phase)) return false;
        start(G, ctx); return true;
      case 'lobby':
        if (!isHost) return false;
        Object.assign(G, { phase: 'lobby', mouth: [], event: null, deadline: null, busy: false, timer: null });
        Object.values(G.players).forEach((p) => Object.assign(p, { spectator: false, hand: [], alive: false, lost: 0, place: null }));
        return true;
    }
    return false;
  }

  window.SharkGame = { PARTS, newGame, norm, clean, addPlayer, apply, tick, memberOffline, activeIds };
})();
