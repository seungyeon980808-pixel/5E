// 12-14: 하네스가 명시한 모델·노력을 그대로 쓰는지(기본 모델로 몰래 바꾸지 않는지) 본다.
// - 출제(author): request의 model·effort로만 돌리고 meta에 그 모델을 남긴다.
// - 한 차례(turn, 풀이 검사): Codex 목록 정확 일치, Claude opus·sonnet(Claude Code·API), agy:<모델>.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window ??= globalThis;
const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
const { createModelTurn, modelProvider, catalogSelection, claudeEffort, agentTurn } = await import('../js/harness-model-turn.js');
const { createAuthoringHarness } = await import('../js/exampool-authoring-harness.js');
const { newQuestion } = await import('../assets/exampool/sheet/model.js');

const row = (model, efforts = ['low', 'medium', 'high', 'xhigh'], extra = {}) => ({ model, supportedReasoningEfforts: efforts.map(reasoningEffort => ({ reasoningEffort })), defaultReasoningEffort: 'medium', serviceTiers: [], ...extra });
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

// 하네스 에이전트 계약을 흉내 낸다: start → 조각(delta) → done. 마지막 start 요청과 부른 동작을 기록한다.
function fakeAgent({ chunks = ['{"answer":', '3}'], warning = null, status = 'completed', startError = null } = {}) {
  const subs = new Set(), calls = [];
  const emit = e => setTimeout(() => { for (const cb of [...subs]) cb(e); }, 0);
  return {
    calls,
    onEvent: cb => { subs.add(cb); return () => subs.delete(cb); },
    call: async payload => {
      calls.push(payload);
      if (payload.action !== 'start') return { ok: true };
      if (startError) throw startError;
      const turnId = 'turn-' + calls.length, conversation = payload.conversation;
      emit({ conversation, turnId: 'someone-else', kind: 'delta', text: '남의 차례' });
      if (warning) emit({ conversation, turnId, kind: 'warning', message: warning });
      for (const text of chunks) emit({ conversation, turnId, kind: 'delta', text });
      emit({ conversation, turnId, kind: 'done', status, ...(status === 'completed' ? {} : { error: 'Claude Code가 로그인돼 있지 않아요.', code: 'CLAUDE_LOGIN' }) });
      return { turnId };
    },
  };
}
const flush = () => new Promise(r => setTimeout(r, 5));

test('모델 이름으로 공급자를 정한다', () => {
  assert.equal(modelProvider('opus'), 'claude');
  assert.equal(modelProvider('sonnet'), 'claude');
  assert.equal(modelProvider('agy:gemini-4-neon-high'), 'antigravity');
  assert.equal(modelProvider('gemini-3.8-flash'), 'gemini');
  assert.equal(modelProvider('gpt-6.1-sol'), 'codex');
  assert.equal(modelProvider('default'), null);
  assert.equal(modelProvider(''), null);
});

test('Codex 목록 고르기: 같은 계열 다른 모델로 바꾸지 않고, 고른 노력을 그대로 쓴다', () => {
  const catalog = { data: [row('gpt-6.1-sol'), row('gpt-6-luna', ['low', 'medium'])] };
  assert.deepEqual(catalogSelection(catalog, 'gpt-6.1-sol', 'xhigh'), { model: 'gpt-6.1-sol', effort: 'xhigh', serviceTier: null });
  assert.throws(() => catalogSelection(catalog, 'gpt-6-sol', 'high'), e => e.code === 'PROFILE_UNAVAILABLE', '목록에 없으면 계열 대체 없이 실패');
  assert.throws(() => catalogSelection(catalog, 'gpt-6-luna', 'xhigh'), e => e.code === 'PROFILE_UNAVAILABLE', '받지 않는 노력은 기본값으로 바꾸지 않는다');
  assert.equal(catalogSelection(catalog, 'gpt-6-luna').effort, 'medium', '노력을 주지 않으면 그 모델의 기본값');
  const textOnly = { data: [row('gpt-6-luna', ['medium'], { inputModalities: ['text'] })] };
  assert.throws(() => catalogSelection(textOnly, 'gpt-6-luna', 'medium', { withImages: true }), e => e.code === 'PROFILE_UNAVAILABLE');
});

test('Claude 노력: xhigh는 max, 모르는 값은 실패', () => {
  assert.equal(claudeEffort('xhigh'), 'max');
  assert.equal(claudeEffort('high'), 'high');
  assert.equal(claudeEffort(undefined), undefined);
  assert.throws(() => claudeEffort('minimal'), e => e.code === 'PROFILE_UNAVAILABLE');
});

test('Codex 명시 모델: 전역 대화가 Gemini여도 감싸지 않은 연결로 그 모델·노력을 보낸다', async () => {
  store.set('5e.ai.geminiApiKey', 'g'.repeat(20)); store.set('5e.ai.textProvider', 'gemini');
  const raw = { send: async () => ({}), status: async () => ({ login: { loggedIn: true } }), models: async () => ({ data: [row('gpt-6.1-sol'), row('gpt-6-luna')] }) };
  const sent = [];
  const runner = createModelTurn({ desktop: () => raw, runTurn: async (bridge, payload) => { sent.push(payload); return '답'; } });
  const out = await runner.run({ model: 'gpt-6-luna', effort: 'high', text: '풀어', attachments: [{ data: PNG }], scope: 'solve:gpt-6-luna:1' });
  assert.deepEqual({ model: sent[0].model, effort: sent[0].effort, files: sent[0].attachments.length }, { model: 'gpt-6-luna', effort: 'high', files: 1 });
  assert.deepEqual({ text: out.text, model: out.model, effort: out.effort, provider: out.provider }, { text: '답', model: 'gpt-6-luna', effort: 'high', provider: 'codex' });
  await assert.rejects(runner.run({ model: 'gpt-6-sol', effort: 'high', text: '풀어' }), e => e.code === 'PROFILE_UNAVAILABLE' && sent.length === 1);
  store.clear();
});

test('Claude Code(설치판): opus·sonnet과 노력을 넘기고, 남의 차례 조각은 섞지 않는다', async () => {
  const agent = fakeAgent();
  globalThis.window.fiveEDesktop = { claudeAgent: agent };
  try {
    const runner = createModelTurn({ runTurn: async () => { throw Error('Codex로 가면 안 됨'); }, claudeMode: () => 'code' });
    for (const model of ['opus', 'sonnet']) {
      const out = await runner.run({ model, effort: 'xhigh', text: '풀어', attachments: [{ data: PNG }] });
      const start = agent.calls.filter(c => c.action === 'start').at(-1);
      assert.equal(start.claudeModel, model);
      assert.equal(start.claudeEffort, 'max');
      assert.deepEqual(start.images, [PNG]);
      assert.deepEqual(start.tools.map(t=>t.name), ['read_request']);
      assert.deepEqual({ text: out.text, model: out.model, effort: out.effort, provider: out.provider }, { text: '{"answer":3}', model, effort: 'max', provider: 'claude' });
    }
    await flush();
    assert.ok(agent.calls.some(c => c.action === 'forget'), '끝난 차례의 대화는 잊는다');
    const starts = agent.calls.filter(c => c.action === 'start');
    assert.notEqual(starts[0].conversation, starts[1].conversation, '차례마다 새 대화');
  } finally { delete globalThis.window.fiveEDesktop; }
});

test('Claude Code가 다른 모델로 연결됐다고 알리면 결과를 쓰지 않는다', async () => {
  const agent = fakeAgent({ warning: '요청한 모델(claude-opus-5-5) 대신 claude-sonnet-5-5로 연결됐어요.' });
  globalThis.window.fiveEDesktop = { claudeAgent: agent };
  try {
    const runner = createModelTurn({ runTurn: async () => '', claudeMode: () => 'code' });
    await assert.rejects(runner.run({ model: 'opus', text: '풀어' }), e => e.code === 'MODEL_MISMATCH' && e.provider === 'claude');
    await flush();
    assert.ok(agent.calls.some(c => c.action === 'interrupt'));
  } finally { delete globalThis.window.fiveEDesktop; }
});

test('Claude 실패의 코드·문구를 그대로 돌려준다(Codex 로그인 안내로 바꾸지 않음)', async () => {
  globalThis.window.fiveEDesktop = { claudeAgent: fakeAgent({ status: 'failed' }) };
  try {
    const runner = createModelTurn({ runTurn: async () => '', claudeMode: () => 'code' });
    await assert.rejects(runner.run({ model: 'sonnet', text: '풀어' }), e => e.code === 'CLAUDE_LOGIN' && e.provider === 'claude');
  } finally { delete globalThis.window.fiveEDesktop; }
});

test('Claude API: 요청한 모델 ID로 부르고, 응답 모델이 다르면 실패한다', async () => {
  store.set('5e.ai.claudeApiKey', 'k'.repeat(20));
  let body = null, answerModel = 'claude-sonnet-5-5';
  const fetchImpl = async (url, init) => { body = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ model: answerModel, stop_reason: 'end_turn', content: [{ type: 'text', text: '정답 ③' }] }) }; };
  const runner = createModelTurn({ runTurn: async () => '', claudeMode: () => 'api', fetchImpl });
  const out = await runner.run({ model: 'sonnet', effort: 'high', text: '풀어', attachments: [{ data: PNG }] });
  assert.equal(body.model, 'claude-sonnet-5-5');
  assert.equal(body.messages[0].content[1].type, 'image');
  assert.deepEqual({ text: out.text, model: out.model, provider: out.provider }, { text: '정답 ③', model: 'sonnet', provider: 'claude' });
  answerModel = 'claude-haiku-5-5';
  await assert.rejects(runner.run({ model: 'sonnet', text: '풀어' }), e => e.code === 'MODEL_MISMATCH');
  store.clear();
  await assert.rejects(runner.run({ model: 'opus', text: '풀어' }), e => e.code === 'CLAUDE_API_AUTH');
});

test('Antigravity: agy: 뒤의 모델 ID를 넘기고, 그림이 있으면 바꾸지 않고 실패한다', async () => {
  const agent = fakeAgent({ chunks: ['풀이 끝'] });
  globalThis.window.fiveEDesktop = { antigravityAgent: agent };
  try {
    const runner = createModelTurn({ runTurn: async () => '' });
    const out = await runner.run({ model: 'agy:gemini-4-neon-high', effort: 'high', text: '풀어' });
    assert.equal(agent.calls.find(c => c.action === 'start').antigravityModel, 'gemini-4-neon-high');
    assert.deepEqual({ text: out.text, model: out.model, provider: out.provider }, { text: '풀이 끝', model: 'agy:gemini-4-neon-high', provider: 'antigravity' });
    await assert.rejects(runner.run({ model: 'agy:gemini-4-neon-high', text: '풀어', attachments: [{ data: PNG }] }), e => e.code === 'PROFILE_UNAVAILABLE');
    assert.equal(agent.calls.filter(c => c.action === 'start').length, 1, '그림이 있으면 보내지 않는다');
  } finally { delete globalThis.window.fiveEDesktop; }
  await assert.rejects(createModelTurn({ runTurn: async () => '' }).run({ model: 'agy:x', text: '풀어' }), e => e.code === 'ANTIGRAVITY_DESKTOP_ONLY');
});

test('취소하면 중단을 보내고 취소로 끝난다', async () => {
  const subs = new Set(), calls = [];
  const agent = { onEvent: cb => { subs.add(cb); return () => subs.delete(cb); }, call: async p => { calls.push(p); return p.action === 'start' ? { turnId: 't1' } : { ok: true }; } };
  const controller = new AbortController();
  const pending = agentTurn(agent, { action: 'start', text: '풀어' }, { signal: controller.signal });
  await flush(); controller.abort();
  await assert.rejects(pending, e => e.cancelled === true);
  await flush();
  assert.ok(calls.some(c => c.action === 'interrupt'));
  assert.ok(!calls.some(c => c.action === 'forget'), '일하는 중인 대화는 잊지 않는다');
});

test('출제(author): 명시 모델·노력으로만 돌리고 meta에 남긴다 — 기본 연결은 쓰지 않는다', async () => {
  const runs = [];
  const modelTurn = { run: async args => { runs.push(args); return { text: JSON.stringify({ reply: '초안' }), model: args.model, effort: 'max', provider: 'claude' }; } };
  const harness = createAuthoringHarness({ base: () => { throw Error('기본 연결을 쓰면 안 됨'); }, evidence: async () => ({ available: true, results: [] }), modelTurn });
  const packet = { question: newQuestion('1'), figures: [{ label: '그림 1', data: PNG }], figureCount: 1 };
  const out = await harness.request(packet, { model: 'opus', effort: 'xhigh' });
  assert.equal(runs.length, 1);
  assert.deepEqual({ model: runs[0].model, effort: runs[0].effort, files: runs[0].attachments.length }, { model: 'opus', effort: 'xhigh', files: 1 });
  assert.match(runs[0].scope, /^exampool:/);
  assert.equal(out.response.reply, '초안');
  assert.deepEqual({ model: out.meta.model, effort: out.meta.effort, explicit: out.meta.explicit, provider: out.meta.provider, figuresSeen: out.meta.figuresSeen }, { model: 'opus', effort: 'max', explicit: true, provider: 'claude', figuresSeen: true });
});

test('출제(author): 명시 모델을 쓸 수 없으면 기본 모델로 가지 않고 그 실패를 돌려준다', async () => {
  let baseUsed = false;
  const modelTurn = { run: async () => { throw Object.assign(Error('Claude Code가 로그인돼 있지 않아요.'), { code: 'CLAUDE_LOGIN', provider: 'claude' }); } };
  const harness = createAuthoringHarness({ base: () => { baseUsed = true; return null; }, modelTurn });
  await assert.rejects(harness.request({ question: newQuestion('1'), figures: [], figureCount: 0 }, { model: 'sonnet', effort: 'high' }),
    e => e.code === 'CLAUDE_LOGIN' && /Claude Code/.test(e.message));
  assert.equal(baseUsed, false);
});

test('출제(author): 모델을 주지 않거나 default면 예전처럼 기본 연결을 쓴다', async () => {
  const seen = [];
  const base = () => ({ send: async () => ({}), interrupt: async () => {}, onEvent: () => () => {}, models: async () => [row('m')] });
  const modelTurn = { run: async () => { throw Error('명시 길로 가면 안 됨'); } };
  const harness = createAuthoringHarness({ base, modelTurn, turn: async (bridge, payload) => { seen.push(payload.model); return JSON.stringify({ reply: '기본' }); } });
  for (const model of [undefined, 'default']) {
    const out = await harness.request({ question: newQuestion('1'), figures: [], figureCount: 0 }, { model });
    assert.equal(out.meta.model, 'm');
    assert.equal(out.meta.explicit, undefined);
  }
  assert.deepEqual(seen, ['m', 'm']);
});
