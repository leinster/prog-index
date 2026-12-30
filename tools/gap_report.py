import sqlite3,sys,collections
c=sqlite3.connect(sys.argv[1])
print("SERIES");
for r in c.execute("""select s.grp,s.id,s.name,s.year_began,count(i.id),sum(i.variant_of_id is null),sum(i.is_indexed=0),min(i.key_date),max(i.key_date),
 sum(i.variant_of_id is null and not exists(select 1 from story t where t.issue_id=i.id and t.type='comic story')) from series s left join issue i on i.series_id=s.id group by s.id order by s.grp,8"""): print(r)
print("small:",[r for r in c.execute("select series_id,number,title,key_date,variant_name from issue where series_id in(39322,39323,39324) order by key_date")])
nums=collections.defaultdict(list)
for i,n,s in c.execute("select i.id,i.number,s.id from issue i join series s on s.id=i.series_id where s.grp='prog' and i.variant_of_id is null and s.id not in(39322,39323,39324)"): nums[n].append(i)
ns=sorted(int(n) for n in nums if n.isdigit()); print('odd numbers',[n for n in nums if not n.isdigit()]); print('range',ns[0],ns[-1],'missing',sorted(set(range(1,ns[-1]+1))-set(ns)),'dupes',[n for n in nums if len(nums[n])>1])
full=[];part=[];none=[]
for n in ns:
  i=nums[str(n)][0]
  st=c.execute("""select id,script,pencils,(select count(*) from credit where story_id=t.id and role in('script','script and pencils','script, pencils, inks')),(select count(*) from credit where story_id=t.id and role like '%pencils%') from story t where issue_id=? and type='comic story'""",(i,)).fetchall()
  if not st: none.append(n);continue
  ok=all((s[3] or (s[1] or '?').strip() not in('','?')) and (s[4] or (s[2] or '?').strip() not in('','?')) for s in st)
  (full if ok else part).append(n)
def rg(a):
  o=[];
  for x in a:
    if o and x==o[-1][1]+1:o[-1][1]=x
    else:o.append([x,x])
  return ', '.join(f'{p}-{q}' if p!=q else str(p) for p,q in o)
print('FULL',len(full),'PART',len(part),'NONE',len(none));print('part',rg(part));print('none',rg(none))
for d in range(0,2600,250): print(d+1,d+250,*[sum(d<x<=d+250 for x in l) for l in(full,part,none)])
print('roles',c.execute("select role,count(*) from credit group by 1").fetchall())
print('types',c.execute("select type,count(*) from story group by 1 order by 2 desc").fetchall())
print('few strips',[(n) for n in ns if 0<c.execute("select count(*) from story where issue_id=? and type='comic story'",(nums[str(n)][0],)).fetchone()[0]<3])
print('BRINK');
for r in c.execute("select i.number,i.key_date,t.type,t.title,t.feature,t.feature_text,t.page_count from story t join issue i on i.id=t.issue_id where (t.feature like '%Brink%' or t.feature_text like '%Brink%') and t.type='comic story' and i.variant_of_id is null order by i.key_date"): print(r)
print('FLINT',c.execute("select s.grp,role,count(*),count(distinct t.issue_id) from credit k join story t on t.id=k.story_id join issue i on i.id=t.issue_id join series s on s.id=i.series_id where creator like 'Henry Flint%' group by 1,2").fetchall())
print('flint text only',c.execute("select count(*) from story t where (pencils||inks||script) like '%Flint%' and not exists(select 1 from credit where story_id=t.id and creator like 'Henry Flint%')").fetchall())
