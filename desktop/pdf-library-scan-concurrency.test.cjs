// 12-10: 폴더 훑기가 파일 해시를 몇 개씩 동시에 계산해도 결과·경고·진행 순서가 예전(하나씩)과 같은지 확인한다.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { scanPdfFolder } = require("./pdf-library-scanner.cjs");

const sha = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pdf-scan-concurrency-"));
  const files = {};
  const put = (relative, bytes) => {
    const full = path.join(root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, bytes);
    files[relative] = bytes;
  };
  for (let index = 0; index < 9; index += 1) put(`a/doc-${index}.pdf`, Buffer.from(`%PDF-1.7\n${"x".repeat(index * 300000)}\n${index}`));
  put("a/bad.pdf", Buffer.from("not a pdf"));
  put("a/pic.png", Buffer.from("png-bytes"));
  put("b/c/deep.pdf", Buffer.from("%PDF-1.4 deep"));
  put("b/tiny.pdf", Buffer.from("%PD"));
  put("top.pdf", Buffer.from("%PDF-top"));
  put("note.txt", Buffer.from("ignored"));
  return { root, files };
}

function expectedVersions(files) {
  return Object.fromEntries(Object.entries(files)
    .filter(([name, bytes]) => name.endsWith(".png") || (name.endsWith(".pdf") && bytes.subarray(0, 5).toString() === "%PDF-"))
    .map(([name, bytes]) => [name, sha(bytes)]));
}

test("streamed, concurrent hashing returns the same versions, warnings and progress order", async (t) => {
  const { root, files } = fixture();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const warnings = [];
  const progress = [];
  const result = await scanPdfFolder({ root, onWarning: (w) => warnings.push(w), onProgress: (p) => progress.push(p) });
  const versions = Object.fromEntries([...result.documents, ...result.images].map((item) => [item.relativePath, item.version]));
  assert.deepEqual(versions, expectedVersions(files));
  assert.deepEqual(result.documents.map((item) => item.relativePath), [
    ...Array.from({ length: 9 }, (_, index) => `a/doc-${index}.pdf`), "b/c/deep.pdf", "top.pdf"]);
  assert.deepEqual(warnings.map((w) => [w.code, w.relativePath]).sort(), [
    ["PDF_LIBRARY_INVALID_PDF", "a/bad.pdf"], ["PDF_LIBRARY_INVALID_PDF", "b/tiny.pdf"]]);
  assert.deepEqual(result.warnings, warnings);
  // 진행 알림은 폴더 안 이름 순서, 1부터 하나씩 늘어난다.
  assert.deepEqual(progress.map((p) => p.scanned), progress.map((_, index) => index + 1));
  const inA = progress.filter((p) => p.relativePath.startsWith("a/")).map((p) => p.relativePath);
  assert.deepEqual(inA, Array.from({ length: 9 }, (_, index) => `a/doc-${index}.pdf`));
});

test("several files are hashed at once, but never more than four", async (t) => {
  const { root } = fixture();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let active = 0;
  let peak = 0;
  const readFile = async (file) => {
    active += 1; peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 15));
    active -= 1;
    return fs.promises.readFile(file);
  };
  await scanPdfFolder({ root, readFile });
  assert.ok(peak > 1, `동시에 읽어야 한다(최대 ${peak})`);
  assert.ok(peak <= 4, `동시에 4개를 넘지 않아야 한다(최대 ${peak})`);
});

test("unchanged files keep their previous version without being read", async (t) => {
  const { root } = fixture();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const first = await scanPdfFolder({ root });
  const previousRecords = new Map([...first.documents, ...first.images].map((item) => [item.relativePath, item]));
  let reads = 0;
  const second = await scanPdfFolder({ root, previousRecords, readFile: async (file) => { reads += 1; return fs.promises.readFile(file); } });
  assert.deepEqual(second.documents, first.documents);
  assert.equal(reads, 2, "머리가 잘못된 PDF 두 개만 다시 읽는다");
});

test("cancelling stops the scan", async (t) => {
  const { root } = fixture();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const controller = new AbortController();
  const readFile = async (file) => { controller.abort(); return fs.promises.readFile(file); };
  await assert.rejects(scanPdfFolder({ root, signal: controller.signal, readFile }), { code: "PDF_LIBRARY_CANCELLED" });
});
