/* 瞳孔與聲紋：第零號夜班 — 程序化音訊引擎
   所有聲音皆即時合成：環境音、音效、類人聲（磁帶語音），以及磁帶濾波鏈。 */
'use strict';
const AU = (() => {
  let ctx = null, master, sfxBus, ambBus, voiceBus, tapeIn, tapeOut, analyser, reverb, revSend;
  let hp, lp, notch, bp, bpGain, dirGain, humGain, hissGain, humOsc, humOsc2;
  let noiseBuf = null;
  const vol = { master: .9, voice: 1, sfx: .9, amb: .8 };
  const loops = {};
  const tapeHandles = new Set();
  let ttsOn = false, ttsVoice = null;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    master = ctx.createGain(); master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 4;
    master.disconnect(); master.connect(comp); comp.connect(ctx.destination);
    sfxBus = ctx.createGain(); ambBus = ctx.createGain(); voiceBus = ctx.createGain();
    [sfxBus, ambBus, voiceBus].forEach(b => b.connect(master));
    // noise buffer
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = .99765 * b0 + w * .099; b1 = .963 * b1 + w * .2965; b2 = .57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * .1848) * .2; }
    // reverb
    reverb = ctx.createConvolver();
    const len = ctx.sampleRate * 2.8, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    reverb.buffer = ir; revSend = ctx.createGain(); revSend.gain.value = .9; revSend.connect(reverb); reverb.connect(master);
    // tape chain
    tapeIn = ctx.createGain();
    hp = biq('highpass', 20, .7); lp = biq('lowpass', 12000, .7); notch = biq('notch', 120, 7); notch.type = 'allpass';
    bp = biq('bandpass', 1000, 2.2); bpGain = ctx.createGain(); bpGain.gain.value = 0; dirGain = ctx.createGain();
    analyser = ctx.createAnalyser(); analyser.fftSize = 4096; analyser.smoothingTimeConstant = .6; analyser.minDecibels = -105; analyser.maxDecibels = -15;
    tapeOut = ctx.createGain(); tapeOut.gain.value = .8;
    tapeIn.connect(hp); hp.connect(lp); lp.connect(notch);
    notch.connect(dirGain); notch.connect(bp); bp.connect(bpGain);
    dirGain.connect(analyser); bpGain.connect(analyser); analyser.connect(tapeOut); tapeOut.connect(voiceBus);
    // hum + hiss (gated per tape)
    humGain = ctx.createGain(); humGain.gain.value = 0; humGain.connect(tapeIn);
    humOsc = ctx.createOscillator(); humOsc.frequency.value = 120; humOsc.connect(humGain); humOsc.start();
    humOsc2 = ctx.createOscillator(); humOsc2.frequency.value = 240; const h2 = ctx.createGain(); h2.gain.value = .12; humOsc2.connect(h2); h2.connect(humGain); humOsc2.start();
    hissGain = ctx.createGain(); hissGain.gain.value = 0; const hiss = noiseSrc(true); const hf = biq('highpass', 3000, .5); hiss.connect(hf); hf.connect(hissGain); hissGain.connect(tapeIn); hiss.start();
    applyVol();
  }
  const now = () => ctx ? ctx.currentTime : 0;
  function biq(type, f, q) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q !== undefined) b.Q.value = q; return b; }
  function noiseSrc(loop) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = !!loop; return s; }
  function env(g, t, a, peak, dcy) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, .0002), t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + dcy); }
  function applyVol() {
    if (!ctx) return;
    master.gain.value = vol.master; sfxBus.gain.value = vol.sfx; ambBus.gain.value = vol.amb; voiceBus.gain.value = vol.voice;
  }
  function setVolumes(v) { Object.assign(vol, v); applyVol(); }

  // ---------- spatial destinations ----------
  function dest(kind = 'near', pan = 0, bus) {
    const out = bus || sfxBus;
    if (kind === 'tape') return tapeIn;
    const g = ctx.createGain(); const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    let head = g;
    if (kind === 'far') { const f = biq('lowpass', 1500); g.gain.value = .32; g.connect(f); head = f; sendRev(f, 1.1); }
    else if (kind === 'wall') { const f = biq('lowpass', 380); g.gain.value = .85; g.connect(f); head = f; sendRev(f, .5); }
    else if (kind === 'pa') { const f = biq('bandpass', 1300, .8); const ws = ctx.createWaveShaper(); ws.curve = curve(6); g.gain.value = .9; g.connect(f); f.connect(ws); head = ws; sendRev(ws, .7); }
    else if (kind === 'ear') { g.gain.value = 1; }
    else if (kind === 'room') { g.gain.value = .7; sendRev(g, .35); }
    else { sendRev(g, .15); }
    if (p) { p.pan.value = pan; head.connect(p); p.connect(out); } else head.connect(out);
    return g;
  }
  function sendRev(node, amt) { const s = ctx.createGain(); s.gain.value = amt; node.connect(s); s.connect(revSend); }
  function curve(k) { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; c[i] = (1 + k) * x / (1 + k * Math.abs(x)); } return c; }

  // ---------- babble voice ----------
  const PROFILES = {
    wanru: { f0: 208, jit: 26, breath: .42, form: 1.14, rasp: .3 },
    director: { f0: 94, jit: 9, breath: .06, form: .88, rasp: 0 },
    researcher: { f0: 132, jit: 18, breath: .1, form: 1, rasp: 0 },
    zhou: { f0: 117, jit: 15, breath: .14, form: .95, rasp: .05 },
    lin: { f0: 121, jit: 14, breath: .12, form: 1, rasp: .05 },
    pa: { f0: 150, jit: 6, breath: 0, form: 1.05, rasp: 0 },
    zero: { mix: ['lin', 'zhou', 'wanru', 'lin'] },
  };
  const VOW = [[800, 1200], [300, 2300], [350, 800], [500, 1800], [520, 900], [650, 1700]];
  function units(text) {
    const arr = []; for (const ch of Array.from(text)) {
      if ('，、；：'.includes(ch)) arr.push({ p: 1.1 }); else if ('。！？'.includes(ch)) arr.push({ p: 1.6 });
      else if (ch === '…') arr.push({ p: .9 }); else if ('—「」『』（）() 　'.includes(ch)) arr.push({ p: .3 });
      else arr.push({ s: 1 });
    } return arr;
  }
  function voice(profile, text, dur, opt = {}) {
    if (!ctx) return { stop() { } };
    const P = PROFILES[profile] || PROFILES.lin;
    const mixList = P.mix ? P.mix.map(n => PROFILES[n]) : null;
    const t0 = now() + .03, u = units(text);
    const tot = u.reduce((a, x) => a + (x.s || x.p), 0) || 1;
    const ud = dur / tot;
    const osc = ctx.createOscillator(); osc.type = 'sawtooth';
    const src = ctx.createGain(); src.gain.value = 0;
    const f1 = biq('bandpass', 500, 7), f2 = biq('bandpass', 1500, 9), f3 = biq('bandpass', 2800, 4);
    const g1 = ctx.createGain(), g2 = ctx.createGain(), g3 = ctx.createGain(); g1.gain.value = 1.6; g2.gain.value = .9; g3.gain.value = .35;
    const sum = ctx.createGain(); sum.gain.value = (opt.gain ?? 1) * 1.4;
    osc.connect(src); src.connect(f1); src.connect(f2); src.connect(f3); f1.connect(g1); f2.connect(g2); f3.connect(g3);
    [g1, g2, g3].forEach(g => g.connect(sum));
    const nz = noiseSrc(true); const nf = biq('highpass', 1800, .6); const ng = ctx.createGain(); ng.gain.value = 0;
    nz.connect(nf); nf.connect(ng); ng.connect(sum);
    const ln = biq('lowpass', opt.track === 'high' ? 6000 : 3600);
    sum.connect(ln);
    let tail = ln;
    if (opt.track === 'low') { const t = biq('lowpass', 850, .9); ln.connect(t); tail = t; }
    if (opt.track === 'high') { const t = biq('highpass', 1150, .9); ln.connect(t); tail = t; }
    const out = opt.node || dest(opt.dest || 'ear', opt.pan || 0, voiceBus);
    tail.connect(out);
    let t = t0, i = 0, decl = 1;
    const nS = u.filter(x => x.s).length; let k = 0;
    for (const x of u) {
      if (x.p) { src.gain.setTargetAtTime(0.0001, t, .03); if (P.breath || (mixList)) ng.gain.setTargetAtTime(.015, t, .05); t += x.p * ud; ng.gain.setTargetAtTime(0, t - .02, .02); continue; }
      const PP = mixList ? mixList[(i + (Math.random() * 3 | 0)) % mixList.length] : P;
      const d = ud * (0.85 + Math.random() * .3);
      decl = 1 - .12 * (k / Math.max(1, nS)); k++;
      const f0 = (PP.f0 + (Math.random() * 2 - 1) * PP.jit) * decl * (opt.pitch || 1);
      osc.frequency.setTargetAtTime(f0, t, .02);
      osc.frequency.setTargetAtTime(f0 * (.94 + Math.random() * .1), t + d * .6, .05);
      const v = VOW[Math.random() * VOW.length | 0], fm = PP.form * (opt.track === 'high' ? 1.35 : opt.track === 'low' ? .8 : 1);
      f1.frequency.setTargetAtTime(v[0] * fm, t, .025); f2.frequency.setTargetAtTime(v[1] * fm, t, .025);
      if (Math.random() < .65) { ng.gain.setValueAtTime(.0, t); ng.gain.linearRampToValueAtTime(.18 + PP.breath * .2, t + .012); ng.gain.linearRampToValueAtTime(PP.breath * .06, t + .05); }
      src.gain.setValueAtTime(src.gain.value > .001 ? .2 : 0.0001, t);
      src.gain.linearRampToValueAtTime(.9 - PP.breath * .4, t + Math.min(.05, d * .3));
      src.gain.linearRampToValueAtTime(.55, t + d * .75);
      src.gain.linearRampToValueAtTime(.08, t + d);
      t += d; i++;
    }
    src.gain.setTargetAtTime(0.0001, t, .04); ng.gain.setTargetAtTime(0, t, .04);
    osc.start(t0); nz.start(t0, Math.random() * 2); osc.stop(t + .4); nz.stop(t + .4);
    const h = { stop() { try { const n = now(); sum.gain.cancelScheduledValues(n); sum.gain.setTargetAtTime(0, n, .02); osc.stop(n + .1); nz.stop(n + .1); } catch (e) { } tapeHandles.delete(h); } };
    if (opt.dest === 'tape') tapeHandles.add(h);
    osc.onended = () => tapeHandles.delete(h);
    return h;
  }
  // ---------- 真人錄音 ----------
  function playBuf(buf, opt = {}) {
    if (!ctx || !buf) return { stop() { } };
    const s = ctx.createBufferSource(); s.buffer = buf; const g = ctx.createGain(); g.gain.value = opt.gain ?? 1; s.connect(g); let tail = g;
    if (opt.tape) { const a = biq('highpass', 170, .7), b = biq('lowpass', 4300, .7), w = ctx.createWaveShaper(); w.curve = curve(1.6); tail.connect(a); a.connect(b); b.connect(w); tail = w; }
    if (opt.track === 'low') { const t = biq('lowpass', 850, .9); tail.connect(t); tail = t; }
    if (opt.track === 'high') { const t = biq('highpass', 1150, .9); tail.connect(t); tail = t; }
    tail.connect(opt.node || dest(opt.dest || 'ear', opt.pan || 0, voiceBus));
    s.start(now() + .02);
    const h = { stop() { try { s.stop(); } catch (e) { } tapeHandles.delete(h); } };
    if (opt.dest === 'tape') tapeHandles.add(h); s.onended = () => tapeHandles.delete(h);
    return h;
  }
  const decode = ab => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej));
  function stopTapeVoices() { for (const h of [...tapeHandles]) h.stop(); tapeHandles.clear(); }

  // ---------- TTS (可選) ----------
  function setTTS(on) {
    ttsOn = on && 'speechSynthesis' in window;
    if (ttsOn && !ttsVoice) { const pick = () => { const vs = speechSynthesis.getVoices(); ttsVoice = vs.find(v => /zh[-_]TW/i.test(v.lang)) || vs.find(v => /zh/i.test(v.lang)) || null; }; pick(); speechSynthesis.onvoiceschanged = pick; }
  }
  function tts(text, profile) {
    if (!ttsOn) return; try {
      const u = new SpeechSynthesisUtterance(text.replace(/[（(].*?[）)]/g, ''));
      if (ttsVoice) u.voice = ttsVoice; u.lang = 'zh-TW';
      u.rate = .82; u.pitch = { wanru: 1.15, director: .55, researcher: .9, zhou: .75, lin: .8, pa: 1, zero: .4 }[profile] ?? .8;
      u.volume = Math.min(1, vol.voice * vol.master * .8);
      speechSynthesis.speak(u);
    } catch (e) { }
  }
  function ttsCancel() { try { speechSynthesis.cancel(); } catch (e) { } }

  // ---------- tape filter control ----------
  function setTape(o) {
    if (!ctx) return; const n = now();
    if (o.lp !== undefined) lp.frequency.setTargetAtTime(o.lp, n, .02);
    if (o.hp !== undefined) hp.frequency.setTargetAtTime(o.hp, n, .02);
    if (o.notch !== undefined) notch.frequency.setTargetAtTime(o.notch, n, .02);
    if (o.notchOn !== undefined) { const ty = o.notchOn ? 'notch' : 'allpass'; if (notch.type !== ty) notch.type = ty; }
    if (o.bpOn !== undefined) { bpGain.gain.setTargetAtTime(o.bpOn ? 2.2 : 0, n, .03); dirGain.gain.setTargetAtTime(o.bpOn ? 0.08 : 1, n, .03); }
    if (o.bp !== undefined) bp.frequency.setTargetAtTime(o.bp, n, .02);
    if (o.vol !== undefined) tapeOut.gain.setTargetAtTime(o.vol, n, .02);
    if (o.hum !== undefined) humGain.gain.setTargetAtTime(o.hum, n, .05);
    if (o.hiss !== undefined) hissGain.gain.setTargetAtTime(o.hiss, n, .05);
  }

  // ---------- SFX ----------
  function knock(kind = 'wall', pan = 0, g = 1) {
    const t = now(), d = dest(kind, pan);
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(55, t + .12);
    const og = ctx.createGain(); env(og, t, .004, .9 * g, .18); o.connect(og); og.connect(d); o.start(t); o.stop(t + .3);
    const n = noiseSrc(); const f = biq('lowpass', 900); const ng = ctx.createGain(); env(ng, t, .002, .7 * g, .07); n.connect(f); f.connect(ng); ng.connect(d); n.start(t, Math.random()); n.stop(t + .15);
  }
  function knocks(count, gap, kind, pan, g) { for (let i = 0; i < count; i++) setTimeout(() => knock(kind, pan, g), i * gap * 1000); }
  function clang(kind = 'far', pan = .5, g = 1) {
    const t = now(), d = dest(kind, pan);
    [212, 347, 563, 891, 1302].forEach((f, i) => { const o = ctx.createOscillator(); o.frequency.value = f * (1 + Math.random() * .01); const og = ctx.createGain(); env(og, t, .003, .25 * g / (i + 1), 2.2 - i * .3); o.connect(og); og.connect(d); o.start(t); o.stop(t + 2.6); });
    const n = noiseSrc(); const ng = ctx.createGain(); env(ng, t, .002, .5 * g, .08); n.connect(ng); ng.connect(d); n.start(t); n.stop(t + .2);
  }
  function handle(pan = 0, g = 1) {
    const t = now(), d = dest('room', pan);
    for (let k = 0; k < 2; k++) { const n = noiseSrc(); const f = biq('bandpass', 2400, 3); const ng = ctx.createGain(); env(ng, t + k * .35, .002, .6 * g, .05); n.connect(f); f.connect(ng); ng.connect(d); n.start(t + k * .35, Math.random()); n.stop(t + k * .35 + .1); }
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(900, t + .05); o.frequency.linearRampToValueAtTime(760, t + .32);
    const og = ctx.createGain(); og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(.05 * g, t + .1); og.gain.linearRampToValueAtTime(0, t + .33); o.connect(og); og.connect(d); o.start(t); o.stop(t + .4);
  }
  function creak(pan = .5, g = 1, len = .7) {
    const t = now(), d = dest('room', pan);
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t);
    for (let i = 0; i < 8; i++) o.frequency.setValueAtTime(55 + Math.random() * 40, t + i * len / 8);
    const f = biq('bandpass', 1100, 6); const og = ctx.createGain(); og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(.35 * g, t + .08); og.gain.linearRampToValueAtTime(.2 * g, t + len * .7); og.gain.linearRampToValueAtTime(0, t + len);
    o.connect(f); f.connect(og); og.connect(d); o.start(t); o.stop(t + len + .1);
  }
  function rustle(pan = .5, g = 1, len = 1.6) {
    const t = now(), d = dest('room', pan); const n = noiseSrc(); const f = biq('bandpass', 2600, 1.2); const ng = ctx.createGain();
    ng.gain.setValueAtTime(0, t); for (let i = 1; i <= 6; i++) ng.gain.linearRampToValueAtTime((.05 + Math.random() * .1) * g, t + i * len / 7); ng.gain.linearRampToValueAtTime(0, t + len);
    n.connect(f); f.connect(ng); ng.connect(d); n.start(t, Math.random()); n.stop(t + len + .1);
  }
  function step(kind = 'room', pan = 0, g = 1, run = false) {
    const t = now(), d = dest(kind, pan);
    const n = noiseSrc(); const f = biq('lowpass', run ? 1400 : 900); const ng = ctx.createGain(); env(ng, t, .004, .55 * g, run ? .09 : .12); n.connect(f); f.connect(ng); ng.connect(d); n.start(t, Math.random() * 2); n.stop(t + .2);
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(75, t); o.frequency.exponentialRampToValueAtTime(45, t + .08); const og = ctx.createGain(); env(og, t, .003, .5 * g, .1); o.connect(og); og.connect(d); o.start(t); o.stop(t + .15);
    const n2 = noiseSrc(); const f2 = biq('bandpass', 3800, 2); const g2 = ctx.createGain(); env(g2, t + .05, .003, .06 * g, .05); n2.connect(f2); f2.connect(g2); g2.connect(d); n2.start(t + .05, Math.random()); n2.stop(t + .15);
  }
  function breath(kind = 'ear', pan = 0, g = 1, slow = 1) {
    const t = now(), d = dest(kind, pan); const n = noiseSrc(); const f = biq('bandpass', 1100, .9); const ng = ctx.createGain();
    const a = 1.1 * slow; ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(.22 * g, t + a * .7); ng.gain.linearRampToValueAtTime(0, t + a); ng.gain.linearRampToValueAtTime(.16 * g, t + a + .9 * slow); ng.gain.linearRampToValueAtTime(0, t + a + 1.8 * slow);
    f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(1400, t + a); f.frequency.linearRampToValueAtTime(700, t + a + 1.8 * slow);
    n.connect(f); f.connect(ng); ng.connect(d); n.start(t, Math.random()); n.stop(t + a + 2 * slow);
  }
  function heart(g = 1, kind = 'ear') {
    const t = now(), d = dest(kind, 0);
    [[0, 1], [.27, .65]].forEach(([o2, a]) => { const o = ctx.createOscillator(); o.frequency.setValueAtTime(62, t + o2); o.frequency.exponentialRampToValueAtTime(38, t + o2 + .13); const og = ctx.createGain(); env(og, t + o2, .006, .8 * g * a, .16); o.connect(og); og.connect(d); o.start(t + o2); o.stop(t + o2 + .3); });
  }
  function page(kind = 'near', pan = 0, g = 1) {
    const t = now(), d = dest(kind, pan); const n = noiseSrc(); const f = biq('highpass', 1800, .7); const ng = ctx.createGain();
    ng.gain.setValueAtTime(0, t); for (let i = 0; i < 9; i++) ng.gain.linearRampToValueAtTime((i % 2 ? .05 : .22) * g, t + i * .035); ng.gain.linearRampToValueAtTime(0, t + .45);
    n.connect(f); f.connect(ng); ng.connect(d); n.start(t, Math.random()); n.stop(t + .5);
  }
  function clunk(g = 1) { const t = now(), d = dest('near', -.2); const o = ctx.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(60, t + .05); const og = ctx.createGain(); env(og, t, .002, .18 * g, .07); const f = biq('lowpass', 1200); o.connect(f); f.connect(og); og.connect(d); o.start(t); o.stop(t + .12); }
  function beep(f = 1200, g = .08, len = .08) { const t = now(), d = dest('near', 0); const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f; const og = ctx.createGain(); og.gain.setValueAtTime(g, t); og.gain.setValueAtTime(0, t + len); const lp2 = biq('lowpass', 3000); o.connect(lp2); lp2.connect(og); og.connect(d); o.start(t); o.stop(t + len + .02); }
  function staticBurst(len = .4, g = 1) { const t = now(), d = dest('near', 0); const n = noiseSrc(); const f = biq('bandpass', 3000, .4); const ng = ctx.createGain(); ng.gain.setValueAtTime(.25 * g, t); ng.gain.linearRampToValueAtTime(0, t + len); n.connect(f); f.connect(ng); ng.connect(d); n.start(t, Math.random()); n.stop(t + len); }
  function zap(g = 1) { const t = now(), d = dest('room', .1); const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 100; const og = ctx.createGain(); og.gain.setValueAtTime(.12 * g, t); og.gain.setValueAtTime(0, t + .05); og.gain.setValueAtTime(.09 * g, t + .09); og.gain.setValueAtTime(0, t + .12); o.connect(og); og.connect(d); o.start(t); o.stop(t + .15); staticBurst(.08, .5 * g); }
  function drip(pan = (Math.random() - .5), g = 1) { const t = now(), d = dest('room', pan); const o = ctx.createOscillator(); o.frequency.setValueAtTime(1400 + Math.random() * 900, t); o.frequency.exponentialRampToValueAtTime(500, t + .06); const og = ctx.createGain(); env(og, t, .002, .05 * g, .08); o.connect(og); og.connect(d); o.start(t); o.stop(t + .12); }
  function unlock(pan = 0, g = 1) { const t = now(); for (let i = 0; i < 4; i++) setTimeout(() => { if (ctx) { const d = dest('room', pan); const n = noiseSrc(); const f = biq('bandpass', 1800 + i * 300, 4); const ng = ctx.createGain(); env(ng, now(), .002, .4 * g, .05); n.connect(f); f.connect(ng); ng.connect(d); n.start(now(), Math.random()); n.stop(now() + .1); } }, i * 90); setTimeout(() => clang('room', pan, .25 * g), 420); }
  function doorCreak(pan = 0, g = 1, len = 3.2) {
    const t = now(), d = dest('room', pan); const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(48, t); for (let i = 1; i < 14; i++) o.frequency.linearRampToValueAtTime(40 + Math.random() * 35, t + i * len / 14);
    const f = biq('bandpass', 700, 9); f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1300, t + len);
    const og = ctx.createGain(); og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(.5 * g, t + .4); og.gain.linearRampToValueAtTime(.3 * g, t + len * .8); og.gain.linearRampToValueAtTime(0, t + len);
    o.connect(f); f.connect(og); og.connect(d); o.start(t); o.stop(t + len + .1);
  }
  function splash(g = 1) { const t = now(), d = dest('near', 0); const n = noiseSrc(); const f = biq('bandpass', 1600, .6); const ng = ctx.createGain(); env(ng, t, .02, .45 * g, .7); n.connect(f); f.connect(ng); ng.connect(d); n.start(t, Math.random()); n.stop(t + 1); }
  function scratch(g = 1, len = 3) {
    const t = now(), d = dest('room', .1);
    for (let i = 0; i < len * 7; i++) { const tt = t + i / 7 + Math.random() * .05; const n = noiseSrc(); const f = biq('bandpass', 2500 + Math.random() * 2000, 5); const ng = ctx.createGain(); ng.gain.setValueAtTime(0, tt); ng.gain.linearRampToValueAtTime(.18 * g, tt + .03); ng.gain.linearRampToValueAtTime(0, tt + .11); n.connect(f); f.connect(ng); ng.connect(d); n.start(tt, Math.random() * 2); n.stop(tt + .13); }
  }
  function thud(g = 1, kind = 'room', pan = 0) { const t = now(), d = dest(kind, pan); const o = ctx.createOscillator(); o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(30, t + .3); const og = ctx.createGain(); env(og, t, .005, 1 * g, .5); o.connect(og); og.connect(d); o.start(t); o.stop(t + .6); }
  function sting(g = 1) { // low dissonant swell for important moments (not loud)
    const t = now(), d = dest('ear', 0);
    [55, 58.3, 82.4, 116.5].forEach((f, i) => { const o = ctx.createOscillator(); o.type = i % 2 ? 'triangle' : 'sine'; o.frequency.value = f; const og = ctx.createGain(); og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(.12 * g, t + 1.2); og.gain.linearRampToValueAtTime(0, t + 4); o.connect(og); og.connect(d); o.start(t); o.stop(t + 4.1); });
  }

  // ---------- loops ----------
  function loopStart(name, build) { if (!ctx || loops[name]) return; loops[name] = build(); }
  function loopStop(name, fade = .8) { const L = loops[name]; if (!L) return; delete loops[name]; const n = now(); L.g.gain.cancelScheduledValues(n); L.g.gain.setValueAtTime(L.g.gain.value, n); L.g.gain.linearRampToValueAtTime(0, n + fade); setTimeout(() => L.nodes.forEach(x => { try { x.stop(); } catch (e) { } }), fade * 1000 + 100); }
  function loopGain(name, v, tc = .5) { const L = loops[name]; if (L) L.g.gain.setTargetAtTime(v, now(), tc); }
  function loopParam(name, fn) { const L = loops[name]; if (L) fn(L); }
  const LOOPS = {
    rain: () => { const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(.22, now(), 1); const n = noiseSrc(true); const f = biq('lowpass', 800); const f2 = biq('highpass', 120); n.connect(f); f.connect(f2); f2.connect(g); g.connect(ambBus); n.start(); return { g, nodes: [n], f }; },
    drone: () => { const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(.09, now(), 2); const a = ctx.createOscillator(), b = ctx.createOscillator(); a.frequency.value = 41; b.frequency.value = 55.4; const l = ctx.createOscillator(); l.frequency.value = .07; const lg = ctx.createGain(); lg.gain.value = .04; l.connect(lg); lg.connect(g.gain); a.connect(g); b.connect(g); g.connect(ambBus); a.start(); b.start(); l.start(); return { g, nodes: [a, b, l] }; },
    buzz: () => { const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(.025, now(), 1); const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 100; const f = biq('bandpass', 400, 2); o.connect(f); f.connect(g); g.connect(ambBus); o.start(); return { g, nodes: [o] }; },
    water: () => { const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(.25, now(), .3); const n = noiseSrc(true); const f = biq('bandpass', 1500, .7); const f2 = biq('lowpass', 4000); n.connect(f); f.connect(f2); f2.connect(g); g.connect(sfxBus); n.start(); return { g, nodes: [n], f }; },
    alarm: () => { const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(.07, now(), .1); const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 660; const l = ctx.createOscillator(); l.type = 'square'; l.frequency.value = 1.6; const lg = ctx.createGain(); lg.gain.value = 140; l.connect(lg); lg.connect(o.frequency); const f = biq('lowpass', 1800); o.connect(f); f.connect(g); g.connect(sfxBus); sendRev(g, .6); o.start(); l.start(); return { g, nodes: [o, l] }; },
    tension: () => { const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(.05, now(), 3); const os = [73.4, 77.8, 110].map(f => { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.connect(g); o.start(); return o; }); const f = biq('lowpass', 500); g.disconnect(); g.connect(f); f.connect(ambBus); return { g, nodes: os }; },
    lowres: () => { const g = ctx.createGain(); g.gain.value = 0; const o = ctx.createOscillator(); o.frequency.value = 38; const o2 = ctx.createOscillator(); o2.frequency.value = 61; const l = ctx.createOscillator(); l.frequency.value = .5; const lg = ctx.createGain(); lg.gain.value = .5; const vg = ctx.createGain(); vg.gain.value = .5; l.connect(lg); lg.connect(vg.gain); o.connect(vg); o2.connect(vg); vg.connect(g); g.connect(tapeIn); o.start(); o2.start(); l.start(); return { g, nodes: [o, o2, l] }; },
  };
  function loop(name, on = true, fade) { if (!ctx) return; on ? loopStart(name, LOOPS[name]) : loopStop(name, fade); }

  return {
    init, now, voice, playBuf, decode, stopTapeVoices, setTape, setVolumes, vol, loop, loopGain, loopParam, get ctx() { return ctx; }, get analyser() { return analyser; },
    knock, knocks, clang, handle, creak, rustle, step, breath, heart, page, clunk, beep, staticBurst, zap, drip, unlock, doorCreak, splash, scratch, thud, sting,
    setTTS, tts, ttsCancel, PROFILES,
  };
})();
