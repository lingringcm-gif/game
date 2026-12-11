// 從 game.js 擷取所有台詞，產生 js/lines.js（執行期對照）與配音腳本
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../js/game.js', 'utf8');
const lines = src.split('\n');
const CHN = { prologue: '序幕', act1: '第一幕', act2: '第二幕', act3: '第三幕', corridor: '第三幕・走廊', bath: '第三幕・盥洗室', return: '第三幕・返回', act4: '第四幕', counter: '第五幕・櫃檯', ending: '第五幕' };
const PRE = { wanru: 'W', director: 'D', researcher: 'R', zhou: 'Z', lin: 'L', zero: 'X', pa: 'P', mono: 'M' };
const WHO = { wanru: '陳婉如', director: '院長', researcher: '研究員', zhou: '周明哲', lin: '林默', zero: '第零號人員', pa: '廣播', mono: '林默（內心獨白）' };
const out = [], seen = new Set(), cnt = {};
let ctx = '共用／互動';
const strs = s => [...s.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(m => m[1]);
function add(p, text, where, kind, extra = {}) {
  if (!text || /^[\s#]/.test(text) || !/[一-鿿]/.test(text)) return;
  const key = p + '|' + text; if (seen.has(key)) return; seen.add(key);
  cnt[p] = (cnt[p] || 0) + 1; const id = PRE[p] + String(cnt[p]).padStart(2, '0');
  out.push({ id, p, who: WHO[p], text, where, kind, ...extra });
}
let tapeName = null;
for (const ln of lines) {
  const ch = ln.match(/^CH\.(\w+) = /); if (ch) ctx = CHN[ch[1]] || ch[1];
  if (/^async function showEnding/.test(ln)) ctx = '結局';
  if (/^async function heartLoop|^function ensureRoom|^\/\* =+ 結局/.test(ln)) {}
  if (/^async function lookBack/.test(ln)) ctx = '第三幕・返回（按回頭時）';
  if (/^async function exposed|^async function lingerEvent/.test(ln)) ctx = '走廊（條件事件）';
  if (/^function (keysAct|chairAct|windowAct|doorAct)/.test(ln)) ctx = '監測室（點擊物件）';
  if (/^function (sinkAct|mirrorAct|bathExit)/.test(ln) || /id: 'stall'/.test(ln)) ctx = '盥洗室（點擊物件）';
  if (/id: 'cwin'/.test(ln)) ctx = '櫃檯（點擊物件）';
  if (/^const PROPS/.test(ln)) ctx = '走廊（點擊物件）';
  const t00 = ln.match(/const L = \[(.*)\];/); if (t00) { for (const t of strs(t00[1])) add('lin', t, '第四幕・磁帶 00（自動播放）', 'tape00', { note: '磁帶錄音質感；聲音是林默自己' }); continue; }
  const tp = ln.match(/^  (t04|tdir|t09): \{/); if (tp) tapeName = tp[1];
  if (/^const KN = /.test(ln)) tapeName = null;
  const TN = { t04: '磁帶 04（1998.11.14 01:12）', tdir: '院長室錄音（01:14）', t09: '磁帶 09（2023.06.18）' };
  const seg = ln.match(/\{ at: [\d.]+, p: '(\w+)', who: '[^']*', text: '([^']*)'(.*)\}/);
  if (seg && tapeName) { const ex = seg[3]; const note = [/hidden: true/.test(ex) ? '隱藏音軌（需消除雜訊才聽得清）' : '', /replay: true/.test(ex) ? '重播才出現的彩蛋' : '', /tr: 'A'/.test(ex) ? '音軌 A' : '', /tr: 'B'/.test(ex) ? '音軌 B（與周明哲重疊）' : '', /gain: \.[0-8]/.test(ex) ? '較小聲、較遠' : ''].filter(Boolean).join('；'); add(seg[1], seg[2], TN[tapeName], 'tape', { note }); continue; }
  for (const m of ln.matchAll(/say\('(\w+)', '[^']*', '([^']*)'(?:, \{([^}]*)\})?/g)) { const o = m[3] || ''; const dist = (o.match(/dist: '([^']*)'/) || [])[1] || ''; add(m[1], m[2], ctx, 'say', { note: dist ? '距離：' + dist : '' }); }
  // mono(...) 內所有字串
  let i = 0; while ((i = ln.indexOf('mono(', i)) >= 0) { let d = 0, j = i + 4; for (; j < ln.length; j++) { if (ln[j] === '(') d++; else if (ln[j] === ')') { d--; if (d === 0) break; } } for (const t of strs(ln.slice(i + 5, j))) add('mono', t, ctx, 'mono'); i = j; }
}
// 特例
add('pa', '請確認……', '隨機氣氛事件', 'say', { note: '話說到一半就斷掉' });
add('lin', '我知道了。', '第三幕', 'say', { note: '從播放器傳出的回音（可與 L 系列同一句共用錄音）' });
fs.writeFileSync(__dirname + '/../js/lines.js', '/* 自動產生：node tools/extract.js */\nwindow.LINES = ' + JSON.stringify(out.map(({ id, p, text }) => ({ id, p, text }))) + ';\n');
fs.writeFileSync(__dirname + '/lines.json', JSON.stringify(out, null, 1));
console.log(out.length, 'lines', cnt);
