import { createDocumentRecord } from "./contract.js?v=1.7.0-four-session-integration";

// 12-05 사용자 결정(저작권): 교과서 PDF는 기본 제공 자료실에서 뺀다. 공개 묶음 목록에 남아 있어도 앱에는 보이지 않게 한다.
export const WITHHELD_PACK_PATH = /(^|\/)교과서\//u;
export function isWithheldPackDocument(document) {
  return WITHHELD_PACK_PATH.test(String(document?.source?.locator || ""));
}

function namespaced(packId, id) {
  return `${packId}::${id}`;
}

function cropSource(packId, source) {
  return source ? { ...source, documentId: namespaced(packId, source.documentId) } : source;
}

function candidate(packId, value) {
  return {
    ...value,
    id: namespaced(packId, value.id),
    documentId: namespaced(packId, value.documentId),
    itemId: namespaced(packId, value.itemId),
    source: cropSource(packId, value.source),
  };
}

export function materializePackDocument(packId, catalog, document, sourceSha256) {
  const rawId = document.id;
  const parsed = createDocumentRecord({
    ...document,
    id: namespaced(packId, rawId),
    source: { ...document.source, ...(sourceSha256 ? { sha256: sourceSha256 } : {}) },
    pages: (document.pages ?? []).map((page) => ({
      ...page,
      documentId: namespaced(packId, page.documentId),
      items: (page.items ?? []).map((item) => ({
        ...item,
        id: namespaced(packId, item.id),
        documentId: namespaced(packId, item.documentId),
        source: cropSource(packId, item.source),
      })),
    })),
  });
  const metadata = catalog.documentMetadata?.[rawId];
  return Object.freeze({
    ...parsed,
    packId,
    ...(metadata && typeof metadata === "object" && !Array.isArray(metadata) ? { metadata: Object.freeze({ ...metadata }) } : {}),
  });
}

export function materializePackSearchEntry(packId, entry) {
  return Object.freeze({
    ...entry,
    packId,
    documentId: namespaced(packId, entry.documentId),
    itemId: entry.itemId ? namespaced(packId, entry.itemId) : null,
    source: cropSource(packId, entry.source),
    figureCandidates: Object.freeze((entry.figureCandidates ?? []).map((value) => Object.freeze(candidate(packId, value)))),
  });
}
