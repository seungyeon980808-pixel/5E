// 한 차례의 도구 호출 도중에는 모델을 바꾸지 않는다.
export function stageFor(text, { editing=false, draft=false, discuss=false }={}) {
  if (/교정|수정해|고쳐|다듬어/.test(text)) return 'correction';
  if (!discuss && (draft || /출제해|카드로 넣|문항.*(생성해|만들어)/.test(text))) return 'draft';
  if (/자료 분석|기출.*(찾|분석)|성취기준.*(찾|검색)|원문.*(찾|분석)/.test(text)) return 'analysis';
  if (discuss || /설계|구상|아이디어/.test(text)) return 'design';
  return draft || /출제|문항.*(써|만들|생성)/.test(text) ? 'draft' : editing ? 'correction' : 'design';
}
export function modelOrder(order, override, available) {
  if (!override) return order;
  if (!available(override)) throw Object.assign(Error('지정한 단계별 모델의 연결을 확인해 주세요.'),{code:'PROFILE_UNAVAILABLE'});
  return [override,...order.filter(m=>m!==override && m!=='default')];
}
export function needsArbiter(runs) {
  if(runs.length!==2)return false;
  if(runs[0].answer!==runs[1].answer||runs.some(r=>r.proofIssue||r.multiple?.length))return true;
  // 두 풀이가 같은 번호에 동의하고 모두 수정하라고 하면 세 번째 응답으로 통과시킬 수 없다.
  if(runs.every(r=>r.judge==='고치면'))return false;
  return runs.some(r=>r.physics==='오류'||r.judge==='고치면');
}
export const solverProvider = id => id.startsWith('agy:')?'antigravity':
  ['sonnet','opus'].includes(id)?'claude':id.startsWith('gemini')?'gemini':'codex';
