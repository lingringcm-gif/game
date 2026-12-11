/* 瞳孔與聲紋：第零號夜班 — 主程式
   系統：眨眼（BLINK）、聲紋修復（WAVEFORM）、監視器（CCTV）、走廊噪音暴露、事件管理、自動存檔。 */
'use strict';
{
const $ = s => document.querySelector(s);
const W = 1344, H = 756;
const cv = $('#scene'), cx = cv.getContext('2d');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0];

/* ================= 資源 ================= */
const IMG = {};
const SRC = { room: 'assets/room.jpg', roomNK: 'assets/room_nokeys.jpg', keys: 'assets/keys.png', door: 'assets/door.jpg', bath: 'assets/bath.jpg', bathClean: 'assets/bath_clean.jpg', fog: 'assets/bath_fog.jpg', face: 'assets/face.jpg' };
const loadAll = () => Promise.all(Object.entries(SRC).map(([k, s]) => new Promise(r => { const i = new Image(); i.onload = () => { IMG[k] = i; r(); }; i.onerror = r; i.src = s; })));
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const NOISE = [0, 1, 2, 3].map(() => { const c = mkCanvas(256, 256), g = c.getContext('2d'), d = g.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255 | 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); return c; });

/* ================= 設定 ================= */
const DEF = { touchUI: 'auto', diff: 'standard', sub: 1, subbg: 1, flash: 70, blur: 70, hint: 1, dryMul: 100, master: 90, voice: 100, sfx: 90, amb: 80, cb: false, tts: false };
let SET = { ...DEF };
try { Object.assign(SET, JSON.parse(localStorage.getItem('shift00.settings') || '{}')); } catch (e) { }
function saveSet() { try { localStorage.setItem('shift00.settings', JSON.stringify(SET)); } catch (e) { } }
function applySet() {
  const r = document.documentElement.style;
  r.setProperty('--subsize', [.85, 1, 1.3][SET.sub] ?? 1);
  r.setProperty('--subbg', ['transparent', 'rgba(0,0,0,.55)', 'rgba(0,0,0,.92)'][SET.subbg] ?? 'rgba(0,0,0,.55)');
  document.body.classList.toggle('cbmode', !!SET.cb);
  AU.setVolumes({ master: SET.master / 100, voice: SET.voice / 100, sfx: SET.sfx / 100, amb: SET.amb / 100 });
  AU.setTTS(SET.tts);
  document.body.classList.toggle('touch', isTouch());
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  document.body.classList.toggle('iosBrowser', ios && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches && !matchMedia('(display-mode: fullscreen)').matches);
}

/* ================= 觸控 ================= */
const isTouch = () => SET.touchUI === 'on' || (SET.touchUI !== 'off' && (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window));
const TXT = [[/（滑鼠指向物件，點擊或按 E 互動）/, '（點擊畫面上閃爍的圓點互動）'], [/（Space）/, '（點右下「眨眼」）'], [/：轉身（S）→ 打開門/, '：點下方「轉身」→ 點門'], [/（S）/, '（點下方按鈕）'], [/（按 C）/, '（點上方「監視器」）'], [/（1–4）/, '（點上方 CAM 按鈕）'], [/〔W 前進／S 後退／Shift 快跑／C 放低身體〕/, '〔左下 ▲▼ 移動，可快跑／蹲低〕'], [/〔R 回頭〕/, '〔「回頭」按鈕〕'], [/（可按 C 或點擊監視器主機查看監視器）/, '（點上方「監視器」可查看監視器）'], [/（移動滑鼠，觀察畫面中的自己）/, '（在畫面上左右拖曳，觀察畫面中的自己）']];
const tx = t => isTouch() ? TXT.reduce((a, [r, v]) => a.replace(r, v), t) : t;

/* ================= 狀態 ================= */
const ORDER = ['prologue', 'act1', 'act2', 'act3', 'corridor', 'bath', 'return', 'act4', 'ending'];
const S = {
  ch: 'prologue', scene: 'black', clock: 0, clockCap: 0, dry: 20, dryTarget: 0, dryHold: 0,
  flags: {}, clues: [], tapes: {}, hidden: [], inbox: [], choice: null, objDone: [], obj: '',
  blinking: false, busy: false, voiceOn: 0, dragging: false, ambientOK: false,
  keysMoved: false, cornerDark: 1, seatSink: 0, light: 1, red: 0, flick: 0, handle: 0, doorOpen: 0,
  cam: 1, camZoom: 1, camGlitch: 0, camLost: 0, eyeOpen: -1, grid: false, headsUp: 1, fourLin: false, c1fig: null, cam4Ahead: false, shadowOff: { 1: 0, 2: 0 }, c01: null,
  fog: 1, waterRed: 0, figure: 0, fingers: 0, mirrorText: 0, powerOff: false, water: false,
  o2: -1, o2Timer: 0, alert: false, hr: null,
  cor: { z: 1, dir: 1, v: 0, step: 0, exposure: 0, crouch: false, look: 0, bob: 0, still: 0, lightsOut: 0, follow: false, followQ: [], lastStep: 0, pushT: 0 },
  pv: 0, endingLights: false,
};
let T = 0, paused = true, started = false;

/* ================= 存檔 ================= */
function checkpoint(ch) {
  S.ch = ch;
  const data = { ch, flags: S.flags, clues: S.clues, tapes: S.tapes, hidden: S.hidden, choice: S.choice, diff: SET.diff, objDone: S.objDone };
  try { localStorage.setItem('shift00.save', JSON.stringify(data)); } catch (e) { }
  toast('自動存檔', 1300);
}
function readSave() { try { return JSON.parse(localStorage.getItem('shift00.save') || 'null'); } catch (e) { return null; } }

/* ================= 計時與等待 ================= */
const timers = [], waiters = [], blinkWaiters = [], blinkHooks = [];
const wait = s => new Promise(r => timers.push({ t: T + s, r }));
const until = fn => new Promise(r => waiters.push({ fn, r }));
const untilBlink = () => new Promise(r => blinkWaiters.push(r));
function tween(obj, key, to, dur) { const from = obj[key]; const t0 = T; return new Promise(r => { const step = { fn: () => { const k = clamp((T - t0) / dur, 0, 1); obj[key] = lerp(from, to, k); return k >= 1; }, r }; waiters.push(step); }); }

/* ================= 配音（真人錄音） ================= */
const VO = { key: new Map(), ids: new Set(), buf: new Map(), imported: new Set() };
(window.LINES || []).forEach(l => { VO.key.set(l.p + '|' + l.text, l.id); VO.ids.add(l.id); });
const vbuf = (p, text) => VO.buf.get(VO.key.get(p + '|' + text));
function voiceLine(p, text, o = {}) { // 有錄音放錄音，沒有就用合成人聲
  const vb = vbuf(p, text); const dur = vb ? vb.duration : (o.dur || lineDur(text));
  if (vb) AU.playBuf(vb, { dest: o.dest, pan: o.pan, gain: (o.gain ?? 1) * (o.vg ?? 1), tape: o.tape, track: o.track });
  else if (p !== 'mono') AU.voice(p, text, dur, { dest: o.dest, pan: o.pan, gain: o.gain, pitch: o.pitch, track: o.track });
  if (SET.tts && !vb && p !== 'mono' && o.tts !== false) AU.tts(text, p);
  return dur;
}
function idb() { return new Promise((res, rej) => { try { const r = indexedDB.open('shift00', 1); r.onupgradeneeded = () => r.result.createObjectStore('voice'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }); }
async function idbAll() { const db = await idb(); return new Promise(res => { const out = []; const tx = db.transaction('voice').objectStore('voice').openCursor(); tx.onsuccess = () => { const c = tx.result; if (c) { out.push([c.key, c.value]); c.continue(); } else res(out); }; tx.onerror = () => res(out); }); }
async function idbPut(k, v) { const db = await idb(); return new Promise(res => { const t = db.transaction('voice', 'readwrite'); t.objectStore('voice').put(v, k); t.oncomplete = res; t.onerror = res; }); }
async function idbClear() { const db = await idb(); return new Promise(res => { const t = db.transaction('voice', 'readwrite'); t.objectStore('voice').clear(); t.oncomplete = res; t.onerror = res; }); }
async function loadVoices() {
  if (!AU.ctx) return;
  try { const r = await fetch('voice/manifest.json', { cache: 'no-cache' }); if (r.ok) { const ids = await r.json(); let i = 0; const next = async () => { while (i < ids.length) { const f = ids[i++]; const id = f.replace(/\.[^.]+$/, ''); try { const a = await fetch('voice/' + f); if (a.ok) VO.buf.set(id, await AU.decode(await a.arrayBuffer())); } catch (e) { } } }; await Promise.all([next(), next(), next(), next()]); } } catch (e) { }
  try { for (const [k, v] of await idbAll()) { try { VO.buf.set(k, await AU.decode(v.slice(0))); VO.imported.add(k); } catch (e) { } } } catch (e) { }
}
async function importVoices(files) {
  AU.init(); let ok = 0, bad = [];
  for (const f of files) {
    const m = f.name.toUpperCase().match(/^([A-Z]\d{2})/); const id = m && m[1];
    if (!id || !VO.ids.has(id)) { bad.push(f.name); continue; }
    try { const ab = await f.arrayBuffer(); const buf = await AU.decode(ab.slice(0)); VO.buf.set(id, buf); VO.imported.add(id); ok++; try { await idbPut(id, ab); } catch (e) { } } catch (e) { bad.push(f.name); }
  }
  toast(`已匯入 ${ok} 個配音檔` + (bad.length ? `，${bad.length} 個無法辨識（檔名需以台詞編號開頭，如 W01.wav）` : ''), 4200);
  refreshVoStatus();
}
function refreshVoStatus() { const el = $('#voStatus'); if (el) el.textContent = `已有錄音 ${[...VO.ids].filter(i => VO.buf.has(i)).length} / ${VO.ids.size} 句`; }

/* ================= UI 工具 ================= */
let toastTO;
function toast(t, ms = 2600, alarm = false) { const el = $('#toast'); el.textContent = t; el.className = alarm ? 'alarm cb-alert' : ''; el.hidden = false; clearTimeout(toastTO); toastTO = setTimeout(() => el.hidden = true, ms); }
function objective(t) {
  if (S.obj && S.obj !== t) S.objDone.push(S.obj);
  t = tx(t); S.obj = t; $('#objTxt').textContent = t; const o = $('#objective'); o.classList.remove('flash'); void o.offsetWidth; o.classList.add('flash');
  AU.beep && AU.ctx && AU.beep(880, .04, .05);
}
function sub(who, text, dur, cls = '', dist = '') {
  const el = document.createElement('div'); el.className = 'sub ' + cls;
  if (who) { const w = document.createElement('span'); w.className = 'who'; w.textContent = who; el.appendChild(w); }
  if (dist) { const d = document.createElement('span'); d.className = 'dist'; d.textContent = '〔' + dist + '〕'; el.appendChild(d); }
  el.appendChild(document.createTextNode(tx(text)));
  const box = $('#subs'); box.appendChild(el); const mx = innerHeight < 560 ? 2 : 3; while (box.children.length > mx) box.firstChild.remove();
  setTimeout(() => el.remove(), dur * 1000);
  return el;
}
const lineDur = t => Math.max(1.4, Array.from(t).length * .2 + .5);
async function say(profile, who, text, o = {}) {
  S.voiceOn++;
  const dur = voiceLine(profile, text, { dest: o.dest || 'ear', pan: o.pan || 0, gain: o.gain ?? 1, pitch: o.pitch, tape: o.tape, dur: o.dur });
  sub(who, text, dur + .8, o.cls || (profile === 'zero' ? 'zero' : ''), o.dist || '');
  await wait(dur + (o.gap ?? .45));
  S.voiceOn--;
}
async function mono(text, dur) { dur = dur || lineDur(text) + .4; const vb = vbuf('mono', text); if (vb) { voiceLine('mono', text, { dest: 'ear', gain: .85 }); dur = Math.max(dur, vb.duration + .5); } sub('林默', text, dur + .3, 'mono'); await wait(dur); }
async function bigText(t, dur, keep) { const b = $('#bigtext'); b.textContent = t; b.hidden = false; b.style.opacity = 1; await wait(dur); if (!keep) b.hidden = true; }
function fade(to, dur = 1.2) { const f = $('#fade'); f.style.transitionDuration = dur + 's'; f.style.opacity = to; return wait(dur); }
function choice(q, opts, timeout) {
  return new Promise(r => {
    const box = $('#choice'); $('#choiceQ').textContent = q; const bs = $('#choiceBtns'); bs.innerHTML = '';
    let done = false; const fin = v => { if (done) return; done = true; box.hidden = true; r(v); };
    opts.forEach((o, i) => { const b = document.createElement('button'); b.textContent = o; b.onclick = () => fin(i); bs.appendChild(b); });
    box.hidden = false; setTimeout(() => bs.firstChild && bs.firstChild.focus(), 50);
    if (timeout) wait(timeout).then(() => fin(-1));
  });
}

/* ================= 文件 ================= */
const DOCS = {
  rules: { t: '值班守則（B3 夜班）', b: `<p>1. 夜班時間為 00:00–06:00。除系統要求外，請勿離開監測室。</p><p>2. 依收件匣順序修復磁帶，完成後必須「儲存」。</p><p>3. 監視器影像若有輕微延遲，屬設備正常現象。</p><p>4. 監測室內應只有一張椅子。若出現第二張，<b>請勿坐上，也不要移動它</b>。</p><p>5. 若在任何錄音或廣播中聽見自己的聲音，<b>不要回應</b>。</p><p>6. 監測室門於 00:00 自動上鎖。鑰匙置於托盤，請勿帶離托盤。</p><p>7. 廣播要求確認陪同人員時，請照實回答。</p><p>8. 請規律眨眼。院方對夜班人員之眼部狀況不負任何責任。</p><p style="text-align:right">靜觀聲學與神經療養院　院務處</p>` },
  floor: { t: '交班紀錄（撕下的一頁）', b: `<p>日期欄被水漬暈開，只剩「11/14」。</p><p>00:40　磁帶 04 完成。低頻仍在跳。</p><p>01:14　<span class="scrawl">椅子多了一張。照守則沒坐。</span></p><p>02:20　監視器裡的我先轉頭了。</p><p>04:40　<span class="scrawl">它在學我走路。</span></p><p>05:58　換班的人來了。他長得</p><p class="scrawl">（以下空白）</p>` },
  clue1: { t: '員工名冊（1998 年度）', b: `<table><tr><th>職稱</th><th>姓名</th><th>到職</th></tr><tr><td>院長</td><td>（塗黑）</td><td>1991.04</td></tr><tr><td>研究員</td><td>許立群</td><td>1996.09</td></tr><tr><td>護理</td><td>黃秋月</td><td>1995.02</td></tr><tr><td>夜班監測</td><td>林默</td><td>1998.11.14</td></tr></table><p>備註欄（手寫）：<span class="scrawl">LIN MO　聲紋樣本已採集。本人尚未報到。</span></p><p><span class="stamp">封存</span></p>` },
  clue2: { t: '病歷摘要　受試者 04　陳婉如', b: `<p>入院：1998.09.02　　計畫編號：零號／感官閾值組</p><p>11/12　患者稱牆內有「耳朵」，夜間拒絕關燈。</p><p>11/13　患者反覆唸一個名字，說「他明天會來上班，坐在多出來的那張椅子上」。院內查無此人。</p><p>11/14　01:12 錄音。01:14 起患者不再回應呼喚。</p><p class="scrawl">11/15 補註：夜班名冊出現同名人員，到職日期 11/14。登錄者不明。</p>` },
  clue3: { t: '便條（貼在控制箱旁）', b: `<p class="scrawl" style="font-size:1.3em">如果你聽見自己的聲音，<br>先確認錄音時間。</p><p style="text-align:right">——周</p><p style="font-size:.85em;color:#555">背面以鉛筆寫著：01:14 的檔案不是錄音，是「預約」。</p>` },
  clue4: { t: '鏡框下緣的刻痕', b: `<p>密密麻麻刻了好幾層，像是不同的人、在不同年份用指甲刻下的：</p><p>1998.11.14　不要回頭<br>2004.02.29　不要回頭<br>2011.11.14　不要回頭<br>2019.03.02　不要回頭<br>2023.06.18　不要回頭</p><p class="scrawl">最下面一行很新，刻痕裡還有白色粉屑：<br>2026.12.11　不要回頭</p>` },
  schedule: { t: '夜班值班表　B3 監測室', b: '' },
  clue5: { t: '第零號檔案索引', b: `<p>檔案編號：00</p><p>姓名：（空白）</p><p>聲紋樣本編號：VS-0000-1114-0114</p><p>樣本來源：LIN MO（第 1 版）、LIN MO（第 2 版）……LIN MO（第 7 版）</p><p class="scrawl">狀態：持續更新中。</p>` },
};
const CLUE_NAMES = { clue1: '舊員工名冊', clue2: '病患 04 的病歷', clue3: '周明哲的工作便條', clue4: '盥洗室鏡面刻痕', clue5: '第零號檔案索引' };
function openDoc(id, after) {
  const d = DOCS[id]; $('#docTitle').textContent = d.t; $('#docBody').innerHTML = id === 'schedule' ? scheduleHTML() : d.b;
  $('#doc').hidden = false; S.reading = true; AU.page('near', 0, .6);
  if (CLUE_NAMES[id] && !S.clues.includes(id)) { S.clues.push(id); toast('發現線索：' + CLUE_NAMES[id]); }
  S.docAfter = after || null;
}
function closeDoc() { $('#doc').hidden = true; S.reading = false; const a = S.docAfter; S.docAfter = null; if (a) a(); }
function scheduleHTML() {
  const c = S.choice === 0 ? '0（系統已更正為 1）' : S.choice === 1 ? '1' : '未回報（系統登記為 1）';
  return `<table><tr><th>日期</th><th>班別</th><th>人員</th><th>狀態</th></tr><tr><td>12/10–11</td><td>00:00–06:00</td><td>林默</td><td>✓ 完成</td></tr><tr><td>12/11</td><td>06:00–12:00</td><td>林默</td><td>值班中</td></tr><tr><td>12/11–12</td><td>00:00–06:00</td><td>林默</td><td>已排定</td></tr></table><p>陪同人員：${c}</p><p class="scrawl">備註：真正的林默已於 01:14 封存於磁帶 00，請勿讓現任林默閱讀本備註。</p>`;
}

/* ================= 磁帶資料 ================= */
const TAPES = {
  t04: {
    label: '04｜陳婉如｜1998.11.14　01:12', short: '04 號', len: 52, hiss: .05, hum: 0, knobs: ['vol', 'lp', 'hp'],
    goal: '① 播放並聆聽錄音（可調整音量）。<br>② 回答敲擊次數。<br>③ 磁帶停止後，將低通濾波調到 100Hz 以下，在低頻共振出現時按「標記」。<br>④ 儲存。',
    segs: [
      { at: .8, p: 'wanru', who: '陳婉如', text: '……有在錄嗎？' },
      { at: 3.2, p: 'wanru', who: '陳婉如', text: '牆壁裡有耳朵。我說真的，它們在聽。' },
      { at: 8.6, knock: 3 },
      { at: 11, p: 'wanru', who: '陳婉如', text: '晚上病房裡多一個呼吸。我數過，我們只有四個人。' },
      { at: 17.2, p: 'wanru', who: '陳婉如', text: '護士說那是我自己的。可是我停住呼吸的時候……它還在。' },
      { at: 24.2, p: 'wanru', who: '陳婉如', text: '它在學。學我們怎麼走路，怎麼說話。' },
      { at: 29.4, p: 'wanru', who: '陳婉如', text: '你聽得到我嗎？你——' },
      { at: 33.2, p: 'wanru', who: '陳婉如', text: '……你後面那個人是誰？', gain: .8 },
      { at: 36, cut: true },
      { at: 42, p: 'wanru', who: '陳婉如', text: '他坐在你旁邊那張椅子上。', gain: .45, replay: true },
    ]
  },
  tdir: {
    label: '院長室內部錄音｜時間標記 01:14', short: '院長室', len: 44, hiss: .04, hum: .32, knobs: ['vol', 'lp', 'hp', 'notch'],
    goal: '① 播放錄音。交流聲（嗡嗡聲）遮住了部分人聲。<br>② 用「陷波」旋鈕找出雜訊頻率並消除。<br>③ 聽完隱藏的人聲後，按「儲存」。<br><small>提示：可按「分析」檢查頻譜。</small>',
    segs: [
      { at: 1, p: 'director', who: '院長', text: '開始記錄。一九九八年十一月十四日，零一：一四。' },
      { at: 6.4, p: 'researcher', who: '研究員', text: '院長，04 號又說她聽見了明天的聲音。' },
      { at: 11, p: 'director', who: '院長', text: '你認為時間是連續的嗎？' },
      { at: 14, p: 'researcher', who: '研究員', text: '……我不懂您的意思。' },
      { at: 16.8, p: 'director', who: '院長', text: '我們一直以為，聲音只是事件發生後留下的紀錄。' },
      { at: 22.6, p: 'director', who: '院長', text: '但如果感官閾值被推得夠遠，紀錄可能會先於事件。' },
      { at: 28.4, p: 'zero', who: '？？？', text: '……你的椅子，剛才響了一下。', hidden: true },
      { at: 32, p: 'researcher', who: '研究員', text: '錄音設備後面……您也聽到了吧？那不是我們的設備。' },
      { at: 37.2, p: 'zero', who: '？？？', text: '你坐的是哪一張？', hidden: true },
      { at: 39.6, p: 'director', who: '院長', text: '不要轉頭。繼續記錄。' },
      { at: 42.4, p: 'director', who: '院長', text: '編號零，聲紋樣本，林——', gain: .5, replay: true },
    ]
  },
  t09: {
    label: '09｜周明哲｜2023.06.18', short: '09 號', len: 36, hiss: .05, hum: 0, knobs: ['vol', 'lp', 'hp', 'bp'],
    goal: '① 兩條聲音重疊在一起。用「帶通」旋鈕掃過頻段，分別找到兩條音軌。<br>② 每條音軌在說話時按一次「標記」（A、B 各一次）。<br>③ 儲存。',
    segs: [
      { at: 1, p: 'zhou', who: '周明哲', text: '如果有人在聽這卷……我是周明哲，九號，夜班監測員。', tr: 'A' },
      { at: 2.6, p: 'lin', who: '？？？', text: '……有人在嗎？', tr: 'B' },
      { at: 8, p: 'zhou', who: '周明哲', text: '不要相信院方。這份工作不是在修錄音，是在被錄音。', tr: 'A' },
      { at: 9.6, p: 'lin', who: '？？？', text: '這是第幾次了。', tr: 'B' },
      { at: 14.6, p: 'zhou', who: '周明哲', text: '記住 01:14。所有東西都是從那個時間開始的。', tr: 'A' },
      { at: 20, p: 'zhou', who: '周明哲', text: '如果你聽見自己的聲音，不要回應它。', tr: 'A' },
      { at: 21.8, p: 'lin', who: '？？？', text: '我在監測室。椅子有兩張。', tr: 'B' },
      { at: 25.6, p: 'zhou', who: '周明哲', text: '我……我是說，我記得我是說……', tr: 'A' },
      { at: 29.2, p: 'lin', who: '？？？', text: '我知道了。', tr: 'B', once: true },
      { at: 31.6, p: 'zhou', who: '周明哲', text: '不要回應。', tr: 'A' },
    ]
  },
};
const KN = {
  vol: { lab: '音量', min: 0, max: 100, def: 70, log: false, fmt: v => Math.round(v) },
  lp: { lab: '低通', min: 60, max: 12000, def: 12000, log: true, fmt: v => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v) + '' },
  hp: { lab: '高通', min: 20, max: 2000, def: 20, log: true, fmt: v => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v) + '' },
  notch: { lab: '陷波', min: 40, max: 400, def: 300, log: false, fmt: v => Math.round(v) + 'Hz' },
  bp: { lab: '帶通', min: 200, max: 4000, def: 1000, log: true, fmt: v => v >= 1000 ? (v / 1000).toFixed(2) + 'k' : Math.round(v) + '' },
};
const kv = { vol: 70, lp: 12000, hp: 20, notch: 300, bp: 1000 };
const TP = { off: 0, id: null, pos: 0, playing: false, idx: 0, play: 0, fired: new Set(), quiz: false, marked: {}, heardHidden: 0, fails: 0, analyzeT: 0, knobLog: [] };

/* ================= 工作站 ================= */
function knobVal2Frac(k, v) { const d = KN[k]; return d.log ? Math.log(v / d.min) / Math.log(d.max / d.min) : (v - d.min) / (d.max - d.min); }
function frac2Val(k, f) { const d = KN[k]; f = clamp(f, 0, 1); return d.log ? d.min * Math.pow(d.max / d.min, f) : d.min + (d.max - d.min) * f; }
function buildKnobs() {
  const box = $('#knobs'); box.innerHTML = '';
  for (const k of Object.keys(KN)) {
    const el = document.createElement('div'); el.className = 'knob'; el.dataset.k = k;
    el.innerHTML = `<div class="dial" tabindex="0" role="slider" aria-label="${KN[k].lab}"></div><label>${KN[k].lab}</label><output></output>`;
    box.appendChild(el);
    const dial = el.firstChild; let sy = 0, sf = 0, drag = false;
    dial.addEventListener('pointerdown', e => { drag = true; sy = e.clientY; sf = knobVal2Frac(k, kv[k]); dial.setPointerCapture(e.pointerId); S.dragging = true; });
    dial.addEventListener('pointermove', e => { if (!drag) return; setKnob(k, frac2Val(k, sf + (sy - e.clientY) / 220)); });
    const end = () => { drag = false; S.dragging = false; };
    dial.addEventListener('pointerup', end); dial.addEventListener('pointercancel', end);
    dial.addEventListener('wheel', e => { e.preventDefault(); setKnob(k, frac2Val(k, knobVal2Frac(k, kv[k]) - Math.sign(e.deltaY) * .02)); }, { passive: false });
    dial.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { setKnob(k, frac2Val(k, knobVal2Frac(k, kv[k]) + .01)); e.preventDefault(); } if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { setKnob(k, frac2Val(k, knobVal2Frac(k, kv[k]) - .01)); e.preventDefault(); } });
    dial.addEventListener('dblclick', () => setKnob(k, KN[k].def));
  }
  refreshKnobs();
}
function setKnob(k, v) {
  const old = kv[k]; kv[k] = v; refreshKnobs(k); pushFilters();
  const dlt = Math.abs(knobVal2Frac(k, v) - knobVal2Frac(k, old));
  if (dlt > .004) TP.knobLog.push({ t: T, d: dlt });
}
function refreshKnobs(only) {
  const act = TP.id ? TAPES[TP.id].knobs : ['vol'];
  document.querySelectorAll('.knob').forEach(el => {
    const k = el.dataset.k; if (only && k !== only) { el.classList.toggle('off', !act.includes(k)); return; }
    el.classList.toggle('off', !act.includes(k));
    el.querySelector('.dial').style.setProperty('--a', (-135 + 270 * knobVal2Frac(k, kv[k])) + 'deg');
    el.querySelector('output').textContent = KN[k].fmt(kv[k]);
  });
}
function pushFilters() {
  const tp = TP.id ? TAPES[TP.id] : null;
  AU.setTape({ vol: kv.vol / 100 * 1.2, lp: kv.lp, hp: kv.hp, notch: kv.notch, notchOn: !!(tp && tp.knobs.includes('notch')), bp: kv.bp, bpOn: !!(tp && tp.knobs.includes('bp')) });
}
const notchOK = () => Math.abs(kv.notch - 120) <= 9;
const tuned = () => kv.bp >= 330 && kv.bp <= 780 ? 'A' : kv.bp >= 1250 && kv.bp <= 2700 ? 'B' : null;
function wsLog(t, cls = '') { const el = document.createElement('div'); el.textContent = '> ' + t; if (cls) el.className = cls; const L = $('#wsLog'); L.appendChild(el); L.scrollTop = L.scrollHeight; }
function renderInbox() {
  const ul = $('#inbox'); ul.innerHTML = '';
  if (!S.inbox.length) { ul.innerHTML = '<li class="dim">（空）</li>'; return; }
  for (const id of S.inbox) {
    const li = document.createElement('li'); const b = document.createElement('button');
    b.textContent = TAPES[id].label + (S.tapes[id] === 'done' ? '　✓' : '');
    b.className = (S.tapes[id] === 'done' ? 'done ' : '') + (TP.id === id ? 'cur' : '');
    b.onclick = () => loadTape(id); li.appendChild(b); ul.appendChild(li);
  }
}
function openWS() {
  if (S.blinking) return;
  closePanels(); $('#ws').hidden = false; S.flags.wsOpened = (S.flags.wsOpened || 0) + 1; renderInbox(); refreshKnobs();
  $('#wsGoal').innerHTML = TP.id ? TAPES[TP.id].goal : (S.inbox.some(i => S.tapes[i] !== 'done') ? '從左側收件匣選擇磁帶放入播放器。' : '目前沒有待處理的磁帶。');
  AU.clunk(.6);
}
function closeWS() { $('#ws').hidden = true; S.dragging = false; }
function loadTape(id) {
  if (TP.id === id) return;
  stopTape(true);
  TP.id = id; TP.pos = 0; TP.off = 0; TP.idx = 0; TP.fired = new Set(); TP.quiz = false; TP.marked = {}; TP.heardHidden = 0; TP.fails = 0;
  TP.replay = S.tapes[id] === 'done'; TP.play = 0;
  const tp = TAPES[id];
  $('#wsTape').textContent = tp.label; $('#wsGoal').innerHTML = TP.replay ? '已完成的磁帶。可重播聆聽。' : tp.goal; $('#wsLog').innerHTML = ''; $('#wsQuiz').hidden = true;
  wsLog('磁帶已載入：' + tp.label);
  if (id === 'tdir' && !S.flags.oddLog) { S.flags.oddLog = 1; wsLog('上次修復：2026-12-11 01:14　狀態：已完成　操作者：林默', 'odd'); setTimeout(() => wsLog('……紀錄錯誤。檔案未修復。', 'bad'), 2600); }
  AU.clunk(); refreshKnobs(); pushFilters(); renderInbox(); updateTapeStatus();
  S.flags.loaded = S.flags.loaded || {}; S.flags.loaded[id] = 1;
}
function playTape() {
  if (!TP.id || TP.playing) return;
  if (TP.pos >= TAPES[TP.id].len + TP.off) { TP.pos = 0; TP.off = 0; TP.idx = 0; TP.fired = new Set(); TP.play++; }
  TP.playing = true; AU.clunk(); const tp = TAPES[TP.id]; AU.setTape({ hiss: tp.hiss, hum: tp.hum });
  if (TP.id === 't04') { AU.loop('lowres', true); AU.loopGain('lowres', .12); }
  if (TP.pos === 0 && TP.replay) TP.play++;
  updateTapeStatus();
}
function pauseTape() {
  if (!TP.playing) return; TP.playing = false; AU.stopTapeVoices(); AU.ttsCancel(); AU.clunk(.7); AU.setTape({ hum: 0, hiss: 0 });
  // 若正在說話中，倒回該句開頭
  const tp = TAPES[TP.id]; for (const s of tp.segs) if (s.text && TP.fired.has(s) && TP.pos < (s._end ?? s.at + lineDur(s.text))) { TP.fired.delete(s); TP.pos = Math.min(TP.pos, (s._at ?? s.at) - .1); }
  if (TP.id === 't04' && !TP.marked.res) AU.loopGain('lowres', TP.marked.cutSeen ? .5 : 0);
  updateTapeStatus();
}
function stopTape(silent) {
  if (!TP.id) return; TP.playing = false; AU.stopTapeVoices(); AU.ttsCancel(); AU.setTape({ hum: 0, hiss: 0 });
  if (!(TP.id === 't04' && TP.marked.cutSeen && !TP.marked.res)) AU.loop('lowres', false);
  TP.pos = 0; TP.off = 0; TP.fired = new Set(); if (!silent) AU.clunk(); updateTapeStatus();
}
function updateTapeStatus() {
  const el = $('#tapeStatus');
  if (S.tape00) { el.textContent = '磁帶：00 號　自動播放中'; return; }
  if (!TP.id) { el.textContent = '磁帶：未載入'; return; }
  el.textContent = `磁帶：${TAPES[TP.id].short}　${TP.playing ? '播放中' : '停止'}　${fmtT(TP.pos)}`;
}
const fmtT = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function maskText(t, ratio) { return Array.from(t).map(c => /[，。？！…—、\s]/.test(c) ? c : Math.random() < ratio ? '▒' : c).join(''); }
function tapeTick(dt) {
  if (!TP.id) return;
  const tp = TAPES[TP.id];
  if (TP.playing) {
    TP.pos += dt;
    for (const s of tp.segs) {
      const at = s.at + TP.off; if (TP.fired.has(s) || at > TP.pos) continue;
      TP.fired.add(s); s._at = at;
      if (s.replay && !(TP.replay && TP.play >= 1 && !S.hidden.includes(TP.id))) continue;
      if (s.replay) { S.hidden.push(TP.id); toast('發現隱藏音軌'); }
      if (s.knock) { for (let i = 0; i < s.knock; i++) setTimeout(() => AU.knock('tape', 0, 1.1), i * 600); setTimeout(() => { if (TP.id === 't04' && !TP.replay) showQuiz(); }, 4500); continue; }
      if (s.cut) { TP.marked.cutSeen = 1; AU.staticBurst(.15, .6); AU.loopGain('lowres', .9, 1.5); wsLog('訊號中斷。'); if (!TP.replay) setTimeout(() => wsLog('……但波形仍在跳動。', 'odd'), 1800); continue; }
      if (s.once && (S.flags.heardB || TP.replay)) continue;
      if (s.once) S.flags.heardB = 1;
      const vb = vbuf(s.p, s.text), dur = vb ? vb.duration : lineDur(s.text);
      { const nx = tp.segs.find(n => n.at > s.at && (!s.tr || !n.tr || n.tr === s.tr)); if (nx) { const need = at + dur + .4 - (nx.at + TP.off); if (need > 0) TP.off += need; } }
      let g = s.gain ?? 1, text = s.text, cls = s.p === 'zero' ? 'zero' : '';
      if (s.hidden) { if (notchOK()) { TP.heardHidden++; } else { g *= .12; text = maskText(s.text, .8); } }
      if (TP.id === 'tdir' && !s.hidden && !notchOK()) text = maskText(s.text, .25);
      if (s.tr) {
        const tu = tuned();
        if (tu !== s.tr) text = tu ? '（另一條音軌被濾掉了）' : '（兩個聲音重疊）' + maskText(s.text, .65);
        g *= tu === s.tr ? 1.1 : tu ? .2 : .7;
      }
      voiceLine(s.p, s.text, { dest: 'tape', gain: g, tape: true, vg: 1.3, track: s.tr === 'A' ? 'low' : s.tr === 'B' ? 'high' : undefined, tts: text === s.text });
      sub(s.who, text, dur + .7, cls, '耳機內');
      s._end = at + dur;
    }
    if (TP.pos >= tp.len + TP.off) {
      TP.playing = false; TP.pos = tp.len + TP.off; AU.stopTapeVoices(); AU.setTape({ hum: 0, hiss: 0 }); wsLog('磁帶播放結束。');
      if (TP.id === 't04' && !TP.marked.res && !TP.replay) wsLog('停止後，低頻仍持續起伏。', 'odd');
    }
    updateTapeStatus();
  }
  $('#wsTime').textContent = fmtT(TP.pos) + ' / ' + fmtT(tp.len + TP.off);
}
function showQuiz() {
  const q = $('#wsQuiz'); if (TP.marked.quiz) return; q.hidden = false; q.innerHTML = '<span>剛才的敲擊聲共有幾下？</span>';
  for (let n = 1; n <= 5; n++) { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { if (n === 3) { TP.marked.quiz = 1; wsLog('敲擊次數：3　已記錄。', 'ok'); q.hidden = true; } else { TP.fails++; wsLog('不正確。可停止後重播確認。', 'bad'); } }; q.appendChild(b); }
}
function markBtn() {
  if (!TP.id) return wsLog('尚未載入磁帶。', 'bad');
  const id = TP.id;
  if (TP.replay) return wsLog('此磁帶已完成。', '');
  if (id === 't04') {
    if (!TP.marked.cutSeen) { TP.fails++; return wsLog('尚未偵測到異常頻率。請先完整播放。', 'bad'); }
    if (kv.lp > 110) { TP.fails++; wsLog('人聲殘響干擾，無法鎖定低頻。（低通需低於 100Hz）', 'bad'); return failHint(); }
    TP.marked.res = 1; wsLog('異常頻率已標記：38–61Hz', 'ok'); AU.beep(1500, .06, .1); AU.loopGain('lowres', 0, 2); setTimeout(() => AU.loop('lowres', false), 3000);
  } else if (id === 'tdir') {
    wsLog(notchOK() ? '此磁帶不需要標記。完成降噪後請直接儲存。' : '此磁帶不需要標記。', '');
  } else if (id === 't09') {
    const tp = TAPES.t09; const tu = tuned();
    const isAct = s => s.tr && TP.fired.has(s) && TP.pos >= s.at && TP.pos <= (s._end || s.at + 3) + .4;
    const active = tp.segs.find(s => isAct(s) && s.tr === tu) || tp.segs.find(isAct);
    if (!TP.playing || !active) { TP.fails++; wsLog('目前沒有人聲。請在說話時標記。', 'bad'); return failHint(); }
    if (!tu) { TP.fails++; wsLog('兩條音軌仍重疊，無法分離。', 'bad'); return failHint(); }
    if (active.tr !== tu) { TP.fails++; wsLog('目前說話的不是這個頻段的聲音。', 'bad'); return; }
    if (TP.marked[tu]) return wsLog('音軌 ' + tu + ' 已標記過。');
    TP.marked[tu] = 1; AU.beep(1500, .06, .1);
    wsLog(tu === 'A' ? '音軌 A 已分離　聲紋比對：周明哲（09）96.1%' : '音軌 B 已分離　聲紋比對：林默（本人）97.6%', tu === 'B' ? 'odd' : 'ok');
  }
}
function failHint() { if (TP.fails >= 2) { analyze(true); } }
function analyze(auto) {
  if (!TP.id) return wsLog('尚未載入磁帶。', 'bad');
  TP.analyzeT = T + 8;
  const m = { t04: '分析：3 次瞬態衝擊。停止後 38–61Hz 持續共振（頻譜左側亮起處）。', tdir: '分析：120Hz 交流聲與 240Hz 諧波遮蔽人聲。將「陷波」對準 120Hz。', t09: '分析：兩組聲紋重疊，共振峰集中於約 500Hz 與約 1.8kHz。' }[TP.id];
  wsLog((auto ? '［自動提示］' : '') + m, '');
}
function saveBtn() {
  if (!TP.id) return wsLog('尚未載入磁帶。', 'bad');
  const id = TP.id; if (TP.replay) return wsLog('檔案已儲存過。');
  let ok = false;
  if (id === 't04') { if (!TP.marked.quiz) wsLog('尚未記錄敲擊次數。', 'bad'); else if (!TP.marked.res) wsLog('尚未標記異常頻率。', 'bad'); else ok = true; }
  if (id === 'tdir') { if (TP.heardHidden < 1) { TP.fails++; wsLog(notchOK() ? '請在消除雜訊的狀態下完整播放一次。' : '修復不完整：仍有交流雜訊。', 'bad'); failHint(); } else ok = true; }
  if (id === 't09') { if (!TP.marked.A || !TP.marked.B) { wsLog('尚未分離兩條音軌（A、B 各需標記一次）。', 'bad'); } else ok = true; }
  if (!ok) return;
  stopTape(true); S.tapes[id] = 'done'; AU.beep(1046, .06, .09); setTimeout(() => AU.beep(1318, .06, .12), 120);
  wsLog('檔案已儲存　→　/B3/restore/' + id + '.wav', 'ok'); toast('檔案已儲存');
  TP.replay = true; renderInbox(); $('#wsGoal').innerHTML = '已完成。';
}

/* ================= 監視器 ================= */
const camBuf = mkCanvas(1024, 576), cb = camBuf.getContext('2d');
const camC = $('#camCanvas'), cc = camC.getContext('2d');
const CAMN = { 1: '地下走廊', 2: '防爆門', 3: '盥洗室外', 4: '監測室' };
function buildCamTabs() { const t = $('#camTabs'); t.innerHTML = ''; for (let i = 1; i <= 4; i++) { const b = document.createElement('button'); b.textContent = 'CAM 0' + i; b.title = CAMN[i]; b.onclick = () => switchCam(i); t.appendChild(b); } refreshCamTabs(); }
function refreshCamTabs() { [...$('#camTabs').children].forEach((b, i) => b.classList.toggle('on', i + 1 === S.cam && !S.grid)); }
const camVisits = [];
function switchCam(i) {
  if (S.grid || S.camLock) return;
  if (S.cam !== i) { AU.staticBurst(.12, .5); S.camGlitch = Math.max(S.camGlitch, .5); }
  S.cam = i; S.camZoom = 1; refreshCamTabs(); camVisits.push({ t: T, c: i });
  S.camSeen = T;
  // 條件事件 02：反覆查看同一攝影機
  if ((i === 1 || i === 2) && T > (S.c02cd || 0)) { const n = camVisits.filter(v => v.c === i && T - v.t < 40).length; if (n >= 4) { S.shadowOff[i] = rnd(14, 26) * (Math.random() < .5 ? -1 : 1); S.c02cd = T + 90; AU.thud(.2, 'far', .3); } }
  // 條件事件 01
  if (i === 1 && S.c01 === 'pending') { S.c01 = 'run'; condEvent01(); }
}
function openCCTV() { if (S.blinking || !S.flags.cctvOn) return; closePanels(); $('#cctv').hidden = false; S.lastCCTV = T; S.cctvOpenT = T; refreshCamTabs(); AU.clunk(.5); AU.staticBurst(.2, .5); switchCam(S.cam); }
function closeCCTV() { if (S.grid) return; $('#cctv').hidden = true; S.lastCCTV = T; }
const cctvOpen = () => !$('#cctv').hidden;
async function condEvent01() { S.c01lights = 1; AU.zap(.6); await wait(1.6); S.c01lights = 0; S.c01fig = 1; await wait(4); S.c01fig = 0; S.c01 = 'done:' + S.ch; }
camC.addEventListener('wheel', e => { e.preventDefault(); S.camZoom = clamp(S.camZoom - Math.sign(e.deltaY) * .15, 1, 2.6); }, { passive: false });
camC.addEventListener('pointermove', e => { const r = camC.getBoundingClientRect(); S.camMX = (e.clientX - r.left) / r.width; S.camMY = (e.clientY - r.top) / r.height; });

/* ================= 閥門 ================= */
const vc = $('#valveCanvas'), vx = vc.getContext('2d'); const V = { ang: 0, total: 0, drag: false, last: 0, q: 0 };
function openValve() { closePanels(); $('#valve').hidden = false; }
function closeValve() { $('#valve').hidden = true; V.drag = false; S.dragging = false; }
vc.addEventListener('pointerdown', e => { V.drag = true; S.dragging = true; vc.setPointerCapture(e.pointerId); V.last = vAng(e); });
vc.addEventListener('pointermove', e => { if (!V.drag || S.blinking) return; const a = vAng(e); let d = a - V.last; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; V.last = a; if (d > 0 && !S.flags.valveDone) { V.ang += d; V.total += d; const q = Math.floor(V.total / (Math.PI / 2)); if (q > V.q) { V.q = q; AU.creak(.3, .9, .45); S.cor.exposure = Math.min(100, S.cor.exposure + 2.5); } if (V.total >= Math.PI * 6) valveDone(); } });
const vEnd = () => { V.drag = false; S.dragging = false; }; vc.addEventListener('pointerup', vEnd); vc.addEventListener('pointercancel', vEnd);
function vAng(e) { const r = vc.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height * .48, e.clientX - r.left - r.width / 2); }
function valveDone() { S.flags.valveDone = 1; AU.clang('room', .2, .5); toast('氧氣供應已恢復'); }
function drawValve() {
  const w = 520, h = 420; vx.fillStyle = '#10140f'; vx.fillRect(0, 0, w, h);
  vx.fillStyle = '#2a2e28'; vx.fillRect(40, 20, 440, 380); vx.strokeStyle = '#000'; vx.lineWidth = 3; vx.strokeRect(40, 20, 440, 380);
  const p = clamp(V.total / (Math.PI * 6), 0, 1);
  vx.save(); vx.translate(260, 200); vx.rotate(V.ang);
  vx.strokeStyle = '#7a1c14'; vx.lineWidth = 22; vx.beginPath(); vx.arc(0, 0, 130, 0, Math.PI * 2); vx.stroke();
  vx.strokeStyle = '#a4321f'; vx.lineWidth = 8; vx.beginPath(); vx.arc(0, 0, 134, 0, Math.PI * 2); vx.stroke();
  for (let i = 0; i < 5; i++) { vx.rotate(Math.PI * 2 / 5); vx.fillStyle = '#6d1a12'; vx.fillRect(-7, 0, 14, 128); }
  vx.fillStyle = '#555'; vx.beginPath(); vx.arc(0, 0, 26, 0, Math.PI * 2); vx.fill(); vx.restore();
  // gauge
  vx.fillStyle = '#ddd8c4'; vx.beginPath(); vx.arc(430, 70, 34, 0, Math.PI * 2); vx.fill(); vx.strokeStyle = '#111'; vx.lineWidth = 2; vx.stroke();
  vx.save(); vx.translate(430, 70); vx.rotate(-Math.PI * .75 + p * Math.PI * 1.5); vx.strokeStyle = '#b00'; vx.beginPath(); vx.moveTo(0, 0); vx.lineTo(0, -28); vx.stroke(); vx.restore();
  vx.fillStyle = '#ddd'; vx.font = '18px "Noto Sans TC"'; vx.fillText('V-3　供氧', 60, 50);
  $('#valveTxt').textContent = S.flags.valveDone ? '壓力：100%　供氧已恢復' : `壓力：${Math.round(p * 100)}%　（順時針轉 3 圈）`;
}

/* ================= 眨眼 ================= */
function canBlink() { return started && !paused && !S.blinking && S.scene !== 'black'; }
async function blink(len = .34) {
  if (S.blinking) return; S.blinking = true;
  document.documentElement.style.setProperty('--lid', (len * .32).toFixed(2) + 's');
  document.body.classList.add('closed');
  await wait(len * .45);
  while (blinkHooks.length) { try { blinkHooks.shift()(); } catch (e) { console.error(e); } }
  S.dry = 3; if (S.dryHold) S.dryHold = 0; S.dryTarget = 0;
  await wait(len * .3);
  document.body.classList.remove('closed');
  await wait(len * .32);
  S.blinking = false; S.blinkCount = (S.blinkCount || 0) + 1;
  while (blinkWaiters.length) blinkWaiters.shift()();
}
const nextBlink = fn => blinkHooks.push(fn);
function dryRate() { const base = { story: .36, standard: .55, hard: .8 }[SET.diff] || .55; let r = base * SET.dryMul / 100; if (!$('#ws').hidden || cctvOpen()) r *= 1.25; if (S.reading) r *= .3; if (S.alert) r *= 1.4; return r; }

/* ================= 互動熱點 ================= */
let MX = W / 2, MY = H / 2, mxn = 0, myn = 0, sMX = 0, sMY = 0;
const view = { sc: 1.05, ox: 0, oy: 0 };
const keysRect = () => S.keysMoved ? [322, 568, 100, 60] : [90, 555, 100, 60];
const HOT = {
  room: [
    { id: 'rules', r: [578, 425, 80, 48], lab: '值班守則', act: () => { openDoc('rules', () => { S.flags.readRules = 1; }); } },
    { id: 'cctv', r: [498, 388, 88, 64], lab: '監視器主機（C）', act: () => openCCTV() },
    { id: 'crt', r: [232, 250, 272, 205], lab: '聲紋工作站', act: () => openWS() },
    { id: 'deck', r: [40, 415, 260, 130], lab: '磁帶播放器', act: () => openWS() },
    { id: 'inbox', r: [405, 460, 125, 70], lab: '收件匣磁帶', act: () => openWS() },
    { id: 'phones', r: [262, 495, 145, 80], lab: '耳機', act: () => openWS() },
    { id: 'keys', r: keysRect, lab: '鑰匙', act: keysAct },
    { id: 'drawer', r: [205, 640, 190, 116], lab: '抽屜', act: () => openDoc('clue1') },
    { id: 'chair', r: [835, 385, 212, 310], lab: '多出來的椅子', en: () => S.flags.chairShown, act: chairAct },
    { id: 'window', r: [1150, 60, 194, 560], lab: '窗戶', act: windowAct },
    { id: 'paper', r: [975, 712, 125, 44], lab: '地上的紙', act: () => openDoc('floor') },
  ],
  door: [{ id: 'door', r: [470, 90, 404, 650], lab: () => S.flags.doorUnlocked ? '打開門' : '監測室門', act: doorAct }],
  bath: [
    { id: 'scratch', r: [205, 462, 345, 40], lab: '鏡框下緣', act: () => openDoc('clue4') },
    { id: 'sink', r: [232, 480, 395, 230], lab: () => !S.water ? '打開水龍頭' : !S.flags.washed ? '洗臉' : '洗手台', act: sinkAct },
    { id: 'mirror', r: [205, 35, 340, 425], lab: '鏡子', act: mirrorAct },
    { id: 'switch', r: [85, 320, 70, 96], lab: '緊急照明開關', en: () => S.powerOff, act: emergencyAct },
    { id: 'stall', r: [1000, 170, 230, 500], lab: '隔間', act: () => mono(S.flags.emergency ? '……空的。' : '隔間裡太暗了，看不清楚。') },
    { id: 'exit', r: [0, 570, 200, 186], lab: '離開盥洗室', act: bathExit },
  ],
  counter: [
    { id: 'sched', r: [560, 470, 220, 110], lab: '值班表', act: () => openDoc('schedule', () => { S.flags.readSched = 1; }) },
    { id: 'cwin', r: [380, 70, 580, 300], lab: '窗戶', act: () => mono('天應該亮了。') },
  ],
};
function hotAt(x, y) {
  const list = S.scene === 'room' && S.view === 'door' ? HOT.door : HOT[S.scene]; if (!list) return null;
  let ix = x, iy = y; if ((S.scene === 'room' && S.view !== 'door') || S.scene === 'bath') { ix = (x - view.ox) / view.sc; iy = (y - view.oy) / view.sc; }
  for (const h of list) { if (h.en && !h.en()) continue; const r = typeof h.r === 'function' ? h.r() : h.r; if (ix >= r[0] && ix <= r[0] + r[2] && iy >= r[1] && iy <= r[1] + r[3]) return h; }
  return null;
}
function anyPanel() { return !$('#ws').hidden || !$('#cctv').hidden || !$('#valve').hidden || !$('#doc').hidden || !$('#log').hidden || !$('#choice').hidden; }
function closePanels() { closeWS(); if (!S.grid) $('#cctv').hidden = true; closeValve(); }
function interact(h) { if (!h || S.blinking || S.lockInput) return; h.act(); }
function keysAct() { if (S.keysMoved) mono(S.ch === 'act1' ? '……我剛剛有動過鑰匙嗎？' : '守則說不要把鑰匙帶離托盤。……它已經不在托盤裡了。'); else mono('門的鑰匙。守則說不要帶離托盤。'); }
let chairClicks = 0;
function chairAct() { chairClicks++; mono(['守則第四條：不要坐，也不要移動它。', '……椅面是溫的。', '我不會坐的。'][Math.min(2, chairClicks - 1)]); if (chairClicks === 2) AU.rustle(.6, .5, 1); }
function windowAct() { const n = (S.flags.win = (S.flags.win || 0) + 1); mono(n === 1 ? '雨一直沒停。' : n === 2 ? '……這裡是地下三樓。為什麼會有窗？' : '窗外什麼都沒有。連雨聲都像錄好的。'); }
function doorAct() {
  if (S.lockInput) return;
  if (S.flags.doorUnlocked && (S.ch === 'act3' || S.ch === 'ending')) { AU.doorCreak(0, .6, 1.6); S.doorOpen = 0; tween(S, 'doorOpen', 1, 1); S.lockInput = true; wait(1.1).then(() => { S.lockInput = false; S.go = S.ch === 'ending' ? 'counter' : 'corridor'; }); return; }
  AU.handle(0, .8); S.handle = 1; mono(S.ch === 'act4' ? '……門沒有鎖嗎？' : '鎖著。');
}

/* ================= 浴室互動 ================= */
let mirrorPeeks = 0;
function sinkAct() {
  if (!S.water) { S.water = true; AU.loop('water', true); mono('水很冰。'); return; }
  if (!S.flags.washed) { S.flags.washed = 1; AU.splash(1); blink(1.1).then(() => AU.splash(.6)); return; }
  mono(S.waterRed > .5 ? '……不是鐵鏽。' : '水一直流著。');
}
function mirrorAct() {
  if (!S.flags.washed) { mirrorPeeks++; mono(mirrorPeeks === 1 ? '鏡子起霧了。' : mirrorPeeks === 2 ? '我轉頭的時候……鏡子裡的我慢了一點？' : mirrorPeeks === 3 ? '又慢了。比剛才更慢。' : '……不要再測試了。'); if (mirrorPeeks >= 2) S.fog = Math.max(.75, S.fog - .08); return; }
  mono(S.mirrorText ? '不要回頭。' : '……');
}
function emergencyAct() { if (S.flags.emergency) return; S.flags.emergency = 1; AU.clunk(1); }
function bathExit() { if (!S.flags.emergency) { mono(S.flags.washed ? '……門在哪？太暗了。' : '先洗把臉。眼睛快睜不開了。'); return; } S.go = 'return'; }

/* ================= 走廊 ================= */
const COR_LEN = 74;
const LIGHTS = []; for (let z = 3; z < COR_LEN; z += 6) LIGHTS.push({ z, on: 1, fl: 0 });
const PROPS = [
  { id: 'roomdoor', end: 'W' },
  { id: 'cab', z: 22.5, w: 1.8, side: -1, kind: 'cab', lab: '檔案櫃', act: () => openDoc('clue2') },
  { z: 12, w: 1.1, side: 1, kind: 'door' }, { z: 33, w: 1.1, side: -1, kind: 'door' }, { z: 43, w: 1.1, side: 1, kind: 'door' },
  { id: 'box', z: 52.2, w: .9, side: 1, kind: 'box', lab: '控制箱旁的便條', act: () => { openDoc('clue3'); if (!S.flags.zhouExtra) { S.flags.zhouExtra = 1; S.zhouExtraPending = 1; } } },
  { id: 'valve', z: 54.6, w: 1.2, side: 1, kind: 'valve', lab: () => S.flags.valveDone ? '控制閥門 V-3（已恢復）' : '控制閥門 V-3', act: () => { if (!S.flags.valveDone) openValve(); else mono('供氧已恢復。'); } },
  { id: 'bathdoor', z: 62, w: 1.3, side: -1, kind: 'bath', lab: '盥洗室', act: () => { if (!S.flags.valveDone) mono('先處理閥門。'); else if (S.ch === 'corridor') S.go = 'bath'; else mono('不要回去。'); } },
];
function nearProp() {
  const c = S.cor; if (S.scene !== 'corridor') return null;
  if (c.dir < 0 && c.z < 2.2) return { lab: '進入監測室', act: () => { if (S.ch === 'return') S.go = 'act4'; } };
  for (const p of PROPS) { if (!p.act) continue; const mid = p.z + p.w / 2; const d = (mid - c.z) * c.dir; if (d > -.2 && d < 2.6) return p; }
  return null;
}
function lightLevel(z) { let b = .045; for (const L of LIGHTS) { const on = L.on * (L.fl > 0 ? (Math.random() < .5 ? .2 : 1) : 1); if (on > 0) b += on * Math.exp(-((z - L.z) ** 2) / 8); } return Math.min(1.15, b); }
let FOGD = 15;
function shade(rgb, k, d, red) { const f = Math.exp(-d / FOGD); let r = rgb[0] * k * f, g = rgb[1] * k * f, b = rgb[2] * k * f; if (red) { r = r * 1.25 + 10 * k * f; g *= .45; b *= .45; } return `rgb(${r | 0},${g | 0},${b | 0})`; }
function drawCorridor(g, cam, o = {}) {
  const Wd = g.canvas.width, Hd = g.canvas.height, f = Hd * .92, cxp = Wd / 2 + (cam.yaw || 0), cyp = Hd / 2 + (cam.pitch || 0) + (cam.bob || 0);
  const hw = 1.5, ch = 2.7, eye = cam.eye, dir = cam.dir, red = o.red; FOGD = o.fogD || 15;
  g.fillStyle = '#000'; g.fillRect(0, 0, Wd, Hd);
  const endZ = dir > 0 ? COR_LEN : -.4; const endD = (endZ - cam.z) * dir; const maxD = Math.min(34, endD);
  const P = (X, Y, d) => [cxp + X * dir * f / d, cyp - (Y - eye) * f / d];
  const quad = (a, b, c2, d2, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c2[0], c2[1]); g.lineTo(d2[0], d2[1]); g.closePath(); g.fill(); };
  const lightAt = z => o.dark ? .02 : lightLevel(z) * (o.lm ?? 1);
  if (endD < 34) {
    const k = lightAt(endZ - dir * 1.5);
    const a = P(-hw, ch, endD), b = P(hw, 0, endD);
    g.fillStyle = shade([88, 98, 88], k, endD, red); g.fillRect(Math.min(a[0], b[0]), a[1], Math.abs(b[0] - a[0]), b[1] - a[1]);
    if (dir > 0) { const w1 = P(-.7, 2.2, endD), w2 = P(.7, 1.1, endD); g.fillStyle = '#000'; g.fillRect(Math.min(w1[0], w2[0]), w1[1], Math.abs(w2[0] - w1[0]), w2[1] - w1[1]); g.strokeStyle = shade([60, 66, 60], k, endD); g.lineWidth = 2; g.strokeRect(Math.min(w1[0], w2[0]), w1[1], Math.abs(w2[0] - w1[0]), w2[1] - w1[1]); }
    else { const d1 = P(-.55, 2.1, endD), d2 = P(.55, 0, endD); g.fillStyle = shade([70, 78, 74], k * 1.2, endD, red); g.fillRect(Math.min(d1[0], d2[0]), d1[1], Math.abs(d2[0] - d1[0]), d2[1] - d1[1]); g.fillStyle = shade([200, 220, 200], k, endD); g.font = `${Math.max(8, 160 / endD) | 0}px "Noto Sans TC"`; g.textAlign = 'center'; g.fillText('B3 監測室', (d1[0] + d2[0]) / 2, d1[1] - 6); g.fillStyle = o.roomLight ? 'rgba(160,255,190,.6)' : 'rgba(60,90,70,.6)'; const sw = P(.42, 1.05, endD); g.fillRect(sw[0] - 2, sw[1] - 2, 5, 5); }
  }
  for (let d1 = maxD; d1 > .35; d1 -= 1) {
    const d0 = Math.max(.35, d1 - 1), zm = cam.z + dir * (d0 + d1) / 2, k = lightAt(zm), dm = (d0 + d1) / 2;
    quad(P(-hw, 0, d0), P(hw, 0, d0), P(hw, 0, d1), P(-hw, 0, d1), shade([58, 62, 54], k, dm, red));
    quad(P(-hw, ch, d0), P(hw, ch, d0), P(hw, ch, d1), P(-hw, ch, d1), shade([40, 44, 40], k * .8, dm, red));
    quad(P(-hw, 0, d0), P(-hw, ch, d0), P(-hw, ch, d1), P(-hw, 0, d1), shade([84, 94, 82], k, dm, red));
    quad(P(hw, 0, d0), P(hw, ch, d0), P(hw, ch, d1), P(hw, 0, d1), shade([80, 90, 80], k, dm, red));
    // baseboard + pipe + seam
    quad(P(-hw, 0, d0), P(-hw, .25, d0), P(-hw, .25, d1), P(-hw, 0, d1), shade([40, 42, 38], k, dm, red));
    quad(P(hw, 0, d0), P(hw, .25, d0), P(hw, .25, d1), P(hw, 0, d1), shade([40, 42, 38], k, dm, red));
    quad(P(hw, 2.35, d0), P(hw, 2.5, d0), P(hw, 2.5, d1), P(hw, 2.35, d1), shade([66, 58, 50], k, dm, red));
    const zi = Math.floor(zm), hsh = n => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };
    if (hsh(zi) < .4) { const top = .3 + hsh(zi + 7) * 1.4; quad(P(-hw, .25, d0), P(-hw, top, d0), P(-hw, top * .8, d1), P(-hw, .25, d1), shade([62, 66, 52], k, dm, red)); }
    if (hsh(zi + 3) < .3) { const top = 2.7 - hsh(zi + 5) * .9; quad(P(hw, top, d0), P(hw, 2.35, d0), P(hw, 2.35, d1), P(hw, top + .2, d1), shade([58, 60, 50], k, dm, red)); }
    const s1 = P(-hw, 0, d0), s2 = P(hw, 0, d0); g.strokeStyle = shade([30, 32, 28], k, d0); g.lineWidth = 1; g.beginPath(); g.moveTo(s1[0], s1[1]); g.lineTo(s2[0], s2[1]); g.stroke();
  }
  const items = [];
  for (const L of LIGHTS) { const d = (L.z - cam.z) * dir; if (d > (o.minL || .5) && d < maxD) items.push({ d, t: 'L', L }); }
  for (const p of PROPS) { if (!p.z) continue; const d = (p.z + p.w / 2 - cam.z) * dir; if (d > -1 && d < maxD) items.push({ d, t: 'P', p }); }
  (o.figs || []).forEach(fg => { const d = (fg.z - cam.z) * dir; if (d > .6 && d < maxD) items.push({ d, t: 'F', fg }); });
  items.sort((a, b) => b.d - a.d);
  for (const it of items) {
    if (it.t === 'L') { const L = it.L, on = !o.dark && L.on * (L.fl > 0 ? (Math.random() < .5 ? 0 : 1) : 1) * (o.lm ?? 1); const a = P(-.3, ch - .01, it.d - .5), b = P(.3, ch - .01, it.d - .5), c2 = P(.3, ch - .01, it.d + .5), d2 = P(-.3, ch - .01, it.d + .5); quad(a, b, c2, d2, on > .1 ? (red ? '#ffb0a0' : '#e6fff0') : '#2a2f2b'); if (on > .1) { const p0 = P(0, ch, it.d); const gr = g.createRadialGradient(p0[0], p0[1], 2, p0[0], p0[1], 260 / it.d); gr.addColorStop(0, red ? 'rgba(255,120,100,.25)' : 'rgba(200,255,220,.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(p0[0] - 300, p0[1] - 300, 600, 600); } }
    else if (it.t === 'P') drawProp(g, it.p, cam, P, lightAt, red);
    else { const fg = it.fg; const k = Math.max(.15, lightAt(fg.z)); const p = P(fg.x || 0, 0, it.d); drawPerson(g, p[0], p[1], 1.75 * f / it.d, { alpha: (fg.alpha ?? .92) * Math.min(1, k * 1.6 + .3), headUp: fg.headUp ?? 1, face: fg.face, blur: fg.blur, rim: fg.rim }); }
  }
}
function drawProp(g, p, cam, P, lightAt, red) {
  const dir = cam.dir, X = p.side * 1.5, z0 = p.z, z1 = p.z + p.w;
  const d0 = (z0 - cam.z) * dir, d1 = (z1 - cam.z) * dir; const dn = Math.max(.3, Math.min(d0, d1)), df = Math.max(.3, Math.max(d0, d1));
  if (df < .35) return;
  const k = lightAt((z0 + z1) / 2);
  const panel = (y0, y1, col, inset = 0) => { const a = P(X, y1, dn + inset), b = P(X, y1, df - inset), c = P(X, y0, df - inset), d = P(X, y0, dn + inset); g.fillStyle = col; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.closePath(); g.fill(); return [a, b, c, d]; };
  const dm = (dn + df) / 2;
  if (p.kind === 'door' || p.kind === 'bath') { panel(0, 2.15, shade([56, 62, 58], k, dm, red)); panel(.05, 2.05, shade(p.kind === 'bath' ? [74, 70, 60] : [64, 70, 66], k, dm, red), .08); if (p.kind === 'bath') { const pts = panel(2.2, 2.45, shade([200, 200, 180], k, dm)); g.fillStyle = '#111'; const mx = (pts[0][0] + pts[1][0]) / 2, my = (pts[0][1] + pts[3][1]) / 2; g.font = `${Math.max(7, 90 / dm) | 0}px "Noto Sans TC"`; g.textAlign = 'center'; g.fillText('盥洗室', mx, my + 4); } }
  else if (p.kind === 'cab') { panel(0, 1.4, shade([70, 74, 70], k, dm, red)); for (let i = 0; i < 3; i++) panel(.12 + i * .43, .48 + i * .43, shade([92, 96, 90], k, dm, red), .1); }
  else if (p.kind === 'box') { panel(1.1, 1.7, shade([90, 96, 84], k, dm, red)); panel(1.25, 1.45, shade([220, 210, 170], k, dm), .25); }
  else if (p.kind === 'valve') { panel(.6, 1.8, shade([60, 64, 58], k, dm, red)); const c = P(X, 1.2, dm); const r = .45 * (g.canvas.height * .92) / dm; g.strokeStyle = shade([150, 40, 30], Math.max(k, .4), dm); g.lineWidth = Math.max(2, r * .16); g.beginPath(); g.ellipse(c[0], c[1], r * .35, r, 0, 0, Math.PI * 2); g.stroke(); }
}
function drawPerson(g, x, yF, h, o = {}) {
  const a = o.alpha ?? .9; if (a <= 0.01) return;
  g.save(); g.globalAlpha = a; g.fillStyle = o.col || '#050605';
  const hu = o.headUp ?? 1, hy = yF - h * .9 + (1 - hu) * h * .045, hx = x + (1 - hu) * h * .01;
  if (o.blur) { g.filter = 'blur(3px)'; }
  if (o.rim) { g.shadowColor = o.rim; g.shadowBlur = Math.max(4, h * .02); }
  g.beginPath(); g.ellipse(hx, hy, h * .055, h * .07, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(x - h * .04, yF - h * .83); g.quadraticCurveTo(x - h * .14, yF - h * .82, x - h * .13, yF - h * .7); g.lineTo(x - h * .12, yF - h * .45); g.lineTo(x - h * .09, yF - h * .44); g.lineTo(x - h * .07, yF);
  g.lineTo(x - h * .02, yF); g.lineTo(x, yF - h * .42); g.lineTo(x + h * .02, yF); g.lineTo(x + h * .07, yF); g.lineTo(x + h * .09, yF - h * .44); g.lineTo(x + h * .12, yF - h * .45); g.lineTo(x + h * .13, yF - h * .7); g.quadraticCurveTo(x + h * .14, yF - h * .82, x + h * .04, yF - h * .83); g.closePath(); g.fill();
  g.shadowBlur = 0; if (o.face && hu > .6) { g.fillStyle = 'rgba(220,230,220,.55)'; g.beginPath(); g.arc(hx - h * .02, hy - h * .005, h * .007, 0, 7); g.arc(hx + h * .02, hy - h * .005, h * .007, 0, 7); g.fill(); }
  g.restore();
}
function drawSeated(g, x, y, s, o = {}) { // 從背後看的坐姿（頭肩）
  g.save(); g.globalAlpha = o.alpha ?? .93; g.fillStyle = o.col || '#060706';
  const yaw = o.yaw || 0, hu = o.headUp ?? 1;
  const hy = y + (1 - hu) * 16 * s;
  g.beginPath(); g.ellipse(x + yaw * 8 * s, hy, 34 * s, 42 * s, 0, 0, 7); g.fill();
  g.beginPath(); g.moveTo(x - 22 * s, y + 30 * s); g.quadraticCurveTo(x - 82 * s, y + 40 * s, x - 86 * s, y + 90 * s); g.lineTo(x - 80 * s, y + 210 * s); g.lineTo(x + 80 * s, y + 210 * s); g.lineTo(x + 86 * s, y + 90 * s); g.quadraticCurveTo(x + 82 * s, y + 40 * s, x + 22 * s, y + 30 * s); g.closePath(); g.fill();
  if (o.face) { const fg = g.createRadialGradient(x, hy, 2, x, hy + 4 * s, 34 * s); fg.addColorStop(0, 'rgba(150,158,146,.62)'); fg.addColorStop(1, 'rgba(60,64,58,0)'); g.fillStyle = fg; g.beginPath(); g.ellipse(x, hy + 3 * s, 25 * s, 33 * s, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,.85)'; g.beginPath(); g.ellipse(x - 9 * s, hy - 3 * s, 6 * s, 4.5 * s, 0, 0, 7); g.ellipse(x + 9 * s, hy - 3 * s, 6 * s, 4.5 * s, 0, 0, 7); g.fill(); }
  else if (Math.abs(yaw) > .35) { g.fillStyle = 'rgba(170,180,166,.35)'; g.beginPath(); g.ellipse(x + yaw * 30 * s, hy + 4 * s, 8 * s, 24 * s, 0, 0, 7); g.fill(); }
  g.restore();
}

/* ================= 場景繪製 ================= */
const doorBg = mkCanvas(W, H); (function () {
  const g = doorBg.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#1d221e'); gr.addColorStop(1, '#0d100e'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2200; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '0,0,0'},${Math.random() * .05})`; g.fillRect(Math.random() * W, Math.random() * H, rnd(2, 30), rnd(2, 30)); }
  g.fillStyle = '#0a0c0b'; g.fillRect(0, 690, W, 66);
  g.fillStyle = '#2b2f2b'; g.fillRect(450, 70, 444, 640);
  const dg = g.createLinearGradient(470, 0, 874, 0); dg.addColorStop(0, '#3e4540'); dg.addColorStop(.5, '#4a524c'); dg.addColorStop(1, '#353b37'); g.fillStyle = dg; g.fillRect(472, 90, 400, 620);
  g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3; g.strokeRect(490, 110, 364, 580); g.strokeRect(490, 400, 364, 290);
  for (let x = 500; x < 860; x += 44) for (const y of [118, 682, 408]) { g.fillStyle = '#222'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.15)'; g.beginPath(); g.arc(x - 1, y - 1, 1.6, 0, 7); g.fill(); }
  g.fillStyle = '#050706'; g.fillRect(600, 150, 144, 150); g.strokeStyle = '#1a1d1b'; g.lineWidth = 8; g.strokeRect(600, 150, 144, 150);
  g.strokeStyle = 'rgba(120,130,120,.18)'; g.lineWidth = 1; for (let i = -150; i < 150; i += 18) { g.beginPath(); g.moveTo(600 + i, 150); g.lineTo(744 + i, 300); g.stroke(); g.beginPath(); g.moveTo(744 - i, 150); g.lineTo(600 - i, 300); g.stroke(); }
  g.fillStyle = '#4a5048'; g.fillRect(450, 70, 22, 640); g.fillRect(872, 70, 22, 640); g.fillRect(450, 70, 444, 20);
  g.fillStyle = '#c9c2a8'; g.fillRect(585, 30, 174, 30); g.fillStyle = '#1a1a14'; g.font = '700 18px "Noto Sans TC"'; g.textAlign = 'center'; g.fillText('B3　監測室', 672, 52);
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(90,40,20,${Math.random() * .25})`; g.fillRect(472 + Math.random() * 400, 400 + Math.random() * 300, rnd(1, 4), rnd(8, 60)); }
})();
const cornerMask = mkCanvas(W, H); (function () {
  const g = cornerMask.getContext('2d'), d = g.createImageData(W, H), sm = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  for (let y = 0; y < H; y++) { const vy = sm((y - 150) / 130); for (let x = 700; x < 1170; x++) { const hx = Math.min(sm((x - 735) / 120), sm((1160 - x) / 45)); const a = .95 * hx * vy; if (a <= 0) continue; const i = (y * W + x) * 4; d.data[i] = 3; d.data[i + 1] = 5; d.data[i + 2] = 4; d.data[i + 3] = a * 255; } }
  g.putImageData(d, 0, 0);
})();
function drawRoom() {
  const base = S.keysMoved ? IMG.roomNK : IMG.room; cx.drawImage(base, 0, 0, W, H);
  if (S.keysMoved && IMG.keys) { cx.save(); cx.translate(372, 598); cx.rotate(.45); cx.drawImage(IMG.keys, -47, -26); cx.restore(); if (S.keyGlint > 0) { cx.fillStyle = `rgba(255,240,200,${S.keyGlint * .5})`; cx.beginPath(); cx.arc(372, 598, 50, 0, 7); cx.fill(); } }
  if (S.seatSink > 0) { const s = S.seatSink; cx.drawImage(base, 840, 492, 195, 90, 840, 492 + s * 7, 195, 90 - s * 7); cx.fillStyle = `rgba(0,0,0,${.4 * s})`; cx.beginPath(); cx.ellipse(938, 535 + s * 5, 72, 16 + s * 4, 0, 0, 7); cx.fill(); }
  if (S.chairGhost > 0) drawSeated(cx, 940, 430, .9, { alpha: S.chairGhost * .35, headUp: S.headsUp });
  if (S.cornerDark > 0) { cx.globalAlpha = S.cornerDark; cx.drawImage(cornerMask, 0, 0); cx.globalAlpha = 1; }
  // CRT 上的即時波形
  if ((TP.playing || AU.ctx && S.tapeVis) && AU.analyser) {
    cx.save(); cx.beginPath(); cx.moveTo(352, 276); cx.lineTo(490, 272); cx.lineTo(492, 420); cx.lineTo(354, 424); cx.closePath(); cx.clip();
    cx.fillStyle = 'rgba(4,22,12,.92)'; cx.fillRect(340, 260, 160, 170);
    const buf = new Uint8Array(512); AU.analyser.getByteTimeDomainData(buf); cx.strokeStyle = '#8dffb8'; cx.lineWidth = 2; cx.shadowColor = '#5f8'; cx.shadowBlur = 8; cx.beginPath();
    for (let i = 0; i < 512; i++) { const x = 354 + i / 511 * 136, y = 348 + (buf[i] - 128) / 128 * 60; i ? cx.lineTo(x, y) : cx.moveTo(x, y); } cx.stroke(); cx.restore();
  }
}
function drawDoorView() {
  cx.drawImage(doorBg, 0, 0);
  const op = S.doorOpen;
  if (op > 0) { cx.fillStyle = '#000'; cx.fillRect(472, 90, 400, 620); cx.save(); cx.translate(472, 0); cx.scale(1 - op * .85, 1); cx.drawImage(doorBg, 472, 90, 400, 620, 0, 90, 400, 620); cx.restore(); const gr = cx.createLinearGradient(472 + 400 * (1 - op * .85), 0, 872, 0); gr.addColorStop(0, 'rgba(60,70,60,.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); cx.fillStyle = gr; cx.fillRect(472 + 400 * (1 - op * .85), 90, 400, 620); }
  else {
    // handle + lock
    cx.save(); cx.translate(812, 440); cx.rotate(S.handle * .32); cx.fillStyle = '#9a9a8c'; cx.fillRect(-12, -9, 70, 18); cx.fillStyle = '#5a5a50'; cx.beginPath(); cx.arc(0, 0, 18, 0, 7); cx.fill(); cx.restore();
    cx.fillStyle = '#6a6250'; cx.fillRect(796, 480, 30, 52); cx.fillStyle = '#111'; cx.beginPath(); cx.arc(811, 498, 5, 0, 7); cx.fill(); cx.fillRect(809, 500, 4, 14);
    const un = S.flags.doorUnlocked || S.ch === 'act4'; cx.fillStyle = un ? '#4f6' : '#f33'; cx.shadowColor = cx.fillStyle; cx.shadowBlur = 10; cx.beginPath(); cx.arc(811, 545, 4, 0, 7); cx.fill(); cx.shadowBlur = 0;
  }
}
function drawBath() {
  cx.drawImage(IMG.bathClean, 0, 0, W, H);
  if (S.waterRed > 0) { cx.globalAlpha = S.waterRed; cx.drawImage(IMG.bath, 330, 480, 310, 232, 330, 480, 310, 232); cx.globalAlpha = 1; }
  if (S.figure > 0) { cx.globalAlpha = S.figure; cx.drawImage(IMG.bath, 980, 160, 250, 520, 980, 160, 250, 520); cx.globalAlpha = 1; }
  if (S.fog > 0) { cx.globalAlpha = S.fog; cx.drawImage(IMG.fog, 200, 28); cx.globalAlpha = 1; }
  if (S.mirrorText > 0) { cx.save(); cx.translate(372, 190); cx.rotate(-.06); cx.font = '900 64px "Noto Serif TC", serif'; cx.textAlign = 'center'; cx.fillStyle = `rgba(30,25,25,${.55 * S.mirrorText})`; cx.fillText('不要回頭', 3, 3); cx.fillStyle = `rgba(235,240,232,${.8 * S.mirrorText})`; cx.fillText('不要回頭', 0, 0); cx.restore(); }
  if (S.fingers > 0) { cx.save(); cx.globalAlpha = S.fingers * .85; cx.fillStyle = '#020202'; for (let i = 0; i < 4; i++) { cx.beginPath(); cx.ellipse(1250 + i * 16 - S.fingers * 30, 655 + i * 5, 34 * S.fingers + 6, 5, -.08, 0, 7); cx.fill(); } cx.restore(); }
  // emergency switch
  cx.fillStyle = '#3a3d38'; cx.fillRect(92, 328, 56, 80); cx.strokeStyle = '#111'; cx.lineWidth = 2; cx.strokeRect(92, 328, 56, 80);
  const lit = S.powerOff && !S.flags.emergency; cx.fillStyle = lit ? (Math.sin(T * 6) > 0 ? '#ff3b2f' : '#a01a12') : S.flags.emergency ? '#ffb0a0' : '#5a1a14'; if (lit) { cx.shadowColor = '#f33'; cx.shadowBlur = 22; } cx.fillRect(108, 350, 24, 34); cx.shadowBlur = 0;
  cx.fillStyle = '#ddd'; cx.font = '11px "Noto Sans TC"'; cx.textAlign = 'center'; cx.fillText('緊急照明', 120, 400);
}
function drawCounter() {
  const g = cx; const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#2a302b'); gr.addColorStop(1, '#141714'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.fillStyle = '#000'; g.fillRect(380, 70, 580, 300); g.strokeStyle = '#59605a'; g.lineWidth = 14; g.strokeRect(380, 70, 580, 300); g.lineWidth = 6; g.beginPath(); g.moveTo(670, 70); g.lineTo(670, 370); g.stroke();
  if (S.counterRefl > 0) { drawPerson(g, 600, 368, 250, { alpha: .22 * S.counterRefl, col: '#6f8276' }); drawPerson(g, 742, 372, 262, { alpha: .15 * S.counterRefl, col: '#6f8276' }); }
  g.fillStyle = 'rgba(220,255,230,.9)'; g.fillRect(480, 8, 380, 10);
  g.fillStyle = '#0b0d0b'; g.fillRect(1040, 110, 150, 56); g.fillStyle = '#ff5a48'; g.font = '44px VT323'; g.textAlign = 'center'; g.fillText('06:00', 1115, 152);
  g.fillStyle = '#4b3a2c'; g.fillRect(0, 440, W, 40); g.fillStyle = '#3a2c21'; g.fillRect(0, 480, W, 276);
  g.fillStyle = '#d8d2bc'; g.save(); g.translate(670, 525); g.rotate(-.05); g.fillRect(-100, -50, 200, 110); g.fillStyle = '#6a5a40'; g.fillRect(-30, -60, 60, 16); g.fillStyle = '#333'; for (let i = 0; i < 6; i++) g.fillRect(-80, -30 + i * 14, 120 + (i % 3) * 20, 3); g.restore();
  g.fillStyle = '#ccc'; g.font = '16px "Noto Sans TC"'; g.fillText('值班櫃檯', 220, 430);
}
function render() {
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
  const parallax = (S.scene === 'room' && S.view !== 'door') || S.scene === 'bath';
  if (parallax) { sMX = lerp(sMX, mxn, .06); sMY = lerp(sMY, myn, .06); view.ox = (W - W * view.sc) / 2 - sMX * W * .022; view.oy = (H - H * view.sc) / 2 - sMY * H * .016; cx.setTransform(view.sc, 0, 0, view.sc, view.ox, view.oy); }
  if (S.scene === 'room') { if (S.view === 'door') { cx.setTransform(1, 0, 0, 1, 0, 0); drawDoorView(); } else drawRoom(); }
  else if (S.scene === 'bath') drawBath();
  else if (S.scene === 'corridor') { const c = S.cor; const ld = c.look > .5 ? -c.dir : c.dir; drawCorridor(cx, { z: c.z, dir: ld, eye: c.crouch ? 1.15 : 1.6, bob: c.bob, yaw: sMX * -30 }, { red: S.ch === 'return' || S.alert && Math.sin(T * 4) > .3, figs: S.corFigs || [], roomLight: true }); }
  else if (S.scene === 'counter') drawCounter();
  else { cx.fillStyle = '#000'; cx.fillRect(0, 0, W, H); }
  cx.setTransform(1, 0, 0, 1, 0, 0);
  if (started && document.body.classList.contains('touch')) drawMarkers(parallax);
  // lighting
  let dark = 1 - S.light; if (S.flick > 0) dark = Math.max(dark, .82 * SET.flash / 100);
  if (dark > 0) { cx.fillStyle = `rgba(0,0,0,${clamp(dark, 0, .97)})`; cx.fillRect(0, 0, W, H); }
  if (S.scene === 'bath' && S.powerOff && !S.flags.emergency) { cx.setTransform(view.sc, 0, 0, view.sc, view.ox, view.oy); cx.fillStyle = Math.sin(T * 6) > 0 ? '#ff3b2f' : '#a01a12'; cx.shadowColor = '#f33'; cx.shadowBlur = 26; cx.fillRect(108, 350, 24, 34); cx.shadowBlur = 0; cx.fillStyle = 'rgba(255,90,70,.7)'; cx.font = '11px "Noto Sans TC"'; cx.textAlign = 'center'; cx.fillText('緊急照明', 120, 400); cx.setTransform(1, 0, 0, 1, 0, 0); }
  if (S.red > 0) { cx.globalCompositeOperation = 'multiply'; cx.fillStyle = `rgba(255,${(90 - S.red * 40) | 0},${(80 - S.red * 40) | 0},${S.red})`; cx.fillRect(0, 0, W, H); cx.globalCompositeOperation = 'source-over'; }
  // 乾燥殘影
  if (S.dry > 65 && S.scene !== 'black') { const k = (S.dry - 65) / 35 * SET.blur / 100; cx.globalAlpha = .22 * k; cx.drawImage(cv, 8 + k * 10 + Math.sin(T * 1.3) * 4, 2); cx.globalAlpha = 1; }
}

/* ================= CCTV 繪製 ================= */
const gazeHist = [];
function delayedGaze(sec) { for (let i = gazeHist.length - 1; i >= 0; i--) if (gazeHist[i].t <= T - sec) return gazeHist[i].g; return gazeHist.length ? gazeHist[0].g : 0; }
function renderCam(g, cam, w, h) {
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  const s1 = S.shadowOff[cam] || 0;
  if (cam === 1 || cam === 3) {
    const figs = [];
    if (cam === 1 && S.c1fig) figs.push(S.c1fig);
    if (cam === 1 && S.c01fig) figs.push({ z: 15, x: .4, alpha: .6, blur: true, rim: 'rgba(200,255,220,.35)' });
    if (S.fourLin) figs.push(cam === 1 ? { z: 6.5, x: 0, headUp: S.headsUp, face: true, rim: 'rgba(210,255,225,.5)' } : { z: 61.5, x: -.9, headUp: S.headsUp, face: true, rim: 'rgba(210,255,225,.5)' });
    drawCorridor(g, { z: cam === 1 ? -.3 : 52.5, dir: 1, eye: 2.35, pitch: 70 }, { figs, dark: cam === 1 && S.c01lights, lm: 1, red: S.alert && S.ch === 'act3', fogD: 30, minL: 1.6 });
    if (s1) { g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.ellipse(w * .2 + s1 * 2, h * .62, 60, 160, .1, 0, 7); g.fill(); }
  } else if (cam === 2) {
    g.drawImage(IMG.door, 0, 0, w, h);
    const sx = w / 1344, sy = h / 756;
    if (S.eyeOpen < 1) { // 鎖孔遮罩（眼睛未出現）
      const yl = 262 + Math.max(0, S.eyeOpen) * 200;
      g.save(); g.scale(sx, sy); g.beginPath(); g.rect(690, yl, 160, 260); g.clip();
      g.fillStyle = '#0b0807'; g.beginPath(); g.arc(765, 322, 62, 0, 7); g.fill(); g.beginPath(); g.moveTo(722, 360); g.lineTo(808, 360); g.lineTo(808, 470); g.lineTo(722, 470); g.fill();
      const gr = g.createRadialGradient(765, 322, 10, 765, 322, 62); gr.addColorStop(0, 'rgba(20,14,10,1)'); gr.addColorStop(1, 'rgba(0,0,0,.2)'); g.fillStyle = gr; g.beginPath(); g.arc(765, 322, 62, 0, 7); g.fill();
      g.restore();
    }
    if (s1) { g.fillStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.ellipse(w * .85 + s1 * 2, h * .5, 70, 200, 0, 0, 7); g.fill(); }
    if (S.fourLin) { g.save(); g.scale(sx, sy); drawPerson(g, 768, 1330 - (1 - S.headsUp) * 0, 1120, { alpha: .96, headUp: S.headsUp, rim: 'rgba(230,210,160,.4)' }); g.restore(); }
  } else if (cam === 4) {
    const base = S.keysMoved ? IMG.roomNK : IMG.room; g.drawImage(base, 0, 0, w, h);
    const sx = w / 1344, sy = h / 756; g.save(); g.scale(sx, sy);
    if (S.cornerDark > 0) { g.fillStyle = `rgba(0,0,0,${.9 * S.cornerDark})`; g.fillRect(800, 200, 320, 556); }
    let gz = delayedGaze(5), face = false, yaw = 0;
    if (S.cam4Ahead) face = true; else if (gz === 2) face = true; else yaw = clamp(gz, -1, 1);
    const sit = { x: 615, y: 418 };
    if (S.fourLin) { drawSeated(g, sit.x, sit.y, 1, { headUp: S.headsUp, face: S.headsUp > .6 }); drawSeated(g, 940, 412, .9, { alpha: .8, headUp: S.headsUp, face: S.headsUp > .6 }); }
    else if (!S.camHideLin) drawSeated(g, sit.x, sit.y, 1, { yaw, face });
    g.restore();
  }
  g.restore();
}
function postCam(g, w, h, cam, lost) {
  g.save();
  g.globalCompositeOperation = 'saturation'; g.fillStyle = 'hsl(0,0%,50%)'; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'multiply'; g.fillStyle = '#a9e8bd'; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'screen'; g.globalAlpha = .07 + S.camGlitch * .3 + (lost ? .8 : 0); g.drawImage(pick(NOISE), Math.random() * -200, Math.random() * -200, w + 256, h + 256);
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  g.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
  if (S.camGlitch > .2) { for (let i = 0; i < 6; i++) { const y = Math.random() * h, hh = rnd(4, 30); g.drawImage(g.canvas, 0, y, w, hh, rnd(-30, 30) * S.camGlitch, y, w, hh); } }
  const vg = g.createRadialGradient(w / 2, h / 2, h * .3, w / 2, h / 2, h * .85); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.65)'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
  if (lost) { g.fillStyle = '#000'; g.globalAlpha = .6; g.fillRect(0, 0, w, h); g.globalAlpha = 1; g.fillStyle = '#cfe'; g.font = `${h * .07}px VT323`; g.textAlign = 'center'; g.fillText('NO SIGNAL', w / 2, h / 2); }
  const fs = Math.max(12, h * .045); g.font = `${fs}px VT323`; g.textAlign = 'left'; g.fillStyle = '#d8ffe4';
  const sec = Math.max(0, S.clock * 60 - 5), hh = Math.floor(sec / 3600) % 24, mm = Math.floor(sec / 60) % 60, ss = Math.floor(sec % 60);
  g.fillText(`CAM 0${cam}  ${CAMN[cam]}`, fs * .6, fs * 1.3);
  g.textAlign = 'right'; g.fillText(`2026-12-11  ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`, w - fs * .6, fs * 1.3);
  if (Math.sin(T * 4) > 0) { g.fillStyle = '#f44'; g.beginPath(); g.arc(w - fs * .9, h - fs * .9, fs * .25, 0, 7); g.fill(); }
  g.textAlign = 'left'; g.fillStyle = '#d8ffe4'; const sig = lost ? 0 : S.camGlitch > .4 ? 2 : 4; g.fillText('SIG ' + '▮'.repeat(sig) + '▯'.repeat(4 - sig), fs * .6, h - fs * .6);
  g.restore();
}
function renderCCTV() {
  if (!cctvOpen()) return;
  const w = 1024, h = 576;
  if (S.grid) {
    cc.fillStyle = '#000'; cc.fillRect(0, 0, w, h);
    for (let i = 1; i <= 4; i++) { renderCam(cb, i, w, h); postCam(cb, w, h, i, false); const x = (i - 1) % 2 * w / 2, y = (i > 2 ? 1 : 0) * h / 2; cc.drawImage(camBuf, x + 2, y + 2, w / 2 - 4, h / 2 - 4); }
    return;
  }
  const lost = S.camLost > 0 && S.cam === 2;
  renderCam(cb, S.cam, w, h); postCam(cb, w, h, S.cam, lost);
  const z = S.camZoom; if (z > 1.01) { const fx = (S.camMX ?? .5) * w, fy = (S.camMY ?? .5) * h; const sw = w / z, sh = h / z; cc.drawImage(camBuf, clamp(fx - sw / 2, 0, w - sw), clamp(fy - sh / 2, 0, h - sh), sw, sh, 0, 0, w, h); }
  else cc.drawImage(camBuf, 0, 0);
}

/* ================= 預覽框 ================= */
const pvc = $('#pvCanvas').getContext('2d');
function renderPreview() {
  if ($('#preview').hidden) return;
  pvc.fillStyle = '#000'; pvc.fillRect(0, 0, 200, 150);
  if (IMG.face && S.pv > 0) { pvc.globalAlpha = S.pv; const j = Math.random() < .08 ? rnd(-6, 6) : 0; pvc.drawImage(IMG.face, 20 + j, 0, 160, 150); pvc.globalAlpha = 1; }
  pvc.globalCompositeOperation = 'saturation'; pvc.fillStyle = 'hsl(0,0%,50%)'; pvc.fillRect(0, 0, 200, 150);
  pvc.globalCompositeOperation = 'multiply'; pvc.fillStyle = '#9fe0b4'; pvc.fillRect(0, 0, 200, 150);
  pvc.globalCompositeOperation = 'screen'; pvc.globalAlpha = .18; pvc.drawImage(pick(NOISE), rnd(-50, 0), rnd(-50, 0)); pvc.globalAlpha = 1; pvc.globalCompositeOperation = 'source-over';
  pvc.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < 150; y += 3) pvc.fillRect(0, y, 200, 1);
}

/* ================= 工作站繪圖 ================= */
const wvc = $('#wave').getContext('2d'), spc = $('#spec').getContext('2d');
const tdBuf = new Uint8Array(2048), fqBuf = new Uint8Array(2048);
function renderWS() {
  if ($('#ws').hidden || !AU.analyser) return;
  const A = AU.analyser; A.getByteTimeDomainData(tdBuf); A.getByteFrequencyData(fqBuf);
  let w = 760, h = 150; wvc.fillStyle = 'rgba(2,6,4,.55)'; wvc.fillRect(0, 0, w, h);
  wvc.strokeStyle = 'rgba(125,255,176,.12)'; for (let x = 0; x < w; x += 38) { wvc.beginPath(); wvc.moveTo(x, 0); wvc.lineTo(x, h); wvc.stroke(); }
  wvc.strokeStyle = '#7dffb0'; wvc.lineWidth = 1.6; wvc.beginPath(); for (let i = 0; i < 2048; i += 2) { const x = i / 2047 * w, y = h / 2 + (tdBuf[i] - 128) / 128 * h * .9; i ? wvc.lineTo(x, y) : wvc.moveTo(x, y); } wvc.stroke();
  wvc.fillStyle = 'rgba(125,255,176,.6)'; wvc.font = '14px VT323'; wvc.fillText('WAVEFORM', 6, 14);
  h = 170; spc.fillStyle = '#020604'; spc.fillRect(0, 0, w, h);
  const sr = AU.ctx.sampleRate, bin = sr / 4096, fx = f => Math.log(f / 20) / Math.log(10000 / 20) * w;
  if (TP.analyzeT > T && TP.id) { spc.fillStyle = 'rgba(255,230,120,.16)'; const bands = { t04: [[30, 70]], tdir: [[110, 130], [230, 250]], t09: [[400, 650], [1400, 2300]] }[TP.id] || []; for (const [a, b] of bands) spc.fillRect(fx(a), 0, Math.max(4, fx(b) - fx(a)), h); }
  for (let x = 0; x < w; x += 3) { const f = 20 * Math.pow(10000 / 20, x / w); const v = fqBuf[Math.min(2047, Math.round(f / bin))] / 255; spc.fillStyle = `rgb(${60 + v * 100 | 0},${140 + v * 115 | 0},${100 + v * 60 | 0})`; spc.fillRect(x, h - v * h, 2, v * h); }
  const mark = (f, col, lab) => { const x = fx(clamp(f, 20, 10000)); spc.strokeStyle = col; spc.beginPath(); spc.moveTo(x, 0); spc.lineTo(x, h); spc.stroke(); spc.fillStyle = col; spc.fillText(lab, x + 3, 26); };
  spc.font = '14px VT323';
  const kn = TP.id ? TAPES[TP.id].knobs : [];
  if (kn.includes('lp')) mark(kv.lp, '#ffcf6b', 'LP'); if (kn.includes('hp') && kv.hp > 22) mark(kv.hp, '#ffcf6b', 'HP');
  if (kn.includes('notch')) mark(kv.notch, '#ff8a6b', 'N'); if (kn.includes('bp')) { const a = fx(kv.bp / 1.5), b = fx(kv.bp * 1.5); spc.fillStyle = 'rgba(120,200,255,.15)'; spc.fillRect(a, 0, b - a, h); mark(kv.bp, '#8ccfff', 'BP'); }
  spc.fillStyle = 'rgba(125,255,176,.6)'; spc.fillText('SPECTRUM  20Hz', 6, 14); spc.textAlign = 'right'; spc.fillText('10kHz', w - 4, 14); spc.textAlign = 'left';
  [50, 100, 200, 500, 1000, 2000, 5000].forEach(f => { spc.fillStyle = 'rgba(125,255,176,.35)'; spc.fillText(f >= 1000 ? f / 1000 + 'k' : f, fx(f) + 2, h - 4); });
}

/* ================= HUD 更新 ================= */
function hud() {
  const m = S.clockWrong != null ? S.clockWrong : S.clock; const hh = Math.floor(m / 60) % 24, mm = Math.floor(m % 60);
  const c = $('#clock'); c.textContent = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); c.classList.toggle('wrong', S.clockWrong != null);
  const d = Math.round(S.dry); $('#dryTxt').textContent = d + '%'; $('#dryBar').style.width = d + '%';
  const em = $('#eyeMeter'); em.classList.toggle('warn', d >= 65 && d < 85); em.classList.toggle('crit', d >= 85);
  const th = [85, 65, 50][SET.hint] ?? 65; $('#blinkHint').classList.toggle('on', (d >= th || S.dryHold > 0 && d >= S.dryHold - 1) && !S.blinking && S.scene !== 'black');
  const o2 = $('#o2Meter'); o2.hidden = S.o2 < 0; if (S.o2 >= 0) { $('#o2Txt').textContent = Math.round(S.o2) + '%'; $('#o2Bar').style.width = S.o2 + '%'; o2.classList.toggle('crit', S.o2 < 40); o2.classList.toggle('warn', S.o2 >= 40 && S.o2 < 75); }
  const nm = $('#noiseMeter'); nm.hidden = S.scene !== 'corridor'; if (!nm.hidden) { const e = S.cor.exposure; $('#noiseBar').style.width = e + '%'; $('#noiseTxt').textContent = e < 30 ? '安靜' : e < 65 ? '注意' : '危險'; nm.classList.toggle('warn', e >= 30 && e < 65); nm.classList.toggle('crit', e >= 65); }
  const hr = $('#hrMeter'); hr.hidden = !S.hr; if (S.hr) $('#hrTxt').textContent = `${Math.round(S.hr.lin)} / 磁帶 ${Math.round(S.hr.tape)}`;
  const blurPx = S.dry > 40 ? Math.pow((S.dry - 40) / 60, 1.5) * 5 * SET.blur / 100 : 0;
  const g = $('#game'); g.classList.toggle('blurred', blurPx > .05); g.style.setProperty('--blur', blurPx.toFixed(2) + 'px');
  g.style.setProperty('--vig', (.5 + clamp((S.dry - 60) / 40, 0, 1) * .35).toFixed(2));
  $('#redwash').style.opacity = S.alert ? (.5 + Math.sin(T * 3) * .25) * (S.o2 < 40 ? 1.3 : .8) * SET.flash / 100 : 0;
  touchHud(d, th);
  $('#sig').textContent = S.camGlitch > .4 || S.camLost > 0 ? '不穩' : '良好';
}

function drawMarkers(par) {
  if (anyPanel() || S.blinking || S.scene === 'corridor' || S.lockInput) return;
  const list = S.scene === 'room' && S.view === 'door' ? HOT.door : HOT[S.scene]; if (!list) return;
  if (par) cx.setTransform(view.sc, 0, 0, view.sc, view.ox, view.oy);
  const pu = .5 + .5 * Math.sin(T * 3);
  for (const h of list) { if (h.en && !h.en()) continue; if (['deck', 'inbox', 'phones', 'stall', 'cwin'].includes(h.id)) continue; const r = typeof h.r === 'function' ? h.r() : h.r; const x = r[0] + r[2] / 2, y = r[1] + r[3] / 2;
    cx.strokeStyle = `rgba(150,255,190,${.35 + pu * .35})`; cx.lineWidth = 2.5; cx.beginPath(); cx.arc(x, y, 12 + pu * 6, 0, 7); cx.stroke(); cx.fillStyle = 'rgba(150,255,190,.55)'; cx.beginPath(); cx.arc(x, y, 4, 0, 7); cx.fill(); }
  cx.setTransform(1, 0, 0, 1, 0, 0);
}
function touchHud(d, th) {
  const b = document.body; if (!b.classList.contains('touch')) return;
  b.classList.toggle('incor', S.scene === 'corridor');
  b.classList.toggle('panelopen', anyPanel());
  $('#tcBlink').classList.toggle('urge', d >= th || (S.dryHold > 0 && d >= S.dryHold - 1));
  const np = S.scene === 'corridor' && !anyPanel() ? nearProp() : null; const a = $('#tcAct'); a.hidden = !np; if (np) a.textContent = typeof np.lab === 'function' ? np.lab() : np.lab;
  $('#tcCrouch').classList.toggle('on', S.cor.crouch); $('#tcCam').hidden = S.scene !== 'room' || !S.flags.cctvOn;
}

/* ================= 主迴圈 ================= */
let lastT = performance.now(), ambT = 40, lastInputs = [];
function frame(now) {
  const dt = Math.min(.05, (now - lastT) / 1000); lastT = now;
  if (!paused && started) update(dt * (window.__speed || 1));
  render(); renderCCTV(); renderWS(); renderPreview(); if (!$('#valve').hidden) drawValve();
  if (started) hud();
  requestAnimationFrame(frame);
}
function update(dt) {
  T += dt;
  for (let i = timers.length - 1; i >= 0; i--) if (timers[i].t <= T) { const t = timers.splice(i, 1)[0]; t.r(); }
  for (let i = waiters.length - 1; i >= 0; i--) { let ok = false; try { ok = waiters[i].fn(); } catch (e) { } if (ok) { const w = waiters.splice(i, 1)[0]; w.r(); } }
  // 時鐘
  if (S.clock < S.clockCap) S.clock = Math.min(S.clockCap, S.clock + dt / 3);
  // 乾燥度
  if (!S.blinking && S.scene !== 'black') {
    if (S.dryTarget && S.dry < S.dryTarget) S.dry = Math.min(S.dryTarget, S.dry + 22 * dt);
    else S.dry += dryRate() * dt;
    if (S.dryHold) S.dry = Math.min(S.dry, S.dryHold);
    if (S.dry >= 100) { S.dry = 100; if (!S.dragging && !S.noForce) { if (SET.diff === 'hard') blink(1.1); else blink(.5); toast('眼睛太乾，被迫眨眼', 1500); } }
  }
  S.camGlitch = Math.max(0, S.camGlitch - dt * .8); S.camLost = Math.max(0, S.camLost - dt); S.flick = Math.max(0, S.flick - dt); S.handle = Math.max(0, S.handle - dt * 2); S.keyGlint = Math.max(0, (S.keyGlint || 0) - dt * .5);
  // gaze 歷史（CAM 04 延遲）
  let gz = S.scene === 'room' ? (S.view === 'door' ? 2 : mxn) : 0; if (cctvOpen()) gz = ((S.camMX ?? .5) - .5) * 1.6;
  gazeHist.push({ t: T, g: gz }); while (gazeHist.length && gazeHist[0].t < T - 8) gazeHist.shift();
  tapeTick(dt);
  for (const L of LIGHTS) L.fl = Math.max(0, L.fl - dt);
  if (S.scene === 'corridor') corridorUpdate(dt);
  // 氧氣
  if (S.o2 >= 0 && !S.flags.valveDone) { S.o2Timer -= dt; S.o2 = Math.max(0, S.o2 - dt * (100 / S.o2Max)); if (S.o2 <= 0 && !S.o2Crit) { S.o2Crit = 1; toast('氧氣過低：進入警戒狀態', 3000, true); AU.loop('tension', true); } }
  // 條件事件 01 監測
  if (S.flags.cctvOn && ['act2', 'act3', 'act4'].includes(S.ch) && S.c01 !== 'pending' && S.c01 !== 'run' && S.c01 !== 'done:' + S.ch && T - (S.lastCCTV ?? T) > 150 && S.scene === 'room') { S.c01 = 'pending'; }
  if (cctvOpen()) S.lastCCTV = T;
  // 條件事件 03：盯著椅子
  if (S.ch === 'act1' && S.flags.chairShown && S.scene === 'room' && S.view !== 'door' && !anyPanel()) { const h = hotAt(MX, MY); if (h && h.id === 'chair') { S.stare = (S.stare || 0) + dt; if (S.stare > 4 && !S.flags.c03) { S.flags.c03 = 1; tween(S, 'seatSink', 1.7, 3); AU.rustle(.6, .5, 2.4); } } else S.stare = 0; }
  // 條件事件 04：快速調整濾波器
  TP.knobLog = TP.knobLog.filter(k => T - k.t < 1.4);
  if (!$('#ws').hidden && TP.knobLog.reduce((a, k) => a + k.d, 0) > .55 && T > (S.c04cd || 0)) { S.c04cd = T + 60; const times = TP.knobLog.map(k => k.t), t0 = times[0]; const sel = times.filter((t, i) => i === 0 || t - times[i - 1] > .12).slice(0, 6); setTimeout(() => sel.forEach(t => setTimeout(() => AU.knock('ear', rnd(-.3, .3), .22), (t - t0) * 1000)), 900); }
  // 氣氛事件池
  ambient(dt);
  if (S.go) { const g = S.go; S.go = null; goScene(g); }
}
function ambient(dt) {
  if (!S.ambientOK || S.busy || S.voiceOn > 0 || S.reading || S.dragging || S.blinking || S.scene !== 'room' || !$('#choice').hidden) return;
  ambT -= dt; if (ambT > 0) return;
  ambT = SET.diff === 'story' ? rnd(60, 100) : rnd(38, 70);
  const ci = ORDER.indexOf(S.ch);
  const pool = ['A', 'B', 'C', 'F', 'G', 'H'].concat(ci >= 2 ? ['E'] : []).concat(ci < 7 ? ['D'] : []).filter(e => e !== S.lastAmb);
  const e = pick(pool); S.lastAmb = e;
  if (e === 'A') AU.knocks(2 + (Math.random() < .5 ? 1 : 0), .5, 'wall', rnd(-.9, .9), .8);
  if (e === 'B') { S.flick = .22; AU.zap(.7); }
  if (e === 'C') AU.creak(rnd(.5, 1), .35, 1.1);
  if (e === 'D') { voiceLine('pa', '請確認……', { dest: 'pa', gain: .6, dur: 1 }); sub('廣播', '請確認……', 1.8, '', '廣播'); setTimeout(() => AU.staticBurst(.2, .5), 1100); }
  if (e === 'E') { S.clockWrong = Math.floor(S.clock) + pick([-73, 47, 114, -1]); setTimeout(() => S.clockWrong = null, 800); }
  if (e === 'F') AU.breath('wall', -.85, .8, 1.5);
  if (e === 'G') { S.camGlitch = 1; AU.staticBurst(.35, .35); }
  if (e === 'H') { const L = lastInputs.slice(-4); if (L.length >= 2) { const t0 = L[0]; setTimeout(() => L.forEach(t => setTimeout(() => AU.clunk(.35), t - t0)), 1200); } }
}

/* ================= 走廊更新 ================= */
const keys = {};
function corridorUpdate(dt) {
  const c = S.cor;
  if (S.lockInput || anyPanel() || S.blinking) { c.v = 0; }
  else {
    const fwd = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0);
    const run = keys.shift && fwd > 0 && !c.crouch;
    const sp = fwd * (run ? 3.2 : c.crouch ? 1.0 : 1.7) * (S.o2Crit ? .8 : 1);
    c.v = lerp(c.v, sp, .15);
  }
  if (c.look > 0) c.v = 0;
  const moving = Math.abs(c.v) > .2;
  c.z = clamp(c.z + c.v * c.dir * dt, .8, COR_LEN - 1.2);
  if (moving) {
    c.step += Math.abs(c.v) * dt; c.bob = Math.sin(c.step * Math.PI) * 6;
    if (c.step >= .75) { c.step = 0; const run = Math.abs(c.v) > 2.4; AU.step('room', 0, c.crouch ? .35 : run ? 1 : .65, run); onStep(run); }
    c.still = 0;
  } else { c.bob = lerp(c.bob, 0, .1); c.still += dt; }
  // 噪音暴露
  const run = Math.abs(c.v) > 2.4; let noise = moving ? (run ? .9 : c.crouch ? .08 : .28) : .03; if (S.alert || S.o2Crit) noise += .12;
  c.exposure = clamp(c.exposure + (noise - .3) * dt * (noise > .3 ? 40 : 18), 0, 100);
  if (c.exposure > 55 && Math.random() < dt * (c.exposure / 100) * 1.2) AU.step('far', rnd(-.3, .3), .25 + c.exposure / 200);
  if (c.exposure >= 100 && T > (c.pushT || 0)) { c.pushT = T + 12; exposed(); }
  // 跟隨腳步（事件 11）
  if (c.follow) {
    while (c.followQ.length && c.followQ[0].t <= T) { const f = c.followQ.shift(); AU.step(f.k, f.p, f.g); }
    if (!moving && c.still > .3 && !c.followExtra && c.followQ.length === 0 && T - c.lastStep < 1.5) { c.followExtra = 1; const n = S.ch === 'return' ? 2 : 3 + (Math.random() * 2 | 0); for (let i = 0; i < n; i++) c.followQ.push({ t: T + .4 + i * .7, k: 'room', p: 0, g: .55 - i * .08 }); if (!S.flags.f1) { S.flags.f1 = 1; wait(n * .7 + 1.2).then(() => mono('……我停下來了。它沒有。')); } }
    if (moving) c.followExtra = 0;
  }
  // 條件事件 05：滯留
  const inTask = PROPS.some(p => p.act && Math.abs(p.z - c.z) < 3);
  if (c.still > 25 && !inTask && !c.lingerOn) { c.lingerOn = 1; lingerEvent(); }
  if (moving && c.lingerOn === 2 && c.still === 0) { c.lingerOn = 0; LIGHTS.forEach(L => L.on = 1); }
  // 回頭
  if (c.look > 0) c.look = Math.max(0, c.look - dt);
  // 提示
  const np = nearProp(); const hl = $('#hotlabel');
  if (np && !anyPanel()) { hl.hidden = false; hl.textContent = '[E] ' + (typeof np.lab === 'function' ? np.lab() : np.lab); hl.style.left = '50%'; hl.style.top = '72%'; } else if (S.scene === 'corridor') hl.hidden = true;
  if (S.zhouExtraPending && !S.reading) { S.zhouExtraPending = 0; (async () => { await wait(.6); await say('zhou', '周明哲', '如果你找到這張紙條……代表你走得比我遠。', { dest: 'ear', dist: '耳機內' }); await say('zhou', '周明哲', '錄音時間如果是 01:14，就不要相信它。', { dest: 'ear', dist: '耳機內' }); if (!S.hidden.includes('zhou')) S.hidden.push('zhou'); })(); }
}
function onStep(run) {
  const c = S.cor; c.lastStep = T;
  if (c.follow) { const delay = S.ch === 'return' ? .02 : .45; c.followQ.push({ t: T + delay + (run ? .05 : 0), k: S.ch === 'return' ? 'near' : 'room', p: 0, g: S.ch === 'return' ? .5 : .45 }); }
}
async function exposed() {
  S.busy = true; toast('它聽見你了', 2000, true); AU.sting(.8);
  for (let i = LIGHTS.length - 1; i >= 0; i--) { LIGHTS[i].on = 0; }
  for (let i = 0; i < 5; i++) { AU.step('near', rnd(-.3, .3), .5 + i * .1, true); await wait(.28); }
  await blink(1.0);
  S.cor.z = clamp(S.cor.z - 10 * S.cor.dir, 1, COR_LEN - 2); S.cor.exposure = 35; LIGHTS.forEach(L => L.on = 1);
  await mono('……我在哪？剛剛走過這裡了。');
  S.busy = false;
}
async function lingerEvent() {
  const c = S.cor; const order = LIGHTS.map(L => L).sort((a, b) => Math.abs(b.z - c.z) - Math.abs(a.z - c.z));
  for (const L of order) { if (Math.abs(L.z - c.z) < 7) break; L.on = 0; AU.zap(.25); await wait(.7); }
  for (let i = 0; i < 4; i++) { AU.step('far', -.2, .3 + i * .08); await wait(.8); }
  mono('……該走了。'); c.lingerOn = 2;
}

/* ================= 場景切換 ================= */
async function goScene(g) {
  $('#hotlabel').hidden = true;
  if (g === 'corridor') { await fade(1, .6); closePanels(); S.view = 'desk'; S.scene = 'corridor'; S.cor.z = 1.2; S.cor.dir = 1; S.doorOpen = 0; $('#navs').innerHTML = ''; await fade(0, .6); runChapter('corridor'); }
  else if (g === 'bath') { AU.doorCreak(-.3, .5, 1.2); await fade(1, .7); S.scene = 'bath'; $('#hotlabel').hidden = true; await fade(0, .7); runChapter('bath'); }
  else if (g === 'return') { AU.doorCreak(.3, .5, 1.2); await fade(1, .7); AU.loop('water', false); S.scene = 'corridor'; S.cor.z = 62.2; S.cor.dir = -1; S.red = 0; await fade(0, .7); runChapter('return'); }
  else if (g === 'act4') { AU.doorCreak(0, .5, 1.4); await fade(1, .8); S.scene = 'room'; S.view = 'desk'; $('#hotlabel').hidden = true; await fade(0, .8); runChapter('act4'); }
  else if (g === 'counter') { await fade(1, 1.2); S.scene = 'counter'; S.view = 'desk'; $('#navs').innerHTML = ''; runChapter('counter'); }
  setNavs();
}
function setNavs() {
  const n = $('#navs'); n.innerHTML = '';
  if (S.scene === 'room' && !S.lockTurn) {
    const b = document.createElement('button'); b.className = 'nav'; b.style.left = '50%'; b.style.bottom = '3%'; b.style.transform = 'translateX(-50%)';
    b.textContent = (S.view === 'door' ? '回到桌前' : '轉身') + (isTouch() ? '' : ' [S]'); b.onclick = turn; n.appendChild(b);
  }
}
function turn() {
  if (S.scene !== 'room' || S.lockTurn || S.blinking || anyPanel()) return;
  S.view = S.view === 'door' ? 'desk' : 'door'; AU.rustle(0, .25, .4); setNavs(); $('#hotlabel').hidden = true;
  if (S.view === 'door') S.flags.checkedDoor = 1; else S.flags.backToDesk = T;
}

/* ================= 章節 ================= */
const CH = {};
function runChapter(name) { CH[name]().catch(e => console.error(e)); }
function baseline(ch) {
  const i = ORDER.indexOf(ch);
  S.flags.cctvOn = 1; S.flags.readRules = i >= 1 ? 1 : S.flags.readRules;
  if (i >= 1) S.inbox = ['t04']; if (i >= 2) { S.inbox.push('tdir'); S.tapes.t04 = 'done'; S.keysMoved = true; S.cornerDark = 0; S.flags.chairShown = 1; S.seatSink = 1; }
  if (i >= 3) { S.inbox.push('t09'); S.tapes.tdir = 'done'; }
  if (i >= 4) { S.tapes.t09 = 'done'; S.flags.doorUnlocked = 1; }
  if (i >= 5) { S.flags.valveDone = 1; }
  S.ambientOK = i >= 1 && i < 7;
}
CH.prologue = async () => {
  checkpoint('prologue'); S.scene = 'black'; $('#fade').style.opacity = 1; AU.loop('rain'); AU.loop('drone');
  await wait(1); $('#fade').style.opacity = 0;
  await bigText('靜觀聲學與神經療養院　地下三樓', 3); await wait(.4); await bigText('2026 年 12 月 10 日　23:59', 2.6);
  $('#fade').style.opacity = 1; S.scene = 'room'; S.view = 'desk'; S.cornerDark = 1; $('#hud').hidden = false; S.clock = 0; S.clockCap = 9; S.flags.cctvOn = 1;
  AU.loop('buzz'); await fade(0, 1.6); setNavs(); S.ambientOK = false;
  await mono('第一天夜班。薪水是一般夜班的三倍。', 3); await mono('六個小時，聽磁帶、看螢幕。……撐過去就好。', 3.4);
  objective('閱讀桌上的〈值班守則〉（滑鼠指向物件，點擊或按 E 互動）');
  await until(() => S.flags.readRules);
  await wait(.8); S.inbox = ['t04']; objective('打開聲紋工作站，將 04 號磁帶放入播放器');
  await until(() => S.flags.wsOpened);
  await wait(3); AU.clang('far', .75, .9); await wait(1.4);
  await mono('……什麼聲音？'); if ($('#cctv').hidden) sub('', '（可按 C 或點擊監視器主機查看監視器）', 4);
  await until(() => TP.id === 't04');
  runChapter('act1');
};
CH.act1 = async () => {
  checkpoint('act1'); baseline('act1'); S.clock = Math.max(S.clock, 10); S.clockCap = 69; S.ambientOK = true; ensureRoom();
  objective('修復 04 號磁帶（依工作站左側「任務目標」操作）');
  await until(() => S.tapes.t04 === 'done');
  await wait(1.2); await mono('只是設備老化。……低頻接地不良而已。', 3);
  objective('關閉工作站，讓眼睛休息一下');
  await until(() => !anyPanel() && S.scene === 'room' && S.view !== 'door');
  S.busy = true; S.dryTarget = 76; S.dryHold = 0; await wait(1.5);
  objective('眨眼（Space）');
  nextBlink(() => { S.keysMoved = true; S.keyGlint = 1; });
  await untilBlink();
  await wait(.6); AU.handle(-.85, .7); await wait(.8);
  await mono('……鑰匙？我剛剛有動過鑰匙嗎？', 2.8);
  S.flags.checkedDoor = 0; objective('門那邊有聲音。轉身查看門口（S）');
  await until(() => S.flags.checkedDoor || S.view === 'door');
  S.handle = 1; AU.handle(0, .5); await wait(1.4); await mono('門把……剛剛往下壓了一下。', 2.4);
  objective('回到桌前（S）');
  S.flags.backToDesk = 0; await until(() => S.view !== 'door' && S.flags.backToDesk);
  // 事件 03：多出一張椅子
  S.flick = .25; AU.zap(.8); await wait(.4); S.cornerDark = 0; S.flick = .15; AU.zap(.5); await wait(.3); S.flags.chairShown = 1;
  await wait(.8); await mono('……這裡本來有兩張椅子嗎？', 2.6);
  await wait(.4); tween(S, 'seatSink', 1, 4); AU.rustle(.65, .55, 3.5); await wait(3.6);
  await mono('椅面……陷下去了。', 2.2); await mono('守則第四條。不要坐，也不要移動它。', 2.8);
  S.busy = false; S.clock = Math.max(S.clock, 69); S.clockCap = 71; S.inbox = ['t04', 'tdir']; toast('收件匣：新磁帶 1 卷');
  objective('回到工作位置，處理下一卷磁帶（院長室錄音）');
  await until(() => TP.id === 'tdir');
  runChapter('act2');
};
CH.act2 = async () => {
  checkpoint('act2'); baseline('act2'); S.clock = Math.max(S.clock, 71); S.clockCap = 99; ensureRoom(); S.lastCCTV = T;
  objective('修復院長室錄音：消除交流雜訊，找出隱藏人聲並儲存');
  await until(() => S.tapes.tdir === 'done');
  await wait(1.2); AU.creak(.55, .75, .8); await wait(1.6); await mono('……它剛才說的，是我的椅子。', 2.6);
  // 事件 05
  S.clock = Math.max(S.clock, 100); S.clockCap = 118; await wait(2);
  AU.beep(700, .06, .12); setTimeout(() => AU.beep(700, .06, .12), 250); toast('CAM 01 訊號不穩'); S.camGlitch = 1;
  objective('檢查監視器 CAM 01（按 C）');
  await until(() => cctvOpen() && S.cam === 1 && !S.grid);
  S.busy = true; S.camGlitch = 1; AU.staticBurst(.6, .6); S.c1fig = { z: 13, x: .25, alpha: 0, rim: 'rgba(200,255,220,.35)' }; tween(S.c1fig, 'alpha', .85, 1.6); await wait(2.6);
  await mono('走廊盡頭……有人？', 2); objective('切換到其他攝影機確認（1–4）');
  await until(() => !cctvOpen() || S.cam !== 1);
  S.c1fig = null; await wait(.6); objective('再切回 CAM 01');
  await until(() => cctvOpen() && S.cam === 1); await wait(1.2); await mono('……人呢？', 1.8);
  S.busy = false;
  // 事件 06
  S.clock = Math.max(S.clock, 120); S.clockCap = 136; await wait(2.5);
  objective('確認 CAM 04（監測室）的畫面');
  await until(() => cctvOpen() && S.cam === 4);
  S.busy = true; sub('', '（移動滑鼠，觀察畫面中的自己）', 4); const t0 = T;
  await until(() => T - t0 > 7 || (T - t0 > 3 && Math.abs(delayedGaze(0) - delayedGaze(5)) > .5));
  await wait(1); await mono('畫面裡的我……比我慢。大概五秒。', 3);
  await wait(2.5); S.cam4Ahead = true; AU.sting(.6); AU.thud(.3, 'room', -.4); await wait(2.4); S.cam4Ahead = false;
  await mono('……我沒有轉頭。', 2); await mono('是延遲。只是延遲。', 2.4);
  S.busy = false;
  // 事件 07
  S.clock = Math.max(S.clock, 138); S.clockCap = 149; await wait(4);
  toast('CAM 02 訊號異常'); AU.beep(500, .07, .3);
  if (cctvOpen()) { S.cam = 2; refreshCamTabs(); AU.staticBurst(.3, .6); } else objective('檢查 CAM 02（防爆門）');
  await until(() => cctvOpen() && S.cam === 2);
  objective('檢查 CAM 02（防爆門）'); S.busy = true; S.camLock = true; await wait(2.5);
  S.dryTarget = 82; await wait(1); sub('', '（眼睛好乾……）', 2.5, 'mono');
  nextBlink(() => { S.eyeOpen = 0; });
  await untilBlink();
  AU.sting(.7); await tween(S, 'eyeOpen', 1, 2.6); await wait(3);
  S.camLost = 2.6; AU.staticBurst(1.2, .8); await wait(2.8); S.eyeOpen = -1; S.camLock = false;
  await mono('……鎖孔裡。', 1.8); await mono('那扇門……在哪裡？', 2.2);
  S.busy = false;
  // 事件 08
  S.clock = Math.max(S.clock, 150); S.clockCap = 164; await wait(3);
  $('#preview').hidden = false; S.pv = 0; AU.staticBurst(.3, .4); await tween(S, 'pv', .95, 5);
  await wait(1.5); await say('lin', '？？？', '不要相信你看到的東西。', { dest: 'ear', dist: '耳機內' });
  await wait(1.6); await mono('……那是我的臉。', 2.2);
  await wait(2); S.clock = Math.max(S.clock, 165); S.clockCap = 166; S.inbox = ['t04', 'tdir', 't09']; toast('收件匣：新磁帶 1 卷');
  objective('處理 09 號磁帶');
  await until(() => TP.id === 't09');
  runChapter('act3');
};
CH.act3 = async () => {
  checkpoint('act3'); baseline('act3'); S.clock = Math.max(S.clock, 166); S.clockCap = 189; ensureRoom();
  wait(12).then(() => { AU.staticBurst(.4, .4); $('#preview').hidden = true; });
  objective('09 號磁帶：用帶通濾波分離兩條重疊音軌，各標記一次後儲存');
  await until(() => S.tapes.t09 === 'done');
  await wait(1.2); await mono('音軌 B 的聲紋……是我。', 2.4); await mono('我沒有錄過這卷。', 2.2);
  // 事件 10
  S.clock = Math.max(S.clock, 190); S.clockCap = 205; await wait(2);
  closePanels(); S.alert = true; AU.loop('alarm'); toast('B3 氧氣供應異常', 4000, true); S.ambientOK = false;
  await say('pa', '廣播', '警告。B3 氧氣供應異常。夜班人員請前往東側控制閥門，手動重啟供氧。', { dest: 'pa', dist: '廣播', cls: 'alarm' });
  await say('lin', '林默', '……我知道了。', { dest: 'near', dist: '' });
  await wait(.5); voiceLine('lin', '我知道了。', { dest: 'room', pan: -.6, gain: .5, tape: true, dur: 1 }); sub('磁帶', '……我知道了。', 2, '', '播放器');
  await wait(1.8); await mono('那卷磁帶……剛剛也說了同一句。', 2.6);
  S.o2Max = { story: 420, standard: 300, hard: 220 }[SET.diff] || 300; S.o2 = 100; S.flags.doorUnlocked = 1; AU.unlock(0, .8);
  objective('離開監測室：轉身（S）→ 打開門');
  await until(() => S.scene === 'corridor');
};
CH.corridor = async () => {
  checkpoint('corridor'); baseline('corridor'); S.alert = !S.flags.valveDone; if (S.alert) { AU.loop('alarm'); AU.loopGain('alarm', .035); if (S.o2 < 0) { S.o2Max = { story: 420, standard: 300, hard: 220 }[SET.diff] || 300; S.o2 = 100; } }
  S.scene = 'corridor'; AU.loop('buzz', false); $('#navs').innerHTML = '';
  objective('沿走廊前進到東側控制閥門 V-3　〔W 前進／S 後退／Shift 快跑／C 放低身體〕');
  sub('', '（走得越快、越吵，越容易被「聽見」。可以停下來等聲音離開。）', 5);
  await until(() => S.cor.z > 9); S.cor.follow = true;
  await until(() => S.flags.valveDone);
  S.alert = false; AU.loop('alarm', false); AU.loop('tension', false); S.o2 = -1; S.o2Crit = 0;
  await wait(.8); await mono('……呼。', 1.2); S.dryTarget = 78;
  await mono('眼睛好痛。旁邊就是盥洗室。', 2.4);
  objective('到盥洗室洗把臉');
  await until(() => S.scene === 'bath');
};
CH.bath = async () => {
  checkpoint('bath'); baseline('bath'); S.cor.follow = false;
  S.scene = 'bath'; S.fog = 1; S.waterRed = 0; S.figure = 0; S.fingers = 0; S.mirrorText = 0; S.light = .9; S.powerOff = false; S.red = 0; S.water = false; S.flags.washed = 0; S.flags.emergency = 0;
  AU.loop('buzz'); objective('打開水龍頭，洗把臉');
  await until(() => S.flags.washed);
  S.busy = true; await wait(1.6); await mono('……好多了。', 1.6);
  tween(S, 'fog', .08, 3.5); await wait(3.8); AU.sting(.6);
  await mono('鏡子裡的我……在笑。', 2.4); await mono('我沒有在笑。', 2);
  await wait(.8); tween(S, 'waterRed', 1, 3); AU.loopParam('water', L => L.f.frequency.setTargetAtTime(500, AU.now(), 1)); await wait(2.4); await mono('水……', 1.4);
  for (let i = 0; i < 4; i++) { S.light = .15; S.figure = i % 2 ? 0 : .95; AU.zap(.7); await wait(.12 + Math.random() * .2); S.light = .9; S.figure = i === 3 ? .35 : 0; await wait(.3 + Math.random() * .4); }
  await wait(.6); S.figure = 0; tween(S, 'fingers', 1, 2.4); AU.rustle(.9, .5, 2.4); await wait(2.6);
  await mono('隔間門縫底下……', 1.8);
  S.light = .04; S.powerOff = true; AU.thud(1); AU.loop('buzz', false); AU.loop('water', false); S.fingers = 0;
  await wait(1.2); objective('啟動緊急照明（左側牆面的紅色開關）');
  await until(() => S.flags.emergency);
  S.red = .85; S.light = .7; AU.sting(.5); S.fog = .5; S.mirrorText = 1;
  await wait(1.2); await mono('……不要回頭。', 2);
  S.busy = false; objective('離開盥洗室，返回監測室');
  await until(() => S.scene === 'corridor');
};
CH.return = async () => {
  checkpoint('return'); baseline('return'); S.scene = 'corridor'; S.cor.dir = -1; if (S.cor.z < 10) S.cor.z = 62.2; S.cor.follow = true; S.cor.followExtra = 0; S.red = 0; S.light = 1;
  LIGHTS.forEach(L => L.on = L.z > 60 ? 0 : 1);
  S.clock = Math.max(S.clock, 240); S.clockCap = 265;
  objective('返回監測室　〔R 回頭〕');
  await wait(2); await mono('腳步聲……就在我後面。', 2.2);
  await until(() => S.scene === 'room');
};
CH.act4 = async () => {
  checkpoint('act4'); baseline('act4'); S.scene = 'room'; S.view = 'desk'; S.ambientOK = false; S.cor.follow = false; LIGHTS.forEach(L => L.on = 1);
  S.clock = Math.max(S.clock, 266); S.clockCap = 318; S.light = 1; S.red = 0; ensureRoom(); AU.loop('buzz'); S.lockTurn = true; setNavs();
  await wait(1.5); AU.clunk(1); await wait(.4);
  // 事件 13
  S.busy = true; S.fourLin = true; S.headsUp = 0; S.grid = true; $('#cctv').hidden = false; refreshCamTabs(); AU.staticBurst(.6, .7);
  objective('……'); await wait(3.2);
  AU.sting(.8); await tween(S, 'headsUp', 1, 1.6); await wait(1.5);
  await say('pa', '廣播', '夜班人員請注意。請確認監測室內陪同人員人數。', { dest: 'pa', dist: '廣播' });
  const c = await choice('回答廣播：', ['零人', '一人', '（不回答）'], 14); S.choice = c === -1 ? 2 : c;
  if (S.choice === 0) { await say('lin', '林默', '零人。', { dest: 'near' }); await say('pa', '廣播', '確認。陪同人員：零人。', { dest: 'pa', dist: '廣播' }); await wait(1.2); await say('pa', '廣播', '……更正。陪同人員：一人。', { dest: 'pa', dist: '廣播' }); }
  else if (S.choice === 1) { await say('lin', '林默', '……一人。', { dest: 'near' }); await say('pa', '廣播', '確認。陪同人員：一人。謝謝你的誠實。', { dest: 'pa', dist: '廣播' }); }
  else { await wait(1); await say('pa', '廣播', '未收到回覆。系統自動登記：陪同人員，一人。', { dest: 'pa', dist: '廣播' }); }
  S.grid = false; S.fourLin = false; $('#cctv').hidden = true; S.chairGhost = 0;
  await mono('……一人。', 1.8);
  // 事件 14
  S.clock = Math.max(S.clock, 320); S.clockCap = 349; await wait(2);
  S.tape00 = true; updateTapeStatus(); AU.clunk(1); S.tapeVis = true; await wait(.8); AU.page('near', -.5, .8);
  objective('聆聽 00 號磁帶'); S.hr = { lin: 96, tape: 58 }; heartLoop();
  const L = ['如果你在聽，現在應該是五點二十分。', '你剛剛回答了廣播。我也是那樣回答的。', '你的眼睛會一直很乾。手術之後一直都是。', '你以為自己是來修復錄音的。', '#page', '你不是第一個林默。', '也不會是最後一個。', '眨眼吧。你已經撐太久了。'];
  for (const l of L) { if (l === '#page') { AU.page('near', -.5, .9); await wait(1.2); continue; } await say('lin', '林默（磁帶）', l, { dest: 'room', pan: -.45, gain: .9, dist: '播放器', gap: 1.1, tape: true }); }
  S.dryTarget = 94; S.dryHold = 94; S.noForce = true;
  nextBlink(() => { $('#bigtext').textContent = '你後面那扇門，其實一直都沒有鎖'; $('#bigtext').hidden = false; });
  await untilBlink(); S.noForce = false;
  await wait(3.8); $('#bigtext').hidden = true;
  // 事件 15
  S.clock = Math.max(S.clock, 350); S.clockCap = 359;
  AU.unlock(0, .9); await wait(1.5); AU.doorCreak(0, .8, 3.4); await wait(3.6);
  for (let i = 0; i < 7; i++) { AU.step(i < 4 ? 'room' : 'near', rnd(-.15, .15), .3 + i * .1); await wait(.75); }
  await wait(1.4); AU.creak(0, .5, .6); AU.breath('ear', .2, .6, 1.2); await wait(1.6);
  await say('zero', '？？？', '辛苦了。', { dest: 'ear', dist: '耳邊', gap: 1 });
  await say('zero', '？？？', '現在換我上班。', { dest: 'ear', dist: '耳邊' });
  await wait(1); S.hr = null; S.tape00 = false; S.tapeVis = false; updateTapeStatus();
  S.clock = 360; S.clockCap = 360; AU.beep(1600, .05, .08); setTimeout(() => AU.beep(1600, .05, .08), 200);
  S.busy = false; await wait(2);
  runChapter('ending');
};
async function heartLoop() {
  while (S.hr) {
    const h = S.hr; h.tape = lerp(h.tape, h.lin, .035); h.lin = lerp(h.lin, 88, .01);
    const synced = Math.abs(h.tape - h.lin) < 2;
    AU.heart(.45 * Math.min(1, SET.sfx / 100 + .3), 'ear');
    if (!synced) setTimeout(() => S.hr && AU.heart(.3, 'room'), (60 / h.tape) * 500);
    await wait(60 / h.lin);
  }
}
CH.ending = async () => {
  checkpoint('ending'); baseline('ending'); S.scene = 'room'; S.view = 'desk'; S.lockTurn = false; S.flags.doorUnlocked = 1; S.alert = false; S.clock = 360; S.clockCap = 360; S.light = 1.0; ensureRoom(); setNavs(); S.ambientOK = false;
  await mono('六點了。', 1.6); await mono('……下班。', 1.4);
  objective('下班：轉身（S）→ 打開門');
  await until(() => S.scene === 'counter');
};
CH.counter = async () => {
  S.counterRefl = 0; AU.loop('rain', false); AU.loop('buzz');
  await fade(0, 1.2); await bigText('走廊的燈全亮著。', 2.2);
  await mono('窗外……還是黑的。', 2.2); tween(S, 'counterRefl', 1, 6);
  objective('在櫃檯查看值班表');
  await until(() => S.flags.readSched);
  await wait(1.2); await mono('……下一班，也是我。', 2.4);
  await fade(1, 2.5); S.scene = 'black'; AU.loop('buzz', false); AU.loop('drone', false); $('#hud').hidden = true;
  showEnding();
};
function ensureRoom() { if (S.scene === 'black') S.scene = 'room'; if (!S.view) S.view = 'desk'; $('#hud').hidden = false; $('#fade').style.opacity = 0; AU.loop('rain'); AU.loop('drone'); AU.loop('buzz'); setNavs(); }

/* ================= 結局 ================= */
async function showEnding() {
  const E = $('#ending'); E.hidden = false; E.innerHTML = '';
  const card = document.createElement('div'); card.className = 'filecard';
  card.innerHTML = '<div>SHIFT_00_FINAL.wav</div><div style="opacity:.75">錄音日期：1998.11.14</div><div style="opacity:.75">時間：01:14:32</div><div style="opacity:.75">聲紋識別：LIN MO</div><div style="opacity:.75">匹配：<span id="match">--.--</span>%</div><div class="bar2"><i id="pbar"></i></div>';
  await wait(1.5); E.appendChild(card); AU.clunk(1);
  const m = $('#match'); for (let i = 0; i <= 20; i++) { m.textContent = (80 + 19.98 * i / 20).toFixed(2); await wait(.05); }
  await wait(.8); $('#pbar').style.width = '100%';
  await say('lin', '林默', '如果你聽見這段錄音，代表我已經成功離開那裡了。', { dest: 'ear', dist: '錄音', gap: 1.4, tape: true });
  await say('lin', '林默', '但你不是我。', { dest: 'ear', dist: '錄音', gap: 2, tape: true });
  card.remove(); await wait(2.5);
  AU.creak(.1, .4, 1.2); await wait(1.4); AU.scratch(.6, 3); sub('', '（床底下，傳來指甲刮過木板的聲音。）', 4); await wait(3.6);
  AU.knocks(3, .6, 'wall', 0, .7); await wait(2.4);
  await say('zero', '？？？', '……晚安，林默。', { dest: 'ear', dist: '床底下', gap: 2.5 });
  try { localStorage.removeItem('shift00.save'); localStorage.setItem('shift00.cleared', '1'); } catch (e) { }
  if (!S.clues.includes('clue5')) S.clues.push('clue5');
  await wait(2); $('#subs').innerHTML = '';
  const found = Object.keys(CLUE_NAMES).filter(k => S.clues.includes(k));
  E.innerHTML = `<div class="credits"><p style="opacity:.6">瞳孔與聲紋</p><h2>第零號夜班　完</h2><p>夜班時間 00:00 – 06:00</p><p>已發現線索：${found.length} / 5　·　隱藏音軌：${S.hidden.length} / 3</p><p>你對廣播的回答：${['零人', '一人', '沒有回答'][S.choice ?? 2]}</p><div class="idx">第零號檔案索引<br>檔案編號：00<br>姓名：（空白）<br>聲紋樣本編號：VS-0000-1114-0114<br>樣本來源：LIN MO（第 1 版）……LIN MO（第 7 版）<br>狀態：持續更新中。</div><p style="opacity:.55;font-size:.9em">每一份證據都只說了一半。你相信哪一半？</p><button id="eTitle">回到標題</button></div>`;
  $('#eTitle').onclick = () => location.reload();
}

/* ================= 紀錄 / 設定 ================= */
function buildLog() {
  const B = $('#logBody');
  const tapes = Object.keys(TAPES).map(id => `<li>${TAPES[id].label}：${S.tapes[id] === 'done' ? '已完成' : S.inbox.includes(id) ? '待處理' : '尚未收到'}</li>`).join('');
  const clues = Object.keys(CLUE_NAMES).filter(k => k !== 'clue5').map(k => S.clues.includes(k) ? `<li><button data-doc="${k}">${CLUE_NAMES[k]}</button></li>` : '<li class="locked">？？？</li>').join('');
  const done = S.objDone.slice(-8).map(o => `<li style="opacity:.55">${o.replace(/[<>&]/g, '')}</li>`).join('');
  B.innerHTML = `<h4>目前工作</h4><p>${S.obj.replace(/[<>&]/g, '') || '—'}</p><h4>已完成</h4><ul>${done || '<li class="locked">—</li>'}</ul><h4>磁帶</h4><ul>${tapes}</ul><h4>線索（${S.clues.filter(c => c !== 'clue5').length}/4）</h4><ul>${clues}</ul><h4>文件</h4><ul><li><button data-doc="rules">值班守則</button></li></ul><h4>操作</h4><p>Space 眨眼　E 互動　C 監視器（走廊中為放低身體）　1–4 切換攝影機　S 轉身　W/S 前進後退　Shift 快跑　R 回頭　Tab 工作紀錄　Esc 暫停</p>`;
  B.querySelectorAll('[data-doc]').forEach(b => b.onclick = () => { $('#log').hidden = true; openDoc(b.dataset.doc); });
}
function toggleLog() { const L = $('#log'); if (L.hidden) { buildLog(); L.hidden = false; paused = true; AU.ctx && AU.ctx.suspend(); } else { L.hidden = true; paused = false; AU.ctx && AU.ctx.resume(); } }
const SETROWS = [
  ['diff', '難度', 'sel', [['story', '故事模式'], ['standard', '標準模式'], ['hard', '困難模式']]],
  ['sub', '字幕大小', 'sel', [[0, '小'], [1, '中'], [2, '大']]],
  ['subbg', '字幕背景', 'sel', [[0, '無'], [1, '半透明'], [2, '不透明']]],
  ['flash', '閃爍強度', 'rng', [0, 100]], ['blur', '模糊強度', 'rng', [0, 100]],
  ['hint', '眨眼提示', 'sel', [[0, '低（85%）'], [1, '中（65%）'], [2, '高（50%）']]],
  ['dryMul', '乾燥速度 %', 'rng', [40, 150]],
  ['master', '主音量', 'rng', [0, 100]], ['voice', '語音', 'rng', [0, 100]], ['sfx', '音效', 'rng', [0, 100]], ['amb', '環境音', 'rng', [0, 100]],
  ['cb', '色彩替代提示', 'sel', [[false, '關'], [true, '開（警報加註文字）']]],
  ['tts', '朗讀台詞', 'sel', [[false, '關'], [true, '開（瀏覽器語音）']]],
  ['touchUI', '觸控按鈕', 'sel', [['auto', '自動'], ['on', '開'], ['off', '關']]],
];
function buildSettings() {
  const F = $('#setForm'); F.innerHTML = '';
  for (const [k, lab, type, opt] of SETROWS) {
    const row = document.createElement('div'); row.className = 'srow'; const l = document.createElement('label'); l.textContent = lab; l.htmlFor = 's_' + k; row.appendChild(l);
    let inp; const out = document.createElement('output');
    if (type === 'sel') { inp = document.createElement('select'); opt.forEach(([v, t]) => { const o = document.createElement('option'); o.value = String(v); o.textContent = t; if (String(SET[k]) === String(v)) o.selected = true; inp.appendChild(o); }); inp.onchange = () => { const v = opt.find(x => String(x[0]) === inp.value)[0]; SET[k] = v; saveSet(); applySet(); }; }
    else { inp = document.createElement('input'); inp.type = 'range'; inp.min = opt[0]; inp.max = opt[1]; inp.value = SET[k]; out.textContent = SET[k]; inp.oninput = () => { SET[k] = +inp.value; out.textContent = inp.value; saveSet(); applySet(); }; }
    inp.id = 's_' + k; row.appendChild(inp); row.appendChild(out); F.appendChild(row);
  }
}
function openSettings() {
  buildSettings();
  const v = document.createElement('div'); v.className = 'srow vo';
  v.innerHTML = '<label>真人配音</label><div><span id="voStatus"></span><div class="vobtns"><button id="voImp">匯入錄音檔</button><button id="voClr">清除匯入</button><a href="script.html" target="_blank" rel="noopener">配音腳本</a></div></div><output></output>';
  $('#setForm').appendChild(v); refreshVoStatus();
  $('#voImp').onclick = () => $('#voFiles').click();
  $('#voClr').onclick = async () => { try { await idbClear(); } catch (e) { } VO.imported.forEach(k => VO.buf.delete(k)); VO.imported.clear(); refreshVoStatus(); toast('已清除匯入的錄音'); };
  $('#settings').hidden = false;
}
$('#voFiles').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) importVoices(f); });
function setPause(on) {
  if (!started) return; paused = on; $('#pause').hidden = !on;
  if (AU.ctx) on ? AU.ctx.suspend() : AU.ctx.resume();
  if (on) { AU.ttsCancel(); setTimeout(() => $('#pResume').focus(), 30); }
}

/* ================= 輸入 ================= */
function toCanvas(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; }
cv.addEventListener('mousemove', e => {
  [MX, MY] = toCanvas(e); mxn = MX / W * 2 - 1; myn = MY / H * 2 - 1;
  const hl = $('#hotlabel'); if (!started || paused || S.scene === 'corridor') return;
  const h = anyPanel() ? null : hotAt(MX, MY);
  if (h) { hl.hidden = false; hl.textContent = '[E] ' + (typeof h.lab === 'function' ? h.lab() : h.lab); const r = cv.getBoundingClientRect(); hl.style.left = (MX / W * 100) + '%'; hl.style.top = (MY / H * 100) + '%'; cv.style.cursor = 'pointer'; }
  else { hl.hidden = true; cv.style.cursor = 'default'; }
});
cv.addEventListener('pointerdown', e => { [MX, MY] = toCanvas(e); if (e.pointerType !== 'mouse') { mxn = MX / W * 2 - 1; myn = MY / H * 2 - 1; } });
cv.addEventListener('click', () => { if (!started || paused || anyPanel()) return; lastInputs.push(performance.now()); if (S.scene === 'corridor') { const p = nearProp(); if (p) interact(p); return; } interact(hotAt(MX, MY)); });
document.addEventListener('click', e => { const c = e.target.closest('[data-close]'); if (!c) return; const k = c.dataset.close; if (k === 'ws') closeWS(); if (k === 'cctv') closeCCTV(); if (k === 'valve') closeValve(); if (k === 'doc') closeDoc(); if (k === 'log') toggleLog(); });
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (!started) return;
  if (e.target.matches('input,select') && k !== 'escape') return;
  if (['tab', ' ', 'arrowup', 'arrowdown'].includes(k) || k === 'control') e.preventDefault();
  lastInputs.push(performance.now()); if (lastInputs.length > 10) lastInputs.shift();
  if (k === 'escape') { if (!$('#settings').hidden) { $('#settings').hidden = true; return; } if (!$('#log').hidden) { toggleLog(); return; } if (!$('#doc').hidden) { closeDoc(); return; } if (!$('#ws').hidden) { closeWS(); return; } if (!$('#valve').hidden) { closeValve(); return; } if (cctvOpen() && !S.grid) { closeCCTV(); return; } setPause(!paused); return; }
  if (paused && k !== 'tab') return;
  if (k === 'tab') { if (!$('#pause').hidden) return; toggleLog(); return; }
  keys[k] = true;
  if (k === ' ') { if (document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur(); if (e.repeat) return; if (canBlink()) blink(); return; }
  if (e.repeat) return;
  if (k === 'e') {
    if (!$('#doc').hidden) return closeDoc(); if (!$('#ws').hidden) return closeWS(); if (!$('#valve').hidden) return closeValve();
    if (anyPanel()) return;
    if (S.scene === 'corridor') return interact(nearProp());
    return interact(hotAt(MX, MY));
  }
  if (S.scene === 'corridor') {
    if (k === 'c' || k === 'control') { S.cor.crouch = !S.cor.crouch; toast(S.cor.crouch ? '放低身體' : '站起', 900); }
    if (k === 'r' && S.cor.look <= 0 && !S.busy) lookBack();
    return;
  }
  if (k === 'c') { if (cctvOpen()) closeCCTV(); else if (S.scene === 'room' && !anyPanel()) openCCTV(); return; }
  if (/^[1-4]$/.test(k) && cctvOpen()) { switchCam(+k); return; }
  if ((k === 's' || k === 'arrowdown' || k === 'w' && S.view === 'door') && !anyPanel()) turn();
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (started && !paused && !S.lockInput) setPause(true); });
async function lookBack() {
  const c = S.cor; c.look = 1.4; AU.rustle(0, .3, .4);
  if (S.ch === 'return') {
    S.flags.lookedBack = (S.flags.lookedBack || 0) + 1;
    if (S.flags.lookedBack === 1) { S.corFigs = [{ z: c.z + 5, x: 0, face: true, alpha: .95 }]; AU.sting(.7); await wait(1.1); await blink(.9); S.corFigs = []; LIGHTS.forEach(L => { if (Math.abs(L.z - c.z) > 4 && L.z > c.z) L.on = 0; }); await mono('……什麼都沒有。', 1.8); await mono('不要回頭。', 1.6); }
    else { await wait(.6); mono('……'); }
  }
}

/* ================= 觸控按鈕 ================= */
function hold(id, key) { const b = $(id); const on = e => { e.preventDefault(); keys[key] = true; b.classList.add('on'); }; const off = () => { keys[key] = false; b.classList.remove('on'); }; b.addEventListener('pointerdown', on); ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => b.addEventListener(ev, off)); }
hold('#tcFwd', 'w'); hold('#tcBack', 's'); hold('#tcRun', 'shift');
const tap = (id, fn) => $(id).addEventListener('click', e => { e.preventDefault(); if (!started) return; fn(); });
tap('#tcBlink', () => { if (canBlink()) blink(); });
tap('#tcCrouch', () => { if (S.scene === 'corridor') S.cor.crouch = !S.cor.crouch; });
tap('#tcLook', () => { if (S.scene === 'corridor' && S.cor.look <= 0 && !S.busy && !paused) lookBack(); });
tap('#tcAct', () => { if (!paused) interact(nearProp()); });
tap('#tcCam', () => { if (paused) return; if (cctvOpen()) closeCCTV(); else if (S.scene === 'room' && !anyPanel()) openCCTV(); });
tap('#tcLog', () => { if ($('#pause').hidden) toggleLog(); });
tap('#tcPause', () => setPause(!paused));
$('#zIn').onclick = () => { S.camZoom = clamp(S.camZoom + .3, 1, 2.6); S.camMX = S.camMX ?? .5; };
$('#zOut').onclick = () => { S.camZoom = clamp(S.camZoom - .3, 1, 2.6); };
async function goFull() { const el = document.documentElement; try { await (el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen && el.webkitRequestFullscreen()); } catch (e) { toast('此環境不支援全螢幕', 1800); return; } try { await screen.orientation.lock('landscape'); } catch (e) { } }
$('#tFull').onclick = goFull; $('#pFull').onclick = goFull;
$('#rotOk').onclick = () => document.body.classList.add('allowPortrait');
document.addEventListener('contextmenu', e => { if (isTouch()) e.preventDefault(); });

/* ================= 標題 ================= */
$('#bPlay').onclick = () => playTape(); $('#bPause').onclick = () => pauseTape(); $('#bStop').onclick = () => stopTape();
$('#bMark').onclick = () => markBtn(); $('#bAnalyze').onclick = () => analyze(false); $('#bSave').onclick = () => saveBtn();
$('#pResume').onclick = () => setPause(false); $('#pSettings').onclick = openSettings; $('#pLog').onclick = () => { setPause(false); toggleLog(); };
$('#pLoad').onclick = () => { try { sessionStorage.setItem('shift00.autocont', '1'); } catch (e) { } location.reload(); };
$('#pTitle').onclick = () => location.reload();
$('#setClose').onclick = () => { $('#settings').hidden = true; };
$('#tSet').onclick = openSettings;
const sv = readSave(); if (sv && sv.ch) { $('#tCont').hidden = false; $('#tCont').textContent = '繼續（' + ({ prologue: '序幕', act1: '第一幕', act2: '第二幕', act3: '第三幕', corridor: '第三幕・走廊', bath: '第三幕・盥洗室', return: '第三幕・返回', act4: '第四幕', ending: '第五幕' }[sv.ch] || '') + '）'; }
document.querySelectorAll('#diffPick input').forEach(r => { r.checked = r.value === SET.diff; r.onchange = () => { SET.diff = r.value; saveSet(); }; });
async function start(cont) {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }
  AU.init(); applySet(); await Promise.all([loadAll(), Promise.race([loadVoices(), new Promise(r => setTimeout(r, 6000))])]);
  $('#title').hidden = true; started = true; paused = false; buildKnobs(); buildCamTabs(); pushFilters();
  if (cont && sv) {
    Object.assign(S.flags, sv.flags || {}); S.clues = sv.clues || []; S.tapes = sv.tapes || {}; S.hidden = sv.hidden || []; S.choice = sv.choice ?? null; S.objDone = sv.objDone || [];
    const ch = sv.ch; baseline(ch);
    const clocks = { prologue: 0, act1: 10, act2: 71, act3: 166, corridor: 192, bath: 205, return: 240, act4: 266, ending: 360 };
    S.clock = clocks[ch]; S.clockCap = clocks[ch];
    if (['act1', 'act2', 'act3', 'act4', 'ending'].includes(ch)) { S.scene = 'room'; S.view = 'desk'; ensureRoom(); }
    if (ch === 'act1') { TP.id = null; }
    if (ch === 'corridor') { S.scene = 'corridor'; S.cor.z = 1.2; S.cor.dir = 1; $('#hud').hidden = false; AU.loop('rain'); AU.loop('drone'); }
    if (ch === 'bath') { S.scene = 'bath'; $('#hud').hidden = false; AU.loop('rain'); AU.loop('drone'); }
    if (ch === 'return') { S.scene = 'corridor'; S.cor.z = 62.2; S.cor.dir = -1; $('#hud').hidden = false; AU.loop('rain'); AU.loop('drone'); }
    if (ch === 'prologue') { runChapter('prologue'); return; }
    // 讀檔後，若該章需要已載入的磁帶，自動放入
    if (ch === 'act1') loadTape('t04'); if (ch === 'act2') loadTape('tdir'); if (ch === 'act3') loadTape('t09');
    runChapter(ch);
  } else { try { localStorage.removeItem('shift00.save'); } catch (e) { } runChapter('prologue'); }
}
$('#tNew').onclick = () => start(false);
$('#tCont').onclick = () => start(true);
try { if (sessionStorage.getItem('shift00.autocont')) { sessionStorage.removeItem('shift00.autocont'); $('#tCont').focus(); } } catch (e) { }
applySet();
requestAnimationFrame(frame);
window.__shift = { S, TP, kv, setKnob, runChapter, get T() { return T; }, refreshCamTabs };
}
