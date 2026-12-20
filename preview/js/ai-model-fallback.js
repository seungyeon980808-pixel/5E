// 1.7.3(11-30 제보: 윈도우 PC 「선택 모델 gpt-6.1-sol을 사용할 수 없습니다」): 5E는 모델 이름을 코드에 적어 두고(글 AI·라벨 읽기 = gpt-6.1-sol,
// 그림 = gpt-6-luna) 그 컴퓨터의 Codex가 주는 모델 목록에 그 이름이 없으면 멈췄다. 이제 같은 계열(Sol·Luna·Terra·Astra) 안에서
// 그 컴퓨터에 있는 모델로 바꿔 쓴다 — 계열 밖 모델로는 바꾸지 않는다(다른 모델로 몰래 바꾸지 않기, test-ai-error-log).
// 같은 표가 desktop/model-fallback.cjs에도 있다(설치판 길목). 둘이 같아야 한다(desktop/model-fallback.test.cjs가 비교).
// 계열 안 순서 = 없을 때 고르는 순서(새 판 먼저). 있는 모델은 그대로 쓴다.
export const MODEL_FAMILIES = Object.freeze({
  sol: Object.freeze(['gpt-6.2-sol', 'gpt-6.1-sol', 'gpt-6-sol', 'gpt-5.6-sol']),
  luna: Object.freeze(['gpt-6-luna', 'gpt-5.6-luna']),
  terra: Object.freeze(['gpt-6.1-terra', 'gpt-5.6-terra']),
  astra: Object.freeze(['gpt-6.2-astra', 'gpt-6-astra']),
});
export function modelFamily(model) {
  if (typeof model !== 'string') return null;
  const m = /^gpt-[\d.]+-(sol|luna|terra|astra)$/.exec(model.trim());
  return m ? m[1] : null;
}
/** 목록(모델 ID 배열)에 없으면 같은 계열에서 있는 것을 고른다. 고를 것이 없으면 null. */
export function familyFallback(model, available) {
  const ids = new Set((available || []).filter(id => typeof id === 'string'));
  if (!model || ids.has(model)) return null;
  const pinned=/^gpt-(\d+)\.(\d+)-(sol|astra)$/.exec(model);
  if(pinned&&(+pinned[1]>6||+pinned[1]===6&&+pinned[2]>=2))return null;
  const family = modelFamily(model);
  if (!family) return null;
  const known = MODEL_FAMILIES[family].find(id => id !== model && ids.has(id));
  if (known) return known;
  // 표에 없는 새 판(예: gpt-6.3-sol)도 같은 계열이면 쓴다 — 판 번호가 큰 것부터.
  const rank = id => (id.match(/^gpt-([\d.]+)-/)?.[1] || '0').split('.').map(Number);
  const newer = [...ids].filter(id => modelFamily(id) === family).sort((a, b) => { const x = rank(a), y = rank(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (y[i] || 0) - (x[i] || 0); if (d) return d; } return 0; });
  return newer[0] || null;
}
