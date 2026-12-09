// 12-09 야간: 폴더 나무(선택 상태·문서·그림·제외 개수)를 한 번 훑기로 바꾼 뒤에도 옛 계산과 같은지 본다.
// 기대값은 바꾸기 전 코드로 같은 순서를 돌려 기록한 것이다.
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const test = require("node:test");
const { createPdfLibraryService } = require("./pdf-library-service.cjs");
const EXPECTED = [{"name":"lib","selection":"selected","documentCount":7,"imageCount":2,"excludedCount":0,"children":[{"name":"v","selection":"selected","documentCount":1,"imageCount":0,"excludedCount":0,"children":[]},{"name":"w","selection":"selected","documentCount":2,"imageCount":1,"excludedCount":0,"children":[{"name":"g","selection":"selected","documentCount":1,"imageCount":1,"excludedCount":0,"children":[]}]},{"name":"x","selection":"selected","documentCount":3,"imageCount":1,"excludedCount":0,"children":[{"name":"y","selection":"selected","documentCount":1,"imageCount":1,"excludedCount":0,"children":[]},{"name":"z","selection":"selected","documentCount":1,"imageCount":0,"excludedCount":0,"children":[]}]}]},{"name":"lib","selection":"partial","documentCount":6,"imageCount":1,"excludedCount":0,"children":[{"name":"v","selection":"selected","documentCount":1,"imageCount":0,"excludedCount":0,"children":[]},{"name":"w","selection":"selected","documentCount":2,"imageCount":1,"excludedCount":0,"children":[{"name":"g","selection":"selected","documentCount":1,"imageCount":1,"excludedCount":0,"children":[]}]},{"name":"x","selection":"partial","documentCount":2,"imageCount":0,"excludedCount":0,"children":[{"name":"y","selection":"excluded","documentCount":0,"imageCount":0,"excludedCount":0,"children":[]},{"name":"z","selection":"selected","documentCount":1,"imageCount":0,"excludedCount":0,"children":[]}]}]},{"name":"lib","selection":"partial","documentCount":5,"imageCount":1,"excludedCount":0,"children":[{"name":"v","selection":"selected","documentCount":1,"imageCount":0,"excludedCount":0,"children":[]},{"name":"w","selection":"partial","documentCount":1,"imageCount":1,"excludedCount":0,"children":[{"name":"g","selection":"selected","documentCount":1,"imageCount":1,"excludedCount":0,"children":[]}]},{"name":"x","selection":"partial","documentCount":2,"imageCount":0,"excludedCount":0,"children":[{"name":"y","selection":"excluded","documentCount":0,"imageCount":0,"excludedCount":0,"children":[]},{"name":"z","selection":"selected","documentCount":1,"imageCount":0,"excludedCount":0,"children":[]}]}]},{"name":"lib","selection":"partial","documentCount":7,"imageCount":2,"excludedCount":3,"children":[{"name":"v","selection":"selected","documentCount":1,"imageCount":0,"excludedCount":0,"children":[]},{"name":"w","selection":"partial","documentCount":2,"imageCount":1,"excludedCount":1,"children":[{"name":"g","selection":"selected","documentCount":1,"imageCount":1,"excludedCount":0,"children":[]}]},{"name":"x","selection":"partial","documentCount":3,"imageCount":1,"excludedCount":2,"children":[{"name":"y","selection":"excluded","documentCount":1,"imageCount":1,"excludedCount":2,"children":[]},{"name":"z","selection":"selected","documentCount":1,"imageCount":0,"excludedCount":0,"children":[]}]}]}];

test("폴더 나무: 선택 바꾸기·다시 동기화 뒤에도 옛 계산과 같은 결과", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "5e-tree-"));
  const folder = path.join(dir, "lib");
  const files = ["a.pdf", "x/b.pdf", "x/y/c.pdf", "x/y/d.png", "x/z/e.pdf", "w/f.pdf", "w/g/h.pdf", "w/g/i.jpg", "v/j.pdf"];
  for (const f of files) { fs.mkdirSync(path.dirname(path.join(folder, f)), { recursive: true }); fs.writeFileSync(path.join(folder, f), f.endsWith(".pdf") ? "%PDF-1.4\n" + f + "\n%%EOF\n" : "\x89PNG\r\n\x1a\n" + f); }
  const service = createPdfLibraryService({ storagePath: path.join(dir, "catalog.json") });
  const c = await service.connect(folder);
  await service.sync({ connectionId: c.connectionId, operationId: "op1" });
  const out = [];
  const tree = () => service.folderTree({ connectionId: c.connectionId });
  const strip = (n) => ({ name: n.name, selection: n.selection, documentCount: n.documentCount, imageCount: n.imageCount, excludedCount: n.excludedCount, children: n.children.map(strip) });
  out.push(strip(tree().tree));
  const find = (n, name) => n.name === name ? n : n.children.map((k) => find(k, name)).find(Boolean);
  await service.setFolderSelection({ folderId: find(tree().tree, "y").folderId, selected: false });
  out.push(strip(tree().tree));
  await service.setFolderSelection({ folderId: find(tree().tree, "w").folderId, selected: false });
  await service.setFolderSelection({ folderId: find(tree().tree, "g").folderId, selected: true });
  out.push(strip(tree().tree));
  await service.sync({ connectionId: c.connectionId, operationId: "op2" });
  out.push(strip(tree().tree));
  fs.rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(out, EXPECTED);
});
