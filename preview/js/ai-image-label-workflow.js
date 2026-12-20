/** Explicit input choices travel together through request, cache and recovery. */
export const IMAGE_LABEL_WORKFLOW_VERSION = '1.3.0';
// 강조틀·확대 표시는 선택과 무관하게 항상 제거한다(1.2.0). 1.1.0으로 저장된 작업도 그대로 연다.
export const IMAGE_EMPHASIS_REMOVAL_CONTRACT = '강조틀(원·타원·사각형 등 특정 부분을 둘러 강조하는 테두리)·확대 연결선·확대 범위를 나타내는 회색 면은 원본 교재의 강조 표시이므로 보조선·화살표 선택과 무관하게 항상 제거한다. 보존 표식이나 보존 목록에 있어도 제거하고, 강조틀이 둘러싼 실제 물체와 그 아래 가려진 실제 구조는 주변과 같게 이어 그린다.';
// 1.3.0(11-10 사용자 결정 「라벨 켬·끔만 고르면 AI가 그림마다 가장 나은 방식으로 복구」): 지우기 어려운 글자 처리(hardText)를
// 설정으로 고를 수 있게 하고, 기본값은 auto(막힌 까닭을 보고 코드가 고름)다.
export function normalizeImageLabelWorkflow(value, { requireExplicit = false } = {}) {
  const v = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const imageKind = ['exam', 'general'].includes(v.imageKind) ? v.imageKind : null;
  const labelResult = ['remove', 'restore-editable'].includes(v.labelResult) ? v.labelResult : null;
  const validVersion = v.version === undefined || ['1.0.0', '1.1.0', '1.2.0', IMAGE_LABEL_WORKFLOW_VERSION].includes(v.version);
  const validPolicies = (v.auxiliaryMarks === undefined || ['keep', 'remove'].includes(v.auxiliaryMarks))
    && (v.scientificArrows === undefined || ['keep', 'remove'].includes(v.scientificArrows))
    && (v.verificationMode === undefined || ['full', 'draft-first'].includes(v.verificationMode))
    && (v.hardText === undefined || ['auto', 'keep', 'erase', 'ai'].includes(v.hardText));
  const explicit = Boolean(imageKind && labelResult && validVersion && validPolicies && v.explicit !== false);
  if (requireExplicit && !explicit) throw new TypeError('이미지 종류와 라벨 처리 선택을 확인해야 합니다. 이전 작업의 처리 정책을 자동으로 추측하지 않습니다.');
  return Object.freeze({ version: IMAGE_LABEL_WORKFLOW_VERSION, imageKind, labelResult,
    verificationMode: v.verificationMode === 'draft-first' ? 'draft-first' : 'full',
    auxiliaryMarks: ['keep', 'remove'].includes(v.auxiliaryMarks) ? v.auxiliaryMarks : 'keep',
    scientificArrows: ['keep', 'remove'].includes(v.scientificArrows) ? v.scientificArrows : 'keep',
    hardText: ['auto', 'keep', 'erase', 'ai'].includes(v.hardText) ? v.hardText : 'auto', explicit });
}
// 11-10: 원본 종류별 기본 라벨 처리. 기출(exam)은 라벨 복원(켬), 교과서(general)는 라벨 삭제. 설정 화면 UI는 그대로 둔다.
// 11-11 사용자 결정: 라벨 복원은 기출·교과서 모두 기본 끄기(베타). 켜는 것은 사용자가 직접.
// 12-07 밤 사용자 결정(「디폴트를 라벨 복원으로 해 줘」): 기출·교과서 모두 기본 켜기. 끄는 것은 사용자가 직접.
export function defaultLabelResultFor(imageKind) {
  return 'restore-editable';
}
// 11-10: 원본 종류를 고른 뒤에도 기본 라벨 처리를 맞춘다. 사용자가 이 작업의 라벨 복원 설정을 직접 바꾼 적이 있으면(touched) 그대로 둔다.
export function labelResultAfterKindChange({ imageKind, current = '', touched = false } = {}) {
  if (touched || !['exam', 'general'].includes(imageKind)) return current;
  return defaultLabelResultFor(imageKind);
}
export function buildImageLabelWorkflowContract(value) {
  const p = normalizeImageLabelWorkflow(value, { requireExplicit: true });
  return `[5e-image-label-workflow v${p.version}]\n이미지 종류: ${p.imageKind}. 라벨 결과: ${p.labelResult}.\n${p.imageKind === 'exam'
    ? '기출 원본 보존: 전체 이미지 생성·스타일 변환 금지. 확인된 국소 제거 마스크 안에서만 처리하고 마스크 밖 디코딩 픽셀을 정확히 보존한다. 국소 복원은 필요시 최대 1회이며 실패를 전체 생성으로 대체하지 않는다.'
    : '일반 이미지: 확정한 같은 라벨 제거 계획을 최초 스타일 변환 1회에 적용한다. 기본 자동 추가 교정은 0회이며 그림 정밀 복원은 별도 사용자 선택이다.'}\n라벨 글자와 소속 지시선 전체·접점·화살촉·채운 점·빈 원 끝점은 항상 함께 제거한다. 보조선 또는 과학적 화살표 유지 옵션은 라벨 소속 제거를 뒤집지 않는다.\n기타 보조선: ${p.auxiliaryMarks}. ${IMAGE_EMPHASIS_REMOVAL_CONTRACT} 과학적 힘·운동·혈류·전류 화살표: ${p.scientificArrows}. 실제 관·혈관·배선·물체 윤곽·눈금과 그래프 내부 표기는 보존한다. 소속이 불확실하면 임의 삭제하지 않고 검수 대상으로 남긴다.\n원본 분석과 제거 계획은 한 번 확정한다. ${p.labelResult === 'restore-editable' ? `원본에 있던 라벨만 기존 5E 편집 객체로 복원한다. ${p.verificationMode === 'draft-first' ? '로컬 편집 초안을 먼저 제공하고 최종 연결·품질 검수는 사용자 선택으로 수행한다. 미검수 초안을 자동 승인하지 않는다.' : '최종 후보의 연결 대상 대응을 확인한다.'}` : '편집 라벨을 생성하지 않는다.'}`;
}
