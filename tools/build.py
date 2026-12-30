"""Turn the GCD extract into the small JSON files the site loads.
Usage: python3 build.py EXTRACT.sqlite SITE_DIR [UPDATES.jsonl]
Data: Grand Comics Database(TM), https://www.comics.org/, CC BY-SA 4.0; run grouping is ours."""
import sqlite3, sys, os, re, json, html, unicodedata, collections

src, site = sys.argv[1:3]
upd = next((a for a in sys.argv[3:] if a.endswith('.jsonl')), None)
db = sqlite3.connect(':memory:'); disk = sqlite3.connect(src); disk.backup(db); disk.close(); db.row_factory = sqlite3.Row

# ---------- newer issues fetched by update.py replace the ones in the extract
def names(text):
    out = []
    for part in html.unescape(text or '').split(';'):
        n = re.split(r'\s+[(\[]', part.strip())[0].strip(); unsure = n.endswith('?'); n = n.rstrip('? ').strip()
        if n and n.lower() not in ('none', 'various', 'typeset', 'uncredited', 'unknown'): out.append((n, unsure))
    return out
asof = (re.search(r'\d{4}-\d\d-\d\d', os.path.basename(src)) or ['2026-12-29'])[0]
if upd and os.path.exists(upd):
    seen = os.path.join(os.path.dirname(upd), 'checked.json')
    if os.path.exists(seen): asof = max([asof, *json.load(open(seen)).values()])
    more = os.path.join(os.path.dirname(upd), 'series.json')
    for x in (json.load(open(more, encoding='utf-8')) if os.path.exists(more) else []):
        db.execute('insert or ignore into series(id,name,year_began,publisher,grp) values(?,?,?,?,?)', (x['id'], x['name'], x['year'], '', x['grp']))
    byname = {}
    for c, n in db.execute('select creator_id, creator from credit'): byname.setdefault(n, c)
    cid = sid = -1
    for l in open(upd, encoding='utf-8'):
        u = json.loads(l); i = u['id']
        old = db.execute('select count(*) from story where issue_id=?', (i,)).fetchone()[0]
        db.execute('delete from issue where id=?', (i,))
        if u.get('deleted'): db.execute('delete from story where issue_id=?', (i,)); continue
        db.execute('insert into issue(id,series_id,number,title,publication_date,key_date,on_sale_date,variant_of_id,variant_name) values(?,?,?,?,?,?,?,?,?)',
                   (i, u['series'], u['number'], u['title'], u['publication_date'], u['key_date'], u['on_sale_date'], u['variant_of'], u['variant_name']))
        if not u['stories'] and old: continue    # never let an empty answer wipe credits we have
        db.execute('delete from credit where story_id in (select id from story where issue_id=?)', (i,)); db.execute('delete from story where issue_id=?', (i,))
        for q, s in enumerate(u['stories']):
            db.execute('insert into story(id,issue_id,seq,type,title,feature,page_count,script,pencils,no_script,no_pencils) values(?,?,?,?,?,?,?,?,?,?,?)',
                       (sid, i, q, s['type'], html.unescape(s['title'] or ''), re.sub(r'\s*\[[^\]]*\]', '', html.unescape(s['feature'] or '')), s['page_count'] if re.match(r'[\d.]+$', str(s['page_count'])) else None, s['script'], s['pencils'], s['script'] == 'None', s['pencils'] == 'None'))
            for role in ('script', 'pencils', 'inks', 'colors', 'letters'):
                for n, unsure in names(s[role]):
                    if n not in byname: byname[n] = cid; cid -= 1
                    db.execute('insert into credit(story_id,role,creator_id,creator,credited_as,uncertain) values(?,?,?,?,?,?)', (sid, role, byname[n], n, '', unsure))
            sid -= 1
os.makedirs(f'{site}/data', exist_ok=True)

# Year-numbered Christmas progs, and the regular prog each one followed.
XMAS = {2000:1173,2001:1222,2002:1272,2003:1321,2004:1370,2005:1419,2006:1468,2007:1517,2008:1566,
        2009:1616,2010:1665,2011:1714,2012:1763,2013:1812,2014:1861,2015:1911}
XSER = {39322,39323,39324}
MEG = {60197:('m1','Vol. 1'),60198:('m2','Vol. 2'),49292:('m3','Vol. 3'),49291:('m3','Vol. 3'),109035:('m4','Vol. 4'),53713:('m5','')}
ALIAS = {'Future Shocks':"Tharg's Future-Shocks", 'Future-Shocks':"Tharg's Future-Shocks", 'Captain Klepp':'Captain Klep', 'Robo-Hunter':'Sam Slade Robo-Hunter'}
# Extra names people search by.
AKA = {'Nemesis':['Nemesis the Warlock'],'Anderson PSI Division':['Judge Anderson'],"Tharg's Future-Shocks":['Future Shocks'],'Bill Savage':['Savage'],'Tharg\'s 3rillers':['Thrillers']}

def fold(s):
    s = unicodedata.normalize('NFKD', s or ''); s = ''.join(c for c in s if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]+', ' ', s.lower().replace("'", '').replace('’','')).strip()
def slugger():
    seen = set()
    def f(s):
        b = fold(s).replace(' ', '-') or 'x'; t = b; n = 2
        while t in seen: t = f'{b}-{n}'; n += 1
        seen.add(t); return t
    return f

# ---------- issues
grp = {r['id']: r for r in db.execute('select * from series')}
raw = db.execute('select * from issue').fetchall()
base = [r for r in raw if r['variant_of_id'] is None]
issues = []
for r in base:
    s = grp[r['series_id']]; num = r['number']; sid = s['id']
    m = re.match(r'\d+', num); n = int(m.group()) if m else 0
    if sid in XSER: seq, label, order = 'x', f'Prog {n} (Christmas {n-1})', XMAS[n] + .5
    elif s['grp'] == 'prog': seq, label, order = 'p', f'Prog {n}', n
    elif s['grp'] == 'megazine':
        seq, v = MEG.get(sid, ('m5', '')); label, order = f'Megazine {v+" " if v else ""}#{n}', n
    else:
        yr = (r['key_date'] or r['on_sale_date'] or str(s['year_began'] or ''))[:4]
        num2 = '' if num in ('[nn]', '') else num
        label = re.sub(r'\s*\[.*?\]', '', s['name'])
        label += f' {num2}' if num2 and num2 not in label else ''
        if yr and yr not in label: label += f' ({yr})'
        seq, order, n = 's', 0, r['id']
    d = r['key_date'] or r['on_sale_date'] or ''
    issues.append(dict(y0=int(s['year_began'] or 0), id=r['id'], seq=seq, n=n, label=label, order=order, date=d, pub=r['publication_date'] or ''))
SEQS = 'p x m1 m2 m3 m4 m5 s'.split()
line = lambda i: 'p' if i['seq'] in 'px' else 'm' if i['seq'][0] == 'm' else 's'
issues.sort(key=lambda i: ('pms'.index(line(i)), 0 if line(i) == 'p' else SEQS.index(i['seq']), i['order'], i['date'], i['label']))
# Estimate a year for issues with no recorded date, from neighbours in the same line.
for ln in 'pm':
    L = [i for i in issues if line(i) == ln]
    known = [(k, int(i['date'][:4]) + (int(i['date'][5:7] or 1) - 1) / 12 if i['date'][5:7] != '00' else int(i['date'][:4])) for k, i in enumerate(L) if i['date']]
    for k, i in enumerate(L):
        if i['date']: i['yr'] = int(i['date'][:4]); continue
        a = [x for x in known if x[0] < k][-1:]; b = [x for x in known if x[0] > k][:1]
        i['yr'] = int(a[0][1] + (b[0][1] - a[0][1]) * (k - a[0][0]) / (b[0][0] - a[0][0])) if a and b else int((a or b)[0][1])
for i in issues:
    i.setdefault('yr', int(i['date'][:4]) if i['date'] else i['y0'])
def tm(d):
    y, m, dd = int(d[:4]), int(d[5:7] or 0), int(d[8:10] or 0); return round(y + max(m-1, 0)/12 + max(dd-1, 0)/372, 3)
for ln in 'pms':   # a sortable time for every issue, dated or not
    last = 0
    for i in [i for i in issues if line(i) == ln]:
        i['tm'] = tm(i['date']) if i['date'] else max(i['yr'], round(last + .001, 3)) if ln != 's' else i['yr']; last = i['tm']
pos = {i['id']: k for k, i in enumerate(issues)}
for r in raw:
    if r['variant_of_id'] in pos: pos[r['id']] = pos[r['variant_of_id']]
variant = {r['id'] for r in raw if r['variant_of_id'] is not None}

# ---------- creators
cr = collections.defaultdict(lambda: collections.defaultdict(list)); cname = {}; calias = collections.defaultdict(set)
for r in db.execute('select * from credit order by id'):
    cname[r['creator_id']] = r['creator']
    if r['credited_as']: calias[r['creator_id']].add(r['credited_as'])
    k = 'w' if 'script' in r['role'] else 'a' if r['role'] in ('pencils','inks') else 'c' if r['role'] == 'colors' else 'l' if r['role'] == 'letters' else None
    if k and r['creator_id'] not in cr[r['story_id']][k]: cr[r['story_id']][k].append(r['creator_id'])

# ---------- part numbers
W = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
WORD = {w: k+1 for k, w in enumerate(W)}
for t, v in (('twenty',20),('thirty',30),('forty',40)):
    WORD[t] = v
    for k in range(9): WORD[f'{t}-{W[k]}'] = WORD[f'{t} {W[k]}'] = v+k+1
ALT = '|'.join(sorted(WORD, key=len, reverse=True))
def num(s):
    s = s.lower()
    if s.isdigit(): return int(s)
    if s in WORD: return WORD[s]
    v = {'i':1,'v':5,'x':10,'l':50}; t = 0
    for a, b in zip(s, s[1:]+' '): t += -v[a] if v.get(b,0) > v[a] else v[a]
    return t
PART = re.compile(rf'[\s,:;(\[/–-]*\b(?:part|pt\.?|episode|ep\.?|chapter)\s+(\d+|{ALT}|[ivxl]+)\b(?:\s+of\s+\w+)?[)\]]?', re.I)
def split(title):
    t = (title or '').strip()
    m = re.match(r'(.*V★\d+)\s*E★(\d+)', t)
    if m: return m.group(1), int(m.group(2)), ''
    m = re.match(r'(?:Zenith,?\s*)?(Phase [IV]+)\s*/\s*(\d+|Prologue|Interlude|Epilogue)\s*:?\s*(.*)', t)
    if m: return m.group(1), int(m.group(2)) if m.group(2).isdigit() else 0, m.group(3).strip('"')
    m = re.match(r'Zenith (\d+): (.*)', t)
    if m: return 'Phase I', int(m.group(1)), m.group(2)
    ms = list(PART.finditer(t))
    ms = [x for x in ms if not (x.group(0).strip(' ,:;([/–-').lower().startswith('chapter') and len(ms) > 1)] or ms
    if not ms:
        m = re.match(r'(.*?\S)\s*:\s*(\d{1,2})$', t)      # "Boom Town : 08"
        if m: return m.group(1), int(m.group(2)), ''
        m = re.match(r'(.+?)[\s:,(–-]+Prologue\)?$', t, re.I)
        return (m.group(1), 0, '') if m else (t, None, '')
    m = ms[-1]
    return t[:m.start()].strip(' ,:;-–('), num(m.group(1)), t[m.end():].strip(' ,:;-–"')

# ---------- stories
KEEP = {'comic story':'s','cover':'c','text story':'t','photo story':'s','cartoon':'s','illustration':'i','text article':'f'}
strips = {}; canon = {'abcwarriors': 'ABC Warriors'}; sal = collections.defaultdict(collections.Counter); stories = []
def strip(name):
    name = ALIAS.get(name, name); name = canon.setdefault(fold(name).replace(' ', ''), name)
    return strips.setdefault(name, len(strips))
for r in db.execute('select * from story order by issue_id, seq'):
    ty = KEEP.get(r['type'])
    if not ty or r['issue_id'] not in pos: continue
    if r['issue_id'] in variant and ty != 'c': continue
    names = [x.strip() for x in (r['feature'] or r['feature_text'] or '').split(';') if x.strip()]
    if ty == 's' and not names: names = ['One-off strips']
    if ty in 'st':
        ids = [strip(n) for n in names]
        if len(ids) == 1 and r['feature_text'] and ';' not in r['feature_text']: sal[ids[0]][r['feature_text']] += 1
    else: ids = names
    arc, part, sub = split(r['title']) if ty in 'st' else ((r['title'] or ''), None, '')
    c = cr.get(r['id'], {})
    unk = [k for k, f in (('w','script'),('a','pencils')) if not c.get(k) and ty == 's' and not (r['no_script'] if k == 'w' else r['no_pencils'])]
    pg = float(r['page_count'] or 0)
    stories.append(dict(i=pos[r['issue_id']], q=r['seq'], v=r['issue_id'] in variant, ty=ty, title=r['title'] or '', f=ids, arc=arc, part=part, pg=pg, c={k: c.get(k, []) for k in 'wacl'}, unk=unk))
stories.sort(key=lambda s: (s['i'], s['v'], s['q']))
sname = {v: k for k, v in strips.items()}
stories = [s for s in stories]
for s in stories:
    if s['ty'] not in 'st': s['f'] = [strips[c] for n in s['f'] if (c := canon.get(fold(ALIAS.get(n, n)).replace(' ', ''))) in strips]

# ---------- runs
has = {s['i'] for s in stories if s['ty'] == 's'}
empty = {k for k, i in enumerate(issues) if k not in has}
key = lambda a: re.sub(r'^(the|a) ', '', fold(a))
def between(a, b): return sum(1 for k in range(a+1, b) if k not in empty)   # indexed issues in between
runs = []; openr = collections.defaultdict(list)
for x, s in enumerate(stories):
    if s['ty'] not in 'st' or not s['f']: s['r'] = -1; continue
    f = s['f'][0]; ln = line(issues[s['i']]); k = key(s['arc']); hit = None
    if k == fold(sname[f]) and s['part'] is not None: pass
    for rid in reversed(openr[(f, ln, s['ty'])][-4:]):
        R = runs[rid]
        gap = between(R['last'], s['i']); prev = R['part']
        grows = s['part'] is not None and prev is not None and prev <= s['part'] <= prev + 1 + (s['i'] - R['last']) and (s['part'] > prev or s['i'] > R['last'])
        same = k == R['key'] or (k and R['key'] and len(min(k, R['key'], key=len)) > 5 and ((k+' ').startswith(R['key']+' ') or (R['key']+' ').startswith(k+' ')) and grows)
        blank = (not k or not R['key'])
        if sname[f] == 'One-off strips' and not k: break
        if same and k and (gap <= 3 or (grows and gap <= 60)): hit = rid; break
        if blank and s['part'] is not None and grows and gap <= 3: hit = rid; break
        if not k and not R['key'] and s['part'] is None and prev is None and gap <= 2: hit = rid; break
        # a one-letter slip in the title mid-run
        if k and R['key'] and grows and s['part'] == prev + 1 and gap <= 1 and sum(a != b for a, b in zip(k, R['key'])) + abs(len(k)-len(R['key'])) <= 2: hit = rid; break
    if hit is None:
        runs.append(dict(f=f, key=k, t=s['arc'], first=s['i'], last=s['i'], p0=s['part'], part=s['part'], n=0, st=[], line=ln, ty=s['ty'])); hit = len(runs)-1
        openr[(f, ln, s['ty'])].append(hit)
    R = runs[hit]; R['last'] = s['i']; R['n'] += 1; R['st'].append(x)
    if s['part'] is not None: R['part'] = s['part']
    if k and not R['key']: R['key'], R['t'] = k, s['arc']
    s['r'] = hit
for R in runs:
    ln = R['line']; a, b = R['first'], R['last']
    cut = 0
    if ln != 's':
        if (R['p0'] or 1) > 1 and a-1 in empty: cut |= 1
        if R['part'] and R['n'] > 0 and b+1 in empty and b+1 < len(issues) and line(issues[b+1]) == ln: cut |= 2
    R['cut'] = cut

# ---------- write
cs = slugger(); used = {c for s in stories for k in 'wacl' for c in s['c'][k]}
order = sorted(used, key=lambda c: cname[c]); cidx = {c: k for k, c in enumerate(order)}
fs = slugger()
def dump(name, rows):
    with open(f'{site}/data/{name}.json', 'w', encoding='utf-8') as f:
        f.write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]\n')
dump('issues', [[i['id'], i['seq'], i['n'], i['label'], i['pub'] or i['date'], i['yr'], 0 if k in empty else 1, 1 if i['date'] else 0, i['tm']] for k, i in enumerate(issues)])
dump('strips', [[fs(sname[k]), sname[k], AKA.get(sname[k], [])] for k in range(len(strips))])
dump('creators', [[cs(cname[c]), cname[c], [a for a in sorted(calias[c]) if fold(a) != fold(cname[c])][:8]] for c in order])
dump('runs', [[R['f'], R['t'], R['first'], R['last'], R['cut'], R['p0'] or 0] for R in runs])
dump('stories', [[s['i'], s['ty'], s['title'], s['r'], s['f'], round(s['pg'], 1) if s['pg'] % 1 else int(s['pg']), *[[cidx[c] for c in s['c'][k]] for k in 'wacl'], ''.join(s['unk'])] for s in stories])
dump('meta', [asof])
print('issues', len(issues), 'strips', len(strips), 'creators', len(order), 'runs', len(runs), 'stories', len(stories))

if '-v' in sys.argv:
    for nm in ['Brink','Zenith','Sláine','Nikolai Dante','ABC Warriors','Rogue Trooper','Strontium Dog','Kingdom','Shakara','Judge Dredd']:
        print('==', nm)
        L = [R for R in runs if sname[R['f']] == nm]
        for R in (L if nm != 'Judge Dredd' else [R for R in L if R['n'] > 7]): print('  ', issues[R['first']]['label'], '-', issues[R['last']]['label'], '|', R['t'], '| eps', R['n'], 'parts', R['p0'], R['part'], 'cut', R['cut'])
    print('aliases', {sname[k]: dict(v) for k, v in list(sal.items())[:40] if len(v) > 1})
