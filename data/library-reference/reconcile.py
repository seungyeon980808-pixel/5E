"""기존 공유 PDF 색인과 과학 문항 색인의 차이만 목록화한다."""
import json, hashlib, sys
from pathlib import Path
import pymupdf

drive, output = map(Path,sys.argv[1:3])
data = Path("assets/exampool/convert/data")
files = json.loads((data/"index.json").read_text())["files"]
snapshot = json.loads((drive/"checksums.json").read_text())["files"]
positions = {}
for part in ["search-index.json", "search-index-2.json"]:
    for row in json.loads((drive/part).read_text())["entries"]:
        if row.get("itemNumber") and row["documentTitle"] in files:
            positions.setdefault((row["documentTitle"],row["itemNumber"]),[]).append(row["pageNumber"])
out = {}
for code in sorted({name[:2] for name in files}):
    for row in json.loads((data/(code+".json")).read_text()):
        _,_,_,number,page,box,name = row[:7]
        seen = positions.get((name,number),[])
        if seen == [page] or len(seen)==1: continue
        if name not in out:
            path = drive/files[name]
            sha=hashlib.sha256(path.read_bytes()).hexdigest()
            if snapshot[files[name]]!=sha: raise ValueError(path)
            out[name]={"sha":sha,"items":[]}
        with pymupdf.open(drive/files[name]) as pdf:
            bounds=pdf[page-1].rect
            x,y,r,b=box
            rect=[x/bounds.width,y/bounds.height,(r-x)/bounds.width,(b-y)/bounds.height]
        out[name]["items"].append([number,page,rect,row[11]])
raw=json.dumps(out,ensure_ascii=False,separators=(',',':')).encode()
print(len(out),sum(len(v["items"]) for v in out.values()),hashlib.sha256(raw).hexdigest())
(output/"corrections.json").write_bytes(raw)
