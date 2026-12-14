// 12-14: 작업의 출처(기출 'exam' / 교과서 'general')를 정하는 차례 — 순수 함수(DOM 없음).
// 1) 사용자가 고른 값(작업의 imageLabelWorkflow.imageKind)은 호출한 쪽이 먼저 쓴다(여기로 오지 않음).
// 2) 가져온 곳으로 아는 출처(라이브러리 메타·한글 그림·사용자 선택을 실어 보낸 imageKind) — 색 판단보다 앞선다.
// 3) 출처를 모를 때만 넣을 때 해 둔 색 판단(detectedSourceKind). 애매하면 교과서(12-07 저녁 사용자 결정).
// 전에는 작업을 다시 열거나 한꺼번에 변환할 때 2)를 건너뛰어, 라이브러리 기출 그림이 판단 기록이 없다는 까닭으로 교과서가 됐다.
import { sourceImageKind } from './ai-settings-panel.js?v=1.7.0-four-session-integration';

export function knownTaskImageKind(attachments = []) {
  for (const item of Array.isArray(attachments) ? attachments : []) {
    const kind = item && typeof item === 'object' ? sourceImageKind(item) : '';
    if (kind) return kind;
  }
  return '';
}

// 돌려줌: { kind: 'exam'|'general'|'', reason: 'source'|'color'|'ambiguous'|'' } — kind가 ''이면 아직 판단 전(호출한 쪽이 정함).
export function fallbackTaskImageKind(attachments = []) {
  const known = knownTaskImageKind(attachments);
  if (known) return { kind: known, reason: 'source' };
  const found = (Array.isArray(attachments) ? attachments : []).find(item => item?.detectedSourceKind)?.detectedSourceKind;
  if (found === 'exam' || found === 'general') return { kind: found, reason: 'color' };
  if (found === 'ambiguous') return { kind: 'general', reason: 'ambiguous' };
  return { kind: '', reason: '' };
}
