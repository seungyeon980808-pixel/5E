// 12-08 실험(깃발 5e.aiEngine.convertStyle = 'kice', 기본 꺼짐): 교과서 길 그림 변환에 같은 종류 평가원 기출 그림 2장을 「화풍 예시」로 함께 보낸다.
// 사용자: 「그림 생성은 화풍이 잘 나오는데 변환은 무너졌다 — 캡처(레퍼런스) + 검색으로 나온 기출(화풍) → 변환이 낫지 않나」.
// 그림 생성 엔진(js/ai-figure)이 기출 2~3장을 참고 그림으로 붙이는 것과 같은 색인·받기 코드를 쓴다. 고르는 글 AI는 원본을 보고 검색 조건만 낸다(한 번).
// 무엇이든 실패하면 빈 배열(예시 없이 지금처럼 변환한다 — 변환을 실패로 끝내지 않음).
// 그림 엔진 색인·받기는 처음 쓸 때만 불러온다(앱 시작 때 정적 import 금지 — tests/test-ai-engines-lazy-load.mjs).
const figureRetrieve = () => import('./ai-figure/retrieve.js');
const figureFetch = () => import('./ai-figure/reference-images.js');

export const CONVERT_STYLE_REF_COUNT = 2;
export const CONVERT_STYLE_REF_MODEL = 'gpt-6.1-sol';
// 화풍 예시로 쓰지 않는 것: 그래프·지도·사진.
const SKIP_STYLES = new Set(['그래프·표', '지도', '사진·영상']);
export const CONVERT_TEXTURE_LINE = '암석·뼈처럼 사진 같은 물체는 표면 질감을 살린 선화.';
export const CONVERT_FLAT_LINE = '평가원 시험지 그림처럼 단정한 2D 선화로 그린다: 외곽선은 내부선보다 굵게, 사실적 조명·광택·그림자·그라데이션·빗금·점묘·사진 같은 질감은 쓰지 않는다. 회색은 구획·물질을 구분할 때만 고르게 칠한 면으로 쓴다. 암석·흙·나무처럼 사진 같은 물체도 윤곽과 알아볼 수 있는 큰 특징(알갱이·구멍·결·층)만 깔끔한 선과 고른 회색 면으로 그린다.';
export const CONVERT_KICE_LINE = '암석·흙·뼈처럼 사진 같은 물체의 표면도 화풍 예시와 같은 방식으로 그린다.';
export function convertStyleRefNote(firstIndex, count) {
  const nth = ['첫', '두', '세', '네', '다섯'];
  const which = Array.from({ length: count }, (_, i) => `${nth[firstIndex + i] || firstIndex + i + 1} 번째`).join('·');
  return `${which} 첨부는 실제 평가원 기출 그림이다(화풍 예시). 그릴 물체·개수·자리·구도는 첫 번째 원본만 따른다. 기출 그림에 있는 물체·글자·배치는 가져오지 않는다. 선 굵기, 검정 윤곽선, 회색 칠의 진하기 단계, 명암과 질감을 나타내는 방식은 이 기출 그림들과 똑같이 그린다.`;
}
export function styleRefSearchPrompt({ types = [], styles = [] }) {
  return `첨부 그림(교과서 그림 또는 사진)을 평가원 시험지 그림으로 다시 그리려 한다. 화풍 예시로 쓸 실제 기출 그림을 색인에서 찾을 검색 조건을 JSON 하나로만 답한다.
{"subject": "물리학Ⅰ|물리학Ⅱ|화학Ⅰ|화학Ⅱ|생명과학Ⅰ|생명과학Ⅱ|지구과학Ⅰ|지구과학Ⅱ 중 가장 가까운 하나", "style": "${styles.filter(s => !SKIP_STYLES.has(s)).join('|')} 중 첨부를 시험지 그림으로 그렸을 때 맞는 하나", "types": [아래 목록에서 가까운 순서로 1~3개], "keywords": [그림에 나오는 물체·대상 낱말 3~6개]}
그림 종류 목록: ${types.join(' | ')}`;
}

/** 원본 → 화풍 예시 data URL 배열(최대 count장). */
export async function findConvertStyleRefs({ readText, sourceData, signal, count = CONVERT_STYLE_REF_COUNT, loadIndex = null, fetchOne = null } = {}) {
  const started = performance.now();
  const meta = { ids: [], classify: null, ms: 0, error: null };
  try {
    if (typeof readText !== 'function' || !sourceData) throw new Error('글 읽기 연결 없음');
    const { loadFigureIndex, scoreCandidates, tryParseJson } = await figureRetrieve();
    loadIndex ||= loadFigureIndex;
    fetchOne ||= (await figureFetch()).fetchFigure;
    const index = await loadIndex();
    const reply = await readText({ model: CONVERT_STYLE_REF_MODEL, text: styleRefSearchPrompt({ types: index.taxonomy?.types || [], styles: index.taxonomy?.styles || [] }), attachments: [sourceData] });
    if (signal?.aborted) throw new DOMException('작업이 취소되었습니다.', 'AbortError');
    const parsed = tryParseJson(typeof reply?.text === 'string' ? reply.text : '') || {};
    const c = { subject: parsed.subject || '', types: Array.isArray(parsed.types) ? parsed.types : [], keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [], style: typeof parsed.style === 'string' && !SKIP_STYLES.has(parsed.style) ? parsed.style : '회색조 일러스트', wantsPhoto: false };
    meta.classify = c;
    const scored = scoreCandidates(index.tags.filter(t => !SKIP_STYLES.has(t.style)), c, { limit: 12 });
    const out = [];
    for (const { t } of scored) {
      if (out.length >= count) break;
      const data = await fetchOne(t.id, { src: t.src, signal }).catch(error => { if (error?.name === 'AbortError') throw error; return null; });
      if (data) { out.push(data); meta.ids.push(t.id); }
    }
    meta.ms = Math.round(performance.now() - started);
    return { images: out, meta };
  } catch (error) {
    if (error?.name === 'AbortError' || signal?.aborted) throw error;
    meta.error = String(error?.message || error).slice(0, 200); meta.ms = Math.round(performance.now() - started);
    return { images: [], meta };
  }
}
