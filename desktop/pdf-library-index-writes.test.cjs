// 12-09 야간: PDF 색인 중 상태(「색인 중」)는 메모리에만 두고 디스크 목록을 다시 쓰지 않는다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createPdfLibraryService } = require("./pdf-library-service.cjs");

test("색인 중 상태는 디스크에 쓰지 않고, 색인 결과는 그대로 저장한다", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "5e-pdf-writes-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const folder = path.join(dir, "pdfs");
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, "a.pdf"), "%PDF-1.4\n%%EOF\n");
  let writes = 0;
  const service = createPdfLibraryService({
    storagePath: path.join(dir, "catalog.json"),
    persistState: async (storagePath, value) => { writes++; fs.writeFileSync(storagePath, JSON.stringify(value)); },
  });
  const connection = await service.connect(folder);
  await service.sync({ connectionId: connection.connectionId, operationId: "op1" });
  const doc = service.list({ connectionId: connection.connectionId }).documents?.[0] || service.list({ connectionId: connection.connectionId })[0];
  assert.ok(doc?.documentId, "PDF 하나가 목록에 있다");
  const before = writes;
  const indexing = await service.saveIndexState({ documentId: doc.documentId, version: doc.version, state: "indexing" });
  assert.equal(indexing.state, "indexing");
  assert.equal(writes, before, "색인 중 상태는 디스크에 쓰지 않는다");
  assert.equal(service.indexState({ documentId: doc.documentId }).state, "indexing", "메모리에는 반영");
  await service.saveIndex({ documentId: doc.documentId, version: doc.version, index: { schemaVersion: "pdf-search-index-v1", status: "indexed", pages: [] } });
  assert.equal(writes, before + 1, "색인 결과는 한 번 저장");
  const disk = JSON.parse(fs.readFileSync(path.join(dir, "catalog.json"), "utf8"));
  assert.equal(disk.indexStates[doc.documentId].state, "searchable");
});
