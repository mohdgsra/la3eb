// Smart memory: database first, internet second, then save what was verified.
import * as db from './db.js?v=202612251816';
import * as wd from './wikidata.js?v=202612251816';
import { PRESET_CLUBS, crestUrl, crestPage } from './clubs.js?v=202612251816';
const presetFull = c => ({ ...c, logo: crestUrl(c.crest), logoSource: crestPage(c.crest), logoCheckedAt: '2026-12-18' });
const PRESET = new Map(PRESET_CLUBS.map(c => [c.id, presetFull(c)]));
import { matchScore, norm } from './util.js?v=202612251816';

const STALE_DAYS = 30;
const isStale = p => !p.fetchedAt || (Date.now() - new Date(p.fetchedAt)) / 864e5 > (p.bundled ? 120 : STALE_DAYS);

let playersCache = null;
export async function localPlayers() {
  if (!playersCache) playersCache = await db.all('players');
  return playersCache;
}
function cacheSet(p) { if (playersCache) { const i = playersCache.findIndex(x => x.id === p.id); if (i >= 0) playersCache[i] = p; else playersCache.push(p); } }
export function invalidate() { playersCache = null; }

export function playerKeys(p) { return wd.searchKeys(p); }

// Full player record. Uses saved data; goes online only if missing, old, or asked.
export async function getPlayer(id, { refresh = false } = {}) {
  let p = await db.get('players', id);
  if (p && !refresh && !isStale(p) && !p.partial) return p;
  if (!refresh) {
    const b = await bundledPlayer(id);
    if (b && (!p || p.partial || (p.fetchedAt || '') < b.fetchedAt)) { const saved = await db.savePlayer(b, 'bundle'); cacheSet(saved); return saved; }
  }
  if (!wd.isOnline() && p) return p;
  try {
    const fresh = await wd.fetchPlayer(id);
    if (p?.fame && !fresh.fame) fresh.fame = p.fame;
    if (!fresh.isFootballer && !(fresh.career || []).length) throw new Error('هذا العنصر ليس لاعب كرة قدم');
    p = await db.savePlayer(fresh);
    cacheSet(p);
    ensureClubLogos(p).catch(() => {});
    return p;
  } catch (e) {
    if (p) { p._staleWarning = true; return p; }
    throw e;
  }
}

// Local search (instant) + online search (if connected)
// Famous players kept ready (name + photo) so they appear instantly, with photos, in every search.
let famous = null;
export async function famousIndex() { if (!famous) famous = (await db.getMeta('famousIndex')) || []; return famous; }
export async function warmFamous(force = false) {
  const at = await db.getMeta('famousIndex_at');
  if (!force && at && (Date.now() - new Date(at)) / 864e5 < 14 && (await famousIndex()).length) return;
  if (!wd.isOnline()) return;
  const ids = await wd.famousPlayers({ limit: 400 });
  const out = [];
  for (let i = 0; i < ids.length; i += 60) out.push(...await wd.playerSummaries(ids.slice(i, i + 60)));
  if (out.length) { famous = out; await db.setMeta('famousIndex', out); await db.setMeta('famousIndex_at', new Date().toISOString()); await db.setMeta('pool_all', ids); await db.setMeta('pool_all_at', new Date().toISOString()); }
}

export async function searchPlayersLocal(q, limit = 12) {
  const list = await localPlayers();
  const savedIds = new Set(list.map(p => p.id));
  const fam = (await famousIndex()).filter(x => !savedIds.has(x.id))
    .map(x => ({ x, s: matchScore(q, [x.nameAr, x.nameEn]) })).filter(r => r.s >= 60).sort((a, b) => b.s - a.s).slice(0, 8).map(r => ({ ...r.x, saved: false, famous: true }));
  const mine = list.map(p => ({ p, s: matchScore(q, [p.nameAr, p.nameEn, ...(p.aliasesAr || []), ...(p.aliasesEn || []), ...(p.aliasesOther || []), ...(p.customAliases || [])]) }))
    .filter(x => x.s >= 55).sort((a, b) => b.s - a.s || (b.p.fame || 0) - (a.p.fame || 0)).slice(0, limit).map(x => toCard(x.p));
  const fromBundle = mine.length < limit ? await bundleSearch(q, limit - mine.length, savedIds) : [];
  const famF = fam.filter(x => !fromBundle.some(y => y.id === x.id));
  return [...mine, ...fromBundle, ...famF].slice(0, limit + 6);
}

export function toCard(p) {
  return {
    id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, dob: p.dob, image: p.image?.url || p.image || '',
    nationality: p.nationalities?.[0]?.ar || p.nationality || '', flag: p.nationalities?.[0]?.flag || p.flag || '',
    currentClub: p.currentClub?.ar || (typeof p.currentClub === 'string' ? p.currentClub : ''), lastClub: !p.currentClub ? (p.lastClub?.ar || '') : '',
    clubNames: (p.career || []).filter(t => t.kind === 'club' && t.status !== 'no_appearance').map(t => t.nameAr || t.nameEn).slice(0, 6),
    saved: true, retired: p.retired,
  };
}

export async function searchPlayersOnline(q) {
  const list = await wd.searchPlayersOnline(q);
  const saved = new Set((await localPlayers()).map(p => p.id));
  return list.map(x => ({ ...x, saved: saved.has(x.id) }));
}

// ---------- verification used by the game ----------
// returns { result: 'yes' | 'no' | 'uncertain', team, reason }
export function checkPlayerClub(p, clubId) {
  const manual = p.manual?.[clubId];
  const team = (p.career || []).find(t => t.teamId === clubId) || (p.international || []).find(t => t.teamId === clubId);
  if (manual) return { result: manual.value, team, reason: manual.value === 'yes' ? 'قرار المقدم (تمت المراجعة يدوياً)' : 'قرار المقدم (تمت المراجعة يدوياً)', manual: true };
  if (!team) return { result: 'no', team: null, reason: 'النادي غير موجود في مسيرة اللاعب المسجلة' };
  if (team.status === 'verified') return { result: 'yes', team, reason: `${team.apps} مباراة رسمية مع الفريق الأول${team.anyLoan ? ' (تشمل إعارة)' : ''}` };
  if (team.status === 'no_appearance') return { result: 'no', team, reason: 'انضم للنادي لكن بدون أي مباراة رسمية مع الفريق الأول' };
  return { result: 'uncertain', team, reason: 'النادي مسجل في مسيرته لكن عدد المباريات غير موثق — يحتاج قرار المقدم' };
}

export async function setManualDecision(playerId, clubId, value, note = '') {
  const p = await db.get('players', playerId);
  if (!p) return;
  p.manual = p.manual || {};
  const before = p.manual[clubId]?.value || null;
  if (value) p.manual[clubId] = { value, at: new Date().toISOString(), note }; else delete p.manual[clubId];
  await db.put('players', p); cacheSet(p);
  await db.logEdit({ type: 'manual_decision', target: playerId, name: p.nameAr || p.nameEn, club: clubId, before, after: value, note });
  return p;
}

// ---------- clubs ----------
export async function getClub(id) {
  let c = await db.get('clubs', id);
  if (PRESET.has(id)) return { ...PRESET.get(id), ...(c?.customLogo ? { logo: c.customLogo } : {}), ...(c?.customAr ? { ar: c.customAr } : {}) };
  if (c && c.logoCheckedAt) return c;
  const preset = PRESET_CLUBS.find(x => x.id === id);
  if (wd.isOnline()) {
    try {
      const [s] = await wd.clubSummaries([id]);
      if (s) { c = { ...s, ...(preset || {}), logo: s.logo || '', logoSource: s.logoSource || '', logoCheckedAt: s.logoCheckedAt, ...(c?.customLogo ? { logo: c.customLogo } : {}) }; await db.put('clubs', c); return c; }
    } catch { /* fall through */ }
  }
  return c || (preset ? { ...preset } : { id, ar: id, en: '' });
}

export async function getClubs(ids) {
  const out = new Map(); const missing = [];
  for (const id of ids) {
    const c = await db.get('clubs', id);
    if (PRESET.has(id)) out.set(id, { ...PRESET.get(id), ...(c?.customLogo ? { logo: c.customLogo } : {}) });
    else if (c?.logoCheckedAt) out.set(id, c); else missing.push(id);
  }
  if (missing.length && wd.isOnline()) {
    try {
      const list = await wd.clubSummaries(missing);
      for (const s of list) {
        const preset = PRESET_CLUBS.find(x => x.id === s.id);
        const c = { ...s, ...(preset || {}) };
        await db.put('clubs', c, { sync: true }); out.set(s.id, c);
      }
    } catch { /* offline */ }
  }
  for (const id of ids) if (!out.has(id)) { const preset = PRESET_CLUBS.find(x => x.id === id); out.set(id, preset ? { ...preset } : { id, ar: id }); }
  return out;
}

export async function presetClubs() {
  const saved = new Map((await db.all('clubs')).map(c => [c.id, c]));
  return PRESET_CLUBS.map(c => ({ ...PRESET.get(c.id), ...(saved.get(c.id)?.customLogo ? { logo: saved.get(c.id).customLogo } : {}) }));
}

export async function searchClubs(q) {
  const saved = await db.all('clubs');
  const pool = new Map();
  for (const c of [...saved, ...PRESET.values()]) pool.set(c.id, { ...(pool.get(c.id) || {}), ...c });
  const local = [...pool.values()].map(c => ({ c, s: matchScore(q, [c.ar, c.en, c.enwiki, ...(c.aliases || [])]) })).filter(x => x.s >= 55).sort((a, b) => b.s - a.s).map(x => x.c);
  let online = [], offline = false;
  if (wd.isOnline()) {
    try { online = (await wd.searchClubsOnline(q)).filter(c => !local.some(l => l.id === c.id)); }
    catch (e) { offline = !!e.offline; }
  } else offline = true;
  for (const c of online) { await db.put('clubs', c); }
  return { local: local.slice(0, 12), online, offline };
}

async function ensureClubLogos(p) {
  const ids = (p.career || []).filter(t => t.kind === 'club').map(t => t.teamId);
  await getClubs(ids);
}

// Pool of players for automatic modes
export async function randomPool(kind) {
  const bd = await bundle();
  if (bd) {
    const ids = bd.list.filter(r => r.f >= 40 && r.c.filter(c => c[1] === 0 && c[2].some(x => x[5] === 1)).length >= 2 && (kind !== 'legends' || r.x || !r.c.some(c => c[1] === 0 && c[2].some(x => !x[1])))).map(r => r.i);
    if (ids.length > 50) return ids;
  }
  const key = 'pool_' + kind;
  let ids = await db.getMeta(key);
  const fresh = await db.getMeta(key + '_at');
  if ((!ids || !fresh || (Date.now() - new Date(fresh)) / 864e5 > 14) && wd.isOnline()) {
    try { ids = await wd.famousPlayers({ legends: kind === 'legends' }); await db.setMeta(key, ids); await db.setMeta(key + '_at', new Date().toISOString()); }
    catch { /* offline */ }
  }
  if (!ids?.length) {
    const local = await localPlayers();
    ids = local.filter(p => (p.career || []).filter(t => t.status === 'verified').length >= 2 && (kind !== 'legends' || p.retired)).map(p => p.id);
  }
  return ids || [];
}

export function normName(s) { return norm(s); }


// Index of famous players who played (official first-team games) for 3+ of the
// preset clubs. Fetched once with a single query and kept for 14 days, so
// choosing random clubs is instant.
// ---------- bundled player database (data/db, built from Wikidata on GitHub) ----------
// Kept compact (one record per player) and expanded to the normal player object only when used.
let B = null, bundleLoading = null;
const ST = ['no_appearance', 'verified', 'uncertain'], KD = ['club', 'youth', 'national'];

async function bundle() {
  if (B) return B;
  const data = await db.getMeta('bundleData');
  if (!data?.players?.length) return null;
  B = { version: data.version, clubs: data.clubs, list: data.players, map: new Map(data.players.map(r => [r.i, r])) };
  return B;
}
export function resetBundle() { B = null; searchKeys = null; trioIdx = null; }
export async function bundleInfo() { const b = await bundle(); return b ? { version: b.version, count: b.list.length } : null; }

export async function loadBundledDB(onProgress) {
  if (bundleLoading) return bundleLoading;
  bundleLoading = (async () => {
    const r = await fetch('data/db/index.json', { cache: 'no-cache' });
    if (!r.ok) return bundleInfo();
    const ix = await r.json();
    if (ix.format !== 2) return bundleInfo();
    const have = await bundle();
    if (have && have.version === ix.version) return { version: ix.version, count: have.list.length };
    const q = '?v=' + encodeURIComponent(ix.version);
    const clubs = await (await fetch('data/db/clubs.json' + q)).json();
    const players = [];
    for (const f of ix.shards) { players.push(...await (await fetch(`data/db/${f}${q}`)).json()); onProgress?.(players.length, ix.count); }
    await db.setMeta('bundleData', { version: ix.version, clubs, players });
    await db.setMeta('bundleVersion', ix.version); await db.setMeta('bundleCount', players.length);
    B = null; searchKeys = null; trioIdx = null;
    return { version: ix.version, count: players.length };
  })().catch(e => { console.warn('bundled db', e); return null; }).finally(() => { bundleLoading = null; });
  return bundleLoading;
}

function expand(r, b) {
  const wdSrc = { url: `https://www.wikidata.org/wiki/${r.i}#P54`, label: 'Wikidata – member of sports team (P54)' };
  const team = ([id, kind, st]) => {
    const nm = b.clubs[id] || ['', ''];
    const stints = st.map(x => ({ start: x[0], end: x[1], apps: x[2], goals: x[3], loan: !!x[4], status: ST[x[5]], sources: [wdSrc] }));
    const t = { teamId: id, nameAr: nm[0], nameEn: nm[1], kind: KD[kind], stints };
    t.start = stints[0]?.start || '';
    t.end = stints.some(x => !x.end) ? '' : stints.map(x => x.end).sort().pop() || '';
    const known = stints.filter(x => x.apps != null);
    t.apps = known.length ? known.reduce((a, x) => a + x.apps, 0) : null;
    t.goals = stints.some(x => x.goals != null) ? stints.reduce((a, x) => a + (x.goals || 0), 0) : null;
    t.loan = stints.length > 0 && stints.every(x => x.loan); t.anyLoan = stints.some(x => x.loan);
    t.status = stints.some(x => x.status === 'verified') ? 'verified' : stints.some(x => x.status === 'uncertain') ? 'uncertain' : 'no_appearance';
    t.seniorAppearance = t.status === 'verified' ? true : t.status === 'no_appearance' ? false : null;
    t.sources = [wdSrc]; t.independentSources = 0;
    return t;
  };
  const ar = /[\u0600-\u06FF]/;
  const img = !r.m ? null : r.m[0] === '!' ? { file: '', url: r.m.slice(1), page: r.w ? 'https://en.wikipedia.org/wiki/' + r.w : '', source: 'Wikipedia' }
    : { file: r.m, url: wd.commonsThumb(r.m, 500), page: wd.commonsPage(r.m), source: 'Wikimedia Commons' };
  const career = r.c.map(team), international = (r.t || []).map(team);
  const p = { id: r.i, nameAr: r.a, nameEn: r.e, aliasesAr: (r.k || []).filter(x => ar.test(x)), aliasesEn: (r.k || []).filter(x => !ar.test(x)), aliasesOther: [],
    descAr: r.s || '', isFootballer: true, dob: r.b || '', dod: r.x || '', nationalities: (r.n || []).map(n => ({ id: '', ar: n[0], en: '', flag: n[1] ? wd.commonsThumb(n[1], 60) : '' })),
    positions: [], awards: [], image: img, links: { wikidata: `https://www.wikidata.org/wiki/${r.i}`, ...(r.w ? { wikiEn: 'https://en.wikipedia.org/wiki/' + r.w } : {}), ...(r.wa ? { wikiAr: 'https://ar.wikipedia.org/wiki/' + r.wa } : {}) },
    career, international, fame: r.f, bundled: true, fetchedAt: b.version, verifiedAt: b.version, source: 'wikidata' };
  const open = career.filter(t => t.kind === 'club' && !t.end && t.status !== 'no_appearance');
  p.currentClub = open.length ? { id: open[open.length - 1].teamId, ar: open[open.length - 1].nameAr || open[open.length - 1].nameEn } : null;
  const last = career.filter(t => t.kind === 'club' && t.status === 'verified').sort((x, y) => (x.end || '9') < (y.end || '9') ? 1 : -1)[0];
  p.lastClub = p.currentClub || (last ? { id: last.teamId, ar: last.nameAr || last.nameEn } : null);
  p.retired = !!p.dod || !open.length;
  return p;
}
async function bundledPlayer(id) { const b = await bundle(); const r = b?.map.get(id); return r ? expand(r, b) : null; }

// search inside the bundled database (names + aliases, Arabic or English)
let searchKeys = null;
async function bundleSearch(q, limit, skip) {
  const b = await bundle(); if (!b) return [];
  if (!searchKeys) searchKeys = b.list.map(r => { const names = [r.a, r.e, ...(r.k || [])].filter(Boolean); return { r, names, hay: names.map(norm).join(' | ') }; });
  const nq = norm(q); if (nq.length < 2) return [];
  const probe = nq.slice(0, Math.min(3, nq.length));
  const hits = [];
  for (const k of searchKeys) {
    if (skip.has(k.r.i) || !k.hay.includes(probe)) continue;
    const s = matchScore(q, k.names); if (s >= 55) hits.push({ k, s });
  }
  return hits.sort((x, y) => y.s - x.s || y.k.r.f - x.k.r.f).slice(0, limit).map(({ k }) => toCard(expand(k.r, b)));
}

// index of players who played (verified) for 3+ of the preset clubs — built from the saved database
function localTrioIndex(players) {
  const preset = new Set(PRESET_CLUBS.map(c => c.id));
  const out = [];
  for (const p of players) {
    const cs = [...new Set((p.career || []).filter(t => t.kind === 'club' && t.status === 'verified' && preset.has(t.teamId)).map(t => t.teamId))];
    if (cs.length >= 3) out.push({ p: p.id, cs, f: p.fame || 30 });
  }
  return out;
}

let trioIdx = null, trioLoading = null, trioFailedAt = 0;
export async function loadTrioIndex() {
  if (trioIdx?.length) return trioIdx;
  const preset = new Set(PRESET_CLUBS.map(c => c.id));
  const clean = list => (list || []).map(e => ({ ...e, cs: e.cs.filter(c => preset.has(c)) })).filter(e => e.cs.length >= 3);
  // the bundled database is local and fast: wait for it instead of the slow online query
  if (bundleLoading) await bundleLoading;
  if (!(await bundle()) && !(await db.getMeta('bundleVersion'))) await Promise.race([loadBundledDB(), new Promise(r => setTimeout(r, 6000))]);
  if (trioIdx?.length) return trioIdx;
  const bd = await bundle();
  if (bd) {
    const local = [];
    for (const r of bd.list) {
      const cs = [...new Set(r.c.filter(c => c[1] === 0 && c[2].some(x => x[5] === 1) && preset.has(c[0])).map(c => c[0]))];
      if (cs.length >= 2) local.push({ p: r.i, cs, f: r.f });
    }
    if (local.length > 50) return (trioIdx = local);
  }
  const at = await db.getMeta('trioIndex_at');
  const saved = clean(await db.getMeta('trioIndex'));
  if (saved.length && at && (Date.now() - new Date(at)) / 864e5 < 14) return (trioIdx = saved);
  if (!wd.isOnline() || Date.now() - trioFailedAt < 20000) return saved;
  if (trioLoading) return Promise.race([trioLoading, new Promise(r => setTimeout(() => r(saved), 10000))]);
  trioLoading = wd.trioIndex(PRESET_CLUBS.map(c => c.id)).then(async list => {
    if (list.length) { if (!B) trioIdx = list; await db.setMeta('trioIndex', list); await db.setMeta('trioIndex_at', new Date().toISOString()); }
    else trioFailedAt = Date.now();
    return list.length ? list : saved;
  }).catch(() => { trioFailedAt = Date.now(); return saved; }).finally(() => { trioLoading = null; });
  return Promise.race([trioLoading, new Promise(r => setTimeout(() => r(saved), 10000))]);
}

// Three random famous clubs that at least one real player played for
// (verified official appearances), so there is always a correct answer.
export async function randomTrio({ usedClubs = new Set(), usedCombos = new Set(), n = 3, minAnswers = 1, only = null } = {}) {
  const { shuffle } = await import('./util.js');
  const all = await loadTrioIndex();
  // «only»: limit the clubs asked about (e.g. the big five leagues); answers still count every player
  const idx = (only ? all.map(x => ({ ...x, cs: x.cs.filter(c => only.has(c)) })) : all).filter(x => x.cs.length >= n);
  if (idx.length) {
    // favour well-known players (more Wikipedia languages) so the clubs make sense together
    const famous = idx.filter(x => x.f >= 45);
    const pool = shuffle(famous.length > 50 ? famous : idx);
    let fallback = null;
    for (const e of pool.slice(0, 400)) {
      const fresh = e.cs.filter(c => !usedClubs.has(c));
      const ids = shuffle(fresh.length >= n ? fresh : e.cs).slice(0, n);
      if (usedCombos.has([...ids].sort().join())) continue;
      const answers = all.filter(x => ids.every(c => x.cs.includes(c))).sort((a, b) => b.f - a.f).map(x => x.p);
      const out = { ids, example: { id: e.p }, answers };
      if (answers.length >= minAnswers) return out;
      if (!fallback || answers.length > fallback.answers.length) fallback = out;
    }
    if (fallback) return fallback;
  }
  // fallback while the index can't be loaded: check a few famous players at once
  const presetIds = new Set(PRESET_CLUBS.map(c => c.id).filter(id => !only || only.has(id)));
  const pool = shuffle(await randomPool('all').catch(() => [])).slice(0, 8);
  const found = await Promise.race([
    Promise.any(pool.map(async id => {
      const p = await getPlayer(id);
      const clubs = [...new Set((p.career || []).filter(t => t.kind === 'club' && t.status === 'verified' && presetIds.has(t.teamId)).map(t => t.teamId))];
      if (clubs.length < n) throw new Error('few');
      return { ids: shuffle(clubs).slice(0, n), example: { id: p.id }, answers: [p.id] };
    })).catch(() => null),
    new Promise(r => setTimeout(() => r(null), 12000)),
  ]);
  if (found) return found;
  return { ids: shuffle(PRESET_CLUBS.filter(c => !usedClubs.has(c.id) && (!only || only.has(c.id)))).slice(0, n).map(c => c.id), example: null, answers: [] };
}


// Correct answers for three clubs (most famous first), with name + photo, for
// showing after a wrong answer. Uses the trio index, then saved players.
export async function trioAnswers(clubIds, { exclude = [], limit = 3 } = {}) {
  const idx = await loadTrioIndex();
  let ids = idx.filter(x => clubIds.every(c => x.cs.includes(c)) && !exclude.includes(x.p)).sort((a, b) => b.f - a.f).map(x => x.p);
  if (!ids.length) {
    const local = await localPlayers();
    ids = local.filter(p => !exclude.includes(p.id) && clubIds.every(c => checkPlayerClub(p, c).result === 'yes')).map(p => p.id);
  }
  ids = ids.slice(0, limit);
  if (!ids.length) return [];
  const out = [];
  for (const id of ids) { const p = await db.get('players', id); if (p) out.push({ id, nameAr: p.nameAr, nameEn: p.nameEn, image: p.image?.url || '' }); }
  let missing = ids.filter(id => !out.some(o => o.id === id));
  const bd = await bundle();
  if (bd) missing.forEach(id => { const r = bd.map.get(id); if (r) { const x = expand(r, bd); out.push({ id, nameAr: x.nameAr, nameEn: x.nameEn, image: x.image?.url || '' }); } });
  missing = ids.filter(id => !out.some(o => o.id === id));
  if (missing.length && wd.isOnline()) {
    try { (await wd.playerSummaries(missing)).forEach(x => out.push({ id: x.id, nameAr: x.nameAr, nameEn: x.nameEn, image: x.image || '' })); } catch {}
  }
  return ids.map(id => out.find(o => o.id === id)).filter(Boolean);
}

// photo of a player in the bundled database (null if none)
export async function bundledPhoto(id, w = 300) {
  const b = await bundle(); const r = b?.map.get(id);
  if (!r?.m) return null;
  return r.m[0] === '!' ? r.m.slice(1) : wd.commonsThumb(r.m, w);
}
