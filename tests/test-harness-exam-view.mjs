// 출제 하네스 결과물 칸 화면 모듈(assets/harness/view/exam.js) — 가짜 DOM으로 보는 단위 검사.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newQuestion } from '../assets/exampool/sheet/model.js';
import * as X from '../assets/harness/model/examset.js';
import {
  createExamView,
  STATUS_LABEL,
  STATUS_CLASS,
  EV_DOTS_MAX,
  VERDICT_LABEL
} from '../assets/harness/view/exam.js';

// ── 가짜 DOM: id 선택자만 찾고, 목록 찾기는 빈 배열 ──
function fakeDom() {
  const el = () => ({ innerHTML: '', children: [], closest: () => null, querySelector: () => null });
  const els = {
    '#t-plan': el(),
    '#t-review': el(),
    '#t-sheet': el(),
    '#t-check': el(),
    '#histMenu': el(),
    '#rp': el()
  };
  globalThis.document = {
    querySelector: (s) => els[s] || null,
    querySelectorAll: () => [],
    contains: (x) => !!x?.inDoc,
    createElement: () => el()
  };
  return els;
}
const fakeSession = (o = {}) => ({
  pendingCount: () => 0,
  stripMeta: (q) => q,
  needsDrawing: () => false,
  drafting: null,
  resolved: new Map(),
  ...o
});
function setup(over = {}) {
  const els = fakeDom();
  const state = {
    work: X.newExamset({ title: 't' }),
    session: fakeSession(),
    tab: 'plan',
    compare: null,
    editing: null,
    ...over
  };
  const calls = { save: 0, placeSuggs: 0, setCompare: [] };
  const deps = {
    work: () => state.work,
    session: () => state.session,
    tab: () => state.tab,
    compare: () => state.compare,
    editing: () => state.editing,
    setCompare: (v) => {
      calls.setCompare.push(v);
      state.compare = v;
    },
    verifying: new WeakMap(),
    save: () => {
      calls.save++;
    },
    paperHtml: (q) => `<p class="q">${q.number}</p>` + '<i class="edot missing"></i>'.repeat(q.__miss || 0),
    cellField: () => null,
    insMap: () => new Map(),
    solutionText: (t) => String(t),
    openProposals: () => [],
    suggHtml: () => '',
    resolvedHtml: () => '',
    statsLine: () => '통계',
    placeSuggs: () => {
      calls.placeSuggs++;
    },
    planNote: () => '<p class="pn"></p>'
  };
  return { els, state, calls, deps, view: createExamView(deps) };
}
function addQ(work, no, extra = {}) {
  const q = newQuestion(String(no));
  Object.assign(q, extra);
  X.addQuestion(work, q, { planNo: no });
  return q;
}

test('만들 때는 deps를 하나도 읽지 않는다', () => {
  const touched = [];
  const deps = new Proxy(
    {},
    {
      get: (_, k) => {
        touched.push(k);
        throw Error('초기화 중 읽음: ' + String(k));
      }
    }
  );
  const view = createExamView(deps);
  assert.deepEqual(touched, []);
  assert.deepEqual(Object.keys(view).sort(), [
    'drawHist',
    'evidenceShown',
    'renderCheck',
    'renderCompare',
    'renderPlan',
    'renderReview',
    'renderSheet',
    'toggleEvidence'
  ]);
});

test('상수는 원래 화면 값과 같다', () => {
  assert.equal(EV_DOTS_MAX, 3);
  assert.deepEqual(STATUS_LABEL, {
    new: '새 코멘트',
    talk: '의논 중',
    decided: '결정됨',
    applied: '반영됨',
    dropped: '안 함'
  });
  assert.deepEqual(STATUS_CLASS, {
    new: 'b-ok',
    talk: 'b-talk',
    decided: 'b-ok',
    applied: 'b-done',
    dropped: 'b-ok'
  });
  assert.equal(VERDICT_LABEL.doubt, '두 모델 답이 갈림');
});

test('work는 그릴 때마다 새로 읽는다', () => {
  const { els, state, view } = setup();
  view.renderCheck();
  assert.match(els['#t-check'].innerHTML, /아직 문항이 없어요/);
  const w = X.newExamset();
  addQ(w, 1);
  addQ(w, 2);
  state.work = w;
  view.renderCheck();
  assert.match(els['#t-check'].innerHTML, /요약: 2문항 중/);
  assert.equal((els['#t-check'].innerHTML.match(/data-ckgo=/g) || []).length, 2);
});

test('설계표: 비었으면 정할 것, 보이면 seen 표시 후 저장 한 번', () => {
  const { els, state, calls, view } = setup();
  view.renderPlan();
  assert.match(els['#t-plan'].innerHTML, /아직 정할 것: 과목 · 범위 · 문항 수 · 총점/);
  assert.equal(calls.save, 0);
  X.setMeta(state.work, 'subject', '물리학Ⅰ', 'ai');
  X.setPlanRows(state.work, [
    { no: 1, unit: '역학', difficulty: '상', points: 3, form: 'combo', figure: 'new', status: 'set' }
  ]);
  view.renderPlan();
  const h = els['#t-plan'].innerHTML;
  assert.match(h, /<b>과목<\/b>물리학Ⅰ<i>AI<\/i>/);
  assert.match(h, /합답형/);
  assert.match(h, /새로/);
  assert.match(h, /class="lv h"/);
  assert.match(h, /잡힘/);
  assert.match(h, /class="pn"/);
  assert.equal(calls.save, 1);
  assert.equal(state.work.plan[0].seen, true);
  assert.equal(state.work.meta.subject.seen, true);
  view.renderPlan();
  assert.equal(calls.save, 1, '바뀐 것이 없으면 저장하지 않음');
});

test('설계표: 다른 탭이면 seen을 바꾸지 않는다', () => {
  const { state, calls, view } = setup({ tab: 'review' });
  X.setPlanRows(state.work, [{ no: 1, unit: '역학' }]);
  view.renderPlan();
  assert.equal(calls.save, 0);
  assert.equal(state.work.plan[0].seen, false);
});

test('판 메뉴: 고침 수·판 목록·비교 단추', () => {
  const { els, state, view } = setup();
  view.drawHist();
  assert.match(els['#histMenu'].innerHTML, /아직 판이 없어요/);
  const q = addQ(state.work, 1);
  state.work.versions = [
    { label: 'v0.1', summary: '첫', at: 0 },
    { label: 'v0.2', summary: '둘', at: 0 }
  ];
  state.work.pendingEdits = [{ qid: q.id, label: '발문' }];
  state.session = fakeSession({ pendingCount: () => 1 });
  view.drawHist();
  const h = els['#histMenu'].innerHTML;
  assert.match(h, /고침 1/);
  assert.match(h, /1번 발문/);
  assert.match(h, /id="bCmp"/);
  assert.ok(h.indexOf('v0.2') < h.indexOf('data-restore="v0.1"'), '최근 판이 위');
});

test('두 판 비교: 스냅숏이 없으면 compare를 비우고 검토로 그린다', () => {
  const { els, state, calls, view } = setup({ tab: 'review' });
  addQ(state.work, 1);
  state.work.versions = [{ label: 'v0.1' }, { label: 'v0.2' }];
  state.compare = { a: 'v0.1', b: 'v0.2' };
  view.renderReview();
  assert.deepEqual(calls.setCompare, [null]);
  assert.match(els['#t-review'].innerHTML, /class="qrow" data-q=/);
});

test('두 판 비교: 바뀐 문항만 나란히', () => {
  const { els, state, view } = setup({ tab: 'review' });
  const a = { id: 'q1', number: 1 },
    b = { id: 'q1', number: 1, ask: '바뀜' },
    same = { id: 'q2', number: 2 };
  state.work.versions = [
    { label: 'v0.1', snapshot: { items: ['q1', 'q2'], questions: [a, same] } },
    { label: 'v0.2', snapshot: { items: ['q1', 'q2'], questions: [b, same] } }
  ];
  state.compare = { a: 'v0.1', b: 'v0.2' };
  assert.equal(view.renderCompare(), true);
  const h = els['#t-review'].innerHTML;
  assert.match(h, /바뀐 문항 1개/);
  assert.equal((h.match(/class="cmprow"/g) || []).length, 1);
  assert.match(h, /<option selected>v0.1<\/option>/);
});

test('검토: 근거 없는 칸이 많으면 점을 끄고, 토글하면 켠다', () => {
  const { els, state, view } = setup({ tab: 'review' });
  const q = addQ(state.work, 1, { __miss: EV_DOTS_MAX + 1, answer: 2 });
  view.renderReview();
  let h = els['#t-review'].innerHTML;
  assert.match(h, /qleft kq dots-off/);
  assert.match(h, /근거 없는 칸 4/);
  assert.match(h, /정답 ③/);
  view.toggleEvidence(q.id);
  assert.equal(view.evidenceShown(q.id), true);
  view.renderReview();
  h = els['#t-review'].innerHTML;
  assert.doesNotMatch(h, /dots-off/);
  assert.match(h, /class="evn on"/);
  assert.equal(q.seen, false, '목록 찾기가 비면 seen은 그대로');
});

test('검토: 문항이 없고 쓰는 중이면 쓰는 중 안내', () => {
  const { els, state, view } = setup({ tab: 'review' });
  state.session = fakeSession({ drafting: { rows: [{ no: 1 }, { no: 2 }], writing: new Set() } });
  view.renderReview();
  assert.match(els['#t-review'].innerHTML, /2문항 쓰는 중/);
});

test('시험지: 시험지 칸 편집 중이면 다시 그리지 않고, 아니면 그린 뒤 제안 자리 잡기', () => {
  const { els, state, calls, view } = setup({ tab: 'sheet' });
  addQ(state.work, 1, { answer: 0 });
  els['#t-sheet'].innerHTML = '그대로';
  state.editing = { el: { inDoc: true, closest: (s) => (s === '#t-sheet' ? {} : null) } };
  view.renderSheet();
  assert.equal(els['#t-sheet'].innerHTML, '그대로');
  assert.equal(calls.placeSuggs, 0);
  state.editing = null;
  view.renderSheet();
  const h = els['#t-sheet'].innerHTML;
  assert.match(h, /정답표 · v0.0/);
  assert.match(h, /data-ans="[^"]+">①<\/td>/);
  assert.match(h, /통계/);
  assert.match(h, /v1.0 선언/);
  assert.equal(calls.placeSuggs, 1);
});

test('점검: 근거 없는 칸 개수와 검사 전 수', () => {
  const { els, state, view } = setup({ tab: 'check' });
  addQ(state.work, 1, { __miss: 2 });
  view.renderCheck();
  const h = els['#t-check'].innerHTML;
  assert.match(h, /근거 없는 칸 2/);
  assert.match(h, /근거 없는 칸이 있는 문항 1/);
});
