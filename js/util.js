// Small shared helpers (no dependencies)

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Arabic + Latin normalisation so different spellings meet:
// أ/إ/آ→ا, ة→ه, ى→ي, ؤ→و, ئ→ي, remove tashkeel/tatweel, Latin accents, punctuation.
export function norm(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[گ]/g, 'ك').replace(/[ڤ]/g, 'ف')
    .toLowerCase()
    .replace(/[^a-z0-9\u0621-\u064A ]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

// Looser key: also drops Arabic "ال" and doubled letters, for fuzzy matching
export function loose(s) {
  return norm(s).split(' ').map(w => w.replace(/^ال/, '')).join(' ')
    .replace(/(.)\1+/g, '$1').replace(/[aeiouy]/g, m => m === 'y' ? 'i' : m);
}

export function hasArabic(s) { return /[\u0600-\u06FF]/.test(s); }

export function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

// Score how well query q matches any of the keys (0 = no match, higher = better)
export function matchScore(q, keys) {
  const nq = norm(q), lq = loose(q);
  if (!nq) return 0;
  let best = 0;
  for (const k of keys) {
    const nk = norm(k); if (!nk) continue;
    if (nk === nq) return 100;
    if (nk.startsWith(nq)) best = Math.max(best, 90);
    else if (nk.split(' ').some(w => w.startsWith(nq))) best = Math.max(best, 80);
    else if (nk.includes(nq)) best = Math.max(best, 70);
    const lk = loose(k);
    if (lk === lq) best = Math.max(best, 85);
    else if (lk.includes(lq) && lq.length > 2) best = Math.max(best, 65);
    if (nq.length >= 4) {
      const d = levenshtein(lq, lk.slice(0, lq.length + 1));
      if (d <= Math.max(1, Math.floor(lq.length / 5))) best = Math.max(best, 60 - d * 5);
    }
  }
  return best;
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export function debounce(fn, ms) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function uid(p = 'id') { return p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

export function year(d) { return d ? String(d).slice(0, 4) : ''; }

export function fmtDate(d) {
  if (!d) return '';
  try {
    const dt = new Date(d);
    if (isNaN(dt)) return String(d).slice(0, 10);
    return dt.toLocaleDateString('ar', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch { return String(d).slice(0, 10); }
}

export function ageFrom(dob, dod) {
  if (!dob) return null;
  const a = new Date(dob), b = dod ? new Date(dod) : new Date();
  let y = b.getFullYear() - a.getFullYear();
  if (b.getMonth() < a.getMonth() || (b.getMonth() === a.getMonth() && b.getDate() < a.getDate())) y--;
  return y;
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function initials(name) {
  const w = String(name || '').trim().split(/\s+/).filter(Boolean);
  return (w[0]?.[0] || '?') + (w[1]?.[0] || '');
}

let toastT;
export function toast(msg, kind = '') {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = msg; el.className = 'show ' + kind;
  clearTimeout(toastT); toastT = setTimeout(() => el.className = '', 3200);
}

// countdowns are off unless the host turns them on («⏱ الوقت» in the settings)
export function timed() { try { return localStorage.getItem('la3eb-timed') === '1'; } catch { return false; } }
export function setTimed(on) { try { localStorage.setItem('la3eb-timed', on ? '1' : '0'); } catch {} }
