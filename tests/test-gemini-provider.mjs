import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGeminiEngineAi,
  DEFAULT_GEMINI_IMAGE_MODEL,
  DEFAULT_GEMINI_TEXT_MODEL,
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
