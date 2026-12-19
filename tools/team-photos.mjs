// Finds the pre-match TEAM PHOTO (the starting XI posing together) for each line-up in data/q/lineups.json,
// from Wikimedia Commons (free licences only). Strict: the file name must name the team AND look like a
// team photo (team / line-up / starting / squad / XI …) – anything unsure is left out.
// Writes data/q/teamphotos.json  { "<lineup id>": [ { url, file, page, license } ] }
import { readFileSync, writeFileSync } from 'node:fs';

const UA = 'la3eb-fi-althalatha/1.0 (https://mohdgsra.github.io/la3eb/; personal quiz game)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function api(base, params) {
  for (let i = 1; i <= 5; i++) {
    try {
      const r = await fetch(base + '?' + new URLSearchParams({ format: 'json', ...params }), { headers: { 'User-Agent': UA } });
      if (r.status === 429 || r.status >= 500) { await sleep(3000 * i); continue; }
      return await r.json();
    } catch { await sleep(2000 * i); }
  }
  return null;
}
const WP = 'https://en.wikipedia.org/w/api.php', CM = 'https://commons.wikimedia.org/w/api.php';
const TEAM_WORDS = /(team[ _-]?photo|team[ _-]?picture|line[ _-]?up|lineup|starting[ _-]?(xi|eleven|line|11)|\bxi\b|squad|formation|team[ _-]before|before[ _-]the[ _-](match|final|game)|teams?[ _-]\d{4}|mannschaftsfoto|startelf|equipo[ _-]titular|formazione)/i;
const BAD = /(logo|crest|badge|kit|map|stadium|trophy|ticket|poster|programme|program|celebrat|fans|supporters|\.svg$|diagram|chart)/i;
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// words that identify the team in a file name: "Inter Milan" → [inter], "FC Bayern Munich" → [bayern]
const STOP = new Set(['fc', 'cf', 'ac', 'as', 'sc', 'ss', 'afc', 'club', 'de', 'national', 'football', 'team', 'f.c.', 'c.f.', 'the', 'real', 'united', 'city', 'sporting', 'olympique', 'borussia', 'atletico', 'atlético', 'ssc', 'vfl', 'sv', 'rc', 'cd', 'ud', 'rcd', 'and', 'of']);
function teamTokens(t) {
  const name = norm((t.en || t.name || '').replace(/\(.*?\)/g, '').replace(/national (football|soccer) team/i, ''));
  const words = name.split(/[\s_.,-]+/).filter(w => w.length > 2 && !STOP.has(w));
  const special = { 'manchester united': ['united', 'man utd', 'manchester'], 'manchester city': ['city', 'man city', 'manchester'], 'real madrid': ['real madrid', 'real'], 'atletico madrid': ['atletico', 'atlético'], 'borussia dortmund': ['dortmund', 'bvb'], 'tottenham hotspur': ['tottenham', 'spurs'], 'paris saint-germain': ['psg', 'paris'] };
  for (const [k, v] of Object.entries(special)) if (name.includes(k)) return v;
  return words.length ? words : [name];
}

const lineups = JSON.parse(readFileSync('data/q/lineups.json', 'utf8'));
const byArticle = new Map();
for (const l of lineups) { const t = decodeURIComponent(l.source.split('/wiki/')[1] || '').replace(/_/g, ' '); (byArticle.get(t) || byArticle.set(t, []).get(t)).push(l); }

async function articleImages(title) {
  const j = await api(WP, { action: 'query', titles: title, prop: 'images', imlimit: '100', redirects: '1' });
  return Object.values(j?.query?.pages || {}).flatMap(p => (p.images || []).map(i => i.title));
}
async function commonsSearch(q) {
  const j = await api(CM, { action: 'query', list: 'search', srsearch: q, srnamespace: '6', srlimit: '40' });
  return (j?.query?.search || []).map(x => x.title);
}
async function fileInfo(titles) {
  const out = {};
  for (let i = 0; i < titles.length; i += 40) {
    const j = await api(CM, { action: 'query', titles: titles.slice(i, i + 40).join('|'), prop: 'imageinfo', iiprop: 'url|extmetadata|size', iiurlwidth: '1280' });
    for (const p of Object.values(j?.query?.pages || {})) {
      const ii = p.imageinfo?.[0]; if (!ii) continue;
      const lic = ii.extmetadata?.LicenseShortName?.value || '';
      if (/fair use|non-free/i.test(lic)) continue;
      if ((ii.width || 0) < 600 || (ii.width || 0) < (ii.height || 0)) continue;     // a team photo is wide
      out[p.title] = { url: ii.thumburl || ii.url, file: p.title.replace(/^File:/, ''), page: ii.descriptionurl, license: lic };
    }
  }
  return out;
}

const result = {}; const log = [];
for (const [article, ls] of byArticle) {
  const year = (article.match(/\d{4}/) || [''])[0];
  const comp = article.replace(/\d{4}/, '').replace(/final/i, '').trim();
  const cand = new Set(await articleImages(article));
  for (const l of ls) for (const q of [`${l.teams?.[0]?.en || ''} ${year} ${comp} team`, `${l.teams?.[0]?.en || ''} ${year} final line-up`]) (await commonsSearch(q)).forEach(t => cand.add(t));
  const files = [...cand].filter(t => TEAM_WORDS.test(t) && !BAD.test(t) && (!year || t.includes(year) || t.includes(String(+year - 1).slice(2) + '-' + year.slice(2)) || t.includes(year.slice(2))));
  const info = files.length ? await fileInfo(files) : {};
  for (const l of ls) {
    const tok = teamTokens(l.teams?.[0] || {});
    const other = teamTokens(l.teams?.[1] || {});
    const mine = Object.entries(info).filter(([t]) => { const n = norm(t); return tok.some(w => n.includes(norm(w))) && !other.some(w => n.includes(norm(w)) && !tok.some(x => norm(x) === norm(w))); });
    if (mine.length) { result[l.id] = mine.slice(0, 3).map(([, v]) => v); log.push(`ok ${l.id}: ${mine.map(([t]) => t).join(' | ')}`); }
    else log.push(`none ${l.id}`);
  }
  await sleep(300);
}
writeFileSync('data/q/teamphotos.json', JSON.stringify(result));
writeFileSync('data/q/teamphotos-log.txt', log.join('\n') + `\n${Object.keys(result).length} line-ups with a team photo`);
console.log(Object.keys(result).length, 'with photos');
