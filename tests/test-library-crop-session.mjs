import assert from "node:assert/strict";
import test from "node:test";

import { cropSessionIsCurrent, pdfResultsForDisplay, cropContentBoundsForResult, shouldHandleLibrarySpace } from "../js/unified-library-ui.js";

const page = (pageNumber) => ({
  id: "audit-document",
  kind: "pdf",
  provenance: { documentId: "audit-document", pageNumber, provider: "pdf" },
});

test("keeps a crop session bound to its requested PDF page", () => {
  const target = page(2);
  const session = {
    resultId: target.id,
    documentId: target.provenance.documentId,
    pageNumber: 2,
    resultIdentity: JSON.stringify([target.id, "audit-document", 2, null, null, null, null]),
  };
  assert.equal(cropSessionIsCurrent(session, target), true);
  assert.equal(cropSessionIsCurrent(session, page(1)), false);
});

test("file display retains the original PDF result", () => {
  const file = { id: "book", kind: "pdf", pageCount: 3 };
  assert.deepEqual(pdfResultsForDisplay([file], "file"), [file]);
});

test("page display includes adjacent PDF pages so scrolling can select and crop them", () => {
  const file = {
    id: "book", kind: "pdf", title: "Book", pageCount: 3,
    provenance: { provider: "pdf", documentId: "book", pageNumber: 1 },
    matches: [{ pageNumber: 2, source: { documentId: "book", pageNumber: 2 } }],
  };
  const pages = pdfResultsForDisplay([file], "page");
  assert.deepEqual(pages.map((item) => item.provenance.pageNumber), [1, 2, 3]);
  assert.deepEqual(pages.map((item) => item.id), ["book:page:1", "book:page:2", "book:page:3"]);
  assert.deepEqual(pages.map((item) => item.matches.length), [0, 1, 0]);
  assert.deepEqual(pdfResultsForDisplay([file], "page", true).map((item) => item.provenance.pageNumber), [2]);
});

test("question enlargement uses the full question bounds before the tighter content crop", () => {
  const question = {
    kind: "crop", provenance: { documentId: "book", pageNumber: 3, rect: [0.52, 0.47, 0.44, 0.49] },
    variants: { full: { source: { rect: [0.52, 0.47, 0.44, 0.49] } }, content: { source: { rect: [0.6, 0.56, 0.22, 0.2] } } },
  };
  cropContentBoundsForResult(question).forEach((value, index) => {
    assert.ok(Math.abs(value - [0.52, 0.47, 0.44, 0.49][index]) < 1e-9);
  });
});

test("short Space and Enter activate a selected result but leave search fields alone", () => {
  const card = { tagName: "BUTTON", closest: selector => selector === "[data-result-id]" ? card : null };
  for (const key of [" ", "Enter"]) assert.equal(shouldHandleLibrarySpace({ key, target: card }), true);
  assert.equal(shouldHandleLibrarySpace({ key: "Enter", target: { tagName: "INPUT" } }), false);
});

// ───── 1.7.3 시안 4장(라이브러리) ─────
import { libraryOpener, usableActionRepresentation, copyLibraryImage, readLocalGroup } from "../js/unified-library-ui.js";

test("라이브러리를 연 곳: 5E_exam 그림 칸·5E_hwp·그림 고르기 손님·그림", () => {
  const doc = (hwpShown) => ({ getElementById: (id) => id === "rhwp-exam-workspace" ? { hidden: !hwpShown } : null });
  assert.equal(libraryOpener({ opener: "exam" }, doc(false)), "exam");
  assert.equal(libraryOpener({ onAdd() {} }, doc(true)), "consumer");
  assert.equal(libraryOpener(null, doc(true)), "hwp");
  assert.equal(libraryOpener(null, doc(false)), "image");
});

test("그림이 없는 문항은 「클립보드에 복사」·AI가 문항 전체를 쓴다", () => {
  const noFigure = { kind: "crop", cropType: "question", variants: { full: { source: {} } } };
  const withFigure = { kind: "crop", cropType: "question", variants: { full: { source: {} }, figures: [{ source: { rect: [0, 0, 1, 1] } }] } };
  assert.equal(usableActionRepresentation(noFigure, "full"), "full");
  assert.equal(usableActionRepresentation(withFigure, "full"), "figure:0");
  assert.equal(usableActionRepresentation({ kind: "pdf" }, "full"), "full");
  assert.equal(usableActionRepresentation(noFigure, "image"), null);
});

test("clip-copy.js가 있으면 맥+5E 클립보드로, 없으면 5E 클립보드(서랍)에만 넣는다", async () => {
  const calls = [];
  const via = await copyLibraryImage({ dataUrl: "data:image/png;base64,AA", label: "그림" }, { load: async () => ({ copyToClipboard: async (o) => calls.push(["copy", o.label, o.from]) }), fallback: async () => calls.push(["drawer"]) });
  assert.equal(via, "clip-copy");
  const fallbackVia = await copyLibraryImage({ dataUrl: "data:image/png;base64,AA", label: "그림" }, { load: async () => null, fallback: async (o) => calls.push(["drawer", o.name, o.source]) });
  assert.equal(fallbackVia, "drawer");
  assert.deepEqual(calls, [["copy", "그림", "library"], ["drawer", "그림", "라이브러리"]]);
});

test("「로컬 폴더」 묶음 스위치 상태는 기본 켬, 저장값이 깨져도 켬", () => {
  const store = (value) => ({ getItem: () => value });
  assert.deepEqual(readLocalGroup(store(null)), { on: true, remembered: {} });
  assert.deepEqual(readLocalGroup(store("{broken")), { on: true, remembered: {} });
  assert.deepEqual(readLocalGroup(store(JSON.stringify({ on: false, remembered: { "desktop:f1": true } }))), { on: false, remembered: { "desktop:f1": true } });
});
