// «ألعاب أكثر» — quick party games for the same three competitors:
// بنك · ريسك · من اللاعب؟ · التشكيلة · مين في التشكيلة · اهبد صح
// Questions live in data/q/*.json. Every question has a «⚠️ بلّغ عن خطأ» button.
import { esc, toast, shuffle } from './util.js?v=202612190945';
import * as db from './db.js?v=202612190945';
import * as G from './game.js?v=202612190945';
import * as repo from './repo.js?v=202612190945';
import * as wd from './wikidata.js?v=202612190945';
import { avatarSrc as avSrc } from './avatar.js?v=202612190945';
import { logoImg, modal, confirmBox, sfx, confetti, fitText, startMusic, stopMusic, musicOn, setMusicOn, SIL, playerImg } from './ui-common.js?v=202612190945';
import { toggleFull, isStandalone } from './ui-game.js?v=202612190945';

export const GAMES = {
  bank: { name: 'بنك', icon: '🏦', desc: 'أسئلة سريعة بالدور. كل إجابة صحيحة ترفع السلسلة ١-٢-٤-٦-٨-١٠، وقل «بنك» قبل ما تغلط عشان تحفظ نقاطك.', file: 'bank' },
  risk: { name: 'ريسك', icon: '⚠️', desc: 'لوحة ٤ فئات × ٤ أسئلة (٥ / ١٠ / ٢٠ / ٤٠). كل متسابق يختار سؤاله.', file: 'risk' },
  kaweer: { name: 'من اللاعب؟', icon: '🕵️', desc: '٥ أدلة تنكشف واحد واحد، ٣٠ ثانية لكل دليل. اللي يغلط يسكت لين الدليل الجاي، واللي يعرف بدري ياخذ نقاط أكثر.', file: 'kaweer' },
  tashkela: { name: 'التشكيلة', icon: '📋', desc: 'تشكيلة مباراة مشهورة ناقص منها لاعبين. صح +١ وخطأ −١.', file: 'lineups' },
  meen: { name: 'مين في الصورة', icon: '👥', desc: 'تشكيلة كاملة. كل واحد بدوره يسمّي لاعب خلال ٣٠ ثانية — اللي يغلط أو يخلص وقته يطلع. كل لاعب صح = نقطة.', file: 'lineups' },
  ehbed: { name: 'اهبد صح', icon: '🎭', desc: 'سؤال رقمي. الباقين يكتبون إجابتين خطأ للتمويه، وصاحب الدور يختار من الثلاث.', file: 'ehbed' },
};
const BANK_CHAIN = [1, 2, 4, 6, 8, 10];
const BANK_SECONDS = 120;
const LENGTHS = { short: 1, normal: 2, long: 3 };

let view, st, timer = null, qcache = {};
const save = () => db.setMeta('partyGame', st);
const comp = i => st.comps[i];
const cur = () => st.turn % st.comps.length;

async function loadQ(file) {
  if (qcache[file]) return qcache[file];
  const r = await fetch(`data/q/${file}.json`, { cache: 'no-cache' });
  if (!r.ok) throw new Error('no data');
  const flags = new Set(((await db.getMeta('qflags')) || []).filter(f => f.hide).map(f => f.id));
  const list = (await r.json()).filter(x => !flags.has(x.id));
  return (qcache[file] = list);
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
  if (!arg) return drawHub();
  const saved = await db.getMeta('partyGame');
  if (arg === 'resume' && saved && !saved.over) { st = saved; if (st.q?.xi) await preparePics(st.q); else await loadPics(); return draw(); }
  if (!GAMES[arg]) return drawHub();
  await startGame(arg);
}
export function unmountParty() { stopTimer(); stopMusic(); if (turnTimer) { clearInterval(turnTimer); turnTimer = null; } }

async function drawHub() {
  const saved = await db.getMeta('partyGame');
  view.innerHTML = `<div class="party-hub">
    <h2>🎮 ألعاب أكثر</h2>
    ${saved && !saved.over ? `<a class="panel resume" href="#party/resume"><div><b>لعبة جارية: ${esc(GAMES[saved.game].name)}</b><div class="muted small">${esc(saved.comps.map(c => `${c.name} ${c.score}`).join(' · '))}</div></div><span class="btn primary sm">استئناف</span></a>` : ''}
    <div class="ph-grid">${Object.entries(GAMES).map(([k, g]) => `<a class="ph-card" href="#party/${k}"><span class="ic">${g.icon}</span><b>${g.name}</b><small>${g.desc}</small></a>`).join('')}</div>
    <div class="ph-len"><span>طول الجمعة:</span>${Object.entries({ short: 'قصيرة', normal: 'الأنسب', long: 'طويلة' }).map(([k, n]) => `<button class="chip ${((saved?.len) || 'normal') === k ? 'on' : ''}" data-len="${k}">${n}</button>`).join('')}</div>
    <p class="muted small">المتسابقين نفسهم اللي في الصفحة الرئيسية. أي معلومة تشوفها غلط، اضغط «⚠️ بلّغ عن خطأ» وتنحفظ في الإعدادات ← قاعدة البيانات.</p></div>`;
  view.querySelectorAll('[data-len]').forEach(b => b.onclick = async () => { await db.setMeta('partyLen', b.dataset.len); view.querySelectorAll('[data-len]').forEach(x => x.classList.toggle('on', x === b)); });
  const len = await db.getMeta('partyLen'); if (len) view.querySelectorAll('[data-len]').forEach(x => x.classList.toggle('on', x.dataset.len === len));
}

async function startGame(game) {
  const setup = (await db.getMeta('setup')) || { names: ['', '', ''], avatars: ['', '', ''] };
  const per = LENGTHS[(await db.getMeta('partyLen')) || 'normal'] || 2;
  st = { game, len: per, over: false, turn: 0, round: 1,
    comps: G.COLORS.map((c, i) => ({ name: (setup.names[i] || '').trim() || `متسابق ${i + 1}`, color: c.hex, avatar: setup.avatars?.[i] || '', score: 0 })),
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
    st.q = { qs, i: 0, chain: 0, banked: 0, left: BANK_SECONDS, shown: false, done: false };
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
  } else if (g === 'meen') {
    const [x] = pick(list.filter(l => l.xi?.length === 11 && l.xi.filter(p => /[A-Za-z]/.test(p.name)).length <= 1)); st.used.push(x.id);
    st.q = { ...x, found: {}, wrong: [0, 0, 0], count: [0, 0, 0], peek: false, left: TURN_SECONDS };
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
  return `<div class="pt-scores">${st.comps.map((c, i) => `<div class="pt-sc ${i === cur() && turnBased() ? 'now' : ''} ${c.score === max && max > 0 ? 'lead' : ''}" style="--c:${c.color}">
    <img src="${esc(avSrc(c.avatar, c.color) || SIL(c.color))}" alt=""><b data-fit="8" data-fit-group="ptn">${esc(c.name)}</b><span class="s">${c.score}</span></div>`).join('')}</div>`;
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
  if (['bank'].includes(st.game) ? st.q.running : !st.q.shown) startMusic(); else stopMusic();
  if ((st.game === 'meen' && !st.q.reveal) || (st.game === 'kaweer' && !st.q.shown)) startTurnTimer();
}

const flagBtn = () => `<button class="pt-flag" data-flag title="بلّغ عن خطأ في هذا السؤال">⚠️ بلّغ عن خطأ</button>`;

// بنك
function bankHTML() {
  const q = st.q, item = q.qs[q.i];
  const nextVal = BANK_CHAIN[Math.min(q.chain, BANK_CHAIN.length - 1)];
  return `<div class="bank-top"><div class="bk-chain">${BANK_CHAIN.map((v, k) => `<span class="${k < q.chain ? 'on' : ''} ${k === q.chain ? 'next' : ''}">${v}</span>`).join('')}</div>
      <div class="bk-time ${q.left <= 15 ? 'low' : ''}">⏱ ${Math.floor(q.left / 60)}:${String(q.left % 60).padStart(2, '0')}</div>
      <div class="bk-bank">🏦 <b>${q.banked}</b><small>محفوظ</small></div></div>
    ${q.done ? `<div class="pt-card done"><p>انتهى دور ${esc(comp(cur()).name)}: حفظ <b>${q.banked}</b> ${q.banked === 1 ? 'نقطة' : 'نقاط'}</p></div>`
      : !q.running ? `<div class="pt-card"><p class="big">دور <b style="color:${comp(cur()).color}">${esc(comp(cur()).name)}</b></p><p class="muted">دقيقتين، وأسئلة ورا بعض. قل «بنك» قبل السؤال عشان تحفظ السلسلة (الحين تسوى ${q.chain ? BANK_CHAIN[q.chain - 1] : 0}).</p></div>`
      : `<div class="pt-card q"><small class="muted">سؤال ${q.i + 1} · الإجابة الصحيحة الجاية تسوى ${nextVal}</small><p class="big" data-fit="14">${esc(item.q)}</p>
        <div class="ans ${q.shown ? 'on' : ''}">${q.shown ? `الجواب: <b>${esc(item.a)}</b>` : 'الجواب مخفي'}</div>${flagBtn()}</div>`}`;
}
// ريسك
function riskHTML() {
  const q = st.q;
  if (q.sel) {
    const t = q.board[q.sel[0]].tiles[q.sel[1]];
    return `<div class="pt-card q"><small class="muted">${esc(q.board[q.sel[0]].cat)} · ${t.pts} نقطة · دور ${esc(comp(cur()).name)}</small><span class="bk-time rk-time ${q.left <= 10 ? 'low' : ''}">⏱ ${q.left ?? 45}</span><p class="big" data-fit="14">${esc(t.q)}</p>
      <div class="ans ${q.shown ? 'on' : ''}">${q.shown ? `الجواب: <b>${esc(t.a)}</b>` : 'الجواب مخفي'}</div>${flagBtn()}</div>`;
  }
  return `<div class="risk-board">${q.board.map((c, ci) => `<div class="rk-col"><div class="rk-cat" data-fit="9">${esc(c.cat)}</div>${c.tiles.map((t, ti) =>
    `<button class="rk-tile ${t.open ? 'open' : ''}" data-tile="${ci},${ti}" ${t.open ? 'disabled' : ''} style="${t.by != null ? `--c:${comp(t.by).color}` : ''}">${t.open ? (t.by != null ? '✓' : '✗') : t.pts}</button>`).join('')}</div>`).join('')}</div>
    <p class="pt-hint">دور <b style="color:${comp(cur()).color}">${esc(comp(cur()).name)}</b>: اختار سؤال</p>`;
}
// من اللاعب؟
function kaweerHTML() {
  const q = st.q, pts = 6 - q.step;
  return `<div class="pt-card clues"><small class="muted">${q.solved != null || q.shown ? '' : `الدليل ${q.step} من 5 · الإجابة الحين تسوى ${pts} · <span class="bk-time tt ${q.left <= 10 ? 'low' : ''}">⏱ ${q.left}</span>`}</small>
    <ol>${q.clues.map((c, k) => `<li class="${k < q.step || q.shown ? 'on' : ''}">${k < q.step || q.shown ? esc(c) : '…'}</li>`).join('')}</ol>
    ${q.shown ? `<div class="ans on">اللاعب: <b>${esc(q.a)}</b>${q.solved != null ? ` — عرفه ${esc(comp(q.solved).name)} (+${q.won})` : ''}</div>` : ''}${flagBtn()}</div>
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
    return `<div class="pl ${h ? 'hid' : ''} ${r ? 'r-' + r : ''}" ${h && !r ? `data-hid="${k}"` : ''}>${face(p, k, vis) || `<span class="shirt">${h ? (r || q.shown ? '' : '؟') : ''}</span>`}<span class="nm">${h && !r && !q.shown ? '؟؟' : esc(p.name)}</span></div>`;
  })}${flagBtn()}</div><p class="pt-hint">دور <b style="color:${comp(cur()).color}">${esc(comp(cur()).name)}</b>: مين الناقصين؟ ${q.shown ? '' : '(المقدم يضغط على اللاعب: صح أو خطأ)'}</p>`;
}
// مين في التشكيلة
function meenHTML() {
  const q = st.q;
  return `<div class="pt-card lineup"><b class="lt">${esc(q.title)} ${q.reveal ? '' : `<span class="bk-time tt ${q.left <= 10 ? 'low' : ''}">⏱ ${q.left}</span>`}</b>${pitch(q.xi, (p, k) => {
    const f = q.found[k];
    return `<div class="pl ${f != null ? 'got' : 'hid'}" style="${f != null ? `--c:${comp(f).color}` : ''}" data-mk="${k}">${face(p, k, f != null || q.reveal) || '<span class="shirt"></span>'}<span class="nm">${f != null || q.reveal ? esc(p.name) : (q.peek ? `<i>${esc(p.name)}</i>` : '؟')}</span></div>`;
  })}${flagBtn()}</div>
  <p class="pt-hint">${st.comps.map((c, i) => `<span style="color:${c.color}">${esc(c.name)}: ${q.count[i]} ✓${q.wrong[i] ? ' ❌ طلع' : ''}</span>`).join(' · ')}</p>`;
}
// اهبد صح
function ehbedHTML() {
  const q = st.q, me = cur();
  if (!q.opts) return `<div class="pt-card q"><small class="muted">سؤال لـ ${esc(comp(me).name)}</small><p class="big" data-fit="14">${esc(q.q)}</p>
    <div class="eh-fakes"><p class="muted">الباقين يكتبون إجابتين خطأ تشبه الصح (بدون ما يشوفها ${esc(comp(me).name)}):</p>
    <input id="f0" placeholder="إجابة خطأ ١" value="${esc(q.fakes[0])}"><input id="f1" placeholder="إجابة خطأ ٢" value="${esc(q.fakes[1])}"></div>${flagBtn()}</div>`;
  return `<div class="pt-card q"><small class="muted">${esc(comp(me).name)} يختار</small><p class="big" data-fit="14">${esc(q.q)}</p>
    <div class="eh-opts">${q.opts.map((o, k) => `<button class="btn big ${q.picked != null ? (o.real ? 'ok' : k === q.picked ? 'bad' : '') : ''}" data-opt="${k}" ${q.picked != null ? 'disabled' : ''}>${esc(o.t)}</button>`).join('')}</div>
    ${q.picked != null ? `<div class="ans on">الإجابة الصحيحة: <b>${esc(q.a)}</b>${q.note ? `<small> — ${esc(q.note)}</small>` : ''}</div>` : ''}${flagBtn()}</div>`;
}

function drawEnd() {
  const rk = st.comps.map((c, i) => ({ ...c, i })).sort((a, b) => b.score - a.score);
  view.innerHTML = `<div class="party end"><h2>🏆 النتيجة — ${esc(GAMES[st.game].name)}</h2><div class="pt-podium">${rk.map((c, k) => `<div class="pp" style="--c:${c.color}"><span class="rk">${k + 1}</span><img src="${esc(avSrc(c.avatar, c.color) || SIL(c.color))}" alt=""><b>${esc(c.name)}</b><span class="s">${c.score}</span></div>`).join('')}</div>
    <div class="row" style="justify-content:center"><a class="btn" href="#party">ألعاب ثانية</a><button class="btn primary" id="again">العب مرة ثانية</button></div></div>`;
  view.querySelector('#again').onclick = () => startGame(st.game);
  stopMusic();
}

// ---------- dock & actions ----------
function drawDock() {
  const d = document.getElementById('pdock'); if (!d) return;
  const q = st.q, g = st.game;
  let hint = '', b = '';
  if (g === 'bank') {
    if (q.done) b = `<button class="btn primary" data-a="next">التالي</button>`;
    else if (!q.running) b = `<button class="btn primary" data-a="go">ابدأ الدقيقتين ⏱</button>`;
    else b = `<button class="btn" data-a="peek">👁 الجواب</button><button class="btn warn" data-a="bank" ${q.chain ? '' : 'disabled'}>🏦 بنك</button><button class="btn danger" data-a="no">✗</button><button class="btn primary" data-a="yes">✓</button>`;
  } else if (g === 'risk') {
    if (q.sel) b = `<button class="btn" data-a="peek">👁 الجواب</button><button class="btn" data-a="time">⏱ +٣٠ ثانية</button><button class="btn danger" data-a="no">✗</button><button class="btn primary" data-a="yes">✓</button>`;
    else hint = 'اختاروا من اللوحة';
  } else if (g === 'kaweer') {
    if (q.shown) b = `<button class="btn primary" data-a="next">التالي</button>`;
    else b = `${q.step < 5 ? '<button class="btn" data-a="clue">الدليل التالي</button>' : '<button class="btn" data-a="reveal">كشف الجواب</button>'}${st.comps.map((c, i) => `<button class="btn" style="border-color:${c.color}" data-who="${i}" ${q.out.includes(i) ? 'disabled' : ''}>${esc(c.name)} جاوب</button>`).join('')}`;
  } else if (g === 'tashkela') {
    b = q.shown || Object.keys(q.res).length === 2 ? `<button class="btn primary" data-a="next">التالي</button>` : `<button class="btn" data-a="reveal">كشف</button>`;
    hint = q.shown ? '' : 'اضغط على «؟؟» لما يجاوب';
  } else if (g === 'meen') {
    b = q.reveal ? `<button class="btn primary" data-a="next">التالي</button>` : `<button class="btn" data-a="peek">${q.peek ? '🙈 إخفاء' : '👁 للمقدم'}</button><button class="btn danger" data-a="wrong">✗ ${esc(comp(cur()).name)} غلط / ما جاوب</button><button class="btn" data-a="reveal">كشف الكل</button>`;
    hint = q.reveal ? '' : `دور ${comp(cur()).name}: يسمّي لاعب — اضغط عليه لو صح`;
  } else if (g === 'ehbed') {
    if (!q.opts) b = `<button class="btn primary" data-a="opts">عرض الخيارات الثلاثة</button>`;
    else if (q.picked != null) b = `<button class="btn primary" data-a="next">التالي</button>`;
  }
  d.innerHTML = `<div class="in"><button class="btn sm ghost" data-a="menu" aria-label="لوحة التحكم">☰</button>${isStandalone() ? '' : '<button class="btn sm ghost" data-a="fs" aria-label="ملء الشاشة">⛶</button>'}<span class="hint" data-fit="9">${esc(hint)}</span>${b}</div>`;
  d.querySelectorAll('[data-a]').forEach(x => x.onclick = () => act(x.dataset.a));
  d.querySelectorAll('[data-who]').forEach(x => x.onclick = () => kaweerWho(+x.dataset.who));
  fitText(d);
}

function wire() {
  view.querySelectorAll('[data-flag]').forEach(b => b.onclick = flagQuestion);
  view.querySelectorAll('[data-ph]').forEach(b => b.onclick = e => { e.stopPropagation(); fetchPhoto(+b.dataset.ph); });
  view.querySelectorAll('[data-crest]').forEach(b => b.onclick = () => fetchCrest(+b.dataset.crest));
  view.querySelectorAll('[data-tile]').forEach(b => b.onclick = () => { st.q.sel = b.dataset.tile.split(',').map(Number); st.q.shown = false; st.q.left = 45; startQTimer(); save(); draw(); });
  view.querySelectorAll('[data-hid]').forEach(b => b.onclick = () => tashMark(+b.dataset.hid));
  view.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => meenMark(+b.dataset.mk));
  view.querySelectorAll('[data-opt]').forEach(b => b.onclick = () => ehbedPick(+b.dataset.opt));
  ['f0', 'f1'].forEach((id, k) => { const el = view.querySelector('#' + id); if (el) el.oninput = () => { st.q.fakes[k] = el.value; save(); }; });
}

async function act(a) {
  const q = st.q, g = st.game;
  if (a === 'menu') return menu();
  if (a === 'fs') return toggleFull();
  if (a === 'next') return nextTurn();
  if (a === 'peek') { if (g === 'meen') q.peek = !q.peek; else q.shown = !q.shown; save(); return draw(); }
  if (g === 'bank') {
    if (a === 'go') { q.running = true; startBankTimer(); }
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
    if (a === 'clue') { q.step++; q.out = []; q.left = TURN_SECONDS; sfx('pick'); }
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
    q.left--; if (q.left <= 0) { q.left = 0; sfx('no'); return bankEnd(); }
    const t = view.querySelector('.bk-time'); if (t) { t.textContent = `⏱ ${Math.floor(q.left / 60)}:${String(q.left % 60).padStart(2, '0')}`; t.classList.toggle('low', q.left <= 15); }
    if (q.left % 10 === 0) save();
  }, 1000);
}
const TURN_SECONDS = 30;
let turnTimer = null;
function startTurnTimer() {
  if (turnTimer) return;
  turnTimer = setInterval(() => {
    const q = st.q, g = st.game;
    if (!q || !view || !(g === 'meen' && !q.reveal || g === 'kaweer' && !q.shown) || document.querySelector('.modal')) { if (!q || (g !== 'meen' && g !== 'kaweer')) { clearInterval(turnTimer); turnTimer = null; } return; }
    q.left = Math.max(0, (q.left ?? TURN_SECONDS) - 1);
    const t = view.querySelector('.tt'); if (t) { t.textContent = `⏱ ${q.left}`; t.classList.toggle('low', q.left <= 10); }
    if (q.left === 0) {
      if (g === 'meen') meenOut();
      else { sfx('no'); toast('خلص وقت الدليل ⏱ — الدليل التالي', 'bad'); if (q.step < 5) { q.step++; q.out = []; q.left = TURN_SECONDS; } else q.shown = true; save(); draw(); }
    }
  }, 1000);
}
function startQTimer() {
  stopTimer();
  timer = setInterval(() => {
    const q = st.q; if (!q || st.game !== 'risk' || !q.sel) return stopTimer();
    q.left = Math.max(0, (q.left || 0) - 1);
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
  const q = st.q;
  confirmBox(`${comp(i).name} قال الجواب صح؟`, { ok: '✓ صح', cancel: '✗ غلط' }).then(ok => {
    if (ok) { q.won = 6 - q.step; comp(i).score += q.won; q.solved = i; q.shown = true; sfx('yes'); }
    else { q.out.push(i); sfx('no'); if (q.out.length >= st.comps.length && q.step < 5) { q.step++; q.out = []; } else if (q.out.length >= st.comps.length) q.shown = true; }
    save(); draw();
  });
}
// التشكيلة
function tashMark(k) {
  confirmBox(`${comp(cur()).name} جاب «${st.q.xi[k].name}»؟`, { ok: '✓ صح', cancel: '✗ غلط' }).then(ok => {
    st.q.res[k] = ok ? 'ok' : 'bad'; comp(cur()).score += ok ? 1 : -1; sfx(ok ? 'yes' : 'no'); save(); draw();
  });
}
// مين في التشكيلة
function meenMark(k) {
  const q = st.q; if (q.reveal || q.found[k] != null) return;
  q.found[k] = cur(); q.count[cur()]++; comp(cur()).score++; sfx('yes'); st.turn++; skipOut(); q.left = TURN_SECONDS;
  if (Object.keys(q.found).length >= 11) { q.reveal = true; settleMeen(); }
  save(); draw();
}
function skipOut() { const q = st.q; let n = 0; while (q.wrong[cur()] >= 1 && n++ < 3) st.turn++; if (q.wrong.every(w => w >= 1)) { q.reveal = true; settleMeen(); } }
function meenOut() { const q = st.q; q.wrong[cur()] = 1; sfx('no'); toast(`${comp(cur()).name} طلع ❌`, 'bad'); st.turn++; skipOut(); q.left = TURN_SECONDS; save(); draw(); }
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
    const list = (await db.getMeta('qflags')) || [];
    list.push({ id: it.id, game: st.game, q: it.q || it.title || (it.clues || [])[0] || '', a: it.a || '', note: m.el.querySelector('#fl-note').value.trim(), hide: m.el.querySelector('#fl-hide').checked, at: new Date().toISOString() });
    await db.setMeta('qflags', list); m.close(); toast('انحفظ البلاغ — تلقاه في الإعدادات ← قاعدة البيانات');
  };
}

function menu() {
  const m = modal({ title: 'لوحة التحكم', body: `<div class="ctl-grid">
    <button class="btn" data-m="fs">⛶ ملء الشاشة</button>
    <button class="btn" data-m="music">${musicOn() ? '🔇 اقفل الموسيقى' : '🎵 شغّل الموسيقى'}</button>
    <button class="btn" data-m="skip">⏭ سؤال ثاني</button>
    <button class="btn" data-m="flag">⚠️ بلّغ عن خطأ</button>${st.q?.xi ? '<button class="btn" data-m="pics">📷 جيب الصور الناقصة</button>' : ''}</div>
    <div class="row" style="margin-top:10px"><button class="btn" data-m="score">تعديل النقاط</button><button class="btn" data-m="end">إنهاء وعرض النتيجة</button><a class="btn ghost" href="#party">ألعاب ثانية</a></div>
    <p class="muted small" style="margin-top:10px">${esc(GAMES[st.game].desc)}</p>` });
  m.body.onclick = async e => {
    const b = e.target.closest('[data-m]'); if (!b) return; m.close();
    const a = b.dataset.m;
    if (a === 'fs') toggleFull();
    if (a === 'pics') fetchAllPhotos();
    if (a === 'music') { setMusicOn(!musicOn()); draw(); }
    if (a === 'skip') { stopTimer(); await newTurn(); }
    if (a === 'flag') flagQuestion();
    if (a === 'end') { if (await confirmBox('إنهاء اللعبة وعرض النتيجة؟')) finish(); }
    if (a === 'score') editScores();
  };
}
function editScores() {
  const m = modal({ title: 'تعديل النقاط', body: st.comps.map((c, i) => `<label class="row" style="gap:8px;margin:6px 0"><b style="flex:1;color:${c.color}">${esc(c.name)}</b><input type="number" data-s="${i}" value="${c.score}" style="width:90px"></label>`).join(''), footer: '<button class="btn primary" id="sc-ok">حفظ</button>' });
  m.el.querySelector('#sc-ok').onclick = () => { m.el.querySelectorAll('[data-s]').forEach(x => { st.comps[+x.dataset.s].score = +x.value || 0; }); m.close(); save(); draw(); };
}
