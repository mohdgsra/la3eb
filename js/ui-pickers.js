// Search pop-ups used by the game: pick a player, pick a club.
import { esc, debounce, year, toast } from './util.js?v=202612191725';
import * as repo from './repo.js?v=202612191725';
import * as db from './db.js?v=202612191725';
import { isOnline } from './wikidata.js?v=202612191725';
import { modal, playerImg, logoImg } from './ui-common.js?v=202612191725';
import { LEAGUE_ORDER, PRESET_CLUBS } from './clubs.js?v=202612191725';
const PRESET_IDS = new Set(PRESET_CLUBS.map(c => c.id));

const SEARCH_ICON = '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>';

export function playerRow(x, { hideClubs } = {}) {
  const club = x.currentClub ? `النادي الحالي: ${x.currentClub}` : x.lastClub ? `آخر نادٍ: ${x.lastClub}` : '';
  const clubs = (x.clubNames || []).length ? 'الأندية: ' + x.clubNames.join('، ') : '';
  return `<button class="res" data-id="${esc(x.id)}">
    ${playerImg(x.image, x.nameAr || x.nameEn)}
    <span class="t"><b>${esc(x.nameAr || x.nameEn)}${x.saved ? ' <span class="badge ok">محفوظ</span>' : x.famous ? ' <span class="badge info">مشهور</span>' : ''}</b>
    <span>${x.nameEn && x.nameAr ? `<bdi>${esc(x.nameEn)}</bdi> · ` : ''}${x.flag ? `<img class="flag" src="${esc(x.flag)}" alt="" referrerpolicy="no-referrer">` : ''}${esc(x.nationality || '')}${x.dob ? ` · مواليد ${esc(year(x.dob))}` : ''}</span>
    ${hideClubs ? '' : `${club ? `<span>${esc(club)}</span>` : ''}${clubs ? `<span>${esc(clubs)}</span>` : ''}`}</span></button>`;
}

// Shared live search (local first, then internet). Calls render(html) and wires clicks to onPick(id).
export function attachPlayerSearch(input, out, onPick, { status, hideClubs } = {}) {
  const row = x => playerRow(x, { hideClubs });
  let seq = 0;
  const run = debounce(async () => {
    const q = input.value.trim(); const my = ++seq;
    if (q.length < 2) { out.innerHTML = ''; if (status) status.textContent = ''; return; }
    const local = await repo.searchPlayersLocal(q);
    if (my !== seq) return;
    const draw = (online, note) => {
      const ids = new Set(local.map(x => x.id));
      const extra = (online || []).filter(x => !ids.has(x.id));
      out.innerHTML = (local.length ? `<div class="sec-t">من قاعدة البيانات واللاعبين المشهورين</div>${local.map(row).join('')}` : '')
        + (extra.length ? `<div class="sec-t">من الإنترنت (Wikidata)</div>${extra.map(row).join('')}` : '')
        + (note ? `<p class="muted small" style="margin-top:10px">${note}</p>` : '');
      if (extra.length > 1) {
        const same = extra.filter(x => (x.nameAr || x.nameEn) === (extra[0].nameAr || extra[0].nameEn)).length > 1;
        if (same) out.insertAdjacentHTML('afterbegin', '<p class="badge warn" style="margin:6px 0">يوجد أكثر من لاعب بنفس الاسم — تأكد من الجنسية وتاريخ الميلاد والصورة قبل الاختيار</p>');
      }
    };
    draw(null, isOnline() ? '<span class="spinner"></span> جاري البحث في الإنترنت…' : '');
    if (!isOnline()) { draw(null, local.length ? 'البحث المباشر غير متاح — تظهر اللاعبين المحفوظين فقط.' : 'لا يوجد اتصال، ولا يوجد لاعب محفوظ بهذا الاسم.'); return; }
    try {
      const online = await repo.searchPlayersOnline(q);
      if (my !== seq) return;
      draw(online, !local.length && !online.length ? 'لم يُعثر على لاعب كرة قدم بهذا الاسم. جرّب تهجئة أخرى بالعربي أو الإنجليزي.' : '');
    } catch (e) {
      if (my !== seq) return;
      draw(null, e.offline ? 'تعذّر الاتصال بمصدر البيانات — تظهر النتائج المحفوظة فقط.' : 'حدث خطأ في البحث: ' + esc(e.message));
    }
  }, 380);
  input.addEventListener('input', run);
  out.addEventListener('click', e => { const b = e.target.closest('.res'); if (b) onPick(b.dataset.id, input.value.trim()); });
  return run;
}

export function pickPlayer({ title = 'اختر اللاعب', hint = '', used = new Set(), allowSkip = false, hideClubs = false } = {}) {
  return new Promise(resolve => {
    let done = false;
    const m = modal({ title, onClose: () => { if (!done) resolve(null); },
      body: `${hint ? `<p class="muted" style="margin-top:0">${esc(hint)}</p>` : ''}
        <div class="search-big">${SEARCH_ICON}<input type="search" id="pp-q" placeholder="اكتب اسم اللاعب بالعربي أو الإنجليزي" autocomplete="off" enterkeyhint="search"></div>
        <div id="pp-out" class="res-list" aria-live="polite"></div>`,
      footer: allowSkip ? '<button class="btn ghost" data-skip>لم يُجب / تخطي (٠ نقاط)</button>' : '' });
    const input = m.body.querySelector('#pp-q'), out = m.body.querySelector('#pp-out');
    setTimeout(() => input.focus(), 60);
    if (allowSkip) m.footer.querySelector('[data-skip]').onclick = () => { done = true; m.close(); resolve({ skip: true }); };
    attachPlayerSearch(input, out, async (id, q) => {
      if (used.has(id)) {
        const ok = await new Promise(r => {
          out.insertAdjacentHTML('afterbegin', `<div class="panel" id="pp-used" style="border-color:var(--amber)"><b>هذا اللاعب استُخدم سابقاً في هذه اللعبة.</b><div class="row" style="margin-top:8px"><button class="btn sm" data-a="1">استخدمه رغم ذلك</button><button class="btn sm ghost" data-a="0">اختر لاعباً آخر</button></div></div>`);
          out.querySelector('#pp-used').onclick = e => { const a = e.target.closest('[data-a]'); if (a) { out.querySelector('#pp-used').remove(); r(a.dataset.a === '1'); } };
        });
        if (!ok) return;
      }
      out.innerHTML = '<p style="text-align:center;padding:20px"><span class="spinner"></span> جاري جلب المسيرة والتحقق من المصادر…</p>';
      try {
        const p = await repo.getPlayer(id);
        db.addSearch(q, id);
        done = true; m.close(); resolve(p);
      } catch (e) {
        out.innerHTML = `<p class="badge bad">تعذّر جلب بيانات اللاعب: ${esc(e.message)}</p>`;
      }
    }, { hideClubs });
  });
}

export function pickClub({ title = 'اختر النادي', disabled = new Set() } = {}) {
  return new Promise(async resolve => {
    let done = false;
    const m = modal({ title, onClose: () => { if (!done) resolve(null); }, wide: true,
      body: `<div class="search-big">${SEARCH_ICON}<input type="search" id="pc-q" placeholder="ابحث عن أي نادٍ بالعربي أو الإنجليزي" autocomplete="off"></div>
        <div id="pc-out"></div><div id="pc-preset"><p style="text-align:center"><span class="spinner"></span></p></div>` });
    const input = m.body.querySelector('#pc-q'), out = m.body.querySelector('#pc-out'), presetEl = m.body.querySelector('#pc-preset');
    setTimeout(() => input.focus(), 60);
    const btn = c => `<button class="club-btn" data-id="${esc(c.id)}" ${disabled.has(c.id) ? 'disabled title="مختار في هذه الجولة"' : ''}>${logoImg(c, 46)}<span>${esc(c.ar || c.en)}</span></button>`;
    const all = new Map();
    const choose = async id => { const c = all.get(id); if (!c) return; done = true; m.close(); resolve(c);
      if (!PRESET_IDS.has(id)) { const old = await db.get('clubs', id); db.put('clubs', { ...(old || {}), ...c, picked: true }); } };
    m.body.addEventListener('click', e => { const b = e.target.closest('.club-btn'); if (b && !b.disabled) choose(b.dataset.id); });
    Promise.all([repo.presetClubs(), db.all('clubs')]).then(([list, saved]) => {
      list.forEach(c => all.set(c.id, c));
      const extra = saved.filter(c => !all.has(c.id) && c.ar && c.picked).sort((a, b) => (b.updatedAt || '') > (a.updatedAt || '') ? 1 : -1);
      extra.forEach(c => all.set(c.id, { ...c, logo: c.customLogo || c.logo || '' }));
      presetEl.innerHTML = (extra.length ? `<div class="sec-t">أندية محفوظة من بحث سابق</div><div class="club-grid">${extra.map(c => btn(all.get(c.id))).join('')}</div>` : '') + LEAGUE_ORDER.map(l => `<div class="sec-t">${esc(l)}</div><div class="club-grid">${list.filter(c => c.league === l).map(btn).join('')}</div>`).join('');
    });
    let seq = 0;
    input.addEventListener('input', debounce(async () => {
      const q = input.value.trim(); const my = ++seq;
      if (q.length < 2) { out.innerHTML = ''; presetEl.hidden = false; return; }
      presetEl.hidden = true;
      out.innerHTML = '<p><span class="spinner"></span> جاري البحث…</p>';
      try {
        const r = await repo.searchClubs(q);
        if (my !== seq) return;
        [...r.local, ...r.online].forEach(c => all.set(c.id, { ...all.get(c.id), ...c }));
        const list = [...r.local, ...r.online].map(c => all.get(c.id));
        out.innerHTML = list.length ? `<div class="club-grid" style="margin-top:12px">${list.map(btn).join('')}</div>` : `<p class="muted">${r.offline ? 'لا يوجد اتصال — ابحث في الأندية المحفوظة فقط.' : 'لم يُعثر على نادٍ بهذا الاسم.'}</p>`;
        // logos for local results not yet fetched
        const need = list.filter(c => !c.logoCheckedAt).map(c => c.id);
        if (need.length) repo.getClubs(need).then(mp => { if (my !== seq) return; mp.forEach((c, id) => { all.set(id, { ...all.get(id), ...c }); }); out.querySelector('.club-grid').innerHTML = list.map(c => btn(all.get(c.id))).join(''); });
      } catch (e) { out.innerHTML = `<p class="badge bad">${esc(e.message)}</p>`; }
    }, 380));
  });
}

export function toastOffline() { toast('لا يوجد اتصال بالإنترنت', 'bad'); }
