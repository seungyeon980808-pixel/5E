import {clone} from './model.js';
// 한글로 보내는 문항(전달용 데이터)과 시트에서만 쓰는 편집 상태를 나눈다.
// - typeset: 저장한 조판 문서(수 MB base64). 전달 묶음에는 packet.typeset으로 따로 한 번만 실린다 — 문항 안에 두면 같은 바이트가 두 번 간다.
// - references: 근거 연결(자료 원문 쪽수). 한글 문서에는 찍히지 않는다.
// - workflow: 초안·검토 중·완성 단계 표시.
// 셋 다 조판 지문(typesetMatches의 예전 지문 포함)에서 빠지는 값이라, 빼도 받는 쪽 조판 확인 결과는 같다.
// 번호·배점·발문·수식·구성(표·그림·〈보기〉)·선지·정답·해설 같은 내용은 그대로 둔다.
export const EDIT_STATE_KEYS=Object.freeze(['typeset','references','workflow']);
export function transferQuestion(value){
  const {typeset,references,workflow,...content}=value||{};
  // references는 형식 검사(validate)가 배열을 요구해 빈 배열로 둔다.
  return {...clone(content),references:[]};
}
