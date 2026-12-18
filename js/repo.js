// Smart memory: database first, internet second, then save what was verified.
import * as db from './db.js?v=202612181858';
import * as wd from './wikidata.js?v=202612181858';
import { PRESET_CLUBS, crestUrl, crestPage } from './clubs.js?v=202612181858';
const presetFull = c => ({ ...c, logo: crestUrl(c.crest), logoSource: crestPage(c.crest), logoCheckedAt: '2026-12-18' });
const PRESET = new Map(PRESET_CLUBS.map(c => [c.id, presetFull(c)]));
import { matchScore, norm } from './util.js?v=202612181858';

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
  return [...list.map(p => ({ p, s: matchScore(q, [p.nameAr, p.nameEn, ...(p.aliasesAr || []), ...(p.aliasesEn || []), ...(p.aliasesOther || []), ...(p.customAliases || [])]) }))
    .filter(x => x.s >= 55).sort((a, b) => b.s - a.s).slice(0, limit).map(x => toCard(x.p)), ...fam].slice(0, limit + 6);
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
let bundleLoading = null;
export async function loadBundledDB(onProgress) {
  if (bundleLoading) return bundleLoading;
  bundleLoading = (async () => {
    const r = await fetch('data/db/index.json', { cache: 'no-cache' });
    if (!r.ok) return null;
    const ix = await r.json();
    if (await db.getMeta('bundleVersion') === ix.version) return ix;
    let done = 0;
    for (const f of ix.shards) {
      const list = await (await fetch(`data/db/${f}?v=${encodeURIComponent(ix.version)}`)).json();
      await db.putManyPlayers(list);
      done += list.length; onProgress?.(done, ix.count);
    }
    await db.setMeta('bundleVersion', ix.version); await db.setMeta('bundleCount', ix.count);
    invalidate(); trioIdx = null;
    return ix;
  })().catch(e => { console.warn('bundled db', e); return null; }).finally(() => { bundleLoading = null; });
  return bundleLoading;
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
  if (await db.getMeta('bundleVersion')) {
    const local = localTrioIndex(await localPlayers());
    if (local.length > 50) return (trioIdx = local);
  }
  const at = await db.getMeta('trioIndex_at');
  const saved = clean(await db.getMeta('trioIndex'));
  if (saved.length && at && (Date.now() - new Date(at)) / 864e5 < 14) return (trioIdx = saved);
  if (!wd.isOnline() || Date.now() - trioFailedAt < 20000) return saved;
  trioLoading = trioLoading || wd.trioIndex(PRESET_CLUBS.map(c => c.id)).then(async list => {
    if (list.length) { trioIdx = list; await db.setMeta('trioIndex', list); await db.setMeta('trioIndex_at', new Date().toISOString()); }
    else trioFailedAt = Date.now();
    return list.length ? list : saved;
  }).catch(() => { trioFailedAt = Date.now(); return saved; }).finally(() => { trioLoading = null; });
  return trioLoading;
}

// Three random famous clubs that at least one real player played for
// (verified official appearances), so there is always a correct answer.
export async function randomTrio({ usedClubs = new Set(), usedCombos = new Set() } = {}) {
  const { shuffle } = await import('./util.js');
  const idx = await loadTrioIndex();
  if (idx.length) {
    // favour well-known players (more Wikipedia languages) so the clubs make sense together
    const famous = idx.filter(x => x.f >= 45);
    const pool = shuffle(famous.length > 50 ? famous : idx);
    for (const e of pool.slice(0, 200)) {
      const fresh = e.cs.filter(c => !usedClubs.has(c));
      const ids = shuffle(fresh.length >= 3 ? fresh : e.cs).slice(0, 3);
      if (usedCombos.has([...ids].sort().join())) continue;
      const answers = idx.filter(x => ids.every(c => x.cs.includes(c))).map(x => x.p);
      return { ids, example: { id: e.p }, answers };
    }
  }
  // fallback while the index can't be loaded: check a few famous players at once
  const presetIds = new Set(PRESET_CLUBS.map(c => c.id));
  const pool = shuffle(await randomPool('all').catch(() => [])).slice(0, 8);
  const found = await Promise.race([
    Promise.any(pool.map(async id => {
      const p = await getPlayer(id);
      const clubs = [...new Set((p.career || []).filter(t => t.kind === 'club' && t.status === 'verified' && presetIds.has(t.teamId)).map(t => t.teamId))];
      if (clubs.length < 3) throw new Error('few');
      return { ids: shuffle(clubs).slice(0, 3), example: { id: p.id }, answers: [p.id] };
    })).catch(() => null),
    new Promise(r => setTimeout(() => r(null), 12000)),
  ]);
  if (found) return found;
  return { ids: shuffle(PRESET_CLUBS.filter(c => !usedClubs.has(c.id))).slice(0, 3).map(c => c.id), example: null, answers: [] };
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
  const missing = ids.filter(id => !out.some(o => o.id === id));
  if (missing.length && wd.isOnline()) {
    try { (await wd.playerSummaries(missing)).forEach(x => out.push({ id: x.id, nameAr: x.nameAr, nameEn: x.nameEn, image: x.image || '' })); } catch {}
  }
  return ids.map(id => out.find(o => o.id === id)).filter(Boolean);
}
