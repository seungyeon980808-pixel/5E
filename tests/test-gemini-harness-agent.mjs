// 12-09 야간: Gemini 하네스 에이전트 — 빈 하위 object 스키마, 도구 응답 시간 제한, 스레드 상한.
import test from 'node:test';
import assert from 'node:assert/strict';
const map = new Map([['5e.ai.geminiApiKey', 'test-key-1234567890']]);
globalThis.localStorage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
const { createGeminiHarnessAgent, toFunctionDeclarations, GEMINI_HARNESS_THREAD_LIMIT } = await import('../js/gemini-harness-agent.js');

const planTool = { name: 'set_plan', description: '설계표', inputSchema: { type: 'object', properties: { difficulty: { type: 'object', additionalProperties: { type: 'integer' }, description: '난이도 분포' } } } };
const reply = (parts) => ({ ok: true, json: async () => ({ candidates: [{ content: { parts } }] }) });
const waitFor = (agent, pred) => new Promise((resolve) => { const off = agent.onEvent((e) => { if (pred(e)) { off(); resolve(e); } }); });

test('속성 없는 하위 object는 JSON 문자열 칸으로 보내고, 도구 인자는 객체로 되살린다', async () => {
  const decl = toFunctionDeclarations([planTool]);
  assert.equal(decl[0].parameters.properties.difficulty.type, 'string');
  const bodies = [];
  const fetchImpl = async (url, init) => {
    bodies.push(JSON.parse(init.body));
    return bodies.length === 1
      ? reply([{ functionCall: { name: 'set_plan', args: { difficulty: '{"상":2,"중":3}' } } }])
      : reply([{ text: '끝' }]);
  };
  const agent = createGeminiHarnessAgent({ fetchImpl });
  const toolEv = waitFor(agent, (e) => e.kind === 'tool');
  await agent.call({ action: 'start', conversation: 'c1', text: '설계표 잡아', tools: [planTool] });
  const ev = await toolEv;
  assert.deepEqual(ev.arguments, { difficulty: { 상: 2, 중: 3 } });
  const done = waitFor(agent, (e) => e.kind === 'done');
  await agent.call({ action: 'tool-reply', conversation: 'c1', callId: ev.callId, ok: true, result: { ok: true } });
  assert.equal((await done).status, 'completed');
});

test('도구 결과가 오지 않으면 시간 제한 뒤 실패로 돌려주고 대화를 끝낸다', async () => {
  let n = 0;
  const fetchImpl = async (url, init) => {
    n++;
    if (n === 1) return reply([{ functionCall: { name: 'read_exam', args: {} } }]);
    const last = JSON.parse(init.body).contents.at(-1);
    assert.match(last.parts[0].functionResponse.response.error, /제때/);
    return reply([{ text: '도구가 안 돼서 멈춥니다' }]);
  };
  const agent = createGeminiHarnessAgent({ fetchImpl, toolReplyMs: 20 });
  const done = waitFor(agent, (e) => e.kind === 'done');
  await agent.call({ action: 'start', conversation: 'c2', text: '읽어', tools: [{ name: 'read_exam', inputSchema: { type: 'object', properties: {} } }] });
  assert.equal((await done).status, 'completed');
  assert.equal(n, 2);
});

test('스레드는 최근 것만 남긴다', async () => {
  const agent = createGeminiHarnessAgent({ fetchImpl: async () => reply([{ text: 'ok' }]) });
  let first = null;
  for (let i = 0; i < GEMINI_HARNESS_THREAD_LIMIT + 1; i++) {
    const done = waitFor(agent, (e) => e.kind === 'done');
    const r = await agent.call({ action: 'start', conversation: `t${i}`, text: 'hi' });
    first ||= r.threadId;
    await done;
  }
  const done = waitFor(agent, (e) => e.kind === 'done');
  const again = await agent.call({ action: 'start', conversation: 'again', text: 'hi', threadId: first });
  await done;
  assert.equal(again.fresh, true, '가장 오래된 스레드는 지워져 새로 시작');
});
