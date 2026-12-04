"""하네스 근거 자료 만들기(11-29): 근거 DB 폴더(SRC) → assets/harness/data/
  curriculum-2015.json      2015 개정 과학과 성취기준 원문·해설·범위 제한(고시문 그대로)
  curriculum-notes-2022.json 2022 개정 과학과 성취기준 해설·범위 제한(코드 → 글)
  kice/cards-<과목>.json     평가원 기출 분석 카드(2018~2027학년도, 문항마다 성취기준·개념·출제 틀·함정·〈보기〉 명제 참거짓·수법)
  kice/phrases.json          평가원 발문·조건·〈보기〉·선지 문장(출처 id) + 학평에만 나오는 틀의 횟수
  curriculum-map-2015-2022.json  2015→2022 과학과 성취기준 대응(같음·일부·없음, AI가 원문으로 만든 것)
  kice/samples-2028.json     2028 수능 통합과학 예시문항(평가원 안내 책자 2024-09·2025-04, 문항 정보·정답·배점) + 25문항 정답표·성취기준
  kice/std-terms.json        (11-30) 성취기준 → 그 성취기준으로 출제된 평가원 문항의 개념·핵심(find2015 낱말 찾기에 덧붙임)
  kice/frames.json · combo-suggest.json · vec-<과목>.json  (11-30) 근거 DB 파생/out에서 복사 — 출제 틀 묶음(군집)·안 쓴 조합(행렬 분해)·카드 임베딩(e5-small int8). 다시 만드는 법은 파생/README.md
사용: SRC=~/Work/2026-11-29_근거DB python3 scripts/build-harness-kice.py
원문 문항은 앱에 싣지 않는다 — 5e-exam-pdf 정적 주소(/q/<id>.json)에서 받는다.
"""
import json, os, re, glob, collections, pathlib, importlib.util

SRC = pathlib.Path(os.environ.get('SRC', os.path.expanduser('~/Work/2026-11-29_근거DB')))
OUT = pathlib.Path(__file__).resolve().parent.parent / 'assets/harness/data'
SUBJ = {'p1': '물리학Ⅰ', 'p2': '물리학Ⅱ', 'c1': '화학Ⅰ', 'c2': '화학Ⅱ', 'b1': '생명과학Ⅰ', 'b2': '생명과학Ⅱ', 'e1': '지구과학Ⅰ', 'e2': '지구과학Ⅱ'}
YEAR_MIN = 2018  # 최근 10년(2018~2027학년도) — 11-29 사용자 결정


def load_json(path):
    t = open(path).read()
    try:
        return json.loads(t)
    except Exception:
        try:
            return json.loads(t[t.find('{'):t.rfind('}') + 1])
        except Exception:
            return None


def curriculum():
    scope = json.load(open(SRC / '교육과정/scope.json'))
    for rev in ('2015', '2022'):
        d = json.load(open(SRC / f'교육과정/{rev}-과학.json'))
        sc = scope[rev]
        major = {}
        if rev == '2015':  # 고등 물화생지 Ⅰ·Ⅱ 단원 이름은 11-15 과목별 추출본(major)이 맞다(고시문 쪽 머리 때문에 단원이 밀린 곳이 있음)
            for f in glob.glob(os.path.expanduser('~/Work/2026-11-15_평가원-출제분석/curriculum/2015-*.json')):
                for x in json.load(open(f)).get('standards', []): major[x['code']] = x.get('major')
        notes = {}
        items = []
        # 쪽 머리 때문에 앞 과목의 마지막 단원 이름이 다음 과목 첫 영역에 밀려 붙은 곳: 같은 단원 이름이 다른 과목에도 있으면 단원 이름을 비운다.
        owners = collections.defaultdict(set)
        for s in d['standards']: owners[s['unit']].add(s['course'])
        for s in d['standards']:
            if len(owners[s['unit']]) > 1 and not major.get(s['code']): s['unit'] = None
        for s in d['standards']:
            if major.get(s['code']): s['unit'] = major[s['code']]
            v = sc.get(s['code'], {})
            lim = [x['text'] for x in v.get('limits', [])] + ([x['text'] for x in v.get('unitLimits', [])] if s['unit'] else [])  # 단원을 비운 곳은 단원 범위 문장도 믿지 않음
            lim = list(dict.fromkeys(lim))
            lim = [x for x in lim if not any(x in c for c in s.get('commentary') or [])]  # 해설에 이미 있는 문장은 범위 목록에서 뺌
            row = {'c': s['code'], 't': s['text'], 'course': s['course'], 'unit': s['unit']}
            if s.get('commentary'): row['commentary'] = s['commentary']
            if lim: row['limits'] = lim
            items.append(row)
            if s.get('commentary') or lim: notes[s['code']] = {k: row[k] for k in ('commentary', 'limits') if k in row}
        if rev == '2015':
            json.dump({'edition': 'kr-2015', 'source': '교육부 고시 제2015-74호 [별책 9] 과학과 교육과정', 'items': items},
                      open(OUT / 'curriculum-2015.json', 'w'), ensure_ascii=False, separators=(',', ':'))
        else:
            json.dump({'edition': 'kr-2022', 'source': '교육부 고시 제2022-33호 [별책 9] 과학과 교육과정', 'notes': notes},
                      open(OUT / 'curriculum-notes-2022.json', 'w'), ensure_ascii=False, separators=(',', ':'))
        print(rev, '성취기준', len(items), '해설·범위 있음', len(notes))


def cards():
    (OUT / 'kice').mkdir(exist_ok=True)
    total = 0
    for code, name in SUBJ.items():
        rows = []
        for d in sorted(glob.glob(str(SRC / f'분석/{code}/items/*'))):
            iid = os.path.basename(d)
            year = int(iid.split('_')[1])
            if year < YEAR_MIN or not os.path.exists(d + '/gpt.json') or not os.path.exists(d + '/meta.json'): continue
            g, m = load_json(d + '/gpt.json'), load_json(d + '/meta.json')
            if not g or not m: continue
            std = re.sub(r'\s', '', (g.get('standard2015') or {}).get('code') or '')
            rows.append({
                'id': iid, 'title': f"{m['academicYear']}학년도 {m['exam']} {name} {m['number']}번", 'year': m['academicYear'], 'exam': m['exam'], 'no': m['number'],
                'points': m.get('points'), 'answer': m.get('answer'), 'type': m.get('type'), 'ask': m.get('ask'),
                'std': std, 'concepts': g.get('concepts') or [], 'thinking': g.get('thinking') or [],
                'diff': (g.get('difficulty') or {}).get('level'), 'diffWhy': (g.get('difficulty') or {}).get('why'),
                'keyIdea': g.get('keyIdea'), 'trap': g.get('trap'), 'template': (g.get('template') or {}).get('name'), 'skeleton': (g.get('template') or {}).get('skeleton'),
                'statements': [{k: s.get(k) for k in ('label', 'text', 'truth', 'why', 'technique')} for s in g.get('statements') or []],
                'materials': [{k: x.get(k) for k in ('kind', 'what')} for x in g.get('materials') or []],
                'style': (g.get('style') or [])[:6],
            })
        json.dump({'subject': name, 'code': code, 'years': [YEAR_MIN, 2027], 'cards': rows}, open(OUT / f'kice/cards-{code}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
        total += len(rows)
        print(code, name, len(rows))
    print('카드 합계', total)


def phrases():
    spec = importlib.util.spec_from_file_location('bank', SRC / '문장은행/build.py')
    src = open(SRC / '문장은행/build.py').read().replace('\nmain()\n', '\n')
    B = {'__file__': str(SRC / '문장은행/build.py')}
    exec(compile(src, 'build.py', 'exec'), B)
    rows = [json.loads(l) for l in open(SRC / '문장은행/bank.jsonl')]
    kice = [r for r in rows if r['src'] == '평가원' and r['kind'] != '지문']
    hak = collections.Counter((r['kind'], r['tpl']) for r in rows if r['src'] == '학평' and r['kind'] != '지문')
    kt = collections.Counter((r['kind'], r['tpl']) for r in kice)
    hak_only = {f'{k}|{t}': n for (k, t), n in hak.items() if n >= 3 and kt[(k, t)] == 0}
    hak_count = {f'{k}|{t}': n for (k, t), n in hak.items() if kt[(k, t)] > 0}
    out = {'note': '평가원 발문·조건·〈보기〉·선지 문장(2007~2027학년도). 열: [id, kind, label, text]. 틀(tpl)은 앱이 evidence.js의 tpl()로 계산한다(파이썬 문장은행/build.py와 같은 규칙).',
           'rows': [[r['id'], r['kind'], r.get('label') or '', r['text']] for r in kice], 'hakOnly': hak_only, 'hakCount': hak_count}
    json.dump(out, open(OUT / 'kice/phrases.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    print('평가원 문장', len(kice), '학평에만 있는 틀', len(hak_only))


def extras():
    m = json.load(open(SRC / '대응표/map-2015-2022.json'))
    json.dump({'note': '2015 개정 과학과 성취기준 → 2022 개정(같음·일부·없음). AI(Codex)가 두 고시문 원문을 보고 만든 대응 — 참고용.', 'map': m},
              open(OUT / 'curriculum-map-2015-2022.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    items = json.load(open(SRC / '예시문항/items-정리.json'))
    tb = json.load(open(SRC / '예시문항/2504-표.json'))
    for x in items:
        x['id'] = f"s2028_{'2409' if x['source'].startswith('2024') else '2504'}_{x['no']}"
    exam25 = [{'no': int(k), 'answer': v['answer'], 'points': v['points'], 'standards': tb['standards'].get(k, [])} for k, v in sorted(tb['answers'].items(), key=lambda kv: int(kv[0]))]
    json.dump({'note': '2028학년도 수능 통합과학 예시문항 — 평가원 「2028 대입제도 개편안에 따른 통합사회·통합과학 예시문항 안내」(2024-09)와 「2028학년도 수능 예시문항 안내」(2025-04). 글은 PDF에서 뽑은 원문(그림 속 글자 순서가 섞인 곳 있음), 그림은 싣지 않음.',
               'items': items, 'exam2504': exam25}, open(OUT / 'kice/samples-2028.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    print('대응', len(m), '예시문항', len(items), '25문항표', len(exam25))


curriculum(); cards(); phrases(); extras()
def derived():
    D = collections.defaultdict(list)
    for code in SUBJ:
        for c in json.load(open(OUT / f'kice/cards-{code}.json'))['cards']:
            if c.get('std'): D[c['std']].append([c['id'], ' '.join(c['concepts']) + ' ' + (c.get('keyIdea') or '')])
    json.dump({'note': '성취기준(2015) → 그 성취기준으로 출제된 평가원 문항의 개념·핵심 생각(분석 카드에서). find2015가 낱말 찾기에 덧붙여 씀.', 'std': D}, open(OUT / 'kice/std-terms.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    import shutil
    for f in sorted((SRC / '파생/out').glob('*.json')): shutil.copy(f, OUT / 'kice' / f.name)


derived()
for f in sorted(OUT.rglob('*.json')): print(f.relative_to(OUT), round(f.stat().st_size / 1e6, 2), 'MB')
