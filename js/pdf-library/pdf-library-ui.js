import { createPreviewSources } from "./preview-sources.js?v=1.7.0-four-session-integration";
import { createPdfSourceTextCandidates } from "../ai-source-label-candidates.js?v=1.7.0-four-session-integration";
import { createCropOverrideStore } from "./crop-overrides.js?v=1.7.0-four-session-integration";
import { createRenderScheduler } from "./render-scheduler.js?v=1.7.0-four-session-integration";
import { importRejectionMessage, partitionLibraryImports } from "../library-import-policy.js?v=1.7.0-four-session-integration";
import { createCropSource } from "./contract.js?v=1.7.0-four-session-integration";

const prebuiltSubsetCache = new WeakMap();
function prebuiltSubset(index, ids) {
  let bySignature = prebuiltSubsetCache.get(index);
  if (!bySignature) prebuiltSubsetCache.set(index, bySignature = new Map());
  const signature = ids.join('\u0000');
  let subset = bySignature.get(signature);
  if (!subset) {
    const allowed = new Set(ids);
    subset = { ...index, entries: index.entries.filter((entry) => allowed.has(entry.documentId)) };
    bySignature.set(signature, subset);
    while (bySignature.size > 4) bySignature.delete(bySignature.keys().next().value);
  }
  return subset;
}


const MAX_SELECTIONS = 10;
const THUMBNAIL_DPI = 96;
const PREVIEW_DPI = 144;
const HIGH_RES_DPI = 300;
export const PDF_INDEX_LABELS = Object.freeze({
  reading: "읽는 중", unindexed: "색인 대기", indexing: "색인 중", searchable: "검색 가능",
  "scan-only": "스캔 문서", "needs-ocr": "문자 인식 필요", cancelled: "취소됨", failed: "실패", excluded: "검색 제외",
});

export function summarizePdfIndexStates(records, connections = []) {
  const counts = new Map(Object.keys(PDF_INDEX_LABELS).map((state) => [state, 0]));
  for (const record of records) {
    const state = record.indexState?.state || "unindexed";
    counts.set(state, (counts.get(state) || 0) + 1);
  }
  const excluded = connections.reduce((sum, connection) => sum + (Number(connection.excludedCount) || 0), 0);
  counts.set("excluded", excluded);
  return Object.entries(PDF_INDEX_LABELS).map(([state, label]) => Object.freeze({ state, label, count: counts.get(state) || 0 }));
}

export function clampCropRect(rect) {
  const [rawX = 0, rawY = 0, rawW = 1, rawH = 1] = Array.isArray(rect) ? rect : [];
  const x = Math.max(0, Math.min(1, Number(rawX) || 0));
  const y = Math.max(0, Math.min(1, Number(rawY) || 0));
  const w = Math.max(0.01, Math.min(1 - x, Number(rawW) || 1));
  const h = Math.max(0.01, Math.min(1 - y, Number(rawH) || 1));
  // 페이지 하단까지 이어지는 문항은 높이를 반올림하면서 경계를 넘을 수 있다.
  return [x, y, w, Math.min(1 - y, Math.round(h * 1000000) / 1000000)];
}

function isEditableTarget(target) {
  if (!target || typeof target !== "object") return false;
  const tagName = String(target.tagName || "").toLowerCase();
  return tagName === "input" || tagName === "textarea" || tagName === "select" || target.isContentEditable === true || target.getAttribute?.("contenteditable") === "true";
}

export function shouldHandlePdfSpace(event) {
  return event.key === " " && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditableTarget(event.target);
}

export function shouldHandlePdfArrow(event) {
  return (event.key === "ArrowLeft" || event.key === "ArrowRight") && !isEditableTarget(event.target);
}

export function documentNeedsOcr(document) {
  return document?.pages?.some((page) => !page.text.trim()) === true;
}

export function lazyOpenIsCurrent(request, current) {
  if (!request.wasPack) return true;
  return request.epoch === current.epoch && current.inPack && request.opener === current.opener;
}

function pngDataUrl(bytes, signal) {
  const blob = new Blob([bytes], { type: "image/png" });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("PNG 결과를 읽지 못했습니다."));
    reader.onabort = () => reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
    reader.onload = () => resolve(String(reader.result || ""));
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      return;
    }
    signal?.addEventListener("abort", () => reader.abort(), { once: true });
    reader.readAsDataURL(blob);
  });
}

export function pdfRenderDpi(options = {}) {
  if (options.thumbnail) return THUMBNAIL_DPI;
  if (options.preview || options.original) return PREVIEW_DPI;
  return HIGH_RES_DPI;
}

async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

export function localPdfDocumentId(fileName, sha256) {
  return `local:${sha256}:${encodeURIComponent(fileName)}`;
}

export function pdfDownloadFileName(value) {
  const cleaned = String(value || "PDF 자료.pdf").replace(/[\\/:*?"<>|\u0000-\u001f]+/gu, "-").trim();
  const name = cleaned || "PDF 자료.pdf";
  return /\.pdf$/iu.test(name) ? name.slice(0, 240) : `${name.slice(0, 236)}.pdf`;
}

export async function savePdfDownload(payload, {
  desktop = globalThis.fiveEDesktop?.pdfLibrary,
  documentHost = globalThis.document,
  urlApi = globalThis.URL,
} = {}) {
  const bytes = payload?.bytes instanceof Uint8Array ? payload.bytes : Uint8Array.from(payload?.bytes || []);
  if (bytes.byteLength < 5 || new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") throw new TypeError("저장할 PDF 데이터가 올바르지 않습니다.");
  const fileName = pdfDownloadFileName(payload.fileName);
  if (typeof desktop?.saveDownload === "function") return desktop.saveDownload({ fileName, data: bytes });
  const blobUrl = urlApi.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  try {
    const anchor = documentHost.createElement("a");
    anchor.href = blobUrl;
    anchor.download = fileName;
    anchor.rel = "noopener";
    documentHost.body.append(anchor);
    anchor.click();
    anchor.remove();
    return { saved: true, canceled: false, fileName };
  } finally {
    urlApi.revokeObjectURL(blobUrl);
  }
}

function inventoryDocument(record) {
  return {
    id: record.documentId,
    title: record.name,
    pageCount: Number.isInteger(record.pageCount) ? record.pageCount : 0,
    pages: [],
    status: record.indexState?.state === "needs-ocr" ? "image-only" : "unindexed",
    indexState: record.indexState ?? null,
    source: {
      kind: "file", locator: record.documentId, displayName: record.name,
      sha256: record.version, connectionId: record.connectionId, folderId: record.folderId, relativePath: record.relativePath,
    },
  };
}

export function pdfCatalogRevisionKey(documents) {
  return JSON.stringify([...documents].map((document) => [
    document.id, document.source?.sha256 ?? null, document.pageCount ?? 0,
    document.indexState?.state ?? document.status ?? null,
  ]).sort((left, right) => String(left[0]).localeCompare(String(right[0]), "en")));
}

export function projectDesktopInventory(records, currentDocuments) {
  const currentById = new Map(currentDocuments.map((document) => [document.id, document]));
  const targets = [];
  const documents = records.map((record) => {
    const current = currentById.get(record.documentId);
    if (current?.source?.sha256 === record.version && Array.isArray(current.pages)) return current;
    targets.push(record);
    return inventoryDocument(record);
  });
  return Object.freeze({ documents: Object.freeze(documents), targets: Object.freeze(targets) });
}

export function retainNonDesktopDocuments(documents, records, packDocumentIds) {
  const recordIds = new Set(records.map((record) => record.documentId));
  return documents.filter((document) => !recordIds.has(document.id)
    && (packDocumentIds.has(document.id) || !document.source?.connectionId));
}

export function beginDesktopIndexing(records, openRecord) {
  const documents = Object.freeze(records.map(inventoryDocument));
  const backgroundIndexing = (async () => {
    const opened = [];
    for (const record of records) opened.push(await openRecord(record));
    return Object.freeze(opened);
  })();
  return Object.freeze({ documents, backgroundIndexing });
}

export function storedCropForResult(cropOverrides, result) {
  const source = result?.provenance || normalizedSource(result || {});
  return cropOverrides.get({ ...result, source, documentSourceHash: source.sha256 });
}

function resultId(result, index) {
  const source = result.source || {};
  const item = result.itemId || result.itemNumber || index;
  return result.id || `${source.documentId || result.documentId || "pdf"}:${source.pageNumber || result.page || 1}:${item}`;
}

function normalizedSource(result) {
  const source = result.source || {};
  const rect = clampCropRect(source.rect || result.rect || result.crop || [0, 0, 1, 1]);
  return {
    documentId: source.documentId || result.documentId || result.sourceId,
    pageNumber: source.pageNumber || result.page || 1,
    rect,
    fullPageFallback: Boolean(source.fullPageFallback || result.fullPageFallback),
  };
}

export function highlightInCrop(highlight, crop) {
  const [cx, cy, cw, ch] = crop;
  const [x, y, width, height] = highlight.rect;
  const x1 = Math.max(cx, x); const y1 = Math.max(cy, y);
  const x2 = Math.min(cx + cw, x + width); const y2 = Math.min(cy + ch, y + height);
  if (x2 <= x1 || y2 <= y1) return null;
  return { ...highlight, coordinateSpace: "crop-normalized", rect: [(x1 - cx) / cw, (y1 - cy) / ch, (x2 - x1) / cw, (y2 - y1) / ch] };
}

export function assertPdfMaterializationSource(result, source, pageCount) {
  let expected;
  let candidate;
  try {
    expected = createCropSource(result?.provenance?.provider === "pdf" ? result.provenance : result?.source);
    candidate = createCropSource(source);
  } catch {
    throw new TypeError("PDF materialization source is invalid");
  }
  if (!Number.isInteger(pageCount) || pageCount < 1 || candidate.pageNumber > pageCount
    || expected.documentId !== candidate.documentId || expected.pageNumber !== candidate.pageNumber
    || expected.fullPageFallback !== candidate.fullPageFallback
    || expected.rect.some((value, index) => value !== candidate.rect[index])) {
    throw new TypeError("PDF materialization source does not match its result");
  }
  return candidate;
}

const FIGURE_GEOMETRY_VERSION = "caption-guards-v2";

function resolvedResultIdentity(result) {
  const source = result?.provenance ?? {};
  return JSON.stringify([
    result?.id ?? null, source.documentId ?? null, source.pageNumber ?? null,
    source.itemId ?? result?.metadata?.itemNumber ?? null, source.sha256 ?? null,
    source.sourceKind ?? null, source.locator ?? null,
  ]);
}

function figureInsideQuestion(rect, questionRect) {
  const [x, y, width, height] = rect;
  const [qx, qy, qwidth, qheight] = questionRect;
  return x >= qx && y >= qy && x + width <= qx + qwidth && y + height <= qy + qheight;
}

export function createPdfResultResolver({ getIdentity, openDocument, ensurePageRecord, detectCandidates, schedule }) {
  const resolved = new Map();
  const pending = new Map();
  const clear = () => { resolved.clear(); pending.clear(); };
  return Object.freeze({
    clear,
    values: () => [...resolved.values()],
    async resolve(result, priority = 2, prepared) {
      if (result?.provenance?.provider !== "pdf" || result?.cropType !== "question" || result.variants?.manual) return result;
      const requestIdentity = getIdentity(result);
      if (!requestIdentity) return result;
      const resultIdentity = resolvedResultIdentity(result);
      const key = JSON.stringify([FIGURE_GEOMETRY_VERSION, requestIdentity, resultIdentity]);
      const cached = resolved.get(key);
      if (cached) return cached;
      if (pending.has(key)) return pending.get(key);
      const task = resolveUncached();
      pending.set(key,task);
      try { return await task; }
      finally { if (pending.get(key) === task) pending.delete(key); }
      async function resolveUncached() {
        const detected = await schedule(async () => {
          if (getIdentity(result) !== requestIdentity) return null;
          const opened = await openDocument(result.provenance.documentId, prepared);
          if (getIdentity(result) !== requestIdentity) return null;
          const page = opened.pages.find((value) => value.pageNumber === result.provenance.pageNumber)
            ?? await ensurePageRecord?.(result.provenance.documentId, result.provenance.pageNumber);
          const itemNumber = result.metadata?.itemNumber;
          const item = page?.items.find((value) => value.id === result.provenance.itemId || value.itemNumber === itemNumber);
          if (!item) return null;
          const candidates = await detectCandidates({
            documentId: result.provenance.documentId,
            pageNumber: result.provenance.pageNumber,
            item,
          });
          return getIdentity(result) === requestIdentity ? candidates : null;
        }, { priority, key: `resolve-result:${key}` });
        if (!detected || getIdentity(result) !== requestIdentity) return result;
        const questionSource = createCropSource(result.provenance);
        const figures = (detected.candidates ?? []).flatMap((candidate, index) => {
          let source;
          try {
            source = createCropSource({
              documentId: questionSource.documentId,
              pageNumber: questionSource.pageNumber,
              rect: candidate?.source?.rect ?? candidate?.rect,
              fullPageFallback: false,
            });
          } catch {
            return [];
          }
          if (!figureInsideQuestion(source.rect, questionSource.rect)) return [];
          return [{
            id: candidate.id ?? `${result.id}:figure:${index + 1}`,
            label: result.variants.figures[index]?.label ?? `이미지 ${index + 1}`,
            source,
            evidence: candidate.evidence,
          }];
        });
        const canonical = {
          ...result,
          variants: { ...result.variants, figures },
        };
        resolved.set(key, canonical);
        return canonical;
      }
    },
  });
}

function resultTitle(result) {
  if (result.title || result.name) return result.title || result.name;
  const documentTitle = result.documentTitle || result.sourceName || "PDF 자료";
  if (result.itemNumber != null) return `${documentTitle} ${result.itemNumber}번`;
  return `${documentTitle} ${result.pageNumber || result.page || 1}쪽`;
}

function resultCaption(result) {
  const source = normalizedSource(result);
  return `${result.documentTitle || result.sourceName || "원본 PDF"} · ${source.pageNumber}쪽`;
}

export function expandFigureResults(found) {
  return found.flatMap((result) => {
    if (!Array.isArray(result.figureCandidates) || result.figureCandidates.length === 0) return [result];
    const source = normalizedSource(result);
    const title = resultTitle(result);
    const candidates = result.figureCandidates.map((candidate, index) => ({
      ...result,
      id: `${resultId(result, 0)}:figure:${candidate.id || index + 1}`,
      title: `${title} · 도판 ${index + 1}`,
      source: candidate.source || { ...source, rect: clampCropRect(candidate.rect), fullPageFallback: false },
      figureCandidates: [],
    }));
    return [...candidates, { ...result, id: `${resultId(result, 0)}:question`, title: `${title} · 문항 전체`, figureCandidates: [] }];
  });
}

export function createPdfLibraryUi({ state, host, loadRuntime, searchDocuments, invalidateSearch, insertImage, openIndependentReferences, loadDesktopAdapter, onCatalogChange }) {
  let runtime = null;
  let runtimeLoading = null;
  let docs = [];
  let packDocumentIds = new Set();
  let packSearchIndex = null;
  let packSyncEpoch = 0;
  let catalogRevision = 0;
  let searchIndexRevision = 0;
  const updatedPackDocumentIds = new Set();
  const browserPdfSizes = new Map();
  const documentOpeners = new Map();
  const documentDownloaders = new Map();
  const previewSources = createPreviewSources();
  const previewLoaders = new Map();
  function preparePreviewSource(result, speculative = false) {
    const id = result?.provenance?.documentId;
    const load = previewLoaders.get(id);
    if (!load || result.cropType !== "question" || runtime?.getDocument?.(id) || pendingDocumentOpens.has(id)) return null;
    return previewSources.get(load,speculative)?.then(resource => ({load, resource}));
  }
  const documentPersistors = new Map();
  const pendingDocumentOpens = new Map();
  const runtimeScheduler = createRenderScheduler();
  let results = [];
  let selectedIds = new Set();
  let activeResultIndex = -1;
  let searchEpoch = 0;
  let searchTimer = 0;
  let thumbnailObserver = null;
  let thumbnailEpoch = 0;
  let thumbnailActive = 0;
  let thumbnailJobs = [];
  let previewAbort = null;
  let materializePreviewAbort = null;
  const materializedImages=new Map();
  let materializedBytes=0;
  const rememberMaterialized=(key,value)=>{
    const size=value.bytes?.byteLength || 0;
    if(size>8*1024*1024)return;
    materializedImages.set(key,value);materializedBytes+=size;
    while(materializedBytes>32*1024*1024 || materializedImages.size>24){
      const oldest=materializedImages.keys().next().value;
      materializedBytes-=materializedImages.get(oldest).bytes?.byteLength || 0;
      materializedImages.delete(oldest);
    }
  };
  let returnFocus = null;
  let ocrController = null;
  let referenceConsumer = null;
  let desktopAdapter = null;
  let desktopRecords = [];
  let desktopSyncPending = null;
  let queuedDesktopSync = null;
  let desktopConnections = [];
  const desktopInventories = new Map();
  const cropOverrides = createCropOverrideStore();

  host.innerHTML = `
    <div class="pdflib-source-row">
      <label class="pdflib-upload modal-btn" for="examlib-pdf-files">PDF 가져오기</label>
      <input id="examlib-pdf-files" type="file" accept="application/pdf,.pdf" multiple hidden>
      <button type="button" class="modal-btn" data-pdflib-connected>연결한 폴더</button>
      <a class="modal-btn pdflib-desktop-link" href="https://github.com/seungyeon980808-pixel/5E/releases/latest" target="_blank" rel="noopener noreferrer">설치형 받기</a>
      <span class="pdflib-source-status" data-pdflib-source-status>PDF를 선택하면 이 컴퓨터에서만 읽습니다.</span>
      <button type="button" class="modal-btn" data-pdflib-ocr hidden>스캔 글자 인식</button>
      <button type="button" class="modal-btn" data-pdflib-ocr-cancel hidden>인식 취소</button>
    </div>
    <div class="pdflib-drive" data-pdflib-drive aria-live="polite"></div>
    <div class="pdflib-packs" data-pdflib-packs aria-live="polite"></div>
    <section class="pdflib-index-overview" data-pdflib-index-overview hidden aria-label="개인 PDF 색인 상태">
      <header><strong>개인 PDF 상태</strong><span data-pdflib-index-counts></span></header>
      <div class="pdflib-index-legend" data-pdflib-index-legend role="list" aria-label="PDF 색인 상태별 파일 수"></div>
      <ul data-pdflib-index-list></ul>
    </section>
    <label class="pdflib-query-label" for="examlib-pdf-query">PDF 내용 검색</label>
    <input id="examlib-pdf-query" class="pdflib-query" type="search" autocomplete="off" placeholder="예: 전자기 유도, 도르레, 2026 5번">
    <div class="pdflib-filter-row" aria-label="PDF 자료 필터">
      <select data-pdflib-year aria-label="학년도"><option value="">전체 학년도</option></select>
      <select data-pdflib-administration aria-label="시행 구분"><option value="">전체 시행</option></select>
      <select data-pdflib-subject aria-label="과목"><option value="">전체 과목</option></select>
      <button type="button" class="modal-btn" data-pdflib-cache-clear>미리보기 캐시 비우기</button>
    </div>
    <div class="pdflib-toolbar">
      <span role="status" data-pdflib-status>PDF 자료를 가져와 검색하세요.</span>
      <div class="pdflib-actions">
        <button type="button" class="modal-btn modal-btn-primary" data-pdflib-reference-add hidden disabled>AI 참고로 추가</button>
        <button type="button" class="modal-btn modal-btn-primary" data-pdflib-insert disabled>캔버스에 넣기</button>
        <button type="button" class="modal-btn" data-pdflib-ai-run disabled>AI로 변환</button>
      </div>
    </div>
    <div class="pdflib-grid" data-pdflib-grid aria-live="polite"></div>
    <div class="pdflib-preview" data-pdflib-preview hidden role="dialog" aria-modal="true" aria-label="PDF 고해상도 미리보기">
      <div class="pdflib-preview-head">
        <strong data-pdflib-preview-title></strong>
        <div class="pdflib-preview-actions">
          <button type="button" class="modal-btn" data-pdflib-original>원문 보기</button>
          <button type="button" class="modal-btn" data-pdflib-download hidden>컴퓨터에 저장</button>
          <button type="button" class="modal-btn" data-pdflib-adjust>범위 조정</button>
          <button type="button" class="modal-btn modal-btn-primary" data-pdflib-preview-insert>캔버스에 넣기</button>
          <button type="button" class="modal-btn" data-pdflib-preview-ai>AI로 변환</button>
          <button type="button" class="modal-btn" data-pdflib-preview-close aria-label="미리보기 닫기">닫기</button>
        </div>
      </div>
      <div class="pdflib-preview-stage"><img data-pdflib-preview-image alt="선택한 PDF 영역 고해상도 미리보기"><div class="pdflib-query-highlights" data-pdflib-highlights aria-hidden="true"></div></div>
      <details class="pdflib-highlight-legend" data-pdflib-highlight-legend hidden><summary>검색어 강조</summary><ul></ul></details>
      <p class="pdflib-preview-help">Space 또는 Esc로 닫기 · ← →로 결과 이동</p>
    </div>
    <div class="pdflib-crop-editor" data-pdflib-crop-editor hidden role="dialog" aria-modal="true" aria-label="PDF 범위 조정">
      <div class="pdflib-preview-head"><strong>범위 조정</strong><button type="button" class="modal-btn" data-pdflib-crop-close>취소</button><button type="button" class="modal-btn modal-btn-primary" data-pdflib-crop-save>적용</button></div>
      <div class="pdflib-crop-stage" data-pdflib-crop-stage><img data-pdflib-crop-image alt="원문 PDF 페이지"><div class="pdflib-crop-box" data-pdflib-crop-box></div></div>
      <div class="pdflib-correction-fields">
        <label>문항 번호 <input type="number" min="1" step="1" data-pdflib-item-number></label>
        <label>검색 이름 <input type="text" maxlength="200" data-pdflib-item-label placeholder="예: 12번 용수철 도판"></label>
      </div>
      <p data-pdflib-crop-guidance>사각형 안을 드래그해 범위를 옮기세요. 자동 경계를 찾지 못한 경우 전체 페이지에서 시작합니다.</p>
    </div>`;

  const fileInput = host.querySelector("#examlib-pdf-files");
  const ocrButton = host.querySelector("[data-pdflib-ocr]");
  const ocrCancelButton = host.querySelector("[data-pdflib-ocr-cancel]");
  const driveHost = host.querySelector("[data-pdflib-drive]");
  const packHost = host.querySelector("[data-pdflib-packs]");
  const connectedButton = host.querySelector("[data-pdflib-connected]");
  const queryInput = host.querySelector("#examlib-pdf-query");
  const yearFilter = host.querySelector("[data-pdflib-year]");
  const administrationFilter = host.querySelector("[data-pdflib-administration]");
  const subjectFilter = host.querySelector("[data-pdflib-subject]");
  const status = host.querySelector("[data-pdflib-status]");
  const sourceStatus = host.querySelector("[data-pdflib-source-status]");
  const grid = host.querySelector("[data-pdflib-grid]");
  const insertButton = host.querySelector("[data-pdflib-insert]");
  const referenceAddButton = host.querySelector("[data-pdflib-reference-add]");
  const aiRunButton = host.querySelector("[data-pdflib-ai-run]");
  const preview = host.querySelector("[data-pdflib-preview]");
  const previewImage = host.querySelector("[data-pdflib-preview-image]");
  const previewTitle = host.querySelector("[data-pdflib-preview-title]");
  const previewHighlights = host.querySelector("[data-pdflib-highlights]");
  const previewLegend = host.querySelector("[data-pdflib-highlight-legend]");
  const cropEditor = host.querySelector("[data-pdflib-crop-editor]");
  const cropStage = host.querySelector("[data-pdflib-crop-stage]");
  const cropImage = host.querySelector("[data-pdflib-crop-image]");
  const cropBox = host.querySelector("[data-pdflib-crop-box]");
  const itemNumberInput = host.querySelector("[data-pdflib-item-number]");
  const itemLabelInput = host.querySelector("[data-pdflib-item-label]");

  function renderIndexOverview(records, connections = []) {
    const section = host.querySelector("[data-pdflib-index-overview]");
    if (!section) return;
    const excluded = connections.reduce((sum, connection) => sum + (Number(connection.excludedCount) || 0), 0);
    section.hidden = records.length === 0 && excluded === 0;
    const states = summarizePdfIndexStates(records, connections);
    const counts = new Map(states.map((state) => [state.state, state.count]));
    host.querySelector("[data-pdflib-index-counts]").textContent = `${records.length}개 파일 · ${connections.reduce((sum, item) => sum + (Number(item.documentCount) || 0), 0)}개 PDF`;
    host.querySelector("[data-pdflib-index-legend]").replaceChildren(...states.map(({ state: stateName, label, count }) => {
      const state = document.createElement("span");
      state.dataset.state = stateName;
      state.setAttribute("role", "listitem");
      state.textContent = `${label} ${count}`;
      return state;
    }));
    const rows = records.map((record) => {
      const item = document.createElement("li");
      const stateName = record.indexState?.state || "reading";
      item.dataset.state = stateName;
      const diagnostic = record.indexState?.diagnostic;
      item.innerHTML = `<strong></strong><span></span><small></small>`;
      item.querySelector("strong").textContent = record.name || record.relativePath || "PDF";
      item.querySelector("span").textContent = PDF_INDEX_LABELS[stateName] || PDF_INDEX_LABELS.reading;
      item.querySelector("small").textContent = diagnostic?.message || (stateName === "needs-ocr" ? "문자 인식을 실행하면 검색할 수 있습니다." : stateName === "failed" ? "원본을 확인한 뒤 다시 동기화하세요." : "");
      return item;
    });
    for (const [stateName, count] of counts) {
      if (stateName !== "excluded") continue;
      const item = document.createElement("li");
      item.dataset.state = stateName;
      item.textContent = `${PDF_INDEX_LABELS[stateName]} · ${count}개 · 선택을 켜면 다시 읽습니다.`;
      rows.push(item);
    }
    host.querySelector("[data-pdflib-index-list]").replaceChildren(...rows);
  }

  const setStatus = (message, error = false) => {
    status.textContent = message;
    status.classList.toggle("is-error", error);
  };
  const activeResult = () => results[activeResultIndex] || null;
  const selectedResults = () => results.filter((result, index) => selectedIds.has(resultId(result, index)));
  const updateActions = () => {
    const count = selectedIds.size;
    insertButton.disabled = count === 0;
    referenceAddButton.disabled = count === 0;
    referenceAddButton.textContent = count > 1 ? `선택 ${count}개 AI 참고로 추가` : "AI 참고로 추가";
    aiRunButton.disabled = count === 0 || typeof openIndependentReferences !== "function";
    insertButton.textContent = count > 1 ? `캔버스에 넣기 (${count})` : "캔버스에 넣기";
    aiRunButton.textContent = count > 1 ? `선택 ${count}개 AI로 변환` : "AI로 변환";
  };
  const selectedCard = (result, index) => selectedIds.has(resultId(result, index));
  const refreshOcrControls = () => {
    const imageOnlyCount = docs.filter(documentNeedsOcr).length;
    ocrButton.hidden = imageOnlyCount === 0;
    ocrButton.disabled = ocrController !== null;
    ocrButton.textContent = imageOnlyCount > 1 ? `스캔 글자 인식 (${imageOnlyCount})` : "스캔 글자 인식";
    ocrCancelButton.hidden = ocrController === null;
  };
  const replaceOptions = (select, values, label) => {
    const previous = select.value;
    select.replaceChildren(new Option(label, ""), ...values.map(({ value, text }) => new Option(text, value)));
    if ([...select.options].some((option) => option.value === previous)) select.value = previous;
  };
  const refreshPackFilters = () => {
    const metadata = packSearchIndex?.entries?.map((entry) => entry.metadata).filter(Boolean) ?? [];
    const years = [...new Set(metadata.map((item) => String(item.academicYear)))].sort().map((value) => ({ value, text: `${value}학년도` }));
    const administrations = [...new Set(metadata.map((item) => item.administration))].sort().map((value) => ({
      value,
      text: ({ june: "6월 모의평가", september: "9월 모의평가", csat: "대학수학능력시험" })[value] || value,
    }));
    const subjects = [...new Set(metadata.map((item) => item.subject))].sort().map((value) => ({
      value,
      text: ({ phy1: "물리학 I", phy2: "물리학 II", che1: "화학 I", che2: "화학 II", bio1: "생명과학 I", bio2: "생명과학 II", ear1: "지구과학 I", ear2: "지구과학 II" })[value] || value,
    }));
    replaceOptions(yearFilter, years, "전체 학년도");
    replaceOptions(administrationFilter, administrations, "전체 시행");
    replaceOptions(subjectFilter, subjects, "전체 과목");
  };

  async function ensureRuntime() {
    if (!runtimeLoading) runtimeLoading = Promise.resolve().then(loadRuntime).then(value => (runtime = value)).catch(error => { runtimeLoading = null; throw error; });
    return runtimeLoading;
  }

  function withRuntimeLock(operation, options = {}) {
    return runtimeScheduler.run(operation, options);
  }

  const resultResolver = createPdfResultResolver({
    getIdentity(result) {
      const source = result?.provenance;
      const document = docs.find((candidate) => candidate.id === source?.documentId);
      if (!document) return null;
      return JSON.stringify([catalogRevision, document.id, document.source?.kind ?? null,
        document.source?.locator ?? null, document.source?.sha256 ?? null]);
    },
    openDocument: ensureDocumentOpen,
    ensurePageRecord: (documentId, pageNumber) => runtime.ensurePageRecord(documentId, pageNumber),
    detectCandidates: (input) => runtime.detectFigureCandidates(input),
    schedule: withRuntimeLock,
  });

  function catalogChanged() {
    catalogRevision += 1;
    resultResolver.clear();
  }

  // 12-09: 폴더 색인 때 PDF 하나마다 전체 목록 키를 두 번 만들고 서재 화면을 통째로 새로 그렸다(문서 수 N이면 N²).
  // 이전 키는 같은 배열이면 다시 만들지 않고, 화면 새로 그리기 알림은 한 프레임에 한 번으로 모은다(목록 내용·순서는 그대로).
  let publishedKey = { documents: null, key: "" };
  let catalogNotifyQueued = false;
  const revisionKeyOf = (documents) => {
    if (publishedKey.documents === documents) return publishedKey.key;
    return pdfCatalogRevisionKey(documents);
  };
  const notifyCatalogChange = () => {
    if (catalogNotifyQueued) return;
    catalogNotifyQueued = true;
    const run = () => { catalogNotifyQueued = false; onCatalogChange?.(); };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(run); else setTimeout(run, 0);
  };
  function publishDocuments(nextDocuments) {
    const nextKey = pdfCatalogRevisionKey(nextDocuments);
    const changed = nextKey !== revisionKeyOf(docs);
    docs = nextDocuments;
    publishedKey = { documents: nextDocuments, key: nextKey };
    if (changed) {
      catalogChanged();
      notifyCatalogChange();
    }
    return changed;
  }

  async function ensureDocumentOpen(documentId, prepared) {
    const activeRuntime = await ensureRuntime();
    const opened = activeRuntime.getDocument?.(documentId);
    if (opened) return opened;
    const pending = pendingDocumentOpens.get(documentId);
    if (pending) return pending;
    const document = docs.find((candidate) => candidate.id === documentId);
    const openDocument = documentOpeners.get(documentId);
    if (!document || typeof openDocument !== "function") {
      throw new Error("선택한 PDF 원본을 열 수 없습니다.");
    }
    const ownEpoch = packSyncEpoch;
    const wasPack = packDocumentIds.has(documentId);
    const opening = Promise.resolve(openDocument(activeRuntime, document, prepared)).then(async (record) => {
      if (!lazyOpenIsCurrent(
        { wasPack, epoch: ownEpoch, opener: openDocument },
        { epoch: packSyncEpoch, opener: documentOpeners.get(documentId), inPack: packDocumentIds.has(documentId) },
      )) {
        await activeRuntime.closeDocument(documentId);
        throw new DOMException("PDF catalog changed while opening", "AbortError");
      }
      return record;
    }).finally(() => {
      if (pendingDocumentOpens.get(documentId) === opening) pendingDocumentOpens.delete(documentId);
    });
    pendingDocumentOpens.set(documentId, opening);
    return opening;
  }

  async function renderThumbnail(card, result) {
    const controller = new AbortController();
    card._pdfAbort = controller;
    const image = card.querySelector("img");
    try {
      const source = normalizedSource(result);
      const render = await withRuntimeLock(async (signal) => {
        if (signal.aborted) throw signal.reason;
        await ensureDocumentOpen(source.documentId);
        return runtime.renderCrop({ source, dpi: THUMBNAIL_DPI, signal });
      }, { priority: 0, signal: controller.signal });
      if (controller.signal.aborted || card._pdfAbort !== controller) return;
      image.src = await pngDataUrl(render.bytes);
      image.dataset.ready = "true";
    } catch (error) {
      if (!controller.signal.aborted) image.alt = "미리보기를 불러오지 못했습니다.";
    } finally {
      thumbnailActive -= 1;
      pumpThumbnailQueue();
    }
  }

  function pumpThumbnailQueue() {
    while (thumbnailActive < 2 && thumbnailJobs.length) {
      const job = thumbnailJobs.shift();
      if (job.epoch !== thumbnailEpoch || !job.card.isConnected) continue;
      thumbnailActive += 1;
      void renderThumbnail(job.card, job.result);
    }
  }

  function queueThumbnail(card, result) {
    thumbnailJobs.push({ card, result, epoch: thumbnailEpoch });
    pumpThumbnailQueue();
  }

  function clearGrid() {
    thumbnailEpoch += 1;
    thumbnailJobs = [];
    thumbnailObserver?.disconnect();
    thumbnailObserver = null;
    for (const card of grid.querySelectorAll(".pdflib-card")) card._pdfAbort?.abort();
    grid.replaceChildren();
  }

  function renderResults(nextResults) {
    results = expandFigureResults(nextResults).map((result) => {
      const documentId = normalizedSource(result).documentId;
      const documentSourceHash = docs.find((document) => document.id === documentId)?.source?.sha256;
      if (documentSourceHash) result = { ...result, documentSourceHash };
      const override = cropOverrides.get(result);
      return override ? { ...result, source: { ...normalizedSource(result), rect: override, fullPageFallback: false } } : result;
    });
    selectedIds = new Set();
    activeResultIndex = results.length ? 0 : -1;
    clearGrid();
    updateActions();
    if (!results.length) {
      setStatus("검색 결과가 없습니다.");
      return;
    }
    setStatus(`${results.length}개 결과 · 카드를 한 번 눌러 선택하고 Space로 확대하세요.`);
    thumbnailObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const card = entry.target;
        thumbnailObserver.unobserve(card);
        const index = Number(card.dataset.resultIndex);
        queueThumbnail(card, results[index]);
      }
    }, { root: grid, rootMargin: "160px" });
    results.forEach((result, index) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "pdflib-card";
      card.dataset.resultIndex = String(index);
      card.setAttribute("aria-pressed", "false");
      card.innerHTML = `<span class="pdflib-thumb"><img alt="PDF 크롭 미리보기"></span><span class="pdflib-card-meta"><strong></strong><small></small><em></em></span>`;
      card.querySelector("strong").textContent = resultTitle(result);
      card.querySelector("small").textContent = resultCaption(result);
      card.querySelector("em").textContent = result.snippet || "PDF에서 찾은 자료";
      grid.append(card);
      thumbnailObserver.observe(card);
    });
  }

  function markSelection() {
    for (const card of grid.querySelectorAll(".pdflib-card")) {
      const index = Number(card.dataset.resultIndex);
      const selected = selectedCard(results[index], index);
      card.classList.toggle("is-selected", selected);
      card.setAttribute("aria-pressed", String(selected));
    }
    updateActions();
  }

  async function runSearch() {
    const ownEpoch = ++searchEpoch;
    const query = queryInput.value.trim();
    if (!docs.length) {
      renderResults([]);
      setStatus("먼저 PDF 자료를 가져오세요.");
      return;
    }
    setStatus("PDF 내용을 검색하는 중…");
    try {
      const indexedPackIds = [...packDocumentIds].filter((id) => !updatedPackDocumentIds.has(id));
      const prebuiltIndex = updatedPackDocumentIds.size && packSearchIndex
        ? { ...packSearchIndex, entries: packSearchIndex.entries.filter((entry) => !updatedPackDocumentIds.has(entry.documentId)) }
        : packSearchIndex;
      const found = await searchDocuments(docs, query, {
        filters: {
          academicYear: yearFilter.value,
          administration: administrationFilter.value,
          subject: subjectFilter.value,
        },
        prebuiltIndexes: prebuiltIndex
          ? [{ documents: docs.filter((document) => indexedPackIds.includes(document.id)).map(({ id, pageCount }) => ({ id, pageCount })), index: prebuiltIndex }]
          : [],
      });
      if (ownEpoch !== searchEpoch) return;
      renderResults(Array.isArray(found) ? found : []);
    } catch (error) {
      if (ownEpoch === searchEpoch) setStatus(`검색 실패: ${error instanceof Error ? error.message : error}`, true);
    }
  }

  function queueSearch() {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => void runSearch(), 160);
  }

  async function openFiles(files) {
    const currentPdfBytes = [...browserPdfSizes.values()].reduce((total, size) => total + size, 0);
    const { acceptedPdfs, rejected } = partitionLibraryImports(files, { currentPdfBytes, currentPdfCount: browserPdfSizes.size });
    if (!acceptedPdfs.length) {
      if (rejected.length) setStatus(importRejectionMessage(rejected), true);
      return;
    }
    const stagedIds = new Set();
    try {
      const activeRuntime = await ensureRuntime();
      setStatus("PDF를 여는 중…");
      const opened = [];
      const stagedOpeners = new Map();
      const stagedSizes = new Map();
      for (const file of acceptedPdfs) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const contentHash = await sha256Hex(bytes);
        const id = localPdfDocumentId(file.name, contentHash);
        const input = {
          id,
          title: file.name,
          source: { kind: "file", locator: `browser:${id}`, displayName: file.name, sha256: contentHash },
        };
        const openDocument = async (targetRuntime) => targetRuntime.openDocument({ ...input, data: bytes });
        stagedIds.add(id);
        stagedOpeners.set(id, openDocument);
        stagedSizes.set(id, file.size);
        const openedDocument = await withRuntimeLock(() => openDocument(activeRuntime));
        const enrichedPages = [];
        for (const page of openedDocument.pages) {
          const enrichedItems = [];
          for (const item of page.items) {
            const detected = await withRuntimeLock(() => activeRuntime.detectFigureCandidates({ documentId: openedDocument.id, pageNumber: page.pageNumber, item }));
            enrichedItems.push({ ...item, figureCandidates: detected.candidates });
          }
          enrichedPages.push({ ...page, items: enrichedItems });
        }
        opened.push({ ...openedDocument, pages: enrichedPages });
      }
      const openedById = new Map(opened.map((document) => [document.id, document]));
      docs = [...docs.filter((document) => !openedById.has(document.id)), ...openedById.values()];
      for (const [id, openDocument] of stagedOpeners) documentOpeners.set(id, openDocument);
      for (const [id, size] of stagedSizes) browserPdfSizes.set(id, size);
      catalogChanged();
      onCatalogChange?.();
      refreshOcrControls();
      sourceStatus.textContent = `${docs.length}개 PDF를 현재 브라우저에서 읽고 있습니다.`;
      await runSearch();
    } catch (error) {
      const activeRuntime = runtime;
      await Promise.all([...stagedIds]
        .filter((id) => !docs.some((document) => document.id === id))
        .map((id) => withRuntimeLock(() => activeRuntime?.closeDocument?.(id)).catch(() => {})));
      setStatus(`PDF 열기 실패: ${error instanceof Error ? error.message : error}`, true);
    }
  }

  async function replacePackCatalog({ documents: nextDocuments, openDocument, downloadDocument = null, previewFromDownload = false, canDownloadDocument = () => true, searchIndex = null, notify = true }) {
    const ownEpoch = ++packSyncEpoch;
    const nextIds = new Set(nextDocuments.map((document) => document.id));
    const removedIds = [...packDocumentIds].filter((id) => !nextIds.has(id));
    for (const id of removedIds) await withRuntimeLock(() => runtime?.closeDocument(id));
    if (ownEpoch !== packSyncEpoch) return;
    for (const id of packDocumentIds) {
      documentOpeners.delete(id);
      documentDownloaders.delete(id);
      previewLoaders.delete(id);
      documentPersistors.delete(id);
    }
    docs = [...docs.filter((document) => !packDocumentIds.has(document.id)), ...nextDocuments];
    previewSources.clear();
    packDocumentIds = nextIds;
    for (const id of updatedPackDocumentIds) if (!nextIds.has(id)) updatedPackDocumentIds.delete(id);
    for (const document of nextDocuments) {
      documentOpeners.set(document.id, (activeRuntime, current) => openDocument(activeRuntime, current));
      if (typeof downloadDocument === "function" && canDownloadDocument(document)) {
        const load = () => downloadDocument(document);
        documentDownloaders.set(document.id, load);
        if (previewFromDownload) {
          previewLoaders.set(document.id,load);
          documentOpeners.set(document.id, async (activeRuntime, current, prepared) => {
            const {bytes} = prepared?.load === load ? prepared.resource : await previewSources.get(load);
            return activeRuntime.openDocumentResource({
              id: current.id, title: current.title, source: current.source, metadata: current.metadata, data: bytes
            },current);
          });
        }
      }
    }
    packSearchIndex = searchIndex;
    searchIndexRevision += 1;
    catalogChanged();
    if (notify) onCatalogChange?.();
    refreshPackFilters();
    invalidateSearch?.();
    closePreview();
    refreshOcrControls();
    if (notify && host.isConnected) await runSearch();
  }

  async function recognizeScans() {
    const targets = docs.filter(documentNeedsOcr);
    if (!targets.length || ocrController) return;
    const operation = { controller: new AbortController(), epoch: packSyncEpoch };
    ocrController = operation.controller;
    refreshOcrControls();
    try {
      const { createPdfOcrService } = await import("./ocr.js?v=1.7.0-four-session-integration");
      const ocr = createPdfOcrService({ runtime });
      for (const document of targets) {
        const expectedSource = JSON.stringify(document.source);
        const recognized = await withRuntimeLock(async () => {
          const openedDocument = await ensureDocumentOpen(document.id);
          return ocr.recognizeDocument({
            document: openedDocument,
            language: "kor+eng",
            signal: operation.controller.signal,
            onProgress: (event) => setStatus(`스캔 글자 인식 ${event.pageNumber || 0}/${event.pageCount || 0} · ${Math.round((event.progress || 0) * 100)}%`),
          });
        });
        const current = docs.find((candidate) => candidate.id === document.id);
        if (ocrController !== operation.controller || operation.epoch !== packSyncEpoch || JSON.stringify(current?.source) !== expectedSource) continue;
        await documentPersistors.get(document.id)?.(recognized.document);
        const latest = docs.find((candidate) => candidate.id === document.id);
        if (ocrController !== operation.controller || operation.epoch !== packSyncEpoch || JSON.stringify(latest?.source) !== expectedSource) continue;
        docs = docs.map((candidate) => candidate.id === document.id ? recognized.document : candidate);
        if (packDocumentIds.has(document.id)) updatedPackDocumentIds.add(document.id);
      }
      invalidateSearch?.();
      catalogChanged();
      await runSearch();
      setStatus("스캔 글자 인식과 검색 색인을 갱신했습니다.");
    } catch (error) {
      if (!operation.controller.signal.aborted) setStatus(`스캔 글자 인식 실패: ${error instanceof Error ? error.message : error}`, true);
      else setStatus("스캔 글자 인식을 취소했습니다.");
    } finally {
      if (ocrController === operation.controller) {
        ocrController = null;
        refreshOcrControls();
      }
    }
  }

  async function openConnectedFolder() {
    const library = loadDesktopAdapter ? await loadDesktopAdapter(await ensureRuntime()) : null;
    if (!library) {
      setStatus("연결 폴더는 설치형 앱에서 사용할 수 있습니다.");
      return;
    }
    try {
      const connection = await library.pickFolder();
      const connectionId = connection?.connectionId;
      if (!connectionId) return;
      setStatus("연결 폴더의 PDF 목록을 읽는 중…");
      await library.sync(connectionId);
      const listed = await library.list(connectionId);
      const records = listed.documents || [];
      const tree = await library.folderTree(connectionId);
      desktopAdapter = library;
      desktopRecords = records;
      renderIndexOverview(records, [{ ...connection, excludedCount: tree?.tree?.excludedCount || 0 }]);
      const batch = beginDesktopIndexing(records, async (record) => {
        try {
          const document = await library.openDocument(record, { onMetadata(metadata) {
            if (record.version !== metadata.source?.sha256) return;
            publishDocuments(docs.map((value) => value.id === metadata.id ? metadata : value));
          } });
          documentOpeners.set(document.id, () => library.openDocument(record, { requireRuntime: true }));
          documentPersistors.set(document.id, (index) => library.saveDocumentIndex(record.documentId, record.version, index));
          return document;
        } catch (_) {
          record.indexState = await Promise.resolve().then(() => library.readIndexState?.(record.documentId)).catch(() => null) || record.indexState;
          return inventoryDocument(record);
        }
      });
      const discoveredIds = new Set(batch.documents.map((document) => document.id));
      const retainedDocuments = docs.filter((document) => !discoveredIds.has(document.id));
      publishDocuments([...retainedDocuments, ...batch.documents]);
      refreshOcrControls();
      sourceStatus.textContent = `${docs.length}개 연결 자료를 읽고 있습니다.`;
      void runSearch();
      const backgroundIndexing = batch.backgroundIndexing.then((opened) => {
        const openedById = new Map(opened.map((document) => [document.id, document]));
        publishDocuments(docs.map((document) => openedById.get(document.id) ?? document));
        renderIndexOverview(records, [{ ...connection, excludedCount: tree?.tree?.excludedCount || 0 }]);
        refreshOcrControls();
        return runSearch().then(() => opened);
      });
      return { connection, documents: records, backgroundIndexing };
    } catch (error) {
      setStatus(`연결 폴더 열기 실패: ${error instanceof Error ? error.message : error}`, true);
    }
  }

  function syncDesktopConnections({ sourcesChanged = false } = {}) {
    // 조회는 진행 중인 목록을 공유하고, 연결 변경은 색인 종료 후 한 번 더 읽는다.
    if (queuedDesktopSync) return queuedDesktopSync;
    if (desktopSyncPending) {
      if (!sourcesChanged) return desktopSyncPending;
      const rescan = () => {
        queuedDesktopSync = null;
        return syncDesktopConnections();
      };
      queuedDesktopSync = desktopSyncPending.then(snapshot => snapshot.backgroundIndexing).then(rescan, rescan);
      return queuedDesktopSync;
    }
    const pending = Promise.resolve().then(syncDesktopConnectionsOnce);
    desktopSyncPending = pending;
    const release = () => { if (desktopSyncPending === pending) desktopSyncPending = null; };
    // 목록을 먼저 반환하되 색인이 끝날 때까지 같은 작업을 공유한다.
    void pending.then((snapshot) => snapshot.backgroundIndexing).then(release, release);
    return pending;
  }

  async function syncDesktopConnectionsOnce() {
    const library = desktopAdapter || (loadDesktopAdapter ? await loadDesktopAdapter(await ensureRuntime()) : null);
    if (!library) return { connections: [], documents: [], images: [] };
    desktopAdapter = library;
    const warnings = [];
    const warn = (error, connectionId, stage) => {
      // Electron IPC가 Error.code/name을 지우고 message만 전달할 수도 있다.
      const cancelled = error?.name === "AbortError" || error?.code === "PDF_LIBRARY_CANCELLED"
        || /PDF_LIBRARY_CANCELLED|PDF folder scan was cancelled|newer PDF folder scan replaced/i.test(error?.message || "");
      warnings.push({ connectionId, stage, code: cancelled ? "PDF_LIBRARY_CANCELLED" : "PDF_LIBRARY_CONNECTION_FAILED",
        message: cancelled ? "폴더 동기화가 취소되어 이전 자료 목록을 유지합니다." : "연결 폴더를 읽지 못해 이전 자료 목록을 유지합니다." });
    };
    let connections;
    try {
      const snapshot = await library.connections();
      connections = snapshot?.connections || [];
      desktopConnections = connections;
    } catch (error) {
      warn(error, null, "connections");
      return { connections: desktopConnections, documents: desktopRecords,
        images: [...desktopInventories.values()].flatMap((inventory) => inventory.images),
        warningCount: warnings.length, warnings, backgroundIndexing: Promise.resolve([]) };
    }
    const presentedConnections = [];
    const records = [];
    const images = [];
    for (const connection of connections) {
      const id = connection.connectionId;
      const previous = desktopInventories.get(id);
      let listed = previous || { documents: desktopRecords.filter((record) => record.connectionId === id), images: [] };
      let synced = false;
      try {
        const syncResult = await library.sync(id);
        warnings.push(...(syncResult?.warnings || []));
        synced = true;
      } catch (error) {
        warn(error, id, "sync");
      }
      // 첫 호출도 저장된 목록으로 복구한다. 실패한 연결의 기존 목록은 교체하지 않는다.
      if (synced || !previous) {
        try {
          const inventory = await library.list(id);
          listed = { documents: inventory.documents || [], images: inventory.images || [] };
        } catch (error) {
          warn(error, id, "list");
        }
      }
      let excludedCount = previous?.excludedCount || 0;
      try {
        const tree = await library.folderTree(id);
        excludedCount = tree?.tree?.excludedCount || 0;
      } catch (error) {
        warn(error, id, "folderTree");
      }
      desktopInventories.set(id, { ...listed, excludedCount });
      records.push(...listed.documents);
      images.push(...listed.images);
      presentedConnections.push({ ...connection, excludedCount });
    }
    const connectedIds = new Set(connections.map((connection) => connection.connectionId));
    for (const id of desktopInventories.keys()) if (!connectedIds.has(id)) desktopInventories.delete(id);
    const retainedDocuments = retainNonDesktopDocuments(docs, records, packDocumentIds);
    const projected = projectDesktopInventory(records, docs);
    publishDocuments([...retainedDocuments, ...projected.documents]);
    desktopRecords = records;
    renderIndexOverview(records, presentedConnections);
    refreshOcrControls();
    const backgroundIndexing = (async () => {
      const opened = new Map();
      for (const record of projected.targets) {
        record.indexState = { ...record.indexState, state: "indexing", diagnostic: null };
        try {
          const document = await library.openDocument(record, { onMetadata(metadata) {
            if (record.version !== metadata.source?.sha256) return;
            opened.set(metadata.id, metadata);
            publishDocuments(docs.map((value) => value.id === metadata.id ? metadata : value));
          } });
          documentOpeners.set(document.id, () => library.openDocument(record, { requireRuntime: true }));
          documentPersistors.set(document.id, (index) => library.saveDocumentIndex(record.documentId, record.version, index));
          opened.set(document.id, document);
        } catch (_) {
          record.indexState = await Promise.resolve().then(() => library.readIndexState?.(record.documentId)).catch(() => null) || record.indexState;
          opened.set(record.documentId, inventoryDocument(record));
        }
      }
      const currentVersions = new Map(records.map((record) => [record.documentId, record.version]));
      const next = docs.map((document) => {
        const replacement = opened.get(document.id);
        return replacement && replacement.source?.sha256 === currentVersions.get(document.id) ? replacement : document;
      });
      publishDocuments(next);
      renderIndexOverview(records, presentedConnections);
      refreshOcrControls();
      return [...opened.values()];
    })();
    return { connections, documents: records, images, warningCount: warnings.length, warnings, backgroundIndexing };
  }

  async function showPreview(index, original = false) {
    const result = results[index];
    if (!result) return;
    previewAbort?.abort();
    const controller = new AbortController();
    previewAbort = controller;
    activeResultIndex = index;
    preview.hidden = false;
    previewTitle.textContent = resultTitle(result);
    host.querySelector("[data-pdflib-download]").hidden = !documentDownloaders.has(normalizedSource(result).documentId);
    previewImage.removeAttribute("src");
    previewHighlights.replaceChildren();
    previewLegend.hidden = true;
    previewLegend.querySelector("ul").replaceChildren();
    returnFocus = document.activeElement;
    try {
      const source = normalizedSource(result);
      const rendered = await withRuntimeLock(async (signal) => {
        const document = await ensureDocumentOpen(source.documentId);
        const image = original
          ? await runtime.renderPage({ documentId: source.documentId, pageNumber: source.pageNumber, dpi: PREVIEW_DPI, signal })
          : await runtime.renderCrop({ source, dpi: PREVIEW_DPI, signal });
        return { document, image };
      }, { priority: 2, key: "legacy-preview", signal: controller.signal });
      const openedDocument = rendered.document;
      const render = rendered.image;
      if (controller.signal.aborted || previewAbort !== controller) return;
      const imageUrl = await pngDataUrl(render.bytes);
      {
        const crop = original ? [0, 0, 1, 1] : source.rect;
        const legacy = (result.matchRects ?? []).map((rect) => ({ rect, color: null, termId: "legacy" }));
        const highlights = (result.highlights?.length ? result.highlights : legacy).map((highlight) => highlightInCrop(highlight, crop)).filter(Boolean);
        const terms = result.terms ?? [];
        const misses = new Set(result.misses ?? []);
        previewLegend.hidden = terms.length === 0;
        previewLegend.querySelector("ul").replaceChildren(...terms.map((term) => {
          const item = document.createElement("li");
          const swatch = document.createElement("span");
          swatch.style.setProperty("--pdflib-highlight-color", term.color);
          item.append(swatch, document.createTextNode(`${term.label}${misses.has(term.termId) ? " · 좌표 없음" : ""}`));
          return item;
        }));
        const paint = () => {
          if (controller.signal.aborted || previewAbort !== controller) return;
          const stageBounds = previewImage.parentElement.getBoundingClientRect();
          const imageBounds = previewImage.getBoundingClientRect();
          previewHighlights.replaceChildren(...highlights.map((highlightRecord) => {
            const marker = document.createElement("span");
            marker.setAttribute("aria-hidden", "true");
            marker.dataset.termId = highlightRecord.termId;
            if (highlightRecord.color) marker.style.setProperty("--pdflib-highlight-color", highlightRecord.color);
            Object.assign(marker.style, {
              left: `${imageBounds.left - stageBounds.left + highlightRecord.rect[0] * imageBounds.width}px`,
              top: `${imageBounds.top - stageBounds.top + highlightRecord.rect[1] * imageBounds.height}px`,
              width: `${highlightRecord.rect[2] * imageBounds.width}px`,
              height: `${highlightRecord.rect[3] * imageBounds.height}px`,
            });
            return marker;
          }));
        };
        previewImage.addEventListener("load", paint, { once: true });
        if ("ResizeObserver" in globalThis) {
          const observer = new ResizeObserver(() => { if (!preview.hidden) paint(); else observer.disconnect(); });
          observer.observe(previewImage.parentElement);
        }
      }
      previewImage.src = imageUrl;
      host.querySelector("[data-pdflib-preview-close]").focus();
    } catch (error) {
      if (!controller.signal.aborted && previewAbort === controller) setStatus(`미리보기 실패: ${error instanceof Error ? error.message : error}`, true);
    }
  }

  async function downloadPdf(result) {
    const documentId = normalizedSource(result || {}).documentId;
    const downloader = documentDownloaders.get(documentId);
    if (!downloader) throw new Error("이 자료는 원본 PDF 다운로드를 제공하지 않습니다.");
    setStatus("원본 PDF를 준비하는 중…");
    const saved = await savePdfDownload(await downloader());
    setStatus(saved?.canceled ? "PDF 저장을 취소했습니다." : "PDF를 컴퓨터에 저장했습니다.");
    return saved;
  }

  function closePreview() {
    previewAbort?.abort();
    preview.hidden = true;
    previewHighlights.replaceChildren();
    previewLegend.hidden = true;
    previewLegend.querySelector("ul").replaceChildren();
    if (returnFocus instanceof HTMLElement) returnFocus.focus();
  }

  async function insertResults(selected) {
    if (!selected.length) return;
    try {
      setStatus("300dpi PNG를 준비하는 중…");
      for (const result of selected) {
        const source = normalizedSource(result);
        const render = await withRuntimeLock(async () => {
          await ensureDocumentOpen(source.documentId);
          return runtime.renderCrop({ source, dpi: HIGH_RES_DPI });
        });
        await insertImage(state, await pngDataUrl(render.bytes), { preserveBytes: true, sourceMetadata: sourceMetadata(result) });
      }
      setStatus(`${selected.length}개 크롭을 캔버스에 넣었습니다.`);
      closePreview();
    } catch (error) {
      setStatus(`삽입 실패: ${error instanceof Error ? error.message : error}`, true);
    }
  }

  async function insertSelected() {
    await insertResults(selectedResults());
  }

  async function sendToAi(selected, startGeneration) {
    if (!selected.length || typeof openIndependentReferences !== "function") return;
    try {
      setStatus("AI 작업용 PNG를 준비하는 중…");
      const references = [];
      for (const result of selected) {
        const source = normalizedSource(result);
        const { render, document } = await withRuntimeLock(async () => {
          const document = await ensureDocumentOpen(source.documentId);
          const render = await runtime.renderCrop({ source, dpi: HIGH_RES_DPI });
          return { render, document };
        });
        const data = await pngDataUrl(render.bytes);
        const sourceTextCandidates = await createPdfSourceTextCandidates({ document, page: document?.pages?.find(page => page.pageNumber === source.pageNumber), render, data });
        references.push({
          dataUrl: data,
          sourceTextCandidates,
          name: resultTitle(result),
          source: { ...source, title: resultTitle(result), documentTitle: result.documentTitle || result.sourceName || "원본 PDF" },
        });
      }
      await openIndependentReferences({ references, startGeneration });
      setStatus(`${references.length}개를 독립 AI 작업으로 보냈습니다.`);
    } catch (error) {
      setStatus(`AI 작업 준비 실패: ${error instanceof Error ? error.message : error}`, true);
    }
  }

  async function addSelectedReferences() {
    const selected = selectedResults();
    if (!selected.length || !referenceConsumer) return;
    const consumer = referenceConsumer;
    referenceAddButton.disabled = true;
    setStatus("AI 참고용 고해상도 PNG를 준비하는 중…");
    try {
      const additions = [];
      for (const result of selected) {
        const source = normalizedSource(result);
        const { render, document } = await withRuntimeLock(async () => {
          const document = await ensureDocumentOpen(source.documentId);
          const render = await runtime.renderCrop({ source, dpi: HIGH_RES_DPI });
          return { render, document };
        });
        const data = await pngDataUrl(render.bytes);
        const sourceTextCandidates = await createPdfSourceTextCandidates({ document, page: document?.pages?.find(page => page.pageNumber === source.pageNumber), render, data });
        additions.push({
          name: resultTitle(result),
          data,
          sourceTextCandidates,
          sourceKind: "pdf-library",
          source: sourceMetadata(result),
        });
      }
      if (consumer.onAddMany) await consumer.onAddMany(additions, {
        placement: "separate",
        groups: additions.map((_, index) => [index]),
      });
      else additions.forEach((reference) => consumer.onAdd?.(reference));
      consumer.onStatus?.(`PDF 참고 이미지 ${selected.length}개가 추가되었습니다.`, "ok");
      referenceConsumer = null;
      referenceAddButton.hidden = true;
      consumer.onComplete?.();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      consumer.onStatus?.(message, "error");
      setStatus(`AI 참고 추가 실패: ${message}`, true);
    } finally {
      updateActions();
    }
  }

  function sourceMetadata(result) {
    const source = normalizedSource(result);
    return {
      documentId: source.documentId,
      documentTitle: result.documentTitle || result.sourceName || "원본 PDF",
      pageNumber: source.pageNumber,
      rect: source.rect,
    };
  }

  let draftCrop = null;
  let dragStart = null;
  function paintCropBox() {
    if (!draftCrop) return;
    const [x, y, w, h] = draftCrop;
    Object.assign(cropBox.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
  }
  async function openCropEditor() {
    const result = activeResult();
    if (!result) return;
    const source = normalizedSource(result);
    draftCrop = source.rect;
    itemNumberInput.value = result.itemNumber || result.source?.itemNumber || "";
    itemLabelInput.value = result.itemLabel || result.title || "";
    host.querySelector("[data-pdflib-crop-guidance]").textContent = source.fullPageFallback
      ? "문항을 확정하지 못해 전체 페이지를 표시했습니다. 문항 번호와 이름을 확인하고 필요한 영역을 직접 맞추세요."
      : "사각형 안을 드래그해 옮기고 문항 정보를 확인하세요.";
    cropEditor.hidden = false;
    try {
      const render = await withRuntimeLock(async () => {
        await ensureDocumentOpen(source.documentId);
        return runtime.renderPage({ documentId: source.documentId, pageNumber: source.pageNumber, dpi: 144 });
      });
      cropImage.src = await pngDataUrl(render.bytes);
      paintCropBox();
    } catch (error) {
      cropEditor.hidden = true;
      setStatus(`원문을 열지 못했습니다: ${error instanceof Error ? error.message : error}`, true);
    }
  }
  function closeCropEditor() { cropEditor.hidden = true; draftCrop = null; dragStart = null; }
  function stagePoint(event) {
    const bounds = cropStage.getBoundingClientRect();
    return [Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)), Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))];
  }

  fileInput.addEventListener("change", () => void openFiles([...fileInput.files]));
  ocrButton.addEventListener("click", () => void recognizeScans());
  ocrCancelButton.addEventListener("click", () => ocrController?.abort());
  connectedButton.addEventListener("click", () => void openConnectedFolder());
  queryInput.addEventListener("input", queueSearch);
  for (const filter of [yearFilter, administrationFilter, subjectFilter]) filter.addEventListener("change", () => void runSearch());
  host.querySelector("[data-pdflib-cache-clear]").addEventListener("click", async () => {
    previewSources.clear();
    clearGrid();
    await withRuntimeLock(() => runtime?.clearCache());
    await runSearch();
    setStatus("PDF 미리보기 캐시를 비웠습니다. 원본 자료는 그대로 유지됩니다.");
  });
  grid.addEventListener("click", (event) => {
    const card = event.target.closest(".pdflib-card");
    if (!card) return;
    const index = Number(card.dataset.resultIndex);
    const id = resultId(results[index], index);
    activeResultIndex = index;
    if (selectedIds.has(id)) selectedIds.delete(id);
    else if (selectedIds.size >= MAX_SELECTIONS) setStatus(`한 번에 ${MAX_SELECTIONS}개까지만 선택할 수 있습니다.`);
    else selectedIds.add(id);
    markSelection();
  });
  insertButton.addEventListener("click", () => void insertSelected());
  referenceAddButton.addEventListener("click", () => void addSelectedReferences());
  aiRunButton.addEventListener("click", () => void sendToAi(selectedResults(), true));
  host.querySelector("[data-pdflib-preview-close]").addEventListener("click", closePreview);
  host.querySelector("[data-pdflib-download]").addEventListener("click", () => void downloadPdf(activeResult()).catch((error) => {
    setStatus(`PDF 저장 실패: ${error instanceof Error ? error.message : error}`, true);
  }));
  host.querySelector("[data-pdflib-preview-insert]").addEventListener("click", () => {
    const result = activeResult();
    if (result) void insertResults([result]);
  });
  host.querySelector("[data-pdflib-preview-ai]").addEventListener("click", () => {
    const result = activeResult();
    if (result) void sendToAi([result], true);
  });
  host.querySelector("[data-pdflib-original]").addEventListener("click", () => void showPreview(activeResultIndex, true));
  host.querySelector("[data-pdflib-adjust]").addEventListener("click", () => void openCropEditor());
  host.querySelector("[data-pdflib-crop-close]").addEventListener("click", closeCropEditor);
  host.querySelector("[data-pdflib-crop-save]").addEventListener("click", async () => {
    const result = activeResult();
    if (!result || !draftCrop) return;
    result.source = { ...normalizedSource(result), rect: clampCropRect(draftCrop), fullPageFallback: false };
    cropOverrides.set(result, result.source.rect);
    const record = desktopRecords.find((item) => item.documentId === result.source.documentId);
    const itemNumber = Number(itemNumberInput.value);
    const label = itemLabelInput.value.trim();
    if (record && desktopAdapter?.saveCorrection && Number.isInteger(itemNumber) && itemNumber > 0 && label) {
      try {
        await desktopAdapter.saveCorrection({ documentId: record.documentId, version: record.version, pageNumber: result.source.pageNumber, itemNumber, label, rect: result.source.rect });
        result.itemNumber = itemNumber;
        result.itemLabel = label;
      } catch (error) {
        setStatus(`문항 보정 저장 실패: ${error instanceof Error ? error.message : error}`, true);
        return;
      }
    }
    closeCropEditor();
    void showPreview(activeResultIndex);
  });
  cropStage.addEventListener("pointerdown", (event) => {
    if (!draftCrop) return;
    cropStage.setPointerCapture(event.pointerId);
    dragStart = stagePoint(event);
  });
  cropStage.addEventListener("pointermove", (event) => {
    if (!dragStart || !draftCrop) return;
    const [nextX, nextY] = stagePoint(event);
    const [x, y, w, h] = draftCrop;
    draftCrop = clampCropRect([x + nextX - dragStart[0], y + nextY - dragStart[1], w, h]);
    dragStart = [nextX, nextY];
    paintCropBox();
  });
  cropStage.addEventListener("pointerup", () => { dragStart = null; });
  document.addEventListener("keydown", (event) => {
    if (host.closest("[hidden]")) return;
    if (shouldHandlePdfSpace(event) && !cropEditor.hidden) return;
    if (shouldHandlePdfSpace(event)) {
      if (preview.hidden && selectedIds.size === 0) return;
      event.preventDefault();
      if (preview.hidden) void showPreview(activeResultIndex);
      else closePreview();
      return;
    }
    if (event.key === "Escape" && !preview.hidden) {
      event.preventDefault();
      event.stopImmediatePropagation();
      closePreview();
      return;
    }
    if (!preview.hidden && shouldHandlePdfArrow(event)) {
      event.preventDefault();
      const shift = event.key === "ArrowLeft" ? -1 : 1;
      const next = (activeResultIndex + shift + results.length) % results.length;
      void showPreview(next);
    }
  }, true);

  return {
    openFiles,
    async openDesktopDocuments(documents) {
      const activeRuntime = await ensureRuntime();
      const opened = [];
      for (const document of documents) opened.push(await activeRuntime.openDocument(document));
      docs = [...docs, ...opened];
      catalogChanged();
      onCatalogChange?.();
      sourceStatus.textContent = `${docs.length}개 연결 자료를 읽고 있습니다.`;
      await runSearch();
    },
    async activate() { await ensureRuntime(); },
    deactivate() {
      previewAbort?.abort();
      closePreview();
      closeCropEditor();
      referenceConsumer = null;
      referenceAddButton.hidden = true;
      updateActions();
    },
    beginReferenceSelection(consumer) {
      referenceConsumer = consumer;
      referenceAddButton.hidden = false;
      setStatus("추가할 PDF 기출 자료를 선택하세요. 최대 10개까지 고를 수 있습니다.");
      updateActions();
      queryInput.focus();
    },
    getDriveHost() { return driveHost; },
    getPackHost() { return packHost; },
    canDownloadPdf(result) { return documentDownloaders.has(normalizedSource(result || {}).documentId); },
    downloadPdf,
    setSourceStatus(message, error = false) {
      sourceStatus.textContent = message;
      sourceStatus.classList.toggle("is-error", error);
    },
    async syncPackCatalog(catalog) {
      await replacePackCatalog(catalog);
    },
    async retryDesktopDocument(documentId) {
      const record = desktopRecords.find((item) => item.documentId === documentId);
      if (!record || !desktopAdapter) throw new Error("다시 시도할 PDF를 찾을 수 없습니다.");
      record.indexState = { ...record.indexState, state: "indexing", diagnostic: null };
      publishDocuments(docs.map((document) => document.id === documentId ? inventoryDocument(record) : document));
      const opened = await withRuntimeLock(() => desktopAdapter.retryIndex(record));
      documentOpeners.set(opened.id, () => desktopAdapter.openDocument(record, { requireRuntime: true }));
      publishDocuments(docs.map((document) => document.id === documentId ? opened : document));
      return opened;
    },
    syncPackSearchIndex(searchIndex, { notify = true } = {}) {
      packSearchIndex = searchIndex;
      searchIndexRevision += 1;
      invalidateSearch?.();
      if (notify) onCatalogChange?.();
    },
    getCatalog() {
      return { documents: [...docs], searchIndex: packSearchIndex, revision: `pdf-catalog:${pdfCatalogRevisionKey(docs)}:search:${searchIndexRevision}` };
    },
    getResolvedResults() {
      return [...new Map(resultResolver.values().map((value) => [value.id, value])).values()];
    },
    async prewarmQuestion(result, stillHovered) {
      const id = result.provenance?.documentId;
      const load = previewLoaders.get(id);
      if (!load || result.cropType !== "question") return;
      const task = preparePreviewSource(result,true);
      if (!task && !runtime?.getDocument?.(id)) return;
      const prepared = await task;
      if (load !== previewLoaders.get(id) || !stillHovered() || result.reading) return;
      await resultResolver.resolve(result,-1,prepared);
    },
    async resolveResult(result, isCurrent = () => true) {
      const prepared = await preparePreviewSource(result);
      if (!isCurrent()) return result;
      return resultResolver.resolve(result,2,prepared);
    },
    async searchPdf({ query = "", documentIds = [], filters = {}, limit = 60 } = {}) {
      const allowedIds = new Set(documentIds);
      const searchedDocuments = allowedIds.size ? docs.filter((document) => allowedIds.has(document.id)) : docs;
      const indexedPackIds = [...packDocumentIds].filter((id) => !updatedPackDocumentIds.has(id) && (!allowedIds.size || allowedIds.has(id)));
      // 11-12 밤샘: 검색마다 색인 일부를 새 객체로 걸러 만들어(문서 수 × 항목 수 includes) 일꾼 쪽 「한 번만 보내기」 열쇠가 매번 달라졌다 —
      // 같은 색인·같은 문서 묶음이면 같은 객체를 다시 쓴다.
      const prebuiltIndex = packSearchIndex ? prebuiltSubset(packSearchIndex, indexedPackIds) : null;
      return searchDocuments(searchedDocuments, query, {
        filters,
        prebuiltIndexes: prebuiltIndex ? [{ documents: docs.filter((document) => indexedPackIds.includes(document.id)).map(({ id, pageCount }) => ({ id, pageCount })), index: prebuiltIndex }] : [],
        limit,
      });
    },
    async materializePdf({ result, source, options = {} }) {
      const owningDocument = docs.find((document) => document.id === source?.documentId);
      source = assertPdfMaterializationSource(result, source, owningDocument?.pageCount);
      const dpi = pdfRenderDpi(options);
      const cacheKey=JSON.stringify([catalogRevision,packSyncEpoch,source.documentId,owningDocument?.source?.sha256 || owningDocument?.source?.locator || null,source.pageNumber,options.original?[0,0,1,1]:source.rect,dpi,options.previewPixelWidth || null]);
      const cached=materializedImages.get(cacheKey);
      if(cached){materializedImages.delete(cacheKey);materializedImages.set(cacheKey,cached);return {...cached,result};}
      const replaceablePreview = options.preview && !options.continuous;
      if (replaceablePreview) materializePreviewAbort?.abort(new DOMException("Preview was superseded", "AbortError"));
      const previewController = replaceablePreview ? new AbortController() : null;
      if (previewController) materializePreviewAbort = previewController;
      const normalized = normalizedSource({
        ...result,
        source: {
          documentId: source.documentId,
          pageNumber: source.pageNumber,
          rect: options.original ? [0, 0, 1, 1] : source.rect,
          fullPageFallback: options.original || source.fullPageFallback,
        },
      });
      const prepared = replaceablePreview ? await preparePreviewSource(result) : null;
      previewController?.signal.throwIfAborted();
      const rendered = await withRuntimeLock(async (signal) => {
        await ensureDocumentOpen(normalized.documentId,prepared);
        return options.original
          ? runtime.renderPage({ documentId: normalized.documentId, pageNumber: normalized.pageNumber, dpi, signal })
          : runtime.renderCrop({ source: normalized, dpi, targetPixelWidth: options.previewPixelWidth, signal });
      }, {
        priority: options.preview ? 2 : options.thumbnail ? 0 : 1,
        key: replaceablePreview ? "materialize-preview" : null,
        // 12-01: 부른 쪽이 준 취소 신호(연속 PDF 보기에서 창을 벗어난 쪽)도 듣는다 — 대기 중이면 줄에서 빼고, 그리는 중이면 멈춘다.
        signal: previewController?.signal ?? (options.signal instanceof AbortSignal ? options.signal : undefined),
      });
      const dataUrl = await pngDataUrl(rendered.bytes, previewController?.signal);
      if (previewController && materializePreviewAbort !== previewController) {
        throw new DOMException("Preview was superseded", "AbortError");
      }
      const value={ bytes: rendered.bytes, dataUrl, source: normalized, result };
      rememberMaterialized(cacheKey,value);
      return value;
    },
    async clearPreviewCache() {
      previewSources.clear();
      materializedImages.clear();materializedBytes=0;
      clearGrid();
      await withRuntimeLock(() => runtime?.clearCache());
    },
    recognizeScans,
    syncDesktopConnections,
    // 12-07(1.7.3): 라이브러리를 열 때 내 자료(설치판 연결 폴더) PDF를 뒤에서 미리 연다 — 첫 검색의 첫 카드가
    // 파일 열기·엔진 띄우기(약 2초)를 기다리지 않게. 다른 그리기보다 늦은 순서(우선순위 -1)로, 몇 개만.
    async prewarmDesktopDocuments(limit = 2) {
      const ids = desktopRecords.map((record) => record.documentId).filter((id) => documentOpeners.has(id) && docs.some((value) => value.id === id)).slice(0, limit);
      for (const id of ids) {
        try { await withRuntimeLock(() => ensureDocumentOpen(id), { priority: -1 }); } catch { /* 미리 열기는 실패해도 그만 — 검색할 때 다시 연다 */ }
      }
    },
    cropForResult(result) {
      return storedCropForResult(cropOverrides, result);
    },
    saveCropOverride(result, rect) {
      const source = result?.provenance || normalizedSource(result || {});
      const normalized = clampCropRect(rect);
      cropOverrides.set({ ...result, source, documentSourceHash: source.sha256 }, normalized);
      return normalized;
    },
  };
}
