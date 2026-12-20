// 12-14: 5E 클립보드 항목이 품은 출처(기출/교과서)를 AI 창 참고 그림 모양({sourceKind, source})으로 꺼낸다.
// 순수 함수만 둔다(DOM 없음). drawer.js clipAiReference와 ai-panel.js clipReferenceFor가 같은 규칙을 쓴다.
//
// 출처가 사라지던 길:
// - 한글 시험지(5E_hwp)에서 복사한 그림은 origin 없이 source:'5E_hwp'만 남아 클립보드를 거치면 'clipboard'(모르는 그림)가 됐다 —
//   한글 그림을 AI 창으로 바로 열 때는 'exam-figure'(기출)이다.
// - 캔버스에서 복사한 라이브러리 그림은 객체(objects[0].sourceMetadata)에 문서 출처가 있는데 origin이 비면 버려졌다.
const ORIGIN_KIND_LIMIT = 40;
const EXAM_CLIP_SOURCES = new Set(['5E_hwp']);

function plainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

export function clipItemSourceOrigin(item) {
  const origin = plainObject(item?.origin);
  const originKind = typeof origin?.sourceKind === 'string' ? origin.sourceKind.slice(0, ORIGIN_KIND_LIMIT) : '';
  const originSource = plainObject(origin?.source);
  if (originKind || originSource) return { sourceKind: originKind || 'clipboard', ...(originSource ? { source: originSource } : {}) };
  const objects = Array.isArray(item?.objects) ? item.objects : [];
  const meta = objects.length === 1 && objects[0]?.type === 'image' ? plainObject(objects[0].sourceMetadata) : null;
  if (meta) return { sourceKind: typeof meta.sourceKind === 'string' && meta.sourceKind ? meta.sourceKind.slice(0, ORIGIN_KIND_LIMIT) : 'unified-library', source: meta };
  if (EXAM_CLIP_SOURCES.has(String(item?.source || ''))) return { sourceKind: 'exam-figure' };
  return { sourceKind: 'clipboard' };
}
