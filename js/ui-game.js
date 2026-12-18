// The game screen (follows the reference video) and the final results screen.
import { esc, toast, shuffle } from './util.js?v=202612181247';
import * as G from './game.js?v=202612181247';
import * as repo from './repo.js?v=202612181247';
import * as db from './db.js?v=202612181247';
import { PRESET_CLUBS } from './clubs.js?v=202612181247';
import { pickPlayer, pickClub } from './ui-pickers.js?v=202612181247';
import { avatarSrc as avSrc } from './avatar.js?v=202612181247';
import { modal, confirmBox, playerImg, logoImg, SIL, sfx, confetti, ICON, preloadSounds, fitText, stopSounds } from './ui-common.js?v=202612181247';

let ctx, game, lastTotals = null, busy = false;

export function mountGame(view, c) {
  ctx = c; game = ctx.getGame();
  if (!game) { location.hash = '#home'; return; }
  if (game.status === 'finished') { location.hash = '#results'; return; }
  document.body.classList.add('in-game');
  lastTotals = G.totals(game).map(t => t.score);
  view.innerHTML = `<div class="game" id="game"></div><div class="dock" id="dock"></div>`;
  preloadSounds();
  draw();
  autoPrompt();
}
export function unmountGame() { document.body.classList.remove('in-game'); stopSounds(); document.querySelector('.paused')?.remove(); }

const comp = i => game.competitors[i];
const save = () => ctx.save(game);
const R = () => G.current(game);

function avatarSrc(c) { return avSrc(c.avatar, c.color) || SIL(c.color); }

function scoreboardHTML() {
  const t = G.totals(game);
  const max = Math.max(...t.map(x => x.score));
  return `<div class="scoreboard">${game.competitors.map((c, i) => `
    <div class="sb ${t[i].score === max && max > 0 ? 'lead' : ''}" style="--c:${c.color}" data-sb="${i}">
      <div class="top"><span class="st" title="إجابات صحيحة / خاطئة"><span style="color:var(--neon)">✓${t[i].correct}</span> <span style="color:#ff8a95">✗${t[i].wrong}</span></span>${ICON.crown}</div>
      <div class="pic"><img class="ph ${c.avatar ? (c.avatar.startsWith('gen:') ? 'gen' : '') : 'sil'}" src="${esc(avatarSrc(c))}" alt=""></div>
      <div class="lbl"><span class="sc">${t[i].score}</span><span class="nm" data-fit="9">${esc(c.name)}</span></div>
    </div>`).join('')}</div>`;
}

function roundNoHTML(r) {
  return `<div class="round-no"><small>الجولة</small><b>${r.n}</b><span class="of">من ${game.totalRounds}</span></div>`;
}

function clubsBoard(r) {
  return `<div class="board">${roundNoHTML(r)}<div class="slots">${r.clubs.map((s, i) => {
    const c = comp(s.by);
    if (!s.club) return `<button class="slot" style="--c:${c.color}" data-slot="${i}" aria-label="اختيار ${esc(c.name)}"><span class="by" data-fit="7"><b>${s.slot}</b> <span class="w">دور </span>${esc(c.name)}</span><span class="lg"><span class="q">?</span></span><span class="cn muted" data-fit="8">اضغط للاختيار</span></button>`;
    return `<button class="slot filled" style="--c:${c.color}" data-slot="${i}"><span class="by" data-fit="7"><b>${s.slot}</b> <span class="w">اختيار </span>${esc(c.name)}</span><span class="lg">${logoImg(s.club, 128)}</span><span class="cn" data-fit="8">${esc(s.club.ar || s.club.en)}</span></button>`;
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
        <div class="who"><div class="pimg">${playerImg(a.player?.image || avatarSrc(c), a.player?.nameAr || '')}${a.revealed ? `<span class="pts">${G.points(game, r, a)}</span>` : ''}</div>
          <div class="meta"><small>${esc(c.name)}${treble ? ' <span class="tagT">ثلاثية!</span>' : has && !a.revealed ? ' <span class="ready">جاهز للكشف</span>' : ''}</small><b data-fit="8">${a.skip ? 'لم يُجب' : esc(a.player ? (a.player.nameAr || a.player.nameEn) : '؟')}</b></div></div>
        <div class="cells">${[0, 1, 2].map(k => cellHTML(has && !a.skip ? (a.checks[k] || null) : (a.skip && a.revealed ? { result: 'no', reason: 'لم يُجب' } : null), a.revealed)).join('')}</div>
      </div>${unc.map(k => decideHTML(i, k, r.clubs[k].club, a.checks[k])).join('')}`;
    }
    const has = r.type === 'club' ? !!a.player || a.skip : !!a.club || a.skip;
    const label = r.type === 'club' ? (a.player ? (a.player.nameAr || a.player.nameEn) : a.skip ? 'لم يُجب' : '؟') : (a.club ? (a.club.ar || a.club.en) : a.skip ? 'لم يُجب' : '؟');
    const img = r.type === 'club' ? playerImg(a.player?.image || avatarSrc(c), '') : (a.club ? logoImg(a.club, 58) : playerImg(avatarSrc(c), ''));
    const check = has ? { result: a.skip ? 'no' : a.result, reason: a.reason } : null;
    return `<div class="ans ${has ? 'has' : ''} ${a.revealed ? 'done' : ''}" style="--c:${c.color};--n:1" data-ans="${i}" role="button" tabindex="0">
      <div class="who"><div class="pimg">${img}${a.revealed ? `<span class="pts">${G.points(game, r, a)}</span>` : ''}</div><div class="meta"><small>${esc(c.name)}${has && !a.revealed ? ' <span class="ready">جاهز للكشف</span>' : ''}</small><b data-fit="8">${esc(label)}</b></div></div>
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
  const r = R();
  const el = document.getElementById('game'); if (!el) return;
  el.innerHTML = scoreboardHTML() + (r.type === 'clubs3' ? clubsBoard(r) : promptBoard(r)) + answersHTML(r);
  drawDock();
  wire(el);
  fitText(el);
  el.querySelectorAll('img').forEach(im => im.complete || im.addEventListener('load', () => fitText(el), { once: true }));
  // score gain bubbles
  const t = G.totals(game).map(x => x.score);
  if (lastTotals) t.forEach((v, i) => { const d = v - lastTotals[i]; if (d) { const sb = el.querySelector(`[data-sb="${i}"]`); sb?.insertAdjacentHTML('beforeend', `<span class="gain">${d > 0 ? '+' : ''}${d}</span>`); } });
  lastTotals = t;
}

function nextHint(r) {
  if (r.type === 'clubs3') {
    const s = r.clubs.findIndex(x => !x.club);
    if (s >= 0) return { text: `دور ${comp(r.clubs[s].by).name}: اختر النادي رقم ${s + 1}`, act: () => onSlot(s), label: 'اختيار نادٍ' };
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
  const r = R(), h = nextHint(r);
  const d = document.getElementById('dock'); if (!d) return;
  const out = bannerHTML(r);
  d.innerHTML = `<div class="in"><button class="btn sm ghost" id="g-menu" aria-label="قائمة المقدم">☰</button>${document.fullscreenEnabled || document.webkitFullscreenEnabled ? `<button class="btn sm ghost wide-only" id="g-fs" aria-label="ملء الشاشة" title="ملء الشاشة">⛶</button>` : ''}${out ? `<span class="hint" data-fit="9">${out}</span>` : `<span class="hint" data-fit="9">${esc(h.text)}</span>`}
    ${h.all ? '<button class="btn sm" id="g-all">كشف الكل</button>' : ''}${h.act ? `<button class="btn ${h.primary ? 'primary' : ''}" id="g-act">${esc(h.label)}</button>` : ''}</div>`;
  d.querySelector('#g-menu').onclick = menu;
  d.querySelector('#g-fs') && (d.querySelector('#g-fs').onclick = toggleFull);
  fitText(d);
  d.querySelector('#g-act') && (d.querySelector('#g-act').onclick = h.act);
  d.querySelector('#g-all') && (d.querySelector('#g-all').onclick = revealAll);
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
  const r = R();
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
  game.status = 'finished'; game.finishedAt = new Date().toISOString();
  await ctx.save(game);
  await db.setMeta('currentGame', null);
  location.hash = '#results';
}

function menu() {
  const r = R();
  const m = modal({ title: 'لوحة المقدم', body: `<div class="row">
    <button class="btn" data-a="fs">${document.fullscreenElement ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}</button>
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
    if (a === 'scores') editScores();
    if (a === 'replace') onPrompt();
    if (a === 'auto') autoPrompt(true);
    if (a === 'rounds') changeRounds();
    if (a === 'search') ctx.openSearch();
    if (a === 'end') { if (await confirmBox('إنهاء اللعبة الآن وعرض النتيجة النهائية؟')) finish(); }
    if (a === 'restart') { if (await confirmBox('إعادة اللعبة؟ ستُصفّر النقاط والجولات.', { danger: true, ok: 'إعادة' })) { const ng = G.newGame({ names: game.competitors.map(c => c.name), avatars: game.competitors.map(c => c.avatar), mode: game.mode, rounds: game.totalRounds, scoring: game.scoring }); ctx.setGame(ng); await ctx.save(ng); game = ng; lastTotals = null; draw(); autoPrompt(); } }
    if (a === 'home') location.hash = '#home';
  };
}

export function toggleFull() {
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else { const el = d.documentElement; const f = el.requestFullscreen || el.webkitRequestFullscreen; if (f) Promise.resolve(f.call(el)).catch(() => toast('ملء الشاشة غير مدعوم في هذا المتصفح')); else toast('ملء الشاشة غير مدعوم في هذا المتصفح — في الآيفون: مشاركة ← إضافة إلى الشاشة الرئيسية'); }
}

function togglePause() {
  game.paused = !game.paused; save();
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
      <p>${f.tie ? `الفائزون: ${esc(f.winners.map(i => g.competitors[i].name).join(' و '))}` : 'الفائز باللعبة'}</p></div>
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
    const ng = G.newGame({ names: g.competitors.map(x => x.name), avatars: g.competitors.map(x => x.avatar), mode: g.mode, rounds: g.totalRounds, scoring: g.scoring });
    ctx.setGame(ng); await ctx.save(ng); location.hash = '#game';
  };
}
