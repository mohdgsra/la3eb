// Phones join the game: the game screen opens a "room" (code + QR) and each competitor
// answers from his own phone. Direct phone↔screen connection (WebRTC via PeerJS, free public
// signalling server) — no accounts, no keys, nothing stored online.
import { esc, toast } from './util.js?v=202612190001';
import { modal } from './ui-common.js?v=202612190001';

// Messages go through a free public MQTT relay over secure websockets (works on any network,
// no accounts or keys). Only the room code, names and answers pass through it.
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081'];
const T = code => `la3eb/v1/r/${code}`;
let libs = null;
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); });
}
export async function loadLibs() {
  libs = libs || Promise.all([window.mqtt ? 0 : loadScript('vendor/mqtt.min.js'), window.qrcode ? 0 : loadScript('vendor/qrcode.js')]);
  await libs;
}
async function connectBroker(clientId) {
  for (const url of BROKERS) {
    const c = window.mqtt.connect(url, { clientId, clean: true, connectTimeout: 7000, reconnectPeriod: 2000, keepalive: 20 });
    const ok = await new Promise(res => { c.once('connect', () => res(true)); c.once('error', () => res(false)); setTimeout(() => res(false), 7500); });
    if (ok) return c;
    try { c.end(true); } catch {}
  }
  throw new Error('broker');
}
const cid = () => 'la3eb_' + Math.random().toString(36).slice(2, 12);
const enc = o => JSON.stringify(o);
const dec = b => { try { return JSON.parse(typeof b === 'string' ? b : new TextDecoder().decode(b)); } catch { return null; } };

export function joinUrl(code) { return location.href.split('#')[0].split('?')[0] + '#join/' + code; }
export function qrSVG(text, px = 220) {
  const q = window.qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), c = px / (n + 2);
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${((x + 1) * c).toFixed(2)},${((y + 1) * c).toFixed(2)}h${c.toFixed(2)}v${c.toFixed(2)}h-${c.toFixed(2)}z`;
  return `<svg viewBox="0 0 ${px} ${px}" width="${px}" height="${px}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

// ================= HOST (the game screen) =================
// seats[i] = { id: phone client id, token, seen: time } — a phone counts as connected while it pings
let host = null;
export const hostCode = () => host?.code || null;
const alive = s => !!s && Date.now() - s.seen < 25000;
export const seatConnected = i => alive(host?.seats[i]);
export const phoneStatus = () => (host?.seats || []).map(alive);

export async function openHost({ comps, onMsg, onChange }) {
  if (host?.client?.connected) { host.comps = comps; host.onMsg = onMsg; host.onChange = onChange; return host.code; }
  await loadLibs();
  const code = String(10000 + Math.floor(Math.random() * 90000));
  const client = await connectBroker(cid());
  host = { client, code, seats: [null, null, null], lastKey: [], onMsg, onChange, comps };
  client.subscribe(T(code) + '/up', { qos: 0 });
  client.on('message', (topic, buf) => { const m = dec(buf); if (m && m.from) hostMsg(m.from, m); });
  host.timer = setInterval(() => {   // drop phones that stopped pinging
    let changed = false;
    host.seats.forEach((s, i) => { if (s && !alive(s) && !s.gone) { s.gone = true; host.lastKey[i] = null; changed = true; } });
    if (changed) host.onChange?.();
  }, 5000);
  return code;
}
const toPhone = (id, msg) => host?.client?.publish(`${T(host.code)}/down/${id}`, enc(msg), { qos: 0 });
function seatsInfo() { return host.comps.map((c, i) => ({ name: c.name, color: c.color, taken: alive(host.seats[i]) })); }
function hostMsg(from, msg) {
  const i = host.seats.findIndex(s => s?.id === from);
  if (i >= 0) { const was = !alive(host.seats[i]) || host.seats[i].gone; host.seats[i].seen = Date.now(); host.seats[i].gone = false; if (was) { host.lastKey[i] = null; host.onChange?.(); } }
  if (msg.t === 'ping') { if (i < 0) toPhone(from, { t: 'seats', seats: seatsInfo() }); return; }
  if (msg.t === 'hello') {
    if (msg.seat != null && msg.token && host.seats[msg.seat]?.token === msg.token) return seat(from, msg.seat, msg.token);
    return toPhone(from, { t: 'seats', seats: seatsInfo() });
  }
  if (msg.t === 'seat') {
    const k = +msg.i;
    if (!(k >= 0 && k < host.comps.length) || (alive(host.seats[k]) && host.seats[k].id !== from)) return toPhone(from, { t: 'seats', seats: seatsInfo(), err: 'هذا المكان محجوز' });
    return seat(from, k, Math.random().toString(36).slice(2));
  }
  if (i >= 0) host.onMsg?.(i, msg);
}
function seat(id, i, token) {
  host.seats.forEach((s, k) => { if (s?.id === id && k !== i) host.seats[k] = null; });
  host.seats[i] = { id, token, seen: Date.now() }; host.lastKey[i] = null;
  toPhone(id, { t: 'joined', i, token, name: host.comps[i].name, color: host.comps[i].color, code: host.code });
  toast(`📱 ${host.comps[i].name} دخل من جواله`);
  host.onChange?.();
}
// send each phone what it should show now (only when it changed)
export function pushPrompts(prompts) {
  if (!host) return;
  prompts.forEach((p, i) => {
    const c = host.seats[i]; if (!alive(c) || !p) return;
    const key = JSON.stringify(p);
    if (host.lastKey[i] === key) return;
    host.lastKey[i] = key; toPhone(c.id, p);
  });
}
export function sendTo(i, msg) { const c = host?.seats[i]; if (c) toPhone(c.id, msg); }
export function closeHost() { try { clearInterval(host?.timer); host?.client?.end(true); } catch {} host = null; }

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
  let id; try { id = sessionStorage.getItem('la3eb_cid') || cid(); sessionStorage.setItem('la3eb_cid', id); } catch { id = cid(); }
  onState('connecting');
  const client = await connectBroker(id + '_' + Math.random().toString(36).slice(2, 6)).catch(() => null);
  if (!client) return onState('error');
  phone = { client, id, code, closed: false, heard: false };
  const up = msg => client.publish(T(code) + '/up', enc({ ...msg, from: id }), { qos: 0 });
  phone.up = up;
  client.subscribe(`${T(code)}/down/${id}`, { qos: 0 }, () => {
    up({ t: 'hello', ...(saved && saved.code === code ? { seat: saved.i, token: saved.token } : {}) });
    onState('open');
    setTimeout(() => { if (phone?.client === client && !phone.heard) onState('noroom'); }, 9000);
  });
  client.on('message', (topic, buf) => {
    const msg = dec(buf); if (!msg) return;
    phone.heard = true; phone.lastHeard = Date.now();
    if (msg.t === 'joined') { try { sessionStorage.setItem('la3eb_seat', JSON.stringify({ code, i: msg.i, token: msg.token })); } catch {} }
    onMsg(msg);
  });
  client.on('reconnect', () => onState('reconnecting'));
  client.on('connect', () => { if (phone?.heard) { onState('open'); up({ t: 'hello', ...(() => { try { const s2 = JSON.parse(sessionStorage.getItem('la3eb_seat') || 'null'); return s2 && s2.code === code ? { seat: s2.i, token: s2.token } : {}; } catch { return {}; } })() }); } });
  phone.ping = setInterval(() => up({ t: 'ping' }), 8000);
}
export function phoneSend(msg) { if (phone?.client?.connected) { phone.up(msg); return true; } return false; }
export function phoneDisconnect() { if (phone) { phone.closed = true; clearInterval(phone.ping); try { phone.client.end(true); } catch {} phone = null; } }
