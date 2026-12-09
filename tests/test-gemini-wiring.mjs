// 12-09 야간: Gemini를 켰을 때 출제 하네스·그림 엔진의 기본 연결이 Gemini 래퍼를 거치는지.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window ??= globalThis;
const map = new Map();
globalThis.localStorage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
const { geminiWrappedDesktop } = await import('../js/gemini-provider.js');
const { createAuthoringHarness } = await import('../js/exampool-authoring-harness.js');
const { newQuestion } = await import('../assets/exampool/sheet/model.js');

const codexMissing = () => ({
  send: async () => ({ turnId: 'codex' }), interrupt: async () => ({}), onEvent: () => () => {},
  status: async () => ({ installed: false, login: { installed: false, loggedIn: false } }),
  models: async () => { throw new Error('spawn codex ENOENT'); },
});

test('같은 연결에는 같은 Gemini 래퍼를 돌려준다', () => {
  map.clear();
  const raw = codexMissing();
  assert.equal(geminiWrappedDesktop(raw), geminiWrappedDesktop(raw));
  assert.equal(geminiWrappedDesktop(null), null, 'Gemini가 꺼져 있고 연결도 없으면 없음');
  map.set('5e.ai.geminiApiKey', 'test-key-1234567890');
  map.set('5e.ai.provider', 'gemini');
  const noDesk = geminiWrappedDesktop(null);
  assert.ok(noDesk?.send, 'Gemini가 켜져 있으면 연결이 없어도 래퍼를 준다');
  assert.equal(geminiWrappedDesktop(null), noDesk);
});

test('Gemini 대화가 켜져 있으면 Codex 미설치여도 출제 하네스가 멈추지 않는다', async () => {
  map.clear();
  map.set('5e.ai.geminiApiKey', 'test-key-1234567890');
  map.set('5e.ai.provider', 'gemini');
  window.fiveEDesktop = codexMissing();
  try {
    let seen = null;
    const harness = createAuthoringHarness({ evidence: async () => ({ available: true, results: [] }),
      turn: async (bridge, payload) => { seen = payload; return JSON.stringify({ reply: '좋아요' }); } });
    const out = await harness.request({ question: newQuestion('1'), figures: [], figureCount: 0 });
    assert.equal(out.response.reply, '좋아요');
    assert.equal(seen.model, 'gpt-6.1-sol', '호환 목록의 기본 모델로 진행');
  } finally { delete window.fiveEDesktop; }
});

test('Gemini가 꺼져 있으면 예전처럼 Codex 설치 안내로 멈춘다', async () => {
  map.clear();
  window.fiveEDesktop = codexMissing();
  try {
    const harness = createAuthoringHarness({ evidence: async () => ({ available: true, results: [] }), turn: async () => '{}' });
    await assert.rejects(harness.request({ question: newQuestion('1'), figures: [], figureCount: 0 }), (e) => e.code === 'CODEX_NOT_FOUND' || /Codex/.test(e.message));
  } finally { delete window.fiveEDesktop; }
});
