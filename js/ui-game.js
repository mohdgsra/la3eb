// The game screen (follows the reference video) and the final results screen.
import { esc, toast, shuffle, timed } from './util.js?v=202612191906';
import * as G from './game.js?v=202612191906';
import * as repo from './repo.js?v=202612191906';
import * as db from './db.js?v=202612191906';
import { PRESET_CLUBS } from './clubs.js?v=202612191906';
import { pickPlayer, pickClub } from './ui-pickers.js?v=202612191906';
import * as room from './room.js?v=202612191906';
import { avatarSrc as avSrc } from './avatar.js?v=202612191906';
import { pointsPanel, setSoundSink, modal, confirmBox, playerImg, logoImg, SIL, sfx, confetti, ICON, preloadSounds, fitText, stopSounds, startMusic, stopMusic, musicOn, setMusicOn } from './ui-common.js?v=202612191906';

let ctx, game, lastTotals = null, busy = false;

// ---------- display screen: this device shows the game, the host plays it from his phone ----------
// The phone runs the full game and sends the whole state after every change; the screen only draws it.
let scr = null;   // { mode: 'display' | 'remote', r, code, kind, down, up, ping }
const viewer = () => scr?.mode === 'display' && scr.joined;
function scrPush() {
  if (!scr || !game || scr.applying || !(scr.mode === 'remote' ? scr.ready : scr.joined)) return;
  const j = JSON.stringify(game); if (j === scr.last) return; scr.last = j;
  scr.r.pub(scr.mode === 'remote' ? scr.up : scr.down, { t: 'game', g: game });
}
// a change made on the other device: take it, without sending it back
async function scrApply(g) {
  const j = JSON.stringify(g); if (j === scr.last) return; scr.last = j;
  game = g; ctx.setGame?.(game); await ctx.save(game);
  if (game.status === 'finished') { location.hash = '#results'; return; }
  if (document.getElementById('game')) { scr.applying = true; try { draw(); showPaused(); } finally { scr.applying = false; scr.last = JSON.stringify(game); } }
}
async function openScreen() {
  try {
    if (!scr) {
      toast('جاري تجهيز شاشة العرض…');
      await room.loadLibs();
      const code = String(10000 + Math.floor(Math.random() * 90000));
      const r = await room.relay();
      scr = { mode: 'display', r, code, kind: r.kind, down: room.T(code) + '-gd', up: room.T(code) + '-gu' };
      await r.sub(scr.up, async m => {
        if (!m || scr?.mode !== 'display') return;
        if (m.t === 'sfx') { sfx(m.k); return; }
        if (m.t === 'hello') { scr.last = JSON.stringify(game); r.pub(scr.down, { t: 'game', g: game }); return; }
        if (m.t === 'game' && m.g) {
          if (!scr.joined) { scr.joined = true; stopTBTimer(); document.body.classList.add('g-display'); document.querySelector('.modal .x')?.click(); toast('📱 الجوال متصل — تقدر تتحكم من الجوال أو من هنا'); }
          await scrApply(m.g);
        }
      });
    }
    const url = location.href.split('#')[0].split('?')[0] + `#game/r-${scr.code}${scr.kind === 'n' ? '-n' : ''}`;
    modal({ title: '📺 شاشة عرض', body: `<div class="invite"><div class="qr">${room.qrSVG(url, 230)}</div><div class="code">${scr.code}</div>
      <p class="muted small">صوّر الباركود بجوال المقدم: تقدر تتحكم من الجوال أو من هالشاشة، وأي شي تسويه يطلع في الجهازين. أجوبة المتسابقين ما تطلع أسماؤها على الشاشة إلا لما تكشفها (تشوفها في الجوال).</p></div>` });
  } catch { toast('تعذّر فتح شاشة العرض — تأكد من الإنترنت', 'bad'); }
}
function closeScreen() {
  try { scr?.r.end(); } catch {}
  clearInterval(scr?.ping); scr = null; document.body.classList.remove('g-display', 'g-remote'); draw();
}
async function mountRemoteGame(view, code) {
  document.body.classList.add('in-game', 'g-remote');
  view.innerHTML = `<div class="party-loading"><span class="spinner"></span> جاري الاتصال بشاشة العرض ${esc(code.split('-')[0])}…</div>`;
  try {
    await room.loadLibs();
    const [c, kind] = code.split('-');
    const r = await room.relay(kind || 'm');
    scr = { mode: 'remote', r, code: c, down: room.T(c) + '-gd', up: room.T(c) + '-gu' };
    setSoundSink(k => scr?.r.pub(scr.up, { t: 'sfx', k }));
    const base = ctx;
    ctx = { ...base, save: async g => { await base.save(g); scrPush(); } };
    await r.sub(scr.down, async m => {
      if (!m || scr?.mode !== 'remote' || m.t !== 'game' || !m.g) return;
      if (scr.ready) return scrApply(m.g);
      scr.ready = true; clearInterval(scr.ping); scr.last = JSON.stringify(m.g);
      game = m.g; base.setGame(game); await base.save(game);
      if (game.status === 'finished') { location.hash = '#results'; return; }
      toast('✓ متصل — انته تتحكم باللعبة، والشاشة تعرضها');
      startGameView(view);
      scrPush();
    });
    const hello = () => scr?.r.pub(scr.up, { t: 'hello' });
    hello(); scr.ping = setInterval(hello, 3000);
    setTimeout(() => { if (scr?.mode === 'remote' && !scr.ready) view.innerHTML = `<div class="party-loading">ما قدرت أوصل لشاشة العرض. تأكد إن الشاشة مفتوحة على «📺 شاشة عرض» وإن الجوال متصل بالإنترنت، وصوّر الباركود مرة ثانية. <a class="btn" href="#home">رجوع</a></div>`; }, 15000);
  } catch { view.innerHTML = `<div class="party-loading">تعذّر الاتصال — تأكد من الإنترنت. <a class="btn" href="#home">رجوع</a></div>`; }
}

export function mountGame(view, c, arg) {
  ctx = c;
  if (arg && /^r-\d{5}/.test(arg)) return mountRemoteGame(view, arg.slice(2));
  if (scr?.mode === 'remote') { setSoundSink(null); const s = scr; scr = null; clearInterval(s.ping); try { s.r.end(); } catch {} document.body.classList.remove('g-remote'); }
  game = ctx.getGame();
  if (!game) { location.hash = '#home'; return; }
  if (game.status === 'finished') { location.hash = '#results'; return; }
  document.body.classList.add('in-game');
  lastTotals = G.totals(game).map(t => t.score);
  startGameView(view);
}
function startGameView(view) {
  document.body.classList.add('in-game');
  lastTotals = G.totals(game).map(t => t.score);
  view.innerHTML = `<div class="game" id="game"></div><div class="dock" id="dock"></div>`;
  preloadSounds();
  draw();
  if (viewer()) { if (game.tiebreak && !game.tiebreak.done) tbRun(); return; }
  if (game.tiebreak && !game.tiebreak.done) { tbRun(); tbPrefetch(); } else autoPrompt();
}
export function unmountGame() {
  if (scr?.mode === 'remote') { setSoundSink(null); const s = scr; scr = null; clearInterval(s.ping); setTimeout(() => { try { s.r.end(); } catch {} }, 2000); document.body.classList.remove('g-remote'); }
  document.body.classList.remove('in-game'); stopSounds(); stopMusic(); stopTBTimer(); document.querySelector('.paused')?.remove(); }

const comp = i => game.competitors[i];
const save = () => { const p = ctx.save(game); scrPush(); return p; };
const R = () => G.current(game);

function avatarSrc(c) { return avSrc(c.avatar, c.color) || SIL(c.color); }

function scoreboardHTML() {
  const t = G.totals(game);
  const max = Math.max(...t.map(x => x.score));
  return `<div class="scoreboard" style="--cols:${G.colsFor(game.competitors.length)}">${game.competitors.map((c, i) => `
    <div class="sb ${t[i].score === max && max > 0 ? 'lead' : ''}" style="--c:${c.color}" data-sb="${i}">
      <div class="top"><span class="sc">${t[i].score}</span><span class="st" title="إجابات صحيحة / خاطئة"><span style="color:var(--neon)">✓${t[i].correct}</span> <span style="color:#ff8a95">✗${t[i].wrong}</span></span>${ICON.crown}</div>
      <div class="pic"><img class="ph ${c.avatar ? (c.avatar.startsWith('gen:') ? 'gen' : '') : 'sil'}" src="${esc(avatarSrc(c))}" alt=""></div>
      <div class="lbl"><span class="nm" data-fit="9" data-fit-group="sbn">${esc(c.name)}</span></div>
    </div>`).join('')}</div>`;
}

function roundNoHTML(r) {
  return `<div class="round-no"><small>الجولة</small><b>${r.n}</b><span class="of">من ${game.totalRounds}</span></div>`;
}

function clubsBoard(r) {
  return `<div class="board">${roundNoHTML(r)}<div class="slots">${r.clubs.map((s, i) => {
    const c = comp(s.by);
    if (!s.club) return `<button class="slot" style="--c:${c.color}" data-slot="${i}" aria-label="اختيار ${esc(c.name)}"><span class="by" data-fit="7" data-fit-group="by"><b>${s.slot}</b> ${game.randomClubs ? 'عشوائي 🎲' : `<span class="w">دور </span>${esc(c.name)}`}</span><span class="lg"><span class="q">?</span></span><span class="cn muted" data-fit="8" data-fit-group="cn">اضغط للاختيار</span></button>`;
    return `<button class="slot filled" style="--c:${c.color}" data-slot="${i}"><span class="by" data-fit="7" data-fit-group="by"><b>${s.slot}</b> ${s.random ? 'عشوائي 🎲' : `<span class="w">اختيار </span>${esc(c.name)}`}</span><span class="lg">${logoImg(s.club, 128)}</span><span class="cn" data-fit="8" data-fit-group="cn">${esc(s.club.ar || s.club.en)}</span></button>`;
  }).join('')}</div></div>`;
}

function promptBoard(r) {
  let inner;
  if (r.type === 'club') {
    inner = r.club ? `<div class="prompt-card" data-prompt>${logoImg(r.club, 110, 'logo')}<div><small class="muted">اذكروا لاعباً لعب لـ</small><b data-fit="12">${esc(r.club.ar || r.club.en)}</b><span class="muted small">${esc(r.club.country || '')}</span></div></div>`
      : `<div class="prompt-card empty" data-prompt>${busy ? '<span class="spinner"></span>&nbsp; جاري اختيار نادٍ…' : 'اضغط لاختيار النادي'}</div>`;
  } else {
    inner = r.player ? `<div class="prompt-card" data-prompt>${playerImg(r.player.image, r.player.nameAr)}<div><small class="muted">${r.legend ? 'أسطورة · ' : ''}اذكروا نادياً لعب له</small><b data-fit="12">${esc(r.player.nameAr || r.player.nameEn)}</b><bdi class="muted small">${esc(r.player.nameEn || '')}</bdi></div></div>`
      : `<div class="prompt-card empty" data-prompt>${busy ? '<span class="spinner"></span>&nbsp; جاري اختيار لاعب موثّق…' : 'اضغط لاختيار اللاعب (بحث بالعربي أو الإنجليزي)'}</div>`;
  }
  return `<div class="board">${roundNoHTML(r)}${inner}</div>`;
}

function cellHTML(check, revealed, label) {
  if (!check) return `<div class="cell"><span class="dot"></span></div>`;
  if (!revealed) return `<div class="cell"><span class="dot" style="border-color:#5c7a66;background:#2d4a37"></span></div>`;
  const k = check.result === 'yes' ? 'yes' : check.result === 'no' ? 'no' : 'unc';
  const inner = k === 'yes' ? ICON.yes : k === 'no' ? ICON.no : '؟';
  return `<div class="cell ${k}" title="${esc(check.reason || '')}"><span class="mark" style="animation-delay:${check.delay || 0}ms">${inner}</span>${label ? `<span class="clabel" data-fit="7">${esc(label)}</span>` : ''}</div>`;
}

function answersHTML(r) {
  return `<div class="answers">${r.answers.map((a, i) => {
    const c = comp(a.comp);
    if (r.type === 'clubs3') {
      const has = !!a.player || a.skip;
      const yes = a.checks.filter(x => x.result === 'yes').length;
      const treble = a.revealed && yes === 3;
      const unc = a.revealed ? a.checks.map((x, k) => x.result === 'uncertain' ? k : -1).filter(k => k >= 0) : [];
      return `<div class="ans ${has ? 'has' : ''} ${a.revealed ? 'done' : ''} ${treble ? 'treble' : ''}" style="--c:${c.color}" data-ans="${i}" role="button" tabindex="0">
        <div class="who"><div class="pimg">${playerImg((a.revealed || !viewer()) && a.player?.image || avatarSrc(c), (a.revealed || !viewer()) && a.player?.nameAr || '')}${a.revealed ? `<span class="pts">${G.points(game, r, a)}</span>` : ''}</div>
          <div class="meta"><small>${esc(c.name)}${treble ? ' <span class="tagT">ثلاثية!</span>' : has && !a.revealed ? ' <span class="ready">جاهز للكشف</span>' : ''}</small><b data-fit="8" data-fit-group="an">${a.skip ? 'لم يُجب' : esc(a.player && (a.revealed || !viewer()) ? (a.player.nameAr || a.player.nameEn) : '؟')}</b></div></div>
        <div class="cells">${[0, 1, 2].map(k => cellHTML(has && !a.skip ? (a.checks[k] || null) : (a.skip && a.revealed ? { result: 'no', reason: 'لم يُجب' } : null), a.revealed)).join('')}</div>
      </div>${unc.map(k => decideHTML(i, k, r.clubs[k].club, a.checks[k])).join('')}`;
    }
    const has = r.type === 'club' ? !!a.player || a.skip : !!a.club || a.skip;
    const hide = viewer() && !a.revealed;
    const label = hide ? (a.skip ? 'لم يُجب' : '؟') : r.type === 'club' ? (a.player ? (a.player.nameAr || a.player.nameEn) : a.skip ? 'لم يُجب' : '؟') : (a.club ? (a.club.ar || a.club.en) : a.skip ? 'لم يُجب' : '؟');
    const img = hide ? playerImg(avatarSrc(c), '') : r.type === 'club' ? playerImg(a.player?.image || avatarSrc(c), '') : (a.club ? logoImg(a.club, 58) : playerImg(avatarSrc(c), ''));
    const check = has ? { result: a.skip ? 'no' : a.result, reason: a.reason } : null;
    return `<div class="ans ${has ? 'has' : ''} ${a.revealed ? 'done' : ''}" style="--c:${c.color};--n:1" data-ans="${i}" role="button" tabindex="0">
      <div class="who"><div class="pimg">${img}${a.revealed ? `<span class="pts">${G.points(game, r, a)}</span>` : ''}</div><div class="meta"><small>${esc(c.name)}${has && !a.revealed ? ' <span class="ready">جاهز للكشف</span>' : ''}</small><b data-fit="8" data-fit-group="an">${esc(label)}</b></div></div>
      <div class="cells">${cellHTML(check, a.revealed, a.revealed ? (a.reason || '') : '')}</div>
    </div>${a.revealed && a.result === 'uncertain' ? decideHTML(i, -1, r.type === 'club' ? r.club : a.club, a) : ''}`;
  }).join('')}</div>`;
}

function decideHTML(ai, k, club, check) {
  const src = check.sourceUrl ? ` · <a href="${esc(check.sourceUrl)}" target="_blank" rel="noopener">المصدر</a>` : '';
  return `<div class="decide" data-decide="${ai}" data-k="${k}"><span class="badge warn">غير موثّق: ${esc(club?.ar || '')}</span><span class="muted">${esc(check.reason || '')}${src}</span>
    <button class="btn sm" data-v="yes">✓ احسبها صحيحة</button><button class="btn sm danger" data-v="no">✗ احسبها خطأ</button></div>`;
}

function bannerHTML(r) {
  const o = G.roundOutcome(game, r);
  if (!o) return '';
  if (o.kind === 'none') return `<span class="banner soft">لا نقاط في الجولة ${r.n}</span>`;
  const names = o.comps.map(i => comp(i).name);
  return o.kind === 'tie' ? `<span class="banner">تعادل في الجولة ${r.n}: ${esc(names.join(' و '))}</span>` : `<span class="banner">الجولة ${r.n} لـ ${esc(names[0])}</span>`;
}

function draw() {
  if (game.tiebreak && !game.tiebreak.done) return drawTB();
  const r = R();
  const el = document.getElementById('game'); if (!el) return;
  el.classList.toggle('auction', r.type === 'auction');
  el.innerHTML = scoreboardHTML() + (r.type === 'auction' ? auctionBoard(r) + auctionPanel(r) : (r.type === 'clubs3' ? clubsBoard(r) : promptBoard(r)) + answersHTML(r));
  drawDock();
  // background music while the competitors are thinking (question ready, answers not all in)
  const ready = r.type === 'auction' ? ['bid', 'answer'].includes(r.phase) : r.type === 'clubs3' ? r.clubs.every(x => x.club) : r.type === 'club' ? !!r.club : !!r.player;
  if (ready && !game.paused && (r.type === 'auction' || r.answers.some(a => !(a.player || a.club || a.skip)))) startMusic(); else stopMusic();
  if (r.type === 'auction') el.querySelector('[data-adec]') && (el.querySelector('[data-adec]').onclick = e => { const b = e.target.closest('[data-v]'); if (b) aucDecide(b.dataset.v); });
  wire(el);
  fitText(el);
  el.querySelectorAll('img').forEach(im => im.complete || im.addEventListener('load', () => fitText(el), { once: true }));
  // score gain bubbles
  const t = G.totals(game).map(x => x.score);
  if (lastTotals) t.forEach((v, i) => { const d = v - lastTotals[i]; if (d) { const sb = el.querySelector(`[data-sb="${i}"]`); sb?.insertAdjacentHTML('beforeend', `<span class="gain">${d > 0 ? '+' : ''}${d}</span>`); } });
  lastTotals = t;
  syncPhones();
  scrPush();
  let off = document.getElementById('g-scr-off');
  if (viewer() && !off) { document.getElementById('dock')?.insertAdjacentHTML('afterend', '<button class="btn sm g-scr-off" id="g-scr-off">✕ إيقاف شاشة العرض</button>'); off = document.getElementById('g-scr-off'); }
  if (off) { off.hidden = !viewer(); off.onclick = closeScreen; }
}

function nextHint(r) {
  if (r.type === 'auction') {
    const last = game.round >= game.totalRounds;
    return { text: last ? 'انتهت الجولة الأخيرة' : 'انتهت الجولة', act: nextRound, label: last ? 'النتيجة النهائية' : 'الجولة التالية', primary: true };
  }
  if (r.type === 'clubs3') {
    const s = r.clubs.findIndex(x => !x.club);
    if (s >= 0) return game.randomClubs
      ? { text: 'الأندية تُختار عشوائياً لهذه الجولة', act: () => randomClubs(), label: '🎲 أندية عشوائية', primary: true, pick: () => onSlot(s) }
      : { text: `دور ${comp(r.clubs[s].by).name}: اختر النادي رقم ${s + 1}`, act: () => onSlot(s), label: 'اختيار نادٍ', rnd: true };
  } else if (r.type === 'club' ? !r.club : !r.player) {
    return { text: r.type === 'club' ? 'اختر النادي لهذه الجولة' : 'اختر اللاعب لهذه الجولة', act: onPrompt, label: 'اختيار' };
  }
  const a = r.answers.findIndex(x => !(x.player || x.club || x.skip));
  if (a >= 0) return { text: `دور ${comp(r.answers[a].comp).name}: ${r.type === 'player' ? 'اكتب النادي الذي ذكره' : 'اكتب اسم اللاعب الذي ذكره'}`, act: () => onAnswer(a), label: r.type === 'player' ? 'إدخال النادي' : 'إدخال اللاعب' };
  const h = r.answers.findIndex(x => !x.revealed);
  if (h >= 0) return { text: 'كل الإجابات جاهزة — اكشفها واحدة واحدة أو كلها', act: () => reveal(h), label: 'كشف التالي', all: true };
  if (!G.isRoundComplete(r)) return { text: 'يوجد نادٍ غير موثّق — قرّر صحيح أو خطأ بعد مراجعة المصدر', act: null };
  const last = game.round >= game.totalRounds;
  return { text: last ? 'انتهت الجولة الأخيرة' : 'انتهت الجولة', act: nextRound, label: last ? 'النتيجة النهائية' : 'الجولة التالية', primary: true };
}

function drawDock() {
  const r = R();
  const d = document.getElementById('dock'); if (!d) return;
  if (r.type === 'auction' && r.phase !== 'done') return aucDock(d, r);
  const h = nextHint(r);
  const out = bannerHTML(r);
  d.innerHTML = `<div class="in"><button class="btn sm ghost" id="g-menu" aria-label="قائمة المقدم">☰</button><button class="btn sm ghost" id="g-inv" aria-label="ادعُ المتسابقين بالجوال" title="ادعُ المتسابقين بالجوال">📲</button>${isStandalone() ? '' : `<button class="btn sm ghost" id="g-fs" aria-label="ملء الشاشة" title="ملء الشاشة">⛶</button>`}${out ? `<span class="hint" data-fit="9">${out}</span>` : `<span class="hint" data-fit="9">${esc(h.text)}</span>`}
    ${h.all ? '<button class="btn sm" id="g-all">كشف الكل</button>' : ''}${h.rnd ? '<button class="btn sm" id="g-rnd" title="اختيار الأندية الثلاثة عشوائياً">🎲 عشوائي</button>' : ''}${h.act ? `<button class="btn ${h.primary ? 'primary' : ''}" id="g-act">${esc(h.label)}</button>` : ''}</div>`;
  d.querySelector('#g-menu').onclick = menu;
  d.querySelector('#g-inv') && (d.querySelector('#g-inv').onclick = invitePhones);
  d.querySelector('#g-fs') && (d.querySelector('#g-fs').onclick = toggleFull);
  fitText(d);
  d.querySelector('#g-act') && (d.querySelector('#g-act').onclick = h.act);
  d.querySelector('#g-all') && (d.querySelector('#g-all').onclick = revealAll);
  d.querySelector('#g-rnd') && (d.querySelector('#g-rnd').onclick = () => randomClubs());
}

function wire(el) {
  el.querySelectorAll('[data-slot]').forEach(b => b.onclick = () => onSlot(+b.dataset.slot));
  el.querySelectorAll('[data-ans]').forEach(b => { b.onclick = () => onAnswer(+b.dataset.ans); b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAnswer(+b.dataset.ans); } }; });
  el.querySelector('[data-prompt]') && (el.querySelector('[data-prompt]').onclick = onPrompt);
  el.querySelectorAll('[data-decide]').forEach(d => d.onclick = e => { const b = e.target.closest('[data-v]'); if (b) decide(+d.dataset.decide, +d.dataset.k, b.dataset.v); });
}

// ---------- actions ----------
function roundLocked(r) { return r.answers.some(a => a.revealed); }

async function onSlot(i) {
  const r = R(); if (r.type !== 'clubs3') return;
  if (roundLocked(r)) return toast('لا يمكن تغيير الأندية بعد كشف الإجابات');
  const s = r.clubs[i];
  const disabled = new Set(r.clubs.filter((x, k) => k !== i && x.club).map(x => x.club.id));
  const club = await pickClub({ title: `اختيار ${comp(s.by).name} – النادي ${s.slot}`, disabled });
  if (!club) return;
  s.club = { id: club.id, ar: club.ar, en: club.en, logo: club.customLogo || club.logo || '', country: club.country || '' };
  delete s.random;
  sfx('pick');
  // re-check answers already entered
  for (const a of r.answers) if (a.player) await computeChecks(r, a);
  save(); draw();
}

async function computeChecks(r, a) {
  const p = await repo.getPlayer(a.player.id);
  a.checks = r.clubs.map(s => {
    if (!s.club) return null;
    const c = repo.checkPlayerClub(p, s.club.id);
    return { clubId: s.club.id, result: c.result, reason: c.reason, sourceUrl: c.team?.sources?.[0]?.url || p.links?.wikidata };
  });
}

async function applyAnswer(i, p, club) {
  const r = R(), a = r.answers[i];
  if (a.revealed) return;
  if (r.type === 'clubs3') {
    a.skip = false; a.player = { id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, image: p.image?.url || '' }; await computeChecks(r, a);
  } else if (r.type === 'club') {
    const full = await repo.getPlayer(p.id);
    a.skip = false; a.player = { id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, image: p.image?.url || '' };
    const ck = repo.checkPlayerClub(full, r.club.id); a.result = ck.result; a.reason = ck.reason; a.sourceUrl = ck.team?.sources?.[0]?.url || full.links?.wikidata;
  } else if (club) {
    a.skip = false; a.club = { id: club.id, ar: club.ar, en: club.en, logo: club.logo || '' };
    const full = await repo.getPlayer(r.player.id);
    const ck = repo.checkPlayerClub(full, club.id); a.result = ck.result; a.reason = ck.reason; a.sourceUrl = ck.team?.sources?.[0]?.url || full.links?.wikidata;
  }
  sfx('pick'); save(); draw();
}

async function onAnswer(i) {
  const r = R(), a = r.answers[i], c = comp(a.comp);
  if (a.revealed) return answerMenu(i);
  if (r.type === 'clubs3') {
    if (r.clubs.some(s => !s.club)) return toast('اختاروا الأندية الثلاثة أولاً');
    const p = await pickPlayer({ title: `إجابة ${c.name}`, used: G.usedPlayerIds(game), allowSkip: true, hideClubs: true });
    if (!p) return;
    if (p.skip) { a.skip = true; a.player = null; a.checks = []; }
    else { a.skip = false; a.player = { id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, image: p.image?.url || '' }; await computeChecks(r, a); }
  } else if (r.type === 'club') {
    if (!r.club) return toast('اختر النادي أولاً');
    const p = await pickPlayer({ title: `إجابة ${c.name}`, used: G.usedPlayerIds(game), allowSkip: true, hideClubs: true });
    if (!p) return;
    if (p.skip) { a.skip = true; a.player = null; }
    else {
      a.skip = false; a.player = { id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, image: p.image?.url || '' };
      const ck = repo.checkPlayerClub(p, r.club.id); a.result = ck.result; a.reason = ck.reason; a.sourceUrl = ck.team?.sources?.[0]?.url || p.links?.wikidata;
    }
  } else {
    if (!r.player) return toast('اختر اللاعب أولاً');
    const taken = new Set(r.answers.filter((x, k) => k !== i && x.club).map(x => x.club.id));
    const club = await pickClub({ title: `إجابة ${c.name} – نادٍ لعب له ${r.player.nameAr}`, disabled: taken });
    if (!club) return;
    a.skip = false; a.club = { id: club.id, ar: club.ar, en: club.en, logo: club.customLogo || club.logo || '' };
    const p = await repo.getPlayer(r.player.id);
    const ck = repo.checkPlayerClub(p, club.id); a.result = ck.result; a.reason = ck.reason; a.sourceUrl = ck.team?.sources?.[0]?.url || p.links?.wikidata;
  }
  sfx('pick'); save(); draw();
}

function answerMenu(i) {
  const r = R(), a = r.answers[i];
  const pid = a.player?.id || (r.type === 'player' ? r.player?.id : null);
  const m = modal({ title: 'خيارات الإجابة', body: `<div class="row">
    ${pid ? '<button class="btn" data-a="profile">ملف اللاعب والمصادر</button>' : ''}
    <button class="btn" data-a="undo">إخفاء النتيجة وتغيير الإجابة</button></div>
    ${r.type === 'clubs3' && a.checks?.length ? `<ul class="src-list" style="margin-top:12px">${a.checks.map((c, k) => `<li><b>${esc(r.clubs[k].club.ar)}:</b> ${c.result === 'yes' ? '✓' : c.result === 'no' ? '✗' : '؟'} ${esc(c.reason || '')}</li>`).join('')}</ul>` : a.reason ? `<p>${esc(a.reason)}</p>` : ''}` });
  m.body.onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    m.close();
    if (b.dataset.a === 'profile') ctx.openProfile(pid);
    if (b.dataset.a === 'undo') { a.revealed = false; save(); draw(); }
  };
}

function reveal(i) {
  const r = R(), a = r.answers[i];
  if (a.revealed || !(a.player || a.club || a.skip)) return;
  a.revealed = true;
  if (r.type === 'clubs3') a.checks.forEach((c, k) => { if (c) c.delay = k * 650; });
  save(); draw();
  const yes = r.type === 'clubs3' ? a.checks.filter(c => c?.result === 'yes').length : (a.result === 'yes' ? 1 : 0);
  // one sound per mark, timed with the ✓/✗ flip animation
  if (r.type === 'clubs3') a.checks.forEach((c, k) => c && c.result !== 'uncertain' && setTimeout(() => sfx(c.result === 'yes' ? 'yes' : 'no'), k * 650 + 150));
  else sfx(yes ? 'yes' : 'no');
  if (r.type === 'clubs3' && yes === 3) setTimeout(() => { sfx('treble'); confetti(2200); }, 2000);
  setTimeout(() => r.type === 'clubs3' && a.checks.forEach(c => c && delete c.delay), 2200);
}

async function revealAll() {
  const r = R();
  for (let i = 0; i < r.answers.length; i++) {
    if (!r.answers[i].revealed && (r.answers[i].player || r.answers[i].club || r.answers[i].skip)) { const yes3 = r.type === 'clubs3' && r.answers[i].checks.filter(c => c?.result === 'yes').length === 3; reveal(i); await new Promise(s => setTimeout(s, r.type === 'clubs3' ? (yes3 ? 3600 : 2300) : 1300)); }
  }
}

async function decide(ai, k, v) {
  const r = R(), a = r.answers[ai];
  let pid, clubId;
  if (r.type === 'clubs3') { a.checks[k].result = v; a.checks[k].reason = 'قرار المقدم بعد المراجعة'; pid = a.player.id; clubId = r.clubs[k].club.id; }
  else { a.result = v; a.reason = 'قرار المقدم بعد المراجعة'; pid = r.type === 'club' ? a.player.id : r.player.id; clubId = r.type === 'club' ? r.club.id : a.club.id; }
  await repo.setManualDecision(pid, clubId, v, 'قرار أثناء اللعب');
  sfx(v === 'yes' ? 'yes' : 'no'); save(); draw();
}

async function onPrompt() {
  const r = R();
  if (roundLocked(r)) return toast('لا يمكن تغيير السؤال بعد كشف الإجابات');
  if (r.type === 'club') {
    const c = await pickClub({ title: 'نادي الجولة' });
    if (!c) return;
    r.club = { id: c.id, ar: c.ar, en: c.en, logo: c.customLogo || c.logo || '', country: c.country || '' };
  } else {
    const p = await pickPlayer({ title: 'لاعب الجولة', used: G.usedPlayerIds(game), hideClubs: true });
    if (!p) return;
    if ((p.career || []).filter(t => t.status === 'verified').length < 1) toast('تنبيه: هذا اللاعب ليس له أندية موثّقة كافية', 'bad');
    r.player = { id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, image: p.image?.url || '' };
  }
  resetAnswers(r); save(); draw();
}

function resetAnswers(r) { r.answers.forEach(a => { a.club = null; a.player = null; a.result = null; a.skip = false; a.revealed = false; }); }

// automatic modes choose the player / club themselves
async function autoPrompt(force = false) {
  if (viewer()) return;
  const r = R();
  if (r.type === 'auction') { if (r.phase === 'clubs' && !busy) aucClubs(); return; }
  if (game.randomClubs && r.type === 'clubs3' && r.clubs.every(x => !x.club) && !busy) return randomClubs();
  if (busy || game.mode === 'manual' || game.mode === 'classic') return;
  if (r.type === 'club' && (!r.club || force)) {
    const used = new Set(game.rounds.filter(x => x.club && x !== r).map(x => x.club.id));
    const pick = shuffle(PRESET_CLUBS.filter(c => !used.has(c.id)))[0];
    const full = await repo.getClub(pick.id);
    r.club = { id: pick.id, ar: pick.ar, en: pick.en, logo: full.customLogo || full.logo || '', country: pick.country };
    resetAnswers(r); save(); draw(); return;
  }
  if (r.type === 'player' && (!r.player || force)) {
    busy = true; draw();
    try {
      const used = G.usedPlayerIds(game);
      let id = (game.queue || []).find(x => !used.has(x));
      if (id) game.queue = game.queue.filter(x => x !== id);
      let p = null;
      if (id) p = await repo.getPlayer(id);
      else {
        const pool = shuffle((await repo.randomPool(r.legend || game.mode === 'legends' ? 'legends' : 'all')).filter(x => !used.has(x)));
        for (const cand of pool.slice(0, 8)) {
          try { const x = await repo.getPlayer(cand); if (x.career.filter(t => t.kind === 'club' && t.status === 'verified').length >= 2) { p = x; break; } } catch (e) { if (e.offline) break; }
        }
      }
      if (!p) { toast('تعذّر اختيار لاعب تلقائياً — اختره بالبحث', 'bad'); }
      else { r.player = { id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, image: p.image?.url || '' }; resetAnswers(r); }
    } finally { busy = false; save(); draw(); }
  }
}

async function nextRound() {
  const r = R();
  if (!G.isRoundComplete(r) && !(await confirmBox('لم تنتهِ الجولة بعد. الانتقال للجولة التالية؟'))) return;
  if (game.round >= game.totalRounds) return finish();
  game.round++; G.current(game); save(); draw(); autoPrompt(); sfx('round');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function finish() {
  if (G.finalOutcome(game).tie && !game.tiebreak) return startTB();
  stopTBTimer();
  game.status = 'finished'; game.finishedAt = new Date().toISOString();
  await ctx.save(game);
  await db.setMeta('currentGame', null);
  location.hash = '#results';
}

// ---------- phones: each competitor answers from his own phone ----------
async function invitePhones() {
  try {
    toast('جاري فتح الغرفة…');
    await room.openHost({ comps: game.competitors, onMsg: onPhone, onChange: () => { syncPhones(); } });
    room.inviteModal();
    syncPhones();
  } catch { toast('تعذّر فتح الغرفة — تأكد من الإنترنت وحاول مرة ثانية', 'bad'); }
}
const clubsOf = r => r.type === 'clubs3' ? r.clubs.filter(x => x.club).map(x => ({ id: x.club.id, ar: x.club.ar, en: x.club.en, logo: x.club.logo })) : r.type === 'auction' ? r.clubs : r.type === 'club' && r.club ? [r.club] : [];
function phonePrompt(i) {
  if (!game) return null;
  const score = G.totals(game)[i].score;
  const wait = (text, emoji = '⏳') => ({ t: 'wait', text, emoji, score, clubs: clubsOf(R()) });
  if (game.status === 'finished') return wait('انتهت اللعبة — شوف النتيجة على الشاشة', '🏆');
  if (game.tiebreak && !game.tiebreak.done) return wait('كسر التعادل — جاوب بصوتك والمقدم يحسب', '⚔️');
  if (game.paused) return wait('اللعبة متوقفة مؤقتاً', '⏸');
  const r = R(), key = `${game.id}:${r.n}`;
  if (r.type === 'auction') {
    if (r.phase === 'bid') {
      if (aucCur(r) === i) return { t: 'bid', k: `${key}:bid:${r.bid}:${r.active.join('')}`, bid: r.bid, canPass: true, clubs: r.clubs };
      return wait(r.active.includes(i) ? `المزايدة الحالية ${r.bid || 0} — انتظر دورك` : 'قلت «انزل لي» 🥊 — انتظر', '🥊');
    }
    if (r.phase === 'answer') {
      const ok = r.named.filter(x => x.result === 'yes').length;
      if (r.bidder === i && !r.named.some(x => x.result === 'uncertain')) return { t: 'ask', kind: 'player', k: `${key}:auc:${r.named.length}`, title: `لاعب ${ok + 1} من ${r.bid} لعب للناديين`, clubs: r.clubs };
      return wait(r.bidder === i ? 'المقدم يراجع الإجابة…' : `${comp(r.bidder).name} يحاول يجيب ${r.bid} — ${ok} للحين`, '👀');
    }
    return wait(r.phase === 'done' ? (r.success ? 'نجح المزايد!' : 'فشل المزايد!') : 'جاري اختيار الناديين…');
  }
  const ready = r.type === 'clubs3' ? r.clubs.every(x => x.club) : r.type === 'club' ? !!r.club : !!r.player;
  const a = r.answers.find(x => x.comp === i);
  if (!ready) return wait(r.type === 'clubs3' ? 'الأندية تنختار…' : 'المقدم يجهز السؤال…');
  if (a && !(a.player || a.club || a.skip)) {
    if (r.type === 'player') return { t: 'ask', kind: 'club', k: `${key}:club`, title: `نادي لعب له ${r.player.nameAr || r.player.nameEn}` };
    return { t: 'ask', kind: 'player', k: `${key}:pl`, title: r.type === 'club' ? `لاعب لعب لـ${r.club.ar}` : 'لاعب لعب للأندية الثلاثة', clubs: clubsOf(r) };
  }
  return wait(a?.revealed ? `أخذت ${G.points(game, r, a)} ${G.points(game, r, a) === 1 ? 'نقطة' : 'نقاط'} في هالجولة` : 'وصلت إجابتك — انتظر الكشف', a?.revealed ? '🎯' : '✅');
}
function syncPhones() { if (room.hostCode() && game) room.pushPrompts(game.competitors.map((_, i) => phonePrompt(i))); }
async function onPhone(i, msg) {
  const want = phonePrompt(i);
  if (!want || want.k !== msg.k) return;                   // an old question
  const r = R();
  if (msg.t === 'bid' && want.t === 'bid') return aucBid(+msg.n);
  if (msg.t === 'pass' && want.t === 'bid') return aucPass();
  if (msg.t !== 'ans') return;
  if (r.type === 'auction') {
    if (G.usedPlayerIds(game).has(msg.p?.id)) return room.sendTo(i, { t: 'reject', k: msg.k, text: 'هذا اللاعب انذكر قبل — اختر غيره' });
    return aucName(msg.p);
  }
  const ai = r.answers.findIndex(x => x.comp === i);
  if (ai < 0) return;
  if (msg.p && G.usedPlayerIds(game).has(msg.p.id)) { room.sendTo(i, { t: 'reject', k: msg.k, text: 'هذا اللاعب انذكر قبل — اختر غيره' }); return; }
  await applyAnswer(ai, msg.p ? { ...msg.p, image: { url: msg.p.image } } : null, msg.c || null);
  toast(`📱 ${comp(i).name} جاوب`);
}

// ---------- «انزل لي» — auction with two clubs ----------
function auctionBoard(r) {
  const cl = r.clubs.length ? r.clubs.map((c, k) => `<div class="slot filled" style="--c:var(--neon2)"><span class="by" data-fit="7" data-fit-group="by"><b>${k + 1}</b></span><span class="lg">${logoImg(c, 128)}</span><span class="cn" data-fit="8" data-fit-group="cn">${esc(c.ar || c.en)}</span></div>`).join('')
    : [1, 2].map(k => `<div class="slot"><span class="by"><b>${k}</b></span><span class="lg"><span class="q">?</span></span><span class="cn muted">${busy ? 'جاري الاختيار…' : '…'}</span></div>`).join('');
  return `<div class="board">${roundNoHTML(r)}<div class="slots n2">${cl}</div></div>`;
}
const aucCur = r => r.active[r.turn % r.active.length];
function auctionPanel(r) {
  if (r.phase === 'clubs') return `<div class="auc"><div class="auc-msg">🎲 جاري اختيار ناديين لعب لهم لاعبين كثير…</div></div>`;
  if (r.phase === 'bid') {
    const cur = aucCur(r);
    return `<div class="auc"><div class="auc-top"><span>المزايدة الحالية</span><b class="bidn">${r.bid || '—'}</b><span data-fit="9">${r.bidder != null ? 'لـ ' + esc(comp(r.bidder).name) : 'ما أحد زايد للحين'}</span></div>
      <div class="auc-comps" style="--cols:${G.colsFor(r.order.length)}">${r.order.map(i => { const c = comp(i), out = !r.active.includes(i);
        return `<div class="ac ${i === cur ? 'now' : ''} ${out ? 'out' : ''}" style="--c:${c.color}"><img src="${esc(avatarSrc(c))}" alt=""><b data-fit="8" data-fit-group="acn">${esc(c.name)}</b><small>${out ? '🥊 انزل لي' : i === r.bidder ? `أعلى مزايد (${r.bid})` : i === cur ? 'دوره' : 'ينتظر'}</small></div>`; }).join('')}</div>
      <div class="auc-msg">كم لاعب تقدر تذكر لعبوا مباريات رسمية للناديين؟ دور <b style="color:${comp(cur).color}">${esc(comp(cur).name)}</b>: يزايد بعدد أعلى أو يقول «انزل لي!»</div></div>`;
  }
  const b = comp(r.bidder), done = r.phase === 'done';
  const ok = r.named.filter(x => x.result === 'yes').length;
  const unc = r.named.find(x => x.result === 'uncertain');
  return `<div class="auc ${done ? (r.success ? 'win' : 'fail') : ''}" style="--c:${b.color}"><div class="auc-top"><span data-fit="9">${esc(b.name)} ${done ? '' : 'لازم يجيب'}</span><b class="bidn">${ok} / ${r.bid}</b><span data-fit="9">${done ? (r.success ? `نجح! +${r.bid}` : 'فشل — كل واحد من الباقين +1') : 'لاعبين لعبوا للناديين'}</span></div>
    <div class="fps">${r.named.map(x => `<span class="fp ${x.result === 'yes' ? 'ok' : x.result === 'no' ? 'bad' : 'unc'}">${playerImg(x.player.image, x.player.nameAr)}<b data-fit="8" data-fit-group="fpn">${esc(x.player.nameAr || x.player.nameEn)}</b><i>${x.result === 'yes' ? '✓' : x.result === 'no' ? '✗' : '؟'}</i></span>`).join('')}
      ${!r.named.length && !done ? `<span class="auc-empty">اكتب اللاعبين واحد واحد</span>` : ''}</div>
    ${unc ? `<div class="decide" data-adec><span class="badge warn">غير موثّق: ${esc(unc.player.nameAr || '')}</span><span class="muted">${esc(unc.reason || '')}</span><button class="btn sm" data-v="yes">✓ احسبها صحيحة</button><button class="btn sm danger" data-v="no">✗ احسبها خطأ</button></div>` : ''}
    ${done && r.examples?.length ? `<div class="miss"><small>${r.success ? 'لاعبين ثانيين لعبوا للناديين:' : 'لاعبين كانوا ينفعون:'}</small><div class="fps">${r.examples.map(e => `<span class="fp missed">${playerImg(e.image, e.nameAr)}<b data-fit="8" data-fit-group="fpm">${esc(e.nameAr || e.nameEn)}</b></span>`).join('')}</div></div>` : ''}
  </div>`;
}
function aucDock(d, r) {
  let hint = '', btns = '';
  if (r.phase === 'clubs') { hint = busy ? 'جاري اختيار الناديين…' : 'اختيار ناديين'; btns = busy ? '' : '<button class="btn primary" data-x="clubs">🎲 ناديين</button>'; }
  else if (r.phase === 'bid') {
    const c = comp(aucCur(r));
    hint = `دور ${c.name}`;
    btns = `<button class="btn danger" data-x="pass">🥊 انزل لي!</button>${[1, 2, 3].map(k => `<button class="btn ${k === 1 ? 'primary' : ''}" data-x="bid" data-n="${r.bid + k}">أزايد ${r.bid + k}</button>`).join('')}`;
  } else if (r.phase === 'answer') {
    const ok = r.named.filter(x => x.result === 'yes').length;
    hint = `${comp(r.bidder).name}: اللاعب ${ok + 1} من ${r.bid}`;
    btns = r.named.some(x => x.result === 'uncertain') ? '' : `<button class="btn" data-x="give">استسلم</button><button class="btn primary" data-x="name">إدخال لاعب</button>`;
  }
  d.innerHTML = `<div class="in"><button class="btn sm ghost" id="g-menu" aria-label="لوحة التحكم">☰</button><button class="btn sm ghost" id="g-inv" aria-label="ادعُ المتسابقين بالجوال">📲</button>${isStandalone() ? '' : `<button class="btn sm ghost" id="g-fs" aria-label="ملء الشاشة">⛶</button>`}<span class="hint" data-fit="9">${esc(hint)}</span>${btns}</div>`;
  d.querySelector('#g-menu').onclick = menu;
  d.querySelector('#g-inv') && (d.querySelector('#g-inv').onclick = invitePhones);
  d.querySelector('#g-fs') && (d.querySelector('#g-fs').onclick = toggleFull);
  d.querySelectorAll('[data-x]').forEach(b => b.onclick = () => {
    const x = b.dataset.x;
    if (x === 'clubs') aucClubs();
    if (x === 'bid') aucBid(+b.dataset.n);
    if (x === 'pass') aucPass();
    if (x === 'name') aucName();
    if (x === 'give') aucGiveUp();
  });
  fitText(d);
}
async function aucClubs() {
  const r = R(); if (busy || r.type !== 'auction') return;
  busy = true; draw();
  try {
    const recent = new Set(game.rounds.filter(x => x !== r).slice(-2).flatMap(x => (x.clubs || []).map(c => c.id || c.club?.id)));
    const used = new Set(game.rounds.filter(x => x.type === 'auction' && x !== r && x.clubs?.length).map(x => x.clubs.map(c => c.id).sort().join()));
    const t = await repo.randomTrio({ n: 2, minAnswers: 6, usedClubs: recent, usedCombos: used });
    const full = await repo.getClubs(t.ids);
    r.clubs = t.ids.map(id => { const c = full.get(id) || PRESET_CLUBS.find(x => x.id === id); return { id: c.id, ar: c.ar, en: c.en, logo: c.customLogo || c.logo || '', country: c.country || '' }; });
    r.total = t.answers.length;
    r.phase = 'bid'; r.turn = 0; sfx('round');
  } catch { toast('تعذّر اختيار الناديين — حاول مرة ثانية', 'bad'); }
  finally { busy = false; save(); draw(); }
}
function aucBid(n) {
  const r = R(); if (r.phase !== 'bid') return;
  const cur = aucCur(r);
  if (n <= r.bid) return;
  r.bid = n; r.bidder = cur; sfx('pick');
  r.turn = (r.active.indexOf(cur) + 1) % r.active.length;
  if (r.active.length === 1) return aucStartAnswer(r);
  save(); draw();
}
function aucPass() {
  const r = R(); if (r.phase !== 'bid') return;
  const cur = aucCur(r);
  const idx = r.active.indexOf(cur);
  r.active.splice(idx, 1); sfx('no');
  if (r.active.length === 1) {
    if (r.bidder == null) { r.bidder = r.active[0]; r.bid = Math.max(1, r.bid); }
    if (r.active[0] === r.bidder) return aucStartAnswer(r);
  }
  r.turn = idx % r.active.length;
  // everyone else said «انزل لي» to the top bidder
  if (r.bidder != null && r.active.length === 1) return aucStartAnswer(r);
  save(); draw();
}
function aucStartAnswer(r) {
  r.phase = 'answer'; r.active = [r.bidder];
  toast(`🥊 ${comp(r.bidder).name} لازم يجيب ${r.bid} ${r.bid === 1 ? 'لاعب' : 'لاعبين'}!`);
  sfx('round'); save(); draw();
}
async function aucName(given) {
  const r = R(); if (r.phase !== 'answer' || busy) return;
  const ok = r.named.filter(x => x.result === 'yes').length;
  const p = given ? { ...given, image: { url: given.image } } : await pickPlayer({ title: `${comp(r.bidder).name} — لاعب ${ok + 1} من ${r.bid}`, used: G.usedPlayerIds(game), hideClubs: true });
  if (!p) return;
  if (given && G.usedPlayerIds(game).has(p.id)) return toast('هذا اللاعب انذكر قبل', 'bad');
  busy = true;
  try {
    const full = await repo.getPlayer(p.id);
    const checks = r.clubs.map(c => repo.checkPlayerClub(full, c.id));
    const result = checks.some(c => c.result === 'no') ? 'no' : checks.every(c => c.result === 'yes') ? 'yes' : 'uncertain';
    const reason = checks.map((c, k) => `${r.clubs[k].ar}: ${c.reason || ''}`).join(' · ');
    r.named.push({ player: { id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, image: p.image?.url || '' }, result, reason });
  } finally { busy = false; }
  aucAfterCheck(r);
}
function aucAfterCheck(r) {
  const last = r.named[r.named.length - 1];
  if (last.result === 'no') { sfx('no'); return aucEnd(r, false); }
  if (last.result === 'uncertain') { save(); return draw(); }
  sfx('yes');
  if (r.named.filter(x => x.result === 'yes').length >= r.bid) return aucEnd(r, true);
  save(); draw();
}
async function aucDecide(v) {
  const r = R(); const x = r.named.find(n => n.result === 'uncertain'); if (!x) return;
  x.result = v; x.reason = 'قرار المقدم';
  for (const c of r.clubs) { try { const full = await repo.getPlayer(x.player.id); if (repo.checkPlayerClub(full, c.id).result === 'uncertain') await repo.setManualDecision(x.player.id, c.id, v, 'قرار أثناء اللعب'); } catch {} }
  aucAfterCheck(r);
}
async function aucGiveUp() { const r = R(); if (await confirmBox(`${comp(r.bidder).name} يستسلم؟ كل واحد من الباقين ياخذ نقطة.`)) aucEnd(r, false); }
async function aucEnd(r, success) {
  r.success = success; r.phase = 'done';
  r.answers.forEach(a => { a.revealed = true; if (a.comp === r.bidder) { a.result = success ? 'yes' : 'no'; a.pts = success ? r.bid : 0; } else { a.result = null; a.pts = success ? 0 : 1; } });
  save(); draw();
  if (success) { setTimeout(() => { sfx('treble'); confetti(1800); }, 300); }
  try { r.examples = await repo.trioAnswers(r.clubs.map(c => c.id), { exclude: r.named.map(x => x.player.id), limit: 6 }); save(); if (R() === r) draw(); } catch {}
}

function playersPanel() {
  const rk = G.ranking(game);
  const phones = room.phoneStatus();
  modal({ title: '👥 المتسابقين', body: `<div class="pl-list">${rk.map(x => { const c = comp(x.i); const ph = phones[x.i];
    return `<div class="pl-row" style="--c:${c.color}"><img src="${esc(avatarSrc(c))}" alt=""><b>${esc(c.name)}</b><span class="muted small">${ph ? '📱 متصل' : ''}</span><span class="sc">${x.score}</span><small class="muted">#${x.rank}</small></div>`; }).join('')}</div>` });
}

function menu() {
  const r = R();
  const m = modal({ title: 'لوحة التحكم', body: `<div class="ctl-grid">
    <button class="btn" data-a="invite">📲 ادعُ المتسابقين</button>
    ${scr?.mode === 'remote' ? '' : '<button class="btn" data-a="screen">📺 شاشة عرض (تحكم من جوال)</button>'}
    <button class="btn" data-a="fs">⛶ ${document.fullscreenElement ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}</button>
    <button class="btn" data-a="music">${musicOn() ? '🔇 اقفل موسيقى الخلفية' : '🎵 شغّل موسيقى الخلفية'}</button>
    <button class="btn" data-a="players">👥 المتسابقين</button></div>
    <div class="row" style="margin-top:10px">
    ${game.tiebreak && !game.tiebreak.done ? `<button class="btn" data-a="tbskip">لاعب آخر (كسر التعادل)</button><button class="btn" data-a="tbend">إنهاء بالتعادل بدون كسر</button>` : ''}
    ${r.type === 'clubs3' && !roundLocked(r) ? '<button class="btn" data-a="rnd">🎲 أندية عشوائية لهذه الجولة</button>' : ''}
    <button class="btn" data-a="pause">${game.paused ? 'استئناف' : 'إيقاف مؤقت'}</button>
    <button class="btn" data-a="scores">تعديل النقاط</button>
    ${r.type !== 'clubs3' && !roundLocked(r) ? `<button class="btn" data-a="replace">تبديل ${r.type === 'club' ? 'النادي' : 'اللاعب'}</button>` : ''}
    ${r.type === 'player' && game.mode !== 'manual' && !roundLocked(r) ? '<button class="btn" data-a="auto">لاعب عشوائي آخر</button>' : ''}
    <button class="btn" data-a="rounds">تغيير عدد الجولات</button>
    <button class="btn" data-a="search">البحث عن لاعب</button>
    <button class="btn" data-a="end">إنهاء اللعبة وعرض النتيجة</button>
    <button class="btn danger" data-a="restart">إعادة اللعبة من البداية</button>
    <button class="btn ghost" data-a="home">الخروج للصفحة الرئيسية</button></div>
    <p class="muted small" style="margin-top:14px">النمط: ${esc(G.MODES[game.mode].name)} · الجولة ${game.round} من ${game.totalRounds} · اللعبة محفوظة تلقائياً.</p>` });
  m.body.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a; m.close();
    if (a === 'pause') togglePause();
    if (a === 'fs') toggleFull();
    if (a === 'music') { setMusicOn(!musicOn()); draw(); toast(musicOn() ? 'الموسيقى شغالة' : 'الموسيقى مقفلة'); }
    if (a === 'players') playersPanel();
    if (a === 'invite') invitePhones();
    if (a === 'screen') openScreen();
    if (a === 'rnd') randomClubs();
    if (a === 'tbskip') tbNewQuestion(true);
    if (a === 'tbend') { if (await confirmBox('إنهاء اللعبة بالتعادل؟')) { game.tiebreak.done = true; game.tiebreak.skipped = true; finish(); } }
    if (a === 'scores') editScores();
    if (a === 'replace') onPrompt();
    if (a === 'auto') autoPrompt(true);
    if (a === 'rounds') changeRounds();
    if (a === 'search') ctx.openSearch();
    if (a === 'end') { if (await confirmBox('إنهاء اللعبة الآن وعرض النتيجة النهائية؟')) finish(); }
    if (a === 'restart') { if (await confirmBox('إعادة اللعبة؟ ستُصفّر النقاط والجولات.', { danger: true, ok: 'إعادة' })) { const ng = G.newGame({ names: game.competitors.map(c => c.name), avatars: game.competitors.map(c => c.avatar), mode: game.mode, rounds: game.totalRounds, scoring: game.scoring, randomClubs: game.randomClubs }); ctx.setGame(ng); await ctx.save(ng); game = ng; lastTotals = null; draw(); autoPrompt(); } }
    if (a === 'home') location.hash = '#home';
  };
}

export const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches;
export function toggleFull() {
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) return (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  const el = d.documentElement; const f = el.requestFullscreen || el.webkitRequestFullscreen;
  const iosHelp = () => modal({ title: 'ملء الشاشة في الآيفون', body: `<p>متصفح سفاري في الآيفون لا يسمح للمواقع بملء الشاشة، لكن تقدر تفتح اللعبة كتطبيق بدون أي أشرطة:</p>
    <ol class="steps-list"><li>اضغط زر <b>المشاركة</b> في سفاري (المربع والسهم ⬆️)، أو زر القائمة ≡ بجانب العنوان ثم «مشاركة».</li><li>اختر <b>«إضافة إلى الشاشة الرئيسية»</b> ثم «إضافة».</li><li>افتح اللعبة من أيقونتها في الشاشة الرئيسية — تفتح بملء الشاشة دائماً.</li></ol>
    <p class="muted small">ألعابك ونقاطك المحفوظة تبقى كما هي في نفس الجهاز إذا فتحتها من نفس المتصفح؛ الأيقونة قد تبدأ بذاكرة جديدة في بعض أجهزة الآيفون.</p>` });
  if (!f) return iosHelp();
  Promise.resolve(f.call(el)).catch(iosHelp);
}

function togglePause() {
  game.paused = !game.paused; save(); showPaused();
}
function showPaused() {
  const on = !!document.querySelector('.paused');
  if (on === !!game.paused) return;
  document.querySelector('.paused')?.remove();
  if (game.paused) {
    document.body.insertAdjacentHTML('beforeend', `<div class="paused"><div><b>اللعبة متوقفة مؤقتاً</b><p class="muted">النقاط محفوظة</p><button class="btn primary big" id="unpause">استئناف</button></div></div>`);
    document.getElementById('unpause').onclick = togglePause;
  }
}

function editScores() {
  const t = G.totals(game);
  const m = modal({ title: 'تعديل النقاط', body: `<p class="muted">اكتب المجموع الصحيح لكل متسابق. يُحفظ الفرق كتعديل يدوي.</p>${game.competitors.map((c, i) => `<label class="f" style="color:${c.color}">${esc(c.name)}</label><input type="number" id="sc${i}" value="${t[i].score}" inputmode="numeric">`).join('')}`,
    footer: '<button class="btn primary" data-ok>حفظ</button>' });
  m.footer.querySelector('[data-ok]').onclick = () => {
    game.competitors.forEach((c, i) => { const v = Number(m.body.querySelector('#sc' + i).value); if (!isNaN(v)) c.adjust = (c.adjust || 0) + (v - t[i].score); });
    save(); m.close(); draw();
  };
}

function changeRounds() {
  const m = modal({ title: 'عدد الجولات', body: `<input type="number" id="nr" min="${game.round}" max="100" value="${game.totalRounds}" inputmode="numeric">`, footer: '<button class="btn primary" data-ok>حفظ</button>' });
  m.footer.querySelector('[data-ok]').onclick = () => { const v = Math.max(game.round, Math.min(100, Number(m.body.querySelector('#nr').value) || game.totalRounds)); game.totalRounds = v; save(); m.close(); draw(); };
}

// ---------- results ----------
export function mountResults(view, c) {
  ctx = c; const g = ctx.getGame() || null;
  if (!g) { location.hash = '#home'; return; }
  const f = G.finalOutcome(g), t = G.totals(g);
  const order = f.ranking; // sorted by score
  const podiumOrder = [order[1], order[0], order[2]].filter(Boolean); // 2nd · 1st · 3rd (RTL: first item on the right)
  const title = f.tie ? 'تعادل!' : `${g.competitors[f.winners[0]].name}!`;
  document.body.classList.add('fit', 'no-tabs');
  view.innerHTML = `<div class="results2"><div class="rays"></div>
    <div class="r-head"><span class="pill">النتيجة النهائية</span><div class="r-title"><span class="trophy2">${ICON.trophy}</span><h2 data-fit="18">${esc(title)}</h2></div>
      <p>${f.tie ? `الفائزون: ${esc(f.winners.map(i => g.competitors[i].name).join(' و '))}` : f.tiebreakWon ? `الفائز باللعبة بعد كسر التعادل (${g.tiebreak.wins[f.winners[0]]} من ${g.tiebreak.qs.filter(q => q.winner !== undefined).length} أسئلة)` : 'الفائز باللعبة'}</p></div>
    <div class="r-pod">${podiumOrder.map(o => { const cc = g.competitors[o.i]; const rk = o.rank === 1 ? 'r1' : o.rank === 2 ? 'r2' : 'r3'; return `
      <div class="pod2 ${rk}" style="--c:${cc.color}"><img class="pav" src="${esc(avSrc(cc.avatar, cc.color) || SIL(cc.color))}" alt=""><span class="pn" data-fit="9">${esc(cc.name)}</span>
      <div class="col"><span class="rk">${o.rank}</span><b>${o.score}</b><span>نقطة</span></div></div>`; }).join('')}</div>
    <div class="r-stats"><table><thead><tr><th>المتسابق</th><th>النقاط</th><th>صحيحة</th><th>خاطئة</th><th>ثلاثيات</th></tr></thead>
      <tbody>${order.map(o => `<tr><td style="color:${g.competitors[o.i].color};font-weight:900">${o.rank}. ${esc(g.competitors[o.i].name)}</td><td><b>${o.score}</b></td><td>${t[o.i].correct}</td><td>${t[o.i].wrong}</td><td>${t[o.i].trebles}</td></tr>`).join('')}</tbody></table></div>
    <div class="r-btns"><button class="btn primary" id="again">لعبة جديدة بنفس المتسابقين</button><a class="btn" href="#home">إعدادات جديدة</a><a class="btn ghost" href="#history">سجل الألعاب</a></div>
  </div>`;
  fitText(view);
  sfx('win'); confetti(5000);
  view.querySelector('#again').onclick = async () => {
    const ng = G.newGame({ names: g.competitors.map(x => x.name), avatars: g.competitors.map(x => x.avatar), mode: g.mode, rounds: g.totalRounds, scoring: g.scoring, randomClubs: g.randomClubs });
    ctx.setGame(ng); await ctx.save(ng); location.hash = '#game';
  };
}


// ======================================================================
// Tie-break: «اعرف اللاعب من مسيرته» — best of 3 (first to 2 wins).
// A player's verified senior clubs appear one by one, 3 seconds apart.
// ======================================================================
const STEP_MS = 3000;
let tbTimer = null;
function stopTBTimer() { clearInterval(tbTimer); tbTimer = null; }
const TB = () => game.tiebreak;
const curQ = () => { const q = TB().qs[TB().qs.length - 1]; return q && q.winner === undefined ? q : null; };

function startTB() {
  const f = G.finalOutcome(game);
  game.tiebreak = { comps: f.winners, wins: Object.fromEntries(f.winners.map(i => [i, 0])), qs: [], done: false };
  save(); sfx('round'); draw();
  tbPrefetch();
}

function careerSteps(p) {
  const out = [];
  for (const t of p.career || []) {
    if (t.kind !== 'club') continue;
    for (const st of t.stints || []) if (st.status === 'verified') out.push({ id: t.teamId, ar: t.nameAr, en: t.nameEn, start: (st.start || '').slice(0, 4), end: (st.end || '').slice(0, 4), loan: !!st.loan });
  }
  return out.sort((a, b) => (a.start || '9999') < (b.start || '9999') ? -1 : 1);
}

// a tie-break question is prepared in the background so "start" is instant
let tbPrep = null, tbPrepUsed = '';
function tbUsed() { const used = G.usedPlayerIds(game); (TB()?.qs || []).forEach(q => used.add(q.id)); return used; }
function tbPrefetch() {
  const used = tbUsed(); const key = [...used].sort().join();
  if (tbPrep && tbPrepUsed === key) return tbPrep;
  tbPrepUsed = key;
  tbPrep = tbPick(used).catch(() => null);
  return tbPrep;
}
async function tbPick(used) {
  const tri = await Promise.race([repo.loadTrioIndex().catch(() => []), new Promise(r => setTimeout(() => r([]), 8000))]);
  let pool = shuffle(tri.filter(x => !used.has(x.p) && x.f >= 45).map(x => x.p));
  if (pool.length < 8) {
    const fam = await repo.famousIndex().catch(() => []);
    pool = pool.concat(shuffle(fam.filter(x => !used.has(x.id) && (x.clubs || []).length >= 4 && !pool.includes(x.id)).map(x => x.id)));
  }
  if (pool.length < 5) pool = pool.concat(shuffle((await repo.randomPool('all').catch(() => [])).filter(x => !used.has(x) && !pool.includes(x))));
  let q = null, spare = null;
  const tryOne = async id => {
    const p = await Promise.race([repo.getPlayer(id), new Promise((_, j) => setTimeout(() => j(new Error('slow')), 15000))]);
    const steps = careerSteps(p);
    const make = () => ({ id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, image: p.image?.url || '', steps, shown: 0, revealed: false });
    if (!spare && steps.length >= 3 && steps.length <= 12) spare = make();
    if (steps.length >= 4 && steps.length <= 12) return make();
    throw new Error('no');
  };
  // several players are checked at the same time, not one after another
  for (let i = 0; i < Math.min(pool.length, 16) && !q; i += 4) {
    q = await Promise.any(pool.slice(i, i + 4).map(tryOne)).catch(() => null);
    if (!q && spare) break;
  }
  q = q || spare;
  if (!q) return null;
  const byId = await repo.getClubs([...new Set(q.steps.map(s => s.id))]).catch(() => new Map());
  q.steps.forEach(s => { const c = byId.get(s.id); if (c) { s.ar = (c.ar && c.ar !== s.id ? c.ar : '') || s.ar; s.logo = c.logo || ''; } });
  // warm the logo images so they appear immediately
  q.steps.forEach(s => { if (s.logo) { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.src = s.logo; } });
  return q;
}

// the host picks the player himself (secretly, then shows the screen)
async function tbHostQuestion() {
  if (busy) return; stopTBTimer();
  const p = await pickPlayer({ title: 'اختر لاعب كسر التعادل', hint: 'اختر اللاعب بدون ما يشوف المتسابقون الشاشة — تظهر مسيرته نادياً نادياً', used: tbUsed(), hideClubs: true });
  if (!p) return;
  const steps = careerSteps(p);
  if (steps.length < 2) { toast('هذا اللاعب ليس له أندية موثّقة كافية — اختر لاعباً آخر', 'bad'); return; }
  busy = true; drawTBDock('جاري تجهيز المسيرة…');
  try {
    const q = { id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, image: p.image?.url || '', steps: steps.slice(0, 12), shown: 0, revealed: false, host: true };
    const byId = await Promise.race([repo.getClubs([...new Set(q.steps.map(s => s.id))]).catch(() => new Map()), new Promise(r => setTimeout(() => r(new Map()), 6000))]);
    q.steps.forEach(s => { const c = byId.get(s.id); if (c) { s.ar = (c.ar && c.ar !== s.id ? c.ar : '') || s.ar; s.logo = c.logo || ''; } });
    TB().qs.push(q); save();
  } finally { busy = false; draw(); }
  tbRun();
}

async function tbNewQuestion(replace = false) {
  if (busy) return; busy = true; stopTBTimer();
  const tb = TB();
  if (replace && curQ()) tb.qs.pop();
  drawTBDock('جاري اختيار لاعب…');
  let q = null;
  try {
    q = await tbPrefetch();
    tbPrep = null;
    if (q && tbUsed().has(q.id)) q = await tbPrefetch();
    tbPrep = null;
    if (!q) { toast('تعذّر اختيار لاعب الآن — تأكد من الاتصال وحاول مرة أخرى', 'bad'); return; }
    tb.qs.push(q); save();
  } finally { busy = false; draw(); }
  tbRun();
  tbPrefetch(); // get the next one ready while this one plays
}

let tbStep = null;
function tbRun() {
  const q = curQ(); if (!q || q.revealed) return;
  stopTBTimer();
  const tick = () => {
    const q2 = curQ(); if (!q2 || q2.revealed || game.paused) return;
    if (q2.shown >= q2.steps.length) { stopTBTimer(); drawTBDock(); return; }
    q2.shown++; save(); sfx('pick');
    const tile = document.querySelector(`.tb-step[data-k="${q2.shown - 1}"]`);
    if (tile) { tile.outerHTML = stepHTML(q2.steps[q2.shown - 1], q2.shown - 1, true); fitText(document.querySelector('.tb-steps')); }
    // update only the hint so the host's buttons are never replaced under a finger
    const h = document.querySelector('#dock .hint');
    if (h && q2.shown < q2.steps.length) { h.textContent = `المحطة ${q2.shown} من ${q2.steps.length} — من يعرف اللاعب يقوله`; fitText(h.parentElement); }
    else drawTBDock();
    if (q2.shown >= q2.steps.length) stopTBTimer();
  };
  tbStep = tick;
  if (q.shown === 0) tick();
  if (timed() && !viewer()) tbTimer = setInterval(tick, STEP_MS);
}

function stepHTML(st, k, shown) {
  if (!shown) return `<div class="tb-step hid" data-k="${k}"><span class="k">${k + 1}</span><span class="lg"><span class="q">?</span></span></div>`;
  const yrs = st.start ? `${st.start}${st.end && st.end !== st.start ? '–' + st.end : !st.end ? '–' : ''}` : '';
  return `<div class="tb-step on" data-k="${k}"><span class="k">${k + 1}</span><span class="lg">${logoImg({ id: st.id, ar: st.ar, en: st.en, logo: st.logo }, 128)}</span>
    <span class="cn" data-fit="8" data-fit-group="tbcn">${esc(st.ar || st.en)}</span><span class="yr" data-fit="7" data-fit-group="tbyr">${esc(yrs)}${st.loan ? ' · إعارة' : ''}</span></div>`;
}

function drawTB() {
  scrPush();
  const el = document.getElementById('game'); if (!el) return;
  const tb = TB(); const q = tb.qs[tb.qs.length - 1];
  const n = tb.qs.length || 1;
  const t = G.totals(game);
  el.className = 'game tb';
  el.innerHTML = `
    <div class="tb-head"><b data-fit="12">كسر التعادل: اعرف اللاعب من مسيرته</b><span data-fit="9">السؤال ${n} · أول من يفوز بسؤالين يفوز باللعبة ${timed() ? ' · نادٍ جديد كل ٣ ثوانٍ' : ' · المقدم يكشف الأندية واحد واحد'}</span></div>
    <div class="tb-comps">${tb.comps.map(i => { const c = comp(i); const w = tb.wins[i]; return `<div class="tb-c" style="--c:${c.color}">
      <img src="${esc(avSrc(c.avatar, c.color) || SIL(c.color))}" alt=""><div class="tb-c-t"><b data-fit="9" data-fit-group="tbn">${esc(c.name)}</b><small>${t[i].score} نقطة</small></div>
      <span class="wins" aria-label="${w} من 2">${[0, 1].map(k => `<i class="${k < w ? 'on' : ''}"></i>`).join('')}</span></div>`; }).join('')}</div>
    <div class="tb-player ${q?.revealed ? 'rev' : ''}">${q?.revealed
      ? `${playerImg(q.image, q.nameAr)}<div><small>اللاعب هو</small><b data-fit="12">${esc(q.nameAr || q.nameEn)}</b></div>`
      : `<span class="mys">?</span><div><small>${q ? `مسيرته: ${q.steps.length} محطات` : `السؤال ${n}: المقدم يختار لاعباً أو الكمبيوتر`}</small><b data-fit="12">من هو اللاعب؟</b></div>`}</div>
    <div class="tb-steps" style="--n:${q ? q.steps.length : 0}">${q ? q.steps.map((st, k) => stepHTML(st, k, q.revealed || k < q.shown)).join('') : ''}</div>`;
  layoutSteps(el.querySelector('.tb-steps'));
  drawTBDock();
  fitText(el);
}

// choose columns so the tiles are as big as possible in the space left
function layoutSteps(box) {
  if (!box) return;
  const n = box.children.length; if (!n) return;
  const w = box.clientWidth, h = box.clientHeight; let best = 1, bestS = 0;
  for (let c = 1; c <= n; c++) { const r = Math.ceil(n / c); const s = Math.min(w / c, h / r * 1.05); if (s > bestS) { bestS = s; best = c; } }
  box.style.setProperty('--cols', best); box.style.setProperty('--rows', Math.ceil(n / best));
}
addEventListener('resize', () => layoutSteps(document.querySelector('.tb-steps')));

function drawTBDock(msg) {
  const d = document.getElementById('dock'); if (!d) return;
  const tb = TB(); const q = curQ();
  let hint, btns;
  if (msg) { hint = msg; btns = ''; }
  else if (!q) { hint = tb.qs.length ? 'جاهزون للسؤال التالي؟' : 'تعادل! الآن سؤال كسر التعادل'; btns = `<button class="btn" id="tb-host">✍️ المقدم يختار</button><button class="btn primary" id="tb-start">🎲 الكمبيوتر يختار</button>`; }
  else if (!q.revealed) { hint = q.shown < q.steps.length ? `المحطة ${q.shown} من ${q.steps.length} — من يعرف اللاعب يقوله` : 'ظهرت المسيرة كاملة — من هو؟'; btns = `${timed() ? `<button class="btn" id="tb-pause">${game.paused ? 'متابعة' : 'إيقاف'}</button>` : q.shown < q.steps.length ? '<button class="btn" id="tb-next">المحطة التالية</button>' : ''}<button class="btn primary" id="tb-reveal">كشف اللاعب</button>`; }
  else { hint = 'من عرف اللاعب أولاً؟'; btns = tb.comps.map(i => `<button class="btn tb-win" style="--c:${comp(i).color}" data-w="${i}"><span data-fit="9" data-fit-group="tbw">${esc(comp(i).name)}</span></button>`).join('') + `<button class="btn ghost" data-w="-1">لا أحد</button>`; }
  const deciding = q && q.revealed;
  d.innerHTML = `<div class="in ${deciding ? 'decide-row' : ''}">${deciding ? '' : `<button class="btn sm ghost" id="g-menu" aria-label="قائمة المقدم">☰</button>${isStandalone() ? '' : `<button class="btn sm ghost" id="g-fs" aria-label="ملء الشاشة">⛶</button>`}`}<span class="hint" data-fit="9">${esc(hint)}</span>${btns}</div>`;
  d.querySelector('#g-menu') && (d.querySelector('#g-menu').onclick = menu);
  d.querySelector('#g-fs') && (d.querySelector('#g-fs').onclick = toggleFull);
  d.querySelector('#tb-start') && (d.querySelector('#tb-start').onclick = () => tbNewQuestion());
  d.querySelector('#tb-host') && (d.querySelector('#tb-host').onclick = () => tbHostQuestion());
  d.querySelector('#tb-pause') && (d.querySelector('#tb-pause').onclick = () => { game.paused = !game.paused; save(); drawTBDock(); });
  d.querySelector('#tb-reveal') && (d.querySelector('#tb-reveal').onclick = () => { stopTBTimer(); const q2 = curQ(); q2.revealed = true; game.paused = false; save(); sfx('yes'); draw(); });
  d.querySelector('#tb-next') && (d.querySelector('#tb-next').onclick = () => { if (tbStep) tbStep(); else tbRun(); });
  d.querySelectorAll('[data-w]').forEach(b => b.onclick = () => tbDecide(+b.dataset.w));
  fitText(d);
}

function tbDecide(w) {
  const tb = TB(); const q = curQ(); if (!q) return;
  q.winner = w;
  if (w >= 0) { tb.wins[w]++; sfx('treble'); confetti(1500); } else sfx('no');
  if (w >= 0 && tb.wins[w] >= 2) {
    tb.winner = w; tb.done = true; save();
    drawTB(); drawTBDock(`${comp(w).name} فاز بكسر التعادل!`);
    setTimeout(() => finish(), 2600);
    return;
  }
  save(); draw();
}


// ======================================================================
// Random clubs for a 3-club round. Tries to pick three clubs that one real
// player (with verified official appearances) played for, so the round
// always has at least one correct answer; otherwise three random clubs.
// ======================================================================
async function randomClubs() {
  const r = R(); if (r.type !== 'clubs3' || busy) return;
  if (roundLocked(r)) return toast('لا يمكن تغيير الأندية بعد كشف الإجابات');
  busy = true;
  const d = document.querySelector('#dock .hint'); if (d) d.textContent = '🎲 جاري اختيار الأندية…';
  try {
    const usedClubs = new Set(game.rounds.filter(x => x !== r).flatMap(x => (x.clubs || []).map(c => c.club?.id)).filter(Boolean));
    const usedCombos = new Set(game.rounds.filter(x => x !== r && x.clubs).map(x => x.clubs.map(c => c.club?.id).sort().join()));
    const pick = (await repo.randomTrio({ usedClubs, usedCombos })).ids;
    const full = await repo.getClubs(pick);
    for (let k = 0; k < 3; k++) {
      const c = full.get(pick[k]) || PRESET_CLUBS.find(x => x.id === pick[k]);
      r.clubs[k].club = { id: c.id, ar: c.ar, en: c.en, logo: c.customLogo || c.logo || '', country: c.country || '' };
      r.clubs[k].random = true;
    }
    for (const a of r.answers) if (a.player) await computeChecks(r, a);
    save();
  } finally { busy = false; }
  // show the three crests one after another
  const prev = r.clubs.map(x => x.club); r.clubs.forEach(x => { x.club = null; });
  for (let k = 0; k < 3; k++) { r.clubs[k].club = prev[k]; draw(); sfx('pick'); await new Promise(res => setTimeout(res, 450)); }
  save(); draw();
}

window.addEventListener('la3eb-points', () => {
  if (!game || !document.getElementById('game')) return;
  const t = G.totals(game);
  pointsPanel({ comps: game.competitors.map((c, i) => ({ name: c.name, color: c.color, score: t[i].score })), onAdd: (i, d) => { const c = game.competitors[i]; c.adjust = (c.adjust || 0) + d; sfx(d > 0 ? 'yes' : 'no'); save(); draw(); } });
});
