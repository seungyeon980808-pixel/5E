"""PDF 텍스트층과 문항 내부 그림·표 후보를 추출한다. OCR은 사용하지 않는다.

실행: uv run --offline --no-project --with pymupdf python \
    data/library-reference/regions.py ROOT [--workers 4]
ROOT/site/{kice,imyong}, ROOT/extra/{science,answers}를 읽는다.
모든 출력 상자는 회전이 반영된 페이지 기준 0~1 [x,y,w,h] 좌표다.
"""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor, as_completed
import gzip
import hashlib
import json
import math
import os
from pathlib import Path
import re
import time

import pymupdf as fitz


def read_json(path):
    with gzip.open(path, 'rt', encoding='utf-8') as stream:
        return json.load(stream)


def write_json(path, value):
    # 완성된 gzip만 공개한다. 동일 작업의 중간 파일도 출력 폴더 안에 둔다.
    temporary = path.with_name(path.name + f'.{os.getpid()}.tmp')
    temporary.write_bytes(gzip.compress(json.dumps(
        value, ensure_ascii=False, separators=(',', ':'), allow_nan=False
    ).encode(), mtime=0))
    temporary.replace(path)


def normalized(rect, page):
    rect = fitz.Rect(rect) * page.rotation_matrix
    rect &= page.rect
    if rect.is_empty or not all(math.isfinite(v) for v in rect):
        return None
    return [rect.x0 / page.rect.width, rect.y0 / page.rect.height,
            rect.width / page.rect.width, rect.height / page.rect.height]


def word_rows(page, words):
    result = []
    for word in words:
        box = normalized(word[:4], page)
        if box is not None:
            result.append([word[4], *box])
    return result


def segments(path):
    result = []
    for item in path['items']:
        if item[0] == 'l':
            a, b = fitz.Point(item[1]), fitz.Point(item[2])
            result.append((a.x, a.y, b.x, b.y))
        elif item[0] == 're':
            r = fitz.Rect(item[1])
            result.extend([(r.x0, r.y0, r.x1, r.y0), (r.x1, r.y0, r.x1, r.y1),
                           (r.x1, r.y1, r.x0, r.y1), (r.x0, r.y1, r.x0, r.y0)])
        elif item[0] == 'qu':
            q = fitz.Quad(item[1])
            for a, b in ((q.ul, q.ur), (q.ur, q.lr), (q.lr, q.ll), (q.ll, q.ul)):
                result.append((a.x, a.y, b.x, b.y))
    return result


def frame(path):
    r = path['rect']
    if r.width < 35 or r.height < 25 or not path['items']:
        return False
    lines = segments(path)
    if not lines or any(i[0] not in ('l', 're', 'qu') for i in path['items']):
        return False
    # 글상자 외곽만 있는 경로를 제거하되 내부 격자가 있는 표는 보존한다.
    return all((abs(y1-y2) < 1 and min(abs(y1-r.y0), abs(y1-r.y1)) < 1) or
               (abs(x1-x2) < 1 and min(abs(x1-r.x0), abs(x1-r.x1)) < 1)
               for x1, y1, x2, y2 in lines)


def clusters(paths, gap=3):
    """공간 격자로 접촉하는 벡터 경로를 합친다. 가는 선도 보존한다."""
    parents = list(range(len(paths)))
    cells = defaultdict(list)
    def root(i):
        while parents[i] != i:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i
    for i, path in enumerate(paths):
        r = path['rect']
        expanded = fitz.Rect(r.x0-gap, r.y0-gap, r.x1+gap, r.y1+gap)
        keys = [(x, y) for x in range(math.floor(expanded.x0/32), math.floor(expanded.x1/32)+1)
                for y in range(math.floor(expanded.y0/32), math.floor(expanded.y1/32)+1)]
        near = set(j for key in keys for j in cells[key])
        for j in near:
            s = paths[j]['rect']
            if expanded.x0 <= s.x1 and expanded.x1 >= s.x0 and expanded.y0 <= s.y1 and expanded.y1 >= s.y0:
                parents[root(i)] = root(j)
        for key in keys:
            cells[key].append(i)
    groups = defaultdict(list)
    for i, path in enumerate(paths):
        groups[root(i)].append(path)
    return list(groups.values())


def bounds(paths):
    return fitz.Rect(min(p['rect'].x0 for p in paths), min(p['rect'].y0 for p in paths),
                     max(p['rect'].x1 for p in paths), max(p['rect'].y1 for p in paths))


def table_grid(paths):
    horizontal, vertical = [], []
    for path in paths:
        for x1, y1, x2, y2 in segments(path):
            if abs(y1-y2) <= 1 and abs(x1-x2) >= 12:
                horizontal.append((min(x1,x2), max(x1,x2), (y1+y2)/2))
            if abs(x1-x2) <= 1 and abs(y1-y2) >= 12:
                vertical.append((min(y1,y2), max(y1,y2), (x1+x2)/2))
    # 서로 실제로 교차하는 선만 셈: 그래프 눈금/평행선은 표로 보지 않는다.
    hs, vs = set(), set()
    crossings = 0
    for x0, x1, y in horizontal:
        for y0, y1, x in vertical:
            if x0-2 <= x <= x1+2 and y0-2 <= y <= y1+2:
                hs.add(round(y/2)); vs.add(round(x/2)); crossings += 1
    return len(hs) >= 2 and len(vs) >= 2 and max(len(hs), len(vs)) >= 3 and crossings >= 6


def micro_regions(paths):
    """스캔을 미세 벡터로 저장한 PDF: 문자 인식 없이 점유 셀만 연결한다."""
    cells = set()
    step = 2
    for path in paths:
        r = path['rect']
        for x in range(math.floor(r.x0/step), math.floor(r.x1/step)+1):
            for y in range(math.floor(r.y0/step), math.floor(r.y1/step)+1):
                cells.add((x,y))
    found = []
    while cells:
        seed = cells.pop()
        pending, group = [seed], [seed]
        while pending:
            x,y = pending.pop()
            for dx,dy in ((-1,-1),(-1,0),(-1,1),(0,-1),(0,1),(1,-1),(1,0),(1,1)):
                near = (x+dx,y+dy)
                if near in cells:
                    cells.remove(near); pending.append(near); group.append(near)
        x0=min(x for x,y in group); x1=max(x for x,y in group)
        y0=min(y for x,y in group); y1=max(y for x,y in group)
        if (x1-x0+1)*step < 18 or (y1-y0+1)*step < 28:
            continue
        if all(min(x-x0,x1-x,y-y0,y1-y) <= 1 for x,y in group):
            continue
        found.append((fitz.Rect(x0*step,y0*step,(x1+1)*step,(y1+1)*step),'figure'))
    return found


def candidate_regions(page, words):
    # 제목 뒤의 흰색 가림 사각형은 프레임과 교차해 가짜 격자를 만든다.
    def visible(path):
        return any(path.get(opacity, 1) != 0 and path.get(color) is not None and
                   any(v < .98 for v in path[color])
                   for color, opacity in (('color', 'stroke_opacity'), ('fill', 'fill_opacity')))
    drawings = [p for p in page.get_cdrawings() if visible(p)]
    for path in drawings:
        path['rect'] = fitz.Rect(path['rect'])
    micro = []
    if len(drawings) > 5000:
        micro = [p for p in drawings if p['rect'].height < 1 and p['rect'].width < 35]
        drawings = [p for p in drawings if not (p['rect'].height < 1 and p['rect'].width < 35)]
    # 표의 개별 셀도 외곽 사각형이므로 프레임 제거 전에 선분 교차로 검출한다.
    # 경로의 전체 bbox 대신 선분별 bbox를 써서 지문 프레임 안의 표가
    # 프레임 전체와 합쳐지는 것을 막는다.
    grid_paths = []
    for path in drawings:
        for x1, y1, x2, y2 in segments(path):
            if ((abs(y1-y2) <= 1 and abs(x1-x2) >= 12) or
                    (abs(x1-x2) <= 1 and abs(y1-y2) >= 12)):
                r = fitz.Rect(min(x1,x2), min(y1,y2), max(x1,x2), max(y1,y2))
                if r.width < page.cropbox.width*.95 and r.height < page.cropbox.height*.95:
                    grid_paths.append({'rect': r, 'items': [('l', fitz.Point(x1,y1), fitz.Point(x2,y2))]})
    tables = [(bounds(group), 'table') for group in clusters(grid_paths, gap=2)
              if table_grid(group)]
    paths = [p for p in drawings if not frame(p) and
             all(math.isfinite(v) for v in p['rect']) and
             p['rect'].width < page.cropbox.width * .95 and
             p['rect'].height < page.cropbox.height * .95]
    found = list(tables) + micro_regions(micro)
    for group in clusters(paths):
        r = bounds(group)
        if r.width < 18 or r.height < 18:
            continue
        combined = {'rect': r, 'items': [i for p in group for i in p['items']]}
        if frame(combined):
            continue
        kind = 'table' if table_grid(group) else 'figure'
        # 본문에 포함된 수식·밑줄은 작은 글자 높이의 그림으로 추출하지 않는다.
        if kind == 'figure' and r.height < 28:
            continue
        found.append((r, kind))
    for img in page.get_image_info():
        r = fitz.Rect(img['bbox'])
        # 스캔 페이지 전체를 그림 후보로 오인하지 않는다.
        if r.width >= 18 and r.height >= 18 and r.get_area() < page.cropbox.get_area() * .65:
            found.append((r, 'figure'))
    return found


def inside(rect, outer, tolerance=0.001):
    return (rect[0] >= outer[0]-tolerance and rect[1] >= outer[1]-tolerance and
            rect[0]+rect[2] <= outer[2]+tolerance and rect[1]+rect[3] <= outer[3]+tolerance)


def question_candidates(page, row, words, candidates):
    box = row[3]
    if len(box) != 4 or not (0 <= box[0] < box[2] <= 1 and 0 <= box[1] < box[3] <= 1):
        raise ValueError(f'Invalid normalized row: {row[0]}')
    local = [w for w in words if inside(w[1:], box)]
    marks = [w for w in local if re.match(r'^[①②③④⑤]', w[0])]
    choices = {w[0][0] for w in marks}
    cutoff = box[3]
    if '①' in choices and '②' in choices and len(choices) >= 3:
        starts = [w[2] for w in marks if w[0].startswith('①') and
                  w[1] <= box[0] + (box[2]-box[0])*.25]
        if starts:
            cutoff = min(starts)
    results = []
    for rect, kind in candidates:
        n = normalized(rect, page)
        if n is None or not inside(n, box) or n[1]+n[3] > cutoff:
            continue
        # 문항 전체 프레임이나 장문 지문을 둘러싼 장식은 제외한다.
        if n[2] > (box[2]-box[0])*.95 and n[3] > (box[3]-box[1])*.85:
            continue
        results.append([row[2], *n, kind])
    # 이미지·벡터 중복 영역은 큰 후보 하나만 남기고 표 분류를 보존한다.
    kept = []
    for item in sorted(results, key=lambda r: r[3]*r[4], reverse=True):
        a = fitz.Rect(item[1], item[2], item[1]+item[3], item[2]+item[4])
        duplicate = False
        for prev in kept:
            b = fitz.Rect(prev[1], prev[2], prev[1]+prev[3], prev[2]+prev[4])
            if (a & b).get_area() >= a.get_area()*.9:
                if item[5] == 'table' and a.get_area() >= b.get_area()*.8:
                    prev[5] = 'table'
                duplicate = True
                break
        if not duplicate:
            kept.append(item)
    return sorted(kept, key=lambda r: (r[0], r[2], r[1]))


def process_file(job):
    sha, source, rows, sizes, output = job
    pages, figures = [], {}
    by_page = defaultdict(list)
    for row in rows:
        by_page[row[2]].append(row)
    with fitz.open(source) as pdf:
        if len(pdf) != len(sizes):
            raise ValueError(f'Page count mismatch: {sha}')
        if any(p < 1 or p > len(pdf) for p in by_page):
            raise ValueError(f'Invalid page number: {sha}')
        for i, page in enumerate(pdf):
            if any(abs(a-b) > .02 for a,b in zip((page.rect.width,page.rect.height), sizes[i])):
                raise ValueError(f'Page size mismatch: {sha}/{i+1}')
            words = page.get_text('words', sort=True)
            normalized_words = word_rows(page, words)
            pages.append(normalized_words)
            if by_page[i+1]:
                candidates = candidate_regions(page, words)
                for row in by_page[i+1]:
                    figures.setdefault(row[0], []).extend(question_candidates(page, row, normalized_words, candidates))
    target = Path(output) / (sha + '.json.gz')
    write_json(target, pages)
    return dict(sha=sha, pages=len(pages), words=sum(map(len,pages)),
                empty_pages=sum(not p for p in pages), bytes=target.stat().st_size, figures=figures)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('--workers', type=int, default=4)
    args = parser.parse_args()
    output = args.root / 'regions'
    output.mkdir(parents=True, exist_ok=True)
    jobs, counts, input_hashes = {}, {}, {}
    for folder in ('site/kice', 'site/imyong', 'extra/science', 'extra/answers'):
        index = args.root / folder / 'index.json.gz'
        entries = read_json(index)
        input_hashes[folder] = hashlib.sha256(index.read_bytes()).hexdigest()
        counts[folder] = dict(entries=len(entries), unique_pdfs=len({f['sha'] for f in entries}))
        for file in entries:
            sha = file['sha']
            if not re.fullmatch('[a-f0-9]{64}', sha):
                raise ValueError(f'Invalid SHA: {sha}')
            source = args.root / folder / (sha + '.pdf')
            if not source.is_file():
                raise FileNotFoundError(source)
            rows = file.get('rows', []) if folder.startswith('site/') else []
            if sha in jobs:
                if jobs[sha][3] != file['sizes']:
                    raise ValueError(f'Inconsistent duplicate sizes: {sha}')
                existing = {json.dumps(r,ensure_ascii=False) for r in jobs[sha][2]}
                jobs[sha][2].extend(r for r in rows if json.dumps(r,ensure_ascii=False) not in existing)
            else:
                jobs[sha] = [sha, str(source), list(rows), file['sizes'], str(output)]
    started = time.monotonic()
    print(json.dumps(dict(event='start', files=len(jobs), sources=counts), ensure_ascii=False), flush=True)
    figures, totals, errors = {}, Counter(), []
    with ProcessPoolExecutor(max_workers=args.workers, max_tasks_per_child=1) as pool:
        pending = {pool.submit(process_file, job): sha for sha,job in jobs.items()}
        for number, future in enumerate(as_completed(pending), 1):
            sha = pending[future]
            try:
                result = future.result()
                for qid, regions in result.pop('figures').items():
                    known = figures.setdefault(qid, [])
                    known.extend(r for r in regions if r not in known)
                for key in ('pages','words','empty_pages','bytes'):
                    totals[key] += result[key]
                totals['files'] += 1
            except Exception as exc:
                errors.append(dict(sha=sha,error=str(exc)))
                print(json.dumps(dict(event='error', **errors[-1]),ensure_ascii=False),flush=True)
            if number % 50 == 0 or number == len(jobs):
                print(json.dumps(dict(event='progress', completed=number,total=len(jobs),
                                      seconds=round(time.monotonic()-started,1), **totals)),flush=True)
    summary = dict(sources=counts, input_sha256=input_hashes, totals=dict(totals), errors=errors,
                   coordinate_system='normalized-page-xywh', ocr=False,
                   questions=len(figures), questions_with_regions=sum(bool(v) for v in figures.values()),
                   candidates=dict(Counter(r[5] for v in figures.values() for r in v)),
                   seconds=round(time.monotonic()-started,2))
    write_json(output/'stats.json.gz', summary)
    if errors:
        raise SystemExit(f'{len(errors)} PDFs failed; see regions/stats.json.gz')
    write_json(output/'figures.json.gz', dict(sorted(figures.items())))
    print(json.dumps(dict(event='complete', **summary),ensure_ascii=False),flush=True)


if __name__ == '__main__':
    main()
