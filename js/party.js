// «ألعاب أكثر» — quick party games for the same three competitors:
// بنك · ريسك · من اللاعب؟ · التشكيلة · مين في التشكيلة · اهبد صح
// Questions live in data/q/*.json. Every question has a «⚠️ بلّغ عن خطأ» button.
import { esc, toast, shuffle, timed, setTimed } from './util.js?v=202612251821';
import * as db from './db.js?v=202612251821';
import * as G from './game.js?v=202612251821';
import * as repo from './repo.js?v=202612251821';
import * as wd from './wikidata.js?v=202612251821';
import { avatarSrc as avSrc } from './avatar.js?v=202612251821';
import { pointsPanel, setSoundSink, logoImg, modal, confirmBox, sfx, confetti, fitText, startMusic, stopMusic, musicOn, setMusicOn, SIL, playerImg } from './ui-common.js?v=202612251821';
import { toggleFull, isStandalone } from './ui-game.js?v=202612251821';
import * as room from './room.js?v=202612251821';

export const GAMES = {
  bank: { name: 'بنك', icon: '🏦', desc: 'أسئلة سريعة بالدور. كل إجابة صحيحة ترفع السلسلة ١-٢-٤-٦-٨-١٠، وقل «بنك» قبل ما تغلط عشان تحفظ نقاطك.', file: 'bank' },
  risk: { name: 'ريسك', icon: '⚠️', desc: 'لوحة ٤ فئات × ٤ أسئلة (٥ / ١٠ / ٢٠ / ٤٠). كل متسابق يختار سؤاله.', file: 'risk' },
  kaweer: { name: 'من اللاعب؟', icon: '🕵️', desc: '٥ أدلة تنكشف واحد واحد (ولو شغّلت الوقت: ٣٠ ثانية لكل دليل). اللي يغلط يسكت لين الدليل الجاي، واللي يعرف بدري ياخذ نقاط أكثر.', file: 'kaweer' },
  tashkela: { name: 'التشكيلة', icon: '📋', desc: 'تشكيلة مباراة مشهورة ناقص منها لاعبين. صح +١ وخطأ −١.', file: 'lineups' },
  ehbed: { name: 'اهبد صح', icon: '🎭', desc: 'سؤال رقمي. الباقين يكتبون إجابتين خطأ للتمويه، وصاحب الدور يختار من الثلاث.', file: 'ehbed' },
};
const BANK_CHAIN = [1, 2, 4, 6, 8, 10];
const BANK_SECONDS = 120;
const LENGTHS = { short: 1, normal: 2, long: 3 };

let view, st, timer = null, qcache = {};
// mode: 'local' (one device) · 'display' (TV/laptop shows the game, host controls from his phone)
//       · 'remote' (the host's phone: sees answers, sends every action to the display)
let mode = 'local', link = null;
const hostView = () => mode === 'remote';
const save = () => { bcast(); return mode === 'remote' ? null : db.setMeta('partyGame', st); };
const comp = i => st.comps[i];
const cur = () => st.turn % st.comps.length;

// «مين في الصورة» team photos from the host's own Remontada files: the card list is kept encrypted
// in the site and opens only with the host's passcode (saved on this device). Images load from his Drive.
let privCards = null;
async function decryptCards(pass) {
  const r = await fetch('data/q/meen-r.json', { cache: 'no-cache' }); if (!r.ok) return null;
  const e = await r.json(), u = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: u(e.salt), iterations: 150000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u(e.iv) }, key, u(e.ct))));
}
async function privateCards() {
  if (privCards) return privCards;
  const pass = await db.getMeta('meenKey'); if (!pass) return null;
  try { privCards = await decryptCards(pass); } catch { privCards = null; }
  return privCards;
}
const driveImg = (id, w = 1600) => `https://lh3.googleusercontent.com/d/${id}=w${w}`;
// all «مين في الصورة» cards: the host's Remontada cards (with his edits) + cards he added himself
// card: { id, title, xi:[11 names], img }  img = Drive id (Remontada) | https link | 'local:<id>' (picture kept on this device)
const localImgs = {};
async function allCards() {
  const edits = (await db.getMeta('meenEdits')) || {}, custom = (await db.getMeta('meenCustom')) || [];
  const priv = ((await privateCards()) || []).map(c => ({ ...c, src: 'r', imgUrl: driveImg(c.img), ...(edits[c.id] || {}) }));
  return [...priv, ...custom.map(c => ({ ...c, src: 'c', imgUrl: c.img }))];
}
async function resolveImg(u) {
  if (!u?.startsWith('local:')) return u;
  if (!(u in localImgs)) localImgs[u] = (await db.getMeta('meenImg:' + u.slice(6))) || '';
  return localImgs[u];
}
let tpCache = null;
async function teamPhotos() {
  if (tpCache) return tpCache;
  try { const r = await fetch('data/q/teamphotos.json', { cache: 'no-cache' }); tpCache = r.ok ? await r.json() : {}; } catch { tpCache = {}; }
  return tpCache;
}
async function loadQ(file) {
  if (qcache[file]) return qcache[file];
  const r = await fetch(`data/q/${file}.json`, { cache: 'no-cache' });
  if (!r.ok) throw new Error('no data');
  const flags = new Set(((await db.getMeta('qflags')) || []).filter(f => f.hide).map(f => f.id));
  const list = (await r.json()).filter(x => !flags.has(x.id));
  return (qcache[file] = list);
}

// ---------- display screen + host phone ----------
function bcast() {
  if (mode !== 'display' || !link || !st) return;
  const { used, ...rest } = st;
  if (rest.q?.img?.startsWith?.('data:')) rest.q = { ...rest.q, img: '' };
  const ph = {}; (st.q?.xi || []).forEach(p => { const u = photoOf(p); if (u) ph[p.qid || p.en] = u; });
  const tl = {}; (st.q?.teams || []).forEach(t => { const u = teamLogo(t); if (u) tl[teamKey(t)] = u; });
  link.pub(link.down, { t: 'st', st: rest, ph, tl });
}
function tick(left) { if (mode === 'display' && link) link.pub(link.down, { t: 'tick', left }); }
async function openDisplay() {
  try {
    if (!link) {
      toast('جاري تجهيز شاشة العرض…');
      await room.loadLibs();
      const code = String(10000 + Math.floor(Math.random() * 90000));
      const r = await room.relay();
      link = { r, code, kind: r.kind, down: room.T(code) + '-rd', up: room.T(code) + '-ru', pub: (t, m) => r.pub(t, m), seen: 0 };
      await r.sub(link.up, m => {
        if (!m) return;
        link.seen = Date.now();
        if (m.t === 'hello') { if (!link.joined) { link.joined = true; toast('📱 جوال المقدم متصل'); document.querySelector('.modal .x')?.click(); drawDock(); } bcast(); return; }
        if (m.t === 'run' && H[m.name]) H[m.name](...(m.args || []));
      });
    }
    mode = 'display'; document.body.classList.add('pt-display');
    const url = location.href.split('#')[0].split('?')[0] + `#party/r-${link.code}${link.kind === 'n' ? '-n' : ''}`;
    modal({ title: '📺 شاشة عرض', body: `<div class="invite"><div class="qr">${room.qrSVG(url, 230)}</div><div class="code">${link.code}</div>
      <p class="muted small">المقدم يصوّر الباركود بجواله: يشوف الأجوبة عنده ويتحكم باللعبة، والشاشة هذي تعرض الأسئلة بس. الجواب ما يطلع على الشاشة إلا لما المقدم يضغط «📺 اعرض الجواب».</p></div>` });
    draw();
  } catch { toast('تعذّر فتح شاشة العرض — تأكد من الإنترنت', 'bad'); }
}
function closeDisplay() { mode = 'local'; document.body.classList.remove('pt-display'); try { link?.r.end(); } catch {} link = null; draw(); }
async function mountRemote(code) {
  mode = 'remote'; st = null; document.body.classList.add('pt-remote'); setSoundSink(() => {});
  view.innerHTML = `<div class="party-loading"><span class="spinner"></span> جاري الاتصال بشاشة العرض ${esc(code.split('-')[0])}…</div>`;
  try {
    await room.loadLibs();
    const [c, kind] = code.split('-');
    const r = await room.relay(kind || 'm');
    link = { r, code: c, down: room.T(c) + '-rd', up: room.T(c) + '-ru', pub: (t, m) => r.pub(t, m) };
    await r.sub(link.down, m => {
      if (!m || mode !== 'remote') return;
      if (m.t === 'st') { st = m.st; st.used = []; pics = pics || { p: {}, t: {} }; Object.assign(pics.p, m.ph || {}); Object.assign(pics.t, m.tl || {}); draw(); }
      if (m.t === 'tick' && st?.q) { st.q.left = m.left; view.querySelectorAll('.bk-time').forEach(t => { if (t.classList.contains('rk-time') || t.classList.contains('tt')) t.textContent = `⏱ ${m.left}`; else t.textContent = `⏱ ${Math.floor(m.left / 60)}:${String(m.left % 60).padStart(2, '0')}`; }); }
    });
    const hello = () => link?.pub(link.up, { t: 'hello' });
    hello(); link.ping = setInterval(() => { if (!st) hello(); }, 3000);
    setTimeout(() => { if (mode === 'remote' && !st) view.innerHTML = `<div class="party-loading">ما قدرت أوصل لشاشة العرض. تأكد إن الشاشة مفتوحة على «📺 شاشة عرض» وإن الجوال متصل بالإنترنت، وصوّر الباركود مرة ثانية.</div>`; }, 15000);
  } catch { view.innerHTML = `<div class="party-loading">تعذّر الاتصال — تأكد من الإنترنت.</div>`; }
}
// every action goes through run(): on the host phone it is sent to the display, elsewhere it runs here
function run(name, ...args) {
  if (mode === 'remote') { link?.pub(link.up, { t: 'run', name, args }); return; }
  H[name](...args);
}

// ---------- photos & crests (bundled database first; the host can ask for a missing one) ----------
let pics = null;   // { p:{qid:url|''}, t:{key:url|''} }  '' = looked up, none found
async function loadPics() { if (!pics) pics = (await db.getMeta('partyPics')) || { p: {}, t: {} }; return pics; }
const savePics = () => db.setMeta('partyPics', pics);
async function preparePics(q) {
  await loadPics();
  if (!(await repo.bundleInfo())) { repo.loadBundledDB().then(async () => { if (st?.q === q) { await preparePics(q); draw(); } }); return; }
  for (const p of q.xi || []) if (p.qid && !(p.qid in pics.p)) { const u = await repo.bundledPhoto(p.qid).catch(() => null); if (u) pics.p[p.qid] = u; }
}
const teamKey = t => t?.qid || t?.en || t?.name || '';
const teamLogo = t => t?.logo || (pics?.t[teamKey(t)] || null);
async function fetchPhoto(k) {
  const p = st.q.xi[k]; if (!p) return;
  toast('جاري جلب الصورة…');
  try {
    const r = await wd.playerPhoto(p.qid, p.en);
    if (r) { pics.p[p.qid || p.en] = r.url; toast('تمت إضافة الصورة ✓'); } else { pics.p[p.qid || p.en] = ''; toast('ما لقيت صورة موثوقة لهذا اللاعب', 'bad'); }
    await savePics(); draw();
  } catch { toast('تعذّر الاتصال — تأكد من الإنترنت', 'bad'); }
}
async function fetchAllPhotos() {
  const miss = st.q.xi.map((p, k) => k).filter(k => !photoOf(st.q.xi[k]));
  if (!miss.length) return toast('كل الصور موجودة');
  toast(`جاري جلب ${miss.length} صورة…`);
  let got = 0;
  for (const k of miss) { const p = st.q.xi[k]; try { const r = await wd.playerPhoto(p.qid, p.en); pics.p[p.qid || p.en] = r ? r.url : ''; if (r) got++; } catch {} }
  await savePics(); draw(); toast(got ? `تمت إضافة ${got} صورة ✓` : 'ما لقيت صور جديدة', got ? '' : 'bad');
}
async function fetchCrest(i) {
  const t = st.q.teams?.[i]; if (!t) return;
  toast('جاري جلب الشعار…');
  try { const u = await wd.teamCrest(t.en, t.qid); pics.t[teamKey(t)] = u || ''; await savePics(); draw(); toast(u ? 'تمت إضافة الشعار ✓' : 'ما لقيت شعار موثوق', u ? '' : 'bad'); }
  catch { toast('تعذّر الاتصال — تأكد من الإنترنت', 'bad'); }
}
const photoOf = p => pics?.p[p.qid || p.en] || null;

// ---------- mount ----------
export async function mountParty(v, arg) {
  view = v; stopTimer();
  document.body.classList.add('in-game');
  if (arg && /^r-\d{5}/.test(arg)) return mountRemote(arg.slice(2));
  if (mode === 'remote') { mode = 'local'; document.body.classList.remove('pt-remote'); setSoundSink(null); }
  if (!arg) return drawHub();
  const saved = await db.getMeta('partyGame');
  if (arg === 'resume' && saved && !saved.over && GAMES[saved.game]) { st = saved; if (st.q?.xi) await preparePics(st.q); else await loadPics(); return draw(); }
  if (!GAMES[arg]) return drawHub();
  await startGame(arg);
}
export function unmountParty() { stopTimer(); stopMusic(); if (turnTimer) { clearInterval(turnTimer); turnTimer = null; } if (mode === 'remote') { clearInterval(link?.ping); try { link?.r.end(); } catch {} link = null; mode = 'local'; document.body.classList.remove('pt-remote'); setSoundSink(null); } }

async function drawHub() {
  const saved = await db.getMeta('partyGame');
  view.innerHTML = `<div class="party-hub">
    <h2>🎮 ألعاب أكثر</h2>
    ${saved && !saved.over && GAMES[saved.game] ? `<a class="panel resume" href="#party/resume"><div><b>لعبة جارية: ${esc(GAMES[saved.game].name)}</b><div class="muted small">${esc(saved.comps.map(c => `${c.name} ${c.score}`).join(' · '))}</div></div><span class="btn primary sm">استئناف</span></a>` : ''}
    <div class="ph-grid">${Object.entries(GAMES).map(([k, g]) => `<a class="ph-card" href="#party/${k}"><span class="ic">${g.icon}</span><b>${g.name}</b><small>${g.desc}</small></a>`).join('')}</div>
    <div class="ph-len"><span>طول الجمعة:</span>${Object.entries({ short: 'قصيرة', normal: 'الأنسب', long: 'طويلة' }).map(([k, n]) => `<button class="chip ${((saved?.len) || 'normal') === k ? 'on' : ''}" data-len="${k}">${n}</button>`).join('')}</div>
    <div class="ph-len"><span>⏱ الوقت:</span><button class="chip" data-tm="0">بدون وقت</button><button class="chip" data-tm="1">بوقت</button></div>
    <div class="ph-len"><span>عدد المتسابقين أو الفرق:</span>${Array.from({ length: G.MAX_COMPS - G.MIN_COMPS + 1 }, (_, k) => k + G.MIN_COMPS).map(n => `<button class="chip" data-cnt="${n}">${n}</button>`).join('')}</div>
    <p class="muted small">📺 <b>شاشة عرض:</b> داخل أي لعبة اضغط ☰ ← «شاشة عرض»، وصوّر الباركود بجوال المقدم: الأسئلة تطلع على الشاشة والأجوبة عندك بالجوال، وما يطلع الجواب على الشاشة إلا لما تضغط «📺 اعرض الجواب».</p>
    <p class="muted small">الأسماء والصور نفسها اللي في الصفحة الرئيسية. أي معلومة تشوفها غلط، اضغط «⚠️ بلّغ عن خطأ» وتنحفظ في الإعدادات ← قاعدة البيانات.</p></div>`;
  view.querySelectorAll('[data-len]').forEach(b => b.onclick = async () => { await db.setMeta('partyLen', b.dataset.len); view.querySelectorAll('[data-len]').forEach(x => x.classList.toggle('on', x === b)); });
  const len = await db.getMeta('partyLen'); if (len) view.querySelectorAll('[data-len]').forEach(x => x.classList.toggle('on', x.dataset.len === len));
  const setup = (await db.getMeta('setup')) || { names: [], avatars: [] };
  const markCnt = () => view.querySelectorAll('[data-cnt]').forEach(x => x.classList.toggle('on', +x.dataset.cnt === (setup.count || 3)));
  markCnt();
  const markTm = () => view.querySelectorAll('[data-tm]').forEach(x => x.classList.toggle('on', (x.dataset.tm === '1') === timed()));
  markTm(); view.querySelectorAll('[data-tm]').forEach(b => b.onclick = () => { setTimed(b.dataset.tm === '1'); markTm(); });
  view.querySelectorAll('[data-cnt]').forEach(b => b.onclick = async () => { setup.count = +b.dataset.cnt; await db.setMeta('setup', setup); markCnt(); });
}
// ---------- manage «مين في الصورة» cards: edit names/titles, add a team photo with its XI ----------
let luCache = null;
async function manageCards() {
  const cards = await allCards();
  const m = modal({ title: '✏️ صور «مين في الصورة»', body: `<div class="mc-head"><button class="btn primary sm" id="mc-slots">📋 بطاقات جاهزة تنتظر صورة</button><button class="btn sm" id="mc-new">➕ صورة فريق جديدة</button><input id="mc-q" placeholder="بحث…"></div>
    <div class="mc-list">${cards.map(c => `<div class="mc-row" data-t="${esc(c.title)}"><img src="${esc(c.imgUrl?.startsWith('local:') ? '' : (c.imgUrl || '').replace(/=w\d+$/, '=w240'))}" data-local="${esc(c.imgUrl?.startsWith('local:') ? c.imgUrl : '')}" alt="" referrerpolicy="no-referrer"><div><b>${esc(c.title)}</b><small>${esc(c.xi.filter(Boolean).join('، '))}</small></div><button class="btn sm" data-ed="${esc(c.id)}">تعديل</button></div>`).join('') || '<p class="muted">ما فيه صور. افتح صور ريمونتادا بكلمة السر أو أضف صورة.</p>'}</div>` });
  m.body.querySelectorAll('img[data-local]').forEach(async im => { if (im.dataset.local) im.src = await resolveImg(im.dataset.local); });
  m.body.querySelector('#mc-q').oninput = e => { const q = e.target.value.trim(); m.body.querySelectorAll('.mc-row').forEach(r => r.style.display = !q || r.dataset.t.includes(q) || r.textContent.includes(q) ? '' : 'none'); };
  m.body.querySelector('#mc-new').onclick = () => { m.close(); editCard(null); };
  m.body.querySelector('#mc-slots').onclick = () => { m.close(); readySlots(); };
  m.body.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => { m.close(); editCard(cards.find(c => c.id === b.dataset.ed)); });
}
async function editCard(card) {
  const isNew = !card, xi = [...(card?.xi || []), ...Array(11).fill('')].slice(0, 11);
  const m = modal({ title: isNew ? '➕ صورة فريق جديدة' : '✏️ تعديل', body: `<div class="mc-edit">
    ${card?.src === 'r' ? '' : `<label>الصورة: رابط صورة أو ملف من جهازك</label><div class="row"><input id="ce-url" placeholder="https://…" value="${esc(card && !card.img?.startsWith('local:') ? card.img : '')}"><label class="btn sm">📁 من الجهاز<input type="file" id="ce-file" accept="image/*" hidden></label></div>`}
    <div class="ce-prev">${card?.imgUrl ? `<img id="ce-img" src="${esc(card.imgUrl.startsWith('local:') ? '' : card.imgUrl)}" referrerpolicy="no-referrer">` : '<img id="ce-img" hidden>'}</div>
    <label>العنوان (الفريق + المباراة أو الموسم)</label><input id="ce-title" value="${esc(card?.title || '')}" placeholder="مثلاً: ريال مدريد نهائي الأبطال 2017">
    <label>عبّي الأسماء تلقائياً من مباراة نهائية (اختياري)</label><div class="row"><input id="ce-find" placeholder="اكتب اسم الفريق أو السنة…"><select id="ce-match"><option value="">—</option></select></div>
    <label>اللاعبين اللي في الصورة (إلى ١١)</label><div class="ce-xi">${xi.map((n, k) => `<input data-n="${k}" value="${esc(n)}" placeholder="لاعب ${k + 1}">`).join('')}</div></div>`,
    footer: `${isNew || card.src === 'r' ? '' : '<button class="btn danger" id="ce-del">حذف</button>'}${card?.src === 'r' ? '<button class="btn ghost" id="ce-reset">رجّع الأصل</button>' : ''}<button class="btn primary" id="ce-ok">حفظ</button>` });
  const $ = sel => m.el.querySelector(sel);
  let picked = null;
  if (card?.imgUrl?.startsWith('local:')) $('#ce-img').src = await resolveImg(card.imgUrl);
  $('#ce-url') && ($('#ce-url').oninput = e => { picked = null; $('#ce-img').hidden = false; $('#ce-img').src = e.target.value.trim(); });
  $('#ce-file') && ($('#ce-file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    picked = await shrinkImage(f); $('#ce-img').hidden = false; $('#ce-img').src = picked; $('#ce-url').value = '';
  });
  // auto-fill from the verified final line-ups
  $('#ce-find').oninput = async e => {
    luCache = luCache || await loadQ('lineups').catch(() => []);
    const q = e.target.value.trim(); if (q.length < 2) return;
    const hits = luCache.filter(l => (l.title || '').includes(q) || (l.teams?.[0]?.en || '').toLowerCase().includes(q.toLowerCase())).slice(0, 30);
    $('#ce-match').innerHTML = `<option value="">— ${hits.length} نتيجة —</option>` + hits.map(l => `<option value="${esc(l.id)}">${esc(l.title)}</option>`).join('');
  };
  $('#ce-match').onchange = e => {
    const l = (luCache || []).find(x => x.id === e.target.value); if (!l) return;
    l.xi.forEach((p, k) => { const i = m.el.querySelector(`[data-n="${k}"]`); if (i) i.value = p.name; });
    if (!$('#ce-title').value.trim()) $('#ce-title').value = l.title.replace(' — ', ' ');
  };
  $('#ce-reset') && ($('#ce-reset').onclick = async () => { const ed = (await db.getMeta('meenEdits')) || {}; delete ed[card.id]; await db.setMeta('meenEdits', ed); m.close(); toast('رجعت للأصل'); manageCards(); });
  $('#ce-del') && ($('#ce-del').onclick = async () => { if (!(await confirmBox('حذف هالصورة؟', { danger: true, ok: 'حذف' }))) return; const list = ((await db.getMeta('meenCustom')) || []).filter(c => c.id !== card.id); await db.setMeta('meenCustom', list); if (card.img?.startsWith('local:')) await db.setMeta('meenImg:' + card.img.slice(6), null); m.close(); manageCards(); });
  $('#ce-ok').onclick = async () => {
    const title = $('#ce-title').value.trim(), names = [...m.el.querySelectorAll('[data-n]')].map(i => i.value.trim()).filter(Boolean);
    if (!title) return toast('اكتب العنوان', 'bad');
    if (names.length < 3) return toast('اكتب أسماء اللاعبين', 'bad');
    if (card?.src === 'r') { const ed = (await db.getMeta('meenEdits')) || {}; ed[card.id] = { title, xi: names }; await db.setMeta('meenEdits', ed); }
    else {
      const id = card?.id || 'c-' + Date.now().toString(36);
      let img = card?.img || '';
      if (picked) { img = 'local:' + id; await db.setMeta('meenImg:' + id, picked); localImgs[img] = picked; }
      else if ($('#ce-url').value.trim()) img = $('#ce-url').value.trim();
      if (!img) return toast('حط صورة', 'bad');
      const list = (await db.getMeta('meenCustom')) || [];
      const i = list.findIndex(c => c.id === id), rec = { id, title, xi: names, img };
      if (i >= 0) list[i] = rec; else list.push(rec);
      await db.setMeta('meenCustom', list);
    }
    m.close(); toast('انحفظ ✓'); manageCards(); if (view.querySelector('#ph-priv')) drawPriv();
  };
}
// ready cards (verified XI from the finals line-ups): the host only adds a picture link
async function readySlots() {
  const r = await fetch('data/q/meen-slots.json', { cache: 'no-cache' }); const slots = r.ok ? await r.json() : [];
  const have = new Set(((await db.getMeta('meenCustom')) || []).map(c => c.id));
  slots.forEach((x, i) => x.n = i + 1);
  const open = slots.filter(x => !have.has(x.id));
  const g = q => 'https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(q);
  const m = modal({ title: `📋 بطاقات جاهزة (${open.length})`, body: `<p class="muted small">الأسماء جاهزة. اضغط «🔎 جوجل»، اختر صورة الفريق، انسخ رابط الصورة والصقه، ثم «حفظ».</p><details class="sl-bulk"><summary>📥 لصق روابط كثيرة مرة وحدة</summary><p class="muted small">كل سطر: رقم البطاقة | رابط الصورة (نفس أرقام الملف)</p><textarea id="sl-bulk" rows="5" dir="ltr" placeholder="1 | https://…&#10;2 | https://…"></textarea><button class="btn sm primary" id="sl-bulk-go">حفظ الكل</button></details><input id="sl-q" placeholder="بحث… (رقم، فريق أو سنة)">
    <div class="mc-list">${open.map(x => `<div class="sl-row" data-t="${esc(x.n + ' ' + x.title + ' ' + (x.date || ''))}"><b>${x.n}. ${esc(x.title)}</b><small>${esc(x.xi.join('، '))}</small>
      <div class="row"><a class="btn sm" href="${esc(g(x.q))}" target="_blank" rel="noopener">🔎 جوجل</a><input placeholder="الصق رابط الصورة هنا" data-u="${esc(x.id)}"><button class="btn sm primary" data-sv="${esc(x.id)}">حفظ</button></div></div>`).join('')}</div>` });
  m.body.querySelector('#sl-q').oninput = e => { const q = e.target.value.trim(); m.body.querySelectorAll('.sl-row').forEach(r => r.style.display = !q || r.dataset.t.includes(q) ? '' : 'none'); };
  m.body.querySelector('#sl-bulk-go').onclick = async () => {
    const list = (await db.getMeta('meenCustom')) || []; const ids = new Set(list.map(c => c.id)); let ok = 0, bad = 0;
    for (const line of m.body.querySelector('#sl-bulk').value.split('\n')) {
      const k = line.match(/^\s*(\d+)\s*[|،,\t:-]\s*(https?:\/\/\S+)/); if (!k) { if (line.trim()) bad++; continue; }
      const x = slots[+k[1] - 1]; if (!x || ids.has(x.id)) { bad++; continue; }
      list.push({ id: x.id, title: x.title, xi: x.xi, img: k[2] }); ids.add(x.id); ok++;
      m.body.querySelector(`[data-u="${CSS.escape(x.id)}"]`)?.closest('.sl-row')?.remove();
    }
    await db.setMeta('meenCustom', list); m.body.querySelector('#sl-bulk').value = '';
    toast(`انحفظت ${ok} صورة ✓` + (bad ? ` — ${bad} سطر ما انقرا` : ''), ok ? 'good' : 'bad');
  };
  m.body.querySelectorAll('[data-sv]').forEach(b => b.onclick = async () => {
    const x = open.find(s => s.id === b.dataset.sv), u = m.body.querySelector(`[data-u="${CSS.escape(x.id)}"]`).value.trim();
    if (!/^https?:\/\//.test(u)) return toast('الصق رابط صورة يبدأ بـ https', 'bad');
    const list = (await db.getMeta('meenCustom')) || []; list.push({ id: x.id, title: x.title, xi: x.xi, img: u });
    await db.setMeta('meenCustom', list); b.closest('.sl-row').remove(); toast('انحفظت ✓ ودخلت اللعبة');
  });
}
function shrinkImage(file, max = 1600) {
  return new Promise((res, rej) => {
    const im = new Image(); im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', .85)); URL.revokeObjectURL(im.src);
    }; im.onerror = rej; im.src = URL.createObjectURL(file);
  });
}
async function drawPriv() {
  const box = view.querySelector('#ph-priv'); if (!box) return;
  const cards = await privateCards();
  const custom = (await db.getMeta('meenCustom')) || [];
  if (cards) { box.innerHTML = `<span>🖼 صور «مين في الصورة»: <b>${cards.length + custom.length}</b> صورة جاهزة ✓</span><button class="btn sm" id="pv-man">✏️ الصور والأسماء</button><button class="btn sm ghost" id="pv-lock">قفل</button>`; box.querySelector('#pv-lock').onclick = async () => { await db.setMeta('meenKey', null); privCards = null; drawPriv(); }; box.querySelector('#pv-man').onclick = manageCards; return; }
  box.innerHTML = `<button class="btn sm" id="pv-man">✏️ صوري (${custom.length})</button><span>🔐 صور «مين في الصورة» من ملفات ريمونتادا (خاصة فيك):</span><input id="pv-pass" type="password" inputmode="numeric" pattern="[0-9]*" placeholder="كلمة السر (أرقام)" autocomplete="off"><button class="btn sm primary" id="pv-ok">فتح</button>`;
  box.querySelector('#pv-man').onclick = manageCards;
  box.querySelector('#pv-ok').onclick = async () => {
    const pass = box.querySelector('#pv-pass').value.trim(); if (!pass) return;
    try { const c = await decryptCards(pass); if (!c) throw 0; privCards = c; await db.setMeta('meenKey', pass); toast(`تم ✓ — ${c.length} صورة`); drawPriv(); }
    catch { toast('كلمة السر غلط', 'bad'); }
  };
}

async function startGame(game) {
  const setup = (await db.getMeta('setup')) || { names: ['', '', ''], avatars: ['', '', ''] };
  const per = LENGTHS[(await db.getMeta('partyLen')) || 'normal'] || 2;
  st = { game, len: per, over: false, turn: 0, round: 1,
    comps: G.COLORS.slice(0, setup.count || 3).map((c, i) => ({ name: (setup.names[i] || '').trim() || `متسابق ${i + 1}`, color: c.hex, avatar: setup.avatars?.[i] || '', score: 0 })),
    used: [], startedAt: new Date().toISOString() };
  view.innerHTML = `<div class="party-loading"><span class="spinner"></span> جاري تجهيز الأسئلة…</div>`;
  try { await loadQ(GAMES[game].file); } catch { view.innerHTML = `<div class="party-loading">الأسئلة ما تحمّلت — تأكد من الإنترنت وحاول مرة ثانية. <a class="btn" href="#party">رجوع</a></div>`; return; }
  await newTurn();
  sfx('round');
}

// how many turns in total (each competitor plays `len` turns; risk/meen use boards)
const totalTurns = () => st.len * st.comps.length;

async function newTurn() {
  const g = st.game, list = qcache[GAMES[g].file] || await loadQ(GAMES[g].file);
  const used = new Set(st.used);
  const pick = (arr, n = 1) => shuffle(arr.filter(x => !used.has(x.id))).slice(0, n);
  if (g === 'bank') {
    const qs = pick(list, 14); qs.forEach(q => st.used.push(q.id));
    st.q = { qs, i: 0, chain: 0, banked: 0, left: BANK_SECONDS, shown: false, done: false, running: !timed() };
  } else if (g === 'risk') {
    // a board: 4 categories that each have all four levels
    const byCat = {};
    list.filter(x => !used.has(x.id)).forEach(x => { (byCat[x.cat] = byCat[x.cat] || {})[x.pts] = (byCat[x.cat][x.pts] || []).concat(x); });
    const cats = shuffle(Object.keys(byCat).filter(c => [5, 10, 20, 40].every(p => byCat[c][p]?.length))).slice(0, 4);
    st.q = { board: cats.map(c => ({ cat: c, tiles: [5, 10, 20, 40].map(p => { const x = shuffle(byCat[c][p])[0]; st.used.push(x.id); return { ...x, open: false, by: null }; }) })), sel: null, shown: false };
  } else if (g === 'kaweer') {
    const [x] = pick(list); st.used.push(x.id);
    st.q = { ...x, step: 1, out: [], solved: null, shown: false, left: TURN_SECONDS };
  } else if (g === 'tashkela') {
    const [x] = pick(list.filter(l => l.xi?.length === 11 && l.xi.filter(p => /[A-Za-z]/.test(p.name)).length <= 1)); st.used.push(x.id);
    const hide = shuffle(x.xi.map((_, k) => k).filter(k => x.xi[k].line !== 'GK')).slice(0, 2);
    st.q = { ...x, hide, res: {}, shown: false };
  } else if (g === 'meen' && (await allCards()).length) {
    const flagged = new Set(((await db.getMeta('qflags')) || []).filter(f => f.hide).map(f => f.id));
    const cards = (await allCards()).filter(c => !flagged.has(c.id) && c.xi?.filter(Boolean).length);
    let [x] = pick(cards); if (!x) { const ids = new Set(cards.map(c => c.id)); st.used = st.used.filter(id => !ids.has(id)); [x] = shuffle(cards); }
    st.used.push(x.id);
    st.q = { id: x.id, priv: true, title: x.title, xi: x.xi.filter(Boolean).map(n => ({ name: n })), img: x.imgUrl, found: {}, wrong: st.comps.map(() => 0), count: st.comps.map(() => 0), peek: false, left: TURN_SECONDS };
    await resolveImg(x.imgUrl);
  } else if (g === 'meen') {
    // only matches that have a real team photo (the XI posing before kick-off)
    const tp = await teamPhotos();
    const badPics = new Set(((await db.getMeta('qflags')) || []).filter(f => f.hide && f.photo).map(f => f.photo));
    const ok = l => l.xi?.length === 11 && (tp[l.id] || []).some(ph => !badPics.has(ph.file));
    let [x] = pick(list.filter(ok));
    if (!x) [x] = pick(list.filter(l => l.xi?.length === 11 && l.xi.filter(p => /[A-Za-z]/.test(p.name)).length <= 1));   // no team photo yet: line-up only
    st.used.push(x.id);
    x = { ...x, photos: (tp[x.id] || []).filter(ph => !badPics.has(ph.file)) };
    st.q = { ...x, found: {}, wrong: st.comps.map(() => 0), count: st.comps.map(() => 0), peek: false, left: TURN_SECONDS, pi: 0 };
  } else if (g === 'ehbed') {
    const [x] = pick(list); st.used.push(x.id);
    st.q = { ...x, fakes: ['', ''], opts: null, picked: null };
  }
  if (g === 'tashkela' || g === 'meen') await preparePics(st.q);
  await save(); draw();
}

// ---------- drawing ----------
function scoreHTML() {
  const max = Math.max(...st.comps.map(c => c.score));
  return `<div class="pt-scores" style="--cols:${G.colsFor(st.comps.length)}">${st.comps.map((c, i) => `<div class="pt-sc ${i === cur() && turnBased() ? 'now' : ''} ${c.score === max && max > 0 ? 'lead' : ''}" style="--c:${c.color}">
    <img src="${esc(avSrc(c.avatar, c.color) || SIL(c.color))}" alt=""><b data-fit="8" data-fit-group="ptn">${esc(c.name)}${st.game === 'meen' && st.q?.wrong ? `<small class="lives">${st.q.wrong[i] >= 3 ? 'طلع ❌' : '❤️'.repeat(3 - st.q.wrong[i])}</small>` : ''}</b><span class="s" dir="ltr">${c.score}</span></div>`).join('')}</div>`;
}
const turnBased = () => ['bank', 'risk', 'tashkela', 'ehbed'].includes(st.game);
function headHTML() {
  const g = GAMES[st.game];
  return `<div class="pt-head"><span class="pt-ic">${g.icon}</span><b>${g.name}</b><span class="muted">${st.game === 'risk' ? `اللوحة ${st.round} من ${st.len}` : turnBased() ? `الدور ${Math.min(st.turn + 1, totalTurns())} من ${totalTurns()}` : `الجولة ${st.round} من ${st.len * 2}`}</span></div>`;
}

function draw() {
  if (!view) return;
  if (st.over) return drawEnd();
  const body = ({ bank: bankHTML, risk: riskHTML, kaweer: kaweerHTML, tashkela: tashHTML, meen: meenHTML, ehbed: ehbedHTML })[st.game]();
  view.innerHTML = `<div class="party ${st.game}">${headHTML()}${scoreHTML()}<div class="pt-main">${body}</div></div><div class="dock" id="pdock"></div>`;
  wire();
  drawDock();
  fitText(view);
  if (mode === 'remote') return;
  if (['bank'].includes(st.game) ? st.q.running : !st.q.shown) startMusic(); else stopMusic();
  if ((st.game === 'meen' && !st.q.reveal) || (st.game === 'kaweer' && !st.q.shown)) startTurnTimer();
}

// answer line: the host's phone always sees it (marked), the screen only once revealed
const ansLine = (shown, a, label = 'الجواب') => shown ? `<div class="ans on">${label}: <b>${esc(a)}</b></div>`
  : hostView() ? `<div class="ans host">🤫 للمقدم: <b>${esc(a)}</b></div>` : `<div class="ans">${label} مخفي</div>`;
const flagBtn = () => `<button class="pt-flag" data-flag title="بلّغ عن خطأ في هذا السؤال">⚠️ بلّغ عن خطأ</button>`;

// بنك
function bankHTML() {
  if (!st.q?.qs) return '<div class="party-loading"><span class="spinner"></span></div>';
  const q = st.q, item = q.qs[q.i];
  const nextVal = BANK_CHAIN[Math.min(q.chain, BANK_CHAIN.length - 1)];
  return `<div class="bank-top"><div class="bk-chain">${BANK_CHAIN.map((v, k) => `<span class="${k < q.chain ? 'on' : ''} ${k === q.chain ? 'next' : ''}">${v}</span>`).join('')}</div>
      ${timed() ? `<div class="bk-time ${q.left <= 15 ? 'low' : ''}">⏱ ${Math.floor(q.left / 60)}:${String(q.left % 60).padStart(2, '0')}</div>` : ''}
      <div class="bk-bank">🏦 <b>${q.banked}</b><small>محفوظ</small></div></div>
    ${q.done ? `<div class="pt-card done"><p>انتهى دور ${esc(comp(cur()).name)}: حفظ <b>${q.banked}</b> ${q.banked === 1 ? 'نقطة' : 'نقاط'}</p></div>`
      : !q.running ? `<div class="pt-card"><p class="big">دور <b style="color:${comp(cur()).color}">${esc(comp(cur()).name)}</b></p><p class="muted">${timed() ? 'دقيقتين' : 'بدون وقت — المقدم ينهي الدور'}، وأسئلة ورا بعض. قل «بنك» قبل السؤال عشان تحفظ السلسلة (الحين تسوى ${q.chain ? BANK_CHAIN[q.chain - 1] : 0}).</p></div>`
      : `<div class="pt-card q"><small class="muted">سؤال ${q.i + 1} · الإجابة الصحيحة الجاية تسوى ${nextVal}</small><p class="big" data-fit="14">${esc(item.q)}</p>
        ${ansLine(q.shown, item.a)}${flagBtn()}</div>`}`;
}
// ريسك
function riskHTML() {
  const q = st.q;
  if (q.sel) {
    const t = q.board[q.sel[0]].tiles[q.sel[1]];
    return `<div class="pt-card q"><small class="muted">${esc(q.board[q.sel[0]].cat)} · ${t.pts} نقطة · دور ${esc(comp(cur()).name)}</small>${timed() ? `<span class="bk-time rk-time ${q.left <= 10 ? 'low' : ''}">⏱ ${q.left ?? 45}</span>` : ''}<p class="big" data-fit="14">${esc(t.q)}</p>
      ${ansLine(q.shown, t.a)}${flagBtn()}</div>`;
  }
  return `<div class="risk-board">${q.board.map((c, ci) => `<div class="rk-col"><div class="rk-cat" data-fit="9">${esc(c.cat)}</div>${c.tiles.map((t, ti) =>
    `<button class="rk-tile ${t.open ? 'open' : ''}" data-tile="${ci},${ti}" ${t.open ? 'disabled' : ''} style="${t.by != null ? `--c:${comp(t.by).color}` : ''}">${t.open ? (t.by != null ? '✓' : '✗') : t.pts}</button>`).join('')}</div>`).join('')}</div>
    <p class="pt-hint">دور <b style="color:${comp(cur()).color}">${esc(comp(cur()).name)}</b>: اختار سؤال</p>`;
}
// من اللاعب؟
function kaweerHTML() {
  const q = st.q, pts = 6 - q.step;
  return `<div class="pt-card clues"><small class="muted">${q.solved != null || q.shown ? '' : `الدليل ${q.step} من 5 · الإجابة الحين تسوى ${pts}${timed() ? ` · <span class="bk-time tt ${q.left <= 10 ? 'low' : ''}">⏱ ${q.left}</span>` : ''}`}</small>
    <ol>${q.clues.map((c, k) => `<li class="${k < q.step || q.shown ? 'on' : ''}">${k < q.step || q.shown ? esc(c) : hostView() ? `<i class="hostonly">${esc(c)}</i>` : '…'}</li>`).join('')}</ol>
    ${q.shown ? `<div class="ans on">اللاعب: <b>${esc(q.a)}</b>${q.solved != null ? ` — عرفه ${esc(comp(q.solved).name)} (+${q.won})` : ''}</div>` : hostView() || q.peek ? `<div class="ans host">🤫 للمقدم: <b>${esc(q.a)}</b></div>` : ''}${!q.shown && mode === 'local' ? `<button class="btn sm pt-peek" data-peek>${q.peek ? '🙈 خبّ اسم اللاعب' : '👁 كشف اللاعب للمقدم'}</button>` : ''}${flagBtn()}</div>
    ${q.out.length && !q.shown ? `<p class="pt-hint">ممنوع يجاوب على هالدليل: ${q.out.map(i => esc(comp(i).name)).join('، ')}</p>` : ''}`;
}
// التشكيلة
const LINES = ['FWD', 'MID', 'DEF', 'GK'];
function pitch(xi, cell) {
  return `<div class="pitch">${LINES.map(L => { const row = xi.map((p, k) => ({ p, k })).filter(x => x.p.line === L); return row.length ? `<div class="prow">${row.map(x => cell(x.p, x.k)).join('')}</div>` : ''; }).join('')}</div>`;
}
const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const cleanTeam = n => (n || '').replace(/^نادي\s+/, '').replace(/\s+لكرة القدم$/, '').replace(/^منتخب\s+(.+)$/, 'منتخب $1');
const fmtDate = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); return m ? `${+m[3]} ${AR_MONTHS[+m[2] - 1]} ${m[1]}م` : ''; };
// match header: both crests, the competition's logo and the date
function matchHead(q) {
  if (!q.teams) return `<b class="lt">${esc(q.title)}</b>`;
  const [a, b] = q.teams, c = q.comp || {};
  const crest = (t, i) => teamLogo(t) ? logoImg({ logo: teamLogo(t), ar: t.name }, 44) : `<button class="mh-get" data-crest="${i}" title="جيب الشعار">${logoImg({ ar: cleanTeam(t.name) }, 44)}<span>📥 جيب الشعار</span></button>`;
  return `<div class="mh"><div class="mh-t me">${crest(a, 0)}<b>${esc(cleanTeam(a.name))}</b><small>التشكيلة المطلوبة</small></div>
    <div class="mh-c">${c.logo ? logoImg({ logo: c.logo, ar: c.name }, 40) : ''}<b>${esc(c.name || q.match || '')}</b><small>${esc(fmtDate(q.date) || (q.match || '').match(/\d{4}/)?.[0] || '')}</small></div>
    <div class="mh-t">${crest(b, 1)}<b>${esc(cleanTeam(b.name))}</b><small>الخصم</small></div></div>`;
}
// shirt circle: photo when known and allowed to show; a «📷» button when the photo is missing
function face(p, k, show) {
  const u = photoOf(p);
  if (show && u) return `<span class="shirt ph">${playerImg(u, p.name)}</span>`;
  if (show && pics && pics.p[p.qid || p.en] !== '') return `<span class="shirt"><button class="ph-get" data-ph="${k}" title="جيب صورة اللاعب">📷</button></span>`;
  return null;
}
function tashHTML() {
  const q = st.q;
  return `<div class="pt-card lineup">${matchHead(q)}${pitch(q.xi, (p, k) => {
    const h = q.hide.includes(k), r = q.res[k];
    const vis = !h || r || q.shown;
    return `<div class="pl ${h ? 'hid' : ''} ${r ? 'r-' + r : ''}" ${h && !r ? `data-hid="${k}"` : ''}>${face(p, k, vis) || `<span class="shirt">${h ? (r || q.shown ? '' : '؟') : ''}</span>`}<span class="nm">${h && !r && !q.shown ? (hostView() ? `<i>${esc(p.name)}</i>` : '؟؟') : esc(p.name)}</span></div>`;
  })}${flagBtn()}</div><p class="pt-hint">دور <b style="color:${comp(cur()).color}">${esc(comp(cur()).name)}</b>: مين الناقصين؟ ${q.shown ? '' : '(المقدم يضغط على اللاعب: صح أو خطأ)'}</p>`;
}
// مين في التشكيلة
function meenHTML() {
  const q = st.q;
  if (q.priv && q.img?.startsWith('local:') && !(q.img in localImgs)) resolveImg(q.img).then(() => draw());
  if (q.priv) {
    const src = q.img?.startsWith('local:') ? (localImgs[q.img] || '') : q.img;
    return `<div class="mp">
      <div class="mp-top"><b>${esc(q.title)}</b>${q.reveal ? '' : `<span class="mp-time tt ${q.left <= 10 ? 'low' : ''}">⏱ ${q.left}</span>`}</div>
      <div class="mp-body"><div class="mp-photo">${src ? `<img src="${esc(src)}" alt="صورة الفريق" referrerpolicy="no-referrer">` : ''}</div>
      <div class="mp-names">${q.xi.map((p, k) => { const f = q.found[k], show = f != null || q.reveal;
        return `<button class="mp-n ${f != null ? 'got' : ''} ${show ? 'open' : ''}" style="${f != null ? `--c:${comp(f).color}` : ''}" data-mk="${k}"><span class="no">${k + 1}</span><span class="nm">${show ? esc(p.name) : (hostView() || (q.peek && mode === 'local')) ? `<i>${esc(p.name)}</i>` : '؟'}</span></button>`; }).join('')}</div></div>
      ${flagBtn()}</div>`;
  }
  const ph = (q.photos || [])[q.pi || 0];
  return `<div class="pt-card lineup meen-wrap">${matchHead(q)}<div class="meen-grid ${ph ? '' : 'nophoto'}">${ph ? `<figure class="team-photo"><img src="${esc(ph.url)}" alt="صورة الفريق" referrerpolicy="no-referrer"><figcaption>${(q.photos.length > 1) ? `<button class="btn sm ghost" data-pi>🖼 صورة ثانية (${(q.pi || 0) + 1}/${q.photos.length})</button>` : ''}<a href="${esc(ph.page)}" target="_blank" rel="noopener">المصدر: ويكيميديا كومنز</a></figcaption></figure>` : ''}<div class="meen-pitch">${q.reveal ? '' : `<span class="bk-time tt sm ${q.left <= 10 ? 'low' : ''}">⏱ ${q.left}</span>`}${pitch(q.xi, (p, k) => {
    const f = q.found[k];
    return `<div class="pl ${f != null ? 'got' : 'hid'}" style="${f != null ? `--c:${comp(f).color}` : ''}" data-mk="${k}">${face(p, k, f != null || q.reveal) || '<span class="shirt"></span>'}<span class="nm">${f != null || q.reveal ? esc(p.name) : ((hostView() || (q.peek && mode === 'local')) ? `<i>${esc(p.name)}</i>` : '؟')}</span></div>`;
  })}</div></div>${flagBtn()}</div>
  <p class="pt-hint">${st.comps.map((c, i) => `<span style="color:${c.color}">${esc(c.name)}: ${q.count[i]} ✓ ${q.wrong[i] >= 3 ? '❌ طلع' : '❤️'.repeat(3 - q.wrong[i])}</span>`).join(' · ')}</p>`;
}
// اهبد صح
function ehbedHTML() {
  const q = st.q, me = cur();
  if (!q.opts) return `<div class="pt-card q"><small class="muted">سؤال لـ ${esc(comp(me).name)}</small><p class="big" data-fit="14">${esc(q.q)}</p>
    <div class="eh-fakes"><p class="muted">الباقين يكتبون إجابتين خطأ تشبه الصح (بدون ما يشوفها ${esc(comp(me).name)}):</p>
    ${mode === 'display' ? `<p class="big">✍️ ${esc(q.fakes.filter(Boolean).length)} من 2</p>` : `<input id="f0" placeholder="إجابة خطأ ١" value="${esc(q.fakes[0])}"><input id="f1" placeholder="إجابة خطأ ٢" value="${esc(q.fakes[1])}">`}</div>${hostView() ? `<div class="ans host">🤫 للمقدم: <b>${esc(q.a)}</b></div>` : ''}${flagBtn()}</div>`;
  return `<div class="pt-card q"><small class="muted">${esc(comp(me).name)} يختار</small><p class="big" data-fit="14">${esc(q.q)}</p>
    <div class="eh-opts">${q.opts.map((o, k) => `<button class="btn big ${q.picked != null ? (o.real ? 'ok' : k === q.picked ? 'bad' : '') : ''}" data-opt="${k}" ${q.picked != null ? 'disabled' : ''}>${esc(o.t)}</button>`).join('')}</div>
    ${q.picked != null ? `<div class="ans on">الإجابة الصحيحة: <b>${esc(q.a)}</b>${q.note ? `<small> — ${esc(q.note)}</small>` : ''}</div>` : ''}${flagBtn()}</div>`;
}

function drawEnd() {
  const rk = st.comps.map((c, i) => ({ ...c, i })).sort((a, b) => b.score - a.score);
  view.innerHTML = `<div class="party end"><h2>🏆 النتيجة — ${esc(GAMES[st.game].name)}</h2><div class="pt-podium">${rk.map((c, k) => `<div class="pp" style="--c:${c.color}"><span class="rk">${k + 1}</span><img src="${esc(avSrc(c.avatar, c.color) || SIL(c.color))}" alt=""><b>${esc(c.name)}</b><span class="s">${c.score}</span></div>`).join('')}</div>
    <div class="row" style="justify-content:center"><a class="btn" href="#party">ألعاب ثانية</a><button class="btn primary" id="again">العب مرة ثانية</button></div></div>`;
  view.querySelector('#again').onclick = () => run('again');
  stopMusic();
}

// ---------- dock & actions ----------
function drawDock() {
  const d = document.getElementById('pdock'); if (!d) return;
  const q = st.q, g = st.game;
  let hint = '', b = '';
  if (g === 'bank') {
    if (q.done) b = `<button class="btn primary" data-a="next">التالي</button>`;
    else if (!q.running) b = `<button class="btn primary" data-a="go">${timed() ? 'ابدأ الدقيقتين ⏱' : 'ابدأ الدور'}</button>`;
    else b = `<button class="btn" data-a="peek">👁 الجواب</button><button class="btn warn" data-a="bank" ${q.chain ? '' : 'disabled'}>🏦 بنك</button><button class="btn danger" data-a="no">✗</button><button class="btn primary" data-a="yes">✓</button>${timed() ? '' : '<button class="btn" data-a="bankend">⏹ إنهاء الدور</button>'}`;
  } else if (g === 'risk') {
    if (q.sel) b = `<button class="btn" data-a="peek">👁 الجواب</button>${timed() ? '<button class="btn" data-a="time">⏱ +٣٠ ثانية</button>' : ''}<button class="btn danger" data-a="no">✗</button><button class="btn primary" data-a="yes">✓</button>`;
    else hint = 'اختاروا من اللوحة';
  } else if (g === 'kaweer') {
    if (q.shown) b = `<button class="btn primary" data-a="next">التالي</button>`;
    else b = `${mode === 'local' ? `<button class="btn" data-a="peek" title="المقدم يشوف اسم اللاعب">${q.peek ? '🙈 خبّ' : '👁 اللاعب'}</button>` : ''}${q.step < 5 ? '<button class="btn" data-a="clue">الدليل التالي</button>' : '<button class="btn" data-a="reveal">كشف الجواب</button>'}${st.comps.map((c, i) => `<button class="btn" style="border-color:${c.color}" data-who="${i}" ${q.out.includes(i) ? 'disabled' : ''}>${esc(c.name)} جاوب</button>`).join('')}`;
  } else if (g === 'tashkela') {
    b = q.shown || Object.keys(q.res).length === 2 ? `<button class="btn primary" data-a="next">التالي</button>` : `<button class="btn" data-a="reveal">كشف</button>`;
    hint = q.shown ? '' : 'اضغط على «؟؟» لما يجاوب';
  } else if (g === 'meen') {
    b = q.reveal ? `<button class="btn primary" data-a="next">التالي</button>` : `${mode === 'local' ? `<button class="btn" data-a="peek">${q.peek ? '🙈' : '👁'}</button>` : ''}<button class="btn danger" data-a="wrong">✗ غلط</button><button class="btn" data-a="reveal">كشف الكل</button>`;
    hint = q.reveal ? '' : `دور ${comp(cur()).name}`;
  } else if (g === 'ehbed') {
    if (!q.opts) b = `<button class="btn primary" data-a="opts">عرض الخيارات الثلاثة</button>`;
    else if (q.picked != null) b = `<button class="btn primary" data-a="next">التالي</button>`;
  }
  if (mode === 'display') { b = `<button class="btn sm" data-a="qr" title="باركود شاشة العرض">📱</button>` + b; if (!link?.joined && !hint) hint = '📺 شاشة عرض — صوّر الباركود بجوالك، أو تحكم من هنا'; }
  if (mode === 'remote') b = b.replace('👁 الجواب', '📺 اعرض الجواب').replace('🙈 إخفاء', '🙈 إخفاء من الشاشة').replace('👁 للمقدم', '');
  d.innerHTML = `<div class="in"><button class="btn sm ghost" data-a="menu" aria-label="لوحة التحكم">☰</button>${isStandalone() || mode === 'remote' ? '' : '<button class="btn sm ghost" data-a="fs" aria-label="ملء الشاشة">⛶</button>'}<span class="hint" data-fit="9">${esc(hint)}</span>${b}</div>`;
  d.querySelectorAll('[data-a]').forEach(x => x.onclick = () => { const a = x.dataset.a; if (a === 'menu') return menu(); if (a === 'fs') return toggleFull(); if (a === 'qr') return openDisplay(); run('act', a); });
  d.querySelectorAll('[data-who]').forEach(x => x.onclick = () => kaweerWho(+x.dataset.who));
  fitText(d);
}

function wire() {
  view.querySelectorAll('[data-flag]').forEach(b => b.onclick = flagQuestion);
  view.querySelectorAll('[data-peek]').forEach(b => b.onclick = () => run('act', 'peek'));
  view.querySelectorAll('[data-ph]').forEach(b => b.onclick = e => { e.stopPropagation(); run('photo', +b.dataset.ph); });
  view.querySelectorAll('[data-crest]').forEach(b => b.onclick = () => run('crest', +b.dataset.crest));
  view.querySelectorAll('[data-tile]').forEach(b => b.onclick = () => run('tile', ...b.dataset.tile.split(',').map(Number)));
  view.querySelectorAll('[data-hid]').forEach(b => b.onclick = () => tashMark(+b.dataset.hid));
  view.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => run('meen', +b.dataset.mk));
  view.querySelector('[data-pi]') && (view.querySelector('[data-pi]').onclick = () => run('pi'));
  view.querySelectorAll('[data-opt]').forEach(b => b.onclick = () => run('pick', +b.dataset.opt));
  ['f0', 'f1'].forEach((id, k) => { const el = view.querySelector('#' + id); if (el) el.onchange = el.oninput = () => { st.q.fakes[k] = el.value; if (mode === 'remote') run('fake', k, el.value); else save(); }; });
}

async function act(a) {
  const q = st.q, g = st.game;
  if (a === 'menu') return menu();
  if (a === 'fs') return toggleFull();
  if (a === 'next') return nextTurn();
  if (a === 'peek') { if (g === 'meen' || g === 'kaweer') q.peek = !q.peek; else q.shown = !q.shown; save(); return draw(); }
  if (a === 'skip') { stopTimer(); return newTurn(); }
  if (a === 'end') return finish();
  if (g === 'bank') {
    if (a === 'go') { q.running = true; if (timed()) startBankTimer(); }
    if (a === 'bankend') return bankEnd();
    if (a === 'yes') { q.chain = Math.min(q.chain + 1, BANK_CHAIN.length); sfx('yes'); q.i++; q.shown = false; if (q.i >= q.qs.length) return bankEnd(); }
    if (a === 'no') { q.chain = 0; sfx('no'); q.i++; q.shown = false; if (q.i >= q.qs.length) return bankEnd(); }
    if (a === 'bank') { q.banked += BANK_CHAIN[q.chain - 1]; q.chain = 0; sfx('pick'); }
  }
  if (g === 'risk') {
    const t = q.board[q.sel[0]].tiles[q.sel[1]];
    if (a === 'time') { q.left = (q.left || 0) + 30; toast('+٣٠ ثانية'); startQTimer(); }
    if (a === 'yes' || a === 'no') {
      stopTimer(); t.open = true; t.by = a === 'yes' ? cur() : null;
      if (a === 'yes') { comp(cur()).score += t.pts; sfx('yes'); } else sfx('no');
      q.sel = null; q.shown = false; st.turn++;
      if (q.board.every(c => c.tiles.every(x => x.open))) { save(); if (st.round >= st.len) return finish(); st.round++; return newTurn(); }
    }
  }
  if (g === 'kaweer') {
    if (a === 'clue') { q.step++; q.out = []; q.peek = false; q.left = TURN_SECONDS; sfx('pick'); }
    if (a === 'reveal') { q.shown = true; q.step = 5; sfx('no'); }
  }
  if (g === 'tashkela' && a === 'reveal') { q.shown = true; }
  if (g === 'meen') {
    if (a === 'wrong') { meenOut(); return; }
    if (a === 'reveal') { q.reveal = true; settleMeen(); }
  }
  if (g === 'ehbed' && a === 'opts') {
    const f = q.fakes.map(x => x.trim()).filter(Boolean);
    if (f.length < 2) return toast('اكتبوا إجابتين خطأ أول', 'bad');
    q.opts = shuffle([{ t: q.a, real: true }, { t: f[0] }, { t: f[1] }]);
  }
  save(); draw();
}

// بنك timer
function startBankTimer() {
  stopTimer();
  timer = setInterval(() => {
    const q = st.q; if (!q || st.game !== 'bank' || !q.running) return stopTimer();
    q.left--; tick(q.left); if (q.left <= 0) { q.left = 0; sfx('no'); return bankEnd(); }
    const t = view.querySelector('.bk-time'); if (t) { t.textContent = `⏱ ${Math.floor(q.left / 60)}:${String(q.left % 60).padStart(2, '0')}`; t.classList.toggle('low', q.left <= 15); }
    if (q.left % 10 === 0) save();
  }, 1000);
}
const TURN_SECONDS = 30;
let turnTimer = null;
function startTurnTimer() {
  if (!timed()) return;
  if (turnTimer) return;
  turnTimer = setInterval(() => {
    const q = st.q, g = st.game;
    if (!q || !view || !(g === 'meen' && !q.reveal || g === 'kaweer' && !q.shown) || document.querySelector('.modal')) { if (!q || (g !== 'meen' && g !== 'kaweer')) { clearInterval(turnTimer); turnTimer = null; } return; }
    q.left = Math.max(0, (q.left ?? TURN_SECONDS) - 1); tick(q.left);
    const t = view.querySelector('.tt'); if (t) { t.textContent = `⏱ ${q.left}`; t.classList.toggle('low', q.left <= 10); }
    if (q.left === 0) {
      if (g === 'meen') meenOut();
      else { sfx('no'); toast('خلص وقت الدليل ⏱ — الدليل التالي', 'bad'); if (q.step < 5) { q.step++; q.out = []; q.left = TURN_SECONDS; } else q.shown = true; save(); draw(); }
    }
  }, 1000);
}
function startQTimer() {
  if (!timed()) return;
  stopTimer();
  timer = setInterval(() => {
    const q = st.q; if (!q || st.game !== 'risk' || !q.sel) return stopTimer();
    q.left = Math.max(0, (q.left || 0) - 1); tick(q.left);
    const t = view.querySelector('.rk-time'); if (t) { t.textContent = `⏱ ${q.left}`; t.classList.toggle('low', q.left <= 10); }
    if (q.left === 0) { stopTimer(); sfx('no'); toast('خلص الوقت ⏱', 'bad'); }
  }, 1000);
}
function stopTimer() { if (timer) clearInterval(timer); timer = null; }
function bankEnd() {
  stopTimer(); const q = st.q;
  q.running = false; q.done = true;       // unbanked chain is lost
  comp(cur()).score += q.banked;
  if (q.banked) sfx('treble');
  save(); draw();
}
async function nextTurn() {
  stopTimer();
  if (turnBased()) { if (st.game !== 'risk') st.turn++; if (st.turn >= totalTurns()) return finish(); }
  else { if (st.round >= st.len * 2) return finish(); st.round++; st.turn++; }
  await newTurn(); sfx('round');
}
async function finish() { st.over = true; stopTimer(); await save(); sfx('win'); confetti(2500); draw(); }

// من اللاعب؟
function kaweerWho(i) {
  confirmBox(`${comp(i).name} قال الجواب صح؟`, { ok: '✓ صح', cancel: '✗ غلط' }).then(ok => run('kaweer', i, ok));
}
function kaweerSet(i, ok) {
  const q = st.q; if (q.shown || q.out.includes(i)) return; {
    if (ok) { q.won = 6 - q.step; comp(i).score += q.won; q.solved = i; q.shown = true; sfx('yes'); }
    else { q.out.push(i); sfx('no'); if (q.out.length >= st.comps.length && q.step < 5) { q.step++; q.out = []; } else if (q.out.length >= st.comps.length) q.shown = true; }
    save(); draw();
  }
}
// التشكيلة
function tashMark(k) {
  confirmBox(`${comp(cur()).name} جاب «${st.q.xi[k].name}»؟`, { ok: '✓ صح', cancel: '✗ غلط' }).then(ok => run('tash', k, ok));
}
function tashSet(k, ok) { if (st.q.res[k]) return; st.q.res[k] = ok ? 'ok' : 'bad'; comp(cur()).score += ok ? 1 : -1; sfx(ok ? 'yes' : 'no'); save(); draw(); }
// مين في التشكيلة
function meenMark(k) {
  const q = st.q; if (q.reveal || q.found[k] != null) return;
  q.found[k] = cur(); q.count[cur()]++; comp(cur()).score++; sfx('yes'); st.turn++; skipOut(); q.left = TURN_SECONDS;
  if (Object.keys(q.found).length >= q.xi.length) { q.reveal = true; settleMeen(); }
  save(); draw();
}
const MEEN_LIVES = 3;
function skipOut() { const q = st.q; let n = 0; while (q.wrong[cur()] >= MEEN_LIVES && n++ < st.comps.length) st.turn++; if (q.wrong.every(w => w >= MEEN_LIVES)) { q.reveal = true; settleMeen(); } }
function meenOut() { const q = st.q; q.wrong[cur()]++; sfx('no'); toast(q.wrong[cur()] >= MEEN_LIVES ? `${comp(cur()).name} طلع ❌ (٣ أخطاء)` : `${comp(cur()).name} غلط ❌ (${q.wrong[cur()]} من ٣)`, 'bad'); st.turn++; skipOut(); q.left = TURN_SECONDS; save(); draw(); }
function settleMeen() {
  const q = st.q; if (q.settled) return; q.settled = true;
  if (Math.max(...q.count) > 0) sfx('treble');
}
// اهبد صح
function ehbedPick(k) {
  const q = st.q; q.picked = k;
  if (q.opts[k].real) { comp(cur()).score += 1; sfx('yes'); } else sfx('no');
  save(); draw();
}

// ---------- report a wrong question ----------
function currentItem() {
  const q = st.q, g = st.game;
  if (g === 'bank') return q.qs[q.i];
  if (g === 'risk') return q.sel ? q.board[q.sel[0]].tiles[q.sel[1]] : null;
  return q;
}
async function flagQuestion() {
  const it = currentItem(); if (!it) return;
  const m = modal({ title: '⚠️ بلّغ عن خطأ', body: `<p class="muted small">${esc(it.q || it.title || (it.clues || []).join(' / '))}<br>الجواب المسجّل: <b>${esc(it.a || (it.xi || []).map(p => p.name).join('، '))}</b></p>
    <textarea id="fl-note" rows="3" placeholder="وش الغلط؟ (اختياري) مثلاً: الجواب الصحيح…"></textarea>
    <label class="row" style="gap:6px;margin-top:6px"><input type="checkbox" id="fl-hide" checked> لا تطلع هالسؤال مرة ثانية</label>`,
    footer: `<button class="btn primary" id="fl-ok">حفظ البلاغ</button>` });
  m.el.querySelector('#fl-ok').onclick = async () => {
    run('flag', { ...(st.game === 'meen' && st.q.photos ? { photo: st.q.photos[st.q.pi || 0]?.file } : {}), id: it.id, game: st.game, q: it.q || it.title || (it.clues || [])[0] || '', a: it.a || '', note: m.el.querySelector('#fl-note').value.trim(), hide: m.el.querySelector('#fl-hide').checked, at: new Date().toISOString() });
    m.close(); toast('انحفظ البلاغ — تلقاه في الإعدادات ← قاعدة البيانات');
  };
}

function menu() {
  const m = modal({ title: 'لوحة التحكم', body: `<div class="ctl-grid">
    ${mode === 'remote' ? '' : `<button class="btn" data-m="fs">⛶ ملء الشاشة</button><button class="btn" data-m="disp">${mode === 'display' ? '📱 إيقاف شاشة العرض' : '📺 شاشة عرض (تحكّم من الجوال)'}</button>`}
    <button class="btn" data-m="music">${musicOn() ? '🔇 اقفل الموسيقى' : '🎵 شغّل الموسيقى'}</button>
    <button class="btn" data-m="skip">⏭ سؤال ثاني</button>
    <button class="btn" data-m="flag">⚠️ بلّغ عن خطأ</button>${st.q?.xi ? '<button class="btn" data-m="pics">📷 جيب الصور الناقصة</button>' : ''}</div>
    <div class="row" style="margin-top:10px"><button class="btn" data-m="score">تعديل النقاط</button><button class="btn" data-m="end">إنهاء وعرض النتيجة</button><a class="btn ghost" href="#party">ألعاب ثانية</a></div>
    <p class="muted small" style="margin-top:10px">${esc(GAMES[st.game].desc)}</p>` });
  m.body.onclick = async e => {
    const b = e.target.closest('[data-m]'); if (!b) return; m.close();
    const a = b.dataset.m;
    if (a === 'fs') toggleFull();
    if (a === 'disp') { if (mode === 'display') closeDisplay(); else openDisplay(); }
    if (a === 'pics') run('pics');
    if (a === 'music') { if (mode === 'remote') run('music'); else { setMusicOn(!musicOn()); draw(); } }
    if (a === 'skip') run('act', 'skip');
    if (a === 'flag') flagQuestion();
    if (a === 'end') { if (await confirmBox('إنهاء اللعبة وعرض النتيجة؟')) run('act', 'end'); }
    if (a === 'score') editScores();
  };
}
function editScores() {
  const m = modal({ title: 'تعديل النقاط', body: st.comps.map((c, i) => `<label class="row" style="gap:8px;margin:6px 0"><b style="flex:1;color:${c.color}">${esc(c.name)}</b><input type="number" data-s="${i}" value="${c.score}" style="width:90px"></label>`).join(''), footer: '<button class="btn primary" id="sc-ok">حفظ</button>' });
  m.el.querySelector('#sc-ok').onclick = () => { const v = [...m.el.querySelectorAll('[data-s]')].map(x => +x.value || 0); m.close(); run('scores', v); };
}

// the actions the host can take (run() sends them from the phone to the display)
const H = {
  act: a => act(a),
  again: () => startGame(st.game),
  pi: () => { st.q.pi = ((st.q.pi || 0) + 1) % (st.q.photos?.length || 1); save(); draw(); },
  tile: (ci, ti) => { if (!st.q.board?.[ci]?.tiles[ti] || st.q.board[ci].tiles[ti].open) return; st.q.sel = [ci, ti]; st.q.shown = false; st.q.left = 45; if (timed()) startQTimer(); save(); draw(); },
  tash: (k, ok) => tashSet(k, ok),
  kaweer: (i, ok) => kaweerSet(i, ok),
  meen: k => meenMark(k),
  pick: k => { if (st.q.picked == null && st.q.opts) ehbedPick(k); },
  fake: (k, v) => { st.q.fakes[k] = v; save(); if (mode === 'display') draw(); },
  photo: k => fetchPhoto(k), crest: i => fetchCrest(i), pics: () => fetchAllPhotos(),
  music: () => { setMusicOn(!musicOn()); draw(); },
  addpt: (i, d) => { if (!st.comps[i]) return; st.comps[i].score += d; sfx(d > 0 ? 'yes' : 'no'); save(); draw(); },
  scores: v => { v.forEach((x, i) => { if (st.comps[i]) st.comps[i].score = x; }); save(); draw(); },
  flag: async f => { const list = (await db.getMeta('qflags')) || []; list.push(f); await db.setMeta('qflags', list); },
};

window.addEventListener('la3eb-points', () => { if (st && !st.over && view?.querySelector('.party')) pointsPanel({ comps: st.comps.map(c => ({ name: c.name, color: c.color, score: c.score })), onAdd: (i, d) => run('addpt', i, d) }); });
