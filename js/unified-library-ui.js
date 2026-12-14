import { loadAnswerBook, acceptedAnswers, answersShown, setAnswersShown, onAnswersShown, CIRCLED, ANSWER_COLOR } from "../assets/exampool/answers/answers.js?v=1107";
import { drawerAdd } from "./drawer.js?v=1.7.0-four-session-integration";
import { createLibraryLoading } from './loading/library-controller.js?v=1.7.0-four-session-integration';
import { createLibraryPreviewLoading } from './loading/library-preview.js?v=1.7.0-four-session-integration';
import { channelStorage } from './preview-storage.js?v=1.7.0-four-session-integration';
import { createThumbnailQueue } from "./library/thumbnail-queue.js?v=1.7.0-four-session-integration";
import { createModalSurfaceMotion } from './modal-surface-motion.js?v=1.7.0-four-session-integration';
import { animateLibraryAiHandoff } from './library-ai-motion.js?v=1.7.0-four-session-integration';
import { createPointerMagnifier, rasterMagnifierSample } from "./tools/pointer-magnifier.js?v=1.7.0-four-session-integration";
import { createCropRegion, cropMagnifierOn } from "./crop-region.js?v=1.7.0-four-session-integration";
import { targetPageGeometry, fittedPageSize, createPreviewPaper, createLoadingDots } from "./library/page-loading.js?v=1.7.0-four-session-integration";
import { BOOKMARK_EVENT, BOOKMARK_LEVELS, bookmarkLevel, bookmarkPath, isBookmarked, loadBookmarks, removeBookmark, toggleBookmark, loadFolders, createFolder, renameFolder, setBookmarkFolder, lastFolder, folderCounts } from "./library/bookmarks.js?v=1.7.0-four-session-integration";
import { createContinuousCropPages } from "./library/continuous-crop-pages.js?v=1.7.0-four-session-integration";
import { registerEscapeLayer } from "./escape-layers.js?v=1.7.0-four-session-integration";
import { DESKTOP_RELEASE_URL } from "./ai-install-guide.js?v=1.7.0-four-session-integration";
import { safeExternalSourceUrl } from "./library-import-policy.js?v=1.7.0-four-session-integration";
import { queryHighlightTerms, highlightColorAt } from "./pdf-library/search.js?v=1.7.0-four-session-integration";
import { markSpaceAction, loadSpaceActionStyle } from "./library/space-action.js?v=1.7.0-four-session-integration";
import { compareExamResults } from "./library/provider.js?v=1.7.0-four-session-integration";
import { keyLabel, modKey } from "./platform.js?v=1.7.0-four-session-integration";
import { croppedPastImage } from "../assets/exampool/sheet/past-crop.js?v=1.7.0-four-session-integration";

// 1.7.3 시안 4장: 「클립보드에 복사」 = 맥 클립보드 + 5E 클립보드 + 머리줄 단추로 날아가는 모습(js/clip-copy.js).
// clip-copy.js를 읽지 못하면(아직 없는 판 등) 예전처럼 5E 클립보드(서랍)에만 넣는다.
// 맥 클립보드 쓰기는 누른 그 순간(사용자 동작 안)에 시작해야 해서(Safari) 모듈을 미리 읽어 두고, 그림은 약속(Promise)으로 넘긴다.
let clipCopyModule = null, clipCopyReady = null;
function loadClipCopy() {
  clipCopyModule ||= import("./clip-copy.js?v=1.7.0-four-session-integration").then((module) => { clipCopyReady = module; return module; }, () => { clipCopyModule = null; return null; });
  return clipCopyModule;
}
// 1.7.3: 클립보드 여는 단축키는 사용자가 바꿀 수 있다(⚙) — 알림 말도 그것을 따른다.
const clipOpenHint = () => { const key = window.fiveEClipboard?.openKey?.(); return key ? `${key}로 열어 꺼내 쓰세요` : '머리줄 클립보드 단추로 꺼내 쓰세요'; };
export async function copyLibraryImage({ dataUrl, label = "라이브러리 그림", sourceRect = null, width = 0, height = 0, mac = true, origin = null } = {}, { load = loadClipCopy, fallback = drawerAdd } = {}) {
  if (!dataUrl) throw new Error("클립보드에 넣을 그림을 만들지 못했습니다.");
  const module = mac ? await load() : null;
  if (typeof module?.copyToClipboard === "function") {
    await module.copyToClipboard({ dataUrl, label, from: "library", ...(sourceRect ? { sourceRect } : {}), ...(origin ? { origin } : {}) });
    return "clip-copy";
  }
  await fallback({ src: dataUrl, name: label, w: width, h: height, source: "라이브러리", ...(origin ? { origin } : {}) });
  return "drawer";
}
// 1.7.3 시안 4장: 「로컬 폴더」 묶음 스위치 상태 — { on, remembered: {폴더 열쇠: 켜 두었는지} }.
const LOCAL_GROUP_KEY = "5e.unified-library.local-group.v1";
export function readLocalGroup(storage) {
  try {
    const value = JSON.parse(storage?.getItem(LOCAL_GROUP_KEY) || "null");
    return { on: value?.on !== false, remembered: value?.remembered && typeof value.remembered === "object" ? value.remembered : {} };
  } catch { return { on: true, remembered: {} }; }
}
// 라이브러리를 어디서 열었는지: 5E_exam 문항 그림 칸(고르기 손님), 5E_hwp(조판 화면이 떠 있음), 그 밖은 그림(5E_image).
export function libraryOpener(consumer, doc = globalThis.document) {
  if (consumer?.opener === "exam" || consumer?.opener === "hwp") return consumer.opener;
  if (consumer) return "consumer";
  return doc?.getElementById?.("rhwp-exam-workspace")?.hidden === false ? "hwp" : "image";
}

const SOURCE_STORAGE_KEY = "5e.unified-library.sources.v1";
const TREE_STORAGE_KEY = "5e.unified-library.tree-expanded.v1";
// 12-11 A4: 미리보기 칸 접힘을 기억한다 — 다른 도구 오른쪽 칸과 같은 방식(hwp 「5e.hwp.figsCollapsed」처럼 '1'/'0').
const PREVIEW_COLLAPSED_STORAGE_KEY = "5e.library.previewCollapsed";
// 12-11 L2: 「사진만 보기」 — 카드 이름·별표 줄을 숨기고 그림만 촘촘한 바둑판(켠 상태 기억).
const IMAGE_ONLY_STORAGE_KEY = "5e.library.imageOnly";
// 1.8.0 B5: 찾기 칸 독립 접기 · 너비 200~320 끌어 조절(기억).
const FIND_COLLAPSED_STORAGE_KEY = "5e.library.findCollapsed";
const FIND_WIDTH_STORAGE_KEY = "5e.library.findWidth";
const FIND_WIDTH_MIN = 200;
const FIND_WIDTH_MAX = 320;
// 12-13 시안: 격자 열 수 2/3/4 조절(기억).
const GRID_DENSITY_STORAGE_KEY = "5e.library.gridDensity";
const GRID_DENSITY_OPTIONS = [2, 3, 4];
const GRID_DENSITY_DEFAULT = 3;
// 12-13 시안: 미리보기 확대 단계.
const PREVIEW_ZOOM_STORAGE_KEY = "5e.library.previewZoom";
const PREVIEW_ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const PREVIEW_ZOOM_DEFAULT = 1;
// 1.8.0 개편(태그 41): 찾기 칸은 줄마다 46 — 별표가 없을 때의 안내는 「별표」 줄에 마우스를 올리면 보인다.
const BOOKMARK_EMPTY_HINT = "카드나 미리보기의 ☆(S)를 누르면 여기 모입니다. 별표할 때 폴더를 고를 수 있습니다.";
const LIBRARY_TYPES = Object.freeze(["question", "image", "pdf"]);
const DEFAULT_KINDS = Object.freeze(["crop", "image", "page"]);
const DEFAULT_CONTINUOUS_PDF_PAGE_EXTENT = 760;
const CONTINUOUS_PDF_LIVE_LIMIT = 7;

export function continuousPdfWindow(pageCount, anchorPage, radius = 3) {
  const count = Math.max(0, Math.trunc(Number(pageCount) || 0));
  if (!count) return { start: 0, end: 0, pages: [] };
  const anchor = Math.max(1, Math.min(count, Math.trunc(Number(anchorPage) || 1)));
  const start = Math.max(1, anchor - radius);
  const end = Math.min(count, anchor + radius);
  return { start, end, pages: Array.from({ length: end - start + 1 }, (_, index) => start + index) };
}

export function createBoundedPageCache(limit = CONTINUOUS_PDF_LIVE_LIMIT) {
  const values = new Map();
  const bound = Math.max(1, Math.trunc(Number(limit) || 1));
  return Object.freeze({
    get size() { return values.size; },
    has(key) { return values.has(key); },
    get(key) {
      if (!values.has(key)) return undefined;
      const value = values.get(key);
      values.delete(key);
      values.set(key, value);
      return value;
    },
    set(key, value) {
      values.delete(key);
      values.set(key, value);
      while (values.size > bound) values.delete(values.keys().next().value);
      return value;
    },
    delete(key) { return values.delete(key); },
    clear() { values.clear(); },
  });
}

function pdfFilePageResult(result, pageNumber) {
  if (result?.kind !== "pdf" || !Number.isInteger(pageNumber)) return result;
  const match = result.matches?.find?.((item) => item.pageNumber === pageNumber);
  return {
    ...result,
    firstMatchingPage: pageNumber,
    matches: match ? [match] : [],
    metadata: { ...result.metadata, pageNumber },
    preview: match?.source ? { source: match.source } : result.preview,
    provenance: { ...result.provenance, ...(match?.source || {}), pageNumber },
  };
}

const ICONS = Object.freeze({
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  folder: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5h7l2 2h11v10H3z"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>',
  file: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2h10l4 4v16H5zM14 2v5h5M8 12h8M8 16h8"/></svg>',
  panelLeft: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3.5h14v13H3zM7 3.5v13"/></svg>',
  // 11-05 시안 v8(5e-design-mockups/library-1105-v8.html): 종류는 exam 상태 아이콘처럼 선 + 칠한 부분, 조건·위치는 선.
  kindAll: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect class="f" x="13" y="13" width="7" height="7" rx="1.6"/></svg>',
  kindQuestion: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="3.5" width="15" height="17" rx="2.2"/><circle class="f" cx="8.6" cy="8" r="1.9"/><path d="M12 8h4.5M8 12.5h8.5M8 16h5.5"/></svg>',
  kindPdf: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 3.5h9.5l4 4v12a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z"/><path d="M15 3.5v3a1 1 0 0 0 1 1h3"/><rect class="f" x="7.5" y="10.5" width="9" height="3.2" rx=".8"/><path d="M7.5 17h6"/></svg>',
  kindImage: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.2"/><circle class="f" cx="9" cy="9.5" r="1.8"/><path class="f" d="M4 18l5.2-4.6 3.6 3 2.8-2.3L20 18v.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/></svg>',
  conditions: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>',
  reset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/></svg>',
  provided: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><text x="12" y="15.6" text-anchor="middle" font-size="8.6" font-weight="700" font-family="Georgia,serif" font-style="italic" fill="currentColor" stroke="none">5E</text></svg>',
  cloud: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 18.5h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.6 9.1 4.7 4.7 0 0 0 7.5 18.5z"/></svg>',
  laptop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="10" rx="1.5"/><path d="M3 18.5h18"/></svg>',
  viewQuestion: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 8h7M8.5 11.5h7M8.5 15h4"/></svg>',
  panelRight: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3.5h14v13H3zM13 3.5v13"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>',
});

function editableTarget(target) {
  const tag = String(target?.tagName || "").toUpperCase();
  return Boolean(target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(tag));
}

function resultCardTarget(target) {
  return Boolean(target?.closest?.("[data-result-id]"));
}

export function shouldHandleLibrarySpace(event) {
  return [" ", "Enter"].includes(event?.key)
    && (!editableTarget(event.target) || resultCardTarget(event.target))
    && !event?.isComposing && !event?.ctrlKey && !event?.metaKey && !event?.altKey && !event?.shiftKey;
}

export function activePdfPageResult(result, matchIndex = 0) {
  if (result?.kind !== "pdf") return result;
  const matches = Array.isArray(result.matches) ? result.matches : [];
  const match = matches[matchIndex] ?? matches[0] ?? null;
  const pageNumber = match?.pageNumber ?? result.firstMatchingPage ?? result.provenance?.pageNumber;
  if (!Number.isInteger(pageNumber)) return result;
  return {
    ...result,
    metadata: { ...result.metadata, pageNumber },
    preview: match?.source ? { source: match.source } : result.preview,
    provenance: { ...result.provenance, ...(match?.source ?? {}), pageNumber },
  };
}

export function pdfResultsForDisplay(files, mode = "file", matchesOnly = false) {
  if (mode !== "page") return files;
  return files.flatMap((file) => {
    const pageNumbers = matchesOnly && file.matches?.length
      ? file.matches.map((match) => match.pageNumber)
      : Array.from({ length: Math.max(1, Number(file.pageCount) || 1) }, (_, index) => index + 1);
    return pageNumbers.map((pageNumber) => {
      const match = file.matches?.find?.((item) => item.pageNumber === pageNumber);
      return {
        ...file,
        id: `${file.id}:page:${pageNumber}`,
        firstMatchingPage: pageNumber,
        matches: match ? [match] : [],
        metadata: { ...file.metadata, pageNumber },
        preview: match?.source ? { source: match.source } : file.preview,
        provenance: { ...file.provenance, ...(match?.source ?? {}), pageNumber },
        subtitle: `${file.title} · ${pageNumber}쪽`,
      };
    });
  });
}

export async function materializeLibraryThumbnail(result, activeProvider, pdfMode = "file") {
  if (result?.kind === "pdf" && typeof result.loadPreview === "function") {
    const pageNumber = pdfMode === "page"
      ? result.firstMatchingPage ?? result.matches?.[0]?.pageNumber ?? result.provenance?.pageNumber ?? 1
      : 1;
    // Page cards need a sharp full page. Prefer the prebuilt page image; render the PDF only when none exists.
    return result.loadPreview(pageNumber, { thumbnail: true, ...(pdfMode === "page" ? { original: true, prebuiltPage: true } : {}) });
  }
  return activeProvider.materialize(result, { thumbnail: true });
}

export async function materializeOriginalLibraryPage(result, activeProvider) {
  const pageNumber = result?.provenance?.pageNumber;
  const materialized = result?.kind === "pdf" && typeof result.loadPreview === "function"
    ? await result.loadPreview(pageNumber, { original: true })
    : await activeProvider.materialize(result, { original: true });
  const renderedPage = materialized?.provenance?.pageNumber ?? materialized?.source?.pageNumber;
  if (Number.isInteger(renderedPage) && Number.isInteger(pageNumber) && renderedPage !== pageNumber) {
    throw new Error(`선택한 ${pageNumber}쪽과 렌더링된 ${renderedPage}쪽이 다릅니다.`);
  }
  return materialized;
}

export async function materializeLibraryAction(result, activeProvider, options = {}) {
  const accepted = options.acceptedAssets?.get(result?.id);
  // A crop accepted from the fast page preview is only a placeholder; final output always uses the original PDF.
  if (accepted && !accepted.materialized?.previewOnly && libraryResultIdentity(accepted.result) === libraryResultIdentity(result)
    && JSON.stringify(accepted.result.provenance?.rect) === JSON.stringify(result.provenance?.rect)) return accepted.materialized;
  if (accepted?.materialized?.previewOnly && result?.kind === "crop" && result.cropType === "manual"
    && result.provenance?.provider === "pdf" && libraryResultIdentity(accepted.result) === libraryResultIdentity(result)
    && JSON.stringify(accepted.result.provenance?.rect) === JSON.stringify(result.provenance?.rect)) {
    // The accepted preview has a local ID. Bind its final crop to the provider's owned original page.
    const source = result.variants?.manual?.source;
    if (!source || source.documentId !== result.provenance.documentId || source.pageNumber !== result.provenance.pageNumber
      || JSON.stringify(source.rect) !== JSON.stringify(result.provenance.rect) || source.fullPageFallback !== false) {
      throw new TypeError("PDF manual crop does not match accepted provenance");
    }
    const page = activeProvider.listPdfPages().find(candidate => candidate.provenance?.documentId === source.documentId
      && candidate.provenance?.pageNumber === source.pageNumber);
    if (!page) throw new TypeError("PDF original page provenance is unavailable");
    return activeProvider.materialize(withManualCropVariant(page, source), {
      ...options, representation: "manual", original: false, preview: false, thumbnail: false,
    });
  }
  if (result?.kind !== "pdf") return activeProvider.materialize(result, options);
  const original = await materializeOriginalLibraryPage(result, activeProvider);
  if (options.representation !== "manual" || !result.variants?.manual?.source) return original;
  const page = activeProvider.search({ kinds: ["page"], limit: Number.MAX_SAFE_INTEGER }).find(candidate => candidate.provenance?.documentId === result.provenance?.documentId && candidate.provenance?.pageNumber === result.provenance?.pageNumber);
  if (!page) throw new Error("원문 페이지 정보를 확인할 수 없습니다.");
  return activeProvider.materialize(withManualCropVariant(page, result.variants.manual.source), options);
}

export function kindsForResultTab(tab) {
  if (tab === "question") return ["crop"];
  if (tab === "image") return ["image"];
  if (tab === "pdf") return ["page"];
  return [...DEFAULT_KINDS];
}

export function normalizeLibraryTypes(types) {
  const requested = new Set(Array.isArray(types) ? types : []);
  if (!requested.size || requested.has("all")) return [...LIBRARY_TYPES];
  const normalized = LIBRARY_TYPES.filter((type) => requested.has(type));
  return normalized.length ? normalized : [...LIBRARY_TYPES];
}

export function toggleLibraryType(types, toggled) {
  if (toggled === "all") return [...LIBRARY_TYPES];
  return LIBRARY_TYPES.includes(toggled) ? [toggled] : normalizeLibraryTypes(types);
}

export function normalizeYearRange(start, end, availableYears) {
  const years = [...new Set((availableYears || []).map(Number).filter((year) => Number.isInteger(year) && year >= 2000 && year <= 2099))].sort((a, b) => a - b);
  if (!years.length || (start === "" && end === "")) return { start: null, end: null };
  const minimum = years[0];
  const maximum = years.at(-1);
  const first = Math.min(maximum, Math.max(minimum, Number(start) || minimum));
  const last = Math.min(maximum, Math.max(minimum, Number(end) || maximum));
  return { start: Math.min(first, last), end: Math.max(first, last) };
}

export function createSearchScheduler(run, { delay = 60, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let composing = false;
  let timer = null;
  const cancel = () => { if (timer != null) clearTimer(timer); timer = null; };
  const schedule = () => {
    if (composing) return;
    cancel();
    timer = setTimer(() => { timer = null; run("input"); }, delay);
  };
  return Object.freeze({ input: schedule, compositionStart() { composing = true; cancel(); }, compositionEnd() { composing = false; schedule(); }, enter() { composing = false; cancel(); return run("enter"); }, cancel });
}

export function indexLibrarySources(sources) {
  const nodes = new Map(sources.map((source) => [source.id, { ...source, children: [] }]));
  const roots = [];
  for (const node of nodes.values()) {
    const parent = nodes.get(node.parentId);
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  return { nodes, roots };
}

export function displayedSourceCount(node) {
  if (node?.children?.length) return node.children.reduce((sum, child) => sum + displayedSourceCount(child), 0);
  const pdfCount = Number(node?.counts?.pdf);
  if (Number.isFinite(pdfCount)) return pdfCount;
  const count = Number(node?.count);
  return Number.isFinite(count) ? count : 0;
}

export function sourceCountBreakdown(node) {
  if (node?.children?.length) {
    return node.children.reduce((total, child) => {
      const counts = sourceCountBreakdown(child);
      total.pdf += counts.pdf;
      total.image += counts.image;
      total.page += counts.page;
      total.question += counts.question;
      return total;
    }, { pdf: 0, image: 0, page: 0, question: 0 });
  }
  return {
    pdf: Number(node?.counts?.pdf) || 0,
    image: Number(node?.counts?.image) || 0,
    page: Number(node?.counts?.page) || 0,
    question: Number(node?.counts?.question) || 0,
  };
}

export function descendantLeafIds(sourceId, sources) {
  const { nodes } = indexLibrarySources(sources);
  const ids = [];
  const visit = (node) => {
    if (!node) return;
    if (!node.children.length && node.kind !== "group" && node.kind !== "category" && node.kind !== "folder") ids.push(node.id);
    else node.children.forEach(visit);
  };
  visit(nodes.get(sourceId));
  return ids;
}

export function sourceSelection(sourceId, sources, enabled) {
  const leafIds = descendantLeafIds(sourceId, sources);
  if (!leafIds.length) return { checked: enabled.has(sourceId), indeterminate: false };
  const selected = leafIds.filter((id) => enabled.has(id)).length;
  return { checked: selected === leafIds.length, indeterminate: selected > 0 && selected < leafIds.length };
}

export function representationsForResult(result) {
  const variants = result?.variants;
  if (!variants || result?.cropType !== "question") return [];
  const options = [];
  if (variants.full) options.push({ id: "full", label: variants.full.label || "전체", source: variants.full.source });
  const firstFigure = variants.manual ?? variants.figures?.[0];
  if (firstFigure) options.push({ id: "image", sourceId: firstFigure.id || null, label: "이미지", source: firstFigure.source });
  return options;
}

export function highlightTextParts(text, query) {
  const terms = queryHighlightTerms(query).map(({ label }) => label)
    .sort((left, right) => right.length - left.length);
  if (!terms.length) return [{ text: String(text ?? ""), match: false }];
  const escaped = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
  const matcher = new RegExp(`(${escaped.join("|")})`, "giu");
  return String(text ?? "").split(matcher).filter(Boolean).map((part) => ({ text: part, match: terms.some((term) => part.localeCompare(term, undefined, { sensitivity: "accent" }) === 0) }));
}

export function containedImageBounds(bounds, image) {
  const naturalWidth = Number(image?.naturalWidth) || bounds.width;
  const naturalHeight = Number(image?.naturalHeight) || bounds.height;
  if (!bounds.width || !bounds.height || !naturalWidth || !naturalHeight) return bounds;
  const scale = Math.min(bounds.width / naturalWidth, bounds.height / naturalHeight);
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;
  return {
    left: bounds.left + (bounds.width - width) / 2,
    top: bounds.top + (bounds.height - height) / 2,
    width, height,
  };
}

export function canInsertLibraryResult(result, representation) {
  if (!result) return false;
  if (result.kind !== "crop" || result.cropType !== "question") return true;
  if (representation === "manual") return Boolean(result.variants?.manual);
  if (representation === "image") return Boolean(result.variants?.manual || result.variants?.figures?.[0]);
  return String(representation).startsWith("figure:") && Boolean(result.variants?.figures?.[Number(String(representation).slice(7))]);
}

export function selectedInsertRepresentation(result, representation, selectedFigure = "figure:0") {
  if (result?.kind === "crop" && result?.cropType === "question" && representation === "full") {
    return isValidQuestionRepresentation(result, selectedFigure) ? selectedFigure : "full";
  }
  return representation;
}

// 1.7.3: 「클립보드에 복사」·「AI」·「이 문항에 넣기」가 쓸 표시 범위. 문항에서 그림을 고를 수 없으면(그림 없는 문항) 문항 전체를 쓴다.
export function usableActionRepresentation(result, representation, selectedFigure = "figure:0") {
  const chosen = selectedInsertRepresentation(result, representation, selectedFigure);
  if (canInsertLibraryResult(result, chosen)) return chosen;
  if (result?.kind === "crop" && result?.cropType === "question" && representation === "full") return "full";
  return null;
}

export function figureChoicesForResult(result, selectedRepresentation = "figure:0") {
  const fullCrop = result?.variants?.full?.source?.rect ?? result?.provenance?.rect ?? [0, 0, 1, 1];
  return (result?.variants?.figures ?? []).flatMap((figure, index) => {
    const rect = rectInCrop(figure?.source?.rect, fullCrop);
    if (!rect) return [];
    const representation = `figure:${index}`;
    return [{
      id: figure.id || representation,
      label: figure.label || `이미지 ${index + 1}`,
      representation,
      rect,
      selected: representation === selectedRepresentation,
    }];
  });
}

export function aiRepresentationForResult(result, selectedId, selectedRepresentation) {
  if (result?.kind !== "crop" || result?.cropType !== "question") return "full";
  if (result.id === selectedId && selectedRepresentation !== "full") return selectedRepresentation;
  return result.variants?.manual ? "manual" : "figure:0";
}

export function aiActionRepresentationForResult(result, selectedId, selectedRepresentation, selectedFigure) {
  if (result?.id === selectedId) return selectedInsertRepresentation(result, selectedRepresentation, selectedFigure);
  return aiRepresentationForResult(result, selectedId, selectedRepresentation);
}

export function libraryActionSnapshotIsCurrent(snapshot, state) {
  return snapshot?.selectedId === state?.selectedId
    && snapshot?.representation === state?.representation
    && (snapshot?.selectedFigure ?? "") === (state?.selectedFigure ?? "")
    && (snapshot?.acceptedAssetsKey ?? "") === (state?.acceptedAssetsKey ?? "")
    && (snapshot?.activePage ?? null) === (state?.activePage ?? null)
    && snapshot?.revision === state?.revision
    && snapshot?.open === true && state?.open === true;
}

export function isValidQuestionRepresentation(result, representation) {
  if (representation === "full" || representation === "image") return true;
  if (representation === "manual") return Boolean(result?.variants?.manual);
  return String(representation).startsWith("figure:") && Boolean(result?.variants?.figures?.[Number(String(representation).slice(7))]);
}

export function rectInCrop(rect, crop) {
  const [cx, cy, cw, ch] = crop ?? [0, 0, 1, 1];
  const x1 = Math.max(cx, rect[0]);
  const y1 = Math.max(cy, rect[1]);
  const x2 = Math.min(cx + cw, rect[0] + rect[2]);
  const y2 = Math.min(cy + ch, rect[1] + rect[3]);
  if (x2 <= x1 || y2 <= y1) return null;
  return [(x1 - cx) / cw, (y1 - cy) / ch, (x2 - x1) / cw, (y2 - y1) / ch];
}

export function highlightRectsInCrop(highlights, crop) {
  return (highlights ?? []).flatMap((highlight) => {
    const rect = rectInCrop(highlight.rect, crop);
    return rect ? [{ ...highlight, rect }] : [];
  });
}

// 11-06 사용자: 기출 문항 미리보기에서 정답 선지에 노란 형광펜(화면 표시만 — 잘라 내기·보내기는 원본 PDF 픽셀만 쓰므로 들어가지 않는다).
// 11-07: 정답은 평가원·학력평가 통합본(assets/exampool/answers/science-answers.json, 파일명 → 문항별 정답, 드라이브 문서 id → 파일명).
// 「정답 표시」 단추로 끌 수 있다(exam 기출 보기와 같은 값).
export function loadAnswerKeys() { return loadAnswerBook(); }
// 선지 낱말(① ㄱ, ③ ㄱ, ㄷ …)에서 정답 번호부터 다음 번호 앞까지를 칠한다. 한 낱말에 선지 여럿이 붙어 있으면 글자 수 비율로 자른다.
// 11-20: 공유 자료 묶음의 문서 id는 「묶음 이름::원래 id」(pack-identities.js)라 정답표(원래 id → 파일명)에서 못 찾아
// 평가원 문항 정답 형광이 통째로 안 보였다. 앞의 묶음 이름을 떼고도 찾는다.
function answerFileName(keys, documentId) {
  if (typeof documentId !== "string" || !documentId) return null;
  const separator = documentId.lastIndexOf("::");
  return keys.documents?.[documentId] || (separator >= 0 ? keys.documents?.[documentId.slice(separator + 2)] : null) || null;
}
export function answerHighlights(result, keys) {
  if (!keys || result?.cropType !== "question") return [];
  const name = answerFileName(keys, result.provenance?.documentId) || answerFileName(keys, result.documentId);
  const number = result.metadata?.itemNumber;
  const accepted = name ? acceptedAnswers(keys, name, number) : null;
  if (!Array.isArray(accepted) || !accepted.length) return [];
  const crop = result.provenance?.rect ?? [0, 0, 1, 1];
  const inside = (r) => r[0] + r[2] / 2 >= crop[0] && r[0] + r[2] / 2 <= crop[0] + crop[2] && r[1] + r[3] / 2 >= crop[1] && r[1] + r[3] / 2 <= crop[1] + crop[3];
  const marks = [];
  for (const answer of accepted) {
    const mark = CIRCLED[answer - 1];
    if (!mark) continue;
    for (const word of result.searchWords ?? []) {
      const chars = [...String(word.text ?? "")], start = chars.indexOf(mark);
      if (start < 0 || !Array.isArray(word.rect) || word.rect.length < 4 || !inside(word.rect)) continue;
      let end = chars.findIndex((c, i) => i > start && CIRCLED.includes(c));
      if (end < 0) end = chars.length;
      while (end > start + 1 && /\s/.test(chars[end - 1])) end--;
      const [x, y, w, h] = word.rect, unit = w / Math.max(1, chars.length), padX = unit * 0.25, padY = h * 0.18;
      marks.push({ rect: [x + unit * start - padX, y - padY, unit * (end - start) + padX * 2, h + padY * 2], termId: "answer", answer: true, color: ANSWER_COLOR });
      break;
    }
  }
  return marks;
}

// 12-07(1.7.3): 낱말 형광 자리. 쪽·문항 결과는 matchContext에, 내 자료 PDF(파일 결과·쪽 카드)는 matches[쪽]에 들어 있다 —
// 예전에는 matchContext만 봐서 내 자료 PDF에는 형광이 하나도 안 그려졌다.
export function resultTermHighlights(result) {
  if (result?.matchContext?.highlights?.length) return result.matchContext.highlights;
  if (result?.kind !== "pdf" || !Array.isArray(result.matches)) return [];
  const pageNumber = result.provenance?.pageNumber ?? result.firstMatchingPage;
  return (result.matches.find((match) => match.pageNumber === pageNumber) ?? (result.matches.length === 1 ? result.matches[0] : null))?.highlights ?? [];
}
function paintHighlightLayer(host, image, result, crop) {
  host.querySelector(".unilib-highlight-layer")?.remove();
  const highlights = [...highlightRectsInCrop(resultTermHighlights(result), crop), ...highlightRectsInCrop(result?.answerHighlights, crop)];
  if (!highlights.length) return;
  const layer = document.createElement("span");
  layer.className = "unilib-highlight-layer";
  const paint = () => {
    if (!host.isConnected || !image.isConnected) return;
    const hostBounds = host.getBoundingClientRect();
    const imageBounds = containedImageBounds(image.getBoundingClientRect(), image);
    layer.replaceChildren(...highlights.map((highlight) => {
      const marker = document.createElement("span");
      marker.className = "unilib-match-rect";
      marker.setAttribute("aria-hidden", "true");
      marker.dataset.termId = highlight.termId;
      if (highlight.answer) marker.classList.add("is-answer");
      marker.style.setProperty("--unilib-highlight-color", highlight.color);
      Object.assign(marker.style, {
        left: `${imageBounds.left - hostBounds.left + highlight.rect[0] * imageBounds.width}px`,
        top: `${imageBounds.top - hostBounds.top + highlight.rect[1] * imageBounds.height}px`,
        width: `${highlight.rect[2] * imageBounds.width}px`, height: `${highlight.rect[3] * imageBounds.height}px`,
      });
      return marker;
    }));
  };
  host.append(layer);
  image.addEventListener("load", paint, { once: true });
  if (image.complete) queueMicrotask(paint);
  if ("ResizeObserver" in globalThis) {
    const observer = new ResizeObserver(() => { if (host.isConnected) paint(); else observer.disconnect(); });
    observer.observe(host);
  }
}

function paintFigureChoiceLayer(host, image, choices, onSelect) {
  host.querySelector(".unilib-figure-layer")?.remove();
  if (!choices.length) return;
  const layer = document.createElement("span");
  layer.className = "unilib-figure-layer";
  const paint = () => {
    if (!host.isConnected || !image.isConnected) return;
    const hostBounds = host.getBoundingClientRect();
    const imageBounds = containedImageBounds(image.getBoundingClientRect(), image);
    layer.replaceChildren(...choices.map((choice) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.unilibFigureChoice = choice.representation;
      button.className = "unilib-figure-choice";
      button.setAttribute("aria-label", `${choice.label} 선택`);
      button.setAttribute("aria-pressed", String(choice.selected));
      button.title = choice.label;
      Object.assign(button.style, {
        left: `${imageBounds.left - hostBounds.left + choice.rect[0] * imageBounds.width}px`,
        top: `${imageBounds.top - hostBounds.top + choice.rect[1] * imageBounds.height}px`,
        width: `${choice.rect[2] * imageBounds.width}px`,
        height: `${choice.rect[3] * imageBounds.height}px`,
      });
      button.addEventListener("click", () => onSelect(choice.representation));
      return button;
    }));
  };
  host.append(layer);
  image.addEventListener("load", paint, { once: true });
  if (image.complete) queueMicrotask(paint);
  if ("ResizeObserver" in globalThis) {
    const observer = new ResizeObserver(() => { if (host.isConnected) paint(); else observer.disconnect(); });
    observer.observe(host);
  }
}

function materializationRepresentation(result, representation) {
  if (result?.kind === "crop" && representation === "image") return result.variants?.manual ? "manual" : "figure:0";
  return representation;
}

export function resultForRepresentation(result, representationId) {
  if ((representationId === "manual" || representationId === "image") && result?.variants?.manual?.source) {
    return { ...result, preview: { ...(result.preview || {}), source: result.variants.manual.source }, provenance: { ...(result.provenance || {}), ...result.variants.manual.source } };
  }
  const figureIndex = String(representationId).startsWith("figure:") ? Number(String(representationId).slice(7)) : representationId === "image" ? 0 : -1;
  const figure = figureIndex >= 0 ? result?.variants?.figures?.[figureIndex] : null;
  const option = figure ? { source: figure.source } : representationsForResult(result).find((candidate) => candidate.id === representationId);
  if (!option?.source) return result;
  return {
    ...result,
    preview: { ...(result.preview || {}), source: option.source },
    provenance: { ...(result.provenance || {}), ...option.source },
  };
}

export function withManualCropVariant(result, source) {
  return {
    ...result,
    variants: { ...(result?.variants || {}), manual: { label: "직접 자른 이미지", source: { ...source } } },
  };
}

export function acceptedCropResult(result, rect, ordinal) {
  const source = {
    documentId: result?.provenance?.documentId,
    pageNumber: result?.provenance?.pageNumber,
    rect: [...rect],
    fullPageFallback: false,
  };
  return {
    ...withManualCropVariant(result, source),
    id: `${result.id}:manual:${ordinal}`,
    title: `${result.title || "PDF"} · 자른 영역 ${ordinal}`,
    kind: "crop",
    cropType: "manual",
    provenance: { ...(result.provenance || {}), ...source },
  };
}

export function cropContentBoundsForResult(result, candidates = []) {
  const source = result?.provenance ?? {};
  const pageResults = (result?.kind === "crop" ? [result] : [result, ...candidates.filter((candidate) => candidate !== result)]).filter((candidate) => {
    const candidateSource = candidate?.provenance ?? {};
    return candidateSource.documentId === source.documentId && candidateSource.pageNumber === source.pageNumber;
  });
  const rects = pageResults.flatMap((candidate) => {
    const rect = candidate?.variants?.full?.source?.rect
      ?? candidate?.variants?.content?.source?.rect
      ?? candidate?.provenance?.rect;
    if (!Array.isArray(rect) || rect.length !== 4 || rect.some((value) => !Number.isFinite(Number(value))) || Number(rect[2]) <= 0 || Number(rect[3]) <= 0) return [];
    const normalized = clampRect(rect);
    return normalized[2] > 0 && normalized[3] > 0 ? [normalized] : [];
  });
  if (!rects.length) return [0, 0, 1, 1];
  const left = Math.min(...rects.map((rect) => rect[0]));
  const top = Math.min(...rects.map((rect) => rect[1]));
  const right = Math.max(...rects.map((rect) => rect[0] + rect[2]));
  const bottom = Math.max(...rects.map((rect) => rect[1] + rect[3]));
  return [left, top, right - left, bottom - top];
}

export function cropZoomView({ zoom, requestedZoom, scrollLeft = 0, scrollTop = 0, pointerX = 0, pointerY = 0, stageLeft = 0, stageTop = 0 }) {
  const currentZoom = Number.isFinite(Number(zoom)) && Number(zoom) > 0 ? Number(zoom) : 1;
  if (!Number.isFinite(Number(requestedZoom)) || Number(requestedZoom) <= 0) {
    return { zoom: currentZoom, scrollLeft, scrollTop };
  }
  const nextZoom = Math.max(0.5, Math.min(6, Number(requestedZoom)));
  const ratio = nextZoom / currentZoom;
  const localX = Number(pointerX) - Number(stageLeft);
  const localY = Number(pointerY) - Number(stageTop);
  return {
    zoom: nextZoom,
    scrollLeft: (Number(scrollLeft) + localX) * ratio - localX,
    scrollTop: (Number(scrollTop) + localY) * ratio - localY,
  };
}

export function cropActionSnapshotIsCurrent(snapshot, state) {
  return snapshot?.resultId === state?.resultId
    && snapshot?.documentId === state?.documentId
    && snapshot?.pageNumber === state?.pageNumber
    && snapshot?.resultIdentity === state?.resultIdentity
    && snapshot?.currentResultIdentity === state?.currentResultIdentity
    && snapshot?.rectKey === state?.rectKey
    && snapshot?.open === true && state?.open === true
    && snapshot?.exact === true && state?.exact === true;
}

export async function saveCropPng({ dataUrl, suggestedName, nativeSave, requestDownload }) {
  if (!/^data:image\/png;base64,/iu.test(String(dataUrl || ""))) return { kind: "error", error: "invalid-image" };
  try {
    if (typeof nativeSave === "function") {
      const response = await nativeSave({ dataUrl, suggestedName });
      if (response?.ok === true) return { kind: "saved", ...(response.filePath ? { filePath: response.filePath } : {}) };
      if (response?.canceled === true) return { kind: "canceled" };
      return { kind: "error", error: response?.error || "write-failed" };
    }
    if (typeof requestDownload !== "function") return { kind: "error", error: "download-unavailable" };
    requestDownload(dataUrl, suggestedName);
    return { kind: "requested" };
  } catch {
    return { kind: "error", error: "write-failed" };
  }
}

export function normalizedCropPoint(event, bounds) {
  if (!bounds || !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height) || bounds.width <= 0 || bounds.height <= 0) return [0, 0];
  return [
    Math.max(0, Math.min(1, (Number(event?.clientX) - bounds.left) / bounds.width)),
    Math.max(0, Math.min(1, (Number(event?.clientY) - bounds.top) / bounds.height)),
  ];
}

export function cropSessionIsCurrent(session, result) {
  const source = result?.provenance ?? result?.source ?? {};
  return Boolean(session && result
    && session.resultId === result.id
    && session.documentId === source.documentId
    && session.pageNumber === source.pageNumber
    && session.resultIdentity === libraryResultIdentity(result));
}

export function cropRectFromGesture(initial, start, current, mode = "draw", handle = "") {
  let [sx, sy] = start.map((value) => Number(value) || 0);
  let [cx, cy] = current.map((value) => Number(value) || 0);
  if (mode === "draw") {
    [sx, sy, cx, cy] = [sx, sy, cx, cy].map((value) => Math.max(0, Math.min(1, value)));
    const width = Math.abs(cx - sx);
    const height = Math.abs(cy - sy);
    return width > 0 && height > 0 ? [Math.min(sx, cx), Math.min(sy, cy), width, height] : null;
  }
  if (mode === "move") return [
    Math.max(0, Math.min(1 - initial[2], initial[0] + cx - sx)),
    Math.max(0, Math.min(1 - initial[3], initial[1] + cy - sy)),
    initial[2], initial[3],
  ];
  let [x, y, width, height] = initial;
  if (handle.includes("w")) { x += cx - sx; width -= cx - sx; }
  if (handle.includes("e")) width += cx - sx;
  if (handle.includes("n")) { y += cy - sy; height -= cy - sy; }
  if (handle.includes("s")) height += cy - sy;
  if (width < 0.01) { if (handle.includes("w")) x -= 0.01 - width; width = 0.01; }
  if (height < 0.01) { if (handle.includes("n")) y -= 0.01 - height; height = 0.01; }
  return clampRect([x, y, width, height]);
}

export function cropRectFromKeyboard(rect, key, resize = false) {
  if (!rect || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return rect;
  const step = resize ? 0.02 : 0.005;
  const dx = key === "ArrowLeft" ? -step : key === "ArrowRight" ? step : 0;
  const dy = key === "ArrowUp" ? -step : key === "ArrowDown" ? step : 0;
  return resize
    ? cropRectFromGesture(rect, [0, 0], [dx, dy], "resize", dx ? "e" : "s")
    : cropRectFromGesture(rect, [0, 0], [dx, dy], "move");
}

export function reconcileUnifiedSelection(selectedId, results) {
  if (results.some((result) => result.id === selectedId)) return selectedId;
  return results[0]?.id ?? null;
}

export function libraryResultIdentity(result) {
  const source = result?.provenance ?? {};
  return JSON.stringify([
    result?.id ?? null, source.documentId ?? null, source.pageNumber ?? null,
    source.itemId ?? result?.metadata?.itemNumber ?? null, source.sha256 ?? null,
    source.sourceKind ?? null, source.locator ?? null,
  ]);
}

export async function resolveLibraryPreviewResult(result, resolveResult, isCurrent) {
  try {
    const resolved = await resolveResult(result);
    return isCurrent() ? { status: "resolved", result: resolved } : { status: "stale" };
  } catch (error) {
    return isCurrent() ? { status: "failed", error } : { status: "stale" };
  }
}

function loadSourceState(storage) {
  try {
    const parsed = JSON.parse(storage.getItem(SOURCE_STORAGE_KEY) || "null");
    if (Array.isArray(parsed)) return { enabled: new Set(parsed.filter((value) => typeof value === "string")), excludedGroups: new Set() };
    if (parsed && Array.isArray(parsed.enabled)) return {
      enabled: new Set(parsed.enabled.filter((value) => typeof value === "string")),
      excludedGroups: new Set((parsed.excludedGroups || []).filter((value) => typeof value === "string")),
      known: Array.isArray(parsed.known) ? new Set(parsed.known.filter((value) => typeof value === "string")) : null,
    };
  } catch {}
  return { enabled: null, excludedGroups: new Set() };
}

// 11-09: 이미 본 자료(known)도 함께 저장한다 — 라이브러리를 처음 그릴 때 이미 들어와 있던 새 자료(미리 불러 둔 학평)를
// 「사용자가 끈 자료」와 가를 수 있게. 전에는 처음 그릴 때 새 자료를 꺼진 채로 두어 학평 결과가 통째로 빠졌다.
function saveEnabledSources(storage, sourceIds, excludedGroups, known = null) {
  storage.setItem(SOURCE_STORAGE_KEY, JSON.stringify({ enabled: [...sourceIds], excludedGroups: [...excludedGroups], ...(known ? { known: [...known] } : {}) }));
}

function loadExpandedSources(storage) {
  try {
    const parsed = JSON.parse(storage.getItem(TREE_STORAGE_KEY) || "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : []);
  } catch { return new Set(); }
}

export function includeNewLibrarySources(enabled, known, sources, excludedGroups = new Set()) {
  const parents = new Map(sources.map((source) => [source.id, source.parentId ?? null]));
  const hasExcludedAncestor = (source) => {
    const visited = new Set();
    let parentId = source.parentId ?? null;
    while (parentId && !visited.has(parentId)) {
      if (excludedGroups.has(parentId)) return true;
      visited.add(parentId);
      parentId = parents.get(parentId) ?? null;
    }
    return false;
  };
  for (const source of sources) {
    if (!["group", "category", "folder"].includes(source.kind) && !known.has(source.id) && !hasExcludedAncestor(source)) enabled.add(source.id);
  }
  return enabled;
}

export function visibleLibraryName(value) {
  return String(value ?? "").replace(/\.(?:pdf|png|jpe?g|webp|gif|svg|bmp|tiff?|heic|avif)(?=\s|·|$)/giu, "");
}

export function shouldShowResultTypeBadge(activeTypes, kind) {
  void activeTypes;
  void kind;
  return false;
}

export function commitAcceptedCropSession({ acceptedAssets, acceptedCrops, documentId, pageNumber }) {
  for (const [id, entry] of acceptedAssets) {
    if (entry.result.provenance?.documentId !== documentId || entry.result.provenance?.pageNumber !== pageNumber) continue;
    acceptedAssets.delete(id);
  }
  for (const entry of acceptedCrops) {
    acceptedAssets.set(entry.result.id, entry);
  }
}

function labelForKind(kind) {
  return ({ crop: "문항", image: "이미지", page: "PDF", pdf: "PDF" })[kind] || "자료";
}

export function isExampleLibraryResult(result) {
  return result?.presentation?.kind === "example"
    || result?.metadata?.isExample === true
    || result?.provenance?.sourceKind === "fixture";
}

function resultImage(result, materialized) {
  return materialized?.dataUrl || materialized?.dataUri || materialized?.src || materialized?.url
    || result.preview?.dataUrl || result.preview?.src || result.preview?.url || (typeof result.preview === "string" ? result.preview : "");
}

export function unifiedLibrarySourceMetadata(result, asset = {}) {
  const provenance = result?.provenance ?? {};
  const source = asset?.source ?? {};
  const examMetadata = result?.metadata && typeof result.metadata === "object" && result.metadata.documentCode ? result.metadata : {};
  const metadata = {
    provider: provenance.provider,
    documentId: source.documentId ?? provenance.documentId,
    documentTitle: source.documentTitle ?? provenance.documentTitle,
    documentHash: source.documentHash ?? provenance.documentHash,
    title: source.title ?? provenance.title ?? result?.title,
    pageNumber: source.pageNumber ?? provenance.pageNumber,
    rect: source.rect ?? provenance.rect,
    fullPageFallback: source.fullPageFallback ?? provenance.fullPageFallback,
    locator: source.locator ?? provenance.locator,
    displayName: source.displayName ?? provenance.displayName,
    sha256: source.sha256 ?? provenance.sha256,
    sourceKind: source.kind ?? source.sourceKind ?? provenance.sourceKind,
    itemId: source.itemId ?? provenance.itemId,
    fileName: source.fileName ?? provenance.fileName,
    sourceUrl: source.sourceUrl ?? provenance.sourceUrl,
    license: source.license ?? provenance.license,
    // 12-14: 기출 문서의 시험 코드·학년도·시행 월을 함께 담는다 — 제목이 「물리1 25년 6평 3번」처럼 줄여져도
    // AI 변환이 기출 길로 가게(ai-settings-panel.js sourceImageKind). 교과서·기타 문서에는 이 값이 없다.
    documentCode: examMetadata.documentCode,
    itemCode: examMetadata.itemCode,
    academicYear: examMetadata.academicYear,
    administration: examMetadata.administration,
    category: source.category ?? provenance.category ?? result?.metadata?.category,
  };
  if (Array.isArray(metadata.rect)) metadata.rect = [...metadata.rect];
  return Object.fromEntries(Object.entries(metadata).filter(([, value]) => value != null));
}

export function unifiedLibraryTransfer(result, materialized) {
  const data = resultImage(result, materialized);
  return {
    dataUrl: data,
    src: data,
    name: result?.title || "라이브러리 이미지",
    sourceKind: "unified-library",
    source: unifiedLibrarySourceMetadata(result, materialized),
  };
}

// 1.7.3(사용자 결정 12-01): 5E 클립보드 항목에 담아 둘 문서 출처 — AI 작업으로 넘기던 참고 그림과 같은 모양({sourceKind, source}).
export function unifiedLibraryClipOrigin(result, materialized) {
  return { sourceKind: "unified-library", source: unifiedLibrarySourceMetadata(result, materialized) };
}

function materializedReference(result, materialized) {
  return unifiedLibraryTransfer(result, materialized);
}

export function isAiRasterDataUrl(value) {
  return /^data:image\/(?:png|jpeg|webp);/i.test(String(value || ""));
}

async function rasterizeReference(reference) {
  if (isAiRasterDataUrl(reference.dataUrl)) return reference;
  const image = new Image();
  image.decoding = "async";
  image.src = reference.dataUrl;
  await image.decode();
  const longest = Math.max(image.naturalWidth, image.naturalHeight, 1);
  const scale = Math.min(1, 2048 / longest);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext("2d", { alpha: false }).drawImage(image, 0, 0, canvas.width, canvas.height);
  let dataUrl; try { dataUrl = canvas.toDataURL("image/png"); } finally { canvas.width = 0; canvas.height = 0; }// PNG를 뽑은 뒤 화소 버퍼를 바로 놓는다
  return { ...reference, dataUrl, src: dataUrl };
}

function clampRect(rect) {
  const [rawX = 0, rawY = 0, rawW = 1, rawH = 1] = rect || [];
  const numericX = Number(rawX);
  const numericY = Number(rawY);
  const numericWidth = Number(rawW);
  const numericHeight = Number(rawH);
  const width = Math.max(0.01, Math.min(1, Number.isFinite(numericWidth) ? numericWidth : 1));
  const height = Math.max(0.01, Math.min(1, Number.isFinite(numericHeight) ? numericHeight : 1));
  const x = Math.max(0, Math.min(1 - width, Number.isFinite(numericX) ? numericX : 0));
  const y = Math.max(0, Math.min(1 - height, Number.isFinite(numericY) ? numericY : 0));
  return [
    x, y, width, height,
  ];
}

function resultSourceText(result) {
  const source = result.provenance || {};
  const page = source.pageNumber ? ` · ${source.pageNumber}쪽` : "";
  return visibleLibraryName(result.subtitle || `${result.sourceLabel || "라이브러리"}${page}`);
}

function buildShell() {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay unified-library-overlay";
  overlay.hidden = true;
  overlay.innerHTML = `
    <section class="unilib" role="dialog" aria-modal="true" aria-labelledby="unilib-title">
      <header class="unilib-header">
        <div class="unilib-brand"><button type="button" class="unilib-icon-button unilib-header-panel-toggle" data-unilib-folders-open aria-expanded="true" aria-label="검색 위치 열기">${ICONS.panelLeft}</button><h2 id="unilib-title"><span class="unilib-title-name">library</span><span class="unilib-title-lite">라이브러리</span></h2><span data-unilib-location-summary hidden>검색 위치</span></div>
        <div class="unilib-search-row library-search-row">
              <label class="unilib-search library-search">${ICONS.search}<span class="unilib-chips" data-unilib-chips role="list" aria-label="검색 낱말"></span><input data-unilib-query-draft type="search" autocomplete="off" spellcheck="false" aria-label="라이브러리 통합 검색 — 낱말을 치고 Enter" placeholder="낱말을 치고 Enter" title="문항 코드, PDF 본문, 이미지 파일명 · Enter로 검색, 배지가 여러 개면 모두 들어간 것만"><input data-unilib-query type="hidden"><kbd class="unilib-enter-hint" data-unilib-enter-hint hidden aria-hidden="true">Enter ↵</kbd></label>
              <strong class="unilib-result-count library-result-count" data-unilib-count>0개</strong>
              <details class="unilib-help library-help" data-unilib-help><summary aria-label="검색 도움말">?</summary><p>여러 단어는 같은 페이지에 모두 있는 자료를 찾습니다. 결과 종류는 하나씩 선택하며, 전체는 문항·이미지·PDF를 모두 포함합니다.</p></details>
              <button type="button" class="unilib-icon-button" data-pop-library title="별도 창으로 열기" aria-label="별도 창으로 열기">↗</button>
              <button type="button" class="unilib-image-only-toggle" data-unilib-image-only aria-pressed="false" aria-label="사진만 보기">${ICONS.kindImage}</button>
        </div>
        <button type="button" class="unilib-preview-toggle unilib-preview-reopen" data-unilib-preview-toggle aria-pressed="false" aria-label="미리보기 칸 펴기" title="미리보기 칸 펴기 (⌘\\)">${ICONS.panelRight}</button>
        <div class="unilib-header-actions">
          <span class="unilib-global-controls" data-unilib-global-controls></span><span class="unilib-header-sep" aria-hidden="true"></span>
          <button type="button" class="unilib-icon-button" data-unilib-close aria-label="라이브러리 닫기" title="닫기 (Esc)">${ICONS.close}</button>
        </div>
      </header>
      <div class="unilib-shell">
        <aside class="unilib-pane unilib-folders" aria-label="검색 위치">
          <div class="unilib-find-head" data-unilib-find-head><strong>찾기</strong><button type="button" class="unilib-icon-button unilib-find-toggle" data-unilib-find-toggle aria-expanded="true" aria-label="찾기 칸 접기" title="찾기 칸 접기">${ICONS.panelLeft}</button></div>
          <div class="unilib-conditions-head unilib-mobile-only"><button type="button" class="unilib-icon-button" data-unilib-folders-close aria-label="검색 위치 닫기">${ICONS.close}</button></div>
          <div class="unilib-rail" data-unilib-rail><button type="button" class="unilib-rail-button" data-unilib-fly="conditions" title="문항 검색 조건">${ICONS.conditions}<b data-unilib-rail-badge="conditions" hidden></b></button><button type="button" class="unilib-rail-button" data-unilib-fly="location" title="파일 위치">${ICONS.folder}<b data-unilib-rail-badge="location" hidden></b></button></div>
          <div class="unilib-folder-scroll"><div class="unilib-kinds" data-unilib-kinds></div><section class="unilib-box unilib-bm-box" data-unilib-bm-box aria-label="별표"></section>
          <section class="unilib-box unilib-cond-box" data-unilib-box="conditions"><div class="unilib-box-head"><button type="button" class="unilib-cond-toggle" data-unilib-cond-toggle aria-expanded="false"><span class="unilib-box-icon">${ICONS.conditions}</span><strong>문항 검색 조건</strong><span class="unilib-cond-value" data-unilib-cond-value>전체</span><span class="unilib-chevron" aria-hidden="true">›</span></button><button type="button" class="unilib-icon-button unilib-cond-reset" data-unilib-conditions-clear hidden title="조건을 모두 처음대로" aria-label="조건을 모두 처음대로">${ICONS.reset}</button></div><section class="unilib-conditions" data-unilib-conditions aria-label="문항 검색 조건" hidden></section></section>
          <section class="unilib-box unilib-loc-box" data-unilib-box="location"><div class="unilib-location-head"><span class="unilib-box-icon">${ICONS.folder}</span><h3>파일 위치</h3><details class="unilib-location-add"><summary aria-label="자료 위치 추가" title="내 구글 드라이브 공유 폴더나 이 컴퓨터의 폴더를 검색 위치에 더합니다">＋ 폴더 연결</summary><div class="unilib-location-add-menu"><button type="button" class="unilib-button unilib-drive-settings-open" data-unilib-drive-settings-open>Google Drive 연결</button><button type="button" class="unilib-button" data-unilib-local-folder-add hidden>내 컴퓨터 폴더 연결</button></div></details></div>
          <div class="unilib-folder-loading" data-unilib-folder-loading role="status" aria-live="polite" hidden><div class="unilib-folder-loading-copy"><span class="unilib-folder-loading-spinner" aria-hidden="true"></span><div><strong data-unilib-folder-loading-title>라이브러리 폴더를 불러오는 중</strong><span data-unilib-folder-loading-detail>자료 수에 따라 잠시 걸릴 수 있습니다.</span></div></div><div class="unilib-folder-skeleton" aria-hidden="true"><i></i><i></i><i></i></div></div><div class="unilib-provided-state" data-unilib-provided-status role="status" hidden><span data-unilib-provided-status-message></span><button type="button" class="unilib-button" data-unilib-provided-retry hidden>다시 시도</button></div><ul class="unilib-tree" data-unilib-tree></ul></section></div>
          <div class="unilib-find-resize" data-unilib-find-resize aria-hidden="true"></div>
          <div class="unilib-local-error-pop" data-unilib-local-error-pop hidden><strong>내 자료 폴더를 열 수 없어요</strong><p data-unilib-local-error-desc>폴더가 옮겨졌거나 이름이 바뀌었을 수 있어요.</p><div class="unilib-local-error-actions"><button type="button" class="unilib-button" data-unilib-local-error-retry>다시 시도</button><button type="button" class="unilib-button unilib-local-error-repick" data-unilib-local-error-repick>폴더 다시 고르기</button></div><details class="unilib-local-error-details" data-unilib-local-error-details><summary>자세히</summary><pre data-unilib-local-error-raw></pre></details></div>
        </aside>
        <section class="unilib-pane unilib-results" aria-label="라이브러리 검색 결과">
          <div class="unilib-search-tools library-toolbar">
            <div class="unilib-filter-row library-filter-row">
              <div class="unilib-tabs library-kind-toggle" role="group" aria-label="결과 종류">
                <button type="button" data-unilib-type="all" aria-pressed="true">전체</button>
                <button type="button" data-unilib-type="question" aria-pressed="false">문항</button>
                <button type="button" data-unilib-type="pdf" aria-pressed="false">PDF</button>
                <button type="button" data-unilib-type="image" aria-pressed="false">이미지</button>
              </div>
              <div class="unilib-grid-density" data-unilib-grid-density hidden></div>
              <div class="unilib-pdf-display library-scope-toggle" data-unilib-pdf-display hidden role="group" aria-label="PDF 표시 방식"><button type="button" data-unilib-pdf-mode="file" aria-pressed="false">파일</button><button type="button" data-unilib-pdf-mode="page" aria-pressed="true">페이지</button></div>
            </div>
            <div class="unilib-exam-filters" data-unilib-exam-filters hidden>
              <select data-unilib-filter="subject" aria-label="과목"><option value="">모든 과목</option><option value="p1">물리학Ⅰ</option><option value="p2">물리학Ⅱ</option><option value="c1">화학Ⅰ</option><option value="c2">화학Ⅱ</option><option value="b1">생명과학Ⅰ</option><option value="b2">생명과학Ⅱ</option><option value="e1">지구과학Ⅰ</option><option value="e2">지구과학Ⅱ</option></select>
              <span class="unilib-year-range" aria-label="학년도 범위"><select data-unilib-year-start aria-label="시작 학년도"><option value="">시작</option></select><span>–</span><select data-unilib-year-end aria-label="끝 학년도"><option value="">끝</option></select></span>
              <select data-unilib-filter="administration" aria-label="시험"><option value="">모든 시험</option><option value="03">3월 학평</option><option value="04">4월 학평</option><option value="05">5월 학평</option><option value="06">6월 모의평가</option><option value="07">7월 학평</option><option value="09">9월 모의평가</option><option value="10">10월 학평</option><option value="11">수능</option></select>
            </div>
          </div>
          <div class="unilib-result-scroll"><div class="unilib-result-state" data-unilib-result-state role="status" aria-live="polite" hidden><span data-unilib-result-state-message></span><button type="button" class="unilib-button" data-unilib-result-retry hidden>다시 시도</button></div><ul class="unilib-result-list library-card-grid" data-unilib-results role="listbox"></ul></div>
          <section class="unilib-crop-tray" data-unilib-crop-tray hidden aria-label="크롭된 이미지">
            <header><span class="unilib-crop-tray-icon" aria-hidden="true">${ICONS.file}</span><strong>크롭된 이미지</strong><span class="unilib-crop-tray-count" data-unilib-crop-tray-count>0개</span><span class="unilib-crop-tray-miniatures" data-unilib-crop-tray-miniatures aria-hidden="true"></span><button type="button" class="unilib-button unilib-crop-tray-clear" data-unilib-crop-tray-clear>모두 비우기</button><button type="button" class="unilib-button" data-unilib-crop-tray-toggle aria-expanded="false">펼쳐보기</button></header>
            <div class="unilib-crop-tray-body"><div class="unilib-crop-tray-gallery" data-unilib-crop-tray-gallery></div></div>
          </section>
        </section>
        <aside class="unilib-pane unilib-preview library-reader" data-unilib-preview aria-label="선택 자료 미리보기">
          <div class="unilib-pane-head unilib-preview-heading"><div class="unilib-preview-heading-main"><h3 data-unilib-preview-title>미리보기</h3><p data-unilib-preview-kind>자료를 선택하세요</p><span class="unilib-example-note" data-unilib-preview-example hidden>목업 · 예시 자료</span></div><button type="button" class="unilib-preview-star" data-unilib-preview-star hidden aria-pressed="false" title="별표 (S)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg><span>별표</span></button><button type="button" class="unilib-answer-toggle" data-unilib-answers hidden aria-pressed="true" title="정답 선지 형광펜 보이기/숨기기 — 화면 표시만">정답</button><button type="button" class="unilib-preview-toggle" data-unilib-preview-toggle aria-pressed="true" aria-label="미리보기 칸 접기" title="미리보기 칸 접기 (⌘\\)">${ICONS.panelRight}</button></div>
          <div class="unilib-preview-scroll library-reader-main"><div class="unilib-representations" data-unilib-representations hidden role="group" aria-label="문항 표시 범위"></div><nav class="unilib-match-nav" data-unilib-match-nav hidden aria-label="PDF 일치 페이지"><button type="button" data-unilib-match-prev aria-label="이전 일치" title="이전 일치">‹</button><output data-unilib-match-position></output><button type="button" data-unilib-match-next aria-label="다음 일치" title="다음 일치">›</button></nav><details class="unilib-highlight-legend" data-unilib-highlight-legend hidden><summary>검색어 강조</summary><ul></ul></details><div class="unilib-stage library-reader-preview" data-unilib-stage><span>검색 결과를 선택하세요.</span></div><div class="unilib-match-context" data-unilib-match-context hidden></div><div class="unilib-part-options" data-unilib-part-options hidden></div></div>
          <div class="unilib-preview-foot library-reader-actions"><div class="unilib-source" hidden>${ICONS.file}<div class="unilib-source-inline"><strong data-unilib-source-name>—</strong><span data-unilib-source-meta>—</span></div><div class="unilib-source-actions" hidden><button type="button" data-unilib-source-open hidden>원문 페이지</button><button type="button" data-unilib-source-download hidden>컴퓨터에 저장</button></div></div><p data-unilib-ai-help hidden></p><div class="unilib-actions"><button type="button" class="unilib-button" data-unilib-adjust hidden>PDF에서 자르기<kbd class="unilib-kbd ui-kbd-hint" data-unilib-enter-hint>↩</kbd></button><button type="button" data-unilib-insert hidden disabled>캔버스에 삽입</button><button type="button" class="unilib-button" data-unilib-quote hidden title="지금 보는 문항을 대화에 인용합니다">인용하기</button><button type="button" class="unilib-button" data-unilib-clip disabled title="고른 그림을 맥 클립보드와 5E 클립보드에 함께 넣습니다 (⌘C)">클립보드에 복사<kbd class="unilib-kbd ui-kbd-hint">⌘C</kbd></button><button type="button" class="unilib-button" data-unilib-ai disabled>AI 이미지/그래프</button><button type="button" class="unilib-button" data-unilib-here hidden disabled title="고른 그림을 이 문항의 그림 칸에 넣습니다 (↩)"><span data-unilib-here-label>이 문항에 넣기</span><kbd class="unilib-kbd">↩</kbd></button><button type="button" class="unilib-button unilib-whole" data-unilib-whole hidden title="이 시험지의 모든 문항을 원래 번호 순서대로 5E_exam 새 시험지로 바꿉니다">시험지 통째로 변환</button><div class="unilib-whole-confirm" data-unilib-whole-confirm role="group" aria-label="시험지 통째로 변환 확인" hidden></div></div></div>
        </aside>
        <button class="unilib-scrim" data-unilib-scrim type="button" aria-label="열린 패널 닫기"></button>
      </div>
      <div class="unilib-crop-backdrop" data-unilib-crop-backdrop aria-hidden="true"></div><div class="unilib-crop library-reader--expanded" data-unilib-crop hidden role="dialog" aria-modal="true" aria-labelledby="unilib-crop-title"><header><strong id="unilib-crop-title">여러 영역 자르기</strong><div class="unilib-crop-view-controls"><span class="unilib-crop-page-controls" data-unilib-crop-page-controls hidden><button type="button" class="unilib-button" data-unilib-crop-page-prev aria-label="이전 쪽">‹</button><output data-unilib-crop-page aria-label="현재 PDF 쪽"></output><button type="button" class="unilib-button" data-unilib-crop-page-next aria-label="다음 쪽">›</button></span><button type="button" class="unilib-button" data-unilib-crop-zoom-out aria-label="축소">−</button><output data-unilib-crop-zoom aria-label="확대 비율">100%</output><button type="button" class="unilib-button" data-unilib-crop-zoom-in aria-label="확대">＋</button><button type="button" class="unilib-button" data-unilib-crop-fit title="쪽 전체가 보이게 맞추기">쪽 맞춤</button></div><button type="button" class="unilib-icon-button unilib-crop-close" data-unilib-crop-cancel aria-label="자르기 창 닫기" title="닫기 (Esc)">${ICONS.close}</button></header><div class="unilib-crop-workspace library-reader-main"><div class="unilib-crop-stage-shell"><div class="unilib-crop-stage library-reader-preview" data-unilib-crop-stage tabindex="0" aria-label="PDF 페이지에서 자를 영역 선택 · 끌어서 영역 만들기(키보드는 Enter), 손잡이·방향키로 고치기, Enter로 넣기, Esc로 영역 버리기"><div class="unilib-crop-canvas" data-unilib-crop-canvas><img data-unilib-crop-image draggable="false" alt="자를 원문 PDF 페이지"></div></div><div class="unilib-crop-load-state" data-unilib-crop-load-state role="status" hidden><span class="unilib-crop-spinner" aria-hidden="true"></span><span data-unilib-crop-load-message>PDF 페이지를 불러오는 중입니다…</span><button type="button" class="unilib-button" data-unilib-crop-retry hidden>다시 시도</button></div><div class="unilib-crop-quality" data-unilib-crop-quality role="status" aria-live="polite" hidden><span class="unilib-crop-quality-spinner" aria-hidden="true"></span><span data-unilib-crop-quality-message>고해상도 원본 준비 중…</span><button type="button" class="unilib-button" data-unilib-crop-quality-retry hidden>다시 시도</button></div></div></div></div>
      <div class="unilib-dialog-backdrop" data-unilib-drive-settings hidden><section class="unilib-dialog" role="dialog" aria-modal="true" aria-labelledby="unilib-drive-settings-title"><header><h3 id="unilib-drive-settings-title">Drive 자료 연결</h3><button type="button" class="unilib-icon-button" data-unilib-drive-settings-close aria-label="Drive 자료 연결 닫기">${ICONS.close}</button></header><div data-unilib-folder-manager><p class="unilib-folder-guidance">공개 읽기 전용 폴더를 연결하면 파일 목록과 검색 색인을 먼저 읽고, PDF 원문은 필요할 때만 가져옵니다.</p><div data-unilib-drive-settings-body></div></div></section></div>
      <div class="unilib-dialog-backdrop" data-unilib-local-install hidden><section class="unilib-dialog unilib-local-install-dialog" role="dialog" aria-modal="true" aria-labelledby="unilib-local-install-title"><header><h3 id="unilib-local-install-title" tabindex="-1">설치형 5E에서 폴더 연결하기</h3><button type="button" class="unilib-icon-button" data-unilib-local-install-close aria-label="설치 안내 닫기">${ICONS.close}</button></header><div class="unilib-local-install-body"><p>내 컴퓨터의 폴더를 연결하려면 설치형 5E가 필요합니다.</p><a class="unilib-local-install-download ai-action-motion" data-ai-orbit="true" href="${DESKTOP_RELEASE_URL}" target="_blank" rel="noopener noreferrer"><span class="ai-action-motion-label">설치형 다운로드</span></a></div></section></div>
      <p class="unilib-status" data-unilib-status role="status" aria-live="polite" hidden></p>
    </section>`;
  document.body.append(overlay);
  return overlay;
}

function createPartOptions(host, onChange) {
  const state = { mode: "original", level: "L2", fill: "none", targetMm: 45, lineMm: 0.35, tiny: 0.035, dropLine: true };
  host.innerHTML = `<fieldset><legend>이미지 처리</legend><div class="unilib-option-row"><button type="button" data-mode="original" aria-pressed="true">원본</button><button type="button" data-mode="lineart" aria-pressed="false">선화</button></div><label>선화 단계<select data-part-level><option value="L0">전부</option><option value="L1">세밀</option><option value="L2" selected>표준</option><option value="L3">단순</option></select></label><label>채우기<select data-part-fill><option value="none">채우기 없음</option><option value="white">흰 채우기</option></select></label><details><summary>고급 설정</summary><label>작은 조각 정리<input data-part-tiny type="range" min="0" max="120" value="35"></label><label>선 굵기<input data-part-line type="range" min="20" max="60" value="35"></label><label>넣는 폭<input data-part-width type="range" min="20" max="90" value="45"></label><label><input data-part-drop type="checkbox" checked> 지시선·글자 제거</label></details></fieldset>`;
  const emit = () => onChange({ ...state });
  host.addEventListener("click", (event) => {
    const button = event.target.closest("[data-mode]");
    if (!button) return;
    state.mode = button.dataset.mode;
    host.querySelectorAll("[data-mode]").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
    emit();
  });
  host.addEventListener("change", () => {
    state.level = host.querySelector("[data-part-level]").value;
    state.fill = host.querySelector("[data-part-fill]").value;
    state.tiny = Number(host.querySelector("[data-part-tiny]").value) / 1000;
    state.lineMm = Number(host.querySelector("[data-part-line]").value) / 100;
    state.targetMm = Number(host.querySelector("[data-part-width]").value);
    state.dropLine = host.querySelector("[data-part-drop]").checked;
    emit();
  });
  return () => ({ ...state });
}

const SEND_ICONS = {
  hwp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h10v17H7zM9.5 8h5M9.5 11h5M9.5 14h3"/></svg>',
  exampool: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v16H4zM8 9h8M8 13h8M8 17h5"/></svg>',
};
const MAX_RESTORED_CARDS = 600;
const LIBRARY_IDLE_RELEASE_MS = 60_000;
const RESULT_SECTIONS = Object.freeze([
  ["question", "문항", (result) => result.kind === "crop", 6],
  ["pdf", "PDF 쪽", (result) => result.kind === "pdf" || result.kind === "page", 3],
  ["image", "이미지", (result) => result.kind === "image", 6],
]);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/gu, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const escapeAttr = escapeHtml;
const LIBRARY_SUBJECTS = Object.freeze([["p1", "물리Ⅰ", "물리학Ⅰ"], ["p2", "물리Ⅱ", "물리학Ⅱ"], ["c1", "화학Ⅰ", "화학Ⅰ"], ["c2", "화학Ⅱ", "화학Ⅱ"],
  ["b1", "생명Ⅰ", "생명과학Ⅰ"], ["b2", "생명Ⅱ", "생명과학Ⅱ"], ["e1", "지구Ⅰ", "지구과학Ⅰ"], ["e2", "지구Ⅱ", "지구과학Ⅱ"]]);
const LIBRARY_ROOT_GROUPS = Object.freeze([["provided", "5E 제공", "공용"], ["drive", "내 구글 드라이브", "공유 폴더"],
  ["local", "내 자료", "연결한 폴더"]]);
const GROUP_ICONS = Object.freeze({ provided: ICONS.provided, drive: ICONS.cloud, local: ICONS.laptop });
const KIND_ICONS = Object.freeze({ all: ICONS.kindAll, question: ICONS.kindQuestion, pdf: ICONS.kindPdf, image: ICONS.kindImage });
// 최신순(검색어가 없을 때 저절로, 12-11 A5): 기출은 학년도·시험 순(provider와 같은 비교), 그 밖의 자료는 원래 순서 그대로 뒤에.
function compareRecent(left, right) {
  const a = left.metadata?.academicYear, b = right.metadata?.academicYear;
  if (!Number.isInteger(a) || !Number.isInteger(b)) return Number(Number.isInteger(b)) - Number(Number.isInteger(a));
  return compareExamResults(left, right);
}
const PROVIDED_ROOT_LABELS = /^(5E 공유 자료|학력평가|과학 부품)/u;
function libraryRootGroup(source) {
  if (source.origin === "local") return "local";
  return source.providedPack === true || PROVIDED_ROOT_LABELS.test(String(source.label ?? "")) ? "provided" : "drive";
}
// 11-05 시안 v13: 기출 문항 별표는 5E_exam과 같은 저장 칸을 쓴다(assets/exampool/sheet/card-shared.js의 store와 같은 이름).
const EXAM_STORE_PREFIX = `${/^\/preview(?:\/|$)/u.test(globalThis.location?.pathname || "") ? "5e.preview:" : ""}exampool-card:`;
export function examStars() {
  try { return JSON.parse(globalThis.localStorage?.getItem(`${EXAM_STORE_PREFIX}stars`) || "null") || {}; } catch { return {}; }
}
export function setExamStar(pastId, on) {
  const stars = examStars(), key = `past:${pastId}`;
  if (on) stars[key] = Date.now(); else delete stars[key];
  try { globalThis.localStorage?.setItem(`${EXAM_STORE_PREFIX}stars`, JSON.stringify(stars)); } catch { return false; }
  return true;
}
// 라이브러리 기출 문항 → exam 기출 id(「p1_2027_06.pdf」 13번 → 「p1_2027_06_13」). 평가원 기출 시험지 파일이 아니면 null.
export function pastQuestionId(result) {
  if (result?.kind !== "crop" || result.cropType !== "question") return null;
  const file = String(result.provenance?.displayName || result.provenance?.locator || "").split(/[\\/]/u).pop();
  const match = /^([a-z]\d?_\d{4}_\d{2})\.pdf$/iu.exec(file), no = Number(result.metadata?.itemNumber);
  // exam 기출 목록은 평가원(6·9월 모의평가, 11월 수능)만 있다 — 학평에는 별표를 달지 않는다(exam에서 안 보이므로).
  if (!match || !/_(06|09|11)$/u.test(match[1])) return null;
  return Number.isInteger(no) && no > 0 ? `${match[1]}_${String(no).padStart(2, "0")}` : null;
}
// 11-20 시안 「시험지 통째로 변환」: PDF 이름(「p1_2026_11.pdf」)으로 평가원·학평 시험지인지, 5E_exam에서 쓸 시험 이름을 정한다.
// 이름은 5E_exam 기출 목록의 문항 제목(「2026학년도 수능 물리학Ⅰ 1번」)에서 번호를 뺀 것과 같다. 시험지가 아니면 null.
const WHOLE_MONTHS = Object.freeze({ "03": "3월 학평", "04": "4월 학평", "05": "5월 학평", "06": "6월 모평", "07": "7월 학평", "09": "9월 모평", "10": "10월 학평", "11": "수능" });
export function wholeExamOf(name) {
  const match = /(?:^|[\\/|:\s])([pcbe][12])_(\d{4})_(\d{2})(?:\.pdf)?$/iu.exec(String(name ?? "").trim());
  if (!match) return null;
  const subject = match[1].toLowerCase(), label = WHOLE_MONTHS[match[3]], subjectName = LIBRARY_SUBJECTS.find(([code]) => code === subject)?.[2];
  if (!label || !subjectName) return null;
  return Object.freeze({ code: `${subject}_${match[2]}_${match[3]}`, subject, kice: ["06", "09", "11"].includes(match[3]), title: `${match[2]}학년도 ${label} ${subjectName}` });
}
// 변환 예상 시간(확인 줄의 「약 n초」): 미리 바꿔 둔 평가원 문항은 문항당 0.5초쯤, 그림으로만 넣으면 문항당 0.2초쯤.
export const wholeEstimateSeconds = (count, kice) => Math.max(3, Math.round(count * (kice ? 0.5 : 0.2)));
function paintStar(button, on) {
  button.classList.toggle("is-on", on);
  button.setAttribute("aria-pressed", String(on));
  button.title = on ? "별표 빼기 (S)" : button.dataset.unilibStar ? "별표 (S) — 왼쪽 「★ 별표」와 5E_exam 「★ 별표만」에 나옵니다" : "별표 (S) — 왼쪽 「★ 별표」에 모입니다";
  button.setAttribute("aria-label", on ? "별표 빼기" : "별표");
}

export function createUnifiedLibraryUi({ getProvider, prepareSearch, insertMaterialized, sendTo, openAi, openIndependentReferences, openGraph, pdfUi, pdfDetailsElement, onImportedImages, onDesktopSnapshot, desktopLibrary = globalThis.fiveEDesktop?.pdfLibrary, storage = channelStorage, initialSearchReadiness = "ready" }) {
  const overlay = buildShell();
  // 자르기 창·크롭 모음이 열렸는지를 overlay 속성으로 옮겨 둔다. CSS가 :has(...:not([hidden]))로 보면, 목록 안의 그림 칸이
  // hidden을 바꿀 때마다 overlay 전체 스타일을 다시 계산해 스크롤이 끊긴다(바쁜 컴퓨터에서 스크롤 프레임 대부분 50ms 초과).
  {
    const tray = overlay.querySelector("[data-unilib-crop-tray]"), crop = overlay.querySelector("[data-unilib-crop]");
    const mirror = () => {
      const set = (k, on) => { if ((overlay.dataset[k] === "true") !== on) overlay.dataset[k] = String(on); };
      set("cropTrayOpen", !!tray && !tray.hidden); set("cropTrayExpanded", !!tray && tray.classList.contains("is-expanded")); set("cropOpen", !!crop && !crop.hidden);
    };
    const watch = new MutationObserver(mirror);
    for (const node of [tray, crop]) if (node) watch.observe(node, { attributes: true, attributeFilter: ["hidden", "class"] });
    mirror();
  }
  // 11-07 「정답 표시」 켜기/끄기(exam 기출 보기와 같은 값). 끄면 형광펜만 숨긴다.
  {
    const apply = (on) => { overlay.dataset.answersOff = String(!on); overlay.querySelector("[data-unilib-answers]")?.setAttribute("aria-pressed", String(on)); };
    apply(answersShown()); onAnswersShown(apply);
    overlay.querySelector("[data-unilib-answers]")?.addEventListener("click", () => { setAnswersShown(!answersShown()); apply(answersShown()); });
  }
  const root = overlay.querySelector(".unilib");
  overlay.querySelector('.unilib-folder-loading-spinner').replaceWith(createLoadingDots());
  const resultDots = createLoadingDots();
  overlay.querySelector('[data-unilib-result-state]').prepend(resultDots);
  const motion = createModalSurfaceMotion({overlay,surface:root,springFrequency:48,animateSurface:false});
  {
    const button=document.createElement('button');button.type='button';button.className='unilib-button';
    button.setAttribute('data-unilib-graph','');button.disabled=true;button.textContent='그래프';
    overlay.querySelector('[data-unilib-ai]').after(button);
  }
  const help = overlay.querySelector("[data-unilib-help]");
  const tree = overlay.querySelector("[data-unilib-tree]");
  const localFolderAdd = overlay.querySelector("[data-unilib-local-folder-add]");
  const locationAdd = overlay.querySelector(".unilib-location-add");
  const localInstall = overlay.querySelector("[data-unilib-local-install]");
  document.addEventListener("pointerdown", (event) => {
    if (help.open && !help.contains(event.target)) help.open = false;
  }, true);
  localFolderAdd.hidden = false;
  localFolderAdd.addEventListener("click", async () => {
    if (!desktopLibrary?.pickFolder) {
      localFolderAdd.closest("details").open = false;
      openLocalInstall(localFolderAdd);
      return;
    }
    localFolderAdd.disabled = true;
    try {
      const connection = await desktopLibrary.pickFolder();
      if (!connection?.connectionId) return;
      if (localGroupOff()) { localGroup = { on: true, remembered: {} }; saveLocalGroup(); }
      openSourceGroups.add("local");
      await refreshDesktopSources(true);
      await runSearch();
      localFolderAdd.closest("details").open = false;
    } catch (error) {
      setStatus(`내 자료 폴더 연결 실패: ${error instanceof Error ? error.message : error}`, true);
    } finally {
      localFolderAdd.disabled = false;
    }
  });
  const list = overlay.querySelector("[data-unilib-results]");
  const libraryLoading = createLibraryLoading({ header: overlay.querySelector('.unilib-header'), grid: overlay.querySelector('.unilib-result-scroll') });
  // 12-07(1.7.3 배지 검색, 시안 2026-12-07_PDF느림/배지시안): 보이는 칸(draft)에 치고 Enter → 배지. 검색은 그때만.
  // 숨은 query 칸에는 배지를 이은 검색어만 담는다 — 검색·형광·글자 강조는 예전처럼 query.value를 읽는다.
  const query = overlay.querySelector("[data-unilib-query]");
  const draft = overlay.querySelector("[data-unilib-query-draft]");
  const chipHost = overlay.querySelector("[data-unilib-chips]");
  const stage = overlay.querySelector("[data-unilib-stage]");
  const partOptionsHost = overlay.querySelector("[data-unilib-part-options]");
  const driveSettings = overlay.querySelector("[data-unilib-drive-settings]");
  const driveSettingsBody = overlay.querySelector("[data-unilib-drive-settings-body]");
  const driveHost = pdfUi?.getDriveHost?.();
  if (driveHost) driveSettingsBody.append(driveHost);
  const getPartOptions = createPartOptions(partOptionsHost, () => void renderPreview());
  const previewCache = new Map();
  const thumbnailCache = createBoundedPageCache(64);
  const figurePreviewCache = createBoundedPageCache(32);
  const continuousPageCache = createBoundedPageCache();
  // 12-01: 연속 PDF 보기에서 아직 만드는 중인 쪽 — 그 쪽을 기다리는 칸이 모두 화면 창에서 빠지면 렌더를 취소한다.
  const continuousLoads = new Map();// cacheKey → { controller, pending, waiters }
  let results = [];
  let selectedId = null;
  const acceptedAssets = new Map();
  // 1.7.3: 라이브러리를 어디서 열었는지(libraryOpener) — "image" | "exam" | "hwp" | "consumer"(AI 작업실·그래프의 그림 고르기).
  let opener = "image";
  let activeTypes = [...LIBRARY_TYPES];
  // 11-12 별표(북마크): bookmarkView가 있으면 결과 칸은 별표한 것만(검색어·종류·조건과 상관없이, 별표한 순).
  let bookmarkView = null;
  let bookmarkCache = loadBookmarks();
  // 별표에 자료가 어디서 왔는지(provided·local)를 남겨 「꺼 둔 로컬 폴더에 있음」을 알린다.
  function sourceOriginOf(result) {
    return sourceOriginById.get(result?.sourceId) || sourceOriginById.get(result?.fileSourceId) || null;
  }
  function toggleResultBookmark(result, on, anchor = null) {
    if (!result) return;
    const pastId = pastQuestionId(result);
    const origin = sourceOriginOf(result);
    const saved = toggleBookmark(result, { on, ...(origin ? { origin } : {}) });
    if (!saved.ok) { setStatus("별표를 저장하지 못했습니다. 저장 공간을 확인하세요.", true); return; }
    if (pastId) setExamStar(pastId, saved.on);
    const level = BOOKMARK_LEVELS[bookmarkLevel(result)]?.label || "";
    setStatus(saved.on ? `${level} 단위로 별표했습니다 · 왼쪽 「★ 별표」${pastId ? "와 5E_exam 「★ 별표만」" : ""}에 모입니다` : "별표를 뺐습니다");
    // 11-14(시안 review-1114 3번 S2): 별표를 켜면 작은 폴더 고르기가 바로 뜬다. 마지막에 고른 폴더가 골라져 있어 Enter면 같은 폴더.
    if (saved.on) openFolderPicker(`${bookmarkLevel(result)}:${result.id}`, anchor);
  }
  let folderPicker = null;
  function closeFolderPicker() { folderPicker?.remove(); folderPicker = null; }
  function openFolderPicker(key, anchor) {
    closeFolderPicker();
    const folders = loadFolders(), current = loadBookmarks().find((m) => m.key === key)?.folder || "", last = current || lastFolder();
    const box = document.createElement("div"); box.className = "unilib-folder-pick"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "별표 폴더 고르기");
    const row = (id, name) => `<button type="button" role="option" data-fold="${escapeAttr(id)}" aria-selected="${id === last}">${escapeHtml(name)}</button>`;
    box.innerHTML = `<p class="ufp-head">★ 별표 · 어느 폴더에?</p><div class="ufp-list" role="listbox">${folders.map((f) => row(f.id, f.name)).join("")}${row("", "분류 안 함")}</div>
      <form class="ufp-new"><input type="text" maxlength="40" placeholder="＋ 새 폴더 이름" aria-label="새 폴더 이름"></form>`;
    overlay.append(box); folderPicker = box;
    const r = (anchor || overlay.querySelector("[data-unilib-preview-star]"))?.getBoundingClientRect(), o = overlay.getBoundingClientRect();
    // F180·F184: 화면 크기(body zoom)가 100%가 아니면 화면 px와 CSS px가 다르다 — 재는 값은 zoom으로 나눠 CSS px로 넣고, 창 크기는 붙인 뒤 실제 높이로 잰다.
    const zoom = o.width / (overlay.offsetWidth || o.width || 1) || 1, boxW = box.offsetWidth * zoom, boxH = box.offsetHeight * zoom;
    const left = r ? Math.min(o.right - boxW - 12, Math.max(o.left + 8, r.left - 100)) : o.left + o.width / 2 - boxW / 2;
    const top = Math.max(o.top + 8, r ? Math.min(o.bottom - boxH - 8, r.bottom + 6) : o.top + 120);
    Object.assign(box.style, { left: `${Math.round((left - o.left) / zoom)}px`, top: `${Math.round((top - o.top) / zoom)}px` });
    const choose = (id) => { setBookmarkFolder(key, id); closeFolderPicker(); const f = loadFolders().find((x) => x.id === id); setStatus(`별표를 「${f ? f.name : "분류 안 함"}」에 넣었습니다`); };
    box.addEventListener("click", (e) => { const b = e.target.closest("[data-fold]"); if (b) choose(b.dataset.fold); });
    box.querySelector(".ufp-new").addEventListener("submit", (e) => { e.preventDefault(); const f = createFolder(e.target.querySelector("input").value); if (f) choose(f.id); });
    box.addEventListener("keydown", (e) => {
      e.stopPropagation();
      const opts = [...box.querySelectorAll("[data-fold]")], at = opts.indexOf(document.activeElement);
      if (e.key === "Escape") { e.preventDefault(); closeFolderPicker(); }
      else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !e.target.matches("input")) { e.preventDefault(); opts[(at + (e.key === "ArrowDown" ? 1 : opts.length - 1)) % opts.length]?.focus(); }
      else if (e.key === "Enter" && !e.target.matches("input") && !e.target.closest("[data-fold]")) { e.preventDefault(); choose(last); }
    });
    (box.querySelector('[aria-selected="true"]') || box.querySelector("[data-fold]"))?.focus();
  }
  overlay.addEventListener("pointerdown", (e) => { if (folderPicker && !e.target.closest(".unilib-folder-pick")) closeFolderPicker(); }, true);
  function syncBookmarkMarks() {
    bookmarkCache = loadBookmarks();
    list.querySelectorAll("[data-unilib-bm]").forEach((button) => {
      const result = results.find((item) => item.id === button.dataset.unilibBm);
      if (result) paintStar(button, isBookmarked(result, undefined, bookmarkCache));
    });
    const previewStar = overlay.querySelector("[data-unilib-preview-star]"), current = selectedResult();
    if (previewStar) {
      previewStar.hidden = !current;
      const on = Boolean(current && isBookmarked(current, undefined, bookmarkCache));
      previewStar.classList.toggle("is-on", on); previewStar.setAttribute("aria-pressed", String(on));
      const label = current ? BOOKMARK_LEVELS[bookmarkLevel(current)]?.label : "";
      previewStar.querySelector("span").textContent = on ? `${label} 별표됨` : `${label} 별표`;
      previewStar.title = on ? "별표 빼기 (S)" : `이 ${label}을(를) 별표 (S)`;
    }
    renderBookmarkBox();
  }
  // 왼쪽 「★ 별표」 상자(11-14 시안 review-1114 3번 S1 안 B): 폴더 줄(개수) + 최근 별표 3개 + 모두 보기.
  // 폴더를 누르면 그 폴더 별표만 결과 칸에, 두 번 누르면 이름 고치기. 별표 줄의 ×는 별표 빼기.
  function renderBookmarkBox() {
    const host = overlay.querySelector("[data-unilib-bm-box]");
    if (!host) return;
    const marks = bookmarkCache, shown = marks.slice(0, 3), { folders, loose } = folderCounts(marks, loadFolders());
    const localOff = readLocalGroup(storage).on === false;
    const chip = (level) => `<span class="unilib-bm-level is-${level}">${BOOKMARK_LEVELS[level]?.label || ""}</span>`;
    const on = (id) => bookmarkView && (bookmarkView.folder ?? null) === id;
    const folderRow = (id, name, count, editable) => `<li><button type="button" class="unilib-bm-folder${on(id) ? " is-on" : ""}" data-unilib-bm-folder="${escapeAttr(id ?? "*")}"${editable ? ` data-unilib-bm-rename="${escapeAttr(id)}" title="눌러서 이 폴더만 보기 · 두 번 눌러 이름 고치기"` : ' title="폴더에 넣지 않은 별표"'}><span class="unilib-bm-ficon" aria-hidden="true">▸</span><span class="unilib-bm-fname">${escapeHtml(name)}</span><span class="unilib-bm-fcount">${count}</span></button></li>`;
    host.innerHTML = `<div class="unilib-bm-head"${marks.length ? "" : ` title="${BOOKMARK_EMPTY_HINT}"`}><span class="unilib-bm-icon" aria-hidden="true">★</span><strong>별표</strong><span class="unilib-bm-count">${marks.length}</span>${marks.length ? `<button type="button" class="unilib-link-button" data-unilib-bm-all aria-pressed="${Boolean(bookmarkView)}">${bookmarkView ? "별표 보기 나가기" : "모두 보기 ›"}</button>` : ""}</div>`
      + (marks.length || folders.length ? `<ul class="unilib-bm-folders">${folders.map((f) => folderRow(f.id, f.name, f.count, true)).join("")}${loose ? folderRow("", "분류 안 함", loose, false) : ""}<li><button type="button" class="unilib-bm-newfolder" data-unilib-bm-newfolder>＋ 새 폴더</button></li></ul>` : "")
      + (shown.length ? `<p class="unilib-bm-sub">최근</p><ul class="unilib-bm-list">${shown.map((mark) => `<li><button type="button" class="unilib-bm-row" data-unilib-bm-open="${escapeAttr(mark.key)}" title="${escapeAttr(bookmarkPath(mark))}">${chip(mark.level)}<span class="unilib-bm-path">${escapeHtml(bookmarkPath(mark))}</span>${mark.origin === "local" && localOff ? '<small class="unilib-bm-off">꺼 둔 내 자료에 있음</small>' : ""}</button><button type="button" class="unilib-bm-remove" data-unilib-bm-remove="${escapeAttr(mark.key)}" aria-label="별표 빼기" title="별표 빼기">×</button></li>`).join("")}</ul>`
        : "");
  }
  function openBookmarks(focusKey = null, folder = undefined) {
    const mark = focusKey ? bookmarkCache.find((item) => item.key === focusKey) : null;
    bookmarkView = { focus: mark?.resultId ?? null, ...(folder !== undefined ? { folder } : {}) };
    // 별표 보기는 종류와 상관없이 「전체」와 같은 카드 배치(PDF 파일 목록 줄 배치를 물려받지 않게). 종류 탭은 눌리지 않은 상태로.
    activeTypes = [...LIBRARY_TYPES];
    updateTypeControls();
    overlay.querySelectorAll("[data-unilib-type]").forEach((item) => item.setAttribute("aria-pressed", "false"));
    overlay.querySelectorAll("[data-unilib-rail-type]").forEach((item) => item.classList.remove("is-on"));
    renderBookmarkBox();
    void runSearch();
  }
  function leaveBookmarks({ search = false } = {}) {
    if (!bookmarkView) return false;
    bookmarkView = null;
    updateTypeControls();
    renderBookmarkBox();
    if (search) void runSearch();
    return true;
  }
  globalThis.addEventListener?.(BOOKMARK_EVENT, () => { syncBookmarkMarks(); if (bookmarkView && !overlay.hidden) void runSearch({ preservePreview: true, preserveResultOrder: true }); });
  overlay.querySelector("[data-unilib-bm-box]")?.addEventListener("click", (event) => {
    const folderBtn = event.target.closest("[data-unilib-bm-folder]"), newFolder = event.target.closest("[data-unilib-bm-newfolder]");
    if (folderBtn) { const id = folderBtn.dataset.unilibBmFolder === "*" ? null : folderBtn.dataset.unilibBmFolder; if (bookmarkView && (bookmarkView.folder ?? null) === (id || "") ) leaveBookmarks({ search: true }); else openBookmarks(null, id || ""); return; }
    if (newFolder) { const name = globalThis.prompt?.("새 폴더 이름"); if (name && createFolder(name)) syncBookmarkMarks(); return; }
    const all = event.target.closest("[data-unilib-bm-all]"), open = event.target.closest("[data-unilib-bm-open]"), remove = event.target.closest("[data-unilib-bm-remove]");
    if (all) { if (bookmarkView) leaveBookmarks({ search: true }); else openBookmarks(); }
    else if (open) openBookmarks(open.dataset.unilibBmOpen);
    else if (remove) { event.stopPropagation(); if (!removeBookmark(remove.dataset.unilibBmRemove)) setStatus("별표를 빼지 못했습니다.", true); }
  });
  overlay.querySelector("[data-unilib-bm-box]")?.addEventListener("dblclick", (event) => {
    const b = event.target.closest("[data-unilib-bm-rename]"); if (!b) return;
    const name = b.querySelector(".unilib-bm-fname"), old = name.textContent, input = document.createElement("input");
    input.className = "unilib-bm-finput"; input.value = old; input.maxLength = 40; name.replaceWith(input); input.focus(); input.select();
    const done = (save) => { if (save && input.value.trim() && input.value.trim() !== old) renameFolder(b.dataset.unilibBmRename, input.value); syncBookmarkMarks(); };
    input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); done(true); } if (e.key === "Escape") { e.preventDefault(); done(false); } });
    input.addEventListener("blur", () => done(true), { once: true });
  });
  overlay.querySelector("[data-unilib-preview-star]")?.addEventListener("click", (event) => {
    const current = selectedResult();
    if (current) toggleResultBookmark(current, !isBookmarked(current), event.currentTarget);
  });
  // S: 고른 자료 별표 켜기·끄기(입력 칸에서 글을 쓰는 중이면 그대로 글자).
  overlay.addEventListener("keydown", (event) => {
    if (event.key !== "s" && event.key !== "S" && event.code !== "KeyS") return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing || event.repeat) return;
    if (event.target.closest?.("input, textarea, select, [contenteditable='true']")) return;
    const current = selectedResult();
    if (!current || overlay.hidden) return;
    event.preventDefault();
    toggleResultBookmark(current, !isBookmarked(current));
  });
  let pdfDisplayMode = "page";
  const examFilters = { subject: "", startYear: null, endYear: null, administration: "" };
  // 11-05: 왼쪽 「조건」 칸(시안 5e-design-mockups/library-1105.html) — 과목 바둑판 → 고른 과목의 단원 · 연도 막대와 끌기 · 시험 · 모양.
  // 개수는 지금 검색어·검색 위치에서 걸리는 문항 수(provider.facetCounts). 각 묶음은 자기 조건만 빼고 센다.
  // 11-09 사용자: 처음 검색 범위는 물리Ⅰ·Ⅱ 최근 5개 학년도(지금 2023~2027학년도). 「지우기」로 전체를 볼 수 있다.
  // 학년도는 3월부터 다음 해 학년도 시험이 시작된다(예: 2026년 11월 수능 = 2027학년도).
  const LATEST_ACADEMIC_YEAR = new Date().getFullYear() + (new Date().getMonth() >= 2 ? 1 : 0);
  const conditions = { subjects: new Set(["p1", "p2"]), parts: new Set(), startYear: LATEST_ACADEMIC_YEAR - 4, endYear: null, exam: "", shapes: new Set() };
  const conditionsHost = overlay.querySelector("[data-unilib-conditions]");
  const conditionsClear = overlay.querySelector("[data-unilib-conditions-clear]");
  const knownParts = new Map();
  let knownYears = [];
  const anyCondition = () => Boolean(conditions.subjects.size || conditions.parts.size || conditions.startYear != null
    || conditions.endYear != null || conditions.exam || conditions.shapes.size);
  const conditionFilters = () => ({
    subjects: [...conditions.subjects], parts: [...conditions.parts], exam: conditions.exam, shapes: [...conditions.shapes],
    ...(conditions.startYear != null ? { startYear: conditions.startYear } : {}),
    ...(conditions.endYear != null ? { endYear: conditions.endYear } : {}),
  });
  const conditionCount = (n) => `<small>${Number(n || 0).toLocaleString("ko-KR")}</small>`;
  function renderConditions(counts) {
    if (!conditionsHost) return;
    for (const key of Object.keys(counts?.parts ?? {})) { const [code, part] = key.split("|"); if (!knownParts.has(code)) knownParts.set(code, new Set()); knownParts.get(code).add(part); }
    const years = [...new Set([...knownYears, ...Object.keys(counts?.years ?? {}).map(Number)])].filter(Number.isInteger).sort((a, b) => a - b);
    knownYears = years;
    const y0 = years[0], y1 = years.at(-1);
    const from = conditions.startYear ?? y0, to = conditions.endYear ?? y1;
    const subjectsHtml = LIBRARY_SUBJECTS.map(([code, label]) => {
      const n = counts?.subjects?.[code] ?? 0, on = conditions.subjects.has(code);
      return `<button type="button" class="unilib-subject${on ? " is-on" : ""}${n ? "" : " is-zero"}" data-cond-subject="${code}" aria-pressed="${on}"><span>${label}</span>${conditionCount(n)}</button>`;
    }).join("");
    const partsHtml = [...conditions.subjects].map((code) => {
      const parts = [...(knownParts.get(code) ?? [])].sort((a, b) => a.localeCompare(b, "ko"));
      if (!parts.length) return "";
      const name = LIBRARY_SUBJECTS.find(([value]) => value === code)?.[2] ?? code;
      return `<div class="unilib-cond-sub">${name} 단원</div>` + parts.map((part) => {
        const key = `${code}|${part}`, n = counts?.parts?.[key] ?? 0, on = conditions.parts.has(key);
        return `<label class="unilib-cond-check${n ? "" : " is-zero"}"><input type="checkbox" data-cond-part="${escapeAttr(key)}"${on ? " checked" : ""}><span>${escapeHtml(part)}</span>${conditionCount(n)}</label>`;
      }).join("");
    }).join("");
    const histMax = Math.max(1, ...years.map((year) => counts?.years?.[year] ?? 0));
    const yearHtml = years.length > 1 ? `<div class="unilib-cond-sec"><span>연도</span><small data-cond-year-label>${conditions.startYear == null && conditions.endYear == null ? "전체" : `${from} – ${to}`}</small></div>
      <div class="unilib-year-hist" aria-hidden="true">${years.map((year) => `<i class="${year >= from && year <= to ? "is-in" : ""}" style="height:${Math.max(6, Math.round((counts?.years?.[year] ?? 0) / histMax * 100))}%" title="${year} · ${counts?.years?.[year] ?? 0}문항"></i>`).join("")}</div>
      <div class="unilib-year-slider" style="--from:${(from - y0) / (y1 - y0) * 100}%;--to:${(to - y0) / (y1 - y0) * 100}%"><span class="unilib-year-track"></span><input type="range" min="${y0}" max="${y1}" value="${from}" data-cond-year="start" aria-label="시작 학년도"><input type="range" min="${y0}" max="${y1}" value="${to}" data-cond-year="end" aria-label="끝 학년도"></div>
      <div class="unilib-year-ends"><span>${y0}</span><span>${y1}</span></div>` : "";
    const examHtml = `<div class="unilib-cond-sec"><span>시험</span></div><div class="unilib-cond-seg" role="group" aria-label="시험">${[["", "전체"], ["kice", "수능·모평"], ["hak", "학평"]].map(([value, label]) => `<button type="button" data-cond-exam="${value}" aria-pressed="${conditions.exam === value}">${label}</button>`).join("")}</div>`;
    const shapesHtml = `<div class="unilib-cond-sec"><span>모양</span></div>${[["figure", "그림 있음"], ["table", "표 있음"], ["bogi", "〈보기〉 있음"]].map(([key, label]) => `<label class="unilib-cond-check"><input type="checkbox" data-cond-shape="${key}"${conditions.shapes.has(key) ? " checked" : ""}><span>${label}</span>${conditionCount(counts?.shapes?.[key])}</label>`).join("")}`;
    const scroller = conditionsHost.closest(".unilib-folder-scroll"), top = scroller?.scrollTop ?? 0;
    conditionsHost.innerHTML = `<div class="unilib-cond-sec"><span>과목</span>${conditions.subjects.size || conditions.parts.size ? '<button type="button" class="unilib-link-button" data-cond-clear="subjects">지우기</button>' : ""}</div><div class="unilib-subject-grid">${subjectsHtml}</div>${partsHtml}${yearHtml}${examHtml}${shapesHtml}`;
    if (scroller) scroller.scrollTop = top;
    if (conditionsClear) conditionsClear.hidden = !anyCondition();
    updateConditionSummary();
  }
  async function refreshConditions(activeProvider, queryText, filters) {
    if (typeof activeProvider?.facetCounts !== "function") { const box = conditionsHost?.closest("[data-unilib-box]"); if (box) box.hidden = true; return; }
    if (!knownYears.length) knownYears = [...(activeProvider.getExamFilterOptions?.().academicYears ?? [])];
    renderConditions(activeProvider.facetCounts({ query: queryText, sourceIds: enabledSources ? [...enabledSources] : null, filters }));
  }
  conditionsHost?.addEventListener("click", (event) => {
    const subject = event.target.closest("[data-cond-subject]"), exam = event.target.closest("[data-cond-exam]"), clear = event.target.closest("[data-cond-clear]");
    if (subject) {
      const code = subject.dataset.condSubject;
      if (conditions.subjects.has(code)) { conditions.subjects.delete(code); for (const key of [...conditions.parts]) if (key.startsWith(`${code}|`)) conditions.parts.delete(key); }
      else conditions.subjects.add(code);
      // 11-12 사용자 「빠릿빠릿하지 못하다」: 검색·칸 다시 그리기(0.1~0.2초)가 끝난 뒤에야 눌림 표시가 바뀌었다 → 누른 즉시 바꾼다.
      const on = conditions.subjects.has(code); subject.classList.toggle("is-on", on); subject.setAttribute("aria-pressed", String(on));
    } else if (exam) { conditions.exam = exam.dataset.condExam; conditionsHost.querySelectorAll("[data-cond-exam]").forEach((button) => button.setAttribute("aria-pressed", String(button === exam))); }
    else if (clear) { conditions.subjects.clear(); conditions.parts.clear(); conditionsHost.querySelectorAll("[data-cond-subject]").forEach((button) => { button.classList.remove("is-on"); button.setAttribute("aria-pressed", "false"); }); }
    else return;
    scheduleConditionSearch();
  });
  // 눌림 표시를 먼저 그린 다음(다음 프레임) 검색한다. 빠르게 여러 번 누르면 마지막 한 번만 검색.
  let conditionSearchFrame = 0;
  function scheduleConditionSearch() {
    if (conditionSearchFrame) return;
    conditionSearchFrame = requestAnimationFrame(() => setTimeout(() => { conditionSearchFrame = 0; void runSearch(); }, 0));
  }
  conditionsHost?.addEventListener("change", (event) => {
    const part = event.target.closest("[data-cond-part]"), shape = event.target.closest("[data-cond-shape]"), year = event.target.closest("[data-cond-year]");
    if (part) part.checked ? conditions.parts.add(part.dataset.condPart) : conditions.parts.delete(part.dataset.condPart);
    else if (shape) shape.checked ? conditions.shapes.add(shape.dataset.condShape) : conditions.shapes.delete(shape.dataset.condShape);
    else if (year) {
      const [a, b] = [...conditionsHost.querySelectorAll("[data-cond-year]")].map((input) => Number(input.value));
      const lo = Math.min(a, b), hi = Math.max(a, b);
      conditions.startYear = lo === knownYears[0] ? null : lo;
      conditions.endYear = hi === knownYears.at(-1) ? null : hi;
    } else return;
    scheduleConditionSearch();
  });
  // 끄는 동안에는 숫자·막대만 바로 바꾸고, 놓을 때(change) 검색한다.
  conditionsHost?.addEventListener("input", (event) => {
    if (!event.target.closest("[data-cond-year]")) return;
    const [a, b] = [...conditionsHost.querySelectorAll("[data-cond-year]")].map((input) => Number(input.value));
    const lo = Math.min(a, b), hi = Math.max(a, b), y0 = knownYears[0], y1 = knownYears.at(-1);
    const slider = conditionsHost.querySelector(".unilib-year-slider");
    slider?.style.setProperty("--from", `${(lo - y0) / (y1 - y0) * 100}%`);
    slider?.style.setProperty("--to", `${(hi - y0) / (y1 - y0) * 100}%`);
    const label = conditionsHost.querySelector("[data-cond-year-label]");
    if (label) label.textContent = lo === y0 && hi === y1 ? "전체" : `${lo} – ${hi}`;
    conditionsHost.querySelectorAll(".unilib-year-hist i").forEach((bar, index) => bar.classList.toggle("is-in", knownYears[index] >= lo && knownYears[index] <= hi));
  });
  conditionsClear?.addEventListener("click", () => {
    conditions.subjects.clear(); conditions.parts.clear(); conditions.shapes.clear(); conditions.exam = ""; conditions.startYear = null; conditions.endYear = null;
    void runSearch();
  });
  const storedSources = loadSourceState(storage);
  let enabledSources = storedSources.enabled;
  const excludedSourceGroups = storedSources.excludedGroups;
  const expandedSources = loadExpandedSources(storage);
  let treeExpansionInitialized = (() => { try { return storage.getItem(TREE_STORAGE_KEY) !== null; } catch { return false; } })();
  // 1.8.0 B5(태그 18~20): 찾기 칸 독립 접기 · 너비 200~320 끌어 조절(기억).
  let searchPaneOpen = (() => { try { return storage.getItem(FIND_COLLAPSED_STORAGE_KEY) !== "1"; } catch { return true; } })();
  let findWidth = (() => { try { const v = Number(storage.getItem(FIND_WIDTH_STORAGE_KEY)); return v >= FIND_WIDTH_MIN && v <= FIND_WIDTH_MAX ? v : 0; } catch { return 0; } })();
  // 12-11 A4: 미리보기 칸도 다른 도구 오른쪽 칸처럼 접는다(머리 단추 · ⌘\\) — 11-05에 뺀 옛 기록(preview-pane-open.v1)은 읽지 않는다.
  let previewPaneOpen = (() => { try { return storage.getItem(PREVIEW_COLLAPSED_STORAGE_KEY) !== "1"; } catch { return true; } })();
  const isLiteMode = () => document.documentElement.dataset.mode === "lite";
  const foldersToggle = overlay.querySelector("[data-unilib-folders-open]");
  const findToggle = overlay.querySelector("[data-unilib-find-toggle]");
  const findResize = overlay.querySelector("[data-unilib-find-resize]");
  const applyFindWidth = () => {
    if (findWidth) overlay.style.setProperty("--unilib-folders-width", `${findWidth}px`);
    else overlay.style.removeProperty("--unilib-folders-width");
  };
  const setSearchPaneOpen = (open, { remember = false } = {}) => {
    if (isLiteMode()) open = true;
    else searchPaneOpen = open;
    root.classList.toggle("folders-collapsed", !open);
    foldersToggle.setAttribute("aria-expanded", String(open));
    foldersToggle.setAttribute("aria-label", `검색 위치 ${open ? "접기" : "펼치기"}`);
    findToggle.setAttribute("aria-expanded", String(open));
    findToggle.setAttribute("aria-label", `찾기 칸 ${open ? "접기" : "펼치기"}`);
    findToggle.title = `찾기 칸 ${open ? "접기" : "펼치기"}`;
    if (remember) { try { storage.setItem(FIND_COLLAPSED_STORAGE_KEY, open ? "0" : "1"); } catch {} }
  };
  findToggle.addEventListener("click", () => setSearchPaneOpen(!searchPaneOpen, { remember: true }));
  // B5(태그 19): 경계선 끌어 너비 조절 200~320.
  {
    let startX = 0, startW = 0, dragging = false;
    const onMove = (event) => {
      if (!dragging) return;
      const delta = event.clientX - startX;
      const zoom = overlay.getBoundingClientRect().width / (overlay.offsetWidth || 1) || 1;
      findWidth = Math.round(Math.min(FIND_WIDTH_MAX, Math.max(FIND_WIDTH_MIN, startW + delta / zoom)));
      applyFindWidth();
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      root.classList.remove("is-find-resizing");
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
      try { storage.setItem(FIND_WIDTH_STORAGE_KEY, String(findWidth)); } catch {}
    };
    findResize.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !searchPaneOpen) return;
      event.preventDefault();
      dragging = true;
      startX = event.clientX;
      const folders = overlay.querySelector(".unilib-folders");
      startW = folders.getBoundingClientRect().width;
      root.classList.add("is-find-resizing");
      document.addEventListener("pointercancel", onUp);
      document.addEventListener("pointermove", onMove);
      document.addEventListener("pointerup", onUp);
    });
  }
  // ── 11-05 시안 v8(5e-design-mockups/library-1105-v8.html) ──
  // 종류 탭을 왼쪽 「찾기」 칸 맨 위 한 줄로(아이콘 + 이름 + 개수). 접힌 칸에서는 아이콘 줄로 남는다.
  const kindsHost = overlay.querySelector("[data-unilib-kinds]"), kindTabs = overlay.querySelector(".unilib-tabs");
  if (kindsHost && kindTabs) {
    kindsHost.append(kindTabs);
    kindTabs.querySelectorAll("[data-unilib-type]").forEach((button) => {
      const type = button.dataset.unilibType, name = button.textContent.trim();
      button.classList.add(`unilib-kind-${type}`);
      button.title = name;
      button.innerHTML = `<span class="unilib-kind-icon">${KIND_ICONS[type] ?? ""}</span><span class="unilib-kind-name">${name}</span>`;
    });
    overlay.querySelector("[data-unilib-rail]")?.prepend(...[...kindTabs.children].map((button) => {
      const mirror = document.createElement("button");
      mirror.type = "button"; mirror.className = `unilib-rail-button unilib-kind-${button.dataset.unilibType}`; mirror.dataset.unilibRailType = button.dataset.unilibType;
      mirror.title = button.title; mirror.innerHTML = `<span class="unilib-kind-icon">${KIND_ICONS[button.dataset.unilibType] ?? ""}</span>`;
      mirror.addEventListener("click", () => button.click());
      // 12-11 L5: 접힌 줄의 고름 표시는 펼친 종류 단추(aria-pressed)를 그대로 따른다 — 처음 열 때 「전체」가 고름으로 안 보였다.
      const syncOn = () => mirror.classList.toggle("is-on", button.getAttribute("aria-pressed") === "true");
      syncOn(); new MutationObserver(syncOn).observe(button, { attributes: true, attributeFilter: ["aria-pressed"] });
      return mirror;
    }));
  }
  // 11-05 시안 v13: PDF 칩(접힌 칸에서는 아이콘)에 마우스를 올리면 「페이지로 / 파일로 보기」가 스르륵 내려온다.
  // 로고 「5E_image ▾」 목록(app-switch-menu.js)과 같은 움직임: 0.12초 뒤 열림, 떼면 0.3초 뒤 닫힘, 눌러도 열림. 가운데 「파일·페이지」 줄은 없앤다.
  // body 끝에 div를 더하면 「.unified-library-overlay:last-of-type」으로 라이브러리 창을 찾는 곳이 어긋난다 — 다른 태그(nav)로 둔다.
  const pdfMenu = document.createElement("nav");
  pdfMenu.className = "unilib-pdf-menu"; pdfMenu.setAttribute("role", "menu"); pdfMenu.setAttribute("aria-label", "PDF 보기 방식");
  pdfMenu.innerHTML = [["page", "페이지로 보기", "쪽마다 한 장", ICONS.kindPdf], ["file", "파일로 보기", "시험지마다 한 줄", ICONS.file]]
    .map(([mode, label, note, icon]) => `<button type="button" role="menuitem" data-unilib-pdf-pick="${mode}"><span class="unilib-pdf-menu-icon" aria-hidden="true">${icon}</span><span><b>${label}</b><small>${note}</small></span></button>`).join("");
  document.body.append(pdfMenu);
  let pdfMenuTimer = 0;
  const pdfTriggers = () => [...overlay.querySelectorAll('[data-unilib-type="pdf"], [data-unilib-rail-type="pdf"]')];
  const closePdfMenu = () => { clearTimeout(pdfMenuTimer); pdfMenu.classList.remove("is-open"); pdfTriggers().forEach((trigger) => { trigger.classList.remove("is-menu-open"); trigger.setAttribute("aria-expanded", "false"); }); };
  const openPdfMenu = (trigger) => {
    clearTimeout(pdfMenuTimer);
    if (overlay.hidden || !trigger.getClientRects().length) return;
    const pdfOnly = activeTypes.length === 1 && activeTypes[0] === "pdf";
    pdfMenu.querySelectorAll("[data-unilib-pdf-pick]").forEach((item) => item.setAttribute("aria-current", String(pdfOnly && item.dataset.unilibPdfPick === pdfDisplayMode)));
    const rect = trigger.getBoundingClientRect(), side = trigger.matches("[data-unilib-rail-type]");
    pdfMenu.classList.toggle("is-side", side);
    const zoom = overlay.getBoundingClientRect().width / (overlay.offsetWidth || 1) || 1;// F180: 화면 크기(zoom) 보정
    const at = (x, y) => ({ left: `${x / zoom}px`, top: `${y / zoom}px` });
    Object.assign(pdfMenu.style, side ? at(rect.right + 8 * zoom, rect.top) : at(rect.left, rect.bottom + 8 * zoom));
    pdfMenu.classList.add("is-open");
    pdfTriggers().forEach((item) => { item.classList.toggle("is-menu-open", item === trigger); item.setAttribute("aria-expanded", String(item === trigger)); });
  };
  pdfTriggers().forEach((trigger) => {
    trigger.setAttribute("aria-haspopup", "menu"); trigger.setAttribute("aria-expanded", "false");
    trigger.removeAttribute("title"); delete trigger.dataset.tip;
    trigger.querySelector(".unilib-kind-name")?.insertAdjacentHTML("beforeend", '<i class="unilib-kind-caret" aria-hidden="true"><svg viewBox="0 0 14 14"><path d="M3.5 5.5 7 9l3.5-3.5"/></svg></i>');
    trigger.addEventListener("mouseenter", () => { clearTimeout(pdfMenuTimer); pdfMenuTimer = setTimeout(() => openPdfMenu(trigger), 120); });
    trigger.addEventListener("mouseleave", () => { clearTimeout(pdfMenuTimer); pdfMenuTimer = setTimeout(closePdfMenu, 300); });
    trigger.addEventListener("click", () => requestAnimationFrame(() => openPdfMenu(trigger)));
  });
  pdfMenu.addEventListener("mouseenter", () => clearTimeout(pdfMenuTimer));
  pdfMenu.addEventListener("mouseleave", () => { pdfMenuTimer = setTimeout(closePdfMenu, 300); });
  pdfMenu.addEventListener("click", (event) => {
    const item = event.target.closest("[data-unilib-pdf-pick]");
    if (!item) return;
    closePdfMenu();
    const mode = item.dataset.unilibPdfPick;
    if (!(activeTypes.length === 1 && activeTypes[0] === "pdf")) { pdfDisplayMode = mode; overlay.querySelector('[data-unilib-type="pdf"]')?.click(); }
    overlay.querySelector(`[data-unilib-pdf-mode="${mode}"]`)?.click();
  });
  document.addEventListener("pointerdown", (event) => { if (pdfMenu.classList.contains("is-open") && !pdfMenu.contains(event.target) && !pdfTriggers().some((item) => item.contains(event.target))) closePdfMenu(); }, true);
  // 11-05 시안 v13: 문항 카드는 누르면 보기만 하고, 왼쪽 위 ○를 눌러야 고른다(여러 개). 문항을 고르면 오른쪽 아래가 문항용 단추로 바뀐다.
  // 시험지에 넣기 · 문항 카드로 = 5E_exam 「변형」 줄(기출 id) · 한글 페이지로 = 기존 「보내기 → 한글 시험지로」 · 그림만 자르기 = 자르기 창.
  const pickedQuestions = new Map();
  let actionContext = null; // 문항과 크롭된 이미지가 둘 다 있을 때 어느 쪽 단추를 보일지(사용자가 고름)
  const Q_ICONS = {
    sheet: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3.5" width="14" height="17" rx="1.5"/><path d="M8.5 8h7M8.5 11.5h7M8.5 15h4"/></svg>',
    card: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M7 9.5h6M7 13h10"/></svg>',
    hwp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h9l3.5 3.5v13a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z"/><path d="M8.5 11h7M8.5 14h7M8.5 17h4"/></svg>',
    crop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3v13a2 2 0 0 0 2 2h13M3 6h13a2 2 0 0 1 2 2v13"/></svg>',
    quote: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 8H6a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h2l-2 3h2l2-3V10a2 2 0 0 0-2-2zM20 8h-4a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h2l-2 3h2l2-3V10a2 2 0 0 0-2-2z"/></svg>',
    copyText: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/></svg>',
  };
  const qPanel = document.createElement("div");
  qPanel.className = "unilib-qpanel"; qPanel.hidden = true;
  qPanel.innerHTML = `<div class="unilib-qsel"><span>지금 고른 것</span><span class="unilib-ctxseg" data-unilib-ctxseg hidden><button type="button" data-unilib-ctx="question"></button><button type="button" data-unilib-ctx="image"></button></span><b data-unilib-qcount></b><button type="button" class="unilib-qlink" data-unilib-unpick>고르기 풀기</button></div>
    <div class="unilib-qactions">${[["quote", "인용하기", "고른 문항을 대화에 인용합니다"], ["copyText", "복사", "고른 문항 정보를 클립보드에 복사합니다"], ["sheet", "시험지에 넣기", "5E_exam 지금 시험지에 한글 문항으로 담습니다(없으면 새 시험지)"], ["card", "문항 카드로", "5E_exam에서 편집할 수 있는 한글 문항 카드로 만듭니다"], ["hwp", "한글 페이지로", "5E_hwp 지금 쪽에 넣습니다"], ["crop", "그림만 자르기", "보고 있는 문항의 시험지를 크게 열어 그림 부분을 자릅니다"]]
      .map(([key, label, tip]) => `<button type="button" class="unilib-button${key === "quote" ? " unilib-primary" : ""}" data-unilib-qact="${key}" title="${tip}">${Q_ICONS[key]}${label}</button>`).join("")}</div>`;
  overlay.querySelector(".unilib-preview-foot .unilib-actions")?.before(qPanel);
  const syncQuestionPanel = () => {
    const nq = pickedQuestions.size, ni = acceptedAssets?.size || 0;
    const ctx = nq && ni ? (actionContext || "question") : nq ? "question" : "image";
    root.dataset.actionContext = nq && ctx === "question" ? "question" : "image";
    qPanel.hidden = !(nq && ctx === "question");
    const seg = qPanel.querySelector("[data-unilib-ctxseg]");
    seg.hidden = !(nq && ni);
    seg.querySelector('[data-unilib-ctx="question"]').textContent = `문항 ${nq}`;
    seg.querySelector('[data-unilib-ctx="image"]').textContent = `그림 ${ni}`;
    seg.querySelectorAll("[data-unilib-ctx]").forEach((button) => button.classList.toggle("is-on", button.dataset.unilibCtx === ctx));
    qPanel.querySelector("[data-unilib-qcount]").textContent = nq && ni ? "" : `문항 ${nq}개`;
    const past = [...pickedQuestions.values()].filter((result) => pastQuestionId(result)).length;
    const sheet = qPanel.querySelector('[data-unilib-qact="sheet"]'), card = qPanel.querySelector('[data-unilib-qact="card"]'), hwp = qPanel.querySelector('[data-unilib-qact="hwp"]');
    sheet.disabled = !past;
    sheet.title = past ? (past < nq ? `평가원 기출 ${past}문항만 시험지에 담습니다(학평은 5E_exam 기출 목록에 없음)` : "5E_exam 지금 시험지에 한글 문항으로 담습니다(없으면 새 시험지)") : "학평 문항은 5E_exam 기출 목록에 없어 시험지에 담을 수 없습니다 · 「문항 카드로」는 그림으로 보냅니다";
    card.title = past === nq ? "5E_exam에서 편집할 수 있는 한글 문항 카드로 만듭니다" : "평가원 기출은 한글 문항 카드로, 학평 문항은 그림으로 「가져온 자료」에 보냅니다";
    hwp.disabled = nq !== 1 || typeof sendTo !== "function";
    hwp.title = nq === 1 ? "5E_hwp 지금 쪽에 넣습니다" : "한글 페이지로는 한 문항씩 보냅니다 · 하나만 고르세요";
  };
  const paintPicks = () => list.querySelectorAll("[data-unilib-pick]").forEach((button) => {
    const on = pickedQuestions.has(button.dataset.unilibPick);
    button.setAttribute("aria-pressed", String(on)); button.title = on ? "고르기 풀기" : "이 문항 고르기";
    button.closest(".unilib-result-row")?.classList.toggle("is-picked", on);
  });
  const togglePick = (id) => {
    const result = results.find((item) => item.id === id);
    if (pickedQuestions.has(id)) pickedQuestions.delete(id); else if (result) pickedQuestions.set(id, result);
    actionContext = "question";
    paintPicks(); syncQuestionPanel();
  };
  const sendPast = (toExam) => {
    const picked = [...pickedQuestions.values()], ids = picked.map(pastQuestionId).filter(Boolean);
    if (!ids.length) return false;
    const request = { ids, toExam, accepted: false };
    window.dispatchEvent(new CustomEvent("5e:exampool-past", { detail: request }));
    if (!request.accepted) { setStatus("5E_exam을 열 수 없습니다.", true); return false; }
    return true;
  };
  // 11-20 시안 「시험지 통째로 변환」(시험지통째변환/index.html 태그 1·2·6): PDF 보기에서 평가원·학평 시험지 PDF 하나만 열려 있으면
  // 아래 단추 줄에 「시험지 통째로 변환」 하나. 누르면 그 자리가 한 줄 확인으로 바뀌고, 「변환」은 「시험지에 넣기」와 같은 길
  // (5e:exampool-past → 5E_exam 「변형」 줄)로 문항을 모두 보낸다 — 새 시험지(시험 이름)에 원래 번호 순서로, 한글로 못 바꾼 문항은
  // 원본 그림 문항으로. 학평은 5E_exam 기출 목록에 없어 모두 그림 문항으로 넣는다.
  const wholeButton = overlay.querySelector("[data-unilib-whole]"), wholeConfirm = overlay.querySelector("[data-unilib-whole-confirm]");
  let wholeTarget = null, wholePending = null, wholeEpoch = 0;
  const wholeSourceNow = () => {
    if (bookmarkView || activeTypes.length !== 1 || activeTypes[0] !== "pdf") return null;
    const result = typeof selectedResult === "function" ? selectedResult() : null;
    const id = enabledSources?.size === 1 ? [...enabledSources][0] : (result?.sourceId || null);
    if (!id) return null;
    const source = renderedSourceProvider?.getSources?.().find((item) => item.id === id);
    if (source && ["group", "category", "folder"].includes(source.kind)) return null;
    const exam = wholeExamOf(source?.name) ?? wholeExamOf(source?.displayName) ?? wholeExamOf(source?.title)
      ?? wholeExamOf(result?.sourceName) ?? wholeExamOf(result?.title)
      ?? wholeExamOf(String(id).split("|").find((part) => wholeExamOf(part)) ?? "");
    return exam ? { ...exam, sourceId: id } : null;
  };
  function closeWholeConfirm({ focus = false } = {}) {
    wholeEpoch += 1; wholePending = null;
    wholeConfirm.hidden = true; wholeConfirm.replaceChildren();
    wholeButton.hidden = !wholeTarget; wholeButton.disabled = false;
    if (focus && !wholeButton.hidden) wholeButton.focus();
  }
  function syncWholeButton() {
    const next = wholeSourceNow();
    const changed = (next?.sourceId ?? null) !== (wholeTarget?.sourceId ?? null);
    wholeTarget = next;
    if (changed || !next) closeWholeConfirm();
    else if (wholeConfirm.hidden) wholeButton.hidden = false;
  }
  // 그 PDF의 문항(번호순). 학평 문항은 처음 찾을 때 그 과목 학평 자료를 불러와야 나온다.
  async function wholeQuestionsOf(target) {
    const find = async () => {
      const activeProvider = await provider();
      const found = await (activeProvider.searchAsync ?? activeProvider.search).call(activeProvider, { query: "", kinds: ["crop"], sourceIds: [target.sourceId], filters: {}, limit: Number.MAX_SAFE_INTEGER });
      const byNumber = new Map();
      for (const result of Array.isArray(found) ? found : []) {
        const no = Number(result?.metadata?.itemNumber);
        if (result?.kind === "crop" && result.cropType === "question" && Number.isInteger(no) && no > 0 && !byNumber.has(no)) byNumber.set(no, result);
      }
      return { activeProvider, rows: [...byNumber.entries()].sort((a, b) => a[0] - b[0]).map(([no, result]) => ({ no, result })) };
    };
    let found = await find();
    if (!found.rows.length && !target.kice && typeof prepareSearch === "function") {
      await prepareSearch({ query: "", filters: { exam: "hak", subject: target.subject, subjects: [target.subject] }, questionSearch: true, providedEnabled: true });
      found = await find();
    }
    return found;
  }
  // 문항 그림(원본 PDF에서 자른 것)을 미리 만든다 — 학평은 이것이 문항이 되고, 평가원은 한글로 못 바꾼 문항의 대신 그림이 된다.
  async function wholeImagesOf(activeProvider, rows) {
    const out = new Array(rows.length).fill("");
    let next = 0;
    const work = async () => { while (next < rows.length) { const at = next++;
      try { const asset = await activeProvider.materialize(rows[at].result, {}); out[at] = asset?.dataUrl || asset?.dataUri || asset?.assets?.[0]?.dataUrl || ""; } catch { out[at] = ""; } } };
    await Promise.all([work(), work(), work()]);
    return out;
  }
  async function openWholeConfirm() {
    const target = wholeTarget;
    if (!target) return;
    const epoch = ++wholeEpoch;
    wholeButton.disabled = true;
    let found;
    try { found = await wholeQuestionsOf(target); } catch (error) { found = { rows: [] }; setStatus(`시험지 문항을 찾지 못했습니다: ${error instanceof Error ? error.message : error}`, true); }
    if (epoch !== wholeEpoch || target !== wholeTarget) return;
    wholeButton.disabled = false;
    if (!found.rows.length) { setStatus("이 PDF에서 문항을 찾지 못했습니다 · 「PDF에서 자르기」로 필요한 부분을 잘라 쓰세요.", true); return; }
    const rows = found.rows.map(({ no, result }) => ({
      no,
      id: target.kice ? pastQuestionId(result) : `${target.code}_${String(no).padStart(2, "0")}`,
      name: result.title || `${target.title} ${no}번`,
      result,
    }));
    const hanguel = rows.some((row) => row.id);
    wholePending = { target, rows, images: wholeImagesOf(found.activeProvider, rows), hanguel };
    const seconds = wholeEstimateSeconds(rows.length, hanguel);
    const text = document.createElement("div"); text.className = "unilib-whole-text";
    const line = document.createElement("span"); line.className = "unilib-whole-line";
    const name = document.createElement("b"); name.textContent = target.title;
    line.append(name, ` ${rows.length}문항 → ${hanguel ? `5E_hwp 새 시험지 · 약 ${seconds}초` : "새 시험지 · 그림으로"}`);
    text.append(line);
    const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "unilib-whole-cancel"; cancel.dataset.unilibWholeCancel = ""; cancel.textContent = "취소"; cancel.title = "취소 (Esc)";
    const go = document.createElement("button"); go.type = "button"; go.className = "unilib-primary unilib-whole-go"; go.dataset.unilibWholeGo = ""; go.textContent = hanguel ? "변환" : "그림으로 변환"; go.title = `${go.textContent} (Enter)`;
    wholeConfirm.replaceChildren(text, cancel, go);
    wholeButton.hidden = true; wholeConfirm.hidden = false;
    go.focus();
  }
  async function runWhole() {
    const pending = wholePending;
    if (!pending) return;
    const go = wholeConfirm.querySelector("[data-unilib-whole-go]");
    if (go) { go.disabled = true; go.textContent = "준비 중…"; }
    const epoch = wholeEpoch;
    const images = await pending.images;
    if (epoch !== wholeEpoch) return;
    const whole = { title: pending.target.title, code: pending.target.code, rows: pending.rows.map((row, at) => ({ no: row.no, id: row.id, name: row.name, data: images[at] || "" })) };
    const request = { ids: whole.rows.map((row) => row.id).filter(Boolean), toExam: true, whole, accepted: false };
    window.dispatchEvent(new CustomEvent("5e:exampool-past", { detail: request }));
    if (!request.accepted) { setStatus("5E_exam을 열 수 없습니다.", true); closeWholeConfirm({ focus: true }); return; }
    closeWholeConfirm();
    close();
    setStatus(`5E_exam 새 시험지 「${whole.title}」에 ${whole.rows.length}문항을 담는 중입니다`);
  }
  wholeButton.addEventListener("click", () => void openWholeConfirm());
  wholeConfirm.addEventListener("click", (event) => {
    if (event.target.closest("[data-unilib-whole-cancel]")) closeWholeConfirm({ focus: true });
    else if (event.target.closest("[data-unilib-whole-go]:not(:disabled)")) void runWhole();
  });
  // Enter = 변환, Esc = 취소(라이브러리 창은 닫지 않는다).
  window.addEventListener("keydown", (event) => {
    if (wholeConfirm.hidden || event.isComposing || overlay.hidden || !overlay.isConnected) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); closeWholeConfirm({ focus: true }); }
    else if (event.key === "Enter" && !event.metaKey && !event.ctrlKey && !event.altKey && wholeConfirm.contains(document.activeElement)) {
      event.preventDefault(); event.stopImmediatePropagation(); void runWhole();
    }
  }, true);
  qPanel.addEventListener("click", async (event) => {
    if (event.target.closest("[data-unilib-unpick]")) { pickedQuestions.clear(); paintPicks(); syncQuestionPanel(); return; }
    const ctxButton = event.target.closest("[data-unilib-ctx]");
    if (ctxButton) { actionContext = ctxButton.dataset.unilibCtx; syncQuestionPanel(); return; }
    const action = event.target.closest("[data-unilib-qact]")?.dataset.unilibQact;
    if (!action || event.target.closest("[data-unilib-qact]").disabled) return;
    if (action === "quote") return quoteQuestions([...pickedQuestions.values()]);
    if (action === "copyText") {
      const picked = [...pickedQuestions.values()];
      if (!picked.length) return;
      await copySelectedToClipboardForQuote(picked);
      return;
    }
    if (action === "crop") { overlay.querySelector("[data-unilib-adjust]")?.click(); return; }
    if (action === "hwp") {
      const [only] = pickedQuestions.keys();
      if (selectedId !== only) list.querySelector(`[data-result-id="${CSS.escape(only)}"]`)?.click();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await sendSelectedTo("hwp");
      return;
    }
    const nonPast = [...pickedQuestions.values()].filter((result) => !pastQuestionId(result));
    let clipped = 0;
    if (action === "card" && nonPast.length) {
      // 11-14(시안 review-1114 2-2): 학평처럼 exam 기출 목록에 없는 문항은 그림을 클립보드에 넣는다 — 문항 카드에서 ⌘V(또는 자료 칸 「그림 넣기 → 클립보드에서」).
      // 12-01: 문항마다 「고르기 → 복사 단추 누르기 → 0.6초 기다리기」를 되풀이했다 — 복사 한 번이 이미 함께 고른 문항을 모두 넣으므로
      // N번 누르면 N×N번 넣었고(같은 그림이라 합쳐지긴 함), 0.6초 안에 못 끝나면 빠뜨렸다. 마지막 문항을 보이게 하고 한 번만 실행해 끝날 때까지 기다린다.
      const shown = nonPast.at(-1);
      if (selectedId !== shown.id) list.querySelector(`[data-result-id="${CSS.escape(shown.id)}"]`)?.click();
      const clipButton = overlay.querySelector('[data-unilib-clip]');
      for (let frame = 0; frame < 60; frame += 1) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (frame > 0 && selectedId === shown.id && !actionBusy && clipButton && !clipButton.disabled) break;
      }
      clipped = selectedId === shown.id ? await copyShownToClipboard({ only: new Set(nonPast.map((result) => result.id)) }) : 0;
      if (clipped) setStatus(`그림 ${clipped}개를 클립보드에 넣었습니다 · 문항 카드에서 ⌘V로 넣으세요`);
      else setStatus("그림을 클립보드에 넣지 못했습니다.", true);
    }
    const sent = sendPast(action === "sheet");
    if (sent || clipped) {
      const n = pickedQuestions.size, cards = n - nonPast.length;
      pickedQuestions.clear(); paintPicks(); syncQuestionPanel();
      if (sent) close();
      // 실제로 한 일대로 알린다: 한글 문항 카드로 가는 것은 평가원 기출뿐이고, 나머지는 클립보드에 넣은 개수.
      if (action === "sheet") setStatus(`5E_exam 시험지에 ${n}문항을 담는 중입니다`);
      else if (sent) setStatus(`5E_exam 문항 카드 ${cards}개를 만드는 중입니다${clipped ? ` · 그림 ${clipped}개는 클립보드에 넣었습니다` : ""}`);
    }
  });
  // 문항 검색 조건: 머리줄 한 번으로 통째로 펴고 접는다. 접혀 있으면 지금 값만 한 줄(「물리1 외 2」).
  const condToggle = overlay.querySelector("[data-unilib-cond-toggle]"), condValue = overlay.querySelector("[data-unilib-cond-value]");
  let conditionsOpen = false;
  let pendingConditions = null, warmedProvider = null;
  const flushConditions = () => { const run = pendingConditions; pendingConditions = null; void run?.(); };
  const setConditionsOpen = (open) => {
    conditionsOpen = open;
    if (conditionsHost) conditionsHost.hidden = !open;
    condToggle?.setAttribute("aria-expanded", String(open));
    condToggle?.closest("[data-unilib-box]")?.classList.toggle("is-open", open);
  };
  condToggle?.addEventListener("click", () => { setConditionsOpen(!conditionsOpen); if (conditionsOpen) flushConditions(); });
  function updateConditionSummary() {
    if (!condValue) return;
    const yearSet = conditions.startYear != null || conditions.endYear != null;
    const subjectNames = [...conditions.subjects].map((code) => LIBRARY_SUBJECTS.find(([value]) => value === code)?.[1] ?? code);
    const shapeNames = [...conditions.shapes].map((key) => ({ figure: "그림", table: "표", bogi: "〈보기〉" })[key] ?? key);
    const parts = [subjectNames.join("·"), yearSet ? `${conditions.startYear ?? knownYears[0] ?? ""}–${conditions.endYear ?? knownYears.at(-1) ?? LATEST_ACADEMIC_YEAR}` : "", ({ kice: "수능·모평", hak: "학평" })[conditions.exam] ?? "", shapeNames.join("·")].filter(Boolean);
    condValue.textContent = !parts.length ? "전체" : parts.length === 1 ? parts[0] : `${parts[0]} 외 ${parts.length - 1}`;
    condValue.title = parts.join(" · ") || "조건 없음";
    condValue.classList.toggle("is-set", parts.length > 0);
    const badge = overlay.querySelector('[data-unilib-rail-badge="conditions"]');
    if (badge) { badge.hidden = !parts.length; badge.textContent = String(parts.length); }
  }  // 처음 열 때도 기본 범위(물리Ⅰ·Ⅱ 최근 5년)가 요약에 보이게 — 전에는 조건 칸을 열기 전까지 「전체」로 보였다.
  updateConditionSummary();

  // 접힌 칸(아이콘 줄)에서 조건·파일 위치를 누르면 옆에 떠서 열린다. 칸을 펴거나 Esc·바깥을 누르면 닫힌다.
  const setFly = (name) => {
    if (name) root.dataset.fly = name; else delete root.dataset.fly;
    overlay.querySelectorAll("[data-unilib-fly]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.unilibFly === name)));
    if (name === "conditions") { setConditionsOpen(true); flushConditions(); }
  };
  overlay.querySelectorAll("[data-unilib-fly]").forEach((button) => button.addEventListener("click", (event) => { event.stopPropagation(); setFly(root.dataset.fly === button.dataset.unilibFly ? null : button.dataset.unilibFly); }));
  overlay.addEventListener("pointerdown", (event) => { if (root.dataset.fly && !event.target.closest(".unilib-folders")) setFly(null); });
  overlay.addEventListener("keydown", (event) => { if (event.key === "Escape" && root.dataset.fly) { event.stopPropagation(); setFly(null); } }, true);
  foldersToggle.addEventListener("click", () => setFly(null));
  // 12-11 A5: 정렬 단추(정확도순·최신순)는 뺐다 — 검색어가 있으면 정확도순(검색 점수), 없으면 최신순(학년도·시험)으로 저절로.
  // 맨 위 줄 오른쪽: Lite에서만 5E_image 맨 위 줄의 클립보드 단추를 비춰 보인다.
  // 1.8.0(A01·A13): AI 연결·설정·전체 화면 같은 공통 기능은 하네스 이름 칸 메뉴(끔이면 「⋯」) 한 곳 — 여기에 다시 비추지 않는다.
  // 1.8.0 개편(태그 21): Lite가 아닌 판에서는 클립보드 단추를 뺐다 — ⌥V · 옆줄 clipboard로 연다.
  const globalHost = overlay.querySelector("[data-unilib-global-controls]");
  const syncGlobalControls = () => {
    if (!globalHost) return;
    if (!isLiteMode()) { globalHost.replaceChildren(); return; }
    const sources = [...document.querySelectorAll(".canvas-global-controls > button.clip-hbtn")].filter((button) => !button.closest(".unified-library-overlay"));
    globalHost.replaceChildren(...sources.map((source) => {
      const mirror = document.createElement("button");
      mirror.type = "button";
      mirror.className = "unilib-icon-button unilib-global-mirror";
      mirror.innerHTML = source.innerHTML;
      for (const name of ["title", "aria-label", "aria-pressed", "data-state"]) { const value = source.getAttribute(name); if (value != null) mirror.setAttribute(name, value); }
      mirror.addEventListener("click", () => {
        source.click();
        requestAnimationFrame(syncGlobalControls);
      });
      return mirror;
    }));
  };
  new MutationObserver(() => { if (!overlay.hidden) syncGlobalControls(); }).observe(overlay, { attributes: true, attributeFilter: ["hidden"] });
  {
    const heading = overlay.querySelector(".unilib-preview-heading");
    heading?.prepend(overlay.querySelector("[data-unilib-representations]"));
    heading?.append(overlay.querySelector("[data-unilib-match-nav]"));
  }
  // 12-13 시안 ①: 격자 2/3/4열 밀도 조절 단추.
  const gridDensityHost = overlay.querySelector("[data-unilib-grid-density]");
  let gridDensity = (() => { try { const v = Number(storage.getItem(GRID_DENSITY_STORAGE_KEY)); return GRID_DENSITY_OPTIONS.includes(v) ? v : GRID_DENSITY_DEFAULT; } catch { return GRID_DENSITY_DEFAULT; } })();
  {
    gridDensityHost.hidden = false;
    gridDensityHost.innerHTML = `<span>열</span>${GRID_DENSITY_OPTIONS.map((n) => `<button type="button" data-density="${n}" aria-pressed="${n === gridDensity}">${n}</button>`).join("")}`;
    const applyGridDensity = () => { overlay.style.setProperty("--unilib-grid-columns", String(gridDensity)); };
    applyGridDensity();
    gridDensityHost.addEventListener("click", (event) => {
      const button = event.target.closest("[data-density]");
      if (!button) return;
      gridDensity = Number(button.dataset.density);
      gridDensityHost.querySelectorAll("[data-density]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.density) === gridDensity)));
      applyGridDensity();
      try { storage.setItem(GRID_DENSITY_STORAGE_KEY, String(gridDensity)); } catch {}
    });
  }
  // 12-13 시안 ②: 미리보기 확대 맞춤 + 4버튼(축소·확대·맞춤·원본).
  let previewZoom = (() => { try { const v = Number(storage.getItem(PREVIEW_ZOOM_STORAGE_KEY)); return PREVIEW_ZOOM_STEPS.includes(v) ? v : PREVIEW_ZOOM_DEFAULT; } catch { return PREVIEW_ZOOM_DEFAULT; } })();
  const previewZoomBar = document.createElement("div");
  previewZoomBar.className = "unilib-preview-zoom";
  previewZoomBar.innerHTML = `<button type="button" data-pz="out" aria-label="축소" title="축소">−</button><output data-pz-value>${Math.round(previewZoom * 100)}%</output><button type="button" data-pz="in" aria-label="확대" title="확대">+</button><button type="button" data-pz="fit" aria-label="맞춤" title="너비 맞춤">맞춤</button>`;
  overlay.querySelector(".unilib-preview-scroll")?.prepend(previewZoomBar);
  const applyPreviewZoom = () => {
    stage.style.setProperty("--preview-zoom", String(previewZoom));
    previewZoomBar.querySelector("[data-pz-value]").textContent = `${Math.round(previewZoom * 100)}%`;
    previewZoomBar.querySelector('[data-pz="out"]').disabled = previewZoom <= PREVIEW_ZOOM_STEPS[0];
    previewZoomBar.querySelector('[data-pz="in"]').disabled = previewZoom >= PREVIEW_ZOOM_STEPS.at(-1);
    try { storage.setItem(PREVIEW_ZOOM_STORAGE_KEY, String(previewZoom)); } catch {}
  };
  applyPreviewZoom();
  previewZoomBar.addEventListener("click", (event) => {
    const action = event.target.closest("[data-pz]")?.dataset.pz;
    if (!action) return;
    if (action === "fit") { previewZoom = 1; }
    else if (action === "in") { const idx = PREVIEW_ZOOM_STEPS.indexOf(previewZoom); previewZoom = idx < PREVIEW_ZOOM_STEPS.length - 1 ? PREVIEW_ZOOM_STEPS[idx + 1] : previewZoom; }
    else if (action === "out") { const idx = PREVIEW_ZOOM_STEPS.indexOf(previewZoom); previewZoom = idx > 0 ? PREVIEW_ZOOM_STEPS[idx - 1] : previewZoom; }
    applyPreviewZoom();
  });

  // 12-11 L2: 「사진만 보기」 — 머리줄 단추 · ⇧⌘E(윈도우 Ctrl+Shift+E). 켜면 카드의 이름·별표 줄을 숨기고 그림만 같은 크기 바둑판.
  // 커서를 올리면 이름(·별표·복사 단추)이 위에 작게 뜬다. 켠 상태는 5e.library.imageOnly에 기억한다.
  const imageOnlyToggle = overlay.querySelector("[data-unilib-image-only]");
  let imageOnly = (() => { try { return storage.getItem(IMAGE_ONLY_STORAGE_KEY) === "1"; } catch { return false; } })();
  const setImageOnly = (on, { remember = false } = {}) => {
    imageOnly = Boolean(on);
    root.classList.toggle("image-only", imageOnly);
    imageOnlyToggle.setAttribute("aria-pressed", String(imageOnly));
    imageOnlyToggle.title = `사진만 보기 ${imageOnly ? "끄기" : "켜기"} (${keyLabel("⇧⌘E")})`;
    if (remember) { try { storage.setItem(IMAGE_ONLY_STORAGE_KEY, imageOnly ? "1" : "0"); } catch {} }
  };
  setImageOnly(imageOnly);
  imageOnlyToggle.addEventListener("click", () => setImageOnly(!imageOnly, { remember: true }));
  globalThis.addEventListener?.("keydown", (event) => {
    if (event.code !== "KeyE" || !event.shiftKey || event.altKey || !modKey(event) || event.isComposing) return;
    if (overlay.hidden || !motion.isOpen()) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (!event.repeat) setImageOnly(!imageOnly, { remember: true });
  }, true);
  const previewToggles = [...overlay.querySelectorAll("[data-unilib-preview-toggle]")];
  const setPreviewPaneOpen = (open, { remember = false } = {}) => {
    if (isLiteMode()) open = true;
    else previewPaneOpen = open;
    root.classList.toggle("preview-hidden", !open);
    root.classList.toggle("preview-open", open);
    const label = `미리보기 칸 ${open ? "접기" : "펴기"}`;
    for (const toggle of previewToggles) { toggle.setAttribute("aria-pressed", String(open)); toggle.setAttribute("aria-label", label); toggle.setAttribute("title", `${label} (${/Mac|iPhone|iPad/u.test(globalThis.navigator?.platform || "") ? "⌘" : "Ctrl+"}\\)`); }
    if (remember && !isLiteMode()) { try { storage.setItem(PREVIEW_COLLAPSED_STORAGE_KEY, open ? "0" : "1"); } catch {} }
  };
  // ⌘\\(윈도우 Ctrl+\\): library가 떠 있으면 미리보기 칸을 접고 편다 — 뒤의 편집기 칸(panel-heads·panel-visibility)은 건드리지 않는다.
  // 하네스 옆줄(iframe)에 초점이 있을 때는 global-shortcuts.js 「초점 있는 칸 접기」가 이 함수를 부른다.
  const togglePreviewFromKey = () => {
    if (overlay.hidden || !motion.isOpen() || isLiteMode() || globalThis.matchMedia?.("(max-width: 767px)").matches) return false;
    setPreviewPaneOpen(!previewPaneOpen, { remember: true });
    return true;
  };
  { const previous = globalThis.fiveELibraryTogglePreview; globalThis.fiveELibraryTogglePreview = () => togglePreviewFromKey() || Boolean(previous?.()); }
  globalThis.addEventListener?.("keydown", (event) => {
    if (event.code !== "Backslash" || event.altKey || event.shiftKey) return;
    const mac = /Mac|iPhone|iPad/u.test(globalThis.navigator?.platform || "");
    if (!(mac ? event.metaKey : event.ctrlKey) || (mac ? event.ctrlKey : event.metaKey)) return;
    if (!togglePreviewFromKey()) return;
    event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  const setMobileFoldersOpen = (open) => {
    root.classList.toggle("folders-open", open);
    foldersToggle.setAttribute("aria-expanded", String(open));
    foldersToggle.setAttribute("aria-label", `검색 위치 ${open ? "닫기" : "열기"}`);
  };
  let activeRepresentation = "full";
  let activeFigureRepresentation = "figure:0";
  let sourcesInitialized = false;
  const knownSourceIds = new Set();
  let openEpoch = 0;
  let searchEpoch = 0;
  let searchReadiness = initialSearchReadiness;
  let pendingCatalogRefresh = false;
  let catalogUpdates = [];
  const readinessMessage = () => searchReadiness === "error"
    ? "본문 검색을 준비하지 못했습니다. 목록은 사용할 수 있습니다. 제공 자료를 다시 연결해 주세요."
    : "본문 검색 준비 중 · 지금은 파일명으로 찾을 수 있습니다.";
  const refreshCatalog = async () => {
    // Opening reads the latest catalog after settling. A background readiness
    // notification must not replace the source tree during that entrance.
    if (!motion.isOpen() || overlay.dataset.modalMotionState !== "open") return;
    if (!cropDialog.hidden) { pendingCatalogRefresh = true; return; }
    const epoch = openEpoch;
    const live = () => epoch === openEpoch && !overlay.hidden;
    await renderSources(live);
    if (live()) await runSearch({ preservePreview: true, preserveResultOrder: true, quiet: true });
  };
  let searchController = null;
  let requestSequence = 0;
  let pdfMatchIndex = 0;
  let previewEpoch = 0;
  let previewLoading = null;
  // 11-06 깜빡임: 카드를 바꿀 때 이전 미리보기를 바로 지우지 않는다. 새 그림이 0.4초 안에 오면 로딩 막대 없이 한 번에 바꾸고,
  // 늦을 때만 빈 종이·로딩 막대를 띄운다(흰 종이 → 회색 종이 → 그림으로 세 번 바뀌던 것).
  let previewLoadingTimer = 0;
  const PREVIEW_LOADING_DELAY = 400;
  const clearPreviewLoading = () => { clearTimeout(previewLoadingTimer); previewLoadingTimer = 0; previewLoading?.dispose(); previewLoading = null; };
  let continuousView = null;
  // 12-08 사용자: 흐린 미리보기를 내려 보다가 다 불러와지면 그 쪽 맨 위로 튀었다 — 같은 자료를 다시 그릴 때는 보던 자리를 지킨다.
  let shownPreviewKey = "";
  let shownPreviewRepresentation = "";
  const stageScroll = () => ({ top: stage.scrollTop, left: stage.scrollLeft, height: stage.scrollHeight, width: stage.scrollWidth });
  const restoreStageScroll = (saved) => {
    if (!saved) return;
    const sy = saved.height > 0 && stage.scrollHeight > 0 ? stage.scrollHeight / saved.height : 1;
    const sx = saved.width > 0 && stage.scrollWidth > 0 ? stage.scrollWidth / saved.width : 1;
    stage.scrollTop = saved.top * sy;
    stage.scrollLeft = saved.left * sx;
  };
  let thumbnailEpoch = 0;
  let renderedCards = new Map();
  const thumbnailQueue = createThumbnailQueue();
  let thumbnailObserver = null;
  let renderedResultCount = 0;
  let appendResultBatch = () => {};
  let currentMaterialized = null;
  let currentMaterializedIdentity = null;
  let returnFocus = null;
  let driveSettingsReturnFocus = null;
  let lastInteractionWasKeyboard = false;
  let desktopConnections = [];
  let desktopWarnings = [];
  let pendingIndexCount = 0;
  let actionBusy = false;
  let actionRevision = 0;
  let providedRetry = null;
  let cropSession = null;
  let cropDocumentFile = null;
  let cropSelectionChanged = false;
  let cropActionBusy = false;
  let cropSequence = 0;
  let cropZoom = 1;
  let cropBaseScale = 1;
  let cropFitBounds = [0, 0, 1, 1];
  let cropReturnFocus = null;
  let cropTrayExpanded = false;
  let localInstallReturnFocus = null;
  const cropPointers = new Map();
  let cropPinch = null;

  document.addEventListener("pointerdown", () => { lastInteractionWasKeyboard = false; }, true);
  document.addEventListener("keydown", () => { lastInteractionWasKeyboard = true; }, true);

  const selectedResult = () => results.find((result) => result.id === selectedId) || null;
  // 미리보기와 목록이 같은 모드를 쓴다. 목록은 이미 받은 문항 썸네일에서 잘라 PDF를 다시 읽지 않는다.
  let figureThumbnails = false;
  // 목록 전체를 한 번에 렌더하지 않고 화면에 들어온 카드만 원본에서 그린다.
  const figureJobs = new WeakMap();
  const figureResolutions = new WeakMap();
  const figureObserver = new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries) {
      if (!isIntersecting) continue;
      figureObserver.unobserve(target);
      const job=figureJobs.get(target);
      if(job)void thumbnailQueue.enqueue(job).catch(()=>{}); // 원본을 못 읽으면 먼저 그린 축소본 유지
    }
  });
  const paintFigureThumbnail = (media, image, result) => {
    const previous=media.querySelector('canvas[data-figure-thumb]');
    if (!figureThumbnails && previous) { figureObserver.unobserve(previous); previous.remove(); }
    if (!figureThumbnails || result?.cropType !== 'question' || !image.naturalWidth) return;
    // 학평 색인에는 그림 좌표가 없다. 선택한 문항뿐 아니라 보이는 목록 카드도
    // 같은 PDF 분석을 거친다. 화면 밖 카드는 스크롤로 들어올 때만 분석한다.
    if (!result.variants?.manual && !result.variants?.figures?.length && pdfUi?.resolveResult) {
      const epoch = thumbnailEpoch;
      const previousResolution = figureResolutions.get(media);
      if (previousResolution?.epoch === epoch && previousResolution.result === result) return;
      const resolution = { epoch, result };
      figureResolutions.set(media, resolution);
      const valid = () => figureThumbnails && epoch === thumbnailEpoch && media.isConnected;
      figureJobs.set(media, async () => {
        if (!valid()) { figureResolutions.delete(media); return; }
        try {
          const resolved = await pdfUi.resolveResult(result);
          if (!valid()) { figureResolutions.delete(media); return; }
          // onload와 다음 묶음 추가도 보충된 좌표를 쓰도록 검색 결과에 반영한다.
          results = results.map(value => value === result ? resolved : value);
          if (resolved.variants?.manual || resolved.variants?.figures?.length) {
            paintFigureThumbnail(media, media.querySelector('img') || image, resolved);
          } else {
            resolution.result = resolved;
          }
        } catch {
          figureResolutions.delete(media);
        }
      });
      figureObserver.observe(media);
      return;
    }
    const options = result.variants;
    const choice = result.id === selectedId ? activeFigureRepresentation : 'image';
    const variant = choice.startsWith('figure:') ? options?.figures?.[Number(choice.slice(7))] : options?.manual;
    const source = (variant || options?.manual || options?.figures?.[0])?.source;
    if (!source?.rect || source.pageNumber != null && source.pageNumber !== result.provenance?.pageNumber) return;
    const rel = rectInCrop(source.rect, options?.full?.source?.rect ?? result.provenance?.rect);
    if (!rel) return;
    const [x,y,w,h] = rel;
    const width=Math.min(960,Math.max(400,Math.ceil(media.clientWidth*(window.devicePixelRatio||1))));
    const key=JSON.stringify([libraryResultIdentity(result),result.revision,source.rect,choice,width]);
    if(previous?.dataset.figureThumb===key) {
      if (previous.dataset.quality !== 'preview') {
        figureObserver.unobserve(previous);
        previous.remove();
      } else return;
    }
    if(previous){figureObserver.unobserve(previous);previous.remove();}
    const iw=image.naturalWidth, ih=image.naturalHeight, scale=Math.min(1,640/Math.max(w*iw,h*ih));
    const canvas = document.createElement('canvas');
    canvas.dataset.figureThumb = key;
    canvas.width=Math.max(1,Math.round(w*iw*scale));
    canvas.height=Math.max(1,Math.round(h*ih*scale));
    canvas.getContext('2d').drawImage(image,x*iw,y*ih,w*iw,h*ih,0,0,canvas.width,canvas.height);
    media.append(canvas);
    const epoch=thumbnailEpoch;
    const valid=()=>figureThumbnails && epoch===thumbnailEpoch && canvas.isConnected;
    figureJobs.set(canvas,async()=>{
      if(!valid())return;
      const activeProvider=await provider();
      if(!valid())return;
      const cacheKey=JSON.stringify([key,activeProvider.revision]);
      let pending=figurePreviewCache.get(cacheKey);
      if(!pending){
        // 각 카드는 독립된 요청이다. 오른쪽 미리보기의 취소 신호를 공유하지 않는다.
        pending=(async()=>{
          const opts={preview:true,continuous:true,previewPixelWidth:width};
          const part=resultForRepresentation(result,choice);
          try {
            const value=await activeProvider.materialize(part,{...opts,representation:materializationRepresentation(result,choice)});
            return {src:resultImage({},value)};
          } catch(error) {
            if(error.name==='AbortError'||result.provenance?.provider!=='pdf')throw error;
            // 공급자가 별도 그림 좌표를 확인할 수 없으면 검증된 문항 안에서만 자른다.
            const value=await activeProvider.materialize(result,{...opts,representation:'full',previewPixelWidth:Math.min(1600,Math.ceil(width/w))});
            return {src:resultImage({},value),crop:rel};
          }
        })();
        figurePreviewCache.set(cacheKey,pending);
        pending.catch(()=>{if(figurePreviewCache.get(cacheKey)===pending)figurePreviewCache.delete(cacheKey);});
      }
      const {src,crop=[0,0,1,1]}=await pending;
      if(!valid()||!src)return;
      const hi=new Image();
      hi.src=src;
      await hi.decode();
      if(!valid())return;
      const [left,top,cw,ch]=crop.map((n,i)=>n*(i%2?hi.naturalHeight:hi.naturalWidth));
      const factor=Math.min(1,1200/Math.max(cw,ch));
      canvas.width=Math.max(1,Math.round(cw*factor));
      canvas.height=Math.max(1,Math.round(ch*factor));
      canvas.getContext('2d').drawImage(hi,left,top,cw,ch,0,0,canvas.width,canvas.height);
      canvas.dataset.quality='preview';
    });
    figureObserver.observe(canvas);
  };
  function syncThumbnailCrops() {
    const scroller = overlay.querySelector(".unilib-result-scroll");
    const scrollBefore = scroller.scrollTop;
    // 목록 보기 방식은 사용자 선택을 유지한다. 그림 없는 문항의 미리보기 폴백과 분리한다.
    for (const result of results) {
      const media = renderedCards.get(result.id)?.item.querySelector('.unilib-thumb');
      if (!media) continue;
      const image = media.querySelector('img');
      // 모드 전환 시 이전 figure canvas가 남지 않게 — full로 돌아가면 canvas 제거, 아니면 갱신.
      if (!figureThumbnails) {
        const old = media.querySelector('canvas[data-figure-thumb]');
        if (old) { figureObserver.unobserve(old); old.remove(); }
      } else if (image) {
        paintFigureThumbnail(media, image, result);
      }
    }
    scroller.scrollTop = scrollBefore;
  }
  const selectedActiveResult = () => {
    const result = selectedResult();
    if (cropSession && result && cropSession.resultId === result.id) {
      return pdfFilePageResult(result, cropSession.pageNumber);
    }
    return continuousView && result && continuousView.resultId === result.id
      ? pdfFilePageResult(result, continuousView.visiblePage)
      : activePdfPageResult(result, pdfMatchIndex);
  };
  const selectedVariantResult = () => resultForRepresentation(selectedResult(), activeRepresentation);
  const actionButtons = () => [...overlay.querySelectorAll("[data-unilib-insert],[data-unilib-clip],[data-unilib-here],[data-unilib-ai],[data-unilib-graph]")];
  const acceptedAssetsKey = () => [...acceptedAssets.keys()].join("\u0000");
  const invalidateAction = () => { actionRevision += 1; };
  const activePageNumber = () => continuousView && continuousView.resultId === selectedId ? continuousView.visiblePage : null;
  const snapshotAction = () => Object.freeze({ selectedId, acceptedAssetsKey: acceptedAssetsKey(), acceptedAssetIds: Object.freeze([...acceptedAssets.keys()]), representation: activeRepresentation, selectedFigure: activeFigureRepresentation, activePage: activePageNumber(), revision: actionRevision, options: Object.freeze(getPartOptions()), open: !overlay.hidden });
  const actionIsCurrent = (snapshot) => libraryActionSnapshotIsCurrent(snapshot, { selectedId, acceptedAssetsKey: acceptedAssetsKey(), representation: activeRepresentation, selectedFigure: activeFigureRepresentation, activePage: activePageNumber(), revision: actionRevision, open: !overlay.hidden });
  const resultForActionSnapshot = (snapshot) => {
    const result = results.find((item) => item.id === snapshot.selectedId);
    return Number.isInteger(snapshot.activePage) ? pdfFilePageResult(result, snapshot.activePage) : result;
  };
  // 지금 보는 것(문항 그림·PDF 쪽·이미지)을 꺼내 쓸 수 있는지 — 「클립보드에 복사」·「AI」·「이 문항에 넣기」가 같은 조건으로 켜진다.
  const currentActionAllowed = () => {
    const result = selectedActiveResult();
    return Boolean(result && usableActionRepresentation(result, activeRepresentation, activeFigureRepresentation));
  };
  // PDF 탭에서 시험지 PDF 전체 쪽을 보고 있을 때는 「PDF에서 자르기」·「시험지 통째로 변환」만 남기고
  // 클립보드 복사·AI 이미지/그래프·캔버스 삽입·이 문항에 넣기 단추는 숨긴다.
  const isPdfTabView = () => !bookmarkView && activeTypes.length === 1 && activeTypes[0] === "pdf";
  const updateAiActionAvailability = () => {
    const pdfOnly = isPdfTabView();
    const aiAllowed = currentActionAllowed();
    overlay.querySelector("[data-unilib-ai]").disabled = actionBusy || !aiAllowed || (typeof openAi !== "function" && typeof openIndependentReferences !== "function" && !referenceConsumer);
    const graphMode = referenceConsumer?.kind === 'graph';
    const graph = overlay.querySelector('[data-unilib-graph]');
    // 11-14 시안 review-1114b 17번: 이 단추는 그래프 원본을 고르러 온 때(「그래프 원본으로 선택」)만 보인다.
    graph.hidden = !graphMode;
    graph.textContent = graphMode ? '그래프 원본으로 선택' : '그래프';
    graph.disabled = actionBusy || !aiAllowed;
    overlay.querySelector('[data-unilib-ai]').hidden = graphMode || pdfOnly;
    // 1.7.3: 「작업대에 넣으면 …」 안내 줄은 없앴다. 그래프 원본 고르기에서만 자르기 안내를 보인다.
    const help = overlay.querySelector("[data-unilib-ai-help]");
    help.textContent = "PDF에서 그래프 영역을 크롭한 뒤 원본으로 선택하세요.";
    help.hidden = !(graphMode && !aiAllowed && selectedActiveResult()?.provenance?.provider === "pdf");
    overlay.querySelector("[data-unilib-ai]").title = "지금 보는 그림을 AI 이미지/그래프 작업으로 보냅니다";
    syncSpaceAction();
  };
  // 5E_exam·5E_hwp에서 열었을 때만 보이는 「이 문항에 넣기 ↩」(5E_hwp는 「한글에 넣기」).
  function syncHereButton(allowed = currentActionAllowed()) {
    const here = overlay.querySelector("[data-unilib-here]");
    const shown = (opener === "exam" || opener === "hwp") && !isPdfTabView();
    here.hidden = !shown;
    here.querySelector("[data-unilib-here-label]").textContent = opener === "hwp" ? "한글에 넣기" : "이 문항에 넣기";
    here.title = opener === "hwp" ? "고른 그림을 5E_hwp 커서 자리에 넣습니다 (↩)" : "고른 그림을 이 문항의 그림 칸에 넣습니다 (↩)";
    here.disabled = actionBusy || !allowed || (opener === "hwp" ? typeof sendTo !== "function" : !referenceConsumer);
    root.dataset.libraryOpener = opener;
    // 12-12: 하단 인용 버튼 — 문항 하나가 보이고 있을 때(단일 선택)
    const quoteBtn = overlay.querySelector("[data-unilib-quote]");
    if (quoteBtn) {
      const result = selectedActiveResult?.();
      const isQuestion = result?.kind === "crop" && result.cropType === "question";
      quoteBtn.hidden = !isQuestion || isPdfTabView();
      quoteBtn.disabled = actionBusy || !isQuestion;
    }
  }
  function syncSpaceAction() {
    loadSpaceActionStyle();
    const identity = libraryResultIdentity(selectedActiveResult());
    // 가선택: 자르기 창은 「추가」(그리는 중) → 「이 문항에 넣기」(5E_exam·5E_hwp) 또는 「클립보드에 넣기」.
    // 라이브러리는 5E_exam·5E_hwp에서 열면 「이 문항에 넣기」, 그 밖에는 「PDF에서 자르기」(PDF가 아니면 「클립보드에 복사」).
    const intoHere = opener === "exam" || opener === "hwp";
    const mainButton = () => {
      const here = overlay.querySelector("[data-unilib-here]"), adjust = overlay.querySelector("[data-unilib-adjust]");
      if (intoHere && !here.hidden && !here.disabled) return here;
      return !adjust.hidden ? adjust : overlay.querySelector("[data-unilib-clip]");
    };
    // 아래 단추 배치: 그림에서 열고 「PDF에서 자르기」가 있으면 AI 단추가 둘째 줄을 다 쓴다(시안 c4-buttons).
    const aiWide = String(!intoHere && overlay.querySelector("[data-unilib-quote]").hidden && !overlay.querySelector("[data-unilib-adjust]").hidden);
    if (root.dataset.aiWide !== aiWide) root.dataset.aiWide = aiWide;
    // 자르기 창이 열려 있으면 가선택은 영역 옆 막대의 주 단추다(공통 자르기 부품) — 아래 단추에는 표시하지 않는다.
    const button = !cropDialog.hidden ? null : mainButton();
    markSpaceAction(overlay, actionBusy || cropActionBusy || cropSession?.viewOnly && !cropDialog.hidden ? null : button);
  }
  const runLibraryAction = async (work) => {
    if (actionBusy) return;
    actionBusy = true;
    actionButtons().forEach((button) => { button.disabled = true; });
    syncSpaceAction();
    const snapshot = snapshotAction();
    try {
      await work(snapshot, () => actionIsCurrent(snapshot));
    } catch (error) {
      if (actionIsCurrent(snapshot)) setStatus(`작업 실패: ${error instanceof Error ? error.message : error}`, true);
    } finally {
      actionBusy = false;
      if (motion.isOpen()) {
        renderCropTray();
        void renderPreview();
      }
    }
  };
  const setStatus = (message, error = false) => {
    const status = overlay.querySelector("[data-unilib-status]");
    status.textContent = message;
    status.classList.toggle("is-error", error);
  };
  const setResultState = (state, message = "") => {
    const host = overlay.querySelector("[data-unilib-result-state]");
    host.hidden = state === "ready";
    host.dataset.state = state;
    host.querySelector("[data-unilib-result-state-message]").textContent = message;
    host.querySelector("[data-unilib-result-retry]").hidden = state !== "error";
    list.setAttribute("aria-busy", String(state === "loading"));
    resultDots.hidden = state !== 'loading';
    if (state === 'loading' && !results.length && !list.querySelector('.unilib-result-placeholder')) {
      list.replaceChildren(...Array.from({length:6}, () => {
        const item = document.createElement('li'); item.className = 'unilib-result-placeholder';
        item.setAttribute('aria-hidden', 'true'); item.innerHTML = '<div></div><i></i><i></i>'; return item;
      }));
    } else if (state !== 'loading') list.querySelectorAll('.unilib-result-placeholder').forEach(node => node.remove());
  };
  const setPreviewLoading = () => {
    clearPreviewLoading();
    continuousView?.loading.forEach(pending => pending.dispose());
    continuousView = null;
    const paper = createPreviewPaper();
    stage.replaceChildren(paper);
    previewLoading = createLibraryPreviewLoading(stage, paper);
  };
  const setProvidedStatus = (message, error = false) => {
    const host = overlay.querySelector("[data-unilib-provided-status]");
    host.hidden = !error;
    host.classList.toggle("is-error", error);
    host.querySelector("[data-unilib-provided-status-message]").textContent = message;
    host.querySelector("[data-unilib-provided-retry]").hidden = !error || typeof providedRetry !== "function";
  };
  const setFolderLoading = (state, message = "") => {
    const host = overlay.querySelector("[data-unilib-folder-loading]");
    const loading = state === "loading";
    host.hidden = state === "ready";
    host.dataset.state = state;
    host.querySelector("[data-unilib-folder-loading-title]").textContent = loading
      ? "라이브러리 폴더를 불러오는 중"
      : "라이브러리 폴더를 불러오지 못했습니다.";
    host.querySelector("[data-unilib-folder-loading-detail]").textContent = loading
      ? "자료 수에 따라 잠시 걸릴 수 있습니다."
      : message;
    tree.hidden = state !== "ready";
    tree.setAttribute("aria-busy", String(loading));
  };
  // 1.8.0 B6(태그 21~23): 내 자료 폴더 오류를 작은 ⚠로 표시, 누르면 팝오버.
  let localFolderErrorMessage = "";
  const localErrorPop = overlay.querySelector("[data-unilib-local-error-pop]");
  const setLocalFolderError = (message = "") => {
    localFolderErrorMessage = message;
    // ⚠ 배지는 localGroupRows가 다시 그릴 때 반영한다.
    if (!message) closeLocalErrorPop();
  };
  const openLocalErrorPop = (anchor) => {
    if (!localFolderErrorMessage) return;
    const desc = localErrorPop.querySelector("[data-unilib-local-error-desc]");
    desc.textContent = "폴더가 옮겨졌거나 이름이 바뀌었을 수 있어요.";
    localErrorPop.querySelector("[data-unilib-local-error-raw]").textContent = localFolderErrorMessage;
    localErrorPop.hidden = false;
    // 위치: ⚠ 단추 아래
    if (anchor) {
      const foldersRect = overlay.querySelector(".unilib-folders").getBoundingClientRect();
      const rect = anchor.getBoundingClientRect();
      localErrorPop.style.top = `${rect.bottom - foldersRect.top + 4}px`;
      localErrorPop.style.left = `${Math.max(8, rect.left - foldersRect.left - 120)}px`;
    }
  };
  const closeLocalErrorPop = () => { localErrorPop.hidden = true; };
  localErrorPop.querySelector("[data-unilib-local-error-retry]").addEventListener("click", () => {
    closeLocalErrorPop();
    void open(returnFocus);
  });
  localErrorPop.querySelector("[data-unilib-local-error-repick]").addEventListener("click", async () => {
    closeLocalErrorPop();
    if (!desktopLibrary?.pickFolder) return;
    try {
      const connection = await desktopLibrary.pickFolder();
      if (!connection?.connectionId) return;
      if (localGroupOff()) { localGroup = { on: true, remembered: {} }; saveLocalGroup(); }
      openSourceGroups.add("local");
      await refreshDesktopSources(true);
      await runSearch();
    } catch (error) {
      setStatus(`내 자료 폴더 연결 실패: ${error instanceof Error ? error.message : error}`, true);
    }
  });
  overlay.addEventListener("pointerdown", (event) => { if (!localErrorPop.hidden && !localErrorPop.contains(event.target) && !event.target.closest("[data-unilib-local-error-warn]")) closeLocalErrorPop(); }, true);
  const followBackgroundIndexing = (snapshot, isCurrent = () => !overlay.hidden) => {
    if (!snapshot?.backgroundIndexing || typeof snapshot.backgroundIndexing.then !== "function") return;
    void snapshot.backgroundIndexing.then(async () => {
      if (!isCurrent()) return;
      await refreshDesktopSources(false, isCurrent);
      if (!isCurrent()) return;
      await runSearch({ preservePreview: true, quiet: true });
    }).catch((error) => {
      if (isCurrent()) setStatus(`백그라운드 색인 실패: ${error instanceof Error ? error.message : error}`, true);
    });
  };

  async function provider() { return getProvider(); }

  let renderedSourceProvider = null, renderedSourceRevision = null, renderedSourceKey = '';
  let sourceGroupRoots = {};
  let resultSections = null, resultTotal = null, kindTotals = null;
  const updateTabCounts = (key) => {
    const totals = kindTotals?.key === key ? kindTotals.totals : {};
    overlay.querySelectorAll("[data-unilib-type]").forEach((button) => {
      const type = button.dataset.unilibType;
      let small = button.querySelector("small");
      const value = type === "all" ? (Object.keys(totals).length ? Object.values(totals).reduce((sum, n) => sum + (n ?? 0), 0) : null) : totals[type];
      if (value == null) { small?.remove(); return; }
      if (!small) { small = document.createElement("small"); button.append(small); }
      small.textContent = value.toLocaleString("ko-KR");
    });
  };
  const groupEnabled = { provided: true, drive: true, local: true };
  let sourceOriginById = new Map();
  // 1.7.3 시안 4장: 「로컬 폴더」 묶음 스위치. 끄면 연결한 폴더를 모두 검색에서 빼고, 폴더마다 켜 두었던 상태를 기억했다가 다시 켤 때 되돌린다.
  let localGroup = readLocalGroup(storage);
  const saveLocalGroup = () => { try { storage.setItem(LOCAL_GROUP_KEY, JSON.stringify(localGroup)); } catch {} };
  const localGroupOff = () => localGroup.on === false;
  function localGroupRows(roots) {
    const open = openSourceGroups.has("local"), on = !localGroupOff() && (roots.length === 0 || roots.some((item) => item.checked));
    groupEnabled.local = on;
    const head = document.createElement("li");
    head.className = "unilib-tree-group unilib-local-group";
    head.dataset.sourceGroup = "local";
    head.classList.toggle("is-off", !on && roots.length > 0);
    head.classList.toggle("is-open", open);
    const summary = roots.length ? `연결한 폴더 ${roots.length}개` : desktopLibrary?.pickFolder ? "연결한 폴더 없음" : "설치형 5E에서 연결";
    const warnBadge = localFolderErrorMessage ? `<button type="button" class="unilib-local-error-warn" data-unilib-local-error-warn aria-label="내 자료 오류" title="내 자료 폴더를 열 수 없어요">⚠</button>` : "";
    head.innerHTML = `<button type="button" class="unilib-group-open" data-source-group-open="local" aria-expanded="${open}" title="내 자료 — 연결한 폴더 켜고 끄기"><span class="unilib-group-icon">${ICONS.folder}</span><span class="unilib-group-text"><strong>내 자료</strong><small>${escapeHtml(localFolderErrorMessage ? "못 불러옴" : summary)}</small></span><span class="unilib-chevron" aria-hidden="true">›</span></button>${warnBadge}`
      + (roots.length ? `<button type="button" class="unilib-switch" role="switch" data-source-group-switch="local" aria-checked="${on}" aria-label="내 자료 ${on ? "끄기" : "켜기"}" title="내 자료 ${on ? "끄기 — 끄면 연결한 폴더의 자료를 검색하지 않습니다" : "켜기"}"><i></i></button>` : "");
    const rows = [head];
    roots.forEach((root, index) => {
      const row = document.createElement("li");
      row.className = "unilib-local-folder";
      row.classList.toggle("is-group-collapsed", !open);
      const folderOn = Boolean(root.checked) && on;
      const meta = root.pdf ? `PDF ${root.pdf}개` : root.image ? `그림 ${root.image}개` : "";
      row.innerHTML = `<div class="unilib-local-folder-row${folderOn ? "" : " is-off"}">${ICONS.folder}<span class="unilib-local-folder-name" title="${escapeHtml(root.label || "")}">${escapeHtml(root.label || "폴더")}</span>${meta ? `<small>${meta}</small>` : ""}<button type="button" class="unilib-switch" role="switch" data-local-folder-switch="${index}" aria-checked="${folderOn}" aria-label="${escapeHtml(root.label || "폴더")} ${folderOn ? "끄기" : "켜기"}"><i></i></button></div>`;
      rows.push(row);
    });
    const add = document.createElement("li");
    add.className = "unilib-local-folder unilib-local-add";
    add.classList.toggle("is-group-collapsed", !open);
    // 「＋ 폴더 연결」은 예전 머리줄의 메뉴(Google Drive 연결 · 내 컴퓨터 폴더 연결)를 그대로 옮겨 온다 — 웹판은 설치형 안내로 간다.
    if (locationAdd) { locationAdd.open = false; add.append(locationAdd); }
    rows.push(add);
    return rows;
  }
  // 로컬 폴더 하나(또는 묶음 전체)를 켜고 끈다. 설치판 폴더는 앱 쪽 선택, 웹에서 가져온 그림 묶음은 검색 위치 목록.
  async function setLocalRoot(root, on, sources) {
    if (root.desktop) { await desktopLibrary?.setFolderSelection(root.desktop.folderId, on); return; }
    const affected = descendantLeafIds(root.id, sources);
    if (!affected.length) affected.push(root.id);
    affected.forEach((id) => on ? enabledSources.add(id) : enabledSources.delete(id));
    on ? excludedSourceGroups.delete(root.id) : excludedSourceGroups.add(root.id);
  }
  const openSourceGroups = new Set();
  const sourceTreeKey = () => JSON.stringify([[...(enabledSources || [])].sort(),[...expandedSources].sort(),[...excludedSourceGroups].sort(),desktopConnections]);
  async function renderSources(isCurrent = () => true) {
    const activeProvider = await provider();
    if (!isCurrent()) return false;
    if (renderedSourceProvider === activeProvider && renderedSourceRevision === activeProvider.revision
      && renderedSourceKey === sourceTreeKey()) return true;
    const sources = activeProvider.getSources();
    const yearStart = overlay.querySelector("[data-unilib-year-start]");
    const yearEnd = overlay.querySelector("[data-unilib-year-end]");
    const filterOptions = activeProvider.getExamFilterOptions?.();
    const years = filterOptions?.academicYears
      ?? [...new Set((activeProvider.search({ query: "", kinds: ["crop"], limit: Number.MAX_SAFE_INTEGER }) ?? []).map((result) => result.metadata?.academicYear).filter(Number.isInteger))].sort((a, b) => b - a);
    const selectedStart = yearStart.value;
    const selectedEnd = yearEnd.value;
    yearStart.replaceChildren(new Option("시작", ""), ...years.map((year) => new Option(`${year}`, String(year))));
    yearEnd.replaceChildren(new Option("끝", ""), ...years.map((year) => new Option(`${year}`, String(year))));
    yearStart.value = years.includes(Number(selectedStart)) ? selectedStart : "";
    yearEnd.value = years.includes(Number(selectedEnd)) ? selectedEnd : "";
    const containers = new Set(["group", "category", "folder"]);
    if (!enabledSources) enabledSources = new Set(sources.filter((source) => !containers.has(source.kind)).map((source) => source.id));
    else if (!sourcesInitialized) {
      // 처음 그릴 때: 저장해 둔 「이미 본 자료」에 없던 자료는 새 자료라 켠다. 예전 형식(known 없음)이면 자료팩에서 온 자료
      // (평가원·학평, 이름에 |4:pack|)는 모두 새 자료로 본다 — 예전에는 자료팩이 처음 그린 뒤에 들어와 늘 새 자료로 켜졌는데,
      // 시작 때 미리 불러 두면서(11-09) 처음부터 들어와 있게 되어 평가원이 통째로 꺼진 채 남았다(「유도 기전력」 평가원 0개).
      // 예전 형식의 폴더 제외도 비운다 — 예전에는 자료팩이 늦게 들어와 이 제외가 실제로 적용된 적이 없었다(사용자 설치본에 9월 말
      // 「5E 제공 › 기출문제」 제외가 남아 있었는데 평가원 결과는 보였다). 지금 보던 화면 그대로 옮기고, 이후로는 새 형식으로 정확히 기억한다.
      if (!storedSources.known) excludedSourceGroups.clear();
      const known = storedSources.known ?? new Set(sources.filter((source) => !/\|4:pack\|/u.test(String(source.id)) || enabledSources.has(source.id)).map((source) => source.id));
      includeNewLibrarySources(enabledSources, known, sources, excludedSourceGroups);
      for (const id of known) knownSourceIds.add(id);
    } else {
      includeNewLibrarySources(enabledSources, knownSourceIds, sources, excludedSourceGroups);
    }
    for (const source of sources) if (!containers.has(source.kind)) knownSourceIds.add(source.id);
    sourcesInitialized = true;
    const fragment = document.createDocumentFragment();
    const appendTreeNode = ({ id, name, counts = null, checked, indeterminate, children = [], depth = 0, desktop = null, container = false, file = false }, parent) => {
      if (!treeExpansionInitialized && depth === 0) expandedSources.add(id);
      const item = document.createElement("li");
      item.className = `unilib-tree-item${desktop ? " is-desktop-folder" : ""}${file ? " is-file" : ""}`;
      item.style.setProperty("--unilib-tree-depth", String(depth));
      const row = document.createElement("div");
      row.className = "unilib-tree-row";
      const hasChildren = children.length > 0;
      const expanded = hasChildren && expandedSources.has(id);
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "unilib-tree-toggle";
      toggle.dataset.treeToggle = id;
      toggle.disabled = !hasChildren;
      toggle.setAttribute("aria-label", `${name} ${expanded ? "접기" : "펼치기"}`);
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.innerHTML = hasChildren ? ICONS.chevron : "";
      const label = document.createElement("label");
      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = checked;
      check.indeterminate = indeterminate;
      if (desktop) {
        check.dataset.desktopFolderId = desktop.folderId;
        check.dataset.connectionId = desktop.connectionId;
      } else check.dataset.sourceId = id;
      const icon = document.createElement("span");
      icon.className = "unilib-tree-icon";
      icon.innerHTML = file ? ICONS.file : ICONS.folder;
      const text = document.createElement("span");
      text.className = "unilib-tree-label";
      const visibleName = visibleLibraryName(name);
      text.textContent = visibleName;
      const tooltip = counts ? `${visibleName} · 하위 폴더 포함 PDF ${counts.pdf}개 · 이미지 ${counts.image}개` : visibleName;
      text.title = tooltip;
      label.title = tooltip;
      row.title = tooltip;
      label.append(check, icon, text);
      if (file) {
        label.dataset.browseSource = id;
        label.title = `${visibleName} 페이지 열기`;
      }
      row.append(toggle, label);
      item.append(row);
      if (hasChildren) {
        const childList = document.createElement("ul");
        childList.hidden = !expanded;
        children.forEach((child) => appendTreeNode({ ...child, depth: depth + 1 }, childList));
        item.append(childList);
      }
      parent.append(item);
    };
    // 11-05: 검색 위치를 어디서 왔는지로 묶는다 — 5E 제공 / 내 구글 드라이브 / 이 맥. 묶음 스위치를 끄면 그 묶음 전체를
    // 검색에서 빼고, 「5E 제공」을 끄면 학평 자료도 아예 불러오지 않는다(prepareSearch).
    const groupFragments = { provided: document.createDocumentFragment(), drive: document.createDocumentFragment(), local: document.createDocumentFragment() };
    const groupRoots = { provided: [], drive: [], local: [] };
    const desktopRootNames = new Set();
    if (desktopLibrary) {
      for (const connection of desktopConnections) {
        const treeResult = await desktopLibrary.folderTree(connection.connectionId);
        const projectDesktop = (node) => ({
          id: `desktop:${node.folderId}`,
          name: node.name,
          counts: { pdf: node.documentCount || 0, image: node.imageCount || 0, page: 0, question: 0 },
          container: true,
          checked: node.selected,
          indeterminate: node.selection === "partial",
          desktop: { folderId: node.folderId, connectionId: connection.connectionId },
          children: (node.children || []).map(projectDesktop),
        });
        const projected = projectDesktop(treeResult.tree);
        desktopRootNames.add(projected.name);
        groupRoots.local.push({ desktop: projected.desktop, key: `desktop:${projected.desktop.folderId}`, label: visibleLibraryName(projected.name), pdf: projected.counts.pdf, image: projected.counts.image, checked: projected.checked || projected.indeterminate });
        appendTreeNode(projected, groupFragments.local);
      }
    }
    const { roots } = indexLibrarySources(sources);
    const projectProvider = (node) => {
      const selection = sourceSelection(node.id, sources, enabledSources);
      const children = node.children.map(projectProvider);
      return {
        id: node.id,
        name: node.label,
        counts: sourceCountBreakdown(node),
        container: node.kind !== "source",
        file: node.kind === "source" && children.length === 0 && /\.pdf$/iu.test(node.label),
        ...selection,
        children,
      };
    };
    for (const source of roots) {
      if (source.origin === "local" && desktopRootNames.has(source.label)) continue;
      const group = libraryRootGroup(source);
      const projected = projectProvider(source);
      groupRoots[group].push({ id: source.id, key: source.id, label: visibleLibraryName(source.label), pdf: projected.counts?.pdf || 0, image: projected.counts?.image || 0, checked: projected.checked || projected.indeterminate });
      appendTreeNode(projected, groupFragments[group]);
    }
    sourceGroupRoots = groupRoots;
    sourceOriginById = new Map(sources.map((source) => [source.id, source.origin]));
    for (const [group, label, note] of LIBRARY_ROOT_GROUPS) {
      // 1.7.3 시안 4장: 「로컬 폴더」 줄은 연결한 폴더가 없어도 늘 둔다(웹판은 펼치면 설치형 안내로 가는 「＋ 폴더 연결」).
      if (group === "local") { fragment.append(...localGroupRows(groupRoots.local)); continue; }
      if (!groupRoots[group].length) continue;
      const on = groupRoots[group].some((item) => item.checked);
      groupEnabled[group] = on;
      const head = document.createElement("li");
      head.className = "unilib-tree-group";
      head.dataset.sourceGroup = group;
      head.classList.toggle("is-off", !on);
      const open = openSourceGroups.has(group), names = groupRoots[group].filter((item) => item.checked).map((item) => item.label).filter(Boolean);
      const summary = on ? (names.join(" · ") || note) : "꺼짐 · 불러오지 않음";
      head.classList.toggle("is-open", open);
      head.innerHTML = `<button type="button" class="unilib-group-open" data-source-group-open="${group}" aria-expanded="${open}" title="${label} — 안의 폴더 고르기"><span class="unilib-group-icon">${GROUP_ICONS[group]}</span><span class="unilib-group-text"><strong>${label}</strong><small>${escapeHtml(summary)}</small></span><span class="unilib-chevron" aria-hidden="true">›</span></button><button type="button" class="unilib-switch" role="switch" data-source-group-switch="${group}" aria-checked="${on}" aria-label="${label} ${on ? "끄기" : "켜기"}" title="${label} ${on ? "끄기 — 끄면 이 묶음은 검색하지 않고 파일도 불러오지 않습니다" : "켜기"}"><i></i></button>`;
      for (const item of groupFragments[group].children) item.classList.toggle("is-group-collapsed", !open);
      for (const item of groupFragments[group].children) item.classList.toggle("is-group-off", !on);
      fragment.append(head, groupFragments[group]);
    }
    tree.replaceChildren(fragment);
    treeExpansionInitialized = true;
    try { storage.setItem(TREE_STORAGE_KEY, JSON.stringify([...expandedSources])); } catch {}
    const selectedCount = enabledSources.size;
    overlay.querySelector("[data-unilib-location-summary]").textContent = selectedCount ? `검색 위치 ${selectedCount}곳` : "검색 위치 없음";
    setSearchPaneOpen(searchPaneOpen);
    renderedSourceProvider = activeProvider;
    renderedSourceRevision = activeProvider.revision;
    renderedSourceKey = sourceTreeKey();
    return true;
  }

  const searchIsCurrent = (ownEpoch, signal) => ownEpoch === searchEpoch && !signal.aborted && !overlay.hidden;

  let prepareVisibleThumbnails = () => [];
  const waitForFirstResultPaint = async (ownEpoch, signal) => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    if (!searchIsCurrent(ownEpoch, signal)) return false;
    const cohort = prepareVisibleThumbnails();
    const settled = () => cohort.every((media) => !media.isConnected || media.dataset.thumbnailState !== "loading");
    if (!settled()) {
      await new Promise((resolve, reject) => {
        const cleanup = () => {
          observer.disconnect();
          clearTimeout(timeout);
          signal.removeEventListener("abort", abort);
        };
        const finish = () => { cleanup(); resolve(); };
        const abort = () => { cleanup(); resolve(); };
        const observer = new MutationObserver(() => { if (settled()) finish(); });
        const timeout = setTimeout(() => { cleanup(); reject(new Error("미리보기를 불러오는 시간이 너무 오래 걸립니다.")); }, 20_000);
        observer.observe(list, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-thumbnail-state"] });
        signal.addEventListener("abort", abort, { once: true });
        if (settled()) finish();
      });
    }
    return searchIsCurrent(ownEpoch, signal);
  };

  const snapshotResultViewport = () => {
    const scroller = overlay.querySelector(".unilib-result-scroll");
    const cardBounds = list.querySelector('[aria-selected="true"]')?.getBoundingClientRect();
    const scrollBounds = scroller.getBoundingClientRect();
    return {
      identity: libraryResultIdentity(selectedActiveResult()), renderedCount: renderedResultCount, scrollTop: scroller.scrollTop,
      selectedOffset: cardBounds && cardBounds.bottom > scrollBounds.top && cardBounds.top < scrollBounds.bottom
        ? cardBounds.top - scrollBounds.top : null,
    };
  };
  let closedResultViewport = null;
  let restoringResultViewport = null;

  // 12-08 밤 사용자 「내 폴더 파일을 열면 첫 쪽이나 엉뚱한 쪽으로 간다」: 뒤에서 자료가 늘어 다시 찾을 때, 고른 쪽 카드가
  // 새 목록에 없으면(쪽을 내리며 보다 생긴 카드·맞은 쪽만 보이는 검색) 첫 결과로 바뀌었다. 같은 파일이 목록에 있으면 그 쪽 카드를 다시 넣는다.
  function keepSelectedPdfPage(previous) {
    const pageNumber = previous?.provenance?.pageNumber, documentId = previous?.provenance?.documentId;
    if (previous?.kind !== "pdf" || !Number.isInteger(pageNumber) || !documentId) return false;
    if (results.some((item) => item.id === previous.id)) return selectedId === previous.id;
    const sameDocument = results.filter((item) => item.kind === "pdf" && item.provenance?.documentId === documentId);
    if (!sameDocument.length) return false;
    const samePage = sameDocument.find((item) => item.provenance?.pageNumber === pageNumber);
    if (samePage) { selectedId = samePage.id; return true; }
    const base = sameDocument[0];
    const next = { ...pdfFilePageResult(base, pageNumber), id: previous.id, matches: [], subtitle: previous.subtitle || `${base.title} · ${pageNumber}쪽` };
    const following = results.findIndex((item) => item.kind === "pdf" && item.provenance?.documentId === documentId && item.provenance?.pageNumber > pageNumber);
    results.splice(following >= 0 ? following : results.lastIndexOf(sameDocument[sameDocument.length - 1]) + 1, 0, next);
    selectedId = next.id;
    return true;
  }

  let lastKeptQuery = null;
  async function runSearch({ preservePreview = false, retainedViewport = null, preserveResultOrder = false, quiet = false } = {}) {
    const previousSelected = selectedResult();
    const previousViewport = preservePreview ? retainedViewport ?? snapshotResultViewport() : null;
    const previousIdentity = previousViewport?.identity ?? null;
    const previousScroll = previousViewport?.scrollTop ?? 0;
    const previousRenderedCount = previousViewport?.renderedCount ?? 0;
    const previousCardOffset = previousViewport?.selectedOffset ?? null;
    const scroller = overlay.querySelector(".unilib-result-scroll");
    const restoreSelectionOffset = () => {
      if (previousCardOffset == null) return;
      const card = list.querySelector(`[data-result-id="${CSS.escape(selectedId)}"]`);
      if (card) scroller.scrollTop += card.getBoundingClientRect().top - scroller.getBoundingClientRect().top - previousCardOffset;
    };
    if (!preservePreview) invalidateAction();
    // 11-29: 뒤에서 자료가 늘어 같은 검색을 다시 돌릴 때(quiet)는 이미 보이는 목록·썸네일·로딩 표시를 처음 상태로 되돌리지 않는다
    // — 전에는 열고 1~2초 뒤, 창에 다시 돌아올 때마다 「불러오는 중」·빛줄기·썸네일이 한 번 더 켜져 깜박였다.
    // 받지 못한 썸네일이 있으면 조용히 넘기지 않는다 — 다시 받는 동안 「불러오는 중」을 보여 주는 것이 맞다.
    const background = quiet && preservePreview && results.length > 0 && Boolean(list.querySelector(".unilib-result-row"))
      && !list.querySelector('.unilib-thumb[data-thumbnail-state="error"]');
    if (!background) libraryLoading.begin();
    const totalBefore = background ? resultTotal : null;
    const ownEpoch = ++searchEpoch;
    searchController?.abort();
    searchController = new AbortController();
    const signal = searchController.signal;
    if (!background) {
      thumbnailEpoch += 1;
      figureObserver.disconnect();
      thumbnailQueue.clear();
      thumbnailObserver?.disconnect();
    }
    const requestId = `unilib-${++requestSequence}`;
    if (!background) {
      list.dataset.stale="true";
      overlay.querySelector(".unilib-result-scroll").scrollTop = 0;
      setResultState("loading", "검색 결과를 불러오는 중…");
      previewEpoch += 1; // 이전 선택의 늦은 응답이 검색 로딩을 덮지 못하게 한다.
      setPreviewLoading();
      overlay.querySelector("[data-unilib-count]").textContent = "불러오는 중";
      setStatus("라이브러리를 검색하는 중…");
    }
    try {
      const queryText = query.value.trim();
      const filters = { ...Object.fromEntries(Object.entries(examFilters).filter(([, value]) => value !== "" && value != null)), ...conditionFilters() };
      // 11-08: 학평 자료를 불러오는 동안(수 초) 검색 결과를 붙잡지 않는다 — 지금 있는 자료로 먼저 보여 주고,
      // 다 불러오면 같은 검색을 한 번 더 돌려 학평 결과를 보탠다.
      const preparing = prepareSearch?.({query: queryText, filters, questionSearch: activeTypes.includes("question"), providedEnabled: groupEnabled.provided});
      let changed = false;
      if (preparing) {
        const PENDING = Symbol("pending");
        const quick = await Promise.race([preparing, new Promise((resolve) => setTimeout(() => resolve(PENDING), 150))]);
        if (quick === PENDING) {
          void Promise.resolve(preparing).then((late) => {
            if (late && searchIsCurrent(ownEpoch, signal)) void runSearch({ preservePreview: true, quiet: true });
          }).catch(() => {});
        } else changed = quick;
      }
      if (!searchIsCurrent(ownEpoch, signal)) return;
      // 11-09: 학평이 뒤늦게(0.15초 넘어) 합쳐진 뒤 다시 찾을 때도 자료 목록을 새로 — 전에는 changed가 false라 학평 자료가 목록에 없어 결과에서 빠졌다.
      // 자료가 그대로면 renderSources는 바로 돌아온다.
      if (changed || renderedSourceRevision !== (await provider()).revision) await renderSources(() => searchIsCurrent(ownEpoch, signal));
      const activeProvider = await provider();
      if (!enabledSources) await renderSources();
      if (bookmarkView) { await runBookmarkSearch(activeProvider, { ownEpoch, signal, requestId }); return; }
      // 11-05: 조건 칸 숫자 세기(facetCounts)는 문항 전체를 훑어 무겁다 — 결과를 먼저 그리고, 조건 상자가 열려 있을 때만 센다.
      pendingConditions = () => refreshConditions(activeProvider, queryText, filters);
      if (!searchIsCurrent(ownEpoch, signal)) return;
      const pageDisplayActive = pdfDisplayMode === "page" && activeTypes.length === 1 && activeTypes[0] === "pdf";
      const options = { query: queryText, sourceIds: [...enabledSources], filters, limit: Number.MAX_SAFE_INTEGER, requestId, signal };
      const pageInventoryOptions = { query: queryText, sourceIds: [...enabledSources], filters, requestId, signal };
      const kinds = [...(activeTypes.includes("question") ? ["crop"] : []), ...(activeTypes.includes("image") ? ["image"] : [])];
      const regularPromise = kinds.length
        ? (typeof activeProvider.searchAsync === "function" ? activeProvider.searchAsync({ ...options, kinds }) : activeProvider.search({ ...options, kinds }))
        : [];
      const pdfPromise = activeTypes.includes("pdf")
        ? (queryText && searchReadiness === "ready" && typeof activeProvider.searchPdfFiles === "function" ? activeProvider.searchPdfFiles(options) : activeProvider.listPdfFiles?.(pageDisplayActive ? pageInventoryOptions : options) ?? [])
        : [];
      const [regular, pdfFiles] = await Promise.all([regularPromise, pdfPromise]);
      const displayedPdf = pageDisplayActive ? pdfResultsForDisplay(pdfFiles, "page", Boolean(queryText)) : pdfFiles;
      const normalizedPdf = Array.isArray(displayedPdf) ? displayedPdf.map((file) => ({
        ...file,
        id: file.id || `pdf:${file.documentId}`,
        kind: "pdf",
        sourceLabel: file.subtitle || "PDF",
        provenance: { ...(file.provenance || {}), provider: "pdf", documentId: file.documentId, pageNumber: file.firstMatchingPage || file.provenance?.pageNumber || 1 },
      })) : [];
      const found = [...(Array.isArray(regular) ? regular : []), ...normalizedPdf];
      if (!searchIsCurrent(ownEpoch, signal)) return;
      if (preserveResultOrder) {
        // Late catalog entries must not move the selected PDF behind thousands
        // of new questions and force its entire prefix into the DOM at once.
        // Explicit searches and filters still use the provider's fresh order.
        const positions = new Map(results.map((item, index) => [item.id, index]));
        found.sort((a, b) => (positions.get(a.id) ?? positions.size) - (positions.get(b.id) ?? positions.size));
      } else if (!queryText) found.sort(compareRecent);
      // 11-05: 「전체」 탭은 종류별 묶음으로(시안) — 문항 6 · PDF 쪽 4 · 이미지 8, 묶음마다 「모두 보기 →」. 개수는 탭에도 붙는다.
      resultSections = null;
      resultTotal = null;
      // PDF는 「쪽」으로 센다(전체 탭의 PDF는 파일마다 첫 쪽만 보여 주지만 수는 맞은 쪽 수 — PDF 쪽 탭과 같은 수).
      const sectionCount = (type, items) => type === "pdf" ? items.reduce((sum, item) => sum + (item.kind === "pdf" && !pageDisplayActive ? Math.max(1, queryText ? (item.matches?.length ?? 1) : (item.pageCount ?? 1)) : 1), 0) : items.length;
      const totals = Object.fromEntries(RESULT_SECTIONS.map(([type, , test]) => [type, sectionCount(type, found.filter(test))]));
      const totalsKey = JSON.stringify([queryText, filters, [...(enabledSources || [])].sort()]);
      if (activeTypes.length === LIBRARY_TYPES.length) { kindTotals = { key: totalsKey, totals }; }
      else if (activeTypes.length === 1) kindTotals = { key: totalsKey, totals: { ...(kindTotals?.key === totalsKey ? kindTotals.totals : {}), [activeTypes[0]]: totals[activeTypes[0]] } };
      updateTabCounts(totalsKey);
      resultTotal = activeTypes.length === 1 ? totals[activeTypes[0]] : Object.values(totals).reduce((sum, value) => sum + value, 0);
      // 종류가 하나뿐이면 묶음으로 자르지 않는다(모두 보여 줌).
      const nonEmptySections = RESULT_SECTIONS.filter(([, , test]) => found.some(test)).length;
      if (activeTypes.length === LIBRARY_TYPES.length && !preserveResultOrder && nonEmptySections > 1) {
        const limited = [];
        resultSections = new Map();
        for (const [type, label, test, limit] of RESULT_SECTIONS) {
          const items = found.filter(test);
          if (!items.length) continue;
          resultSections.set(limited.length, { type, label, total: totals[type], more: items.length > limit });
          limited.push(...items.slice(0, limit));
        }
        found.length = 0;
        found.push(...limited);
      }
      results = Array.isArray(found) ? found : [];
      // 같은 검색을 뒤에서 다시 돌릴 때(preservePreview)는 보던 쪽을 지키고, 「맞은 쪽으로 옮기기」도 하지 않는다.
      // 낱말이 바뀐 새 검색(입력 예약도 preservePreview로 돈다)이면 맞은 쪽으로 옮긴다.
      const sameQuery = lastKeptQuery === queryText;
      lastKeptQuery = queryText;
      const keptPage = preservePreview && sameQuery && pageDisplayActive && keepSelectedPdfPage(previousSelected);
      selectedId = reconcileUnifiedSelection(selectedId, results);
      if (pageDisplayActive && queryText && !keptPage && !results.find((item) => item.id === selectedId && item.matches?.length)) {
        selectedId = results.find((item) => item.matches?.length)?.id ?? selectedId;
      }
      const samePreview = preservePreview && previousIdentity && previousIdentity === libraryResultIdentity(selectedActiveResult());
      // Restore the old viewport only after its batches exist; otherwise the
      // browser clamps scrollTop to the first batch and hides a deep selection.
      // 11-05: 검색어를 지우면 고른 자료가 1만 번째 근처일 수 있다 — 거기까지 카드를 한꺼번에 그리면 화면이 수십 초 멈췄다.
      // 되살릴 카드가 MAX_RESTORED_CARDS를 넘으면 목록은 맨 위부터 다시 그리고, 오른쪽 미리보기만 그대로 둔다.
      const restoreCount = samePreview ? Math.max(previousRenderedCount, results.findIndex(item => item.id === selectedId) + 1) : 0;
      const restoreList = samePreview && restoreCount <= MAX_RESTORED_CARDS;
      renderResults({ initialCount: restoreList ? restoreCount : 60 });
      delete list.dataset.stale;
      if (conditionsOpen || root.dataset.fly === "conditions") setTimeout(() => { if (ownEpoch === searchEpoch) flushConditions(); }, 0);
      // 11-05: 첫 검색어만 0.5초쯤 걸렸다(본문 글 정리·캐시를 그때 만듦). 라이브러리를 연 뒤 한가할 때 한 번 미리 데워 둔다.
      if (warmedProvider !== activeProvider && enabledSources?.size) {
        warmedProvider = activeProvider;
        // 11-29: 검색용 글 만들기는 잘게 나눠(warmSearch) 먼저 하고, 그 뒤 실제 검색 한 번은 만들어 둔 글로 가볍게 돈다.
        const warm = async () => {
          try { if (typeof activeProvider.warmSearch === "function") await activeProvider.warmSearch({ sourceIds: [...(enabledSources || [])] }); } catch {}
          if (warmedProvider !== activeProvider) return;
          try { void (activeProvider.searchAsync ?? activeProvider.search).call(activeProvider, { query: "자기장", kinds: ["crop"], sourceIds: [...(enabledSources || [])], filters: {}, limit: 1 }); } catch {}
          // 11-08: PDF 본문 색인(8천여 쪽)도 첫 검색어 전에 일꾼에 올려 둔다 — 안 그러면 첫 검색이 색인 올리기(1~3초)를 기다린다.
          try { if (searchReadiness === "ready" && typeof activeProvider.searchPdfFiles === "function") void Promise.resolve(activeProvider.searchPdfFiles({ query: "자기장", sourceIds: [...(enabledSources || [])], filters: {}, limit: 1, requestId: "unilib-warm" })).catch(() => {}); } catch {} };
        typeof requestIdleCallback === "function" ? requestIdleCallback(() => void warm(), { timeout: 1500 }) : setTimeout(() => void warm(), 300);
      }
      if (restoreList) { scroller.scrollTop = previousScroll; restoreSelectionOffset(); }
      else if (!samePreview) { if (preservePreview) invalidateAction(); void renderPreview(); }
      if (searchReadiness !== "ready") setStatus(readinessMessage(), searchReadiness === "error");
      if (results.length && !await waitForFirstResultPaint(ownEpoch, signal)) return;
      libraryLoading.empty();
      if (!searchIsCurrent(ownEpoch, signal)) return;
      setResultState(results.length ? "ready" : searchReadiness === "error" ? "error" : searchReadiness !== "ready" ? "loading" : "empty", results.length ? "" : searchReadiness !== "ready" ? readinessMessage() : "검색 결과가 없습니다.");
      // content-visibility may replace estimated heights on the first paint.
      if (restoreList) restoreSelectionOffset();
      if (searchReadiness !== "ready") { setStatus(readinessMessage(), searchReadiness === "error"); return; }
      const added = Number.isFinite(totalBefore) && Number.isFinite(resultTotal) ? resultTotal - totalBefore : 0;
      if (!pendingIndexCount && added > 0) {
        // 11-29: 뒤에서 자료가 늘어 조용히 다시 찾았을 때는 목록을 건드리지 않고 상태 줄에만 3초 알린다.
        const note = `새 자료 ${added.toLocaleString("ko-KR")}개를 더했습니다.`;
        setStatus(note);
        setTimeout(() => { if (overlay.querySelector("[data-unilib-status]")?.textContent === note) setStatus(""); }, 3000);
      } else setStatus(pendingIndexCount ? `내 PDF ${pendingIndexCount}개를 색인하는 중입니다.` : "");
    } catch (error) {
      if (error?.name !== "AbortError" && ownEpoch === searchEpoch && background) {
        // 11-29: 뒤에서 다시 찾다 실패해도 보던 목록·미리보기는 그대로 두고 상태 줄에만 알린다.
        setStatus(`새 자료를 반영하지 못했습니다: ${error instanceof Error ? error.message : error}`, true);
      } else if (error?.name !== "AbortError" && ownEpoch === searchEpoch) {
        const message = `검색 실패: ${error instanceof Error ? error.message : error}`;
        libraryLoading.fail();
        setResultState("error", message);
        stage.removeAttribute("aria-busy");
        stage.textContent = "미리보기를 불러오지 못했습니다. 검색을 다시 시도해 주세요.";
        setStatus(message, true);
      }
    }
  }

  // 별표 보기: 검색어·종류·조건과 상관없이 별표한 자료만, 별표한 순서(최근 먼저)로. 꺼 둔 파일 위치의 자료는 찾지 못한다.
  async function runBookmarkSearch(activeProvider, { ownEpoch, signal, requestId }) {
    const folderIds = new Set(loadFolders().map((f) => f.id)), inFolder = (m) => bookmarkView?.folder === undefined ? true : bookmarkView.folder ? m.folder === bookmarkView.folder : !m.folder || !folderIds.has(m.folder);
    const marks = loadBookmarks().filter(inFolder), sourceIds = [...(enabledSources || [])];
    const needRegular = marks.some((mark) => mark.kind !== "pdf"), needPdf = marks.some((mark) => mark.kind === "pdf");
    const base = { query: "", sourceIds, filters: {}, limit: Number.MAX_SAFE_INTEGER, requestId, signal };
    const [regular, files] = await Promise.all([
      needRegular ? (typeof activeProvider.searchAsync === "function" ? activeProvider.searchAsync({ ...base, kinds: ["crop", "image"] }) : activeProvider.search({ ...base, kinds: ["crop", "image"] })) : [],
      needPdf ? (activeProvider.listPdfFiles?.(base) ?? []) : [],
    ]);
    if (!searchIsCurrent(ownEpoch, signal)) return;
    const fileResults = (Array.isArray(files) ? files : []).map((file) => ({
      ...file, id: file.id || `pdf:${file.documentId}`, kind: "pdf", sourceLabel: file.subtitle || "PDF",
      provenance: { ...(file.provenance || {}), provider: "pdf", documentId: file.documentId, pageNumber: file.provenance?.pageNumber || 1 },
    }));
    const pool = new Map();
    for (const item of [...(Array.isArray(regular) ? regular : []), ...fileResults, ...pdfResultsForDisplay(fileResults, "page").map((page) => ({ ...page, title: page.subtitle || page.title }))]) pool.set(item.id, item);
    const seen = new Set();
    results = marks.map((mark) => pool.get(mark.resultId)).filter((item) => item && !seen.has(item.id) && seen.add(item.id));
    resultSections = null; resultTotal = results.length;
    selectedId = bookmarkView?.focus && results.some((item) => item.id === bookmarkView.focus) ? bookmarkView.focus : reconcileUnifiedSelection(selectedId, results);
    if (bookmarkView) bookmarkView.focus = null;
    renderResults({ initialCount: 60 });
    overlay.querySelector("[data-unilib-count]").textContent = `★ 별표 ${results.length.toLocaleString("ko-KR")}개`;
    void renderPreview();
    libraryLoading.empty();
    const missing = marks.length - results.length;
    setResultState(results.length ? "ready" : "empty", results.length ? "" : "별표한 자료가 없습니다.");
    const localMissing = readLocalGroup(storage).on === false ? marks.filter((mark) => mark.origin === "local" && !pool.has(mark.resultId)).length : 0;
    setStatus(localMissing > 0 ? `별표 ${localMissing}개는 꺼 둔 내 자료에 있음 · 「내 자료」를 켜면 보입니다` : missing > 0 ? `별표 ${missing}개는 지금 꺼 둔 파일 위치에 있어 보이지 않습니다.` : "★ 별표만 보는 중 · 종류를 누르거나 검색하면 나갑니다");
  }

  function updateResultSelection() {
    list.querySelectorAll("[data-result-id]").forEach((card) => card.setAttribute("aria-selected", String(card.dataset.resultId === selectedId)));
    renderCropTray();
  }

  function renderResults({ initialCount = 60 } = {}) {
    const ownThumbnailEpoch = ++thumbnailEpoch;
    figureObserver.disconnect();
    thumbnailQueue.clear();
    thumbnailObserver?.disconnect();
    thumbnailObserver = null;
    const visibleResults = results;
    const scroller = overlay.querySelector(".unilib-result-scroll");
    renderedResultCount = 0;
    // 11-29: 목록을 통째로 비우지 않는다 — 첫 묶음을 그릴 때 id·보이는 값이 같은 카드는 노드(불러온 썸네일·hover·포커스)째 그대로 두고 바뀐 것만 넣고 뺀다.
    const previousCards = renderedCards;
    renderedCards = new Map();
    let reconcilePending = true;
    scroller.scrollTop = 0;
    root.dataset.activeTab = activeTypes.length === LIBRARY_TYPES.length ? "all" : activeTypes.join("-");
    root.dataset.pdfDisplay = activeTypes.length === 1 && activeTypes[0] === "pdf" ? pdfDisplayMode : "file";
    syncWholeButton();
    const fileListMode = activeTypes.length === 1 && activeTypes[0] === "pdf" && pdfDisplayMode === "file";
    let fileHead = null;
    if (fileListMode && visibleResults.length) {
      fileHead = list.querySelector(":scope > .unilib-file-head") || document.createElement("li");
      fileHead.className = "unilib-file-head"; fileHead.setAttribute("role", "presentation");
      fileHead.innerHTML = "<span>파일 이름</span><span>걸린 쪽</span><span>맞은 곳</span>";
    }
    overlay.querySelector("[data-unilib-count]").textContent = `${(resultTotal ?? visibleResults.length).toLocaleString("ko-KR")}개`;
    renderCropTray();
    const pendingThumbnails = [];
    const thumbnailLookup = new Map();
    // 별표 보기의 「쪽」 별표는 그 쪽 그림으로(파일 표지 아님).
    const thumbnailPdfMode = activeTypes.length === 1 && activeTypes[0] === "pdf" ? pdfDisplayMode : "file";
    const thumbnailModeFor = (item) => bookmarkView ? (item?.kind === "pdf" && bookmarkLevel(item) === "page" ? "page" : "file") : thumbnailPdfMode;
    const thumbnailStatus = (media, failed = false) => {
      media.dataset.thumbnailState = failed ? "error" : "loading";
      media.setAttribute("aria-busy", String(!failed));
      const status = document.createElement("span");
      status.className = "unilib-thumbnail-status";
      if (failed) libraryLoading.failed(media);
      if (failed) status.textContent = '미리보기를 불러오지 못했습니다';
      else status.append(createLoadingDots(), document.createTextNode('미리보기 불러오는 중…'));
      media.replaceChildren(status);
    };
    const showThumbnail = (media, src, result) => {
      libraryLoading.request(media);
      const image = new Image();
      // IntersectionObserver가 보이는 카드만 요청하므로 브라우저의 이중 지연을 피한다.
      image.loading = "eager";
      image.decoding = "async";
      image.alt = "";
      image.onload = () => {
        if (ownThumbnailEpoch !== thumbnailEpoch || !media.isConnected) return;
        void libraryLoading.ready(media, image);
        delete media.dataset.thumbnailState;
        media.setAttribute("aria-busy", "false");
        media.querySelector(".unilib-thumbnail-status")?.remove();
        const thumbnailCrop = thumbnailModeFor(result) === "page" && result.provenance?.provider === "pdf"
          ? [0, 0, 1, 1]
          : result.provenance?.rect ?? [0, 0, 1, 1];
        paintHighlightLayer(media, image, result, thumbnailCrop);
        paintFigureThumbnail(media, image, results.find(value => value.id === result.id) || result);
      };
      image.onerror = () => {
        if (ownThumbnailEpoch === thumbnailEpoch && media.isConnected) thumbnailStatus(media, true);
      };
      image.src = src;
      media.append(image);
    };
    const loadThumbnail = (result, media, preview = null) => {
      libraryLoading.request(media);
      // 11-29: 이미 「불러오는 중」이면 다시 갈지 않는다(점·빛줄기가 처음부터 다시 돌며 깜박였다).
      if (media.dataset.thumbnailState !== "loading" || !media.querySelector(":scope > .unilib-thumbnail-status")) thumbnailStatus(media);
      if (preview) { showThumbnail(media, preview, result); return; }
      void (async () => {
        if (ownThumbnailEpoch !== thumbnailEpoch || !media.isConnected) return;
        const activeProvider = await provider();
        if (ownThumbnailEpoch !== thumbnailEpoch || !media.isConnected) return;
        const cacheKey = JSON.stringify([libraryResultIdentity(result), result.revision ?? activeProvider.revision, thumbnailModeFor(result)]);
        let pending = thumbnailCache.get(cacheKey);
        if (!pending) {
          pending = thumbnailQueue.enqueue(() => {
            if (ownThumbnailEpoch !== thumbnailEpoch || !media.isConnected) return;
            const cached = thumbnailCache.get(cacheKey);
            if (cached) return cached;
            const request = materializeLibraryThumbnail(result, activeProvider, thumbnailModeFor(result));
            thumbnailCache.set(cacheKey, request);
            request.catch(() => { if (thumbnailCache.get(cacheKey) === request) thumbnailCache.delete(cacheKey); });
            return request;
          });
        }
        const materialized = await pending;
        if (ownThumbnailEpoch !== thumbnailEpoch || !media.isConnected) return;
        const src = resultImage(result, materialized);
        if (!src) { thumbnailStatus(media, true); return; }
        showThumbnail(media, src, result);
        // 11-05 시안 v8: 기출 문항 카드 그림(exam-search cards/*.webp)은 exam과 같이 문항 부분만 픽셀로 잘라 보인다(작업 스레드).
        // 원래 그림을 먼저 보이고, 잘린 그림이 오면 바꾼다(자르는 동안 「불러오는 중」으로 기다리게 하지 않음).
        if (result.kind === "crop" && result.cropType === "question" && /\/exam-search\/main\/cards\//u.test(src)) {
          void croppedPastImage(src).then((cropped) => {
            const image = media.querySelector("img");
            if (cropped !== src && image && ownThumbnailEpoch === thumbnailEpoch && media.isConnected) image.src = cropped;
          });
        }
      })().catch(() => {
        if (ownThumbnailEpoch === thumbnailEpoch && media.isConnected) thumbnailStatus(media, true);
      });
    };
    const createSectionHeader = (section) => {
      const item = document.createElement("li");
      item.className = "unilib-result-section";
      item.setAttribute("role", "presentation");
      item.innerHTML = `<strong>${section.label}</strong><small>${section.total.toLocaleString("ko-KR")}</small>${section.more ? `<button type="button" data-unilib-section-more="${section.type}">모두 보기 →</button>` : ""}`;
      return item;
    };
    const createResultCard = (result) => {
      const item = document.createElement("li");
      item.className = "unilib-result-row";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "unilib-result-card library-card";
      button.dataset.resultId = result.id;
      button.dataset.resultKind = result.kind;
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(result.id === selectedId));
      const preview = resultImage(result, null);
      const media = document.createElement("span");
      media.className = "unilib-thumb library-card-thumb";
      if (typeof preview === "string" && preview) {
        thumbnailStatus(media);
        pendingThumbnails.push({ result, media, src: preview });
      } else {
        media.textContent = result.kind === "page" ? "PDF" : "5E";
        if (result.provenance?.provider === "pdf") {
          thumbnailStatus(media);
          pendingThumbnails.push({ result, media });
        }
      }
      const copy = document.createElement("span");
      copy.className = "unilib-result-copy unilib-card-meta library-card-meta";
      const badge = document.createElement("span");
      badge.className = `unilib-badge unilib-card-type library-card-type is-${result.kind}`;
      badge.textContent = labelForKind(result.kind);
      const disclosure = document.createElement("span");
      disclosure.className = "unilib-example-note";
      disclosure.textContent = "목업 · 예시 자료";
      disclosure.hidden = !isExampleLibraryResult(result);
      const title = document.createElement("strong");
      title.className = "library-card-name";
      const visibleTitle = visibleLibraryName(result.title);
      title.textContent = pdfDisplayMode === "page" && result.kind === "pdf" && result.provenance?.pageNumber
        ? `${visibleTitle} · ${result.provenance.pageNumber}쪽` : visibleTitle;
      const sourceText = resultSourceText(result);
      const pageText = result.provenance?.pageNumber ? `${result.provenance.pageNumber}쪽` : "";
      title.title = sourceText.includes(visibleTitle) ? sourceText : `${visibleTitle} · ${sourceText}`;
      if (pageText && !title.title.includes(pageText)) title.title += ` · ${pageText}`;
      const meta = document.createElement("small");
      meta.className = "library-card-page";
      const compactPdfPage = pdfDisplayMode === "page" && activeTypes.length === 1 && activeTypes[0] === "pdf" && result.provenance?.provider === "pdf";
      meta.textContent = compactPdfPage ? `${result.provenance.pageNumber}쪽` : resultSourceText(result);
      meta.title = meta.textContent;
      if (shouldShowResultTypeBadge(activeTypes, result.kind)) copy.append(badge);
      copy.append(disclosure, title, meta);
      button.append(media, copy);
      if (result.kind === "crop" && result.cropType === "question") {
        const pick = document.createElement("button");
        pick.type = "button"; pick.className = "unilib-pick"; pick.dataset.unilibPick = result.id;
        pick.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8.4 6.8 11 12 5.4"/></svg>';
        pick.setAttribute("aria-label", "이 문항 고르기");
        item.append(pick);
        if (pickedQuestions.has(result.id)) { item.classList.add("is-picked"); pick.setAttribute("aria-pressed", "true"); } else pick.setAttribute("aria-pressed", "false");
      }
      // 11-05 시안 v13: 기출 문항 카드 오른쪽 위 ★ — 5E_exam 별표와 같은 저장 칸(stars, 열쇠 past:<기출 id>)이라 exam 「★ 별표만」에도 나온다.
      // 11-12 사용자: 별표 = 북마크 — 문항·PDF 쪽·PDF 파일·이미지 모든 카드에. 평가원 문항은 5E_exam 별표와도 같이 움직인다.
      const pastId = pastQuestionId(result);
      {
        const star = document.createElement("button");
        star.type = "button"; star.className = "unilib-star"; star.dataset.unilibBm = result.id;
        if (pastId) star.dataset.unilibStar = pastId;
        star.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>';
        paintStar(star, isBookmarked(result, undefined, bookmarkCache));
        item.append(star);
        if (bookmarkView) {
          const level = bookmarkLevel(result), chip = document.createElement("span");
          chip.className = `unilib-bm-level is-${level}`; chip.textContent = BOOKMARK_LEVELS[level]?.label || "";
          chip.title = `${BOOKMARK_LEVELS[level]?.label || ""} 단위 별표`;
          item.append(chip);
        }
      }
      // 11-05 시안 v13 「파일로 보기」: 파인더 목록처럼 한 줄에 파일 하나 — 파일 이름 · 걸린 쪽 · 맞은 곳.
      if (fileListMode && result.kind === "pdf") {
        item.classList.add("is-file-row");
        const fileName = String(result.provenance?.displayName || result.provenance?.locator || "").split(/[\\/]/u).pop();
        if (fileName) { meta.textContent = fileName; meta.title = fileName; }
        const pagesHit = [...new Set((result.matches || []).map((match) => match.pageNumber))];
        const hits = (result.matches || []).reduce((sum, match) => sum + (match.highlights?.length || 0), 0);
        const cols = document.createElement("span");
        cols.className = "unilib-file-cols";
        cols.innerHTML = `<span title="${pagesHit.join("·")}쪽">${pagesHit.length ? (pagesHit.length > 4 ? `${pagesHit.slice(0, 3).join("·")}쪽 외 ${pagesHit.length - 3}` : `${pagesHit.join("·")}쪽`) : (result.pageCount ? `전체 ${result.pageCount}쪽` : "—")}</span><span>${hits ? `${hits}곳` : "—"}</span>`;
        button.append(cols);
      }
      // 12-11 L2: 사진만 보기에서 커서를 올리면 뜨는 작은 복사 단추(그 카드를 골라 「클립보드에 복사」와 같은 길로 넣음).
      if (!(fileListMode && result.kind === "pdf")) {
        const copyButton = document.createElement("button");
        copyButton.type = "button"; copyButton.className = "unilib-card-copy"; copyButton.dataset.unilibCardCopy = result.id;
        copyButton.title = `클립보드에 복사 (${keyLabel("⌘C")})`; copyButton.setAttribute("aria-label", "클립보드에 복사");
        copyButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path d="M9 3h6v3.2H9z"/></svg>';
        item.append(copyButton);
      }
      item.append(button);
      return item;
    };
    const shortSrc = (src) => typeof src === "string" && src.length > 512 ? `${src.slice(0, 128)}…${src.length}…${src.slice(-256)}` : src;
    const cardContext = JSON.stringify([activeTypes, pdfDisplayMode, fileListMode, Boolean(bookmarkView)]);
    const cardFingerprint = (result) => JSON.stringify([cardContext, result.id, result.kind, result.cropType ?? null, result.title ?? null,
      resultSourceText(result), shortSrc(resultImage(result, null)), isExampleLibraryResult(result), result.provenance ?? null,
      result.pageCount ?? null, result.revision ?? null, (result.matches || []).map((match) => [match.pageNumber, match.highlights?.length || 0]),
      result.matchContext?.highlights ?? null, result.answerHighlights ?? null, pickedQuestions.has(result.id),
      isBookmarked(result, undefined, bookmarkCache), pastQuestionId(result) ?? null, bookmarkView ? bookmarkLevel(result) : null, thumbnailModeFor(result)]);
    const cardFor = (result) => {
      const fingerprint = cardFingerprint(result);
      const previous = previousCards.get(result.id);
      const card = previous?.fingerprint === fingerprint ? previous.item.querySelector(":scope > .unilib-result-card") : null;
      if (!card) {
        const item = createResultCard(result);
        renderedCards.set(result.id, { fingerprint, item });
        return item;
      }
      previousCards.delete(result.id);
      renderedCards.set(result.id, previous);
      card.setAttribute("aria-selected", String(result.id === selectedId));
      const media = card.querySelector(":scope > .unilib-thumb");
      const preview = resultImage(result, null);
      if (media?.dataset.thumbnailState === "loading") {
        // 지난 검색에서 받다 만 썸네일은 이번 묶음 순번으로 다시 받는다(「불러오는 중」 표시는 그대로).
        media.querySelectorAll(":scope > img").forEach((image) => image.remove());
        pendingThumbnails.push({ result, media, src: typeof preview === "string" && preview ? preview : undefined });
      } else if (result.kind === "crop" && result.cropType === "question") {
        const image = media?.querySelector(":scope > img");
        const src = image?.getAttribute("src") || "";
        if (/\/exam-search\/main\/cards\//u.test(src)) void croppedPastImage(src).then((cropped) => {
          if (cropped !== src && image.isConnected && image.getAttribute("src") === src) image.src = cropped;
        });
      }
      return previous.item;
    };
    // 필요 없는 노드를 먼저 빼고, 남은 순서와 다른 것만 옮긴다 — 그대로인 카드는 건드리지 않는다.
    const reconcileList = (desired) => {
      reconcilePending = false;
      const keep = new Set(desired);
      const focused = list.contains(document.activeElement) ? document.activeElement : null;
      for (const node of [...list.children]) if (!keep.has(node)) node.remove();
      let cursor = list.firstElementChild;
      for (const node of desired) {
        if (node === cursor) { cursor = cursor.nextElementSibling; continue; }
        list.insertBefore(node, cursor);
      }
      if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
      libraryLoading.prune();
    };
    if ("IntersectionObserver" in globalThis) {
      thumbnailObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          if (ownThumbnailEpoch !== thumbnailEpoch) return;
          thumbnailObserver?.unobserve(entry.target);
          const result = thumbnailLookup.get(entry.target);
          thumbnailLookup.delete(entry.target);
          if (result) loadThumbnail(result.result, entry.target, result.src);
        }
      }, { root: overlay.querySelector(".unilib-result-scroll"), rootMargin: "240px 0px" });
    }
    prepareVisibleThumbnails = () => {
      const bounds = scroller.getBoundingClientRect();
      const visible = [...list.querySelectorAll(".unilib-thumb")].filter((media) => {
        const rect = media.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.bottom > bounds.top && rect.top < bounds.bottom
          && rect.right > bounds.left && rect.left < bounds.right;
      });
      for (const media of visible) {
        const result = thumbnailLookup.get(media);
        if (!result) continue;
        thumbnailObserver?.unobserve(media);
        thumbnailLookup.delete(media);
        loadThumbnail(result.result, media, result.src);
      }
      return visible;
    };
    appendResultBatch = (throughIndex = renderedResultCount) => {
      if (ownThumbnailEpoch !== thumbnailEpoch || overlay.hidden) return;
      const end = Math.min(visibleResults.length, Math.max(renderedResultCount + 60, throughIndex + 1));
      if (end <= renderedResultCount) return;
      const nodes = reconcilePending && fileHead ? [fileHead] : [];
      visibleResults.slice(renderedResultCount, end).forEach((result, offset) => {
        const section = resultSections?.get(renderedResultCount + offset);
        if (section) nodes.push(createSectionHeader(section));
        nodes.push(cardFor(result));
      });
      if (reconcilePending) reconcileList(nodes);
      else list.append(...nodes);
      renderedResultCount = end;
      syncThumbnailCrops();
      for (const { result, media, src } of pendingThumbnails.splice(0)) {
        if (thumbnailObserver) { thumbnailLookup.set(media, {result, src}); thumbnailObserver.observe(media); }
        else loadThumbnail(result, media, src);
      }
    };
    appendResultBatch(initialCount - 1);
    if (reconcilePending) reconcileList(fileHead ? [fileHead] : []);
    // 11-29: 붙인 바로 뒤 위치를 읽으면 레이아웃을 한 번 더 강제한다 — 다음 프레임(어차피 하는 레이아웃)에 읽는다.
    requestAnimationFrame(() => { if (ownThumbnailEpoch === thumbnailEpoch) prepareVisibleThumbnails(); });
  }
  const resultScroller = overlay.querySelector(".unilib-result-scroll");
  resultScroller.addEventListener("scroll", () => {
    if (resultScroller.scrollHeight - resultScroller.scrollTop - resultScroller.clientHeight < 480) appendResultBatch();
  }, { passive: true });

  function renderCropTray() {
    syncQuestionPanel();
    const tray = overlay.querySelector("[data-unilib-crop-tray]");
    const entries = [...acceptedAssets.values()];
    if (!entries.length) cropTrayExpanded = false;
    tray.hidden = entries.length === 0;
    tray.classList.toggle("is-expanded", cropTrayExpanded);
    if (cropTrayExpanded) {
      tray.setAttribute("role", "dialog");
      tray.setAttribute("aria-label", "크롭된 이미지");
    } else {
      tray.removeAttribute("role");
      tray.removeAttribute("aria-label");
    }
    tray.style.setProperty("--unilib-crop-card-count", String(Math.max(1, entries.length)));
    overlay.querySelector("[data-unilib-crop-tray-count]").textContent = `${entries.length}개`;
    const toggle = overlay.querySelector("[data-unilib-crop-tray-toggle]");
    toggle.setAttribute("aria-expanded", String(cropTrayExpanded));
    toggle.textContent = cropTrayExpanded ? "접기" : "펼쳐보기";
    overlay.querySelector("[data-unilib-crop-tray-miniatures]").replaceChildren(...entries.slice(0, 5).map(({ result, materialized }) => {
      const image = document.createElement("img");
      image.src = resultImage(result, materialized);
      image.alt = "";
      return image;
    }));
    overlay.querySelector("[data-unilib-crop-tray-gallery]").replaceChildren(...entries.map(({ result, materialized }, index) => {
      const item = document.createElement("article");
      item.className = "unilib-crop-tray-item";
      const image = document.createElement("img");
      image.src = resultImage(result, materialized);
      image.alt = `크롭 이미지 ${index + 1}`;
      const sourceTitle = result.title || `크롭 이미지 ${index + 1}`;
      item.title = sourceTitle;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.dataset.unilibCropTrayRemove = result.id;
      remove.setAttribute("aria-label", `${sourceTitle} 모음에서 제거`);
      remove.textContent = "×";
      item.append(image, remove);
      return item;
    }));
    overlay.querySelector("[data-unilib-ai]").textContent = "AI 이미지/그래프";
    updateAiActionAvailability();
  }

  function collapseCropTray() {
    cropTrayExpanded = false;
    renderCropTray();
    overlay.querySelector("[data-unilib-crop-tray-toggle]").focus({ preventScroll: true });
  }

  async function loadContinuousPage(session, result, pageNumber, frame) {
    const pageLoading = createLibraryPreviewLoading(frame, null);
    session.loading.set(frame, pageLoading);
    let cancelWaiting = null;
    const cacheKey = `${result.provenance?.documentId || result.id}:${result.revision || ""}:${pageNumber}`;
    try {
      let pending = continuousPageCache.get(cacheKey);
      let load = pending ? continuousLoads.get(cacheKey) : null;
      if (load && load.pending !== pending) load = null;
      if (!pending) {
        const controller = new AbortController();
        pending = Promise.resolve().then(() => result.loadPreview(pageNumber, { original: true, continuous: true, signal: controller.signal }));
        continuousPageCache.set(cacheKey, pending);
        const own = load = { controller, pending, waiters: 0 };
        continuousLoads.set(cacheKey, own);
        const settled = () => { if (continuousLoads.get(cacheKey) === own) continuousLoads.delete(cacheKey); };
        pending.then(settled, settled);
      }
      if (load) {
        // 빠르게 넘기면 지나친 쪽의 렌더가 줄줄이 끝까지 돌았다 — 이 칸이 창에서 빠질 때(paintContinuousWindow) 부른다.
        // 같은 쪽을 다른 칸이 아직 기다리면 취소하지 않는다. 취소한 약속은 캐시에서 빼 다시 오면 새로 만든다.
        const waiting = load; let released = false;
        waiting.waiters += 1;
        cancelWaiting = () => {
          if (released) return; released = true;
          if (continuousLoads.get(cacheKey) !== waiting || (waiting.waiters -= 1) > 0) return;
          continuousLoads.delete(cacheKey);
          if (continuousPageCache.has(cacheKey) && continuousPageCache.get(cacheKey) === waiting.pending) continuousPageCache.delete(cacheKey);
          waiting.controller.abort(new DOMException("쪽이 화면에서 벗어났습니다.", "AbortError"));
        };
        session.cancel.set(frame, cancelWaiting);
      }
      const materialized = await pending;
      if (continuousView !== session || !frame.isConnected) return;
      const renderedPage = materialized?.provenance?.pageNumber ?? materialized?.source?.pageNumber;
      if (Number.isInteger(renderedPage) && renderedPage !== pageNumber) throw new Error(`${pageNumber}쪽 원본이 아닌 ${renderedPage}쪽을 받았습니다.`);
      const src = resultImage(pdfFilePageResult(result, pageNumber), materialized);
      if (!src) throw new Error("원본 페이지 이미지가 없습니다.");
      const image = new Image();
      image.alt = `${result.title} ${pageNumber}쪽`;
      image.src = src;
      await image.decode();
      if (continuousView !== session || !frame.isConnected) return;
      frame.dataset.pageState = "ready";
      frame.replaceChildren(image);
      pageLoading.complete(frame, image);
      // 12-07: 연속 보기 쪽에도 낱말 형광(배지 색) — 예전에는 한 장 미리보기에만 칠했다.
      paintHighlightLayer(frame, image, pdfFilePageResult(result, pageNumber), [0, 0, 1, 1]);
    } catch (error) {
      if (continuousView !== session || !frame.isConnected) return;
      continuousPageCache.delete(cacheKey);
      const message = document.createElement("span");
      message.textContent = `${pageNumber}쪽을 불러오지 못했습니다.`;
      const retryButton = document.createElement("button");
      retryButton.type = "button";
      retryButton.textContent = "다시 시도";
      retryButton.addEventListener("click", () => {
        continuousPageCache.clear();
        frame.dataset.pageState = "loading";
        frame.replaceChildren(`${pageNumber}쪽 불러오는 중…`);
        void loadContinuousPage(session, result, pageNumber, frame);
      });
      frame.dataset.pageState = "error";
      frame.replaceChildren(message, retryButton);
    } finally {
      pageLoading.dispose();
      if (session.loading.get(frame) === pageLoading) session.loading.delete(frame);
      if (cancelWaiting && session.cancel.get(frame) === cancelWaiting) session.cancel.delete(frame);
    }
  }

  function paintContinuousWindow(session, result, anchorPage) {
    if (continuousView !== session) return;
    const next = continuousPdfWindow(session.pageCount, anchorPage);
    const pageExtent = Number.parseFloat(getComputedStyle(root).getPropertyValue("--unilib-pdf-page-extent")) || DEFAULT_CONTINUOUS_PDF_PAGE_EXTENT;
    const extentChanged = session.pageExtent !== pageExtent;
    if (session.start === next.start && session.end === next.end && !extentChanged) return;
    session.pageExtent = pageExtent;
    session.start = next.start;
    session.end = next.end;
    session.visiblePage = Math.max(1, Math.min(session.pageCount, anchorPage));
    session.before.style.height = `${(next.start - 1) * pageExtent}px`;
    session.after.style.height = `${Math.max(0, session.pageCount - next.end) * pageExtent}px`;
    const activePages = new Set(next.pages);
    for (const [pageNumber, page] of session.pages) {
      if (!activePages.has(pageNumber)) {
        const frame = page.querySelector('.unilib-pdf-page-frame');
        session.loading.get(frame)?.dispose(); session.loading.delete(frame);
        session.cancel.get(frame)?.(); session.cancel.delete(frame);
        page.remove();
        session.pages.delete(pageNumber);
      }
    }
    for (const pageNumber of next.pages) {
      let page = session.pages.get(pageNumber);
      if (!page) {
        page = document.createElement("figure");
        page.className = "unilib-pdf-page";
        page.dataset.pdfPage = String(pageNumber);
        const caption = document.createElement("figcaption");
        caption.textContent = `${pageNumber} / ${session.pageCount}쪽`;
        const frame = document.createElement("div");
        frame.className = "unilib-pdf-page-frame";
        frame.dataset.pageState = "loading";
        page.append(caption, frame);
        session.pages.set(pageNumber, page);
        void loadContinuousPage(session, result, pageNumber, frame);
      }
      session.content.insertBefore(page, session.after);
    }
    stage.dataset.visiblePdfPage = String(session.visiblePage);
    stage.removeAttribute("aria-busy");
  }

  function renderContinuousPdf(result, keepScroll = null) {
    const pageCount = Math.max(1, Number(result.pageCount) || 1);
    const initialPage = Math.max(1, Math.min(pageCount, Number(result.firstMatchingPage || result.provenance?.pageNumber) || 1));
    const content = document.createElement("div");
    content.className = "unilib-pdf-continuous-content";
    const before = document.createElement("div");
    before.className = "unilib-pdf-spacer";
    const after = document.createElement("div");
    after.className = "unilib-pdf-spacer";
    content.append(before, after);
    const session = { resultId: result.id, pageCount, visiblePage: initialPage, start: 0, end: 0, pageExtent: 0, content, before, after, pages: new Map(), loading: new Map(), cancel: new Map() };
    continuousView = session;
    stage.classList.add("is-continuous-pdf");
    stage.setAttribute("aria-label", `${result.title} 전체 PDF ${pageCount}쪽`);
    stage.replaceChildren(content);
    paintContinuousWindow(session, result, initialPage);
    // 같은 PDF의 같은 쪽을 다시 그릴 때(뒤에서 자료가 늘어 다시 찾을 때 등)만 보던 자리 그대로 — 그 쪽 맨 위로 튀지 않게.
    // 다른 쪽 카드를 누른 것이면 그 쪽으로 간다(12-08 밤: 같은 파일이면 무조건 지키다 엉뚱한 쪽에 머물렀다).
    if (keepScroll && continuousPageAt(keepScroll.top, session) === initialPage) {
      stage.scrollTop = keepScroll.top;
      stage.scrollLeft = keepScroll.left;
    } else stage.scrollTop = (initialPage - 1) * session.pageExtent;
  }
  // 보이는 쪽: 창 가운데가 가리키는 쪽. 한 화면에 두 쪽 이상 보일 때는 첫 쪽 안에 기준점을 둔다.
  // 창이 한 쪽보다 클 때 창 가운데로 세면 p쪽 맨 위로 옮겨도 p+1쪽으로 잡혀 고른 쪽이 다음 쪽으로 바뀌었다.
  function continuousPageAt(scrollTop, session) {
    const extent = session.pageExtent || 1;
    return Math.max(1, Math.min(session.pageCount, Math.floor((scrollTop + Math.min(stage.clientHeight, extent) / 2) / extent) + 1));
  }

  // 오류는 한국어로만 보이고(원문은 title에), 제목은 지금 고른 자료로 맞춘다 — 앞 자료 이름이 남지 않게.
  function previewErrorText(error) {
    const raw = String(error instanceof Error ? error.message : error || "");
    if (navigator.onLine === false || /failed to fetch|networkerror|load failed|network|err_internet|err_name|timed? ?out/i.test(raw)) return "원본을 받아 오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요.";
    if (/[가-힣]/.test(raw)) return raw;
    return "미리보기를 열지 못했습니다. 다시 시도하세요.";
  }
  function showPreviewError(error, result = selectedResult()) {
    clearPreviewLoading();
    stage.removeAttribute("aria-busy");
    if (result) {
      overlay.querySelector("[data-unilib-preview-title]").textContent = result.title || "미리보기";
      overlay.querySelector("[data-unilib-preview-kind]").textContent = labelForKind(result.kind);
    }
    const message = document.createElement("div");
    message.className = "unilib-preview-error";
    const text = document.createElement("p");
    text.textContent = previewErrorText(error);
    text.title = String(error instanceof Error ? error.message : error || "");
    const retryButton = document.createElement("button");
    retryButton.type = "button";
    retryButton.className = "unilib-button";
    retryButton.textContent = "다시 시도";
    retryButton.addEventListener("click", () => {
      previewCache.clear();
      void renderPreview();
    });
    message.append(text, retryButton);
    clearTimeout(previewLoadingTimer); previewLoadingTimer = 0;
    stage.replaceChildren(message);
  }

  // 보여 줄 표시 범위(문항 전체·내용·그림)를 자료를 받기 전에 미리 정한다 — 종이 비율이 처음부터 최종 그림과 같게.
  let pendingThumbRatio = null;
  function previewTargetFor(result) {
    try {
      const representations = representationsForResult(result);
      const id = representations.length ? (isValidQuestionRepresentation(result, activeRepresentation) ? activeRepresentation : representations[0].id) : (result?.variants?.manual ? "manual" : "full");
      return resultForRepresentation(result, id) || result;
    } catch { return result; }
  }
  function aspectNumber(value) {
    const match = /^\s*([\d.]+)\s*\/\s*([\d.]+)\s*$/u.exec(String(value || ""));
    return match && Number(match[2]) > 0 ? Number(match[1]) / Number(match[2]) : null;
  }
  async function renderPreview(retry = 0) {
    const ownEpoch = ++previewEpoch;
    let result = selectedResult();
    const earlierScroll = { key: shownPreviewKey, ...stageScroll() };
    syncWholeButton();
    syncBookmarkMarks();
    clearPreviewLoading();
    const keepPrevious = shownPreviewKey === libraryResultIdentity(result) && shownPreviewRepresentation === activeRepresentation && !stage.classList.contains("is-continuous-pdf") && !!stage.querySelector(":scope > .unilib-preview-image");
    continuousView?.loading.forEach(pending => pending.dispose());
    continuousView = null;
    stage.classList.remove("is-continuous-pdf");
    stage.removeAttribute("data-visible-pdf-page");
    stage.querySelector(".unilib-preview-loading")?.remove();
    let pendingPaper = null;
    if (result) {
      // 11-12 사용자 「작게 떴다가 뾱 커진다」: 종이를 전체 문항 상자 비율로 먼저 깔고(자료를 받은 뒤에야 표시 범위 비율로 고침),
      // 그 안에 다르게 자른 카드 썸네일을 맞춰 넣어 크기가 두 번 튀었다 → 처음부터 보여 줄 범위의 비율로 종이를 깔고,
      // 비율이 다른 썸네일은 깔지 않는다(점 로딩만 → 최종 그림이 같은 칸에 그대로 나타남).
      // 자료를 받기 전에는 보여 줄 범위의 비율을 모를 수 있다 → 그동안 종이는 숨기고(로딩 점만), 비율이 정해지면 보인다.
      pendingPaper = createPreviewPaper(previewTargetFor(result));
      pendingPaper.classList.add("is-sizing");
      const thumbnail = list.querySelector(`[data-result-id="${CSS.escape(result.id)}"] .unilib-thumb img`);
      pendingThumbRatio = thumbnail?.naturalWidth && thumbnail?.naturalHeight ? thumbnail.naturalWidth / thumbnail.naturalHeight : null;
      const thumbnailSrc = thumbnail?.currentSrc || resultImage(result);
      const mountLoading = () => {
        previewLoadingTimer = 0;
        if (ownEpoch !== previewEpoch) return;
        stage.replaceChildren(pendingPaper);
        previewLoading = createLibraryPreviewLoading(stage, pendingPaper, thumbnailSrc);
      };
      if (keepPrevious) previewLoadingTimer = setTimeout(mountLoading, PREVIEW_LOADING_DELAY);
      else mountLoading();
    }
    const pdfMatches = result?.kind === "pdf" && Array.isArray(result.matches) ? result.matches : [];
    if (pdfMatchIndex >= pdfMatches.length) pdfMatchIndex = 0;
    const activePdfMatch = pdfMatches[pdfMatchIndex] || null;
    const matchNav = overlay.querySelector("[data-unilib-match-nav]");
    matchNav.hidden = pdfMatches.length < 2;
    overlay.querySelector("[data-unilib-match-position]").textContent = pdfMatches.length ? `${pdfMatchIndex + 1} / ${pdfMatches.length} · ${activePdfMatch.pageNumber}쪽` : "";
    const continuousPdf = result?.kind === "pdf" && activeTypes.length === 1 && activeTypes[0] === "pdf" && typeof result.loadPreview === "function";
    if (continuousPdf) {
      clearPreviewLoading();
      overlay.querySelector("[data-unilib-preview-title]").textContent = result.title || "PDF 전체 보기";
      overlay.querySelector("[data-unilib-preview-kind]").textContent = `전체 문서 · ${result.pageCount || 1}쪽`;
      overlay.querySelector("[data-unilib-preview-example]").hidden = !isExampleLibraryResult(result);
      overlay.querySelector("[data-unilib-representations]").hidden = true;
      overlay.querySelector("[data-unilib-highlight-legend]").hidden = true;
      overlay.querySelector("[data-unilib-match-context]").hidden = true;
      partOptionsHost.hidden = true;
      currentMaterialized = null;
      currentMaterializedIdentity = null;
      overlay.querySelector("[data-unilib-source-name]").textContent = result.sourceLabel || "PDF";
      overlay.querySelector("[data-unilib-source-meta]").textContent = resultSourceText(result);
      overlay.querySelector("[data-unilib-insert]").disabled = actionBusy;
      overlay.querySelector("[data-unilib-clip]").disabled = actionBusy;
      // 12-09: PDF 탭 전체 보기에서도 「클립보드에 복사」를 숨긴다(9162eec1 PDF 탭 정리 — 이 길만 빠져 있었다).
      overlay.querySelector("[data-unilib-clip]").hidden = isPdfTabView();
      syncHereButton(true);
      overlay.querySelector("[data-unilib-adjust]").hidden = false;
      overlay.querySelector("[data-unilib-source-download]").hidden = !pdfUi?.canDownloadPdf?.(result);
      const sourceOpen = overlay.querySelector("[data-unilib-source-open]");
      sourceOpen.textContent = "원문 페이지";
      sourceOpen.hidden = false;
      updateAiActionAvailability();
      const docKey = `pdf:${result.provenance?.documentId || result.id}`;
      renderContinuousPdf(result, earlierScroll.key === docKey ? earlierScroll : null);
      shownPreviewKey = docKey;
      return;
    }
    result = activePdfPageResult(result, pdfMatchIndex);
    if (activePdfMatch) result = { ...result, matchContext: activePdfMatch, highlights: activePdfMatch.highlights };
    if (result?.provenance?.provider === "pdf" && pdfUi?.resolveResult) {
      const requestIdentity = libraryResultIdentity(result);
      const resolution = await resolveLibraryPreviewResult(
        result,
        (value) => pdfUi.resolveResult(value),
        () => ownEpoch === previewEpoch && requestIdentity === libraryResultIdentity(activePdfPageResult(selectedResult(), pdfMatchIndex)),
      );
      if (resolution.status === "stale") return;
      if (resolution.status === "failed") {
        if (retry < 2 && /superseded|catalog changed while opening/iu.test(String(resolution.error?.message || resolution.error))) {
          await renderPreview(retry + 1);
          return;
        }
        showPreviewError(resolution.error);
        return;
      }
      invalidateAction();
      results = results.map((value) => libraryResultIdentity(value) === requestIdentity ? resolution.result : value);
      result = resolution.result;
    }
    if (cropSession && !cropSessionIsCurrent(cropSession, result)) closeCrop(false);
    const representations = representationsForResult(result);
    if (!isValidQuestionRepresentation(result, activeFigureRepresentation) || activeFigureRepresentation === "full" || activeFigureRepresentation === "image") activeFigureRepresentation = result?.variants?.manual ? "manual" : "figure:0";
    if (representations.length && !isValidQuestionRepresentation(result, activeRepresentation)) activeRepresentation = representations[0].id;
    if (!representations.length) activeRepresentation = result?.variants?.manual ? "manual" : "full";
    if (figureThumbnails && result?.cropType === "question") {
      activeRepresentation = result.variants?.manual || result.variants?.figures?.length ? activeFigureRepresentation : "full";
    }
    const materializeResult = resultForRepresentation(result, activeRepresentation);
    // 종이를 갈아끼우지 않고 비율만 맞춘다(두 번째 교체가 깜빡임이었다).
    if (pendingPaper) {
      pendingPaper.style.aspectRatio = createPreviewPaper(materializeResult).style.aspectRatio || "";
      // 비율이 정해졌다 — 다르게 자른 카드 썸네일이면 깔지 않는다(최종 그림이 같은 칸에 한 번만 나타나게).
      const ratio = aspectNumber(pendingPaper.style.aspectRatio);
      if (ratio && pendingThumbRatio && Math.abs(pendingThumbRatio / ratio - 1) > 0.04) previewLoading?.setPaper?.(pendingPaper, "");
      // 쪽 크기 정보가 없어 비율을 모르면(기본 3:4 종이가 됨) 끝까지 숨겨 둔다 — 최종 그림이 그 자리에 바로 나타난다.
      if (ratio) pendingPaper.classList.remove("is-sizing");
    }
    const representationHost = overlay.querySelector("[data-unilib-representations]");
    representationHost.hidden = representations.length === 0;
    representationHost.replaceChildren(...representations.map((option) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.representation = option.id;
      button.innerHTML = option.id === "image" ? ICONS.kindImage : ICONS.viewQuestion;
      button.title = option.id === "image" ? "그림만" : "문항 전체";
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-pressed", String(option.id === activeRepresentation || (option.id === "image" && activeRepresentation !== "full")));
      return button;
    }));
    const imageChoices = [...(result?.variants?.manual ? [{ label: "조정한 범위", value: "manual" }] : []), ...(result?.variants?.figures ?? []).map((figure, index) => ({ label: figure.label || `이미지 ${index + 1}`, value: `figure:${index}` }))];
    if (imageChoices.length > 1 && activeRepresentation !== "full") {
      const picker = document.createElement("select");
      picker.dataset.figurePicker = "";
      picker.setAttribute("aria-label", "문항 이미지 선택");
      picker.replaceChildren(...imageChoices.map((choice) => new Option(choice.label, choice.value)));
      picker.value = activeRepresentation === "image" ? imageChoices[0].value : activeRepresentation;
      representationHost.append(picker);
    }
    if (result?.kind === "crop" && result.cropType === "question" && imageChoices.length === 0) {
      // 11-05 시안 v8: 그림을 못 찾았으면 「그림만」 아이콘을 끈 채로 두고, 누르면 직접 자르기로 이어 준다.
      const cropButton = document.createElement("button");
      cropButton.type = "button";
      cropButton.dataset.unilibCropOffer = "";
      cropButton.className = "is-unavailable";
      cropButton.innerHTML = ICONS.kindImage;
      cropButton.title = "자동으로 찾은 그림이 없습니다 — 눌러서 직접 자르기";
      cropButton.setAttribute("aria-label", cropButton.title);
      representationHost.append(cropButton);
    }
    const matchContext = overlay.querySelector("[data-unilib-match-context]");
    matchContext.hidden = !result?.matchContext?.snippet;
    matchContext.replaceChildren(...highlightTextParts(result?.matchContext?.snippet || "", query.value).map((part) => {
      const node = document.createElement(part.match ? "mark" : "span");
      node.textContent = part.text;
      return node;
    }));
    const legend = overlay.querySelector("[data-unilib-highlight-legend]");
    const legendTerms = result?.matchContext?.terms ?? [];
    const misses = new Set(result?.matchContext?.misses ?? []);
    legend.hidden = true; // 12-07: 배지 점이 범례를 대신한다(배지 검색)
    legend.querySelector("ul").replaceChildren(...legendTerms.map((term) => {
      const item = document.createElement("li");
      const swatch = document.createElement("span");
      swatch.style.setProperty("--unilib-highlight-color", term.color);
      item.append(swatch, document.createTextNode(`${term.label}${misses.has(term.termId) ? " · 좌표 없음" : ""}`));
      return item;
    }));
    currentMaterialized = null;
    currentMaterializedIdentity = null;
    partOptionsHost.hidden = result?.provenance?.provider !== "parts";
    overlay.querySelector("[data-unilib-preview-title]").textContent = result?.title || "미리보기";
    overlay.querySelector("[data-unilib-preview-kind]").textContent = result ? labelForKind(result.kind) : "자료를 선택하세요";
    overlay.querySelector("[data-unilib-preview-example]").hidden = !isExampleLibraryResult(result);
    overlay.querySelector("[data-unilib-source-name]").textContent = result?.sourceLabel || "—";
    overlay.querySelector("[data-unilib-source-meta]").textContent = result ? resultSourceText(result) : "—";
    const pdfOnly = isPdfTabView();
    const insert = overlay.querySelector("[data-unilib-insert]");
    const insertRepresentation = selectedInsertRepresentation(result, activeRepresentation, activeFigureRepresentation);
    const actionAllowed = canInsertLibraryResult(result, insertRepresentation);
    insert.disabled = actionBusy || !actionAllowed;
    if (pdfOnly) insert.hidden = true;
    const usable = Boolean(result && usableActionRepresentation(result, activeRepresentation, activeFigureRepresentation));
    { const c = overlay.querySelector('[data-unilib-clip]'); if (c) { c.hidden = pdfOnly; c.disabled = actionBusy || !usable; } }
    insert.title = result?.kind === "crop" && !insert.disabled ? "선택한 이미지만 캔버스에 삽입" : result?.kind === "crop" ? "이미지를 선택해야 삽입할 수 있습니다" : "";
    syncHereButton(usable);
    // 1.7.3 F182: 「PDF에서 자르기」 보임을 먼저 정해야 AI 단추 폭(data-ai-wide)이 지금 결과 기준으로 계산된다.
    overlay.querySelector("[data-unilib-adjust]").hidden = result?.provenance?.provider !== "pdf";
    updateAiActionAvailability();
    overlay.querySelector("[data-unilib-source-download]").hidden = !pdfUi?.canDownloadPdf?.(result);
    const sourceOpen = overlay.querySelector("[data-unilib-source-open]");
    const isPdf = result?.provenance?.provider === "pdf";
    const revealable = Boolean(result?.provenance?.documentId && desktopLibrary?.revealItem);
    const sourceUrl = safeExternalSourceUrl(result?.provenance?.sourceUrl);
    sourceOpen.textContent = isPdf ? "원문 페이지" : "출처 열기";
    sourceOpen.hidden = !result || (!isPdf && !revealable && !sourceUrl);
    if (!result) {
      if (searchReadiness === 'loading' && !query.value.trim()) setPreviewLoading();
      else { stage.textContent = '검색 결과를 선택하세요.'; stage.removeAttribute('aria-busy'); }
      return;
    }
    try {
      const activeProvider = await provider();
      const previewPixelWidth = result.kind === "crop" && result.cropType === "question" && result.provenance?.provider === "pdf"
        ? Math.ceil(stage.clientWidth * (window.devicePixelRatio || 1)) : undefined;
      const cacheKey = JSON.stringify([previewPixelWidth, libraryResultIdentity(materializeResult), materializeResult.provenance?.rect, result.revision ?? activeProvider.revision, activeRepresentation, getPartOptions()]);
      let pending = previewCache.get(cacheKey);
      if (!pending) {
        pending = result.kind === "pdf" && typeof result.loadPreview === "function"
          ? result.loadPreview(activePdfMatch?.pageNumber || result.firstMatchingPage || 1)
          : activeProvider.materialize(materializeResult, { ...getPartOptions(), preview: true, previewPixelWidth, representation: materializationRepresentation(result, activeRepresentation) });
        previewCache.set(cacheKey, pending);
        pending.catch(() => { if (previewCache.get(cacheKey) === pending) previewCache.delete(cacheKey); });
        if (previewCache.size > 24) previewCache.delete(previewCache.keys().next().value);
      }
      const materialized = await pending;
      if (ownEpoch !== previewEpoch || result.id !== selectedId) return;
      currentMaterialized = materialized;
      currentMaterializedIdentity = libraryResultIdentity(result);
      const src = resultImage(result, materialized);
      if (src) {
        const frame = document.createElement("div");
        frame.className = "unilib-preview-image";
        const image = new Image();
        image.alt = result.title;
        image.src = src;
        await image.decode();
        if (ownEpoch !== previewEpoch || result.id !== selectedId) return;
        frame.append(image);
        const previewCrop = materializeResult.provenance?.rect ?? [0, 0, 1, 1];
        const keys = result?.cropType === "question" ? await loadAnswerKeys() : null;
        if (ownEpoch !== previewEpoch || result.id !== selectedId) return;
        const answerMarks = answerHighlights(result, keys);
        paintHighlightLayer(frame, image, { ...result, answerHighlights: answerMarks }, previewCrop);
        // 정답 표시 단추: 정답 형광펜이 있는 문항에서만 보인다. 끄면 형광펜만 숨긴다(다시 그리지 않음).
        const answerToggle = overlay.querySelector("[data-unilib-answers]");
        if (answerToggle) { answerToggle.hidden = !answerMarks.length; answerToggle.setAttribute("aria-pressed", String(answersShown())); }
        if (activeRepresentation === "full") paintFigureChoiceLayer(frame, image, figureChoicesForResult(result, activeFigureRepresentation), (representation) => {
          invalidateAction();
          activeFigureRepresentation = representation;
          syncThumbnailCrops();
          void renderPreview();
        });
        clearTimeout(previewLoadingTimer); previewLoadingTimer = 0;
        // 흐린 종이(같은 비율)를 보던 자리, 또는 같은 자료를 다시 그릴 때 보던 자리를 지킨다.
        const previewKey = libraryResultIdentity(result);
        const keepScroll = stage.contains(pendingPaper) ? stageScroll() : earlierScroll.key === previewKey ? earlierScroll : null;
        stage.replaceChildren(frame);
        restoreStageScroll(keepScroll);
        shownPreviewKey = previewKey;
        shownPreviewRepresentation = activeRepresentation;
        previewLoading?.complete(frame, image); previewLoading = null;
        stage.removeAttribute("aria-busy");
      } else { showPreviewError(new Error("미리보기 이미지가 없습니다.")); }
    } catch (error) {
      if (ownEpoch !== previewEpoch) return;
      // 11-09: 여는 사이에 학평 자료가 합쳐지면(catalog changed) 오류 대신 바로 다시 연다.
      if (retry < 2 && /superseded|catalog changed while opening/iu.test(String(error?.message || error))) {
        await renderPreview(retry + 1);
        return;
      }
      showPreviewError(error);
    }
  }

  async function refreshDesktopSources(sync = false, isCurrent = () => true) {
    if (!desktopLibrary) return;
    let snapshot;
    if (sync && pdfUi?.syncDesktopConnections) {
      snapshot = await pdfUi.syncDesktopConnections();
      if (!isCurrent()) return;
      onDesktopSnapshot?.(snapshot);
      desktopWarnings = snapshot?.warnings || [];
      pendingIndexCount = (snapshot?.documents || []).filter((record) => ["reading", "unindexed", "indexing"].includes(record.indexState?.state)).length;
      followBackgroundIndexing(snapshot, isCurrent);
    } else {
      snapshot = await desktopLibrary.connections();
      if (!isCurrent()) return;
      desktopWarnings = [];
    }
    desktopConnections = snapshot?.connections || [];
    if (desktopWarnings.length) setStatus(`${desktopWarnings.length}개 파일을 안전 제한으로 건너뛰었습니다. 파일 크기를 확인하세요.`, true);
    await renderSources(isCurrent);
  }

  const hasOpenDrawer = () =>
    window.matchMedia("(max-width: 1099px)").matches && root.classList.contains("preview-open")
      && !(window.matchMedia("(min-width: 768px)").matches && root.classList.contains("folders-collapsed"))// 나란히 배치에서는 서랍이 아니다
    || window.matchMedia("(max-width: 767px)").matches && root.classList.contains("folders-open");
  function closeDrawers() {
    root.classList.remove("folders-open", "preview-open");
    if (window.matchMedia("(max-width: 767px)").matches) setMobileFoldersOpen(false);
  }
  function closeExpandedReader() {
    root.classList.remove("is-reader-expanded");
    overlay.querySelector("[data-unilib-preview]").classList.remove("library-reader--expanded");
  }
  let cancelAiHandoff = null;
  // 1.7.3 밤샘 점검: 라이브러리 위에서 연 클립보드의 「AI 이미지·그래프」 칸이 AI 창을 열 때 라이브러리를 닫게 한다
  // (닫지 않으면 AI 창이 라이브러리 밑에 열려 가려졌다). main.js가 이 신호를 보낸다 — 열려 있는 라이브러리만 닫힌다.
  window.addEventListener('5e:library-close-request', () => close({ restoreFocus: false }));
  // 12-01: 닫은 뒤에도 PDF 문서·pdf.js 일꾼·미리보기 캐시(런타임 64MB + 만든 그림 32MB + 쪽 그림 약속들)가 그대로 남았다.
  // 닫고 60초 동안 다시 열지 않으면 비운다 — 바로 다시 열 때는 그대로 빠르고, 다음에 열면 필요한 쪽만 다시 만든다.
  // 화면에 남아 있는 마지막 미리보기(DOM)와 작은 목록 그림(thumbnailCache)은 그대로 둔다.
  let idleReleaseTimer = 0;
  const releaseIdleCaches = () => {
    idleReleaseTimer = 0;
    if (motion.isOpen()) return;
    previewCache.clear();
    continuousPageCache.clear();
    void Promise.resolve().then(() => pdfUi?.clearPreviewCache?.()).catch(() => {});
  };
  const popButton=overlay.querySelector('[data-pop-library]');
  let detached=null;
  function rejoin(){
    if(!detached)return;
    const child=detached;detached=null;
    document.body.append(overlay);
    popButton.textContent='↗';popButton.title='별도 창으로 열기';
    popButton.setAttribute('aria-label',popButton.title);
    if(!child.closed)child.close();
  }
  popButton.onclick=()=>{
    if(detached)return rejoin();
    const child=window.open('about:blank','five-e-pane-library','popup,width=1260,height=850');
    if(!child)return setStatus('새 창을 열 수 없습니다.',true);
    detached=child;
    const doc=child.document;
    doc.title='5E · 라이브러리';
    Object.assign(doc.documentElement.dataset,document.documentElement.dataset);
    for(const node of document.querySelectorAll('head style,head link[rel=stylesheet]')){
      const sheet=node.cloneNode(true);if(node.href)sheet.href=node.href;doc.head.append(sheet);
    }
    const style=doc.createElement('style');
    style.textContent='.unified-library-overlay{position:fixed!important;inset:0!important;width:100%!important;height:100%!important}';
    doc.head.append(style);
    child.addEventListener('pagehide',()=>{
      if(detached!==child)return;
      detached=null;document.body.append(overlay);
      popButton.textContent='↗';popButton.title='별도 창으로 열기';popButton.setAttribute('aria-label',popButton.title);
      close({restoreFocus:false});
    },{once:true});
    popButton.textContent='↙';popButton.title='원래 창에 붙이기';popButton.setAttribute('aria-label',popButton.title);
    doc.body.append(overlay);
  };
  function close({ restoreFocus = true, keyboard = lastInteractionWasKeyboard, aiHandoff = false } = {}) {
    rejoin();
    libraryLoading.reset();
    clearPreviewLoading();
    continuousView?.loading.forEach(pending => pending.dispose());
    if (!motion.isOpen()) return;
    // WebKit can reset nested scroll positions while the overlay is hidden.
    closedResultViewport = restoringResultViewport ?? snapshotResultViewport();
    clearTimeout(idleReleaseTimer);
    idleReleaseTimer = setTimeout(releaseIdleCaches, LIBRARY_IDLE_RELEASE_MS);
    openEpoch += 1;
    invalidateAction();
    cancelPlacementChoice?.();
    cancelSpacePress?.();
    if (!wholeConfirm.hidden) closeWholeConfirm();
    searchEpoch += 1;
    searchController?.abort();
    searchScheduler.cancel();
    previewEpoch += 1;
    thumbnailEpoch += 1;
    figureObserver.disconnect();
    thumbnailQueue.clear();
    thumbnailObserver?.disconnect();
    thumbnailObserver = null;
    motion.hide({ onHidden: () => {
      cancelAiHandoff?.(); cancelAiHandoff = null;
      pdfUi?.deactivate?.();
      setDriveSettingsOpen(false);
      setLocalInstallOpen(false);
      root.classList.remove("consumer-mode");
      closeDrawers();
      closeExpandedReader();
      closeCrop(false);
    } });
    if (aiHandoff) cancelAiHandoff = animateLibraryAiHandoff(overlay, root, document.getElementById('ai-image-panel'));
    const closingConsumer = referenceConsumer;
    referenceConsumer = null;
    closingConsumer?.onClose?.();
    const activeElement = document.activeElement;
    if (activeElement && overlay.contains(activeElement)) activeElement.blur?.();
    if (restoreFocus && keyboard) {
      const focusTarget = returnFocus;
      focusTarget?.focus?.({ preventScroll: true });
      queueMicrotask(() => focusTarget?.focus?.({ preventScroll: true }));
    }
    window.dispatchEvent(new CustomEvent("5e:library-closed", { detail: { library: "unified" } }));
  }
  async function open(trigger) {
    if(detached&&!detached.closed){detached.focus();return;}
    clearTimeout(idleReleaseTimer); idleReleaseTimer = 0;
    cancelAiHandoff?.(); cancelAiHandoff = null;
    opener = libraryOpener(referenceConsumer);
    syncHereButton();
    const retainedViewport = motion.isOpen() ? null : closedResultViewport;
    restoringResultViewport = retainedViewport;
    const ownOpenEpoch = ++openEpoch;
    const isCurrentOpen = () => ownOpenEpoch === openEpoch && motion.isOpen();
    invalidateAction();
    returnFocus = trigger || document.activeElement;
    motion.show({ origin: trigger });
    if(!results.length){setResultState("loading", "라이브러리를 불러오는 중…");setPreviewLoading();overlay.querySelector('[data-unilib-count]').textContent='불러오는 중';}
    setSearchPaneOpen(searchPaneOpen);
    applyFindWidth();
    setPreviewPaneOpen(previewPaneOpen);
    // 1.8.0 개편: ✕ 없이 Esc로 닫으니, 옆줄(하네스 틀)에서 열어도 초점을 바로 겹 창 검색칸으로 가져온다(결과를 다 그릴 때까지 기다리지 않음).
    draft.focus({ preventScroll: true });
    setFolderLoading("loading");
    // Keep search, DOM replacement and PDF initialization outside the entrance
    // frames. Reopening retains the last usable preview throughout the motion.
    await new Promise(resolve=>{
      if(overlay.dataset.modalMotionState==='open'){resolve();return;}
      const observer=new MutationObserver(()=>{
        if(['open','closed'].includes(overlay.dataset.modalMotionState)){observer.disconnect();resolve();}
      });
      observer.observe(overlay,{attributes:true,attributeFilter:['data-modal-motion-state']});
    });
    if (!isCurrentOpen()) return;
    try {
      if (desktopLibrary) await pdfUi?.activate?.();
      if (!isCurrentOpen()) return;
      if (desktopLibrary && pdfUi?.syncDesktopConnections) {
        const snapshot = await pdfUi.syncDesktopConnections();
        if (!isCurrentOpen()) return;
        desktopConnections = snapshot?.connections || [];
        desktopWarnings = snapshot?.warnings || [];
        pendingIndexCount = (snapshot?.documents || []).filter((record) => ["reading", "unindexed", "indexing"].includes(record.indexState?.state)).length;
        onDesktopSnapshot?.(snapshot);
        followBackgroundIndexing(snapshot, isCurrentOpen);
        void pdfUi?.prewarmDesktopDocuments?.(); // 12-07: 내 자료 PDF를 뒤에서 미리 열어 첫 카드 그림을 빨리
        if (desktopWarnings.length) setStatus(`${desktopWarnings.length}개 파일을 안전 제한으로 건너뛰었습니다.`, true);
      }
      if (!await renderSources(isCurrentOpen)) return;
      if (!isCurrentOpen()) return;
      setLocalFolderError("");
      setFolderLoading("ready");
      await runSearch({ preservePreview: true, retainedViewport });
      if (isCurrentOpen()) { restoringResultViewport = null; draft.focus({ preventScroll: true }); }
    } catch (error) {
      if (!isCurrentOpen()) return;
      const message = error instanceof Error ? error.message : String(error);
      setLocalFolderError(message);
      setFolderLoading("error", message);
      setResultState('error', '라이브러리를 불러오지 못했습니다. 다시 시도해 주세요.');
      stage.removeAttribute("aria-busy");
      stage.textContent = "미리보기를 준비하지 못했습니다. 폴더 연결을 확인해 주세요.";
      setStatus(`라이브러리 폴더를 불러오지 못했습니다: ${message}`, true);
    }
  }

  tree.addEventListener("change", async (event) => {
    const desktopInput = event.target.closest("[data-desktop-folder-id]");
    if (desktopInput) {
      desktopInput.disabled = true;
      try {
        await desktopLibrary.setFolderSelection(desktopInput.dataset.desktopFolderId, desktopInput.checked);
        await refreshDesktopSources(true);
        await runSearch();
      } catch (error) {
        setStatus(`폴더 선택 변경 실패: ${error instanceof Error ? error.message : error}`, true);
        await renderSources();
      }
      return;
    }
    const input = event.target.closest("[data-source-id]");
    if (!input) return;
    const activeProvider = await provider();
    const sources = activeProvider.getSources();
    const source = sources.find((item) => item.id === input.dataset.sourceId);
    const affected = descendantLeafIds(source?.id, sources);
    if (!affected.length && source?.id) affected.push(source.id);
    affected.filter(Boolean).forEach((id) => input.checked ? enabledSources.add(id) : enabledSources.delete(id));
    if (["group", "category", "folder"].includes(source?.kind)) input.checked ? excludedSourceGroups.delete(source.id) : excludedSourceGroups.add(source.id);
    saveEnabledSources(storage, enabledSources, excludedSourceGroups, knownSourceIds);
    await renderSources();
    await runSearch();
  });
  tree.addEventListener("click", async (event) => {
    // B6(태그 21): ⚠ 단추 → 오류 팝오버
    const warnBtn = event.target.closest("[data-unilib-local-error-warn]");
    if (warnBtn) { event.preventDefault(); event.stopPropagation(); openLocalErrorPop(warnBtn); return; }
    const groupOpen = event.target.closest("[data-source-group-open]");
    if (groupOpen) {
      event.preventDefault();
      const group = groupOpen.dataset.sourceGroupOpen, open = !openSourceGroups.has(group);
      open ? openSourceGroups.add(group) : openSourceGroups.delete(group);
      groupOpen.setAttribute("aria-expanded", String(open));
      groupOpen.closest(".unilib-tree-group")?.classList.toggle("is-open", open);
      for (let item = groupOpen.closest(".unilib-tree-group")?.nextElementSibling; item && !item.classList.contains("unilib-tree-group"); item = item.nextElementSibling) item.classList.toggle("is-group-collapsed", !open);
      return;
    }
    const folderSwitch = event.target.closest("[data-local-folder-switch]");
    const localMaster = event.target.closest('[data-source-group-switch="local"]');
    if (folderSwitch || localMaster) {
      event.preventDefault();
      const control = folderSwitch || localMaster, on = control.getAttribute("aria-checked") !== "true";
      control.disabled = true;
      try {
        const sources = (await provider()).getSources();
        const roots = sourceGroupRoots.local || [];
        if (folderSwitch) {
          const root = roots[Number(folderSwitch.dataset.localFolderSwitch)];
          if (!root) return;
          // 꺼 둔 묶음에서 폴더 하나를 켜면 묶음도 켠다(나머지는 꺼진 채로).
          if (on && localGroupOff()) {
            for (const other of roots) if (other !== root && other.checked) await setLocalRoot(other, false, sources);
            localGroup = { on: true, remembered: {} };
          }
          await setLocalRoot(root, on, sources);
        } else if (!on) {
          localGroup = { on: false, remembered: Object.fromEntries(roots.map((root) => [root.key, Boolean(root.checked)])) };
          for (const root of roots) if (root.checked) await setLocalRoot(root, false, sources);
        } else {
          const remembered = localGroup.remembered || {};
          localGroup = { on: true, remembered: {} };
          for (const root of roots) await setLocalRoot(root, remembered[root.key] !== false, sources);
        }
        saveLocalGroup();
        saveEnabledSources(storage, enabledSources, excludedSourceGroups, knownSourceIds);
        if (roots.some((root) => root.desktop)) await refreshDesktopSources(true);
        renderedSourceKey = "";
        await renderSources();
        renderBookmarkBox();
        await runSearch();
      } catch (error) {
        setStatus(`내 자료 폴더를 바꾸지 못했습니다: ${error instanceof Error ? error.message : error}`, true);
        control.disabled = false;
      }
      return;
    }
    const groupSwitch = event.target.closest("[data-source-group-switch]");
    if (groupSwitch) {
      event.preventDefault();
      const group = groupSwitch.dataset.sourceGroupSwitch, on = groupSwitch.getAttribute("aria-checked") !== "true";
      groupSwitch.disabled = true;
      try {
        const activeProvider = await provider();
        const sources = activeProvider.getSources();
        for (const root of sourceGroupRoots[group] || []) {
          if (root.desktop) { await desktopLibrary?.setFolderSelection(root.desktop.folderId, on); continue; }
          const affected = descendantLeafIds(root.id, sources);
          if (!affected.length) affected.push(root.id);
          affected.forEach((id) => on ? enabledSources.add(id) : enabledSources.delete(id));
          on ? excludedSourceGroups.delete(root.id) : excludedSourceGroups.add(root.id);
        }
        saveEnabledSources(storage, enabledSources, excludedSourceGroups, knownSourceIds);
        if ((sourceGroupRoots[group] || []).some((root) => root.desktop)) await refreshDesktopSources(true);
        await renderSources();
        await runSearch();
      } catch (error) {
        setStatus(`검색 위치를 바꾸지 못했습니다: ${error instanceof Error ? error.message : error}`, true);
        groupSwitch.disabled = false;
      }
      return;
    }
    const browse = event.target.closest("[data-browse-source]");
    if (browse && !event.target.closest("input")) {
      event.preventDefault();
      enabledSources = new Set([browse.dataset.browseSource]);
      activeTypes = ["pdf"];
      updateTypeControls();
      void renderSources().then(runSearch);
      return;
    }
    const toggle = event.target.closest("[data-tree-toggle]");
    if (!toggle || toggle.disabled) return;
    const id = toggle.dataset.treeToggle;
    if (expandedSources.has(id)) expandedSources.delete(id); else expandedSources.add(id);
    try { storage.setItem(TREE_STORAGE_KEY, JSON.stringify([...expandedSources])); } catch {}
    void renderSources();
  });
  const focusResultCard = (id) => {
    const index = results.findIndex(result => result.id === id);
    if (index >= renderedResultCount) appendResultBatch(index);
    const card = list.querySelector(`[data-result-id="${CSS.escape(id)}"]`);
    if (!card) return;
    card.focus({ preventScroll: true });
    const scroller = overlay.querySelector(".unilib-result-scroll");
    const cardBounds = card.getBoundingClientRect();
    const scrollBounds = scroller.getBoundingClientRect();
    if (cardBounds.top < scrollBounds.top) scroller.scrollTop += cardBounds.top - scrollBounds.top;
    else if (cardBounds.bottom > scrollBounds.bottom) scroller.scrollTop += cardBounds.bottom - scrollBounds.bottom;
  };
  // 카드를 고르면 미리보기 칸이 열리며 결과 칸 높이가 줄어든다(예: 714→241px). 고른 카드를 칸 안으로 맞춘 뒤에 줄어들어
  // 카드가 칸 밖에 남던 것 — 미리보기를 그린 뒤(와 그 다음 프레임) 고른 카드가 칸 밖이면 가장 가까운 쪽으로 다시 맞춘다(초점은 그대로).
  const keepSelectedInView = (id) => {
    if (id !== selectedId || overlay.hidden || restoringResultViewport) return;
    const card = list.querySelector(`[data-result-id="${CSS.escape(id)}"]`);
    if (!card) return;
    const scroller = overlay.querySelector(".unilib-result-scroll");
    const cardBounds = card.getBoundingClientRect(), scrollBounds = scroller.getBoundingClientRect();
    if (cardBounds.bottom > scrollBounds.bottom) scroller.scrollTop += cardBounds.bottom - scrollBounds.bottom;
    else if (cardBounds.top < scrollBounds.top) scroller.scrollTop += cardBounds.top - scrollBounds.top;
  };
  list.addEventListener("click", (event) => {
    cancelSpacePress();
    const card = event.target.closest("[data-result-id]");
    if (!card) return;
    invalidateAction();
    selectedId = card.dataset.resultId;
    pdfMatchIndex = 0;
    const variants = selectedResult()?.variants;
    activeFigureRepresentation = variants?.manual ? "manual" : "figure:0";
    activeRepresentation = figureThumbnails ? (variants?.manual || variants?.figures?.length ? activeFigureRepresentation : "image") : "full";
    if (figureThumbnails && activeRepresentation !== "full") syncThumbnailCrops();
    updateResultSelection();
    focusResultCard(selectedId);
    const id = selectedId;
    void Promise.resolve(renderPreview()).finally(() => {
      keepSelectedInView(id);
      requestAnimationFrame(() => keepSelectedInView(id));
    });
  });
  list.addEventListener("click", (event) => {
    const pick = event.target.closest("[data-unilib-pick]");
    if (pick) { event.preventDefault(); event.stopPropagation(); togglePick(pick.dataset.unilibPick); return; }
    const cardCopy = event.target.closest("[data-unilib-card-copy]");
    if (cardCopy) { event.preventDefault(); event.stopPropagation(); void copyCardToClipboard(cardCopy.dataset.unilibCardCopy); return; }
    const star = event.target.closest("[data-unilib-bm]");
    if (!star) return;
    event.preventDefault(); event.stopPropagation();
    // 11-12: 화면에 칠해진 상태가 아니라 저장된 별표 기록을 기준으로 켜고 끈다(결과가 다시 그려지는 순간 눌러도 꼬이지 않게).
    const target = results.find((item) => item.id === star.dataset.unilibBm);
    if (target) toggleResultBookmark(target, !isBookmarked(target), star);
  }, true);
  list.addEventListener('dblclick', event => {
    if (!event.target.closest('[data-result-id]')) return;
    event.preventDefault(); cancelSpacePress();
    void openExpandedPreview(libraryResultIdentity(selectedActiveResult()));
  });
  overlay.querySelector("[data-unilib-crop-tray-toggle]").addEventListener("click", () => {
    cropTrayExpanded = !cropTrayExpanded;
    renderCropTray();
  });
  overlay.querySelector("[data-unilib-crop-tray-gallery]").addEventListener("click", (event) => {
    const remove = event.target.closest("[data-unilib-crop-tray-remove]");
    if (!remove) return;
    const id = remove.dataset.unilibCropTrayRemove;
    acceptedAssets.delete(id);
    invalidateAction();
    updateResultSelection();
  });
  overlay.querySelector("[data-unilib-representations]").addEventListener("click", (event) => {
    if (event.target.closest("[data-unilib-crop-offer]")) {
      overlay.querySelector("[data-unilib-adjust]").click();
      return;
    }
    const button = event.target.closest("[data-representation]");
    if (!button) return;
    invalidateAction();
    figureThumbnails = button.dataset.representation !== "full";
    activeRepresentation = button.dataset.representation === "image" ? activeFigureRepresentation : button.dataset.representation;
    syncThumbnailCrops();
    void renderPreview();
  });
  overlay.querySelector("[data-unilib-representations]").addEventListener("change", (event) => {
    const picker = event.target.closest("[data-figure-picker]");
    if (!picker) return;
    invalidateAction();
    figureThumbnails = true;
    activeRepresentation = picker.value;
    activeFigureRepresentation = picker.value;
    syncThumbnailCrops();
    void renderPreview();
  });
  // A deferred search must not invalidate an accepted-crop handoff when its
  // selected source is unchanged. runSearch still invalidates a new selection.
  const searchScheduler = createSearchScheduler(() => runSearch({ preservePreview: true }));
  // 배지: 낱말 하나 = 배지 하나. 색은 검색 형광과 같은 순서(하늘부터)로, 배지 점이 곧 범례다.
  const chipWords = () => query.value.trim() ? [...new Set(query.value.trim().split(/\s+/u))] : [];
  // 12-07: 배지는 바뀐 것만 넣고 뺀다(통째로 다시 그리면 누를 때 깜박였다). 배지 아무 곳이나 누르면 빠지고,
  // 마우스를 올리면 색 점 자리에 ×가 떠서 「누르면 빠진다」를 보여 준다(폭이 그대로라 옆 배지가 흔들리지 않음).
  const chipNodes = new Map();
  const DRAFT_PLACEHOLDER = draft.placeholder;
  function renderChips() {
    const words = chipWords();
    const terms = queryHighlightTerms(query.value);
    for (const [word, node] of chipNodes) if (!words.includes(word)) { node.remove(); chipNodes.delete(word); }
    words.forEach((word, index) => {
      let chip = chipNodes.get(word);
      if (!chip) {
        // <button>이면 바깥 <label>이 칸 빈 곳 클릭을 첫 배지로 넘겨 배지가 빠졌다 → 일반 요소 + 키보드(Enter·Space)로.
        chip = document.createElement("span"); chip.className = "unilib-chip"; chip.setAttribute("role", "button"); chip.tabIndex = 0;
        chip.dataset.unilibChip = word; chip.title = "눌러서 빼기"; chip.setAttribute("aria-label", `${word} 빼기`);
        const label = document.createElement("span"); label.textContent = word;
        const mark = document.createElement("span"); mark.className = "unilib-chip-x"; mark.setAttribute("aria-hidden", "true"); mark.textContent = "×";
        chip.append(mark, label);
        chipNodes.set(word, chip);
      }
      const first = queryHighlightTerms(word)[0];
      chip.style.setProperty("--unilib-chip-color", terms.find((term) => term.term === first?.term)?.color ?? highlightColorAt(index));
      if (chipHost.children[index] !== chip) chipHost.insertBefore(chip, chipHost.children[index] || null);
    });
    draft.placeholder = words.length ? "" : DRAFT_PLACEHOLDER;
    chipHost.classList.toggle("is-over", chipHost.scrollWidth > chipHost.clientWidth + 6);
  }
  const searchNow = () => { renderChips(); return searchScheduler.enter(); };
  function commitDraft() {
    const words = draft.value.trim().split(/\s+/u).filter(Boolean);
    if (!words.length) return false;
    const next = chipWords(); for (const word of words) if (!next.includes(word)) next.push(word);
    query.value = next.join(" "); draft.value = ""; enterHint.hidden = true;
    leaveBookmarks();
    void searchNow();
    return true;
  }
  let enterAfterComposition = false;
  draft.addEventListener("compositionend", () => { if (enterAfterComposition) { enterAfterComposition = false; setTimeout(commitDraft, 0); } });
  // 12-07: 칠 때는 검색하지 않으니, 치는 동안 칸 안 오른쪽에 「Enter ↵」만 작게(설명 줄을 결과 위에 띄우면 로딩 막대·카드 제목과 겹쳤다).
  const enterHint = overlay.querySelector("[data-unilib-enter-hint]");
  draft.addEventListener("input", () => { cancelSpacePress(); enterHint.hidden = !draft.value.trim(); });
  draft.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      // 한글 조합 중 Enter는 조합이 끝난 뒤 배지로(반쪽 글자 배지를 만들지 않음).
      if (event.isComposing || event.keyCode === 229) { enterAfterComposition = true; return; }
      if (commitDraft()) return;
      // 칠 낱말이 없으면 예전처럼 검색하고 첫 결과로.
      void Promise.resolve(searchNow()).then(() => { if (!overlay.hidden && results.length) focusResultCard(results[0].id); });
      return;
    }
    if (event.key === "Backspace" && !draft.value && !event.isComposing) {
      const words = chipWords(); if (!words.length) return;
      event.preventDefault();
      words.pop(); query.value = words.join(" ");
      void searchNow();
    }
  });
  const removeChip = (chip) => { query.value = chipWords().filter((word) => word !== chip.dataset.unilibChip).join(" "); void searchNow(); draft.focus(); };
  chipHost.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-unilib-chip]"); if (!chip) return;
    event.preventDefault(); removeChip(chip);
  });
  chipHost.addEventListener("keydown", (event) => {
    const chip = event.target.closest("[data-unilib-chip]"); if (!chip || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault(); event.stopPropagation(); removeChip(chip);
  });
  renderChips();
  const updateTypeControls = () => {
    const all = activeTypes.length === LIBRARY_TYPES.length;
    overlay.querySelectorAll("[data-unilib-type]").forEach((item) => item.setAttribute("aria-pressed", String(item.dataset.unilibType === "all" ? all : !all && activeTypes.includes(item.dataset.unilibType))));
    overlay.querySelectorAll("[data-unilib-rail-type]").forEach((item) => item.classList.toggle("is-on", item.dataset.unilibRailType === "all" ? all : !all && activeTypes.includes(item.dataset.unilibRailType)));
    overlay.querySelector("[data-unilib-exam-filters]").hidden = !activeTypes.includes("question");
    overlay.querySelector("[data-unilib-pdf-display]").hidden = !(activeTypes.length === 1 && activeTypes[0] === "pdf");
  };
  list.addEventListener("click", (event) => {
    const more = event.target.closest("[data-unilib-section-more]");
    if (!more) return;
    event.preventDefault();
    event.stopPropagation();
    cancelSpacePress();
    activeTypes = [more.dataset.unilibSectionMore];
    updateTypeControls();
    void runSearch();
  });
  overlay.querySelectorAll("[data-unilib-type]").forEach((control) => control.addEventListener("click", () => leaveBookmarks(), true));
  overlay.querySelectorAll("[data-unilib-type]").forEach((control) => control.addEventListener("click", () => {
    cancelSpacePress();
    activeTypes = toggleLibraryType(activeTypes, control.dataset.unilibType);
    updateTypeControls();
    void runSearch();
  }));
  overlay.querySelectorAll("[data-unilib-pdf-mode]").forEach((control) => control.addEventListener("click", () => {
    cancelSpacePress();
    pdfDisplayMode = control.dataset.unilibPdfMode;
    overlay.querySelectorAll("[data-unilib-pdf-mode]").forEach((button) => button.setAttribute("aria-pressed", String(button === control)));
    void runSearch();
  }));
  overlay.querySelectorAll("[data-unilib-filter]").forEach((control) => control.addEventListener("change", () => {
    examFilters[control.dataset.unilibFilter] = control.value;
    void runSearch();
  }));
  [overlay.querySelector("[data-unilib-year-start]"), overlay.querySelector("[data-unilib-year-end]")].forEach((control) => control.addEventListener("change", () => {
    const range = normalizeYearRange(overlay.querySelector("[data-unilib-year-start]").value, overlay.querySelector("[data-unilib-year-end]").value,
      [...overlay.querySelector("[data-unilib-year-start]").options].map((option) => Number(option.value)).filter(Number.isFinite));
    examFilters.startYear = range.start;
    examFilters.endYear = range.end;
    void runSearch();
  }));
  overlay.querySelector("[data-unilib-crop-tray-clear]").addEventListener("click", () => {
    acceptedAssets.clear();
    invalidateAction();
    updateResultSelection();
  });
  const stepPdfMatch = (delta) => {
    const count = selectedResult()?.matches?.length || 0;
    if (!count) return;
    pdfMatchIndex = (pdfMatchIndex + delta + count) % count;
    if (continuousView?.resultId === selectedId) {
      const pageNumber = selectedResult().matches[pdfMatchIndex].pageNumber;
      overlay.querySelector("[data-unilib-match-position]").textContent = `${pdfMatchIndex + 1} / ${count} · ${pageNumber}쪽`;
      stage.scrollTop = (pageNumber - 1) * continuousView.pageExtent;
      stage.dispatchEvent(new Event("scroll"));
    } else void renderPreview();
  };
  overlay.querySelector("[data-unilib-match-prev]").addEventListener("click", () => stepPdfMatch(-1));
  overlay.querySelector("[data-unilib-match-next]").addEventListener("click", () => stepPdfMatch(1));
  stage.addEventListener("scroll", () => {
    const session = continuousView;
    const result = selectedResult();
    if (!session || result?.id !== session.resultId) return;
    const pageNumber = continuousPageAt(stage.scrollTop, session);
    session.visiblePage = pageNumber;
    stage.dataset.visiblePdfPage = String(pageNumber);
    overlay.querySelector("[data-unilib-source-meta]").textContent = resultSourceText(pdfFilePageResult(result, pageNumber));
    if (pdfDisplayMode === "page" && result.provenance?.pageNumber !== pageNumber) {
      let next = results.find((item) => item.kind === "pdf"
        && item.provenance?.documentId === result.provenance?.documentId
        && item.provenance?.pageNumber === pageNumber);
      if (!next) {
        next = { ...pdfFilePageResult(result, pageNumber), id: result.id.replace(/:page:\d+$/, `:page:${pageNumber}`), matches: [], subtitle: `${result.title} · ${pageNumber}쪽` };
        const following = results.findIndex((item) => item.kind === "pdf"
          && item.provenance?.documentId === result.provenance?.documentId
          && item.provenance?.pageNumber > pageNumber);
        const index = following >= 0 ? following : results.map((item) => item.provenance?.documentId).lastIndexOf(result.provenance?.documentId) + 1;
        results.splice(index, 0, next);
      }
      if (next) {
        const cardMissing = !list.querySelector(`[data-result-id="${CSS.escape(next.id)}"]`);
        invalidateAction();
        selectedId = next.id;
        session.resultId = next.id;
        if (cardMissing) {
          // 목록을 다시 그려도 보던 목록 자리 그대로(12-08 밤: 쪽을 내리며 볼 때 목록이 맨 위로 튀었다).
          const resultScroller = overlay.querySelector(".unilib-result-scroll"), listTop = resultScroller.scrollTop, shown = renderedResultCount;
          renderResults({ initialCount: Math.max(60, shown + 1) });
          resultScroller.scrollTop = listTop;
        } else updateResultSelection();
        const index = results.indexOf(next);
        if (index >= renderedResultCount) appendResultBatch(index);
        list.querySelector(`[data-result-id="${CSS.escape(next.id)}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }
    paintContinuousWindow(session, result, pageNumber);
  }, { passive: true });
  foldersToggle.addEventListener("click", () => {
    if (window.matchMedia("(max-width: 720px)").matches) {
      setMobileFoldersOpen(!root.classList.contains("folders-open"));
      return;
    }
    setSearchPaneOpen(!searchPaneOpen, { remember: true });
  });
  overlay.querySelector("[data-unilib-folders-close]").addEventListener("click", closeDrawers);
  const setDriveSettingsOpen = (open) => {
    driveSettings.hidden = !open;
    for (const child of root.children) {
      if (child !== driveSettings) child.inert = open;
    }
  };
  const closeDriveSettings = () => {
    if (driveSettings.hidden) return;
    setDriveSettingsOpen(false);
    driveSettingsReturnFocus?.focus?.({ preventScroll: true });
  };
  overlay.querySelector("[data-unilib-drive-settings-open]").addEventListener("click", (event) => {
    driveSettingsReturnFocus = event.currentTarget;
    setDriveSettingsOpen(true);
    driveSettings.querySelector("input, button")?.focus();
  });
  overlay.querySelector("[data-unilib-drive-settings-close]").addEventListener("click", closeDriveSettings);
  driveSettings.addEventListener("mousedown", (event) => { if (event.target === driveSettings) closeDriveSettings(); });
  driveSettings.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const focusable = [...driveSettings.querySelectorAll("button:not([hidden]):not([disabled]), input:not([hidden]):not([disabled])")];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  const setLocalInstallOpen = (open) => {
    localInstall.hidden = !open;
    for (const child of root.children) {
      if (child !== localInstall) child.inert = open;
    }
  };
  const closeLocalInstall = () => {
    if (localInstall.hidden) return;
    setLocalInstallOpen(false);
    localInstallReturnFocus?.focus?.({ preventScroll: true });
    localInstallReturnFocus = null;
  };
  const openLocalInstall = (trigger) => {
    localInstallReturnFocus = trigger;
    setLocalInstallOpen(true);
    localInstall.querySelector("[data-unilib-local-install-close]")?.focus();
  };
  overlay.querySelector("[data-unilib-local-install-close]").addEventListener("click", closeLocalInstall);
  localInstall.addEventListener("mousedown", (event) => { if (event.target === localInstall) closeLocalInstall(); });
  localInstall.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const focusable = [...localInstall.querySelectorAll("button:not([hidden]):not([disabled]), a[href]")];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  setSearchPaneOpen(searchPaneOpen);
  applyFindWidth();
  setPreviewPaneOpen(previewPaneOpen);
  for (const toggle of previewToggles) toggle.addEventListener("click", () => setPreviewPaneOpen(!previewPaneOpen, { remember: true }));
  overlay.querySelector("[data-unilib-result-retry]").addEventListener("click", () => void (searchReadiness === "error" && providedRetry ? providedRetry() : overlay.querySelector('[data-unilib-folder-loading]').dataset.state === 'error' ? open(returnFocus) : runSearch()));
  overlay.querySelector("[data-unilib-provided-retry]").addEventListener("click", () => { if (typeof providedRetry === "function") void providedRetry(); });
  overlay.querySelector("[data-unilib-scrim]").addEventListener("click", closeDrawers);
  overlay.querySelector("[data-unilib-close]").addEventListener("click", close);
  overlay.addEventListener("mousedown", (event) => { if (event.target === overlay) close(); });
  // 1.8.0 개편(태그 21): 하네스 켬이면 머리줄 ✕를 두지 않는다 — Esc, 또는 옆줄에서 다른 도구·새 대화를 누르면 닫힌다.
  // 하네스가 그 도구를 열기 전에 닫아야 「닫으면 전에 있던 도구로 돌아감」이 새 도구를 덮지 않는다(같은 창의 message는 캡처가 먼저).
  window.addEventListener("message", (event) => {
    const message = event.data;
    if (!message || message.channel !== "5e-harness" || !["tool", "home", "open-project"].includes(message.action) || !motion.isOpen()) return;
    if (event.source !== document.querySelector("#harness-workspace iframe")?.contentWindow) return;
    close({ restoreFocus: false });
  }, true);
  const openAiDestination = async (references, { assignment = null, isCurrent } = {}) => {
    const placement = assignment?.placement || "separate";
    setStatus("AI 작업실을 여는 중…");
    if (typeof openIndependentReferences === "function") {
      return openIndependentReferences({ references, startGeneration: false, conversionKind:assignment?.conversionKind || 'image', placement, groups: assignment?.groups, groupKinds: assignment?.groupKinds, isCurrent });
    }
    if (typeof openAi !== "function") throw new Error("AI 작업실을 사용할 수 없습니다.");
    return openAi({ references, conversionKind:assignment?.conversionKind || 'image', placement, groups: assignment?.groups, groupKinds: assignment?.groupKinds, isCurrent });
  };
  overlay.querySelector("[data-unilib-insert]").addEventListener("click", async () => {
    await runLibraryAction(async (snapshot, isCurrent) => {
      const result = resultForActionSnapshot(snapshot);
      const representation = selectedInsertRepresentation(result, snapshot.representation, snapshot.selectedFigure);
      if (!result || !canInsertLibraryResult(result, representation)) return;
      const effectiveResult = resultForRepresentation(result, representation);
      const activeProvider = await provider();
      if (!isCurrent()) return;
      const materialized = await materializeLibraryAction(effectiveResult, activeProvider, { ...snapshot.options, acceptedAssets, representation: materializationRepresentation(result, representation) });
      if (!isCurrent()) return;
      await insertMaterialized(effectiveResult, materialized, snapshot.options, { isCurrent });
      if (isCurrent()) close();
    });
  });
  // 1.7.3 시안 4장: 「클립보드에 복사」(⌘C) — 맥 클립보드 + 5E 클립보드. 문항을 여럿 골랐으면(○) 맨 위 하나만 맥 클립보드로,
  // 모두 5E 클립보드로 간다(맨 위 것이 클립보드 맨 앞에 오게 나머지를 먼저 넣는다).
  const materializeForAction = async (result, representation, snapshot, activeProvider) => {
    const effectiveResult = resultForRepresentation(result, representation);
    const asset = await materializeLibraryAction(effectiveResult, activeProvider, { ...snapshot.options, acceptedAssets, representation: materializationRepresentation(result, representation) });
    const src = asset?.dataUrl || asset?.dataUri || asset?.url || asset?.assets?.[0]?.dataUrl || asset?.assets?.[0]?.src;
    return { effectiveResult, asset, src };
  };
  const previewImageRect = () => {
    const rect = stage.querySelector(".unilib-preview-image img, img")?.getBoundingClientRect?.();
    return rect && rect.width && rect.height ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : null;
  };
  void loadClipCopy();
  // 지금 보는 그림(+ 함께 고른 문항)을 클립보드에 넣고 실제로 넣은 개수를 돌려준다. only(Set)를 주면 함께 고른 것 가운데 그 id만 넣는다.
  async function copyShownToClipboard({ only = null } = {}) {
    const button = overlay.querySelector("[data-unilib-clip]");
    if (actionBusy || button.disabled) return 0;
    let inserted = 0;
    const shown = selectedActiveResult();
    const label = shown?.title || shown?.label || "라이브러리 그림";
    // 누른 그 순간에 복사를 시작한다(그림은 아래에서 다 만들면 넘긴다).
    let giveSrc = () => {}, failSrc = () => {};
    const srcPromise = new Promise((resolve, reject) => { giveSrc = resolve; failSrc = reject; });
    srcPromise.catch(() => {});
    // 문서 출처는 그림을 다 만든 뒤에 안다 — 그림처럼 약속으로 넘긴다(못 만들면 출처 없이).
    let giveOrigin = () => {};
    const originPromise = Promise.race([new Promise((resolve) => { giveOrigin = resolve; }), srcPromise.then(() => null, () => null)]);
    const copying = typeof clipCopyReady?.copyToClipboard === "function"
      ? clipCopyReady.copyToClipboard({ dataUrl: srcPromise, label, from: "library", origin: originPromise, ...(previewImageRect() ? { sourceRect: previewImageRect() } : {}) })
      : null;
    let handed = false;
    await runLibraryAction(async (snapshot, isCurrent) => {
      const result = resultForActionSnapshot(snapshot);
      const representation = result ? usableActionRepresentation(result, snapshot.representation, snapshot.selectedFigure) : null;
      if (!result || !representation) return;
      const activeProvider = await provider();
      if (!isCurrent()) return;
      // 함께 고른 다른 문항(○): 5E 클립보드에만. 지금 보는 것은 맨 마지막에 넣어 맨 앞에 온다.
      const others = [...pickedQuestions.values()].filter((item) => item.id !== result.id && (!only || only.has(item.id)));
      let extra = 0;
      for (const other of others) {
        const otherRepresentation = usableActionRepresentation(other, "full");
        if (!otherRepresentation) continue;
        const { src, asset, effectiveResult: otherEffective } = await materializeForAction(other, otherRepresentation, snapshot, activeProvider);
        if (!src) continue;
        await drawerAdd({ src, name: other.title || other.label || "라이브러리 그림", w: asset?.width || 0, h: asset?.height || 0, source: "라이브러리", origin: unifiedLibraryClipOrigin(otherEffective, asset) });
        extra += 1; inserted += 1;
      }
      const { src, asset, effectiveResult } = await materializeForAction(result, representation, snapshot, activeProvider);
      if (!src) throw new Error("클립보드에 넣을 그림을 만들지 못했습니다.");
      handed = true;
      const origin = unifiedLibraryClipOrigin(effectiveResult, asset);
      if (copying) {
        giveOrigin(origin);
        giveSrc(src);
        const outcome = await copying;
        if (outcome?.item) inserted += 1;
        if (extra) setStatus(`${extra + 1}개를 5E 클립보드에 넣었습니다 · 맨 위 그림은 맥 클립보드에도 있습니다`);
        else if (!outcome?.ok && outcome?.item) setStatus(`맥 클립보드에는 넣지 못했고 5E 클립보드에는 넣었습니다 · ${clipOpenHint()}`, true);
        return;
      }
      await copyLibraryImage({ dataUrl: src, label, width: asset?.width || 0, height: asset?.height || 0, mac: false, origin });
      inserted += 1;
      setStatus(extra ? `${extra + 1}개를 5E 클립보드에 넣었습니다` : `5E 클립보드에 넣었습니다 · ${clipOpenHint()}`);
    });
    if (!handed) failSrc(new Error("클립보드에 넣을 그림을 만들지 못했습니다."));
    return inserted;
  }
  overlay.querySelector("[data-unilib-clip]")?.addEventListener("click", () => void copyShownToClipboard());
  async function questionSources(picked) {
    const data = await wholeImagesOf(await provider(), picked.map(result => ({result})));
    if (data.some(src => !/^data:image\//.test(src))) throw Error("문항 원본을 읽지 못했습니다.");
    return picked.map((result, i) => ({
      id: result.id, title: result.title || result.label || "문항",
      text: result.text || result.metadata?.text || "", data: data[i],
      source: pastQuestionId(result) || resultSourceText(result)
    }));
  }
  async function quoteQuestions(picked) {
    if (!picked.length || actionBusy) return;
    if (picked.length > 6) return setStatus("한 번에 6문항까지 인용할 수 있어요.", true);
    try {
      const items = await questionSources(picked);
      if (overlay.hidden) return;
      const detail = {items, accepted:false};
      document.dispatchEvent(new CustomEvent("5e:quote-questions", {detail}));
      if (!detail.accepted) return setStatus("대화 화면을 먼저 열어 주세요.", true);
      pickedQuestions.clear(); paintPicks(); syncQuestionPanel();
      // 12-13 시안 ④: 인용 뒤에도 라이브러리를 닫지 않는다 — 별도 창(대화)에 인용하면서 계속 탐색.
      setStatus(`문항 ${items.length}개를 대화에 인용했습니다.`);
    } catch (err) { setStatus(err.message, true); }
  }
  async function copySelectedToClipboardForQuote(picked) {
    try {
      const items = await questionSources(picked);
      for (const it of items) await drawerAdd({src:it.data,name:it.title,source:"라이브러리"});
      // 12-13 시안 ③: 문항 그림 복사 안내 문구 개선 — 어디에 넣었는지 + 어떻게 쓰는지.
      setStatus(`문항 그림 ${items.length}개를 클립보드에 복사했습니다 · 문항 카드에서 ⌘V로 붙여 넣으세요`);
    } catch (err) { setStatus(err.message,true); }
  }
  overlay.querySelector("[data-unilib-quote]")?.addEventListener("click", () => {
    const result = selectedActiveResult();
    if (result) void quoteQuestions([result]);
  });
  // 12-11 L2: 카드 위 복사 단추 — 그 카드를 고르고(미리보기가 따라옴) 고른 그림을 「클립보드에 복사」와 같은 길로 넣는다.
  async function copyCardToClipboard(id) {
    if (selectedId !== id) list.querySelector(`.unilib-result-card[data-result-id="${CSS.escape(id)}"]`)?.click();
    const clip = overlay.querySelector("[data-unilib-clip]");
    for (let frame = 0; frame < 90; frame += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      if (frame > 0 && selectedId === id && !actionBusy && clip && !clip.disabled) break;
    }
    if (selectedId === id) return copyShownToClipboard();
    return 0;
  }
  // 5E_exam·5E_hwp에서 연 라이브러리: 「이 문항에 넣기 ↩」(5E_hwp는 「한글에 넣기」) — 원래 있던 보내기 길을 그대로 쓴다.
  // 5E_exam 문항 그림 칸 = 고르기 손님(onAdd), 5E_hwp = sendTo("hwp")(그림을 넣고 「한글로 보내기」로 이어짐).
  async function sendSelectedTo(target) {
    await runLibraryAction(async (snapshot, isCurrent) => {
      const result = resultForActionSnapshot(snapshot);
      const representation = result ? usableActionRepresentation(result, snapshot.representation, snapshot.selectedFigure) : null;
      if (!result || !representation) return;
      const activeProvider = await provider();
      if (!isCurrent()) return;
      if (target === "consumer") {
        const consumer = referenceConsumer;
        if (!consumer) return;
        const effectiveResult = resultForRepresentation(result, representation);
        const materialized = await materializeLibraryAction(effectiveResult, activeProvider, { ...snapshot.options, acceptedAssets, representation: materializationRepresentation(result, representation) });
        if (!isCurrent()) return;
        const reference = await rasterizeReference(materializedReference(effectiveResult, materialized));
        if (!isCurrent()) return;
        await deliverToConsumer(consumer, [reference]);
        return;
      }
      if (typeof sendTo !== "function") return;
      const effectiveResult = resultForRepresentation(result, representation);
      const materialized = await materializeLibraryAction(effectiveResult, activeProvider, { ...snapshot.options, acceptedAssets, representation: materializationRepresentation(result, representation) });
      if (!isCurrent()) return;
      const after = await sendTo(target, effectiveResult, materialized, snapshot.options, { isCurrent });
      if (isCurrent()) { close({ restoreFocus: false }); if (typeof after === "function") after(); }
    });
  }
  async function deliverToConsumer(consumer, references, { aiHandoff = false } = {}) {
    const additions = references.map((reference) => ({ name: reference.name, data: reference.dataUrl, sourceKind: reference.sourceKind, source: reference.source }));
    if (consumer.onAddMany && additions.length > 1) await consumer.onAddMany(additions, { placement: "separate", groups: additions.map((_, index) => [index]) });
    else {
      if (typeof consumer.onAdd !== "function") throw new Error("그림을 받을 곳이 없습니다.");
      for (const addition of additions) await consumer.onAdd(addition);
    }
    consumer.onStatus?.(`라이브러리 그림 ${additions.length}개를 넣었습니다.`, "ok");
    consumer.onComplete?.({ restoreFocus: false, aiHandoff });
    if (referenceConsumer === consumer) referenceConsumer = null;
  }
  overlay.querySelector("[data-unilib-here]").addEventListener("click", () => void sendSelectedTo(opener === "hwp" ? "hwp" : "consumer"));
  async function deliverGraphReference(result, materialized, isCurrent) {
    const reference = await rasterizeReference(materializedReference(result, materialized));
    if (!isCurrent()) return;
    const value = { name:reference.name, data:reference.dataUrl, sourceKind:reference.sourceKind, source:reference.source };
    if (referenceConsumer?.kind === 'graph') {
      await referenceConsumer.onAdd(value);
      if (isCurrent()) close({restoreFocus:false});
    } else {
      if (typeof openGraph !== 'function') throw new Error('그래프 편집기가 준비되지 않았습니다.');
      close({restoreFocus:false});
      await openGraph(value);
    }
  }
  overlay.querySelector('[data-unilib-graph]').addEventListener('click', async () => {
    await runLibraryAction(async (snapshot,isCurrent) => {
      const entries = snapshot.acceptedAssetIds.map(id=>acceptedAssets.get(id)).filter(Boolean);
      const selected = entries.find(entry=>entry.result.id===snapshot.selectedId);
      const entry = selected || (entries.length===1 ? entries[0] : null);
      // 1.7.3: 작업대가 없어져 크롭 모음이 비어 있으면 지금 보는 그림을 그래프 원본으로 쓴다.
      const result=entry?.result || resultForActionSnapshot(snapshot);
      if (!result) throw new Error('비교할 이미지 하나를 선택하세요.');
      const representation=aiActionRepresentationForResult(result,snapshot.selectedId,snapshot.representation,snapshot.selectedFigure);
      if(!canInsertLibraryResult(result,representation))throw new Error('PDF에서 그래프 영역을 크롭한 뒤 선택하세요.');
      const activeProvider=await provider();if(!isCurrent())return;
      const effective=resultForRepresentation(result,representation);
      const materialized=await materializeLibraryAction(effective,activeProvider,{...snapshot.options,acceptedAssets,representation:materializationRepresentation(result,representation)});
      if(isCurrent())await deliverGraphReference(effective,materialized,isCurrent);
    });
  });
  let cancelPlacementChoice = null;
  // 1.7.3 시안 4장: 작업대(크롭 모음 → 작업 나누기 창)를 거치지 않고, 지금 보는 그림 하나를 바로 AI 작업으로 보낸다.
  // 그림 고르기 손님(AI 작업실·그래프에서 연 라이브러리)이면 그 손님에게 돌려준다.
  overlay.querySelector("[data-unilib-ai]").addEventListener("click", async () => {
    await runLibraryAction(async (snapshot, isCurrent) => {
      const result = resultForActionSnapshot(snapshot);
      const representation = result ? usableActionRepresentation(result, snapshot.representation, snapshot.selectedFigure) : null;
      if (!result || !representation) return;
      const activeProvider = await provider();
      if (!isCurrent()) return;
      setStatus("고른 그림의 원본 이미지를 준비하는 중…");
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const effectiveResult = resultForRepresentation(result, representation);
      const materialized = await materializeLibraryAction(effectiveResult, activeProvider, { ...snapshot.options, acceptedAssets, representation: materializationRepresentation(result, representation) });
      if (!isCurrent()) return;
      const reference = await rasterizeReference(materializedReference(effectiveResult, materialized));
      if (!isCurrent()) return;
      const assignment = { placement: "separate", groups: [[0]] };
      try {
        if (referenceConsumer && opener === "consumer") {
          const consumer = referenceConsumer;
          await deliverToConsumer(consumer, [reference], { aiHandoff: true });
        } else if (opener === "image" && typeof window.fiveEClipboard?.openBig === "function") {
          // 1.7.3 A안: 바로 AI 창을 열지 않고 클립보드에 넣어 크게 연다 — 오른쪽 「AI 이미지 · AI 그래프」 칸에서 갈 곳을 고른다.
          const { clipAdd } = await import("./drawer.js?v=1.7.0-four-session-integration");
          const item = await clipAdd({ src: reference.dataUrl, name: reference.name || result.title || "라이브러리 그림", w: reference.width || 0, h: reference.height || 0, source: "라이브러리", origin: { sourceKind: reference.sourceKind, source: reference.source } });
          if (!isCurrent()) return;
          close({ restoreFocus: false });
          window.fiveEClipboard.openBig({ select: item?.id ? [item.id] : [] });
          window.fiveEClipboard.say?.("고른 그림을 클립보드에 넣었습니다 · 오른쪽 AI 이미지·그래프 칸으로 보내세요", 3200);
          return;
        } else {
          await openAiDestination([reference], { assignment, isCurrent });
        }
      } catch (error) {
        setStatus(error?.name === 'AbortError' ? '로그인이 취소되었습니다.' : `AI 작업실을 열지 못했습니다: ${error instanceof Error ? error.message : error}`, error?.name !== 'AbortError');
        return;
      }
      if (isCurrent()) close({ restoreFocus: false, aiHandoff: true });
    });
  });
  overlay.querySelector("[data-unilib-source-open]").addEventListener("click", async () => {
    const result = selectedActiveResult();
    if (!result) return;
    if (result.provenance?.provider === "pdf") {
      const activeProvider = await provider();
      let pageResult = results.find((item) => item.kind === "page" && (item.id === result.parentId
        || (item.provenance?.documentId === result.provenance.documentId && item.provenance?.pageNumber === result.provenance.pageNumber)));
      if (!pageResult) {
        const pages = activeProvider.search({ query: query.value.trim(), sourceIds: [...enabledSources], kinds: ["page"], limit: Number.MAX_SAFE_INTEGER });
        pageResult = pages.find((item) => item.provenance?.documentId === result.provenance.documentId && item.provenance?.pageNumber === result.provenance.pageNumber);
        if (pageResult) results = [...results, pageResult];
      }
      if (pageResult) {
        invalidateAction();
        selectedId = pageResult.id;
        renderResults();
        await renderPreview();
      }
    } else if (result.provenance?.documentId && desktopLibrary?.revealItem) await desktopLibrary.revealItem({ documentId: result.provenance.documentId });
    else {
      const sourceUrl = safeExternalSourceUrl(result.provenance?.sourceUrl);
      if (sourceUrl) window.open(sourceUrl, "_blank", "noopener");
    }
  });
  overlay.querySelector("[data-unilib-source-download]").addEventListener("click", async () => {
    const result = selectedActiveResult();
    if (!result || !pdfUi?.canDownloadPdf?.(result)) return;
    try {
      setStatus("원본 PDF를 준비하는 중…");
      const saved = await pdfUi.downloadPdf(result);
      setStatus(saved?.canceled ? "PDF 저장을 취소했습니다." : "PDF를 컴퓨터에 저장했습니다.");
    } catch (error) {
      setStatus(`PDF 저장 실패: ${error instanceof Error ? error.message : error}`, true);
    }
  });
  const cropDialog = overlay.querySelector("[data-unilib-crop]");
  const cropStage = overlay.querySelector("[data-unilib-crop-stage]");
  const cropCanvas = overlay.querySelector("[data-unilib-crop-canvas]");
  const cropImage = overlay.querySelector("[data-unilib-crop-image]");
  const cropTitle = overlay.querySelector("#unilib-crop-title");
  const cropZoomOutput = overlay.querySelector("[data-unilib-crop-zoom]");
  const cropPageControls = overlay.querySelector("[data-unilib-crop-page-controls]");
  const cropPageOutput = overlay.querySelector("[data-unilib-crop-page]");
  const cropPagePrev = overlay.querySelector("[data-unilib-crop-page-prev]");
  const cropPageNext = overlay.querySelector("[data-unilib-crop-page-next]");
  let cropReady = false;
  let cropOpenOptions = {};
  const cropLoadState = overlay.querySelector("[data-unilib-crop-load-state]");
  const cropQuality = overlay.querySelector("[data-unilib-crop-quality]");
  // Shown while the crop stage works on the fast page preview and the original PDF page is still loading.
  const setCropQuality = (state, message = "고해상도 원본 준비 중…") => {
    cropQuality.hidden = !state;
    if (state) cropQuality.dataset.state = state;
    else delete cropQuality.dataset.state;
    cropQuality.querySelector("[data-unilib-crop-quality-message]").textContent = message;
    cropQuality.querySelector("[data-unilib-crop-quality-retry]").hidden = state !== "error";
  };
  const cropLoadPaper = document.createElement("div");
  cropLoadPaper.className = "unilib-crop-load-paper";
  cropLoadPaper.setAttribute("aria-hidden", "true");
  const cropLoadPreview = new Image();
  cropLoadPreview.className = "unilib-crop-load-preview";
  cropLoadPreview.alt = "";
  cropLoadPreview.hidden = true;
  cropLoadPreview.setAttribute("aria-hidden", "true");
  cropCanvas.prepend(cropLoadPaper, cropLoadPreview);
  // 확대경: 공통 부품 막대 끝 단추로 켜고 끈다(고른 것을 기억, 세 곳이 같은 값).
  const cropMagnifier = createPointerMagnifier({
    surface: cropStage, id: "library-crop-magnifier",
    available: () => cropMagnifierOn() && cropReady && !cropDialog.hidden && !overlay.hidden && !cropSession?.viewOnly,
    sample: (pointer) => rasterMagnifierSample(cropImage, pointer),
  });
  const sizePendingCrop = (geometry, keepContinuousWidth = false) => {
    if (!geometry) return;
    // 12-09: 이어 보기에서 스크롤로 쪽을 옮길 때는 문서 전체가 한 폭이다 — 쪽마다 위아래 맞춤으로 폭이 바뀌면(가로 쪽 다음 세로 쪽) 쪽 높이가 뛰어 스크롤이 1쪽으로 튀었다.
    const continuousWidth = keepContinuousWidth && continuousCrop.mounted ? continuousCrop.width : 0;
    if (continuousWidth) {
      const size = { width: continuousWidth, height: continuousWidth * geometry.height / geometry.width };
      cropCanvas.style.width = `${size.width}px`;
      cropCanvas.style.height = `${size.height}px`;
      continuousCrop.size(size.width, size.height);
      return;
    }
    const style = getComputedStyle(cropStage);
    const available = Math.max(1, cropStage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
    const availableHeight = Math.max(1, cropStage.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
    // 12-08 사용자 「페이지 위아래를 맞추면」: 불러오는 동안에도 쪽 전체가 보이게(폭·높이 중 작은 쪽) — 다 불러온 뒤 크기·자리가 바뀌지 않는다.
    // 12-11 L3(사용자): 처음 배율은 문항 영역이 아니라 쪽 전체가 창 높이(·폭)에 들어오는 배율 — 쪽이 화면 가득 너무 크게 보였다.
    const size = fittedPageSize(geometry, Math.min(available, availableHeight * geometry.width / geometry.height), cropZoom);
    cropCanvas.style.width = `${size.width}px`;
    cropCanvas.style.height = `${size.height}px`;
    continuousCrop.size(size.width, size.height);
  };
  const cropRetry = overlay.querySelector("[data-unilib-crop-retry]");
  const setCropLoadState = (state, message = "PDF 페이지를 불러오는 중입니다…") => {
    cropReady = state === "ready";
    if (!cropReady) setCropQuality(null);
    cropMagnifier.hide();
    cropLoadPreview.hidden = true;
    cropLoadPreview.removeAttribute("src");
    cropLoadPaper.hidden = cropReady;
    cropStage.setAttribute("aria-busy", String(state === "loading"));
    cropLoadState.hidden = cropReady;
    cropLoadState.dataset.state = state;
    cropLoadState.querySelector("[data-unilib-crop-load-message]").textContent = message;
    cropRetry.hidden = state !== "error";
    cropImage.hidden = !cropReady;
    overlay.querySelector("[data-unilib-crop-fit]").disabled = !cropReady;
    setCropActionAvailability();
  };
  // 공통 자르기 영역(js/crop-region.js)은 창을 열 때마다 새로 붙인다 — 막대의 주 단추가 어디서 열었는지(opener)에 따라 달라서.
  let cropRegion = null, cropRegionAbort = null, mountCropRegion = () => {};
  const unmountCropRegion = () => { cropRegionAbort?.abort(); cropRegionAbort = null; cropRegion = null; };
  const setCropActionAvailability = () => {
    cropRegion?.setEnabled(cropReady && !cropSession?.viewOnly && !cropPinch);
    syncSpaceAction();
  };
  const sizeCropCanvas = () => {
    if (!cropImage.naturalWidth || !cropImage.naturalHeight) return;
    cropCanvas.style.width = `${cropImage.naturalWidth * cropBaseScale * cropZoom}px`;
    cropCanvas.style.height = `${cropImage.naturalHeight * cropBaseScale * cropZoom}px`;
    continuousCrop.size(cropImage.naturalWidth * cropBaseScale * cropZoom, cropImage.naturalHeight * cropBaseScale * cropZoom);
    cropZoomOutput.value = `${Math.round(cropZoom * 100)}%`;
    cropZoomOutput.textContent = cropZoomOutput.value;
  };
  const centerCropContent = () => {
    if (continuousCrop.mounted) {
      continuousCrop.activate(cropSession.pageNumber, true);
      if (selectedActiveResult()?.kind !== "crop") return;
    }
    const [x, y, width, height] = cropFitBounds;
    const drawn = cropRegion?.region?.rect;
    const focusY = drawn ? drawn.y + drawn.h / 2 : y + height / 2;
    const stageRect = cropStage.getBoundingClientRect();
    const canvasRect = cropCanvas.getBoundingClientRect();
    const canvasLeft = canvasRect.left - stageRect.left + cropStage.scrollLeft;
    const canvasTop = canvasRect.top - stageRect.top + cropStage.scrollTop;
    cropStage.scrollLeft = canvasLeft + (x + width / 2) * cropCanvas.offsetWidth - cropStage.clientWidth / 2;
    cropStage.scrollTop = canvasTop + focusY * cropCanvas.offsetHeight - cropStage.clientHeight / 2;
  };
  const fitCropContent = () => {
    if (!cropImage.naturalWidth || !cropImage.naturalHeight || !cropStage.clientWidth || !cropStage.clientHeight) return;
    // 12-11 L3: 「쪽 맞춤」 = 쪽 전체(문항 영역만이 아니라)가 창 안에 들어오게. 문항 자리는 centerCropContent가 가운데로 둔다.
    const contentWidth = 1, contentHeight = 1;
    const stageStyle = getComputedStyle(cropStage);
    const horizontalInset = Number.parseFloat(stageStyle.paddingLeft) + Number.parseFloat(stageStyle.paddingRight);
    const availableWidth = Math.max(1, cropStage.clientWidth - horizontalInset);
    const verticalInset = Number.parseFloat(stageStyle.paddingTop) + Number.parseFloat(stageStyle.paddingBottom);
    const availableHeight = Math.max(1, cropStage.clientHeight - verticalInset);
    const widthScale = availableWidth / (cropImage.naturalWidth * contentWidth);
    // 12-08 사용자: PDF 쪽도 문항처럼 위아래까지 한 화면에 맞춘다(폭에만 맞추면 아래가 잘려 스크롤해야 했다).
    cropBaseScale = Math.max(0.01, Math.min(widthScale, availableHeight / (cropImage.naturalHeight * contentHeight)));
    cropZoom = 1;
    sizeCropCanvas();
    centerCropContent();
  };
  // 12-13 회귀복구: 자르기 진입 시 문항/그림 영역에 맞춰 확대·이동(쪽 전체가 아니라 선택 영역을 한 화면에).
  const fitCropToRegion = (bounds) => {
    if (!cropImage.naturalWidth || !cropImage.naturalHeight || !cropStage.clientWidth || !cropStage.clientHeight) return;
    const [, , bw, bh] = bounds;
    if (bw <= 0 || bh <= 0 || (bw >= 0.95 && bh >= 0.95)) { fitCropContent(); return; }
    const stageStyle = getComputedStyle(cropStage);
    const horizontalInset = Number.parseFloat(stageStyle.paddingLeft) + Number.parseFloat(stageStyle.paddingRight);
    const availableWidth = Math.max(1, cropStage.clientWidth - horizontalInset);
    const verticalInset = Number.parseFloat(stageStyle.paddingTop) + Number.parseFloat(stageStyle.paddingBottom);
    const availableHeight = Math.max(1, cropStage.clientHeight - verticalInset);
    const widthScale = availableWidth / (cropImage.naturalWidth * bw);
    const heightScale = availableHeight / (cropImage.naturalHeight * bh);
    cropBaseScale = Math.max(0.01, Math.min(widthScale, heightScale) * 0.92);
    cropZoom = 1;
    sizeCropCanvas();
    centerCropContent();
  };
  const setCropZoom = (requestedZoom, pointerX, pointerY) => {
    const bounds = cropStage.getBoundingClientRect();
    const next = cropZoomView({
      zoom: cropZoom, requestedZoom,
      scrollLeft: cropStage.scrollLeft, scrollTop: cropStage.scrollTop,
      pointerX, pointerY, stageLeft: bounds.left, stageTop: bounds.top,
    });
    if (next.zoom === cropZoom) return;
    cropZoom = next.zoom;
    sizeCropCanvas();
    cropStage.scrollLeft = next.scrollLeft;
    cropStage.scrollTop = next.scrollTop;
  };
  const previewCropMaterialized = (rect, source, manualResult) => {
    const [x, y, width, height] = rect;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(cropImage.naturalWidth * width));
    canvas.height = Math.max(1, Math.round(cropImage.naturalHeight * height));
    const context = canvas.getContext("2d", { alpha: false });
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(cropImage, x * cropImage.naturalWidth, y * cropImage.naturalHeight, width * cropImage.naturalWidth, height * cropImage.naturalHeight, 0, 0, canvas.width, canvas.height);
    let dataUrl; try { dataUrl = canvas.toDataURL("image/png"); } finally { canvas.width = 0; canvas.height = 0; }// PNG를 뽑은 뒤 화소 버퍼를 바로 놓는다
    return { dataUrl, previewOnly: true, source, result: manualResult };
  };
  const cropCanonicalPage = (session, result, materialized) => {
    const canonicalPage = materialized?.result ?? (["page", "crop"].includes(result.kind) ? result : null);
    if (!canonicalPage || !["page", "crop"].includes(canonicalPage.kind)
      || canonicalPage.provenance?.documentId !== session.documentId
      || canonicalPage.provenance?.pageNumber !== session.pageNumber) {
      throw new Error("선택한 PDF 쪽의 원본 응답이 일치하지 않습니다.");
    }
    if (result.kind === "pdf" && canonicalPage.kind !== "page") throw new Error("선택한 PDF 쪽의 원본 응답이 페이지가 아닙니다.");
    return canonicalPage;
  };
  // Replace regions accepted from the fast preview with exact crops once the original page is available.
  // Entries are updated in place so selections, the tray, and pending actions keep the same objects.
  const upgradePreviewCrops = async (canonicalPage) => {
    const { documentId, pageNumber } = canonicalPage.provenance;
    const entries = new Set([...acceptedAssets.values()].filter(({ result, materialized }) => materialized?.previewOnly
      && result.provenance?.documentId === documentId && result.provenance?.pageNumber === pageNumber));
    if (!entries.size) return;
    for (const entry of entries) {
      try {
        const activeProvider = await provider();
        const source = { documentId, pageNumber, rect: [...entry.result.provenance.rect], fullPageFallback: false };
        const materialized = await activeProvider.materialize(withManualCropVariant(canonicalPage, source), { representation: "manual" });
        if (entry.materialized?.previewOnly && resultImage(entry.result, materialized)) entry.materialized = materialized;
      } catch { /* The entry stays preview-only; final actions materialize it from the original PDF. */ }
    }
    renderCropTray();
  };
  const closeCrop = (restoreFocus = true) => {
    const refreshSelection = cropSelectionChanged && !overlay.hidden;
    cropMagnifier.hide();
    continuousCrop.reset();
    cropReady = false;
    cropActionBusy = false;
    cropDialog.hidden = true;
    setCropQuality(null);
    unmountCropRegion();
    cropSession = null;
    cropDocumentFile = null;
    cropSelectionChanged = false;
    cropPointers.clear();
    cropPinch = null;
    cropZoom = 1;
    cropBaseScale = 1;
    cropCanvas.removeAttribute("style");
    cropImage.removeAttribute("src");
    cropStage.removeAttribute("aria-busy");
    cropDialog.removeAttribute("data-pdf-page");
    cropDialog.classList.remove("is-view-only");
    cropTitle.textContent = "여러 영역 자르기";
    if (restoreFocus && !overlay.hidden) cropReturnFocus?.focus?.({ preventScroll: true });
    cropReturnFocus = null;
    // 자르기 창이 열린 동안 아래 단추의 가선택 표시를 비워 두었다 — 닫으면 다시 「PDF에서 자르기」 등에 붙인다.
    if (!overlay.hidden) syncSpaceAction();
    if (refreshSelection) void renderPreview();
    if (catalogUpdates.length || pendingCatalogRefresh) {
      const updates = catalogUpdates; catalogUpdates = []; pendingCatalogRefresh = false;
      void (async () => { for (const update of updates) await update(); await refreshCatalog(); })().catch(error => setStatus(`자료 갱신 실패: ${error.message}`, true));
    }
  };
  // ✕·Esc로 닫기: 넘기는 중이던 영역이 남아 있으면 버린다.
  const dismissCrop = () => {
    const leftovers = [...acceptedAssets.keys()];
    closeCrop();
    if (!leftovers.length) return;
    leftovers.forEach((id) => acceptedAssets.delete(id));
    invalidateAction();
    renderCropTray();
    updateResultSelection();
  };
  // 1.7.3 시안 4장: 창 제목은 「여러 영역 자르기 · 자료 이름」.
  const cropTitleFor = (result) => result?.title ? `여러 영역 자르기 · ${result.title}` : "여러 영역 자르기";
  const openCropEditor = async ({ emptyDraft = false, wholePage = false, title = cropTitleFor(selectedResult()), preserveScroll = false, draftQuestion = false } = {}) => {
    // The stage was opened from the fast preview; swap in the original page without moving the view.
    const upgradeCropToOriginal = async (session, result, originalPage) => {
      const outcome = await originalPage;
      const live = () => cropSessionIsCurrent(session, selectedActiveResult()) && cropSession === session && session.quality === "preview";
      const fail = (error) => {
        if (!live()) return;
        setCropQuality("error", "고해상도 원본을 불러오지 못했습니다.");
        setStatus(`원문 페이지 실패: ${error instanceof Error ? error.message : error}`, true);
      };
      if (outcome.kind === "error") { fail(outcome.error); return; }
      let canonicalPage;
      try { canonicalPage = cropCanonicalPage(session, result, outcome.value); }
      catch (error) { fail(error); return; }
      if (!live()) { void upgradePreviewCrops(canonicalPage); return; }
      try {
        const src = resultImage(result, outcome.value);
        if (!src) throw new Error("원문 페이지를 표시할 수 없습니다.");
        const previousWidth = cropImage.naturalWidth;
        const anchor = cropCanvas.getBoundingClientRect();
        cropImage.src = src;
        await cropImage.decode();
        if (!live()) { void upgradePreviewCrops(canonicalPage); return; }
        if (previousWidth && cropImage.naturalWidth) cropBaseScale *= previousWidth / cropImage.naturalWidth;
        sizeCropCanvas();
        const moved = cropCanvas.getBoundingClientRect();
        cropStage.scrollLeft += moved.left - anchor.left;
        cropStage.scrollTop += moved.top - anchor.top;
        session.canonicalPage = canonicalPage;
        session.quality = "original";
        setCropQuality(null);
        cropRegion?.paint();
        void upgradePreviewCrops(canonicalPage);
      } catch (error) {
        void upgradePreviewCrops(canonicalPage);
        fail(error);
      }
    };
    const result = selectedActiveResult();
    if (!result || result.provenance?.provider !== "pdf") return;
    if (cropDialog.hidden) cropReturnFocus = document.activeElement;
    cropOpenOptions = { emptyDraft, wholePage, title };
    const session = {
      resultId: result.id,
      documentId: result.provenance.documentId,
      pageNumber: result.provenance.pageNumber,
      resultIdentity: libraryResultIdentity(result),
      canonicalPage: null,
    };
    cropSession = session;
    mountCropRegion();
    cropDialog.classList.remove("is-view-only");
    cropTitle.textContent = /^여러 영역/u.test(title) ? title : `여러 영역 자르기 · ${title}`;
    cropDialog.dataset.pdfPage = String(session.pageNumber);
    const existingCrop = result.variants?.manual?.source?.rect || pdfUi?.cropForResult?.(result)
      || (result.kind === "crop" ? result.variants?.content?.source?.rect || result.provenance.rect : null);
    // 11-05 시안 v13: 문항 카드를 두 번 누르거나 Space로 크게 보면 그 문항 영역을 미리 잡아 둔다(막대의 주 단추·Enter로 넘김, 밖에서 끌면 새로 그림).
    // 11-12 사용자: 보이는 범위는 문항 그대로, 미리 잡아 두는 임시 영역은 문항 전체가 아니라 그림 영역(자르러 들어오는 건 그림이므로).
    // 손으로 잡은 영역 → 같은 쪽의 첫 그림 후보 → (그림이 없으면) 문항 영역 순.
    const samePage = (candidate) => candidate?.source?.rect?.length === 4 && (candidate.source.pageNumber == null || candidate.source.pageNumber === session.pageNumber);
    const chosenFigure = activeRepresentation.startsWith("figure:") ? result.variants?.figures?.[Number(activeRepresentation.slice(7))] : null;
    const suggestedFigure = [chosenFigure, result.variants?.manual, ...(result.variants?.figures ?? [])].find(samePage)?.source?.rect;
    const suggested = suggestedFigure || existingCrop;
    const suggestedRect = draftQuestion && suggested?.length === 4 ? clampRect(suggested) : null;
    cropDialog.hidden = false;
    setCropQuality(null);
    setCropLoadState("loading");
    if (continuousCrop.mounted) continuousCrop.activate(session.pageNumber, !preserveScroll);
    sizePendingCrop(targetPageGeometry(result) || { width: 3, height: 4 }, preserveScroll);
    cropStage.focus();
    try {
      const activeProvider = await provider();
      if (overlay.hidden || cropSession !== session || !cropSessionIsCurrent(session, selectedActiveResult())) return;
      const file = result.kind === "pdf" ? selectedResult() : (await activeProvider.listPdfFiles?.({ query: "", sourceIds: [...enabledSources], limit: Number.MAX_SAFE_INTEGER }))?.find((item) => item.documentId === session.documentId);
      if (cropSession !== session) return;
      cropDocumentFile = file?.kind === "pdf" ? file : null;
      const pageCount = Math.max(1, Number(cropDocumentFile?.pageCount) || 1);
      cropPageControls.hidden = pageCount <= 1;
      cropPageOutput.textContent = `${session.pageNumber} / ${pageCount}쪽`;
      cropPagePrev.disabled = session.pageNumber <= 1;
      cropPageNext.disabled = session.pageNumber >= pageCount;
      const pageResults = typeof activeProvider.search === "function"
        ? activeProvider.search({ query: "", kinds: ["crop"], limit: Number.MAX_SAFE_INTEGER })
        : results;
      cropFitBounds = wholePage ? [0, 0, 1, 1] : cropContentBoundsForResult(result, pageResults);
      sizePendingCrop(cropDocumentFile?.getPageGeometry?.(session.pageNumber) || targetPageGeometry(result), preserveScroll);
      cropDialog.hidden = false;
      cropStage.focus();
      setStatus("");
      const live = () => cropSessionIsCurrent(session, selectedActiveResult()) && cropSession === session;
      // Start the original page and the fast page preview together; the stage opens on whichever arrives first.
      const preparePage = async (value, kind) => {
        cropCanonicalPage(session, result, value);
        const src = resultImage(result, value);
        if (!src) throw new Error("원문 페이지를 표시할 수 없습니다.");
        return { kind, value };
      };
      const originalPage = materializeOriginalLibraryPage(result, activeProvider)
        .then(value => preparePage(value, "original"))
        .catch(error => ({ kind: "error", error }));
      const fastPage = typeof cropDocumentFile?.loadPreview === "function"
        ? Promise.resolve().then(() => cropDocumentFile.loadPreview(session.pageNumber, { continuous: true }))
          .then(value => preparePage(value, "preview")).catch(() => null)
        : Promise.resolve(null);
      // 12-08 사용자 「흐릿한 상황에서도 드래그하게」: 작은 미리보기(썸네일)도 같은 경주에 넣는다. 먼저 오면 그 흐린 쪽 위에서 바로
      // 영역을 그리고, 원본이 오면 자리를 그대로 둔 채 갈아 끼운다(upgradeCropToOriginal → upgradePreviewCrops로 잡은 영역도 원본에서 다시 자름).
      const thumbPage = typeof cropDocumentFile?.loadPreview === "function"
        ? Promise.resolve().then(() => cropDocumentFile.loadPreview(session.pageNumber, { thumbnail: true }))
          .then(value => preparePage(value, "preview")).catch(() => null)
        : Promise.resolve(null);
      // A failed or undecodable candidate must not prevent the other candidate from opening the page.
      let first = await Promise.race([
        originalPage.then(async original => original.kind === "error" ? (await fastPage || await thumbPage || original) : original),
        fastPage.then(preview => preview || originalPage),
        thumbPage.then(thumb => thumb || fastPage.then(preview => preview || originalPage)),
      ]);
      if (!live()) return;
      if (first.kind === "error") throw first.error;
      let src = resultImage(result, first.value);
      if (!src) throw new Error("원문 페이지를 표시할 수 없습니다.");
      cropImage.src = src;
      try { await cropImage.decode(); }
      catch(error) {
        const alternate=await (first.kind==='preview'?originalPage:fastPage);
        if(!live())return;
        if(!alternate || alternate.kind==='error')throw error;
        first=alternate;src=resultImage(result,first.value);
        if(!src)throw error;
        cropImage.src=src;await cropImage.decode();
      }
      if (!live()) return;
      const quality = first.kind;
      session.canonicalPage = cropCanonicalPage(session, result, first.value);
      session.quality = quality;
      setCropLoadState("ready");
      if (suggestedRect) cropRegion.region = { shape: "rect", rect: { x: suggestedRect[0], y: suggestedRect[1], w: suggestedRect[2], h: suggestedRect[3] } };
      if (quality === "preview") setCropQuality("loading");
      if (pageCount > 1 && !continuousCrop.mounted) continuousCrop.mount(pageCount, session.pageNumber, cropDocumentFile?.getPageGeometry);
      if (continuousCrop.mounted) continuousCrop.activate(session.pageNumber);
      if (!preserveScroll) { if (draftQuestion) fitCropToRegion(cropFitBounds); else fitCropContent(); }
      else {
        const inset = getComputedStyle(cropStage);
        // 12-09: 이어 보기의 한 폭(위 sizePendingCrop)을 그대로 쓴다 — 쪽 맞춤(12-08) 뒤 화면 폭으로 다시 넓히면 쪽 높이가 뛰었다.
        const continuousWidth = continuousCrop.mounted ? continuousCrop.width / cropZoom : 0;
        cropBaseScale = (continuousWidth || Math.max(1, cropStage.clientWidth - parseFloat(inset.paddingLeft) - parseFloat(inset.paddingRight))) / cropImage.naturalWidth;
        sizeCropCanvas();
      }
      if (quality === "preview") void upgradeCropToOriginal(session, result, originalPage);
      return true;
    } catch (error) {
      if (cropSession === session) {
        setCropLoadState("error", "PDF 페이지를 불러오지 못했습니다.");
        setStatus(`원문 페이지 실패: ${error instanceof Error ? error.message : error}`, true);
      }
      return false;
    }
  };
  // 12-13 회귀복구: 「PDF에서 자르기」 단추 — 문항이면 기존 그림 영역을 미리 잡아 주고 그 영역에 맞춰 확대한다.
  overlay.querySelector("[data-unilib-adjust]").addEventListener("click", () => {
    const r = selectedActiveResult();
    void openCropEditor({ draftQuestion: r?.kind === "crop" && r?.cropType === "question" });
  });
  const openExpandedPreview = async (expectedIdentity = null) => {
    const result = selectedActiveResult();
    const identity = libraryResultIdentity(result);
    if (!result || (expectedIdentity && identity !== expectedIdentity)) return false;
    if (result.provenance?.provider === "pdf") {
      return openCropEditor({ emptyDraft: true, wholePage: result.kind !== "crop", draftQuestion: result.kind === "crop" && result.cropType === "question", title: `${result.title || "PDF"} · ${result.provenance.pageNumber}쪽` });
    }
    if (!currentMaterialized || currentMaterializedIdentity !== identity) return false;
    const src = resultImage(result, currentMaterialized);
    if (!src) return false;
    if (cropDialog.hidden) cropReturnFocus = document.activeElement;
    const session = {
      resultId: result.id,
      documentId: result.provenance?.documentId,
      pageNumber: result.provenance?.pageNumber,
      resultIdentity: identity,
      viewOnly: true,
    };
    cropSession = session;
    unmountCropRegion();
    cropDialog.classList.add("is-view-only");
    cropTitle.textContent = "확대 미리보기";
    cropDialog.hidden = false;
    setCropLoadState("loading", "이미지를 불러오는 중입니다…");
    cropFitBounds = [0, 0, 1, 1];
    const displayed = stage.querySelector(".unilib-preview-image img");
    if (displayed?.naturalWidth) {
      sizePendingCrop({ width: displayed.naturalWidth, height: displayed.naturalHeight });
      cropLoadPreview.src = src;
      cropLoadPreview.hidden = false;
      cropLoadPaper.hidden = true;
    }
    cropImage.src = src;
    try {
      await cropImage.decode();
      if (cropSession !== session || !cropSessionIsCurrent(session, selectedActiveResult())) return false;
      cropFitBounds = [0, 0, 1, 1];
      setCropLoadState("ready");
      fitCropContent();
      cropStage.focus();
      return true;
    } catch {
      if (cropSession === session && cropSessionIsCurrent(session, selectedActiveResult())) {
        setCropLoadState("error", "이미지를 불러오지 못했습니다.");
        setStatus("확대 미리보기 이미지를 읽지 못했습니다.", true);
      }
      return false;
    }
  };
  cropRetry.addEventListener("click", () => {
    if (cropSession?.viewOnly) void openExpandedPreview();
    // 12-09: 쪽 전체 자르기의 「다시 시도」는 실패한 그 쪽을 다시 연다 — 실패 뒤 뒤쪽 미리보기 스크롤이 앞 쪽으로 밀리면(사파리) 앞 쪽이 열렸다.
    else if (cropOpenOptions.wholePage && cropDocumentFile?.kind === "pdf" && cropSession?.pageNumber) void changeCropPage(cropSession.pageNumber);
    else void openCropEditor(cropOpenOptions);
  });
  cropQuality.querySelector("[data-unilib-crop-quality-retry]").addEventListener("click", () => {
    if (!cropSession || cropSession.viewOnly) return;
    void openCropEditor({ ...cropOpenOptions, preserveScroll: true });
  });
  overlay.querySelector("[data-unilib-crop-fit]").addEventListener("click", fitCropContent);
  overlay.querySelector("[data-unilib-crop-zoom-out]").addEventListener("click", () => setCropZoom(cropZoom / 1.2));
  overlay.querySelector("[data-unilib-crop-zoom-in]").addEventListener("click", () => setCropZoom(cropZoom * 1.2));
  const changeCropPage = async (page, preserveScroll = false) => {
    const file = cropDocumentFile;
    if (file?.kind !== "pdf" || !cropSession) return;
    const targetPage = Math.max(1, Math.min(Math.max(1, Number(file.pageCount) || 1), page));
    const selected = selectedResult();
    if (continuousView?.resultId === selected?.id) {
      continuousView.visiblePage = targetPage;
      stage.scrollTop = (targetPage - 1) * continuousView.pageExtent;
      stage.dispatchEvent(new Event("scroll"));
    }
    if (!continuousView || selectedResult()?.provenance?.pageNumber !== targetPage) {
      if (selected?.kind === "pdf" && pdfDisplayMode === "file" && activeTypes.length === 1 && activeTypes[0] === "pdf") {
        cropSession = { ...cropSession, pageNumber: targetPage, resultIdentity: libraryResultIdentity(pdfFilePageResult(selected, targetPage)) };
      } else {
        let next = results.find((item) => item.provenance?.documentId === file.documentId && item.provenance?.pageNumber === targetPage && item.kind === "pdf");
        if (!next) {
          next = { ...pdfFilePageResult(file, targetPage), id: `${file.id.replace(/:page:\d+$/, "")}:page:${targetPage}`, matches: [] };
          results.push(next);
          renderResults();
        }
        selectedId = next.id;
        updateResultSelection();
        list.querySelector(`[data-result-id="${CSS.escape(next.id)}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
        cropSelectionChanged = true;
      }
    }
    await openCropEditor({ ...cropOpenOptions, wholePage: true, title: `${file.title} · ${targetPage}쪽`, preserveScroll });
  };
  const continuousCrop = createContinuousCropPages({
    stage: cropStage, canvas: cropCanvas,
    loadPage: async (page) => {
      const file = cropDocumentFile;
      if (!file) throw new Error("PDF 문서를 찾을 수 없습니다.");
      const asset = await file.loadPreview(page, { continuous: true });
      const receivedPage = asset?.provenance?.pageNumber ?? asset?.source?.pageNumber;
      if (receivedPage != null && Number(receivedPage) !== page) throw new Error("PDF 미리보기 쪽이 일치하지 않습니다.");
      return resultImage(file, asset);
    },
    // 12-03: 「다음 쪽」으로 가는 중(cropPageTarget)에는 스크롤로 잡힌 다른 쪽으로 되돌아가지 않는다 — 느린 쪽을 기다리는 동안 앞 쪽이 다시 열렸다.
    onPage: (page) => { if (cropPageTarget != null && page !== cropPageTarget) return; return changeCropPage(page, true); },
  });
  // 빨리 연달아 누르면 앞 쪽을 그리는 동안 쪽 번호가 아직 그대로라 넘김이 빠졌다(10-28) — 가려는 쪽을 따로 기억해 그 쪽에서 센다.
  let cropPageTarget = null;
  const stepCropPage = (delta) => {
    const pageCount = Math.max(1, Number(cropDocumentFile?.pageCount) || 1);
    const target = Math.max(1, Math.min(pageCount, (cropPageTarget ?? cropSession?.pageNumber ?? 1) + delta));
    cropPageTarget = target;
    cropPageOutput.textContent = `${target} / ${pageCount}쪽`;
    void changeCropPage(target).finally(() => { if (cropPageTarget === target) cropPageTarget = null; });
  };
  cropPagePrev.addEventListener("click", () => stepCropPage(-1));
  cropPageNext.addEventListener("click", () => stepCropPage(1));
  cropStage.addEventListener("wheel", (event) => {
    if (!event.ctrlKey && !event.shiftKey) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 0.05 : 0.002;
    setCropZoom(cropZoom * Math.exp(-event.deltaY * unit), event.clientX, event.clientY);
  }, { passive: false });
  overlay.querySelector("[data-unilib-crop-cancel]").addEventListener("click", () => dismissCrop());
  // 12-11 L3: 크게 보기 창 바깥(흐린 뒤 배경)을 누르면 ✕와 같이 닫는다.
  overlay.querySelector("[data-unilib-crop-backdrop]").addEventListener("pointerdown", (event) => { if (!cropDialog.hidden) { event.preventDefault(); dismissCrop(); } });
  // 자른 영역 꺼내기: 고해상도 원본을 다시 떠서(미리보기 그림이 아니라) 돌려준다. 실패한 것은 건너뛴다.
  const materializeCropEntries = async (entries, isCurrent = () => true) => {
    const activeProvider = await provider();
    const out = [];
    for (const entry of entries) {
      if (!isCurrent()) return null;
      const asset = await materializeLibraryAction(entry.result, activeProvider, {...getPartOptions(), acceptedAssets, representation:'manual'});
      const src = asset?.dataUrl || asset?.dataUri || asset?.url;
      if (src) out.push({ entry, asset, src });
    }
    return out;
  };
  // 1.7.3 시안 23(사용자 12-01 「자르기 통일」): 영역은 공통 부품(js/crop-region.js)이 그리고 고친다. 「모음」은 없다 —
  // 막대의 단추(복사 / 이 문항에 넣기 / 한글에 넣기 / 그래프 원본으로 선택)가 그 영역 하나를 바로 넘긴다.
  // 넘기는 길(원본 PDF에서 다시 뜨기 · 출처 담기)은 예전 「클립보드에 넣기」와 같다.
  const regionEntry = async (session, rect) => {
    const canonicalPage = session.canonicalPage;
    if (!canonicalPage || !["page", "crop"].includes(canonicalPage.kind)
      || canonicalPage.provenance?.documentId !== session.documentId
      || canonicalPage.provenance?.pageNumber !== session.pageNumber) {
      throw new Error("선택한 PDF 쪽의 원본을 확인하지 못했습니다.");
    }
    const source = { documentId: session.documentId, pageNumber: session.pageNumber, rect: [...rect], fullPageFallback: false };
    const manualResult = withManualCropVariant(canonicalPage, source);
    // 원본 쪽이 아직 오는 중이면 보이는 미리보기로 자리만 잡아 둔다 — 넘길 때 원본 PDF에서 다시 뜬다(materializeLibraryAction).
    const materialized = session.quality === "preview"
      ? previewCropMaterialized(rect, source, manualResult)
      : await (await provider()).materialize(manualResult, { representation: "manual" });
    cropSequence += 1;
    return { result: acceptedCropResult(canonicalPage, rect, cropSequence), materialized };
  };
  const runRegionAction = async (id, region) => {
    if (cropActionBusy || !cropReady || !cropSession || cropSession.viewOnly || region?.shape !== "rect") return false;
    const session = cropSession;
    if (!cropSessionIsCurrent(session, selectedActiveResult())) return false;
    const rect = clampRect([region.rect.x, region.rect.y, region.rect.w, region.rect.h]);
    const isCurrent = () => !overlay.hidden && !cropDialog.hidden && cropSession === session;
    const fail = (message) => {
      if (isCurrent()) { setStatus(message, true); window.fiveEClipUi?.toast?.({ ok: false, message }); }
      return false;
    };
    const outline = cropRegion?.element.querySelector(".crop-region-outline")?.getBoundingClientRect();
    // 「복사」는 라이브러리 「클립보드에 복사」와 같은 길로 — 맥·윈도우 클립보드 + 5E 클립보드 + 실제 크기(F073).
    // Safari는 누른 그 순간에만 클립보드 쓰기를 받으므로 여기서(기다리기 전에) 시작하고, 그림·출처는 다 만든 뒤 약속으로 넘긴다.
    const cropName = (cropTitle.textContent || "라이브러리").replace(/^여러 영역 자르기\s*·\s*/, "").replace(/\s*·\s*\d+쪽\s*$/, "") || "라이브러리";
    let giveSrc = () => {}, failSrc = () => {}, giveOrigin = () => {}, copying = null, handed = false;
    if (id === "copy" && typeof clipCopyReady?.copyToClipboard === "function") {
      const srcPromise = new Promise((resolve, reject) => { giveSrc = resolve; failSrc = reject; });
      srcPromise.catch(() => {});
      const originPromise = Promise.race([new Promise((resolve) => { giveOrigin = resolve; }), srcPromise.then(() => null, () => null)]);
      copying = clipCopyReady.copyToClipboard({ dataUrl: srcPromise, label: cropName, name: cropName, from: "라이브러리", origin: originPromise,
        ...(outline?.width > 0 ? { sourceRect: { left: outline.left, top: outline.top, width: outline.width, height: outline.height } } : {}) });
    }
    cropActionBusy = true; syncSpaceAction();
    let entry = null;
    try {
      entry = await regionEntry(session, rect);
      if (!isCurrent()) return false;
      acceptedAssets.set(entry.result.id, entry);
      if (id === "graph") {
        // 미리보기(빠른 쪽 그림)를 그대로 보내지 않는다 — 원본 PDF 고해상도로 다시 뜬 뒤 보낸다(코드 점검 10-21 하).
        const materialized = entry.materialized?.previewOnly
          ? await materializeLibraryAction(entry.result, await provider(), { acceptedAssets }) : entry.materialized;
        if (!isCurrent()) return false;
        await deliverGraphReference(entry.result, materialized, isCurrent);
        return true;
      }
      const made = await materializeCropEntries([entry], isCurrent);
      if (!made || !isCurrent()) return false;
      if (!made.length) return fail("자른 그림을 만들지 못했습니다.");
      const { asset, src } = made[0];
      if (id === "copy" && copying) {
        handed = true;
        giveOrigin(unifiedLibraryClipOrigin(entry.result, asset));
        giveSrc(src);
        const outcome = await copying; // 날아가는 그림·알림은 copyToClipboard가 보인다
        if (!outcome?.item && !outcome?.ok) return fail(`넣지 못했습니다: ${outcome?.error?.message || "복사하지 못했습니다"}`);
        // 창은 열어 둔다(사용자 12-01) — 영역은 지워지고 같은 쪽에서 다음 영역을 바로 그린다(닫기는 ✕·Esc).
        if (outcome.ok) setStatus(`클립보드에 넣었습니다 · ${clipOpenHint()}`);
        else setStatus(`맥 클립보드에는 넣지 못했고 5E 클립보드에는 넣었습니다 · ${clipOpenHint()}`, true);
        return true;
      }
      if (id === "copy") {
        const name = cropName;
        await drawerAdd({ src, name, w: asset.width || 0, h: asset.height || 0, origin: unifiedLibraryClipOrigin(entry.result, asset) });
        // 1.7.3(사용자 11-30): 자른 영역이 클립보드 단추로 날아가는 모습 — 무엇이 어디로 들어갔는지 보이게.
        if (outline?.width > 0 && typeof src === "string" && src.startsWith("data:")) {
          const bin = atob(src.slice(src.indexOf(",") + 1)), bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          window.fiveEClipUi?.fly?.({ left: outline.left, top: outline.top, width: outline.width, height: outline.height }, Promise.resolve({ bytes }));
        }
        // 창은 열어 둔다(사용자 12-01) — 영역은 지워지고 같은 쪽에서 다음 영역을 바로 그린다(닫기는 ✕·Esc).
        setStatus(`클립보드에 넣었습니다 · ${clipOpenHint()}`);
        window.fiveEClipUi?.toast?.({ ok: true, label: "클립보드에 넣었습니다" });
        return true;
      }
      if (id !== "here") return false;
      // 5E_exam·5E_hwp에서 연 자르기 창: 「이 문항에 넣기」(5E_hwp는 「한글에 넣기」).
      if (opener === "hwp") {
        if (typeof sendTo !== "function") return false;
        const after = await sendTo("hwp", entry.result, asset, getPartOptions(), { isCurrent });
        cropActionBusy = false;
        close({ restoreFocus: false });
        if (typeof after === "function") after();
        return true;
      }
      const consumer = referenceConsumer;
      if (!consumer) return false;
      const reference = await rasterizeReference(materializedReference(entry.result, asset));
      if (!isCurrent()) return false;
      cropActionBusy = false;
      await deliverToConsumer(consumer, [reference]);
      return true;
    } catch (error) {
      return fail(`넣지 못했습니다: ${error instanceof Error ? error.message : error}`);
    } finally {
      // 그림을 넘기지 못했으면(창을 닫음·실패) 시작해 둔 복사를 조용히 거둔다 — 실패 알림은 fail()이 이미 보였다.
      if (copying && !handed) failSrc(Object.assign(new Error("복사를 취소했습니다."), { name: "AbortError" }));
      if (entry) acceptedAssets.delete(entry.result.id);
      cropActionBusy = false;
      if (!cropDialog.hidden) syncSpaceAction();
    }
  };
  // 막대 단추: 라이브러리는 「복사」가 주 단추다. 5E_exam·5E_hwp·그래프에서 열었으면 그쪽에 넣기가 주 단추, 그 옆 「복사」.
  const cropRegionActions = () => {
    const copy = { id: "copy", label: "복사", icon: "copy" };
    const beside = { ...copy, key: "⌘C" };
    if (referenceConsumer?.kind === "graph") return [{ id: "graph", label: "그래프 원본으로 선택", key: "↩", icon: "add", primary: true }, beside];
    if (opener === "hwp" && typeof sendTo === "function") return [{ id: "here", label: "한글에 넣기", key: "↩", icon: "add", primary: true }, beside];
    if (opener === "exam" && referenceConsumer) return [{ id: "here", label: "이 문항에 넣기", key: "↩", icon: "add", primary: true }, beside];
    return [{ ...copy, key: "↩", primary: true }];
  };
  // 영역 위 크기: 쪽 크기(PDF 포인트)를 알면 mm, 모르면 쪽 기준 %.
  const cropSizeLabel = (w, h) => {
    const page = cropDocumentFile?.getPageGeometry?.(cropSession?.pageNumber) || targetPageGeometry(selectedActiveResult());
    return page?.width > 0 && page?.height > 0
      ? `${(w * page.width * 25.4 / 72).toFixed(1)} × ${(h * page.height * 25.4 / 72).toFixed(1)} mm`
      : `${Math.round(w * 100)} × ${Math.round(h * 100)} %`;
  };
  mountCropRegion = () => {
    unmountCropRegion();
    cropRegionAbort = new AbortController();
    cropRegion = createCropRegion({
      host: cropCanvas, size: () => ({ w: 1, h: 1 }), shapes: ["rect"], signal: cropRegionAbort.signal,
      formatSize: cropSizeLabel, actions: cropRegionActions(), onAction: runRegionAction,
      onExit: () => dismissCrop(), magnifier: (on) => { if (!on) cropMagnifier.hide(); },
    });
    cropRegion.setEnabled(false);
  };
  // Esc 한 번 = 영역만 버림, 영역이 없을 때 = 창 닫기.
  const escapeCrop = () => { if (cropRegion?.region) cropRegion.clear(); else dismissCrop(); };
  // 손가락 둘로 벌려 확대(터치): 공통 부품이 첫 손가락으로 영역을 그리기 시작하므로, 둘째 손가락이 닿으면 그리던 것을 물리고 확대만 한다.
  let regionBeforeTouch = null;
  cropStage.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch" || !cropReady || cropSession?.viewOnly) return;
    if (!cropPointers.size) regionBeforeTouch = cropRegion?.region ?? null;
    cropPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (cropPointers.size !== 2) return;
    const [first, second] = [...cropPointers.values()];
    cropPinch = { distance: Math.hypot(second.x - first.x, second.y - first.y), zoom: cropZoom };
    if (cropRegion) { cropRegion.setEnabled(false); cropRegion.region = regionBeforeTouch; }
    event.stopPropagation();
  }, true);
  cropStage.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "touch" || !cropPointers.has(event.pointerId)) return;
    cropPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (!cropPinch || cropPointers.size < 2) return;
    event.preventDefault();
    const [first, second] = [...cropPointers.values()];
    const distance = Math.hypot(second.x - first.x, second.y - first.y);
    if (cropPinch.distance > 0) setCropZoom(cropPinch.zoom * distance / cropPinch.distance, (first.x + second.x) / 2, (first.y + second.y) / 2);
  }, true);
  const endCropTouch = (event) => {
    if (event.pointerType !== "touch") return;
    cropPointers.delete(event.pointerId);
    if (cropPinch && cropPointers.size < 2) { cropPinch = null; setCropActionAvailability(); }
  };
  cropStage.addEventListener("pointerup", endCropTouch, true);
  cropStage.addEventListener("pointercancel", endCropTouch, true);
  // 영역이 없을 때 Enter: 보이는 쪽 가운데에 영역을 만든다(그 뒤 방향키 이동 · ⌘/Ctrl+방향키 크기는 공통 부품).
  const startKeyboardRegion = () => {
    if (!cropReady || cropSession?.viewOnly || !cropRegion || cropRegion.region) return;
    const pageBounds = cropCanvas.getBoundingClientRect();
    const viewport = cropStage.getBoundingClientRect();
    const left = Math.max(pageBounds.left, viewport.left);
    const top = Math.max(pageBounds.top, viewport.top);
    const width = Math.max(0, Math.min(pageBounds.right, viewport.right) - left) / pageBounds.width;
    const height = Math.max(0, Math.min(pageBounds.bottom, viewport.bottom) - top) / pageBounds.height;
    if (!width || !height) return;
    const [x, y, w, h] = clampRect([(left - pageBounds.left) / pageBounds.width + width / 4,
      (top - pageBounds.top) / pageBounds.height + height / 4, width / 2, height / 2]);
    cropRegion.region = { shape: "rect", rect: { x, y, w, h } };
  };
  let spacePress = null;
  let suppressSpaceKeyup = false;
  const cancelSpacePress = () => {
    if (spacePress) suppressSpaceKeyup = true;
    if (spacePress?.timer) window.clearTimeout(spacePress.timer);
    if (spacePress?.waitTimer) window.clearTimeout(spacePress.waitTimer);
    spacePress = null;
  };
  const continueSpacePreview = async (press) => {
    if (spacePress !== press || overlay.hidden || selectedId !== press.id || libraryResultIdentity(selectedActiveResult()) !== press.identity) return;
    const result = selectedActiveResult();
    if (result?.provenance?.provider !== "pdf" && (!currentMaterialized || currentMaterializedIdentity !== press.identity)) {
      if (stage.querySelector(":scope > .unilib-preview-error")) {
        cancelSpacePress();
        return;
      }
      setStatus("큰 미리보기를 준비하는 중…");
      press.waitTimer = window.setTimeout(() => void continueSpacePreview(press), 24);
      return;
    }
    const opened = await openExpandedPreview(press.identity);
    if (spacePress !== press) return;
    press.opened = opened;
    if (press.released || !opened) cancelSpacePress();
  };
  window.addEventListener("blur", cancelSpacePress);
  document.addEventListener("keydown", (event) => {
    if (overlay.hidden) return;
    if (event.target?.closest?.(".workbench-assignment-overlay")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      cancelSpacePress();
      if (!localInstall.hidden) closeLocalInstall();
      else if (!driveSettings.hidden) closeDriveSettings();
      else if (root.classList.contains("is-reader-expanded")) closeExpandedReader();
      else if (cancelPlacementChoice) cancelPlacementChoice();
      else if (!cropDialog.hidden) escapeCrop();
      else if (cropTrayExpanded) collapseCropTray();
      else if (hasOpenDrawer()) closeDrawers();
      else close({ keyboard: true });
      return;
    }
    if (cancelPlacementChoice) return;
    if (!cropDialog.hidden) {
      // 시안 23: Enter·Esc·방향키는 공통 자르기 부품(js/crop-region.js)이 먼저 받는다. 여기는 Space(= 막대의 주 단추)와,
      // 영역이 없을 때의 Enter(보이는 쪽 가운데에 영역 만들기 — 키보드만으로 자르기)만 맡는다.
      if (["Enter", " "].includes(event.key) && !editableTarget(event.target) && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.repeat || !cropReady || cropSession?.viewOnly) return;
        if (cropRegion?.region) cropRegion.element.querySelector(".crop-region-btn.is-primary")?.click();
        else if (event.key === "Enter") startKeyboardRegion();
      }
      return;
    }
    // 1.7.3 시안 4장: 5E_exam·5E_hwp에서 열었으면 ↩는 가선택 「이 문항에 넣기」를 누른다(그 밖에는 예전처럼 크게 보기 → PDF 자르기).
    // ⌘C는 「클립보드에 복사」.
    const quiet = localInstall.hidden && driveSettings.hidden && !root.classList.contains("is-reader-expanded") && (!editableTarget(event.target) || resultCardTarget(event.target));
    if (event.key === "Enter" && quiet && (opener === "exam" || opener === "hwp") && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey
      && (resultCardTarget(event.target) || !event.target?.closest?.("button, a, summary, select, [role='switch']"))) {
      const next = overlay.querySelector(".unilib-actions [data-unilib-here][data-space-next]");
      if (next && !next.disabled && !next.hidden) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat && !actionBusy) { cancelSpacePress(); next.click(); }
        return;
      }
    }
    if (String(event.key).toLowerCase() === "c" && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey
      && localInstall.hidden && driveSettings.hidden && !event.target?.isContentEditable && !/^(INPUT|TEXTAREA|SELECT)$/u.test(event.target?.tagName || "")
      && !String(globalThis.getSelection?.() || "")) {
      const clip = overlay.querySelector("[data-unilib-clip]");
      if (clip && !clip.disabled && !clip.hidden) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat && !actionBusy) clip.click();
        return;
      }
    }
    if (["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp"].includes(event.key) && (!editableTarget(event.target) || resultCardTarget(event.target)) && results.length) {
      const columns = Math.max(1, getComputedStyle(list).gridTemplateColumns.split(" ").filter(Boolean).length);
      cancelSpacePress();
      if (!["ArrowDown", "ArrowUp"].includes(event.key) && columns === 1) return;
      event.preventDefault();
      invalidateAction();
      const current = Math.max(0, results.findIndex((item) => item.id === selectedId));
      const shift = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns })[event.key];
      const next = Math.max(0, Math.min(results.length - 1, current + shift));
      selectedId = results[next].id;
      updateResultSelection();
      void renderPreview();
      focusResultCard(selectedId);
    }
    if (shouldHandleLibrarySpace(event)) {
      event.preventDefault();
      if (event.repeat || spacePress) return;
      suppressSpaceKeyup = false;
      const id = selectedId;
      const identity = libraryResultIdentity(selectedActiveResult());
      const press = { id, identity, opened: false, released: false, waitTimer: null };
      spacePress = press;
      void continueSpacePreview(press);
    }
  }, true);
  document.addEventListener("focusin", (event) => {
    if (spacePress && !event.target?.closest?.(`[data-result-id="${CSS.escape(spacePress.id)}"]`)) cancelSpacePress();
  }, true);
  document.addEventListener("keyup", (event) => {
    if (![" ", "Enter"].includes(event.key)) return;
    if (!spacePress) {
      if (suppressSpaceKeyup) event.preventDefault();
      suppressSpaceKeyup = false;
      return;
    }
    event.preventDefault();
    const press = spacePress;
    press.released = true;
    if (press.opened) cancelSpacePress();
  }, true);
  let referenceConsumer = null;
  let focusSyncTimer = 0;
  const syncOnFocus = () => {
    if (overlay.hidden || !desktopLibrary) return;
    window.clearTimeout(focusSyncTimer);
    // 11-29: 창에 돌아올 때마다 목록을 다시 그리던 것 — 자료(revision)·연결 폴더가 실제로 바뀐 때만 다시 찾는다.
    const sourceState = async () => JSON.stringify([(await provider()).revision, desktopConnections, pendingIndexCount]);
    focusSyncTimer = window.setTimeout(() => void sourceState().then(async (before) => {
      await refreshDesktopSources(true);
      if (overlay.hidden || before === await sourceState()) return;
      await runSearch({ preservePreview: true, quiet: true });
    }).catch((error) => {
      setStatus(`폴더 새로고침 실패: ${error instanceof Error ? error.message : error}`, true);
    }), 240);
  };
  window.addEventListener("focus", syncOnFocus);
  const closeLibraryLayer = () => {
    lastInteractionWasKeyboard = true;
    cancelSpacePress();
    if (cropTrayExpanded) collapseCropTray();
    else if (hasOpenDrawer()) closeDrawers();
    else close({ keyboard: true });
  };
  registerEscapeLayer(overlay.querySelector("[data-unilib-crop-tray]"), collapseCropTray);
  registerEscapeLayer(overlay, closeLibraryLayer);
  registerEscapeLayer(root, closeLibraryLayer);
  registerEscapeLayer(driveSettings, closeDriveSettings);
  registerEscapeLayer(localInstall, closeLocalInstall);
  // Esc 한 번 = 그리던 영역만 버림, 영역이 없을 때 = 자르기 창 닫기(시안 23).
  registerEscapeLayer(cropDialog, () => { lastInteractionWasKeyboard = true; cancelSpacePress(); escapeCrop(); });
  return Object.freeze({
    setProvidedStatus(message, error = false) { setProvidedStatus(message, error); },
    setProvidedRetry(callback) {
      providedRetry = typeof callback === "function" ? callback : null;
      const host = overlay.querySelector("[data-unilib-provided-status]");
      if (host.classList.contains("is-error")) host.querySelector("[data-unilib-provided-retry]").hidden = !providedRetry;
    },
    setSearchReadiness(value) {
      searchReadiness = ["loading", "error", "ready"].includes(value) ? value : "ready";
      overlay.dataset.searchReadiness = searchReadiness;
      if (!overlay.hidden && searchReadiness !== "ready") setStatus(readinessMessage(), searchReadiness === "error");
      if (searchReadiness === "ready" || searchReadiness === "error") void refreshCatalog();
    },
    // 처음 검색 조건(물리Ⅰ·Ⅱ 최근 5개 학년도) — 시작 화면에서 라이브러리를 미리 준비할 때 같은 범위로 데운다.
    defaultConditionFilters: () => conditionFilters(),
    applyCatalogUpdate(callback) {
      if (!cropDialog.hidden) return new Promise((resolve, reject) => catalogUpdates.push(() => Promise.resolve().then(callback).then(resolve, reject)));
      return Promise.resolve().then(callback);
    },
    open, close, refresh: refreshCatalog, element: overlay,
    async beginReferenceSelection(consumer, trigger) {
      referenceConsumer = consumer;
      root.classList.add("consumer-mode");
      updateAiActionAvailability();
      await open(trigger);
      updateAiActionAvailability();
      setStatus(opener === "exam" ? "그림을 고르고 「이 문항에 넣기」(↩)를 누르세요. PDF는 「PDF에서 자르기」로 필요한 부분만 넣을 수 있습니다." : "넣을 그림을 고르세요. PDF는 「PDF에서 자르기」로 필요한 부분만 자를 수 있습니다.");
    },
  });
}
