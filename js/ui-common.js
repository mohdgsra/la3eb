// Shared screen pieces: modal, images with safe fallbacks, sounds, confetti.
import { esc, initials } from './util.js';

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

export function confirmBox(msg, { ok = 'تأكيد', danger = false } = {}) {
  return new Promise(res => {
    const m = modal({ title: 'تأكيد', body: `<p style="font-size:17px">${esc(msg)}</p>`,
      footer: `<button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(ok)}</button><button class="btn ghost" data-no>إلغاء</button>`, onClose: () => res(false) });
    m.footer.querySelector('[data-ok]').onclick = () => { res(true); m.el.remove(); };
    m.footer.querySelector('[data-no]').onclick = () => { res(false); m.el.remove(); };
  });
}

// ---------- sound ----------
let actx, soundOn = true;
try { soundOn = localStorage.getItem('trio_sound') !== '0'; } catch {}
export function setSound(v) { soundOn = v; try { localStorage.setItem('trio_sound', v ? '1' : '0'); } catch {} }
export function isSound() { return soundOn; }
export function sfx(kind) {
  if (!soundOn) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const seq = { yes: [[660, .08], [990, .14]], no: [[220, .18], [160, .2]], treble: [[523, .1], [659, .1], [784, .1], [1046, .3]], pick: [[880, .05]],
      win: [[523, .15], [659, .15], [784, .15], [1046, .2], [784, .1], [1046, .5]], reveal: [[440, .05], [550, .05]] }[kind] || [[600, .05]];
    let t = actx.currentTime;
    for (const [f, d] of seq) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = kind === 'no' ? 'sawtooth' : 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.18, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + d);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + d + .02); t += d * .9;
    }
  } catch {}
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
