// 문항 시트 → 한글 보내기 계약(12-14).
// 1) handoff.js · typeset-model.js · live-patch.js 사이에 정적 가져오기 순환이 없다(함께 쓰는 것은 잎 모듈로 뗐다).
// 2) 전달용 문항에는 편집 상태(조판 문서·근거 연결·단계 표시)가 없고, 번호·배점·수식·표·선지는 그대로다.
// 3) 편집 상태를 빼도 받는 쪽 조판 확인(typesetMatches, 예전 지문 포함)과 조판 HTML이 같다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const EXAMPOOL = path.join(__dirname, '..', 'assets', 'exampool');
const SHEET = path.join(EXAMPOOL, 'sheet');
const { pathToFileURL } = require('node:url');
const load = name => import(pathToFileURL(path.join(SHEET, name)).href);
let MATH_CELL = null;
const prep = async f => ({ ...f, width: 320, height: 200 });

// 정적 가져오기만 본다(import … from / export … from / 부수 import). 동적 import()는 순환이 아니다. ?v= 꼬리는 같은 파일로 본다.
function staticImports(file) {
  const src = fs.readFileSync(file, 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const out = new Set();
  for (const m of src.matchAll(/^\s*(?:import|export)\s+(?:[^'"`;()]*?\sfrom\s+)?['"]([^'"]+)['"]/gm)) {
    const spec = m[1].split('?')[0];
    if (!spec.startsWith('.')) continue;
    const target = path.resolve(path.dirname(file), spec);
    // 문항 시트 묶음(assets/exampool) 안만 따라간다 — 앱 공용 모듈(js/)은 이 계약 밖.
    if (target.startsWith(EXAMPOOL + path.sep)) out.add(target);
  }
  return [...out];
}
function findCycle(start) {
  const state = new Map(), stack = [];
  const visit = file => {
    if (state.get(file) === 'done') return null;
    if (state.get(file) === 'open') return [...stack.slice(stack.indexOf(file)), file];
    state.set(file, 'open'); stack.push(file);
    for (const next of fs.existsSync(file) ? staticImports(file) : []) { const c = visit(next); if (c) return c; }
    stack.pop(); state.set(file, 'done'); return null;
  };
  return visit(start);
}
const rel = list => list.map(f => path.relative(SHEET, f)).join(' → ');

test('한글 보내기 모듈: 정적 가져오기 순환이 없다', () => {
  for (const name of ['handoff.js', 'typeset-model.js', 'live-patch.js', 'handoff-packet.js', 'math-parts.js', 'document-label.js']) {
    const cycle = findCycle(path.join(SHEET, name));
    assert.equal(cycle, null, `${name}에서 순환: ${cycle && rel(cycle)}`);
  }
  const of = name => staticImports(path.join(SHEET, name)).map(f => path.basename(f));
  assert(!of('handoff.js').includes('typeset-model.js'), 'handoff.js는 typeset-model.js를 가져오지 않는다');
  assert(!of('live-patch.js').includes('handoff.js'), 'live-patch.js는 handoff.js를 가져오지 않는다');
  for (const leaf of ['math-parts.js', 'document-label.js', 'handoff-packet.js'])
    for (const banned of ['handoff.js', 'typeset-model.js', 'live-patch.js']) assert(!of(leaf).includes(banned), `${leaf} → ${banned}`);
});

test('예전 가져오기 경로가 같은 함수를 내놓는다', async () => {
  const [H, T, L, M, D] = await Promise.all(['handoff.js', 'typeset-model.js', 'live-patch.js', 'math-parts.js', 'document-label.js'].map(load));
  assert.equal(T.mathParts, M.mathParts);
  assert.equal(H.labelInDocument, D.labelInDocument);
  assert.equal(typeof L.nativeRuns, 'function');
  assert.deepEqual(M.mathParts('속력 $v=2$ 와 \\(a\\) 및 {{수식:F=ma}}'), [
    { math: false, text: '속력 ' }, { math: true, text: 'v=2' }, { math: false, text: ' 와 ' },
    { math: true, text: 'a' }, { math: false, text: ' 및 ' }, { math: true, text: 'F=ma' },
  ]);
});

async function sample() {
  const examples = JSON.parse(fs.readFileSync(path.join(SHEET, 'examples.json'), 'utf8'));
  const { questionFingerprint, LAYOUT_VERSION } = await load('typeset-model.js');
  const q = structuredClone(examples.questions[0]);
  q.number = '13'; q.points = 3;
  q.ask = '그림은 물체 A의 속력 $v=2 \\rm m/s$를 나타낸 것이다. 이에 대한 설명으로 옳은 것만을 <보기>에서 있는 대로 고른 것은?';
  const table = q.blocks.find(b => b.kind === 'table').table, { tableCovered } = await load('model.js');
  // 병합으로 가려진 칸에 글을 넣으면 형식 검사가 막는다 — 마지막 줄에서 가려지지 않은 마지막 칸을 쓴다.
  const r = table.cells.length - 1, c = table.cells[r].map((_, i) => i).filter(i => !tableCovered(table, r, i)).pop();
  MATH_CELL = { r, c };
  table.cells[r][c].value = '$\\frac{1}{2}mv^2$';
  q.choices.forEach((c, i) => { c.text = `$${i + 1}F$`; });
  q.workflow = 'review';
  q.references = [{ target: 'question', label: '교과서 12쪽', quote: '운동량' }];
  q.typeset = { bytes: 'AAAA', fingerprint: await questionFingerprint(q), baselineText: '', profile: { paper: 'A4', columns: 2 }, layoutVersion: LAYOUT_VERSION, verified: true };
  return q;
}

test('전달용 문항: 편집 상태는 빼고 번호·배점·수식·표·선지는 그대로', async () => {
  const { handoffQuestion } = await load('handoff.js');
  const { EDIT_STATE_KEYS } = await load('handoff-packet.js');
  const q = await sample(), before = structuredClone(q);
  const t = handoffQuestion(q);
  assert.deepEqual(q, before, '시트의 문항은 바뀌지 않는다');
  assert.deepEqual([...EDIT_STATE_KEYS], ['typeset', 'references', 'workflow']);
  assert(!('typeset' in t), '조판 문서는 packet.typeset으로만 간다');
  assert(!('workflow' in t));
  assert.deepEqual(t.references, []);
  for (const key of ['id', 'number', 'points', 'type', 'style', 'ask', 'answer', 'blocks', 'choices', 'choiceTable', 'choiceLayout', 'standardId', 'askGap', 'choicesGap', 'figureOnly'])
    assert.deepEqual(t[key], q[key], `${key} 보존`);
  assert.equal(t.number, '13'); assert.equal(t.points, 3);
  assert.match(t.ask, /\$v=2 \\rm m\/s\$/);
  assert.equal(t.blocks.find(b => b.kind === 'table').table.cells[MATH_CELL.r][MATH_CELL.c].value, '$\\frac{1}{2}mv^2$');
  assert.deepEqual(t.choices.map(c => c.text), ['$1F$', '$2F$', '$3F$', '$4F$', '$5F$']);
  t.blocks[0].text = 'CHANGED'; t.choices[0].text = 'CHANGED';
  assert.deepEqual(q, before, '전달용 문항은 깊은 복사다');
});

test('편집 상태를 빼도 받는 쪽 조판 확인과 조판 HTML이 같다', async () => {
  const { handoffQuestion, buildQuestionHtml } = await load('handoff.js');
  const { typesetMatches } = await load('typeset-model.js');
  const q = await sample(), t = handoffQuestion(q);
  assert.equal(await typesetMatches(q.typeset, t), true, '새 지문');
  // 예전 지문: typeset·references·workflow를 뺀 나머지 전체의 SHA-256.
  const { typeset, references, workflow, ...rest } = q;
  const legacy = { ...q.typeset, fingerprint: createHash('sha256').update(JSON.stringify(rest)).digest('hex') };
  assert.equal(await typesetMatches(legacy, q), true);
  assert.equal(await typesetMatches(legacy, t), true, '예전 지문으로 저장한 조판도 받는 쪽에서 통과');
  for (const native of [false, true]) {
    const a = await buildQuestionHtml(q, prep, 317, { native }), b = await buildQuestionHtml(t, prep, 317, { native });
    assert.equal(b.html, a.html); assert.deepEqual(b.texts, a.texts); assert.deepEqual(b.tables, a.tables);
  }
  const plan = await buildQuestionHtml(t, prep, 317, { native: true });
  for (const label of ['①', '②', '③', '④', '⑤']) assert(plan.texts.some(v => v.startsWith(label)), `${label} 선지`);
  assert(plan.html.includes('13.'), '문항 번호');
  assert(plan.html.includes('[3점]'), '배점');
});

test('저장을 기다리는 동안 원본이 바뀌어도 선택한 문항과 조판은 한 쌍으로 유지', async () => {
  const { handoffSnapshot } = await load('handoff.js');
  const { typesetMatches } = await load('typeset-model.js');
  const q = await sample(), packet = handoffSnapshot(q);
  q.typeset.bytes = 'BBBB';
  q.number = '25';
  assert.equal(packet.question.number, '13');
  assert.equal(packet.typeset.bytes, 'AAAA');
  assert.equal(await typesetMatches(packet.typeset, packet.question), true);
});
