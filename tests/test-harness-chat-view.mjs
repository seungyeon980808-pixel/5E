// 대화 화면 view(assets/harness/view/chat.js) 검사 — 화면 없이 가짜 DOM으로.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createChatView, ST, SC } from '../assets/harness/view/chat.js';

const E = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );

function make(over = {}) {
  const state = {
    work: {
      projectId: 'p1',
      head: 'v1.0',
      chat: [],
      comments: [],
      versions: [],
      questions: [{ id: 'q1', number: 3 }]
    },
    sub: null,
    session: {
      streamAt: new WeakMap(),
      acts: new Set(),
      agentTurns: new Map(),
      mdHtml: (t) => `<md>${t}</md>`,
      plainHtml: (t) => `<p class="tx">${E(t)}</p>`,
      stlHtml: (st) => `<stl>${st.t}</stl>`,
      lateHtml: (t) => `<late>${t}</late>`,
      subThread: (q) => (state.subs[q] ||= []),
      runStream: (l) => state.streamCalls.push(l)
    },
    subs: {},
    streamCalls: [],
    events: []
  };
  const scroll = { dataset: {}, scrollTop: 5, scrollHeight: 1000, clientHeight: 900 };
  const thread = {
    innerHTML: '',
    appended: [],
    append(el) {
      this.appended.push(el);
    }
  };
  const deps = {
    work: () => state.work,
    sub: () => state.sub,
    session: () => state.session,
    workspaceTabs: () => ({ proposalHtml: () => '<prop/>' }),
    reviewUI: () => ({ update: () => state.events.push('review') }),
    E,
    $: (s) => (s === '#scroll' ? scroll : thread),
    eulReul: (w) => '을',
    statsLine: () => '통계',
    decHtml: () => '',
    artHtml: () => '',
    askHtml: () => '',
    pickHtml: () => '',
    renderPromptBox: () => state.events.push('prompt'),
    ...over
  };
  return { state, scroll, thread, view: createChatView(deps) };
}

test('ST·SC 표와 코멘트 대장', () => {
  const { state, view } = make();
  assert.equal(view.ST, ST);
  assert.equal(view.SC, SC);
  assert.equal(view.ledgerHtml(), '');
  state.work.comments = [
    { qid: 'q1', gist: '고침', status: 'new' },
    { qid: 'x', text: 't', status: 'dropped' },
    { qid: 'zz', text: '전체 의견', status: 'applied' }
  ];
  const h = view.ledgerHtml();
  assert.match(h, /코멘트 대장 · v1\.0/);
  assert.match(h, /<span class="ln">3번<\/span><span>고침<\/span><span class="cst b-ok">새 코멘트<\/span>/);
  assert.match(h, /전체번/);
  assert.doesNotMatch(h, /안 함/);
});

test('문항 눈금: @N번·N번 중 실제 있는 번호만', () => {
  const { view } = make();
  assert.deepEqual(view.msgQuestionRefs({ text: '@3번 고쳐 주세요, 9번도 3번' }), [3]);
  assert.deepEqual(view.msgQuestionRefs({ text: '' }), []);
  assert.match(view.rulerHtml({ text: '3번' }), /data-ruler-q="3" title="3번 문항으로 이동">3</);
  assert.equal(view.rulerHtml({ text: '없음' }), '');
});

test('근거 상자·작업 기록', () => {
  const { view } = make();
  assert.equal(view.basisHtml({}), '');
  assert.equal(
    view.basisHtml({ checkedSources: ['a', '<b>'] }),
    '<details class="hx-rationale"><summary>선택 근거와 참고 자료</summary><div>조회한 자료 · a · &lt;b&gt;</div></details>'
  );
  assert.match(view.basisHtml({ basis: '근거' }), /<md>근거<\/md>/);
  const h = view.logsHtml(
    {
      logs: [
        { title: '읽음', steps: ['가'] },
        { kind: 'steps', title: '2단계', steps: [{ t: 'x' }], late: ['늦'] },
        { title: '빈' }
      ]
    },
    4
  );
  assert.match(h, /data-log="4-0"><span class="dot"><\/span>읽음<svg/);
  assert.match(h, /data-logp="4-0" hidden><div>가<\/div>/);
  assert.match(h, /hx-stsum" data-log="4-1">.*2단계/);
  assert.match(h, /<stl>x<\/stl>/);
  assert.match(h, /<late>늦<\/late>/);
  assert.match(h, /data-log="4-2"><span class="dot"><\/span>빈<\/button>/);
});

test('되돌리기 카드: 처음만 hx-in, 장부 있으면 단추', () => {
  const { state, view } = make();
  state.session.agentTurns.set('u1', { undo: true });
  const m = { undo: { id: 'u1', cells: ['1번', '2번'] } };
  const a = view.undoHtml(m, 0);
  assert.match(a, /class="hx-batch hx-in"/);
  assert.match(a, /이번에 고친 것 2칸/);
  assert.match(a, /data-undo="u1"/);
  assert.match(view.undoHtml(m, 0), /class="hx-batch"/); // 두 번째부터 움직임 없음
  const gone = view.undoHtml({ undo: { id: 'nope', cells: ['1번'], head: 'v0.9' } }, 0);
  assert.match(gone, /hx-batch hx-in gone/);
  assert.doesNotMatch(gone, /data-undo/);
  state.work.versions = [{ label: 'v0.9', snapshot: {} }];
  assert.match(
    view.undoHtml({ undo: { id: 'nope', cells: [], head: 'v0.9' } }, 0),
    /v0\.9<\/b>|판 기록에서 v0\.9 판으로/
  );
  assert.match(view.undoHtml({ undo: { undone: true, cells: ['1번'] } }, 0), /되돌렸어요.*1번을 처음대로/);
  assert.match(view.undoHtml({ proposed: { n: 2, locked: true } }, 0), /고친 것 없음 · 잠긴 칸 제안 2개가/);
});

test('renderThread: 같으면 DOM 유지, 다르면 다시 쓰고 진행 줄·검토·입력창 갱신', () => {
  const { state, scroll, thread, view } = make();
  state.work.chat = [
    { role: 'me', text: '3번 <고쳐>' },
    { role: 'ai', text: '네', model: 'm1', ms: 2600 }
  ];
  const act = { parentNode: null };
  state.session.acts.add(act);
  view.renderThread();
  assert.match(thread.innerHTML, /<div class="msg u"><span class="hx-ruler">.*<p>3번 &lt;고쳐&gt;<\/p><\/div>/);
  assert.match(
    thread.innerHTML,
    /<div class="msg a"><p class="tx">네<\/p><prop\/><p class="note2">m1 · 3초<\/p><\/div>/
  );
  assert.equal(scroll.dataset.threadId, 'p1:');
  assert.equal(scroll.scrollTop, 1e7);
  assert.deepEqual(thread.appended, [act]);
  assert.deepEqual(state.events, ['review', 'prompt']);
  assert.equal(state.streamCalls[0], state.work.chat);
  thread.innerHTML = 'SENTINEL';
  view.renderThread();
  assert.equal(thread.innerHTML, 'SENTINEL'); // 같은 내용이면 건드리지 않음
  state.work.chat.push({ role: 'ai', text: '더', agent: true });
  view.renderThread();
  assert.match(thread.innerHTML, /<md>더<\/md>/);
  scroll.dataset.reading = '1';
  scroll.scrollTop = 42;
  view.renderThread();
  assert.equal(scroll.scrollTop, 42);
});

test('renderThread: 문항 대화(sub)와 스트리밍 표식', () => {
  const { state, thread, view } = make();
  state.sub = 'q1';
  state.subs.q1 = [{ role: 'ai', text: '안녕' }];
  state.session.streamAt.set(state.subs.q1[0], 0);
  view.renderThread();
  assert.match(thread.innerHTML, /class="msg a streaming" data-st="0"/);
  assert.equal(state.streamCalls[0], state.subs.q1);
});

test('runStream: 흐르는 글자 · 끝나면 표식 정리 · 세션별 애니메이션 번호', () => {
  const rafs = [],
    canceled = [];
  let t = 0;
  const mkP = () => ({
    textContent: '',
    hidden: false,
    kids: [],
    append(c) {
      this.kids.push(c);
    }
  });
  const p1 = mkP(),
    p2 = mkP();
  const el = {
    dataset: { st: '0' },
    attrs: new Set(['data-st']),
    cls: new Set(['streaming']),
    classList: { remove: (c) => el.cls.delete(c) },
    removeAttribute: (a) => el.attrs.delete(a),
    querySelectorAll: () => [p1, p2]
  };
  const sc = { dataset: {}, scrollTop: 50, scrollHeight: 1000, clientHeight: 900 };
  const { state, view } = make({
    $: () => sc,
    queryAll: () => [el],
    matchMedia: () => ({ matches: false }),
    raf: (f) => {
      rafs.push(f);
      return rafs.length;
    },
    cancelRaf: (id) => canceled.push(id),
    now: () => t,
    createEl: () => ({ className: '' })
  });
  const m = { role: 'ai', text: 'abcd\nefgh' };
  state.session.streamAt.set(m, 0);
  t = 56; // 전체 8자 · 지속 300ms 아래 → dur=300, 56ms → 1글자
  view.runStream([m]);
  assert.equal(p1.textContent, 'a');
  assert.equal(p2.hidden, true);
  assert.equal(p1.kids[0].className, 'scar');
  assert.equal(sc.scrollTop, 1e7);
  assert.equal(rafs.length, 1);
  view.runStream([m]); // 다시 그리면 이전 번호 취소
  assert.deepEqual(canceled.slice(-1), [1]);
  t = 10000;
  rafs.at(-1)();
  assert.equal(p1.textContent, 'abcd');
  assert.equal(p2.textContent, 'efgh');
  assert.equal(el.attrs.has('data-st'), false);
  assert.equal(el.cls.has('streaming'), false);
  assert.equal(state.session.streamAt.has(m), false);
  // 다른 세션의 streamAt을 넘기면 그 세션 번호를 쓴다
  const other = new WeakMap();
  view.runStream([m], other);
  assert.equal(canceled.at(-1), 0);
});

test('runStream: 세션이 없으면 아무것도 안 함', () => {
  const { state, view } = make({
    queryAll: () => {
      throw new Error('호출되면 안 됨');
    }
  });
  state.session = null;
  assert.doesNotThrow(() => view.runStream([]));
});
