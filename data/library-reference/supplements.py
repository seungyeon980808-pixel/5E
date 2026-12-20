"""과학 통합 장부의 정답·해설 및 아직 색인되지 않은 시험지를 쪽 단위로 검색한다."""
import csv, concurrent.futures, json, gzip, hashlib, sys
from pathlib import Path
import pymupdf
root, output = map(Path,sys.argv[1:3])
output.mkdir(exist_ok=True,parents=True)
base = Path('assets/exampool/convert/data')
known = set(json.loads((base/'index.json').read_text())['files'])
sources = {}
for row in csv.DictReader((root/'01_통합자료목록.csv').open(encoding='utf-8-sig')):
    for key in ['문제 파일','해설 파일','정답 원본']:
        path = root/row[key]
        if path.parent.name not in ['문제','정답','해설']: continue
        if key == '문제 파일' and (row['시험종류']=='학력평가' or path.name in known): continue
        if not path.resolve().is_relative_to(root.resolve()): raise ValueError(path)
        sources[path] = row['과목']
def stage(path):
    data=path.read_bytes()
    if path.suffix not in ('.jpg','.png','.pdf','.hwp') or (path.suffix=='.pdf' and b'%PDF' not in data[:1024]): raise ValueError(path)
    sha=hashlib.sha256(data).hexdigest()
    dest=output/(sha+path.suffix)
    try: dest.symlink_to(path.absolute())
    except FileExistsError: pass
    return sha
with concurrent.futures.ThreadPoolExecutor(10) as pool:
    hashes=list(pool.map(stage,sources))
(output/'sources.json').write_text(json.dumps([dict(file=p.name,kind=p.parent.name,sha=h) for p,h in zip(sources,hashes)],ensure_ascii=False))
print('과학 자료',len(hashes),len(set(hashes)),flush=True)
docs=[]
for path,sha in zip(sources,hashes):
    if path.suffix!='.pdf': continue
    subject,year,month=path.stem.split('_')
    with pymupdf.open(path) as pdf:
        docs.append(dict(sha=sha,name=path.name,subject=subject,label=sources[path],year=int(year),month=int(month),
                         kind=path.parent.name,sizes=[[round(p.rect.width,3),round(p.rect.height,3)] for p in pdf],
                         rows=[],text=[p.get_text() for p in pdf]))
data=gzip.compress(json.dumps(docs,ensure_ascii=False,separators=(',',':')).encode(),mtime=0)
(output/'index.json.gz').write_bytes(data)
print(len(data),hashlib.sha256(data).hexdigest())
