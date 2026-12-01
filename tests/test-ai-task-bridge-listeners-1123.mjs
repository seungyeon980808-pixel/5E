// 11-23 06시 고침: 작업 공간(clientScope)마다 설치판 codex:event·codex:state에 듣는 함수를 따로 걸어
// 공간 6개째부터 MaxListenersExceededWarning이 나던 것 — 같은 base에는 한 번만 걸고 공간별로 나눠 주는지.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createTaskBridge, invalidateSharedBridgeReads, cloneTaskSnapshot, createTaskPersistence } from '../js/ai-task-workspaces.js';

// preload.cjs와 같은 모양: on 하나 걸고 떼는 함수를 돌려준다.
function fakePreload() {
  const ipc = new EventEmitter();
  const warnings = [];
  const onWarn = (w) => { if (w.name === 'MaxListenersExceededWarning') warnings.push(w); };
  process.on('warning', onWarn);
  const sub = (channel) => (callback) => { const l = (_, v) => callback(v); ipc.on(channel, l); return () => ipc.removeListener(channel, l); };
  return { ipc, warnings, stop: () => process.off('warning', onWarn), base: { onEvent: sub('codex:event'), onState: sub('codex:state'), onLog: sub('codex:log'), send: async (p) => p } };
}

test('작업 공간 12개 × 공간마다 두 번 구독해도 ipc 듣는 함수는 채널마다 하나, 경고 없음', async () => {
  const { ipc, warnings, stop, base } = fakePreload();
  const got = new Map();
  const offs = [];
  for (let i = 0; i < 12; i++) {
    const scope = `ws-${i}`;
    const bridge = createTaskBridge(base, scope);
    for (const k of ['a', 'b']) {
      offs.push(bridge.onEvent((e) => got.set(`${scope}:${k}:event`, e.n)));
      offs.push(bridge.onState((e) => got.set(`${scope}:${k}:state`, e.n)));
    }
  }
  assert.equal(ipc.listenerCount('codex:event'), 1);
  assert.equal(ipc.listenerCount('codex:state'), 1);
  ipc.emit('codex:event', {}, { clientScope: 'ws-3', n: 7 });
  ipc.emit('codex:state', {}, { clientScope: 'ws-11', n: 9 });
  assert.deepEqual([...got.entries()].sort(), [['ws-11:a:state', 9], ['ws-11:b:state', 9], ['ws-3:a:event', 7], ['ws-3:b:event', 7]], '자기 공간 것만 받음');
  for (const off of offs) off();
  assert.equal(ipc.listenerCount('codex:event'), 0, '마지막 구독이 풀리면 ipc에서도 뗌');
  assert.equal(ipc.listenerCount('codex:state'), 0);
  await new Promise((r) => setImmediate(r));
  stop();
  assert.equal(warnings.length, 0);
});

test('푼 구독은 더 받지 않고, 두 번 풀어도 다른 구독에 영향 없음, 한 콜백 오류가 다른 공간을 막지 않음', () => {
  const { ipc, stop, base } = fakePreload();
  const seen = [];
  const a = createTaskBridge(base, 'A'), b = createTaskBridge(base, 'B');
  const offA = a.onEvent(() => { seen.push('A'); throw new Error('화면 오류'); });
  const offB = b.onEvent(() => seen.push('B'));
  const errors = [];
  const before = globalThis.reportError;
  globalThis.reportError = (e) => errors.push(e.message);
  try {
    ipc.emit('codex:event', {}, { clientScope: 'A' });
    ipc.emit('codex:event', {}, { clientScope: 'B' });
    offA(); offA();
    ipc.emit('codex:event', {}, { clientScope: 'A' });
    ipc.emit('codex:event', {}, { clientScope: 'B' });
  } finally { globalThis.reportError = before; stop(); }
  assert.deepEqual(seen, ['A', 'B', 'B']);
  assert.deepEqual(errors, ['화면 오류']);
  assert.equal(ipc.listenerCount('codex:event'), 1);
  offB();
  assert.equal(ipc.listenerCount('codex:event'), 0);
  // 다 뗀 뒤 다시 구독하면 새로 건다.
  const offC = createTaskBridge(base, 'C').onEvent(() => seen.push('C'));
  ipc.emit('codex:event', {}, { clientScope: 'C' });
  assert.equal(seen.at(-1), 'C');
  assert.equal(ipc.listenerCount('codex:event'), 1);
  offC();
});

test('여러 base(설치판·웹 브리지)는 따로 묶인다', () => {
  const p1 = fakePreload(), p2 = fakePreload();
  const off1 = createTaskBridge(p1.base, 'X').onState(() => {});
  const off2 = createTaskBridge(p2.base, 'X').onState(() => {});
  assert.equal(p1.ipc.listenerCount('codex:state'), 1);
  assert.equal(p2.ipc.listenerCount('codex:state'), 1);
  off1(); off2(); p1.stop(); p2.stop();
  assert.equal(p1.ipc.listenerCount('codex:state') + p2.ipc.listenerCount('codex:state'), 0);
});

// 12-01: 작업 공간마다 따로 묻던 연결 확인·모델 목록·계정 — 같은 base면 진행 중인 요청 하나를 같이 쓰고 몇 초만 다시 쓴다.
test('작업 공간 8개가 한꺼번에 물어도 status·models·account는 한 번씩만 부르고, 값이 바뀔 일이 있으면 다시 묻는다', async () => {
  const calls = { status: 0, models: 0, account: 0, login: 0 };
  const state = { loggedIn: true };
  const base = {
    status: async () => { calls.status += 1; return { server: true, installed: true, login: { loggedIn: state.loggedIn } }; },
    models: async () => { calls.models += 1; return { data: [{ model: 'm' }] }; },
    account: async payload => { calls.account += 1; return { payload }; },
    login: async () => { calls.login += 1; state.loggedIn = true; return { ok: true }; },
  };
  const bridges = Array.from({ length: 8 }, (_, i) => createTaskBridge(base, `ws-${i}`));
  const results = await Promise.all(bridges.flatMap(b => [b.status(), b.models(), b.account()]));
  assert.deepEqual(calls, { status: 1, models: 1, account: 1, login: 0 }, '한꺼번에 물으면 한 번씩');
  assert.equal(results[0].login.loggedIn, true);
  assert.equal(results[3], results[0], '같은 응답을 같이 쓴다');
  await bridges[3].status({ recent: true }); await bridges[5].models({ recent: true });
  assert.deepEqual(calls, { status: 1, models: 1, account: 1, login: 0 }, '보이기만 하는 읽기(recent)는 몇 초 안에 저장한 값');
  await bridges[4].status();
  assert.equal(calls.status, 2, '판단에 쓰는 읽기는 늘 새로 묻는다');
  // 넘겨 준 값이 있으면(작업 공간마다 다른 요청) 같이 쓰지 않는다.
  const own = await bridges[2].account({ detail: 1 });
  assert.deepEqual(own.payload, { detail: 1, clientScope: 'ws-2' });
  assert.equal(calls.account, 2);
  // 로그인(값이 바뀌는 일) 뒤에는 다시 묻는다.
  await bridges[0].login();
  await Promise.all(bridges.map(b => b.status({ recent: true })));
  assert.equal(calls.status, 3, '로그인 뒤 한 번 더');
  // 로그인 안 된 상태는 곧 바뀔 값이라 저장하지 않는다(로그인 기다리며 다시 볼 때 매번 새 값).
  state.loggedIn = false;
  invalidateSharedBridgeReads();
  assert.equal((await bridges[0].status({ recent: true })).login.loggedIn, false);
  state.loggedIn = true;
  assert.equal((await bridges[1].status({ recent: true })).login.loggedIn, true, '로그인 안 됨은 다시 쓰지 않음');
  assert.equal(calls.status, 5);
});

test('실패한 연결 확인은 저장하지 않고, 함수가 바뀌면(검사용 가짜 교체) 새로 부른다', async () => {
  let fail = true, n = 0;
  const base = { status: async () => { n += 1; if (fail) throw new Error('끊김'); return { server: true, login: { loggedIn: true } }; } };
  const a = createTaskBridge(base, 'A'), b = createTaskBridge(base, 'B');
  const settled = await Promise.allSettled([a.status(), b.status()]);
  assert.deepEqual(settled.map(r => r.status), ['rejected', 'rejected']);
  assert.equal(n, 1, '실패도 진행 중에는 하나로');
  fail = false;
  assert.equal((await a.status()).server, true);
  assert.equal(n, 2, '실패는 저장하지 않음');
  base.status = async () => ({ server: true, login: { loggedIn: true }, swapped: true });
  assert.equal((await b.status()).swapped, true);
});

// 12-01: 저장용 복제 — structuredClone과 같은 값이되 그림 문자열은 다시 만들지 않는다.
test('저장용 복제는 structuredClone과 같은 값을 만들고, 나중에 바꾼 값이 저장에 섞이지 않는다', async () => {
  const shared = { x: 1 };
  const tab = { id: 't', data: 'data:image/png;base64,' + 'A'.repeat(1000), none: undefined, nil: null, list: [1, , { deep: [true, 2n] }], when: new Date(5), map: new Map([[1, { a: 1 }]]), bytes: new Uint8Array([1, 2]), a: shared, b: shared };
  tab.self = tab;
  const copy = cloneTaskSnapshot({ key: 'workspace', tabs: [tab] });
  assert.deepStrictEqual(copy, structuredClone({ key: 'workspace', tabs: [tab] }));
  assert.notEqual(copy.tabs[0], tab); assert.notEqual(copy.tabs[0].list[2], tab.list[2]); assert.notEqual(copy.tabs[0].when, tab.when);
  assert.equal(copy.tabs[0].self, copy.tabs[0], '자기 참조 유지'); assert.equal(copy.tabs[0].a, copy.tabs[0].b, '같은 객체는 한 번만');
  assert.equal(1 in copy.tabs[0].list, false, '빈 칸 유지'); assert.equal('none' in copy.tabs[0], true);
  assert.throws(() => cloneTaskSnapshot({ fn() {} }), { name: 'DataCloneError' });
  // 늦게 열리는 저장소: 뜬 뒤에 바뀐 값은 이번 저장에 들어가지 않는다.
  const live = { id: 't', input: '처음', generated: [{ id: 'g', data: 'x' }] };
  const put = []; let open;
  const opened = new Promise(resolve => { open = resolve; });
  const persistence = createTaskPersistence({ capture() {}, snapshot: () => ({ key: 'workspace', tabs: [live] }), warn: error => assert.fail(error.message),
    store: { put: async value => { await opened; put.push(JSON.stringify(value)); } } });
  const saved = persistence.checkpoint();
  live.input = '나중'; live.generated.push({ id: 'late' });
  open(); await saved;
  assert.equal(put[0], JSON.stringify({ key: 'workspace', tabs: [{ id: 't', input: '처음', generated: [{ id: 'g', data: 'x' }] }] }));
});
