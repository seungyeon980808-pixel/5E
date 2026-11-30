// 구독자 하나가 던져도(깨진 객체 하나를 그리다 실패 등) 뒤 구독자(자동 저장 포함)는 돌아야 한다.
// 던진 오류는 삼키지 않는다 — 불러오기(applyLoaded)가 그 오류를 받아 이전 문서로 되돌리기 때문이다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'js', 'store.js')).href);

function quietConsole(t) {
  const logged = [];
  t.mock.method(console, 'error', (...args) => { logged.push(args); });
  return logged;
}

test('깨진 객체를 그리다 던진 구독자 뒤에도 자동 저장 구독자가 돈다', async t => {
  const { createStore } = await load();
  const logged = quietConsole(t);
  const store = createStore({ objects: [{ id: 'ok', type: 'rect' }] });
  const calls = [];
  store.subscribe(s => { calls.push('render'); for (const o of s.objects) if (!o.type) throw new Error(`깨진 객체 ${o.id}`); });
  store.subscribe((s, change) => { calls.push(`autosave:${s.objects.length}:${change ?? ''}`); });

  store.update(s => { s.objects.push({ id: 'fine', type: 'line' }); });
  assert.deepEqual(calls, ['render', 'autosave:2:']);

  calls.length = 0;
  assert.throws(() => store.update(s => { s.objects.push({ id: 'broken' }); }, 'tag'), /깨진 객체 broken/);
  assert.deepEqual(calls, ['render', 'autosave:3:tag'], '던진 구독자 뒤의 구독자도 불렸다');
  assert.equal(logged.length, 1, '오류를 console.error로 남긴다');
  assert.match(String(logged[0].at(-1)?.message), /깨진 객체 broken/);

  calls.length = 0;
  store.update(s => { s.objects.pop(); });
  assert.deepEqual(calls, ['render', 'autosave:2:'], '그 뒤 변경은 평소대로');
});

test('여러 구독자가 던지면 모두 남기고 첫 오류를 다시 던진다', async t => {
  const { createStore } = await load();
  const logged = quietConsole(t);
  const store = createStore({});
  let last = 0;
  store.subscribe(() => { throw new Error('first'); });
  store.subscribe(() => { throw new Error('second'); });
  store.subscribe(() => { last += 1; });
  assert.throws(() => store.update(() => {}), /first/);
  assert.equal(last, 1);
  assert.equal(logged.length, 2);
});

test('구독 해제와 페이지 문맥 판정은 그대로다', async () => {
  const { createStore } = await load();
  const page = { id: 'p1' };
  const store = createStore({ activePageId: 'p1', pages: [page] });
  let count = 0;
  const off = store.subscribe(() => { count += 1; });
  const context = store.capturePageContext();
  store.update(() => {});
  assert.equal(count, 1);
  assert.equal(store.isPageContextCurrent(context), true);
  off();
  store.update(s => { s.activePageId = 'p2'; });
  assert.equal(count, 1);
  assert.equal(store.isPageContextCurrent(context), false);
});
