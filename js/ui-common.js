// Shared screen pieces: modal, images with safe fallbacks, sounds, confetti.
import { esc, initials } from './util.js?v=202612251821';

export const SIL = c => 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 110"><circle cx="50" cy="36" r="20" fill="${c || '#5a7a64'}"/><path d="M12 108c2-28 18-42 38-42s36 14 38 42z" fill="${c || '#5a7a64'}"/></svg>`);

export const PLAYER_PH = SIL('#3d5c47');

export function crestPH(name, size = 48) {
  return `<span class="crest-ph" style="width:${size}px;height:${size}px;font-size:${Math.round(size / 2.8)}px" title="لا يوجد شعار موثّق">${esc(initials(name))}</span>`;
}

export function logoImg(c, size = 48, cls = 'logo') {
  if (!c?.logo) return crestPH(c?.ar || c?.nameAr || c?.en || '?', size);
  return `<img class="${cls}" src="${esc(c.logo)}" alt="${esc(c.ar || c.en || '')}" width="${size}" height="${size}" loading="lazy" referrerpolicy="no-referrer" data-fallback="crest" data-name="${esc(c.ar || c.en || '')}">`;
}

export function playerImg(src, alt = '', cls = '') {
  return `<img class="${cls}" src="${esc(src || PLAYER_PH)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer" data-fallback="player">`;
}

// one global handler: broken images become clean placeholders (never a wrong picture)
document.addEventListener('error', e => {
  const im = e.target;
  if (!(im instanceof HTMLImageElement) || im.dataset.failed || !im.dataset.fallback) return;
  // busy image servers sometimes refuse a burst of requests: try again twice before giving up
  const tries = +(im.dataset.tries || 0);
  if (tries < 2 && /^https?:/.test(im.src)) {
    im.dataset.tries = tries + 1;
    const src = im.src;
    setTimeout(() => { im.src = src + (src.includes('?') ? '&' : '?') + 'r=' + (tries + 1); }, 1500 * (tries + 1) + Math.random() * 800);
    return;
  }
  im.dataset.failed = '1';
  if (im.dataset.fallback === 'crest') {
    const s = document.createElement('span');
    s.innerHTML = crestPH(im.dataset.name || '?', im.width || 48);
    im.replaceWith(s.firstChild);
  } else if (im.dataset.fallback === 'player') im.src = PLAYER_PH;
}, true);

// ---------- modal ----------
export function modal({ title, body = '', footer = '', onClose, wide } = {}) {
  const root = document.getElementById('modal-root');
  const el = document.createElement('div');
  el.className = 'modal';
  el.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}" ${wide ? 'style="width:min(980px,100%)"' : ''}>
    <header><h3>${esc(title)}</h3><button class="x" aria-label="إغلاق">×</button></header>
    <div class="body">${body}</div>${footer ? `<footer>${footer}</footer>` : ''}</div>`;
  root.appendChild(el);
  const close = () => { el.remove(); document.removeEventListener('keydown', key); onClose?.(); };
  const key = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  el.querySelector('.x').onclick = close;
  el.addEventListener('mousedown', e => { if (e.target === el) close(); });
  return { el, body: el.querySelector('.body'), footer: el.querySelector('footer'), close };
}

export function confirmBox(msg, { ok = 'تأكيد', danger = false, cancel = 'إلغاء' } = {}) {
  return new Promise(res => {
    const m = modal({ title: 'تأكيد', body: `<p style="font-size:17px">${esc(msg)}</p>`,
      footer: `<button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(ok)}</button><button class="btn ghost" data-no>${esc(cancel)}</button>`, onClose: () => res(false) });
    m.footer.querySelector('[data-ok]').onclick = () => { res(true); m.el.remove(); };
    m.footer.querySelector('[data-no]').onclick = () => { res(false); m.el.remove(); };
  });
}

// ---------- sound ----------
// Each game event has a list of sounds the host can choose from (Settings → الأصوات).
// Files are played straight from the internet (myinstants.com, Wikimedia Commons); if one
// cannot load, a short synthesized sound is played instead.
const MI = 'https://www.myinstants.com/media/sounds/';
const C = 'https://upload.wikimedia.org/wikipedia/commons/transcoded/';
export const SOUND_EVENTS = [
  { key: 'round', name: 'بداية الجولة' },
  { key: 'yes', name: 'إجابة صحيحة ✓' },
  { key: 'no', name: 'إجابة خاطئة ✗' },
  { key: 'treble', name: 'الثلاثية (٣ من ٣)' },
  { key: 'win', name: 'النتيجة النهائية' },
];
export const SOUND_LIB = {
  round: [
    { id: 'whistle', name: 'صافرة حكم', url: MI + 'referee-whistle.mp3', dur: 2.5, vol: .8, page: 'https://www.myinstants.com/en/instant/referee-whistle-70248/' },
    { id: 'whistle2', name: 'صافرة حكم قوية', url: MI + 'reaction-referee-whistle.mp3', dur: 2.5, vol: .8, page: 'https://www.myinstants.com/en/instant/reaction-referee-whistle-72642/' },
    { id: 'ucl', name: 'دوري الأبطال (قصير)', url: MI + 'intro-uefa-champions-league2.mp3', dur: 5, vol: .7, page: 'https://www.myinstants.com/en/instant/uefa-champions-league/' },
    { id: 'drum', name: 'طبول وضربة', url: MI + 'short-drum-roll-and-impact-crash.mp3', dur: 4.5, vol: .8, page: 'https://www.myinstants.com/en/instant/short-drum-roll-and-impact-crash-68904/' },
    { id: 'c-whistle', name: 'صافرة خفيفة', url: C + '7/7d/218318_splicesound_referee-whistle-blow-gymnasium.wav/218318_splicesound_referee-whistle-blow-gymnasium.wav.mp3', dur: 1.6, vol: .6, page: 'https://commons.wikimedia.org/wiki/File:218318_splicesound_referee-whistle-blow-gymnasium.wav' },
  ],
  yes: [
    { id: 'ff', name: 'جرس Family Feud', url: MI + 'family-feud-correct-answer.mp3', dur: 2, vol: .9, page: 'https://www.myinstants.com/en/instant/family-feud-correct-answer-14988/' },
    { id: 'show', name: 'نغمة مسابقات', url: MI + 'correct.mp3', dur: 2, vol: .9, page: 'https://www.myinstants.com/en/instant/correct-answer-gameshow/' },
    { id: 'mill', name: 'المليون: صحيح', url: MI + 'correct_VsVqwRb.mp3', dur: 3.5, vol: .9, page: 'https://www.myinstants.com/en/instant/correct-millionaire-82475/' },
    { id: 'synth', name: 'نغمة بسيطة', synth: 'yes' },
  ],
  no: [
    { id: 'ff', name: 'بزّر Family Feud', url: MI + 'family-fued-wrong-buzzer.mp3', dur: 2, vol: .85, page: 'https://www.myinstants.com/en/instant/family-fued-wrong-buzzer-16879/' },
    { id: 'buzz', name: 'بزّر خطأ قصير', url: MI + 'wrong-answer-buzzer.mp3', dur: 2, vol: .85, page: 'https://www.myinstants.com/en/instant/wrong-answer-buzzer-6983/' },
    { id: 'mill', name: 'المليون: خطأ', url: MI + 'wrong_JbK803k.mp3', dur: 3, vol: .9, page: 'https://www.myinstants.com/en/instant/wrong-millionaire-93692/' },
    { id: 'price', name: 'بوق الخسارة', url: MI + 'wrong-price-is-right.mp3', dur: 3.5, vol: .8, page: 'https://www.myinstants.com/en/instant/wrong-price-is-right-55647/' },
    { id: 'synth', name: 'نغمة بسيطة', synth: 'no' },
  ],
  treble: [
    { id: 'siuu', name: 'سيييو! رونالدو', url: MI + 'ronaldo-siuu.mp3', dur: 3, vol: 1, page: 'https://www.myinstants.com/en/instant/ronaldo-siuu-92260/' },
    { id: 'goal', name: 'هتاف هدف', url: MI + 'stadium-goal-cheer.mp3', dur: 5, vol: .9, page: 'https://www.myinstants.com/en/instant/stadium-goal-cheer-20859/' },
    { id: 'jackpot', name: 'المليون: الجائزة', url: MI + 'jackpot_TBfYnna.mp3', dur: 6, vol: .9, page: 'https://www.myinstants.com/en/instant/jackpot-millionaire-24240/' },
    { id: 'c-cheer', name: 'تصفيق وهتاف', url: C + '1/1b/Clapping_hurray_%28cropped%29.oga/Clapping_hurray_%28cropped%29.oga.mp3', dur: 4, vol: .8, page: 'https://commons.wikimedia.org/wiki/File:Clapping_hurray_(cropped).oga' },
  ],
  win: [
    { id: 'ucl', name: 'نشيد دوري الأبطال', url: MI + 'intro-uefa-champions-league2.mp3', dur: 18, vol: .8, page: 'https://www.myinstants.com/en/instant/uefa-champions-league/' },
    { id: 'stadium', name: 'جمهور الملعب', url: MI + 'stadium-cheer.mp3', dur: 10, vol: .9, page: 'https://www.myinstants.com/en/instant/stadium-cheer-8134/' },
    { id: 'goal', name: 'هتاف هدف', url: MI + 'stadium-goal-cheer.mp3', dur: 10, vol: .9, page: 'https://www.myinstants.com/en/instant/stadium-goal-cheer-20859/' },
    { id: 'mill', name: 'المليون: الفوز', url: MI + 'final_2_41YMqQj.mp3', dur: 14, vol: .8, page: 'https://www.myinstants.com/en/instant/final-millionaire-97279/' },
    { id: 'c-stadium', name: 'جمهور وأبواق', url: C + '9/94/F1-Race-Crowd-Applause-Air-Horns.wav/F1-Race-Crowd-Applause-Air-Horns.wav.mp3', dur: 9, vol: .8, page: 'https://commons.wikimedia.org/wiki/File:F1-Race-Crowd-Applause-Air-Horns.wav' },
  ],
};
const DEFAULT_PICK = { round: 'whistle', yes: 'ff', no: 'ff', treble: 'siuu', win: 'ucl' };
let actx, soundOn = true, picks = { ...DEFAULT_PICK };
try { soundOn = localStorage.getItem('trio_sound') !== '0'; picks = { ...DEFAULT_PICK, ...JSON.parse(localStorage.getItem('trio_sound_picks') || '{}') }; } catch {}
export function setSound(v) { soundOn = v; try { localStorage.setItem('trio_sound', v ? '1' : '0'); } catch {} }
export function isSound() { return soundOn; }
export function soundPick(ev) { return picks[ev]; }
export function setSoundPick(ev, id) { picks[ev] = id; try { localStorage.setItem('trio_sound_picks', JSON.stringify(picks)); } catch {} }
function chosen(ev) { const list = SOUND_LIB[ev] || []; return list.find(x => x.id === picks[ev]) || (picks[ev] === 'none' ? null : list[0]); }

const audios = {};
function audioFor(f) {
  if (!f?.url) return null;
  if (audios[f.url] !== undefined) return audios[f.url];
  try { const a = new Audio(); a.preload = 'auto'; a.src = f.url; a.onerror = () => { audios[f.url] = null; }; audios[f.url] = a; }
  catch { audios[f.url] = null; }
  return audios[f.url];
}
export function preloadSounds() { SOUND_EVENTS.forEach(e => audioFor(chosen(e.key))); }

let playing = [];
export function stopSounds() { playing.forEach(a => { try { a.pause(); } catch {} }); playing = []; }
function playFile(f, delay = 0) {
  const base = audioFor(f);
  if (!base) return false;
  setTimeout(() => {
    try {
      const a = base.cloneNode(); a.volume = f.vol ?? .9; playing.push(a);
      const p = a.play(); if (p && p.catch) p.catch(() => synth(f.fallback));
      // fade out and stop after the useful part
      setTimeout(() => { let v = a.volume; const t = setInterval(() => { v -= .08; if (v <= 0) { clearInterval(t); a.pause(); playing = playing.filter(x => x !== a); } else a.volume = v; }, 60); }, f.dur * 1000);
    } catch {}
  }, delay);
  return true;
}

function synth(kind) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const seq = { yes: [[880, .07], [1320, .16]], no: [[220, .18], [160, .2]], treble: [[523, .1], [659, .1], [784, .1], [1046, .3]], pick: [[880, .05]],
      win: [[523, .15], [659, .15], [784, .15], [1046, .2], [784, .1], [1046, .5]], round: [[660, .08], [990, .12]] }[kind] || [[600, .05]];
    let t = actx.currentTime;
    for (const [fq, d] of seq) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = kind === 'no' ? 'sawtooth' : 'triangle'; o.frequency.value = fq;
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.2, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + d);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + d + .02); t += d * .9;
    }
  } catch {}
}

// play one game event with the host's chosen sound
// on a phone that controls a display screen, sounds go to the screen instead of playing here
let soundSink = null;
export function setSoundSink(fn) { soundSink = fn; if (fn) stopMusic(); }
export function sfx(kind, { force, id } = {}) {
  if (soundSink && !force) return soundSink(kind);
  if (!soundOn && !force) return;
  if (!SOUND_LIB[kind]) return synth(kind);           // small UI sounds (pick)
  const f = id ? (SOUND_LIB[kind].find(x => x.id === id) || null) : chosen(kind);
  if (!f) return;                                      // "بدون صوت"
  if (f.synth) return synth(f.synth);
  if (kind === 'win') stopSounds();
  if (!playFile({ ...f, fallback: kind })) synth(kind);
}

// ---------- text that always fits ----------
// Elements with data-fit="<min px>" shrink their font until the whole text is visible
// inside their box (nothing cut off, no "…").
export function fitText(root = document) {
  const els = [...root.querySelectorAll('[data-fit]')];
  els.forEach(el => {
    el.style.fontSize = '';
    if (!el.clientWidth) return;
    let fs = parseFloat(getComputedStyle(el).fontSize); const min = +el.dataset.fit || 9; let n = 0;
    while (overflows(el) && fs > min && n++ < 60) { fs -= .5; el.style.fontSize = fs + 'px'; }
  });
  // same-kind labels (e.g. the three names) share one size so they look even
  const groups = {};
  els.forEach(el => { const g = el.dataset.fitGroup; if (g && el.clientWidth) (groups[g] = groups[g] || []).push(el); });
  Object.values(groups).forEach(list => {
    const m = Math.min(...list.map(el => parseFloat(getComputedStyle(el).fontSize)));
    list.forEach(el => { el.style.fontSize = m + 'px'; });
  });
}
// true when the text needs more room than its box: wider than the box, or more lines than fit.
// (Lines are counted from the text itself, because Arabic fonts draw taller than their line box.)
function overflows(el) {
  if (el.scrollWidth > el.clientWidth + 1) return true;
  const cs = getComputedStyle(el);
  const fs = parseFloat(cs.fontSize); const lh = parseFloat(cs.lineHeight) || fs * 1.2;
  const avail = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const r = document.createRange(); r.selectNodeContents(el);
  const rects = [...r.getClientRects()].filter(q => q.width > .5 && q.height > .5);
  if (!rects.length) return false;
  const top = Math.min(...rects.map(q => q.top)), bottom = Math.max(...rects.map(q => q.bottom));
  const first = Math.max(...rects.map(q => q.height));
  const lines = Math.max(1, Math.round((bottom - top - first) / lh) + 1);
  return lines * lh > avail + Math.max(2, lh * .25);
}
// shrink an input's font so its whole value is visible
let measureCv;
export function fitInput(inp, max = 17, min = 10) {
  measureCv = measureCv || document.createElement('canvas'); const g = measureCv.getContext('2d');
  const cs = getComputedStyle(inp); const avail = inp.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 4;
  let fs = max;
  for (; fs > min; fs -= .5) { g.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`; if (g.measureText(inp.value || inp.placeholder || '').width <= avail) break; }
  inp.style.setProperty('font-size', fs + 'px', 'important');
}
let fitT; addEventListener('resize', () => { clearTimeout(fitT); fitT = setTimeout(() => { fitText(); document.querySelectorAll('[data-fitin]').forEach(i => fitInput(i)); }, 120); });
document.fonts?.ready?.then(() => fitText());
// re-fit whenever the page's boxes change size (images loading, rotation, new content)
if (typeof ResizeObserver !== 'undefined') {
  let raf = 0, t1, t2; const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); clearTimeout(t1); clearTimeout(t2); raf = requestAnimationFrame(() => fitText()); t1 = setTimeout(() => fitText(), 250); t2 = setTimeout(() => fitText(), 800); });
  const watch = () => { const v = document.getElementById('view'); if (v) { ro.observe(v); new MutationObserver(() => v.querySelectorAll('.game,.answers,.slots,.scoreboard,.dock,.home,.page,.results2').forEach(e => ro.observe(e))).observe(v, { childList: true, subtree: true }); } };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', watch); else watch();
}

// ---------- confetti ----------
let fxRun = 0;
export function stopConfetti() { fxRun++; const cv = document.getElementById('fx'); cv?.getContext('2d').clearRect(0, 0, cv.width, cv.height); }
export function confetti(ms = 4000) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.getElementById('fx'); const ctx = cv.getContext('2d');
  const W = cv.width = innerWidth, H = cv.height = innerHeight;
  const cols = ['#c8ff3c', '#ff8a1f', '#2f8cff', '#a45cff', '#ffffff', '#ffd23c'];
  const ps = Array.from({ length: 160 }, () => ({ x: Math.random() * W, y: -20 - Math.random() * H * .6, w: 6 + Math.random() * 6, h: 3 + Math.random() * 5,
    vy: 2 + Math.random() * 3.5, vx: -1.5 + Math.random() * 3, r: Math.random() * 6, vr: -.2 + Math.random() * .4, c: cols[Math.floor(Math.random() * cols.length)] }));
  const id = ++fxRun, end = performance.now() + ms;
  (function step(now) {
    if (id !== fxRun) return;
    ctx.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.x += p.vx; p.y += p.vy; p.r += p.vr;
      if (p.y > H + 20 && now < end) { p.y = -20; p.x = Math.random() * W; }
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
    }
    if (now < end + 2500) requestAnimationFrame(step); else ctx.clearRect(0, 0, W, H);
  })(performance.now());
}

export const ICON = {
  yes: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  no: '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>',
  crown: '<svg class="crown" viewBox="0 0 64 40"><path d="M4 34L8 8l14 14L32 2l10 20L56 8l4 26z" fill="#ffcc33" stroke="#a86b00" stroke-width="2"/><rect x="4" y="34" width="56" height="5" rx="2" fill="#e0a400"/></svg>',
  trophy: '<svg class="trophy" viewBox="0 0 120 130"><defs><linearGradient id="tg" x1="0" x2="1"><stop offset="0" stop-color="#b8860b"/><stop offset=".45" stop-color="#ffe27a"/><stop offset="1" stop-color="#a87400"/></linearGradient></defs><path d="M28 8h64v22c0 26-14 44-32 44S28 56 28 30z" fill="url(#tg)" stroke="#7a5200" stroke-width="2"/><path d="M28 16H10c0 22 10 30 22 32M92 16h18c0 22-10 30-22 32" fill="none" stroke="url(#tg)" stroke-width="7"/><rect x="52" y="72" width="16" height="22" fill="url(#tg)"/><rect x="34" y="94" width="52" height="12" rx="3" fill="url(#tg)" stroke="#7a5200"/><rect x="26" y="106" width="68" height="18" rx="4" fill="#3a2a10" stroke="#a87400" stroke-width="2"/><circle cx="60" cy="34" r="15" fill="#fff" stroke="#222" stroke-width="1.5"/><path d="M60 24l6 4.5-2.3 7h-7.4l-2.3-7z" fill="#222"/></svg>',
};

// iOS Safari (not added to home screen): the browser's floating bottom bar hides the
// bottom of full-screen pages, so keep the page inside the area that is really visible.
(function keepInsideVisibleArea() {
  const ios = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone;
  const set = () => {
    const vv = window.visualViewport;
    const h = Math.round(Math.min(innerHeight, vv ? vv.height : innerHeight));
    document.documentElement.style.setProperty('--app-h', h + 'px');
    // when the reported height still covers (almost) the whole screen, Safari's floating
    // bottom bar sits over the page (iOS 26+): keep the game above it
    const portrait = innerWidth < innerHeight;
    // iPhone Safari keeps the page a little taller than what really shows above its bar,
    // so always keep the bottom of the game (the buttons) clear of it
    const pad = !ios || standalone || !portrait || innerWidth >= 760 ? 0 : screen.height - h < 130 ? 104 : 70;
    document.documentElement.style.setProperty('--ios-bar', pad + 'px');
  };
  set();
  addEventListener('resize', set); window.visualViewport?.addEventListener('resize', set);
  addEventListener('orientationchange', () => setTimeout(set, 300));
})();

// ---------- background music while players think (made in the browser, no files) ----------
let musicTimer = null, musicGain = null, musicStep = 0, musicWanted = false;
export const musicOn = () => { try { return localStorage.getItem('trio_music') !== 'off'; } catch { return true; } };
export function setMusicOn(v) { try { localStorage.setItem('trio_music', v ? 'on' : 'off'); } catch {} if (!v) stopMusic(); else if (musicWanted) startMusic(); }
const BASS = [55, 55, 65.4, 55, 49, 49, 58.3, 61.7];        // tense minor riff (A1 …)
export function startMusic() {
  musicWanted = true;
  if (soundSink) return;
  if (!musicOn() || !soundOn || musicTimer) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    musicGain = actx.createGain(); musicGain.gain.value = 0; musicGain.connect(actx.destination);
    musicGain.gain.linearRampToValueAtTime(.55, actx.currentTime + 1.2);
    const beat = 60 / 118 / 2;                                    // eighth notes at 118 bpm
    let next = actx.currentTime + .05;
    const hit = (t, f0, f1, d, type, vol) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + d);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
      o.connect(g).connect(musicGain); o.start(t); o.stop(t + d + .02);
    };
    const noise = (t, d, vol) => {
      const b = actx.createBuffer(1, Math.floor(actx.sampleRate * d), actx.sampleRate), ch = b.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length);
      const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
      f.type = 'highpass'; f.frequency.value = 7000; g.gain.value = vol; s.buffer = b; s.connect(f).connect(g).connect(musicGain); s.start(t);
    };
    musicTimer = setInterval(() => {
      while (next < actx.currentTime + .25) {
        const k = musicStep % 16;
        if (k % 4 === 0) hit(next, 120, 45, .22, 'sine', .9);            // kick
        if (k % 8 === 4) noise(next, .12, .35);                            // snare-ish
        noise(next, .03, k % 2 ? .12 : .2);                                 // hi-hat
        if (k % 2 === 0) hit(next, BASS[(musicStep >> 1) % 8], 0, beat * 1.8, 'sawtooth', .16);
        if (k === 14 || k === 15) hit(next, 880, 0, .06, 'square', .05);    // tick-tock
        next += beat; musicStep++;
      }
    }, 80);
  } catch {}
}
export function stopMusic(keepWanted = false) {
  if (!keepWanted) musicWanted = false;
  if (!musicTimer) return;
  clearInterval(musicTimer); musicTimer = null;
  try { const g = musicGain; g.gain.cancelScheduledValues(actx.currentTime); g.gain.setValueAtTime(g.gain.value, actx.currentTime); g.gain.linearRampToValueAtTime(0, actx.currentTime + .4); setTimeout(() => g.disconnect(), 600); } catch {}
}

// quick points: + / − for any competitor or team (stays open; every press counts at once)
export function pointsPanel({ comps, onAdd }) {
  const row = (c, i) => `<div class="qp-row" style="--c:${c.color}"><b>${esc2(c.name)}</b><span class="qp-s" id="qp${i}">${c.score}</span>
    <div class="qp-b"><button class="btn danger" data-d="-1" data-i="${i}">−١</button><button class="btn primary" data-d="1" data-i="${i}">+١</button>
    <input type="number" inputmode="numeric" placeholder="عدد" id="qpn${i}"><button class="btn" data-n="${i}">+ / −</button></div></div>`;
  const m = modal({ title: '± النقاط', body: `<p class="muted small">صح = +١ للي جاوب، غلط = −١ (لو تبي خصم). أو اكتب أي عدد (بالسالب للخصم).</p>${comps.map(row).join('')}` });
  const add = (i, d) => { if (!d) return; onAdd(i, d); comps[i].score += d; const el = m.body.querySelector('#qp' + i); if (el) el.textContent = comps[i].score; };
  m.body.querySelectorAll('[data-d]').forEach(b => b.onclick = () => add(+b.dataset.i, +b.dataset.d));
  m.body.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { const inp = m.body.querySelector('#qpn' + b.dataset.n); add(+b.dataset.n, Math.trunc(+inp.value || 0)); inp.value = ''; });
  return m;
}
const esc2 = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
