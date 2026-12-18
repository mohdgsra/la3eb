// Search page, player profile, database management.
import { esc, fmtDate, year, ageFrom, toast, debounce, matchScore } from './util.js?v=202612181502';
import * as repo from './repo.js?v=202612181502';
import * as db from './db.js?v=202612181502';
import { isOnline } from './wikidata.js?v=202612181502';
import { attachPlayerSearch } from './ui-pickers.js?v=202612181502';
import { modal, confirmBox, playerImg, logoImg } from './ui-common.js?v=202612181502';

let ctx;
const SEARCH_ICON = '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>';

// ---------- search page ----------
export async function mountSearch(view, c) {
  ctx = c;
  const recent = (await db.all('searches')).sort((a, b) => a.at < b.at ? 1 : -1).slice(0, 12);
  view.innerHTML = `<h2 class="h2">ابحث عن أي لاعب</h2>
    <p class="sub">بالعربي أو الإنجليزي، وبأي تهجئة (مثل: محمد صلاح، Mo Salah، مو صلاح). نبحث في قاعدة البيانات أولاً ثم في الإنترنت.</p>
    <div class="search-big">${SEARCH_ICON}<input type="search" id="s-q" placeholder="اسم اللاعب…" autocomplete="off" enterkeyhint="search" autofocus></div>
    <div id="s-out" class="res-list" aria-live="polite"></div>
    ${recent.length ? `<div class="sec-t" style="margin-top:20px">عمليات بحث سابقة</div><div class="chips">${[...new Set(recent.map(r => r.q))].map(q => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>` : ''}`;
  const input = view.querySelector('#s-q'), out = view.querySelector('#s-out');
  const run = attachPlayerSearch(input, out, (id, q) => { db.addSearch(q, id); location.hash = '#player/' + id; });
  view.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { input.value = b.dataset.q; run(); });
  setTimeout(() => input.focus(), 50);
}

// ---------- profile ----------
function yrs(t) {
  const a = year(t.start), b = t.end ? year(t.end) : 'الآن';
  return a ? (a === b ? a : `${a} – ${b}`) : (t.end ? year(t.end) : '');
}
const STATUS = {
  verified: '<span class="badge ok">موثّق</span>', uncertain: '<span class="badge warn">غير مؤكد</span>',
  no_appearance: '<span class="badge bad">بدون مباريات رسمية</span>',
};

function facts(p) {
  const clubs = p.career.filter(t => t.kind === 'club' && t.status === 'verified');
  const apps = clubs.reduce((s, t) => s + (t.apps || 0), 0);
  const goals = clubs.reduce((s, t) => s + (t.goals || 0), 0);
  const senior = p.international.filter(t => !/under|olympic|u-?\d\d|b team/i.test(t.nameEn) && t.status === 'verified');
  const caps = senior.reduce((s, t) => s + (t.apps || 0), 0), ig = senior.reduce((s, t) => s + (t.goals || 0), 0);
  return { clubs: clubs.length, apps, goals, caps, ig, loans: p.career.filter(t => t.anyLoan && t.status === 'verified').length, senior };
}

export async function mountProfile(view, c, id) {
  ctx = c;
  view.innerHTML = '<p style="text-align:center;padding:40px"><span class="spinner"></span> جاري تحميل الملف…</p>';
  let p;
  try { p = await repo.getPlayer(id); }
  catch (e) { view.innerHTML = `<div class="panel"><b>تعذّر تحميل اللاعب.</b><p class="muted">${esc(e.message)}</p><a class="btn" href="#search">رجوع للبحث</a></div>`; return; }
  const clubMap = await repo.getClubs(p.career.map(t => t.teamId));
  const f = facts(p);
  const age = ageFrom(p.dob, p.dod);
  const counted = p.career.filter(t => t.kind === 'club' && (t.status === 'verified' || p.manual?.[t.teamId]?.value === 'yes'));
  const other = p.career.filter(t => !counted.includes(t));
  const game = ctx.getGame();
  const tl = t => {
    const cl = { ...(clubMap.get(t.teamId) || {}), ar: t.nameAr || clubMap.get(t.teamId)?.ar, en: t.nameEn };
    const man = p.manual?.[t.teamId];
    return `<div class="tl ${t.anyLoan ? 'loan' : ''}">${logoImg(cl, 48)}<div class="t"><b>${esc(t.nameAr || t.nameEn)}</b>${t.anyLoan ? ' <span class="badge info">إعارة</span>' : ''} ${man ? `<span class="badge ${man.value === 'yes' ? 'ok' : 'bad'}">قرار المقدم: ${man.value === 'yes' ? 'لعب' : 'لم يلعب'}</span>` : STATUS[t.status] || ''}
      <div class="n">${t.apps != null ? `${t.apps} مباراة` : 'عدد المباريات غير مسجل'}${t.goals != null ? ` · ${t.goals} هدف` : ''}${t.kind === 'youth' ? ' · فريق شباب/رديف' : ''}${t.removedAtSource ? ' · حُذف من المصدر، يحتاج مراجعة' : ''}</div></div><span class="yrs">${esc(yrs(t))}</span></div>`;
  };
  view.innerHTML = `
  <div class="panel prof-hero">
    ${playerImg(p.image?.url, p.nameAr, 'ph')}
    <div>
      <h2>${esc(p.nameAr || p.nameEn)}</h2><div class="en">${esc(p.nameEn)}</div>
      <p class="muted" style="margin:6px 0">${esc(p.descAr || p.descEn || '')}</p>
      <div class="row">${p.nationalities.map(n => `<span class="badge">${n.flag ? `<img class="flag" src="${esc(n.flag)}" alt="" referrerpolicy="no-referrer" style="width:20px;height:14px;object-fit:cover">` : ''}${esc(n.ar)}</span>`).join('')}
        ${p.retired ? '<span class="badge">معتزل / بدون نادٍ حالي</span>' : ''} <span class="badge ok">محفوظ في قاعدة البيانات</span></div>
      <div class="facts">
        <div class="fact"><small>تاريخ الميلاد</small><b>${p.dob ? esc(fmtDate(p.dob)) : '—'}</b>${age != null ? `<span class="muted small"> (${p.dod ? 'توفي عن' : 'العمر'} ${age})</span>` : ''}</div>
        <div class="fact"><small>المركز</small><b>${esc(p.positions.join('، ') || '—')}</b></div>
        <div class="fact"><small>${p.currentClub ? 'النادي الحالي' : 'آخر نادٍ'}</small><b>${esc(p.lastClub?.ar || '—')}</b></div>
        ${p.birthplace ? `<div class="fact"><small>مكان الميلاد</small><b>${esc(p.birthplace)}</b></div>` : ''}
      </div>
      <div class="row" style="margin-top:12px">
        ${game && game.status === 'playing' ? '<button class="btn primary" id="p-use">استخدمه في الجولة القادمة</button>' : '<button class="btn primary" id="p-use">أضفه للعبة القادمة</button>'}
        <button class="btn" id="p-refresh">تحديث من المصادر</button>
        <button class="btn" id="p-edit">تعديل</button>
        ${game && game.status === 'playing' ? '<a class="btn ghost" href="#game">رجوع للعبة</a>' : ''}
      </div>
      ${p._staleWarning ? '<p class="badge warn" style="margin-top:8px">لم نتمكن من تحديث البيانات الآن — هذه آخر نسخة محفوظة.</p>' : ''}
    </div>
  </div>

  <div class="panel"><h3>أرقام سريعة (من الأندية الموثّقة فقط)</h3>
    <div class="big-n"><div><b>${f.clubs}</b><span>أندية</span></div><div><b>${f.apps}</b><span>مباراة مع الأندية</span></div><div><b>${f.goals}</b><span>هدف مع الأندية</span></div>
    <div><b>${f.caps}</b><span>مباراة دولية</span></div><div><b>${f.ig}</b><span>هدف دولي</span></div><div><b>${p.awards.length}</b><span>جائزة/إنجاز</span></div></div>
  </div>

  <div class="panel"><h3>المسيرة مع الأندية (الفريق الأول)</h3>
    <p class="muted small" style="margin-top:-4px">يُحسب النادي فقط إذا وُجدت مباراة رسمية واحدة على الأقل مع الفريق الأول. الإعارات تُحسب إذا لعب فيها.</p>
    ${counted.length ? `<div class="timeline">${counted.map(tl).join('')}</div>` : '<p class="empty">لا توجد أندية موثّقة لهذا اللاعب في المصادر.</p>'}
    ${other.length ? `<details class="sum"><summary>أندية وفرق لا تُحسب في اللعبة (${other.length})</summary><p class="muted small">فرق شباب أو رديف، أو انضمام بدون مباراة رسمية، أو بيانات غير مؤكدة.</p><div class="timeline">${other.map(tl).join('')}</div></details>` : ''}
  </div>

  ${p.international.length ? `<div class="panel"><h3>المسيرة الدولية</h3><div class="timeline">${p.international.map(t => `<div class="tl"><div class="t"><b>${esc(t.nameAr || t.nameEn)}</b><div class="n">${t.apps != null ? t.apps + ' مباراة' : ''}${t.goals != null ? ' · ' + t.goals + ' هدف' : ''}</div></div><span class="yrs">${esc(yrs(t))}</span></div>`).join('')}</div></div>` : ''}

  ${p.awards.length ? `<div class="panel"><h3>الإنجازات والجوائز</h3><div class="row">${p.awards.slice(0, 40).map(a => `<span class="badge">${esc(a.ar)}${a.year ? ` <bdi>${esc(a.year)}</bdi>` : ''}</span>`).join('')}</div></div>` : ''}

  <div class="panel"><h3>معلومات مثيرة</h3><ul>
    ${f.clubs ? `<li>لعب لـ ${f.clubs} ${f.clubs > 2 ? 'أندية' : 'نادي'} مع الفريق الأول${f.loans ? `، منها ${f.loans} عن طريق الإعارة` : ''}.</li>` : ''}
    ${(() => { const top = counted.filter(t => t.apps).sort((a, b) => b.apps - a.apps)[0]; return top ? `<li>أكثر نادٍ لعب له: ${esc(top.nameAr || top.nameEn)} بـ ${top.apps} مباراة${top.goals != null ? ` و${top.goals} هدف` : ''}.</li>` : ''; })()}
    ${f.caps ? `<li>${f.caps} مباراة دولية مع المنتخب الأول${f.ig ? ` سجّل فيها ${f.ig} هدفاً` : ''}.</li>` : ''}
    ${p.height ? `<li>الطول: ${esc(Math.round(+p.height * (p.height < 3 ? 100 : 1)))} سم.</li>` : ''}
  </ul><p class="muted small">كل المعلومات أعلاه محسوبة من المصادر المذكورة أدناه، بدون أي إضافة.</p></div>

  <div class="panel" id="sources"><h3>المصادر والتحقق</h3>
    <p>آخر تحقق: <b>${esc(fmtDate(p.verifiedAt || p.fetchedAt))}</b> ${isOnline() ? '' : '<span class="badge warn">بدون اتصال الآن</span>'}</p>
    <ul class="src-list">
      <li>بطاقة اللاعب في Wikidata: <a href="${esc(p.links.wikidata)}" target="_blank" rel="noopener">${esc(p.links.wikidata)}</a></li>
      ${p.links.wikiAr ? `<li>ويكيبيديا العربية: <a href="${esc(p.links.wikiAr)}" target="_blank" rel="noopener">${esc(decodeURIComponent(p.links.wikiAr))}</a></li>` : ''}
      ${p.links.wikiEn ? `<li>ويكيبيديا الإنجليزية: <a href="${esc(p.links.wikiEn)}" target="_blank" rel="noopener">${esc(decodeURIComponent(p.links.wikiEn))}</a></li>` : ''}
      <li>الصورة: ${p.image?.page ? `<a href="${esc(p.image.page)}" target="_blank" rel="noopener">${esc(p.image.source || 'المصدر')} – ${esc(p.image.file || '')}</a> (الترخيص والمصوّر في صفحة الملف)` : 'لا توجد صورة موثّقة — يظهر شكل بديل'}</li>
    </ul>
    <details class="sum"><summary>مصادر كل نادٍ</summary><ul class="src-list">${p.career.map(t => `<li><b>${esc(t.nameAr || t.nameEn)}</b> ${STATUS[t.status] || ''} ${t.independentSources ? `<span class="badge info">${t.independentSources} مرجع إضافي</span>` : ''}<br>
      ${t.sources.map(s => s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label || s.url)}</a>` : `<span class="muted">${esc(s.label)}</span>`).join(' · ')}</li>`).join('')}</ul></details>
    <p class="muted small">قاعدة التحقق: نعتمد عدد المباريات الرسمية المسجّل في Wikidata (المأخوذ عادةً من سجلات الإحصاء وويكيبيديا). إذا لم يكن مسجلاً يُعرض النادي «غير مؤكد» ولا يُستخدم في اللعبة إلا بقرار المقدم بعد مراجعة المصدر.</p>
  </div>`;

  view.querySelector('#p-refresh').onclick = async e => {
    if (!isOnline()) return toast('لا يوجد اتصال الآن', 'bad');
    e.target.disabled = true; e.target.innerHTML = '<span class="spinner"></span> جاري التحديث';
    try { await repo.getPlayer(id, { refresh: true }); toast('تم التحديث والتحقق'); mountProfile(view, c, id); }
    catch (er) { toast('تعذّر التحديث: ' + er.message, 'bad'); e.target.disabled = false; e.target.textContent = 'تحديث من المصادر'; }
  };
  view.querySelector('#p-edit').onclick = () => editPlayer(id, () => mountProfile(view, c, id));
  view.querySelector('#p-use').onclick = async () => {
    const g = ctx.getGame();
    if (g && g.status === 'playing') {
      g.queue = [...(g.queue || []).filter(x => x !== id), id]; await ctx.save(g);
      toast(g.mode === 'classic' ? 'أُضيف. يظهر في جولات «اكتشاف اللاعب» — في النمط الأصلي المتسابقون يذكرون اللاعبين.' : 'سيظهر في الجولة القادمة');
    } else {
      const q = (await db.getMeta('pendingQueue')) || []; await db.setMeta('pendingQueue', [...q.filter(x => x !== id), id]);
      toast('أُضيف لقائمة اللعبة القادمة (أنماط اللاعب)');
    }
  };
}

// ---------- edit player ----------
export async function editPlayer(id, after) {
  const p = await db.get('players', id); if (!p) return;
  const rows = [...p.career, ...p.international];
  const m = modal({ title: 'تعديل بيانات اللاعب', wide: true, body: `
    <label class="f">الاسم بالعربي</label><input type="text" id="e-ar" value="${esc(p.nameAr)}">
    <label class="f">الاسم بالإنجليزي</label><input type="text" id="e-en" value="${esc(p.nameEn)}">
    <label class="f">تهجئات وأسماء إضافية (افصل بفاصلة)</label><input type="text" id="e-al" value="${esc((p.customAliases || []).join('، '))}" placeholder="مثال: مو صلاح، أبو مكة">
    <label class="f">رابط صورة بديلة (اتركه فارغاً لاستخدام صورة المصدر)</label><input type="url" id="e-img" value="${esc(p.customImage?.url || '')}" dir="ltr">
    <h3 style="margin-top:18px">قرار المقدم لكل نادٍ</h3><p class="muted small">«تلقائي» = حسب المصادر. غيّر فقط بعد مراجعة مصدر موثوق.</p>
    <table class="edit">${rows.map(t => `<tr><td><b>${esc(t.nameAr || t.nameEn)}</b><br><span class="muted small">${STATUS[t.status] || ''} ${t.apps != null ? t.apps + ' مباراة' : ''}</span></td>
      <td style="width:170px"><select data-club="${esc(t.teamId)}"><option value="">تلقائي</option><option value="yes" ${p.manual?.[t.teamId]?.value === 'yes' ? 'selected' : ''}>لعب (✓)</option><option value="no" ${p.manual?.[t.teamId]?.value === 'no' ? 'selected' : ''}>لم يلعب (✗)</option></select></td></tr>`).join('')}</table>`,
    footer: '<button class="btn primary" data-ok>حفظ</button><button class="btn danger" data-del>حذف اللاعب من قاعدة البيانات</button>' });
  m.footer.querySelector('[data-ok]').onclick = async () => {
    const before = { nameAr: p.nameAr, nameEn: p.nameEn };
    const ar = m.body.querySelector('#e-ar').value.trim(), en = m.body.querySelector('#e-en').value.trim();
    if (ar && ar !== p.nameAr) { p.nameAr = ar; p.customNameAr = ar; }
    if (en && en !== p.nameEn) { p.nameEn = en; p.customNameEn = en; }
    p.customAliases = m.body.querySelector('#e-al').value.split(/[,،]/).map(s => s.trim()).filter(Boolean);
    const img = m.body.querySelector('#e-img').value.trim();
    if (img) { p.customImage = { url: img, page: img, source: 'رابط أضافه المقدم' }; p.image = p.customImage; } else if (p.customImage) { delete p.customImage; }
    const decisions = [];
    m.body.querySelectorAll('[data-club]').forEach(s => {
      const cid = s.dataset.club, v = s.value, old = p.manual?.[cid]?.value || '';
      if (v !== old) { p.manual = p.manual || {}; if (v) p.manual[cid] = { value: v, at: new Date().toISOString(), note: 'تعديل من صفحة الإدارة' }; else delete p.manual[cid]; decisions.push({ cid, old, v }); }
    });
    await db.put('players', p); repo.invalidate();
    await db.logEdit({ type: 'player_edit', target: id, name: p.nameAr || p.nameEn, before, after: { nameAr: p.nameAr, nameEn: p.nameEn }, decisions });
    m.close(); toast('تم الحفظ'); after?.();
  };
  m.footer.querySelector('[data-del]').onclick = async () => {
    if (!(await confirmBox(`حذف ${p.nameAr || p.nameEn} من قاعدة البيانات؟`, { danger: true, ok: 'حذف' }))) return;
    await db.del('players', id); repo.invalidate();
    await db.logEdit({ type: 'player_deleted', target: id, name: p.nameAr || p.nameEn });
    m.close(); toast('تم الحذف'); location.hash = '#db';
  };
}

// ---------- database management ----------
export async function mountDB(view, c, tab = 'players') {
  ctx = c;
  const players = await db.all('players');
  const review = players.filter(p => p.career.some(t => t.status === 'uncertain' && t.kind === 'club' && !p.manual?.[t.teamId]) || p.career.some(t => t.needsReview));
  const tabs = [['players', `اللاعبون (${players.length})`], ['review', `يحتاج مراجعة (${review.length})`], ['add', 'إضافة لاعب'], ['clubs', 'الأندية'], ['recent', 'آخر البحث'], ['edits', 'سجل التعديلات'], ['backup', 'نسخة احتياطية']];
  view.innerHTML = `<h2 class="h2">قاعدة البيانات</h2><p class="sub">كل لاعب تبحث عنه يُحفظ هنا تلقائياً بعد التحقق، ويبقى محفوظاً بعد إغلاق الموقع.</p>
    <div class="seg">${tabs.map(([k, l]) => `<a class="chip ${k === tab ? 'on' : ''}" href="#db/${k}">${esc(l)}</a>`).join('')}</div><div id="db-body"></div>`;
  const body = view.querySelector('#db-body');
  const item = p => `<div class="item">${playerImg(p.image?.url, '')}<div class="t"><b>${esc(p.nameAr || p.nameEn)}</b><span><bdi>${esc(p.nameEn)}</bdi> · ${esc(p.nationalities?.[0]?.ar || '')} · ${p.career.filter(t => t.status === 'verified').length} أندية موثّقة${p.career.some(t => t.status === 'uncertain') ? ' · <span style="color:var(--amber)">فيه غير مؤكد</span>' : ''}</span></div>
    <a class="btn sm" href="#player/${esc(p.id)}">عرض</a><button class="btn sm ghost" data-edit="${esc(p.id)}">تعديل</button></div>`;
  const wireEdit = () => body.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editPlayer(b.dataset.edit, () => mountDB(view, c, tab)));

  if (tab === 'players' || tab === 'review') {
    const list = (tab === 'review' ? review : players).sort((a, b) => (b.updatedAt || '') > (a.updatedAt || '') ? 1 : -1);
    body.innerHTML = `<input type="search" id="db-f" placeholder="فلترة بالاسم…" style="margin-bottom:10px">${tab === 'review' ? '<p class="muted small">لاعبون لديهم أندية بدون عدد مباريات موثّق. افتح «تعديل» وقرّر بعد مراجعة المصدر.</p>' : ''}<div class="list" id="db-l"></div>`;
    const l = body.querySelector('#db-l');
    const render = q => { const f = q ? list.filter(p => matchScore(q, [p.nameAr, p.nameEn, ...(p.aliasesAr || []), ...(p.aliasesEn || []), ...(p.customAliases || [])]) >= 55) : list; l.innerHTML = f.length ? f.slice(0, 300).map(item).join('') : '<p class="empty">لا يوجد لاعبون بعد. ابحث عن لاعب وسيُحفظ هنا.</p>'; wireEdit(); };
    render(''); body.querySelector('#db-f').oninput = debounce(e => render(e.target.value), 200);
  }
  if (tab === 'add') {
    body.innerHTML = `<div class="panel"><h3>إضافة بالبحث</h3><div class="search-big">${SEARCH_ICON}<input type="search" id="a-q" placeholder="اسم اللاعب بالعربي أو الإنجليزي"></div><div id="a-out" class="res-list"></div></div>
      <div class="panel"><h3>إضافة برقم Wikidata</h3><p class="muted small">مثال: Q11571 (كريستيانو رونالدو)</p><div class="row"><input type="text" id="a-id" dir="ltr" placeholder="Q…" style="max-width:220px"><button class="btn" id="a-go">جلب وحفظ</button></div></div>
      <div class="panel"><h3>إضافة مجموعة لاعبين مشهورين</h3><p class="muted small">يجلب أشهر اللاعبين من Wikidata ويحفظهم بعد التحقق (قد يستغرق دقائق).</p><div class="row"><select id="a-n" style="max-width:160px"><option>20</option><option>50</option><option>100</option></select><button class="btn" id="a-bulk">ابدأ</button></div><p id="a-prog" class="muted"></p></div>`;
    attachPlayerSearch(body.querySelector('#a-q'), body.querySelector('#a-out'), async id => { toast('جاري الحفظ…'); try { await repo.getPlayer(id); toast('تم الحفظ'); location.hash = '#player/' + id; } catch (e) { toast(e.message, 'bad'); } });
    body.querySelector('#a-go').onclick = async () => {
      const id = body.querySelector('#a-id').value.trim().toUpperCase();
      if (!/^Q\d+$/.test(id)) return toast('اكتب رقماً يبدأ بـ Q', 'bad');
      try { await repo.getPlayer(id, { refresh: true }); location.hash = '#player/' + id; } catch (e) { toast(e.message, 'bad'); }
    };
    body.querySelector('#a-bulk').onclick = async e => {
      if (!isOnline()) return toast('لا يوجد اتصال', 'bad');
      e.target.disabled = true; const n = +body.querySelector('#a-n').value; const prog = body.querySelector('#a-prog');
      try {
        const ids = (await repo.randomPool('all')).slice(0, n * 2); let ok = 0, i = 0;
        for (const id of ids) { if (ok >= n) break; i++; prog.textContent = `جاري ${i}… تم حفظ ${ok}`; try { const existing = await db.get('players', id); if (!existing) { await repo.getPlayer(id); ok++; } } catch (er) { if (er.offline) break; } }
        prog.textContent = `اكتمل: حُفظ ${ok} لاعب جديد.`; repo.invalidate();
      } catch (er) { prog.textContent = 'توقف: ' + er.message; }
      e.target.disabled = false;
    };
  }
  if (tab === 'clubs') {
    const clubs = await repo.presetClubs(); const saved = await db.all('clubs');
    const map = new Map([...clubs, ...saved].map(x => [x.id, { ...x }]));
    body.innerHTML = `<p class="muted small">الشعارات تُجلب تلقائياً من ويكيبيديا. إذا كان شعار خاطئاً أو مفقوداً، ضع رابط الشعار الصحيح.</p><div class="list">${[...map.values()].map(cl => `<div class="item">${logoImg(cl, 46)}<div class="t"><b>${esc(cl.ar || cl.en)}</b><span><bdi>${esc(cl.en || '')}</bdi> · ${esc(cl.country || '')} · ${esc(cl.league || '')} · ${esc(cl.id)}</span></div><button class="btn sm ghost" data-club="${esc(cl.id)}">تعديل</button></div>`).join('')}</div>`;
    body.querySelectorAll('[data-club]').forEach(b => b.onclick = async () => {
      const cl = (await db.get('clubs', b.dataset.club)) || map.get(b.dataset.club);
      const m = modal({ title: 'تعديل النادي', body: `<label class="f">الاسم بالعربي</label><input type="text" id="c-ar" value="${esc(cl.ar || '')}"><label class="f">رابط الشعار (اختياري)</label><input type="url" id="c-logo" dir="ltr" value="${esc(cl.customLogo || '')}"><p class="muted small">المصدر الحالي: ${cl.logoSource ? `<a href="${esc(cl.logoSource)}" target="_blank" rel="noopener">${esc(cl.logoSource)}</a>` : 'لا يوجد'}</p>`, footer: '<button class="btn primary" data-ok>حفظ</button>' });
      m.footer.querySelector('[data-ok]').onclick = async () => { cl.ar = m.body.querySelector('#c-ar').value.trim() || cl.ar; cl.customAr = cl.ar; cl.customLogo = m.body.querySelector('#c-logo').value.trim(); if (cl.customLogo) cl.logo = cl.customLogo; await db.put('clubs', cl); await db.logEdit({ type: 'club_edit', target: cl.id, name: cl.ar }); m.close(); mountDB(view, c, 'clubs'); };
    });
  }
  if (tab === 'recent') {
    const s = (await db.all('searches')).sort((a, b) => a.at < b.at ? 1 : -1).slice(0, 80);
    const pm = new Map(players.map(p => [p.id, p]));
    body.innerHTML = s.length ? `<div class="list">${s.map(x => { const p = pm.get(x.resultId); return `<div class="item"><div class="t"><b>«${esc(x.q)}»</b><span>${esc(fmtDate(x.at))}${p ? ' → ' + esc(p.nameAr || p.nameEn) : ''}</span></div>${p ? `<a class="btn sm" href="#player/${esc(p.id)}">عرض</a>` : ''}</div>`; }).join('')}</div>` : '<p class="empty">لا توجد عمليات بحث بعد.</p>';
  }
  if (tab === 'edits') {
    const e = (await db.all('edits')).sort((a, b) => a.at < b.at ? 1 : -1).slice(0, 150);
    const L = { player_added: 'إضافة لاعب', player_edit: 'تعديل لاعب', player_deleted: 'حذف لاعب', manual_decision: 'قرار المقدم', club_edit: 'تعديل نادٍ', import: 'استيراد' };
    body.innerHTML = e.length ? `<div class="list">${e.map(x => `<div class="item"><div class="t"><b>${esc(L[x.type] || x.type)}: ${esc(x.name || x.target || '')}</b><span>${esc(fmtDate(x.at))} ${x.after ? '· ' + esc(typeof x.after === 'string' ? (x.after === 'yes' ? 'لعب' : x.after === 'no' ? 'لم يلعب' : x.after) : '') : ''} ${x.note ? '· ' + esc(x.note) : ''}</span></div></div>`).join('')}</div>` : '<p class="empty">لا توجد تعديلات بعد.</p>';
  }
  if (tab === 'backup') {
    body.innerHTML = `<div class="panel"><h3>تنزيل نسخة احتياطية</h3><p class="muted">ملف JSON فيه كل اللاعبين والأندية والألعاب.</p><button class="btn" id="b-exp">تنزيل النسخة</button></div>
      <div class="panel"><h3>استعادة من نسخة</h3><p class="muted">لا تُستبدل البيانات الموثّقة ببيانات غير مؤكدة.</p><input type="file" id="b-imp" accept=".json,application/json"></div>`;
    body.querySelector('#b-exp').onclick = async () => {
      const data = await db.exportAll(); const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'la3eb-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
    };
    body.querySelector('#b-imp').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const n = await db.importAll(JSON.parse(await f.text())); repo.invalidate(); await db.logEdit({ type: 'import', name: f.name, note: n + ' سجل' }); toast(`تمت الاستعادة: ${n} سجل`); } catch (er) { toast('ملف غير صالح', 'bad'); }
    };
  }
}
