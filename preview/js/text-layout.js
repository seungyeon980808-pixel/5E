/* ===== 캔버스 글자 배치: 쓰기 방향 · 가로 정렬 · 세로 정렬 (12-14, 시안 5E-개편비교.html 「한글과 캔버스」) =====
 * 글자 객체(type:"text") 하나의 배치 규칙만 담은 순수 모듈 — 그리기(render/labels.js)·도구 줄·불러오기가 같이 쓴다.
 *
 *  · textOrient: "vertical"(세로쓰기) | 없음(가로쓰기). 이미 있던 필드 그대로 — 회전(rotation)과 따로 논다.
 *    세로쓰기는 글자를 세운 채 한 자씩 아래로 쌓고, 회전은 그 묶음 전체를 돌린다.
 *  · textAlign:  "left" | "center" | "right"  — (x, y) 기준점이 글자 묶음의 왼쪽·가운데·오른쪽 어디인가.
 *  · textVAlign: "top" | "middle" | "bottom"  — 기준점이 위·가운데·아래 어디인가.
 *    없으면 옛 파일과 똑같이 그린다: 가로쓰기는 왼쪽·위(앵커=왼쪽 위), 세로쓰기는 가운데·위(앵커=기둥 가운데 위).
 *    기본값이면 필드를 지운다(부재 = 기본) — 저장 파일을 깨끗하게, 구버전 앱에서도 같은 자리에 보이게.
 *  · 회전·장평은 지금처럼 기준점(x, y)을 축으로 한다. 정렬을 바꿀 때는 화면의 글자 묶음이 제자리에 남도록
 *    기준점을 옮긴다(relayoutText) — 여러 줄은 줄끼리 왼쪽·가운데·오른쪽으로 맞춰지고, 고친 뒤 늘어나는 방향이 바뀐다. */

export const TEXT_ALIGNS = Object.freeze(["left", "center", "right"]);
export const TEXT_VALIGNS = Object.freeze(["top", "middle", "bottom"]);
export const TEXT_WRITINGS = Object.freeze(["horizontal", "vertical"]);

const DEFAULT_SIZE_MM = 4.2;
const LINE_GAP = 1.4;      // 가로 여러 줄 간격 = renderText tspan dy
const COLUMN_GAP = 1.05;   // 세로쓰기 글자 간격 = renderText 세로 tspan dy
const FRAC = { left: 0, center: 0.5, right: 1, top: 0, middle: 0.5, bottom: 1 };
const ANCHOR = { left: "start", center: "middle", right: "end" };

export const writingOf = (obj) => (obj?.textOrient === "vertical" ? "vertical" : "horizontal");
export const alignOf = (obj) => (TEXT_ALIGNS.includes(obj?.textAlign) ? obj.textAlign : writingOf(obj) === "vertical" ? "center" : "left");
export const valignOf = (obj) => (TEXT_VALIGNS.includes(obj?.textVAlign) ? obj.textVAlign : "top");

const sizeOf = (obj) => (Number(obj?.fontSize) > 0 ? Number(obj.fontSize) : DEFAULT_SIZE_MM);
const isWide = (code) =>
  (code >= 0x1100 && code <= 0x11ff) || (code >= 0x3000 && code <= 0x9fff) ||
  (code >= 0xac00 && code <= 0xd7a3) || (code >= 0xf900 && code <= 0xfaff) || (code >= 0xff00 && code <= 0xffef);

/** 그릴 글자 줄(가로) 또는 글자(세로) 수 — renderText와 같은 규칙. */
export function textUnits(obj) {
  const text = String(obj?.text ?? "");
  return writingOf(obj) === "vertical" ? Math.max(1, Array.from(text.replace(/\n/g, "")).length) : Math.max(1, text.split("\n").length);
}

/** 글자 묶음의 장평 적용 전 너비·높이(mm). 너비는 measuredWidth(getBBox)가 있으면 그 값을 쓴다. */
export function textBlockSize(obj, measuredWidth = null) {
  const fs = sizeOf(obj);
  const n = textUnits(obj);
  if (writingOf(obj) === "vertical") return { w: fs, h: fs + (n - 1) * fs * COLUMN_GAP };
  let w = Number(measuredWidth);
  if (!(w > 0)) {
    let maxEm = 0;
    for (const line of String(obj?.text ?? "").split("\n")) {
      let em = 0;
      for (const ch of line) em += isWide(ch.codePointAt(0)) ? 1 : 0.6;
      maxEm = Math.max(maxEm, em);
    }
    w = maxEm * fs;
  }
  return { w, h: fs + (n - 1) * fs * LINE_GAP };
}

/** renderText가 쓸 값: text-anchor, 글자(기둥) x, 첫 줄 y. 회전·장평의 축은 그대로 (obj.x, obj.y). */
export function textRenderAnchor(obj) {
  const x = Number(obj?.x) || 0, y = Number(obj?.y) || 0;
  const fs = sizeOf(obj);
  const vertical = writingOf(obj) === "vertical";
  const align = alignOf(obj), valign = valignOf(obj);
  const { h } = textBlockSize(obj, 1);
  const top = y - FRAC[valign] * h;
  if (vertical) return { anchor: "middle", x: x + (0.5 - FRAC[align]) * fs, y: top, vertical };
  return { anchor: ANCHOR[align], x, y: top, vertical };
}

/** 저장 파일·붙여넣기에서 온 값을 다듬는다: 모르는 값·기본값 필드는 지운다. 객체를 그 자리에서 고친다. */
export function normalizeTextLayout(obj) {
  if (!obj || obj.type !== "text") return obj;
  if (obj.textOrient !== "vertical") delete obj.textOrient;
  const defAlign = obj.textOrient === "vertical" ? "center" : "left";
  if (!TEXT_ALIGNS.includes(obj.textAlign) || obj.textAlign === defAlign) delete obj.textAlign;
  if (!TEXT_VALIGNS.includes(obj.textVAlign) || obj.textVAlign === "top") delete obj.textVAlign;
  return obj;
}

const rotate = (dx, dy, deg) => {
  const r = (Number(deg) || 0) * Math.PI / 180;
  if (!r) return { x: dx, y: dy };
  const c = Math.cos(r), s = Math.sin(r);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
};

/**
 * 배치를 바꾼 새 필드를 돌려준다(객체는 고치지 않음). patch = { writing?, align?, valign? }.
 * 화면의 글자 묶음 왼쪽 위 모서리가 제자리에 남도록 x, y를 옮긴다(회전·장평 반영).
 * measuredWidth: 지금 그려진 가로 글자 너비(장평 전). 세로쓰기로 바꿀 때 새 너비는 글자 크기라 따로 안 잰다.
 */
export function relayoutText(obj, patch = {}, { measuredWidth = null, widthScale = 1 } = {}) {
  const before = { ...obj };
  const after = { ...obj };
  if (patch.writing) {
    if (patch.writing === "vertical") after.textOrient = "vertical"; else delete after.textOrient;
    // 쓰기 방향만 바꾸면 정렬은 사용자가 고른 값을 지킨다(고른 적 없으면 그 방향의 기본).
  }
  if (patch.align) after.textAlign = patch.align;
  if (patch.valign) after.textVAlign = patch.valign;
  normalizeTextLayout(after);
  const ws = Number(widthScale) > 0 ? Number(widthScale) : 1;
  const b0 = textBlockSize(before, measuredWidth);
  const b1 = writingOf(after) === writingOf(before) ? b0 : textBlockSize(after, null);
  const o0 = rotate(-FRAC[alignOf(before)] * b0.w * ws, -FRAC[valignOf(before)] * b0.h, obj.rotation);
  const o1 = rotate(-FRAC[alignOf(after)] * b1.w * ws, -FRAC[valignOf(after)] * b1.h, obj.rotation);
  const round = (v) => Math.round(v * 1000) / 1000;
  const out = { x: round((Number(obj.x) || 0) + o0.x - o1.x), y: round((Number(obj.y) || 0) + o0.y - o1.y) };
  for (const key of ["textOrient", "textAlign", "textVAlign"]) out[key] = after[key];
  return out;
}

export const TEXT_LAYOUT_DEFAULTS_KEY = "5e.text.layoutDefaults";
export function loadTextLayoutDefaults() {
  try {
    const d = JSON.parse(globalThis.localStorage?.getItem(TEXT_LAYOUT_DEFAULTS_KEY) || "{}") || {};
    return {
      writing: d.writing === "vertical" ? "vertical" : "horizontal",
      align: TEXT_ALIGNS.includes(d.align) ? d.align : null,
      valign: TEXT_VALIGNS.includes(d.valign) ? d.valign : null,
    };
  } catch { return { writing: "horizontal", align: null, valign: null }; }
}
export function saveTextLayoutDefaults(d) {
  try { globalThis.localStorage?.setItem(TEXT_LAYOUT_DEFAULTS_KEY, JSON.stringify(d)); } catch { /* 저장 못 해도 이번 화면은 됨 */ }
}
/** 새 글자에 넣을 배치 필드(저장된 기본값 기준). */
export const newTextLayoutFields = () => layoutFieldsFromDefaults(loadTextLayoutDefaults());

/** 새 글자 기본 배치(도구 줄에서 아무것도 안 고르고 바꾼 값) — 기본값은 필드를 넣지 않는다. */
export function layoutFieldsFromDefaults(d = {}) {
  const probe = normalizeTextLayout({ type: "text", textOrient: d.writing === "vertical" ? "vertical" : undefined, textAlign: d.align, textVAlign: d.valign });
  const out = {};
  for (const key of ["textOrient", "textAlign", "textVAlign"]) if (probe[key]) out[key] = probe[key];
  return out;
}
