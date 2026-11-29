// 웹 AI 다리가 설치판과 같은 일(대화·분석·그림·글 읽기·근거·진행 신호)을 하는지 확인한다.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Session } = require('./session.cjs');
const { createServer } = require('./server.cjs');
const { DesktopBridge } = require('./desktop-bridge.cjs');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=';
class Fake extends EventEmitter {
  constructor() { super(); this.directory = '/nonexistent-5e-test'; this.calls = []; this.signedIn = true; this.threads = 0; this.turns = 0; }
  async init() {}
  async rpc(method, params) {
    this.calls.push({ method, params });
    if (method === 'account/read') return { account: this.signedIn ? { type: 'chatgpt' } : null };
    if (method === 'model/list') return { data: [
      { model: 'gpt-6.1-sol', isDefault: true, defaultReasoningEffort: 'medium', supportedReasoningEfforts: [{ reasoningEffort: 'medium' }], serviceTiers: ['priority'] },
      { model: 'gpt-6-luna', supportedReasoningEfforts: [{ reasoningEffort: 'medium' }], serviceTiers: ['priority'] }] };
    if (method === 'thread/start') return { thread: { id: `thread-${++this.threads}` } };
    if (method === 'turn/start') return { turn: { id: `codex-turn-${++this.turns}` } };
    return {};
  }
  notify(method, params) { this.emit('notification', { method, params }); }
  close() { this.dead = true; }
}
const directStub = (overrides = {}) => ({ calls: [], precheck() {}, async generate(args) { this.calls.push(['generate', args]); return overrides.generate ? overrides.generate(args) : { imageDataUrl: PNG }; },
  async readText(args) { this.calls.push(['readText', args]); return { text: '{"labels":["A"]}' }; } });
async function until(fn) { for (let i = 0; i < 200; i++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 5)); } assert.fail('Timeout'); }
function setup(t, options = {}) {
  const runtime = new Fake();
  const session = new Session(runtime);
  session.bridge.close();
  session.bridge = new DesktopBridge(session, { directClient: null, evidence: null, ...options });
  t.after(() => session.close());
  return { runtime, session, bridge: session.bridge };
}
const turnStarts = runtime => runtime.calls.filter(call => call.method === 'turn/start');

test('status reports what this server can do so the app can enable the same features as the desktop app', async t => {
  const { bridge } = setup(t);
  const status = await bridge.call('status', { clientScope: '' });
  assert.equal(status.login.loggedIn, true);
  for (const key of ['chat', 'scene', 'image', 'readText', 'progress', 'conversation', 'logout']) assert.equal(status.capabilities[key], true, key);
  assert.equal(status.capabilities.examEvidence, false);
  assert.equal(status.capabilities.maxAttachments, 16);
});

test('chat turns keep one conversation per workspace, forward streaming events and run without tools', async t => {
  const { runtime, bridge } = setup(t);
  const first = await bridge.call('send', { clientScope: 'chat', text: '안녕', model: 'gpt-6.1-sol', effort: 'medium' });
  assert.equal(first.purpose, 'chat');
  assert.equal(first.conversationId, 'thread-1');
  await until(() => turnStarts(runtime).length === 1);
  const thread = runtime.calls.find(call => call.method === 'thread/start').params;
  assert.deepEqual(thread.environments, []); assert.deepEqual(thread.selectedCapabilityRoots, []);
  assert.equal(thread.serviceName, '5e-chat');
  runtime.notify('item/agentMessage/delta', { threadId: 'thread-1', turnId: 'codex-turn-1', delta: '안' });
  runtime.notify('item/completed', { threadId: 'thread-1', turnId: 'codex-turn-1', item: { type: 'agentMessage', text: '안녕하세요' } });
  runtime.notify('turn/completed', { threadId: 'thread-1', turn: { id: 'codex-turn-1', status: 'completed' } });
  const events = await bridge.call('events', { clientScope: 'chat', cursor: 0 });
  assert.deepEqual(events.events.map(event => event.method), ['item/agentMessage/delta', 'item/completed', 'turn/completed']);
  assert.ok(events.events.every(event => event.params.turnId === first.turnId && event.clientScope === 'chat'));
  assert.equal(events.events.at(-1).params.turn.id, first.turnId);
  assert.equal(events.active, false);
  const second = await bridge.call('send', { clientScope: 'chat', text: '이어서', conversationId: first.conversationId });
  assert.equal(second.conversationId, 'thread-1');
  assert.equal(runtime.calls.filter(call => call.method === 'thread/start').length, 1);
  await until(() => turnStarts(runtime).length === 2);
  assert.equal(turnStarts(runtime)[1].params.threadId, 'thread-1');
  const reset = await bridge.call('send', { clientScope: 'chat', text: '새 대화', resetConversation: true });
  assert.equal(reset.conversationId, 'thread-2');
});

test('scene turns run as JSON analysis with the output schema and fail closed on image generation', async t => {
  const { runtime, bridge } = setup(t);
  const schema = { type: 'object', properties: { labels: { type: 'array', items: { type: 'string' } } }, required: ['labels'], additionalProperties: false };
  const sent = await bridge.call('send', { clientScope: 'scene', purpose: 'scene', text: 'JSON만', attachments: [{ data: PNG }, PNG], model: 'gpt-6-luna', effort: 'medium', outputSchema: schema });
  assert.equal(sent.ephemeralRender, true);
  await until(() => turnStarts(runtime).length === 1);
  const thread = runtime.calls.find(call => call.method === 'thread/start').params;
  assert.match(thread.baseInstructions, /JSON scene planner/);
  const turn = turnStarts(runtime)[0].params;
  assert.deepEqual(turn.outputSchema, schema);
  assert.deepEqual(turn.input.slice(1).map(item => item.url), [PNG, PNG]);
  runtime.notify('item/started', { threadId: 'thread-1', turnId: 'codex-turn-1', item: { type: 'imageGeneration' } });
  const events = await bridge.call('events', { clientScope: 'scene', cursor: 0 });
  assert.equal(events.events.at(-1).method, 'turn/completed');
  assert.equal(events.events.at(-1).params.turn.status, 'failed');
  assert.ok(runtime.calls.some(call => call.method === 'turn/interrupt'));
  await assert.rejects(bridge.call('send', { clientScope: 'x', purpose: 'image', text: 'a', outputSchema: schema }), error => error.status === 400);
  await assert.rejects(bridge.call('send', { clientScope: 'x', purpose: 'scene', text: 'a', outputSchema: [] }), error => error.status === 400);
});

test('image requests use the direct path first like the desktop app and finish with one image and one completion', async t => {
  const direct = directStub();
  const { runtime, bridge } = setup(t, { directClient: direct });
  const sent = await bridge.call('send', { clientScope: 'img', purpose: 'image', text: '그림', attachments: [{ data: PNG }], model: 'gpt-6-luna', effort: 'medium' });
  assert.equal(sent.purpose, 'image');
  await until(() => !bridge.scopes.get('img').active);
  assert.equal(turnStarts(runtime).length, 0);
  assert.deepEqual(direct.calls[0][1].attachments, [PNG]);
  const { events } = await bridge.call('events', { clientScope: 'img', cursor: 0 });
  assert.deepEqual(events.map(event => event.method), ['item/completed', '5e/image-finalization', 'turn/completed']);
  assert.equal(events[0].params.item.imageDataUrl, PNG);
  assert.equal(events[2].params.turn.status, 'completed');
});

test('image requests fall back to a Codex image turn when the direct path cannot be used, and the image ends the turn', async t => {
  const { runtime, bridge } = setup(t, { directClient: { precheck() { throw Object.assign(new Error('no auth'), { code: 'DIRECT_AUTH' }); } } });
  const sent = await bridge.call('send', { clientScope: 'img', purpose: 'image', text: '그림', attachments: [{ data: PNG }] });
  await until(() => turnStarts(runtime).length === 1);
  assert.match(runtime.calls.find(call => call.method === 'thread/start').params.baseInstructions, /image renderer/);
  runtime.notify('item/completed', { threadId: 'thread-1', turnId: 'codex-turn-1', item: { type: 'imageGeneration', status: 'completed', result: PNG.split(',')[1] } });
  const { events } = await bridge.call('events', { clientScope: 'img', cursor: 0 });
  assert.deepEqual(events.map(event => event.method), ['item/completed', '5e/image-finalization', 'turn/completed']);
  assert.equal(events[0].params.item.imageDataUrl, PNG);
  assert.equal(events[2].params.turn.id, sent.turnId);
});

test('long work keeps sending progress signals so the app does not cut a working request', async t => {
  let release;
  const direct = directStub({ generate: () => new Promise(resolve => { release = () => resolve({ imageDataUrl: PNG }); }) });
  const { bridge } = setup(t, { directClient: direct, progressMs: 10 });
  await bridge.call('send', { clientScope: 'slow', purpose: 'image', text: '그림' });
  await until(() => bridge.scopes.get('slow').events.filter(event => event.method === '5e/progress').length >= 3);
  release();
  await until(() => !bridge.scopes.get('slow').active);
  const count = bridge.scopes.get('slow').events.length;
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(bridge.scopes.get('slow').events.length, count, 'progress stops after completion');
});

test('a stuck turn is stopped at the hard limit and reports a failure instead of hanging', async t => {
  const { runtime, bridge } = setup(t, { hardLimitMs: 30 });
  await bridge.call('send', { clientScope: 'stuck', text: '대화' });
  await until(() => !bridge.scopes.get('stuck').active);
  const last = bridge.scopes.get('stuck').events.at(-1);
  assert.equal(last.method, 'turn/completed'); assert.equal(last.params.turn.status, 'failed');
  assert.ok(runtime.calls.some(call => call.method === 'turn/interrupt'));
});

test('a new request in a busy workspace takes over like the desktop app, and interrupt ends with one interrupted turn', async t => {
  const { runtime, bridge } = setup(t, { takeoverWaitMs: 20 });
  const first = await bridge.call('send', { clientScope: 'w', text: '하나' });
  await until(() => turnStarts(runtime).length === 1);
  const second = await bridge.call('send', { clientScope: 'w', text: '둘' });
  assert.notEqual(first.turnId, second.turnId);
  await until(() => turnStarts(runtime).length === 2);
  runtime.notify('turn/completed', { threadId: 'thread-1', turn: { id: 'codex-turn-1', status: 'interrupted' } });
  assert.equal(bridge.scopes.get('w').active, true, 'stale completion from the replaced turn is ignored');
  await bridge.call('interrupt', { clientScope: 'w' });
  const { events } = await bridge.call('events', { clientScope: 'w', cursor: 0 });
  assert.equal(events.filter(event => event.method === 'turn/completed').length, 1);
  assert.equal(events.at(-1).params.turn.status, 'interrupted');
});

test('read-text reads labels through the direct path and exam evidence answers like the desktop app without a database', async t => {
  const direct = directStub();
  const evidence = { locate: () => ({ available: true }), search: async request => ({ available: true, kind: request.kind, results: [{ ref: 'ev-1' }] }) };
  const { bridge } = setup(t, { directClient: direct, evidence });
  assert.deepEqual(await bridge.call('read-text', { clientScope: '', text: '읽어', attachments: [{ data: PNG }] }), { text: '{"labels":["A"]}' });
  assert.equal(direct.calls[0][1].model, 'gpt-6.1-sol');
  await assert.rejects(bridge.call('read-text', { clientScope: '', text: '읽어', attachments: [{ data: 'file:///etc/passwd' }] }), error => error.status === 400);
  await assert.rejects(bridge.call('read-text', { clientScope: '', text: '읽어', attachments: Array(17).fill(PNG) }), error => error.status === 400);
  const found = await bridge.call('exam-evidence', { clientScope: '', kind: 'curriculum', query: '광합성' });
  assert.equal(found.available, true);
  assert.equal((await bridge.call('status', { clientScope: '' })).capabilities.examEvidence, true);
  const { bridge: plain } = setup(t);
  const missing = await plain.call('exam-evidence', { clientScope: '', kind: 'curriculum', query: '광합성' });
  assert.equal(missing.available, false); assert.match(missing.warning, /미확보/);
});

test('bridge HTTP endpoints require same-origin session and sign-in, accept the new routes and log out', async t => {
  const runtimes = [];
  const server = createServer({ runtimeFactory: () => { const runtime = new Fake(); runtimes.push(runtime); return runtime; } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const post = (route, body, cookie, requestOrigin = origin) => fetch(origin + '/api/' + route, { method: 'POST', headers: { Origin: requestOrigin, 'X-5E-Request': '1', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  const payload = { clientScope: 'work-a', text: '대화', model: 'gpt-6.1-sol', effort: 'medium' };
  assert.equal((await post('bridge-send', payload)).status, 401);
  const created = await post('session', {}); const cookie = created.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('bridge-models', payload, cookie, 'https://evil.example')).status, 403);
  assert.equal((await post('bridge-models', payload, cookie)).status, 200);
  runtimes[0].signedIn = false;
  assert.equal((await post('bridge-status', payload, cookie)).status, 200);
  assert.equal((await post('bridge-send', payload, cookie)).status, 401);
  runtimes[0].signedIn = true;
  assert.equal((await post('bridge-send', { ...payload, purpose: 'scene', attachments: [{ data: 'file:///secret' }] }, cookie)).status, 400);
  assert.equal((await post('bridge-send', payload, cookie)).status, 200);
  const evidence = await post('bridge-exam-evidence', { clientScope: '', kind: 'curriculum', query: 'x' }, cookie);
  assert.equal(evidence.status, 200);
  assert.equal((await post('bridge-logout', { clientScope: '' }, cookie)).status, 200);
  assert.equal((await post('bridge-send', payload, cookie)).status, 401);
});
