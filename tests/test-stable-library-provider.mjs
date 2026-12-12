import assert from "node:assert/strict";
import test from "node:test";
import { createUnifiedLibraryProvider, createUnifiedLibraryProviderAsync } from "../js/library/provider.js";

const filters = { subject: "p1", academicYear: 2025, startYear: 2025, endYear: 2025, administration: "06" };
const documents = [
  { id: "book", title: "물리 교과서", metadata: { category: "textbooks" }, source: { kind: "file", locator: "book.pdf", displayName: "교과서.pdf" } },
  { id: "exam", title: "시험", source: { kind: "file", locator: "p12506.pdf", displayName: "p12506.pdf" } },
  { id: "old", title: "이전 시험", source: { kind: "file", locator: "p12406.pdf", displayName: "p12406.pdf" } },
].map(document => ({ ...document, pageCount: 2, pages: [{ pageNumber: 1, text: "" }, { pageNumber: 2, text: "힘 운동" }] }));
const entries = documents.map(document => ({ documentId: document.id, pageNumber: 2, itemId: "q1", itemNumber: 1,
  text: "힘 운동", source: { documentId: document.id, pageNumber: 2, rect: [0.1, 0.1, 0.8, 0.4], fullPageFallback: false } }));
const makeProvider = (options = {}) => createUnifiedLibraryProvider({ pdfDocuments: documents, pdfSearchIndex: { entries }, ...options });

// OmO 작성 · 별도 학평 자료팩에서도 표시한 시험 이름·월과 원본 파일이 일치한다.
test("학평 자료팩 문항을 월별로 찾고 원본 식별자를 보존한다", async () => {
  const months = ["03", "04", "05", "07", "10"];
  const docs = months.map(month => ({
    ...documents[1], id: `학평-${month}`,
    source: { kind: "pack", locator: `5e.hakpyeong/물리1/문제/p1_2027_${month}.pdf`, displayName: `p1_2027_${month}.pdf` },
  }));
  const index = docs.map(document => ({
    ...entries[1], documentId: document.id, itemId: `${document.id}-1`,
    source: { ...entries[1].source, documentId: document.id },
  }));
  const provider = createUnifiedLibraryProvider({ pdfDocuments: docs, pdfSearchIndex: { entries: index } });
  for (const month of months) {
    const found = await provider.searchAsync({ query: `${Number(month)}월 학평`, filters: { administration: month }, kinds: ["crop"] });
    assert.deepEqual(found.map(item => item.provenance.documentId), [`학평-${month}`]);
    assert.equal(found[0].title, `물리1 27년 ${Number(month)}월 학평 1번`);
    assert.equal(found[0].provenance.locator, `5e.hakpyeong/물리1/문제/p1_2027_${month}.pdf`);
  }
});

test('yielding PDF catalog preserves search, inventory and source ownership validation', async () => {
  const input={pdfDocuments:[...documents,documents[0]],pdfSearchIndex:{entries:[...entries,{...entries[1],itemId:'foreign',source:{...entries[0].source}}]},revision:'async:1'};
  const original=structuredClone(input),sync=createUnifiedLibraryProvider(input),asyncProvider=await createUnifiedLibraryProviderAsync(input);
  assert.deepEqual(asyncProvider.search({query:'힘',kinds:['crop','page']}),sync.search({query:'힘',kinds:['crop','page']}));
  assert.deepEqual(asyncProvider.getSources(),sync.getSources());
  assert.deepEqual(asyncProvider.listPdfFiles().map(f=>f.documentId),sync.listPdfFiles().map(f=>f.documentId));
  assert.equal(asyncProvider.search({kinds:['crop']}).some(r=>r.provenance.itemId==='foreign'),false);
  assert.deepEqual(input,original);
});

test('shared textbook uses prebuilt pages for browsing and the PDF for original output', async () => {
  const calls = [];
  const book = { ...documents[0], source: { ...documents[0].source, locator: '5e.shared.drive/textbook.pdf', sha256: '54eb8dfd49d9cd6ed9ed7438da4a5b52792099b603ae6a57e8d26c3a83a40545' } };
  const provider = makeProvider({ pdfDocuments: [book], materializers: { pdf: async input => { calls.push(input); return { url: 'original-pdf-render' }; } } });
  const file = provider.listPdfFiles()[0];
  const thumbnail = await file.loadPreview(2, { thumbnail: true });
  assert.match(thumbnail.url, /\/2-thumb\.webp\?/);
  const page = await file.loadPreview(2, { thumbnail: true, original: true, prebuiltPage: true });
  assert.match(page.url, /\/2\.webp\?/);
  assert.equal(page.previewOnly, true);
  assert.equal(calls.length, 0);
  const original = await file.loadPreview(2, { original: true });
  assert.equal(original.url, 'original-pdf-render');
  assert.equal(original.previewOnly, undefined);
  assert.equal(calls.length, 1);
});


test('filename lookup stays available when full-text search has no body match', async () => {
  const provider = makeProvider({ searchPdf: async () => [] });
  const found = await provider.searchPdfFiles({ query: '교과서.pdf' });
  assert.deepEqual(found.map(file => file.documentId), ['book']);
  assert.equal(found[0].firstMatchingPage, 1);
  assert.equal((await provider.searchPdfFiles({ query: '교과서.pdf', sourceIds: [] })).length, 0);
});
