// 목록 계산은 화면·선택 상태를 바꾸지 않는다. 뒤늦게 끝난 검색은 호출부에서 먼저 거른다.
import { compareExamResults } from "./library/provider.js?v=1.7.0-four-session-integration";

const sections = [
  ["question", "문항", 6],
  ["pdf", "PDF 쪽", 3],
  ["image", "이미지", 6],
];

function compareRecent(left, right) {
  const a = left.metadata?.academicYear, b = right.metadata?.academicYear;
  if (!Number.isInteger(a) || !Number.isInteger(b)) return Number(Number.isInteger(b)) - Number(Number.isInteger(a));
  return compareExamResults(left, right);
}

function pdfPage(file, pageNumber, match) {
  return {
    ...file,
    id: (file.id || 'pdf:' + file.documentId) + ':page:' + pageNumber,
    firstMatchingPage: pageNumber,
    matches: match ? [match] : [],
    metadata: { ...file.metadata, pageNumber },
    preview: match?.source ? { source: match.source } : file.preview,
    provenance: { ...file.provenance, ...(match?.source ?? {}), pageNumber },
    subtitle: file.title + ' · ' + pageNumber + '쪽',
  };
}

export function pdfResultsForDisplay(files, mode = "file", matchesOnly = false) {
  if (mode !== "page") return files;
  return files.flatMap(file => {
    const byPage = new Map();
    for (const match of file.matches ?? []) {
      if (!byPage.has(match.pageNumber)) byPage.set(match.pageNumber, match);
    }
    if (matchesOnly && byPage.size) return Array.from(byPage, ([number, match]) => pdfPage(file, number, match));
    return Array.from({ length: Math.max(1, Number(file.pageCount) || 1) },
      (_, i) => pdfPage(file, i + 1, byPage.get(i + 1)));
  });
}

function pdfRow(file) {
  return {
    ...file, id: file.id || 'pdf:' + file.documentId, kind: 'pdf', sourceLabel: file.subtitle || 'PDF',
    provenance: { ...file.provenance, provider: 'pdf', documentId: file.documentId,
      pageNumber: file.firstMatchingPage || file.provenance?.pageNumber || 1 },
  };
}

// 별표 하나를 열기 위해 모든 자료의 모든 쪽을 만들지 않는다.
export function bookmarkResults(marks, regular, files) {
  const wanted = new Set(marks.map(mark => mark.resultId));
  const pool = new Map();
  for (const item of regular) if (wanted.has(item.id)) pool.set(item.id, item);
  const documents = new Map();
  for (const file of files) {
    const id = file.id || 'pdf:' + file.documentId;
    documents.set(id, file);
    if (wanted.has(id)) pool.set(id, pdfRow(file));
  }
  for (const id of wanted) {
    const parts = /^(.+):page:([1-9]\d*)$/u.exec(id);
    if (!parts) continue;
    const file = documents.get(parts[1]), number = Number(parts[2]);
    if (!file || number > Math.max(1, Number(file.pageCount) || 1)) continue;
    const page = pdfPage(pdfRow(file), number, file.matches?.find(match => match.pageNumber === number));
    pool.set(id, { ...page, title: page.subtitle || page.title });
  }
  return { results: Array.from(wanted, id => pool.get(id)).filter(Boolean), pool };
}

export function searchResults({ regular, files, queryText, pageDisplayActive, previous, group }) {
  const pdf = pageDisplayActive ? pdfResultsForDisplay(files, 'page', Boolean(queryText)) : files;
  const rows = [...regular, ...pdf.map(pdfRow)];
  if (previous) {
    const positions = new Map(previous.map((row, i) => [row.id, i]));
    rows.sort((a, b) => (positions.get(a.id) ?? previous.length) - (positions.get(b.id) ?? previous.length));
  } else if (!queryText) rows.sort(compareRecent);

  const totals = { question: 0, pdf: 0, image: 0 };
  const samples = { question: [], pdf: [], image: [] };
  const limits = Object.fromEntries(sections.map(([type, , limit]) => [type, limit]));
  for (const row of rows) {
    const type = row.kind === 'crop' ? 'question' : row.kind === 'page' ? 'pdf' : row.kind;
    if (!Object.hasOwn(totals, type)) continue;
    totals[type] += row.kind === 'pdf' && !pageDisplayActive
      ? Math.max(1, queryText ? (row.matches?.length ?? 1) : (row.pageCount ?? 1)) : 1;
    if (group && !previous && samples[type].length <= limits[type]) samples[type].push(row);
  }
  if (Object.values(samples).filter(items => items.length).length <= 1) return { results: rows, totals, resultSections: null };
  const results = [], resultSections = new Map();
  for (const [type, label, limit] of sections) {
    const items = samples[type];
    if (!items.length) continue;
    resultSections.set(results.length, { type, label, total: totals[type], more: items.length > limit });
    results.push(...items.slice(0, limit));
  }
  return { results, totals, resultSections };
}

export const LIBRARY_TYPES = Object.freeze(["question", "image", "pdf"]);
const DEFAULT_KINDS = Object.freeze(["crop", "image", "page"]);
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

export function descendantLeafIds(sourceId, sources, nodes = indexLibrarySources(sources).nodes) {
  const ids = [];
  const visit = (node) => {
    if (!node) return;
    if (!node.children.length && node.kind !== "group" && node.kind !== "category" && node.kind !== "folder") ids.push(node.id);
    else node.children.forEach(visit);
  };
  visit(nodes.get(sourceId));
  return ids;
}

export function sourceSelection(sourceId, sources, enabled, nodes) {
  const leafIds = descendantLeafIds(sourceId, sources, nodes);
  if (!leafIds.length) return { checked: enabled.has(sourceId), indeterminate: false };
  const selected = leafIds.filter((id) => enabled.has(id)).length;
  return { checked: selected === leafIds.length, indeterminate: selected > 0 && selected < leafIds.length };
}
