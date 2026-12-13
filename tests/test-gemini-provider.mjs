import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGeminiEngineAi,
  DEFAULT_GEMINI_IMAGE_MODEL,
  DEFAULT_GEMINI_TEXT_MODEL,
  setGeminiApiKey, markProvider, verifiedProvider,
  setAiProvider,
  setAiTextProvider,
  setAiImageProvider,
  useGeminiText,
  useGeminiImage,
  ensurePngDataUrl,
} from '../js/gemini-provider.js';

test('Gemini readText: 텍스트와 이미지 첨부를 공식 REST 형식으로 보낸다', async () => {
  let seenUrl = '';
  let seenBody = null;
  const fakeFetch = async (url, init) => {
    seenUrl = url;
    seenBody = JSON.parse(init.body);
    return {
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: '물리학 정답' }] } }] }),
    };
  };
  const ai = createGeminiEngineAi({ apiKey: 'test-key-123456', fetchImpl: fakeFetch, retryDelaysMs: [1] });
  const out = await ai.readText({ text: '라벨 읽어줘', attachments: ['data:image/png;base64,AAAA'] });
  assert.equal(out, '물리학 정답');
  assert.match(seenUrl, new RegExp(DEFAULT_GEMINI_TEXT_MODEL));
  assert.equal(seenBody.contents[0].parts.length, 2);
  assert.equal(seenBody.contents[0].parts[0].inlineData.mimeType, 'image/png');
  assert.equal(seenBody.contents[0].parts[1].text, '라벨 읽어줘');
});

test('Gemini generateImage: 나노바나나3 응답의 inlineData를 data URL로 돌려준다', async () => {
  let seenUrl = '';
  const fakeFetch = async (url) => {
    seenUrl = url;
    return {
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/jpeg', data: 'BBBB' } }] } }],
      }),
    };
  };
  const ai = createGeminiEngineAi({ apiKey: 'test-key-123456', fetchImpl: fakeFetch, retryDelaysMs: [1] });
  const out = await ai.generateImage({ text: '빗면 선화' });
  assert.match(seenUrl, new RegExp(DEFAULT_GEMINI_IMAGE_MODEL));
  assert.equal(out.imageDataUrl, 'data:image/jpeg;base64,BBBB');
});

test('Gemini 429 한도 초과 시 자동으로 재시도해 성공한다', async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls++;
    if (calls === 1) return { ok: false, status: 429, headers: new Headers(), text: async () => 'quota' };
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '성공' }] } }] }) };
  };
  const ai = createGeminiEngineAi({ apiKey: 'test-key-123456', fetchImpl: fakeFetch, retryDelaysMs: [5] });
  const out = await ai.readText({ text: '테스트' });
  assert.equal(out, '성공');
  assert.equal(calls, 2);
  assert.equal(ai.health.failures.transport, 1);
});

test('대화 공급자와 그림 공급자를 따로 지정할 수 있다(예: 대화 Codex, 그림만 Gemini)', () => {
  const map = new Map();
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  setGeminiApiKey('test-key-1234567890', storage);
  setAiProvider('auto', storage);
  assert.equal(useGeminiText(storage), true);
  assert.equal(useGeminiImage(storage), true);

  setAiTextProvider('codex', storage);
  setAiImageProvider('gemini', storage);
  assert.equal(useGeminiText(storage), false);
  assert.equal(useGeminiImage(storage), true);

  setAiTextProvider('gemini', storage);
  setAiImageProvider('codex', storage);
  assert.equal(useGeminiText(storage), true);
  assert.equal(useGeminiImage(storage), false);
});

test('ensurePngDataUrl: 이미 PNG이면 그대로 돌려주고, DOM이 없으면 안전하게 원본 유지', async () => {
  const png = 'data:image/png;base64,AAAA';
  assert.equal(await ensurePngDataUrl(png), png);
  const jpg = 'data:image/jpeg;base64,BBBB';
  assert.equal(await ensurePngDataUrl(jpg), jpg);
});

// ── 12-09 야간: wrapDesktopWithGemini 연결 결함 고침 ──
import { wrapDesktopWithGemini, geminiCompatModelCatalog, GEMINI_THREAD_HISTORY_LIMIT } from '../js/gemini-provider.js';

function memStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}
const geminiOn = () => memStorage({ '5e.ai.geminiApiKey': 'test-key-1234567890', '5e.ai.provider': 'gemini' });
const textReply = (text) => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) });
const waitTurn = (desk, turnId) => new Promise((resolve) => {
  const events = [];
  const off = desk.onEvent((e) => { events.push(e); if (e.method === 'turn/completed' && e.params.turnId === turnId) { off(); resolve(events); } });
});

test('래퍼: ephemeralRender만 붙은 글 요청은 이미지 생성으로 보내지 않는다', async () => {
  const urls = [];
  const desk = wrapDesktopWithGemini({}, { storage: geminiOn(), fetchImpl: async (url) => { urls.push(url); return textReply('관찰 결과'); } });
  const events = [];
  desk.onEvent((e) => events.push(e));
  const r = await desk.send({ text: '라벨 관찰', purpose: 'scene', ephemeralRender: true, conversationId: null });
  await new Promise((res) => setTimeout(res, 20));
  assert.equal(r.ok, true);
  assert.match(urls[0], new RegExp(DEFAULT_GEMINI_TEXT_MODEL));
  assert.equal(events.find((e) => e.method === 'item/completed').params.item.type, 'agentMessage');
});

test('래퍼: 이벤트에 요청의 clientScope가 붙는다', async () => {
  const desk = wrapDesktopWithGemini({}, { storage: geminiOn(), fetchImpl: async () => textReply('네') });
  const events = [];
  desk.onEvent((e) => events.push(e));
  await desk.send({ text: '안녕', clientScope: 'harness:q1' });
  await new Promise((res) => setTimeout(res, 20));
  assert.ok(events.length >= 2);
  assert.ok(events.every((e) => e.clientScope === 'harness:q1'));
});

test('래퍼: Codex가 없어도 status는 로그인됨, models는 호환 목록', async () => {
  const raw = { status: async () => ({ installed: false, login: { installed: false, loggedIn: false } }), models: async () => { throw new Error('spawn codex ENOENT'); } };
  const desk = wrapDesktopWithGemini(raw, { storage: geminiOn(), fetchImpl: async () => textReply('') });
  const st = await desk.status();
  assert.equal(st.login.loggedIn, true);
  assert.equal(st.installed, true);
  assert.ok(st.server);
  const models = await desk.models();
  assert.deepEqual(models, geminiCompatModelCatalog());
  assert.ok(models.data.some((m) => m.model === 'gpt-6.1-sol'));
  assert.ok(models.data.some((m) => m.model === 'gpt-6-luna'));
});

test('래퍼: Gemini가 꺼져 있으면 status·models·send는 Codex 그대로', async () => {
  const raw = { status: async () => ({ installed: false }), models: async () => [], send: async () => ({ ok: 'codex' }) };
  const desk = wrapDesktopWithGemini(raw, { storage: memStorage(), fetchImpl: async () => textReply('') });
  assert.deepEqual(await desk.status(), { installed: false });
  assert.deepEqual(await desk.models(), []);
  assert.deepEqual(await desk.send({ text: 'x' }), { ok: 'codex' });
});

test('설치판의 동결된 연결에서 그림·그래프 요청과 이벤트를 전달한다', async () => {
  const calls = [];
  const raw = Object.freeze({
    send(payload) { assert.equal(this, raw); calls.push(payload.purpose); return { turnId: 't' }; },
    readImageText() { return { text: '그래프' }; },
    onEvent(cb) { cb('시작'); return () => calls.push('종료'); },
    interrupt() { return { ok: true }; },
    status() { return { installed: true }; },
    models() { return []; },
    account() { assert.equal(this, raw); return '연결'; },
  });
  const desk = wrapDesktopWithGemini(raw, { storage: memStorage() });
  // createTaskBridge가 먼저 열거 가능한 속성 전체를 복사한다.
  const bridge = { ...desk };
  assert.equal(bridge.send, desk.send);
  assert.equal(bridge.account(), '연결');
  assert.equal(bridge.account, desk.account);
  const off = bridge.onEvent(event => calls.push(event));
  assert.equal((await bridge.send({ purpose: 'image' })).turnId, 't');
  assert.equal((await bridge.send({ purpose: 'chat' })).turnId, 't');
  assert.equal((await bridge.readImageText()).text, '그래프');
  off();
  assert.deepEqual(calls, ['시작', 'image', 'chat', '종료']);
  assert.ok(Object.isFrozen(raw));
  assert.notEqual(desk.send, raw.send);
});

test('래퍼: turnId 없는 interrupt()는 진행 중 Gemini 요청을 모두 끊는다', async () => {
  const fetchImpl = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('a'), { name: 'AbortError' }))));
  const desk = wrapDesktopWithGemini({}, { storage: geminiOn(), fetchImpl });
  const a = await desk.send({ text: '하나' });
  const b = await desk.send({ text: '둘' });
  const doneA = waitTurn(desk, a.turnId);
  const doneB = waitTurn(desk, b.turnId);
  await new Promise((res) => setTimeout(res, 5));
  const r = await desk.interrupt();
  assert.equal(r.ok, true);
  const [ea, eb] = await Promise.all([doneA, doneB]);
  assert.equal(ea.at(-1).params.turn.status, 'failed');
  assert.equal(eb.at(-1).params.turn.status, 'failed');
});

test('래퍼: 같은 스레드 2턴째에 앞선 대화와 첨부를 함께 보낸다', async () => {
  const bodies = [];
  const desk = wrapDesktopWithGemini({}, { storage: geminiOn(), fetchImpl: async (url, init) => { bodies.push(JSON.parse(init.body)); return textReply(`답${bodies.length}`); } });
  const first = await desk.send({ text: '이 그림 봐', attachments: ['data:image/png;base64,AAAA'] });
  await waitTurn(desk, first.turnId);
  const second = await desk.send({ text: '더 자세히', conversationId: first.threadId });
  await waitTurn(desk, second.turnId);
  const contents = bodies[1].contents;
  assert.equal(contents.length, 3);
  assert.equal(contents[0].role, 'user');
  assert.equal(contents[0].parts[0].inlineData.data, 'AAAA');
  assert.equal(contents[1].role, 'model');
  assert.equal(contents[1].parts[0].text, '답1');
  assert.equal(contents[2].parts[0].text, '더 자세히');
  assert.equal(GEMINI_THREAD_HISTORY_LIMIT, 20);
});

test('래퍼: 같은 속성은 같은 함수 참조를 돌려준다(요청 합치기)', () => {
  const raw = { account: async () => ({}), start: async () => ({}) };
  const desk = wrapDesktopWithGemini(raw, { storage: geminiOn() });
  assert.equal(desk.account, desk.account);
  assert.equal(desk.status, desk.status);
  assert.equal(desk.send, desk.send);
});

test('첨부: SVG처럼 Gemini가 못 받는 형식은 (굽지 못하는 곳에서) 빼고 보낸다', async () => {
  let body = null;
  const ai = createGeminiEngineAi({ apiKey: 'test-key-123456', retryDelaysMs: [1], fetchImpl: async (u, init) => { body = JSON.parse(init.body); return textReply('ok'); } });
  await ai.readText({ text: '봐', attachments: ['data:image/svg+xml;base64,PHN2Zz4=', { data: 'data:image/png;base64,AAAA' }] });
  const parts = body.contents.at(-1).parts;
  assert.equal(parts.length, 2);
  assert.equal(parts[0].inlineData.mimeType, 'image/png');
});

test('연결 자체가 연달아 실패하면 health.offline', async () => {
  const ai = createGeminiEngineAi({ apiKey: 'test-key-123456', retryDelaysMs: [1], fetchImpl: async () => { throw new TypeError('fetch failed'); } });
  await assert.rejects(ai.readText({ text: 'a' }));
  assert.equal(ai.health.offline, false);
  await assert.rejects(ai.readText({ text: 'b' }));
  assert.equal(ai.health.offline, true);
  assert.equal(ai.health.failures.network, 2);
});

test('모드별 모델은 연결을 확인한 키만 사용한다', async () => {
  const cache = new Map();
  const storage = {getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
  for (const provider of ['gemini','deepseek','claude']) {
    const checked = key => verifiedProvider(provider,key,storage);
    assert.equal(await checked('test-key'),false);
    await markProvider(provider,'test-key',true,storage);
    assert.equal(await checked('test-key'),true);
    assert.equal(await checked('other-key'),false);
    assert.ok(![...cache.values()].includes('test-key'));
    await markProvider(provider,'test-key',false,storage);
    assert.equal(await checked('test-key'),false);
  }
});
