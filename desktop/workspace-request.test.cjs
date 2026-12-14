const test = require('node:test');
const assert = require('node:assert/strict');
const { acquireRequest } = require('./workspace-request.cjs');
const options = { log() {}, release() { assert.fail('다른 요청 해제'); } };
test('실행 중인 칸은 중복 요청을 거절하고 다른 칸은 허용', async () => {
  const slots = new Map();
  const first = await acquireRequest(slots, 'a', options);
  await assert.rejects(acquireRequest(slots, 'a', options), /이전 AI/);
  assert.notEqual(await acquireRequest(slots, 'b', options), first);
  assert.equal(slots.get('a'), first);
});
test('취소 대기 중 다른 요청이 먼저 차지한 칸은 보호', async () => {
  const next = {};
  const slots = new Map([['a', { cancelled: true }]]);
  await assert.rejects(acquireRequest(slots, 'a', { ...options, wait: () => slots.set('a', next) }), /이전 AI/);
  assert.equal(slots.get('a'), next);
});
test('8초 후 취소된 소유자만 해제하고 재시도', async () => {
  const old = { cancelled: true, turnId: 't' };
  const slots = new Map([['a', old]]);
  let time = 0;
  const released = [];
  const next = await acquireRequest(slots, 'a', { ...options, now: () => time, wait: ms => time += ms, release: id => released.push(id) });
  assert.equal(time, 8000);
  assert.deepEqual(released, ['t']);
  assert.equal(old.done, true);
  assert.equal(slots.get('a'), next);
});
