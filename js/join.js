// The phone screen of a competitor who joined the game room.
import { esc, toast } from './util.js?v=202612190947';
import * as room from './room.js?v=202612190947';
import { pickPlayer, pickClub } from './ui-pickers.js?v=202612190947';
import { logoImg, fitText, sfx } from './ui-common.js?v=202612190947';

let me = null, prompt = null, state = 'idle', seats = null, view = null, sentKey = null, picking = false;

export function mountJoin(v, code) {
  view = v; me = null; prompt = null; seats = null; sentKey = null;
  document.body.classList.add('no-tabs', 'in-game');
  if (!code) return drawCode();
  connect(code);
}
export function unmountJoin() { room.phoneDisconnect(); document.body.classList.remove('no-tabs'); }

function connect(code) {
  state = 'connecting'; draw();
  room.phoneConnect(code, {
    onState: s => { state = s; if (s === 'closed' || s === 'noroom' || s === 'error') me = me; draw(); },
    onMsg: msg => {
      if (msg.t === 'seats') { seats = msg.seats; if (msg.err) toast(msg.err, 'bad'); state = 'seats'; return draw(); }
      if (msg.t === 'joined') { me = msg; state = 'joined'; sfx('pick'); return draw(); }
      if (msg.t === 'reject' && prompt?.k === msg.k) { sentKey = null; toast(msg.text, 'bad'); draw(); return openPicker(); }
      if (['wait', 'ask', 'bid'].includes(msg.t)) { prompt = msg; if (msg.t !== 'wait') sfx('round'); draw(); if (msg.t === 'ask' && sentKey !== msg.k) openPicker(); }
    },
  }).catch(() => { state = 'error'; draw(); });
}

function drawCode(err = '') {
  view.innerHTML = `<div class="join"><div class="jbox"><h2>ادخل اللعبة</h2><p class="muted">اكتب رمز الغرفة اللي على شاشة اللعبة</p>
    <input id="j-code" inputmode="numeric" maxlength="5" placeholder="٥ أرقام" dir="ltr">${err ? `<p class="bad">${esc(err)}</p>` : ''}
    <button class="btn primary big" id="j-go">دخول</button></div></div>`;
  const go = () => { const c = (view.querySelector('#j-code').value || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, ''); if (c.length !== 5) return toast('الرمز ٥ أرقام', 'bad'); location.hash = '#join/' + c; };
  view.querySelector('#j-go').onclick = go;
  view.querySelector('#j-code').onkeydown = e => { if (e.key === 'Enter') go(); };
}

function header() {
  return me ? `<div class="jhead" style="--c:${me.color}"><span class="dot"></span><b>${esc(me.name)}</b><small>غرفة ${esc(me.code)}</small></div>` : '';
}

function draw() {
  if (!view) return;
  let body = '';
  if (state === 'connecting' || state === 'open' && !seats && !me) body = `<div class="jmsg"><span class="spinner"></span><p>جاري الاتصال بشاشة اللعبة…</p></div>`;
  else if (state === 'noroom') body = `<div class="jmsg"><p>ما لقيت غرفة بهالرمز. تأكد من الرمز اللي على الشاشة.</p><a class="btn" href="#join">رمز ثاني</a></div>`;
  else if (state === 'closed' || state === 'error') body = `<div class="jmsg"><p>انقطع الاتصال بشاشة اللعبة.</p><button class="btn primary" id="j-re">إعادة الاتصال</button></div>`;
  else if (state === 'seats' && !me) body = `<div class="jmsg"><h2>أنت مين؟</h2><div class="jseats">${seats.map((s, i) => `<button class="btn big" style="--c:${s.color};border-color:${s.color}" data-seat="${i}" ${s.taken ? 'disabled' : ''}>${esc(s.name)}${s.taken ? ' (داخل)' : ''}</button>`).join('')}</div></div>`;
  else if (me) body = promptHTML();
  view.innerHTML = `<div class="join">${header()}${body}</div>`;
  view.querySelectorAll('[data-seat]').forEach(b => b.onclick = () => room.phoneSend({ t: 'seat', i: +b.dataset.seat }));
  view.querySelector('#j-re') && (view.querySelector('#j-re').onclick = () => connect(location.hash.split('/')[1]));
  view.querySelector('#j-pick') && (view.querySelector('#j-pick').onclick = openPicker);
  view.querySelectorAll('[data-bid]').forEach(b => b.onclick = () => { room.phoneSend({ t: 'bid', k: prompt.k, n: +b.dataset.bid }); sentKey = prompt.k; sfx('pick'); draw(); });
  view.querySelector('[data-pass]') && (view.querySelector('[data-pass]').onclick = () => { room.phoneSend({ t: 'pass', k: prompt.k }); sentKey = prompt.k; draw(); });
  fitText(view);
}

function clubsRow(p) {
  return p?.clubs?.length ? `<div class="jclubs">${p.clubs.map(c => `<span>${logoImg(c, 72)}<small>${esc(c.ar || c.en)}</small></span>`).join('')}</div>` : '';
}

function promptHTML() {
  const p = prompt;
  if (!p || p.t === 'wait') return `<div class="jmsg">${clubsRow(p)}<div class="jbig">${esc(p?.emoji || '⏳')}</div><p>${esc(p?.text || 'انتظر… المقدم يجهز الجولة')}</p>${p?.score != null ? `<div class="jscore">نقاطك: <b>${p.score}</b></div>` : ''}</div>`;
  if (sentKey === p.k) return `<div class="jmsg">${clubsRow(p)}<div class="jbig">✅</div><p>وصلت إجابتك — انتظر الكشف على الشاشة</p></div>`;
  if (p.t === 'ask') return `<div class="jmsg">${clubsRow(p)}<p class="jq">${esc(p.title)}</p><button class="btn primary big" id="j-pick">${p.kind === 'club' ? 'اختر النادي' : 'اكتب اسم اللاعب'}</button><p class="muted small">إجابتك سرّية، تطلع على الشاشة بس وقت الكشف</p></div>`;
  if (p.t === 'bid') return `<div class="jmsg">${clubsRow(p)}<p class="jq">دورك! المزايدة الحالية: <b>${p.bid || 0}</b></p><p class="muted">كم لاعب تقدر تذكر لعبوا للناديين؟</p>
    <div class="jbids">${[0, 1, 2, 3, 4].map(k => `<button class="btn ${k ? '' : 'primary'} big" data-bid="${p.bid + 1 + k}">أزايد ${p.bid + 1 + k}</button>`).join('')}</div>
    ${p.canPass ? '<button class="btn danger big" data-pass>🥊 انزل لي!</button>' : ''}</div>`;
  return '';
}

async function openPicker() {
  const p = prompt; if (!p || p.t !== 'ask' || picking || sentKey === p.k) return;
  picking = true;
  try {
    if (p.kind === 'club') {
      const c = await pickClub({ title: p.title });
      if (c && prompt === p) { room.phoneSend({ t: 'ans', k: p.k, c: { id: c.id, ar: c.ar, en: c.en, logo: c.customLogo || c.logo || '', country: c.country || '' } }); sentKey = p.k; }
    } else {
      const x = await pickPlayer({ title: p.title, hideClubs: true });
      if (x && prompt === p) { room.phoneSend({ t: 'ans', k: p.k, p: { id: x.id, nameAr: x.nameAr, nameEn: x.nameEn, image: x.image?.url || '' } }); sentKey = p.k; }
    }
  } finally { picking = false; draw(); }
}
