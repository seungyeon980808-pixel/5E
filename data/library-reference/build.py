"""기출 탐색기 원본을 변경하지 않고 전 과목 참조 자료를 구성한다."""
import collections, concurrent.futures, gzip, hashlib, json, os, subprocess, sys, unicodedata
from pathlib import Path
import pymupdf

repo, cache, drive, output = map(Path, sys.argv[1:5])
ref = os.getenv('EXAM_REFERENCE_REV', '0dae963321f6df8e14a499849b4f3357e444da10')
def read(name):
    return json.loads(subprocess.check_output(['git','-C',repo,'show',ref+':data/'+name+'.json']))
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def normalized(name):
    return unicodedata.normalize('NFC', name)
def dump(data):
    return json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()

def build():
    groups = collections.defaultdict(list)
    files = {}
    for prefix in ('','imyong/'):
        for f in read(prefix+'files'):
            if not prefix and not f.get('sourceSha256'): continue
            name = normalized(f['pdfFile'])
            files[name] = (f,drive/f['publicPath'] if prefix else cache/name)
        for q in read(prefix+'questions')['items']:
            name = normalized(q['pdfFile'])
            if name in files: groups[name].append(q)
    def check(pair):
        f,path = pair
        if digest(path) != (f.get('sourceSha256') or f['sha256']):
            raise ValueError(path)
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        list(pool.map(check,files.values()))
    for kind in ('kice','imyong'):
        folder = output/kind
        folder.mkdir(parents=True,exist_ok=True)
        docs = []
        for name, (f,path) in files.items():
            if (kind=='imyong') != (f.get('source')=='imyong'): continue
            sha = digest(path)
            link = folder/(sha+'.pdf')
            if not link.exists(): link.symlink_to(path.absolute())
            if digest(link)!=sha: raise ValueError(link)
            with pymupdf.open(path) as pdf:
                sizes = [[round(p.rect.width,3),round(p.rect.height,3)] for p in pdf]
                if not sizes or not groups[name]: raise ValueError(name)
                rows = []
                pages = collections.defaultdict(list)
                for q in groups[name]:
                    p = q['page']
                    box = q.get('displayBox') or q['box']
                    w,h = sizes[p-1]
                    x,y,r,b = box
                    rect = [max(0,x/w),max(0,y/h),min(1,r/w),min(1,b/h)]
                    if rect[0]>=rect[2] or rect[1]>=rect[3]: raise ValueError(q['id'])
                    rows.append([q['id'],q['no'],p,rect,q.get('text') or '',q.get('track',''),q.get('variant','')])
                    for region in (q.get('regions') or q.get('sourceRegions') or []) + (q.get('passageRegions') or []):
                        if region['page']!=p: pages[region['page']].append(q['text'])
                # 원문 페이지도 별도 색인해 공통 지문과 여러 쪽에 걸친 자료를 찾는다.
                text = [p.get_text().strip() or ' '.join(pages[i+1]) for i,p in enumerate(pdf)]
            docs.append(dict(sha=sha,name=name,subject=f['subject'],label=f['subjectLabel'],year=f['year'],
                             month=f['month'],paper=f.get('paper',''),sizes=sizes,rows=rows,text=text))
        raw=gzip.compress(dump(docs),mtime=0)
        (folder/'index.json.gz').write_bytes(raw)
        print(kind,len(docs),sum(len(i['rows']) for i in docs),len(raw),hashlib.sha256(raw).hexdigest(),flush=True)
if __name__=='__main__': build()
