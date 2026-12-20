/* ===== IMAGE LIBRARY 자료 부분 (퍼블릭 도메인 과학 도해 SVG 불러오기·삽입) =====
// 12-11: 「이미지 라이브러리 (베타)」 창(buildModal·initPartsLibrary)은 아무도 부르지 않아 지웠다. 기출 라이브러리(js/exam-library.js)가 아래 함수만 쓴다.
//
// 정적 파일 라이브러리: assets/parts-library/manifest.json + svg/*.svg. 서버·API 없음.
//
// 삽입은 svgAsset 타입 + 변환 결과 dataUri를 obj.src에 담는다 —
// 렌더러(js/render/shapes.js renderSvgAsset)가 `obj.src || asset.dataUri`를 읽으므로
// 코드 레지스트리에 등록하지 않아도 그려지고, 저장 파일이 라이브러리 폴더 없이도
// 자기완결된다(기출 라이브러리가 dataURL로 넣는 것과 같은 이유). */

import { toLineArt } from "./lineart.js?v=1.7.0-four-session-integration";
// 넣는 방식은 둘이다: 선화로 바꿔 넣기(프리셋 세밀/표준/단순)와 원본 그대로 넣기(원본).
// 세포 그림처럼 색·음영이 뜻을 갖는 그림은 선만 남기면 못 알아보므로 원본 경로가 필요하다.
import { jsonClone } from "./json-clone.js?v=1.7.0-four-session-integration";

const LIB_BASE = "assets/parts-library/";
const DEFAULT_W_MM = 45;    // 삽입 기본 폭(mm) — 미리보기 변환의 targetMm과 같은 값

let _idCounter = 0;

// 원본 SVG 텍스트 캐시 (같은 부품의 위계/채우기를 바꿔 가며 볼 때 재요청하지 않게)
const svgTextCache = new Map();

export function partsAssetUrl(item, baseUrl = LIB_BASE) {
  return baseUrl + "svg/" + encodeURIComponent(item.file);
}

async function loadSvgText(item, { fetchImpl = globalThis.fetch, baseUrl = LIB_BASE } = {}) {
  const url = partsAssetUrl(item, baseUrl);
  if (svgTextCache.has(url)) return svgTextCache.get(url);
  const res = await fetchImpl(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  svgTextCache.set(url, text);
  return text;
}

/* viewBox("0 0 W H" 문자열 · 배열 · {w,h} 객체 모두 허용) → 가로세로 비 */
function aspectOf(viewBox) {
  if (!viewBox) return 1;
  let w = 0, h = 0;
  if (typeof viewBox === "string") {
    const n = viewBox.trim().split(/[\s,]+/).map(Number);
    w = n[2]; h = n[3];
  } else if (Array.isArray(viewBox)) {
    w = Number(viewBox[2]); h = Number(viewBox[3]);
  } else if (typeof viewBox === "object") {
    w = Number(viewBox.w ?? viewBox.width);
    h = Number(viewBox.h ?? viewBox.height);
  }
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return 1;
  return w / h;
}

/* ----- 검색: 모든 토큰이 (id+이름+검색어+파트+과목명) 문자열에 포함되어야 매치 (AND) ----- */
export function preparePartsItems(items) {
  for (const it of items) {
    const hay = `${it.id} ${it.name} ${(it.keywords || []).join(" ")} `
      + `${(it.sourceTags || []).join(" ")} `
      + `${it.part || ""} ${it.subjectLabel || ""}`.toLowerCase();
    it._hay = hay.toLowerCase();
    it._hayNs = it._hay.replace(/\s+/g, ""); // "동물세포"처럼 붙여 써도 매치되게
  }
}

export function searchPartsManifest(manifestData, query = "", filters = {}) {
  if (!manifestData || !Array.isArray(manifestData.items)) return Object.freeze([]);
  if (manifestData.items.some((item) => typeof item._hay !== "string")) preparePartsItems(manifestData.items);
  const tokens = query.trim().toLowerCase().split(/[#\s]+/).filter(Boolean);
  const { subject, part } = filters;
  return Object.freeze(manifestData.items.filter((it) =>
    tokens.every((t) => it._hay.includes(t) || it._hayNs.includes(t)) &&
    (!subject || it.subject === subject) &&
    (!part || it.part === part)));
}

export async function loadPartsManifest({ fetchImpl = globalThis.fetch, baseUrl = LIB_BASE } = {}) {
  const response = await fetchImpl(baseUrl + "manifest.json", { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  if (!data || !Array.isArray(data.items)) throw new TypeError("manifest.items must be an array");
  preparePartsItems(data.items);
  return data;
}

function rawAsset(svgText) {
  try {
    const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
    const svg = doc.documentElement;
    if (!svg || svg.tagName.toLowerCase() !== "svg") return null;
    let viewBox = (svg.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
    if (viewBox.length !== 4 || viewBox.some((number) => !Number.isFinite(number))) {
      viewBox = [0, 0, parseFloat(svg.getAttribute("width")) || 100, parseFloat(svg.getAttribute("height")) || 100];
    }
    const base64 = btoa(unescape(encodeURIComponent(new XMLSerializer().serializeToString(svg))));
    return { dataUri: `data:image/svg+xml;base64,${base64}`, viewBox, raw: true };
  } catch {
    return null;
  }
}

export async function materializePartsAsset(item, options = {}) {
  const svgText = options.svgText ?? await loadSvgText(item, options);
  if (options.mode === "original") {
    const original = rawAsset(svgText);
    if (!original) throw new TypeError("The original SVG could not be read");
    return original;
  }
  const result = toLineArt(svgText, {
    level: options.level ?? item.defaultLevel ?? "L2",
    fill: options.fill ?? "none",
    targetMm: options.targetMm ?? DEFAULT_W_MM,
    lineMm: options.lineMm ?? 0.35,
    ...(options.dropLine === undefined ? {} : { dropLine: options.dropLine }),
    ...(options.tiny === undefined ? {} : { tiny: options.tiny }),
  });
  if (!result?.dataUri) throw new TypeError("Line-art conversion returned no asset");
  return result;
}

export function insertPartsAsset(state, input) {
  if (!input?.item || !input.asset?.dataUri) throw new TypeError("A parts item and materialized asset are required");
  const stateBefore = state.get();
  const artboard = stateBefore.artboard || { w: 90, h: 60 };
  const width = Number(input.widthMm) || DEFAULT_W_MM;
  const height = width / aspectOf(input.asset.viewBox);
  const object = {
    id: input.id ?? `obj_${Date.now().toString(36)}_part${++_idCounter}`,
    type: "svgAsset", src: input.asset.dataUri, partId: input.item.id,
    lineLevel: input.asset.raw ? "RAW" : (input.lineLevel ?? input.item.defaultLevel ?? "L2"),
    lineFill: input.asset.raw ? null : (input.lineFill ?? "none"),
    x: artboard.w / 2 - width / 2, y: artboard.h / 2 - height / 2, w: width, h: height,
    rotation: 0, locked: false, positionLocked: false,
    layerId: stateBefore.activeLayerId, order: stateBefore.objects.length,
  };
  state.update((current) => {
    current.undoStack.push(jsonClone(current.objects));
    current.redoStack = [];
    current.objects.push(object);
    current.selectedIds = [object.id];
    current.targetedId = null;
    current.activeTool = "V";
  });
  return object;
}
