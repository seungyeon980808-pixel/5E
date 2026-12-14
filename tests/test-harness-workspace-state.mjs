import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspaceState, activateWorkspace, switchThread } from '../assets/harness/state/workspace.js';
import { createExamView } from '../assets/harness/view/exam.js';

test('복제본과 원본의 근거 표시·입력·비교 대상은 독립적이다', () => {
  const state = createWorkspaceState(),
    a = { id: 1 },
    b = { id: 2 };
  const sessions = new Map([
    [a, {}],
    [b, {}]
  ]);
  const projects = { activate: (w) => sessions.get(w) };
  const input = () => ({ input: '초안', attachment: '그림' });
  const view = createExamView({ work: () => state.work });
  assert.equal(activateWorkspace(state, a, projects, input), true);
  state.compare = { a: 'v0.1', b: 'v0.2' };
  state.sub = 'q';
  view.toggleEvidence('q');
  activateWorkspace(state, b, projects, input);
  assert.equal(state.compare, null);
  assert.equal(state.sub, null);
  assert.equal(view.evidenceShown('q'), false);
  assert.deepEqual(sessions.get(a), input());
  assert.deepEqual(state.session, {});
  activateWorkspace(state, a, projects, () => ({ input: '복제본' }));
  assert.equal(view.evidenceShown('q'), true);
  assert.equal(state.session.input, '초안');
  assert.equal(
    activateWorkspace(state, a, projects, () => assert.fail()),
    false
  );
});

test('전체 대화와 문항별 입력·첨부를 섞지 않는다', () => {
  const w = createWorkspaceState();
  w.session = {};
  const empty = { input: '', attachment: null },
    main = { input: '시험지', attachment: null },
    one = { input: '1번', attachment: '자료' };
  assert.deepEqual(switchThread(w, '1', main), empty);
  assert.deepEqual(switchThread(w, '2', one), empty);
  assert.deepEqual(switchThread(w, null, empty), main);
  assert.deepEqual(switchThread(w, '1', main), one);
  assert.deepEqual(w.session, {});
});
