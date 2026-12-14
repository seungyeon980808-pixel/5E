const test = require('node:test');
const assert = require('node:assert/strict');

test('모델 선택 중 중단과 재시도는 대화별로 분리된다', async () => {
  const { createAgentStartGate } = await import('../js/harness-agent-start.js');
  const slow = Promise.withResolvers();
  const gate = createAgentStartGate(([m]) => m === 'slow' ? slow.promise : m);
  const payload = {conversation:'A', models:['slow']};
  const first = gate.choose(payload);
  await assert.rejects(gate.choose(payload), {code:'HARNESS_TURN_ACTIVE'});
  assert.equal(gate.interrupt({conversation:'B'}), false);
  assert.equal(gate.interrupt(payload), true);
  await assert.rejects(first, {code:'HARNESS_INTERRUPTED'});
  assert.equal(await gate.choose({...payload, models:['next']}), 'next');
  slow.resolve('old');
  assert.equal(gate.interrupt(payload), false);
});

test('지난 시작 응답이 늦게 실패해도 새 차례와 리스너를 유지한다', async () => {
  const { createAgentEngine } = await import('../assets/harness/agent.js');
  const slow = Promise.withResolvers();
  let emit;
  const client = {
    listen(_, fn) { emit = fn; return () => { if (emit === fn) emit = null; }; },
    call(p) { return p.text === 'first' ? slow.promise : Promise.resolve({turnId:'new', threadId:'new'}); },
  };
  const engine = createAgentEngine({client, tools:{}});
  const first = engine.send('first');
  emit({kind:'done', status:'interrupted', turnId:'old'});
  const second = engine.send('second');
  slow.reject(Error('late'));
  assert.equal((await first).status,'interrupted');
  assert.equal(engine.busy,true);
  emit({kind:'done',status:'completed',turnId:'new'});
  assert.equal((await second).status,'completed');
  assert.equal(engine.thread.threadId,'new');
});
