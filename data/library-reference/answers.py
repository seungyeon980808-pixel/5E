"""검증된 기출 수집 캐시의 정답표와 듣기 대본만 별도 자료로 묶는다."""
import json,sys,hashlib,unicodedata,gzip,re
import pymupdf
from pathlib import Path
e,t=map(Path,sys.argv[1:3])
qs={q.stem for q in (t/'site/kice').glob('*.pdf')}
files={}
for manifest in (e/'.source-cache').glob('20*/collected-manifest.json'):
 for r in json.load(manifest.open())['records']:
  for a in r['attachments']:
   for f in (a.get('zip_members') or [a]):
    path=e/f.get('local_path','')
    if path.suffix.lower()!='.pdf' or not path.is_file() or f['sha256'] in qs: continue
    if not path.resolve().is_relative_to((e/'.source-cache').resolve()): raise ValueError(path)
    sha=hashlib.sha256(path.read_bytes()).hexdigest()
    if sha!=f['sha256']: raise ValueError(path)
    n=unicodedata.normalize('NFC',str(path)+' '+a['filename']+' '+f.get('decoded_name',''))
    role='정답' if '정답' in n else '대본' if ('대본' in n or '스크립트' in n) else '미확인'
    files[sha]=dict(role=role,path=str(path),name=unicodedata.normalize('NFC',path.name),subject=r['subject'],year=r['academic_year'],month=r['month'])
root=t/'extra'/'answers'
root.mkdir(exist_ok=True,parents=True)
mapping={'국어':'kor','영어':'eng','수학':'math','사회탐구':'social','경제':'economics','정치와법':'politics_law','법과정치':'law_politics','동아시아사':'east_asia_history','세계사':'world_history','사회문화':'society_culture','윤리와사상':'ethics_thought','생활과윤리':'life_ethics','한국지리':'korea_geography','세계지리':'world_geography'}
docs=[]
for sha,f in files.items():
    origin=Path(f['path'])
    if f['role']=='미확인':
        if '답안지' not in f['name']: raise ValueError(origin)
        f['role']='정답'
    name=f['name']
    lab=f['subject']
    slim=re.sub(r'[^가-힣]','',name)
    if lab=='사회탐구':lab=next((k for k in list(mapping)[4:] if k in slim),lab)
    dest=root/(sha+'.pdf')
    if not dest.exists(): dest.symlink_to(origin)
    if hashlib.sha256(dest.read_bytes()).hexdigest()!=sha: raise ValueError(dest)
    with pymupdf.open(origin) as pdf:
        docs.append(dict(sha=sha,name=name,subject=mapping[lab],label=lab,year=f['year'],month=int(f['month']),
                      kind=f['role'],sizes=[[round(p.rect.width,3),round(p.rect.height,3)] for p in pdf],
                      rows=[],text=[p.get_text() for p in pdf]))
data=gzip.compress(json.dumps(docs,ensure_ascii=False,separators=(',',':')).encode(),mtime=0)
(root/'index.json.gz').write_bytes(data)
print(len(data),len(docs),hashlib.sha256(data).hexdigest())
