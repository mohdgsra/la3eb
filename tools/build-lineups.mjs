// Builds data/q/lineups.json: starting XIs of famous finals, read from English Wikipedia match
// articles (the line-up tables), with Arabic names from Wikidata labels. Runs on GitHub Actions.
import { writeFileSync, mkdirSync } from 'node:fs';

const UA = 'la3eb-fi-althalatha/1.0 (https://mohdgsra.github.io/la3eb/; personal quiz game)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const yrs = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const PAGES = [
  ...yrs(1993, 2026).map(y => [`${y} UEFA Champions League final`, `نهائي دوري أبطال أوروبا ${y}`]),
  ...[1990, 1994, 1998, 2002, 2006, 2010, 2014, 2018, 2022, 2026].map(y => [`${y} FIFA World Cup final`, `نهائي كأس العالم ${y}`]),
  ...[1996, 2000, 2004, 2008, 2012, 2016, 2020, 2024].map(y => [`UEFA Euro ${y} final`, `نهائي يورو ${y}`]),
  ...yrs(2010, 2026).map(y => [`${y} UEFA Europa League final`, `نهائي الدوري الأوروبي ${y}`]),
  ...yrs(1998, 2009).map(y => [`${y} UEFA Cup final`, `نهائي كأس الاتحاد الأوروبي ${y}`]),
  ...yrs(2000, 2026).map(y => [`${y} FA Cup final`, `نهائي كأس الاتحاد الإنجليزي ${y}`]),
  ...yrs(2010, 2026).map(y => [`${y} Copa del Rey final`, `نهائي كأس ملك إسبانيا ${y}`]),
  ...yrs(2010, 2026).map(y => [`${y} DFB-Pokal final`, `نهائي كأس ألمانيا ${y}`]),
  ...yrs(2010, 2026).map(y => [`${y} Coppa Italia final`, `نهائي كأس إيطاليا ${y}`]),
  ...yrs(2010, 2026).map(y => [`${y} EFL Cup final`, `نهائي كأس الرابطة الإنجليزية ${y}`]),
  ...[2004, 2007, 2011, 2015, 2019, 2021, 2024].map(y => [`${y} Copa América final`, `نهائي كوبا أمريكا ${y}`]),
  ['Copa América Centenario final', 'نهائي كوبا أمريكا 2016'],
  ...yrs(2005, 2024).map(y => [`${y} FIFA Club World Cup final`, `نهائي كأس العالم للأندية ${y}`]),
  ['2025 FIFA Club World Cup final', 'نهائي كأس العالم للأندية 2025'],
  ...yrs(2000, 2026).map(y => [`${y} UEFA Super Cup`, `كأس السوبر الأوروبي ${y}`]),
  ...[2004, 2006, 2008, 2010, 2012, 2013, 2015, 2017, 2019, 2021, 2023, 2025].map(y => [`${y} Africa Cup of Nations final`, `نهائي كأس أمم أفريقيا ${y}`]),
  ...[2004, 2007, 2011, 2015, 2019, 2023].map(y => [`${y} AFC Asian Cup final`, `نهائي كأس آسيا ${y}`]),
];
// knockout stages (every match before the final has its own line-up tables) + famous single matches
const KO = [
  ...[1990, 1994, 1998, 2002, 2006, 2010, 2014, 2018, 2022, 2026].map(y => [`${y} FIFA World Cup knockout stage`, `كأس العالم ${y}`, 'FIFA World Cup']),
  ...[1996, 2000, 2004, 2008, 2012, 2016, 2020, 2024].map(y => [`UEFA Euro ${y} knockout stage`, `يورو ${y}`, 'UEFA European Championship']),
  ...[2015, 2016, 2019, 2021, 2024].map(y => [`${y} Copa América knockout stage`, `كوبا أمريكا ${y}`, 'Copa América']),
  ['Copa América Centenario knockout stage', 'كوبا أمريكا 2016', 'Copa América'],
  ['2026 FIFA World Cup round of 32', 'كأس العالم 2026', 'FIFA World Cup', 'دور الـ32'],
];
const FAMOUS = [
  ['Argentina v England (1986 FIFA World Cup)', 'ربع نهائي كأس العالم 1986: الأرجنتين ضد إنجلترا', 'FIFA World Cup'],
  ['Italy v West Germany (1970 FIFA World Cup)', 'مباراة القرن — نصف نهائي كأس العالم 1970', 'FIFA World Cup'],
  ['Uruguay v Brazil (1950 FIFA World Cup)', 'ماراكانازو — كأس العالم 1950', 'FIFA World Cup'],
  ['1986 FIFA World Cup final', 'نهائي كأس العالم 1986', 'FIFA World Cup'],
  ['1982 FIFA World Cup final', 'نهائي كأس العالم 1982', 'FIFA World Cup'],
  ['1978 FIFA World Cup final', 'نهائي كأس العالم 1978', 'FIFA World Cup'],
  ['1974 FIFA World Cup final', 'نهائي كأس العالم 1974', 'FIFA World Cup'],
  ['1970 FIFA World Cup final', 'نهائي كأس العالم 1970', 'FIFA World Cup'],
  ['Brazil v Italy (1982 FIFA World Cup)', 'كأس العالم 1982: إيطاليا ضد البرازيل', 'FIFA World Cup'],
  ['West Germany v France (1982 FIFA World Cup)', 'نصف نهائي كأس العالم 1982: ألمانيا الغربية ضد فرنسا', 'FIFA World Cup'],
  ['Barcelona 6–1 Paris Saint-Germain', 'ريمونتادا برشلونة 6–1 باريس سان جيرمان 2017', 'UEFA Champions League'],
  ['2017 Barcelona v Paris Saint-Germain', 'ريمونتادا برشلونة 6–1 باريس سان جيرمان 2017', 'UEFA Champions League'],
  ['Liverpool 4–0 Barcelona', 'ليفربول 4–0 برشلونة — نصف نهائي دوري الأبطال 2019', 'UEFA Champions League'],
  ['2019 Liverpool v Barcelona', 'ليفربول 4–0 برشلونة — نصف نهائي دوري الأبطال 2019', 'UEFA Champions League'],
  ['Manchester City 3–2 Queens Park Rangers', 'مانشستر سيتي 3–2 كوينز بارك رينجرز 2012 (أغويرو 93:20)', null],
  ['2012 Manchester City v Queens Park Rangers', 'مانشستر سيتي 3–2 كوينز بارك رينجرز 2012 (أغويرو 93:20)', null],
  ['Manchester United 8–2 Arsenal', 'مانشستر يونايتد 8–2 آرسنال 2011', null],
  ['Real Madrid 2–6 Barcelona', 'ريال مدريد 2–6 برشلونة 2009', null],
  ['2009 El Clásico (May)', 'ريال مدريد 2–6 برشلونة 2009', null],
  ['Bayern Munich 2–8 Barcelona', 'برشلونة 8–2 بايرن ميونخ — ربع نهائي دوري الأبطال 2020', 'UEFA Champions League'],
  ['Barcelona 2–8 Bayern Munich', 'برشلونة 2–8 بايرن ميونخ — ربع نهائي دوري الأبطال 2020', 'UEFA Champions League'],
  ['Liverpool 4–3 Newcastle United', 'ليفربول 4–3 نيوكاسل 1996', null],
  ['Ajax 2–3 Tottenham Hotspur', 'أياكس 2–3 توتنهام — نصف نهائي دوري الأبطال 2019', 'UEFA Champions League'],
  ['Deportivo La Coruña 4–0 Milan', 'ديبورتيفو 4–0 ميلان 2004', 'UEFA Champions League'],
  ['Roma 3–0 Barcelona', 'روما 3–0 برشلونة 2018', 'UEFA Champions League'],
];
// the competition behind each kind of final (Wikidata item → its logo, P154)
const COMP = [[/Champions League final/, 'UEFA Champions League'], [/FIFA World Cup final/, 'FIFA World Cup'], [/UEFA Euro \\d+ final/, 'UEFA European Championship'], [/Europa League final/, 'UEFA Europa League'], [/UEFA Cup final/, 'UEFA Europa League'],
  [/FA Cup final/, 'FA Cup'], [/Copa del Rey final/, 'Copa del Rey'], [/DFB-Pokal final/, 'DFB-Pokal'], [/Coppa Italia final/, 'Coppa Italia'], [/EFL Cup final/, 'EFL Cup'], [/Copa Am[ée]rica/, 'Copa América'],
  [/Club World Cup final/, 'FIFA Club World Cup'], [/UEFA Super Cup/, 'UEFA Super Cup'], [/Africa Cup of Nations final/, 'Africa Cup of Nations'], [/AFC Asian Cup final/, 'AFC Asian Cup']];
const filePath = f => f ? 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(f.replace(/ /g, '_')) + '?width=160' : null;
async function logos(qids) {
  const out = {};
  for (let i = 0; i < qids.length; i += 45) {
    const e = await api(WD, { action: 'wbgetentities', ids: qids.slice(i, i + 45).join('|'), props: 'claims|labels', languages: 'ar|en' });
    for (const [q, ent] of Object.entries(e?.entities || {})) {
      const c = (ent.claims?.P154 || []).sort((a, b) => (b.rank === 'preferred') - (a.rank === 'preferred'))[0];
      out[q] = { logo: filePath(c?.mainsnak?.datavalue?.value), ar: ent.labels?.ar?.value || '' };
    }
  }
  return out;
}
const LOGO_NAME = /(logo|crest|badge|emblem|escudo|wappen|shield|wordmark|insignia|stemma|ecusson|blason|\.svg$)/i;
const NOT_LOGO = /(stadium|stadion|estadio|kit|jersey|shirt|team photo|squad|players|map|flag of|trophy|ball)/i;
// official crest as shown in the English Wikipedia infobox (same rule the main game uses)
async function infoboxCrests(titles) {
  const out = {};
  for (let i = 0; i < titles.length; i += 40) {
    const chunk = titles.slice(i, i + 40);
    const j = await api(WP, { action: 'query', titles: chunk.join('|'), prop: 'pageimages', piprop: 'thumbnail|name', pithumbsize: '160', pilicense: 'any', redirects: '1' });
    if (!j) continue;
    const back = new Map([...(j.query?.normalized || []), ...(j.query?.redirects || [])].map(x => [x.to, x.from]));
    for (const pg of Object.values(j.query?.pages || {})) {
      if (!pg.thumbnail || !LOGO_NAME.test(pg.pageimage || '') || NOT_LOGO.test(pg.pageimage || '')) continue;
      let t = pg.title; const seen = new Set(); out[t] = pg.thumbnail.source;
      while (back.has(t) && !seen.has(t)) { seen.add(t); t = back.get(t); out[t] = pg.thumbnail.source; }
    }
  }
  return out;
}
const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
function matchDate(wt) {
  // every "| date = …" line (infobox + football box), skipping maintenance tags like {{Use dmy dates|date=July 2021}}
  const lines = [...wt.matchAll(/^\s*\|\s*date\s*=\s*(.+)$/gim)].map(m => m[1]);
  for (const v of lines) {
    let k = v.match(/\{\{\s*(?:start date|start date and age|dts)\s*\|\s*(\d{4})\s*\|\s*(\d{1,2})\s*\|\s*(\d{1,2})/i);
    if (k) return `${k[1]}-${k[2].padStart(2, '0')}-${k[3].padStart(2, '0')}`;
    k = v.match(/^\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/); if (k && MONTHS[k[2].toLowerCase()]) return `${k[3]}-${String(MONTHS[k[2].toLowerCase()]).padStart(2, '0')}-${k[1].padStart(2, '0')}`;
    k = v.match(/^\s*([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/); if (k && MONTHS[k[1].toLowerCase()]) return `${k[3]}-${String(MONTHS[k[1].toLowerCase()]).padStart(2, '0')}-${k[2].padStart(2, '0')}`;
  }
  return null;
}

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

const ROUND = [[/round of 32/i, 'دور الـ32'], [/round of 16|second round|eighth-finals/i, 'دور الـ16'], [/quarter-?finals?/i, 'ربع نهائي'], [/semi-?finals?/i, 'نصف نهائي'], [/third[- ]place|third place|match for third/i, 'مباراة المركز الثالث'], [/^\s*final\s*$/i, 'FINAL']];
const CODE = { ARG:'Argentina',BRA:'Brazil',GER:'Germany',FRG:'West Germany',ITA:'Italy',ESP:'Spain',FRA:'France',ENG:'England',NED:'Netherlands',POR:'Portugal',BEL:'Belgium',CRO:'Croatia',URU:'Uruguay',MEX:'Mexico',USA:'United States',SUI:'Switzerland',SWE:'Sweden',DEN:'Denmark',RUS:'Russia',COL:'Colombia',CHI:'Chile',JPN:'Japan',KOR:'South Korea',MAR:'Morocco',SEN:'Senegal',GHA:'Ghana',NGA:'Nigeria',CMR:'Cameroon',AUS:'Australia',POL:'Poland',ROU:'Romania',BUL:'Bulgaria',IRL:'Republic of Ireland',CZE:'Czech Republic',TCH:'Czechoslovakia',TUR:'Turkey',GRE:'Greece',WAL:'Wales',SCO:'Scotland',NIR:'Northern Ireland',UKR:'Ukraine',AUT:'Austria',HUN:'Hungary',SVK:'Slovakia',SVN:'Slovenia',SRB:'Serbia',YUG:'Yugoslavia',FRY:'Serbia and Montenegro',ISL:'Iceland',NOR:'Norway',PAR:'Paraguay',PER:'Peru',ECU:'Ecuador',VEN:'Venezuela',BOL:'Bolivia',CRC:'Costa Rica',ALG:'Algeria',TUN:'Tunisia',KSA:'Saudi Arabia',IRN:'Iran',QAT:'Qatar',CAN:'Canada',JAM:'Jamaica',GEO:'Georgia',ALB:'Albania',CIV:'Ivory Coast',RSA:'South Africa',EGY:'Egypt',ISR:'Israel',PAN:'Panama',HON:'Honduras',BIH:'Bosnia and Herzegovina',MKD:'North Macedonia',FIN:'Finland',LVA:'Latvia',CIS:'CIS',CPV:'Cape Verde',COD:'DR Congo',UZB:'Uzbekistan',JOR:'Jordan',HAI:'Haiti',CUW:'Curaçao',NZL:'New Zealand' };
// one page with many matches → [{text, round, teams:[{target,shown}]}]
function koMatches(wt, defRound = null) {
  const out = []; let round = defRound, head = null;
  const parts = wt.split(/(^=+[^=\n]+=+\s*$)/m);
  let buf = '';
  const flush = () => {
    const boxes = buf.split(/\{\{\s*(?:#invoke:\s*)?football ?box/i).slice(1);
    boxes.forEach((b, i) => {
      const fld = n => { const m = b.match(new RegExp(`\\|\\s*team${n}\\s*=\\s*([^\\n|]*(?:\\|[^\\n}]*\\}\\})?)`)); return m ? m[1] : ''; };
      const team = (raw, k) => {
        const l = raw.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/); if (l) return { target: l[1], shown: l[2] || l[1] };
        const c = raw.match(/\{\{\s*(?:#invoke:\s*flag\s*\|\s*)?fb\w*(?:-rt)?\s*\|\s*([A-Z]{3})/i); if (c && CODE[c[1].toUpperCase()]) { const n = CODE[c[1].toUpperCase()]; return { target: n + ' national football team', shown: n }; }
        const hv = head && boxes.length === 1 && head.split(/\s+(?:vs?\.?|v)\s+/i); if (hv && hv.length === 2) { const n = hv[k].trim(); return { target: n + ' national football team', shown: n }; }
        return null;
      };
      const t1 = team(fld(1), 0), t2 = team(fld(2), 1);
      if (t1 && t2) out.push({ text: '{{Football box' + b, round, teams: [t1, t2] });
    });
    buf = '';
  };
  for (const p of parts) {
    const h = p.match(/^=+\s*([^=]+?)\s*=+\s*$/);
    if (h) { flush(); const r = ROUND.find(x => x[0].test(h[1])); if (r) round = r[1]; head = h[1]; continue; }
    buf += p;
  }
  flush();
  return out.filter(m => m.round && m.round !== 'FINAL');
}
const compLab = await arabicLabels([...new Set([...COMP.map(c => c[1]), 'UEFA European Championship', 'Copa América'])]);
const compQ = Object.fromEntries([...COMP.map(c => c[1]), 'UEFA European Championship', 'Copa América'].map(c => [c, compLab.get(c)?.qid]));
const compLogos = await logos(Object.values(compQ).filter(Boolean));
const compCrest = await infoboxCrests([...new Set([...COMP.map(c => c[1]), 'UEFA European Championship', 'Copa América'])]);
const compLogo = cq => cq ? (compCrest[cq] || (compQ[cq] && compLogos[compQ[cq]]?.logo) || null) : null;
const compAr = { 'FIFA World Cup': 'كأس العالم', 'UEFA European Championship': 'بطولة أمم أوروبا', 'UEFA Champions League': 'دوري أبطال أوروبا', 'Copa América': 'كوبا أمريكا' };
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
  const date = matchDate(wt);
  const tq = tm.map(t => t?.target && lab.get(t.target)?.qid).filter(Boolean);
  const tl = tq.length ? await logos(tq) : {};
  const tc = await infoboxCrests(tm.map(t => t?.target).filter(Boolean));
  const teamInfo = tm.map(t => { const L = t?.target && lab.get(t.target); return { name: (L && L.ar) || t?.shown || '', en: t?.target || '', qid: L?.qid || null, logo: (t?.target && tc[t.target]) || (L?.qid && tl[L.qid]?.logo) || null }; });
  const cq = (COMP.find(c => c[0].test(title)) || [])[1];
  lu.forEach((xi, k) => {
    const team = tm[k] || { shown: '' };
    const teamAr = (team.target && lab.get(team.target)?.ar) || team.shown;
    result.push({
      date, teams: [teamInfo[k], teamInfo[1 - k]], comp: { name: arTitle.replace(/^نهائي /, '').replace(/\s*\d{4}$/, ''), logo: cq ? (compCrest[cq] || (compQ[cq] && compLogos[compQ[cq]]?.logo) || null) : null, en: cq || null },
      id: 'lu-' + title.replace(/\W+/g, '-').toLowerCase() + '-' + (k + 1),
      title: `${teamAr} — ${arTitle}`, team: teamAr, match: arTitle, source: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_')),
      xi: xi.map(p => { const L = p.target && lab.get(p.target); return { name: (L && L.ar) || p.shown, en: p.shown, qid: L?.qid || null, pos: p.pos, line: p.line }; }),
    });
  });
  log.push(`ok ${title}`);
  await sleep(400);
}
async function addMatch({ wt, lu, tm, idBase, arTitle, cq, src }) {
  const titles = [...lu.flat().map(p => p.target).filter(Boolean), ...tm.map(t => t.target).filter(Boolean)];
  const lab = await arabicLabels([...new Set(titles)]);
  const tq = tm.map(t => t?.target && lab.get(t.target)?.qid).filter(Boolean);
  const tl = tq.length ? await logos(tq) : {};
  const tc = await infoboxCrests(tm.map(t => t?.target).filter(Boolean));
  const teamInfo = tm.map(t => { const L = t?.target && lab.get(t.target); return { name: (L && L.ar) || t?.shown || '', en: t?.target || '', qid: L?.qid || null, logo: (t?.target && tc[t.target]) || (L?.qid && tl[L.qid]?.logo) || null }; });
  const date = matchDate(wt);
  lu.forEach((xi, k) => {
    const teamAr = teamInfo[k].name;
    result.push({
      date, teams: [teamInfo[k], teamInfo[1 - k]], comp: { name: compAr[cq] || '', logo: compLogo(cq), en: cq || null },
      id: 'lu-' + idBase + '-' + (k + 1), title: `${teamAr} — ${arTitle}`, team: teamAr, match: arTitle, source: src, famous: true,
      xi: xi.map(p => { const L = p.target && lab.get(p.target); return { name: (L && L.ar) || p.shown, en: p.shown, qid: L?.qid || null, pos: p.pos, line: p.line }; }),
    });
  });
}
const slug = t => t.replace(/\W+/g, '-').toLowerCase();
const seenFam = new Set();
for (const [title, arTitle, cq] of FAMOUS) {
  if (seenFam.has(arTitle)) continue;
  const j = await api(WP, { action: 'parse', page: title, prop: 'wikitext', redirects: '1' });
  const wt = j?.parse?.wikitext?.['*'];
  if (!wt) { log.push('missing ' + title); continue; }
  const lu = parseLineups(wt);
  if (lu.length !== 2) { log.push(`no lineups ${title} (${lu.length})`); continue; }
  let tm = infoTeams(wt);
  if (!tm[0] || !tm[1]) { const m = koMatches(wt)[0] || { teams: [] }; tm = m.teams; }
  if (!tm[0]?.target || !tm[1]?.target) { const bx = (wt.match(/\{\{\s*football ?box[\s\S]*?\n\}\}/i) || [''])[0]; const tt = n => { const k = bx.match(new RegExp(`team${n}\\s*=\\s*[^\\n]*?\\[\\[([^\\]|]+)(?:\\|([^\\]]+))?`)); return k ? { target: k[1], shown: k[2] || k[1] } : null; }; tm = [tt(1), tt(2)]; }
  if (!tm[0] || !tm[1]) { log.push('no teams ' + title); continue; }
  const src = 'https://en.wikipedia.org/wiki/' + encodeURIComponent((j.parse.title || title).replace(/ /g, '_'));
  await addMatch({ wt, lu, tm, idBase: slug(j.parse.title || title), arTitle, cq, src });
  seenFam.add(arTitle); log.push('ok ' + title); await sleep(400);
}
for (const [page, arComp, cq, defRound] of KO) {
  const j = await api(WP, { action: 'parse', page, prop: 'wikitext', redirects: '1' });
  const wt = j?.parse?.wikitext?.['*'];
  if (!wt) { log.push('missing ' + page); continue; }
  const ms = koMatches(wt, defRound); let n = 0;
  for (const m of ms) {
    const lu = parseLineups(m.text);
    if (lu.length !== 2) { log.push(`  no lineups ${page}: ${m.teams.map(t => t.shown).join(' v ')} (${lu.length})`); continue; }
    const arTitle = `${m.round} ${arComp}: ${'{T1}'} ضد ${'{T2}'}`;
    const before = result.length;
    await addMatch({ wt: m.text, lu, tm: m.teams, idBase: slug(page) + '-' + slug(m.teams.map(t => t.shown).join('-v-')), arTitle, cq, src: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(page.replace(/ /g, '_')) });
    const a = result[before], b = result[before + 1];
    const t1 = a.teams[0].name.replace(/^منتخب\s+/, '').replace(/\s+(?:الوطني\s+)?لكرة القدم$/, ''), t2 = b.teams[0].name.replace(/^منتخب\s+/, '').replace(/\s+(?:الوطني\s+)?لكرة القدم$/, '');
    for (const r of [a, b]) { r.match = r.match.replace('{T1}', t1).replace('{T2}', t2); r.title = `${r.team} — ${r.match}`; }
    n++; await sleep(300);
  }
  log.push(`ok ${page}: ${n}/${ms.length} matches`);
}
mkdirSync('data/q', { recursive: true });
writeFileSync('data/q/lineups.json', JSON.stringify(result));
writeFileSync('data/q/lineups-log.txt', log.join('\n') + `\n${result.length} lineups`);
console.log(result.length, 'lineups');
