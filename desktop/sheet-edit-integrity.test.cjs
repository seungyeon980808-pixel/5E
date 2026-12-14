// 문항 추가·삭제·복제·되살리기·순서 바꾸기 뒤에도 정답·배점·해설과 시험지 번호가 어긋나지 않는지(12-14).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const sheet = name => pathToFileURL(path.join(__dirname, '..', 'assets', 'exampool', 'sheet', name)).href;
const load = async () => ({
  model: await import(sheet('model.js')),
  exams: await import(sheet('exams.js')),
  ops: await import(sheet('question-ops.js')),
});

function fixture({ model, exams }) {
  const data = { format: model.FORMAT, questions: [], documents: [] };
  exams.normalizeExams(data);
  const make = (n, answer, points, explanation) => {
    const q = model.newQuestion(String(n));
    Object.assign(q, { answer, points, explanation, ask: `발문 ${n}` });
    data.questions.push(q);
    return q;
  };
  const a = exams.newExam('가'), b = exams.newExam('나');
  data.exams.push(a, b);
  const qs = [make(1, 0, 2, '해설1'), make(2, 1, 3, '해설2'), make(3, 2, 4, '해설3'), make(4, 3, 2, '해설4')];
  for (const q of qs.slice(0, 3)) exams.addToExam(data, a.id, q.id);
  exams.addToExam(data, b.id, qs[3].id);
  exams.renumberExam(data, a.id);
  exams.renumberExam(data, b.id);
  qs[3].number = '서답형 1'; // 손으로 고친 번호
  return { data, a, b, qs };
}
const key = q => [q.answer, q.points, q.explanation, q.ask].join('|');

test('삭제는 그 문항이 있던 시험지만 다시 번호를 매긴다', async () => {
  const m = await load(), { data, a, b, qs } = fixture(m);
  const { touched } = m.ops.trashQuestions(data, [qs[1].id]);
  assert.deepEqual([...touched], [a.id]);
  assert.equal(qs[3].number, '서답형 1');
  assert.deepEqual(a.items.map(id => data.questions.find(q => q.id === id).number), ['1', '2']);
  assert.equal(data.trash.questions[0].pos, 1);
  assert.deepEqual(data.trash.questions[0].order, [qs[0].id, qs[1].id, qs[2].id]);
  assert.ok(b.items.includes(qs[3].id));
  m.model.validate(data);
});

test('되살리면 지운 자리로 돌아가고 정답·배점·해설이 그대로다', async () => {
  const m = await load(), { data, a, qs } = fixture(m);
  const before = key(qs[1]);
  m.ops.trashQuestions(data, [qs[1].id]);
  const back = m.ops.restoreQuestion(data, 0);
  assert.equal(back.copied, false);
  assert.deepEqual(a.items, [qs[0].id, qs[1].id, qs[2].id]);
  assert.equal(qs[1].number, '2');
  assert.equal(key(qs[1]), before);
  assert.equal(data.trash.questions.length, 0);
  m.model.validate(data);
});

test('여러 문항을 함께 지웠다 되살려도 원래 순서', async () => {
  const m = await load(), { data, a, qs } = fixture(m);
  m.ops.trashQuestions(data, [qs[0].id, qs[1].id]);
  assert.deepEqual(a.items, [qs[2].id]);
  // 휴지통 맨 위가 나중에 지운 것 — 위에서부터 차례로 되살린다.
  m.ops.restoreQuestion(data, 0);
  m.ops.restoreQuestion(data, 0);
  assert.deepEqual(a.items, [qs[0].id, qs[1].id, qs[2].id]);
  assert.deepEqual(a.items.map(id => data.questions.find(q => q.id === id).number), ['1', '2', '3']);
  m.model.validate(data);
});

test('함께 지운 문항을 아래부터 되살려도 원래 순서', async () => {
  const m = await load(), { data, a, qs } = fixture(m);
  m.ops.trashQuestions(data, [qs[0].id, qs[2].id]);
  m.ops.restoreQuestion(data, 1);
  m.ops.restoreQuestion(data, 0);
  assert.deepEqual(a.items, [qs[0].id, qs[1].id, qs[2].id]);
});

test('같은 ID가 이미 있으면 새 ID 사본으로 되살려 저장이 막히지 않는다', async () => {
  const m = await load(), { data, qs } = fixture(m);
  m.ops.trashQuestions(data, [qs[0].id]);
  data.questions.push(m.model.clone(data.trash.questions[0].q)); // 같은 파일을 다시 불러온 경우
  m.exams.renumberExam(data, data.exams[0].id);
  const back = m.ops.restoreQuestion(data, 0);
  assert.equal(back.copied, true);
  assert.notEqual(back.q.id, qs[0].id);
  assert.equal(key(back.q), key(qs[0]));
  m.model.validate(data);
});

test('시험지가 없어진 문항은 보관함 번호가 겹치지 않게 되살린다', async () => {
  const m = await load(), { data, a, qs } = fixture(m);
  m.ops.trashQuestions(data, [qs[0].id]);
  data.exams = data.exams.filter(e => e.id !== a.id);
  for (const q of data.questions) if (!m.exams.examOf(data, q.id)) m.exams.freeLibraryNumber(data, q);
  const used = m.exams.libraryQuestions(data).map(q => q.number);
  const back = m.ops.restoreQuestion(data, 0);
  assert.equal(back.examId, null);
  assert.ok(!used.includes(back.q.number));
  m.model.validate(data);
});

test('복제본: 정답·배점·해설은 그대로, ID·단계·만든 날은 새로', async () => {
  const m = await load(), { data, qs } = fixture(m);
  qs[0].workflow = 'review'; qs[0].origin = { kind: 'past' }; qs[0].createdAt = '2020-01-01T00:00:00.000Z';
  qs[1].workflow = 'complete';
  const c0 = m.ops.workbenchCopy(qs[0]), c1 = m.ops.workbenchCopy(qs[1]), c2 = m.ops.workbenchCopy(qs[1], { workflow: 'draft' });
  assert.equal(key(c0), key(qs[0]));
  assert.notEqual(c0.id, qs[0].id);
  assert.ok(c0.choices.every((c, i) => c.id !== qs[0].choices[i].id && c.text === qs[0].choices[i].text));
  assert.equal(c0.workflow, 'draft');
  assert.equal(c1.workflow, 'complete');
  assert.equal(c2.workflow, 'draft');
  assert.equal(c0.origin, undefined);
  assert.notEqual(c0.createdAt, '2020-01-01T00:00:00.000Z');
  data.questions.push(c0, c1);
  m.model.validate(data);
});

test('순서 바꾸기·빈 카드 버리기 뒤에도 번호와 정답이 문항을 따라간다', async () => {
  const m = await load(), { data, a, b, qs } = fixture(m);
  const keys = new Map(qs.map(q => [q.id, key(q)]));
  m.exams.moveInExam(data, a.id, qs[2].id, m.exams.dropBeforeIndex(a.items, qs[2].id, qs[0].id));
  m.exams.renumberExam(data, a.id);
  assert.deepEqual(a.items, [qs[2].id, qs[0].id, qs[1].id]);
  assert.equal(qs[2].number, '1');
  const blank = m.model.newQuestion('9');
  data.questions.push(blank);
  m.exams.addToExam(data, a.id, blank.id, 1);
  m.ops.dropQuestion(data, blank.id);
  assert.deepEqual(a.items, [qs[2].id, qs[0].id, qs[1].id]);
  assert.equal(qs[3].number, '서답형 1');
  for (const q of qs) assert.equal(key(q), keys.get(q.id));
  assert.ok(b.items.length === 1);
  m.model.validate(data);
});

test('보관함을 다시 열고 복원한 뒤 .5e 시험지 왕복에도 순서·정답·배점·해설 유지', async () => {
  const m = await load(), {data,a,qs} = fixture(m);
  const {examBundle,buildSheetProject,readSheetFile} = await import(sheet('sheet-file.js'));
  const expected = qs.slice(0,3).map(q => [q.id,key(q)]);
  m.ops.trashQuestions(data,[qs[0].id,qs[1].id]);
  const reopened = m.model.validate(m.model.migrate(JSON.parse(JSON.stringify(data))));
  while (reopened.trash.questions.length) m.ops.restoreQuestion(reopened,0);
  const bundle = examBundle(reopened,m.exams.examById(reopened,a.id));
  const blob = buildSheetProject(bundle);
  const {pending} = await readSheetFile('검사.5e',new Uint8Array(await blob.arrayBuffer()));
  assert.deepEqual(pending.questions.map(q=>[q.id,key(q)]),expected);
  assert.deepEqual(pending.exams[0].items,expected.map(([id])=>id));
});

test('시험지를 함께 지운 뒤 문항부터 복구해도 시험지 순서를 보존한다', async () => {
  const m = await load(), {data,a,qs} = fixture(m);
  const ids = a.items.slice().reverse();
  a.items = ids.slice();
  m.ops.trashGroup(data,a,ids);
  while (data.trash.questions.length) m.ops.restoreQuestion(data,0);
  const restored=m.ops.restoreExam(data,0);
  assert.deepEqual(restored.items,ids);
  assert.deepEqual(m.ops.sheetQuestions(data,restored.id).map(key),qs.slice(0,3).reverse().map(key));
  assert.deepEqual(m.ops.sheetQuestions(data,null),[]);
  m.model.validate(data);
});
