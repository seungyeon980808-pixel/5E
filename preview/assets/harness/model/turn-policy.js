// 모드 전환·승인 판단·대화 라우팅의 공통 규칙. 화면·저장소를 건드리지 않는 순수 함수만 둔다.
export const FLOWS = ['direct', 'ask', 'manual'];
export const PERM_KEY = '5e.harness.permission';

// 저장된 값(ui 객체) → 'direct' | 'ask' | 'manual'
export const flowOf = s => s?.askSteps ? 'manual' : s?.permission === 'direct' ? 'direct' : 'ask';
// 'manual'은 permission이 ask이고 askSteps가 켜진 상태. 알 수 없는 값은 ask로 본다.
export function setFlow(s, v) {
  s.permission = v === 'direct' ? 'direct' : 'ask';
  s.askSteps = v === 'manual';
  return s;
}
// 승인 판단에 쓰는 권한: manual도 변경은 ask(제안 후 승인)로 다룬다.
export const permissionOf = s => flowOf(s) === 'direct' ? 'direct' : 'ask';
export const isFlow = v => FLOWS.includes(v);
export const nextFlow = cur => FLOWS[(FLOWS.indexOf(cur) + 1) % FLOWS.length];

export function initialFlow(storage) {
  try {
    const v = (storage ?? globalThis.localStorage)?.getItem(PERM_KEY);
    if (isFlow(v)) return v;
  } catch { /* 저장소 없음 */ }
  return 'ask';
}

// 일하는 중·초안 쓰는 중·고르는 중·엔진이 도는 중에는 모드를 바꾸지 않는다.
export function canSetFlow(v, {busy, drafting, agentActive, choosing} = {}) {
  return isFlow(v) && !busy && !drafting && !agentActive && !choosing;
}

// 홈에서 아직 고르지 않았으면 앱 설정 기본값, 아니면 그 대화의 값.
export const flowForSettings = (s, {home, storage} = {}) => home && !s?.permission ? initialFlow(storage) : flowOf(s);

// 단계별 선택(manual)을 먼저 물어야 하는가.
export function needsManualChoice({answering, busy, askSteps, mode, target, discussOnly, wantsDraft, hasUserMessage, wantsApply}) {
  if (answering || busy || !askSteps || target) return false;
  if (!['exam', 'q'].includes(mode) || discussOnly) return false;
  return !!(wantsDraft || (!hasUserMessage && !wantsApply));
}

// 보내기 라우팅. 반환 action:
//  'ignore'        아무것도 안 함
//  'reject-images' 일하는 중 그림 첨부 거절(안내 글 필요)
//  'reject-legacy-images' 옛 엔진 문항 대화에 그림 첨부 거절
//  'queue'         대기열에 넣기
//  'steer'         진행 중인 차례에 끼워 넣기
//  'send'          지금 보내기
export function routeTurn({busy, busyMode, hasImages, agentOn, target, run}) {
  if (hasImages && busy) return 'reject-images';
  if (hasImages && !agentOn && target) return 'reject-legacy-images';
  if (busy && busyMode === 'queue') return 'queue';
  if (busy) return agentOn && run && run.sub === target ? 'steer' : 'ignore';
  return 'send';
}

// 대기열에서 꺼낸 말이 아직 보낼 수 있는 대상인가. target이 없으면 시험지 전체 대화.
export const targetExists = (target, questions) => !target || !!questions?.some(q => q?.id === target);
