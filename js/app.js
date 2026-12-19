// App start, page routing, setup page, history, settings.
import { esc, toast, fmtDate, timed, setTimed } from './util.js?v=202612191906';
import * as db from './db.js?v=202612191906';
import * as G from './game.js?v=202612191906';
import * as wd from './wikidata.js?v=202612191906';
import * as repo from './repo.js?v=202612191906';
import { mountGame, unmountGame, mountResults } from './ui-game.js?v=202612191906';
import { mountSolo, unmountSolo } from './solo.js?v=202612191906';
import { mountJoin, unmountJoin } from './join.js?v=202612191906';
import { mountParty, unmountParty } from './party.js?v=202612191906';
import { mountSearch, mountProfile, mountDB } from './ui-player.js?v=202612191906';
import { avatarSrc, randomSeed, animalOf } from './avatar.js?v=202612191906';
// a seed whose animal differs from the ones already used
function freshSeed(used) { const names = used.filter(v => v?.startsWith('gen:')).map(v => animalOf(+v.slice(4)).name); for (let i = 0; i < 50; i++) { const s = randomSeed(); if (!names.includes(animalOf(s).name)) return s; } return randomSeed(); }
import { modal, confirmBox, SIL, setSound, isSound, stopConfetti, sfx, SOUND_EVENTS, SOUND_LIB, soundPick, setSoundPick, fitText, fitInput, stopSounds } from './ui-common.js?v=202612191906';

let game = null;
const ctx = {
  getGame: () => game,
  setGame: g => { game = g; },
  save: async g => { await db.put('games', g); await db.setMeta('currentGame', g.status === 'playing' ? g.id : null); },
  openProfile: id => { location.hash = '#player/' + id; },
  openSearch: () => { location.hash = '#search'; },
};

const view = document.getElementById('view');

// same links as the bottom tabs, in the top bar (shown in-game, and always on tablets/laptops)
const topnav = document.getElementById('topnav');
if (topnav) topnav.innerHTML = document.getElementById('tabs').innerHTML;
document.getElementById('top-pts')?.addEventListener('click', () => window.dispatchEvent(new Event('la3eb-points')));
document.getElementById('top-menu')?.addEventListener('click', () => document.querySelector('#g-menu, #pdock [data-a="menu"]')?.click());
async function route() {
  const h = decodeURIComponent(location.hash.slice(1)) || 'home';
  const [page, arg] = h.split('/');
  unmountGame(); unmountSolo(); unmountJoin(); unmountParty(); stopConfetti(); document.getElementById('modal-root').innerHTML = '';
  document.body.classList.toggle('fit', ['home', 'setup', 'settings', 'game', 'results', 'solo', 'join', 'party'].includes(page));
  document.body.classList.remove('no-tabs');
  document.querySelectorAll('.tabs a, .topnav a').forEach(a => a.classList.toggle('on', a.dataset.t === (page === 'player' ? 'search' : ['game', 'results', 'setup', 'solo', 'party'].includes(page) ? 'home' : page)));
  window.scrollTo(0, 0);
  if (page === 'game') return mountGame(view, ctx, arg);
  if (page === 'solo') return mountSolo(view, arg);
  if (page === 'join') return mountJoin(view, arg);
  if (page === 'party') return mountParty(view, arg);
  if (page === 'results') return mountResults(view, ctx);
  if (page === 'search') return mountSearch(view, ctx);
  if (page === 'player' && arg) return mountProfile(view, ctx, arg);
  if (page === 'db') return mountDB(view, ctx, arg || 'players');
  if (page === 'history') return mountHistory();
  if (page === 'settings') return mountSettings(arg || 'sound');
  if (page === 'setup') return mountSetup(arg || 'mode');
  return mountHome();
}

// ---------- setup / home ----------
async function loadSetup() {
  const setup = (await db.getMeta('setup')) || { names: ['', '', ''], avatars: ['', '', ''], mode: 'classic', rounds: 10, scoring: { ...G.DEFAULT_SCORING } };
  setup.scoring = { ...G.DEFAULT_SCORING, ...(setup.scoring || {}) };
  let changed = false;
  setup.avatars = setup.avatars || ['', '', ''];
  setup.count = Math.min(G.MAX_COMPS, Math.max(G.MIN_COMPS, setup.count || 3));
  while (setup.names.length < G.MAX_COMPS) setup.names.push('');
  while (setup.avatars.length < G.MAX_COMPS) setup.avatars.push('');
  if (!setup.animalAvatars) { setup.avatars = setup.avatars.map(a => a?.startsWith('gen:') ? '' : a); setup.animalAvatars = true; changed = true; }
  setup.avatars.forEach((a, i) => { if (!a) { setup.avatars[i] = 'gen:' + freshSeed(setup.avatars); changed = true; } });
  if (changed) await db.setMeta('setup', setup);
  return setup;
}
const scoreText = sc => `صحيحة +${sc.perClub}${sc.trebleBonus ? ` · ثلاثية +${sc.trebleBonus}` : ''}${sc.wrongPenalty ? ` · خطأ −${Math.abs(sc.wrongPenalty)}` : ''}`;

async function mountHome() {
  const setup = await loadSetup();
  const playing = game && game.status === 'playing';
  const save = () => db.setMeta('setup', setup);
  view.innerHTML = `<div class="home">
  ${playing ? `<div class="panel resume"><div><b>لديك لعبة جارية</b><div class="muted small">${esc(game.competitors.map(c => c.name).join(' · '))} — الجولة ${game.round} من ${game.totalRounds}</div></div><a class="btn primary sm" href="#game">استئناف اللعبة</a></div>` : ''}
  <div class="home-head"><h2>مين لعب في <em>الثلاثة</em>؟</h2><p>تُختار ثلاثة أندية، ثم يذكر كل متسابق لاعباً لعب للأندية الثلاثة.</p></div>
  <div class="count-row"><span>عدد المتسابقين أو الفرق</span><button class="btn sm" id="cnt-minus" ${setup.count <= G.MIN_COMPS ? 'disabled' : ''} aria-label="أقل">−</button><b id="cnt">${setup.count}</b><button class="btn sm" id="cnt-plus" ${setup.count >= G.MAX_COMPS ? 'disabled' : ''} aria-label="أكثر">+</button></div>
  <div class="comps n${setup.count}" style="--cols:${G.colsFor(setup.count)}">${G.COLORS.slice(0, setup.count).map((c, i) => `
    <div class="comp-card" style="--c:${c.hex}">
      <span class="tag" data-fit="9">المتسابق ${i + 1}</span>
      <div class="av"><img id="av${i}" src="${esc(avatarSrc(setup.avatars[i], c.hex) || SIL(c.hex))}" alt=""></div>
      <input type="text" id="nm${i}" data-fitin maxlength="18" placeholder="الاسم" value="${esc(setup.names[i])}" aria-label="اسم المتسابق ${i + 1}">
      <div class="acts"><button class="btn" data-reroll="${i}">حيوان آخر</button><label class="btn ghost" style="cursor:pointer">صورة<input type="file" accept="image/*" data-av="${i}" hidden></label></div>
    </div>`).join('')}</div>
  <div class="home-opts">
    <a class="opt" href="#setup/mode"><small>نمط اللعب</small><b data-fit="9">${esc(G.MODES[setup.mode]?.short || '')}${setup.mode === 'classic' && setup.randomClubs ? ' · 🎲' : ''}</b></a>
    <a class="opt" href="#setup/rounds"><small>طول الجمعة</small><b data-fit="9">${esc(lengthName(setup.rounds))}</b></a>
    <a class="opt" href="#setup/rounds"><small>النقاط</small><b data-fit="8">${esc(scoreText(setup.scoring))}</b></a>
  </div>
  <div class="start-row"><button class="btn primary start" id="start">ابدأ اللعبة</button><a class="btn start solo-btn" href="#solo/choose">👤 لعب فردي</a><a class="btn start solo-btn" href="#party">🎮 ألعاب أكثر</a></div>
  <a class="join-link" href="#join">📱 عندك رمز غرفة؟ ادخل كمتسابق من جوالك</a></div>`;
  fitText(view);

  view.querySelectorAll('[data-av]').forEach(inp => inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    setup.avatars[+inp.dataset.av] = await resizeImage(f, 320); await save(); mountHome();
  });
  view.querySelectorAll('[data-reroll]').forEach(b => b.onclick = async () => {
    const i = +b.dataset.reroll; setup.avatars[i] = 'gen:' + freshSeed(setup.avatars); await save();
    view.querySelector('#av' + i).src = avatarSrc(setup.avatars[i], G.COLORS[i].hex);
  });
  const maxIn = () => Math.min(17, Math.max(14, innerHeight * .022));
  view.querySelector('#cnt-minus').onclick = async () => { setup.count = Math.max(G.MIN_COMPS, setup.count - 1); await save(); mountHome(); };
  view.querySelector('#cnt-plus').onclick = async () => { setup.count = Math.min(G.MAX_COMPS, setup.count + 1); await save(); mountHome(); };
  Array.from({ length: setup.count }, (_, i) => i).forEach(i => { const inp = view.querySelector('#nm' + i); fitInput(inp, maxIn()); inp.oninput = e => { setup.names[i] = e.target.value; fitInput(inp, maxIn()); save(); }; });
  view.querySelector('#start').onclick = async () => {
    if (playing && !(await confirmBox('توجد لعبة جارية. بدء لعبة جديدة؟ (اللعبة الحالية تبقى في السجل)'))) return;
    const names = setup.names.slice(0, setup.count).map((n, i) => n.trim() || `متسابق ${i + 1}`);
    if (new Set(names).size < names.length) return toast('اكتب أسماء مختلفة للمتسابقين', 'bad');
    const g = G.newGame({ names, avatars: setup.avatars.slice(0, setup.count), mode: setup.mode, rounds: setup.rounds, scoring: setup.scoring, randomClubs: setup.randomClubs });
    g.queue = (await db.getMeta('pendingQueue')) || []; await db.setMeta('pendingQueue', []);
    game = g; await ctx.save(g); location.hash = '#game'; sfx('round');
  };
}

const LENGTHS = [{ n: 5, name: 'قصيرة' }, { n: 10, name: 'الأنسب' }, { n: 15, name: 'طويلة' }];
const lengthName = n => { const l = LENGTHS.find(x => x.n === n); return l ? `${l.name} · ${n}` : `${n} جولة`; };
// game settings on their own page (no scrolling): mode · rounds and points
async function mountSetup(tab) {
  const setup = await loadSetup();
  const save = () => db.setMeta('setup', setup);
  const custom = ![5, 10, 15].includes(setup.rounds);
  const body = tab === 'rounds' ? `
    <div class="set-box"><h3>اختيار الأندية (اللعبة الأصلية)</h3><div class="rounds-chips" style="grid-template-columns:1fr 1fr"><button class="chip ${!setup.randomClubs ? 'on' : ''}" data-rc="0">كل متسابق يختار</button><button class="chip ${setup.randomClubs ? 'on' : ''}" data-rc="1">🎲 عشوائي</button></div></div>
    <div class="set-box"><h3>⏱ الوقت</h3><div class="rounds-chips" style="grid-template-columns:1fr 1fr"><button class="chip ${!timed() ? 'on' : ''}" data-tm="0">بدون وقت</button><button class="chip ${timed() ? 'on' : ''}" data-tm="1">بوقت (عدّاد تنازلي)</button></div></div>
    <div class="set-box"><h3>طول الجمعة</h3><div class="rounds-chips len-chips">${LENGTHS.map(l => `<button class="chip ${setup.rounds === l.n ? 'on' : ''}" data-r="${l.n}"><b>${l.name}</b><small>${l.n} جولات</small></button>`).join('')}<button class="chip ${custom ? 'on' : ''}" data-r="c"><b>عدد آخر</b><small>${custom ? setup.rounds + ' جولة' : 'اختر الرقم'}</small></button></div>
      <input type="number" id="r-custom" min="1" max="100" value="${custom ? setup.rounds : 12}" style="margin-top:8px;${custom ? '' : 'display:none'}" inputmode="numeric" aria-label="عدد الجولات"></div>
    <div class="set-box"><h3>نظام النقاط</h3><div class="score-grid">
      <div><label for="s-perClub">لكل نادٍ صحيح (الأصلية)</label><input type="number" id="s-perClub" value="${setup.scoring.perClub}" inputmode="numeric"></div>
      <div><label for="s-trebleBonus">مكافأة الثلاثية (٣ من ٣)</label><input type="number" id="s-trebleBonus" value="${setup.scoring.trebleBonus}" inputmode="numeric"></div>
      <div><label for="s-perCorrect">إجابة صحيحة (الأنماط الأخرى)</label><input type="number" id="s-perCorrect" value="${setup.scoring.perCorrect}" inputmode="numeric"></div>
      <div><label for="s-wrongPenalty">خصم الإجابة الخاطئة</label><input type="number" id="s-wrongPenalty" value="${setup.scoring.wrongPenalty}" inputmode="numeric"></div></div></div>`
    : `<div class="mode-grid2">${Object.entries(G.MODES).map(([k, m]) => `<button class="mode2 ${setup.mode === k ? 'on' : ''}" data-mode="${k}"><b>${esc(m.name)}${k === 'classic' ? ' ⭐' : ''}</b><span data-fit="9">${esc(m.desc)}</span></button>`).join('')}</div>`;
  view.innerHTML = `<div class="page">
    <div class="page-head"><h2>إعدادات اللعبة</h2></div>
    <div class="seg2"><button class="${tab !== 'rounds' ? 'on' : ''}" data-tab="mode">نمط اللعب</button><button class="${tab === 'rounds' ? 'on' : ''}" data-tab="rounds">الجولات والنقاط</button></div>
    <div class="page-body">${body}</div>
    <div class="page-foot"><a class="btn primary" href="#home">تم ✓</a></div></div>`;
  view.querySelectorAll('[data-tm]').forEach(b => b.onclick = () => { setTimed(b.dataset.tm === '1'); view.querySelectorAll('[data-tm]').forEach(x => x.classList.toggle('on', x === b)); });
  fitText(view);
  view.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { history.replaceState(null, '', '#setup/' + b.dataset.tab); mountSetup(b.dataset.tab); });
  view.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { setup.mode = b.dataset.mode; save(); view.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('on', x === b)); });
  const rc = view.querySelector('#r-custom');
  view.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
    view.querySelectorAll('[data-r]').forEach(x => x.classList.toggle('on', x === b));
    if (b.dataset.r === 'c') { rc.style.display = ''; rc.focus(); setup.rounds = Math.max(1, Math.min(100, +rc.value || 12)); } else { rc.style.display = 'none'; setup.rounds = +b.dataset.r; }
    save();
  });
  view.querySelectorAll('[data-rc]').forEach(b => b.onclick = () => { setup.randomClubs = b.dataset.rc === '1'; save(); view.querySelectorAll('[data-rc]').forEach(x => x.classList.toggle('on', x === b)); });
  if (rc) rc.oninput = () => { setup.rounds = Math.max(1, Math.min(100, +rc.value || 1)); save(); };
  ['perClub', 'trebleBonus', 'perCorrect', 'wrongPenalty'].forEach(k => { const el = view.querySelector('#s-' + k); if (el) el.oninput = e => { setup.scoring[k] = Number(e.target.value) || 0; save(); }; });
}

function resizeImage(file, max) {
  return new Promise((res, rej) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
      res(cv.toDataURL('image/jpeg', .85));
    };
    img.onerror = rej; img.src = url;
  });
}

// ---------- history ----------
async function mountHistory() {
  const games = (await db.all('games')).filter(g => g.rounds?.some(r => r.answers.some(a => a.revealed))).sort((a, b) => a.startedAt < b.startedAt ? 1 : -1);
  view.innerHTML = `<h2 class="h2">سجل الألعاب</h2><p class="sub">كل الألعاب السابقة ونتائجها.</p>
    <div class="list">${games.length ? games.map(g => { const s = G.summary(g); return `<div class="item"><div class="t"><b>${esc(fmtDate(g.startedAt))} · ${esc(G.MODES[g.mode]?.name || '')}${g.status === 'playing' ? ' <span class="badge warn">جارية</span>' : ''}</b>
      <span>${s.players.map(p => `${esc(p.name)} ${p.score}`).join(' · ')} — ${s.tie ? 'تعادل' : 'الفائز: ' + esc(s.winners[0] || '')}</span></div>
      <button class="btn sm" data-g="${esc(g.id)}">${g.status === 'playing' ? 'استئناف' : 'التفاصيل'}</button><button class="btn sm ghost" data-del="${esc(g.id)}" aria-label="حذف">حذف</button></div>`; }).join('') : '<p class="empty">لا توجد ألعاب بعد.</p>'}</div>`;
  view.querySelectorAll('[data-g]').forEach(b => b.onclick = () => {
    const g = games.find(x => x.id === b.dataset.g);
    if (g.status === 'playing') { game = g; location.hash = '#game'; return; }
    const rows = g.rounds.filter(r => r.answers.some(a => a.revealed)).map(r => {
      const head = r.type === 'clubs3' ? r.clubs.map(s => s.club?.ar || '؟').join(' · ') : r.type === 'club' ? r.club?.ar : r.player?.nameAr;
      return `<li><b>الجولة ${r.n}:</b> ${esc(head || '')}<br>${r.answers.map(a => `<span style="color:${g.competitors[a.comp].color}">${esc(g.competitors[a.comp].name)}</span>: ${esc(a.player?.nameAr || a.club?.ar || (a.skip ? 'لم يجب' : '—'))} (${G.points(g, r, a)})`).join(' · ')}</li>`;
    }).join('');
    const m = modal({ title: 'تفاصيل اللعبة', body: `<ul class="src-list">${rows}</ul>`, footer: '<button class="btn primary" data-res>شاشة النتيجة</button>' });
    m.footer.querySelector('[data-res]').onclick = () => { m.close(); game = g; location.hash = '#results'; };
  });
  view.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (await confirmBox('حذف هذه اللعبة من السجل؟', { danger: true, ok: 'حذف' })) { await db.del('games', b.dataset.del); if (game?.id === b.dataset.del) { game = null; await db.setMeta('currentGame', null); } mountHistory(); } });
}

// ---------- settings (tabs, no scrolling) ----------
async function mountSettings(tab) {
  const cfg = db.cloud.cfg || {};
  const tabs = [['sound', 'الأصوات'], ['data', 'قاعدة البيانات'], ['about', 'المصادر']];
  let body = '';
  if (tab === 'data') {
    const counts = { players: (await db.all('players')).length, clubs: (await db.all('clubs')).length, games: (await db.all('games')).length };
    const st = { off: 'غير متصل (الحفظ على هذا الجهاز فقط)', read: 'متصل للقراءة — سجّل الدخول للحفظ أونلاين', on: 'متصل ويحفظ أونلاين', error: 'خطأ في الاتصال', connecting: 'جاري الاتصال…' }[db.cloud.status];
    const siteCfg = !!window.TRIO_CONFIG?.supabase?.url;
    const bv = await db.getMeta('bundleVersion'), bc = await db.getMeta('bundleCount');
    const flags = (await db.getMeta('qflags')) || [];
    body = `<div class="set-box"><h3>قاعدة اللاعبين الجاهزة</h3>
      <p style="margin:0">${bv ? `<b>${bc}</b> لاعب من أندية القمة في الدوريات الخمس الكبرى (حاليين ومعتزلين) + الأجانب في أندية السعودية الكبرى — تحديث ${esc(new Date(bv).toLocaleDateString('ar'))}` : 'لم تُحمَّل بعد — تتحمّل تلقائياً عند فتح الموقع مع الإنترنت'}</p>
      <p class="muted small" style="margin:2px 0 0">المسيرات من ويكي بيانات (Wikidata): يُحسب النادي فقط إذا كان للاعب مباريات رسمية مسجلة مع الفريق الأول.</p>
      <div class="row" style="margin-top:8px"><button class="btn sm" id="db-reload">تحديث القاعدة</button></div></div>
      <div class="set-box"><h3>⚠️ بلاغات الأسئلة (${flags.length})</h3>${flags.length ? `<ul class="src-list">${flags.slice(-30).reverse().map(f => `<li><b>${esc(f.game)}</b>: ${esc(f.q)} — <i>${esc(f.a)}</i>${f.note ? ` ← ${esc(f.note)}` : ''}</li>`).join('')}</ul>
        <div class="row"><button class="btn sm" id="fl-copy">نسخ البلاغات (أرسلها لـ Claude)</button><button class="btn sm ghost" id="fl-clear">مسح</button></div>` : '<p class="muted small" style="margin:0">ما فيه بلاغات. في «ألعاب أكثر» كل سؤال عليه زر «⚠️ بلّغ عن خطأ».</p>'}</div>
      <div class="set-box"><h3>قاعدة البيانات الأونلاين (Supabase)</h3>
      <p style="margin:0">الحالة: <b>${esc(st)}</b> ${db.cloud.queue.length ? `<span class="badge warn">${db.cloud.queue.length} بانتظار الرفع</span>` : ''}</p>
      <p class="muted small" style="margin:2px 0 0">على هذا الجهاز: ${counts.players} لاعب · ${counts.clubs} نادٍ · ${counts.games} لعبة.</p></div>
      ${siteCfg ? '' : `<div class="set-box"><div class="score-grid"><div><label for="sb-url">رابط المشروع (Project URL)</label><input type="url" id="sb-url" dir="ltr" value="${esc(cfg.url || '')}" placeholder="https://xxxx.supabase.co"></div>
        <div><label for="sb-key">المفتاح العام (anon public key)</label><input type="text" id="sb-key" dir="ltr" value="${esc(cfg.anonKey || '')}"></div></div>
        <div class="row" style="margin-top:8px"><button class="btn sm" id="sb-save">حفظ الاتصال</button></div></div>`}
      ${db.cloud.cfg ? (db.cloud.session ? `<div class="set-box"><p style="margin:0 0 8px">مسجّل الدخول: <b dir="ltr">${esc(db.cloud.session.user?.email || '')}</b></p><div class="row"><button class="btn sm" id="sb-sync">مزامنة الآن</button><button class="btn sm ghost" id="sb-out">تسجيل الخروج</button></div></div>` :
        `<div class="set-box"><h3>دخول المقدم (للحفظ أونلاين)</h3><div class="score-grid"><div><label for="sb-em">البريد</label><input type="email" id="sb-em" dir="ltr" autocomplete="username"></div><div><label for="sb-pw">كلمة المرور</label><input type="password" id="sb-pw" dir="ltr" autocomplete="current-password"></div></div><div class="row" style="margin-top:8px"><button class="btn sm primary" id="sb-in">دخول</button></div></div>`) : ''}`;
  } else if (tab === 'about') {
    body = `<ul class="info-list">
      <li><b>Wikidata</b> — هوية اللاعب، المسيرة، عدد المباريات الرسمية مع كل نادٍ، الإعارات، الجنسية، تاريخ الميلاد.</li>
      <li><b>ويكيبيديا و Wikimedia Commons</b> — شعارات الأندية وصور اللاعبين والأعلام.</li>
      <li><b>الأصوات</b> — من myinstants.com و Wikimedia Commons، تُشغَّل مباشرة من الإنترنت. <button class="btn sm ghost" id="snd-src">روابط الأصوات</button></li>
      <li>لا يُستخدم أي مفتاح سري في الموقع، ولا تُخترع أي معلومة: ما لا يمكن توثيقه يظهر «غير مؤكد». ${wd.netLog.length ? `<button class="btn sm ghost" id="netlog-b">أخطاء الاتصال (${wd.netLog.length})</button>` : ''}</li></ul>`;
  } else {
    body = `<div class="toggle-row"><button class="chip ${isSound() ? 'on' : ''}" id="snd">${isSound() ? '🔊 الصوت يعمل' : '🔇 الصوت مغلق'}</button><span class="muted small">اختر صوت كل حدث واضغط ▶ لتسمعه</span></div>
      <div class="snd-list">${SOUND_EVENTS.map(e => `<div class="snd-row"><b>${esc(e.name)}</b>
        <select data-ev="${e.key}" aria-label="${esc(e.name)}">${SOUND_LIB[e.key].map(o => `<option value="${o.id}" ${soundPick(e.key) === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}<option value="none" ${soundPick(e.key) === 'none' ? 'selected' : ''}>بدون صوت</option></select>
        <button class="btn" data-play="${e.key}" aria-label="تشغيل">▶</button></div>`).join('')}</div>`;
  }
  view.innerHTML = `<div class="page">
    <div class="page-head"><h2>الإعدادات</h2></div>
    <div class="seg2">${tabs.map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('')}</div>
    <div class="page-body">${body}</div></div>`;
  fitText(view);
  const $ = q => view.querySelector(q);
  view.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { stopSounds(); history.replaceState(null, '', '#settings/' + b.dataset.tab); mountSettings(b.dataset.tab); });
  // sound tab
  $('#snd') && ($('#snd').onclick = () => { setSound(!isSound()); mountSettings('sound'); });
  view.querySelectorAll('[data-ev]').forEach(sel => sel.onchange = () => { setSoundPick(sel.dataset.ev, sel.value); stopSounds(); sfx(sel.dataset.ev, { force: true }); });
  view.querySelectorAll('[data-play]').forEach(b => b.onclick = () => { stopSounds(); sfx(b.dataset.play, { force: true }); });
  // about tab
  $('#snd-src') && ($('#snd-src').onclick = () => modal({ title: 'مصادر الأصوات', body: `<ul class="src-list">${SOUND_EVENTS.map(e => SOUND_LIB[e.key].filter(o => o.page).map(o => `<li>${esc(e.name)}: <a href="${o.page}" target="_blank" rel="noopener">${esc(o.name)}</a></li>`).join('')).join('')}</ul><p class="muted small">الأصوات للاستخدام الشخصي في اللعبة، وتبقى حقوقها لأصحابها.</p>` }));
  $('#netlog-b') && ($('#netlog-b').onclick = () => modal({ title: 'آخر أخطاء الاتصال', body: `<div class="code">${esc(wd.netLog.map(x => x.at.slice(11, 19) + ' ' + x.error + ' ' + x.url).join('\n'))}</div>` }));
  // data tab
  $('#fl-copy') && ($('#fl-copy').onclick = async () => { const f = (await db.getMeta('qflags')) || []; const txt = f.map(x => `[${x.game} ${x.id}] ${x.q} | الجواب: ${x.a}${x.note ? ' | ملاحظة: ' + x.note : ''}`).join('\n'); try { await navigator.clipboard.writeText(txt); toast('تم النسخ'); } catch { modal({ title: 'البلاغات', body: `<textarea rows="10" style="width:100%">${esc(txt)}</textarea>` }); } });
  $('#fl-clear') && ($('#fl-clear').onclick = async () => { if (await confirmBox('مسح كل البلاغات؟ (الأسئلة المخفية ترجع تطلع)', { danger: true })) { await db.setMeta('qflags', []); mountSettings('data'); } });
  $('#db-reload') && ($('#db-reload').onclick = async e => {
    const b = e.currentTarget; b.disabled = true; await db.setMeta('bundleData', null); await db.setMeta('bundleVersion', null); repo.resetBundle();
    const ix = await repo.loadBundledDB((d, n) => { b.textContent = `جاري التحميل ${d} / ${n}`; });
    toast(ix ? `تم: ${ix.count} لاعب` : 'القاعدة غير متاحة الآن', ix ? 'good' : 'bad'); mountSettings('data');
  });
  $('#sb-save') && ($('#sb-save').onclick = async () => {
    const u = $('#sb-url').value.trim(), k = $('#sb-key').value.trim();
    if (u && !/^https:\/\/.+/.test(u)) return toast('الرابط يجب أن يبدأ بـ https://', 'bad');
    await db.cloud.configure(u, k); toast(db.cloud.status === 'error' ? 'تعذّر الاتصال — تأكد من الرابط والمفتاح' : 'تم الحفظ'); mountSettings('data');
  });
  $('#sb-in') && ($('#sb-in').onclick = async () => {
    try { await db.cloud.signIn($('#sb-em').value.trim(), $('#sb-pw').value); toast('تم الدخول'); mountSettings('data'); } catch (e) { toast(e.message, 'bad'); }
  });
  $('#sb-out') && ($('#sb-out').onclick = async () => { await db.cloud.signOut(); mountSettings('data'); });
  $('#sb-sync') && ($('#sb-sync').onclick = async () => {
    try {
      for (const s of ['players', 'clubs', 'games']) for (const o of await db.all(s)) db.cloud.push(s, o);
      await db.cloud.pull(); toast('تمت المزامنة'); mountSettings('data');
    } catch (e) { toast('فشل: ' + e.message, 'bad'); }
  });
}

// ---------- start ----------
(async function start() {
  const banner = document.getElementById('net-banner');
  wd.onNet(v => { banner.hidden = v && navigator.onLine; });
  addEventListener('offline', () => { banner.hidden = false; });
  addEventListener('online', () => { banner.hidden = true; });
  const dot = document.getElementById('sync-dot');
  db.cloud.on(s => { dot.className = 'sync-dot ' + s; dot.title = { off: 'الحفظ على هذا الجهاز', read: 'قاعدة أونلاين: قراءة فقط', on: 'قاعدة أونلاين متصلة', error: 'خطأ في المزامنة', connecting: 'جاري الاتصال' }[s] || ''; });
  try {
    const id = await db.getMeta('currentGame');
    if (id) { const g = await db.get('games', id); if (g && g.status === 'playing') game = g; }
  } catch (e) { console.warn(e); }
  addEventListener('hashchange', route);
  await route();
  db.cloud.init().catch(() => {});
  setTimeout(() => repo.warmFamous().catch(e => console.warn('famous', e)), 1500);
  setTimeout(() => repo.loadBundledDB().then(ix => ix && repo.loadTrioIndex()).catch(() => {}), 600);
  setTimeout(() => repo.loadTrioIndex().catch(() => {}), 800);
})();
