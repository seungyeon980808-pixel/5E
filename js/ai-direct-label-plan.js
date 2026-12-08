import { getFormulaScriptSpans } from './formula.js?v=1.7.0-four-session-integration';
import { isStackedFractionLabel, vulgarFractionFormula } from './ai-label-typography.js?v=1.7.0-four-session-integration';
// 11-10: 원본 그림 한 장을 AI에 보내 글자 묶음 목록을 받는 텍스트 전용 호출의 순수 로직.
// 브라우저·DOM 의존이 없어 Node 테스트에서 바로 돌린다. 캔버스 삽입은 createEditableImageLabelObjects가 한다.

export const LABEL_READ_PROMPT = `최우선 규칙: 글자는 그림에 보이는 그대로 옮긴다. 「스타이로폼」을 「스티로폼」으로 고치지 않는 것처럼, 맞춤법·띄어쓰기·외래어 표기를 절대 바꾸지 않는다.
이 시험 그림 속 글자 묶음을 모두 찾아 JSON 배열로만 답해. 다른 말은 쓰지 마.
각 항목: {"text": 원래 글자 그대로(숫자 첨자는 ₁ ² 같은 유니코드, 글자 첨자는 아래첨자 _{ }·위첨자 ^{ }로, 예: I_{직}, v_{x}, E_{p}, 원문자는 ㉠ ⓐ처럼), "kind": "ko"(한글) | "en"(점·물체 이름인 영어 대문자·소문자, 예: A, B, p) | "qty"(물리량 기호, 대문자도 포함, 예: R, V, I, F, ρ₁, v, m, I_{직}) | "math"(숫자·단위·화학식, 예: 0.5 m, 22°C, H₂O(s)), "x","y","w","h": 글자만 감싸는 상자(그림 왼쪽 위 기준 0~1 비율), "leader": 이 글자에서 나가 다른 물체를 가리키는 지시선이 있으면 {"x1","y1": 글자 쪽 끝, "x2","y2": 가리키는 쪽 끝}(0~1 비율), 없으면 null}.
길이·각도를 나타내는 치수선이나 각도 호는 지시선이 아니다.
그림 밖의 본문 문장, 캡처 가장자리에서 잘린 글자 조각(예: 「선택한다.」「고,」), 제목·문항 번호·보기·설명 문장은 라벨이 아니므로 넣지 않는다. 그림 속 물체를 가리키는 이름·기호·값만 넣는다.`;

export const DIRECT_LABEL_KINDS = Object.freeze(['ko', 'en', 'qty', 'math']);
export const DIRECT_LABEL_MAX_ITEMS = 128;
const MAX_TEXT = 80;
const CHEMICAL_RE = /[A-Z][a-z]?[₀-₉]|\((s|l|g|aq)\)/;
// 11-14: 글자 첨자(_{ }·^{ })가 있는 라벨은 수식 라벨로 — 「I직」처럼 평평한 정체로 나오던 것(I_{직}: 기울임 I + 정체 아래첨자 「직」).
const MATH_SCRIPT_RE = /[_^](?:\{[^}]+\}|[^\s{}])/;
const scriptRole = text => /[가-힣]/.test(text) ? 'text' : /^[+−-]?[\d.,]+$/.test(text) ? 'number' : 'quantity';
const BARE_NUMBER_RE = /^[+−-]?\d+(?:[.,]\d+)*$/;

const clamp01 = value => Math.min(1, Math.max(0, value));
const finite = value => typeof value === 'number' && Number.isFinite(value);

function normalizeLeader(value) {
  if (!value || typeof value !== 'object') return null;
  const keys = ['x1', 'y1', 'x2', 'y2'];
  if (!keys.every(key => finite(value[key]))) return null;
  return { x1: clamp01(value.x1), y1: clamp01(value.y1), x2: clamp01(value.x2), y2: clamp01(value.y2) };
}

// AI 답에서 JSON 배열을 꺼낸다. ```json 울타리와 앞뒤 군말을 견딘다. 못 읽으면 [].
export function parseLabelRead(text) {
  if (typeof text !== 'string') return [];
  const unfenced = text.replace(/```(?:json)?/gi, '');
  const start = unfenced.indexOf('[');
  const end = unfenced.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  let raw;
  try { raw = JSON.parse(unfenced.slice(start, end + 1)); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const items = [];
  for (const value of raw) {
    if (items.length >= DIRECT_LABEL_MAX_ITEMS) break;
    if (!value || typeof value !== 'object') continue;
    const label = typeof value.text === 'string' ? value.text : '';
    if (!label.trim() || label.length > MAX_TEXT) continue;
    if (!DIRECT_LABEL_KINDS.includes(value.kind)) continue;
    if (!['x', 'y', 'w', 'h'].every(key => finite(value[key]))) continue;
    const x = clamp01(value.x), y = clamp01(value.y);
    const w = Math.min(clamp01(value.w), 1 - x), h = Math.min(clamp01(value.h), 1 - y);
    if (!(w > 0) || !(h > 0)) continue;
    const leader = normalizeLeader(value.leader);
    if (!leader && isBodyTextFragment(label, { x, y, w, h })) continue;
    items.push({ text: label, kind: value.kind, x, y, w, h, leader, ...(value.onDimensionLine === true ? { onDimensionLine: true } : {}) });
  }
  return items;
}

// 12-08 사용자: 캡처 가장자리에 걸친 본문 조각(「선택한다.」「고,」「커의」)이 라벨로 살아나는 것을 뺀다.
// 지시선이 있는 라벨은 그대로 둔다. 한글이 든 글자만 본다: ① 문장처럼 끝남(~한다·~된다·다. 또는 끝 쉼표·마침표)
// ② 그림 가장자리(1.2% 안)에 닿은 두 글자 이상 한글 — 단 (가)·㉠ 같은 표지는 남긴다.
const EDGE = 0.012;
const SENTENCE_END_RE = /(?:[한된있없였었았는진준낸른린킨]다|다\.|[가-힣][,.。])\s*$/;
const MARKER_RE = /^\(?[가-하]\)?$|^[㉠-㉭ⓐ-ⓩ]$/;
export function isBodyTextFragment(text, box) {
  const t = String(text || '').trim();
  if (!/[가-힣]/.test(t) || MARKER_RE.test(t)) return false;
  if (SENTENCE_END_RE.test(t)) return true;
  const touches = box.x <= EDGE || box.y <= EDGE || box.x + box.w >= 1 - EDGE || box.y + box.h >= 1 - EDGE;
  return touches && t.replace(/[^가-힣]/g, '').length >= 2;
}

// 종류 → 라벨 글자 역할(LABEL_TYPOGRAPHY_ROLES, js/ai-label-typography.js).
export function directLabelRole(item) {
  if (item.kind === 'ko') return 'text';
  if (item.kind === 'en') return 'name';
  if (item.kind === 'qty') return 'quantity';
  if (CHEMICAL_RE.test(item.text)) return 'chemical';
  if (BARE_NUMBER_RE.test(item.text.trim())) return 'number';
  return 'unit';
}

// 읽은 항목 → createEditableImageLabelObjects 입력({ labels }). 좌표는 원본 그림 0~1 비율 그대로.
export function labelReadToEditablePlan(items) {
  const labels = (Array.isArray(items) ? items : []).slice(0, DIRECT_LABEL_MAX_ITEMS).map((item, index) => {
    const position = { x: item.x + item.w / 2, y: item.y + item.h / 2 };
    const leader = item.leader;
    // 12-08 사용자: 분수(1/6 g·½)·루트(√3l)는 읽은 명세에서부터 수식으로 — 옮기거나 고쳐 다시 그려도 수식 그대로 남는다.
    const text = vulgarFractionFormula(item.text) ?? item.text;
    const converted = text !== item.text;
    const formula = converted || MATH_SCRIPT_RE.test(text);
    const role = converted ? (/[A-Za-zα-ωθ]/u.test(item.text.replace(/√/g, '')) ? 'quantity' : 'number')
      : formula ? (CHEMICAL_RE.test(text) ? 'chemical' : 'quantity') : directLabelRole(item);
    const scriptStyles = formula ? getFormulaScriptSpans(text).map(span => ({ start: span.start, end: span.end, kind: span.kind, role: scriptRole(span.text) })) : null;
    return {
      id: 'L' + index,
      scope: 'general',
      contentMode: formula ? 'formula' : 'plain',
      mode: leader ? 'leader' : 'text',
      text,
      position,
      anchor: leader ? { x: leader.x2, y: leader.y2 } : position,
      typography: { role, bounds: { x: item.x, y: item.y, w: item.w, h: item.h }, ...(scriptStyles?.length ? { scriptStyles } : {}) },
      // 11-10: 라벨마다 자기 원본 글자 상자 높이로 글자 크기를 정한다(상자 높이 × LABEL_BOX_FONT_RATIO 0.95 ≈ 글자 크기, 그림 높이 비율. 11-11 0.85→1.05, 12-08 0.95).
      // sizeFromBox: 넣을 때 1.8~8mm로 자른다(createEditableImageLabelObjects).
      measuredSize: labelBoxFontRatio(item),
      sizeFromBox: true,
    };
  });
  // 12-08 사용자 「분수 라벨 글씨가 왜 이렇게 크냐」: 세로 분수(1/2·½·l/2) 상자는 분자·분모 두 줄 높이라 한 줄 글자로 보면 두 배가 된다.
  // 다른 라벨이 있으면 그 가운데 크기를, 없으면 상자 높이의 0.45를 한 줄 높이로 쓴다.
  const plain = labels.filter(label => !isStackedFractionLabel(label.text) && label.measuredSize > 0).map(label => label.measuredSize).sort((a, b) => a - b);
  const median = plain.length ? plain[Math.floor((plain.length - 1) / 2)] : null;
  for (const label of labels) if (isStackedFractionLabel(label.text) && label.measuredSize > 0) label.measuredSize = median ?? label.measuredSize * .45;
  return { labels };
}

// 11-11 사용자 「라벨 글씨가 작다」: 읽은 글자 상자 높이는 글꼴 크기(em)보다 작다(한글 ≈ 0.95em, 영문 대문자 ≈ 0.7em) —
// 0.85를 곱하면 원본보다 작게 나왔다. 1.05로 원본 글자 크기에 맞춘다(규칙: 원본 ±15%).
export const LABEL_BOX_FONT_RATIO = 0.95; // 12-08: 1.05에서 10% 줄임(사용자: 라벨 조금 크다)
// 글자 상자 높이(그림 높이 비율, 여러 줄이면 한 줄 높이) × LABEL_BOX_FONT_RATIO(0.95). 상자 높이가 없으면 null.
export function labelBoxFontRatio(item) {
  const h = Number(item?.h ?? item?.typography?.bounds?.h);
  if (!(h > 0)) return null;
  const lines = Math.max(1, String(item?.text ?? item?.label?.text ?? '').split('\n').length);
  return (h / lines) * LABEL_BOX_FONT_RATIO;
}

// 라벨 글자 높이(mm): 읽은 상자 높이의 중앙값 × 그림 높이, 1.8~8mm로 자른다(ai-label-composite.js와 같은 범위).
// 읽은 항목이 없거나 그림 높이가 잘못되면 null(호출부 기본값 사용).
export function labelSizeMm(items, imageHeightMm) {
  if (!Array.isArray(items) || !items.length || !(imageHeightMm > 0)) return null;
  const heights = items.map(item => item.h).filter(finite).sort((a, b) => a - b);
  if (!heights.length) return null;
  const mid = Math.floor(heights.length / 2);
  const median = heights.length % 2 ? heights[mid] : (heights[mid - 1] + heights[mid]) / 2;
  return Math.min(8, Math.max(1.8, median * imageHeightMm));
}
