// Internet research + verification engine.
// Sources: Wikidata (career, appearances, identity), Wikipedia (club crests, articles),
// Wikimedia Commons (player photos, flags). All are free public APIs with CORS, no keys.

import { norm, hasArabic } from './util.js?v=202612251808';

const WDQS = 'https://query.wikidata.org/sparql';
const WDAPI = 'https://www.wikidata.org/w/api.php';
const ENWIKI = 'https://en.wikipedia.org/w/api.php';

export const FOOTBALLER = 'Q937857';
const LOAN = 'Q2914547';
const NATIONAL_TYPES = new Set(['Q6979593', 'Q135408445', 'Q1194951']);
const YOUTH_RE = /(youth|academy|reserves?|under-?\s?\d\d|\bu-?\d\d\b|\bii\b|\bb team\b|\s[bc]$|atl[eè]tic$|castilla|primavera|juvenil|jugend|amateure|\bjong\b|sub-?\d\d|olympic|cantera)/i;
const NATIONAL_RE = /(national (association )?football team|national team|national under|olympic football team)/i;

export class NetError extends Error { constructor(m) { super(m); this.offline = true; } }

let online = true;
const listeners = new Set();
export function onNet(fn) { listeners.add(fn); fn(online); }
function setOnline(v) { if (v !== online) { online = v; listeners.forEach(f => f(v)); } }
export function isOnline() { return navigator.onLine !== false; }
export const netLog = [];

async function getJSON(url, { timeout = 20000, tries = 2 } = {}) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/sparql-results+json, application/json' } });
      clearTimeout(t);
      if (r.status === 429 || r.status >= 500) { lastErr = new Error('HTTP ' + r.status); await new Promise(s => setTimeout(s, 1200 * (i + 1))); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      setOnline(true);
      return j;
    } catch (e) {
      clearTimeout(t);
      lastErr = e;
      if (e.name === 'TypeError' || e.name === 'AbortError') { /* network */ }
    }
  }
  netLog.unshift({ at: new Date().toISOString(), url: url.slice(0, 160), error: (lastErr && (lastErr.name + ': ' + lastErr.message)) || '?' }); netLog.length = Math.min(netLog.length, 10);
  if (lastErr && (lastErr.name === 'TypeError' || lastErr.name === 'AbortError')) { if (navigator.onLine === false) setOnline(false); throw new NetError('لا يوجد اتصال بالإنترنت أو المصدر لا يستجيب'); }
  throw lastErr;
}

export async function sparql(q) {
  // spaces around '.' are kept: a dot right before a word would join a name like wd:Q5 to that word
  const compact = q.replace(/\s+/g, ' ').replace(/ ?([{}(),;=]) ?/g, '$1').trim();
  const j = await getJSON(WDQS + '?format=json&query=' + encodeURIComponent(compact), { timeout: 30000 });
  return j.results.bindings.map(b => {
    const o = {};
    for (const k in b) o[k] = b[k].value;
    return o;
  });
}

const qidOf = uri => String(uri || '').split('/').pop();
const api = p => getJSON(WDAPI + '?' + new URLSearchParams({ format: 'json', origin: '*', ...p }));

export function commonsThumb(file, w = 400) {
  if (!file) return '';
  const name = decodeURIComponent(String(file).split('/').pop()).replace(/ /g, '_');
  return 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(name) + '?width=' + w;
}
export function commonsPage(file) {
  if (!file) return '';
  const name = decodeURIComponent(String(file).split('/').pop()).replace(/ /g, '_');
  return 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(name);
}

// ---------- Search (finds candidate Wikidata items) ----------
async function searchIds(q, filter, limit = 15) {
  const jobs = [
    api({ action: 'query', list: 'search', srsearch: `${q} ${filter}`, srlimit: String(limit), srnamespace: '0' })
      .then(j => (j.query?.search || []).map(s => s.title)).catch(e => { if (e.offline) throw e; return []; }),
  ];
  const langs = hasArabic(q) ? ['ar', 'arz', 'en'] : ['en', 'ar', 'fr', 'es'];
  for (const lang of langs) {
    jobs.push(api({ action: 'wbsearchentities', search: q, language: lang, uselang: 'ar', type: 'item', limit: String(limit) })
      .then(j => (j.search || []).map(s => s.id)).catch(e => { if (e.offline) throw e; return []; }));
  }
  const lists = await Promise.all(jobs);
  const seen = new Set(), out = [];
  // interleave so the best hit of each method comes first
  for (let i = 0; i < limit * 2; i++) for (const l of lists) { const id = l[i]; if (id && /^Q\d+$/.test(id) && !seen.has(id)) { seen.add(id); out.push(id); } }
  return out.slice(0, 30);
}

const values = ids => ids.map(i => 'wd:' + i).join(' ');

// Short cards for a list of ids; keeps football players only.
export async function playerSummaries(ids) {
  if (!ids.length) return [];
  const rows = await sparql(`SELECT DISTINCT ?p ?ar ?en ?arz ?dob ?img ?enw ?natAr ?natEn ?flag ?club ?clubAr ?clubEn ?end ?apps ?descAr ?descEn ?sl WHERE {
    VALUES ?p { ${values(ids)} } ?p wdt:P106 wd:${FOOTBALLER}.
    OPTIONAL{?p rdfs:label ?ar FILTER(lang(?ar)="ar")} OPTIONAL{?p rdfs:label ?en FILTER(lang(?en)="en")}
    OPTIONAL{?p rdfs:label ?arz FILTER(lang(?arz)="arz")}
    OPTIONAL{?p schema:description ?descAr FILTER(lang(?descAr)="ar")} OPTIONAL{?p schema:description ?descEn FILTER(lang(?descEn)="en")}
    OPTIONAL{?p wdt:P569 ?dob} OPTIONAL{?p wdt:P18 ?img} OPTIONAL{?p wikibase:sitelinks ?sl} OPTIONAL{?w schema:about ?p; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?enw}
    OPTIONAL{?p wdt:P1532|wdt:P27 ?nat. OPTIONAL{?nat rdfs:label ?natAr FILTER(lang(?natAr)="ar")} OPTIONAL{?nat rdfs:label ?natEn FILTER(lang(?natEn)="en")} OPTIONAL{?nat wdt:P41 ?flag}}
    OPTIONAL{?p p:P54 ?st. ?st ps:P54 ?club. OPTIONAL{?st pq:P582 ?end} OPTIONAL{?st pq:P580 ?start} OPTIONAL{?st pq:P1350 ?apps}
      OPTIONAL{?club rdfs:label ?clubAr FILTER(lang(?clubAr)="ar")} OPTIONAL{?club rdfs:label ?clubEn FILTER(lang(?clubEn)="en")}}
  }`);
  const map = new Map();
  for (const r of rows) {
    const id = qidOf(r.p);
    let o = map.get(id);
    if (!o) {
      o = { id, nameAr: r.ar || r.arz || '', nameEn: r.en || '', dob: r.dob || '', image: r.img ? commonsThumb(r.img, 200) : '',
        nationality: r.natAr || r.natEn || '', flag: r.flag ? commonsThumb(r.flag, 40) : '', desc: r.descAr || r.descEn || '', fame: +r.sl || 0, enwiki: r.enw || '', clubs: [] };
      map.set(id, o);
    }
    if (r.club && !NATIONAL_RE.test(r.clubEn || '') && r.apps !== '0') {
      const cid = qidOf(r.club);
      if (!o.clubs.some(c => c.id === cid && c.end === (r.end || ''))) o.clubs.push({ id: cid, ar: r.clubAr || r.clubEn || cid, en: r.clubEn || '', end: r.end || '', apps: r.apps });
    }
  }
  const noImg = [...map.values()].filter(o => !o.image && o.enwiki);
  if (noImg.length) {
    const imgs = await wikiImages(noImg.map(o => o.enwiki), 200).catch(() => new Map());
    noImg.forEach(o => { const x = imgs.get(o.enwiki); if (x) o.image = x.src; });
  }
  return ids.filter(i => map.has(i)).map(i => {
    const o = map.get(i);
    const current = o.clubs.filter(c => !c.end && !YOUTH_RE.test(c.en)).pop();
    const last = o.clubs.filter(c => c.end && !YOUTH_RE.test(c.en)).sort((a, b) => a.end < b.end ? 1 : -1)[0];
    o.currentClub = current ? current.ar : '';
    o.lastClub = !current && last ? last.ar : '';
    o.clubNames = [...new Set(o.clubs.filter(c => !YOUTH_RE.test(c.en)).map(c => c.ar))].slice(0, 6);
    delete o.clubs;
    return o;
  });
}

export async function searchPlayersOnline(q) {
  const ids = await searchIds(q, `haswbstatement:P106=${FOOTBALLER}`, 15);
  const list = await playerSummaries(ids);
  return list;
}

// ---------- Full player record ----------
const NOT_PHOTO = /(logo|crest|badge|emblem|signature|signatur|firma|flag|map|stadium|kit|jersey|shirt|\.svg$)/i;

// Photo from the player's English Wikipedia article (used only when Wikidata has no photo)
export async function wikiImages(titles, px = 400) {
  const out = new Map();
  for (let i = 0; i < titles.length; i += 40) {
    const chunk = titles.slice(i, i + 40);
    const j = await getJSON(ENWIKI + '?' + new URLSearchParams({ action: 'query', titles: chunk.join('|'), prop: 'pageimages', piprop: 'thumbnail|name',
      pithumbsize: String(px), pilicense: 'any', format: 'json', origin: '*', redirects: '1' }));
    const back = new Map([...(j.query?.normalized || []), ...(j.query?.redirects || [])].map(r => [r.to, r.from]));
    for (const pg of Object.values(j.query?.pages || {})) {
      if (!pg.thumbnail || NOT_PHOTO.test(pg.pageimage || '')) continue;
      let t = pg.title; const seen = new Set();
      while (back.has(t) && !seen.has(t)) { seen.add(t); t = back.get(t); }
      out.set(t, { src: pg.thumbnail.source, file: pg.pageimage, page: 'https://en.wikipedia.org/wiki/File:' + encodeURIComponent(pg.pageimage) });
      out.set(pg.title, out.get(t));
    }
  }
  return out;
}

export async function fetchPlayer(qid) {
  if (!/^Q\d+$/.test(qid)) throw new Error('رقم لاعب غير صحيح');
  const rows = await sparql(`SELECT ?kind ?v ?ar ?en ?x1 ?x2 ?x3 ?x4 ?x5 ?x6 ?x7 ?x8 ?x9 WHERE {
    VALUES ?item { wd:${qid} }
    { ?item rdfs:label ?v. BIND("label" AS ?kind) BIND(lang(?v) AS ?x1) FILTER(lang(?v) IN ("ar","en","arz")) }
    UNION { ?item skos:altLabel ?v. BIND("alias" AS ?kind) BIND(lang(?v) AS ?x1) FILTER(lang(?v) IN ("ar","en","arz","fr","es","pt")) }
    UNION { ?item schema:description ?v. BIND("desc" AS ?kind) BIND(lang(?v) AS ?x1) FILTER(lang(?v) IN ("ar","en")) }
    UNION { ?item wdt:P106 ?v. BIND("occ" AS ?kind) }
    UNION { ?item wdt:P569 ?v. BIND("dob" AS ?kind) }
    UNION { ?item wdt:P570 ?v. BIND("dod" AS ?kind) }
    UNION { ?item wdt:P2048 ?v. BIND("height" AS ?kind) }
    UNION { ?item wdt:P18 ?v. BIND("img" AS ?kind) }
    UNION { ?item wdt:P19 ?v. BIND("birthplace" AS ?kind) OPTIONAL{?v rdfs:label ?ar FILTER(lang(?ar)="ar")} OPTIONAL{?v rdfs:label ?en FILTER(lang(?en)="en")} }
    UNION { ?item wdt:P1532 ?v. BIND("sportnat" AS ?kind) OPTIONAL{?v rdfs:label ?ar FILTER(lang(?ar)="ar")} OPTIONAL{?v rdfs:label ?en FILTER(lang(?en)="en")} OPTIONAL{?v wdt:P41 ?x1} }
    UNION { ?item wdt:P27 ?v. BIND("nat" AS ?kind) OPTIONAL{?v rdfs:label ?ar FILTER(lang(?ar)="ar")} OPTIONAL{?v rdfs:label ?en FILTER(lang(?en)="en")} OPTIONAL{?v wdt:P41 ?x1} }
    UNION { ?item wdt:P413 ?v. BIND("pos" AS ?kind) OPTIONAL{?v rdfs:label ?ar FILTER(lang(?ar)="ar")} OPTIONAL{?v rdfs:label ?en FILTER(lang(?en)="en")} }
    UNION { ?item p:P166 ?s. ?s ps:P166 ?v. BIND("award" AS ?kind) OPTIONAL{?s pq:P585 ?x1} OPTIONAL{?v rdfs:label ?ar FILTER(lang(?ar)="ar")} OPTIONAL{?v rdfs:label ?en FILTER(lang(?en)="en")} }
    UNION { ?v schema:about ?item; schema:isPartOf <https://ar.wikipedia.org/>. BIND("wikiAr" AS ?kind) }
    UNION { ?v schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>. BIND("wikiEn" AS ?kind) }
    UNION { ?item p:P54 ?st. ?st ps:P54 ?v. BIND("team" AS ?kind) BIND(STR(?st) AS ?x5)
      OPTIONAL{?st pq:P580 ?x1} OPTIONAL{?st pq:P582 ?x2} OPTIONAL{?st pq:P1350 ?x3} OPTIONAL{?st pq:P1351 ?x4} OPTIONAL{?st pq:P1642 ?x6}
      OPTIONAL{?st wikibase:rank ?x9}
      OPTIONAL{?v rdfs:label ?ar FILTER(lang(?ar)="ar")} OPTIONAL{?v rdfs:label ?en FILTER(lang(?en)="en")}
      OPTIONAL{?v wdt:P31 ?x7} OPTIONAL{?tw schema:about ?v; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?x8} }
    UNION { ?item p:P54 ?st. ?st prov:wasDerivedFrom ?r. BIND("ref" AS ?kind) BIND(STR(?st) AS ?x5)
      OPTIONAL{?r pr:P854 ?v} OPTIONAL{?r pr:P248 ?x1. ?x1 rdfs:label ?en FILTER(lang(?en)="en")} OPTIONAL{?r pr:P143 ?x2. ?x2 rdfs:label ?ar FILTER(lang(?ar)="en")} }
  }`);
  const p = buildPlayer(qid, rows);
  if (!p.image && p.links.wikiEn) {
    const title = decodeURIComponent(p.links.wikiEn.split('/wiki/')[1] || '').replace(/_/g, ' ');
    try { const x = (await wikiImages([title], 500)).get(title); if (x) p.image = { file: x.file, url: x.src, page: x.page, source: 'Wikipedia' }; } catch { /* no photo */ }
  }
  return p;
}

function classifyTeam(t) {
  if (t.types.some(x => NATIONAL_TYPES.has(x)) || NATIONAL_RE.test(t.nameEn)) return 'national';
  if (YOUTH_RE.test(t.nameEn)) return 'youth';
  return 'club';
}

export function buildPlayer(qid, rows) {
  const p = { id: qid, nameAr: '', nameEn: '', aliasesAr: [], aliasesEn: [], aliasesOther: [], descAr: '', descEn: '', isFootballer: false,
    dob: '', dod: '', height: '', birthplace: '', nationalities: [], positions: [], awards: [], image: null, links: {}, career: [], international: [] };
  const teams = new Map(), refs = new Map(), natSeen = new Set(), sportNat = [];
  let labelArz = '';
  for (const r of rows) {
    switch (r.kind) {
      case 'label': if (r.x1 === 'ar') p.nameAr = r.v; else if (r.x1 === 'en') p.nameEn = r.v; else labelArz = r.v; break;
      case 'alias': (r.x1 === 'ar' || r.x1 === 'arz' ? p.aliasesAr : r.x1 === 'en' ? p.aliasesEn : p.aliasesOther).push(r.v); break;
      case 'desc': if (r.x1 === 'ar') p.descAr = r.v; else p.descEn = r.v; break;
      case 'occ': if (qidOf(r.v) === FOOTBALLER) p.isFootballer = true; break;
      case 'dob': if (!p.dob) p.dob = r.v; break;
      case 'dod': if (!p.dod) p.dod = r.v; break;
      case 'height': if (!p.height) p.height = r.v; break;
      case 'img': if (!p.image) p.image = { file: decodeURIComponent(r.v.split('/').pop()), url: commonsThumb(r.v, 500), page: commonsPage(r.v), source: 'Wikimedia Commons' }; break;
      case 'birthplace': if (!p.birthplace) p.birthplace = r.ar || r.en || ''; break;
      case 'sportnat': case 'nat': {
        const id = qidOf(r.v); if (natSeen.has(id)) break; natSeen.add(id);
        const n = { id, ar: r.ar || r.en || id, en: r.en || '', flag: r.x1 ? commonsThumb(r.x1, 60) : '' };
        if (r.kind === 'sportnat') sportNat.push(n); else p.nationalities.push(n);
        break;
      }
      case 'pos': { const v = r.ar || r.en; if (v && !p.positions.includes(v)) p.positions.push(v); break; }
      case 'award': { const id = qidOf(r.v); if (!p.awards.some(a => a.id === id && a.year === (r.x1 || '').slice(0, 4))) p.awards.push({ id, ar: r.ar || r.en || id, en: r.en || '', year: (r.x1 || '').slice(0, 4) }); break; }
      case 'wikiAr': p.links.wikiAr = r.v; break;
      case 'wikiEn': p.links.wikiEn = r.v; break;
      case 'team': {
        let s = teams.get(r.x5);
        if (!s) {
          s = { st: r.x5, teamId: qidOf(r.v), nameAr: r.ar || '', nameEn: r.en || '', start: r.x1 || '', end: r.x2 || '',
            apps: r.x3 != null && r.x3 !== '' ? Number(r.x3) : null, goals: r.x4 != null && r.x4 !== '' ? Number(r.x4) : null,
            loan: qidOf(r.x6) === LOAN, deprecated: /Deprecated/.test(r.x9 || ''), types: [], enwiki: r.x8 || '' };
          teams.set(r.x5, s);
        }
        const ty = qidOf(r.x7); if (ty && !s.types.includes(ty)) s.types.push(ty);
        if (!s.enwiki && r.x8) s.enwiki = r.x8;
        break;
      }
      case 'ref': {
        const list = refs.get(r.x5) || []; refs.set(r.x5, list);
        if (r.v && !list.some(x => x.url === r.v)) list.push({ url: r.v, label: r.en || hostOf(r.v) });
        else if (r.en && !list.some(x => x.label === r.en)) list.push({ url: '', label: r.en });
        else if (r.ar && !r.en && !list.some(x => x.label === 'imported from ' + r.ar)) list.push({ url: '', label: 'imported from ' + r.ar, imported: true });
        break;
      }
    }
  }
  if (!p.nameAr && labelArz) p.nameAr = labelArz;
  if (!p.nationalities.length) p.nationalities = sportNat; else sportNat.forEach(n => { if (!p.nationalities.some(x => x.id === n.id)) p.nationalities.unshift(n); });
  p.links.wikidata = `https://www.wikidata.org/wiki/${qid}`;

  // Group statements into clubs
  const statementUrl = `https://www.wikidata.org/wiki/${qid}#P54`;
  const byTeam = new Map();
  for (const s of teams.values()) {
    if (s.deprecated) continue;
    s.kind = classifyTeam(s);
    s.sources = [{ url: statementUrl, label: 'Wikidata – member of sports team (P54)' }, ...(refs.get(s.st) || [])];
    s.status = s.apps == null ? 'uncertain' : s.apps > 0 ? 'verified' : 'no_appearance';
    let t = byTeam.get(s.teamId);
    if (!t) { t = { teamId: s.teamId, nameAr: s.nameAr, nameEn: s.nameEn, kind: s.kind, enwiki: s.enwiki, stints: [] }; byTeam.set(s.teamId, t); }
    t.stints.push({ start: s.start, end: s.end, apps: s.apps, goals: s.goals, loan: s.loan, status: s.status, sources: s.sources });
  }
  for (const t of byTeam.values()) {
    t.stints.sort((a, b) => (a.start || '9') < (b.start || '9') ? -1 : 1);
    t.start = t.stints[0].start;
    t.end = t.stints.some(x => !x.end) ? '' : t.stints.map(x => x.end).sort().pop();
    const known = t.stints.filter(x => x.apps != null);
    t.apps = known.length ? known.reduce((s, x) => s + x.apps, 0) : null;
    t.goals = t.stints.some(x => x.goals != null) ? t.stints.reduce((s, x) => s + (x.goals || 0), 0) : null;
    t.loan = t.stints.every(x => x.loan) && t.stints.length > 0;
    t.anyLoan = t.stints.some(x => x.loan);
    t.status = t.stints.some(x => x.status === 'verified') ? 'verified' : t.stints.some(x => x.status === 'uncertain') ? 'uncertain' : 'no_appearance';
    t.seniorAppearance = t.status === 'verified' ? true : t.status === 'no_appearance' ? false : null;
    const extra = new Map();
    t.stints.forEach(x => x.sources.forEach(s => extra.set(s.url || s.label, s)));
    t.sources = [...extra.values()];
    t.independentSources = t.sources.filter(s => s.url && !/wikidata\.org/.test(s.url)).length + t.sources.filter(s => !s.url && !s.imported && s.label).length;
    (t.kind === 'national' ? p.international : p.career).push(t);
  }
  const sortKey = t => t.start || '9999';
  p.career.sort((a, b) => sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0);
  p.international.sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1);
  p.awards.sort((a, b) => (a.year || '0') < (b.year || '0') ? 1 : -1);

  const seniorOpen = p.career.filter(t => t.kind === 'club' && !t.end && t.status !== 'no_appearance');
  p.currentClub = seniorOpen.length ? { id: seniorOpen[seniorOpen.length - 1].teamId, ar: seniorOpen[seniorOpen.length - 1].nameAr || seniorOpen[seniorOpen.length - 1].nameEn } : null;
  const lastDone = p.career.filter(t => t.kind === 'club' && t.status === 'verified').sort((a, b) => (a.end || '9') < (b.end || '9') ? 1 : -1)[0];
  p.lastClub = p.currentClub || (lastDone ? { id: lastDone.teamId, ar: lastDone.nameAr || lastDone.nameEn } : null);
  p.retired = !!p.dod || !seniorOpen.length;
  p.fetchedAt = new Date().toISOString();
  p.verifiedAt = p.fetchedAt;
  p.source = 'wikidata';
  return p;
}

function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } }

// ---------- Clubs ----------
export async function searchClubsOnline(q) {
  const ids = await searchIds(q, 'haswbstatement:P31=Q476028', 12);
  return clubSummaries(ids, true);
}

export async function clubSummaries(ids, onlyClubs = false) {
  if (!ids.length) return [];
  const rows = await sparql(`SELECT ?c ?ar ?en ?logo ?cAr ?enwiki ?lgAr ?lgEn ?isClub WHERE {
    VALUES ?c { ${values(ids)} }
    ${onlyClubs ? '?c wdt:P31/wdt:P279* wd:Q476028.' : ''}
    OPTIONAL{?c rdfs:label ?ar FILTER(lang(?ar)="ar")} OPTIONAL{?c rdfs:label ?en FILTER(lang(?en)="en")}
    OPTIONAL{?c wdt:P154 ?logo} OPTIONAL{?c wdt:P17 ?k. ?k rdfs:label ?cAr FILTER(lang(?cAr)="ar")}
    OPTIONAL{?c wdt:P118 ?lg. OPTIONAL{?lg rdfs:label ?lgAr FILTER(lang(?lgAr)="ar")} OPTIONAL{?lg rdfs:label ?lgEn FILTER(lang(?lgEn)="en")}}
    OPTIONAL{?w schema:about ?c; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?enwiki}
  }`);
  const map = new Map();
  for (const r of rows) {
    const id = qidOf(r.c);
    if (!map.has(id)) map.set(id, { id, ar: r.ar || r.en || id, en: r.en || '', country: r.cAr || '', league: r.lgAr || r.lgEn || '', enwiki: r.enwiki || '', wdLogo: r.logo || '' });
    const o = map.get(id);
    if (!o.league && (r.lgAr || r.lgEn)) o.league = r.lgAr || r.lgEn;
  }
  const list = ids.filter(i => map.has(i)).map(i => map.get(i)).filter(c => !onlyClubs || c.ar !== c.id);
  await resolveLogos(list);
  return list;
}

const LOGO_NAME = /(logo|crest|badge|emblem|escudo|wappen|shield|wordmark|insignia|stemma|ecusson|blason|\.svg$)/i;
const NOT_LOGO = /(stadium|stadion|estadio|kit|jersey|shirt|team photo|squad|players|map|flag of)/i;

// Finds a crest for each club: English Wikipedia infobox image first (the official crest),
// then Wikidata's logo (P154). A picture whose file name does not look like a crest is rejected,
// so a wrong image is never shown – the page shows a clean placeholder instead.
export async function resolveLogos(clubs) {
  const need = clubs.filter(c => c.enwiki && !c.logo);
  for (let i = 0; i < need.length; i += 40) {
    const chunk = need.slice(i, i + 40);
    try {
      const j = await getJSON(ENWIKI + '?' + new URLSearchParams({ action: 'query', titles: chunk.map(c => c.enwiki).join('|'), prop: 'pageimages',
        piprop: 'thumbnail|name', pithumbsize: '160', pilicense: 'any', format: 'json', origin: '*', redirects: '1' }));
      const pages = Object.values(j.query?.pages || {});
      const redirect = new Map((j.query?.redirects || []).map(r => [r.to, r.from]));
      const normalized = new Map((j.query?.normalized || []).map(r => [r.to, r.from]));
      for (const pg of pages) {
        const from = redirect.get(pg.title) || pg.title;
        const orig = normalized.get(from) || from;
        const c = chunk.find(x => x.enwiki === orig || x.enwiki === pg.title || x.enwiki === from);
        if (c && pg.thumbnail && LOGO_NAME.test(pg.pageimage || '') && !NOT_LOGO.test(pg.pageimage || '')) {
          c.logo = pg.thumbnail.source;
          c.logoSource = 'https://en.wikipedia.org/wiki/File:' + encodeURIComponent(pg.pageimage);
        }
      }
    } catch (e) { if (e.offline) throw e; }
  }
  for (const c of clubs) {
    if (!c.logo && c.wdLogo) {
      const f = decodeURIComponent(c.wdLogo.split('/').pop());
      if (LOGO_NAME.test(f) && !NOT_LOGO.test(f)) { c.logo = commonsThumb(c.wdLogo, 160); c.logoSource = commonsPage(c.wdLogo); }
    }
    c.logoCheckedAt = new Date().toISOString();
  }
  return clubs;
}

// ---------- Random pools for the automatic modes ----------
export async function famousPlayers({ legends = false, limit = 300 } = {}) {
  const rows = await sparql(`SELECT DISTINCT ?p ?sl WHERE {
    ?p wdt:P106 wd:${FOOTBALLER}; wikibase:sitelinks ?sl. FILTER(?sl > ${legends ? 45 : 55})
    ?p p:P54 ?s1. ?s1 pq:P1350 ?a1. FILTER(?a1 > 30)
    ?p p:P54 ?s2. ?s2 pq:P1350 ?a2. FILTER(?a2 > 0 && ?s1 != ?s2)
    ${legends ? `?p wdt:P569 ?dob. FILTER(YEAR(?dob) < 1986) FILTER NOT EXISTS { ?p p:P54 ?o. ?o pq:P580 ?os. FILTER NOT EXISTS { ?o pq:P582 ?oe } FILTER(YEAR(?os) > 2012) }` : ''}
  } ORDER BY DESC(?sl) LIMIT ${limit}`);
  return rows.map(r => qidOf(r.p));
}

// Players who played for a club (for the Club History mode answers list)
export async function clubPlayers(clubId, limit = 400) {
  const rows = await sparql(`SELECT DISTINCT ?p ?ar ?en ?sl WHERE {
    ?p p:P54 ?s. ?s ps:P54 wd:${clubId}; pq:P1350 ?a. FILTER(?a > 0) ?p wikibase:sitelinks ?sl.
    OPTIONAL{?p rdfs:label ?ar FILTER(lang(?ar)="ar")} OPTIONAL{?p rdfs:label ?en FILTER(lang(?en)="en")}
  } ORDER BY DESC(?sl) LIMIT ${limit}`);
  return rows.map(r => ({ id: qidOf(r.p), nameAr: r.ar || '', nameEn: r.en || '' }));
}

export function searchKeys(p) {
  return [p.nameAr, p.nameEn, ...(p.aliasesAr || []), ...(p.aliasesEn || []), ...(p.aliasesOther || []), ...(p.customAliases || [])]
    .filter(Boolean).map(norm);
}


// Famous players with official first-team appearances (P1350 > 0) for at least
// three of the given clubs. Done in small batches of clubs (each answers in a few
// seconds) as compact TSV, then combined here — one big query is too slow.
async function sparqlTSV(q, timeout = 25000) {
  const compact = q.replace(/\s+/g, ' ').replace(/ ?([{}(),;=]) ?/g, '$1').trim();
  for (let i = 0; i < 2; i++) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(WDQS + '?query=' + encodeURIComponent(compact), { signal: ctl.signal, headers: { Accept: 'text/tab-separated-values' } });
      clearTimeout(t);
      if (r.status === 429 || r.status >= 500) { await new Promise(s => setTimeout(s, 1500 * (i + 1))); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return (await r.text()).split('\n').slice(1).filter(Boolean).map(l => l.split('\t'));
    } catch (e) { clearTimeout(t); if (i) throw e; }
  }
  throw new Error('WDQS busy');
}
export async function trioIndex(clubIds, minFame = 30) {
  const qid = v => (v || '').replace(/[<>]/g, '').split('/').pop();
  const batches = []; for (let i = 0; i < clubIds.length; i += 8) batches.push(clubIds.slice(i, i + 8));
  const pairs = new Map();   // player -> { cs:Set, f }
  let ok = 0;
  const run = async b => {
    const rows = await sparqlTSV(`SELECT DISTINCT ?p ?c ?sl WHERE {
      VALUES ?c { ${b.map(id => 'wd:' + id).join(' ')} }
      ?st ps:P54 ?c ; pq:P1350 ?a . FILTER(?a > 0)
      ?p p:P54 ?st . ?p wikibase:sitelinks ?sl . FILTER(?sl >= ${minFame}) }`);
    for (const [p, c, sl] of rows) {
      const id = qid(p); if (!id) continue;
      const e = pairs.get(id) || { cs: new Set(), f: +((String(sl).match(/\d+/) || [0])[0]) };
      e.cs.add(qid(c)); pairs.set(id, e);
    }
    ok++;
  };
  // three batches at a time
  for (let i = 0; i < batches.length; i += 3) await Promise.all(batches.slice(i, i + 3).map(b => run(b).catch(() => {})));
  if (!ok) throw new Error('index failed');
  return [...pairs].filter(([, e]) => e.cs.size >= 3).map(([p, e]) => ({ p, cs: [...e.cs], f: e.f }));
}

// One player's photo, fetched live when the host asks for it: Wikidata image (P18) first,
// then the photo of the player's English Wikipedia article. Returns null if neither exists.
export async function playerPhoto(qid, enName = '') {
  let enwiki = '';
  if (qid) {
    const j = await getJSON(WDAPI + '?' + new URLSearchParams({ action: 'wbgetentities', ids: qid, props: 'claims|sitelinks', sitefilter: 'enwiki', format: 'json', origin: '*' }));
    const e = j.entities?.[qid];
    const f = (e?.claims?.P18 || []).sort((a, b) => (b.rank === 'preferred') - (a.rank === 'preferred'))[0]?.mainsnak?.datavalue?.value;
    if (f && !NOT_PHOTO.test(f)) return { url: commonsThumb(f, 300), page: commonsPage(f) };
    enwiki = e?.sitelinks?.enwiki?.title || '';
  }
  const t = enwiki || enName; if (!t) return null;
  const m = await wikiImages([t], 300);
  const x = m.get(t); return x ? { url: x.src, page: x.page } : null;
}

// One club's / national team's crest, fetched live when the host asks: the crest in the English
// Wikipedia infobox first, then Wikidata's logo (P154). Pictures that are clearly not a crest are skipped.
export async function teamCrest(enTitle, qid) {
  if (enTitle) {
    const j = await getJSON(ENWIKI + '?' + new URLSearchParams({ action: 'query', titles: enTitle, prop: 'pageimages', piprop: 'thumbnail|name', pithumbsize: '160', pilicense: 'any', format: 'json', origin: '*', redirects: '1' }));
    const pg = Object.values(j.query?.pages || {})[0];
    if (pg?.thumbnail && !NOT_LOGO.test(pg.pageimage || '') && !/\.(jpe?g)$/i.test(pg.pageimage || '')) return pg.thumbnail.source;
  }
  if (qid) {
    const j = await getJSON(WDAPI + '?' + new URLSearchParams({ action: 'wbgetentities', ids: qid, props: 'claims', format: 'json', origin: '*' }));
    const f = (j.entities?.[qid]?.claims?.P154 || []).sort((a, b) => (b.rank === 'preferred') - (a.rank === 'preferred'))[0]?.mainsnak?.datavalue?.value;
    if (f) return commonsThumb(f, 160);
  }
  return null;
}
