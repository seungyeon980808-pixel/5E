/* ===== STATE (DESIGN 1-1: data is the single source of truth) ===== */
//
// The whole drawing is one plain data object. SVG is only a projection of it.
// `objects` holds every shape (a rectangle is one object — DESIGN 1-1). The
// render pass paints these; nothing reads back from the SVG DOM.
//
// `viewBox` mirrors the SVG viewBox and is the ONLY coordinate authority
// (DESIGN 1-2). Zoom/pan mutate this, never a CSS transform.

import { createCanvasStore } from "./canvas-image-bounds.js?v=1.7.0-four-session-integration";

export const TEXT_FONT_FAMILY = '"돋움", "Dotum", "Apple SD Gothic Neo", "맑은 고딕", "Malgun Gothic", sans-serif';
// 수식 글꼴: "수식" 글꼴 옵션(EDITOR_FONT_OPTIONS)과 formula 렌더가 쓴다. Latin Modern
// Roman(= LaTeX 기본 수식체 Computer Modern의 오픈판)을 우선하고, 파일 부재 시 뒤쪽
// HWP수식/Times로 fallback한다. @font-face 등록은 css/style.css. isEquationFontFamily가
// 이 값을 그대로 비교하므로, 값만 바꾸면 이탤릭·자간 로직이 자동으로 따라온다.
// 11-24 확인: 한글(HWP) 수식이 실제로 그리는 글자(HYhwpEQ의 특수 영역 글자)는 Computer Modern 모양이라
// Latin Modern과 같다. HYhwpEQ의 보통 자리 글자는 바로 선 Times류뿐이라 앞에 두면 기울임이 가짜로 눕고 θ가 빠진다.
// 그래서 Latin Modern을 맨 앞에 둔다(사용자 확인: 「4m」처럼 숫자 정자·m 기울임 Computer Modern 모양이어야 함).
export const EQUATION_FONT_FAMILY = '"Latin Modern Roman", "Latin Modern Math", "HYhwpEQ", "HWhwpEQ", "Cambria Math", "Times New Roman", "Batang", "바탕", serif';
export const EQUATION_FONT_STYLE = "italic";
export const EQUATION_LETTER_SPACING = "-0.04em";
export const TOOL_LABEL_FONT_FAMILY = EQUATION_FONT_FAMILY;
export const VARIABLE_LABEL_FONT_STYLE = "italic";
export const OBJECT_LABEL_TYPES = ["quantity", "label"];
// 물리량(quantity) 객체 라벨 = 텍스트 도구의 "수식" 글꼴(EQUATION_FONT_FAMILY)과 동일.
// 단일 출처: 수식 글꼴을 그대로 재사용하므로 자동 라벨링과 텍스트 "수식"이 항상 일치한다
// (숫자 정자화·자간도 isEquationFontFamily 경로로 함께 따라온다).
export const OBJECT_LABEL_QUANTITY_FONT_FAMILY = EQUATION_FONT_FAMILY;
// 라벨(물체명·비물리량) 기본 글꼴: 수식과 같은 Latin Modern 정체(A·B·P). 물리량(수식 글꼴 이탤릭)과 구분.
// 일반 텍스트 도구(돋움)와도 분리 — 객체 라벨 "라벨" 종류 + 텍스트 입력기 "라벨" 옵션 공용.
// 11-24 사용자: 신명중명조는 쓰지 않는다. 영문 이름은 한글 수식과 같은 모양(Latin Modern 정자),
// 한글이 섞이면 그 글자는 돋움(맥에 없으면 Apple SD Gothic Neo).
export const OBJECT_LABEL_TEXT_FONT_FAMILY = '"Latin Modern Roman", "Latin Modern Math", "돋움", "Dotum", "Apple SD Gothic Neo", serif';

// 구간 번호(section/region markers)로 쓰인 ASCII I/II/III만 세리프(Times New Roman
// 정체)로 렌더링한다. 물리량 라벨은 labelType 기반(applyObjectLabelFont)으로 따로
// 처리하므로 여기서 건드리지 않는다.
export const ROMAN_NUMERAL_FONT_FAMILY = '"Times New Roman", "Batang", "바탕", serif';

// "구간"(with optional spaces) 뒤에 붙은 I / II / III 만 매칭한다. 라틴 단어 경계
// (뒤가 라틴 글자면 미매칭)로 "구간 Info" 같은 영어 단어는 제외된다.
// 추가로 명시적 매크로 {roman1}~{roman12} 를 지원한다(그룹 3) — "구간" 문맥 없이도
// 영역 이름(I·II·III)을 Times 정체로 쓰고 싶을 때 쓴다. 매크로라 오변환이 없다.
const SECTION_ROMAN_RE = /구간(\s*)(I{1,3})(?![A-Za-z])|\{roman(1[0-2]|[1-9])\}/g;
const ROMAN_NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

// 텍스트를 "구간 로마 숫자 런"과 "일반 런"으로 쪼갠다. 로마 숫자 런이 되는 것은
// "구간 I", "마찰구간 II", "마찰 구간 III"처럼 구간 번호로 쓰인 I/II/III 뿐이다.
// 홀로 선 I, 영어 단어 속 I, 물리량 라벨은 여기서 변환되지 않는다.
// 반환: [{ text, roman }] 런 배열(인접 동종 런은 합쳐짐).
export function splitRomanRuns(text) {
  const s = String(text ?? "");
  const runs = [];
  const push = (str, roman) => {
    if (!str) return;
    const prev = runs[runs.length - 1];
    if (prev && prev.roman === roman) prev.text += str;
    else runs.push({ text: str, roman });
  };
  SECTION_ROMAN_RE.lastIndex = 0;
  let last = 0, m;
  while ((m = SECTION_ROMAN_RE.exec(s))) {
    if (m[3] !== undefined) {
      // {romanN} 매크로: 매크로 전체를 로마 숫자 런으로 치환한다.
      if (m.index > last) push(s.slice(last, m.index), false);
      push(ROMAN_NUMERALS[Number(m[3]) - 1], true);
      last = m.index + m[0].length;
      continue;
    }
    // 로마 토큰은 "구간" + 공백 뒤에서 시작한다. 그 앞(한글 "구간"과 간격 포함)은
    // 일반 텍스트 글꼴을 유지한다.
    const romanStart = m.index + "구간".length + m[1].length;
    if (romanStart > last) push(s.slice(last, romanStart), false);
    push(m[2], true);
    last = romanStart + m[2].length;
  }
  if (last < s.length) push(s.slice(last), false);
  return runs;
}

function normalizeFontFamily(value) {
  return String(value || "")
    .replace(/['"]/g, "")
    .replace(/\s+/g, "")
    .toLowerCase();
}

export function isEquationFontFamily(value) {
  const normalized = normalizeFontFamily(value);
  return normalized === normalizeFontFamily(EQUATION_FONT_FAMILY) ||
    normalized.startsWith("hyhwpeq,");
}

export function resolveTextFontStyle(obj = {}) {
  // 수식 글꼴은 기울임 토글과 무관하게 항상 이탤릭(글자) — 숫자는 렌더 단계에서
  // 정자화된다. (기울임 UI는 제거됨.) 그래서 이 체크를 obj.italic보다 먼저 둔다.
  if (isEquationFontFamily(obj.fontFamily)) return EQUATION_FONT_STYLE;
  if (typeof obj.italic === "boolean") return obj.italic ? "italic" : "normal";
  return obj.fontStyle === "italic" ? "italic" : "normal";
}

/* 자간(letter-spacing). obj.letterSpacing은 **em 단위 수치**다(0 = 글꼴 기본).
   em으로 두는 이유: 글자 크기를 바꿔도 간격 비율이 유지돼야 조판이 안 흐트러진다.
   수식 글꼴은 자체 자간(EQUATION_LETTER_SPACING)이 있으므로, 사용자가 명시적으로
   값을 준 경우에만 그것을 덮는다.

   기준값 메모(2026-07-23 실측): 2026학년도 수능 물리1 17번의 본문 라벨
   "평면에서 수직으로 나오는 방향"을 돋움으로 재현해 맞춰 본 결과 최적은
   자간 -0.01em(사실상 0), 장평 96%였다. 즉 평가원 지면은 자간을 거의 건드리지
   않는다 — 기본값 0을 유지하고, 이 필드는 미세조정용으로만 쓴다. */
export function resolveTextLetterSpacing(obj = {}) {
  const em = Number(obj.letterSpacing);
  if (Number.isFinite(em) && em !== 0) return `${em}em`;
  return isEquationFontFamily(obj.fontFamily) ? EQUATION_LETTER_SPACING : null;
}
export const LETTER_SPACING_MIN = -0.1;
export const LETTER_SPACING_MAX = 0.5;

/* ===== 장평(width scale) =====
 * obj.widthScale = 가로 배율(1 = 100%). 한글(HWP)의 "장평"과 같은 개념이고,
 * 평가원 지면이 실제로 쓰는 조판값이다 — 예: 신명 중고딕 장평 95%, 신그래픽 장평 90%.
 * 실측(2026 수능 물리1 17번 라벨을 돋움으로 재현): 장평 96%에서 자형 유사도가
 * 67.20% → 72.22%로 올라갔다(천장 74.27%의 97%).
 *
 * 구현 주의 — 왜 transform 인가:
 *   textLength+lengthAdjust 는 getBBox 가 반영해줘서 히트테스트가 공짜지만, 자연폭을
 *   정확히 알아야 한다. 내보내기는 DOM 밖에서 새로 그려 getComputedTextLength()를 못 쓰고,
 *   캔버스 측정은 한글은 0% 오차지만 라틴 런(별도 글꼴로 쪼개 그림)에서 -6.6% 어긋난다.
 *   측정이 틀리면 textLength 가 글자를 강제로 눌러 찌그러진다. 그래서 측정이 필요 없는
 *   transform:scale 을 쓰고, 대신 getBBox 소비처를 아래 헬퍼로 보정한다.
 *
 * 적용 범위: text 객체만. formula 는 canvas measureText 기반 자체 레이아웃으로
 * 내보내기 픽셀 일치를 보장하므로 건드리지 않는다. */
export const WIDTH_SCALE_MIN = 0.5;
export const WIDTH_SCALE_MAX = 1.5;
export function resolveTextWidthScale(obj = {}) {
  if (!obj || obj.type !== "text") return 1;
  const v = Number(obj.widthScale);
  if (!Number.isFinite(v) || v <= 0) return 1;
  return Math.max(WIDTH_SCALE_MIN, Math.min(WIDTH_SCALE_MAX, v));
}
/** getBBox()는 요소 자신의 transform을 반영하지 않는다(회전과 같은 함정).
 *  장평이 걸린 text의 bbox를 앵커(obj.x, text-anchor=start) 기준으로 가로 보정한다.
 *  장평이 1이면 입력 bbox를 그대로 돌려주므로 기존 동작과 완전히 동일하다. */
export function scaleBBoxForWidth(obj, bb) {
  const sx = resolveTextWidthScale(obj);
  if (sx === 1) return { x: bb.x, y: bb.y, width: bb.width, height: bb.height };
  const ax = obj.x;
  return { x: ax + (bb.x - ax) * sx, y: bb.y, width: bb.width * sx, height: bb.height };
}

export function textRunStyleFromObject(obj = {}) {
  const italic = typeof obj.italic === "boolean"
    ? obj.italic
    : obj.fontStyle === "italic" || isEquationFontFamily(obj.fontFamily);
  return {
    role: obj.role || "normal",
    fontFamily: obj.fontFamily || DEFAULT_TEXT_FONT,
    fontSize: obj.fontSize || DEFAULT_TEXT_SIZE_MM,
    fontWeight: obj.fontWeight || "normal",
    italic,
    underline: !!obj.underline,
    strikeout: !!obj.strikeout,
    letterSpacing: Number.isFinite(Number(obj.letterSpacing)) ? Number(obj.letterSpacing) : 0,
  };
}

export function normalizeTextRunStyle(style = {}, fallback = {}) {
  const base = textRunStyleFromObject(fallback);
  const italic = typeof style.italic === "boolean"
    ? style.italic
    : style.fontStyle === "italic" || base.italic;
  return {
    // role carries palette-inserted symbol metadata (sectionRoman/quantity). It is
    // the reason a run keeps its own font instead of the object's whole-text font.
    role: style.role || base.role || "normal",
    fontFamily: style.fontFamily || base.fontFamily,
    fontSize: Number.isFinite(style.fontSize) ? style.fontSize : base.fontSize,
    fontWeight: style.fontWeight || (style.bold ? "bold" : base.fontWeight),
    italic,
    underline: typeof style.underline === "boolean" ? style.underline : base.underline,
    strikeout: typeof style.strikeout === "boolean" ? style.strikeout : base.strikeout,
    letterSpacing: Number.isFinite(Number(style.letterSpacing))
      ? Number(style.letterSpacing) : base.letterSpacing,
  };
}

function sameTextRunStyle(a = {}, b = {}) {
  return (a.role || "normal") === (b.role || "normal") &&
    a.fontFamily === b.fontFamily &&
    a.fontSize === b.fontSize &&
    a.fontWeight === b.fontWeight &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.strikeout === b.strikeout;
}

/* ----- symbol-palette run styles (DESIGN: palette inserts STYLED runs) -----
 * A palette button does NOT insert a plain character; it inserts a run carrying
 * its own font metadata via `role`. sectionRoman = Times New Roman upright (구간
 * 번호 I/II/III); quantity = Times New Roman italic (물리량 m/v/F/a/t). These are
 * merged onto the object/draft base style by normalizeTextRunStyle, so size is
 * inherited from the current text while font-family/style come from the role. */
export const SECTION_ROMAN_STYLE = Object.freeze({
  role: "sectionRoman",
  fontFamily: '"Times New Roman", serif',
  fontWeight: "normal",
  italic: false,
});
export const QUANTITY_STYLE = Object.freeze({
  role: "quantity",
  fontFamily: '"Times New Roman", serif',
  fontWeight: "normal",
  italic: true,
});

export function normalizeTextRuns(obj = {}) {
  const sourceRuns = Array.isArray(obj.textRuns) && obj.textRuns.length
    ? obj.textRuns
    : [{ text: obj.text ?? "", style: textRunStyleFromObject(obj) }];
  const out = [];
  for (const run of sourceRuns) {
    const text = String(run?.text ?? "");
    if (!text) continue;
    const style = normalizeTextRunStyle(run?.style || {}, obj);
    const prev = out[out.length - 1];
    if (prev && sameTextRunStyle(prev.style, style)) prev.text += text;
    else out.push({ text, style });
  }
  if (!out.length && (obj.text ?? "") !== "") {
    out.push({ text: String(obj.text ?? ""), style: textRunStyleFromObject(obj) });
  }
  return out;
}

// 텍스트 객체가 "실제 사용자 서식이 담긴 여러 런"을 가지는지 여부. 런이 하나뿐이면
// 그것은 객체 레벨 글꼴 필드(fontFamily/italic/…)를 그대로 복제한 것이라, 일반(plain)
// 렌더 경로와 시각적으로 동일하다. 그리고 그 일반 경로가 "구간 I/II/III" 세리프 처리를
// 담당한다. 선택 글자 서식이 제거되어 새 객체는 다중 런을 만들지 않으며, 오직 예전 저장
// 파일만 다중 런을 가질 수 있다. 그런 경우에만 명시적 런을 보존한다.
export function hasStyledTextRuns(obj = {}) {
  const runs = obj.textRuns;
  if (!Array.isArray(runs) || !runs.length) return false;
  // Multiple runs = real per-run formatting. A single run also counts when it is a
  // palette-inserted symbol (role !== normal), so a lone I/F still renders styled
  // instead of falling back to the plain path (which would drop its Times font).
  if (runs.length > 1) return true;
  const role = runs[0] && runs[0].style && runs[0].style.role;
  return !!(role && role !== "normal");
}

export function textRunsToText(runs = []) {
  return Array.isArray(runs) ? runs.map((run) => String(run?.text ?? "")).join("") : "";
}

/* ===== TEXT FONT OPTIONS (single source for inspector + font modal) =====
 * `css` is used verbatim as both the SVG <text> font-family AND the editor
 * caret font, so draft and committed text always resolve the same font. */
// 11-29: 한글 문서에서 자주 쓰는 글꼴. 맨 앞이 원래 이름(저장·한글 파일에 그대로 남음), 뒤는 이 컴퓨터에 없을 때 비슷한 글꼴.
const HWP_SANS = '"Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
const HWP_SERIF = '"AppleMyungjo", "Noto Serif KR", serif';
export const HWP_KOREAN_FONTS = [
  ["굴림", ["Gulim"], HWP_SANS], ["함초롬바탕", ["HCR Batang", "HCRBatang"], HWP_SERIF], ["함초롬돋움", ["HCR Dotum", "HCRDotum"], HWP_SANS],
  ["한컴바탕", ["Hancom Batang", "HancomBatang"], HWP_SERIF], ["HY신명조", ["HYSinMyeongJo-Medium", "HYSinMyeongJo"], HWP_SERIF],
  ["맑은 고딕", ["Malgun Gothic"], HWP_SANS], ["바탕", ["Batang"], HWP_SERIF], ["돋움", ["Dotum"], HWP_SANS],
  ["나눔명조", ["NanumMyeongjo", "Nanum Myeongjo"], HWP_SERIF], ["나눔고딕", ["NanumGothic", "Nanum Gothic"], HWP_SANS],
].map(([name, aliases, sub]) => ({ name, names: [name, ...aliases], css: [name, ...aliases].map(n => `"${n}"`).join(", ") + ", " + sub }));

export const TEXT_FONTS = [
  // Default: system gothic stack by NAME (no @font-face / no embedding).
  // Windows resolves 돋움; macOS falls back to Apple SD Gothic Neo. Export
  // renders from the exporting machine's installed font (no inlining).
  { label: "돋움 (시스템)",      css: TEXT_FONT_FAMILY },
  { label: "신명중명조",        css: '"신명중명조", "바탕", serif' },
  { label: "IBM Plex Sans KR", css: "'IBM Plex Sans KR', sans-serif" },
  { label: "Noto Sans KR",     css: "'Noto Sans KR', sans-serif" },
  { label: "맑은 고딕",         css: "'Malgun Gothic', sans-serif" },
  { label: "Malgun Gothic",    css: "'Malgun Gothic', sans-serif" },
  { label: "Arial",            css: "Arial, sans-serif" },
  { label: "Times New Roman",  css: "'Times New Roman', serif" },
  { label: "명조 (serif)",      css: "serif" },
  { label: "sans-serif",       css: "sans-serif" },
  { label: "고정폭 (monospace)", css: "monospace" },
  // 11-29: 한글 글꼴(굴림·함초롬…) — 인스펙터·5E_hwp 라벨 글꼴 칸에서도 고른다.
  ...HWP_KOREAN_FONTS.filter(f => f.name !== "맑은 고딕").map(f => ({ label: f.name, css: f.css })),
];
export const DEFAULT_TEXT_FONT = TEXT_FONT_FAMILY;
// On-screen px the new-text caret/glyph targets; converted to world units at
// creation via the true render scale (see tools.js setupTextTool).
export const DEFAULT_TEXT_SIZE_PX = 14;
export const DEFAULT_TEXT_SIZE_MM = 3.7;  // fixed world size (mm), zoom-independent (mirrors PyQt PX_PER_MM)

// Circuit element body length along the p1→p2 axis (mm). FIXED world constant
// (same pattern as DEFAULT_TEXT_SIZE_MM): the body is always this size, so the
// two leads — the leftover wire from each terminal to the centered body — are
// equal by construction. Lead lengths are NEVER stored; they're derived at render.
export const CIRCUIT_BODY_MM = 8;

// Font style presets (font-weight × font-style) for the 글꼴 설정 modal.
export const TEXT_STYLES = [
  { label: "Regular",     fontWeight: "normal", fontStyle: "normal" },
  { label: "Bold",        fontWeight: "bold",   fontStyle: "normal" },
  { label: "Italic",      fontWeight: "normal", fontStyle: "italic" },
  { label: "Bold Italic", fontWeight: "bold",   fontStyle: "italic" },
];

// Typographic size presets (points). Stored fontSize is in WORLD units (mm);
// the UI presents points and converts via MM_PER_PT so 6–72 read naturally.
export const TEXT_SIZE_PRESETS = [6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
// Minimum selectable/typed text size (points). Inputs clamp to this floor.
export const MIN_TEXT_PT = 6;
export const MM_PER_PT = 25.4 / 72;
export const ptToMm = (pt) => pt * MM_PER_PT;
export const mmToPt = (mm) => mm / MM_PER_PT;

/* ----- initial state ----- */
export const state = createCanvasStore({
  // objects: array of { id, type, ...props } — the real drawing data.
  objects: [],

  // Editing-only ruler guides, kept separate from exported objects.
  guides: [],
  selectedGuideId: null,

  // artboard: the page region, single source of truth for its size (DESIGN 1-1).
  // 1 world unit = 1 mm. Centered on world origin, so it spans
  // x ∈ [-w/2, +w/2], y ∈ [-h/2, +h/2] (origin derived as -w/2, -h/2).
  // Default 160×80(1.8.0 결정 D01). Max size is 200×200 (clamped in inspector/section-artboard.js).
  artboard: { w: 160, h: 80 },
  artboardDisplay: "white",
  constrainImagesToArtboard: false,

  // artboardResizeMode: 켜지면 내보내기 영역 지정과 같은 드래그 오버레이에서
  // 새 아트보드 영역을 고른다(js/artboard-resize.js). 완료·취소 후 자동으로 꺼진다.
  artboardResizeMode: false,

  // viewBox: world-space rectangle currently shown (x, y, w, h).
  // Initial view: 160×80 artboard centered at origin with ~10mm margin on each side.
  viewBox: { x: -90, y: -50, w: 180, h: 100 },

  // activeTool: which tool is armed. "V" = select, "R" = rectangle (DESIGN §3).
  // Drawing auto-returns to "V" right after a shape lands (DESIGN 4-3).
  activeTool: "V",

  // draft: the in-progress shape shown live during a drag. null when idle.
  // It is NOT a committed object — on mouse-up it becomes one in `objects`.
  draft: null,

  // draftText: the in-progress text being typed (T tool). Shape:
  //   { x, y, text, fontSize, fontFamily }
  // Displayed through the native textarea while editing so its caret and glyphs
  // share one browser layout. Never exported or saved; commit creates the real
  // text object and ESC discards the draft.
  draftText: null,

  // imageEditSession: transient pre-insertion cleanup for pasted images.
  // Never saved/exported; Ctrl+Enter commits it as one normal image object.
  imageEditSession: null,

  // editingFormulaId: id of the formula object currently open in the inline
  // formula editor (tools.js), or null. Transient — never saved/exported; render
  // skips this object so its committed glyphs don't show behind the input.
  editingFormulaId: null,

  // selectedIds: array of selected object ids; empty = nothing selected.
  selectedIds: [],

  // undoStack / redoStack: each entry is a deep-cloned objects array snapshot.
  // Populated by transform.js; nothing else should touch these directly.
  undoStack: [],
  redoStack: [],

  // groups: array of { id, memberIds: [] }. Objects reference their group via obj.groupId.
  groups: [],

  // targetedId: id of the single group member targeted by double-click (주황색 지목 상태). null when idle.
  targetedId: null,

  // activeLayerId: the layer currently being drawn/edited.
  activeLayerId: 1,

  // layers: ordered list of layers; each shape will reference its layer via obj.layerId.
  layers: [
    { id: 1, name: "레이어 1", visible: true },
    { id: 2, name: "레이어 2", visible: true },
    { id: 3, name: "레이어 3", visible: true },
  ],

  // grid: canvas reference grid (never exported). opacity maps 1-10 → 0.05-1.0.
  grid: { visible: false, opacity: 3, interval: 10 },
  // Editor preference: automatic edge/center alignment; Shift remains explicit.
  autoSnap: false,

  // ===== 다중 페이지(아트보드) — 스왑 방식 =====
  // 활성 페이지의 데이터는 위 s.objects/s.guides/s.layers/s.artboard(그 자리 그대로)에
  // 있고, 나머지(순서·이름·문항 메타 포함 전체 기록)는 pages[]에 보관한다. 페이지 전환
  // 시 현재 4필드를 활성 page 기록에 써넣고(writeBack) 대상 page의 4필드를 top-level로
  // 꺼내온다. 그래서 render/pick/transform/snap 등 다른 모듈은 무수정으로 유지된다.
  // 각 page = { id, name, meta:{ number, points }, objects, guides, layers, artboard }.
  // pages는 pages.js initPages()가 최초 1개(현재 top-level을 감싼)로 채운다.
  pages: [],
  activePageId: null,
});
