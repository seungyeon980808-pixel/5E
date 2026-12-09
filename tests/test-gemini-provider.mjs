import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGeminiEngineAi,
  DEFAULT_GEMINI_IMAGE_MODEL,
  DEFAULT_GEMINI_TEXT_MODEL,
  setGeminiApiKey,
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
