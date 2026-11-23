// คลังเมนู + ตัวสุ่มโจทย์ + ตัวตรวจคำตอบ
// แต่ละเมนูมี groups (ตัวเลือกเสริม) — แต่ละกลุ่มสุ่มได้ 1 ค่า
// value: [ชื่อที่โชว์, ...คำที่ยอมรับเพิ่ม]

const CATEGORIES = {
  tamsang: { label: 'อาหารตามสั่ง', emoji: '🍳', color: '#e8833a' },
  thai: { label: 'อาหารไทย', emoji: '🍲', color: '#2f9e6b' },
  cafe: { label: 'คาเฟ่', emoji: '☕', color: '#8a5a3c' },
};

// กลุ่มที่ใช้ร่วมกันในหมวดตามสั่ง
const TS_PROTEIN = { name: 'เนื้อสัตว์', required: true, values: [
  ['หมูสับ'], ['หมูกรอบ'], ['หมูชิ้น'], ['ไก่', 'ไก่ชิ้น'], ['กุ้ง'], ['หมึก', 'ปลาหมึก'], ['เนื้อ', 'เนื้อวัว'], ['ทะเล', 'ทะเลรวม', 'รวมมิตรทะเล'],
] };
const TS_EGG = { name: 'ไข่', values: [
  ['ไข่ดาว'], ['ไข่ดาวไม่สุก', 'ไข่ดาวยางมะตูม', 'ไข่ดาวเยิ้ม'], ['ไข่ดาวสุกๆ', 'ไข่ดาวสุก', 'ไข่ดาวกรอบ'], ['ไข่เจียว'],
] };
const TS_SPICY = { name: 'ความเผ็ด', values: [
  ['ไม่เผ็ด'], ['เผ็ดน้อย', 'เผ็ดนิดเดียว', 'เผ็ดนิดหน่อย'], ['เผ็ดมาก', 'เผ็ดๆ', 'เผ็ดจัด'],
] };
const TS_RICE = { name: 'ข้าว', values: [
  ['ข้าวเพิ่ม', 'เพิ่มข้าว', 'ข้าวสองจาน'], ['แยกข้าว', 'กับข้าวแยก'], ['ข้าวกล้อง'],
] };
const TS_SIZE = { name: 'ขนาด', values: [['พิเศษ', 'จานพิเศษ']] };

const MENU = [
  // ---------- อาหารตามสั่ง ----------
  { cat: 'tamsang', dish: ['ข้าวกะเพรา', 'กะเพรา', 'ผัดกะเพรา'], groups: [
    TS_PROTEIN, TS_EGG, TS_SPICY, TS_RICE, TS_SIZE,
    { name: 'ผัก', values: [['ไม่ใส่ถั่วฝักยาว', 'ไม่ใส่ถั่ว', 'ไม่เอาถั่ว'], ['ใส่หอมใหญ่', 'เพิ่มหอมใหญ่']] },
  ] },
  { cat: 'tamsang', dish: ['ข้าวผัด'], groups: [
    TS_PROTEIN, TS_EGG, TS_RICE, TS_SIZE,
    { name: 'เครื่องเคียง', values: [['ไม่ใส่ต้นหอม', 'ไม่เอาต้นหอม'], ['เพิ่มมะนาว', 'มะนาวเพิ่ม'], ['ไม่ใส่ผัก', 'ไม่เอาผัก']] },
  ] },
  { cat: 'tamsang', dish: ['ผัดพริกแกง', 'พริกแกง'], groups: [
    TS_PROTEIN, TS_EGG, TS_SPICY, TS_RICE, TS_SIZE,
  ] },
  { cat: 'tamsang', dish: ['ผัดกระเทียม', 'กระเทียมพริกไทย', 'ทอดกระเทียม'], groups: [
    TS_PROTEIN, TS_EGG, TS_RICE, TS_SIZE,
    { name: 'กระเทียม', values: [['กระเทียมเยอะ', 'เพิ่มกระเทียม'], ['กรอบๆ', 'ทอดกรอบ']] },
  ] },
  { cat: 'tamsang', dish: ['ผัดผักรวม', 'ผักรวม'], groups: [
    TS_PROTEIN, TS_EGG, TS_RICE, TS_SIZE,
    { name: 'ผัก', values: [['ไม่ใส่แครอท', 'ไม่เอาแครอท'], ['ไม่ใส่เห็ด', 'ไม่เอาเห็ด']] },
  ] },
  { cat: 'tamsang', dish: ['ผัดซีอิ๊ว'], groups: [
    TS_PROTEIN, TS_EGG, TS_SIZE,
    { name: 'เส้น', required: true, values: [['เส้นใหญ่'], ['เส้นหมี่', 'หมี่'], ['มาม่า']] },
    { name: 'รสชาติ', values: [['หวานน้อย'], ['ไม่ใส่ผงชูรส', 'ไม่ใส่ชูรส', 'ไม่เอาผงชูรส']] },
  ] },
  { cat: 'tamsang', dish: ['ราดหน้า'], groups: [
    TS_PROTEIN, TS_SIZE,
    { name: 'เส้น', required: true, values: [['เส้นใหญ่'], ['เส้นหมี่', 'หมี่'], ['หมี่กรอบ'], ['มาม่า']] },
    { name: 'น้ำ', values: [['น้ำเยอะ', 'ขลุกขลิก'], ['ใส่พริกน้ำส้ม', 'พริกน้ำส้ม']] },
  ] },
  { cat: 'tamsang', dish: ['ไข่เจียวหมูสับ'], groups: [
    TS_RICE,
    { name: 'ความกรอบ', values: [['ฟูๆ', 'ฟู'], ['กรอบๆ', 'กรอบ']] },
    { name: 'ซอส', values: [['ซอสศรีราชา', 'ศรีราชา'], ['ซอสมะเขือเทศ', 'ซอสแดง']] },
  ] },

  // ---------- อาหารไทย ----------
  { cat: 'thai', dish: ['ต้มยำกุ้ง', 'ต้มยำ'], groups: [
    { name: 'น้ำ', required: true, values: [['น้ำข้น'], ['น้ำใส']] },
    { name: 'ความเผ็ด', values: [['ไม่เผ็ด'], ['เผ็ดน้อย'], ['เผ็ดมาก', 'เผ็ดๆ']] },
    { name: 'เสริม', values: [['เพิ่มเห็ด', 'เห็ดเยอะ'], ['ไม่ใส่ข่า', 'ไม่เอาข่า'], ['กุ้งแม่น้ำ', 'กุ้งใหญ่']] },
    { name: 'ข้าว', values: [['ข้าวสวย', 'ข้าวเปล่า'], ['ไม่เอาข้าว', 'ไม่เอาข้าวสวย']] },
  ] },
  { cat: 'thai', dish: ['ส้มตำ'], groups: [
    { name: 'แบบ', required: true, values: [['ตำไทย', 'ไทย'], ['ตำปู', 'ปู'], ['ตำปูปลาร้า', 'ปูปลาร้า'], ['ตำซั่ว', 'ซั่ว']] },
    { name: 'พริก', values: [['พริก1เม็ด', 'พริกเม็ดเดียว', 'พริกหนึ่งเม็ด'], ['พริก3เม็ด', 'พริกสามเม็ด'], ['พริก5เม็ด', 'พริกห้าเม็ด'], ['ไม่ใส่พริก', 'ไม่เอาพริก']] },
    { name: 'เสริม', values: [['ไม่ใส่ถั่ว', 'ไม่เอาถั่ว'], ['เพิ่มมะนาว', 'มะนาวเยอะ'], ['หวานน้อย']] },
    { name: 'ข้าว', values: [['ข้าวเหนียว'], ['ขนมจีน']] },
  ] },
  { cat: 'thai', dish: ['ผัดไทย'], groups: [
    { name: 'เนื้อสัตว์', required: true, values: [['กุ้งสด'], ['กุ้งแห้ง'], ['หมู'], ['เต้าหู้']] },
    { name: 'แบบ', values: [['ห่อไข่'], ['ไม่ใส่ไข่', 'ไม่เอาไข่']] },
    { name: 'เสริม', values: [['ไม่ใส่ถั่วงอก', 'ไม่เอาถั่วงอก'], ['ไม่ใส่ถั่วลิสง', 'ไม่เอาถั่วลิสง'], ['หวานน้อย']] },
  ] },
  { cat: 'thai', dish: ['แกงเขียวหวาน', 'เขียวหวาน'], groups: [
    { name: 'เนื้อสัตว์', required: true, values: [['ไก่'], ['หมู'], ['เนื้อ'], ['ลูกชิ้นปลา', 'ลูกชิ้น']] },
    { name: 'กินกับ', values: [['ข้าวสวย', 'ข้าวเปล่า'], ['ขนมจีน'], ['โรตี']] },
    { name: 'ความเผ็ด', values: [['ไม่เผ็ด'], ['เผ็ดน้อย'], ['เผ็ดมาก', 'เผ็ดๆ']] },
  ] },
  { cat: 'thai', dish: ['ต้มข่าไก่', 'ต้มข่า'], groups: [
    { name: 'ความเผ็ด', values: [['ไม่เผ็ด'], ['เผ็ดน้อย'], ['เผ็ดมาก']] },
    { name: 'เสริม', values: [['เพิ่มเห็ด', 'เห็ดเยอะ'], ['กะทิน้อย', 'ไม่ข้น'], ['ไม่ใส่ผักชี', 'ไม่เอาผักชี']] },
    { name: 'ข้าว', values: [['ข้าวสวย', 'ข้าวเปล่า']] },
  ] },
  { cat: 'thai', dish: ['ลาบ'], groups: [
    { name: 'เนื้อสัตว์', required: true, values: [['หมู'], ['ไก่'], ['เนื้อ'], ['หมูสุก'], ['เป็ด']] },
    { name: 'ความเผ็ด', values: [['ไม่เผ็ด'], ['เผ็ดน้อย'], ['เผ็ดมาก']] },
    { name: 'เสริม', values: [['ข้าวคั่วเยอะ', 'เพิ่มข้าวคั่ว'], ['ไม่ใส่สะระแหน่', 'ไม่เอาสะระแหน่']] },
    { name: 'ข้าว', values: [['ข้าวเหนียว']] },
  ] },
  { cat: 'thai', dish: ['ข้าวมันไก่'], groups: [
    { name: 'ไก่', required: true, values: [['ไก่ต้ม', 'ต้ม'], ['ไก่ทอด', 'ทอด'], ['ผสม', 'ไก่ผสม']] },
    { name: 'เสริม', values: [['เพิ่มเลือด', 'เลือดเยอะ'], ['ไม่เอาหนัง', 'ไม่ใส่หนัง', 'ไม่เอาหนังไก่'], ['ไม่เอาเครื่องใน', 'ไม่ใส่เครื่องใน']] },
    { name: 'ข้าว', values: [['ข้าวเยอะ', 'ข้าวเพิ่ม']] },
    { name: 'ขนาด', values: [['พิเศษ']] },
  ] },
  { cat: 'thai', dish: ['ก๋วยเตี๋ยว', 'ก๋วยเตี๋ยวหมู'], groups: [
    { name: 'เส้น', required: true, values: [['เส้นเล็ก'], ['เส้นใหญ่'], ['เส้นหมี่', 'หมี่ขาว'], ['บะหมี่'], ['วุ้นเส้น']] },
    { name: 'น้ำ', required: true, values: [['น้ำใส'], ['น้ำตก'], ['ต้มยำ'], ['แห้ง']] },
    { name: 'เสริม', values: [['ไม่ใส่ถั่วงอก', 'ไม่เอาถั่วงอก'], ['ไม่ใส่ผัก', 'ไม่เอาผัก'], ['เพิ่มลูกชิ้น', 'ลูกชิ้นเยอะ']] },
    { name: 'ขนาด', values: [['พิเศษ']] },
  ] },

  // ---------- คาเฟ่ ----------
  ...['อเมริกาโน่|อเมริกาโน|americano', 'ลาเต้|latte', 'คาปูชิโน่|คาปูชิโน|cappuccino', 'มอคค่า|มอคคา|mocha',
    'ชาไทย', 'ชาเขียว|ชาเขียวนม', 'โกโก้|cocoa', 'มัทฉะลาเต้|มัทฉะ|matcha', 'คาราเมลมัคคิอาโต้|คาราเมลมัคคิอาโต|คาราเมล']
    .map((d) => {
      const dish = d.split('|');
      const isCoffee = ['อเมริกาโน่', 'ลาเต้', 'คาปูชิโน่', 'มอคค่า', 'คาราเมลมัคคิอาโต้'].includes(dish[0]);
      const noMilk = dish[0] === 'อเมริกาโน่';
      const groups = [
        { name: 'อุณหภูมิ', required: true, values: [['ร้อน'], ['เย็น'], ['ปั่น']] },
        { name: 'ความหวาน', values: [['ไม่หวาน', 'หวาน0', 'หวาน0%'], ['หวานน้อย', 'หวาน25', 'หวาน50'], ['หวานปกติ', 'หวาน100'], ['หวานมาก', 'หวานๆ']] },
        { name: 'ขนาด', values: [['แก้วเล็ก', 'ไซส์s', 'size s'], ['แก้วใหญ่', 'ไซส์l', 'size l']] },
        { name: 'ท็อปปิ้ง', values: [['ไข่มุก', 'บุก'], ['วิปครีม', 'วิป'], ['น้ำแข็งน้อย'], ['ไม่ใส่หลอด', 'ไม่เอาหลอด']] },
      ];
      if (isCoffee) groups.push({ name: 'ช็อต', values: [['เพิ่มช็อต', 'เพิ่มชอต', 'เอ็กซ์ตร้าช็อต', 'extrashot'], ['ดีแคฟ', 'decaf']] });
      if (!noMilk) groups.push({ name: 'นม', values: [['นมโอ๊ต', 'oatmilk'], ['นมอัลมอนด์', 'almond'], ['นมจืดไขมันต่ำ', 'นมไขมันต่ำ', 'นมlowfat']] });
      return { cat: 'cafe', dish, groups };
    }),
  { cat: 'cafe', dish: ['ครัวซองต์', 'ครัวซอง', 'croissant'], groups: [
    { name: 'แบบ', required: true, values: [['เนยสด', 'เนย'], ['แฮมชีส'], ['อัลมอนด์'], ['ช็อกโกแลต', 'ช็อค']] },
    { name: 'เสริม', values: [['อุ่นร้อน', 'อุ่น'], ['ทานที่ร้าน', 'ทานที่นี่'], ['กลับบ้าน', 'ใส่ถุง', 'take away', 'takeaway']] },
  ] },
  { cat: 'cafe', dish: ['เค้ก', 'cake'], groups: [
    { name: 'รส', required: true, values: [['ช็อกโกแลต', 'ช็อค'], ['ชีสเค้ก', 'ชีส'], ['เรดเวลเวท', 'red velvet'], ['เค้กส้ม', 'ส้ม'], ['บานอฟฟี่']] },
    { name: 'เสริม', values: [['เพิ่มไอศกรีม', 'ไอติม', 'ไอศกรีม'], ['เทียน1เล่ม', 'ใส่เทียน', 'เทียน'], ['กลับบ้าน', 'ใส่กล่อง', 'take away']] },
  ] },
];

// จำนวนตัวเลือกเสริม (นอกจาก required) ตามรอบ — รอบหลังๆ ยากขึ้น
function extrasForRound(round) {
  if (round <= 1) return [1, 2];
  if (round === 2) return [2, 2];
  return [2, 3];
}

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

function makeCard(cats, round, usedKeys) {
  const pool = MENU.filter((m) => cats.includes(m.cat));
  for (let tries = 0; tries < 30; tries++) {
    const m = pick(pool);
    const req = m.groups.filter((g) => g.required);
    const opt = shuffle(m.groups.filter((g) => !g.required));
    const [lo, hi] = extrasForRound(round);
    const n = Math.min(opt.length, lo + Math.floor(Math.random() * (hi - lo + 1)));
    const chosen = [...req, ...opt.slice(0, n)];
    const items = chosen.map((g) => ({ group: g.name, value: pick(g.values)[0] }));
    const key = m.dish[0] + '|' + items.map((i) => i.value).join('|');
    if (usedKeys.has(key) && tries < 29) continue;
    usedKeys.add(key);
    return { cat: m.cat, dish: m.dish[0], items, menuIndex: MENU.indexOf(m) };
  }
}

// ---------- ตรวจคำตอบ ----------
const norm = (s) => String(s || '')
  .toLowerCase()
  .replace(/กระเพรา/g, 'กะเพรา')
  .replace(/ช็อค|ชอค|ช๊อค/g, 'ช็อค')
  .replace(/[\s.,/\\\-_+*()[\]{}'"!?:;|~`@#$%^&=<>]/g, '');

// คืนค่า: { score, max, dishOk, parts:[{label, ok}], extras:[ข้อความเกิน] }
function gradeAnswer(card, answer) {
  const m = MENU[card.menuIndex];
  const text = norm(answer);
  // สร้าง lexicon: (alias -> {kind, group, value})
  const lex = [];
  m.dish.forEach((a) => lex.push({ a: norm(a), kind: 'dish', value: m.dish[0] }));
  m.groups.forEach((g) => g.values.forEach((vals) => vals.forEach((a) => lex.push({ a: norm(a), kind: 'opt', group: g.name, value: vals[0] }))));
  // ชื่อเมนูอื่นในหมวดเดียวกัน (ไว้จับว่าตอบผิดจาน) — ใส่ท้ายสุด ถ้าคำยาวเท่ากันให้ตัวเลือกของจานนี้ชนะ
  MENU.forEach((o, i) => { if (i !== card.menuIndex && o.cat === m.cat) o.dish.forEach((a) => lex.push({ a: norm(a), kind: 'otherdish', value: o.dish[0] })); });
  // ตัดคำแบบ DP: เลือกชุดคำที่ครอบคลุมข้อความได้มากที่สุด (เท่ากัน → ใช้คำน้อยกว่า)
  // กันปัญหาคำคร่อมกัน เช่น "ข้าวเพิ่ม|กระเทียมเยอะ" ไม่ให้ถูกอ่านเป็น "เพิ่มกระเทียม"
  const seen = new Set();
  const uniq = lex.filter((e) => e.a && !seen.has(e.a) && seen.add(e.a)); // ลำดับเดิม: จานนี้ > ตัวเลือก > จานอื่น
  const n = text.length;
  const best = new Array(n + 1);
  best[n] = { cov: 0, cnt: 0, take: null };
  for (let i = n - 1; i >= 0; i--) {
    let b = { cov: best[i + 1].cov, cnt: best[i + 1].cnt, take: null };
    for (const e of uniq) {
      if (!text.startsWith(e.a, i)) continue;
      const r = best[i + e.a.length];
      const cov = r.cov + e.a.length; const cnt = r.cnt + 1;
      if (cov > b.cov || (cov === b.cov && cnt < b.cnt)) b = { cov, cnt, take: e };
    }
    best[i] = b;
  }
  const found = [];
  for (let i = 0; i < n;) { const t = best[i].take; if (t) { found.push(t); i += t.a.length; } else i++; }

  const dishOk = found.some((f) => f.kind === 'dish') && !found.some((f) => f.kind === 'otherdish');
  const parts = [{ label: card.dish, ok: dishOk, pts: 2 }];
  let score = dishOk ? 2 : 0;
  let max = 2;
  for (const it of card.items) {
    const inGroup = found.filter((f) => f.kind === 'opt' && f.group === it.group);
    const ok = inGroup.some((f) => f.value === it.value) && inGroup.every((f) => f.value === it.value);
    parts.push({ label: it.value, ok, pts: 1 });
    max += 1;
    if (ok) score += 1;
  }
  // ใส่ของที่ลูกค้าไม่ได้สั่ง (กลุ่มที่ไม่มีในการ์ด) = หัก 1 ต่อชิ้น
  const cardGroups = new Set(card.items.map((i) => i.group));
  const extras = [...new Set(found.filter((f) => f.kind === 'opt' && !cardGroups.has(f.group)).map((f) => f.value))];
  score -= extras.length;
  const perfect = dishOk && parts.every((p) => p.ok) && extras.length === 0;
  if (perfect) score += 2;
  max += 2;
  return { score: Math.max(0, score), max, dishOk, parts, extras, perfect };
}

module.exports = { CATEGORIES, MENU, makeCard, gradeAnswer, shuffle };

// ---------- คำตอบของบอท (โหมดซ้อม) ----------
const BOT_LEVELS = {
  easy: { label: 'มือใหม่', dish: 0.85, item: 0.55, extra: 0.25 },
  normal: { label: 'พนักงานประจำ', dish: 0.95, item: 0.75, extra: 0.12 },
  hard: { label: 'หัวหน้าเชฟ', dish: 1, item: 0.92, extra: 0.03 },
};
function botAnswer(card, level) {
  const L = BOT_LEVELS[level] || BOT_LEVELS.normal;
  const m = MENU[card.menuIndex];
  const words = [];
  if (Math.random() < L.dish) words.push(pick(m.dish));
  else words.push(pick(MENU.filter((o) => o.cat === m.cat && o !== m)).dish[0]);
  for (const it of card.items) {
    if (Math.random() < L.item) { words.push(it.value); continue; }
    const g = m.groups.find((x) => x.name === it.group);
    const others = g ? g.values.map((v) => v[0]).filter((v) => v !== it.value) : [];
    if (others.length && Math.random() < 0.6) words.push(pick(others)); // จำสลับ
    // ไม่งั้นลืมไปเลย
  }
  if (Math.random() < L.extra) {
    const used = new Set(card.items.map((i) => i.group));
    const free = m.groups.filter((g) => !used.has(g.name));
    if (free.length) words.push(pick(pick(free).values)[0]);
  }
  return words.join(' ');
}

module.exports.botAnswer = botAnswer;
module.exports.BOT_LEVELS = BOT_LEVELS;
