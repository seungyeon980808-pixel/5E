import { buildSearchIndex, searchIndex, warmSearchIndex } from "./search.js?v=1.7.0-four-session-integration";
import { createCropSource } from "./contract.js?v=1.7.0-four-session-integration";

const MAX_PREBUILT_ENTRIES = 100_000;
const MAX_ENTRY_TEXT = 500_000;
const MAX_PREBUILT_TEXT = 64_000_000;

function boundedText(value, field, maximum = MAX_ENTRY_TEXT) {
  if (typeof value !== "string" || value.length > maximum) throw new TypeError(`${field} is invalid`);
  return value;
}

function ownedSource(entry, source, field, pageCounts) {
  let parsed;
  try {
    parsed = createCropSource(source);
  } catch {
    throw new TypeError(`${field} is invalid`);
  }
  if (parsed.documentId !== entry.documentId || parsed.pageNumber !== entry.pageNumber) {
    throw new TypeError(`${field} does not belong to its entry document and page`);
  }
  const pageCount = pageCounts.get(entry.documentId);
  if (!Number.isInteger(pageCount) || parsed.pageNumber > pageCount) {
    throw new TypeError(`${field} is outside its document page bounds`);
  }
  return parsed;
}

function securedEntry(entry, prefix, pageCounts) {
  const source = ownedSource(entry, entry.source, `${prefix}.source`, pageCounts);
  const contentSource = entry.contentSource === undefined
    ? undefined : ownedSource(entry, entry.contentSource, `${prefix}.contentSource`, pageCounts);
  if (!Array.isArray(entry.figureCandidates ?? [])) throw new TypeError(`${prefix}.figureCandidates is invalid`);
  const figureCandidates = (entry.figureCandidates ?? []).map((candidate, index) => {
    const candidatePrefix = `${prefix}.figureCandidates[${index}]`;
    if ((candidate?.documentId !== undefined && candidate.documentId !== entry.documentId)
      || (candidate?.pageNumber !== undefined && candidate.pageNumber !== entry.pageNumber)) {
      throw new TypeError(`${candidatePrefix}.source does not belong to its entry document and page`);
    }
    return Object.freeze({
      ...candidate,
      documentId: entry.documentId,
      pageNumber: entry.pageNumber,
      source: ownedSource(entry, candidate?.source, `${candidatePrefix}.source`, pageCounts),
    });
  });
  return Object.freeze({
    ...entry,
    source,
    ...(contentSource ? { contentSource } : {}),
    ...(figureCandidates.length ? { figureCandidates: Object.freeze(figureCandidates) } : { figureCandidates: Object.freeze([]) }),
  });
}

function descriptorPageCounts(descriptors, prefix) {
  if (!Array.isArray(descriptors) || descriptors.length > MAX_PREBUILT_ENTRIES) {
    throw new TypeError(`${prefix}.documents is invalid`);
  }
  const pageCounts = new Map();
  for (let index = 0; index < descriptors.length; index += 1) {
    const descriptor = descriptors[index];
    const documentId = boundedText(descriptor?.id, `${prefix}.documents[${index}].id`, 512);
    if (!Number.isInteger(descriptor?.pageCount) || descriptor.pageCount < 1) {
      throw new TypeError(`${prefix}.documents[${index}].pageCount is invalid`);
    }
    if (pageCounts.has(documentId)) throw new TypeError(`${prefix}.documents contains a duplicate id`);
    pageCounts.set(documentId, descriptor.pageCount);
  }
  return pageCounts;
}

function prebuiltEntries(input, pageCounts) {
  if (!input || input.schemaVersion !== "pdf-search-index-v1" || !Array.isArray(input.entries) || input.entries.length > MAX_PREBUILT_ENTRIES) {
    throw new TypeError("Prebuilt PDF search index is invalid");
  }
  let textSize = 0;
  return input.entries.map((entry, index) => {
    const prefix = `index.entries[${index}]`;
    const documentId = boundedText(entry?.documentId, `${prefix}.documentId`, 512);
    if (!pageCounts.has(documentId)) throw new TypeError(`${prefix}.documentId is outside its catalog`);
    const text = boundedText(entry.text, `${prefix}.text`);
    const normalized = boundedText(entry.normalized, `${prefix}.normalized`);
    textSize += text.length + normalized.length;
    if (textSize > MAX_PREBUILT_TEXT) throw new TypeError("Prebuilt PDF search index text budget exceeded");
    const compactWords = entry.compactWords ?? [];
    if (!Array.isArray(compactWords) || compactWords.length > 20_000) throw new TypeError(`${prefix}.compactWords is invalid`);
    const directWords = entry.words ?? [];
    if (!Array.isArray(directWords)) throw new TypeError(`${prefix}.words is invalid`);
    const words = directWords.length ? directWords : compactWords.map((word, wordIndex) => {
      if (!Array.isArray(word) || word.length !== 5 || typeof word[0] !== "string" || word[0].length > 1000 || !word.slice(1).every(Number.isFinite)) {
        throw new TypeError(`${prefix}.compactWords[${wordIndex}] is invalid`);
      }
      const rect = word.slice(1);
      if (rect[0] < 0 || rect[1] < 0 || rect[2] <= 0 || rect[3] <= 0 || rect[0] + rect[2] > 1.001 || rect[1] + rect[3] > 1.001) {
        throw new TypeError(`${prefix}.compactWords[${wordIndex}] is outside the page`);
      }
      return { text: word[0], rect };
    });
    if (!Array.isArray(words) || words.length > 20_000) throw new TypeError(`${prefix}.words is invalid`);
    for (let wordIndex = 0; wordIndex < words.length; wordIndex += 1) {
      const word = words[wordIndex];
      if (typeof word?.text !== "string" || word.text.length > 1000 || !Array.isArray(word.rect) || word.rect.length !== 4 || !word.rect.every(Number.isFinite)) {
        throw new TypeError(`${prefix}.words[${wordIndex}] is invalid`);
      }
    }
    const { compactWords: _compactWords, ...rest } = entry;
    return securedEntry({ ...rest, documentId, text, normalized, words }, prefix, pageCounts);
  });
}

export function createSearchWorkerController() {
  // 11-08: 미리 만든 색인(수천 쪽)은 열쇠(key)마다 한 번만 검사·변환해 두고, 다음 교체 때는 열쇠만 받아 다시 쓴다.
  const prebuiltCache = new Map();
  const documents = new Map();
  const pageCounts = new Map();
  let index = buildSearchIndex([]);
  return Object.freeze({
    handle(message) {
      switch (message.type) {
        case "replace": {
          documents.clear();
          pageCounts.clear();
          for (const document of message.documents ?? []) {
            documents.set(document.id, document);
            if (!Number.isInteger(document.pageCount) || document.pageCount < 1) throw new TypeError("document.pageCount is invalid");
            pageCounts.set(document.id, document.pageCount);
          }
          const entries = [...buildSearchIndex(documents.values()).entries]
            .map((entry, index) => securedEntry(entry, `documents.entries[${index}]`, pageCounts));
          const usedKeys = new Set();
          for (let sourceIndex = 0; sourceIndex < (message.prebuilt ?? []).length; sourceIndex += 1) {
            const source = message.prebuilt[sourceIndex];
            const key = typeof source?.key === "string" ? source.key : null;
            let cached = key ? prebuiltCache.get(key) : null;
            if (!cached) {
              if (!source?.index) {
                const error = new TypeError("PREBUILT_MISSING");
                error.code = "PREBUILT_MISSING";
                throw error;
              }
              const sourcePageCounts = descriptorPageCounts(source.documents, `prebuilt[${sourceIndex}]`);
              cached = { pageCounts: sourcePageCounts, entries: prebuiltEntries(source.index, sourcePageCounts) };
              if (key) prebuiltCache.set(key, cached);
            }
            if (key) usedKeys.add(key);
            for (const [documentId, pageCount] of cached.pageCounts) {
              if (pageCounts.has(documentId) && pageCounts.get(documentId) !== pageCount) {
                throw new TypeError(`prebuilt[${sourceIndex}].documents conflicts with its catalog`);
              }
              pageCounts.set(documentId, pageCount);
            }
            // 큰 색인을 함수 인수로 펼치면 브라우저 작업 스레드의 호출 한도를 넘는다.
            for (const entry of cached.entries) entries.push(entry);
          }
          // 11-12 밤샘: 화면이 두 문서 묶음으로 번갈아 검색하면, 안 쓰는 색인을 바로 지워 매번 33MB를 다시 받았다.
          // 방금 쓴 것을 맨 뒤로 옮기고 최근 3개까지만 둔다(없으면 화면이 PREBUILT_MISSING을 받고 통째로 다시 보냄).
          for (const key of usedKeys) { const value = prebuiltCache.get(key); if (value) { prebuiltCache.delete(key); prebuiltCache.set(key, value); } }
          while (prebuiltCache.size > Math.max(3, usedKeys.size)) prebuiltCache.delete(prebuiltCache.keys().next().value);
          index = Object.freeze({ schemaVersion: "pdf-search-index-v1", entries: Object.freeze(entries) });
          warmSearchIndex(index);
          return { count: documents.size, entries: entries.length };
        }
        case "upsert": documents.set(message.document.id, message.document); break;
        case "remove": documents.delete(message.documentId); break;
        case "search": return Object.freeze(searchIndex(index, message.options)
          .map((entry, entryIndex) => securedEntry(entry, `results[${entryIndex}]`, pageCounts)));
        default: throw new TypeError(`Unsupported search worker message: ${message.type}`);
      }
      pageCounts.clear();
      for (const document of documents.values()) {
        if (!Number.isInteger(document.pageCount) || document.pageCount < 1) throw new TypeError("document.pageCount is invalid");
        pageCounts.set(document.id, document.pageCount);
      }
      index = Object.freeze({
        schemaVersion: "pdf-search-index-v1",
        entries: Object.freeze(buildSearchIndex(documents.values()).entries
          .map((entry, index) => securedEntry(entry, `documents.entries[${index}]`, pageCounts))),
      });
      return { count: documents.size };
    },
  });
}

// 일꾼(worker) 안에서만 메시지를 받는다 — 설치형(file://)은 같은 모듈을 화면 쪽에서 직접 불러 쓰므로 창 메시지를 가로채면 안 된다(11-04).
if (typeof WorkerGlobalScope !== "undefined" && typeof self !== "undefined" && self instanceof WorkerGlobalScope) {
  const controller = createSearchWorkerController();
  self.addEventListener("message", (event) => {
    const id = event.data?.id;
    try {
      self.postMessage({ id, ok: true, result: controller.handle(event.data) });
    } catch (error) {
      self.postMessage({ id, ok: false, error: { code: error?.code || "PDF_SEARCH_ERROR", message: error instanceof Error ? error.message : String(error) } });
    }
  });
}
