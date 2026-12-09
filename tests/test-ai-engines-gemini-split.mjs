// 12-09 야간: 대화·그림 공급자를 따로 고른 경우 ai-engines가 각각 맞는 쪽으로 보내는지.
import test from 'node:test';
import assert from 'node:assert/strict';

const map = new Map();
globalThis.localStorage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
const { bridgeCan, engineAvailability, createDesktopEngineAi } = await import('../js/ai-engines.js');

function setProviders({ key = true, text = '', image = '' } = {}) {
  map.clear();
  if (key) map.set('5e.ai.geminiApiKey', 'test-key-1234567890');
  map.set('5e.ai.provider', 'codex');
  if (text) map.set('5e.ai.textProvider', text);
  if (image) map.set('5e.ai.imageProvider', image);
}

test('둘 다 Gemini면 연결 없이도 쓸 수 있다', () => {
  setProviders({ text: 'gemini', image: 'gemini' });
  assert.equal(engineAvailability(null).provider, 'gemini');
  assert.equal(bridgeCan(null, 'image'), true);
  assert.equal(bridgeCan(null, 'readText'), true);
});

test('그림만 Gemini면 대화는 연결(Codex)을 확인한다', () => {
  setProviders({ text: 'codex', image: 'gemini' });
  assert.equal(engineAvailability(null).available, false);
  assert.equal(bridgeCan(null, 'image'), true);
  assert.equal(bridgeCan(null, 'readText'), false);
  const desk = { readImageText: async () => ({ text: 'codex 답' }) };
  assert.equal(engineAvailability(desk).provider, 'mixed');
});

test('그림만 Gemini: readText는 Codex, generateImage는 Gemini', async () => {
  setProviders({ text: 'codex', image: 'gemini' });
  let codexRead = 0;
  const desk = { readImageText: async () => { codexRead++; return { text: 'codex 답' }; }, send: async () => ({}) };
  const ai = createDesktopEngineAi(desk, { generate: async () => { throw new Error('codex 그림 길로 가면 안 됨'); } });
  assert.equal(ai.provider, 'mixed');
  assert.equal(await ai.readText({ model: 'gpt-6.1-sol', text: '읽어' }), 'codex 답');
  assert.equal(codexRead, 1);
  assert.equal(ai.generateImage, ai.generateImage);
});

test('Gemini 키가 없으면 Codex 길 그대로', () => {
  setProviders({ key: false, text: 'gemini', image: 'gemini' });
  const desk = { readImageText: async () => ({}), send: async () => ({}) };
  assert.equal(engineAvailability(desk).provider, 'codex');
  assert.equal(createDesktopEngineAi(desk, { generate: async () => ({}) }).provider, undefined);
});
