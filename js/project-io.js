import { buildFiveEProject, parseFiveEProject } from './fivee-project.js?v=1.7.0-four-session-integration';
import { normalizeTextLayout } from './text-layout.js?v=1.8.0-1214-text-layout';
import { isDrawerDrag, drawerGet, clipIdsFromDrop, clipCanvasMm } from "./drawer.js?v=1.7.0-four-session-integration";
import { validateAnnotationPatch } from "./rhwp-exam-annotations.js?v=1.7.0-four-session-integration";
import { readEditablePng, validateFigureRender, EDITABLE_PNG_MAX_BYTES } from "./editable-png.js?v=1.7.0-four-session-integration";
/* ===== PROJECT I/O (save / open editable 5E project source) ===== */
//
// The .5e package keeps editable drawing data, workspace view/selection and AI
// history. Connected exam projects also include the document and committed
// image sources alongside unapplied drafts. Undo stacks remain session-only.
//
// Groups are NOT stored: each object already carries `groupId`, and groups are
// derived from it when a page is loaded or switched. groupId is the single
// source of truth, and the saved file never supplies a separate groups list.

import { screenToWorld } from "./viewport.js?v=1.7.0-four-session-integration";
import { isLabApparatus, labSettings } from "./lab-apparatus.js?v=1.7.0-four-session-integration";
import { opticalBenchSettings } from "./optical-bench.js?v=1.7.0-four-session-integration";
import { applyNewObjectStyleDefaults, migrateObjectStyleMode } from "./style-mode.js?v=1.7.0-four-session-integration";
import { showAlert, showConfirm } from "./ui-dialogs.js?v=1.7.0-four-session-integration";
import { downscaleIfNeeded, pngDataUrlPhysicalMm } from "./image-paste.js?v=1.7.0-four-session-integration";
import { DEFAULT_TEXT_SIZE_MM, DEFAULT_TEXT_FONT, normalizeTextRuns, textRunsToText } from "./state.js?v=1.7.0-four-session-integration";
import {
  ENDPOINT_HANDLE_TYPES, LABEL_CAPABLE_TYPES, OBJECT_TYPE_IDS,
  POINT_ARRAY_TYPES, SIZE_TYPES, TEXT_MEASURED_TYPES,
} from "./object-types.js?v=1.7.0-four-session-integration";
import { insertImageFromSrc } from "./image-paste.js?v=1.7.0-four-session-integration";
import { addPage } from "./pages.js?v=1.7.0-four-session-integration";

import { initProjectStatus, captureProjectStatus, markProjectStatus } from "./project-status.js?v=1.7.0-four-session-integration";
import { modKey, shortcutKey, isEditingTarget, isComposingKey, hasBlockingModal } from "./platform.js?v=1.7.0-four-session-integration";
import { initProjectLaunch } from './project-launch.js?v=1.7.0-four-session-integration';
import { extractWindowsProjectSource } from './windows-project-source.mjs?v=1.7.0-four-session-integration';

import { chooseProjectSaveTarget, timestampProjectFilename } from './project-save-dialog.js?v=1.7.0-four-session-integration';
import {
  FS_DIR_SUPPORTED, loadSavedProjectDir, currentProjectDirName, pickProjectDir, writeProjectToDir,
} from './export-dir.js?v=1.7.0-four-session-integration';
import { projectFileSizeError } from "./project-file-policy.js?v=1.7.0-four-session-integration";
import { jsonClone } from "./json-clone.js?v=1.7.0-four-session-integration";
import { blankOutsideImageSources } from "./image-src-policy.js?v=1.7.0-four-session-integration";
import { recordFeature } from "./feature-stats.js?v=1.8.1-feature-stats";
import { readFileBytes, transactOpen } from "./project-io-transaction.js?v=1.8.0-1214-project-io";
// 열기·저장이 한 잠금을 나눠 쓴다(false | "open" | "save") — 저장 중 열기·열기 중 저장이 원본·저장 상태를 엇갈려 바꾸지 않게.
let savingProject = false;

// Schema version of the saved file. Distinct from the app UI version.
// 0.15 adds editing guides; older files without them load with an empty guide list.
// 0.16 adds coordplane + funcgraph (함수 그래프); older files simply lack both types,
// so their backfill target is 0 — loading an old file stays a no-op for them.
// 0.17 adds 다중 페이지(아트보드): the file now stores pages[] (each = objects/guides/
// layers/artboard + 문항 메타). Older files (single-page, top-level objects) are
// wrapped into one page by migrate(), so every previous save still loads intact.
const SCHEMA_VERSION = "0.17";

// Default artboard size for files saved before the artboard field existed.
const DEFAULT_ARTBOARD = { w: 90, h: 60 };

const APPARATUS_TEMPLATE_IDS = {
  wire: "E001",
  compass: "E002",
  pulley: "M001",
  clamp: "M004",
  scale: "M003",
  transistor: "E010",
  device_box: "E011",
  bar_magnet: "E012",
  electroscope: "E013",
  speaker: "W001",
  thermometer: "M010",
  phototube: "O010",
  slit: "O011",
  fringe_pattern: "O012",
};

// LABEL_CAPABLE_TYPES from object-types.js registry.

function normalizeLabelType(value, fallback = "quantity") {
  return value === "quantity" || value === "label" ? value : fallback;
}

/* ----- migrateObjectList: normalize/backfill one objects[] array ----- */
// Extracted so both the legacy top-level objects[] and every page's objects[]
// go through the exact same per-object migration.
function migrateObjectList(objects) {
  if (!Array.isArray(objects)) return [];
  return objects.map((obj) => {
      const next = {
        ...obj,
        positionLocked: obj.positionLocked ?? false,
      };
      if (LABEL_CAPABLE_TYPES.has(next.type)) {
        // labeler(콜아웃)만 "label"(정체) 기본; 사각형을 포함한 나머지 도형은
        // "quantity"(물리량·수식 글꼴) 기본이다. An explicit labelType is always
        // preserved, so a rect switched to "라벨" reloads as 신명중명조 정체.
        next.labelType = normalizeLabelType(next.labelType, next.type === "labeler" ? "label" : "quantity");
      }
      /* 상자 라벨 안쪽·바깥 두 슬롯 (docs/BOX_LABEL_DUAL_SPEC.md).
       * 옛 파일은 label/labelPos/labelType 하나만 갖는다 → 위치에 따라 한쪽 슬롯으로 옮긴다.
       * 옛 필드는 지우지 않는다 — 구버전 앱에서 열어도 최소한 하나는 보이게. */
      if ((next.type === "rect" || next.type === "ellipse") &&
          next.labelInner == null && next.labelOuter == null) {
        const pos = next.labelPos || "center";
        const inner = pos === "center";
        next.labelInner = inner ? (next.label ?? "") : "";
        next.labelInnerType = normalizeLabelType(next.labelType, "quantity");
        next.labelOuter = inner ? "" : (next.label ?? "");
        next.labelOuterPos = inner ? "right" : pos;
        // 옛 파일의 바깥 라벨은 전부 이름표(정체)였다 — 물리량 선택지가 없었다.
        next.labelOuterType = "label";
      }
      migrateObjectStyleMode(next);
      // 남이 준 파일의 바깥 그림 주소는 비운다(객체는 남는다) — 열기만 해도 그 서버로 요청이 나가므로.
      blankOutsideImageSources([next]);
      if (next.type === "text") {
        next.italic = next.italic ?? false;
        normalizeTextLayout(next); // 12-14: 쓰기 방향·정렬 — 모르는 값·기본값은 지운다(부재 = 옛 그림 그대로)
        if (Array.isArray(next.textRuns) && next.textRuns.length) {
          next.textRuns = normalizeTextRuns(next);
          next.text = next.text ?? textRunsToText(next.textRuns);
        }
      }
      if (next.type === "formula") {
        next.italic = next.italic ?? false;
        next.rawSource = next.rawSource ?? next.source ?? "";
      }
      if (next.type === "polyline") {
        // 경사면처리 fields: old files lack them → default to sharp corners.
        next.rounded = next.rounded ?? false;
        next.cornerRadius = next.cornerRadius ?? 10;
      }
      if (next.type === "optics" && next.kind === "object_arrow") {
        next.dashLength = next.dashLength ?? 0;
        next.dashGap = next.dashGap ?? 0;
      }
      if (next.type === "anglearc") {
        next.radius = next.radius ?? 14;
        next.startAngle = next.startAngle ?? 0;
        next.sweepAngle = next.sweepAngle ?? 60;
      }
      if (next.type === "rightangle") {
        next.size = next.size ?? 6;
        next.angle = next.angle ?? 0;
        next.orientation = next.orientation ?? 1;
      }
      if (next.type === "labeler") {
        next.p1 = next.p1 ?? { x: 0, y: 0 };
        next.p2 = next.p2 ?? { x: next.p1.x + 12, y: next.p1.y - 6 };
        next.text = next.text ?? "㉠";
        // Older files lack fontFamily → default to the Dotum-first normal stack
        // (render.js falls back to the same default when this is absent).
        next.fontFamily = next.fontFamily ?? DEFAULT_TEXT_FONT;
        next.labelSize = next.labelSize ?? DEFAULT_TEXT_SIZE_MM;
        next.strokeLevel = next.strokeLevel ?? 0;
        next.strokeWidth = next.strokeWidth ?? 0.2;
        // styled 심볼 run(구간/물리량)이 저장돼 있으면 정규화해 복원한다. 없으면 그대로
        // 두어(예전 라벨) 렌더가 일반 텍스트 경로를 타게 한다 — 하위 호환.
        if (Array.isArray(next.textRuns) && next.textRuns.length) {
          next.textRuns = normalizeTextRuns(next);
          next.text = next.text ?? textRunsToText(next.textRuns);
        }
      }
      if (next.type === "image") {
        // Image workflow fields. Older background-mode files are kept visible and
        // manageable, but their old non-interactive background flag maps to the
        // explicit image-only selection lock.
        const oldBackgroundLocked = next.mode === "background" && next.locked === true && next.recognized !== true;
        next.mode = next.mode === "background" ? "background" : "edit";
        next.opacity = typeof next.opacity === "number" ? next.opacity : 1;
        next.aspectLocked = next.aspectLocked ?? true;
        next.exportable = next.exportable ?? true;
        next.cutouts = Array.isArray(next.cutouts) ? next.cutouts : [];
        next.imageSelectionLocked = next.imageSelectionLocked ?? oldBackgroundLocked;
        next.locked = oldBackgroundLocked ? false : (next.locked ?? false);
        if (next.imageSelectionLocked) next.positionLocked = false;
        next.recognized = next.recognized === true;
      }
      if (next.type === "pendulum") {
        // Older/partial files: backfill every editable option so render + inspector
        // have a complete object. bobRadius omitted → derived from length at render.
        next.p1 = next.p1 ?? { x: 0, y: 0 };
        next.p2 = next.p2 ?? { x: next.p1.x, y: next.p1.y + 30 };
        next.showCenterGhost = next.showCenterGhost ?? true;
        next.showSymmetricGhost = next.showSymmetricGhost ?? true;
        next.showLengthLabel = next.showLengthLabel ?? true;
        next.lengthLabel = next.lengthLabel ?? "L_B";
        next.labelType = "quantity";
        next.strokeLevel = next.strokeLevel ?? 0;
        next.strokeWidth = next.strokeWidth ?? 0.2;
      }
      if (next.type === "svgAsset") {
        next.assetId = next.assetId ?? "pulley";
        next.x = next.x ?? 0;
        next.y = next.y ?? 0;
        next.w = next.w ?? 43;
        next.h = next.h ?? 38;
        next.rotation = next.rotation ?? 0;
        next.lockAspect = next.lockAspect ?? true;
      }
      if (next.type === "apparatus") {
        next.kind = next.kind ?? "wire";
        next.templateId = next.templateId ?? APPARATUS_TEMPLATE_IDS[next.kind] ?? null;
        next.x = next.x ?? 0;
        next.y = next.y ?? 0;
        next.w = next.w ?? 20;
        next.h = next.h ?? 12;
        next.rotation = next.rotation ?? 0;
        if (next.kind === "optical_bench") {
          Object.assign(next, opticalBenchSettings(next));
          next.lockAspect = next.lockAspect ?? true;
        }
        if (isLabApparatus(next)) {
          Object.assign(next, labSettings(next));
          next.lockAspect = next.lockAspect ?? true;
        }
        if (next.kind === "wire") {
          next.length = next.length ?? next.w ?? 24;
          next.angle = next.angle ?? 0;
          next.thickness = next.thickness ?? next.gap ?? 1.8;
          next.gap = next.gap ?? next.thickness;
        }
        if (next.kind === "compass") next.needleAngle = next.needleAngle ?? -90;
        if (next.kind === "compass" || next.kind === "pulley" || next.kind === "clamp" || next.kind === "scale") {
          next.lockAspect = next.lockAspect ?? true;
        }
        if (next.kind === "pulley") next.variant = next.variant ?? "basic";
        if (next.kind === "clamp") next.flipped = next.flipped ?? false;
        if (next.kind === "scale") next.displayText = next.displayText ?? "0.99 N";
        if (next.kind === "electroscope") {
          next.leafSpread = next.leafSpread ?? 0.55;
          next.lockAspect = next.lockAspect ?? true;
        }
      }
      if (next.type === "coordplane") {
        // 좌표평면(§3-1): 박스 + 표시 범위 + 격자/눈금/숫자라벨. labelType은 위
        // LABEL_CAPABLE_TYPES 경로에서 정규화된다(기본 "quantity").
        next.x = next.x ?? 0; next.y = next.y ?? 0;
        next.w = next.w ?? 80; next.h = next.h ?? 80;
        next.rotation = next.rotation ?? 0;
        next.lockAspect = next.lockAspect ?? true;      // square cells on resize
        next.axisVariant = next.axisVariant ?? "cross"; // 십자/L자/직선
        next.xMin = next.xMin ?? -5; next.xMax = next.xMax ?? 5;
        next.yMin = next.yMin ?? -5; next.yMax = next.yMax ?? 5;
        next.gridStepX = next.gridStepX ?? 1; next.gridStepY = next.gridStepY ?? 1;
        next.tickStepX = next.tickStepX ?? 1; next.tickStepY = next.tickStepY ?? 1; // 숫자 눈금 한칸값

        next.showAxisLines = next.showAxisLines ?? true;
        next.showGrid = next.showGrid ?? false;
        next.showTicks = next.showTicks ?? true;
        next.showTickLabels = next.showTickLabels ?? false;
        next.tickLabelSize = next.tickLabelSize ?? 2.6;
        // 눈금 라벨 모드(그래프 도구): 없음/숫자/문자. 구파일은 showTickLabels로 유도.
        next.tickLabelMode = next.tickLabelMode ?? (next.showTickLabels ? "number" : "none");
        next.tickTextX = Array.isArray(next.tickTextX) ? next.tickTextX : [];
        next.tickTextY = Array.isArray(next.tickTextY) ? next.tickTextY : [];
        // 고급(요구): 점선 격자 튀어나옴 네 끝. 구파일은 단일 gridOver(없으면 0.5)로 폴백.
        {
          const go = Number.isFinite(next.gridOver) ? next.gridOver : 0.5;
          next.gridOverXPos = Number.isFinite(next.gridOverXPos) ? next.gridOverXPos : go;
          next.gridOverXNeg = Number.isFinite(next.gridOverXNeg) ? next.gridOverXNeg : go;
          next.gridOverYPos = Number.isFinite(next.gridOverYPos) ? next.gridOverYPos : go;
          next.gridOverYNeg = Number.isFinite(next.gridOverYNeg) ? next.gridOverYNeg : go;
        }
        // 눈금 숫자 이동(요구 ②): 숫자별 위치 오프셋. 구파일엔 없으므로 빈 배열.
        next.tickMovable = next.tickMovable ?? false;
        next.tickOffX = Array.isArray(next.tickOffX) ? next.tickOffX : [];
        next.tickOffY = Array.isArray(next.tickOffY) ? next.tickOffY : [];
        // '표시' 레이어(요구 ③): 독립 주석. 구파일엔 없으므로 빈 배열.
        next.annMarkers = Array.isArray(next.annMarkers) ? next.annMarkers : [];
        next.annGuides = Array.isArray(next.annGuides) ? next.annGuides : [];
        next.annArrows = Array.isArray(next.annArrows) ? next.annArrows : [];
        next.guideLines = Array.isArray(next.guideLines) ? next.guideLines : [];
        next.legends = Array.isArray(next.legends) ? next.legends : [];
        next.annLabelPoints = Array.isArray(next.annLabelPoints) ? next.annLabelPoints : [];
        // 그래프 도구: 눈금/격자 칸 수 캡(gridCountX/Y)은 spread로 보존. 격자 초과분만 백필.
        next.gridOver = Number.isFinite(next.gridOver) ? next.gridOver : (next.gridCountX !== undefined ? 0.5 : 0);
        next.labelScale = Number.isFinite(next.labelScale) ? next.labelScale : 1; // 글씨 크기 배율
        next.labelX = next.labelX ?? "x"; next.labelY = next.labelY ?? "y";
        next.showAxisLabels = next.showAxisLabels ?? true;
        next.axisLabelSize = next.axisLabelSize ?? 3.5;
        next.showOrigin = next.showOrigin ?? true;
        next.exportable = next.exportable ?? true;
        next.strokeLevel = next.strokeLevel ?? 0;
        next.strokeWidth = next.strokeWidth ?? 0.2;
      }
      if (next.type === "funcgraph") {
        // 함수 그래프(§3-2): points[]는 월드 mm로 구운 캐시(렌더 실체). planeId는
        // 쓰기 경로(재샘플·평행이동)에서만 참조. 영역 그래프의 닫힌 경로도 보존.
        next.expr = next.expr ?? "";
        next.domainMin = next.domainMin ?? -5;
        next.domainMax = next.domainMax ?? 5;
        next.planeId = next.planeId ?? null;
        next.points = Array.isArray(next.points) ? next.points : [];
        next.closed = next.closed === true;
        next.strokeLevel = next.strokeLevel ?? 0;
        next.strokeWidth = next.strokeWidth ?? 0.2;
        next.dashLength = next.dashLength ?? 0;
        next.dashGap = next.dashGap ?? 0;
        next.labelShow = next.labelShow ?? false;
      }
      return next;
    });
}

/* ----- sanitizeGuides / sanitizeArtboard: shared normalizers ----- */
function sanitizeGuides(guides) {
  return Array.isArray(guides)
    ? guides.filter((g) => g && (g.axis === "x" || g.axis === "y") && typeof g.position === "number")
    : [];
}
function sanitizeArtboard(artboard) {
  // typeof NaN도 "number"라 기존 검사(=== "number")만으로는 0/음수/NaN이 그대로
  // 통과해 viewport.js의 나눗셈이 Infinity/NaN으로 붕괴한다. 유한 양수인지까지 확인.
  const okW = artboard && Number.isFinite(artboard.w) && artboard.w > 0;
  const okH = artboard && Number.isFinite(artboard.h) && artboard.h > 0;
  return (okW && okH)
    ? { w: artboard.w, h: artboard.h }
    : { ...DEFAULT_ARTBOARD };
}
function sanitizeMeta(meta) {
  const result = {
    number: meta && typeof meta.number === "string" ? meta.number : "",
    points: meta && typeof meta.points === "string" ? meta.points : "",
    ...(meta?.examLink && /^[a-zA-Z0-9_-]{1,80}$/.test(meta.examLink.tabId) && /^[a-zA-Z0-9_-]{1,80}$/.test(meta.examLink.assetId)
      ? {examLink:{tabId:meta.examLink.tabId,assetId:meta.examLink.assetId}} : {}),
    ...(/^[a-zA-Z0-9_-]{1,80}$/.test(meta?.examRevisionId || '') ? {examRevisionId:meta.examRevisionId} : {}),
    // 5E_exam 문항과 이어진 그림 페이지. 불러올 때 지우면 「5E 원본 편집」이 연결을 못 찾아 옛 원본으로 페이지를 또 만든다(M44).
    ...(/^[a-zA-Z0-9_-]{1,80}$/.test(meta?.exampoolLink?.questionId || '') && /^[a-zA-Z0-9_-]{1,80}$/.test(meta.exampoolLink.assetId || '')
      ? {exampoolLink:{questionId:meta.exampoolLink.questionId,assetId:meta.exampoolLink.assetId}} : {}),
  };
  if(result.examLink){
    // The ordinary drawing migration must retain exam export/layout drafts.
    // Validate before copying so malformed project metadata fails atomically.
    for(const key of ['examRender','examDraftRender'])if(meta[key]!==undefined){
      if(meta[key]!==null)validateFigureRender(meta[key]);
      result[key]=meta[key]===null?null:JSON.parse(JSON.stringify(meta[key]));
    }
    if(meta.examEditScope!==undefined){if(!['source','annotations'].includes(meta.examEditScope))throw new Error('그림 편집 이력이 올바르지 않습니다.');result.examEditScope=meta.examEditScope;}
    if(meta.examAnnotationBaseline!==undefined){validateAnnotationPatch(meta.examAnnotationBaseline,meta.examAnnotationBaseline);result.examAnnotationBaseline=JSON.parse(JSON.stringify(meta.examAnnotationBaseline));}
  }
  return result;
}

let _loadSeq = 0;
function makePageId() { return `page_load_${Date.now().toString(36)}_${++_loadSeq}`; }

/* ----- migratePage: normalize one page record (objects + guides + layers + meta) ----- */
function migratePage(page, index) {
  const hasLayers = !!page && hasOwn(page, "layers");
  return {
    id: page && page.id ? page.id : makePageId(),
    name: page && typeof page.name === "string" && page.name ? page.name : `페이지 ${index + 1}`,
    meta: sanitizeMeta(page && page.meta),
    objects: migrateObjectList(page && page.objects),
    guides: sanitizeGuides(page && page.guides),
    ...(hasLayers ? { layers: page.layers } : {}),
    artboard: sanitizeArtboard(page && page.artboard),
  };
}

/* ----- migrate: bring an older saved file up to the current schema -----
 * 0.17 introduced pages[]. Files saved before that carry a single drawing at the
 * top level (objects/guides/layers/artboard) and NO pages field — we wrap them
 * into a single page here, so every previous save keeps loading intact. */
export function migrate(data) {
  if (!data || typeof data !== "object") return data;

  // New (0.17+) format: already has pages[]. Normalize each page.
  if (Array.isArray(data.pages)) {
    const pages = data.pages.map((p, i) => migratePage(p, i));
    const activePageId = pages.some((p) => p.id === data.activePageId)
      ? data.activePageId
      : (pages[0] ? pages[0].id : null);
    return { ...data, pages, activePageId };
  }

  // Legacy single-page file: wrap the top-level drawing into page 1.
  if (!Array.isArray(data.objects)) return data;
  const legacyPage = {
    name: "페이지 1",
    objects: data.objects,
    guides: data.guides,
    artboard: data.artboard,
  };
  if (hasOwn(data, "layers")) legacyPage.layers = data.layers;
  const page = migratePage(legacyPage, 0);
  return { ...data, pages: [page], activePageId: page.id };
}

/* ----- serialize: build the saved-file object from live state ----- */
// Emits pages[]; the active page's live top-level 4 fields are substituted in so
// unsaved edits on the current page are captured without a prior write-back call.
export function serialize(s) {
  const withoutDelayedCuts = (objects) => Array.isArray(objects) && objects.some((o) => o?.delayedCut === true)
    ? objects.filter((o) => o?.delayedCut !== true) : objects;
  const pages = (s.pages || []).map((p) => {
    const isActive = p.id === s.activePageId;
    return {
      id: p.id,
      name: p.name,
      meta: p.meta || { number: "", points: "" },
      // 지연 자르기의 자를 선은 문서 내용이 아니다 — 저장·자동 저장·한글 그림 원본에 넣지 않는다.
      objects: withoutDelayedCuts(isActive ? s.objects : p.objects),
      guides: isActive ? s.guides : p.guides,
      layers: isActive ? s.layers : p.layers,
      artboard: isActive ? s.artboard : p.artboard,
    };
  });
  return {
    version: SCHEMA_VERSION,
    pages,
    activePageId: s.activePageId,
    // groups omitted on purpose — derived from obj.groupId on load.
  };
}

/* Native Save As opens directly; unsupported browsers confirm a download name. */
let portableProjectIO = {};
export function configurePortableProjectIO(value) { portableProjectIO = value; }
export async function saveProject(state) {
  if (savingProject) return { kind: "cancelled" };
  const outcome = await saveProjectFile(state);
  recordFeature('save', { cancelled: 'stop', failed: 'fail' }[outcome?.kind] || 'ok', { reason: 'folder' });
  return outcome;
}
async function saveProjectFile(state) {
  savingProject = "save";
  try {
    let filename = timestampProjectFilename();
    // Open the native picker while the click still carries user activation.
    const handlePromise=!window.fiveEDesktop?.project?.saveBytes && window.showSaveFilePicker ? window.showSaveFilePicker({suggestedName:filename,types:[{description:"5E 프로젝트 파일",accept:{"application/zip":[".5e"]}}]}) : null;
    if(handlePromise) void handlePromise.catch(()=>{});
    const statusToken = captureProjectStatus(state);
    const json = JSON.stringify(serialize(state.get()), null, 2);
    const examBlob = await portableProjectIO.saveExam?.();
    const workspace = !examBlob && portableProjectIO.snapshot ? await portableProjectIO.snapshot() : undefined;
    const drawing=workspace?.drawing || JSON.parse(json);
    const {drawing:workspaceDrawing,...context}=workspace || {};
    const blob = examBlob || buildFiveEProject({kind:"drawing",drawing,...(workspace?{workspace:context}:{})});
    if (window.fiveEDesktop?.project?.saveBytes) {
      const outcome = await window.fiveEDesktop.project.saveBytes({ bytes:Array.from(new Uint8Array(await blob.arrayBuffer())), suggestedName: filename });
      if (outcome?.kind === "failed") throw new Error('파일을 기록하지 못했습니다.');
      if (outcome?.kind === "saved") {
        markProjectStatus(state, statusToken, "file");
      }
      return outcome;
    }
    if (window.showSaveFilePicker) {
      const handle = await handlePromise;
      const writable = await handle.createWritable();
      try {
        await writable.write(blob);
        await writable.close();
      } catch (error) {
        try { await writable.abort?.(); } catch { /* 이미 닫힌 경우에도 첫 오류를 알린다. */ }
        throw error;
      }
      markProjectStatus(state, statusToken, "file");
      return { kind: "saved" };
    }
    await loadSavedProjectDir();
    const target = await chooseProjectSaveTarget(filename, {
      directorySupported: FS_DIR_SUPPORTED,
      directoryName: currentProjectDirName(),
      pickDirectory: async () => {
        await pickProjectDir();
        return currentProjectDirName();
      },
    });
    if (target.kind === 'cancelled') return { kind: "cancelled" };
    filename = target.filename;
    if (target.kind === 'directory') {
      if (!(await writeProjectToDir(filename, blob))) throw new Error('선택한 폴더에 파일을 기록하지 못했습니다.');
      markProjectStatus(state, statusToken, "file");
      return { kind: "saved" };
    }
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    markProjectStatus(state, statusToken, "download");
    return { kind: "download-requested" };
  } catch (error) {
    if (error?.name === 'AbortError') return { kind: "cancelled" };
    await showAlert('프로젝트 파일을 저장하지 못했습니다. 작업은 그대로 유지됩니다.\n다시 저장해 주세요.\n' + (error?.message || ''), { title: '저장 실패' });
    return { kind: "failed" };
  } finally {
    savingProject = false;
  }
}

/* ----- defaultLayers: fresh 3-layer set for pages saved without layers ----- */
function defaultLayers() {
  return [
    { id: 1, name: "레이어 1", visible: true },
    { id: 2, name: "레이어 2", visible: true },
    { id: 3, name: "레이어 3", visible: true },
  ];
}

function isRecord(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function hasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isStringId(value) {
  return typeof value === "string" && value.length > 0;
}

function isLayerId(value) {
  return isStringId(value) || (typeof value === "number" && Number.isFinite(value));
}

function assertUniqueIds(items, getId, label) {
  const ids = new Set();
  for (const item of items) {
    const id = getId(item);
    if (ids.has(id)) throw new Error(`${label} ID가 중복되었습니다.`);
    ids.add(id);
  }
}

const OBJECT_TYPE_ID_SET = new Set(OBJECT_TYPE_IDS);

function isFinitePoint(value) {
  return isRecord(value) && Number.isFinite(value.x) && Number.isFinite(value.y);
}

function validateObjectGeometry(object) {
  if (SIZE_TYPES.has(object.type)) {
    if (![object.x, object.y, object.w, object.h].every(Number.isFinite)) {
      throw new Error(`${object.type} 객체의 위치/크기 형식이 올바르지 않습니다.`);
    }
  }
  if (ENDPOINT_HANDLE_TYPES.has(object.type)) {
    if (!isFinitePoint(object.p1) || !isFinitePoint(object.p2)) {
      throw new Error(`${object.type} 객체의 끝점 형식이 올바르지 않습니다.`);
    }
  }
  if (POINT_ARRAY_TYPES.has(object.type)) {
    if (!Array.isArray(object.points) || object.points.some(point => !isFinitePoint(point))) {
      throw new Error(`${object.type} 객체의 점 목록 형식이 올바르지 않습니다.`);
    }
  }
  if (TEXT_MEASURED_TYPES.has(object.type)
      || object.type === "anglearc" || object.type === "rightangle") {
    if (!Number.isFinite(object.x) || !Number.isFinite(object.y)) {
      throw new Error(`${object.type} 객체의 위치 형식이 올바르지 않습니다.`);
    }
  }
}

function validateObjects(objects, { geometry = false } = {}) {
  if (!Array.isArray(objects)) throw new Error("객체 목록 형식이 올바르지 않습니다.");
  for (const object of objects) {
    if (!isRecord(object) || !isStringId(object.id)) {
      throw new Error("객체에는 유효한 ID가 필요합니다.");
    }
    if (!OBJECT_TYPE_ID_SET.has(object.type)) {
      throw new Error(`지원하지 않는 객체 형식입니다: ${String(object.type || "(없음)")}`);
    }
    if (hasOwn(object, "groupId") && object.groupId != null && !isStringId(object.groupId)) {
      throw new Error("객체 그룹 ID 형식이 올바르지 않습니다.");
    }
    if (hasOwn(object, "layerId") && object.layerId != null && !isLayerId(object.layerId)) {
      throw new Error("객체 레이어 ID 형식이 올바르지 않습니다.");
    }
    if (geometry) validateObjectGeometry(object);
  }
  assertUniqueIds(objects, (object) => object.id, "객체");
}

function validateLayers(layers) {
  if (!Array.isArray(layers)) throw new Error("레이어 목록 형식이 올바르지 않습니다.");
  for (const layer of layers) {
    if (!isRecord(layer) || !isLayerId(layer.id)) {
      throw new Error("레이어에는 유효한 ID가 필요합니다.");
    }
  }
  assertUniqueIds(layers, (layer) => layer.id, "레이어");
}

function validateRawPage(page) {
  if (!isRecord(page)) throw new Error("페이지 형식이 올바르지 않습니다.");
  if (hasOwn(page, "id") && !isStringId(page.id)) {
    throw new Error("페이지 ID 형식이 올바르지 않습니다.");
  }
  validateObjects(page.objects);
  if (hasOwn(page, "layers")) validateLayers(page.layers);
}

function validateRawProject(data) {
  if (!isRecord(data)) throw new Error("프로젝트 파일 형식이 올바르지 않습니다.");
  if (hasOwn(data, "pages")) {
    if (!Array.isArray(data.pages) || data.pages.length === 0) {
      throw new Error("페이지 목록 형식이 올바르지 않습니다.");
    }
    for (const page of data.pages) validateRawPage(page);
    assertUniqueIds(data.pages.filter((page) => hasOwn(page, "id")), (page) => page.id, "페이지");
    if (hasOwn(data, "activePageId") && data.activePageId != null && !isStringId(data.activePageId)) {
      throw new Error("활성 페이지 ID 형식이 올바르지 않습니다.");
    }
    return;
  }
  validateObjects(data.objects);
  if (hasOwn(data, "layers")) validateLayers(data.layers);
}

function buildGroups(objects) {
  const groups = new Map();
  for (const object of objects) {
    if (!object.groupId) continue;
    const members = groups.get(object.groupId);
    if (members) members.push(object.id);
    else groups.set(object.groupId, [object.id]);
  }
  return Array.from(groups, ([id, memberIds]) => ({ id, memberIds }));
}

export function prepareLoadedProject(data) {
  validateRawProject(data);
  const migrated = migrate(data);
  const pages = migrated.pages.map((page) => ({
    id: page.id,
    name: page.name,
    meta: page.meta || { number: "", points: "" },
    objects: page.objects,
    guides: page.guides,
    layers: Array.isArray(page.layers) && page.layers.length ? page.layers : defaultLayers(),
    artboard: page.artboard || { ...DEFAULT_ARTBOARD },
  }));
  assertUniqueIds(pages, (page) => page.id, "페이지");
  for (const page of pages) {
    if (!isStringId(page.id)) throw new Error("페이지 ID 형식이 올바르지 않습니다.");
    validateObjects(page.objects, { geometry: true });
    validateLayers(page.layers);
  }
  const active = pages.find((page) => page.id === migrated.activePageId) || pages[0];
  if (!active) throw new Error("열 수 있는 페이지가 없습니다.");
  return { pages, activePageId: active.id, active, groups: buildGroups(active.objects) };
}

/* ----- applyLoaded: replace drawing data through the store (re-renders) ----- */
// data.pages[] is guaranteed by migrate(). The active page's 4 fields are lifted
// to the top level (the live drawing), the rest stay in s.pages — the same swap
// structure pages.js maintains, so render/pick/etc. read the active page as before.
export function applyLoaded(state, data) {
  const prepared = prepareLoadedProject(data);
  const previous = state.get();
  const rollback = {
    pages: previous.pages,
    activePageId: previous.activePageId,
    objects: previous.objects,
    guides: previous.guides,
    layers: previous.layers,
    artboard: previous.artboard,
    groups: previous.groups,
    undoStack: previous.undoStack,
    redoStack: previous.redoStack,
    selectedIds: previous.selectedIds,
    selectedGuideId: previous.selectedGuideId,
    targetedId: previous.targetedId,
    draft: previous.draft,
    draftText: previous.draftText,
    activeLayerId: previous.activeLayerId,
  };
  try {
    state.update((s) => {
      s.pages = prepared.pages;
      s.activePageId = prepared.activePageId;

      // Lift the active page's data to the live top-level fields.
      s.objects = prepared.active.objects;
      s.guides = prepared.active.guides;
      s.layers = prepared.active.layers;
      s.artboard = prepared.active.artboard;

      s.groups = prepared.groups;

      // Fresh session for the opened file: drop history + selection.
      s.undoStack = [];
      s.redoStack = [];
      s.selectedIds = [];
      s.selectedGuideId = null;
      s.targetedId = null;
      s.draft = null;
      s.draftText = null;

      // Keep activeLayerId valid against the loaded layers.
      if (!s.layers.some((l) => l.id === s.activeLayerId)) {
        s.activeLayerId = s.layers[0] ? s.layers[0].id : 1;
      }
      // viewBox is left as-is on purpose (do not restore saved view).
    });
  } catch (error) {
    Object.assign(previous, rollback);
    try {
      state.update(() => {});
    } catch (_) {}
    throw error;
  }
  // 이미지 배치 대기 상태(_placement)가 남아있으면 정리한다 — 프로젝트를 새로
  // 불러와 objects가 통째로 교체되는데 대기 중이던 placeholder id를 계속 들고
  // 있으면 이후 클릭/Escape 처리가 존재하지 않는 오브젝트를 참조하게 된다.
  if (_placement) {
    _placement = null;
    if (_placementHint) _placementHint.hidden = true;
  }
}

/* ----- 5E_exam으로 넘겨 열기: 출제 칸을 열고(처음이면 다 읽힐 때까지) 바이트를 보낸다 ----- */
async function openSheetInExam(name, bytes) {
  const entry = document.getElementById('exam-pool-open');
  for (let waited = 0; entry?.disabled && waited < 5000; waited += 100) await new Promise(r => setTimeout(r, 100));
  if (!entry || entry.disabled) throw new Error('5E_exam을 준비하지 못했습니다. 잠시 뒤 다시 열어 주세요.');
  if (document.getElementById('exampool-sheet-workspace')?.hidden !== false) entry.click();
  const frame = () => document.querySelector('#exampool-sheet-workspace iframe');
  const until = Date.now() + 30000;
  while (Date.now() < until) {
    const doc = frame()?.contentDocument, bar = doc?.querySelector('#status');
    if (doc?.readyState === 'complete' && bar && bar.textContent !== '준비 중' && doc.querySelector('#excel-file')) break;
    await new Promise(r => setTimeout(r, 100));
  }
  const target = frame()?.contentWindow;
  if (!target) throw new Error('5E_exam을 열지 못했습니다.');
  target.postMessage({ channel: '5e-question-sheet', action: 'open-project-file', name, bytes }, location.protocol === 'file:' ? '*' : location.origin);
}

/* ----- openProject: read a .5e (or legacy .json) file and load it into state -----
 * 12-02 F192: 적용·취소·오류로 끝나면 풀리는 약속을 돌려준다 — 설치판 열기 줄(project-launch.js)이 앞 파일이 끝난 뒤 다음 파일을 연다.
 * askReplace는 함수로도 받아 그 파일 차례가 되었을 때(앞 파일을 연 뒤의 상태로) 판단한다. */
function openProject(state, file, { askReplace = true } = {}) {
  const png = /\.png$/i.test(file.name);
  if (png && file.size > EDITABLE_PNG_MAX_BYTES) {
    void showAlert('원본 포함 PNG는 최대 64 MiB까지 열 수 있습니다.', { title: "프로젝트 파일 용량 초과" });
    return;
  }
  const executable = /\.exe$/i.test(file.name);
  if (executable && file.size > 64 * 1024 * 1024) { alert('프로젝트 실행 파일이 너무 큽니다.'); return; }
  if (!executable) {
    const sizeError = projectFileSizeError(file);
    if (sizeError) {
      void showAlert(sizeError, { title: "프로젝트 파일 용량 초과" });
      return;
    }
  }
  let portable = null;
  // 읽기 → 검증 → (확인) → 교체 → 저장 상태. 교체 전에 끝나면 원본·저장 상태는 그대로다.
  if (savingProject) {
    void showAlert("다른 프로젝트 파일을 열거나 저장하는 중입니다. 끝난 뒤 다시 열어 주세요. 지금 작업은 그대로입니다.", { title: "잠시 뒤 다시 열기" });
    return Promise.resolve({ kind: "busy", busy: savingProject });
  }
  savingProject = "open";
  return transactOpen({
    read: async () => {
      try { return await readFileBytes(file); }
      catch (error) { const e = new Error("파일을 읽는 중 오류가 발생했습니다."); e.readFailed = true; e.cause = error; throw e; }
    },
    // 검증: 시험지 넘기기처럼 다른 길로 끝나면 null.
    verify: async (bytes) => {
      const json = executable ? await extractWindowsProjectSource(bytes) : null;
      const figure = png ? readEditablePng(bytes, prepareLoadedProject) : null;
      if (png && !figure) throw new Error("이 PNG에는 5E 원본이 없습니다. 이미지 불러오기로 넣어주세요.");
      portable = !png && !executable ? parseFiveEProject(bytes,prepareLoadedProject) : null;
      // 1.7.1: 문항·시험지(.5e kind 'sheet')는 5E_exam으로 넘긴다 — 5E_exam의 「불러올 내용 확인」 창이 확인을 맡는다.
      if (portable?.kind === 'sheet') {
        if (document.documentElement.dataset.mode === 'lite') {
          const toPro = await showConfirm("Lite에서는 그림 파일만 열 수 있습니다. 이 시험지는 Pro에서 열립니다.\nPro로 바꾼 뒤 다시 열어 주세요. 지금 작업은 그대로 남습니다.", { title: "Pro로 바꿀까요?", okText: "Pro로 바꾸기", cancelText: "닫기", icon: "swap" });
          if (toPro) void window.fiveEModeSwitch?.();
          return null;
        }
        await openSheetInExam(file.name, new Uint8Array(bytes));
        return null;
      }
      if (!png && !executable && (!portable || portable.kind === 'exam')) {
        // Lite는 그림(image)만 연다 — 시험지는 막다른 경고 대신 Pro로 바꾸는 길로 이어 준다(11-14).
        if (document.documentElement.dataset.mode === 'lite') {
          const toPro = await showConfirm("Lite에서는 그림 파일만 열 수 있습니다. 이 시험지는 Pro에서 열립니다.\nPro로 바꾼 뒤 다시 열어 주세요. 지금 작업은 그대로 남습니다.", { title: "Pro로 바꿀까요?", okText: "Pro로 바꾸기", cancelText: "닫기", icon: "swap" });
          if (toPro) void window.fiveEModeSwitch?.();
          return null;
        }
        if (!portableProjectIO.openExam) throw new Error('시험지 작업 공간을 준비해주세요.');
        // 시험지 종류 .5e도 그림 프로젝트 열기와 같이 먼저 묻는다 — 묻지 않고 그림 페이지·되돌리기 기록이 통째로 바뀌던 것(H4).
        const okExam = await showConfirm(
          "지금 작업은 먼저 자동 저장한 뒤 바꿉니다.",
          { title: "이 시험지 프로젝트를 열까요?", okText: "열기", cancelText: "취소", icon: "folder" },
        );
        if (!okExam) return null;
        // 12-02 F164: 문구대로 지금 그림을 복구 기록(「이어서 하기」)에 먼저 남긴다 — 남기지 못하면 열지 않는다(아래 catch가 알림).
        // autosave.js가 이 파일을 불러오므로 고리를 피해 누를 때 불러온다.
        const { createRecoveryCheckpoint } = await import("./autosave.js?v=1.7.0-four-session-integration");
        await createRecoveryCheckpoint(state, { reason: "open-exam" });
        await portableProjectIO.openExam(new Uint8Array(bytes));return null;
      }
      const data = png ? figure.source : executable ? JSON.parse(json) : portable.drawing;
      prepareLoadedProject(data);
      return { data, figure };
    },
      // 파일이 유효하다고 확인된 뒤에만 묻는다(깨진 파일은 확인창 없이 바로 에러).
      // applyLoaded는 undoStack까지 비워 되돌릴 수 없는 '대체'다 — 폴더에 섞여 있던
      // .json이 캔버스에 실수로 떨어지거나 '열기'를 잘못 눌러도 아무 확인 없이
      // 현재 작업 전체가 사라지던 것을 막는다.
      // 11-17 B3: .5e를 두 번 눌러 열 때(설치판 open-file·argv)는 잃을 작업이 없으면 묻지 않는다 — 웹 열기 줄(project-launch.js)과 같게.
    confirm: async () => !(typeof askReplace === "function" ? askReplace() : askReplace) || await showConfirm(
        "지금 작업이 이 파일 내용으로 바뀝니다. 저장하지 않은 지금 작업은 사라집니다.",
        { title: "이 프로젝트 파일을 열까요?", okText: "열기", cancelText: "취소", tone: "danger", icon: "folder" },
      ),
    // 교체: 여기서만 원본이 바뀐다.
    replace: async ({ data, figure }) => {
      if (png && portableProjectIO.restore) {
        const context = figure.context;
        await portableProjectIO.restore({ drawing:data,
          ...(context ? {viewBox:context.viewBox,selectedIds:context.selectedIds} : {}),
          ...(context?.ai ? {ai:{workspaces:[context.ai.snapshot],activeWorkspace:0}} : {}),
        });
      }
      else if (portable?.workspace && portableProjectIO.restore) await portableProjectIO.restore(portable.workspace);
      else applyLoaded(state, data);
    },
    // 교체가 끝난 뒤에만 「파일과 같음」으로 표시한다(교체 실패면 저장 상태 그대로).
    commit: () => markProjectStatus(state, captureProjectStatus(state), "file"),
  }).catch((err) => {
    // On any failure, do NOT corrupt current state — just warn.
    if (err?.readFailed) alert(err.message);
    else alert("프로젝트 파일을 열 수 없습니다.\n" + (err && err.message ? err.message : err));
  }).finally(() => { savingProject = false; });
}

/* ----- image import: file-picker + drag-and-drop helper ----- */
let _imgIdCounter = 0;
let _placement = null;
let _placementHint = null;

function finishImagePlacement(state) {
  if (!_placement) return;
  _placement = null;
  if (_placementHint) _placementHint.hidden = true;
  state.update((s) => { s.activeTool = "V"; });
}

function cancelImagePlacement(state) {
  if (!_placement) return;
  const { objectId } = _placement;
  _placement = null;
  if (_placementHint) _placementHint.hidden = true;
  state.update((s) => {
    s.objects = s.objects.filter((o) => o.id !== objectId);
    s.selectedIds = (s.selectedIds || []).filter((id) => id !== objectId);
    s.targetedId = null;
    s.activeTool = "V";
  });
}

function beginImagePlacement(state, objectId) {
  finishImagePlacement(state);
  _placement = { objectId };
  if (_placementHint) _placementHint.hidden = false;
}

function readImageFile(file, dropPos, state) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const rawSrc = e.target.result;
    const img = new Image();
    img.onload = async () => {
      const { w: artboardW, h: artboardH } = state.get().artboard;
      const scale = Math.min(
        (artboardW * 0.9) / img.naturalWidth,
        (artboardH * 0.9) / img.naturalHeight
      );
      // 12-03: 5E가 저장한 PNG(150 dpi 이상 pHYs)는 적힌 실제 크기(mm)로 — 화소 수로 맞추면 크게 들어왔다.
      const physical = pngDataUrlPhysicalMm(rawSrc, { w: img.naturalWidth, h: img.naturalHeight }, state.get().artboard);
      const w = physical ? physical.w : img.naturalWidth * scale;
      const h = physical ? physical.h : img.naturalHeight * scale;
      const center = dropPos || { x: 0, y: 0 };
      const minX = -artboardW / 2;
      const minY = -artboardH / 2;
      const x = Math.min(Math.max(center.x - w / 2, minX), artboardW / 2 - w);
      const y = Math.min(Math.max(center.y - h / 2, minY), artboardH / 2 - h);
      // 붙여넣기(Ctrl+V) 경로는 고해상도 원본을 downscaleIfNeeded로 축소해 저장하는데,
      // 드래그앤드롭만 이 처리가 없어 스마트폰 사진 같은 고해상도 원본이 그대로 저장돼
      // 프로젝트 파일·자동저장 스냅샷을 수십 MB로 부풀렸다 — 같은 축소를 적용한다.
      // 캔버스 위 표시 크기(w/h, 위 스케일)는 원본 픽셀 수와 무관해 변하지 않는다.
      const { src } = await downscaleIfNeeded(rawSrc, { w: img.naturalWidth, h: img.naturalHeight });
      let objectId;
      state.update((s) => {
        // 이미지 삽입을 undo 스택에 기록(예전엔 누락돼 Ctrl+Z가 삽입 이전의 다른 작업까지
        // 한꺼번에 되돌렸음 — 클립보드 붙여넣기 경로와 동일하게 스냅샷 push + redo clear).
        const snap = jsonClone(s.objects);
        const newObj = applyNewObjectStyleDefaults({
          id: `obj_${Date.now().toString(36)}_img${++_imgIdCounter}`,
          type: "image",
          src,
          x,
          y,
          w,
          h,
          rotation: 0,
          mode: "edit",
          opacity: 1,
          aspectLocked: true,
          exportable: true,
          cutouts: [],
          locked: false,
          positionLocked: false,
          imageSelectionLocked: false,
          layerId: s.activeLayerId,
          order: s.objects.length,
        });
        objectId = newObj.id;
        s.objects.push(newObj);
        s.undoStack.push(snap);
        s.redoStack = [];
        s.selectedIds = [newObj.id];
        s.targetedId = null;
        s.activeTool = "V";
      });
      beginImagePlacement(state, objectId);
    };
    img.src = rawSrc;
  };
  reader.readAsDataURL(file);
}

function initProjectShortcuts(state, fileInput) {
  window.addEventListener("keydown", (e) => {
    if (!modKey(e) || e.shiftKey || e.altKey) return;
    const key = shortcutKey(e);
    if (key !== "o" && key !== "s") return;
    const handled = e.defaultPrevented;
    e.preventDefault();
    // 오브젝트 창·5E_hwp(조판 창) 등 그림 화면을 덮은 창이 있으면 그림 프로젝트를 열거나 저장하지 않는다(F072·F089).
    if (handled || e.repeat || isComposingKey(e) || document.querySelector(".modal-overlay:not([hidden])") || hasBlockingModal()) return;
    // Commit the focused editor field before capturing the project snapshot.
    if (isEditingTarget(e.target)) e.target.blur?.();
    if (document.querySelector(".modal-overlay:not([hidden])")) return;
    if (key === "o") fileInput.click();
    else void saveProject(state);
  });
}

/* ----- initProjectIO: wire the top-bar buttons + hidden file input ----- */
export function initProjectFileOpening(state, ready, { onReceive } = {}) {
  initProjectLaunch({ state, ready, onReceive, prepare: prepareLoadedProject, apply: applyLoaded,
    needsConfirm: () => initProjectStatus(state, serialize).hasUnsavedWork(),
    mark: () => markProjectStatus(state, captureProjectStatus(state), 'file'),
    openFile: async payload => {if(payload.bytes) await openProject(state,new File([new Uint8Array(payload.bytes)],payload.name || '프로젝트.5e'),{ askReplace: () => initProjectStatus(state, serialize).hasUnsavedWork() });} });
}

export function initProjectIO(state, svg) {
  // initPages wraps the initial drawing later in the same boot task.
  queueMicrotask(() => initProjectStatus(state, serialize));
  const imageImportBtn = document.getElementById("image-import");

  _placementHint = document.createElement("div");
  _placementHint.className = "image-placement-hint";
  _placementHint.textContent = "원하는 크기로 조정이 완료되면 Enter를 눌러주세요.";
  _placementHint.hidden = true;
  const canvasWrap = svg && svg.closest(".canvas-wrap");
  if (canvasWrap) canvasWrap.appendChild(_placementHint);

  window.addEventListener("keydown", (e) => {
    if (!_placement || (e.key !== "Enter" && e.key !== "Escape")) return;
    // 캡처 단계+stopImmediatePropagation이라 조건이 _placement뿐이면 포커스가 어디 있든
    // 가로챈다 — 이미지 배치 확정 대기 중에 페이지 이름 변경/수식 편집기 같은 다른 입력이
    // 열려 있으면 그 다이얼로그의 Enter/Escape가 아예 도달하지 못하고 대신 이미지가
    // 확정/삭제된다. 다른 곳(tools.js 등)과 같은 INPUT/TEXTAREA/contentEditable 가드로,
    // 실제로 다른 입력에 포커스가 가 있을 때는 그쪽 처리를 우선시킨다.
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === "Escape") cancelImagePlacement(state);
    else finishImagePlacement(state);
  }, true);

  // Hidden file input for 5E projects. Legacy .json files remain supported.
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.id = "project-source-file";
  // Safari's native picker can disable unregistered .5e/.5exam extensions.
  // Leave its format filter unset; openProject validates the actual bytes and
  // size before asking to replace any drawing or document.
  fileInput.style.display = "none";
  document.body.appendChild(fileInput);

  // 1.8.0(A19): 프로젝트(.5e) 저장·열기는 ⌘S/⌘O(아래 initProjectShortcuts)와 아래 줄 저장 상태 — 파일 메뉴에는 이미지 불러오기·내보내기만.
  // ⌘K·시작 화면 등 다른 길은 이 한 벌을 부른다.
  window.fiveEProject = { save: () => saveProject(state), open: () => fileInput.click() };
  // 5E_exam·5E_hwp에서 다른 종류의 .5e를 골랐을 때 여기로 넘어온다 — 종류를 보고 맞는 프로그램에서 연다.
  window.addEventListener("5e:project-open", (e) => {
    const { name, bytes } = e.detail || {};
    window.dispatchEvent(new CustomEvent('5e:exampool-close'));
    // 5E_exam(iframe)에서 온 바이트는 다른 창 영역의 객체라 instanceof로 가리면 놓친다.
    if (ArrayBuffer.isView(bytes) || Object.prototype.toString.call(bytes) === '[object ArrayBuffer]') openProject(state, new File([new Uint8Array(bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes)], String(name || '프로젝트.5e')));
  });

  initProjectShortcuts(state, fileInput);

  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    if (file) openProject(state, file);
    // Reset so selecting the same file again still fires "change".
    fileInput.value = "";
  });

  // ===== 이미지 불러오기: 다중 파일 + '한 페이지에 넣기' / '페이지별로 넣기' =====
  // 클릭 시 우측 서브메뉴에서 배치 방식을 고른다. 배치는 비대화형 자동 배치
  // (아트보드 원점 기준 fit). '한 페이지'는 겹침 방지용 카스케이드 오프셋.
  const imageInput = document.createElement("input");
  imageInput.type = "file";
  imageInput.accept = "image/png,image/jpeg";
  imageInput.multiple = true;
  imageInput.style.display = "none";
  document.body.appendChild(imageInput);

  let importMode = "single-page"; // 'single-page' | 'per-page'

  const fileToDataURL = (file) =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ""));
      r.onerror = () => reject(new Error("read fail"));
      r.readAsDataURL(file);
    });

  // 모든 이미지를 현재 페이지에 (겹치지 않게 살짝 카스케이드)
  async function importOnePage(files) {
    const OFF = 4; // mm
    let i = 0;
    for (const file of files) {
      try {
        const src = await fileToDataURL(file);
        await insertImageFromSrc(state, src, { at: { x: 0, y: 0 }, offset: { dx: i * OFF, dy: i * OFF }, physicalSize: true });
      } catch (_) { /* 디코드 실패 파일은 건너뜀 */ }
      i++;
    }
  }

  // 이미지마다 새 페이지 (현재 페이지가 비어 있으면 첫 장은 현재 페이지 재사용)
  async function importPerPage(files) {
    const startEmpty = (state.get().objects || []).length === 0;
    let i = 0;
    for (const file of files) {
      try {
        const src = await fileToDataURL(file);
        if (!(i === 0 && startEmpty)) addPage(state);
        await insertImageFromSrc(state, src, { at: { x: 0, y: 0 }, physicalSize: true });
      } catch (_) { /* 디코드 실패 파일은 건너뜀 */ }
      i++;
    }
  }

  imageInput.addEventListener("change", async () => {
    const files = Array.from(imageInput.files || []);
    imageInput.value = "";
    if (!files.length) return;
    if (importMode === "per-page") await importPerPage(files);
    else await importOnePage(files);
  });

  // 파일 메뉴 리스트 안, 우측 플라이아웃 서브메뉴
  if (imageImportBtn) {
    const fileMenuList = imageImportBtn.closest(".file-menu-list");
    const submenu = document.createElement("div");
    submenu.className = "file-submenu";
    submenu.hidden = true;
    submenu.innerHTML =
      '<button type="button" class="file-menu-item file-submenu-item" data-mode="single-page">' +
        '<span class="fsi-title">한 페이지에 넣기</span>' +
        '<span class="fsi-desc">고른 이미지를 모두 지금 페이지에 배치합니다. 겹치지 않게 조금씩 어긋나게 놓입니다.</span>' +
      '</button>' +
      '<button type="button" class="file-menu-item file-submenu-item" data-mode="per-page">' +
        '<span class="fsi-title">페이지별로 넣기</span>' +
        '<span class="fsi-desc">이미지 한 장마다 새 페이지를 만들어 하나씩 배치합니다.</span>' +
      '</button>';
    (fileMenuList || imageImportBtn.parentElement).appendChild(submenu);

    const closeSub = () => {
      submenu.hidden = true;
      imageImportBtn.setAttribute("aria-expanded", "false");
    };

    imageImportBtn.addEventListener("click", (e) => {
      // top-menu의 '리스트 클릭=닫기'/outside-click 로 상단 메뉴가 닫히지 않도록 차단
      e.stopPropagation();
      const willOpen = submenu.hidden;
      submenu.hidden = !willOpen;
      imageImportBtn.setAttribute("aria-expanded", String(willOpen));
    });

    submenu.addEventListener("click", (e) => {
      const b = e.target.closest("[data-mode]");
      if (!b) return;
      importMode = b.dataset.mode;
      closeSub();
      imageInput.click(); // 이 클릭은 버블 → 파일 메뉴가 닫힌다
    });

    // 파일 메뉴 버튼을 다시 누르면 서브메뉴 상태 초기화
    const fileBtn = document.getElementById("file-menu-btn");
    if (fileBtn) fileBtn.addEventListener("click", closeSub);
  }

  // Drag-and-drop image import on the canvas.
  if (svg) {
    svg.addEventListener("dragover", (e) => e.preventDefault());
    svg.addEventListener("drop", (e) => {
      e.preventDefault();
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (!file && isDrawerDrag(e.dataTransfer)) {
        // 서랍(11-13)에서 끌어 온 그림: 놓은 자리에 그림 객체로.
        const pos = screenToWorld(svg, state.get().viewBox, e.clientX, e.clientY);
        // 12-03: 띠에서 고른 묶음을 끌어 오면 여러 장 — 놓은 자리부터 조금씩 비켜 차례로 넣는다(id는 놓기 처리 안에서 읽어 둔다).
        const ids = clipIdsFromDrop(e.dataTransfer);
        // 차례로 넣는다 — mm 그대로 넣는 길(insertImageFromSrc)은 그림을 읽는 동안 다른 객체가 들어오면 멈춘다.
        let chain = Promise.resolve();
        ids.forEach((id, n) => { const at = { x: pos.x + n * 6, y: pos.y + n * 6 }; chain = chain.then(() => drawerGet(id)).then(async (it) => {
          if (!it) return;
          // 클립보드(11-14): 5E 객체 원본이 있으면 객체로, ⌘X로 넣은 것은 놓은 뒤 클립보드에서 뺀다.
          if (it.moving) void import("./drawer.js?v=1.7.0-four-session-integration").then(m => m.clipConsume(it.id)).catch(() => {});
          if (it.objects?.length) { const { insertClipObjects } = await import("./editor-clipboard.js?v=1.7.0-four-session-integration"); insertClipObjects(it.objects); return; }
          // 12-03(사용자): 캔버스에서 나온 그림은 놓은 자리에 그때의 mm 그대로(대지 90%로 늘리지 않는다).
          const sizeMm = clipCanvasMm(it);
          if (sizeMm) { await insertImageFromSrc(state, it.src, { at, sizeMm }); return; }
          const blob = await (await fetch(it.src)).blob();
          readImageFile(new File([blob], `${it.name || "서랍 그림"}.png`, { type: blob.type || "image/png" }), at, state);
        }).catch(() => {}); });// 한 장이 실패해도 다음 장은 넣는다(catch까지 사슬에 넣었다)
        return;
      }
      if (!file) return;
      // 5E 프로젝트 파일과 기존 JSON 프로젝트 파일도 드래그앤드랍 지원.
      // 일부 OS에서 사용자 정의 확장자의 MIME이 비어 있으므로 확장자도 함께 본다.
      if (file.type === "application/json" || /\.(?:5e|5exam|json)$/i.test(file.name) || /\.exe$/i.test(file.name)) {
        openProject(state, file);
        return;
      }
      if (!file.type.startsWith("image/")) return;
      const vb = state.get().viewBox;
      const pos = screenToWorld(svg, vb, e.clientX, e.clientY);
      readImageFile(file, pos, state);
    });
  }
}
