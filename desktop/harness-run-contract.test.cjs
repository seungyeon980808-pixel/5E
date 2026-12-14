const test = require('node:test');
const assert = require('node:assert/strict');

// 가짜 연결: 시작하면 대화별 각본대로 끝낸다. 'hang'이면 멈춤 요청이 올 때까지 기다린다.
function fakeClient(script) {
  const listeners = new Map(), starts = [], interrupts = [];
  const emit = (conversation, event) => listeners.get(conversation)?.(event);
  return {
    starts, interrupts,
    listen(conversation, fn) { listeners.set(conversation, fn); return () => { if (listeners.get(conversation) === fn) listeners.delete(conversation); }; },
    async call(p) {
      if (p.action === 'start') {
        starts.push(p);
        const turnId = 't' + starts.length, status = script(p);
        if (status !== 'hang') setImmediate(() => emit(p.conversation, {kind: 'done', status, turnId, error: status === 'failed' ? '연결 끊김' : null}));
        return {turnId, threadId: 'th:' + p.conversation, toolsKey: 'k', fresh: true};
      }
      if (p.action === 'interrupt') {
        interrupts.push(p.conversation);
        setImmediate(() => emit(p.conversation, {kind: 'done', status: 'interrupted'}));
        return {ok: true};
      }
      return {ok: true};
    },
  };
}

async function setup({projectId = 'p1', ui = {}, script = () => 'completed', client} = {}) {
  const {createConversationAgent} = await import('../assets/harness/conversation-run.js');
  const mod = await import('../assets/harness/agent-run.js');
  const c = client || fakeClient(script);
  const work = {projectId, ui, sources: {}};
  const notes = [];
  const agent = createConversationAgent({
    work, client: c, toolsFor: () => ({}), toolsVersion: 'v', rulesFor: () => '', save() {},
    toolLabel: t => t, note: (k, v) => notes.push([k, v]),
  });
  const base = {agent, kind: 'exam', manual: !!ui.askSteps, revision: null, text: '문항 만들어', context: '상태', turn: {}, images: [], effort: 'medium', stage: 'draft', note: (k, v) => notes.push([k, v]), now: () => 0};
  return {work, agent, client: c, notes, mod, base};
}

async function runRanked(order, column, attempt) {
  const {ranked} = await import('../assets/harness/profiles.js');
  return ranked(order, column, attempt, () => {});
}
const newAct = (over = {}) => ({stopping: false, startedTool: false, steered: false, ...over});

test('고른 모델·엔진 세션·실제 전송 모델이 한 칸으로 일치한다', async () => {
  const s = await setup({script: p => p.conversation.endsWith(':gpt-a') ? 'failed' : 'completed'});
  const used = {model: 'default', engine: null}, act = newAct(), order = ['gpt-a', 'gpt-b'];
  const attempt = s.mod.createAgentAttempt({...s.base, order, act, used, isCurrent: () => true});
  const r = await runRanked(order, 0, attempt);
  assert.equal(r.status, 'completed');
  assert.deepEqual(s.client.starts.map(p => [p.conversation, p.models]), [['exam:p1:gpt-a', ['gpt-a']], ['exam:p1:gpt-b', ['gpt-b']]]);
  assert.equal(used.model, 'gpt-b');
  assert.equal(act.engine, used.engine);
  assert.deepEqual(s.notes.filter(([k]) => k === 'agent-stage').map(([, v]) => v.model), ['gpt-a', 'gpt-b']);
});

test('기본 연결은 모델 꼬리 없이 같은 세션을 이어 쓴다', async () => {
  const s = await setup();
  const used = {model: 'default', engine: null};
  const attempt = s.mod.createAgentAttempt({...s.base, order: ['default'], act: newAct(), used, isCurrent: () => true});
  await attempt('default', 0);
  await attempt('default', 0);
  assert.deepEqual(s.client.starts.map(p => [p.conversation, p.models, p.threadId]), [['exam:p1', ['default'], undefined], ['exam:p1', ['default'], 'th:exam:p1']]);
  assert.equal(s.mod.engineSuffix({model: 'default'}), '');
  assert.equal(s.mod.engineSuffix({manual: true, model: 'x', revision: 3}), ':choose:x:short-3');
});

test('도구가 시작됐거나 멈춘 차례는 실패해도 다른 모델로 넘기지 않는다', async () => {
  for (const flag of ['startedTool', 'steered', 'stopping']) {
    const s = await setup({script: () => 'failed'});
    const act = newAct(), order = ['gpt-a', 'gpt-b'];
    const attempt = s.mod.createAgentAttempt({...s.base, order, act, used: {}, isCurrent: () => true});
    act[flag] = true;
    if (flag === 'stopping') {
      await assert.rejects(attempt('gpt-a', 0), {cancelled: true});
      assert.equal(s.client.starts.length, 0);
      continue;
    }
    const r = await runRanked(order, 0, attempt);
    assert.equal(r.status, 'failed');
    assert.deepEqual(s.client.starts.map(p => p.models), [['gpt-a']], flag);
  }
});

test('다른 시험지로 옮겨 간 뒤에는 전송하지 않는다', async () => {
  const s = await setup();
  const attempt = s.mod.createAgentAttempt({...s.base, order: ['default'], act: newAct(), used: {}, isCurrent: () => false});
  await assert.rejects(attempt('default', 0), {cancelled: true});
  assert.equal(s.client.starts.length, 0);
});

test('단계 계획: 시험지·문항만 단계별 순서를 쓰고 승인된 초안은 draft 단계', async () => {
  const {planAgentStage} = await import('../assets/harness/agent-run.js');
  const stageFor = (_t, o) => o.discuss ? 'design' : o.draft ? 'draft' : 'analysis';
  const stageOrder = (chat, stage) => [stage, ...chat];
  const common = {text: '구상', chat: ['m'], stageFor, stageOrder};
  assert.deepEqual(planAgentStage({...common, workMode: 'exam', discussOnly: true}), {stage: 'design', order: ['design', 'm']});
  assert.deepEqual(planAgentStage({...common, workMode: 'chat'}), {stage: 'analysis', order: ['m']});
  assert.deepEqual(planAgentStage({...common, workMode: 'img'}), {stage: 'analysis', order: ['m']});
  assert.equal(planAgentStage({...common, workMode: 'q', confirmed: true, discussOnly: true}).stage, 'draft');
});

test('수동·자동 세션과 대화는 서로의 스레드를 쓰지 않는다', async () => {
  const client = fakeClient(() => 'completed');
  const auto = await setup({client, ui: {}}), manual = await setup({client, ui: {askSteps: true}}), other = await setup({client, projectId: 'p2'});
  for (const s of [auto, manual, other]) {
    const attempt = s.mod.createAgentAttempt({...s.base, order: ['default'], act: newAct(), used: {}, isCurrent: () => true});
    await attempt('default', 0);
  }
  assert.deepEqual(client.starts.map(p => p.conversation), ['exam:p1', 'exam:p1:choose', 'exam:p2']);
  assert.equal(auto.work.ui.agentThread?.threadId, 'th:exam:p1');
  assert.equal(manual.work.ui.agentThread, undefined);
  assert.equal(manual.work.ui['agentThread:choose']?.threadId, 'th:exam:p1:choose');
  assert.equal(other.work.ui.agentThread?.threadId, 'th:exam:p2');
});

test('수동 차례를 멈추면 그 세션만 멈추고 같은 세션으로 다시 보낼 수 있다', async () => {
  let hang = true;
  const client = fakeClient(p => p.conversation === 'exam:p1:choose' && hang ? 'hang' : 'completed');
  const manual = await setup({client, ui: {askSteps: true}}), auto = await setup({client, ui: {}});
  const used = {model: 'default', engine: null};
  const attempt = manual.mod.createAgentAttempt({...manual.base, order: ['default'], act: newAct(), used, isCurrent: () => true});
  const running = attempt('default', 0);
  await new Promise(r => setImmediate(r));
  // 자동 세션은 수동이 도는 동안에도 바로 보낼 수 있다.
  const autoAttempt = auto.mod.createAgentAttempt({...auto.base, order: ['default'], act: newAct(), used: {}, isCurrent: () => true});
  assert.equal((await autoAttempt('default', 0)).status, 'completed');
  await used.engine.interrupt();
  assert.equal((await running).status, 'interrupted');
  assert.deepEqual(client.interrupts, ['exam:p1:choose']);
  hang = false;
  const again = await manual.mod.createAgentAttempt({...manual.base, order: ['default'], act: newAct(), used, isCurrent: () => true})('default', 0);
  assert.equal(again.status, 'completed');
  const manualStarts = client.starts.filter(p => p.conversation === 'exam:p1:choose');
  assert.equal(manualStarts.length, 2);
  assert.equal(manualStarts[1].threadId, 'th:exam:p1:choose');
});

test('다시 시도는 늦어서 눌렀고 같은 대화이며 고친 것이 없을 때만', async () => {
  const {shouldRetryTurn} = await import('../assets/harness/agent-run.js');
  const base = {retry: true, sameWork: true, changes: 0, error: null, status: 'failed'};
  assert.equal(shouldRetryTurn(base), true);
  assert.equal(shouldRetryTurn({...base, status: 'interrupted'}), true);
  assert.equal(shouldRetryTurn({...base, status: undefined, error: new Error('x')}), true);
  assert.equal(shouldRetryTurn({...base, status: 'completed'}), false);
  assert.equal(shouldRetryTurn({...base, retry: false}), false);
  assert.equal(shouldRetryTurn({...base, sameWork: false}), false);
  assert.equal(shouldRetryTurn({...base, changes: 2}), false);
});
