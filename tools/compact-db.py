# Turns the full build (data/db/p*.json) into a small download for phones (data/db2/).
# Keeps every fact the game uses: names, aliases, photo, nationality, fame, and every
# club stint with years, official appearances, goals, loan flag and verification status.
import json, glob, os, sys, re, urllib.parse

SRC = sys.argv[1] if len(sys.argv) > 1 else 'data/db'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'data/db2'
ST = {'verified': 1, 'uncertain': 2, 'no_appearance': 0}
KIND = {'club': 0, 'youth': 1, 'national': 2}

def yr(s): return (s or '')[:4]
def fname(u):
    if not u: return ''
    m = re.search(r'Special:FilePath/([^?]+)', u)
    return urllib.parse.unquote(m.group(1)) if m else u

clubs, players = {}, []
for f in sorted(glob.glob(f'{SRC}/p*.json'), key=lambda x: int(re.sub(r'\D', '', os.path.basename(x)))):
    for p in json.load(open(f, encoding='utf-8')):
        name_en = p.get('nameEn') or ''
        wiki_en = (p.get('links') or {}).get('wikiEn', '')
        if not name_en and wiki_en:
            name_en = urllib.parse.unquote(wiki_en.split('/wiki/')[-1]).replace('_', ' ')
            name_en = re.sub(r'\s*\(.*?\)$', '', name_en)
        al = []
        for a in (p.get('aliasesAr') or []) + (p.get('aliasesEn') or []) + (p.get('aliasesOther') or [])[:2]:
            if a and a not in al and a not in (p.get('nameAr'), name_en): al.append(a)
        img = p.get('image') or None
        m = ''
        if img:
            m = fname(img.get('url')) if img.get('source') == 'Wikimedia Commons' else ('!' + img.get('url', ''))
        nat = [[n.get('ar') or n.get('en') or '', fname(n.get('flag'))] for n in (p.get('nationalities') or [])[:2]]
        def teams(lst):
            out = []
            for t in lst:
                clubs.setdefault(t['teamId'], [t.get('nameAr') or '', t.get('nameEn') or ''])
                if t['kind'] == 'national':
                    out.append([t['teamId'], 2, [[yr(t.get('start')), yr(t.get('end')), t.get('apps'), t.get('goals'), 0, ST.get(t.get('status'), 2)]]])
                    continue
                out.append([t['teamId'], KIND[t['kind']], [[yr(s.get('start')), yr(s.get('end')), s.get('apps'), s.get('goals'), 1 if s.get('loan') else 0, ST.get(s.get('status'), 2)] for s in t['stints']]])
            return out
        rec = {'i': p['id'], 'a': p.get('nameAr') or '', 'e': name_en, 'f': p.get('fame') or 0,
               'c': teams(p.get('career') or []), 't': teams(p.get('international') or [])}
        if al: rec['k'] = al[:8]
        if m: rec['m'] = m
        if nat: rec['n'] = nat
        if p.get('dob'): rec['b'] = p['dob'][:10]
        if p.get('dod'): rec['x'] = p['dod'][:10]
        if p.get('descAr'): rec['s'] = p['descAr'][:80]
        if wiki_en: rec['w'] = wiki_en.split('/wiki/')[-1]
        if (p.get('links') or {}).get('wikiAr'): rec['wa'] = p['links']['wikiAr'].split('/wiki/')[-1]
        players.append(rec)

os.makedirs(OUT, exist_ok=True)
for old in glob.glob(f'{OUT}/*.json'): os.remove(old)
players.sort(key=lambda r: -r['f'])
SHARD = 3500
shards = []
for i in range(0, len(players), SHARD):
    name = f'p{len(shards)}.json'
    json.dump(players[i:i + SHARD], open(f'{OUT}/{name}', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    shards.append(name)
json.dump(clubs, open(f'{OUT}/clubs.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
src_ix = json.load(open(f'{SRC}/index.json'))
json.dump({'version': src_ix['version'], 'count': len(players), 'shards': shards, 'format': 2},
          open(f'{OUT}/index.json', 'w'), separators=(',', ':'))
print(len(players), 'players', len(clubs), 'teams', shards)
