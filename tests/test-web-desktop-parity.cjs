// 11-29 웹·설치판 같게: 같은 흐름(대화 → 생성 → 라벨 방식 → 라벨 복원 → 출제 대화)을 설치판 다리와 웹 다리로 돌려
// 화면이 받는 답이 같은지 본다. 의도한 차이는 ① .5e 더블클릭 열기 ② 로컬 폴더 연결 둘뿐이다.
// 웹 다리는 실제 js/web-ai-bridge.js + 이 맥 로컬 다리(scripts/local-codex-bridge.cjs)를 가짜 Codex로 돌린다(네트워크·AI 없음).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { PassThrough, Writable } = require('node:stream');
const { EventEmitter } = require('node:events');
const { createLocalCodexBridge } = require('../scripts/local-codex-bridge.cjs');

const ROOT = path.resolve(__dirname, '..');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=';
const catalog = { data: [
  { model: 'gpt-6.1-sol', supportedReasoningEfforts: ['medium'], serviceTiers: [], defaultReasoningEffort: 'medium' },
  { model: 'gpt-6-luna', supportedReasoningEfforts: ['medium'], serviceTiers: [], defaultReasoningEffort: 'medium' }] };
const store = (map = {}) => ({ getItem: key => map[key] ?? null });
const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, label = 'timeout') { for (let i = 0; i < 300; i++) { if (await fn()) return; await tick(5); } assert.fail(label); }

function fakeCodex() {
  const calls = []; let child, serial = 0;
  const spawnProcess = () => {
    child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.kill = () => {};
    child.stdin = new Writable({ write(chunk, _enc, done) {
      const m = JSON.parse(String(chunk)); calls.push(m);
      if (m.id) {
        const result = m.method === 'account/read' ? { account: { type: 'chatgpt' } } : m.method === 'model/list' ? catalog
          : m.method === 'thread/start' ? { thread: { id: `thread-${++serial}` } } : m.method === 'turn/start' ? { turn: { id: `turn-${m.params.threadId}` } } : {};
        queueMicrotask(() => child.stdout.write(JSON.stringify({ id: m.id, result }) + '\n'));
      }
      done();
    } });
    return child;
  };
  return { spawnProcess, calls, notify: message => child.stdout.write(JSON.stringify(message) + '\n') };
}

// 실제 웹 화면 다리(js/web-ai-bridge.js)를 로컬 다리에 붙인다(web-ai-connection.js의 fiveEWebRequest 자리).
function webBridgeOver(local) {
  const listeners = new Map();
  const window = {
    fiveEWebRequest: (action, payload) => local.handle(action, JSON.parse(JSON.stringify(payload))),
    addEventListener: (type, fn) => listeners.set(type, [...(listeners.get(type) || []), fn]),
    dispatchEvent: event => { for (const fn of listeners.get(event.type) || []) fn(event); return true; },
  };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js/web-ai-bridge.js'), 'utf8'),
    { window, setTimeout, clearTimeout, AbortController, Event: class { constructor(type) { this.type = type; } }, JSON, Promise, Error });
  return window.fiveEWebAI;
}

test('gates: a web connection whose server reports the capabilities enables exactly what the desktop app enables', async () => {
  const engines = await import('../js/ai-engines.js');
  const fake = fakeCodex();
  const local = createLocalCodexBridge({ binary: 'fake', spawnProcess: fake.spawnProcess, log() {}, evidence: null,
    directImageClient: { precheck() {}, generate: async () => ({ imageDataUrl: PNG }), readText: async () => ({ text: '' }) } });
  try {
    const web = webBridgeOver(local);
    await web.status({});
    assert.equal(web.web, true);
    assert.equal(web.capabilities.readText, true);
    const desktop = { web: false, readImageText: async () => ({ text: '' }), send: async () => ({}) };
    const storage = store({ '5e.aiEngine.graphPicture': '1' });
    for (const [name, check] of [
      ['engineAvailability', bridge => engines.engineAvailability(bridge).available],
      ['figureRoute', bridge => engines.figureRoute({ desktop: bridge, storage: store() }).use],
      ['figureRoute(손그림)', bridge => engines.figureRoute({ desktop: bridge, storage: store(), hasUserReferences: true, userRoles: ['sketch'] }).use],
      ['graphRoute', bridge => engines.graphRoute({ desktop: bridge, storage, picture: true }).use],
      ['라벨 살리기(readText)', bridge => engines.bridgeCan(bridge, 'readText') && typeof bridge.readImageText === 'function'],
      ['대화(chat)', bridge => engines.bridgeCan(bridge, 'chat')],
    ]) assert.equal(check(web), check(desktop), `${name}: 웹과 설치판이 달라짐`);
    // 기능 목록을 알리지 않는 옛 서버는 끄되, 「설치판에서 됩니다」가 아니라 서버 문구로 알린다.
    const old = { ...desktop, web: true };
    assert.equal(engines.engineAvailability(old).available, false);
    assert.equal(engines.engineAvailability(old).reason, engines.WEB_SERVER_OLD_NOTE);
    // 웹 다리에도 설치판처럼 로그아웃·오류 기록·근거 검색이 있다.
    for (const key of ['logout', 'examEvidence', 'readImageText']) assert.equal(typeof web[key], 'function', key);
    assert.equal(typeof web.diagnostics.logError, 'function');
    assert.equal(typeof web.diagnostics.openLog, 'function');
  } finally { local.close(); }
});

test('flow: chat → image → label read → exam evidence gives the app the same event shapes as the desktop app', async () => {
  const fake = fakeCodex();
  const evidence = { locate: () => ({ available: false }), search: async () => ({ available: false, results: [], warning: '근거 미확보' }) };
  let finishImage;
  const local = createLocalCodexBridge({ binary: 'fake', spawnProcess: fake.spawnProcess, log() {}, evidence, progressMs: 10,
    directImageClient: { precheck() {}, generate: () => new Promise(resolve => { finishImage = () => resolve({ imageDataUrl: PNG }); }),
      readText: async ({ attachments }) => ({ text: JSON.stringify({ labels: [{ text: 'A', count: attachments.length }] }) }) } });
  try {
    const web = webBridgeOver(local);
    const seen = [];
    web.onEvent(event => seen.push(event));
    // 1) 대화: 설치판과 같이 delta → completed → turn/completed
    const chat = await web.send({ clientScope: 'chat', text: '광합성 설명', model: 'gpt-6.1-sol', effort: 'medium' });
    await until(() => fake.calls.some(m => m.method === 'turn/start'), 'chat turn/start');
    fake.notify({ method: 'item/agentMessage/delta', params: { threadId: chat.threadId, turnId: chat.turnId, delta: '광' } });
    fake.notify({ method: 'item/completed', params: { threadId: chat.threadId, turnId: chat.turnId, item: { type: 'agentMessage', text: '광합성은…' } } });
    fake.notify({ method: 'turn/completed', params: { threadId: chat.threadId, turn: { id: chat.turnId, status: 'completed' } } });
    await until(() => seen.some(e => e.clientScope === 'chat' && e.method === 'turn/completed'), 'chat done');
    assert.deepEqual(seen.filter(e => e.clientScope === 'chat').map(e => e.method), ['item/agentMessage/delta', 'item/completed', 'turn/completed']);
    // 2) 그림 생성: 일하는 동안 진행 신호, 끝나면 그림 → 확정 → 끝(설치판 finishDirectImageTurn과 같은 소식)
    const image = await web.send({ clientScope: 'img', purpose: 'image', text: '그려 줘', attachments: [{ data: PNG }], model: 'gpt-6-luna', effort: 'medium' });
    await until(() => seen.filter(e => e.clientScope === 'img' && e.method === '5e/progress').length >= 2, 'progress');
    finishImage();
    await until(() => seen.some(e => e.clientScope === 'img' && e.method === 'turn/completed'), 'image done');
    const imageEvents = seen.filter(e => e.clientScope === 'img' && e.method !== '5e/progress');
    assert.deepEqual(imageEvents.map(e => e.method), ['item/completed', '5e/image-finalization', 'turn/completed']);
    assert.equal(imageEvents[0].params.item.imageDataUrl, PNG);
    assert.equal(imageEvents[2].params.turn.id, image.turnId);
    assert.equal(imageEvents[2].params.turn.status, 'completed');
    // 3) 라벨 방식·라벨 복원: 글 읽기 호출이 그림 대화 칸을 쓰지 않고 글만 돌려준다
    const read = await web.readImageText({ text: '라벨을 읽어 JSON으로', attachments: [{ data: PNG }], model: 'gpt-6.1-sol' });
    assert.deepEqual(JSON.parse(read.text), { labels: [{ text: 'A', count: 1 }] });
    // 4) 출제 대화 근거: DB가 없으면 설치판과 같이 「미확보」로 답하고 오류로 끝나지 않는다
    const found = await web.examEvidence({ kind: 'curriculum', query: '광합성' });
    assert.equal(found.available, false);
    // 5) 로그아웃은 오류 없이 끝난다(이 맥 로컬 다리는 설치판과 함께 쓰는 Codex 로그인을 지우지 않는다)
    assert.equal((await web.logout()).ok, true);
  } finally { local.close(); }
});

test('timeouts follow progress, not the wall clock: a working request is not cut and resent', async () => {
  const { runAiWithRetry } = await import('../js/ai-image-label-run.js');
  const subscribers = new Set();
  const activity = callback => { subscribers.add(callback); return () => subscribers.delete(callback); };
  let runs = 0;
  const result = await runAiWithRetry({ stage: 'generation', attempts: 2, timeoutsMs: [60, 60], backoffMs: [0], activity,
    run: () => { runs++; return new Promise(resolve => {
      let beats = 0;
      const timer = setInterval(() => { for (const fn of subscribers) fn({ method: '5e/progress' }); if (++beats === 4) { clearInterval(timer); resolve('done'); } }, 25);
    }); } });
  assert.equal(result, 'done');
  assert.equal(runs, 1, '진행 신호가 오는 동안(100ms > 제한 60ms, 상한 150ms 안) 끊고 다시 보내지 않는다');
  assert.equal(subscribers.size, 0, '끝나면 구독을 푼다');
  // 진행 신호가 없으면 예전처럼 제한 시간에 끊고 다음 시도로 넘어간다.
  let silentRuns = 0;
  await assert.rejects(runAiWithRetry({ stage: 'generation', attempts: 2, timeoutsMs: [30, 30], backoffMs: [0], activity,
    run: () => { silentRuns++; return new Promise(() => {}); } }), error => error.code === 'AI_NO_RESPONSE');
  assert.equal(silentRuns, 2);
});

test('source contract: the remaining web/desktop differences are only the two intended ones in the AI connection', () => {
  const panel = fs.readFileSync(path.join(ROOT, 'js/ai-panel.js'), 'utf8');
  // 라벨 살리기·그래프 로그인 확인은 「웹이면 끔」이 아니라 서버 기능 목록·로그인 상태로 판단한다.
  assert.doesNotMatch(panel, /if \(!desktop \|\| desktop\.web \|\| typeof desktop\.readImageText/);
  assert.match(panel, /bridgeCan\(desktop, 'readText'\)/);
  const engines = fs.readFileSync(path.join(ROOT, 'js/ai-engines.js'), 'utf8');
  assert.doesNotMatch(engines, /if \(desktop\.web\) return \{ available: false/);
  const connection = fs.readFileSync(path.join(ROOT, 'js/web-ai-connection.js'), 'utf8');
  assert.match(connection, /localStorage\.setItem\(key, value\)/, '웹 로그인은 탭을 닫아도 남는다');
  assert.match(connection, /navigator\.storage\.persist\(\)/, '사이트 저장소 유지 요청');
});
