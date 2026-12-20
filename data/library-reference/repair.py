"""원본을 읽기만 하며 전체 색인을 검사하고 원문 확인된 수정만 별도 출력한다.

uv run --offline --no-project --with pymupdf python data/library-reference/repair.py ROOT
범용 누락 후보는 진단만 한다. 공통지문/다중 영역은 기존 본문을 보존한다.
OCR을 호출하지 않으며 수정은 검증 가능한 명시적 문항에 한정한다.
"""
import argparse
from collections import Counter
import gzip
import hashlib
import json
import math
from pathlib import Path
import re
import subprocess
import time
import unicodedata
import pymupdf as fitz

TARGET = '2024_06_politics_law_all_single_10'

def read(path):
    return json.loads(gzip.decompress(path.read_bytes()))

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def write(path, obj):
    path.write_bytes(gzip.compress(json.dumps(obj, ensure_ascii=False, allow_nan=False,
                                            separators=(',', ':')).encode(), mtime=0))

def norm(text):
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC', text))

def valid(box):
    return len(box) == 4 and all(math.isfinite(x) for x in box) and 0 <= box[0] < box[2] <= 1 and 0 <= box[1] < box[3] <= 1

def inside(w, box):
    return w[1] >= box[0] - .0001 and w[2] >= box[1] - .0001 and w[1]+w[3] <= box[2]+.0001 and w[2]+w[4] <= box[3]+.0001

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('--evidence', type=Path, default=Path('.omo/evidence/library-repair'))
    args = parser.parse_args()
    out = args.root/'repairs'
    out.mkdir(parents=True, exist_ok=True)
    args.evidence.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    tracked = {}
    def source(path):
        tracked[str(path)] = digest(path)
        return read(path)
    reading = source(args.root/'regions/reading.json.gz')
    counts = Counter()
    audit, patch, seen, errors = [], {}, set(), []
    target_evidence = None
    for kind in ('kice', 'imyong'):
        folder = args.root/'site'/kind
        for doc in source(folder/'index.json.gz'):
            pdf_path = folder/(doc['sha']+'.pdf')
            tracked[str(pdf_path)] = digest(pdf_path)
            if tracked[str(pdf_path)] != doc['sha']:
                raise ValueError(f'PDF SHA mismatch: {doc["sha"]}')
            cached = source(args.root/'regions'/(doc['sha']+'.json.gz'))
            with fitz.open(pdf_path) as pdf:
                assert len(pdf) == len(doc['sizes']) == len(cached)
                counts['pdfs'] += 1
                # 직접 PDF 텍스트층을 다시 읽어 기존 영역 캐시의 단어와 좌표를 검증한다.
                for i, page in enumerate(pdf):
                    words = page.get_text('words', sort=True)
                    actual = []
                    for w in words:
                        rect = fitz.Rect(w[:4])*page.rotation_matrix & page.rect
                        if rect.is_empty: continue
                        actual.append([w[4], rect.x0/page.rect.width, rect.y0/page.rect.height,
                                       rect.width/page.rect.width, rect.height/page.rect.height])
                    assert actual == cached[i], f'Region mismatch: {doc["sha"]}/{i+1}'
                    assert all(abs(a-b)<.02 for a,b in zip(doc['sizes'][i], [page.rect.width,page.rect.height]))
                    counts['pages_verified'] += 1
                for row in doc['rows']:
                    qid, no, p, box, body = row[:5]
                    if qid in seen: errors.append([qid, 'duplicate_qid'])
                    seen.add(qid)
                    counts[kind] += 1
                    issues = []
                    if not valid(box) or not 1 <= p <= len(pdf):
                        errors.append([qid, 'invalid_scope']); continue
                    meta = reading.get(qid, {})
                    scopes = [[p, box]]
                    for pp,x,y,w,h in meta.get('passage', [])+meta.get('parts', []):
                        if not 1 <= pp <= len(pdf) or not valid([x,y,x+w,y+h]):
                            errors.append([qid, 'invalid_shared_scope'])
                        else: scopes.append([pp,[x,y,x+w,y+h]])
                    local = [w for pp,b in scopes for w in cached[pp-1] if inside(w,b)]
                    body_norm = norm(body)
                    missing = sorted({w[0] for w in local if len(norm(w[0]))>=2 and norm(w[0]) not in body_norm})
                    if not body.strip(): issues.append('empty_text')
                    if not local: issues.append('no_text_layer_in_scope')
                    if missing: issues.append('scope_words_not_in_index')
                    if kind == 'kice' and '①' in body and '⑤' not in body:
                        issues.append('possible_truncated_choices')
                    if meta.get('passage'): counts['shared_passage_preserved'] += 1
                    for issue in issues: counts[issue] += 1
                    audit.append(dict(qid=qid, sha=doc['sha'], page=p, box=box,
                                      issues=issues, missing_words=missing,
                                      shared=bool(meta.get('passage')), parts=len(meta.get('parts',[]))))
                    if qid != TARGET: continue
                    assert not meta.get('passage') and not meta.get('parts')
                    assert doc['year'] == 2024 and int(doc['month']) == 6 and no == 10 and p == 2
                    page = pdf[p-1]
                    tail = [w for w in cached[p-1] if box[0] <= w[1] < box[2] and w[2] >= box[1] and w[0].startswith('⑤')]
                    assert len(tail) == 1
                    choice_y = tail[0][2]
                    line = [w for w in cached[p-1] if box[0] <= w[1] < box[2] and abs(w[2]-choice_y)<.002]
                    new_box = [box[0],box[1],box[2],max(w[2]+w[4] for w in line)+.003]
                    assert valid(new_box) and new_box[3]>box[3]
                    rect = fitz.Rect(new_box[0]*page.rect.width,new_box[1]*page.rect.height,
                                     new_box[2]*page.rect.width,new_box[3]*page.rect.height)
                    text = page.get_text(clip=rect, sort=True).strip()
                    assert norm(body) in norm(text), 'Existing text must be retained in full'
                    assert 'ㄱ. 이 법은 성문 법률주의에 반합니다.' in re.sub(r'\s+', ' ',text)
                    assert all(c in text for c in '①②③④⑤')
                    anchors = [w[0] for w in cached[p-1] if inside(w,new_box) and w[1] < box[0]+.035 and re.fullmatch(r'\d+\.',w[0])]
                    assert anchors == ['10.'], 'Adjacent question included'
                    assert '저작권' not in text
                    patch[qid] = dict(text=text, box=new_box)
                    page.get_pixmap(matrix=fitz.Matrix(1,1),clip=rect).save(str(out/'target-restored.png'))
                    target_evidence = dict(qid=qid, pdf_sha=doc['sha'], page=p,
                                           before=dict(text=body,box=box),after=patch[qid])
    assert counts['kice']+counts['imyong'] == 13928
    assert len(seen) == 13928 and not errors, errors
    assert TARGET in patch
    assert all(digest(Path(p)) == h for p,h in tracked.items()), 'Source changed during run'
    write(out/'patch.json.gz', patch)
    write(out/'audit.json.gz', audit)
    (out/'target-before-after.json').write_text(json.dumps(target_evidence,ensure_ascii=False,indent=2))
    report = dict(counts=dict(counts), patched=len(patch), unresolved_candidates=sum(bool(x['issues']) for x in audit if x['qid'] not in patch),
                  source_files_unchanged=len(tracked), source_sha256=tracked, errors=errors, ocr=False,
                  policy='Only explicitly verified target repaired; audit candidates are not confirmed defects.',
                  branch=subprocess.check_output(['git','branch','--show-current'],text=True).strip(),
                  head=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),
                  state='미커밋 수정 포함', seconds=round(time.monotonic()-started,2))
    checks = {'13928_unique_questions':len(seen)==13928,'all_pdf_region_caches_verified':True,
              'source_hashes_unchanged':True,'target_full_text_and_choices_restored':True,
              'target_box_contains_choices':True,'shared_passages_unchanged':True,
              'patch_round_trip':read(out/'patch.json.gz')==patch}
    report['checks'] = checks
    report['invocation'] = 'uv run --offline --no-project --with pymupdf python data/library-reference/repair.py '+str(args.root)
    report['artifacts'] = {str(p):digest(p) for p in [out/'patch.json.gz',out/'audit.json.gz',out/'target-before-after.json',out/'target-restored.png']}
    (args.evidence/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
    print(json.dumps({k:v for k,v in report.items() if k not in ('source_sha256','artifacts')},ensure_ascii=False,indent=2))

if __name__ == '__main__':
    main()
