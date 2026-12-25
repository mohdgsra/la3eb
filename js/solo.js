// Solo challenge: three random clubs, name a player who played for all three.
// Every correct answer adds to the streak; a wrong answer ends the run.
import { esc, toast } from './util.js?v=202612251816';
import * as repo from './repo.js?v=202612251816';
import * as db from './db.js?v=202612251816';
import { PRESET_CLUBS } from './clubs.js?v=202612251816';
import { pickPlayer } from './ui-pickers.js?v=202612251816';
import { modal, confirmBox, playerImg, logoImg, sfx, confetti, ICON, preloadSounds, fitText, stopSounds , startMusic, stopMusic, musicOn, setMusicOn } from './ui-common.js?v=202612251816';
import { toggleFull, isStandalone } from './ui-game.js?v=202612251816';

// solo questions use clubs from the big five leagues only
const BIG5_LEAGUES = ['الدوري الإنجليزي', 'الدوري الإسباني', 'الدوري الإيطالي', 'الدوري الألماني', 'الدوري الفرنسي'];
const BIG5 = new Set(PRESET_CLUBS.filter(c => BIG5_LEAGUES.includes(c.league)).map(c => c.id));
const LIVES = 3;            // wrong answers allowed in «أكبر عدد»
// modes: streak with 3 clubs, streak with 2 clubs, «أكبر عدد» with 2 clubs
const MODES = {
  s3: { n: 3, kind: 'streak', title: 'ستريك — ٣ أندية', bestKey: 'soloBest' },
  s2: { n: 2, kind: 'streak', title: 'ستريك — ناديين', bestKey: 'soloBest2' },
  l2: { n: 2, kind: 'list', title: 'أكبر عدد — ناديين', bestKey: 'soloBestList' },
};
let run = null, best = 0, busy = false;
const M = () => MODES[run?.mode] || MODES.s3;
const clubsWord = () => M().n === 2 ? 'الناديين' : 'الأندية الثلاثة';
const forClubs = () => M().n === 2 ? 'للناديين' : 'للأندية الثلاثة';

const newRun = (mode = run?.mode || 's3') => ({ mode, streak: 0, used: [], combos: [], q: null, history: [], startedAt: new Date().toISOString() });
const save = () => db.setMeta('soloRun', run);

export async function mountSolo(view, arg) {
  document.body.classList.add('in-game');
  run = await db.getMeta('soloRun');
  if (run && !run.mode) run.mode = 's3';
  view.innerHTML = `<div class="game solo" id="solo"></div><div class="dock" id="dock"></div>`;
  preloadSounds();
  if (!run) return chooseMode(true);
  best = (await db.getMeta(M().bestKey)) || 0;
  draw();
  if (arg === 'choose') { history.replaceState(null, '', '#solo'); return chooseMode(false, true); }
  if (!run.q) nextQuestion();
}

// pick the solo mode (also from the menu)
function chooseMode(first = false, canContinue = false) {
  const cont = canContinue && run?.q && !['lost', 'over'].includes(run.q.state);
  const m = modal({ title: 'اختر طور اللعب الفردي', onClose: () => { if (first && !run) location.hash = '#home'; else if (run && !run.q) nextQuestion(); }, body: `<div class="mode-pick">
    ${cont ? `<button class="btn primary" data-m="continue"><b>▶ متابعة: ${esc(M().title)}</b><small>${M().kind === 'list' ? `${run.q.found.length} لاعب صحيح حتى الآن` : `الستريك الحالي ${run.streak}`}</small></button>` : ''}
    <button class="btn" data-m="s3"><b>🔥 ستريك — ٣ أندية</b><small>لاعب لعب للأندية الثلاثة. أول خطأ ينهي الستريك.</small></button>
    <button class="btn" data-m="s2"><b>🔥 ستريك — ناديين</b><small>لاعب لعب للناديين. أول خطأ ينهي الستريك.</small></button>
    <button class="btn" data-m="l2"><b>📋 أكبر عدد — ناديين</b><small>ناديين ثابتين: اذكر أكبر عدد من اللاعبين اللي لعبوا للاثنين. عندك ${LIVES} أخطاء.</small></button></div>` });
  m.body.onclick = async e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    if (b.dataset.m === 'continue') { m.close(); return; }
    run = newRun(b.dataset.m); m.close(); save();
    best = (await db.getMeta(M().bestKey)) || 0;
    draw(); nextQuestion();
  };
}
export function unmountSolo() { stopMusic(); document.body.classList.remove('in-game'); stopSounds(); }

async function nextQuestion(skip = false) {
  if (busy) { if (skip) toast('لحظة… جاري اختيار الأندية'); return; }
  busy = true;
  run.q = null; draw(); drawDock(M().n === 2 ? '🎲 جاري اختيار ناديين…' : '🎲 جاري اختيار ثلاثة أندية…');
  try {
    const t = await repo.randomTrio({ n: M().n, minAnswers: M().kind === 'list' ? 8 : 1, usedClubs: new Set(run.history.slice(-4).flatMap(h => h.clubs)), usedCombos: new Set(run.combos), only: BIG5 });
    const full = await repo.getClubs(t.ids);
    run.q = { clubs: t.ids.map(id => { const c = full.get(id) || PRESET_CLUBS.find(x => x.id === id); return { id: c.id, ar: c.ar, en: c.en, logo: c.customLogo || c.logo || '' }; }),
      example: t.example, answers: t.answers, answer: null, checks: null, state: 'ask', found: [], lives: LIVES, misses: [] };
    run.combos.push([...t.ids].sort().join());
    save();
  } catch (e) { toast('تعذّر اختيار الأندية — تأكد من الاتصال', 'bad'); }
  finally { busy = false; }
  draw(true);
}

async function answer() {
  const q = run.q; if (!q || q.state !== 'ask') return;
  const p0 = await pickPlayer({ title: `لاعب لعب ${forClubs()}`, used: new Set(run.used), hideClubs: true });
  if (!p0 || p0.skip) return;
  busy = true; drawDock('جاري التحقق من مسيرة اللاعب…');
  try {
    const p = await repo.getPlayer(p0.id);
    q.answer = { id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, image: p.image?.url || '' };
    q.checks = q.clubs.map(c => { const x = repo.checkPlayerClub(p, c.id); return { result: x.result, reason: x.reason }; });
    q.state = 'reveal'; run.used.push(p.id); save();
  } catch (e) { toast('تعذّر جلب مسيرة اللاعب: ' + e.message, 'bad'); busy = false; drawDock(); return; }
  busy = false;
  draw();
  q.checks.forEach((c, k) => setTimeout(() => sfx(c.result === 'yes' ? 'yes' : 'no'), k * 650 + 150));
  setTimeout(settle, q.checks.length * 650 + 300);
}

function settle() {
  const q = run.q; if (!q || q.state !== 'reveal') return;
  if (M().kind === 'list') {
    if (q.checks.some(c => c.result === 'no')) return listWrong();
    if (q.checks.some(c => c.result === 'uncertain')) { q.state = 'decide'; save(); return draw(); }
    return listRight();
  }
  if (q.checks.some(c => c.result === 'no')) return lose();
  if (q.checks.some(c => c.result === 'uncertain')) { q.state = 'decide'; save(); return draw(); }
  win();
}

async function win() {
  const q = run.q;
  run.streak++; q.state = 'won';
  run.history.push({ clubs: q.clubs.map(c => c.id), player: q.answer.id });
  const record = run.streak > best;
  if (record) { best = run.streak; await db.setMeta(M().bestKey, best); }
  save(); sfx('treble'); confetti(1400); draw();
}

async function lose() {
  const q = run.q; q.state = 'lost'; q.examples = null;
  const final = run.streak;
  db.setMeta('soloHistory', [{ at: new Date().toISOString(), streak: final }, ...((await db.getMeta('soloHistory')) || [])].slice(0, 50));
  save(); sfx('no'); draw();
  // then show real correct answers for these three clubs
  try { q.examples = await repo.trioAnswers(q.clubs.map(c => c.id), { exclude: q.answer ? [q.answer.id] : [], limit: 3 }); }
  catch { q.examples = []; }
  save(); if (run.q === q) draw();
}

// ---------- «أكبر عدد» ----------
function listRight() {
  const q = run.q; q.found.push(q.answer); q.answer = null; q.checks = null; q.state = 'ask';
  run.streak = q.found.length; save(); sfx('yes'); draw();
}
function listWrong() {
  const q = run.q; q.lives--; q.misses.push(q.answer); sfx('no');
  q.lastWrong = q.answer; q.answer = null; q.checks = null;
  if (q.lives <= 0) return listEnd();
  q.state = 'ask'; save(); draw();
  toast(`خطأ — ${q.lastWrong.nameAr || q.lastWrong.nameEn} لم يلعب للناديين. باقي ${q.lives}`, 'bad');
}
async function listEnd() {
  const q = run.q; q.state = 'over'; q.examples = null;
  const score = q.found.length;
  if (score > best) { best = score; await db.setMeta(M().bestKey, best); }
  save(); draw(); if (score) { sfx('win'); confetti(1200); }
  try { q.examples = await repo.trioAnswers(q.clubs.map(c => c.id), { exclude: q.found.map(f => f.id), limit: 9 }); } catch { q.examples = []; }
  save(); if (run.q === q) draw();
}

function restart() { run = newRun(run?.mode); save(); draw(); nextQuestion(); }

// ---------- drawing ----------
function draw(animateClubs = false) {
  const el = document.getElementById('solo'); if (!el) return;
  if (!run) { el.innerHTML = ''; return; }
  if (M().kind === 'list') return drawList(el, animateClubs);
  el.className = 'game solo';
  const q = run?.q;
  const cell = (c, k) => {
    if (!q?.checks || q.state === 'ask') return `<div class="cell"><span class="dot"></span></div>`;
    const ch = q.checks[k]; const cls = ch.result === 'yes' ? 'yes' : ch.result === 'no' ? 'no' : 'unc';
    return `<div class="cell ${cls}" title="${esc(ch.reason)}"><span class="mark" style="animation-delay:${q.state === 'reveal' ? k * .65 : 0}s">${ch.result === 'yes' ? ICON.yes : ch.result === 'no' ? ICON.no : '؟'}</span></div>`;
  };
  el.innerHTML = `
    <div class="solo-stats">
      <div class="st-box fire"><small>الستريك</small><b>🔥 ${run.streak}</b></div>
      <div class="st-box"><small>أفضل ستريك${M().n === 2 ? ' (ناديين)' : ''}</small><b>🏆 ${best}</b></div>
      <div class="st-box"><small>تغيير الأندية</small><b>🎲 ∞</b></div>
    </div>
    <div class="solo-q"><span data-fit="10">اذكر لاعباً لعب مباريات رسمية مع ${clubsWord()}</span></div>
    <div class="slots solo-slots n${M().n}">${q ? q.clubs.map((c, k) => `<div class="slot filled" style="--c:var(--neon2);${animateClubs ? `animation-delay:${k * .25}s` : ''}"><span class="by" data-fit="8" data-fit-group="by"><b>${k + 1}</b></span><span class="lg">${logoImg(c, 128)}</span><span class="cn" data-fit="8" data-fit-group="cn">${esc(c.ar || c.en)}</span></div>`).join('')
      : Array.from({ length: M().n }, (_, i) => i + 1).map(k => `<div class="slot"><span class="by"><b>${k}</b></span><span class="lg"><span class="q">?</span></span><span class="cn muted">…</span></div>`).join('')}</div>
    <div class="answers solo-ans">
      <div class="ans ${q?.answer ? 'has done' : ''} ${q?.state === 'won' ? 'treble' : ''}" style="--c:var(--neon2)" ${q?.state === 'ask' ? 'data-answer role="button" tabindex="0"' : ''}>
        <div class="who"><div class="pimg">${playerImg(q?.answer?.image || '', q?.answer?.nameAr || '')}</div>
          <div class="meta"><small>${q?.state === 'won' ? '<span class="tagT">صحيح! +1</span>' : q?.state === 'lost' ? 'إجابة خاطئة' : 'إجابتك'}</small><b data-fit="9">${q?.answer ? esc(q.answer.nameAr || q.answer.nameEn) : 'اضغط واكتب اللاعب'}</b></div></div>
        <div class="cells" style="--n:${M().n}">${q ? q.clubs.map(cell).join('') : ''}</div>
      </div>
      ${q?.state === 'lost' || q?.state === 'won' ? exampleHTML(q) : ''}
      ${q?.state === 'decide' ? `<div class="solo-note">نادٍ واحد على الأقل مسجّل في مسيرته بدون عدد مباريات موثّق — قرّر أنت.</div>` : ''}
    </div>`;
  el.querySelector('[data-answer]') && (el.querySelector('[data-answer]').onclick = answer);
  drawDock();
  fitText(el);
}

function slotsHTML(q, animateClubs) {
  return `<div class="slots solo-slots n${M().n}">${q ? q.clubs.map((c, k) => `<div class="slot filled" style="--c:var(--neon2);${animateClubs ? `animation-delay:${k * .25}s` : ''}"><span class="by" data-fit="8" data-fit-group="by"><b>${k + 1}</b></span><span class="lg">${logoImg(c, 128)}</span><span class="cn" data-fit="8" data-fit-group="cn">${esc(c.ar || c.en)}</span></div>`).join('')
    : Array.from({ length: M().n }, (_, i) => `<div class="slot"><span class="by"><b>${i + 1}</b></span><span class="lg"><span class="q">?</span></span><span class="cn muted">…</span></div>`).join('')}</div>`;
}
const chip = (e, cls = '') => `<span class="fp ${cls}">${playerImg(e.image, e.nameAr)}<b data-fit="8" data-fit-group="fpn">${esc(e.nameAr || e.nameEn)}</b></span>`;

function drawList(el, animateClubs) {
  const q = run.q;
  const total = q?.answers?.length || 0;
  const over = q?.state === 'over';
  const shown = (q?.found || []).slice(-12);
  const more = (q?.found?.length || 0) - shown.length;
  el.className = 'game solo list';
  el.innerHTML = `
    <div class="solo-stats">
      <div class="st-box fire"><small>لاعبين صحيحين</small><b>✅ ${q?.found?.length || 0}</b></div>
      <div class="st-box"><small>الأخطاء المتبقية</small><b class="lives">${q ? '❤️'.repeat(q.lives) + '🖤'.repeat(LIVES - q.lives) : '❤️❤️❤️'}</b></div>
      <div class="st-box"><small>أفضل رقم</small><b>🏆 ${best}</b></div>
    </div>
    <div class="solo-q"><span data-fit="10">${over ? `النتيجة: ${q.found.length} لاعب` + (total ? ` — في قاعدتي ${total} لاعب لعبوا للناديين` : '') : 'اذكر أكبر عدد من اللاعبين اللي لعبوا مباريات رسمية مع الناديين'}</span></div>
    ${slotsHTML(q, animateClubs)}
    <div class="found-box ${over ? 'over' : ''}">
      ${q?.state === 'reveal' || q?.state === 'decide' ? `<div class="checking">${chip(q.answer)}<span>${q.state === 'decide' ? 'أحد الناديين بدون عدد مباريات موثّق — قرّر أنت' : 'جاري التحقق…'}</span></div>` : ''}
      ${q?.found?.length ? `<div class="fps">${more > 0 ? `<span class="fp more">+${more}</span>` : ''}${shown.map(e => chip(e, 'ok')).join('')}</div>` : (!over ? `<div class="empty-found" data-answer role="button" tabindex="0">اضغط «إدخال لاعب» واكتب أول لاعب</div>` : '')}
      ${over ? `<div class="miss"><small>${q.examples == null ? 'جاري جلب لاعبين فاتوك…' : q.examples.length ? 'لاعبين فاتوك:' : ''}</small>${q.examples?.length ? `<div class="fps">${q.examples.map(e => chip(e, 'missed')).join('')}</div>` : ''}</div>` : ''}
    </div>`;
  el.querySelector('[data-answer]') && (el.querySelector('[data-answer]').onclick = answer);
  drawDock();
  fitText(el);
}

function exampleHTML(q) {
  if (q.state === 'lost') {
    const ex = q.examples;
    return `<div class="solo-end"><b data-fit="11">انتهى الستريك عند ${run.streak}${run.streak === best && best > 0 ? ' — رقمك القياسي 🏆' : ''}</b>
      <small class="ex-t">${ex == null ? 'جاري البحث عن إجابة صحيحة…' : ex.length ? (ex.length > 1 ? 'إجابات صحيحة:' : 'إجابة صحيحة:') : 'لم أجد إجابة محفوظة لهذه الأندية'}</small>
      ${ex?.length ? `<div class="exs">${ex.map(e => `<span class="ex">${playerImg(e.image, e.nameAr)}<b data-fit="9" data-fit-group="exn">${esc(e.nameAr || e.nameEn)}</b></span>`).join('')}</div>` : ''}</div>`;
  }
  return `<div class="solo-end ok"><b data-fit="11">🔥 ستريك ${run.streak}${run.streak === best && best > 1 ? ' — رقم قياسي جديد!' : ''}</b></div>`;
}

function drawDock(msg) {
  if (!msg && run?.q?.state === 'ask') startMusic(); else stopMusic();
  const d = document.getElementById('dock'); if (!d) return;
  const q = run?.q;
  let hint = msg || '', btns = '';
  if (!msg && M().kind === 'list' && q) {
    if (q.state === 'ask') { hint = `لاعبين للناديين — باقي ${q.lives} أخطاء`; btns = `${q.found.length ? `<button class="btn" id="l-end">انتهيت</button>` : `<button class="btn" id="s-skip">🎲 تغيير</button>`}<button class="btn primary" id="s-ans">إدخال لاعب</button>`; }
    else if (q.state === 'decide') { hint = 'هل تُحسب الإجابة صحيحة؟'; btns = `<button class="btn" id="l-no">خطأ</button><button class="btn primary" id="l-yes">صحيحة</button>`; }
    else if (q.state === 'over') { hint = q.found.length >= best && best > 0 ? 'رقم قياسي! 🏆' : 'حاول تكسر رقمك'; btns = `<a class="btn" href="#home">الرئيسية</a><button class="btn primary" id="l-new">ناديين جدد</button>`; }
    else hint = 'جاري التحقق…';
  } else if (!msg) {
    if (!q) hint = '…';
    else if (q.state === 'ask') { hint = `من لعب ${forClubs()}؟`; btns = `<button class="btn" id="s-skip">🎲 تغيير</button><button class="btn primary" id="s-ans">إدخال اللاعب</button>`; }
    else if (q.state === 'decide') { hint = 'هل تُحسب الإجابة صحيحة؟'; btns = `<button class="btn" id="s-no">خطأ</button><button class="btn primary" id="s-yes">صحيحة</button>`; }
    else if (q.state === 'won') { hint = 'أحسنت! جاهز للأندية التالية؟'; btns = `<button class="btn primary" id="s-next">الأندية التالية</button>`; }
    else if (q.state === 'lost') { hint = 'حاول تكسر رقمك'; btns = `<a class="btn" href="#home">الرئيسية</a><button class="btn primary" id="s-again">ابدأ من جديد</button>`; }
    else hint = 'جاري الكشف…';
  }
  d.innerHTML = `<div class="in"><button class="btn sm ghost" id="g-menu" aria-label="القائمة">☰</button>${isStandalone() ? '' : `<button class="btn sm ghost" id="g-fs" aria-label="ملء الشاشة">⛶</button>`}<span class="hint" data-fit="9">${esc(hint)}</span>${btns}</div>`;
  const $ = s => d.querySelector(s);
  $('#g-fs') && ($('#g-fs').onclick = toggleFull);
  $('#g-menu').onclick = menu;
  $('#s-skip') && ($('#s-skip').onclick = () => nextQuestion(true));
  $('#s-ans') && ($('#s-ans').onclick = answer);
  $('#s-next') && ($('#s-next').onclick = () => nextQuestion());
  $('#s-again') && ($('#s-again').onclick = restart);
  $('#s-yes') && ($('#s-yes').onclick = () => win());
  $('#s-no') && ($('#s-no').onclick = () => lose());
  $('#l-yes') && ($('#l-yes').onclick = () => listRight());
  $('#l-no') && ($('#l-no').onclick = () => listWrong());
  $('#l-new') && ($('#l-new').onclick = restart);
  $('#l-end') && ($('#l-end').onclick = async () => { if (await confirmBox('إنهاء الجولة وكشف اللاعبين اللي فاتوك؟')) listEnd(); });
  fitText(d);
}

function menu() {
  const m = modal({ title: 'التحدي الفردي', body: `<div class="row">
    <button class="btn primary" data-a="mode">تغيير الطور (${esc(M().title)})</button>
    <button class="btn" data-a="fs">ملء الشاشة</button>
    <button class="btn" data-a="music">${musicOn() ? '🔇 اقفل موسيقى الخلفية' : '🎵 شغّل موسيقى الخلفية'}</button>
    <button class="btn danger" data-a="restart">بدء تحدٍ جديد (تصفير الستريك)</button>
    <button class="btn" data-a="resetbest">تصفير أفضل ستريك</button>
    <a class="btn ghost" href="#home" data-a="home">الصفحة الرئيسية</a></div>
    <p class="muted small" style="margin-top:12px">${M().kind === 'list' ? `القواعد: ناديين عشوائيين من الدوريات الخمس الكبرى لعب لهما لاعبين كثير. اذكر أكبر عدد من اللاعبين اللي لعبوا مباريات رسمية مع الفريق الأول في الناديين. عندك ${LIVES} أخطاء، ولما تنتهي يطلع لك لاعبين فاتوك.` : `القواعد: ${M().n === 2 ? 'ناديين عشوائيين' : 'ثلاثة أندية عشوائية'} في كل مرة (يوجد دائماً لاعب واحد على الأقل لعب لها). تُحسب الإجابة إذا لعب اللاعب مباريات رسمية مع الفريق الأول في ${clubsWord()}. كل إجابة صحيحة تزيد الستريك، وأول خطأ ينهيه. تقدر تغيّر الأندية كم ما تبي، ولا يتكرر نفس اللاعب. الأندية كلها من الدوريات الخمس الكبرى (الإنجليزي، الإسباني، الإيطالي، الألماني، الفرنسي).`}</p>` });
  m.body.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a; m.close();
    if (a === 'fs') toggleFull();
    if (a === 'mode') chooseMode();
    if (a === 'music') { setMusicOn(!musicOn()); drawDock(); }
    if (a === 'restart' && await confirmBox('بدء تحدٍ جديد من صفر؟')) restart();
    if (a === 'resetbest' && await confirmBox('تصفير أفضل ستريك؟', { danger: true })) { best = 0; await db.setMeta(M().bestKey, 0); draw(); }
  };
}
