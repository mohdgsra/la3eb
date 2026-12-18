// App start, page routing, setup page, history, settings.
import { esc, toast, fmtDate } from './util.js?v=202612181205';
import * as db from './db.js?v=202612181205';
import * as G from './game.js?v=202612181205';
import * as wd from './wikidata.js?v=202612181205';
import * as repo from './repo.js?v=202612181205';
import { mountGame, unmountGame, mountResults } from './ui-game.js?v=202612181205';
import { mountSearch, mountProfile, mountDB } from './ui-player.js?v=202612181205';
import { avatarSrc, randomSeed, animalOf } from './avatar.js?v=202612181205';
// a seed whose animal differs from the ones already used
function freshSeed(used) { const names = used.filter(v => v?.startsWith('gen:')).map(v => animalOf(+v.slice(4)).name); for (let i = 0; i < 50; i++) { const s = randomSeed(); if (!names.includes(animalOf(s).name)) return s; } return randomSeed(); }
import { modal, confirmBox, SIL, setSound, isSound, stopConfetti, SOUND_FILES, sfx } from './ui-common.js?v=202612181205';

let game = null;
const ctx = {
  getGame: () => game,
  setGame: g => { game = g; },
  save: async g => { await db.put('games', g); await db.setMeta('currentGame', g.status === 'playing' ? g.id : null); },
  openProfile: id => { location.hash = '#player/' + id; },
  openSearch: () => { location.hash = '#search'; },
};

const view = document.getElementById('view');

async function route() {
  const h = decodeURIComponent(location.hash.slice(1)) || 'home';
  const [page, arg] = h.split('/');
  unmountGame(); stopConfetti(); document.getElementById('modal-root').innerHTML = '';
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.t === (page === 'player' ? 'search' : page === 'game' || page === 'results' ? 'home' : page)));
  window.scrollTo(0, 0);
  if (page === 'game') return mountGame(view, ctx);
  if (page === 'results') return mountResults(view, ctx);
  if (page === 'search') return mountSearch(view, ctx);
  if (page === 'player' && arg) return mountProfile(view, ctx, arg);
  if (page === 'db') return mountDB(view, ctx, arg || 'players');
  if (page === 'history') return mountHistory();
  if (page === 'settings') return mountSettings();
  return mountHome();
}

// ---------- setup / home ----------
const HERO_ART = `<svg viewBox="0 0 320 200" aria-hidden="true">
  <defs><linearGradient id="hp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f5a2a"/><stop offset="1" stop-color="#0b2412"/></linearGradient></defs>
  <rect width="320" height="200" fill="url(#hp)"/>
  ${Array.from({ length: 8 }, (_, i) => `<rect x="${i * 40}" width="20" height="200" fill="#ffffff07"/>`).join('')}
  <g stroke="#c8ff3c44" fill="none" stroke-width="2"><rect x="10" y="10" width="300" height="180" rx="4"/><line x1="160" y1="10" x2="160" y2="190"/><circle cx="160" cy="100" r="30"/></g>
  ${[['#ff8a1f', 40], ['#2f8cff', 125], ['#a45cff', 210]].map(([c, x], i) => `<g transform="translate(${x} 34)"><rect width="70" height="78" rx="10" fill="#0b1912" stroke="${c}" stroke-width="3"/><rect x="12" y="-9" width="46" height="16" rx="4" fill="${c}"/><text x="35" y="3" font-size="10" font-weight="800" fill="#fff" text-anchor="middle" font-family="Cairo">${i + 1}</text><text x="35" y="56" font-size="40" font-weight="900" fill="#c8ff3c" text-anchor="middle" font-family="Cairo">?</text></g>`).join('')}
  ${[0, 1, 2].map(i => `<g transform="translate(${62 + i * 85} 140)"><circle r="17" fill="${i === 1 ? '#ff3b4f' : '#c8ff3c'}"/>${i === 1 ? '<path d="M-6 -6l12 12M6 -6l-12 12" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/>' : '<path d="M-7 0l5 5 9-10" stroke="#0b1a05" stroke-width="3.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'}</g>`).join('')}
</svg>`;

async function mountHome() {
  const setup = (await db.getMeta('setup')) || { names: ['', '', ''], avatars: ['', '', ''], mode: 'classic', rounds: 10, scoring: { ...G.DEFAULT_SCORING } };
  const playing = game && game.status === 'playing';
  const save = () => db.setMeta('setup', setup);
  let changed = false;
  setup.avatars = setup.avatars || ['', '', ''];
  if (!setup.animalAvatars) { setup.avatars = setup.avatars.map(a => a?.startsWith('gen:') ? '' : a); setup.animalAvatars = true; changed = true; }
  setup.avatars.forEach((a, i) => { if (!a) { setup.avatars[i] = 'gen:' + freshSeed(setup.avatars); changed = true; } });
  if (changed) await save();
  const custom = ![5, 10, 15, 20].includes(setup.rounds);
  view.innerHTML = `
  ${playing ? `<div class="panel resume"><div><b>لديك لعبة جارية</b><div class="muted small">${esc(game.competitors.map(c => c.name).join(' · '))} — الجولة ${game.round} من ${game.totalRounds}</div></div><a class="btn primary" href="#game">استئناف اللعبة</a></div>` : ''}
  <section class="hero">
    <div><h2>مين لعب في <em>الثلاثة</em>؟</h2>
      <p>كل متسابق يختار نادياً، ثم يذكر كل واحد لاعباً لعب لأكبر عدد من الأندية الثلاثة. اللعبة تتحقق من المسيرة الحقيقية للاعب من المصادر وتعطي ✓ أو ✗ لكل نادٍ.</p>
      <div class="row"><span class="badge ok">٣ متسابقين</span><span class="badge info">بحث عربي وإنجليزي</span><span class="badge">مسيرات موثّقة بالمصادر</span></div></div>
    <div class="hero-art">${HERO_ART}</div>
  </section>

  <div class="panel"><h3>المتسابقون</h3><div class="grid3">${G.COLORS.map((c, i) => `
    <div class="comp-setup" style="--c:${c.hex}"><div class="av-pick">
      <img class="avatar" id="av${i}" src="${esc(avatarSrc(setup.avatars[i], c.hex) || SIL(c.hex))}" alt="">
      <div><span class="tag">المتسابق ${i + 1} · ${c.name}</span><div class="row" style="gap:6px;margin-top:4px">
        <button class="btn sm" data-reroll="${i}">حيوان آخر</button>
        <label class="btn sm ghost" style="cursor:pointer">صورة<input type="file" accept="image/*" data-av="${i}" hidden></label></div></div></div>
      <input type="text" id="nm${i}" maxlength="18" placeholder="اسم المتسابق ${i + 1}" value="${esc(setup.names[i])}" aria-label="اسم المتسابق ${i + 1}">
    </div>`).join('')}</div></div>

  <div class="panel"><h3>نمط اللعب</h3><div class="mode-grid">${Object.entries(G.MODES).map(([k, m]) => `<button class="mode ${setup.mode === k ? 'on' : ''}" data-mode="${k}"><b>${esc(m.name)}${k === 'classic' ? ' <span class="badge ok">الرئيسي</span>' : ''}</b><span>${esc(m.desc)}</span></button>`).join('')}</div></div>

  <div class="panel"><h3>عدد الجولات</h3><div class="chips">${[5, 10, 15, 20].map(n => `<button class="chip ${setup.rounds === n ? 'on' : ''}" data-r="${n}">${n}</button>`).join('')}
    <button class="chip ${custom ? 'on' : ''}" data-r="c">عدد آخر</button><input type="number" id="r-custom" min="1" max="100" value="${custom ? setup.rounds : 12}" style="width:110px;${custom ? '' : 'display:none'}" inputmode="numeric"></div>
    <details class="sum" style="margin-top:12px"><summary>نظام النقاط</summary>
      <div class="grid3" style="margin-top:8px">
        <div><label class="f">لكل نادٍ صحيح (الأصلية)</label><input type="number" id="s-perClub" value="${setup.scoring.perClub}"></div>
        <div><label class="f">مكافأة الثلاثية (٣ من ٣)</label><input type="number" id="s-trebleBonus" value="${setup.scoring.trebleBonus}"></div>
        <div><label class="f">إجابة صحيحة (الأنماط الأخرى)</label><input type="number" id="s-perCorrect" value="${setup.scoring.perCorrect}"></div>
        <div><label class="f">خصم الإجابة الخاطئة</label><input type="number" id="s-wrongPenalty" value="${setup.scoring.wrongPenalty}"></div>
      </div><p class="muted small">الافتراضي: إجابة صحيحة +١، خاطئة ٠.</p></details>
  </div>
  <button class="btn primary big" id="start" style="width:100%">ابدأ اللعبة</button>`;

  view.querySelectorAll('[data-av]').forEach(inp => inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    setup.avatars[+inp.dataset.av] = await resizeImage(f, 320); await save(); mountHome();
  });
  view.querySelectorAll('[data-reroll]').forEach(b => b.onclick = async () => {
    const i = +b.dataset.reroll; setup.avatars[i] = 'gen:' + freshSeed(setup.avatars); await save();
    view.querySelector('#av' + i).src = avatarSrc(setup.avatars[i], G.COLORS[i].hex);
  });
  [0, 1, 2].forEach(i => view.querySelector('#nm' + i).oninput = e => { setup.names[i] = e.target.value; save(); });
  view.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { setup.mode = b.dataset.mode; save(); view.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('on', x === b)); });
  const rc = view.querySelector('#r-custom');
  view.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
    view.querySelectorAll('[data-r]').forEach(x => x.classList.toggle('on', x === b));
    if (b.dataset.r === 'c') { rc.style.display = ''; rc.focus(); setup.rounds = Math.max(1, Math.min(100, +rc.value || 12)); } else { rc.style.display = 'none'; setup.rounds = +b.dataset.r; }
    save();
  });
  rc.oninput = () => { setup.rounds = Math.max(1, Math.min(100, +rc.value || 1)); save(); };
  ['perClub', 'trebleBonus', 'perCorrect', 'wrongPenalty'].forEach(k => view.querySelector('#s-' + k).oninput = e => { setup.scoring[k] = Number(e.target.value) || 0; save(); });
  view.querySelector('#start').onclick = async () => {
    if (playing && !(await confirmBox('توجد لعبة جارية. بدء لعبة جديدة؟ (اللعبة الحالية تبقى في السجل)'))) return;
    const names = setup.names.map((n, i) => n.trim() || `متسابق ${i + 1}`);
    if (new Set(names).size < 3) return toast('اكتب أسماء مختلفة للمتسابقين', 'bad');
    const g = G.newGame({ names, avatars: setup.avatars, mode: setup.mode, rounds: setup.rounds, scoring: setup.scoring });
    g.queue = (await db.getMeta('pendingQueue')) || []; await db.setMeta('pendingQueue', []);
    game = g; await ctx.save(g); location.hash = '#game'; sfx('round');
  };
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

// ---------- settings ----------
async function mountSettings() {
  const cfg = db.cloud.cfg || {};
  const counts = { players: (await db.all('players')).length, clubs: (await db.all('clubs')).length, games: (await db.all('games')).length };
  const st = { off: 'غير متصل (الحفظ على هذا الجهاز فقط)', read: 'متصل للقراءة — سجّل الدخول للحفظ أونلاين', on: 'متصل ويحفظ أونلاين', error: 'خطأ في الاتصال', connecting: 'جاري الاتصال…' }[db.cloud.status];
  const siteCfg = !!window.TRIO_CONFIG?.supabase?.url;
  view.innerHTML = `<h2 class="h2">الإعدادات</h2>
  <div class="panel"><h3>قاعدة البيانات الأونلاين (Supabase)</h3>
    <p>الحالة: <b>${esc(st)}</b> ${db.cloud.queue.length ? `<span class="badge warn">${db.cloud.queue.length} بانتظار الرفع</span>` : ''}</p>
    <p class="muted small">على هذا الجهاز: ${counts.players} لاعب · ${counts.clubs} نادٍ · ${counts.games} لعبة.</p>
    ${siteCfg ? '<p class="muted small">إعدادات الاتصال مضبوطة في الموقع.</p>' : `
    <label class="f">رابط المشروع (Project URL)</label><input type="url" id="sb-url" dir="ltr" value="${esc(cfg.url || '')}" placeholder="https://xxxx.supabase.co">
    <label class="f">المفتاح العام (anon public key)</label><input type="text" id="sb-key" dir="ltr" value="${esc(cfg.anonKey || '')}">
    <div class="row" style="margin-top:10px"><button class="btn" id="sb-save">حفظ الاتصال</button></div>`}
    ${db.cloud.cfg ? (db.cloud.session ? `<p>مسجّل الدخول: <b dir="ltr">${esc(db.cloud.session.user?.email || '')}</b></p><div class="row"><button class="btn" id="sb-sync">مزامنة الآن</button><button class="btn ghost" id="sb-out">تسجيل الخروج</button></div>` :
      `<h3 style="margin-top:16px">دخول المقدم (للحفظ أونلاين)</h3><label class="f">البريد</label><input type="email" id="sb-em" dir="ltr" autocomplete="username"><label class="f">كلمة المرور</label><input type="password" id="sb-pw" dir="ltr" autocomplete="current-password"><div class="row" style="margin-top:10px"><button class="btn primary" id="sb-in">دخول</button></div>`) : ''}
  </div>
  <div class="panel"><h3>الصوت</h3><div class="row"><button class="chip ${isSound() ? 'on' : ''}" id="snd">${isSound() ? 'الصوت يعمل' : 'الصوت مغلق'}</button>
    <button class="btn sm" data-try="yes">جرّب: صحيح</button><button class="btn sm" data-try="no">جرّب: خطأ</button><button class="btn sm" data-try="treble">جرّب: ثلاثية</button><button class="btn sm" data-try="round">جرّب: صافرة</button><button class="btn sm" data-try="win">جرّب: الفوز</button></div>
    <p class="muted small">الأصوات من Wikimedia Commons:</p><ul class="src-list">${Object.values(SOUND_FILES).map(f => `<li><a href="${f.page}" target="_blank" rel="noopener">${esc(f.credit)}</a></li>`).join('')}</ul></div>
  <div class="panel"><h3>مصادر المعلومات</h3><ul class="src-list">
    <li><b>Wikidata</b> — هوية اللاعب، المسيرة، عدد المباريات الرسمية مع كل نادٍ، الإعارات، الجنسية، تاريخ الميلاد.</li>
    <li><b>ويكيبيديا</b> — شعارات الأندية (صورة صندوق المعلومات) وروابط المقالات.</li>
    <li><b>Wikimedia Commons</b> — صور اللاعبين والأعلام مع صفحة الترخيص لكل صورة.</li></ul>
    ${wd.netLog.length ? `<details class="sum"><summary>آخر أخطاء الاتصال (${wd.netLog.length})</summary><div class="code" id="netlog">${esc(wd.netLog.map(x => x.at.slice(11, 19) + ' ' + x.error + ' ' + x.url).join('\n'))}</div></details>` : ''}
    <p class="muted small">لا يُستخدم أي مفتاح سري في الموقع. لا تُخترع أي معلومة: ما لا يمكن توثيقه يظهر «غير مؤكد».</p></div>`;
  view.querySelector('#sb-save') && (view.querySelector('#sb-save').onclick = async () => {
    const u = view.querySelector('#sb-url').value.trim(), k = view.querySelector('#sb-key').value.trim();
    if (u && !/^https:\/\/.+/.test(u)) return toast('الرابط يجب أن يبدأ بـ https://', 'bad');
    await db.cloud.configure(u, k); toast(db.cloud.status === 'error' ? 'تعذّر الاتصال — تأكد من الرابط والمفتاح' : 'تم الحفظ'); mountSettings();
  });
  view.querySelector('#sb-in') && (view.querySelector('#sb-in').onclick = async () => {
    try { await db.cloud.signIn(view.querySelector('#sb-em').value.trim(), view.querySelector('#sb-pw').value); toast('تم الدخول'); mountSettings(); } catch (e) { toast(e.message, 'bad'); }
  });
  view.querySelector('#sb-out') && (view.querySelector('#sb-out').onclick = async () => { await db.cloud.signOut(); mountSettings(); });
  view.querySelector('#sb-sync') && (view.querySelector('#sb-sync').onclick = async () => {
    try {
      for (const s of ['players', 'clubs', 'games']) for (const o of await db.all(s)) db.cloud.push(s, o);
      await db.cloud.pull(); toast('تمت المزامنة'); mountSettings();
    } catch (e) { toast('فشل: ' + e.message, 'bad'); }
  });
  view.querySelector('#snd').onclick = () => { setSound(!isSound()); mountSettings(); };
  view.querySelectorAll('[data-try]').forEach(b => b.onclick = () => sfx(b.dataset.try));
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
})();
