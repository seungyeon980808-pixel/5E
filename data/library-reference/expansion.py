"""검증한 시험 PDF와 [sha256,시험,연도,과목,원본URL] 장부를 입력받아 검색 자료를 만든다."""
import re,sys,json,hashlib,collections,shutil
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from expanded_regions import regions
from regions import fitz,word_rows,write_json,read_json
root=Path(sys.argv[1])
out=root/'public'
def family(label):
    if re.search('기상|일기분석|토질|지질|수문|측량|대기환경',label):return '지구과학'
    if re.search('수산물|나무의사|생물|수산|농업|재배|조림|임업|산림|생태|식용|미생물|토양',label):return '생명과학'
    if re.search('화학|화공|환경|전달현상|가스기사',label):return '화학'
    if re.search('물리|역학|전기|회로|기계|구조|건축|과정',label):return '물리'
    return '자연과학'

def parse(job):
    sha,exam,year,label,url=job
    cache=root/'parsed'/(sha+'.json.gz')
    scanned=(root/'scan'/(sha+'-0.png.json')).exists()
    if cache.exists() and not scanned:
        saved=read_json(cache)
        if len(saved['rows'])!=99:return saved
    filename=out/'expansion'/(sha+'.pdf')
    assert hashlib.sha256(filename.read_bytes()).hexdigest()==sha
    pdf=fitz.open(filename)
    rows=[];pages=[];sizes=[];text=[]
    tech=exam=='5급 기술고시'
    for page in pdf:
        w,h=page.rect.width,page.rect.height
        words=word_rows(page,page.get_text('words'))
        if scanned:
            boxes=json.loads((root/'scan'/f'{sha}-{page.number}.png.json').read_text())
            words=[[v,x,y,r-x,z-y] for x,y,r,z,v in boxes]
        pages.append(words);sizes.append([w,h])
        body=' '.join(v[0] for v in words)
        text.append(body)
        if exam=='소방간부후보생' and year==2025 and page.number<13:continue
        if exam=='수산물품질관리사' and year==2024 and page.number==0:continue
        if exam=='나무의사' and page.number<2:continue
        split=.478 if scanned and exam=='해양경찰' else .5
        for left,right in ([(0,1)] if tech or exam=='수산물품질관리사' else [(0,split),(split,1)]):
            col=[v for v in words if left<=(max(0,v[1]) if scanned and exam=="해양경찰" and (v[1]<.021 or .47<v[1]<.51) else v[1]+v[3]/2)<right]
            marks=[]
            for i,(word,x,y,dx,dy) in enumerate(col):
                if x>left+(.21 if tech else .13 if exam=='나무의사' else .104) or y<.025:continue
                match=re.match(r'제(\d+)문[.]',''.join(a[0] for a in col[i:i+5])) if tech else re.match(r'^(?:문)?(\d{1,3})[.．](?!\d)',word)
                if scanned and exam=='기상직 7급':match=re.match(r'^문\s*(\d+)[.．]',word)
                if not match and word.startswith('100.') and '기사' in exam:match=re.match(r'(100)',word)
                if scanned and exam=='해양경찰' and left==0 and .47<x<.478:continue
                if not match and scanned and exam=='해양경찰' and x-left<.021:match=re.match(r'(\d{1,2})[.]',word)
                if not match and scanned and exam=='기상직 7급':match=re.match(r'분 (25)[.]',word)
                if not match:continue
                n=int(match[1])
                if n>0 and n<=125:marks.append((max(0,y-.006),n))
            if scanned:
                # 스캔본의 빠진 문항 번호는 해당 원본 페이지에 한해 보정한다.
                overrides={
                    'da74ea':{(2,0):[(.528,5)],(8,.5):[(.081,18)]},
                    '500ff6':{(3,.478):[(.552,14)],(4,.478):[(.387,19),(.63,20)]},
                    'e0f882':{(3,.478):[(.552,14)],(4,.478):[(.387,19),(.63,20)]},
                    'eae032':{(2,.478):[(.332,17),(.435,18)]},
                    'bfb776':{(6,0):[(.14,1)]},
                    '6ac37b':{(2,.478):[(.244,14)],(3,.478):[(.05,20)]},
                    'db0c35':{(2,.478):[(.244,14)]},
                    'fcbf8b':{(2,.478):[(.755,20)]},
                    'f97311':{(1,.478):[(.27,8)]},
                    'e04ec8':{(1,.478):[(.407,8)],(2,.478):[(.404,15)]},
                    '8e95c7':{(2,.478):[(.509,17)]},
                    'af4215':{(9,0):[(.05,46)]},
                }
                for t,n in overrides.get(sha[:6],{}).get((page.number+1,left),[]):
                    if not any(m==n for _,m in marks):marks.append((t-.006,n))
            marks.sort()
            if scanned or exam in ('나무의사','수산물품질관리사'):
                filtered=[]
                for mark in marks:
                    if mark[1]==len(rows)+len(filtered)+1: filtered.append(mark)
                    elif exam=='기상직 7급' and year==2022 and page.number>=5 and mark[1]==(len(rows)+len(filtered))%25+1:
                        filtered.append((mark[0],len(rows)+len(filtered)+1))
                marks=filtered
            for j,(top,n) in enumerate(marks):
                bottom=marks[j+1][0] if j+1<len(marks) else 1
                if bottom-top<.035:continue
                msg=' '.join(q[0] for q in col if top<=q[2]+q[4]/2<bottom)
                rows.append(['ex-'+sha[:20]+'-'+str(n),n,page.number+1,[left,top,right,bottom],msg,None,None])
    ns=[r[1] for r in rows]
    # 섞인 시험지나 불완전한 번호를 문항으로 오인하지 않는다.
    if not ns or ns!=list(range(1,len(ns)+1)) or (not tech and len(ns)<10):rows=[]
    if scanned and exam=='기상직 7급' and len(rows)!=(75 if year==2022 else 25):rows=[]
    if exam=='수산물품질관리사' and len(rows)!=100:rows=[]
    if exam=='나무의사' and len(rows)!=125:rows=[]
    key='tech' if tech else 'ext_'+exam.replace(' ','')
    data=dict(exam=key,session=exam,label=label,year=year,sourceUrl=url,sha=sha,name=f'{year} {exam} {label}.pdf',
              sizes=sizes,text=text,rows=rows,subject=key if '기사' in exam else key+'_'+label,family=family(exam if '기사' in exam or exam in ('나무의사','수산물품질관리사') else label),month=0)
    data['regions'],data['extras']=regions(data,pdf)
    write_json(out/(sha+'.json.gz'),pages)
    for code,_,p,box,*rest in rows or [[sha,None,1,[0,0,1,1]]]:
        page=pdf[p-1]
        rect=fitz.Rect(*box)*fitz.Matrix(page.rect.width,page.rect.height)
        z=min(2,375/rect.width)
        page.get_pixmap(matrix=fitz.Matrix(z,z),clip=rect).save(out/'q'/(code+'.jpg'),jpg_quality=81)
    write_json(cache,data)
    return data

if __name__=='__main__':
    (root/'parsed').mkdir(exist_ok=True)
    (out/'q').mkdir(exist_ok=True)
    jobs={}
    for path in sorted((root/'meta').glob('*.json')):
        row=json.loads(path.read_text())
        jobs.setdefault(row[0],row)
    with ProcessPoolExecutor(3) as pool:files=list(pool.map(parse,jobs.values()))
    # 같은 과목을 두 계열에서 함께 출제한 경우 반복 등록 방지.
    seen=set()
    unique=[]
    for doc in files:
        body=tuple(re.sub(r'\s+','',r[4]) for r in doc['rows'])
        sig=(doc['session'],doc['year'],doc['label'],body)
        if body and sig in seen:continue
        seen.add(sig)
        unique.append(doc)
    files=unique
    counts=collections.Counter((f['session'],f['year'],f['label']) for f in files)
    order=collections.Counter()
    for doc in files:
        key=doc['session'],doc['year'],doc['label']
        if counts[key]>1:
            order[key]+=1
            doc['session']+=' · 자료 '+str(order[key])
        if '기사' in doc['session']:
            doc['subjectLabel']=doc['session']
        doc['name']=f"{doc['year']} {doc['session']} {doc['label']}.pdf"
    for e in sorted(set(f['session'] for f in files)):
        group=[f for f in files if f['session']==e]
        print(e,len(group),sum(not f['rows'] for f in group),sum(len(f['rows']) for f in group),sum(len(f['regions']) for f in group))
    write_json(out/'expansion/index.json.gz',files)
    print('sha256',hashlib.sha256((out/'expansion/index.json.gz').read_bytes()).hexdigest())
