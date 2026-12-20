import { initDesktopMarkFont, useRasterMarkFont, portableMarkText } from "./mark-typography.js?v=1.7.0-four-session-integration";
/* ===== IMAGE EXPORT (artboard region only; SVG vector + PNG raster) ===== */
//
// Exports the drawing sized to the artboard's physical dimensions (width/height
// in mm), so it imports at true size into word processors. 1 world unit = 1 mm.
//
// What is exported: ONLY the committed drawing objects (state.objects),
// rendered through render.js's per-object node builders ??no duplicated
// shape-drawing code. What is NOT exported: selection/rotation handles,
// marquee, grid, guides, any UI chrome.
//
// The viewBox is exactly the artboard region, so anything outside the page is
// cropped; a clipPath on the artboard rect guarantees nothing leaks past it.
//
//   - SVG: transparent background (no fill rect emitted), vector, true mm size.
//   - PNG: WHITE background (print/hwp-insertion standard), rasterized at a
//     chosen DPI. pixel size = mm / 25.4 * dpi.
//
// Both formats share buildExportSvg(); the dialog (export-dialog.js) decides
// filename, format, and resolution and calls exportSvg() / exportPng().

import { renderObject, makeFillPattern } from "./render.js?v=1.7.0-four-session-integration";
import { copyToClipboard, clipRasterSize, CLIP_DPI } from "./clip-copy.js?v=1.7.0-four-session-integration";
import { getLineDecorationBounds } from "./render/shapes.js?v=1.7.0-four-session-integration";
import {
  FS_DIR_SUPPORTED, loadSavedDir, ensureDirPermission, writeToDir,
} from "./export-dir.js?v=1.7.0-four-session-integration";
import { getObjectBBox } from "./pick.js?v=1.7.0-four-session-integration";
import { isLabApparatus } from "./lab-apparatus.js?v=1.7.0-four-session-integration";
import { vesselLayout } from "./render/vessel.js?v=1.7.0-four-session-integration";
import { bubbleLayout } from "./render/bubble.js?v=1.7.0-four-session-integration";
import { zOrderObjects } from "./object-types.js?v=1.7.0-four-session-integration";

const SVG_NS = "http://www.w3.org/2000/svg";
const MM_PER_INCH = 25.4;

/* ----- PNG pHYs(DPI) 청크 삽입 -----
 * canvas.toBlob은 해상도(pHYs)를 기록하지 않아 뷰어가 96dpi로 오인 → 한글/워드에 약 3배
 * 크기로 삽입된다. IHDR 뒤에 pHYs 청크(픽셀/미터, 단위=1)를 넣어 실제 DPI를 새긴다. */
const _CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function _crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = _CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
export function insertPngPhys(buffer, dpi) {
  const src = new Uint8Array(buffer);
  // PNG 시그니처(8) + IHDR(길이4+타입4+데이터13+CRC4 = 25) 뒤(=33)에 삽입.
  const PNG_SIG = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
  for (let i = 0; i < 8; i++) if (src[i] !== PNG_SIG[i]) return buffer; // PNG 아님 → 원본 유지
  const insertAt = 33;
  const ppm = Math.round(dpi / 0.0254); // 인치당 dpi → 미터당 픽셀
  const chunk = new Uint8Array(21); // 길이4 + "pHYs"4 + 데이터9 + CRC4
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9);            // 데이터 길이 = 9
  chunk[4] = 0x70; chunk[5] = 0x48; chunk[6] = 0x59; chunk[7] = 0x73; // "pHYs"
  dv.setUint32(8, ppm);         // ppu X
  dv.setUint32(12, ppm);        // ppu Y
  chunk[16] = 1;                // 단위 = 미터
  dv.setUint32(17, _crc32(chunk.subarray(4, 17))); // CRC(타입+데이터)
  const out = new Uint8Array(src.length + chunk.length);
  out.set(src.subarray(0, insertAt), 0);
  out.set(chunk, insertAt);
  out.set(src.subarray(insertAt), insertAt + chunk.length);
  return out.buffer;
}
// PNG blob에 DPI를 새겨 새 blob으로 반환(실패 시 원본). 일괄 내보내기(export-batch.js)도 같은 것을 쓴다.
export async function pngBlobWithDpi(blob, dpi) {
  try {
    const buf = await blob.arrayBuffer();
    return new Blob([insertPngPhys(buf, dpi)], { type: "image/png" });
  } catch (_) { return blob; }
}

/* ----- default export filename: local date/time to the minute (YYYYMMDD_HHmm) -----
 * Shared by the export dialog and the save fallbacks so the timestamp format is
 * defined once. Example: new Date(2026,5,30,21,40) → "20260630_2140". */
export function formatExportTimestamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}` +
    `_${p(date.getHours())}${p(date.getMinutes())}`;
}
// Full default filename with extension, e.g. getDefaultExportFilename("png").
export function getDefaultExportFilename(ext) {
  const e = String(ext || "").replace(/^\./, "");
  return e ? `${formatExportTimestamp()}.${e}` : formatExportTimestamp();
}

/* ----- webfont embedding for export -----
 * 기본 한글 텍스트는 시스템 고딕 스택(이름 기반)이라 임베딩이 필요 없지만, 수식/물리량
 * 텍스트에 쓰는 웹폰트(Latin Modern Roman 정자·이탤릭)는 SVG-as-image의 격리
 * 문맥에서 문서 웹폰트를 못 써 폴백(Times/serif)으로 렌더돼 글꼴·간격이 어긋났다. 그래서
 * 폰트 파일을 base64로 인라인한 @font-face를 export SVG의 <defs>에 넣어 편집 화면과 같은
 * 글꼴로 내보낸다. 파일이 없으면(선택적 폰트) 조용히 건너뛰어 기존 폴백 동작을 유지한다. */
const EMBED_FONTS = [
  { family: "Latin Modern Roman", style: "normal", url: new URL("../fonts/lmroman10-regular.woff2", import.meta.url).href },
  { family: "Latin Modern Roman", style: "italic", url: new URL("../fonts/lmroman10-italic.woff2", import.meta.url).href },
  // 11-10: 아래첨자 숫자(₀-₉)용 수식 글꼴. 파일이 없으면 조용히 건너뛴다.
  { family: "Latin Modern Math", style: "normal", url: new URL("../vendor/rhwp-studio/fonts/LatinModernMath-Regular.woff2", import.meta.url).href },
];
let _fontCss = "";          // 캐시된 @font-face CSS(base64). 사용 가능한 폰트가 없으면 "".
let _fontCssPromise = null;

async function _fileToBase64(url) {
  const res = await fetch(url);
  if (!res.ok) throw Object.assign(new Error("font fetch failed"), { status: res.status });
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = "";
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(bin);
}

// 11-10: URL별 base64 캐시. 파일이 없으면(404) null로 굳혀 건너뛴다.
// 12-03 F143: 받다가 끊긴 것(네트워크 오류·중단)은 굳히지 않는다 — 예전에는 한 번 끊기면 그 세션 내내 글꼴 없이 내보냈다.
const _b64Cache = new Map();
function _embedBase64(url) {
  if (!_b64Cache.has(url)) _b64Cache.set(url, _fileToBase64(url).catch((error) => {
    if (error?.status !== 404) _b64Cache.delete(url);
    return null;
  }));
  return _b64Cache.get(url);
}

// 폰트를 한 번만 받아 base64 @font-face로 캐시한다. export 전에 await하면 임베딩이 보장되고,
// 캐시가 비어 있으면(첫 동기 호출 등) 임베딩 없이 기존처럼 폴백 렌더된다.
export function ensureEmbeddedFonts() {
  if (_fontCssPromise) return _fontCssPromise;
  const attempt = _fontCssPromise = (async () => {
    const parts = [];
    let retry = false;
    for (const f of EMBED_FONTS) {
      const b64 = await _embedBase64(f.url);
      if (b64) parts.push(`@font-face{font-family:"${f.family}";font-style:${f.style};font-weight:normal;src:url(data:font/woff2;base64,${b64}) format("woff2");}`);
      else if (!_b64Cache.has(f.url)) retry = true; // 끊긴 글꼴 — 다음 내보내기에서 다시 받는다(F143)
    }
    _fontCss = parts.join("\n");
    if (retry && _fontCssPromise === attempt) _fontCssPromise = null;
    return _fontCss;
  })();
  return _fontCssPromise;
}
// 모듈 로드 시에는 본문 글꼴(Latin Modern Roman)만 미리 받는다.
// 11-10: 수식 아래첨자 글꼴(Latin Modern Math, 약 390KB)을 시작 때 받으면, 새로고침이나 시험지 시트
// 로딩 중 그 요청이 중간에 끊겨 WebKit이 「access control checks」 페이지 오류를 띄운다(Safari에서도 같다).
// 그래서 이 글꼴은 처음 내보낼 때(ensureEmbeddedFonts await) 받는다.
for (const f of EMBED_FONTS) if (f.family === "Latin Modern Roman") _embedBase64(f.url);

/* ----- a layer's visibility (mirrors render.js: hidden = visible === false) ----- */
function isReferenceImage(obj) {
  return !!obj && obj.type === "image" && obj.aiLabelEditingBackground !== true
    && (obj.imageSelectionLocked === true || (obj.mode === "background" && obj.locked === true));
}

function isHidden(s, obj, options = {}) {
  // 지연 자르기(⌘E)의 자를 선은 편집 도구 표시이지 그림이 아니다 — 내보내기·복사·한글 그림·내용에 맞춤 모두에서 뺀다.
  if (obj.delayedCut === true) return true;
  // 이미지 비교(image-compare.js): 우측 창은 "그린 것만" 보여야 하므로 모든 이미지 제외.
  // 기본값 off → export 동작은 그대로.
  if (obj.type === "image" && options.excludeAllImages === true) return true;
  if (obj.type === "image" && options.includeReferenceImages === false && isReferenceImage(obj)) return true;
  if (obj.type !== "image" && obj.exportable === false) return true;
  const layer = (s.layers || []).find((l) => l.id === (obj.layerId ?? 1));
  return layer && layer.visible === false;
}

/* ----- trigger a browser download for a blob ----- */
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ----- 내보내기 실패 알림 -----
 * 캔버스 한도(한 변 약 32767화소·넓이 한도)를 넘으면 canvas.toBlob이 null을 준다 —
 * 예전에는 그대로 끝나 파일도 알림도 없었다(F137). 5E 알림(토스트)으로 알리고, 없으면 창으로. */
export const PNG_TOO_BIG_MESSAGE = "그림이 너무 커서 PNG로 만들지 못했습니다. 해상도나 영역을 줄여 주세요.";
export function notifyExportFailure(message) {
  const say = globalThis.fiveEClipboard?.say;
  if (typeof say === "function") { try { say(message, 5000, { err: true }); return; } catch (_) { } }
  alert(message);
}

/* ----- choose where to save (File System Access API, with safe fallback) -----
 * In Chromium/Edge, showSaveFilePicker lets the user pick the folder + filename.
 * Return values are a small protocol the callers act on:
 *   handle  → user picked a location; write the blob there (writeHandle).
 *   null    → user cancelled the picker; the caller aborts the export silently.
 *   undefined → API unsupported (or non-abort error); the caller falls back to a
 *               normal browser download with the suggested filename.
 * Must be called synchronously at the start of the export (before any other
 * await) so it runs inside the click's transient user activation. */
async function pickSaveHandle(filename, { mime, ext, description }) {
  /* 내보내기 폴더가 연결돼 있으면 저장 위치를 묻지 않는다 —
   * 매번 어디에 둘지 고르는 것이 실제 작업에서 가장 성가신 단계였다(사용자 요구).
   * 연결이 없거나 권한이 끊겼으면 아래 기존 경로(저장 위치 묻기)로 그대로 간다. */
  if (await hasExportDir()) return "dir";
  if (!window.showSaveFilePicker) return undefined;
  try {
    return await window.showSaveFilePicker({
      suggestedName: filename,
      types: [{ description, accept: { [mime]: [ext] } }],
    });
  } catch (e) {
    if (e && e.name === "AbortError") return null; // user cancelled
    return undefined;                               // permission/other → fall back
  }
}

async function writeHandle(handle, blob) {
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
}

/* 연결된 내보내기 폴더가 실제로 쓸 수 있는 상태인가. 권한이 끊겼으면 false. */
async function hasExportDir() {
  if (!FS_DIR_SUPPORTED) return false;
  const h = await loadSavedDir();
  if (!h) return false;
  return ensureDirPermission(h);
}

/* 폴더가 연결돼 있으면 거기에 쓰고, 아니면 평소대로 내려받는다. */
async function saveBlob(handle, blob, name) {
  if (handle === "dir") {
    if (await writeToDir(name, blob)) return;
    downloadBlob(blob, name);          // 폴더 쓰기가 실패하면 잃어버리지 않게 내려받는다
    return;
  }
  if (handle) {
    try { await writeHandle(handle, blob); }
    catch (_) { downloadBlob(blob, name); }
    return;
  }
  downloadBlob(blob, name);
}

/* ----- resolve the world rectangle to export ----- */
// Default = the artboard region (centered at origin). When `bounds` is given
// (selected-area capture), export exactly that world rectangle instead.
function exportRegion(s, bounds) {
  if (bounds && bounds.w > 0 && bounds.h > 0) {
    return { x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h };
  }
  const { w, h } = s.artboard;
  return { x: -w / 2, y: -h / 2, w, h };
}

/* ----- "내용에 맞춤": 실제로 보이는 것만 담는 사각형 -----------------------
 * 아트보드 기준으로 내보내면 그림 주변의 빈 종이가 그대로 따라 나간다. 지금까지는
 * [영역 지정]으로 손수 잡는 수밖에 없었다. 여기서는 **내보내기에 실제로 포함되는**
 * 객체들(isHidden으로 거른 그것)의 bbox 합집합을 구해 그 사각형을 쓴다.
 *
 * 자르기·지우기가 상자를 그림에 맞춰 좁히므로(cut-geometry.js) 이 합집합이 곧 그림에
 * 딱 맞는 범위가 된다. 상자가 헐거우면 자동으로 맞춰도 빈 공간이 딸려 나온다 —
 * 두 기능이 한 몸인 이유다.
 *
 * · 회전한 객체는 네 꼭짓점을 돌려 감싼다(getObjectBBox는 회전 전 상자를 준다).
 * · 획은 상자 밖으로 절반이 삐져나오므로 strokeWidth/2 만큼 넓힌다(0 여백에서 잘림 방지).
 * 담을 게 없으면 null → 호출자는 기존 아트보드 기준으로 되돌아간다. */
function rotatedBBox(bb, deg, cx, cy) {
  const r = deg * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [px, py] of [[bb.x, bb.y], [bb.x + bb.w, bb.y], [bb.x + bb.w, bb.y + bb.h], [bb.x, bb.y + bb.h]]) {
    const dx = px - cx, dy = py - cy;
    const qx = cx + dx * c - dy * sn, qy = cy + dx * sn + dy * c;
    if (qx < x0) x0 = qx; if (qx > x1) x1 = qx;
    if (qy < y0) y0 = qy; if (qy > y1) y1 = qy;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
function renderedGraphBounds(s, options) {
  const bounds = new Map();
  const graphs = s.objects.filter(obj => (obj.type === 'coordplane' || obj.type === 'funcgraph'
    || (obj.type === 'polyline' && obj.arrowShape) || obj.detailScale || obj.type === 'circuit' || obj.kind === 'wire' || obj.arcVersion === 2 || obj.vectorVersion === 2 || obj.markFont === 'hwp') && !isHidden(s, obj, options));
  if (!graphs.length || typeof document === 'undefined' || !document.body) return bounds;
  let svg;
  try {
    svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('data-export-measure', '');
    svg.style.cssText = 'position:absolute;left:-10000px;top:0;width:1px;height:1px;overflow:visible;visibility:hidden;pointer-events:none;';
    const wrappers = [];
    for (const obj of graphs) {
      const node = renderObject(obj, s.objects);
      if (!node) continue;
      // The parent's bbox includes the child's rotation, axis labels, markers
      // and filled regions. Selection geometry deliberately excludes these.
      const wrapper = document.createElementNS(SVG_NS, 'g');
      wrapper.appendChild(node); svg.appendChild(wrapper);
      wrappers.push([obj, wrapper]);
    }
    document.body.appendChild(svg);
    for (const [obj, wrapper] of wrappers) {
      try {
        const b = wrapper.getBBox();
        if ([b.x, b.y, b.width, b.height].every(Number.isFinite) && b.width >= 0 && b.height >= 0 && b.width + b.height > 0) {
          bounds.set(obj, { x: b.x, y: b.y, w: b.width, h: b.height });
        }
      } catch (_) { /* Use geometry when rendered measurement is unavailable. */ }
    }
  } catch (_) { /* Non-browser callers keep the existing geometry fallback. */ }
  finally { svg?.remove?.(); }
  return bounds;
}
export function getContentBounds(s, options = {}, padding = 0) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const graphBounds = renderedGraphBounds(s, options);
  for (const obj of s.objects) {
    if (isHidden(s, obj, options)) continue;
    let bb = null;
    try { bb = obj.type === "line" ? getLineDecorationBounds(obj) : getObjectBBox(obj); }
    catch (_) { bb = null; }
    if (!bb || !isFinite(bb.x) || !isFinite(bb.y) || !(bb.w >= 0) || !(bb.h >= 0)) continue;
    const rot = Number(obj.rotation) || 0;
    if (rot) {
      // 말풍선 렌더러는 꼬리를 제외한 몸통 중심으로 회전한다.
      const pivot = obj.type === "bubble" ? bubbleLayout(obj) : obj.type === "vessel" ? vesselLayout(obj) : isLabApparatus(obj) ? obj : bb;
      bb = rotatedBBox(bb, rot, pivot.x + pivot.w / 2, pivot.y + pivot.h / 2);
    }
    const rendered = graphBounds.get(obj);
    if (rendered) {
      const left = Math.min(bb.x, rendered.x), top = Math.min(bb.y, rendered.y);
      bb = { x: left, y: top, w: Math.max(bb.x + bb.w, rendered.x + rendered.w) - left,
        h: Math.max(bb.y + bb.h, rendered.y + rendered.h) - top };
    }
    const half = (Number(obj.strokeWidth) || 0) / 2;
    if (bb.x - half < x0) x0 = bb.x - half;
    if (bb.y - half < y0) y0 = bb.y - half;
    if (bb.x + bb.w + half > x1) x1 = bb.x + bb.w + half;
    if (bb.y + bb.h + half > y1) y1 = bb.y + bb.h + half;
  }
  if (!isFinite(x0) || !(x1 > x0) || !(y1 > y0)) return null;
  const p = Math.max(0, Number(padding) || 0);
  return { x: x0 - p, y: y0 - p, w: (x1 - x0) + 2 * p, h: (y1 - y0) + 2 * p };
}

/* ----- build the standalone export <svg> for the current state ----- */
// Background stays transparent here; PNG export adds its own white rect.
// `bounds` (optional) = a world-coordinate {x,y,w,h} rectangle to crop to.
export function buildExportSvg(s, bounds = null, options = {}) {
  const { x, y, w, h } = exportRegion(s, bounds);

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("xmlns", SVG_NS);
  // Physical size so word processors place it at true mm dimensions.
  svg.setAttribute("width", `${w}mm`);
  svg.setAttribute("height", `${h}mm`);
  // viewBox = artboard region exactly ??off-page content is cropped.
  svg.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);

  // ----- defs: 웹폰트 @font-face(있으면) + artboard clip + per-object fill patterns -----
  const defs = document.createElementNS(SVG_NS, "defs");

  if (_fontCss) {
    const style = document.createElementNS(SVG_NS, "style");
    style.textContent = _fontCss;
    defs.appendChild(style);
  }

  const clip = document.createElementNS(SVG_NS, "clipPath");
  clip.setAttribute("id", "artboard-clip");
  const clipRect = document.createElementNS(SVG_NS, "rect");
  clipRect.setAttribute("x", x);
  clipRect.setAttribute("y", y);
  clipRect.setAttribute("width", w);
  clipRect.setAttribute("height", h);
  clip.appendChild(clipRect);
  defs.appendChild(clip);

  for (const obj of s.objects) {
    if (isHidden(s, obj, options)) continue;
    const pat = makeFillPattern(obj);
    if (pat) defs.appendChild(pat);
  }
  svg.appendChild(defs);

  // No active-layer dimming here: this is the final artwork, not the editor view.
  const g = document.createElementNS(SVG_NS, "g");
  g.setAttribute("clip-path", "url(#artboard-clip)");
  for (const obj of zOrderObjects(s.objects)) {
    if (isHidden(s, obj, options)) continue;
    const el = renderObject(obj, s.objects);
    if (el) g.appendChild(el);
  }
  svg.appendChild(g);

  return svg;
}

/* ----- exportSvg: serialize the export SVG and trigger a download ----- */
// `bounds` (optional): world {x,y,w,h} rectangle for selected-area capture.
export async function exportSvg(state, filename, bounds = null, options = {}) {
  const name = filename || getDefaultExportFilename("svg");
  // Ask for the save location first, while still inside the user gesture.
  const handle = await pickSaveHandle(name, { mime: "image/svg+xml", ext: ".svg", description: "SVG 이미지" });
  if (handle === null) return; // user cancelled the save dialog
  await ensureEmbeddedFonts(); // 편집 화면과 같은 웹폰트로 내보내지도록 임베딩 준비
  await initDesktopMarkFont();
  const svg = buildExportSvg(state.get(), bounds, options);
  portableMarkText(svg);
  const source = new XMLSerializer().serializeToString(svg);
  // XML prolog keeps the file valid as a standalone .svg document.
  const doc = `<?xml version="1.0" encoding="UTF-8"?>\n${source}`;
  const blob = new Blob([doc], { type: "image/svg+xml" });
  await saveBlob(handle, blob, name);
}

/* ----- rasterizeExportCanvas: SVG → white-background canvas at a DPI ----- */
// The shared raster core. exportPng encodes the returned canvas to a PNG blob;
// the exam preview (exam-preview.js) composites it over a background image at
// true mm size. Both go through THIS one path, so the preview shows exactly what
// export produces — same font substitution, same clipping — with no drift.
// Resolves { canvas, widthMm, heightMm }; rejects if the SVG fails to decode.
export function rasterizeExportCanvas(s, { dpi = 300, bounds = null, options = {} } = {}) {
  const { x, y, w, h } = exportRegion(s, bounds);

  // mm → px at the requested DPI (25.4mm = 1 inch).
  const pixelW = Math.round((w / MM_PER_INCH) * dpi);
  const pixelH = Math.round((h / MM_PER_INCH) * dpi);

  const svg = buildExportSvg(s, bounds, options);

  useRasterMarkFont(svg);

  // White background first (PNG with white bg is standard for print/hwp).
  const bg = document.createElementNS(SVG_NS, "rect");
  bg.setAttribute("x", x);
  bg.setAttribute("y", y);
  bg.setAttribute("width", w);
  bg.setAttribute("height", h);
  bg.setAttribute("fill", "white");
  svg.insertBefore(bg, svg.querySelector("g"));

  // Pixel dimensions for the rasterized canvas (override the mm width/height).
  svg.setAttribute("width", pixelW);
  svg.setAttribute("height", pixelH);

  const source = new XMLSerializer().serializeToString(svg);
  const doc = `<?xml version="1.0" encoding="UTF-8"?>\n${source}`;
  const url = URL.createObjectURL(new Blob([doc], { type: "image/svg+xml;charset=utf-8" }));

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = pixelW;
      canvas.height = pixelH;
      const ctx = canvas.getContext("2d");
      // Belt-and-suspenders white fill in case the SVG rect ever falls short.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, pixelW, pixelH);
      ctx.drawImage(img, 0, 0, pixelW, pixelH);
      URL.revokeObjectURL(url);
      resolve({ canvas, widthMm: w, heightMm: h });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("SVG rasterization failed"));
    };
    img.src = url;
  });
}

/* ----- exportPng: rasterize the export SVG at a DPI onto a white canvas ----- */
// `bounds` (optional): world {x,y,w,h} rectangle for selected-area capture.
/* 현재 아트보드(또는 bounds 영역)를 PNG로 클립보드에 복사한다 — 1.7.3부터 5E 복사 하나로(clip-copy.js copyToClipboard):
 * 600 dpi(이상 요청이면 그 dpi, 약 24MP까지) 흰 바탕 + 실제 크기(pHYs), 5E 클립보드에도 넣고 머리줄 단추로 날아간다.
 * 한글(HWP)·PPT 등에서 바로 ⌘V. 사용자 동작(클릭) 안에서 바로 부른다(Safari). 성공 시 true.
 * options.sourceRect(화면 좌표)를 주면 거기서 날아간다. options.from·name은 클립보드 항목 출처·이름. */
export async function copyPngToClipboard(state, dpi = 300, bounds = null, options = {}) {
  if (!window.fiveEDesktop?.writeClipboardImage && (!navigator.clipboard?.write || typeof ClipboardItem === "undefined")) return false;
  // 그림 그리기에 쓰지 않는 되돌리기 기록은 복사하지 않는다. 함께 깊은 복사하면 3MB 그림·60단계에서 한 번에 약 186MB를 잡았다(M45).
  const { undoStack, redoStack, ...drawable } = state.get();
  const snapshot = structuredClone(drawable);
  const { w, h } = exportRegion(snapshot, bounds);
  const size = clipRasterSize({ widthMm: w, heightMm: h, dpi: Math.max(CLIP_DPI, Number(dpi) || 0) });
  const { sourceRect = null, from = "5E_image", name = "내보내기", ...renderOptions } = options || {};
  const canvas = (async () => { await ensureEmbeddedFonts(); return (await rasterizeExportCanvas(snapshot, { dpi: size.dpi, bounds, options: renderOptions })).canvas; })();
  const result = await copyToClipboard({ canvas, widthMm: w, heightMm: h, sourceRect, from, name, canvasSize: true });
  return result.ok;
}
export async function exportPng(state, filename, dpi, bounds = null, options = {}) {
  const name = filename || getDefaultExportFilename("png");
  // Ask for the save location first, while still inside the user gesture (before
  // the async rasterization below, which would otherwise lose the activation).
  const handle = await pickSaveHandle(name, { mime: "image/png", ext: ".png", description: "PNG 이미지" });
  if (handle === null) return; // user cancelled the save dialog

  await ensureEmbeddedFonts();
  let result;
  try {
    result = await rasterizeExportCanvas(state.get(), { dpi, bounds, options });
  } catch (_) {
    alert("PNG로 내보내는 중 오류가 발생했습니다.");
    return;
  }
  result.canvas.toBlob(async (rawBlob) => {
    if (!rawBlob) { notifyExportFailure(PNG_TOO_BIG_MESSAGE); return; }
    const blob = await pngBlobWithDpi(rawBlob, dpi); // 실제 DPI(pHYs) 기록 → HWP/워드 삽입 크기 정상
    saveBlob(handle, blob, name);
  }, "image/png");
}
