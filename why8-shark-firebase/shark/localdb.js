/* ฐานข้อมูลจำลองแบบ Firebase Realtime Database (compat API บางส่วน)
   ใช้ตอนยังไม่ได้ใส่ firebase-config.js → เล่นได้หลายแท็บในเบราว์เซอร์เดียว (ไว้ทดสอบ) */
(function () {
  const KEY = 'sharkLocalDB';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
  const save = (t) => { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch {} };
  const parts = (p) => String(p || '').split('/').filter(Boolean);
  const get = (t, p) => parts(p).reduce((o, k) => (o == null ? null : o[k] ?? null), t);
  const isEmpty = (v) => v == null || (typeof v === 'object' && !Object.keys(v).length);
  function put(t, p, v) {
    const ks = parts(p);
    if (!ks.length) return v == null ? {} : v;
    let o = t;
    for (const k of ks.slice(0, -1)) { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }
    const last = ks[ks.length - 1];
    if (v == null) delete o[last]; else o[last] = JSON.parse(JSON.stringify(v));
    return t;
  }
  let seq = 0;
  const pushKey = () => String(Date.now()).padStart(14, '0') + String(seq++ % 10000).padStart(4, '0') + Math.random().toString(36).slice(2, 6);
  const snap = (key, v) => ({ key, val: () => (v == null ? null : JSON.parse(JSON.stringify(v))), exists: () => !isEmpty(v) });

  const listeners = new Set();
  const disconnectOps = [];
  function notify() {
    const t = load();
    for (const l of [...listeners]) {
      if (!listeners.has(l)) continue;
      const v = get(t, l.path);
      if (l.ev === 'value') {
        const j = JSON.stringify(v);
        if (j !== l.last) { l.last = j; l.cb(snap(parts(l.path).pop() || null, v)); }
      } else if (l.ev === 'child_added') {
        const keys = v && typeof v === 'object' ? Object.keys(v).sort() : [];
        for (const k of keys) if (!l.seen.has(k)) { l.seen.add(k); l.cb(snap(k, v[k])); }
      }
    }
  }
  let pending = false;
  const schedule = () => { if (!pending) { pending = true; setTimeout(() => { pending = false; notify(); }, 0); } };
  window.addEventListener('storage', (e) => { if (e.key === KEY) schedule(); });
  window.addEventListener('pagehide', () => { if (disconnectOps.length) { let t = load(); disconnectOps.forEach((f) => { t = f(t); }); save(t); } });

  function write(fn) { save(fn(load())); schedule(); return Promise.resolve(); }

  function ref(path = '') {
    const r = {
      key: parts(path).pop() || null,
      child: (p) => ref(parts(path).concat(parts(p)).join('/')),
      limitToLast: () => r,
      on(ev, cb) { const l = { path, ev, cb, last: undefined, seen: new Set() }; listeners.add(l); schedule(); (r._ls = r._ls || []).push(l); return cb; },
      off() { (r._ls || []).forEach((l) => listeners.delete(l)); r._ls = []; },
      once: () => Promise.resolve(snap(r.key, get(load(), path))),
      set: (v) => write((t) => put(t, path, v)),
      update: (obj) => write((t) => { for (const [k, v] of Object.entries(obj)) t = put(t, parts(path).concat(parts(k)).join('/'), v); return t; }),
      remove: () => write((t) => put(t, path, null)),
      push(v) { const c = r.child(pushKey()); if (v !== undefined) c.set(v); return c; },
      transaction(fn) {
        const t = load(); const cur = get(t, path); const nv = fn(cur);
        if (nv === undefined) return Promise.resolve({ committed: false, snapshot: snap(r.key, cur) });
        save(put(t, path, nv)); schedule();
        return Promise.resolve({ committed: true, snapshot: snap(r.key, nv) });
      },
      onDisconnect: () => ({
        update: (obj) => { disconnectOps.push((t) => { for (const [k, v] of Object.entries(obj)) t = put(t, parts(path).concat(parts(k)).join('/'), v); return t; }); return Promise.resolve(); },
        set: (v) => { disconnectOps.push((t) => put(t, path, v)); return Promise.resolve(); },
        remove: () => { disconnectOps.push((t) => put(t, path, null)); return Promise.resolve(); },
      }),
    };
    return r;
  }
  window.SharkLocalDB = { ref, serverTimeOffset: 0 };
})();
