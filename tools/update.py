"""Fetch new and changed 2000 AD issues from the Grand Comics Database API.
Usage: GCD_USER=email GCD_PASSWORD=... python3 update.py EXTRACT.sqlite UPDATES.jsonl [--max 1000]

Asks first for issues that are new, then ones with no stories yet, then the latest, then whichever were checked
longest ago, so that over a few weeks every issue is looked at again and corrections come through.
The API allows 30 requests an hour without a login and 4,000 a day with one, so a login is needed in practice."""
import base64, datetime, json, os, re, sqlite3, sys, time, urllib.error, urllib.parse, urllib.request

src, out = sys.argv[1:3]
cap = int(sys.argv[sys.argv.index('--max') + 1]) if '--max' in sys.argv else 1000
API = os.environ.get('GCD_API', 'https://www.comics.org/api'); WAIT = float(os.environ.get('GCD_WAIT', '1.2'))
LIVE = [11293, 53713, 104494, 220483]      # series still running: weekly prog, Megazine, Sci-Fi Special, Annual
user, pw = os.environ.get('GCD_USER'), os.environ.get('GCD_PASSWORD')
if not (user and pw): cap = min(cap, 25); print('No GCD login set, so only a few issues will be checked.')
today = datetime.date.today().isoformat()

class Stop(Exception): pass
used = 0
def get(path):
    global used
    req = urllib.request.Request(f'{API}/{urllib.parse.quote(path)}/?format=json', headers={'User-Agent': 'prog-index weekly update', 'Accept': 'application/json'})
    if user and pw: req.add_header('Authorization', 'Basic ' + base64.b64encode(f'{user}:{pw}'.encode()).decode())
    for go in range(3):
        used += 1; time.sleep(WAIT)
        try:
            with urllib.request.urlopen(req, timeout=60) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            if e.code in (401, 403): raise SystemExit(f'The GCD refused the request ({e.code}). Check GCD_USER and GCD_PASSWORD.')
            if e.code == 429: raise Stop('reached the GCD request limit')
            err = e
        except (urllib.error.URLError, TimeoutError, ValueError) as e: err = e
        time.sleep(WAIT * 5 * (go + 1))
    raise Stop(f'the GCD is not answering ({err})')

have = {}
if os.path.exists(out):
    for l in open(out, encoding='utf-8'): u = json.loads(l); have[u['id']] = u
seenf = os.path.join(os.path.dirname(out), 'checked.json')
seen = {int(k): v for k, v in json.load(open(seenf)).items()} if os.path.exists(seenf) else {}
db = sqlite3.connect(src)
base = {i: (sid, n) for i, sid, n in db.execute('select id, series_id, number from issue')}
full = {i for i, in db.execute("select distinct issue_id from story where type='comic story'")}
full |= {i for i, u in have.items() if any(s['type'] == 'comic story' for s in u.get('stories', []))}
variant = {i for i, in db.execute('select id from issue where variant_of_id is not null')}
known = set(base) | set(have)
# specials and annuals often start as a new series, so look for ones we haven't seen
extraf = os.path.join(os.path.dirname(out), 'series.json')
extra = json.load(open(extraf, encoding='utf-8')) if os.path.exists(extraf) else []
def discover():
    ids = {i for i, in db.execute('select id from series')} | {s['id'] for s in extra}; y = datetime.date.today().year
    for name in ('2000 AD', '2000 A.D.', 'Judge Dredd'):
        for year in (y - 1, y, y + 1):
            for s in (get(f'series/name/{name}/year/{year}') or {}).get('results', []):
                i = int(re.findall(r'/(\d+)/', s['api_url'])[-1]); n = s['name']
                g = 'prog' if n == '2000 AD' else 'megazine' if n == 'Judge Dredd Megazine' else 'special' if re.search(r'\b(special|annual|yearbook|free comic book day)\b', n, re.I) else None
                if g and i not in ids and s.get('country') == 'gb':
                    ids.add(i); extra.append(dict(id=i, name=n, year=s['year_began'], grp=g)); print('New series:', n, s['year_began'])
KEEP = ('type', 'title', 'feature', 'page_count', 'script', 'pencils', 'inks', 'colors', 'letters')
changed = []; failed = False
def take(i):
    d = get(f'issue/{i}')
    if d is None: new = dict(id=i, deleted=True)
    else:
        ident = lambda u: int(re.findall(r'/(\d+)/', u)[-1]) if u else None
        new = dict(id=i, series=ident(d['series']), variant_of=ident(d.get('variant_of')), **{k: d.get(k) or '' for k in ('number', 'title', 'publication_date', 'key_date', 'on_sale_date', 'variant_name')},
                   stories=[{k: s.get(k) or '' for k in KEEP} for s in d.get('story_set', [])])
        if not new['stories'] and have.get(i, {}).get('stories'): new['stories'] = have[i]['stories']   # don't lose credits to an empty answer
    if have.get(i) != new: changed.append(i)
    have[i] = new; seen[i] = today
try:
    discover(); fresh = []
    for s in LIVE + [x['id'] for x in extra]:
        d = get(f'series/{s}')
        if d: fresh += [int(re.findall(r'/(\d+)/', u)[-1]) for u in d['active_issues'] if int(re.findall(r'/(\d+)/', u)[-1]) not in known]
    live = [i for i in base if base[i][0] in LIVE and i not in variant]
    empty = [i for i in sorted(known, reverse=True) if i not in full and i not in variant and not have.get(i, {}).get('deleted')]
    recent = sorted(live, reverse=True)[:40]
    old = sorted(known, key=lambda i: (seen.get(i, ''), -i))
    todo = list(dict.fromkeys(fresh + empty + recent + old))[:max(0, cap - used)]
    print(f'{len(fresh)} new, {len(empty)} with no stories yet; checking {len(todo)}')
    for i in todo: take(i)
except Stop as e: failed = True; print(f'Stopped early: {e}. What was fetched is kept.')
finally:
    with open(out + '.tmp', 'w', encoding='utf-8') as f:
        for i in sorted(have): f.write(json.dumps(have[i], ensure_ascii=False, separators=(',', ':')) + '\n')
    os.replace(out + '.tmp', out)
    with open(seenf, 'w') as f: f.write('{\n' + ',\n'.join(f'"{i}":"{seen[i]}"' for i in sorted(seen)) + '\n}\n')
    with open(extraf, 'w', encoding='utf-8') as f: json.dump(extra, f, ensure_ascii=False, indent=1)
print(f'{used} requests, {len(changed)} issues new or different')
if failed: sys.exit(1)      # so that GitHub reports it
