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

async function sampleLibrary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "5e-pdf-index-"));
  const folder = path.join(dir, "sources");
  fs.mkdirSync(folder);
  for (const name of ["a", "b"]) fs.writeFileSync(path.join(folder, name + ".pdf"), "%PDF-1.4\n" + name + "\n%%EOF\n");
  const storagePath = path.join(dir, "catalog.json");
  const open = (options = {}) => createPdfLibraryService({ storagePath, ...options });
  const service = open();
  const { connectionId } = await service.connect(folder);
  await service.sync({ connectionId, operationId: "scan" });
  const [a, b] = service.list().documents;
  const save = (api, doc, text) => api.saveIndex({ documentId: doc.documentId, version: doc.version,
    index: { schemaVersion: "pdf-search-index-v1", status: "indexed", pages: [{ pageNumber: 1, text }] } });
  const read = async (api, doc) => (await api.loadIndex(doc))?.index.pages[0].text;
  const disk = () => JSON.parse(fs.readFileSync(storagePath, "utf8"));
  return { service, storagePath, folder, open, connectionId, a, b, save, read, disk };
}

test("문서별 색인 저장은 다른 문서의 본문을 다시 쓰지 않는다", async t => {
  const { storagePath, open, a, b, save, read, disk } = await sampleLibrary(t);
  const writes = [];
  const service = open({persistState: async (dest, value) => {
    const data = JSON.stringify(value);
    writes.push(Buffer.byteLength(data));
    await fs.promises.writeFile(dest, data);
  }});
  const text = "가".repeat(128 * 1024);
  await Promise.all([save(service, a, text), save(service, b, "두 번째")]);
  const first = disk().indexes[a.documentId];
  assert.ok(Math.max(...writes) < 16000, "목록에 큰 색인 본문이 없어야 한다");
  const file = path.join(storagePath + ".indexes", first.hash + ".json");
  const before = fs.statSync(file, {bigint:true});
  await save(service, b, "다시 색인");
  await service.saveIndexState({...b, state: "searchable"});
  assert.deepEqual(disk().indexes[a.documentId], first);
  assert.equal(fs.statSync(file, {bigint:true}).ino, before.ino);
  assert.equal(fs.statSync(file, {bigint:true}).mtimeNs, before.mtimeNs);
  const after = open();
  assert.equal(await read(after, a), text);
  assert.equal(await read(after, b), "다시 색인");
});

test("이전 목록 자동 이전과 교체 중 중단 뒤에도 마지막 저장 및 교사 교정이 유지된다", async t => {
  const {storagePath, open, a, b, save, read, disk} = await sampleLibrary(t);
  const legacy = disk();
  for (const doc of [a,b]) legacy.indexes[doc.documentId] = {version:doc.version, index:{pages:[{text:doc.documentId}]}};
  fs.writeFileSync(storagePath, JSON.stringify(legacy));
  const interrupt = () => open({persistState: async () => { throw Error("목록 교체 중단"); }});
  assert.equal(await read(open(),a),a.documentId);
  await assert.rejects(save(interrupt(),a,"중단"),/목록 교체 중단/);
  assert.deepEqual(disk(),legacy);
  await open().saveCorrection({...a,pageNumber:1,itemNumber:1,label:"교정",rect:[0,0,0.5,0.5]});
  assert.ok(disk().indexes[a.documentId].hash && disk().indexes[b.documentId].hash);
  assert.equal(await read(open(),b),b.documentId);
  await assert.rejects(save(interrupt(),a,"새 색인 중단"),/목록 교체 중단/);
  const restarted = open();
  assert.equal(await read(restarted,a),a.documentId);
  assert.equal(restarted.listCorrections(a)[0].label,"교정");
  await save(restarted,a,"정상 교체");
  assert.equal(await read(open(),a),"정상 교체");
  assert.equal(await read(open(),b),b.documentId);
});

test("손상된 색인은 해당 문서만 재생성하고 원본과 다른 문서는 보존한다",async t=>{
  const {storagePath,service,open,connectionId,a,b,save,read,disk,folder}=await sampleLibrary(t);
  await save(service,a,"첫째");
  await save(service,b,"둘째");
  const record = disk().indexes[a.documentId];
  assert.match(record.hash, /^[0-9a-f]{64}$/);
  const file = path.join(storagePath+".indexes",record.hash+".json");
  fs.writeFileSync(file,JSON.stringify({pages:[{text:"바뀐 글"}]}));
  const reopened=open();
  assert.equal(await reopened.loadIndex(a),null);
  assert.equal(reopened.indexState(a).state,"unindexed");
  assert.equal(reopened.list().documents.find(doc=>doc.documentId===a.documentId).indexState.state,"unindexed");
  assert.equal(await read(reopened,b),"둘째");
  await save(reopened,a,"첫째");
  assert.equal(await read(open(),a),"첫째");
  await reopened.disconnect({connectionId});
  assert.equal(fs.existsSync(file),false);
  assert.equal(fs.readdirSync(folder).length,2);
  assert.deepEqual(open().list().documents,[]);
});

test("색인 파일 쓰기가 막혀도 기존 목록은 그대로 두고 다음 저장을 받는다", async t => {
  const {service, storagePath, a, save, read, disk} = await sampleLibrary(t);
  const before = disk();
  const directory = storagePath + ".indexes";
  fs.writeFileSync(directory, "저장 공간을 쓸 수 없는 상황");
  await assert.rejects(save(service, a, "실패"), {code: "EEXIST"});
  assert.deepEqual(disk(), before);
  assert.equal(await service.loadIndex(a), null);
  fs.renameSync(directory, directory + ".blocked");
  await save(service, a, "재시도");
  assert.equal(await read(service, a), "재시도");
});

test("사라진 색인과 바뀐 PDF를 다시 읽을 때 다른 문서의 색인은 남는다", async t => {
  const {service, storagePath, connectionId, folder, a, b, save, read, disk} = await sampleLibrary(t);
  await save(service, a, "원래 판");
  await save(service, b, "남길 문서");
  const file = path.join(storagePath + ".indexes", disk().indexes[a.documentId].hash + ".json");
  fs.renameSync(file, file + ".missing");
  assert.equal(await service.loadIndex(a), null);
  assert.equal(service.indexState(a).state, "unindexed");
  await assert.rejects(service.saveIndexState({...a, state:"searchable"}), {code:"PDF_LIBRARY_PAYLOAD"});
  await save(service, a, "원래 판");
  fs.appendFileSync(path.join(folder, a.relativePath), "새 판");
  await service.sync({connectionId, operationId:"rescan"});
  assert.equal(await service.loadIndex(a), null);
  await assert.rejects(save(service, a, "옛 글"), {code:"PDF_LIBRARY_STALE"});
  assert.equal(await read(service, b), "남길 문서");
  assert.equal(fs.existsSync(file), false);
});
