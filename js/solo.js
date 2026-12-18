// Solo challenge: three random clubs, name a player who played for all three.
// Every correct answer adds to the streak; a wrong answer ends the run.
import { esc, toast } from './util.js?v=202612181949';
import * as repo from './repo.js?v=202612181949';
import * as db from './db.js?v=202612181949';
import { PRESET_CLUBS } from './clubs.js?v=202612181949';
import { pickPlayer } from './ui-pickers.js?v=202612181949';
import { modal, confirmBox, playerImg, logoImg, sfx, confetti, ICON, preloadSounds, fitText, stopSounds } from './ui-common.js?v=202612181949';
import { toggleFull, isStandalone } from './ui-game.js?v=202612181949';

const SKIPS = 3;            // «تغيير الأندية» per run
let run = null, best = 0, busy = false;

const newRun = () => ({ streak: 0, skips: SKIPS, used: [], combos: [], q: null, history: [], startedAt: new Date().toISOString() });
const save = () => db.setMeta('soloRun', run);

export async function mountSolo(view) {
  document.body.classList.add('in-game');
  best = (await db.getMeta('soloBest')) || 0;
  run = (await db.getMeta('soloRun')) || newRun();
  view.innerHTML = `<div class="game solo" id="solo"></div><div class="dock" id="dock"></div>`;
  preloadSounds();
  draw();
  if (!run.q) nextQuestion();
}
export function unmountSolo() { document.body.classList.remove('in-game'); stopSounds(); }

async function nextQuestion(skip = false) {
  if (busy) return; busy = true;
  if (skip) { run.skips--; }
  run.q = null; draw(); drawDock('🎲 جاري اختيار ثلاثة أندية…');
  try {
    const t = await repo.randomTrio({ usedClubs: new Set(run.history.slice(-4).flatMap(h => h.clubs)), usedCombos: new Set(run.combos) });
    const full = await repo.getClubs(t.ids);
    run.q = { clubs: t.ids.map(id => { const c = full.get(id) || PRESET_CLUBS.find(x => x.id === id); return { id: c.id, ar: c.ar, en: c.en, logo: c.customLogo || c.logo || '' }; }),
      example: t.example, answers: t.answers, answer: null, checks: null, state: 'ask' };
    run.combos.push([...t.ids].sort().join());
    save();
  } catch (e) { toast('تعذّر اختيار الأندية — تأكد من الاتصال', 'bad'); }
  finally { busy = false; }
  draw(true);
}

async function answer() {
  const q = run.q; if (!q || q.state !== 'ask') return;
  const p0 = await pickPlayer({ title: 'لاعب لعب للأندية الثلاثة', used: new Set(run.used), hideClubs: true });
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
  if (q.checks.some(c => c.result === 'no')) return lose();
  if (q.checks.some(c => c.result === 'uncertain')) { q.state = 'decide'; save(); return draw(); }
  win();
}

async function win() {
  const q = run.q;
  run.streak++; q.state = 'won';
  run.history.push({ clubs: q.clubs.map(c => c.id), player: q.answer.id });
  const record = run.streak > best;
  if (record) { best = run.streak; await db.setMeta('soloBest', best); }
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

function restart() { run = newRun(); save(); draw(); nextQuestion(); }

// ---------- drawing ----------
function draw(animateClubs = false) {
  const el = document.getElementById('solo'); if (!el) return;
  const q = run?.q;
  const cell = (c, k) => {
    if (!q?.checks || q.state === 'ask') return `<div class="cell"><span class="dot"></span></div>`;
    const ch = q.checks[k]; const cls = ch.result === 'yes' ? 'yes' : ch.result === 'no' ? 'no' : 'unc';
    return `<div class="cell ${cls}" title="${esc(ch.reason)}"><span class="mark" style="animation-delay:${q.state === 'reveal' ? k * .65 : 0}s">${ch.result === 'yes' ? ICON.yes : ch.result === 'no' ? ICON.no : '؟'}</span></div>`;
  };
  el.innerHTML = `
    <div class="solo-stats">
      <div class="st-box fire"><small>الستريك</small><b>🔥 ${run.streak}</b></div>
      <div class="st-box"><small>أفضل ستريك</small><b>🏆 ${best}</b></div>
      <div class="st-box"><small>تغيير الأندية</small><b>🎲 ${run.skips}</b></div>
    </div>
    <div class="solo-q"><span data-fit="10">اذكر لاعباً لعب مباريات رسمية مع الأندية الثلاثة</span></div>
    <div class="slots solo-slots">${q ? q.clubs.map((c, k) => `<div class="slot filled" style="--c:var(--neon2);${animateClubs ? `animation-delay:${k * .25}s` : ''}"><span class="by" data-fit="8" data-fit-group="by"><b>${k + 1}</b></span><span class="lg">${logoImg(c, 128)}</span><span class="cn" data-fit="8" data-fit-group="cn">${esc(c.ar || c.en)}</span></div>`).join('')
      : [1, 2, 3].map(k => `<div class="slot"><span class="by"><b>${k}</b></span><span class="lg"><span class="q">?</span></span><span class="cn muted">…</span></div>`).join('')}</div>
    <div class="answers solo-ans">
      <div class="ans ${q?.answer ? 'has done' : ''} ${q?.state === 'won' ? 'treble' : ''}" style="--c:var(--neon2)" ${q?.state === 'ask' ? 'data-answer role="button" tabindex="0"' : ''}>
        <div class="who"><div class="pimg">${playerImg(q?.answer?.image || '', q?.answer?.nameAr || '')}</div>
          <div class="meta"><small>${q?.state === 'won' ? '<span class="tagT">صحيح! +1</span>' : q?.state === 'lost' ? 'إجابة خاطئة' : 'إجابتك'}</small><b data-fit="9">${q?.answer ? esc(q.answer.nameAr || q.answer.nameEn) : 'اضغط واكتب اللاعب'}</b></div></div>
        <div class="cells" style="--n:3">${q ? q.clubs.map(cell).join('') : ''}</div>
      </div>
      ${q?.state === 'lost' || q?.state === 'won' ? exampleHTML(q) : ''}
      ${q?.state === 'decide' ? `<div class="solo-note">نادٍ واحد على الأقل مسجّل في مسيرته بدون عدد مباريات موثّق — قرّر أنت.</div>` : ''}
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
  const d = document.getElementById('dock'); if (!d) return;
  const q = run?.q;
  let hint = msg || '', btns = '';
  if (!msg) {
    if (!q) hint = '…';
    else if (q.state === 'ask') { hint = 'من لعب للأندية الثلاثة؟'; btns = `<button class="btn" id="s-skip" ${run.skips ? '' : 'disabled'}>🎲 تغيير (${run.skips})</button><button class="btn primary" id="s-ans">إدخال اللاعب</button>`; }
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
  fitText(d);
}

function menu() {
  const m = modal({ title: 'التحدي الفردي', body: `<div class="row">
    <button class="btn" data-a="fs">ملء الشاشة</button>
    <button class="btn danger" data-a="restart">بدء تحدٍ جديد (تصفير الستريك)</button>
    <button class="btn" data-a="resetbest">تصفير أفضل ستريك</button>
    <a class="btn ghost" href="#home" data-a="home">الصفحة الرئيسية</a></div>
    <p class="muted small" style="margin-top:12px">القواعد: ثلاثة أندية عشوائية في كل مرة (يوجد دائماً لاعب واحد على الأقل لعب لها). تُحسب الإجابة إذا لعب اللاعب مباريات رسمية مع الفريق الأول في الأندية الثلاثة. كل إجابة صحيحة تزيد الستريك، وأول خطأ ينهيه. عندك ${SKIPS} مرات لتغيير الأندية في كل تحدٍ، ولا يتكرر نفس اللاعب.</p>` });
  m.body.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a; m.close();
    if (a === 'fs') toggleFull();
    if (a === 'restart' && await confirmBox('بدء تحدٍ جديد من صفر؟')) restart();
    if (a === 'resetbest' && await confirmBox('تصفير أفضل ستريك؟', { danger: true })) { best = 0; await db.setMeta('soloBest', 0); draw(); }
  };
}
