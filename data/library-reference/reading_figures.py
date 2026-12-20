"""공통 지문과 두 번째 이후 단에서도 동일한 방식으로 그림·표를 찾는다."""
import sys
from pathlib import Path
from collections import defaultdict
import pymupdf as fitz
from regions import read_json, write_json, candidate_regions, question_candidates, word_rows

root = Path(sys.argv[1])
readings = read_json(root/'regions/reading.json.gz')
extra = defaultdict(list)
for kind in ('kice','imyong'):
    folder = root/'site'/kind
    for doc in read_json(folder/'index.json.gz'):
        areas = defaultdict(list)
        for qid,*_ in doc['rows']:
            item = readings.get(qid,{})
            for p,x,y,w,h in item.get('passage',[]) + item.get('parts',[])[1:]:
                areas[p].append([qid,None,p,[x,y,x+w,y+h]])
        if not areas: continue
        with fitz.open(folder/(doc['sha']+'.pdf')) as pdf:
            for p, rows in areas.items():
                page = pdf[p-1]
                words = page.get_text('words',sort=True)
                candidates = candidate_regions(page,words)
                local = word_rows(page,words)
                for row in rows:
                    found = question_candidates(page,row,local,candidates)
                    if found: extra[row[0]].extend(found)
write_json(root/'regions/continuation.json.gz', dict(sorted(extra.items())))
print(len(extra),sum(map(len,extra.values())))
