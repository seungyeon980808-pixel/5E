"""기존 문항 색인에서 원문 순서와 공통 지문을 복구한다. build.py와 같은 리비전 사용."""
import gzip, hashlib, json, os, re, subprocess, sys, unicodedata
from pathlib import Path

repo, site, dest = map(Path,sys.argv[1:])
dest.mkdir(parents=True,exist_ok=True)
ref = os.getenv('EXAM_REFERENCE_REV','0dae963321f6df8e14a499849b4f3357e444da10')
def norm(s):
    return re.sub(r'\s+', '',unicodedata.normalize('NFKC',s)).lower()
def key(s):
    return hashlib.sha256(s.encode()).hexdigest()[:24]
def region(r):
    p = r['page']
    w,h = doc['sizes'][p-1]
    x,y,b,c = r.get('displayBox') or r['box']
    x,y = max(0,x/w), max(0,y/h)
    b,c = min(1,b/w), min(1,c/h)
    assert b>x and c>y
    return [p,x,y,b-x,c-y]

out = {}
for exam,prefix in [('kice',''),('imyong','imyong/')]:
    items = json.loads(subprocess.check_output(['git','-C',repo,'show',ref+':data/'+prefix+'questions.json']))['items']
    by_id = {q['id']:q for q in items}
    for doc in json.loads(gzip.decompress((site/exam/'index.json.gz').read_bytes())):
        for qid,no,page,box,body,track,variant in doc['rows']:
            q = by_id[qid]
            assert q['text']==body and q['page']==page
            passage = list(map(region,q.get('passageRegions') or []))
            parts = list(map(region,q.get('regions') or q.get('sourceRegions') or []))
            row = {}
            scope = str([doc['year'],doc['month'],doc['subject'],track])
            if passage:
                own = q['questionText']
                shared = body[:body.rfind(own)] if own and own in body else ''
                row.update(passage=passage,own=own,group=key(scope+(norm(shared) if shared else str([doc['sha'],passage]))))
            if len(parts)>1: row['parts']=parts
            if variant in ('odd','even') and body.strip():
                choices = re.split('[①②③④⑤]',body)
                content = [norm(choices[0]),*sorted(map(norm,choices[1:]))]
                row.update(form=variant,pair=key(scope+str([no,content])))
            if row: out[qid]=row
raw=gzip.compress(json.dumps(out,ensure_ascii=False,separators=(',',':')).encode(),mtime=0)
(dest/'reading.json.gz').write_bytes(raw)
print(len(raw),hashlib.sha256(raw).hexdigest(),sum('group' in r for r in out.values()),sum('parts' in r for r in out.values()))
for k,v in out.items():
    if '2026_11_kor_common_' in k and k.endswith('05'):print(k,v.get('group'),v.get('pair'))
