// 1.7.3: 기본 학교 양식 id에서 학교 이름을 뺐다. 옛 id로 저장한 자료도 열기·고르기·묶기가 그대로 되는지.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEGACY_IDS, currentId, findById, migrateForms, migrateStandards, migrateRefs } from '../assets/exampool/sheet/builtin-ids.js';
import { frameKey, frameOf } from '../assets/exampool/sheet/exam-flow.js';
import { standardFor, KICE_STANDARD } from '../assets/exampool/sheet/typeset-standard.js';
import { examBundle } from '../assets/exampool/sheet/sheet-file.js';
import { migrate, FORMAT } from '../assets/exampool/sheet/model.js';

const OLD = Object.keys(LEGACY_IDS);
// 옛 id는 글자로 적지 않고 새 id에서 거꾸로 찾는다.
const oldOf = id => OLD.find(k => LEGACY_IDS[k] === id);
const [oldForm, oldStd] = [oldOf('form_builtin_high_b4'), oldOf('std_builtin_high_b4')];

test('new ids carry no school names and old ids map one-to-one', () => {
  const news = Object.values(LEGACY_IDS);
  assert.equal(new Set(news).size, news.length);
  for (const id of news) assert.match(id, /^(form|std)_builtin_(middle_a4|high_b4|high_b4_2)$/);
  assert.equal(OLD.length, 6);
  for (const id of OLD) assert.equal(currentId(currentId(id)), currentId(id));
  assert.equal(currentId('form_abc'), 'form_abc');
  assert.equal(currentId(undefined), undefined);
});

test('stored forms and standards are renamed on read, without duplicates', () => {
  const forms = migrateForms([
    { id: oldForm, standardId: oldStd, name: '고등학교 원안지(B4)', bytes: new Uint8Array(1) },
    { id: oldOf('form_builtin_middle_a4'), standardId: oldOf('std_builtin_middle_a4'), bytes: new Uint8Array(1) },
    { id: 'form_builtin_middle_a4', standardId: 'std_builtin_middle_a4', bytes: new Uint8Array(2) },
    { id: 'form_mine', standardId: 'std_mine', bytes: new Uint8Array(1) },
  ]);
  assert.deepEqual(forms.map(f => [f.id, f.standardId]), [['form_builtin_high_b4', 'std_builtin_high_b4'], ['form_builtin_middle_a4', 'std_builtin_middle_a4'], ['form_mine', 'std_mine']]);
  assert.equal(forms[1].bytes.length, 2, '새 id가 이미 있으면 그것을 둔다');
  const stds = migrateStandards([{ id: oldStd }, { id: 'std_mine' }]);
  assert.deepEqual(stds.map(s => s.id), ['std_builtin_high_b4', 'std_mine']);
});

test('exams and questions saved with an old id open, pick and build with the new form', () => {
  const forms = migrateForms([{ id: oldForm, name: '고등학교 원안지(B4)', kind: 'school', standardId: oldStd, structure: {} }]);
  const standards = migrateStandards([{ id: oldStd, name: '고등학교 원안지(B4)' }]);
  // 찾기는 옛 id로도 된다(아직 옮기지 않은 자료).
  const legacyExam = { id: 'e1', items: ['q1'], frame: 'form', formId: oldForm };
  assert.equal(frameKey(legacyExam), 'form:form_builtin_high_b4');
  assert.equal(frameOf(legacyExam, forms).name, '고등학교 원안지(B4)');
  assert.equal(findById(forms, oldForm), forms[0]);
  assert.equal(standardFor({ standardId: oldStd }, { standards: [{ ...KICE_STANDARD, id: 'std_builtin_high_b4', name: 'x' }] }).name, 'x');
  const bundle = examBundle({ questions: [{ id: 'q1', references: [] }], documents: [] }, legacyExam, { forms, standards });
  assert.equal(bundle.forms[0].id, 'form_builtin_high_b4');
  assert.equal(bundle.standards[0].id, 'std_builtin_high_b4');
  // 읽을 때 옮긴다(휴지통 안 것도).
  const data = migrateRefs({ exams: [{ ...legacyExam, standardId: oldStd }], questions: [{ id: 'q1', standardId: oldStd }, { id: 'q2', standardId: 'std_mine' }], trash: { exams: [{ e: { formId: oldOf('form_builtin_high_b4_2') } }], questions: [{ q: { standardId: oldOf('std_builtin_middle_a4') } }] } });
  assert.equal(data.exams[0].formId, 'form_builtin_high_b4');
  assert.equal(data.exams[0].standardId, 'std_builtin_high_b4');
  assert.deepEqual(data.questions.map(q => q.standardId), ['std_builtin_high_b4', 'std_mine']);
  assert.equal(data.trash.exams[0].e.formId, 'form_builtin_high_b4_2');
  assert.equal(data.trash.questions[0].q.standardId, 'std_builtin_middle_a4');
});

test('model.migrate renames old ids in a saved draft', () => {
  const d = migrate({ format: FORMAT, questions: [], documents: [], exams: [{ id: 'e1', title: '시험', status: 'drafting', items: [], frame: 'form', formId: oldForm, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' }] });
  assert.equal(d.exams[0].formId, 'form_builtin_high_b4');
});
