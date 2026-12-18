// Builds data/q/lineups.json: starting XIs of famous finals, read from English Wikipedia match
// articles (the line-up tables), with Arabic names from Wikidata labels. Runs on GitHub Actions.
import { writeFileSync, mkdirSync } from 'node:fs';

const UA = 'la3eb-fi-althalatha/1.0 (https://mohdgsra.github.io/la3eb/; personal quiz game)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const yrs = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const PAGES = [
  ...yrs(1993, 2025).map(y => [`${y} UEFA Champions League final`, `نهائي دوري أبطال أوروبا ${y}`]),
  ...[1990, 1994, 1998, 2002, 2006, 2010, 2014, 2018, 2022].map(y => [`${y} FIFA World Cup final`, `نهائي كأس العالم ${y}`]),
  ...[1996, 2000, 2004, 2008, 2012, 2016, 2020, 2024].map(y => [`UEFA Euro ${y} final`, `نهائي يورو ${y}`]),
  ...yrs(2010, 2025).map(y => [`${y} UEFA Europa League final`, `نهائي الدوري الأوروبي ${y}`]),
  ...yrs(1998, 2009).map(y => [`${y} UEFA Cup final`, `نهائي كأس الاتحاد الأوروبي ${y}`]),
  ...yrs(2000, 2025).map(y => [`${y} FA Cup final`, `نهائي كأس الاتحاد الإنجليزي ${y}`]),
  ...yrs(2010, 2025).map(y => [`${y} Copa del Rey final`, `نهائي كأس ملك إسبانيا ${y}`]),
  ...yrs(2010, 2025).map(y => [`${y} DFB-Pokal final`, `نهائي كأس ألمانيا ${y}`]),
  ...yrs(2010, 2025).map(y => [`${y} Coppa Italia final`, `نهائي كأس إيطاليا ${y}`]),
  ...yrs(2010, 2025).map(y => [`${y} EFL Cup final`, `نهائي كأس الرابطة الإنجليزية ${y}`]),
  ...[2004, 2007, 2011, 2015, 2019, 2021, 2024].map(y => [`${y} Copa América final`, `نهائي كوبا أمريكا ${y}`]),
  ['Copa América Centenario final', 'نهائي كوبا أمريكا 2016'],
  ...yrs(2005, 2024).map(y => [`${y} FIFA Club World Cup final`, `نهائي كأس العالم للأندية ${y}`]),
  ['2025 FIFA Club World Cup final', 'نهائي كأس العالم للأندية 2025'],
  ...yrs(2000, 2025).map(y => [`${y} UEFA Super Cup`, `كأس السوبر الأوروبي ${y}`]),
  ...[2004, 2006, 2008, 2010, 2012, 2013, 2015, 2017, 2019, 2021, 2023, 2025].map(y => [`${y} Africa Cup of Nations final`, `نهائي كأس أمم أفريقيا ${y}`]),
  ...[2004, 2007, 2011, 2015, 2019, 2023].map(y => [`${y} AFC Asian Cup final`, `نهائي كأس آسيا ${y}`]),
];
const LINE = { GK: 'GK', RB: 'DEF', CB: 'DEF', LB: 'DEF', RWB: 'DEF', LWB: 'DEF', SW: 'DEF', DF: 'DEF', DM: 'MID', CM: 'MID', RM: 'MID', LM: 'MID', AM: 'MID', CAM: 'MID', MF: 'MID', RW: 'FWD', LW: 'FWD', CF: 'FWD', ST: 'FWD', SS: 'FWD', FW: 'FWD', RF: 'FWD', LF: 'FWD' };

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
const WP = 'https://en.wikipedia.org/w/api.php', WD = 'https://www.wikidata.org/w/api.php';

// a player cell → link target + shown name
function person(cell) {
  let m = cell.match(/\{\{\s*sortname\s*\|([^}]*)\}\}/i);
  if (m) {
    const parts = m[1].split('|').map(s => s.trim());
    const pos = parts.filter(p => !p.includes('='));
    const named = Object.fromEntries(parts.filter(p => p.includes('=')).map(p => p.split('=').map(s => s.trim())));
    const shown = `${pos[0] || ''} ${pos[1] || ''}`.trim();
    let target = shown;
    if (pos[2] && pos[2] !== 'nolink') target = pos[2];
    if (named.dab) target = `${shown} (${named.dab})`;
    if (pos[2] === 'nolink' || named.nolink) target = null;
    return { shown, target };
  }
  m = cell.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
  if (m) return { shown: (m[2] || m[1]).trim(), target: m[1].trim() };
  return null;
}

function parseLineups(wt) {
  const lines = wt.split('\n');
  const teams = []; let cur = [], inTeam = false;
  for (const raw of lines) {
    const l = raw.trim();
    const m = l.match(/^\|\s*([A-Z]{2,3})\s*\|\|/);
    if (m && LINE[m[1]]) {
      if (!inTeam) { inTeam = true; cur = []; }
      const cells = l.split('||');
      const who = person(cells.slice(2).join('||')) || person(cells.slice(1).join('||'));
      if (who && cur.length < 11) cur.push({ pos: m[1], line: LINE[m[1]], ...who });
      continue;
    }
    if (inTeam && /substitut|manager|coach|head coach/i.test(l)) { if (cur.length === 11) teams.push(cur); inTeam = false; cur = []; }
  }
  return teams.slice(0, 2);
}
function infoTeams(wt) {
  const t = n => { const m = wt.match(new RegExp(`\\|\\s*team${n}\\s*=\\s*([^\\n]*)`)); if (!m) return null; const k = m[1].match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/); return k ? { target: k[1], shown: k[2] || k[1] } : { target: null, shown: m[1].replace(/\{\{[^}]*\}\}/g, '').trim() }; };
  return [t(1), t(2)];
}

async function arabicLabels(titles) {
  const out = new Map();
  for (let i = 0; i < titles.length; i += 45) {
    const part = titles.slice(i, i + 45);
    const j = await api(WP, { action: 'query', titles: part.join('|'), prop: 'pageprops', ppprop: 'wikibase_item', redirects: '1' });
    if (!j) continue;
    const back = new Map([...(j.query.normalized || []), ...(j.query.redirects || [])].map(x => [x.to, x.from]));
    const qids = {};
    for (const p of Object.values(j.query.pages || {})) {
      const q = p.pageprops?.wikibase_item; if (!q) continue;
      let t = p.title; const seen = new Set(); while (back.has(t) && !seen.has(t)) { seen.add(t); t = back.get(t); }
      qids[q] = (qids[q] || []).concat(t, p.title);
    }
    const ids = Object.keys(qids);
    if (ids.length) {
      const e = await api(WD, { action: 'wbgetentities', ids: ids.join('|'), props: 'labels', languages: 'ar|arz|en' });
      for (const [q, ent] of Object.entries(e?.entities || {})) {
        const ar = ent.labels?.ar?.value || ent.labels?.arz?.value || '';
        for (const t of qids[q]) out.set(t, { ar, qid: q });
      }
    }
    await sleep(300);
  }
  return out;
}

const result = []; const log = [];
for (const [title, arTitle] of PAGES) {
  const j = await api(WP, { action: 'parse', page: title, prop: 'wikitext', redirects: '1' });
  const wt = j?.parse?.wikitext?.['*'];
  if (!wt) { log.push('missing ' + title); continue; }
  const lu = parseLineups(wt);
  if (lu.length !== 2) { log.push(`no lineups ${title} (${lu.length})`); continue; }
  const tm = infoTeams(wt);
  const titles = [...lu.flat().map(p => p.target).filter(Boolean), ...tm.filter(Boolean).map(t => t.target).filter(Boolean)];
  const lab = await arabicLabels([...new Set(titles)]);
  lu.forEach((xi, k) => {
    const team = tm[k] || { shown: '' };
    const teamAr = (team.target && lab.get(team.target)?.ar) || team.shown;
    result.push({
      id: 'lu-' + title.replace(/\W+/g, '-').toLowerCase() + '-' + (k + 1),
      title: `${teamAr} — ${arTitle}`, team: teamAr, match: arTitle, source: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_')),
      xi: xi.map(p => { const L = p.target && lab.get(p.target); return { name: (L && L.ar) || p.shown, en: p.shown, qid: L?.qid || null, pos: p.pos, line: p.line }; }),
    });
  });
  log.push(`ok ${title}`);
  await sleep(400);
}
mkdirSync('data/q', { recursive: true });
writeFileSync('data/q/lineups.json', JSON.stringify(result));
writeFileSync('data/q/lineups-log.txt', log.join('\n') + `\n${result.length} lineups`);
console.log(result.length, 'lineups');
