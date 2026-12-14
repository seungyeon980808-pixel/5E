import assert from 'node:assert/strict';
import {createTurnQueue} from '../assets/harness/conversation-run.js';
import {
  flowOf, setFlow, permissionOf, nextFlow, initialFlow, canSetFlow, flowForSettings,
  needsManualChoice, routeTurn, targetExists, PERM_KEY,
} from '../assets/harness/model/turn-policy.js';

const tick = () => new Promise(r => setTimeout(r, 0));

// 모드
{
  const s = {};
  for (const v of ['direct', 'ask', 'manual']) { setFlow(s, v); assert.equal(flowOf(s), v); }
  setFlow(s, '엉뚱'); assert.equal(flowOf(s), 'ask');
  assert.equal(permissionOf({askSteps: true}), 'ask');
  assert.equal(permissionOf({permission: 'direct'}), 'direct');
  assert.equal(nextFlow('direct'), 'ask'); assert.equal(nextFlow('manual'), 'direct');
  const st = v => ({getItem: k => k === PERM_KEY ? v : null});
  assert.equal(initialFlow(st('manual')), 'manual');
  assert.equal(initialFlow(st('x')), 'ask');
  assert.equal(initialFlow({getItem() { throw new Error('x'); }}), 'ask');
  assert.equal(flowForSettings({}, {home: true, storage: st('direct')}), 'direct');
  assert.equal(flowForSettings({permission: 'ask'}, {home: true, storage: st('direct')}), 'ask');
  assert.equal(canSetFlow('ask', {}), true);
  for (const k of ['busy', 'drafting', 'agentActive', 'choosing']) assert.equal(canSetFlow('ask', {[k]: true}), false);
  assert.equal(canSetFlow('bad', {}), false);
}

// 선택 모드 판단
{
  const base = {askSteps: true, mode: 'exam', hasUserMessage: false, wantsApply: false};
  assert.equal(needsManualChoice(base), true);
  assert.equal(needsManualChoice({...base, askSteps: false}), false);
  assert.equal(needsManualChoice({...base, busy: true}), false);
  assert.equal(needsManualChoice({...base, answering: true}), false);
  assert.equal(needsManualChoice({...base, target: 'q1'}), false);
  assert.equal(needsManualChoice({...base, mode: 'chat'}), false);
  assert.equal(needsManualChoice({...base, discussOnly: true, wantsDraft: true}), false);
  assert.equal(needsManualChoice({...base, hasUserMessage: true}), false);
  assert.equal(needsManualChoice({...base, hasUserMessage: true, wantsDraft: true}), true);
}

// 라우팅
{
  const run = {sub: 'q1'};
  assert.equal(routeTurn({busy: 0, hasImages: false, agentOn: true}), 'send');
  assert.equal(routeTurn({busy: 1, hasImages: true}), 'reject-images');
  assert.equal(routeTurn({busy: 0, hasImages: true, agentOn: false, target: 'q1'}), 'reject-legacy-images');
  assert.equal(routeTurn({busy: 1, busyMode: 'queue', agentOn: true}), 'queue');
  assert.equal(routeTurn({busy: 1, agentOn: true, target: 'q1', run}), 'steer');
  assert.equal(routeTurn({busy: 1, agentOn: true, target: 'q2', run}), 'ignore');
  assert.equal(routeTurn({busy: 1, agentOn: false, target: 'q1', run}), 'ignore');
  assert.equal(routeTurn({busy: 1, agentOn: true, target: 'q1', run: null}), 'ignore');
  assert.equal(targetExists(null, []), true);
  assert.equal(targetExists('q1', [{id: 'q1'}]), true);
  assert.equal(targetExists('q9', [{id: 'q1'}]), false);
}

// 대기열: 지워진 문항은 버리고 다음 말로 계속
{
  const sent = [], dropped = [];
  let live = new Set(['q1', 'q2']);
  const q = createTurnQueue({send: async (t, x) => { sent.push([t, x]); }, valid: t => !t || live.has(t), onDrop: i => dropped.push(i.target)});
  q.begin();
  q.enqueue('q1', 'a'); q.enqueue('q2', 'b'); q.enqueue(null, 'c');
  live.delete('q1');
  q.end(); await tick(); await tick();
  assert.deepEqual(sent, [['q2', 'b'], [null, 'c']]);
  assert.deepEqual(dropped, ['q1']);
  assert.equal(q.waiting, 0);
}

// 대기열: send가 begin 없이 일찍 끝나거나 던져도 멈추지 않는다
{
  const sent = [], errs = [];
  const q = createTurnQueue({send: async (t, x) => { sent.push(x); if (x === 'a') throw new Error('실패'); }, onError: e => errs.push(e.message)});
  q.begin(); q.enqueue('q1', 'a'); q.enqueue('q1', 'b'); q.enqueue('q1', 'c');
  q.end();
  for (let i = 0; i < 6; i++) await tick();
  assert.deepEqual(sent, ['a', 'b', 'c']);
  assert.deepEqual(errs, ['실패']);
  const sync = createTurnQueue({send: () => { throw new Error('동기'); }, onError: () => {}});
  sync.begin(); sync.enqueue(null, 'x'); sync.enqueue(null, 'y'); sync.end();
  await tick(); await tick();
  assert.equal(sync.waiting, 0);
}

// 대기열: send가 begin/end를 하면 순서대로 하나씩
{
  const order = [];
  let q;
  q = createTurnQueue({send: async (t, x) => { q.begin(); order.push('s' + x); await tick(); order.push('e' + x); q.end(); }});
  q.begin(); q.enqueue(null, '1'); q.enqueue(null, '2'); q.end();
  for (let i = 0; i < 10; i++) await tick();
  assert.deepEqual(order, ['s1', 'e1', 's2', 'e2']);
  assert.equal(q.busy, 0);
}

// dropTarget·clear·busy 하한
{
  const sent = [];
  const q = createTurnQueue({send: async (t, x) => { sent.push(x); }});
  q.begin(); q.enqueue('q1', 'a'); q.enqueue('q2', 'b'); q.enqueue('q1', 'c');
  assert.equal(q.dropTarget('q1'), 2); assert.equal(q.waiting, 1);
  assert.equal(q.clear(), 1);
  q.end(); q.end(); await tick();
  assert.equal(q.busy, 0); assert.deepEqual(sent, []);
  q.begin(); assert.equal(q.busy, 1);
}

console.log('turn-policy ok');
