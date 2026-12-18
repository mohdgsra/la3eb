// Builds the bundled player database (data/db/*.json) from Wikidata.
// Runs on GitHub Actions (it has internet access): node tools/build-db.mjs
// Players: everyone recorded at the top clubs of the big five leagues (current and retired),
// plus foreign (non-Saudi) players of the top Saudi clubs. Each player's FULL career is kept,
// built with the same code the game uses (js/wikidata.js → buildPlayer), so verification rules are identical.

import { writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { buildPlayer, wikiImages } from '../js/wikidata.js';
import { PRESET_CLUBS } from '../js/clubs.js';

const WDQS = 'https://query.wikidata.org/sparql';
const UA = 'la3eb-fi-althalatha/1.0 (https://mohdgsra.github.io/la3eb/; personal quiz game)';
const BIG5 = new Set(['الدوري الإنجليزي', 'الدوري الإسباني', 'الدوري الإيطالي', 'الدوري الألماني', 'الدوري الفرنسي']);
const SAUDI = new Set(['دوري روشن السعودي']);
const MIN_FAME = Number(process.env.MIN_FAME || 8);   // Wikipedia language count — filters out unknown squad players
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS || 14000);
const OUT = 'data/db';
const log = [];
const say = (...a) => { const s = a.join(' '); console.log(s); log.push(s); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function query(q, { tries = 6 } = {}) {
  const body = 'query=' + encodeURIComponent(q.replace(/\s+/g, ' '));
  for (let i = 1; i <= tries; i++) {
    try {
      const r = await fetch(WDQS, { method: 'POST', headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(70000) });
      if (r.status === 429 || r.status >= 500) { const wait = Number(r.headers.get('retry-after')) * 1000 || 4000 * i * i; say(`  wdqs ${r.status}, waiting ${wait / 1000}s`); await sleep(wait); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200));
      const j = await r.json();
      return j.results.bindings.map(b => { const o = {}; for (const k in b) o[k] = b[k].value; return o; });
    } catch (e) { if (i === tries) throw e; say(`  retry ${i}: ${e.message}`); await sleep(3000 * i); }
  }
}
const qid = u => String(u || '').split('/').pop();

// ---------- 1) which players ----------
const big5 = PRESET_CLUBS.filter(c => BIG5.has(c.league));
const saudi = PRESET_CLUBS.filter(c => SAUDI.has(c.league));
say(`clubs: ${big5.length} big-five + ${saudi.length} Saudi (foreigners only)`);
const fame = new Map();
for (const c of [...big5, ...saudi]) {
  const foreignOnly = SAUDI.has(c.league);
  const rows = await query(`SELECT DISTINCT ?p ?sl WHERE {
    ?p p:P54 ?st . ?st ps:P54 wd:${c.id} . ?p wdt:P106 wd:Q937857 ; wikibase:sitelinks ?sl . FILTER(?sl >= ${MIN_FAME})
    ${foreignOnly ? 'FILTER NOT EXISTS { ?p wdt:P1532 wd:Q851 } FILTER NOT EXISTS { ?p wdt:P27 wd:Q851 }' : ''} }`);
  rows.forEach(r => fame.set(qid(r.p), Math.max(fame.get(qid(r.p)) || 0, +r.sl)));
  say(`${c.en}: ${rows.length} players (total ${fame.size})`);
  await sleep(600);
}
let ids = [...fame.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
if (ids.length > MAX_PLAYERS) { say(`keeping the ${MAX_PLAYERS} best-known of ${ids.length}`); ids = ids.slice(0, MAX_PLAYERS); }

// ---------- 2) full profile of each player (same query as the game, many players at once) ----------
const DETAIL = vals => `SELECT ?item ?kind ?v ?ar ?en ?x1 ?x2 ?x3 ?x4 ?x5 ?x6 ?x7 ?x8 ?x9 WHERE {
  VALUES ?item { ${vals} }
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
  UNION { ?v schema:about ?item; schema:isPartOf <https://ar.wikipedia.org/>. BIND("wikiAr" AS ?kind) }
  UNION { ?v schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>. BIND("wikiEn" AS ?kind) }
  UNION { ?item p:P54 ?st. ?st ps:P54 ?v. BIND("team" AS ?kind) BIND(STR(?st) AS ?x5)
    OPTIONAL{?st pq:P580 ?x1} OPTIONAL{?st pq:P582 ?x2} OPTIONAL{?st pq:P1350 ?x3} OPTIONAL{?st pq:P1351 ?x4} OPTIONAL{?st pq:P1642 ?x6}
    OPTIONAL{?st wikibase:rank ?x9}
    OPTIONAL{?v rdfs:label ?ar FILTER(lang(?ar)="ar")} OPTIONAL{?v rdfs:label ?en FILTER(lang(?en)="en")}
    OPTIONAL{?v wdt:P31 ?x7} OPTIONAL{?tw schema:about ?v; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?x8} }
  UNION { ?item p:P54 ?st. ?st prov:wasDerivedFrom ?r. BIND("ref" AS ?kind) BIND(STR(?st) AS ?x5)
    OPTIONAL{?r pr:P854 ?v} OPTIONAL{?r pr:P248 ?x1. ?x1 rdfs:label ?en FILTER(lang(?en)="en")} OPTIONAL{?r pr:P143 ?x2. ?x2 rdfs:label ?ar FILTER(lang(?ar)="en")} }
}`;

// keep the file small: drop what the game never shows from the bundled copy
function compact(p) {
  delete p.awards; delete p.descEn; delete p.height; delete p.birthplace; delete p.positions;
  p.aliasesOther = (p.aliasesOther || []).slice(0, 4);
  for (const t of [...p.career, ...p.international]) {
    delete t.enwiki;
    t.sources = (t.sources || []).slice(0, 3);
    for (const s of t.stints) s.sources = (s.sources || []).slice(0, 2);
  }
  p.international = p.international.map(t => ({ teamId: t.teamId, nameAr: t.nameAr, nameEn: t.nameEn, kind: t.kind, start: t.start, end: t.end, apps: t.apps, goals: t.goals, status: t.status, stints: [], sources: [] }));
  return p;
}

const players = [];
const BATCH = 25;
const started = Date.now();
let failed = 0;
for (let i = 0; i < ids.length; i += BATCH) {
  const part = ids.slice(i, i + BATCH);
  let rows;
  try { rows = await query(DETAIL(part.map(x => 'wd:' + x).join(' '))); }
  catch (e) {
    // a batch that is too heavy: try the players one by one
    rows = [];
    for (const one of part) { try { rows.push(...await query(DETAIL('wd:' + one))); } catch { failed++; } }
  }
  const by = new Map(); rows.forEach(r => { const k = qid(r.item); if (!by.has(k)) by.set(k, []); by.get(k).push(r); });
  for (const id of part) {
    const r = by.get(id); if (!r) continue;
    const p = buildPlayer(id, r);
    if (!p.isFootballer || !p.career.length) continue;
    p.fame = fame.get(id) || 0;
    p.bundled = true;
    players.push(compact(p));
  }
  if ((i / BATCH) % 20 === 0) say(`details ${Math.min(i + BATCH, ids.length)}/${ids.length} · ${Math.round((Date.now() - started) / 1000)}s`);
  await sleep(250);
}

// ---------- 3) photo for players without a Wikidata image (Wikipedia lead image) ----------
const noImg = players.filter(p => !p.image && p.links.wikiEn);
say(`photos from Wikipedia for ${noImg.length} players`);
for (let i = 0; i < noImg.length; i += 40) {
  const part = noImg.slice(i, i + 40);
  const titles = part.map(p => decodeURIComponent(p.links.wikiEn.split('/wiki/')[1] || '').replace(/_/g, ' '));
  try {
    const m = await wikiImages(titles, 500);
    part.forEach((p, k) => { const x = m.get(titles[k]); if (x) p.image = { file: x.file, url: x.src, page: x.page, source: 'Wikipedia' }; });
  } catch (e) { say('  photos batch failed: ' + e.message); }
  await sleep(200);
}

// ---------- 4) write shards ----------
players.sort((a, b) => b.fame - a.fame);
if (existsSync(OUT)) rmSync(OUT, { recursive: true });
mkdirSync(OUT, { recursive: true });
const SHARD = 1500, shards = [];
for (let i = 0; i < players.length; i += SHARD) {
  const f = `p${shards.length}.json`;
  writeFileSync(`${OUT}/${f}`, JSON.stringify(players.slice(i, i + SHARD)));
  shards.push(f);
}
const version = new Date().toISOString();
writeFileSync(`${OUT}/index.json`, JSON.stringify({ version, count: players.length, shards, clubs: [...big5, ...saudi].map(c => c.id), minFame: MIN_FAME, failed }));
say(`DONE: ${players.length} players in ${shards.length} files, ${failed} failed, ${Math.round((Date.now() - started) / 60000)} min`);
writeFileSync(`${OUT}/build-log.txt`, log.join('\n'));
