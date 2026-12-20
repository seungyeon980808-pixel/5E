import {matchesUnit} from "./unit-search.js?v=1.7.0-four-session-integration";
import { scienceImages, scienceKey } from "./figure-gallery.js?v=1.7.0-four-session-integration";
import {examKey, filterCatalog} from "./exam-filters.js?v=1.7.0-four-session-integration";
import { readingParts } from "./reading.js?v=1.7.0-four-session-integration";
import { packHost, pageWords } from "../pdf-library/reading-pack.js?v=1.7.0-four-session-integration";
import { cropPrebuiltPreview } from "./prebuilt-preview-crop.js?v=1.7.0-four-session-integration";
import { providedPagePreviews } from "../../assets/pdf-library/previews/manifest.js?v=1.6.1-preview-labeler-0917-1111";
import { deriveExamMetadata, examMetadataMatches, isRecognizedExamSourceName, parseCompactExamCode } from "./exam-code.js?v=1.7.0-four-session-integration";
import { createHierarchicalSourceNodes, normalizeSourceCategory } from "./source-tree.js?v=1.7.0-four-session-integration";
import { createCropSource } from "../pdf-library/contract.js?v=1.7.0-four-session-integration";
import { extendQuestionRectToWords, isAnswerChoiceBoxCandidate, textBeforeFooter, trimImageCandidateAtExternalCaption, trimQuestionRectAtFooter } from "../pdf-library/page-geometry.js?v=1.7.0-four-session-integration";
import { mapQueryHighlights, queryHighlightTerms } from "../pdf-library/search.js?v=1.7.0-four-session-integration";
import { connectionName } from "./connection-names.js?v=1.7.0-four-session-integration";
import { EXAM_CARD_TEMPLATES, examCardUrl, needsCors, pagePreviewUrl, partsSvgUrl } from "./image-hosts.js?v=1.7.0-four-session-integration";

const PREBUILT_PREVIEW_REVISION = "cropbox-v2";
// Results are immutable. Reuse their searchable text across keystrokes without
// retaining results from a replaced catalog.
let searchableResultText = new WeakMap();

// 문항 카드 썸네일: 문항 상자는 단 전체 폭·고정 아래 끝으로 잡혀 있어 여백과 옆 단 세로선이
// 같이 들어가고 마지막 줄(보기)이 잘리기도 한다. 썸네일만 실제 글자·그림이 있는 곳에 맞춰
// 자른다. 작업대에 넣는 영역(source)은 그대로다.
const THUMB_CONTENT_PAD = 0.008;
const THUMB_MAX_EXTEND = 0.02;

function questionThumbnailRect(source, result) {
  if (result?.kind !== "crop" || result.cropType !== "question") return source.rect;
  const [x, y, width, height] = source.rect;
  const right = x + width, bottom = y + height;
  const boxes = [
    ...(result.searchWords ?? []).map((word) => word.rect),
    ...(result.variants?.figures ?? []).map((figure) => figure.source?.rect),
  ].filter((rect) => Array.isArray(rect) && rect.length === 4 && rect.every(Number.isFinite)
    && rect[0] < right && rect[0] + rect[2] > x && rect[1] < bottom + THUMB_MAX_EXTEND && rect[1] + rect[3] > y);
  if (!boxes.length) return source.rect;
  const left = Math.max(x, Math.min(...boxes.map((rect) => rect[0])) - THUMB_CONTENT_PAD);
  const top = Math.max(y, Math.min(...boxes.map((rect) => rect[1])) - THUMB_CONTENT_PAD);
  const contentRight = Math.min(right, Math.max(...boxes.map((rect) => rect[0] + rect[2])) + THUMB_CONTENT_PAD);
  // 마지막 줄이 상자 아래로 조금 삐져나간 경우만 그 줄까지 늘린다(다음 문항을 넘보지 않게 상한)
  const contentBottom = Math.min(1, bottom + THUMB_MAX_EXTEND, Math.max(...boxes.map((rect) => rect[1] + rect[3])) + THUMB_CONTENT_PAD);
  if (contentRight - left < 0.05 || contentBottom - top < 0.02) return source.rect;
  return [left, top, contentRight - left, contentBottom - top];
}

async function providedPagePreview(document, source, result, options = {}) {
  const reference = document?.metadata?.referenceExam;
  if (document?.metadata?.advanced) {
    const cover = document.metadata.pageOnly && result.kind === "page" && source.pageNumber === 1;
    if (!options.thumbnail || options.original || (!cover && result.cropType !== "question") || (options.representation && options.representation !== "full")) return null;
    const key = cover ? document.source.sha256 : result.provenance.itemId.split("::").at(-1);
    return Object.freeze({url:packHost(document.metadata.advanced)+"q/"+encodeURIComponent(key)+".jpg",source,provenance:result.provenance,result,previewOnly:true});
  }
  if (reference && !document.metadata.resourceKind && (!options.representation || options.representation === "full") && options.thumbnail && !options.original &&
      (result.cropType === "question" || (result.kind === "page" && source.pageNumber === 1))) {
    const questionId = result.provenance.itemId?.split("::").at(-1);
    const url = reference === "imyong"
      ? "https://5e-library-reference.5e-desktop.workers.dev/previews/imyong/" + encodeURIComponent(questionId || document.metadata.documentCode + "-cover") + ".webp"
      : "https://5e-library-thumbs.5e-desktop.workers.dev/q/" + encodeURIComponent(questionId || document.source.sha256) + ".webp";
    return Object.freeze({ url, source, provenance: result.provenance, result, previewOnly: true });
  }
  // OmO 작성 · 학평 목록 그림도 외부 탐색기 카드를 재사용한다. 원문 작업은 PDF로 연다.
  if (document?.packId === "5e.hakpyeong" && options.thumbnail === true && !options.original && result.cropType === "question") {
    const id = result.provenance.itemId.split("::").at(-1);
    return Object.freeze({ url: examCardUrl(id, EXAM_CARD_TEMPLATES.hakpyeong), source, provenance: result.provenance, result, previewOnly: true });
  }
  // prebuiltPage: a full-page card may use the prebuilt page image even when it asks for the original page.
  if ((options.original && !options.continuous && !options.prebuiltPage) || !document?.source?.locator?.startsWith("5e.shared.drive/")) return null;
  const hash = document.source.sha256;
  if (!providedPagePreviews[hash] || source.pageNumber > providedPagePreviews[hash]) return null;
  const fullPage = source.rect.every((value, index) => value === [0, 0, 1, 1][index]);
  const url = `${pagePreviewUrl(hash, `${source.pageNumber}${fullPage && options.thumbnail === true && !options.prebuiltPage ? "-thumb" : ""}.webp`)}?v=${PREBUILT_PREVIEW_REVISION}`;
  const cropRect = options.thumbnail === true ? questionThumbnailRect(source, result) : source.rect;
  // 설치판은 쪽 미리보기를 원격으로 받는다. 목록 썸네일은 <img>로만 보이므로 주소 그대로, 크게 보기·자르기 화면처럼
  // canvas에 그릴 수 있는 쪽 그림은 같은 출처 data: 주소로 바꿔 준다(다른 출처 그림을 그리면 canvas가 막힌다).
  // 받지 못하면(인터넷 끊김 등) null — 미리 만든 그림이 없을 때처럼 PDF에서 직접 그린다.
  let image;
  if (fullPage && options.thumbnail !== true && needsCors(url)) {
    const dataUrl = await sameOriginPageImage(url).catch(() => null);
    if (!dataUrl) return null;
    image = { url, dataUrl };
  } else image = fullPage ? { url } : await cropPrebuiltPreview(url, cropRect, options.thumbnail === true);
  return Object.freeze({
    ...image,
    source, provenance: result.provenance, result, previewOnly: true,
  });
}

const remotePageImages = new Map();
function sameOriginPageImage(url) {
  let pending = remotePageImages.get(url);
  if (!pending) {
    pending = fetch(url, { mode: "cors", credentials: "omit" })
      .then((response) => { if (!response.ok) throw new Error(`쪽 그림을 받지 못했습니다(${response.status}).`); return response.blob(); })
      .then((blob) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob); }));
    remotePageImages.set(url, pending);
    pending.catch(() => { if (remotePageImages.get(url) === pending) remotePageImages.delete(url); });
    if (remotePageImages.size > 12) remotePageImages.delete(remotePageImages.keys().next().value);
  }
  return pending;
}

const RESULT_KINDS = new Set(["image", "crop", "page"]);
const SUBJECT_LABELS = Object.freeze({ p1: "물리학Ⅰ", p2: "물리학Ⅱ", c1: "화학Ⅰ", c2: "화학Ⅱ", b1: "생명과학Ⅰ", b2: "생명과학Ⅱ", e1: "지구과학Ⅰ", e2: "지구과학Ⅱ" });
const ADMINISTRATION_LABELS = Object.freeze({ "03": "3월 학평", "04": "4월 학평", "05": "5월 학평", "07": "7월 학평", "10": "10월 학평", "06": "6월 모의평가", "09": "9월 모의평가", "11": "대학수학능력시험" });

export function humanExamName(metadata = {}, itemNumber = null) {
  if (!metadata) return "";
  if (metadata.referenceExam) return [metadata.title, itemNumber ? itemNumber + "번" : ""].filter(Boolean).join(" ");
  const subject = SUBJECT_LABELS[metadata.subject];
  const validYear = Number.isInteger(metadata.academicYear) && metadata.academicYear >= 2000 && metadata.academicYear <= 2099;
  const administration = ADMINISTRATION_LABELS[metadata.administration];
  if (!subject || !validYear || !administration) return "";
  const year = `${String(metadata.academicYear).slice(-2)}년`;
  const question = Number.isInteger(itemNumber) ? `${itemNumber}번` : "";
  return [subject.replace("물리학", "물리").replace("지구과학", "지구").replace("생명과학", "생명").replace("Ⅰ", "1").replace("Ⅱ", "2"), year, ({ "06": "6평", "09": "9평", "11": "수능" })[metadata.administration] || administration, question].filter(Boolean).join(" ");
}

export function compareExamResults(left, right) {
  const a = left.metadata ?? {}, b = right.metadata ?? {};
  return (b.academicYear ?? 0) - (a.academicYear ?? 0)
    || Number(b.administration ?? 0) - Number(a.administration ?? 0)
    || String(a.subject ?? "").localeCompare(String(b.subject ?? ""))
    || (a.referenceExam && b.referenceExam ? a.title.localeCompare(b.title, "ko") : 0)
    || String(left.provenance?.documentId ?? a.documentCode ?? "").localeCompare(String(right.provenance?.documentId ?? b.documentCode ?? ""))
    || (a.itemNumber ?? a.pageNumber ?? left.provenance?.pageNumber ?? 0) - (b.itemNumber ?? b.pageNumber ?? right.provenance?.pageNumber ?? 0)
    || left.title.localeCompare(right.title, "ko");
}

// 11-05: 라이브러리 「문항」 검색을 exam 기출 검색과 같은 수준으로 — 문항마다 단원·태그·비슷한 말·모양(그림/표/〈보기〉).
// 색인은 assets/exampool/convert/data/library-tags.json(scripts/build-library-tags.mjs)이고, 라이브러리를 열 때 한 번 읽는다.
let examTags = null;
let examTagCache = new WeakMap();
export function setLibraryExamTags(data) {
  examTags = data?.schema === "library-tags-v1" && data.items ? data : null;
  examTagCache = new WeakMap();
  searchableResultText = new WeakMap();
}
export function examIdOf(result) {
  const m = result?.metadata;
  if (!m?.subject || !Number.isInteger(m.academicYear) || !m.administration || !Number.isInteger(m.itemNumber)) return "";
  return `${m.subject}_${m.academicYear}_${String(m.administration).padStart(2, "0")}_${String(m.itemNumber).padStart(2, "0")}`;
}
export function examTagsOf(result) {
  if (result?.readingTags) return result.readingTags;
  if (!examTags || result?.kind !== "crop") return null;
  if (examTagCache.has(result)) return examTagCache.get(result);
  const item = examTags.items[examIdOf(result)];
  let value = null;
  if (item) {
    const parts = item[0].map((i) => examTags.parts[i]), tags = item[1].map((i) => examTags.tags[i]);
    const words = [...parts, ...tags, ...[...parts, ...tags].flatMap((key) => examTags.synonyms?.[key] ?? [])];
    const text = normalizedText(words.join(" "));
    value = Object.freeze({ parts, tags, figure: Boolean(item[2] & 1), table: Boolean(item[2] & 2), bogi: Boolean(item[2] & 4), text, textNoSpace: text.replace(/\s+/gu, "") });
  }
  examTagCache.set(result, value);
  return value;
}
// 시험 묶음: 수능·모평(6·9·11월) / 학평(3·4·5·7·10월).
const KICE_ADMINISTRATIONS = new Set(["06", "09", "11"]);
function examGroup(metadata) {
  return metadata.referenceExam || (metadata.administration ? KICE_ADMINISTRATIONS.has(metadata.administration) ? "kice" : "hak" : "");
}
function matchesExamFacets(result, filters) {
  const metadata = result.metadata ?? {};
  if (Array.isArray(filters.subjects) && filters.subjects.length && !filters.subjects.includes(metadata.subject)) return false;
  if (filters.exams?.length && !filters.exams.includes(examKey(examGroup(metadata),metadata.administration))) return false;
  if (filters.exam && examGroup(metadata) !== filters.exam) return false;
  if (filters.unit && !matchesUnit(result, filters.unit, examTagsOf(result))) return false;
  // 단원은 「과목|단원」. 단원을 하나라도 고른 과목만 단원으로 거르고, 단원을 안 고른 과목은 그대로 둔다.
  let hasParts = false, matchesPart = false;
  const selectedParts = filters.parts;
  const tags = (selectedParts?.length || filters.shapes?.length) ? examTagsOf(result) : null;
  if (Array.isArray(selectedParts) && selectedParts.length) {
    const prefix = `${metadata.subject}|`;
    for (const key of selectedParts) {
      if (!key.startsWith(prefix)) continue;
      hasParts = true;
      if (tags?.parts.includes(key.slice(prefix.length))) matchesPart = true;
    }
  }
  const needsTags = hasParts || (Array.isArray(filters.shapes) && filters.shapes.length);
  if (!needsTags) return true;
  if (!tags) return false;
  if (hasParts && !matchesPart) return false;
  if (Array.isArray(filters.shapes) && filters.shapes.length && !filters.shapes.every((shape) => tags[shape])) return false;
  return true;
}
// 점수(exam 기출 검색과 같은 규칙): 낱말마다 제목 8 · 단원·태그(비슷한 말 포함) 5 · 본문 1.
// 11-09 사용자: 띄어 쓴 낱말은 따로 찾되(「유도 기전력」 → 「유도되는 기전력」도), 낱말이 친 순서대로 붙어 있는 문항
// (「전자기 유도」·「전자기유도」)을 맨 위로 — 「판 구조」에 「진동판 … 내부 구조」 같은 문항이 앞에 오지 않게.
export const ADJACENT_TERMS_BONUS = 1000;
// 11-12 밤샘: 점수 매길 때 결과마다 제목·본문을 검색할 때마다 다시 정리했다 — 결과마다 한 번만(결과 객체는 얼려 있어 바뀌지 않음).
const scoreTextCache = new WeakMap();
function scoreTexts(result) {
  let forms = scoreTextCache.get(result);
  if (!forms) {
    const title = normalizedText(result.title);
    forms = { title, titleNoSpace: title.replace(/\s+/gu, ""), joined: null };
    scoreTextCache.set(result, forms);
  }
  return forms;
}
function adjacentTermsBonus(result, queryTokens) {
  if (queryTokens.length < 2) return 0;
  const phrase = queryTokens.join("");
  const forms = scoreTexts(result);
  const text = forms.joined ??= normalizedText([result.title, result.searchText, result.matchText].join(" ")).replace(/\s+/gu, "");
  return text.includes(phrase) ? ADJACENT_TERMS_BONUS : 0;
}

export function examSearchScore(result, queryTokens) {
  if (!queryTokens.length) return 0;
  const { title, titleNoSpace } = scoreTexts(result);
  const tags = examTagsOf(result);
  let score = adjacentTermsBonus(result, queryTokens);
  // 띄어쓰기 보완 일치는 유지하고, 같은 조건이면 원문에 그대로 있는 표현을 먼저 표시한다.
  if (result.metadata?.referenceExam && result.matchText) {
    const forms = scoreTexts(result);
    const literal = forms.literal ??= normalizedText(result.matchText);
    if (queryTokens.every(term => literal.includes(term))) score += 2;
  }
  for (const token of queryTokens) {
    if (title.includes(token) || titleNoSpace.includes(token)) score += 8;
    if (tags && (tags.text.includes(token) || tags.textNoSpace.includes(token))) score += 5;
    score += 1;
  }
  return score;
}

function matchesFilters(result, filters = {}) {
  if (!matchesExamFacets(result, filters)) return false;
  const metadata = result.metadata ?? {};
  const startYear = Number(filters.startYear);
  const endYear = Number(filters.endYear);
  const hasStartYear = filters.startYear != null && filters.startYear !== "" && Number.isFinite(startYear);
  const hasEndYear = filters.endYear != null && filters.endYear !== "" && Number.isFinite(endYear);
  return (!filters.subject || metadata.subject === filters.subject)
    && (!filters.academicYear || metadata.academicYear === Number(filters.academicYear))
    && (!hasStartYear || metadata.academicYear >= startYear)
    && (!hasEndYear || metadata.academicYear <= endYear)
    && (!filters.administration || metadata.administration === filters.administration);
}

function matchesPdfInventoryFilters(result, filters) {
  return (!filters?.exams?.length && !result.metadata?.documentCode) || matchesFilters(result, filters);
}

function normalizedText(value) {
  return String(value ?? "").normalize("NFKC").toLocaleLowerCase().replace(/\s+/gu, " ").trim();
}

function tokens(value) {
  return queryHighlightTerms(value).map(({ term }) => term);
}

function stableId(namespace, ...segments) {
  return [namespace, ...segments.map((value) => {
    const text = String(value ?? "");
    return `${text.length}:${text}`;
  })].join("|");
}

function matchesText(haystack, queryTokens) {
  const normalized = normalizedText(haystack);
  const withoutSpaces = normalized.replace(/\s+/gu, "");
  return queryTokens.every((token) => normalized.includes(token) || withoutSpaces.includes(token));
}

// 11-05: PDF 쪽 본문은 검색할 때마다 수천 쪽을 다시 정리했다 — 쪽마다 한 번만 정리해 둔다.
const normalizedPageText = new WeakMap();
function pageTextForms(page) {
  let forms = normalizedPageText.get(page);
  if (!forms) {
    const normalized = normalizedText(page.text);
    forms = [normalized, normalized.replace(/\s+/gu, "")];
    normalizedPageText.set(page, forms);
  }
  return forms;
}
function pageMatches(page, queryTokens) {
  const [normalized, withoutSpaces] = pageTextForms(page);
  return queryTokens.every((token) => normalized.includes(token) || withoutSpaces.includes(token));
}

function boundedLimit(value) {
  return Number.isInteger(value) && value > 0 ? value : 100;
}

function freezeResult(value) {
  const matchContext = value.matchContext ? {
    ...value.matchContext,
    terms: Object.freeze((value.matchContext.terms ?? []).map(Object.freeze)),
    highlights: Object.freeze((value.matchContext.highlights ?? []).map((highlight) => Object.freeze({ ...highlight, rect: Object.freeze([...(highlight.rect ?? [])]) }))),
    misses: Object.freeze([...(value.matchContext.misses ?? [])]),
  } : null;
  return Object.freeze({
    ...value,
    provenance: Object.freeze(value.provenance),
    metadata: Object.freeze(value.metadata ?? {}),
    preview: Object.freeze(value.preview ?? {}),
    ...(matchContext ? { matchContext: Object.freeze(matchContext) } : {}),
    ...(value.variants ? { variants: Object.freeze({
      ...value.variants,
      full: Object.freeze(value.variants.full),
      content: Object.freeze(value.variants.content),
      figures: Object.freeze(value.variants.figures.map(Object.freeze)),
    }) } : {}),
  });
}

function sourceNode(id, label, resultKinds, count, options = {}) {
  return Object.freeze({ id, label, resultKinds: Object.freeze(resultKinds), count, ...options });
}

function pathSegments(value) {
  return String(value ?? "").split(/[\\/]/u).map((part) => part.trim()).filter(Boolean);
}

function imageResult(provider, item, sourceId, sourceLabel, fields) {
  const fileName = item.fileName ?? item.file ?? item.name ?? item.id;
  return freezeResult({
    id: stableId("image", provider, sourceId, item.id ?? fileName),
    kind: "image",
    title: item.title ?? item.name ?? fileName,
    subtitle: fields.subtitle ?? sourceLabel,
    sourceId,
    sourceLabel,
    searchText: fields.searchText,
    metadata: fields.metadata,
    preview: { url: fields.previewUrl ?? item.url ?? item.src ?? null, mimeType: item.mimeType ?? null },
    provenance: {
      provider,
      itemId: item.id ?? null,
      fileName,
      locator: item.relativePath ?? item.path ?? fields.previewUrl ?? item.url ?? item.src ?? null,
      sourceUrl: item.source ?? null,
      license: item.license ?? null,
    },
  });
}

function collectImageResults(input) {
  const results = [];
  const sources = [];
  const items = new Map();

  const partsBySource = new Map();
  for (const item of input.partsManifest?.items ?? []) {
    const subject = item.subject || "all";
    const sourceId = stableId("source", "parts", subject);
    if (!partsBySource.has(sourceId)) partsBySource.set(sourceId, []);
    partsBySource.get(sourceId).push(item);
    const result = imageResult("parts", item, sourceId, item.subjectLabel || "과학 부품", {
      subtitle: [item.subjectLabel, item.part].filter(Boolean).join(" · "),
      searchText: [item.id, item.name, ...(item.keywords ?? []), ...(item.sourceTags ?? []), item.part, item.subjectLabel].join(" "),
      metadata: { subject: item.subject ?? null, subjectLabel: item.subjectLabel ?? null, part: item.part ?? null, curated: true },
      previewUrl: partsSvgUrl(item.file),
    });
    results.push(result); items.set(result.id, item);
  }
  for (const [id, values] of partsBySource) sources.push(sourceNode(id, values[0].subjectLabel || "과학 부품", ["image"], values.length, {
    origin: "provided", category: "other", pathSegments: ["과학 부품"], counts: { pdf: 0, image: values.length, page: 0, question: 0 },
  }));

  const importsBySource = new Map();
  for (const item of input.importedImages ?? []) {
    const externalId = item.sourceId || "imports";
    const category = normalizeSourceCategory(item.category);
    const folders = pathSegments(item.relativePath ?? item.path).slice(0, -1);
    const categoryLabel = category === "textbooks" ? "교과서" : category === "past-exams" ? "기출문제" : "기타";
    if (folders[0] === categoryLabel) folders.shift();
    // 설치형 연결 폴더의 그림은 그 폴더 이름 아래(같은 폴더의 PDF와 한 나무)에 둔다.
    const root = connectionName(item.connectionId);
    if (root) folders.unshift(root);
    const sourceId = stableId("source", "import", externalId, ...folders);
    if (!importsBySource.has(sourceId)) importsBySource.set(sourceId, []);
    importsBySource.get(sourceId).push(item);
    const sourceLabel = item.sourceLabel || "가져온 이미지";
    const result = imageResult("imported-image", item, sourceId, sourceLabel, {
      subtitle: `${sourceLabel} · 파일명으로만 검색`,
      searchText: item.fileName ?? item.file ?? item.name ?? "",
      metadata: { imported: true, fileNameSearchOnly: true },
      previewUrl: item.url ?? item.src ?? null,
    });
    results.push(result); items.set(result.id, item);
  }
  for (const [id, values] of importsBySource) {
    const first = values[0];
    const category = normalizeSourceCategory(first.category);
    const folders = pathSegments(first.relativePath ?? first.path).slice(0, -1);
    const categoryLabel = category === "textbooks" ? "교과서" : category === "past-exams" ? "기출문제" : "기타";
    if (folders[0] === categoryLabel) folders.shift();
    const root = connectionName(first.connectionId);
    if (root) folders.unshift(root);
    sources.push(sourceNode(id, first.sourceLabel || "가져온 이미지", ["image"], values.length, {
      origin: "local", category, pathSegments: folders, counts: { pdf: 0, image: values.length, page: 0, question: 0 },
    }));
  }
  return { results, sources, items };
}

function pdfSourceId(document) {
  return stableId("source", "pdf", document.id, document.source?.kind, document.source?.locator);
}

function uniquePdfDocuments(documents) {
  const seen = new Set();
  return (documents ?? []).filter((document) => {
    const locator = String(document?.source?.locator ?? "").normalize("NFKC").trim();
    const identity = locator ? `${document?.source?.kind ?? "unknown"}\0${locator}` : `id\0${document?.id ?? ""}`;
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}

function pdfProvenance(document, source) {
  return {
    provider: "pdf", documentId: document.id, pageNumber: source.pageNumber,
    rect: Object.freeze([...(source.rect ?? [0, 0, 1, 1])]), fullPageFallback: source.fullPageFallback === true,
    locator: document.source?.locator ?? null, displayName: document.source?.displayName ?? document.title,
    sha256: document.source?.sha256 ?? null, sourceKind: document.source?.kind ?? null,
  };
}

function entriesForDocument(index, document, entriesByDocument = null) {
  const indexed = (entriesByDocument ? entriesByDocument.get(document.id) || [] : (index?.entries ?? []).filter((entry) => entry.documentId === document.id)).map((entry) => ({
    ...entry,
    words: entry.words?.length ? entry.words : (entry.compactWords ?? []).map((word) => ({ text: word[0], rect: word.slice(1) })),
  }));
  if (indexed.length) return indexed;
  return (document.pages ?? []).flatMap((page) => (page.items ?? []).map((item) => {
    const words = (page.words ?? []).filter((word) => {
      const centerX = word.rect[0] + word.rect[2] / 2;
      const centerY = word.rect[1] + word.rect[3] / 2;
      return centerX >= item.rect[0] && centerX <= item.rect[0] + item.rect[2]
        && centerY >= item.rect[1] && centerY <= item.rect[1] + item.rect[3];
    });
    const text = words.map((word) => word.text).join(" ");
    return {
      documentId: document.id, documentTitle: document.title, pageNumber: page.pageNumber,
      itemId: item.id, itemNumber: item.itemNumber, text, normalized: normalizedText(text), words,
      source: item.source, contentSource: item.contentSource, figureCandidates: item.figureCandidates, metadata: document.metadata,
    };
  }));
}

function pageGeometry(document, pageNumber) {
  const page = document?.pages?.find((entry) => entry.pageNumber === pageNumber);
  return page?.widthPoints > 0 && page?.heightPoints > 0
    ? Object.freeze({ width: page.widthPoints, height: page.heightPoints }) : null;
}

function pdfPageResult(document, pageNumber, pageText, metadata, itemNumbers, pageWords = []) {
  const sourceId = pdfSourceId(document);
  const source = { documentId: document.id, pageNumber, rect: [0, 0, 1, 1], fullPageFallback: true };
  const code = metadata?.documentCode ?? null;
  return freezeResult({
    id: stableId("page", sourceId, pageNumber), kind: "page",
    title: `${humanExamName(metadata) || document.title} · ${pageNumber}쪽`,
    subtitle: [code ? `${code}.pdf` : document.source?.displayName, `${pageNumber}쪽`].filter(Boolean).join(" · "),
    sourceId, sourceLabel: document.source?.displayName ?? document.title,
    searchText: [document.title, document.source?.displayName, code, pageText].join(" "),
    metadata: { ...metadata, pageNumber, itemNumbers: Object.freeze([...itemNumbers]) },
    preview: { source, pageGeometry: pageGeometry(document, pageNumber) }, provenance: pdfProvenance(document, source),
    matchText: pageText, searchWords: Object.freeze([...pageWords]),
  });
}

// 11-06 사용자(생명1 27년 6평 6번): 문항 영역 아래 끝이 선지 줄 가운데를 잘랐다 — 기출 문항 8,751개 중 1,437개에서 선지 글자 아래가 영역 밖으로
// 1~2px 나갔다. 그 문항 낱말이 영역 위·아래로 조금(쪽 높이의 2% 안) 넘치면 그만큼 덮고 여유를 둔다. 멀리 떨어진 낱말은 건드리지 않는다.
export function coverItemWords(source, words) {
  const rect = source?.rect;
  if (!Array.isArray(rect) || rect.length < 4 || !Array.isArray(words) || !words.length) return source;
  const [x, y, w, h] = rect, inX = (r) => r[0] + r[2] / 2 >= x && r[0] + r[2] / 2 <= x + w;
  const rects = words.map((word) => word.rect).filter((r) => Array.isArray(r) && r.length >= 4 && r[3] > 0 && inX(r));
  if (!rects.length) return source;
  const pad = 0.002, bottom = Math.max(...rects.map((r) => r[1] + r[3])), top = Math.min(...rects.map((r) => r[1]));
  let y1 = y, y2 = y + h;
  if (bottom > y2 && bottom - y2 < 0.02) y2 = Math.min(1, bottom + pad);
  if (top < y1 && y1 - top < 0.02) y1 = Math.max(0, top - pad);
  if (y1 === y && y2 === y + h) return source;
  return { ...source, rect: Object.freeze([x, y1, w, y2 - y1]) };
}

function readingTags(entry) {
  const figure = entry.figureCandidates.some(candidate => candidate.kind === "figure");
  const table = entry.figureCandidates.some(candidate => candidate.kind === "table");
  const bogi = /[<〈＜]\s*보\s*기\s*[>〉＞]/u.test(entry.text);
  const text = [figure && "그림 사진",table && "표",bogi && "보기"].filter(Boolean).join(" ");
  return {figure,table,bogi,text,textNoSpace:text.replaceAll(" ",""),tags:[],parts:entry.trackLabel ? [entry.trackLabel] : []};
}

function pdfQuestionResult(document, entry, metadata) {
  const pageNumber = entry.pageNumber;
  const itemNumber = entry.itemNumber ?? null;
  const source = coverItemWords(entry.source, entry.words);
  const code = metadata?.documentCode ?? null;
  const itemCode = code && itemNumber ? `${code}${String(itemNumber).padStart(2, "0")}` : null;
  const figures = (entry.figureCandidates ?? []).map((candidate, index) => ({
    id: candidate.id ?? `${entry.itemId}:figure:${index + 1}`,
    label: `${entry.reading ? candidate.kind === "table" ? "표" : "그림" : "이미지"} ${index + 1}`,
    source: candidate.source,
  }));
  const contentSource = entry.contentSource ? coverItemWords(entry.contentSource, entry.words) : source;
  const matchText = String(entry.text ?? entry.snippet ?? "");
  const matchRects = Object.freeze((entry.matchRects ?? []).map((rect) => Object.freeze([...rect])));
  return freezeResult({
    id: stableId("crop", pdfSourceId(document), pageNumber, "question", entry.itemId ?? itemNumber),
    kind: "crop", cropType: "question",
    ...(entry.reading ? {
      reading: entry.reading,
      readingTags: readingTags(entry),
    } : {}),
    title: entry.referenceTitle || humanExamName(metadata, itemNumber) || `${itemCode || document.title} 문항`,
    subtitle: [document.source?.displayName, `${pageNumber}쪽`, itemNumber ? `${itemNumber}번` : null].filter(Boolean).join(" · "),
    sourceId: pdfSourceId(document), sourceLabel: document.source?.displayName ?? document.title,
    parentId: stableId("page", pdfSourceId(document), pageNumber),
    searchText: [entry.referenceTitle || document.title, entry.referenceTitle ? "" : document.source?.displayName, code, itemCode, entry.text].join(" "),
    metadata: { ...metadata, itemNumber, itemCode, pageNumber },
    preview: { source, pageGeometry: pageGeometry(document, pageNumber) }, provenance: { ...pdfProvenance(document, source), itemId: entry.itemId ?? null },
    variants: {
      full: { label: "전체", source },
      content: { label: "내용", source: contentSource },
      figures,
    },
    matchContext: {
      snippet: String(entry.snippet ?? matchText.slice(0, 240)).trim(), matchRects,
      terms: entry.terms ?? [], highlights: entry.highlights ?? [], misses: entry.misses ?? [],
    },
    matchText,
    searchWords: Object.freeze([...(entry.words ?? [])]),
  });
}

function documentOwnsPage(document, pageNumber) {
  if (!document) return false;
  if (!Number.isInteger(pageNumber) || pageNumber < 1) return false;
  if (Number.isInteger(document.pageCount) && document.pageCount > 0) return pageNumber <= document.pageCount;
  const declaredPages = (document.pages ?? []).map((page) => page.pageNumber).filter(Number.isInteger);
  return declaredPages.length === 0 || declaredPages.includes(pageNumber);
}

function ownedCropSource(document, pageNumber, source) {
  if (!documentOwnsPage(document, pageNumber) || source?.documentId !== document.id || source?.pageNumber !== pageNumber) return null;
  try {
    return createCropSource(source);
  } catch {
    return null;
  }
}

function securedPdfEntry(document, entry) {
  const originalSource = ownedCropSource(document, entry.pageNumber, entry.source);
  if (!originalSource) return null;
  const repairedRect = extendQuestionRectToWords(trimQuestionRectAtFooter(originalSource.rect, entry.words ?? []), entry.words ?? []);
  const source = createCropSource({ ...originalSource, rect: repairedRect });
  const originalContent = ownedCropSource(document, entry.pageNumber, entry.contentSource);
  const contentRect = originalContent
    ? extendQuestionRectToWords(trimQuestionRectAtFooter(originalContent.rect, entry.words ?? []), entry.words ?? [])
    : repairedRect;
  const contentSource = originalContent ? createCropSource({ ...originalContent, rect: contentRect }) : source;
  const figureCandidates = [...(entry.figureCandidates ?? []),...(entry.continuationFigures ?? [])].flatMap((candidate) => {
    if (entry.reading && document.metadata?.referenceExam && candidate.continuation) {
      const part = ownedCropSource(document,candidate.source?.pageNumber,candidate.source);
      if (!part) return [];
      const [a,b,w,h] = part.rect;
      const regions = [...(entry.reading.passage || []),...(entry.reading.parts || [])];
      return regions.some(([page,x,y,width,height]) => page === part.pageNumber
        && a >= x-.001 && b >= y-.001 && a+w <= x+width+.001 && b+h <= y+height+.001)
        ? [{...candidate,source:part}] : [];
    }
    if ((candidate.documentId !== undefined && candidate.documentId !== document.id)
      || (candidate.pageNumber !== undefined && candidate.pageNumber !== entry.pageNumber)) return [];
    const candidateSource = ownedCropSource(document, entry.pageNumber, candidate.source);
    const repairedCandidateRect = candidateSource
      ? trimImageCandidateAtExternalCaption(candidate, entry.words ?? [])
      : null;
    const repairedCandidateSource = candidateSource && repairedCandidateRect
      ? createCropSource({ ...candidateSource, rect: repairedCandidateRect })
      : null;
    const questionBottom = source.rect[1] + source.rect[3];
    const candidateBottom = repairedCandidateSource ? repairedCandidateSource.rect[1] + repairedCandidateSource.rect[3] : 0;
    const insideQuestion = repairedCandidateSource
      && repairedCandidateSource.rect[0] >= source.rect[0]
      && repairedCandidateSource.rect[1] >= source.rect[1]
      && repairedCandidateSource.rect[0] + repairedCandidateSource.rect[2] <= source.rect[0] + source.rect[2]
      && candidateBottom <= questionBottom;
    const securedCandidate = repairedCandidateSource
      ? { ...candidate, documentId: document.id, pageNumber: entry.pageNumber, rect: repairedCandidateRect, source: repairedCandidateSource }
      : null;
    return insideQuestion && securedCandidate && !isAnswerChoiceBoxCandidate(securedCandidate, entry.words ?? []) ? [securedCandidate] : [];
  });
  const words = (entry.words ?? []).filter((word) => {
    const centerY = word.rect[1] + word.rect[3] / 2;
    return centerY >= source.rect[1] && centerY <= source.rect[1] + source.rect[3];
  });
  const text = textBeforeFooter(entry.text ?? entry.snippet, entry.words ?? []);
  return { ...entry, documentId: document.id, text, normalized: normalizedText(text), words, source, contentSource, figureCandidates };
}

function groupIndexEntries(index) {
  const grouped = new Map();
  for (const entry of index?.entries || []) {
    let list = grouped.get(entry.documentId);
    if (!list) grouped.set(entry.documentId, list = []);
    list.push(entry);
  }
  return grouped;
}

function pdfResults(documents, index, entriesByDocument = groupIndexEntries(index)) {
  const results = [];
  const sources = [];
  const files = [];
  for (const document of documents) {
    const resultStart = results.length;
    const entries = entriesForDocument(index, document, entriesByDocument).flatMap((entry) => {
      const secured = securedPdfEntry(document, entry);
      return secured ? [secured] : [];
    });
    const metadata = deriveExamMetadata({
      metadata: document.metadata ?? entries.find((entry) => entry.metadata)?.metadata,
      source: document.source,
    });
    const pages = new Map();
    const pageWords = new Map();
    const indexedPageWords = new Map();
    const itemNumbersByPage = new Map();
    for (let pageNumber = 1; pageNumber <= (document.pageCount ?? 0); pageNumber += 1) pages.set(pageNumber, "");
    for (const page of document.pages ?? []) {
      pages.set(page.pageNumber, page.text ?? "");
      pageWords.set(page.pageNumber, page.words ?? []);
      itemNumbersByPage.set(page.pageNumber, new Set((page.items ?? []).map((item) => item.itemNumber).filter(Number.isInteger)));
    }
    for (const entry of entries) {
      if (!pages.has(entry.pageNumber)) pages.set(entry.pageNumber, entry.text ?? "");
      else if (entry.text && !pages.get(entry.pageNumber).includes(entry.text)) {
        pages.set(entry.pageNumber, `${pages.get(entry.pageNumber)} ${entry.text}`.trim());
      }
      if (!itemNumbersByPage.has(entry.pageNumber)) itemNumbersByPage.set(entry.pageNumber, new Set());
      if (Number.isInteger(entry.itemNumber)) itemNumbersByPage.get(entry.pageNumber).add(entry.itemNumber);
      if (!indexedPageWords.has(entry.pageNumber)) indexedPageWords.set(entry.pageNumber, []);
      indexedPageWords.get(entry.pageNumber).push(...(entry.words ?? []));
    }
    for (const [pageNumber, text] of pages) {
      const itemNumbers = itemNumbersByPage.get(pageNumber) ?? new Set();
      const words = pageWords.get(pageNumber)?.length ? pageWords.get(pageNumber) : indexedPageWords.get(pageNumber) ?? [];
      const pageResult = pdfPageResult(document, pageNumber, text, metadata, itemNumbers, words);
      results.push(freezeResult({ ...pageResult, metadata: { ...pageResult.metadata, boundaryUncertain: itemNumbers.size === 0 } }));
    }
    const questions = new Map();
    if (metadata?.referenceExam || isRecognizedExamSourceName(document.source?.displayName)) {
      for (const entry of entries) {
        if (!entry.itemId && !Number.isInteger(entry.itemNumber)) continue;
        if (entry.source.fullPageFallback === true) continue;
        const key = entry.itemId ?? `${entry.pageNumber}:${entry.itemNumber}`;
        const previous = questions.get(key);
        questions.set(key, previous ? {
          ...previous,
          text: `${previous.text ?? ""} ${entry.text ?? ""}`.trim(),
          words: [...(previous.words ?? []), ...(entry.words ?? [])],
          figureCandidates: [...(previous.figureCandidates ?? []), ...(entry.figureCandidates ?? [])],
        } : entry);
      }
      for (const entry of questions.values()) results.push(pdfQuestionResult(document, entry, metadata));
    }
    const sourceId = pdfSourceId(document);
    const firstPage = results.slice(resultStart).find((result) => result.kind === "page");
    const inventorySource = { documentId: document.id, pageNumber: 1, rect: [0, 0, 1, 1], fullPageFallback: true };
    files.push(freezeResult({
        ...(firstPage ?? {
          id: stableId("file", sourceId), kind: "page", sourceId,
          metadata, preview: {}, provenance: pdfProvenance(document, inventorySource),
        }),
        id: stableId("file", sourceId),
        kind: "pdf",
        title: humanExamName(metadata) || document.title || document.source?.displayName,
        subtitle: [document.source?.displayName, `PDF ${pages.size}쪽`].filter(Boolean).join(" · "),
        documentId: document.id,
        folderId: document.source?.folderId ?? document.folderId ?? null,
        sourceId,
        sourceLabel: document.source?.displayName ?? document.title,
        fileSourceId: sourceId,
        pageCount: pages.size,
        indexState: document.indexState ?? null,
        diagnostic: document.indexState?.diagnostic ?? null,
        searchText: [document.title, document.source?.displayName, metadata?.documentCode].join(" "),
      }));
    const origin = document.source?.kind === "pack" ? "provided" : "local";
    const relativeFolders = pathSegments(document.source?.relativePath).slice(0, -1);
    const category = normalizeSourceCategory(document.metadata?.category ?? (metadata ? "past-exams" : relativeFolders[0]));
    const administration = metadata?.administration === "06" ? "6월 모의평가"
      : metadata?.administration === "09" ? "9월 모의평가" : metadata?.administration === "11" ? "대학수학능력시험" : null;
    const categoryLabel = category === "textbooks" ? "교과서" : category === "past-exams" ? "기출문제" : "기타";
    if (relativeFolders[0] === categoryLabel) relativeFolders.shift();
    const examPath = metadata ? [`${metadata.academicYear}학년도`, administration].filter(Boolean)
      : [document.source?.kind === "file" ? connectionName(document.source.connectionId) || "연결 폴더" : null, ...relativeFolders].filter(Boolean);
    const folders = document.driveFolder ? pathSegments(document.source.relativePath).slice(0, -1) : examPath;
    if (!metadata?.referenceExam && metadata?.academicYear &&
        (document.packId === "5e.hakpyeong" || document.source?.locator?.startsWith("5e.shared.drive/기출문제/"))) {
      if (folders.at(-1) === "문제") folders.pop();
      folders.push(metadata.academicYear + "학년도");
    }
    sources.push(sourceNode(sourceId, document.source?.displayName ?? document.title, ["crop", "page"], 1, {
      origin, category, pathSegments: folders,
      ...(document.driveFolder ? { driveFolder: document.driveFolder } : {}),
      counts: { pdf: 1, image: 0, page: pages.size, question: questions.size },
    }));
  }
  return { results, sources, files };
}

function resultMatches(result, queryTokens, compact) {
  if (!compact) {
    if (!queryTokens.length) return true;
    let searchable = searchableResultText.get(result);
    if (searchable === undefined) {
      // 검색 토큰에는 공백이 없다. 공백을 뺀 본문 하나로 원문 일치와 띄어쓰기 차이를 모두 찾는다.
      const text = [result.title, result.searchText, result.metadata?.family, SUBJECT_LABELS[result.metadata?.subject], ({ kice:"평가원", hak:"학평 학력평가", imyong:"교원임용 중등임용", peet:"피트 약학대학입문자격시험", mdeet:"의치의학교육입문검사", patent:"자연과학개론", tech:"5급 공채 과학기술 기술직 기술고시" })[examGroup(result.metadata ?? {})], examTagsOf(result)?.text ?? ""].join(" ");
      searchable = text.normalize("NFKC").toLocaleLowerCase().replace(/\s+/gu, "");
      searchableResultText.set(result, searchable);
    }
    for (const token of queryTokens) {
      if (!searchable.includes(token)) return false;
    }
    return true;
  }
  const actual = result.metadata;
  if (!examMetadataMatches(actual, compact)) return false;
  if (compact.itemNumber === null) return true;
  if (result.kind === "image") return actual.itemNumber === compact.itemNumber;
  if (result.kind === "crop") return actual.itemNumber === compact.itemNumber;
  return actual.itemNumbers?.includes(compact.itemNumber) === true;
}

function dedupeResults(results) {
  return [...new Map(results.map((result) => [result.id, result])).values()];
}

function normalizedKinds(kinds) {
  if (!Array.isArray(kinds)) return null;
  const aliases = { question: "crop", pdf: "page" };
  return new Set(kinds.map((kind) => aliases[kind] ?? kind).filter((kind) => RESULT_KINDS.has(kind)));
}

function contextualized(result, query) {
  if (!query && result.kind === "crop" && result.matchContext && !result.matchContext.terms?.length) return result;
  if (result.provenance?.provider !== "pdf" || (result.kind !== "page" && (result.kind !== "crop" || result.cropType !== "question"))) return result;
  const terms = tokens(query);
  const text = String(result.matchText ?? result.matchContext?.snippet ?? "");
  const normalized = normalizedText(text);
  const offsets = terms.map((term) => normalized.indexOf(term)).filter((offset) => offset >= 0);
  const start = offsets.length ? Math.max(0, Math.min(...offsets) - 48) : 0;
  const snippet = text.slice(start, start + 180).trim();
  const termRecords = queryHighlightTerms(query);
  const mapped = result.searchWords?.length ? mapQueryHighlights({
    documentId: result.provenance.documentId, pageNumber: result.provenance.pageNumber,
    itemId: result.provenance.itemId ?? result.id, words: result.searchWords,
  }, termRecords) : null;
  const typed = mapped?.highlights?.length ? mapped.highlights : (result.matchContext?.highlights ?? []);
  const legacyRects = result.matchContext?.matchRects ?? [];
  const fallback = typed.length || !termRecords.length ? [] : legacyRects.map((rect) => ({
    ...termRecords[0], coordinateSpace: "page-normalized", legacy: true,
    documentId: result.provenance.documentId, pageNumber: result.provenance.pageNumber,
    cropId: result.provenance.itemId ?? result.id, rect,
  }));
  const highlights = [...typed, ...fallback];
  const matchRects = highlights.map((highlight) => highlight.rect);
  return freezeResult({ ...result, matchContext: {
    snippet, terms: termRecords, highlights, matchRects,
    misses: mapped?.misses ?? (highlights.length ? [] : termRecords.map((term) => term.termId)),
  } });
}

export function createUnifiedLibraryProvider(input = {}) {
  return createProvider(input);
}

// Keep the same crop/source validators, yielding between small document batches
// so an arriving search index cannot freeze opening, closing or pointer input.
// 11-12 밤샘: 라이브러리 화면은 검색으로 찾은 PDF 문항이 바뀔 때마다 제공자를 다시 만든다 — 그때마다 수천 쪽의
// PDF 문항 목록을 처음부터 다시 정리해(글자 정리·쪽 아래 경계) 검색 한 번에 주 스레드가 0.3~0.4초 멈췄다.
// 같은 PDF 목록(색인 객체가 그대로이고 판 표시 revision이 같음 — 문서 배열은 매번 복사되어 옴)이면 앞서 만든 목록을 다시 쓴다.
const preparedPdfCache = new WeakMap();
// 백그라운드 탭에서 연속 0ms 타이머가 매번 1초로 늘어나는 것을 피한다.
function yieldToLibrary() {
  if (globalThis.scheduler?.yield) return globalThis.scheduler.yield();
  if (!globalThis.MessageChannel) return new Promise(resolve => setTimeout(resolve,0));
  return new Promise(resolve => {
    const {port1,port2} = new MessageChannel();
    port1.onmessage = () => { port1.close(); port2.close(); resolve(); };
    port2.postMessage(null);
  });
}
export async function createUnifiedLibraryProviderAsync(input = {}) {
  const cacheIndex = input.pdfSearchIndex && typeof input.pdfSearchIndex === 'object' ? input.pdfSearchIndex : null;
  const cached = cacheIndex ? preparedPdfCache.get(cacheIndex) : null;
  const cacheRevision = typeof input.revision === 'string' && input.revision ? input.revision : null;
  if (cached && cacheRevision && cached.revision === cacheRevision) return createProvider(input, cached.pdf);
  const documents = uniquePdfDocuments(input.pdfDocuments), index = input.pdfSearchIndex;
  const grouped = groupIndexEntries(index), pdf = { results: [], sources: [], files: [] };
  let sliceStart = performance.now();
  for (let i = 0; i < documents.length; i++) {
    const part = pdfResults([documents[i]],index,grouped);
    for (const key of ['results','sources','files']) pdf[key].push(...part[key]);
    if (performance.now()-sliceStart >= 6 && i < documents.length-1) {
      await yieldToLibrary();
      sliceStart = performance.now();
    }
  }
  if (cacheIndex && cacheRevision) preparedPdfCache.set(cacheIndex, { revision: cacheRevision, pdf });
  return createProvider(input,pdf);
}

function createProvider(input, preparedPdf) {
  const images = collectImageResults(input);
  let documents = uniquePdfDocuments(input.pdfDocuments);
  let searchIndex = input.pdfSearchIndex ?? { schemaVersion: "pdf-search-index-v1", entries: [] };
  let pdf = preparedPdf || pdfResults(documents, searchIndex);
  let revision = String(input.revision ?? input.catalogRevision ?? "catalog:0");
  const resolvedPdfResults = (Array.isArray(input.resolvedPdfResults) ? input.resolvedPdfResults : []).flatMap((resolved) => {
    const canonical = pdf.results.find((result) => result.id === resolved?.id && result.kind === "crop" && result.cropType === "question");
    const document = documents.find((value) => value.id === canonical?.provenance?.documentId);
    if (!canonical || !document) return [];
    const candidates = (resolved.variants?.figures ?? []).map((figure) => ({
      id: figure.id,
      label: figure.label,
      evidence: figure.evidence,
      source: {
        documentId: document.id,
        pageNumber: canonical.provenance.pageNumber,
        rect: figure.source?.rect,
        fullPageFallback: false,
      },
    }));
    const secured = securedPdfEntry(document, {
      pageNumber: canonical.provenance.pageNumber,
      source: canonical.provenance,
      words: canonical.searchWords,
      figureCandidates: candidates,
    });
    if (!secured) return [];
    return [freezeResult({
      ...canonical,
      variants: {
        ...canonical.variants,
        figures: secured.figureCandidates.map((candidate, index) => ({
          id: candidate.id ?? `${canonical.id}:figure:${index + 1}`,
          label: candidate.label ?? `이미지 ${index + 1}`,
          source: candidate.source,
        })),
      },
    })];
  });
  const materializers = input.materializers ?? {};

  function groupPdfResultsBySource() {
    const grouped = new Map();
    for (const result of pdf.results) {
      if (!grouped.has(result.sourceId)) grouped.set(result.sourceId, []);
      grouped.get(result.sourceId).push(result);
    }
    return grouped;
  }
  let pdfResultsBySource = groupPdfResultsBySource();

  async function loadPdfPage(file, pageNumber = 1, options = {}) {
    const document = documents.find((candidate) => candidate.id === file.documentId);
    const page = Number(pageNumber);
    if (!document || !Number.isInteger(page) || page < 1 || page > file.pageCount) {
      throw new RangeError("PDF preview page is outside the document");
    }
    const result = pdf.results.find((candidate) => candidate.kind === "page"
      && candidate.provenance.documentId === document.id
      && candidate.provenance.pageNumber === page);
    if (!result) throw new RangeError("PDF preview page is outside the document");
    const source = Object.freeze({ documentId: document.id, pageNumber: page, rect: Object.freeze([0, 0, 1, 1]), fullPageFallback: true });
    const prebuilt = await providedPagePreview(document, source, result, options);
    if (prebuilt) return prebuilt;
    if (typeof materializers.pdf !== "function") return Object.freeze({ file, result });
    const materialized = await materializers.pdf({ result, source, options: { ...options, preview: options.thumbnail !== true } });
    return Object.freeze({ ...materialized, result });
  }

  // 색인이 바뀔 때만 전체 목록을 합친다. 카드마다 수만 건을 다시 대조하지 않는다.
  let catalog, byId, byExam, workerCrops;
  // 문서 목록이 바뀌면 아래 분류도 함께 폐기한다. 선택하지 않은 시험의 본문은 읽지 않는다.
  function candidates(filters) {
    const all = allResults();
    if (!filters?.exams?.length) return all;
    if (!byExam) {
      byExam = new Map();
      for (const row of all) {
        const m = row.metadata ?? {};
        const key = examKey(examGroup(m),m.administration);
        if (!byExam.has(key)) byExam.set(key,[]);
        byExam.get(key).push(row);
      }
    }
    if (filters.exams.length === 1) return byExam.get(filters.exams[0]) ?? [];
    const out = [];
    for (const id of new Set(filters.exams)) {
      for (const row of byExam.get(id) ?? []) out.push(row);
    }
    return out;
  }
  function allResults() {
    if (!catalog) {
      byId = new Map([...images.results, ...pdf.results, ...resolvedPdfResults].map(item => [item.id,item]));
      catalog = [...byId.values()];
    }
    return catalog;
  }

  function withManualCrop(result) {
    if (result.kind !== "crop" || result.cropType !== "question" || typeof input.cropForResult !== "function") return result;
    const rect = input.cropForResult(result);
    const base = result.variants?.full?.source?.rect ?? result.provenance.rect;
    if (!Array.isArray(rect) || rect.length !== 4 || rect.every((value, index) => value === base[index])) return result;
    const source = { ...result.provenance, rect: [...rect], fullPageFallback: false };
    return freezeResult({ ...result, variants: { ...result.variants, manual: { label: "조정한 범위", source } } });
  }

  function search(options = {}) {
    const compact = parseCompactExamCode(options.query);
    const queryTokens = compact ? [] : tokens(options.query ?? "");
    const allowedSources = Array.isArray(options.sourceIds) ? new Set(options.sourceIds) : null;
    const allowedKinds = normalizedKinds(options.kinds);
    let found = candidates(options.filters).filter((result) =>
      (!allowedSources || allowedSources.has(result.sourceId))
      && (!allowedKinds || allowedKinds.has(result.kind))
      && matchesFilters(result, options.filters)
      && (allowedKinds || result.kind !== "page" || result.metadata.boundaryUncertain === true)
      && resultMatches(result, queryTokens, compact));
    if (!allowedKinds && compact?.itemNumber !== null && found.some((result) => result.kind === "crop")) {
      found = found.filter((result) => result.kind === "crop");
    }
    const scores = new Map(queryTokens.length ? found.map((result) => [result, examSearchScore(result, queryTokens)]) : []);
    found.sort((left, right) => {
      const exactLeft = compact && left.metadata.itemCode === compact.itemCode ? 1 : 0;
      const exactRight = compact && right.metadata.itemCode === compact.itemCode ? 1 : 0;
      return exactRight - exactLeft
        || (scores.get(right) ?? 0) - (scores.get(left) ?? 0)
        || compareExamResults(left, right)
        || ((left.metadata.itemNumber ?? Number.MAX_SAFE_INTEGER) - (right.metadata.itemNumber ?? Number.MAX_SAFE_INTEGER))
        || left.title.localeCompare(right.title, "ko");
    });
    return Object.freeze(found.slice(0, boundedLimit(options.limit)).map((result) => contextualized(withManualCrop(result), options.query ?? "")));
  }

  function normalizeWorkerEntries(entries) {
    const byDocument = new Map(documents.map((document) => [document.id, document]));
    return entries.flatMap((entry) => {
      const document = byDocument.get(entry.documentId);
      if (!document) return [];
      const metadata = deriveExamMetadata({ metadata: entry.metadata ?? document.metadata, source: document.source });
      if ((entry.itemId || Number.isInteger(entry.itemNumber)) && entry.source?.fullPageFallback !== true) {
        if (!workerCrops) {
          workerCrops = new Map();
          for (const hit of pdf.results) {
            if (hit.kind !== "crop") continue;
            const p = hit.provenance;
            const prefix = JSON.stringify([p.documentId,p.pageNumber]);
            if (p.itemId) workerCrops.set(prefix+"i"+p.itemId,hit);
            const numbered = prefix+"n"+hit.metadata.itemNumber;
            if (!workerCrops.has(numbered)) workerCrops.set(numbered,hit);
          }
        }
        const canonical = workerCrops.get(JSON.stringify([document.id,entry.pageNumber])+
          (entry.itemId ? "i"+entry.itemId : "n"+entry.itemNumber));
        if (canonical) return [freezeResult({
          ...canonical,
          matchText: String(entry.text ?? canonical.matchText ?? ""),
          matchContext: {
            snippet: String(entry.snippet ?? entry.text ?? canonical.matchContext?.snippet ?? "").trim(),
            matchRects: entry.matchRects ?? canonical.matchContext?.matchRects ?? [],
            terms: entry.terms ?? canonical.matchContext?.terms ?? [],
            highlights: entry.highlights ?? canonical.matchContext?.highlights ?? [],
            misses: entry.misses ?? canonical.matchContext?.misses ?? [],
          },
        })];
        const secured = securedPdfEntry(document, entry);
        if (!secured) return [];
        const question = pdfQuestionResult(document, secured, metadata);
        // 작업 스레드에서만 찾은 문항도 검증된 좌표로 미리보기와 삽입을 할 수 있게 한다.
        // 전체 목록은 바꾸지 않고, 색인 교체 시 byId와 함께 비운다.
        if (!byId) allResults();
        if (!byId.has(question.id)) byId.set(question.id, question);
        return [question];
      }
      const secured = securedPdfEntry(document, entry);
      if (!secured) return [];
      const page = pdfPageResult(document, entry.pageNumber, entry.text ?? "", metadata, new Set(), entry.words ?? []);
      return [freezeResult({ ...page, metadata: { ...page.metadata, boundaryUncertain: true } })];
    });
  }

  return Object.freeze({
    get revision() { return revision; },
    search,
    listPdfFiles(options = {}) {
      const compact = parseCompactExamCode(options.query);
      const allowedSources = Array.isArray(options.sourceIds) ? new Set(options.sourceIds) : null;
      const queryText = options.query ?? "";
      const queryTokens = compact ? [] : tokens(queryText);
      const found = pdf.files.filter((file) => {
        if (allowedSources && !allowedSources.has(file.sourceId)) return false;
        if (!matchesPdfInventoryFilters(file, options.filters)) return false;
        if (!String(queryText).trim()) return true;
        return resultMatches(file, queryTokens, compact) || (pdfResultsBySource.get(file.sourceId) ?? [])
          .some((result) => resultMatches(result, queryTokens, compact));
      });
      return Object.freeze(found.sort(compareExamResults).map((file) => Object.freeze({
        ...file,
        firstMatchingPage: 1,
        getPageGeometry: (pageNumber = 1) => pageGeometry(documents.find((document) => document.id === file.documentId), pageNumber),
        loadPreview: (pageNumber = 1, previewOptions = {}) => loadPdfPage(file, pageNumber, previewOptions),
      })));
    },
    async searchPdfFiles(options = {}) {
      if (options.signal?.aborted) throw new DOMException("PDF search was cancelled", "AbortError");
      const query = String(options.query ?? "").trim();
      if (!query) return this.listPdfFiles(options);
      if (typeof input.searchPdf !== "function") return Object.freeze([]);
      const filesByDocument = new Map(this.listPdfFiles({ ...options, query: "" }).map((file) => [file.documentId, file]));
      const allowedDocuments = documents.filter((document) => filesByDocument.has(document.id));
      const entries = [...(await input.searchPdf({
        query,
        documentIds: allowedDocuments.map((document) => document.id),
        filters: {},
        limit: null,
        requestId: options.requestId,
        signal: options.signal,
      }))];
      const queryTokens = tokens(query);
      const matchedPages = new Set(entries.map((entry) => `${entry.documentId}\0${entry.pageNumber}`));
      for (const document of allowedDocuments) {
        for (const page of document.pages ?? []) {
          const key = `${document.id}\0${page.pageNumber}`;
          if (matchedPages.has(key) || !pageMatches(page, queryTokens)) continue;
          const mapped = mapQueryHighlights({ ...page, documentId: document.id }, query);
          const pageText = String(page.text ?? "");
          const firstMatch = queryTokens.reduce((offset, token) => {
            const found = pageTextForms(page)[0].indexOf(token);
            return found < 0 ? offset : Math.min(offset, found);
          }, Number.POSITIVE_INFINITY);
          const snippetStart = Number.isFinite(firstMatch) ? Math.max(0, firstMatch - 48) : 0;
          entries.push(Object.freeze({
            documentId: document.id,
            pageNumber: page.pageNumber,
            snippet: pageText.slice(snippetStart, snippetStart + 160).trim(),
            terms: mapped.terms,
            highlights: mapped.highlights,
            misses: mapped.misses,
          }));
          matchedPages.add(key);
        }
      }
      if (options.signal?.aborted) throw new DOMException("PDF search was cancelled", "AbortError");
      const matchesByDocument = new Map();
      for (const entry of entries ?? []) {
        if (!filesByDocument.has(entry.documentId)) continue;
        let pages = matchesByDocument.get(entry.documentId);
        if (!pages) {
          pages = new Map();
          matchesByDocument.set(entry.documentId, pages);
        }
        const current = pages.get(entry.pageNumber);
        const source = Object.freeze({ documentId: entry.documentId, pageNumber: entry.pageNumber, rect: Object.freeze([0, 0, 1, 1]), fullPageFallback: true });
        if (!current) {
          pages.set(entry.pageNumber, {
            pageNumber: entry.pageNumber, source, snippet: String(entry.snippet ?? ""),
            terms: [...(entry.terms ?? [])], highlights: [...(entry.highlights ?? [])], misses: [...(entry.misses ?? [])],
          });
          continue;
        }
        for (const term of entry.terms ?? []) {
          if (!current.terms.some((candidate) => (candidate.termId ?? candidate.term) === (term.termId ?? term.term))) current.terms.push(term);
        }
        for (const highlight of entry.highlights ?? []) {
          const key = JSON.stringify([highlight.termId ?? highlight.term, highlight.rect]);
          if (!current.highlights.some((candidate) => JSON.stringify([candidate.termId ?? candidate.term, candidate.rect]) === key)) current.highlights.push(highlight);
        }
        for (const miss of entry.misses ?? []) if (!current.misses.includes(miss)) current.misses.push(miss);
      }
      const found = [...matchesByDocument].map(([documentId, pages]) => {
        const matches = [...pages.values()].sort((left, right) => left.pageNumber - right.pageNumber).map((match) => Object.freeze({
          ...match,
          terms: Object.freeze(match.terms), highlights: Object.freeze(match.highlights), misses: Object.freeze(match.misses),
        }));
        const file = filesByDocument.get(documentId);
        const first = matches[0];
        return Object.freeze({
          ...file,
          metadata: Object.freeze({ ...file.metadata, pageNumber: first.pageNumber }),
          preview: Object.freeze({ source: first.source }),
          provenance: Object.freeze({ ...file.provenance, ...first.source }),
          revision,
          requestId: options.requestId ?? null,
          firstMatchingPage: first.pageNumber,
          matches: Object.freeze(matches),
          getPageGeometry: (pageNumber = matches[0].pageNumber) => pageGeometry(documents.find((document) => document.id === file.documentId), pageNumber),
          loadPreview: (pageNumber = matches[0].pageNumber, previewOptions = {}) => loadPdfPage(file, pageNumber, previewOptions),
        });
      });
      // The worker searches body text; preserve visible titles and canonical
      // local matches without inventing highlights on the PDF page.
      const filenameMatches = this.listPdfFiles(options).filter(file =>
        !matchesByDocument.has(file.documentId));
      return Object.freeze([...found, ...filenameMatches].slice(0, boundedLimit(options.limit)));
    },
    listPdfPages(options = {}) {
      const compact = parseCompactExamCode(options.query);
      const queryTokens = compact ? [] : tokens(options.query ?? "");
      const allowedSources = Array.isArray(options.sourceIds) ? new Set(options.sourceIds) : null;
      const found = pdf.results.filter((result) => result.kind === "page"
        && (!allowedSources || allowedSources.has(result.sourceId))
        && (!options.sourceId || result.sourceId === options.sourceId)
        && matchesFilters(result, options.filters)
        && resultMatches(result, queryTokens, compact))
        .map((result) => contextualized(result, options.query ?? ""));
      const limit = Number.isInteger(options.limit) && options.limit > 0 ? boundedLimit(options.limit) : found.length;
      return Object.freeze(found.sort(compareExamResults).slice(0, limit));
    },
    // 11-05: 왼쪽 「조건」 칸의 개수 — 지금 검색어·검색 위치에서 걸리는 문항 수. 각 조건 묶음은 자기 조건만 빼고 센다
    // (과목을 바꾸면 다른 과목 수가 0이 되지 않게). 결과 목록을 만들지 않고 세기만 한다.
    facetCounts(options = {}) {
      const compact = parseCompactExamCode(options.query);
      const queryTokens = compact ? [] : tokens(options.query ?? "");
      const allowedSources = Array.isArray(options.sourceIds) ? new Set(options.sourceIds) : null;
      const filters = options.filters ?? {};
      const base = candidates(options.scoped ? filters : null);
      // Each omission is shared by the entire scan, not allocated per result.
      const subjectFilters = { ...filters, subjects: [], parts: [], unit: null };
      const partFilters = { ...filters, parts: [] };
      const yearFilters = { ...filters, startYear: null, endYear: null };
      const examFilters = { ...filters, exam: "", exams: [] };
      const shapeFilters = { ...filters, shapes: [] };
      const subjects = {}, parts = {}, years = {}, exams = { kice: 0, hak: 0, imyong: 0 }, shapes = { figure: 0, table: 0, bogi: 0 };
      let total = 0;
      for (const result of base) {
        if (result.kind !== "crop" || (allowedSources && !allowedSources.has(result.sourceId))
          || !resultMatches(result, queryTokens, compact)) continue;
        const metadata = result.metadata ?? {}, tags = examTagsOf(result);
        if (matchesFilters(result, subjectFilters)) subjects[metadata.subject] = (subjects[metadata.subject] ?? 0) + 1;
        if (tags && matchesFilters(result, partFilters)) for (const part of tags.parts) { const key = `${metadata.subject}|${part}`; parts[key] = (parts[key] ?? 0) + 1; }
        if (Number.isInteger(metadata.academicYear) && matchesFilters(result, yearFilters)) years[metadata.academicYear] = (years[metadata.academicYear] ?? 0) + 1;
        if (metadata.administration && matchesFilters(result, examFilters)) {
          const group = examGroup(metadata);
          exams[group] = (exams[group] ?? 0) + 1;
        }
        if (tags && matchesFilters(result, shapeFilters)) { if (tags.figure) shapes.figure += 1; if (tags.table) shapes.table += 1; if (tags.bogi) shapes.bogi += 1; }
        if (matchesFilters(result, filters)) total += 1;
      }
      return Object.freeze({ total, subjects, parts, years, exams, shapes });
    },
    getExamCatalog() { return filterCatalog(pdf.files, examGroup, SUBJECT_LABELS); },
    getExamFilterOptions() {
      const metadata = allResults().filter((result) => result.kind === "crop").map((result) => result.metadata ?? {});
      return Object.freeze({
        subjects: Object.freeze([...new Set(metadata.map((item) => item.subject).filter((value) => SUBJECT_LABELS[value]))].sort()),
        academicYears: Object.freeze([...new Set(metadata.map((item) => item.academicYear).filter((value) => Number.isInteger(value) && value >= 2000 && value <= 2099))].sort((a, b) => b - a)),
        administrations: Object.freeze([...new Set(metadata.map((item) => item.administration).filter((value) => ADMINISTRATION_LABELS[value]))].sort()),
      });
    },
    // 11-29: 첫 검색어 전에 결과마다 검색용 글(NFKC 정리)을 만들어 둔다 — 한 번에 하면 화면 스레드가 0.25초 멈춰서, 잘게 나눠 양보한다.
    async warmSearch(options = {}) {
      const allowedSources = Array.isArray(options.sourceIds) ? new Set(options.sourceIds) : null;
      const all = candidates(options.filters);
      const probe = ["\u0000"];
      let sliceStart = performance.now();
      for (let i = 0; i < all.length; i++) {
        if (options.signal?.aborted) return false;
        const result = all[i];
        if (!allowedSources || allowedSources.has(result.sourceId)) { resultMatches(result, probe, null); scoreTexts(result); }
        if (performance.now() - sliceStart >= 6 && i < all.length - 1) {
          await yieldToLibrary();
          sliceStart = performance.now();
        }
      }
      return true;
    },
    async searchAsync(options = {}) {
      const local = search(options);
      const allowedSources = Array.isArray(options.sourceIds) ? new Set(options.sourceIds) : null;
      const allowedKinds = normalizedKinds(options.kinds);
      if (!String(options.query ?? "").trim() || typeof input.searchPdf !== "function" || parseCompactExamCode(options.query)
        || (allowedKinds && !allowedKinds.has("crop") && !allowedKinds.has("page"))) return local;
      const fileFilters = {...options.filters, unit:null};
      const documentIds = documents.filter((document) => (!allowedSources || allowedSources.has(pdfSourceId(document)))
        && matchesFilters({ metadata: deriveExamMetadata({ metadata: document.metadata, source: document.source }) }, fileFilters)).map((document) => document.id);
      if (!documentIds.length) return local;
      const workerEntries = await input.searchPdf({
        query: options.query ?? "", documentIds,
        filters: {}, limit: boundedLimit(options.limit),
      });
      if (!workerEntries?.length) return local;
      const merged = dedupeResults([...normalizeWorkerEntries(workerEntries ?? []), ...local]).filter((result) =>
        (!allowedSources || allowedSources.has(result.sourceId))
        && (!allowedKinds || allowedKinds.has(result.kind))
        && matchesFilters(result, options.filters)
        && (allowedKinds || result.kind !== "page" || result.metadata.boundaryUncertain === true));
      const queryTokens = tokens(options.query ?? "");
      if (queryTokens.length) {
        const order = new Map(merged.map((result, index) => [result, index]));
        const scores = new Map(merged.map((result) => [result, examSearchScore(result, queryTokens)]));
        merged.sort((left, right) => (scores.get(right) - scores.get(left)) || (order.get(left) - order.get(right)));
      }
      return Object.freeze(merged.slice(0, boundedLimit(options.limit)).map((result) => contextualized(withManualCrop(result), options.query ?? "")));
    },
    replacePdfCatalog(next = {}) {
      documents = uniquePdfDocuments(next.documents);
      searchIndex = next.searchIndex ?? { schemaVersion: "pdf-search-index-v1", entries: [] };
      revision = String(next.revision ?? next.catalogRevision ?? revision);
      pdf = pdfResults(documents, searchIndex);
      catalog = byId = byExam = workerCrops = null;
      pdfResultsBySource = groupPdfResultsBySource();
    },
    getSources() {
      return createHierarchicalSourceNodes([...images.sources, ...pdf.sources]);
    },
    async materialize(result, options = {}) {
      if (!result || !RESULT_KINDS.has(result.kind)) throw new TypeError("Unknown library result");
      if (result.provenance.provider === "pdf") {
        if (typeof materializers.pdf !== "function") throw new TypeError("PDF materializer is unavailable");
        if (!byId) allResults();
        const canonical = byId.get(result.id);
        if (canonical?.provenance.provider !== "pdf") throw new TypeError("PDF result provenance is unavailable");
        const representation = options.representation ?? "full";
        const doc = documents.find(document => document.id === canonical.provenance.documentId);
        if (result.scienceGallery && representation.startsWith("figure:") && !options.original) {
          const key = scienceKey(canonical);
          if (!key || key !== result.scienceGallery) throw new TypeError("도판의 원본 문항이 다릅니다.");
          const dataUrl = (await scienceImages(key))[Number(representation.slice(7))];
          if (!dataUrl) throw new Error("분리된 도판이 없습니다.");
          return {result, dataUrl, source:canonical.provenance};
        }
        const reference = doc?.metadata?.referenceExam;
        if (reference && (!options.thumbnail || !doc.metadata.advanced) && !options.original && (!options.thumbnail || options.query || canonical.reading?.repaired)
          && (canonical.reading || options.query) && !representation.startsWith("figure:") && !["image","manual"].includes(representation)) {
          let parts = canonical.reading ? readingParts(canonical,representation) : [canonical.provenance];
          const {renderReading,matchedThumbnailPart} = await import("./reading-render.js?v=1.7.0-four-session-integration");
          const words = () => pageWords(doc.source.sha256,doc.metadata.advanced);
          if (options.thumbnail && canonical.reading) {
            const match = options.query && matchedThumbnailPart(parts,await words(),options.query,doc.pages);
            if (!match && !canonical.reading.repaired) return providedPagePreview(doc,canonical.provenance,result,options);
            parts = [match || canonical.variants.full.source];
          }
          return renderReading({result,parts,options,query:options.query || "",words,
            render(part) {
              const source = ownedCropSource(doc,part.pageNumber,part);
              if (!source) throw new TypeError("원문 영역이 문서 범위를 벗어났습니다.");
              return materializers.pdf({result:{...result,provenance:{...canonical.provenance,...source}},source,options});
            }});
        }
        let source = result.variants?.[representation]?.source ?? result.provenance;
        let canonicalSource = canonical.variants?.[representation]?.source ?? canonical.provenance;
        const manual = representation === "manual" && result.variants?.manual?.source;
        if (representation.startsWith("figure:")) {
          const index = Number(representation.slice("figure:".length));
          source = result.variants?.figures?.[index]?.source ?? source;
          canonicalSource = canonical.variants?.figures?.[index]?.source ?? canonicalSource;
        }
        const securedSource = ownedCropSource(
          documents.find((document) => document.id === canonical.provenance.documentId),
          canonical.reading && representation.startsWith("figure:") ? canonicalSource.pageNumber : canonical.provenance.pageNumber,
          source,
        );
        const canonicalRect = canonicalSource?.rect ?? [];
        if (!securedSource || (!manual && (canonicalSource?.documentId !== securedSource.documentId
          || canonicalSource?.pageNumber !== securedSource.pageNumber
          || (canonicalSource?.fullPageFallback === true) !== securedSource.fullPageFallback
          || canonicalRect.length !== securedSource.rect.length
          || canonicalRect.some((value, index) => value !== securedSource.rect[index])))) {
          throw new TypeError("PDF materialization source does not match result provenance");
        }
        const materializerResult = source === result.provenance ? result : Object.freeze({
          ...result,
          provenance: Object.freeze({ ...result.provenance, ...securedSource }),
        });
        if (options.thumbnail && (representation.startsWith("figure:") || manual)) {
          return materializers.pdf({result:materializerResult,source:securedSource,options});
        }
        if (options.preview === true && Number.isFinite(options.previewPixelWidth) && options.previewPixelWidth > 0) {
          try {
            return await materializers.pdf({ result: materializerResult, source: securedSource, options });
          } catch (error) {
            if (error?.name === "AbortError") throw error;
            const fallback = await providedPagePreview(documents.find(document => document.id === securedSource.documentId), securedSource, materializerResult, options);
            if (fallback) return fallback;
            throw error;
          }
        }
        if (options.thumbnail === true || options.preview === true) {
          const prebuilt = await providedPagePreview(documents.find(document => document.id === securedSource.documentId), securedSource, materializerResult, options);
          if (prebuilt) return prebuilt;
        }
        return materializers.pdf({ result: materializerResult, source: securedSource, options });
      }
      const item = images.items.get(result.id);
      const materializer = materializers[result.provenance.provider === "parts" ? "part" : "importedImage"];
      if (typeof materializer === "function") return materializer({ result, item, options });
      const bytes = item?.bytes instanceof Uint8Array ? item.bytes : item?.data instanceof Uint8Array ? item.data : null;
      if (bytes) return { bytes: bytes.slice(), mimeType: item.mimeType ?? null, result };
      return { result, item, url: result.preview.url };
    },
  });
}
