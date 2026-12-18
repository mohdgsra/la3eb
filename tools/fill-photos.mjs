// Adds a photo (English Wikipedia lead image) to players in the compact database that have none.
// Slow and polite (Wikipedia rate limits): node tools/fill-photos.mjs data/db
import { readFileSync, writeFileSync } from 'node:fs';

const DIR = process.argv[2] || 'data/db';
const UA = 'la3eb-fi-althalatha/1.0 (https://mohdgsra.github.io/la3eb/; personal quiz game)';
const NOT_PHOTO = /(logo|crest|badge|emblem|flag|signature|map|kit|\.svg$)/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ix = JSON.parse(readFileSync(`${DIR}/index.json`, 'utf8'));
let added = 0, asked = 0;

async function ask(titles) {
  const url = 'https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', titles: titles.join('|'), prop: 'pageimages', piprop: 'thumbnail|name', pithumbsize: '400', pilicense: 'any', format: 'json', redirects: '1' });
  for (let i = 1; i <= 6; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    if (r.status === 429 || r.status >= 500) { await sleep(5000 * i); continue; }
    if (!r.ok) return new Map();
    const j = await r.json();
    const back = new Map([...(j.query?.normalized || []), ...(j.query?.redirects || [])].map(x => [x.to, x.from]));
    const out = new Map();
    for (const pg of Object.values(j.query?.pages || {})) {
      if (!pg.thumbnail || NOT_PHOTO.test(pg.pageimage || '')) continue;
      let t = pg.title; const seen = new Set();
      while (back.has(t) && !seen.has(t)) { seen.add(t); t = back.get(t); }
      out.set(t, pg.thumbnail.source);
    }
    return out;
  }
  return new Map();
}

for (const f of ix.shards) {
  const list = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8'));
  const need = list.filter(p => !p.m && p.w);
  for (let i = 0; i < need.length; i += 40) {
    const part = need.slice(i, i + 40);
    const titles = part.map(p => decodeURIComponent(p.w).replace(/_/g, ' '));
    const got = await ask(titles); asked += part.length;
    part.forEach((p, k) => { const src = got.get(titles[k]); if (src) { p.m = '!' + src; added++; } });
    await sleep(1500);
  }
  writeFileSync(`${DIR}/${f}`, JSON.stringify(list));
  console.log(`${f}: asked ${asked}, photos added ${added}`);
}
console.log(`DONE photos: ${added} added`);
