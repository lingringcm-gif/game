/* 小橘躲貓貓：玩法。座標都是場景像素（1536×1024）。 */
const $ = id => document.getElementById(id), { W: SW, H: SH } = DATA, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, ease = t => 1 - (1 - t) ** 3;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };
const CH = Object.fromEntries([...DATA.chars, ...SNOW.chars].map(c => [c.key, c]));
// 目前場景的東西，換場景時由 enter() 整組換掉
let S = SCENES[0], D = S.data, PIECE = {}, BASE = new Uint16Array(256), PROP = {}, AREAS = [], ROOMS = [], SITES = [], ROSTER = [], ITEMS = [], KIN = [], ITEMKIN = [], POOL = [], AIM = [], LOW = {};
function enter(s) {
  S = s; D = s.data; PIECE = Object.fromEntries(D.pieces.map(p => [p.id, p])); PROP = Object.fromEntries(D.props.map(p => [p.name, p])); ({ areas: AREAS, rooms: ROOMS, roster: ROSTER, items: ITEMS, kin: KIN } = s); AIM = ITEMS.filter(t => t[2]);
  BASE = new Uint16Array(256); for (const p of D.pieces) BASE[p.id] = p.y; for (let i = 120; i < 124; i++) BASE[i] = 0;
  for (const p of D.pieces) if (p.name === 'rail') BASE[p.id] = 0; // 石階扶手在階梯後側，永遠不擋人
  BASE[99] = 1060; // 下緣補的樹，擋在所有人前面
  LOW = { 99: () => SH }; for (const p of D.pieces) if (p.id < 100) { // 每個物件每一直行的下緣
    const [a, b, c, d] = p.box, x0 = Math.max(0, a | 0), l = []; for (let x = x0; x < Math.min(SW, c + 1); x++) { let y = Math.min(SH - 1, d + 1 | 0); while (y >= b && idAt(x, y) !== p.id) y--; l.push(y < b ? -1 : y); }
    LOW[p.id] = x => { let m = -1; for (let q = 0; q < l.length && m < 0; q++) for (const i of [x - x0 - q | 0, x - x0 + q | 0]) for (let j = i - 5; j <= i + 5; j++) if (l[j] > m) m = l[j]; return m; };
  }
  SITES = s.sites.map(q => ({ ...q, p: D.pieces.find(p => p.name === q.p) })); const known = new Set(ITEMS.map(t => t[0])); POOL = [...D.chars.filter(c => !c.item || known.has(c.name)), ...(s.guests || []).map(k => CH[k])];
  ITEMKIN = ITEMS.map(t => POOL.filter(c => c.name === t[0]).map(c => c.key).sort((a, b) => a.length - b.length)).filter(f => f.length > 1);
}
const outBase = id => id >= 100 ? 560 : BASE[id];
// 長得很像的一家人：其中一個當主角時，其他的就是冒牌貨
const kin = key => [...KIN, ...ITEMKIN].find(f => f.includes(key)) || [key];
let TARGETS = [];
function pickCast(sd, l) {
  const r = mulberry(sd ^ 0x5bd1e995), mix = a => { a = [...a]; for (let i = a.length; i-- > 1;) { const j = r() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const some = (list, fams, n, twin) => mix([...mix(fams).slice(0, twin).map(f => mix(list.filter(c => f.includes(c[0])))[0]), ...mix(list.filter(c => kin(c[0]).length === 1)).slice(0, n - twin)]), [a, b, c, d] = LEVELS[l].cast;
  return [...some(ROSTER, KIN, a, b), ...some(AIM, ITEMKIN.filter(f => AIM.some(t => t[0] === f[0])), c, d)];
}
// see：目標露出多少（最低、最高）；time：三星、兩星的秒數
const LEVELS = [ // 兩個場景輪流，過一關開一關。cast：[幾個人, 其中幾個有冒牌貨, 幾樣物品, 其中幾樣有冒牌貨]
  { id: 'day', sc: 0, name: '森林晴天', short: '晴天', cast: [2, 1, 2, 1], crowd: 58, fakes: 9, props: 28, things: 14, stars: 5, see: [.36, .6], time: [300, 600], tod: 0 },
  { id: 'xday', sc: 1, name: '雪村白天', short: '白天', cast: [2, 1, 2, 2], crowd: 62, fakes: 12, props: 26, things: 15, stars: 6, see: [.34, .55], time: [340, 660], tod: 0 },
  { id: 'dusk', sc: 0, name: '森林黃昏', short: '黃昏', cast: [3, 2, 2, 1], crowd: 70, fakes: 16, props: 32, things: 18, stars: 7, see: [.32, .5], time: [420, 780], tod: 1 },
  { id: 'xdusk', sc: 1, name: '雪村黃昏', short: '黃昏', cast: [3, 2, 2, 2], crowd: 72, fakes: 19, props: 30, things: 18, stars: 8, see: [.31, .48], time: [460, 840], tod: 1 },
  { id: 'night', sc: 0, name: '森林夜晚', short: '夜晚', cast: [2, 2, 3, 3], crowd: 80, fakes: 24, props: 36, things: 19, stars: 9, see: [.29, .44], time: [540, 960], tod: 2 },
  { id: 'xnight', sc: 1, name: '雪村夜晚', short: '夜晚', cast: [2, 2, 3, 3], crowd: 82, fakes: 25, props: 32, things: 20, stars: 10, see: [.28, .43], time: [580, 1020], tod: 2 }];
const FLOORS = ['閣樓', '三樓', '二樓', '一樓'];

const siteOf = p => SITES.findIndex(s => s.p === p), by = k => k.site ? k.by : k.room ? 560 : k.y, grp = k => k.site ? 's' + k.site : k.room ? 'r' : 'o';

// ---------- 狀態 ----------
let bulbs = [], props = [], drawn = [], mode = 'load', busy = 0, ready = false, todIn = 0, IDM, WTR, lv = 0, seed = 1, rnd = Math.random, people = [], targets = [], stars = [], hints = 0, time = 0, won = false, tod = 0, todNow = 0, doors = [0, 0, 0, 0], doorTo = [0, 0, 0, 0], spots = [0, 0, 0, 0], spotTo = [0, 0, 0, 0], SITE, T = 0, nTap = 0;
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const pick = a => a[rnd() * a.length | 0], any = a => a[Math.random() * a.length | 0];
const idAt = (x, y) => x < 0 || y < 0 || x >= SW || y >= SH ? 0 : IDM[(y * 2 | 0) * 3072 + (x * 2 | 0)];
const inPoly = (p, x, y) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };
const shown = (k, x, y) => { if (k.site) return x >= 0 && y >= 0 && x < SW && y < SH && SITE[(y | 0) * SW + (x | 0)] === k.site; const id = idAt(x, y); return k.room ? id >= 120 || (id >= 100 && BASE[id] <= k.y) : outBase(id) <= k.y; };
const solid = (k, x, y) => { const c = k.c, u = (x - k.x) / c.w * (k.flip ? -1 : 1) + c.fx, v = (y - k.y) / c.h + 1; if (u < 0 || u >= 1 || v < 0 || v >= 1) return false; return c.mask[(v * (c.mask.length / c.mw) | 0) * c.mw + (u * c.mw | 0)] === '1'; };
const propAt = (x, y, base = -1) => { let b = null; for (const p of props) if (p.y > base && Math.abs(p.x - x) < 90 && y <= p.y && y > p.y - 110 && (!b || p.y > b.y) && solid(p, x, y)) b = p; return b; };
function visible(k, others, head) { // 沒被場景、散放物件、別人擋住的比例；head = 只看上半身
  let n = 0, v = 0; const c = k.c, x0 = k.x - c.w * (k.flip ? 1 - c.fx : c.fx), out = grp(k) === 'o', pr = out ? props.filter(p => p !== k && p.y > k.y && Math.abs(p.x - k.x) < 110 && p.y - k.y < 130) : [], ot = others ? others.filter(o => o !== k && o.y > k.y && grp(o) === grp(k) && Math.abs(o.x - k.x) < 70 && o.y - k.y < 80) : [];
  for (let y = k.y - c.h + 1; y < (head ? k.y - c.h * .45 : k.y); y += 2) for (let x = x0 + 1; x < x0 + c.w; x += 2) if (solid(k, x, y)) { n++; if (shown(k, x, y) && !pr.some(p => solid(p, x, y)) && !ot.some(o => solid(o, x, y))) v++; } return n ? v / n : 0;
}
function cut(k) { // 腳明明站在東西前面，卻被它切掉的比例（斜的圍籬、雪人兩側會這樣），這種位置不放
  const c = k.c, x0 = k.x - c.w * (k.flip ? 1 - c.fx : c.fx), low = {}; let n = 0, v = 0;
  for (let y = k.y - c.h + 1; y < k.y; y += 2) for (let x = x0 + 1; x < x0 + c.w; x += 2) if (solid(k, x, y)) { n++; const id = idAt(x, y); if (id && id < 100 && BASE[id] > k.y && k.y > (low[id] ??= LOW[id](k.x)) + 3) v++; } return n ? v / n : 0;
}
// 遠近：畫面越上面越遠，小屋的門只有大門的八成高，人也跟著縮小；大房子裡每層一樣大
const far = y => clamp(lerp(.8, 1, (y - 280) / 300), .78, 1.04), sized = (c, s) => ({ ...c, w: c.w * s, h: c.h * s });
const mk = (key, x, y, o = {}) => ({ key, c: sized(CH[key], o.room ? 1 : far(y)), x, y, flip: rnd() < .5, sx: 1, sy: 1, hop: 0, ph: rnd() * 9, ...o });
function spotIn(key, lo, hi, tgt, only) {
  const mix = tgt && [...AREAS].sort(() => rnd() - .5); // 目標：每一區機會相同，各試 45 次
  for (let t = 0; t < (tgt ? mix.length * 45 : 500); t++) {
    const tot = AREAS.reduce((s, a) => s + a.w, 0); let r = rnd() * tot, A = AREAS[0]; for (const a of AREAS) if ((r -= a.w) < 0) { A = a; break; }
    if (tgt) A = mix[t / 45 | 0]; if (only) A = only;
    if (tgt && targets.some(k => k.area === A.n)) continue;
    const xs = A.p.map(q => q[0]), ys = A.p.map(q => q[1]), x = lerp(Math.min(...xs), Math.max(...xs), rnd()), y = lerp(Math.min(...ys), Math.max(...ys), rnd()); if (!inPoly(A.p, x, y)) continue;
    const f = idAt(x, y); if (f && outBase(f) <= y) continue; if (WTR[(y | 0) * SW + (x | 0)] && !A.deck) continue;
    if (SITES.some((s, i) => { const b = D.spots[i].box; return y < s.p.y && x > b[0] - 12 && x < b[2] + 12 && y > b[1]; })) continue; // 會被打開的房子蓋住
    const k = mk(key, x, y, { area: A.n }), v = visible(k); if (v < lo || v > hi || (tgt && visible(k, null, true) < .5) || cut(k) > .03 || !fits(k)) continue; return k;
  }
}
function fits(k) {
  for (const o of people) { if (!k.target && o.c.name === k.c.name && Math.hypot(o.x - k.x, o.y - k.y) < 230) return false; if (grp(o) !== grp(k)) continue; const dx = Math.abs(o.x - k.x), dy = Math.abs(o.y - k.y); if (dx < (k.room ? 24 : 25) && dy < (k.room ? 60 : 17)) return false; if (dx > 60 || dy > 70) continue; }
  const near = [...people.filter(o => Math.abs(o.x - k.x) < 60 && Math.abs(o.y - k.y) < 75), k]; return near.every(o => (o.target ? visible(o, near) >= LEVELS[lv].see[0] - .06 && visible(o, near, true) >= .45 : visible(o, near) >= .3));
}
function roomSpot(key, small) {
  const all = ROOMS.flatMap((r, f) => r.map(([x, y, s]) => ({ x, y, s, f }))).filter(q => !q.s || CH[key].h < 45).sort(() => rnd() - .5);
  for (const q of all) { const k = mk(key, q.x, q.y, { room: true, floor: q.f, area: '大房子的' + FLOORS[q.f] }); if (visible(k) > (small || .42) && fits(k)) return k; }
}
// 散放物件：石板地放木桶箱子，草地放樹叢石頭
function scatter(n) {
  const land = AREAS.filter(a => !a.bare), used = {};
  for (let t = 0; t < 1500 && props.length < n; t++) {
    const A = props.length < n * .35 ? land[0] : pick(land.slice(1)), xs = A.p.map(q => q[0]), ys = A.p.map(q => q[1]), x = lerp(Math.min(...xs), Math.max(...xs), rnd()), y = lerp(Math.min(...ys), Math.max(...ys), rnd()); if (!inPoly(A.p, x, y)) continue;
    const name = pick(A === land[0] ? S.square : S.grass), c = sized(PROP[name], far(y)); if ((used[name] || 0) >= (c.kind === 'stall' || S.single.includes(name) ? 1 : 4)) continue;
    const w2 = c.w / 2, k = { key: name, c, name, kind: c.kind, prop: true, x, y, flip: rnd() < .5 && c.kind !== 'stall', sx: 1, sy: 1, hop: 0, ph: 0, box: [x - w2, y - c.h, x + w2, y], area: A.n };
    if ([-.8, -.4, 0, .4, .8].some(q => { const X = x + q * w2, f = idAt(X, y - 2); return f && outBase(f) <= y || WTR[(y | 0) * SW + (X | 0)] || SITE[(y | 0) * SW + (X | 0)]; })) continue;
    if (props.some(o => Math.abs(o.x - x) < (o.c.w + c.w) / 2 * .85 && Math.abs(o.y - y) < 34) || SITES.some((s, i) => { const b = D.spots[i].box; return y < b[3] + 10 && x > b[0] - w2 && x < b[2] + w2 && y > b[1]; }) || Math.abs(x - 795) < 130 + w2 && y - c.h < 566 && y > 520) continue;
    if (S.keep.some(([kx, kw, up, dn]) => y > up && y - c.h < dn && Math.abs(x - kx) < kw + w2)) continue; // 別擋住水井、營火這些主角
    if (visible(k) < .75 || cut(k) > .03) continue; used[name] = (used[name] || 0) + 1; props.push(k);
  }
}
function siteSpot(key) {
  const all = SITES.flatMap((s, i) => s.s.map(([x, y, sm]) => ({ x, y, sm, i, s }))).filter(q => !q.sm || CH[key].h < 45).sort(() => rnd() - .5);
  for (const q of all) { const k = mk(key, q.x, q.y, { site: q.i + 1, by: q.s.p.y, area: q.s.n }); if (visible(k) > .5 && fits(k)) return k; }
}
// 泡溫泉的人：只露出上半身
const dip = c => { const rows = c.mask.length / c.mw, r = Math.round(rows * .56), q = r / rows; return { ...c, h: c.h * q, uv: [c.uv[0], c.uv[1], c.uv[2], c.uv[3] * q], mask: c.mask.slice(0, r * c.mw) }; };
function setup(l, sd) {
  lv = l; seed = sd; rnd = mulberry(sd); people = []; props = []; scatter(LEVELS[l].props); const see = LEVELS[l].see; targets = []; stars = []; hints = 0; time = 0; won = false; nTap = 0; doors = [0, 0, 0, 0]; doorTo = [0, 0, 0, 0]; spots = SITES.map(() => 0); spotTo = SITES.map(() => 0); tod = LEVELS[l].tod; clearSays();
  TARGETS = pickCast(sd, l); const nt = TARGETS.length, inside = rnd() * nt | 0, hut = rnd() < .75 ? (inside + 1 + (rnd() * (nt - 1) | 0)) % nt : -1; // 一位在大房子，多半還有一位在小地方
  TARGETS.forEach(([key, name], i) => { let k = i === inside && roomSpot(key, .45) || i === hut && siteSpot(key) || spotIn(key, ...see, true) || spotIn(key, see[0], .8, true) || spotIn(key, .5, 1) || roomSpot(key, .3); k.target = true; k.name = name; k.i = i; people.push(k); targets.push(k); });
  const kins = TARGETS.map(t => kin(t[0]).filter(q => q !== t[0])), fk = kins.flatMap((f, i) => f.flatMap(q => [[q, i], [q, i], [q, i], [q, i]].slice(0, f.length < 3 ? 4 : 3))).sort(() => rnd() - .5).slice(0, LEVELS[l].fakes);
  for (const [f, of] of fk) { const k = rnd() < .2 && siteSpot(f) || rnd() < .25 && roomSpot(f) || spotIn(f, .5, 1); if (k) { k.fake = TARGETS[of][1]; people.push(k); } }
  const taken = new Set(TARGETS.flatMap(t => kin(t[0]))), pool = [...new Set(POOL.filter(c => !c.item && !taken.has(c.key)).map(c => c.name))].map(n => pick(POOL.filter(c => c.name === n && !taken.has(c.key))).key); let bag = []; // 每種造型一個，顏色隨機
  if (S.boat) people.push(mk(pick(S.boat.who.filter(q => !taken.has(q))), S.boat.x, S.boat.y, { area: S.boat.n, noShadow: true }));
  if (S.bath) { const who = S.bath.who.filter(q => !taken.has(q)).sort(() => rnd() - .5); [...S.bath.s].sort(() => rnd() - .5).slice(0, 2 + (rnd() * 2 | 0)).forEach(([x, y], i) => { const k = mk(who[i], x, y, { area: S.bath.n, noShadow: true, dip: 1 }); k.c = dip(k.c); people.push(k); }); }
  if (S.onIce) for (const key of S.onIce) if (!taken.has(key) && !people.some(k => k.key === key)) { const k = spotIn(key, .7, 1, false, AREAS.find(a => a.ice)); if (k) people.push(k); }
  { const used = new Set(people.map(k => k.c.name)); for (let i = pool.length; i--;) if (used.has(CH[pool[i]].name)) pool.splice(i, 1); }
  for (let i = 0, room = 5 + (l >> 1); i < LEVELS[l].crowd; i++) {
    if (!bag.length) bag = [...pool].sort(() => rnd() - .5); let key = bag.pop(); if (i >= pool.length) key = pick(POOL.filter(c => c.name === CH[key].name && !taken.has(c.key))).key; const k = i < room ? roomSpot(key) : i < room + 4 ? siteSpot(key) || spotIn(key, .5, 1) : spotIn(key, .45, 1); if (k) people.push(k);
  }
  const things = [...new Set(POOL.filter(c => c.item && !taken.has(c.key)).map(c => c.name))].sort(() => rnd() - .5).slice(0, LEVELS[l].things); // 不用找的物品，讓畫面更熱鬧
  things.forEach((n, i) => { const key = pick(POOL.filter(c => c.name === n)).key, k = i < 3 && roomSpot(key) || spotIn(key, .55, 1); if (k) people.push(k); });
  people.sort((a, b) => a.y - b.y); drawn = [...people, ...props].sort((a, b) => a.y - b.y);
  const hosts = [...props.filter(p => p.kind !== 'rock' && visible(p, people.filter(k => grp(k) === 'o')) > .35), ...D.pieces.filter(p => ['bush', 'barrel', 'stall', 'well', 'boat', 'sign', 'box', 'bed', 'stove', 'shrine', 'snowman', 'sleigh', 'xtree', 'belltower'].includes(p.kind))].sort(() => rnd() - .5); let rooms = 0;
  for (const p of hosts) { if (stars.length === LEVELS[l].stars) break; if (p.room && rooms++) continue; const [a, b, c, d] = p.box; stars.push({ p, i: stars.length, x: (a + c) / 2, y: lerp(b, d, .4), ph: rnd() * 5 });
    if (!p.room) { let ok = 0; for (let y = b; y < d; y += 3) for (let x = a; x < c; x += 3) if (hit(x, y, 1).p === p) ok++; if (ok < 25) stars.pop(); } } // 被擋住、點不到的不放
  bulbs = (S.bulbs || []).filter(([x, y, w]) => { const b = w === -2 ? SITES[0].p.y : w === -3 ? SITES[1].p.y : x < 600 ? 530 : 560; return !drawn.some(k => k.y > b && !k.room && !k.site && Math.abs(k.x - x) < 90 && y > k.y - 110 && solid(k, x, y)); }); // 被人擋住的燈泡不亮
}

// ---------- 鏡頭 ----------
const world = $('world'), fx = $('fx'), g = fx.getContext('2d'); let vw = 1, vh = 1, dpr = 1, cap = 3, fdpr = 1, Z = 1, cam = { x: 0, y: 0 }, goal = null, vel = { x: 0, y: 0 }, mouse = { x: .5, y: .5, sx: 768, sy: 600, on: false }, tilt = { x: 0, y: 0 };
const zmin = () => Math.max(vw / (SW - 24), vh / (SH - 20)), zmax = () => Math.max(3.4, zmin() * 2);
function size() { vw = world.clientWidth || innerWidth; vh = world.clientHeight || innerHeight; dpr = Math.min(devicePixelRatio || 1, cap, LITE === 2 ? 2 : 9); fdpr = LITE ? Math.min(dpr, 2) : dpr; for (const [c, r] of [[world, dpr], [fx, fdpr]]) { const w = Math.round(vw * r), h = Math.round(vh * r); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } } Z = clamp(Z, zmin(), zmax()); pads(); keep(); }
let pad = [0, 0]; const keep = () => { cam.x = clamp(cam.x, 12, SW - 12 - vw / Z); cam.y = clamp(cam.y, 10 - Math.min(pad[0] / Z, 262), SH - 10 - vh / Z + Math.min(pad[1] / Z, 165)); };
function pads() { const low = e => { const r = $(e).getBoundingClientRect(); return r.width ? r : null; }, n = document.querySelector('nav').getBoundingClientRect(), l = low('list'), f = low('floors'); pad = mode === 'play' && l ? [Math.max(l.bottom, n.bottom) + 8, f && f.top > vh / 2 && f.bottom > vh - 40 ? vh - f.top + 8 : 0] : [0, 0]; } // 介面蓋住的高度：地圖可以多拉這一段，邊緣的人才看得到
const off = () => [tilt.x, tilt.y], dep = y => y / 1050 - .5;
const toScr = (x, y, by) => { const o = off(), d = dep(by); return [(x + o[0] * d - cam.x) * Z, (y + o[1] * d - cam.y) * Z]; }, toSc = (sx, sy) => { const p = [sx / Z + cam.x, sy / Z + cam.y], o = off(), d = dep(clamp(p[1], 0, 1050)); return [p[0] - o[0] * d, p[1] - o[1] * d]; };
function glide(x, y, z = Z, ms = 700) { z = clamp(z, zmin(), zmax()); vel.x = vel.y = 0; goal = { t: 0, ms: calm ? 1 : ms, a: [cam.x + vw / Z / 2, cam.y + vh / Z / 2, Math.log(Z)], b: [x, y, Math.log(z)] }; }
function zoomAt(sx, sy, z) { z = clamp(z, zmin(), zmax()); const x = sx / Z + cam.x, y = sy / Z + cam.y; Z = z; cam.x = x - sx / Z; cam.y = y - sy / Z; keep(); }

// ---------- 音效 ----------
let ac, muted = store.get('seek-mute', false);
function tone(f, d = .15, type = 'triangle', v = .12, at = 0, to) { if (muted) return; try { ac ??= new (window.AudioContext || webkitAudioContext)(); ac.resume?.(); const o = ac.createOscillator(), a = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(v, t + .01); a.gain.exponentialRampToValueAtTime(.0008, t + d); o.connect(a).connect(ac.destination); o.start(t); o.stop(t + d + .02); } catch { } }
function hush(d = .12, v = .1, f = 1800) { if (muted) return; try { ac ??= new (window.AudioContext || webkitAudioContext)(); const n = ac.sampleRate * d | 0, b = ac.createBuffer(1, n, ac.sampleRate), q = b.getChannelData(0); for (let i = 0; i < n; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2; const s = ac.createBufferSource(), a = ac.createGain(), k = ac.createBiquadFilter(); k.type = 'bandpass'; k.frequency.value = f; a.gain.value = v; s.buffer = b; s.connect(k).connect(a).connect(ac.destination); s.start(); } catch { } }
const SFX = { leaf() { hush(.18, .35, 3200); }, wood() { tone(190, .1, 'square', .06, 0, 110); hush(.06, .3, 700); }, stone() { tone(130, .12, 'sine', .2, 0, 80); }, door() { tone(150, .3, 'sawtooth', .03, 0, 260); hush(.25, .12, 900); }, water() { tone(700, .16, 'sine', .1, 0, 260); hush(.25, .2, 1400); }, bell() { [1320, 1980].forEach((f, i) => tone(f, .9, 'sine', .07, i * .03)); }, talk() { tone(420 + Math.random() * 260, .07, 'square', .03); tone(480 + Math.random() * 260, .07, 'square', .03, .09); }, fire() { for (let i = 0; i < 5; i++) setTimeout(() => hush(.05, .25, 900 + Math.random() * 1600), i * 70); }, gong() { [660, 990, 1320].forEach((f, i) => tone(f, 1.6, 'sine', .08, i * .02)); tone(660, 1.4, 'sine', .06, .55); }, snow() { hush(.14, .22, 1100); }, star() { [880, 1175, 1568].forEach((f, i) => tone(f, .2, 'triangle', .1, i * .07)); }, find() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .28, 'triangle', .13, i * .09)); }, win() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, .35, 'triangle', .13, i * .13)); }, tick() { tone(600, .05, 'sine', .06); } };

// ---------- 對話泡泡與粒子 ----------
let says = [], parts = [], rings = [];
function clearSays() { says.forEach(s => s.el.remove()); says = []; }
function say(text, x, y, by, who) { says = says.filter(s => s.who !== who || (s.el.remove(), false)); if (says.length > 2) says.shift().el.remove(); const el = document.createElement('div'); el.className = 'say'; put(el, text); $('says').append(el); says.push({ el, x, y, by, who, t: 1.6 + text.length * .11, w: el.offsetWidth, h: el.offsetHeight }); }
function burst(kind, x, y, by, n = 10) { if (calm) n = Math.min(n, 4); for (let i = 0; i < n && parts.length < 160; i++) { const a = Math.random() * 6.28, s = 20 + Math.random() * 50; parts.push({ kind, x, y, by, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (kind === 'smoke' ? 25 : 45), g: kind === 'smoke' ? -10 : kind === 'leaf' ? 70 : 150, r: Math.random() * 6, vr: Math.random() * 8 - 4, t: 0, life: .7 + Math.random() * .6, s: .7 + Math.random() * .7, c: any(kind === 'leaf' ? ['#8fae4a', '#6b8f3f', '#a9bd58'] : kind === 'star' ? ['#ffd75e', '#fff2b8', '#ff9d6e'] : kind === 'drop' ? ['#8fd0de', '#d6f2f4'] : kind === 'snow' ? ['#ffffff', '#e4eef6', '#cddfec'] : kind === 'fire' ? ['#ffb63d', '#ff8038', '#ffe48a'] : kind === 'food' ? ['#e2694b', '#f0b93c', '#8fae4a'] : ['#e9dcc0', '#d8c8a4']) }); } }
const starPath = (r) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .5 : r; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); };
function drawStar(x, y, r, rot = 0) { g.save(); g.translate(x, y); g.rotate(rot); starPath(r); g.lineJoin = 'round'; g.lineWidth = Math.max(2, r * .22); g.strokeStyle = '#2b211a'; g.stroke(); g.fillStyle = '#ffd04f'; g.fill(); g.restore(); }

// ---------- 互動 ----------
let shake = null, last = {};
const KNOCK = { cottage: ['誰呀？門沒鎖喔', '請進請進！', '叩叩叩'], tree: ['沙沙沙…', '有鳥飛走了'], rock: ['紋風不動', '石頭：…'], well: ['撲通！', '好深喔…'], shrine: ['叮—— 許個願吧'], sign: ['今日特價：南瓜湯'], boat: ['搖啊搖～'], bed: ['好軟！'], stove: ['咕嚕咕嚕'], barrel: ['咚咚，空的'], stall: ['新鮮的喔！'], table: ['該吃飯了'],
  snowman: ['你好呀，冷不冷？', '別拿走我的胡蘿蔔'], sleigh: ['叮叮噹～', '禮物都裝好囉'], xtree: ['亮晶晶！', '星星掛在最上面'], belltower: ['噹—— 噹——'], fire: ['劈啪劈啪', '好溫暖…'] };
const SOUND = { bush: 'leaf', tree: 'leaf', fence: 'wood', barrel: 'wood', box: 'wood', stall: 'wood', sign: 'wood', table: 'wood', chair: 'wood', post: 'wood', bed: 'leaf', cottage: 'wood', stove: 'wood', boat: 'water', well: 'water', shrine: 'bell', snowman: 'snow', sleigh: 'bell', xtree: 'bell', belltower: 'gong', fire: 'fire' };
const DUST = { bush: 'leaf', tree: 'leaf', fence: 'leaf', stall: 'food', well: 'drop', boat: 'drop', shrine: 'star', stove: 'smoke', cottage: 'smoke', snowman: 'snow', sleigh: 'star', xtree: 'star', belltower: 'star', fire: 'fire' };
function tapPerson(k) {
  k.spin = calm ? 0 : 1; k.jump = 1; const top = k.y - k.c.h - 4, b = by(k);
  if (k.target && !k.found) return foundOne(k);
  if (k.c.item) { SFX.wood(); burst('dust', k.x, k.y, b, 5); const t = ITEMS.find(t => t[0] === k.c.name); return say(k.target ? '這個已經找到了' : k.fake ? any(['顏色不對喔', `這不是${k.fake}`]) : any([`是${t[1]}，這次不用找`, '這次不用找它']), k.x, top, b, k); }
  if (k.target) { SFX.talk(); return say(any(['被你找到啦！', '下次我會躲更好', '其他人找到了嗎？']), k.x, top, b, k); }
  SFX.talk(); say(k.fake ? any([`我不是${k.fake}喔`, `${k.fake}？認錯人了吧`, '看清楚啦，不是我']) : any(k.dip ? ['呼…好舒服', '泡到不想回家了', '水溫剛剛好'] : TALK[k.c.name.replace(/F$/, '')]), k.x, top, b, k);
}
function showCard(key, title, text) { $('toast').classList.remove('on'); const f = $('found'); f.hidden = true; void f.offsetWidth; portrait(f.querySelector('canvas'), key); put(f.querySelector('b'), title); put(f.querySelector('small'), text); f.hidden = false; clearTimeout(showCard.h); showCard.h = setTimeout(() => f.hidden = true, 2600); }
function foundOne(k) {
  k.found = true; k.foundAt = T; SFX.find(); burst('star', k.x, k.y - 30, by(k), 22); rings.push({ x: k.x, y: k.y - k.c.h / 2, by: by(k), t: 0, r: 60 }); refresh();
  showCard(k.key, `找到${k.name}了！`, k.c.item ? `原來掉在${k.area}` : `「${TALK[k.key][0]}」`); check();
}
function popStar(s) { if (s.pop) return; s.pop = { t: 0 }; SFX.star(); burst('star', s.x, s.y, s.p.room ? 560 : s.p.y, 12); }
function check() { snap(); if (!won && targets.every(t => t.found) && stars.every(s => s.found)) { won = true; setTimeout(finish, 1500); } }
function tapPiece(p) {
  if (shake?.prop) shake.prop.dx = 0;
  shake = p.prop ? { prop: p, t: 0 } : { id: p.id, t: 0 }; const [a, b, c, d] = p.box, x = (a + c) / 2, by = p.room ? 560 : p.y; const dust = DUST[p.kind] || 'dust', white = S.snow && !p.room && ['leaf', 'dust'].includes(dust) && p.kind !== 'sign', words = S.knock?.[p.kind] || KNOCK[p.kind]; (SFX[SOUND[p.kind] || 'stone'])(); burst(white ? 'snow' : dust, x, lerp(b, d, .35), by, p.kind === 'tree' ? 16 : 9);
  const s = stars.find(s => s.p === p && !s.pop); if (s) return popStar(s); if (words?.length && Math.random() < .6) say(any(words), x, b - 2, by, p);
}
function setSpot(i, open) { if (spotTo[i] === +open) return; spotTo[i] = +open; const m = SITES[i].mode, b = SITES[i].p.box, x = (b[0] + b[2]) / 2; SFX[m === 'rock' ? 'stone' : m === 'tree' ? 'leaf' : 'door'](); if (open) burst(S.snow ? 'snow' : m === 'tree' ? 'leaf' : 'dust', m === 'tree' ? 100 : x, m === 'tree' ? 350 : S.snow ? b[1] + 30 : b[3] - 20, SITES[i].p.y, 12); snap(); }
function setDoor(i, open, quiet) { if (doorTo[i] === +open) return; doorTo[i] = +open; if (!quiet) SFX.door(); refresh(); }
const roomOpen = i => doors[i] > .6, floorAt = (x, y) => D.panels.findIndex(p => inPoly(p, x, y));
function hit(x, y, r) { // 找最接近手指的東西；人優先
  const f = floorAt(x, y), open = f >= 0 && doorTo[f], top = propAt(x, y), at = top || PIECE[idAt(x, y)]; if (at && stars.some(s => s.p === at && !s.pop)) r = 1; /* 藏星星的東西優先，旁邊的人不搶點擊 */ let best = null, bd = 1e9; const list = people.filter(k => Math.abs(k.x - x) < 60 && y > k.y - 80 && y < k.y + 16 && (!k.room || doorTo[k.floor]) && (!k.site || spotTo[k.site - 1])).sort((a, b) => (grp(a) !== 'o') - (grp(b) !== 'o') || b.y - a.y);
  for (const k of list) for (let q = 0; q <= r; q += r / 3) { let ok = false; for (let a = 0; a < (q ? 10 : 1); a++) { const X = x + Math.cos(a * .628) * q, Y = y + Math.sin(a * .628) * q; if (solid(k, X, Y) && shown(k, X, Y) && (grp(k) !== 'o' || !propAt(X, Y, k.y))) { ok = true; break; } } if (ok) { const d = q - (k.target && !k.found ? .5 : 0); if (d < bd) { bd = d; best = k; } break; } }
  if (best) return { k: best }; if (top && shown(top, x, y)) return { p: top }; const id = idAt(x, y), si = siteOf(PIECE[id]); if (si >= 0) return SITE[(y | 0) * SW + (x | 0)] === si + 1 && spotTo[si] ? { floor: 9 } : { site: si }; if (f >= 0 && !open && (id >= 100)) return { door: f }; const p = PIECE[id]; if (p) return p.kind === 'house' || id === D.house ? { house: true } : { p }; if (f >= 0) return { floor: f }; return { ground: true };
}
function tap(sx, sy) {
  const [x, y] = toSc(sx, sy); nTap++;
  for (const s of stars) if (s.pop && !s.found) { const [a, b] = toScr(s.x, s.y - 20, s.p.y); if (Math.hypot(a - sx, b - sy) < 40) { s.pop.t = Math.max(s.pop.t, .8); return; } }
  const h = hit(x, y, clamp(16 / Z, 5, 16));
  if (h.k) return tapPerson(h.k); if (h.door != null) { setDoor(h.door, true); return; } if (h.site != null) return setSpot(h.site, !spotTo[h.site]); if (h.p) return tapPiece(h.p);
  if (h.house) { SFX.wood(); burst('dust', x, y, 560, 6); const all = doorTo.every(d => d); [0, 1, 2, 3].forEach(i => setTimeout(() => setDoor(i, !all, i), i * 130)); return; }
  if (h.floor != null) { const [fx, fy, fr] = S.fire; if (Math.hypot(x - fx, y - fy) < fr) { burst('fire', x, y, 560, 8); SFX.fire(); say('劈啪劈啪', fx, fy - 28, 560, 'fire'); } else { SFX.tick(); burst('dust', x, y, h.floor === 9 ? y : 560, 4); } return; }
  if (WTR[(y | 0) * SW + (x | 0)]) { SFX.water(); burst('drop', x, y, y, 8); rings.push({ x, y, by: y, t: 0, r: 26, w: 1 }); if (!S.fish) { if (Math.random() < .5) say(any(['好溫暖的水', '咕嚕咕嚕']), x, y - 14, y, 'bath'); return; } if (Math.random() < .5) parts.push({ kind: 'fish', x, y, by: y, vx: Math.random() < .5 ? 34 : -34, vy: -105, g: 210, r: 0, vr: 0, t: 0, life: 1, s: 1 }); return; }
  if (AREAS.some(a => a.ice && inPoly(a.p, x, y))) { tone(1500, .12, 'sine', .06, 0, 900); burst('snow', x, y, y, 5); if (Math.random() < .3) say(any(['好滑！', '冰好厚，放心']), x, y - 8, y, 'ice'); return; }
  if (S.snow) SFX.snow(); else SFX.tick(); burst(y > 540 && y < 800 && x > 280 && x < 1000 ? 'dust' : S.ground, x, y, y, S.snow ? 7 : 4);
}

// ---------- 介面 ----------
let starPic; const sheets = []; // 兩張角色圖集：森林、聖誕（手機上是縮小的）
const paints = new Map(), painted = (cv, f) => { for (const c of paints.keys()) if (c.away && !c.isConnected) paints.delete(c); else c.away = !c.isConnected; paints.set(cv, f); f(); }; // 小圖怎麼畫的：手機清掉畫布時照著重畫
function portrait(cv, key, round) { painted(cv, () => face(cv, key, round)); }
function face(cv, key, round) { const c = CH[key], sheet = sheets[c.s | 0]; if (!sheet) return; const q = sheet.width / (c.s ? SNOW : DATA).atlas[0], k = cv.getContext('2d'), [x, y, w, h] = c.uv, W = cv.width, H = cv.height; k.clearRect(0, 0, W, H); if (c.item) { const s = Math.min(W * (round ? .7 : .82) / w, H * (round ? .7 : .72) / h); k.drawImage(sheet, x * q, y * q, w * q, h * q, (W - w * s) / 2, round ? (H - h * s) / 2 : H * .96 - h * s, w * s, h * s); return; } if (round) { const s = W * .98 / Math.max(w * .9, 240); k.drawImage(sheet, x * q, y * q, w * q, h * q, (W - w * s) / 2 + (key.endsWith('ju') ? -W * .04 : 0), W * .08, w * s, h * s); } else { const s = Math.min(W / w, H / h) * .96; k.drawImage(sheet, x * q, y * q, w * q, h * q, (W - w * s) / 2, H - h * s, w * s, h * s); } }
const mkc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
// 文字：用寫好的手寫字圖片排出來，真正的文字留給朗讀軟體；圖片沒載到就顯示一般字體
const KEYS = Object.keys(TEXT.map).sort((a, b) => b.length - a.length); let inked = false;
function put(el, text, big) {
  el.dataset.say = text; if (!inked) { el.textContent = text; return el; } el.textContent = ''; const vh = document.createElement('span'); vh.className = 'vh'; vh.textContent = text; el.append(vh);
  const W = TEXT.w; for (let i = 0; i < text.length;) {
    if (i) el.append('\u200b'); // 只在兩段之間可以換行
    const k = big ? '*' + text : KEYS.find(k => text.startsWith(k, i)), s = document.createElement('u'); s.setAttribute('aria-hidden', 'true');
    if (!k) { s.className = /\s/.test(text[i]) ? 'gap' : 'raw'; s.textContent = text[i++]; el.append(s); continue; }
    const [x, y, w, h, m, p] = TEXT.map[k], H = TEXT.h[p], e = v => (v / m).toFixed(4) + 'em'; s.className = 't'; s.style.cssText = `-webkit-mask-image:var(--ink${p});mask-image:var(--ink${p});width:${e(w)};height:${e(h)};-webkit-mask-size:${e(W)} ${e(H)};mask-size:${e(W)} ${e(H)};-webkit-mask-position:${e(-x)} ${e(-y)};mask-position:${e(-x)} ${e(-y)}`; el.append(s); i += big ? text.length : k.length;
  } return el;
}
async function loadInk() { // 先載文字圖，標題才不會閃一下別的字體
  try { const us = await Promise.all(TEXT.h.map(async (_, i) => { const r = await fetch(`img/text-${i}.webp`); if (!r.ok) throw 0; return URL.createObjectURL(await r.blob()); })), im = new Image(); im.src = us[0]; await im.decode(); us.forEach((u, i) => document.documentElement.style.setProperty('--ink' + i, `url(${u})`)); inked = true; } catch { /* 用一般字體 */ }
  document.querySelectorAll('[data-t]').forEach(e => put(e, e.textContent, e.tagName === 'H1')); document.querySelectorAll('[data-say]:not([data-t])').forEach(e => put(e, e.dataset.say)); document.body.classList.remove('wait');
}
let toastH; function toast(t) { const e = $('toast'); put(e, t); e.classList.add('on'); clearTimeout(toastH); toastH = setTimeout(() => e.classList.remove('on'), 2600); }
function buildList() {
  const L = $('list'); L.textContent = ''; TARGETS.forEach(([key, name, tip], i) => { const b = document.createElement('button'), c = mkc(120, 120); portrait(c, key, true); b.append(c, put(document.createElement('span'), name)); b.onclick = () => { const t = targets[i]; if (t.found) { if (t.room) setDoor(t.floor, true); if (t.site) setSpot(t.site - 1, true); glide(t.x, t.y - 30, Math.max(Z, 2)); } else showCard(key, name, tip); }; L.append(b); });
  const b = document.createElement('button'), c = mkc(120, 120), k = c.getContext('2d'); b.className = 'star'; painted(c, () => { k.setTransform(1, 0, 0, 1, 60, 64); k.clearRect(-60, -64, 120, 120); k.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? 21 : 42; k.lineTo(Math.cos(a) * q, Math.sin(a) * q); } k.closePath(); k.lineJoin = 'round'; k.lineWidth = 9; k.strokeStyle = '#2b211a'; k.stroke(); k.fillStyle = '#ffd04f'; k.fill(); }); starPic = c; const s = document.createElement('span'); b.append(c, s); b.onclick = () => toast('星星藏在樹叢、木桶、攤位這些東西裡，會偶爾閃一下'); L.append(b);
  const F = $('floors'); if (F.children.length < 2) FLOORS.forEach((n, i) => { const b = document.createElement('button'); put(b, n); b.onclick = () => { const o = !doorTo[i]; setDoor(i, o); if (o) glide(790, [205, 300, 400, 505][i], Math.max(Z, Math.min(2.6, vw / 280)), 600); }; F.append(b); });
}
function refresh() { [...$('list').children].forEach((b, i) => { if (i < TARGETS.length) { b.classList.toggle('ok', !!targets[i]?.found); b.setAttribute('aria-label', TARGETS[i][1] + (targets[i]?.found ? '，找到了' : '，還沒找到')); } else { const n = stars.filter(s => s.found).length; put(b.lastChild, `${n} / ${stars.length}`); b.classList.toggle('ok', n === stars.length); } }); [...$('floors').querySelectorAll('button')].forEach((b, i) => { b.classList.toggle('on', !!doorTo[i]); b.setAttribute('aria-pressed', !!doorTo[i]); }); $('hint').disabled = won; }
const BEST = 'seek-village-best3', done = id => ['seek-village-best3', 'seek-village-best2', 'seek-village-best'].some(k => store.get(k, {})[id] != null), openLv = i => !i || done(LEVELS[i].id) || done(LEVELS[i - 1].id); // 過了上一關就開下一關；舊版的紀錄也算
const ICO = ['<circle cx="12" cy="12" r="4.500"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>', '<path d="M3 18h18M6 18a6 6 0 0 1 12 0M12 5v3M4 10l2 2M20 10l-2 2"/>', '<path d="M15 3a9 9 0 1 0 6 13A8 8 0 0 1 15 3z"/>', '<path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3M12 14.500v2"/>'];
function menu() {
  mode = 'menu'; document.body.dataset.mode = 'menu'; pads(); $('win').hidden = $('found').hidden = $('brief').hidden = true; clearSays(); setup(LEVELS.findIndex(l => SCENES[l.sc] === S), Math.random() * 1e9 | 0); buildList(); $('cast').textContent = ''; for (const [q, n] of TARGETS) { const f = document.createElement('div'), c = mkc(200, 220); portrait(c, q); f.append(c, put(document.createElement('span'), n)); $('cast').append(f); } const best = store.get(BEST, {}); const L = $('levels'); L.textContent = ''; goal = null; Z = Math.max(zmin(), 1.35); cam.x = 380; cam.y = 200; keep();
  SCENES.forEach((s, si) => { const col = document.createElement('section'); col.append(put(document.createElement('h3'), s.name)); LEVELS.forEach((l, i) => { if (l.sc !== si) return; const b = document.createElement('button'), ok = openLv(i); b.className = 'tod' + l.tod + (ok ? '' : ' lock'); b.innerHTML = `<svg viewBox="0 0 24 24">${ICO[ok ? l.tod : 3]}</svg><span><b></b><small></small></span><i class="no"></i>`; put(b.querySelector('.no'), String(i + 1)); put(b.querySelector('b'), l.short); put(b.querySelector('small'), !ok ? '還沒開' : best[l.id] ? '最快 ' + fmt(best[l.id]) : `要找 ${l.cast[0] + l.cast[2]} 個`); b.onclick = () => { if (ok) return play(i); SFX.wood(); toast(`先過${LEVELS[i - 1].name}，這關就會打開`); }; b.setAttribute('aria-disabled', !ok); if (!LITE) b.onmouseenter = b.onfocus = () => { if (s === S) tod = l.tod; }; col.append(b); }); L.append(col); }); snap();
}
function fresh(l) { const old = new Set(TARGETS.map(t => t[0])); let sd; for (let i = 0; i < 40; i++) { sd = Math.random() * 1e9 | 0; if (!pickCast(sd, l).some(t => old.has(t[0]))) break; } return sd; } // 盡量不跟上一局找一樣的人
function brief() { const C = $('bcast'); C.textContent = ''; C.style.gridTemplateColumns = `repeat(${TARGETS.length},minmax(0,1fr))`; for (const [k, n] of TARGETS) { const f = document.createElement('div'), c = mkc(200, 220); portrait(c, k); f.append(c, put(document.createElement('span'), n)); C.append(f); } $('brief').hidden = false; $('go').focus({ preventScroll: true }); } // 開局先看清楚要找誰，按了才開始計時
let trip = 0;
async function travel(sc, to) { // 換場景：第一次要下載圖片
  if (SCENES[sc] === S && ready) return true; if (trip) return false; trip = 1; const bar = $('trip').querySelector('i'); put($('trip').querySelector('span'), `正在前往${SCENES[sc].name}…`); bar.style.transform = 'scaleX(0)'; $('trip').hidden = false; clearSays();
  try { await loadScene(sc, p => bar.style.transform = `scaleX(${p})`, to); return true; } catch (e) { console.error(e); toast('圖片沒有載入成功，再按一次試試'); return false; } finally { trip = 0; $('trip').hidden = true; }
}
async function play(i, sd, back) { if (!await travel(LEVELS[i].sc, LEVELS[i].tod)) return; sd ??= fresh(i); SFX.tick(); setup(i, sd); buildList(); mode = 'play'; document.body.dataset.mode = 'play'; $('win').hidden = $('found').hidden = true; if (back) { time = back.time || 0; hints = back.hints || 0; targets.forEach((t, j) => { if (back.t?.[j]) { t.found = true; t.foundAt = -9; } }); stars.forEach((s, j) => { if (back.s?.[j]) s.found = true, s.pop = { t: 9 }; }); doorTo = back.d || doorTo; spotTo = back.p || spotTo; } refresh(); pads(); Z = zmin(); cam.x = (SW - vw / Z) / 2; cam.y = 0; keep(); glide(690, 640, vw < 760 ? 1.55 : Math.max(1.9, zmin() * 1.7), 1500); $('brief').hidden = true; if (!back) brief(); check(); world.focus({ preventScroll: true }); }
const fmt = s => `${s / 60 | 0}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function finish() {
  if (mode !== 'play') return; SFX.win(); $('found').hidden = true; const sc = time + hints * 30, l = LEVELS[lv], n = sc < l.time[0] ? 3 : sc < l.time[1] ? 2 : 1, best = store.get(BEST, {}), was = openLv(lv + 1 < 6 ? lv + 1 : 0), rec = !best[l.id] || time < best[l.id]; if (rec) { best[l.id] = Math.floor(time); store.set(BEST, best); }
  put($('wtitle'), '全部找到了！'); $('wcast').textContent = ''; TARGETS.forEach(([k]) => { const c = mkc(200, 220); portrait(c, k); $('wcast').append(c); });
  $('wstars').innerHTML = [0, 1, 2].map(i => `<svg viewBox="0 0 40 40" class="${i < n ? 'on' : ''}"><path d="M20 4l5 10.500 11.500 1.500-8.500 8 2.200 11.500L20 30l-10.200 5.500L12 24 3.500 16 15 14.500z"/></svg>`).join(''); $('wstars').setAttribute('aria-label', `${n} 顆星`);
  put($('wtext'), `${l.name}　${fmt(time)}` + (hints ? `　用了 ${hints} 次提示` : '') + (rec ? '　新紀錄！' : '') + (was ? '' : `　打開了${LEVELS[lv + 1].name}！`)); put($('next'), lv < 5 ? `前往${LEVELS[lv + 1].name}` : '回到第一關'); prefetch(LEVELS[(lv + 1) % 6].sc); $('win').hidden = false; $('next').focus();
}
function hint() {
  const t = targets.find(t => !t.found), s = stars.find(s => !s.pop); if (!t && !s) return; hints++; SFX.bell(); let x, y, b;
  if (t) { b = by(t); if (t.room) setDoor(t.floor, true); if (t.site) setSpot(t.site - 1, true); x = t.x; y = t.y - t.c.h / 2; toast(`${t.name}就在圈圈裡`); } else { b = s.p.room ? 560 : s.p.y; if (s.p.room) setDoor(floorAt(s.x, s.y), true); x = s.x; y = s.y; toast('圈圈裡藏著一顆星星'); }
  const a = Math.random() * 6.28; rings.push({ x: x + Math.cos(a) * 50, y: y + Math.sin(a) * 32, by: b, t: 0, r: 92, hint: 1 }); glide(x, y, Math.max(Z, 1.9));
}
$('go').onclick = () => { SFX.tick(); $('brief').hidden = true; toast(S.tapHint); }; $('hint').onclick = hint; $('home').onclick = () => { SFX.tick(); menu(); }; $('zin').onclick = () => glide(cam.x + vw / Z / 2, cam.y + vh / Z / 2, Z * 1.45, 300); $('zout').onclick = () => glide(cam.x + vw / Z / 2, cam.y + vh / Z / 2, Z / 1.45, 300);
$('tod').onclick = () => { tod = (tod + 1) % 3; SFX.bell(); }; $('mute').onclick = () => { muted = !muted; store.set('seek-mute', muted); $('mute').classList.toggle('off', muted); SFX.tick(); }; $('mute').classList.toggle('off', muted); $('found').onclick = () => $('found').hidden = true;
$('next').onclick = () => play((lv + 1) % 6); $('again').onclick = () => play(lv); $('whome').onclick = menu;

// ---------- 小地圖 ----------
const mini = $('map').firstElementChild, mg = mini.getContext('2d'); let mimg = [];
mini.onpointerdown = e => { const r = mini.getBoundingClientRect(); glide((e.clientX - r.left) / r.width * SW, (e.clientY - r.top) / r.height * SH); };
function drawMini() { const k = 360 / SW; mg.globalAlpha = 1; mg.drawImage(mimg[0], 0, 0); const n = clamp(todNow - 1, 0, 1); if (n) { mg.globalAlpha = n; mg.drawImage(mimg[1], 0, 0); mg.globalAlpha = 1; } mg.lineWidth = 5; mg.strokeStyle = '#2b211a'; mg.strokeRect(cam.x * k, cam.y * k, vw / Z * k, vh / Z * k); mg.lineWidth = 2.5; mg.strokeStyle = '#fff3cf'; mg.strokeRect(cam.x * k, cam.y * k, vw / Z * k, vh / Z * k); for (const t of targets) if (t.found) { mg.fillStyle = '#f0b93c'; mg.strokeStyle = '#2b211a'; mg.beginPath(); mg.arc(t.x * k, t.y * k, 7, 0, 7); mg.fill(); mg.stroke(); } }

// ---------- 輸入 ----------
const ptr = new Map(); let drag = null, pinch = null, hover = 0;
world.addEventListener('pointerdown', e => { if (mode !== 'play') return; try { world.setPointerCapture(e.pointerId); } catch { } ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); goal = null; vel.x = vel.y = 0; aim(e); if (ptr.size === 1) drag = { x: e.clientX, y: e.clientY, moved: false, t: performance.now() }; else { const [a, b] = [...ptr.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: Z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; drag = null; } });
const aim = e => { mouse.x = e.clientX / vw; mouse.y = e.clientY / vh; mouse.on = true; };
world.addEventListener('pointermove', e => {
  aim(e); const p = ptr.get(e.pointerId); if (!p) { if (mode === 'play' && e.pointerType === 'mouse') { const [x, y] = toSc(e.clientX, e.clientY), h = hit(x, y, 3); hover = h.p ? h.p.id || 0 : h.site != null && !spotTo[h.site] ? SITES[h.site].p.id : 0; world.classList.toggle('tap', !h.ground && h.floor == null); } return; }
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (pinch && ptr.size > 1) { const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; cam.x -= (mx - pinch.mx) / Z; cam.y -= (my - pinch.my) / Z; pinch.mx = mx; pinch.my = my; zoomAt(mx, my, pinch.z * d / Math.max(10, pinch.d)); }
  else if (drag) { if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) { drag.moved = true; world.classList.add('drag'); } if (drag.moved) { cam.x -= dx / Z; cam.y -= dy / Z; keep(); const n = performance.now(), dt = Math.max(8, n - drag.t); drag.t = n; vel.x = lerp(vel.x, -dx / dt, .5); vel.y = lerp(vel.y, -dy / dt, .5); } }
});
function up(e) { if (!ptr.delete(e.pointerId)) return; world.classList.remove('drag'); if (drag && !drag.moved && e.type === 'pointerup') tap(e.clientX, e.clientY); else if (drag && performance.now() - drag.t > 80) vel.x = vel.y = 0; if (ptr.size < 2) pinch = null; drag = null; }
world.addEventListener('pointerup', up); world.addEventListener('pointercancel', up); world.addEventListener('pointerleave', () => { hover = 0; });
world.addEventListener('wheel', e => { if (mode !== 'play') return; e.preventDefault(); goal = null; zoomAt(e.clientX, e.clientY, Z * Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? .01 : .0022))); }, { passive: false });
world.addEventListener('keydown', e => { if (mode !== 'play') return; const s = 90 / Z, m = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key]; const cx = cam.x + vw / Z / 2, cy = cam.y + vh / Z / 2; if (m) { e.preventDefault(); glide(cx + m[0], cy + m[1], Z, 160); } else if (e.key === '+' || e.key === '=') $('zin').click(); else if (e.key === '-') $('zout').click(); });
new ResizeObserver(() => { if (mode !== 'load') size(); }).observe(world); // iPhone 全螢幕時 innerHeight 會慢半拍，直接看畫布大小

// ---------- 主迴圈 ----------
const AMB = [[1, 1, 1], [1.06, .90, .78], [.54, .54, .84]], flies = Array.from({ length: 26 }, (_, i) => ({ x: (i * 337) % SW, y: 380 + (i * 191) % 560, p: i * 1.7 }));
let prev = 0, slow = 0, frames = 0, miniT = 0;
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - prev) / 1000; prev = now; if (mode === 'load' || busy || document.hidden || raw > 1) return; const dt = Math.min(raw, .05); T += dt; frames++;
  slow = lerp(slow, raw, .04); if (frames > 150 && slow > .045 && cap > 1.5 && dpr > 1.5) { cap = dpr > 2 ? 2 : 1.5; slow = 0; frames = 0; size(); } // 真的很卡才降，而且不低於 1.5 倍
  if (mode === 'play' && !won && $('win').hidden && $('brief').hidden) time += dt;
  if (mode === 'menu' && !calm) { cam.x = 330 + Math.sin(T * .06) * 130; cam.y = 180 + Math.cos(T * .05) * 80; keep(); }
  if (goal) { goal.t = Math.min(1, goal.t + dt * 1000 / goal.ms); const e = ease(goal.t); Z = Math.exp(lerp(goal.a[2], goal.b[2], e)); cam.x = lerp(goal.a[0], goal.b[0], e) - vw / Z / 2; cam.y = lerp(goal.a[1], goal.b[1], e) - vh / Z / 2; keep(); if (goal.t === 1) goal = null; }
  else if (!drag && !pinch && (Math.abs(vel.x) + Math.abs(vel.y) > .01)) { cam.x += vel.x * dt * 1000 / Z; cam.y += vel.y * dt * 1000 / Z; const f = Math.exp(-dt * 5); vel.x *= f; vel.y *= f; keep(); }
  // 前後層位移：跟著鏡頭位置，再加一點游標
  if (!calm) { const cx = (cam.x + vw / Z / 2 - SW / 2) / SW, cy = (cam.y + vh / Z / 2 - SH / 2) / SH, k = 1 - Math.exp(-dt * 5); tilt.x = lerp(tilt.x, -cx * 34 - (mouse.x - .5) * 8, k); tilt.y = lerp(tilt.y, -cy * 16 - (mouse.y - .5) * 4, k); }
  if (tod !== todIn) tones(tod); todNow += clamp(todIn - todNow, -dt * 1.6, dt * 1.6); if (LITE && todNow === tod) trim(); doors = doors.map((d, i) => d + clamp(doorTo[i] - d, -dt * 1.7, dt * 1.7));
  spots = spots.map((d, i) => d + clamp(spotTo[i] - d, -dt * 1.5, dt * 1.5));
  const [mx, my] = toSc(mouse.x * vw, mouse.y * vh); mouse.sx = lerp(mouse.sx, mx, 1 - Math.exp(-dt * 12)); mouse.sy = lerp(mouse.sy, my, 1 - Math.exp(-dt * 12));
  for (const k of people) { k.sy = calm || k.c.item ? 1 : 1 + Math.sin(T * 2.2 + k.ph) * .012; k.sx = 1; if (k.spin > 0) { k.spin = Math.max(0, k.spin - dt * 1.7); k.sx = Math.cos((1 - ease(1 - k.spin)) * Math.PI * 2); if (Math.abs(k.sx) < .06) k.sx = .06; } if (k.jump > 0) { k.jump = Math.max(0, k.jump - dt * 2.4); k.hop = Math.sin(k.jump * Math.PI) * 13; } else k.hop = 0; if (!calm && !k.c.item && !k.jump && Math.random() < dt * .02) k.jump = .7; }
  if (shake) { shake.t += dt; if (shake.prop) shake.prop.dx = shake.t > .7 ? 0 : Math.sin(shake.t * 26) * 2.4 * (1 - shake.t / .7); if (shake.t > .7) shake = null; }
  const p = shake && !shake.prop && PIECE[shake.id], n = clamp(todNow - 1, 0, 1), a = Math.min(1, todNow), amb = AMB[0].map((v, i) => lerp(lerp(v, AMB[1][i], a), AMB[2][i], n));
  Render.draw({ view: [cam.x, cam.y, vw / Z, vh / Z], off: off(), ptr: [mouse.sx, mouse.sy], amb, lit: lerp(a * .4, .8, n), glow: n * (mouse.on ? .55 : 0), night: lerp(a * .2, 1, n), t: calm ? 0 : T, shake: p ? [p.id, Math.sin(shake.t * 26) * 3.4 * (1 - shake.t / .7), p.kind === 'tree' ? p.box[3] : p.y, p.box[3] - p.box[1]] : [0, 0, 0, 1], hover, doors, spots, lids: SITES.map(s => s.p.id), modes: SITES.map(s => s.mode), sprites: drawn });
  overlay(dt, n); if (mode === 'play') { const c = fmt(time); if (last.c !== c) put($('clock'), last.c = c); if ((miniT += dt) > .06) { miniT = 0; drawMini(); } }
}
function overlay(dt, n) {
  g.setTransform(fdpr, 0, 0, fdpr, 0, 0); g.clearRect(0, 0, vw, vh); if (n > .05 && S.flies) for (const f of flies) { const [x, y] = toScr(f.x + Math.sin(T * .5 + f.p) * 26, f.y + Math.cos(T * .4 + f.p * 2) * 14, f.y), a = n * (.5 + .5 * Math.sin(T * 1.8 + f.p * 3)); if (x < 0 || y < 0 || x > vw || y > vh) continue; g.globalAlpha = a * .3; g.fillStyle = '#ffe48a'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.globalAlpha = a; g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill(); } g.globalAlpha = 1;
  if (S.steam && !calm) for (const [i, [sx, sy]] of S.steam.entries()) for (let j = 0; j < 3; j++) { const t = (T * .16 + i * .37 + j / 3) % 1, [x, y] = toScr(sx + Math.sin(t * 5 + i * 2) * 9, sy - t * 62, 900), r = (9 + t * 20) * Z; g.globalAlpha = Math.sin(t * Math.PI) * .2; const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, '#fff'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); } g.globalAlpha = 1;
  bulbs.forEach(([bx, by0, w], i) => { const hide = w >= 0 ? doors[w] : w < -1 ? spots[-w - 2] : 0; if (hide > .15) return; const [x, y] = toScr(bx, by0, w < -1 ? 300 : 560); if (x < 0 || y < 0 || x > vw || y > vh) return; const tw = calm ? .7 : .5 + .5 * Math.sin(T * 2.6 + i * 2.1), a = tw * lerp(.55, 1, Math.min(1, todNow)); g.fillStyle = ['#ffd257', '#ff7d5c', '#a6e87f', '#86d2ff'][i % 4]; g.globalAlpha = a * lerp(.16, .34, n); g.beginPath(); g.arc(x, y, 5.5 * Z, 0, 7); g.fill(); g.globalAlpha = a; g.beginPath(); g.arc(x, y, 1.5 * Z, 0, 7); g.fill(); }); g.globalAlpha = 1;
  if (n > .05) for (const k of people) if (k.c.name === 'lantern' && (!k.room || roomOpen(k.floor)) && (!k.site || spots[k.site - 1] > .6)) { const [x, y] = toScr(k.x + (k.flip ? -1 : 1) * k.c.w * .33, k.y - k.c.h * 0.27 - k.hop, by(k)), r = 60 * Z, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(255,196,96,${.5 * n})`); q.addColorStop(1, 'rgba(255,170,70,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
  if (mode === 'play') {
    for (const s of stars) { const by = s.p.room ? 560 : s.p.y; if (!s.pop) { if (s.p.room && !roomOpen(floorAt(s.x, s.y))) continue; const c = (T + s.ph) % 5; if (c < .9) { const [x, y] = toScr(s.x + 6, s.y - 4, by), r = Math.sin(c / .9 * Math.PI) * 9; g.save(); g.translate(x, y); g.rotate(c); g.fillStyle = '#fff6cf'; g.strokeStyle = '#2b211a'; g.lineWidth = 1.5; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = i % 2 ? r * .28 : r; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.stroke(); g.fill(); g.restore(); } continue; }
      if (s.found) continue; s.pop.t += dt; const t = s.pop.t, u = Math.min(1, t / .45), [x, y] = toScr(s.x, s.y - 34 * ease(u), by); if (t < .9) drawStar(x, y, 15 * ease(u) + 2, Math.sin(t * 5) * .25); else { const r = $('list').lastChild.getBoundingClientRect(), v = Math.min(1, (t - .9) / .55), e = v * v; drawStar(lerp(x, r.left + r.width / 2, e), lerp(y, r.top + 28, e) - Math.sin(v * Math.PI) * 40, 17, v * 5); if (v === 1) { s.found = true; SFX.tick(); refresh(); check(); } } }
    for (const k of targets) if (k.found && (!k.room || roomOpen(k.floor)) && (!k.site || spots[k.site - 1] > .6)) { const [x, y] = toScr(k.x, k.y - k.c.h - 9 - k.hop, by(k)); drawStar(x, y + Math.sin(T * 3 + k.i) * 2, 7); }
  }
  if (S.snow) { g.fillStyle = '#fff'; g.strokeStyle = 'rgba(92,116,140,.45)'; g.lineWidth = 1; const m = vw < 760 ? 46 : 80; for (let i = 0; i < m; i++) { const d = .5 + (i * 7 % 10) / 10, t = calm ? 0 : T, x = ((i * 137.5 + Math.sin(t * .7 + i) * 16 - cam.x * Z * d * .35 + t * 7) % (vw + 20) + vw + 20) % (vw + 20) - 10, y = ((i * 89.3 + t * 32 * d - cam.y * Z * d * .35) % (vh + 20) + vh + 20) % (vh + 20) - 10; g.globalAlpha = .45 + d * .3; g.beginPath(); g.arc(x, y, 1.1 + d * 1.7, 0, 7); if (n < .6) g.stroke(); g.fill(); } g.globalAlpha = 1; }
  rings = rings.filter(r => (r.t += dt) < (r.hint ? 5 : .8)); for (const r of rings) { const [x, y] = toScr(r.x, r.y, r.by), life = r.hint ? 5 : .8, a = 1 - r.t / life; g.globalAlpha = Math.min(1, a * 3); const R = r.hint ? r.r * Z * (1 + .05 * Math.sin(r.t * 6)) : r.r * Z * (r.t / life); g.beginPath(); g.ellipse(x, y, R, R * (r.w ? .45 : 1), 0, 0, 7); if (r.hint) { g.setLineDash([14, 10]); g.lineDashOffset = -r.t * 30; } g.lineWidth = r.w ? 2 : 7; g.strokeStyle = r.w ? '#dff3f3' : '#2b211a'; g.stroke(); if (!r.w) { g.lineWidth = 3.5; g.strokeStyle = '#ffd04f'; g.stroke(); } g.setLineDash([]); } g.globalAlpha = 1;
  parts = parts.filter(q => (q.t += dt) < q.life); const z = Math.min(2.2, Z);
  for (const q of parts) { q.vy += q.g * dt; q.x += q.vx * dt * .6; q.y += q.vy * dt * .6; q.r += q.vr * dt; const [x, y] = toScr(q.x, q.y, q.by), s = q.s * z; g.save(); g.globalAlpha = Math.min(1, (q.life - q.t) * 3); g.translate(x, y); if (q.kind === 'fish') { g.scale(Math.sign(q.vx) * z, z); g.rotate(Math.atan2(q.vy, Math.abs(q.vx))); g.beginPath(); g.moveTo(9, 0); g.quadraticCurveTo(2, -7, -6, 0); g.lineTo(-12, -5); g.lineTo(-12, 5); g.lineTo(-6, 0); g.quadraticCurveTo(2, 7, 9, 0); g.fillStyle = '#e58a55'; } else { g.rotate(q.r); if (q.kind === 'star') { starPath(4.5 * s); } else { g.beginPath(); if (q.kind === 'leaf') g.ellipse(0, 0, 4.2 * s, 2.2 * s, 0, 0, 7); else g.arc(0, 0, (q.kind === 'smoke' ? 4 + q.t * 6 : 2.4) * s, 0, 7); } g.fillStyle = q.c; } g.lineWidth = 1.6; g.strokeStyle = '#2b211a'; g.stroke(); g.fill(); g.restore(); }
  for (const s of says) { s.t -= dt; const [x, y] = toScr(s.x, s.y, s.by); s.el.style.transform = `translate(${clamp(x - s.w / 2, 6, vw - s.w - 6)}px,${Math.max(6, y - s.h - 10)}px)`; if (s.t < 0) s.el.remove(); } says = says.filter(s => s.t >= 0);
}

// ---------- 啟動 ----------
const saved = () => mode === 'play' && !won ? { v: 8, lv, seed, time, hints, t: targets.map(t => !!t.found), s: stars.map(s => !!s.found), d: doorTo, p: spotTo } : {};
function snap() { if (!window.claude) store.set('seek-save', saved()); try { window.claude?.hot?.snapshot(saved); } catch { } } // 不在 claude.ai 時存在瀏覽器裡，下次打開接著玩
addEventListener('visibilitychange', () => { if (document.hidden && mode !== 'load') snap(); }); addEventListener('pagehide', () => { if (mode !== 'load') snap(); });
const FILES = ['scene.webp', 'night.webp', 'map.png', 'chars.webp', 'front.webp', 'spots.webp', 'props.webp', 'edge.webp'], packs = [], minis = [];
function fetchPack(sc) { // 下載一個場景的圖；失敗的下次重抓
  const p = packs[sc]; if (p) return p; const s = SCENES[sc], size = FILES.map(f => s.data.bytes[f]), sum = size.reduce((a, b) => a + b), got = FILES.map(() => 0), pack = packs[sc] = { watch: null };
  pack.blobs = Promise.all(FILES.map(async (f, i) => { const r = await fetch(s.dir + f); if (!r.ok) throw Error(f + ' ' + r.status); const parts = [], rd = r.body.getReader(); for (; ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got[i] += value.length; pack.watch?.(Math.min(1, got.reduce((a, b) => a + b) / sum)); } return new Blob(parts, { type: f.endsWith('png') ? 'image/png' : 'image/webp' }); }));
  pack.blobs.catch(() => { packs[sc] = null; }); return pack;
}
const prefetch = sc => { if (SCENES[sc] !== S) fetchPack(sc); };
// 省記憶體：0 電腦，1 手機和平板，2 上次被系統關掉過（圖再小一點）
const dead = store.get('seek-alive', 0), was = store.get('seek-lite', {}), LITE = (matchMedia('(pointer: coarse)').matches ? 1 : 0) + (dead || was.until > Date.now() ? 1 : 0);
if (dead) store.set('seek-lite', { until: Date.now() + 3 * 864e5 }); // 三天後再試一次比較清楚的版本
const alive = () => store.set('seek-alive', document.hidden ? 0 : 1); alive(); addEventListener('visibilitychange', alive); addEventListener('pageshow', alive); addEventListener('pagehide', () => store.set('seek-alive', 0)); // 正常離開會歸零；沒歸零就是玩到一半被關掉
const nap = ms => new Promise(r => setTimeout(r, ms)), peek = mkc(16, 16).getContext('2d', { willReadFrequently: true });
const empty = im => { try { peek.clearRect(0, 0, 16, 16); peek.drawImage(im, 0, 0, 16, 16); return !peek.getImageData(0, 0, 16, 16).data.some(v => v); } catch { return true; } }; // 整張都是空的＝被手機清掉了
const SIZE = [{}, { chars: .5, edge: .7 }, { scene: .7, night: .7, chars: .4, edge: .5, front: .7 }][LITE];
async function open1(blob, raw, k = 1) { // 解開一張圖，k 是縮小倍率
  const o = { colorSpaceConversion: 'none', premultiplyAlpha: raw ? 'none' : 'premultiply' }, im = await createImageBitmap(blob, o); if (k === 1) return im;
  const c = mkc(Math.round(im.width * k), Math.round(im.height * k)), g2 = c.getContext('2d'); g2.imageSmoothingQuality = 'high'; for (let n = 0; n < 8; n++) { g2.drawImage(im, 0, 0, c.width, c.height); if (raw || !empty(c)) break; await nap(250); } im.close?.(); return c;
}
const shut = im => { if (im.close) im.close(); else im.width = im.height = 0; };
// 白天圖和夜景圖：手機上只留現在要用的。黃昏只混一點點夜景，用一半大小就好
const held = [0, 0], needTone = t => LITE ? [t < 2 ? 1 : 0, [0, .5, 1][t]] : [1, 1]; let toning = 0;
async function setTone(i, k, blobs) { if (held[i] === k) return; const n = ['scene', 'night'][i]; if (!k) Render.put(n); else { const im = await open1(blobs[i], false, k * (SIZE[n] || 1)); Render.put(n, im); shut(im); } held[i] = k; }
async function tones(t) { // 換時間：先把要用的圖準備好，畫面才開始變
  if (toning || trip || !packs[SCENES.indexOf(S)]) return; toning = 1;
  try { const need = needTone(t), blobs = await packs[SCENES.indexOf(S)].blobs; for (const i of [0, 1]) if (held[i] < need[i]) await setTone(i, need[i], blobs); todIn = t; } catch (e) { console.error(e); tod = todIn; } finally { toning = 0; }
}
async function trim() { // 變完了，放掉用不到的
  const need = needTone(todIn); if (toning || trip || (held[0] <= need[0] && held[1] <= need[1])) return; toning = 1;
  try { const blobs = await packs[SCENES.indexOf(S)].blobs; for (const i of [0, 1]) if (held[i] > need[i]) await setTone(i, need[i], blobs); } catch (e) { console.error(e); } finally { toning = 0; }
}
const settle = async () => { while (toning) await new Promise(r => setTimeout(r, 30)); };
let line = Promise.resolve(); const loadScene = (...a) => line = line.catch(() => { }).then(() => load1(...a)); // 一次只載一個
async function load1(sc, tick, t = 0) {
  const s = SCENES[sc], pack = fetchPack(sc); pack.watch = tick; const blobs = await pack.blobs, first = sc && !sheets[0] ? await fetchPack(0).blobs : null; pack.watch = null; tick(1); busy = 1; await settle(); ready = false; // busy：換圖時畫面先停住
  if (!Render.begin(world, s, LITE)) throw Error('webgl'); held[0] = held[1] = 0;
  if (first) sheets[0] = await open1(first[3], false, SIZE.chars); // 來作客的朋友在森林那張圖集
  sheets[sc] ??= await open1(blobs[3], false, SIZE.chars); sheets.forEach((m, i) => Render.chars(i, m));
  const map = await open1(blobs[2], true); Render.put('map', map); IDM = new Uint8Array(3072 * 2048); WTR = new Uint8Array(SW * SH); SITE = new Uint8Array(SW * SH);
  { const c = mkc(3072, 256), k = c.getContext('2d', { willReadFrequently: true }); for (let y0 = 0; y0 < 2048; y0 += 256) { k.drawImage(map, 0, -y0); const d = k.getImageData(0, 0, 3072, 256).data, o = y0 * 3072; for (let i = 0; i < 3072 * 256; i++) IDM[o + i] = d[i * 4]; for (let y = 0; y < 128; y++) for (let x = 0; x < SW; x++) { const w = d[(y * 2 * 3072 + x * 2) * 4 + 1], j = (y0 / 2 + y) * SW + x; WTR[j] = w > 128; if (w < 5) SITE[j] = w; } } c.width = 0; } shut(map); if (s !== S || !SITES.length) enter(s); // 要先有地圖資料
  const need = needTone(t), small = minis[sc] ??= []; for (const i of [0, 1]) { const n = ['scene', 'night'][i]; if (small[i] && !need[i]) continue; const im = await open1(blobs[i], false, (need[i] || 1) * (SIZE[n] || 1)); if (!small[i]) { const c = small[i] = mkc(360, 240), k = c.getContext('2d'); k.imageSmoothingQuality = 'high'; k.drawImage(im, 0, 0, 360, 240); } if (need[i]) { Render.put(n, im); held[i] = need[i]; } shut(im); }
  mimg = small; for (const [i, n] of [[4, 'front'], [5, 'spots'], [6, 'props'], [7, 'edge']]) { const im = await open1(blobs[i], false, SIZE[n]); Render.put(n, im); shut(im); }
  hover = 0; shake = null; parts = []; rings = []; todIn = todNow = t; Render.end(BASE); ready = true; busy = 0;
}
// 手機會趁切到別的 app 時清掉圖像記憶體：場景、角色圖集、頭像都要重來
const repaint = () => paints.forEach(f => f());
function restart() { // 救不回來就重新整理，會接著原本那局玩；一分鐘內只試一次
  if (window.claude || Date.now() - store.get('seek-restart', 0) < 6e4) return; store.set('seek-restart', Date.now()); snap(); location.reload();
}
Render.restored = async () => {
  const sc = SCENES.indexOf(S), keep = [hover, shake, parts, rings]; sheets.length = minis.length = 0;
  try { await loadScene(sc, () => { }, tod); [hover, shake, parts, rings] = keep; repaint(); } catch (e) { console.error(e); restart(); }
};
let heals = 0;
async function heal() { // 只有 2D 畫布被清掉、場景還在的情況
  if (heals || busy || mode === 'load' || document.hidden || !starPic || !empty(starPic)) return; heals = 1; await nap(400); // 等一下，場景多半也會跟著重來
  try { if (!busy && !Render.gone()) { sheets.length = minis.length = 0; await loadScene(SCENES.indexOf(S), () => { }, tod); } await line; repaint(); if (empty(starPic)) { await nap(600); repaint(); if (empty(starPic)) restart(); } } catch (e) { console.error(e); restart(); } finally { heals = 0; }
}
setInterval(heal, 2000); for (const e of ['visibilitychange', 'pageshow']) addEventListener(e, () => setTimeout(heal, 300));
let goneFor = 0; setInterval(() => { goneFor = !document.hidden && mode !== 'load' && Render.gone() ? goneFor + 1 : 0; if (goneFor > 5) { goneFor = 0; restart(); } }, 1000); // 場景一直沒回來
async function boot(state) {
  await loadInk(); const bar = $('load').firstElementChild, back = state?.v === 8 && LEVELS[state.lv] && !(dead && was.until > Date.now()) ? state : null; // 連續被關掉兩次就回首頁
  try { await loadScene(back ? LEVELS[back.lv].sc : 0, p => bar.style.transform = `scaleX(${p})`, back ? LEVELS[back.lv].tod : 0); }
  catch (e) { console.error(e); bar.style.transform = 'none'; put($('load').lastElementChild, String(e.message) === 'webgl' ? '這個瀏覽器不支援 WebGL2，換一個試試' : '圖片沒有載入成功，請重新整理'); return; }
  size(); back ? play(back.lv, back.seed, back) : menu(); requestAnimationFrame(frame);
}
{ const h = window.claude?.hot; h?.ready ? h.ready(boot) : boot(h?.data ?? store.get('seek-save', {})); }
