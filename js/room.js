// Phones join the game: the game screen opens a "room" (code + QR) and each competitor
// answers from his own phone. Direct phone↔screen connection (WebRTC via PeerJS, free public
// signalling server) — no accounts, no keys, nothing stored online.
import { esc, toast } from './util.js?v=202612182355';
import { modal } from './ui-common.js?v=202612182355';

const PREFIX = 'la3eb-room-';
let libs = null;
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); });
}
export async function loadLibs() {
  libs = libs || Promise.all([window.Peer ? 0 : loadScript('vendor/peerjs.min.js'), window.qrcode ? 0 : loadScript('vendor/qrcode.js')]);
  await libs;
}
const PEER_OPTS = { debug: 0, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] } };

export function joinUrl(code) { return location.href.split('#')[0].split('?')[0] + '#join/' + code; }
export function qrSVG(text, px = 220) {
  const q = window.qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), c = px / (n + 2);
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${((x + 1) * c).toFixed(2)},${((y + 1) * c).toFixed(2)}h${c.toFixed(2)}v${c.toFixed(2)}h-${c.toFixed(2)}z`;
  return `<svg viewBox="0 0 ${px} ${px}" width="${px}" height="${px}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

// ================= HOST (the game screen) =================
let host = null;   // { peer, code, seats: [conn|null,...], lastKey: [], onMsg, onChange, comps }
export const hostCode = () => host?.code || null;
export const seatConnected = i => !!host?.seats[i]?.open;
export const phoneStatus = () => (host?.seats || []).map(c => !!c?.open);

export async function openHost({ comps, onMsg, onChange }) {
  if (host?.peer && !host.peer.destroyed) { host.comps = comps; host.onMsg = onMsg; host.onChange = onChange; return host.code; }
  await loadLibs();
  for (let tries = 0; tries < 4; tries++) {
    const code = String(10000 + Math.floor(Math.random() * 90000));
    const peer = new window.Peer(PREFIX + code, PEER_OPTS);
    const ok = await new Promise(res => { peer.on('open', () => res(true)); peer.on('error', e => { if (e.type === 'unavailable-id') res(false); else res(false); }); setTimeout(() => res(false), 12000); });
    if (!ok) { try { peer.destroy(); } catch {} continue; }
    host = { peer, code, seats: [null, null, null], lastKey: [], onMsg, onChange, comps };
    peer.on('connection', conn => wireHostConn(conn));
    peer.on('disconnected', () => { try { peer.reconnect(); } catch {} });
    return code;
  }
  throw new Error('room');
}
function seatsInfo() { return host.comps.map((c, i) => ({ name: c.name, color: c.color, taken: !!host.seats[i]?.open })); }
function wireHostConn(conn) {
  conn.on('data', msg => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'hello') {
      // a phone that was already seated comes back
      if (msg.seat != null && msg.token && host.seats[msg.seat]?.token === msg.token) return seat(conn, msg.seat, msg.token);
      return conn.send({ t: 'seats', seats: seatsInfo() });
    }
    if (msg.t === 'seat') {
      const i = +msg.i;
      if (!(i >= 0 && i < host.comps.length) || (host.seats[i]?.open && host.seats[i] !== conn)) return conn.send({ t: 'seats', seats: seatsInfo(), err: 'هذا المكان محجوز' });
      return seat(conn, i, Math.random().toString(36).slice(2));
    }
    const i = host.seats.indexOf(conn);
    if (i >= 0) host.onMsg?.(i, msg);
  });
  conn.on('close', () => { const i = host.seats.indexOf(conn); if (i >= 0) { host.lastKey[i] = null; host.onChange?.(); } });
}
function seat(conn, i, token) {
  host.seats.forEach((c, k) => { if (c === conn && k !== i) host.seats[k] = null; });
  conn.token = token; host.seats[i] = conn; host.lastKey[i] = null;
  conn.send({ t: 'joined', i, token, name: host.comps[i].name, color: host.comps[i].color, code: host.code });
  toast(`📱 ${host.comps[i].name} دخل من جواله`);
  host.onChange?.();
}
// send each phone what it should show now (only when it changed)
export function pushPrompts(prompts) {
  if (!host) return;
  prompts.forEach((p, i) => {
    const c = host.seats[i]; if (!c?.open || !p) return;
    const key = JSON.stringify(p);
    if (host.lastKey[i] === key) return;
    host.lastKey[i] = key; c.send(p);
  });
}
export function sendTo(i, msg) { const c = host?.seats[i]; if (c?.open) c.send(msg); }
export function closeHost() { try { host?.peer?.destroy(); } catch {} host = null; }

export function inviteModal(onChange) {
  if (!host) return;
  const draw = body => {
    const url = joinUrl(host.code);
    body.innerHTML = `<div class="invite"><div class="qr">${qrSVG(url, 230)}</div><div class="code">${host.code}</div>
      <p class="muted small">صوّروا الباركود بكاميرا الجوال، أو افتحوا <b dir="ltr">mohdgsra.github.io/la3eb</b> واكتبوا الرمز. كل واحد يختار اسمه.</p>
      <div class="inv-seats">${seatsInfo().map(s => `<span class="is ${s.taken ? 'on' : ''}" style="--c:${s.color}">${s.taken ? '📱' : '⏳'} ${esc(s.name)}</span>`).join('')}</div>
      <div class="row" style="justify-content:center"><button class="btn" data-share>مشاركة الرابط</button></div></div>`;
    body.querySelector('[data-share]').onclick = async () => {
      try { if (navigator.share) await navigator.share({ title: 'لاعِب في الثلاثة', text: `ادخل اللعبة برمز ${host.code}`, url }); else { await navigator.clipboard.writeText(url); toast('تم نسخ الرابط'); } } catch {}
    };
  };
  const m = modal({ title: '📲 ادعُ المتسابقين', body: '' });
  draw(m.body);
  const prev = host.onChange;
  host.onChange = () => { prev?.(); if (document.body.contains(m.body)) draw(m.body); };
  return m;
}

// ================= PHONE (a competitor) =================
let phone = null;
export async function phoneConnect(code, { onMsg, onState }) {
  await loadLibs();
  phoneDisconnect();
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem('la3eb_seat') || 'null'); } catch { return null; } })();
  const peer = new window.Peer(PEER_OPTS);
  phone = { peer, conn: null, code, onMsg, onState, closed: false };
  onState('connecting');
  peer.on('open', () => {
    const conn = peer.connect(PREFIX + code, { reliable: true });
    phone.conn = conn;
    conn.on('open', () => { onState('open'); conn.send({ t: 'hello', ...(saved && saved.code === code ? { seat: saved.i, token: saved.token } : {}) }); });
    conn.on('data', msg => {
      if (msg?.t === 'joined') { try { sessionStorage.setItem('la3eb_seat', JSON.stringify({ code, i: msg.i, token: msg.token })); } catch {} }
      onMsg(msg);
    });
    conn.on('close', () => { if (!phone?.closed) onState('closed'); });
    conn.on('error', () => onState('error'));
  });
  peer.on('error', e => onState(e.type === 'peer-unavailable' ? 'noroom' : 'error'));
}
export function phoneSend(msg) { if (phone?.conn?.open) { phone.conn.send(msg); return true; } return false; }
export function phoneDisconnect() { if (phone) { phone.closed = true; try { phone.peer.destroy(); } catch {} phone = null; } }
