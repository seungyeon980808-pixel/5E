// 12-14 설정 개편: 기능별 모델·생각 깊이를 설정 창에서 바꿔도 하네스 저장 값이 보존되고
// 하네스(profiles.js)가 읽는 꼴 그대로인지 본다. 회사 분류와 연결 창 진입 규칙도 함께 본다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PROFILE_STORAGE_KEY, TEXT_MODELS, IMAGE_MODELS, BRANDS,
  readProfiles, setModeModel, setModeDepth, connectTarget, brandOfRoute,
} from '../assets/harness/model-catalog.js';

const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), raw: m };
};
const saved = (s) => JSON.parse(s.getItem(PROFILE_STORAGE_KEY));

// 1) 예전 표와 순서가 같아야 저장된 순위 번호가 같은 모델을 가리킨다.
assert.deepEqual(TEXT_MODELS.map((m) => m[0]), ['default', 'gemini-3.8-flash', 'sonnet', 'opus', 'haiku', 'gpt-6-luna', 'gpt-6-astra', 'gpt-6.1-sol', 'deepseek', 'gemini']);
assert.deepEqual(IMAGE_MODELS.map((m) => m[0]), ['default', 'gemini-nano-banana-3', 'gemini-3.1-flash-image', 'gemini-3-pro-image', 'codex', 'gemini-2.5-flash-image']);
// 실제 버전 이름
assert.equal(TEXT_MODELS[3][1], 'Claude Opus 5.5');
assert.equal(TEXT_MODELS[2][1], 'Claude Sonnet 5.5');
assert.equal(TEXT_MODELS[1][1], 'Gemini 3.8 Flash');

// 2) 저장 값이 없으면 하네스 기본값과 같다.
{
  const s = store();
  const st = readProfiles(s);
  assert.deepEqual(st.prefs, [[[0], [0], 0], [[0], [0], 2], [[0], [0], 1], [[0], [0], 1]]);
  assert.deepEqual(st.effortPairs, [[0, 1], [1, 2], [1, 2], [1, 3]]);
}

// 3) 한 칸을 바꿔도 다른 저장 값(추가 모델·풀이 모델·색 농도·전환 확인)은 그대로 남는다.
{
  const before = { extraModels: ['gpt-6.2-terra', 'agy:gemini-4-pro-high'], prefs: [[[5, 6], [0], 0], [[2], [0], 2], [[6, 5], [1], 1], [[7], [3], 3]], intensity: 2, solvers: [7, 6, 5], confirmSwitch: true, customized: ['0-0'], effortPairs: [[0, 1], [1, 2], [1, 2], [2, 3]] };
  const s = store({ [PROFILE_STORAGE_KEY]: JSON.stringify(before) });
  const st = readProfiles(s);
  assert.equal(st.lists[0].length, TEXT_MODELS.length + 2);
  assert.equal(st.lists[0][TEXT_MODELS.length].label, 'GPT-6.2 Terra');
  assert.equal(st.lists[0][TEXT_MODELS.length + 1].route, 'antigravity');
  assert.equal(setModeModel(2, 0, 0, 3, s), true); // 문항 출제 1순위 → Claude Opus 5.5
  const after = saved(s);
  assert.deepEqual(after.prefs[2][0], [3, 5]);
  assert.deepEqual(after.extraModels, before.extraModels);
  assert.equal(after.intensity, 2);
  assert.equal(after.confirmSwitch, true);
  assert.deepEqual(after.solvers, [7, 6, 5]);
  assert.deepEqual(after.customized.sort(), ['0-0', '2-0']);
  // 다른 기능은 그대로
  assert.deepEqual(after.prefs[0], before.prefs[0]);
  assert.deepEqual(after.prefs[3], before.prefs[3]);
}

// 4) 이미 다른 순위에 있는 모델을 고르면 자리를 바꾸고, 1순위는 비울 수 없다.
{
  const s = store({ [PROFILE_STORAGE_KEY]: JSON.stringify({ prefs: [[[5, 6, 7], [0], 0], [[0], [0], 2], [[0], [0], 1], [[0], [0], 3]] }) });
  assert.equal(setModeModel(0, 0, 0, 7, s), true);
  assert.deepEqual(saved(s).prefs[0][0], [7, 6, 5]);
  assert.equal(setModeModel(0, 0, 0, -1, s), false);
  assert.equal(setModeModel(0, 0, 2, -1, s), true);
  assert.deepEqual(saved(s).prefs[0][0], [7, 6]);
  assert.equal(setModeModel(0, 0, 1, 99, s), false);
}

// 5) 생각 깊이 하나를 고르면 하네스의 보통·심층 짝이 그 값을 품는다.
{
  const s = store();
  for (const [mode, level, pair] of [[0, 3, [0, 3]], [1, 0, [0, 2]], [3, 1, [1, 3]], [2, 2, [1, 2]]]) {
    assert.equal(setModeDepth(mode, level, s), true);
    const v = saved(s);
    assert.equal(v.prefs[mode][2], level);
    assert.deepEqual(v.effortPairs[mode], pair);
    assert.ok(v.effortPairs[mode].includes(level));
    assert.ok(v.effortPairs[mode][1] > v.effortPairs[mode][0]);
  }
  assert.equal(setModeDepth(0, 4, s), false);
}

// 6) 저장 결과는 profiles.js의 검사(길이 4, 순위 3개 이하, 짝 오름차순)를 통과하는 꼴이다.
{
  const s = store();
  setModeModel(3, 1, 0, 4, s); setModeModel(3, 0, 1, 6, s); setModeDepth(3, 0, s);
  const v = saved(s);
  assert.equal(v.prefs.length, 4);
  assert.ok(v.prefs.every((a) => [0, 1].every((j) => a[j].length <= 3 && a[j][0] != null)));
  assert.ok(v.effortPairs.every((p) => p[1] > p[0] && p[0] >= 0 && p[1] <= 3));
}

// 7) 회사 분류와 진입점 규칙: 어느 입구에서 열어도 같은 회사·방식이 펼쳐진다.
assert.deepEqual(BRANDS.map((b) => b.label), ['ChatGPT', 'Claude', 'Gemini', 'DeepSeek', 'Grok']);
assert.deepEqual(connectTarget('codex'), { brand: 'chatgpt', method: 'account' });
assert.deepEqual(connectTarget('antigravity'), { brand: 'gemini', method: 'account' });
assert.deepEqual(connectTarget('gemini'), { brand: 'gemini', method: 'api' });
assert.deepEqual(connectTarget('deepseek'), { brand: 'deepseek', method: 'api' });
assert.deepEqual(connectTarget('grok'), { brand: 'grok', method: null });
assert.equal(connectTarget('unknown'), null);
assert.equal(brandOfRoute('antigravity'), 'gemini');

// 8) 하네스 모델 고르개도 같은 표를 쓴다(이름이 두 곳에서 따로 놀지 않게).
const profilesSrc = readFileSync(new URL('../assets/harness/profiles.js', import.meta.url), 'utf8');
assert.match(profilesSrc, /from '\.\/model-catalog\.js'/);
assert.doesNotMatch(profilesSrc, /'Claude Opus','Claude Haiku'/);
assert.match(profilesSrc, /data-effort aria-label="생각 깊이"/);
assert.match(profilesSrc, /<summary>대체 모델 2·3순위<\/summary>/);
const pickerSrc = readFileSync(new URL('../assets/harness/model-picker.js', import.meta.url), 'utf8');
assert.match(pickerSrc, /grok:'Grok'/);
// 동료 갈래(캡처 모션)가 채울 자리
const aiSrc = readFileSync(new URL('../js/settings-ai.js', import.meta.url), 'utf8');
assert.match(aiSrc, /id="clip-motion-settings"/);

console.log('settings AI catalog: ok');
