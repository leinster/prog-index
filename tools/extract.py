"""Extract the 2000 AD family from a Grand Comics Database SQLite dump.
Usage: python3 extract.py GCD.db OUT.sqlite
Data: Grand Comics Database(TM), https://www.comics.org/, CC BY-SA 4.0. GCD ids are kept."""
import sqlite3, sys, os
GROUPS = {
 'prog': [11289,11290,11291,11295,11294,11292,11293,39322,39323,39324],
 'megazine': [60197,60198,49292,49291,109035,53713],
 'special': [39325,35335,39173,39174,39178,39175,39321,39326,104494,145936,197447,201269,
             220483,39176,39177,60199,51330,65446,111968,239824,200275],
 'sister': [37848,37849,37850,34801,39179],
}
src, out = sys.argv[1:3]
if os.path.exists(out): open(out,'wb').close()
o = sqlite3.connect(out)
o.execute("attach database ? as g", (src,))
o.executescript("""
create table series(id integer primary key,name,year_began,year_ended,publisher,grp);
create table issue(id integer primary key,series_id,number,title,publication_date,key_date,on_sale_date,sort_code,is_indexed,page_count,variant_of_id,variant_name,notes);
create table story(id integer primary key,issue_id,seq,type,title,title_inferred,feature,feature_text,page_count,script,pencils,inks,colors,letters,genre,characters,synopsis,reprint_notes,notes,no_script,no_pencils);
create table credit(id integer primary key,story_id,role,creator_id,creator,credited_as,uncertain);
""")
for grp, ids in GROUPS.items():
    for i in ids:
        o.execute("""insert into series select s.id,s.name,s.year_began,s.year_ended,p.name,? from g.gcd_series s
          join g.gcd_publisher p on p.id=s.publisher_id where s.id=?""", (grp,i))
o.execute("""insert into issue select id,series_id,number,title,publication_date,key_date,on_sale_date,sort_code,is_indexed,page_count,variant_of_id,variant_name,notes
  from g.gcd_issue where deleted=0 and series_id in (select id from series)""")
o.execute("""insert into story select s.id,s.issue_id,s.sequence_number,t.name,s.title,s.title_inferred,
  (select group_concat(f.name,'; ') from g.gcd_story_feature_name x join g.gcd_feature_detail_name f on f.id=x.featurenamedetail_id where x.story_id=s.id),
  s.feature,s.page_count,s.script,s.pencils,s.inks,s.colors,s.letters,s.genre,s.characters,s.synopsis,s.reprint_notes,s.notes,s.no_script,s.no_pencils
  from g.gcd_story s join g.gcd_story_type t on t.id=s.type_id where s.deleted=0 and s.issue_id in (select id from issue)""")
o.execute("""insert into credit select c.id,c.story_id,t.name,n.creator_id,k.gcd_official_name,c.credited_as,c.uncertain
  from g.gcd_story_credit c join g.gcd_credit_type t on t.id=c.credit_type_id
  join g.gcd_creator_name_detail n on n.id=c.creator_id join g.gcd_creator k on k.id=n.creator_id
  where c.deleted=0 and c.story_id in (select id from story)""")
o.executescript("create index i1 on story(issue_id);create index i2 on credit(story_id);create index i3 on issue(series_id);")
o.commit()
for t in 'series issue story credit'.split(): print(t, o.execute(f'select count(*) from {t}').fetchone()[0])
