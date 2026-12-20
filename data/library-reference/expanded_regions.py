"""추가 시험 원본과 문항 좌표로부터 기본·이어지는 페이지의 도판을 분리한다."""
from regions import fitz, candidate_regions, question_candidates, word_rows, read_json, defaultdict
from pathlib import Path
import sys,json,hashlib

def regions(doc, pdf):
    pages=defaultdict(list)
    primary,extra={},{}
    for row in doc['rows']:
        key=row[0]
        pages[row[2]].append((row,primary))
        for p,x,y,w,h in doc.get('parts',{}).get(key,[])[1:]:
            pages[p].append(([key,None,p,[x,y,min(x+w,1),min(y+h,1)]],extra))
    for n,rows in pages.items():
        page=pdf[n-1]
        words=page.get_text('words',sort=True)
        candidates=candidate_regions(page,words)
        # 한글 PDF 출력기가 한 그림을 같은 폭의 연속 띠로 나누는 경우
        strips=sorted((fitz.Rect(i['bbox']) for i in page.get_image_info()),key=lambda r:(round(r.x0),r.y0))
        merged=[]
        for s in strips:
            if merged and abs(s.x0-merged[-1].x0)<1 and abs(s.x1-merged[-1].x1)<1 and abs(s.y0-merged[-1].y1)<1:
                merged[-1] |= s
            else:
                merged.append(s)
        candidates.extend((s,'figure') for s in merged if s.width>=18 and s.height>=24 and s.get_area()<page.cropbox.get_area()*.65)
        local=word_rows(page,words)
        for row,dest in rows:
            found=question_candidates(page,row,local,candidates)
            if found:dest.setdefault(row[0],[]).extend(found)
    return primary,extra

if __name__=='__main__':
    root=Path(sys.argv[1])
    output={}
    for name,folder in [('advanced',root/'advanced'),('academic',root/'release10/academic')]:
        maps=[{},{}]
        seen=set()
        for doc in read_json(folder/'index.json.gz'):
            file=folder/(doc['sha']+'.pdf')
            assert hashlib.sha256(file.read_bytes()).hexdigest()==doc['sha']
            with fitz.open(file) as pdf:
                pair=regions(doc,pdf)
                for d,m in zip(maps,pair): d.update(m)
            seen.update(r[0] for r in doc['rows'])
            if doc['exam']=='tech': print(doc['label'],[len(x) for x in pair])
        print(name,len(seen),len(set(maps[0])|set(maps[1])),sum(len(v) for d in maps for v in d.values()))
        output[name]=[{},*maps]
    Path(sys.argv[2]).write_text('export default '+json.dumps(output,separators=(',',':'))+';\n')
