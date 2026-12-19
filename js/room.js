// Phones join the game: the game screen opens a "room" (code + QR) and each competitor
// answers from his own phone. Direct phone↔screen connection (WebRTC via PeerJS, free public
// signalling server) — no accounts, no keys, nothing stored online.
import { esc, toast } from './util.js?v=202612191015';
import { modal } from './ui-common.js?v=202612191015';

// Messages go through a free public relay — no accounts or keys. First choice: an MQTT broker over
// secure websockets; if none answers (some networks block their ports) the ntfy.sh relay on the
// normal HTTPS port. Host and phones use the same one (it is written in the join link).
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081'];
export const T = code => `la3eb-v1-${code}`;
let libs = null;
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); });
}
export async function loadLibs() {
  libs = libs || Promise.all([window.mqtt ? 0 : loadScript('vendor/mqtt.min.js').catch(() => 0), window.qrcode ? 0 : loadScript('vendor/qrcode.js')]);
  await libs;
}
const cid = () => 'p' + Math.random().toString(36).slice(2, 12);
const dec = b => { try { return JSON.parse(typeof b === 'string' ? b : new TextDecoder().decode(b)); } catch { return null; } };

// a relay connection with sub(topic, fn) / pub(topic, obj) / end()
async function mqttRelay() {
  if (!window.mqtt) throw new Error('no mqtt');
  const id = 'la3eb_' + Math.random().toString(36).slice(2, 12);
  const clients = BROKERS.map(url => window.mqtt.connect(url, { clientId: id, clean: true, connectTimeout: 6000, reconnectPeriod: 2000, keepalive: 20 }));
  const c = await new Promise((res, rej) => {
    let left = clients.length;
    clients.forEach(x => { x.once('connect', () => res(x)); x.once('error', () => { if (--left <= 0) rej(new Error('mqtt')); }); });
    setTimeout(() => rej(new Error('mqtt timeout')), 6500);
  }).catch(e => { clients.forEach(x => { try { x.end(true); } catch {} }); throw e; });
  clients.forEach(x => { if (x !== c) try { x.end(true); } catch {} });
  const subs = new Map();
  c.on('message', (topic, buf) => { const m = dec(buf); if (m) subs.get(topic)?.(m); });
  return { kind: 'm', pingEvery: 8000, aliveFor: 25000,
    sub: (topic, fn) => new Promise(r => { subs.set(topic, fn); c.subscribe(topic, { qos: 0 }, () => r()); }),
    pub: (topic, obj) => c.publish(topic, JSON.stringify(obj), { qos: 0 }),
    onReconnect: fn => c.on('connect', fn),
    end: () => { try { c.end(true); } catch {} } };
}
function ntfyRelay() {
  const streams = [];
  return { kind: 'n', pingEvery: 60000, aliveFor: 150000,
    sub: (topic, fn) => new Promise(r => {
      const es = new EventSource(`https://ntfy.sh/${topic}/sse`);
      es.onopen = () => r();
      es.onmessage = e => { const outer = dec(e.data); const m = outer && outer.message ? dec(outer.message) : null; if (m) fn(m); };
      setTimeout(r, 5000); streams.push(es);
    }),
    pub: (topic, obj) => { const body = JSON.stringify(obj); return fetch(`https://ntfy.sh/${topic}`, { method: 'POST', body }).catch(() => fetch(`https://ntfy.sh/${topic}`, { method: 'POST', body, mode: 'no-cors' }).catch(() => {})); },
    onReconnect: () => {},
    end: () => streams.forEach(es => { try { es.close(); } catch {} }) };
}
export async function relay(kind) {
  if (window.__la3ebRelay) return window.__la3ebRelay();   // test hook (local tests only)
  if (kind === 'n') return ntfyRelay();
  if (kind === 'm') return mqttRelay();
  try { return await mqttRelay(); } catch { return ntfyRelay(); }
}

export function joinUrl(code) { return location.href.split('#')[0].split('?')[0] + '#join/' + code + (host?.relay?.kind === 'n' ? '-n' : ''); }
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
const alive = s => !!s && Date.now() - s.seen < (host?.relay?.aliveFor || 25000);
export const seatConnected = i => alive(host?.seats[i]);
export const phoneStatus = () => (host?.seats || []).map(alive);

export async function openHost({ comps, onMsg, onChange }) {
  if (host?.relay) { host.comps = comps; host.onMsg = onMsg; host.onChange = onChange; return host.code; }
  await loadLibs();
  const code = String(10000 + Math.floor(Math.random() * 90000));
  const r = await relay();
  host = { relay: r, code, seats: [null, null, null], lastKey: [], onMsg, onChange, comps };
  await r.sub(T(code) + '-up', m => { if (m && m.from) hostMsg(m.from, m); });
  host.timer = setInterval(() => {   // drop phones that stopped pinging
    let changed = false;
    host.seats.forEach((s, i) => { if (s && !alive(s) && !s.gone) { s.gone = true; host.lastKey[i] = null; changed = true; } });
    if (changed) host.onChange?.();
  }, 5000);
  return code;
}
const toPhone = (id, msg) => host?.relay?.pub(`${T(host.code)}-d-${id}`, msg);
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
export function closeHost() { try { clearInterval(host?.timer); host?.relay?.end(); } catch {} host = null; }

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
export async function phoneConnect(codeArg, { onMsg, onState }) {
  await loadLibs();
  phoneDisconnect();
  const [code, kind] = String(codeArg).split('-');
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem('la3eb_seat') || 'null'); } catch { return null; } })();
  let id; try { id = sessionStorage.getItem('la3eb_cid') || cid(); sessionStorage.setItem('la3eb_cid', id); } catch { id = cid(); }
  onState('connecting');
  // no relay written in the link (code typed by hand): try MQTT first, then ntfy
  const r = await relay(kind || 'm').catch(() => (kind ? null : ntfyRelay()));
  if (!r) return onState('error');
  phone = { relay: r, id, code, closed: false, heard: false };
  const up = msg => r.pub(T(code) + '-up', { ...msg, from: id });
  phone.up = up;
  const hello = () => { let s2 = null; try { s2 = JSON.parse(sessionStorage.getItem('la3eb_seat') || 'null'); } catch {} up({ t: 'hello', ...(s2 && s2.code === code ? { seat: s2.i, token: s2.token } : {}) }); };
  await r.sub(`${T(code)}-d-${id}`, msg => {
    if (!phone || phone.relay !== r) return;
    phone.heard = true;
    if (msg.t === 'joined') { try { sessionStorage.setItem('la3eb_seat', JSON.stringify({ code, i: msg.i, token: msg.token })); } catch {} }
    onMsg(msg);
  });
  hello(); onState('open');
  setTimeout(() => { if (phone?.relay === r && !phone.heard) hello(); }, 4000);
  if (!kind && r.kind === 'm') setTimeout(() => { if (phone?.relay === r && !phone.heard) phoneConnect(code + '-n', { onMsg, onState }); }, 6000);
  else setTimeout(() => { if (phone?.relay === r && !phone.heard) onState('noroom'); }, 12000);
  r.onReconnect(() => { if (phone?.heard) hello(); });
  phone.ping = setInterval(() => up({ t: 'ping' }), r.pingEvery);
  void saved;
}
export function phoneSend(msg) { if (phone?.relay) { phone.up(msg); return true; } return false; }
export function phoneDisconnect() { if (phone) { phone.closed = true; clearInterval(phone.ping); try { phone.relay.end(); } catch {} phone = null; } }
